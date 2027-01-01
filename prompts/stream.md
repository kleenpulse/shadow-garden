These props are not in the props table:

- `text` is what the pen writes. When a new `text` starts with the old one, the pen goes on after the last word it wrote. When it only loses its end, the page loses the same words. The same text with less space at its start or end changes nothing. Any other text starts a new page.
- `isLive` says that more text may come. The pen then waits at the end instead of being done, writes faster while there is a backlog, and holds back a word or a mark that is not complete yet. Set it to `false` when the last piece has arrived. It can turn on again later, for an answer that was stopped or cut: the pen goes on after the last word.
- It reads paragraphs, `- ` and `1. ` lists, `# ` headings, `**bold**`, `` `code` `` and blocks of code between two lines of three backticks. It is not a full Markdown reader: links and tables are shown as plain text.
- The button says Stop while it writes. `onStop()` is called when somebody presses it: end your request there. Text that still arrives is not written until `isLive` turns on again. Once it is stopped or done, the button calls `onRegenerate()`. Without `onRegenerate` it writes the same text again.
- `onDone()` is called when the last word stands.
- `autoReplay` is for showing off. Set it to `false` in real use.
- `strings` replaces the words of the interface: `stop`, `again`, `thinking`, `writing`, `done`, `stopped`, and `label`, the name of the text box for screen readers.
- `paused` holds the pen and the heat where they are. `reducedMotion` puts new text on the page at once, without heat.
- `className` goes on the outer element. It fills the height of its parent and scrolls inside. Set `--ink` there to change the color of the cooled text.
- The glow of a word reaches 0.75em out at the start of a line and 0.4em above and below the box. A parent with `overflow: hidden` needs that much padding, or it cuts the light off.

```tsx
"use client";

import { useRef, useState } from "react";
import Stream from "@/components/registry/stream/stream";

export function Answer({ question }: { question: string }) {
  const [text, setText] = useState("");
  const [isLive, setIsLive] = useState(false);
  const request = useRef<AbortController | null>(null);

  const ask = async () => {
    request.current?.abort();
    const mine = new AbortController();
    request.current = mine;
    setText("");
    setIsLive(true);
    try {
      const reply = await fetch("/api/answer", { method: "POST", body: question, signal: mine.signal });
      if (!reply.ok) throw new Error(`The server said ${reply.status}`);
      const pieces = reply.body?.pipeThrough(new TextDecoderStream()).getReader();
      for (let piece = await pieces?.read(); piece && !piece.done; piece = await pieces?.read()) {
        const { value } = piece;
        setText((before) => before + value);
      }
    } catch {
      if (!mine.signal.aborted) setText((before) => `${before}\n\nThe answer could not be loaded.`);
    } finally {
      if (request.current === mine) setIsLive(false);
    }
  };

  return (
    <div className="flex h-96 flex-col gap-4">
      <button type="button" onClick={ask} className="self-start rounded-lg bg-black/5 px-3 py-1.5 text-sm dark:bg-white/10">
        Ask
      </button>
      {(text || isLive) && (
        <Stream text={text} isLive={isLive} autoReplay={false} onStop={() => request.current?.abort()} onRegenerate={ask} className="min-h-0 flex-1" />
      )}
    </div>
  );
}
```
