'use strict';

const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const acorn = require('../animation-tools/node_modules/acorn');
const { chromium } = require('../animation-tools/node_modules/playwright');

const target = path.resolve(process.argv[2] || path.join(__dirname, 'baseline.user.js'));
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hoplite-mines-gameplay-'));
const patchedFile = path.join(tempDir, 'gameplay-patched.user.js');
const sourcePath = path.join(tempDir, 'gameplay-source.user.js');
const sourceInput = fs.readFileSync(target, 'utf8');
fs.writeFileSync(sourcePath, sourceInput);
if (!process.env.GAMEPLAY_ALREADY_PATCHED) {
const patch = spawnSync(process.execPath, [path.join(__dirname, 'gameplay-fix.cjs'), sourcePath], { encoding: 'utf8' });
if (patch.status !== 0) throw new Error(patch.stderr || patch.stdout || 'Gameplay patch failed');
}
fs.copyFileSync(sourcePath, patchedFile);

if (!process.env.GAMEPLAY_SKIP_EXISTING) {
  const existing = spawnSync(process.execPath, [path.join(__dirname, '../animation-tools/mines-gameplay.cjs'), patchedFile], {
    encoding: 'utf8', timeout: 120000
  });
  if (existing.status !== 0) throw new Error('Existing offline gameplay regressions failed:\n' + existing.stdout + existing.stderr);
  process.stdout.write(existing.stdout);
}

function instrument(source) {
  const ast = acorn.parse(source, { ecmaVersion: 'latest' });
  let finish = null;
  function walk(node) {
    if (!node || typeof node !== 'object') return;
    if (node.type === 'FunctionDeclaration' && node.id?.name === 'finishBetSession') {
      assert.equal(finish, null, 'Expected one finishBetSession declaration');
      finish = node;
    }
    for (const value of Object.values(node)) {
      if (Array.isArray(value)) value.forEach(walk);
      else if (value && typeof value === 'object') walk(value);
    }
  }
  walk(ast);
  assert(finish, 'finishBetSession was not found for the offline state probe');
  const hook = '\nwindow.__testGameplayState = () => ({ activeBetId: activeBetSession?.id ?? null, bombHit, cashoutProcessing });\n';
  return source.slice(0, finish.end) + hook + source.slice(finish.end);
}

const source = instrument(fs.readFileSync(patchedFile, 'utf8'));
const tileHtml = Array.from({ length: 25 }, (_, index) =>
  '<button type="button" class="tile idle" data-testid="game-tile-' + (index + 1) + '" data-game-tile-index="' + index + '" data-game-tile-status="idle" data-revealed="false" data-selected="false" aria-pressed="false"><div class="cover idle"></div></button>'
).join('');
const html = '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>' +
  'body{margin:12px;font:14px system-ui;color:#ecf3f9;background:#0f212e} [data-testid="game-mines-board"]{display:grid;grid-template-columns:repeat(5,58px);gap:6px;width:314px} button.tile{width:58px;height:58px} button[aria-pressed="true"]{background:#9b00ff}' +
  '</style></head><body><p>Offline local demo — no account or transactions</p><main data-testid="game-mines">' +
  '<input id="fake-bet-input" type="number" value="1"><label>Mines <input data-testid="mines-control" type="range" min="1" max="24" step="1" value="2"></label>' +
  '<button type="button" id="native-bet-original" data-testid="bet-button"><span data-ds-text="true">Bet</span></button>' +
  '<div data-testid="game-mines-board">' + tileHtml + '</div></main></body></html>';
const settings = {
  settingsVersion: 13, saveBalance: true, saveBetHistory: false, saveWithdrawalHistory: false, saveDepositHistory: false,
  enableFakeMines: true, enableFakeBalance: true, enableFakeWithdrawals: false, enableFakeDeposits: false,
  showBalanceCard: false, selectedBalanceCurrency: 'USDT', selectedWithdrawalCurrency: 'USDT', selectedDepositCurrency: 'USDT',
  displayAmountMode: 'USD', localCurrencyCode: 'USD', localCurrencySymbol: '$', localCurrencyRate: 1,
  localCurrencyRateCode: 'USD', preDecideBombLocations: true, locationEditorMode: 'gem',
  customGemLocations: [1, 4, 7, 0, 3, 5], customBombLocations: []
};

async function main() {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/usr/local/bin/google-chrome', headless: true, args: ['--no-sandbox'] });
  try {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
    const page = await context.newPage();
    const pageErrors = [];
    await page.on('pageerror', error => pageErrors.push(error.message));
    await page.route('**/*', async route => {
      if (route.request().isNavigationRequest()) await route.fulfill({ status: 200, contentType: 'text/html', body: html });
      else await route.abort();
    });
    await context.addInitScript(saved => {
      localStorage.clear();
      localStorage.setItem('stake_mines_settings_v1', JSON.stringify(saved.settings));
      localStorage.setItem('stake_mines_balance', '100');
    }, { settings });
    await context.addInitScript({ content: require('../animation-tools/userscript-test-env.cjs') });
    await page.goto('https://stake.ac/casino/games/mines');
    await page.evaluate(() => {
      window.__betArmed = false;
      window.__autoTileClicks = [];
      window.__nativeTileReplacements = 0;
      window.__nativeBetCalls = 0;
      window.__resultRerenders = 0;
      window.__nativeBetIdChanged = 0;
      window.__pageErrorEvents = [];
      window.addEventListener('error', event => window.__pageErrorEvents.push(event.message));
      document.addEventListener('click', event => {
        const tile = event.target.closest?.('button.tile');
        if (tile && window.__betArmed) window.__autoTileClicks.push(Number(tile.getAttribute('data-game-tile-index')));
        const bet = event.target.closest?.('button[data-testid="bet-button"]');
        if (bet && !bet.disabled) {
          window.__betArmed = true;
          setTimeout(() => {
            const live = document.querySelector('button[data-testid="bet-button"], button[data-testid="cashout-button"]');
            if (live) {
              const replacement = live.cloneNode(true);
              replacement.id = 'native-bet-rotated-after-click';
              replacement.setAttribute('data-native-bet-context', 'rotated');
              live.replaceWith(replacement);
              window.__nativeBetIdChanged++;
            }
          }, 0);
        }
      }, true);
      const main = document.querySelector('[data-testid="game-mines"]');
      main.addEventListener('click', event => {
        if (event.target.closest?.('button[data-testid="bet-button"]')) window.__nativeBetCalls++;
      });
      const grid = document.querySelector('[data-testid="game-mines-board"]');
      grid.addEventListener('click', event => {
        const tile = event.target.closest?.('button.tile');
        if (!tile) return;
        const replacement = tile.cloneNode(true);
        tile.replaceWith(replacement);
        window.__nativeTileReplacements++;
      });
      const selected = [1, 4, 7];
      for (const index of selected) {
        const tile = grid.querySelector('[data-game-tile-index="' + index + '"]');
        tile.setAttribute('data-selected', 'false');
        tile.setAttribute('aria-pressed', 'true');
      }
      new MutationObserver(records => {
        for (const record of records) {
          const tile = record.target;
          if (record.attributeName !== 'data-revealed' || tile.getAttribute('data-revealed') !== 'true' ||
              tile.getAttribute('data-game-tile-status') !== 'gem' || tile.getAttribute('data-native-rerendered') === 'true') continue;
          tile.setAttribute('data-native-rerendered', 'true');
          const replacement = tile.cloneNode(true);
          replacement.setAttribute('data-testid', 'game-tile-native-gem');
          tile.replaceWith(replacement);
          grid.appendChild(replacement);
          window.__resultRerenders++;
        }
      }).observe(document.documentElement, { subtree: true, attributes: true, attributeFilter: ['data-revealed'] });
    });
    await page.addScriptTag({ content: source });
    await page.waitForFunction(() => window.fakeMinesScriptActive === true, null, { timeout: 15000 });
    await page.locator('#fake-bet-input').fill('1');

    await page.evaluate(() => {
      const bet = document.querySelector('button[data-testid="bet-button"]');
      bet.disabled = true;
      bet.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }));
    });
    await page.waitForTimeout(100);
    assert.equal(await page.evaluate(() => window.__testGameplayState().activeBetId), null, 'A disabled native Bet must not start a local round');
    assert.deepEqual(await page.evaluate(() => window.__autoTileClicks), [], 'A disabled Bet must not trigger selected tiles');

    await page.evaluate(() => {
      const bet = document.querySelector('button[data-testid="bet-button"]');
      bet.disabled = false;
      bet.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }));
    });
    await page.waitForFunction(() => window.__testGameplayState().activeBetId !== null, null, { timeout: 5000 });
    await page.waitForFunction(() => window.__nativeBetIdChanged > 0, null, { timeout: 3000 });
    await page.waitForTimeout(3000);
    const results = await page.evaluate(() => ({
      clicks: window.__autoTileClicks,
      nativeTileReplacements: window.__nativeTileReplacements,
      resultRerenders: window.__resultRerenders,
      betIdChanged: window.__nativeBetIdChanged,
      activeBetId: window.__testGameplayState().activeBetId,
      nativeBetCalls: window.__nativeBetCalls,
      errors: window.__pageErrorEvents
    }));
    console.log('DEBUG_GAMEPLAY', JSON.stringify(results));
    assert.deepEqual(results.clicks.slice(0, 3), [1, 4, 7], 'Native ARIA-selected purple tiles must reveal in stable board order');
    assert.equal(results.nativeTileReplacements, 0, 'The userscript must own the tile click before delegated Svelte handlers replace the node');
    assert.equal(results.nativeBetCalls, 0, 'The userscript must keep local Bet clicks from reaching the native handler');
    assert(results.resultRerenders >= 1, 'The fixture must exercise a pending tile replaced after its result');
    assert(results.activeBetId, 'The same local round must remain active after the native Bet button ID changes');
    assert.deepEqual(results.errors, [], 'The realistic mobile fixture must not surface page runtime errors');
    assert.deepEqual(pageErrors, [], 'No Health-triggering uncaught runtime error should be raised');
    console.log('PASS native ARIA-selected purple tiles reveal sequentially through replaced Svelte-style nodes');
    console.log('PASS disabled native Bet does not start a local round; changed button identity does not cancel the active round');
    console.log('PASS realistic mobile fixture has no uncaught runtime errors or external requests');
    await context.close();
  } finally {
    await browser.close();
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
