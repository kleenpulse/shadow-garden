---
"motion-garden": patch
---

The shaders of 16 components no longer depend on how a graphics chip answers a `smoothstep` whose first edge is the higher one, which GLSL leaves open. They look the same as before.
