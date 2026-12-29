export type Point = [x: number, y: number];
export type Cut = { corners: Point[]; middle: Point };
export type CutWord = { coarse: Cut[]; fine: Cut[]; height: number };

export const createDice = (seed: number) => {
	let state = seed >>> 0;
	return () => {
		state = (state + 0x6d2b79f5) >>> 0;
		let mixed = Math.imul(state ^ (state >>> 15), state | 1);
		mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
		return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
	};
};

const LETTER_FONT = '900 200px "Arial Black", "Helvetica Neue", Arial, system-ui, sans-serif';
const QUICK_FONT = "900 200px Arial";
const TALLEST = 170;
const WIDEST = 780;
const MARGIN = 3;
const SQUEEZE = 0.86;
const HALF_INKED = 127.5;

type Runs = number[];

function* drawLetters(word: string): Generator<void, ImageData | null> {
	const canvas = document.createElement("canvas");
	const pen = canvas.getContext("2d", { willReadFrequently: true });
	if (!pen) return null;
	pen.font = QUICK_FONT;
	pen.measureText(word);
	yield;
	pen.font = LETTER_FONT;
	const box = pen.measureText(word);
	yield;
	const width = (box.actualBoundingBoxLeft + box.actualBoundingBoxRight) * SQUEEZE;
	const height = box.actualBoundingBoxAscent + box.actualBoundingBoxDescent;
	if (!(width > 1 && height > 1)) return null;
	const scale = Math.min(TALLEST / height, WIDEST / width);
	canvas.width = Math.ceil(width * scale) + MARGIN * 2;
	canvas.height = Math.ceil(height * scale) + MARGIN * 2;
	pen.font = LETTER_FONT;
	pen.setTransform(scale * SQUEEZE, 0, 0, scale, MARGIN, MARGIN);
	pen.fillText(word, box.actualBoundingBoxLeft, box.actualBoundingBoxAscent);
	return pen.getImageData(0, 0, canvas.width, canvas.height);
}

const BLANK_BAR: Runs = Array.from({ length: 200 }, (_, row) => [row, 0, 1000]).flat();

function traceRuns({ data, width, height }: ImageData): Runs {
	const runs: Runs = [];
	for (let row = 0; row < height; row++) {
		let before = 0;
		for (let x = 0; x < width; x++) {
			const ink = data[(row * width + x) * 4 + 3];
			if (ink > HALF_INKED !== before > HALF_INKED) {
				const edge = x - 0.5 + (HALF_INKED - before) / (ink - before);
				if (ink > before) runs.push(row, edge, edge);
				else runs[runs.length - 1] = edge;
			}
			before = ink;
		}
	}
	return runs;
}

function islandsOf(runs: Runs): Runs[] {
	const parents = Array.from({ length: runs.length / 3 }, (_, i) => i);
	const rootOf = (i: number) => {
		while (parents[i] !== i) i = parents[i];
		return i;
	};
	let above = 0;
	for (let i = 0; i < parents.length; i++) {
		const row = runs[i * 3];
		while (runs[above * 3] < row - 1) above++;
		for (let j = above; runs[j * 3] < row; j++) {
			const isTouching = runs[j * 3 + 1] < runs[i * 3 + 2] && runs[j * 3 + 2] > runs[i * 3 + 1];
			if (isTouching) parents[rootOf(i)] = rootOf(j);
		}
	}
	const islands = new Map<number, Runs>();
	for (let i = 0; i < parents.length; i++) {
		const root = rootOf(i);
		const island = islands.get(root) ?? [];
		island.push(runs[i * 3], runs[i * 3 + 1], runs[i * 3 + 2]);
		islands.set(root, island);
	}
	return [...islands.values()];
}

const cross = (a: Point, b: Point, c: Point) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);

const areaOf = (corners: Point[]) => {
	let twice = 0;
	for (let i = 1; i < corners.length - 1; i++) twice += cross(corners[0], corners[i], corners[i + 1]);
	return Math.abs(twice) / 2;
};

function hullOf(runs: Runs) {
	const left: Point[] = [];
	const right: Point[] = [];
	const bend = (chain: Point[], point: Point, turn: number) => {
		while (chain.length > 1 && cross(chain[chain.length - 2], chain[chain.length - 1], point) * turn >= 0) chain.pop();
		chain.push(point);
	};
	const last = runs[runs.length - 3];
	for (let i = 0; i < runs.length; ) {
		const row = runs[i];
		const from = runs[i + 1];
		let to = runs[i + 2];
		for (i += 3; i < runs.length && runs[i] === row; i += 3) to = runs[i + 2];
		if (row === runs[0]) {
			bend(left, [from, row], 1);
			bend(right, [to, row], -1);
		}
		if (row !== runs[0] && row !== last) {
			bend(left, [from, row + 0.5], 1);
			bend(right, [to, row + 0.5], -1);
		}
		if (row === last) {
			bend(left, [from, row + 1], 1);
			bend(right, [to, row + 1], -1);
		}
	}
	return [...left, ...right.reverse()];
}

type Region = { runs: Runs; ink: number; hull: Point[]; bulk: number; urge: number };

function measure(runs: Runs, luck: number): Region {
	let ink = 0;
	for (let i = 0; i < runs.length; i += 3) ink += runs[i + 2] - runs[i + 1];
	const hull = hullOf(runs);
	const bulk = areaOf(hull);
	return { runs, ink, hull, bulk, urge: ink * luck + 30 * Math.max(0, bulk - ink) };
}

function longAxis(runs: Runs) {
	let ink = 0;
	let sumX = 0;
	let sumY = 0;
	let xx = 0;
	let yy = 0;
	let xy = 0;
	for (let i = 0; i < runs.length; i += 3) {
		const y = runs[i] + 0.5;
		const length = runs[i + 2] - runs[i + 1];
		const middle = (runs[i + 2] + runs[i + 1]) / 2;
		ink += length;
		sumX += middle * length;
		sumY += y * length;
		xx += (middle * middle + (length * length) / 12) * length;
		yy += y * y * length;
		xy += middle * y * length;
	}
	const x = sumX / ink;
	const y = sumY / ink;
	const spread = Math.sqrt(Math.max(xx / ink - x * x, yy / ink - y * y, 1e-6));
	return { x, y, spread, angle: 0.5 * Math.atan2(2 * (xy / ink - x * y), xx / ink - x * x - (yy / ink - y * y)) };
}

function divide(runs: Runs, x: number, y: number, angle: number) {
	const cos = Math.cos(angle);
	const sin = Math.sin(angle);
	const near: Runs = [];
	const far: Runs = [];
	const before = cos >= 0 ? near : far;
	const after = cos >= 0 ? far : near;
	for (let i = 0; i < runs.length; i += 3) {
		const row = runs[i];
		const from = runs[i + 1];
		const to = runs[i + 2];
		const depth = (row + 0.5 - y) * sin;
		const edge = Math.abs(cos) < 1e-4 ? (depth < 0 === cos >= 0 ? to : from) : x - depth / cos;
		if (edge > from) before.push(row, from, Math.min(edge, to));
		if (edge < to) after.push(row, Math.max(edge, from), to);
	}
	return [near, far];
}

const TRIES = 7;
const SMALLEST = 6;
const AIRY = 1.5;
const isAiry = ({ ink, bulk }: Region) => bulk > AIRY * ink;

function cutInTwo(region: Region, dice: () => number): Region[] | null {
	const { runs, ink } = region;
	const { x, y, spread, angle } = longAxis(runs);
	const fewest = isAiry(region) ? 1 : 2;
	let best: Region[] | null = null;
	let least = Infinity;
	for (let attempt = 0; attempt < TRIES; attempt++) {
		const turn = (attempt / TRIES) * Math.PI + (dice() - 0.5) * 0.8;
		const push = (dice() - 0.5) * spread;
		const parts = divide(runs, x + Math.cos(angle + turn) * push, y + Math.sin(angle + turn) * push, angle + turn);
		if (parts.some((part) => part.length === 0)) continue;
		const regions = parts.map((part) => measure(part, 0.45 + dice())).filter((part) => part.ink >= SMALLEST);
		if (regions.length < fewest) continue;
		const cost = regions.reduce((sum, { bulk }) => sum + bulk, 0) / ink + 0.22 * Math.abs(Math.sin(turn));
		if (cost < least) {
			least = cost;
			best = regions;
		}
	}
	return best;
}

const CUTS_PER_STEP = 4;

function* cutRegions(islands: Runs[], count: number, dice: () => number): Generator<void, Region[]> {
	const regions = islands.map((island) => measure(island, 1));
	while (regions.length < count) {
		if (regions.length % CUTS_PER_STEP === 0) yield;
		let next = 0;
		for (let i = 1; i < regions.length; i++) if (regions[i].urge > regions[next].urge) next = i;
		if (regions[next].urge <= 0) break;
		const parts = cutInTwo(regions[next], dice);
		if (parts) regions.splice(next, 1, ...parts);
		else regions[next].urge = 0;
	}
	return regions.filter((region) => !isAiry(region) || region.ink > 2 * SMALLEST);
}

const MOST_CORNERS = 6;

function trimCorners(hull: Point[]) {
	const corners = [...hull];
	const allowed = areaOf(hull) * 0.004;
	while (corners.length > 3) {
		let smallest = Infinity;
		let at = 0;
		for (let i = 0; i < corners.length; i++) {
			const loss = Math.abs(cross(corners[(i + corners.length - 1) % corners.length], corners[i], corners[(i + 1) % corners.length])) / 2;
			if (loss < smallest) {
				smallest = loss;
				at = i;
			}
		}
		if (corners.length <= MOST_CORNERS && smallest > allowed) break;
		corners.splice(at, 1);
	}
	return corners;
}

const COARSE_SHARE = 0.2;
const TALLEST_WORD = 0.3;

export function* cutWord(word: string, count: number): Generator<void, CutWord> {
	const text = word.trim();
	const picture = text ? yield* drawLetters(text) : null;
	const traced = picture ? traceRuns(picture) : [];
	const runs = traced.length > 0 ? traced : BLANK_BAR;
	const { hull } = measure(runs, 1);
	const xs = hull.map(([x]) => x);
	const ys = hull.map(([, y]) => y);
	const left = Math.min(...xs);
	const top = Math.min(...ys);
	const width = Math.max(...xs) - left;
	const height = Math.max(...ys) - top;
	const scale = Math.min(1 / width, TALLEST_WORD / height);
	const seed = Array.from(text).reduce((sum, letter) => Math.imul(sum ^ (letter.codePointAt(0) ?? 0), 0x01000193), count);
	const dice = createDice(seed);
	const place = ([x, y]: Point): Point => [(x - left - width / 2) * scale, (top + height / 2 - y) * scale];
	const outline = ({ hull }: Region): Cut => {
		const corners = trimCorners(hull).map(place);
		const middle = corners.reduce<Point>((sum, [x, y]) => [sum[0] + x / corners.length, sum[1] + y / corners.length], [0, 0]);
		return { corners, middle };
	};
	yield;
	const islands = islandsOf(runs);
	const coarse = (yield* cutRegions(islands, Math.round(count * COARSE_SHARE), dice)).map(outline);
	const fine = (yield* cutRegions(islands, count - coarse.length, dice)).map(outline);
	return { coarse, fine, height: height * scale };
}
