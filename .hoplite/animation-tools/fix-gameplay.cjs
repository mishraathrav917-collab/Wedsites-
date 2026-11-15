const fs=require('fs'),acorn=require('acorn');
const file='original-file-animation-fixed.user.js';
let source=fs.readFileSync(file,'utf8');
function replaceFunction(name,build){
 const ast=acorn.parse(source,{ecmaVersion:'latest'});let found;
 function walk(node){if(!node||typeof node!=='object')return;if(node.type==='FunctionDeclaration'&&node.id.name===name)found=node;for(const v of Object.values(node)){if(Array.isArray(v))v.forEach(walk);else if(v&&typeof v==='object')walk(v);}}
 walk(ast);if(!found)throw Error('Missing '+name);
 source=source.slice(0,found.start)+build(source.slice(found.start,found.end))+source.slice(found.end);
}
const helpers=`
    function syncATHRCashoutAvailability() {
        const button = document.querySelector('button[data-testid="cashout-button"]');
        if (!button) return;
        const ready = Boolean(activeBetSession && !bombHit && !cashoutProcessing && !athrBetGridLoading &&
            getATHRMainGridTiles().some(tile => tile.getAttribute('data-revealed') === 'true' && tile.getAttribute('data-game-tile-status') === 'gem'));
        if (ready) {
            if (button.disabled || button.getAttribute('data-test-action-cashout') !== 'enabled') enableCashoutButton();
        } else if (!button.disabled) {
            disableCashoutButton();
        }
    }

    function startATHRPreselectedTileReveal(indices, roundId) {
        if (autoClickPreSelectedTimer !== null) clearTimeout(autoClickPreSelectedTimer);
        const queue = [...new Set(indices)].filter(index => Number.isInteger(index) && index >= 0 && index < 25);
        let step = 0;
        let pendingIndex = null;
        let pendingSince = 0;
        const schedule = delay => { autoClickPreSelectedTimer = setTimeout(tick, delay); };
        const tick = () => {
            autoClickPreSelectedTimer = null;
            if (!roundId || activeBetSession?.id !== roundId || !isATHRRuntimeActive() || bombHit || cashoutProcessing || autoCashoutInProgress) return;
            if (step >= queue.length) return;
            if (athrBetGridLoading) { schedule(64); return; }
            const tiles = getATHRMainGridTiles();
            if (tiles.length !== 25) return;
            if (pendingIndex !== null) {
                const pending = tiles[pendingIndex];
                if (pending?.getAttribute('data-revealed') === 'true') {
                    if (pending.getAttribute('data-game-tile-status') !== 'gem') return;
                    step += 1;
                    pendingIndex = null;
                    if (step < queue.length) schedule(140);
                } else if (performance.now() - pendingSince < 10000) {
                    schedule(64);
                }
                return;
            }
            const index = queue[step];
            const tile = tiles[index];
            if (tile?.getAttribute('data-revealed') === 'true') { step += 1; schedule(0); return; }
            if (!tile || tile.disabled || tile.classList.contains('fetching')) { schedule(64); return; }
            // Use the same owned click path as a manual reveal, then await its actual result.
            dispatchSimulatedTileClick(tile);
            if (clickedTilesDuringBet.has(index)) {
                pendingIndex = index;
                pendingSince = performance.now();
            }
            schedule(64);
        };
        schedule(0);
    }
`;
source=source.replace('    // Helper function to enable cashout button (after grid clicks)',()=>helpers+'\n    // Helper function to enable cashout button (after grid clicks)');
replaceFunction('applyNativeTileFrame',body=>body.replace('        mountATHRTileOriginalAnimation(tile, visualState, revealed);','        mountATHRTileOriginalAnimation(tile, visualState, revealed);\n        if (revealed) syncATHRCashoutAvailability();'));
replaceFunction('enableCashoutButton',body=>body.replace('        const cashoutButton =',`        if (!activeBetSession || bombHit || cashoutProcessing) return;
        const cashoutButton =`));
replaceFunction('finishBetSession',body=>body.replace('        currentBetCurrency = null;',`        if (autoClickPreSelectedTimer !== null) clearTimeout(autoClickPreSelectedTimer);
        autoClickPreSelectedTimer = null;
        currentBetCurrency = null;`));
replaceFunction('reconcileATHRWiring',body=>body.replace('            if (settings.enableFakeBalance) updateLTCButtonBalance();','            if (settings.enableFakeBalance) updateLTCButtonBalance();\n            syncATHRCashoutAvailability();'));
replaceFunction('isATHRWiringMutationRelevant',body=>body.replace("        if (target?.closest?.('#balance-ui')) return false;",`        if (target?.closest?.('#balance-ui')) return false;
        if (target?.matches?.('button[data-testid="cashout-button"]')) return true;`).replace("            'button[data-testid^=\"coin-toggle-currency-\"]',",`            'button[data-testid^="coin-toggle-currency-"]',
            'button[data-testid="cashout-button"]',`));
const start=source.indexOf('                const runNextAutoClick = (stepIndex) => {');
const endMarker='                }, 620);';const end=source.indexOf(endMarker,start)+endMarker.length;
if(start<0||end<endMarker.length)throw Error('Missing preselection queue');
source=source.slice(0,start)+'                startATHRPreselectedTileReveal(queuedAutoClickIndices, roundIdForAutoClick);'+source.slice(end);
acorn.parse(source,{ecmaVersion:'latest'});fs.writeFileSync(file,source);
console.log('Fixed Cashout availability and reveal-completion-based purple tile queue');
