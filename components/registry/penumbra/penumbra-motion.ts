const TAU = Math.PI * 2;
const STEP = 1 / 240;
const LONGEST_FRAME = 1 / 15;

const START_YAW = -2.2;
const START_GLOW = 0.1;
const LATCH = 440;
const LATCH_DAMPING = 17;
const LATCH_REACH = 0.3;
const STICKY = 0.1;
const STICKY_TILT = 0.06;
const MOST_TILT = 0.5;
const FASTEST_SPIN = 7;
const STEER_SPIN = 1.7;
const STEER_NOD = 0.7;
const SWING_RATE = TAU / 1.9;
const FASTEST_SWING = 1.7;
const FASTEST_SWEEP = 0.4;
const ASIDE = 0.15;
const SLOWEST = 0.0005;
const ASLEEP = 0.3;

export type Feel = { drift: number; snapBack: boolean; leans: boolean; still: boolean };
export type Motion = ReturnType<typeof createMotion>;
export type Pose = Motion["pose"];

export const clamp = (x: number, low: number, high: number) => Math.min(high, Math.max(low, x));
export const smooth = (from: number, to: number, x: number) => {
	const t = clamp((x - from) / (to - from), 0, 1);
	return t * t * (3 - 2 * t);
};
const toward = (from: number, to: number, dt: number, time: number) => (Math.abs(to - from) < 1e-4 ? to : from + (to - from) * (1 - Math.exp(-dt / time)));
const trueAngle = (yaw: number) => Math.round(yaw / TAU) * TAU;
const reach = (away: number, speed: number, rate: number) => Math.sqrt(away * away + (speed * speed) / (rate * rate));

const pushed = (speed: number, swing: number, more: number, fastest: number) => {
	const most = Math.max(Math.sqrt(Math.max(fastest ** 2 - (SWING_RATE * swing) ** 2, 0)), Math.abs(speed));
	return clamp(speed + more, -most, most);
};

export function createMotion() {
	const pose = { yaw: 0, tilt: 0, swing: 0, sweep: 0, glow: 1, sway: 0, phase: 0, flutter: 0, draftX: 0, draftY: 0, draft: 0, leanX: 0, leanY: 0 };
	const cloud = { spin: 0, nod: 0 };
	const lamp = { swing: 0, speed: 0, sweep: 0, sweepSpeed: 0, warmth: 1 };
	const hand = { isHolding: false, wasArriving: false, yaw: 0, before: 0, tilt: 0, give: 0, giveSpeed: 0, spin: 0, pressedYaw: 0, pressedTilt: 0 };
	const steering = { yaw: 0, tilt: 0, left: 0 };
	const pointer = { leanX: 0, leanY: 0, draft: 0 };
	const truth = { isLost: false, isArriving: false, lostness: 0, sinceFound: 99 };
	let feel: Feel = { drift: 0, snapBack: true, leans: true, still: false };
	let hasEntered = false;
	let leftover = 0;
	let quietFor = 0;

	const followHand = (dt: number) => {
		const off = trueAngle(hand.yaw) - hand.yaw;
		const goal = Math.abs(off) < STICKY ? off : 0;
		hand.giveSpeed += ((goal - hand.give) * 2000 - 58 * hand.giveSpeed) * dt;
		hand.give += hand.giveSpeed * dt;
		hand.spin = toward(hand.spin, (hand.yaw - hand.before) / dt, dt, 0.045);
		hand.before = hand.yaw;
		cloud.spin = hand.giveSpeed;
		pose.yaw = hand.yaw + hand.give;
		pose.tilt = toward(pose.tilt, Math.abs(hand.tilt) < STICKY_TILT ? 0 : hand.tilt, dt, 0.02);
	};

	const obeyKeys = (dt: number) => {
		cloud.spin = toward(cloud.spin, steering.yaw * STEER_SPIN, dt, 0.09);
		cloud.nod = toward(cloud.nod, steering.tilt * STEER_NOD, dt, 0.09);
		steering.left -= dt;
	};
	const seekTruth = (dt: number) => {
		const off = pose.yaw - trueAngle(pose.yaw);
		const pull = 1 - smooth(LATCH_REACH * 0.4, LATCH_REACH, Math.abs(off));
		const mustReturn = feel.snapBack || truth.isArriving;
		const cruise = mustReturn ? -Math.sign(off) * (0.95 + 1.35 * smooth(0.3, 1.5, Math.abs(off))) : 0;
		const drive = (cruise - cloud.spin) * (mustReturn ? 2.4 : 1.1);
		cloud.spin += (pull * (-LATCH * off - LATCH_DAMPING * cloud.spin) + (1 - pull) * drive) * dt;
		const mustLevel = mustReturn || Math.abs(pose.tilt) < STICKY_TILT;
		cloud.nod += (mustLevel ? -90 * pose.tilt - 12 * cloud.nod : -4 * cloud.nod) * dt;
	};
	const turnFreely = (dt: number) => {
		if (steering.left > 0) obeyKeys(dt);
		else seekTruth(dt);
		pose.yaw += cloud.spin * dt;
		pose.tilt = clamp(pose.tilt + cloud.nod * dt, -MOST_TILT, MOST_TILT);
	};

	const swingLamp = (dt: number) => {
		const damping = 1.2 + 5 * (1 - smooth(0.02, 0.1, reach(lamp.swing, lamp.speed, SWING_RATE)));
		lamp.speed -= (SWING_RATE * SWING_RATE * Math.sin(lamp.swing) + damping * lamp.speed) * dt;
		lamp.sweepSpeed -= (SWING_RATE * SWING_RATE * Math.sin(lamp.sweep) + damping * lamp.sweepSpeed) * dt;
		lamp.swing += lamp.speed * dt;
		lamp.sweep += lamp.sweepSpeed * dt;
	};

	const judge = () => {
		const miss = reach(pose.yaw - trueAngle(pose.yaw), cloud.spin, 21) / 0.11 + reach(lamp.swing, lamp.speed, SWING_RATE) / 0.035 + Math.abs(pose.tilt) / 0.08;
		if (miss > 2.4) truth.isLost = true;
		else if (truth.isLost && miss < 1) {
			truth.isLost = truth.isArriving = false;
			truth.sinceFound = 0;
		}
	};
	const noteQuiet = (dt: number) => {
		const speed = Math.abs(cloud.spin) + Math.abs(cloud.nod) + Math.abs(lamp.speed) + Math.abs(lamp.sweepSpeed);
		quietFor = hand.isHolding || steering.left > 0 || speed > SLOWEST ? 0 : quietFor + dt;
	};

	const breathe = (dt: number) => {
		truth.sinceFound += dt;
		truth.lostness = toward(truth.lostness, truth.isLost ? 1 : 0, dt, 0.2);
		const isFresh = truth.sinceFound < 2.4;
		const flash = isFresh ? smooth(0, 0.08, truth.sinceFound) * (1 - smooth(0.2, 1.5, truth.sinceFound)) : 0;
		pose.sway = toward(pose.sway, isFresh ? feel.drift * smooth(0.7, 2.4, truth.sinceFound) : feel.drift, dt, 0.06);
		pose.phase = (pose.phase + (dt * TAU) / 40) % TAU;
		pose.swing = lamp.swing + pose.sway * (0.004 * Math.sin(pose.phase * 7) + 0.003 * Math.sin(pose.phase * 11 + 1));
		pose.sweep = lamp.sweep + pose.sway * 0.004 * Math.sin(pose.phase * 9 + 2);
		lamp.warmth = toward(lamp.warmth, 1, dt, 0.28);
		pose.glow = lamp.warmth * (1 - 0.2 * truth.lostness) * (1 + 0.42 * flash);
	};
	const followPointer = (dt: number) => {
		pose.leanX = toward(pose.leanX, feel.leans ? pointer.leanX : 0, dt, 0.22);
		pose.leanY = toward(pose.leanY, feel.leans ? pointer.leanY : 0, dt, 0.22);
		if (pose.draft + pointer.draft < 0.001) return;
		pointer.draft = toward(pointer.draft, 0, dt, 0.5);
		pose.draft = toward(pose.draft, pointer.draft, dt, 0.09);
		pose.flutter = (pose.flutter + (dt * TAU) / 2.2) % TAU;
	};
	const isMoving = () => {
		if (feel.drift > 0 || quietFor < ASLEEP || truth.sinceFound < 3) return true;
		const leaning = feel.leans ? Math.abs(pose.leanX - pointer.leanX) + Math.abs(pose.leanY - pointer.leanY) : 0;
		return leaning + pose.draft > 0.002;
	};

	const settle = () => {
		pose.yaw = trueAngle(pose.yaw);
		pose.tilt = pose.sway = pose.draft = pose.leanX = pose.leanY = 0;
		pose.swing = lamp.swing;
		pose.sweep = lamp.sweep;
		pose.glow = lamp.warmth = 1;
		cloud.spin = cloud.nod = lamp.speed = lamp.sweepSpeed = steering.left = 0;
		truth.isLost = lamp.swing !== 0;
		truth.lostness = 0;
		truth.sinceFound = 99;
	};
	const letGo = (isTurned: boolean) => {
		hand.isHolding = false;
		truth.isArriving = !isTurned && hand.wasArriving;
		cloud.spin = cloud.nod = 0;
	};

	return {
		pose,
		feel(next: Feel) {
			const mustRest = next.still && !feel.still;
			feel = next;
			quietFor = 0;
			if (!mustRest) return;
			lamp.swing = lamp.sweep = 0;
			settle();
		},
		enter(isSeen: boolean) {
			if (isSeen && !hasEntered && !feel.still) {
				pose.yaw = START_YAW;
				lamp.warmth = START_GLOW;
				truth.isLost = truth.isArriving = true;
				truth.lostness = 1;
			}
			hasEntered = true;
		},
		advance(dt: number) {
			if (feel.still) return false;
			noteQuiet(dt);
			leftover = quietFor < ASLEEP ? Math.min(leftover + dt, LONGEST_FRAME) : 0;
			while (leftover >= STEP) {
				leftover -= STEP;
				if (hand.isHolding) followHand(STEP);
				else turnFreely(STEP);
				swingLamp(STEP);
				judge();
			}
			if (!hand.isHolding) pose.yaw -= trueAngle(pose.yaw);
			breathe(dt);
			followPointer(dt);
			return isMoving();
		},
		grab() {
			hand.isHolding = true;
			hand.wasArriving = truth.isArriving;
			truth.isArriving = false;
			hand.yaw = hand.before = hand.pressedYaw = pose.yaw;
			hand.tilt = hand.pressedTilt = pose.tilt;
			hand.give = hand.giveSpeed = hand.spin = steering.left = 0;
		},
		turn(yaw: number, tilt: number) {
			hand.yaw += yaw;
			hand.tilt = clamp(hand.tilt + tilt, -MOST_TILT, MOST_TILT);
			if (!feel.still) return;
			const nearest = trueAngle(hand.yaw);
			pose.yaw = Math.abs(hand.yaw - nearest) < STICKY ? nearest : hand.yaw;
			pose.tilt = Math.abs(hand.tilt) < STICKY_TILT ? 0 : hand.tilt;
		},
		stop: letGo,
		release(isTurned: boolean) {
			letGo(isTurned);
			cloud.spin = clamp(hand.spin, -FASTEST_SPIN, FASTEST_SPIN);
			if (feel.still && feel.snapBack) settle();
		},
		undo() {
			letGo(false);
			pose.yaw = hand.pressedYaw;
			pose.tilt = hand.pressedTilt;
		},
		steer(yaw: number, tilt: number, isRepeat: boolean) {
			if (feel.still) {
				const stride = isRepeat ? 0.05 : 0.35;
				pose.yaw += yaw * stride;
				pose.tilt = clamp(pose.tilt + tilt * stride * 0.4, -MOST_TILT, MOST_TILT);
				return;
			}
			steering.yaw = yaw;
			steering.tilt = tilt;
			steering.left = 0.6;
		},
		letSteer() {
			steering.left = Math.min(steering.left, 0.25);
			if (feel.still && feel.snapBack) settle();
		},
		point(x: number, y: number, leanX: number, leanY: number, draft: number) {
			pose.draftX = x;
			pose.draftY = y;
			pointer.leanX = leanX;
			pointer.leanY = leanY;
			pointer.draft = Math.max(pointer.draft, clamp(draft, 0, 1));
		},
		leave() {
			pointer.leanX = pointer.leanY = 0;
		},
		push(strength: number, side: number) {
			if (feel.still) return;
			const way = Math.abs(lamp.speed) > 0.15 ? Math.sign(lamp.speed) : -side;
			lamp.speed = pushed(lamp.speed, lamp.swing, way * strength * 1.2, FASTEST_SWING);
			lamp.sweepSpeed = pushed(lamp.sweepSpeed, lamp.sweep, strength * 0.18, FASTEST_SWEEP);
		},
		moveLampAside(side: number) {
			lamp.swing = Math.abs(lamp.swing) > ASIDE / 2 ? 0 : -side * ASIDE;
			lamp.speed = quietFor = 0;
			pose.swing = lamp.swing;
		},
	};
}
