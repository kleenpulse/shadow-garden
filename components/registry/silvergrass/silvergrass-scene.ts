import type { Metrics } from "@/hooks/use-animation-loop";
import { createEngine } from "./silvergrass-engine";
import { CREST, CREST_HEIGHT, GUST, clamp, smooth } from "./silvergrass-field";
import { createGeese } from "./silvergrass-geese";
import { BEYOND, RING_LIFE, createWake, findGround, type Hand, type Lane, type Ring, type View } from "./silvergrass-wake";

export type Light = [number, number, number];

export interface Look {
	silver: Light;
	blade: Light;
	glow: Light;
	sky: Light;
	plumes: number;
	leaves: number;
	windSpeed: number;
	windStrength: number;
	bladeHeight: number;
	partRadius: number;
	zoom: number;
	hasGusts: boolean;
	hasMoon: boolean;
	hasSeeds: boolean;
	hasGeese: boolean;
	sways: boolean;
	still: boolean;
	paused: boolean;
}

const LENS = Math.tan((17 * Math.PI) / 180);
const FOCUS = 6;
const SIGNATURE = { depth: 3.7, x: -0.36 * 3.7 * LENS, besideMoon: 0.15 };
const MOONRISE = 3.8;
const BELOW_CREST = 0.4;
const SINK = 0.08;
const WORDS_BEGIN = 0.57;
export const LANE_TIME = 3;
const LANE_FALLS = 30;
const LANE_RISES = 17;
const LANE_CLOSED = LANE_TIME + (CREST + 4) / LANE_RISES;
const PEEK = 0.16;
const TURN_LIMIT = 0.11;
const TURN_LIMIT_AT_WORDS = 0.06;
const TURN_MOST = 0.2;
const LIFT_LOW = 0.45;
const LIFT_HIGH = 1.1;
const FRICTION = 1.9;
const FASTEST = 4;
const DARK_ENOUGH = 0.028;
const FAR_DRIFT = 4096;
const MOST_PIXELS = 2560 * 1440;
const FEWER_PIXELS = 2.1e6;
const FEWEST_SHARE = 0.45;
const GOOD_FRAME = 0.013;
const SLOW_FRAME = 1 / 50;
const SLOWEST_FRAME = 0.06;
const FRAMES_TO_JUDGE = 50;
const FRAMES_OF_CHANGE = 10;
const SECOND_LOOK = 15;
const MUCH_LARGER = 1.5;

const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const wrap = (value: number, period: number) => value - Math.floor(value / period) * period;
const soft = (pull: number, limit: number) => limit * Math.tanh(pull / limit);
const easeOut = (t: number) => 1 - (1 - clamp(t, 0, 1)) ** 3;
const homeward = (value: number, speed: number, dt: number) => speed - (value * 3.2 + speed * 3.4) * dt;
const withPixels = (size: Metrics, most: number): Metrics => {
	const share = Math.min(1, Math.sqrt(most / (size.bufferWidth * size.bufferHeight)));
	return { ...size, bufferWidth: Math.round(size.bufferWidth * share), bufferHeight: Math.round(size.bufferHeight * share) };
};

export const eyeFor = (bladeHeight: number) => 0.45 + 1.5 * bladeHeight;
export const hazeOf = ([r, g, b]: Light): Light => [r * 3.4 + 0.01, g * 3.4 + 0.013, b * 3.4 + 0.018];
export const nightOf = (sky: Light) => {
	const gray = 0.21 * sky[0] + 0.72 * sky[1] + 0.07 * sky[2];
	return sky.map((v) => v * Math.min(1, DARK_ENOUGH / Math.max(gray, 1e-6))) as Light;
};

export function compose(aspect: number, zoom: number, room: number | null) {
	const upright = smooth(1.25, 0.8, aspect);
	const farther = zoom ** 0.8;
	const words = 2 * (room ?? 0);
	const full = mix(0.39, Math.min(0.47, 0.6 * aspect), upright) / farther;
	const sky = clamp(full + words - 0.71, 0, 0.5);
	const lens = LENS * mix(1, 1.15, upright) * farther;
	const radius = clamp(0.71 + sky - words, 0.2, full);
	const moonX = -Math.min(0.32 * aspect, 0.8) * (1 - upright);
	const gap = (2 * WORDS_BEGIN - 1) * aspect - 0.06 - (moonX + radius);
	return {
		lens,
		radius,
		moonX,
		moonY: 0.17 - sky,
		horizon: -0.2 - sky,
		turnAtWords: room === null ? clamp(Math.atan(gap * lens), 0.001, TURN_LIMIT_AT_WORDS) : TURN_LIMIT_AT_WORDS,
	};
}

export function createScene(canvas: HTMLCanvasElement) {
	const engine = createEngine(canvas);
	if (!engine) return null;
	const { setRow, setPower } = engine;
	const geese = createGeese();
	const view: View = { aspect: 1.6, lens: LENS, horizon: -0.2, eye: 1.95, yaw: 0, walk: 0, tall: 1 };
	const hand: Hand = { x: 0, y: 0, drag: 0, reach: 1.2, strength: 0 };
	const aim = { x: 0, y: 0, strength: 0 };
	const lane: Lane = { x: 0, front: BEYOND, back: BEYOND, peek: 0 };
	const parting = { age: Infinity, isPeeking: false };
	const rings: Ring[] = [];
	const wake = createWake(view, hand, rings, lane);
	const camera = { walk: 0, speed: 0, turn: 0, turnSpeed: 0, lift: 0, liftSpeed: 0 };
	const atPress = { ...camera };
	const clock = { age: 0, wind: 0, quiver: 0, sway: 0, shine: 0 };
	const load = { frames: 0, time: 0, slowRounds: 0, before: 0, isJudged: false, wait: SECOND_LOOK, area: 0, most: MOST_PIXELS };
	let moon = compose(view.aspect, 1, 0);
	let full: Metrics | null = null;
	let box: Metrics | null = null;
	let room: number | null = null;
	let home = 0;
	let look: Look | null = null;
	let isHeld = false;
	let isCoasting = false;
	const planted = { plumes: 0, leaves: 0 };

	const moveCamera = (dt: number) => {
		if (isHeld || !isCoasting) return;
		camera.walk += camera.speed * dt;
		camera.speed *= Math.exp(-FRICTION * dt);
		camera.turnSpeed = homeward(camera.turn, camera.turnSpeed, dt);
		camera.turn += camera.turnSpeed * dt;
		camera.liftSpeed = homeward(camera.lift, camera.liftSpeed, dt);
		camera.lift += camera.liftSpeed * dt;
		isCoasting = Math.max(Math.abs(camera.speed), Math.abs(camera.turn), Math.abs(camera.turnSpeed), Math.abs(camera.lift), Math.abs(camera.liftSpeed)) > 1e-4;
		if (!isCoasting) camera.speed = camera.turn = camera.turnSpeed = camera.lift = camera.liftSpeed = 0;
	};

	const moveHand = (dt: number) => {
		hand.drag = 0;
		if (!aim.strength && hand.strength < 0.002) return;
		const follow = 1 - Math.exp(-14 * dt);
		const step = (aim.x - hand.x) * follow;
		hand.x += step;
		hand.y += (aim.y - hand.y) * follow;
		hand.strength += (aim.strength - hand.strength) * (1 - Math.exp(-7 * dt));
		if (dt > 0) hand.drag = clamp(step / dt, -4, 4) * 14;
	};

	const moveLane = (dt: number, isStill: boolean) => {
		parting.age += dt;
		const { age, isPeeking } = parting;
		const shutFor = Math.max(age - LANE_TIME, 0);
		lane.front = isStill ? BEYOND : Math.min(1 + age * LANE_FALLS, BEYOND);
		lane.back = isStill && shutFor ? BEYOND : Math.min(shutFor * LANE_RISES, BEYOND);
		if (age > LANE_CLOSED && !isPeeking && Math.max(lane.peek, clock.shine) < 0.002) {
			lane.peek = clock.shine = 0;
			return;
		}
		lane.peek += ((isPeeking && !isStill ? PEEK : 0) - lane.peek) * (1 - Math.exp(-5 * dt));
		const light = smooth(0, 1.2, age) * (1 - smooth(LANE_TIME, LANE_CLOSED, age));
		clock.shine += (light - clock.shine) * (1 - Math.exp(-3.2 * dt));
	};

	const moveTime = (dt: number, { windSpeed, sways }: Look) => {
		clock.age += dt;
		clock.wind += dt * windSpeed;
		clock.quiver = wrap(clock.quiver + dt * 0.32 * (0.4 + 0.6 * windSpeed), 2 * Math.PI);
		if (sways && !isHeld) clock.sway = wrap(clock.sway + dt * 0.16, 2 * Math.PI);
		if (!rings.length) return;
		for (const ring of rings) ring.age += dt;
		if (rings[0].age > RING_LIFE) rings.shift();
	};

	const isUpright = () => room !== null;
	const turnLimit = () => (camera.turn < 0 && moon.moonX < 0 ? moon.turnAtWords : TURN_LIMIT);
	const setLens = () => {
		view.horizon = moon.horizon - (isUpright() ? SINK * clock.shine : 0);
		setRow("lens", moon.lens, view.aspect, view.horizon, box ? 2 / box.bufferHeight : 0);
	};
	const setStage = () => {
		if (!look || !full) return;
		const { sky, glow, silver, blade } = look;
		const haze = hazeOf(sky);
		box = withPixels(full, load.most);
		view.aspect = box.width / box.height;
		moon = compose(view.aspect, look.zoom, room);
		view.lens = moon.lens;
		view.tall = look.bladeHeight;
		home = SIGNATURE.x - (moon.moonX + SIGNATURE.besideMoon) * SIGNATURE.depth * moon.lens;
		setLens();
		setRow("sky", sky[0] * 0.75, sky[1] * 0.75, sky[2] * 0.75, moon.horizon + 0.22);
		setRow("mist", haze[0], haze[1], haze[2], 0);
		setRow("glow", glow[0], glow[1], glow[2], 0);
		setRow("silver", silver[0], silver[1], silver[2], 0);
		setRow("blade", blade[0], blade[1], blade[2], 0);
	};

	const moveStage = ({ still: isStill, hasMoon, windStrength }: Look) => {
		const { wind, shine } = clock;
		const risen = isStill ? 1 : easeOut(clock.age / MOONRISE);
		const dawn = mix(0.45, 1, risen);
		const power = dawn * (1 + 0.45 * shine);
		view.yaw = camera.turn && soft(camera.turn, turnLimit());
		view.eye = eyeFor(view.tall) + (camera.lift && soft(camera.lift, camera.lift > 0 ? LIFT_HIGH : LIFT_LOW));
		view.walk = home + camera.walk + 0.2 * Math.sin(clock.sway);
		lane.x = moon.moonX - Math.tan(view.yaw) / moon.lens;

		setRow("view", view.eye, Math.sin(view.yaw), Math.cos(view.yaw), view.walk);
		if (isUpright()) setLens();
		setRow("moon", lane.x, moon.moonY - BELOW_CREST * (1 - risen) + (isStill || isUpright() ? 0 : 0.1 * shine), moon.radius, hasMoon ? 1 : 0);
		setRow("wind", wrap(view.walk * GUST.wide - wind * 0.058, 1), wrap(-wind * 0.02, 1), wrap(view.walk * GUST.fine - wind * 0.15, 1), wrap(-wind * 0.05, 1));
		setRow("drift", wrap(wind * 0.0016, 1), wrap(clock.age * 0.05, 1), clock.quiver, wrap(wind * 0.9, FAR_DRIFT));
		setRow("field", view.tall, windStrength, lane.front - 4, lane.back - 5);
		setPower("mist", 0.9 * (isUpright() ? dawn : power));
		setPower("glow", power);
		setPower("silver", 0.3 + 0.8 * shine);
		setPower("blade", shine);
	};

	const drawAt = (most: number) => {
		load.most = most;
		setStage();
	};
	const judgeAgain = (wait: number) => Object.assign(load, { frames: -FRAMES_OF_CHANGE, time: 0, slowRounds: 0, before: 0, isJudged: false, wait, most: MOST_PIXELS });
	const easeLoad = (dt: number, { bufferWidth, bufferHeight }: Metrics) => {
		if (!full || clock.age < MOONRISE) return;
		if (load.isJudged) {
			if (load.most === MOST_PIXELS || (load.time += dt) < load.wait) return;
			judgeAgain(4 * load.wait);
			setStage();
			return;
		}
		if (++load.frames > 0) load.time += dt;
		if (load.frames < FRAMES_TO_JUDGE) return;
		const frame = load.time / load.frames;
		load.frames = load.time = 0;
		if (load.before > 0) {
			load.isJudged = true;
			if (frame > load.before * 0.9 && frame < SLOWEST_FRAME) drawAt(MOST_PIXELS);
			return;
		}
		load.slowRounds = frame > SLOW_FRAME ? load.slowRounds + 1 : 0;
		if (load.slowRounds < 2) return;
		load.before = frame;
		load.area = full.bufferWidth * full.bufferHeight;
		load.frames = -FRAMES_OF_CHANGE;
		drawAt(Math.min(FEWER_PIXELS, bufferWidth * bufferHeight * Math.max(FEWEST_SHARE, GOOD_FRAME / frame)));
	};

	const plant = ({ plumes, leaves }: Look) => {
		if (planted.plumes === plumes && planted.leaves === leaves) return false;
		Object.assign(planted, { plumes, leaves });
		engine.plant(plumes, leaves);
		return true;
	};
	const lowestSky = () => (CREST_HEIGHT - 0.8 + (clock.shine > 0 || parting.age < LANE_CLOSED ? 0 : 0.85) * view.tall - view.eye) / (CREST * view.lens) + view.horizon - 0.02;

	return {
		gl: engine.gl,
		dispose: engine.dispose,
		state() {
			if (!box || !look) return "starting";
			const state = engine.state(box);
			return state === "ready" && plant(look) ? "starting" : state;
		},
		resize(size: Metrics, copyEnd: number | null) {
			if (load.before > 0 && size.bufferWidth * size.bufferHeight > load.area * MUCH_LARGER) judgeAgain(SECOND_LOOK);
			full = size;
			room = copyEnd;
			setStage();
		},
		show(next: Look) {
			look = next;
			hand.reach = next.partRadius;
			if ((next.still || (next.paused && !clock.age)) && clock.age < MOONRISE) {
				clock.age = MOONRISE;
				geese.pose();
			}
			setStage();
			if (planted.plumes) plant(next);
		},
		draw(dt: number) {
			if (!look || !box) return false;
			const { still } = look;
			moveLane(dt, still);
			moveHand(dt);
			if (!still) {
				easeLoad(dt, box);
				moveTime(dt, look);
				moveCamera(dt);
				geese.step(dt);
			}
			moveStage(look);
			if (wake.step(Math.min(dt, 1 / 20), still)) engine.setWake(wake.cells);
			engine.draw(box, clamp(lowestSky(), -1, 1), look.hasSeeds, look.hasGeese && geese.areAloft() ? geese.spots : null);
			return !still || clock.shine > 0 || parting.age < LANE_CLOSED;
		},
		grab() {
			isHeld = true;
			Object.assign(atPress, camera);
			camera.speed = camera.turnSpeed = camera.liftSpeed = 0;
		},
		turn(right: number, up: number) {
			camera.walk -= right * FOCUS * view.lens;
			camera.turn = clamp(camera.turn - right * 0.16, -TURN_MOST, TURN_MOST);
			camera.lift -= up * FOCUS * view.lens * 0.6;
		},
		release(speed: number) {
			isHeld = false;
			isCoasting = true;
			if (look?.still) camera.turn = camera.lift = 0;
			camera.speed = clamp(-speed * FOCUS * view.lens, -FASTEST, FASTEST);
		},
		undo() {
			isHeld = false;
			isCoasting = true;
			Object.assign(camera, atPress, { speed: 0, turnSpeed: 0, liftSpeed: 0 });
		},
		step(right: number, up: number) {
			isCoasting = true;
			if (look?.still) {
				camera.walk += right * 0.6;
				camera.lift = clamp(camera.lift + up * 0.25, -LIFT_LOW, LIFT_HIGH);
				return;
			}
			camera.speed = clamp(camera.speed + right * 1.5, -FASTEST, FASTEST);
			if (right * camera.turn < turnLimit()) camera.turnSpeed = clamp(camera.turnSpeed + right * 0.14, -0.28, 0.28);
			if (up * camera.lift < (up > 0 ? LIFT_HIGH : LIFT_LOW)) camera.liftSpeed = clamp(camera.liftSpeed + up * 1.4, -2.8, 2.8);
		},
		point(x: number, y: number) {
			if (!look?.partRadius) return;
			aim.x = x * view.aspect;
			aim.y = y;
			aim.strength = 1;
			if (look.still) hand.strength = 1;
			else if (hand.strength > 0.02) return;
			hand.x = aim.x;
			hand.y = aim.y;
		},
		leave() {
			aim.strength = 0;
			if (look?.still) hand.strength = 0;
		},
		ring(x: number, y: number) {
			if (!look?.hasGusts || look.still) return;
			rings.push(findGround(view, x * view.aspect, y));
			if (rings.length > 3) rings.shift();
		},
		peek(isPeeking: boolean) {
			parting.isPeeking = isPeeking;
		},
		part() {
			parting.age = parting.age < LANE_CLOSED ? Math.min(parting.age, 1) : 0;
			if (!look?.still) geese.startle();
			return LANE_TIME - parting.age;
		},
	};
}

export type Scene = NonNullable<ReturnType<typeof createScene>>;
