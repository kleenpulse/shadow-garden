# 0054. Infinite Canvas is a pinboard with thread

- **Status:** Accepted
- **Date:** 2026-12-31
- **Applies to:** `components/registry/infinite-canvas/` (`infinite-canvas.tsx`, `canvas-map.tsx`, `canvas-card.ts`, `canvas-thread.ts`, `canvas-camera.ts`, `canvas-wall.ts`, `infinite-canvas-preview.tsx`, `infinite-canvas-preview-case.tsx`)

## Context

The first Infinite Canvas was a plane of gray boxes with text about how to use it. It had pan, zoom, snapping and a small map, and nothing on it belonged together. It could not be used for real work either: a card that was moved told nobody, and the wheel took the page scroll away as soon as the pointer was over it.

## Decision

**It is a pinboard.** People put loose things on a wall and tie them together with thread when they want to see how they are connected. So a card hangs from a pin, with a small tilt of its own, and `links` are threads between pins.

**A card is held at the point where it was taken.** That point stays under the finger to a fraction of a pixel, and the card swings around it (`gripOf`, `holdAt`, `drag`). It is the same law as in Elastic, ADR 0053.

**A thread is one weight on two strings.** Only its middle has a place and a speed, and the curve goes through it. Eight threads cost almost nothing, and a thread still hangs, sways, goes straight when it is pulled, and comes to rest. It is measured again and tied anew when a card is put down, or when the app moves a card (`fit`).

**Camera moves are one transform.** Wall, cards, threads and pins lie in one plane (`world`) that moves as a whole, so a pan paints nothing. React does not render while anything moves, and a card or a thread that hangs still is not touched.

**A zoom stretches the picture that is there, and a new one is drawn only now and then** (`draw`, `showCamera`). That happens when the last picture is stretched too far (`STRETCH`), and once more when the zoom arrives. With a wheel that turns fast the last picture may go further (`HURRY`) while it is still young. How long a picture counts as young depends on the computer: twenty times (`PATIENCE`) the longest frame since it was drawn (`lag`). That is a third of a second where nothing is late, and more than a second where a picture with 200 cards costs four frames. So a fast computer draws often and shows a sharp board all the way, and a slow one draws seldom and stays smooth. A picture that is drawn in the middle of a zoom leaves out the twist of the threads (`isRough`, `data-rough`), because nothing on the board costs more than dashed lines. As soon as the board rests, the twist is there again, the scale is 1 again, and the picture stands on whole pixels of the screen. So the words are as sharp as the rest of the page.

**Every card carries the zoom itself** (`showCard`). For the browser, wall and cards are one layer only if no element with a scale stands between them. With one, every card was a layer of its own: 207 layers for 200 cards, and now 8. For the same reason all shadows of the threads share one `transform`, and a pin has places (`cx`, `cy`) and no transform of its own.

**The plane stands one pixel in front of the page** (`translate3d(x, y, 1px)`). Chrome folds a layer that is only shifted into the one around it. Then every tilted clip inside of it counts as moved, and the pictures on the cards are painted anew in every frame of a pan (1,253 tiles in two seconds, now 81). One pixel toward the eye changes nothing that anybody can see and keeps the layer.

**The wall is nine times as wide and as high as the view** (`wallAt`), lies in the same plane and is moved on when the view comes near its end, with the pattern at the same place. So the board has no end, and nobody sees the wall being moved. The ground color of the root is on the plane as well (`bg-inherit`), because the browser needs a solid ground to keep everything in one layer. A ground that is half transparent is therefore painted more than once. Who wants one takes `backdrop="none"`.

**The light edge of the paper is a line and no gradient.** A gradient on every tilted card took as long as all the words together.

**The shadow of a card falls from a box that lies beside it.** A shadow of the card itself has a hole where the card is, and the edge of that hole is a dotted line as soon as the card is tilted. It would also show through glass. The box beside the card paints nothing, only its shadow lands where it belongs.

**The wall is two pieces of cork on top of each other** (`canvas-wall.ts`), 260 and 386 px wide. One piece alone repeats every 260 px, and the eye finds the same crumb again at once. Two of different sizes do not meet again within a screen. The crumbs are leaning boxes with round corners and no free shapes. Chrome draws such a pattern anew for every tile of the page that it paints, and it can draw hundreds of boxes in one go. With free shapes a zoom to 300 % stood still for a tenth of a second on a small graphics chip.

**A first visit builds few programs.** A browser that has never painted such a page builds a small program for every new kind of paint, one after the other, and the page stands still until they are ready. So the board leaves out the kinds that cost most. The shade of the room is one gradient, and its colors are mixed in the script (`shadeOf`): with `color-mix()` in a stop the browser mixes the whole gradient in Oklab, and that program takes twice as long. The small map and the hint lie on a `Plate`. Its shadow falls from a plain box behind it, with the same program as the shadows of the cards, because a soft shadow of round corners needs six more. Its thin edge is a box in the color of the edge that is one pixel larger, because a round border needs two more. Between two states of this board, 23 programs became 15, and the page stood still for 213 ms instead of 303. That is still more than the old plane needed (see Consequences).

**All heights are read before anything is written** (`sizeUp`). To write the place of one card into the small map and then to ask for the height of the next one makes the browser lay out the page again for every card: 203 times at the start of a board with 200 cards, now 4 times.

**Everything is one frame, one formula.** The glide after a throw, the zoom toward the pointer, the way to a goal (`move`) and the swing of cards and threads (`spring`) are exact in time, so they are the same at 15 and at 144 frames per second. The way to a goal is a zoom around one fixed point, so it is a straight way in the eye and not a curve that swings past the card.

**Far away, the titles speak.** Under half size nobody can read a card. The content steps back and the title is shown in large letters, and under a third of the size in larger ones. On a phone the whole board is that small, and there a title is at least 11 px high this way. This is an attribute on the board that changes twice per zoom, not a value per frame. A tap on a card means the whole card there and goes close to it, because nobody can aim at a tick box that is 4 px wide. A card without a title stays as it is.

**The wheel belongs to the page until somebody uses the board.** It zooms when the board has the focus, with Ctrl (which is also what a trackpad pinch sends), or when nothing around the board can scroll.

**The board shows everything until somebody takes it in hand** (`isOwn`). When the box gets another size, the view follows at once. When the app adds or moves a card, it glides until all of them fit. After the first pan, zoom or move the view belongs to the person, and the app cannot take it away. Only the limits of the zoom hold at any time. "Show everything" gives the view back.

**The browser can find every card.** Tab, a link to an anchor and `scrollIntoView` all scroll the nearest box until the thing is in view. A plane that is only moved by a transform gives them nothing to scroll, so the page jumps, or nothing happens at all. So the plane lies in a box of its own (`frame`) that can be scrolled by `HOME` in every direction. Every scroll of this box is taken as a move of the camera (`onScroll`), and the box goes back to its middle when somebody takes the board in hand (`goHome`). The board itself is `overflow-clip`, so nothing can scroll it away.

**The board remembers where a card was put down, and the app may move it at any time** (`ask`). An app that does not save the places renders the old ones again with every change, and the cards must not go back to them. An app that saves them on a server hands them back late, when the card may already lie somewhere else. So the board keeps in mind what the app said last and which places it told the app itself. A place that it told is an echo and moves nothing. Only a place that is new makes the card slide there.

**What is inside of a card keeps its own ways.** A press on a button, a link, a field or a player belongs to it and never moves the card (`TOUCHY`). `data-own` says the same for anything else. A list inside of a card scrolls by wheel and finger. After a drag the click that follows is swallowed, so nobody opens a link by carrying its card.

**A finger is not a mouse.** It may slip by 9 px before a press becomes a drag (a mouse by 4). When one of two fingers leaves, the other one goes on and pans. When the system takes the touch away (`pointercancel`), nothing is thrown.

**First the press, then the movement.** When the keyboard puts the focus into a card that hangs outside, the board goes there. But the focus also comes with every press in a text field, and a board that moves then takes the field away from under the finger and marks half a line. So a focus that comes from a press moves nothing (`pressed`). The press is forgotten with the click, not with the release, because on a phone the focus comes only after the finger has left. A key forgets it too, for a press that was let go outside of the board.

**No card stays in a hand that is gone.** The button can be let go outside of the window, or the app can remove the very words under the finger, and then nobody tells the board. So it puts the card down when the pointer is not its own anymore (`onLostPointerCapture`), when the mouse comes back without a button, and when another first finger comes. And while the finger is still there, the board takes it over (`hasPointerCapture` in `onPointerMove`).

**The first picture comes from the server.** Cards, pins and threads have their places in the markup (`firstLine`). Before, all pins lay on a heap in the corner until the script had run. Nobody on a server knows how large the box is, but the style sheet does. So `firstView` writes the view down as a formula of the box (`cqw`, `cqh`), the same one that `showBox` works out later. `tan(atan2(a, b))` in it is `a / b` as a plain number, which a scale needs. Nothing jumps when React takes the page over, on a phone neither. The formula is written once, when the board is made, and never again, because from then on the camera owns the transform. Only the height of the cards is a guess (`GUESS`), because the browser has to lay them out first. A browser without these functions shows the board from its corner, as before.

**The board has its own scale.** Everything on it is drawn in px (`[--spacing:4px]`), because the zoom decides how large it is. Only the small map and the hint grow with the text size of the page.

**On paper you see the whole board.** Four things had to be right for that:

- A browser that prints without backgrounds, which is its default, paints every background white, gradients too. The shade of the room lies above the cards, so the board was an empty page. Shade and small map are `print:hidden`, and the words, the pins and the threads stand on the white paper.
- A sheet has another size than the window, so the view of the screen cuts cards off. On paper the plane uses the formula of the first picture again (`--shown`), and the style sheet works it out for the size of the sheet. `fitPaper` writes it down when the browser says `beforeprint`, with the places that the cards have by then.
- The board is a size container. Chrome cannot split such a box. Below one line of text it pushes the box to the next page, and a parent that clips hides it there. It also leaves the whole first print empty when such a box gets another size on paper. `print:max-h-[80vh]` on the same box prevents both. Without the container the box around the plane, which can be scrolled by `HOME`, filled 42 sheets.
- Nothing around the plane may disappear on paper. With `print:hidden` on the spacer the box had nothing left to scroll, so its place fell back to 0, and after the print the board was 65,536 px away.

**Paused is still usable.** A person who does not want motion still wants to move cards. Only glides and swings are left out.

## Numbers that belong together

| What | Where | Goes with |
|---|---|---|
| `PIN` 9 | `canvas-card.ts` | Distance of the pin from the upper edge. It is the middle of every turn, in CSS (`transformOrigin`) and in `pinOf` |
| `FAR` 0.5 and 0.34 | `infinite-canvas.tsx` | Zoom where the titles come, and where they get larger. They go back at a zoom that is 12 % higher (`BACK`), or they would flicker at the border |
| `EDGE` 44 | `infinite-canvas.tsx` | Width of the edge that pushes the board while a card is carried |
| `PLIES` 260 and 386 | `canvas-wall.ts` | Sizes of the two pieces of cork. Crumbs that cross an edge are drawn on both sides |
| `HOME` 65536 | `infinite-canvas.tsx` | How far the box around the plane can be scrolled in each direction. The plane gets the same `left` and `top`, or it would not stand where it should |
| `SPAN` 9 and `REACH` 3 | `canvas-wall.ts` | The wall is nine views wide and is moved on when the view has gone three views away from its middle. `REACH` plus half a view, divided by the smallest stretch, stays under half of `SPAN` (3 + 0.5 / 0.5 = 4, and half of 9 is 4.5), or the end of the wall comes into view |
| `STRETCH` 0.7 to 1.3, `HURRY` 0.5 to 2.5, `PATIENCE` 20, `CALM` 0.08 s | `infinite-canvas.tsx` | How far a picture may be stretched before a new one is drawn, how far in a hurry, how many of the longest frame a picture counts as young, and how long the wheel has to rest before the last picture of a zoom is drawn |
| `WIDTH` 200 | `canvas-card.ts` | Width of a card that says none. It is in the markup of the server and in `newCard` |
| `PAD` 56 px and 6 % | `canvas-camera.ts` | The margin around all cards, for the script (`showBox`) and for the style sheet (`firstView`) |
| `GUESS` 0.63 | `canvas-card.ts` | How tall a card usually is, as a share of its width. Only for the first picture from a server |

## Consequences

- On an Intel UHD 630 at 1280 x 720 the demo with nine cards runs at 60 frames per second in a pan, while a card is carried and in a zoom, like the old one.
- With 200 cards a pan and a carried card run at 60 as well. A zoom with the wheel runs at 52, and 7 % of its frames come late (at most 83 ms). The old plane stayed at 60, because a gray box costs nothing to draw: now every new picture has paper, soft shadows, drawings and letters in it.
- A first visit got slower, because there is more to paint. On the same chip, with a fresh browser for each start, the page stands still for 283 ms in the middle of the runs, where the old one took 217, and the first picture comes 70 to 90 ms later.
- The script a visitor loads for it (without React) grew from 13 to 22 KB with gzip.
- New props: `links`, `threadColor`, `accentColor`, `onNodeMove`, `strings`, and `title`, `tone` and `isBare` for a card.
- `backdrop` starts with `cork` (was `dots`).
- Whoever used the old one gets paper cards on cork after copying the new files. All old props are still there.
