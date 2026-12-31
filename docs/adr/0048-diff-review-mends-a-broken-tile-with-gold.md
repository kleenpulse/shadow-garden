# 0048. Diff Review mends a broken tile with gold

- **Status:** Accepted
- **Date:** 2026-12-31
- **Applies to:** `components/registry/diff-review/` (`diff-review.tsx`, `diff-tile.tsx`, `diff-lines.ts`, `diff-shards.ts`, `diff-motion.ts`, `diff-review-preview.tsx`, `diff-review-preview-patch.tsx`)

## Context

The first Diff Review was a table of code lines in a panel with borders. Its one idea was that lines fly between the unified and the split view. What a review is about, the decision, had no picture at all. After Accept or Reject the hunk folded away, and nobody saw what the decision had done to the code.

## Decision

**A hunk is a glazed tile, and a change is where it is broken.** Kintsugi mends a broken bowl with gold and lets everybody see the mend. Accept: the old shard breaks and falls out, the new one slides into its place, and gold runs along the cracks. Reject: the new shard falls out, and the tile closes to a hairline. Undo breaks it again. So a finished review shows at one glance where the code has changed and where it was left alone.

**A decided hunk stays open.** `collapseDecided` starts at `false` (was `true`), because the result is what people want to see.

**A decided hunk is one whole tile, in both views.** There is no old and new left to compare. In the split view the two halves close into one.

**React draws only the resting picture.** There is no state for motion. A change remembers where every piece is (`remember`), lets React commit, and carries each piece from its old place to its new one (`play`). What breaks or fades is a copy in a layer above, which removes itself. A press in the middle of a flight starts from what is on the screen. After 40 random presses in mid-flight every line stands exactly where a fresh review puts it.

**Nothing is painted while it moves.** The first draft looked the same and lost 250 ms at the first press on an Intel UHD 630. Five rules came out of that:

- The edges of a stone are drawn, not cut out. An SVG that stretches sideways and keeps its line width (`non-scaling-stroke`) costs a thin strip. Four `clip-path` polygons per stone cost the whole stone, four times.
- The clay edge of a stone is a filled shape under the glaze, not a border. When the view changes, a stone is stretched sideways, and a rounded outline that is stretched needs programs of its own in the graphics driver. The first press on Split lost 217 ms with a border and 67 ms without one.
- A splinter is a polygon with its own letters. A `clip-path` on something that moves needs an extra picture per splinter in every frame. The text is monospaced, so `wordsIn` and `acrossAt` know which letters lie on which splinter.
- The hunks below glide as finished pictures. The height of the tile is not animated, because then everything under it is painted again in every frame. Only the space at the end of the review shrinks or grows along, so a page below it does not jump. During a flight the hunk is cut off at its sides only, with 12 px of room for the shards that stick out.
- The gold is uncovered by two slides in opposite directions, not by a moving clip.

**The first picture needs few programs.** The graphics driver builds a program for every kind of shape that it has not drawn yet, and a new visitor waits for it. Three kinds cost about 25 ms each on that chip, so the piece does without them:

- A box that is round at the top only, and one that is round at the bottom only. A stone is round on all sides, and a plain box around it cuts the straight end off.
- A `box-shadow` on a rounded box, because the browser cuts the box out of its own shadow. The foot and the lit edge of a stone are rounded boxes of their own, one under the other.
- A gradient with a `color-mix()` color in it, because the browser then mixes the whole gradient in Oklab. The gold is a solid color with a sheen of black, gray and white over it.

**The page keeps its length until the flight carries it.** React commits the final picture at once, and measuring it lets the browser cut the scroll position at the end of a page: the whole page jumped up by the height of a folded hunk. So `remember` holds the outer height with `min-height`, and `play` lets go of it when the padding runs. The scroll box of a tile keeps its old height during the flight. `contain: layout` keeps that overhang out of the length of the page, or the last 55 px fall in one frame.

**Places are measured in the pixels of the piece, not of the screen.** Inside a scaled parent, like a catalog card, `getBoundingClientRect` gives scaled numbers. `boxOf` divides them by the scale. Without that the splinters fell up to 196 px beside their stone at a scale of 0.6.

**One unit for the whole tile.** The lines of code, the stones and the drawn edges have to fit each other, so all of them are measured in `--unit`. It is a quarter of a step on Tailwind's spacing scale, 1 px at the usual font size. The first draft had the code and the drawing in pixels and the rows in `rem`. With a font size of 20 px in the browser settings (the usual one is 16) dark bars ran through every stone, and the two columns of the split view were up to 27 px off. Now the code grows with the font of the visitor. A class on the outer element sets the unit (`[--unit:--spacing(0.25)]`), because a theme that is imported with `theme(inline)` has no `--spacing` variable on the page.

**Only what is in view moves,** and never farther than one window. A patch with 900 changed lines moves as many pieces as fit on the screen.

**A verdict touches its own hunk only.** The pieces of the other hunks finish their flight undisturbed. That goes for the styles as well: lines that fly in must not play their entrance too, and the mark that says so (`data-settled`) stands on the body of the changed hunk. It stood on the outer element first, and then every press made the browser compute the style of every line again, twice: 0.4 s in a patch of 2,560 lines. The second click of a double-click on the same hunk is ignored, because Undo stands where Reject stood, and a double-click on Undo would reject the hunk that was just taken back. A held key counts once.

**The two columns of the split view scroll together, each to its own end.** Lines with wide signs make one column wider than the other. A scroll that the component caused itself is not answered (`echoes`), or the narrower column would pull the wider one back.

**Changed words are marked only in lines of plain ASCII signs and tabs.** The mark is placed by columns, and the width of other signs is not known.

**A copy of the code is the code.** Line numbers, signs and the words for screen readers ("Removed") cannot be selected. A line without text holds a `<br>`, or a copy would leave it out.

**Every word has a contrast of at least 4.5:1,** measured on the picture in both themes. The folder of a path and the range of a hunk have 65 % of the ink. The line numbers have 70 % (80 % in the dark theme), because they lie on the red and the green shards too, and a splinter takes this paleness along when it falls. The field behind a changed word is a stronger tone of its shard in the light theme and a darker one in the dark theme. A lighter field in the dark theme left a blue number in it at 2.8:1.

**The page decides the direction, code stays left to right.** The toolbar follows `dir="rtl"`, a hunk does not. No class asks for the direction, because both ways to ask can be wrong. Tailwind's `rtl:` also matches inside a `dir="ltr"` box on a right-to-left page, and our own previews on the Arabic pages are such boxes. `:dir(rtl)` becomes a list of languages in a default Next app ([ADR 0014](0014-monolith-light-from-formulas.md)). So the pill of the switch and the gold of the progress line rest at logical places (`start-1/2`, `insetInlineStart`), and `play` carries them there from where they were seen last, like everything else. `data-slide` marks them, and its number says how many times slower than `morphDuration` they are.

**High-contrast mode keeps what carries meaning.** When the system forces its own colors (`forced-colors`), the glaze, the open cracks and the splinters are hidden, and the gold stays. The buttons get an outline, and the chosen view gets the highlight color of the system. That one button opts out of forced colors (`forced-color-adjust: none`), because the browser puts a plate in the color of the page behind every word, and a light word on a light plate cannot be read.

**It brings its own ground.** The tile is dark stoneware in the dark theme and porcelain in the light one, because the shards need a body to break. All colors are CSS variables on the outer element.

## Numbers that belong together

All of them are units. A step of Tailwind's spacing scale is 4 units, so `h-6` is 24.

| What | Where | Goes with |
|---|---|---|
| `GAP`, 7, 3 and 1 | `diff-tile.tsx` | Width of a crack that is open, mended and closed. The foot of a stone (`bottom-0.75`) is 3 high and just fills a mended one |
| 24 and 20 | `h-6` and `h-5` in `Lines`, `row` in `Tile` | Height of a line. With `PAD`, 6 (`py-1.5`), they keep both columns level |
| 36 or 44, 24 and 24 | `w-9` or `w-11`, `w-6` and `pr-6` in `Lines`, `gutter` in `Tile` | Both columns get as wide as the longest line |
| 8 and 12 | `top-2`, `bottom-2`, `-top-2`, `-bottom-3` in `Glaze` and `Edge` | How far a crack may swing (5) with its lines and the foot |
| 17 and 21 | `h-4.25`, `h-5.25` and the two `viewBox`es in `Edge` | The drawn edge reaches 1 over the straight cut, so nothing shows between them |
| 16 | `-top-4`, `-bottom-4` in `Glaze` | More than the 10 of a round corner, so the corner lies behind the straight cut |
| 16 | `h-4` of the spark in `Crack`, `6.25` in `pour` | The spark follows the crack in percent of its own height, and 1 unit is 6.25 % of it |
| 12 | `-mb-3` in `Port`, `--unit` in `fly` | Room under a tile for its foot, so it does not scroll by 3 |
| `-mt-2` | `Port`, and the body of a folded hunk | Without the second one a folded hunk is 8 taller, because margins do not collapse through `contain: layout` |

## Consequences

- At rest nothing runs: no loop, no timer, no animation.
- The first picture comes later than before. On an Intel UHD 630 in a 1920x1080 window with a fresh browser profile it takes 145 ms (the old one 81 ms), and the longest gap is 50 ms (33 ms). That gap is layout and script before anything is on the screen, and after it every frame is on time. On a second visit it is 108 ms (71 ms) and 50 ms (33 ms). Each is the middle of six starts, in turns with the old one.
- The very first press on Split after a fresh start has a gap of 50 ms on that chip, because the driver builds its programs then. Accept and all later presses have no late frame.
- In a patch of 40 files and 2,560 lines Accept needs 66 ms until its second frame, Undo 49 ms and Reject 66 ms (the old one 149, 116 and 115 ms). The switch to the split view builds every line again and takes 0.5 s, as before.
- It needs no `motion` anymore.
- Whoever used the old one gets tiles instead of a panel, and decided hunks stay open, after copying the new files. All old props are still there.
