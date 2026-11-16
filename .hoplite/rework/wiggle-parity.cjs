// Popper trigger/cadence parity, with progressive amplitude after each additional reveal.
const fs=require('fs'),assert=require('node:assert/strict'),acorn=require('../animation-tools/node_modules/acorn');const {chromium}=require('../animation-tools/node_modules/playwright');
const popperSrc=fs.readFileSync('.hoplite/attachments/art_upload_c273ab65123d4e38bbf86f45d4d02091/popper larp bug fixqq122chocooooo.user (1).js','utf8');
const names=new Set(['WIGGLE_LAYER_HTML','WIGGLE_THRESHOLD_BY_MINES','getWiggleClickThreshold','ensureTileWiggleStyles','applyWiggleToRemainingTiles','resetWiggleAnimation','checkAndApplyWiggleAnimation','getSelectedMinesCount']);
const parts=[];(function walk(n){if(!n||typeof n!=='object')return;if(n.type==='FunctionDeclaration'&&names.has(n.id.name)){parts.push(popperSrc.slice(n.start,n.end));return;}if(n.type==='VariableDeclaration'&&n.declarations.some(d=>names.has(d.id.name))){parts.push(popperSrc.slice(n.start,n.end));return;}for(const v of Object.values(n)){if(Array.isArray(v))v.forEach(walk);else if(v&&typeof v==='object'&&v.type)walk(v);}})(acorn.parse(popperSrc,{ecmaVersion:'latest'}));
assert.equal(parts.length,names.size,'All Popper wiggle pieces extracted');
const popperScript=`(()=>{const clickCounters={};const clickedTilesDuringBet=new Set();${parts.join('\n')}
window.__w={check:checkAndApplyWiggleAnimation,reset:resetWiggleAnimation,threshold:getWiggleClickThreshold,setClicks:(m,k)=>{for(const key of Object.keys(clickCounters))delete clickCounters[key];clickCounters[m]=k;},begin:()=>{},finish:()=>{}};})();`;
const raw=fs.readFileSync(process.argv[2] || 'original-file-animation-fixed.user.js','utf8'),ast=acorn.parse(raw,{ecmaVersion:'latest'}),main=ast.body.find(n=>n.type==='ExpressionStatement'&&n.expression?.callee?.type==='FunctionExpression'&&raw.slice(n.start,n.end).includes('function beginBetSession(')).expression.callee;
const hook=`window.__w={check:checkAndApplyWiggleAnimation,reset:resetWiggleAnimation,threshold:getWiggleClickThreshold,setClicks:(m,k)=>{for(const key of Object.keys(clickCounters))delete clickCounters[key];clickCounters[m]=k;},begin:()=>{if(activeBetSession)finishBetSession();bombHit=false;cashoutProcessing=false;return beginBetSession(1);},finish:()=>finishBetSession()};`;
const mainScript=raw.slice(0,main.body.end-1)+hook+raw.slice(main.body.end-1);
const tile=i=>`<button class="tile idle svelte-1x9fqyl" data-game-tile-status="idle" data-game-tile-index="${i}" data-testid="game-tile-${i+1}" data-revealed="false" data-selected="false"><div data-testid="tile-wiggle-layer" class="wiggle-layer svelte-1x9fqyl"><div class="cover idle svelte-1x9fqyl"></div></div></button>`;
const body=`<!doctype html><html><head><meta charset="utf-8"></head><body style="background:#0f212e"><input id="fake-bet-input" type="number" value="1"><div data-testid="mines-count-slider" class="mines-count"><input type="range" aria-label="Mines" min="1" max="24" step="1" value="1"></div><div data-testid="game-mines-board" style="display:grid;grid-template-columns:repeat(5,60px);gap:8px">${Array.from({length:25},(_, i)=>tile(i)).join('')}</div></body></html>`;
async function open(browser,script,isMain){const context=await browser.newContext({viewport:{width:390,height:844}});if(isMain)await context.addInitScript({content:require('../animation-tools/userscript-test-env.cjs')});await context.route('**/*',r=>r.request().isNavigationRequest()?r.fulfill({contentType:'text/html',body}):r.abort());const page=await context.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));await page.goto('https://stake.ac/casino/games/mines');await page.addScriptTag({content:script});if(isMain)await page.waitForFunction(()=>window.fakeMinesScriptActive===true,null,{timeout:5000});return {page,errors};}
const snapshot=(page,m,k)=>page.evaluate(([m,k])=>{const range=document.querySelector('input[type=range]');range.value=String(m);range.dispatchEvent(new Event('input',{bubbles:true}));range.dispatchEvent(new Event('change',{bubbles:true}));
  window.__w.reset();window.__w.begin();
  const tiles=[...document.querySelectorAll('[data-testid="game-mines-board"] > button.tile')];
  tiles.forEach((t,i)=>{const revealed=i<k;t.setAttribute('data-revealed',revealed?'true':'false');t.classList.toggle('gem',revealed);t.classList.toggle('idle',!revealed);t.setAttribute('data-game-tile-status',revealed?'gem':'idle');});
  window.__w.setClicks(m,k);window.__w.check();
  const vars=['--wiggle-angle','--wiggle-distance','--wiggle-lift','--wiggle-drop','--wiggle-duration','--wiggle-delay'];
  const out=tiles.map(t=>{const layer=t.querySelector('.wiggle-layer');const anim=layer?.getAnimations?.()[0];const wiggling=!!layer?.classList.contains('wiggling');return {wiggling,vars:wiggling?vars.map(v=>t.style.getPropertyValue(v)):null,timing:wiggling&&anim?(({duration,delay,easing,iterations})=>({duration,delay,easing,iterations}))(anim.effect.getTiming()):null,frames:wiggling&&anim?anim.effect.getKeyframes().map(f=>({offset:f.offset,transform:f.transform})):null};});
  window.__w.finish&&window.__w.finish();return {threshold:window.__w.threshold(m),tiles:out};},[m,k]);
(async()=>{const browser=await chromium.launch({executablePath:'/usr/local/bin/google-chrome',headless:true,args:['--no-sandbox']});try{
const popper=await open(browser,popperScript,false),mainPage=await open(browser,mainScript,true);
let cases=0,wigglingCases=0;const table=[];
for(let m=1;m<=24;m++){const pt=await popper.page.evaluate(m=>window.__w.threshold(m),m),mt=await mainPage.page.evaluate(m=>window.__w.threshold(m),m);assert.equal(mt,pt,`threshold for ${m} mines`);table.push(`${m}:${pt===Infinity||pt===null?'none':pt}`);
  for(let k=0;k<=25-m;k++){const a=await snapshot(popper.page,m,k),b=await snapshot(mainPage.page,m,k);
    const strength=Number.isFinite(pt)?1+Math.min(2,Math.max(0,k-pt)*0.2):1;
    for(let i=0;i<a.tiles.length;i++){
      const reference=a.tiles[i],actual=b.tiles[i],label=`${m} mines, ${k} reveals, tile ${i}`;
      assert.equal(actual.wiggling,reference.wiggling,label+' eligibility');
      if(!reference.wiggling)continue;
      assert.deepEqual(actual.timing,reference.timing,label+' uninterrupted cadence and phase');
      assert.deepEqual(actual.vars.slice(4),reference.vars.slice(4),label+' duration and phase variables');
      for(let v=0;v<4;v++)assert(Math.abs(parseFloat(actual.vars[v])-parseFloat(reference.vars[v])*strength)<0.00006,label+' progressive amplitude');
      assert.deepEqual(actual.frames.map(f=>f.offset),reference.frames.map(f=>f.offset),label+' keyframe offsets');
      for(let f=0;f<actual.frames.length;f++){
        const numbers=t=>t.match(/translate3d\(([^,]+), ([^,]+), ([^)]+)\) rotate\(([^)]+)\)/).slice(1).map(parseFloat);
        const expected=numbers(reference.frames[f].transform),motion=numbers(actual.frames[f].transform);
        for(let v=0;v<motion.length;v++)assert(Math.abs(motion[v]-expected[v]*strength)<0.00006,label+' progressive transform');
      }
    }
    cases++;if(a.tiles.some(t=>t.wiggling))wigglingCases++;}}
assert.deepEqual(popper.errors,[]);assert.deepEqual(mainPage.errors,[]);
console.log(`PASS progressive wiggle for 1-24 mines: ${cases} board states (${wigglingCases} wiggling), reference triggers/cadence preserved and strength increases to a safe cap; thresholds ${table.join(' ')}`);
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
