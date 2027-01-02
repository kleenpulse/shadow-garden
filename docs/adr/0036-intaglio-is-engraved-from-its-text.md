# 0036. Intaglio is engraved from its text

- **Status:** Accepted
- **Date:** 2026-12-31
- **Applies to:** `components/registry/intaglio/intaglio.tsx`, `intaglio-engine.ts`, `intaglio-shaders.ts`, `intaglio-plate.ts`, `intaglio-motion.ts`, `intaglio-paper.ts`, `intaglio-inks.ts`

## Context

Intaglio is a hero ([ADR 0063](0063-a-piece-that-brings-words-is-a-hero.md)): your words stand beside the round lace of a banknote, made of hundreds of hair lines (319 at 1280 x 720). On a real note a machine cuts it, and nobody can copy it by hand. Here a text cuts it. The same `serial` always gives the same design, on every computer, so it can stand on an order, a ticket or a certificate and belong to it. It is an ornament and not a proof: among thousands of order numbers some prints look alike (55 of the first 1,000).

Two things made that hard. Hair lines are the worst case for a screen: they flicker, and at an odd density they make patterns of their own (moire). And a print that stands for a document must not turn into another one by itself.

It talks to WebGL2 itself ([ADR 0011](0011-raw-webgl-compiled-in-the-background.md)).

## Decision

**The serial picks, it does not draw.** `cutPlate` turns the text into one number, and dice that start from that number pick one of nine designs (`DESIGNS`), a fold from 7 to 18, the shape of the petals, the depths and which ink goes where. Every kind of print that can come out has been looked at, on sheets of 12 to 20 serials.

**A larger print is woven finer.** The distance of the lines is fixed in CSS pixels, because hair lines have to stay hair lines. So their number follows the width of the print: `0002` has 48 waves in its outer band at 720 px and 24 at 378. Paper has no such width, so the copy for the printer is always woven for a print of 720 px (`ON_PAPER`). The same order printed from a phone and from a desktop gives the same sheet, and a ticket that is shown on paper only has its lace too. A band gets at least 8 lines (`FEWEST_LINES`) from a width of about 320 px on. In a large print with 4 to 7 the lace falls apart into a loose toy drawing. A smaller print has fewer, and there it looks fine.

**The ring can say something else.** A serial can be an internal id that nobody should read. So `serial` alone cuts the lace, and `legend` sets the text on the ring. An empty `legend` gives a ring without letters. The text is measured with the real height of its letters, so no tail of a g or a j is cut off. How often it stands in the ring is counted at one fixed size (`RULER`). Counted at the size of the print, it changed from 14 to 15 and back while somebody dragged the edge of the window.

**Each hair line is an exact area.** For each pixel the shader works out how much of the turned pixel square a line covers (`inked`). That is why there is no moire at the densities 1, 1.1, 1.25, 1.5 and 2, and why it needs no multisampling. Do not replace it with `fwidth` and `smoothstep`.

**The initials are not drawn.** The medal in the middle is one hatch. Inside the letters its lines run the other way, and when the note tilts, every line swells along its own normal. So the letters are strong at one tilt, turn from light to dark at another, and are nearly gone in between. Printers call that a latent image. A cell of that hatch is never smaller than 3 pixels of the screen (`cellOf`).

**The note stays away from the tilts that hide the initials.** There is one resting pose (`REST`), the tilt at which they stand out best. Reduced motion, the copy without WebGL, the print on paper and the picture on the card show it.

- Left alone, the note sways on one ellipse, once around in 14.6 seconds (17 without the hurry), and it hurries where the initials are blank (`hurryOf`). The first version swayed with two different periods and ran along that line for seconds at a time. Now the letters are weaker than a third of their strength at rest for 15 % of the time, and never longer than 0.7 seconds.
- Under a mouse the note goes to its best pose in the middle of the print. Further out it leans to the hand, bent away from the two diagonals on which the initials cancel out (`point`).
- After a new serial, new initials or a tap the note holds its best pose for 2 seconds (`SHOWN_FOR`), because somebody who has typed wants to read it. A mouse that moves or a finger that pulls ends that at once.
- The bands turn a little with the tilt, and this turn counts from the resting pose (`turnBands`). So a picture that stands still is the same as the living note at rest, and after Play the note goes on from the picture it was showing. Counted from a tilt of 0, the bands snapped by up to 5 degrees in the first frame after Play.
- Under reduced motion the hand still changes the inks, but the sheet does not lean (`settle`). When motion is allowed again, the sheet leans within 0.8 seconds (`flat`). In one single frame that was a leap: half of the pixels changed.

**Where two inks cross, the second one prints at 72 %** (`OVERPRINT`). At 100 % the crossings are nearly black, and the lace outweighs the medal.

**The light is on the paper and on the seal, not on the lace.** The sheet gets a little darker to the lower right, the paper has fibers, the ink has worn spots, and a raised bead runs around the medal. A gloss glides over the seal only. Over the whole lace it washed out the thin lines.

**The two inks meet in a plum.** A plain mix of blue and red is a dead gray-brown. The middle is worked out in OKLab, a little lighter than half way (`between`).

**A press opens the same lace again.** The first design cut a new one with every press. But the print can stand on a customer's ticket, and a press must not put another document in its place. So the lace folds into plain rings, and the same lace opens out of them. Only a new `serial` brings another one. It grows out of the same rings, so one sees that the text is the pattern.

**The words are its own, and a page can put more between them.** `children` stand after the text and before the button, so a form ends with its button. The title and the button wear the typeface of the initials (`markFont`), as on a real note, and the button is a plate of the first ink with a double rule around it. It sends a ripple through the lace and folds it, like a press on the print, and then calls `onCtaClick`.

**No words lie on the lace.** `side` once had `center`, which laid the words over the print. That was the layout of a background, and words are hard to read there. Now the print stands beside them, or `above` or `below`.

**The words stand in the normal flow, and the print takes what is left.** Only the room of the print is a size container for its height, so a box without a fixed height grows with its words. For its width the container is a box inside the root (`HALL`), which names a width of 36rem to a parent that asks. When the root itself was the container, the whole piece was 0 px wide in a dialog and in every other parent that takes its width from its content. In a narrow box with a fixed height the print gives way first, down to 42 % of the height, and then it runs over the edge of the box, never into the words. The limit was 54 % until the piece had a title and a button of its own: with them the lace was cut off at the bottom of a phone. The words are the second box in `resizesWith` ([ADR 0002](0002-animation-loop-host.md)), so the print moves when only they change.

**3.7 million pixels for everybody, more or fewer for a chip that has shown what it can** (`createDensity`). Here the hair lines are the whole picture, so a large screen should get all of them.

- More: after one smooth second the piece tries the full density, up to 9 million, for one second. With more than 4 frames later than 25 ms it goes back. Nine seconds later at the earliest it tries once more, and then never again at that size. Sizes within 10 % count as the same, so a drag of the window does not start new trials. It is 25 ms and not 20, so that a screen with 50 Hz counts as smooth.
- Fewer: two rounds in a row with more than 21 ms per frame make the picture smaller, to 2.4 million pixels or fewer. A round is 50 frames or 1.2 seconds. It never goes below 45 pixels for every 100 CSS pixels, except where that is more than the 2.4 million (a 4K window). A gain has to show twice before it stays: smaller, full again, smaller.
- Back again: ten seconds after it has settled for fewer pixels, then after twice as long each time, one smooth round brings all of them back for half a second. If that is too much, they go again. Without this a page that was busy for nine seconds left the print soft for the rest of the visit.
- A picture that stands still because of `paused` or reduced motion gets up to 9 million at once, because it is drawn one time. A note that has come to rest by itself keeps what it had.

**The start is cut into errands.** While the browser compiles, the ring of text, the initials and the fibers of the paper are made, and a new one starts only within the first 4 ms of a turn (`PREPARES_FOR`). Then the program is read, and then comes the first draw. All of it in one frame took 22 to 31 ms, before the fibers came. The texture for the fibers is made only when the program is ready. Made while it was still compiling, it cost Chrome its stored program, and a second mount took 0.7 to 1.5 seconds instead of 0.09.

**Every step of the motion ends with its frame.** A step is 1/240 of a second at the most, and all steps of a frame are equally long. Fixed steps with a rest that is carried over judder on every screen that does not run at 60 Hz.

**It comes to rest.** 18 seconds after the last pointer, key or scroll the note tilts back to its resting pose, and then nothing is drawn. A press that is held rests with it. With `drift` at 0 it rests 2 seconds after the lace has folded. The release wakes it. What happens elsewhere on the page wakes the note only while it sways by itself and lies in the window (`isDrifting`). In a closed accordion, on the next page of a carousel or under the edge of a list the loop rests ([ADR 0002](0002-animation-loop-host.md)). A pointer, a key or a wheel elsewhere on the page still draws one picture each there, because the note does not know that nobody can see it. Play, a new `drift` (it would not be seen on a sleeping note) and motion that is allowed again count as a sign of a visitor too (`isLively`).

**A finger scrolls past it** ([ADR 0013](0013-a-finger-can-scroll-past-a-hero.md)). Only sideways tilts the note, and it swings back when the finger is gone. A mouse press on the print acts at once. A finger acts when it lets go, and only if it has not moved.

**Without WebGL and on paper the same serial is painted by hand** (`paintNote`), on paper with three pixels for each CSS pixel, at least 1,080 and at most 2,160 across.

- On the screen the painter works for 6 ms at a time (`PAINTS_FOR`). In one go it held up the page for 0.2 to 0.35 seconds. Only right before the page goes to paper it runs through.
- A 2D canvas mixes a half covered pixel in sRGB and the shader mixes light. So a dark line on light paper came out too heavy there, and a light line on dark paper too thin. The painter takes 0.16 of a pixel from each side of a line, or adds it (`BLEED`). Lines that are cut out of the seal get it the other way round, and the waves get none.
- On white paper an ink gets at most a brightness of 0.16, so a light ink still prints. The waves are left out, a printer would smear them.

## Lines that look useless and are not

| Line | Why it stays |
|---|---|
| `if (dt) engine.prepare()` | After a change of size the loop draws a second time in the same frame, with a `dt` of 0. Without the check the errands of two turns land in one frame |
| `if (!dt) return true` in `advance` | With a `dt` of 0 in the first frame the loop would end before anything has moved |
| `bake(pen)` | It reads one pixel back. Without it a canvas only collects the strokes and pays for all of them at the end, in one long step |
| `willReadFrequently` in `newSheet` | It keeps the canvas in main memory. On the graphics card the painter is faster, but its edges are visibly rougher on NVIDIA |
| `min(…, 1.0)` in `printed` | On dark paper the first ink is lighter than the paper. Without the limit a crossing would shine |
| The empty box with `[padding:inherit]`, `[grid-area:1/1/auto/auto]` and 110 % (`GAUGE`) | The loop watches it. A padding of the customer that changes, or that moves from one side to the other, changes no box that an observer hears, and the print stayed where it was, over the words. This box reaches from the first line of the grid to the outer edge, so each of those changes makes it larger or smaller. On a right-to-left page it is 120 % wide, so a page that turns is heard as well ([ADR 0026](0026-a-hero-on-paper-and-on-a-page-that-turns.md)) |
| `overflow-clip` on the root, not `overflow-hidden` | A link to a line in the words still scrolls a box with `hidden`, nobody can scroll it back, and a sticky header inside goes away with it |
| `whiten` for the ring, and for initials that are a dark emoji | The chip reads one channel of the picture. Of a blue heart 65 of 52,571 pixels arrived. A bright emoji keeps its shading |
| `text.normalize("NFC")` | The same name can be stored in two ways, a file name on a Mac comes in the other one. Both cut the same lace |
| `longest` in `sit` | A browser cuts a canvas that is longer than its largest texture, and on a very long page the print became an egg |
| `max(3.0 * min(…), max(…))` in `find`, and 0.58 of the longer side for the bend of the sheet | In a long and low strip the far end came too close to the camera, and the fine waves melted into one flat color |
| `transition-none` on the boxes that are measured | Many pages cut transitions to 0.01 ms for reduced motion. During such a transition the observer reads the old size |
| `zoomOf(page)` | The CSS zoom of a parent is not in the density of the screen. Without it the lines are soft in a zoomed page |
| `legendScale !== legendScaleOf(seat)` | The ring of text is set again in quarter steps of its scale. Else a drag of the window would set type in every frame |
| `event.ctrlKey` in `onPress` | Ctrl and a click is the right button on a Mac |
| The classes with `[:where(&)]` | They weigh nothing, so `absolute inset-0` or a text color in `className` wins without an important mark |
| One loop over the four bands, with a branch for the ring of text | Two programs, one for the lace and one for the paper, would save next to nothing by calculation (0.1 of 6.6 ms). Nobody measured it |

`LEAN`, `DENT`, `TOUCH`, the two springs of a finger (`FOLLOWING`, `LETTING_GO`) and the springs in `moveBands` were picked by eye. Change them only with the picture next to it.

## Consequences

- One frame costs 3.4 ms at 1280 x 720, about 7 ms at 1920 x 1080 and 11.8 ms at 2560 x 1440 on an Intel UHD 630, and up to 1.5 ms more with a pointer over it.
- On a first visit the paper beside the words is blank for about half a second (430 to 710 ms), until the shader is compiled. The words are there at once.
- At some tilts the initials nearly vanish. That is the idea, but somebody who looks in just that moment sees a plain medal.
- Without WebGL the print stands still, and it has no light and no fibers. The painter needs about 0.3 seconds in steps of up to 16 ms at 1440 x 900, and 0.7 seconds in steps of up to 70 ms at 1920 x 1080 with two pixels per CSS pixel (measured while other programs kept the computer busy).
- On a 4K screen with a weak chip a switch can be seen: the print is a little sharper for one second, then it goes back. That happens twice at most.
- On a paper of middle gray (`#7d8790`) small text has a contrast of 4.1 to 1, on a strong red (`#c8102e`) the words have 5.2, and on light and dark papers more. That is each word against the ground that is painted behind it, without the weakest tenth of that ground. Against the lightest lines of the waves, half a percent of the red paper, the title has 3.5.
- When an edge of the box falls between two pixels of the screen, the browser stretches the canvas by one pixel, and the hair lines in the middle get softer. That goes for every canvas in this catalog, but lines of one pixel show it most: in such a box at a density of 1.25, 21 % of the pixels were off by more than 12 of 255. The cure belongs to the shared loop. A canvas needs the pixels between the two rounded edges of its box and not its rounded width.
- In a box of a fixed height, words that are taller than the whole box are cut at the top with `side="above"`, and with `side="start"` when the box is narrow. Everywhere else the print runs over the bottom edge.
- In a print smaller than 320 px a band has fewer than 8 lines, 5 at 200 px, and the lace on the seal 4 to 7 up to 480 px. With a `pitch` of 8 a band has 4 lines up to 340 px.
- In a row that a finger swipes sideways the piece needs the class `touch-auto`. Without it a swipe that starts on the print does not move the row ([ADR 0013](0013-a-finger-can-scroll-past-a-hero.md)).
- A typeface that joins the page later without a loading event (a style sheet that comes after the mount, a font that was loaded before it was added, a CSS variable with a new value) is worn from the next change of the text, the initials or `markFont` on.
- Each print holds one WebGL context, and a browser keeps about 16.
