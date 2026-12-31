# 0033. Koi has one surface of water, and everything asks it

- **Status:** Accepted
- **Date:** 2026-12-30
- **Applies to:** `components/registry/koi/koi.tsx`, `koi-life.ts`, `koi-school.ts`, `koi-water.ts`, `koi-shaders.ts`, `koi-colors.ts`, `koi-still.tsx`

## Context

Koi is a new hero: a pond in the shade of a maple, seen from straight above. Its headline makes a promise, "Hold still. They come to you.", so the fish have to keep it for any hand, at any place, in every box. A film cannot do that. And water only looks like water when the view, the light and the fish move together, so three effects that know nothing of each other would not do either.

It talks to WebGL2 itself ([ADR 0011](0011-raw-webgl-compiled-in-the-background.md)). All lengths in the code are meters. The water is 1.75 m high in a wide box, and up to 2.6 m in an upright one.

## Decision

**One surface makes the whole picture.** It is the sum of 14 waves with the speeds that waves of their length have on deep water. One small pass writes its slope and how much it bends into 256 x 256 pixels. Everything else reads that: the floor is seen through the slope, the fish are shifted by it, the sky between the leaves mirrors on it, and it throws the net of light. A ring on the water has its own slope and its own bend, so it moves the view and the light on the floor as well.

**The net of light is not a picture.** A grid of 192 x 192 cells is pushed along by the slope of the surface and drawn into 1024 x 1024 pixels. Where cells fold together it gets bright. With fewer cells the lines got lumps.

**Two numbers are not real physics.** The surface throws its light more sharply than real water (`FOCUS`), because the true value gave a flat net. The waves run at 0.32 of their true speed, because the true one looked nervous.

**The shade behind the words is the shade of a tree.** The words need a dark and calm ground, and a dark area needs a reason. Its border is made of leaves. They come from three grids that are turned against each other, because with one grid they stood in rows. Every pixel of the border needs 24 reads, so it is drawn once per layout, into the free channel of the texture that holds the rings.

**A fish is a chain of 16 joints that follows its head.** It turns around its shoulders, a quarter of its length behind the nose, and it keeps the bends of its spine from step to step. Worked out anew for each picture, they jerked. The body, the fins, the tail, the whiskers and the mouth are one mesh that the chain bends, and all fish are one draw call.

**The fish have nerves, and the numbers are speeds of the hand.**

| The hand | What the koi do |
|---|---|
| Rests | After 0.35 s they begin to trust it. Three to four seconds later up to 70 % of them stand around it like a star. The others swim on, so something always moves |
| Slower than 0.57 m/s | The star follows. On a long way the shy ones let go, and they come back when the hand rests |
| Faster than 0.95 m/s | The koi near it bend, burst away and leave a ring |

`trust` multiplies the two speeds. In a box that is 900 px high, 0.95 m/s are about 490 px per second.

**While food floats, no hand scares them.** Somebody who presses the button moves the mouse into the pond to watch, at 4 to 5 m/s. That scared six of the seven koi that had just been fed, and the pond was empty.

**A hand that is not a pointer glides.** The hand of the button, of the arrow keys and of a pointer over the words moves at 0.55 m/s at most, so it never scares the star that it calls. Over the words it stays 0.34 m out in the light. The koi around it can still reach under the letters: 5 to 21 % of the time in wide boxes from 700 px on, up to 34 % in smaller wide ones, 57 to 71 % in upright ones, and 84 to 88 % in a box of about 340 x 360. What keeps the words readable then is the shade, not the distance.

**The food of the button always falls into the picture.** The button calls the koi 0.62 m out into the light, to half the height of a wide pond or half the width of an upright one. Where the light is narrower than that, the place stays 0.36 m away from the edge, because the farthest of the nine pellets lands 0.34 m from it. It then comes closer to the shade: 0.13 m in a box of 336 x 360. All nine pellets land in the picture in 17 boxes from 336 x 360 to 1280 x 720. The same limit for a hand over the words would bring the koi behind the letters, so it is for the food only.

**A press before the first picture counts.** The button is there before the pond is. The bowl keeps the press, and the food falls with the first picture.

**New words never let go of a hand.** Only a call to action that turns from a button into a link, or goes away, does that, because the button under the hand is gone then. The loop watches the words as its second box (`resizesWith`, [ADR 0002](0002-animation-loop-host.md)), so the shade follows a longer title, a late font and a page that the browser translates, of which React hears nothing. When the shade grows under a hand that rests, the hand is placed again, 0.34 m out in the light.

**A finger is a hand too.** Up and down belongs to the page ([ADR 0013](0013-a-finger-can-scroll-past-a-hero.md)). A tap drops one pellet. A finger that is held for 0.22 seconds, or pulled 10 px to the side, is a hand in the water. When the browser takes the gesture over, nothing falls and nobody flees.

**A press with Ctrl feeds nobody,** because on a Mac that is the right button. On other systems the button still feeds then, with the click that follows.

**The pond falls asleep.** After 30 seconds without a sign of life it slows down, and after 44 it stands still and nothing is drawn. A move, a press, a key or a scroll anywhere on the page wakes it. A finger that holds still is a sign of life, because that is what the headline asks for. A mouse that rests is not. A page that changes how many koi there are or how they live wakes it as well, and so does Play after a pause (`idle = 0` in `keep`). Without that line new koi stayed invisible until a hand came.

**The start is cut into 23 steps, one per frame.** Where the browser can compile in the background, each step waits until the chip has done the one before. The school swims for nine seconds before the first picture, also in pieces, so nobody sees it at its starting places. The words stand from the first paint on and never wait for the pond.

**The colors are worked out twice, and that is on purpose.** `pondColor` in `koi-colors.ts` repeats the light of the pond shader. It gives the flat color before the first picture, the ink of the words and the drawing without WebGL. So the two have to change together. `BARE_FLOOR` is the measured mean color of the baked floor, and `floorColor` is divided by it. Whoever changes the stones has to measure it again.

**The words are always on the left in the code.** On a page from right to left the finished film is mirrored with CSS, and `spotOf` turns the pointer around once.

**With reduced motion the pond shows a finished star.** A press or a key fades to a new star at that place, and a key that is held counts once. When the box changes, the star moves as one and keeps its shape. A new star for each size would flicker at every step while somebody drags the edge of the window. More koi lay a new star at the same place. Fewer koi leave the others where they are, so the star can have a gap. Without WebGL five drawn koi stand around the same spot, in the same colors.

**A weak chip gets fewer pixels, and only if that helps.** The rule is the one of Tidal ([ADR 0023](0023-tidal-is-a-real-sea-state.md)).

## Lines that look useless and are not

| Line | Why it stays |
|---|---|
| `Math.max(1, …)` in `stepSchool` | When the pond falls asleep, the steps in time get tiny. Without at least one step the fish stopped dead while the water flowed on |
| `random()` as the first value of fields that `scatter` sets to 0 | A field that holds whole numbers first and a fraction later makes the browser throw its compiled code away |
| `scatter` starts every fish in the state `burst` | The browser has then met that code before a hand scares a fish. Without it, that one frame made about 3 KB more garbage |
| `isHurried` in `warmUp` | A new star for reduced motion is laid in one go, while the picture is faded out |
| `uStones`, a uniform that never changes | With a constant, the compiler of Windows unrolls the loop over the stones |
| `view.z`, the size of a pixel | On a screen with one pixel per CSS pixel a whisker is thinner than a pixel and broke into dots. It is drawn at least 2.2 pixels wide, and what it gains in width it loses in opacity |
| The `0.01` in the net shader | A cell that is folded to nothing would be endlessly bright |
| `refuseFocus` on the pond | A click with the mouse would put the focus on the pond, and the arrow keys would no longer scroll the page |
| `pointermove` as a listener of our own | React makes objects for every move |
| `onContextMenu` for a finger | Chrome on Windows opens its menu when a finger lifts that has held still for half a second, and holding still is what the headline asks for. The menu comes after `pointerup`, so the piece cannot ask whether a finger is down. A right click and a long press on the link keep their menu |
| `offsetX` and `offsetY`, divided by `currentCSSZoom` | They are right inside a parent that is scaled, turned or mirrored |
| `[&:dir(rtl)]:p-px` on the root | The loop hears a change of direction ([ADR 0026](0026-a-hero-on-paper-and-on-a-page-that-turns.md)) |
| `scale` on the element around the picture, written from the direction that `getComputedStyle` names | The class `[&:dir(rtl)]:-scale-x-100` only knows the `dir` attribute, and a default Next app turns it into a list of languages ([ADR 0014](0014-monolith-light-from-formulas.md)). A page that turns with `direction: rtl` in its CSS has the words on the right and the hand mirrored, and the class would leave the picture as it is, so the koi came to the other side. The class stays for the time before the first measurement and for a page without a script. A page that turns while it is open, with CSS alone and without a `dir`, moves the words at once and the picture at the next change of size: the loop hears of the change through the pixel of padding, and `:dir(rtl)` only knows the attribute |
| `forced-colors:-outline-offset-4` on the button, `forced-color-adjust-none` and `color` on the pond | In the high contrast mode of Windows the system picks the color of every ring. In a light contrast theme that is a dark violet, and nobody sees it on a dark pond. So the ring of the button lies on its white face there, and the ring of the pond keeps the ink of the words |
| `[contain:size]` with `[contain-intrinsic-height:32rem]` | In a parent without a height the hero is 32rem high and not 0 |
| The space after each line of the title, in one string with it | The lines are blocks. Without the space the `textContent` of the title is "Hold still.They come to you.". As a text node of its own it would keep a new title from a page that the browser has translated |
| `FOOD_FROM_THE_BANK` beside `FROM_THE_BANK` | The first is for the food of the button, the second for a hand |
| `asked` in `koi-life.ts` | The place that the hand has asked for. It is needed again when the shade changes under it |
| `isStill` in `moveInto` | Without it a new box pulls the finished star apart |
| The bowl is emptied in `pose` and `keep`, but not in `warmUp` | There it threw away a press that came before the first picture |
| Only Enter is held back in `onKeyDown` of the call to action | A held Enter would call `onCtaClick` 31 times a second. On a link the space bar scrolls the page |
| `transition-none` on the words and all in them | The usual reset for reduced motion makes every transition 0.01 ms long. That is long enough: the loop reads the old size of the words, and the shade was up to 294 px off |
| `loseContext()` before `return null` in `createWater` | A context that the pond cannot use is given back. A browser keeps about 16 |

## Consequences

- It is a lot of source for one hero: seven files with about 2,500 lines, 24 KB in the bundle of a customer after gzip.
- On an Intel UHD 630 one frame costs 5.3 to 6 ms at 1920x1080. There is room for the page around it, but not for a second scene of this size.
- The first picture comes about half a second after the start in Chrome. In Firefox it took 3.4 to 4 seconds and in the Windows build of WebKit about 2. Until then the words stand on one flat color.
- In a feeding frenzy the koi swim over each other for a second or two. Fish that roam keep their distance, fish that race do not.
- A koi can swim behind the words, in the shade. In a pond that nobody touches that is 0 to 0.4 % of the time in twelve of 17 boxes, 1 to 3.4 % in three small ones, 5.4 % at 820 x 1180 and 6.4 % at 768 x 1024. With a koi behind them no pixel of the small text has less than 5.9 to 1 and no pixel of the title less than 5.7, in the default colors (320 looks). Two things go below that at a single pixel: a glint on golden scales behind a large title leaves 3.6, and a pellet that floats behind a letter for a second leaves 3.3. Large letters need 3.
- A mouse that rests on the pond and does nothing else loses its star after 30 seconds.
- Each hero holds one WebGL context, and a browser keeps about 16.
