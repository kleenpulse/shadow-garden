# 0008. Catalog cards show a still and wake on hover

- **Status:** Accepted
- **Date:** 2026-12-22
- **Applies to:** `app/(shell)/components/page.tsx`, `components/shell/CatalogCard.tsx`, `components/shell/CatalogLive.tsx`, `components/shell/forward-pointer.ts`, `components/shell/play-demo.ts`, `components/shell/when-drawn.ts`, `components/shell/LanguagePicker.tsx`, `hooks/use-card-wake.ts`, `lib/card-live.ts`, `lib/audio/engine.ts`, `scripts/posters.ts`, `scripts/posters/`, `public/posters/`, `app/globals.css`, `components/registry/*/*-preview.tsx`, `components/registry/spotlight-shell/spotlight-shell.tsx`

## Context

`/components` lists every component. A visitor should see what each one looks like, and how it moves, without opening it.

The page cannot mount 155 live components, even paused. 45 of them draw with WebGL, and a browser keeps about 16 WebGL contexts before it drops the oldest.

A card is also a link. Whatever plays on it must not take the click, the Tab stop, the focus or the keyboard away from the page.

## Decision

### A still at rest, one live card at a time

- Each card shows a picture from `public/posters/`. The real component mounts only while its card is hovered or has keyboard focus. Waking one card puts the other to sleep at once.
- A card wakes after the pointer has rested on it for 120 ms and the page is not scrolling, so scrolling past does not start anything.
- A card does not wake while a mouse button is held. The visitor is then dragging something else, such as the volume slider or the edge of the sidebar, and both of those listen on `window`. Before this rule, a demo changed the volume from 100 to 66 under a held slider and then ended the drag. The card wakes on the first move after the button is released.
- Touch and reduced motion never wake a card. Touch is recognised by the `pointerType` of the event, not by a media query, so a laptop with a touch screen still works with its mouse.
- The live layer is opaque and fades in over the still. A see-through layer would show text twice.

### Ready means drawn

- The layer stays invisible until the component has mounted, the fonts are loaded, its images are decoded, and at least one visible canvas holds more than one colour and is not still fading in. Before that the still stays. After 8 seconds of nothing the card gives up and keeps the still.
- Images are awaited with `decode()`. `complete` only means the file has arrived, and the picture stays blank until it is decoded.
- `waitFor` names what to wait for when the general rule is wrong. A canvas named this way must be drawn. Anything else only has to exist.
  - File Explorer waits for its first file, because it shows "This folder is empty" while it reads the disk.
  - Light Rays waits for its canvas, because it creates one only after an observer has seen it. "No canvas" would read as "nothing to wait for".
  - Prism Sweep waits for its list, because its canvas stays blank until the first sweep.

### The live layer is `inert` and the link is always on top

- Ctrl-click, middle-click, the link menu and Tab work the same on every card.
- Nothing inside an `inert` layer is ever hovered or focused by the browser. So the card copies its own pointer events into the layer, and CSS `:hover` styles do not show there.
- A hover effect that matters on the card must run from pointer events. Spotlight Shell sets `data-lit` from its pointer handlers for this reason. It also makes the effect work on touch screens, where Tailwind's `hover:` never applies.
- Pointer events are copied to three groups only: rows marked `pointer: "only"` (the pointer is the main thing that moves them), rows marked `pointer: "also"`, and all Backgrounds and Hero Templates. They are not copied to every component, because some of them stop while the pointer is over them.
- A card marked `pointer: "only"` does not wake on keyboard focus. Without a pointer it has nothing to show.

### Demos

Components that only move when somebody clicks, drags, types or scrolls play a short demo from `lib/card-live.ts`.

- `once` runs as soon as the component is ready, to set the scene. `loop` repeats until the pointer leaves.
- A component that plays one entrance and then stands still gets a demo too, or a visitor who blinks never sees it move. Most of these press the Replay button of their own preview, which is hidden on the card but still works.
- The keys a demo may press are a closed type: the arrows, Home, End, Enter and Space. The site listens on `window` for Escape, `/`, F and the Ctrl/Cmd+K shortcut, so those do not compile.
- Every selector is searched inside the stage only (`:scope`). A plain `section button` can match through a `<section>` of the page itself.
- A demo never clicks a link, and it stops when the visitor presses the card. A faked press can take the pointer capture, and the real click would then miss the link.
- The audio engine ignores faked events, so a demo cannot unlock sound.
- A faked press also reaches `document`. A menu in the shell that closes on a press outside it must check `event.isTrusted`, as the language menu does, or a demo closes it. Stopping the event at the card is not an option: React listens on `document` too, so the component would never see the press.
- The runner writes `data-demo` on the layer: `played` after the first full round, or the error that stopped it. `bun run posters --check` reads it.

### How a component is framed

- The card is a square. Backgrounds and Hero Templates fill it, and so do scenes marked `fill` (Ripple Field, Smoke Field, Refract). Everything else sits in the top 72% of the card, so the name and description do not cover it.
- Nobody should see where a fade ends. A gradient with two stops has a corner at each end, and the eye reads that corner as a line. So both fades follow an S-curve (smootherstep) that is written out as eleven stops: `card-scrim`, the shade under the text, and `card-melt`, the lower edge of a piece that does not fill the card. The shade is shorter on cards that do not fill, because their text already stands on a plain dark ground.
- `stage` lays a component out at a fixed width and scales it down. Use it for plain DOM pieces only. Anything that measures itself with `getBoundingClientRect` reads the scaled size and draws wrong. That covers most canvases, Masonry, Reel, and pieces built on motion layout animations such as Focus Grid. It is also why `stage` and `pointer` cannot be combined.
- Pieces are centred with `safe` centring. Plain centring pushes the top of a tall piece out of view.
- `on-card:` is a Tailwind variant for previews. It changes a size on the card and leaves the component's own page as it is. Use it where `stage` is not allowed.
- `data-page-only` in a preview hides an element on the card: instruction lines such as "drag to orbit", Replay buttons, and text that does not fit.
- Lens gets `bounded` on its card. Without it the lens copies the whole page into its glass, and here that is every other card.
- On Hero cards the hero's own headline block and nav are hidden, because the card has its own name and description in the same place.

### Always dark

The card is a dark box in both themes, like the code block, so one set of pictures is enough. `.dark` in `app/globals.css` also declares the `--color-*` roles, because some components read `var(--color-panel)` and its relatives directly, and an inherited value would stay light. Components that ask `next-themes` for the theme get `onDarkSurface` instead.

The frosted strip at the bottom of the page is off in the light theme. It has the colour of the page, so over dark cards it looked like white fog.

### Stills

- The still is the first live frame. On hover the picture itself starts to move, instead of cutting to another picture.
- When the first frame is empty or says little (an entrance, a demo that has to open something first), `scripts/posters/takes.ts` names a later moment. Those cards start over on hover.
- `bun run posters <slug>` hovers the real card in headless Chrome and saves 640x640 WebP, at most 60 KB. It needs the dev server and a real GPU: on a software renderer some shaders come out black or take minutes.
- The script wakes every card twice and only looks at the second time. A new browser compiles the GPU shaders of a piece when it first draws it. On Windows that held the first frames back by more than two seconds, so the picture came late and short movements were missed. Chrome keeps the compiled shaders on disk, so a visitor meets this once.
- They are plain `<img>` tags, not `next/image`. The files are already the right size, and Netlify's image service would add a call for each one.

### Eight cards stay still

Their pictures come from the fullscreen page, with the same box and the same lower edge as the other cards.

- Command Palette, Flip Card, Grow Dialog and Morph Dialog take over the whole page when they open.
- Umbral Orrery and Black Hole have a shader that Windows compiles on the page's own thread. The first hover froze the page for up to 20 seconds with Umbral Orrery and 2 to 3 seconds with Black Hole. The next slowest component takes about one second.
- Sakura Tree and Hanami load a 5.4 MB tree. That is too much for a hover: the first hovers on all other cards together download about 3 MB.

A short recorded loop could bring these eight to life later, without mounting the component.

## Consequences

- `check:registry` fails when a component has no still, when a still belongs to nothing, or when a row in `lib/card-live.ts` sets a prop that does not exist.
- A still can go out of date and nothing notices. When a component's look changes, take its picture again. There is no hash check, because it would fire on every edit that changes nothing visible.
- CI does not run `bun run posters --check`, because CI has no GPU. Run it by hand after changing a card.
- Landing Pages have no still while they are hidden from production, and their cards show a plain tint. Before they launch, remove the `template` exceptions in `scripts/posters.ts`, `scripts/registry/rules.ts` and `app/(shell)/components/page.tsx`.
- The first hover on a card downloads that component's own code. Nothing is fetched before that.
