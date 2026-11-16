# Mine-count wiggle comparison

Compared the attached reference `popper larp bug fixqq122chocooooo.user (1).js` with `original-file-animation-fixed.user.js`. This is an extraction and recommendation only; the userscript was not edited by this analysis.

## Behavior shared by both files

- Threshold by selected mine count is identical: 1–2 mines → 10; 3–4 → 9; 5–7 → 8; 8–9 → 7; 10–11 → 6; 12–14 → 5; 15–16 → 4; 17–19 → 3; 20–22 → 2; 23 → 1; 24 → `Infinity` (disabled). Both also have a rounded linear fallback for unlisted counts; valid Mines selections are 1–24.
- The wiggle is the same subtle alternating transform, with a 226 ms animation cycle and negative per-tile phase delays. Existing wiggle layers are reused rather than restarted on every refresh.
- Revealed, fetching, and effect tiles are not intended to wiggle; only tiles still available on the board should move.

## Differences with user-visible impact

1. **What starts the threshold:** The reference's `checkAndApplyWiggleAnimation()` uses the maximum of its per-mine click counters, clicked-tile tracking, and revealed-tile count. The target counts revealed gems in the active bet. Thus clicks not yet completed as gem reveals can advance the reference trigger but not the target trigger. If exact trigger parity is required, preserve the reference's threshold input (max of the available click/reveal measures) in the target, while retaining the target's active-session, bomb-hit, and cashout guards so stale or ended rounds cannot wiggle.
2. **Which tiles are affected:** The reference selects every `button.tile` in the document and inserts missing wiggle markup by replacing tile `innerHTML`; this can affect non-board tiles and discard a tile's existing children. The target uses `getATHRMainGridTiles()` and builds/reuses a wiggle layer without replacing cover DOM. Keep the target's board-scoped selection and DOM preservation; copying the reference's broad selector/markup replacement would regress unrelated/modal tiles.
3. **Reveal classification:** The reference skips `.revealed`, fetching, visible gem/mine, and effect states. The target additionally uses its ATHR tile context and excludes hidden gem/mine elements when determining whether a tile has already been revealed. Retain the target's richer state checks; they prevent a revealed result from being treated as an idle cover during transitions.
4. **Style lifecycle/accessibility:** The reference refreshes its style text whenever styles are ensured. The target inserts styles idempotently, scopes rules to board tiles, and respects reduced motion. These are safe target improvements and should not be replaced with the reference's global style behavior.

## Call path and recommendation

Both implementations check wiggle around the reveal/board-update flow and use the same threshold table. The target also resets when there is no active bet, or a bomb hit/cashout is underway. Recommended parity patch is limited to the trigger's click/reveal count source if the product expects a click-count trigger; retain target-side board scoping, transition exclusions, reduced-motion behavior, and session-end resets. If the intended behavior is strictly “after N completed safe reveals,” the current target trigger is preferable and no threshold/cadence patch is needed.

## Verification

- `node .hoplite/animation-tools/mines-animations.cjs` — passed on the target. Covers 1–24 mine thresholds, stable phase, fetching/reveal transitions, embedded gem/mine playback cleanup, desktop/mobile grid, reduced motion, and modal isolation.
- The separate `popper-tests.cjs` could not serve as a reference-file comparison: its declarations require `ATHR_ORIGINAL_GEM_LOTTIE_DATA`, which the attached reference does not define. It fails during fixture setup, before behavioral assertions. The comparison above is from the actual wiggle helpers and threshold tables in the two scripts.
