const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const acorn = require('../.hoplite/animation-tools/node_modules/acorn');
const { chromium } = require('../.hoplite/animation-tools/node_modules/playwright');

const file = process.argv[2] || 'popper-larp-animation-fixed.user.js';
const source = fs.readFileSync(file, 'utf8');
const ast = acorn.parse(source, { ecmaVersion: 'latest' });
const declarations = new Map();
function collect(node) {
  if (!node || typeof node !== 'object') return;
  if (node.type === 'FunctionDeclaration') declarations.set(node.id.name, source.slice(node.start, node.end));
  if (node.type === 'VariableDeclaration') {
    for (const entry of node.declarations) {
      if (entry.id.type === 'Identifier') declarations.set(entry.id.name, `${node.kind} ${source.slice(entry.start, entry.end)};`);
    }
  }
  for (const value of Object.values(node)) {
    if (Array.isArray(value)) value.forEach(collect);
    else if (value && typeof value === 'object') collect(value);
  }
}
collect(ast);
const names = [
 'WIGGLE_THRESHOLD_BY_MINES', 'getWiggleClickThreshold', 'WIGGLE_LAYER_HTML',
 'normalHTML', 'gemHTML', 'dimmedGemHTML', 'bombHTML', 'clickedBombHTML', 'dimmedMineHTML', 'wigglingTileHTML',
 'TILE_REVEAL_GEM_DELAY_MS', 'TILE_REVEAL_BOMB_DELAY_MS',
 'ensureTileWiggleStyles', 'applyWiggleToRemainingTiles', 'resetWiggleAnimation', 'checkAndApplyWiggleAnimation',
 'replaceTileWithType', 'setTileFetchingState', 'smoothRevealGem', 'playTileLottie'
];
const prelude = `
 let selectedMines = 5, clickCounters = {}, clickedTilesDuringBet = new Set();
 let cashoutProcessing = false, bombHit = false;
 const getSelectedMinesCount = () => selectedMines;
 let audioCalls = 0, gemDecrements = 0;
 const playGemAudio = () => audioCalls++;
 const decreaseFakeGemsCounter = n => gemDecrements += n;
 const getFreshMineUrl = () => '';
 const ensureDotLottieScript = () => {};
`;
// Only animation declarations run: no wallet, authentication, telemetry, or game interception.
let bootstrap = prelude + names.map(name => {
 assert(declarations.has(name), `Missing animation declaration: ${name}`);
 return declarations.get(name);
}).join('\n');

(async () => {
 const browser = await chromium.launch({executablePath:'/usr/local/bin/google-chrome', headless:true, args:['--no-sandbox']});
 try {
  const page = await browser.newPage({ viewport: { width: 960, height: 850 } });
  await page.route('**/*', route => route.abort());
  await page.setContent('<body style="background:#0f212e;color:white;font:16px system-ui"><h1>Local Mines animation check</h1><p>No account or transactions — animation-only fixture</p><div data-testid="game-mines" class="wrap"></div><div data-modal-card="true"><button class="tile" id="outside">Unrelated tile</button></div></body>');
  await page.addScriptTag({content:bootstrap});
  await page.evaluate(() => {
    const board = document.querySelector('[data-testid="game-mines"]');
    board.style.cssText = 'display:grid;grid-template-columns:repeat(5,1fr);gap:12px;width:560px;max-width:100%';
    for(let i=0;i<25;i++) {
      const template=document.createElement('template'); template.innerHTML=normalHTML;
      const tile=template.content.firstElementChild;
      tile.dataset.gameTileIndex=String(i); tile.dataset.testid=`game-tile-${i+1}`;
      board.append(tile);
    }
    ensureTileWiggleStyles();
  });
  // The rest of the assertions is appended with the implementation's animation contract.
  console.log(`Loaded 25 tiles from ${path.basename(file)}`);
  await page.screenshot({path:'.hoplite/artifacts/mines-animation-check.png'});
 } finally { await browser.close(); }
})().catch(error => {console.error(error); process.exitCode=1;});
