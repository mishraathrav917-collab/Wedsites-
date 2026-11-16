// Rewrites every non-ASCII character in a userscript as an equivalent JavaScript
// escape so the file behaves identically when a userscript manager decodes it
// with a legacy (Latin-1/Windows-1252) charset instead of UTF-8.
const fs = require('fs');
const acorn = require('../animation-tools/node_modules/acorn');

const [input, output] = process.argv.slice(2);
if (!input || !output) throw new Error('Usage: node escape-non-ascii.cjs <input> <output>');
const source = fs.readFileSync(input, 'utf8');

const escapeUnits = text => Array.from(text).map(ch => {
    if (ch.charCodeAt(0) < 128) return ch;
    let escaped = '';
    for (let i = 0; i < ch.length; i += 1) {
        escaped += '\\u' + ch.charCodeAt(i).toString(16).toUpperCase().padStart(4, '0');
    }
    return escaped;
}).join('');

const COMMENT_ASCII = { '\u2014': '-', '\u2013': '-', '\u00B7': '-', '\u00D7': 'x', '\u2192': '->', '\u2026': '...', '\u2018': "'", '\u2019': "'", '\u201C': '"', '\u201D': '"' };
const asciiComment = text => Array.from(text).map(ch => ch.charCodeAt(0) < 128 ? ch : (COMMENT_ASCII[ch] || escapeUnits(ch))).join('');

const ranges = [];
acorn.parse(source, {
    ecmaVersion: 'latest',
    onToken(token) {
        const label = token.type.label;
        if (label === 'string' || label === 'template' || label === 'regexp') {
            ranges.push({ start: token.start, end: token.end, kind: label });
        }
    },
    onComment(block, text, start, end) {
        ranges.push({ start, end, kind: 'comment' });
    }
});
ranges.sort((a, b) => a.start - b.start);

let result = '';
let cursor = 0;
for (const range of ranges) {
    result += source.slice(cursor, range.start);
    const text = source.slice(range.start, range.end);
    result += range.kind === 'comment' ? asciiComment(text) : escapeUnits(text);
    cursor = range.end;
}
result += source.slice(cursor);

const leftover = [...result].filter(ch => ch.charCodeAt(0) > 127);
if (leftover.length) throw new Error(`Non-ASCII outside literals/comments: ${[...new Set(leftover)].join(' ')}`);

// Structural equivalence: same AST except raw spellings, regex sources and positions.
const decode = text => text.replace(/\\u([0-9A-Fa-f]{4})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
const normalize = node => {
    if (Array.isArray(node)) return node.map(normalize);
    if (!node || typeof node !== 'object') return node;
    if (node instanceof RegExp) return { regexp: decode(node.source), flags: node.flags };
    const copy = {};
    for (const [key, value] of Object.entries(node)) {
        if (key === 'start' || key === 'end' || key === 'raw' || key === 'loc') continue;
        if (key === 'regex') { copy.regex = { pattern: decode(value.pattern), flags: value.flags }; continue; }
        if (key === 'value' && node.type === 'TemplateElement') { copy.value = value.cooked; continue; }
        copy[key] = normalize(value);
    }
    return copy;
};
const before = JSON.stringify(normalize(acorn.parse(source, { ecmaVersion: 'latest' })));
const after = JSON.stringify(normalize(acorn.parse(result, { ecmaVersion: 'latest' })));
if (before !== after) throw new Error('Escaping changed program structure');

fs.writeFileSync(output, result);
console.log(`Escaped ${[...source].filter(ch => ch.charCodeAt(0) > 127).length} non-ASCII characters; output is pure ASCII and AST-equivalent.`);
