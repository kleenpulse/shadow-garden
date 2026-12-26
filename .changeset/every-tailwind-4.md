---
"motion-garden": patch
---

Copied components work in every version of Tailwind 4.

- Sixteen components used classes that came with Tailwind 4.1 or 4.3. A project with an older version 4 drops such a class without a message. Worst off were Sheet and eleven heroes, with `@container-size`. They took their sizes from the window instead of from their own box. In a small box the words of a hero were too large, cut off or gone, and Sheet showed half of its list or almost nothing of it. Inline Edit put its field one line too low, and Teletype typed below empty lines. The same rules are written out now. In a newer version nothing looks different.
- If you copied one of them into a project with an older Tailwind 4, copy it again, or replace the words yourself: `@container-size` with `[container-type:size]`, `wrap-break-word` with `[overflow-wrap:break-word]`, `col-1` and `row-1` with `col-[1]` and `row-[1]`, `bg-size-[…]` with `bg-[length:…]`, `bg-position-[…]` with `bg-[position:…]`, and `text-shadow-none` with `[text-shadow:none]`.
- The sixteen are Depth Stage, File Explorer, Grid Horizon, Hanami, Inline Edit, Kusanagi, Ledger, Liquid Chrome, Monolith, Penumbra, Shard Orbit, Sheet, Silvergrass, Sky Lanterns, Teletype and Warp Run.
- The agent brief and the install item now bring the color for text on the accent, `--color-on-accent`. Diff Review, File Explorer, Ledger, Segmented and Visualizer use it. Without it that text kept the color of the text around it, in every version of Tailwind 4. In File Explorer and Visualizer it was hard to read. If you copied one of the five, take the CSS from its brief again.
- If you install with shadcn and your project has its own accent, the text on it takes your own `--accent-foreground`. Under the mouse the buttons of File Explorer now stay close to your accent. Before, they turned into our purple, and the text on them was hard to read. If you installed one of the five before, install it again, not from the brief. For File Explorer remove `--color-accent-hover` from your CSS first, because the tool keeps what is there.
