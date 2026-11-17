const fs=require('fs'),acorn=require('../animation-tools/node_modules/acorn');const file='original-file-animation-fixed.user.js';let s=fs.readFileSync(file,'utf8');
// Avoid rebuilding styles on layers whose native animation is already running.
s=s.replace(`            const phaseDelay = -((148 + (index * 23)) % 226);\n\n            let layer = wiggleLayer;`, `            const phaseDelay = -((148 + (index * 23)) % 226);
            if (wiggleLayer?.classList.contains('wiggling') &&
                tile.style.getPropertyValue('--wiggle-duration') === '226ms' &&
                tile.style.getPropertyValue('--wiggle-delay') === phaseDelay + 'ms' &&
                tile.style.getPropertyValue('--wiggle-angle') === '0.315deg' &&
                tile.style.getPropertyValue('--wiggle-distance') === '0.4px') return;

            let layer = wiggleLayer;`);
const a=s.indexOf('    // Continuous monitoring to mute gem audio'),b=s.indexOf('    // Function to show error notification',a);if(a<0||b<0)throw Error('Missing audio poll');
s=s.slice(0,a)+`    function muteNativeGemAudio(event) {
        if (!isATHRRuntimeActive() || !settings.enableFakeMines) return;
        const audioElement = event.target;
        if (!(audioElement instanceof HTMLAudioElement)) return;
        const source = audioElement.currentSrc || audioElement.src;
        if (/gem/i.test(source) && !source.startsWith('data:audio')) {
            audioElement.volume = 0;
            audioElement.muted = true;
        }
    }
    document.addEventListener('play', muteNativeGemAudio, true);
    document.addEventListener('loadstart', muteNativeGemAudio, true);

`+s.slice(b);
s=s.replace(`    const minesSelectObserver = new MutationObserver(() => {
        const minesSelect = getATHRMinesControl();`, `    const minesSelectObserver = new MutationObserver(records => {
        const controlsChanged = records.some(record => [...record.addedNodes, ...record.removedNodes].some(node =>
            node.nodeType === 1 && (node.matches(SELECT_SELECTOR) || node.querySelector(SELECT_SELECTOR))
        ));
        if (!controlsChanged) return;
        const minesSelect = getATHRMinesControl();`);
// The old risk-based whole-button wiggle is never used by the Popper layer renderer.
const cssA=s.indexOf('            @keyframes athr-grid-tile-wiggle {'),cssB=s.indexOf('            @keyframes athr-grid-mine-background-scale',cssA);if(cssA<0||cssB<0)throw Error('Missing legacy wiggle CSS');s=s.slice(0,cssA)+s.slice(cssB);
const ast=acorn.parse(s,{ecmaVersion:'latest'});const remove=[];function walk(n){if(!n||typeof n!=='object')return;if(n.type==='FunctionDeclaration'&&['getATHRTileWiggleContext','applyATHRTileWiggleVariables'].includes(n.id.name)){remove.push([n.start,n.end]);return;}for(const v of Object.values(n)){if(Array.isArray(v))v.forEach(walk);else if(v&&typeof v==='object')walk(v);}}walk(ast);remove.sort((a,b)=>b[0]-a[0]).forEach(([a,b])=>s=s.slice(0,a)+s.slice(b));s=s.replace('        return getATHRTileWiggleContext();','');s=s.replace('    const ATHR_WIGGLE_BASE_DISTANCE = 1.6;','');acorn.parse(s,{ecmaVersion:'latest'});fs.writeFileSync(file,s);console.log('Removed unused competing wiggle and recurring audio scan; filtered control observer and unchanged wiggle writes');
