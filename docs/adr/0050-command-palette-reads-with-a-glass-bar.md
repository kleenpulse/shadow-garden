# 0050. Command Palette reads with a glass bar

- **Status:** Accepted
- **Date:** 2026-12-31
- **Applies to:** `components/registry/command-palette/` (`command-palette.tsx`, `command-lens.ts`, `command-search.ts`, `command-palette-preview.tsx`, `command-palette-preview-garden.tsx`), `components/shell/CommandMenu.tsx`

## Context

The first Command Palette was the usual list in a box with borders: the chosen row had a tinted background that jumped from row to row. It is also the palette of this site, and there it had three faults that nobody had written down. The actions in the bar at the foot could not be reached with the arrow keys, because they stood outside of the list. Typing "theme" did not find "Toggle theme" for the same reason. And a favorite was chosen together with its twin in the list of components, because a row was known by its label.

## Decision

**The chosen row lies under a reading bar.** That is the half round glass rod people push over a page: it enlarges one line and gathers the light in a bright line below. It glides from row to row, and the text it passes is really enlarged, not faded in. So the eye sees where the choice went, also when an arrow key is held.

**The bar moves without a loop.** The glass is moved down, the picture in it is moved up by the same way, both by the browser. The picture is made of copies of the rows between the start and the end of the way, three for one step. Nothing runs at rest.

**The list slides under the bar when it has to scroll.** The list itself jumps to its new place, the sheet in it starts where it was and glides. So the bar stays where it is and the rows pass below it. When the palette opens, the list stands at its first row if the chosen one is in sight there. Only if not, the chosen row comes to the middle.

**The list fades at the end where there is more of it.** The fade grows with the way that is left, so the first and the last row are never pale. It is a mask on the list, written only when it changes, and it works on the frosted panel too, where a gradient in the color of the panel would show.

**`cmdk` keeps the keys, the roles and the choice; the search is ours** (`shouldFilter={false}`, `command-search.ts`). Three reasons: the matched letters can only light up when we know which ones matched; React has to know the order of the rows, or they cannot fly to their new places; and names written together, like `CommandPalette`, are found by their capitals (`cp`). A keyword that matched is shown at the end of the row, so nobody wonders why the row is there.

**Only the rows near the reader are in the page** (`FIRST`, `AHEAD`, `cutAt`). The palette starts with 24 rows. More are made when the reading bar or the scroll position comes near their end, and an empty box with the exact height of the missing rows stands for the rest, so the list scrolls as if all of them were there. A key then costs the same with 20 commands and with 2,000. `cmdk` walks over the rows it finds in the page, so a key that goes far (End, arrow up on the first row, arrow down with Alt or Meta) makes all of them first. Every row carries its real place (`aria-posinset`, `aria-setsize`), so a screen reader does not count the rows that happen to be there.

**All places are read once per change, before anything is written** (`survey`). Before, the code asked for the place of a row again after it had put new copies under the glass, and each time the browser had to lay out the page once more.

**A row is drawn again only when it changed** (`memo`). It has a price: `cmdk` looks for the chosen row right after its own render, and at that moment the page still shows the one before. So two things are done here instead: `settle` brings the chosen row into view, and `aria-activedescendant` gets the right row once the rows are drawn (`queueMicrotask`). Without the second one a screen reader hears the row before the chosen one.

**The choice is let go before a page turns** (`flushSync` in `turn`). When the chosen row leaves the page, `cmdk` chooses the first row of what is left, and the entry that is active on the new page would lose the bar at once.

**A command is known by its `id`.** `initialValue` still takes a label, for people who used that.

**The bar at the foot is made of buttons.** Tab reaches them, and typing finds their commands in the list. They are not part of the list, because "nothing found" must not choose one of them.

**Every one of them is always in sight.** They wrap into as many rows as they need, and the list gives up the height. The browser shares the height out (a flex column with `min-h-0` on every box between the panel and the list), so no script measures the foot, and the first paint of a page from the server is right already. One row that scrolls sideways looked calmer. But a mouse cannot scroll sideways, and on every component page of this site the sixth action ("Favorite: Ledger") stood behind the edge, with nothing to show that it was there. Only when they need more than 40 % of the height, the bar scrolls.

**It stays above the keyboard of a phone.** An on-screen keyboard covers the lower part of the page and changes no size in it, so the bar at the foot stood behind it. With `fixed` the palette asks how much of the page is free (`visualViewport`, `room`, `--room`), and the list gives up the rest. The field does not move. The height is multiplied by `scale`, because the same window gets smaller when somebody zooms in with two fingers.

**One observer, and one pixel.** While the palette is open, a `ResizeObserver` hears the box and the list change their size, and the fade is right again, also in a box that somebody drags smaller. The veil has one pixel of padding on a right-to-left page, so the same observer hears a page that changes its direction, and the arrows turn with it ([ADR 0026](0026-a-hero-on-paper-and-on-a-page-that-turns.md)). A class alone would not do: a default Next app turns `:dir(rtl)` into a list of languages ([ADR 0014](0014-monolith-light-from-formulas.md)). A page that turns by CSS alone is heard with the next key.

**A closed palette has no list** (`CLOSED`). The menu of this site stands on every page and is closed most of the time. It makes no search and no rows until somebody opens it.

**Commands may arrive late.** A list that is fetched when the palette opens is empty at first, and so is a search on a server. Then the choice waits (`LATER`), and the first command, or the one that `initialValue` names, gets the bar when it arrives. That is not the same as `initialValue={null}` (`NOTHING`), which means that nothing is chosen until somebody moves.

**A command can open a page** (`commands`). The bar starts on the entry that is active there. Backspace in the empty field goes back to the command it came from. If that one is not in the list, because it stands at the foot, the bar goes to the active command or to the first one.

**The search by word starts remembers where it failed** (`lost` in `byWordStarts`). Without that, a label that repeats a sign, like an IPv6 address, took up to seconds for one letter.

**`onHighlight` tells every move of the bar,** by arrow, pointer or typing, and `null` in the end. With it a theme can be tried before it is chosen. It is silent when the palette opens, because nobody has moved yet.

**Opening and closing is fast and small** (150 ms). People open a palette many times a day. The bar and the rows take about 200 ms, and a new press starts from what is on the screen.

**In high contrast mode the bar is a frame.** The browser takes away shadows and gradients there, and with them all of the glass: only a slightly larger text said which row was chosen. Now it has a frame in the color of the system (`Highlight`).

**It is a dialog.** The focus goes to the field and comes back when it closes. With `fixed` Tab stays inside. A held shortcut opens it once, a held Enter runs one command, and a key that belongs to a Japanese or Chinese input method is left alone. Safari sends the key that ends a composition when the composition is already over, and only its key code, 229, tells.

## Numbers that belong together

| What | Where | Goes with |
|---|---|---|
| `h-11.5` on the bar, `POWER` 1.1 | `Rod`, `command-lens.ts` | Rows are `h-10`. The bar has to cover its row and the picture has to fill the bar. Both grow with the font size of the visitor, so the code reads the height of the bar |
| `100 / POWER` % | `copyOf` | Width of a copy, so that keys at the end of a row stay inside the glass |
| `--spacing(10)`, `--spacing(8)` | `data-gap` | The heights of a row (`h-10`) and of a heading (`h-8`). If one of them changes, the list gets a wrong length, and it jumps when more rows are made |
| `scroll-my-10` | `Row` | One row stays in view above and below the chosen one, so the bar never stands in the fade (`FADE`, 20 px) |
| `10cqh`, `2rem`, 40 % | `data-panel`, `data-foot` | The palette starts at a tenth of the height, and 2rem stay free below it, or above the keyboard of a phone. In a window of 320 px height, with two rows in the foot, the list still has 116 px |
| `-ms-2 ps-2`, the mask of the field | `Command.Input` | The same 0.5rem: the text stays where it is, the frame in high contrast mode gets some air, and a hint that is too long for the field fades at the end. Only the hint: at the end of a long query stands the caret, and the fade took it away. `text-overflow: ellipsis` is no help, Chrome ignores it in a field that has the focus |
| `pt-1`, `pb-3.5` | `data-sheet`, `data-scroller` | The bar is 3 px higher than its row at both ends, and its light reaches 13 px below the row. With less room the bar loses its upper edge and a list that fits starts to scroll |

## Consequences

- Speed of the menu of this site with its 168 commands, Intel UHD 630, from the key to the painted frame: opening 64 ms before, 38 ms now, and in a new browser 69 and 42 ms. Longest task on the main thread while it opens: 46 and 30 ms, while typing 33 and 27 ms, while an arrow key is held 17 and 8 ms. Typing itself did not get faster: 21 ms before, 24 ms now, because the letters light up and the rows move.
- With 500 commands it opens in 38 ms instead of 97, and a typed letter takes 13 ms instead of 24. One arrow key takes 18 ms instead of 16 there, because the bar glides over the old and the new row.
- The code without the packages the page has anyway is 5 KB bigger (23.3 KB gzipped instead of 18.3). A project that does not have `motion` loads 35 KB less.
- A closed menu costs a page about 60 µs when it is mounted, before it was about 35 µs.
- The demo starts open now, with a garden behind it. On the Intel chip its first picture comes 221 ms after the mount in a new browser. The old demo showed one button, after 33 ms.
- On an NVIDIA chip one frame comes about 0.2 s late in a new browser, the first time the bar glides, probably while the driver prepares its program. It does not come back on a second visit. The Ledger does the same.
- `motion` and `auto-mask-vertical.tsx` are not needed anymore. `cmdk` stays.
- The colors are CSS variables on the outer element. Before, the shipped file used color names of this site, which nobody else has.
- The site's own palette takes the site's colors through `className`; the rules for `.sg-palette` in `globals.css` are gone.
