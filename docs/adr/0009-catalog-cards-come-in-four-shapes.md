# 0009. Catalog cards come in four shapes and are packed at build time

- **Status:** Accepted
- **Date:** 2026-12-23
- **Applies to:** `lib/card-shape.ts`, `lib/pack-cards.ts`, `app/(shell)/components/page.tsx`, `app/globals.css`, `scripts/posters.ts`, `scripts/posters/frame.ts`, `scripts/posters/webp.ts`, `scripts/registry/rules.ts`, `public/posters/`

## Context

Every card on `/components` was the same square ([ADR 0008](0008-catalog-cards-wake-on-hover.md)). Some components need more room than that. A treemap, a timeline or a line of text needs width. A list, a phone menu or a tall scene needs height. In a square they were cut off, or too small to read.

So the cards need different shapes. The gap between them has to stay the same everywhere, and no spot may stay empty in the middle of a section.

The usual ways do not do that:

- CSS grid with `grid-auto-flow: dense` leaves a hole wherever the next card does not fit, and it does so without any warning.
- A masonry script measures the cards in the browser and moves them. Here there is nothing to measure. Every size is known before the page is built.

## Decision

### Four shapes on one grid

| Shape | Columns x rows | Cells | Size at a column of 320 px |
|---|---|---|---|
| `square` | 1 x 2 | 2 | 320 x 320 |
| `tall` | 1 x 3 | 3 | 320 x 486 |
| `wide` | 2 x 2 | 4 | 652 x 320 |
| `large` | 2 x 3 | 6 | 652 x 486 |

- A grid row is half a square. The height of a row takes the gap into account, so two rows and the gap between them are exactly as high as a card is wide.
- `lib/card-shape.ts` holds one row for each card that is not a square. Everything else is a square.
- A component gets more room only when its picture gets better with it. All 155 pictures were taken in all four shapes and scored twice, once for the composition and once for how well the component uses the space.
- **A card never changes its shape to close a gap.** An earlier version stretched the last card of a section by half a square. Its picture then covered only the upper part of the card, and the live component filled all of it, so the card broke on hover.

### Packed at build time

- `packCards` puts the cards of a section into a grid of 2, 3 and 4 columns. The page runs it once, on the server. Each card carries its three places as `--at-2`, `--at-3` and `--at-4`, and CSS picks one of them by the width of the window. No layout code runs in the browser, and nothing moves after the first paint.
- Each step puts one of the next eight waiting cards into the lowest free place, as a masonry does. The search keeps the 32 best drafts and follows all of them. A draft gets worse with every open cell, with every card that jumps the queue, with wide cards that pile up on one side, and with two equal tall cards next to each other.
- When 32 drafts find no layout that ends on one line without a hole, it tries again with 400, and only then allows a spare row. All sections together take about 0.4 seconds.

### A section ends on one line when its cells are a multiple of 12

12 can be divided by 2, 3 and 4, so the last row is full at every width. When you change a shape, change another one too, so that the sum stays a multiple of 12. Two rules in `check:registry` watch this:

- `cards-leave-no-hole` fails when a spot stays open between the cards.
- `section-ends-even` only warns, because one new component is enough to break the sum. An open spot in the last row looks normal.

### The order inside a section

- `mixShapes` deals the special shapes evenly between the squares, and tall cards in pairs. A tall card moves its column down by half a square, and the next one moves it back.
- So the cards of a section are not in the order of the sidebar. The HTML has the dealt order, and the packer moves a card by a few places at most.
- `reading-flow: grid-rows` makes Tab follow the rows as you see them. A browser without it follows the HTML, which is close to that.

### A picture has the shape of its card

- `bun run posters` takes each picture in the shape of its card, at a column of 320 px and two pixels per CSS pixel. `card-still-fits-card` fails when the two do not match, for example after a change in `lib/card-shape.ts`.
- `bun run posters --try tall,wide <slug>` takes trial pictures into a temporary folder. Look at them before you pick a shape.
- The size limit is 60 KB for a square and grows with the area.
- The address of a picture ends with its shape (`/posters/kanban.webp?wide`). Browsers keep the pictures for a day, and a new shape needs a new picture at once.

## Consequences

- To change the shape of a card: edit its row, take the picture again, run `check:registry`, and look at the page at 2, 3 and 4 columns.
- The page is longer than with squares only.
- A component is laid out in the real box of its card, so a wide card is a wide box for the component too. Sizes in a preview that were right for a square may need `on-card:` after a change of shape.
