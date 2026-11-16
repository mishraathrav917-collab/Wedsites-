// Extends the main script's wallet catalogue to every currency ATHR 26 supports
// (22 coins + 75 local currencies) so balances, bets and payouts work in all of them.
const fs = require('fs');
const acorn = require('../animation-tools/node_modules/acorn');

const file = 'original-file-animation-fixed.user.js';
let s = fs.readFileSync(file, 'utf8');
const v26 = fs.readFileSync('.hoplite/attachments/art_upload_735078302a8445b8a4f8955a133032db/athr-v26.user.js', 'utf8');

function replaceOnce(from, to) {
    const count = s.split(from).length - 1;
    if (count !== 1) throw new Error(`Expected one match (${count}) for: ${from.slice(0, 90)}`);
    s = s.replace(from, () => to);
}
function declaration(name) {
    const ast = acorn.parse(s, { ecmaVersion: 'latest' });
    let found = null;
    (function walk(node) {
        if (!node || typeof node !== 'object' || found) return;
        if (node.type === 'VariableDeclaration' && node.declarations.some(d => d.id.name === name)) { found = node; return; }
        for (const value of Object.values(node)) {
            if (Array.isArray(value)) value.forEach(walk);
            else if (value && typeof value === 'object') walk(value);
        }
    })(ast);
    if (!found) throw new Error(`Missing declaration ${name}`);
    return found;
}
function functionNode(name) {
    const ast = acorn.parse(s, { ecmaVersion: 'latest' });
    let found = null;
    (function walk(node) {
        if (!node || typeof node !== 'object' || found) return;
        if (node.type === 'FunctionDeclaration' && node.id.name === name) { found = node; return; }
        for (const value of Object.values(node)) {
            if (Array.isArray(value)) value.forEach(walk);
            else if (value && typeof value === 'object') walk(value);
        }
    })(ast);
    if (!found) throw new Error(`Missing function ${name}`);
    return found;
}

// Read ATHR 26's own lists and default USD-per-unit rates (no hand-copied numbers).
const listOf = name => {
    const match = v26.match(new RegExp(`const ${name} = \\[([\\s\\S]*?)\\];`));
    return [...match[1].matchAll(/'([A-Z0-9]+)'/g)].map(item => item[1]);
};
const coins = listOf('CRYPTO_COINS');
const fiats = listOf('LOCAL_FIATS');
const ratesBlock = v26.match(/let liveRates = \{([\s\S]*?)\};/)[1];
const rates = Object.fromEntries([...ratesBlock.matchAll(/([A-Z0-9]+):\s*([0-9.]+)/g)].map(item => [item[1], Number(item[2])]));
for (const code of [...coins, ...fiats]) {
    if (!(rates[code] > 0)) throw new Error(`ATHR 26 has no default rate for ${code}`);
}

const catalogue = `
    // ATHR 26 wallet catalogue: every coin and local currency the balance editor supports.
    const ATHR26_CRYPTO_COINS = Object.freeze(${JSON.stringify(coins)});
    const ATHR26_LOCAL_FIATS = Object.freeze(${JSON.stringify(fiats)});
    // ATHR 26 defaults (USD per unit); live prices replace them when available.
    const ATHR26_DEFAULT_RATES = Object.freeze(${JSON.stringify(rates)});
    const ATHR26_EXTRA_COIN_META = Object.freeze({
        LINK: ['Chainlink', 'chainlink'], BNB: ['BNB', 'binancecoin'], CRO: ['Cronos', 'crypto-com-chain'],
        DAI: ['Dai', 'dai'], POL: ['Polygon', 'polygon-ecosystem-token'], SAND: ['The Sandbox', 'the-sandbox'],
        SHIB: ['Shiba Inu', 'shiba-inu'], TRUMP: ['Official Trump', 'official-trump'], UNI: ['Uniswap', 'uniswap'],
        APE: ['ApeCoin', 'apecoin'], EOS: ['EOS', 'eos']
    });
    const ATHR26_FIAT_SET = new Set(ATHR26_LOCAL_FIATS);

    function buildATHR26ExtraCurrencies(known) {
        let fiatNames = null;
        try { fiatNames = new Intl.DisplayNames(['en'], { type: 'currency' }); } catch (_) {}
        const extra = {};
        for (const code of ATHR26_CRYPTO_COINS) {
            if (known[code]) continue;
            const meta = ATHR26_EXTRA_COIN_META[code] || [code, ''];
            extra[code] = { name: meta[0], color: '#8b5cf6', explorer: '', coingeckoId: meta[1], precision: 8, svg: '' };
        }
        for (const code of ATHR26_LOCAL_FIATS) {
            if (known[code]) continue;
            let name = code;
            try { name = fiatNames?.of(code) || code; } catch (_) {}
            extra[code] = { name, color: '#22c55e', explorer: '', coingeckoId: '', precision: 2, svg: '', fiat: true };
        }
        return extra;
    }

    function isATHRFiatCurrency(currency) {
        return ATHR26_FIAT_SET.has(String(currency || '').toUpperCase());
    }
`;

// Catalogue: keep the original icon set, add everything else ATHR 26 supports.
const cryptoDecl = declaration('CRYPTO_CURRENCIES');
let declText = s.slice(cryptoDecl.start, cryptoDecl.end).replace('const CRYPTO_CURRENCIES =', 'const ATHR_ICON_CURRENCIES =');
declText += '\n    const CRYPTO_CURRENCIES = Object.freeze({ ...ATHR_ICON_CURRENCIES, ...buildATHR26ExtraCurrencies(ATHR_ICON_CURRENCIES) });';
s = s.slice(0, cryptoDecl.start) + catalogue.trimStart() + '\n    ' + declText + s.slice(cryptoDecl.end);

const ratesDecl = declaration('CRYPTO_RATE_DEFAULTS');
let ratesText = s.slice(ratesDecl.start, ratesDecl.end).replace('const CRYPTO_RATE_DEFAULTS =', 'const ATHR_BASE_RATE_DEFAULTS =');
ratesText += '\n    const CRYPTO_RATE_DEFAULTS = Object.freeze({ ...ATHR26_DEFAULT_RATES, ...ATHR_BASE_RATE_DEFAULTS });';
s = s.slice(0, ratesDecl.start) + ratesText + s.slice(ratesDecl.end);

replaceOnce("Object.keys(CRYPTO_CURRENCIES).filter(code => typeof CRYPTO_CURRENCIES[code]?.svg === 'string' && CRYPTO_CURRENCIES[code].svg.trim())",
    'Object.keys(CRYPTO_CURRENCIES)');

// Icons: currencies without an ATHR icon keep Stake's own artwork.
const apply = functionNode('applyCurrencyIcon');
let applyText = s.slice(apply.start, apply.end);
applyText = applyText.replace("        if (!code) return;\n", "        if (!code) return;\n        if (!CRYPTO_CURRENCIES[code].svg) return;\n");
if (!applyText.includes("if (!CRYPTO_CURRENCIES[code].svg) return;")) throw new Error('applyCurrencyIcon patch failed');
s = s.slice(0, apply.start) + applyText + s.slice(apply.end);

const iconFn = functionNode('getCurrencyIconSVG');
s = s.slice(0, iconFn.start) + `function getCurrencyIconSVG(currency, size = 24, className = '') {
        const code = ensureCurrencyRegistered(currency) || DEFAULT_CURRENCY;
        if (!CRYPTO_CURRENCIES[code].svg) {
            const label = code.slice(0, 4);
            return \`<svg data-ds-icon="\${code}" width="\${size}" height="\${size}" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg" class="\${className}" aria-hidden="true"><circle cx="12" cy="12" r="11" fill="\${CRYPTO_CURRENCIES[code].color}"/><text x="12" y="15.5" text-anchor="middle" font-family="system-ui, sans-serif" font-size="\${label.length > 3 ? 6 : 7.5}" font-weight="700" fill="#fff">\${label}</text></svg>\`;
        }
        return \`<svg data-ds-icon="\${code}" width="\${size}" height="\${size}" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg" fill="none" class="\${className}" aria-hidden="true">\${getRenderedCurrencySVG(code)}</svg>\`;
    }` + s.slice(iconFn.end);

replaceOnce("        return CRYPTO_CURRENCIES[code].explorer + encodeURIComponent(String(txHash || ''));",
    "        const explorer = CRYPTO_CURRENCIES[code].explorer;\n        return explorer ? explorer + encodeURIComponent(String(txHash || '')) : '';");

// Local currencies use 2 decimals in native displays and inputs.
const displayFn = functionNode('formatCryptoDisplayAmount');
let displayText = s.slice(displayFn.start, displayFn.end).replace('        const precision = 8;', '        const precision = isATHRFiatCurrency(code) ? 2 : 8;');
s = s.slice(0, displayFn.start) + displayText + s.slice(displayFn.end);
replaceOnce("        if (getDisplayAmountMode() !== 'CRYPTO') return 2;\n        void currency;\n        return 8;",
    "        if (getDisplayAmountMode() !== 'CRYPTO') return 2;\n        return isATHRFiatCurrency(currency) ? 2 : 8;");

// Live local-currency prices via the already-permitted CoinGecko host (USDT cross rate).
replaceOnce(`                if (next && Number.isFinite(next) && next > 0) {
                    CRYPTO_RATES[code] = next;
                }
            }
            updateBalanceUI();`, `                if (next && Number.isFinite(next) && next > 0) {
                    CRYPTO_RATES[code] = next;
                }
            }
            try {
                const fiatKeys = ATHR26_LOCAL_FIATS.filter(code => code !== 'USD').map(code => code.toLowerCase());
                const fiatData = await requestJSON(\`https://api.coingecko.com/api/v3/simple/price?ids=tether&vs_currencies=usd,\${encodeURIComponent(fiatKeys.join(','))}\`, { method: 'GET', timeout: 8000 });
                const usdtUsd = Number(fiatData?.tether?.usd);
                for (const code of ATHR26_LOCAL_FIATS) {
                    const perUsdt = code === 'USD' ? usdtUsd : Number(fiatData?.tether?.[code.toLowerCase()]);
                    if (usdtUsd > 0 && perUsdt > 0) CRYPTO_RATES[code] = usdtUsd / perUsdt;
                }
            } catch (_) { /* ATHR 26 default rates remain in use. */ }
            updateBalanceUI();`);

acorn.parse(s, { ecmaVersion: 'latest' });
fs.writeFileSync(file, s);
console.log(`Catalogue now covers ${coins.length} coins and ${fiats.length} local currencies`);
