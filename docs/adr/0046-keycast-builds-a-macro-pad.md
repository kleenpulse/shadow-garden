# 0046. Keycast builds a macro pad out of the keys you press

- **Status:** Accepted
- **Date:** 2026-12-31
- **Applies to:** `components/registry/keycast/keycast.tsx`, `keycast-caps.ts`, `keycast-shaders.ts`, `keycast-keys.ts`

## Context

The first Keycast showed small flat boxes with a border in the lower corner. They told you what was pressed, but not that somebody pressed it: a box appeared, stood still and faded.

A key is a thing that goes down. So the piece shows real keycaps on a metal plate, seen from above and a little from the front, and they move with the fingers.

## Decision

**A cap is a solid, not a picture of one.** Its shape is a distance function (walls that lean in, a dished top, round edges), and the shader walks along the line of sight until it meets it. So the shine on the dish, the light under the skirt and the shadow in the well all follow the key as it goes down. Each cap is one small rectangle on the screen, and only its pixels are computed. All plates are one draw, all caps a second one.

**The fingers move the caps.** A cap goes down at `keydown` and comes up at `keyup`. macOS sends no `keyup` for the other keys while Command is held, so letting go of Command lifts them all, and so does leaving the window. A cap that nobody lifts comes up after 5 s.

**A plate grows with what is typed.** Letters that follow each other within 0.9 s share a plate (`joinLetters`), up to twelve, or until a space. The same shortcut again adds a small cap with a counter (`combineRepeats`).

**The signs are written once.** One sheet of 1024 pixels holds every sign that was needed, white on nothing, and the shader colors it. Each cap remembers its place on the sheet, and for which sign that was (`spot`, `print`, `round`), so no frame has to look a sign up. The counter and `platform` give a standing cap a new sign. The sheet is cleared when the size, the sharpness or the font changes, when it is full, and when a font arrives late. It finds a place for all new signs first, then writes them, and one rectangle goes to the graphics chip. The signs ⌘ ⌥ ⇧ ⌃ and the arrows are drawn as lines, because many fonts do not have them.

**A sign may be soft, but never wrong.** 36 different signs fit on the sheet with the largest `capSize` on a screen with a density of 2, and 81 with the default one. When more stand on the pad at once, all of them are written smaller, in steps of 0.8, until they fit (`sharp`). The next new sign starts from the full size again. A larger sheet would have cost 32 MB for a case that almost never comes.

**It only listens.** It never calls `preventDefault` or `stopPropagation`. It looks away while somebody writes in a field, also when the field is inside a web component (`composedPath`), and while somebody composes a sign with an input method.

**When it cannot tell, it shows nothing.** A component with a closed shadow root does not tell anybody that a field inside it has the focus. The page only sees the component itself. So Keycast stays quiet while the focus is on a custom element without an open root, and on a plain element that can have a shadow root but cannot take the focus by itself (`mayHideField`). The price: it is also quiet while a box that scrolls has the focus. One gap is left: a closed root in a plain element with a `tabindex` of its own looks the same as a dialog or a card, and there the key is shown.

**AltGr is not a shortcut.** Windows reports it as Control and Alt together. When the browser says that AltGraph is held, both are left out, so AltGr+Q on a German keyboard is simply "@".

**The reel gives way.** It waits 3.5 s after the last key and then begins again with its first shortcut, so a visitor who comes late sees all of it.

**It rests.** Nothing is drawn while nothing moves. Off screen the loop stops. A plate knows when it was last struck (`struck`), so whoever comes back after more than one `lifetime` finds only what was pressed since, and not a row of old keys.

**With reduced motion the reel is one plate that stands still.** A new plate every second is movement too, even without a single tween. The first key of a person sends it away.

**Paused, it keeps what is on the pad** and answers a new size, color, corner or `capSize` at once (`isPlaced`), because no later frame would bring it there.

**A resize moves the plates with their corner**, by the same number of pixels and in the same frame. Only their size eases.

**Without WebGL2 it draws the same plates flat**, with Canvas 2D and the same clock. The plain version also takes over when a shader does not build. Its signs are written at 100 px and scaled down (`PRINT`), because a browser rounds the metrics of a font of 1 px, and the letters hung too low.

**A shadow ends before the canvas does.** The lowest plate stands so close to the lower edge that its soft shadow was cut there, a hard line on a light page. The shader fades it out over the last 18 pixels.

**The canvas gets its size in the moment it is painted.** Setting the size empties a canvas. When that happened as soon as the box changed, the caps vanished in every frame of a drag.

## Numbers that belong together

| What | Where | Goes with |
|---|---|---|
| `HIGH` 0.5, `TRAVEL` 0.27, `LIFT` 1.8 | `keycast-shaders.ts` | Height of a cap, how far it goes down, and from how high a new one falls. The rectangle around a cap in `add` has room for all three |
| `FACE` 0.69, `RIM` 0.31 | `keycast-caps.ts` | The flat part of the top. The shader uses the same two numbers to find the sign |
| `ROW` 1.42 | `keycast.tsx` | Height of a plate with its gap, in caps |
| Brightness 0.32 | `keycast-shaders.ts`, `keycast-caps.ts` | From this brightness of the plastic on, the sign is dark |
| `BEAT` 1/240 | `keycast.tsx` | The spring of a cap is stiff (1500). It is stepped at least this often, or it blows up on a slow screen |

## Consequences

- **Speed**, Intel UHD 630, 1920x1080, while the reel plays, old and new in turns, three rounds: both 60 fps. Script per frame 0.09 ms (old 0.05), graphics 1.7 ms (old none), garbage 3.3 KB (old 1.0). Nothing at rest. On a cold start the longest gap is 17 ms, three times out of three, the same as the old one.
- `capSize` starts at 80 instead of 34, because a solid needs some pixels to look like one. A long row shrinks to fit the width.
- `role` and text for screen readers: none, as before. The piece shows what the person just did, and saying it again would talk over the page.
