---
"motion-garden": patch
---

Eleven components move at the same speed on every screen: Constellation, Starfield, Cinders, Plus Grid, Ribbons, Flock Field, World Map ASCII, Dot Field, Mycelium, Turing and Smoke Field. They took one fixed step in each frame, so they ran twice as fast on a 120 Hz screen and slower on a slow computer.

Light Rays, Side Rays, Grainient and World Map ASCII go on after a pause where they stopped. They used to jump to where they would have been without it. A throw of Prism goes as far on a fast screen as on a slow one, and a pointer that rests before it lets go throws nothing. Waves and Black Hole take the same time to run out when they are paused, also on a slow computer. A paused Turing stays as it is when the pointer moves over it.

A dot of World Map ASCII no longer disappears when `drift` is 0 and the pointer stands exactly on it, and neither does one of Dot Field.
