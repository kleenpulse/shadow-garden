# 0014. Monolith works out its light with formulas

- **Status:** Accepted
- **Date:** 2026-12-24
- **Applies to:** `components/registry/monolith/monolith.tsx`, `components/landing/exhibits/HeroExhibit.tsx`

## Context

The old Monolith was a violet box from `three` that floated over a grid. The owner asked for hero templates that do not look like a copy of something better. The new one shows a single thing: a black stone in shallow water, the low sun almost behind it, and one person at its foot. There is nothing else to look at, so the stone, the fog, the shadow in the fog and the mirror image all have to be right, and they have to run on an integrated chip at 1920 x 1080.

It talks to WebGL2 itself ([ADR 0011](0011-raw-webgl-compiled-in-the-background.md)).

## Decision

**No step by step march.** The usual way to draw a shadow in fog is to walk along the view ray and ask at every step whether the sun reaches it. Here the fog between two points (`clearTo`), the shadow behind the stone (`shadeOf`, `veil`) and the light that falls out of the open door (`spill`) each have a formula. A pixel costs one answer instead of thirty.

**Soft things are drawn small.** `air`, `ripple` and `haze` are drawn at half of the CSS size, whatever the pixel ratio is, because nothing in them has an edge. The ground, the stone and the person are drawn at full size and work out how much of a pixel they cover, so there is no multisampling.

**One kind of target for each program.** A program that draws once into a texture and once to the screen is compiled a second time by the browser, at its first draw.

**The stone is a box with six balls cut out of it** (`CHIPS`). Large balls give the broken corners a clean face. Noise gave them a hairy outline. The stone and its mirror image are two instances of one draw. The mirrored one leaves out the water under the stone, except for 2 cm at the edge. Without those 2 cm single bright pixels show at the waterline.

**The picture is shifted, not tilted**, like the lens of a view camera. The edges of a tall stone never lean, and the text can stand beside a straight line.

**The view does not wander off.** It paces 0.008 radians to each side, so the sun slips behind the stone and comes out again, and the text stays readable. `spinSpeed` is the speed of that pacing. `FASTEST_PACE` limits it in the component, because a link that was shared from the old version can hold up to 0.6. At that speed the view shakes twelve times a second.

**The sun stays at the edge of the stone.** A larger stone hides the sun and a smaller one lets it float free, so the resting angle (`homeYaw`) depends on `scale * zoom`.

**The mist closes after a full walk.** The three banks of mist lie 101.86, 25.46 and -25.46 m behind the stone. That is 4, 1 and -1 repeats of the 160 m texture on the circle you walk on. Every drift is a whole number of repeats in the 3,200 seconds of `LAP`, so the clock can start again without a visible jump and never loses precision.

**The fog behind the canvas is a picture, not a gradient.** `fogPicture` works out 48 x 48 pixels with the formula of the shader and stretches them. A CSS gradient of the same look is the most expensive thing on the page for an NVIDIA card, where Chrome builds a shader for it on a first visit: the page then stands still for 367 to 383 ms instead of 117 to 150. The drawing that replaces a missing WebGL still uses gradients, because it appears only then.

**The start draws one new thing at a time.** The browser finishes a program at its first draw. So there are nine small first draws (three textures and six programs, each of the six on a single pixel), and the next one waits until the graphics chip is done with the last.

**The text picks its own color.** `inkOn` takes dark or light letters from the brightness of the fog, and adds a soft veil when neither is enough. Its two limits (0.53 and 0.386) were found by measuring under the text, not worked out. Exposure rises when you turn away from the sun and drops while the door is open. Both keep the text readable from every side.

**A phone keeps its scroll** ([ADR 0013](0013-a-finger-can-scroll-past-a-hero.md)). A finger or a pen walks around the stone but does not rise. Only a mouse raises the view, because the view does not come back by itself when `autoSpin` is off.

**`[&:dir(rtl)]` and not `rtl:`.** The variant of Tailwind also matches a left-to-right part of a right-to-left page. On the Arabic pages that mirrored the scene under a text that was not mirrored. The selector alone is not enough either: Next compiles `:dir(rtl)` into a list of languages, and a left-to-right part of an Arabic page is still Arabic. So `next.config.ts` keeps `dir-selector` out of that step. In somebody else's Next app the list is right as long as the page sets both `lang` and `dir`. A part that runs the other way needs the same line there, or its own `lang`.

**On the landing page it is night.** The plate there has its own light text, so `HeroExhibit` passes empty texts, a dark fog and a pale moon.

## Numbers that belong together

The text stands on the lines of the picture, so some numbers exist in the shader's setup (`furnish`) and in the CSS. Change them in both places.

| What | In `furnish` | In the CSS |
|---|---|---|
| Middle of the stone | `0.22 * aspect + 0.038` | `61cqi + 1.9cqh`, also in `fogPicture` (`61cqi`) and `Still` |
| Height of the stone | `min(0.62 * height, 1.1 * width)` | `min(62cqh, 110cqi)` |
| Waterline | `WATERLINE` (0.725) | `72.5cqh` and `27.5cqh` |
| Room between text and stone | `max(20, 0.06 * width)`, `142`, `0.18` | the same three in `--stone`; `--column` has the first and the last |

## Consequences

- Every prop kept its name, and nearly every default changed. An old link shows the new scene with the values it carries. A `scale` above 2 still works.
- The script a visitor loads for it (without React) went from 536 KB to 87 KB, or from 135 KB to 31 KB with gzip, because `three` is gone.
- It runs at 60 frames a second on a UHD 630 at 1920 x 1080. One frame needs about 6 ms of that chip at full clock, and the old scene needed 2. The chip lowers its clock when it has time left, so a normal measurement shows 7 to 12 ms.
- On a first visit the page stands still for 0.05 to 0.18 seconds on that chip (it was 0.22 to 0.30) and for 0.12 to 0.15 on an NVIDIA card (it was 0.62 to 0.65).
- The file is about 2,050 lines long, two fifths of them shaders. That is the price of no library and no picture files.
- With `scale` and `zoom` both at their highest on a phone, the small note under the button has a contrast of only 3.3 to 1.
- `:dir()` needs Chrome 120 or Safari 16.4. In an older browser only right-to-left pages look wrong.
