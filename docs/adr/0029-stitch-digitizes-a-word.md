# 0029. Stitch digitizes a word the way an embroidery machine does

- **Status:** Accepted
- **Date:** 2026-12-26
- **Applies to:** `components/registry/stitch/stitch.tsx`, `stitch-scene.ts`, `stitch-digitize.ts`, `stitch-strokes.ts`, `stitch-engine.ts`

## Context

Stitch is a new text component: a word sewn onto cloth, a needle that sews it, and a loose thread that takes it apart again. A texture of threads inside the letters would have been a weekend's work, and it looks like exactly that. In real satin stitch every thread runs across the stroke of a letter, so the light turns with the letter. That needs to know where the strokes are, for any text in any font.

It talks to WebGL2 itself ([ADR 0011](0011-raw-webgl-compiled-in-the-background.md)).

## Decision

**The strokes are found in the picture of the word.** The browser lays the text out as HTML, and `readLayout` reads where each letter stands. The word is drawn on a 2D canvas word by word, each word at the place that was read for it, so justified text and `word-spacing` fit. A whole line drawn from its first letter ran up to 2.6 px off at its end. The drawing is thinned to its bones, and the bones are joined to strokes (`stitch-strokes.ts`). Rows of thread are laid across each stroke. What no column covers is filled with satin along the seam that it grows out of. So it works with the customer's font, with Arabic and with script fonts, and it needs no table of letters. Letters that hang together at their natural distance stay one piece. Letters that touch only because of a tight `tracking` are sewn one by one.

**The place of a letter is read through the plane of its box.** Four `i` elements without a size stand at the corners of the film (`planeOf`), and every letter is mapped back through them. So a parent may be scaled, turned, skewed, mirrored or tilted, and the word can be measured in the middle of an entrance. While a parent is closed at scale 0 there is nothing to measure. The loop then asks once per frame and draws nothing, because no observer hears a transform.

**The font comes over as far as a 2D canvas knows it:** family, weight, style, tracking, width and small caps. It knows no font features and no variation settings, so the heading switches them off, and text and thread are the same. The heading also drops a `text-shadow` and a text stroke of the page, because both would be painted over the thread.

**The last letter is sewn twice in memory.** The first round shows where each column really ends. The second puts the column that ends lowest on the outer side last, because the loose thread hangs from there.

**The heading stays a heading.** The text is in the HTML, can be selected and is what a screen reader reads. The canvas lies behind it. When the text changes, the needle goes on from the first letter that is different, and everything after it is sewn again.

**The thread keeps its length.** It is a rope of 26 points that is stepped 240 times a second. After the steps of a frame its links are shortened once from the needle to the cloth and once back (`keepLength`), only while the needle or a hand holds it. Three details of that are easy to break:

- The correction moves the earlier position of a point too. If it does not, the correction turns into speed. The first version grew to 1e37 px and then to NaN, and the picture still looked right, because each frame was clamped.
- It does not run on a thread that hangs free. There it works against gravity in every frame, and the piece never comes to rest.
- When the thread is let go, it gets the length of its widest link times the number of links (`letGo`). With the shorter length all links snap together in one step, and the thread shoots back into the letter.

**A pull is measured by the way of the hand, not by time.** A press does nothing until the hand has moved 0.06 em (`FIRM_PULL`). A still hand stops the word from coming apart. No more than about 1,400 stitches a second pop (`POPS_A_SECOND`), so it feels the same at 60 and at 144 frames a second.

**The loose end is a slider.** It has a visible ring, arrow keys and Page Up and Page Down. The share that is still sewn goes straight to the element, at most four times a second and once at the end, so React does not render during a pull. The slider keeps its own click, so a pull inside a link does not open the link.

**A finger scrolls past it.** Up and down belongs to the page ([ADR 0013](0013-a-finger-can-scroll-past-a-hero.md)). Only the 44 px around the loose end take every direction (`touch-none`), because a thread hangs down and is pulled down. A finger or a pen carries the lamp after 8 px, and only when it goes more sideways than up or down.

**The cloth is drawn at exactly the pixels of the screen** (`onPixels`). A weave of 3 px per yarn loses 45 % of its contrast when the picture is stretched by a single pixel.

**A lost context and the end of the sewing are two different messages.** Before, a context that was lost while the needle sewed left the word without its slider for good. On a loss the engine lets go of its objects at once. When it did that after the restore, Chrome printed 23 warnings.

**Without WebGL the word is still thread on cloth.** Stripes in the color of the thread fill the letters, over a woven ground, both in CSS. The first paint is a flat color, because a gradient makes the browser build shaders for the page on a first visit. The gradients are only there when WebGL is not.

**Text under 20 px stays text.** A thread is never thinner than 1.5 to 2 px, so small letters cannot be sewn. Under 48 px the digitizer also counts how much of the ink lies in strokes that are thinner than one row of thread, and above 7 percent the text stays plain too. The mean width of a stroke cannot tell this: Georgia at 28 px breaks at 1.37 rows, and Mozilla Text 300 at 40 px is fine at 1.36. Such text takes the color of the thread when that has a contrast of 4.5 to 1 on the cloth, or else black or white.

**A weak chip gets fewer pixels, and only if that helps.** Two rounds of 50 frames above 20 ms make the picture smaller, to 45 % of the pixels at most. When a frame did not get a tenth shorter by it, all pixels come back for good. The exception is frames of 60 ms or more: they keep the smaller picture. After four quick rounds (under 18 ms) all pixels are tried again, at most twice, so a page that was only busy for a few seconds gets its sharp picture back. The verdict is forgotten when the box grows by half.

## Lines that look useless and are not

| Line | Why it stays |
|---|---|
| The empty `i` elements in the film | `planeOf` measures them, and the pointer uses the first and the third |
| `[&:dir(rtl)]:p-px` on the film | It lets the observer hear that the page has changed direction ([ADR 0026](0026-a-hero-on-paper-and-on-a-page-that-turns.md)) |
| `[overflow-wrap:anywhere]` instead of `wrap-anywhere` | The class needs Tailwind 4.1 ([ADR 0027](0027-shipped-source-works-in-every-tailwind-4.md)) |
| `text-wrap-style: balance` instead of `text-balance` | `whitespace-nowrap` in `className` keeps working |
| A second `useAnimationLoop` on the word that never runs | It hears a change of tracking, weight or alignment that leaves the box of the component alone |
| Letters drawn with a spacing of 0.01 px (`NO_LIGATURES`) | It keeps the browser from joining letters that are measured one by one |
| `WEBGL_provoking_vertex` set to the first vertex | It saves compile time on Direct3D |

## Consequences

- It is a lot of source for one word: five files with about 3,240 lines, 40 KB compressed.
- Each word holds one WebGL context, and a browser keeps about 16. The description says so.
- The ground is always cloth. There is no transparent version, so it cannot sit on a photograph of a shirt.
- In a letter that is one single stroke, such as U or S, the loose thread leaves at the end of that stroke. In Arabic it can hang from the dots of the last letter.
- A letter that changes at the front of the text takes the whole word away for about 1.6 seconds.
- A box of fixed size that moves to a screen of another density keeps its canvas until its size changes.
- When the text changes, the slider leaves the page for a moment, and a focus on it is lost.
- Hyphens that the browser adds by itself have no letter in the text, so they are not sewn.
- At rest nothing is drawn: about 8 seconds after the last stitch when `drift` is 0, else after the lamp has made its two rounds.
- When a browser that has never seen it finds no WebGL, or a shader that does not link, the change to the drawn version costs one long frame of 0.4 to 0.9 seconds.
- The agent brief explains `text`, `className`, `as`, `onSewn`, `threadLabel` and `formatProgress` in `prompts/stitch.md`, because they are not in the props table.
