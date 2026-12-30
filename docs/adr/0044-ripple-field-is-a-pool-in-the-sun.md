# 0044. Ripple Field is a pool in the sun

- **Status:** Accepted
- **Date:** 2026-12-30
- **Applies to:** `components/registry/ripple-field/ripple-field.tsx`, `ripple-water.ts`, `ripple-floor.ts`, `ripple-shaders.ts`

## Context

The first Ripple Field was a dark blue surface with waves on it. The waves were right, but there was nothing under them. A wave shows by what it does to the things behind it, and a plain color cannot bend. The bright lines were a function of the curvature at the same pixel, so they lay on the wave that made them and never crossed.

The new one is a swimming pool seen from above: a tiled floor, a word laid in light tiles, sunlight that the waves gather into lines, and a swim ring that the water carries.

## Decision

**The light is a net that is really thrown.** A net of about 360 meshes across the shorter side (never finer than 2 px) lies on the water. Each knot goes to the place on the floor that the bent sunbeam hits (`LIGHT_VERTEX`), and all meshes are added up. Where the net folds over itself, two sheets of light cross, and that is the pattern everybody knows from a pool. How bright a mesh is follows from how much the water squeezes it there. That number is worked out from the curvature of the water (`outFocus`) and not from the size of the drawn triangle, or each triangle would show. The net is drawn at twice the size and averaged down (`SOFTEN`), or thin lines would have steps.

**The swell is not simulated.** The hand, the stones and the ring disturb a grid that is solved step by step. The slow movement of the whole pool is ten sine waves (`SWELL`) that are added when the slope is worked out. So it never dies out and never builds up, and `swell` 0 really is still water. With `autoRipple` off as well, the pool comes to rest: nothing is drawn any more when the ring lies still (`isAdrift`) and the waves are too flat to change the picture. How long that takes follows from `damping`. It is 17 seconds after the last push at the default, and a minute at most.

**A stone does not add water.** The first version pressed one dent into the surface, and a dent alone makes one weak ring. A stone now pushes the water down and up for about three swings that get weaker, and each push takes as much water around it as it puts in the middle. That gives a train of rings. A wider stone also pushes for longer, so its wave would grow with the square of its size and dig a hole. So everything wider than a stone at the default size pushes more softly (`flatten`), and a wide hand makes a broad wave and not a high one.

**The glints cheat a little.** The sun stands 32 degrees from straight above (`SUN`), so a wave has to lean by 0.28 to mirror it up to you. The usual swell never does: it leans by 0.2 at most, and 99 % of it by less than 0.15. Then the sun would show only in a splash, and `glossiness` would do nothing you can see. So the glints appear at a lean of 0.125 in the same direction (`FACET`). That is 0.7 % of the water, a few sparks that walk over the pool. A glossier surface makes a glint smaller and brighter by the same share, so a change of `glossiness` adds no light.

**The wall is outside the picture.** The water goes on for about 48 px on each side, so waves come back a moment after they have left, and light from outside falls in.

**The ring does not read the water.** Reading the water back from the graphics chip would stop the page. The script knows where each stone fell and how fast waves run, so it knows when they reach the ring (`arrives`), and gives it a push then. The ring tilts with the water all the same: the vertex shader reads the slope at eight points around it.

**The floor is one texel per tile** (`layFloor`). The word is written once into a tiny canvas with 4 x 4 dots per tile, and how much of a tile it covers decides if the tile is light. The shader draws the tiles, the joints and the glaze, so they are sharp in every size. The letters get their font from the element, so `className` sets it. A tile is 15 px wide, less in a small box and more in a large one (`tileFor`), because a letter needs about eight tiles across before an N looks like an N.

**The slope is read through a smooth curve** (`smoothSlope`, a cubic B-spline). With the usual filter of the chip, straight joints got a kink at each cell of the grid.

**The water moves in steps of 1/60 second** on every screen, and the picture stands between the last two of them. So a wave is as fast at 144 Hz as at 60. Everything in the picture has to show the same moment: the chip mixes the last two states of the grid (`share`), the ring is mixed in the same way (`before`), and the swell is worked out for that moment (`time` in `onFrame`). With only the grid mixed, the swell and the ring stood still in some frames and jumped in others, even at 60 Hz, because no screen hits 1/60 second exactly.

**A new size keeps the water.** On a phone the box changes its size in many small steps while the address bar slides away. So `pour` copies the waves into sheets of the new size, around the middle and without stretching them, and the ring keeps its place in the box. The 78 steps that fill the pool with its first waves (`warmUp`) run only at the start and after the browser took the context away. After that the clock and the ring are put back to where they were, or the swell would jump. The canvas itself gets its new size only in `paint`, right before it is drawn. A new size empties a canvas, and the loop draws in the next frame. With the size set in `resize`, nearly every frame was black while somebody dragged the edge of the window.

**It hears the pointer on the window, and the press on the water.** The first version did this too, and it has to stay: people put a headline over the pool, and waves have to run under it.

**A finger can scroll the page past it** (`touch-pan-y`). The first version held every finger. Now a finger makes waves after it has moved 9 px (`SLACK`) and more sideways than up or down. A stone falls when a finger lifts without having moved. So a swipe leaves no trace. A finger that starts on the ring keeps the page still, because the ring can be thrown in every direction. The class cannot say that for a part of an element, so a `touchstart` listener that may cancel does it.

**The keyboard has a hand as well.** Enter and Space drop a stone, the arrow keys push the ring. A press gives the pool the focus, and from then on these keys no longer scroll the page. So a pool behind a headline should get an empty `label`, which turns it into decoration: no role, no tab stop, hidden from screen readers. While the water is paused, every key goes to the page. Under reduced motion the pool is a picture: `role="img"`, no tab stop, and a label that names no keys.

**It talks to WebGL2 itself** ([ADR 0011](0011-raw-webgl-compiled-in-the-background.md)), and `ogl` is gone from this entry. All programs compile in the background, and nothing is drawn until they are ready. When the browser takes the context away, the pool is opened again as soon as it comes back. Without WebGL2 there is a still, tiled floor in the color of the pool, or `fallbackSrc`.

**The picture is never larger than 5.2 megapixels** (`MOST_PIXELS`), as in Weave ([ADR 0041](0041-weave-hangs-a-sheet-of-silk.md)). That is full sharpness up to 1440 x 900 at a density of 2, and a UHD 630 keeps 60 frames per second there and on a 4K screen. With half of that the joints between the tiles were a little soft on a dense screen.

## Numbers that belong together

| What | Where | Goes with |
|---|---|---|
| `SUN` | `ripple-shaders.ts` | The shadow of the ring falls to (54, -65) in `resize` in `ripple-water.ts`, away from the sun. Turn one and turn the other |
| `FACET` | `ripple-shaders.ts` | Points away from `SUN`. Turn one and turn the other |
| `MOST_PUSHES`, 24 | `ripple-water.ts` | `uPush[24]` in `PUSH_VERTEX` |
| `FIRST_WAVE`, row 9 | `ripple-water.ts` | `WAVES` in `ripple-shaders.ts`. Ten rows, one per wave of `SWELL` |
| `USUAL`, 0.036 | `ripple-field.tsx` | The size of a stone at the default `splatRadius`, 1.2 times 0.03. Up to this size a push keeps its full force |
| `LAW`, row 19 | `ripple-water.ts` | `LAW` in `ripple-shaders.ts` |
| `BLOCK`, 32 | `ripple-water.ts` | The 32 and 33 in `LIGHT_VERTEX` |
| `speed`, 122 | `ripple-field.tsx` | How many px a wave runs in a second at the default `tension`. When a wave would run further than 0.68 of a cell in one step, the solver takes two or more smaller ones |

## Consequences

- On the Intel chip at 1920x1080 both versions keep 60 frames per second with a longest gap of 17 ms, at rest and under a moving pointer. The scripts take 0.15 to 0.19 ms per frame, as before. The picture itself costs more, because there is a floor now, and light on it: 5.6 ms of the graphics chip per frame instead of 0.9 when nothing limits the frame rate. At 60 frames per second the chip lowers its clock, and then it is 10 to 12 ms instead of 2, out of 16.7. The largest picture, 5.2 megapixels, takes 11.7 ms at full clock.
- The start is smoother. In six cold starts each, the longest gap was 50 to 67 ms, with one of 150, instead of 83 to 100. The first picture comes later, after 0.22 to 0.36 seconds instead of 0.10 to 0.15, because no program is asked before it is ready.
- `deepColor` starts at a light blue (`#0a88d8`) and no longer at a dark one. A dark pool hides its floor. Links and code that set a color keep it.
- `waterColor` is the color of the sunlight. It was the color of the glints, which is nearly the same thing.
- Text over the pool needs `pointer-events-none` if a press there should drop a stone.
