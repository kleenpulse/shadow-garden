---
"motion-garden": patch
---

A canvas no longer goes empty while its box changes size. 17 components were gone for as long as somebody dragged the edge of the window, among them Black Hole, Waves, Ribbons, Ferrofluid, Weave and Patchbay. The loop hook draws now in the same turn in which the size changes. A drag still costs one draw per frame.

The loop hook has a new option, `resizesWith`: a second box that calls for a new size, such as the words over a scene. Hanami, Penumbra and Silvergrass use it and no longer run a second loop for their words.

Plus Grid keeps the strength of every cross when its box changes size. It used to throw the dice again. Eclipse Flare can draw a new size in the middle of its entrance without ending it, and Mycelium without fading its trail.

With reduced motion, Weave keeps its last picture until its sheet hangs in the new size. Before, it was empty for a whole drag and for about 0.4 seconds after it.
