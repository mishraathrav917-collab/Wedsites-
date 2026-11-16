const fs=require('fs'),acorn=require('../animation-tools/node_modules/acorn');const file='original-file-animation-fixed.user.js';let s=fs.readFileSync(file,'utf8');
s=s.replace(`      if (value === 'AUTO') removePref(PREF_FIAT_KEY);
      else if (LOCAL_FIATS.indexOf(value) !== -1) writePref(PREF_FIAT_KEY, value);`, `      if (typeof bridge.setFiatPreference === 'function') bridge.setFiatPreference(value);
      else if (value === 'AUTO') removePref(PREF_FIAT_KEY);
      else if (LOCAL_FIATS.indexOf(value) !== -1) writePref(PREF_FIAT_KEY, value);`);
s=s.replace('            getRate: getATHRWalletUnitRate,', `            getRate(currency) {
                const code = String(currency || '').toUpperCase();
                if (ensureCurrencyRegistered(code)) return getATHRWalletUnitRate(code);
                const perDollar = getEffectiveFiatRate(code);
                return perDollar > 0 ? 1 / perDollar : 1;
            },
            setFiatPreference(currency) {
                const code = String(currency || 'AUTO').toUpperCase();
                if (code !== 'AUTO' && !/^[A-Z]{3}$/.test(code)) return;
                const previousBetUsd = captureBetInputUsdBeforeDisplayChange();
                if (code === 'AUTO') localStorage.removeItem('athr_pref_fiat');
                else localStorage.setItem('athr_pref_fiat', code);
                if (previousBetUsd !== null) pendingStakeDisplayBetUsd = previousBetUsd;
                if (getDisplayAmountMode() === 'LOCAL') void ensureStakeFiatRate(getLocalCurrencyCode());
                reconcileBetInputWithStakeDisplay();
                updateBalanceUI();
                updateCurrencyConversion();
                updateBetHistoryTable();
            },`);
s=s.replace('            athr26Balances, CRYPTO_RATES, getBetSessionCurrency(), fakeStats','            athr26Balances, CRYPTO_RATES, stakeFiatRates, getBetSessionCurrency(), fakeStats');
s=s.replace(`    function getDisplayAmountMode() {
        const mode =`, `    function getDisplayAmountMode() {
        const preference = localStorage.getItem('athr_pref_fiat');
        if (preference && preference !== 'AUTO' && /^[A-Z]{3}$/.test(preference)) return preference === 'USD' ? 'USD' : 'LOCAL';
        const mode =`);
s=s.replace(`    function getLocalCurrencyCode() {
        const code =`, `    function getLocalCurrencyCode() {
        const preference = localStorage.getItem('athr_pref_fiat');
        if (preference && preference !== 'AUTO' && /^[A-Z]{3}$/.test(preference)) return preference;
        const code =`);
s=s.replace(`    function getLocalCurrencySymbol() {
        const symbol =`, `    function getLocalCurrencySymbol() {
        const preference = localStorage.getItem('athr_pref_fiat');
        if (preference && preference !== 'AUTO' && /^[A-Z]{3}$/.test(preference)) return getFiatCurrencySymbol(preference);
        const symbol =`);
acorn.parse(s,{ecmaVersion:'latest'});fs.writeFileSync(file,s);console.log('Connected the original fiat preference control without changing its interface');
