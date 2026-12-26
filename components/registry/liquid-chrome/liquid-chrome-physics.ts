export type Vec = [number, number, number];

export type DropState = "inside" | "rising" | "free" | "sinking" | "joining" | "absorbed" | "held" | "falling" | "lying";

export interface Drop {
	seed: number;
	state: DropState;
	clock: number;
	due: number;
	at: Vec;
	from: Vec;
	goal: Vec;
	speed: Vec;
	axis: Vec;
	volume: number;
	radius: number;
	modes: Vec;
	swings: Vec;
	blend: number;
	lives: number;
	turned: number;
	smashed: boolean;
	into: Drop | null;
	thread: Thread;
}

export interface Thread {
	state: "none" | "pulled" | "recoiling";
	clock: number;
	foot: Vec;
	tip: Vec;
	bend: Vec;
	sway: Vec;
	flare: number;
	waist: number;
	knob: number;
	volume: number;
	length: number;
}

export interface Ring {
	x: number;
	z: number;
	radius: number;
	height: number;
	waves: number;
	narrow: number;
}

export interface Bead {
	at: Vec;
	speed: Vec;
	radius: number;
	patience: number;
}

export interface Lane {
	at: Vec;
	radius: number;
}

export interface Sides {
	left: number;
	right: number;
}

export interface Setting {
	drops: number;
	pace: number;
	neck: number;
	lanes: Lane[];
	fence: { left: number; right: number; near: number; far: number };
	view: Sides & { top: number };
	open: Sides;
	scaleAt: (y: number, z: number) => number;
}

export interface Hand {
	active: boolean;
	at: Vec;
	deep: number;
}

export const MAX_DROPS = 4;
export const MAX_RINGS = 5;
export const MAX_BEADS = 48;

const LONGEST_STEP = 1 / 58;
const GRAVITY = 15;
const SEED = 412;
const TOTAL = 1.55;
const REST_LOBES = [0.05, -0.05, 0.03, 0.035];
const MODE_PITCH = [1, 1.94, 3];
const MODE_LOSS = [0.075, 0.1, 0.14];
const ROUND: Vec = [0, 0, 0];
const HANGING: Vec = [0.06, -0.06, 0.02];
const FLAT: Vec = [-0.16, 0, 0];
const UPWARD: Vec = [0, 1, 0];
const NECK = 0.022;
const NECK_FROM_TIP = 0.28;
const PINCH = 0.34;
const LONGEST_PULL = 1.1;
const NO_POOL = 1e-9;
const FIRST_RISE = [0, 4.4, 2, 6.2];
const SECOND_RISE = [16.4, 22.6, 12.4, 19.5];
const PERIOD = 15.8;
const THINNING = 0.38;
const FIRST_THINNING = [0.3, 0.2, 0.41, 0.4];
const RIM_LASTS = 0.62;
const HANG = 3.4;
const TABLEAU = 8.4;
const TRAIL = 0.7;
const FASTEST_TURN = 6;
const STILL_AT = 1.15;
const THROWN_SHARE = 0.59;
const THROWN_TO = [2.5, 5.4, 0.7, 3.6];
const TABLE_LOSS = 3;
const HILL = 0.075;
const NOBODY: Hand = { active: false, at: [0, 0, 0], deep: 0 };
const CLOSE_BY: Hand = { active: true, at: [0.3, 0.75, 0.1], deep: 0.1 };
const IN_THE_AIR = new Set<DropState>(["rising", "free", "sinking", "held", "falling"]);

const larger = (a: number, b: number) => (a > b ? a : b);
const smaller = (a: number, b: number) => (a < b ? a : b);
const clamp = (value: number, low: number, high: number) => (value < low ? low : value > high ? high : value);
const near = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);
const softMost = (value: number, most: number, give: number) => (value > most - give ? most - give * Math.exp((most - give - value) / give) : value);
const ease = (value: number) => {
	const x = clamp(value, 0, 1);
	return x * x * (3 - 2 * x);
};
const ballVolume = (radius: number) => 4.18879 * radius ** 3;
const ballRadius = (volume: number) => Math.cbrt(larger(volume, 0) / 4.18879);
const root = (value: number) => value ** 0.5;
const length = (x: number, y: number) => root(x * x + y * y);
const sizeOf = (vec: Vec) => root(vec[0] * vec[0] + vec[1] * vec[1] + vec[2] * vec[2]);
const within = (a: Vec, b: Vec, reach: number) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2 < reach * reach;
const touching = (a: Drop, b: Drop) => within(a.at, b.at, (a.radius + b.radius) * 0.98);

function dice(seed: number) {
	let state = seed >>> 0;
	return () => {
		state = (state + 0x6d2b79f5) >>> 0;
		let t = Math.imul(state ^ (state >>> 15), state | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

const newDrop = (seed: number): Drop => ({
	seed,
	state: "inside",
	clock: 0,
	due: FIRST_RISE[seed],
	at: [0, 0.2, 0],
	from: [0, 0.2, 0],
	goal: [0, 0.2, 0],
	speed: [0, 0, 0],
	axis: [0, 1, 0],
	volume: 0,
	radius: 0,
	modes: [0, 0, 0],
	swings: [0, 0, 0],
	blend: 0,
	lives: 0,
	turned: 0,
	smashed: false,
	into: null,
	thread: { state: "none", clock: 0, foot: [0, 0, 0], tip: [0, 0, 0], bend: [0, 0, 0], sway: [0, 0, 0], flare: 0, waist: 0, knob: 0, volume: 0, length: 0 },
});

export function createMetal(setting: Setting) {
	let random = dice(SEED);
	const pool = { x: 0, z: 0, speedX: 0, speedZ: 0, volume: TOTAL, squash: 0, bounce: 0, lobes: [...REST_LOBES], swings: [0, 0, 0, 0] };
	const drops = Array.from({ length: MAX_DROPS }, (_, i) => newDrop(i));
	const rings: Ring[] = Array.from({ length: MAX_RINGS }, () => ({ x: 0, z: 0, radius: 0, height: 0, waves: 0, narrow: 15 }));
	const hill = rings[MAX_RINGS - 1];
	const beads: Bead[] = [];
	const way: Vec = [0, 0, 0];
	const spot: Vec = [0, 0, 0];
	const breath: Vec = [0, 0, 0];
	const lure: Vec = [0, 0, 0];
	const spareBeads: Bead[] = Array.from({ length: MAX_BEADS }, () => ({ at: [0, 0, 0], speed: [0, 0, 0], radius: 0, patience: 0 }));
	let act: "arriving" | "resting" | "falling" | "scattered" | "gathering" = "resting";
	let actClock = 0;
	let hitClock = 0;
	let story = 0;
	let flash = 0;
	let pace = 1;
	let posed = false;
	let settling = false;
	let laid = false;
	let splashed = false;
	let crowned = true;
	let held: Drop | null = null;
	const hand: Hand = { active: false, at: [0, 0, 0], deep: 0 };
	let hillSpeed = 0;
	let drawn = false;
	let nextRing = 0;
	let rush = 5;
	let turn = 0;
	let turnSpeed = 0;
	let turnFrom = 0;
	let turnGoal = 0;
	let table: "free" | "held" | "returning" = "free";

	const seeHand = ({ active, at, deep }: Hand) => {
		hand.active = active;
		for (let k = 0; k < 3; k++) hand.at[k] = at[k];
		hand.deep = deep;
	};

	const poolHigh = () => 0.335 * (pool.volume / 1.2) ** 0.24 * (1 + pool.squash);
	const poolWide = () => 0.92 * root((pool.volume / 1.2) * (0.335 / larger(poolHigh(), 0.02)));
	const poolTop = () => 1.806 * poolHigh();

	const rotate = (point: Vec, cos: number, sin: number) => {
		const x = point[0];
		const z = point[2];
		point[0] = x * cos + z * sin;
		point[2] = z * cos - x * sin;
	};

	const keepBetween = (x: number, y: number, z: number, radius: number, { left, right }: Sides, give: number) => {
		const scale = setting.scaleAt(y, z);
		return -softMost(-softMost(x, right / scale - radius, give), -left / scale - radius, give);
	};

	const laneOf = ({ seed, turned, radius }: Drop) => {
		const { at } = setting.lanes[seed];
		const out = 1 + smaller(turnSpeed * turnSpeed * 0.006, 0.16);
		spot[0] = at[0] * out;
		spot[1] = at[1];
		spot[2] = at[2] * out;
		if (turned) rotate(spot, Math.cos(turned), Math.sin(turned));
		spot[0] = keepBetween(spot[0], spot[1], spot[2], radius, setting.open, 0.1);
		return spot;
	};

	const surfaceAt = (x: number, z: number) => {
		const far = length(x - pool.x, z - pool.z) / poolWide();
		return far >= 1 ? 0 : poolTop() * root(1 - far ** 4);
	};

	const addRing = (x: number, z: number, height: number, waves: number) => {
		const ring = rings[nextRing];
		nextRing = (nextRing + 1) % (MAX_RINGS - 1);
		ring.x = x;
		ring.z = z;
		ring.radius = 0.02;
		ring.height = height;
		ring.waves = waves;
		ring.narrow = 26;
	};

	const addBead = (x: number, y: number, z: number, speedX: number, speedY: number, speedZ: number, radius: number, patience: number) => {
		const bead = spareBeads.pop();
		if (!bead) return;
		bead.at[0] = x;
		bead.at[1] = y;
		bead.at[2] = z;
		bead.speed[0] = speedX;
		bead.speed[1] = speedY;
		bead.speed[2] = speedZ;
		bead.radius = radius;
		bead.patience = patience;
		beads.push(bead);
	};

	const removeBead = (index: number) => {
		spareBeads.push(beads[index]);
		beads[index] = beads[beads.length - 1];
		beads.pop();
	};

	const nudgePool = (x: number, z: number, force: number) => {
		const far = length(x, z) + 1e-3;
		const reach = smaller(far, 1) * force;
		pool.swings[0] += ((x * x - z * z) / (far * far)) * reach;
		pool.swings[1] += ((2 * x * z) / (far * far)) * reach;
		pool.swings[2] += (x / far) * reach * 0.6;
		pool.swings[3] += (z / far) * reach * 0.6;
		pool.bounce += force * 0.5;
	};

	const start = (drop: Drop, state: DropState) => {
		drop.state = state;
		drop.clock = 0;
		for (let k = 0; k < 3; k++) drop.from[k] = drop.at[k];
	};

	const vanish = (drop: Drop) => {
		drop.state = "inside";
		drop.volume = 0;
		drop.radius = 0;
		drop.turned = 0;
		drop.smashed = false;
		drop.into = null;
	};

	const opens = ({ seed, lives }: Drop) => seed === 0 && lives === 1;

	const standUp = ({ axis }: Drop) => {
		axis[0] = 0;
		axis[1] = 1;
		axis[2] = 0;
	};

	const wake = (drop: Drop, x: number, z: number) => {
		drop.at[0] = x;
		drop.at[1] = poolTop() * 0.55;
		drop.at[2] = z;
		drop.speed.fill(0);
		drop.modes.fill(0);
		drop.swings.fill(0);
		standUp(drop);
		drop.volume = 0.0005;
		drop.radius = ballRadius(drop.volume);
		drop.blend = 0.34;
		drop.turned = 0;
		drop.lives++;
		drop.thread.state = "none";
		start(drop, "rising");
		if (!opens(drop)) return;
		drop.clock = 0.8;
		drop.speed[1] = 1.6;
	};

	const snap = (drop: Drop) => {
		const { thread } = drop;
		if (thread.state !== "pulled") return;
		const { foot, tip } = thread;
		for (let k = 0; k < 3; k++) way[k] = foot[k] - tip[k];
		const back = thread.knob < 0 ? smaller(NECK_FROM_TIP / (sizeOf(way) + 1e-4), 0.5) : 0;
		for (let k = 0; k < 3; k++) tip[k] += way[k] * back;
		thread.state = "recoiling";
		thread.clock = 0;
		thread.knob = 0;
		drop.swings[0] -= 1.1;
		drop.swings[1] += 1.6;
		drop.swings[2] += 1.8;
		const count = 2 + Math.floor(random() * 2);
		for (let i = 0; i < count; i++) {
			const s = 0.5 + (0.42 * (i + random() * 0.6)) / count;
			addBead(
				foot[0] + (tip[0] - foot[0]) * s,
				foot[1] + (tip[1] - foot[1]) * s,
				foot[2] + (tip[2] - foot[2]) * s,
				(random() - 0.5) * 1.5,
				0.2 + random() * 1.1,
				(random() - 0.4) * 1.3,
				0.018 + random() * 0.03,
				3 + random() * 5,
			);
		}
	};

	const beginThread = (drop: Drop) => {
		const { thread } = drop;
		thread.state = "pulled";
		thread.clock = 0;
		thread.knob = 0;
		thread.foot[0] = drop.at[0];
		thread.foot[2] = drop.at[2];
		thread.volume = (opens(drop) ? 0.029 : 0.019) * (setting.neck / 0.35) ** 2 * (drop.radius / 0.45);
		thread.bend.fill(0);
		thread.sway.fill(0);
	};

	const squareUp = ({ foot, tip, bend }: Thread) => {
		const x = tip[0] - foot[0];
		const y = tip[1] - foot[1];
		const z = tip[2] - foot[2];
		const along = (bend[0] * x + bend[1] * y + bend[2] * z) / (x * x + y * y + z * z + 1e-6);
		bend[0] -= x * along;
		bend[1] -= y * along;
		bend[2] -= z * along;
	};

	const lureOf = ({ foot, tip }: Thread) => {
		const x = tip[0] - foot[0];
		const y = tip[1] - foot[1];
		const offX = hand.at[0] - foot[0];
		const offY = hand.at[1] - foot[1];
		const s = clamp((offX * x + offY * y) / (x * x + y * y + 1e-6), 0.25, 0.75);
		const far = length(offX - x * s, offY - y * s);
		const cling = hand.active && !held ? (1 - ease((far - 0.12) / 0.26)) / (4 * s * (1 - s)) : 0;
		lure[0] = (offX - x * s) * cling;
		lure[1] = (offY - y * s) * cling;
		return lure;
	};

	const pinch = (drop: Drop, dt: number) => {
		const { thread } = drop;
		thread.clock += dt;
		const left = 1 - thread.clock / PINCH;
		if (left <= 0) return snap(drop);
		thread.knob = -0.94 * thread.waist * (1 - left ** 0.67);
	};

	const pullThread = (drop: Drop, dt: number) => {
		const { thread, at } = drop;
		const thick = root(setting.neck / 0.35);
		const { foot, tip, bend, sway } = thread;
		const top = poolTop();
		if (thread.state === "none") {
			if (at[1] - drop.radius * 0.5 < top || drop.blend < 0.05) return;
			beginThread(drop);
		}
		if (thread.state !== "pulled") return;
		const x = at[0] - pool.x;
		const z = at[2] - pool.z;
		const lean = 0.55 * smaller(1, (poolWide() * 0.55) / (length(x, z) + 1e-3));
		const follow = near(1.6, dt);
		foot[0] += (pool.x + x * lean - foot[0]) * follow;
		foot[1] = top * 0.6;
		foot[2] += (pool.z + z * lean - foot[2]) * follow;
		for (let k = 0; k < 3; k++) way[k] = at[k] - foot[k];
		const long = sizeOf(way) + 1e-4;
		const inside = drop.radius * 0.82;
		for (let k = 0; k < 3; k++) tip[k] = at[k] - (way[k] / long) * inside;
		thread.length = larger(long - inside - top * 0.3, 0.05);
		const torn = drop.state === "held" ? 9 * larger(thread.length - LONGEST_PULL * thick, 0) : 0;
		thread.volume *= Math.exp(-dt * ((drop.lives === 1 ? FIRST_THINNING[drop.seed] : THINNING) * pace + torn));
		thread.waist = smaller(root(thread.volume / (Math.PI * thread.length)), drop.radius * 0.55);
		thread.flare = smaller(0.46 * drop.radius, 0.24) * (0.6 + 0.4 * ease(thread.length));
		const stiff = smaller(24 / larger(thread.length, 0.1), 34) ** 2;
		const toHand = lureOf(thread);
		for (let k = 0; k < 3; k++) {
			sway[k] += ((clamp(toHand[k] - drop.speed[k] * 0.05, -0.3, 0.3) - bend[k]) * stiff - sway[k] * 7) * dt;
			bend[k] += sway[k] * dt;
		}
		squareUp(thread);
		if (thread.knob || thread.waist < NECK * thick) pinch(drop, dt);
	};

	const recoil = ({ thread }: Drop, dt: number) => {
		if (thread.state !== "recoiling") return;
		const { foot, tip, bend } = thread;
		thread.clock += dt;
		const spent = 1 - Math.exp(-thread.clock * 11);
		const run = dt * (2.8 + 2.8 * spent);
		for (let k = 0; k < 3; k++) way[k] = tip[k] - foot[k];
		const long = sizeOf(way) + 1e-4;
		const back = smaller(run, larger(long - 0.12, 0));
		for (let k = 0; k < 3; k++) {
			tip[k] -= (way[k] / long) * back;
			bend[k] *= 1 - back / long;
		}
		tip[1] -= run - back;
		foot[1] -= run - back;
		thread.waist = 0.015 + 0.012 * spent;
		thread.knob = 0.05 * spent;
		thread.flare *= Math.exp(-dt * 5);
		if (tip[1] > surfaceAt(foot[0], foot[2]) - 0.34) return;
		thread.state = "none";
		addRing(foot[0], foot[2], 0.012, 27);
	};

	const spring = ({ at, goal, speed }: Drop, stiff: number, loss: number, dt: number) => {
		if (!Number.isFinite(goal[0] + goal[1] + goal[2])) return;
		for (let k = 0; k < 3; k++) speed[k] += ((goal[k] - at[k]) * stiff - speed[k] * loss) * dt;
	};

	const stayInPicture = ({ at, speed, radius }: Drop, dt: number) => {
		const { left, right, top } = setting.view;
		const scale = setting.scaleAt(at[1], at[2]);
		const past = larger(at[0] - right / scale + radius + 0.08, 0) + smaller(at[0] - left / scale - radius - 0.08, 0);
		const over = larger(at[1] - top + radius + 0.08, 0);
		if (past) speed[0] -= (past * 260 + speed[0] * 9) * dt;
		if (over) speed[1] -= (over * 260 + speed[1] * 9) * dt;
	};

	const turnAxis = ({ axis }: Drop, toward: Vec, rate: number, dt: number) => {
		const long = sizeOf(toward);
		if (long < 1e-4) return;
		const side = (toward[0] * axis[0] + toward[1] * axis[1] + toward[2] * axis[2] < 0 ? -1 : 1) / long;
		const share = near(rate, dt);
		for (let k = 0; k < 3; k++) axis[k] += (toward[k] * side - axis[k]) * share;
		const now = sizeOf(axis) || 1;
		for (let k = 0; k < 3; k++) axis[k] /= now;
	};

	const breathe = (seed: number) => {
		breath[0] = 0.055 * Math.sin(story * 2.3 + seed * 1.9);
		breath[1] = 0.045 * Math.sin(story * 3.1 + seed * 0.7);
		breath[2] = 0.02 * Math.sin(story * 4.3 + seed);
		return breath;
	};

	const wobble = ({ seed, state, thread, radius, modes, swings }: Drop, dt: number) => {
		const rest = state === "lying" ? FLAT : thread.state === "pulled" ? HANGING : state === "free" ? breathe(seed) : ROUND;
		const pitch = smaller(5 * (0.45 / larger(radius, 0.05)) ** 1.5, 15);
		for (let k = 0; k < 3; k++) {
			const w = pitch * MODE_PITCH[k];
			swings[k] += ((rest[k] - modes[k]) * w * w - 2 * MODE_LOSS[k] * w * swings[k]) * dt;
			modes[k] = clamp(modes[k] + swings[k] * dt, -0.32, 0.32);
		}
	};

	const touchPool = (drop: Drop) => {
		const hard = larger(-drop.speed[1], 0);
		snap(drop);
		if (held === drop) held = null;
		start(drop, "joining");
		drop.blend = larger(drop.blend, 0.05);
		drop.swings[0] -= 1.2 + hard * 0.5;
		addRing(drop.at[0], drop.at[2], clamp(0.012 + hard * 0.006, 0.012, 0.035), 22);
		nudgePool(drop.at[0] - pool.x, drop.at[2] - pool.z, clamp(0.12 + hard * 0.06, 0.12, 0.5));
	};

	const footOf = ({ radius, modes, axis }: Drop) => radius * (0.99 + modes[0] * (1.5 * axis[1] * axis[1] - 0.5));

	const land = (drop: Drop) => {
		if (act === "arriving") return splash(drop);
		const { at, speed, radius } = drop;
		const under = act === "scattered" ? 0 : surfaceAt(at[0], at[2]);
		if (under > 0.05 && at[1] - radius * 0.94 < under) return touchPool(drop);
		const foot = footOf(drop);
		if (at[1] >= foot) return;
		at[1] = foot;
		if (speed[1] > 0) return;
		if (drop.state === "falling" || drop.state === "free") {
			drop.swings[0] += speed[1] * 0.7;
			start(drop, "lying");
		}
		speed[1] = 0;
	};

	const growNeck = (drop: Drop, seconds: number) => {
		const close = 1 - ease((drop.at[1] - poolTop() - drop.radius * 0.4) / 0.5);
		drop.blend = larger(drop.blend, (0.12 + 0.22 * close) * ease(drop.clock / seconds));
	};

	const fill = (drop: Drop, rate: number, dt: number, share = 1) => {
		const full = ballVolume(setting.lanes[drop.seed].radius) * share;
		if (drop.volume < full) drop.volume += (full - drop.volume) * near(rate, dt);
	};

	const slow = (drop: Drop, dt: number) => {
		const loss = Math.exp(-dt * TABLE_LOSS);
		drop.speed[0] *= loss;
		drop.speed[2] *= loss;
		if (act === "scattered") fill(drop, 16, dt, THROWN_SHARE);
	};

	const mateOf = ({ seed, lives, clock }: Drop) => {
		const seeks = seed > 0 && seed >= smaller(setting.drops - 1, 2) && lives % 2 === 1;
		const [big] = drops;
		return seeks && clock > 1.1 && (big.state === "free" || big.thread.state === "pulled") ? big : null;
	};

	const lead: Record<DropState, (drop: Drop, dt: number) => void> = {
		inside() {},
		rising(drop, dt) {
			const eager = opens(drop) ? 2.3 : 1;
			const { from, goal, thread } = drop;
			const lane = laneOf(drop);
			drop.clock += dt * pace * eager;
			fill(drop, 1.9 * eager, dt * larger(pace, 0.2));
			const wander = ease((drop.clock - 0.9) / 3.7);
			goal[0] = from[0] + (lane[0] - from[0]) * wander;
			goal[1] = from[1] + (lane[1] - from[1]) * ease(drop.clock / 4.6);
			goal[2] = from[2] + (lane[2] - from[2]) * wander;
			spring(drop, 26, 8, dt);
			drop.blend = 0;
			growNeck(drop, 0.5);
			if (thread.state === "recoiling" || (drop.clock > 4.6 && thread.state === "none")) start(drop, "free");
		},
		free(drop, dt) {
			const { goal } = drop;
			const lane = laneOf(drop);
			const drift = story * 0.5 + drop.seed * 2.4;
			const mate = mateOf(drop);
			const drawn = mate ? ease((drop.clock - 1.1) / 1.6) : 0;
			drop.clock += dt * pace;
			goal[0] = lane[0] + 0.05 * Math.sin(drift);
			goal[1] = lane[1] + 0.06 * Math.sin(drift * 1.31 + 1);
			goal[2] = lane[2] + 0.05 * Math.cos(drift * 0.83);
			if (mate) {
				mate.clock = smaller(mate.clock, HANG - 0.8);
				for (let k = 0; k < 3; k++) goal[k] += (mate.at[k] - goal[k]) * drawn;
			}
			spring(drop, 7, 2.6, dt);
			drop.blend *= Math.exp(-dt * 14);
			if (drop.at[1] < 1.2) land(drop);
			if (drop.state === "free" && !mate && drop.clock > HANG) start(drop, "sinking");
		},
		sinking(drop, dt) {
			const { from, goal } = drop;
			drop.clock += dt * larger(pace, 0.3);
			drop.blend *= Math.exp(-dt * 14);
			const wander = ease(drop.clock / 2.6);
			goal[0] = from[0] + (clamp(from[0] * 0.35, -0.45, 0.45) - from[0]) * wander;
			goal[1] = from[1] * (1 - clamp(drop.clock / 3, 0, 1) ** 1.8);
			goal[2] = from[2] * (1 - 0.6 * wander);
			spring(drop, 26, 8, dt);
			land(drop);
		},
		joining(drop, dt) {
			const { at, goal } = drop;
			const smashed = drop.smashed || act === "falling";
			drop.clock += dt;
			drop.blend = smaller(larger(drop.blend, smaller(0.34, 0.05 + 0.42 * root(drop.clock))), drop.radius * 2.4);
			drop.volume *= 1 - near(smashed ? 24 * ease(drop.clock / 0.06) : 1.2 + 5 * ease(drop.clock / 0.7), dt);
			goal[0] = at[0] + (pool.x - at[0]) * 0.3;
			goal[1] = poolTop() * 0.35;
			goal[2] = at[2] + (pool.z - at[2]) * 0.3;
			spring(drop, smashed ? 60 : 16, 7, dt);
			if (drop.volume > 0.0006) return;
			vanish(drop);
			addRing(at[0], at[2], 0.012, 20);
		},
		absorbed(drop, dt) {
			const big = drop.into;
			if (!big || big.state === "inside" || big.state === "joining") return start(drop, "falling");
			drop.clock += dt;
			const flow = drop.volume * near(1 + 5 * ease(drop.clock / 0.5), dt);
			drop.volume -= flow;
			big.volume += flow;
			drop.blend = smaller(0.3, 0.04 + 0.4 * root(drop.clock));
			big.blend = larger(big.blend, 0.02);
			for (let k = 0; k < 3; k++) drop.goal[k] = big.at[k];
			spring(drop, 22, 6, dt);
			if (drop.volume > 0.0009) return;
			vanish(drop);
			big.swings[0] -= 1.6;
			big.swings[1] += 0.7;
		},
		held(drop, dt) {
			if (drop !== held) return start(drop, "free");
			const { goal, at, thread, radius } = drop;
			const { view } = setting;
			fill(drop, 2.6, dt);
			goal[0] = keepBetween(hand.at[0], at[1], at[2], radius, view, radius);
			goal[1] = larger(softMost(hand.at[1], view.top - radius, radius), footOf(drop));
			goal[2] = at[2];
			spring(drop, 110, 17, dt);
			drop.clock += dt;
			drop.blend *= Math.exp(-dt * 14);
			if (thread.state === "pulled" || at[1] - drop.radius * 0.6 < surfaceAt(at[0], at[2])) growNeck(drop, 0.1);
			if (thread.state !== "pulled" && drop.blend < 0.02) land(drop);
		},
		falling(drop, dt) {
			drop.speed[1] -= GRAVITY * dt;
			drop.blend *= Math.exp(-dt * 14);
			if (act === "scattered") slow(drop, dt);
			land(drop);
		},
		lying(drop, dt) {
			const { at, speed, radius } = drop;
			const x = pool.x - at[0];
			const z = pool.z - at[2];
			const far = length(x, z) + 1e-3;
			const overlap = poolWide() * 1.02 + radius - far;
			slow(drop, dt);
			const inward = (speed[0] * x + speed[2] * z) / far;
			const apart = act === "scattered" ? 3 : act === "falling" ? 14 : 0;
			const pull = apart ? smaller(-clamp(overlap * apart, 0, 4) - inward, 0) : act === "gathering" && actClock < 0 ? 0 : 7 * dt;
			speed[0] += (x / far) * pull;
			speed[2] += (z / far) * pull;
			at[1] = footOf(drop);
			if (!apart && overlap > radius * 0.3) touchPool(drop);
		},
	};

	const spotOnPool = (x: number, y: number, z: number) => {
		const far = Math.abs(x - pool.x) / poolWide();
		if (far > 1 || y > poolTop() + 0.2 || y < -0.3) return null;
		const inside = poolWide() * 0.8 * root(1 - far * far);
		return clamp(z, pool.z - inside, pool.z + inside);
	};

	const riseToHand = (dt: number) => {
		const deep = hand.active && !held && act === "resting" ? spotOnPool(hand.at[0], hand.at[1], hand.deep) : null;
		if (deep !== null) {
			const share = hill.height ? near(16, dt) : 1;
			hill.x += (hand.at[0] - hill.x) * share;
			hill.z += (deep - hill.z) * share;
		} else if (!hill.height) return;
		else if (drawn) addRing(hill.x, hill.z, hill.height * 0.26, 21);
		drawn = deep !== null;
		hillSpeed += (((deep === null ? 0 : HILL) - hill.height) * 170 - hillSpeed * 8) * dt;
		hill.height += hillSpeed * dt;
		if (deep !== null || Math.abs(hill.height) + Math.abs(hillSpeed) > 1e-3) return;
		hill.height = 0;
		hillSpeed = 0;
	};

	const reachForHand = (dt: number) => {
		if (!hand.active || held) return;
		let best: Drop | null = null;
		let nearest = 1.5;
		for (let i = 0; i < MAX_DROPS; i++) {
			const drop = drops[i];
			if (drop.state !== "rising" && drop.state !== "free" && drop.state !== "sinking") continue;
			const x = hand.at[0] - drop.at[0];
			const y = hand.at[1] - drop.at[1];
			const far = root(x * x + y * y) - drop.radius;
			if (far >= nearest) continue;
			nearest = far;
			best = drop;
		}
		if (!best) return;
		const pull = (1 - clamp(nearest / 1.5, 0, 1)) ** 1.5;
		way[0] = clamp(hand.at[0] - best.at[0], -0.8, 0.8);
		way[1] = clamp(hand.at[1] - best.at[1], -0.8, 0.8);
		way[2] = 0;
		best.speed[0] += way[0] * pull * 11 * dt;
		best.speed[1] += way[1] * pull * 11 * dt;
		if (best.thread.state === "pulled") return;
		turnAxis(best, way, 3 * pull, dt);
		const reach = pull * smaller(sizeOf(way) * 3, 1) * dt;
		const end = way[0] * best.axis[0] + way[1] * best.axis[1] < 0 ? -1 : 1;
		best.swings[0] += reach * 6;
		best.swings[1] += reach * end * 12;
	};

	const absorb = (small: Drop, big: Drop) => {
		snap(small);
		if (held === small) held = null;
		start(small, "absorbed");
		if (big.state === "free") big.clock = 0;
		small.into = big;
		small.blend = 0.04;
		for (let k = 0; k < 3; k++) way[k] = big.at[k] - small.at[k];
		turnAxis(big, way, Infinity, 1);
		const share = small.radius / big.radius;
		big.swings[0] += 4.4 * share;
		big.swings[1] += 3.2 * share;
	};

	const touchDrops = () => {
		if (act !== "resting") return;
		for (let i = 0; i < MAX_DROPS; i++)
			for (let j = i + 1; j < MAX_DROPS; j++) {
				const a = drops[i];
				const b = drops[j];
				if (!IN_THE_AIR.has(a.state) || !IN_THE_AIR.has(b.state)) continue;
				if (!touching(a, b)) continue;
				if (a.volume < b.volume) absorb(a, b);
				else absorb(b, a);
			}
	};

	const moveDrop = (drop: Drop, dt: number) => {
		if (drop.state === "inside") return;
		const { at, speed, thread } = drop;
		if (drop.state === "rising" || drop.state === "free") stayInPicture(drop, dt);
		for (let k = 0; k < 3; k++) at[k] += speed[k] * dt;
		drop.radius = ballRadius(drop.volume);
		if (drop.state === "rising" || drop.state === "held") pullThread(drop, dt);
		if (thread.state === "pulled") {
			for (let k = 0; k < 3; k++) way[k] = at[k] - thread.foot[k];
			turnAxis(drop, way, 9, dt);
		} else if (drop.state === "lying" || drop.state === "joining") turnAxis(drop, UPWARD, 6, dt);
		wobble(drop, dt);
	};

	const swallow = (index: number) => {
		const { at, radius } = beads[index];
		if (radius > 0.05) addRing(at[0], at[2], radius * 0.07, 26);
		nudgePool(at[0] - pool.x, at[2] - pool.z, radius * 0.5);
		removeBead(index);
	};

	const moveBead = (index: number, dt: number) => {
		const bead = beads[index];
		const { at, speed, radius } = bead;
		const x = pool.x - at[0];
		const z = pool.z - at[2];
		const far = length(x, z) + 1e-4;
		const floor = radius * (1 - 1.1 * radius);
		const called = act === "gathering" ? actClock > smaller(bead.patience, 0.6) : act === "resting" && (story < 3 ? actClock > 0.35 : bead.patience < 0);
		if (at[1] > floor + 0.002 || speed[1] > 0.05) speed[1] -= GRAVITY * dt;
		else {
			const loss = Math.exp(-dt * (act === "gathering" ? 1.4 : 3.6));
			speed[0] *= loss;
			speed[2] *= loss;
			if (act === "resting") bead.patience -= dt;
		}
		if (called) {
			const pull = act === "gathering" ? 9 + 16 * clamp(actClock - bead.patience, 0, 0.8) : story < 3 ? 22 : 5;
			speed[0] += (x / far) * pull * dt;
			speed[2] += (z / far) * pull * dt;
		}
		for (let k = 0; k < 3; k++) at[k] += speed[k] * dt;
		if (act !== "scattered" && far < poolWide() * 0.97 && at[1] < surfaceAt(at[0], at[2]) + radius * 0.5) return swallow(index);
		if (at[1] > floor) return;
		at[1] = floor;
		speed[1] = speed[1] < -1.2 ? -speed[1] * 0.28 : 0;
	};

	const joinBeads = () => {
		if (act === "scattered" && actClock < 0.5) return;
		for (let i = beads.length - 1; i > 0; i--)
			for (let j = i - 1; j >= 0; j--) {
				const a = beads[i];
				const b = beads[j];
				const reach = a.radius + b.radius;
				if (!within(a.at, b.at, reach * 0.96)) continue;
				const total = a.radius ** 3 + b.radius ** 3;
				const share = a.radius ** 3 / total;
				for (let k = 0; k < 3; k++) {
					b.at[k] += (a.at[k] - b.at[k]) * share;
					b.speed[k] += (a.speed[k] - b.speed[k]) * share;
				}
				b.radius = Math.cbrt(total);
				removeBead(i);
				break;
			}
	};

	const feedDrops = () => {
		for (let d = 0; d < MAX_DROPS; d++) {
			const drop = drops[d];
			if (drop.state === "inside" || drop.state === "joining" || drop.radius < 0.1) continue;
			for (let i = beads.length - 1; i >= 0; i--) {
				const { at, radius } = beads[i];
				if (!within(at, drop.at, drop.radius * 1.02 + radius * 0.6)) continue;
				drop.volume += ballVolume(radius);
				drop.swings[1] += radius * 6;
				removeBead(i);
			}
		}
	};

	const movePool = (dt: number) => {
		let out = 0;
		let leanX = 0;
		let leanZ = 0;
		for (let i = 0; i < MAX_DROPS; i++) {
			const { volume, thread, at } = drops[i];
			out += volume;
			if (thread.state !== "pulled") continue;
			leanX += clamp((at[0] - pool.x) * 0.05, -0.08, 0.08);
			leanZ += clamp((at[2] - pool.z) * 0.05, -0.08, 0.08);
		}
		for (let i = 0; i < beads.length; i++) out += ballVolume(beads[i].radius);
		rush += (5 - rush) * near(4, dt);
		pool.volume += (larger(TOTAL - out, act === "arriving" ? NO_POOL : 0.12) - pool.volume) * near(act === "falling" || act === "scattered" ? 24 : rush, dt);
		pool.bounce -= ((pool.squash + smaller(turnSpeed * turnSpeed * 0.008, 0.2)) * 62 + pool.bounce * 3.4) * dt;
		pool.squash = clamp(pool.squash + pool.bounce * dt, -0.55, 0.4);
		pool.speedX += ((leanX - pool.x) * 30 - pool.speedX * 5) * dt;
		pool.speedZ += ((leanZ - pool.z) * 30 - pool.speedZ * 5) * dt;
		pool.x += pool.speedX * dt;
		pool.z += pool.speedZ * dt;
	};

	const ripplePool = (dt: number) => {
		for (let k = 0; k < 4; k++) {
			const pair = k < 2 ? 0 : 2;
			const angle = turn * (k < 2 ? 2 : 3);
			const still = REST_LOBES[k] * Math.cos(angle) + (k % 2 ? -REST_LOBES[pair] : REST_LOBES[pair + 1]) * Math.sin(angle);
			const goal = still + 0.018 * Math.sin(story * 0.37 * (1 + k * 0.23) + k * 1.7);
			pool.swings[k] += ((goal - pool.lobes[k]) * (k < 2 ? 46 : 110) - pool.swings[k] * (k < 2 ? 2.2 : 3.4)) * dt;
			pool.lobes[k] = clamp(pool.lobes[k] + pool.swings[k] * dt, -0.3, 0.3);
		}
		for (let i = 0; i < MAX_RINGS - 1; i++) {
			const ring = rings[i];
			if (!ring.height) continue;
			if (!i && splashed && actClock < RIM_LASTS) ring.radius = 0.82 * poolWide() * (1 - ease((actClock - 0.24) / (RIM_LASTS - 0.24)));
			else ring.radius += dt * 0.62;
			ring.height *= Math.exp(-dt * 1.5);
			ring.narrow += (3 - ring.narrow) * near(2.4, dt);
			if (ring.height < 2e-5) ring.height = 0;
		}
	};

	const rotateLobes = (first: 0 | 2, angle: number) => {
		const a = pool.lobes[first];
		const b = pool.lobes[first + 1];
		pool.lobes[first] = a * Math.cos(angle) + b * Math.sin(angle);
		pool.lobes[first + 1] = b * Math.cos(angle) - a * Math.sin(angle);
	};

	const turnDrop = (drop: Drop, angle: number, share: number) => {
		const { state, thread } = drop;
		const cos = Math.cos(angle);
		const sin = Math.sin(angle);
		if (thread.state !== "none") {
			rotate(thread.foot, cos, sin);
			rotate(thread.bend, cos, sin);
			rotate(thread.sway, cos, sin);
			rotate(thread.tip, cos, sin);
		}
		if (state === "inside" || state === "held") return;
		drop.turned += angle;
		rotate(drop.from, cos, sin);
		if (state === "falling" && share < 1) return;
		const part = state === "lying" || state === "joining" ? angle : angle * share;
		const partCos = Math.cos(part);
		const partSin = Math.sin(part);
		rotate(drop.at, partCos, partSin);
		if (state === "rising" || state === "free") drop.at[0] = keepBetween(drop.at[0], drop.at[1], drop.at[2], drop.radius, setting.view, 0.12);
		rotate(drop.speed, partCos, partSin);
		rotate(drop.axis, partCos, partSin);
	};

	const turnTable = (angle: number, share: number) => {
		const cos = Math.cos(angle);
		const sin = Math.sin(angle);
		const { x: poolX, z: poolZ } = pool;
		turn += angle;
		pool.x = poolX * cos + poolZ * sin;
		pool.z = poolZ * cos - poolX * sin;
		for (let i = 0; i < beads.length; i++) {
			rotate(beads[i].at, cos, sin);
			rotate(beads[i].speed, cos, sin);
		}
		for (let i = 0; i < MAX_DROPS; i++) turnDrop(drops[i], angle, share);
		for (const ring of rings) {
			const { x, z } = ring;
			ring.x = x * cos + z * sin;
			ring.z = z * cos - x * sin;
		}
		rotateLobes(0, angle * 2);
		rotateLobes(2, angle * 3);
	};

	const moveTable = (dt: number) => {
		if (table === "free") turnSpeed *= Math.exp(-dt * 1.8);
		else {
			const rate = table === "held" ? 22 : 8.4;
			turnSpeed += ((turnGoal - turn) * rate - turnSpeed * 2) * rate * dt;
		}
		if (table === "returning" && Math.abs(turnGoal - turn) + Math.abs(turnSpeed) < 0.004) table = "free";
		if (Math.abs(turnSpeed) > 1e-3) turnTable(turnSpeed * dt, TRAIL);
	};

	const roomTo = (x: number, z: number) => {
		const { left, right, near: front, far: back } = setting.fence;
		return smaller(((x < 0 ? left : right) - pool.x) / x, ((z < 0 ? back : front) - pool.z) / z);
	};

	const change = (next: typeof act) => {
		act = next;
		actClock = 0;
		splashed = false;
	};

	const throwBead = (angle: number, size: number, from: number, to: number, jump: number) => {
		const x = Math.cos(angle);
		const z = Math.sin(angle);
		const push = (smaller(to, larger(roomTo(x, z), 1.15 + size)) - from) / (0.28 + (2.56 * jump) / GRAVITY);
		const deep = larger(surfaceAt(pool.x + x * from, pool.z + z * from) - size * 1.2, size);
		addBead(pool.x + x * from, jump ? deep : size, pool.z + z * from, x * push, jump, z * push, size, 0.05 + random() * 0.55);
	};

	const throwBeads = (count: number) => {
		const wide = poolWide();
		for (let i = 0; i < count; i++) {
			const angle = i * 2.39996 + random() * 0.5;
			const size = 0.022 + 0.092 * random() ** 2.4;
			const edge = 1.15 + size;
			const to = edge + (roomTo(Math.cos(angle), Math.sin(angle)) - edge) * random();
			throwBead(angle, size, wide * (0.6 + 0.34 * random()), to, random() < 0.62 ? 1.6 + random() * 5.8 : 0);
		}
	};

	const throwCrown = () => {
		const wide = poolWide();
		crowned = true;
		for (let i = 0; i < 26; i++) {
			const size = 0.02 + 0.055 * random() ** 1.6;
			throwBead(i * 2.39996 + random() * 0.3, size, wide * (1.02 + 0.08 * random()), wide * (1.2 + 0.6 * random()), 1 + 2.6 * random());
		}
	};

	const spotFor = (seed: number, angle: number): [number, number] => {
		const { left, right, near: front, far: back } = setting.fence;
		const radius = setting.lanes[seed].radius * 0.84;
		const across = (Math.cos(angle) * (right - left)) / 5;
		const long = length(across, Math.sin(angle));
		const x = across / long;
		const flat = (Math.sin(angle) / long) * 0.6;
		const far = smaller(smaller((x < 0 ? left + radius : right - radius) / x, (flat < 0 ? back : front - 0.3) / flat), 2.6);
		const clear = 1 + radius;
		const deep = larger(Math.abs(flat) * far, root(larger(clear * clear - (x * far) ** 2, 0)));
		return [x * far, flat < 0 ? -deep : deep];
	};

	const splash = (drop: Drop) => {
		if (drop.at[1] > footOf(drop)) return;
		change("resting");
		story = 0;
		rush = 30;
		pool.squash = 0.3;
		pool.bounce = -7;
		drop.smashed = true;
		drop.blend = 0.3;
		start(drop, "joining");
		splashed = true;
		crowned = false;
		nextRing = 0;
		addRing(0, 0, 0.07, 9);
		addRing(0, 0, 0.03, 17);
		nudgePool(0.6, 0.4, 0.5);
	};

	const throwDrop = (drop: Drop, angle: number) => {
		const { at, speed, modes, swings, seed } = drop;
		const [x, z] = spotFor(seed, angle);
		const from = (poolWide() * 0.6) / length(x, z);
		drop.volume = larger(drop.volume, ballVolume(setting.lanes[seed].radius) * 0.08);
		drop.radius = ballRadius(drop.volume);
		at[0] = pool.x + x * from;
		at[1] = larger(poolTop() * 0.45, drop.radius * 0.86);
		at[2] = pool.z + z * from;
		speed[0] = (x - at[0]) * TABLE_LOSS;
		speed[1] = 3.6 + 0.4 * seed;
		speed[2] = (z - at[2]) * TABLE_LOSS;
		modes.fill(0);
		swings[0] = 1.5;
		swings[1] = 0.8;
		swings[2] = 0;
		drop.into = null;
		drop.blend = 0.3;
		start(drop, "falling");
	};

	const hopTo = (drop: Drop, angle: number) => {
		const { at, speed, seed } = drop;
		const [x, z] = spotFor(seed, angle);
		speed[0] = (x - at[0]) * TABLE_LOSS;
		speed[1] = 2.2 + random();
		speed[2] = (z - at[2]) * TABLE_LOSS;
		start(drop, "falling");
	};

	const nearestOf = (angles: number[], angle: number) => {
		let best = 0;
		for (let i = 1; i < angles.length; i++) if (Math.cos(angles[i] - angle) > Math.cos(angles[best] - angle)) best = i;
		return best;
	};

	const burst = () => {
		const open = [...THROWN_TO];
		for (const { speed } of beads) speed[1] = larger(speed[1], 1.2 + random() * 3);
		throwBeads(44);
		for (const drop of drops) {
			if (drop.state !== "lying") continue;
			const nearest = nearestOf(open, Math.atan2(drop.at[2] - pool.z, drop.at[0] - pool.x));
			hopTo(drop, open.splice(nearest, 1)[0]);
		}
		for (let i = 0; i < setting.drops; i++) {
			const drop = drops[i];
			if (drop.state === "inside" || drop.state === "joining") throwDrop(drop, open.shift() ?? 0);
		}
		addRing(pool.x, pool.z, 0.03, 17);
		pool.bounce += 5;
		nudgePool(0.7, 0.5, 1.4);
		change("scattered");
	};

	const direct = (dt: number) => {
		const before = actClock;
		actClock += dt;
		if (!crowned && act === "resting" && actClock > 0.06 && pool.bounce > 0) throwCrown();
		if (act === "falling") {
			const airborne = drops.some((drop) => drop.state === "falling" && drop.volume > 0.04);
			if (!hitClock && !airborne) {
				hitClock = actClock;
				pool.bounce -= 8;
			}
			if (hitClock && actClock > hitClock + 0.13) burst();
		} else if (act === "scattered") {
			if (before < STILL_AT && actClock >= STILL_AT) flash = 1;
			if (actClock > STILL_AT + 0.4) change("gathering");
		} else if (act === "gathering" && actClock > 0.3 && drops[0].state === "inside") {
			change("resting");
			story = 0;
			for (const drop of drops) drop.due = FIRST_RISE[drop.seed];
		}
	};

	const tell = (dt: number) => {
		if (act !== "resting") return;
		story += dt * pace;
		for (let i = 0; i < MAX_DROPS; i++) {
			const drop = drops[i];
			const { seed, state, due } = drop;
			if (seed >= setting.drops) {
				if (state === "rising" || state === "free") {
					snap(drop);
					start(drop, "sinking");
				}
				continue;
			}
			if (story < due || state !== "inside") continue;
			const [x, , z] = setting.lanes[seed].at;
			wake(drop, clamp(x * 0.5, -0.5, 0.5), clamp(z * 0.7, -0.35, 0.35));
			drop.due = larger(drop.lives === 1 ? SECOND_RISE[seed] : due + PERIOD, story + 1);
		}
	};

	const step = (dt: number, tempo: number) => {
		pace = tempo;
		direct(dt);
		tell(dt);
		reachForHand(dt);
		riseToHand(dt);
		for (let i = 0; i < MAX_DROPS; i++) {
			const drop = drops[i];
			lead[drop.state](drop, dt);
			moveDrop(drop, dt);
			recoil(drop, dt);
		}
		touchDrops();
		for (let i = beads.length - 1; i >= 0; i--) moveBead(i, dt);
		if (beads.length > 1) joinBeads();
		if (beads.length > 0) feedDrops();
		movePool(dt);
		ripplePool(dt);
		moveTable(dt);
		flash = flash < 1e-3 ? 0 : flash * Math.exp(-dt * 9);
	};

	const layDown = () => {
		const { left, right, near: front, far: back } = setting.fence;
		clear();
		laid = true;
		change("scattered");
		for (let i = 0; i < 40; i++) {
			const angle = i * 2.39996 + 0.4;
			const far = 0.75 + 1.5 * root((i + 0.5) / 40);
			const size = 0.022 + 0.09 * random() ** 2;
			const x = Math.cos(angle) * far * 1.15;
			const room = smaller(1, (x < 0 ? -left : right) / 2.6);
			addBead(x * room, size, clamp(Math.sin(angle) * far * 0.8, back, front), 0, 0, 0, size, 0.15 + far * 0.22 + random() * 0.2);
		}
		for (let i = 0; i < setting.drops; i++) {
			const drop = drops[i];
			const [x, z] = spotFor(i, THROWN_TO[i]);
			drop.volume = ballVolume(setting.lanes[i].radius) * THROWN_SHARE;
			drop.radius = ballRadius(drop.volume);
			drop.at[0] = x;
			drop.at[2] = z;
			drop.blend = 0;
			drop.speed.fill(0);
			drop.swings.fill(0);
			drop.modes.fill(0);
			drop.modes[0] = FLAT[0];
			standUp(drop);
			drop.at[1] = footOf(drop);
			start(drop, "lying");
		}
		pool.volume = 0.5;
	};

	const clear = () => {
		while (beads.length) removeBead(beads.length - 1);
		for (const drop of drops) {
			vanish(drop);
			drop.thread.state = "none";
			drop.due = FIRST_RISE[drop.seed];
			drop.lives = 0;
		}
		for (const ring of rings) ring.height = 0;
		Object.assign(pool, { x: 0, z: 0, speedX: 0, speedZ: 0, squash: 0, bounce: 0 });
		for (let k = 0; k < 4; k++) {
			pool.lobes[k] = REST_LOBES[k];
			pool.swings[k] = 0;
		}
		held = null;
		seeHand(NOBODY);
		hillSpeed = 0;
		drawn = false;
		posed = false;
		settling = false;
		laid = false;
		splashed = false;
		crowned = true;
		table = "free";
		rush = 5;
		story = 0;
		turn = 0;
		turnSpeed = 0;
		flash = 0;
		random = dice(SEED);
	};

	const limberUp = () => {
		const drop = drops[0];
		seeHand(CLOSE_BY);
		wake(drop, 0, 0);
		beginThread(drop);
		drop.thread.volume = 0;
		for (let i = 0; i < 60; i++) step(LONGEST_STEP, 1);
		clear();
	};

	const arrive = () => {
		clear();
		const drop = drops[0];
		drop.volume = TOTAL;
		drop.radius = ballRadius(TOTAL);
		drop.at[0] = 0;
		drop.at[1] = setting.view.top + drop.radius + 1.4;
		drop.at[2] = 0;
		drop.speed.fill(0);
		drop.speed[1] = -6;
		drop.modes.fill(0);
		drop.modes[0] = 0.08;
		drop.swings.fill(0);
		drop.blend = 0;
		standUp(drop);
		pool.volume = NO_POOL;
		start(drop, "falling");
		change("arriving");
	};

	const settle = (steps = Infinity, watch?: () => void) => {
		if (posed || !settling) arrive();
		settling = true;
		for (let i = 0; i < steps && !posed; i++) {
			step(LONGEST_STEP, 1);
			watch?.();
			posed = act === "resting" && story >= TABLEAU;
		}
		return posed;
	};

	const keepInside = (drop: Drop) => {
		const { at, thread, radius, state } = drop;
		const { fence, open } = setting;
		const x = state === "lying" ? clamp(at[0], fence.left + radius, fence.right - radius) : keepBetween(at[0], at[1], at[2], radius, open, 0.1);
		thread.tip[0] += x - at[0];
		at[0] = x;
	};

	const pose = (angle = 0) => {
		const to = turn + angle;
		if (laid) layDown();
		else if (posed) settle();
		else return;
		if (!to) return;
		turnTable(to, 1);
		for (const drop of drops) if (drop.state !== "inside") keepInside(drop);
		for (const { at, radius } of beads) at[0] = clamp(at[0], setting.fence.left + radius, setting.fence.right - radius);
	};

	limberUp();

	return {
		pool,
		drops,
		rings,
		beads,
		poolHigh,
		poolWide,
		settle,
		get flash() {
			return flash;
		},
		get posed() {
			return posed;
		},
		get held() {
			return held;
		},
		arrive,
		pose,
		advance(dt: number, now: Hand) {
			seeHand(now);
			posed = false;
			settling = false;
			laid = false;
			const time = smaller(dt, 0.07);
			const steps = Math.ceil(time / LONGEST_STEP);
			for (let i = 0; i < steps; i++) step(time / steps, setting.pace || (story < TABLEAU ? 1 : 0));
		},
		letGo() {
			if (act === "falling" || act === "arriving") return;
			if (act === "scattered") return burst();
			held = null;
			change("falling");
			hitClock = 0;
			for (const drop of drops) {
				if (drop.state === "inside" || drop.state === "joining") continue;
				for (let k = 0; k < 3; k++) drop.speed[k] = clamp(drop.speed[k], -2.5, 2.5);
				snap(drop);
				start(drop, "falling");
			}
			pool.bounce -= 1.6;
			addRing(pool.x, pool.z, 0.02, 20);
		},
		toggleRest() {
			if (laid) return settle();
			layDown();
		},
		poke(x: number, z: number, force: number) {
			addRing(x, z, 0.014 * force, 22);
			nudgePool(x - pool.x, z - pool.z, 0.3 * force);
		},
		tap(x: number, y: number, z: number) {
			const hit = drops.find((drop) => drop.volume > 0.001 && length(x - drop.at[0], y - drop.at[1]) < drop.radius * 1.15);
			if (hit) {
				hit.swings[0] -= 1.6;
				hit.swings[1] += 1.4;
				hit.speed[1] += 0.4;
				return;
			}
			const deep = spotOnPool(x, y, z);
			if (deep === null) return;
			addRing(x, deep, 0.034, 19);
			nudgePool(x - pool.x, deep - pool.z, 0.5);
		},
		lift(way: number) {
			const drop = drops.find(({ state }) => state === "rising" || state === "free");
			if (drop) drop.speed[1] = clamp(drop.speed[1] + way * 1.6, -3.2, 3.2);
		},
		takeTable() {
			table = "held";
			turnFrom = turnGoal = turn;
		},
		turnTo(angle: number) {
			turnGoal = turnFrom + angle;
		},
		leaveTable(thrown: boolean, back: boolean) {
			if (table !== "held") return;
			table = back ? "returning" : "free";
			turnGoal = turnFrom;
			turnSpeed = thrown ? clamp(turnSpeed, -FASTEST_TURN, FASTEST_TURN) : 0;
		},
		push(angle: number) {
			if (table === "free") turnSpeed = clamp(turnSpeed + angle * 2.4, -5, 5);
		},
		grab(x: number, y: number, fromPool: boolean) {
			if (act === "arriving") return;
			let best: Drop | null = null;
			let nearest = 0.16;
			for (const drop of drops) {
				if (drop.state === "inside" || drop.state === "joining" || drop.state === "absorbed") continue;
				const far = length(x - drop.at[0], y - drop.at[1]) - drop.radius;
				if (far >= nearest) continue;
				nearest = far;
				best = drop;
			}
			if (!best && fromPool && act === "resting" && Math.abs(x - pool.x) < poolWide() && y < poolTop() + 0.12 && y > -0.05) {
				best = drops.find(({ seed, state }) => seed < setting.drops && state === "inside") ?? null;
				if (best) wake(best, clamp(x, -0.6, 0.6), 0.1);
			}
			if (best) start(best, "held");
			held = best;
		},
		release(thrown: Vec | null) {
			const drop = held;
			if (!drop) return;
			held = null;
			for (let k = 0; k < 3; k++) drop.speed[k] = thrown ? clamp(thrown[k], -9, 9) : 0;
			if (drop.thread.state === "pulled" || drop.blend > 0.05) {
				start(drop, "rising");
				drop.clock = 2.4;
			} else start(drop, "free");
		},
	};
}

export type LiquidMetal = ReturnType<typeof createMetal>;
