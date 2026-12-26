---
"motion-garden": minor
---

Shard Orbit is made new.

- **Shard Orbit** is a quartz point under a jeweler's lamp. Light goes into the stone, bounces between its faces and comes out in colors, while splinters of the same stone circle around it. Drag to turn the stone, move the pointer to move the lamp, and press the button to send the lamp once around the stone.
- It has three new controls: `rimColor` for the second light, `dispersion` for how far the colors come apart, and `inclusions` for the veils and cracks inside the stone. It no longer needs `ogl`.
- It brings its own headline, text and button as props (`title`, `subtitle`, `ctaLabel`, `ctaHref`, `onCtaClick`). An empty text leaves its part out.
- On a phone, a finger scrolls past it. A sideways drag still turns the stone. It rests while it is scrolled out of view.
- All controls keep their names. `formation` now starts at `halo`, the colors have new defaults, and `zoom` starts at 0.75 instead of 0.6. A link you shared before shows the new scene with the values it carries. If you copied it earlier, your copy does not change. The new version also needs the new `use-animation-loop.ts`, because it uses the `haltOffscreen` option.
