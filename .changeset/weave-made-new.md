---
"motion-garden": minor
---

Weave is made new. It is a sheet of silk in three dimensions now, lit like a woven fabric: it drapes, folds, flutters and throws a shadow. Pull too hard and it tears from thread to thread, with frayed ends. Leave it alone and it mends itself.

- New props: `mendAfter` is how many seconds a torn sheet waits before it mends (0 keeps it torn), and `label` is what a screen reader says. Whatever you put inside `Weave` stands behind the cloth, so it also works as a curtain. It is there to be looked at: the cloth takes the pointer, so a link or a button behind it cannot be clicked.
- Drag next to the cloth, or use the arrow keys, to look at it from the side. Enter blows a gust, Home turns back to the front.
- `cols` starts at 40 (was 26), `rows` at 30 (was 18) and `tearThreshold` at 1.5 (was 1.9). Links and code with the old values still work and show larger folds.
- The sheet only tears while somebody holds it, never under its own weight.
- With `pinMode="free"` the sheet sails down and comes in again from the top. Before, it fell once and left the stage empty.
- Colors have to be hex now, for example `#a855f7`.
- Copy `weave-cloth.ts`, `weave-paint.ts`, `weave-shaders.ts` and the new `use-animation-loop.ts` together with it. It uses WebGL2 and needs `clsx` and `tailwind-merge`.
