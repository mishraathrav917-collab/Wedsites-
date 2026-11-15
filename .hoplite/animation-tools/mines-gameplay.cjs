const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const acorn = require('./node_modules/acorn');
const { chromium } = require('./node_modules/playwright');

const file = path.resolve(process.argv[2] || path.join(__dirname, '../../original-file-animation-fixed.user.js'));
const source = fs.readFileSync(file, 'utf8');
const ast = acorn.parse(source, { ecmaVersion: 'latest' });
let finishBetSessionNode = null;

function findFinishBetSession(node) {
  if (!node || typeof node !== 'object') return;
  if (node.type === 'FunctionDeclaration' && node.id?.name === 'finishBetSession') {
    assert.equal(finishBetSessionNode, null, 'Expected one finishBetSession declaration');
    finishBetSessionNode = node;
  }
  for (const value of Object.values(node)) {
    if (Array.isArray(value)) value.forEach(findFinishBetSession);
    else if (value && typeof value === 'object') findFinishBetSession(value);
  }
}

findFinishBetSession(ast);
assert(finishBetSessionNode, 'Could not find finishBetSession for round-cancellation test hook');
const sourceWithTestHook = source.slice(0, finishBetSessionNode.end) + `
    window.__testFinishLocalRound = finishBetSession;
    window.__testGameplayState = () => ({
        activeBetId: activeBetSession?.id ?? null,
        cashoutProcessing,
        autoCashoutInProgress,
        bombHit,
        balance: getCryptoBalance('USDT')
    });
` + source.slice(finishBetSessionNode.end);

const fixture = mines => `<!doctype html>
<html><head><meta charset="utf-8"><style>
  body { margin: 16px; font: 14px system-ui; color: #ecf3f9; background: #0f212e; }
  [data-testid="game-mines-board"] { display: grid; grid-template-columns: repeat(5, 60px); gap: 6px; width: 324px; height: 324px; }
  button.tile { width: 60px; height: 60px; padding: 0; }
</style></head><body>
  <p>Offline local demo — no account or transactions</p><main data-testid="game-mines">
    <input id="fake-bet-input" type="number" value="1">
    <label><span>Mines</span><input data-testid="mines-control" type="range" min="1" max="24" step="1" value="${mines}"></label>
    <label><span>Gems</span><input type="number" value="${25 - mines}"></label>
    <button type="button" data-testid="bet-button"><div data-loader-content="true"><span data-ds-text="true">Bet</span></div></button>
    <button type="button" data-testid="game-random-pick">Random pick</button>
    <div data-testid="game-mines-board">${Array.from({ length: 25 }, (_, index) =>
      `<button type="button" class="tile idle" data-testid="game-tile-${index + 1}" data-game-tile-index="${index}" data-game-tile-status="idle" data-revealed="false" data-selected="false"><div class="cover idle"></div></button>`
    ).join('')}</div>
  </main>
</body></html>`;

async function openGame(browser, { mines, safeIndices }) {
  const context = await browser.newContext({ viewport: { width: 1100, height: 900 } });
  const page = await context.newPage();
  const pageErrors = [];
  const blockedRequests = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  await page.route('**/*', async route => {
    if (route.request().isNavigationRequest()) {
      await route.fulfill({ status: 200, contentType: 'text/html', body: fixture(mines) });
    } else {
      blockedRequests.push(route.request().url());
      await route.abort();
    }
  });

  const settings = {
    settingsVersion: 13,
    saveBalance: true,
    saveBetHistory: false,
    saveWithdrawalHistory: false,
    saveDepositHistory: false,
    enableFakeMines: true,
    enableFakeBalance: true,
    enableFakeWithdrawals: false,
    enableFakeDeposits: false,
    showBalanceCard: false,
    selectedBalanceCurrency: 'USDT',
    selectedWithdrawalCurrency: 'USDT',
    selectedDepositCurrency: 'USDT',
    displayAmountMode: 'USD',
    localCurrencyCode: 'USD',
    localCurrencySymbol: '$',
    localCurrencyRate: 1,
    localCurrencyRateCode: 'USD',
    preDecideBombLocations: true,
    locationEditorMode: 'gem',
    customGemLocations: safeIndices,
    customBombLocations: []
  };
  await context.addInitScript(({ savedSettings }) => {
    localStorage.clear();
    localStorage.setItem('stake_mines_settings_v1', JSON.stringify(savedSettings));
    localStorage.setItem('stake_mines_balance', '100');
  }, { savedSettings: settings });

  await context.addInitScript({content:require('./userscript-test-env.cjs')});
  await page.goto('https://stake.ac/casino/games/mines');
  await page.evaluate(() => {
    window.__betStartedAt = 0;
    window.__autoTileClicks = [];
    window.__gemReveals = [];
    window.__cashoutEnableTransitions = [];
    window.__cancelAfterFirstGem = false;
    document.addEventListener('click', event => {
      if (!window.__betStartedAt) return;
      const tile = event.target.closest?.('button.tile');
      if (!tile) return;
      window.__autoTileClicks.push({
        index: Number(tile.getAttribute('data-game-tile-index')),
        time: performance.now()
      });
    }, true);
    new MutationObserver(records => {
      for (const record of records) {
        const tile = record.target;
        if (record.attributeName !== 'data-revealed' || tile.getAttribute('data-revealed') !== 'true' || tile.getAttribute('data-game-tile-status') !== 'gem') continue;
        if (window.__gemReveals.some(entry => entry.index === Number(tile.getAttribute('data-game-tile-index')))) continue;
        window.__gemReveals.push({ index: Number(tile.getAttribute('data-game-tile-index')), time: performance.now() });
        if (window.__cancelAfterFirstGem && window.__gemReveals.length === 1) {
          window.__cancelAfterFirstGem = false;
          window.__testFinishLocalRound();
        }
      }
    }).observe(document.documentElement, { subtree: true, attributes: true, attributeFilter: ['data-revealed'] });
  });
  await page.addScriptTag({ content: sourceWithTestHook });
  await page.waitForFunction(() => window.fakeMinesScriptActive === true, null, { timeout: 15000 });
  await page.locator('#fake-bet-input').fill('1');
  return { context, page, pageErrors, blockedRequests };
}

async function selectAndBet(page, indices) {
  for (const index of indices) {
    await page.locator(`button[data-testid="game-tile-${index + 1}"]`).evaluate(tile => tile.click());
    assert.equal(await page.locator(`button[data-testid="game-tile-${index + 1}"]`).getAttribute('data-selected'), 'true');
  }
  await page.evaluate(() => { window.__betStartedAt = performance.now(); });
  await page.locator('button[data-testid="bet-button"]').evaluate(button => button.click());
  await page.waitForFunction(() => window.__testGameplayState().activeBetId !== null, null, { timeout: 5000 });
  await page.waitForSelector('button[data-testid="cashout-button"]', { timeout: 5000 });
}

async function watchCashoutEnabling(page) {
  await page.evaluate(() => {
    const button = document.querySelector('button[data-testid="cashout-button"]');
    if (!button) throw new Error('Cashout control was not created after Bet');
    new MutationObserver(records => {
      for (let index = 0; index < records.length; index++) {
        const nextValue = records[index + 1]?.oldValue ?? button.getAttribute('data-test-action-enabled');
        if (records[index].oldValue !== 'true' && nextValue === 'true') {
          window.__cashoutEnableTransitions.push(performance.now());
        }
      }
    }).observe(button, { attributes: true, attributeOldValue: true, attributeFilter: ['data-test-action-enabled'] });
  });
}

async function assertFixtureClean(game) {
  assert.deepEqual(game.pageErrors, [], 'Offline gameplay fixture emitted an uncaught page error');
  await game.context.close();
}

async function main() {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH || '/usr/local/bin/google-chrome',
    headless: true,
    args: ['--no-sandbox']
  });
  try {
    {
      const game = await openGame(browser, { mines: 24, safeIndices: [0] });
      try {
        await selectAndBet(game.page, [0]);
        await watchCashoutEnabling(game.page);
        await game.page.waitForFunction(() => window.__cashoutEnableTransitions.length > 0, null, { timeout: 5000 });
        const state = await game.page.evaluate(() => ({
          clicks: window.__autoTileClicks,
          reveals: window.__gemReveals,
          transitions: window.__cashoutEnableTransitions
        }));
        assert.deepEqual(state.clicks.map(entry => entry.index), [0]);
        assert.deepEqual(state.reveals.map(entry => entry.index), [0]);
        assert(state.transitions.length > 0, 'Cashout should enable after a safe reveal, including the one-safe-tile case');
        console.log('PASS cashout enables after a safe reveal');
      } finally {
        await assertFixtureClean(game);
      }
    }

    {
      const game = await openGame(browser, { mines: 20, safeIndices: [20, 21, 22, 23, 24] });
      try {
        await selectAndBet(game.page, [20, 21, 22]);
        await game.page.waitForFunction(() => window.__autoTileClicks.length === 3 && window.__gemReveals.length === 3, null, { timeout: 7000 });
        const state = await game.page.evaluate(() => ({ clicks: window.__autoTileClicks, reveals: window.__gemReveals }));
        assert.deepEqual(state.clicks.map(entry => entry.index), [20, 21, 22]);
        for (let index = 0; index < 2; index++) {
          assert(state.clicks[index + 1].time - state.clicks[index].time >= 600, 'Auto-clicks must respect the gem reveal animation');
          assert(state.reveals[index].time < state.clicks[index + 1].time, 'Each gem must finish revealing before the next preselected click');
        }
        assert.equal(await game.page.locator('button[data-testid="cashout-button"]').getAttribute('data-test-action-enabled'), 'true');
        await game.page.setViewportSize({width:430,height:1040});
        await game.page.waitForTimeout(750);
        await game.page.screenshot({path:'.hoplite/artifacts/mines-cashout-sequential.png'});
        console.log('PASS preselected tiles reveal sequentially after the animation');
      } finally {
        await assertFixtureClean(game);
      }
    }

    {
      const game = await openGame(browser, { mines: 20, safeIndices: [20, 21, 22, 23, 24] });
      try {
        await selectAndBet(game.page, [20, 21, 22]);
        await game.page.evaluate(() => { window.__cancelAfterFirstGem = true; });
        await game.page.waitForFunction(() => window.__gemReveals.length === 1 && window.__testGameplayState().activeBetId === null, null, { timeout: 5000 });
        await game.page.waitForTimeout(850);
        const state = await game.page.evaluate(() => ({ clicks: window.__autoTileClicks, gameplay: window.__testGameplayState() }));
        assert.deepEqual(state.clicks.map(entry => entry.index), [20], 'A canceled round must not continue its queued clicks');
        assert.equal(state.gameplay.activeBetId, null);
        console.log('PASS round cancellation clears pending preselected clicks');
      } finally {
        await assertFixtureClean(game);
      }
    }

    {
      const game = await openGame(browser, { mines: 20, safeIndices: [20, 21, 22, 23, 24] });
      try {
        await selectAndBet(game.page, [20, 21, 22]);
        await game.page.evaluate(() => {
          const button = document.querySelector('button[data-testid="cashout-button"]');
          window.__testCashoutClicked = false;
          new MutationObserver(() => {
            if (button.getAttribute('data-test-action-enabled') === 'true' && !window.__testCashoutClicked) {
              window.__testCashoutClicked = true;
              button.click();
            }
          }).observe(button, { attributes: true, attributeFilter: ['data-test-action-enabled'] });
        });
        await game.page.waitForFunction(() => window.__testCashoutClicked && window.__testGameplayState().cashoutProcessing, null, { timeout: 5000 });
        await game.page.waitForTimeout(850);
        const state = await game.page.evaluate(() => window.__autoTileClicks.map(entry => entry.index));
        assert.deepEqual(state, [20], 'Cashout must stop the remaining preselected clicks');
        assert(Math.abs((await game.page.evaluate(()=>window.__testGameplayState().balance))-103.95)<1e-8,'Cashout must credit exactly one 4.95× payout to the shared balance after the $1 debit');
        console.log('PASS cashout stops remaining selections and credits one payout to the shared wallet');
      } finally {
        await assertFixtureClean(game);
      }
    }

    {
      const game = await openGame(browser, { mines: 20, safeIndices: [20, 21, 22, 23, 24] });
      try {
        await selectAndBet(game.page, [20, 0, 21]);
        await game.page.waitForFunction(() => window.__testGameplayState().bombHit, null, { timeout: 5000 });
        await game.page.waitForTimeout(850);
        const state = await game.page.evaluate(() => ({
          clicks: window.__autoTileClicks.map(entry => entry.index),
          gameplay: window.__testGameplayState()
        }));
        assert.deepEqual(state.clicks, [20, 0], 'A bomb must stop the remaining preselected clicks');
        assert(state.gameplay.bombHit || state.gameplay.activeBetId === null, 'Bomb hit must stop or settle the round');
        console.log('PASS bomb hit stops the remaining preselected clicks');
      } finally {
        await assertFixtureClean(game);
      }
    }
  } finally {
    await browser.close();
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
