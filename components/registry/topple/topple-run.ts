import {
	aimCamera,
	clamp,
	createRow,
	lookThrough,
	MOST,
	project,
	ray,
	spot,
	THICK,
	unitsPerPixel,
	WIDE,
	type Camera,
	type Row,
} from "./topple-layout";

const STEP = 1 / 960;
const STEPS_PER_ROW = 16;
const ROW_TIME = STEP * STEPS_PER_ROW;
const ROWS = 900;
const FLAT = Math.PI / 2;
const SWING = 1 + THICK * THICK;
const TIP = Math.sqrt((3 * (Math.sqrt(SWING) - 1)) / SWING);
const JUMP = { spreads: 0.16, lasts: 0.26, height: 0.09 };
const NOD = { step: 0.022, speed: 0.82 * TIP };
const PRESS = { lasts: 0.2, speed: 3.5 * TIP };
const LINGER = 0.9;
const RESTS_AFTER = 0.8;

export type Knock = "press" | "sweep" | "none";
type Act = "stand" | "fall" | "lie" | "rise";
type Beat = "rest" | "wait" | "move" | "land";

export interface Run extends Row {
	angle: Float64Array;
	speed: Float64Array;
	inertia: Float64Array;
	lift: Float64Array;
	rests: Uint8Array;
	gravity: number;
	blow: number;
	quiet: number;
	owed: number;
	steps: number;
	tape: Float32Array;
	first: number;
	end: number;
	lastMove: number;
	windFrom: number;
	wound: number;
}

interface Spring {
	at: number;
	speed: number;
	goal: number;
	low: number;
	high: number;
}

interface Hand {
	on: boolean;
	over: boolean;
	idle: number;
	slack: number;
	x: number;
	y: number;
	fromX: number;
	fromY: number;
	speedX: number;
	speedY: number;
}

export interface Stage {
	run: Run;
	act: Act;
	wait: number;
	fuse: number;
	again: boolean;
	fresh: boolean;
	pushed: boolean;
	landed: boolean;
	held: boolean;
	turned: number;
	sweeps: boolean;
	jump: number;
	nod: number;
	linger: number;
	press: { index: number; left: number };
	dip: Spring;
	yaw: Spring;
	tilt: Spring;
	hand: Hand;
}

export const hit = { index: -1, height: 0, stepX: 0, stepY: 0 };

function createRun(count: number): Run {
	const floats = () => new Float64Array(MOST);
	return {
		...createRow(count),
		angle: floats(),
		speed: floats(),
		inertia: floats(),
		lift: floats(),
		rests: new Uint8Array(MOST),
		gravity: 9.81,
		blow: 0,
		quiet: 0,
		owed: 0,
		steps: 0,
		tape: new Float32Array(ROWS * MOST),
		first: 0,
		end: 0,
		lastMove: 0,
		windFrom: 0,
		wound: 0,
	};
}

export function weigh(run: Run, meters: number) {
	run.gravity = (9.81 * run.height[run.count - 1]) / clamp(meters, 0.1, 100);
	for (let i = 0; i < run.count; i++) run.inertia[i] = (run.height[i] ** 5 * SWING) / 3;
}

const pace = (run: Run, i: number) => Math.sqrt(run.gravity / run.height[i]);

function turnBlock(run: Run, i: number) {
	const { angle, speed, height, gravity, count } = run;
	const from = angle[i];
	if (from === 0 && speed[i] === 0) return;
	const forward = from > 0 || (from === 0 && speed[i] > 0);
	const pull = Math.sin(from) - (forward ? THICK : -THICK) * Math.cos(from);
	speed[i] += ((1.5 * gravity) / (height[i] * SWING)) * pull * STEP;
	angle[i] += speed[i] * STEP;
	if (from !== 0 && from > 0 !== angle[i] > 0) {
		speed[i] *= 0.62;
		if (Math.abs(speed[i]) < 0.09 * pace(run, i)) angle[i] = speed[i] = 0;
	}
	if (Math.abs(angle[i]) <= FLAT) return;
	const side = Math.sign(angle[i]);
	const blow = speed[i] * side;
	if (i === count - 1) run.blow = Math.max(run.blow, blow);
	angle[i] = FLAT * side;
	speed[i] = blow > 0.6 ? -speed[i] * 0.16 : 0;
}

const touch = { space: 0, lever: 0, nextLever: 0 };

function measureTouch({ angle, height, gap }: Run, i: number) {
	const next = i + 1;
	const size = height[i];
	const depth = size * THICK;
	const nextDepth = height[next] * THICK;
	const sin = Math.sin(angle[i]);
	const cos = Math.cos(angle[i]);
	const nextSin = Math.sin(angle[next]);
	const nextCos = Math.cos(angle[next]);
	const forward = angle[i] >= 0;
	const nextForward = angle[next] >= 0;
	const heel = forward ? 0 : depth;
	const hinges = gap[i] + ((nextForward ? nextDepth : -nextDepth) - (forward ? depth : -depth)) / 2;
	const cornerX = heel * cos + size * sin - hinges;
	const cornerY = size * cos - heel * sin;
	touch.space = cornerY * nextSin - cornerX * nextCos - (nextForward ? nextDepth : 0);
	touch.lever = -cornerY * nextCos - (size * sin + heel * cos) * nextSin;
	touch.nextLever = cornerX * nextSin + cornerY * nextCos;
	return touch;
}

function keepApart(run: Run, i: number) {
	const { angle, speed, inertia, height, rests } = run;
	const next = i + 1;
	if (angle[i] === 0 && angle[next] === 0) return false;
	const size = height[i];
	const { space, lever, nextLever } = measureTouch(run, i);
	if (space >= 0) return space < 0.004 * size;
	const yields = angle[next] < 0 && rests[i] ? 0 : 1 / inertia[i];
	const nextYields = angle[i] > 0 && rests[next] ? 0 : 1 / inertia[next];
	const give = lever * lever * yields + nextLever * nextLever * nextYields;
	if (give < 1e-12) return true;
	const closing = lever * speed[i] + nextLever * speed[next];
	if (closing < 0 || space < -0.0005 * size) {
		const push = -(Math.min(0, closing) + Math.max(-4.8 * size, space * 30)) / give;
		speed[i] += push * lever * yields;
		speed[next] += push * nextLever * nextYields;
	}
	const shift = (-space * 0.5) / give;
	angle[i] += shift * lever * yields;
	angle[next] += shift * nextLever * nextYields;
	return true;
}

function pileUp(run: Run) {
	const { angle, rests, count } = run;
	let held = false;
	for (let i = 0; i < count; i++) {
		if (angle[i] <= 0) rests[i] = angle[i] <= -FLAT || held ? 1 : 0;
		held = i < count - 1 && keepApart(run, i) && rests[i] === 1;
	}
	held = false;
	for (let i = count - 1; i >= 0; i--) {
		if (angle[i] >= 0) rests[i] = angle[i] >= FLAT || held ? 1 : 0;
		held = i > 0 && keepApart(run, i - 1) && rests[i] === 1;
	}
}

function writeRow(run: Run) {
	const { count, angle, tape } = run;
	const row = (run.end % ROWS) * MOST;
	const before = ((run.end + ROWS - 1) % ROWS) * MOST;
	let most = run.end === run.first ? 1 : 0;
	for (let i = 0; i < count; i++) {
		most = Math.max(most, Math.abs(angle[i] - tape[before + i]));
		tape[row + i] = angle[i];
	}
	run.end++;
	run.first = Math.max(run.first, run.end - ROWS);
	if (most > 0.0012) run.lastMove = run.end;
	run.quiet = most < 2e-4 ? run.quiet + ROW_TIME : 0;
}

function fall(run: Run, dt: number) {
	run.blow = 0;
	for (run.owed += dt; run.owed >= STEP; run.owed -= STEP) {
		for (let i = 0; i < run.count; i++) turnBlock(run, i);
		pileUp(run);
		if (++run.steps % STEPS_PER_ROW === 0) writeRow(run);
	}
	if (run.quiet < 0.3) return true;
	run.speed.fill(0);
	return false;
}

function clearTape(run: Run) {
	run.first = run.end = run.lastMove = 0;
	run.quiet = run.owed = 0;
}

function startWinding(run: Run) {
	run.windFrom = Math.max(run.first, Math.min(run.lastMove, run.end - 1));
	run.wound = 0;
}

const windAt = ({ first, windFrom, wound }: Run) =>
	Math.max(first, windFrom - (windFrom - first) * wound * wound * (3 - 2 * wound));

function fallOnFromTape(run: Run) {
	const { count, speed, tape } = run;
	run.quiet = 0;
	if (run.end - run.first < 2) return;
	const at = windAt(run);
	const row = clamp(Math.floor(at), run.first, run.end - 2);
	const from = (row % ROWS) * MOST;
	const to = ((row + 1) % ROWS) * MOST;
	for (let i = 0; i < count; i++) speed[i] ||= (tape[to + i] - tape[from + i]) / ROW_TIME;
	run.end = Math.max(run.first, Math.ceil(at));
}

const fellForward = ({ tape, windFrom }: Run) => tape[(windFrom % ROWS) * MOST] > 0.5;

function windBack(run: Run, dt: number) {
	const { count, angle, tape } = run;
	run.wound = Math.min(1, run.wound + dt / clamp((run.windFrom - run.first) / 150, 0.7, 2.2));
	const at = windAt(run);
	const low = Math.floor(at);
	const row = (low % ROWS) * MOST;
	const nextRow = (Math.min(low + 1, run.end - 1) % ROWS) * MOST;
	const settle = Math.exp(-dt * 11);
	let standing = true;
	for (let i = 0; i < count; i++) {
		if (run.wound < 1) angle[i] = tape[row + i] + (tape[nextRow + i] - tape[row + i]) * (at - low);
		else angle[i] = Math.abs(angle[i]) > 0.002 ? angle[i] * settle : 0;
		if (angle[i] !== 0) standing = false;
	}
	return !standing || run.wound < 1;
}

function isStanding({ count, angle }: Run) {
	for (let i = 0; i < count; i++) if (angle[i] !== 0) return false;
	return true;
}

function shove(run: Run, i: number, speed: number) {
	if (isDown(run, i)) return false;
	const most = 5 * pace(run, i);
	const wanted = clamp(speed, -most, most);
	if (wanted > 0 ? wanted <= run.speed[i] : wanted >= run.speed[i]) return false;
	run.speed[i] = wanted;
	run.quiet = 0;
	return true;
}

function lieDown(run: Run) {
	const { angle, count } = run;
	angle.fill(0);
	angle[count - 1] = FLAT;
	for (let i = count - 2; i >= 0; i--) {
		let leans = 0;
		for (let more = FLAT / 2; more > 1e-4; more /= 2) {
			angle[i] = leans + more;
			if (measureTouch(run, i).space > 0) leans += more;
		}
		angle[i] = leans;
	}
}

const span = new Float64Array(2);

function crossSlab(from: number, go: number, half: number) {
	const inverse = 1 / (go < 1e-6 && go > -1e-6 ? 1e-6 : go);
	const reach = (inverse < 0 ? -half : half) * inverse;
	span[0] = Math.max(span[0], -from * inverse - reach);
	span[1] = Math.min(span[1], -from * inverse + reach);
}

export function pick(run: Run, camera: Camera, x: number, y: number, slack: number) {
	const { eye } = camera;
	lookThrough(camera, x, y);
	hit.index = -1;
	let nearest = Infinity;
	const rayLength = ray[0] ** 2 + ray[1] ** 2 + ray[2] ** 2;
	for (let i = 0; i < run.count; i++) {
		const size = run.height[i];
		const wayX = run.wayX[i];
		const wayZ = run.wayZ[i];
		const sin = Math.sin(run.angle[i]);
		const cos = Math.cos(run.angle[i]);
		const eyeX = eye[0] - run.x[i];
		const eyeZ = eye[2] - run.z[i];
		const toX = eyeX - (wayX * sin * size) / 2;
		const toY = eye[1] - (cos * size) / 2;
		const toZ = eyeZ - (wayZ * sin * size) / 2;
		const ahead = toX * ray[0] + toY * ray[1] + toZ * ray[2];
		const missed = toX * toX + toY * toY + toZ * toZ - (ahead * ahead) / rayLength;
		if (missed > (0.7 * size + 2 * slack) ** 2) continue;
		const hinge = (run.angle[i] >= 0 ? 0.5 : -0.5) * THICK * size;
		const eyeAlong = eyeX * wayX + eyeZ * wayZ - hinge;
		const rayAlong = ray[0] * wayX + ray[2] * wayZ;
		const pad = Math.max(0, slack - (THICK * size) / 2);
		span[0] = -Infinity;
		span[1] = Infinity;
		crossSlab(eyeX * wayZ - eyeZ * wayX, ray[0] * wayZ - ray[2] * wayX, (WIDE * size) / 2 + pad);
		crossSlab(eyeAlong * sin + eye[1] * cos - size / 2, rayAlong * sin + ray[1] * cos, size / 2 + pad);
		crossSlab(eyeAlong * cos - eye[1] * sin + hinge, rayAlong * cos - ray[1] * sin, (THICK * size) / 2 + pad);
		if (span[0] > span[1] || span[0] >= nearest) continue;
		nearest = span[0];
		hit.index = i;
	}
	const i = hit.index;
	if (i < 0) return false;
	const height = eye[1] + ray[1] * nearest;
	hit.height = Math.max(0.35 * run.height[i], height);
	project(
		camera,
		eye[0] + ray[0] * nearest + run.wayX[i] * 0.01,
		height,
		eye[2] + ray[2] * nearest + run.wayZ[i] * 0.01,
	);
	hit.stepX = (spot[0] - x) * 100;
	hit.stepY = (spot[1] - y) * 100;
	return true;
}

const createSpring = (): Spring => ({ at: 0, speed: 0, goal: 0, low: 0.1, high: 0.1 });

export function createStage(count: number): Stage {
	return {
		run: createRun(count),
		act: "stand",
		wait: 0,
		fuse: 0,
		again: false,
		fresh: false,
		pushed: false,
		landed: false,
		held: false,
		turned: 0,
		sweeps: false,
		jump: Infinity,
		nod: Infinity,
		linger: 0,
		press: { index: 0, left: 0 },
		dip: createSpring(),
		yaw: createSpring(),
		tilt: createSpring(),
		hand: { on: false, over: false, idle: 0, slack: 0, x: 0, y: 0, fromX: 0, fromY: 0, speedX: 0, speedY: 0 },
	};
}

function startFalling(stage: Stage) {
	const { run } = stage;
	if (stage.act === "stand") clearTape(run);
	if (stage.act === "rise") fallOnFromTape(run);
	if (stage.act !== "fall") stage.landed = stage.pushed = stage.fresh = false;
	stage.act = "fall";
}

const isDown = (run: Run, i: number) => Math.abs(run.angle[i]) > 0.5;

function pushFirst(stage: Stage) {
	const { run, act } = stage;
	const justPushed = act === "fall" && stage.pushed && !isDown(run, run.count >> 1);
	stage.nod = Infinity;
	if (justPushed) return;
	const inTheWay = act === "rise" ? !fellForward(run) : isDown(run, 0) || isDown(run, run.count - 1);
	if (inTheWay) {
		stage.again = true;
		return;
	}
	shove(run, 0, 1.2 * pace(run, 0));
	startFalling(stage);
	stage.pushed = true;
}

export function strike(stage: Stage, delay: number) {
	stage.fuse = Math.max(delay, STEP);
}

export function rockFirst(stage: Stage) {
	const { run } = stage;
	if (stage.act === "stand" && shove(run, 0, 0.8 * TIP * pace(run, 0))) startFalling(stage);
}

export function nodAlong(stage: Stage) {
	if (stage.act === "stand" && stage.fuse <= 0) stage.nod = 0;
}

function passNod(stage: Stage, dt: number) {
	const { run } = stage;
	const from = Math.ceil(stage.nod / NOD.step);
	stage.nod += dt;
	for (let i = from; i < run.count && i * NOD.step < stage.nod; i++)
		if (run.angle[i] === 0 && run.speed[i] === 0 && shove(run, i, NOD.speed * pace(run, i))) startFalling(stage);
	if (stage.nod > run.count * NOD.step) stage.nod = Infinity;
}

export function pressAt(stage: Stage, camera: Camera, x: number, y: number) {
	const { run, hand } = stage;
	hand.on = false;
	stage.nod = Infinity;
	if (!pick(run, camera, x, y, hand.slack)) return;
	if (stage.act === "lie") stage.wait = 0;
	else stage.press = { index: hit.index, left: PRESS.lasts };
}

function pushOn(stage: Stage, dt: number) {
	const { run, press } = stage;
	press.left -= dt;
	if (shove(run, press.index, PRESS.speed * pace(run, press.index))) startFalling(stage);
}

export function reachTo({ hand }: Stage, x: number, y: number) {
	if (!hand.on) {
		hand.on = true;
		hand.fromX = x;
		hand.fromY = y;
		hand.speedX = hand.speedY = 0;
	}
	hand.x = x;
	hand.y = y;
	hand.idle = 0;
}

function brush(stage: Stage, camera: Camera, dt: number, topples: boolean) {
	const { hand, run } = stage;
	const dx = hand.x - hand.fromX;
	const dy = hand.y - hand.fromY;
	const keep = Math.exp(-dt * 24);
	hand.speedX = hand.speedX * keep + (dx / dt) * (1 - keep);
	hand.speedY = hand.speedY * keep + (dy / dt) * (1 - keep);
	const stops = clamp(Math.ceil(Math.hypot(dx, dy) / 10), 1, 16);
	const rocks = stage.act === "stand" || stage.act === "fall";
	for (let k = 1; k <= stops; k++) {
		hand.over = pick(run, camera, hand.fromX + (dx * k) / stops, hand.fromY + (dy * k) / stops, hand.slack);
		if (!hand.over || (!topples && !rocks)) continue;
		const { index, height, stepX, stepY } = hit;
		if (!topples && (run.angle[index] !== 0 || run.speed[index] !== 0)) continue;
		const along = hand.speedX * stepX + hand.speedY * stepY;
		const enough = TIP * pace(run, index);
		const most = topples ? Infinity : 0.8 * enough;
		let speed = clamp(along / (stepX * stepX + stepY * stepY + 900) / height, -most, most);
		if (stage.sweeps) {
			const against = along < -0.35 * Math.hypot(hand.speedX, hand.speedY) * Math.hypot(stepX, stepY);
			speed = (against ? -1 : 1) * Math.max(Math.abs(speed), 1.8 * enough);
		}
		if (Math.abs(speed) > 0.25 * enough && shove(run, index, speed)) startFalling(stage);
	}
	hand.fromX = hand.x;
	hand.fromY = hand.y;
}

export const isIdle = ({ act, fuse, again }: Stage) => act !== "fall" && fuse <= 0 && !again;

export const isUnderWay = ({ act, fuse, pushed, landed }: Stage) =>
	act !== "lie" && (fuse > 0 || (act === "fall" && pushed && !landed));

const reachToward = ({ low, high }: Spring, way: number) => (way < 0 ? low : high);

function pull(spring: Spring, by: number, dt: number) {
	const was = spring.at;
	const reach = reachToward(spring, was);
	const pulled = reach * Math.atanh(clamp(was / reach, -0.99, 0.99)) + by;
	const most = reachToward(spring, pulled);
	spring.at = most * Math.tanh(pulled / most);
	const room = 19 * (reachToward(spring, by) - 0.7 * spring.at * Math.sign(by));
	spring.speed = clamp((spring.at - was) / dt, -room, room);
}

export function turnBy(stage: Stage, camera: Camera, dx: number, dy: number, seconds: number) {
	const perPixel = unitsPerPixel(camera) / 3;
	pull(stage.yaw, dx * perPixel, Math.max(seconds, 1 / 240));
	pull(stage.tilt, -dy * perPixel, Math.max(seconds, 1 / 240));
	stage.turned = RESTS_AFTER;
}

export function gaze(stage: Stage, right: number, up: number) {
	const { yaw, tilt } = stage;
	stage.linger = 0;
	if (right) yaw.goal = right * reachToward(yaw, right);
	if (up) tilt.goal = up * reachToward(tilt, up);
}

export function lookHome(stage: Stage, after = LINGER) {
	stage.linger = after || STEP;
}

export function holdStill({ yaw, tilt }: Stage, yawAt = yaw.at) {
	yaw.at = yawAt;
	yaw.speed = tilt.speed = 0;
}

function relax(spring: Spring, stiffness: number, damping: number, dt: number) {
	const steps = Math.ceil(dt * 240);
	for (let k = 0; k < steps; k++) {
		spring.speed += ((stiffness * (spring.goal - spring.at) - damping * spring.speed) * dt) / steps;
		spring.at += (spring.speed * dt) / steps;
	}
	if (Math.abs(spring.at - spring.goal) + Math.abs(spring.speed) * 0.02 > 1e-4) return true;
	spring.at = spring.goal;
	spring.speed = 0;
	return false;
}

function jump(stage: Stage, dt: number) {
	const { x, z, wayX, wayZ, height, lift, count } = stage.run;
	if (stage.jump === Infinity) return false;
	stage.jump += dt;
	const last = count - 1;
	const fromX = x[last] + 0.5 * wayX[last] * height[last];
	const fromZ = z[last] + 0.5 * wayZ[last] * height[last];
	const whole = Math.hypot(x[0] - fromX, z[0] - fromZ);
	let isOver = true;
	for (let i = 0; i < last; i++) {
		const waits = (Math.hypot(x[i] - fromX, z[i] - fromZ) / whole) * JUMP.spreads;
		const part = clamp((stage.jump - waits) / JUMP.lasts, 0, 1);
		lift[i] = 4 * part * (1 - part) * JUMP.height * height[last];
		if (part < 1) isOver = false;
	}
	if (isOver) stage.jump = Infinity;
	return true;
}

function playRun(stage: Stage, dt: number): Beat {
	const { run } = stage;
	if (stage.act === "stand") return stage.fuse > 0 || (stage.hand.on && stage.hand.idle < 0.1) ? "wait" : "rest";
	if (stage.act === "lie") {
		stage.wait -= dt;
		if (stage.wait <= 0 || stage.again) {
			startWinding(run);
			stage.act = "rise";
		}
		return "wait";
	}
	if (stage.act === "rise") {
		if (windBack(run, dt)) return "move";
		clearTape(run);
		stage.act = "stand";
		if (stage.again) pushFirst(stage);
		else if (stage.fresh) rockFirst(stage);
		stage.again = stage.fresh = false;
		return "move";
	}
	if (!fall(run, dt)) {
		const fellShort = stage.pushed && !stage.landed;
		stage.act = isStanding(run) ? "stand" : "lie";
		stage.again ||= fellShort;
		stage.wait = 2.6;
		if (stage.act === "stand" && stage.again) {
			stage.again = false;
			pushFirst(stage);
		}
	}
	if (run.blow < 0.6 || stage.landed) return "move";
	stage.landed = true;
	stage.jump = 0;
	stage.dip.speed += 1.05 * Math.min(1, run.blow / (2 * pace(run, run.count - 1)));
	return "land";
}

export function play(stage: Stage, camera: Camera, dt: number, knock: Knock): Beat {
	const { hand, dip, yaw, tilt } = stage;
	if (dt <= 0) return "wait";
	if (stage.fuse > 0) {
		stage.fuse -= dt;
		if (stage.fuse <= 0) pushFirst(stage);
	}
	if (stage.linger > 0) {
		stage.linger -= dt;
		if (stage.linger <= 0) yaw.goal = tilt.goal = 0;
	}
	if (knock !== "none" && hand.on && !stage.held && hand.idle < 0.1)
		brush(stage, camera, dt, knock === "sweep" || stage.sweeps);
	hand.idle += dt;
	if (stage.nod < Infinity) passNod(stage, dt);
	if (stage.press.left > 0) pushOn(stage, dt);
	const beat = playRun(stage, dt);
	const jumping = jump(stage, dt);
	const dipping = relax(dip, 3200, 22, dt);
	stage.turned -= dt;
	const turning = stage.held ? stage.turned > 0 : relax(yaw, 60, 13, dt);
	const tilting = !stage.held && relax(tilt, 60, 13, dt);
	aimCamera(camera, yaw.at, tilt.at, dip.at);
	if (beat === "land") return beat;
	if (jumping || dipping || turning || tilting) return "move";
	return beat === "rest" && stage.linger > 0 ? "wait" : beat;
}

export function standUp(stage: Stage) {
	stage.run.angle.fill(0);
	stage.run.speed.fill(0);
	stage.run.lift.fill(0);
	clearTape(stage.run);
	stage.act = "stand";
	stage.fuse = stage.press.left = 0;
	stage.jump = stage.nod = Infinity;
	stage.again = stage.fresh = stage.pushed = stage.sweeps = false;
}

export function endAtOnce(stage: Stage, camera: Camera) {
	standUp(stage);
	stage.linger = 0;
	for (const spring of [stage.dip, stage.yaw, stage.tilt]) spring.at = spring.speed = spring.goal = 0;
	aimCamera(camera, 0, 0, 0);
}

export function showDown(stage: Stage) {
	standUp(stage);
	lieDown(stage.run);
}

export function rehearse(stage: Stage, frames: number) {
	if (stage.act === "stand") pushFirst(stage);
	for (let k = 0; k < frames; k++) {
		if (fall(stage.run, 1 / 60)) continue;
		stage.act = "lie";
		stage.wait = 0.35;
		stage.landed = stage.fresh = true;
		return true;
	}
	return false;
}
