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

function findClickHandler(marker, label) {
  const ast = parse();
  const handlers = [];
  walk(ast, node => {
    if (node.type !== 'CallExpression' || node.callee?.type !== 'MemberExpression' ||
        node.callee.object?.name !== 'document' || node.callee.property?.name !== 'addEventListener' ||
        node.arguments[0]?.value !== 'click' || !node.arguments[1]) return;
    const callback = node.arguments[1];
    if (source.slice(callback.start, callback.end).includes(marker)) handlers.push({ call: node, callback });
  });
  if (handlers.length !== 1) throw new Error('Expected one ' + label + ' handler; found ' + handlers.length);
  return handlers[0];
}

function setHandlerCapture(marker, label) {
  const { call, callback } = findClickHandler(marker, label);
  if (call.arguments.length === 3 && call.arguments[2].type === 'Literal' && call.arguments[2].value === true) return;
  if (call.arguments.length !== 2) throw new Error(label + ' handler has unexpected listener options');
  source = source.slice(0, callback.end) + ', true' + source.slice(callback.end);
}

function guardDisabledBet() {
  const { callback } = findClickHandler('const betButton = e.target.closest(BET_BUTTON_SELECTOR);', 'Bet button');
  let body = source.slice(callback.start, callback.end);
  if (body.includes('betButton.disabled ||')) return;
  const anchor = '        if (!betButton) return;';
  if (!body.includes(anchor)) throw new Error('Could not locate the Bet button validation point');
  const guard = `${anchor}

        if (betButton.disabled || betButton.getAttribute('aria-disabled') === 'true' ||
            betButton.getAttribute('data-bet-disabled') === 'true' ||
            betButton.getAttribute('data-test-action-enabled') === 'false') {
            if (settings.enableFakeMines) {
                e.preventDefault();
                e.stopPropagation();
                e.stopImmediatePropagation();
            }
            return;
        }`;
  body = body.replace(anchor, guard);
  source = source.slice(0, callback.start) + body + source.slice(callback.end);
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

function stabilizeTileIndices() {
  const tileHandler = findClickHandler("const clickedTile = e.target.closest('button.tile');", 'Mines tile');
  let tileBody = source.slice(tileHandler.callback.start, tileHandler.callback.end);
  const oldClickedIndex = 'const clickedTileIndex = allTiles.indexOf(clickedTile);';
  const newClickedIndex = 'const clickedTileIndex = getATHRMainGridTileIndex(clickedTile, allTiles);';
  if (tileBody.includes(oldClickedIndex)) {
    tileBody = tileBody.replace(oldClickedIndex, newClickedIndex);
    source = source.slice(0, tileHandler.callback.start) + tileBody + source.slice(tileHandler.callback.end);
  } else if (!tileBody.includes(newClickedIndex) && !tileBody.includes('const clickedTileIndex = getATHRTileIndex(clickedTile);')) {
    throw new Error('Could not locate the active-round tile index lookup');
  }
  tileBody = null;

  const idleIndex = 'const idleIndex = allTilesNow.indexOf(clickedTile);';
  if (source.includes(idleIndex)) source = source.replace(idleIndex, 'const idleIndex = getATHRMainGridTileIndex(clickedTile, allTilesNow);');

  const betHandler = findClickHandler('const betButton = e.target.closest(BET_BUTTON_SELECTOR);', 'Bet button');
  let betBody = source.slice(betHandler.callback.start, betHandler.callback.end);
  const oldLoop = 'currentGridTiles.forEach((tile, idx) => {';
  const newLoop = 'currentGridTiles.forEach(tile => {\n                const idx = getATHRMainGridTileIndex(tile, currentGridTiles);';
  const expandedState = "tile.classList.contains('selected') || tile.getAttribute('data-selected') === 'true'" +
    " || tile.getAttribute('aria-pressed') === 'true' || tile.getAttribute('aria-selected') === 'true'" +
    " || tile.getAttribute('aria-checked') === 'true' || tile.getAttribute('data-state') === 'checked'";
  if (betBody.includes(oldLoop)) {
    betBody = betBody.replace(oldLoop, newLoop);
    const stateCondition = 'if (' + expandedState + ')';
    if (!betBody.includes(stateCondition)) throw new Error('Could not locate preselected tile capture predicate');
    betBody = betBody.replace(stateCondition, 'if (idx >= 0 && (' + expandedState + '))');
    source = source.slice(0, betHandler.callback.start) + betBody + source.slice(betHandler.callback.end);
  } else if (!betBody.includes('getATHRMainGridTileIndex(tile, currentGridTiles)')) {
    throw new Error('Could not locate the native preselected tile capture loop');
  }

  const ast = parse();
  const functions = [];
  walk(ast, node => {
    if (node.type === 'FunctionDeclaration' && node.id?.name === 'startATHRPreselectedTileReveal') functions.push(node);
  });
  if (functions.length !== 1) throw new Error('Expected one startATHRPreselectedTileReveal function; found ' + functions.length);
  const queueNode = functions[0];
  let queue = source.slice(queueNode.start, queueNode.end);
  const oldPending = 'const pending = tiles[pendingIndex];';
  const oldTile = 'const tile = tiles[index];';
  const newPending = 'const pending = getATHRMainGridTileByIndex(pendingIndex, tiles);';
  const newTile = 'const tile = getATHRMainGridTileByIndex(index, tiles);';
  if (queue.includes(oldPending) && queue.includes(oldTile)) {
    queue = queue.replace(oldPending, newPending).replace(oldTile, newTile);
    source = source.slice(0, queueNode.start) + queue + source.slice(queueNode.end);
  } else if (!queue.includes(newPending) || !queue.includes(newTile)) {
    throw new Error('Could not locate the queue tile lookup sites');
  }

  if (!source.includes('function getATHRMainGridTileIndex(')) {
    const helper = `    function getATHRMainGridTileIndex(tile, tiles = getATHRMainGridTiles()) {
        if (!tile) return -1;
        const explicitIndex = tile.getAttribute('data-game-tile-index');
        if (explicitIndex !== null && /^\\d+$/.test(explicitIndex)) return Number(explicitIndex);
        const testId = String(tile.getAttribute('data-testid') || '').match(/^game-tile-(\\d+)$/);
        if (testId) return Number(testId[1]) - 1;
        return tiles.indexOf(tile);
    }

    function getATHRMainGridTileByIndex(index, tiles = getATHRMainGridTiles()) {
        if (!Number.isInteger(index) || index < 0 || index >= 25) return null;
        const stableMatch = tiles.find(tile => getATHRMainGridTileIndex(tile, tiles) === index);
        return stableMatch || tiles[index] || null;
    }

`;
    source = source.slice(0, queueNode.start) + helper + source.slice(queueNode.start);
  } else if (!source.includes('function getATHRMainGridTileByIndex(')) {
    throw new Error('Tile index helper is incomplete');
  }
}

// Intercept fake-mode events before Svelte can replace their targets or receive a local Bet.
guardDisabledBet();
setHandlerCapture('const betButton = e.target.closest(BET_BUTTON_SELECTOR);', 'Bet button');
setHandlerCapture("const clickedTile = e.target.closest('button.tile');", 'Mines tile');
includeNativeSelectionState();
stabilizeTileIndices();
parse();
fs.writeFileSync(target, source);
console.log('Patched Mines gameplay handlers: ' + target);
