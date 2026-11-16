const fs=require('fs'),assert=require('node:assert/strict'),acorn=require('../animation-tools/node_modules/acorn');const {chromium}=require('../animation-tools/node_modules/playwright');
const raw=fs.readFileSync('original-file-animation-fixed.user.js','utf8'),ast=acorn.parse(raw,{ecmaVersion:'latest'}),main=ast.body.find(n=>n.type==='ExpressionStatement'&&n.expression?.callee?.type==='FunctionExpression'&&raw.slice(n.start,n.end).includes('function beginBetSession(')).expression.callee;
const v26=fs.readFileSync('.hoplite/attachments/art_upload_735078302a8445b8a4f8955a133032db/athr-v26.user.js','utf8');
const listOf=name=>[...v26.match(new RegExp(`const ${name} = \\[([\\s\\S]*?)\\];`))[1].matchAll(/'([A-Z0-9]+)'/g)].map(m=>m[1]);
const coins=listOf('CRYPTO_COINS'),fiats=listOf('LOCAL_FIATS'),all=[...coins,...fiats];
const hook=`window.__cur={bridge:createATHRV26WalletBridge(),open:()=>athrV26WalletEditor.open(),get:c=>Number(athr26Balances[c.toLowerCase()]),begin:beginBetSession,finish:finishBetSession,adjust:adjustCryptoBalance,setActive:c=>{manualActiveCurrency=c;activeGameCurrency=c;selectedBalanceCurrency=c;},supported:()=>[...SUPPORTED_CURRENCY_CODES],rate:c=>Number(CRYPTO_RATES[c])||Number(CRYPTO_RATE_DEFAULTS[c]),icon:c=>getCurrencyIconSVG(c),fmt:(u,c)=>formatCryptoDisplayAmount(u,c),name:c=>CRYPTO_CURRENCIES[c].name};`;
const script=raw.slice(0,main.body.end-1)+hook+raw.slice(main.body.end-1);
(async()=>{const browser=await chromium.launch({executablePath:'/usr/local/bin/google-chrome',headless:true,args:['--no-sandbox']});try{
const context=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true});await context.addInitScript({content:require('../animation-tools/userscript-test-env.cjs')});
await context.route('**/*',r=>r.request().isNavigationRequest()?r.fulfill({contentType:'text/html',body:'<!doctype html><html><head><meta charset="utf-8"></head><body style="background:#0f212e"><input id="fake-bet-input" type="number" value="10"><input type="range" min="1" max="24" step="1" value="3"></body></html>'}):r.abort());
const page=await context.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));await page.goto('https://stake.ac/casino/games/mines');await page.addScriptTag({content:script});await page.waitForFunction(()=>window.fakeMinesScriptActive===true,null,{timeout:5000});
const supported=await page.evaluate(()=>__cur.supported());
for(const c of all) assert(supported.includes(c),`${c} must be supported`);
const bridgeCodes=await page.evaluate(()=>__cur.bridge.currencies);
for(const c of all) assert(bridgeCodes.includes(c),`${c} must reach the Tools panel editor`);
const results=await page.evaluate(([list,fiatList])=>list.map(c=>{__cur.bridge.setBalance(c,1234.56);const before=__cur.get(c);__cur.setActive(c);const rate=__cur.rate(c);const round=__cur.begin(10*rate);__cur.adjust(c,-10*rate,{unitRate:round.walletRate});const afterBet=__cur.get(c);__cur.adjust(c,25*rate,{unitRate:round.walletRate});__cur.finish();return {c,before,afterBet,afterWin:__cur.get(c),rate,icon:/^<svg[\s\S]*<\/svg>$/.test(__cur.icon(c)),fmt:__cur.fmt(5*rate,c),name:__cur.name(c),fiat:fiatList.includes(c)};}),[all,fiats]);
for(const r of results){assert(r.rate>0,`${r.c} rate`);assert.equal(r.before,1234.56,`${r.c} set balance`);assert(Math.abs(r.afterBet-1224.56)<1e-6,`${r.c} bet debit ${r.afterBet}`);assert(Math.abs(r.afterWin-1249.56)<1e-6,`${r.c} payout ${r.afterWin}`);assert(r.icon,`${r.c} icon`);assert.equal(r.fmt,r.fiat?'5.00':'5.00000000',`${r.c} display precision`);assert(r.name&&r.name.length>1,`${r.c} name`);}
await page.evaluate(()=>{__cur.bridge.setCurrency('INR');__cur.open();});await page.waitForSelector('#sudo-balance-modal',{state:'visible'});await page.waitForTimeout(300);
const options=await page.locator('#sudo-balance-modal select option').evaluateAll(o=>o.map(x=>x.value));
for(const c of all) assert(options.includes(c),`${c} in editor currency list`);
assert.equal(Number(await page.locator('#sudo-currency-input').inputValue()),1249.56,'Editor shows synced INR balance');
assert.deepEqual(errors,[]);console.log(`PASS all ${coins.length} coins + ${fiats.length} local currencies: set balance, bet debit, payout, icon, name, precision and Tools-panel editor list/sync`);
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
