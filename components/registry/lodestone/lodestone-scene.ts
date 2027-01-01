import { strewFilings, type Filings, type Recipe, type Sheet } from "./lodestone-filings";
import { createIron, type Forces, type Look, type Magnet, type View } from "./lodestone-iron";
import type { Lettering } from "./lodestone-letters";

export type Feel = { magnet: number; friction: number; carry: number; heal: number };
export type Wish = { lettering: Lettering; sheet: Sheet; recipe: Recipe; opening: "poured" | "settled"; isStill: boolean };
export type Scene = NonNullable<ReturnType<typeof createScene>>;

type Arrival = "poured" | "knocked" | "shaken" | "moved" | "settled";
type Order = { arrival: Arrival; work: ReturnType<typeof strewFilings>; turn: IteratorResult<void, Filings | null> };

const STEPS_PER_SECOND = 120;
const FAR = 1e3;
const KNOCK_AT = 0.62;
const CALL_TIME = 0.42;
const SLOWEST_WAVE = 9;
const LEAD = 0.4;
const ARRIVAL_TIME = 1.5;
const SHAKE_TIME = 0.4;
const SETTLING_STEPS = 90;
const SETTLING_AT_ONCE = 30;
const FIRST_SLICE = 10;
const SLICE = 7;
const DEEP = 0.2;
const CLOSE = 0.08;
const PASSES = 2;
const OUTSIDE = 0.8;
const PASS_SPEED = 4.2;
const GONE = 0.001;
const PATIENCE = 1.2;
const SUNK = 0.18;
const TIME_TO_JUDGE = 0.5;
const FRAMES_OF_CHANGE = 8;
const SLOWEST_FRAME = 0.06;
const SLOW_FRAME = 0.02;
const SLOW_ARRIVAL = 0.034;
const SMOOTH_FRAME = 0.018;
const SMOOTH_ROUNDS = 4;
const MOST_TRIES = 2;
const GOOD_FRAME = 0.013;
const ANOTHER_SIZE = 1.5;
const FASTEST_BULGE = 6;

const FOLLOW = 16;
const APPEAR = 7;
const SINK = 2.5;
const FADE = 11;
const PRESS = 20;
const RELEASE = 9;
const FEEL_SPEED = 12;

const shareOf = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);
const toward = (from: number, to: number, rate: number, dt: number) => from + (to - from) * shareOf(rate, dt);

function createMagnet() {
	const magnet: Magnet = { x: 0, y: 0, angle: 0, depth: DEEP, strength: 0 };
	const goal = { x: 0, y: 0, isNear: false, isPressed: false, still: 0 };
	const speed = { x: 0, y: 0, pace: 0 };
	let isSettled = true;
	let pass: { age: number; time: number; from: number; to: number; y: number } | null = null;

	const followPass = (dt: number) => {
		if (!pass) return;
		pass.age += dt;
		const share = pass.age / pass.time;
		goal.x = pass.from + (pass.to - pass.from) * share;
		goal.y = pass.y + 0.3 * Math.sin(2 * Math.PI * share);
		goal.isNear = share < 1;
		if (share >= 1) pass = null;
	};
	const leave = () => {
		goal.isNear = goal.isPressed = false;
		pass = null;
	};
	const turnAlong = (pace: number, dt: number) => {
		const turn = Math.atan2(speed.y, speed.x) - magnet.angle;
		magnet.angle += (turn - Math.PI * Math.round(turn / Math.PI)) * shareOf(7 * Math.min(1, pace / 3), dt);
	};

	return {
		magnet,
		isBusy: () => goal.isPressed || pass !== null || !isSettled,
		isAway: () => !goal.isNear,
		pace: () => speed.pace,
		pressed: () => (DEEP - magnet.depth) / (DEEP - CLOSE),
		point(x: number, y: number) {
			if (!goal.isNear && magnet.strength < 0.02) Object.assign(magnet, { x, y });
			goal.x = x;
			goal.y = y;
			goal.isNear = true;
			goal.still = 0;
			pass = null;
		},
		press(isPressed: boolean) {
			goal.isPressed = isPressed;
		},
		leave,
		drop() {
			leave();
			Object.assign(magnet, { depth: DEEP, strength: 0 });
		},
		rescale(scale: number) {
			for (const place of [magnet, goal]) {
				place.x *= scale;
				place.y *= scale;
			}
			pass = null;
		},
		passBy(width: number, y: number) {
			if (goal.isNear) return false;
			const [from, to] = Math.random() < 0.5 ? [-OUTSIDE, width + OUTSIDE] : [width + OUTSIDE, -OUTSIDE];
			pass = { age: 0, time: 0.9 + width / PASS_SPEED, from, to, y };
			Object.assign(magnet, { x: from, y, strength: 0 });
			return true;
		},
		move(strongest: number, dt: number) {
			followPass(dt);
			if (!goal.isNear && magnet.strength < GONE) {
				magnet.strength = speed.x = speed.y = speed.pace = 0;
				isSettled = true;
				return;
			}
			const { x, y } = magnet;
			if (goal.isNear) {
				magnet.x = toward(x, goal.x, FOLLOW, dt);
				magnet.y = toward(y, goal.y, FOLLOW, dt);
			}
			goal.still = goal.isPressed || pass ? 0 : goal.still + dt;
			const sinks = goal.still > PATIENCE;
			const wanted = goal.isNear ? 0.5 * strongest * (sinks ? SUNK : 1) : 0;
			magnet.strength = toward(magnet.strength, wanted, goal.isNear ? (sinks ? SINK : APPEAR) : FADE, dt);
			isSettled = !goal.isNear || (sinks && Math.abs(magnet.strength - wanted) < 0.01);
			magnet.depth = goal.isPressed ? toward(magnet.depth, CLOSE, PRESS, dt) : toward(magnet.depth, DEEP, RELEASE, dt);
			speed.x = toward(speed.x, (magnet.x - x) / dt, FEEL_SPEED, dt);
			speed.y = toward(speed.y, (magnet.y - y) / dt, FEEL_SPEED, dt);
			speed.pace = Math.sqrt(speed.x * speed.x + speed.y * speed.y);
			if (speed.pace > 0.35) turnAlong(speed.pace, dt);
		},
	};
}

function createTempo() {
	let frames = 0;
	let time = 0;
	let slowRounds = 0;
	let smoothRounds = 0;
	let tries = 0;
	let frameBefore = 0;
	let frameAfter = Infinity;
	let budget = Infinity;
	let isDecided = false;
	let judgedSize = 0;
	let wasArriving = false;

	const measureAgain = () => {
		frames = time = slowRounds = smoothRounds = frameBefore = 0;
		frameAfter = budget = Infinity;
		isDecided = false;
	};
	const startOver = (size: number) => {
		judgedSize = size;
		tries = 0;
		measureAgain();
	};
	const decide = (frame: number, drawn: number, slow: number) => {
		if (isDecided) {
			smoothRounds = frame < SMOOTH_FRAME ? smoothRounds + 1 : 0;
			if (smoothRounds < SMOOTH_ROUNDS) return;
			tries++;
			measureAgain();
			frames = -FRAMES_OF_CHANGE;
			return;
		}
		if (frameBefore > 0) {
			isDecided = true;
			frameAfter = frame;
			if (frame > 0.9 * frameBefore && frame < SLOWEST_FRAME) budget = Infinity;
			return;
		}
		slowRounds = frame > slow ? slowRounds + 1 : 0;
		if (slowRounds < 2) return;
		frameBefore = frame;
		frames = -FRAMES_OF_CHANGE;
		budget = (drawn * GOOD_FRAME) / frame;
	};

	return {
		budget: () => budget,
		judge(dt: number, drawn: number, size: number, isArriving: boolean) {
			const isWeak = frameBefore > 0 && frameAfter > SMOOTH_FRAME;
			if ((isArriving !== wasArriving && !isWeak) || Math.max(size, judgedSize) > ANOTHER_SIZE * Math.min(size, judgedSize)) startOver(size);
			wasArriving = isArriving;
			if (dt === 0 || (isDecided && (budget === Infinity || tries === MOST_TRIES))) return;
			if (++frames > 0) time += dt;
			if (time < (isArriving ? 0.5 : 1) * TIME_TO_JUDGE) return;
			const frame = time / frames;
			frames = time = 0;
			decide(frame, drawn, isArriving ? SLOW_ARRIVAL : SLOW_FRAME);
		},
	};
}

export function createScene(canvas: HTMLCanvasElement, sheet: Sheet) {
	const iron = createIron(canvas, sheet);
	if (!iron) return null;
	const hand = createMagnet();
	const tempo = createTempo();
	const view: View = { near: 0, close: 0, pour: FAR, budget: Infinity };
	const forces: Forces = { friction: 0.5, heal: 1.2, slide: 1, share: 0, radius: 0.9, size: 1, front: FAR, way: 1, shake: 0 };
	const wave = { start: 0, speed: SLOWEST_WAVE, at: 0, hasKnocked: true };
	let wish: Wish | null = null;
	let order: Order | null = null;
	let laid: Filings | null = null;
	let clock = FAR;
	let settling = 0;
	let shaking = 0;
	let quiet = 0;
	let passesLeft = PASSES;
	let rest = 0;

	const unit = () => laid?.unit ?? 1;
	const front = () => (clock < wave.at ? -FAR : wave.start + (clock - wave.at) * wave.speed);
	const isCalling = () => clock < wave.at + CALL_TIME;
	const isArriving = () => clock < wave.at + ARRIVAL_TIME;
	const isLaid = () => laid !== null && settling === 0;
	const isBusy = () => wish !== null || order !== null || settling > 0;

	const aimWave = ({ lettering: { lines }, sheet, unit, way }: Filings) => {
		const edges = lines.length > 0 ? lines.flatMap(({ left, right }) => [left, right]) : [0, sheet.width];
		const left = Math.min(...edges) / unit;
		const right = Math.max(...edges) / unit;
		forces.way = way;
		wave.start = (way > 0 ? left : -right) - LEAD;
		wave.speed = Math.max(SLOWEST_WAVE, (right - left) / CALL_TIME);
		iron.setWave(wave.speed);
	};
	const call = (at: number) => {
		wave.at = at;
		wave.hasKnocked = false;
	};
	const settle = () => {
		clock = FAR;
		wave.at = 0;
		wave.hasKnocked = true;
		settling = SETTLING_STEPS;
		shaking = 0;
	};

	const begin = (arrival: Arrival, filings: Filings) => {
		hand.rescale(unit() / filings.unit);
		laid = filings;
		aimWave(filings);
		iron.load(filings);
		if (arrival === "settled") {
			settle();
			hand.drop();
		}
		if (arrival === "shaken" && !isArriving()) shaking = SHAKE_TIME;
		if (arrival === "knocked" && !isCalling()) call(clock);
		if (arrival === "poured") {
			clock = 0;
			call(KNOCK_AT);
		}
		forces.front = front();
		iron.step(0, hand.magnet, forces);
	};
	const arrivalOf = ({ lettering, recipe, opening, isStill }: Wish): Arrival => {
		if (isStill) return "settled";
		if (!laid || !isLaid()) return opening;
		const hadLetters = laid.lettering.lines.length > 0;
		if (laid.lettering.text !== lettering.text || hadLetters !== lettering.lines.length > 0) return "knocked";
		return laid.recipe === recipe ? "moved" : "shaken";
	};
	const takeOrder = (next: Wish): Order => {
		const { lettering, sheet, recipe } = next;
		const arrival = arrivalOf(next);
		const before = arrival === "poured" || arrival === "settled" ? null : laid;
		const calledTo = before ? front() : arrival === "poured" ? -FAR : FAR;
		const work = strewFilings(lettering, sheet, recipe, { before, isNewWord: arrival === "knocked", calledTo });
		return { arrival, work, turn: work.next() };
	};
	const strew = () => {
		const until = performance.now() + (laid ? SLICE : FIRST_SLICE);
		if (!order && wish) {
			order = takeOrder(wish);
			wish = null;
		}
		if (!order) return;
		while (!order.turn.done && performance.now() < until) order.turn = order.work.next();
		if (!order.turn.done || iron.prepare() !== "ready") return;
		if (order.turn.value) begin(order.arrival, order.turn.value);
		order = null;
	};
	const settleSome = () => {
		Object.assign(forces, { friction: 0.5, heal: 1.2, slide: 0, share: 0, front: FAR });
		for (let i = 0; i < SETTLING_AT_ONCE && settling > 0; i++, settling--) {
			forces.shake = settling / SETTLING_STEPS;
			iron.step(1 / STEPS_PER_SECOND, hand.magnet, forces);
		}
	};
	const step = (feel: Feel, isStill: boolean, height: number, dt: number) => {
		clock += dt;
		if (!wave.hasKnocked && clock >= wave.at) {
			wave.hasKnocked = true;
			iron.knock(wave.start * forces.way, height / 2);
		}
		hand.move(feel.magnet, dt);
		const pressed = hand.pressed();
		shaking = Math.max(0, shaking - dt);
		forces.friction = feel.friction;
		forces.heal = isArriving() ? Math.max(1.2, feel.heal) : feel.heal;
		forces.slide = isStill ? 0 : 1;
		forces.share = isStill || hand.magnet.strength < 0.12 ? 0 : feel.carry * (1 + 2.4 * pressed);
		forces.radius = 0.9 + 0.4 * pressed;
		forces.size = 1 - 0.2 * pressed;
		forces.shake = (0.6 * shaking) / SHAKE_TIME;
		forces.front = front();
		iron.step(dt, hand.magnet, forces);
		quiet = hand.pace() > 0.02 || isArriving() || hand.isBusy() || !iron.isCalm() ? 0 : quiet + dt;
	};

	return {
		gl: iron.gl,
		state: iron.state,
		dispose: iron.dispose,
		isBusy,
		isLaid,
		quiet: () => quiet,
		canPass: () => passesLeft > 0 && hand.isAway() && laid !== null && laid.lettering.lines.length > 0,
		lay(next: Wish) {
			wish = next;
			quiet = 0;
		},
		finish(isStill: boolean) {
			if (wish) wish.isStill = true;
			if (order) order.arrival = "settled";
			if (laid && (isStill || isArriving())) {
				settle();
				hand.drop();
			}
			hand.leave();
			quiet = 0;
		},
		point(x: number, y: number) {
			hand.point(x / unit(), y / unit());
			passesLeft = PASSES;
			quiet = 0;
		},
		press(isPressed: boolean) {
			hand.press(isPressed);
			quiet = 0;
		},
		leave() {
			hand.leave();
			quiet = 0;
		},
		knock(x: number, y: number) {
			iron.knock(x / unit(), y / unit());
			quiet = 0;
		},
		tidy() {
			if (laid) settle();
			quiet = 0;
		},
		wander() {
			const line = laid?.lettering.lines[Math.floor(Math.random() * laid.lettering.lines.length)];
			if (!laid || !line || !hand.passBy(laid.width, (line.baseline - 0.36 * laid.lettering.em) / laid.unit)) return;
			passesLeft = Math.max(0, passesLeft - 1);
			quiet = 0;
		},
		advance(dt: number, feel: Feel, isStill: boolean) {
			if (laid && !isBusy()) tempo.judge(dt, canvas.width * canvas.height, laid.sheet.width * laid.sheet.height, isArriving());
			strew();
			const steps = dt > 0 ? Math.max(1, Math.round(dt * STEPS_PER_SECOND)) : 0;
			if (settling > 0) settleSome();
			else if (laid) for (let i = 0; i < steps; i++) step(feel, isStill, laid.height, dt / steps);
			rest = isStill ? 1 : 0.4 + 4.6 / Math.max(0.2, feel.heal);
			return isBusy() || (laid !== null && quiet < rest);
		},
		draw(look: Look, isMoving: boolean) {
			view.near = Math.min(1, 2 * hand.magnet.strength);
			view.close = view.near * hand.pressed() * (1 - Math.min(1, hand.pace() / FASTEST_BULGE));
			view.pour = clock;
			view.budget = isMoving ? tempo.budget() : Infinity;
			iron.draw(look, hand.magnet, view);
		},
	};
}
