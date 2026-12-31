---
"motion-garden": patch
---

Small repairs to the keys of the site and of Command Palette.

- Some password managers and scripts send key events that do not say which key it was. The site ignores them now. Before, each one left an error in the console.
- Holding ⌘K or Ctrl+K opens the command palette once. Before, it opened and closed for as long as the keys were down.
- Holding F on a component page adds or removes the favorite once. Before, it went back and forth.
- If you copied Command Palette, take `command-palette.tsx` again.
