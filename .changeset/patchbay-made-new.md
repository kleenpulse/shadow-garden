---
"motion-garden": minor
---

Patchbay is made new. It is the front panel of a modular synth now: brushed metal, jacks with nuts, plugs, and cables that really hang in front of it. A cable falls under its own weight, sways when the mouse brushes past, throws a soft shadow, and carries light from the output to the input. The small screen under each input shows the wave that arrives. Pull a plug out of a jack to move it, or let it go and the cable is reeled back.

- New props: `outputs`, `inputs`, `defaultPatch` and `onPatchChange` for your own jacks and patches, and `colorSpread` for how far the colors of the cables lie apart. At 0 all cables have the color of `cableColor`, as before.
- `droop` starts at 90 (was 46) and `cableWidth` at 11 (was 2.5). Links and code with the old values still work and show short, thin cables.
- Colors have to be hex now, for example `#a78bfa`.
- It works by keyboard with arrow keys, Enter, Delete and Escape, and a screen reader hears every patch.
- A finger can scroll past the panel. Only the jacks hold it.
- Copy the new `use-animation-loop.ts` together with it. The component uses WebGL2 and needs no package besides `clsx` and `tailwind-merge`.
