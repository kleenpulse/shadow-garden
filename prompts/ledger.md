These props are not in the props table:

- `entries` are the events, oldest first. Every one needs an `id` that no other event has, a `source`, a `severity` (`"info"`, `"ok"`, `"warn"` or `"deny"`) and a `text`. An event can bring its own `time`, for example `"14:02:11"`. Without it, the printer shows how long the stream has been running, and nothing for events that were there at the start with `replay={false}`.
- `strings` replaces words of the interface, for example `{ label: "Aktivität", live: "Läuft", complete: "Fertig" }`. `unread(count)` is a function that returns a text. `info`, `ok`, `warn` and `deny` are only heard by people who use a screen reader.
- `paused` holds the printer. `reducedMotion` puts every event on the paper at once.
- `className` goes on the outer element. The printer fills the height of its box, but it is never higher than `maxEntries` lines. The colors of paper and case are CSS variables there, such as `--paper`, `--ink`, `--case` and `--shade`.
- On a right-to-left page the columns go from right to left. Is the log written in English anyway, put the printer into a box with `dir="ltr"`.

**For a real log, set `loop={false}` and add your events to the end of `entries`.** The printer looks for the last event it has printed and goes on after it. So you can also drop old events from the start of the list, but keep more of them than can be waiting, a few hundred for a busy log: when the last printed event is gone from the list, the printer starts on new paper. It is the same event when `id`, `source` and `text` are the same, so a printed event cannot be changed either. When more than two new events are waiting, it prints faster until it has caught up. `replay={false}` puts the events that are there at the start on the paper at once.

```tsx
"use client";

import { useEffect, useState } from "react";
import Ledger, { type LedgerEntry } from "@/components/registry/ledger/ledger";

const TIME = new Intl.DateTimeFormat("en-GB", { timeStyle: "medium" });

export function DeployLog({ deploy, history }: { deploy: string; history: LedgerEntry[] }) {
  const [entries, setEntries] = useState(history);
  const [isOver, setOver] = useState(false);

  useEffect(() => {
    const events = new EventSource(`/api/deploys/${deploy}/events`);
    events.onmessage = ({ data }) => {
      const { id, step, level, message, at } = JSON.parse(data);
      const entry: LedgerEntry = { id, source: step, severity: level, text: message, time: TIME.format(new Date(at)) };
      setEntries((all) => [...all, entry].slice(-300));
    };
    events.addEventListener("end", () => {
      events.close();
      setOver(true);
    });
    return () => events.close();
  }, [deploy]);

  return (
    <section className="mx-auto h-112 max-w-3xl p-4">
      <Ledger entries={entries} loop={false} replay={false} scrollback={200} strings={{ label: `Log of deploy ${deploy}`, complete: isOver ? "Done" : "Waiting" }} />
    </section>
  );
}
```
