# 0015. Grid Horizon bends the air and pays for every line once

- **Status:** Accepted
- **Date:** 2026-12-24
- **Applies to:** `components/registry/grid-horizon/grid-horizon.tsx`, `grid-horizon-scene.ts`, `grid-horizon-shaders.ts`

## Context

The old Grid Horizon was the synthwave picture everybody knows: a violet grid, a banded sun, some ridges. The owner asked for hero templates that do not look like a copy of something better. The new one keeps the name and the idea (a floor of lines, a low sun) and asks what they would be in the real world: a wet stone square at sunset, brass in the joints, and warm air that breaks the sun into slices, as it does over a hot plain.

A floor of thin lines that runs to the horizon is the hardest thing to draw without shimmer, and a mirror doubles the work of every pixel. Both have to run on an integrated chip at 1920 x 1080.

It talks to WebGL2 itself ([ADR 0011](0011-raw-webgl-compiled-in-the-background.md)).

## Decision

**Nothing is painted over the sun.** The slices come from the height at which the disc is read (`trueHeight`). A table holds the layers of the air (`foldLayers`), and each layer bends that height a little, more near the ground. So slices slide, split and join by themselves. The edge is the distance to the disc (value divided by slope, plus a term for the curvature). A plain `smoothstep` drew hollow outlines where the air folds the disc flat and the slope goes to zero.

**A line gets its exact share of a pixel.** `lineShare` works out how much of the pixel a joint covers, as an integral and not as a sample. The table of the slabs has averaged rows for the distance (`laySlabs`, `slabUnder`). Together they are the reason why the far floor stands still.

**The mirror is a small picture with its blur beside it.** The sky, the hills and the headline are drawn once into 1024 x 512 pixels, and then halved five times. A pass may not read the texture it writes, so the even and the odd levels live in two textures (`EVEN_LEVELS`, `ODD_LEVELS`). A puddle reads a sharp level, damp stone a soft one.

**Every counter closes.** Each of them wraps after a whole number of repeats, so the scene can run for days without a jump and without losing precision. The stone wraps at 1, so each scale used on it has to be a whole number (now 13). The slabs wrap at 64 rows, the walk at 100 pi, the air at 6. The clouds swing on a slow sine and never wrap.

**The light runs along the joints.** The distance to a wave is counted along the grid (`wayFrom`), so the light turns corners like in a real net of metal. The haze swallows it between 24 and 96 m. Without that the far edge of the wave is a hard line under the horizon.

**The headline stands on the horizon with CSS alone.** An empty inline box of 60 % of the height (`HORIZON`) carries the last baseline. It is right on the first paint, for any font and any number of lines, and no script has to move it. The letters of the mirror are drawn on a 2D canvas with `willReadFrequently`, because on an NVIDIA card a second graphics context costs 30 to 50 ms.

**The painted sky and the light on the letters are pictures, not gradients.** The sky stands there from the first frame, while the shaders compile. As a CSS gradient it was the most expensive thing on the page for an NVIDIA card, where Chrome builds a shader for the first gradient it ever paints. `pressPicture` writes three small PNG files instead (1 x 128, 16 x 16 and 1 x 16 pixels, 2.7 KB of text together) from the same formulas, and the browser stretches them. The page stood still for 183 to 250 ms before, and for 33 to 100 ms after. The largest difference in the picture is 4 of 255. The pictures on the letters need real transparency: `background-clip: text` masks every layer on its own, and an opaque layer makes the edges of the letters thicker.

**A frame writes only what changed.** The numbers for the shaders are in four groups: the look (a control or the size changed), the light of the sun (the entrance or a flare), the view (something moved) and the moment. A new `quiet` array is the sign that the size changed, so do not reuse the old one.

**`pointermove` is a native listener.** React builds an event object for every move, which was 500 to 1,300 bytes of garbage in each frame.

**The entrance waits, but not for long.** The clock stands still for up to 0.8 seconds until the first frame is drawn, so a slow compile does not eat the entrance. On a page that came from the server the title does not rise, because there it is already painted and would flash.

**A phone keeps its scroll** ([ADR 0013](0013-a-finger-can-scroll-past-a-hero.md)). A sideways swipe looks around with resistance and springs back. The view banks toward a mouse or a pen that hovers, and it comes back when the pointer leaves. A finger never banks it.

**`sunSize` ends at 0.22.** The frame limits the sun anyway, so the upper half of the old range did nothing. An old link with a larger value still works and shows the largest sun that fits.

## Numbers that belong together

The version without WebGL (`PrintedSunset`) repeats two formulas of the shaders in TypeScript, so that nothing jumps when a context is lost. Change them in both places.

| What | In the shaders | In TypeScript |
|---|---|---|
| How the air bends the sun | `trueHeight` | `printSun` |
| Color of the disc | `throughDisc` | `discAt` |

The periods in `foldLayers` (156, 54 and 150) are six times the scale beside them, because the air repeats after `LAYER_SPAN` = 6.

## Consequences

- Every prop kept its name. All four colors have new defaults, and there are three new controls: `mirage`, `wetness` and `walkers`. An old link shows the new scene with the values it carries.
- `ogl` is gone and there is no package to install. The script a visitor loads for it (without React) went from 59 KB to 63 KB, or from 19 KB to 23 KB with gzip.
- One frame at 1920 x 1080 costs a UHD 630 about 6.3 ms at full clock, and 6.8 ms with a moving pointer. The old scene needed 7.0.
- On a first visit the page stands still for 0.02 to 0.03 seconds on that chip (it was 0.17 to 0.22) and for 0.03 to 0.10 on an NVIDIA card (it was 0.18 to 0.30).
- When `backgroundColor` crosses a lightness of 0.68, the floor changes from dark to pale stone at once. There is nothing in between.
- The version without WebGL stands still and has no walkers.
