---
"motion-garden": patch
---

Kusanagi, Sky Lanterns and Circuit look the same and run much lighter.

- **Kusanagi** and **Sky Lanterns** start without the long freeze. On a first visit they used to hold the whole page still, for up to 0.9 seconds on built-in Intel graphics. Now it is about 0.1 seconds there. The shaders compile in the background, and a background in the colors of the scene stands in until the first frame. Neither of them needs an npm package any more. Kusanagi that starts paused shows the finished scene instead of the fog of its first moment.
- **Circuit** holds 60 frames a second on the same chip at 1920 x 1080, where it used to run at 35 to 45. At its heaviest settings it goes from about 24 to 59. Right next to a pulse, the one-pixel edge of its trail is a little more violet than before.
- All three rest while they are scrolled out of view. The `useAnimationLoop` hook that ships with every animated component has a new option for this, `haltOffscreen`. If you copy one of the three into a project that already has the hook, copy the new hook file too. TypeScript rejects the option with the old one.
- The WebGL collection now also lists Horizon Aurora and Prism Sweep. They draw with WebGL and need no package, so the page did not find them before.
