# 0002. The animation loop host

- **Status:** Accepted
- **Date:** 2026-11-28
- **Applies to:** `hooks/use-animation-loop.ts`, every catalog entry that ships it as a `role: "hook"` variant

## Context

Canvas, WebGL and rAF components used to each write their own frame loop, ResizeObserver, pixel-ratio handling and teardown, and each got some of it wrong: loops that kept running after unmount, canvases that went blank on resize while paused, and a jump in the simulation when a background tab came back. `useAnimationLoop` is the one host for all of that. The component keeps the animation body (shader, physics, draw calls).

## Decision

**What the hook owns:** `requestAnimationFrame` start and halt, the ResizeObserver, `devicePixelRatio`, the resize debounce and teardown. It guarantees at most one live frame request, a repaint on resize even while halted, an observer on the container (the `target` element, never `window`), a fresh `devicePixelRatio` read on every resize, and nothing that starts again after unmount.

**Callers decide when to halt** and pass one boolean, because the rule differs per component: `halted: paused`, `halted: paused || reducedMotion`, `halted: speed <= 0`, or `halted: false` with `onFrame` returning `false` to decide inside the frame.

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
- `bun run verify:loop <slug…>` is the only check that sees a canvas really moving. Run it after any change here.
- The hook ships to customers, so a change here is a change to every entry that declares it as a variant.
