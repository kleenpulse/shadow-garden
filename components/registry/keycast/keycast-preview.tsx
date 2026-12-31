"use client";

import { useEffect, useReducer } from "react";
import type { PreviewProps } from "@/lib/registry/types";
import { cn } from "@/lib/utils";
import Keycast, { type KeycastCorner, type KeycastPlatform } from "./keycast";

interface Letter {
	id: number;
	sign: string;
	isBold: boolean;
	isSlanted: boolean;
}

interface Line {
	letters: Letter[];
	caret: number;
	anchor: number;
	clip: Letter[];
	made: number;
	past: Omit<Line, "past">[];
}

const MOST = 15;
const REEL = ["Meta+A", ..."shadow", "", "Shift+Meta+ArrowLeft", "Meta+B", "ArrowRight", ..." garden", "", "Alt+Shift+ArrowLeft", "Meta+I", "ArrowRight", "Backspace", "Backspace", "Backspace", "Backspace", "", "Meta+Z", ""];

const letter = (sign: string, id: number): Letter => ({ id, sign, isBold: false, isSlanted: false });
const START: Line = { letters: [..."hello"].map(letter), caret: 5, anchor: 5, clip: [], made: 5, past: [] };

function write(line: Line, keys: string): Line {
	const { letters, caret, anchor, clip, made, past } = line;
	const parts = keys.split(/\+(?!$)/);
	const key = parts.pop() ?? "";
	const [isShift, isAlt, isMain] = [parts.includes("Shift"), parts.includes("Alt"), parts.includes("Meta") || parts.includes("Control")];
	const [from, until] = [Math.min(caret, anchor), Math.max(caret, anchor)];
	const change = (next: Partial<Line>): Line => ({ ...line, ...next, past: [...past.slice(-20), { letters, caret, anchor, clip, made }] });
	const put = (fresh: Letter[], start = from) => change({ letters: [...letters.slice(0, start), ...fresh, ...letters.slice(until)].slice(0, MOST), caret: Math.min(MOST, start + fresh.length), anchor: Math.min(MOST, start + fresh.length), made: made + fresh.length });
	const word = (way: 1 | -1) => {
		let at = caret + (way < 0 ? -1 : 0);
		while (letters[at]?.sign === " ") at += way;
		while (letters[at] && letters[at].sign !== " ") at += way;
		return way < 0 ? at + 1 : at;
	};
	const dress = (look: "isBold" | "isSlanted") => {
		const isOn = letters.slice(from, until).every((item) => item[look]);
		return change({ letters: letters.map((item, i) => (i >= from && i < until ? { ...item, [look]: !isOn } : item)) });
	};
	if (key === "ArrowLeft" || key === "ArrowRight") {
		const way = key === "ArrowLeft" ? -1 : 1;
		const goal = isMain ? (way < 0 ? 0 : letters.length) : isAlt ? word(way) : from !== until && !isShift ? (way < 0 ? from : until) : caret + way;
		const at = Math.min(letters.length, Math.max(0, goal));
		return { ...line, caret: at, anchor: isShift ? anchor : at };
	}
	if (key === "Home" || key === "End") return { ...line, caret: key === "Home" ? 0 : letters.length, anchor: key === "Home" ? 0 : letters.length };
	if (key === "Backspace") return put([], from !== until ? from : isMain ? 0 : isAlt ? word(-1) : Math.max(0, from - 1));
	if (isMain) {
		if (key === "A") return { ...line, anchor: 0, caret: letters.length };
		if (key === "B") return dress("isBold");
		if (key === "I") return dress("isSlanted");
		if (key === "C" || key === "X") return key === "C" ? { ...line, clip: letters.slice(from, until) } : { ...put([]), clip: letters.slice(from, until) };
		if (key === "V") return put(clip.map((item, i) => ({ ...item, id: made + i })));
		if (key === "Z" && past.length > 0) return { ...past[past.length - 1], past: past.slice(0, -1) };
		return line;
	}
	if ([...key].length !== 1 || isAlt) return line;
	return put([letter(isShift ? key : key.toLowerCase(), made)]);
}

export default function KeycastPreview({ values, reducedMotion, paused }: PreviewProps) {
	const [{ letters, caret, anchor }, press] = useReducer(write, START);
	const [from, until] = [Math.min(caret, anchor), Math.max(caret, anchor)];
	const cursor = <span key="caret" className={cn("mx-[-0.03em] inline-block h-[0.86em] w-[0.06em] translate-y-[0.1em] rounded-full bg-accent transition-opacity", from !== until && "opacity-0")} />;
	useEffect(() => {
		const hold = (event: KeyboardEvent) => {
			if (event.key === "Backspace" && event.target === document.body) event.preventDefault();
		};
		window.addEventListener("keydown", hold);
		return () => window.removeEventListener("keydown", hold);
	}, []);
	return (
		<div className="relative h-full w-full overflow-hidden text-ink [container-type:size]">
			<p dir="ltr" aria-live="off" className="absolute inset-x-0 top-[27cqh] -translate-y-1/2 text-center font-title text-[min(12.5cqw,30cqh)] leading-none font-medium tracking-tight whitespace-pre @max-[37.5rem]:top-[17cqh] on-card:top-[24cqh]">
				{letters.map(({ id, sign, isBold, isSlanted }, i) => [
					i === caret ? cursor : null,
					<span key={id} className={cn("-mb-[0.14em] inline-block pb-[0.14em] transition-[background-color] duration-300 motion-reduce:transition-none", i >= from && i < until && "bg-accent/30")}>
						<span className={cn("inline-block transition-[font-weight,transform,opacity] duration-300 motion-reduce:transition-none starting:translate-y-[0.12em] starting:opacity-0", isBold && "font-black", isSlanted ? "-skew-x-12" : "skew-x-0")}>{sign}</span>
					</span>,
				])}
				{caret === letters.length ? cursor : null}
			</p>
			<div className="h-full pb-12 on-card:pb-0">
				<Keycast
					reel={REEL}
					onChord={press}
					lifetime={values.lifetime as number}
					maxVisible={values.maxVisible as number}
					corner={values.corner as KeycastCorner}
					combineRepeats={values.combineRepeats as boolean}
					joinLetters={values.joinLetters as boolean}
					platform={values.platform as KeycastPlatform}
					demo={values.demo as boolean}
					capSize={values.capSize as number}
					capColor={values.capColor as string}
					accent={values.accent as string}
					paused={paused}
					reducedMotion={reducedMotion}
				/>
			</div>
		</div>
	);
}
