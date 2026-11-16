'use strict';

const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const acorn = require(path.join(__dirname, '..', 'animation-tools', 'node_modules', 'acorn'));
const { chromium } = require(path.join(__dirname, '..', 'animation-tools', 'node_modules', 'playwright'));
const { PAGE_URL, pageHtml } = require('../rework/harness/page-fixture.cjs');

function injectTestBridge(source) {
    const ast = acorn.parse(source, { ecmaVersion: 'latest', sourceType: 'script' });
    const statement = ast.body.find(node =>
        node.type === 'ExpressionStatement'
        && node.expression?.callee?.type === 'FunctionExpression'
        && source.slice(node.start, node.end).includes('function beginBetSession(')
    );
    if (!statement) throw new Error('Could not find the ATHR runtime wrapper in candidate.');

    const hook = [
        'window.__currencyFixesTest = {',
        '    bridge: createATHRV26WalletBridge(),',
        '    prefs: () => {',
        '        const mode = getDisplayAmountMode();',
        '        return { mode, fiatCode: getLocalCurrencyCode(), displayCurrencyCode: getStakeDisplayCurrencyCode(), displayCryptoInFiat: mode !== "CRYPTO", stored: localStorage.getItem("athr_pref_fiat") };',
        '    },',
        '    sync: () => syncDisplayModeFromStakeWalletSettings(document),',
        '    syncTooltips: () => syncATHRHeaderCryptoTooltips(document, activeGameCurrency),',
        '    setLocalRates: rates => {',
        '        for (const [code, rate] of Object.entries(rates)) {',
        '            stakeFiatRates[code] = rate;',
        '            stakeFiatRateUpdatedAt[code] = Date.now();',
        '        }',
        '    },',
        '    setCryptoRates: rates => Object.assign(CRYPTO_RATES, rates),',
        '    setCurrency: code => setActiveGameCurrency(code, { syncStake: false }),',
        '    setFakeBalance: enabled => { settings.enableFakeBalance = enabled; },',
        '    nativeBalance: code => getATHR26NativeBalance(code),',
        '    cryptoBalance: code => getCryptoBalance(code),',
        '    catalog: () => ({ crypto: [...ATHR26_CRYPTO_COINS], fiat: [...ATHR26_LOCAL_FIATS], supported: [...SUPPORTED_CURRENCY_CODES] })',
        '};'
    ].join('\n');
    const bodyEnd = statement.expression.callee.body.end;
    return source.slice(0, bodyEnd - 1) + hook + source.slice(bodyEnd - 1);
}

function nativeSettingsMarkup() {
    return [
        '<section id="native-wallet-settings" role="dialog" data-testid="wallet-modal" aria-label="Paramètres du portefeuille">',
        '  <h2>Paramètres du Porte-monnaie</h2>',
        '  <div class="native-setting-row">',
        '    <button id="native-display-switch" type="button" role="switch" aria-checked="false" aria-labelledby="native-display-label"></button>',
        '    <span id="native-display-label">Afficher la crypto en fiat</span>',
        '  </div>',
        '  <fieldset id="native-fiat-options" aria-label="Devise fiat">',
        '    <label><input type="radio" name="native-fiat" value="JPY" checked disabled> JPY</label>',
        '    <label><input type="radio" name="native-fiat" value="INR" disabled> INR</label>',
        '  </fieldset>',
        '</section>',
        '<div id="athr-currency-tooltip" role="tooltip">',
        '  <div class="tooltip-content"><div class="fiat-wrapper">',
        '    <span data-ds-text="true">0.00000000</span>',
        '    <span title="btc"><svg data-ds-icon="BTC" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"></circle></svg></span>',
        '  </div></div>',
        '</div>'
    ].join('\n');
}

async function run(candidatePath) {
    const candidate = fs.readFileSync(candidatePath, 'utf8');
    assert.equal(candidate.includes('PREF_FIAT_KEY'), false, 'The editor-local fiat preference key is removed');
    assert.equal(candidate.includes('sudo-pref-fiat-select'), false, 'The editor-local fiat selector is removed');
    assert.equal(candidate.includes('PREFERRED DISPLAY FIAT'), false, 'The editor-local fiat label is removed');
    assert.equal(candidate.includes("localStorage.getItem('athr_pref_fiat')"), false, 'Legacy fiat storage is never read');
    assert.equal(candidate.includes("localStorage.setItem('athr_pref_fiat'"), false, 'Legacy fiat storage is never written');
    assert(candidate.includes("localStorage.removeItem('athr_pref_fiat')"), 'Stale legacy fiat storage is cleared');
    // The compact editor replaces the old portfolio statistics with the site display.
    assert(candidate.includes('getDisplayMode: () => getDisplayAmountMode()') || candidate.includes('const fiat = getLocalCurrencyCode();'),
        'The editor uses native-synced display preferences');
    const script = injectTestBridge(candidate);
    const fixtureHtml = pageHtml('range');
    const environment = require(path.join(__dirname, '..', 'animation-tools', 'userscript-test-env.cjs'));
    const browser = await chromium.launch({
        executablePath: '/usr/local/bin/google-chrome',
        headless: true,
        args: ['--no-sandbox']
    });

    try {
        const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
        await context.addInitScript({ content: environment });
        await context.route('**/*', request =>
            request.request().isNavigationRequest()
                ? request.fulfill({ contentType: 'text/html', body: fixtureHtml })
                : request.abort()
        );
        const page = await context.newPage();
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));
        await page.goto(PAGE_URL);
        await page.waitForSelector('[data-testid="coin-toggle"]', { timeout: 5000 });
        await page.evaluate(markup => {
            localStorage.setItem('athr_pref_fiat', 'INR');
            document.body.insertAdjacentHTML('beforeend', markup);
            const switchEl = document.getElementById('native-display-switch');
            switchEl.addEventListener('click', () => {
                const enabled = switchEl.getAttribute('aria-checked') !== 'true';
                switchEl.setAttribute('aria-checked', String(enabled));
                document.querySelectorAll('input[name="native-fiat"]').forEach(input => { input.disabled = !enabled; });
                switchEl.dispatchEvent(new Event('change', { bubbles: true }));
            });
            document.querySelector('[data-testid="coin-toggle"]').setAttribute('aria-describedby', 'athr-currency-tooltip');
        }, nativeSettingsMarkup());
        await page.addScriptTag({ content: script });
        await page.waitForFunction(() => Boolean(window.__currencyFixesTest?.bridge), null, { timeout: 5000 });

        try {
            await page.waitForFunction(() => {
                const state = window.__currencyFixesTest?.prefs();
                return state?.mode === 'CRYPTO' && state.fiatCode === 'JPY';
            }, null, { timeout: 2500 });
        } catch (error) {
            const diagnostic = await page.evaluate(() => {
                const test = window.__currencyFixesTest;
                const before = test?.prefs();
                const syncResult = test?.sync();
                return {
                    before,
                    syncResult,
                    after: test?.prefs(),
                    dialogText: document.querySelector('#native-wallet-settings')?.textContent,
                    switch: document.querySelector('#native-display-switch')?.getAttribute('aria-checked'),
                    selectedFiat: document.querySelector('input[name="native-fiat"]:checked')?.value
                };
            });
            throw new Error('French wallet sync did not settle: ' + JSON.stringify(diagnostic) + ' (' + error.message + ')');
        }

        const catalog = await page.evaluate(() => window.__currencyFixesTest.catalog());
        assert.equal(catalog.crypto.length, 22, 'The complete 22-coin catalogue remains available');
        assert.equal(catalog.fiat.length, 75, 'The complete 75-fiat catalogue remains available');
        assert.equal(catalog.supported.length, 97, 'The bridge exposes all 97 supported currencies');
        for (const code of ['BTC', 'ETH', 'USDT', 'TRUMP', 'JPY', 'INR']) {
            assert(catalog.supported.includes(code), 'Missing supported currency ' + code);
        }

        let state = await page.evaluate(() => window.__currencyFixesTest.prefs());
        assert.equal(state.mode, 'CRYPTO', 'French native display-off state must use crypto');
        assert.equal(state.fiatCode, 'JPY', 'Selected JPY must be read even while fiat display is off');
        assert.equal(state.stored, null, 'A stale embedded-editor preference must be cleared');
        assert.deepEqual(await page.evaluate(() => window.__currencyFixesTest.bridge.getDisplayPreference()), {
            mode: 'CRYPTO',
            fiatCode: 'JPY',
            displayCurrencyCode: 'BTC',
            displayCryptoInFiat: false
        });

        await page.evaluate(() => {
            const test = window.__currencyFixesTest;
            test.setLocalRates({ JPY: 150, INR: 80 });
            test.setCryptoRates({ BTC: 50000 });
            test.setCurrency('BTC');
            test.bridge.setBalance('BTC', 2);
            test.setFakeBalance(true);
            test.syncTooltips();
        });
        let tooltip = await page.evaluate(() => ({
            raw: document.querySelector('#athr-currency-tooltip .fiat-wrapper > span[data-ds-text="true"]').textContent,
            fiat: document.querySelector('[data-athr-local-fiat-conversion="true"]')?.textContent || '',
            native: window.__currencyFixesTest.nativeBalance('BTC'),
            usd: window.__currencyFixesTest.cryptoBalance('BTC')
        }));
        assert.equal(tooltip.raw, '2.00000000');
        assert.match(tooltip.fiat, /15,000,000\.00/);
        assert.match(tooltip.fiat, /¥/);
        assert.match(tooltip.fiat, /JPY/);
        assert.match(tooltip.fiat, /Local demo/);
        assert.equal(tooltip.native, 2);
        assert.equal(tooltip.usd, 100000);

        await page.locator('#native-display-switch').click();
        await page.waitForFunction(() => {
            const state = window.__currencyFixesTest.prefs();
            return state.mode === 'LOCAL' && state.fiatCode === 'JPY';
        }, null, { timeout: 5000 });
        state = await page.evaluate(() => window.__currencyFixesTest.prefs());
        assert.equal(state.displayCryptoInFiat, true);
        assert.equal(state.stored, null);

        await page.evaluate(() => localStorage.setItem('athr_pref_fiat', 'JPY'));
        await page.locator('input[name="native-fiat"][value="INR"]').check();
        await page.waitForFunction(() => {
            const state = window.__currencyFixesTest.prefs();
            return state.mode === 'LOCAL' && state.fiatCode === 'INR';
        }, null, { timeout: 5000 });
        state = await page.evaluate(() => window.__currencyFixesTest.prefs());
        assert.equal(state.stored, null, 'The native INR selection must discard a stale JPY override');
        assert.equal((await page.evaluate(() => window.__currencyFixesTest.bridge.getDisplayPreference())).fiatCode, 'INR');
        await page.evaluate(() => window.__currencyFixesTest.syncTooltips());
        tooltip = await page.evaluate(() => ({
            fiat: document.querySelector('[data-athr-local-fiat-conversion="true"]')?.textContent || '',
            native: window.__currencyFixesTest.nativeBalance('BTC')
        }));
        assert.match(tooltip.fiat, /8,000,000\.00/);
        assert.match(tooltip.fiat, /₹/);
        assert.match(tooltip.fiat, /INR/);
        assert.equal(tooltip.native, 2);

        await page.evaluate(() => localStorage.setItem('athr_pref_fiat', 'JPY'));
        await page.locator('#native-display-switch').click();
        await page.waitForFunction(() => {
            const state = window.__currencyFixesTest.prefs();
            return state.mode === 'CRYPTO' && state.fiatCode === 'INR';
        }, null, { timeout: 5000 });
        const nativeControls = await page.evaluate(() => ({
            enabled: document.getElementById('native-display-switch').getAttribute('aria-checked'),
            selectedFiat: document.querySelector('input[name="native-fiat"]:checked').value,
            stored: localStorage.getItem('athr_pref_fiat')
        }));
        assert.deepEqual(nativeControls, { enabled: 'false', selectedFiat: 'INR', stored: null });
        await page.evaluate(() => localStorage.setItem('athr_pref_fiat', 'JPY'));
        state = await page.evaluate(() => window.__currencyFixesTest.prefs());
        assert.equal(state.mode, 'CRYPTO', 'A stale embedded-editor value cannot override the native crypto preference');
        assert.equal(state.fiatCode, 'INR', 'A stale embedded-editor value cannot replace native INR');
        await page.evaluate(() => window.__currencyFixesTest.bridge.setFiatPreference('JPY'));
        state = await page.evaluate(() => window.__currencyFixesTest.prefs());
        assert.equal(state.mode, 'CRYPTO');
        assert.equal(state.fiatCode, 'INR');
        assert.equal(state.stored, null, 'The bridge cannot restore a manual fiat override');

        const finalBalances = await page.evaluate(() => ({
            native: window.__currencyFixesTest.nativeBalance('BTC'),
            usd: window.__currencyFixesTest.cryptoBalance('BTC')
        }));
        assert.deepEqual(finalBalances, { native: 2, usd: 100000 }, 'Preference and tooltip sync must not mutate local-demo wallet units');
        assert.deepEqual(errors, [], 'The offline browser fixture must have no runtime errors');
        await context.close();
        console.log('PASS French native fiat toggle, JPY/INR selection, stale override removal, bridge preference, tooltip conversion, 22/75 catalogue, and local balance invariance');
    } finally {
        await browser.close();
    }
}

const candidatePath = process.argv[2];
if (!candidatePath) {
    console.error('Usage: node currency-fixes.test.cjs <patched-userscript-path>');
    process.exit(2);
}

run(path.resolve(process.cwd(), candidatePath)).catch(error => {
    console.error(error);
    process.exitCode = 1;
});
