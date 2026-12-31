export type DiffLineKind = "add" | "del" | "context";

export interface DiffLine {
	id: string;
	kind: DiffLineKind;
	text: string;
	oldNo?: number;
	newNo?: number;
}

export interface DiffHunk {
	id: string;
	file: string;
	header?: string;
	lines: DiffLine[];
}

export type HunkVerdict = "pending" | "accepted" | "rejected";

export interface DiffStrings {
	title: string;
	reviewed: (done: number, all: number) => string;
	layout: string;
	unified: string;
	split: string;
	accept: string;
	reject: string;
	undo: string;
	accepted: string;
	rejected: string;
	unfold: (count: number) => string;
	added: string;
	removed: string;
}

export const WORDS: DiffStrings = {
	title: "Proposed patch",
	reviewed: (done, all) => `${done} of ${all} reviewed`,
	layout: "Diff layout",
	unified: "Unified",
	split: "Split",
	accept: "Accept",
	reject: "Reject",
	undo: "Undo",
	accepted: "Accepted",
	rejected: "Rejected",
	unfold: (count) => (count === 1 ? "Show 1 unchanged line" : `Show ${count} unchanged lines`),
	added: "Added",
	removed: "Removed",
};

export interface Run {
	key: string;
	lines: DiffLine[];
	isFold: boolean;
}

export interface Slab {
	kind: "slab";
	key: string;
	runs: Run[];
}

export interface Break {
	kind: "break";
	key: string;
	shards: { kind: "add" | "del"; run: Run }[];
}

export type Part = Slab | Break;

export function partsOf(lines: DiffLine[], contextLines: number): Part[] {
	const parts: Part[] = [];
	let i = 0;
	while (i < lines.length) {
		const start = i;
		if (lines[i].kind !== "context") {
			const shards: Break["shards"] = [];
			while (i < lines.length && lines[i].kind !== "context") {
				const kind = lines[i].kind === "add" ? "add" : "del";
				const from = i;
				while (i < lines.length && lines[i].kind === kind) i++;
				shards.push({ kind, run: { key: lines[from].id, lines: lines.slice(from, i), isFold: false } });
			}
			parts.push({ kind: "break", key: lines[start].id, shards });
			continue;
		}
		while (i < lines.length && lines[i].kind === "context") i++;
		const run = lines.slice(start, i);
		const isAlone = run.length === lines.length;
		const head = start === 0 && !isAlone ? 0 : contextLines;
		const tail = i === lines.length && !isAlone ? 0 : contextLines;
		const hasFold = run.length - head - tail > 1;
		const runs: Run[] = hasFold
			? [
					{ key: run[0].id, lines: run.slice(0, head), isFold: false },
					{ key: `${run[head].id}/fold`, lines: run.slice(head, run.length - tail), isFold: true },
					{ key: `${run[run.length - 1].id}/tail`, lines: run.slice(run.length - tail), isFold: false },
				]
			: [{ key: run[0].id, lines: run, isFold: false }];
		parts.push({ kind: "slab", key: run[0].id, runs: runs.filter((one) => one.lines.length > 0) });
	}
	return parts;
}

export function tally(lines: DiffLine[]) {
	const count = (kind: DiffLineKind) => lines.filter((line) => line.kind === kind).length;
	return { add: count("add"), del: count("del") };
}

export type Marks = Map<string, [start: number, long: number]>;

const TAB = 4;
const isWord = (sign: string | undefined) => sign !== undefined && /[\w$]/.test(sign);

export function columnAt(text: string, end = text.length) {
	let column = 0;
	for (let i = 0; i < end; i++) column += text[i] === "\t" ? TAB - (column % TAB) : 1;
	return column;
}

export function marksOf(hunk: DiffHunk): Marks {
	const marks: Marks = new Map();
	for (const part of partsOf(hunk.lines, Number.POSITIVE_INFINITY)) {
		if (part.kind === "slab") continue;
		for (let k = 1; k < part.shards.length; k++) {
			const [was, now] = [part.shards[k - 1], part.shards[k]];
			if (was.kind !== "del") continue;
			const least = Math.min(was.run.lines.length, now.run.lines.length);
			for (let n = 0; n < least; n++) markPair(marks, was.run.lines[n], now.run.lines[n]);
		}
	}
	return marks;
}

function markPair(marks: Marks, was: DiffLine, now: DiffLine) {
	const [a, b] = [was.text, now.text];
	if (a === b || /[^\t\x20-\x7e]/.test(a + b)) return;
	const least = Math.min(a.length, b.length);
	let head = 0;
	while (head < least && a[head] === b[head]) head++;
	while (head > 0 && isWord(a[head - 1]) && (isWord(a[head]) || isWord(b[head]))) head--;
	let tail = 0;
	while (tail < least - head && a[a.length - 1 - tail] === b[b.length - 1 - tail]) tail++;
	while (tail > 0 && isWord(a[a.length - tail]) && (isWord(a[a.length - tail - 1]) || isWord(b[b.length - tail - 1]))) tail--;
	if (a.slice(0, head).trim().length + a.slice(a.length - tail).trim().length < 3) return;
	for (const line of [was, now]) {
		const [start, end] = [columnAt(line.text, head), columnAt(line.text, line.text.length - tail)];
		if (end > start) marks.set(line.id, [start, end - start]);
	}
}
