from pathlib import Path
import re
ref=Path('.hoplite/attachments/art_upload_9a5c6f070f0345f58e3d1c927418997a/original_file (4).txt').read_text()
s=Path('.hoplite/attachments/art_upload_c273ab65123d4e38bbf86f45d4d02091/popper larp bug fixqq122chocooooo.user (1).js').read_text()
def between(text,start,end): return text[text.index(start):text.index(end)]
def replace(start,end,new):
 global s
 a=s.index(start); b=s.index(end,a); s=s[:a]+new+'\n\n'+s[b:]
def const(name):
 pattern=r'    const '+name+r' = (?:`[\s\S]*?`|[^\n]+);'
 return re.search(pattern,ref)[0]
# Bundle only the supplied artwork and animation player, not the reference's app logic.
runtime='\n'.join(const(n) for n in ['ATHR_ORIGINAL_GEM_LOTTIE_DATA','ATHR_ORIGINAL_MINE_LOTTIE_DATA'])+'\n'
runtime+='    // Bundled lottie-web 5.12.2, MIT, Copyright Airbnb, Inc.\n    // https://github.com/airbnb/lottie-web/blob/v5.12.2/LICENSE.md\n'
runtime+=between(ref,'    const ATHR_LOTTIE_ENGINE =','    function mountATHRTileOriginalAnimation(')
runtime+='\n'+'\n'.join(const(n) for n in ['ATHR_GEM_CLICKED_MARKUP','ATHR_GEM_RESULT_MARKUP','ATHR_MINE_INLINE_SVG','ATHR_MINE_RESULT_MARKUP'])+'\n'
runtime+='    let athrGemClipSequence = 0;\n'+between(ref,'    function getUniqueGemMarkup(', '    function createClickedMineHTML(')
s=s.replace("    'use strict';", "    'use strict';\n"+runtime, 1)
replace('    // Ensure @lottiefiles/dotlottie-wc player is loaded','    function playTileLottie(','''    function ensureDotLottieScript() {
        return ATHR_LOTTIE_ENGINE;
    }''')
replace('    function playTileLottie(', '    // Fallback URL helpers', '''    function playTileLottie(tile) {
        if (!tile || tile.getAttribute('data-revealed') !== 'true') return;
        ensureTileWiggleStyles();
        const kind = tile.getAttribute('data-game-tile-status') === 'mine' ? 'mine' : 'gem';
        const parent = kind === 'gem'
            ? tile.querySelector(':scope > .gem > .motion')
            : tile.querySelector(':scope > .mine:not(.cover)');
        if (!parent || parent.querySelector('.athr-original-lottie-host')) return;
        if (kind === 'gem') parent.style.setProperty('transform', 'translate(-50%, -50%) scale(.7)');
        mountATHROriginalAnimation(parent, kind, true);
    }''')
# One animation definition, scoped to the game board rather than history previews.
a=s.index('            /* Stake Mines Tile Wiggle Animation */'); b=s.index('            /* Hide original tiles',a); s=s[:a]+s[b:]
a=s.index('            @keyframes gemBounce'); b=s.index('            @keyframes payoutFadeIn',a); s=s[:a]+s[b:]
s=re.sub(r'^.*\.classList\.add\(\'gem-bounce\'\);\n','',s,flags=re.M)
style=Path('.hoplite/animation-tools/mines.css').read_text()
replace('    function ensureTileWiggleStyles()', '    function applyWiggleToRemainingTiles()', '''    function getPopperMinesBoard() {
        const board = Array.from(document.querySelectorAll('[data-testid="game-mines-board"], [data-testid="game-mines"]'))
            .find(node => !node.closest('[data-modal-card="true"]') && node.querySelector('button.tile'));
        if (!board) return null;
        const tile = board.querySelector('button.tile');
        const parent = tile.parentElement;
        parent.setAttribute('data-popper-mines-board', '');
        return parent;
    }

    function getPopperMinesTiles() {
        return Array.from(getPopperMinesBoard()?.children || []).filter(node => node.matches('button.tile'));
    }

    function ensureTileWiggleStyles() {
        getPopperMinesBoard();
        if (document.getElementById('stake-tile-wiggle-style')) return;
        const style = document.createElement('style');
        style.id = 'stake-tile-wiggle-style';
        style.textContent = `'''+style+'''`;
        (document.head || document.documentElement).appendChild(style);
    }''')
# Scope animation bookkeeping to this board and count completed gem reveals, not pending clicks.
a=s.index('    function applyWiggleToRemainingTiles()'); b=s.index('    const fetchingHTML',a)
block=s[a:b].replace("Array.from(document.querySelectorAll('button.tile'))",'getPopperMinesTiles()')
a1=block.index('            // Directly add wiggling class'); b1=block.index("            tile.style.setProperty('--wiggle-angle'",a1)
block=block[:a1]+'''            let layer = wiggleLayer;
            if (!layer) {
                layer = document.createElement('div');
                layer.className = 'wiggle-layer';
                layer.setAttribute('data-testid', 'tile-wiggle-layer');
                const cover = tile.querySelector(':scope > .cover');
                if (cover) layer.appendChild(cover);
                else {
                    const template = document.createElement('template');
                    template.innerHTML = WIGGLE_LAYER_HTML;
                    layer.appendChild(template.content.querySelector('.cover'));
                }
                tile.appendChild(layer);
            }
            layer.classList.add('wiggling');

'''+block[b1:]
# Reset must also clear previously revealed/stopped layers.
block=block.replace("            const isRevealed = tile.getAttribute('data-revealed') === 'true';\n            if (isRevealed) return;\n",'')
a1=block.index('        const currentClicks = Math.max('); b1=block.index('\n    }',a1)
block=block[:a1]+'''        const currentClicks = getPopperMinesTiles().filter(tile =>
            tile.getAttribute('data-revealed') === 'true' &&
            tile.getAttribute('data-game-tile-status') === 'gem'
        ).length;
        if (currentClicks >= threshold && !cashoutProcessing && !bombHit) {
            applyWiggleToRemainingTiles();
        } else {
            resetWiggleAnimation();
        }'''+block[b1:]
s=s[:a]+block+s[b:]
# Keep identifiers, interaction listeners, layout variables, and overlays on the existing button.
s=s.replace('        tile.className = newNode.className;\n        tile.innerHTML = newNode.innerHTML;', '''        ensureTileWiggleStyles();
        destroyATHROriginalAnimations(tile);
        tile.className = newNode.className;
        tile.classList.add('popper-native-tile');
        let markup = newNode.innerHTML;
        if (type === 'gem') markup = getUniqueGemMarkup(ATHR_GEM_CLICKED_MARKUP);
        else if (type === 'dimmed-gem') markup = getUniqueGemMarkup(ATHR_GEM_RESULT_MARKUP);
        else if (type === 'bomb' && isClickedBomb) markup = `<div class="mine revealed">${ATHR_MINE_INLINE_SVG}</div><div class="cover mine"></div>`;
        else if (type === 'bomb' || type === 'dimmed-bomb' || type === 'dimmed-mine') markup = ATHR_MINE_RESULT_MARKUP;
        tile.innerHTML = markup;''',1)
# Fetching must have a cover even when host markup has changed.
s=s.replace('    function setTileFetchingState(tile) {\n        if (!tile) return;', '''    function setTileFetchingState(tile) {
        if (!tile) return;
        ensureTileWiggleStyles();
        tile.classList.add('popper-native-tile');
        if (!tile.querySelector('.cover')) {
            const template = document.createElement('template');
            template.innerHTML = WIGGLE_LAYER_HTML;
            tile.appendChild(template.content.firstElementChild);
        }''',1)
# The general branch must use the same reference timing as special-mine branches.
s=s.replace('        }, 600); // Match fetch-duration for fetching animation','        }, TILE_REVEAL_GEM_DELAY_MS); // Network wait is separate from the cover animation.')
# The original bootstrap already waits for DOM readiness; styles are safe at document-start.
s=s.replace('    const TILE_REVEAL_GEM_DELAY_MS = 570;', '    ensureTileWiggleStyles();\n\n    const TILE_REVEAL_GEM_DELAY_MS = 570;',1)
s=re.sub(r'            const tileForAnimation = newClickedTile \|\| clickedTileRef;\n            if \(tileForAnimation\) \{\n            \}\n', '', s)
s=re.sub(r'                    if \(gemTile\) \{\n                    \}\n', '', s)
s=s.replace('// @version      4.0','// @version      4.0.1',1)
Path('popper-larp-animation-fixed.user.js').write_text(s)
print('Created corrected userscript:',len(s),'characters')
