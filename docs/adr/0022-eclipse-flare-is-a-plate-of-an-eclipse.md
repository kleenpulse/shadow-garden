# 0022. Eclipse Flare is a plate of an eclipse

- **Status:** Accepted
- **Date:** 2026-12-26
- **Applies to:** `components/registry/eclipse-flare/eclipse-flare.tsx`, `eclipse-flare-moon.ts`, `eclipse-flare-plate.ts`, `eclipse-flare-shaders.ts`

## Context

The old Eclipse Flare was a golden ring with rays that marched through clouds, behind a pane of glass with the text. It could have been any glowing circle. The owner asked for hero templates that do not look like a copy of something better. The new one is a real thing: a plate as eclipse photographers make it, seven exposures laid over each other, with the corona of the sun, the seas of the moon, the flames on the rim and a horizon in twilight.

It talks to WebGL2 itself ([ADR 0011](0011-raw-webgl-compiled-in-the-background.md)).

## Decision

**The corona is baked once and then only read.** `eclipse-flare-plate.ts` computes a model of the magnetic field in 40 slices, by angle and by the logarithm of the distance, two slices per frame (`PILE`). After that a frame is a few texture reads. A last step evens out the brightness from the rim outward, as photographers do, or the inner corona burns out and the threads vanish. The flames on the rim are a second sheet (`FLAME_SHEET`).

**The entrance hides the baking.** It starts with the diamond ring, in blue daylight, where no corona can be seen yet. Night falls when the slices are ready.

**Light comes through valleys, not through a painted glow.** The rim of the moon has a relief. It is invented, not measured, and its deepest valley stands where the ring breaks out. JavaScript and the shader share one table of it, so the ring starts where the first light of its side breaks through, and a drag gives one bead, then a chain of beads, then a crescent. The valleys are about twice their real depth, or nobody would see the beads on a card.

**One number drives everything that follows the light.** The exposure lags behind the light, and that lag makes the burst. The daylight, the stars, the notes, the face of the moon and the exposure in the table all follow it. The eye of this camera ignores light above 3 (`EYE_LIMIT`), or the corona would come back far too late after a wide drag.

**The spring sits in the hand, not in the moon.** Letting go runs back the same way as the pull: crescent, chain of beads, one bead, night.

**A mouse press answers at once, a finger on release**, because a press of a finger may be the start of a scroll. A finger or a pen moves the moon after 10 px, and only when it goes more sideways than up or down (`FINGER_INTENT`). Only a mouse tilts the view or drags the moon up and down ([ADR 0013](0013-a-finger-can-scroll-past-a-hero.md)). An arrow key together with Alt, Ctrl or Cmd belongs to the browser, and a mouse that moves with no button down lets go of the moon.

**The bead of light on the button ends when the button does** (`ctaKind`). It shines while a mouse or the focus is on the button. An element that is taken away sends no `pointerleave` and no `blur`, so the bead would stay for good.

**The words stand in the HTML in full ink.** On a page that comes from a server they are there from the first paint, and nothing moves them (`cameFromServer`). A visitor without a script or on a slow line can read them at once. Only a hero that is mounted in the browser lets its words come in. They wait for the first drawn frame, 1.5 seconds at most.

**They come in by the color of their ink, not by opacity.** Every block with an opacity transition gets a layer of its own. Chrome on an NVIDIA card then builds one more pipeline on a first visit and stands still for about 95 ms, in the middle of the entrance. The fade is one Web Animations call for each block, 110 ms apart, with an empty last keyframe. So a new background color during the entrance is followed at once, and nothing stays on the words afterwards. A CSS transition or CSS keyframes on the ink look the same and are shorter to write. They made the longest pause of a first visit 133 and 117 ms (median), against 50 ms this way.

**A light background gives a negative.** Added light cannot be seen on paper. So the corona becomes dark threads on paper, with ink made from `coreColor`, and the hills are bare paper, as they are on a real negative. The picture turns at a luminance of 0.21 (`print`), because both have the same contrast there. Between 0.05 and 0.5 (`between`) the words are pure black or pure white. In 13 background colors the small text had a median contrast of at least 4.8 to 1 at rest, 4.1 in the ring of the button and 3.7 in the widest drag. With the default colors it is 11, 7.6 and 6.6.

**The notes are placed by code.** Each note and its line are set together in pixels (`hangNotes`), 20 px inside the box with the sun at its default size, and at least 12 px with the largest one. A note without a place is hidden, and two notes go away when there is no corona to point at. The room and the places come from the layout (`offsetWidth`), not from the size on the screen, or a parent that scales the hero in would leave the notes beside the sun.

**The text keeps its room.** One formula gives the size of the sun from the room above the text (`roomAbove`), for the stylesheet and for the scene. A title in a script with marks above and below its line, such as Vietnamese, Thai, Hindi or Arabic, gets lines of 1.24 instead of 1.06 (`TALL_SCRIPT`). At 1.18 two lines of Hindi still touch. The room is measured on the root and never on the layer with the text: the catalog card hides that layer, its size is 0 there, and a room divided by 0 turned the whole sky white.

**A weak chip gets fewer pixels** (`createTempo`). The canvas never has more than 3.7 million pixels. When two rounds of 50 frames in a row take longer than 20 ms per frame, it draws as many pixels as would take 13 ms, never more than 2.4 million, and never fewer than 45 for every 100 CSS pixels. One round later it looks again. If that did not help, something else sets the pace, for example a phone in low power mode, and the full size comes back. When the smaller picture has then run smoothly for four rounds (under 18 ms per frame), the full size is tried again, twice at most. Four smooth rounds at the full size clear that count. So a strong computer that is busy now and then gets its sharp picture back, and a chip that is really weak ends with fewer pixels. One hole is left: when three busy moments follow each other within a few seconds, so that the second and the third fall into the two tries, a strong computer keeps fewer pixels too, until its box grows. The first three seconds do not count. The verdict belongs to the box it was made in: when the box grows to more than one and a half times that area, the watch starts again.

**The clocks wrap after 2,640 seconds** (`LONG_NIGHT`), a multiple of every period in the scene, so nothing jumps.

**With reduced motion nothing moves by itself**, and the moon does not lean after the pointer. The hand still works, because the visitor asked for it: the button plays its ring, a mouse over the button lets one bead of light out, and a drag moves the moon. Afterwards the picture is the same as before.

**No WebGL, still an eclipse.** `engrave` draws the same scene as an engraving on a 2D canvas, and the button plays a small diamond ring on it. A shader that does not link ends the scene in the same way as a lost context, so the engraving never lies under a half finished picture.

**Paper gets the words, black on white** ([ADR 0026](0026-a-hero-on-paper-and-on-a-page-that-turns.md)). The moon stays as a dark disc.

## Numbers that belong together

| What | Where | Goes with |
|---|---|---|
| -0.57 rad (`MOON_TURN`) and 2.5 degrees in the facts | `eclipse-flare-plate.ts`, `FACTS` in `eclipse-flare.tsx` | Both are computed for Palma de Mallorca on August 12, 2026, at 18:31 UT |
| 1 / 109 for the dot of the Earth (`EARTHS_ACROSS`) | `eclipse-flare-plate.ts` | The diameter of the sun on the plate |
| 0.21 (`print`), 0.05 and 0.5 (`between`) | `eclipse-flare.tsx` | The contrast of the words on the night and on the print. At #7e7e7e the notes have 4.5 to 1 on the night and the small text 4.6 on the print |
| 1.7 s for the picture on the catalog card | `scripts/posters/takes.ts` | `RING_KEYS`: the last bright bead stands on the rim while the corona is already there |

## Consequences

- `ogl` is gone and there is no package to install besides `clsx` and `tailwind-merge`. The script without React grew from 18 to 28 KB (gzip).
- `quality` is gone, because nothing is marched any more. An old link that carries it still works, and the value is ignored. All other props kept their name and their range. `coreColor`, `rimColor`, `backgroundColor` and `discSize` have new defaults. `captions` is a new control. `ctaHref`, `facts` and `labels` are new props without one.
- One frame at 1920 x 1080 costs a UHD 630 about 8 ms at rest and 12 in a drag. The old scene needed 44.
- On a first visit the longest pause was 0.03 to 0.07 seconds, on that chip and on an NVIDIA card, with the computer at full load. The old scene stood still for 0.7 to 1 second and for 1.8 to 2.
- At rest it is quiet. The first ring by itself comes after about 35 seconds.
- Twilight and the outer corona in one frame are a montage: at that height the sun stands higher above the hills than here. The subtitle says that the plate is seven exposures.
- On a chip that is really weak the size of the canvas changes up to five times in the first half minute, down, up, down, up, down, and then stays.
- With a browser font of 32 px the sun gets small, and in a low box the table of facts goes away. In two boxes that was not enough: at 768 x 600 a title of 75 letters reaches 22 px onto the small moon, and at 600 x 400 the default title is cut off by 70 px at the top.
- On Windows the default serif font shows the second accent of a Vietnamese letter beside it. `font-serif` belongs to the customer, so the piece does not change it. A font class cures it, for example Cambria or Times New Roman.
- When a parent scales the hero in, the canvas keeps the size of its first measurement and stays a little soft until the box changes again. The loop hook measures that way for every piece.
- It is a lot of source for one hero: four files with about 2,070 lines.
