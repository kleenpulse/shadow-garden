---
"motion-garden": patch
---

Eight hero templates follow a page that is right to left through its CSS alone.

- **Grid Horizon, Hanami, Liquid Chrome, Monolith, Penumbra, Silvergrass, Tidal and Warp Run** mirrored their picture only when the page had `dir="rtl"`. On a page that says `direction: rtl` in its CSS the words and the pointer changed sides and the picture stayed where it was. Now all three go together.
- The same goes for a left-to-right box inside an Arabic page of a Next.js app with the usual settings, where the picture was mirrored by mistake.
