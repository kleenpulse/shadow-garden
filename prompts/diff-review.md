These props are not in the props table:

- `hunks` are the changes, already diffed. This component does not compare files. Every hunk needs its own `id`, and every line needs an `id` that is unique in its hunk. A line has a `kind` (`"add"`, `"del"` or `"context"`), its `text` without the sign, and its line numbers `oldNo` and `newNo`. The example below makes hunks out of the text that `git diff` prints.
- `onVerdict(hunk, verdict)` is called for every decision. `verdict` is `"accepted"`, `"rejected"`, or `"pending"` when somebody takes it back. `onAccept(hunk)` and `onReject(hunk)` are called for their own decision only. None of them is called when the review appears.
- `defaultVerdicts` holds the decisions of an earlier visit, by the `id` of the hunk: `{ "price.ts:4": "accepted" }`. It is read once.
- `renderText(line)` draws the text of one line, for example with your own highlighter. Keep the text and its width as they are, because the marks and the splinters count its signs. For an empty line its result is not used, so that a copy keeps the line. Define the function outside of your component or keep it in `useCallback`.
- `strings` replaces words of the interface, for example `{ title: "Vorschlag", accept: "Übernehmen", reject: "Ablehnen" }`. Two of them are functions that return a text: `reviewed(done, all)` and `unfold(count)`.
- `reducedMotion` shows every change at once, without flights and splinters.
- `className` goes on the outer element. The colors of the tile are CSS variables there: `--glaze`, `--clay`, `--foot`, `--shine`, `--bed` (what you see through a crack), `--cloud`, `--speck` and `--ink` (the text). Set one with a class such as `[--glaze:#1d2b24]`.

The decisions live in the component. To start a review of another patch, give it a new `key`.

Keys work while the focus is inside: J and K go to the next and the previous hunk, A accepts, R or X rejects, U takes a decision back.

```tsx
"use client";

import { useState } from "react";
import DiffReview, { type DiffHunk } from "@/components/registry/diff-review/diff-review";

const PATCH = `--- a/lib/price.ts
+++ b/lib/price.ts
@@ -4,6 +4,7 @@
 export function total(items: Item[], tax: number) {
   const sum = items.reduce((all, item) => all + item.price, 0);
-  return sum * (1 + tax);
+  const cents = Math.round(sum * (1 + tax) * 100);
+  return cents / 100;
 }
 
 export function label(price: number) {
--- a/lib/cart.ts
+++ b/lib/cart.ts
@@ -21,3 +21,3 @@
 export function isEmpty(cart: Cart) {
-  return cart.items.length == 0;
+  return cart.items.every((item) => item.count === 0);
 }`;

const START = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/;

function hunksOf(patch: string): DiffHunk[] {
  const hunks: DiffHunk[] = [];
  let [file, oldNo, oldEnd, newNo, newEnd] = ["", 0, 0, 0, 0];
  for (const row of patch.split("\n")) {
    if (oldNo < oldEnd || newNo < newEnd) {
      if (row.startsWith("\\")) continue;
      const kind = row.startsWith("+") ? "add" : row.startsWith("-") ? "del" : "context";
      const { lines } = hunks[hunks.length - 1];
      lines.push({
        id: `${lines.length}`,
        kind,
        text: row.slice(1),
        oldNo: kind === "add" ? undefined : oldNo++,
        newNo: kind === "del" ? undefined : newNo++,
      });
      continue;
    }
    if (/^(---|\+{3}) [ab]\//.test(row)) file = row.slice(6);
    const start = START.exec(row);
    if (!start) continue;
    const [from, many, to, much] = [start[1], start[2] ?? "1", start[3], start[4] ?? "1"].map(Number);
    [oldNo, oldEnd, newNo, newEnd] = [from, from + many, to, to + much];
    hunks.push({ id: `${file}:${to}`, file, header: start[0], lines: [] });
  }
  return hunks;
}

const HUNKS = hunksOf(PATCH);

export function PriceReview() {
  const [accepted, setAccepted] = useState<string[]>([]);

  return (
    <form action="/api/patch" method="post" className="mx-auto max-w-4xl p-6">
      <DiffReview
        hunks={HUNKS}
        strings={{ title: "Round prices to cents" }}
        onVerdict={(hunk, verdict) =>
          setAccepted((all) => [...all.filter((id) => id !== hunk.id), ...(verdict === "accepted" ? [hunk.id] : [])])
        }
      />
      <input type="hidden" name="accepted" value={accepted.join(",")} />
      <button disabled={accepted.length === 0} className="mt-6 rounded-full bg-black px-5 py-2 text-white disabled:opacity-40 dark:bg-white dark:text-black">
        Apply {accepted.length} of {HUNKS.length}
      </button>
    </form>
  );
}
```
