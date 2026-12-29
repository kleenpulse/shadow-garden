# 0025. Penumbra spells its word with real shadows

- **Status:** Accepted
- **Date:** 2026-12-26
- **Applies to:** `components/registry/penumbra/penumbra.tsx`, `penumbra-scene.ts`, `penumbra-shaders.ts`, `penumbra-cloud.ts`, `penumbra-word.ts`, `penumbra-motion.ts`, `penumbra-print.ts`

## Context

The old Penumbra had the best idea of the old heroes: a cloud of shards that throws noise on a wall, and a word from one angle. It did not look like much. The shards were dark chips in a violet cone of light, and the wall was a flat color. The owner asked for hero templates that do not look like a copy of something better.

The new one keeps the idea and gives it a room: one bare bulb, offcuts of brass and black steel on wires, and a wall of raw concrete. It talks to WebGL2 itself ([ADR 0011](0011-raw-webgl-compiled-in-the-background.md)).

## Decision

**A piece is cut from the word and hung on a ray of the lamp.** `penumbra-word.ts` draws the word once with a font of the system, finds its connected shapes and cuts each one, so no piece can join two letters. `hangShards` moves a piece only along its own ray from the lamp. So the shadow holds whatever `scatter` says, and the cloud does not give the word away. The word is cut twice: large pieces cover all of it, small ones cover it again, and the cracks of one layer are closed by the other. No web font is used, because the scene would have to wait for it.

**The shadows are shapes, not a shadow map.** Every piece is drawn once more as its outline on the wall, with an edge as soft as its distance and the size of the lamp say. The two layers of the word add up in two channels of one mask, because two soft edges that share a cut have to sum to a full shadow. Multiplying cannot do that. The mask has half the size of the picture and is written at half strength, so overlaps up to 2 fit in it.

**The brass gives its light back.** The same shader runs a second time with the lamp mirrored at the sheet (`uMirror`), and the result lies as soft golden patches in the third channel. They keep off the word and off the text. The black steel gives none.

**A few degrees are already noise.** Each piece turns on its own wire by a whole number of turns per turn of the cloud (`GEARS`). One full turn is true again, and everything between is not. Near the true angle a stiff latch (`LATCH`) pulls the word together in about a tenth of a second. A held cloud sticks to the true angle within 0.1 rad.

**The lamp swings like a lamp.** Its cord is 0.95 long and has a period of 1.9 s, which is what a real cord of that length does. It hangs near the edge, so it swings toward the middle first, and a second press adds speed in the direction it already has, but never more than its widest swing of 29 degrees needs.

**The concrete is baked once per size**, in three passes: dents, pour, set. Drawing it in every frame is too dear, and one big program compiles too long. The board seams, the pits and the crack stay away from the text: the real box of the words goes to the shader (`uCopy`), and the wall is baked again when that box or a text changes.

**The light behind the words is held** (`hold`). The lamp swings, flares and takes any color, and the text has to be readable in every moment. So the light on the wall near the words is limited softly to what the ink can stand. `inkFor` finds that limit and picks light or dark ink. Everywhere else the lamp keeps its strength. The first picture uses the same limit, so the words are readable before the scene shows: at least 5.0 to 1 on all 15 wall colors that were tried.

**The words take the room that is there.** In a box wider than about 2.2 to 1 their column grows from 33 to at most 48 percent of the width, because the scene leaves that room empty. When the text is too tall, the space under the button gives way first, then the gap above the headline, and then the text drops whole lines at its end, so the button stays inside the box.

**The first picture is a small bitmap made in code** (`firstGlance`), in the colors of the finished wall, with the glow where the lamp will hang. A CSS gradient or a blur would make the browser build shaders for the page, and the words stand in the page from the server on and never fade in. A fade cost a pause of 200 ms and more on an NVIDIA card.

**The heavy steps are spread out.** The word is cut in slices of 8 ms while the page settles, and the scene opens after four calm frames, or after twelve at the latest. Firefox has no `KHR_parallel_shader_compile`, so there one fence behind the last `linkProgram` says when the programs are built, and nothing is drawn before. Four first visits of each, taken in turns on a computer at its limit: the page stood still for 0.3 to 0.8 seconds in all before the first picture, and with the old hero for 0.6 to 0.8. One visit of each was far longer, 4.1 and 3.1 seconds. The price is that the picture comes after 2.6 to 3.3 seconds there instead of 0.7 to 0.9, and after 7.5 and 3.1 in those two long visits.

**A weak chip gets fewer pixels, and only if that helps** (`createPace`). It judges rounds of one second and starts two seconds after the first picture. When a fence says that the chip itself is behind, two slow rounds are enough. If not, it takes four, and the smaller picture is a trial: when frames do not get a tenth shorter, the full size comes back for good. It keeps the smaller picture for good only when that helped twice and the full size in between was slow again, and it stops trying after four trials. That tells a chip that is too weak from a phone that saves power and from a page that was busy for a moment. No chip draws more than 3.7 million pixels, so 2560 x 1440 is drawn exactly. A box that grows past one and a half times that size is judged again.

**A finger scrolls past it.** Up and down belongs to the page, a sideways pull turns the cloud ([ADR 0013](0013-a-finger-can-scroll-past-a-hero.md)). When the browser takes the finger away, the cloud goes back to where the press found it (`undo`). A swipe that started on the button starts nothing.

**A page can turn while it is open.** A language switch sets `dir` on the page, but no box changes its size, so nothing measured the scene again: paused or with reduced motion the words stood on one side and the shadow on the same one. The stage has one pixel of padding on a right-to-left page (`[&:dir(rtl)]:p-px`). That changes its content box, the loop's observer hears it, and the direction is read again. Everything in the stage is placed absolutely, so nothing else moves.

**No WebGL, still the word.** `createPrint` draws the same cloud, the same word and the same light on a 2D canvas. It stands still, and the button moves the lamp aside and back.

**Container units need a real box.** `cqh` and size queries read a height of 0 when the height of the container itself comes from `contain-intrinsic-height` or `min-height` (measured in Chrome 159: 0 in a box that is 576 px high). So the root only has the size containment, and the container is a filled layer inside of it.

## Numbers that belong together

| What | Where | Goes with |
|---|---|---|
| The order of the values in `SLOT` | `penumbra-scene.ts` | The block `Room` in `penumbra-shaders.ts` |
| The seed 21 and the order of the dice in `hangShards` | `penumbra-cloud.ts` | The look of the whole cloud. One more roll in the middle changes every piece |
| `wallLight` | `penumbra-print.ts` | The light in the wall shader. The first picture, the ink and the drawing without WebGL all use it |
| `lampOnScreen` and the three CSS variables `--lamp-x`, `--lamp-y`, `--unit` on the stage | `penumbra-cloud.ts`, `penumbra.tsx` | The place of the glow before the script has measured anything |
| 4.2 s for the picture on the catalog card | `scripts/posters/takes.ts` | The entrance: the word stands at 1.7 s, and the flare is over at 4 s |

## Consequences

- `three` is gone, and there is nothing to install. The script without React went from 136 to 26 KB (gzip).
- All props kept their names and ranges. `shardCount` starts at 400 now, because larger pieces read as cut metal. The four colors have new defaults. `rimColor` was the edge light of the shards and is now a faint second light, `shardColor` is the brass, its light on the wall and the button. `ctaHref` and `sceneLabel` are new props without a control.
- One frame at 1920 x 1080 costs a UHD 630 5.7 ms at full clock. The old scene took 5.0.
- The longest pause on a first visit, with an empty shader cache: 0.03 to 0.07 seconds on that chip instead of 0.38, and 0.05 to 0.12 seconds on an NVIDIA card instead of 0.62 to 0.65. The price is that the scene shows after 0.5 to 0.65 seconds instead of 0.2 to 0.5. The words are there before it.
- With `scatter` at 0 the cloud itself gives the word away. That is what the control does.
- A single letter shows more cracks of light than a longer word.
- A phone that saves power gets one softer picture for about 1.3 seconds before the full size comes back for good.
- `softness` changes only how soft the edges of the shadows are, not the size of the bulb in the picture.
- A word of 14 letters or more in the title may be hyphenated, where the browser has a dictionary for the language of the page.
- With a text size of 200 percent the button can still be cut in boxes of 768 x 500 and smaller.
- When the hero comes in with a scale, or moves to a screen with another density, the canvas keeps the wrong size until its box changes, and from a scale of 0 the scene does not come at all. The shared loop hook measures that way for every piece.
