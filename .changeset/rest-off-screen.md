---
"motion-garden": minor
---

Components stop drawing while they are scrolled out of view.

- 67 more components rest when they leave the screen and go on when they come back: every background that draws frame by frame, the text animations, the instruments (Black Hole, Swarm, Telemetry, Pathfinder and the others) and the hero templates that did not do it yet. Nothing changes while a component is in view. A page with several of them no longer pays for the ones nobody sees.
- An entrance below the fold starts when you scroll to it. Inscribe, Flipdot, Swarm, Smoke Field or Turing had often finished before anyone was there.
- Dot Field and Cinders measured the speed of the pointer with a timer, 50 times a second, in view or not. They do it in the frame now. The dot in the header of Ledger and the shimmer of Stream run on the compositor of the browser, so they cost the page no script. Pause now stops that shimmer too.
- Live Activity, Timeline Scrubber, Keycast and Intro Animation go on out of view on purpose. Stream rests only while it replays in a loop, and Lens only while it is bounded: without bounds its glass stays on the screen.
- Copy for Agent told every agent to halt the loop off screen. For the components with the loop hook it now says that the loop rests by itself, or why it does not.
- If you copied one of these components earlier, your copy does not change. To get this, copy the component again together with `use-animation-loop.ts`, or pass `haltOffscreen: true` in your copy.
