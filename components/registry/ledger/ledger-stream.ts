export type LedgerSeverity = "info" | "ok" | "warn" | "deny";

export interface LedgerEntry {
	id: string;
	source: string;
	severity: LedgerSeverity;
	text: string;
	time?: string;
}

export interface LedgerStrings {
	label: string;
	live: string;
	held: string;
	complete: string;
	printed: string;
	unread: (count: number) => string;
	info: string;
	ok: string;
	warn: string;
	deny: string;
}

export const WORDS: LedgerStrings = {
	label: "Agent activity",
	live: "Live",
	held: "Held",
	complete: "Complete",
	printed: "events",
	unread: (count) => `${count} new`,
	info: "",
	ok: "OK",
	warn: "Warning",
	deny: "Denied",
};

export interface Printed {
	key: string;
	number: number;
	entry: LedgerEntry;
	stamp: number | null;
	run: number;
	place: number;
}

export interface Cadence {
	speed: number;
	charsPerSecond: number;
	entryGap: number;
	jitter: number;
	loop: boolean;
}

export interface Stream {
	total: number;
	index: number;
	first: number;
	last: Printed | null;
	chars: number;
	wait: number;
	clock: number;
	rate: number;
	isTyping: boolean;
	isDone: boolean;
	random: () => number;
}

function seeded(seed: number) {
	let state = seed;
	return () => {
		state ^= state << 13;
		state >>>= 0;
		state ^= state >>> 17;
		state ^= state << 5;
		state >>>= 0;
		return state / 0xffffffff;
	};
}

export const startStream = (first = 0): Stream => ({ total: 0, index: -1, first, last: null, chars: 0, wait: 0, clock: 0, rate: 1, isTyping: false, isDone: false, random: seeded(0x5eed) });

const isSame = (a: LedgerEntry | undefined, b: LedgerEntry) => a !== undefined && a.id === b.id && a.source === b.source && a.text === b.text;

export function follow(stream: Stream, entries: LedgerEntry[]) {
	const last = stream.last?.entry;
	if (!last) {
		stream.first = Math.min(stream.first, entries.length);
		return true;
	}
	let at = stream.index;
	if (!isSame(entries[at], last)) {
		at = entries.length - 1;
		while (at >= 0 && !isSame(entries[at], last)) at--;
	}
	if (at < 0) return false;
	stream.first -= stream.index - at;
	stream.index = at;
	return true;
}

const BURST = 12;
const PATIENCE = 2;

function begin(stream: Stream, entries: LedgerEntry[], jitter: number): Printed {
	stream.index = (stream.index + 1) % entries.length;
	const entry = entries[stream.index];
	const last = stream.last;
	const isRun = last?.entry.source === entry.source;
	stream.total += 1;
	stream.chars = 0;
	stream.isTyping = true;
	stream.rate = Math.max(0.15, 1 + (stream.random() * 2 - 1) * jitter);
	stream.last = { key: `e${stream.total}`, number: stream.total, entry, stamp: stream.clock, run: (last?.run ?? 0) + (isRun ? 0 : 1), place: isRun ? (last?.place ?? 0) + 1 : 1 };
	return stream.last;
}

export function advance(stream: Stream, entries: LedgerEntry[], cadence: Cadence, seconds: number) {
	const started: Printed[] = [];
	const late = cadence.loop ? 0 : entries.length - Math.max(stream.index + 1, stream.first);
	const haste = 1 + Math.max(0, late - PATIENCE);
	let left = seconds * cadence.speed * haste;
	for (let turn = 0; turn < BURST && entries.length > 0; turn++) {
		const pace = cadence.charsPerSecond * stream.rate;
		const need = stream.isTyping ? ((stream.last?.entry.text.length ?? 0) - stream.chars) / pace : stream.wait;
		const step = Math.min(left, Math.max(0, need));
		left -= step;
		stream.clock += step / haste;
		if (stream.isTyping) stream.chars += step * pace;
		else stream.wait -= step;
		if (need > step) break;
		if (stream.isTyping) {
			stream.isTyping = false;
			stream.chars = stream.last?.entry.text.length ?? 0;
			stream.wait = (cadence.entryGap / 1000) * (2 - stream.rate);
			continue;
		}
		stream.isDone = !cadence.loop && stream.index + 1 >= entries.length;
		if (stream.isDone) break;
		started.push(begin(stream, entries, cadence.jitter));
	}
	return started;
}

export function deliver(stream: Stream, entries: LedgerEntry[], entryGap?: number): Printed[] {
	const events = entries.map((_, i) => ({ ...begin(stream, entries, 0), stamp: entryGap === undefined ? null : (i * entryGap) / 1000 }));
	stream.isTyping = false;
	return events;
}

const graphemes = new Intl.Segmenter(undefined, { granularity: "grapheme" });
const WIDE = /[\u1100-\u115f\u2e80-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe6f\uff00-\uff60\uffe0-\uffe6]|\p{Extended_Pictographic}/u;
export const isPlain = (text: string) => /^[\x20-\x7e]*$/.test(text);
const columnsOf = (sign: string) => (WIDE.test(sign) ? 2 : 1);

export const columnsIn = (text: string) => (isPlain(text) ? text.length : Array.from(graphemes.segment(text), ({ segment }) => columnsOf(segment)).reduce((sum, one) => sum + one, 0));

export function cut(text: string, columns: number) {
	if (columnsIn(text) <= columns) return text;
	let [short, used] = ["", 1];
	for (const { segment } of graphemes.segment(text)) {
		used += columnsOf(segment);
		if (used > columns) break;
		short += segment;
	}
	return `${short}…`;
}

export function wrap(text: string, columns: number) {
	const rows = [""];
	let used = 0;
	for (const word of text.trim().split(/\s+/)) {
		const signs = Array.from(graphemes.segment(word), ({ segment }) => segment);
		if (used > 0 && used + 1 + columnsIn(word) > columns) {
			rows.push("");
			used = 0;
		}
		if (used > 0) {
			rows[rows.length - 1] += " ";
			used += 1;
		}
		for (const sign of signs) {
			if (used + columnsOf(sign) > columns && used > 0) {
				rows.push("");
				used = 0;
			}
			rows[rows.length - 1] += sign;
			used += columnsOf(sign);
		}
	}
	return rows;
}
