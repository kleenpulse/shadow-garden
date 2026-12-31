import { clamp, distance, murkOf, type Look } from "./koi-colors";
import { adopt, createSchool, dropPellet, halfTurn, moveInto, scatter, stepSchool, writeSpine, type Box, type Habits } from "./koi-school";
import { JOINTS, TILE, WAVES, createSheet } from "./koi-shaders";

export interface Words {
	right: number;
	top: number;
	bottom: number;
}

export interface Spot {
	x: number;
	y: number;
}

interface Roof {
	x: number;
	y: number;
	at: number;
	isThere: boolean;
}

export interface Pond {
	width: number;
	height: number;
	roof: Roof;
	box: Box;
	heart: Spot;
	call: Spot;
}

const TAU = Math.PI * 2;
const HEIGHT = 1.75;
const TALLEST = 2.6;
const FOCUS = 0.66;
const RING_LIFE = 3.2;
const HANDFUL = 9;
const BETWEEN_PELLETS = 0.045;
const TOUCH_EVERY = 0.085;
const SUNRISE = 1.5;
const WARM_UP = { blocks: 9, frames: 60 };
const CALM = { after: 30, slows: 0.3, wakes: 3, asleep: 0.015 };
const GOLDEN_ANGLE = 2.39996;
const OUT_OF_SHADE = 0.34;
const CALLED = 0.62;
const FROM_THE_BANK = 0.44;
const FOOD_FROM_THE_BANK = 0.36;
const HAND_PACE = 0.55;

const dice = (seed: number) => {
	let state = seed >>> 0;
	return () => {
		state = (state + 0x6d2b79f5) >>> 0;
		let mixed = Math.imul(state ^ (state >>> 15), state | 1);
		mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
		return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
	};
};

function besideRoof(width: number, height: number, roof: Roof, at: Spot, far: number, bank: number): Spot {
	if (width >= height) {
		const y = clamp(at.y, bank, height - bank);
		return { x: (roof.at + far - roof.y * y) / roof.x, y };
	}
	const x = clamp(at.x, bank, Math.max(bank, width - bank));
	return { x, y: (roof.at + far - roof.x * x) / roof.y };
}

export function layPond(width: number, height: number, words: Words | null): Pond {
	const isWide = width >= height;
	const tall = isWide ? HEIGHT : Math.min(TALLEST, HEIGHT / Math.min(1, (1.25 * width) / height));
	const across = (tall * width) / height;
	const middle = { x: across / 2, y: tall / 2 };
	const tilt = isWide ? -0.16 : Math.PI / 2 + 0.1;
	const x = Math.cos(tilt);
	const y = Math.sin(tilt);
	if (!words) {
		const box = { left: -0.05, right: across + 0.05, bottom: -0.05, top: tall + 0.05 };
		const heart = { x: middle.x, y: tall * 0.62 };
		return { width: across, height: tall, roof: { x, y, at: 0, isThere: false }, box, heart, call: heart };
	}
	const edge = isWide ? Math.min(0.64, words.right + 28 / width) * across : tall * Math.min(0.72, 1 - words.top + 46 / height);
	const foot = isWide ? tall * (1 - Math.min(1, words.bottom)) : 0;
	const roof = { x, y, at: isWide ? x * edge + y * foot : x * middle.x + y * edge, isThere: true };
	const call = besideRoof(across, tall, roof, middle, CALLED, FROM_THE_BANK);
	if (isWide) call.x = Math.min(call.x, across - FOOD_FROM_THE_BANK);
	else call.y = Math.min(call.y, tall - FOOD_FROM_THE_BANK);
	return {
		width: across,
		height: tall,
		roof,
		box: isWide ? { left: edge - 0.02, right: across + 0.1, bottom: -0.05, top: tall + 0.05 } : { left: -0.05, right: across + 0.05, bottom: edge - 0.02, top: tall + 0.1 },
		heart: isWide ? { x: (edge + across) / 2 + 0.06, y: tall * 0.54 } : { x: middle.x, y: (edge + tall) / 2 },
		call,
	};
}

function rollWaves(random: () => number) {
	return Array.from({ length: WAVES }, () => {
		const length = 2.6 + 10 * random() ** 1.4;
		const angle = 0.7 + (random() + random() - 1) * 1.9;
		const x = Math.round(Math.cos(angle) * length) || 1;
		const y = Math.round(Math.sin(angle) * length);
		const k = distance(x, y);
		return { x, y, phase: random() * TAU, pace: 0.32 * Math.sqrt((9.81 * TAU * k) / TILE), height: 0.0058 * (TILE / k) ** 1.35 };
	});
}

export function createLife() {
	const sheet = createSheet();
	const waves = rollWaves(dice(21));
	waves.forEach(({ phase }, i) => (sheet.waves[i * 4 + 2] = phase));
	const order = new Uint8Array(sheet.fish.length / 4).map((_, i) => i);
	const target = { x: 0, y: 0, pace: Infinity, isOver: false, isAway: false };
	const asked = { x: 0, y: 0, isCall: false };
	const bowl = { x: 0, y: 0, left: 0, thrown: 0, wait: 0 };
	let pond: Pond | null = null;
	let fin = 0;
	let day = 0;
	let warm = 0;
	let posedAt: Spot | null = null;
	let idle = 0;
	let vigor = 1;
	let traveled = 0;

	const touch = (x: number, y: number, strength: number) => {
		const { rings } = sheet;
		let oldest = 0;
		for (let i = 4; i < rings.length; i += 4) if (rings[i + 2] > rings[oldest + 2]) oldest = i;
		rings[oldest] = x;
		rings[oldest + 1] = y;
		rings[oldest + 2] = 0;
		rings[oldest + 3] = strength;
	};
	let school = createSchool(dice(0), touch);

	const moveHand = (dt: number) => {
		const { hand } = school;
		if (!target.isOver || !hand.isOver) {
			hand.x = target.x;
			hand.y = target.y;
			hand.speed = traveled = 0;
			hand.isOver = target.isOver;
			return;
		}
		const far = distance(target.x - hand.x, target.y - hand.y);
		const moved = Math.min(far, target.pace * dt);
		if (far > 0) {
			hand.x += ((target.x - hand.x) * moved) / far;
			hand.y += ((target.y - hand.y) * moved) / far;
		}
		hand.speed += (moved / dt - hand.speed) * (1 - Math.exp(-dt * 18));
		traveled += moved;
		if (traveled < TOUCH_EVERY) return;
		touch(hand.x, hand.y, clamp(hand.speed * 0.3, 0.12, 0.45));
		traveled = 0;
	};

	const throwPellets = (dt: number) => {
		if (!bowl.left) return;
		bowl.wait -= dt;
		while (bowl.left && bowl.wait <= 0) {
			const reach = 0.05 + 0.11 * Math.sqrt(bowl.thrown % HANDFUL);
			const angle = bowl.thrown * GOLDEN_ANGLE;
			life.drop(bowl.x + Math.cos(angle) * reach, bowl.y + Math.sin(angle) * reach, 0.6);
			bowl.thrown++;
			bowl.left--;
			bowl.wait += BETWEEN_PELLETS;
		}
	};

	const flow = (dt: number) => {
		const { waves: water, rings } = sheet;
		stepSchool(school, dt);
		for (let i = 0; i < WAVES; i++) water[i * 4 + 2] = halfTurn(water[i * 4 + 2] - waves[i].pace * dt);
		for (let i = 2; i < rings.length; i += 4) {
			rings[i] += dt;
			if (rings[i] > RING_LIFE) rings[i + 1] = 0;
		}
		fin = halfTurn(fin + dt * 2.1);
	};

	const settle = (dt: number) => {
		idle += dt;
		const goal = idle < CALM.after ? 1 : 0;
		vigor += (goal - vigor) * (1 - Math.exp(-dt * (goal ? CALM.wakes : CALM.slows)));
	};

	const writeFish = () => {
		const { fish, habits } = school;
		for (let i = 1; i < order.length; i++) {
			const it = order[i];
			let k = i - 1;
			for (; k >= 0 && fish[order[k]].depth < fish[it].depth; k--) order[k + 1] = order[k];
			order[k + 1] = it;
		}
		let next = 0;
		for (let k = 0; k < order.length; k++) {
			const i = order[k];
			if (i >= habits.count) continue;
			const one = fish[i];
			sheet.fish[next] = one.length;
			sheet.fish[next + 1] = one.depth;
			sheet.fish[next + 2] = i;
			sheet.fish[next + 3] = one.shown;
			next += 4;
			writeSpine(one, sheet.spines, i * JOINTS * 4);
		}
	};

	const writePellets = () => {
		for (let i = 0; i < school.pellets.length; i++) {
			const { x, y, age, isThere } = school.pellets[i];
			sheet.pellets[i * 4] = x;
			sheet.pellets[i * 4 + 1] = y;
			sheet.pellets[i * 4 + 2] = age;
			sheet.pellets[i * 4 + 3] = isThere ? 1 : 0;
		}
	};

	const life = {
		sheet,
		get pond() {
			return pond;
		},
		get count() {
			return school.habits.count;
		},
		get hand(): Spot {
			return school.hand;
		},
		dress({ water, bed, caustics, ripple, clarity }: Look) {
			sheet.water.set(water);
			sheet.water[3] = murkOf(clarity);
			sheet.bed.set(bed);
			sheet.bed[3] = caustics;
			waves.forEach(({ x, y, height }, i) => {
				sheet.waves[i * 4] = x;
				sheet.waves[i * 4 + 1] = y;
				sheet.waves[i * 4 + 3] = height * ripple;
			});
		},
		lay(next: Pond, isStill: boolean) {
			if (pond) moveInto(school, next.box, isStill);
			else Object.assign(school.box, next.box);
			if (isStill && posedAt) posedAt = { ...school.hand };
			pond = next;
			const { width, height, roof } = next;
			sheet.view[0] = width;
			sheet.view[1] = height;
			sheet.roof.set([roof.x, roof.y, roof.at, roof.isThere ? 1 : 0]);
			if (target.isOver) life.point(asked, asked.isCall);
		},
		keep(habits: Habits, fadesIn: boolean) {
			idle = 0;
			if (habits.seed !== school.habits.seed) {
				school = createSchool(dice(habits.seed), touch);
				if (pond) Object.assign(school.box, pond.box);
				warm = bowl.left = 0;
			} else if (!fadesIn && habits.count > school.habits.count) warm = 0;
			adopt(school, habits, fadesIn);
		},
		pose(at: Spot | null) {
			posedAt = at;
			warm = bowl.left = 0;
		},
		warmUp(isStill: boolean, isHurried: boolean) {
			if (!pond) return false;
			while (warm < WARM_UP.blocks) {
				if (warm === 0) scatter(school);
				if (isStill) {
					Object.assign(school.hand, posedAt ?? pond.heart, { speed: 0, isOver: true });
					day = 1;
				}
				for (let frame = 0; frame < WARM_UP.frames; frame++) flow(1 / WARM_UP.frames);
				school.hand.isOver = false;
				warm++;
				if (!isHurried) break;
			}
			return warm === WARM_UP.blocks;
		},
		step(dt: number) {
			if (dt > 0) {
				settle(dt);
				moveHand(dt);
				throwPellets(dt);
				flow(dt * vigor);
				day = Math.min(1, day + dt / SUNRISE);
			}
			return idle < CALM.after || vigor > CALM.asleep;
		},
		describe() {
			sheet.view[3] = 1 - (1 - day) ** 2;
			sheet.breath[0] = fin;
			sheet.breath[1] = FOCUS / (TILE * TILE);
			writeFish();
			writePellets();
		},
		wake() {
			idle = 0;
		},
		freeze() {
			if (warm < WARM_UP.blocks) warm = 0;
			day = 1;
			school.hand.isOver = false;
		},
		point(spot: Spot, isCall: boolean) {
			if (!pond) return;
			const { width, height, roof } = pond;
			const inShade = roof.isThere ? OUT_OF_SHADE - (roof.x * spot.x + roof.y * spot.y - roof.at) : 0;
			const { x, y } = inShade > 0 ? besideRoof(width, height, roof, spot, OUT_OF_SHADE, FROM_THE_BANK * Math.min(1, inShade / OUT_OF_SHADE)) : spot;
			const isAway = isCall || inShade > 0;
			if (target.isAway && !isAway) school.hand.isOver = false;
			target.x = x;
			target.y = y;
			target.pace = isAway ? HAND_PACE * Math.min(1, school.habits.trust) : Infinity;
			target.isAway = isAway;
			target.isOver = true;
			asked.x = spot.x;
			asked.y = spot.y;
			asked.isCall = isCall;
		},
		leave() {
			target.isOver = false;
		},
		drop(x: number, y: number, strength = 1) {
			dropPellet(school, x, y);
			touch(x, y, strength);
		},
		throwHandful(at: Spot) {
			if (!bowl.left) bowl.wait = 0;
			Object.assign(bowl, at, { left: HANDFUL });
		},
	};
	return life;
}

export type Life = ReturnType<typeof createLife>;
