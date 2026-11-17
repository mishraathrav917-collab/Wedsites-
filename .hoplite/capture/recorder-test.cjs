const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { chromium } = require('../animation-tools/node_modules/playwright');
const source = fs.readFileSync('mines-animation-capture.js', 'utf8');
const lottie = JSON.stringify({v:'5.12.2',fr:60,ip:0,op:30,w:100,h:100,layers:[],assets:[]});
const svg = '<svg xmlns="http://www.w3.org/2000/svg"><path d="M0 0L4 4"/></svg>';
const tiles = Array.from({length:25}, (_, i) => `<button class="tile idle" data-testid="game-tile-${i+1}" data-game-tile-index="${i}" data-game-tile-status="idle" data-revealed="false" data-selected="false"><div class="wiggle-layer"><div class="cover idle"><img src="/assets/gem.svg"></div></div></button>`).join('');
const html = `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>
body{font:14px system-ui;background:#10212d;color:white} [data-testid=game-mines-board]{display:grid;grid-template-columns:repeat(5,50px);gap:5px} .tile{height:50px}.cover{background:#456;background-image:url("/assets/gem.svg?token=DO_NOT_EXPORT")}
.tile.selected .cover{background:purple}.tile.gem .cover{animation:nativeReveal 280ms ease both}.resetting .cover{animation:nativeReset 350ms ease both}
@keyframes nativeReveal{from{transform:scale(1);opacity:1}to{transform:scale(.7);opacity:0}}
@keyframes unrelatedAccountAnimation{to{opacity:0}}
@keyframes nativeReset{from{transform:scale(.75);opacity:0}to{transform:scale(1);opacity:1}}
@media(min-width:300px){.cover{border-radius:6px}}
</style></head><body><header>PRIVATE ACCOUNT HEADER 99999 USER secret-user</header><button id="bet">Start fixture</button><button id="cashout">Finish fixture</button><div data-testid="game-mines-board">${tiles}</div><script>
window.controlClicks=0; window.tileClicks=0; const board=document.querySelector('[data-testid="game-mines-board"]');
window.lottie={getRegisteredAnimations:()=>[{wrapper:board.children[0],animationData:${lottie}}]};
function reveal(tile){tile.className='tile gem';tile.dataset.revealed='true';tile.dataset.selected='false';tile.dataset.gameTileStatus='gem'; if(!tile.querySelector('lottie-player'))tile.insertAdjacentHTML('beforeend','<lottie-player src="/assets/gem.json"></lottie-player>');}
board.addEventListener('click',e=>{const tile=e.target.closest('button.tile');window.tileClicks++;if(board.querySelector('.gem')){board.classList.add('resetting');for(const t of board.children){t.className='tile idle';t.dataset.revealed='false';t.dataset.selected='false';t.dataset.gameTileStatus='idle';t.querySelector('lottie-player')?.remove();}setTimeout(()=>board.classList.remove('resetting'),400);}else if(tile){tile.classList.toggle('selected');tile.dataset.selected=String(tile.classList.contains('selected'));}});
document.querySelector('#bet').onclick=()=>{window.controlClicks++;[...board.querySelectorAll('[data-selected="true"]')].forEach((tile,i)=>setTimeout(()=>reveal(tile),i*360));};
document.querySelector('#cashout').onclick=()=>{window.controlClicks++;for(const t of board.children)reveal(t);};
</script></body></html>`;
(async()=>{
 const browser=await chromium.launch({executablePath:'/usr/local/bin/google-chrome',headless:true,args:['--no-sandbox']});
 try{
  const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,acceptDownloads:true});
  await context.addCookies([{name:'session',value:'DO_NOT_EXPORT',url:'https://stake.ac'}]);
  const requests=[],errors=[];
  await context.route('**/*',async route=>{const req=route.request(),u=new URL(req.url());
   if(req.isNavigationRequest())return route.fulfill({contentType:'text/html',body:html});
   const headers=await req.allHeaders();requests.push({path:u.pathname,method:req.method(),headers,resource:req.resourceType()});
   if(u.pathname==='/assets/gem.svg')return route.fulfill({contentType:'image/svg+xml',body:svg});
   if(u.pathname==='/assets/gem.json')return route.fulfill({contentType:'application/json',body:lottie});
   return route.abort();
  });
  const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));await page.goto('https://stake.ac/casino/games/mines');
  const initialRequests=requests.length;await page.addScriptTag({content:source});await page.waitForTimeout(250);
  assert.equal(requests.length,initialRequests,'snapshot serialization must not issue credentialed image requests');
  assert.equal(await page.evaluate(()=>controlClicks+tileClicks),0,'recorder never automates controls');
  await page.addScriptTag({content:source}); // Rerunning must not install duplicate listeners.
  await page.getByTestId('game-tile-1').click(); await page.waitForTimeout(140);
  await page.getByTestId('game-tile-2').click(); await page.waitForTimeout(140);
  await page.locator('#bet').click(); await page.waitForTimeout(950);
  await page.locator('#cashout').click(); await page.waitForTimeout(500);
  const downloadPromise=page.waitForEvent('download',{timeout:20000});
  await page.getByTestId('game-tile-5').click();
  const download=await downloadPromise;
  const out=path.resolve('.hoplite/artifacts/mines-capture-test.zip');await download.saveAs(out);
  const report=await page.evaluate(()=>__minesAnimationCapture.report);
  assert.equal(report.reason,'board-reset');
  assert(report.snapshots.some(s=>s.tiles.some(t=>t.selected==='true')),'purple selection captured');
  assert(report.snapshots.some(s=>s.tiles.filter(t=>t.revealed==='true').length===1),'first sequential reveal captured');
  assert(report.snapshots.some(s=>s.tiles.filter(t=>t.revealed==='true').length===2),'second sequential reveal captured');
  assert(report.snapshots.some(s=>s.tiles.every(t=>t.revealed==='true')),'cashout results captured');
  assert(report.snapshots.at(-1).tiles.every(t=>t.revealed==='false'),'reset captured');
  assert(report.animations.some(a=>a.name==='nativeReveal'),'original reveal keyframes captured');
  assert(report.animations.some(a=>a.name==='nativeReset'),'original reset keyframes captured');
  assert(report.assets.some(a=>a.source==='https://stake.ac/assets/gem.json'&&a.bytes===Buffer.byteLength(lottie)));
  const fetches=requests.filter(r=>r.resource==='fetch');assert(fetches.length>=2);assert(fetches.every(r=>!r.headers.cookie&&!r.headers.authorization),'asset fetch must omit session credentials');
  assert(requests.every(r=>r.method==='GET'&&r.path.startsWith('/assets/')),'no account or gambling requests');
  assert.equal(JSON.stringify(report).includes('DO_NOT_EXPORT'),false);assert.equal(JSON.stringify(report).includes('PRIVATE ACCOUNT HEADER'),false);
  assert.deepEqual(errors,[]);assert.equal(await page.evaluate(()=>controlClicks),2);assert.equal(await page.evaluate(()=>tileClicks),3);
  await page.evaluate(()=>__minesAnimationCapture.cleanup());
  // CSS-only/manual recordings must still download with an honest missing-source warning.
  const second=await context.newPage();await second.goto('https://stake.ac/casino/games/mines');await second.evaluate(()=>{delete window.lottie;document.querySelectorAll('img').forEach(n=>n.remove());});const chooserPromise=second.waitForEvent('filechooser');await second.evaluate(fs.readFileSync('.hoplite/capture/console-loader.js','utf8'));const chooser=await chooserPromise;await chooser.setFiles(path.resolve('mines-animation-capture.js'));await second.waitForFunction(()=>window.__minesAnimationCapture?.active===true);
  const manualPromise=second.waitForEvent('download');await second.evaluate(()=>__minesAnimationCapture.finish());const manual=await manualPromise;await manual.saveAs(path.resolve('.hoplite/artifacts/mines-capture-manual-test.zip'));
  const manualReport=await second.evaluate(()=>__minesAnimationCapture.report);assert.equal(manualReport.reason,'manual');assert(manualReport.warnings.some(w=>w.includes('No original Lottie/JSON')));
  console.log('PASS read-only mobile recorder: original CSS/keyframes/Lottie/assets, purple selection, sequential reveals, cashout/reset automatic ZIP, manual ZIP, credential omission, privacy and cleanup.');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
