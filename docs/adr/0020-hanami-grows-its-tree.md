# 0020. Hanami grows its tree in code

- **Status:** Accepted
- **Date:** 2026-12-25
- **Applies to:** `components/registry/hanami/hanami.tsx`, `hanami-scene.ts`, `hanami-shaders.ts`, `hanami-tree.ts`, `hanami-wood.ts`, `hanami-parts.ts`, `hanami-petals.ts`, `hanami-print.ts`

## Context

The old Hanami loaded a tree of 5.4 MB and a meadow, and drew them with three.js. That was 939 KB of script before the first petal, and the tree could not change: `bloomAmount` hid parts of it, and nobody could ask for another one. The owner asked for hero templates that do not look like a copy of something better. The new one is a moment: nine in the morning under an old cherry tree by a river, looking into the light, on one of the five days a year when it is in bloom.

Blossoms are the hard part. Thousands of thin, see-through things stand in front of each other and in front of the sun, and all of them move. This has to run on an integrated chip at 1920 x 1080.

It talks to WebGL2 itself ([ADR 0011](0011-raw-webgl-compiled-in-the-background.md)).

## Decision

**The tree is grown, not loaded.** `hanami-tree.ts` grows the skeleton and `hanami-wood.ts` puts the wood around it. They are two steps because limbs that carry their own mesh meet like pipes in a sleeve. Joints melt into each other with a smooth union, a branch gets a collar, and the trunk grows out of the lawn with eight roots. A twig thinner than 4.8 cm (`ROUND_FROM` is its radius) is a flat ribbon that turns toward the camera. `seed` 1 was tuned by hand, every other number is another tree. A new tree grows in slices of 5 ms while the old one is still on the screen. Two Hanamis on one page grow in turns, so no value that has to last from one slice to the next may belong to the module: a shared frame for the bark once bent the limbs of both trees.

**There are two suns on purpose.** `SUN` is the one you see, `SHADE` casts the shadows. They stand in the same direction, but the second one is a little higher. With one sun the shadow of the trunk would end far outside of the picture.

**Blossoms are cut out with the samples of a pixel, not blended.** Alpha to coverage with four samples needs no exact order. The clusters are still sorted from front to back and drawn before the wood, and that is for speed only: what lies behind is skipped. The sort is split over two frames, because in one it took 2 to 6 ms. Until its second half is done all clusters are drawn, so the picture is never wrong.

**The far bank is one tree, eleven times.** `plantGrove` draws the tree that stands in front into one long picture, turned and scaled by chance, and the shader of the backdrop reads it. So the far trees follow `blossomColor` for free. They follow only the first `seed`, because the picture is drawn once, at the start. No blossom below 2.7 m is drawn there, because the trunks had white dots.

**The start waits for the page.** Making a WebGL context while a fresh browser still paints the page blocks the main thread. So the scene opens after four frames in a row that came on time (`ON_TIME`, 40 ms, so that a phone with 30 frames per second counts as well), and after twelve frames at the latest. At most four programs are in the compiler at once (`MOST_LINKING`), because all of them together starved the page.

**The lawn is painted in eight strips.** Its texture took a UHD 630 114 to 125 ms in one draw call, and a graphics chip cannot stop in the middle of one. If another program uses the chip as well, the page stands still: in about forty first visits on a busy machine that happened twice, for 0.3 and 0.6 seconds. Now a strip takes 15 ms (`TURF_STRIPS`), and the next one waits until the chip has finished the last one (`untilDrawn`). The tree grows meanwhile, so the first picture does not come later.

**The first picture is made of pixels, not of CSS gradients.** `firstGlance` paints a picture of 28 x 48 pixels with the sky, the far bank, the river and the lawn, and the browser stretches it. The soft ground behind the words on a phone is a picture of 1 x 100 pixels (`softGround`). Every kind of paint in CSS costs a browser that has never seen the page one more shader. The gradient behind the words alone made an NVIDIA card stand still for 250 to 350 ms.

**The code for wind and petals is rehearsed before the first picture.** A function that runs once per frame is not compiled for seconds, and until then every sum in it leaves garbage behind. So the wind runs 1,200 times and the petals 60 steps on made-up values, spread over some frames. The values have to look like real ones (`GUSTY`, `REHEARSAL`): fractions where fractions come later, and petals that land, wither and get lost. Otherwise the browser throws the compiled code away and starts again.

**A pointer brushes, a press parts, a drag walks.** Three things on one tree must not get in each other's way:

| Gesture | What happens |
|---|---|
| A mouse moves over the crown | Twigs give way and petals come loose. The view leans a little |
| A press | The branches part, and letting go drops petals |
| A drag | You walk around the trunk. The first 6 px do nothing (`STEADY_HAND`), or every press would turn the view |
| The button | The whole tree shakes and 3,400 petals come down |

The walk has four speed limits: in the hand, after a throw, by key and for nodding. Without them a held arrow key turned the tree like a top. An arrow key together with Alt, Ctrl or Cmd belongs to the browser: Alt and Left means Back.

**A hold can end without a release.** After a context menu, or a Ctrl+click on a Mac, the page may never hear that the button came up. So a mouse that moves without its button ends the hold, and so does a lost pointer capture. Every hold also ends the stroke of the pointer, or the first small move after a drag would count the whole drag as one gust.

**A mouse shakes the tree on the press, a finger on the tap.** A swipe may begin on the button, and then it belongs to the page. While the finger is down the tree only trembles. With reduced motion the button only drops petals: nothing in a still scene would bring the branches back, so the tree must not bend in the first place, and a shake that is under way when the setting changes ends at once.

**A phone keeps its scroll** ([ADR 0013](0013-a-finger-can-scroll-past-a-hero.md)). Only a mouse leans the view and brushes the twigs. A `pointercancel` puts the view back to where the press found it.

**The petals on the lawn follow `bloomAmount`.** A bare tree stands on a clean lawn. How far the tree is open is written on every frame, also after the entrance: the bake of the shadows writes its own value into the same place, and the petals on the lawn once disappeared for good after the first change of a control.

**The sky shows the color you give.** `toSky` turns the tone curve of the shaders around. A sky that is dark enough (`isNight`) makes the whole scene a night with the light of a lamp. This is one hard line and not a soft one, because half way between the two the words could not be read.

**A weak chip on a dense screen gets fewer pixels.** The canvas never has more than 3.7 million pixels, so 2560 x 1440 is drawn exactly. If two rounds of 50 frames in a row take more than 20 ms per frame, it steps down to 2.1 million. If that does not help, the full size comes back. When the smaller picture has then run smoothly for four rounds (under 18 ms per frame), the full size is tried again, twice at most. Four smooth rounds at the full size clear that count. So a strong computer that is busy now and then gets its sharp picture back, and a chip that is really weak ends with fewer pixels. One hole is left: when three busy moments follow each other within a few seconds, so that the second and the third fall into the two tries, a strong computer keeps fewer pixels too, until it is mounted again. A box with fewer than 2.1 million pixels is never touched. The entrance does not count.

**No WebGL, still a tree.** `hanami-print.ts` draws the same tree once on a 2D canvas, with the chosen colors. Wood that is nearer than one meter in front of the camera is left out, or one limb would paint the whole picture brown. The print does not move and cannot be turned, so it is no control, and a screen reader skips it: the words say everything.

## Numbers that belong together

| What | Where | Goes with |
|---|---|---|
| All clocks that wrap: 20 pi, 5000 / 3 s and 252 breaths | `hanami-scene.ts` | Each holds whole cycles, so nothing jumps after half an hour |
| The horizon of the first picture (`HORIZON`) | `hanami-print.ts` | `horizonFor` in `hanami-parts.ts`, which corrects it after the first measurement |
| 1.6, the strength of the tone curve | `toSky` in `hanami.tsx`, `shown` in `hanami-print.ts` | `tone` in `hanami-shaders.ts` |
| 6.4 s for the picture on the catalog card | `scripts/posters/takes.ts` | Full bloom after about 3 s, the next gust at 7.5 s |

## Consequences

- Every prop kept its name, its default and its range, so an old link shows the new scene with the values it carries. `blossomColor`, `skyColor` and `seed` are new controls. `ctaHref` and `sceneLabel` are new props without a control.
- `three` and `@react-three/fiber` are gone, there is no package to install and no model to load. The script a visitor loads for it (without React) went from 939 KB to 110 KB, or from 252 KB to 42 KB with gzip. The two models in `public/models/` stay, because `sakura-tree` uses them.
- It is a lot of source for one hero: eight files with about 4,500 lines.
- It wakes on its catalog card now. The old one only showed a picture there ([ADR 0008](0008-catalog-cards-wake-on-hover.md)).
- One frame at 1920 x 1080 costs a UHD 630 about 10 to 12.3 ms of the 16.7 it has. The old scene needed 13.6 to 14.5. There is still little room for a page that draws a lot next to it. On a screen of 2560 x 1440 the first seconds run at about 41 frames per second, until the canvas steps down. The full size is tried two more times in the first half minute, for two to three seconds each. After that it stays with fewer pixels and 60 frames per second.
- On a first visit the longest pause of the page was 0.03 to 0.07 seconds on that chip, before 0.2 to 0.25. On an NVIDIA card it was 0.12 to 0.13, before 0.72 to 0.87.
- Seen from behind, a dark limb touches the last letter of the title.
- A title in Japanese, Chinese, Korean, Thai, Lao, Khmer or Burmese may break between any two letters and gets its size from the width of the letters. Every other title gets it from its longest word.
- In a storm the upper half of `fallingPetals` changes nothing, because no more than 1,500 petals fall by themselves at the same time (`MOST_STEADY`). A shake adds up to 3,600.
