const fs=require('fs'),acorn=require('acorn');
const file='original-file-animation-fixed.user.js';
let source=fs.readFileSync(file,'utf8');
if(source.includes('function ensureATHRReplacementWallet()')) throw Error('Wallet already integrated');
const editor=fs.readFileSync('.hoplite/animation-tools/v26-wallet-editor.js','utf8');
const integration=fs.readFileSync('.hoplite/animation-tools/wallet-integration.js','utf8');
source=source.replace('    let currentBalance = cryptoBalances[activeGameCurrency] || 0;',
 '    let currentBalance = cryptoBalances[activeGameCurrency] || 0;\n\n'+editor+'\n\n'+integration);
// Mount after the existing tools have attached their handlers.
source=source.replace('        const panel = createBalanceUI();\n        updateBalanceUI();',
 '        const panel = createBalanceUI();\n        ensureATHRReplacementWallet();\n        updateBalanceUI();');
source=source.replace('    function updateBalanceUI() {\n        if (!isATHRRuntimeActive()) return;',
 '    function updateBalanceUI() {\n        if (!isATHRRuntimeActive()) return;\n        athrV26WalletEditor?.refresh();');
// A previous standalone v26 wallet can seed an empty legacy wallet once.
source=source.replace('        if (!loadedMultiWallet) {\n            const legacyBalance',
`        if (!loadedMultiWallet) {
            try {
                const nativeWallets = JSON.parse(localStorage.getItem('athr_balances') || 'null');
                if (nativeWallets && typeof nativeWallets === 'object' && !Array.isArray(nativeWallets)) {
                    let importedWallet = false;
                    for (const code of Object.keys(balances)) {
                        const native = Number(nativeWallets[code.toLowerCase()]);
                        const rate = Number(CRYPTO_RATES[code]) || Number(CRYPTO_RATE_DEFAULTS[code]) || 1;
                        const usd = native * rate;
                        if (Number.isFinite(native) && native >= 0 && Number.isFinite(usd)) {
                            balances[code] = usd;
                            importedWallet = true;
                        }
                    }
                    loadedMultiWallet = importedWallet;
                }
            } catch (_) {}
        }
        if (!loadedMultiWallet) {
            const legacyBalance`);
source=source.replace('// @version      5.7.19','// @version      5.8.0');
acorn.parse(source,{ecmaVersion:'latest'});
fs.writeFileSync(file,source);
console.log('Integrated v26 wallet UI with original balance ledger');
