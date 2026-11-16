// Loads the userscript from a userscript-like URL (so the Health module treats
// its errors as script errors), reloads three times within a minute, and reports
// uncaught errors plus any Health notice text.
const fs = require('fs');
const { chromium } = require('../animation-tools/node_modules/playwright');

const file = process.argv[2] || 'original-file-animation-fixed.user.js';
const script = fs.readFileSync(file);
const html = '<!doctype html><html><head><meta charset="utf-8"><script src="/userscript.html?name=ATHR-Multi-Wallet-Mines.user.js"></script></head>'
    + '<body style="background:#0f212e"><input type="range" min="1" max="24" step="1" value="1"></body></html>';

(async () => {
    const browser = await chromium.launch({ executablePath: '/usr/local/bin/google-chrome', headless: true, args: ['--no-sandbox'] });
    try {
        const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
        await context.addInitScript({ content: require('../animation-tools/userscript-test-env.cjs') });
        await context.route('**/*', route => {
            if (route.request().url().includes('/userscript.html')) return route.fulfill({ contentType: 'text/javascript; charset=utf-8', body: script });
            if (route.request().isNavigationRequest()) return route.fulfill({ contentType: 'text/html; charset=utf-8', body: html });
            return route.abort();
        });
        const page = await context.newPage();
        const errors = [];
        page.on('pageerror', error => errors.push(`${error.message} @ ${(error.stack || '').split('\n')[1] || ''}`.trim()));
        await page.goto('https://stake.ac/fr/casino/games/mines');
        await page.waitForFunction(() => window.fakeMinesScriptActive === true, null, { timeout: 8000 });
        for (let i = 0; i < 3; i += 1) {
            await page.reload();
            await page.waitForFunction(() => window.fakeMinesScriptActive === true, null, { timeout: 8000 });
        }
        await page.waitForTimeout(3500);
        const result = await page.evaluate(() => ({
            notice: document.getElementById('athr-health-notice')?.innerText.replace(/\s+/g, ' ').trim() || null,
            panelSummary: document.querySelector('#athr-health-settings > summary')?.textContent || null,
            panelHasStatus: !!document.getElementById('athr-health-status'),
            queue: Array.from(document.querySelectorAll('#athr-health-queue li')).map(item => item.textContent)
        }));
        console.log(JSON.stringify({ file, errors: [...new Set(errors)], ...result }, null, 1));
    } finally {
        await browser.close();
    }
})().catch(error => { console.error(error); process.exitCode = 1; });
