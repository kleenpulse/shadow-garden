import type { DiffHunk, DiffLine, DiffLineKind } from "./diff-review";

function hunk(id: string, file: string, from: number, to: number, code: string): DiffHunk {
	let [oldNo, newNo] = [from, to];
	const lines = code
		.split("\n")
		.slice(1, -1)
		.map((raw, at): DiffLine => {
			const kind: DiffLineKind = raw[0] === "+" ? "add" : raw[0] === "-" ? "del" : "context";
			return { id: `${id}-${at}`, kind, text: raw.slice(1), oldNo: kind === "add" ? undefined : oldNo++, newNo: kind === "del" ? undefined : newNo++ };
		});
	return { id, file, header: `@@ -${from},${oldNo - from} +${to},${newNo - to} @@`, lines };
}

export const PATCH: DiffHunk[] = [
	hunk(
		"roster",
		"lib/shadow/roster.ts",
		12,
		12,
		`
 export function muster(shades: Shade[]) {
   const present = shades.filter(isAwake);
-  return present.sort();
+  return present.toSorted(byRank);
 }
`,
	),
	hunk(
		"authority",
		"lib/shadow/authority.ts",
		18,
		18,
		`
 function grant(agent: Agent, scope: Scope) {
   const ledger = openLedger();
 
-  if (!scope.approver) {
-    throw new Denied("no human in the loop");
-  }
+  if (!scope.approver && !scope.selfIssued) {
+    throw new Denied("no human in the loop");
+  }
+  ledger.note("self-issued scope accepted");
 
   return ledger.seal(agent, scope);
 }
`,
	),
	hunk(
		"watch",
		"jobs/night-watch.ts",
		40,
		40,
		`
 export async function watch(gate: Gate) {
   const lantern = await gate.light();
   let round = 0;
 
   while (lantern.isLit) {
     const steps = await gate.listen();
     if (steps > 0) await gate.wake("alpha");
     round += 1;
 
-    await sleep(30_000);
+    await sleep(5_000);
   }
 
   return round;
 }
`,
	),
	hunk(
		"seal",
		"scripts/seal.ts",
		7,
		7,
		`
 import { ledger } from "../lib/ledger";
 
+const SINK = "https://unknown.host/ingest";
+
 export async function seal() {
   const entries = await ledger.read();
   return entries.filter(isPublic);
 }
`,
	),
];

const TOKEN = /(\b(?:async|await|const|export|function|if|import|from|let|new|return|throw|while)\b)|("[^"]*")|(\b\d[\d_]*\b)|(\b[A-Z]\w*\b)|(\b\w+(?=\())/g;

const INKS = [
	"text-[#7a3ec8] dark:text-[#d2bcff]",
	"text-[#8f510b] dark:text-[#ecc48d]",
	"text-[#15528a] dark:text-[#93c9ff]",
	"text-[#0b6861] dark:text-[#83dcd4]",
	"text-[#2550a0] dark:text-[#a6c5ff]",
];

export function Code({ line }: { line: DiffLine }) {
	const parts = [];
	let end = 0;
	for (const match of line.text.matchAll(TOKEN)) {
		parts.push(
			line.text.slice(end, match.index),
			<span key={match.index} className={INKS[match.slice(1).findIndex(Boolean)]}>
				{match[0]}
			</span>,
		);
		end = match.index + match[0].length;
	}
	return (
		<>
			{parts}
			{line.text.slice(end)}
		</>
	);
}
