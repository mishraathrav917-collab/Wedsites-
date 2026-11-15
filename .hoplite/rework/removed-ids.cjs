// Lists element IDs that existed in the earlier build but are no longer created,
// together with every remaining script reference to them.
const fs = require('fs');

const before = fs.readFileSync('.hoplite/rework/pre-cleanup.user.js', 'utf8');
const after = fs.readFileSync('original-file-animation-fixed.user.js', 'utf8');

const declared = text => new Set([...text.matchAll(/\bid=["']([A-Za-z][\w-]*)["']/g)].map(match => match[1])
    .concat([...text.matchAll(/\.id\s*=\s*['"]([A-Za-z][\w-]*)['"]/g)].map(match => match[1])));

const beforeIds = declared(before);
const afterIds = declared(after);
const removed = [...beforeIds].filter(id => !afterIds.has(id)).sort();
console.log('Removed IDs:', removed.join(', ') || '(none)');

const lines = after.split('\n');
for (const id of removed) {
    const pattern = new RegExp(`getElementById\\(['"]${id}['"]\\)|['"\`]#${id}\\b`);
    lines.forEach((line, index) => {
        if (pattern.test(line) && !/^\s*#/.test(line)) {
            console.log(`${index + 1}: [${id}] ${line.trim().slice(0, 170)}`);
        }
    });
}
