---
"motion-garden": minor
---

Ripple Field is made new. It is a swimming pool in the sun now. The waves gather the light into lines that dance over a tiled floor, a swim ring floats on the water, and a word of yours lies in light tiles at the bottom.

- New props: `text` is the word on the floor, `ring` and `ringColor` are for the swim ring, `swell` is how much the water moves by itself, and `label` is what a screen reader says. All old props keep their names and ranges.
- `ring={false}` takes the ring off, and without `text` the floor is plain. An empty `label` makes the pool a decoration that the keyboard and screen readers skip.
- `deepColor` starts at `#0a88d8` (was `#1227E1`). Links and code that set a color keep it.
- The ring can be dragged and thrown, and a stone that falls next to it pushes it away. Enter drops a stone, and the arrow keys push the ring.
- A finger can scroll the page past it. Moving sideways makes waves, and a tap drops a stone.
- With `swell` at 0 and `autoRipple` off, the pool rests when the ring lies still and the waves are too flat to see.
- With `reducedMotion` it is a still picture without a tab stop, and a paused pool leaves all keys to the page.
- It needs no package any more, `ogl` is gone. Copy `ripple-water.ts`, `ripple-floor.ts`, `ripple-shaders.ts` and the new `use-animation-loop.ts` together with it.
