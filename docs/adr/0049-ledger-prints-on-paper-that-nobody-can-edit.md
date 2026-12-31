# 0049. Ledger prints on paper that nobody can edit

- **Status:** Accepted
- **Date:** 2026-12-31
- **Applies to:** `components/registry/ledger/` (`ledger.tsx`, `ledger-paper.tsx`, `ledger-machine.tsx`, `ledger-press.ts`, `ledger-stream.ts`, `ledger-preview.tsx`)

## Context

The first Ledger was a terminal: lines of small gray type that typed themselves out in a box with a border. It looked like every other terminal on the web, and nothing in it said why a log is worth having. A log of what an agent did is only worth something when nobody can change it afterwards. Machine rooms solved that long before the web: the security log went to a line printer, because what is on paper stays on paper.

## Decision

**The log is a line printer with continuous paper.** The head writes each line, the paper feeds up, and what is printed never changes again. Green-bar paper has a job here: it was made so that the eye finds its line, and a bar is one group of events.

**A bar is a group, and it takes the color of the worst news in it.** Events in a row from one source share a bar. The source and the time are printed once, and the count runs along at the right end (`×2`, `×3`). A denial among routine reads turns the whole bar red, so it is still there at one glance when it has moved up. Color is never alone: the lines carry `!` and `X`.

**The newest line is at the foot, next to the machine.** So the place where something happens never moves, and the paper gives the direction of time.

**Reading holds the paper, not the printer.** Scrolling back is the browser's own scrolling. The head goes down, the counter runs on, and a button says how many events came in since. It races the paper back and leaves the focus on the log, so the arrow keys go on working. While they read, up to 1,000 events more than usual are kept, and when the oldest go after that, the lines in view keep their place. `scrollback` is applied when they come back.

**The stream knows nothing of the picture.** `ledger-stream.ts` says which event is written, how many of its letters, and when, from the seconds it gets. The same list gives the same times on every replay at 15 and at 144 frames per second. The head draws what it is told and may lag behind; the clock does not wait for it. An event that is on the paper before the printer starts (`replay` off) and brings no `time` shows none, because nobody knows when it happened.

**A live log catches up.** With `loop` off, more than two events in the queue make the printer faster, one step for each. The times on the paper stay the times of the stream.

**The list may grow at the end, lose its beginning, or be replaced.** `follow` looks for the last printed event in the new list. Found: the printer goes on after it. Not found: new paper.

**Moving is only `transform`.** The paper feed, the head, its lamp and the two rollers are four transforms per frame. The line under the head is uncovered by two slides in opposite directions, not by a moving clip and not by new text. React works once per printed line, not once per letter. Before, every letter was a render. The paper stops on whole device pixels only, so its letters stay sharp on the way, and it has a ground of its own, so no dark line shows between two rows. Its lit edge at the top is drawn outside the box that clips it: inside, Chrome lets one row of the moving paper through in some frames and not in others.

**A row is few boxes, and the paper is measured once per line.** The holes are two pseudo elements, the two perforations are backgrounds of the row, and only text that is not plain ASCII is clipped to its column. The line that comes under the head gets its two slides first, then everything is read, then everything is written, so a new line costs one layout and not three.

**Gradients have two or three stops and plain colors.** Chrome compiles a shader for each kind of gradient on the first visit. One with eight stops, mixed in `oklab`, took 40 ms on an Intel UHD 630 and stopped the page for that time. Two strips one pixel wide draw the same two perforations, and a hole is a plain disc with a hard shadow below it.

**A screen reader gets every event once and whole,** as soon as it arrives. The printed rows are hidden from it, or it would read half words.

**Columns, not pixels.** The type is monospaced, so a ruler of 50 signs gives the number of columns, and `wrap` breaks the text before it is drawn. Signs that are two columns wide count twice. Under 56 columns the source and the time get a line of their own, or three words per line would be left for the text.

**A copied line is a line.** Each printed row is one line of text: its columns are cells that hold their spaces, so whoever marks three rows and copies them gets three rows with the columns under each other. As flex items every column became a line of its own in the copy.

**It hears a page that turns while it is open.** A language switch sets `dir` and changes no size, so nothing would be measured again. The ruler that measures the type therefore has one pixel of padding on a right-to-left page (`[&:dir(rtl)]:py-px`), and the loop watches it (`resizesWith`), as in [ADR 0026](0026-a-hero-on-paper-and-on-a-page-that-turns.md). Nothing moves by it, because the ruler is out of the flow and only its height changes. It looks like a leftover. It is not. A page that turns by CSS alone, or whose build replaces `:dir()`, is heard with the next printed line.

**It brings its own ground.** Paper needs a machine to come out of. The paper is a warm gray in the dark theme, or it would be the brightest thing on the page. All colors are CSS variables on the outer element.

## Numbers that belong together

| What | Where | Goes with |
|---|---|---|
| 26 and 20 px | `high` in `Ledger` | Height of a line. The feed, the caret and the height of the paper all count in it |
| `TIME` 9, `sourceWidth`, 2 and `SUM` 4 | `ledger-paper.tsx` | Columns taken from a line before the text gets the rest. The cells in `PrintedEvent` have these widths in `ch` |
| `HEAD` 12 | `ledger-paper.tsx` | Columns kept for the time at the end of a line that only holds source and time |
| `BURST` 12 | `ledger-stream.ts` | Turns per frame, or a tab that slept would print a page in one frame |
| `LAZY` 12, or a quarter of what is kept | `ledger.tsx` | Old events are cut off in batches, because a cut moves every line that stays, and the browser has to paint them all again |
| `READING` 1000 | `ledger.tsx` | Events kept on top of that while somebody reads, or a log that was left scrolled up overnight would grow without end |

## Consequences

- On an Intel UHD 630 it keeps 60 frames per second while it prints. The main thread needs 1.2 ms per frame (the old one 1.6), and React renders 2 to 3 times a second (the old one 28).
- With 512 events kept on the paper it prints 309 events per second at 51 frames per second. The old one printed 30 per second.
- On a first visit with an empty shader cache the longest gap between two frames is 50 ms at 1280x720 and 67 ms at 1920x1080 (the old one 17 ms). There is more to draw.
- Four new props: `scrollback`, `replay`, `barColor` and `strings`.
- `maxEntries` starts at 12 (was 9) and counts printed lines.
- Whoever used the old one gets a printer instead of a terminal after copying the new files. All old props are still there.
