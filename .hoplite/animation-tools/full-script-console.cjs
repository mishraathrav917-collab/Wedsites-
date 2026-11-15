const fs=require('fs');
const {chromium}=require('playwright');
(async()=>{
 const browser=await chromium.launch({executablePath:'/usr/local/bin/google-chrome',headless:true,args:['--no-sandbox']});
 try {
  const page=await browser.newPage({viewport:{width:390,height:844}});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',message=>{if(message.type()==='error')console.log(message.text().slice(0,500))});
  await page.route('**/*',route=>route.request().isNavigationRequest()?route.fulfill({contentType:'text/html',body:'<!DOCTYPE html><html><head></head><body><main><h1>Offline Mines integration</h1></main></body></html>'}):route.abort());
  await page.addInitScript({content:require('./userscript-test-env.cjs')});
  await page.goto('https://stake.ac/casino/games/mines');
  await page.addScriptTag({content:fs.readFileSync('original-file-animation-fixed.user.js','utf8')});
  await page.waitForTimeout(1400);
  console.log(JSON.stringify({errors,active:await page.evaluate(()=>window.fakeMinesScriptActive),panels:await page.locator('#balance-ui').count(),v26:await page.locator('#sudo-modal').count()}));
  await page.screenshot({path:'.hoplite/artifacts/full-script-smoke.png'});
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
