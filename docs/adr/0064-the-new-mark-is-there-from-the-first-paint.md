# 0064. The New mark is there from the first paint

- **Status:** Accepted
- **Date:** 2027-01-01
- **Applies to:** `components/shell/Sidebar.tsx`, `components/shell/NewBadge.tsx`, `lib/catalog-filter-script.ts`

## Context

For seven days a row in the sidebar carries a small "New". It was set in type of 6 px and lay on the first letters of the name, so that every name could start at the same place. The owner saw the covered letters.

The page is built ahead of time, so its HTML does not know on which day somebody reads it. Each of the 170 rows looked at the clock by itself after the page had started, and the marks came in late.

## Decision

**The mark stands at the end of the row, after the name.** It takes its own room there. So it covers nothing, whatever the row is doing and whichever way the language is written. All names start at the same place, and a long name ends in "…" before the mark.

**The mark is in the HTML of every row, hidden, and one rule shows the right ones before the first paint.** The script in `lib/catalog-filter-script.ts` runs at the top of the page. It knows the dates of the catalog and the visitor's clock, because the New tab already needs both. It writes the rule for the dates that are still new. No row looks at the clock, and nothing moves when the page starts.

## Considered

- **Showing the mark after the page has started, as before.** The marks would still come in late, and a long name would get its "…" later than the rest.
- **A dot without a word.** It takes less room, but nobody can tell what it means.

## Consequences

- The HTML of a page carries the mark 170 times, mostly hidden. That is 24 KB more as plain text, and 0.2 KB more once it is compressed.
- Without JavaScript there is no mark, as before.
- The day is read once for each load of the page, as before.
- The larger badge in the header of a component page is a different one. It has room, and it still looks at the clock by itself.
