The files above hold two components, and the usage shows the first one:

- `PaperTheater` in `depth-stage-scene.tsx` is the whole hero, the one that the live preview shows. Besides the props in the table it takes the words: `title`, `subtitle`, `ctaLabel`, `ctaHref` and `onCtaClick`. An empty text leaves its part out.
- `DepthStage` in `depth-stage.tsx` is the engine under it, without any paper. It takes children of my own and makes each one a sheet. It knows every prop in the table except `hour`. `accentColor` only sets the variable `--stage-accent` there, for my own sheets to use. If I only want this one, leave out `depth-stage-scene.tsx` and `depth-stage-drawings.ts`.

Children of `DepthStage` stand in order, the first one at the back and the last one in front. A child can carry these attributes:

- `data-depth`: 1.5 is far back, 0 is the front edge of the box, and a negative number comes toward the eye. The default is 0.35.
- `data-shadow`: how far the sheet stands away from the one behind it. The default is 0, which throws no shadow.
- `data-enter`: `rise` (the default), `drop`, `lift`, `flare` or `still`. `data-delay` is its start in seconds.
- `data-swing`: the sheet hangs on a string and swings. The number is the seconds of one swing.
- `data-sharp`: this sheet is never out of focus.

The shadow of a sheet is a second, dark copy of the child. So a child with form fields, or one that is heavy to draw, needs a `shade` prop with a simple shape of its own (with radio buttons it is a must, because the copy takes the check mark from the real one). That only works on a component of mine, because a plain `div` would get `shade` as an attribute.

Two of the integration rules above are different here:

- In a parent without a height, neither of them collapses. They are 320 px high.
- There is no WebGL context to release. The canvases only paint the light once and are thrown away.

A long subtitle of the theater makes the strip under the scene higher.

Both have a `ref` with one method, `bow()`, which lets the stage take a bow. Ask me which one I want if my request does not make it clear.
