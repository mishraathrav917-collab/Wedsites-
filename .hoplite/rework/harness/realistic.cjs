'use strict';
// Realistic offline Stake-like Mines page + external-script userscript load.
//
//   node .hoplite/rework/harness/realistic.cjs [script.user.js] [--idle=65000] [--control=range|select]
//        [--label=name] [--shots] [--no-wallet] [--no-bet]
//        [--caught]        log every exception thrown inside the userscript, even ones its own try/catch swallows (CDP)
//        [--gm-ok]         GM_xmlhttpRequest answers CoinGecko successfully (default shim fails every request)
//        [--fuzz=SECONDS --seed=N]   seeded random taps/bets/wallet/settings after the scripted scenario
//        [--tiles=0,5,10,...] [--fund=USD] [--bet=USD] [--cpu=6] [--locale=fr-FR] [--mojibake]
//        [--settings='{"enablePredictor":true}'] [--ls=key=value]   seed script settings / localStorage
//        HARNESS_VERBOSE=1 prints each step as it finishes. Output: console report + out/<label>.json
//   Related: health-probe.cjs (synthetic userscript error -> Health notice), run-matrix.cjs (config matrix).
//
// The userscript is served as <script src="https://stake.ac/userscript.html?name=ATHR-Multi-Wallet-Mines.user.js">
// so window "error" events carry a filename matching the Health regex /ATHR|userscript|tampermonkey/i,
// exactly as on the phone. All other network traffic is aborted.
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('../../animation-tools/node_modules/playwright');
const GM_SHIM = require('../../animation-tools/userscript-test-env.cjs');

const args = process.argv.slice(2);
const flag = (name, fallback) => {
  const hit = args.find(a => a === `--${name}` || a.startsWith(`--${name}=`));
  if (!hit) return fallback;
  return hit.includes('=') ? hit.slice(hit.indexOf('=') + 1) : true;
};
const scriptArg = args.find(a => !a.startsWith('--'));
const SCRIPT = path.resolve(scriptArg || path.join(__dirname, '../../../original-file-animation-fixed.user.js'));
const IDLE_MS = Number(flag('idle', 65000));
const CONTROL = String(flag('control', 'range'));
const LABEL = String(flag('label', path.basename(SCRIPT).replace(/\.user\.js$/, '')));
const SHOTS = !!flag('shots', false);
const TILE_ORDER = String(flag('tiles', '0,1,2,3,4,5,6,7,8')).split(',').map(Number); // --tiles=0,5,10,... tap order (DOM index)
const FUZZ_MS = Number(flag('fuzz', 0)) * 1000; // --fuzz=SECONDS
// --settings='{"enablePredictor":true}' merges into stake_mines_settings_v1; --ls=key=value seeds any localStorage key.
const SEED_LS = args.filter(a => a.startsWith('--ls=')).map(a => { const s = a.slice(5); const i = s.indexOf('='); return [s.slice(0, i), s.slice(i + 1)]; });
if (flag('settings', false)) SEED_LS.push(['stake_mines_settings_v1', JSON.stringify({ settingsVersion: 13, ...JSON.parse(String(flag('settings'))) })]);
const OUT = path.join(__dirname, 'out');
const PAGE_URL = 'https://stake.ac/fr/casino/games/mines';
const SCRIPT_URL = 'https://stake.ac/userscript.html?name=ATHR-Multi-Wallet-Mines.user.js';
const HEALTH_RE = /ATHR|userscript|tampermonkey/i;
const UA = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/157.0.0.0 Mobile Safari/537.36';

const scriptSource = flag('mojibake', false) ? new TextDecoder('windows-1252').decode(fs.readFileSync(SCRIPT)) : fs.readFileSync(SCRIPT, 'utf8'); // --mojibake: UTF-8 bytes decoded as cp1252, like the phone copy ("Â·")
const scriptLines = scriptSource.split('\n');

const { pageHtml } = require('./page-fixture.cjs');

function srcAt(line, col, width = 200) {
  const text = scriptLines[line - 1];
  if (text === undefined) return { text: '(no such line)' };
  if (text.length <= width) return { text: text.trim() };
  const from = Math.max(0, (col || 1) - 1 - Math.floor(width / 2));
  return { text: `…${text.slice(from, from + width)}…`, truncated: true };
}

function parseStack(stack) {
  const frames = [];
  for (const m of String(stack || '').matchAll(/userscript\.html\?name=[^:\s)]*:(\d+):(\d+)/g)) frames.push({ line: Number(m[1]), col: Number(m[2]) });
  return frames;
}

function context(line, n = 2) {
  const out = [];
  for (let i = Math.max(1, line - n); i <= Math.min(scriptLines.length, line + n); i += 1) {
    const t = scriptLines[i - 1];
    out.push(`${i === line ? '>' : ' '} ${i}: ${t.length > 200 ? t.slice(0, 200) + '…' : t}`);
  }
  return out;
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ executablePath: '/usr/local/bin/google-chrome', headless: true, args: ['--no-sandbox'] });
  const result = { script: SCRIPT, label: LABEL, control: CONTROL, errors: [], caught: new Map(), dialogs: [], console: [], blocked: [], steps: [], taps: [] };
  let currentStep = 'load';
  try {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2.75, userAgent: UA, serviceWorkers: 'block', locale: String(flag('locale', 'fr-FR')), timezoneId: 'Europe/Paris' });
    const page = await ctx.newPage();
    if (flag('caught', false)) {
      // Log every exception thrown inside the userscript, including ones its own try/catch swallows.
      const dbg = await ctx.newCDPSession(page);
      const urls = new Map();
      dbg.on('Debugger.scriptParsed', e => urls.set(e.scriptId, e.url));
      dbg.on('Debugger.paused', async e => {
        try {
          const top = (e.callFrames || []).find(f => /userscript\.html/.test(f.url || urls.get(f.location.scriptId) || ''));
          if (top && e.data && /error|Error/.test(e.data.className || e.data.description || '')) {
            const text = String(e.data.description || '').split('\n')[0].slice(0, 160);
            const key = `${text}|${top.location.lineNumber + 1}`;
            const hit = result.caught.get(key) || { message: text, line: top.location.lineNumber + 1, col: top.location.columnNumber + 1, fn: top.functionName, count: 0, firstStep: currentStep, uncaught: e.reason };
            hit.count += 1; result.caught.set(key, hit);
          }
        } catch (_) { /* diagnostics only */ }
        dbg.send('Debugger.resume').catch(() => {});
      });
      await dbg.send('Debugger.enable');
      await dbg.send('Debugger.setPauseOnExceptions', { state: 'all' });
    }
    if (Number(flag('cpu', 1)) > 1) { const cdp = await ctx.newCDPSession(page); await cdp.send('Emulation.setCPUThrottlingRate', { rate: Number(flag('cpu', 1)) }); }
    await ctx.route('**/*', route => {
      const url = route.request().url();
      if (url === PAGE_URL) return route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: pageHtml(CONTROL) });
      if (url === SCRIPT_URL) return route.fulfill({ status: 200, contentType: 'application/javascript; charset=utf-8', body: scriptSource });
      result.blocked.push(url.slice(0, 120));
      return route.abort('blockedbyclient');
    });
    await page.exposeFunction('__harnessReport', rec => { result.errors.push({ ...rec, step: currentStep, t: Date.now() }); });
    await page.addInitScript({ content: GM_SHIM });
    if (flag('gm-ok', false)) {
      // Successful CoinGecko answers (the shim's default is to fail), with a drifting BTC price like the live API.
      await page.addInitScript({ content: `
        window.GM_xmlhttpRequest = options => {
          const t = setTimeout(() => {
            const n = (window.__rateTick = (window.__rateTick || 0) + 1);
            const body = { bitcoin: { usd: 70000 + n * 10.5 }, ethereum: { usd: 3500 + n }, tether: { usd: 1 }, 'usd-coin': { usd: 1 }, litecoin: { usd: 100 + n * 0.1 }, ripple: { usd: 2 }, solana: { usd: 200 }, 'binance-usd': { usd: 1 }, dogecoin: { usd: 0.15 }, 'bitcoin-cash': { usd: 500 }, tron: { usd: 0.12 } };
            if (options.onload) options.onload({ status: 200, statusText: 'OK', responseText: JSON.stringify(body), response: options.responseType === 'json' ? body : undefined, finalUrl: options.url });
          }, 150);
          return { abort() { clearTimeout(t); } };
        };` });
    }
    // Stake plays its select sound from tile press handlers; record any that fire.
    await page.addInitScript({ content: `(() => {
      window.__soundLog = [];
      const log = kind => window.__soundLog.push({ kind, at: Date.now() });
      const play = HTMLMediaElement.prototype.play;
      HTMLMediaElement.prototype.play = function () { log('media-play'); return play.apply(this, arguments); };
      if (window.AudioBufferSourceNode) { const start = AudioBufferSourceNode.prototype.start; AudioBufferSourceNode.prototype.start = function () { log('webaudio-start'); return start.apply(this, arguments); }; }
      const wire = tile => { if (tile.__stakeSound) return; tile.__stakeSound = true; ['pointerdown', 'touchstart', 'mousedown'].forEach(type => tile.addEventListener(type, () => log('stake-tile-' + type))); };
      new MutationObserver(() => document.querySelectorAll('[data-testid="game-mines-board"] > button.tile').forEach(wire)).observe(document, { childList: true, subtree: true });
    })();` });
    await page.addInitScript({
      content: `
      try { if (localStorage.getItem('athr_active_currency') === null) localStorage.setItem('athr_active_currency','BTC'); } catch (_) {}
      try { ${SEED_LS.map(([k, v]) => `localStorage.setItem(${JSON.stringify(k)}, ${JSON.stringify(v)});`).join(' ')} } catch (_) {}
      window.addEventListener('error', e => window.__harnessReport({ source: 'window.error', message: String(e.message), filename: String(e.filename||''), lineno: e.lineno, colno: e.colno, stack: e.error && e.error.stack ? String(e.error.stack) : null }));
      window.addEventListener('unhandledrejection', e => { const r = e.reason; window.__harnessReport({ source: 'unhandledrejection', message: r && r.message ? String(r.message) : String(r), stack: r && r.stack ? String(r.stack) : null }); });`
    });
    page.on('dialog', d => { result.dialogs.push({ type: d.type(), message: d.message().slice(0, 160), step: currentStep }); d.dismiss().catch(() => {}); });
    page.on('pageerror', error => result.errors.push({ source: 'pageerror', message: String(error.message), stack: error.stack || null, step: currentStep, t: Date.now() }));
    page.on('console', msg => {
      const type = msg.type();
      if (type !== 'error' && type !== 'warning') return;
      const loc = msg.location();
      const text = msg.text().slice(0, 300);
      if (/Failed to load resource|net::ERR_/.test(text) && !loc.lineNumber) return;
      result.console.push({ type, text, url: (loc.url || '').slice(0, 80), line: loc.lineNumber, col: loc.columnNumber, step: currentStep });
    });

    const snap = () => page.evaluate(() => {
      const tiles = [...document.querySelectorAll('[data-testid="game-mines-board"] > button.tile')];
      const count = pred => tiles.filter(pred).length;
      const bet = document.querySelector('button[data-testid="bet-button"], button[data-testid="cashout-button"]');
      const notice = document.getElementById('athr-health-notice');
      return {
        active: window.fakeMinesScriptActive,
        tiles: tiles.length,
        selected: count(t => t.classList.contains('selected') || t.dataset.selected === 'true'),
        gem: count(t => t.classList.contains('gem')), mine: count(t => t.classList.contains('mine')),
        revealed: count(t => t.dataset.revealed === 'true'),
        betButton: bet ? `${bet.dataset.testid}:${(bet.textContent || '').trim().slice(0, 20)}${bet.disabled ? ' (disabled)' : ''}` : null,
        header: (document.querySelector('[data-testid="coin-toggle"]')?.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 40),
        gems: document.querySelector('[data-fake-gems-input]')?.value ?? null,
        panel: !!document.getElementById('balance-ui'), launcher: !!document.getElementById('athr-mobile-launcher'), fab: !!document.getElementById('sudo-fab'),
        notice: notice ? notice.textContent.trim().replace(/\s+/g, ' ').slice(0, 160) : null,
        resultCard: !!document.querySelector('[data-testid="game-mines-board"] .game-result-wrap')
      };
    });
    const step = async (name, fn, wait = 0) => {
      currentStep = name;
      const before = result.errors.length;
      const t0 = Date.now();
      let failure = null;
      try { await fn(); } catch (e) { failure = String(e.message || e).split('\n')[0]; }
      if (wait) await page.waitForTimeout(wait);
      const state = await snap().catch(e => ({ snapError: String(e.message).slice(0, 100) }));
      result.steps.push({ name, ms: Date.now() - t0, newErrors: result.errors.length - before, failure, state });
      if (process.env.HARNESS_VERBOSE) console.error('[step]', name, Date.now() - t0 + 'ms', 'err+' + (result.errors.length - before), failure || '');
      if (SHOTS) await page.screenshot({ path: path.join(OUT, `${LABEL}-${String(result.steps.length).padStart(2, '0')}-${name.replace(/\W+/g, '_')}.png`) }).catch(() => {});
    };
    // Real finger: tap the centre of the element's box and record what was actually under the finger.
    const tap = async (selector, nth = 0) => {
      const loc = page.locator(selector).nth(nth);
      await loc.scrollIntoViewIfNeeded({ timeout: 1500 }).catch(() => {});
      const box = await loc.boundingBox({ timeout: 1500 }).catch(() => null);
      if (!box) { result.taps.push({ selector, nth, ok: false }); return false; }
      const x = box.x + box.width / 2, y = box.y + box.height / 2;
      const hit = await page.evaluate(([px, py, sel, n]) => {
        let el = document.elementFromPoint(px, py);
        while (el?.shadowRoot?.elementFromPoint) { const inner = el.shadowRoot.elementFromPoint(px, py); if (!inner || inner === el) break; el = inner; }
        const target = document.querySelectorAll(sel)[n] || document.getElementById('athr-v26-wallet-host')?.shadowRoot?.querySelectorAll(sel)[n];
        return { under: el ? `${el.tagName.toLowerCase()}${el.id ? '#' + el.id : ''}${el.className && typeof el.className === 'string' ? '.' + el.className.split(' ')[0] : ''}` : null, onTarget: !!(el && target && (el === target || target.contains(el))) };
      }, [x, y, selector, nth]);
      result.taps.push({ selector, nth, ...hit });
      await page.touchscreen.tap(x, y);
      return true;
    };
    const TILE = '[data-testid="game-mines-board"] > button.tile';
    const openWallet = async () => {
      if (!(await page.locator('#balance-ui').isVisible())) await tap('#athr-mobile-launcher');
      if (await page.locator('#sudo-wallet-launcher').count() && !(await page.locator('#sudo-balance-modal').isVisible().catch(() => false))) await tap('#sudo-wallet-launcher');
    };

    const gotoStart = Date.now();

    await step('goto', () => page.goto(PAGE_URL, { waitUntil: 'domcontentloaded' }), 2200);
    await step('fund-wallet-in-startup-modal', async () => {
      await openWallet();
      await page.fill('#sudo-usd-input', String(flag('fund', 5000)), { timeout: 3000 });
      await tap('#sudo-set-btn');
      await page.waitForTimeout(800);
      if (await page.locator('#sudo-close-btn').isVisible().catch(() => false)) await tap('#sudo-close-btn');
    }, 1000);
    await step('close-tools-panel-initial', async () => { await tap('#balance-ui-minimize-btn'); }, 700);
    await step('open-tools-launcher', async () => { await tap('#athr-mobile-launcher'); }, 900);
    await step('open-settings', async () => { await tap('#balance-ui-settings-btn'); }, 900);
    await step('close-tools-panel', async () => { await tap('#balance-ui-minimize-btn'); }, 700);
    await step('set-bet-amount-10-usd', async () => { await tap('#fake-bet-input'); await page.keyboard.press('Control+A'); await page.keyboard.type(String(flag('bet', 10)), { delay: 60 }); await page.locator('#fake-bet-input').blur(); }, 600);

    for (let i = 0; i < TILE_ORDER.length; i += 1) {
      await step(`tap-tile-${i + 1}`, async () => { await tap(TILE, TILE_ORDER[i]); }, 400);
    }
    await step('idle-after-9-selected-3s', async () => {}, 3000);
    await step('unselect-tile-1', async () => { await tap(TILE, 0); }, 600);
    await step('reselect-tile-1', async () => { await tap(TILE, 0); }, 600);
    await step('assert-no-selection-sound', async () => {
      const state = await page.evaluate(sel => ({ sounds: window.__soundLog.slice(), selected: document.querySelectorAll(sel + '[data-selected="true"]').length }), TILE);
      if (state.selected !== 9) throw new Error('expected 9 purple tiles, got ' + state.selected);
      if (state.sounds.length) throw new Error('selection sound fired: ' + state.sounds.map(x => x.kind).join(','));
    }, 100);
    await step('mines-slider-to-3', async () => {
      const sel = CONTROL === 'select' ? '[data-testid="mines-count"]' : 'input[type="range"][min="1"][max="24"]';
      await page.locator(sel).first().evaluate((el, v) => {
        el.value = String(v); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true }));
      }, 3);
    }, 800);
    await step('mines-slider-back-to-1', async () => {
      const sel = CONTROL === 'select' ? '[data-testid="mines-count"]' : 'input[type="range"][min="1"][max="24"]';
      await page.locator(sel).first().evaluate((el, v) => {
        el.value = String(v); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true }));
      }, 1);
    }, 800);

    if (!flag('no-wallet', false)) {
      await step('open-tools-wallet', async () => { await openWallet(); }, 900);
      await step('wallet-change-currency-ETH', async () => { await page.selectOption('#sudo-currency-select', 'ETH', { timeout: 3000, force: true }); }, 600);
      await step('wallet-apply', async () => { await tap('#sudo-set-btn'); }, 1200);
      await step('wallet-change-local-INR-apply', async () => {
        await page.selectOption('#sudo-currency-select', 'INR', { timeout: 3000, force: true });
        await page.fill('#sudo-currency-input', '25000', { timeout: 3000 });
        await tap('#sudo-set-btn');
        await page.waitForTimeout(500);
        if (Number(await page.locator('#sudo-currency-input').inputValue()) !== 25000) throw new Error('INR balance did not stick');
      }, 900);
      await step('wallet-reopen-select-BTC-apply', async () => {
        await openWallet();
        await page.waitForTimeout(500);
        await page.selectOption('#sudo-currency-select', 'BTC', { timeout: 3000, force: true });
        await page.fill('#sudo-usd-input', String(flag('fund', 5000)), { timeout: 3000 }).catch(() => {});
        await page.locator('#sudo-usd-input').dispatchEvent('input').catch(() => {});
        await tap('#sudo-set-btn');
      }, 1200);
      await step('wallet-close-tools', async () => { if (await page.locator('#balance-ui-minimize-btn').isVisible().catch(() => false)) await tap('#balance-ui-minimize-btn'); }, 600);
    }

    if (!flag('no-bet', false)) {
      await step('press-bet', async () => { await tap('button[data-testid="bet-button"]'); }, 6000);
      await step('wait-auto-reveal-4s', async () => {}, 4000);
      await step('press-cashout', async () => {
        const ok = await page.locator('button[data-testid="cashout-button"]').count();
        if (ok) await tap('button[data-testid="cashout-button"]'); else await tap('button[data-testid="bet-button"]');
      }, 2500);
      await step('tap-board-to-reset', async () => { await tap('[data-testid="game-mines-board"]'); }, 1200);
      await step('reselect-3-tiles', async () => { for (const i of [0, 1, 2]) { await tap(TILE, i); await page.waitForTimeout(300); } }, 400);
      await step('press-bet-2', async () => { await tap('button[data-testid="bet-button"]'); }, 5000);
      await step('manual-tiles-until-mine', async () => {
        for (let i = 3; i < 25; i += 1) {
          const s = await snap();
          if (s.mine > 0) break;
          await tap(TILE, i); await page.waitForTimeout(500);
        }
      }, 2500);
      await step('tap-board-to-reset-2', async () => { await tap('[data-testid="game-mines-board"]'); }, 1200);
    }

    await step('open-header-coin-toggle', async () => { await tap('[data-testid="coin-toggle"]'); }, 900);
    await step('pick-header-currency-LTC', async () => { await tap('[data-testid="coin-toggle-currency-ltc"]').catch(() => {}); }, 1200);
    await step('random-pick-click', async () => { await tap('button[data-testid="game-random-pick"]'); }, 800);
    await step('bet-history-rows', async () => {}, 600);
    if (FUZZ_MS > 0) {
      let seed = Number(flag('seed', 1)) >>> 0;
      const rnd = () => { seed = (seed + 0x6D2B79F5) >>> 0; let t = seed; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
      const pick = list => list[Math.floor(rnd() * list.length)];
      const setRange = v => page.locator(CONTROL === 'select' ? '[data-testid="mines-count"]' : 'input[type="range"][min="1"][max="24"]').first().evaluate((el, n) => { el.value = String(n); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); }, v);
      const actions = {
        tile: () => tap(TILE, Math.floor(rnd() * 25)),
        tile2: () => tap(TILE, Math.floor(rnd() * 25)),
        bet: () => tap('button[data-testid="bet-button"]'),
        cashout: () => tap('button[data-testid="cashout-button"]'),
        board: () => tap('[data-testid="game-mines-board"]'),
        random: () => tap('button[data-testid="game-random-pick"]'),
        halve: () => tap('[data-tm-fake-wrapper] .input-button-wrap button', 0),
        double: () => tap('[data-tm-fake-wrapper] .input-button-wrap button', 1),
        mines: () => setRange(1 + Math.floor(rnd() * 24)),
        header: async () => { await tap('[data-testid="coin-toggle"]'); await page.waitForTimeout(300); await tap(`[data-testid="coin-toggle-currency-${pick(['btc', 'eth', 'ltc', 'usdt', 'sol', 'doge'])}"]`); },
        wallet: async () => {
          await tap('#sudo-fab'); await page.waitForTimeout(400);
          await page.selectOption('#sudo-currency-select', pick(['BTC', 'ETH', 'LTC', 'USDT', 'SOL', 'DOGE']), { timeout: 1500 });
          await page.fill('#sudo-usd-input', String(Math.floor(rnd() * 20000)), { timeout: 1500 });
          await tap('#sudo-set-btn'); await page.waitForTimeout(400); await tap('#sudo-close-btn');
        },
        settings: async () => {
          await tap('#athr-mobile-launcher'); await page.waitForTimeout(300);
          await page.evaluate(([i]) => { const boxes = [...document.querySelectorAll('#balance-ui input[type="checkbox"]')]; if (boxes.length) boxes[i % boxes.length].click(); }, [Math.floor(rnd() * 1000)]);
          await page.waitForTimeout(300); await tap('#balance-ui-minimize-btn');
        },
        scroll: () => page.evaluate(y => window.scrollTo(0, y), Math.floor(rnd() * 400)),
        amount: async () => { await tap('#fake-bet-input'); await page.keyboard.press('Control+A'); await page.keyboard.type(String(1 + Math.floor(rnd() * 500)), { delay: 40 }); await page.locator('#fake-bet-input').blur(); }
      };
      const names = Object.keys(actions);
      const end = Date.now() + FUZZ_MS;
      let n = 0;
      while (Date.now() < end) {
        const name = pick(names);
        n += 1;
        await step(`fuzz-${n}-${name}`, () => actions[name](), 150 + Math.floor(rnd() * 500));
      }
    }
    if (IDLE_MS > 0) await step(`idle-${IDLE_MS}ms`, async () => {}, IDLE_MS);

    result.final = await snap();
    result.health = await page.evaluate(() => {
      let stored = null;
      try { stored = JSON.parse(localStorage.getItem('ATHR_HEALTH_REPORT_V1') || 'null'); } catch (_) {}
      let live = null;
      try { live = window.__ATHR_HEALTH__?.report?.() ?? null; } catch (e) { live = { reportError: String(e) }; }
      const trim = v => JSON.parse(JSON.stringify(v, (k, val) => (typeof val === 'string' && val.length > 200 ? val.slice(0, 200) + '…' : val)));
      return { storedQueue: stored?.queue ? trim(stored.queue) : null, liveType: live === null ? null : typeof live, liveQueue: live && live.queue ? trim(live.queue) : null };
    }).catch(e => ({ error: String(e) }));
    result.elapsedMs = Date.now() - gotoStart;
  } catch (e) {
    result.fatal = String(e && e.stack || e);
  } finally {
    await browser.close();
  }

  // Annotate errors with source lines.
  for (const err of result.errors) {
    const frames = parseStack(err.stack);
    if (err.filename && /userscript/.test(err.filename)) frames.unshift({ line: err.lineno, col: err.colno });
    err.healthRegexMatch = err.source === 'unhandledrejection' ? HEALTH_RE.test(err.stack || '') : HEALTH_RE.test(err.filename || '');
    err.frames = frames.slice(0, 3).map(f => ({ ...f, src: srcAt(f.line, f.col).text }));
    if (frames[0]) err.context = context(frames[0].line, 2);
  }
  for (const c of result.console) if (c.line && /userscript/.test(c.url)) c.src = srcAt(c.line, c.col).text;

  result.caughtList = [...result.caught.values()].sort((a, b) => b.count - a.count);
  result.caught = undefined;
  const file = path.join(OUT, `${LABEL}.json`);
  fs.writeFileSync(file, JSON.stringify(result, null, 2));

  // Compact console report.
  const uniq = new Map();
  for (const e of result.errors) {
    const key = `${e.message}|${(e.frames[0] && e.frames[0].line) || ''}`;
    if (!uniq.has(key)) uniq.set(key, { ...e, count: 0, steps: new Set() });
    const u = uniq.get(key); u.count += 1; u.steps.add(e.step);
  }
  console.log(`# ${LABEL}  (${path.relative(process.cwd(), SCRIPT)})  control=${CONTROL}  elapsed=${result.elapsedMs}ms`);
  if (result.fatal) console.log('FATAL', result.fatal.slice(0, 600));
  console.log(`page errors: ${result.errors.length} total, ${uniq.size} distinct`);
  for (const u of uniq.values()) {
    console.log(`\n[ERR x${u.count}] ${u.source}: ${String(u.message).slice(0, 200)}  healthRegexMatch=${u.healthRegexMatch}  steps=${[...u.steps].join(',')}`);
    for (const f of u.frames) console.log(`   at line ${f.line}:${f.col}  ${f.src}`);
    if (u.context) console.log(u.context.map(l => '     ' + l).join('\n'));
    if (!u.frames.length && u.stack) console.log('   stack: ' + String(u.stack).split('\n').slice(0, 4).join(' | ').slice(0, 400));
  }
  const cu = new Map();
  for (const c of result.console) { const k = `${c.type}|${c.text.slice(0, 120)}`; cu.set(k, { ...c, n: (cu.get(k)?.n || 0) + 1 }); }
  console.log(`\nconsole warn/error: ${result.console.length} total, ${cu.size} distinct`);
  for (const c of cu.values()) console.log(`  [${c.type} x${c.n}] ${c.text.slice(0, 160)}${c.line ? `  @${c.line}:${c.col}` : ''}${c.src ? `\n      ${c.src.slice(0, 160)}` : ''}  (step ${c.step})`);
  console.log('\nsteps:');
  for (const s of result.steps) {
    const st = s.state || {};
    console.log(`  ${s.name.padEnd(34)} ${String(s.ms).padStart(6)}ms err+${s.newErrors} ${s.failure ? 'FAIL:' + s.failure.slice(0, 60) : ''} sel=${st.selected} gem=${st.gem} mine=${st.mine} bet=${st.betButton} gems=${st.gems} notice=${st.notice ? 'YES' : 'no'}`);
  }
  if (result.dialogs.length) console.log('\ndialogs:', JSON.stringify(result.dialogs));
  const untouched = result.taps.filter(t => t.ok === false || t.onTarget === false);
  if (untouched.length) console.log('\ntaps not landing on target:', JSON.stringify(untouched).slice(0, 600));
  console.log('\nfinal:', JSON.stringify(result.final));
  console.log('health:', JSON.stringify(result.health).slice(0, 700));
  console.log(`blocked requests: ${result.blocked.length} (${[...new Set(result.blocked.map(u => u.split('?')[0]))].slice(0, 5).join(', ')})`);
  if (flag('caught', false)) {
    console.log(`\nexceptions thrown inside the userscript (caught or not): ${result.caughtList.length} distinct`);
    for (const c of result.caughtList) console.log(`  x${c.count} ${c.message}  @${c.line}:${c.col} fn=${c.fn || '(anon)'} first-step=${c.firstStep}\n      ${srcAt(c.line, c.col, 160).text}`);
  }
  console.log('full json:', path.relative(process.cwd(), file));
})();
