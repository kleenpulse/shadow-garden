# 0035. Dapple looks at the sun through a real crown of leaves

- **Status:** Accepted
- **Date:** 2026-12-30
- **Applies to:** `components/registry/dapple/dapple.tsx`, `dapple-scene.ts`, `dapple-shaders.ts`, `dapple-tree.ts`, `dapple-sky.ts`, `dapple-wind.ts`, `dapple-look.ts`, `dapple-still.ts`

## Context

Dapple is a hero ([ADR 0063](0063-a-piece-that-brings-words-is-a-hero.md)): a plaster wall under a tree on a sunny afternoon, with one side in the shade for the words. The round spots of light under a tree are no holes in the leaves. Each one is a picture of the sun, thrown by a gap that works like a pinhole camera. That is why they all turn into crescents during an eclipse, and that is what the piece is about: hold the wall, and the moon slides in front of the sun.

The first design drew each spot as a soft disc. Then the crescents, the overlaps and the rings would each have been a trick of their own, and none of them would have fitted the leaves.

It talks to WebGL2 itself ([ADR 0011](0011-raw-webgl-compiled-in-the-background.md)).

## Decision

**The light is worked out, not drawn.** Two boughs of leaves are painted into a small mask, the crown. For every point of a small map of the wall, 64 rays go through that crown to the part of the sun that the moon leaves free. Round spots, overlaps, crescents and rings all come out of that one step.

**No ray is wasted behind the moon.** The 64 rays lie on a spiral that is spread evenly over the part of the sun that can be seen (`createSun`). So a thin crescent still gets all 64. Every second point uses the same spiral mirrored, which hides its ripple.

**The crown has pinholes of its own.** With leaves that lie by chance, a thick crown gives no spots and a thin one gives patches. So the crown is nearly closed, and both boughs leave the same clear gaps open: at most one in every field of 56 units, with a radius of 1 to 9 (`PINHOLES`). The single round suns come from there, and with the moon the single crescents and rings. The gaps close behind the words, and `density` says how many there are. The leaves grow with `sunSize`, because with small leaves a large sun has no round spots any more.

**The sun is a little false, so that the wall looks right.** It is stretched 1.2 times at an angle, because a low sun makes ellipses on a wall. Its rim is darker and warmer than its middle. The size of the spots varies by 17 % over the wall, because leaves hang at different distances. One gap gives a full spot, and many gaps are not brighter (`EXPOSURE`). With more light the half-lit spots grew together.

**Near twigs and far twigs are two things.** Twigs closer than 0.8 m to the wall throw a sharp shadow. They have a picture of their own with one point per unit (three quarters of the width of the canvas at 1920 x 1080), and 12 rays per leaf. A near leaf lets some light through. Each one has its own thickness, a rib and a bend, so the twig shows through it and two leaves on top of each other are darker. Leaves of one flat tone looked like cut paper. All other twigs are soft anyway and go into the small map. This split, the small mask and the small map brought one frame at 1280 x 720 from 10.6 ms down to 2.4 on an Intel UHD 630.

**The moon crosses, it does not switch.** A press on the bare wall counts as a hold after 220 ms. A mouse may still be on its way in that time. A finger may move by less than 10 px, because more than that is a swipe. The moon stops at thin crescents. Let go after it has covered 0.3 of its way, and it goes on across: rings, crescents the other way round, full suns, about 3 seconds in all. Before that it goes back. A press that the browser takes away always takes it back.

**The pace of the moon depends on where it stands** (`PACE`). It hurries over the rim of the sun, where nobody sees anything happen, so a button answers within 0.3 seconds. It lingers for about 0.65 seconds at the ring, the best picture of the piece. The rings do not stay, because rings that stay look like a pattern.

**Only the shade gets darker during the eclipse.** At the crescents it keeps 74 % of its light and at the ring 66 %, and it turns toward steel blue. The spots keep their light. A real eclipse dims both, but then the crescents looked dull. This way they glow.

**`eclipse` is the way for the page and for the keyboard.** 0 and 1 are both the full sun, so a button can send the moon across and does not have to bring it back. When a page changes the value in more than two frames in a row, for example with the scroll, the moon follows the value and not its own pace. With reduced motion a step of less than 0.2 is taken at once and only a longer one fades (`FADES_FROM`). When every step faded, the sun was out for as long as somebody scrolled. `onEclipseChange` tells the page when a press covers the sun and when it lets go, so that a label can follow. `true` comes when the press has become a hold, `false` when the hold ends, also when the wall is paused or taken off the page. Each call has a microtask of its own (`tell`). So it is never inside a frame, and a callback that throws can neither stop the moon nor take the page down with it.

**The button sends the moon across once** (`cross`), and then it calls `onCtaClick`. The passage takes 3.9 seconds and ends where `eclipse` wants the moon. A press on the wall in the middle of it takes the moon over, and while somebody holds the wall, the button leaves the moon alone. With reduced motion the light fades out, the crescents stand for 1.6 seconds (`STAYS_FOR`), and the full sun fades back in.

**The words lie over the wall, and a hand reaches the wall through them.** The title and the text let the pointer pass, only the button keeps its press. A page can lay more over the wall, so its events are heard on `window`. A press counts only on the bare wall. A link, a button, a label and anything inside `data-no-press` keep their press wherever they are. Everything else counts when the press lands on the wall itself, also through words that let the pointer pass. When it lands on something over the wall, it does not count on text, a field, a picture or a dialog, nor on a panel: a layer that paints something at that point (a color, a picture, a backdrop filter, also from a pseudo element or a direct child) and does not cover the whole wall. So a sign-in card keeps its presses, and a scrim over everything lets them through, also the one of a dialog that has the wall as its background. A scroll area or a carousel can cut off a part of the wall, and the empty page around it lies where that part would be. A press there does not count, because `isInSight` asks the browser whether the wall is at that point. A wall that lets the pointer pass itself (`pointer-events-none`) is never in that answer, so it always counts as there. Up and down belongs to the page ([ADR 0013](0013-a-finger-can-scroll-past-a-hero.md)). A finger leads the leaves only sideways.

**`quiet` keeps a place for the words.** There the leaves are broader and denser, so the wall stays in the shade. In a box narrower than 13 to 10, `start` and `end` mean the lower part. The layer of the words asks the same question in a container query (`UPRIGHT`), so the words and the shade move together.

**A dark shade is a night.** Below a gray value of 0.26 (`isNight`) the quiet part closes more, and the light behind the branch gives way to the words. Before that rule, white words on a patch of moonlight had a contrast of 2.06. The words change their ink at the same value.

**The ink is stronger where the wall is gray** (`inkOn`). During the ring the shade keeps only 66 % of its light, so an ink that is picked for the full sun is too weak then. Below a gray value of 0.42 dark words are pure black, and on a night above 0.16 light words are pure white. Of fourteen walls, each in the full sun, at the crescents and at the ring, the weakest has 3.8 to 1. The ground of the button never gets darker, so its label turns white only below a gray value of 0.2. With the value of the walls a label on `#ff2d96` was white and had 3.5 to 1. Now it is black and has 6.1.

**A leaf is a spring.** The hand moves a grid of springs that stop slowly, so the leaves go along with it, swing past their place and come back. The hand and the leaves have a top speed, so a hard flick does not tear the crown. The springs, and the pull on the moon, take equal parts of each frame, as near to 1/120 of a second as a whole number of parts allows (one part on a screen of 100 frames per second or more), so the motion is the same on every screen. Steps of exactly 1/120 s with a rest for the next frame would give one frame in six one step or three instead of two, and a steady motion judders then. A third value per spring remembers for about half a second how much a leaf was stirred, and lets it flutter. Without it the strokes to and fro canceled each other out, and the harder somebody shook the branch, the calmer it got.

**It comes to rest.** The wind dies down 16 seconds after the last sign of a visitor (a move, a press, a key, a scroll), and about half a minute after that sign nothing is drawn. Play, a new `wind` and motion that is allowed again count as a sign too, because somebody who presses Play with a key wants to see something move.

**Everything is measured in units and not in pixels.** One unit is `sqrt(width * height) / 960` px, between 0.55 and 1.4. So a leaf has the same share of the picture on a phone and on a large screen. At both ends the unit stops, so a small card shows a smaller piece of the wall, and a very large screen shows more of it. The leaves are counted from the middle, so a resize moves them and never shuffles them.

**The tree stands on a plot in steps.** The plot is the box, rounded up to steps of 80 units, and the wall is a window in its middle. Somebody who drags the edge of a window only moves that window, and the crown grows again once per step.

**There is no rule that takes pixels away from a weak chip.** The other heroes have one. Here a frame costs about 1.4 ms, and 1.1 ms more for each million pixels, on an Intel UHD 630. At 3840 x 2160 that chip still reaches 60 frames per second. The canvas gets at most 3.7 million pixels. A parent that magnifies the wall gives it more pixels. A parent that shrinks it takes none away, so a dialog that opens from 95 % does not resize the canvas.

**The start is cut into nine steps, one per frame.** The plaster is painted once, in four strips, because a chip cannot stop in the middle of a drawing. The boughs grow on the processor while the chip paints a strip. Until the first whole picture the wall is one flat color, and the first frame has exactly that color, so nothing pops. With reduced motion, and when it starts paused, there is no entrance: the whole picture is there at once.

**With reduced motion the leaves stand in a chosen pose.** A press fades the light out, moves the moon and fades it in again.

**A color it cannot read** (a name, `rgb()`, a CSS variable) becomes the usual one, and the console says so once ([ADR 0031](0031-shipped-source-builds-in-a-new-vite-project.md)).

**Without WebGL the same tree and the same rays are painted on the processor,** without plaster. That takes two frames: one grows the tree, one paints. A new color or a new place of the moon only paints. When a context dies, this picture stays until the new canvas is ready, and the entrance does not play again.

## Lines that look useless and are not

| Line | Why it stays |
|---|---|
| `uMany` (1 for the crown, 12 for the near twigs) and `uThree` (always 3), counts of loops as uniforms | With constants the compiler unrolls the loops, and the first compile takes much longer |
| Noise corners that are rolled four at a time | The same reason |
| The two boughs take turns, one per frame | Together they cost twice as much, and nobody sees the difference. When the scene stands still, comes to rest, is resized or replanted, both are drawn |
| The breadth of a leaf mixes two poses by the strength of the wind | The clock of the leaves falls back after a full turn. Multiplied by a wind below 1 it made every leaf jump in that frame, 23 seconds after the start |
| The rays go into a map of `RGB10_A2`, and its softened copy is `SRGB8_ALPHA8` | Plain 8 bits showed steps in the dark tones |
| Color with a square and a square root | The same formula in the script and in the shader, so the flat wall and the first frame have one color. The true curve is not cheap enough for the shader |
| `mirror()` reads the computed direction of the canvas and writes its `scale` for right to left and for `branch="start"` | The picture and the hand ask the same question once. With a class for the picture and the computed direction for the hand, the leaves answered 507 px away from the mouse on a page that turns through its CSS alone |
| `[contain:size]` and `[contain-intrinsic-height:32rem]` on the root | Everything in it is absolute. In a parent without a height it was 0 px high. Now it is 32rem there |
| Two boxes inside the root, one for the wall and one for the words | The box of the wall is the one that the loop measures, and its padding says which way the page reads. The box of the words is a size container |
| `[&:dir(rtl)]:p-px` on the wall | The loop hears a change of direction ([ADR 0026](0026-a-hero-on-paper-and-on-a-page-that-turns.md)) |
| `clientWidth` for the sizes, `getBoundingClientRect` for the pointer | The size of a scaled parent and the size of the layout are two numbers. Mixed, the leaves grow with the parent |
| `event.isPrimary` on moves | A second finger was taken for the hand and made it jump |
| `moon.glow` in the dusk | With reduced motion the moon changes its place in one frame. Without the glow of the fade the whole wall stepped by 10.6 of 255 |
| The hand counts as gone after 0.1 s without a move | The first move after a break would be a jump |
| The menu of the browser is held back while a finger holds and for half a second after it has lifted (`MENU_TIME`) | Chrome on Windows opens it when the finger lifts. For a mouse it always opens: Ctrl and a click are the menu on a Mac, and the moon goes back |
| `canvas.style.visibility = ""` for the finished picture, not `"visible"` | A section that is hidden with `visibility: hidden` would still show its wall |
| The painted copy never reads its own pixels back | A browser that guards the pixels of a canvas answers with noise, and every spot of sun had a woven pattern. So the soft twigs are painted over the light, and `past` picks their strength such that it looks the same |
| `SLOP` counts for a finger only | A mouse that was still on its way when the button went down never got the moon |

## Consequences

- One frame costs 2.3 ms at 1280 x 720, 3.5 ms at 1920 x 1080 and 5.4 ms at 2560 x 1440 on an Intel UHD 630. There is room for a page around it. A chip much weaker than that one will not reach 60 frames per second on a large screen.
- The wall is one flat color for the first 0.2 to 0.35 seconds while the shaders compile, in Chrome, Firefox and WebKit.
- While somebody drags the edge of a window at 1920 x 1080, no frame comes late here, or 3 % of them when other programs are busy. A processor that is four times slower hitches at each step of the plot.
- The patch right behind the branch stays one bright field during the eclipse, without single crescents. The sharp branch needs something bright behind it.
- At night the branch nearly disappears when it hangs on the side of the words. The words win.
- A card with only a border, a scroll area without a color of its own and the clear strip around the track of a slider look like bare wall to the rule above, so a press there calls the moon. `data-no-press` marks them.
- On a wall of middle gray, between day and night, the text goes down to 3.8 to 1 (`#808080`). The title is large and needs 3, the text needs 4.5.
- With some seeds the tip of the branch hangs in the shade and is hard to see.
- Each wall holds one WebGL context, and a browser keeps about 16.
