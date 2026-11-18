const fs=require('fs'),acorn=require('../animation-tools/node_modules/acorn');
const file=process.argv[2]||'original-file-animation-fixed.user.js';let source=fs.readFileSync(file,'utf8');
function ast(s){return acorn.parse(s,{ecmaVersion:'latest'});}
function find(s,name,type='FunctionDeclaration'){let result;function walk(n){if(!n||typeof n!=='object'||result)return;if(n.type===type&&(n.id?.name===name))result=n;for(const v of Object.values(n)){if(Array.isArray(v))v.forEach(walk);else if(v&&typeof v==='object')walk(v);}}walk(ast(s));if(!result)throw Error('Missing '+name);return result;}
function replaceFunction(name,text){const n=find(source,name);source=source.slice(0,n.start)+text+source.slice(n.end);}
function exact(from,to){if(source.split(from).length!==2)throw Error('Expected once: '+from.slice(0,80));source=source.replace(from,()=>to);}
let editor=fs.readFileSync('.hoplite/integration-5.13/v26-editor.js','utf8');
editor=editor.replace("    refreshWalletsBox();\n    updateStatsDisplay();",`    if (embedded && document.getElementById('balance-ui')?.style.display === 'none') return;
    const busy = typeof bridge.isReadOnly === 'function' && bridge.isReadOnly();
    for (const element of [currencySelect, currencyInput, usdInput, uiRoot.getElementById('sudo-set-btn')]) {
      if (element) element.disabled = busy;
    }
    const site = typeof bridge.getDisplayPreference === 'function' ? bridge.getDisplayPreference() : null;
    const display = uiRoot.getElementById('sudo-site-display');
    const text = site ? 'Display follows Stake settings: ' + site.displayCurrencyCode : 'Display follows Stake settings';
    if (display && display.textContent !== text) display.textContent = text;
    refreshWalletsBox();
    updateStatsDisplay();`);
editor=editor.replace("    refresh: refreshFromState,",`    refresh: refreshFromState,
    close: function () { document.getElementById('balance-ui-minimize-btn')?.click(); },`);
editor=editor.replace("      const code = normalizeCurrency(currencySelect.value);\n      if (!code || availableCurrencies().indexOf(code) === -1) return;\n      bridge.setBalance", "      if (typeof bridge.isReadOnly === 'function' && bridge.isReadOnly()) return;\n      const code = normalizeCurrency(currencySelect.value);\n      if (!code || availableCurrencies().indexOf(code) === -1) return;\n      bridge.setBalance");
editor=editor.replace("    uiRoot.getElementById('sudo-clear-all').addEventListener('click', function () {", "    uiRoot.getElementById('sudo-clear-all').addEventListener('click', function () {\n      if (typeof bridge.isReadOnly === 'function' && bridge.isReadOnly()) return;");
editor=editor.replace('                <!-- Active Wallet Portfolio -->','                <p id="sudo-site-display" style="font-size:11px;color:#94a3b8;margin:0 0 12px">Display follows Stake settings</p>\n                <!-- Active Wallet Portfolio -->');
editor=editor.replace("    if (embedded) {\n      style.textContent =", `    if (embedded) {
      if (!document.getElementById('athr-v26-restored-shell')) {
        const shell = document.createElement('style'); shell.id = 'athr-v26-restored-shell';
        shell.textContent = '#balance-ui { width:min(420px,calc(100vw - 16px)) !important; min-height:0 !important; max-height:calc(var(--athr-visual-height,100dvh) - 24px) !important; height:auto !important; overflow-y:auto !important; backdrop-filter:none !important; } #balance-ui *, #balance-ui::before, #balance-ui::after, #athr-mobile-launcher::before { animation:none !important; } @media(max-width:768px){ #balance-ui{top:auto !important;bottom:8px !important;} }';
        (document.head || document.documentElement).appendChild(shell);
      }
      style.textContent =`);
editor=editor.replace("style.textContent = ':host { all: initial; display: block; }\\n' + style.textContent;", "style.textContent = ':host { all: initial; display: block; } #sudo-balance-modal { animation:none !important; backdrop-filter:none !important; } #sudo-balance-modal * { animation:none !important; } @media(prefers-reduced-motion:reduce){*{transition:none !important;}}\\n' + style.textContent;");
replaceFunction('installATHRV26WalletEditor',editor);
// Keep the original uploaded composition bytes: the capture is byte-identical.
for(const [kind,num]of [['GEM','01'],['MINE','02']]){const name='ATHR_ORIGINAL_'+kind+'_LOTTIE_DATA',n=find(source,name,'VariableDeclarator');const bytes=fs.readFileSync('.hoplite/integration-5.13/captured-'+kind.toLowerCase()+'.json');const value='data:application/json;base64,'+bytes.toString('base64');source=source.slice(0,n.init.start)+JSON.stringify(value)+source.slice(n.init.end);}
const wiggle=fs.readFileSync('.hoplite/integration-5.13/wiggle_animation_engine.js','utf8');const computeNode=find(wiggle,'computeWiggleAggressiveness');
const check=find(source,'checkAndApplyWiggleAnimation');source=source.slice(0,check.start)+wiggle.slice(computeNode.start,computeNode.end)+'\n\n    '+source.slice(check.start);
let applyNode=find(source,'applyWiggleToRemainingTiles'),apply=source.slice(applyNode.start,applyNode.end);
apply=apply.replace('Math.min(3,','Math.min(2.6,').replace('Number((0.315 * scale).toFixed(4))','(0.75 * scale).toFixed(3)').replace('Number((0.4 * scale).toFixed(4))','(0.95 * scale).toFixed(3)').replace('Number((0.25 * scale).toFixed(4))','(0.60 * scale).toFixed(3)').replace('Number((0.1625 * scale).toFixed(4))','(0.40 * scale).toFixed(3)');replaceFunction('applyWiggleToRemainingTiles',apply);
exact('1 + Math.min(2, (currentClicks - threshold) * 0.2)', 'Math.min(2.6, 1 + (currentClicks - threshold) * 0.22)');
let stylesNode=find(source,'ensureTileWiggleStyles'),styles=source.slice(stylesNode.start,stylesNode.end);
const css=fs.readFileSync('.hoplite/integration-5.13/wiggle_animation.css','utf8'),start=css.indexOf('@keyframes stakeTileWiggleAnimation'),end=css.indexOf('\n/* 2.');
const frames=css.slice(start,end).trim().replace('stakeTileWiggleAnimation','athrPopperTileWiggle');const begin=styles.indexOf('@keyframes athrPopperTileWiggle'),last=styles.indexOf('            [data-testid=',begin);styles=styles.slice(0,begin)+frames+'\n'+styles.slice(last);replaceFunction('ensureTileWiggleStyles',styles);
// The captured idle cover uses the native 300ms spring-like hide/reset animation.
const resetNode=find(source,'resetBoardToIdleUnrevealed');let reset=source.slice(resetNode.start,resetNode.end);reset=reset.replace("        const mainGrid = getATHRMainGrid();", "        const mainGrid = getATHRMainGrid();\n        const grid = mainGrid;\n        ensureATHRResetStyles();");reset=reset.replace("        resetWiggleAnimation();", "        resetWiggleAnimation();\n        if (grid && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {\n            grid.classList.remove('athr-grid-resetting');\n            requestAnimationFrame(() => { if (grid.isConnected) grid.classList.add('athr-grid-resetting'); });\n        }");replaceFunction('resetBoardToIdleUnrevealed',reset);
const resetStyles=`function ensureATHRResetStyles() {
        if (document.getElementById('athr-captured-reset-style')) return;
        const style = document.createElement('style'); style.id = 'athr-captured-reset-style';
        style.textContent = '[data-testid="game-mines-board"].athr-grid-resetting > button.tile .cover.idle { animation:svelte-1x9fqyl-hide 300ms cubic-bezier(.6,-.28,.735,.045) both !important; } @media(prefers-reduced-motion:reduce){[data-testid="game-mines-board"].athr-grid-resetting > button.tile .cover.idle { animation:none !important; }}';
        (document.head || document.documentElement).appendChild(style);
    }`;
const resetPos=find(source,'resetBoardToIdleUnrevealed').start;source=source.slice(0,resetPos)+resetStyles+'\n\n    '+source.slice(resetPos);
ast(source);fs.writeFileSync(file,source);console.log('Restored original ATHR26 editor, captured composition bytes, uploaded progressive wiggle and captured reset');
