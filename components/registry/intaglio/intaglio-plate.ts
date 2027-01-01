export const BANDS = 4;
export const SEAL = BANDS - 1;
export const RIM = 330;
export const SOLID = { radius: 172, width: 21 };
export const LEGEND = { from: 179.5, height: 9 };
export const MEDAL = 144;

export interface Plate {
	rings: Float32Array;
	petals: Float32Array;
	weaves: Float32Array;
}

interface Ring {
	from: number;
	to: number;
	waves: [number, number];
	outside: number;
	inside: number;
	ink: 0 | 1;
	whirl?: number;
	accent?: 1 | 2;
}

const TAU = Math.PI * 2;
const FEWEST_LINES = 8;
const FOLDS = [7, 8, 9, 10, 12, 14, 16, 18];
const POINTS = [-0.24, -0.16, 0.14, 0.22];
const ROSE: Ring[] = [
	{ from: 292, to: 324, waves: [60, 72], outside: 6, inside: 0, ink: 0, accent: 2 },
	{ from: 206, to: 300, waves: [24, 36], outside: 16, inside: 0, ink: 1 },
	{ from: 196, to: 250, waves: [24, 36], outside: -14, inside: 0, ink: 0 },
];
const CHAIN: Ring[] = [
	{ from: 298, to: 326, waves: [60, 72], outside: 5, inside: 0, ink: 1, accent: 2 },
	{ from: 210, to: 298, waves: [24, 36], outside: 17, inside: -14, ink: 0 },
	{ from: 210, to: 298, waves: [24, 36], outside: -17, inside: 14, ink: 1 },
];
const STAR: Ring[] = [
	{ from: 222, to: 312, waves: [24, 36], outside: 18, inside: 0, ink: 0 },
	{ from: 252, to: 286, waves: [48, 60], outside: -8, inside: -8, ink: 1 },
	{ from: 196, to: 240, waves: [36, 48], outside: 10, inside: 0, ink: 1, accent: 1 },
];
const TWINS: Ring[] = [
	{ from: 222, to: 306, waves: [24, 36], outside: 22, inside: 0, ink: 0 },
	{ from: 240, to: 306, waves: [36, 48], outside: -22, inside: 0, ink: 1 },
	{ from: 196, to: 236, waves: [48, 60], outside: 8, inside: 0, ink: 1, accent: 1 },
];
const PORT: Ring[] = [
	{ from: 288, to: 324, waves: [48, 60], outside: 0, inside: 14, ink: 0 },
	{ from: 198, to: 268, waves: [24, 36], outside: 14, inside: 0, ink: 0 },
	{ from: 272, to: 284, waves: [60, 72], outside: 14, inside: 14, ink: 1, accent: 1 },
];
const SUN: Ring[] = [
	{ from: 214, to: 294, waves: [24, 36], outside: 28, inside: 0, ink: 0 },
	{ from: 214, to: 268, waves: [36, 48], outside: 14, inside: 0, ink: 1 },
	{ from: 196, to: 224, waves: [60, 72], outside: 5, inside: 0, ink: 0, accent: 2 },
];
const NET: Ring[] = [
	{ from: 300, to: 324, waves: [60, 72], outside: 5, inside: -5, ink: 1, accent: 1 },
	{ from: 198, to: 312, waves: [12, 24], outside: 0, inside: 0, ink: 0 },
	{ from: 238, to: 262, waves: [48, 60], outside: 13, inside: 13, ink: 1 },
];
const braid = (whirl: number): Ring[] => [
	{ from: 250, to: 304, waves: [36, 48], outside: 20, inside: 20, ink: 0, whirl },
	{ from: 250, to: 304, waves: [36, 48], outside: -20, inside: -20, ink: 1, whirl },
	{ from: 196, to: 232, waves: [48, 60], outside: 7, inside: 0, ink: 1, whirl, accent: 2 },
];
const DESIGNS = [ROSE, CHAIN, PORT, TWINS, STAR, SUN, NET, braid(0), braid(0.07)];
const SEAL_LACE: Ring = { from: 157, to: 175, waves: [36, 48], outside: 0, inside: 0, ink: 0 };

const fingerprint = (text: string) => {
	let hash = 2166136261;
	for (const letter of text.normalize("NFC")) hash = Math.imul(hash ^ (letter.codePointAt(0) ?? 0), 16777619);
	return hash >>> 0;
};

export const dice = (seed: number) => () => {
	seed = (seed + 0x6d2b79f5) | 0;
	let mixed = Math.imul(seed ^ (seed >>> 15), 1 | seed);
	mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
	return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
};

export function cutPlate(serial: string, unit: number, pitch: number): Plate {
	const roll = dice(fingerprint(serial));
	const pick = <T>(list: T[]) => list[Math.floor(roll() * list.length)];
	const design = pick(DESIGNS);
	const fold = pick(FOLDS);
	const point = pick(POINTS);
	const depth = (0.75 + 0.3 * roll()) * (12 / fold) ** 0.35;
	const isSwapped = roll() < 0.5;
	const bands = [...design, SEAL_LACE].map((ring) => ({ ...ring, twists: pick(ring.waves) }));
	const accentSide = roll() < 0.5 ? -1 : 1;
	const isAccentFolded = roll() < 0.5;
	const plate = { rings: new Float32Array(BANDS * 4), petals: new Float32Array(BANDS * 4), weaves: new Float32Array(BANDS * 4) };
	bands.forEach(({ from, to, twists, outside, inside, ink, whirl = 0, accent }, i) => {
		const isSeal = i === SEAL;
		const radius = (from + to) / 2;
		const around = TAU * radius * unit;
		const gap = pitch * (isSeal ? 1.35 : 1);
		const most = Math.max(1, Math.floor(around / (FEWEST_LINES * gap * fold)));
		const turns = fold * Math.min(most, Math.max(1, Math.round(twists / fold)));
		const lobes = accent && isAccentFolded ? 3 - accent : (accent ?? 1);
		const outer = outside * depth * (accent ? accentSide : 1);
		const inner = inside * depth;
		const both = Math.abs(outer) + Math.abs(inner);
		const more = Math.abs(outer) - Math.abs(inner);
		plate.rings.set([radius, (to - from) / 2, fold * lobes, turns], i * 4);
		plate.petals.set([(outer + inner) / 2, (point * both) / 2, (outer - inner) / 2, (point * more) / 2], i * 4);
		plate.weaves.set([Math.max(4, Math.round(around / (turns * gap))), isSwapped && !isSeal ? 1 - ink : ink, whirl, 0], i * 4);
	});
	return plate;
}
