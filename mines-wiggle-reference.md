# Popper Larp wiggle reference (1–24 mines)

Extracted from the supplied `popper larp bug fixqq122chocooooo.user (1).js`. This documents the reference script, not a claim about the live Stake site's current implementation.

| Mines | Click threshold |
| --- | --- |
| 1 | 10 |
| 2 | 10 |
| 3 | 9 |
| 4 | 9 |
| 5 | 8 |
| 6 | 8 |
| 7 | 8 |
| 8 | 7 |
| 9 | 7 |
| 10 | 6 |
| 11 | 6 |
| 12 | 5 |
| 13 | 5 |
| 14 | 5 |
| 15 | 4 |
| 16 | 4 |
| 17 | 3 |
| 18 | 3 |
| 19 | 3 |
| 20 | 2 |
| 21 | 2 |
| 22 | 2 |
| 23 | 1 |
| 24 | Disabled |

## Counting and eligibility

The reference takes the largest of the current mine-count click counter, the current round's clicked-tile set size, and the revealed-tile count. Thus an in-flight click can count before its symbol is visible. Threshold checks occur after reveal paths. Only unopened tiles wiggle; fetching tiles, revealed gems/mines, and effect tiles are excluded.

The updated script uses those same count sources but scopes tile counts and styles to the main Mines board. Modal previews do not count. Wiggle is stopped outside an active local round, during cashout, after a mine hit, and when the selected mine count is 24.

## Motion

- One cycle: **226 ms**, `ease-in-out`, infinite.
- Rotation: **±0.315°**.
- Horizontal translation: **±0.4 px**.
- Vertical translation: **+0.25 px** at 0%/100%, **−0.1625 px** at 50%.
- Transform origin: tile center.
- Each zero-based tile index `i` has delay `-((148 + i * 23) % 226)` milliseconds. This phase staggering does not change with mine count.
- The moving node is the existing inner wiggle layer, not the whole button. Existing layers are reused so further reveals do not restart their motion.

```css
@keyframes stakeTileWiggleAnimation {
  0%, 100% {
    transform: translate3d(-0.4px, 0.25px, 0) rotate(-0.315deg);
  }
  50% {
    transform: translate3d(0.4px, -0.1625px, 0) rotate(0.315deg);
  }
}
```

## Reset and reveal separation

Idle reset variables are angle `0deg`, distance `1.6px`, lift `1px`, drop `0.65px`, duration `0ms`, and delay `-0ms`. They are dormant values, not the active wiggle amplitude. On activation the active values above replace them.

The reference's gem wait is **570 ms**, mine-hit wait **420 ms**, fetching cycle **600 ms**, gem-cover reveal **160 ms**, and mine-cover reveal **220 ms**. Network/loading wait, cover motion, and the symbol animation are separate phases. The updated file retains the supplied one-shot symbol compositions and honors reduced-motion preferences.

## Clean build notes

The clean build names its keyframes and style element separately from Popper so an existing stylesheet cannot overwrite them. The supplied reference has no per-mine amplitude or aggressiveness multiplier. Unused risk-based/whole-button wiggle code has been removed. Native tile-face colors are updated together so selected tiles stay purple on touch devices.

## Mobile update: progressive strength

The 5.12 mobile update kept the reference thresholds and starting amplitude, then increased amplitude by 20% for each additional reveal, capped at 3×.

## Uploaded wiggle package: 5.13

The current build follows the newly uploaded `Stake_Mines_Wiggle_Animation_Package.zip`, rather than the earlier two-point Popper motion. It uses the package's five-point 0/25/50/75/100% keyframes, starting angle 0.750°, distance 0.950 px, lift 0.600 px and drop 0.400 px. Strength increases by 22% per additional eligible click, capped at 2.6×. The existing mine-count thresholds, 226 ms duration and per-tile phase remain unchanged. The package matrix marks the last safe reveal inactive because that ends the round; the integrated helper follows that rule. All 7,500 mine/click/tile combinations in the uploaded matrix are checked.

The `mines-animations-2026-11-17T16-41-57-154Z.zip` gem and mine compositions are byte-identical to the original embedded assets. They remain embedded without recompression or redrawing. Its reset uses the captured 300 ms cover-hide animation with `cubic-bezier(.87,-.41,.19,1.44)`. These facts do not establish that the separate wiggle package is a capture of the live site's current behavior. Reduced motion and round-end guards still apply; changing strength preserves the existing animation cycle.
