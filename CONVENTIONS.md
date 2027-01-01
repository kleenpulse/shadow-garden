# Conventions

The rules that keep the catalog consistent. Most of them exist because the bug they prevent already happened once. For project structure and the PR flow, see [CONTRIBUTING.md](CONTRIBUTING.md).

## Stack — fixed, don't swap

- Next.js 16 App Router with Cache Components / PPR **on**. React 19. TypeScript strict. Bun.
- Tailwind v4 CSS-first — **no config file**; all tokens live in `app/globals.css`.
- nuqs (tuned control values in the URL), Shiki (server-side highlight), Zustand (chrome UI state), motion/react, gsap, ogl (only for the entries that already use it, see [WebGL](#webgl)), cmdk, react-colorful, next-themes, shadcn/Radix.
- `cn` from `lib/utils.ts` (clsx + tailwind-merge).
- Anything that reads cookies or the URL (the Code panel, the live workspace via nuqs) **must** render inside `<Suspense>`, or the Cache Components build breaks ("uncached data outside Suspense").

## Design tokens — bench identity

The shell is a dark graphite instrument bench with one Amethyst accent. Figtree for headings and big text, Mozilla Text for body, labels and readouts. Code uses the system monospace. The shell stays chromatically quiet; the live previews supply the color.

- Semantic roles are runtime `--sg-*` CSS variables on `:root` (light) / `.dark` (dark), re-exposed to utilities via `@theme inline`. The static graphite ramp `--color-bench-*` stays in `@theme`.
- Style with the semantic utilities: `bg-surface` / `bg-panel` / `bg-raised`, `border-hairline`, `text-ink` / `-dim` / `-mute`, `text-accent`, `text-on-accent`.
- **Never** hardcode `bench-950`, white, or black on a themed surface — it breaks light mode.
- `.shiki-wrap` stays graphite in **both** themes. Shiki highlights with a dark theme, so its tokens are only legible on dark; don't make the code surface theme-aware.
- Full keyboard access on the sidebar and every control.

## shadcn — never run `shadcn init`

`shadcn init` injects a rival `--color-accent` and a duplicate `@custom-variant dark` into `globals.css`, killing the purple accent. shadcn is already configured (`components.json`). To add a primitive, vendor its source into `components/ui/` and restyle it to bench tokens (`bg-panel`, `border-hairline`, `text-ink`, amethyst `focus:bg-accent/15`). Reference: `components/ui/select.tsx`.

## Icons — one package, ever

`lucide-react` is the only icon dependency permitted in `package.json` or in any registry entry's `dependencies` array. That array is customer-facing install instructions — a second icon library bills every user for a package they need one glyph from.

Two kinds of glyph are authored in-repo instead of imported:

- **Brand marks** lucide refuses to ship (it dropped brand logos in v1.0.1).
- **Glyphs whose geometry has to animate** — a lucide icon is a frozen `d` string, and a state morph needs the shape split into parts that transform independently.

Both live in `components/icons/<name>.tsx` as a `forwardRef` SVG on lucide's grid: `viewBox="0 0 24 24"`, `width={24} height={24}`, `stroke="currentColor"`, `strokeWidth={2}`, round cap/join — never the artwork's native dimensions, which paint at full size before CSS lands. An animated glyph stays **one** component driven by one boolean prop: never crossfade two lucide icons, never interpolate mismatched `d` strings, never add a morph plugin. References: `components/icons/github.tsx` (brand), `components/icons/cook-book.tsx` (animated).

## The registry contract

- The finished piece decides its category, not the plan ([ADR 0063](docs/adr/0063-a-piece-that-brings-words-is-a-hero.md)). A background stands alone, also in its demo. A piece that keeps a place for words is a hero. `check:registry` (`background-stands-alone`) fails on a heading in a background.
- Each tunable prop is one `PropSchema` in the component's entry under `lib/registry/categories/<category>.ts`. It drives **both** the Controls panel and the Props API table — props docs are never written twice.
- An entry's `dependencies` array is the **transitive import closure of every declared variant**, not the component file's own imports. A shipped file that imports `@/lib/utils` or a sibling must declare that file as a variant too (`role: "util"` / `"peer"`), and the peer's own packages (`clsx`, `tailwind-merge`) are the host entry's to declare. Previews are outside the closure by design — a package only the preview imports is over-declaration and fails `check:registry`.
- Shipped source works in **every version of Tailwind 4** ([ADR 0027](docs/adr/0027-shipped-source-works-in-every-tailwind-4.md)). `@container-size`, `wrap-break-word`, `bg-size-[…]` and `col-1` came with 4.1 or later, and an older project drops such a class without a message. Write the property: `[container-type:size]`, `[overflow-wrap:break-word]`, `bg-[length:…]`, `col-[1]`. `check:registry` (`class-in-every-v4`) fails on a younger class. Previews are free to use them.
- Shipped source **builds in a new Vite project** ([ADR 0031](docs/adr/0031-shipped-source-builds-in-a-new-vite-project.md)). `check:customer` runs `tsc` over every shipped file with settings like those of such a project. So no `process.env` and no `NodeJS.Timeout`, nothing newer than ES2022 (`[...list].reverse()`, not `toReversed`), no name that nobody reads, and `import type` for a type. Previews are free.
- Anything served to a user of the showcase must be **shippable on its own**. `lib/utils.ts` ships behind every `cn` import, so shell-only helpers do not live in it (`displayName` sits in `lib/display-name.ts` for exactly this reason).
- Code carries no comments ([ADR 0001](docs/adr/0001-no-code-comments.md)). Write the "why" of a non-obvious choice as an ADR in [`docs/adr/`](docs/adr/README.md), and file a known hack as a `tech-debt` issue. `bun run lint` fails on a new comment; old ones are held in `eslint-suppressions.json` until their folder is cleared. Until the catalog is cleared, shipped source is also served with comments stripped (`lib/registry/strip-comments.ts`), so the Code tab, copy button, and AI prompt serve bare source. Tool directives (`eslint-*`, `@ts-*`, `prettier-ignore`) survive on purpose. If you touch the stripper, run `bun run check:strip`.
- Anything that varies by prop kind lives in `lib/registry/kinds.ts` (`KIND_TABLE`, keyed by `PropKind`). It stays free of React/nuqs so `scripts/registry/` can import it under plain `bun`. The two framework-bound tables (`CONTROLS` in `ControlsPanel.tsx`, `PARSERS` in `useTunedProps.ts`) are `satisfies`-checked `Record<PropKind, …>`, so a new kind is a compile error at all three tables, never a silent hole.
- Look at the preview on its real page in a window of 390 px, with a mouse and with a finger. A hint in the middle needs `text-center`, or its second line starts at the left. Cut off or squished there, it gets a taller stage (`TALLER_STAGE`) or a repair in its demo. Only if neither helps, it gets a row in `WIDE_ENOUGH`, and its page asks for a wider screen ([ADR 0066](docs/adr/0066-a-preview-that-needs-width-says-so.md)). Both tables are in `components/shell/workspace-layout.ts`, and `check:registry` (`stage-row`) fails on a row for a component that is gone.

## Catalog cards

- A card on the Components page shows a picture from `public/posters/` and mounts the real component only while the pointer is on it ([ADR 0008](docs/adr/0008-catalog-cards-wake-on-hover.md)).
- How a card behaves is one row in `lib/card-live.ts`: a demo for components that need a click, a drag, a scroll or typing, `pointer` for those that follow the pointer, and other prop values where the defaults look weak at that size.
- The live component sits in an `inert` layer under the link, so CSS `:hover` and focus styles do not show there. A hover effect that matters must run from pointer events.
- `data-page-only` in a preview hides an element on the card. Use it for instruction lines and Replay buttons.
- Demos send faked presses, and those reach the whole page. A menu in the shell that closes on a press outside it must return early when `event.isTrusted` is false, as `components/shell/LanguagePicker.tsx` does.
- A square card gives the component about 320 x 230 pixels, a wide one 650 x 230, a tall one 320 x 400 and a large one 650 x 400. The shape is one row in `lib/card-shape.ts` ([ADR 0009](docs/adr/0009-catalog-cards-come-in-four-shapes.md)).
- If the component is still too big, give its row a `stage` width, or use the `on-card:` variant in the preview (`h-72 on-card:h-56`). Neither changes the component's own page.
- A card has no border. A preview with the background of the page needs `on-card:bg-panel`, or the card has no visible edge in the dark theme.
- Scrolling must never wake a card. Only a pointer that really moves on it does.

## Animation loops

- Every animation component drives its loop through `hooks/use-animation-loop.ts` and ships the hook as a second variant with `role: "hook"`. Raw `requestAnimationFrame` / `new ResizeObserver` inside `components/registry/` fails `check:registry`.
- `onFrame` halts on a **literal `false`**; returning nothing means keep going. Never coalesce the draw call: `drawRef.current?.(dt) ?? false` reads as a null-guard but hands the host its halt signal on every successful frame, freezing the component after one. Write `drawRef.current ? drawRef.current(dt) : false`. The `no-nullish-halt` rule fails the build on both `??` and `||` forms.
- A canvas may get its new size in `onResize` or right before it is drawn. The hook always draws before the browser paints, so nobody sees the emptied canvas. `dt` can be 0 in that draw: never divide by it without a look, never take it for a pause, and move by `dt`, never by a fixed step per call (ADR 0002). Every step of a drag is painted, so random numbers that `onResize` uses are kept, not thrown again. When the drawing also depends on a second box, such as the words over a scene, name it in `resizesWith`: one observer then watches both, and no second loop is needed.
- A spring or a simulation that needs short steps splits each frame into equal ones: `const steps = dt > 0 ? Math.max(1, Math.round(dt * 120)) : 0`, each of them `dt / steps` long. Never carry the rest of a frame over to the next one. On a 60 Hz screen the frames are 16.4 to 16.9 ms apart, so one frame in six would get a step too few or too many, and a steady motion judders. A solver that has to repeat its steps exactly, or that knows places and no speeds, keeps exact steps and draws a mix of its last two states (Weave, Patchbay, Stitch). Never draw ahead of the last state by the rest: whatever leaps then overshoots. One long step per frame is not enough for a stiff spring: `stiffness * dt²` has to stay below `4 - 2 * damping * dt` at the longest `dt` of 1/15 s (ADR 0002).
- Every frame loop passes `haltOffscreen: true`. The loop then rests while the component is off screen and starts again when it comes back. Add up `dt` for anything that is timed: `elapsed` keeps counting while the loop rests, and so does a `setInterval` (ADR 0002). `check:registry` (`loop-rests-off-screen`) fails without the option. An entry that has to go on out of view is named in `STAYS_AWAKE` in `lib/registry/stays-awake.ts`, with the reason. A component that shows something outside the element its loop watches, such as a portal, must not rest while it does (Lens: `haltOffscreen: bounded`).
- Canvas/WebGL components observe their container with a ResizeObserver and repaint on resize even while the loop is halted — a paused canvas that goes blank on window resize reads as broken.
- The hook also measures again after a parent has scaled in and after the density of the screen has changed (ADR 0002). A component needs no timer and no `matchMedia` listener of its own for that.
- `bun run verify:loop <slug>` is the only check that can see a canvas actually moving — it counts draw calls over 2 seconds. It needs the dev server up.
- After a change to `hooks/use-animation-loop.ts` run `bun run test:loop`. It plays the hook in a small page without a browser and tries every order of events that a resize can have (ADR 0002). It draws nothing, so `verify:loop` is still needed.

## WebGL

- **A new entry that draws with WebGL talks to WebGL2 itself**, without `ogl` or `three`. The entries that already use one of them keep it. [ADR 0011](docs/adr/0011-raw-webgl-compiled-in-the-background.md) has the reason, the numbers and the traps.
- `ogl`'s `Program` reads the link status right after it starts a compile, and the page stands still until the driver is done. So link every program at once and ask `COMPLETION_STATUS_KHR` once per frame. A CSS background in the colors of the scene stands in until the first frame. Kusanagi and Sky Lanterns are the examples.
- Next keeps a page that the visitor leaves in React's `<Activity>`: the state stays, and the effects are cleaned up and run again on Back. A clean-up that removes the canvas also puts the start state back, or the new canvas is never shown.
- An entry that opens a context without `ogl` or `three` sets `rawWebGL: true` in the registry. Without the flag it is missing from the WebGL collection, and `check:registry` fails.

## Touch and drag

A component whose **drag or finger-track drives the effect** sets `touch-action: none` on its hit target, inline in the component so copied source carries it:

- `touch-none` on the JSX `<canvas>`,
- `[&_canvas]:touch-none` on the container when the canvas is appended imperatively,
- `touch-none` on the root when the surface is DOM.

**A background and a hero template use `pan-y` instead of `none`** (`touch-pan-y`, `[&_canvas]:touch-pan-y`). They can fill the screen, so with `none` a visitor on a phone cannot scroll past them. `check:registry` (`finger-can-scroll-past`) fails on `none` and `pan-x` there. Up and down then belongs to the page and sideways drives the scene. Two things follow, and [ADR 0013](docs/adr/0013-a-finger-can-scroll-past-a-hero.md) has the reasons:

- A swipe leaves no trace. The browser needs a few pixels before it takes a gesture over, and a view that tilts on those pixels stays crooked. So only a mouse tilts the view, or the tilt goes back by itself. A scene that keeps what a stroke did to it, like the ink of Marbling, waits until the finger has moved more sideways than up or down.
- The take-over arrives as `pointercancel`. End the gesture there without a throw, and put the view back to where the press found it. Nobody swipes in a straight line, and a few pixels sideways add up with every swipe.

Without a `touch-action`, a finger drag scrolls the page instead of driving the effect. Bind `pointermove`, never `mousemove` — a touch drag emits no mouse events, so a mouse-only binding is inert on a phone. Do not bind `touchmove` for it either: it goes on while the page scrolls, after `pointercancel` has ended the gesture.

If the drag surface holds **text**, it also needs `select-none`: a drag across text selects it, a press that starts on selected text starts a native drag-and-drop, and the browser answers with `pointercancel` — motion abandons the gesture mid-throw and the element stops dead under a still-moving cursor.

## 3D scenes ship camera controls

A rotating solid you cannot turn is a video. Every component that renders a 3D scene ships pointer orbit controls: horizontal drag → yaw, vertical drag → pitch, momentum on release, pitch clamped short of the poles.

Two things are always wrong the first time, and both are silent:

- **The vertical sign.** Screen `y` grows downward while pitch grows upward. Which way to correct it depends on what you rotate: negate when the shader moves the **camera** (`ro.yz *= rot(pitch)`), do **not** negate when it moves the **geometry** (`p.yz *= rot(pitch)`). Verify by dragging down: the top of the object should come toward you.
- **The drag needs `touch-action: none`** (`pan-y` in a background and in a hero template, see above), or a finger scrolls the page.

Auto-rotation resumes only when nothing is held. Orbit state lives in a **ref** written from the loop, never in React state. Where the pointer already drives something else (e.g. hover repels particles), bind the orbit to **drag** and leave hover to the effect — sharing one gesture means every attempt to look around also disturbs what you are looking at. References: `ascii-engine`, `swarm`.

## motion + SVG traps

- **Never seed an SVG child's opacity through `style`.** motion animates SVG `opacity` as an attribute, and CSS beats a presentation attribute — motion writes `opacity="1"` next to your `style="opacity:0"` with no warning, the value animates correctly in the DOM, and nothing appears on screen. Let `initial` set it. Transforms are safe (motion writes the same `style.transform` channel).
- motion overwrites `transformOrigin` with `50% 50%`, so set an SVG pivot with `transformBox: "view-box"` — against the view-box, 50% is the middle of the 24-unit grid; against the default `fill-box` it's the middle of each shape's own bounding box, which drifts as the shape scales.

## Shader lifetime

Time-driven shaders decay over their lifetime if unbounded:

- Differential-rotation winding aliases into moiré — cap the accumulated shear.
- Unbounded `uTime` rots float32 precision — reduce time-like uniforms mod 2π and keep noise coordinates bounded.

## JS-measured layout (Masonry)

`components/shell/masonry.tsx` (shell-internal) is the only component that measures the DOM and writes positions back. If you touch it — or write anything like it — every line below is load-bearing:

- **Pack synchronously in `useLayoutEffect`**, never in the ResizeObserver or a rAF. React runs a child's layout effect before any parent's passive effect, which is the only reason a parent's `scrollIntoView` measures final geometry. RO and rAF handle async height change only (images, fonts, text rewrap).
- **All reads, then all writes.** Measure every item in one pass, position in a second. Interleaving forces a full layout per item.
- **The container's ResizeObserver reacts to width only.** Its height is what the pack just wrote; reacting to it is a feedback loop.
- **Tie-break on strictly shorter.** `<=` lets two equal columns trade an item back and forth on every repack.
- **Stagger is `transition-delay`, not `setTimeout`.** A timer cancelled by an effect re-run mid-flight strands an item at `opacity: 0` forever.
- **No negative `rootMargin` on the reveal observer, and cap the stagger index** — otherwise the last row of a page that can't scroll further never intersects and stays invisible.
- **A reveal that rises fights any jump to an anchor inside it.** Settle the target first (`settleMasonryReveal(el)`), then measure.
- **`reducedMotion` is not optional** on a component that hides its own content. Anything wired to `usePrefersReducedMotion` must actually pass it down.
- **`will-change: transform` lives exactly as long as the tween**, cleared on a timer — `transitionend` doesn't fire for a cancelled transition.
- **`contain: layout style`, never `paint`** — `paint` clips rings/shadows at the container edge. `overflow-anchor: none` too.
- **`content-visibility: auto` is rejected, permanently.** Offscreen items report a placeholder size — a lie the measurement pass cannot detect.
- **One parent, `transform` to move.** Reparenting an item across DOM columns is a remount — focus, playing media, and local state die on resize. One parent also keeps DOM order equal to reading order.
- **Depend on a key signature, not `children` identity**, or every parent keystroke buys a full forced-layout remeasure.
- Zero-width container → bail without writing.

## Build & install

- `bun run build` must stay PPR-clean (◐ Partial Prerender, no Cache Components violations).
- Every prebuilt page must be served as a file. A server component that reads the disk or fetches outside a `"use cache"` function leaves a part that a function fills on every view, and the host then bills one function call per page view. The build prints no warning. Read files through a cached function (see `lib/registry/cached.ts`) with the cache life `UNTIL_NEXT_DEPLOY` from `lib/cache-life.ts`, never `cacheLife("max")`, and run `bun run check:static` after a build.
- A dev server usually runs on `:3000`. Don't run `bun run build` while it runs — they fight over `.next`. Stop the dev server first.
- Don't run `bun install` / `bun add` while the dev server runs — the bundler compiles half-written `node_modules` mid-install, producing phantom parse errors in Next internals and Fast Refresh loops. Stop dev, install, restart; if it happened anyway, delete `.next` before restarting.
- Editing a shader string won't show on the dev server until a **hard** reload — Fast Refresh keeps the cached GPU program.

## The check gate

```bash
bun run check        # tsc --noEmit + check:registry + check:strip + check:customer
bun run verify:loop <slug>   # animation components; needs the dev server
bun run posters --check <slug>   # cards on the Components page; needs the dev server and a GPU
bun run check:static # after `bun run build`: every prebuilt page is a file, nothing prebuilt revalidates by time, and an unknown name gets a 404
```

`check:registry` gates the registry invariants `tsc` can't reach. If you add a rule in `scripts/registry/rules.ts`, add a matching case in `scripts/registry/selftest.ts` — an uncovered rule fails the selftest.
