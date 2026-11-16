// Restores the Health settings panel markup (it was HTML-escaped, so the
// panel showed raw text under a default "Details" label and render() threw
// when it looked up its own status/queue elements).
const fs = require('fs');
const acorn = require('../animation-tools/node_modules/acorn');

const file = process.argv[2] || 'original-file-animation-fixed.user.js';
let source = fs.readFileSync(file, 'utf8');

const marker = "panel.innerHTML = '&lt;summary&gt;";
const start = source.indexOf(marker);
if (start < 0) throw new Error('Escaped health panel markup not found');
const literalStart = start + "panel.innerHTML = ".length;
const literalEnd = source.indexOf("';", literalStart) + 1;
const escaped = source.slice(literalStart + 1, literalEnd - 1);
const markup = escaped.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"');
if (markup.includes("'")) throw new Error('Unexpected quote in health markup');
source = source.slice(0, literalStart) + "'" + markup + "'" + source.slice(literalEnd);

// The panel is rebuilt by other code paths; never let a missing node throw from render().
source = source.replace(
    "panel.querySelector('#athr-health-status').textContent =",
    "const healthStatus = panel.querySelector('#athr-health-status');\n        if (healthStatus) healthStatus.textContent ="
);
source = source.replace(
    "const list = panel.querySelector('#athr-health-queue'); list.replaceChildren();",
    "const list = panel.querySelector('#athr-health-queue'); if (!list) return; list.replaceChildren();"
);

acorn.parse(source, { ecmaVersion: 'latest' });
fs.writeFileSync(file, source);
console.log('Health panel markup restored and render() guarded');
