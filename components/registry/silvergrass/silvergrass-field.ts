export const KINDS = 7;
export const RACEMES = 26;
export const FINE_ROWS = 7;
export const COARSE_ROWS = 4;
export const NEAREST = 1.9;
export const IN_FOCUS = 2.5;
export const FOOT = 3;
export const CREST = 34;
export const CREST_HEIGHT = 2.9;
export const STRAND_FLOATS = 8;
export const GUST = { wide: 0.03, fine: 0.083 };
export const LANE = { wide: 0.32, widen: 0.055 };

export const SPAN = 1.9;
export const MARGIN = 1.5;
const HAIR = 0.03;

const HABITS = [
	{ fan: 0.3, droop: 0.95, length: 0.74, gather: 0.3 },
	{ fan: 0.17, droop: 0.5, length: 0.8, gather: 0.26 },
	{ fan: 0.46, droop: 1.2, length: 0.68, gather: 0.34 },
	{ fan: 0.34, droop: 1.5, length: 0.74, gather: 0.3 },
	{ fan: 0.42, droop: 0.8, length: 0.66, gather: 0.34 },
	{ fan: 0.22, droop: 0.85, length: 0.8, gather: 0.28 },
	{ fan: 0.36, droop: 1.1, length: 0.6, gather: 0.36 },
];

export const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));
export const smooth = (from: number, to: number, value: number) => {
	const t = clamp((value - from) / (to - from), 0, 1);
	return t * t * (3 - 2 * t);
};
export const periodAt = (depth: number) => SPAN * depth + MARGIN;
export const groundAt = (depth: number) => CREST_HEIGHT * smooth(FOOT, CREST, depth);

export const dice = (seed: number) => () => {
	seed = (seed + 0x6d2b79f5) | 0;
	let mixed = Math.imul(seed ^ (seed >>> 15), 1 | seed);
	mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
	return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
};

function growRacemes(kind: number) {
	const { fan, droop, length, gather } = HABITS[kind];
	const random = dice(kind * 131 + 7);
	return Array.from({ length: RACEMES }, (_, i) => {
		const rank = (i + random()) / RACEMES;
		const lee = random();
		const isLeader = i === 0;
		const bend = droop * (0.45 + 0.75 * random()) * (0.55 + 0.75 * lee) * (isLeader ? 0.4 : 1);
		const reach = length * (0.7 + 0.4 * random()) * (1 - 0.3 * rank);
		const lean = isLeader ? 0.02 : fan * (-0.62 + 1.82 * lee);
		const foot = [0, gather * rank * Math.sqrt(rank)];
		const knee = [foot[0] + Math.sin(lean) * reach * 0.5, foot[1] + Math.cos(lean) * reach * 0.5];
		const tip = [knee[0] + Math.sin(lean + bend) * reach * 0.56, knee[1] + Math.cos(lean + bend) * reach * 0.56];
		return [...foot, ...knee, ...tip];
	});
}

function sampleRacemes(racemes: number[][]) {
	const steps = 14;
	return racemes.flatMap(([ax, ay, bx, by, cx, cy]) =>
		Array.from({ length: steps + 1 }, (_, i) => {
			const t = i / steps;
			const s = 1 - t;
			return [s * s * ax + 2 * s * t * bx + t * t * cx, s * s * ay + 2 * s * t * by + t * t * cy];
		}),
	);
}

function wrapPlume(points: number[][], rows: number, top: number) {
	const step = top / (rows - 1);
	return Array.from({ length: rows }, (_, row) => {
		const near = points.filter(([, y]) => Math.abs(y - row * step) <= step + HAIR).map(([x]) => x);
		const left = near.length ? Math.min(...near) : 0;
		const right = near.length ? Math.max(...near) : 0;
		return [left - HAIR, right + HAIR, row * step, 0];
	}).flat();
}

export function growPlume(kind: number) {
	const racemes = growRacemes(kind);
	const points = sampleRacemes(racemes);
	const xs = points.map(([x]) => x);
	const left = Math.min(...xs) - HAIR;
	const right = Math.max(...xs) + HAIR;
	const top = Math.max(...points.map(([, y]) => y)) + HAIR;
	return {
		racemes: new Float32Array(racemes.flatMap((raceme) => [...raceme, 0, 0])),
		frame: [left, 0, right - left, top],
		hull: [...wrapPlume(points, FINE_ROWS, top), ...wrapPlume(points, COARSE_ROWS, top)],
	};
}

const LEAF = KINDS;
const REFERENCE_LENS = 0.3057;

const CLUMPS_AT_HOME = [
	{ x: -1.42, depth: 2.5, stems: 11, height: 2.12 },
	{ x: -1.05, depth: 3.1, stems: 8, height: 1.98 },
	{ x: -0.36, depth: 3.7, stems: 5, height: 2.58 },
	{ x: -0.02, depth: 4.4, stems: 9, height: 2.02 },
	{ x: 0.62, depth: 3.4, stems: 8, height: 1.8 },
	{ x: 1.3, depth: 2.6, stems: 10, height: 1.86 },
];

const CLUMPS_BESIDE = [
	{ x: 2.25, depth: 3.2, stems: 9, height: 2.1 },
	{ x: 2.75, depth: 2.4, stems: 10, height: 1.95 },
	{ x: 3.2, depth: 4.2, stems: 9, height: 2.3 },
	{ x: 3.7, depth: 2.8, stems: 9, height: 2.0 },
	{ x: 4.25, depth: 3.7, stems: 6, height: 2.52 },
	{ x: 4.6, depth: 4.6, stems: 8, height: 2.05 },
	{ x: 5.0, depth: 2.5, stems: 11, height: 2.1 },
	{ x: 5.6, depth: 3.4, stems: 8, height: 1.9 },
];

const SPARE = 160;
const INDEX = 2 ** 16;

export function plantField(plumes: number, leaves: number) {
	const random = dice(15);
	const strands = new Float32Array((plumes + leaves + SPARE) * STRAND_FLOATS);
	const order = new Float64Array(plumes + leaves + SPARE);
	let count = 0;
	const add = (x: number, depth: number, height: number, head: number, lean: number, kind: number) => {
		let at = count * STRAND_FLOATS;
		strands[at++] = x / periodAt(depth) + 0.5;
		strands[at++] = depth;
		strands[at++] = height;
		strands[at++] = head;
		strands[at++] = lean;
		strands[at++] = random() * 6.283;
		strands[at++] = kind;
		strands[at] = random();
		order[count] = count++ - Math.round(depth * 1e6) * INDEX;
	};

	const clump = (x: number, depth: number, stems: number, height: number, spread: number) => {
		for (let i = 0; i < stems; i++) {
			const away = spread * Math.sqrt(random());
			const turn = random() * 6.283;
			const dx = Math.cos(turn) * away;
			const at = Math.min(CREST, Math.max(NEAREST, depth + Math.sin(turn) * away));
			add(x + dx, at, height * (0.76 + 0.24 * random()), 0.27 + 0.15 * random(), dx * 0.35 + 0.14 * (random() - 0.4), Math.floor(random() * KINDS));
		}
	};
	const stand = (clumps: typeof CLUMPS_AT_HOME) => {
		for (const { x, depth, stems, height } of clumps) clump(x * depth * REFERENCE_LENS, depth, stems, height, 0.3);
	};
	stand(CLUMPS_AT_HOME);
	while (count < plumes) {
		const depth = Math.sqrt(NEAREST ** 2 + random() * (CREST ** 2 - NEAREST ** 2));
		clump((random() - 0.5) * periodAt(depth), depth, 3 + Math.floor(random() * 10), 1.44 + 0.58 * random(), 0.36);
	}
	for (let i = 0; i < leaves; i++) {
		const depth = NEAREST + random() ** 1.35 * 12;
		add((random() - 0.5) * periodAt(depth), depth, 0.75 + 0.55 * random(), 0, (random() - 0.42) * 1.1, LEAF);
	}
	stand(CLUMPS_BESIDE);
	const sorted = new Float32Array(count * STRAND_FLOATS);
	order.subarray(0, count).sort().forEach((key, place) => {
		const from = (key & (INDEX - 1)) * STRAND_FLOATS;
		for (let k = 0; k < STRAND_FLOATS; k++) sorted[place * STRAND_FLOATS + k] = strands[from + k];
	});
	return sorted;
}
