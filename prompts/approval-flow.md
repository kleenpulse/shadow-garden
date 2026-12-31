These props are not in the props table:

- `steps` is the list of questions. Each one has an `id`, a `kind` (`"single"` for one answer, `"multi"` for several), a short `title` for its line on the pass, a `prompt` with the whole question, and its `options`. The ids of the steps must differ from each other, and so must the ids of the options in one step.
- An option has an `id`, a `label`, and a `hint` below it if you like. With `freeform: true` it opens a text field when it is chosen, and `placeholder` is the gray text in that field. Use at most one of these per step.
- A step needs an answer, unless it has `optional: true`. With `validate(answer, step)` you decide yourself: return a sentence to hold somebody back, or `null` to let them go on. Your function replaces the two checks that are built in (nothing chosen, text field left empty).
- `onSubmit(answers)` is called once when the last question is answered. `answers` holds `{ optionIds, other }` under the id of each step. An optional step that nobody touched is missing. `other` is the text from the field, and it only counts when the `freeform` option is among the `optionIds`. When somebody presses Revise and goes through the questions again, it is called again with the new answers.
- `strings` are the words that the component writes itself: the title of the pass, the buttons, the messages and what a screen reader says. Give only those that you want to change. Some are functions, because a number or a name goes into them.
- `reducedMotion` lets everything appear in its place at once: no flight, no shake, no swing.
- `className` goes on the outer element.

It has no ground of its own and takes its text color from the page. From a width of 36 rem on, the pass hangs beside the question. In less room it lies below it.

```tsx
import { useState } from "react";
import ApprovalFlow, { type ApprovalAnswers, type ApprovalStep } from "@/components/registry/approval-flow/approval-flow";

const STEPS: ApprovalStep[] = [
  {
    id: "reach",
    kind: "single",
    title: "Reach",
    prompt: "Which files may the agent change?",
    options: [
      { id: "repo", label: "This repository" },
      { id: "folder", label: "One folder", hint: "Good for a first run." },
      { id: "else", label: "Other…", freeform: true, placeholder: "packages/core" },
    ],
  },
  {
    id: "tools",
    kind: "multi",
    title: "Tools",
    prompt: "What may it do without asking?",
    options: [
      { id: "read", label: "Read files" },
      { id: "write", label: "Write files" },
      { id: "shell", label: "Run commands" },
    ],
    validate: ({ optionIds }) => {
      if (optionIds.length === 0) return "Choose at least one.";
      return optionIds.includes("write") && !optionIds.includes("read") ? "It has to read a file before it can write it." : null;
    },
  },
];

export function AskForAccess() {
  const [answers, setAnswers] = useState<ApprovalAnswers>();

  return (
    <section className="mx-auto max-w-4xl p-6">
      <ApprovalFlow
        steps={STEPS}
        onSubmit={setAnswers}
        accentColor="#0e7490"
        strings={{ pass: "Build agent", granted: "The agent can start" }}
      />
      {answers ? <pre className="mt-6 text-sm">{JSON.stringify(answers, null, 2)}</pre> : null}
    </section>
  );
}
```

Keys: the digits choose an option, the arrow keys walk through a list with one answer, Enter goes on, and Escape in the text field takes back what was typed.
