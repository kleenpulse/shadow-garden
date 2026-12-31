---
"motion-garden": minor
---

Diff Review is made new. Each hunk is now a glazed tile that is cracked around every changed block. When you accept a change, the old shard breaks and falls out, the new one slides into its place, and gold runs along the crack. When you reject it, the tile closes as it was.

- A decided hunk stays open now, so you see what your decision did. `collapseDecided` starts at `false` (was `true`). Set it to fold decided hunks away again.
- In the split view a decided hunk closes into one tile. In a narrow place the two halves stand under each other.
- `onVerdict` tells you every decision, also one that is taken back. `onAccept` and `onReject` work as before.
- `defaultVerdicts` opens a review that is already half done.
- `renderText` draws the text of a line, so you can color it with your own highlighter.
- `strings` holds all words, for another language.
- `seamColor` is the color of the gold.
- Keys work inside the review: J and K go to the next and the previous hunk, A accepts, R or X rejects, U takes it back.
- Words that changed inside a line are marked, and a tab is as wide as four signs.
- The code grows with the font size that a visitor has set in the browser.
- What you copy out of a review is the code alone, with its empty lines.
- In the high-contrast mode of Windows the glaze is hidden, and the buttons and the chosen view stay easy to see.
- It needs no `motion` anymore. If you copied it, take `diff-review.tsx` again and copy the four files next to it.
