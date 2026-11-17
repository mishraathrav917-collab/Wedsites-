// Updates the realistic harness for the combined Tools-panel wallet editor and
// adds a Stake-style tile-press sound probe for purple selections.
const fs = require('fs');
const file = '.hoplite/rework/harness/realistic.cjs';
let s = fs.readFileSync(file, 'utf8');
function replaceOnce(from, to) {
    const count = s.split(from).length - 1;
    if (count !== 1) throw new Error(`Expected one match (${count}) for: ${from.slice(0, 80)}`);
    s = s.replace(from, () => to);
}

replaceOnce("    await page.addInitScript({ content: GM_SHIM });\n", `    await page.addInitScript({ content: GM_SHIM });
    // Stake plays its select sound from tile press handlers; record any that fire.
    await page.addInitScript({ content: \`(() => {
      window.__soundLog = [];
      const log = kind => window.__soundLog.push({ kind, at: Date.now() });
      const play = HTMLMediaElement.prototype.play;
      HTMLMediaElement.prototype.play = function () { log('media-play'); return play.apply(this, arguments); };
      if (window.AudioBufferSourceNode) { const start = AudioBufferSourceNode.prototype.start; AudioBufferSourceNode.prototype.start = function () { log('webaudio-start'); return start.apply(this, arguments); }; }
      const wire = tile => { if (tile.__stakeSound) return; tile.__stakeSound = true; ['pointerdown', 'touchstart', 'mousedown'].forEach(type => tile.addEventListener(type, () => log('stake-tile-' + type))); };
      new MutationObserver(() => document.querySelectorAll('[data-testid="game-mines-board"] > button.tile').forEach(wire)).observe(document, { childList: true, subtree: true });
    })();\` });
`);

const openTools = "if (!(await page.locator('#sudo-balance-modal').isVisible().catch(() => false))) { await tap('#athr-mobile-launcher'); await page.waitForTimeout(500); }";
replaceOnce("      if (!(await page.locator('#sudo-balance-modal').isVisible().catch(() => false))) { await tap('#sudo-fab'); await page.waitForTimeout(500); }", '      ' + openTools);
replaceOnce("      if (await page.locator('#sudo-close-btn').isVisible().catch(() => false)) await tap('#sudo-close-btn');\n    }, 1000);", "    }, 1000);");
replaceOnce("      await step('open-wallet-fab', async () => { await tap('#sudo-fab'); }, 900);",
    `      await step('open-tools-wallet', async () => { ${openTools} }, 900);`);
replaceOnce("      await step('wallet-apply', async () => { await tap('#sudo-set-btn'); }, 1200);",
    `      await step('wallet-apply', async () => { await tap('#sudo-set-btn'); }, 1200);
      await step('wallet-change-local-INR-apply', async () => {
        await page.selectOption('#sudo-currency-select', 'INR', { timeout: 3000 });
        await page.fill('#sudo-currency-input', '25000', { timeout: 3000 });
        await tap('#sudo-set-btn');
        await page.waitForTimeout(500);
        if (Number(await page.locator('#sudo-currency-input').inputValue()) !== 25000) throw new Error('INR balance did not stick');
      }, 900);`);
replaceOnce("        if (!(await page.locator('#sudo-balance-modal').isVisible().catch(() => false))) await tap('#sudo-fab');",
    '        ' + openTools);
replaceOnce("      await step('wallet-close', async () => { if (await page.locator('#sudo-close-btn').isVisible().catch(() => false)) await tap('#sudo-close-btn'); }, 600);",
    "      await step('wallet-close-tools', async () => { if (await page.locator('#balance-ui-minimize-btn').isVisible().catch(() => false)) await tap('#balance-ui-minimize-btn'); }, 600);");
replaceOnce("    await step('reselect-tile-1', async () => { await tap(TILE, 0); }, 600);",
    `    await step('reselect-tile-1', async () => { await tap(TILE, 0); }, 600);
    await step('assert-no-selection-sound', async () => {
      const state = await page.evaluate(sel => ({ sounds: window.__soundLog.slice(), selected: document.querySelectorAll(sel + '[data-selected="true"]').length }), TILE);
      if (state.selected !== 9) throw new Error('expected 9 purple tiles, got ' + state.selected);
      if (state.sounds.length) throw new Error('selection sound fired: ' + state.sounds.map(x => x.kind).join(','));
    }, 100);`);
fs.writeFileSync(file, s);
console.log('Harness updated');
