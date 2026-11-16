// Combines the ATHR 26 balance editor into the ATHR Tools panel and stops
// Stake's own tile press handlers (selection sound) on the board ATHR owns.
const fs = require('fs');
const acorn = require('../animation-tools/node_modules/acorn');

const file = 'original-file-animation-fixed.user.js';
let s = fs.readFileSync(file, 'utf8');

function functionNode(name) {
    const ast = acorn.parse(s, { ecmaVersion: 'latest' });
    let found = null;
    (function walk(node) {
        if (!node || typeof node !== 'object' || found) return;
        if (node.type === 'FunctionDeclaration' && node.id.name === name) { found = node; return; }
        for (const value of Object.values(node)) {
            if (Array.isArray(value)) value.forEach(walk);
            else if (value && typeof value === 'object') walk(value);
        }
    })(ast);
    if (!found) throw new Error(`Missing function ${name}`);
    return found;
}

function replaceOnce(from, to) {
    const count = s.split(from).length - 1;
    if (count !== 1) throw new Error(`Expected one match (${count}) for: ${from.slice(0, 90)}`);
    s = s.replace(from, () => to);
}

// 1. Combined-panel editor replaces the overlay editor.
const combined = fs.readFileSync('.hoplite/rework/v26-combined-ui.js', 'utf8');
const combinedAst = acorn.parse(combined, { ecmaVersion: 'latest' });
const editor = combinedAst.body.find(node => node.type === 'FunctionDeclaration' && node.id.name === 'installATHRV26WalletEditor');
const installer = functionNode('installATHRV26WalletEditor');
s = s.slice(0, installer.start) + combined.slice(editor.start, editor.end) + s.slice(installer.end);

// 2. Bridge places the editor directly under the Tools panel header.
replaceOnce("            resetStats() { resetStats(); updateBalanceUI(); }",
`            resetStats() { resetStats(); updateBalanceUI(); },
            mount(host) {
                const panel = document.getElementById('balance-ui');
                if (!panel) return false;
                const header = panel.querySelector('#balance-ui-header');
                if (header) {
                    if (header.nextElementSibling !== host) header.after(host);
                } else if (panel.firstElementChild !== host) {
                    panel.prepend(host);
                }
                return true;
            },
            onOpen(host) {
                const panel = document.getElementById('balance-ui');
                if (panel && panel.style.display === 'none') document.getElementById('athr-mobile-launcher')?.click();
                host.scrollIntoView?.({ block: 'nearest' });
            }`);

// 3. One panel: no separate open button, no forced-hidden panel, no launcher offset for a FAB.
const ensure = functionNode('ensureATHRReplacementWallet');
let body = s.slice(ensure.start, ensure.end);
const headStart = body.indexOf("        if (!athrV26WalletEditor || !document.getElementById('sudo-fab')) {");
const headEnd = body.indexOf("        if (!athrWalletStorageInstalled) {");
if (headStart < 0 || headEnd < 0) throw new Error('Unexpected wallet mount code');
body = body.slice(0, headStart) + `        if (!athrV26WalletEditor) {
            athrWalletRenderSignature = "";
            athrV26WalletEditor = installATHRV26WalletEditor(createATHRV26WalletBridge());
        } else {
            // Re-attach after the Tools panel is rebuilt by UI recovery.
            athrV26WalletEditor.mount();
        }
        const panel = document.getElementById('balance-ui');
        if (panel && !panel.hasAttribute('data-athr-wallet-replaced')) {
            panel.setAttribute('data-athr-wallet-replaced', '');
            const subtitle = panel.querySelector('.athr-brand-subtitle');
            if (subtitle) subtitle.textContent = 'MINES TOOLS \\u00B7 LOCAL DEMO';
        }
` + body.slice(headEnd);
s = s.slice(0, ensure.start) + body + s.slice(ensure.end);

// 4. Stake's tile component reacts to presses (it plays its own selection sound);
//    ATHR owns the main board, so presses stop at the document like clicks do.
replaceOnce("    // Tile click handler\n    document.addEventListener('click', (e) => {",
`    ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'touchstart', 'touchend'].forEach(type => {
        document.addEventListener(type, event => {
            if (!settings.enableFakeMines || !isATHRRuntimeActive()) return;
            const tile = event.target?.closest?.('button.tile');
            if (!tile) return;
            const mainGrid = getATHRMainGrid();
            if (!mainGrid || tile.parentElement !== mainGrid) return;
            // Not stopImmediatePropagation: ATHR's own document listeners still run.
            event.stopPropagation();
        }, { capture: true, passive: true });
    });

    // Tile click handler
    document.addEventListener('click', (e) => {`);

replaceOnce('// @version      5.9.1', '// @version      5.10.0');
s = s.replace(/^\/\/ @description  ATHR 5\.9\.1 [^\n]*/m,
    '// @description  ATHR 5.10.0 local/demo: one Tools panel with the ATHR26 balance editor, silent purple tile selection, sequential auto-reveal, Popper wiggle, encoding-safe text.');

acorn.parse(s, { ecmaVersion: 'latest' });
fs.writeFileSync(file, s);
console.log('Combined ATHR26 balance editor into the Tools panel; press guard installed');
