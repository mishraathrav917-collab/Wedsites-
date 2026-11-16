const { chromium } = require('playwright');
(async () => {
 const browser = await chromium.launch({executablePath:'/usr/local/bin/google-chrome', headless:true, args:['--no-sandbox']});
 const page = await browser.newPage();
 await page.setContent('<h1>Animation test</h1>');
 console.log(await page.title(), await page.locator('h1').textContent());
 await browser.close();
})();
