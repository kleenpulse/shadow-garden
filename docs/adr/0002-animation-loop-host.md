# 0002. The animation loop host

- **Status:** Accepted
- **Date:** 2026-11-28
- **Applies to:** `hooks/use-animation-loop.ts`, every catalog entry that ships it as a `role: "hook"` variant

## Context

Canvas, WebGL and rAF components used to each write their own frame loop, ResizeObserver, pixel-ratio handling and teardown, and each got some of it wrong: loops that kept running after unmount, canvases that went blank on resize while paused, and a jump in the simulation when a background tab came back. `useAnimationLoop` is the one host for all of that. The component keeps the animation body (shader, physics, draw calls).

## Decision

**What the hook owns:** `requestAnimationFrame` start and halt, the ResizeObserver, `devicePixelRatio`, the resize debounce, teardown and, when the caller asks for it, the rest while off screen. It guarantees at most one live frame request, a repaint on resize even while halted, an observer on the container (the `target` element, never `window`), a fresh `devicePixelRatio` read on every resize, and nothing that starts again after unmount.

**Callers decide when to halt,** because the rule differs per component. Three things stop the loop:

- the `halted` boolean: `halted: paused`, `halted: paused || reducedMotion`, `halted: speed <= 0`;
- a `false` from `onFrame`, to decide inside the frame;
- `haltOffscreen: true`, which rests the loop while the target is off screen.

**`haltOffscreen` is opt-in** (added 2026-12-24). An IntersectionObserver on the target, with a margin of 64 px so that the loop is back just before the edge shows, stops the loop after its next frame and starts it again on entry. The margin counts for the page only: inside a nested scroll container the loop comes back when the edge shows. What a caller has to know:

- Entry wakes only a loop that this rest stopped. A loop that finished (`onFrame` returned `false`), that was stopped by hand, or that is `halted` stays as it is.
- Only `dt` freezes. `elapsed` keeps counting while the loop rests, as it does while the loop is halted. Anything that must not play while nobody looks, such as an entrance, adds up `dt`. An entrance of 700 ms timed on `elapsed` is over before a visitor scrolls to it.
- `paint()` and a resize still draw their one frame while the target is off screen.
- A component that polls inside `onFrame`, for example until its shaders are compiled, does not poll while it rests. A component that mounts below the fold draws two frames, rests, and goes on when it is scrolled into view. So a compile must never be called a failure because of time on the wall clock.
- The option can be switched while the component is mounted, like the others. The observer is made again when `deps` change, because a rebuild may bring a new target element. Left on the old element, it would report that element's removal and put the loop to rest in plain view.
- Only the loop of the hook rests. A timer does not, so a value that is sampled at a fixed rate is sampled in the frame from `dt`, never with `setInterval` (Dot Field and Cinders did that 50 times a second, in view or not). An endless `motion` animation beside the loop does not rest either: with `scale` or `x` it asks for a frame on the main thread all the time, with `opacity` and a `transform` string the browser's compositor runs it. Ledger's status dot and Stream's shimmer are the examples.

**In the catalog, resting is the rule.** The option is off by default in the hook, because the hook also lives in other people's projects, but every catalog entry decides. `check:registry` (`loop-rests-off-screen`) fails on a `useAnimationLoop` call that has an `onFrame` and no `haltOffscreen`, or with a literal `false`, unless `STAYS_AWAKE` in `lib/registry/stays-awake.ts` names the entry with a reason. Copy for Agent hands the same reason to the agent, so that nobody halts the loop of Intro Animation while a page waits for it. On 2026-12-24, 88 entries ship the hook:

- 72 rest, two of them under a condition. Stream rests only while it replays in a loop (`haltOffscreen: autoReplay`): an answer that is written once goes on, so that it is complete when the reader comes back. Lens rests only while it is bounded (`haltOffscreen: bounded`): without bounds its glass is fixed to the window, so it is still in view when the element that the loop watches has left.
- 6 rest through an observer of their own that is older than the option: Grainient, Aurora, Shadowflame, Light Rays, Side Rays and Physics Engine.
- 4 stay awake because something goes on or waits while they are out of view: Live Activity, Timeline Scrubber, Keycast and Intro Animation.
- 5 run only for a moment and then stop by themselves: Infinite Canvas, Kanban, Tear, Prism Sweep and the numbers in Visualizer.
- Data Grid uses the hook only to measure its size.

**The halt signal is a literal `false`.** Returning nothing from `onFrame` means keep going. When the draw call sits behind a ref, never write `drawRef.current?.(dt) ?? false`: when the ref is set the call returns `undefined`, `undefined ?? false` is `false`, and the component freezes after one frame. This happened to 19 entries once. Write `drawRef.current ? drawRef.current(dt) : false`. The `no-nullish-halt` rule in `scripts/registry/rules.ts` fails the registry check on both the `??` and `||` forms.

**Metrics:** `width` and `height` are CSS pixels. `dpr` is the ratio actually used after the cap, not `window.devicePixelRatio`. `bufferWidth` and `bufferHeight` are backing-store pixels.

**`dpr` is a cap, not a value.** `"auto"` caps at 2. It is read again on every resize, so moving a window to another monitor stays sharp.

**`dt` is clamped to `MAX_DT = 1 / 15` seconds,** so a tab that was in the background does not jump the simulation forward when it comes back. `start()` also resets the last timestamp, so there is no `dt` spike across a pause.

**Halt after drawing.** The frame that sees `halted` (or a `false` verdict) still draws first and then stops. A resize while halted therefore leaves a painted frame on screen, not a cleared buffer. `paint()` renders exactly one frame even while halted, and is what a resize calls.

**Unmount is checked inside each frame,** not only when the frame is cancelled: a frame requested from an image load or a timer can land after unmount.

**Halting needs no effect; un-halting does.** The running frame reads `halted` from the options ref and stops itself. A separate effect calls `start()` when `halted` turns false.

**Options live in a ref.** The setup effect depends on `deps` (default `[]`), so an inline options object does not rebuild the runtime on every render. That is why the setup effect carries `eslint-disable-next-line react-hooks/exhaustive-deps` with a reason.

**`onDispose` runs once, before the GL context is lost,** so callers can still free GPU resources in it. Then the hook calls `WEBGL_lose_context` on whatever `gl()` returns.

**`running` is a getter** on a memoized handle, so callers see live state without the handle changing identity between renders.

## Consequences

- Raw `requestAnimationFrame` or `new ResizeObserver` inside `components/registry/` fails `check:registry` unless the slug is in `NOT_A_LOOP` with a reason.
- `bun run verify:loop <slug…>` is the only check that sees a canvas really moving. Run it after any change here. A component without a canvas is judged by its DOM mutations, and the check waits up to 6 s for them, because such a component may be quiet for a while: Stream does nothing for 2.6 s after its last word. A frozen loop has none after 6 s either. A stage that the browser moves by itself makes no mutations at all: Depth Stage rests its loop and leaves the sway to CSS ([0019](0019-depth-stage-bakes-its-light.md)). So the check also looks at everything that a running animation can move (`transform`, `translate`, `rotate`, `scale`), and it counts what stands somewhere else two seconds later. Then the pause has to stop every one of those animations. A blinking caret does not count, and an animation that runs without moving anything does not either.
- The hook ships to customers, so a change here is a change to every entry that declares it as a variant.
