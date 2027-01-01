const DEG = Math.PI / 180;
const TAU = Math.PI * 2;
const STEPS_PER_SECOND = 120;

export const MOON_SIZE = 1.021;
export const RIM_STEPS = 1024;
export const LAMPS = 5;
export const LONG_NIGHT = 2640;
export const RING_SIDE = 41 * DEG;

const REST = { side: 218 * DEG, swing: 30 * DEG, reach: 0.0115, period: LONG_NIGHT / 32, step: 0.5 };
const GLINT = 0.0011;
const PROMISE_REACH = 0.0171;
const RING_REACH = 0.0217;
const FARTHEST = 0.034;
const FIRST_LIGHT_AFTER = 0.06;
const HAND_SPRING = 24;
const HAND_DRAG = 9.8;
const PULL_TAKES_OVER = 0.02;
const RING_KEYS = [
	{ age: 0, hold: 0, burst: 0.5 },
	{ age: 0.05, hold: 1, burst: 0.55 },
	{ age: 0.45, hold: 1, burst: 0.66 },
	{ age: 0.75, hold: 1, burst: 1 },
	{ age: 1.7, hold: 1, burst: 1 },
	{ age: 2.4, hold: 1, burst: 0.5 },
	{ age: 3, hold: 1, burst: 0 },
	{ age: 4.4, hold: 0, burst: 0 },
];
const RING_OPEN = 0.75;
const RING_END = 4.4;
const EYE_LIMIT = 3;
const DEVELOP_TIME = 0.8;
const LAMP_SPOTS = [-1.5, -0.7, 0, 0.7, 1.5];
const LAMP_SHARES = [0.08, 0.22, 0.4, 0.22, 0.08];

export interface Pace {
	speed: number;
	breathe: number;
	leans: boolean;
	still: boolean;
}

export const dice = (seed: number) => () => {
	seed = (seed + 0x6d2b79f5) | 0;
	let mixed = Math.imul(seed ^ (seed >>> 15), 1 | seed);
	mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
	return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
};

const cosines = Float32Array.from({ length: RIM_STEPS }, (_, i) => Math.cos((i / RIM_STEPS) * TAU));
const sines = Float32Array.from({ length: RIM_STEPS }, (_, i) => Math.sin((i / RIM_STEPS) * TAU));

function layRelief() {
	const random = dice(19);
	const relief = new Float32Array(RIM_STEPS);
	for (const [hills, height] of [
		[19, 0.0005],
		[53, 0.0007],
		[151, 0.0005],
	]) {
		const peaks = Array.from({ length: hills }, () => random() * 2 - 1);
		for (let i = 0; i < RIM_STEPS; i++) {
			const at = (i / RIM_STEPS) * hills;
			const from = Math.floor(at);
			const part = at - from;
			const ease = part * part * (3 - 2 * part);
			relief[i] += height * (peaks[from] * (1 - ease) + peaks[(from + 1) % hills] * ease);
		}
	}
	const valleys = [[RING_SIDE, 0.0046, 2.6 * DEG]];
	for (let i = 1; i < 7; i++) valleys.push([RING_SIDE + ((i + 0.5 * random()) / 7) * TAU, 0.0045 + 0.0006 * random(), (0.65 + 0.45 * random()) * DEG]);
	for (let i = 0; i < 40; i++) valleys.push([random() * TAU, 0.0006 + 0.0016 * random(), (0.5 + 0.9 * random()) * DEG]);
	for (const [at, depth, wide] of valleys) {
		for (let i = 0; i < RIM_STEPS; i++) {
			const off = (((i / RIM_STEPS) * TAU - at + 3 * Math.PI) % TAU) - Math.PI;
			relief[i] -= depth * Math.exp(-((off / wide) ** 2));
		}
	}
	return relief;
}

const relief = layRelief();

export function createPassage() {
	const rim = new Float32Array(RIM_STEPS * 4);
	for (let i = 0; i < RIM_STEPS; i++) rim[i * 4] = relief[i];
	return {
		x: 0,
		y: 0,
		seconds: 0,
		restX: 0,
		restY: 0,
		restAt: -1,
		atRest: false,
		placed: false,
		leanGoalX: 0,
		leanGoalY: 0,
		leanX: 0,
		leanY: 0,
		nearGoal: 0,
		nearness: 0,
		held: false,
		loose: false,
		handX: 0,
		handY: 0,
		handSpeedX: 0,
		handSpeedY: 0,
		pullX: 0,
		pullY: 0,
		ringAge: RING_END,
		ringX: 0,
		ringY: 0,
		ringForce: 1,
		ringFirst: RING_REACH,
		ringWaits: false,
		quiet: 26,
		luck: dice(5),
		sunlight: 0,
		adapted: 0,
		exposure: 1,
		developed: 0,
		settled: false,
		rim,
		rimStale: true,
		lamps: new Float32Array(LAMPS * 3),
	};
}

export type Passage = ReturnType<typeof createPassage>;

function ringAt(age: number, what: "hold" | "burst") {
	if (age >= RING_END) return 0;
	let i = 1;
	while (RING_KEYS[i].age < age) i++;
	const from = RING_KEYS[i - 1];
	const to = RING_KEYS[i];
	const part = (age - from.age) / (to.age - from.age);
	return from[what] + (to[what] - from[what]) * part * part * (3 - 2 * part);
}

function reachOfFirstLight(side: number) {
	const x = Math.cos(side);
	const y = Math.sin(side);
	let least = RING_REACH;
	for (let i = 0; i < RIM_STEPS; i++) {
		const along = x * cosines[i] + y * sines[i];
		if (along > 0.5) least = Math.min(least, (MOON_SIZE - 1 + relief[i]) / along);
	}
	return least;
}

export function leanFrom(passage: Passage, x: number, y: number) {
	const far = Math.hypot(x, y);
	const reach = far > 0 ? reachOfFirstLight(Math.atan2(y, x)) + GLINT : 0;
	passage.leanGoalX = (x * reach) / Math.max(far, 1.15);
	passage.leanGoalY = (y * reach) / Math.max(far, 1.15);
}

const seenBy = (passage: Passage) => Math.min(passage.sunlight, EYE_LIMIT);

const exposureFor = (light: number) => 1 / (1 + 8 * light ** 1.2);

export function callRing(passage: Passage, side = RING_SIDE, force = 1) {
	const already = ringAt(passage.ringAge, "burst");
	let age = 0;
	while (age < RING_OPEN && ringAt(age, "burst") < already) age += 0.02;
	passage.ringAge = age;
	passage.ringFirst = reachOfFirstLight(side);
	passage.ringX = Math.cos(side);
	passage.ringY = Math.sin(side);
	passage.ringForce = force;
	passage.ringWaits = false;
	passage.quiet = Math.max(passage.quiet, 30);
}

export function dropRing(passage: Passage) {
	passage.ringAge = RING_END;
}

export function beginWithRing(passage: Passage) {
	callRing(passage);
	passage.ringAge = RING_OPEN + 0.15;
	passage.ringWaits = true;
	passage.developed = 0;
	placeMoon(passage, 1);
	castLight(passage);
	passage.adapted = seenBy(passage);
	passage.exposure = exposureFor(passage.adapted);
}

export function finishAtOnce(passage: Passage) {
	passage.ringAge = RING_END;
	passage.ringWaits = false;
	passage.developed = 1;
	passage.held = false;
	letGo(passage);
	placeMoon(passage, 1);
	castLight(passage);
	passage.adapted = seenBy(passage);
	passage.exposure = exposureFor(passage.adapted);
}

function followHand(passage: Passage) {
	const { handX, handY } = passage;
	const far = Math.hypot(handX, handY);
	const first = 1.02 * reachOfFirstLight(Math.atan2(-handY, -handX));
	const kept = far > 0 ? (first * Math.min(far / FIRST_LIGHT_AFTER, 1) + (FARTHEST - first) * Math.tanh(far / 1.1)) / far : 0;
	passage.pullX = handX * kept;
	passage.pullY = handY * kept;
}

function letGo(passage: Passage) {
	passage.loose = false;
	passage.handX = 0;
	passage.handY = 0;
	passage.pullX = 0;
	passage.pullY = 0;
}

export function pull(passage: Passage, x: number, y: number) {
	if (!Number.isFinite(x + y)) return;
	passage.held = true;
	passage.loose = true;
	passage.handX = x;
	passage.handY = y;
	passage.handSpeedX = 0;
	passage.handSpeedY = 0;
	followHand(passage);
}

function swingBack(passage: Passage, dt: number) {
	const steps = Math.max(1, Math.round(dt * STEPS_PER_SECOND));
	const time = dt / steps;
	for (let i = 0; i < steps; i++) {
		passage.handSpeedX -= (HAND_SPRING * passage.handX + HAND_DRAG * passage.handSpeedX) * time;
		passage.handSpeedY -= (HAND_SPRING * passage.handY + HAND_DRAG * passage.handSpeedY) * time;
		passage.handX += passage.handSpeedX * time;
		passage.handY += passage.handSpeedY * time;
	}
	if (Math.hypot(passage.handX, passage.handY, passage.handSpeedX, passage.handSpeedY) > 0.002) followHand(passage);
	else letGo(passage);
}

const nothingPulls = (passage: Passage) => passage.leanX === 0 && passage.leanY === 0 && passage.nearness === 0 && passage.ringAge >= RING_END && !passage.loose;

function driftRest(passage: Passage) {
	const side = REST.side + REST.swing * Math.sin((TAU * passage.seconds) / REST.period);
	passage.restX = Math.cos(side) * REST.reach;
	passage.restY = Math.sin(side) * REST.reach;
	passage.restAt = passage.seconds;
}

function placeMoon(passage: Passage, follow: number) {
	const calm = nothingPulls(passage);
	const drifted = passage.restAt < 0 || Math.abs(passage.seconds - passage.restAt) > REST.step;
	if (calm && passage.atRest && !drifted) return;
	if (drifted) driftRest(passage);
	let x = passage.restX;
	let y = passage.restY;
	if (passage.leanX !== 0 || passage.leanY !== 0) {
		const share = Math.min(Math.hypot(passage.leanX, passage.leanY) / PROMISE_REACH, 1);
		x = x * (1 - share) - passage.leanX;
		y = y * (1 - share) - passage.leanY;
	}
	if (passage.nearness > 0) {
		const share = passage.nearness;
		x += (-Math.cos(RING_SIDE) * PROMISE_REACH - x) * share;
		y += (-Math.sin(RING_SIDE) * PROMISE_REACH - y) * share;
	}
	if (passage.ringAge < RING_END) {
		const hold = ringAt(passage.ringAge, "hold");
		const reach = passage.ringFirst + (RING_REACH * passage.ringForce - passage.ringFirst) * ringAt(passage.ringAge, "burst");
		x += (-passage.ringX * reach - x) * hold;
		y += (-passage.ringY * reach - y) * hold;
	}
	if (passage.loose) {
		const share = Math.min(Math.hypot(passage.pullX, passage.pullY) / PULL_TAKES_OVER, 1);
		x = x * (1 - share) + passage.pullX;
		y = y * (1 - share) + passage.pullY;
		const far = Math.hypot(x, y);
		if (far > FARTHEST) {
			x *= FARTHEST / far;
			y *= FARTHEST / far;
		}
	}
	passage.x += (x - passage.x) * follow;
	passage.y += (y - passage.y) * follow;
	passage.placed = Math.hypot(x - passage.x, y - passage.y) < 0.00001;
	passage.atRest = calm && passage.placed;
}

function smear(rim: Float32Array, to: number, keep: number) {
	let carry = 0;
	for (let i = -128; i < RIM_STEPS; i++) {
		const at = ((i + RIM_STEPS) % RIM_STEPS) * 4;
		carry += (rim[at + 1] - carry) * keep;
		if (i >= 0) rim[at + to] = carry;
	}
	for (let i = RIM_STEPS + 127; i >= 0; i--) {
		const at = (i % RIM_STEPS) * 4;
		carry += (rim[at + to] - carry) * keep;
		if (i < RIM_STEPS) rim[at + to] = carry;
	}
}

function castLight(passage: Passage) {
	if (passage.atRest && passage.sunlight === 0) return;
	const { x, y, rim, lamps } = passage;
	if (passage.sunlight === 0 && x * x + y * y < 0.00019) return;
	let sum = 0;
	let weight = 0;
	let towardX = 0;
	let towardY = 0;
	for (let i = 0; i < RIM_STEPS; i++) {
		const side = x * sines[i] - y * cosines[i];
		const gap = 1 - x * cosines[i] - y * sines[i] - MOON_SIZE - relief[i] + 0.5 * side * side;
		const light = gap > 0 ? gap : 0;
		rim[i * 4 + 1] = light;
		sum += light;
		weight += light * light;
		towardX += light * light * cosines[i];
		towardY += light * light * sines[i];
	}
	if (weight === 0 && passage.sunlight === 0) return;
	smear(rim, 2, 0.24);
	smear(rim, 3, 0.055);
	passage.rimStale = true;
	passage.sunlight = weight === 0 ? 0 : (sum * TAU) / RIM_STEPS / 0.0016;
	if (weight === 0) return;
	const middle = Math.atan2(towardY, towardX);
	const spread = Math.sqrt(-2 * Math.log(Math.min(Math.hypot(towardX, towardY) / weight, 0.99999)));
	for (let i = 0; i < LAMPS; i++) {
		const angle = middle + LAMP_SPOTS[i] * spread;
		lamps[i * 3] = Math.cos(angle);
		lamps[i * 3 + 1] = Math.sin(angle);
		lamps[i * 3 + 2] = LAMP_SHARES[i];
	}
}

const shareOf = (dt: number, rate: number) => 1 - Math.exp(-dt * rate);

const easeTo = (now: number, goal: number, share: number, snap = 0.0005) => {
	const next = now + (goal - now) * share;
	return Math.abs(goal - next) < snap ? goal : next;
};

function runRing(passage: Passage, pace: Pace, dt: number, baked: boolean) {
	if (passage.ringAge < RING_END) {
		if (passage.ringWaits && !baked) return;
		passage.ringWaits = false;
		passage.ringAge += dt;
	} else if (!pace.still && !passage.held && pace.speed > 0) {
		passage.quiet -= dt * Math.min(pace.speed, 1.5);
		if (passage.quiet > 0) return;
		callRing(passage, RING_SIDE + (passage.luck() - 0.5) * 0.3, 0.9 + 0.06 * passage.luck());
		passage.quiet = 34 + 17 * passage.luck();
	}
}

function expose(passage: Passage, still: boolean, dt: number) {
	if (passage.sunlight === 0 && passage.adapted === 0 && passage.exposure === 1) return;
	const light = seenBy(passage);
	passage.adapted = easeTo(passage.adapted, light, shareOf(dt, still ? 30 : light < passage.adapted ? 13 : 6));
	const wanted = exposureFor(passage.adapted);
	passage.exposure = easeTo(passage.exposure, wanted, shareOf(dt, wanted > passage.exposure ? 1.5 : still ? 14 : 4));
}

export function advance(passage: Passage, pace: Pace, dt: number, baked: boolean, waits: boolean) {
	if (!pace.still) passage.seconds = (passage.seconds + dt * pace.speed) % LONG_NIGHT;
	const leans = pace.leans && !pace.still;
	const goalX = leans ? passage.leanGoalX : 0;
	const goalY = leans ? passage.leanGoalY : 0;
	if (passage.leanX !== goalX) passage.leanX = easeTo(passage.leanX, goalX, shareOf(dt, 18), 0.00001);
	if (passage.leanY !== goalY) passage.leanY = easeTo(passage.leanY, goalY, shareOf(dt, 18), 0.00001);
	if (passage.nearness !== passage.nearGoal) passage.nearness = easeTo(passage.nearness, passage.nearGoal, shareOf(dt, 14));
	if (passage.loose && !passage.held) swingBack(passage, dt);
	if (baked && passage.developed < 1) passage.developed = waits ? 1 : Math.min(passage.developed + dt / DEVELOP_TIME, 1);
	runRing(passage, pace, dt, baked);
	placeMoon(passage, shareOf(dt, 40));
	castLight(passage);
	expose(passage, pace.still, dt);
	passage.settled =
		passage.placed &&
		passage.developed === 1 &&
		(passage.held || !passage.loose) &&
		passage.ringAge >= RING_END &&
		passage.nearness === passage.nearGoal &&
		passage.leanX === goalX &&
		passage.leanY === goalY &&
		passage.adapted === seenBy(passage) &&
		passage.exposure === exposureFor(passage.adapted);
}
