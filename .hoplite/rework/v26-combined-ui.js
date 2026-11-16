function installATHRV26WalletEditor(bridge) {
  'use strict';

  const SUPPORTED_CURRENCIES = [
    'BTC', 'ETH', 'LTC', 'USDT', 'USDC', 'DOGE',
    'BCH', 'XRP', 'TRX', 'SOL', 'BUSD'
  ];
  const MODAL_ID = 'sudo-balance-modal';
  const FAB_ID = 'sudo-fab';
  const STYLE_ID = 'sudo-global-styles';
  const API_KEY = '__athrV26WalletEditorAPI';
  const SHOW_ON_LOAD_KEY = 'athr_show_on_load';
  const HIDE_FAB_KEY = 'athr_hide_fab';
  const PREF_FIAT_KEY = 'athr_pref_fiat';
  const QUICK_CHIPS = [
    { code: 'INR', label: '🇮🇳 INR' },
    { code: 'USDT', label: '₮ USDT' },
    { code: 'BTC', label: '₿ BTC' },
    { code: 'ETH', label: 'Ξ ETH' },
    { code: 'SOL', label: '◎ SOL' },
    { code: 'LINK', label: '⬡ LINK' },
    { code: 'BRL', label: '🇧🇷 BRL' }
  ];
  const FIAT_SYMBOLS = {
    USD: '$', EUR: '€', JPY: '¥', INR: '₹', CAD: 'CA$', CNY: 'CN¥', IDR: 'Rp', KRW: '₩',
    PHP: '₱', RUB: '₽', MXN: 'Mex$', PLN: 'zł', TRY: '₺', VND: '₫', ARS: 'ARS$', PEN: 'S/.',
    CLP: 'CLP$', NGN: '₦', AED: 'د.إ', BHD: 'د.ب', CRC: '₡', KWD: 'د.ك', MAD: 'MAD ', MYR: 'RM',
    QAR: 'ر.ق', SAR: 'ر.س', SGD: 'S$', TND: 'د.ت', TWD: 'NT$', GHS: 'GH₵', KES: 'KSh', BOB: 'Bs.',
    XOF: 'CFA ', PKR: 'Rs', NZD: 'NZ$', ISK: 'ISK ', BAM: 'KM ', TZS: 'TSh', EGP: 'E£', LKR: 'Rs ',
    VES: 'Bs.S', UGX: 'USh', AZN: '₼', KZT: '₸', UAH: '₴', GEL: '₾', MNT: '₮', GTQ: 'Q',
    KGS: 'с', ZAR: 'R', TMT: 'TMT ', ZMW: 'ZK', TTD: 'TT$', JMD: 'J$', NIO: 'C$', HNL: 'L',
    MZN: 'MT', XAF: 'FCFA ', GNF: 'FG', BWP: 'P', KMF: 'CF', THB: '฿', CHF: 'CHF', LSL: 'L',
    ERN: 'Nfk', BIF: 'FBu', MWK: 'MK', PGK: 'K', BRL: 'R$', AUD: 'A$', GBP: '£', DKK: 'kr',
    NOK: 'kr', SEK: 'kr', HKD: 'HK$'
  };
  const LOCAL_FIATS = Object.keys(FIAT_SYMBOLS);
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

  const embedded = typeof bridge.mount === 'function';
  let uiRoot = document;
  let host = null;

  const existingFab = uiRoot.getElementById(FAB_ID);
  if (existingFab && existingFab[API_KEY]) return existingFab[API_KEY];
  const existingModal = uiRoot.getElementById(MODAL_ID);
  if (existingModal && existingModal[API_KEY]) return existingModal[API_KEY];

  let modal = null;
  let fab = null;
  let currencySelect = null;
  let currencyInput = null;
  let usdInput = null;
  let amountLabel = null;
  let currencySym = null;
  let ratePreview = null;
  let walletsBox = null;
  let savedMsg = null;
  let prefFiatSelect = null;
  let quickChips = null;
  let boostRow = null;
  let draftDirty = false;
  let lastWalletMarkup = null;
  let lastStatsSignature = null;
  let lastCurrencyOptionsSignature = null;
  let lastQuickChipSignature = null;
  let saveMessageTimer = null;
  let api = null;

  function readPref(key) {
    try {
      return typeof window !== 'undefined' && window.localStorage
        ? window.localStorage.getItem(key)
        : null;
    } catch (_) {
      return null;
    }
  }

  function writePref(key, value) {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(key, value);
      }
    } catch (_) {}
  }

  function removePref(key) {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.removeItem(key);
      }
    } catch (_) {}
  }

  function getShowOnLoad() {
    const saved = readPref(SHOW_ON_LOAD_KEY);
    return saved === null ? true : saved === 'true';
  }

  function setShowOnLoad(value) {
    writePref(SHOW_ON_LOAD_KEY, value ? 'true' : 'false');
  }

  function isFabHidden() {
    return readPref(HIDE_FAB_KEY) === 'true';
  }

  function setFabHidden(hidden) {
    writePref(HIDE_FAB_KEY, hidden ? 'true' : 'false');
    const button = uiRoot.getElementById(FAB_ID);
    if (button) button.style.display = hidden ? 'none' : 'flex';
  }

  function normalizeCurrency(code) {
    const normalized = String(code || '').trim().toUpperCase();
    return /^[A-Z0-9]{2,12}$/.test(normalized) ? normalized : '';
  }

  function availableCurrencies() {
    const supplied = Array.isArray(bridge.currencies) ? bridge.currencies : [];
    const currencies = [];
    SUPPORTED_CURRENCIES.concat(supplied).forEach(function (value) {
      const code = normalizeCurrency(value);
      if (code && currencies.indexOf(code) === -1) currencies.push(code);
    });
    return currencies;
  }

  function currentCurrency(currencies) {
    const supported = currencies || availableCurrencies();
    let code = '';
    try {
      code = normalizeCurrency(bridge.getCurrency());
    } catch (_) {}
    if (code && supported.indexOf(code) !== -1) return code;
    if (supported.indexOf('USDT') !== -1) return 'USDT';
    return supported[0] || 'USDT';
  }

  function readBalances() {
    try {
      const balances = bridge.getBalances();
      return balances && typeof balances === 'object' && !Array.isArray(balances)
        ? balances
        : {};
    } catch (_) {
      return {};
    }
  }

  function readBalance(code, balances) {
    const source = balances || readBalances();
    const normalized = normalizeCurrency(code);
    const raw = source[normalized.toLowerCase()] !== undefined
      ? source[normalized.toLowerCase()]
      : source[normalized];
    const value = Number(raw);
    return Number.isFinite(value) ? Math.max(0, value) : 0;
  }

  function getRate(code) {
    try {
      const rate = Number(bridge.getRate(code));
      return Number.isFinite(rate) && rate > 0 ? rate : 1;
    } catch (_) {
      return 1;
    }
  }

  function numericInput(value) {
    const amount = Number(value);
    return Number.isFinite(amount) ? Math.max(0, amount) : 0;
  }

  function storedAmount(value) {
    const amount = numericInput(value);
    return Number(amount.toFixed(8));
  }

  function formatInputAmount(value) {
    const amount = numericInput(value);
    return amount.toFixed(8).replace(/\.?0+$/, '') || '0';
  }

  function formatFiat(amount, fiatCode) {
    const fiat = normalizeCurrency(fiatCode) || 'USD';
    const symbol = FIAT_SYMBOLS[fiat] || (fiat + ' ');
    const value = Number.isFinite(amount) ? amount : 0;
    return symbol + value.toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    });
  }

  function formatCrypto(amount, coin) {
    const code = normalizeCurrency(coin);
    const value = Number.isFinite(amount) ? amount : 0;
    if (['USDT', 'USDC', 'BUSD', 'DAI'].indexOf(code) !== -1) {
      return value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    }
    if (['DOGE', 'TRX', 'XRP', 'POL', 'SAND'].indexOf(code) !== -1) {
      return value.toLocaleString('en-US', { minimumFractionDigits: 4, maximumFractionDigits: 4 });
    }
    return value.toLocaleString('en-US', { minimumFractionDigits: 8, maximumFractionDigits: 8 });
  }

  function getCoinBadge(coin) {
    const code = (coin || '').toUpperCase();
    const flags = {
      USD: '🇺🇸', EUR: '🇪🇺', JPY: '🇯🇵', INR: '🇮🇳', CAD: '🇨🇦', CNY: '🇨🇳', IDR: '🇮🇩', KRW: '🇰🇷',
      PHP: '🇵🇭', RUB: '🇷🇺', MXN: '🇲🇽', PLN: '🇵🇱', TRY: '🇹🇷', VND: '🇻🇳', ARS: '🇦🇷', PEN: '🇵🇪',
      CLP: '🇨🇱', NGN: '🇳🇬', AED: '🇦🇪', BHD: '🇧🇭', CRC: '🇨🇷', KWD: '🇰🇼', MAD: '🇲🇦', MYR: '🇲🇾',
      QAR: '🇶🇦', SAR: '🇸🇦', SGD: '🇸🇬', TND: '🇹🇳', TWD: '🇹🇼', GHS: '🇬🇭', KES: '🇰🇪', BOB: '🇧🇴',
      XOF: '🇸🇳', PKR: '🇵🇰', NZD: '🇳🇿', ISK: '🇮🇸', BAM: '🇧🇦', TZS: '🇹🇿', EGP: '🇪🇬', LKR: '🇱🇰',
      VES: '🇻🇪', UGX: '🇺🇬', AZN: '🇦🇿', KZT: '🇰🇿', UAH: '🇺🇦', GEL: '🇬🇪', MNT: '🇲🇳', GTQ: '🇬🇹',
      KGS: '🇰🇬', ZAR: '🇿🇦', TMT: '🇹🇲', ZMW: '🇿🇲', TTD: '🇹🇹', JMD: '🇯🇲', NIO: '🇳🇮', HNL: '🇭🇳',
      MZN: '🇲🇿', XAF: '🇨🇲', GNF: '🇬🇳', BWP: '🇧🇼', KMF: '🇰🇲', THB: '🇹🇭', CHF: '🇨🇭', BRL: '🇧🇷',
      AUD: '🇦🇺', GBP: '🇬🇧', DKK: '🇩🇰', NOK: '🇳🇴', SEK: '🇸🇪', HKD: '🇭🇰'
    };
    if (flags[code]) return flags[code];
    if (code === 'BTC') return '₿';
    if (code === 'ETH') return 'Ξ';
    if (code === 'LTC') return 'Ł';
    if (code === 'SOL') return '◎';
    if (code === 'DOGE') return 'Ð';
    if (code === 'XRP') return '✕';
    if (code === 'LINK') return '⬡';
    if (code === 'USDT' || code === 'USDC') return '₮';
    return code;
  }

  function renderFundedWalletsHTML(balances) {
    const source = balances || readBalances();
    const currencies = availableCurrencies();
    const funded = currencies.filter(function (code) {
      return readBalance(code, source) > 0;
    });
    if (!funded.length) {
      return '<div style="color:#64748b; font-size:11.5px; text-align:center; padding:10px 0; width:100%; font-weight:500;">No funded balances configured yet. Set one above!</div>';
    }
    return funded.map(function (code) {
      const value = readBalance(code, source);
      const isFiat = Object.prototype.hasOwnProperty.call(FIAT_SYMBOLS, code);
      const display = isFiat ? formatFiat(value, code) : formatCrypto(value, code) + ' ' + code;
      return '<div style="display:inline-flex; align-items:center; background:linear-gradient(135deg, rgba(139,92,246,0.18), rgba(99,102,241,0.08)); border:1px solid rgba(139,92,246,0.35); border-radius:10px; padding:5px 10px; margin:3px; font-size:11.5px; color:#e0e7ff; box-shadow:0 2px 8px rgba(0,0,0,0.2);">' +
        '<span style="font-size:13px; margin-right:5px;">' + getCoinBadge(code) + '</span>' +
        '<span style="font-weight:700; color:#fff; margin-right:5px;">' + code + ':</span>' +
        '<span style="color:#c7d2fe; font-weight:600;">' + display + '</span>' +
      '<span data-del-wallet="' + code + '" title="Remove wallet" style="margin-left:8px; cursor:pointer; color:#f43f5e; font-weight:900; font-size:12px; transition:transform 0.15s ease;" onmouseover="this.style.transform=\'scale(1.2)\'" onmouseout="this.style.transform=\'scale(1)\'">✕</span>' +
        '</div>';
    }).join('');
  }

  function ensureStyles() {
    if (uiRoot.getElementById(STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = [
      '@keyframes athrModalIn { 0% { opacity: 0; transform: scale(0.92) translateY(14px); filter: blur(8px); } 100% { opacity: 1; transform: scale(1) translateY(0); filter: blur(0px); } }',
      '@keyframes athrPulse { 0%, 100% { opacity: 1; transform: scale(1); } 50% { opacity: 0.5; transform: scale(1.15); } }',
      '#sudo-balance-modal * { box-sizing: border-box; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Inter", sans-serif; }',
      '#sudo-currency-select option, #sudo-currency-select optgroup, #sudo-pref-fiat-select option { background: #090d16; color: #fff; }',
      '.athr-input-field:focus { border-color: #8b5cf6 !important; box-shadow: 0 0 0 3px rgba(139, 92, 246, 0.25) !important; }',
      '.athr-chip-btn { background: rgba(255,255,255,0.06); border: 1px solid rgba(255,255,255,0.1); color: #cbd5e1; border-radius: 9999px; padding: 4px 10px; font-size: 11.5px; font-weight: 700; cursor: pointer; transition: all 0.2s ease; }',
      '.athr-chip-btn:hover, .athr-chip-btn.active { background: linear-gradient(135deg, rgba(139,92,246,0.35), rgba(99,102,241,0.25)); border-color: #8b5cf6; color: #fff; transform: translateY(-1px); box-shadow: 0 4px 12px rgba(139,92,246,0.3); }',
      '.athr-boost-btn { flex: 1; background: rgba(255,255,255,0.04); border: 1px solid rgba(255,255,255,0.08); border-radius: 8px; padding: 6px 4px; font-size: 11px; font-weight: 700; color: #94a3b8; cursor: pointer; text-align: center; transition: all 0.15s ease; }',
      '.athr-boost-btn:hover { background: rgba(139,92,246,0.2); border-color: rgba(139,92,246,0.5); color: #c4b5fd; }',
    ].join('\n');
    if (embedded) {
      style.textContent = ':host { all: initial; display: block; }\n' + style.textContent;
      uiRoot.appendChild(style);
    } else if (document.head) document.head.appendChild(style);
    else if (document.documentElement) document.documentElement.appendChild(style);
  }

  function populateCurrencySelect() {
    const currencies = availableCurrencies();
    const signature = currencies.join('|');
    if (signature === lastCurrencyOptionsSignature) return;
    lastCurrencyOptionsSignature = signature;

    while (currencySelect.firstChild) currencySelect.removeChild(currencySelect.firstChild);
    const fiats = currencies.filter(function (code) {
      return Object.prototype.hasOwnProperty.call(FIAT_SYMBOLS, code);
    });
    const cryptos = currencies.filter(function (code) {
      return !Object.prototype.hasOwnProperty.call(FIAT_SYMBOLS, code);
    });

    function appendGroup(label, codes, isFiat) {
      if (!codes.length) return;
      const group = document.createElement('optgroup');
      group.label = label;
      codes.forEach(function (code) {
        const option = document.createElement('option');
        option.value = code;
        option.textContent = isFiat ? code + ' (' + FIAT_SYMBOLS[code] + ')' : code;
        group.appendChild(option);
      });
      currencySelect.appendChild(group);
    }

    appendGroup('Local Fiats (INR, BRL, EUR, USD, CAD, JPY...)', fiats, true);
    appendGroup('Cryptocurrencies', cryptos, false);
  }

  function populateQuickChips() {
    const available = availableCurrencies();
    const visible = QUICK_CHIPS.filter(function (chip) {
      return available.indexOf(chip.code) !== -1;
    });
    const signature = visible.map(function (chip) {
      return chip.code;
    }).join('|');
    if (signature === lastQuickChipSignature) return;
    lastQuickChipSignature = signature;
    while (quickChips.firstChild) quickChips.removeChild(quickChips.firstChild);
    visible.forEach(function (chip) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'athr-chip-btn';
      button.setAttribute('data-chip', chip.code);
      button.textContent = chip.label;
      quickChips.appendChild(button);
    });
  }

  function populatePrefFiatSelect() {
    const selected = readPref(PREF_FIAT_KEY) || 'AUTO';
    while (prefFiatSelect.firstChild) prefFiatSelect.removeChild(prefFiatSelect.firstChild);
    const auto = document.createElement('option');
    auto.value = 'AUTO';
    auto.textContent = 'Auto-Sync with Stake Settings';
    prefFiatSelect.appendChild(auto);
    LOCAL_FIATS.forEach(function (code) {
      const option = document.createElement('option');
      option.value = code;
      option.textContent = code + ' (' + FIAT_SYMBOLS[code] + ')';
      prefFiatSelect.appendChild(option);
    });
    prefFiatSelect.value = LOCAL_FIATS.indexOf(selected) !== -1 ? selected : 'AUTO';
  }

  function syncFromCurrency() {
    if (!currencySelect || !currencyInput || !usdInput) return;
    const code = normalizeCurrency(currencySelect.value) || currentCurrency();
    const amount = numericInput(currencyInput.value);
    const usd = amount * getRate(code);
    usdInput.value = usd.toFixed(2);
    updatePreview(code, amount, usd);
  }

  function syncFromUSD() {
    if (!currencySelect || !currencyInput || !usdInput) return;
    const code = normalizeCurrency(currencySelect.value) || currentCurrency();
    const usd = numericInput(usdInput.value);
    const rate = getRate(code);
    const amount = rate > 0 ? usd / rate : 0;
    currencyInput.value = formatInputAmount(amount);
    updatePreview(code, amount, usd);
  }

  function updatePreview(code, amount, usd) {
    if (!currencySelect || !amountLabel || !currencySym || !ratePreview) return;
    const currency = normalizeCurrency(code) || currentCurrency();
    const rate = getRate(currency);
    const symbol = FIAT_SYMBOLS[currency] || '';
    amountLabel.textContent = 'BALANCE IN ' + currency;
    currencySym.textContent = symbol;
    currencyInput.style.paddingLeft = symbol ? '42px' : '14px';

    if (Object.prototype.hasOwnProperty.call(FIAT_SYMBOLS, currency)) {
      const perUSD = rate > 0 ? 1 / rate : 0;
      ratePreview.textContent = '1 USD ≈ ' + symbol + perUSD.toFixed(2);
    } else {
      ratePreview.textContent = '1 ' + currency + ' ≈ $' + rate.toLocaleString('en-US', { maximumFractionDigits: 2 });
    }

    if (quickChips) {
      quickChips.querySelectorAll('.athr-chip-btn').forEach(function (button) {
        if (button.getAttribute('data-chip') === currency) button.classList.add('active');
        else button.classList.remove('active');
      });
    }
  }

  function refreshWalletsBox() {
    if (!walletsBox) return;
    const markup = renderFundedWalletsHTML();
    if (markup === lastWalletMarkup) return;
    lastWalletMarkup = markup;
    walletsBox.innerHTML = markup;
  }

  function readStats() {
    try {
      const value = bridge.getStats() || {};
      return {
        profit: Number.isFinite(Number(value.profit)) ? Number(value.profit) : 0,
        wagered: Number.isFinite(Number(value.wagered)) ? Number(value.wagered) : 0,
        wins: Number.isFinite(Number(value.wins)) ? Math.max(0, Math.trunc(Number(value.wins))) : 0,
        losses: Number.isFinite(Number(value.losses)) ? Math.max(0, Math.trunc(Number(value.losses))) : 0,
        profitHistory: Array.isArray(value.profitHistory)
          ? value.profitHistory.map(Number).filter(Number.isFinite)
          : []
      };
    } catch (_) {
      return { profit: 0, wagered: 0, wins: 0, losses: 0, profitHistory: [] };
    }
  }

  function drawGraph(svg, history) {
    if (!svg) return;
    while (svg.firstChild) svg.removeChild(svg.firstChild);
    const width = 260;
    const height = 60;
    const padding = 6;

    if (!history || history.length < 2) {
      const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
      line.setAttribute('x1', '0');
      line.setAttribute('y1', String(height / 2));
      line.setAttribute('x2', String(width));
      line.setAttribute('y2', String(height / 2));
      line.setAttribute('stroke', '#475569');
      line.setAttribute('stroke-width', '2');
      svg.appendChild(line);
      return;
    }

    const min = Math.min.apply(null, history);
    const max = Math.max.apply(null, history);
    const range = max - min || 1;
    const points = history.map(function (value, index) {
      const x = padding + (index / (history.length - 1)) * (width - padding * 2);
      const y = height - padding - ((value - min) / range) * (height - padding * 2);
      return { x: x, y: y };
    });
    const color = history[history.length - 1] >= 0 ? '#10b981' : '#f43f5e';

    const defs = document.createElementNS('http://www.w3.org/2000/svg', 'defs');
    const gradient = document.createElementNS('http://www.w3.org/2000/svg', 'linearGradient');
    gradient.setAttribute('id', 'athrGraphGrad');
    gradient.setAttribute('x1', '0%');
    gradient.setAttribute('y1', '0%');
    gradient.setAttribute('x2', '0%');
    gradient.setAttribute('y2', '100%');
    const start = document.createElementNS('http://www.w3.org/2000/svg', 'stop');
    start.setAttribute('offset', '0%');
    start.setAttribute('stop-color', color);
    start.setAttribute('stop-opacity', '0.35');
    const end = document.createElementNS('http://www.w3.org/2000/svg', 'stop');
    end.setAttribute('offset', '100%');
    end.setAttribute('stop-color', color);
    end.setAttribute('stop-opacity', '0.0');
    gradient.appendChild(start);
    gradient.appendChild(end);
    defs.appendChild(gradient);
    svg.appendChild(defs);

    const pointText = points.map(function (point) {
      return point.x.toFixed(1) + ',' + point.y.toFixed(1);
    }).join(' ');
    const area = document.createElementNS('http://www.w3.org/2000/svg', 'polygon');
    area.setAttribute('points', points[0].x.toFixed(1) + ',' + height + ' ' + pointText + ' ' +
      points[points.length - 1].x.toFixed(1) + ',' + height);
    area.setAttribute('fill', 'url(#athrGraphGrad)');
    svg.appendChild(area);

    const line = document.createElementNS('http://www.w3.org/2000/svg', 'polyline');
    line.setAttribute('fill', 'none');
    line.setAttribute('stroke', color);
    line.setAttribute('stroke-width', '2.5');
    line.setAttribute('stroke-linecap', 'round');
    line.setAttribute('stroke-linejoin', 'round');
    line.setAttribute('points', pointText);
    svg.appendChild(line);
  }

  function updateStatsDisplay() {
    if (!modal) return;
    const stats = readStats();
    const pref = readPref(PREF_FIAT_KEY);
    const fiat = pref && pref !== 'AUTO' && Object.prototype.hasOwnProperty.call(FIAT_SYMBOLS, pref)
      ? pref
      : 'USD';
    const rate = getRate(fiat);
    const fiatProfit = stats.profit / rate;
    const fiatWagered = stats.wagered / rate;
    const signature = JSON.stringify([
      stats.profit, stats.wagered, stats.wins, stats.losses, stats.profitHistory, fiat, rate
    ]);
    if (signature === lastStatsSignature) return;
    lastStatsSignature = signature;

    const profitEl = uiRoot.getElementById('sudo-stat-profit');
    const wageredEl = uiRoot.getElementById('sudo-stat-wagered');
    const winsEl = uiRoot.getElementById('sudo-stat-wins');
    const lossesEl = uiRoot.getElementById('sudo-stat-losses');
    const winrateEl = uiRoot.getElementById('sudo-stat-winrate');
    const graph = uiRoot.getElementById('sudo-stats-graph');

    if (profitEl && wageredEl && winsEl && lossesEl) {
      const symbol = FIAT_SYMBOLS[fiat] || '$';
      profitEl.textContent = (fiatProfit >= 0 ? '+' : '-') +
        symbol + Math.abs(fiatProfit).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
      profitEl.style.color = fiatProfit >= 0 ? '#10b981' : '#f43f5e';
      wageredEl.textContent = symbol + fiatWagered.toLocaleString('en-US', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
      });
      winsEl.textContent = String(stats.wins);
      lossesEl.textContent = String(stats.losses);
      if (winrateEl) {
        const total = stats.wins + stats.losses;
        winrateEl.textContent = total > 0 ? Math.round((stats.wins / total) * 100) + '%' : '0%';
      }
      drawGraph(graph, stats.profitHistory);
    }
  }

  function draftIsFocused() {
    const active = uiRoot.activeElement;
    return active === currencySelect || active === currencyInput || active === usdInput;
  }

  function refresh() {
    if (!modal || !currencySelect || !currencyInput || !usdInput) return;
    refreshWalletsBox();
    updateStatsDisplay();

    if (prefFiatSelect && uiRoot.activeElement !== prefFiatSelect) {
      const pref = readPref(PREF_FIAT_KEY) || 'AUTO';
      prefFiatSelect.value = LOCAL_FIATS.indexOf(pref) !== -1 ? pref : 'AUTO';
    }

    if (draftDirty || draftIsFocused()) return;

    populateCurrencySelect();
    populateQuickChips();
    const currencies = availableCurrencies();
    const code = currentCurrency(currencies);
    currencySelect.value = code;
    currencyInput.value = formatInputAmount(readBalance(code));
    syncFromCurrency();
  }

  function showSaved() {
    if (!savedMsg) return;
    savedMsg.style.opacity = '1';
    if (saveMessageTimer !== null && typeof window !== 'undefined' && window.clearTimeout) {
      window.clearTimeout(saveMessageTimer);
    }
    const hide = function () {
      if (savedMsg) savedMsg.style.opacity = '0';
      saveMessageTimer = null;
    };
    if (typeof window !== 'undefined' && window.setTimeout) {
      saveMessageTimer = window.setTimeout(hide, 1600);
    } else {
      saveMessageTimer = setTimeout(hide, 1600);
    }
  }

  function setCurrencyDraft(code) {
    const currency = normalizeCurrency(code);
    if (!currency || availableCurrencies().indexOf(currency) === -1) return;
    currencySelect.value = currency;
    const balance = readBalance(currency);
    currencyInput.value = formatInputAmount(balance > 0 ? balance : (
      Object.prototype.hasOwnProperty.call(FIAT_SYMBOLS, currency) ? 10000 : 1000
    ));
    draftDirty = true;
    syncFromCurrency();
  }

  function createModal() {
    if (embedded) {
      if (!host) {
        host = document.createElement('div');
        host.id = 'athr-v26-wallet-host';
        host.attachShadow({ mode: 'open' });
      }
      if (bridge.mount(host) === false) return;
      uiRoot = host.shadowRoot;
      uiRoot.replaceChildren();
    }
    ensureStyles();
    modal = document.createElement('div');
    modal.id = MODAL_ID;
    modal.style.cssText = [
      'position: fixed; top: 0; left: 0; width: 100%; height: 100%;',
      'background: rgba(3, 7, 18, 0.82); backdrop-filter: blur(14px);',
      'z-index: 999999; display: flex; align-items: center; justify-content: center;',
      'padding: 14px;'
    ].join(' ');
    const currencies = availableCurrencies();
    const activeCoin = currentCurrency(currencies);
    const fiatOpts = currencies.filter(function (code) {
      return Object.prototype.hasOwnProperty.call(FIAT_SYMBOLS, code);
    }).map(function (code) {
      return '<option value="' + code + '" ' + (code === activeCoin ? 'selected' : '') + '>' + code + ' (' + FIAT_SYMBOLS[code] + ')</option>';
    }).join('');
    const cryptoOpts = currencies.filter(function (code) {
      return !Object.prototype.hasOwnProperty.call(FIAT_SYMBOLS, code);
    }).map(function (code) {
      return '<option value="' + code + '" ' + (code === activeCoin ? 'selected' : '') + '>' + code + '</option>';
    }).join('');
    const currencyOptions = '<optgroup label="Local Fiats (INR, BRL, EUR, USD, CAD, JPY...)">' + fiatOpts + '</optgroup>' +
      '<optgroup label="Cryptocurrencies">' + cryptoOpts + '</optgroup>';
    const curBal = readBalance(activeCoin);
    const curUSD = curBal * getRate(activeCoin);
    const currentPrefFiat = readPref(PREF_FIAT_KEY) || 'AUTO';
        modal.innerHTML = `
            <div style="
                background: linear-gradient(170deg, rgba(17, 24, 39, 0.96) 0%, rgba(9, 13, 24, 0.98) 100%);
                border: 1px solid rgba(139, 92, 246, 0.35); border-radius: 24px;
                width: 100%; max-width: 450px; max-height: 94vh; overflow-y: auto; padding: 22px;
                box-shadow: 0 25px 60px -15px rgba(0, 0, 0, 0.9), 0 0 40px -10px rgba(124, 58, 237, 0.3);
                color: #fff; animation: athrModalIn 0.32s cubic-bezier(0.16, 1, 0.3, 1) forwards;
                position: relative;
            ">
                <div style="position:absolute; top:0; left:15%; right:15%; height:1px; background:linear-gradient(90deg, transparent, #a78bfa, transparent); opacity:0.8;"></div>

                <!-- Header -->
                <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom: 16px;">
                    <div style="display:flex; align-items:center; gap:10px;">
                        <div style="width:36px; height:36px; border-radius:12px; background:linear-gradient(135deg, #8b5cf6, #4f46e5); display:flex; align-items:center; justify-content:center; box-shadow:0 4px 14px rgba(139,92,246,0.4);">
                            <span style="font-size:20px;">⚡</span>
                        </div>
                        <div>
                            <div style="display:flex; align-items:center; gap:6px;">
                                <h2 style="margin:0; font-size: 19px; font-weight: 900; letter-spacing: -0.5px; background: linear-gradient(135deg, #c084fc 0%, #818cf8 50%, #38bdf8 100%); -webkit-background-clip: text; -webkit-text-fill-color: transparent;">ATHR PRO</h2>
                                <span style="display:inline-flex; align-items:center; gap:4px; background:rgba(16,185,129,0.15); border:1px solid rgba(16,185,129,0.3); border-radius:9999px; padding:2px 7px; font-size:9.5px; color:#34d399; font-weight:800;">
                                    <span style="width:5px; height:5px; border-radius:50%; background:#10b981; animation:athrPulse 1.8s infinite;"></span> LIVE
                                </span>
                            </div>
                            <p style="margin:0; font-size: 11px; color: #94a3b8; font-weight:500;">Native Stake & Slot Engine v27.0 · Local demo balances — not real funds</p>
                        </div>
                    </div>
                    <button id="sudo-close-btn" style="background:rgba(255,255,255,0.06); border:1px solid rgba(255,255,255,0.08); color:#94a3b8; width:32px; height:32px; border-radius:50%; font-size:14px; cursor:pointer; display:flex; align-items:center; justify-content:center; transition:all 0.2s;" onmouseover="this.style.background='rgba(255,255,255,0.12)'; this.style.color='#fff';" onmouseout="this.style.background='rgba(255,255,255,0.06)'; this.style.color='#94a3b8';">✕</button>
                </div>

                <!-- Quick Carousel Selector -->
                <div style="margin-bottom: 14px;">
                    <label style="display:block; font-size: 10px; font-weight: 800; color: #94a3b8; text-transform:uppercase; letter-spacing:0.8px; margin-bottom: 7px;">SELECT CURRENCY</label>
                    <div id="athr-quick-chips" style="display:flex; gap:6px; overflow-x:auto; padding-bottom:4px;">
                        <button class="athr-chip-btn ${activeCoin==='INR'?'active':''}" data-chip="INR">🇮🇳 INR</button>
                        <button class="athr-chip-btn ${activeCoin==='USDT'?'active':''}" data-chip="USDT">₮ USDT</button>
                        <button class="athr-chip-btn ${activeCoin==='BTC'?'active':''}" data-chip="BTC">₿ BTC</button>
                        <button class="athr-chip-btn ${activeCoin==='ETH'?'active':''}" data-chip="ETH">Ξ ETH</button>
                        <button class="athr-chip-btn ${activeCoin==='SOL'?'active':''}" data-chip="SOL">◎ SOL</button>
                        <button class="athr-chip-btn ${activeCoin==='LINK'?'active':''}" data-chip="LINK">⬡ LINK</button>
                        <button class="athr-chip-btn ${activeCoin==='BRL'?'active':''}" data-chip="BRL">🇧🇷 BRL</button>
                    </div>
                </div>

                <!-- Full Dropdown Picker -->
                <div style="margin-bottom: 14px;">
                    <select id="sudo-currency-select" class="athr-input-field" style="width: 100%; padding: 11px 14px; background: rgba(15, 23, 42, 0.7); border: 1px solid rgba(255, 255, 255, 0.12); border-radius: 12px; color: #fff; font-size: 13.5px; font-weight: 600; outline: none;">
                        ${currencyOptions}
                    </select>
                </div>

                <!-- Dual Synchronized Inputs -->
                <div style="background: rgba(255,255,255,0.03); border: 1px solid rgba(255,255,255,0.07); border-radius: 16px; padding: 14px; margin-bottom: 14px;">
                    <div style="margin-bottom: 12px;">
                        <div style="display:flex; justify-content:space-between; margin-bottom:6px;">
                            <label id="sudo-amount-label" style="font-size: 10px; font-weight: 800; color: #94a3b8; text-transform:uppercase; letter-spacing:0.8px;">BALANCE IN ${activeCoin}</label>
                            <span id="sudo-rate-preview" style="font-size: 10px; color: #a78bfa; font-weight:700;"></span>
                        </div>
                        <div style="position:relative;">
                            <span id="sudo-currency-sym" style="position:absolute; left:14px; top:50%; transform:translateY(-50%); font-size:14px; color:#94a3b8; font-weight:800;"></span>
                            <input id="sudo-currency-input" type="number" step="any" class="athr-input-field" value="${curBal}" style="width: 100%; padding: 11px 14px 11px 36px; background: rgba(15, 23, 42, 0.85); border: 1px solid rgba(255, 255, 255, 0.12); border-radius: 12px; color: #fff; font-size: 16px; font-weight: 800; outline: none;" placeholder="0.00" />
                        </div>
                    </div>

                    <!-- Quick Boost Presets -->
                    <div id="athr-boost-row" style="display:flex; gap:6px; margin-bottom:12px;">
                        <button class="athr-boost-btn" data-boost="500">+500</button>
                        <button class="athr-boost-btn" data-boost="1000">+1K</button>
                        <button class="athr-boost-btn" data-boost="5000">+5K</button>
                        <button class="athr-boost-btn" data-boost="10000">+10K</button>
                        <button class="athr-boost-btn" data-boost="50000">+50K</button>
                    </div>

                    <div>
                        <label style="display:block; font-size: 10px; font-weight: 800; color: #94a3b8; text-transform:uppercase; letter-spacing:0.8px; margin-bottom: 6px;">USD EQUIVALENT</label>
                        <div style="position:relative;">
                            <span style="position:absolute; left:14px; top:50%; transform:translateY(-50%); font-size:14px; color:#94a3b8; font-weight:800;">$</span>
                            <input id="sudo-usd-input" type="number" step="any" class="athr-input-field" value="${curUSD.toFixed(2)}" style="width: 100%; padding: 11px 14px 11px 32px; background: rgba(15, 23, 42, 0.85); border: 1px solid rgba(255, 255, 255, 0.12); border-radius: 12px; color: #34d399; font-size: 16px; font-weight: 800; outline: none;" placeholder="0.00" />
                        </div>
                    </div>
                </div>

                <!-- Preferred Site Display Fiat -->
                <div style="margin-bottom: 14px;">
                    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">
                        <label style="font-size: 10px; font-weight: 800; color: #94a3b8; text-transform:uppercase; letter-spacing:0.8px;">PREFERRED DISPLAY FIAT</label>
                    </div>
                    <select id="sudo-pref-fiat-select" class="athr-input-field" style="width: 100%; padding: 10px 14px; background: rgba(15, 23, 42, 0.7); border: 1px solid rgba(255, 255, 255, 0.12); border-radius: 12px; color: #fff; font-size: 12.5px; font-weight: 600; outline: none;">
                        <option value="AUTO" ${currentPrefFiat==='AUTO'?'selected':''}>Auto-Sync with Stake Settings</option>
                        ${LOCAL_FIATS.map(f => `<option value="${f}" ${currentPrefFiat===f?'selected':''}>${f} (${FIAT_SYMBOLS[f] || f})</option>`).join('')}
                    </select>
                </div>

                <!-- Active Wallet Portfolio -->
                <div style="background:rgba(255,255,255,0.025); border:1px solid rgba(255,255,255,0.06); border-radius:14px; padding:12px; margin-bottom:14px;">
                    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
                        <span style="font-size:10.5px; font-weight:800; color:#94a3b8; text-transform:uppercase; letter-spacing:0.8px;">ACTIVE WALLETS</span>
                        <span id="sudo-clear-all" style="font-size:10.5px; color:#f43f5e; cursor:pointer; font-weight:800;">Clear All</span>
                    </div>
                    <div id="sudo-wallets-box" style="display:flex; flex-wrap:wrap;">
                        ${renderFundedWalletsHTML()}
                    </div>
                </div>

                <!-- Stats Dashboard HUD -->
                <div style="background:rgba(255,255,255,0.025); border:1px solid rgba(255,255,255,0.06); border-radius:14px; padding:14px; margin-bottom:16px;">
                    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px;">
                        <span style="font-size:10.5px; font-weight:800; color:#94a3b8; text-transform:uppercase; letter-spacing:0.8px;">LIVE SESSION ANALYTICS</span>
                        <button id="sudo-reset-stats-btn" style="background:transparent; border:none; color:#f43f5e; font-size:10.5px; cursor:pointer; font-weight:800;">Reset</button>
                    </div>
                    <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px; margin-bottom:10px;">
                        <div style="background:rgba(0,0,0,0.25); padding:8px 10px; border-radius:10px;">
                            <div style="font-size:9.5px; color:#64748b; font-weight:700;">NET PROFIT</div>
                            <div id="sudo-stat-profit" style="font-size:16px; font-weight:900; color:#10b981;">+$0.00</div>
                        </div>
                        <div style="background:rgba(0,0,0,0.25); padding:8px 10px; border-radius:10px;">
                            <div style="font-size:9.5px; color:#64748b; font-weight:700;">TOTAL WAGERED</div>
                            <div id="sudo-stat-wagered" style="font-size:16px; font-weight:900; color:#fff;">$0.00</div>
                        </div>
                        <div style="background:rgba(0,0,0,0.25); padding:8px 10px; border-radius:10px; display:flex; justify-content:space-between; align-items:center;">
                            <div>
                                <div style="font-size:9.5px; color:#64748b; font-weight:700;">WIN / LOSS</div>
                                <div style="font-size:13px; font-weight:800;"><span id="sudo-stat-wins" style="color:#10b981;">0</span> / <span id="sudo-stat-losses" style="color:#f43f5e;">0</span></div>
                            </div>
                        </div>
                        <div style="background:rgba(0,0,0,0.25); padding:8px 10px; border-radius:10px; display:flex; justify-content:space-between; align-items:center;">
                            <div>
                                <div style="font-size:9.5px; color:#64748b; font-weight:700;">WIN RATE</div>
                                <div id="sudo-stat-winrate" style="font-size:14px; font-weight:900; color:#38bdf8;">0%</div>
                            </div>
                        </div>
                    </div>
                    <svg id="sudo-stats-graph" viewBox="0 0 260 60" style="width:100%; height:55px; background:rgba(0,0,0,0.3); border-radius:10px;"></svg>
                </div>

                <!-- Primary Action CTA -->
                <button id="sudo-set-btn" style="
                    width:100%; padding:14px;
                    background: linear-gradient(90deg, #7c3aed 0%, #6366f1 50%, #38bdf8 100%);
                    background-size: 200% auto;
                    border:none; border-radius:14px; color:#fff; font-size:16px; font-weight:900;
                    letter-spacing:0.5px; cursor:pointer;
                    box-shadow: 0 8px 24px -4px rgba(124, 58, 237, 0.5);
                    transition: transform 0.18s ease, box-shadow 0.18s ease;
                    margin-bottom:12px;
                " onmouseover="this.style.transform='translateY(-1px)'; this.style.boxShadow='0 12px 28px -2px rgba(124, 58, 237, 0.7)';" onmouseout="this.style.transform='translateY(0)'; this.style.boxShadow='0 8px 24px -4px rgba(124, 58, 237, 0.5)';">
                    APPLY BALANCE
                </button>

                <div style="display:flex; justify-content:space-between; align-items:center; font-size:11.5px; color:#94a3b8;">
                    <label style="display:flex; align-items:center; gap:6px; cursor:pointer; user-select:none;">
                        <input id="sudo-show-on-load-chk" type="checkbox" ${getShowOnLoad()?'checked':''} style="accent-color:#8b5cf6;">
                        <span>Show on reload</span>
                    </label>
                    <span id="sudo-saved-msg" style="color:#34d399; font-weight:800; opacity:0; transition:opacity 0.25s;">✓ Applied Successfully!</span>
                </div>
            </div>
        `;
    if (embedded) {
      // Part of the Tools panel: in-flow block instead of a full-screen overlay.
      modal.style.cssText = 'display: block; position: relative; padding: 0 12px 4px;';
      const card = modal.firstElementChild;
      if (card) {
        card.style.maxWidth = 'none';
        card.style.maxHeight = 'none';
        card.style.overflowY = 'visible';
        card.style.animation = 'none';
      }
      uiRoot.appendChild(modal);
    } else {
      document.documentElement.appendChild(modal);
    }
    modal[API_KEY] = api;

    currencySelect = uiRoot.getElementById('sudo-currency-select');
    currencyInput = uiRoot.getElementById('sudo-currency-input');
    usdInput = uiRoot.getElementById('sudo-usd-input');
    amountLabel = uiRoot.getElementById('sudo-amount-label');
    currencySym = uiRoot.getElementById('sudo-currency-sym');
    ratePreview = uiRoot.getElementById('sudo-rate-preview');
    walletsBox = uiRoot.getElementById('sudo-wallets-box');
    savedMsg = uiRoot.getElementById('sudo-saved-msg');
    prefFiatSelect = uiRoot.getElementById('sudo-pref-fiat-select');
    quickChips = uiRoot.getElementById('athr-quick-chips');
    boostRow = uiRoot.getElementById('athr-boost-row');

    populateCurrencySelect();
    populateQuickChips();
    populatePrefFiatSelect();
    const initial = activeCoin;
    currencySelect.value = initial;
    currencyInput.value = formatInputAmount(curBal);
    usdInput.value = curUSD.toFixed(2);
    uiRoot.getElementById('sudo-show-on-load-chk').checked = getShowOnLoad();
    if (embedded) {
      uiRoot.getElementById('sudo-close-btn').style.display = 'none';
      const showOnLoadLabel = uiRoot.getElementById('sudo-show-on-load-chk').closest('label');
      if (showOnLoadLabel) showOnLoadLabel.style.display = 'none';
    }

    function closestFromEvent(event, selector) {
      if (!event.target) return null;
      if (typeof event.target.closest === 'function') return event.target.closest(selector);
      return event.target;
    }

    quickChips.addEventListener('click', function (event) {
      const button = closestFromEvent(event, '.athr-chip-btn');
      if (!button) return;
      setCurrencyDraft(button.getAttribute('data-chip'));
    });

    boostRow.addEventListener('click', function (event) {
      const button = closestFromEvent(event, '.athr-boost-btn');
      if (!button) return;
      const boost = Number(button.getAttribute('data-boost')) || 0;
      currencyInput.value = formatInputAmount(numericInput(currencyInput.value) + boost);
      draftDirty = true;
      syncFromCurrency();
    });

    walletsBox.addEventListener('click', function (event) {
      const button = closestFromEvent(event, '[data-del-wallet]');
      if (!button) return;
      const code = normalizeCurrency(button.getAttribute('data-del-wallet'));
      if (!code) return;
      bridge.setBalance(code, 0);
      refreshWalletsBox();
      if (normalizeCurrency(currencySelect.value) === code) {
        currencyInput.value = '0';
        draftDirty = false;
        syncFromCurrency();
      }
      showSaved();
    });

    currencyInput.addEventListener('input', function () {
      draftDirty = true;
      syncFromCurrency();
    });
    usdInput.addEventListener('input', function () {
      draftDirty = true;
      syncFromUSD();
    });
    currencySelect.addEventListener('change', function () {
      setCurrencyDraft(currencySelect.value);
    });

    prefFiatSelect.addEventListener('change', function () {
      const value = prefFiatSelect.value;
      if (typeof bridge.setFiatPreference === 'function') bridge.setFiatPreference(value);
      else if (value === 'AUTO') removePref(PREF_FIAT_KEY);
      else if (LOCAL_FIATS.indexOf(value) !== -1) writePref(PREF_FIAT_KEY, value);
      updateStatsDisplay();
      showSaved();
    });

    uiRoot.getElementById('sudo-set-btn').addEventListener('click', function () {
      const code = normalizeCurrency(currencySelect.value);
      if (!code || availableCurrencies().indexOf(code) === -1) return;
      bridge.setBalance(code, storedAmount(currencyInput.value));
      bridge.setCurrency(code);
      draftDirty = false;
      refresh();
      showSaved();
    });

    uiRoot.getElementById('sudo-clear-all').addEventListener('click', function () {
      const shouldClear = typeof window !== 'undefined' && typeof window.confirm === 'function'
        ? window.confirm('Clear all custom balances?')
        : false;
      if (!shouldClear) return;
      bridge.clearBalances();
      refreshWalletsBox();
      currencyInput.value = '0';
      draftDirty = false;
      syncFromCurrency();
      showSaved();
    });

    uiRoot.getElementById('sudo-reset-stats-btn').addEventListener('click', function () {
      bridge.resetStats();
      lastStatsSignature = null;
      updateStatsDisplay();
    });

    uiRoot.getElementById('sudo-show-on-load-chk').addEventListener('change', function (event) {
      setShowOnLoad(event.target.checked);
    });

    uiRoot.getElementById('sudo-close-btn').addEventListener('click', function () {
      modal.style.display = 'none';
    });

    modal.addEventListener('click', function (event) {
      if (!embedded && event.target === modal) modal.style.display = 'none';
    });

    refresh();
  }

  function mountEmbedded() {
    if (host && host.isConnected && modal && modal.isConnected) return true;
    resetModalState();
    createModal();
    return !!(host && host.isConnected);
  }

  function resetModalState() {
    modal = null;
    currencySelect = null;
    currencyInput = null;
    usdInput = null;
    walletsBox = null;
    lastWalletMarkup = null;
    lastStatsSignature = null;
    lastCurrencyOptionsSignature = null;
    lastQuickChipSignature = null;
    draftDirty = false;
  }

  function showBalanceUI() {
    if (embedded) {
      if (mountEmbedded()) {
        refresh();
        if (typeof bridge.onOpen === 'function') bridge.onOpen(host);
      }
      return;
    }
    const existing = uiRoot.getElementById(MODAL_ID);
    if (existing && existing[API_KEY] === api) {
      modal = existing;
      modal.style.display = 'flex';
      refresh();
      return;
    }
    if (existing) existing.remove();
    modal = null;
    currencySelect = null;
    currencyInput = null;
    usdInput = null;
    walletsBox = null;
    lastWalletMarkup = null;
    lastStatsSignature = null;
    lastCurrencyOptionsSignature = null;
    lastQuickChipSignature = null;
    draftDirty = false;
    createModal();
  }

  function refreshFromState() {
    refresh();
  }

  function createMobileFAB() {
    const existing = uiRoot.getElementById(FAB_ID);
    if (existing && existing[API_KEY] === api) {
      fab = existing;
      return;
    }
    if (existing) existing.remove();

    fab = document.createElement('div');
    fab.id = FAB_ID;
    fab.style.cssText = [
      'position: fixed; bottom: 26px; right: 26px; z-index: 99990;',
      'width: 48px; height: 48px; border-radius: 50%;',
      'background: linear-gradient(135deg, #8b5cf6 0%, #6366f1 50%, #06b6d4 100%);',
      'box-shadow: 0 10px 25px -5px rgba(124, 58, 237, 0.6), 0 0 18px rgba(99, 102, 241, 0.4);',
      'display: ' + (isFabHidden() ? 'none' : 'flex') + '; align-items: center; justify-content: center;',
      'cursor: pointer; user-select: none; font-size: 20px; color: #fff;',
      'transition: transform 0.25s cubic-bezier(0.16, 1, 0.3, 1), box-shadow 0.25s ease;',
      'backdrop-filter: blur(8px); border: 1px solid rgba(255, 255, 255, 0.25);'
    ].join(' ');
    fab.innerHTML = '<span style="filter: drop-shadow(0 2px 4px rgba(0,0,0,0.3));">⚡</span>' +
      '<span id="sudo-fab-close" title="Hide Button" style="position: absolute; top: -5px; right: -5px; width: 18px; height: 18px; background: #f43f5e; color: #fff; border-radius: 50%; font-size: 10px; display: flex; align-items: center; justify-content: center; font-weight: 900; box-shadow: 0 3px 8px rgba(0,0,0,0.5); border: 1.5px solid #0f172a;">✕</span>';
    fab.addEventListener('mouseenter', function () {
      fab.style.transform = 'scale(1.08) translateY(-2px)';
      fab.style.boxShadow = '0 16px 32px -4px rgba(124, 58, 237, 0.8), 0 0 25px rgba(6, 182, 212, 0.5)';
    });
    fab.addEventListener('mouseleave', function () {
      fab.style.transform = 'scale(1) translateY(0)';
      fab.style.boxShadow = '0 10px 25px -5px rgba(124, 58, 237, 0.6), 0 0 18px rgba(99, 102, 241, 0.4)';
    });
    fab.addEventListener('click', function (event) {
      if (event.target && event.target.id === 'sudo-fab-close') {
        event.stopPropagation();
        setFabHidden(true);
      } else {
        showBalanceUI();
      }
    });
    document.documentElement.appendChild(fab);
    fab[API_KEY] = api;
  }

  api = {
    open: showBalanceUI,
    refresh: refreshFromState,
    mount: function () { return embedded ? mountEmbedded() : true; }
  };

  if (embedded) {
    // One interface: drop any floating button or overlay left by the standalone editor.
    const strayFab = document.getElementById(FAB_ID);
    if (strayFab) strayFab.remove();
    const strayModal = document.getElementById(MODAL_ID);
    if (strayModal) strayModal.remove();
    mountEmbedded();
    return api;
  }

  createMobileFAB();

  if (getShowOnLoad()) {
    const schedule = typeof window !== 'undefined' && window.setTimeout
      ? window.setTimeout.bind(window)
      : setTimeout;
    schedule(showBalanceUI, 500);
  }

  return api;
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = installATHRV26WalletEditor;
  module.exports.installATHRV26WalletEditor = installATHRV26WalletEditor;
}
if (typeof globalThis !== 'undefined') {
  globalThis.installATHRV26WalletEditor = installATHRV26WalletEditor;
}

