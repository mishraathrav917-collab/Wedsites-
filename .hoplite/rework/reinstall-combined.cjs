// Re-applies editor-source fixes and reinstalls the combined-panel editor into
// the main script (the installer function is generated, not hand-edited).
const fs = require('fs');
const { execFileSync } = require('child_process');
const acorn = require('../animation-tools/node_modules/acorn');

const sourceFile = '.hoplite/rework/v26-exact-ui.js';
let editorSource = fs.readFileSync(sourceFile, 'utf8');
const prefOld = `      if (value === 'AUTO') removePref(PREF_FIAT_KEY);
      else if (LOCAL_FIATS.indexOf(value) !== -1) writePref(PREF_FIAT_KEY, value);`;
const prefNew = `      if (typeof bridge.setFiatPreference === 'function') bridge.setFiatPreference(value);
      else if (value === 'AUTO') removePref(PREF_FIAT_KEY);
      else if (LOCAL_FIATS.indexOf(value) !== -1) writePref(PREF_FIAT_KEY, value);`;
if (!editorSource.includes('bridge.setFiatPreference')) {
    if (editorSource.split(prefOld).length !== 2) throw new Error('Preferred-fiat handler not found');
    editorSource = editorSource.replace(prefOld, () => prefNew);
    fs.writeFileSync(sourceFile, editorSource);
}
execFileSync('node', ['.hoplite/rework/make-combined-ui.cjs'], { stdio: 'inherit' });

const file = 'original-file-animation-fixed.user.js';
let s = fs.readFileSync(file, 'utf8');
const combined = fs.readFileSync('.hoplite/rework/v26-combined-ui.js', 'utf8');
const editor = acorn.parse(combined, { ecmaVersion: 'latest' }).body
    .find(node => node.type === 'FunctionDeclaration' && node.id.name === 'installATHRV26WalletEditor');
let installer = null;
(function walk(node) {
    if (!node || typeof node !== 'object' || installer) return;
    if (node.type === 'FunctionDeclaration' && node.id.name === 'installATHRV26WalletEditor') { installer = node; return; }
    for (const value of Object.values(node)) {
        if (Array.isArray(value)) value.forEach(walk);
        else if (value && typeof value === 'object') walk(value);
    }
})(acorn.parse(s, { ecmaVersion: 'latest' }));
s = s.slice(0, installer.start) + combined.slice(editor.start, editor.end) + s.slice(installer.end);
acorn.parse(s, { ecmaVersion: 'latest' });
fs.writeFileSync(file, s);
console.log('Reinstalled combined editor with preferred-fiat wiring');
