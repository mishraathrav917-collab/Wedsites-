'use strict';
// Realistic offline Stake-like Mines page + external-script userscript load.
//
//   node .hoplite/rework/harness/realistic.cjs [script.user.js] [--idle=65000] [--control=range|select]
//        [--label=name] [--shots] [--no-wallet] [--no-bet] [--keep-health=0|1]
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
const OUT = path.join(__dirname, 'out');
const PAGE_URL = 'https://stake.ac/fr/casino/games/mines';
const SCRIPT_URL = 'https://stake.ac/userscript.html?name=ATHR-Multi-Wallet-Mines.user.js';
const HEALTH_RE = /ATHR|userscript|tampermonkey/i;
const UA = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/157.0.0.0 Mobile Safari/537.36';

const scriptSource = fs.readFileSync(SCRIPT, 'utf8');
const scriptLines = scriptSource.split('\n');

const btcSvg = '<svg data-ds-icon="BTC" viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><path fill="#f7931a" d="M23 12c0 6.075-4.925 11-11 11S1 18.075 1 12 5.925 1 12 1s11 4.925 11 11"></path><path fill="#fff" d="M10 7h3a2 2 0 010 4h-3zm0 4h3.5a2 2 0 010 4H10z"></path></svg>';
const coinSvg = code => `<svg data-ds-icon="${code}" viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><circle cx="12" cy="12" r="11" fill="#888"></circle></svg>`;
const currencyChoices = ['BTC', 'ETH', 'LTC', 'USDT', 'USDC', 'DOGE', 'BCH', 'XRP', 'TRX', 'SOL'];

const css = `
  *{box-sizing:border-box} body{margin:0;background:#0f212e;color:#b1bad3;font:14px system-ui}
  #navigation-container-header{display:flex;align-items:center;justify-content:space-between;height:56px;padding:0 12px;background:#1a2c38;position:sticky;top:0;z-index:50}
  [data-testid="balance-toggle"]{position:relative}
  button{font:inherit;color:inherit;background:#2f4553;border:0;border-radius:6px;padding:8px 10px}
  button[data-testid="coin-toggle"]{display:inline-flex;gap:8px;align-items:center;background:#0f212e;border:1px solid #2f4553}
  .currencies{position:absolute;top:44px;left:-40px;width:230px;background:#213743;border-radius:8px;padding:6px;z-index:60;display:none}
  .currencies.open{display:block}
  .currencies button{display:flex;width:100%;gap:8px;justify-content:space-between;background:transparent}
  #scrollable{padding:12px 12px 120px}
  .game-layout{display:flex;flex-direction:column-reverse;gap:16px}
  [data-testid="game-mines"]{display:block;width:100%}
  [data-testid="game-mines-board"]{display:grid;grid-template-columns:repeat(5,1fr);gap:8px;width:100%;aspect-ratio:1/1;position:relative}
  button.tile{padding:0;border-radius:8px;background:#2f4553;aspect-ratio:1/1;position:relative;overflow:visible}
  .wiggle-layer,.cover{position:absolute;inset:0}
  .tile-bottom,.tile-top{position:absolute;inset:0;border-radius:8px}
  .tile-bottom{background:#213743}.tile-top{background:#2f4553;bottom:4px}
  .game-sidebar{background:#213743;border-radius:10px;padding:12px;display:flex;flex-direction:column;gap:12px}
  .tabs{display:flex;gap:6px}
  label{display:flex;flex-direction:column;gap:6px}
  .input-wrap{display:flex;align-items:center;background:#0f212e;border:2px solid #2f4553;border-radius:6px;padding:0 4px}
  .input-wrap input{flex:1;background:transparent;border:0;color:#fff;padding:10px 6px;font:inherit;min-width:0}
  .input-button-wrap{display:flex;gap:4px}
  input[type=range]{width:100%}
  [data-testid="bet-button"],[data-testid="cashout-button"]{background:#00e701;color:#052;font-weight:700;padding:14px}
  table{width:100%;border-collapse:collapse;margin-top:16px} th,td{padding:6px;text-align:left;font-size:12px;border-bottom:1px solid #2f4553}
`;

function pageHtml() {
  const tiles = Array.from({ length: 25 }, (_, i) =>
    `<button type="button" class="tile idle svelte-1x9fqyl" data-game-tile-status="idle" data-game-tile-index="${i}" data-testid="game-tile-${i + 1}" data-revealed="false" data-selected="false"><div data-testid="tile-wiggle-layer" class="wiggle-layer svelte-1x9fqyl"><div class="cover idle svelte-1x9fqyl"><div class="tile-bottom svelte-1x9fqyl" data-testid="tile-bottom"></div> <div class="tile-top svelte-1x9fqyl" data-testid="tile-top"></div></div></div></button>`).join('');
  const minesControl = CONTROL === 'select'
    ? `<select data-testid="mines-count" class="input">${Array.from({ length: 24 }, (_, i) => `<option value="${i + 1}"${i === 0 ? ' selected' : ''}>${i + 1}</option>`).join('')}</select>`
    : '<input type="range" min="1" max="24" step="1" value="1" class="svelte-range" data-page-mines>';
  const currencyButtons = currencyChoices.map(c =>
    `<button type="button" role="option" data-testid="coin-toggle-currency-${c.toLowerCase()}"><span class="content"><span data-ds-text="true">${c}</span></span><span title="${c.toLowerCase()}" data-ds-text="true">${c === 'BTC' ? btcSvg : coinSvg(c)}</span></button>`).join('');
  const body = `
<div id="navigation-container-header">
  <a href="/fr" data-testid="logo">Stake</a>
  <div data-testid="balance-toggle">
    <button type="button" data-testid="coin-toggle" aria-haspopup="listbox">
      <span class="content svelte-1jb7pu8"><span tag="span" class="ds-body-md" data-ds-text="true" style="max-width:12ch">$0.00</span></span>
      <span tag="span" title="btc" class="ds-body-md inline-flex" data-ds-text="true">${btcSvg}</span>
    </button>
    <div class="currencies" role="listbox">${currencyButtons}</div>
  </div>
  <button type="button" data-testid="wallet-button">Wallet</button>
  <span class="text-neutral-default edge-typography-body-md-strong" data-ds-text="true">stakeplayer77</span>
</div>
<div id="scrollable"><div class="parent svelte-1ka6h8w"><div class="ctainer svelte-1axx8fn"><div class="layout-spacing gap-6">
 <div class="game-layout svelte-e6f8qd">
  <div class="game-sidebar">
    <div class="tabs"><button type="button" data-testid="mode-manual">Manual</button><button type="button" data-testid="mode-auto">Auto</button></div>
    <label class="label-content"><span slot="label" data-ds-text="true">Bet Amount</span>
      <div data-testid="conversion-amount" class="conversion"><span data-ds-text="true">$0.00</span></div>
      <div class="input-wrap svelte-1l3b1p3"><input data-testid="input-game-amount" class="input spacing-expanded svelte-dka04o" type="text" step="0.00000001" value="0.00000000"><span title="btc" data-ds-text="true">${btcSvg}</span>
        <div class="input-button-wrap svelte-dka04o"><button type="button" data-testid="amount-halve">\u00BD</button><button type="button" data-testid="amount-double">2\u00D7</button></div></div>
    </label>
    <label><span slot="label" data-ds-text="true">Mines</span>${minesControl}</label>
    <label><span slot="label" data-ds-text="true">Gems</span><div class="input-wrap svelte-1l3b1p3"><input class="input spacing-expanded svelte-dka04o" type="text" disabled value="24" data-page-gems></div></label>
    <button type="button" data-testid="game-random-pick"><span data-ds-text="true">Random Pick</span></button>
    <button type="button" data-testid="bet-button" class="svelte-bet"><div data-loader-content="true"><span data-ds-text="true">Bet</span></div></button>
  </div>
  <div data-testid="game-mines" class="game-wrap"><div data-testid="game-mines-board" class="svelte-board">${tiles}</div></div>
 </div>
 <table class="bet-history"><thead><tr><th>Game</th><th>Bet Amount</th><th>Multiplier</th><th>Payout</th></tr></thead><tbody></tbody></table>
</div></div></div></div>`;
  const pageScript = `
(function(){
  document.addEventListener('click', e => {
    const toggle = e.target.closest('[data-testid="coin-toggle"]');
    const list = document.querySelector('.currencies');
    if (toggle) { list.classList.toggle('open'); return; }
    const choice = e.target.closest('[data-testid^="coin-toggle-currency-"]');
    if (choice) {
      const code = choice.getAttribute('data-testid').replace('coin-toggle-currency-','').toUpperCase();
      const t = document.querySelector('[data-testid="coin-toggle"] [title]');
      t.setAttribute('title', code.toLowerCase());
      t.innerHTML = choice.querySelector('[title]').innerHTML;
      list.classList.remove('open');
      return;
    }
    if (!e.target.closest('.currencies')) list.classList.remove('open');
  });
  document.addEventListener('input', e => {
    const m = e.target.closest('[data-page-mines], [data-testid="mines-count"]');
    if (m) { const g = document.querySelector('[data-page-gems]'); if (g) g.value = String(25 - Number(m.value)); }
  });
})();`;
  // Stake is an SPA: the shell is served first, the Mines UI is rendered after hydration.
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<script src="${SCRIPT_URL}"></script>
<style>${css}</style><title>Mines | Stake</title></head><body><div id="svelte"></div>
<script>setTimeout(function(){ document.getElementById('svelte').innerHTML = ${JSON.stringify(body)}; ${pageScript.replace(/<\/script>/g, '<\\/script>')} }, 500);</script>
</body></html>`;
}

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
  const result = { script: SCRIPT, label: LABEL, control: CONTROL, errors: [], console: [], blocked: [], steps: [], taps: [] };
  let currentStep = 'load';
  try {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2.75, userAgent: UA, serviceWorkers: 'block' });
    const page = await ctx.newPage();
    await ctx.route('**/*', route => {
      const url = route.request().url();
      if (url === PAGE_URL) return route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: pageHtml() });
      if (url === SCRIPT_URL) return route.fulfill({ status: 200, contentType: 'application/javascript; charset=utf-8', body: scriptSource });
      result.blocked.push(url.slice(0, 120));
      return route.abort('blockedbyclient');
    });
    await page.exposeFunction('__harnessReport', rec => { result.errors.push({ ...rec, step: currentStep, t: Date.now() }); });
    await page.addInitScript({ content: GM_SHIM });
    await page.addInitScript({
      content: `
      try { if (localStorage.getItem('athr_active_currency') === null) localStorage.setItem('athr_active_currency','BTC'); } catch (_) {}
      window.addEventListener('error', e => window.__harnessReport({ source: 'window.error', message: String(e.message), filename: String(e.filename||''), lineno: e.lineno, colno: e.colno, stack: e.error && e.error.stack ? String(e.error.stack) : null }));
      window.addEventListener('unhandledrejection', e => { const r = e.reason; window.__harnessReport({ source: 'unhandledrejection', message: r && r.message ? String(r.message) : String(r), stack: r && r.stack ? String(r.stack) : null }); });`
    });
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
      if (SHOTS) await page.screenshot({ path: path.join(OUT, `${LABEL}-${String(result.steps.length).padStart(2, '0')}-${name.replace(/\W+/g, '_')}.png`) }).catch(() => {});
    };
    // Real finger: tap the centre of the element's box and record what was actually under the finger.
    const tap = async (selector, nth = 0) => {
      const loc = page.locator(selector).nth(nth);
      await loc.scrollIntoViewIfNeeded({ timeout: 3000 }).catch(() => {});
      const box = await loc.boundingBox();
      if (!box) { result.taps.push({ selector, nth, ok: false }); return false; }
      const x = box.x + box.width / 2, y = box.y + box.height / 2;
      const hit = await page.evaluate(([px, py, sel, n]) => {
        const el = document.elementFromPoint(px, py), target = document.querySelectorAll(sel)[n];
        return { under: el ? `${el.tagName.toLowerCase()}${el.id ? '#' + el.id : ''}${el.className && typeof el.className === 'string' ? '.' + el.className.split(' ')[0] : ''}` : null, onTarget: !!(el && target && (el === target || target.contains(el))) };
      }, [x, y, selector, nth]);
      result.taps.push({ selector, nth, ...hit });
      await page.touchscreen.tap(x, y);
      return true;
    };
    const TILE = '[data-testid="game-mines-board"] > button.tile';
    const gotoStart = Date.now();

    await step('goto', () => page.goto(PAGE_URL, { waitUntil: 'domcontentloaded' }), 2200);
    await step('fund-wallet-in-startup-modal', async () => {
      if (!(await page.locator('#sudo-balance-modal').isVisible().catch(() => false))) { await tap('#sudo-fab'); await page.waitForTimeout(500); }
      await page.fill('#sudo-usd-input', '5000', { timeout: 3000 });
      await tap('#sudo-set-btn');
      await page.waitForTimeout(800);
      if (await page.locator('#sudo-close-btn').isVisible().catch(() => false)) await tap('#sudo-close-btn');
    }, 1000);
    await step('open-tools-launcher', async () => { await tap('#athr-mobile-launcher'); }, 900);
    await step('open-settings', async () => {
      const opened = await page.evaluate(() => {
        const btn = [...document.querySelectorAll('#balance-ui button, #balance-ui [role="button"]')].find(b => /settings/i.test((b.id || '') + (b.title || '') + (b.getAttribute('aria-label') || '') + (b.textContent || '')));
        if (!btn) return false; btn.scrollIntoView(); const r = btn.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2];
      });
      if (opened) await page.touchscreen.tap(opened[0], opened[1]);
      else result.taps.push({ selector: 'settings-button', ok: false });
    }, 900);
    await step('close-panels', async () => { await page.keyboard.press('Escape'); await tap('#athr-mobile-launcher').catch(() => {}); }, 600);

    for (let i = 0; i < 9; i += 1) {
      await step(`tap-tile-${i + 1}`, async () => { await tap(TILE, i); }, 400);
    }
    await step('idle-after-9-selected-3s', async () => {}, 3000);
    await step('unselect-tile-1', async () => { await tap(TILE, 0); }, 600);
    await step('reselect-tile-1', async () => { await tap(TILE, 0); }, 600);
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
      await step('open-wallet-fab', async () => { await tap('#sudo-fab'); }, 900);
      await step('wallet-change-currency-ETH', async () => { await page.selectOption('#sudo-currency-select', 'ETH', { timeout: 3000 }); }, 600);
      await step('wallet-apply', async () => { await tap('#sudo-set-btn'); }, 1200);
      await step('wallet-reopen-select-BTC-apply', async () => {
        if (!(await page.locator('#sudo-balance-modal').isVisible().catch(() => false))) await tap('#sudo-fab');
        await page.waitForTimeout(500);
        await page.selectOption('#sudo-currency-select', 'BTC', { timeout: 3000 });
        await page.fill('#sudo-usd-input', '5000', { timeout: 3000 }).catch(() => {});
        await page.locator('#sudo-usd-input').dispatchEvent('input').catch(() => {});
        await tap('#sudo-set-btn');
      }, 1200);
      await step('wallet-close', async () => { if (await page.locator('#sudo-close-btn').isVisible().catch(() => false)) await tap('#sudo-close-btn'); }, 600);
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
  const untouched = result.taps.filter(t => t.ok === false || t.onTarget === false);
  if (untouched.length) console.log('\ntaps not landing on target:', JSON.stringify(untouched).slice(0, 600));
  console.log('\nfinal:', JSON.stringify(result.final));
  console.log('health:', JSON.stringify(result.health).slice(0, 700));
  console.log(`blocked requests: ${result.blocked.length} (${[...new Set(result.blocked.map(u => u.split('?')[0]))].slice(0, 5).join(', ')})`);
  console.log('full json:', path.relative(process.cwd(), file));
})();
