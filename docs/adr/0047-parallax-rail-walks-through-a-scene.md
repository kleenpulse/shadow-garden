# 0047. Parallax Rail walks through a scene

- **Status:** Accepted
- **Date:** 2026-12-31
- **Applies to:** `components/registry/parallax-rail/parallax-rail.tsx`, `parallax-rail-preview.tsx`, `parallax-rail-preview-lamp.tsx`, `parallax-rail-preview-woods.tsx`

## Context

The first Parallax Rail put its planes under each other: a row of diamonds, a ruler, and a row of cards with borders. They moved at slightly different speeds in an empty section. Nothing ever passed behind anything else, so nobody saw depth, and that was the whole idea of the piece.

With reduced motion the rail stood still at its start. The section was still several screens long, and the cards after the first screen could not be reached at all.

## Decision

**The planes lie behind each other and fill the section.** `layers` goes from the back to the front, and the last one is the content. `near` is one more plane in front of it. What makes depth is that one thing hides another and that the farther one moves less, and both need the same place on the screen.

**Every plane is exactly as wide as its pace needs:** `100% + way × rate`. Scenery that fills its plane (`size-full`) reaches both edges at the start and at the end, for every value of `travel` and `depthSpread`. Nobody has to do that sum.

**`planes` counts from the front.** The old one counted from the back, so the slider took the content away first.

**The scroll position is the only truth.** A finger that goes sideways, a trackpad and the Tab key all scroll the page by the matching number of pixels (`push`), and the rail follows the scroll. So there is never a second position to keep in step, and the scroll bar, the End key and "back" always agree with the picture. Parts of a pixel are carried over (`rest`), because a browser may drop them.

**Up and down belongs to the page, sideways to the rail** (`touch-pan-y`). The speed of the finger is kept in the swipe and becomes a throw only when the finger lets go. In the first draft it was applied at once, and the rail ran 444 px under a finger that moved 240. At both ends a sideways wheel is given back to the browser.

**A push never leaves the section.** A swipe, a throw and a sideways wheel scroll the page, and a page goes on where the rail ends. Without an end in `push`, a throw near the last lantern carried the whole section out of the window, 842 px too far. The demo cannot show this, because there the end of the rail is also the end of its scroll box.

**Out of view the rail does not glide.** After a jump past the section (a menu link, the End key) it is placed at once, with a speed of 0. Otherwise it would still stand at its old place, and rush through the whole scene in front of whoever scrolls back to it. The same goes for a jump from outside into the middle of it.

**The position is read in the scroll event, not in the frame.** Both work, but something else may have written styles earlier in the same frame, such as the lanterns of the demo. Reading a position then forces the browser to compute all styles twice.

**It eases by a share per second** (`1 - e^(-0.4 · damping · dt)`), not with a spring. It cannot overshoot the scroll, and it looks the same at 60 and at 15 frames per second.

**A new width keeps the place, a new height jumps.** When only the width changes, the rail is still at the same share of its way, so it simply goes on. When the height changes, the browser keeps the scroll position in pixels, the share is another one, and gliding there would look like a scroll that nobody made.

**It hears a page that turns while it is open.** A language switch sets `dir` and changes no size, so nothing was measured again. The rail kept the side it had seen before and stood outside of the window until the next change of size. The box around the content therefore has one pixel of padding on a right-to-left page (`[&:dir(rtl)]:pb-px`), and the loop watches it (`resizesWith`), as in [ADR 0026](0026-a-hero-on-paper-and-on-a-page-that-turns.md). Nothing moves by it, because nothing in that box is in the flow. It looks like a leftover. It is not. A page that turns by CSS alone, or whose build replaces `:dir()`, is heard with the next scroll. With reduced motion the row is a scroll box of the browser, which goes back to its start when the direction changes, like every other scroll box.

**The section has a length of its own.** Without a height class it is as high as the window plus the way of the rail, one pixel down for one pixel sideways. A height class wins, because it comes later in `cn`. The brief says to give one, because the length is known only after the script has measured.

**With reduced motion it is a plain row.** The section is one screen high and is not pinned, the rail scrolls by itself, and `onTravel` follows that scroll. The plane in front is left out: in a still picture it would hide what stands behind it for good. The row keeps its width to itself (`contain-inline-size`), or it would push a grid or flex cell to the width of the whole rail.

**The section clips, it does not hide** (`overflow-clip`). A box with `overflow-hidden` can still be scrolled by the browser, and does so when a link outside of the picture gets the focus. The rail would then be moved twice.

**The demo is a forest path at night, and a foggy day in the light theme.** Seven lanterns hang from a wire between posts, in front of a wood, hills with a castle, mountains and a moon, and one tall pine goes by in front. It is drawn with SVG and gradients, with no picture file.

- The lanterns are pendulums. `onTravel` gives them the speed of the rail, and a change of speed pushes them. They are stepped at least 120 times a second.
- A lantern lights up when most of it is in view.
- **The planes appear one per frame.** All at once, the first visit stopped the picture for 317 to 367 ms on the Intel UHD 630. One after another it stops for 50 to 83 ms on a quiet machine.
- The long drawings are cut into strips of 600 units, so the browser only paints what is near the window. Opacity sits in the paint of a shape and not on the element, and gradients have the same number of stops where they can. Each of these saves the graphics chip a program at the first visit.

## Numbers that belong together

| What | Where | Goes with |
|---|---|---|
| `1 + depthSpread × 0.7` | `parallax-rail.tsx`, `parallax-rail-preview.tsx` | Pace of the plane in front. The demo needs it to place the pine in the middle of the way |
| `PLANES`, 6 | `parallax-rail-preview.tsx` | Five layers and the plane in front, for appearing one after another |
| `LONG`, 5400 | `parallax-rail-preview-woods.tsx` | Length of a drawing at a height of 600. Enough for `travel` 2 on a phone. Above that the grass is drawn twice |
| `DEEP`, 300 | `parallax-rail-preview-woods.tsx` | How far the land goes on below the picture. The largest `railGap`, 64, lifts the last of four planes by 256 px |

## Consequences

- **Speed**, measured on an Intel UHD 630 while the wheel turns, old against new in turns, two rounds each. The scene holds the same pace as the three rows did: 59.3 to 60 frames per second at 1920x1080 and at 1280x720 (old: 59.7 to 60). The script got lighter, 0.11 to 0.13 ms per frame (p95 at most 0.23 ms) instead of 0.14 to 0.23 ms (p95 up to 0.51 ms), and so did the garbage, 2.6 KB per frame instead of 3.6 KB. The browser has more to do for the bigger pictures: the whole main thread takes 1.6 to 1.75 ms per frame instead of 0.6 to 0.85 ms.
- The first visit has a longest gap of 67 ms on a quiet machine and 100 ms on a busy one (medians of three cold starts at 1920x1080; the old one 17 and 33 ms), because the scene is a picture and the old one was a few words.
- It needs no `motion` anymore.
- Whoever used the old one with rows under each other sees them behind each other after copying the new file. Rows that belong under each other go into one layer now.
