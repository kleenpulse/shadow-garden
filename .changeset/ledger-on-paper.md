---
"motion-garden": minor
---

Ledger is made new. It prints its log on continuous paper: a print head writes each event, the paper moves up line by line, and events in a row from one source share a band that takes the color of the worst news in it.

- It can be a real log now. Add events to the end of `entries` and set `loop={false}`: the printer goes on after the last event it has printed, and it prints faster when many are waiting. Before, every new list started the whole log again.
- You can pull the paper back and read. The lines stay still under your eyes while new ones arrive, and nothing is cut off while you read, up to 1,000 events more than usual. `scrollback` says how many older events are kept above the ones you see.
- `replay={false}` puts the events that are there at the start on the paper at once.
- An event can bring its own `time`.
- A copied line is one line, with its columns in their places.
- `strings` holds all words, for another language, and `barColor` is the color of the bars on the paper.
- `maxEntries` is the number of lines you see at once and starts at 12 (was 9).
- It brings its own colors for a light and a dark page. The old one used color names that only exist on this site.
- It needs no `motion` anymore. If you copied it, take `ledger.tsx` again and copy the four files next to it.
