# 0011. Raw WebGL2, compiled in the background

- **Status:** Accepted. The rule for new WebGL entries (last section) is a decision of the owner, 2026-12-24
- **Date:** 2026-12-24
- **Applies to:** `components/registry/kusanagi/kusanagi.tsx`, `components/registry/sky-lanterns/sky-lanterns.tsx`, every new entry that draws with WebGL, `lib/registry/types.ts` (`rawWebGL`), `lib/collections.ts`, `scripts/registry/webgl-use.ts`, `scripts/registry/rules.ts` (`raw-webgl-declared`), `components/shell/preview-stats/PreviewStatsCard.tsx`

## Context

Two things in `ogl` cannot be switched off from outside.

- Its `Program` reads the compile log and the link status right after it starts a compile. The main thread then waits until the driver is done. On an integrated Intel chip (UHD 630, Chrome on Windows, cold shader cache) Kusanagi froze the page for 0.8 seconds and Sky Lanterns for 0.4. Nothing scrolls in that time.
- It builds arrays, quaternions and maps in every frame: 10 to 15 KB of garbage at rest in these two.

Both scenes have three or four draw calls. They need very little from a library.

## Decision

Kusanagi and Sky Lanterns talk to WebGL2 themselves. `ogl` and `three` stay in the stack, and no other entry changes.

**Compile without waiting.** All programs are created, compiled and linked at once, and nothing is read from them. With `KHR_parallel_shader_compile` the frame loop asks each one for `COMPLETION_STATUS_KHR` once per frame and draws nothing while the answer is no. Only then does it read the link status and the uniform locations. A read before that brings the freeze back. Vertex inputs carry `layout(location = N)`, so buffers and vertex arrays can be made while the shaders still compile. Without the extension a fence stands in for it (next paragraph).

**Firefox has no such extension, in any version.** There the first read of a link status holds the page until the program is done, and the next program holds it again. On a first visit to Shard Orbit, with an empty shader cache, that came to 3.3 to 8.1 seconds in all, in pieces of up to 2.4. So a scene puts a fence behind its last `linkProgram` (`fenceSync`, then `flush`) and asks for its `SYNC_STATUS` once per frame. That question never waits, and once the answer is yes, the link status is there without a wait as well. The extension comes first and the fence only stands in for it. WebKit has both, and there a fence says yes long before a program is linked.

Two things to know about that fence, both measured with Firefox 155 (Playwright's build):

- **Hand over all programs, then wait once.** While the page draws nothing, Firefox looks at its fences only about once a second, so every wait ends 1 to 1.5 seconds late. Hanami hands over four programs at a time where the extension exists. With a wait for each batch it paid that price five times, so without the extension it hands over all of them. Shard Orbit has a fence behind each of its sixteen programs, all set in the first frames, and Firefox answers them together at the end. One single fence was not faster there.
- **Draw nothing to the canvas while you wait.** Even an empty `clear` makes the fence answer within a frame, but while a program is being built it holds the page until that program is done, which is the freeze the fence is there to avoid. Small first draws afterwards may keep their own fences: there the work itself keeps Firefox awake.

The price is that second. Six of the seven heroes show their first picture about as early as before, because the page no longer has to wait for itself. Shard Orbit, with the most to build, shows it 2 to 4 seconds later. Until then the words stand on the still picture, and the page stands still for 2.6 seconds in all instead of 6.0 (mean of six visits each). All of this was measured on Windows. Where a fence answers before a program is linked, as in WebKit, the first read waits as it did before.

**One heavy step per frame.** The compile is not the only work at the start. Kusanagi builds the sword, plants the field and reads the finished programs in three different frames. The loop hook reports a size right after it starts to watch, and a draw at that moment would be one more step in the first frame, so `onResize` draws only while the scene runs.

**Something to look at from the first moment.** The root has a CSS background made from the same color props as the scene. Its colors are mixed in JavaScript and written as plain `rgb()` (the next point says why). The canvas starts at `opacity: 0` and fades in with its first frame. The canvas itself fades, not a cover on top of it: a catalog card looks for a picture in the canvas and ends the canvas's own transition ([ADR 0008](0008-catalog-cards-wake-on-hover.md)), which it could not do with a cover. There is no fade under reduced motion.

**The page's own paint is part of the start.** The browser builds a shader for every new kind of gradient, blur or SVG filter in the page's CSS, one after another on its graphics thread, and the whole page stands still meanwhile. On a first visit that cost Kusanagi more than its own six shaders, which compile in the background. Two things made up most of it:

- *The film grain* was an SVG with `feTurbulence`, whose shader takes 150 ms on the same chip. The SVG is now painted once per page load into a small canvas with `willReadFrequently: true`, which the browser does without the graphics chip, and the picture of that canvas is the tile. It takes about 5 ms at pixel ratio 1 and 15 ms at ratio 2, and it is never made larger than that. The noise is the same: more than 99 percent of the pixels are within two steps of 255, and the others sit in three columns of the tile, where the two ways of painting round differently. If anything fails, the SVG itself is the tile. (A browser that protects against fingerprinting may hand back altered pixels without failing. That is still noise.)
- *Gradients in Oklab.* A color from `color-mix()`, or from a Tailwind class such as `text-white/60` that a gradient reads through `currentColor`, makes the browser mix the whole gradient in Oklab. That shader takes 25 to 48 ms, the one for plain `rgb()` colors 9 to 22.

**The show starts with the first frame.** The intro, the entrance of the text and every other clock start when the first frame is drawn, not on mount, so nothing plays behind a compile. A Kusanagi that starts paused skips its intro and shows the finished scene, because the first moment of that intro is only fog. The text enters at the first frame, when WebGL fails, or 1.5 seconds after mount, whichever comes first. A compile is never called a failure because of time: a component below the fold rests before its shaders are ready and asks again when it is scrolled into view ([ADR 0002](0002-animation-loop-host.md)).

**`halted` is false while the shaders compile.** A component that mounts paused would otherwise never paint.

**The canvas is made in the effect and appended.** React runs an effect twice in strict mode, and a canvas whose context was given up once stays dead.

**A lost context comes back.** `webglcontextlost` is prevented, hides the canvas without a transition and lets go of the engine at once. An engine that is kept draws one frame with dead handles when the context returns. `webglcontextrestored` builds a new engine, on the same canvas or on a new one. What the visitor did to the scene (camera, clock, cuts, lanterns) lives outside the engine, so it survives. A context that dies while the link status is read looks like a broken shader, so a link status of `false` counts only after a second look at `isContextLost()`.

**A page that is left starts over.** With Cache Components, Next keeps a page that the visitor leaves in React's `<Activity>`. Its state stays, its effects are cleaned up, and they run again when the visitor comes back. The clean-up throws the canvas away, so it also puts the start state back. Without that the new canvas is never faded in, and Back shows only the stand-in. A failed scene stays failed, or a broken shader would be built again without end.

**The stand-in turns where the lens turns.** Sky Lanterns has a wide lens for landscape and a taller one for portrait, and the horizon of its stand-in has to change at the same number. A container query cannot do that: `orientation` calls a square portrait, and Chrome compares `aspect-ratio` on whole pixels. `CSS_HORIZON` is a CSS formula that shares `LANDSCAPE_FROM` with the lens. The factor `1e6` in it lets one term win outright when the box counts as landscape. Whoever changes the field of view, the lens shift or the resting angle of the camera has to change its other numbers too.

**No garbage in a frame.** Colors are parsed and mixed when a prop changes. Uniform values live in typed arrays that exist once.

**`rawWebGL: true` in the registry.** The WebGL collection finds its members by package. An entry without `ogl` or `three` has no package that gives it away, so it says so itself, and `raw-webgl-declared` fails when the flag and the source disagree. Four entries were missing from that page before the rule existed.

## Consequences

- The camera matrix, the buffers and the draw state are written out in the component. That is more lines in the file and one npm package less to install.
- A read of `LINK_STATUS`, a uniform location or an info log before the completion status says yes freezes the page again, and only a cold shader cache shows it.
- Chrome compiles GLSL through the Direct3D compiler on Windows, which unrolls loops. A long march with noise inside it still takes seconds. It no longer blocks the page, but the picture comes late.
- On a first visit (a browser opened a second before, nothing in its shader cache) the page stands still for 0.07 to 0.10 seconds with Kusanagi and 0.12 to 0.13 with Sky Lanterns. With `ogl` it was 0.58 to 0.88 and 0.32 to 0.43. On an NVIDIA card Chrome paints the page with another engine (Graphite instead of Ganesh) and needs longer for it: 0.23 to 0.45 for Kusanagi and 0.27 to 0.38 for Sky Lanterns (0.55 to 1.12 and 0.40 to 0.55 with `ogl`). A browser that has painted the page before does not show the cost of its CSS, so measure the start in a fresh one.
- The grain tile is a picture in a style attribute, about 64 KB of text at pixel ratio 1 and 242 KB at ratio 2.
- While the browser builds its shaders, every question to the graphics process waits for all of them: a new context, `getParameter`, `readPixels`. The stats card of the shell asked for the name of the chip right after mount. On a first visit of the pages of Kusanagi, Waves and Split Flap the answer took 0.6 to 1.3 seconds on an NVIDIA card, and on Kusanagi's page up to 0.2 on the Intel chip. It asks only when the card is open now, because the name is not shown before, and on a calm page the answer usually takes 10 to 17 ms. A page without WebGL gains most from that (Split Flap: long tasks of 1.4 to 1.7 seconds in all, now 0.2 to 0.3). A component that opens a context of its own still waits in the same queue. Do not ask anything of this kind while a page starts.

## The rule for new entries

A new entry that draws with WebGL talks to WebGL2 itself, in the way described above, and sets `rawWebGL: true`. The owner decided this on 2026-12-24.

- What it gives: in a browser with the extension the page never stands still, the customer installs one package less, and a frame makes almost no garbage.
- What it costs: more lines in every component.
- `ogl` stays in the stack for the entries that already use it, and so does `three`. Moving those entries over is not part of this decision.
- The rule has no exception for a scene that would be easier with `three`. If one really needs it, ask the owner about that one.
