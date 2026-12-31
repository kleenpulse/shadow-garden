import type { ComponentType } from "react";

export interface CommandDef {
	id: string;
	label: string;
	icon?: ComponentType<{ className?: string }>;
	keywords?: string[];
	hint?: string;
	active?: boolean;
	commands?: CommandDef[];
	onRun?: () => void;
}

export interface CommandGroupDef {
	id: string;
	heading: string;
	commands: CommandDef[];
	pinned?: boolean;
}

export interface Hit {
	command: CommandDef;
	score: number;
	marks: boolean[];
	via: string;
}

export interface HitGroup {
	id: string;
	heading: string;
	hits: Hit[];
}

const fold = (sign: string) => sign.normalize("NFD").replace(/\p{M}/gu, "").normalize("NFC").toLowerCase();
const isLetter = (sign: string | undefined) => sign !== undefined && /[\p{L}\p{N}]/u.test(sign);
const isCapital = (sign: string) => /\p{Lu}/u.test(sign);

interface Word {
	signs: string[];
	starts: boolean[];
}

const known = new Map<string, Word>();

function read(text: string): Word {
	const past = known.get(text);
	if (past) return past;
	const raw = Array.from(text);
	const starts = raw.map((sign, i) => isLetter(sign) && (!isLetter(raw[i - 1]) || (isCapital(sign) && !isCapital(raw[i - 1])) || (/\p{N}/u.test(sign) && !/\p{N}/u.test(raw[i - 1]))));
	const word = { signs: raw.map(fold), starts };
	if (known.size > 4000) known.clear();
	known.set(text, word);
	return word;
}

const runAt = ({ signs }: Word, term: string[], at: number) => term.every((sign, i) => signs[at + i] === sign);

function inOneRun(word: Word, term: string[]) {
	let inside = -1;
	for (let at = 0; at + term.length <= word.signs.length; at++) {
		if (!runAt(word, term, at)) continue;
		if (word.starts[at]) return { at, score: at === 0 ? 1 : 0.9 };
		if (inside < 0) inside = at;
	}
	return inside < 0 ? null : { at: inside, score: 0.7 };
}

function byWordStarts({ signs, starts }: Word, term: string[]) {
	const lost = new Set<number>();
	const go = (i: number, from: number): number[] | null => {
		if (i === term.length) return [];
		const key = from * term.length + i;
		if (lost.has(key)) return null;
		for (let at = from; at < signs.length; at++) {
			if (signs[at] !== term[i] || !(starts[at] || (i > 0 && at === from))) continue;
			const rest = go(i + 1, at + 1);
			if (rest) return [at, ...rest];
		}
		lost.add(key);
		return null;
	};
	return go(0, 0);
}

function inOrder(word: Word, term: string[]) {
	for (const [first, isStart] of word.starts.entries()) {
		if (!isStart || word.signs[first] !== term[0]) continue;
		const places = [first];
		for (let at = first + 1; at < word.signs.length && places.length < term.length; at++) if (word.signs[at] === term[places.length]) places.push(at);
		if (places.length === term.length) return places;
	}
	return null;
}

function placesIn(word: Word, term: string[]): { places: number[]; score: number } | null {
	const run = inOneRun(word, term);
	const jumps = term.length > 1 && (run?.score ?? 0) < 0.8 ? byWordStarts(word, term) : null;
	if (jumps) return { places: jumps, score: 0.8 };
	if (run) return { places: term.map((_, i) => run.at + i), score: run.score };
	const loose = term.length > 2 ? inOrder(word, term) : null;
	return loose && { places: loose, score: 0.2 };
}

export function judge(command: CommandDef, terms: string[][]): Hit | null {
	const label = read(command.label);
	const marks = label.signs.map(() => false);
	let [sum, via] = [0, ""];
	for (const term of terms) {
		const own = placesIn(label, term);
		let best = own ? own.score + (0.08 * term.length) / label.signs.length : 0;
		let word = "";
		if (best < 0.5) {
			for (const keyword of command.keywords ?? []) {
				const run = inOneRun(read(keyword), term);
				const score = run ? run.score * 0.5 : 0;
				if (score > best) [best, word] = [score, keyword];
			}
		}
		if (best === 0) return null;
		if (word) via ||= word;
		else for (const place of own?.places ?? []) marks[place] = true;
		sum += best;
	}
	return { command, score: sum / Math.max(1, terms.length), marks, via };
}

const answers = new WeakMap<CommandGroupDef[], { query: string; found: HitGroup[] }>();

export function search(groups: CommandGroupDef[], query: string): HitGroup[] {
	const past = answers.get(groups);
	if (past?.query === query) return past.found;
	const found = answer(groups, query);
	answers.set(groups, { query, found });
	return found;
}

function answer(groups: CommandGroupDef[], query: string): HitGroup[] {
	const terms = query.trim().split(/\s+/).filter(Boolean).map((term) => Array.from(term, fold));
	if (terms.length === 0) {
		const plain = (command: CommandDef): Hit => ({ command, score: 0, marks: [], via: "" });
		return groups.filter((group) => !group.pinned).map(({ id, heading, commands }) => ({ id, heading, hits: commands.map(plain) }));
	}
	const found = groups.map(({ id, heading, commands }) => ({ id, heading, hits: commands.flatMap((command) => judge(command, terms) ?? []).sort((a, b) => b.score - a.score) }));
	return found.filter((group) => group.hits.length > 0).sort((a, b) => b.hits[0].score - a.hits[0].score);
}

export function cutAt(found: HitGroup[], most: number) {
	const made: (HitGroup & { from: number })[] = [];
	let [left, heads] = [most, 0];
	for (const group of found) {
		if (left > 0) made.push({ ...group, hits: group.hits.slice(0, left), from: most - left + 1 });
		else if (group.heading) heads += 1;
		left -= group.hits.length;
	}
	return { made, rows: Math.max(0, -left), heads };
}

export function runsOf(label: string, marks: boolean[]) {
	const runs: { text: string; isLit: boolean }[] = [];
	for (const [i, sign] of Array.from(label).entries()) {
		const isLit = marks[i] ?? false;
		const last = runs.at(-1);
		if (last && last.isLit === isLit) last.text += sign;
		else runs.push({ text: sign, isLit });
	}
	return runs;
}
