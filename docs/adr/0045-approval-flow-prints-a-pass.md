# 0045. Approval Flow prints the answers onto a pass

- **Status:** Accepted
- **Date:** 2026-12-30
- **Applies to:** `components/registry/approval-flow/approval-flow.tsx`, `step-panel.tsx`, `option-row.tsx`, `decision-pass.tsx`, `seal.tsx`, `stamp.tsx`, `use-approval-flow.ts`, `types.ts`

## Context

In the first Approval Flow, the chosen option flew into a list of small lines under the word "Decided". The flight was the idea of the piece, and it ended where nobody looks. Around it was a card with a border, with bordered rows in it, and the column beside the first question was empty.

The new one gives the answers a place worth flying to: a pass for the agent. It hangs next to the question by its strap. Each answer is a printed label that lands on it, and the last one brings the stamp.

## Decision

**The pass is there from the start, with an empty field for each question.** So you see what is still to come, and nothing on the pass moves when a label lands. A field for several answers has room for two lines from the beginning.

**The label is one thing all the way.** The words of an option are plain text. When the option is chosen, a strip of label tape appears behind them, and when the question is done, that strip flies to the pass. It looks the same at both ends, so nothing is faded over: the old one is hidden in the moment the new one takes off from its place. The side that a label flies to lies on top (`z-1`), so a label never passes under a sentence.

**The flight is written here, not left to `layoutId`.** `go` writes down where every chosen label is, right before the question changes. After the change, each label with the same `data-label` on the other side starts from there, with one `transform` on a spring, which the browser runs without the main thread. The first draft used motion's `layoutId`. That measures every label at every render and lets it travel whenever its box has moved in the same commit, so the words drifted behind when a side panel opened next to the flow. With a fixed `layoutDependency` it was worse: motion then compared with old measurements, and the options of the next question flew in from up to 409 px away.

**The seal grows by one ring per decision** (`seal.tsx`). A ring is a guilloche, the line pattern of banknotes, and its shape comes from a hash of the question and the answer. The same answers always give the same seal, and another answer gives another ring. It is decoration and proves nothing.

**The badge hangs, so a landing pushes it.** One spring around the point where the strap is fixed, started when the label arrives and harder when the stamp falls. In the ticket form it lies and does not move. A swing is never cut short: when somebody presses Change or Revise in the middle of it, it still runs out, or the badge would hang crooked.

**Two forms, chosen by the container.** From 36 rem on, the pass is a badge beside the question. Below that, and always with `layout="inline"`, it is a ticket: the same fields side by side in one row. Container queries decide, so a flow in a narrow dialog on a wide screen gets the ticket too.

**The accent color is corrected where it carries text** (`printColors`). A bright color gets dark ink. A color in the middle is darkened until white letters can be read on it. The bars at the top keep the color as it was given.

**The fill of a bar at the top changes its `width`.** With `scaleX` inside a round bar with `overflow-hidden` it looks the same, but the page moves by fractions of a pixel while the height changes, and the browser did not clean up behind the scaled part: pale violet specks stayed on a light page, in two of six walks. With `backgroundSize` and a gradient there are no specks, but the browser has to compile one more program at the first visit. The width costs neither.

**The height of the box really changes.** Questions have different heights, and everything below moves with them. The height is animated as a number, not with a transform, which would stretch the words. While the box grows, it is cut at the bottom edge only. Labels can still fly in from the side.

**Nothing is taken from the hand.** The heading of a question gets the focus after a move, but not when the component appears, and not when an answer is refused. If the text field of "Other…" is empty then, the focus goes there. A refused step says why in a live region and shakes once.

**The keyboard goes all the way.** Digits choose, Enter goes on, Escape in the text field takes back what was typed. The arrow keys choose while they walk through a list of radio buttons, as everywhere in the browser. `autoAdvance` therefore waits when the change came from an arrow key, or nobody could walk to the third option. A held key counts once: the repeats that the browser sends for Enter and for a digit do nothing. Without this, a finger that stays a little too long on Revise walked through all questions that were answered already and approved a second time.

**Every word can be replaced** (`strings`), also the ones that only a screen reader says. The pass lists all chosen labels. The first version wrote "Read files +1".

**It has no ground and no border.** Rows and buttons are a tint of the text color, so it works on every page. The pass is paper in both themes. The double line of the stamp is a border in CSS, but it is a drawing on that paper and not the edge of a box.

**Nothing on it is expensive to paint for the first time.** The browser compiles a small program for every kind of thing it paints, and on a first visit it does so in the middle of an animation. In the first draft of the pass that stopped the picture for 167 ms. Three things were behind it, all measured on the Intel UHD 630:

- The worn ink of the stamp was an SVG `feTurbulence` filter, 138 ms for one program. Now it is a small picture that `stamp.tsx` paints once, with a canvas that scales four layers of random dots. It is used only once it has loaded. Some sites forbid `data:` pictures, and a mask that cannot load would hide the whole stamp.
- A round corner that is painted at an angle costs 37 ms for each kind. So the badge is a layer of its own while it swings (`will-change: transform`). It gives the layer back when it hangs still, because the thin lines of the seal are sharper without it.
- A thin blurred shadow (`0 1px 2px`) costs four to five programs. The labels and the paper have a hard edge of 1 px instead, which suits printed tape and card better anyway.

## Numbers that belong together

| What | Where | Goes with |
|---|---|---|
| `LANDING`, 0.2 s | `decision-pass.tsx` | How long a label flies at the default `stiffness` and `damping`. The badge swings when it lands |
| 0.32 s | `decision-pass.tsx` | The stamp comes after the last label. The hard swing starts 0.1 s later |
| Scale of the page in the flight | `approval-flow.tsx` | The distance is measured on the screen and used inside the flow. On a card of the catalog the flow is drawn smaller, so it is divided by that scale |
| `SLIDE`, 44 | `step-panel.tsx` | How far a question comes in from the side. The confirmation at the end uses it too |
| `@xl`, 36 rem | `approval-flow.tsx`, `decision-pass.tsx` | Badge or ticket. The strap, the slot and the swing belong to the badge only |

## Consequences

- **Speed**, on the Intel UHD 630 at 1920x1080, three runs each, while somebody walks through all questions: 60 fps as before. The script of a frame takes 0.25 to 0.32 ms (before 0.49 to 0.56 ms) and leaves 22 KB of garbage (before 32 KB), because the flight runs in the browser and not in the script. At rest it uses nothing: no layout, no style pass, no garbage.
- **A first visit costs a little more than before.** The longest gap at a cold start is 50 to 67 ms (before 17 to 34 ms). In a cold walk through all questions it is 50 ms (before 17 to 50 ms), with 48 to 50 programs for the chip in 267 to 293 ms instead of 16 in 83 to 97 ms. That is the price of the paper, the seal and the stamp.
- `decided-rail.tsx` is gone. `decision-pass.tsx`, `seal.tsx` and `stamp.tsx` take its place.
- `summarise` in `types.ts` returns every chosen label with commas between them. `travellingOption` and `travelId` are gone: every chosen label flies, and `labelId` names it. A text that somebody typed appears in its place.
- Without `onSubmit` the flow still works and ends with the stamp.
