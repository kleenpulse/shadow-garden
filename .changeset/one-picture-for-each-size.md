---
"motion-garden": patch
---

21 components draw once for each step of a drag instead of twice, among them Aurora, Prism, Refract, Quicksilver, Kusanagi and Sky Lanterns. The loop hook draws right after a change of size now, so their own paint was a second picture that nobody saw. They look the same. If you copy one of them again, copy `use-animation-loop.ts` with it: with an older copy of the hook the canvas is empty for one frame while its box changes.
