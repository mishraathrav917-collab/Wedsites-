'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { findFunction, parse, patchSource } = require('./wallet-fix.cjs');

const baselinePath = path.resolve(__dirname, 'baseline.user.js');
const baseline = fs.readFileSync(baselinePath, 'utf8');
const patched = patchSource(baseline);
assert.notEqual(patched, baseline, 'patch should update the scoped functions');
function withoutWalletTargets(source) {
    const nodes = ['syncActiveGameCurrencyFromDOM', 'getATHRTooltipSnapshot']
        .map(name => ({ name, ...findFunction(parse(source), name) }))
        .sort((a, b) => b.start - a.start);
    let result = source;
    for (const node of nodes) {
        result = result.slice(0, node.start) + `/* ${node.name} */` + result.slice(node.end);
    }
    return result;
}
assert.equal(withoutWalletTargets(patched), withoutWalletTargets(baseline), 'only the two wallet functions are patched');
const nativePrefsBefore = baseline.slice(findFunction(parse(baseline), 'syncDisplayModeFromStakeWalletSettings').start, findFunction(parse(baseline), 'syncDisplayModeFromStakeWalletSettings').end);
const nativePrefsAfterNode = findFunction(parse(patched), 'syncDisplayModeFromStakeWalletSettings');
assert.equal(patched.slice(nativePrefsAfterNode.start, nativePrefsAfterNode.end), nativePrefsBefore, 'native fiat settings remain handled by the existing parser');
assert.match(patched, /LOCAL DEMO/i);
assert.match(patched, /NOT REAL FUNDS/i);
assert.match(patched, /SUPPORTED_CURRENCY_CODES/);
assert.match(patched, /ATHR26_LOCAL_FIATS/);
parse(patched);

function loadFunction(source, name, scope) {
    const node = findFunction(parse(source), name);
    const code = `(${source.slice(node.start, node.end)})`;
    return new vm.Script(code, { filename: name }).runInNewContext(scope);
}

let conversionRefreshes = 0;
let uiRefreshes = 0;
let persisted = 0;
const scope = {
    activeBetSession: null,
    activeGameCurrency: 'BTC',
    selectedBalanceCurrency: 'BTC',
    currentBalance: 0,
    manualActiveCurrency: null,
    athrWiringState: {
        candidateCurrency: null,
        candidateCount: 0,
        lastConfirmedCurrency: 'BTC',
        pendingTrustedCurrency: null,
        pendingTrustedAt: 0
    },
    settings: { localCurrencyCode: 'INR', displayAmountMode: 'USD' },
    getActiveCurrencyButton: () => ({
        textContent: 'PLN 0,00',
        getAttribute: () => null
    }),
    getNativeCurrencyFromToggleButton: () => 'ETH',
    getCryptoBalance: code => code === 'ETH' ? 1234.56 : 987.65,
    persistSettings: () => { persisted += 1; },
    updateCurrencyConversion: () => { conversionRefreshes += 1; },
    updateBalanceUI: () => { uiRefreshes += 1; }
};
const syncCurrency = loadFunction(patched, 'syncActiveGameCurrencyFromDOM', scope);
assert.equal(syncCurrency(), 'ETH');
assert.equal(scope.activeGameCurrency, 'ETH', 'native crypto changes apply on the first observation');
assert.equal(scope.selectedBalanceCurrency, 'ETH');
assert.equal(scope.currentBalance, 1234.56, 'USD-equivalent ledger value is retained across coin selection');
assert.equal(scope.settings.localCurrencyCode, 'INR', 'native fiat preferences remain owned by the existing wallet-settings sync');
assert.equal(scope.settings.displayAmountMode, 'USD');
assert.equal(conversionRefreshes, 1);
assert.equal(uiRefreshes, 1);
assert.equal(persisted, 1);

scope.activeBetSession = { currency: 'BTC' };
scope.activeGameCurrency = 'ETH';
scope.currentBalance = 0;
assert.equal(syncCurrency(), 'BTC', 'an active bet keeps its frozen currency');
assert.equal(scope.currentBalance, 987.65, 'frozen bet balance comes from its existing USD-equivalent ledger');

let ariaQueries = 0;
const contentNode = {};
const owner = { isConnected: true };
const trigger = {
    isConnected: true,
    getAttribute: name => name === 'aria-describedby' ? 'tooltip-1' : null
};
const host = { id: 'tooltip-1', isConnected: true, closest: () => null };
const snapshot = { code: 'BTC', usdValue: 321 };
const tooltipScope = {
    document: {
        querySelectorAll: selector => {
            ariaQueries += 1;
            assert.equal(selector, '[aria-describedby~="tooltip-1"]');
            return [trigger];
        }
    },
    getATHRAmountOwner: element => element === trigger ? owner : null,
    isATHRTooltipNearOwner: () => false,
    athrAmountTrigger: null,
    athrMoneySnapshots: new Map([[owner, snapshot]]),
    settings: { enableFakeBalance: true },
    activeGameCurrency: 'BTC',
    ensureCurrencyRegistered: code => code,
    getCryptoBalance: () => 0,
    getActiveCurrencyButton: () => null
};
const getTooltipSnapshot = loadFunction(patched, 'getATHRTooltipSnapshot', tooltipScope);
assert.equal(getTooltipSnapshot(host, contentNode, 'BTC'), snapshot);
assert.equal(getTooltipSnapshot(host, contentNode, 'BTC'), snapshot);
assert.equal(ariaQueries, 1, 'repeated tooltip scroll updates reuse the aria owner instead of rescanning the document');

console.log('wallet patch regression checks passed');
