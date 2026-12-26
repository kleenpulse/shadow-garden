---
"motion-garden": minor
---

Eclipse Flare is made new.

- It is a plate of a total eclipse now. The threads of the corona follow the magnetic field of the sun, pink flames stand on its rim, and hills lie below in the last light. The button lets the sun break through the valleys on the rim of the moon, one bead of light after the other, and a drag pushes the moon aside. On a light background the picture turns into a negative print.
- It brings its own headline, text and button as props (`title`, `subtitle`, `ctaLabel`, `ctaHref`, `onCtaClick`). An empty text leaves its part out. It does not need `ogl` any more.
- On a phone, a finger scrolls past it, and a sideways drag pushes the moon. It rests while it is scrolled out of view.
- `quality` is gone, because nothing is marched through the screen any more. `captions` is a new control for the notes on the plate. All other controls keep their names. A link you shared before shows the new scene with the values it carries. If you copied Eclipse Flare earlier, your copy does not change. The new version also needs the new `use-animation-loop.ts`, because it uses the `haltOffscreen` option.
