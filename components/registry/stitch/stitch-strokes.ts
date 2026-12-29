export type Tile = { ink: Float32Array; width: number; height: number };
export type Stitch = [number, number, number, number];
export type Slices<T> = Generator<undefined, T, void>;

type Point = { x: number; y: number };
type Knot = Point & { radius: number; pointed: boolean };
type End = { knot: Knot | null; way: Point; stub: boolean; next: End | null; branch: Branch; side: 0 | 1 };
type Branch = { points: Point[]; ends: [End, End] };
type Pair = { a: End; b: End; straight: number };
type Path = { points: Point[]; closed: boolean; ends: [Knot | null, Knot | null]; passes: Knot[] };
type Rail = { x: Float32Array; y: Float32Array; half: Float32Array; closed: boolean };
type Tip = { at: number; lean: number; zone: number };
type Stroke = { path: Path; line: Rail; weight: number };
type Column = { stroke: Stroke; run: Stitch[] };
type Low = (x: number, y: number) => number;
type Cloth = { tile: Tile; taken: Uint8Array; pitch: number };

const COVERED = 1;
const TAKEN = 2;
const STRAIGHT = 0.97;
const STRAIGHT_ON = 0.42;
const ROUND_A_CORNER = 0.77;
const WIDEST_CUT = 0.87;
const TIGHT_BEND = 0.7;

export const norm = (x: number, y: number) => Math.sqrt(x * x + y * y);
export const seeded = (text: string) => {
	let seed = 2166136261;
	for (let i = 0; i < text.length; i++) seed = Math.imul(seed ^ text.charCodeAt(i), 16777619);
	return () => {
		seed = (seed + 0x6d2b79f5) | 0;
		let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
};
const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));
const smooth = (t: number) => t * t * (3 - 2 * t);
const last = <T>(list: T[]) => list[list.length - 1];

export const read = ({ ink, width, height }: Tile, px: number, py: number) => {
	const x = px - 0.5;
	const y = py - 0.5;
	const column = Math.floor(x);
	const row = Math.floor(y);
	if (column < 0 || row < 0 || column >= width - 1 || row >= height - 1) return 0;
	const fx = x - column;
	const fy = y - row;
	const at = row * width + column;
	return (ink[at] * (1 - fx) + ink[at + 1] * fx) * (1 - fy) + (ink[at + width] * (1 - fx) + ink[at + width + 1] * fx) * fy;
};

const cast = (tile: Tile, x: number, y: number, dx: number, dy: number, limit: number) => {
	let before = read(tile, x, y);
	if (before < 0.5) return 0;
	for (let t = 1; t < limit; t++) {
		const now = read(tile, x + dx * t, y + dy * t);
		if (now < 0.5) return t - 1 + (before - 0.5) / (before - now);
		before = now;
	}
	return limit;
};

function* depth({ ink, width, height }: Tile): Slices<Float32Array> {
	const field = new Float64Array(ink).map((v) => (v >= 1 ? 1e20 : v > 0.5 ? (v - 0.5) * (v - 0.5) : 0));
	const size = Math.max(width, height);
	const line = new Float64Array(size);
	const hull = new Uint16Array(size);
	const edges = new Float64Array(size + 1);
	const pass = (offset: number, stride: number, count: number) => {
		hull[0] = 0;
		edges[0] = -1e20;
		edges[1] = 1e20;
		for (let q = 0; q < count; q++) line[q] = field[offset + q * stride];
		for (let q = 1, k = 0; q < count; q++) {
			let s = 0;
			do {
				const r = hull[k];
				s = (line[q] - line[r] + q * q - r * r) / (q - r) / 2;
			} while (s <= edges[k] && --k > -1);
			k++;
			hull[k] = q;
			edges[k] = s;
			edges[k + 1] = 1e20;
		}
		for (let q = 0, k = 0; q < count; q++) {
			while (edges[k + 1] < q) k++;
			const r = hull[k];
			field[offset + q * stride] = line[r] + (q - r) * (q - r);
		}
	};
	for (let x = 0; x < width; x++) {
		pass(x, width, height);
		if (x % 24 === 23) yield;
	}
	for (let y = 0; y < height; y++) {
		pass(y * width, 1, width);
		if (y % 24 === 23) yield;
	}
	return new Float32Array(field.map(Math.sqrt));
}

const PEEL = [0, 1].map((pass) =>
	Uint8Array.from({ length: 256 }, (_, bits) => {
		const on = (i: number) => (bits >> (i & 7)) & 1;
		let near = 0;
		let runs = 0;
		for (let i = 0; i < 8; i++) {
			near += on(i);
			runs += on(i) < on(i + 1) ? 1 : 0;
		}
		const held = pass === 0 ? on(2) && on(4) && (on(0) || on(6)) : on(0) && on(6) && (on(2) || on(4));
		return near > 1 && near < 7 && runs === 1 && !held ? 1 : 0;
	}),
);

export const around = (width: number) => [-width, 1 - width, 1, width + 1, width, width - 1, -1, -width - 1];

function* thin({ ink, width }: Tile): Slices<Uint8Array> {
	const solid = new Uint8Array(ink.map((v) => (v > 0.5 ? 1 : 0)));
	const ring = around(width);
	const loose = (rule: Uint8Array) => (at: number) => {
		let bits = 0;
		for (let i = 0; i < 8; i++) bits |= solid[at + ring[i]] << i;
		return rule[bits] === 1;
	};
	let alive: number[] = [];
	for (let at = 0; at < solid.length; at++) if (solid[at]) alive.push(at);
	for (let left = -1; left !== alive.length; ) {
		left = alive.length;
		for (const rule of PEEL) {
			const peeled = alive.filter(loose(rule));
			for (const at of peeled) solid[at] = 0;
			for (const at of peeled) if (!ring.some((step) => solid[at + step])) solid[at] = 1;
			alive = alive.filter((at) => solid[at]);
		}
		yield;
	}
	return solid;
}

function trace(solid: Uint8Array, width: number) {
	const ring = around(width);
	const links = new Map<number, number[]>();
	for (let at = 0; at < solid.length; at++) {
		if (!solid[at]) continue;
		const near = ring.map((step) => solid[at + step]);
		const direct = near.map((on, i) => on && (i % 2 === 0 || (!near[i - 1] && !near[(i + 1) & 7])));
		links.set(at, ring.map((step) => at + step).filter((_, i) => direct[i]));
	}
	const linksOf = (at: number) => links.get(at) as number[];
	const seen = new Set<number>();
	const walk = (from: number, first: number) => {
		const chain = [from];
		let before = from;
		let at = first;
		while (linksOf(at).length === 2 && at !== from) {
			seen.add(at);
			chain.push(at);
			const [a, b] = linksOf(at);
			const onward = a === before ? b : a;
			before = at;
			at = onward;
		}
		chain.push(at);
		return chain;
	};
	const nodes = [...links.keys()].filter((at) => linksOf(at).length !== 2);
	const chains: number[][] = [];
	for (const from of nodes) {
		for (const first of linksOf(from)) {
			const joined = linksOf(first).length !== 2;
			if (joined ? first > from : !seen.has(first)) chains.push(walk(from, first));
		}
	}
	const rings: number[][] = [];
	for (const at of links.keys()) if (linksOf(at).length === 2 && !seen.has(at)) rings.push(walk(at, linksOf(at)[0]).slice(0, -1));
	return { chains, rings, crossings: nodes.filter((at) => linksOf(at).length > 2), specks: nodes.filter((at) => linksOf(at).length === 0) };
}

function bones(tile: Tile, solid: Uint8Array, deep: Float32Array) {
	const { width } = tile;
	const { chains, rings, crossings, specks } = trace(solid, width);
	const pointAt = (at: number): Point => ({ x: (at % width) + 0.5, y: Math.floor(at / width) + 0.5 });
	const middle = (chain: number[]) => chain[chain.length >> 1];
	const ahead = (at: number, from: Point, turn = 0) => {
		const { x, y } = pointAt(at);
		const size = norm(x - from.x, y - from.y) || 1;
		const [dx, dy] = [(x - from.x) / size, (y - from.y) / size];
		return cast(tile, x, y, dx * Math.cos(turn) - dy * Math.sin(turn), dx * Math.sin(turn) + dy * Math.cos(turn), 99);
	};

	const groups = new Map(crossings.map((at) => [at, [at]]));
	const long = chains.filter((chain) => {
		const [a, b] = [groups.get(chain[0]), groups.get(last(chain))];
		if (!a || !b || chain.length > Math.max(deep[chain[0]], deep[last(chain)])) return true;
		if (a !== b) {
			a.push(...b);
			for (const at of b) groups.set(at, a);
		}
		return false;
	});
	const knots = new Map<number, Knot>();
	for (const group of new Set(groups.values())) {
		const points = group.map(pointAt);
		const center = (pick: (point: Point) => number) => points.reduce((sum, point) => sum + pick(point), 0) / points.length;
		const knot = { x: center((p) => p.x), y: center((p) => p.y), radius: Math.max(...group.map((at) => deep[at])), pointed: false };
		for (const at of group) knots.set(at, knot);
	}

	const spur = (chain: number[]) => {
		const [a, b] = [knots.get(chain[0]), knots.get(last(chain))];
		const knot = a ?? b;
		if (!knot || (a && b) || chain.length > 3.2 * knot.radius) return false;
		const { radius } = knot;
		const deepest = Math.max(...chain.map((at) => deep[at]));
		const pointed = deep[a ? last(chain) : chain[0]] < 0.4 * deepest;
		const size = pointed ? deepest : radius;
		const sticksOut = chain.some((at) => deep[at] > 0.5 * size && deep[at] + norm(pointAt(at).x - knot.x, pointAt(at).y - knot.y) > 1.7 * size);
		if (sticksOut) return false;
		const corner = deep[middle(chain)] > 0.3 * radius;
		if (corner) knot.pointed = true;
		return corner || chain.length < 0.8 * radius;
	};
	const kept = long.filter((chain) => !spur(chain));
	const arms = (knot: Knot | undefined) => kept.flatMap((chain) => [chain[0], last(chain)]).filter((at) => knots.get(at) === knot).length;
	const meets = (at: number) => {
		const knot = knots.get(at);
		return knot && arms(knot) > 1 ? knot : null;
	};

	const branches: Branch[] = [];
	const make = (chain: number[], from: Knot | null, to: Knot | null) => {
		const branch = { points: chain.map(pointAt) } as Branch;
		const end = (knot: Knot | null, other: Knot | null, side: 0 | 1): End => ({ knot, way: { x: 0, y: 0 }, stub: !other && !!knot && chain.length < 1.7 * knot.radius, next: null, branch, side });
		branch.ends = [end(from, to, 0), end(to, from, 1)];
		branches.push(branch);
		return branch;
	};
	const elbow = (chain: number[]) => {
		let sharpest = ROUND_A_CORNER;
		let found = -1;
		for (let i = 0; i < chain.length; i++) {
			const reach = Math.max(4, Math.round(deep[chain[i]]));
			if (i < reach || i + reach >= chain.length) continue;
			const [a, p, b] = [pointAt(chain[i - reach]), pointAt(chain[i]), pointAt(chain[i + reach])];
			const [before, after] = [norm(p.x - a.x, p.y - a.y), norm(b.x - p.x, b.y - p.y)];
			const straight = ((p.x - a.x) * (b.x - p.x) + (p.y - a.y) * (b.y - p.y)) / (before * after);
			if (straight >= sharpest) continue;
			const inside = { x: p.x + (a.x - p.x) / before + (b.x - p.x) / after, y: p.y + (a.y - p.y) / before + (b.y - p.y) / after };
			const round = Math.max(ahead(chain[i], inside, 0.6), ahead(chain[i], inside, -0.6));
			if (ahead(chain[i], inside) < 1.18 * round) continue;
			sharpest = straight;
			found = i;
		}
		return found;
	};
	const isDot = (chain: number[]) => !knots.has(chain[0]) && !knots.has(last(chain)) && chain.length < deep[middle(chain)];
	const cornerAt = (at: number): Knot => ({ ...pointAt(at), radius: deep[at], pointed: true });
	const split = (chain: number[], from: Knot | null, to: Knot | null) => {
		const at = elbow(chain);
		if (at < 0) return void make(chain, from, to);
		const corner = cornerAt(chain[at]);
		split(chain.slice(0, at + 1), from, corner);
		split(chain.slice(at), corner, to);
	};
	const unhook = (chain: number[]) => {
		const end = chain.length - 1;
		for (let i = 0; i < end; i++) {
			const here = deep[chain[i]];
			if (deep[chain[Math.min(end, i + Math.max(6, Math.ceil(0.5 * here)))]] > 1.07 * here) continue;
			const hooked = i < 3 * here && deep[chain[0]] < 0.75 * here;
			return hooked ? chain.slice(Math.min(i + Math.round(0.3 * here), end - 1)) : chain;
		}
		return chain;
	};
	for (const chain of kept.filter((chain) => !isDot(chain))) {
		const [from, to] = [meets(chain[0]), meets(last(chain))];
		const headed = from ? chain : unhook(chain);
		split(to ? headed : unhook([...headed].reverse()).reverse(), from, to);
	}
	for (const ring of rings) {
		const at = elbow([...ring, ...ring]) % ring.length;
		if (at < 0) {
			const [a, b] = make(ring, null, null).ends;
			a.next = b;
			b.next = a;
		} else {
			const corner = cornerAt(ring[at]);
			split([...ring.slice(at), ...ring.slice(0, at + 1)], corner, corner);
		}
	}
	const dots: Point[] = [...new Set(knots.values())].filter((knot) => arms(knot) === 0);
	return { branches, dots: [...dots, ...[...specks, ...kept.filter(isDot).map(middle)].map(pointAt)] };
}

const heading = (points: Point[], knot: Knot): Point => {
	const from = Math.max(
		0,
		points.findIndex((p) => norm(p.x - knot.x, p.y - knot.y) > 0.9 * knot.radius),
	);
	const to = Math.min(points.length - 1, from + Math.max(4, Math.round(0.7 * knot.radius)));
	const start = to === from ? knot : points[from];
	const size = norm(points[to].x - start.x, points[to].y - start.y) || 1;
	return { x: (points[to].x - start.x) / size, y: (points[to].y - start.y) / size };
};

const isTip = (end: End, pairs: Pair[]) => {
	if (!end.stub || !end.knot || end.branch.points.length > 0.6 * end.knot.radius) return false;
	const [first, second] = pairs
		.filter(({ a, b }) => a === end || b === end)
		.map(({ straight }) => straight)
		.sort((p, q) => q - p);
	return second > STRAIGHT_ON && first - second < 0.2;
};

function link(branches: Branch[]) {
	const tips = new Set<Branch>();
	const meeting = new Map<Knot, End[]>();
	for (const end of branches.flatMap(({ ends }) => ends)) {
		if (!end.knot) continue;
		end.way = heading(end.side === 0 ? end.branch.points : [...end.branch.points].reverse(), end.knot);
		meeting.set(end.knot, [...(meeting.get(end.knot) ?? []), end]);
	}
	for (const [knot, ends] of meeting) {
		const pairs: Pair[] = ends.flatMap((a, i) => ends.slice(i + 1).map((b) => ({ a, b, straight: -(a.way.x * b.way.x + a.way.y * b.way.y) })));
		const loose = ends.filter((end) => isTip(end, pairs));
		for (const { branch } of loose) tips.add(branch);
		const needed = ends.length - loose.length > 2 ? STRAIGHT_ON : knot.pointed || loose.length > 0 ? ROUND_A_CORNER : -1;
		const torn = (pair: Pair) =>
			[pair.a, pair.b].some((end) => end.stub && pairs.some((other) => other !== pair && (other.a === end || other.b === end) && Math.abs(other.straight - pair.straight) < 0.2));
		for (const pair of pairs.sort((p, q) => q.straight - p.straight)) {
			const { a, b, straight } = pair;
			if (straight < needed || a.next || b.next || torn(pair)) continue;
			a.next = b;
			b.next = a;
		}
	}
	return branches.filter((branch) => !tips.has(branch));
}

function join(all: Branch[], dots: Point[]): Path[] {
	const branches = link(all);
	const left = new Set(branches);
	const paths: Path[] = [];
	const follow = (first: End) => {
		const path: Path = { points: [], closed: false, ends: [first.next ? null : first.knot, null], passes: [] };
		for (let end: End | null = first; end; ) {
			const { branch, side }: End = end;
			if (!left.delete(branch)) {
				path.closed = true;
				break;
			}
			const clear = branch.points.filter((p) => branch.ends.every(({ knot, next }) => !knot || norm(p.x - knot.x, p.y - knot.y) > (next ? 1 : 1.4) * knot.radius));
			const third = branch.points.length / 3;
			const points = clear.length > 1 ? clear : branch.points.slice(Math.floor(third), Math.ceil(2 * third) + 1);
			path.points.push(...(side === 0 ? points : [...points].reverse()));
			const far: End = branch.ends[side === 0 ? 1 : 0];
			if (far.knot && far.next) path.passes.push(far.knot);
			if (!far.next) path.ends[1] = far.knot;
			end = far.next;
		}
		paths.push(path);
	};
	for (const { ends } of branches) for (const end of ends) if (!end.next && left.has(end.branch)) follow(end);
	for (const branch of branches) if (left.has(branch)) follow(branch.ends[0]);
	for (const { x, y } of dots) paths.push({ points: [-1, 0, 1].map((step) => ({ x, y: y + step })), closed: false, ends: [null, null], passes: [] });
	return paths;
}

const average = (line: Float32Array, reach: number, closed: boolean) => {
	const { length } = line;
	return line.map((_, i) => {
		const span = closed ? Math.min(reach, length >> 1) : Math.min(reach, i, length - 1 - i);
		let sum = 0;
		for (let j = -span; j <= span; j++) sum += line[(i + j + length) % length];
		return sum / (2 * span + 1);
	});
};

const bridge = (line: Float32Array, closed: boolean) => {
	const { length } = line;
	const known = [...line.keys()].filter((i) => !Number.isNaN(line[i]));
	if (known.length === 0 || known.length === length) return line;
	const out = line.slice();
	const [head, tail] = [known[0], last(known)];
	const fill = (a: number, b: number) => {
		const [from, to] = [line[(a + length) % length], line[b % length]];
		for (let i = Math.max(0, a + 1); i < Math.min(length, b); i++) out[i] = from + ((to - from) * (i - a)) / (b - a);
	};
	for (let k = 1; k < known.length; k++) fill(known[k - 1], known[k]);
	if (closed) {
		fill(tail, head + length);
		fill(tail - length, head);
	} else {
		out.fill(line[head], 0, head);
		out.fill(line[tail], tail + 1);
	}
	return out;
};

const direction = ({ x, y, half, closed }: Rail, i: number): Point => {
	const { length } = x;
	const reach = Math.max(2, Math.round(0.4 * half[i]));
	const a = closed ? (i + length - reach) % length : Math.max(0, i - reach);
	const b = closed ? (i + reach) % length : Math.min(length - 1, i + reach);
	const size = norm(x[b] - x[a], y[b] - y[a]) || 1;
	return { x: (x[b] - x[a]) / size, y: (y[b] - y[a]) / size };
};

function rail(tile: Tile, deep: Float32Array, { points, closed }: Path): Rail {
	const x: number[] = [];
	const y: number[] = [];
	const sure: boolean[] = [];
	points.forEach((p, i) => {
		const q = points[i + 1] ?? (closed ? points[0] : p);
		const size = norm(q.x - p.x, q.y - p.y);
		const steps = Math.max(1, Math.round(size));
		for (let k = 0; k < steps; k++) {
			x.push(p.x + ((q.x - p.x) * k) / steps);
			y.push(p.y + ((q.y - p.y) * k) / steps);
			sure.push(k === 0 || size < 2);
		}
	});
	const line: Rail = { x: Float32Array.from(x), y: Float32Array.from(y), half: new Float32Array(x.length), closed };
	const settle = () => {
		line.half = bridge(
			line.half.map((_, i) => (sure[i] ? Math.max(1, deep[Math.floor(line.y[i]) * tile.width + Math.floor(line.x[i])]) : Number.NaN)),
			closed,
		);
		const reach = Math.max(2, Math.round((0.5 * line.half.reduce((sum, value) => sum + value, 0)) / line.half.length));
		line.x = average(average(line.x, reach, closed), reach, closed);
		line.y = average(average(line.y, reach, closed), reach, closed);
	};
	const offCenter = (half: number, i: number) => {
		if (!sure[i]) return Number.NaN;
		const way = direction(line, i);
		const limit = 1.2 * half + 1.5;
		const a = cast(tile, line.x[i], line.y[i], -way.y, way.x, limit + 1);
		const b = cast(tile, line.x[i], line.y[i], way.y, -way.x, limit + 1);
		return a < limit && b < limit && Math.abs(a - b) < 0.4 * half + 0.6 ? (a - b) / 2 : Number.NaN;
	};
	settle();
	for (let pass = 0; pass < 2; pass++) {
		const shift = bridge(line.half.map(offCenter), closed);
		if (Number.isNaN(shift[0])) break;
		const ways = Array.from(shift, (_, i) => direction(line, i));
		line.x = line.x.map((value, i) => value - ways[i].y * shift[i]);
		line.y = line.y.map((value, i) => value + ways[i].x * shift[i]);
		settle();
	}
	return closed ? line : straighten(line);
}

const mean = (list: Float32Array) => list.reduce((sum, value) => sum + value, 0) / list.length;

export const axis = ({ x, y }: { x: Float32Array; y: Float32Array }) => {
	const [cx, cy] = [mean(x), mean(y)];
	const both = mean(x.map((value, i) => (value - cx) * (y[i] - cy)));
	return 0.5 * Math.atan2(2 * both, mean(x.map((value) => (value - cx) ** 2)) - mean(y.map((value) => (value - cy) ** 2)));
};

function straighten(line: Rail): Rail {
	const { x, y, half } = line;
	const [cx, cy] = [mean(x), mean(y)];
	const angle = axis(line);
	const [dx, dy] = [Math.cos(angle), Math.sin(angle)];
	const aside = x.map((value, i) => (y[i] - cy) * dx - (value - cx) * dy);
	if (aside.some((value) => Math.abs(value) > 0.16 * mean(half) + 0.3)) return line;
	return { ...line, x: x.map((value, i) => value + aside[i] * dy), y: y.map((value, i) => value - aside[i] * dx) };
}

const straightness = ({ x, y }: Rail) => {
	const end = x.length - 1;
	let along = 0;
	for (let i = 0; i < 8; i++) {
		const [a, b] = [Math.round((end * i) / 8), Math.round((end * (i + 1)) / 8)];
		along += norm(x[b] - x[a], y[b] - y[a]);
	}
	return norm(x[end] - x[0], y[end] - y[0]) / (along || 1);
};

const flip = (line: Rail): Rail => ({ ...line, x: line.x.slice().reverse(), y: line.y.slice().reverse(), half: line.half.slice().reverse() });

const startAt = (line: Rail, start: number): Rail => {
	const turn = (list: Float32Array) => list.map((_, i) => list[(i + start) % list.length]);
	return { ...line, x: turn(line.x), y: turn(line.y), half: turn(line.half) };
};

function grow({ tile, taken, pitch }: Cloth, line: Rail, blocked: number): { line: Rail; tip: Tip } {
	const end = line.x.length - 1;
	const half = line.half[end];
	const back = Math.max(6, Math.round(1.2 * half));
	const x = [...line.x];
	const y = [...line.y];
	const claimed = (px: number, py: number) => taken[Math.floor(py) * tile.width + Math.floor(px)] >= blocked;
	const way = (at: number): Point => {
		const from = Math.max(0, at - back);
		const size = norm(x[at] - x[from], y[at] - y[from]) || 1;
		return { x: (x[at] - x[from]) / size, y: (y[at] - y[from]) / size };
	};
	const [before, after] = [way(Math.max(1, end - back)), way(end)];
	const bend = before.x * after.y - before.y * after.x;
	const side = Math.sign(bend);

	let entered = -1;
	for (let at = end; at < end + 8 * half; at++) {
		const { x: dx, y: dy } = way(at);
		const [px, py] = [x[at] + dx, y[at] + dy];
		if (read(tile, px + dx * 0.6 * pitch, py + dy * 0.6 * pitch) < 0.5) break;
		if (entered < 0 && claimed(px, py)) entered = at;
		if (entered >= 0 && at - entered > 1.2 * half) break;
		const outer = cast(tile, px, py, dy * side, -dx * side, half);
		const aside = Math.abs(bend) > 0.12 ? side * Math.min(0.22, 0.5 * (half - outer)) : 0;
		x.push(px - dy * aside);
		y.push(py + dx * aside);
	}

	if (entered < 0) {
		const { x: dx, y: dy } = way(x.length - 1);
		const more = cast(tile, last(x), last(y), dx, dy, 4) - 0.55 * pitch;
		if (more > 0.05) {
			x.push(last(x) + dx * more);
			y.push(last(y) + dy * more);
		}
	}
	const at = entered < 0 ? x.length - 1 : entered;
	const grown: Rail = { x: Float32Array.from(x), y: Float32Array.from(y), half: Float32Array.from(x, (_, i) => line.half[Math.min(i, end)]), closed: false };
	const cut = () => {
		const { x: dx, y: dy } = direction(grown, at);
		let slope = 0;
		for (const share of [-0.5, -0.25, 0.25, 0.5]) {
			const [px, py] = [x[at] - (0.8 * dx + share * dy) * half, y[at] - (0.8 * dy - share * dx) * half];
			let free = cast(tile, px, py, dx, dy, 3 * half);
			for (let t = 0; t < free; t += 0.5) if (claimed(px + dx * t, py + dy * t)) free = t;
			slope += share * free;
		}
		return clamp(Math.atan(slope / (0.625 * half)), -WIDEST_CUT, WIDEST_CUT);
	};
	const lean = entered >= 0 && straightness(line) > STRAIGHT ? 0 : cut();
	return { line: grown, tip: { at, lean, zone: half * (1.2 + 1.5 * Math.abs(lean)) } };
}

function chords({ tile, pitch }: Cloth, line: Rail, tips: Tip[], knots: Knot[]) {
	const { x, y, half, closed } = line;
	const { length } = x;
	const at = (i: number) => (closed ? (i + length) % length : clamp(i, 0, length - 1));
	const beside = Math.round(0.6 * pitch);
	const near = tips.map(({ at, zone }) => Float32Array.from(x, (_, i) => smooth(clamp(1 - Math.abs(at - i) / zone, 0, 1))));
	const lean = Float32Array.from(x, (_, i) => tips.reduce((sum, tip, t) => sum + tip.lean * near[t][i], 0));
	const across = Array.from(x, (_, i): Point => {
		const way = direction(line, i);
		const [cos, sin] = [Math.cos(lean[i]), Math.sin(lean[i])];
		return { x: way.x * sin - way.y * cos, y: way.x * cos + way.y * sin };
	});
	const turn = (i: number, steps: number) => {
		const [a, b] = [across[at(i - steps)], across[at(i + steps)]];
		return Math.atan2(a.x * b.y - a.y * b.x, a.x * b.x + a.y * b.y);
	};
	const reach = (sign: number) => {
		const room = half.map((value, i) => {
			const crowded = knots.some((knot) => norm(x[i] - knot.x, y[i] - knot.y) < 1.9 * knot.radius);
			const inside = sign * turn(i, Math.round(1.25 * value)) > TIGHT_BEND;
			return crowded || inside ? 1.15 * value + 0.8 : 2.2 * value + 2;
		});
		const wall = Float32Array.from(x, (_, i) => cast(tile, x[i], y[i], across[i].x * sign, across[i].y * sign, 4 * half[i] + 4));
		const edge = wall.map((value, i) => 0.5 * (value + Math.min(value, wall[at(i - beside)], wall[at(i + beside)])));
		const upright = edge.map((value, i) => (value * Math.cos(lean[i]) < room[i] ? value * Math.cos(lean[i]) : Number.NaN));
		return bridge(upright, closed).map((value, i) => Math.min(edge[i], (Number.isNaN(value) ? half[i] : value) / Math.cos(lean[i])));
	};
	const [right, left] = [reach(1), reach(-1)];
	const ends = Array.from(x, (_, i): Stitch => [x[i] - across[i].x * left[i], y[i] - across[i].y * left[i], x[i] + across[i].x * right[i], y[i] + across[i].y * right[i]]);
	const density = Float32Array.from(x, (_, i) => {
		const bend = Math.abs(turn(i, 2)) / 4;
		return Math.min(3, 1 + 0.9 * Math.max(left[i], right[i]) * bend) * norm(x[at(i + 1)] - x[i], y[at(i + 1)] - y[i]);
	});
	return { ends, density };
}

function longestFree({ tile, taken, pitch }: Cloth, [ax, ay, bx, by]: Stitch, blocked: number): Stitch | null {
	const steps = Math.max(1, Math.ceil(norm(bx - ax, by - ay) / 0.6));
	let from = -1;
	let best = 0;
	let first = 0;
	for (let i = 0; i <= steps + 1; i++) {
		const [x, y] = [ax + ((bx - ax) * i) / steps, ay + ((by - ay) * i) / steps];
		const free = i <= steps && read(tile, x, y) > 0.3 && taken[Math.floor(y) * tile.width + Math.floor(x)] < blocked;
		if (free && from < 0) from = i;
		if (free || from < 0) continue;
		if (i - 1 - from > best) {
			best = i - 1 - from;
			first = from;
		}
		from = -1;
	}
	if (best * 0.6 < pitch) return null;
	const [a, b] = [first / steps, (first + best) / steps];
	return [ax + (bx - ax) * a, ay + (by - ay) * a, ax + (bx - ax) * b, ay + (by - ay) * b];
}

function claim({ tile, taken, pitch }: Cloth, stitches: (Stitch | null)[]) {
	const wide = pitch * 0.55;
	const rim = pitch * 1.6;
	for (const [ax, ay, bx, by] of stitches.filter((stitch) => stitch !== null)) {
		const size = norm(bx - ax, by - ay) || 1;
		const dx = (bx - ax) / size;
		const dy = (by - ay) / size;
		for (let t = 0; t <= size; t += 0.7) {
			const value = t > rim && t < size - rim ? TAKEN : COVERED;
			for (let q = -wide; q <= wide; q += 0.7) {
				const at = Math.floor(ay + dy * t + dx * q) * tile.width + Math.floor(ax + dx * t - dy * q);
				if (taken[at] < value) taken[at] = value;
			}
		}
	}
}

function column(cloth: Cloth, { line, path }: Stroke, blocked: number): Stitch[] {
	let full = line;
	let tips: Tip[] = [];
	let lead = 0;
	if (!line.closed) {
		const front = grow(cloth, line, blocked);
		const back = grow(cloth, flip(front.line), blocked);
		full = flip(back.line);
		lead = full.x.length - front.line.x.length;
		tips = [
			{ ...back.tip, at: full.x.length - 1 - back.tip.at },
			{ ...front.tip, at: front.tip.at + lead },
		];
	}
	const knots = [...path.ends, ...path.passes].filter((knot) => knot !== null);
	const { ends, density } = chords(cloth, full, tips, knots);
	const total = density.reduce((sum, value) => sum + value, 0) / cloth.pitch;
	const fit = (Math.max(1, Math.round(total)) + 0.01) / total / cloth.pitch;
	const found: (Stitch | null)[] = [];
	const core = [0, 0];
	for (let i = 0, owed = line.closed ? 0.5 : 1; i < ends.length; i++) {
		const next = ends[line.closed ? (i + 1) % ends.length : Math.min(ends.length - 1, i + 1)];
		const step = Math.max(1e-4, density[i] * fit);
		if (i === lead) core[0] = found.length;
		if (i === lead + line.x.length - 1) core[1] = found.length;
		for (let t = (1 - owed) / step; t < 1; t += 1 / step) found.push(longestFree(cloth, ends[i].map((value, k) => value + (next[k] - value) * t) as Stitch, blocked));
		owed = (owed + step) % 1;
	}

	const [head, tail] = path.ends.map((knot) => (knot && path.passes.includes(knot) ? Math.round((1.2 * knot.radius) / cloth.pitch) : 0));
	if (head + tail > 0) {
		const [from, to] = [head && core[0] + head, tail ? core[1] - tail : found.length];
		claim(cloth, found.slice(from, to));
		for (let i = 0; i < found.length; i++) {
			const stitch = found[i];
			if (stitch && (i < from || i >= to)) found[i] = longestFree(cloth, stitch, COVERED);
		}
	}
	const start = core[0] > 0 ? found.lastIndexOf(null, core[0] - 1) + 1 : 0;
	const past = found.indexOf(null, core[1]);
	const kept = found.slice(start, past < 0 ? found.length : past).filter((stitch) => stitch !== null);
	claim(cloth, kept);
	return kept;
}

const topFirst = (strokes: Stroke[]) => {
	const left = [...strokes].sort((a, b) => b.weight - a.weight);
	const out: Stroke[] = [];
	const under = (stroke: Stroke) => left.some((other) => other !== stroke && stroke.path.ends.some((knot) => knot && other.path.passes.includes(knot)));
	while (left.length > 0) {
		const top = left.findIndex((stroke) => !under(stroke));
		out.push(...left.splice(Math.max(0, top), 1));
	}
	return out;
};

const downward = (run: Stitch[], low: Low): Stitch[] => {
	const middle = ([ax, ay, bx, by]: Stitch) => low(ax + bx, ay + by);
	const down = middle(last(run)) < middle(run[0]) ? [...run].reverse() : run;
	const [ax, ay, bx, by] = last(down);
	return low(bx, by) < low(ax, ay) ? down.map(([sx, sy, ex, ey]): Stitch => [ex, ey, sx, sy]) : down;
};

function* cover(cloth: Cloth, strokes: Stroke[], closing: Stroke | null, low: Low): Slices<Column[]> {
	const columns: Column[] = [];
	for (const stroke of strokes) {
		const run = column(cloth, stroke, stroke === closing ? COVERED : TAKEN);
		if (run.length > 0) columns.unshift({ stroke, run: downward(run, low) });
		yield;
	}
	return columns.sort((a, b) => Number(a.stroke === closing) - Number(b.stroke === closing));
}

const endsLowest = (columns: Column[], low: Low) => {
	const end = ({ run }: Column) => low(last(run)[2], last(run)[3]);
	return columns.reduce<Column | null>((best, one) => (best && end(best) >= end(one) ? best : one), null)?.stroke ?? null;
};

export function* satin(tile: Tile, pitch: number, side: number, hangs: boolean): Slices<{ runs: Stitch[][]; taken: Uint8Array }> {
	const deep = yield* depth(tile);
	yield;
	const solid = yield* thin(tile);
	const { branches, dots } = bones(tile, solid, deep);
	yield;
	const low: Low = (x, y) => y + 0.35 * side * x;
	const lowest = ({ x, y }: Rail) => x.reduce((best, _, i) => (low(x[i], y[i]) > low(x[best], y[best]) ? i : best), 0);
	const strokes: Stroke[] = [];
	for (const path of join(branches, dots)) {
		const laid = rail(tile, deep, path);
		const line = laid.closed ? startAt(laid, lowest(laid)) : laid;
		strokes.push({ path, line, weight: line.x.length + (!line.closed && straightness(line) > STRAIGHT ? 1e5 : 0) });
		yield;
	}
	const ordered = topFirst(strokes);
	const fresh = (): Cloth => ({ tile, taken: new Uint8Array(tile.ink.length), pitch });
	let cloth = fresh();
	let columns = yield* cover(cloth, ordered, null, low);
	if (hangs) {
		const closing = endsLowest(columns, low);
		cloth = fresh();
		columns = yield* cover(cloth, ordered, closing, low);
	}
	return { runs: columns.map(({ run }) => run), taken: cloth.taken };
}
