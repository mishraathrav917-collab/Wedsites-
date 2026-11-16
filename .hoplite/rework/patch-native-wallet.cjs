const fs=require('fs'),acorn=require('../animation-tools/node_modules/acorn');
let source=fs.readFileSync('original-file-animation-fixed.user.js','utf8');
function replaceFunction(name,body){
 const ast=acorn.parse(source,{ecmaVersion:'latest'});let target;
 function walk(n){if(!n||typeof n!=='object')return;if(n.type==='FunctionDeclaration'&&n.id.name===name)target=n;for(const v of Object.values(n)){if(Array.isArray(v))v.forEach(walk);else if(v&&typeof v==='object')walk(v);}}
 walk(ast);if(!target)throw Error('Missing '+name);source=source.slice(0,target.start)+body+source.slice(target.end);
}
const nativeWallet=`
    const ATHR26_BALANCES_KEY = 'athr_balances';
    let athr26SavedBalances = '';

    function readATHR26Balances() {
        let native;
        try { native = JSON.parse(localStorage.getItem(ATHR26_BALANCES_KEY) || 'null'); } catch (_) {}
        const balances = {};
        if (native && typeof native === 'object' && !Array.isArray(native)) {
            for (const [currency, amount] of Object.entries(native)) {
                const code = sanitizeCurrencyCode(currency);
                const value = Number(amount);
                if (code && Number.isFinite(value) && value >= 0) balances[code.toLowerCase()] = value;
            }
            athr26SavedBalances = JSON.stringify(balances);
            return balances;
        }
        // Import the old USD-valued wallets only when no ATHR 26 wallet exists.
        let legacy;
        try { legacy = JSON.parse(localStorage.getItem(CRYPTO_BALANCES_KEY) || 'null'); } catch (_) {}
        for (const code of SUPPORTED_CURRENCY_CODES) {
            const value = Number(legacy?.[code]);
            if (Number.isFinite(value) && value >= 0) balances[code.toLowerCase()] = value / getATHRWalletUnitRate(code);
        }
        if (!Object.keys(balances).length) {
            const legacyBalance = Number.parseFloat(localStorage.getItem(STORAGE_KEY));
            if (Number.isFinite(legacyBalance) && legacyBalance >= 0) balances[DEFAULT_CURRENCY.toLowerCase()] = legacyBalance / getATHRWalletUnitRate(DEFAULT_CURRENCY);
        }
        return balances;
    }

    function getATHR26NativeBalance(currency) {
        const value = Number(athr26Balances[String(currency || '').toLowerCase()]);
        return Number.isFinite(value) && value >= 0 ? value : 0;
    }

    function setATHR26NativeBalance(currency, amount, options = {}) {
        const code = ensureCurrencyRegistered(currency);
        const value = Number(amount);
        if (!code || !Number.isFinite(value) || value < 0) throw new RangeError('Invalid wallet amount');
        const next = Number(value.toFixed(8));
        athr26Balances[code.toLowerCase()] = next;
        if (code === activeGameCurrency) currentBalance = getCryptoBalance(code);
        if (options.save !== false) saveBalance();
        return next;
    }
`;
replaceFunction('loadCryptoBalances',nativeWallet.trimStart());
source=source.replace('    let cryptoBalances = loadCryptoBalances(settings.saveBalance);\n    let currentBalance = cryptoBalances[activeGameCurrency] || 0;',
 '    let athr26Balances = readATHR26Balances();\n    let currentBalance = getCryptoBalance(activeGameCurrency);');
replaceFunction('getCryptoBalance',`function getCryptoBalance(currency) {
        const code = normalizeCurrency(currency);
        return getATHR26NativeBalance(code) * getATHRWalletUnitRate(code);
    }`);
replaceFunction('setCryptoBalance',`function setCryptoBalance(currency, amount, options = {}) {
        if (!isATHRRuntimeActive()) return;
        const code = normalizeCurrency(currency);
        const value = Number(amount);
        setATHR26NativeBalance(code, Number.isFinite(value) ? Math.max(0, value) / getATHRWalletUnitRate(code) : 0, options);
        return getCryptoBalance(code);
    }`);
replaceFunction('adjustCryptoBalance',`function adjustCryptoBalance(currency, delta, options = {}) {
        if (!isATHRRuntimeActive()) return;
        const code = normalizeCurrency(currency);
        const rate = Number(options.unitRate) || getATHRWalletUnitRate(code);
        const native = Math.max(0, getATHR26NativeBalance(code) + (Number(delta) || 0) / rate);
        setATHR26NativeBalance(code, native, options);
        return getCryptoBalance(code);
    }`);
replaceFunction('saveBalance',`function saveBalance() {
        const serialized = JSON.stringify(athr26Balances);
        if (serialized === athr26SavedBalances) return;
        try {
            localStorage.setItem(ATHR26_BALANCES_KEY, serialized);
            athr26SavedBalances = serialized;
        } catch (_) {}
    }`);
replaceFunction('createATHRV26WalletBridge',`function createATHRV26WalletBridge() {
        return {
            currencies: [...SUPPORTED_CURRENCY_CODES],
            getBalances: () => ({ ...athr26Balances }),
            setBalance(currency, amount) {
                setATHR26NativeBalance(currency, amount, { save: false });
                updateBalanceUI();
                updateCurrencyConversion();
                return true;
            },
            clearBalances() {
                athr26Balances = {};
                currentBalance = 0;
                updateBalanceUI();
                updateCurrencyConversion();
            },
            getCurrency: () => getBetSessionCurrency(),
            setCurrency(currency) {
                const code = ensureCurrencyRegistered(currency);
                if (!code || activeBetSession && code !== activeBetSession.currency) return getBetSessionCurrency();
                return setActiveGameCurrency(code);
            },
            getRate: getATHRWalletUnitRate,
            getStats: () => ({ ...fakeStats, profitHistory: [...fakeStats.profitHistory] }),
            resetStats() { resetStats(); updateBalanceUI(); }
        };
    }`);
source=source.replace('            cryptoBalances, CRYPTO_RATES, getBetSessionCurrency(), fakeStats','            athr26Balances, CRYPTO_RATES, getBetSessionCurrency(), fakeStats');
// Replace the old storage listener while retaining single-tab writer ownership.
const start=source.indexOf("            window.addEventListener('storage', event => {",source.indexOf('function ensureATHRReplacementWallet()'));
const end=source.indexOf('\n            });',start)+'\n            });'.length;
if(start<0)throw Error('Missing wallet storage listener');
source=source.slice(0,start)+`            window.addEventListener('storage', event => {
                if (event.key !== ATHR26_BALANCES_KEY && event.key !== 'athr_active_currency' && event.key !== null) return;
                if (event.key === ATHR26_BALANCES_KEY || event.key === null) {
                    if (event.key === null || event.newValue === null) {
                        athr26Balances = {};
                        athr26SavedBalances = '{}';
                    } else {
                        let parsed;
                        try { parsed = JSON.parse(event.newValue); } catch (_) { return; }
                        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return;
                        const next = {};
                        for (const [currency, amount] of Object.entries(parsed)) {
                            const code = sanitizeCurrencyCode(currency);
                            const value = Number(amount);
                            if (code && Number.isFinite(value) && value >= 0) next[code.toLowerCase()] = value;
                        }
                        athr26Balances = next;
                        athr26SavedBalances = JSON.stringify(next);
                    }
                    currentBalance = getCryptoBalance(activeGameCurrency);
                }
                if (event.key === 'athr_active_currency' && !activeBetSession) {
                    const code = ensureCurrencyRegistered(event.newValue);
                    if (code) setActiveGameCurrency(code, { syncStake: false, update: false });
                }
                updateBalanceUI();
                updateCurrencyConversion();
            });`+source.slice(end);
source=source.replace('            minesCount,\n            startedAt:', '            minesCount,\n            walletRate: getATHRWalletUnitRate(currency),\n            startedAt:');
source=source.replace('adjustCryptoBalance(currentBetCurrency, -betAmount, { save: false });','adjustCryptoBalance(currentBetCurrency, -betAmount, { save: false, unitRate: activeBetSession.walletRate });');
// Cashout snapshots survive finishBetSession, so capture the conversion beside their currency.
source=source.replaceAll('const completedBetCurrency = getBetSessionCurrency();','const completedBetCurrency = getBetSessionCurrency();\n        const completedWalletRate = activeBetSession?.walletRate || getATHRWalletUnitRate(completedBetCurrency);');
source=source.replaceAll('adjustCryptoBalance(completedBetCurrency, payout, { save: false });','adjustCryptoBalance(completedBetCurrency, payout, { save: false, unitRate: completedWalletRate });');
source=source.replace("        activeGameCurrency = code;\n        currentBalance = getCryptoBalance(code);", "        activeGameCurrency = code;\n        if (localStorage.getItem('athr_active_currency') !== code.toLowerCase()) localStorage.setItem('athr_active_currency', code.toLowerCase());\n        currentBalance = getCryptoBalance(code);");
source=source.replace('    let selectedBalanceCurrency = normalizeCurrency(settings.selectedBalanceCurrency);',"    let selectedBalanceCurrency = normalizeCurrency(ensureCurrencyRegistered(localStorage.getItem('athr_active_currency')) || settings.selectedBalanceCurrency);");
acorn.parse(source,{ecmaVersion:'latest'});
fs.writeFileSync('original-file-animation-fixed.user.js',source);
console.log('Replaced legacy USD balance storage with ATHR26 native-coin ledger');
