// Loads a userscript the way a manager with a legacy charset would and reports
// the visible text of the elements that showed mojibake on the phone.
const fs = require('fs');
const { chromium } = require('../animation-tools/node_modules/playwright');

const file = process.argv[2];
const charset = process.argv[3] || 'iso-8859-1';
const script = fs.readFileSync(file);
const html = '<!doctype html><html><head><meta charset="utf-8"><script src="/userscript.html?name=ATHR.user.js"></script></head>'
    + '<body style="background:#0f212e"><input type="range" min="1" max="24" step="1" value="1"></body></html>';

(async () => {
    const browser = await chromium.launch({ executablePath: '/usr/local/bin/google-chrome', headless: true, args: ['--no-sandbox'] });
    try {
        const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
        await context.addInitScript({ content: require('../animation-tools/userscript-test-env.cjs') });
        await context.route('**/*', route => {
            const url = route.request().url();
            if (url.includes('/userscript.html')) return route.fulfill({ contentType: `text/javascript; charset=${charset}`, body: script });
            if (route.request().isNavigationRequest()) return route.fulfill({ contentType: 'text/html; charset=utf-8', body: html });
            return route.abort();
        });
        const page = await context.newPage();
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));
        await page.goto('https://stake.ac/fr/casino/games/mines');
        await page.waitForFunction(() => window.fakeMinesScriptActive === true, null, { timeout: 8000 });
        await page.waitForTimeout(400);
        await page.evaluate(() => document.getElementById('sudo-fab')?.click());
        await page.waitForTimeout(700);
        const texts = await page.evaluate(() => ({
            subtitle: document.querySelector('#balance-ui .athr-brand-subtitle')?.textContent,
            fab: document.getElementById('sudo-fab')?.textContent.trim().slice(0, 4),
            applied: document.getElementById('sudo-saved-msg')?.textContent,
            chips: Array.from(document.querySelectorAll('#athr-quick-chips .athr-chip-btn')).slice(0, 3).map(chip => chip.textContent)
        }));
        console.log(JSON.stringify({ file, charset, texts, errors }));
    } finally {
        await browser.close();
    }
})().catch(error => { console.error(error); process.exitCode = 1; });
