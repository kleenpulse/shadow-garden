---
"motion-garden": minor
---

Infinite Canvas is made new. It is a pinboard now: cards hang from pins, a card that you carry swings around your finger, and red thread hangs between the cards that belong together.

- `links` ties cards together. The thread gives way while you carry a card and is tied again where you put it down.
- From far away every card shows its `title` in large letters, so the board turns into a map. A click on a card brings you close to it.
- `onNodeMove` tells you where a card was put down. Before, there was no way to save the board.
- The wheel no longer takes the scrolling away from the page. It zooms when the board has the focus, or while Ctrl is held.
- Carry a card to the edge, and the board moves along.
- Buttons, links, fields and lists inside a card work, and cards can be moved with the arrow keys. A link to an anchor and `scrollIntoView` find a card, wherever it hangs.
- The small map can be dragged, draws the threads too, and has buttons to zoom and to show everything.
- The board shows all of its cards at the start. `backdrop` has the new value `cork`, which is the default. `dots`, `lines` and `none` still work.
- It brings its own colors for a light and a dark page. The old one used color names that only exist on this site.
- If you copied it, take `infinite-canvas.tsx` again and copy the five files next to it.
