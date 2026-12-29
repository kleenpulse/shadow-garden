---
"motion-garden": minor
---

Two new text components, both made for one or two big words.

- **Stitch** is a word sewn onto cloth in satin stitch. A needle sews it while you watch, and the pointer is a lamp whose light runs along the thread. Pull the loose end and the word comes undone, stitch by stitch. Let go and the needle sews it back. When the text changes, the needle goes on from the first letter that is different.
- **Lodestone** is a word drawn by magnets. Thousands of iron filings on a sheet of paper line up with the letters under it. Your pointer is a second magnet that turns them, gathers them and takes them along, and a click knocks the paper. Change the text to another word or an emoji, and the same filings move over into the new shape.
- Both take your own font, size and weight from `className`, stay a real heading for search engines and screen readers, work with the keyboard, and come to rest when nobody touches them. A finger scrolls past them. They draw with WebGL2 and need no graphics package, only `clsx` and `tailwind-merge`. Use only a few on one page, because each word holds one WebGL context.
