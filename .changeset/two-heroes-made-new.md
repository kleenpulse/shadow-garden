---
"motion-garden": minor
---

Two hero templates are made new: Monolith and Grid Horizon.

- **Monolith** is a black stone, eighteen meters tall, in still water at first light. The low sun sits almost behind it, so its shadow runs through the fog, and one small person at its foot shows how big it is. The pointer leaves rings on the water, a drag walks around the stone, and the button opens it down the middle and lets the light out. It used to need `three`. Without it, the script a visitor loads went from 135 KB to 31 KB with gzip.
- **Grid Horizon** is a wet stone square at sunset. Warm air breaks the low sun into slices, the headline stands on the horizon and is mirrored in the floor, and seven people walk ahead of you. The button sends light through the brass joints until the sun answers. It has three new controls: `mirage`, `wetness` and `walkers`. It no longer needs `ogl`.
- On a first visit, both hold the page still for a much shorter moment than before. Both rest while they are scrolled out of view.
- Both bring their own headline, text and button as props (`title`, `subtitle`, `ctaLabel`, `ctaHref`, `onCtaClick`). An empty text leaves its part out.
- On a phone, a finger scrolls past both. A sideways drag still turns the view.
- All controls keep their names, but most defaults are new. A link you shared before shows the new scene with the values it carries. If you copied one of the two earlier, your copy does not change. The new version also needs the new `use-animation-loop.ts`, because it uses the `haltOffscreen` option.
- Copy for Agent and the shadcn install no longer ask for theme colors that a component does not use. Kanban, Metallic Text, Live Activity, Magnetic Dock and Blueprint Card listed at least one, because the name of a variable (`--kanban-accent`, `--sg-panel`) looked like a class.
