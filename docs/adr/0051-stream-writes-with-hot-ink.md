# 0051. Stream writes with hot ink

- **Status:** Accepted
- **Date:** 2027-01-01
- **Applies to:** `components/registry/stream/` (`stream.tsx`, `stream-words.ts`, `stream-pen.ts`, `stream-ink.ts`, `stream-preview.tsx`)

## Context

The first Stream played a fixed text: gray bars while it thought, then words that faded in from a blur, inside a box with a border. It could not do the one thing it is named after. A text that grew started from the beginning with every new piece, so nobody could connect it to a model. Every word was a React render and a `motion` spring, the rhythm came from `Math.random`, and a screen reader heard every word on its own.

## Decision

**A new word is hot and cools down.** It leaves the pen white hot, turns to the accent and ends as plain ink. The heat says how new a word is. So the eye finds the place where the text grows without a loud caret, and the trail shows how fast the text comes.

**On a light page the heat runs the other way.** White would not be seen there, and a pale accent cannot be read. So a word arrives in a dark, strong accent and dries to ink. Any accent can be read, a yellow one too, because only its hue and its strength are taken: the lightness is at most 0.5 on a light page and at least 0.7 on a dark one (`--white-hot`, `--red-hot`, both in `oklch`).

**The newest word is the brightest.** It is sharp and at full heat a tenth of a second after it left the pen (`ARRIVE` in `stream-ink.ts`), whatever `coolMs` says. When the way out of the blur was a part of the cooling, four words behind the pen were still ghosts, and there was a hole between the text and the pen. It leaves the blur in three steps (`arrive`). Every size of a blur is a program of its own for the graphics chip, and a smooth way out compiled a new one in nearly every frame of a first visit, up to 50 ms each.

**The pen lights the page.** A soft light lies behind the text and follows the pen. It stands outside of the scrolling box, or the box would cut it off in a straight line, and it goes out when the pen is out of view. The loop of the piece moves it (`glide`), so a pause holds it too. It was a CSS `transition` first. That started again with every word and cost as much as all the words that fly in. Its color is mixed in sRGB. For one color that only gets thinner the picture is the same as in oklab, but the program compiles in 6 ms instead of 20.

**The box is larger than the text.** A box that scrolls cuts off what it holds, and light that ends in a straight line looks broken. So the sheet keeps 0.75em free at both sides and 0.4em above and below, as far as a glow reaches. The box is pulled out by the same amount above, below and at the start, so the text still begins at the edge of the component. At the end it is not pulled out: a box that sticks out there can give the page a scroll bar.

**The pen waits as an ember.** While there is no text the pen is a small glowing dot at the place where the first word will stand. Gray bars promise a layout that nobody knows yet.

**The text may grow.** When the new `text` starts with the old one, the pen goes on. A model sends its text in uneven lumps. The pen writes at its own speed plus a part of the backlog, so it is about 0.7 s behind at most and never stops and jumps (`CATCH_UP` in `stream-pen.ts`). A line that is finished is read once (`kept` in `stream-words.ts`). So four more letters cost the same at the end of a long answer as at its beginning.

**Nothing unfinished is shown.** While the text is live, the last word is held back until a space follows it, and text after an open `**` or `` ` `` is held back until the mark is closed. The word in front of an open mark counts as the last one too: if the answer ends there, both are one word. After 240 letters without an end, or at the end of the line, the mark is taken for a plain sign. Without this a bold word would first show its stars. Chinese, Japanese, Thai and a few other scripts have no spaces between words. There every character counts as a word, or a whole paragraph would be held back. A word without an end, like a long address or JSON in one line, is written in pieces of 24 letters (`WORD` in `stream-words.ts`). Before that, JSON in one line stayed invisible until its last letter had arrived.

**The page always says what a new page would say** (`mend` in `stream-ink.ts`). An answer can end in the middle of a bold phrase or a block of code and go on later. What stands there as plain text is then read in another way. So the last paragraph on the page is compared with the new reading. If only its last word has grown, the rest is added. If anything else is different, the page is written again, cold. This is done only when the text before was final or a word on the page is not complete, so a live answer does not pay for it.

**After Stop nothing more is written until `isLive` turns on again.** Then the pen goes on after its last word. At first a Stop before the first word was a dead end: the text was empty before it and after it, so the piece saw no new answer and stayed "Stopped" for good. `isLive` can turn on after "Done" too, for an answer that was cut.

**Less space around the text is not a new text.** Many apps save a trimmed answer and show that one in the end. It was written again from the start. The saved answer can go on later, also with other space than before. A text that only loses its end is not a new one either: the page loses the same words, and the rest stays as it is. This is so after Stop too. The page never holds a word that the text has lost.

**React does not render words.** The page is written by hand into one element (`stream-ink.ts`). A word is an element as long as it is warm; then it is folded into the text before it. A long answer is a handful of text nodes, whatever its length.

**The loop cools the words** (`cool` and `STOPS` in `stream-ink.ts`). Browser animations looked simpler, but they give every warm word a new style in every frame. The loop gives the warm words their next color together, every 30 to 60 ms (`STEP`), and most often in the frame in which the pen writes a word anyway. A word is left out until it has cooled by another 1/32 (`FINE`), so a long time to cool does not cost more than a short one. Nobody sees the steps. The loop stops when the last word is cold.

**A word cools by its age or by its place in the line,** whichever is further (`cool`). At most 80 words are warm (`WARM_AT_MOST`). With a plain limit the oldest warm word turned from the accent to ink in a single frame, and at 60 words per second the trail looked torn off.

**In a flood only the newest words are hot.** When more than six words arrive in one frame (`HOT_AT_MOST`), the others go onto the page as plain ink. A word that stays for one frame needs no flight and no glow. This happens when a long answer is already there as the component appears.

**One layout for each word.** Everything that makes the browser lay out the page happens in the frame in which the pen writes:

- Cold words are folded there (`put`), not in the moment in which they get cold.
- A word flies in with a `filter`, and the page is laid out again when a filter goes away. So the finished flight stays until the pen writes again (`land`).
- In the same moment the word gets a color that is different by a hair (`LANDED_INK`). Without that Chrome tells only the word that its filter is gone. The letters hear of it with the next color, and the page is laid out a second time.
- All places are read first, then everything is written (`follow` and `shine`). The page that slides up keeps its own way in mind (`slideUp`), so nobody has to ask the browser for it.

**The glow lies next to the words, not in them** (`GLOW`, `glowOf`). It is a copy of the word with clear letters and a `text-shadow`. It was a pseudo-element of its word at first. But Chrome forms the text before and after such a box on its own, and the kerning between a space and the next letter got lost. It came back when the word was cold. In the font of this site the line crept up to 2 px to the left, under the eyes of the reader. Now the glow is an element at the end of the paragraph, and a `transform` puts it under its word. A word that breaks over two lines has no glow, and a word of more than 28 letters neither.

**The color of the glow fades, not its opacity** (`--lit`). An element with an opacity of its own is drawn on a layer of its own. Without a graphics chip each of these layers took a little light from the ground, and a dark rectangle stood around the letters. Firefox lost a third of its frames to them.

**The shadow takes its color from the text** (`currentcolor`), and only the color of the clear letters changes. When the color of a shadow itself changes, Chrome lays out the page again: two layouts for each word instead of one. Firefox takes `currentcolor` from `-webkit-text-fill-color`, which is clear here, so it is told the color by its name (`supports-[-moz-appearance:none]` in `GLOW`).

**The letters are never drawn twice.** A hot copy that fades out over the cold word was cheaper still, but the edges of both add up, and the text looked bold and smeared, worst on a white page.

**A piece of code is written in one go,** also letter by letter, and a short one never breaks. When its words cooled one after the other, each had a chip of its own, and the line moved when they became one. A block of code between two fences keeps its lines and spaces and runs from left to right in every language.

**The reader is in charge of the page.** It follows the pen as long as you are at the end. Scroll back, and it stays where you are. When the box gets another size the end stays in view, also while the piece is paused or done. Lines that leave at the top fade out.

**The demo takes the answer away before it writes again.** With `autoReplay` the page fades out for 0.4 s (`LEAVE`). It vanished in one frame before. A press on "Write it again" still clears the page at once.

**An answer has its own direction** (`dir="auto"`). An Arabic answer on an English page runs from right to left, and the pen waits on the left until the first word shows the way.

**Stop and "Write it again" are one button in one place.** So Enter held down would stop the answer, start it, stop it. Only the first press counts.

**Screen readers get sentences.** The written page is hidden from them. Each time a sentence is complete it goes into a polite live region as an element of its own, so a reader says the new sentence and not the whole answer again. Each one is a block, or the browser would lay out everything that was said before with every new sentence. The box around both can be reached with Tab and scrolled with the arrow keys, and it has a name.

**A copied answer reads like the page.** The sign of a list item lies beside the text, in a box of its own, and that box holds a space too (`whitespace-pre` in `blockAt`). Without the space a copied list read "10.Ten". The sentences for the screen reader cannot be selected, so they are not copied as well.

**On paper it is plain text.** An answer is something people print. It is black on white in both themes, it is not cut off by its box, and the lights and the button stay away. The word that is just coming out of the blur is sharp there: a rule with `!important` wins over an animation.

## Consequences

Measured on 2027-01-01 on an Intel UHD 630 at 1920x1080, the old and the new one in turns, five rounds (seven for the new browser), 18 words per second:

| | Before | Now |
|---|---|---|
| Frames per second | 58.8 to 60 | 60 |
| Longest gap between two frames | 50 ms | 17 ms |
| Main thread per frame | 1.5 to 1.9 ms | 1.6 to 2.3 ms |
| React renders per second | 11 | 2 |
| New browser, empty shader cache: first picture | 49 ms | 82 ms |
| The same: graphics programs for the start | 36 ms | 26 ms |

- The first picture comes later because the light is a part of it. The old one showed its gray bars some frames after its first picture.
- There is one layout for each word (1.07 at 20 words per second, 1.05 at 8).
- Firefox writes both at 60 frames per second.
- `motion` is not needed anymore.
- It reads a small part of Markdown. Links and tables are shown as they are written. A full reader would be a package of its own.
- The hidden copy of the whole answer, which held the final height, is gone: the height of an answer that is still coming is not known. The component fills its parent and scrolls inside.
