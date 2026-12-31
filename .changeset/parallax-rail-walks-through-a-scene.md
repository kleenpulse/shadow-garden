---
"motion-garden": minor
---

Parallax Rail is made new. It used to be three rows of small things that moved at slightly different speeds. Now the planes lie behind each other and fill the section, so your content travels through a scene, and one more plane can pass in front of it.

- `near` is the plane in front. It moves faster than your content.
- `onTravel` tells you how far the rail is and how fast it goes, for a progress bar, a rising sun or lanterns that swing. `label` names the rail for screen readers.
- A finger can also push the rail sideways and throw it, and so can the sideways scroll of a trackpad. When somebody reaches a link with Tab that is not in view, the section goes there.
- With reduced motion the rail is a plain row that people scroll themselves. Before, it stood still at its start, and everything after the first screen was out of reach.
- Without a height class, the section is now as long as the walk. Before, it had no length and did not move.
- `planes` now counts from the front, so your content always stays. Before, a smaller number took the content away first. It starts at 5 (was 3).
- Three other props start with new values: `depthSpread` at 0.9 (was 0.45), `fadeEdges` at 0 (was 0.12) and `railGap` at 0 (was 24). `railGap` now lifts each plane above the one in front of it, because the planes are no longer rows under each other. Links and code with the old values still work.
- It needs no `motion` anymore. If you copied it, take `parallax-rail.tsx` again and copy `use-animation-loop.ts` with it.
