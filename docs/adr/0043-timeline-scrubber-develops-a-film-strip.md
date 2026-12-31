# 0043. Timeline Scrubber develops a film strip from one function

- **Status:** Accepted
- **Date:** 2026-12-30
- **Applies to:** `components/registry/timeline-scrubber/timeline-scrubber.tsx`, `timeline-paint.ts`, `timeline-view.ts`, `timeline-overview.tsx`, `timeline-transport.tsx`, `timeline-scrubber-preview.tsx`, `timeline-scrubber-preview-day.ts`

## Context

The first Timeline Scrubber had a ruler, five diamonds and an empty gray bar. It could play, snap, zoom and follow, but there was nothing to scrub through, so nobody saw why they would want it.

The new one shows the film. The demo is one day in a city: drag the head, and the sun goes down over the water.

## Decision

**One function draws everything.** `paintFrame(context, time, width, height, isHead)` paints one moment. The strip, the magnifier over the head and the bar at the bottom are made from it. So the component works for a video, a canvas animation, a chart or a game replay, and knows about none of them. If a moment is not ready yet, the function returns `false` and is asked again: in the next frame at first, and then after a quarter of the time it has already waited, at most one second. So a picture shows at most a quarter later than the film needs, and a film that never answers costs one question per second. A new moment starts at zero, and the strip and the magnifier are counted separately. Without `paintFrame` the component still has a ruler, markers, sound and the bar.

**The function knows who asks.** `isHead` is true for the magnifier and false for a frame of the strip. A video needs this. It can only stand on one time, so the strip gets a hidden second video that is sent from frame to frame, and the magnifier shows what the visible one shows. With one video for both, each would pull it to its own time and neither would ever be ready. The brief in `prompts/timeline-scrubber.md` has this player in 30 lines.

**The strip is developed, not drawn.** `openFilm` keeps finished frames by zoom level, as map tiles do. Level 0 has as many frames as fit the track side by side, and each level has twice as many as the one before. A frame of a new level fades in over the coarser frame that covers the same time (`find` looks up through the levels), so a zoom never shows a hole. At most 5 ms of a frame go into developing. The store holds 240 frames or 16 million pixels (64 MB), whichever comes first. When it is full, the frames that nobody has needed for the longest time go. A frame that the track or the bar at the bottom needs now always stays, even above the limit, or else each pass would throw out what the next one makes again. A cell of the strip is as wide as it is high, and narrower for an upright film.

**The view is two numbers,** where it starts and how long it is. Everything that moves the view (wheel, pinch, bar, keys, follow) only sets a goal, and one easing goes there. A zoom keeps the time under the pointer in its place (`zoomAbout`).

**Time belongs to the loop, not to React.** Playing or dragging moves the head, the clock and the sound by direct writes. React hears once per second while it plays, and at the end of a drag, for the words of the screen reader. `onTimeChange` runs with every frame, also while the piece is off screen, because the page may show the film somewhere else. It compares with the time it told last, so the page also hears when a shorter `duration` moves the head, and it hears nothing on mount. Nothing is painted then (`isSeen`).

**A held head stops the film.** While somebody holds the head, the time stands still, and a video on the page has to stand with it. So `onPlayingChange` says `false` when a hand takes the head of a running film and `true` when it lets go. Its second value is the pace, for J and L. The calls come inside the event and not from the next frame, because some browsers let a video with sound start only from there.

**The ruler takes its ink from the page.** A canvas does not follow a theme switch by itself. It has a color transition of 1 ms, and the end of it is the signal to draw again. That works for every way in which a page changes the color, not only for a class on the root element. The transition is `!important`, because next-themes switches all others off while it changes the theme.

**CSS keeps the magnifier inside.** The head has one number, `--at`, from 0 to 1. The magnifier and the pill with the time clamp themselves between the edges of the track with container units and their own width in percent. So they stay inside in the HTML from the server too, and the pill can grow with a transition while it touches the edge.

**A flag shows its name only where it has room.** Each flag reaches to the next one and is a container of its own. Below 3 rem only its colored edge is left, so names never lie on each other, at any zoom.

**The magnifier appears with its first picture.** Until then it is transparent. It used to be an empty gray box for the first moments, and its shadows were part of the page's first coat.

**The whole track is one slider** for the keyboard: arrows move by one frame, with Shift by one second, up goes to the next marker and down to the one before, J, K and L play backward, stop and play faster, plus and minus zoom. A held key goes on with every repeat, but Space, J and L count once (`ONCE`), or a held Space would start and stop the film 30 times a second. The same goes for Enter on the play button. At a marker the slider also says its name. The flags are buttons and lie next to the slider, not inside it, because a screen reader may skip what is inside a slider. The keys work on them as well, only Space stays theirs.

**A finger can scroll the page past it.** On touch, the track waits for 6 px of sideways movement before it takes the drag. Two fingers zoom.

**The panel in the demo has a hairline ring.** It floats over a picture whose colors it does not control, which is the exception the design rules make for floating layers. The component itself has none.

**The demo is drawn by one shader** (`timeline-scrubber-preview-day.ts`), in a large canvas for the stage and a small one for the frames. It works from front to back: bridge, houses, hills, and the sky only where something of it is left. The part of the stage behind the panel is not drawn at all (four strips around it, `scissor`). Its place is measured in layout pixels, so it also fits when a parent scales the stage. Together that took the worst graphics time from about 14.6 to 11 ms per frame on the Intel chip at 1920x1080. The mean is about 5.5 ms. The noise for the clouds is made in slices while the shader compiles. The scene opens two frames after the page (`FIRST_COATS`), so that its first calls do not wait behind the page's own first coat. In three cold starts each, the longest gap at the start then has a median of 83 ms instead of 117, and the worst was 133 ms both times. Without WebGL the frames show a plain sky by the hour. The sky is a table of colors by the hour. The windows of the houses go on and off at hours of their own. In a small frame each house has fewer and larger windows, so that they never get smaller than about 2.7 pixels and do not turn into noise.

## Numbers that belong together

| What | Where | Goes with |
|---|---|---|
| `LENS`, 7 | `timeline-scrubber.tsx` | How far the magnifier reaches over the strip, above and below. The room between flags, strip and sound is made from it |
| `EDGE`, 28 | `timeline-scrubber.tsx` | At the left and right 28 px a drag moves the view, and a page turn puts the head there |
| `most()`, 14 px a frame | `timeline-scrubber.tsx` | The closest zoom: one frame of the film is 14 px wide |
| `DEVELOP`, 260 | `timeline-paint.ts` | Milliseconds a new frame fades in |
| `MOST_FRAMES`, 240 and `MOST_PIXELS`, 16 million | `timeline-paint.ts` | What the store of frames holds, unless the view needs more |
| `HOLD`, 12 and `LEAST`, 14 | `timeline-overview.tsx` | Width of the grips and of the smallest window in the bar at the bottom |

## Consequences

- On the Intel chip at 1920x1080, with the head held and dragged, both versions keep 60 frames per second with a longest gap of 17 to 18 ms. The scripts take 0.3 ms per frame, React renders once per second instead of 30 times, and a frame leaves 3 KB of garbage instead of 34. The film costs the main thread about 1.7 ms more per frame than the empty bar did.
- `paintFrame` runs on the main thread. A slow one makes the strip appear more slowly, but it never blocks for more than one frame of the strip at a time.
- When what the function draws has changed, pass another `filmKey`, and the strip is developed again.
- On a page that runs from right to left, the panel turns around, but time still runs from left to right: the track, the bar, both clocks and the play buttons keep `dir="ltr"`. Only the names of the markers follow their own language.
