# 0019. Depth Stage bakes its light and moves only finished pictures

- **Status:** Accepted
- **Date:** 2026-12-25
- **Applies to:** `components/registry/depth-stage/depth-stage.tsx`, `depth-stage-scene.tsx`, `depth-stage-drawings.ts`

## Context

The old Depth Stage tilted a few flat layers with a violet wash behind them. The layers were far apart in depth and nothing else said so, because a layer that casts no shadow has no place. The owner asked for hero templates that do not look like a copy of something better. The new one is a paper theater in a box: cut sheets stand one behind the other, and one lamp throws their shadows.

It is the one hero that has to stay plain DOM. What it is for is depth for your own content: `DepthStage` takes any children and turns each one into a sheet. So there is no canvas for the scene, and the browser has to draw some thirty layers with shadows, blur and paper grain without a pause.

## Decision

**Two parts.** `depth-stage.tsx` is the engine and knows nothing about paper. `depth-stage-scene.tsx` is the theater, built only from what the engine offers to everybody (`data-depth`, `data-shadow`, `data-enter` and so on). Somebody who only wants the engine deletes the other two files. The theater is the first file of the entry, because it is what the preview shows. `prompts/depth-stage.md` tells an agent about both.

**Light is painted once, into pictures.** Every glow and every soft shade is a small canvas picture (`paintGlow`, `paintShade`) that is laid on the paper. The pictures of one page share a cache. Chrome builds a program for every kind of gradient it meets on a first visit, and each cost 175 to 284 ms on an NVIDIA card and up to 70 ms on an Intel chip. Do not put a CSS or SVG gradient back.

**Shadows are baked from the same outlines as the paper and only moved.** A live `blur()` on moving copies dropped an Intel chip to 20 to 45 frames per second. It is still there as the fallback for children that bring no `shade`.

**A shadow is a small picture that a transform makes large.** The element has the size of its picture in pixels, and `scale(calc(tan(atan2(var(--paper-u), 1px)) * n))` stretches it, because `tan(atan2())` turns a length into a plain number. Chrome keeps such a picture small in memory only when it is stretched by the same factor in both directions, so the sizes of the pictures are multiples of four. That keeps them even at a density of 1.25, 1.5 and 1.75 as well. Before this, every shadow cost a layer of full size.

**The paper reaches as far as the tilt needs.** The frame and the branch are cut with `--stage-lean`, which knows two steps, 7 and 14 degrees. So the default stays light, and a drag of `tiltMax` cuts them again only once. The component holds every higher value at 14.

**Sheets are mounted one per frame, from the front to the back**, behind the closed curtain, when the stage is made in the browser and the entrance is on. All of them at once made one pause of 117 ms up to more than a second. The engine keeps the keys of the sheets that still wait (`waiting`) and not their number, so a child that comes or goes in the meantime never throws a mounted sheet away. With the entrance off, with reduced motion, when it starts paused, and in the HTML of a server all sheets are there at once. A sheet that waits has an opacity of 0.004 and not 0, so the browser paints it ahead of time. Its shadow and its focus blur come three sheets later (`SETTLES_AFTER`), because the browser's queue of paint work is about that deep.

**A page from a server wakes up in steps.** It shows the paper at once, without shadows and glows. Then six pictures are painted per frame (`PICTURES_PER_FRAME`), from the front to the back, and the curtain waits one frame for each sheet. All pictures in one commit stopped the page for 184 to 244 ms. Now the longest task is 54 to 74 ms.

**A pause that comes early shows the finished scene.** The same goes for reduced motion. As long as no sheet has started to move, the stage opens in the same commit. A pause while a sheet moves holds that moment, and Play goes on from there. A pause between two sheets, while none of them moves, opens the rest at once. Do not ask an element for its motions (`getAnimations`) while the stage mounts: that forces a layout and cost about 20 ms on a UHD 630. So the rig is told at its birth whether it is paused.

**Rest costs nothing.** The sway, everything that hangs on a string and the whole entrance run in the compositor, as CSS keyframes and as `linear()` curves sampled from springs. No callback runs at rest. `data-stage-away` pauses them while the hero is out of view.

**A spring is worked out exactly** (`swingAt`) and not step by step, so it feels the same at 60 and at 144 frames per second, and the sampled curves are the same springs.

**The shadow follows the lamp and the head.** `shadowAcross` and `shadowDown` are the only two places that say how. With reduced motion nothing moves them, neither the pointer nor the keyboard focus, and both go home in the commit that turns it on. The part that falls down never goes away, because without it the scene went flat as soon as the hand was on the ticket.

**The ink of the shadows is a dark violet blue** (`SHADOW_INK`), not black. Black over cream paper turns olive. The pictures are painted once for both hours, and `--veil` and `--stage-dark` make them weaker by day and stronger in the evening.

**Morning and evening are the two themes.** `hour` is `auto` by default and follows the `dark:` variant of Tailwind, which is the class `dark` on this site. The stage sets its own `color-scheme` from it, and `light-dark()` reads that one, so the `color-scheme` of the page plays no part. Nothing is painted again when the theme changes.

**Nothing on the paper is a thin bright line.** The light on the cut edges stops at 40 %, and strings and stamens are thin filled shapes. A brighter or a stroked line looked dotted on the steep parts of the curves.

**The ticket mixes its own colors** with CSS relative colors, so any color format works, also on the server. The switch from light to dark print is hard (`LIGHT_PRINT`), because with a soft one a middle orange got gray letters.

**The content comes before its shadow in the DOM.** The copy lies behind it through a negative `z-index` inside the hinge, which is a stacking context because of `will-change`. So an `id` and a label inside a sheet belong to the real content. Form fields need more care. Without a form of its own inside the sheet, a group of radio buttons shares its name with the copy, and the copy takes the check mark away. A form around the whole stage sends the fields of a copied sheet twice. That is why a sheet with form fields needs a `shade` of its own: then there is no copy. The wrapper of the content is a stacking context too (`isolate`), so a child's own `-z-10` ground stays in front of the shadow.

**A wrapper that paints nothing costs no layer.** The whole stage is `invisible`, and an element without a box (the classes `visible contents`) makes the content visible again. A rule for child elements is not enough, because text that comes straight from a fragment or a component stayed hidden. `visible` on the wrappers themselves made 69 layers instead of 51.

**In a parent without a height the stage is 320 px high**, through `contain-intrinsic-height`. `min-h-80` stuck out of a parent that is lower than that, and it won against a customer's `h-64`.

**`pointer-events-none` on a link wins.** Links, buttons and fields in a sheet can be pressed through a class whose selector has no weight (`CAN_BE_PRESSED`, with `:where`). It is not a rule in `@layer base`. React puts the style of a component first into the head, so `base` would become the first layer of the page, and what a page overrides in its own base layer would lose against its theme.

**A long subtitle gets more room.** Above four lines the strip under the scene grows (`--more-row-lines`, and `--more-lines` on a phone), and the scene gets a little smaller. The lines are counted from the letters, and a Japanese, Chinese or Korean letter counts as two.

**A phone keeps its scroll** ([ADR 0013](0013-a-finger-can-scroll-past-a-hero.md)). A finger has to go 10 px sideways and more sideways than up or down (`FINGER_INTENT`) before the lamp follows it. Lamp and head go back on their own when it lets go.

## Consequences

- `motion` is gone. Packages to install are `clsx` and `tailwind-merge`. The script a visitor loads (without React) is 42 KB for the engine alone and 80 KB with the theater, or 15 KB and 29 KB with gzip. The old one was 129 KB, or 42 KB with gzip.
- Every prop kept its name. `accentColor` has a new default and a new meaning: it is the one strong color (curtain, morning sun, blossoms, ticket), before it was a wash over everything. `shadow` and `hour` are new. In the engine alone `accentColor` only sets `--stage-accent`, which the sheets of a customer can use.
- It is pausable now.
- On a first visit the longest pause of the page was 0.07 to 0.1 seconds on a UHD 630, before 0.38 to 0.42. On an NVIDIA card it was 0.13 to 0.18, before 1.2 to 1.5. It falls behind the closed curtain. These numbers are for a stage that is made in the browser. A page from a server has a gap of 0.2 to 0.22 and 0.12 to 0.17 seconds between two frames when it wakes up, although its longest task takes only 54 to 74 ms.
- One frame at 1920 x 1080 costs that UHD 630 about 2.2 to 2.5 ms, before 0.7 to 0.8. That is the price of thirty layers of paper instead of a few.
- Layers are what it costs: 45 to 49 MB at 1440 x 900, 158 MB at the same size on a screen with two pixels per point, and about 105 MB on a phone with three.
- In a stage of about 576 to 1000 pixels a long subtitle can still climb over the lower edge of the scene, because the ticket next to it takes a part of the row.
- A drag of the `depth` control paints the shadows again and takes 19 to 34 ms per step. `shadow` and `tiltMax` run at 60 frames per second.
- Chrome keeps the letters of the headline at the fraction of a pixel where it first drew them. So two visits can differ by a few levels on the edges of the letters. Two pictures of this hero are only equal to the pixel with `entrance` and `float` off.
- It needs browsers from about the middle of 2024, for `light-dark()` and relative colors.
- While the pointer moves, a frame leaves about 5 KB of garbage. At rest there is none.
- With `depth` at 120 and `shadow` at 1.5 the side near the lamp gets very dark.
