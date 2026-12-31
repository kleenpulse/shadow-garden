const NODES = 26;
const CUTS = 3;
export const STEP = 1 / 120;
export const POINTS = (NODES - 2) * CUTS + 2;

const LAST = NODES - 1;
const PASSES = 14;
const GRAVITY = 4400;
const GRIP = 0.066;
const FLOOR_GRIP = 0.6;
const SHARES = (() => {
	const wide = Array.from({ length: LAST }, (_, i) => 0.34 + 0.66 * Math.min(1, Math.min(i, LAST - 1 - i) / 6));
	const sum = wide.reduce((total, share) => total + share, 0);
	return wide.map((share) => share / sum);
})();
const ALONG = SHARES.reduce((sums, share) => [...sums, sums[sums.length - 1] + share], [0]);

export interface End {
	x: number;
	y: number;
	z: number;
	ax: number;
	ay: number;
	az: number;
}

export interface Rope {
	at: Float32Array;
	was: Float32Array;
	from: Float32Array;
	seen: Float32Array;
	curve: Float32Array;
	run: Float32Array;
	length: number;
	speed: number;
	damping: number;
	floor: number;
}

export const makeRope = (): Rope => ({
	at: new Float32Array(NODES * 3),
	was: new Float32Array(NODES * 3),
	from: new Float32Array(NODES * 3),
	seen: new Float32Array(NODES * 3),
	curve: new Float32Array(POINTS * 3),
	run: new Float32Array(POINTS),
	length: 1,
	speed: 0,
	damping: 0,
	floor: 0,
});

export const hang = (span: number, droop: number) => {
	if (droop < 0.5) return span;
	const rise = 4 * droop;
	if (span < 1) return rise / 2;
	return Math.sqrt(span * span + rise * rise) / 2 + ((span * span) / (2 * rise)) * Math.asinh(rise / span);
};

const place = (rope: Rope, node: number, x: number, y: number, z: number) => {
	const k = node * 3;
	rope.at[k] = rope.was[k] = x;
	rope.at[k + 1] = rope.was[k + 1] = y;
	rope.at[k + 2] = rope.was[k + 2] = z;
};

const pin = (rope: Rope, end: End, node: number, next: number) => {
	const link = rope.length * SHARES[0];
	place(rope, node, end.x, end.y, end.z);
	place(rope, next, end.x + end.ax * link, end.y + end.ay * link, end.z + end.az * link);
};

export function layRope(rope: Rope, a: End, b: End) {
	const span = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
	const sag = Math.sqrt(0.375 * span * Math.max(0, rope.length - span));
	const level = span > 1 ? Math.abs(b.x - a.x) / span : 1;
	for (let i = 0; i < NODES; i++) {
		const t = ALONG[i];
		const belly = 4 * t * (1 - t) * sag;
		place(rope, i, a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t + belly * level, a.z + (b.z - a.z) * t + belly * (1.1 - level));
	}
	rope.from.set(rope.at);
}

export function moveRope(rope: Rope, from: [End, End], to: [End, End]) {
	for (let i = 0; i < NODES; i++) {
		const t = ALONG[i];
		const k = i * 3;
		const dx = (to[0].x - from[0].x) * (1 - t) + (to[1].x - from[1].x) * t;
		const dy = (to[0].y - from[0].y) * (1 - t) + (to[1].y - from[1].y) * t;
		for (const points of [rope.at, rope.was, rope.from]) {
			points[k] += dx;
			points[k + 1] += dy;
		}
	}
}

export function flipRope({ at, was, from }: Rope) {
	for (const points of [at, was, from])
		for (let i = 0; i < NODES >> 1; i++)
			for (let axis = 0; axis < 3; axis++) {
				const p = i * 3 + axis;
				const q = (LAST - i) * 3 + axis;
				[points[p], points[q]] = [points[q], points[p]];
			}
}

export function nudgeRope({ was }: Rope, push: number) {
	for (let i = 2; i < LAST - 1; i++) {
		const lift = Math.sin(ALONG[i] * Math.PI);
		was[i * 3] -= push * lift;
		was[i * 3 + 1] += push * lift * 0.5;
		was[i * 3 + 2] -= push * lift * 0.6;
	}
}

export function seeRope({ at, from, seen }: Rope, share: number, a: End, b: End | null) {
	const end = LAST * 3;
	for (let k = 0; k < seen.length; k++) seen[k] = from[k] + (at[k] - from[k]) * share;
	const ax = a.x - seen[0];
	const ay = a.y - seen[1];
	const az = a.z - seen[2];
	const bx = b ? b.x - seen[end] : 0;
	const by = b ? b.y - seen[end + 1] : 0;
	const bz = b ? b.z - seen[end + 2] : 0;
	for (let i = 0; i < NODES; i++) {
		const t = ALONG[i];
		const k = i * 3;
		seen[k] += ax * (1 - t) + bx * t;
		seen[k + 1] += ay * (1 - t) + by * t;
		seen[k + 2] += az * (1 - t) + bz * t;
	}
}

export function traceRope({ seen, curve, run }: Rope) {
	for (let axis = 0; axis < 3; axis++) {
		curve[axis] = seen[axis];
		curve[(POINTS - 1) * 3 + axis] = seen[LAST * 3 + axis];
		for (let i = 1; i < LAST; i++) {
			const k = i * 3 + axis;
			const from = (seen[k - 3] + seen[k]) / 2;
			const to = (seen[k] + seen[k + 3]) / 2;
			for (let cut = 0; cut < CUTS; cut++) {
				const t = (cut + 0.5) / CUTS;
				curve[((i - 1) * CUTS + cut + 1) * 3 + axis] = (1 - t) * (1 - t) * from + 2 * t * (1 - t) * seen[k] + t * t * to;
			}
		}
	}
	for (let i = 1; i < POINTS; i++) {
		const k = i * 3;
		const dx = curve[k] - curve[k - 3];
		const dy = curve[k + 1] - curve[k - 2];
		const dz = curve[k + 2] - curve[k - 1];
		run[i] = run[i - 1] + Math.sqrt(dx * dx + dy * dy + dz * dz);
	}
}

export function swingRope(rope: Rope, a: End, b: End | null) {
	const { at, was, from, damping, floor } = rope;
	const keep = Math.exp(-damping * STEP);
	const fall = GRAVITY * STEP * STEP;
	const free = b ? NODES - 2 : NODES;
	let fastest = 0;

	from.set(at);
	for (let i = 2; i < free; i++) {
		const k = i * 3;
		const vx = (at[k] - was[k]) * keep;
		const vy = (at[k + 1] - was[k + 1]) * keep;
		const vz = (at[k + 2] - was[k + 2]) * keep;
		was[k] = at[k];
		was[k + 1] = at[k + 1];
		was[k + 2] = at[k + 2];
		at[k] += vx;
		at[k + 1] += vy + fall;
		at[k + 2] += vz;
	}
	pin(rope, a, 0, 1);
	if (b) pin(rope, b, LAST, LAST - 1);

	for (let pass = 0; pass < PASSES; pass++) {
		for (let n = 1; n < LAST; n++) {
			const i = pass % 2 ? LAST - n : n;
			const k = i * 3;
			const back = SHARES[i] / (SHARES[i - 1] + SHARES[i]);
			const isFree = i >= 2 && i < free;
			const isBackFree = i > 2 && i <= free;
			const isAheadFree = i > 0 && i + 1 < free;
			for (let axis = 0; axis < 3; axis++) {
				const off = (at[k - 3 + axis] * back + at[k + 3 + axis] * (1 - back) - at[k + axis]) * GRIP;
				if (isFree) at[k + axis] += off;
				if (isBackFree) at[k - 3 + axis] -= off * back;
				if (isAheadFree) at[k + 3 + axis] -= off * (1 - back);
			}
		}
		for (let n = 1; n < LAST; n++) {
			const i = pass % 2 ? LAST - n : n;
			const p = i * 3;
			const q = p + 3;
			const isHeldHere = i < 2 || i >= free;
			const isHeldThere = i + 1 >= free;
			if (isHeldHere && isHeldThere) continue;
			const link = rope.length * SHARES[i];
			const dx = at[q] - at[p];
			const dy = at[q + 1] - at[p + 1];
			const dz = at[q + 2] - at[p + 2];
			const now = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
			const pull = (now - link) / now;
			const here = isHeldHere ? 0 : isHeldThere ? 1 : 0.5;
			const there = isHeldThere ? 0 : isHeldHere ? 1 : 0.5;
			at[p] += dx * pull * here;
			at[p + 1] += dy * pull * here;
			at[p + 2] += dz * pull * here;
			at[q] -= dx * pull * there;
			at[q + 1] -= dy * pull * there;
			at[q + 2] -= dz * pull * there;
		}
	}

	for (let i = 2; i < free; i++) {
		const k = i * 3;
		if (at[k + 2] < floor) {
			at[k + 2] = floor;
			was[k] += (at[k] - was[k]) * FLOOR_GRIP;
			was[k + 1] += (at[k + 1] - was[k + 1]) * FLOOR_GRIP;
			was[k + 2] = floor;
		}
		const speed = Math.abs(at[k] - was[k]) + Math.abs(at[k + 1] - was[k + 1]) + Math.abs(at[k + 2] - was[k + 2]);
		if (speed > fastest) fastest = speed;
	}
	rope.speed = fastest / STEP;
}
