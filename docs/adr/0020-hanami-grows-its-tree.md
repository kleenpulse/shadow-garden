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

**Young leaves grow between the blossoms (2027-01-01).** The owner looked at the tree and called it unhealthy, and it was. The thick limbs were bare and dark from the fork to the first twigs, all blossoms sat at the far ends, nothing was green, and for its first two seconds the tree was a black skeleton. An old cherry blooms from short spurs along its old wood, and a mountain cherry opens its leaves together with its flowers. So the tree got three things:

- **Spurs.** Every thick limb carries short spurs and a few side shoots where it used to be bare (`spurOn`, 601 more stems). They grow after all other wood and have dice of their own (`chance`), so the limbs of `seed` 1, which were tuned by hand, stand where they stood.
- **Sprigs.** A sprig is a thin stem with five to eight leaves. Its four drawings lie in the same atlas as the blossoms (kinds 12 to 15, `FIRST_LEAF`), so leaves and blossoms are sorted together and need no draw call more. A sprig hangs on its foot, points outward and up, and flutters a little in the wind. Like a blossom it has a rank. `leafAmount` dresses the spurs first and then one bough after the other, so a low value looks like a tree that begins to sprout. Spread evenly, the same number of leaves looked like green confetti.
- **Buds.** In the first picture the blossoms are closed buds in deep pink at 0.4 of their size, and the sprigs are small. The tree opens from there and never stands bare.

The color of a leaf comes from `leafColor` alone. The youngest leaves lean toward a red brown, as on a mountain cherry, and the sun shines through them. No petal ever comes off a sprig: `perchOn` only gets the blossoms. The bark is a little lighter than before, because black limbs against the light looked dead.

**There are two suns on purpose.** `SUN` is the one you see, `SHADE` casts the shadows. They stand in the same direction, but the second one is a little higher. With one sun the shadow of the trunk would end far outside of the picture.

**Blossoms are cut out with the samples of a pixel, not blended.** Alpha to coverage with four samples needs no exact order. The clusters are still sorted from front to back and drawn before the wood, and that is for speed only: what lies behind is skipped. The sort is split over two frames, because in one it took 2 to 6 ms. Until its second half is done all clusters are drawn, so the picture is never wrong.

**A card is cut to its bouquet.** The chip pays for the air around a drawing as well. So each of the 16 drawings in the atlas has six sides of its own (`REACH_OF_CARD`: how far it reaches in six directions, in hundredths of the card), with a rim of 0.35 pixels for the soft edge. Before, one hexagon fitted all of them, and a card was half as large again. The second texture is read only for pixels that stay. Both together pay for most of what the leaves cost: in ten rounds, old and new in turns, a frame at 1920 x 1080 took a UHD 630 12.75 ms with leaves and 12.34 ms without them on average (single rounds from 11.2 to 13.6 ms, because the chip changes its clock). Both run at 60 frames per second. Two cheaper ideas did not work. One large triangle per card has no inner edge but costs 40 % more. And a backdrop that is painted last, behind everything, saves nothing, because the first pass that touches the screen pays for the touch (about 1.3 ms on a UHD 630).

**The far bank is one tree, eleven times.** `plantGrove` draws the tree that stands in front into one long picture, turned and scaled by chance, and the shader of the backdrop reads it. So the far trees follow `blossomColor` for free. They follow only the first `seed`, because the picture is drawn once, at the start. No blossom below 2.7 m is drawn there, because the trunks had white dots. The far trees have no leaves (`FAR_BANK`): a leaf there is smaller than a pixel and would only make the pink gray.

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

**The petals on the lawn follow `bloomAmount`.** A tree without blossoms stands on a clean lawn. How far the tree is open is written on every frame, also after the entrance: the bake of the shadows writes its own value into the same place, and the petals on the lawn once disappeared for good after the first change of a control.

**The sky shows the color you give.** `toSky` turns the tone curve of the shaders around. A sky that is dark enough (`isNight`) makes the whole scene a night with the light of a lamp. This is one hard line and not a soft one, because half way between the two the words could not be read.

**A weak chip on a dense screen gets fewer pixels.** The canvas never has more than 3.7 million pixels, so 2560 x 1440 is drawn exactly. If two rounds of 50 frames in a row take more than 20 ms per frame, it steps down to 2.1 million. If that does not help, the full size comes back. When the smaller picture has then run smoothly for four rounds (under 18 ms per frame), the full size is tried again, twice at most. Four smooth rounds at the full size clear that count. So a strong computer that is busy now and then gets its sharp picture back, and a chip that is really weak ends with fewer pixels. One hole is left: when three busy moments follow each other within a few seconds, so that the second and the third fall into the two tries, a strong computer keeps fewer pixels too, until it is mounted again. A box with fewer than 2.1 million pixels is never touched. The entrance does not count.

**No WebGL, still a tree.** `hanami-print.ts` draws the same tree once on a 2D canvas, with the chosen colors. Wood that is nearer than one meter in front of the camera is left out, or one limb would paint the whole picture brown. The print does not move and cannot be turned, so it is no control, and a screen reader skips it: the words say everything.

## Numbers that belong together

| What | Where | Goes with |
|---|---|---|
| All clocks that wrap: 20 pi, 5000 / 3 s and 252 breaths | `hanami-scene.ts` | Each holds whole cycles, so nothing jumps after half an hour |
| The horizon of the first picture (`HORIZON`) | `hanami-print.ts` | `horizonFor` in `hanami-parts.ts`, which corrects it after the first measurement |
| The six sides of each card (`REACH_OF_CARD`) | `hanami-shaders.ts` | `bindBouquets` in `hanami-parts.ts`. Change a bouquet and measure again, or the card cuts petals off: take the farthest point of its parts in the directions 45, 105, 165, 225, 285 and 345 degrees |
| 1.6, the strength of the tone curve | `toSky` in `hanami.tsx`, `shown` in `hanami-print.ts` | `tone` in `hanami-shaders.ts` |
| 6.4 s for the picture on the catalog card | `scripts/posters/takes.ts` | Full bloom after about 3 s, the next gust at 7.5 s |

## Consequences

- Every prop kept its name, its default and its range, so an old link shows the new scene with the values it carries. `blossomColor`, `skyColor` and `seed` are new controls. `ctaHref` and `sceneLabel` are new props without a control.
- `leafAmount` and `leafColor` came on 2027-01-01. An old link shows the tree with its leaves at 0.6. `leafAmount` 0 takes them away. `bloomAmount` 0 used to be a tree in winter and is one in summer now, so winter needs both at 0.
- `three` and `@react-three/fiber` are gone, there is no package to install and no model to load. The script a visitor loads for it (without React) went from 939 KB to 110 KB, or from 252 KB to 42 KB with gzip. The leaves added 5 KB, or 2 KB with gzip. The two models in `public/models/` stayed for `sakura-tree`, which does not need them any more either ([ADR 0062](0062-sakura-tree-is-painted-on-a-folding-screen-of-gold.md)).
- It is a lot of source for one hero: eight files with about 4,800 lines.
- It wakes on its catalog card now. The old one only showed a picture there ([ADR 0008](0008-catalog-cards-wake-on-hover.md)).
- One frame at 1920 x 1080 costs a UHD 630 about 11 to 13.5 ms of the 16.7 it has. The old scene needed 13.6 to 14.5. There is still little room for a page that draws a lot next to it. On a screen of 2560 x 1440 the first seconds run at about 41 frames per second, until the canvas steps down. The full size is tried two more times in the first half minute, for two to three seconds each. After that it stays with fewer pixels and 60 frames per second.
- On a first visit the longest pause of the page was 0.03 to 0.07 seconds on that chip, before 0.2 to 0.25. On an NVIDIA card it was 0.12 to 0.13, before 0.72 to 0.87.
- Seen from behind, a dark limb touches the last letter of the title.
- A title in Japanese, Chinese, Korean, Thai, Lao, Khmer or Burmese may break between any two letters and gets its size from the width of the letters. Every other title gets it from its longest word.
- In a storm the upper half of `fallingPetals` changes nothing, because no more than 1,500 petals fall by themselves at the same time (`MOST_STEADY`). A shake adds up to 3,600.
