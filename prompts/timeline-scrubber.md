The film itself and the callbacks are not in the props table:

- `paintFrame(context, time, width, height, isHead)` paints one moment into a 2D context. The strip, the magnifier over the head and the bar at the bottom are all made from it. `isHead` is true for the magnifier and false for a frame of the strip. If the moment is not ready yet, return `false`, and the component asks again a little later. Without `paintFrame` there is no film, only the ruler, the markers, the sound and the bar.
- `frameAspect` is the width of a frame divided by its height, 16 / 9 by default.
- `filmKey` is any string or number. The strip is kept once it is painted, so pass another key when the film has changed.
- `wave` is the sound, a list of loudness values from 0 to 1 over the whole length. 200 to 2000 of them are enough.
- `markers` is a list of `{ id, time, label, color }`. `color` is optional. The head snaps to them, and each one is a button.
- `defaultTime` is where the head starts, and `autoPlay` starts playing at once, but not for visitors who ask for less motion.
- `onTimeChange(time)` comes from the animation frame, up to 60 times a second while the head moves, and also while the component is off screen. Write to a ref, a canvas or a video in it, and do not set React state. It does not come when the component appears.
- `onPlayingChange(isPlaying, pace)` comes when the film starts or stops to run: by the play button, by a key, at the end without `loop`, and while somebody holds the head. It is `false` when they take the head of a running film, and `true` when they let go. It also comes when the pace changes. `pace` is 1, then 2, 4 and 8 with the L key, and below 0 with the J key, when the film runs backward. It does not come when the component appears, so with `autoPlay` start your own film yourself.
- `ref` gives you `seek(time)`, `play()` and `pause()`.
- `label` is the name of the slider for screen readers, and `strings` holds the names of the buttons: `play`, `pause`, `start`, `end`, `back`, `forth`, `closer`, `wider` and `marker(label)`. Translate them with the rest of my page.

For a video, use two elements with the same source: the one my visitors see, and a hidden one that is sent from frame to frame for the strip. The magnifier shows what the visible one shows:

```tsx
"use client";

import { useRef } from "react";
import TimelineScrubber, { type PaintFrame } from "@/components/registry/timeline-scrubber/timeline-scrubber";

export function Player({ src, seconds }: { src: string; seconds: number }) {
  const shown = useRef<HTMLVideoElement>(null);
  const strip = useRef<HTMLVideoElement>(null);

  const paintFrame: PaintFrame = (context, time, width, height, isHead) => {
    const video = isHead ? shown.current : strip.current;
    if (!video || video.readyState < 2 || video.seeking) return false;
    const isThere = Math.abs(video.currentTime - time) < (video.paused ? 0.05 : 0.3 * video.playbackRate);
    if (isThere || isHead) context.drawImage(video, 0, 0, width, height);
    if (isThere) return;
    video.currentTime = time;
    return false;
  };

  const run = (isPlaying: boolean, pace: number) => {
    const video = shown.current;
    if (!video) return;
    video.playbackRate = Math.max(1, pace);
    if (isPlaying && pace > 0) video.play().catch(() => {});
    else video.pause();
  };

  return (
    <div>
      <video ref={shown} src={src} muted loop playsInline preload="auto" className="w-full" />
      <video ref={strip} src={src} muted playsInline preload="auto" className="hidden" />
      <TimelineScrubber duration={seconds} paintFrame={paintFrame} onPlayingChange={run} label="Position in the video" />
    </div>
  );
}
```

Browsers do not play a video backward. So while the film runs backward this player lets the video stand, and the magnifier moves it from frame to frame. The empty `catch` is for a `pause()` that comes right after a `play()`, which browsers report as an error.

A video from another address works too. The component only draws the pictures and never reads them back.

The component is as wide as its parent and as high as its rows.
