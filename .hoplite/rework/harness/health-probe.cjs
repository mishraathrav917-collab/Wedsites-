'use strict';
// Probe: what does the Health module do when a userscript-origin error/rejection reaches window?
//   node .hoplite/rework/harness/health-probe.cjs [script.user.js]
// Dispatches a synthetic ErrorEvent / unhandledrejection with a userscript filename/stack and reports
// whether the notice appears and whether Health's own handler throws while handling it.
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('../../animation-tools/node_modules/playwright');
const GM_SHIM = require('../../animation-tools/userscript-test-env.cjs');
const { PAGE_URL, SCRIPT_URL, pageHtml } = require('./page-fixture.cjs');

const SCRIPT = path.resolve(process.argv[2] || path.join(__dirname, '../../../original-file-animation-fixed.user.js'));
const lines = fs.readFileSync(SCRIPT, 'utf8').split('\n');

(async () => {
  const browser = await chromium.launch({ executablePath: '/usr/local/bin/google-chrome', headless: true, args: ['--no-sandbox'] });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  await ctx.route('**/*', route => {
    const url = route.request().url();
    if (url === PAGE_URL) return route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: pageHtml('range') });
    if (url === SCRIPT_URL) return route.fulfill({ status: 200, contentType: 'application/javascript; charset=utf-8', body: fs.readFileSync(SCRIPT, 'utf8') });
    return route.abort();
  });
  const seen = [];
  await page.exposeFunction('__seen', r => seen.push(r));
  await page.addInitScript({ content: GM_SHIM });
  await page.addInitScript({ content: `
    localStorage.setItem('athr_show_on_load', 'false');
    window.addEventListener('error', e => window.__seen({ kind: 'error', message: String(e.message), filename: String(e.filename), line: e.lineno, col: e.colno }));
    window.addEventListener('unhandledrejection', e => window.__seen({ kind: 'rejection', message: String(e.reason && e.reason.message || e.reason) }));` });
  await page.goto(PAGE_URL);
  await page.waitForTimeout(3000);
  const before = seen.length;
  await page.evaluate(() => window.dispatchEvent(new ErrorEvent('error', {
    message: 'synthetic userscript error', filename: 'chrome-extension://x/userscript.html?name=ATHR-Multi-Wallet-Mines.user.js&id=1', lineno: 1, colno: 1
  })));
  await page.waitForTimeout(800);
  const notice = await page.evaluate(() => document.getElementById('athr-health-notice')?.textContent.trim().replace(/\s+/g, ' ') || null);
  const stored = await page.evaluate(() => { try { return JSON.parse(localStorage.getItem('ATHR_HEALTH_REPORT_V1') || 'null')?.queue?.map(q => ({ code: q.code, state: q.state, metadata: q.metadata })); } catch (e) { return String(e); } });
  const summary = await page.evaluate(() => document.querySelector('#athr-health-settings summary')?.textContent || '(no #athr-health-settings summary element)');
  console.log('notice:', notice);
  console.log('health summary element:', summary, '| #athr-health-status present:', await page.evaluate(() => !!document.getElementById('athr-health-status')));
  console.log('stored queue:', JSON.stringify(stored));
  console.log('errors seen after synthetic event:');
  for (const e of seen.slice(before)) {
    const m = /userscript\.html\?name=[^:]*:(\d+):(\d+)/.exec(String(e.filename || '')) || [];
    console.log(' ', JSON.stringify(e).slice(0, 200), e.line ? `-> ${(lines[e.line - 1] || '').trim().slice(0, 140)}` : '', m[1] || '');
  }
  await browser.close();
})();
