function installATHRV26WalletEditor(bridge) {
  'use strict';

  const REQUIRED = [
    'getBalances', 'setBalance', 'clearBalances', 'getCurrency',
    'setCurrency', 'getRate', 'getStats', 'resetStats'
  ];
  const BUILTIN_CURRENCIES = [
    'BTC', 'ETH', 'LTC', 'USDT', 'USDC', 'DOGE',
    'BCH', 'XRP', 'TRX', 'SOL', 'BUSD'
  ];
  const HOST_ID = 'athr-v26-wallet-host';
  const MODAL_ID = 'sudo-balance-modal';
  const FAB_ID = 'sudo-fab';
  const STYLE_ID = 'athr-v26-wallet-compact-style';
  const OUTER_STYLE_ID = 'athr-v26-wallet-outer-style';
  const API_KEY = '__athrV26WalletEditorAPI';
  const MAX_PICKER_RESULTS = 100;

  if (!bridge || REQUIRED.some(function (name) {
    return typeof bridge[name] !== 'function';
  })) {
    throw new TypeError('installATHRV26WalletEditor requires the synchronous wallet bridge.');
  }
  if (typeof document === 'undefined') {
    throw new Error('The wallet editor requires a browser document.');
  }

  const embedded = typeof bridge.mount === 'function';
  const existingHost = document.getElementById(HOST_ID);
  if (existingHost && existingHost[API_KEY]) return existingHost[API_KEY];
  const existingFab = document.getElementById(FAB_ID);
  if (existingFab && existingFab[API_KEY]) return existingFab[API_KEY];

  let host = null;
  let root = null;
  let modal = null;
  let trigger = null;
  let triggerSummary = null;
  let currencySelect = null;
  let currencyInput = null;
  let usdInput = null;
  let pickerButton = null;
  let pickerLabel = null;
  let pickerPanel = null;
  let searchInput = null;
  let optionsList = null;
  let siteDisplayCode = null;
  let siteDisplayValue = null;
  let sessionNote = null;
  let statusText = null;
  let applyButton = null;
  let clearButton = null;
  let clearAllButton = null;
  let isOpen = false;
  let pickerOpen = false;
  let draftDirty = false;
  let selectedCode = '';
  let currencySignature = '';
  let globalStyle = null;
  let ownsGlobalStyle = false;

  const api = {
    open: openEditor,
    close: closeEditor,
    toggle: toggleEditor,
    render: render,
    refresh: render,
    mount: mount,
    destroy: destroy
  };

  function getNode(id) {
    if (!root) return null;
    if (typeof root.getElementById === 'function') return root.getElementById(id);
    return root.querySelector('#' + id);
  }

  function normalizeCurrency(value) {
    const code = String(value || '').trim().toUpperCase();
    return /^[A-Z0-9]{2,12}$/.test(code) ? code : '';
  }

  function availableCurrencies() {
    const supplied = Array.isArray(bridge.currencies) ? bridge.currencies : [];
    const result = [];
    BUILTIN_CURRENCIES.concat(supplied).forEach(function (value) {
      const code = normalizeCurrency(value);
      if (code && result.indexOf(code) === -1) result.push(code);
    });
    return result;
  }

  function currentCurrency(currencies) {
    let code = '';
    try {
      code = normalizeCurrency(bridge.getCurrency());
    } catch (_) {}
    const available = currencies || availableCurrencies();
    if (code && available.indexOf(code) !== -1) return code;
    if (available.indexOf('USDT') !== -1) return 'USDT';
    return available[0] || 'USDT';
  }

  function readBalances() {
    try {
      const value = bridge.getBalances();
      return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
    } catch (_) {
      return {};
    }
  }

  function readBalance(code, balances) {
    const currency = normalizeCurrency(code);
    const source = balances || readBalances();
    const raw = source[currency.toLowerCase()] !== undefined
      ? source[currency.toLowerCase()]
      : source[currency];
    const amount = Number(raw);
    return Number.isFinite(amount) ? Math.max(0, amount) : 0;
  }

  function formatInputAmount(value) {
    const amount = Number(value);
    if (!Number.isFinite(amount) || amount <= 0) return '0';
    return amount.toFixed(8).replace(/\.?0+$/, '') || '0';
  }

  function parseAmount(value) {
    const text = String(value == null ? '' : value).trim();
    if (!text) return null;
    const amount = Number(text);
    return Number.isFinite(amount) && amount >= 0 ? amount : null;
  }

  function readPreference(key) {
    try {
      return window.localStorage ? window.localStorage.getItem(key) : null;
    } catch (_) {
      return null;
    }
  }

  function displayPreference(nativeCode) {
    let mode = '';
    let code = '';
    try {
      if (typeof bridge.getDisplayMode === 'function') {
        mode = String(bridge.getDisplayMode() || '').trim().toUpperCase();
      }
    } catch (_) {}
    try {
      if (typeof bridge.getDisplayCurrency === 'function') {
        code = normalizeCurrency(bridge.getDisplayCurrency());
      }
    } catch (_) {}

    if (!mode) {
      const fiat = normalizeCurrency(readPreference('athr_pref_fiat'));
      if (fiat && fiat !== 'AUTO' && /^[A-Z]{3}$/.test(fiat)) {
        mode = 'LOCAL';
        code = code || fiat;
      } else {
        mode = 'USD';
      }
    }
    if (mode === 'CRYPTO') code = code || nativeCode;
    else if (mode === 'LOCAL' && !code) {
      try {
        code = normalizeCurrency(typeof bridge.getLocalCurrency === 'function'
          ? bridge.getLocalCurrency()
          : bridge.getLocalCurrencyCode());
      } catch (_) {}
    }
    if (!code) code = 'USD';
    return { mode: mode, code: code };
  }

  function getRate(code) {
    try {
      const value = Number(bridge.getRate(code));
      return Number.isFinite(value) && value > 0 ? value : null;
    } catch (_) {
      return null;
    }
  }

  function formatMoney(value, code, mode) {
    if (!Number.isFinite(value)) return '\u2014';
    if (mode === 'CRYPTO') {
      return formatInputAmount(value) + ' ' + code;
    }
    try {
      return new Intl.NumberFormat('en-US', {
        style: 'currency',
        currency: code,
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
      }).format(value);
    } catch (_) {
      return code + ' ' + value.toLocaleString('en-US', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
      });
    }
  }

  function isReadOnly() {
    try {
      if (typeof bridge.isReadOnly === 'function') return Boolean(bridge.isReadOnly());
      if (bridge.isReadOnly === true || bridge.sessionReadOnly === true) return true;
      if (typeof bridge.isSessionActive === 'function') return Boolean(bridge.isSessionActive());
      if (bridge.isSessionActive === true) return true;
    } catch (_) {
      return true;
    }
    return false;
  }

  function ensureOuterStyles() {
    if (!embedded || document.getElementById(OUTER_STYLE_ID)) return;
    globalStyle = document.createElement('style');
    globalStyle.id = OUTER_STYLE_ID;
    globalStyle.dataset.athrCompactWallet = 'true';
    globalStyle.textContent = [
      '#balance-ui { box-sizing:border-box !important; width:min(330px, calc(100vw - 16px)) !important; max-width:min(330px, calc(100vw - 16px)) !important; max-height:calc(100vh - 16px) !important; max-height:min(82vh, calc(100dvh - 16px)) !important; padding:12px !important; overflow-x:hidden !important; overflow-y:auto !important; color:#e2e8f0 !important; background:#111827 !important; border:1px solid #334155 !important; border-radius:14px !important; box-shadow:0 8px 24px rgba(2,6,23,.34) !important; backdrop-filter:none !important; -webkit-backdrop-filter:none !important; transition:opacity 130ms ease, transform 130ms ease, border-color 130ms ease !important; }',
      '#balance-ui::before, #balance-ui::after { content:none !important; display:none !important; animation:none !important; filter:none !important; }',
      '#balance-ui:hover { transform:none !important; box-shadow:0 8px 24px rgba(2,6,23,.34) !important; border-color:#334155 !important; }',
      '#balance-ui-header { margin-bottom:8px !important; padding-bottom:8px !important; border-color:#334155 !important; }',
      '#balance-ui-title { color:#e2e8f0 !important; font-family:system-ui,sans-serif !important; font-size:15px !important; }',
      '#balance-ui .athr-brand-subtitle { color:#94a3b8 !important; letter-spacing:.04em !important; }',
      '#athr-mobile-launcher { backdrop-filter:none !important; -webkit-backdrop-filter:none !important; filter:none !important; animation:none !important; background:#111827 !important; border:1px solid #334155 !important; box-shadow:0 4px 14px rgba(2,6,23,.35) !important; transition:transform 120ms ease, opacity 120ms ease !important; }',
      '#athr-mobile-launcher::before, #athr-mobile-launcher::after { animation:none !important; filter:none !important; }',
      '@media (prefers-reduced-motion: reduce) { #balance-ui, #athr-mobile-launcher { scroll-behavior:auto !important; transition:none !important; animation:none !important; } }'
    ].join('\n');
    (document.head || document.documentElement).appendChild(globalStyle);
    ownsGlobalStyle = true;
  }

  function uiStyles() {
    return [
      ':host { all:initial; box-sizing:border-box; display:block; width:100%; max-width:330px; color:#e2e8f0; font:13px/1.4 system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif; }',
      '* { box-sizing:border-box; }',
      '.wallet-root { position:relative; width:100%; max-width:330px; color:#e2e8f0; font:13px/1.4 system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif; }',
      '.wallet-trigger { display:flex; align-items:center; justify-content:space-between; gap:12px; width:100%; min-height:52px; padding:9px 11px; border:1px solid #334155; border-radius:12px; background:#111827; color:#e2e8f0; text-align:left; cursor:pointer; }',
      '.wallet-trigger:hover, .wallet-trigger:focus-visible { border-color:#22d3ee; outline:none; }',
      '.trigger-copy { display:grid; gap:2px; min-width:0; }',
      '.trigger-demo { color:#94a3b8; font-size:9px; font-weight:700; letter-spacing:.035em; text-transform:uppercase; white-space:nowrap; }',
      '.trigger-balance { overflow:hidden; color:#f1f5f9; font-size:12px; font-weight:650; text-overflow:ellipsis; white-space:nowrap; }',
      '.trigger-open { flex:0 0 auto; padding:5px 8px; border:1px solid #334155; border-radius:8px; color:#67e8f9; font-size:11px; font-weight:650; }',
      '.wallet-standalone-row { display:flex; align-items:center; justify-content:flex-end; gap:8px; width:100%; pointer-events:auto; }',
      '.wallet-standalone-disclosure { padding:6px 8px; border:1px solid #334155; border-radius:9px; background:#111827; color:#94a3b8; font-size:9px; font-weight:700; letter-spacing:.02em; white-space:nowrap; pointer-events:none; }',
      '.wallet-standalone-fab { display:flex; align-items:center; justify-content:center; width:44px; height:44px; margin-left:auto; border:1px solid #334155; border-radius:12px; background:#111827; color:#67e8f9; font-size:15px; font-weight:700; cursor:pointer; box-shadow:0 5px 14px rgba(2,6,23,.35); transition:transform 120ms ease, opacity 120ms ease; pointer-events:auto; }',
      '.wallet-standalone-fab:hover, .wallet-standalone-fab:focus-visible { border-color:#22d3ee; outline:none; transform:translateY(-1px); }',
      '#sudo-balance-modal { display:grid; grid-template-rows:0fr; width:100%; margin:0; opacity:0; transform:translateY(4px); visibility:hidden; pointer-events:none; transition:grid-template-rows 130ms ease, opacity 130ms ease, transform 130ms ease, visibility 130ms linear; }',
      '#sudo-balance-modal[data-open="true"] { grid-template-rows:1fr; margin-top:8px; opacity:1; transform:translateY(0); visibility:visible; pointer-events:auto; }',
      '.wallet-card { min-height:0; overflow:hidden; padding:12px; border:1px solid #334155; border-radius:14px; background:#111827; box-shadow:0 8px 22px rgba(2,6,23,.28); }',
      '.wallet-header { display:flex; align-items:center; justify-content:space-between; gap:10px; margin-bottom:10px; }',
      '.wallet-title { margin:0; color:#f1f5f9; font-size:14px; font-weight:700; }',
      '.wallet-close { min-height:32px; padding:5px 8px; border:1px solid #334155; border-radius:8px; background:#1e293b; color:#cbd5e1; font-size:11px; cursor:pointer; }',
      '.wallet-close:hover, .wallet-close:focus-visible { border-color:#22d3ee; color:#e2e8f0; outline:none; }',
      '.wallet-field { display:grid; gap:5px; margin-top:10px; }',
      '.field-label { color:#94a3b8; font-size:11px; font-weight:650; }',
      '.picker-button, .wallet-input { display:flex; align-items:center; justify-content:space-between; width:100%; min-height:40px; padding:8px 10px; border:1px solid #475569; border-radius:9px; background:#0f172a; color:#f1f5f9; font:inherit; }',
      '.picker-button { text-align:left; cursor:pointer; }',
      '.picker-button:hover, .picker-button:focus-visible, .wallet-input:focus-visible { border-color:#22d3ee; outline:2px solid rgba(34,211,238,.18); outline-offset:1px; }',
      '.picker-panel { margin-top:5px; padding:7px; border:1px solid #334155; border-radius:10px; background:#0f172a; }',
      '.picker-search { width:100%; min-height:36px; padding:7px 9px; border:1px solid #475569; border-radius:8px; background:#111827; color:#f1f5f9; font:inherit; }',
      '.picker-search:focus-visible { border-color:#22d3ee; outline:2px solid rgba(34,211,238,.18); outline-offset:1px; }',
      '.picker-options { max-height:156px; margin-top:6px; overflow:auto; overscroll-behavior:contain; }',
      '.picker-option { display:flex; align-items:center; width:100%; min-height:34px; padding:6px 8px; border:0; border-radius:6px; background:transparent; color:#cbd5e1; text-align:left; font:inherit; cursor:pointer; }',
      '.picker-option:hover, .picker-option:focus-visible, .picker-option[aria-selected="true"] { background:#1e293b; color:#67e8f9; outline:none; }',
      '.picker-empty { padding:9px 7px; color:#94a3b8; font-size:11px; }',
      '.amount-row { display:grid; grid-template-columns:minmax(0,1fr) auto; gap:7px; }',
      '.wallet-input { min-width:0; display:block; text-align:right; font-variant-numeric:tabular-nums; }',
      '.wallet-input[readonly] { color:#cbd5e1; }',
      '.wallet-apply { min-width:74px; min-height:40px; padding:8px 12px; border:1px solid #0891b2; border-radius:9px; background:#0e7490; color:#ecfeff; font-size:12px; font-weight:700; cursor:pointer; }',
      '.wallet-apply:hover, .wallet-apply:focus-visible { background:#0891b2; outline:2px solid rgba(34,211,238,.22); outline-offset:1px; }',
      '.wallet-apply:disabled, .wallet-clear:disabled { cursor:not-allowed; opacity:.55; }',
      '.wallet-conversion { display:flex; align-items:baseline; justify-content:space-between; gap:8px; margin-top:10px; color:#94a3b8; font-size:11px; }',
      '.wallet-conversion-value { color:#67e8f9; font-size:13px; font-weight:700; font-variant-numeric:tabular-nums; text-align:right; }',
      '.usd-row { display:grid; grid-template-columns:minmax(0,1fr) 100px; align-items:center; gap:8px; margin-top:7px; color:#64748b; font-size:10px; }',
      '.usd-output { width:100%; min-height:28px; padding:4px 6px; border:1px solid #334155; border-radius:7px; background:#0f172a; color:#94a3b8; font:11px/1.2 ui-monospace,SFMono-Regular,Consolas,monospace; text-align:right; }',
      '.wallet-actions { display:flex; align-items:center; justify-content:space-between; gap:8px; margin-top:10px; }',
      '.wallet-clear { min-height:36px; padding:6px 9px; border:1px solid #475569; border-radius:8px; background:#172033; color:#cbd5e1; font-size:11px; cursor:pointer; }',
      '.wallet-clear:hover, .wallet-clear:focus-visible { border-color:#22d3ee; outline:none; }',
      '.wallet-clear-all { min-height:32px; padding:4px 0; border:0; background:transparent; color:#94a3b8; font-size:10px; text-decoration:underline; text-underline-offset:2px; cursor:pointer; }',
      '.wallet-clear-all:hover, .wallet-clear-all:focus-visible { color:#fca5a5; outline:none; }',
      '.wallet-status { min-height:16px; margin:7px 0 0; color:#94a3b8; font-size:10px; }',
      '.wallet-status[data-kind="error"] { color:#fca5a5; }',
      '.session-note { margin:8px 0 0; padding:7px 8px; border-left:2px solid #38bdf8; background:#0f172a; color:#bae6fd; font-size:10px; }',
      '.legacy-select { position:absolute !important; width:1px !important; height:1px !important; margin:-1px !important; padding:0 !important; overflow:hidden !important; clip:rect(0,0,0,0) !important; clip-path:inset(50%) !important; white-space:nowrap !important; border:0 !important; }',
      ':host(.athr-wallet-standalone) { position:fixed; inset-inline-end:max(8px, env(safe-area-inset-right)); inset-block-end:max(8px, env(safe-area-inset-bottom)); z-index:2147483646; width:min(330px, calc(100vw - 16px)); max-width:330px; pointer-events:none; }',
      ':host(.athr-wallet-standalone) #sudo-balance-modal { position:absolute; inset-inline-end:0; inset-block-end:52px; max-height:min(76vh, calc(100dvh - 72px)); overflow:auto; }',
      ':host(.athr-wallet-standalone) #sudo-balance-modal .wallet-card { max-height:min(76vh, calc(100dvh - 72px)); overflow:auto; }',
      '.athr-wallet-standalone { position:fixed; inset-inline-end:max(8px, env(safe-area-inset-right)); inset-block-end:max(8px, env(safe-area-inset-bottom)); z-index:2147483646; width:min(330px, calc(100vw - 16px)); max-width:330px; pointer-events:none; }',
      '.athr-wallet-standalone #sudo-balance-modal { position:absolute; inset-inline-end:0; inset-block-end:52px; max-height:min(76vh, calc(100dvh - 72px)); overflow:auto; }',
      '.athr-wallet-standalone #sudo-balance-modal .wallet-card { max-height:min(76vh, calc(100dvh - 72px)); overflow:auto; }',
      '@media (max-width:480px) { :host, .wallet-root { max-width:330px; } :host(.athr-wallet-standalone), .athr-wallet-standalone { width:min(330px, calc(100vw - 16px)); } }',
      '@media (max-width:480px) { .wallet-input, .picker-search { font-size:16px; } }',
      '@media (prefers-reduced-motion: reduce) { #sudo-balance-modal, .wallet-standalone-fab { scroll-behavior:auto; transition:none !important; animation:none !important; } }'
    ].join('\n');
  }

  function ensureStyles() {
    if (!root || getNode(STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = uiStyles();
    if (root.nodeType === 11) root.appendChild(style);
    else root.insertBefore(style, root.firstChild);
  }

  function createHost() {
    host = document.createElement('div');
    host.id = HOST_ID;
    host.className = embedded ? 'athr-wallet-embedded' : 'athr-wallet-standalone';
    host.style.boxSizing = 'border-box';
    host.style.display = 'block';
    if (embedded) {
      host.style.width = '100%';
      host.style.maxWidth = '330px';
      root = host.attachShadow ? host.attachShadow({ mode: 'open' }) : host;
    } else {
      host.style.position = 'fixed';
      host.style.right = 'max(8px, env(safe-area-inset-right))';
      host.style.bottom = 'max(8px, env(safe-area-inset-bottom))';
      host.style.width = 'min(330px, calc(100vw - 16px))';
      host.style.maxWidth = '330px';
      host.style.zIndex = '2147483646';
      host.style.pointerEvents = 'none';
      root = host;
    }
    host[API_KEY] = api;
    ensureStyles();
    createTrigger();
  }

  function createTrigger() {
    trigger = document.createElement('button');
    trigger.type = 'button';
    trigger.id = embedded ? 'sudo-wallet-launcher' : FAB_ID;
    trigger.className = embedded ? 'wallet-trigger' : 'wallet-standalone-fab';
    trigger.setAttribute('aria-expanded', 'false');
    trigger.setAttribute('aria-controls', MODAL_ID);
    if (embedded) {
      trigger.setAttribute('aria-label', 'Open local demo balances; not real funds');
      const copy = document.createElement('span');
      copy.className = 'trigger-copy';
      const demo = document.createElement('span');
      demo.className = 'trigger-demo';
      demo.textContent = 'LOCAL DEMO \u00B7 NOT REAL FUNDS';
      const summary = document.createElement('span');
      summary.className = 'trigger-balance';
      summary.id = 'sudo-wallet-summary';
      copy.append(demo, summary);
      const action = document.createElement('span');
      action.className = 'trigger-open';
      action.textContent = 'Edit';
      trigger.append(copy, action);
      triggerSummary = summary;
    } else {
      trigger.setAttribute('aria-label', 'Open local demo wallet; not real funds');
      trigger.title = 'Local demo wallet \u00B7 not real funds';
      trigger.textContent = 'B';
      const row = document.createElement('div');
      row.className = 'wallet-standalone-row';
      const disclosure = document.createElement('span');
      disclosure.className = 'wallet-standalone-disclosure';
      disclosure.textContent = 'LOCAL DEMO \u00B7 NOT REAL FUNDS';
      row.append(disclosure, trigger);
      root.appendChild(row);
    }
    trigger.addEventListener('click', function () {
      if (isOpen) closeEditor(true);
      else openEditor(true);
    });
    if (embedded) root.appendChild(trigger);
  }

  function ensureHost() {
    if (!host) createHost();
    ensureStyles();
    ensureOuterStyles();
    if (embedded) {
      if (host.isConnected) return true;
      try {
        if (bridge.mount(host) === false) return false;
      } catch (_) {
        return false;
      }
      return host.isConnected;
    }
    if (!host.isConnected) (document.body || document.documentElement).appendChild(host);
    return host.isConnected;
  }

  function mount() {
    if (!ensureHost()) return false;
    updateTriggerSummary();
    return true;
  }

  function updateTriggerSummary() {
    if (!triggerSummary) return;
    const code = currentCurrency();
    const text = code + ' \u00B7 ' + formatInputAmount(readBalance(code));
    if (triggerSummary.textContent !== text) triggerSummary.textContent = text;
  }

  function populateCurrencySelect() {
    if (!currencySelect) return;
    const currencies = availableCurrencies();
    const signature = currencies.join('|');
    if (signature === currencySignature) return;
    currencySignature = signature;
    currencySelect.replaceChildren();
    currencies.forEach(function (code) {
      const option = document.createElement('option');
      option.value = code;
      option.textContent = code;
      currencySelect.appendChild(option);
    });
    if (selectedCode && currencies.indexOf(selectedCode) !== -1) currencySelect.value = selectedCode;
  }

  function updatePickerLabel() {
    if (pickerLabel) pickerLabel.textContent = selectedCode || currentCurrency();
  }

  function setPickerOpen(open, focusSearch) {
    pickerOpen = Boolean(open);
    if (!pickerPanel || !pickerButton) return;
    pickerPanel.hidden = !pickerOpen;
    pickerButton.setAttribute('aria-expanded', String(pickerOpen));
    if (pickerOpen) {
      renderCurrencyOptions();
      if (focusSearch && searchInput) searchInput.focus();
    }
  }

  function renderCurrencyOptions() {
    if (!optionsList || !searchInput) return;
    optionsList.replaceChildren();
    const query = String(searchInput.value || '').trim().toUpperCase();
    const matches = availableCurrencies().filter(function (code) {
      return !query || code.indexOf(query) !== -1;
    }).slice(0, MAX_PICKER_RESULTS);
    if (!matches.length) {
      const empty = document.createElement('div');
      empty.className = 'picker-empty';
      empty.textContent = 'No matching currency';
      optionsList.appendChild(empty);
      return;
    }
    matches.forEach(function (code) {
      const option = document.createElement('button');
      option.type = 'button';
      option.className = 'picker-option';
      option.setAttribute('role', 'option');
      option.setAttribute('aria-selected', String(code === selectedCode));
      option.setAttribute('data-currency', code);
      option.textContent = code;
      optionsList.appendChild(option);
    });
  }

  function selectCurrency(value) {
    const code = normalizeCurrency(value);
    const currencies = availableCurrencies();
    if (!code || currencies.indexOf(code) === -1) return false;
    const changed = code !== selectedCode;
    selectedCode = code;
    if (currencySelect) currencySelect.value = code;
    updatePickerLabel();
    if (changed && currencyInput) {
      currencyInput.value = formatInputAmount(readBalance(code));
      draftDirty = true;
    }
    setPickerOpen(false, false);
    if (searchInput) searchInput.value = '';
    updateReadOnlyState();
    updateConversion();
    if (optionsList) renderCurrencyOptions();
    return true;
  }

  function displayValues(code, amount) {
    const display = displayPreference(code);
    if (display.mode === 'LOCAL' && typeof bridge.isDisplayRateReady === 'function') {
      try {
        if (!bridge.isDisplayRateReady()) {
          return { display: display, usd: null, converted: null };
        }
      } catch (_) {
        return { display: display, usd: null, converted: null };
      }
    }
    const nativeRate = getRate(code);
    const displayRate = getRate(display.code);
    if (nativeRate === null || displayRate === null) {
      return { display: display, usd: null, converted: null };
    }
    const usd = amount * nativeRate;
    return {
      display: display,
      usd: usd,
      converted: displayRate > 0 ? usd / displayRate : null
    };
  }

  function updateConversion() {
    if (!currencyInput || !usdInput || !siteDisplayCode || !siteDisplayValue) return;
    const code = selectedCode || currentCurrency();
    const amount = parseAmount(currencyInput.value);
    if (amount === null) {
      usdInput.value = '';
      siteDisplayCode.textContent = displayPreference(code).code;
      siteDisplayValue.textContent = 'Enter a valid amount';
      return;
    }
    const result = displayValues(code, amount);
    siteDisplayCode.textContent = result.display.code;
    if (result.usd === null || result.converted === null) {
      usdInput.value = '';
      siteDisplayValue.textContent = 'Conversion unavailable';
      return;
    }
    if ((root.activeElement || document.activeElement) !== usdInput) usdInput.value = result.usd.toFixed(2);
    siteDisplayValue.textContent = formatMoney(
      result.converted,
      result.display.code,
      result.display.mode
    );
  }

  function updateReadOnlyState() {
    if (!currencyInput || !applyButton || !clearButton || !clearAllButton) return;
    const readOnly = isReadOnly();
    currencyInput.readOnly = readOnly;
    usdInput.readOnly = readOnly;
    applyButton.disabled = readOnly;
    clearButton.disabled = readOnly;
    clearAllButton.disabled = readOnly;
    if (sessionNote) {
      sessionNote.hidden = !readOnly;
      sessionNote.textContent = 'Balance edits are paused during the active round.';
    }
  }

  function createEditor() {
    if (modal) return;
    modal = document.createElement('section');
    modal.id = MODAL_ID;
    modal.className = 'wallet-editor';
    modal.setAttribute('role', 'region');
    modal.setAttribute('aria-label', 'Local demo wallet balance editor');
    modal.setAttribute('aria-hidden', 'true');
    modal.dataset.open = 'false';
    modal.inert = true;
    modal.innerHTML = [
      '<div class="wallet-card">',
      '  <header class="wallet-header">',
      '    <h2 class="wallet-title">Balance</h2>',
      '    <button type="button" id="sudo-close-btn" class="wallet-close">Minimize</button>',
      '  </header>',
      '  <div class="wallet-field">',
      '    <span class="field-label" id="sudo-currency-label">Currency</span>',
      '    <button type="button" id="sudo-picker-button" class="picker-button" aria-label="Select currency" aria-haspopup="listbox" aria-expanded="false" aria-controls="sudo-currency-options">',
      '      <span id="sudo-picker-label"></span><span aria-hidden="true">\u25BE</span>',
      '    </button>',
      '  </div>',
      '  <div id="sudo-picker-panel" class="picker-panel" hidden>',
      '    <label class="field-label" for="sudo-currency-search">Search currency</label>',
      '    <input id="sudo-currency-search" class="picker-search" type="search" autocomplete="off" spellcheck="false" aria-label="Search currencies" />',
      '    <div id="sudo-currency-options" class="picker-options" role="listbox" aria-label="Available currencies"></div>',
      '  </div>',
      '  <select id="sudo-currency-select" class="legacy-select" tabindex="-1" aria-hidden="true" aria-label="Legacy currency selector"></select>',
      '  <div class="wallet-field">',
      '    <label class="field-label" for="sudo-currency-input">Native balance</label>',
      '    <span class="amount-row">',
      '      <input id="sudo-currency-input" class="wallet-input" type="number" min="0" step="any" inputmode="decimal" autocomplete="off" aria-label="Native balance" />',
      '      <button type="button" id="sudo-set-btn" class="wallet-apply">Apply</button>',
      '    </span>',
      '  </div>',
      '  <div class="wallet-conversion"><span>Site display \u00B7 <span id="sudo-site-code"></span></span><output id="sudo-site-value" class="wallet-conversion-value"></output></div>',
      '  <label class="usd-row" for="sudo-usd-input"><span>USD equivalent</span><input id="sudo-usd-input" class="usd-output" type="number" min="0" step="any" inputmode="decimal" aria-label="USD balance" /></label>',
      '  <p id="sudo-session-note" class="session-note" hidden></p>',
      '  <div class="wallet-actions">',
      '    <button type="button" id="sudo-clear-btn" class="wallet-clear">Clear balance</button>',
      '    <button type="button" id="sudo-clear-all" class="wallet-clear-all">Clear all</button>',
      '  </div>',
      '  <p id="sudo-wallet-status" class="wallet-status" role="status" aria-live="polite"></p>',
      '</div>'
    ].join('');
    root.appendChild(modal);
    modal[API_KEY] = api;
    currencySelect = getNode('sudo-currency-select');
    currencyInput = getNode('sudo-currency-input');
    usdInput = getNode('sudo-usd-input');
    pickerButton = getNode('sudo-picker-button');
    pickerLabel = getNode('sudo-picker-label');
    pickerPanel = getNode('sudo-picker-panel');
    searchInput = getNode('sudo-currency-search');
    optionsList = getNode('sudo-currency-options');
    siteDisplayCode = getNode('sudo-site-code');
    siteDisplayValue = getNode('sudo-site-value');
    sessionNote = getNode('sudo-session-note');
    statusText = getNode('sudo-wallet-status');
    applyButton = getNode('sudo-set-btn');
    clearButton = getNode('sudo-clear-btn');
    clearAllButton = getNode('sudo-clear-all');

    populateCurrencySelect();
    selectedCode = currentCurrency();
    currencySelect.value = selectedCode;
    updatePickerLabel();

    pickerButton.addEventListener('click', function () {
      setPickerOpen(!pickerOpen, !pickerOpen);
    });
    searchInput.addEventListener('input', renderCurrencyOptions);
    searchInput.addEventListener('keydown', function (event) {
      if (event.key === 'Escape') {
        event.preventDefault();
        setPickerOpen(false, false);
        pickerButton.focus();
      } else if (event.key === 'ArrowDown') {
        event.preventDefault();
        const first = optionsList.querySelector('[role="option"]');
        if (first) first.focus();
      } else if (event.key === 'Enter') {
        const first = optionsList.querySelector('[role="option"]');
        if (first) {
          event.preventDefault();
          first.click();
        }
      }
    });
    optionsList.addEventListener('click', function (event) {
      const option = event.target && typeof event.target.closest === 'function'
        ? event.target.closest('[data-currency]')
        : null;
      if (!option) return;
      if (selectCurrency(option.getAttribute('data-currency'))) pickerButton.focus();
    });
    optionsList.addEventListener('keydown', function (event) {
      if (event.key === 'Escape') {
        event.preventDefault();
        setPickerOpen(false, false);
        pickerButton.focus();
      }
    });
    currencySelect.addEventListener('change', function () {
      selectCurrency(currencySelect.value);
    });
    currencyInput.addEventListener('input', function () {
      draftDirty = true;
      setStatus('');
      updateConversion();
    });
    currencyInput.addEventListener('change', updateConversion);
    usdInput.addEventListener('input', function () {
      if (isReadOnly()) return;
      const amount = parseAmount(usdInput.value);
      const rate = getRate(selectedCode || currentCurrency());
      if (amount === null || !rate) return;
      draftDirty = true;
      currencyInput.value = formatInputAmount(Number((amount / rate).toFixed(8)));
      setStatus('');
      updateConversion();
    });
    usdInput.addEventListener('blur', updateConversion);
    applyButton.addEventListener('click', applyBalance);
    clearButton.addEventListener('click', clearSelectedBalance);
    clearAllButton.addEventListener('click', clearAllBalances);
    getNode('sudo-close-btn').addEventListener('click', function () {
      closeEditor(true);
    });
    modal.addEventListener('keydown', function (event) {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      if (pickerOpen) {
        setPickerOpen(false, false);
        pickerButton.focus();
      } else {
        closeEditor(true);
      }
    });
  }

  function setStatus(message, kind) {
    if (!statusText) return;
    statusText.textContent = message || '';
    statusText.dataset.kind = kind || '';
  }

  function updateEditorFromBridge() {
    if (!modal || !isOpen) return;
    populateCurrencySelect();
    const currencies = availableCurrencies();
    const current = currentCurrency(currencies);
    const activeElement = root.activeElement;
    const amountFocused = activeElement === currencyInput;
    if (!draftDirty && !amountFocused) {
      selectedCode = current;
      currencySelect.value = current;
      currencyInput.value = formatInputAmount(readBalance(current));
    } else if (selectedCode && currencies.indexOf(selectedCode) === -1) {
      selectedCode = current;
    }
    updatePickerLabel();
    updateReadOnlyState();
    updateConversion();
    if (pickerOpen) renderCurrencyOptions();
  }

  function render() {
    if (!ensureHost()) return false;
    updateTriggerSummary();
    if (isOpen) updateEditorFromBridge();
    return true;
  }

  function openEditor(focus) {
    if (!ensureHost()) return false;
    if (embedded && typeof bridge.onOpen === 'function') {
      try {
        bridge.onOpen(host);
      } catch (_) {}
    }
    createEditor();
    isOpen = true;
    modal.dataset.open = 'true';
    modal.setAttribute('aria-hidden', 'false');
    modal.inert = false;
    trigger.setAttribute('aria-expanded', 'true');
    updateTriggerSummary();
    updateEditorFromBridge();
    if (focus === true && pickerButton) pickerButton.focus();
    return true;
  }

  function closeEditor(restoreFocus) {
    if (!modal) return true;
    isOpen = false;
    pickerOpen = false;
    modal.dataset.open = 'false';
    modal.setAttribute('aria-hidden', 'true');
    modal.inert = true;
    if (pickerPanel) pickerPanel.hidden = true;
    if (pickerButton) pickerButton.setAttribute('aria-expanded', 'false');
    if (trigger) trigger.setAttribute('aria-expanded', 'false');
    updateTriggerSummary();
    if (restoreFocus && trigger) trigger.focus();
    return true;
  }

  function toggleEditor() {
    return isOpen ? closeEditor(true) : openEditor(true);
  }

  function applyBalance() {
    if (isReadOnly()) {
      updateReadOnlyState();
      setStatus('Balance edits are paused during the active round.', 'error');
      return;
    }
    const code = normalizeCurrency(selectedCode);
    const amount = parseAmount(currencyInput && currencyInput.value);
    if (!code || availableCurrencies().indexOf(code) === -1 || amount === null) {
      setStatus('Enter a valid non-negative amount.', 'error');
      if (currencyInput) currencyInput.focus();
      return;
    }
    try {
      const stored = Number(amount.toFixed(8));
      if (bridge.setBalance(code, stored) === false) throw new Error('Balance update was rejected.');
      const selected = bridge.setCurrency(code);
      if (selected === false) throw new Error('Currency selection was rejected.');
      draftDirty = false;
      setStatus('Saved', 'success');
      render();
    } catch (_) {
      setStatus('Balance could not be updated.', 'error');
    }
  }

  function clearSelectedBalance() {
    if (isReadOnly()) {
      updateReadOnlyState();
      setStatus('Balance edits are paused during the active round.', 'error');
      return;
    }
    const code = normalizeCurrency(selectedCode);
    if (!code) return;
    try {
      if (bridge.setBalance(code, 0) === false) throw new Error('Balance clear was rejected.');
      draftDirty = false;
      setStatus('Balance cleared', 'success');
      render();
    } catch (_) {
      setStatus('Balance could not be cleared.', 'error');
    }
  }

  function clearAllBalances() {
    if (isReadOnly()) {
      updateReadOnlyState();
      setStatus('Balance edits are paused during the active round.', 'error');
      return;
    }
    const confirmClear = typeof window !== 'undefined' && typeof window.confirm === 'function'
      ? window.confirm('Clear all local demo balances?')
      : false;
    if (!confirmClear) return;
    try {
      if (bridge.clearBalances() === false) throw new Error('Balance clear was rejected.');
      draftDirty = false;
      setStatus('All balances cleared', 'success');
      render();
    } catch (_) {
      setStatus('Balances could not be cleared.', 'error');
    }
  }

  function destroy() {
    if (host && host.parentNode) host.parentNode.removeChild(host);
    if (ownsGlobalStyle && globalStyle && globalStyle.parentNode) {
      globalStyle.parentNode.removeChild(globalStyle);
    }
    host = null;
    root = null;
    modal = null;
    trigger = null;
    triggerSummary = null;
    currencySelect = null;
    currencyInput = null;
    usdInput = null;
    pickerButton = null;
    pickerLabel = null;
    pickerPanel = null;
    searchInput = null;
    optionsList = null;
    siteDisplayCode = null;
    siteDisplayValue = null;
    sessionNote = null;
    statusText = null;
    applyButton = null;
    clearButton = null;
    clearAllButton = null;
    globalStyle = null;
    ownsGlobalStyle = false;
    isOpen = false;
    pickerOpen = false;
    draftDirty = false;
    selectedCode = '';
    currencySignature = '';
    return true;
  }

  mount();
  return api;
}
