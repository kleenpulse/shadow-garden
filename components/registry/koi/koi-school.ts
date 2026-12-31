import { clamp, distance } from "./koi-colors";
import { JOINTS, MOST_FISH, PELLETS } from "./koi-shaders";

const TAU = Math.PI * 2;
const STEP = 1 / 60;
const BEND_TIME = 0.095;
const BURST_TIME = 0.9;
const JAB_TIME = 0.26;
const SHOULDERS = 0.25;
const WARY_TIME = 2.4;
const PELLET_LIFE = 14;
const SWIM_ROOM = 0.5;
const FEELERS = [1, 5, 9, 13];
const ROUND_THE_OUTSIDE = 0.44;
const WALL = { ahead: 0.42, reach: 0.24, push: 3 };
const DOCKED = 0.15;
const PART = { close: 0.32, away: 0.7, back: 0.25, slowly: 1.2, quickly: 2.6, longest: 2 };
const NERVES = { scared: 0.95, follows: 0.6, widest: 4 };

export interface Box {
	left: number;
	right: number;
	bottom: number;
	top: number;
}

export interface Hand {
	x: number;
	y: number;
	speed: number;
	isOver: boolean;
}

type State = "roam" | "gather" | "part" | "race" | "bend" | "burst";

export interface Fish {
	state: State;
	x: number;
	y: number;
	heading: number;
	turning: number;
	speed: number;
	born: number;
	length: number;
	depth: number;
	home: number;
	beat: number;
	swing: number;
	spread: number;
	drift: number;
	bold: number;
	clock: number;
	wary: number;
	curl: number;
	slot: number;
	peck: number;
	jab: number;
	bite: number;
	mouth: number;
	shown: number;
	wish: { x: number; y: number; speed: number; turn: number };
	jointX: Float32Array;
	jointY: Float32Array;
	bends: Float32Array;
}

export interface Pellet {
	x: number;
	y: number;
	age: number;
	isThere: boolean;
	hunters: number;
}

export interface Habits {
	count: number;
	size: number;
	pace: number;
	trust: number;
	seed: number;
}

type Touch = (x: number, y: number, strength: number) => void;

export type School = ReturnType<typeof createSchool>;

const share = (dt: number, rate: number) => 1 - Math.exp(-dt * rate);
export const halfTurn = (angle: number) => angle - TAU * Math.round(angle / TAU);
const spreadOut = (i: number) => (i * 0.618034 + 0.13) % 1;

function hatch(i: number, random: () => number): Fish {
	const home = 0.04 + 0.14 * spreadOut(i);
	return {
		state: "roam",
		x: 0,
		y: 0,
		heading: 0,
		turning: random(),
		speed: 0.2,
		born: 0.44 + 0.34 * random(),
		length: 0.6,
		depth: home,
		home,
		beat: random() * TAU,
		swing: 0.4,
		spread: 0.6,
		drift: random() * TAU,
		bold: (i * 0.618034) % 1,
		clock: random(),
		wary: random(),
		curl: random(),
		slot: random(),
		peck: random(),
		jab: random(),
		bite: random(),
		mouth: random(),
		shown: random(),
		wish: { x: random(), y: random(), speed: random(), turn: random() },
		jointX: new Float32Array(JOINTS),
		jointY: new Float32Array(JOINTS),
		bends: new Float32Array(JOINTS),
	};
}

export function createSchool(random: () => number, touch: Touch) {
	const fish = Array.from({ length: MOST_FISH }, (_, i) => hatch(i, random));
	const pellets = Array.from({ length: PELLETS }, (): Pellet => ({ x: random(), y: random(), age: random(), isThere: false, hunters: 0 }));
	const hand: Hand = { x: 0, y: 0, speed: 0, isOver: false };
	const box: Box = { left: 0, right: 1, bottom: 0, top: 1 };
	const habits: Habits = { count: 0, size: 0, pace: 1, trust: 1, seed: 0 };
	return { fish, pellets, hand, box, habits, random, touch, calmness: 0, still: 0, gathered: 0, food: 0, fright: 0, whirl: 1 };
}

function layStraight(one: Fish) {
	const gap = one.length / (JOINTS - 1);
	one.bends.fill(0);
	for (let j = 0; j < JOINTS; j++) {
		one.jointX[j] = one.x - Math.cos(one.heading) * gap * j;
		one.jointY[j] = one.y - Math.sin(one.heading) * gap * j;
	}
}

export function scatter({ fish, pellets, box, random }: School) {
	for (const one of fish) {
		one.state = "burst";
		one.x = box.left + (box.right - box.left) * random();
		one.y = box.bottom + (box.top - box.bottom) * random();
		one.heading = random() * TAU;
		one.turning = one.clock = one.wary = one.jab = one.bite = one.mouth = 0;
		one.shown = 1;
		layStraight(one);
	}
	for (const pellet of pellets) pellet.isThere = false;
}

export function moveInto({ fish, hand, box }: School, next: Box, isStill: boolean) {
	const shiftX = (x: number) => next.left + ((x - box.left) / (box.right - box.left)) * (next.right - next.left) - x;
	const shiftY = (y: number) => next.bottom + ((y - box.bottom) / (box.top - box.bottom)) * (next.top - next.bottom) - y;
	for (const one of fish) {
		const { x, y } = isStill && one.state === "gather" ? hand : one;
		const dx = shiftX(x);
		const dy = shiftY(y);
		one.x += dx;
		one.y += dy;
		for (let j = 0; j < JOINTS; j++) {
			one.jointX[j] += dx;
			one.jointY[j] += dy;
		}
	}
	if (isStill) {
		hand.x += shiftX(hand.x);
		hand.y += shiftY(hand.y);
	}
	Object.assign(box, next);
}

export function adopt(school: School, next: Habits, fadesIn: boolean) {
	const { fish, habits } = school;
	const isResized = next.size !== habits.size;
	for (let i = habits.count; i < next.count; i++) fish[i].shown = fadesIn ? 0 : 1;
	Object.assign(habits, next);
	if (!isResized) return;
	for (const one of fish) {
		one.length = one.born * next.size;
		followHead(one, 1, 1, 0);
	}
}

export function dropPellet({ pellets }: School, x: number, y: number) {
	let free = pellets[0];
	for (const pellet of pellets) {
		if (!free.isThere) break;
		if (!pellet.isThere || pellet.age > free.age) free = pellet;
	}
	Object.assign(free, { x, y, age: 0, isThere: true });
}

function feelHand(school: School, dt: number) {
	const { hand, habits, fish, food } = school;
	const limit = food > 0 ? Infinity : NERVES.scared * habits.trust;
	const isLeading = hand.isOver && hand.speed < limit * NERVES.follows;
	school.still = hand.isOver && hand.speed < 0.14 ? school.still + dt : 0;
	school.calmness = clamp(school.calmness + (school.still > 0.35 ? (dt / 1.5) * habits.trust : isLeading ? -dt / 4 : -dt / 0.5), 0, 1);
	school.fright = hand.isOver && hand.speed > limit ? 0.34 + 0.12 * Math.min(hand.speed, NERVES.widest) : 0;
	school.gathered = 0;
	for (let i = 0; i < habits.count; i++) if (fish[i].state === "gather") school.gathered++;
}

function agePellets(school: School, dt: number) {
	school.food = 0;
	for (let i = 0; i < PELLETS; i++) {
		const pellet = school.pellets[i];
		pellet.age += dt;
		pellet.hunters = 0;
		if (pellet.age > PELLET_LIFE) pellet.isThere = false;
		if (pellet.isThere) school.food++;
	}
}

function turnBy(one: Fish, angle: number) {
	const lever = SHOULDERS * one.length;
	const next = one.heading + angle;
	one.x += (Math.cos(next) - Math.cos(one.heading)) * lever;
	one.y += (Math.sin(next) - Math.sin(one.heading)) * lever;
	one.heading = halfTurn(next);
}

const isStartled = ({ hand, fright }: School, one: Fish) => fright > 0 && distance(one.jointX[5] - hand.x, one.jointY[5] - hand.y) < fright;

function startle(one: Fish, { x, y }: Hand) {
	const away = halfTurn(Math.atan2(one.y - y, one.x - x) - one.heading);
	one.curl = (away < 0 ? -1 : 1) * clamp(Math.abs(away), 0.9, 2.1);
	one.state = "bend";
	one.clock = 0;
	one.wary = WARY_TIME;
}

function bend(school: School, one: Fish, dt: number) {
	const { length } = one;
	turnBy(one, (one.curl / BEND_TIME) * dt);
	one.speed += (0.35 * length - one.speed) * share(dt, 30);
	if (one.clock < BEND_TIME) return;
	one.state = "burst";
	one.clock = 0;
	one.speed = (4.2 + 1.4 * one.bold) * length;
	one.turning = 0;
	one.beat = one.curl > 0 ? 4.4 : 1.2;
	school.touch(one.jointX[12], one.jointY[12], 0.9);
}

const inward = (at: number, low: number, high: number, reach: number) => (Math.max(0, low + reach - at) - Math.max(0, at - high + reach)) / reach;

function burst({ box, habits, random }: School, one: Fish, dt: number) {
	const cruise = 0.42 * one.length * habits.pace;
	one.speed = cruise + (one.speed - cruise) * Math.exp(-dt / 0.42);
	turnBy(one, one.curl * 0.2 * dt);
	const isAtEdge = one.x < box.left + 0.05 || one.x > box.right - 0.05 || one.y < box.bottom + 0.05 || one.y > box.top - 0.05;
	if (isAtEdge) {
		const x = inward(one.x, box.left - 0.15, box.right + 0.15, 0.2);
		const y = inward(one.y, box.bottom - 0.15, box.top + 0.15, 0.2);
		const goal = Math.atan2(Math.sin(one.heading) + y * 3, Math.cos(one.heading) + x * 3);
		turnBy(one, clamp(halfTurn(goal - one.heading), -7 * dt, 7 * dt));
	}
	if (one.clock > BURST_TIME) {
		one.state = "roam";
		one.drift = random() * TAU;
	}
}

function nearestPellet({ pellets }: School, one: Fish) {
	let best: Pellet | null = null;
	let least = 2.6;
	for (let i = 0; i < PELLETS; i++) {
		const pellet = pellets[i];
		if (!pellet.isThere || pellet.age < 0.18 + 0.5 * (1 - one.bold)) continue;
		const x = pellet.x - one.x;
		const y = pellet.y - one.y;
		const cost = distance(x, y) + 0.22 * Math.abs(halfTurn(Math.atan2(y, x) - one.heading)) + 0.35 * pellet.hunters;
		if (cost < least) {
			least = cost;
			best = pellet;
		}
	}
	if (best) best.hunters++;
	return best;
}

function steerTo({ wish }: Fish, x: number, y: number, speed: number, turn: number) {
	wish.x = x;
	wish.y = y;
	wish.speed = speed;
	wish.turn = turn;
}

function race(school: School, one: Fish, pellet: Pellet) {
	const { length } = one;
	const x = pellet.x - one.x;
	const y = pellet.y - one.y;
	const far = distance(x, y);
	const isBehind = Math.abs(halfTurn(Math.atan2(y, x) - one.heading)) > 0.9;
	one.state = "race";
	steerTo(one, x, y, isBehind ? 0.3 * length : clamp(far * 4, 0.5 * length, 2.2 * length), 4);
	if (far < 0.17 && !isBehind) one.bite = 0.1;
	if (far > 0.045) return;
	pellet.isThere = false;
	school.touch(pellet.x, pellet.y, 0.8);
	one.speed *= 0.35;
	one.jab = 0;
	one.drift = school.random() * TAU;
}

function wantsToGather({ hand, habits, calmness, gathered }: School, one: Fish) {
	if (one.wary > 0 || calmness <= 0.12 + 0.6 * (1 - one.bold)) return false;
	if (one.state !== "gather" && gathered >= Math.max(1, Math.round(habits.count * 0.7))) return false;
	return distance(one.x - hand.x, one.y - hand.y) < 2.1;
}

function takeSlot(school: School, one: Fish) {
	one.state = "gather";
	one.clock = 0;
	one.slot = Math.atan2(one.y - school.hand.y, one.x - school.hand.x);
	if (!school.gathered) school.whirl = Math.sign(one.slot) || 1;
	one.peck = 0.15 + 0.4 * school.random();
	school.gathered++;
}

function makeRoom({ fish, habits, gathered }: School, one: Fish, dt: number) {
	const gap = Math.min(1.5, 5.8 / Math.max(1, gathered));
	let push = 0;
	for (let i = 0; i < habits.count; i++) {
		if (fish[i] === one || fish[i].state !== "gather") continue;
		const apart = halfTurn(one.slot - fish[i].slot);
		if (Math.abs(apart) < gap) push += (apart >= 0 ? 1 : -1) * (gap - Math.abs(apart));
	}
	one.slot = halfTurn(one.slot + clamp(push, -1, 1) * 1.7 * dt);
}

function nibble(school: School, one: Fish, dt: number) {
	one.peck -= dt;
	if (one.peck > 0) return;
	one.peck = 0.6 + 0.8 * school.random();
	one.jab = JAB_TIME;
	one.bite = 0.32;
	school.touch(one.x + Math.cos(one.heading) * 0.02, one.y + Math.sin(one.heading) * 0.02, 0.42);
}

function hover(school: School, one: Fish, x: number, y: number, dt: number) {
	const { hand } = school;
	const toward = Math.atan2(hand.y - one.y, hand.x - one.x) + 0.12 * Math.sin(one.drift);
	const aheadX = Math.cos(one.heading);
	const aheadY = Math.sin(one.heading);
	const along = x * aheadX + y * aheadY;
	const aside = share(dt, 1.6);
	one.x += (x - along * aheadX) * aside;
	one.y += (y - along * aheadY) * aside;
	one.speed += (clamp(along * 3, -0.12, 0.3) - one.speed) * share(dt, 6);
	steerTo(one, Math.cos(toward), Math.sin(toward), one.speed, 2.4);
	if (Math.abs(along) < 0.04) nibble(school, one, dt);
}

function gather(school: School, one: Fish, dt: number) {
	const { hand, gathered } = school;
	const { length } = one;
	if (one.state !== "gather") takeSlot(school, one);
	makeRoom(school, one, dt);
	const lip = 0.07 + 0.017 * gathered;
	const angle = Math.atan2(one.y - hand.y, one.x - hand.x);
	const around = halfTurn(one.slot - angle);
	const goesRound = Math.abs(around) > ROUND_THE_OUTSIDE;
	const toward = goesRound ? angle + clamp(around, -0.7, 0.7) : one.slot;
	const reach = goesRound ? lip + 0.25 : lip;
	const x = hand.x + Math.cos(toward) * reach - one.x;
	const y = hand.y + Math.sin(toward) * reach - one.y;
	const far = distance(x, y);
	const facing = Math.abs(halfTurn(Math.atan2(hand.y - one.y, hand.x - one.x) - one.heading));
	if (!goesRound && far < DOCKED && facing < 0.9) return hover(school, one, x, y, dt);
	const isTurned = Math.abs(halfTurn(Math.atan2(y, x) - one.heading)) > 0.8 && far > 0.09;
	const speed = Math.min(1.7 * length, 0.015 + far * 1.7);
	steerTo(one, x, y, isTurned ? Math.max(speed * 0.5, 0.34 * length) : speed, 3.6);
}

function part({ hand, habits, whirl }: School, one: Fish, dt: number) {
	if (one.state !== "part") one.clock = 0;
	const x = one.x - hand.x;
	const y = one.y - hand.y;
	const far = distance(x, y);
	const aside = one.heading + whirl * 1.4;
	const isClose = far < PART.close && one.clock < PART.longest / 2;
	const isOut = one.clock > 0.2 && Math.abs(halfTurn(Math.atan2(y, x) - one.heading)) < 0.9;
	one.state = isOut || far > PART.away || one.clock > PART.longest ? "roam" : "part";
	one.drift = 0;
	one.speed += ((isClose ? -PART.back : 0.3 * one.length * habits.pace) - one.speed) * share(dt, 5);
	steerTo(one, Math.cos(aside), Math.sin(aside), one.speed, isClose ? PART.slowly : PART.quickly);
}

function giveWay({ fish, habits }: School, one: Fish) {
	const { wish } = one;
	const aheadX = Math.cos(one.heading);
	const aheadY = Math.sin(one.heading);
	const x = one.x + aheadX * 0.3;
	const y = one.y + aheadY * 0.3;
	for (let i = 0; i < habits.count; i++) {
		const other = fish[i];
		const reach = SWIM_ROOM + other.length;
		if (other === one || Math.abs(x - other.x) > reach || Math.abs(y - other.y) > reach) continue;
		const { jointX, jointY } = other;
		let least = SWIM_ROOM * SWIM_ROOM;
		let nearest = -1;
		for (let k = 0; k < FEELERS.length; k++) {
			const dx = x - jointX[FEELERS[k]];
			const dy = y - jointY[FEELERS[k]];
			const far = dx * dx + dy * dy;
			if (far >= least) continue;
			least = far;
			nearest = FEELERS[k];
		}
		if (nearest < 0 || least < 1e-8) continue;
		const near = Math.sqrt(least);
		const awayX = x - jointX[nearest];
		const awayY = y - jointY[nearest];
		const push = 2 * (1 - near / SWIM_ROOM);
		wish.x += push * (awayX / near - 1.3 * Math.cos(other.heading));
		wish.y += push * (awayY / near - 1.3 * Math.sin(other.heading));
	}
	wish.speed *= 0.5 + 0.5 * clamp(wish.x * aheadX + wish.y * aheadY, 0, 1);
}

function roam(school: School, one: Fish) {
	const { box, habits } = school;
	const { wish, heading } = one;
	const wander = heading + Math.sin(one.drift) * 0.9;
	one.state = "roam";
	wish.x = Math.cos(wander) + WALL.push * inward(one.x + Math.cos(heading) * WALL.ahead, box.left, box.right, WALL.reach);
	wish.y = Math.sin(wander) + WALL.push * inward(one.y + Math.sin(heading) * WALL.ahead, box.bottom, box.top, WALL.reach);
	wish.speed = 0.47 * one.length * habits.pace;
	wish.turn = 1.6;
	giveWay(school, one);
}

function decide(school: School, one: Fish, dt: number) {
	one.drift += (school.random() - 0.5) * 3.2 * Math.sqrt(dt);
	const pellet = nearestPellet(school, one);
	if (pellet) race(school, one, pellet);
	else if (wantsToGather(school, one)) gather(school, one, dt);
	else if (one.state === "gather" || one.state === "part") part(school, one, dt);
	else roam(school, one);
	const { wish } = one;
	const turn = clamp(halfTurn(Math.atan2(wish.y, wish.x) - one.heading) * 3.2, -wish.turn, wish.turn);
	one.turning += (turn - one.turning) * share(dt, 6);
	turnBy(one, one.turning * dt);
	one.speed += (wish.speed - one.speed) * share(dt, wish.speed > one.speed ? 2.4 : 1.7);
}

function swim(one: Fish, level: number, dt: number) {
	const stroke = Math.abs(one.speed) / one.length;
	const lunge = one.jab > 0 ? 0.46 * Math.sin(TAU * (1 - one.jab / JAB_TIME)) : 0;
	if (one.jab > 0) one.jab -= dt;
	if (one.bite > 0) one.bite -= dt;
	one.mouth += ((one.bite > 0 ? 1 : 0) - one.mouth) * share(dt, 15);
	one.x += Math.cos(one.heading) * (one.speed + lunge) * dt;
	one.y += Math.sin(one.heading) * (one.speed + lunge) * dt;
	one.depth += (level - one.depth) * share(dt, 1.4);
	one.beat = halfTurn(one.beat + TAU * clamp(0.5 + 1.45 * stroke, 0.4, 6.5) * dt);
	const swing = one.state === "bend" ? 0.05 : clamp(0.28 + 0.62 * stroke + Math.abs(one.turning) * 0.12, 0.28, 1.25);
	one.swing += (swing - one.swing) * share(dt, 9);
	const spread = clamp(1.15 - 0.75 * stroke + Math.abs(one.turning) * 0.12, 0.05, 1);
	one.spread += (spread - one.spread) * share(dt, stroke > 1.5 ? 14 : 3);
}

function followHead(one: Fish, loose: number, straighten: number, pull: number) {
	const gap = one.length / (JOINTS - 1);
	const { jointX, jointY, bends } = one;
	let along = one.heading + Math.PI;
	jointX[0] = one.x;
	jointY[0] = one.y;
	for (let j = 1; j < JOINTS; j++) {
		const limit = (0.045 + (0.15 * j) / JOINTS) * loose;
		const goal = clamp(halfTurn(Math.atan2(jointY[j] - jointY[j - 1], jointX[j] - jointX[j - 1]) - along), -limit, limit);
		bends[j] = (bends[j] + (goal - bends[j]) * pull) * straighten;
		along += bends[j];
		jointX[j] = jointX[j - 1] + Math.cos(along) * gap;
		jointY[j] = jointY[j - 1] + Math.sin(along) * gap;
	}
}

function stepFish(school: School, i: number, dt: number, straighten: number) {
	const { fish, habits, hand } = school;
	const one = fish[i];
	one.clock += dt;
	if (one.wary > 0) one.wary -= dt;
	if (one.shown < 1) one.shown = Math.min(1, one.shown + dt * 2);
	const isFleeing = one.state === "bend" || one.state === "burst";
	if (!isFleeing && isStartled(school, one)) startle(one, hand);
	if (one.state === "bend") bend(school, one, dt);
	else if (one.state === "burst") burst(school, one, dt);
	else decide(school, one, dt);
	const isNear = one.state === "gather" || one.state === "race";
	swim(one, isNear ? 0.03 + (0.05 * i) / habits.count : one.home + (one.state === "burst" ? 0.1 : 0), dt);
	followHead(one, one.state === "bend" ? 1.5 : 1, straighten, share(dt, 30));
}

export function stepSchool(school: School, dt: number) {
	const steps = Math.max(1, Math.ceil(dt / STEP - 0.1));
	const each = dt / steps;
	const straighten = 0.985 ** (each * 60);
	for (let k = 0; k < steps; k++) {
		feelHand(school, each);
		agePellets(school, each);
		for (let i = 0; i < school.habits.count; i++) stepFish(school, i, each, straighten);
	}
}

export function writeSpine(one: Fish, out: Float32Array, from: number) {
	const { length, jointX, jointY, beat, swing, spread, mouth } = one;
	for (let j = 0; j < JOINTS; j++) {
		const s = j / (JOINTS - 1);
		const a = Math.max(0, j - 1);
		const b = Math.min(JOINTS - 1, j + 1);
		const x = jointX[a] - jointX[b];
		const y = jointY[a] - jointY[b];
		const wave = beat - TAU * 1.05 * s;
		const sway = (length * (0.02 - 0.0825 * s + 0.1625 * s * s) * swing * Math.sin(wave)) / (distance(x, y) || 1);
		const at = from + j * 4;
		out[at] = jointX[j] - y * sway;
		out[at + 1] = jointY[j] + x * sway;
		out[at + 2] = Math.cos(wave) * Math.min(1, swing);
		out[at + 3] = j ? spread : mouth;
	}
}
