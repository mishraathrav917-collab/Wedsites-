'use strict';

const fs = require('node:fs');
const path = require('node:path');
const acorn = require(path.resolve(__dirname, '../animation-tools/node_modules/acorn'));

function parse(source) {
    return acorn.parse(source, {
        ecmaVersion: 'latest',
        sourceType: 'script',
        allowHashBang: true
    });
}

function findFunction(ast, name) {
    const matches = [];
    function visit(node) {
        if (!node || typeof node !== 'object') return;
        if (Array.isArray(node)) {
            node.forEach(visit);
            return;
        }
        if (node.type === 'FunctionDeclaration' && node.id?.name === name) matches.push(node);
        for (const [key, value] of Object.entries(node)) {
            if (key === 'start' || key === 'end' || key === 'loc') continue;
            if (value && typeof value === 'object') visit(value);
        }
    }
    visit(ast);
    if (matches.length !== 1) {
        throw new Error(`Expected one function declaration named ${name}; found ${matches.length}`);
    }
    return matches[0];
}

const replacements = {
    syncActiveGameCurrencyFromDOM: `function syncActiveGameCurrencyFromDOM() {
        if (activeBetSession) {
            activeGameCurrency = activeBetSession.currency;
            currentBalance = getCryptoBalance(activeGameCurrency);
            return activeGameCurrency;
        }

        const button = getActiveCurrencyButton();
        const detected = getNativeCurrencyFromToggleButton(button);
        const fiatText = String(button?.getAttribute?.('aria-label') || '') + ' ' + String(button?.textContent || '');
        const siteFiat = ATHR26_LOCAL_FIATS.find(code =>
            new RegExp('(^|[^A-Z0-9])' + code + '([^A-Z0-9]|$)').test(fiatText)
        );
        const displayMode = String(settings.displayAmountMode || 'USD').toUpperCase();
        const fiatChanged = Boolean(siteFiat && (
            siteFiat !== String(settings.localCurrencyCode || '').trim().toUpperCase()
            || displayMode !== 'LOCAL'
        ));

        if (fiatChanged) {
            settings.localCurrencyCode = siteFiat;
            settings.displayAmountMode = 'LOCAL';
            const rate = Number(stakeFiatRates?.[siteFiat]);
            if (Number.isFinite(rate) && rate > 0) {
                settings.localCurrencyRateCode = siteFiat;
                settings.localCurrencyRate = rate;
            }
        }

        if (manualActiveCurrency) {
            if (detected === manualActiveCurrency) manualActiveCurrency = null;
            else {
                activeGameCurrency = manualActiveCurrency;
                currentBalance = getCryptoBalance(activeGameCurrency);
                if (fiatChanged) {
                    persistSettings();
                    updateCurrencyConversion();
                    updateBalanceUI();
                }
                return activeGameCurrency;
            }
        }

        if (detected) {
            athrWiringState.candidateCurrency = detected;
            athrWiringState.candidateCount += 1;
        }

        // The ranked native header button is authoritative; one observer pass is enough.
        const stable = Boolean(detected);
        let currencyChanged = false;
        if (stable && detected !== activeGameCurrency) {
            activeGameCurrency = detected;
            selectedBalanceCurrency = detected;
            settings.selectedBalanceCurrency = detected;
            currentBalance = getCryptoBalance(detected);
            athrWiringState.lastConfirmedCurrency = detected;
            athrWiringState.pendingTrustedCurrency = null;
            currencyChanged = true;
        } else if (stable) {
            athrWiringState.lastConfirmedCurrency = detected;
            athrWiringState.pendingTrustedCurrency = null;
            currentBalance = getCryptoBalance(activeGameCurrency);
        }

        if (currencyChanged || fiatChanged) {
            persistSettings();
            updateCurrencyConversion();
            updateBalanceUI();
        }
        return activeGameCurrency;
    }`,

    getATHRTooltipSnapshot: `function getATHRTooltipSnapshot(host, content, preferredCurrency) {
        if (!host?.isConnected) return null;

        const ownerCache = getATHRTooltipSnapshot.ownerCache
            || (getATHRTooltipSnapshot.ownerCache = new WeakMap());
        const contentKey = content && typeof content === 'object'
            ? content
            : String(content ?? '');
        const cached = ownerCache.get(host);
        let owner = getATHRAmountOwner(content);
        let trigger = null;
        const cachedDescription = cached?.trigger?.getAttribute?.('aria-describedby') || '';
        const cachedDescriptionStillMatches = !cached?.trigger
            || cachedDescription.split(/\\s+/).includes(host.id);

        if (!owner && cached?.hostId === host.id && cached.contentKey === contentKey
            && cached.owner?.isConnected && cachedDescriptionStillMatches) {
            owner = cached.owner;
            trigger = cached.trigger || null;
        }

        if (!owner && host.id) {
            const selector = '[aria-describedby~=' + JSON.stringify(host.id) + ']';
            for (const candidate of document.querySelectorAll(selector)) {
                owner = getATHRAmountOwner(candidate);
                if (owner) {
                    trigger = candidate;
                    break;
                }
            }
        }
        if (!owner && isATHRTooltipNearOwner(host, athrAmountTrigger)) owner = athrAmountTrigger;
        if (!owner && !host.closest('table, [data-fake-bet-modal="true"]')) {
            const header = getActiveCurrencyButton();
            if (isATHRTooltipNearOwner(host, header)) owner = header;
        }
        if (!owner) return null;

        ownerCache.set(host, { hostId: host.id, contentKey, owner, trigger });
        const snapshot = athrMoneySnapshots.get(owner);
        if (snapshot) return snapshot;
        if (!settings.enableFakeBalance) return null;
        const code = ensureCurrencyRegistered(preferredCurrency) || activeGameCurrency;
        return { code, usdValue: getCryptoBalance(code) };
    }`
};

function patchSource(source) {
    if (!/LOCAL DEMO/i.test(source) || !/NOT REAL FUNDS/i.test(source)) {
        throw new Error('Refusing to patch a script without its local-demo disclosure');
    }
    if (!source.includes('ATHR26_LOCAL_FIATS') || !source.includes('SUPPORTED_CURRENCY_CODES')) {
        throw new Error('Refusing to patch a script without the existing crypto/fiat catalogs');
    }

    const ast = parse(source);
    const edits = Object.entries(replacements).map(([name, replacement]) => {
        const node = findFunction(ast, name);
        return { start: node.start, end: node.end, replacement };
    }).sort((a, b) => b.start - a.start);

    let patched = source;
    for (const edit of edits) {
        patched = patched.slice(0, edit.start) + edit.replacement + patched.slice(edit.end);
    }
    parse(patched);
    return patched;
}

if (require.main === module) {
    const [inputPath, outputPath] = process.argv.slice(2);
    if (!inputPath) {
        console.error('Usage: node wallet-fix.cjs <input.user.js> [output.user.js]');
        process.exitCode = 2;
    } else {
        const input = path.resolve(inputPath);
        const output = path.resolve(outputPath || inputPath);
        const patched = patchSource(fs.readFileSync(input, 'utf8'));
        fs.writeFileSync(output, patched);
        console.log(`Updated the two scoped wallet functions in ${output}`);
    }
}

module.exports = { patchSource, parse, findFunction };
