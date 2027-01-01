These props are not in the props table:

- `nodes` are the cards. Every one needs an `id`, a place (`x`, `y`, the upper left corner in px of the board) and its `content`, any React node. `width` is 200 by default, the height comes from the content.
- Give each card a short `title`. It is what you can read from far away, and the name of the card for people who use a screen reader. From far away a click anywhere on a card goes close to it. A card without a title stays as it is.
- `tone` is the color of the paper. `isBare: true` leaves the paper away, for content that brings its own.
- `links` are pairs of ids: `[["idea", "plan"], ["plan", "launch"]]`. A thread hangs between their pins.
- `onNodeMove(id, { x, y })` is called when a card is let go or moved with an arrow key. Save the place there. You do not have to hand it back in `nodes`: the board remembers where every card lies. If you do, it may come late, for example from your server. Any other new `x` or `y` of a card in `nodes` makes it slide there.
- Until somebody moves the board it shows all of its cards, also the ones that you add later. After that the view belongs to the person, until they press 0 or the button with the percentage.
- `strings` replaces the words of the interface: `label`, `keys` (the help that a screen reader says about the keyboard), `hint`, `closer`, `farther`, `all`, `linked(titles)`.
- `paused` and `reducedMotion` keep the board usable and stop everything that moves by itself: no glide, no swing.
- `className` goes on the outer element. It fills its parent, so give the parent a height. The colors of the paper and the ink can be changed there (`--paper`, `--ink`, `--panel`), and the wall takes its color from a `bg-` class. That color has to be solid, unless `backdrop` is `none`.

**The wheel belongs to the page until somebody uses the board.** On a page that scrolls, the wheel zooms only when the board has the focus, or while Ctrl is held. A short hint says so. On a page that does not scroll it always zooms.

**Keyboard:** arrow keys move the board, plus and minus zoom, 0 shows everything. Tab goes from card to card, and the board follows. On a card, the arrow keys move the card, and Enter goes close to it.

**Things inside a card work.** A press on a button, a link, a field or a video with controls never moves the card. Put `data-own` on anything else that needs the pointer for itself, for example a slider of your own. A list inside a card scrolls.

**Cards can be found.** Give something in a card an `id`, and `#that-id` or `scrollIntoView()` brings the board there.

```tsx
"use client";

import { useState } from "react";
import InfiniteCanvas, { type CanvasLink, type InfiniteCanvasNode } from "@/components/registry/infinite-canvas/infinite-canvas";

interface Idea {
  id: string;
  title: string;
  text: string;
  x: number;
  y: number;
  leadsTo: string[];
}

export function IdeaBoard({ ideas, save }: { ideas: Idea[]; save: (id: string, x: number, y: number) => void }) {
  const [done, setDone] = useState<string[]>([]);

  const nodes: InfiniteCanvasNode[] = ideas.map(({ id, title, text, x, y }) => ({
    id,
    title,
    x,
    y,
    width: 220,
    tone: done.includes(id) ? "#cfe3c4" : undefined,
    content: (
      <>
        <h3 className="text-base font-semibold">{title}</h3>
        <p className="py-2">{text}</p>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={done.includes(id)} onChange={() => setDone((all) => (all.includes(id) ? all.filter((one) => one !== id) : [...all, id]))} />
          Done
        </label>
      </>
    ),
  }));
  const links: CanvasLink[] = ideas.flatMap(({ id, leadsTo }) => leadsTo.map((next) => [id, next] as const));

  return (
    <div className="h-160">
      <InfiniteCanvas nodes={nodes} links={links} onNodeMove={(id, { x, y }) => save(id, x, y)} strings={{ label: "Idea board" }} />
    </div>
  );
}
```
