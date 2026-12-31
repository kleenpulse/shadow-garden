# 0002. The animation loop host

- **Status:** Accepted
- **Date:** 2026-11-28
- **Applies to:** `hooks/use-animation-loop.ts`, every catalog entry that ships it as a `role: "hook"` variant

## Context

Canvas, WebGL and rAF components used to each write their own frame loop, ResizeObserver, pixel-ratio handling and teardown, and each got some of it wrong: loops that kept running after unmount, canvases that went blank on resize while paused, and a jump in the simulation when a background tab came back. `useAnimationLoop` is the one host for all of that. The component keeps the animation body (shader, physics, draw calls).

## Decision

**What the hook owns:** `requestAnimationFrame` start and halt, the ResizeObserver, `devicePixelRatio`, the resize debounce, teardown and, when the caller asks for it, the rest while off screen. It guarantees at most one live frame request, a repaint on resize before the browser paints, even while halted, an observer on the container (the `target` element, never `window`), a fresh `devicePixelRatio` read on every resize, a canvas that is as sharp as its box on the screen, and nothing that starts again after unmount.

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

- 73 rest, two of them under a condition. Stream rests only while it replays in a loop (`haltOffscreen: autoReplay`): an answer that is written once goes on, so that it is complete when the reader comes back. Lens rests only while it is bounded (`haltOffscreen: bounded`): without bounds its glass is fixed to the window, so it is still in view when the element that the loop watches has left.
- 6 rest through an observer of their own that is older than the option: Grainient, Aurora, Shadowflame, Light Rays, Side Rays and Physics Engine.
- 3 stay awake because something goes on or waits while they are out of view: Live Activity, Timeline Scrubber and Intro Animation.
- 5 run only for a moment and then stop by themselves: Infinite Canvas, Kanban, Tear, Prism Sweep and the numbers in Visualizer.
- Data Grid uses the hook only to measure its size.

**The halt signal is a literal `false`.** Returning nothing from `onFrame` means keep going. When the draw call sits behind a ref, never write `drawRef.current?.(dt) ?? false`: when the ref is set the call returns `undefined`, `undefined ?? false` is `false`, and the component freezes after one frame. This happened to 19 entries once. Write `drawRef.current ? drawRef.current(dt) : false`. The `no-nullish-halt` rule in `scripts/registry/rules.ts` fails the registry check on both the `??` and `||` forms.

**Metrics:** `width` and `height` are CSS pixels. `dpr` is the ratio actually used after the cap, not `window.devicePixelRatio`. `bufferWidth` and `bufferHeight` are backing-store pixels.

**`dpr` is a cap, not a value.** `"auto"` caps at 2. It is read again on every resize. A move to another monitor or a page zoom can change the density and leave a box of a fixed size as it is, and then no ResizeObserver speaks. So the hook also listens to `matchMedia("(resolution: …dppx)")` for the density of the moment, and asks again for the new one after each change (added 2026-12-30).

**The box is looked at again while something changes** (added 2026-12-30). `width` and `height` are the size on the screen, after the transforms of every parent, because pointer code divides by them. But a transform is no layout, so no observer hears it. A canvas in a card that came in from `scale(0.95)` stayed 5 % too small for good, and one in a dialog that opened from `scale(0)` never started. No event tells the end of it either: `transitionend` of a parent does not reach the child, and `element.animate`, which `motion` uses, fires nothing on the element's children. So the hook looks: after the mount, after every resize and after a change of density it reads the box every 100 ms until it has stood still for two seconds. Standing still means that width and height change by less than a thousandth of a pixel from one look to the next, so a card that breathes counts as moving, and so does a picture that creeps larger by half a pixel per second.

What a look does depends on whether the box stands at its natural size. That is `offsetWidth` by `offsetHeight`, which no transform changes. They are rounded, so one pixel of difference is allowed. CSS `zoom` on a parent counts as a scale. A box that stands still scaled or turned is looked at twice a second for as long as that lasts, also while the piece is paused, at rest or off screen. That is on purpose: a section that waits at 90 % until somebody scrolls to it is sharp about 0.3 seconds after it has come in. The rules of a look:

- **A canvas with too few pixels gets them soon:** the first time after a rest of 0.2 seconds, later after a rest of 0.5 seconds. The longer rest keeps the hook from following a parent that stops for a moment at every beat.
- **A canvas gives pixels back only at its natural size:** the first time after 0.2 seconds, later after two seconds, and with that the looks end. While the box is scaled, too many pixels do no harm, because the picture is as sharp as with the exact number. Taking them away would do harm: a slide that waits at 85 % would be soft when its turn comes, and a dialog that closes to `scale(0)` would be empty when it opens again.
- **A turn alone is not followed.** `getBoundingClientRect` gives the upright box around a turned one, so a card that leans by 6 degrees would get a canvas of the wrong shape. A turned, skewed or tilted box gets the pixels of its upright box only when that is the smaller fault: when the canvas is further from the right size than the upright box is from the right shape, as in a dialog that opens from `scale(0)` and ends leaning. The picture is then out of shape, most of all in a long, thin box, until the box has stood straight at its natural size for two seconds.
- **A scaled box with more than twice the area of the window is not followed.** A zoom through a hero would ask for a canvas of more than a hundred megapixels.

What a caller has to know:

- No parent can resize a piece again and again. While the box is scaled the canvas can only grow, and at the natural size the looks end. A parent that swings between two sizes for ever costs two resizes at most. That is about transforms: where the box itself changes its size as well, every such change starts the looks anew and can bring further calls after it.
- When a parent has stood at its natural size for two seconds, what it does later is not followed, because nobody looks any more. So `hover:scale-105` on a card does not resize the canvas. Two resizes for every hover would make some pieces start over each time: Physics Engine drops its bodies again, and Circuit loses the pulses that are under way. The canvas is stretched by 5 % while the mouse is there, as before. Two cards are an exception, because the hook is looking at them: one that is hovered in the two seconds after its mount or after a resize, and one that stands in a scaled parent. The first hover gives their canvas the pixels of the larger size.
- One case is softer than it was before the looks: a box that is mounted larger than its natural size, comes to rest there for two seconds and grows again after that. A carousel slide that starts active at 110 % and waits at 100 % is the example. Before, it kept the pixels of the mount for good. Now it gives them back at its natural size, and when it is active again nobody looks any more, so it is as soft as its neighbors that were mounted at 100 %. That is the price for an entrance from 110 %, which is far more common, and which left a component with a wrong `width` and `height` for good.
- A component whose parent comes in scaled gets one more `onResize`, a moment after the parent has come to rest, and one for each stop on the way that lasts half a second. It is the call that a real change of size would give it. So a component that starts over on a new size starts over then as well: Pathfinder carves a new maze and Physics Engine drops its bodies again.
- A component is not told when its box stands smaller than its canvas. `width` and `height` stay those of the last `onResize`, as before. Code that needs the box of the moment, for a pointer for example, reads `getBoundingClientRect()` in the event.
- A real change of size is heard at once, also inside a scaled parent, and gives the size on the screen of that moment, as before.
- A page where nothing is scaled gets no call that it did not get before.
- A look leaves a pending debounce alone. A component with `resizeDebounceMs` waits for the end of a drag, and a look would tell it the new size too early and then a second time.
- A look reads the box in a timer (`getBoundingClientRect`, `offsetWidth`, `offsetHeight`). It draws nothing and asks for no frame. At the natural size there are none after two seconds. A box that stands still scaled gets two a second, and one in a parent that never stops moving gets ten.

**A new size is drawn before the browser paints it** (added 2026-12-31). A ResizeObserver speaks after the draw of a frame and before its paint. A component that sets `canvas.width` in `onResize` empties its canvas at that moment, and the next draw used to come one frame later. So the browser painted an empty canvas: for one frame after a single change of size, and for as long as somebody dragged the edge of a window. 17 entries showed that on main. Now the hook does three things:

1. **It draws in the observer.** Right after `onResize` it runs `onFrame` once more, in the same turn and before the paint.
2. **While the box is on the move it looks before it draws.** For 12 frames after a change of size the loop reads the box at the start of its turn. When the size is new, `onResize` and one draw follow at once, and the observer finds nothing left to do in that frame. So only the first step of a drag costs a second draw. To read the box, the browser has to lay out the page a little earlier in the frame, which it does in such a frame anyway. A component that sets the size of its canvas right before it draws, as the heroes do, then causes a second, small layout in the same frame, because its canvas has the new size one frame sooner than before. That is 0.2 to 1 ms of the main thread per frame of a drag, and no difference on the chip (Intel UHD 630). Outside of those 12 frames, and of the first turn (point 3), the loop never reads it. It compares whole numbers (`offsetWidth`), so a step smaller than a CSS pixel can escape this look, for example on a screen with a scale of 150 %. The observer sees it, and that frame is drawn twice.
3. **The first turn after the mount measures before it draws.** A new ResizeObserver always reports once, in the first frame and after the turn of the loop. The first turn does what this report asks for, so the report finds nothing left to do. The first frame has one `onResize` and one draw, as it had before this change, but in the right order: the first picture is not emptied again. It calls `onResize` also when the box is still the one of the mount, because a component that builds its scene in an effect of its own, after the effect of the hook, hears its size there for the first time. Without this point the first frame would be drawn twice, and that is the moment in which a heavy scene has the least time. A debounced component leaves that `onResize` to its debounce. When something mounts a component in the middle of a frame (`flushSync` inside an animation frame or inside an observer), the report comes before the first turn, and the first draw joins that frame.

What a caller has to know:

- `dt` is 0 in that second draw, and in the draw of a loop that was halted, finished or off screen. A component does not divide by `dt` without a look at it, it does not take a `dt` of 0 for a pause, and it moves by `dt` and not by a fixed step per call. `now` never goes back.
- Every step of a drag is painted, so what `onResize` builds with random numbers keeps them. Plus Grid used to throw its dice again for each cross at each change of size. Nobody saw that while the canvas was empty.
- A script that sets the size in the same frame, but after the turn of the loop, is seen by the observer only. When that happens two frames in a row, the loop leaves its own draw out, because the observer draws a moment later. So it is one draw per frame there too. When the script stops, one frame has no draw. The next turn makes up for it and draws twice, each time with the time of one frame. So a component gets the same steps as without a drag, and never a longer one.
- A component that is halted, finished or off screen still draws once for a resize, as before, only sooner.
- A component whose drawing also depends on a second box, such as the words over a scene, names that box in `resizesWith`. One observer watches both, so there is one `onResize` and one draw, also when both change in the same frame. Hanami, Penumbra and Silvergrass used a second `useAnimationLoop` for it, which called `resize()` of the first. That works, but it measures the scene twice for each step of a drag, and it draws the scene twice when only the observers see the change. The hook looks for the second box when it mounts, as it does for `target`. A box that comes later needs an entry in `deps`, and that builds everything anew.
- A `resize()` or a `paint()` that the component calls itself is drawn by the next frame, as before. So a component that builds something new in `onResize` and asks for a `paint()` when it is ready draws twice: at once with what it has, and again with the result. Submerge and Prism Sweep do that while they are paused.
- A debounced resize and a look run in a timer, between two frames. The frame they ask for draws before the paint, so nothing changes there.

**How the order of events is tested** (added 2026-12-31). `bun run test:loop` plays the hook in a small page without a browser (`scripts/loop/`): tasks, animation frames, the rounds of the resize observers, the paint and timers, in the order in which a browser runs them. A test there takes a millisecond, so it can try what a trial in a browser cannot: the first frame after a mount of every kind, a drag by every kind of script at six frame rates, and 3,000 random runs with pauses, rests, a loop that is built anew and a component that leaves. It fails when a canvas is painted empty or with an old size, when a step of `dt` is lost, doubled or longer than its frame, when a second frame is asked for, and when a component that waits does not rest. On the hook before this change 143 of the 156 tests fail. The page draws nothing, so `verify:loop` stays the check for a real canvas.

**`dt` is clamped to `MAX_DT = 1 / 15` seconds,** so a tab that was in the background does not jump the simulation forward when it comes back. `start()` also resets the last timestamp, so there is no `dt` spike across a pause.

**Halt after drawing.** The frame that sees `halted` (or a `false` verdict) still draws first and then stops. A resize while halted therefore leaves a painted frame on screen, not a cleared buffer. `paint()` renders exactly one frame even while halted, and is what a resize calls.

**Unmount is checked inside each frame,** not only when the frame is cancelled: a frame requested from an image load or a timer can land after unmount.

**Halting needs no effect; un-halting does.** The running frame reads `halted` from the options ref and stops itself. A separate effect calls `start()` when `halted` turns false.

**Options live in a ref.** The setup effect depends on `deps` (default `[]`), so an inline options object does not rebuild the runtime on every render. That is why the setup effect carries `eslint-disable-next-line react-hooks/exhaustive-deps` with a reason.

**`onDispose` runs once, before the GL context is lost,** so callers can still free GPU resources in it. Then the hook calls `WEBGL_lose_context` on whatever `gl()` returns.

**`running` is a getter** on a memoized handle, so callers see live state without the handle changing identity between renders.

## Consequences

- Raw `requestAnimationFrame` or `new ResizeObserver` inside `components/registry/` fails `check:registry` unless the slug is in `NOT_A_LOOP` with a reason.
- `bun run verify:loop <slug…>` is the only check that sees a canvas really moving. Run it after any change here, together with `bun run test:loop`. A component without a canvas is judged by its DOM mutations, and the check waits up to 6 s for them, because such a component may be quiet for a while: Stream does nothing for 2.6 s after its last word. A frozen loop has none after 6 s either. A stage that the browser moves by itself makes no mutations at all: Depth Stage rests its loop and leaves the sway to CSS ([0019](0019-depth-stage-bakes-its-light.md)). So the check also looks at everything that a running animation can move (`transform`, `translate`, `rotate`, `scale`), and it counts what stands somewhere else two seconds later. Then the pause has to stop every one of those animations. A blinking caret does not count, and an animation that runs without moving anything does not either.
- The hook ships to customers, so a change here is a change to every entry that declares it as a variant.
