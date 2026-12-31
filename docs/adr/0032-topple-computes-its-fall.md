# 0032. Topple computes its fall and winds the recording back

- **Status:** Accepted
- **Date:** 2026-12-30
- **Applies to:** `components/registry/topple/topple.tsx`, `topple-engine.ts`, `topple-run.ts`, `topple-layout.ts`, `topple-still.ts`

## Context

Topple is a new hero: a run of dominoes that starts beside the button and grows until the last block is sixteen times as tall as the first. The button pushes the first block. That promise is only worth something if every press brings the last block down, in every box, with every value of the controls, and also when somebody tips a block in the middle or presses again while the run stands up. An animation with fixed times can only play one of these cases.

It talks to WebGL2 itself ([ADR 0011](0011-raw-webgl-compiled-in-the-background.md)).

## Decision

**The fall is computed, 960 steps a second.** Each block turns on the edge that it falls over, with the weight and the inertia of a solid block. Two neighbors only meet at the front corner of the block behind and the face of the block ahead, so one formula (`measureTouch`) finds the contact. It pushes them apart and never pulls.

**`realHeight` says how tall the last block is in real life, and gravity follows from it.** Taller things fall more slowly. At 0.8 m the last block lands 3.2 seconds after the press. At the 1.8 m of the first plan it took 4.7 seconds, too long for a button. The slider of the page ends at 6 m, and the code stops at 50. From 90 m on the last block came down so slowly that it did not count as landed, and the run wound back and pushed again without end.

**The way back is the recording.** 60 times a second the angles of all blocks go into a tape of 15 seconds, and the run stands up by playing the tape backward. A press during that time takes the speeds from the tape and falls on from there. The entrance is the same thing: the run falls once in memory, the scene fades in with the blocks lying, and they wind back.

**A press on a block goes on for 0.2 seconds.** One blow of any strength was not enough where the blocks stand close and grow fast, because the next one can have 2.7 times the inertia. A finger pushes until the block goes over, so the press keeps up its speed (`PRESS`). It always pushes along the run. In the version before, it pushed away from the eye, and 15 of the 28 blocks fell back onto the button. In 4,000 random layouts every press on the button and every click on a block now reaches the last block.

**The run is searched for each box.** Its path is a curve with six numbers. `layOut` tries up to 168 small changes and keeps what stands best: no block under the words, none cut off at the sides, the last one tall, no bend that the fall cannot take. In a wide box the last block may stand out at the top by a tenth of the height of the box, because it looks taller that way. The search works in a miniature that is at most 720 px on its short side, so screens of the same shape get nearly the same picture: at 1920 x 1080 a block stands within 0.2 % of the short side of its place at 1280 x 720. On a 4K screen it is up to 11 %, because the words have a largest size and leave more room there. That takes about 7 ms. At the start it is cut into slices of 8 ms per frame. While a box is being resized the curve stays as it is, and 120 ms after the last change it is searched again. For new words it is searched at once and once more after those 120 ms, because on a page that shortens all transitions a changed title gets its new font size a moment too late. The loop watches the words as its second box (`resizesWith`, [ADR 0002](0002-animation-loop-host.md)), so the run also follows a larger text size, another typeface and text that a visitor has spaced out. Two listeners stay beside it for a change that leaves this box as it is: a `MutationObserver` for a shorter label, which moves the edge of the button (a translation by the browser, of which React does not hear), and `loadingdone` for a late font in a title that wraps.

**The view turns around the first block.** So the run stays at its button. How far it can turn, 0.15 rad to the side and 0.1 up or down at most, is tried out for each layout (`reachOf`): it stops before a block runs through the words, or goes past the edge by more than 4 % of the width. A fifth of the way is always free, so a few blocks can leave the picture for as long as the view is turned: 8 of them at 390 x 844, and 2 at 1280 x 720 with a title of 60 letters. The pull gets harder on the way there. A key turns the view to that limit and not by a step, and 0.9 seconds after the key goes up the view goes home.

**The landing is one event.** The shock starts at the last block and reaches the first one 0.16 seconds later. Every block on its way hops, also one that still stands because somebody has tipped a block in the middle, and so do the title, the text and the button, one after the other.

**A nod runs along the blocks** every 12 seconds until the first push, and each time the hero comes back into view. Its speed is 82 % of what tips a block at rest, and it leaves out a block that a mouse has just brushed, so it can never start a fall.

**The words never wait for the scene.** They stand from the first frame on, and the scene asks for its graphics context two frames later. A press that comes too early is kept, and the run falls as soon as it stands. ([ADR 0028](0028-the-words-of-a-hero-stand-in-the-html.md) lets the words of a hero come in when it is made in the browser. Here they do not, because the first block belongs beside a button that is there.)

**A link opens 1.4 seconds after the click,** when the run is half down, and at once on a second click. A click with Ctrl, Cmd, Shift or Alt belongs to the browser. When the visitor goes somewhere else in between, nothing opens any more: another page, another place inside of the page, Back, or a router that changes the path. A page that the browser keeps for Back forgets the link too. A script that only writes the query, or the hash with `replaceState`, does not stop it.

**`onLand` answers a press on the button once.** It comes when the last block is down, or within 0.4 seconds when the scene stops before that because it is paused or scrolled away. Several presses during one fall get one answer, and a run that was tipped by hand gets none. If nothing can fall, because of `paused`, reduced motion or no WebGL, it comes right after `onCtaClick`. If `onCtaClick` takes the hero away at once, `onLand` stays silent and the browser follows the link itself.

**A mouse acts when it is pressed, a finger when it lets go.** So a swipe that starts on the button or on a block scrolls the page and pushes nothing. Up and down belongs to the page ([ADR 0013](0013-a-finger-can-scroll-past-a-hero.md)). A swipe to the side turns the view after 10 px on the floor, and after 18 px on a block it knocks blocks over. A press with Ctrl pushes nothing, because on a Mac that is the right button. On other systems the push then comes with the click. When the browser takes a drag away, the view goes back to where it was before.

**One formula makes every shadow.** `clearOf` says how far a ray of light passes beside a block. The floor asks it once per block, and so do the blocks among themselves, with at most four neighbors that the processor has picked. So there is no shadow map with its steps, and a shadow gets softer with its distance. The same formula finds the neighbor that a block mirrors.

**With reduced motion the fallen run is solved and not simulated.** `lieDown` leans each block until it touches the next one, in 0.3 ms, and the picture cross-fades. Playing the whole fall in one go took more than half a second on a slow computer.

**Without WebGL the same blocks are drawn as an SVG,** standing and fallen, from the same layout and the same colors. The large CSS gradient behind them exists only then, because a gradient costs shaders on a first visit.

**A weak chip gets fewer pixels while the blocks move, and only if that helps.** Two rounds of 0.4 seconds above 20 ms per frame try a smaller picture. It is kept when it proves itself twice. The rounds are measured in time and not in frames, because the piece moves for only a few seconds, and a slow phone never got to a verdict. The still picture always has all its pixels, up to 3.7 million.

**The lines of the title open up only when their letters need it.** The line height is 0.86. It is 1.04 when a letter hangs below the line or a capital carries a mark, 1.24 when a title has both, and 1.3 for tall scripts. The test reads the title in its NFD form, where every cedilla, ogonek and accent is a sign of its own. The accent of a Greek capital stands beside it and does not count. Of 211,698 pairs of letters in 38 languages 408 still touch. With a test for g, j, p, q and y alone it was 25,030.

**The text takes the ink that the floor allows.** `inksOn` works out how dark and how light the floor gets in this light, and picks the soft dark or light ink above a contrast of 7 to 1, and else black or white.

## Lines that look useless and are not

| Line | Why it stays |
|---|---|
| The empty layer with `[&:dir(rtl)]:pl-px` (`gauge`) | The loop watches it. Its content box changes when the page changes direction ([ADR 0026](0026-a-hero-on-paper-and-on-a-page-that-turns.md)) |
| `--side` on the root, written from the direction that `getComputedStyle` names | The shadow of the button and the corner on which a line of the title tips need the side. The class `[&:dir(rtl)]:[--side:-1]` alone is not enough. It only knows the `dir` attribute, so on a page that turns with `direction: rtl` in its CSS the shadow fell to the wrong side, and a default Next app turns it into a list of languages ([ADR 0014](0014-monolith-light-from-formulas.md)). The class stays for the time before the first measurement and for a page without a script |
| Six plain fills under the button (`SOFT_EDGE`) | They are its shadow. A `box-shadow` froze a first visit for 333 ms on an NVIDIA chip |
| `setPointerCapture` for the mouse only | A finger already holds the element that it touched. Moving that hold to the root fires `lostpointercapture` there, and the drag was over |
| `offsetX` and `offsetY` instead of the box of the root | They are right inside a parent that is scaled or turned. Over the words they count from the word, so there the box is used |
| `warm` in `draw`, which returns `false` four times | Each pass is drawn once by itself while the canvas is hidden, so the first drawings do not all fall into one frame |
| `rests` in the fall | A block that lies on the floor, or leans on one that lies, gives way no more. A plain fall looks the same without it. Where two falls meet, or a block tips back onto the run, the blocks then stayed up to 17 % of their height inside each other |
| The hop of a block in `uSunIn.w` | The fourth number was free. `hinge()` reads it for the block, its shadow and its reflection |
| The space after each line of the title | The lines are blocks. Without the space the `textContent` of the title is "Startsmall." |
| `[contain:size]` with `[contain-intrinsic-height:32rem]` | In a parent without a height the hero is 32rem high and not 0. The stage of the site has only a least height, so the preview lays the hero into a layer (`absolute inset-0`). Without that layer the stage grew to 512 px on a phone, and the page jumped by 152 px |
| `Math.max` in `windAt` | Just before the end of the way back, rounding put the reading place a hair before the first row of the tape. Every angle was missing for one frame, and no block was drawn |
| The question for angle and speed in `passNod` | The nod gives 82 % of what tips a block at rest. A block that a mouse has just rocked went over, and the whole run with it |
| `RESTS_AFTER`, 0.8 seconds | A hand that holds still may not keep the scene drawing. But a slow drag does not send an event for every frame, and a scene that stops and starts between two events looks like a slow computer to the rule for weak chips, which measures in rounds of 0.4 seconds |
| `aimCamera` at the end of `placeBlocks` and in `letGo` | `play()` aims the camera, and it does not run while the hero is paused or at rest. Without these lines a resize threw a paused picture back to the front view, and a drag that the browser took away stayed turned |
| `pagehide` beside `beforeunload` in `LEAVES` | `beforeunload` comes when another navigation starts, also when its page needs seconds. A press after that starts a timer that the browser keeps together with the page, and Back opened the link at once. `pagehide` comes when the page is really left |
| `if (!root.current) return` after `onCtaClick` | The app can take the hero away in that call |
| `event.repeat` on the button | A key that is held down would click again and again |
| `hasMoved` and `isStill`, two arguments of `draw` | A change of size asks for a picture at once, and no time has passed in it ([ADR 0002](0002-animation-loop-host.md)). Nothing has moved then, but in the middle of a fall it is not a still picture. Taken for one, it got all its pixels and could hold up a weak chip for a frame |
| `forced-color-adjust-none` and `color` on the scene and on the button, `forced-color-adjust-auto` inside the button | In the high contrast mode of Windows the system picks the color of every ring, and it picks it for its own black or white pages. In a dark contrast theme that is cyan, 1.1 to 1.9 to 1 on this cream floor. So both rings keep the ink of the words there, and the words and the face of the button get the colors of the system. `forced-colors:hidden` takes away the shadow and the edge of the button, because the system fills them with one plain color |
| `WEBGL_provoking_vertex` set to the first vertex | It saves compile time on Direct3D |

## Consequences

- It is a lot of source for one hero: five files with about 3,200 lines.
- In a fresh browser the scene comes after 0.5 to 0.9 seconds, and up to 1.2 on a busy computer, because the shader of the blocks compiles that long in the background. Until then the words stand on the color of the floor.
- One block is never more than 1.22 times the one before it. With 16 blocks the last one gets at most 20 times as tall as the first, whatever `tallest` says.
- A short sweep of a finger over the blocks can leave them standing when they are few, close and steep (16 to 20 blocks, `tallest` 40, `spacing` under 0.36). A tap always works.
- With a floor of a middle tone and `sunAngle` at -60 the shadow of a window bar can cross the small text. The contrast is 4 to 1 at that point and 6 to 1 on average.
- Each hero holds one WebGL context, and a browser keeps about 16.
- New words in `onCtaClick`, as a label that says "Thanks", move the run in one frame, also in the middle of a fall: 56 px for a shorter label, 145 px for a longer one. Keeping the old place until the run stands again was tried and is worse, because the blocks then stand behind the longer button or in the small text for the whole fall.
- A router that needs longer than 1.4 seconds before it changes the address does not stop the link. The entry tells customers with a router to navigate from `onCtaClick`.
- At rest nothing is drawn, also while a mouse button is held on the floor without moving. Only the nod wakes it by itself.
