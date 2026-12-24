# 0012. Circuit draws its trails as bars

- **Status:** Accepted
- **Date:** 2026-12-24
- **Applies to:** `components/registry/circuit/circuit.tsx`

## Context

Circuit used to collect the trails of all pulses into one path per color step and stroke that path. On paper it was the cheapest way: ten strokes a frame. On an integrated Intel chip (UHD 630) it was the most expensive one. The pieces of such a path do not touch each other and lie all over the board, and the cost grows with the area they span, not with the few pixels they paint. At 1920 x 1080 the component ran at 35 to 45 frames a second, depending on what else the machine was doing, and at its heaviest settings at 24 to 25.

Many small strokes are no way out. A few hundred of them are cheap, but the browser does not batch them. With one stroke for each piece the default settings run at 60 frames a second, but the heaviest ones need about 3,400 canvas calls a frame and stay at 27. `fillRect` and `drawImage` are the two calls the browser does batch.

## Decision

- **A trail is a row of bars.** Every straight piece of a trail is one `fillRect` for the glow and one for the core. A trace runs in eight directions only, so the flat and upright pieces are drawn on the plain canvas and the diagonal ones on a canvas turned by 45 degrees. Either way a bar is an upright rectangle.
- **Light on the same copper counts once per color step.** Two pulses can share a trace, and near the pointer they often do. One path covers a place once, however many of its pieces lie there. Bars are added up, so two trails on top of each other would burn brighter and look broader. That is why the trails of one trace are gathered first, merged for each step, and only then cut into bars.
- **A bend is a stamp.** Two bars that meet at a corner leave a notch on the outside and overlap on the inside, and because light is added up, the overlap shows as a bright spot. So both bars stop short of the corner, by `tan(turn / 2)` times half their width, and a small picture of the joint fills the gap. The joints (eight directions, four turns, two widths) are painted once per size, pixel ratio and color, into the `bends` canvas.
- **A color step may end inside a joint.** The stamp then belongs to the step that holds the corner, and the bar of the other step makes room for it.
- **A vertex without a turn gets no stamp.** The first vertex after a chip is one of those. A stamp there shows as a wedge in the middle of a straight line.
- **All bars, then all stamps, then all heads and glows, then rings and chips.** Everything is added up (`lighter`), so the order does not change the picture. Calls of one kind in a row are what the browser batches.
- Rows, pulses and points are reused from frame to frame. What is left is 5 to 12 KB of garbage a frame, and about 20 KB at the heaviest settings, because the browser boxes some of the fractional numbers that the canvas is handed.

## Consequences

- 60 frames a second at 1920 x 1080 on the same chip, and 59 to 60 at the heaviest settings (`cellSize` 12, `density` 1, `pulseRate` 4, `trail` 240), which is about 4,900 canvas calls a frame.
- The work moves from the graphics chip to the script. A frame takes 0.6 to 1.1 ms of script instead of 0.5 to 0.7, and 4.6 to 4.9 ms instead of 2.3 to 2.4 at the heaviest settings.
- The picture stays the same except for two small things: a few pixels in a joint where a color step ends, and the smoothing of edges. A bar is smoothed before its light is added, a path was smoothed after it. Next to a pulse head, the one-pixel edge of the core is a little more violet and less gray than before. Below a `cellSize` of about 18 at pixel ratio 1 the core is less than two pixels wide, so most of it is edge, and the shift covers more of its width.
- Do not merge the bars back into a path, and do not stroke the trails one by one. A strong graphics card hides the difference, so measure on an integrated chip before you change `paintTrails`.
- A new direction, or a turn sharper than 90 degrees, needs new stamps.
