'use strict';
// Stake-like mobile Mines page shared by realistic.cjs and the probes.
const PAGE_URL = 'https://stake.ac/fr/casino/games/mines';
const SCRIPT_URL = 'https://stake.ac/userscript.html?name=ATHR-Multi-Wallet-Mines.user.js';

const btcSvg = '<svg data-ds-icon="BTC" viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><path fill="#f7931a" d="M23 12c0 6.075-4.925 11-11 11S1 18.075 1 12 5.925 1 12 1s11 4.925 11 11"></path><path fill="#fff" d="M10 7h3a2 2 0 010 4h-3zm0 4h3.5a2 2 0 010 4H10z"></path></svg>';
const coinSvg = code => `<svg data-ds-icon="${code}" viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><circle cx="12" cy="12" r="11" fill="#888"></circle></svg>`;
const currencyChoices = ['BTC', 'ETH', 'LTC', 'USDT', 'USDC', 'DOGE', 'BCH', 'XRP', 'TRX', 'SOL'];

const css = `
  *{box-sizing:border-box} body{margin:0;background:#0f212e;color:#b1bad3;font:14px system-ui}
  #navigation-container-header{display:flex;align-items:center;justify-content:space-between;height:56px;padding:0 12px;background:#1a2c38;position:sticky;top:0;z-index:50}
  [data-testid="balance-toggle"]{position:relative}
  button{font:inherit;color:inherit;background:#2f4553;border:0;border-radius:6px;padding:8px 10px}
  button[data-testid="coin-toggle"]{display:inline-flex;gap:8px;align-items:center;background:#0f212e;border:1px solid #2f4553}
  .currencies{position:absolute;top:44px;left:-40px;width:230px;background:#213743;border-radius:8px;padding:6px;z-index:60;display:none}
  .currencies.open{display:block}
  .currencies button{display:flex;width:100%;gap:8px;justify-content:space-between;background:transparent}
  #scrollable{padding:12px 12px 120px}
  .game-layout{display:flex;flex-direction:column-reverse;gap:16px}
  [data-testid="game-mines"]{display:block;width:100%}
  [data-testid="game-mines-board"]{display:grid;grid-template-columns:repeat(5,1fr);gap:8px;width:100%;aspect-ratio:1/1;position:relative}
  button.tile{padding:0;border-radius:8px;background:#2f4553;aspect-ratio:1/1;position:relative;overflow:visible}
  .wiggle-layer,.cover{position:absolute;inset:0}
  .tile-bottom,.tile-top{position:absolute;inset:0;border-radius:8px}
  .tile-bottom{background:#213743}.tile-top{background:#2f4553;bottom:4px}
  .game-sidebar{background:#213743;border-radius:10px;padding:12px;display:flex;flex-direction:column;gap:12px}
  .tabs{display:flex;gap:6px}
  label{display:flex;flex-direction:column;gap:6px}
  .input-wrap{display:flex;align-items:center;background:#0f212e;border:2px solid #2f4553;border-radius:6px;padding:0 4px}
  .input-wrap input{flex:1;background:transparent;border:0;color:#fff;padding:10px 6px;font:inherit;min-width:0}
  .input-button-wrap{display:flex;gap:4px}
  input[type=range]{width:100%}
  [data-testid="bet-button"],[data-testid="cashout-button"]{background:#00e701;color:#052;font-weight:700;padding:14px}
  table{width:100%;border-collapse:collapse;margin-top:16px} th,td{padding:6px;text-align:left;font-size:12px;border-bottom:1px solid #2f4553}
`;

function pageHtml(CONTROL) {
  const tiles = Array.from({ length: 25 }, (_, i) =>
    `<button type="button" class="tile idle svelte-1x9fqyl" data-game-tile-status="idle" data-game-tile-index="${i}" data-testid="game-tile-${i + 1}" data-revealed="false" data-selected="false"><div data-testid="tile-wiggle-layer" class="wiggle-layer svelte-1x9fqyl"><div class="cover idle svelte-1x9fqyl"><div class="tile-bottom svelte-1x9fqyl" data-testid="tile-bottom"></div> <div class="tile-top svelte-1x9fqyl" data-testid="tile-top"></div></div></div></button>`).join('');
  const minesControl = CONTROL === 'select'
    ? `<select data-testid="mines-count" class="input">${Array.from({ length: 24 }, (_, i) => `<option value="${i + 1}"${i === 0 ? ' selected' : ''}>${i + 1}</option>`).join('')}</select>`
    : '<input type="range" min="1" max="24" step="1" value="1" class="svelte-range" data-page-mines>';
  const currencyButtons = currencyChoices.map(c =>
    `<button type="button" role="option" data-testid="coin-toggle-currency-${c.toLowerCase()}"><span class="content"><span data-ds-text="true">${c}</span></span><span title="${c.toLowerCase()}" data-ds-text="true">${c === 'BTC' ? btcSvg : coinSvg(c)}</span></button>`).join('');
  const body = `
<div id="navigation-container-header">
  <a href="/fr" data-testid="logo">Stake</a>
  <div data-testid="balance-toggle">
    <button type="button" data-testid="coin-toggle" aria-haspopup="listbox">
      <span class="content svelte-1jb7pu8"><span tag="span" class="ds-body-md" data-ds-text="true" style="max-width:12ch">$0.00</span></span>
      <span tag="span" title="btc" class="ds-body-md inline-flex" data-ds-text="true">${btcSvg}</span>
    </button>
    <div class="currencies" role="listbox">${currencyButtons}</div>
  </div>
  <button type="button" data-testid="wallet-button">Wallet</button>
  <span class="text-neutral-default edge-typography-body-md-strong" data-ds-text="true">stakeplayer77</span>
</div>
<div id="scrollable"><div class="parent svelte-1ka6h8w"><div class="ctainer svelte-1axx8fn"><div class="layout-spacing gap-6">
 <div class="game-layout svelte-e6f8qd">
  <div class="game-sidebar">
    <div class="tabs"><button type="button" data-testid="mode-manual">Manual</button><button type="button" data-testid="mode-auto">Auto</button></div>
    <label class="label-content"><span slot="label" data-ds-text="true">Bet Amount</span>
      <div data-testid="conversion-amount" class="conversion"><span data-ds-text="true">$0.00</span></div>
      <div class="input-wrap svelte-1l3b1p3"><input data-testid="input-game-amount" class="input spacing-expanded svelte-dka04o" type="text" step="0.00000001" value="0.00000000"><span title="btc" data-ds-text="true">${btcSvg}</span>
        <div class="input-button-wrap svelte-dka04o"><button type="button" data-testid="amount-halve">\u00BD</button><button type="button" data-testid="amount-double">2\u00D7</button></div></div>
    </label>
    <label><span slot="label" data-ds-text="true">Mines</span>${minesControl}</label>
    <label><span slot="label" data-ds-text="true">Gems</span><div class="input-wrap svelte-1l3b1p3"><input class="input spacing-expanded svelte-dka04o" type="text" disabled value="24" data-page-gems></div></label>
    <button type="button" data-testid="game-random-pick"><span data-ds-text="true">Random Pick</span></button>
    <button type="button" data-testid="bet-button" class="svelte-bet"><div data-loader-content="true"><span data-ds-text="true">Bet</span></div></button>
  </div>
  <div data-testid="game-mines" class="game-wrap"><div data-testid="game-mines-board" class="svelte-board">${tiles}</div></div>
 </div>
 <table class="bet-history"><thead><tr><th>Game</th><th>Bet Amount</th><th>Multiplier</th><th>Payout</th></tr></thead><tbody></tbody></table>
</div></div></div></div>`;
  const pageScript = `
(function(){
  document.addEventListener('click', e => {
    const toggle = e.target.closest('[data-testid="coin-toggle"]');
    const list = document.querySelector('.currencies');
    if (toggle) { list.classList.toggle('open'); return; }
    const choice = e.target.closest('[data-testid^="coin-toggle-currency-"]');
    if (choice) {
      const code = choice.getAttribute('data-testid').replace('coin-toggle-currency-','').toUpperCase();
      const t = document.querySelector('[data-testid="coin-toggle"] [title]');
      t.setAttribute('title', code.toLowerCase());
      t.innerHTML = choice.querySelector('[title]').innerHTML;
      list.classList.remove('open');
      return;
    }
    if (!e.target.closest('.currencies')) list.classList.remove('open');
  });
  document.addEventListener('input', e => {
    const m = e.target.closest('[data-page-mines], [data-testid="mines-count"]');
    if (m) { const g = document.querySelector('[data-page-gems]'); if (g) g.value = String(25 - Number(m.value)); }
  });
})();`;
  // Stake is an SPA: the shell is served first, the Mines UI is rendered after hydration.
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<script src="${SCRIPT_URL}"></script>
<style>${css}</style><title>Mines | Stake</title></head><body><div id="svelte"></div>
<script>setTimeout(function(){ document.getElementById('svelte').innerHTML = ${JSON.stringify(body)}; ${pageScript.replace(/<\/script>/g, '<\\/script>')} }, 500);</script>
</body></html>`;
}

module.exports = { PAGE_URL, SCRIPT_URL, pageHtml };
