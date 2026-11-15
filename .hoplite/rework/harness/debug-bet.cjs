'use strict';
// Scratch probe: why does Bet say "Please enter a valid bet amount"?
const fs = require('node:fs');
const path = require('node:path');

const { chromium } = require('../../animation-tools/node_modules/playwright');
const GM_SHIM = require('../../animation-tools/userscript-test-env.cjs');
const SCRIPT = path.resolve(process.argv[2] || path.join(__dirname, '../../../original-file-animation-fixed.user.js'));
(async () => {
  const mod = require('./page-fixture.cjs');
  const browser = await chromium.launch({ executablePath: '/usr/local/bin/google-chrome', headless: true, args: ['--no-sandbox'] });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  await ctx.route('**/*', route => {
    const url = route.request().url();
    if (url === mod.PAGE_URL) return route.fulfill({ status: 200, contentType: 'text/html', body: mod.pageHtml('range') });
    if (url === mod.SCRIPT_URL) return route.fulfill({ status: 200, contentType: 'application/javascript', body: fs.readFileSync(SCRIPT, 'utf8') });
    return route.abort();
  });
  page.on('pageerror', e => console.log('PAGEERROR', e.message));
  page.on('dialog', d => { console.log('DIALOG', d.message()); d.dismiss(); });
  await page.addInitScript({ content: GM_SHIM });
  await page.goto(mod.PAGE_URL);
  await page.waitForTimeout(2500);
  const info = async label => console.log(label, JSON.stringify(await page.evaluate(() => ({
    fake: document.querySelector('#fake-bet-input')?.value,
    conv: document.querySelector('[data-testid="conversion-amount"]')?.textContent.trim(),
    wrappers: document.querySelectorAll('[data-tm-fake-wrapper]').length,
    balanceHeader: document.querySelector('[data-testid="coin-toggle"]')?.textContent.trim().replace(/\s+/g, ' ')
  }))));
  await info('initial');
  await page.fill('#sudo-usd-input', '5000');
  await page.evaluate(() => document.querySelector('#sudo-set-btn').click());
  await page.waitForTimeout(600);
  await page.evaluate(() => document.querySelector('#sudo-close-btn').click());
  await page.evaluate(() => document.querySelector('#balance-ui-minimize-btn').click());
  await page.waitForTimeout(500);
  await info('funded');
  await page.locator('#fake-bet-input').fill('10');
  await info('after fill (sync)');
  await page.waitForTimeout(300);
  await info('after fill +300ms');
  await page.locator('#fake-bet-input').blur();
  await page.waitForTimeout(300);
  await info('after blur');
  await page.evaluate(() => document.querySelector('[data-testid="bet-button"]').click());
  await page.waitForTimeout(800);
  await info('after bet click');
  await browser.close();
})();
