function installATHRV26WalletEditor(bridge) {
  'use strict';

  const SUPPORTED_CURRENCIES = [
    'BTC', 'ETH', 'LTC', 'USDT', 'USDC', 'DOGE',
    'BCH', 'XRP', 'TRX', 'SOL', 'BUSD'
  ];
  const ROOT_ID = 'athr-v26-wallet-editor-root';
  const STYLE_ID = 'athr-v26-wallet-editor-style';
  const SHOW_ON_LOAD_KEY = 'athr_v26_wallet_editor_show_on_load';
  const HIDE_FAB_KEY = 'athr_v26_wallet_editor_hide_fab';
  const COIN_MARKS = {
    BTC: '₿', ETH: 'Ξ', LTC: 'Ł', USDT: '₮', USDC: '$',
    DOGE: 'Ð', BCH: '◇', XRP: '✕', TRX: '◈', SOL: '◎', BUSD: '$'
  };

  const required = [
    'getBalances', 'setBalance', 'clearBalances', 'getCurrency',
    'setCurrency', 'getRate', 'getStats', 'resetStats'
  ];
  if (!bridge || required.some(function (name) {
    return typeof bridge[name] !== 'function';
  })) {
    throw new TypeError('installATHRV26WalletEditor requires the synchronous wallet bridge.');
  }
  if (typeof document === 'undefined') {
    throw new Error('The wallet editor requires a browser document.');
  }

  const existingRoot = document.getElementById(ROOT_ID);
  if (existingRoot && existingRoot.__athrV26WalletEditorAPI) {
    return existingRoot.__athrV26WalletEditorAPI;
  }
  if (existingRoot) existingRoot.remove();

  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function makeButton(label, className, action) {
    const button = element('button', className, label);
    button.type = 'button';
    if (action) button.dataset.action = action;
    return button;
  }

  function normalizeCurrency(code) {
    const normalized = String(code || '').toUpperCase();
    return SUPPORTED_CURRENCIES.indexOf(normalized) >= 0 ? normalized : '';
  }

  function availableCurrencies() {
    const supplied = Array.isArray(bridge.currencies) ? bridge.currencies : [];
    const allowed = new Set(supplied.map(function (code) {
      return String(code || '').toUpperCase();
    }));
    return SUPPORTED_CURRENCIES.filter(function (code) {
      return allowed.has(code);
    });
  }

  function readPref(key, fallback) {
    try {
      const value = window.localStorage.getItem(key);
      return value === null ? fallback : value;
    } catch (_) {
      return fallback;
    }
  }

  function writePref(key, value) {
    try {
      window.localStorage.setItem(key, value);
    } catch (_) {}
  }

  function readBalances() {
    const balances = bridge.getBalances();
    return balances && typeof balances === 'object' ? balances : {};
  }

  function readBalance(balances, code) {
    const value = Number(balances[String(code).toLowerCase()]);
    return Number.isFinite(value) ? Math.max(0, value) : 0;
  }

  function readRate(code) {
    if (!code) return null;
    const value = Number(bridge.getRate(code));
    return Number.isFinite(value) && value > 0 ? value : null;
  }

  function decimalPlaces(code) {
    if (code === 'USDT' || code === 'USDC' || code === 'BUSD') return 2;
    if (code === 'DOGE' || code === 'TRX' || code === 'XRP') return 4;
    return 8;
  }

  function inputAmount(value, code) {
    if (!Number.isFinite(value)) return '0';
    return Math.max(0, value).toFixed(decimalPlaces(code));
  }

  function displayAmount(value, code) {
    return new Intl.NumberFormat('en-US', {
      maximumFractionDigits: decimalPlaces(code)
    }).format(value);
  }

  function displayUSD(value) {
    const amount = Number.isFinite(value) ? value : 0;
    return '$' + amount.toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    });
  }

  function parseAmount(input) {
    if (!input || input.value.trim() === '') return null;
    const value = Number(input.value);
    return Number.isFinite(value) ? value : null;
  }

  const style = document.getElementById(STYLE_ID) || document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = [
    '#' + ROOT_ID + ', #' + ROOT_ID + ' * { box-sizing: border-box; font-family: system-ui, -apple-system, BlinkMacSystemFont, sans-serif; }',
    '#' + ROOT_ID + ' { color-scheme: dark; }',
    '#' + ROOT_ID + ' .av26-fab-wrap { position: fixed; right: max(18px, env(safe-area-inset-right)); bottom: max(18px, env(safe-area-inset-bottom)); z-index: 2147483000; }',
    '#' + ROOT_ID + ' .av26-fab { width: 52px; height: 52px; border: 1px solid rgba(255,255,255,.28); border-radius: 50%; color: #fff; font-size: 23px; cursor: pointer; background: linear-gradient(135deg,#8b5cf6,#6366f1 55%,#06b6d4); box-shadow: 0 10px 28px rgba(79,70,229,.48); transition: transform .18s ease, box-shadow .18s ease; }',
    '#' + ROOT_ID + ' .av26-fab:hover { transform: translateY(-2px) scale(1.06); box-shadow: 0 14px 34px rgba(79,70,229,.6); }',
    '#' + ROOT_ID + ' .av26-fab-hide { position: absolute; top: -5px; right: -5px; width: 20px; height: 20px; border: 1px solid #111827; border-radius: 50%; color: #fff; background: #e11d48; font-size: 12px; font-weight: 800; cursor: pointer; }',
    '#' + ROOT_ID + ' .av26-backdrop { position: fixed; inset: 0; z-index: 2147483001; display: none; align-items: center; justify-content: center; padding: 14px; background: rgba(3,7,18,.82); backdrop-filter: blur(14px); }',
    '#' + ROOT_ID + ' .av26-backdrop.is-open { display: flex; }',
    '#' + ROOT_ID + ' .av26-card { position: relative; width: min(100%, 520px); max-height: 94vh; overflow-y: auto; padding: 22px; border: 1px solid rgba(139,92,246,.38); border-radius: 22px; color: #f8fafc; background: linear-gradient(165deg,rgba(17,24,39,.99),rgba(7,11,22,.99)); box-shadow: 0 25px 70px rgba(0,0,0,.65), 0 0 34px rgba(124,58,237,.2); }',
    '#' + ROOT_ID + ' .av26-header { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 14px; }',
    '#' + ROOT_ID + ' .av26-title-wrap { display: flex; align-items: center; gap: 11px; min-width: 0; }',
    '#' + ROOT_ID + ' .av26-mark { display: grid; width: 38px; height: 38px; flex: 0 0 auto; place-items: center; border-radius: 12px; color: white; font-size: 20px; background: linear-gradient(135deg,#8b5cf6,#4f46e5); box-shadow: 0 5px 16px rgba(139,92,246,.3); }',
    '#' + ROOT_ID + ' .av26-title { margin: 0; font-size: 19px; font-weight: 850; letter-spacing: -.35px; }',
    '#' + ROOT_ID + ' .av26-subtitle { margin: 3px 0 0; color: #94a3b8; font-size: 11px; }',
    '#' + ROOT_ID + ' .av26-close { width: 34px; height: 34px; flex: 0 0 auto; border: 1px solid rgba(255,255,255,.1); border-radius: 50%; color: #cbd5e1; background: rgba(255,255,255,.06); cursor: pointer; font-size: 16px; }',
    '#' + ROOT_ID + ' .av26-demo-note { margin: 0 0 15px; padding: 10px 12px; border: 1px solid rgba(251,191,36,.28); border-radius: 11px; color: #fde68a; background: rgba(245,158,11,.09); font-size: 11px; line-height: 1.45; }',
    '#' + ROOT_ID + ' .av26-label { display: block; margin: 0 0 7px; color: #94a3b8; font-size: 10px; font-weight: 800; letter-spacing: .75px; text-transform: uppercase; }',
    '#' + ROOT_ID + ' .av26-chips { display: flex; gap: 6px; overflow-x: auto; padding: 1px 1px 7px; scrollbar-width: thin; }',
    '#' + ROOT_ID + ' .av26-chip, #' + ROOT_ID + ' .av26-boost { flex: 0 0 auto; border: 1px solid rgba(255,255,255,.1); color: #cbd5e1; background: rgba(255,255,255,.05); font-size: 11px; font-weight: 750; cursor: pointer; transition: .15s ease; }',
    '#' + ROOT_ID + ' .av26-chip { padding: 6px 10px; border-radius: 999px; }',
    '#' + ROOT_ID + ' .av26-chip:hover, #' + ROOT_ID + ' .av26-chip.is-active { border-color: #8b5cf6; color: #fff; background: rgba(139,92,246,.24); }',
    '#' + ROOT_ID + ' .av26-select, #' + ROOT_ID + ' .av26-input { width: 100%; min-width: 0; border: 1px solid rgba(255,255,255,.13); border-radius: 11px; outline: none; color: #fff; background: rgba(15,23,42,.84); }',
    '#' + ROOT_ID + ' .av26-select { margin: 0 0 13px; padding: 10px 12px; font-size: 13px; font-weight: 650; }',
    '#' + ROOT_ID + ' .av26-select option { color: #fff; background: #0b1020; }',
    '#' + ROOT_ID + ' .av26-panel, #' + ROOT_ID + ' .av26-section { margin-bottom: 13px; padding: 13px; border: 1px solid rgba(255,255,255,.075); border-radius: 15px; background: rgba(255,255,255,.025); }',
    '#' + ROOT_ID + ' .av26-input-panel { background: rgba(255,255,255,.035); }',
    '#' + ROOT_ID + ' .av26-field-row { margin-bottom: 12px; }',
    '#' + ROOT_ID + ' .av26-label-line { display: flex; align-items: center; justify-content: space-between; gap: 8px; }',
    '#' + ROOT_ID + ' .av26-rate { color: #a78bfa; font-size: 10px; font-weight: 700; text-align: right; }',
    '#' + ROOT_ID + ' .av26-input-wrap { position: relative; }',
    '#' + ROOT_ID + ' .av26-prefix { position: absolute; top: 50%; left: 13px; transform: translateY(-50%); color: #94a3b8; font-size: 14px; font-weight: 800; }',
    '#' + ROOT_ID + ' .av26-input { padding: 11px 13px 11px 39px; font-size: 16px; font-weight: 800; }',
    '#' + ROOT_ID + ' .av26-input-usd { color: #6ee7b7; }',
    '#' + ROOT_ID + ' .av26-input:focus, #' + ROOT_ID + ' .av26-select:focus { border-color: #8b5cf6; box-shadow: 0 0 0 3px rgba(139,92,246,.2); }',
    '#' + ROOT_ID + ' .av26-input:disabled { color: #64748b; cursor: not-allowed; }',
    '#' + ROOT_ID + ' .av26-boost-row { display: flex; gap: 6px; margin: 0 0 12px; }',
    '#' + ROOT_ID + ' .av26-boost { flex: 1; padding: 7px 3px; border-radius: 8px; color: #c4b5fd; }',
    '#' + ROOT_ID + ' .av26-boost:hover:not(:disabled) { border-color: rgba(139,92,246,.6); background: rgba(139,92,246,.18); }',
    '#' + ROOT_ID + ' .av26-boost:disabled { opacity: .4; cursor: not-allowed; }',
    '#' + ROOT_ID + ' .av26-section-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 9px; }',
    '#' + ROOT_ID + ' .av26-section-title { color: #94a3b8; font-size: 10px; font-weight: 850; letter-spacing: .75px; text-transform: uppercase; }',
    '#' + ROOT_ID + ' .av26-wallet-list { display: grid; grid-template-columns: repeat(auto-fit,minmax(205px,1fr)); gap: 8px; }',
    '#' + ROOT_ID + ' .av26-wallet-card { min-width: 0; padding: 10px; border: 1px solid rgba(139,92,246,.22); border-radius: 11px; background: linear-gradient(135deg,rgba(139,92,246,.12),rgba(99,102,241,.05)); }',
    '#' + ROOT_ID + ' .av26-wallet-top { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 4px; }',
    '#' + ROOT_ID + ' .av26-wallet-name { color: #fff; font-size: 12px; font-weight: 800; }',
    '#' + ROOT_ID + ' .av26-wallet-amount { overflow-wrap: anywhere; color: #e0e7ff; font-size: 13px; font-weight: 750; }',
    '#' + ROOT_ID + ' .av26-wallet-usd { margin-top: 2px; color: #94a3b8; font-size: 10px; }',
    '#' + ROOT_ID + ' .av26-wallet-actions { display: flex; gap: 6px; margin-top: 8px; }',
    '#' + ROOT_ID + ' .av26-small-action { padding: 4px 8px; border: 1px solid rgba(255,255,255,.1); border-radius: 7px; color: #cbd5e1; background: rgba(255,255,255,.05); cursor: pointer; font-size: 10px; font-weight: 750; }',
    '#' + ROOT_ID + ' .av26-small-action[data-action=remove-wallet] { color: #fda4af; }',
    '#' + ROOT_ID + ' .av26-clear { border: 0; color: #fb7185; background: none; cursor: pointer; font-size: 10px; font-weight: 800; }',
    '#' + ROOT_ID + ' .av26-empty { grid-column: 1 / -1; padding: 9px 0; color: #64748b; font-size: 11px; text-align: center; }',
    '#' + ROOT_ID + ' .av26-stats { display: grid; grid-template-columns: repeat(4,minmax(0,1fr)); gap: 7px; }',
    '#' + ROOT_ID + ' .av26-stat { min-width: 0; padding: 8px; border-radius: 9px; background: rgba(0,0,0,.23); }',
    '#' + ROOT_ID + ' .av26-stat-label { margin-bottom: 3px; color: #64748b; font-size: 9px; font-weight: 750; }',
    '#' + ROOT_ID + ' .av26-stat-value { overflow-wrap: anywhere; color: #f8fafc; font-size: 12px; font-weight: 850; }',
    '#' + ROOT_ID + ' .av26-stat-profit { color: #34d399; }',
    '#' + ROOT_ID + ' .av26-primary { width: 100%; margin: 1px 0 10px; padding: 13px; border: 0; border-radius: 12px; color: #fff; background: linear-gradient(90deg,#7c3aed,#6366f1 55%,#0ea5e9); box-shadow: 0 8px 22px rgba(124,58,237,.28); cursor: pointer; font-size: 14px; font-weight: 900; letter-spacing: .45px; }',
    '#' + ROOT_ID + ' .av26-primary:disabled { opacity: .45; cursor: not-allowed; }',
    '#' + ROOT_ID + ' .av26-footer { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 9px; color: #94a3b8; font-size: 10px; }',
    '#' + ROOT_ID + ' .av26-check { display: inline-flex; align-items: center; gap: 6px; cursor: pointer; user-select: none; }',
    '#' + ROOT_ID + ' .av26-check input { accent-color: #8b5cf6; }',
    '#' + ROOT_ID + ' .av26-status { min-height: 16px; margin-top: 8px; color: #6ee7b7; font-size: 10px; font-weight: 750; }',
    '#' + ROOT_ID + ' .av26-status[data-error=true] { color: #fda4af; }',
    '@media (max-width: 560px) { #' + ROOT_ID + ' .av26-card { max-height: 92vh; padding: 17px; border-radius: 18px; } #' + ROOT_ID + ' .av26-stats { grid-template-columns: repeat(2,minmax(0,1fr)); } #' + ROOT_ID + ' .av26-wallet-list { grid-template-columns: 1fr; } }',
    '@media (prefers-reduced-motion: reduce) { #' + ROOT_ID + ' *, #' + ROOT_ID + ' *::before, #' + ROOT_ID + ' *::after { transition-duration: .01ms !important; animation-duration: .01ms !important; } }'
  ].join(String.fromCharCode(10));
  if (!style.parentNode) (document.head || document.documentElement).appendChild(style);

  const root = element('div');
  root.id = ROOT_ID;

  const fabWrap = element('div', 'av26-fab-wrap');
  const fab = makeButton('⚡', 'av26-fab', 'open');
  fab.setAttribute('aria-label', 'Open local demo wallet editor');
  fab.title = 'Open local demo wallet editor';
  const hideFab = makeButton('×', 'av26-fab-hide', 'hide-fab');
  hideFab.setAttribute('aria-label', 'Hide floating wallet button');
  hideFab.title = 'Hide button';
  fabWrap.append(fab, hideFab);

  const backdrop = element('div', 'av26-backdrop');
  backdrop.setAttribute('aria-hidden', 'true');
  const card = element('section', 'av26-card');
  card.setAttribute('role', 'dialog');
  card.setAttribute('aria-modal', 'true');
  card.setAttribute('aria-labelledby', 'athr-v26-wallet-editor-title');

  const header = element('header', 'av26-header');
  const titleWrap = element('div', 'av26-title-wrap');
  titleWrap.append(
    element('div', 'av26-mark', '⚡'),
    element('div')
  );
  const titleDetails = titleWrap.lastChild;
  const title = element('h2', 'av26-title', 'Demo wallet editor');
  title.id = 'athr-v26-wallet-editor-title';
  titleDetails.append(title, element('p', 'av26-subtitle', 'Local balances and session summary'));
  const closeButton = makeButton('×', 'av26-close', 'close');
  closeButton.setAttribute('aria-label', 'Close wallet editor');
  header.append(titleWrap, closeButton);

  const demoNote = element('p', 'av26-demo-note',
    'LOCAL / DEMO ONLY — these balances are not real account funds.');
  const currencyLabel = element('label', 'av26-label', 'Select currency');
  const chips = element('div', 'av26-chips');
  chips.setAttribute('aria-label', 'Supported currencies');
  const currencySelect = element('select', 'av26-select');
  currencySelect.setAttribute('aria-label', 'Currency');

  const amountPanel = element('section', 'av26-panel av26-input-panel');
  const nativeRow = element('div', 'av26-field-row');
  const nativeLabelLine = element('div', 'av26-label-line');
  const nativeLabel = element('label', 'av26-label', '');
  const rateText = element('span', 'av26-rate');
  const nativeWrap = element('div', 'av26-input-wrap');
  const nativePrefix = element('span', 'av26-prefix', '');
  const nativeInput = element('input', 'av26-input');
  nativeInput.id = 'athr-v26-wallet-editor-native';
  nativeLabel.htmlFor = nativeInput.id;
  nativeInput.type = 'number';
  nativeInput.min = '0';
  nativeInput.step = 'any';
  nativeInput.inputMode = 'decimal';
  nativeInput.autocomplete = 'off';
  nativeInput.setAttribute('aria-label', 'Balance in selected currency');
  nativeLabelLine.append(nativeLabel, rateText);
  nativeWrap.append(nativePrefix, nativeInput);
  nativeRow.append(nativeLabelLine, nativeWrap);

  const boostRow = element('div', 'av26-boost-row');
  [10, 50, 250, 1000].forEach(function (amount) {
    const label = amount >= 1000 ? '$' + (amount / 1000) + 'K' : '$' + amount;
    const button = makeButton(label, 'av26-boost', 'boost');
    button.dataset.usd = String(amount);
    boostRow.appendChild(button);
  });

  const usdRow = element('div', 'av26-field-row');
  const usdLabel = element('label', 'av26-label', 'USD equivalent');
  const usdWrap = element('div', 'av26-input-wrap');
  const usdPrefix = element('span', 'av26-prefix', '$');
  const usdInput = element('input', 'av26-input av26-input-usd');
  usdInput.id = 'athr-v26-wallet-editor-usd';
  usdLabel.htmlFor = usdInput.id;
  usdInput.type = 'number';
  usdInput.min = '0';
  usdInput.step = 'any';
  usdInput.inputMode = 'decimal';
  usdInput.autocomplete = 'off';
  usdInput.setAttribute('aria-label', 'USD equivalent');
  usdWrap.append(usdPrefix, usdInput);
  usdRow.append(usdLabel, usdWrap);
  amountPanel.append(nativeRow, boostRow, usdRow);

  const walletSection = element('section', 'av26-section');
  const walletHead = element('div', 'av26-section-head');
  walletHead.appendChild(element('span', 'av26-section-title', 'Funded wallets'));
  const clearButton = makeButton('Clear all', 'av26-clear', 'clear-all');
  walletHead.appendChild(clearButton);
  const walletList = element('div', 'av26-wallet-list');
  walletSection.append(walletHead, walletList);

  const statsSection = element('section', 'av26-section');
  const statsHead = element('div', 'av26-section-head');
  statsHead.appendChild(element('span', 'av26-section-title', 'Local session stats'));
  const resetStatsButton = makeButton('Reset', 'av26-clear', 'reset-stats');
  statsHead.appendChild(resetStatsButton);
  const statsGrid = element('div', 'av26-stats');
  const statProfit = element('div', 'av26-stat-value av26-stat-profit', '$0.00');
  const statWagered = element('div', 'av26-stat-value', '$0.00');
  const statWins = element('div', 'av26-stat-value', '0');
  const statLosses = element('div', 'av26-stat-value', '0');
  const statWinRate = element('div', 'av26-stat-value', '0%');
  [
    ['NET PROFIT', statProfit],
    ['TOTAL WAGERED', statWagered],
    ['WINS', statWins],
    ['LOSSES', statLosses],
    ['WIN RATE', statWinRate]
  ].forEach(function (item) {
    const cell = element('div', 'av26-stat');
    cell.append(element('div', 'av26-stat-label', item[0]), item[1]);
    statsGrid.appendChild(cell);
  });
  statsSection.append(statsHead, statsGrid);

  const applyButton = makeButton('APPLY DEMO BALANCE', 'av26-primary', 'apply');
  const footer = element('footer', 'av26-footer');
  const showOnLoadLabel = element('label', 'av26-check');
  const showOnLoad = element('input');
  showOnLoad.type = 'checkbox';
  showOnLoadLabel.append(showOnLoad, element('span', '', 'Open on reload'));
  const showFabLabel = element('label', 'av26-check');
  const showFab = element('input');
  showFab.type = 'checkbox';
  showFabLabel.append(showFab, element('span', '', 'Show floating button'));
  footer.append(showOnLoadLabel, showFabLabel);
  const status = element('div', 'av26-status');
  status.setAttribute('role', 'status');
  status.setAttribute('aria-live', 'polite');

  card.append(
    header, demoNote, currencyLabel, chips, currencySelect, amountPanel,
    walletSection, statsSection, applyButton, footer, status
  );
  backdrop.appendChild(card);
  root.append(fabWrap, backdrop);
  (document.body || document.documentElement).appendChild(root);

  let selectedCurrency = '';
  let selectionDirty = false;
  let draftDirty = false;
  let available = [];
  let modalOpen = false;

  function setStatus(message, isError) {
    status.textContent = message || '';
    if (isError) status.dataset.error = 'true';
    else delete status.dataset.error;
  }

  function safeConfirm(message) {
    return typeof window !== 'undefined' && typeof window.confirm === 'function'
      ? window.confirm(message)
      : true;
  }

  function activeBridgeCurrency(codes) {
    const active = normalizeCurrency(bridge.getCurrency());
    return codes.indexOf(active) >= 0 ? active : '';
  }

  function balanceFor(code) {
    return readBalance(readBalances(), code);
  }

  function rateFor(code) {
    try {
      return readRate(code);
    } catch (_) {
      return null;
    }
  }

  function updateRateLabel() {
    const code = selectedCurrency;
    const rate = rateFor(code);
    nativeLabel.textContent = code ? 'BALANCE IN ' + code : 'BALANCE';
    nativePrefix.textContent = code ? (COIN_MARKS[code] || code) : '';
    rateText.textContent = rate === null
      ? 'USD rate unavailable'
      : '1 ' + code + ' ≈ ' + displayUSD(rate);
    usdInput.disabled = rate === null || !code;
    applyButton.disabled = !code;
    boostRow.querySelectorAll('button').forEach(function (button) {
      button.disabled = rate === null || !code;
    });
  }

  function updateSelectedVisuals() {
    currencySelect.value = selectedCurrency;
    chips.querySelectorAll('[data-currency]').forEach(function (chip) {
      if (chip.dataset.currency === selectedCurrency) chip.classList.add('is-active');
      else chip.classList.remove('is-active');
    });
    updateRateLabel();
  }

  function renderCurrencyControls() {
    while (currencySelect.firstChild) currencySelect.removeChild(currencySelect.firstChild);
    while (chips.firstChild) chips.removeChild(chips.firstChild);

    if (!available.length) {
      const option = element('option', '', 'No supported currencies');
      option.value = '';
      currencySelect.appendChild(option);
      currencySelect.disabled = true;
      nativeInput.disabled = true;
      usdInput.disabled = true;
      applyButton.disabled = true;
      return;
    }

    currencySelect.disabled = false;
    nativeInput.disabled = false;
    available.forEach(function (code) {
      const option = element('option', '', code);
      option.value = code;
      currencySelect.appendChild(option);

      const chip = makeButton((COIN_MARKS[code] || code) + ' ' + code, 'av26-chip', 'select-currency');
      chip.dataset.currency = code;
      chips.appendChild(chip);
    });
    updateSelectedVisuals();
  }

  function loadDraftFromBridge() {
    if (!selectedCurrency) {
      nativeInput.value = '0';
      usdInput.value = '';
      updateRateLabel();
      draftDirty = false;
      return;
    }
    const amount = balanceFor(selectedCurrency);
    nativeInput.value = inputAmount(amount, selectedCurrency);
    const rate = rateFor(selectedCurrency);
    usdInput.value = rate === null ? '' : (amount * rate).toFixed(2);
    draftDirty = false;
    updateRateLabel();
  }

  function updateFromNative() {
    const amount = parseAmount(nativeInput);
    const rate = rateFor(selectedCurrency);
    usdInput.value = amount === null || rate === null ? '' : (amount * rate).toFixed(2);
    setStatus('Unsaved local demo changes.', false);
  }

  function updateFromUSD() {
    const amount = parseAmount(usdInput);
    const rate = rateFor(selectedCurrency);
    if (amount === null || rate === null) {
      nativeInput.value = '';
    } else {
      nativeInput.value = inputAmount(amount / rate, selectedCurrency);
    }
    setStatus('Unsaved local demo changes.', false);
  }

  function refreshWalletList() {
    const balances = readBalances();
    const funded = available.filter(function (code) {
      const amount = readBalance(balances, code);
      return amount > 0;
    });
    while (walletList.firstChild) walletList.removeChild(walletList.firstChild);

    if (!funded.length) {
      walletList.appendChild(element('div', 'av26-empty', 'No funded demo wallets yet.'));
      return;
    }

    funded.forEach(function (code) {
      const amount = readBalance(balances, code);
      const rate = rateFor(code);
      const wallet = element('article', 'av26-wallet-card');
      const top = element('div', 'av26-wallet-top');
      top.append(
        element('span', 'av26-wallet-name', (COIN_MARKS[code] || code) + ' ' + code),
        element('span', 'av26-wallet-amount', displayAmount(amount, code) + ' ' + code)
      );
      const usd = element('div', 'av26-wallet-usd',
        rate === null ? 'USD equivalent unavailable' : displayUSD(amount * rate));
      const actions = element('div', 'av26-wallet-actions');
      const edit = makeButton('Edit', 'av26-small-action', 'edit-wallet');
      edit.dataset.currency = code;
      const remove = makeButton('Remove', 'av26-small-action', 'remove-wallet');
      remove.dataset.currency = code;
      actions.append(edit, remove);
      wallet.append(top, usd, actions);
      walletList.appendChild(wallet);
    });
  }

  function renderStats() {
    let stats = {};
    try {
      stats = bridge.getStats() || {};
    } catch (_) {}
    const profit = Number(stats.profit) || 0;
    const wagered = Number(stats.wagered) || 0;
    const wins = Number(stats.wins) || 0;
    const losses = Number(stats.losses) || 0;
    const total = wins + losses;
    statProfit.textContent = (profit >= 0 ? '+' : '−') + displayUSD(Math.abs(profit));
    statProfit.style.color = profit >= 0 ? '#34d399' : '#fb7185';
    statWagered.textContent = displayUSD(wagered);
    statWins.textContent = String(wins);
    statLosses.textContent = String(losses);
    statWinRate.textContent = total > 0 ? Math.round((wins / total) * 100) + '%' : '0%';
  }

  function focusedAmountInput() {
    return document.activeElement === nativeInput || document.activeElement === usdInput;
  }

  function refresh() {
    const nextAvailable = availableCurrencies();
    const preserveDraft = draftDirty || focusedAmountInput();
    const selectedStillAvailable = nextAvailable.indexOf(selectedCurrency) >= 0;

    if (!selectedStillAvailable) {
      selectedCurrency = activeBridgeCurrency(nextAvailable) || nextAvailable[0] || '';
      selectionDirty = false;
      draftDirty = false;
    } else if (!selectionDirty && !preserveDraft) {
      selectedCurrency = activeBridgeCurrency(nextAvailable) || selectedCurrency || nextAvailable[0] || '';
    }
    available = nextAvailable;
    renderCurrencyControls();

    if (available.indexOf(selectedCurrency) < 0) {
      selectedCurrency = available[0] || '';
      selectionDirty = false;
      draftDirty = false;
      updateSelectedVisuals();
    }
    if (draftDirty || focusedAmountInput()) updateRateLabel();
    else loadDraftFromBridge();

    refreshWalletList();
    renderStats();
    if (!available.length) setStatus('The bridge has no supported currencies.', true);
  }

  function switchCurrency(code) {
    const normalized = normalizeCurrency(code);
    if (available.indexOf(normalized) < 0 || normalized === selectedCurrency) return;
    if (draftDirty && !safeConfirm('Discard unsaved local demo balance changes?')) {
      updateSelectedVisuals();
      return;
    }
    selectedCurrency = normalized;
    selectionDirty = true;
    draftDirty = false;
    setStatus('', false);
    updateSelectedVisuals();
    loadDraftFromBridge();
  }

  function close() {
    modalOpen = false;
    backdrop.classList.remove('is-open');
    backdrop.setAttribute('aria-hidden', 'true');
  }

  function open() {
    refresh();
    modalOpen = true;
    backdrop.classList.add('is-open');
    backdrop.setAttribute('aria-hidden', 'false');
    closeButton.focus();
  }

  function applyBalance() {
    if (!selectedCurrency) return;
    const value = parseAmount(nativeInput);
    if (value === null || value < 0) {
      setStatus('Enter a valid non-negative balance.', true);
      nativeInput.focus();
      return;
    }
    try {
      bridge.setBalance(selectedCurrency, value);
      bridge.setCurrency(selectedCurrency);
      selectionDirty = false;
      draftDirty = false;
      refresh();
      setStatus('Local demo balance applied.', false);
    } catch (_) {
      setStatus('Could not update the local demo balance.', true);
    }
  }

  function removeWallet(code) {
    const message = code === selectedCurrency && draftDirty
      ? 'Remove the ' + code + ' demo wallet and discard its unsaved edit?'
      : 'Remove the ' + code + ' demo wallet?';
    if (!safeConfirm(message)) return;
    try {
      if (code === selectedCurrency) draftDirty = false;
      bridge.setBalance(code, 0);
      refresh();
      setStatus(code + ' demo wallet removed.', false);
    } catch (_) {
      setStatus('Could not remove that demo wallet.', true);
    }
  }

  function clearAllBalances() {
    if (!safeConfirm('Clear all local demo wallet balances?')) return;
    try {
      bridge.clearBalances();
      draftDirty = false;
      refresh();
      setStatus('Local demo wallets cleared.', false);
    } catch (_) {
      setStatus('Could not clear local demo wallets.', true);
    }
  }

  function resetStats() {
    if (!safeConfirm('Reset local session stats?')) return;
    try {
      bridge.resetStats();
      renderStats();
      setStatus('Local session stats reset.', false);
    } catch (_) {
      setStatus('Could not reset local session stats.', true);
    }
  }

  function boost(amountUSD) {
    const rate = rateFor(selectedCurrency);
    if (!selectedCurrency || rate === null) return;
    const amount = parseAmount(nativeInput);
    const base = amount === null ? 0 : Math.max(0, amount);
    nativeInput.value = inputAmount(base + amountUSD / rate, selectedCurrency);
    draftDirty = true;
    updateFromNative();
  }

  function setFabVisible(visible) {
    fabWrap.style.display = visible ? 'block' : 'none';
    showFab.checked = visible;
    writePref(HIDE_FAB_KEY, visible ? 'false' : 'true');
  }

  function handleAction(event) {
    const button = event.target.closest('[data-action]');
    if (!button || !root.contains(button)) return;
    const action = button.dataset.action;

    if (action === 'open') open();
    else if (action === 'close') close();
    else if (action === 'hide-fab') setFabVisible(false);
    else if (action === 'select-currency') switchCurrency(button.dataset.currency);
    else if (action === 'edit-wallet') switchCurrency(button.dataset.currency);
    else if (action === 'remove-wallet') removeWallet(button.dataset.currency);
    else if (action === 'clear-all') clearAllBalances();
    else if (action === 'reset-stats') resetStats();
    else if (action === 'apply') applyBalance();
    else if (action === 'boost') boost(Number(button.dataset.usd));
  }

  root.addEventListener('click', handleAction);
  currencySelect.addEventListener('change', function () {
    switchCurrency(currencySelect.value);
  });
  nativeInput.addEventListener('input', function () {
    draftDirty = true;
    updateFromNative();
  });
  usdInput.addEventListener('input', function () {
    draftDirty = true;
    updateFromUSD();
  });
  showOnLoad.addEventListener('change', function () {
    writePref(SHOW_ON_LOAD_KEY, showOnLoad.checked ? 'true' : 'false');
  });
  showFab.addEventListener('change', function () {
    setFabVisible(showFab.checked);
  });
  backdrop.addEventListener('click', function (event) {
    if (event.target === backdrop) close();
  });
  document.addEventListener('keydown', function (event) {
    if (modalOpen && event.key === 'Escape') close();
  });

  showOnLoad.checked = readPref(SHOW_ON_LOAD_KEY, 'false') === 'true';
  setFabVisible(readPref(HIDE_FAB_KEY, 'false') !== 'true');
  selectedCurrency = activeBridgeCurrency(availableCurrencies()) || availableCurrencies()[0] || '';
  refresh();

  const api = { open: open, refresh: refresh };
  root.__athrV26WalletEditorAPI = api;
  if (showOnLoad.checked) open();
  return api;
}
