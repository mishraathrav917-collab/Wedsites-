// Prints where non-ASCII characters occur (token kind, line, short context).
const fs = require('fs');
const acorn = require('../animation-tools/node_modules/acorn');
const source = fs.readFileSync(process.argv[2], 'utf8');
const lineOf = index => source.slice(0, index).split('\n').length;
const report = new Map();
acorn.parse(source, {
    ecmaVersion: 'latest',
    onToken(token) {
        const text = source.slice(token.start, token.end);
        if (![...text].some(ch => ch.charCodeAt(0) > 127)) return;
        const key = `${token.type.label}:${lineOf(token.start)}`;
        report.set(key, text.length > 140 ? text.slice(0, 140) + '...' : text);
    },
    onComment(block, text, start) {
        if ([...text].some(ch => ch.charCodeAt(0) > 127)) report.set(`comment:${lineOf(start)}`, text.trim().slice(0, 100));
    }
});
for (const [key, text] of report) console.log(key, '|', text.replace(/\s+/g, ' '));
