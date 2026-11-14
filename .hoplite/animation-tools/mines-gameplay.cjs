const fs=require('fs'),assert=require('node:assert/strict'),acorn=require('acorn');
const {chromium}=require('playwright');
const file=process.argv[2] || 'original-file-animation-fixed.user.js';
const raw=fs.readFileSync(file,'utf8');
const ast=acorn.parse(raw,{ecmaVersion:'latest'});
const main=ast.body.find(n=>n.type==='ExpressionStatement'&&n.expression.type==='CallExpression'&&n.expression.callee.type==='FunctionExpression'&&raw.slice(n.start,n.end).includes('function beginBetSession(')).expression.callee;
const hook=`
window.__gameTest={
 ready(mines=1){
  settings.enableFakeBalance=true;settings.enableFakeMines=true;settings.preDecideBombLocations=false;settings.showBalanceCard=false;
  settings.displayAmountMode='USD';settings.customBombLocations=[];settings.customGemLocations=[];
  customBombLocations=null;customGemLocations=null;preDecidedBombLocations=null;preDecidedSafeLocations=null;
  setActiveGameCurrency('USDT',{syncStake:false});setCryptoBalance('USDT',1000);
  getATHRMinesControl().value=String(mines);
  const board=document.querySelector('[data-testid="game-mines-board"]');board.innerHTML='';
  for(let i=0;i<25;i++){const t=document.createElement('template');t.innerHTML=normalHTML;const tile=t.content.firstElementChild;tile.dataset.gameTileIndex=String(i);tile.dataset.testid='game-tile-'+(i+1);board.append(tile);}
  const input=document.querySelector(FAKE_INPUT_SELECTOR);input.value='10';input.dispatchEvent(new Event('input',{bubbles:true}));
  document.getElementById('balance-ui').style.display='none';document.querySelector('#athr-v26-wallet-editor-root .av26-backdrop')?.classList.remove('is-open');
 },
 state:()=>({balance:currentBalance,session:activeBetSession,cashoutProcessing,bombHit,loading:athrBetGridLoading,selected:[...preSelectedTilesSet],clicked:[...clickedTilesDuringBet]}),
 cancel:()=>{if(activeBetSession)executeCashoutLogic();},
 stop:finishBetSession
};`;
const source=raw.slice(0,main.body.end-1)+hook+raw.slice(main.body.end-1);
(async()=>{
 const browser=await chromium.launch({executablePath:'/usr/local/bin/google-chrome',headless:true,args:['--no-sandbox']});
 try{
  const context=await browser.newContext({viewport:{width:430,height:1040}});
  const page=await context.newPage();const errors=[],logs=[];
  page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')logs.push(m.text().slice(0,250));});
  await page.addInitScript({content:require('./userscript-test-env.cjs')});page.on('dialog',d=>d.accept());
  await page.route('**/*',route=>route.request().isNavigationRequest()?route.fulfill({contentType:'text/html',body:`<!DOCTYPE html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"></head><body style="background:#0f212e;color:white;font:14px system-ui;margin:14px"><p>Local demo • no account or transactions</p><div data-testid="game-mines"><div data-testid="game-mines-board"></div></div><div class="input-wrap"><input data-testid="input-game-amount" value="10" type="number"></div><button data-testid="bet-button" style="width:100%;padding:18px;background:#1475e1;color:white;border:0;border-radius:8px"><span data-ds-text="true">Bet</span></button><button data-testid="game-random-pick">Random Pick</button><input type="range" min="1" max="24" step="1" value="1"><input data-testid="gems-count" value="24" readonly></body></html>`}):route.abort());
  await page.goto('https://stake.ac/casino/games/mines');await page.addScriptTag({content:source});
  await page.waitForSelector('#fake-bet-input');assert.equal(await page.evaluate(()=>window.fakeMinesScriptActive),true);
  await page.evaluate(()=>window.__gameTest.ready());
  await page.getByTestId('game-tile-21').click();await page.getByTestId('game-tile-22').click();await page.getByTestId('game-tile-23').click();
  assert.equal(await page.locator('button.tile[data-selected="true"]').count(),3);
  await page.evaluate(()=>{
   window.revealLog=[];window.fetchLog=[];
   new MutationObserver(records=>{
    for(const record of records){const t=record.target;if(t.matches?.('button.tile')){
     if(record.attributeName==='data-revealed'&&t.dataset.revealed==='true'&&!revealLog.some(e=>e.index===t.dataset.gameTileIndex))revealLog.push({index:t.dataset.gameTileIndex,time:performance.now()});
     if(record.attributeName==='class'&&t.classList.contains('fetching')&&!fetchLog.some(e=>e.index===t.dataset.gameTileIndex))fetchLog.push({index:t.dataset.gameTileIndex,time:performance.now()});
    }}
   }).observe(document.querySelector('[data-testid="game-mines-board"]'),{subtree:true,attributes:true,attributeFilter:['data-revealed','class']});
  });
  await page.getByTestId('bet-button').click();
  await page.waitForFunction(()=>window.revealLog.length>=3,{},{timeout:6000}).catch(async e=>{console.log(JSON.stringify(await page.evaluate(()=>({state:__gameTest.state(),reveals:revealLog,fetches:fetchLog,btn:document.querySelector('[data-testid="cashout-button"]')?.outerHTML,selected:[...document.querySelectorAll('button.tile[data-selected="true"]')].map(t=>t.dataset.gameTileIndex)}))));console.log({errors,logs});throw e;});
  const evidence=await page.evaluate(()=>({reveals:revealLog,fetches:fetchLog,state:__gameTest.state()}));
  console.log(JSON.stringify(evidence));
  assert.deepEqual(evidence.reveals.map(e=>e.index),['20','21','22']);
  assert.equal(await page.getByTestId('cashout-button').isEnabled(),true,'Cashout must be enabled after safe gems');
  for(let i=1;i<3;i++)assert(evidence.fetches[i].time>=evidence.reveals[i-1].time,'Next tile waits until previous reveal');
  assert.equal(evidence.state.balance,990);
  await page.screenshot({path:'.hoplite/artifacts/mines-cashout-sequential.png'});
  await page.getByTestId('cashout-button').click();
  await page.waitForFunction(()=>!__gameTest.state().session,{},{timeout:6000});
  assert(await page.getByTestId('bet-button').isVisible());
  assert.deepEqual(errors,[]);assert.deepEqual(logs,[]);
  console.log('PASS: purple preselection auto-opens sequentially, Cashout enabled, one bet debit and completion');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
