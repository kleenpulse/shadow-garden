# 0041. Weave hangs a sheet of silk and lights its threads

- **Status:** Accepted
- **Date:** 2026-12-30
- **Applies to:** `components/registry/weave/weave.tsx`, `weave-cloth.ts`, `weave-paint.ts`, `weave-shaders.ts`

## Context

The first Weave was a grid of flat quads on a 2D canvas. It tore, but it never looked like cloth: no folds, no light, no threads. It simulated in two dimensions, so it could not fold at all. It cost 4.9 ms of script and 630 KB of garbage per frame. A torn sheet stayed torn, and a free sheet fell off the stage and left it empty.

The new one is a sheet of silk in three dimensions, lit like a woven fabric, that can be grabbed, torn and looked at from the side.

## Decision

**The solver runs on the processor, in small steps.** Position-based dynamics: `travel` moves the points, `tighten` pulls each link back to its length. One step is cut into `iterations` small steps with one pass each, because many small steps with one pass converge better than one step with many passes. 1200 points and 6 small steps take 0.6 ms.

**Three changes made that fast enough.**

- Links across are pulled in two groups, the even and the odd ones (`tighten(cloth, across, 0, 2, …)` and `1, 2`). In one group each link waits for the result of the one before it, and the processor cannot work ahead.
- No square root: `long + goal` stands in for it, which is exact at the rest length and close enough near it.
- The wind is made of sines per row and per column (`gusts`), not per point.

**Bending has a force of its own** (`flatten`). With links alone, a sheet buckles at the size of its grid: the hem zigzags from point to point. The edges bend less easily than the inside (`limp`), like a real hem.

**One diagonal per small step, and the two take turns.** A sheet with braces in only one direction is stiffer that way and leans. Braces that work only in every third step pump energy into the folds, and the sheet never comes to rest.

**Only a hand tears the cloth.** Links are allowed to snap from the moment somebody grabs the sheet until one second after they let go (`risk`). Without this rule a heavy, soft sheet (`iterations` 1, `stiffness` 0.1) shreds itself under its own weight. While nobody holds it, `ease` remembers how far the sheet is stretched at rest, and a thread has to be pulled further than that. One link snaps per step, always the worst one, and links next to a gap are weaker (`WEAK`), so a tear runs from thread to thread instead of the sheet falling to dust.

**It mends, and it always gets there.** After `mendAfter` seconds without a hand, each torn pair gets a longest distance (`gaps`). That distance shrinks by up to 14 px per step (`shrink`), and every small step holds the pair to it (`haul`), like any other link. When it has shrunk to the length of a link, the pair is joined (`mend`). So the time it takes depends only on how far apart the pieces lie. The first version pulled each pair once per step, after the small steps. The weight of the sheet took that back: a sheet torn off at an eyelet stayed torn in half of the trials. In 671 trial pulls (three ways to hang, three sizes of stage, grids from 12 x 10 to 48 x 36, limp cloth, a storm) every sheet is whole again after 7.2 seconds at the latest, the 4 seconds of waiting included. At 0 the sheet stays torn.

**It comes to rest by slowing time down.** Without wind the folds of a hanging sheet keep creeping for a long time, and stopping them dead shows. So 6 seconds after the last touch time itself slows to zero within 3 seconds, and then nothing runs. With wind it never rests, which is the point of wind.

**The picture is raw WebGL2** ([ADR 0011](0011-raw-webgl-compiled-in-the-background.md)). Positions and strain go to the graphics chip as two small textures of 40 x 30 pixels. Each point draws one patch, and the vertex shader rounds it with a quadratic B-spline over its nine neighbors. That is why 1200 points look smooth, and why a tear can run between any two of them: a patch whose link is cut takes no value from the other side.

**The threads are not a picture.** The fragment shader works out which thread lies on top at each pixel (a 2/2 twill), with a dye for the threads that run down and another for the threads that run across. Each kind has its own long highlight, across its own direction, and that is what makes silk shimmer. Color and relief of the single thread fade out separately before a thread gets smaller than a pixel (`fine`). When both faded together, rings of moiré ran over the folds.

**Two shadows from one map.** The sheet is drawn once from the lamp. The cloth reads that map with five taps, turned by a different angle at each pixel. The wall behind reads a blurred copy of 160 x 160.

**A frayed edge is drawn twice.** The first pass draws only what is solid and writes depth. The second draws the loose ends of the torn patches with soft edges and writes none. A thread keeps its length for its whole patch, so loose ends hang on the cloth and never float next to it.

**The picture is never larger than 5.2 megapixels** (`MOST_PIXELS`). That is full sharpness up to 1440 x 900 at a density of 2. On a 4K screen a UHD 630 fell to 44 frames per second without the limit.

**The eyelets sit one point in from the corner** on a fine sheet (`inset`), as on a real flag. In the corner itself, one thread carried everything. Which points hang on metal stands in an array of its own (`pinned`). `loose` is not enough for that, because the points in a hand are not loose either, and the painter once put a third eyelet under the hand.

**It is looked at from the front, and turned by hand.** A drag that starts next to the cloth turns the view, so do the arrow keys. A drag down brings the top toward the viewer. The view cannot be turned past 57 degrees to the side: from the edge a sheet is a line.

**A mouse makes a breeze.** The faster it passes, the harder the cloth is pushed. The push is limited, and it ends by itself.

**Paused, and with reduced motion, it hangs still at once.** The sheet is settled by 130 steps in slices of 7 ms before the first picture. The same happens when it is paused in the first second, while it still swings into place, and when a value changes while it is paused. A new size starts it again as well: always with reduced motion, and in a pause while the sheet is still being settled. So the canvas takes its new size right before it is painted, and not when the size is told: until the new sheet is settled the last picture stays, stretched to the box. When it was cut at once, it stood empty for the whole drag and for about 25 frames after it. With reduced motion there is no wind, and a torn sheet is replaced instead of mended in front of your eyes. Enter and Space send no gust then, so they are left to the page, and Space scrolls it.

**What stands behind the cloth is there to be looked at.** `children` lie under the layer that takes the pointer, so a link or a button in them cannot be clicked. The whole stage is a place to pull, and to turn the view from.

**Without WebGL2** a 2D painter draws the same cloth as flat quads.

## Numbers that belong together

| What | Where | Goes with |
|---|---|---|
| `LAMP` | `weave-paint.ts` | The two `LAMP` constants in `weave-shaders.ts`. The shadow map and the light have to agree |
| `METER`, 170 | `weave-cloth.ts` | How many pixels a meter is. `gravity` and `wind` are in real units because of it |
| `THREAD`, 2.6 | `weave-paint.ts` | Width of a thread in pixels. Thicker threads look like a basket |
| `SETTLE`, 130 | `weave.tsx` | Steps until a hung sheet is quiet. A softer sheet needs more |
| `firm` and `limp` | `hangCloth` | The cloth is stronger around an eyelet or a rod, or the pull of one hand rips it off there first |

## Consequences

- One frame at 1920 x 1080 costs the script 1.4 ms (before: 4.9) and leaves 1.6 KB of garbage (before: 630). A UHD 630 holds 60 frames per second there, at rest, under the pointer and during a drag. It needs 10 ms of the chip for it, where the old one needed almost none.
- 48 x 36 points, the most the controls allow, still hold 60 frames per second.
- `cols` starts at 40 (was 26), `rows` at 30 (was 18) and `tearThreshold` at 1.5 (was 1.9). Links with the old values show the same silk with larger folds.
- Colors have to be hex. The old one took every CSS color.
- The sheet fits its stage: cells are never more than 2.2 times as wide as they are high, so 8 x 36 points do not leave it. In a box lower than 600 px the sheet is shorter for its width (`placeFor`), because a small sheet folds less and hangs longer.
- Each sheet holds one WebGL context, and a browser keeps about 16.
