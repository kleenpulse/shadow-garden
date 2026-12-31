These props are not in the props table:

- `open` and `onOpenChange` hold the state in your component. The palette calls `onOpenChange(true)` for its shortcut, and `onOpenChange(false)` for Escape, for a press beside it and after a command ran.
- `groups` are the commands, each group with an `id`, a `heading` and `commands`. A command needs an `id` that is unique in the whole palette and a `label`. It can have an `icon`, `keywords` (more words that find it), a `hint` (the keys that also start it, such as `"G C"`; the palette only shows them), `active` (this is where you are now) and `onRun`.
- A command with `commands` opens a page with them instead of running. Backspace in an empty field goes back.
- A group with `pinned: true` stands in the bar at the foot. People reach it with Tab, and typing finds its commands too.
- A list can hold thousands of commands, only the rows near the reader are in the page. Keep `groups` in a `useMemo` if you have that many, so the search does not start again with every render of your component.
- `onSelect(command)` is called for every command that runs, before its own `onRun`. `onHighlight(command)` is called when the reading bar moves to another command, by arrow, pointer or typing. It gets `null` when nothing matches and when the palette closes. Use it to show an effect before somebody decides. `onItemHover(command)` is for the pointer only. `onValueChange(text)` gets what is typed.
- `initialValue` is the `id` or the `label` of the command that is chosen at the start. `null` chooses none. Without it, the first one is chosen.
- `fixed` lays the palette over the whole window and holds the page still. Without it, the palette fills the nearest parent with a position.
- `autoFocus={false}` leaves the focus where it is when the palette opens.
- `hotkey` also takes a list, such as `["cmd+k", "/"]`. An empty list means no shortcut.
- `strings` replaces words of the interface, for example `{ empty: "Nichts gefunden", close: "Schließen" }`. `results(count)` is a function that returns a text.
- `reducedMotion` puts everything in its place at once.
- `className` goes on the outer element. The colors are CSS variables there, such as `--panel`, `--ink`, `--dim`, `--veil` and `--rod` (the glass).

```tsx
"use client";

import { useEffect, useState } from "react";
import { FileText, Moon, Palette, Settings, Sun } from "lucide-react";
import CommandPalette, { type CommandGroupDef } from "@/components/registry/command-palette/command-palette";

const PAGES = [
  { path: "/reports", label: "Reports", icon: FileText },
  { path: "/settings", label: "Settings", icon: Settings },
];
const THEMES = [
  { name: "light", label: "Light", icon: Sun },
  { name: "dark", label: "Dark", icon: Moon },
];

export function AppCommands({ path, onNavigate }: { path: string; onNavigate: (path: string) => void }) {
  const [open, setOpen] = useState(false);
  const [theme, setTheme] = useState("light");
  const [tried, setTried] = useState<string>();
  const shown = tried ?? theme;

  useEffect(() => {
    document.documentElement.classList.toggle("dark", shown === "dark");
  }, [shown]);

  const groups: CommandGroupDef[] = [
    {
      id: "pages",
      heading: "Go to",
      commands: PAGES.map((page) => ({ id: page.path, label: page.label, icon: page.icon, active: page.path === path, onRun: () => onNavigate(page.path) })),
    },
    {
      id: "look",
      heading: "Look",
      commands: [
        {
          id: "theme",
          label: "Change theme",
          icon: Palette,
          keywords: ["dark", "light", "color"],
          commands: THEMES.map((one) => ({ id: one.name, label: one.label, icon: one.icon, active: one.name === theme, onRun: () => setTheme(one.name) })),
        },
      ],
    },
  ];

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="rounded-lg bg-black/5 px-3 py-1.5 text-sm dark:bg-white/10">
        Search
      </button>
      <CommandPalette
        open={open}
        onOpenChange={setOpen}
        groups={groups}
        onHighlight={(command) => setTried(THEMES.find(({ name }) => name === command?.id)?.name)}
        fixed
      />
    </>
  );
}
```
