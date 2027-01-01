---
"motion-garden": minor
---

Stream is made new. Each word arrives glowing hot from the pen and cools down to plain ink, so the eye always finds the place where the text grows.

- It can show a real answer now. Give it a `text` that grows and `isLive`: the pen goes on after the last word and hides the uneven chunks a model sends. Before, every new piece of text started the whole answer again. An answer that was stopped or cut can go on later.
- Paragraphs, lists, headings, `**bold**`, `` `code` `` and blocks of code are written as such. A bold word never shows its stars first.
- Chinese, Japanese and Thai are written character by character, because they have no spaces to wait for. An answer in Arabic or Hebrew runs from right to left.
- The page follows the pen. It stops doing that while you scroll back to read, and goes on when you return.
- On paper the answer is black on white and not cut off.
- A screen reader hears whole sentences instead of single words. The text box can be reached with Tab and scrolled with the arrow keys.
- `coolMs`, `onStop`, `onRegenerate`, `onDone` and `strings` are new. `blurAmount` starts at 4 (was 6).
- The same text is always written in the same rhythm.
- Without a `text` it stays empty. The old one had a demo text built in.
- It brings its own colors for a light and a dark page and draws no box around itself. The old one used color names that only exist on this site.
- It needs no `motion` anymore. If you copied it, take `stream.tsx` again and copy the files next to it.
