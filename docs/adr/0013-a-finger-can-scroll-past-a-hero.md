# 0013. A finger can scroll past a hero or a background

- **Status:** Accepted. Two decisions of the owner, both on 2026-12-24: first the heroes, then the backgrounds
- **Date:** 2026-12-24
- **Applies to:** `components/registry/kusanagi/kusanagi.tsx`, `components/registry/sky-lanterns/sky-lanterns.tsx`, `components/registry/monolith/monolith.tsx`, every other hero template, every background, `lib/registry/prompt.ts` (the touch rules of the agent brief), `scripts/registry/rules.ts` (`finger-can-scroll-past`). Six backgrounds do more than set the class: `components/registry/light-rays/light-rays.tsx`, `components/registry/marbling/marbling.tsx`, `components/registry/prism/prism.tsx`, `components/registry/sakura-tree/sakura-tree.tsx`, `components/registry/dot-field/dot-field.tsx` and `components/registry/cinders/cinders.tsx`

## Context

A component that is driven by a drag sets `touch-action: none` on the surface that is dragged. Without it, the browser takes the finger for scrolling and the drag ends after a few pixels. That is right for a dial, a card or a cube: there is page next to it, and a finger can scroll there.

A hero fills the screen. On a phone there is nothing next to it. With `none`, every swipe turned the scene of Kusanagi and Sky Lanterns, and the page stayed where it was. A visitor had no way to the content below, except by a swipe that starts on a button.

A background often fills the screen as well. Thirteen of them held every finger that did not land on something above them: Waves, Light Rays, Dot Field, World Map Ascii, Constellation, Plus Grid, Cinders, Mycelium, Prism, Sakura Tree, Flock Field, Chladni and Marbling. On a screen of 390 x 844, a swipe of 260 pixels on any of them moved the page by nothing.

## Decision

- **A hero and a background use `touch-action: pan-y`.** A finger that moves up or down scrolls the page, and one that moves sideways plays with the scene. The class sits where it sat before, on the canvas.
- **A swipe leaves no trace.** The browser needs a few pixels before it decides who gets a gesture, and it hands those pixels to the component. When they tilted the camera, one quick swipe on a screen of 390 x 700 left the horizon of Sky Lanterns 40 pixels lower, and it did not come back. So in Kusanagi, Sky Lanterns and Prism the up and down part of a drag counts only for `e.pointerType === "mouse"`, and the camera of Sakura Tree takes its height from a mouse only. A pen is treated like a finger, because it can scroll the page too. A scene that goes back to its rest position by itself does not need this.
- **A slanted swipe leaves no turn.** Nobody swipes in a straight line, so those first pixels have a sideways part too. One swipe at 35 degrees turned Prism and Sakura Tree by 3.4 degrees, Kusanagi by 3.1, Sky Lanterns by 2.9 and Monolith by 1.4, and the next swipe added to it. So these five remember the turn at the press and put it back on `pointercancel`. With a quick swipe the cancel follows the first move within 1 to 5 milliseconds, so at most one picture shows the turn. All five also listen to the first finger only (`e.isPrimary`). In Prism and Sakura Tree the turn used to jump from one finger to the other. In the three heroes a second finger that landed in the middle of a swipe replaced the turn they had remembered.
- **A slow finger holds the scene for longer.** The browser takes a finger away after about 15 pixels. At 5 pixels per frame that is three frames, and in that time a scene can move more than what the finger turns. So the cancel has to take back everything that followed the turn. In Shard Orbit that is the ring of splinters ([ADR 0017](0017-shard-orbit-bends-light-through-planes.md)). A turn that runs by itself waits for those frames and then goes on. Chladni, Constellation and Flock Field answer the finger until the browser takes it.
- **Ink waits until the finger has shown where it wants to go.** Marbling keeps every stroke for good, so each swipe moved the ink around the finger a little further. Now a finger or a pen pulls only after it has moved 10 pixels sideways (`FINGER_INTENT_PX`) and more sideways than up or down. The first stroke starts where the finger went down, so a real pull loses nothing. A mouse pulls at once.
- **Light Rays puts its aim back.** With `followMouse` on, the rays turn toward a finger anywhere on the page, and they stay there. So the component remembers the aim at the press, and a `pointercancel` restores it.
- **Dot Field and Cinders listen to pointer events, not to touch events.** `touchmove` goes on while the page scrolls, long after `pointercancel` has ended the gesture, so a swipe stirred both of them on its whole way. Now `pointerdown` and `pointermove` bring the pointer to them, and `pointerout` takes it away. The browser sends that one when a finger lifts and when it takes a gesture over. It also ends an old mistake: after a tap, the browser sends a `mousemove`, and the pointer stayed parked on that spot.
- **A gesture that the browser takes over throws nothing.** The take-over arrives as `pointercancel`. The speed of the drag is set to zero there, or the camera would coast on after a swipe that was meant for the page. A field that follows the pointer needs no code for this: a `pointerleave` comes after every `pointercancel`, and that already lets the field go.
- **A rule watches it.** `finger-can-scroll-past` in `check:registry` stops at `touch-none` and `touch-pan-x` in a hero or a background. It came after the last two heroes had been remade, so it needs no list of exceptions. It reads the source without its comments, because Moire explains in one why it does not use `none`.
- **The agent brief says it.** A source with `touch-pan-y` gets its own line, so an agent that adds the component to a project does not "repair" it back to `none`.

Sky Lanterns also threw the camera when the pointer had come to rest before it let go. It now has the check that Kusanagi has: no throw after 90 milliseconds without a move.

The overlay of Light Rays takes the pointer only while `followMouse` is on. An element with `pointer-events: none` is never the target of a touch, so a `touch-action` on it does nothing. The price is that the overlay then also takes the clicks for whatever lies beneath it. With `followMouse` off, clicks go through.

## Consequences

- On a phone Kusanagi, Sky Lanterns and Prism can be turned, but no longer tilted. A mouse does both, as before.
- A swipe up or down no longer stirs any of the thirteen backgrounds. Dot Field and Cinders answer the first touch until the browser takes over, and that is less than what a still press gives. A sideways drag still stirs them all, except Plus Grid: it only reads movement up and down, so on a phone its wave comes from the scroll of the page.
- A finger that goes down on something above the background, such as a title, belongs to the page. A sideways drag that starts there used to go on stirring Dot Field and Cinders. Now it stops with the first pixels.
- Holiday Snowfall is not part of this. It lies over a page and its canvas takes no pointer, so it never holds the page still. It follows a finger on purpose while the page scrolls.
- Silvergrass and Penumbra were the last two heroes that used `none`. They changed when they were remade, with both parts of the decision. Changing only the class would have brought the crooked horizon back.
- Smaller components keep what they have, which is `none` for nearly all of them.
- Test it with a touch gesture, not with a mouse. On a page that is taller than the screen, a swipe up has to move `scrollY` and leave the scene as it was. Swipe at a slant as well, three times in a row, because a small turn only shows when it adds up. A sideways drag has to move the scene and leave `scrollY` alone.
