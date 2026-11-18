    const athrAdditionalWalletMenus = new Set();
    const athrAdditionalWalletSignatures = new WeakMap();
    function syncATHRAdditionalWalletOptions(root = document) {
        if (!settings.enableFakeBalance || !root?.querySelectorAll) return;
        const rows = Array.from(root.querySelectorAll('button[data-testid^="coin-toggle-currency-"]:not([data-athr-local-wallet-row])'));
        for (const row of rows) {
            if (row.closest('#balance-ui, [data-athr-wallet-overview-section], [role="dialog"]')) continue;
            const menu = row.closest('[role="listbox"], .currencies') || row.parentElement;
            if (menu && menu !== document.body && menu !== document.documentElement) athrAdditionalWalletMenus.add(menu);
        }
        root.querySelectorAll('input[type="search"], input[placeholder*="Recherche" i], input[placeholder*="Search" i]').forEach(input => {
            let parent = input.parentElement;
            for (let depth = 0; parent && parent !== document.body && depth < 4; depth++, parent = parent.parentElement) {
                if (parent.closest('#balance-ui, [role="dialog"]')) break;
                if (/wallet settings|param[eè]tres du porte/i.test(parent.textContent || '')) { athrAdditionalWalletMenus.add(parent); break; }
            }
        });
        for (const menu of athrAdditionalWalletMenus) {
            if (!menu.isConnected) { athrAdditionalWalletMenus.delete(menu); continue; }
            if (menu.hidden || menu.closest('[hidden], [aria-hidden="true"]') || getComputedStyle(menu).display === 'none') continue;
            const search = menu.querySelector('input[type="search"], input[placeholder*="Recherche" i], input[placeholder*="Search" i]')
                || menu.parentElement?.querySelector('input[type="search"], input[placeholder*="Recherche" i], input[placeholder*="Search" i]');
            if (search && !search.dataset.athrLocalWalletSearch) {
                search.dataset.athrLocalWalletSearch = 'true';
                search.addEventListener('input', () => requestAnimationFrame(() => syncATHRAdditionalWalletOptions(document)));
            }
            const query = String(search?.value || '').trim().toUpperCase();
            const native = Array.from(menu.querySelectorAll('button[data-testid^="coin-toggle-currency-"]:not([data-athr-local-wallet-row])'));
            const present = new Set(native.map(row => getRawCurrencyCodeFromElement(row)).filter(Boolean));
            const codes = SUPPORTED_CURRENCY_CODES.filter(code => !present.has(code)
                && (query ? (code + ' ' + CRYPTO_CURRENCIES[code].name).toUpperCase().includes(query) : getATHR26NativeBalance(code) > 0));
            const signature = JSON.stringify([query, codes.map(code => [code, formatATHRAdditionalWalletAmount(code)]), activeGameCurrency, getDisplayAmountMode(), getLocalCurrencyCode()]);
            if (athrAdditionalWalletSignatures.get(menu) === signature) continue;
            athrAdditionalWalletSignatures.set(menu, signature);
            let group = menu.querySelector('[data-athr-additional-wallets]');
            if (!group) { group = document.createElement('div'); group.setAttribute('data-athr-additional-wallets', 'true'); menu.appendChild(group); }
            group.replaceChildren();
            for (const code of codes) {
                const row = document.createElement('button'); row.type = 'button'; row.setAttribute('role', 'option');
                row.setAttribute('data-testid', 'coin-toggle-currency-' + code.toLowerCase());
                row.setAttribute('data-currency-code', code); row.setAttribute('data-athr-local-wallet-row', code);
                row.title = 'Local demo wallet'; row.style.cssText = 'display:flex;align-items:center;justify-content:space-between;width:100%;gap:10px;padding:10px 8px;background:transparent;border:0;color:inherit;font:inherit;cursor:pointer;';
                row.innerHTML = '<span data-ds-text="true">' + formatATHRAdditionalWalletAmount(code) + '</span><span style="display:flex;align-items:center;gap:8px">' + getCurrencyIconSVG(code,20) + '<span>' + code + '</span></span>';
                row.addEventListener('click', event => { event.preventDefault(); event.stopPropagation(); getActiveCurrencyButton()?.click(); });
                group.appendChild(row);
            }
            menu.querySelectorAll('span, p, div').forEach(node => {
                if (node === group || node.contains(group) || group.contains(node) || node.children.length) return;
                const unavailable = /^(?:devise non disponible|currency not available|no currencies available)$/i.test(node.textContent.trim());
                if (unavailable) node.hidden = codes.length > 0;
            });
        }
    }

    function formatATHRAdditionalWalletAmount(code) {
        return isATHRFiatCurrency(code)
            ? new Intl.NumberFormat('en-US', {style:'currency',currency:code,minimumFractionDigits:2,maximumFractionDigits:2}).format(getATHR26NativeBalance(code))
            : formatBalance(getCryptoBalance(code), code);
    }
