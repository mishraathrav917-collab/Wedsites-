'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const acorn = require(path.join(__dirname, '..', 'animation-tools', 'node_modules', 'acorn'));

const replacements = {
    getDisplayAmountMode: [
        'function getDisplayAmountMode() {',
        "        const mode = String(settings.displayAmountMode || 'USD').toUpperCase();",
        '        // Native wallet settings are authoritative; embedded-editor fiat is legacy.',
        "        return ['USD', 'LOCAL', 'CRYPTO'].includes(mode) ? mode : 'USD';",
        '    }'
    ].join('\n'),
    getLocalCurrencyCode: [
        'function getLocalCurrencyCode() {',
        "        const code = String(settings.localCurrencyCode || 'INR').trim().toUpperCase();",
        "        return isATHRFiatCurrency(code) ? code : 'INR';",
        '    }'
    ].join('\n'),
    getLocalCurrencySymbol: [
        'function getLocalCurrencySymbol() {',
        '        const code = getLocalCurrencyCode();',
        '        return getFiatCurrencySymbol(code) || code;',
        '    }'
    ].join('\n'),
    findStakeFiatDisplaySwitch: [
        'function findStakeFiatDisplaySwitch(walletDialog) {',
        '        if (!walletDialog?.querySelectorAll) return null;',
        '        const displayFiatLabel = /(?:display\\s+crypto\\s+in\\s+fiat|afficher\\s+(?:la\\s+)?crypto(?:s|monnaies?)?\\s+en\\s+(?:fiat|monnaie\\s+fiduciaire))/i;',
        '        const controls = Array.from(walletDialog.querySelectorAll([',
        "            'input[type=\"checkbox\"]',",
        "            '[role=\"switch\"]',",
        "            '.fiat-toggle button[aria-pressed]',",
        "            '.fiat-toggle button[data-state]',",
        "            '.fiat-toggle[data-state]',",
        "            '[data-testid*=\"fiat\" i][aria-checked]',",
        "            '[data-testid*=\"fiat\" i][data-state]'",
        "        ].join(',')));",
        '        return controls.find(control => {',
        "            const labelledBy = String(control.getAttribute('aria-labelledby') || '').split(/\\s+/)",
        "                .map(id => walletDialog.ownerDocument?.getElementById(id)?.textContent || '')",
        "                .join(' ');",
        "            const directLabel = [control.value, control.getAttribute('aria-label'), control.getAttribute('title'), control.getAttribute('data-testid'), labelledBy].join(' ');",
        '            if (displayFiatLabel.test(directLabel)) return true;',
        "            if (control.closest?.('.fiat-toggle, [data-testid*=\"fiat\" i]')) return true;",
        '            let parent = control.parentElement;',
        '            for (let depth = 0; parent && parent !== walletDialog && depth < 5; depth += 1, parent = parent.parentElement) {',
        "                const text = String(parent.textContent || '').trim();",
        '                if (text.length <= 260 && displayFiatLabel.test(text)) return true;',
        '            }',
        '            return false;',
        '        }) || null;',
        '    }'
    ].join('\n'),
    getFiatCodeFromControl: [
        'function getFiatCodeFromControl(control) {',
        '        if (!control) return null;',
        "        const option = control.closest?.('label, [role=\"radio\"], button, [data-currency], [data-currency-code]') || control.parentElement;",
        '        const candidates = [',
        '            control.value,',
        "            control.getAttribute?.('data-currency'),",
        "            control.getAttribute?.('data-currency-code'),",
        "            control.getAttribute?.('aria-label'),",
        "            control.getAttribute?.('data-testid'),",
        "            option?.getAttribute?.('data-currency'),",
        "            option?.getAttribute?.('data-currency-code'),",
        "            option?.getAttribute?.('aria-label'),",
        "            option?.getAttribute?.('data-testid'),",
        '            option?.textContent',
        '        ];',
        '        for (const candidate of candidates) {',
        "            const text = String(candidate || '').trim().toUpperCase();",
        '            if (isATHRFiatCurrency(text)) return text;',
        '            const tokens = text.match(/\\b[A-Z]{3}\\b/g) || [];',
        '            const code = tokens.find(token => isATHRFiatCurrency(token));',
        '            if (code) return code;',
        '        }',
        '        return null;',
        '    }'
    ].join('\n'),
    getStakeSelectedFiatCode: [
        'function getStakeSelectedFiatCode(walletDialog) {',
        '        if (!walletDialog?.querySelectorAll) return null;',
        '        const displaySwitch = findStakeFiatDisplaySwitch(walletDialog);',
        '        const selectedControls = new Set(Array.from(walletDialog.querySelectorAll([',
        "            'input[type=\"radio\"]:checked',",
        "            '[role=\"radio\"][aria-checked=\"true\"]',",
        "            '[role=\"radio\"][data-state=\"checked\"]',",
        "            '[role=\"option\"][aria-selected=\"true\"]',",
        "            'button[aria-selected=\"true\"]',",
        "            'button[aria-pressed=\"true\"]',",
        "            'button[data-state=\"checked\"]',",
        "            'button[data-state=\"active\"]',",
        "            '.wallet-currency-dropdown .button.selected',",
        "            '.wallet-currency-dropdown .button.is-selected',",
        "            '.wallet-currency-dropdown .button.active',",
        "            'select option:checked'",
        "        ].join(','))));",
        '        walletDialog.querySelectorAll(\"select\").forEach(select => {',
        '            selectedControls.add(select);',
        '            if (select.selectedOptions?.[0]) selectedControls.add(select.selectedOptions[0]);',
        '        });',
        '',
        '        const ranked = Array.from(selectedControls).map(control => {',
        '            if (control === displaySwitch || control.contains?.(displaySwitch) || displaySwitch?.contains?.(control)) return null;',
        '            const code = getFiatCodeFromControl(control);',
        '            if (!code) return null;',
        '            let score = 0;',
        '            let parent = control;',
        '            for (let depth = 0; parent && parent !== walletDialog && depth < 6; depth += 1, parent = parent.parentElement) {',
        "                const text = String(parent.textContent || '').trim();",
        '                if (/(?:fiat\\s+currency|currency\\s+display|display\\s+currency|afficher\\s+(?:la\\s+)?crypto\\s+en\\s+fiat|monnaie\\s+(?:fiduciaire|locale)|devise)/i.test(text)) score += 80 - depth * 5;',
        '            }',
        '            if (isATHRFiatCurrency(code)) score += 30;',
        "            if (control.matches?.('[aria-selected=\"true\"], [aria-checked=\"true\"], [aria-pressed=\"true\"], [data-state=\"checked\"], [data-state=\"active\"], option:checked')) score += 40;",
        '            return { code, score };',
        '        }).filter(Boolean).sort((a, b) => b.score - a.score);',
        '        return ranked[0]?.code || null;',
        '    }'
    ].join('\n'),
    syncDisplayModeFromStakeWalletSettings: [
        'function syncDisplayModeFromStakeWalletSettings(root = document) {',
        "        const dialogs = Array.from(root.querySelectorAll?.('[role=\"dialog\"], [data-testid*=\"modal\"], [data-modal-card=\"true\"]') || []);",
        '        const displayFiatLabel = /(?:display\\s+crypto\\s+in\\s+fiat|afficher\\s+(?:la\\s+)?crypto(?:s|monnaies?)?\\s+en\\s+(?:fiat|monnaie\\s+fiduciaire))/i;',
        '        const walletSettingsLabel = /\\b(?:wallet|settings)\\b|portefeuille|porte[-\\s]?monnaie|param[eè]tres/i;',
        '        const walletDialog = dialogs.find(dialog => {',
        "            const text = String(dialog.textContent || '');",
        '            return displayFiatLabel.test(text) && walletSettingsLabel.test(text);',
        '        });',
        '        if (!walletDialog) return false;',
        '',
        '        const displaySwitch = findStakeFiatDisplaySwitch(walletDialog);',
        '        const fiatEnabled = getStakeWalletControlState(displaySwitch);',
        '        if (fiatEnabled === null) return false;',
        '',
        '        const previousCode = getLocalCurrencyCode();',
        '        const selectedFiatCode = getStakeSelectedFiatCode(walletDialog);',
        "        const fiatCode = selectedFiatCode || (isATHRFiatCurrency(previousCode) ? previousCode : 'USD');",
        "        const nextMode = fiatEnabled ? (fiatCode === 'USD' ? 'USD' : 'LOCAL') : 'CRYPTO';",
        '        const nextSymbol = getFiatCurrencySymbol(fiatCode);',
        '        const modeChanged = settings.displayAmountMode !== nextMode;',
        '        const fiatCodeChanged = previousCode !== fiatCode;',
        "        const changed = modeChanged || fiatCodeChanged || String(settings.localCurrencySymbol || '') !== nextSymbol;",
        '        const inputDisplayChanged = modeChanged || (fiatEnabled && fiatCodeChanged);',
        '        const previousBetUsd = inputDisplayChanged ? captureBetInputUsdBeforeDisplayChange() : null;',
        '        const cachedRate = Number(stakeFiatRates[fiatCode]);',
        '        const rateMatches = String(settings.localCurrencyRateCode || previousCode).toUpperCase() === fiatCode',
        '            && Number(settings.localCurrencyRate) > 0;',
        "        const rateNeedsSync = fiatCode === 'USD'",
        "            ? Number(settings.localCurrencyRate) !== 1 || String(settings.localCurrencyRateCode || '').toUpperCase() !== 'USD'",
        '            : cachedRate > 0',
        '                ? String(settings.localCurrencyRateCode || \"\").toUpperCase() !== fiatCode || Number(settings.localCurrencyRate) !== cachedRate',
        '                : !rateMatches;',
        '',
        "        try { localStorage.removeItem('athr_pref_fiat'); } catch (_) {}",
        '        pendingStakeFiatCode = null;',
        '        settings.displayAmountMode = nextMode;',
        '        settings.localCurrencyCode = fiatCode;',
        '        settings.localCurrencySymbol = nextSymbol;',
        "        if (fiatCode === 'USD') {",
        '            settings.localCurrencyRate = 1;',
        "            settings.localCurrencyRateCode = 'USD';",
        '        } else if (Number.isFinite(cachedRate) && cachedRate > 0) {',
        '            settings.localCurrencyRate = cachedRate;',
        '            settings.localCurrencyRateCode = fiatCode;',
        '        } else if (!rateMatches) {',
        '            settings.localCurrencyRate = 0;',
        '            settings.localCurrencyRateCode = fiatCode;',
        '        }',
        '',
        '        if (previousBetUsd !== null) pendingStakeDisplayBetUsd = previousBetUsd;',
        '        if (changed || rateNeedsSync) persistSettings();',
        '        if (changed) refreshDisplayCurrencyViews();',
        "        if (fiatCode !== 'USD' && (changed || rateNeedsSync)) void refreshStakeFiatRate(fiatCode);",
        '        return changed;',
        '    }'
    ].join('\n'),
    createATHRV26WalletBridge: [
        'function createATHRV26WalletBridge() {',
        '        const getDisplayPreference = () => {',
        '            const mode = getDisplayAmountMode();',
        '            return {',
        '                mode,',
        '                fiatCode: getLocalCurrencyCode(),',
        '                displayCurrencyCode: getStakeDisplayCurrencyCode(),',
        "                displayCryptoInFiat: mode !== 'CRYPTO'",
        '            };',
        '        };',
        '        return {',
        '            currencies: [...SUPPORTED_CURRENCY_CODES],',
        '            getBalances: () => ({ ...athr26Balances }),',
        '            setBalance(currency, amount) {',
        '                setATHR26NativeBalance(currency, amount, { save: false });',
        '                updateBalanceUI();',
        '                updateCurrencyConversion();',
        '                return true;',
        '            },',
        '            clearBalances() {',
        '                athr26Balances = {};',
        '                currentBalance = 0;',
        '                updateBalanceUI();',
        '                updateCurrencyConversion();',
        '            },',
        '            getCurrency: () => getBetSessionCurrency(),',
        '            setCurrency(currency) {',
        '                const code = ensureCurrencyRegistered(currency);',
        '                if (!code || activeBetSession && code !== activeBetSession.currency) return getBetSessionCurrency();',
        '                return setActiveGameCurrency(code);',
        '            },',
        '            getRate(currency) {',
        "                const code = String(currency || '').toUpperCase();",
        '                if (ensureCurrencyRegistered(code)) return getATHRWalletUnitRate(code);',
        '                const perDollar = getEffectiveFiatRate(code);',
        '                return perDollar > 0 ? 1 / perDollar : 1;',
        '            },',
        '            getDisplayPreference,',
        '            setFiatPreference() {',
        "                try { localStorage.removeItem('athr_pref_fiat'); } catch (_) {}",
        '                syncDisplayModeFromStakeWalletSettings(document);',
        '                return getDisplayPreference();',
        '            },',
        '            getStats: () => ({ ...fakeStats, profitHistory: [...fakeStats.profitHistory] }),',
        '            resetStats() { resetStats(); updateBalanceUI(); },',
        '            mount(host) {',
        "                const panel = document.getElementById('balance-ui');",
        '                if (!panel) return false;',
        "                const header = panel.querySelector('#balance-ui-header');",
        '                if (header) {',
        '                    if (header.nextElementSibling !== host) header.after(host);',
        '                } else if (panel.firstElementChild !== host) {',
        '                    panel.prepend(host);',
        '                }',
        '                return true;',
        '            },',
        '            onOpen(host) {',
        "                const panel = document.getElementById('balance-ui');",
        "                if (panel && panel.style.display === 'none') document.getElementById('athr-mobile-launcher')?.click();",
        "                host.scrollIntoView?.({ block: 'nearest' });",
        '            }',
        '        };',
        '    }'
    ].join('\n'),
    refreshDisplayCurrencyViews: [
        'function refreshDisplayCurrencyViews() {',
        '        reconcileBetInputWithStakeDisplay();',
        '        updateBalanceUI();',
        '        updateCurrencyConversion();',
        '        updateStatsDisplay();',
        '        syncGameCurrencyAdornments();',
        '        refreshHeaderWalletPanel();',
        '        syncATHRHeaderCryptoTooltips(document, activeGameCurrency);',
        '        updateBetHistoryTable();',
        '        if (settings.enableFakeWithdrawals) updateWithdrawalHistoryTable();',
        '        if (settings.enableFakeDeposits) updateDepositHistoryTable();',
        "        const openBetModal = document.querySelector('[data-fake-bet-modal=\"true\"][data-athr-bet-index]');",
        "        const openBetIndex = Number.parseInt(openBetModal?.getAttribute('data-athr-bet-index') || '', 10);",
        '        if (openBetModal && Number.isInteger(openBetIndex) && betHistory[openBetIndex]) {',
        '            refreshBetModalMoneyValues(openBetModal, betHistory[openBetIndex]);',
        '        }',
        '    }'
    ].join('\n'),
    syncATHRHeaderCryptoTooltips: [
        'function syncATHRHeaderCryptoTooltips(root = document, preferredCurrency = activeGameCurrency) {',
        '        if (!root?.querySelectorAll) return 0;',
        '        const contents = new Set();',
        '        if (root.nodeType === Node.ELEMENT_NODE && root.matches?.(ATHR_NATIVE_CRYPTO_TOOLTIP_CONTENT_SELECTOR)) {',
        '            contents.add(root);',
        '        }',
        '        root.querySelectorAll(ATHR_NATIVE_CRYPTO_TOOLTIP_CONTENT_SELECTOR).forEach(content => contents.add(content));',
        '',
        '        let updated = 0;',
        '        contents.forEach(content => {',
        "            const wrapper = Array.from(content.children || []).find(child => child.matches?.('.fiat-wrapper')) || null;",
        '            if (!wrapper || content.children.length !== 1) return;',
        '            const host = getATHRNativeCryptoTooltipHost(content);',
        "            const amount = wrapper.querySelector('span[data-ds-text=\"true\"]');",
        "            const icon = wrapper.querySelector('svg[data-ds-icon]');",
        '            if (!host || !amount || !icon) return;',
        '',
        '            const snapshot = getATHRTooltipSnapshot(host, content, preferredCurrency);',
        '            if (!snapshot) return;',
        '            const code = snapshot.code;',
        '            const nativeText = formatCryptoDisplayAmount(snapshot.usdValue, code);',
        '            if (amount.textContent !== nativeText) amount.textContent = nativeText;',
        '            applyCurrencyIcon(icon, code);',
        "            const titleHost = icon.closest?.('span[title]');",
        '            if (titleHost) {',
        '                titleHost.setAttribute(\"title\", code.toLowerCase());',
        '                titleHost.setAttribute(\"aria-label\", CRYPTO_CURRENCIES[code].name + \" (\" + code + \")\");',
        '            }',
        '            let localFiat = wrapper.querySelector(\"[data-athr-local-fiat-conversion=\\\"true\\\"]\");',
        '            if (!localFiat) {',
        "                localFiat = document.createElement('span');",
        '                localFiat.setAttribute(\"data-athr-local-fiat-conversion\", \"true\");',
        '                localFiat.setAttribute(\"data-athr-local-demo\", \"true\");',
        "                localFiat.style.marginLeft = '8px';",
        "                localFiat.style.fontSize = '0.85em';",
        "                localFiat.style.opacity = '0.82';",
        "                localFiat.style.whiteSpace = 'nowrap';",
        '                wrapper.appendChild(localFiat);',
        '            }',
        '            const fiatCode = getLocalCurrencyCode();',
        "            localFiat.textContent = 'Local demo · ≈ ' + formatNativeFiatConversion(snapshot.usdValue) + ' ' + fiatCode;",
        "            localFiat.setAttribute('aria-label', 'Local demo ' + fiatCode + ' equivalent');",
        '            wrapper.setAttribute(\"data-athr-tooltip-currency\", code);',
        '            updated += 1;',
        '        });',
        '        return updated;',
        '    }'
    ].join('\n')
};

const patchedMarkers = {
    getDisplayAmountMode: 'Native wallet settings are authoritative; embedded-editor fiat is legacy.',
    getLocalCurrencyCode: 'return isATHRFiatCurrency(code) ? code :',
    getLocalCurrencySymbol: 'getFiatCurrencySymbol(code) || code',
    findStakeFiatDisplaySwitch: 'const displayFiatLabel =',
    getFiatCodeFromControl: 'tokens.find(token => isATHRFiatCurrency(token))',
    getStakeSelectedFiatCode: 'return ranked[0]?.code || null;',
    syncDisplayModeFromStakeWalletSettings: 'const displayFiatLabel =',
    createATHRV26WalletBridge: 'getDisplayPreference,',
    refreshDisplayCurrencyViews: 'syncATHRHeaderCryptoTooltips(document, activeGameCurrency);',
    syncATHRHeaderCryptoTooltips: 'data-athr-local-fiat-conversion'
};

const legacyMarkers = {
    getDisplayAmountMode: "localStorage.getItem('athr_pref_fiat')",
    getLocalCurrencyCode: "localStorage.getItem('athr_pref_fiat')",
    getLocalCurrencySymbol: "localStorage.getItem('athr_pref_fiat')",
    findStakeFiatDisplaySwitch: 'if (/display\\s+crypto\\s+in\\s+fiat/i.test(directLabel)) return true;',
    getFiatCodeFromControl: '!SUPPORTED_CURRENCY_SET.has(token)',
    getStakeSelectedFiatCode: 'pendingStakeFiatCode || null',
    syncDisplayModeFromStakeWalletSettings: 'const walletDialog = dialogs.find(dialog => {',
    createATHRV26WalletBridge: "localStorage.setItem('athr_pref_fiat', code)",
    refreshDisplayCurrencyViews: 'refreshHeaderWalletPanel();',
    syncATHRHeaderCryptoTooltips: "wrapper.setAttribute('data-athr-tooltip-currency', code);"
};

function replaceSourceFragment(source, name, oldText, newText = '') {
    const first = source.indexOf(oldText);
    if (first < 0 || source.indexOf(oldText, first + oldText.length) !== -1) {
        throw new Error('Refusing to patch an unexpected editor fiat fragment: ' + name + '.');
    }
    return source.slice(0, first) + newText + source.slice(first + oldText.length);
}

function removeMarkedSection(source, name, startMarker, endMarker, requiredMarkers) {
    const start = source.indexOf(startMarker);
    const end = start < 0 ? -1 : source.indexOf(endMarker, start + startMarker.length);
    if (
        start < 0
        || end < 0
        || source.indexOf(startMarker, start + startMarker.length) !== -1
        || source.indexOf(endMarker, end + endMarker.length) !== -1
    ) {
        throw new Error('Refusing to remove an unexpected editor fiat section: ' + name + '.');
    }
    const section = source.slice(start, end);
    if (!requiredMarkers.every(marker => section.includes(marker))) {
        throw new Error('Editor fiat section did not match the expected ' + name + ' content.');
    }
    return source.slice(0, start) + source.slice(end);
}

function stripEditorFiatPreference(source) {
    const hasPreferenceKey = source.includes('PREF_FIAT_KEY');
    const hasPreferenceControl = source.includes('sudo-pref-fiat-select');
    if (!hasPreferenceKey && !hasPreferenceControl) return source;
    if (!hasPreferenceKey || !hasPreferenceControl) {
        throw new Error('Editor fiat preference UI is only partially present.');
    }

    const statsPreference = [
        '    const pref = readPref(PREF_FIAT_KEY);',
        "    const fiat = pref && pref !== 'AUTO' && Object.prototype.hasOwnProperty.call(FIAT_SYMBOLS, pref)",
        '      ? pref',
        "      : 'USD';"
    ].join('\n') + '\n';
    const refreshPreference = [
        '    if (prefFiatSelect && uiRoot.activeElement !== prefFiatSelect) {',
        "      const pref = readPref(PREF_FIAT_KEY) || 'AUTO';",
        "      prefFiatSelect.value = LOCAL_FIATS.indexOf(pref) !== -1 ? pref : 'AUTO';",
        '    }'
    ].join('\n') + '\n\n';
    const preferenceListener = [
        "    prefFiatSelect.addEventListener('change', function () {",
        '      const value = prefFiatSelect.value;',
        "      if (typeof bridge.setFiatPreference === 'function') bridge.setFiatPreference(value);",
        "      else if (value === 'AUTO') removePref(PREF_FIAT_KEY);",
        "      else if (LOCAL_FIATS.indexOf(value) !== -1) writePref(PREF_FIAT_KEY, value);",
        '      updateStatsDisplay();',
        '      showSaved();',
        '    });'
    ].join('\n') + '\n';

    source = replaceSourceFragment(source, 'preference key', "  const PREF_FIAT_KEY = 'athr_pref_fiat';\n");
    source = replaceSourceFragment(source, 'preference select reference', '  let prefFiatSelect = null;\n');
    source = replaceSourceFragment(source, 'preference option style', ', #sudo-pref-fiat-select option', '');
    source = removeMarkedSection(
        source,
        'preference builder',
        '  function populatePrefFiatSelect() {',
        '  function syncFromCurrency() {',
        ['PREF_FIAT_KEY', 'prefFiatSelect.firstChild']
    );
    source = replaceSourceFragment(source, 'stats fiat source', statsPreference, '    const fiat = getLocalCurrencyCode();\n');
    source = replaceSourceFragment(source, 'refresh preference select', refreshPreference);
    source = replaceSourceFragment(source, 'modal fiat state', "    const currentPrefFiat = readPref(PREF_FIAT_KEY) || 'AUTO';\n");
    source = removeMarkedSection(
        source,
        'modal preference control',
        '                <!-- Preferred Site Display Fiat -->',
        '                <!-- Active Wallet Portfolio -->',
        ['sudo-pref-fiat-select', 'PREFERRED DISPLAY FIAT', '</select>']
    );
    source = replaceSourceFragment(source, 'modal select reference', "    prefFiatSelect = uiRoot.getElementById('sudo-pref-fiat-select');\n");
    source = replaceSourceFragment(source, 'modal preference population', '    populatePrefFiatSelect();\n');
    source = replaceSourceFragment(source, 'preference change handler', preferenceListener);

    const residual = [
        'PREF_FIAT_KEY',
        'prefFiatSelect',
        'populatePrefFiatSelect',
        'currentPrefFiat',
        'sudo-pref-fiat-select',
        'PREFERRED DISPLAY FIAT'
    ].find(marker => source.includes(marker));
    if (residual) throw new Error('Editor fiat preference remained after patching: ' + residual + '.');
    return source;
}

function locateRuntimeFunctions(source) {
    const ast = acorn.parse(source, { ecmaVersion: 'latest', sourceType: 'script' });
    const statement = ast.body.find(node =>
        node.type === 'ExpressionStatement'
        && node.expression?.callee?.type === 'FunctionExpression'
        && source.slice(node.start, node.end).includes('function beginBetSession(')
    );
    if (!statement) throw new Error('Could not find the ATHR runtime wrapper.');

    const functions = new Map();
    for (const node of statement.expression.callee.body.body) {
        if (node.type !== 'FunctionDeclaration') continue;
        const name = node.id?.name;
        if (!Object.prototype.hasOwnProperty.call(replacements, name)) continue;
        if (functions.has(name)) throw new Error('Found duplicate function: ' + name);
        functions.set(name, node);
    }
    for (const name of Object.keys(replacements)) {
        if (!functions.has(name)) throw new Error('Missing expected function: ' + name);
    }
    return functions;
}

function syntaxCheck(source, target) {
    try {
        acorn.parse(source, { ecmaVersion: 'latest', sourceType: 'script' });
    } catch (error) {
        const loc = error.loc ? error.loc.line + ':' + error.loc.column : 'unknown location';
        throw new Error('Acorn syntax check failed at ' + loc + '.');
    }

    const check = spawnSync(process.execPath, ['--check', target], { encoding: 'utf8' });
    if (check.error || check.status !== 0) {
        const output = String(check.stderr || check.stdout || check.error?.message || 'node --check failed')
            .split('\n')
            .slice(0, 6)
            .map(line => line.slice(0, 240))
            .join('\n');
        throw new Error('Node syntax check failed:\n' + output);
    }
}

function patchFile(target) {
    const diskOriginal = fs.readFileSync(target, 'utf8');
    const original = stripEditorFiatPreference(diskOriginal);
    const editorPreferenceChanged = original !== diskOriginal;
    const nodes = locateRuntimeFunctions(original);
    const edits = [];

    for (const [name, node] of nodes) {
        const current = original.slice(node.start, node.end);
        const replacement = replacements[name];
        if (current === replacement || current.includes(patchedMarkers[name])) continue;
        if (!current.includes(legacyMarkers[name])) {
            throw new Error('Refusing to replace an unexpected version of ' + name + '.');
        }
        edits.push({ start: node.start, end: node.end, replacement, name });
    }

    let updated = original;
    for (const edit of edits.sort((a, b) => b.start - a.start)) {
        updated = updated.slice(0, edit.start) + edit.replacement + updated.slice(edit.end);
    }

    try {
        acorn.parse(updated, { ecmaVersion: 'latest', sourceType: 'script' });
    } catch (error) {
        const loc = error.loc ? error.loc.line + ':' + error.loc.column : 'unknown location';
        throw new Error('Patched candidate failed Acorn syntax validation at ' + loc + '.');
    }

    const changed = editorPreferenceChanged || edits.length > 0;
    if (changed) fs.writeFileSync(target, updated, 'utf8');
    try {
        syntaxCheck(updated, target);
    } catch (error) {
        if (changed) fs.writeFileSync(target, diskOriginal, 'utf8');
        throw error;
    }

    return [
        ...(editorPreferenceChanged ? ['native-synced editor fiat UI'] : []),
        ...edits.map(edit => edit.name)
    ];
}

const target = process.argv[2];
if (!target) {
    console.error('Usage: node currency-fixes.cjs <userscript-path>');
    process.exit(2);
}

try {
    const resolved = path.resolve(process.cwd(), target);
    const changed = patchFile(resolved);
    console.log(changed.length
        ? 'Patched and syntax-checked: ' + changed.join(', ')
        : 'Already patched and syntax-checked.');
} catch (error) {
    console.error(error.message);
    process.exitCode = 1;
}
