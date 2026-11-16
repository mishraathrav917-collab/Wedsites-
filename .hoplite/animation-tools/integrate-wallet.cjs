const fs=require('fs'),acorn=require('acorn');
const file=process.argv[2] || 'original-file-animation-fixed.user.js';
let source=fs.readFileSync(file,'utf8');
if(source.includes('function ensureATHRReplacementWallet()')) throw Error('Wallet already integrated');
const editor=fs.readFileSync('.hoplite/animation-tools/v26-wallet-editor.js','utf8');
const integration=fs.readFileSync('.hoplite/animation-tools/wallet-integration.js','utf8');
source=source.replace('    let currentBalance = cryptoBalances[activeGameCurrency] || 0;',
 () => '    let currentBalance = cryptoBalances[activeGameCurrency] || 0;\n\n'+editor+'\n\n'+integration);
// Mount after the existing tools have attached their handlers.
source=source.replace('        const panel = createBalanceUI();\n        updateBalanceUI();',
 '        const panel = createBalanceUI();\n        ensureATHRReplacementWallet();\n        updateBalanceUI();');
// Deliver canonical state after the existing currency and payout reconciliation.
const bodyAst=acorn.parse(source,{ecmaVersion:'latest'});
let updateNode;
function findUpdate(node){if(!node||typeof node!=='object')return;if(node.type==='FunctionDeclaration'&&node.id.name==='updateBalanceUI')updateNode=node;for(const value of Object.values(node)){if(Array.isArray(value))value.forEach(findUpdate);else if(value&&typeof value==='object')findUpdate(value);}}
findUpdate(bodyAst);
if(!updateNode)throw Error('Missing balance update');
source=source.slice(0,updateNode.body.end-1)+'    refreshATHRReplacementWallet();\n    '+source.slice(updateNode.body.end-1);
source=source.replace('if (panel && launcher) return;', "if (panel && launcher && document.getElementById('athr-v26-wallet-editor-root')) return;");
source=source.replace(/(\.closest(?:\?\.)?\(['"])#balance-ui(?=[,'"])/g, '$1#athr-v26-wallet-editor-root, #balance-ui');
source=source.replace('        localStorage.setItem(STATS_KEY, JSON.stringify(fakeStats));',
 '        localStorage.setItem(STATS_KEY, JSON.stringify(fakeStats));\n        queueMicrotask(refreshATHRReplacementWallet);');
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
