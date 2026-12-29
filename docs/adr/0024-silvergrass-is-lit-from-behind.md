# 0024. Silvergrass is lit from behind by one moon

- **Status:** Accepted
- **Date:** 2026-12-26
- **Applies to:** `components/registry/silvergrass/silvergrass.tsx`, `silvergrass-scene.ts`, `silvergrass-engine.ts`, `silvergrass-shaders.ts`, `silvergrass-field.ts`, `silvergrass-wake.ts`, `silvergrass-geese.ts`, `silvergrass-moon.ts`, `silvergrass-print.ts`

## Context

The old Silvergrass was a field of blades with a violet light around the pointer and a camera that turned around the field. It answered the hand, but it had no picture: every blade was a tapered strip, the light came from nowhere, and a still of it could have been any grass demo. The owner asked for hero templates that do not look like a copy of something better.

The new one is one picture: the grass that is called silver grass, with real plumes, in front of the harvest moon. It talks to WebGL2 itself ([ADR 0011](0011-raw-webgl-compiled-in-the-background.md)).

## Decision

**The moon is the only light, and it stands behind the grass.** Plumes near it glow warm from inside, the ones beside it are silver, the far ones melt into mist. Grass passes through a tone curve with a ceiling, so with the default colors it reaches at most 0.97 of the light of the moon. The ceiling belongs to the grass and does not follow `glowColor`: with other colors the grass can be brighter than the moon. A light `skyColor` is darkened (`nightOf`), or the words would lose their contrast.

**A drag walks and hardly turns.** The moon has to stay in the picture, because without it there is no light. So a drag moves you along the field, for ever if you like (the field repeats, `periodAt`), and turns the view by at most 0.11 rad, and by 0.06 toward the words (`TURN_LIMIT_AT_WORDS`), or by the free way between the moon and the words when that is less (`turnAtWords`). So a drag never brings the moon under them. After release the moon and the height come home by themselves. That is also why `autoSpin` is a slow sway now and not a turn.

**The plumes are grown once, and the same numbers draw them and wrap them.** `growPlume` makes seven kinds. The shader combs a sheet of them, and their outline (`hull`) gives the mesh of each plume, which saves about a fifth of the painted area in the small sizes. Plumes nearer than 2.5 m read a second, blurred sheet. That is depth of field for the price of a texture.

**The plants are sorted once, from far to near.** There is no depth buffer and no multisampling. Thin strips carry an empty margin, and that is their smooth edge.

**The grass is moved by springs on the processor.** A grid of 96 by 24 cells (`WAKE`) lies over the field, its rows closer together near the viewer. The hand, the rings of wind and the lane push the cells, and a row that has come to rest is skipped. The second number in each cell is the silver flash. The springs run in steps of 1/120 s at most, so they do not depend on the frame rate.

**The walls of the lane slope more in the distance** (`lying` and `upright` in `moveRow`). A cell of the grid is 5 cm wide near the viewer and 69 cm at the crest. A slope narrower than a cell looks like a fence.

**An upright box works the other way round.** The open lane lifts the moon a little, where the words stand beside it. On an upright box they stand above it, so there the moon and the horizon sink instead (`SINK`). The stylesheet alone decides which of the two it is, and the scene reads the answer from the alignment of the text.

**The start works in single steps, one per frame** (`start` in `silvergrass-engine.ts`). Six small programs bake textures while the big ones still compile, and heavy bakes are cut into strips. The numbers of rounds in the loops of the noise and the moon come in as uniforms on purpose: with fixed numbers the Windows compiler unrolls the loops, and the moon alone took more than 1.7 s. Firefox has no `KHR_parallel_shader_compile`, so there one fence stands behind the last program and is asked once per frame. In four first visits the page stood still for 0.17 to 0.36 seconds in all before the first picture, and with the old hero for 0.62 to 0.98. The price is that the picture comes after 1.5 to 2.5 seconds there instead of 0.7 to 1.0.

**The words come in by the color of their ink, and the button unrolls by a clip.** Opacity on the words cost 117 to 200 ms on an NVIDIA card on a first visit, and a scale on the button one more pipeline of about 45 ms. On a page from a server the words and the button stand there from the first paint and nothing moves them. Only a hero that is made in the browser lets them come in ([ADR 0028](0028-the-words-of-a-hero-stand-in-the-html.md)).

**The moon is made in code.** 31 seas and 14 craters with rays (`silvergrass-moon.ts`) are baked once at 1024 pixels. A small photo was tried first: it was pale and soft on a sharp screen, and it needed a credit.

**A weak chip gets fewer pixels, and only if that helps** (`easeLoad`). Two rounds of 50 frames over 20 ms bring as many pixels as would take 13 ms, at least 45 % of them and at most 2.1 million. If the next round is not a tenth faster, the full size comes back. Below about 16 frames a second the picture stays small for now, even if that did not help. The full size gets another trial after 15 seconds, then after 60, then after 240, so a computer that was busy for some seconds gets its sharp picture back, and a really weak chip pays 3 to 4 slow seconds per trial. The verdict belongs to the box it was made in. When the box grows past one and a half times that size (`MUCH_LARGER`), for example into fullscreen, the full size comes back and is judged again.

**A finger scrolls past it.** Up and down belongs to the page, a sideways pull of more than 6 px takes hold of the field ([ADR 0013](0013-a-finger-can-scroll-past-a-hero.md)). When the browser takes the finger away, the walk of that gesture is undone (`undo`).

**No WebGL, still the field.** `drawStill` draws the same moon and 2,600 plumes without leaves on a 2D canvas, like a woodblock print. It stands still, and `density` does not change it.

**With reduced motion nothing travels, but the grass still answers.** It leans away from the mouse in one step, a drag moves the walk in one step, and then the loop rests.

## Numbers that belong together

| What | Where | Goes with |
|---|---|---|
| 34 m to the crest (`CREST`) and its height of 2.9 m | `silvergrass-field.ts` | The scene, the springs, the shaders and the print all read them |
| 3 s for the open lane (`LANE_TIME`), 30 m/s and 17 m/s for its two waves | `silvergrass-scene.ts` | The button in `silvergrass.tsx` stays open for the time that `part` hands back plus 0.2 s |
| The walls of the lane: grass lies flat up to 0.22 m plus 0.025 per meter of distance, and stands from 0.72 m plus 0.07 per meter on | `moveRow` in `silvergrass-wake.ts` | `LANE` in `silvergrass-field.ts`, the trodden path in the ground: 0.32 m plus 0.055 per meter |
| 8.2 s for the picture on the catalog card | `scripts/posters/takes.ts` | `FIRST_LINE` and `PACE` in `silvergrass-geese.ts`: the geese stand on the moon then |

## Consequences

- `ogl` is gone, and there is nothing to install. The script without React went from 27 to 26 KB (gzip).
- All props kept their names and ranges. `glowColor` has a new meaning: it was the light around the pointer, and now it is the moon and its light. `motes` are loose tufts of grass now, no dots of light. The four colors have new defaults. `geese` is a new control, `ctaHref` and `sceneLabel` are new props without one.
- One frame at 1920 x 1080 costs a UHD 630 5.7 ms at full clock. The old scene took 8.6.
- The longest pause on a first visit, with an empty shader cache: 0.03 to 0.05 seconds on that chip instead of 0.75 to 0.78, and 0.03 to 0.08 seconds on an NVIDIA card instead of 0.67 to 1.07. The scene also shows sooner, after 0.2 to 0.35 seconds instead of 0.7 to 1.1.
- On an NVIDIA card, in a browser that has never drawn this button, the first hover costs 0.14 to 0.16 seconds, the first time the mouse leaves it 0.13 to 0.23, and the first Tab onto it 0.23 to 0.33. This is not cured.
- The tufts in the air run on a loop, and jump every 76 minutes, every 25 with `windSpeed` 3. That is calculated, nobody waited for it.
- It is a lot of source for one hero: nine files with about 2,600 lines.
- The far right of the field, under the words, is dark and calm until a gust runs through it.
