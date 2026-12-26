# 0018. Warp Run is a window, and the jump bends the sky

- **Status:** Accepted
- **Date:** 2026-12-25
- **Applies to:** `components/registry/warp-run/warp-run.tsx`, `warp-run-flight.ts`, `warp-run-sky.ts`, `warp-run-shaders.ts`

## Context

The old Warp Run was a tunnel of violet streaks that ran past a title from the first second to the last. It moved all the time, so nothing ever happened. The owner asked for hero templates that do not look like a copy of something better. The new one is a place before it is an effect: you look out of a ship over the night side of a planet, and the button takes you to the next of seven worlds.

Such a jump needs up to 36,000 stars, a planet with clouds and air that fills half of the picture, and a text that leaves and comes back. All of it has to run on an integrated chip at 1920 x 1080.

It talks to WebGL2 itself ([ADR 0011](0011-raw-webgl-compiled-in-the-background.md)).

## Decision

**A frame is two draws.** The first one puts the 4,000 city lamps and all stars into a small target that can hold very bright light (`STAR_VERTEX`). The second one fills the screen: planet, clouds, air, moon and Milky Way, with the stars added on top (`SCENE`). Clouds, stardust and the Milky Way are baked into textures once, while the shaders compile.

**The jump bends the sky, it does not stretch a picture.** Every star has a place. Speed pulls all directions toward the course (`bend`), turns the light ahead blue and the light at the sides warm (`shift`, `hueOf`), and each star draws a thread from where it was when the shutter opened to where it is now. Flight pushes the stars out while the bending pulls them in, so there is a moment where both cancel. The power of 1.25 on `surge` puts that moment into the short dark after the press.

**One shutter for everything that moves.** `openFor` is the exposure of the flight and of the bending, or short and long threads would mix. While the ship is still slow the shutter stays open longer (`slowness`), because otherwise the first threads are short blunt bars. `extraLight` keeps a long shutter from making the flight darker. The 5 in it is 1 / 0.2, one over the default of `streakLength`, so the default picture does not change.

**A jump has fixed marks**, as shares of its length:

| Share | Name | What happens |
|---|---|---|
| 0.12 | `BLINK_AT` | The short dark |
| 0.42 | `CORRIDOR_AT` | Only threads are left on the screen. The button's own action runs here, and a link opens here |
| 0.52 | `SWAP_AT` | The next planet takes the place of the old one, 110 radii away (`FARTHEST`), so nothing pops in |
| 0.82 | `ARRIVING_AT` | `onArrive` is called. The words are still hidden, so a parent can change them unseen: `announce` puts the new words into the page before `showCopy` lets them in |

**No two worlds share a sky.** Each world turns the far stars by its own angle (`starTwist`). A cut to a world also starts at that world's own point of the loop of stars (`place * 0.37`). A jump flies on from where the ship is. A star flies whole laps (`LAPS` = 60), so the counter wraps without a jump and never grows.

**A press always gets an answer.** While the shaders compile, while the hero is paused and after a lost context it cuts to the next world at once. With reduced motion the picture goes dark for a moment and comes back with the next world (`DIP_SECONDS`). A press during the entrance waits for its end and then starts the jump. A pause in the middle of a jump finishes it, or the hero would stand there without its text. The loop rests while the hero is off screen, but not while a press is open (`pressed`), so somebody who presses and scrolls on still gets the action in time. A hero that is hidden while a press is open, in a closed tab for example, answers at once. A click with Ctrl, Cmd, Shift or Alt on a link belongs to the browser: `onCtaClick` runs and the ship stays.

**No code of the page runs inside a frame.** `onCtaClick`, the link and `onArrive` run right after it (`queueMicrotask`). When one of them throws inside the frame, the loop stops for good and the words stay hidden.

**The words hide in one place only**, `data-copy` on the root. With a second one, the Back button once showed the first world under the words of the second.

**The threads in the button are SVG wedges in one flat color.** The same shapes made with `clip-path` and gradients cost seven more shaders for the page, and a first visit on an NVIDIA card stood still for a third to half a second.

**The planet leaves room for the words.** `spotOf` tells the flight where they stand, in the layout pixels of the root and not in the pixels of the screen, so a scaled parent changes nothing.

**Letters move by their number in the line**, times one step (`measureLetters`), and not by their own offset, so the gaps stay even. Joined scripts such as Arabic move by words. A Chinese, Japanese or Korean letter counts as 1.8 letters when the size of the title is worked out.

**A phone keeps its scroll** ([ADR 0013](0013-a-finger-can-scroll-past-a-hero.md)). Only a mouse steers while it hovers, and only a mouse steers up and down. A finger or a pen banks the ship with a sideways pull, and the ship swings back by itself. A `pointercancel` also takes the speed out of that swing (`stopSwing`), and a second finger is ignored. A mouse that moves with no button down lets go of the wheel, because a release can get lost, in a context menu for example.

**A light `backgroundColor` prints the scene as a negative**, dark stars on paper, instead of breaking.

## Numbers that belong together

| What | Where | Goes with |
|---|---|---|
| The rim of the planet in the version without WebGL: 296, 124.6 and 256.9 `cqh`, on a phone 263.9, 56.9 and 247.2 | `Painting` in `warp-run.tsx` | `planet` of the first entry in `WORLDS` and `FOCAL` in `warp-run-flight.ts` |
| 4,600 ms after the click on the catalog card | `lib/card-live.ts` | The default of `jumpSeconds`, 4 s, and a short rest |
| 5 in `extraLight` | `warp-run-flight.ts` | The default of `streakLength`, 0.2 |

## Consequences

- `ogl` is gone and there is no package to install. The script a visitor loads for it (without React) went from 57 KB to 56 KB, or from 18 KB to 21 KB with gzip.
- `density` has new steps (6,000 to 36,000 stars, before 150 to 700), so an old link with a density shows the default of 24,000. `speed` and `streakLength` now start at 0, so the ship can stand still, and their defaults are 0.3 (before 0.2) and 0.2 (before 0.1). `streakColor`, `accentColor` and `backgroundColor` have new defaults. `place`, `jumpSeconds`, `warmColor` and `ctaHref` are new.
- One frame at 1920 x 1080 costs a UHD 630 about 6.6 ms at full clock, in every phase of a jump. The old scene, lines on black, needed 2.3.
- On a first visit the longest pause of the page was 0.07 to 0.08 seconds on that chip, before 0.12 to 0.15. On an NVIDIA card it was 0.05 to 0.17, before 0.12 to 0.17.
- `streakLength` shows nothing at rest below about 0.35, and `density` changes little until the jump.
- Without WebGL there is one still rim of light. The button still goes to the next world, but there is no jump and no ring.
- The picture on the catalog card is taken in the middle of the arrival, 1 s after the start. Outside of 0.95 to 1.2 s it shows a whole dark disc, or no threads.
