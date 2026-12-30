---
"motion-garden": patch
---

A canvas is sharp again after its parent has scaled in, and after the density of the screen has changed. Before, a card that came in from 95 % left it 5 % too small, a dialog that opened from `scale(0)` left it empty, and a page zoom left it soft when its box had a fixed size. The repair is in `hooks/use-animation-loop.ts`, which comes with every animated component.
