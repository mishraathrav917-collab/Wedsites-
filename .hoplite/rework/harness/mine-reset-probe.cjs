'use strict';
// Probe: after a mine ends the round, does tapping the board reset it?
const fs = require('node:fs');
const acorn = require('../../animation-tools/node_modules/acorn');
const { chromium } = require('../../animation-tools/node_modules/playwright');
const GM_SHIM = require('../../animation-tools/userscript-test-env.cjs');
const mod = require('./page-fixture.cjs');
const raw = fs.readFileSync('original-file-animation-fixed.user.js', 'utf8');
const main = acorn.parse(raw, { ecmaVersion: 'latest' }).body.find(n => n.type === 'ExpressionStatement' && n.expression?.callee?.type === 'FunctionExpression' && raw.slice(n.start, n.end).includes('function beginBetSession(')).expression.callee;
const hook = 'window.__flags=()=>({active:!!activeBetSession,cashoutProcessing,athrBetGridLoading,bombHit,mainGrid:!!getATHRMainGrid(),tiles:getATHRMainGridTiles().length});';
const script = raw.slice(0, main.body.end - 1) + hook + raw.slice(main.body.end - 1);
const TILE = '[data-testid="game-mines-board"] > button.tile';
(async () => {
  const browser = await chromium.launch({ executablePath: '/usr/local/bin/google-chrome', headless: true, args: ['--no-sandbox'] });
  try {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const page = await ctx.newPage();
    await ctx.route('**/*', route => {
      const url = route.request().url();
      if (url === mod.PAGE_URL) return route.fulfill({ status: 200, contentType: 'text/html', body: mod.pageHtml('range') });
      if (url === mod.SCRIPT_URL) return route.fulfill({ status: 200, contentType: 'application/javascript', body: script });
      return route.abort();
    });
    page.on('pageerror', e => console.log('PAGEERROR', e.message));
    await page.addInitScript({ content: GM_SHIM });
    await page.goto(mod.PAGE_URL);
    await page.waitForFunction(() => window.fakeMinesScriptActive === true, null, { timeout: 8000 });
    await page.fill('#sudo-usd-input', '5000'); await page.locator('#sudo-set-btn').click();
    await page.locator('#balance-ui-minimize-btn').click().catch(() => {});
    await page.locator('#fake-bet-input').tap(); await page.keyboard.press('Control+A'); await page.keyboard.type('10'); await page.waitForTimeout(400);
    const board = async label => console.log(label, JSON.stringify({ ...(await page.evaluate(() => window.__flags())), ...(await page.evaluate(sel => { const t = [...document.querySelectorAll(sel)]; return { revealed: t.filter(x => x.dataset.revealed === 'true').length, mine: t.filter(x => x.classList.contains('mine')).length, gem: t.filter(x => x.classList.contains('gem')).length, disabled: t.filter(x => x.disabled).length, bet: document.querySelector('[data-testid=bet-button],[data-testid=cashout-button]')?.textContent.trim() }; }, TILE)) }));
    await page.locator('button[data-testid="bet-button"]').tap(); await page.waitForTimeout(1500);
    await board('after-bet');
    for (let i = 0; i < 25; i += 1) {
      const mine = await page.evaluate(sel => [...document.querySelectorAll(sel)].some(x => x.classList.contains('mine')), TILE);
      if (mine) break;
      await page.locator(TILE).nth(i).tap(); await page.waitForTimeout(700); if (i < 3) await board('after-tile-' + i);
    }
    await page.waitForTimeout(2500);
    await board('after-mine');
    const hit = await page.evaluate(() => { const b = document.querySelector('[data-testid="game-mines-board"]').getBoundingClientRect(); const el = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2); return el?.closest('button.tile') ? 'tile ' + el.closest('button.tile').dataset.gameTileIndex : el?.className; });
    console.log('board-centre-hit', hit);
    await page.evaluate(() => { window.__ev = []; ['pointerdown','pointerup','touchstart','touchend','mousedown','mouseup','click'].forEach(t => document.addEventListener(t, e => window.__ev.push(t + ':' + (e.target.closest?.('button.tile') ? 'tile' : e.target.tagName)), true)); });
    const box = await page.locator(TILE).nth(12).boundingBox();
    await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2); await page.waitForTimeout(1200);
    console.log('events', JSON.stringify(await page.evaluate(() => window.__ev)));
    await board('after-disabled-tile-tap');
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
