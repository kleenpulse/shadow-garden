---
"motion-garden": minor
---

Three hero templates are made new: Tidal, Silvergrass and Penumbra.

- **Tidal** is the open sea an hour after a storm, with real waves, broken cloud and a low sun. The headline floats at the waterline, and a small fishing boat rides it out. A click makes a splash, a drag turns the view, and the button sends one big wave through the picture. `clouds` and `boat` are new controls.
- **Silvergrass** is a field of silver grass in front of the harvest moon. The light comes from behind, so the plumes glow from inside. The grass leans away from the pointer, a click sends a ring of wind across the field, and a drag walks you along it. The button parts the grass up to the moon and puts the wild geese to flight. `geese` is a new control.
- **Penumbra** spells a word with real shadows. Offcuts of brass and black steel hang between one bare lamp and a concrete wall, and only from one angle does their shadow make sense. Drag to turn them, let go, and they swing back to the word. The button sets the lamp swinging.
- All three bring their own headline, text and button as props (`title`, `subtitle`, `ctaLabel`, `ctaHref`, `onCtaClick`). An empty text leaves its part out. There is nothing to install any more: `ogl` and `three` are gone.
- On a phone, a finger scrolls past them, and a sideways pull plays with the scene. They rest while they are scrolled out of view.
- All controls keep their names. Only `quality` of Tidal is gone, and its `sunHeight` ends at 0.34 now. The colors have new defaults. A link you shared before shows the new scene with the values it carries. If you copied one of them earlier, your copy does not change. The new versions also need the new `use-animation-loop.ts`, because they use the `haltOffscreen` option.
