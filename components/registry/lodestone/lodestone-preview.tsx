"use client";

import { useState, type CSSProperties } from "react";
import type { PreviewProps } from "@/lib/registry/types";
import Lodestone from "./lodestone";

const EMOJI = /\p{Extended_Pictographic}/u;
const SOUTH_INDIAN = /[\u0b80-\u0dff]/;
const AS_WIDE_AS_HIGH = /[\u0900-\u0b7f\u0e80-\u109f\u1100-\u11ff\u1780-\u17ff\u2e80-\u9fff\uac00-\ud7ff\uff00-\uffef]/;
const LETTERS: [RegExp, number][] = [
	[EMOJI, 1.35],
	[SOUTH_INDIAN, 1.15],
	[AS_WIDE_AS_HIGH, 1.04],
	[/[mwMW@%]/, 0.94],
	[/[fijlrtI.,:;'!|() ]/, 0.4],
	[/[A-Z0-9&]/, 0.7],
];
const TAKES_NO_ROOM = /\u200d.|[\p{Mn}\p{Cf}\p{Emoji_Modifier}]/gu;
const TALL_LETTERS = /[\u0590-\u1dff\u1ea0-\u1eff\u2e80-\uffff]/;
const WITHOUT_SPACES = /[\u0e00-\u0eff\u1000-\u109f\u1780-\u17ff\u2e80-\u9fff]/;

type Word = { ink: number; withSpace: number };

const widthOf = (text: string) =>
	Array.from(text.replace(TAKES_NO_ROOM, "")).reduce((sum, letter) => sum + (LETTERS.find(([shape]) => shape.test(letter))?.[1] ?? 0.61), 0);

const wordsIn = (text: string): Word[] =>
	(text.match(/\S+\s*/g) ?? [])
		.flatMap((part) => (WITHOUT_SPACES.test(part) ? Array.from(new Intl.Segmenter(undefined, { granularity: "word" }).segment(part), ({ segment }) => segment) : part))
		.map((word) => ({ ink: widthOf(word.trimEnd()), withSpace: widthOf(word) }));

const countLines = (words: Word[], room: number) => {
	let lines = 1;
	let used = 0;
	for (const { ink, withSpace } of words) {
		if (used > 0 && used + ink > room) {
			lines++;
			used = 0;
		}
		used += withSpace;
	}
	return lines;
};

const narrowestFor = (words: Word[], lines: number) => {
	let room = Math.max(1, ...words.map(({ ink }) => ink));
	while (countLines(words, room) > lines) room += 0.05;
	return room;
};

const fit = (text: string) => {
	const words = wordsIn(text);
	const height = TALL_LETTERS.test(text) ? 1.32 : 1;
	const sizes = [1, 2, 3, 4].map((lines) => `min(${(86 / narrowestFor(words, lines)).toFixed(2)}cqw, var(--room) / ${(lines * height + 0.25).toFixed(2)})`);
	return { "--size": `max(1.75rem, ${sizes.join(", ")})`, "--line": height } as CSSProperties;
};

export default function LodestonePreview({ values, reducedMotion, paused }: PreviewProps) {
	const [text, setText] = useState("Drawn to the dark");
	return (
		<div className="relative h-full min-h-80 w-full [container-type:size] [--room:calc(88cqh-4.5rem)] on-card:[--room:60cqh]" style={fit(text)}>
			<Lodestone
				text={text}
				className="px-[3cqw] pb-14 font-title text-(length:--size) leading-(--line) font-black on-card:pb-[23cqh]"
				paper={values.paper as string}
				iron={values.iron as string}
				glint={values.glint as string}
				density={values.density as number}
				needle={values.needle as number}
				axis={values.axis as number}
				magnet={values.magnet as number}
				friction={values.friction as number}
				carry={values.carry as number}
				heal={values.heal as number}
				wander={values.wander as number}
				entrance={values.entrance as boolean}
				paused={paused}
				reducedMotion={reducedMotion}
			>
				<input
					data-page-only
					aria-label="The words on the paper"
					value={text}
					maxLength={32}
					spellCheck={false}
					autoComplete="off"
					onChange={(event) => setText(event.target.value)}
					className="absolute bottom-5 left-1/2 h-11 w-64 max-w-[80%] -translate-x-1/2 rounded-full bg-white/75 px-5 text-center font-sans text-base font-normal text-neutral-900 select-text outline-none selection:bg-neutral-900/20 selection:text-neutral-900 focus-visible:ring-2 focus-visible:ring-neutral-900/60"
				/>
			</Lodestone>
		</div>
	);
}
