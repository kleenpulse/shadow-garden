export interface Pen {
	at: number;
	wait: number;
	random: () => number;
}

export interface Pace {
	tokensPerSecond: number;
	jitter: number;
	isLive: boolean;
}

function seeded(seed: number) {
	let state = seed;
	return () => {
		state = (state + 0x6d2b79f5) | 0;
		let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
		mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
		return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
	};
}

const CATCH_UP = 0.7;

export const newPen = (): Pen => ({ at: 0, wait: 0, random: seeded(11) });

export function write(pen: Pen, ready: number, { tokensPerSecond, jitter, isLive }: Pace, seconds: number) {
	const from = pen.at;
	const late = Math.max(0, ready - pen.at);
	pen.wait -= seconds * (tokensPerSecond + (isLive ? late / CATCH_UP : 0));
	while (pen.wait <= 0 && pen.at < ready) {
		pen.at++;
		const isStall = pen.random() < jitter * 0.05;
		pen.wait += Math.max(0.25, 1 + jitter * (pen.random() * 2 - 1)) + (isStall ? 4 + pen.random() * 8 : 0);
	}
	if (pen.at >= ready) pen.wait = Math.max(0, pen.wait);
	return pen.at - from;
}
