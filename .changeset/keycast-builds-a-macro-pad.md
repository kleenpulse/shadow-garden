---
"motion-garden": minor
---

Keycast is made new. The keys you press are real caps now: each shortcut lands on its own metal plate, the caps go down and come up with your fingers, and light shines out from under them.

- All props keep their names. `capSize` starts at 80 (was 34) and goes up to 120, because a solid cap needs some room to look like one. Links and code with the old value still work and show small caps. A long row shrinks to fit the width.
- `joinLetters` puts letters typed in one go on the same plate, so a word reads as a word. Turn it off to get one plate for each letter, as before.
- `reel` takes your own shortcuts for the time when the keyboard is quiet, and `onChord` tells you what was pressed. `capColor` is the plastic of the letter caps.
- It lets every click through to your page, and it also looks away while somebody writes in a field inside a web component, even when that component keeps its inside closed. There is one case it cannot see: a closed shadow root in a plain element, such as a `div`, that has a `tabindex` of its own.
- It rests while it is out of view, and once the last plate is gone and `demo` is off. With reduced motion the reel shows one shortcut and stands still.
- The files are new: copy `keycast-caps.ts`, `keycast-shaders.ts`, `keycast-keys.ts` and `use-animation-loop.ts` together with it. It draws with WebGL2, and with a plain canvas where there is none. It needs no package.
