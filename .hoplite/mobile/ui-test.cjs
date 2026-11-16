#!/usr/bin/env node
'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const acorn = require('../animation-tools/node_modules/acorn');
const { chromium } = require('../animation-tools/node_modules/playwright');

const candidatePath = process.argv[2];
if (!candidatePath) {
  console.error('Usage: node .hoplite/mobile/ui-test.cjs <transformed-candidate-file>');
  process.exit(2);
}

function walk(node, visit) {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) {
    node.forEach(function (child) { walk(child, visit); });
    return;
  }
  if (typeof node.type === 'string') visit(node);
  Object.keys(node).forEach(function (key) {
    const value = node[key];
    if (value && typeof value === 'object') walk(value, visit);
  });
}

function namedFunctions(ast, name) {
  const found = [];
  walk(ast, function (node) {
    if (node.type === 'FunctionDeclaration' && node.id && node.id.name === name) {
      found.push(node);
    }
  });
  return found;
}

function keyName(property) {
  if (property.key.type === 'Identifier') return property.key.name;
  if (property.key.type === 'Literal') return String(property.key.value);
  return '';
}

function readEditor(source, filename) {
  const ast = acorn.parse(source, {
    ecmaVersion: 'latest',
    sourceType: 'script',
    allowHashBang: true
  });
  const editors = namedFunctions(ast, 'installATHRV26WalletEditor');
  assert.equal(editors.length, 1, 'candidate must contain one compact wallet editor');

  const bridges = namedFunctions(ast, 'createATHRV26WalletBridge');
  if (bridges.length === 1) {
    let bridgeObject = null;
    walk(bridges[0].body, function (node) {
      if (!bridgeObject && node.type === 'ReturnStatement'
        && node.argument && node.argument.type === 'ObjectExpression') {
        bridgeObject = node.argument;
      }
    });
    if (bridgeObject) {
      const properties = new Set(bridgeObject.properties.map(keyName));
      assert(properties.has('isReadOnly'), 'candidate bridge must expose session read-only state');
      assert(properties.has('getDisplayMode'), 'candidate bridge must expose the site display mode');
      assert(properties.has('getDisplayCurrency'), 'candidate bridge must expose the site display currency');
      assert(properties.has('isDisplayRateReady'), 'candidate bridge must expose local conversion readiness');
    }
  }

  const disclosures = [];
  walk(ast, function (node) {
    if (node.type === 'Literal' && typeof node.value === 'string'
      && node.value === 'LOCAL DEMO · NOT REAL FUNDS') disclosures.push(node);
  });
  assert(disclosures.length > 0, 'outer Tools panel must retain the local demo disclosure');
  const editor = editors[0];
  return source.slice(editor.start, editor.end);
}

const sourcePath = path.resolve(candidatePath);
const candidate = fs.readFileSync(sourcePath, 'utf8');
const editorSource = readEditor(candidate, sourcePath);
const screenshotPath = process.env.UI_TEST_SCREENSHOT
  ? path.resolve(process.env.UI_TEST_SCREENSHOT)
  : path.join(os.tmpdir(), 'athr-compact-wallet-ui.png');

async function run() {
  const executablePath = process.env.CHROME_PATH || '/usr/local/bin/google-chrome';
  const browser = await chromium.launch({
    executablePath: executablePath,
    headless: true,
    args: ['--no-sandbox']
  });
  const errors = [];
  try {
    const context = await browser.newContext({
      viewport: { width: 320, height: 740 },
      deviceScaleFactor: 1,
      isMobile: true,
      hasTouch: true
    });
    const page = await context.newPage();
    page.setDefaultTimeout(5000);
    page.on('pageerror', function (error) { errors.push(error.message); });
    page.on('dialog', function (dialog) { dialog.accept(); });
    await page.setContent(
      '<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"></head>' +
      '<body style="margin:0;min-height:100vh;background:#0b1220;color:#e2e8f0">' +
      '<main id="balance-ui" style="width:360px;max-height:80vh;backdrop-filter:blur(18px);background:#fff">' +
      '<header id="balance-ui-header"><strong id="balance-ui-title">Tools</strong></header>' +
      '<button id="athr-mobile-launcher" type="button" style="display:none">Open tools</button>' +
      '</main></body></html>'
    );
    await page.evaluate(function () {
      window.__viewportEvents = [];
      window.addEventListener('resize', function () {
        window.__viewportEvents.push({ width: innerWidth, height: innerHeight });
      });
      const extra = Array.from({ length: 88 }, function (_, index) {
        return 'X' + String(index).padStart(2, '0');
      });
      window.__wallet = {
        currency: 'BTC',
        displayMode: 'LOCAL',
        displayCurrency: 'INR',
        readOnly: false,
        balances: { btc: 0.12345678, eth: 0.00001234, usdt: 5 },
        rates: { BTC: 60000, ETH: 3000, USDT: 1, USDC: 1, USD: 1, INR: 0.0125, EUR: 1.08 },
        currencies: ['BTC', 'ETH', 'USDT', 'USDC', 'USD', 'INR', 'EUR'].concat(extra),
        fiatSetterCalls: 0,
        displayRateReady: true
      };
      window.__bridge = {
        currencies: window.__wallet.currencies,
        getBalances: function () { return Object.assign({}, window.__wallet.balances); },
        setBalance: function (code, amount) {
          window.__wallet.balances[code.toLowerCase()] = amount;
          if (window.__api) window.__api.render();
          return true;
        },
        clearBalances: function () {
          window.__wallet.balances = {};
          if (window.__api) window.__api.render();
          return true;
        },
        getCurrency: function () { return window.__wallet.currency; },
        setCurrency: function (code) {
          window.__wallet.currency = code;
          return code;
        },
        getRate: function (code) {
          return Number(window.__wallet.rates[String(code).toUpperCase()]) || 1;
        },
        getDisplayMode: function () { return window.__wallet.displayMode; },
        getDisplayCurrency: function () { return window.__wallet.displayCurrency; },
        isDisplayRateReady: function () { return window.__wallet.displayRateReady; },
        isReadOnly: function () { return window.__wallet.readOnly; },
        setFiatPreference: function () { window.__wallet.fiatSetterCalls++; },
        getStats: function () { return {}; },
        resetStats: function () {},
        mount: function (host) {
          document.getElementById('balance-ui-header').after(host);
          return true;
        },
        onOpen: function () {
          document.getElementById('balance-ui').style.display = 'block';
        }
      };
      window.__intervalCalls = 0;
      const originalSetInterval = window.setInterval;
      window.setInterval = function () {
        window.__intervalCalls++;
        return originalSetInterval.apply(window, arguments);
      };
    });
    await page.addScriptTag({ content: editorSource });
    await page.evaluate(function () {
      window.__api = installATHRV26WalletEditor(window.__bridge);
    });

    const launcher = page.locator('#sudo-wallet-launcher');
    assert.equal(await launcher.count(), 1, 'embedded editor should use the Tools panel launcher');
    assert.equal(await page.locator('#sudo-fab').count(), 0, 'embedded editor should not add another floating launcher');
    assert.match(await launcher.innerText(), /LOCAL DEMO · NOT REAL FUNDS/);
    assert.doesNotMatch(await launcher.innerText(), /Balance/, 'launcher should not repeat the editor heading');
    assert.equal(await page.locator('#sudo-balance-modal').count(), 0, 'editor content is created only when opened');
    assert.equal(await page.evaluate(function () { return window.__intervalCalls; }), 0, 'editor must not poll');

    const outerStyle = await page.locator('#balance-ui').evaluate(function (element) {
      return {
        width: element.getBoundingClientRect().width,
        filter: getComputedStyle(element).backdropFilter,
        animation: getComputedStyle(element, '::before').animationName
      };
    });
    assert(outerStyle.width <= 330, 'outer Tools panel must be compact on mobile');
    assert.equal(outerStyle.filter, 'none', 'outer panel should use solid styling');
    assert.equal(outerStyle.animation, 'none', 'outer panel should not shimmer');

    await launcher.click();
    const modal = page.locator('#sudo-balance-modal');
    await modal.waitFor({ state: 'visible' });
    assert.equal(await page.locator('#sudo-currency-input').inputValue(), '0.12345678');
    assert.equal(await page.locator('#sudo-usd-input').inputValue(), '7407.41');
    assert.equal(await page.locator('#sudo-currency-input').isVisible(), true);
    assert.equal(await page.locator('#sudo-usd-input').evaluate(function (element) {
      return element.readOnly;
    }), true, 'converted USD must remain a read-only display');
    assert.equal(await page.locator('#sudo-pref-fiat-select').count(), 0, 'editor must not add a fiat override');
    assert.match(await page.locator('#sudo-site-code').innerText(), /INR/);
    assert.equal(await page.locator('#sudo-currency-select option').count() >= 97, true);

    const modalBox = await modal.boundingBox();
    assert(modalBox && modalBox.width <= 330 && modalBox.x + modalBox.width <= 320,
      'wallet editor must fit a 320px mobile viewport');
    await page.screenshot({ path: screenshotPath });

    await page.evaluate(function () {
      window.__wallet.displayRateReady = false;
      window.__api.render();
    });
    assert.equal(await page.locator('#sudo-site-value').innerText(), 'Conversion unavailable',
      'a missing local fiat rate must not be presented as a valid conversion');
    assert.equal(await page.locator('#sudo-usd-input').inputValue(), '');
    await page.evaluate(function () {
      window.__wallet.displayRateReady = true;
      window.__api.render();
    });

    await page.locator('#sudo-currency-select').selectOption('ETH');
    assert.equal(await page.locator('#sudo-currency-input').inputValue(), '0.00001234',
      'legacy code should be able to dispatch a hidden native-select change');
    await page.locator('#sudo-currency-select').selectOption('BTC');
    assert.equal(await page.locator('#sudo-currency-input').inputValue(), '0.12345678');

    await page.locator('#sudo-picker-button').click();
    const listBox = await page.locator('#sudo-currency-options').boundingBox();
    assert(listBox && listBox.height <= 160, 'currency choices must stay in a bounded scroll area');
    await page.locator('#sudo-currency-search').fill('ETH');
    console.log('mobile input state: ' + JSON.stringify(await page.evaluate(function () {
      const input = document.querySelector('#athr-v26-wallet-host').shadowRoot.querySelector('#sudo-currency-search');
      return { width: innerWidth, height: innerHeight, events: window.__viewportEvents, font: getComputedStyle(input).fontSize, visual: visualViewport && { width: visualViewport.width, height: visualViewport.height, scale: visualViewport.scale } };
    })));
    assert.equal(await page.getByRole('option', { name: 'ETH' }).count(), 1);
    assert.equal(await page.getByRole('option').count(), 1, 'search should filter the currency list');
    await page.getByRole('option', { name: 'ETH' }).click();
    assert.equal(await page.locator('#sudo-currency-input').inputValue(), '0.00001234');

    await page.locator('#sudo-currency-input').fill('2.123456789');
    console.log('mobile amount state: ' + JSON.stringify(await page.evaluate(function () {
      const input = document.querySelector('#athr-v26-wallet-host').shadowRoot.querySelector('#sudo-currency-input');
      return { width: innerWidth, height: innerHeight, events: window.__viewportEvents, font: getComputedStyle(input).fontSize, visual: visualViewport && { width: visualViewport.width, height: visualViewport.height, scale: visualViewport.scale } };
    })));
    await page.locator('#sudo-set-btn').click();
    assert.equal(await page.evaluate(function () { return window.__wallet.balances.eth; }), 2.12345679,
      'applied balances should retain eight decimal places');
    assert.equal(await page.evaluate(function () { return window.__wallet.currency; }), 'ETH');
    assert.match(await page.locator('#sudo-site-value').innerText(), /₹/);

    await page.locator('#sudo-currency-input').fill('0.876543219');
    await page.evaluate(function () {
      window.__wallet.balances.usdt = 55;
      window.__wallet.displayMode = 'USD';
      window.__wallet.displayCurrency = 'USD';
      window.__api.render();
    });
    assert.equal(await page.locator('#sudo-currency-input').inputValue(), '0.876543219',
      'refresh should preserve an edited draft');
    assert.equal(await page.locator('#sudo-site-code').innerText(), 'USD',
      'conversion should follow the site display preference');
    assert.equal(await page.evaluate(function () { return window.__wallet.fiatSetterCalls; }), 0);

    await page.evaluate(function () {
      window.__wallet.readOnly = true;
      window.__api.render();
    });
    assert.equal(await page.locator('#sudo-currency-input').evaluate(function (element) {
      return element.readOnly;
    }), true, 'session balances should be read-only');
    assert.equal(await page.locator('#sudo-set-btn').isDisabled(), true);
    assert.equal(await page.locator('#sudo-clear-btn').isDisabled(), true);
    await page.evaluate(function () {
      window.__wallet.readOnly = false;
      window.__api.render();
    });
    assert.equal(await page.locator('#sudo-currency-input').evaluate(function (element) {
      return element.readOnly;
    }), false);
    await page.locator('#sudo-set-btn').click();
    assert.equal(await page.evaluate(function () { return window.__wallet.balances.eth; }), 0.87654322);

    await page.locator('#sudo-clear-btn').click();
    assert.equal(await page.evaluate(function () { return window.__wallet.balances.eth; }), 0,
      'selected wallet can be cleared');
    await page.locator('#sudo-clear-all').click();
    assert.deepEqual(await page.evaluate(function () { return window.__wallet.balances; }), {},
      'clear all should reset every local demo balance');

    await page.locator('#sudo-close-btn').click();
    await modal.waitFor({ state: 'hidden' });
    assert.equal(await modal.isVisible(), false, 'minimize should collapse the editor');
    assert.equal(await launcher.getAttribute('aria-expanded'), 'false');
    await page.evaluate(function () { window.__api.destroy(); });
    assert.equal(await page.locator('#athr-v26-wallet-host').count(), 0, 'destroy should remove the mounted editor');
    assert.equal(await page.locator('#athr-v26-wallet-outer-style').count(), 0,
      'destroy should remove its outer-panel override');

    await page.evaluate(function () {
      const standaloneBridge = Object.assign({}, window.__bridge);
      delete standaloneBridge.mount;
      delete standaloneBridge.onOpen;
      window.__standaloneApi = installATHRV26WalletEditor(standaloneBridge);
    });
    const standaloneFab = page.locator('#sudo-fab');
    const standaloneDisclosure = page.locator('.wallet-standalone-disclosure');
    assert.equal(await standaloneFab.count(), 1, 'fallback mode should keep one standalone launcher');
    assert.match(await standaloneDisclosure.innerText(), /LOCAL DEMO · NOT REAL FUNDS/,
      'standalone mode should keep the funding disclosure visible while collapsed');
    assert.equal(await page.locator('#sudo-balance-modal').count(), 0);
    console.log('standalone hit test: ' + JSON.stringify(await standaloneFab.evaluate(function (element) {
      const host = element.closest('#athr-v26-wallet-host');
      const row = element.parentElement;
      const box = element.getBoundingClientRect();
      return {
        viewport: {
          width: innerWidth,
          height: innerHeight,
          scrollY: scrollY,
          visual: visualViewport && { width: visualViewport.width, height: visualViewport.height, scale: visualViewport.scale },
          events: window.__viewportEvents
        },
        host: {
          pointerEvents: getComputedStyle(host).pointerEvents,
          position: getComputedStyle(host).position,
          right: getComputedStyle(host).right,
          bottom: getComputedStyle(host).bottom,
          box: host.getBoundingClientRect().toJSON()
        },
        row: { pointerEvents: getComputedStyle(row).pointerEvents, box: row.getBoundingClientRect().toJSON() },
        button: getComputedStyle(element).pointerEvents,
        box: { x: box.x, y: box.y, width: box.width, height: box.height },
        hit: document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)?.outerHTML
      };
    })));
    await standaloneFab.click();
    const standaloneModal = page.locator('#sudo-balance-modal');
    await standaloneModal.waitFor({ state: 'visible' });
    assert.equal(await standaloneDisclosure.isVisible(), true);
    await page.locator('#sudo-close-btn').click();
    await standaloneModal.waitFor({ state: 'hidden' });
    await page.evaluate(function () { window.__standaloneApi.destroy(); });
    assert.equal(await page.locator('#athr-v26-wallet-host').count(), 0);
    assert.deepEqual(errors, [], 'browser should produce no page errors');
    console.log('PASS compact mobile wallet UI, searchable currencies, site display preferences, read-only sessions, precision, draft refresh, clear actions, and destroy');
    console.log('Fresh mobile screenshot: ' + screenshotPath);
  } finally {
    await browser.close();
  }
}

run().catch(function (error) {
  console.error(error.stack || error);
  process.exitCode = 1;
});
