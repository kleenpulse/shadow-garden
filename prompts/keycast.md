These props are not in the props table:

- `reel` is the list of shortcuts that play while the keyboard is quiet. A shortcut is written as key names with a plus between them: the modifiers `Control`, `Alt`, `Shift` and `Meta`, and one key the way `KeyboardEvent.key` names it. `"Meta+K"`, `"Shift+Meta+P"`, `"G"` and `"Alt+Tab"` are all right. An empty string is a short rest. After somebody has typed, the reel waits 3.5 seconds and begins again with its first shortcut.
- `onChord(keys, isReel)` is called for each shortcut that appears, in the same spelling as in `reel`. The modifiers always come in the order Control, Alt, Shift, Meta, and a letter is a capital. `isReel` is true when the reel pressed it and not a person. While somebody holds a key down, it is called for every repeat, unless `combineRepeats` is off.
- `paused` freezes the plates and stops listening.
- `reducedMotion` lets each plate stand in its place at once, without falling or sliding. The reel shows one shortcut and stands still. A key that somebody presses takes its place.
- `className` goes on the outer element.

It listens to the whole window and only listens: it never blocks a shortcut. It looks away while somebody writes in an input, a text area, a select or an editable element, also inside a web component. So nothing typed in a normal password field can appear. While the focus is on a custom element that keeps its inside closed, it shows nothing at all. Do not show Keycast next to these two: a field that is none of the above, and a closed shadow root in a plain element, such as a `div`, that has a `tabindex` of its own. It cannot see that somebody writes there.

It fills its parent and lets every click through. Put it in a parent with a size, or in a `fixed inset-0` layer for the whole page. The letters on the caps take the font of the page. `platform` only changes what is printed on the caps: on a Mac, Command arrives as `Meta`, and on Windows the same shortcut is usually pressed with `Control`.

```tsx
"use client";

import { useState } from "react";
import Keycast from "@/components/registry/keycast/keycast";

const LESSON = ["J", "K", "Shift+G"];

export function ShortcutLesson() {
  const [known, setKnown] = useState<string[]>([]);

  return (
    <section className="relative h-120 overflow-hidden p-8">
      <h2 className="text-3xl font-semibold">{known.length === LESSON.length ? "You know them all" : "Press what you see"}</h2>
      <p className="mt-2">{`${known.length} of ${LESSON.length}`}</p>
      <div className="pointer-events-none absolute inset-0">
        <Keycast
          reel={LESSON.filter((keys) => !known.includes(keys))}
          joinLetters={false}
          onChord={(keys, isReel) => {
            if (!isReel && LESSON.includes(keys)) setKnown((list) => (list.includes(keys) ? list : [...list, keys]));
          }}
          accent="#fbbf24"
        />
      </div>
    </section>
  );
}
```
