# 0066. A preview that needs a wider screen says so

- **Status:** Accepted
- **Date:** 2027-01-01
- **Applies to:** `components/shell/workspace-layout.ts`, `components/shell/LiveWorkspace.tsx`, `components/shell/FullscreenStage.tsx`, `components/shell/WiderScreenNote.tsx`, `components/shell/WorkspaceTabs.tsx`, `components/shell/WorkspaceSkeleton.tsx`, `scripts/registry/rules.ts`

## Context

In a window of 390 px the stage of a component page is 366 px wide. Most of the 161 previews look right there. Some don't: a table shows three of its eight columns, tiles cut off their labels, a masonry has one column and so nothing to pack. Somebody who sees only that on a phone takes the piece for broken. The owner asked for a note above such a preview, between the tabs and the stage.

## Decision

**The stage never grows with its preview.** It is a grid, and its one column was `auto`. A preview that asked for more room made the column wider than the stage, slid to the right and was cut off there. The stage and the full screen view carry `grid-cols-1` now, which is `minmax(0, 1fr)`. That alone put five previews right on a phone.

**First we repair the preview.** A piece that is cut off at the bottom, or whose parts stand on each other because the stage is too low, gets a taller stage (`TALLER_STAGE`). A demo with a small fault gets the class it was missing. Intaglio, Keycast and Lens needed the first, and they carry no note.

**What is left carries a note above the stage:** "Use a wider screen for the best experience." `WIDE_ENOUGH` in `workspace-layout.ts` names these nine pieces, each with the width of the stage from which it looks right. From there on CSS hides the note.

**The width of the stage counts, not the width of the window.** The sidebar opens at 1024 px, so the stage is narrower in a window of 1024 px than in one of 900. The note asks its own container, which is as wide as the stage.

**A person decides who is on the list, by looking at pictures.** A script can find cut words and boxes that scroll sideways, and both can be just right: a marquee cuts words all day long. It named 23 pieces, and 8 of them looked bad. It missed six.

## Considered

- **A note on every preview of a phone.** Most of them are fine, so nobody would read it any more.
- **A preview that shrinks.** The text becomes too small to read, and a finger can't hit anything.
- **Measuring in the browser.** That is a script on every page for something that only changes when a piece changes.

## Consequences

- Look at a new component in a window of 390 px. If its preview is squished there and neither a taller stage nor its demo can cure that, it gets a row in `WIDE_ENOUGH`. When a piece is made new and fits, its row goes.
- The skeleton shows an empty bar of the same height, so nothing moves when the page starts. The note has room for two lines in every language, down to a window of 320 px.
- `check:registry` has the rule `stage-row`. It fails when a row in `TALLER_STAGE` or `WIDE_ENOUGH` names a component that is gone.
- The note belongs to the Preview tab. The code tab and the full screen view have none.
