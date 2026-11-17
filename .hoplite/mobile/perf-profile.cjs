'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('../animation-tools/node_modules/playwright');
const GM_SHIM = require('../animation-tools/userscript-test-env.cjs');
const { PAGE_URL, SCRIPT_URL, pageHtml } = require('../rework/harness/page-fixture.cjs');

const args = process.argv.slice(2);
const flag = (name, fallback) => {
  const item = args.find(value => value === '--' + name || value.startsWith('--' + name + '='));
  if (!item) return fallback;
  return item.includes('=') ? item.slice(item.indexOf('=') + 1) : true;
};
const scriptArg = args.find(value => !value.startsWith('--'));
const scriptPath = path.resolve(scriptArg || path.join(__dirname, '../../original-file-animation-fixed.user.js'));
const durationMs = Math.max(1000, Math.min(15000, Number(flag('duration', 15000)) || 15000));
const cpuRate = Math.max(1, Math.min(8, Number(flag('cpu', 4)) || 4));
const scenario = String(flag('scenario', 'bet'));
const instrumentation = String(flag('instrument', 'on')).toLowerCase() !== 'off';
const route = String(flag('route', new URL(PAGE_URL).pathname));
if (!['idle', 'tiles', 'bet'].includes(scenario)) throw new Error('--scenario must be idle, tiles, or bet');
if (!fs.existsSync(scriptPath)) throw new Error('Script not found: ' + scriptPath);

function installMobilePerf() {
  if (window.__mobilePerf) return;
  const now = performance.now.bind(performance);
  const maxGroups = 120;
  const timerGroups = { interval: new Map(), timeout: new Map(), raf: new Map() };
  const activeTimers = { interval: new Map(), timeout: new Map(), raf: new Map() };
  const queryGroups = new Map();
  const layoutGroups = new Map();
  const observerStats = [];
  const observerInfo = new WeakMap();
  const domWritesByKind = Object.create(null);
  const mutationStats = { records: 0, addedNodes: 0, removedNodes: 0, childList: 0, attributes: 0, characterData: 0, attributeNames: Object.create(null) };
  const longTaskStats = { count: 0, durationMs: 0, maxMs: 0 };
  let writeSerial = 0;
  let lastLayoutWriteSerial = 0;
  let activeObserver = null;

  function sourceSite() {
    const frames = String(new Error().stack || '').split('\n').filter(line => line.includes('userscript.html'));
    for (const frame of frames) {
      const match = frame.match(/:(\d+):(\d+)\)?\s*$/);
      if (match && Number(match[1]) > 120) return 'userscript:' + match[1] + ':' + match[2];
    }
    return 'userscript:unknown';
  }
  function group(map, key, initial) {
    let item = map.get(key);
    if (!item && map.size >= maxGroups) {
      key = '[other]';
      item = map.get(key);
    }
    if (!item) {
      item = Object.assign({}, initial);
      map.set(key, item);
    }
    return item;
  }
  function addTime(item, elapsed) {
    item.durationMs += elapsed;
    item.maxMs = Math.max(item.maxMs, elapsed);
  }
  function wrapTimer(kind, setName, clearName) {
    const originalSet = window[setName];
    const originalClear = window[clearName];
    if (typeof originalSet !== 'function' || typeof originalClear !== 'function') return;
    const active = activeTimers[kind];
    window[setName] = function (callback, delay) {
      const callbackName = typeof callback === 'function' && callback.name ? callback.name : 'anonymous';
      const ms = Number(delay) || 0;
      const key = sourceSite() + ' | ' + callbackName + ' | ' + ms + 'ms';
      const item = group(timerGroups[kind], key, { created: 0, fired: 0, active: 0, callbackMs: 0, maxCallbackMs: 0 });
      item.created += 1;
      const callArgs = Array.prototype.slice.call(arguments);
      let id;
      if (typeof callback === 'function') {
        callArgs[0] = function () {
          if (kind !== 'interval') {
            active.delete(id);
            item.active = Math.max(0, item.active - 1);
          }
          item.fired += 1;
          const started = now();
          try {
            return callback.apply(this, arguments);
          } finally {
            const elapsed = now() - started;
            item.callbackMs += elapsed;
            item.maxCallbackMs = Math.max(item.maxCallbackMs, elapsed);
          }
        };
      }
      id = originalSet.apply(this, callArgs);
      active.set(id, item);
      item.active += 1;
      return id;
    };
    window[clearName] = function (id) {
      const item = active.get(id);
      if (item) {
        active.delete(id);
        item.active = Math.max(0, item.active - 1);
      }
      return originalClear.apply(this, arguments);
    };
  }
  wrapTimer('interval', 'setInterval', 'clearInterval');
  wrapTimer('timeout', 'setTimeout', 'clearTimeout');

  const originalRaf = window.requestAnimationFrame;
  const originalCancelRaf = window.cancelAnimationFrame;
  if (typeof originalRaf === 'function' && typeof originalCancelRaf === 'function') {
    const rafSites = new WeakMap();
    window.requestAnimationFrame = function (callback) {
      let site = rafSites.get(callback);
      if (!site) {
        site = sourceSite();
        if (typeof callback === 'function') rafSites.set(callback, site);
      }
      const callbackName = callback && callback.name ? callback.name : 'anonymous';
      const item = group(timerGroups.raf, site + ' | ' + callbackName, { created: 0, fired: 0, active: 0, callbackMs: 0, maxCallbackMs: 0 });
      item.created += 1;
      let id;
      id = originalRaf.call(this, function () {
        activeTimers.raf.delete(id);
        item.active = Math.max(0, item.active - 1);
        item.fired += 1;
        const started = now();
        try {
          return callback.apply(this, arguments);
        } finally {
          const elapsed = now() - started;
          item.callbackMs += elapsed;
          item.maxCallbackMs = Math.max(item.maxCallbackMs, elapsed);
        }
      });
      activeTimers.raf.set(id, item);
      item.active += 1;
      return id;
    };
    window.cancelAnimationFrame = function (id) {
      const item = activeTimers.raf.get(id);
      if (item) {
        activeTimers.raf.delete(id);
        item.active = Math.max(0, item.active - 1);
      }
      return originalCancelRaf.apply(this, arguments);
    };
  }

  function wrapQuery(proto, name) {
    if (!proto || typeof proto[name] !== 'function') return;
    const original = proto[name];
    proto[name] = function (selector) {
      const root = this === document ? 'document' : this === document.documentElement ? 'html' : this === document.body ? 'body' : this && this.nodeType === 11 ? 'fragment' : 'element';
      const query = String(selector || '');
      const key = name + '|' + root + '|' + query.slice(0, 120);
      const item = queryGroups.get(key) || group(queryGroups, key, { calls: 0, durationMs: 0, maxMs: 0, resultCount: 0, site: sourceSite() });
      const started = now();
      let result;
      try {
        result = original.apply(this, arguments);
        if (result && typeof result.length === 'number') item.resultCount += result.length;
        else if (result) item.resultCount += 1;
        return result;
      } finally {
        const elapsed = now() - started;
        item.calls += 1;
        addTime(item, elapsed);
      }
    };
  }
  [Document.prototype, Element.prototype, DocumentFragment.prototype].forEach(proto => {
    wrapQuery(proto, 'querySelector');
    wrapQuery(proto, 'querySelectorAll');
    ['getElementsByClassName', 'getElementsByTagName', 'getElementsByName'].forEach(name => wrapQuery(proto, name));
  });

  function recordLayout(name, elapsed, site) {
    const item = group(layoutGroups, name + '|' + site, { calls: 0, durationMs: 0, maxMs: 0, trackedWriteThenRead: 0 });
    item.calls += 1;
    addTime(item, elapsed);
    if (writeSerial > lastLayoutWriteSerial) {
      item.trackedWriteThenRead += 1;
      lastLayoutWriteSerial = writeSerial;
    }
  }
  function wrapLayoutMethod(proto, name) {
    if (!proto || typeof proto[name] !== 'function') return;
    const original = proto[name];
    proto[name] = function () {
      const site = sourceSite();
      const started = now();
      try {
        return original.apply(this, arguments);
      } finally {
        recordLayout(name, now() - started, site);
      }
    };
  }
  wrapLayoutMethod(Element.prototype, 'getBoundingClientRect');
  const originalComputedStyle = window.getComputedStyle;
  if (typeof originalComputedStyle === 'function') {
    window.getComputedStyle = function () {
      const site = sourceSite();
      const started = now();
      try {
        return originalComputedStyle.apply(this, arguments);
      } finally {
        recordLayout('getComputedStyle', now() - started, site);
      }
    };
  }
  ['offsetWidth', 'offsetHeight', 'offsetTop', 'offsetLeft', 'clientWidth', 'clientHeight', 'scrollWidth', 'scrollHeight'].forEach(name => {
    [HTMLElement.prototype, Element.prototype].forEach(proto => {
      const descriptor = Object.getOwnPropertyDescriptor(proto, name);
      if (!descriptor || typeof descriptor.get !== 'function' || !descriptor.configurable) return;
      try {
        Object.defineProperty(proto, name, Object.assign({}, descriptor, {
          get: function () {
            const site = sourceSite();
            const started = now();
            try {
              return descriptor.get.call(this);
            } finally {
              recordLayout(name, now() - started, site);
            }
          }
        }));
      } catch (_) {}
    });
  });

  function noteWrite(kind) {
    writeSerial += 1;
    domWritesByKind[kind] = (domWritesByKind[kind] || 0) + 1;
    if (activeObserver) activeObserver.callbackWriteCalls += 1;
  }
  function wrapWrite(proto, name, kind) {
    if (!proto || typeof proto[name] !== 'function') return;
    const original = proto[name];
    try {
      proto[name] = function () {
        noteWrite(kind);
        return original.apply(this, arguments);
      };
    } catch (_) {}
  }
  function wrapSetter(proto, name, kind) {
    if (!proto) return;
    const descriptor = Object.getOwnPropertyDescriptor(proto, name);
    if (!descriptor || typeof descriptor.set !== 'function' || !descriptor.configurable) return;
    try {
      Object.defineProperty(proto, name, Object.assign({}, descriptor, {
        set: function (value) {
          noteWrite(kind);
          return descriptor.set.call(this, value);
        }
      }));
    } catch (_) {}
  }
  ['appendChild', 'insertBefore', 'replaceChild', 'removeChild'].forEach(name => wrapWrite(Node.prototype, name, 'node.' + name));
  ['setAttribute', 'removeAttribute', 'toggleAttribute', 'insertAdjacentHTML', 'insertAdjacentElement', 'replaceChildren', 'remove'].forEach(name => wrapWrite(Element.prototype, name, 'element.' + name));
  ['add', 'remove', 'toggle', 'replace'].forEach(name => wrapWrite(DOMTokenList.prototype, name, 'classList.' + name));
  wrapWrite(CSSStyleDeclaration.prototype, 'setProperty', 'style.setProperty');
  wrapSetter(Node.prototype, 'textContent', 'node.textContent');
  wrapSetter(Element.prototype, 'innerHTML', 'element.innerHTML');
  wrapSetter(Element.prototype, 'outerHTML', 'element.outerHTML');

  const NativeMutationObserver = window.MutationObserver;
  if (typeof NativeMutationObserver === 'function') {
    const nativeObserve = NativeMutationObserver.prototype.observe;
    NativeMutationObserver.prototype.observe = function (target, options) {
      const info = observerInfo.get(this);
      if (info) {
        info.observeCalls += 1;
        info.targets[target && target.nodeType === 9 ? 'document' : target && target.id ? '#' + target.id : target && target.nodeName ? String(target.nodeName).toLowerCase() : 'other'] =
          (info.targets[target && target.nodeType === 9 ? 'document' : target && target.id ? '#' + target.id : target && target.nodeName ? String(target.nodeName).toLowerCase() : 'other'] || 0) + 1;
      }
      return nativeObserve.apply(this, arguments);
    };
    function InstrumentedMutationObserver(callback) {
      const info = { site: sourceSite(), created: 1, observeCalls: 0, callbacks: 0, records: 0, callbackMs: 0, callbackWriteCalls: 0, writeCallbacks: 0, writeFollowups: 0, pendingWrite: false, targets: Object.create(null) };
      observerStats.push(info);
      const wrapped = function (records, observer) {
        if (info.pendingWrite) {
          info.writeFollowups += 1;
          info.pendingWrite = false;
        }
        info.callbacks += 1;
        info.records += records.length;
        const beforeWrites = info.callbackWriteCalls;
        const previous = activeObserver;
        activeObserver = info;
        const started = now();
        try {
          return callback.call(this, records, observer);
        } finally {
          info.callbackMs += now() - started;
          if (info.callbackWriteCalls > beforeWrites) {
            info.writeCallbacks += 1;
            info.pendingWrite = true;
          }
          activeObserver = previous;
        }
      };
      const observer = new NativeMutationObserver(wrapped);
      observerInfo.set(observer, info);
      return observer;
    }
    InstrumentedMutationObserver.prototype = NativeMutationObserver.prototype;
    Object.setPrototypeOf(InstrumentedMutationObserver, NativeMutationObserver);
    window.MutationObserver = InstrumentedMutationObserver;

    const monitor = new NativeMutationObserver(records => {
      mutationStats.records += records.length;
      for (const record of records) {
        if (record.type === 'childList') {
          mutationStats.childList += 1;
          mutationStats.addedNodes += record.addedNodes.length;
          mutationStats.removedNodes += record.removedNodes.length;
        } else if (record.type === 'attributes') {
          mutationStats.attributes += 1;
          const name = record.attributeName || 'unknown';
          mutationStats.attributeNames[name] = (mutationStats.attributeNames[name] || 0) + 1;
        } else if (record.type === 'characterData') {
          mutationStats.characterData += 1;
        }
      }
    });
    monitor.observe(document, { childList: true, subtree: true, attributes: true, characterData: true });
  }

  try {
    new PerformanceObserver(list => {
      for (const entry of list.getEntries()) {
        longTaskStats.count += 1;
        longTaskStats.durationMs += entry.duration;
        longTaskStats.maxMs = Math.max(longTaskStats.maxMs, entry.duration);
      }
    }).observe({ entryTypes: ['longtask'] });
  } catch (_) {}

  function mapSnapshot(map) {
    const result = Object.create(null);
    for (const [key, value] of map) result[key] = Object.assign({}, value);
    return result;
  }
  function timerSnapshot(kind) {
    const groups = mapSnapshot(timerGroups[kind]);
    let created = 0, fired = 0, active = 0, callbackMs = 0, maxCallbackMs = 0;
    for (const item of Object.values(groups)) {
      created += item.created;
      fired += item.fired;
      active += item.active;
      callbackMs += item.callbackMs;
      maxCallbackMs = Math.max(maxCallbackMs, item.maxCallbackMs);
    }
    return { created, fired, active, callbackMs, maxCallbackMs, bySite: groups };
  }
  function sumGroups(map, fields) {
    const groups = mapSnapshot(map), totals = {};
    for (const field of fields) totals[field] = 0;
    for (const item of Object.values(groups)) for (const field of fields) totals[field] += item[field] || 0;
    return Object.assign(totals, { bySite: groups });
  }
  const nativeDocumentQueryAll = Document.prototype.querySelectorAll;
  function animationState() {
    const animations = typeof document.getAnimations === 'function' ? document.getAnimations() : [];
    return {
      activeWebAnimations: animations.filter(item => item.playState === 'running').length,
      totalWebAnimations: animations.length,
      lottieHosts: nativeDocumentQueryAll.call(document, '.athr-original-lottie-host').length,
      svgs: nativeDocumentQueryAll.call(document, 'svg').length,
      lottieGlobals: Object.keys(window).filter(key => /lottie/i.test(key)).slice(0, 12)
    };
  }
  window.__mobilePerf = {
    snapshot: function () {
      const queries = sumGroups(queryGroups, ['calls', 'durationMs', 'resultCount']);
      const layout = sumGroups(layoutGroups, ['calls', 'durationMs', 'trackedWriteThenRead']);
      let observerTotals = { created: observerStats.length, observeCalls: 0, callbacks: 0, records: 0, callbackMs: 0, writeCallbacks: 0, writeFollowups: 0 };
      const byObserverSite = Object.create(null);
      for (const item of observerStats) {
        observerTotals.observeCalls += item.observeCalls;
        observerTotals.callbacks += item.callbacks;
        observerTotals.records += item.records;
        observerTotals.callbackMs += item.callbackMs;
        observerTotals.writeCallbacks += item.writeCallbacks;
        observerTotals.writeFollowups += item.writeFollowups;
        const site = item.site;
        const summary = byObserverSite[site] || (byObserverSite[site] = { created: 0, observeCalls: 0, callbacks: 0, records: 0, callbackMs: 0, writeCallbacks: 0, writeFollowups: 0, targets: Object.create(null) });
        summary.created += 1;
        summary.observeCalls += item.observeCalls;
        summary.callbacks += item.callbacks;
        summary.records += item.records;
        summary.callbackMs += item.callbackMs;
        summary.writeCallbacks += item.writeCallbacks;
        summary.writeFollowups += item.writeFollowups;
        for (const [target, count] of Object.entries(item.targets)) summary.targets[target] = (summary.targets[target] || 0) + count;
      }
      return {
        timers: { intervals: timerSnapshot('interval'), timeouts: timerSnapshot('timeout'), raf: timerSnapshot('raf') },
        observers: Object.assign(observerTotals, { bySite: byObserverSite }),
        queries: Object.assign(queries, { documentCalls: Object.entries(queries.bySite).filter(([key]) => key.includes('|document|')).reduce((sum, [, value]) => sum + value.calls, 0) }),
        layoutReads: layout,
        domMutations: Object.assign({}, mutationStats, { attributeNames: Object.assign({}, mutationStats.attributeNames) }),
        domWriteCalls: { total: Object.values(domWritesByKind).reduce((sum, value) => sum + value, 0), byKind: Object.assign({}, domWritesByKind) },
        longTasks: Object.assign({}, longTaskStats)
      };
    },
    animations: animationState
  };
}

function installBareMobilePerf() {
  window.__mobilePerf = {
    snapshot: () => ({}),
    animations: () => {
      const animations = typeof document.getAnimations === 'function' ? document.getAnimations() : [];
      return {
        activeWebAnimations: animations.filter(item => item.playState === 'running').length,
        totalWebAnimations: animations.length,
        lottieHosts: document.querySelectorAll('.athr-original-lottie-host').length,
        svgs: document.querySelectorAll('svg').length,
        lottieGlobals: Object.keys(window).filter(key => /lottie/i.test(key)).slice(0, 12)
      };
    }
  };
}

function diff(before, after) {
  if (typeof after === 'number') return Number((after - (typeof before === 'number' ? before : 0)).toFixed(3));
  if (!after || typeof after !== 'object' || Array.isArray(after)) return after;
  const result = {};
  for (const [key, value] of Object.entries(after)) {
    if (key === 'active' || key === 'maxMs' || key === 'maxCallbackMs') result[key] = value;
    else result[key] = diff(before && before[key], value);
  }
  return result;
}
function metricDiff(before, after) {
  const result = {};
  for (const [key, value] of Object.entries(after)) {
    if (typeof value === 'number') result[key] = Number((value - (before[key] || 0)).toFixed(4));
  }
  return result;
}
function selectMetrics(metrics) {
  const keys = ['Timestamp', 'TaskDuration', 'ScriptDuration', 'LayoutDuration', 'RecalcStyleDuration', 'TaskOtherDuration', 'LayoutCount', 'RecalcStyleCount', 'JSHeapUsedSize', 'Nodes', 'JSEventListeners'];
  return Object.fromEntries(keys.filter(key => typeof metrics[key] === 'number').map(key => [key, metrics[key]]));
}

async function main() {
  const source = fs.readFileSync(scriptPath, 'utf8');
  const version = (source.match(/@version\s+([^\s]+)/) || [])[1] || 'unknown';
  const browser = await chromium.launch({ executablePath: '/usr/local/bin/google-chrome', headless: true, args: ['--no-sandbox'] });
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 2.75,
    userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/157.0.0.0 Mobile Safari/537.36',
    serviceWorkers: 'block',
    locale: 'fr-FR',
    timezoneId: 'Europe/Paris'
  });
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: cpuRate });
  await cdp.send('Performance.enable');
  const readPageMetrics = async () => {
    const response = await cdp.send('Performance.getMetrics');
    return Object.fromEntries(response.metrics.map(metric => [metric.name, metric.value]));
  };
  const pagePath = route.startsWith('http') ? route : new URL(route, PAGE_URL).href;
  const blocked = [];
  let blockedRequestCount = 0;
  const errors = [];
  const interactionNotes = [];
  await context.route('**/*', routeRequest => {
    const url = routeRequest.request().url();
    if (url === pagePath) return routeRequest.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: pageHtml('range') });
    if (url === SCRIPT_URL) return routeRequest.fulfill({ status: 200, contentType: 'application/javascript; charset=utf-8', body: source });
    blockedRequestCount += 1;
    if (blocked.length < 20) blocked.push(url.slice(0, 140));
    return routeRequest.abort('blockedbyclient');
  });
  page.on('pageerror', error => { if (errors.length < 40) errors.push(String(error.message).slice(0, 220)); });
  page.on('console', message => {
    if ((message.type() === 'error' || message.type() === 'warning') && errors.length < 40) errors.push('console ' + message.type() + ': ' + message.text().slice(0, 220));
  });
  const profilerBootstrap = instrumentation
    ? '(' + installMobilePerf.toString() + ')();'
    : '(' + installBareMobilePerf.toString() + ')();';
  await page.addInitScript(profilerBootstrap + '\n' + GM_SHIM + '\ntry { if (localStorage.getItem("athr_active_currency") === null) localStorage.setItem("athr_active_currency", "BTC"); } catch (_) {}');
  await page.addInitScript(() => {
    localStorage.setItem('stake_mines_settings_v1', JSON.stringify({
      settingsVersion: 13, preDecideBombLocations: true,
      customBombLocations: [24], customGemLocations: []
    }));
  });
  const startedAt = Date.now();
  let outcome;
  try {
    await page.goto(pagePath, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForFunction(() => window.fakeMinesScriptActive === true, null, { timeout: 20000 });
    await page.locator('[data-testid="game-mines-board"] > button.tile').first().waitFor({ state: 'attached', timeout: 10000 });
    const readyAt = Date.now();
      const readyCounters = await page.evaluate(() => window.__mobilePerf.snapshot());
      const readyAnimations = await page.evaluate(() => window.__mobilePerf.animations());
      const readyMetrics = selectMetrics(await readPageMetrics());
    await page.waitForTimeout(durationMs);
    const idleAt = Date.now();
    const idleCounters = await page.evaluate(() => window.__mobilePerf.snapshot());
    const idleAnimations = await page.evaluate(() => window.__mobilePerf.animations());
    const idleMetrics = selectMetrics(await readPageMetrics());

    const tap = async (selector, index) => {
      try {
        const locator = page.locator(selector).nth(index || 0);
        if (!(await locator.count())) {
          interactionNotes.push('not found: ' + selector);
          return false;
        }
        await locator.tap({ timeout: 2500 });
        return true;
      } catch (error) {
        interactionNotes.push(selector + ': ' + String(error.message).split('\n')[0].slice(0, 180));
        return false;
      }
    };
    const workloadStart = Date.now();
    if (scenario === 'tiles' || scenario === 'bet') {
      if (scenario === 'bet') {
        const modalOpen = await page.locator('#sudo-balance-modal').isVisible().catch(() => false);
        if (!modalOpen && !(await page.locator('#balance-ui').isVisible())) await tap('#athr-mobile-launcher');
        if (!modalOpen && await page.locator('#sudo-wallet-launcher').count()) await tap('#sudo-wallet-launcher');
        try {
          await page.fill('#sudo-usd-input', '5000', { timeout: 3000 });
          await tap('#sudo-set-btn');
          await page.waitForTimeout(250);
          if (await page.locator('#sudo-close-btn').isVisible().catch(() => false)) await tap('#sudo-close-btn');
          await tap('#balance-ui-minimize-btn');
          await tap('#fake-bet-input');
          await page.keyboard.press('Control+A');
          await page.keyboard.type('10', { delay: 5 });
          await page.locator('#fake-bet-input').blur();
        } catch (error) {
          interactionNotes.push('demo setup: ' + String(error.message).split('\n')[0].slice(0, 180));
        }
      }
      await tap('[data-testid="game-mines-board"] > button.tile', 0);
      await tap('[data-testid="game-mines-board"] > button.tile', 1);
      await tap('[data-testid="game-mines-board"] > button.tile', 2);
      await page.waitForTimeout(300);
      if (scenario === 'bet') {
        await tap('button[data-testid="bet-button"]');
        await page.waitForTimeout(4000);
        await page.waitForFunction(() => document.querySelectorAll('[data-testid="game-mines-board"] > button.tile[data-revealed="true"]').length === 3, null, { timeout: 15000 });
      } else {
        await page.waitForTimeout(1500);
      }
    }
    const workloadAt = Date.now();
    const workloadCounters = await page.evaluate(() => window.__mobilePerf.snapshot());
    const workloadAnimations = await page.evaluate(() => window.__mobilePerf.animations());
    const workloadMetrics = selectMetrics(await readPageMetrics());
    const uiState = await page.evaluate(() => {
      const tiles = Array.from(document.querySelectorAll('[data-testid="game-mines-board"] > button.tile'));
      const betButton = document.querySelector('button[data-testid="bet-button"], button[data-testid="cashout-button"]');
      return {
        scriptActive: window.fakeMinesScriptActive === true,
        balancePanel: !!document.getElementById('balance-ui'),
        mobileLauncher: !!document.getElementById('athr-mobile-launcher'),
        sudoFab: !!document.getElementById('sudo-fab'),
        sudoBalanceModal: !!document.getElementById('sudo-balance-modal'),
        selectedTiles: tiles.filter(tile => tile.classList.contains('selected') || tile.dataset.selected === 'true').length,
        revealedTiles: tiles.filter(tile => tile.dataset.revealed === 'true').length,
        betControl: betButton ? { testId: betButton.dataset.testid, disabled: betButton.disabled } : null
      };
    });
    outcome = {
      script: { path: path.relative(process.cwd(), scriptPath), version, bytes: Buffer.byteLength(source) },
      setup: { page: pagePath, viewport: '390x844', deviceScaleFactor: 2.75, cpuThrottle: cpuRate, idleMs: durationMs, scenario, offline: true, instrumentation },
      timingsMs: { navigationAndStartup: readyAt - startedAt, idle: idleAt - readyAt, workload: workloadAt - workloadStart, total: Date.now() - startedAt },
      startup: { counters: readyCounters, animations: readyAnimations, pageMetrics: readyMetrics },
      idle: { counters: diff(readyCounters, idleCounters), animations: idleAnimations, pageMetrics: metricDiff(readyMetrics, idleMetrics) },
      workload: { counters: diff(idleCounters, workloadCounters), animations: workloadAnimations, pageMetrics: metricDiff(idleMetrics, workloadMetrics), uiState },
      errors,
      interactionNotes,
      blockedRequestCount,
      blockedRequests: blocked
    };
  } finally {
    await context.close().catch(() => {});
    await browser.close().catch(() => {});
  }
  process.stdout.write(JSON.stringify(outcome, null, 2) + '\n');
}

main().catch(error => {
  process.stderr.write(String(error && error.stack || error) + '\n');
  process.exitCode = 1;
});
