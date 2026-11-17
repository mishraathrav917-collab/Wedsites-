/**
 * STAKE MINES WIGGLE ANIMATION ENGINE (Popper Larp + Progressive Aggressiveness)
 * Drop-in module containing all HTML templates, thresholds, phase offsets,
 * progressive aggressiveness scaling on each click, and reset handlers.
 */

// 1. Exact DOM Templates
const normalHTML = `<button class="tile idle svelte-1x9fqyl" data-game-tile-status="idle" data-game-tile-index="0" data-testid="game-tile-1" data-revealed="false" data-selected="false" style="--shadow: 0.3em; --small-shadow: -0.15em; --fetch-duration: 600ms; --duration: 300ms; --reveal-duration: 160ms; --mine-reveal-duration: 220ms; --wiggle-angle: 0deg; --wiggle-distance: 1.6px; --wiggle-lift: 1px; --wiggle-drop: 0.65px; --wiggle-duration: 0ms; --wiggle-delay: -0ms;"><div data-testid="tile-wiggle-layer" class="wiggle-layer svelte-1x9fqyl"><div class="cover idle svelte-1x9fqyl"><div class="tile-bottom svelte-1x9fqyl" data-testid="tile-bottom"></div> <div class="tile-top svelte-1x9fqyl" data-testid="tile-top"></div></div></div></button>`;

const wigglingTileHTML = `<button class="tile idle svelte-1x9fqyl" data-game-tile-status="idle" data-game-tile-index="4" data-testid="game-tile-5" data-revealed="false" data-selected="false" style="--shadow: 0.3em; --small-shadow: -0.15em; --fetch-duration: 600ms; --duration: 300ms; --reveal-duration: 160ms; --mine-reveal-duration: 220ms; --wiggle-angle: 0.315deg; --wiggle-distance: 0.4px; --wiggle-lift: 0.25px; --wiggle-drop: 0.1625px; --wiggle-duration: 226ms; --wiggle-delay: -148ms;"><!----> <div data-testid="tile-wiggle-layer" class="wiggle-layer svelte-1x9fqyl wiggling"><div class="cover idle svelte-1x9fqyl"><div class="tile-bottom svelte-1x9fqyl" data-testid="tile-bottom"></div> <div class="tile-top svelte-1x9fqyl" data-testid="tile-top"></div></div></div></button>`;

const WIGGLE_LAYER_HTML = `<!----> <div data-testid="tile-wiggle-layer" class="wiggle-layer svelte-1x9fqyl wiggling"><div class="cover idle svelte-1x9fqyl"><div class="tile-bottom svelte-1x9fqyl" data-testid="tile-bottom"></div> <div class="tile-top svelte-1x9fqyl" data-testid="tile-top"></div></div></div>`;

// 2. Clicks Required Before Unrevealed Tiles Start Wiggling (by Mine Count 1..24)
const WIGGLE_THRESHOLD_BY_MINES = {
    1: 10,
    2: 10,
    3: 9,
    4: 9,
    5: 8,
    6: 8,
    7: 8,
    8: 7,
    9: 7,
    10: 6,
    11: 6,
    12: 5,
    13: 5,
    14: 5,
    15: 4,
    16: 4,
    17: 3,
    18: 3,
    19: 3,
    20: 2,
    21: 2,
    22: 2,
    23: 1,
    24: Infinity // 24 mines has only 1 safe tile (instant max win on click 1)
};

function getWiggleClickThreshold(mines) {
    if (mines >= 24) return Infinity;
    if (WIGGLE_THRESHOLD_BY_MINES[mines] !== undefined) {
        return WIGGLE_THRESHOLD_BY_MINES[mines];
    }
    return Math.max(1, Math.round(10 - (mines - 1) * 9 / 22));
}

// 3. Compute Exact Wiggle Aggressiveness Parameters for Any (minesCount, revealedClicks, tileIndex)
function computeWiggleAggressiveness(minesCount, revealedClicks, tileIndex = 0) {
    const threshold = getWiggleClickThreshold(minesCount);
    const phaseDelayMs = -((148 + (tileIndex * 23)) % 226);

    if (!Number.isFinite(threshold) || revealedClicks < threshold) {
        return {
            active: false,
            threshold,
            extraSteps: 0,
            scale: 0,
            angle: '0deg',
            distance: '1.6px',
            lift: '1px',
            drop: '0.65px',
            duration: '0ms',
            delay: '-0ms'
        };
    }

    // Progressive aggressiveness: starts at 1.0x at threshold click and increases +22% per extra revealed gem (up to 2.6x)
    const extraSteps = Math.max(0, revealedClicks - threshold);
    const scale = Math.min(2.6, 1 + extraSteps * 0.22);

    return {
        active: true,
        threshold,
        extraSteps,
        scale: Number(scale.toFixed(4)),
        angle: `${(0.75 * scale).toFixed(3)}deg`,
        distance: `${(0.95 * scale).toFixed(3)}px`,
        lift: `${(0.60 * scale).toFixed(3)}px`,
        drop: `${(0.40 * scale).toFixed(3)}px`,
        duration: '226ms',
        delay: `${phaseDelayMs}ms`
    };
}

// 4. Inject Wiggle Stylesheet into Document Head
function ensureTileWiggleStyles() {
    let style = document.getElementById('stake-tile-wiggle-style');
    if (!style) {
        style = document.createElement('style');
        style.id = 'stake-tile-wiggle-style';
        (document.head || document.documentElement).appendChild(style);
    }
    style.textContent = `
        @keyframes stakeTileWiggleAnimation {
            0% {
                transform: translate3d(calc(-1 * var(--wiggle-distance, 0.85px)), var(--wiggle-drop, 0.35px), 0) rotate(calc(-1 * var(--wiggle-angle, 0.65deg)));
            }
            25% {
                transform: translate3d(0px, calc(-1 * var(--wiggle-lift, 0.55px)), 0) rotate(0deg);
            }
            50% {
                transform: translate3d(var(--wiggle-distance, 0.85px), var(--wiggle-drop, 0.35px), 0) rotate(var(--wiggle-angle, 0.65deg));
            }
            75% {
                transform: translate3d(0px, var(--wiggle-lift, 0.55px), 0) rotate(0deg);
            }
            100% {
                transform: translate3d(calc(-1 * var(--wiggle-distance, 0.85px)), var(--wiggle-drop, 0.35px), 0) rotate(calc(-1 * var(--wiggle-angle, 0.65deg)));
            }
        }
        .wiggle-layer.wiggling,
        [data-testid="tile-wiggle-layer"].wiggling {
            animation: stakeTileWiggleAnimation var(--wiggle-duration, 226ms) ease-in-out var(--wiggle-delay, -148ms) infinite !important;
            transform-origin: center center !important;
            will-change: transform !important;
        }
    `;
}

// 5. Apply Wiggle to All Remaining Unrevealed Tiles on the 5x5 Board
function applyWiggleToRemainingTiles(selectedMines = 3, allTiles = null) {
    ensureTileWiggleStyles();
    const tiles = allTiles || Array.from(document.querySelectorAll('[data-testid="game-mines-board"] > button.tile, button.tile')).slice(0, 25);
    if (!tiles.length) return;

    const revealedCount = tiles.filter(t => t.getAttribute('data-revealed') === 'true').length;

    tiles.forEach((tile, index) => {
        const isRevealed = tile.getAttribute('data-revealed') === 'true';
        const status = tile.getAttribute('data-game-tile-status');
        const isFetching = tile.classList.contains('fetching');
        const hasGem = tile.querySelector('.gem.revealed') !== null || tile.querySelector('.gem:not(.cover)') !== null;
        const hasMine = tile.querySelector('.mine.revealed') !== null || tile.querySelector('.mine:not(.cover)') !== null;
        const hasEffect = tile.querySelector('.effect') !== null;

        if (isRevealed || isFetching || hasGem || hasMine || hasEffect || status === 'gem' || status === 'mine') {
            return;
        }

        const params = computeWiggleAggressiveness(selectedMines, revealedCount, index);
        if (!params.active) return;

        let wiggleLayer = tile.querySelector('[data-testid="tile-wiggle-layer"]') || tile.querySelector('.wiggle-layer');
        if (!wiggleLayer) {
            const predictorIcon = tile.querySelector('.seer-aim, .bomb-indicator');
            tile.innerHTML = WIGGLE_LAYER_HTML;
            if (predictorIcon) tile.appendChild(predictorIcon);
            wiggleLayer = tile.querySelector('[data-testid="tile-wiggle-layer"]') || tile.querySelector('.wiggle-layer');
        }

        if (wiggleLayer && !wiggleLayer.classList.contains('wiggling')) {
            wiggleLayer.classList.add('wiggling');
        }

        for (const target of [tile, wiggleLayer]) {
            if (!target || !target.style) continue;
            target.style.setProperty('--wiggle-angle', params.angle);
            target.style.setProperty('--wiggle-distance', params.distance);
            target.style.setProperty('--wiggle-lift', params.lift);
            target.style.setProperty('--wiggle-drop', params.drop);
            target.style.setProperty('--wiggle-duration', params.duration);
            target.style.setProperty('--wiggle-delay', params.delay);
        }
    });
}

// 6. Reset Wiggle Animation (on Bet Start, Cashout, Bomb Hit, or Mines Slider Change)
function resetWiggleAnimation(allTiles = null) {
    const tiles = allTiles || Array.from(document.querySelectorAll('[data-testid="game-mines-board"] > button.tile, button.tile')).slice(0, 25);
    if (!tiles.length) return;

    tiles.forEach((tile) => {
        if (tile.getAttribute('data-revealed') === 'true') return;
        const wiggleLayer = tile.querySelector('[data-testid="tile-wiggle-layer"]') || tile.querySelector('.wiggle-layer');
        if (wiggleLayer && wiggleLayer.classList.contains('wiggling')) {
            wiggleLayer.classList.remove('wiggling');
        }
        tile.classList.remove('athr-wiggling');
        for (const target of [tile, wiggleLayer]) {
            if (!target || !target.style) continue;
            target.style.setProperty('--wiggle-angle', '0deg');
            target.style.setProperty('--wiggle-distance', '1.6px');
            target.style.setProperty('--wiggle-lift', '1px');
            target.style.setProperty('--wiggle-drop', '0.65px');
            target.style.setProperty('--wiggle-duration', '0ms');
            target.style.setProperty('--wiggle-delay', '-0ms');
        }
    });
}
