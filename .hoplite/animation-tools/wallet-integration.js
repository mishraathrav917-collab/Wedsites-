    let athrV26WalletEditor = null;
    let athrWalletStorageInstalled = false;
    let athrWalletRenderSignature = "";

    function getATHRWalletUnitRate(currency) {
        const code = ensureCurrencyRegistered(currency);
        const rate = Number(CRYPTO_RATES[code]) || Number(CRYPTO_RATE_DEFAULTS[code]);
        return Number.isFinite(rate) && rate > 0 ? rate : 1;
    }

    function createATHRV26WalletBridge() {
        return {
            currencies: [...SUPPORTED_CURRENCY_CODES],
            getBalances() {
                return Object.fromEntries(SUPPORTED_CURRENCY_CODES.map(code => [
                    code.toLowerCase(), getCryptoBalance(code) / getATHRWalletUnitRate(code)
                ]));
            },
            setBalance(currency, amount) {
                const code = ensureCurrencyRegistered(currency);
                const nativeAmount = Number(amount);
                const usdAmount = nativeAmount * getATHRWalletUnitRate(code);
                if (!code || !Number.isFinite(nativeAmount) || nativeAmount < 0 || !Number.isFinite(usdAmount)) throw new RangeError('Invalid wallet amount');
                // Mines accounts in USD; the replacement editor accepts native coin units.
                setCryptoBalance(code, usdAmount, { save: false });
                updateBalanceUI();
                updateCurrencyConversion();
                return true;
            },
            clearBalances() {
                SUPPORTED_CURRENCY_CODES.forEach(code => setCryptoBalance(code, 0, { save: false }));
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
            resetStats() {
                resetStats();
                updateBalanceUI();
            }
        };
    }

    function refreshATHRReplacementWallet() {
        if (!athrV26WalletEditor) return;
        const signature = JSON.stringify([
            cryptoBalances, CRYPTO_RATES, getBetSessionCurrency(), fakeStats
        ]);
        if (signature === athrWalletRenderSignature) return;
        athrWalletRenderSignature = signature;
        athrV26WalletEditor.refresh();
    }

    function ensureATHRReplacementWallet() {
        if (!document.body) return;
        if (!athrV26WalletEditor || !document.getElementById('athr-v26-wallet-editor-root')) {
            athrWalletRenderSignature = "";
            athrV26WalletEditor = installATHRV26WalletEditor(createATHRV26WalletBridge());
        }
        const panel = document.getElementById('balance-ui');
        if (panel && !panel.hasAttribute('data-athr-wallet-replaced')) {
            panel.setAttribute('data-athr-wallet-replaced', '');
            panel.style.display = 'none';
            panel.classList.add('tm-settings-open');
            const launcher = document.getElementById('athr-mobile-launcher');
            if (launcher) launcher.hidden = false;
            const openWallet = document.createElement('button');
            openWallet.type = 'button';
            openWallet.id = 'athr-open-v26-wallet';
            openWallet.className = 'balance-ui-mini-btn';
            openWallet.textContent = 'Open balance wallet';
            openWallet.addEventListener('click', () => athrV26WalletEditor.open());
            panel.querySelector('#balance-ui-header')?.after(openWallet);
            const subtitle = panel.querySelector('.athr-brand-subtitle');
            if (subtitle) subtitle.textContent = 'MINES TOOLS · LOCAL DEMO';
        }
        if (!document.getElementById('athr-wallet-replacement-style')) {
            const style = document.createElement('style');
            style.id = 'athr-wallet-replacement-style';
            style.textContent = `
                #balance-ui[data-athr-wallet-replaced] > :is(.athr-wallet-label, #athr-session-lock, #athr-coin-grid, .athr-balance-card, #athr-wallet-sync-status, #athr-native-mirror, #balance-controls, #quick-balance-presets, #balance-stats),
                #balance-ui[data-athr-wallet-replaced] .quick-actions-grid { display: none !important; }
                body:has(#athr-v26-wallet-editor-root .av26-backdrop.is-open) #athr-mobile-launcher { visibility: hidden !important; }
                #athr-mobile-launcher { left: auto !important; right: 86px !important; bottom: 22px !important; }
                #athr-open-v26-wallet { margin: 12px !important; width: calc(100% - 24px) !important; min-height: 40px; }
            `;
            (document.head || document.documentElement).appendChild(style);
        }
        if (!athrWalletStorageInstalled) {
            athrWalletStorageInstalled = true;
            window.addEventListener('storage', event => {
                if (event.key !== CRYPTO_BALANCES_KEY || !settings.saveBalance) return;
                let parsed;
                try { parsed = event.newValue === null ? {} : JSON.parse(event.newValue); }
                catch (_) { return; }
                if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return;
                const next = createEmptyCryptoBalances();
                for (const code of SUPPORTED_CURRENCY_CODES) {
                    const value = Number(parsed[code]);
                    if (Number.isFinite(value) && value >= 0) next[code] = value;
                }
                if (SUPPORTED_CURRENCY_CODES.every(code => next[code] === getCryptoBalance(code))) return;
                cryptoBalances = next;
                currentBalance = getCryptoBalance(activeGameCurrency);
                updateBalanceUI();
                updateCurrencyConversion();
            });
        }
        refreshATHRReplacementWallet();
    }
