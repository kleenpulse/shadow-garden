# 0026. A hero prints its words, and follows a page that turns

- **Status:** Accepted
- **Date:** 2026-12-26
- **Applies to:** `components/registry/shard-orbit/shard-orbit.tsx`, `components/registry/monolith/monolith.tsx`, `components/registry/grid-horizon/grid-horizon.tsx`, `components/registry/warp-run/warp-run.tsx`, `components/registry/kusanagi/kusanagi.tsx`, `components/registry/sky-lanterns/sky-lanterns.tsx`, `components/registry/hanami/hanami.tsx`, `components/registry/depth-stage/depth-stage-scene.tsx`, `components/registry/depth-stage/depth-stage.tsx`, and every hero template that is new or remade

## Context

Two things happen to a page while its scene is not looking.

**Somebody prints it**, or saves it as a PDF. Browsers leave out background colors and pictures unless the visitor asks for them. The canvas cannot be drawn again for the paper, so it keeps the size of the window. All eight heroes were printed on A4 to see what comes out. White words stood on white paper in Kusanagi, Sky Lanterns and Shard Orbit. Black words stood on a night sky in Warp Run and Grid Horizon as soon as backgrounds were printed too. The canvas of Kusanagi covered two thirds of the sheet and left the title below it. The paper theater of Depth Stage fell apart into its layers. And a hero further down the page that nobody had scrolled to yet printed without its words, because its entrance had never run: Warp Run an empty sheet, Grid Horizon half of its title, Depth Stage a closed curtain.

**The page changes its direction while it is open.** A language switch sets `dir` on `<html>`, and the words move to the other side at once. A scene that reads the direction when its box is measured does not hear of it, because no box has changed its size. The words of Shard Orbit, Grid Horizon and Warp Run then stood on top of the scene until the window changed its size.

## Decision

**Paper gets the words, black on white.** In print the root is white and its text black (`print:bg-white! print:text-black!`), and what belongs to the scene is left out (`print:hidden`): the canvas, its stand-in, the soft edges behind the words, the plate under the button. Then it makes no difference whether backgrounds are printed. The exclamation mark is there because the colors of these heroes are inline styles.

**Paper does not wait for the entrance.** A hero that is made in the browser hides its words until its first picture is there, and below the fold some of them rest until somebody scrolls to them. So whatever hides or moves the words until then is taken back in print: `print:opacity-100!`, `print:transform-none!`, `print:[clip-path:none]!`. Where one element holds all the words, it says so for its children (`print:*:opacity-100!`). The exclamation mark is needed again, because it wins over an inline style and over an animation that waits or runs. This also prints a title upright that leans at that moment, and the words of Warp Run in the middle of a jump.

**A transition needs nothing.** Chrome finishes it before it prints. A change of color over 0.3 or 2 seconds came out black, printed from the screen and right after a program had switched the media. The words of Shard Orbit and Hanami come in with a transition, so these two print them at every moment. `print:transition-none` stands in some heroes all the same. It only matters for a picture of the screen in print styles, as a test may take it.

**Shard Orbit prints its engraving as well.** It is made of lines, and they turn black together with the text. The glow of the lamp in its heart stays away: it is cut out by a mask, and the PDF showed the whole square.

**Depth Stage prints as it looks on the screen** (`print-color-adjust: exact`). The theater is made of colored paper, so it means nothing without the colors. That takes more ink. Hanami has dark words on a light page and needs this only for the red under its button.

**One pixel tells the scene that the page has turned.** The element that the animation loop watches has `[&:dir(rtl)]:p-px`. When the direction changes, its content box changes by one pixel on each side, the `ResizeObserver` of the loop fires, and `onResize` reads the direction again. The size it hands out stays the same, because that one comes from the border box. Nothing moves, because everything inside is placed absolutely. It looks like a leftover. It is not.

**The pixel must not sit on a size container.** Container units are a share of the content box, so one pixel on the root made every size in `cqi` and `cqh` a hair smaller, and the browser worked that out only after the observer had fired. A still Grid Horizon then stood one pixel beside itself. In Grid Horizon and Warp Run the root is the container, so the loop watches an empty layer that fills it (`gauge`). In Shard Orbit the stage already is such a layer.

**The picture and the hand ask the same question (2026-12-31).** Until then most heroes mirrored their picture with a class (`[&:dir(rtl)]:-scale-x-100`) and turned the hand by `getComputedStyle(element).direction`. The two answers differ on two kinds of pages. `:dir()` only knows the `dir` attribute, so on a page that is right to left through `direction: rtl` in its CSS the hand was mirrored and the picture was not. And in a Next app that turns `:dir(rtl)` into a list of languages the class also matches in a box that is left to right inside an Arabic page: there the picture was mirrored and the hand was not. Now the root carries one number, `--side`. A class writes it for the HTML of a server (`[--side:1] [&:dir(rtl)]:[--side:-1]`), and `onResize` writes the computed direction over it. Whatever is mirrored says `scale-x-(--side)`. So Monolith, Hanami and Silvergrass need the pixel as well.

The line height and the letter spacing of an Arabic title stay with `[&:dir(rtl)]`, because they belong to the letters and not to the side of the picture.

## Consequences

- A printed hero is plain. The words are what somebody wants on paper.
- `:dir()` needs Chrome 120 or Safari 16.4. In an older browser the scene still starts on the right side, but it does not follow a switch.
- Next turns `:dir(rtl)` into a list of languages unless `dir-selector` is kept out of that step ([ADR 0014](0014-monolith-light-from-formulas.md)). In such an app the scene follows a switch that sets `lang` and `dir` together, and misses one that sets only `dir`.
- Test it with a real print, once with background graphics and once without, and read every word. Do it again with the hero below the fold and without scrolling to it. For the direction, set `dir` on an open page with reduced motion on. The picture has to be the same as on a page that was right to left from the start.
