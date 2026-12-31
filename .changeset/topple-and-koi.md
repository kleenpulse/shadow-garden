---
"motion-garden": minor
---

Two new hero templates.

- **Topple** is a run of dominoes that starts beside your button and grows until the last block is sixteen times as tall as the first. A press on the button brings all of them down, the last one makes your headline hop, and the run winds itself back up. Tip any block by hand, sweep over them with a finger, or drag the floor to turn the view. A link (`ctaHref`) opens after 1.4 seconds, or at once on a second click.
- **Koi** is a pond in the shade of a maple, seen from straight above. Hold the pointer still and the koi swim up, stand around it like a star and open their mouths. Move fast and they burst away. A click on the water drops a pellet, and the button throws a handful. The water, its rings and the net of sunlight on the stones are computed, not filmed.
- In both, the words are in the page from the first paint and never wait for the scene, a finger scrolls past, both can be played from the keyboard, and `ctaHref` turns the button into a real link. Both come to rest, Topple after each fall and Koi when nobody has been there for about 45 seconds, and then nothing is drawn. They draw with WebGL2 and need no graphics package.
- On the components page, a card whose piece follows the pointer now knows where the pointer already rests when the piece wakes up.
