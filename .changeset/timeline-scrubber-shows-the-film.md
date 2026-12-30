---
"motion-garden": minor
---

Timeline Scrubber is made new. It shows the film now. Give it a function that paints one moment, and it fills the track with frames, puts the moment under your finger in a magnifier, and draws the sound below. The demo is one day in a city, and you hold the sun.

- New props: `paintFrame`, `frameAspect` and `filmKey` for the pictures, `wave` for the sound, `defaultTime`, `autoPlay`, `onTimeChange` and `onPlayingChange` for your page, `label` and `strings` for every word a screen reader says. All old props keep their names and ranges.
- For a video, `paintFrame` is told whether the magnifier or the strip is asking, and `onPlayingChange(isPlaying, pace)` also says `false` while somebody holds the head. The brief for agents has a player that works.
- `onTimeChange` now comes from the animation frame, only while the head moves. It no longer comes once when the component appears, and it does come when a shorter `duration` moves the head.
- The head lands on a whole frame after a drag, a key or a press, or exactly on the marker it snaps to.
- From 101 frames per second on, the clock has three digits for the frame, so its length never changes.
- Zoom goes from the whole film to a single frame: wheel with Ctrl or Cmd, two fingers, plus and minus, or the ends of the bar at the bottom.
- J, K and L play backward, stop and play faster. The arrow keys move by one frame, with Shift by one second, up goes to the next marker and down to the one before.
- A finger can scroll the page past it.
- Without `paintFrame` it is a timeline with a ruler, markers and sound.
- The files are new: copy `timeline-transport.tsx`, `timeline-overview.tsx`, `timeline-paint.ts`, `timeline-view.ts` and `use-animation-loop.ts` together with it.
