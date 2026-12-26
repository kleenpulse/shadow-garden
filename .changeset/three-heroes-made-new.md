---
"motion-garden": minor
---

Three hero templates are made new: Warp Run, Depth Stage and Hanami.

- **Warp Run** is the window of a ship over the night side of a planet. The button takes you to the next of seven worlds: the stars draw threads, the sky bends toward the course, and the words come back over another planet. The mouse steers, and a sideways drag banks the ship. It has three new controls: `place`, `jumpSeconds` and `warmColor`. It no longer needs `ogl`.
- **Depth Stage** is a paper theater in a box, in plain DOM. Your headline stands between cut paper sheets, and one lamp throws their shadows: morning in the light theme, evening in the dark one. Look in from the side and the sheets slide apart. The button makes the whole stage take a bow. The stage also works alone with your own children, and each one becomes a sheet. `hour` and `shadow` are new, and `accentColor` has a new default. With your own children, `accentColor` only sets the variable `--stage-accent`, which your sheets can use. A stage in a parent without a height is 320 px high. It no longer needs `motion`.
- **Hanami** is an old cherry tree by a river at nine in the morning. The tree is grown in code, so `seed` gives you another one, and it opens its blossoms while you watch. Brush the twigs and petals come loose, drag to walk around the trunk, and press the button to shake the whole tree. A dark `skyColor` turns the scene to night. It used to need `three`, `@react-three/fiber` and a model of 5.4 MB. Without them, the script a visitor loads went from 252 KB to 42 KB with gzip.
- All three bring their own headline, text and button as props (`title`, `subtitle`, `ctaLabel`, `ctaHref`, `onCtaClick`). An empty text leaves its part out.
- On a phone, a finger scrolls past them. All three rest while they are scrolled out of view.
- All controls keep their names. A link you shared before shows the new scene with the values it carries, except `density` of Warp Run, which has new steps and falls back to its default. If you copied one of them earlier, your copy does not change. The new versions also need the new `use-animation-loop.ts`, because they use the `haltOffscreen` option.
