const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const acorn = require('./node_modules/acorn');
const { chromium } = require('./node_modules/playwright');

const file = process.argv[2] || 'original-file-animation-fixed.user.js';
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
 'ATHR_ORIGINAL_GEM_LOTTIE_DATA', 'ATHR_ORIGINAL_MINE_LOTTIE_DATA', 'ATHR_LOTTIE_ENGINE',
 'athrOriginalData', 'athrOriginalPlayers', 'athrAnimationCleanupObserver',
 'getATHROriginalAnimationData', 'destroyATHROriginalAnimations', 'freezeATHROriginalAnimation', 'mountATHROriginalAnimation',
 'ATHR_GEM_CLICKED_MARKUP', 'ATHR_GEM_RESULT_MARKUP', 'ATHR_MINE_INLINE_SVG', 'ATHR_MINE_RESULT_MARKUP',
 'athrGemClipSequence', 'getUniqueGemMarkup', 'mountATHRTileOriginalAnimation',
 'ATHR_NATIVE_TILE_STYLE', 'ATHR_NATIVE_MINE_EFFECT_FALLBACK', 'ATHR_NATIVE_MINE_SVG_FALLBACK',
 'getATHRMainGrid', 'getATHRMainGridTiles', 'getATHRTileIndex', 'tileNormalSnapshots',
 'captureNativeMineAssets', 'captureNormalTileState', 'applyNativeTileStyleVariables', 'applyNativeTileFrame',
 'restoreNormalTileState', 'createClickedMineHTML', 'createResultMineHTML', 'armMineAssetFallback',
 'addStyles', 'installATHRV572NativeVisualFixes',
 'WIGGLE_THRESHOLD_BY_MINES', 'getWiggleClickThreshold', 'computeWiggleAggressiveness', 'WIGGLE_LAYER_HTML',
 'normalHTML', 'fetchingHTML', 'wigglingTileHTML',
 'TILE_REVEAL_GEM_DELAY_MS', 'TILE_REVEAL_BOMB_DELAY_MS',
 'ensureTileWiggleStyles', 'applyWiggleToRemainingTiles', 'resetWiggleAnimation', 'checkAndApplyWiggleAnimation',
 'replaceTileWithType', 'setTileFetchingState', 'smoothRevealGem', 'refreshATHRTileWiggle', 'stopATHRTileWiggle',
 'triggerTileReplacement', 'syncATHRCashoutAvailability'
];
const prelude = `
 let selectedMines = 5, clickCounters = {}, clickedTilesDuringBet = new Set();
 let cashoutProcessing = false, bombHit = false;
 let activeBetSession={id:1,minesCount:5};
 let athrMineEffectUrl="", athrMineSvgUrl="";
 const isATHRRuntimeActive=()=>true;
 const getPopperMinesTiles=()=>getATHRMainGridTiles();
 const getSelectedMinesCount = () => selectedMines;
 let audioCalls = 0, gemDecrements = 0;
 const playGemAudio = () => audioCalls++;
 const decreaseFakeGemsCounter = n => gemDecrements += n;
 const MINE_EFFECT_URL = '';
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
  const pageErrors=[];
  page.on('pageerror',error=>pageErrors.push(error.message));
  await page.route('**/*', route => route.abort());
  await page.setContent('<body style="background:#0f212e;color:white;font:16px system-ui"><h1>Local Mines animation check</h1><p>No account or transactions — animation-only fixture</p><div data-testid="game-mines"><div data-testid="game-mines-board" class="wrap"></div></div><div data-modal-card="true"><button class="tile" id="outside">Unrelated tile</button></div></body>');
  await page.addScriptTag({content:bootstrap});
  await page.evaluate(() => {
    const board = document.querySelector('[data-testid="game-mines-board"]');
    board.style.cssText = 'display:grid;grid-template-columns:repeat(5,1fr);gap:12px;width:560px;max-width:100%';
    for(let i=0;i<25;i++) {
      const template=document.createElement('template'); template.innerHTML=normalHTML;
      const tile=template.content.firstElementChild;
      tile.dataset.gameTileIndex=String(i); tile.dataset.testid=`game-tile-${i+1}`;
      board.append(tile);
    }
    addStyles(); installATHRV572NativeVisualFixes(); ensureTileWiggleStyles();
  });
  assert.equal(await page.locator('button.tile').count(), 26);
  assert.equal(await page.locator('#outside').evaluate(node => node.style.length), 0);
  const tiles = () => page.locator('[data-testid="game-mines-board"] > button.tile');
  const coversAreTileLocal=await tiles().evaluateAll(nodes=>nodes.every(tile=>{
    const cover=tile.querySelector('.cover');
    const t=tile.getBoundingClientRect(),c=cover.getBoundingClientRect();
    return Math.abs(t.x-c.x)<1 && Math.abs(t.y-c.y)<1 && Math.abs(t.width-c.width)<1 && Math.abs(t.height-c.height)<1;
  }));
  assert(coversAreTileLocal,'Idle covers must fill their own tile, never the entire board');
  // Regression: revealing a chosen tile must leave every other cover untouched.
  const selection = await page.evaluate(() => {
    const tiles=getATHRMainGridTiles();
    const untouched=tiles[1].innerHTML;
    triggerTileReplacement(tiles,new Set([tiles[0]]),tiles[0]);
    return {status:tiles[1].dataset.gameTileStatus,disabled:tiles[1].disabled,unchanged:tiles[1].innerHTML===untouched};
  });
  assert.deepEqual(selection,{status:'idle',disabled:false,unchanged:true},'Unselected tiles stay covered and clickable');
  const counts = {1:10,2:10,3:9,4:9,5:8,6:8,7:8,8:7,9:7,10:6,11:6,12:5,13:5,14:5,15:4,16:4,17:3,18:3,19:3,20:2,21:2,22:2,23:1,24:Infinity};
  for (const [mines, threshold] of Object.entries(counts)) {
    await page.evaluate(({mines, threshold}) => {
      selectedMines=Number(mines); activeBetSession={id:1,minesCount:selectedMines};
      getPopperMinesTiles().forEach(tile => replaceTileWithType(tile, 'normal'));
      const tiles=getPopperMinesTiles();
      clickCounters={};
      clickedTilesDuringBet=new Set();
      checkAndApplyWiggleAnimation();
      if(document.querySelector('.wiggling')) throw Error('Premature wiggle');
      const count=Number.isFinite(threshold) ? threshold : 1;
      for(let i=0;i<count;i++) {
        tiles[i].dataset.revealed='true'; tiles[i].dataset.gameTileStatus='gem';
        if(i===count-2) {
          checkAndApplyWiggleAnimation();
          if(document.querySelector('.wiggling')) throw Error('Threshold off by one');
        }
      }
      checkAndApplyWiggleAnimation();
    }, {mines, threshold});
    assert.equal(await page.locator('.wiggling').count(), Number.isFinite(threshold) ? 25-threshold : 0, `${mines} mines`);
  }
  // Popper takes the maximum of click counters, pending-click tracking and reveals.
  for (const [mines, threshold] of Object.entries(counts)) {
    for(const source of ['counter','clicked-set']) {
      await page.evaluate(({mines, threshold, source})=>{
        selectedMines=Number(mines);activeBetSession={id:1,minesCount:selectedMines};
        clickCounters={};clickedTilesDuringBet=new Set();
        getATHRMainGridTiles().forEach(tile=>replaceTileWithType(tile,'normal'));
        const count=Number.isFinite(threshold)?threshold:24;
        if(source==='counter')clickCounters[selectedMines]=count;
        else clickedTilesDuringBet=new Set(Array.from({length:count},(_,i)=>i));
        setTileFetchingState(getATHRMainGridTiles()[0]);
        checkAndApplyWiggleAnimation();
      },{mines,threshold,source});
      assert.equal(await page.locator('.wiggling').count(),Number.isFinite(threshold)?24:0,`${mines} mines / ${source}`);
    }
  }
  await page.evaluate(() => {
    getPopperMinesTiles().forEach(tile => replaceTileWithType(tile,'normal'));
    selectedMines=23; activeBetSession={id:1,minesCount:23};
    clickCounters={};clickedTilesDuringBet=new Set();
    replaceTileWithType(getPopperMinesTiles()[0],'gem');
    checkAndApplyWiggleAnimation();
  });
  assert.equal(await page.locator('.wiggling').count(), 24);
  await page.evaluate(() => {
    const tile=getATHRMainGridTiles()[1];
    tile.style.setProperty('--wiggle-duration','0ms');
    checkAndApplyWiggleAnimation();
  });
  assert.equal(await tiles().nth(1).evaluate(tile=>tile.style.getPropertyValue('--wiggle-duration')),'226ms','Repair stale zero-duration motion without replacing the layer');
  await page.evaluate(() => {
    const tile=getATHRMainGridTiles()[24];
    tile.innerHTML='<div class="cover idle"></div><span class="seer-aim">overlay</span>';
    window.originalCover=tile.firstElementChild;
    applyWiggleToRemainingTiles();
  });
  assert(await tiles().nth(24).evaluate(tile=>tile.querySelector('.cover')===window.originalCover),'Preserve cover DOM while wrapping it');
  assert.equal(await tiles().nth(24).locator('.seer-aim').textContent(),'overlay');
  const phase=await tiles().nth(1).evaluate(tile => tile.style.getPropertyValue('--wiggle-delay'));
  assert.equal(phase, '-171ms');
  const animation = await tiles().nth(1).locator('.wiggle-layer').evaluate(node => {
    window.savedWiggle=node.getAnimations()[0];
    return {name:getComputedStyle(node).animationName, duration:window.savedWiggle.effect.getTiming().duration};
  });
  assert.deepEqual(animation, {name:'athrPopperTileWiggle', duration:226});
  await page.waitForTimeout(40);
  await page.evaluate(() => checkAndApplyWiggleAnimation());
  assert(await tiles().nth(1).locator('.wiggle-layer').evaluate(node => node.getAnimations()[0]===window.savedWiggle), 'Do not restart existing wiggle');
  await page.evaluate(() => setTileFetchingState(getPopperMinesTiles()[1]));
  assert.equal(await tiles().nth(1).locator('.wiggling').count(),0);
  assert.equal(await tiles().nth(1).locator('.cover').evaluate(node=>getComputedStyle(node).animationName),'svelte-1x9fqyl-fetching');
  await page.evaluate(() => {
    const tile=getPopperMinesTiles()[1];
    replaceTileWithType(tile,'gem');
  });
  assert.equal(await tiles().nth(1).locator('.athr-original-lottie-host').count(),1,'One renderer per reveal');
  await page.waitForFunction(() => Array.from(athrOriginalPlayers.values()).some(player=>player.isLoaded && player.currentFrame>0));
  assert(await tiles().nth(1).locator('.athr-original-lottie-host svg').count());
  const coverDuration=await tiles().nth(1).locator('.cover').evaluate(node=>getComputedStyle(node).animationDuration);
  assert.equal(coverDuration,'0.16s');
  await page.waitForFunction(() => athrOriginalPlayers.size===0);
  assert(await tiles().nth(1).locator('.athr-original-lottie-host svg').count(), 'Completed SVG persists after player cleanup');
  await page.evaluate(() => {
    replaceTileWithType(getPopperMinesTiles()[2],'bomb',true);
    replaceTileWithType(getPopperMinesTiles()[3],'result-gem');
    replaceTileWithType(getPopperMinesTiles()[4],'bomb');
  });
  assert.equal(await tiles().nth(2).locator('.cover').evaluate(node=>getComputedStyle(node).animationDuration),'0.22s');
  assert.equal(await tiles().nth(3).locator('.athr-original-lottie-host').count(),0);
  assert.equal(await tiles().nth(4).locator('.athr-original-lottie-host').count(),0);
  assert.equal(await tiles().nth(3).locator(':scope > .gem:not(.cover)').evaluate(node=>getComputedStyle(node).opacity),'0.5');
  assert(await tiles().nth(4).isDisabled());
  // Replacing a live explosion must release its renderer, not keep a detached animation alive.
  await page.evaluate(() => replaceTileWithType(getPopperMinesTiles()[2],'normal'));
  assert.equal(await tiles().nth(2).locator('.athr-original-lottie-host').count(),0);
  assert.equal(await page.evaluate(()=>athrOriginalPlayers.size),0);
  await page.evaluate(() => {
    getPopperMinesTiles().forEach(tile=>replaceTileWithType(tile,'normal'));
    selectedMines=5; activeBetSession={id:1,minesCount:5};
    window.revealFinished=false;
    smoothRevealGem(getPopperMinesTiles()[0],'gem',()=>window.revealFinished=true);
  });
  assert(await tiles().nth(0).evaluate(tile=>tile.classList.contains('fetching')));
  await page.waitForTimeout(200);
  assert.equal(await tiles().nth(0).getAttribute('data-revealed'),'false');
  await page.waitForFunction(()=>window.revealFinished);
  assert.equal(await tiles().nth(0).getAttribute('data-revealed'),'true');
  assert.deepEqual(await page.evaluate(()=>({audioCalls,gemDecrements})),{audioCalls:1,gemDecrements:1});
  // Desktop and narrow layouts retain five equal square tracks.
  for (const width of [960,390]) {
    await page.setViewportSize({width,height:850});
    const rects=await tiles().evaluateAll(nodes=>nodes.map(node=>{
      const r=node.getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height};
    }));
    assert.equal(new Set(rects.slice(0,5).map(r=>r.y)).size,1);
    assert(rects[5].y>rects[0].y);
    for(const rect of rects) assert(Math.abs(rect.width-rect.height)<1,'Square tiles');
    assert(rects[4].x+rects[4].width<=width,'No horizontal overflow');
  }
  await page.setViewportSize({width:960,height:850});
  await page.evaluate(() => {
    selectedMines=23; activeBetSession={id:1,minesCount:23};
    replaceTileWithType(getPopperMinesTiles()[1],'bomb',true);
    replaceTileWithType(getPopperMinesTiles()[2],'result-gem');
    replaceTileWithType(getPopperMinesTiles()[3],'bomb');
    checkAndApplyWiggleAnimation();
  });
  await page.waitForTimeout(850);
  await page.screenshot({path:'.hoplite/artifacts/mines-animation-check.png'});
  const progressive = await page.evaluate(() => {
    getATHRMainGridTiles().forEach(tile => replaceTileWithType(tile, 'normal'));
    selectedMines=1; activeBetSession={id:2,minesCount:1};
    clickCounters={1:10}; clickedTilesDuringBet=new Set();
    checkAndApplyWiggleAnimation();
    const tile=getATHRMainGridTiles()[20],layer=tile.querySelector('.wiggle-layer');
    const animation=layer.getAnimations()[0];
    const initial=parseFloat(tile.style.getPropertyValue('--wiggle-angle'));
    clickCounters[1]=11; checkAndApplyWiggleAnimation();
    const stronger=parseFloat(tile.style.getPropertyValue('--wiggle-angle'));
    const sameAnimation=layer.getAnimations()[0]===animation;
    clickCounters[1]=23; checkAndApplyWiggleAnimation();
    return {initial,stronger,sameAnimation,capped:parseFloat(tile.style.getPropertyValue('--wiggle-angle'))};
  });
  assert(progressive.stronger>progressive.initial,'Every additional reveal increases wiggle strength');
  assert(progressive.sameAnimation,'Increasing strength preserves the live animation cycle');
  assert.equal(progressive.capped,1.95,'Mobile wiggle strength has a safe cap');
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.evaluate(()=>replaceTileWithType(getPopperMinesTiles()[4],'gem'));
  await page.waitForTimeout(100);
  assert.equal(await page.locator('.wiggling').first().evaluate(node=>getComputedStyle(node).animationName),'none');
  assert.equal(await page.evaluate(()=>athrOriginalPlayers.size),0);
  assert(await tiles().nth(4).locator('.athr-original-lottie-host svg').count());
  // A new round/configuration and a dropped-below-threshold state stop all motion.
  await page.evaluate(()=>{selectedMines=24; activeBetSession={id:1,minesCount:24};checkAndApplyWiggleAnimation();});
  assert.equal(await page.locator('.wiggling').count(),0);
  assert.equal(await page.evaluate(() => {
    const observer=new MutationObserver(()=>{});
    observer.observe(getATHRMainGrid(),{attributes:true,subtree:true});
    for(let i=0;i<20;i++)checkAndApplyWiggleAnimation();
    const count=observer.takeRecords().length;observer.disconnect();return count;
  }),0,'Unchanged idle motion checks do not churn the DOM');
  assert.equal(await page.locator('#outside').innerText(),'Unrelated tile');
  await page.evaluate(() => {
    // Never adopt a history preview, even when the main board is absent.
    getATHRMainGrid().remove();
    const modal=document.querySelector('[data-modal-card="true"]');
    const preview=document.createElement('div'); preview.dataset.testid='game-mines-board';
    preview.innerHTML=normalHTML; modal.appendChild(preview);
  });
  assert.equal(await page.evaluate(()=>getATHRMainGrid()),null);
  assert.deepEqual(pageErrors,[]);
  console.log(`PASS: all 24 thresholds, stable phase, fetching, embedded gem/mine playback, one-shot cleanup, dimmed results, desktop/mobile grid, reduced motion, and modal isolation (${path.basename(file)})`);

 } finally { await browser.close(); }
})().catch(error => {console.error(error); process.exitCode=1;});
