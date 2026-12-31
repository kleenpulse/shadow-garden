---
"motion-garden": minor
---

Command Palette is made new. The chosen command lies under a glass reading bar that glides over the list and enlarges the line below it. The letters that match your typing light up, and the rows move to their new places.

- A command can have `commands` of its own. It opens them as a page, and Backspace in the empty field goes back.
- The commands in the bar at the foot are always all in sight, on a phone too: with `fixed` the whole palette stays above the on-screen keyboard. You can reach them with Tab now, and typing finds them.
- A long list is as quick as a short one: rows are made when somebody comes near them.
- The list fades at the end where there is more of it.
- `onHighlight` tells which command lies under the bar, by arrow, pointer or typing. Use it to show an effect before somebody decides.
- The search finds names by their capitals and by the starts of their words, and it shows the keyword that matched. `initialValue` takes an `id` as well as a label.
- With `fixed` it is a real dialog: Tab stays inside, and the focus goes back to where it was. A held shortcut or a held Enter counts once.
- `accentColor`, `strings`, `className`, `autoFocus` and `reducedMotion` are new.
- It brings its own colors for a light and a dark page. The old one used color names that only exist on this site.
- It needs no `motion` anymore. If you copied it, take `command-palette.tsx` again and copy the two files next to it.
