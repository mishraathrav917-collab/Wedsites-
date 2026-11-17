const fs=require('fs'),assert=require('node:assert/strict');
const acorn=require('../animation-tools/node_modules/acorn');
const {chromium}=require('../animation-tools/node_modules/playwright');
const source=fs.readFileSync('original-file-animation-fixed.user.js','utf8'),ast=acorn.parse(source,{ecmaVersion:'latest'}),decls=new Map();
function walk(n){if(!n||typeof n!=='object')return;if(n.type==='FunctionDeclaration')decls.set(n.id.name,source.slice(n.start,n.end));if(n.type==='VariableDeclaration')for(const d of n.declarations)if(d.id.type==='Identifier')decls.set(d.id.name,n.kind+' '+source.slice(d.start,d.end)+';');for(const v of Object.values(n)){if(Array.isArray(v))v.forEach(walk);else if(v&&typeof v==='object')walk(v);}}
walk(ast);
const names=['getATHRMainGrid','getATHRMainGridTiles','addStyles','installATHRV572NativeVisualFixes','normalHTML','preSelectedTilesSet','toggleIdleTilePurpleSelection'];
const bootstrap='const getSelectedMinesCount=()=>1;\n'+names.map(n=>{assert(decls.has(n),n);return decls.get(n);}).join('\n');
(async()=>{const browser=await chromium.launch({executablePath:'/usr/local/bin/google-chrome',headless:true,args:['--no-sandbox']});try{
 const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:1});const page=await context.newPage();
 await page.setContent('<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="background:#0f212e;color:#fff;font:14px system-ui"><p>Local demo — selected native tile faces</p><div data-testid="game-mines"><div data-testid="game-mines-board"></div></div></body></html>');
 await page.addStyleTag({content:'.tile-top.svelte-1x9fqyl{position:absolute;inset:0;background:#2f4553;border-radius:8px}.tile-bottom.svelte-1x9fqyl{position:absolute;inset:0;background:#213743;border-radius:8px}.tile:hover .tile-top.svelte-1x9fqyl{background:#557086}'});
 await page.addScriptTag({content:bootstrap});await page.evaluate(()=>{
 const board=getATHRMainGrid();for(let i=0;i<25;i++){const t=document.createElement('template');t.innerHTML=normalHTML;const tile=t.content.firstElementChild;tile.dataset.gameTileIndex=i;tile.dataset.testid='game-tile-'+(i+1);board.append(tile);}addStyles();installATHRV572NativeVisualFixes();
 board.addEventListener('click',e=>{const tile=e.target.closest('button.tile');if(tile)toggleIdleTilePurpleSelection(tile,getATHRMainGridTiles().indexOf(tile));});
 });
 const tile=page.getByTestId('game-tile-1');await tile.tap();assert.equal(await tile.getAttribute('data-selected'),'true');
 const colors=await tile.evaluate(t=>({cover:getComputedStyle(t.querySelector('.cover')).backgroundColor,top:getComputedStyle(t.querySelector('.tile-top')).backgroundColor,bottom:getComputedStyle(t.querySelector('.tile-bottom')).backgroundColor}));
 console.log(JSON.stringify(colors));assert(['rgb(144, 0, 255)','rgb(163, 46, 255)'].includes(colors.top),'Selected native tile top must be purple, not hover grey');assert.equal(colors.bottom,'rgb(91, 0, 163)');
 await page.screenshot({path:'.hoplite/artifacts/mines-purple-native.png'});await tile.tap();assert.equal(await tile.getAttribute('data-selected'),'false');
 assert.equal(await tile.locator('.tile-top').evaluate(n=>getComputedStyle(n).backgroundColor),'rgb(85, 112, 134)');
 console.log('PASS native layered tile selection/deselection on mobile touch');
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
