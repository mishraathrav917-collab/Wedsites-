// Captures the Tools panel on a phone-sized viewport with the userscript decoded
// as ISO-8859-1, matching the phone's userscript manager.
const fs = require('fs');
const { chromium } = require('../animation-tools/node_modules/playwright');

const script = fs.readFileSync(process.argv[2] || 'original-file-animation-fixed.user.js');
const out = process.argv[3] || '.hoplite/artifacts/tools-panel-fixed.png';
const html = '<!doctype html><html><head><meta charset="utf-8"><script src="/userscript.html?name=ATHR.user.js"></script></head>'
    + '<body style="background:#0f212e"><input type="range" min="1" max="24" step="1" value="1"></body></html>';

(async () => {
    const browser = await chromium.launch({ executablePath: '/usr/local/bin/google-chrome', headless: true, args: ['--no-sandbox'] });
    try {
        const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
        await context.addInitScript({ content: require('../animation-tools/userscript-test-env.cjs') });
        await context.addInitScript(() => localStorage.setItem('athr_show_on_load', 'false'));
        await context.route('**/*', route => {
            if (route.request().url().includes('/userscript.html')) return route.fulfill({ contentType: 'text/javascript; charset=iso-8859-1', body: script });
            if (route.request().isNavigationRequest()) return route.fulfill({ contentType: 'text/html; charset=utf-8', body: html });
            return route.abort();
        });
        const page = await context.newPage();
        await page.goto('https://stake.ac/fr/casino/games/mines');
        await page.waitForFunction(() => window.fakeMinesScriptActive === true, null, { timeout: 8000 });
        await page.waitForTimeout(800);
        await page.evaluate(() => document.getElementById('athr-mobile-launcher')?.click());
        await page.waitForTimeout(500);
        await page.evaluate(() => {
            const panel = document.getElementById('balance-ui');
            if (panel && !panel.classList.contains('tm-settings-open')) document.getElementById('balance-ui-settings-btn')?.click();
        });
        await page.waitForTimeout(700);
        const state = await page.evaluate(() => ({
            subtitle: document.querySelector('#balance-ui .athr-brand-subtitle')?.textContent,
            health: document.querySelector('#athr-health-settings > summary')?.textContent
        }));
        await page.screenshot({ path: out });
        console.log(JSON.stringify(state));
    } finally {
        await browser.close();
    }
})().catch(error => { console.error(error); process.exitCode = 1; });
