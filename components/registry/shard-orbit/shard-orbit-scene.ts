import type { Metrics } from "@/hooks/use-animation-loop";
import { BANDS, BEAM_ACROSS, BEAM_DOWN, BLUR, FOCAL, PHANTOM_SCALE, RING_ROLL, SHADERS, SHARDS_MOST, TILE, TILES_ACROSS, TILES_DOWN, WIDEST_EDGE } from "./shard-orbit-shaders";

export type ShardFormation = "halo" | "helix" | "monolith";
export type Light = [number, number, number];

export interface Look {
	formation: ShardFormation;
	count: number;
	stone: Light;
	lamp: Light;
	rim: Light;
	room: Light;
	orbitRadius: number;
	spread: number;
	beltSpeed: number;
	ringSpeed: number;
	tumbleSpeed: number;
	corePulse: number;
	glow: number;
	dispersion: number;
	inclusions: number;
	zoom: number;
	autoSpin: boolean;
	still: boolean;
}

export interface Framing {
	distance: number;
	right: number;
	up: number;
}

export interface Scene {
	gl: WebGL2RenderingContext;
	state(): "compiling" | "ready" | "failed";
	resize(metrics: Metrics): void;
	show(look: Look): void;
	finish(): void;
	grab(): void;
	turn(yaw: number, pitch: number): void;
	release(thrown: boolean): void;
	undo(): void;
	nudge(yaw: number, pitch: number): void;
	aim(x: number, y: number): void;
	fire(): void;
	draw(dt: number): boolean;
	dispose(): void;
}

const TAU = Math.PI * 2;
const DEGREE = Math.PI / 180;
const CAMERA_PITCH = 15 * DEGREE;
const CAMERA_SIN = Math.sin(CAMERA_PITCH);
const CAMERA_COS = Math.cos(CAMERA_PITCH);
const CAMERA_DISTANCE = 6.4;
const CLOSEST_ZOOM = 0.75;
const BESIDE_WORDS = 0.34;
const TABLE_HEIGHT = -1.45;
const LAMP_TURN = Math.atan2(-0.4, -0.26);
const LAMP_RISE = Math.asin(0.88);
const BOX_AHEAD = 1.4469;
const BOX_BELOW = 0.0259;
const BOX_STEP = 2e-4;
const STONE_ROLL = -8 * DEGREE;
const STONE_PITCH = 5 * DEGREE;
const START_YAW = 1;
const TIP_MOST = 1.05;
const FASTEST_THROW = 7;
const FASTEST_BY_KEY = 3.5;
const FASTEST_TIP = 2.4;
const LAMP_PACE = 6;
const LAPS_AHEAD = 1.5;
const HEART = [0.08, -0.16, 0.05];
const RING_COS = Math.cos(RING_ROLL);
const RING_SIN = Math.sin(RING_ROLL);
const PHANTOM_FOOT = -0.5;
const DUST_PER_SHARD = 9;
const FALLEN_DUST = 6000;
const PIXELS_MOST = 5.5e6;
const PIXELS_FEWER = 2.4e6;
const SHARE_FEWEST = 0.45;
const GOOD_FRAME = 0.013;
const SLOW_FRAME = 0.02;
const SLOWEST_FRAME = 0.06;
const QUICK_FRAME = 0.018;
const QUICK_ROUNDS = 4;
const MOST_TRIES = 2;
const FRAMES_TO_JUDGE = 50;
const FRAMES_OF_CHANGE = 10;
const MUCH_LARGER = 1.5;
const ARRIVED = 3;
const LONG_AGO = 99;
const CALM_AFTER = 3;
const BEHIND_ALL = 100;

const smooth = (from: number, to: number, value: number) => {
	const t = Math.min(Math.max((value - from) / (to - from), 0), 1);
	return t * t * (3 - 2 * t);
};
const tip = (pitch: number) => Math.min(Math.max(pitch, -TIP_MOST), TIP_MOST);
const limit = (pace: number, most: number) => pace * (1 + (pace / most) ** 4) ** -0.25;
const point = (to: Float32Array, turn: number, rise: number) => {
	to[0] = Math.sin(turn) * Math.cos(rise);
	to[1] = Math.sin(rise);
	to[2] = Math.cos(turn) * Math.cos(rise);
};

type Slab = { x: number; y: number; z: number; front: number; back: number };
type Corner = { at: number[]; wall: number };

function slab(turn: number, rise: number, front: number, back: number): Slab {
	const flat = Math.cos(rise * DEGREE);
	return { x: Math.cos(turn * DEGREE) * flat, y: Math.sin(rise * DEGREE), z: Math.sin(turn * DEGREE) * flat, front, back };
}

const STONE_SLABS = [
	slab(0, 0, 0.5, 0.52),
	slab(60, 0, 0.55, 0.56),
	slab(120, 0, 0.47, 0.49),
	slab(92, 3, 0.555, 0.585),
	slab(0, 38.2, 0.77, 0.81),
	slab(60, 38.2, 0.88, 0.91),
	slab(120, 38.2, 0.79, 0.8),
	slab(180, 38.2, 0.85, 0.9),
	slab(240, 38.2, 0.76, 0.79),
	slab(300, 38.2, 0.87, 0.87),
	slab(30, 24.4, 0.775, 0.79),
	slab(150, 24.4, 0.77, 0.78),
];

const FAR_OFF = 9;
const SHARD_SLABS = [
	slab(0, 9, 0.228, FAR_OFF),
	slab(118, 12, 0.186, FAR_OFF),
	slab(235, 7, 0.235, FAR_OFF),
	slab(58, 10, 0.31, FAR_OFF),
	slab(30, -52, 0.661, FAR_OFF),
	slab(200, -38, 0.666, FAR_OFF),
	slab(172, 50, 0.652, FAR_OFF),
	slab(300, -14, 0.483, FAR_OFF),
];

const PIN_LIGHTS = [
	[0.62, 0.5, 0.6],
	[-0.5, 0.42, 0.76],
	[0.85, 0.42, -0.32],
];

function packSlabs(slabs: Slab[]) {
	const walls = new Float32Array(slabs.length * 4);
	const middles = new Float32Array(slabs.length);
	slabs.forEach(({ x, y, z, front, back }, i) => {
		const column = (i >> 2) * 16 + (i & 3);
		walls[column] = x;
		walls[column + 4] = y;
		walls[column + 8] = z;
		walls[column + 12] = (front + back) / 2;
		middles[i] = (front - back) / 2;
	});
	return { walls, middles };
}

function cutFaces(slabs: Slab[]) {
	const planes = slabs.flatMap(({ x, y, z, front, back }) => [
		[x, y, z, front],
		[-x, -y, -z, back],
	]);
	const faces = planes.map(([x, y, z, reach], own) => {
		const long = Math.hypot(x, z);
		const side = [z / long, 0, -x / long];
		const rise = [y * side[2], z * side[0] - x * side[2], -y * side[0]];
		const corner = (a: number, b: number): Corner => ({
			at: [x * reach + side[0] * a + rise[0] * b, y * reach + rise[1] * b, z * reach + side[2] * a + rise[2] * b],
			wall: -1,
		});
		let ring = [corner(-9, -9), corner(9, -9), corner(9, 9), corner(-9, 9)];
		planes.forEach((plane, wall) => {
			if (wall === own) return;
			const over = ({ at }: Corner) => at[0] * plane[0] + at[1] * plane[1] + at[2] * plane[2] - plane[3];
			ring = ring.flatMap((here, k) => {
				const next = ring[(k + 1) % ring.length];
				const a = over(here);
				const b = over(next);
				const cut = here.at.map((v, axis) => v + ((next.at[axis] - v) * a) / (a - b));
				if (a <= 0) return b > 0 ? [here, { at: cut, wall }] : [here];
				return b <= 0 ? [{ at: cut, wall: here.wall }] : [];
			});
		});
		return ring;
	});
	return { planes, faces };
}

type Cut = ReturnType<typeof cutFaces>;
let stoneCut: Cut | null = null;
const cutStone = () => (stoneCut ??= cutFaces(STONE_SLABS));

const hullOf = ({ faces }: Cut) => new Float32Array(faces.flatMap((ring) => ring.slice(2).flatMap((corner, k) => [...ring[0].at, ...ring[k + 1].at, ...corner.at])));

const ridgesOf = ({ planes, faces }: Cut) =>
	new Float32Array(
		faces.flatMap((ring, own) =>
			ring.flatMap(({ at, wall }, k) =>
				wall > own ? [...at, ...ring[(k + 1) % ring.length].at, ...planes[own].slice(0, 3), ...planes[wall].slice(0, 3)] : [],
			),
		),
	);

function orient(into: Float32Array, at: number, pose: Float32Array, from: number) {
	const sy = Math.sin(pose[from]);
	const cy = Math.cos(pose[from]);
	const sp = Math.sin(pose[from + 1]);
	const cp = Math.cos(pose[from + 1]);
	const sr = Math.sin(pose[from + 2]);
	const cr = Math.cos(pose[from + 2]);
	into[at] = cr * cy - sr * sp * sy;
	into[at + 1] = sr * cy + cr * sp * sy;
	into[at + 2] = -cp * sy;
	into[at + 4] = -sr * cp;
	into[at + 5] = cr * cp;
	into[at + 6] = sp;
	into[at + 8] = cr * sy + sr * sp * cy;
	into[at + 9] = sr * sy - cr * sp * cy;
	into[at + 10] = cp * cy;
}

export function frameFor(aspect: number, zoom: number): Framing {
	const beside = smooth(0.75, 1.2, aspect);
	const narrow = 1 - smooth(0.7, 0.95, aspect);
	const distance = CAMERA_DISTANCE * Math.max(zoom || 1, CLOSEST_ZOOM) * (1 + 0.4 * narrow);
	return { distance, right: BESIDE_WORDS * beside, up: 0.24 - 0.12 * Math.max(beside, narrow) };
}

export function engraveStone(distance: number) {
	const { planes, faces } = cutStone();
	const turn = new Float32Array(16);
	orient(turn, 0, new Float32Array([START_YAW, STONE_PITCH, STONE_ROLL]), 0);
	const seenAt = (v: number[]) => {
		const [x, y, z] = [0, 1, 2].map((axis) => turn[axis] * v[0] + turn[axis + 4] * v[1] + turn[axis + 8] * v[2]);
		return [x, y * CAMERA_COS - z * CAMERA_SIN, y * CAMERA_SIN + z * CAMERA_COS];
	};
	const outline = (ring: Corner[], scale: number, foot: number) =>
		ring
			.map(({ at }) => {
				const [x, y, near] = seenAt([at[0] * scale, at[1] * scale + foot, at[2] * scale]);
				const share = (100 * FOCAL) / (distance - near);
				return `${(x * share).toFixed(2)},${(-y * share).toFixed(2)}`;
			})
			.join(" ");
	const seen = faces
		.map((ring, i) => {
			const [x, y, near] = seenAt(planes[i]);
			return { ring, front: near * distance > planes[i][3], light: Math.max(0.6 * y - 0.5 * x, 0) };
		})
		.filter(({ ring }) => ring.length > 2);
	return {
		faces: seen.map(({ ring, front, light }) => ({ points: outline(ring, 1, 0), front, light })).sort((a, b) => Number(a.front) - Number(b.front)),
		inner: seen.filter(({ front }) => front).map(({ ring }) => outline(ring, PHANTOM_SCALE, (1 - PHANTOM_SCALE) * PHANTOM_FOOT)),
	};
}

const shapeOf = ({ formation }: Look) => ({ helix: formation === "helix" ? 1 : 0, alone: formation === "monolith" ? 1 : 0 });

const startMotion = (look: Look) => ({
	age: 0,
	untouched: 0,
	held: false,
	yaw: START_YAW,
	pitch: 0,
	yawGoal: START_YAW,
	pitchGoal: 0,
	yawPace: 0,
	pitchPace: 0,
	drift: 0,
	carried: 0,
	lampX: 0,
	lampY: 0,
	lampGoalX: 0,
	lampGoalY: 0,
	lap: 0,
	lapGoal: 0,
	lapPace: 0,
	surge: 0,
	lifted: false,
	belt: 0,
	tumble: 0,
	pulse: 0,
	flicker: 0,
	...shapeOf(look),
});
type Motion = ReturnType<typeof startMotion>;

function settle(m: Motion, look: Look) {
	m.age = LONG_AGO;
	m.yaw = m.yawGoal;
	m.pitch = m.pitchGoal;
	m.lampX = m.lampGoalX;
	m.lampY = m.lampGoalY;
	m.yawPace = 0;
	m.pitchPace = 0;
	m.drift = 0;
	m.lap = 0;
	m.lapGoal = 0;
	m.lapPace = 0;
	m.surge = m.lifted ? 1 : 0;
	Object.assign(m, shapeOf(look));
}

const rides = (lane: number) => 1 - 0.32 * lane;

function advance(m: Motion, shards: Shards, look: Look, dt: number) {
	const idle = look.autoSpin ? 0.12 : 0;
	const lampShare = 1 - Math.exp(-3.2 * dt);
	const lapShare = 1 - Math.exp(-12 * dt);
	const shapeShare = 1 - Math.exp(-1.8 * dt);
	const handShare = 1 - Math.exp(-13 * dt);
	const spinShare = 1 - Math.exp(-1.1 * dt);
	const tipShare = 1 - Math.exp(-2.6 * dt);
	const driftShare = 1 - Math.exp(-2.2 * dt);

	m.age += dt;
	m.untouched += dt;
	m.pulse = (m.pulse + dt * 1.1) % TAU;
	m.flicker = (m.flicker + dt * 2.63) % TAU;
	m.lampX += (m.lampGoalX - m.lampX) * lampShare;
	m.lampY += (m.lampGoalY - m.lampY) * lampShare;
	m.lapPace += (Math.min((m.lapGoal - m.lap) * 2.8, LAMP_PACE) - m.lapPace) * lapShare;
	m.lap += m.lapPace * dt;
	if (m.lap >= TAU) {
		m.lap -= TAU;
		m.lapGoal -= TAU;
	}
	m.surge = smooth(0.6, 5, m.lapPace);
	m.lifted = false;
	m.helix += ((look.formation === "helix" ? 1 : 0) - m.helix) * shapeShare;
	m.alone += ((look.formation === "monolith" ? 1 : 0) - m.alone) * shapeShare;
	if (m.held) {
		m.yawPace = ((m.yawGoal - m.yaw) * handShare) / dt;
		m.pitchPace = ((m.pitchGoal - m.pitch) * handShare) / dt;
	} else {
		m.yawPace += (idle - m.yawPace) * spinShare;
		m.pitchPace -= m.pitchPace * tipShare + (look.autoSpin ? m.pitch * 0.9 * dt : 0);
		m.pitchPace = Math.min(Math.max(m.pitchPace, (-TIP_MOST - m.pitch) * 7), (TIP_MOST - m.pitch) * 7);
	}
	m.yaw += m.yawPace * dt;
	m.pitch = tip(m.pitch + m.pitchPace * dt);
	if (!m.held) {
		m.yawGoal = m.yaw;
		m.pitchGoal = m.pitch;
	}
	m.drift += (m.yawPace - idle - m.drift) * driftShare;

	const carry = m.drift * 0.5;
	const pace = (look.beltSpeed * (look.formation === "halo" ? look.ringSpeed : 1) || 0) + carry;
	const tumble = look.tumbleSpeed || 0;
	if (m.held) m.carried += dt * carry;
	m.belt = (m.belt + dt * pace) % (TAU * 16);
	m.tumble = (m.tumble + dt * 0.21 * tumble) % TAU;
	for (let i = 0; i < SHARDS_MOST; i++) {
		const spun = dt * shards.spinPace[i] * tumble;
		shards.angle[i] = (shards.angle[i] + dt * pace * rides(shards.lane[i])) % TAU;
		shards.pose[i * 3] = (shards.pose[i * 3] + spun) % TAU;
		shards.pose[i * 3 + 1] = (shards.pose[i * 3 + 1] + spun / 2) % TAU;
	}
}

function dice(seed: number) {
	let state = seed;
	return () => {
		state = (state + 0x6d2b79f5) | 0;
		let t = Math.imul(state ^ (state >>> 15), 1 | state);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

function gatherShards() {
	const roll = dice(7);
	const each = (value: (i: number) => number) => Float32Array.from({ length: SHARDS_MOST }, (_, i) => value(i));
	const seat = each((i) => (i * 0.6180339887 + 0.12) % 1);
	return {
		seat,
		angle: each((i) => {
			const even = seat[i] * TAU;
			return even + 0.2 * Math.sin(even * 2 + 1.3) + 0.12 * Math.sin(even * 3);
		}),
		lane: each(() => roll() * 2 - 1),
		lift: each(() => roll() + roll() - 1),
		size: each((i) => 0.06 + 0.15 * ((i * 0.7548776662 + 0.35) % 1) ** 3),
		pose: Float32Array.from({ length: SHARDS_MOST * 3 }, () => roll() * TAU),
		spinPace: each(() => (0.15 + 0.35 * roll()) * (roll() < 0.5 ? -1 : 1)),
		wide: each(() => 0.9 + 0.8 * roll()),
		long: each(() => 0.9 + roll()),
		thick: each(() => 0.5 + 0.7 * roll()),
		grown: each(() => 0),
		x: each(() => 0),
		y: each(() => 0),
		z: each(() => 0),
		depth: each(() => 0),
		rank: each(() => 0),
		order: new Uint8Array(SHARDS_MOST),
		shown: 0,
		sharp: 0,
	};
}
type Shards = ReturnType<typeof gatherShards>;

const STAGE_SIZES = {
	stone: 48,
	stoneMiddle: 12,
	phantomMiddle: 12,
	chip: 32,
	chipMiddle: 8,
	lights: 16,
	lightSize: 4,
	lightPower: 4,
	turn: 16,
	seen: 4,
	mirrored: 4,
	eye: 4,
	up: 4,
	forward: 4,
	lampDir: 4,
	beam: 4,
	across: 4,
	along: 4,
	lamp: 4,
	warm: 4,
	cold: 4,
	room: 4,
	smoke: 4,
	heart: 4,
	heartAt: 4,
	shift: 4,
	shape: 4,
	warmBox: 4,
};
type Slots = Record<keyof typeof STAGE_SIZES, Float32Array>;
const STAGE_LENGTH = 256;
const SHARD_LENGTH = 16;

function layStage() {
	const data = new Float32Array(STAGE_LENGTH + SHARDS_MOST * SHARD_LENGTH);
	const slots = {} as Slots;
	let at = 0;
	for (const [name, size] of Object.entries(STAGE_SIZES)) {
		slots[name as keyof Slots] = data.subarray(at, at + size);
		at += size;
	}
	const stone = packSlabs(STONE_SLABS);
	const chip = packSlabs(SHARD_SLABS);
	slots.stone.set(stone.walls);
	slots.stoneMiddle.set(stone.middles);
	slots.phantomMiddle.set(STONE_SLABS.map(({ y }, i) => stone.middles[i] * PHANTOM_SCALE + (1 - PHANTOM_SCALE) * y * PHANTOM_FOOT));
	slots.chip.set(chip.walls);
	slots.chipMiddle.set(chip.middles);
	PIN_LIGHTS.forEach((light, i) => {
		const long = Math.hypot(...light);
		light.forEach((v, axis) => (slots.lights[axis * 4 + i + 1] = v / long));
	});
	slots.lightSize.set([0.07, 0.045, 0.045, 0.045]);
	slots.up.set([0, CAMERA_COS, -CAMERA_SIN]);
	slots.forward.set([0, -CAMERA_SIN, -CAMERA_COS]);
	slots.heartAt.set(HEART);
	slots.mirrored[3] = 2;
	slots.eye[3] = TABLE_HEIGHT;
	point(slots.warmBox, LAMP_TURN + BOX_AHEAD, LAMP_RISE - BOX_BELOW);
	return { data, slots };
}

function setRoom(slots: Slots, look: Look, width: number, height: number) {
	const { distance, right, up } = frameFor(width / height, look.zoom);
	slots.eye[1] = CAMERA_SIN * distance;
	slots.eye[2] = CAMERA_COS * distance;
	slots.up[3] = width / height;
	slots.forward[3] = 2 / (FOCAL * height);
	slots.lampDir[3] = height;
	slots.beam[3] = distance;
	slots.room[3] = look.inclusions;
	slots.smoke[3] = Math.max(1, height / 900);
	slots.shift[0] = right;
	slots.shift[1] = up;
	slots.shift[2] = look.orbitRadius * 1.5;
	slots.shift[3] = look.spread;
	for (let i = 0; i < 3; i++) {
		slots.cold[i] = look.rim[i] * 9;
		slots.room[i] = look.room[i];
		slots.smoke[i] = -Math.log(Math.max(look.stone[i], 0.004)) * 0.5;
	}
}

function setStage(slots: Slots, shards: Shards, pose: Float32Array, look: Look, m: Motion) {
	const { turn, eye, seen, mirrored, lampDir, lights, lightPower, beam, across, along } = slots;
	const lit = smooth(0.1, 1.9, m.age);
	const breath = 1 + look.corePulse * (0.3 * Math.sin(m.pulse) + 0.06 * Math.sin(m.flicker));
	const swing = (1 - smooth(-0.6, 2.4, m.age)) * -1.7 + m.lap;
	const lampTurn = LAMP_TURN + swing + m.lampX * 0.4;
	const lampRise = LAMP_RISE - m.lampY * 0.2 - 0.35 * m.surge;
	const pin = look.glow * lit;
	const lamp = pin * (1 + 1.4 * m.surge);
	point(lampDir, lampTurn, lampRise);
	point(slots.warmBox, lampTurn + BOX_AHEAD, lampRise - BOX_BELOW);
	for (let axis = 0; axis < 3; axis++) lights[axis * 4] = lampDir[axis];
	lightPower[0] = 40 * lamp;
	lightPower[1] = lightPower[3] = 16 * pin;
	lightPower[2] = 20 * pin;
	for (let i = 0; i < 3; i++) {
		slots.lamp[i] = look.lamp[i] * pin;
		slots.warm[i] = look.lamp[i] * 14 * lit;
		slots.heart[i] = look.lamp[i] * 2 * breath * lamp;
	}
	seen[3] = 0.07 * look.dispersion * (1 + m.surge);
	slots.warm[3] = (lampDir[0] / lampDir[1]) * TABLE_HEIGHT;
	slots.cold[3] = (lampDir[2] / lampDir[1]) * TABLE_HEIGHT;

	pose[0] = m.yaw;
	pose[1] = STONE_PITCH + m.pitch;
	orient(turn, 0, pose, 0);
	for (let i = 0; i < 3; i++) {
		seen[i] = turn[i * 4 + 1] * eye[1] + turn[i * 4 + 2] * eye[2];
		mirrored[i] = turn[i * 4 + 1] * (2 * TABLE_HEIGHT - eye[1]) + turn[i * 4 + 2] * eye[2];
		beam[i] = turn[i * 4] * lampDir[0] + turn[i * 4 + 1] * lampDir[1] + turn[i * 4 + 2] * lampDir[2];
	}
	along[1] = Math.sqrt(Math.max(1 - beam[1] * beam[1], 1e-6));
	along[0] = (-beam[0] * beam[1]) / along[1];
	along[2] = (-beam[2] * beam[1]) / along[1];
	across[0] = along[1] * beam[2] - along[2] * beam[1];
	across[1] = along[2] * beam[0] - along[0] * beam[2];
	across[2] = along[0] * beam[1] - along[1] * beam[0];
	across[3] = smooth(0.2, 1.4, m.age);
	along[3] = smooth(0.15, 1.15, m.age);
	slots.lamp[3] = 0.45 + 0.55 * smooth(0.5, 2.6, m.age);
	slots.heart[3] = m.belt;
	slots.heartAt[3] = m.tumble;
	slots.shape[0] = m.helix;
	slots.shape[1] = m.alone;
	slots.shape[2] = m.surge;
	slots.shape[3] = 0.17 + m.pitch * 0.35;

	for (let i = 0; i < look.count; i++) placeShard(shards, i, slots, look, m);
}

function placeShard(shards: Shards, i: number, slots: Slots, look: Look, m: Motion) {
	const { eye, up, shift, shape } = slots;
	const radius = look.orbitRadius * 1.5;
	const seat = shards.seat[i];
	const lane = shards.lane[i];
	const grown = smooth(0.9 * seat, 1.5 + 0.9 * seat, m.age - 0.25);
	const strand = (i & 1) * Math.PI + seat * TAU * 1.5 + m.belt;
	const flat = 1 - m.helix - m.alone;
	const wide = radius * ((1 + 0.22 * lane) * flat + (0.68 + 0.14 * lane) * m.alone);
	const twist = radius * (0.82 + 0.07 * lane) * m.helix;
	const open = 0.35 + 0.65 * grown;
	const x = (Math.cos(shards.angle[i]) * wide + Math.cos(strand) * twist) * open;
	const z = (Math.sin(shards.angle[i]) * wide + Math.sin(strand) * twist) * open;
	const y = shards.lift[i] * (look.spread * 0.9 * flat + m.alone + 0.08 * m.helix) + (2.6 * seat - 1.15) * m.helix;
	const high = y * Math.cos(shape[3]) - z * Math.sin(shape[3]);
	shards.x[i] = RING_COS * x - RING_SIN * high;
	shards.y[i] = RING_SIN * x + RING_COS * high;
	shards.z[i] = y * Math.sin(shape[3]) + z * Math.cos(shape[3]);

	const down = eye[1] - shards.y[i];
	const away = eye[2] - shards.z[i];
	const depth = down * CAMERA_SIN + away * CAMERA_COS;
	const lens = FOCAL / Math.max(depth, 0.1);
	const toLeft = -shift[0] - (shards.x[i] * lens) / up[3];
	const toFoot = -shift[1] - (away * CAMERA_SIN - down * CAMERA_COS) * lens;
	const onWords = smooth(0.32, 0.55, toLeft) * smooth(0.25, 0.5, toFoot) * (shift[0] / BESIDE_WORDS);
	const chosen = i % 4 === 0 ? 1 - 0.3 * m.alone : 1 - m.alone;
	shards.depth[i] = depth;
	shards.grown[i] = grown * chosen * (1 - onWords) * smooth(1, 2.2, depth);
}

function isSharp({ depth, size, grown, wide, long }: Shards, i: number, focus: number, pixel: number) {
	const reach = size[i] * grown[i] * Math.max(wide[i], long[i]);
	return BLUR * (focus - depth[i]) < Math.max(1.2 * pixel * depth[i], WIDEST_EDGE * reach);
}

function sortShards(shards: Shards, count: number, focus: number, pixel: number) {
	const { order, rank, depth, grown } = shards;
	shards.shown = 0;
	shards.sharp = 0;
	for (let i = 0; i < count; i++) {
		if (grown[i] < 0.02) continue;
		const sharp = isSharp(shards, i, focus, pixel);
		if (sharp) shards.sharp++;
		rank[i] = depth[i] + (sharp ? BEHIND_ALL : 0);
		let k = shards.shown++;
		while (k > 0 && rank[order[k - 1]] < rank[i]) {
			order[k] = order[k - 1];
			k--;
		}
		order[k] = i;
	}
	shards.sharp = Math.max(shards.sharp, shards.shown - TILES_ACROSS * TILES_DOWN);
}

function writeShard(shards: Shards, i: number, data: Float32Array, at: number) {
	data[at] = shards.x[i];
	data[at + 1] = shards.y[i];
	data[at + 2] = shards.z[i];
	data[at + 3] = shards.size[i] * shards.grown[i];
	orient(data, at + 4, shards.pose, i * 3);
	data[at + 7] = shards.wide[i];
	data[at + 11] = shards.long[i];
	data[at + 15] = shards.thick[i];
}

const MAPS = ["studio", "veil", "foil", "spots", "caustics", "mirror", "ground", "gem", "inner", "scene", "half", "glow", "atlas", "smear", "dot"] as const;
type MapName = (typeof MAPS)[number];
type PassName = keyof typeof SHADERS;
type Target = { unit: number; texture: WebGLTexture; frame: WebGLFramebuffer; width: number; height: number; mips: boolean };
type Mesh = WebGLVertexArrayObject | null;
type Pass = { program: WebGLProgram; vertex: string; fragment: string; mesh: Mesh; tryOn: Target; mode: WebGLUniformLocation | null; asked: boolean; fence: WebGLSync | null };

const CLEAR = new Float32Array(4);
const SEE_THROUGH = new Float32Array([0, 0, 0, 1]);

function bufferFor({ bufferWidth, bufferHeight }: Metrics, most: number) {
	const share = Math.min(1, Math.sqrt(most / (bufferWidth * bufferHeight)));
	return { width: Math.round(bufferWidth * share), height: Math.round(bufferHeight * share) };
}

export function createScene(canvas: HTMLCanvasElement, firstBox: Metrics, firstLook: Look): Scene | null {
	const tempo = { frames: 0, time: 0, slow: 0, quick: 0, tries: 0, before: 0, judged: false, area: 0, most: PIXELS_MOST };
	let box = firstBox;
	let size = bufferFor(box, tempo.most);
	canvas.width = size.width;
	canvas.height = size.height;
	const gl = canvas.getContext("webgl2", { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: "high-performance" });
	if (!gl) return null;
	const dispose = () => gl.getExtension("WEBGL_lose_context")?.loseContext();
	if (!gl.getExtension("EXT_color_buffer_float") && !gl.getExtension("EXT_color_buffer_half_float")) {
		dispose();
		return null;
	}
	const parallel = gl.getExtension("KHR_parallel_shader_compile");
	const provoking = gl.getExtension("WEBGL_provoking_vertex");
	provoking?.provokingVertexWEBGL(provoking.FIRST_VERTEX_CONVENTION_WEBGL);

	const map = Object.fromEntries(
		MAPS.map((name, unit): [MapName, Target] => [name, { unit, texture: gl.createTexture(), frame: gl.createFramebuffer(), width: 0, height: 0, mips: false }]),
	) as Record<MapName, Target>;
	const allot = (place: Target, width: number, height: number, kind: "smooth" | "sharp" | "mips" | "whole" = "smooth", wrap: number = gl.CLAMP_TO_EDGE) => {
		const pick = kind === "sharp" || kind === "whole" ? gl.NEAREST : gl.LINEAR;
		place.width = width;
		place.height = height;
		place.mips = kind === "mips";
		gl.activeTexture(gl.TEXTURE0 + place.unit);
		gl.bindTexture(gl.TEXTURE_2D, place.texture);
		if (kind === "whole") gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32UI, width, height, 0, gl.RGBA_INTEGER, gl.UNSIGNED_INT, null);
		else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, width, height, 0, gl.RGBA, gl.HALF_FLOAT, null);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, kind === "mips" ? gl.LINEAR_MIPMAP_LINEAR : pick);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, pick);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
		gl.bindFramebuffer(gl.FRAMEBUFFER, place.frame);
		gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, place.texture, 0);
	};
	allot(map.studio, 512, 512, "mips");
	allot(map.veil, 512, 512, "mips", gl.REPEAT);
	allot(map.foil, 512, 512, "mips", gl.REPEAT);
	allot(map.spots, BEAM_ACROSS, BEAM_DOWN * 2, "whole");
	allot(map.caustics, 512, 512, "mips");
	allot(map.atlas, TILES_ACROSS * TILE, TILES_DOWN * TILE, "mips");
	allot(map.smear, TILES_ACROSS * TILE, TILES_DOWN * TILE);
	allot(map.dot, 1, 1);

	const mesh = { bare: gl.createVertexArray(), hull: gl.createVertexArray(), ridges: gl.createVertexArray(), cells: gl.createVertexArray() };
	const corners = { hull: 0, ridges: 0, cells: BEAM_ACROSS * BEAM_DOWN * 6 };
	const fillMesh = (into: Mesh, data: Float32Array, parts: number, each: number) => {
		gl.bindVertexArray(into);
		gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
		gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
		for (let i = 0; i < parts; i++) {
			gl.enableVertexAttribArray(i);
			gl.vertexAttribPointer(i, 3, gl.FLOAT, false, parts * 12, i * 12);
			gl.vertexAttribDivisor(i, each);
		}
		return data.length / parts / 3;
	};
	const buildMeshes = () => {
		corners.hull = fillMesh(mesh.hull, hullOf(cutStone()), 1, 0);
		corners.ridges = fillMesh(mesh.ridges, ridgesOf(cutStone()), 4, 1);
		gl.bindVertexArray(mesh.cells);
		gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
		gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, Uint16Array.from({ length: corners.cells }, (_, i) => Math.floor(i / 6) * 4 + [2, 0, 1, 3, 2, 1][i % 6]), gl.STATIC_DRAW);
		gl.bindVertexArray(null);
	};

	const plan = (name: PassName, on: Mesh = mesh.bare, tryOn = map.dot): Pass => {
		const [vertex, fragment] = SHADERS[name];
		return { program: gl.createProgram(), vertex, fragment, mesh: on, tryOn, mode: null, asked: false, fence: null };
	};
	const pass = {
		stone: plan("stone", mesh.hull),
		shard: plan("shard"),
		inside: plan("inside", mesh.hull),
		beam: plan("beam", mesh.bare, map.spots),
		studio: plan("studio", mesh.bare, map.studio),
		veil: plan("veil", mesh.bare, map.veil),
		foil: plan("foil", mesh.bare, map.foil),
		ground: plan("ground"),
		settle: plan("settle", mesh.hull),
		glow: plan("glow"),
		print: plan("print"),
		glitter: plan("glitter"),
		ridge: plan("ridge", mesh.ridges),
		smear: plan("smear"),
		near: plan("near"),
		caustic: plan("caustic", mesh.cells),
	};

	const { data, slots } = layStage();
	const stageBuffer = gl.createBuffer();
	gl.bindBuffer(gl.UNIFORM_BUFFER, stageBuffer);
	gl.bufferData(gl.UNIFORM_BUFFER, data, gl.DYNAMIC_DRAW);
	gl.bindBufferRange(gl.UNIFORM_BUFFER, 0, stageBuffer, 0, STAGE_LENGTH * 4);
	gl.bindBufferRange(gl.UNIFORM_BUFFER, 1, stageBuffer, STAGE_LENGTH * 4, SHARDS_MOST * SHARD_LENGTH * 4);
	gl.enable(gl.CULL_FACE);

	const shards = gatherShards();
	const motion = startMotion(firstLook);
	const pose = new Float32Array([0, 0, STONE_ROLL]);
	const hung = slots.warmBox.slice();
	const waiting = Object.values(pass);
	let phase: "compiling" | "ready" | "failed" = "compiling";
	let look = firstLook;
	let stale = true;
	let fresh = true;
	let reshaped = false;
	let beat = 0;
	let used: WebGLProgram | null = null;
	let bound: Mesh = null;
	let beforeGrab: Partial<Motion> = {};

	const equip = (next: Pass, x: number, y: number, z: number) => {
		if (used !== next.program) {
			used = next.program;
			gl.useProgram(used);
		}
		if (bound !== next.mesh) {
			bound = next.mesh;
			gl.bindVertexArray(bound);
		}
		if (next.mode) gl.uniform4f(next.mode, x, y, z, 0);
	};
	const into = (place: Target) => {
		gl.bindFramebuffer(gl.FRAMEBUFFER, place.frame);
		gl.viewport(0, 0, place.width, place.height);
	};
	const clean = (place: Target, color = CLEAR) => {
		into(place);
		gl.clearBufferfv(gl.COLOR, 0, color);
	};
	const shrink = (from: Target, to: Target) => {
		gl.bindFramebuffer(gl.READ_FRAMEBUFFER, from.frame);
		gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, to.frame);
		gl.blitFramebuffer(0, 0, from.width, from.height, 0, 0, to.width, to.height, gl.COLOR_BUFFER_BIT, gl.LINEAR);
	};
	const soften = (place: Target) => {
		gl.activeTexture(gl.TEXTURE0 + place.unit);
		gl.generateMipmap(gl.TEXTURE_2D);
	};
	const layer = (on: boolean) => {
		if (!on) return gl.disable(gl.BLEND);
		gl.enable(gl.BLEND);
		gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
	};
	const fill = (next: Pass) => {
		equip(next, 0, 0, 0);
		gl.drawArrays(gl.TRIANGLES, 0, 3);
	};
	const drawHull = (next: Pass, flip: number) => {
		equip(next, 0, flip, 0);
		gl.drawArrays(gl.TRIANGLES, 0, corners.hull);
	};
	const drawSquares = (next: Pass, count: number, x: number, y: number, z: number) => {
		if (count === 0) return;
		equip(next, x, y, z);
		gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
	};

	const hangLight = () => {
		const { warmBox } = slots;
		if (Math.hypot(warmBox[0] - hung[0], warmBox[1] - hung[1], warmBox[2] - hung[2]) < BOX_STEP) return;
		hung.set(warmBox);
		into(map.studio);
		fill(pass.studio);
		soften(map.studio);
	};
	const castLight = () => {
		into(map.spots);
		fill(pass.beam);
		clean(map.caustics);
		equip(pass.caustic, 0, 0, 0);
		gl.disable(gl.CULL_FACE);
		gl.enable(gl.BLEND);
		gl.blendFunc(gl.ONE, gl.ONE);
		gl.drawElementsInstanced(gl.TRIANGLES, corners.cells, gl.UNSIGNED_SHORT, 0, BANDS + 1);
		gl.disable(gl.BLEND);
		gl.enable(gl.CULL_FACE);
		soften(map.caustics);
	};
	const drawMirror = () => {
		clean(map.mirror);
		gl.cullFace(gl.FRONT);
		drawHull(pass.stone, -1);
		if (motion.helix + motion.alone > 0.01) {
			layer(true);
			drawSquares(pass.shard, shards.shown, 0, -1, 0);
			layer(false);
		}
		gl.cullFace(gl.BACK);
		soften(map.mirror);
	};
	const drawGround = () => {
		into(map.ground);
		fill(pass.ground);
	};
	const drawStone = () => {
		clean(map.inner, SEE_THROUGH);
		drawHull(pass.inside, 1);
		clean(map.gem);
		drawHull(pass.stone, 1);
	};
	const drawScene = () => {
		const dust = look.count * DUST_PER_SHARD;
		clean(map.scene);
		drawHull(pass.settle, 1);
		layer(true);
		drawSquares(pass.ridge, corners.ridges, 0, 0, 0);
		drawSquares(pass.glitter, dust + Math.round(Math.min(size.height ** 2 / 150, FALLEN_DUST)), dust, 0, 0);
		drawSquares(pass.shard, shards.sharp, 0, 1, 0);
		layer(false);
	};
	const spreadGlow = () => {
		shrink(map.scene, map.half);
		into(map.glow);
		fill(pass.glow);
		soften(map.glow);
	};
	const blurNear = () => {
		const count = shards.shown - shards.sharp;
		clean(map.atlas);
		drawSquares(pass.shard, count, shards.sharp, 1, 1);
		soften(map.atlas);
		into(map.smear);
		drawSquares(pass.smear, count, shards.sharp, 1, 0);
	};
	const drawNear = () => {
		into(map.scene);
		layer(true);
		drawSquares(pass.near, shards.shown - shards.sharp, shards.sharp, 1, 0);
		layer(false);
	};
	const print = () => {
		gl.bindFramebuffer(gl.FRAMEBUFFER, null);
		gl.viewport(0, 0, size.width, size.height);
		fill(pass.print);
	};
	const uploadStage = (sorting: boolean) => {
		if (stale) setRoom(slots, look, size.width, size.height);
		stale = false;
		setStage(slots, shards, pose, look, motion);
		if (sorting) sortShards(shards, look.count, slots.beam[3], slots.forward[3]);
		for (let k = 0; k < shards.shown; k++) writeShard(shards, shards.order[k], data, STAGE_LENGTH + k * SHARD_LENGTH);
		gl.bufferSubData(gl.UNIFORM_BUFFER, 0, data, 0, STAGE_LENGTH + shards.shown * SHARD_LENGTH);
	};

	const ask = (next: Pass) => {
		for (const [kind, source] of [
			[gl.VERTEX_SHADER, next.vertex],
			[gl.FRAGMENT_SHADER, next.fragment],
		] as const) {
			const shader = gl.createShader(kind);
			if (!shader) continue;
			gl.shaderSource(shader, source);
			gl.compileShader(shader);
			gl.attachShader(next.program, shader);
			gl.deleteShader(shader);
		}
		gl.linkProgram(next.program);
		next.asked = true;
		if (parallel) return;
		next.fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
		gl.flush();
	};
	const complain = ({ program }: Pass) => {
		const shaders = gl.getAttachedShaders(program) ?? [];
		console.warn([gl.getProgramInfoLog(program), ...shaders.map((shader) => gl.getShaderInfoLog(shader))].filter(Boolean).join("\n"));
	};
	const join = (next: Pass) => {
		if (!gl.getProgramParameter(next.program, gl.LINK_STATUS)) {
			if (gl.isContextLost()) return;
			complain(next);
			phase = "failed";
			return;
		}
		gl.useProgram(next.program);
		MAPS.forEach((name, unit) => gl.uniform1i(gl.getUniformLocation(next.program, `u${name[0].toUpperCase()}${name.slice(1)}`), unit));
		["Stage", "Crowd"].forEach((name, slot) => {
			const index = gl.getUniformBlockIndex(next.program, name);
			if (index !== gl.INVALID_INDEX) gl.uniformBlockBinding(next.program, index, slot);
		});
		next.mode = gl.getUniformLocation(next.program, "uDraw");
		used = next.program;
		into(next.tryOn);
		fill(next);
		if (next.tryOn.mips) soften(next.tryOn);
		waiting.splice(waiting.indexOf(next), 1);
		if (waiting.length === 0) phase = "ready";
	};
	const compiled = ({ program, asked, fence }: Pass) =>
		asked &&
		(fence ? gl.getSyncParameter(fence, gl.SYNC_STATUS) === gl.SIGNALED : !parallel || gl.getProgramParameter(program, parallel.COMPLETION_STATUS_KHR));
	const prepare = () => {
		if (corners.hull === 0) return buildMeshes();
		const wanted = waiting.find(({ asked }) => !asked);
		if (wanted) ask(wanted);
		const done = waiting.find(compiled);
		if (done) join(done);
	};
	const fit = () => {
		const { width, height } = size;
		if (map.scene.width === width && map.scene.height === height) return;
		if (canvas.width !== width) canvas.width = width;
		if (canvas.height !== height) canvas.height = height;
		allot(map.gem, width, height, "sharp");
		allot(map.inner, width, height, "sharp");
		allot(map.scene, width, height);
		allot(map.half, Math.ceil(width / 2), Math.ceil(height / 2));
		allot(map.glow, Math.ceil(width / 4), Math.ceil(height / 4), "mips");
		allot(map.mirror, Math.ceil(width / 4), Math.ceil(height / 4), "mips");
		allot(map.ground, Math.ceil(width / 4), Math.ceil(height / 4));
		fresh = true;
	};

	const drawAt = (most: number) => {
		tempo.most = most;
		size = bufferFor(box, most);
		stale = true;
	};
	const easeLoad = (dt: number) => {
		if (tempo.judged || motion.age < ARRIVED) return;
		if (++tempo.frames > 0) tempo.time += dt;
		if (tempo.frames < FRAMES_TO_JUDGE) return;
		const frame = tempo.time / tempo.frames;
		tempo.frames = tempo.time = 0;
		tempo.quick = frame < QUICK_FRAME ? tempo.quick + 1 : 0;
		const isSmooth = tempo.quick >= QUICK_ROUNDS;
		if (tempo.before > 0) {
			const helped = frame <= tempo.before * 0.9 || frame >= SLOWEST_FRAME;
			tempo.before = 0;
			tempo.judged = !helped || tempo.tries === MOST_TRIES;
			if (!helped) drawAt(PIXELS_MOST);
			return;
		}
		if (tempo.most < PIXELS_MOST) {
			if (!isSmooth) return;
			tempo.quick = 0;
			tempo.tries++;
			tempo.frames = -FRAMES_OF_CHANGE;
			return drawAt(PIXELS_MOST);
		}
		if (isSmooth) tempo.tries = 0;
		tempo.slow = frame > SLOW_FRAME ? tempo.slow + 1 : 0;
		if (tempo.slow < 2) return;
		tempo.slow = tempo.quick = 0;
		tempo.before = frame;
		tempo.area = box.bufferWidth * box.bufferHeight;
		tempo.frames = -FRAMES_OF_CHANGE;
		drawAt(Math.min(PIXELS_FEWER, size.width * size.height * Math.max(SHARE_FEWEST, GOOD_FRAME / frame)));
	};

	return {
		gl,
		dispose,
		state() {
			if (phase !== "compiling" || gl.isContextLost()) return phase;
			fit();
			prepare();
			return phase;
		},
		resize(metrics) {
			if (tempo.area > 0 && metrics.bufferWidth * metrics.bufferHeight > tempo.area * MUCH_LARGER)
				Object.assign(tempo, { frames: -FRAMES_OF_CHANGE, time: 0, slow: 0, quick: 0, tries: 0, before: 0, judged: false, area: 0, most: PIXELS_MOST });
			box = metrics;
			size = bufferFor(box, tempo.most);
			stale = true;
		},
		show(next) {
			motion.untouched = 0;
			reshaped ||= next.formation !== look.formation;
			look = next;
			stale = true;
		},
		finish() {
			motion.age = LONG_AGO;
		},
		grab() {
			const { yaw, pitch, yawPace, pitchPace, drift, untouched } = motion;
			beforeGrab = { yaw, pitch, yawPace, pitchPace, drift, untouched, carried: 0, yawGoal: yaw, pitchGoal: pitch, held: false };
			Object.assign(motion, beforeGrab, { held: true });
		},
		turn(yaw, pitch) {
			motion.untouched = 0;
			motion.yawGoal += yaw;
			motion.pitchGoal = tip(motion.pitchGoal + pitch);
		},
		release(thrown) {
			motion.untouched = 0;
			motion.held = false;
			motion.yawPace = thrown ? limit(motion.yawPace, FASTEST_THROW) : 0;
			motion.pitchPace = thrown ? limit(motion.pitchPace, FASTEST_TIP) : 0;
		},
		undo() {
			motion.belt -= motion.carried;
			for (let i = 0; i < SHARDS_MOST; i++) shards.angle[i] -= motion.carried * rides(shards.lane[i]);
			Object.assign(motion, beforeGrab);
		},
		nudge(yaw, pitch) {
			motion.untouched = 0;
			motion.yawGoal = motion.yaw + yaw;
			motion.pitchGoal = tip(motion.pitch + pitch);
			motion.yawPace = limit(motion.yawPace + yaw * 2.6, FASTEST_BY_KEY);
			motion.pitchPace = limit(motion.pitchPace + pitch * 3.4, FASTEST_TIP);
		},
		aim(x, y) {
			motion.untouched = 0;
			motion.lampGoalX = x;
			motion.lampGoalY = y;
		},
		fire() {
			motion.untouched = 0;
			motion.lifted = look.still && !motion.lifted;
			if (!look.still && motion.lapGoal - motion.lap < TAU * LAPS_AHEAD) motion.lapGoal += TAU;
		},
		draw(dt) {
			if (dt > 0 && !look.still) easeLoad(dt);
			fit();
			if (look.still) settle(motion, look);
			else if (dt > 0) advance(motion, shards, look, dt);
			else if (reshaped) Object.assign(motion, shapeOf(look));
			reshaped = false;
			const whole = look.still || dt === 0 || fresh;
			const calm = !whole && motion.untouched > CALM_AFTER;
			beat = (beat + 1) % 4;
			const blurring = whole || beat % 2 === 0;
			fresh = false;
			uploadStage(blurring);
			hangLight();
			if (!calm || beat % 2 === 1) {
				castLight();
				if (!calm || beat === 1) drawMirror();
				drawGround();
			}
			drawStone();
			drawScene();
			if (blurring) {
				if (!calm || beat === 0) spreadGlow();
				blurNear();
			}
			drawNear();
			print();
			return !look.still;
		},
	};
}
