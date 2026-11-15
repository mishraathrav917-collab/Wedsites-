'use strict';
// Runs the realistic harness over a small configuration matrix and prints one summary line per run.
//   node .hoplite/rework/harness/run-matrix.cjs [script.user.js] [idle-ms]
// Full per-run reports land in .hoplite/rework/harness/out/<label>.txt|json
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const root = path.resolve(__dirname, '../../..');
const script = process.argv[2] || 'original-file-animation-fixed.user.js';
const idle = process.argv[3] || '0';
const out = path.join(__dirname, 'out');
const harness = path.join(__dirname, 'realistic.cjs');

const matrix = [
  ['m-range-real-order', ['--tiles=0,5,10,15,20,21,22,8,9']],
  ['m-select', ['--control=select']],
  ['m-predictor', ['--settings={"enablePredictor":true,"preDecideBombLocations":false}']],
  ['m-local-display', ['--settings={"displayAmountMode":"LOCAL"}']],
  ['m-crypto-display', ['--settings={"displayAmountMode":"CRYPTO"}']],
  ['m-big-funds', ['--fund=668758', '--bet=100000']],
  ['m-cpu6', ['--cpu=6']],
  ['m-mojibake', ['--mojibake']]
];
const only = process.env.ONLY ? process.env.ONLY.split(',') : null;

for (const [label, extra] of matrix) {
  if (only && !only.includes(label)) continue;
  const res = spawnSync('node', [harness, script, `--idle=${idle}`, '--caught', `--label=${label}`, ...extra], { cwd: root, encoding: 'utf8', timeout: 420000, maxBuffer: 1 << 26 });
  const text = (res.stdout || '') + (res.stderr || '');
  fs.writeFileSync(path.join(out, `${label}.txt`), text);
  const pick = re => (text.match(re) || [])[1] || '?';
  const notices = (text.match(/notice=YES/g) || []).length;
  console.log(`${label} | page errors: ${pick(/^page errors: (.*)$/m)} | steps with notice: ${notices} | thrown-in-userscript: ${pick(/exceptions thrown inside the userscript \(caught or not\): (.*)$/m)}`);
}
