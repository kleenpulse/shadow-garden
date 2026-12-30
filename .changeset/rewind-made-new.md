---
"motion-garden": minor
---

Rewind is made new. An undo history is a yard of engraved tracks now, with a bead of light on it. Drag the bead back and your work reverts under your finger. Do something new from there, and the old future stays on a track of its own. Drag the bead through the fork and you are back in it.

- It does not need `motion` any more. Only `clsx` and `tailwind-merge` are left.
- New hook `useRewind`: it keeps a history of your states and answers with everything the component asks for. If you have a history of your own, keep it: `nodes`, `branches`, `index`, `onScrub` and `onEnterBranch` still take it.
- `onEnterBranch` gets a second argument, the step under the hand. Go there when you open the future. A handler that only reads the first one works as before and lands where it always did.
- Give every step an `id` of its own, over `nodes` and all `branches`, and let it keep that `id` when it moves from one line to the other. An `id` made from the place in the line cannot tell a step from its twin in a future.
- New props: `onTravel` says where the bead is between two steps, so your page can blend its states while the bead rolls. `renderPeek` draws a small picture over a step. `label` and `strings` hold every word a screen reader says.
- A branch can say `from`, the id of the step it left. With it, a future can have futures of its own.
- Entering a future moves no track. Only the colors change.
- Copy `rewind-tracks.ts`, `use-rewind.ts` and `use-animation-loop.ts` together with it.
