The history itself and the callbacks are not in the props table:

- `nodes` is the current line, the oldest step first. A step is an object with an `id`, a `label` and anything else you want to get back.
- `branches` holds the futures I left, the newest first. Each one is `{ at, nodes, from }`: `nodes` are only its own steps, and `at` is the index in the current line of the step it left. `from` is optional. It is the `id` of the step it left, and a future that left another future needs it.
- `index` is the step the bead stands on. `onScrub(index)` asks for another one, also during a drag, once for each step.
- `onEnterBranch(branch, index)` asks for a future. Make `branches[branch]` the current line and go to `index`, both in one update. This `index` counts from the first step of the new line, and it is the place under the hand. No call of `onScrub` comes with it.
- `onTravel(from, to, share)` says where the bead is: between the steps `from` and `to`, with `share` from 0 to 1. It comes at the start, after each render, and in every frame while the bead rolls, so a page can blend two of its states. Write to a ref, a canvas or a style in it, and do not set React state.
- `renderPeek(step)` draws a small picture over a step while a mouse is on it. The label of the step stands below the picture.
- `label` is the name of the slider for screen readers. `strings` holds everything else they read: `step(label, at, of)`, `future(label, at)` and `empty`. Translate them with the rest of my page.

Every `id` must be unique over `nodes` and all `branches`, and a step keeps its `id` when it moves from one line to the other. An `id` made from the place in the line does not work, because step 3 of the current line and step 3 of a future would share it.

If I have no history yet, use the hook `useRewind`. It keeps every state, also the states in the futures, and answers with all the component asks for. `push(state, label)` adds a step after the current one. If there were steps ahead, they become a future.

```tsx
"use client";

import Rewind from "@/components/registry/rewind/rewind";
import { plant, useRewind } from "@/components/registry/rewind/use-rewind";

export function Counter() {
  const { state, push, undo, redo, go, enter, nodes, branches, index } = useRewind(() => plant(0, "Start"));
  return (
    <div>
      <p>{state}</p>
      <button type="button" onClick={() => push(state + 1, `Plus one is ${state + 1}`)}>Plus one</button>
      <button type="button" onClick={() => push(state * 2, `Double is ${state * 2}`)}>Double</button>
      <button type="button" onClick={undo}>Undo</button>
      <button type="button" onClick={redo}>Redo</button>
      <Rewind nodes={nodes} branches={branches} index={index} onScrub={go} onEnterBranch={enter} label="Steps of the counter" />
    </div>
  );
}
```

A history that already has steps when the page opens is built the same way, outside of React: `grow(history, state, label)` adds a step and `walk(history, index)` goes back to one. Both give you a new history, and the last one is what the function in `useRewind` returns.

A rail that runs across is as wide as its parent and as high as its tracks. One that runs down fills the height of its parent, so give that parent a height.
