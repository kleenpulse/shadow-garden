# 0027. Shipped source works in every Tailwind 4

- **Status:** Accepted
- **Date:** 2026-12-26
- **Applies to:** every file that a registry entry ships, `scripts/registry/class-age.ts`, `scripts/registry/rules.ts` (`class-in-every-v4`), `lib/registry/bench-tokens.ts` (`CUSTOM_UTILITIES`), `lib/registry/shadcn.ts` (`GOES_WITH_THE_ACCENT`)

## Context

The agent brief, `/llms.txt` and the README say that a component needs Tailwind CSS v4. Tailwind adds classes in its minor versions, and a project with an older version drops a class it does not know, without a message. This repo has 4.3.3. Sixteen entries used classes that came with 4.1 or 4.3.

The worst one was `@container-size` (4.3), on the root of Sheet and of eleven of the thirteen heroes. Without it there is no container. Units like `cqi` then count from the window, and a rule like `@container (orientation: landscape)` never matches. Tried with Tailwind 4.0.0 itself:

- In a box of 420 x 640 pixels inside a wide page all eleven heroes were wrong. The title of Kusanagi was set at 78 pixels instead of 23 and cut off on both sides. The title of Grid Horizon lay on its own text and button. Warp Run showed no words at all.
- In a window of 1440 x 900 Hanami, Liquid Chrome, Penumbra, Silvergrass and Sky Lanterns showed their phone layout.
- On a phone Grid Horizon, Warp Run and Depth Stage showed their wide layout.
- In a box of 380 x 560 pixels inside a wide page the list in Sheet was half as high at the middle stop (122 pixels instead of 244), and at the lowest stop not one row fitted into it.

`col-1` and `row-1` (4.1) lay two layers in the same cell. Without them the layers stand below each other: Inline Edit put its field one line too low, and Teletype typed below an empty line for every line it had been given.

## Decision

**What came after 4.0 is written as its property.** Every version 4 knows this spelling, and it makes the same rule.

| Came later | Written now |
|---|---|
| `@container-size` | `[container-type:size]` |
| `wrap-break-word` | `[overflow-wrap:break-word]` |
| `col-1`, `row-1` | `col-[1]`, `row-[1]` |
| `bg-size-[…]`, `bg-position-[…]` | `bg-[length:…]`, `bg-[position:…]` |
| `text-shadow-none` | `[text-shadow:none]` |

It looks like something to tidy up, and the editor may offer the short name. Leave it.

**A rule watches it.** `class-in-every-v4` in `check:registry` reads the words in the strings of every shipped file, so it also sees a class in a constant, in `cn()`, in a template string and in `className = "…"`. In a stylesheet it reads `@apply`, where an unknown class even stops the build. It fails on a word that Tailwind 4.0.0 does not know. The list is in `scripts/registry/class-age.ts`.

**Our own utilities stay.** `scrollbar-thin` and `scrollbar-none` are `@utility` blocks in `app/globals.css`. Tailwind 4.3 has classes with the same names, but our `scrollbar-none` also hides the bar in a Safari older than 18.2, which has no `scrollbar-width`. The agent brief and the install item ship both as CSS, from `CUSTOM_UTILITIES`. The rule reads the same list and skips them.

**What lies on an accent follows the accent.** The shadcn tool keeps a theme color that a project already has, and every shadcn project has `--color-accent`, by default almost white in light and almost black in dark. Our white text on theirs has a contrast of 1.09 to 1. So the install item asks for the project's own colors first, and ours are the fallback. `--color-on-accent` is `var(--accent-foreground, var(--sg-on-accent))`, and `--color-accent-hover` is their accent with a tenth of their text color in it. The CSS in the agent brief sets the accent and the text on it together, so it needs no such step.

**Previews may use everything.** They never ship.

## Consequences

- **After an update of Tailwind the list needs what is new.** Until then the rule does not see it. The list was made by asking Tailwind and not from the changelog, and it can be checked the same way. Load the old and the new version with `__unstable__loadDesignSystem` from `tailwindcss/dist/lib.mjs`, and take all names from `getClassList()` and `getVariants()`, the same names with a modifier, and every root in `utilities.keys("functional")` with arbitrary values. `candidatesToCss()` answers `null` for a class that a version does not know. The rule has to flag exactly the words that only the new version knows. On 2026-12-26 this was so for all 23,286 classes and 398 variants of 4.3.3. Keep the old version in a folder outside of the repo.
- With a modifier the rule is stricter than that: 4.0.0 knows `shadow/50` and ignores the `50`. So it is flagged too.
- A string that only looks like a class is flagged as well, for example an id like `tab-4`. Name it differently.
- A class that is put together at runtime is not seen. Tailwind does not see it either.
- `cn()` counts `@container-size` and `@container` as the same kind of class. A customer who passed `@container` to Depth Stage or Monolith took the size container away, and the layout with it. `[container-type:size]` stays.
