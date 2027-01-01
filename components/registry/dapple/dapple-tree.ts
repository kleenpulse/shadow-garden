export type Foliage = "birch" | "olive" | "bamboo";
export type Quiet = "start" | "end" | "top" | "bottom" | "center" | "none";

export interface Kind {
	sunSize: number;
	margin: number;
	foliage: Foliage;
	density: number;
	hasBranch: boolean;
	quiet: Quiet;
	clearing: number;
	isNight: boolean;
	seed: number;
}

export interface Tree {
	kind: Kind;
	width: number;
	height: number;
	isUpright: boolean;
}

export const FLOATS_PER_LEAF = 12;
export const BOUGHS = [
	{ lag: 0, sway: 1 },
	{ lag: 2.1, sway: 1.3 },
];

const FULL_TURN = Math.PI * 2;
const CROWN_METERS = 7;
const USUAL_SUN = 28;
const MOST_COVER = 3;
const LEAF_FILL = 0.93;
const BRIGHT_AROUND_BRANCH = 0.55;
const PINHOLES = { apart: 56, smallest: 1, largest: 9 };
const BANKS = { x: 13.1, y: 17.7, wide: 190, high: 150 };
const PUFFS = { x: 71, y: 45, wide: 74, high: 66 };
const NEAR_METERS = 0.8;
const PLOT_STEP = 80;

const SPECIES = {
	birch: { length: 84, width: 0.31, p: 0.5, q: 1.05, gap: 34, angle: 0.95, set: 1, droop: 0.38, bend: 0.2, stalk: 0.2, teeth: 0.13, inCrown: 36 },
	olive: { length: 78, width: 0.15, p: 0.62, q: 0.7, gap: 31, angle: 0.9, set: 2, droop: 0.2, bend: 0.2, stalk: 0.06, teeth: 0, inCrown: 58 },
	bamboo: { length: 128, width: 0.062, p: 0.3, q: 0.8, gap: 70, angle: 0.42, set: 3, droop: 0.5, bend: 0.1, stalk: 0.03, teeth: 0, inCrown: 96 },
};

const TWIGS = [
	{ curve: [-60, -80, 250, 40, 610, 250], root: [-60, -80], meters: 0.38, phase: 0.4 },
	{ curve: [326, 94, 470, 90, 640, 40], root: [-60, -80], meters: 0.38, phase: 0.4 },
	{ curve: [150, 20, 230, 170, 250, 400], root: [-60, -80], meters: 0.6, phase: 0.4 },
	{ curve: [20, -40, 40, 210, 90, 360], root: [20, -40], meters: 0.95, phase: 4.2 },
	{ curve: [-20, 120, 150, 330, 330, 520], root: [-20, 120], meters: 1.25, phase: 5.3 },
	{ curve: [100, -60, 420, 60, 760, 60], root: [100, -60], meters: 1.9, phase: 0.9 },
	{ curve: [-60, 200, 60, 420, 120, 640], root: [-60, 200], meters: 2.4, phase: 3.6 },
];

const ease = (value: number) => {
	const t = Math.min(1, Math.max(0, value));
	return t * t * (3 - 2 * t);
};
const mix = (a: number, b: number, share: number) => a + (b - a) * share;

const hasher = (seed: number) => (i: number, j: number, k: number) => {
	let x = (Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(k, 1274126177) + Math.imul(seed, 962287725)) | 0;
	x = Math.imul(x ^ (x >>> 15), 2246822519);
	x = Math.imul(x ^ (x >>> 13), 3266489917);
	return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
};

type Roll = ReturnType<typeof hasher>;

export function outlineOf(foliage: Foliage) {
	const { p, q, stalk, teeth } = SPECIES[foliage];
	return { p, q, widest: (p + q) ** (p + q) / (p ** p * q ** q), stalk, teeth };
}

export const plotFor = (units: number) => Math.ceil(units / PLOT_STEP - 0.001) * PLOT_STEP;

function quietAt({ isUpright, kind: { quiet, clearing } }: Tree, u: number, v: number) {
	if (quiet === "none") return 0;
	if (quiet === "center") return 1 - ease((Math.max(Math.abs(2 * u - 1), Math.abs(2 * v - 1)) - 0.35) / 0.55);
	const isBelow = quiet === "bottom" || (isUpright && quiet !== "top");
	const across = quiet === "top" ? v : isBelow ? 1 - v : quiet === "start" ? u : 1 - u;
	return 1 - ease((across - (isUpright ? 0.18 : 0.1) - 0.28 * clearing) / 0.46);
}

function brightAt({ width, height, kind }: Tree, x: number, y: number) {
	if (!kind.hasBranch) return 0;
	const awayX = (width - x - 260) / 300;
	const awayY = (y - Math.min(220, height * 0.32)) / 225;
	return Math.exp(-awayX * awayX - awayY * awayY);
}

export const marginFor = (sunSize: number) => 1.4 * sunSize + 16;

function blowClouds(roll: Roll, { x: fromX, y: fromY, wide, high }: typeof BANKS, reachX: number, reachY: number) {
	const left = Math.floor(fromX - reachX / wide) - 1;
	const top = Math.floor(fromY - reachY / high) - 1;
	const inRow = Math.ceil(fromX + reachX / wide) - left + 2;
	const rows = Math.ceil(fromY + reachY / high) - top + 2;
	const thick = new Float32Array(inRow * rows);
	for (let n = 0; n < thick.length; n++) thick[n] = roll(left + (n % inRow), top + Math.floor(n / inRow), 91);
	return (x: number, y: number) => {
		const atX = fromX + x / wide - left;
		const atY = fromY + y / high - top;
		const column = Math.floor(atX);
		const row = Math.floor(atY);
		const n = row * inRow + column;
		const across = ease(atX - column);
		return mix(mix(thick[n], thick[n + 1], across), mix(thick[n + inRow], thick[n + inRow + 1], across), ease(atY - row));
	};
}

function pokeHoles({ width, height, kind: { margin, seed } }: Tree, scale: number) {
	const apart = scale * PINHOLES.apart;
	const roll = hasher(seed * 17 + 5);
	const widest = PINHOLES.largest / PINHOLES.apart + 0.45;
	const columns = Math.ceil((width / 2 + margin) / apart) + 3;
	const rows = Math.ceil((height / 2 + margin) / apart) + 3;
	const inRow = 2 * columns + 1;
	const holes = new Float32Array(inRow * (2 * rows + 1) * 4);
	for (let j = -rows, n = 0; j <= rows; j++)
		for (let i = -columns; i <= columns; i++, n += 4) {
			holes[n] = (i + 0.9 * roll(i, j, 0) - 0.45) * apart;
			holes[n + 1] = (j + 0.9 * roll(i, j, 1) - 0.45) * apart;
			holes[n + 2] = scale * mix(PINHOLES.smallest, PINHOLES.largest, roll(i, j, 2) ** 1.5);
			holes[n + 3] = roll(i, j, 3);
		}
	return (x: number, y: number, angle: number, length: number, halfWidth: number, share: number) => {
		const cos = Math.cos(angle);
		const sin = Math.sin(angle);
		const middleX = x + cos * length * 0.45;
		const middleY = y + sin * length * 0.45;
		const reachX = (Math.abs(cos) * length * 0.42 + halfWidth) / apart + widest;
		const reachY = (Math.abs(sin) * length * 0.42 + halfWidth) / apart + widest;
		for (let j = Math.ceil(middleY / apart - reachY); j <= middleY / apart + reachY; j++)
			for (let i = Math.ceil(middleX / apart - reachX); i <= middleX / apart + reachX; i++) {
				const n = ((j + rows) * inRow + i + columns) * 4;
				if (holes[n + 3] > share) continue;
				const awayX = holes[n] - middleX;
				const awayY = holes[n + 1] - middleY;
				const along = Math.max(0, Math.abs(awayX * cos + awayY * sin) - length * 0.42);
				const across = Math.max(0, Math.abs(awayY * cos - awayX * sin) - halfWidth * 0.8);
				if (along * along + across * across < holes[n + 2] ** 2) return true;
			}
		return false;
	};
}

export function growBough(tree: Tree, bough: number) {
	const { width, height } = tree;
	const { margin, sunSize, foliage, density, clearing, isNight, seed } = tree.kind;
	const species = SPECIES[foliage];
	const larger = Math.max(0.8, sunSize / USUAL_SUN);
	const scale = larger > 1 ? larger : larger ** 0.7;
	const roll = hasher(seed * 31 + bough * 7);
	const reachX = width / 2 + 2 * margin;
	const reachY = height / 2 + 2 * margin;
	const banks = blowClouds(roll, BANKS, reachX / scale, reachY / scale);
	const puffs = blowClouds(roll, PUFFS, reachX / scale, reachY / scale);
	const cell = scale * species.inCrown * Math.sqrt((LEAF_FILL * species.width) / MOST_COVER);
	const columns = Math.ceil((width / 2 + margin) / cell);
	const rows = Math.ceil((height / 2 + margin) / cell);
	const leaves = new Float32Array((2 * columns + 1) * (2 * rows + 1) * FLOATS_PER_LEAF);
	const isInHole = pokeHoles(tree, scale);
	const holes = 0.95 - 0.64 * density;
	let end = 0;
	for (let j = -rows; j <= rows; j++)
		for (let i = -columns; i <= columns; i++) {
			const x = (i + 1.6 * roll(i, j, 0) - 0.3) * cell;
			const y = (j + 1.6 * roll(i, j, 1) - 0.3) * cell;
			const atX = x + width / 2;
			const atY = y + height / 2;
			const clump = 0.62 * banks(x / scale, y / scale) + 0.38 * puffs(x / scale, y / scale);
			const hush = quietAt(tree, atX / width, atY / height);
			const bright = brightAt(tree, atX, atY) * (isNight ? 1 - ease(1.6 * clearing) * hush : 1);
			const closed = clearing * hush * (1 - 0.8 * bright);
			const cover = 0.41 + density + 1.8 * (clump - 0.5) + 0.9 * closed - BRIGHT_AROUND_BRANCH * bright;
			const broader = 1 + 0.6 * Math.min(1, closed);
			if (roll(i, j, 2) > cover / (broader * broader) + 0.24 * closed) continue;
			const length = scale * species.inCrown * (0.7 + 0.6 * roll(i, j, 3)) * broader;
			const halfWidth = length * species.width * (0.35 + 0.65 * roll(i, j, 5));
			const angle = roll(i, j, 4) * FULL_TURN;
			const share = holes * (1 - 2.1 * closed);
			if (share > 0 && isInHole(x, y, angle, length, halfWidth, share)) continue;
			leaves[end] = atX;
			leaves[end + 1] = atY;
			leaves[end + 2] = angle;
			leaves[end + 3] = length;
			leaves[end + 4] = halfWidth;
			leaves[end + 6] = roll(i, j, 6) * FULL_TURN;
			leaves[end + 7] = 4 + Math.floor(5 * roll(i, j, 7));
			leaves[end + 8] = atX + 90 * (roll(i, j, 8) - 0.5);
			leaves[end + 9] = atY - 60;
			leaves[end + 10] = roll(i, j, 9) * FULL_TURN;
			end += FLOATS_PER_LEAF;
		}
	return leaves.subarray(0, end);
}

function walkAlong(curve: number[]) {
	const [x0, y0, x1, y1, x2, y2] = curve;
	const steps = [{ x: x0, y: y0, way: 0 }];
	for (let i = 1; i <= 40; i++) {
		const t = i / 40;
		const x = (1 - t) ** 2 * x0 + 2 * (1 - t) * t * x1 + t * t * x2;
		const y = (1 - t) ** 2 * y0 + 2 * (1 - t) * t * y1 + t * t * y2;
		const last = steps[i - 1];
		steps.push({ x, y, way: last.way + Math.hypot(x - last.x, y - last.y) });
	}
	const at = (way: number) => {
		let i = 1;
		while (i < 40 && steps[i].way < way) i++;
		const a = steps[i - 1];
		const b = steps[i];
		const share = (way - a.way) / Math.max(1e-6, b.way - a.way);
		return { x: mix(a.x, b.x, share), y: mix(a.y, b.y, share), angle: Math.atan2(b.y - a.y, b.x - a.x) };
	};
	return { at, length: steps[40].way };
}

export function growBranch({ sunSize, foliage, hasBranch, seed }: Kind) {
	const near: number[] = [];
	const far: number[] = [];
	const species = SPECIES[foliage];
	const roll = hasher(seed + 91);
	let throws = 0;
	const random = () => roll(throws++, 7, 11);

	for (const { curve, root, meters, phase } of hasBranch ? TWIGS : []) {
		const { at, length } = walkAlong(curve);
		const leaves = meters < NEAR_METERS ? near : far;
		const put = (x: number, y: number, angle: number, long: number, halfWidth: number, away: number, beat: number, bend: number) => {
			leaves.push(-x, y, Math.PI - angle, long);
			leaves.push(halfWidth, (sunSize * Math.max(0.15, away)) / CROWN_METERS, random() * FULL_TURN, beat);
			leaves.push(-root[0], root[1], phase, -bend);
		};
		let count = 0;
		for (let way = length * 0.1; way < length; way += species.gap * (0.8 + 0.4 * random()), count++) {
			const { x, y, angle } = at(way);
			const share = way / length;
			for (let k = 0; k < species.set; k++) {
				if (species.set === 2 && random() < 0.16) continue;
				const aside = species.set === 3 ? k - 1 : (species.set === 2 ? k : count) % 2 ? 1 : -1;
				const spread = angle + aside * species.angle * (0.75 + 0.5 * random()) * (1 - 0.45 * share);
				const lean = mix(spread, Math.PI / 2, species.droop * (0.6 + 0.8 * random()));
				const long = species.length * (0.72 + 0.5 * random()) * (1 - 0.35 * share);
				const halfWidth = long * species.width * (0.4 + 0.65 * random());
				put(x, y, lean, long, halfWidth, meters + (random() - 0.5) * 0.22, 4 + Math.floor(random() * 5), (random() - 0.5) * 2 * species.bend);
			}
		}
		const tip = at(length);
		put(tip.x, tip.y, tip.angle, species.length * 0.7, species.length * 0.7 * species.width, meters, 5, 0);
		for (let i = 0; i < 16; i++) {
			const a = at((length * i) / 16);
			const b = at((length * (i + 1.12)) / 16);
			put(a.x, a.y, Math.atan2(b.y - a.y, b.x - a.x), Math.hypot(b.x - a.x, b.y - a.y), 2.3 - (1.7 * i) / 16, meters, 0, 0);
		}
	}
	return { near: new Float32Array(near), far: new Float32Array(far) };
}
