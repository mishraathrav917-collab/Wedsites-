const fs=require('fs'),assert=require('node:assert/strict'),acorn=require('acorn');
const {chromium}=require('playwright');
const file=process.argv[2] || 'original-file-animation-fixed.user.js';
const raw=fs.readFileSync(file,'utf8');
const ast=acorn.parse(raw,{ecmaVersion:'latest'});
const main=ast.body.find(node=>node.type==='ExpressionStatement' && node.expression.type==='CallExpression' && node.expression.callee.type==='FunctionExpression' && raw.slice(node.start,node.end).includes('function beginBetSession(')).expression.callee;
const hook=`
window.__walletTest = {
 bridge: createATHRV26WalletBridge(), getCryptoBalance, setCryptoBalance, adjustCryptoBalance,
 getBetSessionCurrency, beginBetSession, finishBetSession, ensureATHRReplacementWallet,
 openWallet: () => athrV26WalletEditor.open(),
 getState: () => ({currency:activeGameCurrency, balance:currentBalance, wallets:{...cryptoBalances}, session:activeBetSession}),
 setRates: values => {Object.assign(CRYPTO_RATES,values);updateBalanceUI();},
 setCurrency: code => setActiveGameCurrency(code,{syncStake:false}),
 reset: () => {finishBetSession();cryptoBalances=createEmptyCryptoBalances();currentBalance=0;settings.saveBalance=true;settings.enableFakeBalance=true;updateBalanceUI();}
};
`;
const source=raw.slice(0,main.body.end-1)+hook+raw.slice(main.body.end-1);
(async()=>{
 const browser=await chromium.launch({executablePath:'/usr/local/bin/google-chrome',headless:true,args:['--no-sandbox']});
 try {
  const context=await browser.newContext({viewport:{width:390,height:844}});
  const page=await context.newPage();
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  page.on('dialog',dialog=>dialog.accept());
  await page.route('**/*',route=>route.request().isNavigationRequest()?route.fulfill({contentType:'text/html',body:'<!DOCTYPE html><html><head></head><body style="background:#0f212e;color:white"><main><h1>Local Mines wallet fixture</h1><p>No real account or transactions</p><input type="range" min="1" max="24" step="1" value="1"></main></body></html>'}):route.abort());
  await page.addInitScript({content:require('./userscript-test-env.cjs')});
  await page.goto('https://stake.ac/casino/games/mines');
  await page.addScriptTag({content:source});
  await page.waitForSelector('#athr-v26-wallet-editor-root .av26-fab');
  await page.evaluate(()=>{
    const api=window.__walletTest;
    api.reset();api.setRates({BTC:70000,ETH:3500,USDT:1});api.setCurrency('USDT');
    api.bridge.setBalance('USDT',1000);api.openWallet();
  });
  await page.waitForSelector('#athr-v26-wallet-editor-root .av26-backdrop',{state:'visible'});
  assert.equal(await page.locator('#athr-v26-wallet-editor-root select.av26-select').inputValue(),'USDT');
  assert.equal(Number(await page.locator('#athr-v26-wallet-editor-native').inputValue()),1000);
  await page.locator('#athr-v26-wallet-editor-native').fill('1500');
  await page.locator('#athr-v26-wallet-editor-root [data-action="apply"]').click();
  assert.equal(await page.evaluate(()=>window.__walletTest.getCryptoBalance('USDT')),1500);
  await page.locator('#athr-v26-wallet-editor-root select.av26-select').selectOption('BTC');
  await page.locator('#athr-v26-wallet-editor-native').fill('2');
  await page.locator('#athr-v26-wallet-editor-root [data-action="apply"]').click();
  assert.equal(await page.evaluate(()=>window.__walletTest.getCryptoBalance('BTC')),140000);
  assert.equal(Number(await page.locator('#athr-v26-wallet-editor-usd').inputValue()),140000);
  // A $7,000 local bet is 0.1 BTC: the same USD ledger drives the editor and Mines.
  await page.evaluate(()=>{const api=window.__walletTest;api.beginBetSession(7000);api.adjustCryptoBalance('BTC',-7000,{save:false});api.ensureATHRReplacementWallet();});
  assert.equal(Number(await page.locator('#athr-v26-wallet-editor-native').inputValue()),1.9);
  const locked=await page.evaluate(()=>{
    const api=window.__walletTest;
    const requested=api.bridge.setCurrency('ETH');
    api.bridge.setBalance('ETH',3);
    return {requested,...api.getState()};
  });
  assert.equal(locked.currency,'BTC');assert.equal(locked.requested,'BTC');
  assert.equal(locked.wallets.ETH,10500);assert.equal(locked.balance,133000);
  await page.evaluate(()=>{const api=window.__walletTest;api.adjustCryptoBalance('BTC',14000,{save:false});api.finishBetSession();api.ensureATHRReplacementWallet();});
  assert.equal(Number(await page.locator('#athr-v26-wallet-editor-native').inputValue()),2.1);
  // External refreshes update the wallet list but do not destroy a user's in-progress edit.
  await page.locator('#athr-v26-wallet-editor-native').fill('2.25');
  await page.evaluate(()=>{const api=window.__walletTest;api.adjustCryptoBalance('BTC',7000,{save:false});api.ensureATHRReplacementWallet();});
  assert.equal(await page.locator('#athr-v26-wallet-editor-native').inputValue(),'2.25');
  assert.equal(await page.evaluate(()=>window.__walletTest.bridge.getBalances().btc),2.2);
  await page.locator('#athr-v26-wallet-editor-root [data-action="apply"]').click();
  assert.equal(await page.evaluate(()=>window.__walletTest.getCryptoBalance('BTC')),157500);
  assert.equal(await page.locator('#balance-ui #balance-controls').isVisible(),false);
  assert.equal(await page.locator('#athr-v26-wallet-editor-root .av26-backdrop').count(),1);
  assert.equal(await page.locator('#athr-v26-wallet-editor-root .av26-fab').count(),1);
  const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('stake_mines_crypto_balances_v2')));
  assert.equal(saved.BTC,157500);
  await page.locator('#athr-v26-wallet-editor-root .av26-card').evaluate(node=>node.scrollTop=0);
  await page.screenshot({path:'.hoplite/artifacts/v26-wallet-mobile.png'});
  // The first install may import a v26 map, but all new edits have only one persisted ledger.
  assert.equal(await page.evaluate(()=>localStorage.getItem('athr_balances')),null);
  const sibling=await context.newPage();
  await sibling.route('**/*',route=>route.fulfill({contentType:'text/html',body:'<!DOCTYPE html><html><body></body></html>'}));
  await sibling.goto('https://stake.ac/wallet-sync-fixture');
  await sibling.evaluate(()=>{
    const saved=JSON.parse(localStorage.getItem('stake_mines_crypto_balances_v2'));saved.BTC=140000;
    localStorage.setItem('stake_mines_crypto_balances_v2',JSON.stringify(saved));
  });
  await page.waitForFunction(()=>window.__walletTest.getCryptoBalance('BTC')===140000);
  await sibling.close();
  await page.locator('#athr-v26-wallet-editor-root [data-action="close"]').click();
  await page.evaluate(()=>window.__walletTest.openWallet());
  assert.equal(Number(await page.locator('#athr-v26-wallet-editor-native').inputValue()),2);
  // Reload restores the same USD value and converts it just once.
  await page.reload();await page.addScriptTag({content:source});await page.waitForSelector('#athr-v26-wallet-editor-root .av26-fab');
  assert.equal(await page.evaluate(()=>window.__walletTest.getCryptoBalance('BTC')),140000);
  await page.evaluate(()=>{window.__walletTest.setCurrency('BTC');window.__walletTest.openWallet();});
  assert.equal(Number(await page.locator('#athr-v26-wallet-editor-native').inputValue()),2);
  await page.locator('#athr-v26-wallet-editor-root [data-action="clear-all"]').click();
  assert(await page.evaluate(()=>Object.values(window.__walletTest.getState().wallets).every(value=>value===0)));
  const migrationContext=await browser.newContext({viewport:{width:390,height:844}});
  const migration=await migrationContext.newPage();
  await migration.addInitScript({content:require('./userscript-test-env.cjs')});
  await migration.route('**/*',route=>route.request().isNavigationRequest()?route.fulfill({contentType:'text/html',body:'<!DOCTYPE html><html><body></body></html>'}):route.abort());
  await migration.goto('https://stake.ac/casino/games/mines');
  await migration.evaluate(()=>localStorage.setItem('athr_balances',JSON.stringify({btc:0.5,usdt:123.45678901})));
  await migration.addScriptTag({content:source});await migration.waitForSelector('#athr-v26-wallet-editor-root .av26-fab');
  assert.equal(await migration.evaluate(()=>window.__walletTest.getCryptoBalance('BTC')),35000);
  await migration.evaluate(()=>window.__walletTest.openWallet());
  assert.equal(Number(await migration.locator('#athr-v26-wallet-editor-native').inputValue()),123.45678901);
  await migration.locator('#athr-v26-wallet-editor-root [data-action="apply"]').click();
  assert.equal(await migration.evaluate(()=>window.__walletTest.getCryptoBalance('USDT')),123.45678901);
  await migration.evaluate(()=>window.__walletTest.bridge.setBalance('BTC',1));
  await migration.reload();await migration.addScriptTag({content:source});await migration.waitForSelector('#athr-v26-wallet-editor-root .av26-fab');
  assert.equal(await migration.evaluate(()=>window.__walletTest.getCryptoBalance('BTC')),70000,'Migration must not replace newer canonical funds on reload');
  await migrationContext.close();
  assert.equal(await page.evaluate(()=>window.fakeMinesScriptActive),true);
  assert.deepEqual(errors,[]);
  console.log('PASS: full-script v26 wallet editor, native/USD conversion, shared debit/payout ledger, bet currency lock, editing preservation, persistence, cross-tab refresh, and clear wallets');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
