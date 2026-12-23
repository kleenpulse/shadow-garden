# 0003. The scroll spy reads positions, not intersections

- **Status:** Accepted
- **Date:** 2026-11-28
- **Applies to:** `hooks/use-scroll-spy.ts`, `components/shell/CookbookBrowser.tsx`, `components/shell/SectionRail.tsx`

## Context

The cookbook's section rail shows which section you are reading. The usual way is an IntersectionObserver with a narrow band (`rootMargin: "-80px 0 -70% 0"`). That band has two dead zones: a section shorter than the band never wins, and while the band sits in the gap between two sections nothing intersects at all, so the rail goes blank.

## Decision

- The hook finds the section under a reading line (viewport top plus `offset`; the hook defaults to 88 and `CookbookBrowser` passes `READING_LINE = 120`). It reads `getBoundingClientRect().top` for each heading, at most once per animation frame on scroll. For a handful of headings this is cheap and always gives an answer.
- **At the bottom of the document the last section wins.** The last section is usually too short to ever reach the reading line, but at the end of the page it is clearly what you are reading.
- **`jumpTo` pins the result while a smooth anchor scroll is in flight,** so the rail does not flash through every section on the way. The pin releases when the scroll arrives at the target, when the user scrolls by hand (wheel, touch move, key press; manual input cancels the browser's smooth scroll, so it cancels the pin too), or after `SETTLE_TIMEOUT_MS = 1500`. The timeout is armed on every jump so a target the page cannot actually reach still hands control back.
- The caller builds a new `ids` array every render. The effect keys off the joined contents and every read goes through a ref, so the list is never stale and the effect does not re-run per render.
- A ResizeObserver on `document.body` triggers a recompute, because filtering and late fonts move the sections under a still scroll position and no scroll event fires for that.

## Consequences

- `READING_LINE` in `CookbookBrowser` must sit a little below the deepest point a jump lands a heading at (112 today), never above it. A shallower line would hand the rail back to the previous section the moment a jump settles.
- Do not "simplify" this back to an IntersectionObserver; the dead zones come back.
