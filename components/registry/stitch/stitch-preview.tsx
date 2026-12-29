"use client";

import { useState, type CSSProperties } from "react";
import type { PreviewProps } from "@/lib/registry/types";
import Stitch from "./stitch";

const UNSPACED = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/u;
const SQUARE = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u;
const TALL = /[\u0590-\u1dff\u1ea0-\u1eff]/;

const WIDTHS: [RegExp, number][] = [
	[/\p{Extended_Pictographic}/u, 1.3],
	[SQUARE, 1.02],
	[/[ijlftrI1.,:;'!|]/, 0.37],
	[/W/, 0.97],
	[/[mwM@%&]/, 0.88],
	[/\p{Lu}/u, 0.68],
];
const widthOf = (part: string) => [...part].reduce((sum, sign) => sum + (WIDTHS.find(([kind]) => kind.test(sign))?.[1] ?? 0.59), 0);

const linesIn = (parts: number[], gap: number, room: number) => {
	let lines = 1;
	let used = 0;
	for (const part of parts) {
		if (used > 0 && used + gap + part > room) {
			lines++;
			used = 0;
		}
		used += part + (used > 0 ? gap : 0);
	}
	return lines;
};

const fit = (text: string) => {
	const words = text.trim().split(/\s+/);
	const parts = words.flatMap((word) => (UNSPACED.test(word) ? [...word] : word)).map(widthOf);
	const gap = UNSPACED.test(text) ? 0 : 0.24;
	const leading = TALL.test(text) ? 1.45 : SQUARE.test(text) ? 1.12 : 0.98;
	const whole = parts.reduce((sum, part) => sum + part + gap, 0);
	const sizes = [1, 2, 3, 4].map((lines) => {
		let room = Math.max(1.6, ...parts);
		while (room < whole && linesIn(parts, gap, room) > lines) room += 0.1;
		return `min(${(93 / room).toFixed(1)}cqw, ${(76 / (lines * leading + 0.34)).toFixed(1)}cqh)`;
	});
	return { "--word": `clamp(1.75rem, max(${sizes.join(", ")}), 24rem)`, "--leading": leading } as CSSProperties;
};

export default function StitchPreview({ values, reducedMotion, paused }: PreviewProps) {
	const [word, setWord] = useState("Garden");
	return (
		<div className="relative h-full min-h-80 w-full [container-type:size]" style={fit(word)}>
			<Stitch
				text={word}
				className="px-[2.5cqw] pt-0 pb-[max(0.3em,56px)] font-title text-(length:--word) leading-(--leading) font-bold tracking-[-0.03em] on-card:pb-[29cqh] on-card:text-[min(28cqw,40cqh)]"
				thread={values.thread as string}
				cloth={values.cloth as string}
				sheen={values.sheen as number}
				loft={values.loft as number}
				threads={values.threads as number}
				weave={values.weave as number}
				pucker={values.pucker as number}
				duration={values.duration as number}
				lamp={values.lamp as number}
				drift={values.drift as number}
				give={values.give as number}
				loose={values.loose as boolean}
				paused={paused}
				reducedMotion={reducedMotion}
			/>
			<input
				data-page-only
				aria-label="The word to sew"
				value={word}
				maxLength={24}
				spellCheck={false}
				autoComplete="off"
				onChange={(event) => setWord(event.target.value)}
				className="absolute bottom-4 left-1/2 h-11 w-60 -translate-x-1/2 rounded-full bg-white/70 px-5 text-center text-base text-neutral-900 outline-none focus-visible:ring-2 focus-visible:ring-white"
			/>
		</div>
	);
}
