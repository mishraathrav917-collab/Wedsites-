'use strict';

const fs = require('node:fs');
const path = require('node:path');
const acorn = require('../animation-tools/node_modules/acorn');

const target = path.resolve(process.argv[2] || path.join(__dirname, 'baseline.user.js'));
let source = fs.readFileSync(target, 'utf8');

function walk(node, visit) {
  if (!node || typeof node !== 'object') return;
  visit(node);
  for (const value of Object.values(node)) {
    if (Array.isArray(value)) value.forEach(child => walk(child, visit));
    else if (value && typeof value === 'object') walk(value, visit);
  }
}

function parse() {
  return acorn.parse(source, { ecmaVersion: 'latest' });
}

function setTileHandlerCapture() {
  const ast = parse();
  const handlers = [];
  walk(ast, node => {
    if (node.type !== 'CallExpression' || node.callee?.type !== 'MemberExpression' ||
        node.callee.object?.name !== 'document' || node.callee.property?.name !== 'addEventListener' ||
        node.arguments[0]?.value !== 'click' || !node.arguments[1]) return;
    const handler = source.slice(node.arguments[1].start, node.arguments[1].end);
    if (handler.includes("const clickedTile = e.target.closest('button.tile');")) handlers.push(node);
  });
  if (handlers.length !== 1) throw new Error('Expected exactly one delegated Mines tile click handler; found ' + handlers.length);
  const call = handlers[0];
  if (call.arguments.length === 3 && call.arguments[2].type === 'Literal' && call.arguments[2].value === true) return;
  if (call.arguments.length !== 2) throw new Error('Tile click handler has unexpected listener options');
  const at = call.arguments[1].end;
  source = source.slice(0, at) + ', true' + source.slice(at);
}

function includeNativeSelectionState() {
  const oldState = "tile.classList.contains('selected') || tile.getAttribute('data-selected') === 'true'";
  const newState = oldState +
    " || tile.getAttribute('aria-pressed') === 'true' || tile.getAttribute('aria-selected') === 'true'" +
    " || tile.getAttribute('aria-checked') === 'true' || tile.getAttribute('data-state') === 'checked'";
  if (source.includes(newState)) return;
  if (!source.includes(oldState)) throw new Error('Could not locate the purple-tile selection predicate');
  source = source.replaceAll(oldState, newState);
}

function useStableTileIdentity() {
  const ast = parse();
  const functions = [];
  walk(ast, node => {
    if (node.type === 'FunctionDeclaration' && node.id?.name === 'startATHRPreselectedTileReveal') functions.push(node);
  });
  if (functions.length !== 1) throw new Error('Expected one startATHRPreselectedTileReveal function; found ' + functions.length);
  const node = functions[0];
  let body = source.slice(node.start, node.end);
  const oldPending = 'const pending = tiles[pendingIndex];';
  const oldTile = 'const tile = tiles[index];';
  const newPending = 'const pending = getATHRMainGridTileByIndex(pendingIndex, tiles);';
  const newTile = 'const tile = getATHRMainGridTileByIndex(index, tiles);';
  if (body.includes(oldPending) && body.includes(oldTile)) {
    body = body.replace(oldPending, newPending).replace(oldTile, newTile);
    source = source.slice(0, node.start) + body + source.slice(node.end);
  } else if (!body.includes(newPending) || !body.includes(newTile)) {
    throw new Error('Could not locate the queue tile lookup sites');
  }

  if (!source.includes('function getATHRMainGridTileByIndex(')) {
    const helper = `    function getATHRMainGridTileByIndex(index, tiles = getATHRMainGridTiles()) {
        if (!Number.isInteger(index) || index < 0 || index >= 25) return null;
        const stableMatch = tiles.find(tile => {
            const explicitIndex = tile.getAttribute('data-game-tile-index');
            if (explicitIndex !== null && /^\\d+$/.test(explicitIndex)) return Number(explicitIndex) === index;
            const testId = String(tile.getAttribute('data-testid') || '').match(/^game-tile-(\\d+)$/);
            return !!testId && Number(testId[1]) === index + 1;
        });
        return stableMatch || tiles[index] || null;
    }

`;
    source = source.slice(0, node.start) + helper + source.slice(node.start);
  }
}

setTileHandlerCapture();
includeNativeSelectionState();
useStableTileIdentity();
parse();
fs.writeFileSync(target, source);
console.log('Patched Mines gameplay handlers: ' + target);
