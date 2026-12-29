import type { Metrics } from "@/hooks/use-animation-loop";
import { DRAFT, HULL, PRINT, PRINT_SPAN } from "./tidal-boat";
import type { Sheet, Shot } from "./tidal-sea";
import { BOAT_HEADING, FOAM } from "./tidal-shaders";
import { LAP, LIP, RING, loudest } from "./tidal-waves";
import { HORIZON, SUN_AT } from "./tidal-weather";

const FULL_TURN = Math.PI * 2;
const STEP = 1 / 60;
const POINTS = 4;
const FIRST_LIGHT = 77;

const EYE = 3.3;
const CLEARANCE = { least: 1.6, soft: 0.8 };
export const REACH = { up: 0.075, down: -0.05 };
const LEAN = { x: 0.05, y: 0.012 };
const MOST = { pitch: 0.024, roll: 0.026 };
const WALK_BACK = 1.7;
const HOME_AFTER = 1.4;
const GLIDES = 0.7;
const ARRIVES = 1.2;
const A_WHILE = 60;
const GUST = 1.4;

const BOAT_AWAY = 122;
const BOAT_LONG = HULL.length * 0.42;
const BOAT_WIDE = HULL.beam * 0.5;
const LAMP = { low: 0.45, near: 1.2, signal: 2.6 };
const BIG_ONE = { speed: 16, length: 92, width: 34, height: 4.7, spread: 130, until: 110, passes: 20 };
const SPLASH = { height: 0.72, rises: 0.2, fades: 1.2, ends: 4.6, again: 1.4, still: 0.45, reach: 160 };
const RING_ROWS = ["ring0", "ring1", "ring2"] as const;
const FAR_OUT = { x: 0, z: -160, heading: 0.08 };
const PIXELS = { most: 3.7e6, fewer: 2.4e6, share: 0.45, growth: 1.5 };
const TEMPO = { starts: 2000, changes: 300, frames: 50, most: 1200, slow: 20, good: 13, slowest: 60, gain: 0.35, tries: 4 };

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

const ease = (value: number) => {
	const t = clamp(value, 0, 1);
	return t * t * (3 - 2 * t);
};

const texelAt = (share: number) => Math.round(clamp(0.5 + 0.75 * share, 0, 1) * FOAM.size);

const uprightness = (aspect: number) => ease((1.25 - aspect) / 0.6);
export const viewHeight = (aspect: number) => 0.347 + 0.13 * uprightness(aspect);

const put = (row: Float32Array, a: number, b: number, c: number, d: number) => {
	row[0] = a;
	row[1] = b;
	row[2] = c;
	row[3] = d;
};

const glide = (at = 0) => ({ at, goal: at });

const follow = (part: ReturnType<typeof glide>, dt: number, lag: number) => {
	if (part.at === part.goal) return;
	const left = (part.at - part.goal) * Math.exp(-dt / lag);
	part.at = Math.abs(left) < 1e-5 ? part.goal : part.goal + left;
};

const hasArrived = (part: ReturnType<typeof glide>) => part.at === part.goal;

const spring = (rate: number, damping: number, feels: number[] = [], most = 1000) => ({ at: 0, speed: 0, goal: 0, rate, damping, feels, most });
type Spring = ReturnType<typeof spring>;

const reached = (part: Spring, since: number) => part.at + part.speed * since;

const pull = (part: Spring, dt: number) => {
	part.speed += (part.rate * part.rate * (part.goal - part.at) - 2 * part.damping * part.rate * part.speed) * dt;
	part.at += part.speed * dt;
};

const join = (part: Spring) => {
	part.at = part.goal;
	part.speed = 0;
};

const floater = (soon: number, heave: Spring, pitch: Spring, roll: Spring) => ({ soon, heave, pitch, roll, parts: [heave, pitch, roll], x: new Float64Array(4), z: new Float64Array(4), driftX: 0, driftZ: 0 });
type Floater = ReturnType<typeof floater>;

const standOn = ({ x, z }: Floater, points: [number, number][]) => {
	x.set(points.map((point) => point[0]));
	z.set(points.map((point) => point[1]));
};

interface Launch {
	wave: typeof BIG_ONE;
	x: number;
	z: number;
	heading: number;
}

const calm = () => ({ x: 0, z: 1, front: 0, height: 0, age: -1, k: 0, narrow: 0, aside: 0, spread: 0, speed: 0, most: 0, until: 0, passes: 0, kept: 1, next: null as Launch | null });
type Packet = ReturnType<typeof calm>;

const launch = (packet: Packet, { wave, x, z, heading }: Launch) => {
	packet.x = Math.sin(heading);
	packet.z = Math.cos(heading);
	packet.front = x * packet.x + z * packet.z;
	packet.aside = x * packet.z - z * packet.x;
	packet.age = 0;
	packet.height = 0;
	packet.kept = 1;
	packet.next = null;
	packet.most = wave.height;
	packet.speed = wave.speed;
	packet.until = wave.until;
	packet.passes = wave.passes;
	packet.k = FULL_TURN / wave.length;
	packet.narrow = 1 / wave.width;
	packet.spread = 1 / wave.spread;
};

const send = (packet: Packet, next: Launch) => {
	if (packet.age < 0) launch(packet, next);
	else packet.next = next;
};

const moveOn = (packet: Packet) => {
	if (packet.age < 0) return;
	packet.age += STEP;
	packet.front += packet.speed * STEP;
	if (packet.next && packet.front > packet.passes) packet.kept = Math.max(0, packet.kept - STEP / 0.4);
	packet.height = packet.most * packet.kept * ease(packet.age / 1.3) * (1 - ease((packet.front - packet.until) / 60 + 1));
	if (packet.front < packet.until && packet.kept > 0) return;
	packet.age = -1;
	packet.height = 0;
	if (packet.next) launch(packet, packet.next);
};

const report = (packet: Packet, since: number, front: Float32Array, shape: Float32Array) => {
	front[3] = packet.height;
	if (packet.height === 0) return;
	put(front, packet.x, packet.z, packet.front + packet.speed * since, packet.height);
	put(shape, packet.k, packet.narrow, packet.aside, packet.spread);
};

const splash = () => ({ x: 0, z: 0, scale: 1, front: 0, height: 0, age: -1 });
type Splash = ReturnType<typeof splash>;

const spreadOut = (ring: Splash, dt: number) => {
	if (ring.age < 0) return;
	ring.age += dt;
	ring.front = ring.scale * (RING.start + RING.swift * ring.age);
	ring.height = ring.scale * SPLASH.height * ease(ring.age / SPLASH.rises) * Math.exp(-ring.age / SPLASH.fades);
	if (ring.age < SPLASH.ends) return;
	ring.age = -1;
	ring.height = 0;
};

const hit = (ring: Splash, x: number, z: number, age: number) => {
	ring.x = x;
	ring.z = z;
	ring.scale = clamp(RING.near * Math.hypot(x, z), RING.least, RING.most);
	ring.age = 0;
	spreadOut(ring, age);
};

export function createTempo() {
	const box = { shown: 0, pixels: 0 };
	const trial = { from: 0, frames: 0, slow: 0, enough: 0, pixels: 0, tries: 0, isProven: false, isOver: false };
	let most = PIXELS.most;

	const measureFrom = (from: number) => {
		trial.from = from;
		trial.frames = 0;
	};

	return {
		fit({ width, height, bufferWidth, bufferHeight }: Metrics) {
			box.shown = width * height;
			box.pixels = bufferWidth * bufferHeight;
			if (trial.pixels > 0 && box.pixels > trial.pixels * PIXELS.growth) {
				Object.assign(trial, { from: 0, slow: 0, enough: 0, pixels: 0, tries: 0, isProven: false, isOver: false });
				most = PIXELS.most;
			}
			return Math.min(1, Math.sqrt(most / box.pixels));
		},
		isOff(now: number, isMoving: boolean) {
			if (trial.isOver) return false;
			if (trial.from === 0) measureFrom(now + TEMPO.starts);
			const passed = now - trial.from;
			if (passed < 0) return false;
			if (!isMoving) measureFrom(now);
			if (!isMoving || (++trial.frames < TEMPO.frames && passed < TEMPO.most)) return false;
			const frame = passed / trial.frames;
			measureFrom(now);
			if (trial.enough > 0) {
				const helps = frame < trial.enough || frame > TEMPO.slowest;
				trial.isOver = trial.isProven || !helps || ++trial.tries === TEMPO.tries;
				if (trial.isOver && helps) return false;
				trial.isProven = helps;
				trial.slow = trial.enough = 0;
				most = PIXELS.most;
				measureFrom(now + TEMPO.changes);
				return true;
			}
			const before = Math.min(trial.slow, frame);
			trial.slow = frame > TEMPO.slow ? frame : 0;
			trial.isProven &&= trial.slow > 0;
			if (before <= TEMPO.slow) return false;
			measureFrom(now + TEMPO.changes);
			const had = Math.min(most, box.pixels);
			most = Math.min(PIXELS.fewer, box.shown * Math.max(PIXELS.share, TEMPO.good / before));
			trial.enough = Math.max(TEMPO.slow, before * (1 - TEMPO.gain * (1 - most / had)));
			trial.pixels = box.pixels;
			return true;
		},
	};
}

export const calmChop = (swellHeight: number, choppiness: number) => Math.min(choppiness, 0.25 * choppiness + 1.5 / Math.max(swellHeight, 0.1));

export interface Look {
	swellHeight: number;
	choppiness: number;
	speed: number;
	boat: boolean;
	still: boolean;
	steady: boolean;
}

export type Voyage = ReturnType<typeof createVoyage>;

export function createVoyage() {
	const waves = loudest();
	const phases = new Float64Array(waves.size.length);
	const probe = { x: new Float64Array(POINTS), z: new Float64Array(POINTS), y: new Float64Array(POINTS), dx: new Float64Array(POINTS), dz: new Float64Array(POINTS) };
	const eye = floater(0.62, spring(2.6, 0.9, [0.28, 0.28, 0.28, 0.28]), spring(1.8, 0.8, [0.014, -0.014, 0, 0], MOST.pitch), spring(1.6, 0.7, [0, 0, -0.03, 0.03], MOST.roll));
	const boat = floater(0.25, spring(3.2, 0.6, [0.3, 0.3, 0.2, 0.2]), spring(2.7, 0.5, [0.5 / BOAT_LONG, -0.5 / BOAT_LONG, 0, 0]), spring(1.9, 0.32, [0, 0, -0.45 / BOAT_WIDE, 0.45 / BOAT_WIDE]));
	const under = { x: new Float64Array(1), z: new Float64Array(1) };
	const letters = spring(3.8, 0.88);
	const spot = { x: 0, z: 0 };
	const sight = { yaw: NaN, wide: 0 };
	const turn = { yaw: 0, pitch: 0, yawSpeed: 0, pitchSpeed: 0, held: false, rested: 0 };
	const lean = { x: glide(), y: glide() };
	const lens = { spanX: 1, spanY: 1, low: 0, yaw: 0, pixel: 1, scale: 1, roll: 0, boat: 1 };
	const big = calm();
	const rings = Array.from({ length: RING.many }, splash);
	const title = { rise: 0, tilt: 0, sunk: 0, pan: 0 };
	const mood = { gust: glide(1), lamp: glide(LAMP.low), answered: 9, isNoticed: false };
	const print = { x: 0, y: 0, wide: 0, high: 0 };
	const wedge = { left: 0, low: 0, right: FOAM.size, top: FOAM.size };
	const shot: Shot = { print, wedge, spray: "always", isWashed: false };
	let time = FIRST_LIGHT;
	let soon = 0;
	let owed = 0;
	let seen = 0;
	let boatScale = 0;
	let boatAside = 0;
	let boatFoot = 0;
	let arrival: "waiting" | "rising" | "over" = "over";
	standOn(eye, [[0, -5], [0, 5], [4, 0], [-4, 0]]);

	const lookAhead = (seconds: number) => {
		soon = seconds;
		const laps = (time + seconds) / LAP;
		for (let i = 0; i < phases.length; i++) phases[i] = waves.phase[i] - FULL_TURN * ((waves.laps[i] * laps) % 1);
	};

	const lift = (points: number, look: Look) => {
		for (let point = 0; point < points; point++) {
			const x = probe.x[point];
			const z = probe.z[point];
			let y = 0;
			let dx = 0;
			let dz = 0;
			for (let i = 0; i < phases.length; i++) {
				const angle = waves.x[i] * x + waves.z[i] * z + phases[i];
				const aside = -waves.reach[i] * Math.sin(angle);
				y += waves.size[i] * Math.cos(angle);
				dx += waves.x[i] * aside;
				dz += waves.z[i] * aside;
			}
			y *= look.swellHeight;
			let [sentX, sentZ, peak] = [0, 0, 0];
			if (big.height > 0) {
				const along = x * big.x + z * big.z - big.front - big.speed * soon;
				const across = x * big.z - z * big.x - big.aside;
				const high = big.height * Math.exp(-((along * big.narrow) ** 2) - (across * big.spread) ** 2);
				const turn = along * big.k;
				peak = high * Math.exp(-LIP.narrow * turn * turn);
				const aside = peak * (LIP.lean - LIP.pinch * along) - 0.9 * high * Math.sin(turn);
				y += high * Math.cos(turn);
				sentX += big.x * aside;
				sentZ += big.z * aside;
			}
			for (let i = 0; i < rings.length; i++) {
				const ring = rings[i];
				if (ring.height === 0) continue;
				const k = RING.wave / ring.scale;
				const wayX = x - ring.x;
				const wayZ = z - ring.z;
				const far = Math.max(Math.sqrt(wayX * wayX + wayZ * wayZ), 0.01);
				const turn = (far - ring.front - ring.scale * RING.swift * soon) * k;
				const high = ring.height * Math.exp(-0.35 * turn * turn);
				const aside = (-0.6 * high * Math.sin(turn) * Math.min(k * far, 1)) / far;
				y += high * Math.cos(turn);
				sentX += wayX * aside;
				sentZ += wayZ * aside;
			}
			const chop = look.swellHeight * look.choppiness * (1 - LIP.calm * peak);
			probe.y[point] = y;
			probe.dx[point] = dx * chop + sentX;
			probe.dz[point] = dz * chop + sentZ;
		}
	};

	const liftBelow = ({ x, z }: Pick<Floater, "x" | "z">, look: Look) => {
		probe.x.set(x);
		probe.z.set(z);
		lift(x.length, look);
		for (let point = 0; point < x.length; point++) {
			probe.x[point] -= probe.dx[point];
			probe.z[point] -= probe.dz[point];
		}
		lift(x.length, look);
	};

	const weigh = (part: Spring) => {
		let sum = 0;
		for (let point = 0; point < part.feels.length; point++) sum += part.feels[point] * probe.y[point];
		part.goal = part.most * Math.tanh(sum / part.most);
	};

	const feel = (body: Floater, look: Look) => {
		lookAhead(body.soon);
		liftBelow(body, look);
		for (let i = 0; i < body.parts.length; i++) weigh(body.parts[i]);
		body.driftX = probe.dx[3];
		body.driftZ = probe.dz[3];
	};

	const rock = (body: Floater, look: Look) => {
		feel(body, look);
		for (let i = 0; i < body.parts.length; i++) pull(body.parts[i], STEP);
	};

	const settle = (look: Look) => {
		for (const body of [eye, boat]) {
			feel(body, look);
			body.parts.forEach(join);
		}
	};

	const standFar = () => {
		big.height = big.most;
		big.front = -124;
	};

	const pose = (look: Look) => {
		if (big.height > 0 && look.still && (look.steady || letters.goal > 0)) standFar();
		settle(look);
	};

	const keepDry = (high: number, look: Look) => {
		let sent = big.height;
		for (let i = 0; i < rings.length; i++) sent += rings[i].height;
		const share = look.swellHeight > 1 ? 1 : Math.min(1, sent);
		if (share === 0) return high;
		lookAhead(owed);
		liftBelow(under, look);
		const missing = probe.y[0] + CLEARANCE.least - high;
		const nearly = Math.max(CLEARANCE.soft - Math.abs(missing), 0);
		return high + share * (Math.max(missing, 0) + (nearly * nearly) / (4 * CLEARANCE.soft));
	};

	const floatLetters = (dt: number) => {
		if (big.height === 0 && letters.at === 0 && letters.speed === 0) return;
		letters.goal = big.height === 0 ? 0 : (1.15 * ease((big.front + 116) / 34) * (1 - ease((big.front + 18) / 14)) * big.height) / BIG_ONE.height;
		if (letters.goal !== 0 || Math.abs(letters.at) + Math.abs(letters.speed) > 0.003) return pull(letters, dt);
		join(letters);
		if (arrival === "rising") arrival = "over";
	};

	const isAway = () => !turn.held && (turn.yaw !== 0 || turn.pitch !== 0 || turn.yawSpeed !== 0 || turn.pitchSpeed !== 0);

	const faceHome = () => {
		turn.yaw = turn.pitch = turn.yawSpeed = turn.pitchSpeed = 0;
	};

	const swing = (dt: number, look: Look) => {
		if (!isAway()) return;
		turn.rested += dt;
		const homing = ease((turn.rested - HOME_AFTER) / 0.8);
		if (look.steady) return homing > 0 ? faceHome() : undefined;
		const kept = Math.exp((-dt * (1 - homing)) / GLIDES);
		const away = turn.yaw - Math.round(turn.yaw / FULL_TURN) * FULL_TURN;
		turn.yawSpeed = turn.yawSpeed * kept - homing * WALK_BACK * (WALK_BACK * away + 2 * turn.yawSpeed) * dt;
		turn.pitchSpeed = turn.pitchSpeed * kept - homing * WALK_BACK * (WALK_BACK * turn.pitch + 2 * turn.pitchSpeed) * dt;
		turn.yaw += turn.yawSpeed * dt;
		turn.pitch = clamp(turn.pitch + turn.pitchSpeed * dt, REACH.down, REACH.up);
		if (homing === 1 && Math.abs(away) + Math.abs(turn.pitch) + Math.abs(turn.yawSpeed) + Math.abs(turn.pitchSpeed) < 0.0001) faceHome();
	};

	const frameScene = ({ width, height, bufferHeight }: Metrics) => {
		const aspect = width / height;
		const upright = uprightness(aspect);
		lens.spanY = viewHeight(aspect);
		lens.spanX = lens.spanY * aspect;
		lens.low = (1 - 2 * HORIZON) * lens.spanY;
		lens.pixel = (2 * lens.spanY) / bufferHeight;
		lens.scale = (0.5 * height) / lens.spanY;
		lens.yaw = -Math.atan((2 * SUN_AT - 1) * lens.spanX);
		lens.boat = 1 - 0.19 * upright;
		const bearing = Math.atan((0.17 + 0.54 * upright) * lens.spanX) + lens.yaw;
		spot.x = Math.sin(bearing) * BOAT_AWAY;
		spot.z = -Math.cos(bearing) * BOAT_AWAY;
		const { x, z } = BOAT_HEADING;
		standOn(boat, [
			[spot.x + x * BOAT_LONG, spot.z + z * BOAT_LONG],
			[spot.x - x * BOAT_LONG, spot.z - z * BOAT_LONG],
			[spot.x - z * BOAT_WIDE, spot.z + x * BOAT_WIDE],
			[spot.x + z * BOAT_WIDE, spot.z - x * BOAT_WIDE],
		]);
		sight.yaw = NaN;
	};

	const face = (yaw: number, sheet: Sheet, { bufferWidth, bufferHeight }: Metrics) => {
		const x = Math.sin(yaw);
		const z = -Math.cos(yaw);
		put(sheet.lens, lens.spanX, lens.spanY, 0, 0);
		put(sheet.eye, 0, EYE, 0, lens.pixel);
		put(sheet.ahead, x, 0, z, 0);
		put(sheet.afloat, spot.x, 0, spot.z, 0);
		const across = Math.abs(z * lens.spanX) * 1.2;
		const along = Math.abs(x * lens.spanX) * 1.2;
		wedge.left = texelAt(Math.min(x - across, -0.1));
		wedge.right = texelAt(Math.max(x + across, 0.1));
		wedge.low = texelAt(Math.min(z - along, -0.1));
		wedge.top = texelAt(Math.max(z + along, 0.1));
		sheet.title[2] = lens.boat;
		sheet.frame[0] = bufferWidth;
		sheet.frame[1] = bufferHeight;
		const deep = spot.x * x + spot.z * z;
		boatScale = 1 / (lens.pixel * deep);
		boatAside = (spot.z * x - spot.x * z) * boatScale;
		const meter = lens.boat * boatScale;
		boatFoot = bufferHeight / 2 - 2.2 * meter;
		const wide = Math.min(PRINT.width, Math.ceil(PRINT_SPAN * meter));
		print.x = Math.floor((bufferWidth - wide) / 2 + boatAside);
		print.high = Math.min(PRINT.height, 2 * Math.ceil(6.5 * meter));
		sight.yaw = yaw;
		sight.wide = deep > 20 && print.x > -wide && print.x < bufferWidth ? wide : 0;
		put(sheet.print, print.x, 0, wide, print.high);
	};

	const light = (look: Look, dt: number) => {
		const signals = look.still ? big.height > 0 : mood.answered < 1.6 && (mood.answered * 1.9) % 1 < 0.55;
		mood.lamp.goal = signals ? LAMP.signal : mood.isNoticed ? LAMP.near : LAMP.low;
		follow(mood.lamp, dt, 0.05);
	};

	const moor = (sheet: Sheet, high: number, shift: number, roll: number, look: Look) => {
		const heave = boat.heave.at - DRAFT;
		sheet.afloat[1] = heave;
		sheet.afloat[3] = look.boat ? Math.max(0.55 - 2.4 * boat.pitch.speed, 0.55) : 0;
		put(sheet.rocking, boat.pitch.at, boat.roll.at, boat.driftX, boat.driftZ);
		print.wide = look.boat ? sight.wide : 0;
		print.y = Math.floor(boatFoot + (heave - high) * boatScale - shift / lens.pixel - roll * boatAside);
		sheet.print[1] = print.y;
	};

	return {
		turn,
		title,
		shot,
		lens,
		isFlooded: () => letters.goal > 0,
		isResting(look: Look) {
			const isUp = letters.at === letters.goal && letters.speed === 0 && (look.steady || seen >= ARRIVES);
			return isUp && !isAway() && hasArrived(lean.x) && hasArrived(lean.y) && hasArrived(mood.lamp) && hasArrived(mood.gust);
		},
		turnTo(yaw: number, pitch: number, seconds: number, look: Look) {
			const most = (2 * lens.spanX) / GLIDES;
			const high = clamp(pitch, REACH.down, REACH.up);
			if (!look.steady) {
				const since = Math.max(seconds, 0.004);
				turn.yawSpeed += 0.5 * (clamp((yaw - turn.yaw) / since, -most, most) - turn.yawSpeed);
				turn.pitchSpeed += 0.5 * (clamp((high - turn.pitch) / since, -0.4, 0.4) - turn.pitchSpeed);
			}
			turn.yaw = yaw;
			turn.pitch = high;
		},
		await() {
			arrival = "waiting";
		},
		surface() {
			if (arrival !== "waiting") return;
			arrival = "rising";
			letters.at = title.sunk = 1.25;
		},
		calm(isStill: boolean) {
			if (!isStill && arrival !== "rising") return;
			arrival = "over";
			letters.goal = 0;
			join(letters);
			if (isStill && big.height > 0) standFar();
		},
		point(x: number, y: number) {
			lean.x.goal = x * LEAN.x;
			lean.y.goal = y * LEAN.y;
		},
		notice(near: boolean) {
			mood.isNoticed = near;
		},
		callBigOne(look: Look) {
			const isThere = big.height > 0;
			mood.answered = 0;
			if (!look.still) return send(big, { wave: BIG_ONE, ...FAR_OUT });
			launch(big, { wave: BIG_ONE, ...FAR_OUT });
			if (!isThere) standFar();
			settle(look);
		},
		splash(x: number, y: number, [movedX, movedZ, depth]: Float32Array, look: Look) {
			const oldest = rings.reduce((old, ring) => (ring.age < 0 || (old.age >= 0 && ring.age > old.age) ? ring : old));
			if (depth > SPLASH.reach || (!look.still && oldest.age >= 0 && oldest.age < SPLASH.again)) return;
			const across = x * lens.spanX - lens.roll * y * lens.spanY;
			const restX = depth * (Math.sin(sight.yaw) + Math.cos(sight.yaw) * across) - movedX;
			const restZ = depth * (Math.sin(sight.yaw) * across - Math.cos(sight.yaw)) - movedZ;
			if (look.still) for (const ring of rings) spreadOut(ring, 1000);
			hit(look.still ? rings[0] : oldest, restX, restZ, look.still ? SPLASH.still : 0);
		},
		frameScene,
		settle,
		pose,
		step(dt: number, waited: number, look: Look) {
			const flow = dt * look.speed;
			if (seen < ARRIVES) seen += dt;
			for (owed += flow; owed >= STEP; owed -= STEP) {
				time += STEP;
				moveOn(big);
				for (let i = 0; i < rings.length; i++) spreadOut(rings[i], STEP);
				rock(eye, look);
				if (look.boat) rock(boat, look);
			}
			floatLetters(waited);
			if (mood.answered < 9) mood.answered += dt;
			const passed = look.steady ? A_WHILE : dt;
			mood.gust.goal = mood.answered < 6 && !look.still ? GUST : 1;
			follow(mood.gust, passed, mood.gust.goal > 1 ? 0.35 : 2.4);
			follow(lean.x, passed, 0.4);
			follow(lean.y, passed, 0.4);
			light(look, passed);
			swing(waited, look);
			return flow;
		},
		describe(sheet: Sheet, box: Metrics, look: Look) {
			const yaw = lens.yaw + turn.yaw + lean.x.at;
			const sways = seen < ARRIVES ? ease(seen / ARRIVES) : 1;
			const nod = reached(eye.pitch, owed) * sways + lean.y.at;
			const roll = reached(eye.roll, owed) * sways;
			const shift = turn.pitch + nod - lens.low;
			const high = keepDry(EYE + reached(eye.heave, owed), look);
			if (yaw !== sight.yaw) face(yaw, sheet, box);
			sheet.ahead[3] = ((time + owed) / LAP) % 1;
			sheet.lens[2] = shift;
			sheet.lens[3] = roll;
			sheet.eye[1] = high;
			lens.roll = roll;
			sheet.sea[2] = mood.gust.at;
			report(big, owed, sheet.front, sheet.frontShape);
			shot.spray = big.height > 1.4 ? "veil" : "always";
			for (let i = 0; i < rings.length; i++) {
				const ring = rings[i];
				const row = sheet[RING_ROWS[i]];
				if (ring.height === 0) row[3] = 0;
				else {
					put(row, ring.x, ring.z, ring.front + ring.scale * RING.swift * owed, ring.height);
					if (shot.spray === "always") shot.spray = "splash";
				}
			}
			sheet.foam[3] = mood.lamp.at;
			moor(sheet, high, shift, roll, look);

			const sunk = letters.at;
			const { scale } = lens;
			title.pan = turn.pitch * scale;
			title.rise = nod * scale;
			title.tilt = roll;
			title.sunk = sunk;
			shot.isWashed = sunk < 1.1 && (big.height > 0 || look.swellHeight > 0.5);
		},
	};
}
