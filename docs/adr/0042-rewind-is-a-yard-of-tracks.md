# 0042. Rewind is a yard of tracks, and the bead drives through its forks

- **Status:** Accepted
- **Date:** 2026-12-30
- **Applies to:** `components/registry/rewind/rewind.tsx`, `rewind-tracks.ts`, `use-rewind.ts`, `rewind-preview.tsx`, `rewind-preview-ink.ts`

## Context

The first Rewind was a gray line with a ring on it. The futures you left were short dimmer lines of equal length below it, not connected to the step they had left from. To enter one, you pressed its line, and the ring jumped. The demo was five switches and two lines of instructions, so nobody saw what the piece is for: that no work is ever lost.

The new one draws the whole history as tracks with forks, and the bead can be dragged from one track into another. The demo is an ink drawing. Drag the bead, and the strokes go back into the brush.

## Decision

**A step keeps its lane.** `layTracks` turns the current line and the futures into one tree and gives each track a lane. The step that was seen first goes on straight, and every later one forks off (`remember` keeps the order of first appearance for as long as the component is mounted). So when you enter a future, nothing moves. Only the colors change. If the current line were always on top, entering a future would swap all tracks under your hand.

**The API is the old one.** `nodes`, `branches` and `index` mean what they meant. A branch may now say `from`, the id of the step it left, so that a future can have futures of its own. Without it, `at` counts along the current line, as before.

**One event is one call.** A press on a future calls `onEnterBranch(branch, index)` and nothing else. `index` is the step under the hand. A call of `onScrub` after it would undo the entry in every parent that spreads the state of its render (`setHistory({ ...history, index })`). An old handler ignores the second argument and lands at its own index.

**A step is known by its id, in all lines at once.** That is how the bead stays on its step when the lines change under it, and how a drag finds its track. So an id has to be unique over the current line and every future. If two steps share one, the current line wins, so that a drag along it never leaves it. A step that several futures share belongs to the future that goes straight on from there.

**The bead is the slider, and the rail takes the press.** A press anywhere on the rail gives the focus to the bead, so the arrow keys work after it. The rail stops the browser's own `mousedown`, which would take the focus away again, because the rail itself cannot have it. After a press the bead has no focus ring. The first key brings it back (`isByHand`). A future that is entered with the keyboard also hands the focus to the bead, because its button is gone after that.

**The bead goes through the fork in one move.** It has one number, how far it is from the start, and one spring. On the way to a place on another track, the spring aims at the mirror image of the goal behind the fork (`2 * meet - to`). When the bead passes the fork, its place and its speed are mirrored, and it goes on along the other track. It never stops at the fork, and a new goal in the middle of the way needs no special case. Its top speed grows with the way it has to go (`pace`), so three steps and thirty take about the same time.

**The drawing scales by itself.** The tracks are paths in a view box 1000 wide with `non-scaling-stroke`. The words and the bead sit in layers of the full size that are moved by percent. So a resize needs no measuring and no JavaScript, and the HTML from the server is already the finished picture. The only measuring happens during a gesture.

**React draws the rest, the loop draws the motion.** A render writes the finished state. The loop then writes `d` and `transform` directly, and stops when nothing moves. `onTravel(from, to, share)` tells the page where the bead is between two steps, also from the loop, so a page can blend its own states while the bead rolls. The demo wipes each stroke in and out that way.

**A press takes the nearest track,** with a small advantage for the current one (`pull`): 4 px at the press, 12 px during a drag. Without it the bead would change tracks by accident next to a fork.

**A new future grows.** Its track runs out behind the bead instead of appearing, and the lanes of its neighbors slide (`settle`).

**The engraved look is two copies of the same path.** A white one, moved down by one pixel, lies under a black one. Each copy has one opacity for the whole drawing, not one per path, so a stop on a groove makes no darker spot. It works on any background, because nothing in it is a fixed color.

**The hook is optional.** `useRewind` keeps a history as a tree of steps and answers with the props of the component. The component itself never stores a state of yours.

**The package `motion` is gone.** One spring of ten lines replaced it, because the mirror at the fork has to happen inside the spring.

**The demo paints with ink.** Every stroke is painted once into a small canvas of its own and laid over the paper with `multiply`. A frame only copies finished pictures. The visitor can draw too, and each stroke of theirs is a step.

**The strokes dry on the processor, a few at a time.** One mark is made of up to a thousand thin lines. On a canvas of the graphics chip, the browser built its programs for them in one go, and the page stood still for 180 to 800 ms at its first visit. So the small canvases ask for `willReadFrequently`, which keeps them on the processor, and `dry` paints them in steps of 7 ms per frame, the marks of every future included. The sheet stays blank paper until the marks of its page are there, which takes about 0.1 s. After a change of size the old pictures are stretched until the new ones are dry.

**A petal is dyed once.** Its 22 thin layers are painted in black, and the color goes on at the end with `source-in`. When each layer had the gradient itself, the fine pattern the browser adds to every gradient piled up 22 times and showed as a mesh.

**The gloss of the bead is painted, not styled.** The first radial gradient on a page costs an NVIDIA about 0.3 s, because its driver has to build the program for it. So `polish` paints the three lights once, on the processor, into a canvas of 56 px that lies on the accent color. The HTML from the server has a plain bead, and the gloss comes with the script. For the same reason the card over a step has its edge from two plain fills, one pixel apart. A ring and a shadow made the first hover wait 0.23 s, and the fills make it wait 0.07 s.

## Numbers that belong together

| What | Where | Goes with |
|---|---|---|
| `WIDEST`, 88 and 44 | `rewind.tsx` | Longest distance between two steps, across and down. 44 leaves room for a line of text |
| `gap`, `21 + 1.5 * railHeight` | `rewind.tsx` | Distance between two lanes. It has to stay wider than the bead, `railHeight + 15` |
| `edge` | `rewind.tsx` | Room around the bead and its glow. The padding of the plate is made from it |
| `ROOM`, 2 | `rewind-tracks.ts` | Steps a track keeps free behind its end, for the name of the future |
| `before:-inset-x-5` | `rewind.tsx` | The grip reaches 20 px past both ends, or the outer half of the bead cannot be grabbed |

## Consequences

- Speed on the Intel UHD 630 at 1920x1080, while a hand scrubs the whole rail: 60 frames per second before and after, and no gap over 17 ms. The script takes 0.27 ms per frame (0.12 ms before), the main thread 1.9 to 2.2 ms (1.6 to 1.8 ms before). Garbage is 14 KB per frame (6.4 KB before). It comes from the paths written while the bead rolls, from React and from the pointer events of the demo. Nothing runs at rest or off screen.
- On a computer that has never drawn such a page, the first coat of the rail, its glow and its shadows costs one gap of 0.08 to 0.13 s on the Intel chip and 0.12 to 0.15 s on an NVIDIA. The browser keeps the programs after that. The old piece had nothing to compile (one gap of 17 ms).
- The names of the futures are only shown in a box at least 28 rem wide. In a narrower one the end of the track is still a button with a name for screen readers.
- `renderPeek` draws the small picture over a step. Without it, the name alone appears.
- The agent brief explains the props that are not in the props table, and the hook, in `prompts/rewind.md`.
- On paper and without a script the rail stands as it was rendered.
- On a page that runs from right to left the rail still runs from left to right.
