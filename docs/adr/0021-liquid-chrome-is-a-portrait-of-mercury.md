# 0021. Liquid Chrome is a portrait of mercury

- **Status:** Accepted
- **Date:** 2026-12-26
- **Applies to:** `components/registry/liquid-chrome/liquid-chrome.tsx`, `liquid-chrome-physics.ts`, `liquid-chrome-scene.ts`, `liquid-chrome-shaders.ts`

## Context

The old Liquid Chrome was a cluster of chrome balls in a black room beside a title. Its shader marched up to 96 steps through every pixel, and Windows needed 1.4 to 1.7 seconds to compile it. The balls melted into each other for ever, so nothing ever happened. The owner asked for hero templates that do not look like a copy of something better. The new one is a moment: a photographer wants one sharp picture of a pool of mercury, and the metal will not hold still.

Real mercury is heavy, it holds together, and it shows the whole room. So the piece needs movement that follows the laws of a drop, and a studio around it that is worth mirroring. All of it has to run on an integrated chip at 1920 x 1080.

It talks to WebGL2 itself ([ADR 0011](0011-raw-webgl-compiled-in-the-background.md)).

## Decision

**The metal is meshes on a distance field, not a march through the screen.** `liquid-chrome-physics.ts` knows the pool, up to four drops, their threads, rings and beads as numbers. The vertex shader pushes simple meshes (`MESHES`) onto the surface that these numbers describe. In the full program each pixel of the pool, the drops and the threads is then moved onto the exact surface in at most four steps, and its normal comes from the distance field. Taken from the corners of the mesh it showed steps in every thread. The beads and the small program of the first 3.2 seconds do take it from the mesh. The first version marched through the whole screen and was too slow.

**The studio is what you see.** Softboxes, black cards, one thin tube light, a photographer in a doorway, and the title of the page printed on a card. A picture of this room is painted once into a texture with blurred copies (`STUDIO_SIZE`, `STUDIO_LEVELS`), and the metal mirrors it, the other drops and the threads. No outline is drawn anywhere: the lights of the studio draw the edge.

**A small program shows first, the full one takes over in a calm moment.** Windows compiles the full metal in about two seconds, in the background. Until then a smaller program shows metal that does not mirror itself. An NVIDIA driver stops for 130 to 250 ms when the full one is used for the first time, and waiting longer does not help. So the change waits until the first drop hangs almost still (`FIRST_CALM`, 3.2 s after the first picture), and the mirrored metal fades in over 24 frames (`ECHO_FRAMES`). When a driver refuses the full program, the small one stays for good, also for the still pose. A refusal can come long after the first picture, so the drawing below must not take over then: it would lie behind the canvas.

**Firefox gets one fence and no small program.** It has no `KHR_parallel_shader_compile`. One fence stands behind the last program, the hero asks for it once per frame and draws nothing until it says yes. Then the full metal is ready and shows first. On a busy computer the old hero held the page there for 3.8 to 5.8 seconds in one piece. Now the longest frame is 0.3 to 0.43 seconds, and the metal shows after 3.3 to 8.2 seconds.

**The physics is rehearsed before the first picture.** `limberUp` lets one thread pinch and snap with a hand close by, and then puts everything back. The browser compiles a function for the values it has seen. Without the rehearsal the first real snap threw the compiled code away and left 9 to 13 KB of garbage per frame for about four seconds. It looks like dead code. It is not.

**Hand-written helpers in the hot path.** Results are written into arrays that already exist, `Math.max` and its friends are replaced by comparisons, and `pointermove` is a native listener. Tidied up, the same code makes three times the garbage per frame.

**What a hand can do.**

| Gesture | What happens |
|---|---|
| A mouse moves | The pool rises toward it and sends out one ring when it leaves. A thread close by clings to it and swings back. The view leans a little |
| A press or a drag on the metal | A drop is grabbed, its thread snaps in the hand, and it can be thrown. A pull on the pool draws a new drop out of it |
| A drag beside the metal | The table turns, and turns on when let go |
| The button | Every thread breaks, the drops fall, the pool bursts into beads, everything holds for one flash and runs together again |

**A phone keeps its scroll** ([ADR 0013](0013-a-finger-can-scroll-past-a-hero.md)). A finger or a pen pulls only after 10 px, and only when it goes more sideways than up or down (`FINGER_PULL_PX`), because the browser hands over one move before it takes the gesture away. On a `pointercancel`, or when a release gets lost, the table goes back to where the press found it. The price: on a phone a drop cannot be pulled straight up. An arrow key together with Alt, Ctrl, Cmd or Shift belongs to the browser, and so do the up and down keys with reduced motion, where they would change nothing.

**A still hero shows a posed moment**, second 8.4 of the show (`TABLEAU`): with reduced motion, when it is paused from the start, and with `morphSpeed` 0 from the start. `morphSpeed` 0 later on stops the show where it is. Turning reduced motion on in the middle of a fall fades to the pose, because a frozen splash is a broken picture.

**Whether the layout is wide is asked from the stylesheet** (`--wide`), not worked out a second time in the script. The two once disagreed in boxes that are almost square, and drops hung on the text.

**The text has its own room.** The drops hang where the real edge of the text ends (`besideText`), and beads land inside a fence that is measured from the text (`fenceOf`). The paragraph and the button lie above the film, so nothing is painted over the button on a phone. The title lies under it: a drop that somebody pulls over the title covers it.

**The size of the title is a guess that the page checks.** `fitTitle` starts from a table of letter widths (`LETTER_WIDTHS`), which is right for the first paint. Then the words are measured once in the real font, and the title gets smaller when a word is wider than the table says. Its height is what the text and the button leave free, with the text counted at 26 letters per line.

**The lines of a title follow its letters** (`leadingOf`). A plain title keeps 0.84. It gets 1.02 when a deep letter stands over another line or a capital in a later line carries a mark, and 1.2 for both. Arabic, Thai, Japanese and Korean get 1.14, Hindi and its neighbors 1.28, Burmese 1.54. Vietnamese gets 1.14 with a letter from U+1EA0 to U+1EFF and follows the rule for marked capitals otherwise. Scripts without spaces may break anywhere when the size is worked out.

**On a page that runs from right to left the stylesheet mirrors the film** ([ADR 0026](0026-a-hero-on-paper-and-on-a-page-that-turns.md)), so the scene knows one layout only. The title on the card in the studio is printed as its own mirror image there, or it would read backwards in the metal. The loop watches the film and not the root, and the film has one pixel of padding on such a page. That pixel makes its observer fire when the page turns, and the card is printed again. It looks like a leftover. It is not.

**On paper the hero is its words, black on white.** The button loses its plate, because its label had a contrast of 1.1 to 1 when backgrounds were printed too.

**A weak chip gets fewer pixels** (`createTempo` in `liquid-chrome-scene.ts`). The canvas never has more than 3.7 million pixels, so 2560 x 1440 is drawn exactly. After the first four seconds the hero watches rounds of 50 frames. When three rounds in a row take longer than 20 ms per frame, it draws as many pixels as would take 13 ms, never more than 2.4 million, and never fewer than 45 for every 100 CSS pixels. One round later it looks again. If that did not help, something else sets the pace, and the full size comes back. When the smaller picture has then run smoothly for four rounds (under 18 ms per frame), the full size is tried again, twice at most. Four smooth rounds at the full size clear that count. So a strong computer that is busy now and then gets its sharp picture back, and a chip that is really weak ends with fewer pixels. One hole is left: when three busy moments follow each other within a few seconds, so that the second and the third fall into the two tries, a strong computer keeps fewer pixels too, until its box grows. When the box grows to more than one and a half times its pixels, the watch starts again. Two rounds were not enough: a stutter of 1.5 seconds at 30 frames per second made the metal soft for good.

**No WebGL, still a picture.** `StandIn` is a drawing of the pose in SVG. It shows when the context is refused or lost, or when any program but the full metal does not link, and never while the metal is being made.

## Numbers that belong together

| What | Where | Goes with |
|---|---|---|
| 412, the attempt in the text | `subtitle` in `liquid-chrome.tsx` | `SEED` in `liquid-chrome-physics.ts` |
| 8.4 s (`TABLEAU`) | `liquid-chrome-physics.ts` | The drawing in `StandIn`, which shows the same pose |
| `MAX_DROPS`, `MAX_RINGS`, `MAX_BEADS` | `liquid-chrome-physics.ts` | The arrays in `liquid-chrome-shaders.ts`, which imports them |
| 10.3 s for the picture on the catalog card | `scripts/posters/takes.ts` | The big thread, which snaps at about 11.05 s |

## Consequences

- `ogl` is gone and there is no package to install besides `clsx` and `tailwind-merge`. The script without React grew from 19 to 39 KB (gzip).
- `quality` is gone, because nothing is marched any more. An old link that carries it still works, and the value is ignored. All other props kept their name and their range. `chromeColor`, `accentColor` and `backgroundColor` have new defaults, so a link without them shows the bright studio. `ctaHref` and `metalLabel` are new props without a control.
- `accentColor` is now one thin line of light on the metal and the ring around the button. It is a quiet control.
- One frame at 1920 x 1080 costs a UHD 630 about 10 ms at rest and 14 in a drag, of the 16.7 it has. The old scene needed 21.
- On a first visit the metal shows after about half a second, the text at once. On an NVIDIA card the picture stood still once in three of five visits, for 0.15 to 0.17 seconds, about 3.5 seconds after it appeared, where almost nothing moves. The old scene held the page for 2.7 to 2.9 seconds on a UHD 630 and for 3.6 to 3.9 on an NVIDIA card, before anything showed.
- With reduced motion a first visitor sees the text at once and the metal after 1.1 to 3.2 seconds, because only the full program draws the pose. Then the loop sleeps.
- It is a lot of source for one hero: four files with about 3,500 lines.
- When the graphics context is lost in the first seconds, while Windows still compiles, the page stands still until the compiler is done. Measured in Chrome: 2.3 to 3.6 seconds.
- When the window moves to a screen with another pixel density, the canvas keeps its old size until its box changes. The shared loop hook measures that way for every piece.
- On a phone with a room color between #777777 and #7a7a7a, or with #8b5cf6, the darkest spot behind the paragraph has a contrast of 4.37 to 4.50.
- In boxes under 320 px of height the button can still be cut off.
- A browser without `:dir()` (before Chrome 120 and Safari 16.4) does not mirror the film. On a page that runs from right to left it still mirrors the pointer and the letters on the card, so both are the wrong way round there.
- With `morphSpeed` 0 the hero still draws every frame, because a hand can still move the metal.
