import { BANDS } from "./intaglio-plate";

export interface Pose {
	tilt: Float32Array;
	lean: Float32Array;
	turns: Float32Array;
	opens: Float32Array;
	arcs: Float32Array;
	waves: Float32Array;
	spread: Float32Array;
	glide: number;
	medal: number;
	light: number;
}

export type Motion = ReturnType<typeof createMotion>;

export const WAVES = 4;
export const REST = [0.13, 0.52];

const TAU = Math.PI * 2;
const STEPS_PER_SECOND = 240;
const SWAY = [0.46, 0.52];
const LEAD = Math.asin(REST[0] / SWAY[0]);
const ROUND = 17;
const REACH = 0.62;
const LEAN = 0.4;
const PRINTED_AFTER = 1.35;
const LONELY_AFTER = 2.5;
const RESTS_AFTER = 18;
const FOLDED_AFTER = 2;
const SHOWN_FOR = 2;
export const EVERYWHERE = 5000;
const DENT = 0.5;
const TOUCH = 0.16;
const FOLLOWING = [420, 38];
const LETTING_GO = [70, 14];

const share = (value: number) => Math.min(1, Math.max(0, value));
const smooth = (value: number) => share(value) ** 2 * (3 - 2 * share(value));
const settling = (value: number) => 1 - (1 - share(value)) ** 2.6;
const paceOf = (band: number) => (band % 2 ? -1 : 1) * (0.7 + 0.2 * band);
const hurryOf = (x: number, y: number) => 1 + 1.4 * share(1 - Math.abs(Math.abs(x) - Math.abs(y)) / 0.2);
const pulled = (tilt: number, axis: number, pull: number) => tilt + ((axis ? 0.1 : Math.sign(pull) * REACH) - tilt) * share(Math.abs(pull));

export function createMotion() {
	const pose: Pose = {
		tilt: Float32Array.from(REST),
		lean: Float32Array.from(REST, (tilt) => tilt * LEAN),
		turns: new Float32Array(BANDS),
		opens: new Float32Array(BANDS).fill(1),
		arcs: new Float32Array(BANDS),
		waves: new Float32Array(WAVES * 4),
		spread: new Float32Array(3),
		glide: 1,
		medal: 0,
		light: 0,
	};
	const speeds = new Float32Array(BANDS);
	const spins = new Float32Array(BANDS);
	const push = new Float32Array(2);
	const alone = new Float32Array(2);
	const print = { x: 0, y: 0, reach: 1 };
	const hand = { x: 0, y: 0, tilt: new Float32Array(2), weight: 0, idle: 0, isOver: false };
	const pull = { x: 0, speed: 0, goal: 0 };
	const initials = { ink: 0, shown: 0, weight: 0 };
	let stage: "standing" | "closing" | "opening" = "standing";
	let step = 0;
	let age = 0;
	let since = 0;
	let quiet = 0;
	let life = 0;
	let sway = 0;
	let flat = 0;
	let wave = 0;
	let isHeld = false;
	let isTilting = false;
	let isRippling = false;

	const towards = (seconds: number) => 1 - Math.exp(-step / seconds);

	const enter = (next: typeof stage) => {
		stage = next;
		since = 0;
	};

	const moveInk = () => {
		if (age < PRINTED_AFTER) {
			age += step;
			for (let i = 0; i < BANDS; i++) pose.arcs[i] = settling((age - 0.09 * (BANDS - 1 - i)) / 1.05);
			pose.light = smooth(age / 0.6);
		}
		if (age > 0.55) initials.ink = Math.min(1, initials.ink + step / 0.7);
		pose.medal = smooth(initials.ink);
	};

	const moveBands = (onBlank: () => void) => {
		const isClosing = stage === "closing";
		const omega = isClosing ? 15 : 7.5;
		const damping = isClosing ? 1 : 0.7;
		let isBusy = false;
		let widest = 0;
		for (let i = 0; i < BANDS; i++) {
			const isWaiting = since < (isClosing ? 0.05 * i : 0.08 * (BANDS - 1 - i));
			const goal = isWaiting ? pose.opens[i] : isClosing ? -0.15 : 1;
			speeds[i] += (omega * omega * (goal - pose.opens[i]) - 2 * damping * omega * speeds[i]) * step;
			pose.opens[i] = Math.max(0, pose.opens[i] + speeds[i] * step);
			isBusy ||= isWaiting || Math.abs(1 - pose.opens[i]) + Math.abs(speeds[i]) > 0.001;
			widest = Math.max(widest, pose.opens[i]);
		}
		if (isClosing && !isHeld && widest === 0) {
			speeds.fill(0);
			pose.spread[0] = pose.spread[1] = 0;
			enter("opening");
			onBlank();
		} else if (!isClosing && !isBusy) enter("standing");
	};

	const moveGround = () => {
		if (stage === "closing") pose.spread[0] += 3600 * step;
		if (age < 0.3) return;
		pose.spread[1] = Math.min(EVERYWHERE, pose.spread[1] + 1500 * step);
		pose.spread[2] = Math.min(EVERYWHERE, pose.spread[2] + 1500 * step);
	};

	const turnBands = () => {
		for (let i = 0; i < BANDS; i++) pose.turns[i] = spins[i] + paceOf(i) * 0.5 * (pose.tilt[0] - REST[0]);
	};

	const moveTilt = (drift: number) => {
		hand.idle += step;
		const isLed = hand.isOver && (hand.idle < LONELY_AFTER || drift === 0);
		hand.weight += ((isLed ? 1 : 0) - hand.weight) * towards(isLed ? 0.05 : 0.6);
		initials.shown -= step;
		const isShown = initials.shown > 0;
		initials.weight += ((isShown ? 1 : 0) - initials.weight) * towards(isShown || isLed || pull.goal ? 0.05 : 0.6);
		const isAwake = drift > 0 && quiet < RESTS_AFTER && age > 1;
		life += ((isAwake ? 1 : 0) - life) * towards(1.4);
		if (!isAwake && life < 0.002) life = 0;
		const [stiffness, damping] = pull.goal ? FOLLOWING : LETTING_GO;
		pull.speed += (stiffness * (pull.goal - pull.x) - damping * pull.speed) * step;
		pull.x += pull.speed * step;
		alone[0] = SWAY[0] * Math.sin(sway + LEAD);
		alone[1] = SWAY[1] * Math.cos(sway);
		if (!isShown) sway = (sway + ((step * life * drift * TAU) / ROUND) * hurryOf(alone[0], alone[1])) % TAU;
		flat = Math.max(0, flat - step / 0.8);
		let unrest = Math.abs(pull.goal - pull.x) + flat;
		for (let i = 0; i < 2; i++) {
			const swaying = REST[i] + (alone[i] - REST[i]) * life;
			const led = pulled(swaying + (hand.tilt[i] - swaying) * hand.weight, i, pull.x);
			const goal = led + (REST[i] - led) * initials.weight;
			push[i] += (81 * (goal - pose.tilt[i]) - 13.5 * push[i]) * step;
			pose.tilt[i] += push[i] * step;
			pose.lean[i] = (pose.tilt[i] + (REST[i] - pose.tilt[i]) * smooth(flat)) * LEAN;
			unrest += Math.abs(goal - pose.tilt[i]) + Math.abs(push[i]);
		}
		isTilting = life > 0 || isShown || unrest > 0.001;
		for (let i = 0; i < BANDS; i++) spins[i] = (spins[i] + paceOf(i) * 0.05 * drift * life * step) % TAU;
		turnBands();
	};

	const moveWaves = () => {
		pose.waves[0] += (hand.x - pose.waves[0]) * towards(0.04);
		pose.waves[1] += (hand.y - pose.waves[1]) * towards(0.04);
		pose.waves[3] += ((isHeld ? DENT : TOUCH * hand.weight) - pose.waves[3]) * towards(isHeld ? 0.03 : 0.12);
		isRippling = false;
		for (let i = 4; i < WAVES * 4; i += 4) {
			if (!pose.waves[i + 3]) continue;
			pose.waves[i + 2] += 900 * step;
			pose.waves[i + 3] *= 1 - towards(0.45);
			if (pose.waves[i + 3] < 0.004) pose.waves[i + 3] = 0;
			isRippling ||= pose.waves[i + 3] > 0;
		}
	};

	const close = () => {
		if (stage !== "closing") enter("closing");
	};

	return {
		pose,
		close,
		isClosing: () => stage === "closing",
		fit(x: number, y: number, reach: number) {
			print.x = x;
			print.y = y;
			print.reach = reach;
		},
		point(x: number, y: number) {
			if (!hand.isOver) pose.waves.set([x, y, 0, 0]);
			const angle = Math.atan2(y - print.y, x - print.x);
			const aimed = angle - 0.2 * Math.sin(4 * angle);
			const far = smooth((Math.hypot(x - print.x, y - print.y) / print.reach - 0.15) / 0.7);
			hand.x = x;
			hand.y = y;
			hand.tilt[0] = REST[0] + (Math.cos(aimed) * REACH - REST[0]) * far;
			hand.tilt[1] = REST[1] + (Math.sin(aimed) * REACH - REST[1]) * far;
			hand.idle = 0;
			hand.isOver = true;
			initials.shown = 0;
		},
		leave() {
			const wasOver = hand.isOver;
			hand.isOver = false;
			return wasOver;
		},
		pull(across: number) {
			pull.goal = Math.min(1, Math.max(-1, across * 2));
			if (across) initials.shown = 0;
		},
		press() {
			isHeld = true;
			close();
		},
		release() {
			isHeld = false;
		},
		ripple(x: number, y: number) {
			wave = 1 + (wave % (WAVES - 1));
			pose.waves.set([x, y, 0, DENT], wave * 4);
		},
		stir() {
			quiet = 0;
		},
		show(ink: number) {
			initials.ink = Math.min(initials.ink, ink);
			initials.shown = SHOWN_FOR;
			hand.idle = LONELY_AFTER;
			sway = 0;
		},
		rest() {
			pose.tilt.set(REST);
			pose.lean.set(REST.map((tilt) => tilt * LEAN));
			push.fill(0);
			sway = 0;
			turnBands();
		},
		finish() {
			enter("standing");
			age = PRINTED_AFTER;
			isHeld = isRippling = false;
			initials.ink = 1;
			initials.shown = 0;
			pull.x = pull.speed = pull.goal = 0;
			speeds.fill(0);
			push.fill(0);
			pose.opens.fill(1);
			pose.arcs.fill(1);
			pose.waves.fill(0).set([hand.x, hand.y]);
			pose.spread.set([0, EVERYWHERE, EVERYWHERE]);
			pose.glide = pose.medal = pose.light = 1;
		},
		settle() {
			for (let i = 0; i < 2; i++) {
				pose.tilt[i] = pulled(hand.isOver ? hand.tilt[i] : REST[i], i, pull.goal);
				pose.lean[i] = REST[i] * LEAN;
			}
			hand.weight = hand.isOver ? 1 : 0;
			sway = 0;
			flat = 1;
			turnBands();
		},
		advance(dt: number, drift: number, onBlank: () => void) {
			if (!dt) return true;
			const steps = Math.max(1, Math.ceil(dt * STEPS_PER_SECOND - 0.001));
			step = dt / steps;
			for (let i = 0; i < steps; i++) {
				since += step;
				quiet += step;
				moveInk();
				if (stage !== "standing") moveBands(onBlank);
				pose.glide = stage === "opening" ? smooth(since / 0.3) : 1;
				moveGround();
				moveTilt(drift);
				moveWaves();
			}
			const isFolding = stage !== "standing" && !(isHeld && since > FOLDED_AFTER);
			return isFolding || isTilting || isRippling || initials.ink < 1 || pose.spread[1] < EVERYWHERE;
		},
	};
}
