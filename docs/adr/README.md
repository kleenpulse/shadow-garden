# Architecture decision records

Code in this repo carries no comments ([0001](0001-no-code-comments.md)). The reason behind a choice that the code cannot show lives here instead: a number picked on purpose, a browser or provider quirk, a trade-off, a rule that is easy to "fix" back into a bug.

## Finding the reasons for a file

Every ADR lists the files it covers under **Applies to**. To find the ADRs for a file:

```sh
git grep -n "hooks/use-scroll-spy.ts" -- docs/adr
```

## Writing one

1. Copy [0000-template.md](0000-template.md) to the next free number, `NNNN-short-name.md`.
2. Write it from the current code, not from an old comment. Check every number and name it repeats.
3. One ADR per real decision. Tiny ones go together as sections of a "small decisions" ADR.
4. Plain English, short sentences, no em dashes.
5. Add a row to the index below.
6. To change a decision, write a new ADR and mark the old one `Superseded by NNNN`.

A known hack or bug is not a decision. File it as a GitHub issue with the `tech-debt` label.

## Index

| ADR | Decision | Applies to |
|---|---|---|
| [0001](0001-no-code-comments.md) | No code comments; the suppressions ratchet | `eslint.config.mjs`, `lint/`, `eslint-suppressions.json`, all JS and TS |
| [0002](0002-animation-loop-host.md) | The animation loop host | `hooks/use-animation-loop.ts` |
| [0003](0003-scroll-spy-reads-positions.md) | The scroll spy reads positions, not intersections | `hooks/use-scroll-spy.ts`, `components/shell/CookbookBrowser.tsx`, `SectionRail.tsx` |
| [0004](0004-idle-hud.md) | Fullscreen chrome hides when idle | `hooks/use-idle-hud.ts`, `components/shell/FullscreenStage.tsx` |
| [0005](0005-presence-channel.md) | Live visitor count over one presence channel | `hooks/use-online-count.ts`, `components/providers/presence-beacon.tsx` |
| [0006](0006-small-decisions-in-hooks.md) | Small decisions in hooks | `hooks/use-hero-variant.ts`, `use-media-query.ts`, `use-pause-state.ts`, `use-interaction-sound.ts`, `use-scramble.ts`, `use-theme-transition.ts` |
| [0007](0007-cancelled-free-calls-stay-counted.md) | A cancelled free-tier call stays counted | `app/api/agent/llm/chat/completions/route.ts`, `scripts/agent/free-tier-route.test.ts` |
| [0008](0008-catalog-cards-wake-on-hover.md) | Catalog cards show a still and wake on hover | `components/shell/CatalogCard.tsx`, `CatalogLive.tsx`, `hooks/use-card-wake.ts`, `lib/card-live.ts`, `scripts/posters.ts`, `public/posters/` |
| [0009](0009-catalog-cards-come-in-four-shapes.md) | Catalog cards come in four shapes and are packed at build time | `lib/card-shape.ts`, `lib/pack-cards.ts`, `app/(shell)/components/page.tsx`, `app/globals.css`, `scripts/registry/rules.ts` |
| [0010](0010-one-section-rail.md) | One section rail for the landing page and the catalog; long jumps are cut short | `components/shell/SectionRail.tsx`, `components/landing/LandingRail.tsx`, `lib/scroll-to-anchor.ts` |
| [0011](0011-raw-webgl-compiled-in-the-background.md) | Raw WebGL2, compiled in the background: Kusanagi, Sky Lanterns and every new WebGL entry; the `rawWebGL` flag | `components/registry/kusanagi/`, `components/registry/sky-lanterns/`, `lib/collections.ts`, `scripts/registry/rules.ts` |
| [0012](0012-circuit-draws-bars.md) | Circuit draws its trails as bars and baked bends, not as paths | `components/registry/circuit/circuit.tsx` |
| [0013](0013-a-finger-can-scroll-past-a-hero.md) | A finger can scroll past a hero or a background: `touch-action: pan-y`, and a swipe leaves no trace | every background, `components/registry/kusanagi/kusanagi.tsx`, `components/registry/sky-lanterns/sky-lanterns.tsx`, every new or remade hero template, `lib/registry/prompt.ts` |
| [0014](0014-monolith-light-from-formulas.md) | Monolith works out its light with formulas; a picture instead of a CSS gradient behind the canvas | `components/registry/monolith/monolith.tsx`, `components/landing/exhibits/HeroExhibit.tsx` |
| [0015](0015-grid-horizon-bends-the-air.md) | Grid Horizon bends the air and pays for every line once; small PNG pictures instead of CSS gradients | `components/registry/grid-horizon/` |
| [0016](0016-admin-audit-log.md) | The admin console's audit log is declared and migrated here, though nothing in this app uses it | `lib/db/schema.ts`, `lib/db/migrations/0006_admin-audit.sql` |
| [0017](0017-shard-orbit-bends-light-through-planes.md) | Shard Orbit bends light through a stone made of planes; one ray carries the whole rainbow, and the light on the table is real | `components/registry/shard-orbit/` |
| [0018](0018-warp-run-bends-the-sky.md) | Warp Run is a window, and the jump bends the sky; two draws, one shutter, fixed marks for a jump | `components/registry/warp-run/` |
| [0019](0019-depth-stage-bakes-its-light.md) | Depth Stage bakes its light and its shadows into small pictures and moves only finished pictures; nothing runs at rest | `components/registry/depth-stage/` |
| [0020](0020-hanami-grows-its-tree.md) | Hanami grows its tree in code, with young leaves between the blossoms; two suns, blossoms cut out with the samples of a pixel, a start that waits for the page | `components/registry/hanami/` |
| [0021](0021-liquid-chrome-is-a-portrait-of-mercury.md) | Liquid Chrome puts meshes on a distance field and mirrors one painted studio; a small program first, the full one in a calm moment | `components/registry/liquid-chrome/` |
| [0022](0022-eclipse-flare-is-a-plate-of-an-eclipse.md) | Eclipse Flare bakes the corona once and hides the baking behind its entrance; one number drives everything that follows the light | `components/registry/eclipse-flare/` |
| [0023](0023-tidal-is-a-real-sea-state.md) | Tidal sums a real spectrum of waves and floats its headline on it; the clouds are painted into a dome | `components/registry/tidal/` |
| [0024](0024-silvergrass-is-lit-from-behind.md) | Silvergrass has one light, a moon behind the grass; plumes grown once, springs for the wind, a drag walks and hardly turns | `components/registry/silvergrass/` |
| [0025](0025-penumbra-spells-its-word-with-real-shadows.md) | Penumbra cuts its pieces from the word and hangs each on a ray of the lamp; shadows are shapes in one mask, no shadow map | `components/registry/penumbra/` |
| [0026](0026-a-hero-on-paper-and-on-a-page-that-turns.md) | On paper a hero shows its words, black on white; one pixel of padding tells its scene that the page has changed direction | The hero templates |
| [0027](0027-shipped-source-works-in-every-tailwind-4.md) | Shipped source uses no class that came after Tailwind 4.0; the property is written out, and `check:registry` watches it | every file that ships, `scripts/registry/class-age.ts`, `scripts/registry/rules.ts`, `lib/registry/bench-tokens.ts` |
| [0028](0028-the-words-of-a-hero-stand-in-the-html.md) | On a page from a server the words of a hero can be read from the first paint on; only a hero made in the browser lets them come in | The hero templates |
| [0029](0029-stitch-digitizes-a-word.md) | Stitch finds the strokes in the picture of the word and lays thread across them; the thread keeps its length | `components/registry/stitch/` |
| [0030](0030-lodestone-lays-iron-along-a-field.md) | Lodestone charges the edges of the letters and lays iron along their field; the filings live on the graphics chip | `components/registry/lodestone/` |
| [0031](0031-shipped-source-builds-in-a-new-vite-project.md) | Shipped source builds in a new Vite project, and `check:customer` proves it with `tsc` | every file that ships except landing page templates, `scripts/registry/check-customer.ts` |
| [0032](0032-topple-computes-its-fall.md) | Topple computes the fall of its blocks and winds the recording back; the run is searched for each box, so every press brings the last block down | `components/registry/topple/` |
| [0033](0033-koi-has-one-surface-of-water.md) | Koi has one surface of water that bends the view, throws the net of light and carries the rings; its fish have nerves, written down as speeds of the hand | `components/registry/koi/` |
| [0034](0034-an-unknown-name-gets-a-real-404.md) | A page with a name in its address looks the name up before it answers, so an unknown name gets a 404 and a known one costs nothing more | the four pages under `app/` with a `[slug]`, `scripts/check-static-pages.ts` |
| [0035](0035-dapple-looks-at-the-sun-through-a-real-crown.md) | Dapple works out its light through a crown of leaves with 64 rays per point, so round spots, crescents and rings come from one step; it has no rule that takes pixels from a weak chip, and why | `components/registry/dapple/` |
| [0036](0036-intaglio-is-engraved-from-its-text.md) | Intaglio picks its lace from a text, so the same serial always gives the same design and a press never changes it; every hair line is an exact area, and the initials are only a change of direction in the hatch | `components/registry/intaglio/` |
| [0040](0040-patchbay-hangs-real-cables.md) | Patchbay hangs ropes in front of a metal panel; HTML between two canvases, two draws, every question to the graphics process before the first paint | `components/registry/patchbay/` |
| [0041](0041-weave-hangs-a-sheet-of-silk.md) | Weave solves its sheet in small steps on the processor and draws each thread in the shader; only a hand tears it, and it comes to rest by slowing time down | `components/registry/weave/` |
| [0042](0042-rewind-is-a-yard-of-tracks.md) | Rewind lays the whole history out as tracks, a step keeps its lane, and the bead drives through the forks on one spring | `components/registry/rewind/` |
| [0043](0043-timeline-scrubber-develops-a-film-strip.md) | Timeline Scrubber makes strip, magnifier and overview from one function that paints a moment; finished frames are kept by zoom level like map tiles | `components/registry/timeline-scrubber/` |
| [0044](0044-ripple-field-is-a-pool-in-the-sun.md) | Ripple Field throws a net of light through the waves onto a tiled floor; the word is one texel per tile, waves run under a headline, and a finger can scroll past | `components/registry/ripple-field/` |
| [0045](0045-approval-flow-prints-a-pass.md) | Approval Flow prints each answer on a label that flies onto a hanging pass; one label all the way, a seal drawn from the answers, and nothing on it that is slow to paint for the first time | `components/registry/approval-flow/` |
| [0046](0046-keycast-builds-a-macro-pad.md) | Keycast builds a macro pad: each cap is a solid that the shader walks to, it goes down with the finger, only listens, and looks away while somebody writes | `components/registry/keycast/` |
| [0047](0047-parallax-rail-walks-through-a-scene.md) | Parallax Rail puts its planes behind each other, each as wide as its pace needs; the scroll position is the only truth, and a push never leaves the section | `components/registry/parallax-rail/` |
| [0048](0048-diff-review-mends-a-broken-tile-with-gold.md) | Diff Review shows a hunk as a glazed tile and mends a decided change with gold; a decided hunk stays open, React draws only the resting picture, and nothing is painted while it moves | `components/registry/diff-review/` |
| [0049](0049-ledger-prints-on-paper-that-nobody-can-edit.md) | Ledger prints on paper that nobody can edit; a band is a group in the color of its worst news, and reading holds the paper, not the printer | `components/registry/ledger/` |
| [0050](0050-command-palette-reads-with-a-glass-bar.md) | Command Palette puts the chosen row under a glass reading bar that moves without a loop; only the rows near the reader are in the page, and the actions at the foot are always all in sight | `components/registry/command-palette/`, `components/shell/CommandMenu.tsx` |
| [0051](0051-stream-writes-with-hot-ink.md) | Stream writes with hot ink: a word is an element only while it is warm, it cools by its age or its place in the line, and the page is laid out once for each word | `components/registry/stream/` |
| [0054](0054-infinite-canvas-is-a-pinboard.md) | Infinite Canvas is a pinboard: cards hang from pins, a carried card swings around the finger, threads tie cards together, and the wheel belongs to the page until somebody uses the board | `components/registry/infinite-canvas/` |
| [0062](0062-sakura-tree-is-painted-on-a-folding-screen-of-gold.md) | Sakura Tree is a cherry painted on a folding screen of gold leaf and lit by one lantern on the floor: the gold is metal and not a picture, and petals come loose from the painting and fall into the room | `components/registry/sakura-tree/` |
| [0063](0063-a-piece-that-brings-words-is-a-hero.md) | The finished piece decides its category, not the plan: a background stands alone, a piece with a place for words is a hero, and a rule looks for headings in a background | `lib/registry/categories/`, `scripts/registry/rules.ts`, `scripts/registry/context.ts` |
| [0064](0064-the-new-mark-is-there-from-the-first-paint.md) | The New mark of the sidebar stands after the name and is there from the first paint: it is in every row, hidden, and the script that knows the new dates shows the right ones | `components/shell/Sidebar.tsx`, `lib/catalog-filter-script.ts` |
| [0066](0066-a-preview-that-needs-width-says-so.md) | A preview that looks squished on a phone is repaired first, with a taller stage or in its demo; what is left carries a note above the stage until the stage is wide enough | `components/shell/` |
