/* Paste into the Mines page's browser console. Observe only: never clicks or bets. */
(() => {
  'use strict';
  const KEY = '__minesAnimationCapture';
  if (window[KEY]?.active) return console.info('Recorder already running. Use __minesAnimationCapture.finish() to download.');
  const BOARD = '[data-testid="game-mines-board"]';
  const findBoard = () => [...document.querySelectorAll(BOARD)].find(el => !el.closest('[role="dialog"], [data-modal-card], [data-testid="mines-bet-preview"]'));
  if (!findBoard()) return console.error('Open the Mines board first; no recorder was started.');
  const encoder = new TextEncoder(), started = performance.now(), files = new Map(), urls = new Set(), rules = new Set(), frames = new Map(), usedFrames = new Set();
  const inertDocument = document.implementation.createHTMLDocument('');
  const report = {
    format: 'mines-animation-capture-v1', capturedAt: new Date().toISOString(),
    viewport: { width: innerWidth, height: innerHeight, dpr: devicePixelRatio },
    reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches,
    snapshots: [], interactions: [], animations: [], assets: [], warnings: [],
    note: 'Visual tile data only. No cookies, storage, account data, API bodies, or wagers collected. Rendered state is not source application logic.'
  };
  const warn = message => { if (!report.warnings.includes(message)) report.warnings.push(message); };
  if (window.fakeMinesScriptActive) warn('A custom Mines userscript is active: this records modified visuals, not the unmodified site. Disable it and reload before a native capture.');
  const stamp = () => Math.round(performance.now() - started);
  let board = null, active = true, timer, pending, resetTimer, sawResult = false, lastState = '', sequence = 0, cssCount = -1;
  const observedAnimations = new WeakSet(), observedPlayers = new WeakSet(), playerSources = new Set();
  const fields = ['transform', 'transform-origin', 'opacity', 'color', 'background-color', 'background-image', 'box-shadow', 'border-radius', 'width', 'height', 'position', 'inset', 'display', 'visibility', 'animation', 'transition', 'filter', 'clip-path', 'mask-image'];
  function cleanURL(value) {
    if (/^(?:#|data:|blob:)/i.test(value)) return value;
    try {
      const url = new URL(value, location.href);
      if (url.search || url.hash) warn('Asset URL queries/fragments were omitted; some signed resources may not be readable.');
      return url.origin + url.pathname;
    } catch (_) { return ''; }
  }
  function cleanCSS(value) {
    return value.replace(/url\(\s*(["']?)([^)]*?)\1\s*\)/gi, (_, quote, url) => `url("${cleanURL(url)}")`);
  }
  function asset(value) {
    if (!value || !/^(?:https?:|blob:|data:|\/|\.)/i.test(value)) return;
    if (/^(?:data:|blob:)/i.test(value)) return urls.add(value);
    try {
      const url = new URL(value, location.href);
      if (!/^https?:$/.test(url.protocol) || url.username || url.password) return;
      if (!/\.(?:json|lottie|svg|png|webp|gif|jpe?g|avif)$/i.test(url.pathname)) return;
      if (url.search || url.hash) warn('Asset URL queries/fragments were omitted; some signed resources may not be readable.');
      urls.add(url.origin + url.pathname);
    } catch (_) {}
  }
  function computed(element, pseudo = null) {
    const style = getComputedStyle(element, pseudo), values = {};
    style.animationName.split(',').map(name => name.trim()).filter(name => name && name !== 'none').forEach(name => usedFrames.add(name));
    for (const name of [...fields, ...Array.from(style).filter(name => /^--(?:tile|shadow|small-shadow|wiggle|fetch|duration|reveal|mine)/.test(name))]) {
      const value = style.getPropertyValue(name);
      if (value) values[name] = cleanCSS(value);
      for (const match of value.matchAll(/url\(["']?([^"')]+)["']?\)/g)) asset(match[1]);
    }
    return values;
  }
  function markup(tile) {
    const clone = inertDocument.importNode(tile, true);
    clone.querySelectorAll('script, iframe, input, textarea, style, a, audio, video').forEach(node => node.remove());
    for (const node of [clone, ...clone.querySelectorAll('*')]) {
      for (const attr of [...node.attributes]) {
        if (/^on/i.test(attr.name) || /(?:token|secret|user|account|balance|bet-id)/i.test(attr.name)) node.removeAttribute(attr.name);
        else if (/^(?:src|href|xlink:href|poster)$/i.test(attr.name)) node.setAttribute(attr.name, cleanURL(attr.value));
        else if (attr.name === 'style') node.setAttribute(attr.name, cleanCSS(attr.value));
      }
      for (const child of [...node.childNodes]) if (child.nodeType === Node.TEXT_NODE && child.textContent.trim()) child.remove();
    }
    return clone.outerHTML;
  }
  function css(nodes) {
    function visit(list, wrappers = []) {
      for (const rule of list) {
        if (rule.selectorText) {
          try {
            const selector = rule.selectorText.replace(/::[\w-]+(?:\([^)]*\))?/g, '');
            const tileRule = /game-mines|\.(?:tile|cover|wiggle-layer|gem|mine|reveal)\b|lottie/i.test(selector);
            if (tileRule || nodes.some(node => node.matches(selector))) {
              rules.add(cleanCSS(wrappers.reduceRight((body, wrapper) => `${wrapper}{${body}}`, rule.cssText)));
              rule.style?.animationName?.split(',').map(name => name.trim()).filter(name => name && name !== 'none').forEach(name => usedFrames.add(name));
            }
          } catch (_) {}
        } else if (rule.cssRules && rule.type !== CSSRule.KEYFRAMES_RULE) {
          if (rule.href) continue;
          visit(rule.cssRules, [...wrappers, rule.cssText.slice(0, rule.cssText.indexOf('{')).trim()]);
        } else if (rule.type === CSSRule.KEYFRAMES_RULE) {
          const value = wrappers.reduceRight((body, wrapper) => `${wrapper}{${body}}`, rule.cssText);
          if (!frames.has(rule.name)) frames.set(rule.name, new Set());
          frames.get(rule.name).add(cleanCSS(value));
        }
      }
    }
    for (const sheet of [...document.styleSheets, ...(document.adoptedStyleSheets || [])]) {
      try { visit(sheet.cssRules); } catch (_) { warn('A stylesheet could not be read (cross-origin CSS). Computed styles and exposed keyframes were still recorded.'); }
    }
  }
  function recordPlayers() {
    for (const engine of [window.lottie, window.bodymovin]) {
      try {
        for (const player of engine?.getRegisteredAnimations?.() || []) {
          if (observedPlayers.has(player) || !player.wrapper || !board.contains(player.wrapper) || !player.animationData) continue;
          const source = JSON.stringify(player.animationData);
          if (!playerSources.has(source)) {
            files.set(`lottie/player-${playerSources.size + 1}.json`, encoder.encode(source));
            playerSources.add(source);
          }
          observedPlayers.add(player);
        }
      } catch (_) { warn('A Lottie player did not expose readable original animation data.'); }
    }
  }
  function snapshot(reason) {
    if (!active) return;
    const tiles = [...board.querySelectorAll('button.tile, button[data-testid^="game-tile-"]')].filter(tile => tile.closest(BOARD) === board).slice(0, 25);
    if (!tiles.length) return;
    const visualNodes = tile => [tile, ...tile.querySelectorAll('.cover, .wiggle-layer, .tile-top, .tile-bottom, .gem, .mine, .reveal, .animation, .effect, canvas, lottie-player, dotlottie-player, dotlottie-wc')].slice(0, 14);
    const state = board.className + tiles.map(tile => `${tile.className}|${tile.dataset.revealed}|${tile.dataset.selected}|${tile.dataset.gameTileStatus}|${visualNodes(tile).map(node => node.getAttribute('class') + ':' + node.getAttribute('style')).join('|')}|svg:${tile.querySelectorAll('svg').length}`).join(';');
    const changed = state !== lastState;
    if (changed || report.snapshots.length === 0) {
      if (report.snapshots.length >= 100) { warn('The 100-state capture limit was reached.'); return; }
      const nodes = tiles.flatMap(visualNodes);
      if (cssCount !== document.styleSheets.length || reason === 'finish') {
        css([board, ...nodes]); cssCount = document.styleSheets.length;
      }
      report.snapshots.push({ at: stamp(), reason, boardStyle: computed(board), tiles: tiles.map((tile, index) => ({
        index, className: tile.className, revealed: tile.dataset.revealed || null, selected: tile.dataset.selected || null,
        status: tile.dataset.gameTileStatus || null, html: markup(tile),
        styles: visualNodes(tile).map((node, child) => ({ child, tag: node.tagName, className: node.getAttribute('class'), values: computed(node), ...(child < 2 ? { before: computed(node, '::before'), after: computed(node, '::after') } : {}) }))
      })) });
      lastState = state;
    }
    if (reason === 'finish') css([board, ...tiles.flatMap(visualNodes)]);
    for (const tile of tiles) {
      for (const node of [tile, ...tile.querySelectorAll('*')]) {
        for (const name of ['src', 'href', 'poster']) asset(node.getAttribute(name));
        if (node.currentSrc) asset(node.currentSrc);
        if (node.tagName === 'CANVAS') warn('Canvas/WebGL frames are not original animation source; an unexposed renderer cannot be extracted exactly.');
      }
      for (const animation of tile.getAnimations({ subtree: true })) {
        if (observedAnimations.has(animation)) continue;
        observedAnimations.add(animation);
        if (animation.animationName) usedFrames.add(animation.animationName);
        const effect = animation.effect;
        report.animations.push({ at: stamp(), tile: tiles.indexOf(tile), name: animation.animationName || animation.transitionProperty || animation.id || 'web-animation', currentTime: animation.currentTime,
          target: effect?.target?.getAttribute?.('class') || effect?.target?.tagName, pseudoElement: effect?.pseudoElement || null,
          timing: effect?.getTiming(), keyframes: effect?.getKeyframes() });
      }
    }
    recordPlayers();
    const anyResult = tiles.some(tile => tile.dataset.revealed === 'true' || /(?:^|\s)(?:gem|mine|result-gem)(?:\s|$)/.test(tile.className));
    if (anyResult) { sawResult = true; clearTimeout(resetTimer); resetTimer = null; }
    else if (sawResult && !board.querySelector('.fetching, .gem, .mine, .effect, [data-selected="true"]') && !resetTimer) resetTimer = setTimeout(() => finish('board-reset'), 1800);
  }
  const observer = new MutationObserver(() => {
    if (!pending) pending = setTimeout(() => { pending = null; snapshot('tile-state'); }, 100);
  });
  function attach() {
    const next = findBoard();
    if (next && next !== board) {
      board = next; observer.disconnect();
      observer.observe(board, { subtree: true, attributes: true, childList: true, attributeFilter: ['class', 'style', 'src', 'data-revealed', 'data-selected', 'data-game-tile-status'] });
      snapshot('board-mount');
    }
  }
  const signal = new AbortController();
  document.addEventListener('pointerdown', event => {
    const tile = event.target?.closest?.('button.tile, button[data-testid^="game-tile-"]');
    if (tile && board.contains(tile)) { report.interactions.push({ at: stamp(), type: 'tile-pointerdown', index: [...board.querySelectorAll('button.tile, button[data-testid^="game-tile-"]')].indexOf(tile) }); snapshot('before-tap'); }
  }, { capture: true, passive: true, signal: signal.signal });
  for (const type of ['animationstart', 'transitionrun', 'animationend', 'transitionend']) {
    document.addEventListener(type, event => { if (board?.contains(event.target)) { report.interactions.push({ at: stamp(), type, name: event.animationName || event.propertyName }); snapshot(type); } }, { capture: true, passive: true, signal: signal.signal });
  }
  // A dependency-free, uncompressed ZIP preserves original downloaded asset bytes.
  function zip(entries) {
    const chunks = [], directory = []; let offset = 0, centralSize = 0;
    const crc = bytes => { let c = -1; for (const byte of bytes) { c ^= byte; for (let i = 0; i < 8; i++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1)); } return (c ^ -1) >>> 0; };
    const header = (size, values) => { const bytes = new Uint8Array(size), view = new DataView(bytes.buffer); for (const [at, value, width] of values) width === 2 ? view.setUint16(at, value, true) : view.setUint32(at, value, true); return bytes; };
    for (const [name, data] of entries) {
      const filename = encoder.encode(name), checksum = crc(data);
      const local = header(30, [[0, 0x04034b50], [4, 20, 2], [6, 0x800, 2], [14, checksum], [18, data.length], [22, data.length], [26, filename.length, 2]]);
      chunks.push(local, filename, data);
      const central = header(46, [[0, 0x02014b50], [4, 20, 2], [6, 20, 2], [8, 0x800, 2], [16, checksum], [20, data.length], [24, data.length], [28, filename.length, 2], [42, offset]]);
      directory.push(central, filename); centralSize += 46 + filename.length; offset += 30 + filename.length + data.length;
    }
    return new Blob([...chunks, ...directory, header(22, [[0, 0x06054b50], [8, entries.size, 2], [10, entries.size, 2], [12, centralSize], [16, offset]])], { type: 'application/zip' });
  }
  async function finish(reason = 'manual') {
    if (!active) return;
    snapshot('finish'); active = false; api.active = false;
    clearTimeout(pending); clearTimeout(resetTimer); clearTimeout(timer); clearInterval(poller);
    observer.disconnect(); signal.abort();
    console.info('Preparing animation ZIP. Public asset fetches use no credentials.');
    for (const entry of performance.getEntriesByType('resource')) {
      if (/\/(?:assets|_app\/immutable)\//.test(entry.name) && /(?:gem|mines?|tile|reveal|explosion|diamond)[^/]*\.(?:lottie|json|svg|webp|png|gif)(?:[?#]|$)/i.test(entry.name)) asset(entry.name);
    }
    let total = 0;
    for (const url of [...urls].slice(0, 50)) {
      const item = { source: /^(?:data:|blob:)/.test(url) ? 'embedded-asset' : url };
      try {
        const response = await fetch(url, { credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'error', signal: AbortSignal.timeout(8000) });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const size = Number(response.headers.get('content-length'));
        if (size > 8 * 1024 * 1024) throw new Error('Asset exceeds 8 MiB capture limit');
        const reader = response.body.getReader(), parts = []; let length = 0;
        while (true) {
          const part = await reader.read(); if (part.done) break;
          length += part.value.length;
          if (length > 8 * 1024 * 1024 || total + length > 24 * 1024 * 1024) { await reader.cancel(); throw new Error('Asset size limit reached'); }
          parts.push(part.value);
        }
        const bytes = new Uint8Array(length); let position = 0;
        for (const part of parts) { bytes.set(part, position); position += part.length; }
        total += length;
        const extension = new URL(url, location.href).pathname.match(/\.(json|lottie|svg|png|webp|gif|jpe?g|avif)$/i)?.[1] || ({ 'image/svg+xml': 'svg', 'application/json': 'json', 'image/png': 'png', 'image/webp': 'webp' }[response.headers.get('content-type')?.split(';')[0]] || 'bin');
        item.file = `assets/${String(++sequence).padStart(2, '0')}.${extension}`; item.bytes = bytes.length;
        files.set(item.file, bytes);
      } catch (error) { item.error = String(error.message); }
      report.assets.push(item);
    }
    if (urls.size > 50) warn('More than 50 assets were found; capture was capped.');
    if (![...files.keys()].some(name => /\.(?:json|lottie)$/.test(name))) warn('No original Lottie/JSON source was exposed. CSS, DOM states and keyframes do not replace missing renderer source.');
    report.finishedAfterMs = stamp(); report.reason = reason;
    files.set('capture.json', encoder.encode(JSON.stringify(report, (_, value) => typeof value === 'number' && !Number.isFinite(value) ? String(value) : typeof value === 'string' ? cleanCSS(value) : value, 2)));
    files.set('animations.css', encoder.encode([...rules, ...[...usedFrames].flatMap(name => [...(frames.get(name) || [])])].join('\n\n')));
    files.set('README.txt', encoder.encode('Visual Mines capture. Original readable assets are preserved byte-for-byte. capture.json contains tile states, computed styles, keyframes and interaction timing. App selection/sequencing/reset logic is NOT an animation asset and is not extracted. See warnings and asset errors. Disable custom userscripts before recording to capture the native page. No wager or control was triggered by this recorder.'));
    const blobUrl = URL.createObjectURL(zip(files)), link = document.createElement('a');
    link.href = blobUrl; link.download = `mines-animations-${new Date().toISOString().replace(/[:.]/g, '-')}.zip`;
    link.textContent = 'Download animation capture ZIP';
    link.style.cssText = 'position:fixed;bottom:12px;left:12px;z-index:2147483647;padding:12px;background:#152b39;color:white;border:1px solid #73d9ff;border-radius:8px;font:14px system-ui';
    document.body.appendChild(link); link.click();
    api.report = report; api.download = () => link.click();
    api.cleanup = () => { link.remove(); URL.revokeObjectURL(blobUrl); };
    console.info('Animation ZIP ready. If automatic download was blocked, tap the download link. Capture warnings:', report.warnings);
    return report;
  }
  const api = window[KEY] = { active: true, finish };
  attach();
  const poller = setInterval(attach, 500);
  timer = setTimeout(() => finish('90-second-timeout'), 90000);
  console.info('Recording for up to 90 seconds. Manually show selection, reveals, cashout and grid reset. Downloads after reset, or call __minesAnimationCapture.finish(). No controls are automated.');
})();
