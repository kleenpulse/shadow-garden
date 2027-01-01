import { createDigitizer, MARGIN, type Batch, type Digitizer, type Layout, type Letter, type Outline } from "./stitch-digitize";
import { NEEDLE, NODES, type Engine, type Sheet } from "./stitch-engine";
import { norm } from "./stitch-strokes";

export type Settings = { duration: number; lamp: number; drift: number; give: number; loose: boolean; still: boolean; paused: boolean };
export type Events = { thin: (thin: boolean) => void; whole: (whole: boolean, sewn?: boolean) => void; share: (percent: number) => void; tail: (x: number, y: number) => void };
type Phase = "sewing" | "whole" | "pulling" | "falling" | "mending" | "held";
type Plan = { signs: string[]; sheet: Sheet; outline: Outline | null; batches: Batch[] };

const TICKS_A_SECOND = 240;
const MOST_TICKS = 8;
const GRAVITY = 9 / TICKS_A_SECOND ** 2;
const STIFFNESS = 0.12;
const CURL = 0.075;
const PER_LETTER = 0.35;
const FALL = 0.45;
const PICK_UP = 0.35;
const SETTLE = 1;
const ROUNDS = 2;
const LEAD = { x: -0.35, y: -0.55 };
const TAIL = 0.5;
const SLACK = 1.15;
const FIRM_PULL = 0.06;
const WIND = 1.6;
const POPS_A_SECOND = 1400;
const TOLD_EVERY = 0.25;
const CRIMP = { sewing: 0.14, slack: 0.55, tight: 0.12 };
const TILT = -0.62;
const LEAN = { most: 0.22, by: 0.12, after: 0.12 };
const TURN = 2 * Math.PI;
const FRAMES_TO_JUDGE = 50;
const SLOW_FRAME = 0.02;
const GOOD_FRAME = 0.013;
const SLOWEST_FRAME = 0.06;
const FEWEST_PIXELS = 0.45;
const MUCH_LARGER = 1.5;
const QUICK_FRAME = 0.018;
const QUICK_ROUNDS = 4;
const MOST_TRIES = 2;
const UNJUDGED = { frames: 0, time: 0, slow: 0, quick: 0, tries: 0, before: 0, area: Infinity, share: 1, judged: false };
const LAST = (NODES - 1) * 4;
const EYE = LAST - 12;

const smooth = (x: number) => x * x * (3 - 2 * x);
const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value));
const pixelsOf = ({ width, height, ratio }: Sheet) => width * height * ratio * ratio;

function createRope() {
	const points = new Float32Array(NODES * 4);
	const shown = new Float32Array(NODES * 4);
	const held = new Float32Array(2);
	let spare = 0;

	const show = () => {
		shown.set(points);
		for (let i = 4; i <= LAST; i += 4) {
			shown[i] = points[i + 2] + (points[i] - points[i + 2]) * spare;
			shown[i + 1] = points[i + 3] + (points[i + 1] - points[i + 3]) * spare;
		}
	};
	const lead = (to: Float32Array, pin: number, share: number) => {
		points[pin] = held[0] + (to[0] - held[0]) * share;
		points[pin + 1] = held[1] + (to[1] - held[1]) * share;
	};
	const fall = (drop: number) => {
		for (let i = 4; i <= LAST; i += 4) {
			const vx = (points[i] - points[i + 2]) * 0.992;
			const vy = (points[i + 1] - points[i + 3]) * 0.992;
			points[i + 2] = points[i];
			points[i + 3] = points[i + 1];
			points[i] += vx + Math.sin(i * CURL) * drop * 0.4;
			points[i + 1] += vy + drop;
		}
	};
	const tie = (gap: number, pin: number) => {
		for (let i = 0; i < LAST; i += 4) {
			const dx = points[i + 4] - points[i];
			const dy = points[i + 5] - points[i + 1];
			const size = norm(dx, dy);
			if (size <= gap) continue;
			const near = i === 0 || i === pin ? 0 : 1;
			const far = i + 4 === pin ? 0 : 1;
			const push = (size - gap) / size / (near + far);
			points[i] += dx * push * near;
			points[i + 1] += dy * push * near;
			points[i + 4] -= dx * push * far;
			points[i + 5] -= dy * push * far;
		}
	};

	const reel = (list: Float32Array, held: number, step: number, until: number, gap: number) => {
		for (let i = held; i !== until; i += step) {
			const dx = list[i + step] - list[i];
			const dy = list[i + step + 1] - list[i + 1];
			const size = norm(dx, dy);
			if (size <= gap) continue;
			const back = gap / size - 1;
			for (let past = 0; past < 4; past += 2) {
				list[i + step + past] += dx * back;
				list[i + step + 1 + past] += dy * back;
			}
		}
	};
	const keepLength = (list: Float32Array, gap: number, from: Float32Array, pin: number) => {
		const most = Math.max(gap, norm(list[pin] - from[0], list[pin + 1] - from[1]) / (pin / 4));
		reel(list, pin, -4, 0, most);
		list.set(from);
		reel(list, 0, 4, pin - 4, most);
		reel(list, pin, 4, LAST, gap);
	};
	const stiffen = () => {
		for (let i = 4; i < LAST; i += 4) {
			points[i] += (points[i - 4] + points[i + 4] - 2 * points[i]) * STIFFNESS;
			points[i + 1] += (points[i - 3] + points[i + 5] - 2 * points[i + 1]) * STIFFNESS;
		}
	};

	return {
		shown,
		hang(x: number, y: number, length: number) {
			for (let i = 0; i < NODES; i++) {
				points[i * 4] = points[i * 4 + 2] = x;
				points[i * 4 + 1] = points[i * 4 + 3] = y + (length * i) / (NODES - 1);
			}
			show();
		},
		calm() {
			for (let i = 0; i <= LAST; i += 4) {
				points[i + 2] = shown[i] - (points[i] - points[i + 2]) * 0.15;
				points[i + 3] = shown[i + 1] - (points[i + 1] - points[i + 3]) * 0.15;
				points[i] = shown[i];
				points[i + 1] = shown[i + 1];
			}
			spare = 0;
		},
		carry(from: Float32Array, x: number, y: number, scale: number) {
			for (let i = 0; i <= LAST; i += 2) {
				points[i] = x + (points[i] - from[0]) * scale;
				points[i + 1] = y + (points[i + 1] - from[1]) * scale;
			}
			show();
		},
		brush(x: number, y: number, dx: number, dy: number, reach: number) {
			const quiet = clamp(norm(points[LAST] - x, points[LAST + 1] - y) / reach - 0.6, 0, 1) * 0.3;
			for (let i = 4; i <= LAST; i += 4) {
				const near = Math.max(0, 1 - norm(points[i] - x, points[i + 1] - y) / reach) * quiet;
				points[i] += dx * near;
				points[i + 1] += dy * near;
				points[i + 2] += dx * near;
				points[i + 3] += dy * near;
			}
			show();
		},
		swing(dt: number, length: number, em: number, from: Float32Array, to: Float32Array | null, pin: number) {
			if (dt === 0) return;
			const due = Math.min(spare + dt * TICKS_A_SECOND, MOST_TICKS);
			const ticks = Math.floor(due);
			const gap = length / (NODES - 1);
			const drop = em * GRAVITY;
			held[0] = shown[pin];
			held[1] = shown[pin + 1];
			for (let tick = 1; tick <= ticks; tick++) {
				fall(drop);
				stiffen();
				points.set(from);
				if (to) lead(to, pin, (tick - spare) / (due - spare));
				for (let pass = 0; pass < 6; pass++) tie(gap, to ? pin : -1);
			}
			if (to && ticks > 0) keepLength(points, gap, from, pin);
			spare = due - ticks;
			show();
			shown.set(from);
			if (!to) return;
			shown.set(to, pin);
			keepLength(shown, gap, from, pin);
		},
		real() {
			let sum = 0;
			for (let i = 0; i < LAST; i += 4) sum += norm(shown[i + 4] - shown[i], shown[i + 5] - shown[i + 1]);
			return sum;
		},
		widest() {
			let most = 0;
			for (let i = 0; i < LAST; i += 4) most = Math.max(most, norm(points[i + 4] - points[i], points[i + 5] - points[i + 1]));
			return most;
		},
		pace: () => Math.abs(points[LAST] - points[LAST + 2]) + Math.abs(points[LAST + 1] - points[LAST + 3]),
	};
}

export type Scene = ReturnType<typeof createScene>;

export function createScene(engine: Engine, events: Events, sewnBefore: boolean) {
	const digitize = createDigitizer();
	const rope = createRope();
	const lamp = new Float32Array(3);
	const home = new Float32Array(2);
	const walk = new Float32Array(2);
	const swim = new Float32Array(2);
	const needle = new Float32Array(4);
	const aim = new Float32Array([Math.cos(TILT), Math.sin(TILT), 1]);
	const pointer = new Float32Array(2);
	const anchor = new Float32Array(2);
	const hand = new Float32Array(2);
	const freeEnd = new Float32Array(2);
	const tail = new Float32Array(2);
	const undone = new Float32Array(4);

	let job: Digitizer | null = null;
	let next: Plan | null = null;
	let laid = false;
	let signs: string[] = [];
	let sheet: Sheet = { width: 1, height: 1, ratio: 1, em: 100, pitch: 2, weave: 1 };
	let letters: Letter[] = [];
	let marks: number[] = [];
	let ends = new Float32Array(16384);
	let total = 0;

	let settings: Settings = { duration: 0, lamp: 1, drift: 0, give: 1, loose: false, still: true, paused: false };
	let phase: Phase = "whole";
	let over = false;
	const load = { ...UNJUDGED };
	const now = { shown: 0, high: 0, asked: 1, start: 0, clock: 0, span: 0, letter: 0, time: 0, began: 0, roam: 0, calm: 0, length: 0, wound: 0, pulls: false, told: 0, lean: 0, crimp: CRIMP.slack };

	const turn = (to: Phase) => {
		phase = to;
		now.began = now.time;
	};
	const stitching = () => phase === "sewing" || phase === "mending";
	const atOnce = () => settings.still || settings.duration === 0 || (settings.paused && (!laid || phase === "whole")) || (!laid && sewnBefore);
	const since = () => now.time - now.began;

	const moveTo = (place: Float32Array, x: number, y: number) => {
		place[0] = x;
		place[1] = y;
	};
	const tieOn = () => {
		const at = Math.max(0, Math.floor(now.shown) - 1) * 4;
		anchor[0] = ends[at + 2];
		anchor[1] = ends[at + 3];
	};
	const hang = (length: number) => {
		tieOn();
		now.length = length;
		rope.hang(anchor[0], anchor[1], length);
	};
	const pickUp = (to: "sewing" | "mending") => {
		freeEnd[0] = rope.shown[EYE];
		freeEnd[1] = rope.shown[EYE + 1];
		turn(to);
	};
	const letGo = () => {
		rope.calm();
		now.length = Math.max(now.length, rope.widest() * (NODES - 1));
	};
	const finish = () => {
		const sewn = phase === "sewing";
		now.shown = total;
		needle[3] = 0;
		turn("whole");
		hang(sheet.em * TAIL);
		if (total === 0) return events.whole(false);
		events.whole(true, sewn);
		tell();
	};

	const moveTail = (x: number, y: number) => {
		if (Math.abs(x - tail[0]) + Math.abs(y - tail[1]) < 6) return;
		tail[0] = x;
		tail[1] = y;
		events.tail(x, y);
	};
	const tell = () => {
		now.told = now.time;
		events.share(clamp(Math.round((100 * now.shown) / total), 1, 100));
	};
	const restTail = () => {
		if (total > 0) moveTail(ends[total * 4 - 2], ends[total * 4 - 1] + sheet.em * TAIL);
	};

	const add = ({ letter, data }: Batch) => {
		const from = letter.from * 4;
		total = letter.from + letter.count;
		if (total * 4 > ends.length) {
			const larger = new Float32Array(total * 8);
			larger.set(ends);
			ends = larger;
		}
		for (let i = 0; i < letter.count; i++) for (let j = 0; j < 4; j++) ends[from + i * 4 + j] = data[i * 8 + j];
		letters.push(letter);
		engine.add(data);
	};
	const measure = (weights: number[]) => {
		const whole = weights.reduce((sum, weight) => sum + weight, 0);
		marks = [0];
		for (const weight of weights) marks.push(marks[marks.length - 1] + weight / whole);
	};
	const spread = ({ signs: written, sheet: fresh, batches }: Plan, { print, weights }: Outline) => {
		lamp[0] *= fresh.width / sheet.width;
		lamp[1] *= fresh.height / sheet.height;
		signs = written;
		sheet = fresh;
		measure(weights);
		moveTo(home, sheet.width / 2, sheet.height / 2);
		if (print) {
			const wide = print.tile.width / print.scale - 2 * MARGIN * sheet.em;
			moveTo(home, print.left + MARGIN * sheet.em + wide * 0.56, print.top + 0.35 * sheet.em);
			moveTo(walk, wide * 0.44, (print.tile.height / print.scale) * 0.12);
		}
		letters = [];
		total = 0;
		now.letter = 0;
		if (pixelsOf(sheet) > load.area * MUCH_LARGER) Object.assign(load, UNJUDGED);
		engine.lay({ ...sheet, ratio: sheet.ratio * load.share }, print);
		batches.forEach(add);
	};
	const turnOver = (plan: Plan, outline: Outline, done: number) => {
		const first = !laid;
		const jumps = atOnce();
		const count = outline.weights.length;
		const same = laid && outline.kept === count && marks.length === count + 1;
		const scale = plan.sheet.em / sheet.em;
		spread(plan, outline);
		laid = true;
		next = null;

		const at = Math.floor(done);
		const letter = letters[at];
		now.shown = letter ? letter.from + (done - at) * letter.count : total;
		now.high = same && phase !== "sewing" ? Infinity : Math.floor(now.shown);
		if (first) moveTo(lamp, home[0], home[1]);
		if (!same && !(first && sewnBefore)) phase = "sewing";
		if (jumps || done >= count) return finish();

		if (same) {
			const before = anchor.slice();
			if (phase === "sewing") sewOn(0);
			tieOn();
			rope.carry(before, anchor[0], anchor[1], scale);
			now.length *= scale;
			for (let axis = 0; axis < 2; axis++) freeEnd[axis] = anchor[axis] + (freeEnd[axis] - before[axis]) * scale;
			return phase === "pulling" || phase === "falling" ? pickUp("mending") : undefined;
		}
		hang(sheet.em * NEEDLE.size);
		events.whole(false);
		now.start = marks[at] + (done - at) * (marks[at + 1] - marks[at]);
		now.clock = 0;
		now.roam = 0;
		now.span = first ? settings.duration : Math.min(settings.duration, PER_LETTER * (count - done));
		if (first) moveTo(lamp, anchor[0] + LEAD.x * sheet.em, anchor[1] + LEAD.y * sheet.em);
		pickUp("sewing");
	};

	const asked = () => Math.max(1, Math.round(now.asked * total));
	const lettersDone = () => {
		const index = letters.findIndex((letter) => now.shown < letter.from + letter.count);
		return index < 0 ? letters.length : index + (now.shown - letters[index].from) / letters[index].count;
	};
	const work = () => {
		if (!job) return;
		const until = performance.now() + (next ? 10 : 4);
		while (job && performance.now() < until) {
			const { value, done } = job.next();
			if (done) job = null;
			if (value && "letter" in value) {
				if (next) next.batches.push(value);
				else add(value);
			} else if (value && next) {
				next.outline = value;
				if (value.thin) next.signs = [];
				events.thin(value.thin);
			}
			if (!next?.outline) continue;
			const count = next.outline.weights.length;
			const sewn = Math.min(lettersDone(), next.outline.kept);
			const needed = atOnce() ? count : Math.min(count, Math.max(1, Math.ceil(sewn)));
			if (next.batches.length >= needed) turnOver(next, next.outline, sewn);
		}
		if (!job) restTail();
	};

	const sewOn = (dt: number) => {
		const share = Math.min(1, now.clock + dt / now.span);
		const sewn = now.start + (1 - now.start) * smooth(share);
		while (now.letter < letters.length && sewn > marks[now.letter + 1]) now.letter++;
		const letter = letters[now.letter];
		if (!letter && job) return;
		now.clock = share;
		const from = marks[now.letter];
		if (letter) now.shown = letter.from + ((sewn - from) / (marks[now.letter + 1] - from)) * letter.count;
		if (share < 1) return;
		now.shown = total;
		turn("whole");
		letGo();
		events.whole(true, true);
	};
	const pull = (dt: number) => {
		let far = norm(hand[0] - anchor[0], hand[1] - anchor[1]);
		if (!now.pulls) return void (now.length = Math.max(now.length, far));
		now.length = Math.max(far * 0.97, now.length - now.wound * WIND);
		now.wound = 0;
		const most = Math.ceil(dt * POPS_A_SECOND);
		for (let i = 0; i < most && far > now.length && now.shown > 1; i++) {
			now.shown = Math.floor(now.shown) - 1;
			now.length += sheet.pitch * settings.give;
			tieOn();
			far = norm(hand[0] - anchor[0], hand[1] - anchor[1]);
		}
		if (now.time - now.told > TOLD_EVERY) tell();
	};
	const mendOn = (dt: number) => {
		if (since() < PICK_UP) return;
		now.shown = Math.min(total, now.shown + dt * (40 + (total - now.shown) * 2.2));
		if (now.shown < total) return;
		turn("whole");
		letGo();
		tell();
	};
	const follow = (dt: number) => {
		const most = settings.still ? total : total * 0.45 * dt;
		now.shown += clamp(asked() - now.shown, -most, most);
	};
	const carryOn = (dt: number) => {
		const skips = settings.still || (phase === "sewing" && settings.duration === 0);
		if (phase === "pulling") pull(dt);
		else if (phase === "held") follow(dt);
		else if (phase === "whole" || (skips && job)) return;
		else if (skips) finish();
		else if (phase === "sewing") sewOn(dt);
		else if (phase === "mending") mendOn(dt);
		else if (since() > FALL) pickUp("mending");
	};

	const drawShare = (share: number) => {
		load.share = share;
		engine.sharpen(sheet.ratio * share);
	};
	const easeLoad = (dt: number) => {
		if (load.judged || job || now.time < 1) return;
		if (++load.frames > 0) load.time += dt;
		if (load.frames < FRAMES_TO_JUDGE && load.time < 1) return;
		const frame = load.time / load.frames;
		load.frames = load.time = 0;
		if (load.before > 0) {
			const helped = frame <= load.before * 0.9 || frame >= SLOWEST_FRAME;
			load.before = 0;
			load.judged = !helped || load.tries === MOST_TRIES;
			if (!helped) drawShare(1);
			return;
		}
		if (load.share < 1) {
			load.quick = frame < QUICK_FRAME ? load.quick + 1 : 0;
			if (load.quick < QUICK_ROUNDS) return;
			load.quick = 0;
			load.tries++;
			load.frames = -10;
			return drawShare(1);
		}
		load.slow = frame > SLOW_FRAME ? load.slow + 1 : 0;
		if (load.slow < 2) return;
		load.slow = 0;
		load.before = frame;
		load.area = pixelsOf(sheet);
		load.frames = -10;
		drawShare(Math.sqrt(Math.max(FEWEST_PIXELS, GOOD_FRAME / frame)));
	};

	const bake = () => {
		const to = Math.floor(now.shown);
		const from = engine.baked();
		engine.sew(to);
		now.high = Math.max(now.high, to);
		if (to >= from) return;
		undone[0] = undone[1] = 1e9;
		undone[2] = undone[3] = -1e9;
		for (let i = to * 4; i < from * 4; i += 2) {
			undone[0] = Math.min(undone[0], ends[i]);
			undone[1] = Math.min(undone[1], ends[i + 1]);
			undone[2] = Math.max(undone[2], ends[i]);
			undone[3] = Math.max(undone[3], ends[i + 1]);
		}
		const pad = sheet.em * 0.42;
		const touched = letters.find(({ box }) => box[2] > undone[0] - pad && box[0] < undone[2] + pad && box[3] > undone[1] - pad && box[1] < undone[3] + pad);
		engine.unpick(Math.min(touched?.from ?? 0, to), to, undone);
	};

	const moveNeedle = (dt: number) => {
		const at = clamp(Math.floor(now.shown), 0, Math.max(0, total - 1)) * 4;
		const beat = (now.time * 52) % TURN;
		const across = 0.5 + 0.5 * Math.sin(beat);
		const near = smooth(Math.min(1, since() / PICK_UP));
		const before = needle[0];
		const angle = TILT + now.lean;
		aim[0] = Math.cos(angle);
		aim[1] = Math.sin(angle);
		aim[2] = 0.9 + 0.1 * Math.abs(Math.cos(beat));
		for (let axis = 0; axis < 2; axis++) {
			const eye = aim[axis] * aim[2] * NEEDLE.size * NEEDLE.eye * sheet.em;
			const end = ends[at + 2 + axis];
			const place = end + (ends[at + axis] - end) * across + eye;
			hand[axis] = freeEnd[axis] + (place - freeEnd[axis]) * near;
			needle[axis] = hand[axis] - eye;
		}
		needle[2] = beat;
		if (dt === 0) return;
		const speed = needle[3] < 0.5 ? 0 : (needle[0] - before) / (dt * sheet.em);
		now.lean += (clamp(speed * LEAN.by, -LEAN.most, LEAN.most) - now.lean) * (1 - Math.exp(-dt / LEAN.after));
	};
	const moveRope = (dt: number) => {
		const sewing = stitching();
		const to = sewing || phase === "pulling" ? hand : null;
		const taut = phase === "pulling" ? smooth(clamp((norm(hand[0] - anchor[0], hand[1] - anchor[1]) / now.length - 0.7) / 0.3, 0, 1)) : 0;
		const crimp = sewing ? CRIMP.sewing : CRIMP.slack + (CRIMP.tight - CRIMP.slack) * taut;
		now.crimp += (crimp - now.crimp) * (settings.still ? 1 : 1 - Math.exp(-9 * dt));
		if (settings.still && !to) rope.hang(anchor[0], anchor[1], now.length);
		else rope.swing(dt, now.length, sheet.em, anchor, to, sewing ? EYE : LAST);
		if (!Number.isFinite(rope.pace())) rope.hang(anchor[0], anchor[1], now.length);
		if (!sewing && (over || phase === "held" || since() > SETTLE)) moveTail(rope.shown[LAST], rope.shown[LAST + 1]);
	};
	const settle = (dt: number) => {
		const sewing = stitching();
		const ease = settings.still ? 1 : 1 - Math.exp(-7 * dt);
		if (sewing || phase === "whole") now.length += (sheet.em * (sewing ? NEEDLE.size * SLACK : TAIL) - now.length) * ease;
		needle[3] += ((sewing ? 1 : 0) - needle[3]) * ease;
		if (sewing) return;
		needle[0] += sheet.em * dt * 1.1;
		needle[1] -= sheet.em * dt * 1.9;
	};
	const swimTo = (axis: number, goal: number, pull: number, dt: number) => {
		const away = lamp[axis] - goal;
		const push = (swim[axis] + pull * away) * dt;
		const fade = settings.still || !Number.isFinite(away + push) ? 0 : Math.exp(-pull * dt);
		swim[axis] = fade && (swim[axis] - pull * push) * fade;
		lamp[axis] = goal + (fade && (away + push) * fade);
		return Math.abs(lamp[axis] - goal) > 0.2 || Math.abs(swim[axis]) > 0.5;
	};
	const moveLamp = (dt: number) => {
		const works = phase !== "whole";
		const span = settings.drift * ROUNDS;
		if (!works) now.roam = Math.min(now.roam + dt, span);
		const share = span > 0 ? (6.2832 * now.roam) / span : 0;
		const angle = ROUNDS * (share - Math.sin(share));
		const x = works ? anchor[0] + LEAD.x * sheet.em : home[0] + walk[0] * Math.sin(angle);
		const y = works ? anchor[1] + LEAD.y * sheet.em : home[1] + walk[1] * Math.sin(2 * angle);
		const pull = over ? 16 : 3.2;
		const swimsX = swimTo(0, over ? pointer[0] : x, pull, dt);
		const swimsY = swimTo(1, over ? pointer[1] : y, pull, dt);
		const side = Math.min(sheet.width, sheet.height);
		lamp[2] = clamp(sheet.em, side * 0.25, side * 0.34) * settings.lamp;
		return swimsX || swimsY || (!works && now.roam < span);
	};

	return {
		begin(layout: Layout, fresh: Sheet) {
			const written = layout.lines.flatMap((line) => line.glyphs.map((glyph) => glyph.sign));
			const change = written.findIndex((sign, i) => sign !== signs[i]);
			next = { signs: written, sheet: fresh, outline: null, batches: [] };
			job = digitize(layout, fresh.pitch, change < 0 ? written.length : change);
		},
		step(dt: number, wanted: Settings) {
			if (settings.drift !== wanted.drift) now.roam = 0;
			settings = wanted;
			if (!settings.loose && (phase === "held" || phase === "pulling")) pickUp("mending");
			now.time += dt;
			if (dt > 0 && !settings.still) easeLoad(dt);
			work();
			carryOn(dt);
			bake();
			tieOn();

			const settling = since() < SETTLE;
			if (stitching()) moveNeedle(dt);
			if (settling) settle(dt);
			moveRope(dt);
			const lit = moveLamp(dt);
			const rests = !job && (phase === "whole" || (phase === "held" && Math.abs(asked() - now.shown) < 0.5));
			now.calm = rests && rope.pace() < 0.002 ? now.calm + dt : 0;
			return !rests || (!settings.still && (settling || lit || now.calm < 0.3));
		},
		draw() {
			const at = Math.floor(now.shown);
			engine.light(lamp);
			if (at < total || job) engine.chalk(lamp);
			engine.holes(at, Math.min(now.high, total), lamp);
			if (needle[3] > 0.01) engine.needle(needle, aim, lamp);
			if (total > 0 && (settings.loose || phase !== "whole")) engine.cord(rope.shown, rope.real(), now.crimp, lamp);
		},
		point(x: number, y: number) {
			if (over && phase === "whole") {
				const most = sheet.em * 0.12;
				rope.brush(x, y, clamp(x - pointer[0], -most, most), clamp(y - pointer[1], -most, most), sheet.em * 0.16);
			}
			moveTo(pointer, x, y);
			over = true;
			now.calm = 0;
		},
		leave() {
			over = false;
			restTail();
		},
		grab(x: number, y: number) {
			if (phase === "sewing") return;
			if (phase === "pulling") {
				const by = norm(x - hand[0], y - hand[1]);
				if (now.pulls) now.wound += by;
				else now.pulls = norm(x - freeEnd[0], y - freeEnd[1]) > sheet.em * FIRM_PULL;
			} else {
				moveTo(freeEnd, x, y);
				now.wound = 0;
				now.pulls = false;
				turn("pulling");
			}
			moveTo(hand, x, y);
		},
		drop() {
			if (phase !== "pulling") return;
			letGo();
			tell();
			turn("falling");
		},
		hold(share: number) {
			if (phase === "sewing") return;
			now.asked = share;
			turn("held");
		},
		mend() {
			if (phase !== "held") return;
			restTail();
			pickUp("mending");
		},
		busy: () => next !== null,
		laid: () => laid,
	};
}
