import { ACROSS, EDGE, LEVEL } from "./hanami-shaders";
import { BLOSSOM_STRIDE, TAU, clamp, dice, mix } from "./hanami-tree";

const MOST_STEADY = 1500;
const PETALS_ALOFT = 2.6;
const MOST_LOOSE = 3600;
const FROM_OVERHEAD = 0.12;
export const MOST_PETALS = MOST_STEADY + MOST_LOOSE;
export const POSE = 8;
const PERCH = BLOSSOM_STRIDE / 4;
const FARTHEST = 16;
const ON_LAWN = 0.03;
const ON_RIVER = LEVEL + 0.02;
const LIES_FOR = 2.2;
const WITHERS_IN = 0.5;
const STRAYED = 99;
const CLOSE = 4.8;
const ADRIFT_FOR = 1.8;
const WITHIN_REACH = 1.4;
const FULL_GROWN = 99;
const OPENS_AT = 19;
const NEARLY_OPEN = 0.1;
const STEP = 1 / 30;
const STILL_AIR = { windX: 0, windZ: 0, beat: 0, handX: 0, handY: 0, pushX: 0, pushY: 0 };
const REHEARSAL = {
	rounds: 10,
	steps: 6,
	step: 0.1,
	petals: 200,
	force: 0.5,
	perches: 240,
	nearest: -2,
	farthest: 14,
	air: { windX: 3.1, windZ: -2.9, beat: 0.5, handX: 0.1, handY: 0.1, pushX: 0.1, pushY: 0.1 },
};

export interface View {
	eye: Float32Array;
	right: Float32Array;
	up: Float32Array;
	ahead: Float32Array;
	focal: number;
	aspect: number;
	shiftX: number;
	shiftY: number;
}

export function createFlock(view: View) {
	const { eye } = view;
	const pose = new Float32Array(MOST_PETALS * POSE);
	const pace = new Float32Array(MOST_PETALS * POSE);
	const sizes = new Float32Array(MOST_PETALS);
	const lying = new Float32Array(MOST_PETALS);
	const air = { ...STILL_AIR };
	const aim = new Float32Array(2);
	const grip = new Float32Array(2);
	const chance = dice(97);
	let perches = new Float32Array(0);
	let opening = new Uint8Array(0);
	let opened = 0;
	let kept = 0;
	let steady = 0;
	let waiting = 0;
	let force = 0;
	let end = 0;
	let oldest = 0;
	let scanned = 0;
	let drawn = 0;
	let sent = 0;
	let anyClose = false;

	for (let i = 0; i < MOST_PETALS; i++) {
		const p = i * POSE;
		sizes[i] = mix(0.019, 0.034, chance() * chance());
		for (let k = 4; k < 7; k++) pose[p + k] = chance() * TAU;
		pose[p + 7] = 1;
		pace[p + 3] = mix(-1.6, 1.6, chance());
		pace[p + 4] = mix(1.4, 5.2, chance()) * (chance() < 0.5 ? -1 : 1);
		pace[p + 5] = mix(-1.2, 1.2, chance());
		pace[p + 6] = chance() * TAU;
		pace[p + 7] = mix(0.55, 1.05, chance());
	}

	const isOpen = (perch: number) => opening[perch * BLOSSOM_STRIDE + OPENS_AT] < (opened - NEARLY_OPEN) * 255;
	const nextPerch = () => {
		drawn = drawn + 1 < kept ? drawn + 1 : 0;
		return drawn;
	};
	const closer = () => {
		const one = nextPerch();
		if (one % 5 === 0) return one;
		const other = nextPerch();
		const a = one * PERCH;
		const b = other * PERCH;
		return (perches[b] - perches[a]) * eye[0] + (perches[b + 2] - perches[a + 2]) * eye[2] > 0 ? other : one;
	};
	const hanging = () => {
		let low = closer();
		for (let k = 0; k < 2; k++) {
			const other = closer();
			if (perches[other * PERCH + 1] < perches[low * PERCH + 1]) low = other;
		}
		return low;
	};

	const letGo = (i: number, perch: number) => {
		const p = i * POSE;
		for (let k = 0; k < 3; k++) pose[p + k] = perches[perch * PERCH + k];
		pose[p + 3] = sizes[i];
		lying[i] = 0;
	};
	const appear = (i: number, away: number, above: number, before: number) => {
		const { right, ahead, focal, aspect } = view;
		const p = i * POSE;
		const aside = (mix(-1, 1, chance()) * away * aspect) / focal;
		pose[p] = eye[0] + ahead[0] * away + right[0] * aside - air.windX * before;
		pose[p + 1] = eye[1] + (above * away) / focal + before;
		pose[p + 2] = eye[2] + ahead[2] * away + right[2] * aside - air.windZ * before;
		pose[p + 3] = sizes[i];
		lying[i] = 0;
	};
	const blowIn = (i: number) => appear(i, mix(2.8, 7, chance()), mix(0.2, 1.1, chance()), ADRIFT_FOR);
	const dropIn = (i: number) => appear(i, mix(1.7, 4.5, chance()), 1 - view.shiftY, 0.6 * chance());
	const fling = (i: number, force: number) => {
		const { right, up, ahead } = view;
		const turn = chance() * TAU;
		const nearer = force * 0.6 * chance();
		const across = 2.4 * air.pushX + force * Math.cos(turn);
		const above = 2.4 * air.pushY + force * (Math.sin(turn) - 0.6);
		for (let k = 0; k < 3; k++) pace[i * POSE + k] = right[k] * across + up[k] * above - ahead[k] * nearer;
	};
	const spareSlot = () => {
		oldest = oldest + 1 < MOST_PETALS ? Math.max(oldest + 1, steady) : steady;
		for (let i = steady; i < end; i++) if (pose[i * POSE + 3] === 0) return i;
		return end < MOST_PETALS ? end++ : oldest;
	};
	const letLoose = (perch: number, force: number) => {
		const slot = spareSlot();
		fling(slot, force);
		letGo(slot, perch);
		return slot;
	};

	const aimHand = () => {
		aim[0] = ((air.handX - view.shiftX) * view.aspect) / view.focal;
		aim[1] = (air.handY - view.shiftY) / view.focal;
	};
	const feel = (places: Float32Array, at: number) => {
		const { right, up, ahead } = view;
		const x = places[at] - eye[0];
		const y = places[at + 1] - eye[1];
		const z = places[at + 2] - eye[2];
		const away = x * ahead[0] + y * ahead[1] + z * ahead[2];
		const beside = x * right[0] + y * right[1] + z * right[2] - aim[0] * away;
		const above = x * up[0] + y * up[1] + z * up[2] - aim[1] * away;
		grip[0] = away > 0 ? Math.exp(-(beside * beside + above * above) / (0.009 * away * away + 0.01)) : 0;
		grip[1] = away;
	};
	const brush = (dt: number) => {
		const { right, up } = view;
		const { pushX, pushY } = air;
		aimHand();
		for (let p = 0; p < end * POSE; p += POSE) {
			feel(pose, p);
			for (let k = 0; k < 3; k++) pace[p + k] += grip[0] * (right[k] * pushX + up[k] * pushY) * dt * (k === 1 ? 13 : 8);
		}
	};

	const drift = (dt: number) => {
		const { windX, windZ, beat } = air;
		const drag = 1 - Math.exp(-2.4 * dt);
		const lift = 1 - Math.exp(-4 * dt);
		let close = false;
		for (let i = 0; i < end; i++) {
			const p = i * POSE;
			if (pose[p + 3] === 0 || lying[i] > 0) continue;
			const swing = pace[p + 6] + pose[p + 5];
			const side = 0.42 * Math.sin(swing);
			const flat = Math.cos(swing);
			const gust = 0.72 + 0.4 * Math.sin(beat * 0.9 + pose[p] * 0.4 + pose[p + 2] * 0.3);
			pace[p] += (windX * gust + side * Math.cos(pose[p + 4]) - pace[p]) * drag;
			pace[p + 1] += (-pace[p + 7] * (0.72 + 0.5 * flat * flat) - pace[p + 1]) * lift;
			pace[p + 2] += (windZ * gust + side * Math.sin(pose[p + 4]) - pace[p + 2]) * drag;
			for (let k = 0; k < 3; k++) {
				pose[p + k] += pace[p + k] * dt;
				pose[p + 4 + k] = (pose[p + 4 + k] + pace[p + 3 + k] * dt) % TAU;
			}
			if (Math.abs(pose[p] - eye[0]) + Math.abs(pose[p + 1] - eye[1]) + Math.abs(pose[p + 2] - eye[2]) < CLOSE) close = true;
			if (pose[p] * pose[p] + pose[p + 2] * pose[p + 2] > FARTHEST * FARTHEST) lying[i] = STRAYED;
			const floor = pose[p] * ACROSS[0] + pose[p + 2] * ACROSS[1] > EDGE - 0.3 ? ON_RIVER : ON_LAWN;
			if (pose[p + 1] > floor) continue;
			pose[p + 1] = floor;
			pose[p + 5] = 0.3 * Math.sin(pose[p + 4]);
			lying[i] = 0.01 + 0.5 * LIES_FOR * ((i * 0.618) % 1);
		}
		anyClose = close;
	};
	const wither = (dt: number) => {
		for (let i = 0; i < end; i++) {
			const size = i * POSE + 3;
			if (lying[i] === 0 || pose[size] === 0) continue;
			lying[i] += dt;
			pose[size] = sizes[i] * clamp((LIES_FOR - lying[i]) / WITHERS_IN, 0, 1);
		}
	};
	const renew = () => {
		for (let i = 0; i < steady; i++) {
			if (pose[i * POSE + 3] > 0 || opened < 0.6 + (1.6 * i) / steady) continue;
			for (let k = 0; k < 3; k++) pace[i * POSE + k] = 0;
			const perch = closer();
			if (i % 5 < 2) blowIn(i);
			else if (isOpen(perch)) letGo(i, perch);
		}
	};
	const shed = (dt: number) => {
		const burst = Math.min(Math.ceil(waiting * (1 - Math.exp(-4.5 * dt))), waiting);
		waiting -= burst;
		for (let k = 0; k < burst; k++) {
			const perch = hanging();
			if (!isOpen(perch)) continue;
			const slot = letLoose(perch, force);
			if (chance() < FROM_OVERHEAD) dropIn(slot);
		}
	};

	const fly = (dt: number, openedBy: number) => {
		opened = openedBy;
		if (air.pushX !== 0 || air.pushY !== 0) brush(dt);
		drift(dt);
		wither(dt);
		renew();
		if (waiting > 0) shed(dt);
		while (end > steady && pose[(end - 1) * POSE + 3] === 0) end--;
		const before = sent;
		sent = end;
		return Math.max(sent, before);
	};

	const settle = (steps: number, dt = STEP) => {
		for (let k = 0; k < steps; k++) fly(dt, FULL_GROWN);
	};
	const keep = (petals: number, bloomAmount: number) => {
		kept = Math.floor((perches.length / PERCH) * Math.min(bloomAmount * 1.06, 1));
		if (kept === 0) waiting = 0;
		const flying = kept === 0 ? 0 : Math.min(Math.round(petals * PETALS_ALOFT), MOST_STEADY);
		for (let i = flying; i < steady; i++) pose[i * POSE + 3] = 0;
		steady = flying;
		end = Math.max(end, steady);
	};
	const shower = (petals: number, howHard: number) => {
		waiting = kept === 0 ? 0 : Math.min(waiting + petals, MOST_LOOSE);
		force = howHard;
	};
	const pluck = (tries: number, most: number, force: number) => {
		aimHand();
		const reach = Math.min(tries, kept);
		let front = FARTHEST;
		for (let k = 0; k < reach; k++) {
			feel(perches, ((scanned + k) % kept) * PERCH);
			if (grip[0] > 0.4) front = Math.min(front, grip[1]);
		}
		for (let k = 0, taken = 0; k < reach && taken < most; k++) {
			const perch = (scanned + k) % kept;
			feel(perches, perch * PERCH);
			if (grip[0] < 0.4 || grip[1] > front + WITHIN_REACH || !isOpen(perch)) continue;
			letLoose(perch, force);
			taken++;
		}
		scanned = reach > 0 ? (scanned + reach) % kept : 0;
	};
	const perchOn = (blossoms: ArrayBuffer) => {
		perches = new Float32Array(blossoms);
		opening = new Uint8Array(blossoms);
		Object.assign(air, STILL_AIR);
		for (let i = 0; i < MOST_PETALS; i++) pose[i * POSE + 3] = 0;
		end = steady;
		waiting = 0;
	};

	return {
		air,
		pose,
		fly,
		settle,
		keep,
		anyClose: () => anyClose,
		perchOn,
		*rehearse(): Generator<void, void> {
			perchOn(Float32Array.from({ length: REHEARSAL.perches * PERCH }, () => mix(REHEARSAL.nearest, REHEARSAL.farthest, chance())).buffer);
			keep(MOST_STEADY, 1);
			shower(REHEARSAL.petals, REHEARSAL.force);
			Object.assign(air, REHEARSAL.air);
			for (let k = 0; k < REHEARSAL.rounds; k++) {
				settle(REHEARSAL.steps, REHEARSAL.step);
				pluck(REHEARSAL.perches, 1, REHEARSAL.force);
				yield;
			}
		},
		shower,
		pluck,
	};
}
