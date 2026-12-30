# motion-garden

## 0.4.0

### Minor Changes

- [#5](https://github.com/kleenpulse/shadow-garden/pull/5) [`bfddcbd`](https://github.com/kleenpulse/shadow-garden/commit/bfddcbdf5e7fa9e0b2064f968e28364a6d531f5c) Thanks [@kleenpulse](https://github.com/kleenpulse)! - Motion Garden is now an open agentic website, and there are three new ways to get a component out of it.

  - **Ask the Garden**: an assistant on every catalog page. Tell it what you are building and it finds a component, tunes the live preview for you and hands over the code. You get ten free questions a day, paid for by Motion Garden, on an AI model from SubQ; connect your own AI model in its settings for more. It runs in your browser, and other agentic websites can call the same network to search the catalog and fetch component code.
  - **shadcn registry**: every component now installs with the shadcn CLI, for example `bunx shadcn@latest add https://motion-garden.netlify.app/r/waves.json`. Or name the registry once in your `components.json` and install as `@motion-garden/waves`. It puts the files under your own aliases, adds the npm packages and the theme tokens the component needs, and keeps your `lib/utils.ts`. The catalog is at `/r/registry.json`, which the shadcn MCP server reads too.
  - **Briefs as Markdown**: add `.md` to any component URL (`/components/waves.md`) to get its whole integration brief as Markdown, at any size. Coding agents can fetch it directly.
  - **Endpoints for agents**: `/llms.txt` now lists JSON endpoints that search the catalog, describe a component and return its brief and source, and `robots.txt` lets agents reach them.

- [`42dda33`](https://github.com/kleenpulse/shadow-garden/commit/42dda33c3b754748087526e43cadbf1aec404eb6) Thanks [@kleenpulse](https://github.com/kleenpulse)! - One new component, taking the catalog to 157 (148 in production while Landing Pages stays hidden).

  - **Anima** (Backgrounds): a still illustration that looks alive. One image runs through a shader. The marked parts sway, the glowing parts pulse, a band of light crosses the metal, the light of the scene rises and falls, and glowing motes drift over it. The pointer slides the near parts more than the far ones. A second, small image (sway in red, glow in green, depth in blue) tells the shader what can move.

- [#17](https://github.com/kleenpulse/shadow-garden/pull/17) [`45160a7`](https://github.com/kleenpulse/shadow-garden/commit/45160a712d67cba476028b65dd0d20c9bd690222) Thanks [@kleenpulse](https://github.com/kleenpulse)! - The Components page now shows every component instead of only naming it.

  - **A picture on every card.** Each card is a full picture of the component, with its name and two lines about it.
  - **Cards in four shapes.** Components that need width get a wide card, those that need height get a tall one, and big scenes get both. They fit together like bricks, with the same gap everywhere.
  - **Point at a card and it comes alive.** The real component takes over from the picture and gives it back when you leave. Backgrounds and heroes follow your pointer. Components that need a click, a drag, a scroll or typing play a short demo. Keyboard focus wakes most cards too. Scrolling past never wakes a card. Touch screens and reduced motion keep the picture.
  - **The section rail of the landing page.** Small dots at the edge of the page show which category you are in. They grow into lines while you scroll, and a click takes you to a category. On the landing page the rail now moves to the left side in Arabic, and it folds again after a click.
  - **Redact** plays its reveal again. The bars were missing, so the whole text showed at once. It now arrives covered and opens word by word.
  - **Spotlight Shell** runs its shimmer and accent line from the same pointer events as its glow, so they play on touch screens too.
  - **Refract** starts with its slab in the middle of the box. In a square or tall box it used to start at the right edge.
  - **Visualizer** measures its own layout width, so it no longer switches to the list view inside a scaled parent.
  - **Magnetic Button** shows its aura. It was drawn behind the page background, so nobody could see it. It also fades out softly on every side now.
  - **Arabic on phones.** The closed menu no longer covers a quarter of the page.
  - **Assistant.** The closed panel no longer throws a soft shadow on the right edge of every page.

- [#33](https://github.com/kleenpulse/shadow-garden/pull/33) [`4d71e05`](https://github.com/kleenpulse/shadow-garden/commit/4d71e0576942a754114ff261115a0cb70a83d28f) Thanks [@kleenpulse](https://github.com/kleenpulse)! - Eclipse Flare is made new.

  - It is a plate of a total eclipse now. The threads of the corona follow the magnetic field of the sun, pink flames stand on its rim, and hills lie below in the last light. The button lets the sun break through the valleys on the rim of the moon, one bead of light after the other, and a drag pushes the moon aside. On a light background the picture turns into a negative print.
  - It brings its own headline, text and button as props (`title`, `subtitle`, `ctaLabel`, `ctaHref`, `onCtaClick`). An empty text leaves its part out. It does not need `ogl` any more.
  - On a phone, a finger scrolls past it, and a sideways drag pushes the moon. It rests while it is scrolled out of view.
  - `quality` is gone, because nothing is marched through the screen any more. `captions` is a new control for the notes on the plate. All other controls keep their names. A link you shared before shows the new scene with the values it carries. If you copied Eclipse Flare earlier, your copy does not change. The new version also needs the new `use-animation-loop.ts`, because it uses the `haltOffscreen` option.

- [#42](https://github.com/kleenpulse/shadow-garden/pull/42) [`7e7b5bb`](https://github.com/kleenpulse/shadow-garden/commit/7e7b5bb15aa33eecdde01cefd9929e42301ddb0d) Thanks [@kleenpulse](https://github.com/kleenpulse)! - Kusanagi and Sky Lanterns take `ctaHref`, like the other heroes. With it the button is a real link: it opens in a new tab with the middle button and works before the script has arrived. `onCtaClick` is still called.

- [`3aa8c0a`](https://github.com/kleenpulse/shadow-garden/commit/3aa8c0ad9c8bbac6e96776e5c8b781317ab04857) Thanks [@kleenpulse](https://github.com/kleenpulse)! - Five new components, one in each component category, taking the catalog to 162 (153 in production while Landing Pages stays hidden).

  - **Circuit** (Backgrounds): a circuit board that draws itself. Chips are placed first, every pin grows a trace across a grid with 45 degree bends, and the gaps fill with loose traces and vias. Pulses of light run along the copper and can pass through a chip and out of another pin. The pointer lights the copper near it and starts pulses there.
  - **Reel** (Text Animations): a sentence with one slot that keeps changing. The next word rolls up from below as a whole or letter by letter, and the slot's width springs to fit it, so the rest of the sentence is pushed along instead of jumping.
  - **Sheet** (Micro-interactions): a bottom sheet with three heights. A release carries the speed of the hand forward to pick the height, a pull past either end stretches like a rubber band, the page behind dims and steps back, and a pull past the bottom closes it. Arrow keys on the handle step between heights.
  - **Treemap** (Power-User Systems): a squarified treemap you can walk into. Click a frame and it grows to fill the view, with a path back out. Cells keep their place inside their frame for the whole zoom. Arrow keys move between cells by where they are on screen, and a live mode lets the values wander.
  - **Sky Lanterns** (Hero Templates, Pro): a night lake with hundreds of paper lanterns rising off it, each lit from inside, with a soft glow and a broken reflection on the water. Sweep the pointer through a lantern to knock it away with real collision physics, a click lets go of a new cluster, and a drag turns the camera around the lake.

- [#13](https://github.com/kleenpulse/shadow-garden/pull/13) [`6b159d4`](https://github.com/kleenpulse/shadow-garden/commit/6b159d46547f29162e4d1a47e1f1649cade470a8) Thanks [@kleenpulse](https://github.com/kleenpulse)! - A new background for the holidays.

  - **Holiday Snowfall** (Backgrounds): snow falls in layers and drifts with a slow wind, and Christmas decorations fall with it: glossy baubles, gold stars, candy canes and holly. The decorations are physical. A fast swipe of the pointer or a finger knocks one away and a glancing hit sets it spinning, and the mouse can grab one and throw it. They bump into each other, bounce off the sides and arc under gravity, then settle back to a slow drift. Slow pointer movement passes over them, links and buttons never grab, and a finger never stops the page from scrolling. Controls tune the amount of snow, the number and size of decorations, speed, wind, bounce, interactivity and both colors.

- [`28efccb`](https://github.com/kleenpulse/shadow-garden/commit/28efccbd25b7ff324e27b4aefa7d93e89a007fbc) Thanks [@kleenpulse](https://github.com/kleenpulse)! - A new hero template, taking the catalog to 163 (154 in production while Landing Pages stays hidden).

  - **Kusanagi** (Hero Templates): a long sword planted in a foggy field of tall grass, under a wide, heavy title and a thin editorial frame with film grain. Wind rolls through thousands of blades of grass and the fog gets thicker toward the horizon. On load the fog lifts, the grass rises and the camera glides in to the sword (the `intro` control turns this off). A click or tap sends a cut out from the sword: the grass in its path is cut short, then grows back. The button draws the sword out of the ground and cuts the whole field in a ring. A drag turns the camera around the sword, and a `distance` control sets how close the camera stands.

- [#34](https://github.com/kleenpulse/shadow-garden/pull/34) [`b58b963`](https://github.com/kleenpulse/shadow-garden/commit/b58b963a5eedf178db1c1d897784f369283c6cce) Thanks [@kleenpulse](https://github.com/kleenpulse)! - Liquid Chrome is made new.

  - It is a portrait of mercury now. Drops climb out of a pool on threads, snap free, wobble in the air and sink back in, and the metal mirrors the whole studio, your headline included. Pull a drop out of the pool and throw it, drag beside the metal to turn the table, and press the button to let everything fall, burst into beads and run together again.
  - It brings its own headline, text and button as props (`title`, `subtitle`, `ctaLabel`, `ctaHref`, `onCtaClick`). An empty text leaves its part out. It does not need `ogl` any more.
  - On a phone, a finger scrolls past it, and a sideways drag plays with the metal. It rests while it is scrolled out of view.
  - `quality` is gone, because nothing is marched through the screen any more. All other controls keep their names, and the three colors have new defaults: a bright studio in place of the black room. A link you shared before shows the new scene with the values it carries. If you copied Liquid Chrome earlier, your copy does not change. The new version also needs the new `use-animation-loop.ts`, because it uses the `haltOffscreen` option.

- [#39](https://github.com/kleenpulse/shadow-garden/pull/39) [`0ef0874`](https://github.com/kleenpulse/shadow-garden/commit/0ef08742c33d91361d2227ae8edebd3c1695ccd9) Thanks [@kleenpulse](https://github.com/kleenpulse)! - Patchbay is made new. It is the front panel of a modular synth now: brushed metal, jacks with nuts, plugs, and cables that really hang in front of it. A cable falls under its own weight, sways when the mouse brushes past, throws a soft shadow, and carries light from the output to the input. The small screen under each input shows the wave that arrives. Pull a plug out of a jack to move it, or let it go and the cable is reeled back.

  - New props: `outputs`, `inputs`, `defaultPatch` and `onPatchChange` for your own jacks and patches, and `colorSpread` for how far the colors of the cables lie apart. At 0 all cables have the color of `cableColor`, as before.
  - `droop` starts at 90 (was 46) and `cableWidth` at 11 (was 2.5). Links and code with the old values still work and show short, thin cables.
  - Colors have to be hex now, for example `#a78bfa`.
  - It works by keyboard with arrow keys, Enter, Delete and Escape, and a screen reader hears every patch.
  - A finger can scroll past the panel. Only the jacks hold it.
  - Copy the new `use-animation-loop.ts` together with it. The component uses WebGL2 and needs no package besides `clsx` and `tailwind-merge`.

- [#14](https://github.com/kleenpulse/shadow-garden/pull/14) [`5b2c7e4`](https://github.com/kleenpulse/shadow-garden/commit/5b2c7e4d369cd80ce81b809771dbd3b0b5b8143a) Thanks [@kleenpulse](https://github.com/kleenpulse)! - A new micro-interaction for lists that refresh.

  - **Prism Sweep** (Micro-interactions): when a list's data changes, a wave of dispersed light rolls down it. A prism spectrum rides a folded front, a frosted strip softens the rows it passes over, and an SVG displacement filter bends the rows themselves, lifting them as the wave arrives and pressing them down under the crest. The rows stay live DOM, so text stays selectable and buttons keep focus. Controls tune the duration, light intensity, the tilt of the front and the frost, and the warp filter can be turned off or tuned for strength and sideways ripple.

- [#24](https://github.com/kleenpulse/shadow-garden/pull/24) [`260e81d`](https://github.com/kleenpulse/shadow-garden/commit/260e81dddb0661726ecc42e2b84c470331d7f36f) Thanks [@kleenpulse](https://github.com/kleenpulse)! - Components stop drawing while they are scrolled out of view.

  - 67 more components rest when they leave the screen and go on when they come back: every background that draws frame by frame, the text animations, the instruments (Black Hole, Swarm, Telemetry, Pathfinder and the others) and the hero templates that did not do it yet. Nothing changes while a component is in view. A page with several of them no longer pays for the ones nobody sees.
  - An entrance below the fold starts when you scroll to it. Inscribe, Flipdot, Swarm, Smoke Field or Turing had often finished before anyone was there.
  - Dot Field and Cinders measured the speed of the pointer with a timer, 50 times a second, in view or not. They do it in the frame now. The dot in the header of Ledger and the shimmer of Stream run on the compositor of the browser, so they cost the page no script. Pause now stops that shimmer too.
  - Live Activity, Timeline Scrubber, Keycast and Intro Animation go on out of view on purpose. Stream rests only while it replays in a loop, and Lens only while it is bounded: without bounds its glass stays on the screen.
  - Copy for Agent told every agent to halt the loop off screen. For the components with the loop hook it now says that the loop rests by itself, or why it does not.
  - If you copied one of these components earlier, your copy does not change. To get this, copy the component again together with `use-animation-loop.ts`, or pass `haltOffscreen: true` in your copy.

- [#28](https://github.com/kleenpulse/shadow-garden/pull/28) [`d492826`](https://github.com/kleenpulse/shadow-garden/commit/d492826cc9b317d148a277621d068a3af957fa86) Thanks [@kleenpulse](https://github.com/kleenpulse)! - Shard Orbit is made new.

  - **Shard Orbit** is a quartz point under a jeweler's lamp. Light goes into the stone, bounces between its faces and comes out in colors, while splinters of the same stone circle around it. Drag to turn the stone, move the pointer to move the lamp, and press the button to send the lamp once around the stone.
  - It has three new controls: `rimColor` for the second light, `dispersion` for how far the colors come apart, and `inclusions` for the veils and cracks inside the stone. It no longer needs `ogl`.
  - It brings its own headline, text and button as props (`title`, `subtitle`, `ctaLabel`, `ctaHref`, `onCtaClick`). An empty text leaves its part out.
  - On a phone, a finger scrolls past it. A sideways drag still turns the stone. It rests while it is scrolled out of view.
  - All controls keep their names. `formation` now starts at `halo`, the colors have new defaults, and `zoom` starts at 0.75 instead of 0.6. A link you shared before shows the new scene with the values it carries. If you copied it earlier, your copy does not change. The new version also needs the new `use-animation-loop.ts`, because it uses the `haltOffscreen` option.

- [#36](https://github.com/kleenpulse/shadow-garden/pull/36) [`51b5d7e`](https://github.com/kleenpulse/shadow-garden/commit/51b5d7e0080e3d79ccfce60eea2a841b9b99dc38) Thanks [@kleenpulse](https://github.com/kleenpulse)! - Two new text components, both made for one or two big words.

  - **Stitch** is a word sewn onto cloth in satin stitch. A needle sews it while you watch, and the pointer is a lamp whose light runs along the thread. Pull the loose end and the word comes undone, stitch by stitch. Let go and the needle sews it back. When the text changes, the needle goes on from the first letter that is different.
  - **Lodestone** is a word drawn by magnets. Thousands of iron filings on a sheet of paper line up with the letters under it. Your pointer is a second magnet that turns them, gathers them and takes them along, and a click knocks the paper. Change the text to another word or an emoji, and the same filings move over into the new shape.
  - Both take your own font, size and weight from `className`, stay a real heading for search engines and screen readers, work with the keyboard, and come to rest when nobody touches them. A finger scrolls past them. They draw with WebGL2 and need no graphics package, only `clsx` and `tailwind-merge`. Use only a few on one page, because each word holds one WebGL context.

- [`7764ba6`](https://github.com/kleenpulse/shadow-garden/commit/7764ba641d25ca086f835a33a12a62c48d62f876) Thanks [@kleenpulse](https://github.com/kleenpulse)! - Ten new components, taking the catalog to 156 (147 in production while Landing Pages stays hidden).

  - **Chladni** (Backgrounds): sand on a vibrating plate. The grains jump off the parts that shake and settle on the still lines, drawing a Chladni figure that changes every few seconds. The pointer scatters them like a violin bow.
  - **Marbling** (Backgrounds, Pro): paper marbling built on the drop and comb math from _Mathematical Marbling_. New drops push the old rings outward without tearing them, a comb pulls the ink into feathers, and a drag pulls it like a stylus.
  - **Annotate** (Text Animations): hand-drawn marker notes (underlines, circles, boxes, highlights, strike-throughs, brackets) that draw themselves around marked words, line by line, and re-measure when the layout changes.
  - **Flipdot** (Text Animations, Pro): a mechanical flip-dot sign. Discs turn over in a sweep to show the next word, squash as they turn and swing past flat before they settle. Hover flips the discs under the pointer; a click sends a wave.
  - **Scratch** (Micro-interactions): a scratch-off card. Drag to scrape the foil, flakes fall where you scratch, and the rest fades once enough is gone. Enter or Space reveals it from the keyboard.
  - **SwipeActions** (Micro-interactions, Pro): list rows you swipe to show actions, like iOS Mail. A full swipe runs the outer action and folds the row away. Arrow keys and Enter work too.
  - **Kanban** (Power-User Systems, Pro): a drag-and-drop board with work-in-progress limits and columns that fold to a rail. Space picks up a card and the arrow keys move it.
  - **Pathfinder** (Power-User Systems): A\*, Dijkstra, breadth-first and greedy search spreading through a maze. Draw walls or move the start and goal while it runs, and the path updates live.
  - **Silvergrass** (Hero Templates, Pro): a moonlit field of GPU-drawn grass beside left-aligned copy. The blades part around the pointer, a click sends a ring of wind through them, and a drag turns the view.
  - **Penumbra** (Hero Templates, Pro): a cloud of dark shards between a spotlight and a wall. From most angles its shadow is noise; at the true angle it spells a word. Drag it and the word breaks; let go and it comes back.

- [#29](https://github.com/kleenpulse/shadow-garden/pull/29) [`89529b4`](https://github.com/kleenpulse/shadow-garden/commit/89529b4a7edb1bf5e47a16c3bf38fc57ff42047f) Thanks [@kleenpulse](https://github.com/kleenpulse)! - Three hero templates are made new: Warp Run, Depth Stage and Hanami.

  - **Warp Run** is the window of a ship over the night side of a planet. The button takes you to the next of seven worlds: the stars draw threads, the sky bends toward the course, and the words come back over another planet. The mouse steers, and a sideways drag banks the ship. It has three new controls: `place`, `jumpSeconds` and `warmColor`. It no longer needs `ogl`.
  - **Depth Stage** is a paper theater in a box, in plain DOM. Your headline stands between cut paper sheets, and one lamp throws their shadows: morning in the light theme, evening in the dark one. Look in from the side and the sheets slide apart. The button makes the whole stage take a bow. The stage also works alone with your own children, and each one becomes a sheet. `hour` and `shadow` are new, and `accentColor` has a new default. With your own children, `accentColor` only sets the variable `--stage-accent`, which your sheets can use. A stage in a parent without a height is 320 px high. It no longer needs `motion`.
  - **Hanami** is an old cherry tree by a river at nine in the morning. The tree is grown in code, so `seed` gives you another one, and it opens its blossoms while you watch. Brush the twigs and petals come loose, drag to walk around the trunk, and press the button to shake the whole tree. A dark `skyColor` turns the scene to night. It used to need `three`, `@react-three/fiber` and a model of 5.4 MB. Without them, the script a visitor loads went from 252 KB to 42 KB with gzip.
  - All three bring their own headline, text and button as props (`title`, `subtitle`, `ctaLabel`, `ctaHref`, `onCtaClick`). An empty text leaves its part out.
  - On a phone, a finger scrolls past them. All three rest while they are scrolled out of view.
  - All controls keep their names. A link you shared before shows the new scene with the values it carries, except `density` of Warp Run, which has new steps and falls back to its default. If you copied one of them earlier, your copy does not change. The new versions also need the new `use-animation-loop.ts`, because they use the `haltOffscreen` option.

- [#35](https://github.com/kleenpulse/shadow-garden/pull/35) [`68c2532`](https://github.com/kleenpulse/shadow-garden/commit/68c2532e2d77aea89a3a7fa1b201bfdf8dddd1d3) Thanks [@kleenpulse](https://github.com/kleenpulse)! - Three hero templates are made new: Tidal, Silvergrass and Penumbra.

  - **Tidal** is the open sea an hour after a storm, with real waves, broken cloud and a low sun. The headline floats at the waterline, and a small fishing boat rides it out. A click makes a splash, a drag turns the view, and the button sends one big wave through the picture. `clouds` and `boat` are new controls.
  - **Silvergrass** is a field of silver grass in front of the harvest moon. The light comes from behind, so the plumes glow from inside. The grass leans away from the pointer, a click sends a ring of wind across the field, and a drag walks you along it. The button parts the grass up to the moon and puts the wild geese to flight. `geese` is a new control.
  - **Penumbra** spells a word with real shadows. Offcuts of brass and black steel hang between one bare lamp and a concrete wall, and only from one angle does their shadow make sense. Drag to turn them, let go, and they swing back to the word. The button sets the lamp swinging.
  - All three bring their own headline, text and button as props (`title`, `subtitle`, `ctaLabel`, `ctaHref`, `onCtaClick`). An empty text leaves its part out. There is nothing to install any more: `ogl` and `three` are gone.
  - On a phone, a finger scrolls past them, and a sideways pull plays with the scene. They rest while they are scrolled out of view.
  - All controls keep their names. Only `quality` of Tidal is gone, and its `sunHeight` ends at 0.34 now. The colors have new defaults. A link you shared before shows the new scene with the values it carries. If you copied one of them earlier, your copy does not change. The new versions also need the new `use-animation-loop.ts`, because they use the `haltOffscreen` option.

- [#22](https://github.com/kleenpulse/shadow-garden/pull/22) [`765f8a7`](https://github.com/kleenpulse/shadow-garden/commit/765f8a7d9f5aca11012a574f79dd87ba72ddd911) Thanks [@kleenpulse](https://github.com/kleenpulse)! - Two hero templates are made new: Monolith and Grid Horizon.

  - **Monolith** is a black stone, eighteen meters tall, in still water at first light. The low sun sits almost behind it, so its shadow runs through the fog, and one small person at its foot shows how big it is. The pointer leaves rings on the water, a drag walks around the stone, and the button opens it down the middle and lets the light out. It used to need `three`. Without it, the script a visitor loads went from 135 KB to 31 KB with gzip.
  - **Grid Horizon** is a wet stone square at sunset. Warm air breaks the low sun into slices, the headline stands on the horizon and is mirrored in the floor, and seven people walk ahead of you. The button sends light through the brass joints until the sun answers. It has three new controls: `mirage`, `wetness` and `walkers`. It no longer needs `ogl`.
  - On a first visit, both hold the page still for a much shorter moment than before. Both rest while they are scrolled out of view.
  - Both bring their own headline, text and button as props (`title`, `subtitle`, `ctaLabel`, `ctaHref`, `onCtaClick`). An empty text leaves its part out.
  - On a phone, a finger scrolls past both. A sideways drag still turns the view.
  - All controls keep their names, but most defaults are new. A link you shared before shows the new scene with the values it carries. If you copied one of the two earlier, your copy does not change. The new version also needs the new `use-animation-loop.ts`, because it uses the `haltOffscreen` option.
  - Copy for Agent and the shadcn install no longer ask for theme colors that a component does not use. Kanban, Metallic Text, Live Activity, Magnetic Dock and Blueprint Card listed at least one, because the name of a variable (`--kanban-accent`, `--sg-panel`) looked like a class.

- [#45](https://github.com/kleenpulse/shadow-garden/pull/45) [`4062a81`](https://github.com/kleenpulse/shadow-garden/commit/4062a816273b729b935c247555dba620db9f2855) Thanks [@kleenpulse](https://github.com/kleenpulse)! - Weave is made new. It is a sheet of silk in three dimensions now, lit like a woven fabric: it drapes, folds, flutters and throws a shadow. Pull too hard and it tears from thread to thread, with frayed ends. Leave it alone and it mends itself.

  - New props: `mendAfter` is how many seconds a torn sheet waits before it mends (0 keeps it torn), and `label` is what a screen reader says. Whatever you put inside `Weave` stands behind the cloth, so it also works as a curtain. It is there to be looked at: the cloth takes the pointer, so a link or a button behind it cannot be clicked.
  - Drag next to the cloth, or use the arrow keys, to look at it from the side. Enter blows a gust, Home turns back to the front.
  - `cols` starts at 40 (was 26), `rows` at 30 (was 18) and `tearThreshold` at 1.5 (was 1.9). Links and code with the old values still work and show larger folds.
  - The sheet only tears while somebody holds it, never under its own weight.
  - With `pinMode="free"` the sheet sails down and comes in again from the top. Before, it fell once and left the stage empty.
  - Colors have to be hex now, for example `#a855f7`.
  - Copy `weave-cloth.ts`, `weave-paint.ts`, `weave-shaders.ts` and the new `use-animation-loop.ts` together with it. It uses WebGL2 and needs `clsx` and `tailwind-merge`.

### Patch Changes

- [#40](https://github.com/kleenpulse/shadow-garden/pull/40) [`0868aa7`](https://github.com/kleenpulse/shadow-garden/commit/0868aa7082a9e3c82513283130356e39370b5a9a) Thanks [@kleenpulse](https://github.com/kleenpulse)! - An address with a name that does not exist, such as `/components/no-such-thing`, answers 404 with the page for lost visitors. Before, it answered 500 on the live site.

- [#27](https://github.com/kleenpulse/shadow-garden/pull/27) [`425ea84`](https://github.com/kleenpulse/shadow-garden/commit/425ea8456973acc0884c94a45b89e1a3aa303b9d) Thanks [@kleenpulse](https://github.com/kleenpulse)! - The Arabic pages read right.

  - **Heroes keep their side.** On an Arabic page the scene of Monolith was mirrored while its words stayed on the left, so the stone stood next to the text and half of the picture was empty. The same could happen to any component that mirrors itself for right-to-left pages.
  - **Numbers and colors read as written.** The stats card showed 60.0 frames a second as "0.06", and a color like `#EAF1FF` had its `#` at the wrong end, in the controls and in the props table.
  - **English sentences end where they should.** A description that is not translated yet had its full stop on the left, and a shortened one lost its first letters.

- [#44](https://github.com/kleenpulse/shadow-garden/pull/44) [`ffb4c38`](https://github.com/kleenpulse/shadow-garden/commit/ffb4c38ea4dd1a7410a75eba36460f793ab32572) Thanks [@kleenpulse](https://github.com/kleenpulse)! - On the Arabic pages the arrows point forward now, to the left: after "All 45 …" on the landing page, after "About …" in the catalog, and in the footer. The cards of the landing page say "Inspect" in the language of the visitor.

- [#41](https://github.com/kleenpulse/shadow-garden/pull/41) [`d1790ea`](https://github.com/kleenpulse/shadow-garden/commit/d1790ea4de10ee218c0f93ed2fd8cbf420384214) Thanks [@kleenpulse](https://github.com/kleenpulse)! - Every component builds in a new Vite project. Its build starts with `tsc`, and it stopped in 21 components: at `process.env.NODE_ENV` (Border Glow, Eclipse Flare, Grid Horizon, Hanami, Penumbra, Shard Orbit, Silvergrass, Tidal, Warp Run), at a name that nobody reads (Anima, Animated Number, Cinders, Constellation, Contour, Ferrofluid, Lens, Ribbons, Smoke Field, Telemetry), at a type imported as a value (Strands) and at a property declared in a constructor (File Explorer). A wrong color in one of the eight heroes is now reported in the console in every environment, and Border Glow with a `sessionKey` plays its sweep once per session while you develop, too.

- [#38](https://github.com/kleenpulse/shadow-garden/pull/38) [`9d5685c`](https://github.com/kleenpulse/shadow-garden/commit/9d5685c03339c0f47d4e1b0d4d531d29400f78da) Thanks [@kleenpulse](https://github.com/kleenpulse)! - Eclipse Flare, Liquid Chrome, Shard Orbit and Hanami get their sharp picture back after the computer was busy for a moment. Before, two busy seconds were enough to keep them soft for the rest of the visit. Hanami and Warp Run are drawn exactly at 2560 x 1440 now, without being stretched by 1.2 %.

- [#19](https://github.com/kleenpulse/shadow-garden/pull/19) [`27055f0`](https://github.com/kleenpulse/shadow-garden/commit/27055f0cc73b91bb22659a92817fa06a5ec0005c) Thanks [@kleenpulse](https://github.com/kleenpulse)! - The site gets going sooner.

  - Point at Kusanagi, Sky Lanterns or Light Rays on the Components page and the live piece takes over about half a second sooner. The card of the Rubik's Cube no longer gives way to an almost invisible cube.
  - A component page no longer waits for the name of your graphics chip while it loads. The stats card asks for it when you open the card. On an NVIDIA card, that wait kept the script of a page without WebGL, such as Split Flap, busy for more than a second on a first visit.

- [#31](https://github.com/kleenpulse/shadow-garden/pull/31) [`6885ef3`](https://github.com/kleenpulse/shadow-garden/commit/6885ef342c26446a309014874836d57e2df3a9e8) Thanks [@kleenpulse](https://github.com/kleenpulse)! - Copied components work in every version of Tailwind 4.

  - Sixteen components used classes that came with Tailwind 4.1 or 4.3. A project with an older version 4 drops such a class without a message. Worst off were Sheet and eleven heroes, with `@container-size`. They took their sizes from the window instead of from their own box. In a small box the words of a hero were too large, cut off or gone, and Sheet showed half of its list or almost nothing of it. Inline Edit put its field one line too low, and Teletype typed below empty lines. The same rules are written out now. In a newer version nothing looks different.
  - If you copied one of them into a project with an older Tailwind 4, copy it again, or replace the words yourself: `@container-size` with `[container-type:size]`, `wrap-break-word` with `[overflow-wrap:break-word]`, `col-1` and `row-1` with `col-[1]` and `row-[1]`, `bg-size-[…]` with `bg-[length:…]`, `bg-position-[…]` with `bg-[position:…]`, and `text-shadow-none` with `[text-shadow:none]`.
  - The sixteen are Depth Stage, File Explorer, Grid Horizon, Hanami, Inline Edit, Kusanagi, Ledger, Liquid Chrome, Monolith, Penumbra, Shard Orbit, Sheet, Silvergrass, Sky Lanterns, Teletype and Warp Run.
  - The agent brief and the install item now bring the color for text on the accent, `--color-on-accent`. Diff Review, File Explorer, Ledger, Segmented and Visualizer use it. Without it that text kept the color of the text around it, in every version of Tailwind 4. In File Explorer and Visualizer it was hard to read. If you copied one of the five, take the CSS from its brief again.
  - If you install with shadcn and your project has its own accent, the text on it takes your own `--accent-foreground`. Under the mouse the buttons of File Explorer now stay close to your accent. Before, they turned into our purple, and the text on them was hard to read. If you installed one of the five before, install it again, not from the brief. For File Explorer remove `--color-accent-hover` from your CSS first, because the tool keeps what is there.

- [#15](https://github.com/kleenpulse/shadow-garden/pull/15) [`62b9d6d`](https://github.com/kleenpulse/shadow-garden/commit/62b9d6d37b8c625d787cf781c83baf59751fe80a) Thanks [@kleenpulse](https://github.com/kleenpulse)! - The privacy note on the Ask the Garden page now says where your messages go on the free plan: through our server to an AI model from SubQ. A free question you cancel before the answer starts now counts toward the day's ten.

- [#37](https://github.com/kleenpulse/shadow-garden/pull/37) [`b17955c`](https://github.com/kleenpulse/shadow-garden/commit/b17955c05ecd347ddf47211813ee5442eab08423) Thanks [@kleenpulse](https://github.com/kleenpulse)! - Hero Templates come first now: in the sidebar, on the Components page, in the README and when you step from one component to the next in fullscreen.

- [#32](https://github.com/kleenpulse/shadow-garden/pull/32) [`a0cd55c`](https://github.com/kleenpulse/shadow-garden/commit/a0cd55c1e0539a451a6b612a819c6e8facd4c192) Thanks [@kleenpulse](https://github.com/kleenpulse)! - In Firefox, a hero holds the page far less while its shaders are built.

  - Firefox lacks the usual way to ask whether a shader is ready without waiting for the answer. On a first visit the page stood still until every shader was done. Monolith, Kusanagi, Sky Lanterns, Grid Horizon, Warp Run, Hanami and Shard Orbit now ask in another way. For most of them the page hardly stops any more. Shard Orbit still stops now and then, together less than half as long as before.
  - Shard Orbit shows its first picture 2 to 4 seconds later than before in Firefox, because it has the most to build. The others show it about as early as before.
  - In Chrome, Edge and Safari nothing changes.
  - If you copied one of them, copy it again when your visitors use Firefox.

- [#30](https://github.com/kleenpulse/shadow-garden/pull/30) [`2c8504a`](https://github.com/kleenpulse/shadow-garden/commit/2c8504a8b7263d161fa2252afa84eb1f918b59e0) Thanks [@kleenpulse](https://github.com/kleenpulse)! - Eight hero templates can be printed, and three of them follow a page that switches its direction.

  - **On paper you can read them.** Print Kusanagi, Sky Lanterns, Shard Orbit, Monolith, Grid Horizon or Warp Run, or save the page as a PDF: the words come out black on white, with background graphics or without. Before, white words stood on white paper, or black ones on a dark sky. The words are there even when nobody has scrolled to the hero yet. Warp Run, Grid Horizon and Depth Stage printed without them then. Shard Orbit also prints its crystal as a line drawing. Depth Stage prints as you see it on the screen, and Hanami keeps the red of its button.
  - **Shard Orbit, Grid Horizon and Warp Run turn with the page.** When a page changes from left-to-right to right-to-left while it is open, the scene now changes sides together with the words. Before, it stayed where it was until the window changed its size.
  - If you copied one of them earlier, your copy does not change.

- [#32](https://github.com/kleenpulse/shadow-garden/pull/32) [`b40341c`](https://github.com/kleenpulse/shadow-garden/commit/b40341cdd908073b0edfd3bcab18c8d7f7d92533) Thanks [@kleenpulse](https://github.com/kleenpulse)! - You can read Monolith, Kusanagi and Sky Lanterns before their script has arrived.

  - On a page that comes from a server, title, text and button are there from the first paint. Before, they stayed invisible until the scene had started, which took seconds on a slow line, and without a script they never came.
  - When the hero is made in the browser, for example after a click on a link inside your app, the words still come in as before.
  - With reduced motion, the words of Monolith follow a change of size at once. Before, they came up to 1.2 seconds late.
  - If you copied one of them earlier, your copy does not change.

- [#23](https://github.com/kleenpulse/shadow-garden/pull/23) [`fa98f75`](https://github.com/kleenpulse/shadow-garden/commit/fa98f75a221d63e12ed32399d4f457e95fdf4bd1) Thanks [@kleenpulse](https://github.com/kleenpulse)! - The All and New tabs in the sidebar now show only while a component is new. The rest of the time the list moves up into their place.

- [#25](https://github.com/kleenpulse/shadow-garden/pull/25) [`781867a`](https://github.com/kleenpulse/shadow-garden/commit/781867af51e9df96e33a078c1995f0cb82461296) Thanks [@kleenpulse](https://github.com/kleenpulse)! - On a phone, a finger can scroll past every background.

  - Waves, Light Rays, Dot Field, World Map Ascii, Constellation, Plus Grid, Cinders, Mycelium, Prism, Sakura Tree, Flock Field, Chladni and Marbling used to hold the page still under a finger. A background often fills the screen, so there was no way past it. Now a swipe up or down scrolls the page, and a sideways drag plays with the effect. In return, a swipe up or down no longer stirs it.
  - A swipe leaves no trace. Marbling pulls its ink only when the finger moves sideways, the rays of Light Rays go back to their aim, and a finger no longer tilts Prism or lifts the camera of Sakura Tree. A mouse does everything it did before.
  - Nobody swipes in a straight line. A slanted swipe used to leave Prism, Sakura Tree, Kusanagi, Sky Lanterns and Monolith turned by a few degrees, and every swipe added to it. Now the view goes back to where it was.
  - Two fingers no longer make Prism and Sakura Tree jump, and Dot Field and Cinders answer every tap, also a second one on the same spot.
  - Plus Grid only reads movement up and down, so on a phone its wave now comes from the scroll of the page.
  - If you copied one of these components earlier, your copy does not change. Copy it again to get this.

- [#21](https://github.com/kleenpulse/shadow-garden/pull/21) [`67760fd`](https://github.com/kleenpulse/shadow-garden/commit/67760fd6255c510db95aaa3322497520f9b27158) Thanks [@kleenpulse](https://github.com/kleenpulse)! - On a phone, a finger can scroll past Kusanagi and Sky Lanterns.

  - Both fill the screen, and both used to hold the page still: every swipe turned the scene. Now a swipe up or down scrolls the page, and a sideways drag turns the scene. In return, a finger no longer tilts the view up or down. A mouse still does both.
  - **Sky Lanterns** no longer drifts on after you hold the pointer still and then let go.
  - Copy for Agent explains the rule, so an agent does not change it back.

- [`7186b5f`](https://github.com/kleenpulse/shadow-garden/commit/7186b5f3892f1a2361f1fe35a0b6bff4cc823765) Thanks [@kleenpulse](https://github.com/kleenpulse)! - Component pages are now built once and served as files. Before, a server assembled each page on every visit. A placeholder the same size as the workspace holds its place while the page loads, so nothing jumps.

- [#18](https://github.com/kleenpulse/shadow-garden/pull/18) [`32b7ed2`](https://github.com/kleenpulse/shadow-garden/commit/32b7ed282e3e545f8b95185f2660e5b37281c577) Thanks [@kleenpulse](https://github.com/kleenpulse)! - Kusanagi, Sky Lanterns and Circuit look the same and run much lighter.

  - **Kusanagi** and **Sky Lanterns** start without the long freeze. On a first visit they used to hold the whole page still, for up to 0.9 seconds on built-in Intel graphics. Now it is about 0.1 seconds there. The shaders compile in the background, and a background in the colors of the scene stands in until the first frame. Neither of them needs an npm package any more. Kusanagi that starts paused shows the finished scene instead of the fog of its first moment.
  - **Circuit** holds 60 frames a second on the same chip at 1920 x 1080, where it used to run at 35 to 45. At its heaviest settings it goes from about 24 to 59. Right next to a pulse, the one-pixel edge of its trail is a little more violet than before.
  - All three rest while they are scrolled out of view. The `useAnimationLoop` hook that ships with every animated component has a new option for this, `haltOffscreen`. If you copy one of the three into a project that already has the hook, copy the new hook file too. TypeScript rejects the option with the old one.
  - The WebGL collection now also lists Horizon Aurora and Prism Sweep. They draw with WebGL and need no package, so the page did not find them before.

## 0.3.0

### Minor Changes

- [`841762b`](https://github.com/kleenpulse/shadow-garden/commit/841762b52225419c0556b3819a5d36fab39335b4) Thanks [@kleenpulse](https://github.com/kleenpulse)! - Five new components, taking the catalog to 87.

  - **Contour** (Backgrounds) — a topographic map of terrain that will not hold still. The lines are not drawn, they are found: a height field is sampled onto a grid every frame and marching squares walks it once per altitude, emitting segments wherever the land crosses that height. The pointer raises a hill the contours route around, and because the contour interval is fixed rather than the line count, the extra altitude produces extra rings instead of restretching the ones already on screen.
  - **Rainglass** (Backgrounds) — rain on a window with a city somewhere behind it. There is no scene being blurred; the backdrop is built out of focus to begin with, so the drops have something to bend without a render target or a blur pass anywhere in the frame. Each drop is a pure function of time inside its own grid cell, and the descent is stick-slip — holding by surface tension, breaking loose, running, stopping — with the trail existing only above the drop that made it.
  - **Neon** (Text Animations) — a neon sign, with everything that is wrong with a neon sign. Tubes strike one at a time rather than together, the steady state carries a mains hum, and every so often one tube gives up for a third of a second and comes back. The glow is baked once per letter into a sprite, so a frame is a handful of draws no matter how wide the word.
  - **Rime** (Text Animations) — hoarfrost taking a word, Molten's opposite number. Crystal tips seeded on the glyph edges creep across the letters, fork at a fixed lattice angle, and die where they run out of glyph, so cost tracks the growing edge rather than the area. The text underneath is never redrawn, which makes the thaw nothing more than fading ice off type that was always there.
  - **Dial** (Micro-interactions) — a machined rotary knob: angular drag with detents you feel on the way past, inertia on a flick, and a spring that settles into the nearest stop. The angle lives in a motion value, so the only thing React holds is the detent index — and arrow keys step through the same spring the hand does.

- [`841762b`](https://github.com/kleenpulse/shadow-garden/commit/841762b52225419c0556b3819a5d36fab39335b4) Thanks [@kleenpulse](https://github.com/kleenpulse)! - Six new components, taking the catalog to 82.

  - **Mycelium** (Backgrounds) — a Physarum slime mould run as a swarm rather than a field equation: up to a million agents in a floating-point texture, each sensing the trail ahead of itself, turning toward it and depositing more. The pointer is food laid into the trail map, so the veins route to your cursor over several seconds instead of snapping to it.
  - **Molten** (Text Animations) — type that melts and fuses, by thresholding a blurred coverage field rather than moving glyphs, so two stems close into one surface instead of overlapping. The real word stays in the DOM the whole time: selectable, searchable and read correctly aloud.
  - **Weave** (Power-User Systems) — a position-based cloth solver. Distance constraints relaxed to convergence on a fixed timestep, draggable, and shaded by each quad's own extension against the tear threshold, so the load path is visible long before anything fails.
  - **Telemetry** (Power-User Systems) — a metric board that behaves as one instrument: hovering any tile broadcasts a single timestamp and every other tile reports its own value at that same instant. Threshold breaches are recorded on the sample, so a scar travels with its data.
  - **Passcode** (Micro-interactions) — a one-time-code field with per-character springs, a staggered paste, a shake on rejection and a fold into a tick on success, built on one real input so SMS autofill, password managers and screen readers all keep working.
  - **Rewind** (Power-User Systems) — a scrubbable undo history that draws the futures you abandoned instead of destroying them. Controlled, in the same shape as Ledger.

## 0.2.0

### Minor Changes

- [`3d4161a`](https://github.com/kleenpulse/shadow-garden/commit/3d4161a500a83d789557ba3fa3d850a9c4406995) Thanks [@kleenpulse](https://github.com/kleenpulse)! - Shadow Garden is fully open source under MIT, and the catalog reflects it: the free/pro tier concept is gone from the data model and every surface. All 76 components ship complete source, the sidebar filter is now All/New (old persisted filters migrate automatically), the free-components collection folded into the 16 that remain, and structured data declares `isAccessibleForFree`. Premium components live in a separate private repo.

### Patch Changes

- [`3d4161a`](https://github.com/kleenpulse/shadow-garden/commit/3d4161a500a83d789557ba3fa3d850a9c4406995) Thanks [@kleenpulse](https://github.com/kleenpulse)! - The workspace Preview/Code pill no longer flies in from the previous page's position when navigating between components — its shared-layout id is now scoped per slug. Mask Blur also gained its React Bits attribution.
