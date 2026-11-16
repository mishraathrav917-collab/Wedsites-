// Phone-sized capture of the single combined Tools panel (ISO-8859-1 decoding,
// like the phone), plus structural facts about the merged wallet section.
const fs = require('fs');
const { chromium } = require('../animation-tools/node_modules/playwright');

const script = fs.readFileSync(process.argv[2] || 'original-file-animation-fixed.user.js');
const out = process.argv[3] || '.hoplite/artifacts/combined-panel.png';
const html = '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><script src="/userscript.html?name=ATHR.user.js"></script></head>'
    + '<body style="background:#0f212e;margin:0"><input type="range" min="1" max="24" step="1" value="1"></body></html>';

(async () => {
    const browser = await chromium.launch({ executablePath: '/usr/local/bin/google-chrome', headless: true, args: ['--no-sandbox'] });
    try {
        const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
        await context.addInitScript({ content: require('../animation-tools/userscript-test-env.cjs') });
        await context.addInitScript(() => localStorage.setItem('athr_balances', JSON.stringify({ btc: 1.5, usdt: 2500 })));
        await context.route('**/*', route => {
            if (route.request().url().includes('/userscript.html')) return route.fulfill({ contentType: 'text/javascript; charset=iso-8859-1', body: script });
            if (route.request().isNavigationRequest()) return route.fulfill({ contentType: 'text/html; charset=utf-8', body: html });
            return route.abort();
        });
        const page = await context.newPage();
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));
        await page.goto('https://stake.ac/fr/casino/games/mines');
        await page.waitForFunction(() => window.fakeMinesScriptActive === true, null, { timeout: 8000 });
        await page.waitForTimeout(600);
        await page.evaluate(() => {
            const panel = document.getElementById('balance-ui');
            if (panel && panel.style.display === 'none') document.getElementById('athr-mobile-launcher')?.click();
        });
        await page.locator('#sudo-wallet-launcher').click();
        await page.waitForTimeout(700);
        const facts = await page.evaluate(() => {
            const host = document.getElementById('athr-v26-wallet-host');
            const shadow = host?.shadowRoot;
            const panel = document.getElementById('balance-ui');
            return {
                hostInsidePanel: !!(host && panel && panel.contains(host)),
                hostAfterHeader: host?.previousElementSibling?.id || null,
                floatingButton: !!document.getElementById('sudo-fab'),
                overlayInDocument: !!document.getElementById('sudo-balance-modal'),
                editorInPanel: !!shadow?.getElementById('sudo-balance-modal'),
                closeHidden: shadow?.getElementById('sudo-close-btn')?.style.display === 'none',
                title: shadow?.querySelector('h2')?.textContent || null,
                chips: Array.from(shadow?.querySelectorAll('.athr-chip-btn') || []).slice(0, 3).map(chip => chip.textContent),
                subtitle: panel?.querySelector('.athr-brand-subtitle')?.textContent || null,
                openWalletButton: !!document.getElementById('athr-open-v26-wallet'),
                hostWidth: Math.round(host?.getBoundingClientRect().width || 0),
                panelWidth: Math.round(panel?.getBoundingClientRect().width || 0),
                panelHeight: Math.round(panel?.getBoundingClientRect().height || 0),
                panelInsets: {top:getComputedStyle(panel).top,bottom:getComputedStyle(panel).bottom,minHeight:getComputedStyle(panel).minHeight,height:getComputedStyle(panel).height},
                overflowX: shadow ? Array.from(shadow.querySelectorAll('*')).some(node => node.getBoundingClientRect().right > (panel.getBoundingClientRect().right + 1) && node.getClientRects().length && getComputedStyle(node).overflowX !== 'auto' && !node.closest('#athr-quick-chips')) : null
            };
        });
        await page.screenshot({ path: out });
        if (facts.panelHeight > 540) throw new Error('Compact panel is too tall: ' + facts.panelHeight);
        if (facts.overflowX) throw new Error('Compact panel overflows the screen');
        console.log(JSON.stringify({ errors, ...facts }, null, 1));
    } finally {
        await browser.close();
    }
})().catch(error => { console.error(error); process.exitCode = 1; });
