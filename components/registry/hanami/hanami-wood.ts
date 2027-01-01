import {
	NODE,
	TAU,
	clamp,
	dice,
	BLOSSOM_STRIDE,
	dress,
	growStems,
	mix,
	noise,
	setBuds,
	setLeaves,
	shadeGrid,
	skyAt,
	smooth,
	sunAt,
	trunkRadius,
	trunkX,
	trunkZ,
	type Shade,
	type Stem,
	type Vector,
} from "./hanami-tree";

export interface Tree {
	bark: Float32Array<ArrayBuffer>;
	triangles: Uint32Array<ArrayBuffer>;
	thick: number;
	crown: ArrayBuffer;
	clusters: number;
	sprigs: number;
	shade: Shade;
}

export const BARK_STRIDE = 32;
const ROUND_FROM = 0.024;
const KNOTTY_FROM = 0.045;
const STOUT_FROM = 0.1;
const SKIN_TILE = 0.34;

const sidesFor = (radius: number) => (radius > STOUT_FROM ? 15 : radius >= KNOTTY_FROM ? 10 : radius > ROUND_FROM ? 6 : 1);

interface Spot {
	x: number;
	y: number;
	z: number;
	nx: number;
	ny: number;
	nz: number;
	radius: number;
	flex: number;
	u: number;
	v: number;
	sun: number;
	sky: number;
	old: number;
	side: number;
}

class Sheath {
	readonly spot: Spot = { x: 0, y: 0, z: 0, nx: 0, ny: 0, nz: 0, radius: 0, flex: 0, u: 0, v: 0, sun: 0, sky: 0, old: 0, side: 0 };
	private readonly floats: Float32Array<ArrayBuffer>;
	private readonly bytes: Uint8Array;
	private readonly signs: Int8Array;
	private readonly triangles: Uint32Array<ArrayBuffer>;
	points = 0;
	corners = 0;

	constructor(points: number, corners: number) {
		const buffer = new ArrayBuffer(points * BARK_STRIDE);
		this.floats = new Float32Array(buffer);
		this.bytes = new Uint8Array(buffer);
		this.signs = new Int8Array(buffer);
		this.triangles = new Uint32Array(corners);
	}

	cut() {
		return { bark: this.floats.subarray(0, this.points * (BARK_STRIDE / 4)), triangles: this.triangles.subarray(0, this.corners) };
	}

	add() {
		const { spot, floats, bytes, signs } = this;
		const f = this.points * (BARK_STRIDE / 4);
		const b = this.points * BARK_STRIDE;
		floats[f] = spot.x;
		floats[f + 1] = spot.y;
		floats[f + 2] = spot.z;
		floats[f + 3] = spot.radius;
		signs[b + 16] = spot.nx * 127;
		signs[b + 17] = spot.ny * 127;
		signs[b + 18] = spot.nz * 127;
		signs[b + 19] = spot.flex * 127;
		floats[f + 5] = spot.u;
		floats[f + 6] = spot.v;
		bytes[b + 28] = spot.sun * 255;
		bytes[b + 29] = spot.sky * 255;
		bytes[b + 30] = spot.old * 255;
		bytes[b + 31] = spot.side * 255;
		this.points++;
	}

	join(ring: number, sides: number) {
		for (let k = 0; k < sides; k++) {
			const a = ring + k;
			const b = a + sides + 1;
			this.triangles.set([a, b, a + 1, a + 1, b, b + 1], this.corners);
			this.corners += 6;
		}
	}
}

const MELT = 0.05;
const MOST_MELT = 0.15;
const SEAM = 0.008;
const TRUNK_TOP = 2.145;

interface Stretch {
	nodes: Float32Array;
	from: number;
	to: number;
}

interface Joint {
	kin: Stretch[];
	trunk: boolean;
	melt: number;
}

const startsNear = ({ nodes, inside }: Stem, x: number, y: number, z: number) => Math.hypot(nodes[0] - x, nodes[1] - y, nodes[2] - z) < 0.3 + 2.2 * inside;

function stretchOf({ nodes, count }: Stem, x: number, y: number, z: number): Stretch {
	let closest = 0;
	let least = Infinity;
	for (let i = 0; i < count; i++) {
		const far = Math.hypot(nodes[i * NODE] - x, nodes[i * NODE + 1] - y, nodes[i * NODE + 2] - z);
		if (far >= least) continue;
		least = far;
		closest = i;
	}
	return { nodes, from: Math.max(closest - 4, 0) * NODE, to: Math.min(closest + 4, count - 1) * NODE };
}

function relativesOf(stem: Stem | null, knotty: Stem[]) {
	if (stem && stem.radius < KNOTTY_FROM) return stem.parent && stem.parent.radius > ROUND_FROM ? [stem.parent] : [];
	return knotty.filter((other) => other !== stem && (other.parent === stem || (stem !== null && (other === stem.parent || other.parent === stem.parent))));
}

function jointAt(stem: Stem | null, relatives: Stem[], x: number, y: number, z: number): Joint {
	const atOwnStart = stem !== null && startsNear(stem, x, y, z);
	const kin = relatives.filter((other) => (atOwnStart || other.parent === stem) && (other === stem?.parent || startsNear(other, x, y, z)));
	return { kin: kin.map((other) => stretchOf(other, x, y, z)), trunk: atOwnStart && stem.parent === null, melt: Math.min(MELT, stem ? stem.radius * 0.6 : MELT) };
}

const union = { melt: MELT, weight: 0, x: 0, y: 0, z: 0, radius: 0 };

function addFlesh(outside: number, nx: number, ny: number, nz: number, radius: number) {
	const weight = Math.exp(-outside / union.melt);
	union.weight += weight;
	union.x += weight * nx;
	union.y += weight * ny;
	union.z += weight * nz;
	union.radius += weight * radius;
}

function addStretch({ nodes, from, to }: Stretch, x: number, y: number, z: number) {
	let outside = Infinity;
	let radius = 0;
	let ox = 0;
	let oy = 0;
	let oz = 0;
	for (let i = from; i < to; i += NODE) {
		const dx = nodes[i + NODE] - nodes[i];
		const dy = nodes[i + NODE + 1] - nodes[i + 1];
		const dz = nodes[i + NODE + 2] - nodes[i + 2];
		const t = clamp(((x - nodes[i]) * dx + (y - nodes[i + 1]) * dy + (z - nodes[i + 2]) * dz) / (dx * dx + dy * dy + dz * dz), 0, 1);
		const px = x - nodes[i] - dx * t;
		const py = y - nodes[i + 1] - dy * t;
		const pz = z - nodes[i + 2] - dz * t;
		const thick = mix(nodes[i + 3], nodes[i + NODE + 3], t);
		const far = Math.sqrt(px * px + py * py + pz * pz) - thick;
		if (far >= outside) continue;
		outside = far;
		radius = thick;
		ox = px;
		oy = py;
		oz = pz;
	}
	const long = Math.max(outside + radius, 1e-5);
	addFlesh(outside, ox / long, oy / long, oz / long, radius);
}

const onTrunk: Vector = [0, 0, 0];

function addTrunk(x: number, y: number, z: number) {
	const height = clamp(y, 0, TRUNK_TOP);
	const dx = x - trunkX(height);
	const dz = z - trunkZ(height);
	const across = Math.max(Math.hypot(dx, dz), 1e-5);
	const radius = trunkPoint(Math.atan2(dz, dx), height, onTrunk);
	const slope = (trunkRadius(height + 0.02) - trunkRadius(height)) / 0.02;
	const above = y - height;
	const steep = Math.hypot(1, slope);
	const outside = above > 0 ? Math.hypot(Math.max(across - radius, 0), above) : (across - radius) / steep;
	addFlesh(outside, dx / across / steep, -slope / steep, dz / across / steep, trunkRadius(1));
}

function meltInto(spot: Spot, { kin, trunk, melt }: Joint) {
	const { x, y, z, nx, ny, nz, radius } = spot;
	union.melt = melt;
	let out = 0;
	let own = 1;
	for (let turn = 0; turn < 4; turn++) {
		union.weight = union.x = union.y = union.z = union.radius = 0;
		addFlesh(out, nx, ny, nz, radius);
		own = union.weight;
		const px = x + nx * out;
		const py = y + ny * out;
		const pz = z + nz * out;
		for (const stretch of kin) addStretch(stretch, px, py, pz);
		if (trunk) addTrunk(px, py, pz);
		out = clamp(out + melt * Math.log(union.weight), 0, MOST_MELT);
	}
	out -= SEAM * (1 - own / union.weight);
	const long = Math.hypot(union.x, union.y, union.z) || 1;
	spot.x += nx * out;
	spot.y += ny * out;
	spot.z += nz * out;
	spot.nx = union.x / long;
	spot.ny = union.y / long;
	spot.nz = union.z / long;
	spot.radius = union.radius / union.weight;
	spot.sky *= clamp(1.7 * (nx * spot.nx + ny * spot.ny + nz * spot.nz) - 0.7, 0.25, 1);
}

const knots = (x: number, y: number, z: number) =>
	0.26 * noise(x * 3.1, y * 3.1, z * 3.1) + 0.14 * noise(x * 8.3 + 5, y * 8.3, z * 8.3 + 9) + 0.34 * smooth(0.66, 0.95, noise(x * 2.3 + 21, y * 2.3 + 4, z * 2.3 + 13));

function gnarl(spot: Spot) {
	const { x, y, z, nx, ny, nz, radius } = spot;
	const e = 0.012;
	const here = knots(x, y, z);
	const sx = (knots(x + e, y, z) - here) / e;
	const sy = (knots(x, y + e, z) - here) / e;
	const sz = (knots(x, y, z + e) - here) / e;
	const across = nx * sx + ny * sy + nz * sz;
	const mx = nx - radius * (sx - across * nx);
	const my = ny - radius * (sy - across * ny);
	const mz = nz - radius * (sz - across * nz);
	const long = Math.hypot(mx, my, mz) || 1;
	const out = radius * (here - 0.22);
	spot.x += nx * out;
	spot.y += ny * out;
	spot.z += nz * out;
	spot.nx = mx / long;
	spot.ny = my / long;
	spot.nz = mz / long;
}

function smoothOut(stem: Stem) {
	const { nodes, count } = stem;
	const finer = new Float32Array((count * 2 - 1) * NODE);
	const read = (i: number, k: number) => nodes[clamp(i, 0, count - 1) * NODE + k];
	for (let i = 0; i < count; i++) {
		for (let k = 0; k < NODE; k++) {
			finer[2 * i * NODE + k] = read(i, k);
			if (i === count - 1) continue;
			const halfway = (read(i, k) + read(i + 1, k)) / 2;
			const bulge = k < 3 && i > 0 && i < count - 2 ? (read(i, k) + read(i + 1, k) - read(i - 1, k) - read(i + 2, k)) / 16 : 0;
			finer[(2 * i + 1) * NODE + k] = halfway + bulge;
		}
	}
	stem.nodes = finer;
	stem.count = count * 2 - 1;
}

type Axis = { x: number; y: number; z: number };

const ahead: Axis = { x: 0, y: 0, z: 0 };

function headOn({ nodes, count }: Stem, i: number) {
	const next = Math.min(i + 1, count - 1) * NODE;
	const last = Math.max(i - 1, 0) * NODE;
	const dx = nodes[next] - nodes[last];
	const dy = nodes[next + 1] - nodes[last + 1];
	const dz = nodes[next + 2] - nodes[last + 2];
	const long = Math.hypot(dx, dy, dz) || 1;
	ahead.x = dx / long;
	ahead.y = dy / long;
	ahead.z = dz / long;
}

function turnFrame(frame: Axis) {
	const lean = frame.x * ahead.x + frame.y * ahead.y + frame.z * ahead.z;
	frame.x -= lean * ahead.x;
	frame.y -= lean * ahead.y;
	frame.z -= lean * ahead.z;
	const long = Math.hypot(frame.x, frame.y, frame.z) || 1;
	frame.x /= long;
	frame.y /= long;
	frame.z /= long;
}

type Lighting = { shade: Shade; sun: Vector };

const light = (spot: Spot, { shade, sun }: Lighting, x: number, y: number, z: number, radius: number) => {
	spot.sun = sunAt(shade, sun, x, y, z, radius > KNOTTY_FROM ? 0.35 + radius : 0.14);
	spot.sky = skyAt(shade, x, y, z);
};

function wrapTwig(sheath: Sheath, stem: Stem, lighting: Lighting) {
	const { nodes, count } = stem;
	const { spot } = sheath;
	spot.old = 0;
	let along = 0;
	for (let i = 0; i < count; i++) {
		const n = i * NODE;
		headOn(stem, i);
		if (i > 0) along += Math.hypot(nodes[n] - nodes[n - NODE], nodes[n + 1] - nodes[n - NODE + 1], nodes[n + 2] - nodes[n - NODE + 2]);
		if (i % 2 === 0) light(spot, lighting, nodes[n], nodes[n + 1], nodes[n + 2], 0);
		spot.x = nodes[n];
		spot.y = nodes[n + 1];
		spot.z = nodes[n + 2];
		spot.radius = nodes[n + 3];
		spot.flex = nodes[n + 4];
		spot.nx = ahead.x;
		spot.ny = ahead.y;
		spot.nz = ahead.z;
		spot.v = along / SKIN_TILE;
		for (let k = 0; k < 2; k++) {
			spot.u = k / 2;
			spot.side = 0.5 + 0.5 * k;
			sheath.add();
		}
		if (i > 0) sheath.join(sheath.points - 4, 1);
	}
}

function* wrapStem(sheath: Sheath, stem: Stem, lighting: Lighting, knotty: Stem[]): Generator<void, void> {
	const { nodes, count, radius } = stem;
	const { spot } = sheath;
	const sides = sidesFor(radius);
	const isKnotty = radius >= KNOTTY_FROM;
	const relatives = relativesOf(stem, knotty);
	const repeats = Math.max(Math.round((TAU * radius) / SKIN_TILE), 1);
	const frame: Axis = { x: 0.31, y: 0.87, z: 0.39 };
	let along = 0;
	let sunny = -1;
	spot.side = 0;
	for (let i = 0; i < count; i++) {
		const n = i * NODE;
		const x = nodes[n];
		const y = nodes[n + 1];
		const z = nodes[n + 2];
		const thick = nodes[n + 3];
		if (i > 0) along += Math.hypot(x - nodes[n - NODE], y - nodes[n - NODE + 1], z - nodes[n - NODE + 2]);
		const joint = jointAt(stem, relatives, x, y, z);
		const melts = joint.trunk || joint.kin.length > 0;
		if (isKnotty && !melts && radius < STOUT_FROM && i % 2 === 1) continue;
		headOn(stem, i);
		turnFrame(frame);
		light(spot, lighting, x, y, z, thick);
		sunny = sunny < 0 ? spot.sun : mix(sunny, spot.sun, 0.4);
		spot.sun = sunny;
		const open = spot.sky;
		spot.flex = nodes[n + 4];
		spot.v = along / SKIN_TILE;
		for (let k = 0; k <= sides; k++) {
			const angle = (k / sides) * TAU;
			const c = Math.cos(angle);
			const s = Math.sin(angle);
			spot.nx = c * frame.x + s * (frame.y * ahead.z - frame.z * ahead.y);
			spot.ny = c * frame.y + s * (frame.z * ahead.x - frame.x * ahead.z);
			spot.nz = c * frame.z + s * (frame.x * ahead.y - frame.y * ahead.x);
			spot.x = x + spot.nx * thick;
			spot.y = y + spot.ny * thick;
			spot.z = z + spot.nz * thick;
			spot.radius = thick;
			spot.sky = open;
			spot.u = (k / sides) * repeats;
			if (melts) meltInto(spot, joint);
			spot.old = Math.max(smooth(0.05, 0.19, spot.radius), smooth(0.7, 0.3, spot.y));
			if (isKnotty) gnarl(spot);
			sheath.add();
		}
		if (i > 0) sheath.join(sheath.points - 2 * (sides + 1), sides);
		if (isKnotty && i % 3 === 0) yield;
	}
}

const TRUNK_SIDES = 36;
const TRUNK_RINGS = 34;

function trunkPoint(angle: number, height: number, into: Vector) {
	const c = Math.cos(angle);
	const s = Math.sin(angle);
	const foot = Math.exp(-height / 0.2);
	const buttress = 0.5 + 0.5 * Math.cos(angle * 5 + 0.7 + 0.8 * Math.sin(angle * 2));
	const ribs = 0.03 * Math.sin(angle * 5 + height * 1.7 + 0.7) + 0.02 * Math.sin(angle * 9 - height * 2.6);
	const burl = 0.09 * smooth(0.55, 0.9, noise(c * 1.9 + 7, height * 2.1 + 3, s * 1.9 + 5));
	const grain = 0.035 * (noise(c * 6 + 1, height * 3.4, s * 6 + 9) - 0.5);
	const radius = trunkRadius(height) * (1 + ribs) + foot * (0.12 + 0.3 * buttress * buttress) + (burl + grain) * smooth(TRUNK_TOP, 1.9, height);
	into[0] = trunkX(height) + c * radius;
	into[1] = height;
	into[2] = trunkZ(height) + s * radius;
	return radius;
}

function* wrapTrunk(sheath: Sheath, lighting: Lighting, knotty: Stem[]): Generator<void, void> {
	const { spot } = sheath;
	const relatives = relativesOf(null, knotty);
	const here: Vector = [0, 0, 0];
	const round: Vector = [0, 0, 0];
	const above: Vector = [0, 0, 0];
	spot.flex = 0;
	spot.side = 0;
	for (let i = 0; i <= TRUNK_RINGS; i++) {
		const height = mix(-0.12, TRUNK_TOP, Math.pow(i / TRUNK_RINGS, 1.2));
		const joint = jointAt(null, relatives, trunkX(height), height, trunkZ(height));
		light(spot, lighting, trunkX(height), height, trunkZ(height), trunkRadius(1));
		const open = spot.sky;
		spot.v = height / SKIN_TILE;
		spot.old = 1;
		for (let k = 0; k <= TRUNK_SIDES; k++) {
			const angle = (k / TRUNK_SIDES) * TAU;
			trunkPoint(angle, height, here);
			trunkPoint(angle + 0.02, height, round);
			trunkPoint(angle, height + 0.02, above);
			const ax = round[0] - here[0];
			const az = round[2] - here[2];
			const bx = above[0] - here[0];
			const by = above[1] - here[1];
			const bz = above[2] - here[2];
			const long = Math.hypot(by * az, bz * ax - bx * az, by * ax) || 1;
			spot.nx = (by * az) / long;
			spot.ny = (bz * ax - bx * az) / long;
			spot.nz = (-by * ax) / long;
			spot.x = here[0];
			spot.y = height;
			spot.z = here[2];
			spot.radius = trunkRadius(1);
			spot.sky = open;
			spot.u = (k / TRUNK_SIDES) * 6;
			if (joint.kin.length > 0) meltInto(spot, joint);
			gnarl(spot);
			sheath.add();
		}
		if (i > 0) sheath.join(sheath.points - 2 * (TRUNK_SIDES + 1), TRUNK_SIDES);
		yield;
	}
}

const ROOTS = 8;

function growRoot(index: number, seed: number): Stem {
	const roll = dice(seed * 31 + 9 + index * 57);
	const turn = ((index + mix(-0.22, 0.22, roll())) / ROOTS) * TAU + 0.5;
	const length = mix(0.95, 1.7, roll() * roll());
	const count = 12;
	const nodes = new Float32Array(count * NODE);
	const sway = roll() * TAU;
	const radius = mix(0.075, 0.13, roll());
	const wave = mix(4, 8, roll());
	for (let i = 0; i < count; i++) {
		const t = i / (count - 1);
		const far = 0.24 + t * length;
		const bend = turn + 0.42 * Math.sin(t * 2.4 + sway) * t;
		nodes[i * NODE] = Math.cos(bend) * far;
		nodes[i * NODE + 1] = 0.1 * Math.exp(-t * 5) - 0.012 - 0.11 * t * t + 0.024 * Math.sin(t * wave + sway) * (1 - t);
		nodes[i * NODE + 2] = Math.sin(bend) * far;
		nodes[i * NODE + 3] = radius * mix(1, 0.4, Math.sqrt(t));
	}
	return { level: 0, parent: null, x: 0, y: 0, z: 0, turn, bend: 0, rise: 0, climb: 0, tip: 0, length, radius, flex: 0, splits: 0, inside: 0.5, flare: 0, from: 0, nodes, count };
}

export function* growTree(seed: number, sun: Vector): Generator<void, Tree> {
	const stems = yield* growStems(seed);
	const buds = yield* setBuds(stems, seed);
	const leaves = yield* setLeaves(stems, seed);
	yield;
	const shade = yield* shadeGrid(buds, stems);
	yield;
	const crown = new ArrayBuffer((buds.count + leaves.count) * BLOSSOM_STRIDE);
	yield* dress(buds, crown, 0, shade, sun, seed);
	yield* dress(leaves, crown, buds.count, shade, sun, seed);
	yield;
	const roots = Array.from({ length: ROOTS }, (_, i) => growRoot(i, seed));
	const wood = [...roots, ...stems].sort((a, b) => b.radius - a.radius);
	yield;
	const knotty = wood.filter(({ radius }) => radius >= KNOTTY_FROM);
	knotty.forEach(smoothOut);
	yield;
	let points = (TRUNK_RINGS + 1) * (TRUNK_SIDES + 1);
	let corners = TRUNK_RINGS * TRUNK_SIDES * 6;
	for (const { radius, count } of wood) {
		const sides = sidesFor(radius);
		points += count * (sides + 1);
		corners += (count - 1) * sides * 6;
	}
	yield;
	const sheath = new Sheath(points, corners);
	const lighting = { shade, sun };
	yield* wrapTrunk(sheath, lighting, knotty);
	let thick = 0;
	let wrapped = 0;
	for (const stem of wood) {
		if (stem.radius > ROUND_FROM) {
			yield* wrapStem(sheath, stem, lighting, knotty);
			thick = sheath.corners;
		} else wrapTwig(sheath, stem, lighting);
		if (++wrapped % 60 === 0) yield;
	}
	return { ...sheath.cut(), thick, crown, clusters: buds.count, sprigs: leaves.count, shade };
}
