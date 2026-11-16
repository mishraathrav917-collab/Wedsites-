// Produces the combined-panel variant of the extracted ATHR 26 wallet editor.
// Embedded mode (bridge.mount present) renders the original v26 card inside an
// isolated shadow root placed in the ATHR Tools panel: no floating button, no
// overlay, no second launcher. Without bridge.mount the original modal is kept.
const fs = require('fs');
const acorn = require('../animation-tools/node_modules/acorn');

const input = '.hoplite/rework/v26-exact-ui.js';
const output = '.hoplite/rework/v26-combined-ui.js';
let s = fs.readFileSync(input, 'utf8');

function replaceOnce(from, to) {
    const count = s.split(from).length - 1;
    if (count !== 1) throw new Error(`Expected one match (${count}) for: ${from.slice(0, 80)}`);
    s = s.replace(from, () => to);
}

// UI lookups go through the active root (document, or the shadow root when embedded).
s = s.replace(/document\.getElementById\(/g, 'uiRoot.getElementById(');
s = s.replace(/document\.activeElement/g, 'uiRoot.activeElement');

replaceOnce("  const existingFab = uiRoot.getElementById(FAB_ID);",
`  const embedded = typeof bridge.mount === 'function';
  let uiRoot = document;
  let host = null;

  const existingFab = uiRoot.getElementById(FAB_ID);`);

// Styles live inside the shadow root when embedded; the panel's own CSS cannot reach them.
replaceOnce("    if (document.head) document.head.appendChild(style);\n    else if (document.documentElement) document.documentElement.appendChild(style);",
`    if (embedded) {
      style.textContent = ':host { all: initial; display: block; }\\n' + style.textContent;
      uiRoot.appendChild(style);
    } else if (document.head) document.head.appendChild(style);
    else if (document.documentElement) document.documentElement.appendChild(style);`);

replaceOnce("  function createModal() {\n    ensureStyles();",
`  function createModal() {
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
    ensureStyles();`);

replaceOnce("    document.documentElement.appendChild(modal);",
`    if (embedded) {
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
    }`);

// The Tools panel already owns closing and "show on load".
replaceOnce("    uiRoot.getElementById('sudo-show-on-load-chk').checked = getShowOnLoad();",
`    uiRoot.getElementById('sudo-show-on-load-chk').checked = getShowOnLoad();
    if (embedded) {
      uiRoot.getElementById('sudo-close-btn').style.display = 'none';
      const showOnLoadLabel = uiRoot.getElementById('sudo-show-on-load-chk').closest('label');
      if (showOnLoadLabel) showOnLoadLabel.style.display = 'none';
    }`);

replaceOnce("      if (event.target === modal) modal.style.display = 'none';",
"      if (!embedded && event.target === modal) modal.style.display = 'none';");

replaceOnce("  function showBalanceUI() {",
`  function mountEmbedded() {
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
    }`);

replaceOnce("  api = {\n    open: showBalanceUI,\n    refresh: refreshFromState\n  };\n\n  createMobileFAB();\n\n  if (getShowOnLoad()) {",
`  api = {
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

  if (getShowOnLoad()) {`);

acorn.parse(s, { ecmaVersion: 'latest' });
fs.writeFileSync(output, s);
console.log('Wrote combined-panel wallet editor:', output);
