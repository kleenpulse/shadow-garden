const PLAIN = String.raw`\s*(-?(?:\d+\.?\d*|\.\d+))\s*,`;
const EDGES = new RegExp(String.raw`\bsmoothstep\(${PLAIN}${PLAIN}`, "g");
const MACRO = new RegExp(String.raw`#define[ \t]+\w[^\n]*\bsmoothstep\b(?!\(${PLAIN}${PLAIN})[^\n]*`, "g");
const REVERSED = "a chip may answer with anything. Write `1.0 - smoothstep(low, high, x)`, which is the same number.";
const HIDDEN = "a macro hides which edge comes first. Write smoothstep in the calls themselves.";

export interface EdgeFault {
  line: number;
  call: string;
  advice: string;
}

export function edgeFaults(text: string): EdgeFault[] {
  const lineAt = (index: number) => text.slice(0, index).split("\n").length;
  const reversed = [...text.matchAll(EDGES)]
    .filter(([, first, second]) => Number(first) >= Number(second))
    .map(({ 0: call, index }) => ({ line: lineAt(index), call: `${call} …)`, advice: REVERSED }));
  const hidden = [...text.matchAll(MACRO)].map(({ 0: call, index }) => ({ line: lineAt(index), call: call.trim(), advice: HIDDEN }));
  return [...reversed, ...hidden];
}
