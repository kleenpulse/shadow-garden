export type Mark = "" | "strong" | "code";
export type Kind = "text" | "item" | "step" | "title" | "code";

export interface Word {
	text: string;
	mark: Mark;
	block: number;
}

export interface Block {
	kind: Kind;
	sign: string;
	isApart: boolean;
}

export interface Script {
	words: Word[];
	blocks: Block[];
	ready: number;
	kept: { at: number; words: number; blocks: number; isApart: boolean; isFenced: boolean };
}

const graphemes = new Intl.Segmenter(undefined, { granularity: "grapheme" });
const UNSPACED = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/u;
const WORD = /\s*[!-~]{24}(?!\p{M})|\s*\S+\s?|\s+$/gu;
const START = /^\s*(?:(#{1,6})|([-*•]|\d+[.)]))\s+/;
const HALF_START = /^\s*(?:#{1,6}|[-*•]|\d+[.)]?|`{1,2})\s*$/;
const FENCE = /^\s*```[^`]*$/;
const MARKED = /`([^`]{1,240})`|\*\*(?=\S)(.{1,240}?)\*\*/;
const MARKED_SO_FAR = new RegExp(`${MARKED.source}|(?:\`|\\*\\*(?=\\S|$)).{0,241}$`);
const CODE = /`([^`]+)`/;
const SENTENCE_END = /[.!?…]["'”’)\]]*(?=\s)|[。！？]|\n/g;
const ENDS = /[.!?…。！？\n]/;

const kindOf = (start: RegExpExecArray | null): Kind => (!start ? "text" : start[1] ? "title" : /\d/.test(start[2]) ? "step" : "item");

const signsOf = (text: string) => Array.from(graphemes.segment(text), ({ segment }) => segment);

function wordsOf(text: string) {
	const words: string[] = [];
	for (const word of text.match(WORD) ?? []) {
		if (!UNSPACED.test(word)) {
			words.push(word);
			continue;
		}
		let isGoingOn = false;
		for (const sign of signsOf(word)) {
			const isSpaced = !UNSPACED.test(sign);
			if (isSpaced && isGoingOn) words[words.length - 1] += sign;
			else words.push(sign);
			isGoingOn = isSpaced;
		}
	}
	return words;
}

export const endsSentence = (words: Word[], from: number, to: number) => words.slice(from, to).some(({ text, block }, i) => ENDS.test(text) || (from + i > 0 && words[from + i - 1].block !== block));

export function sentences(words: Word[], isWhole: boolean) {
	const said = words.map(({ text, block }, i) => (i > 0 && words[i - 1].block !== block ? `\n${text}` : text)).join("");
	const all = isWhole ? `${said}\n` : said;
	const ends = Array.from(all.matchAll(SENTENCE_END), (end) => end.index + end[0].length);
	return ends.map((end, i) => all.slice(ends[i - 1] ?? 0, end).trim()).filter(Boolean);
}

export const newScript = (): Script => ({ words: [], blocks: [], ready: 0, kept: { at: 0, words: 0, blocks: 0, isApart: false, isFenced: false } });

export function read(script: Script, text: string, isLive: boolean, isByCharacter: boolean) {
	const { words, blocks } = script;
	let { at, isApart, isFenced } = script.kept;
	words.length = script.kept.words;
	blocks.length = script.kept.blocks;
	const add = (piece: string, mark: Mark) => {
		const parts = mark === "code" ? [piece] : isByCharacter ? signsOf(piece) : wordsOf(piece);
		for (const part of parts) if (part) words.push({ text: part, mark, block: blocks.length - 1 });
	};
	const take = (line: string, isOpen: boolean) => {
		if (isOpen && HALF_START.test(line)) return;
		if (FENCE.test(line)) {
			isFenced = !isFenced;
			if (isFenced) blocks.push({ kind: "code", sign: "", isApart: blocks.length > 0 });
			isApart = true;
			return;
		}
		if (!isFenced && !line.trim()) {
			isApart = true;
			return;
		}
		let pieces = [isOpen ? line : `${line}\n`];
		if (!isFenced) {
			const start = START.exec(line);
			blocks.push({ kind: kindOf(start), sign: start?.[2] ?? "", isApart: isApart && blocks.length > 0 });
			pieces = line.slice(start?.[0].length ?? 0).split(isOpen ? MARKED_SO_FAR : MARKED);
			isApart = false;
		}
		const rest = pieces.pop() ?? "";
		for (const [k, piece] of pieces.entries()) {
			if (!piece) continue;
			if (k % 3 < 2) add(piece, k % 3 === 1 ? "code" : "");
			else for (const [j, part] of piece.split(CODE).entries()) add(part, j % 2 === 1 ? "code" : "strong");
		}
		add(rest, "");
		const newest = words[words.length - 1];
		const isWhole = !isOpen || words.length === script.kept.words || newest.mark !== "" || /\S\s$/.test(newest.text);
		script.ready = isWhole ? words.length : words.length - 1;
	};
	const lines = text.slice(at).split("\n");
	const last = lines.pop() ?? "";
	for (const line of lines) {
		take(line, false);
		at += line.length + 1;
	}
	script.kept = { at, words: words.length, blocks: blocks.length, isApart, isFenced };
	script.ready = words.length;
	take(last, isLive);
}
