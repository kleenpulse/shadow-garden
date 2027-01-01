# 0062. Sakura Tree is painted on a folding screen of gold

- **Status:** Accepted
- **Date:** 2027-01-01
- **Applies to:** `components/registry/sakura-tree/sakura-tree.tsx`, `sakura-tree-scene.ts`, `sakura-tree-shaders.ts`, `sakura-tree-bakes.ts`, `sakura-tree-painting.ts`, `sakura-tree-air.ts`, `sakura-tree-room.ts`, `sakura-tree-still.ts`

## Context

The old Sakura Tree loaded two models (5.4 MB and a meadow) and drew them with three.js. Its blossoms were soft balls of pink, its catalog card never moved because of the weight, and the owner looked at it and said that the tree was unhealthy and could use some leaves.

The catalog has a real cherry tree already: Hanami ([ADR 0020](0020-hanami-grows-its-tree.md)) grows one in code, by a river, in the morning sun. A second real tree would be a copy. So this one is a painted one. Around 1600 the painters in Kyoto put whole trees on folding screens of gold leaf, for rooms that had no light but a lamp on the floor. The gold was there to carry that one light through the room. That is the piece: a dark room, one paper lantern, and an old cherry tree on gold. It follows that way of painting and no single picture.

It is a background and not a hero ([ADR 0063](0063-a-piece-that-brings-words-is-a-hero.md)): it brings no title, no words and no button, and no side of the picture is kept free for them.

It talks to WebGL2 itself ([ADR 0011](0011-raw-webgl-compiled-in-the-background.md)).

## Decision

**The gold is metal, not a yellow picture.** Every square of leaf (10.9 cm, the real size) is laid a little askew, overlaps its neighbor by a few millimeters, and is worn through to the red ground here and there. The light of the lantern and of a paper door is worked out on that surface. So the same square is bright from one place and nearly black from the next, and the screen changes when the lantern moves or when you walk. A yellow texture with a glow on top never did that.

**The screen stands in folds of 22 degrees.** One half of the panels looks at the lantern, the other half looks away. That gives the picture its strong light and dark next to each other, without a second lamp. Each panel also throws a little light on its neighbor, near the fold.

**The painting lives in the plane of the screen.** `paintTree` works in meters along the unfolded screen (3.72 x 1.7), and `hang` folds that plane into the room. So a limb runs across a fold without a seam, and blossoms, shadows and falling petals all use one set of coordinates.

**The tree is half set and half grown.** Four limbs are placed by hand (`LIMBS`), because the large empty field of gold on the left and the trunk that leaves the picture at the top are what make it look like a screen and not like a tree on a wall. Branches, twigs, blossoms and leaves grow from them by rules. `seed` 1 is the one that was placed, every other number bends the limbs and the clouds and grows other twigs.

**Limbs melt through the depth buffer.** All stems are drawn in one call, and each pixel writes how deep it lies inside its stem (`gl_FragDepth`). The stem that is deeper inside wins, so two limbs that cross have no outline between them. The ink is dark at the rim and pooled in wet spots, the way ink dries on gold. The moss is a field of malachite dots, as on the old screens.

**A blossom that lets go leaves a gap.** When a petal comes loose, its flower loses exactly this petal (`texelFetch` of the number of the petal in the atlas), and the petal in the air starts at that place. It grows back after three seconds. Petals in the air throw a shadow on the gold, smaller and sharper the nearer they are to it, and the shadow follows the folds (`shadeOf`). They land on the floorboards and stay there, up to 560 of them.

**The pointer carries the lantern, a drag walks, a press blows.** The lantern follows a mouse softly and never catches it. A drag moves you along the screen, and a mouse can also raise the eye. A press that is let go where it began is a breath: the branch gives way and up to 18 petals fly off. A press that travelled is none, also when its way did not count as a drag (`isTap`). A finger drags sideways only and the page keeps up and down ([ADR 0013](0013-a-finger-can-scroll-past-a-hero.md)). A `pointercancel` takes you back to where the press began (`undo`), because the gesture belonged to the page. A drag that a pause cuts off stays where you last saw it (`stay`), and nothing goes on with its speed when it plays again. A prop that changes does not end a drag.

**The weather changes the room and the metal.** `clear` is gold in lamp light, `breezy` the same with a flame that flickers, `overcast` is silver leaf in the cool light of a paper door, and `storm` is silver that has tarnished, with rain in thin lines. Silver screens really do turn blue, violet and brown in the order of the color rings of a thin film, square by square, first at the overlaps.

**All motion is the same on every screen.** Petals move in equal parts of a frame, each at most 1/90 of a second. The springs of the walk, the lantern and the distance are solved exactly (critically damped), so the length of a frame does not matter ([ADR 0002](0002-animation-loop-host.md)).

**A still picture follows its controls.** While the piece is paused, or under reduced motion, there is no time in which the light, the distance or the number of blossoms could travel to a new value. So a changed prop shows at once, and only that one: `hold` compares the props with those of the last picture, and `follow` puts just the changed ones on their new value. A pause without a change freezes everything where it is, also in the middle of a walk or a change of weather. When the number of petals changes, `fill` takes some out of the air, or lets new ones fall to a random height, so that they are spread like the others. When the wind or the weather changes and the wind had died down before, `blow` brings it back.

**It comes to rest.** The wind dies down 16 seconds after the last sign of a visitor, the last petals land, the gaps in the blossoms close, the flame stands still, and then nothing is drawn. A move, a press, a key or a scroll wakes it up.

**The start does not hold the page.** Nothing heavy happens while React renders, and every heavy deed has a frame of its own:

1. The WebGL context waits until the page has painted itself: four frames in a row that came on time, or twelve frames at the latest (as in [ADR 0020](0020-hanami-grows-its-tree.md)).
2. The programs go to the compiler, at most four at once (`MOST_LINKING`), the slowest first (the order of `SHADERS`). All eleven together cost a late frame on every start.
3. `paintTree` grows the tree.
4. `rehearse` lets petals fall for six seconds, so that the first picture has some in the air and on the floor. Nobody sees it, so it takes ten steps a second and not ninety.
5. Eight chores: the clouds, the wood, the blossoms, the foil and the four rows of the atlas. Each one begins as soon as its own program is compiled, and the next one waits until the chip has finished the last (`fenceSync`).

Before this order the painting ran inside the render, on the server too, and the rest in the first frame, and the page stood still for 0.23 seconds. Until the first picture is there the box is as dark as the room, and then the lantern is lit, within 1.5 seconds. With reduced motion the finished picture is there at once, and a drag moves the view without a throw.

**The shaders that bake keep their loops.** Direct3D writes a loop out when it knows how often it runs, and it copies a function into every place that calls it. The shader of the atlas ended up with 33 copies of one petal and took 2 seconds to compile, more than all others together, and the first picture had to wait for it. So `uOne` is a uniform that is always 1: the length of a loop is not known before it runs, and the loop stays a loop. All flowers also share one loop over their petals. The same atlas compiles in 0.3 seconds, and it is the same to the last bit but for 60 of 8 million values, which are one step of 255 off.

**The chip only pays for what is seen.** A card is cut to its drawing: `REACH_OF_CARD` holds how far each of the 16 drawings reaches in six directions, and on the side where the shadow falls the card is that much longer. One square for all of them had more than twice the area around a blossom, and four times around a leaf. The room behind the screen has a hole where the gold stands (`holeOf`): four strips around the largest rectangle that the screen surely covers.

**Without WebGL the same tree is painted on a 2D canvas,** flat, like a woodblock print, with the lantern. It takes the same numbers for the distance (`standAt`).

**Six props kept their name, their default and their range,** so an old link still works: `windSpeed`, `fallingPetals`, `bloomAmount`, `weather`, `windDirection`, `cameraDistance`. `blossomColor`, `leafColor` and `seed` are new.

## Lines that look useless and are not

| Line | Why it stays |
|---|---|
| `offFold` moves a blossom away from a fold | A card is flat. Across a fold it would stick out of the screen |
| `dx` and `dy` are handed to `textureGrad` for the foil and the atlas | Every square of leaf and every blossom reads another place of its texture. Without the true steps a thin bright line stood at every border |
| `uShare.z` carries the width of a rain line in pixels | A line of a fixed width was gone on a large screen and a bar on a small one |
| `list` holds the petals behind the lantern first (`behind`) | They are drawn before it, the others after it. Nothing is sorted |
| The last 90 petals on the floor fade (`FADES_LAST`) | Petal 561 takes the place of the first one. Without the fade it vanished in front of your eyes |
| `uFlame.a` is not the light but how far the lamp is lit | The paper of the lantern must not get brighter than white when it flickers |
| `[:where(&)]:h-full` and `w-full` on the root | A class of the page always wins over them |
| `+ min(u, 0.0)` in `petalAt` | Without it every petal has a hairline that runs through the heart of the blossom and out on the other side |
| `write` in `sakura-tree-air.ts` sets eight numbers one by one | A list for every petal was 50 KB of garbage in every frame |
| `uBreath.w` is the size of a pixel, one meter away | The cut of a card needs it: the soft edge of a shadow is as wide as a few pixels, not as a part of the card |

## Numbers that belong together

| What | Where | Goes with |
|---|---|---|
| The six sides of each card (`REACH_OF_CARD`) | `sakura-tree-shaders.ts` | The drawings in `sakura-tree-bakes.ts`. Change a drawing and measure again, or the card cuts it off: its farthest point in the directions 30, 90, 150, 210, 270 and 330 degrees |
| `FOLD`, `PANEL_WIDE`, `SCREEN_HIGH` | `sakura-tree-shaders.ts`, `sakura-tree-painting.ts` | `hang` in the shader, `spotAt` and `holeOf` in `sakura-tree-room.ts`, `sakura-tree-still.ts` |

## Consequences

- One frame at 1920 x 1080 costs a UHD 630 12.2 ms of the 16.7 it has, and the piece runs at 60 frames per second. The old scene needed 23.5 ms and ran at 40. The page itself works 0.7 ms per frame, before 3.5, with 8 draw calls instead of 345. In a box of 2560 x 1440 the canvas has 3.2 million pixels (`MOST_PIXELS`) and a frame costs 15 ms. That still gives 60 frames per second, where the old scene ran at 19.
- On a first visit, with empty caches, at most one frame comes late, and the first picture is there after 0.7 seconds. The old one showed its first after 0.45 seconds, but with the models on the same disk. A visitor had to download 6.25 MB first.
- There is no package to install and no model to load. The script a visitor loads for it (without React) went from 986 KB to 68 KB, or from 268 KB to 26 KB with gzip, and 6.25 MB of models are not loaded any more.
- The two models in `public/models/` are used by nobody now. They stay until the owner decides.
- It is dark in both themes. A screen of gold needs a dark room.
- In a very wide box you stand a little nearer, and the lantern is cut by the lower edge. In a narrow box you stand before the trunk, and the lantern stands there too.
- With some seeds a twig ends right above the lantern and looks burnt by the light.
