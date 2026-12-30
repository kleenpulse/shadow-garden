# 0017. Shard Orbit bends light through a stone made of planes

- **Status:** Accepted
- **Date:** 2026-12-25
- **Applies to:** `components/registry/shard-orbit/shard-orbit.tsx`, `shard-orbit-scene.ts`, `shard-orbit-shaders.ts`

## Context

The old Shard Orbit was an eight-sided shape in violet with a glow, and flat splinters around it. Light never went through it, so it looked like a logo. The owner asked for hero templates that do not look like a copy of something better. The new one is a real thing in a real place: a quartz point with two ends over a dark table, under the lamp of a jeweler.

A gem is the hardest solid to draw, because everything you see in it is somewhere else. A ray goes in, turns, is thrown back three or four times and comes out in another direction, and each color takes its own way. This has to run on an integrated chip at 1920 x 1080.

It talks to WebGL2 itself ([ADR 0011](0011-raw-webgl-compiled-in-the-background.md)).

## Decision

**The stone is a list of planes.** `STONE_SLABS` holds twelve pairs of parallel planes: three for the sides, six for the two points, and three smaller ones that are out of order, as on a grown stone. A ray leaves a solid like this through the nearest plane ahead of it, so one bounce is one short loop (`nextWall`) and not a march. The outline that is drawn, the thin light on the edges and the engraving for browsers without WebGL are cut from the same list (`cutFaces`), so a changed number changes all of them.

**One ray carries the whole rainbow.** Three rays for red, green and blue cost three times as much and show three separate lamps. Here a ray also carries `split`, how much its direction changes with the color. `lamps` then works out which part of the spectrum hits the lamp, so a flash is a smooth band from red to blue.

**The alpha of the stone's picture is not opacity.** Its bits hold two numbers: which way the ray took through the stone (one of 509 names) and how close it came to an edge between two faces (31 steps on a logarithmic scale). The picture is made of 16-bit floats, and those keep every bit, so both go in as one integer that is read as a float (`unpackHalf2x16`). The integers start at the bits of 1.0 and end below those of infinity. A value below 1 is still the cover of the outline. `settle` reads both and mixes a pixel only with neighbors whose ray took another way, by how close each of them is to the edge. That smooths the edges inside of the stone, which multisampling cannot see, because there is no geometry there. The same pass holds a single bright pixel down to what its neighbors show. Only the outline takes four rays per pixel. A second picture for the two numbers would be the plain way, but Chrome on Windows then builds the program again at its first draw, and the page stands still for more than a second.

**The light on the table is real.** `beam` sends a grid of 60 x 104 rays from the lamp through the stone and writes down where they land. `caustic` draws the cells of this grid on the table, once for each of ten colors and once more as the shadow. Two neighbors are joined only if they took the same way through the stone, otherwise a streak of light would run from one facet to another. The landing places are kept as whole numbers (`floatBitsToUint`, `RGBA32UI`): they need 32 bits, and a browser that can only draw into 16-bit floats can still draw into those.

**Splinters out of focus are drawn small and blurred there.** The near ones cover a large part of the screen. Each is drawn into its own tile of a picture (8 x 6 tiles of 96 pixels), blurred there with 24 samples and put on the screen as one square. The change between sharp and blurred happens where both ways show the same picture (`isSharp`, `WIDEST_EDGE`), so nothing jumps.

**It rests when nobody touches it.** After three seconds (`CALM_AFTER`) the lights on the table are drawn on every second frame, the mirror image and the glow on every fourth. The difference is at most 12 of 255. Any touch brings all of it back at once.

**Flat values take the first corner of a triangle.** The rule of WebGL is the last corner. On Windows the browser draws with Direct3D, which takes the first one, so it builds an extra geometry shader for every program with a `flat` value. That was 24 to 68 ms on a first visit. `WEBGL_provoking_vertex` avoids it, and the corners of the lights on the table are listed in the order that fits. Do not change that order.

**Short loops count to `uTwo`**, a number that is always 2 but that the compiler cannot know. It writes out a loop of known length and then takes longer: a constant in its place made the two programs of the stone 3 to 15 % slower to compile. No difference per frame could be measured.

**The words come first.** Canvas and scene are made after three frames (`FRAMES_FOR_WORDS`), when the page is painted. After that one program per frame goes to the compiler, and one that is ready is tried on a small target (`tryOn`), because a graphics driver finishes a program at its first draw. Two programs per frame showed the stone 0.16 seconds earlier, but the page stood still for longer.

**An engraving waits in the place of the stone.** On a first visit the three large programs compile for one to two seconds. After half a second without a stone the drawing for browsers without WebGL fades in at the same place and the same size, and the stone fades in over it. It is cut from the same planes, so nothing moves when they change places. Do not make the wait shorter: on a second visit the stone is there after 0.42 to 0.5 seconds, and with 0.25 the drawing flashed up first. On paper it is the drawing that shows, in black lines ([ADR 0026](0026-a-hero-on-paper-and-on-a-page-that-turns.md)).

**No gradient in CSS on a first visit.** In a browser that has never seen the page Chrome compiles a shader for the first gradient. In an upright box a gradient behind the words held the page for 217 to 383 ms on an NVIDIA card, with 4 stops as well as with 11. So the soft edge behind the words is a mask of 1 x 32 pixels, which costs nothing that can be measured, and the rainbow under the button is a picture of 7 x 1 pixels, both inside of the source. The glow in the heart of the engraving is a mask of 32 x 32. That one cost about 80 ms on the same card, so it is painted only without WebGL.

**No splinter crosses the words.** `placeShard` lets a splinter shrink before it comes to the text (`onWords`), and grow again behind it.

**A phone keeps its scroll** ([ADR 0013](0013-a-finger-can-scroll-past-a-hero.md)). A finger turns the stone sideways only, a mouse turns and tips it, and only a mouse moves the lamp while it hovers. A `pointercancel` takes back everything since the press (`undo`): the turn, the speed, the three seconds of rest, and the way that the turn has already carried the ring of splinters and the dust (`carried`). A slow finger holds the scene for three frames or more before the browser takes it away, and that is enough to push the ring along. So a swipe that turns out to be a scroll leaves no trace. `onPointerLeave` listens to the mouse only for the same reason: a finger leaves too when the browser takes it away, and that would wake the scene. A mouse that moves with no button down has let go, because a release can get lost, in a context menu for example. A release while the hero is paused throws nothing. An arrow key pressed together with Alt, Ctrl or Cmd belongs to the browser.

**A mouse lights the stone on the press, a finger on the tap.** A swipe may begin on the button, and then it belongs to the page.

**The stone stands up again by itself**, but only with `autoSpin`. Without it the stone stays as you left it.

**The lamp chases a goal and has no clock.** Every press adds one turn to `lapGoal`, and `lapPace` follows it like a spring, at most `LAMP_PACE`. A second press while the lamp is on its way makes it go on, and it never jumps back to the start. More than one and a half turns ahead (`LAPS_AHEAD`) are not taken, so a fast finger cannot wind it up. The extra light (`surge`) comes from the speed of the lamp, so both always end together.

**The warm softbox turns with the lamp**, because the lamp is what lights it. `hangLight` paints the small picture of the room again when the box has moved, and leaves it alone otherwise. When the lamp goes from one side to the other, 20 % of the stone change with it. Without the box it was 9 %.

**One bad pixel stays one pixel.** `finite` stands in the last line that writes into the glow. Without it a value that is not a number grew into a black square of 64 pixels for a frame.

**Held keys and hard throws have a limit** (`limit`, `FASTEST_THROW`, `FASTEST_BY_KEY`, `FASTEST_TIP`). One second on an arrow key made four turns before. The limit is soft: a slow throw keeps its speed, a fast one comes close to the limit and never passes it.

**With reduced motion the button holds the moment.** Nothing swings. The first press shows the stone in the middle of its fire, the second one puts it out.

**A title without spaces is not one long word.** `titleSize` fits the longest word into its column. Chinese, Japanese, Korean, Thai, Lao, Khmer and Burmese can break inside a word, so `narrowest` asks for less room there, and a letter of the first three counts as 1.9 letters. Scripts with marks above and below the line get more line height (`TALL_SCRIPT`).

**On a right-to-left page the whole stage is mirrored** (`--side`), and drag, lamp and arrow keys are turned around with it. The sign comes from the computed direction and not from `rtl:` of Tailwind, which also matches a left-to-right part of a right-to-left page. It is read again when the page turns ([ADR 0026](0026-a-hero-on-paper-and-on-a-page-that-turns.md)).

## Numbers that belong together

| What | Where | Goes with |
|---|---|---|
| 0.66 and 1.42 (`BEAM_WIDE`, `BEAM_TALL`) | `shard-orbit-shaders.ts` | The size of `STONE_SLABS`. The grid of rays has to cover the stone from every side |
| 0.75 (`CLOSEST_ZOOM`) | `shard-orbit-scene.ts` | The height of the stone. Any closer and its tip leaves the picture. An old link with a smaller `zoom` stops here |
| 0.92 in `onPointerMove` | `shard-orbit.tsx` | `FOCAL` and the radius of the stone, so that its skin stays under the hand |
| 4 / 7 and `410 / distance` | The keyboard target in `shard-orbit.tsx` | The outline of the stone, so that the focus ring fits around it |
| 16 turns, after which `belt` starts again | `advance` | The lanes of the dust, which run in sixteenths of the ring. With another number the dust jumps |
| 7.4 s for the picture on the catalog card | `scripts/posters/takes.ts` | The ring. All of its splinters stand well between 6.7 and 8 s |

## Consequences

- Every prop kept its name. The three colors and `formation` have new defaults, and `zoom` starts at 0.75. `rimColor`, `dispersion` and `inclusions` are new, and so are `ctaHref` and `stoneLabel`. An old link shows the new scene with the values it carries.
- `ogl` is gone and there is no package to install. The script a visitor loads for it (without React) went from 71 KB to 94 KB, or from 23 KB to 29 KB with gzip.
- One frame at 1920 x 1080 costs a UHD 630 10 to 12 ms at full clock, and 12 to 13 while the pointer moves. The old scene needed 2.4 to 2.7. It holds 60 frames a second there, but a page with other heavy things next to it has little room left. Most of it is the light inside the stone. Fewer bounces can be seen (33 dB), and saved nothing that could be measured.
- On a first visit the page stands still for 0.03 to 0.05 seconds on that chip (it was 0.23 to 0.43) and for 0.12 to 0.22 on an NVIDIA card (it was 0.48 to 0.58).
- On a true first visit the stone appears after 1.6 to 2 seconds, because three large programs compile in the background. The words are there at once, and the drawing after half a second.
- The canvas never has more than 5.5 million pixels (`PIXELS_MOST`), and a chip that is too weak steps down. When two rounds of 50 frames in a row take longer than 20 ms per frame (`SLOW_FRAME`, `FRAMES_TO_JUDGE`), it draws as many pixels as would take 13 ms (`GOOD_FRAME`), but never more than 2.4 million (`PIXELS_FEWER`) and never less than 45 % of what it had (`SHARE_FEWEST`). When the smaller picture has then run smoothly for four rounds (under 18 ms per frame), the full size is tried again, twice at most. Four smooth rounds at the full size clear that count. So a strong computer that is busy now and then gets its sharp picture back, and a chip that is really weak ends with fewer pixels. One hole is left: when three busy moments follow each other within a few seconds, so that the second and the third fall into the two tries, a strong computer keeps fewer pixels too, until its box grows. The entrance does not count. A 4K screen on the UHD 630 goes from about 35 to 60 frames a second that way, and the scene is softer than the text on it. At 2560 x 1440 the chip is at the edge. At rest it keeps the full size and runs at 50 to 54. While the pointer moves it needs a little more than 20 ms, so it steps down to about 2030 x 1140 at 60, and tries the full size again as above.
- The step down stays only if it helps. One round later it looks at the pace again. The first ten frames after the step do not count (`FRAMES_OF_CHANGE`), because making the new pictures takes time of its own, and with it the verdict was a matter of luck. When the pace is not at least a tenth faster, something else sets it, for example a phone in low power mode, which draws 30 frames a second and no more. Then the full size comes back for good. The price: each time a strong computer is busy with other work for about two seconds, the picture is softer for about four seconds more. And on a chip that is really weak the size changes up to five times in the first half minute, down, up, down, up, down, and then stays.
- That verdict belongs to the box it was made in. When the box grows to more than one and a half times that area (`MUCH_LARGER`), the full size comes back and the watch starts again. Without this, a box of 390 x 700 that was slow for two seconds and then grew to 1920 x 1080 went on with 467 x 263 pixels. An address bar that hides and a phone that turns stay below that line.
- In the helix, splinters pass behind the last letters of a long title.
- A site whose security policy forbids `data:` pictures loses the soft edge and the rainbow line. Nothing else breaks.
