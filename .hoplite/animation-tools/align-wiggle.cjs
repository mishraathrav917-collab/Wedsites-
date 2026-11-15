const fs=require('fs'),acorn=require('acorn');
const file=process.argv[2] || 'original-file-animation-fixed.user.js';
let source=fs.readFileSync(file,'utf8');
const ast=acorn.parse(source,{ecmaVersion:'latest'});
let target;
function find(node){if(!node||typeof node!=='object')return;if(node.type==='FunctionDeclaration'&&node.id.name==='checkAndApplyWiggleAnimation')target=node;for(const value of Object.values(node)){if(Array.isArray(value))value.forEach(find);else if(value&&typeof value==='object')find(value);}}
find(ast);if(!target)throw Error('Missing wiggle trigger');
const replacement=`function checkAndApplyWiggleAnimation() {
        const selectedMines = Number(activeBetSession?.minesCount) || getSelectedMinesCount() || 1;
        const threshold = getWiggleClickThreshold(selectedMines);
        const currentClicks = Math.max(
            clickCounters[selectedMines] || 0,
            clickedTilesDuringBet?.size || 0,
            getATHRMainGridTiles().filter(tile => tile.getAttribute('data-revealed') === 'true').length
        );
        if (activeBetSession && !bombHit && !cashoutProcessing && currentClicks >= threshold) {
            applyWiggleToRemainingTiles();
        } else {
            resetWiggleAnimation();
        }
    }`;
source=source.slice(0,target.start)+replacement+source.slice(target.end);
acorn.parse(source,{ecmaVersion:'latest'});fs.writeFileSync(file,source);
console.log('Aligned all mine-count wiggle triggers with Popper reference');
