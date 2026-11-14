from pathlib import Path
import re
p=Path('.hoplite/attachments/art_upload_9a5c6f070f0345f58e3d1c927418997a/original_file (4).txt')
s=p.read_text()
popper=Path('.hoplite/attachments/art_upload_c273ab65123d4e38bbf86f45d4d02091/popper larp bug fixqq122chocooooo.user (1).js').read_text()
# Keep preview boards out of the animation owner selection.
s=s.replace("const candidates = Array.from(document.querySelectorAll(selector));", "const candidates = Array.from(document.querySelectorAll(selector))\n            .filter(grid => !grid.closest('[role=\"dialog\"], [aria-modal=\"true\"], [data-modal-card=\"true\"], .modal, [data-testid=\"mines-bet-preview\"]'));",1)
# Idle covers are absolute too; they need a tile-local containing block.
needle='            [data-testid="game-mines-board"] > button.tile {\n                box-sizing: border-box !important;'
s=s.replace(needle,needle+'\n                position: relative !important;\n                background: transparent !important;\n                box-shadow: none !important;',1)
# Existing native symbols already own their motion; whole-button bounce doubles it.
s=re.sub(r'^.*\.classList\.add\(\'gem-bounce\'\);\n','',s,flags=re.M)
s=re.sub(r'            @keyframes gemBounce \{[\s\S]*?            \[data-testid="game-mines-board"\] > button.tile.gem-bounce \{[\s\S]*?\n            \}\n','',s,count=1)
s=re.sub(r'            \[data-testid="game-mines-board"\] > button.tile.athr-native-rendered.gem-bounce \{[\s\S]*?\n            \}\n','',s,count=1)
s=re.sub(r'                    if \(gemTile\) \{\n                    \}\n','',s)
s=re.sub(r'            const tileForAnimation = newClickedTile \|\| clickedTileRef;\n            if \(tileForAnimation\) \{\n            \}\n','',s)
# Restore Popper's reveal selection: a click must never paint unselected idle tiles as mines.
a=s.index('    function triggerTileReplacement(');b=s.index('    function ',a+15)
pa=popper.index('    function triggerTileReplacement(');pb=popper.index('    function ',pa+15)
function=popper[pa:pb]
function=function.replace("                if (newNode) {\n                    playTileLottie(newNode);\n                }\n",'')
s=s[:a]+function+s[b:]
# Use one board-scoped wiggle definition, including reduced-motion behavior.
a=s.index('            /* Popper Larp Wiggle,');b=s.index('            @keyframes svelte-1x9fqyl-fetching',a)
s=s[:a]+s[b:]
a=s.index('    function ensureTileWiggleStyles()');b=s.index('    function applyWiggleToRemainingTiles()',a)
old=s[a:b]
old=old.replace("        let style = document.getElementById('stake-tile-wiggle-style');", "        let style = document.getElementById('stake-tile-wiggle-style');\n        if (style) return;")
old=old.replace('            .wiggle-layer.wiggling {','            [data-testid="game-mines-board"] > button.tile .wiggle-layer.wiggling {')
old=old.replace('        `;', '''            @media (prefers-reduced-motion: reduce) {
                [data-testid="game-mines-board"] > button.tile .wiggle-layer.wiggling {
                    animation: none !important;
                    transform: none !important;
                }
            }
        `;''')
s=s[:a]+old+s[b:]
a=s.index('    function applyWiggleToRemainingTiles()');b=s.index('    function resetWiggleAnimation()',a)
block=s[a:b]
# Repair reset inline values without restarting the existing animation or replacing the cover.
a1=block.index('            if (wiggleLayer && wiggleLayer.classList.contains');b1=block.index('            const phaseDelay',a1)
block=block[:a1]+block[b1:]
a1=block.index('            // Directly add wiggling class');b1=block.index("            tile.style.setProperty('--wiggle-angle'",a1)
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
s=s[:a]+block+s[b:]
a=s.index('    function checkAndApplyWiggleAnimation()');b=s.index('    function ',a+15)
s=s[:a]+'''    function checkAndApplyWiggleAnimation() {
        const selectedMines = Number(activeBetSession?.minesCount) || getSelectedMinesCount() || 1;
        const threshold = getWiggleClickThreshold(selectedMines);
        const revealedGems = getATHRMainGridTiles().filter(tile =>
            tile.getAttribute('data-revealed') === 'true' &&
            tile.getAttribute('data-game-tile-status') === 'gem'
        ).length;
        if (activeBetSession && !bombHit && !cashoutProcessing && revealedGems >= threshold) {
            applyWiggleToRemainingTiles();
        } else {
            resetWiggleAnimation();
        }
    }

'''+s[b:]
# Clear stale motion on all states at round end.
a=s.index('    function resetWiggleAnimation()');b=s.index('    function checkAndApplyWiggleAnimation()',a)
block=s[a:b].replace("            const isRevealed = tile.getAttribute('data-revealed') === 'true';\n            if (isRevealed) return;\n",'')
s=s[:a]+block+s[b:]
s=s.replace('// @version      5.7.18','// @version      5.7.19',1)
Path('original-file-animation-fixed.user.js').write_text(s)
print('Created fixed original:',len(s),'characters')
