# 0030. Lodestone lays iron along the field of its letters

- **Status:** Accepted
- **Date:** 2026-12-26
- **Applies to:** `components/registry/lodestone/lodestone.tsx`, `lodestone-scene.ts`, `lodestone-letters.ts`, `lodestone-filings.ts`, `lodestone-iron.ts`, `lodestone-shaders.ts`

## Context

Lodestone is a new text component: a headline made of iron filings on a sheet of paper, with the pointer as a second magnet. Particles that fly into the shape of a word are common. What makes iron look like iron is that it does not sit in the letters. It lines up with a magnetic field, bristles at the poles and bridges the gaps between the lines.

It talks to WebGL2 itself ([ADR 0011](0011-raw-webgl-compiled-in-the-background.md)).

## Decision

**The letters are the magnet.** The word is drawn on a 2D canvas where the HTML shows it, and its edges are charged along `axis` (`chargeEdges`): north on one side, south on the other. Charges that are blurred over several distances (`OCTAVES`) give a field that is strong at a letter and runs on far outside of it. Filings lie along that field. Inside a letter the letter's own field is added (`OWN_FIELD`), so the lines run through the pole without turning round. With the opposite sign a pale ring of dots stood around every letter.

**The text is read sign by sign.** A sign is a letter with its marks, skin tones and joiners (`SIGN`). The line it belongs to comes from the row of its own box, because Firefox gives the width of a joined letter to its last code point and WebKit mostly to its first, so a box without a width says nothing. The top of each line comes from the box of a span around the text, because Firefox gives a letter the height of the font that really drew it. `Intl.Segmenter` was tried, but its first call costs 19 to 23 ms in a fresh browser. The nearest `lang` decides the shapes of Japanese and Chinese signs and the capitals of Turkish and Greek. In justified text the gaps between the words are spread, and between the signs in Chinese and Japanese, never the letters.

**A strand is a chain of filings, not a needle.** It is a ribbon of four parts that bends along the field, and its shadow is drawn in the same call. A strand that would close the small hole of an e or an a is shortened step by step, to a quarter at least (`lengthThatFits`). The bright ridge on it is never narrower than one pixel to each side. Below that it fell between the pixels and showed as a row of white beads.

**The filings live on the graphics chip.** Their places are stepped there 120 times a second, and nothing is ever read back. The place where each one belongs is found by the script, cut into slices of 10 and 7 ms while the page settles.

**The heading stays a heading.** Its text is in the HTML and is what a screen reader reads. On a page that comes from a server the plain black word stands there from the first paint, until the first knock turns it into iron ([ADR 0028](0028-the-words-of-a-hero-stand-in-the-html.md)). Without WebGL, after a lost context or after any error in a frame, the plain word is there again.

**A magnet that lies still sinks.** After 1.2 s without a move its strength falls to 18 % (`PATIENCE`, `SUNK`), so the word can be read again under a resting mouse. The next move brings it back.

**It comes to rest.** Friction stops the filings. A hidden magnet passes under the paper twice after `wander` seconds, and then nothing runs until a hand comes. The wait is counted from the last touch (`passAt`) and is looked at in every frame as well as after the rest. So a pass can start while the iron still settles, and a page that renders often does not delay it. Under a mouse that lies still the piece rests after about 7 s.

**A finger scrolls past it.** Up and down belongs to the page, a sideways swipe carries the magnet, and a tap knocks the paper ([ADR 0013](0013-a-finger-can-scroll-past-a-hero.md)). For the keyboard an invisible button lies over the sheet: the arrows move the magnet, Enter and Space knock. Every child on the sheet gets its click, because the mouse is captured only after 8 px of movement with the button down, or when it leaves the sheet. A press on a link, a button, a field or an element with `role="button"` or `tabindex` does not knock the paper (`PRESSABLE`). A press on any other child does.

**A sheet that is turned or scaled is undone.** The transforms of all ancestors are collected (`tiltOf`) when the letters are laid. For the pointer they are read again when the box of the sheet has changed its size, or when the last pointer event is more than 200 ms old. So a card that has turned back answers in the right place. In a parent of scale 0 nothing can be read, and no observer reports the end of a transform. So it looks again after 100 ms, and then more and more seldom, up to once a second.

**A weak chip gets fewer pixels while things move.** The picture at rest is never made smaller for that reason. No picture has more than 3 million pixels, so 2560 x 1440 is drawn at 90 % of its width and 1440 x 900 at a ratio of 2 at 76 %. 1920 x 1080 and a phone of 390 x 844 (the ratio ends at 2) are drawn in full. The entrance is judged sooner and more gently (34 ms instead of 20), because a page is busy while it loads. A verdict from the entrance is kept only when the frames after it were still slow. When the smaller picture runs smoothly for two seconds (under 18 ms a frame), all pixels are tried again, twice at most. Without that, a page that was busy for a second kept the word soft in every later motion of the visit.

## Lines that look useless and are not

| Line | Why it stays |
|---|---|
| The difference between a scene that is `undefined` and one that is `null` | Not built yet, and no WebGL. When both were the same, the plain word flashed at every start |
| `pointer-events-none` on the span around the text | Each edge that a mouse crosses makes React build four events. If the span heard the pointer, there would be twice as many edges |
| `text-wrap-style: balance` instead of `text-balance` | `whitespace-nowrap` in `className` keeps working |
| One pixel of padding on a page from right to left | It lets the observer hear that the page has turned ([ADR 0026](0026-a-hero-on-paper-and-on-a-page-that-turns.md)) |
| `WEBGL_provoking_vertex` set to the first vertex | Values that do not change along a strand are cheaper that way |
| The light on the paper that fades over the last 48 px of each side | The sheet ends in exactly the color of `paper`, so it melts into a page of that color |

## Numbers that belong together

| What | Where | Goes with |
|---|---|---|
| `KNOCK_AT`, 0.62 s | `lodestone-scene.ts` | The delay after which the plain word of a server's page turns clear |
| `STRANDS` and `WIDTH` | `lodestone-filings.ts` | How dark the word is. More strands have to be finer |
| `SEED` | `lodestone-filings.ts` | The look of the whole sheet |

## Consequences

- One frame at 1920 x 1080 costs a UHD 630 9 to 13 ms while a hand moves. It holds 60 frames per second there, and it has little room for a heavy page around it.
- On the catalog card the picture is ready after 0.3 to 0.45 seconds, about twice as long as the fastest neighbors. Placing the strands one by one takes about half of that.
- Each word holds one WebGL context, and a browser keeps about 16.
- `axis` at 0 and at 180 look the same, because iron does not know north from south.
- Automatic hyphens, underlines, vertical writing, `font-variation-settings` and `font-feature-settings` are not copied. In WebKit small caps and `font-stretch` are not copied either, because its canvas has no such properties. A soft hyphen that the author typed is drawn at the end of a line. The weight has to be set with `font-weight`.
- After a stroke the filings creep back until friction stops them, each a hair away from its old place. The word reads the same, but a comparison pixel by pixel finds a trace. A drag that the browser takes away ends like one that is let go.
- With children written in JSX, every render of the parent costs one drawn frame at rest, because the children are new each time.
- A sheet of a fixed size keeps its old sharpness when the visitor zooms the page or moves it to a screen of another density. The shared loop hook measures that way for every piece.
- The agent brief explains `text`, `className`, `as`, `children` and `knockLabel` in `prompts/lodestone.md`, because they are not in the props table.
