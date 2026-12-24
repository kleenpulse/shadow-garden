# 0013. A finger can scroll past a hero

- **Status:** Accepted. A decision of the owner, 2026-12-24
- **Date:** 2026-12-24
- **Applies to:** `components/registry/kusanagi/kusanagi.tsx`, `components/registry/sky-lanterns/sky-lanterns.tsx`, every hero template that is new or remade, `lib/registry/prompt.ts` (the touch rules of the agent brief)

## Context

A component that is driven by a drag sets `touch-action: none` on the surface that is dragged. Without it, the browser takes the finger for scrolling and the drag ends after a few pixels. That is right for a dial, a card or a cube: there is page next to it, and a finger can scroll there.

A hero fills the screen. On a phone there is nothing next to it. With `none`, every swipe turned the scene of Kusanagi and Sky Lanterns, and the page stayed where it was. A visitor had no way to the content below, except by a swipe that starts on a button.

## Decision

- **A hero uses `touch-action: pan-y`.** A finger that moves up or down scrolls the page, and one that moves sideways turns the scene. The class sits where it sat before, on the canvas.
- **A swipe leaves the view as it was.** The browser needs a few pixels before it decides who gets a gesture, and it hands those pixels to the component. When they tilted the camera, one quick swipe on a screen of 390 x 700 left the horizon of Sky Lanterns 40 pixels lower, and it did not come back. So in these two the up and down part of a drag counts only for `e.pointerType === "mouse"`. A pen is treated like a finger, because it can scroll the page too. A hero whose view goes back to its rest position by itself does not need this.
- **A gesture that the browser takes over throws nothing.** The take-over arrives as `pointercancel`. The speed of the drag is set to zero there, or the camera would coast on after a swipe that was meant for the page.
- **The agent brief says it.** A source with `touch-pan-y` gets its own line, so an agent that adds the component to a project does not "repair" it back to `none`.

Sky Lanterns also threw the camera when the pointer had come to rest before it let go. It now has the check that Kusanagi has: no throw after 90 milliseconds without a move.

## Consequences

- On a phone these two scenes can be turned, but no longer tilted. A mouse does both, as before.
- On 2026-12-24 seven heroes still use `none`, so a finger cannot scroll past them yet: Monolith, Shard Orbit, Grid Horizon, Warp Run, Hanami, Silvergrass and Penumbra. Each of them changes when it is remade, with both parts of the decision. Changing only the class brings the crooked horizon back.
- Smaller components keep what they have, which is `none` for nearly all of them.
- Thirteen backgrounds still use `none`, although a background can fill the screen as well: Waves, Light Rays, Dot Field, World Map Ascii, Constellation, Plus Grid, Cinders, Mycelium, Prism, Sakura Tree, Flock Field, Chladni and Marbling. They are not part of this decision yet.
- Test it with a touch gesture, not with a mouse. On a page that is taller than the screen, a swipe up has to move `scrollY` and leave the horizon where it was. A sideways drag has to turn the scene and leave `scrollY` alone.
