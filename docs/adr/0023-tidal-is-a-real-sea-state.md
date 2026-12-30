# 0023. Tidal is a real sea state, and the headline floats on it

- **Status:** Accepted
- **Date:** 2026-12-26
- **Applies to:** `components/registry/tidal/tidal.tsx`, `tidal-sea.ts`, `tidal-shaders.ts`, `tidal-sky.ts`, `tidal-weather.ts`, `tidal-waves.ts`, `tidal-voyage.ts`, `tidal-boat.ts`

## Context

The old Tidal marched rays into six sine waves under a dusk gradient. It moved like water, but nothing in the picture had a size, nothing happened in it, and the hand could not touch it. The owner asked for hero templates that do not look like a copy of something better.

The new one is the open sea an hour after a storm, seen from just above the water: broken cloud, a low sun, and one small fishing boat that rides it out. It talks to WebGL2 itself ([ADR 0011](0011-raw-webgl-compiled-in-the-background.md)).

## Decision

**The sea is a spectrum, and it is two systems.** A swell of 52 m rolls one way and a wind chop of 19 m crosses it (`SYSTEMS`). The crossing makes it weather instead of a pattern. The three tiles (`TILES`: 353, 37.3 and 4.31 m) share no period and lie askew (`TURN`), so no repeat lines up with the view. Every wave makes a whole number of cycles in 480 s (`LAP`). So the time in the shaders stays small, and the sea starts over without a seam.

**The waves are summed in two plain passes, not with an FFT.** 48 terms per direction on a grid of 160 are cheap enough, and the code stays readable for the person who pastes it.

**Every pixel of water is shaded once.** The mesh first writes where each point of the surface went (`uPlaces`), and one pass colors it from there. Crests are smoothed only on pixels that the stencil has marked. The same buffer answers a click: one pixel is read, and the splash starts at exactly that point in the next frame.

**Light comes through a crest by its real thickness** along the ray of the sun. The first version used the small ripples for it, and the light came out in streaks.

**Foam has a memory.** Fresh foam falls to a third in about one second, old foam in about eight (`MEMORY`), and it stays where the crest left it. A still gets its foam from sixteen steps that are played at the start.

**The headline is HTML that floats.** It stands at the waterline, one spring lifts it, and it follows the nod of the eye, or it would leave the horizon. Drawing the letters into the canvas was refused: they get soft on a 4K screen and on a chip that gets fewer pixels. When a crest can stand in front of the words, the graphics chip traces the line of the crest in 32 columns (`CUTS`), and the words are cut there with a clip path. The copy of the 72 loudest waves that the script keeps for the boat and the eye (`loudest`) is not good enough for that: at a high crest it is too low by half a meter in the middle and by 1.5 at most. The trace runs when `swellHeight` is above 0.5 or the big wave is there. While the sea moves, nothing waits for it: the line comes back through a fence and a pixel buffer. Only a still waits.

The words are cut from `swellHeight` 0.5 on, because no water reached them there in a whole turn of the sea. At the default a crest stands in front of some part of the headline 17.5 % of the time at 1280 x 720, and it hides more than half of the letters four times in 480 seconds, for 2.6 seconds at most.

**A long word makes the letters smaller, not broken.** The longest word of the title decides how large the headline may be (`longestOf`, `--longest`). Its width is a guess from its letters: 0.6 em for one, less for narrow ones, more for broad ones and capitals. A real measurement would come after the first paint. The letters stay at 16 px or more, except when the word would not fit then. Of 684 pairs of a title and a box, 109 cut a word before, and none does now. The guess fits the font of this site, Arial, Segoe UI, Times New Roman and Impact. It is too small for Verdana, and for Georgia in capitals.

**A still looks like a fresh mount with the same values.** When the height or the sharpness of the waves changes in a still or in a pause, the boat, the eye and the foam move to the new sea at once. At speed 0 the scene draws nothing as soon as everything has arrived. When the sea stops while the big wave covers the headline, that wave is sent far out, or the headline would stay under water.

**The button does what it says.** "One more wave" sends a wave of 4.7 m (`BIG_ONE`) through the picture. A second press waits for its turn. It never starts a wave inside another.

**A drag turns the view all the way round, one to one with the hand**, and a throw carries at most one picture width. The view goes home by itself, because the sun, the boat and the words are in front. A finger that goes up or down scrolls the page ([ADR 0013](0013-a-finger-can-scroll-past-a-hero.md)).

**The clouds are painted into a dome, not drawn in every frame.** The next sky is painted slowly and faded over after 70 m of wind. The dome holds the light as `sqrt(1 - exp(-light))` in ten bits, because the usual float format showed bands. The first sketch is cut into 6 strips and later ones into 14, one strip per frame (`STRIPS`), so a color slider does not stutter.

**The first picture is two tiny bitmaps made in code** (`paintStandIn`), split at the horizon. A large CSS gradient would make the browser build shaders for the page on a first visit. The words are in the HTML from the server on ([ADR 0028](0028-the-words-of-a-hero-stand-in-the-html.md)). When the scene is late, words that came without a server show after one second in any case (`WORDS_WAIT`).

**A weak chip gets fewer pixels, and only if that helps** (`createTempo`). It starts two seconds after the first picture. Two slow rounds make the picture smaller. If the next round is not faster by what the lost pixels should give, the full size comes back for good. If it is faster, the full size comes back as well, because the computer may only have been busy for a moment. The picture stays small when the full size is slow again and the smaller one helps again. One quick round at the full size in between forgets the first proof, so a page that is busy now and then keeps its sharp picture. There are four tries at most: when the smaller picture has helped four times, it stays, on a strong chip too. The verdict is forgotten when the box grows by half.

## Lines that look useless and are not

| Line | Why it stays |
|---|---|
| `aimAtScreen()` at the end of a frame and after a read | With another framebuffer left bound, WebKit's Windows build loses the last draw |
| `uKeepLoops`, always 1 | With a fixed number the Windows compiler unrolls the loops: 608 ms instead of 160 |
| The `break` in the march through the clouds | The same test in the head of the loop hung the Intel driver |
| `discard` in `CREST_LINE` and the query around it | The script knows whether water stands in front of the words before it reads the 32 columns. Without them it waits about 2 ms for the read in every frame |
| The loop over all rings after a recall (`isRecalled`) | A still has one frame only. Without the loop the two outer rings keep the foam of the old sea |
| `(?!\d)` and `SEAM` in `tidal.tsx` | Firefox does not break at a hyphen before a digit and would cut Zusammenkommen-2030. And each part between two soft hyphens or dashes counts alone, or such a title gets letters that are too small. Both look-behinds need Safari 16.4 |
| One pixel of padding on a right-to-left page | It lets the observer hear that the page has turned ([ADR 0026](0026-a-hero-on-paper-and-on-a-page-that-turns.md)) |
| The container is a layer inside the root | Container units are 0 when the height of the container itself comes from `contain-intrinsic-height` |
| An empty clear of the hidden canvas in browsers without `KHR_parallel_shader_compile` | After a draw, Firefox tells about a fence within a frame. Without one it takes more than a second |

## Numbers that belong together

| What | Where | Goes with |
|---|---|---|
| The order of the rows in `SHEET` | `tidal-shaders.ts` | The block that every shader reads. A `vec2` and two floats are packed differently |
| The formula of the clear sky (`clearSky`) | `tidal-weather.ts` | The same formula in the sky shader. The first picture and the color of the words use the copy |
| `FIRST_LIGHT`, the second of the sea that a still shows | `tidal-voyage.ts` | The still, the picture for reduced motion and the catalog card |
| `LOUD` | `tidal-waves.ts` | It keeps exactly the 72 loudest waves. Another spectrum needs another number |

## Consequences

- `ogl` is gone, and there is nothing to install. The script without React still grew from 19 to 37 KB (gzip).
- `quality` is gone. It was a cost that a visitor cannot judge, and an old link with it still works. `sunHeight` ends at 0.34 instead of 0.4, because the sun left the picture above that. An old value is held at the new end. The four colors have new defaults. `clouds` and `boat` are new controls, `ctaHref` and `sceneLabel` new props without a control.
- One frame at 1920 x 1080 costs a UHD 630 9 to 10 ms at full clock, and about 12.5 ms under the big wave. The old scene took 28.8 and ran at 35 frames per second. The new one holds 60 there, but it is more than the 8 ms we aim for, and a heavy page around it has little room.
- The longest pause on a first visit, with an empty shader cache: 0.03 to 0.12 seconds on that chip instead of 1.33 to 1.4, and 0.03 to 0.07 seconds on an NVIDIA card instead of 1.55 to 1.92. The scene also shows sooner, after 0.2 to 0.25 seconds instead of 1.4 to 2.
- The code is large for something to paste: 149 KB in eight files.
- In Firefox the first picture takes longer, because it builds the shaders one after the other: 5 to 6 seconds instead of 2.2 to 3.3, taken in turns on a busy computer. In a quieter minute it took 2.4 to 2.9, under heavy load up to 11, and once more than 20. The first bitmaps and the words are there meanwhile, and the page can be used: four first visits stood still for 0.3 to 1.5 seconds in all, and with the old hero for 2.1 to 3.2.
- When you turn the view, the boat passes behind the headline for two to three seconds, dark on dark.
