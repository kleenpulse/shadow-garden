# 0040. Patchbay hangs real cables on a metal panel

- **Status:** Accepted
- **Date:** 2026-12-30
- **Applies to:** `components/registry/patchbay/patchbay.tsx`, `patchbay-rope.ts`, `patchbay-paint.ts`, `patchbay-shaders.ts`, `patchbay-panel.ts`

## Context

The first Patchbay drew each cable as one thin curve on a 2D canvas, over flat gray circles. It worked, but nothing on it looked like a synth. The new one has a panel of brushed metal, jacks with nuts, plugs, and cables that hang in front of the panel. They leave the jack toward the viewer, fall under their own weight, cross each other and throw shadows.

A cable that has weight has to be simulated in three dimensions. And it has to stay cheap: a patch bay sits in a dashboard, next to other things.

## Decision

**Three layers.** The words and the jacks are HTML, and each jack is a real button. Under them lies a canvas with the metal, painted once. Over them lies one WebGL2 canvas with everything that moves: cables, plugs, shadows, light and the waves on the screens. The cables hang in front of the words, so the moving layer has to be the top one. It lets every pointer event through. It talks to WebGL2 itself ([ADR 0011](0011-raw-webgl-compiled-in-the-background.md)).

**The metal is painted by the processor, once.** `willReadFrequently` keeps that canvas in normal memory. As CSS gradients and an SVG filter the same panel made the browser build 22 shaders of its own, and a first visit stood still for 0.52 s. The metal is only white and black at low strength, so the color of the plate comes from the theme and nothing is painted again when the theme changes.

**A cable is a rope of 26 nodes** that is stepped 120 times a second (`swingRope`). The plug decides the direction of the first two nodes, so the links are shorter near the ends (`SHARES`). A bend pushes back on both neighbors with exactly the force it takes from the node between them. When only the middle node was moved, the belly of every cable swelled outward and buckled. A new rope is laid on its hanging curve and settled by 50 steps before the first picture, so nobody sees it fall into place.

**The picture is a mix of the last two steps.** The rope moves 120 times a second, and screens run at 60, 100, 144 or 240. Painted as it stood after its last step, a cable did not move at all in 26 of 158 frames at 144 Hz, and in half of them at 240. So `seeRope` paints it between the last two steps, as far along as the time that is still owed (`share`). The cable is up to 8 ms late, and it is shifted so that both ends still meet their plugs.

**The plug in the hand is stepped as often as the rope.** It comes off the panel on a stiff spring (`carry`). With a whole frame as one step that spring blew up below 33 frames per second: at 30, the pace of an iPhone in its low power mode, the plug grew from 15 to 140 px.

**Two draws per frame.** One buffer, one program, eight kinds of shape. The shadows come first and are blended with `MAX`, so two shadows that cross do not get darker. Everything else follows in one draw, from the panel toward the viewer.

**A cable is painted from both plugs to its middle.** Near a plug the cable runs toward the eye, so what lies further along the cable is closer. Painted from one end to the other, the far side of the bend covered the near side at the second plug. Where the ribbon turns sharply in the picture, a ball rounds the corner (`knuckle`), and the ribbon starts with the ball's own normal so that no seam shows.

**The frame writes numbers straight into one array** (`sheet.next`). A number with a fraction that is handed to a function becomes an object, and with 1000 points per frame that made 19 KB of garbage per frame. Now it is 1.5 KB.

**All questions to the graphics process are asked before the first paint.** The context, the size of its canvas and the first stroke on the metal happen in a layout effect (`start`). After the first paint the browser is busy with its own shaders, and each of these waited for them: 0.19 s for the context, 0.18 s for a new size and 0.07 s for the stroke on an NVIDIA card. The canvas gets its size before it is asked for a context for the same reason.

**One heavy step per frame.** The ropes are laid in one frame, the metal is painted in the next (`isBare`), and the first picture is drawn when the program is linked.

**`cableColor` is the color of the first cable.** The others are turned around the color circle from there, at the same lightness and strength (OKLCH, `TINTS`), and `colorSpread` says how far. At 0 all cables have one color, as before.

**A finger can scroll past it.** Only the jacks hold a finger. Before, the whole panel did.

**It works without a mouse.** Enter picks a cable up, the arrow keys walk over the jacks and the plug follows, Enter plugs it in, Delete pulls it out, Escape or a click on the empty panel puts it away. A held Enter counts once, because a button is clicked again by every repeat of the key. A polite live region says what happened ("NOISE patched into OUT, OSC B unplugged from OUT"), and each jack says what it is connected to.

**A new size takes the light along.** The light on the metal stands above the pointer. When the panel changes its size, the light keeps its place on it. Put back into the middle, it jumped on a paused panel.

**One jack holds one cable.** `seated` keeps a pair of `defaultPatch` only when both jacks exist and neither is taken, and the cables are made from what it kept. So the labels and the cables always tell the same story, also with your own jacks and the built-in patch.

**It notices when the page turns.** When `dir` changes, the jacks change places, but the panel keeps its size and no resize is reported. One pixel of padding on right-to-left pages (`[&:dir(rtl)]:p-px`) makes the content box smaller, so the loop measures again ([ADR 0026](0026-a-hero-on-paper-and-on-a-page-that-turns.md)). It moves nothing, because everything in the panel is placed absolutely. The arrow keys follow what the eye sees, not the order of the jacks.

**It comes to rest.** With no light on the cables (`pulseCount` or `pulseSpeed` at 0) nothing runs once every rope has moved less than 3 px per second for 24 steps (`CALM`). The mouse, a new value or a new size wakes it.

**Without WebGL2** a plain 2D painter draws the cables as lines and the plugs as discs. The panel, the jacks and the keyboard are the same.

## Numbers that belong together

| What | Where | Goes with |
|---|---|---|
| `PLUG`, 41 | `patchbay-paint.ts` | The 41 in `trail` in `patchbay.tsx`: where the cable leaves the plug |
| `GRAVITY`, `PASSES`, `GRIP` | `patchbay-rope.ts` | How stiff a cable looks. More gravity needs more passes, or the cable stretches |
| `DEPTH`, `LAMP_Z` | `patchbay-paint.ts` | The eye stands 1150 px in front of the panel and the lamp 760. A shadow is thrown from the lamp, so it moves when a cable is lifted |

## Consequences

- One frame at 1920 x 1080 costs a UHD 630 1.9 ms and the script 0.35 ms, with or without a hand on it. The old one took 0.1 ms of script and almost nothing of the chip.
- On a first visit the longest pause is 33 to 50 ms on the Intel chip (the old one: 17 to 31) and 0.18 to 0.22 s on an NVIDIA card with nothing in its cache (the old one: 0.32 to 0.35).
- Each panel holds one WebGL context, and a browser keeps about 16.
- Colors have to be hex. The old one took every CSS color.
- `droop` counts the real distance to the lowest point now, and `cableWidth` is the real thickness, so both defaults changed. An old link with `droop=46` or `cableWidth=2.5` shows short, thin cables, as it did before.
