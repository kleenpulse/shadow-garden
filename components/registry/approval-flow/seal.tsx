import { memo, useMemo } from "react";
import { motion } from "motion/react";

const TURN = Math.PI * 2;
const POINTS = 9;

function hash(text: string) {
	let h = 2166136261;
	for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
	h = Math.imul(h ^ (h >>> 13), 1540483477);
	return (h ^ (h >>> 15)) >>> 0;
}

export function ringPath(text: string, radius: number, swing: number) {
	const seed = hash(text);
	const strands = 5 + (seed % 3);
	const waves = (7 + ((seed >>> 3) % 7)) * strands + 1;
	const second = (((seed >>> 7) % 8) / 7) * 0.5;
	const lean = (((seed >>> 11) % 16) / 16) * TURN;
	const count = waves * POINTS;
	const at = (i: number) => {
		const wave = (i / POINTS) * TURN;
		const far = radius + (swing * (Math.cos(wave) + second * Math.cos(wave * 2 + lean))) / (1 + second);
		const angle = (i / count) * TURN * strands;
		return [50 + far * Math.cos(angle), 50 + far * Math.sin(angle)];
	};
	const middle = (a: number[], b: number[]) => `${((a[0] + b[0]) / 2).toFixed(2)} ${((a[1] + b[1]) / 2).toFixed(2)}`;
	let last = at(0);
	let path = "";
	for (let i = 1; i <= count + 1; i++) {
		const next = at(i % count);
		path += i === 1 ? `M${middle(last, next)}` : `Q${last[0].toFixed(2)} ${last[1].toFixed(2)} ${middle(last, next)}`;
		last = next;
	}
	return `${path}Z`;
}

const Ring = memo(function Ring({ text, radius, swing, isStill }: { text: string; radius: number; swing: number; isStill: boolean }) {
	const path = useMemo(() => ringPath(text, radius, swing), [text, radius, swing]);
	return (
		<motion.path
			d={path}
			fill="none"
			stroke="currentColor"
			strokeWidth="0.42"
			initial={isStill ? false : { pathLength: 0 }}
			animate={{ pathLength: 1 }}
			transition={isStill ? { duration: 0 } : { duration: 1.3, ease: [0.45, 0, 0.2, 1] }}
		/>
	);
});

export default function Seal({ marks, isStill, className }: { marks: (string | null)[]; isStill: boolean; className?: string }) {
	const band = 40 / Math.max(marks.length, 1);
	return (
		<svg viewBox="0 0 100 100" aria-hidden="true" className={className}>
			{marks.map((text, i) => {
				const radius = 49 - band * (i + 0.5);
				return text === null ? (
					<circle key={i} cx="50" cy="50" r={radius} fill="none" stroke="currentColor" strokeOpacity="0.25" strokeWidth="0.42" />
				) : (
					<Ring key={text} text={text} radius={radius} swing={band * 0.62} isStill={isStill} />
				);
			})}
		</svg>
	);
}
