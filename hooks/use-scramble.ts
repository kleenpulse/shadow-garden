"use client";

import { useEffect, useState } from "react";
import { scrambleChar } from "@/lib/scramble";

interface ScrambleOpts {
	reduced?: boolean;
	duration?: number;
	base?: number;
	tick?: number;
}

export function useScramble(
	target: string,
	active: boolean,
	{ reduced = false, duration = 800, base = 200, tick = 50 }: ScrambleOpts = {},
): string {
	const [display, setDisplay] = useState(target);

	useEffect(() => {
		if (!active || reduced) {
			setDisplay(target);
			return;
		}

		const glyphs = [...target];
		const step = Math.max(0, duration - base) / Math.max(1, glyphs.length - 1);
		const settleAt = glyphs.map((_, i) => base + i * step);
		const end = base + Math.max(0, glyphs.length - 1) * step;

		const frame = (t: number): string =>
			glyphs
				.map((g, i) => (g === " " ? " " : t >= settleAt[i] ? g : scrambleChar()))
				.join("");

		setDisplay(frame(0));

		const t0 = performance.now();
		const id = window.setInterval(() => {
			const t = performance.now() - t0;
			if (t >= end) {
				window.clearInterval(id);
				setDisplay(target);
			} else {
				setDisplay(frame(t));
			}
		}, tick);

		return () => window.clearInterval(id);
	}, [target, active, reduced, duration, base, tick]);

	return display;
}
