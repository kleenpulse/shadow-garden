---
"motion-garden": minor
---

Approval Flow is made new. Your answers are printed on labels now, and they fly onto a pass for the agent that hangs next to the question. A seal on it grows by one ring per decision, and the last answer brings the stamp.

- All props keep their names, ranges and defaults, and `steps` and `onSubmit` work as before.
- New prop: `strings` replaces every word that the component writes itself, also for screen readers.
- All chosen labels are on the pass. Before, a second answer was a "+1".
- Digits choose an option, Enter goes on, Escape in the "Other…" field takes back what was typed. `autoAdvance` no longer jumps ahead while you walk through the options with the arrow keys.
- It has no card around it any more and takes its text color from the page, so it fits on every ground. In a narrow container the pass is a ticket below the question.
- The files are new: `decision-pass.tsx`, `seal.tsx` and `stamp.tsx` replace `decided-rail.tsx`. Copy all of them. `summarise` in `types.ts` now returns every chosen label. `travellingOption` and `travelId` are gone.
