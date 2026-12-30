export const WIDE = 1000;
export const HIGH = 625;

type Point = [number, number];
type Ink = CanvasRenderingContext2D;

export interface Inks {
	accent: string;
	branch: string;
}

interface Work {
	box: [number, number, number, number];
	dye?: keyof Inks;
	paint: (ctx: Ink, inks: Inks) => Generator<undefined, void>;
}

export interface Mark extends Work {
	reveal: (ctx: Ink, share: number) => void;
}

interface Stroke {
	path: Point[];
	wide: number;
	ink: string;
	seed: number;
	load?: number;
	dry?: number;
	press?: number;
	tail?: number;
}

const SUMI = "#1f2421";
const MOSS = "#39463a";
const SEAL = "#c0392b";

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));
const mix = (a: number, b: number, share: number) => a + (b - a) * share;

const dice = (seed: number) => {
	let a = (seed * 2654435761) >>> 0;
	return () => {
		a = (a + 0x6d2b79f5) >>> 0;
		let t = Math.imul(a ^ (a >>> 15), 1 | a);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
};

const grain = (seed: number) => {
	const roll = dice(seed);
	const values = Array.from({ length: 64 }, roll);
	return (at: number) => {
		const low = Math.floor(at);
		const share = at - low;
		return mix(values[low & 63], values[(low + 1) & 63], share * share * (3 - 2 * share));
	};
};

function spine(path: Point[], count: number) {
	const dense: Point[] = [];
	for (let i = 0; i < path.length - 1; i++) {
		const [a, b, c, d] = [path[Math.max(0, i - 1)], path[i], path[i + 1], path[Math.min(path.length - 1, i + 2)]];
		for (let k = 0; k < 16; k++) {
			const t = k / 16;
			const at = (n: 0 | 1) => 0.5 * (2 * b[n] + (c[n] - a[n]) * t + (2 * a[n] - 5 * b[n] + 4 * c[n] - d[n]) * t * t + (3 * b[n] - a[n] - 3 * c[n] + d[n]) * t * t * t);
			dense.push([at(0), at(1)]);
		}
	}
	dense.push(path[path.length - 1]);
	const far = [0];
	for (let i = 1; i < dense.length; i++) far.push(far[i - 1] + Math.hypot(dense[i][0] - dense[i - 1][0], dense[i][1] - dense[i - 1][1]));
	const long = far[far.length - 1] || 1;
	const spots: { x: number; y: number; nx: number; ny: number }[] = [];
	for (let i = 0, k = 1; i < count; i++) {
		const goal = (i / (count - 1)) * long;
		while (k < dense.length - 1 && far[k] < goal) k++;
		const share = (goal - far[k - 1]) / (far[k] - far[k - 1] || 1);
		const [ax, ay] = dense[k - 1];
		const [bx, by] = dense[k];
		const tilt = Math.hypot(bx - ax, by - ay) || 1;
		spots.push({ x: mix(ax, bx, share), y: mix(ay, by, share), nx: -(by - ay) / tilt, ny: (bx - ax) / tilt });
	}
	return { spots, long };
}

const swell = (t: number, press: number, tail: number) => Math.min(1, (t + 0.02) / press) ** 0.7 * Math.min(1, (1.004 - t) / tail) ** 0.8;

function brush(ctx: Ink, { path, wide, ink, seed, load = 0.8, dry = 0.3, press = 0.12, tail = 0.35 }: Stroke) {
	const { spots, long } = spine(path, clamp(Math.round(wide + 24), 24, 90));
	const roll = dice(seed);
	const wave = grain(seed + 7);
	const last = spots.length - 1;
	const half = spots.map((_, i) => (wide / 2) * swell(i / last, press, tail) * (0.9 + 0.2 * wave((i / last) * 5)));
	ctx.save();
	ctx.lineCap = "round";
	ctx.lineJoin = "round";
	ctx.fillStyle = ctx.strokeStyle = ink;
	const body = (share: number, alpha: number) => {
		ctx.globalAlpha = alpha;
		ctx.beginPath();
		spots.forEach(({ x, y, nx, ny }, i) => ctx.lineTo(x + nx * half[i] * share, y + ny * half[i] * share));
		for (let i = last; i >= 0; i--) ctx.lineTo(spots[i].x - spots[i].nx * half[i] * share, spots[i].y - spots[i].ny * half[i] * share);
		ctx.fill();
	};
	body(1, load * 0.3);
	body(0.8, load * 0.26);
	const count = clamp(Math.round(wide * 1.5), 5, 64);
	for (let b = 0; b < count; b++) {
		const side = ((b + 0.2 + 0.6 * roll()) / count) * 2 - 1;
		const hair = grain(seed * 31 + b);
		const thirst = dry * (0.55 + 0.9 * roll()) * (0.75 + 0.5 * side * side);
		ctx.globalAlpha = load * (0.16 + 0.5 * roll() * roll());
		ctx.lineWidth = Math.max(0.6, ((wide / count) * (0.7 + 1.5 * roll())));
		ctx.beginPath();
		let isDown = false;
		for (let i = 0; i <= last; i++) {
			const t = i / last;
			const isWet = hair(t * (3 + long / 70)) > thirst * (0.25 + 1.5 * t * t);
			const { x, y, nx, ny } = spots[i];
			const off = side * half[i] * 0.97;
			if (isWet && isDown) ctx.lineTo(x + nx * off, y + ny * off);
			else if (isWet) ctx.moveTo(x + nx * off, y + ny * off);
			isDown = isWet;
		}
		ctx.stroke();
	}
	ctx.globalAlpha = load * 0.22;
	ctx.lineWidth = Math.max(0.7, wide * 0.035);
	for (const side of [-1, 1]) {
		ctx.beginPath();
		for (let i = 0; i < last * 0.72; i++) ctx.lineTo(spots[i].x + spots[i].nx * half[i] * side * 0.96, spots[i].y + spots[i].ny * half[i] * side * 0.96);
		ctx.stroke();
	}
	ctx.restore();
}

const TRACK = 26;

function trackOf({ path, wide }: Pick<Stroke, "path" | "wide">) {
	const spots = new Float32Array(TRACK * 4);
	spine(path, TRACK).spots.forEach(({ x, y, nx, ny }, i) => spots.set([x, y, nx, ny], i * 4));
	return { spots, reach: wide * 0.75 + 6 };
}

const sweeping = (strokes: Pick<Stroke, "path" | "wide">[], overlap = 0.35): Mark["reveal"] => {
	let tracks: ReturnType<typeof trackOf>[] | undefined;
	const each = 1 / (1 + (strokes.length - 1) * (1 - overlap));
	return (ctx, share) => {
		tracks ??= strokes.map(trackOf);
		for (let n = 0; n < tracks.length; n++) {
			const until = clamp((share - n * each * (1 - overlap)) / each, 0, 1) * (TRACK - 1);
			if (until === 0) continue;
			const { spots, reach } = tracks[n];
			const last = (Math.ceil(until) - 1) * 4;
			const low = Math.min(TRACK - 2, Math.floor(until));
			const part = until - low;
			const [k, m] = [low * 4, low * 4 + 4];
			const x = mix(spots[k], spots[m], part);
			const y = mix(spots[k + 1], spots[m + 1], part);
			const nx = mix(spots[k + 2], spots[m + 2], part) * reach;
			const ny = mix(spots[k + 3], spots[m + 3], part) * reach;
			ctx.moveTo(spots[0] + (spots[2] - spots[3]) * reach, spots[1] + (spots[3] + spots[2]) * reach);
			for (let i = 0; i <= last; i += 4) ctx.lineTo(spots[i] + spots[i + 2] * reach, spots[i + 1] + spots[i + 3] * reach);
			ctx.lineTo(x + nx, y + ny);
			ctx.quadraticCurveTo(x + ny * 0.9, y - nx * 0.9, x - nx, y - ny);
			for (let i = last; i >= 0; i -= 4) ctx.lineTo(spots[i] - spots[i + 2] * reach, spots[i + 1] - spots[i + 3] * reach);
			ctx.lineTo(spots[0] - (spots[2] + spots[3]) * reach, spots[1] - (spots[3] - spots[2]) * reach);
			ctx.closePath();
		}
	};
};

const RIM = 72;

const blooming = (x: number, y: number, reach: number, seed: number): Mark["reveal"] => {
	let rim: Float32Array | undefined;
	return (ctx, share) => {
		if (!rim) {
			rim = new Float32Array(RIM * 2);
			const roll = dice(seed);
			const [a, b, c] = [roll() * 6, roll() * 6, roll() * 6];
			for (let i = 0; i < RIM; i++) {
				const turn = (i / -RIM) * Math.PI * 2;
				const long = 1 + 0.1 * Math.sin(3 * turn + a) + 0.07 * Math.sin(7 * turn + b) + 0.04 * Math.sin(17 * turn + c);
				rim.set([Math.cos(turn) * long, Math.sin(turn) * long], i * 2);
			}
		}
		const far = reach * share ** 0.8 * 1.3;
		ctx.moveTo(x + rim[0] * far, y + rim[1] * far);
		for (let i = 2; i < rim.length; i += 2) ctx.lineTo(x + rim[i] * far, y + rim[i + 1] * far);
		ctx.closePath();
	};
};

function deform(shape: Point[], roll: () => number, times: number, spread: number): Point[] {
	let now = shape;
	for (let pass = 0; pass < times; pass++) {
		const next: Point[] = [];
		for (let i = 0; i < now.length; i++) {
			const [ax, ay] = now[i];
			const [bx, by] = now[(i + 1) % now.length];
			const push = (roll() + roll() + roll() - 1.5) * spread;
			const slide = 0.5 + (roll() - 0.5) * 0.3;
			next.push([ax, ay], [mix(ax, bx, slide) + (by - ay) * push, mix(ay, by, slide) - (bx - ax) * push]);
		}
		now = next;
	}
	return now;
}

function wash(ctx: Ink, shape: Point[], ink: string, seed: number, { layers = 22, alpha = 0.055, spread = 0.34, rim = 0.16 } = {}) {
	const roll = dice(seed);
	const base = deform(shape, roll, 2, spread * 0.55);
	const lay = (points: Point[]) => {
		ctx.beginPath();
		for (const [x, y] of points) ctx.lineTo(x, y);
		ctx.closePath();
	};
	ctx.save();
	ctx.fillStyle = ctx.strokeStyle = ink;
	ctx.lineJoin = "round";
	ctx.globalAlpha = alpha;
	for (let i = 0; i < layers; i++) {
		lay(deform(base, roll, 3, spread * (0.5 + 0.9 * (i / layers))));
		ctx.fill();
	}
	for (let i = 0; i < 4; i++) {
		lay(deform(base, roll, 3, spread * 0.45));
		ctx.globalAlpha = rim * (0.5 + 0.5 * roll());
		ctx.lineWidth = 0.8 + roll() * 1.3;
		ctx.stroke();
	}
	const [xs, ys] = [base.map(([x]) => x), base.map(([, y]) => y)];
	const [left, top] = [Math.min(...xs), Math.min(...ys)];
	const [across, down] = [Math.max(...xs) - left, Math.max(...ys) - top];
	ctx.globalCompositeOperation = "destination-out";
	for (let i = 0; i < Math.min(9, across / 14); i++) {
		const [x, y, far] = [left + roll() * across, top + roll() * down, (0.12 + 0.2 * roll()) * Math.max(across, down)];
		const pool = ctx.createRadialGradient(x, y, 0, x, y, far);
		pool.addColorStop(0, `rgb(0 0 0 / ${(0.1 + 0.22 * roll()).toFixed(3)})`);
		pool.addColorStop(0.82, "rgb(0 0 0 / 0.04)");
		pool.addColorStop(1, "rgb(0 0 0 / 0)");
		ctx.fillStyle = pool;
		ctx.globalAlpha = 1;
		ctx.fillRect(x - far, y - far, far * 2, far * 2);
	}
	ctx.fillStyle = "#000";
	for (let i = 0; i < Math.min(900, (across * down) / 26); i++) {
		ctx.globalAlpha = 0.05 + 0.16 * roll() * roll();
		const far = 0.5 + 1.5 * roll() * roll();
		ctx.fillRect(left + roll() * across, top + roll() * down, far, far * (0.6 + 0.8 * roll()));
	}
	ctx.restore();
}

function dip(ctx: Ink, box: Mark["box"], ink: CanvasGradient) {
	ctx.globalCompositeOperation = "source-in";
	ctx.fillStyle = ink;
	ctx.fillRect(...box);
}

const tones = new Map<string, string>();

export function tone(color: string, share: number) {
	const key = `${color}|${share}`;
	const known = tones.get(key);
	if (known) return known;
	const made = `color-mix(in oklab, ${color} ${Math.round((1 - Math.abs(share)) * 100)}%, ${share < 0 ? "#120a1c" : "#fff"})`;
	tones.set(key, made);
	return made;
}

const strokes = (list: Stroke[], box: Mark["box"], overlap?: number): Mark => ({
	box,
	*paint(ctx) {
		for (const stroke of list) {
			brush(ctx, stroke);
			yield;
		}
	},
	reveal: sweeping(list, overlap),
});

const CENTER: Point = [528, 208];

const petal = (turn: number, long: number, wide: number): Point[] => {
	const [ca, sa] = [Math.cos(turn), Math.sin(turn)];
	const shape: Point[] = [[0.02, 0.05], [0.24, 0.3], [0.52, 0.5], [0.8, 0.5], [0.98, 0.3], [0.95, 0.12], [1.05, -0.06], [0.96, -0.28], [0.82, -0.48], [0.5, -0.5], [0.22, -0.28], [0.02, -0.05]];
	return shape.map(([u, v]) => [CENTER[0] + ca * u * long - sa * v * wide, CENTER[1] + (sa * u * long + ca * v * wide) * 0.86]);
};

const PETALS: [number, number, number][] = [[-2.45, 150, 178], [-0.62, 154, 184], [-1.52, 146, 170], [2.62, 118, 150], [0.62, 122, 158], [1.62, 92, 150]];

export const stem = strokes([{ path: [[418, 640], [436, 540], [446, 440], [474, 330], [520, 236]], wide: 11, ink: MOSS, seed: 3, load: 0.95, dry: 0.16, press: 0.02, tail: 0.1 }], [380, 210, 190, 410]);

const leaf = (from: Point, to: Point, bow: number, wide: number, seed: number): Stroke[] => {
	const [dx, dy] = [to[0] - from[0], to[1] - from[1]];
	const at = (t: number, off = 0): Point => {
		const lift = Math.sin(Math.PI * t) * bow + off;
		return [from[0] + dx * t - (dy / Math.hypot(dx, dy)) * lift, from[1] + dy * t + (dx / Math.hypot(dx, dy)) * lift];
	};
	const roll = dice(seed);
	const list: Stroke[] = [{ path: [at(0), at(0.3), at(0.6), at(1)], wide: wide * 0.62, ink: MOSS, seed, load: 0.9, dry: 0.34, press: 0.3, tail: 0.6 }];
	for (let i = 0; i < 4; i++) {
		const t = 0.2 + i * 0.17;
		for (const side of [1, -1]) {
			const long = wide * (1.25 - Math.abs(t - 0.4) * 1.2) * (0.85 + 0.3 * roll());
			list.push({ path: [at(t), at(t + 0.09, side * long * 0.4), at(t + 0.2, side * long * 0.82)], wide: wide * (0.42 - i * 0.05), ink: i % 2 ? SUMI : MOSS, seed: seed * 9 + i * 2 + side, load: 0.62 + 0.2 * roll(), dry: 0.42, press: 0.35, tail: 0.6 });
		}
	}
	return list;
};

export const leftLeaf = strokes(leaf([440, 500], [214, 372], -34, 46, 11), [170, 320, 300, 230], 0.55);
export const rightLeaf = strokes(leaf([452, 428], [668, 372], 30, 40, 17), [430, 320, 280, 190], 0.55);

export const petals: Mark = {
	dye: "accent",
	box: [340, 40, 380, 320],
	*paint(ctx, { accent }) {
		for (const [i, [turn, long, wide]] of PETALS.entries()) {
			wash(ctx, petal(turn, long, wide), "#000", 41 + i * 7);
			yield;
		}
		const glow = ctx.createRadialGradient(CENTER[0], CENTER[1], 10, CENTER[0], CENTER[1], 145);
		glow.addColorStop(0, tone(accent, -0.3));
		glow.addColorStop(0.45, accent);
		glow.addColorStop(1, tone(accent, 0.28));
		dip(ctx, petals.box, glow);
	},
	reveal: blooming(CENTER[0], CENTER[1], 190, 5),
};

export const folds: Mark = {
	dye: "accent",
	box: [340, 40, 380, 320],
	*paint(ctx, { accent }) {
		const roll = dice(77);
		for (const [i, [turn, long, wide]] of PETALS.entries()) {
			const at = (u: number, v: number): Point => [CENTER[0] + Math.cos(turn) * u * long - Math.sin(turn) * v * wide, CENTER[1] + (Math.sin(turn) * u * long + Math.cos(turn) * v * wide) * 0.86];
			wash(ctx, [at(0.02, 0.1), at(0.3, 0.2), at(0.5, 0.08), at(0.44, -0.1), at(0.28, -0.2), at(0.02, -0.1)], tone(accent, -0.55), 301 + i, { layers: 12, alpha: 0.05, spread: 0.5, rim: 0.05 });
			yield;
			for (let k = 0; k < 15; k++) {
				const fan = (k / 14 - 0.5) * 0.86;
				const until = 0.62 + 0.3 * roll();
				brush(ctx, { path: [at(0.1, fan * 0.16), at(until * 0.5, fan * 0.62 + (roll() - 0.5) * 0.03), at(until, fan * (1 - 0.12 * roll()))], wide: 1.6 + roll() * 1.8, ink: tone(accent, -0.45), seed: i * 40 + k, load: 0.34 + 0.2 * roll(), dry: 0.3, press: 0.1, tail: 0.8 });
			}
			yield;
		}
	},
	reveal: blooming(CENTER[0], CENTER[1], 190, 9),
};

export const stamens: Mark = {
	box: [440, 130, 180, 160],
	*paint(ctx) {
		const roll = dice(5);
		const [x, y] = CENTER;
		wash(ctx, Array.from({ length: 9 }, (_, i): Point => [x + Math.cos((i / 9) * 6.283) * 21, y + Math.sin((i / 9) * 6.283) * 17]), SUMI, 8, { layers: 16, alpha: 0.09, spread: 0.4, rim: 0.2 });
		for (let i = 0; i < 46; i++) {
			if (i % 12 === 0) yield;
			const turn = (i / 46) * 6.283 + roll() * 0.12;
			const far = 34 + roll() * 26;
			const tip: Point = [x + Math.cos(turn) * far, y + Math.sin(turn) * far * 0.82];
			brush(ctx, { path: [[x + Math.cos(turn) * 15, y + Math.sin(turn) * 12], [x + Math.cos(turn + 0.05) * far * 0.6, y + Math.sin(turn + 0.05) * far * 0.5], tip], wide: 1.5, ink: SUMI, seed: 500 + i, load: 0.8, dry: 0.1, press: 0.1, tail: 0.1 });
			ctx.save();
			ctx.fillStyle = SUMI;
			ctx.globalAlpha = 0.7 + 0.3 * roll();
			ctx.beginPath();
			ctx.ellipse(tip[0], tip[1], 2 + roll() * 1.7, 1.5 + roll() * 1.2, turn, 0, 7);
			ctx.fill();
			ctx.restore();
		}
	},
	reveal: blooming(CENTER[0], CENTER[1], 78, 3),
};

const TWIG: Point[] = [[466, 366], [560, 330], [660, 250], [700, 176], [724, 186]];
const twig = sweeping([{ path: TWIG, wide: 12 }]);
const flower = blooming(724, 186, 86, 4);

export const bud: Mark = {
	dye: "accent",
	box: [440, 130, 330, 300],
	*paint(ctx, { accent }) {
		brush(ctx, { path: TWIG, wide: 6, ink: MOSS, seed: 61, load: 0.9, dry: 0.2, press: 0.05, tail: 0.08 });
		wash(ctx, [[716, 180], [738, 188], [748, 214], [742, 240], [728, 250], [712, 236], [706, 208]], tone(accent, -0.1), 63, { layers: 16, alpha: 0.07, spread: 0.24 });
		yield;
		brush(ctx, { path: [[720, 180], [704, 204], [710, 238]], wide: 13, ink: MOSS, seed: 65, load: 0.85, dry: 0.3, press: 0.3, tail: 0.6 });
		brush(ctx, { path: [[726, 182], [744, 206], [744, 232]], wide: 9, ink: SUMI, seed: 66, load: 0.6, dry: 0.4, press: 0.3, tail: 0.6 });
	},
	reveal: (ctx, share) => {
		twig(ctx, Math.min(1, share / 0.7));
		if (share > 0.65) flower(ctx, (share - 0.65) / 0.35);
	},
};

export const seal: Mark = {
	box: [840, 490, 90, 90],
	*paint(ctx) {
		const roll = dice(12);
		const edge: Point[] = [[856, 506], [884, 504], [912, 507], [914, 534], [912, 562], [884, 564], [857, 562], [855, 534]];
		wash(ctx, edge, SEAL, 14, { layers: 12, alpha: 0.16, spread: 0.07, rim: 0.3 });
		yield;
		ctx.save();
		ctx.globalCompositeOperation = "destination-out";
		ctx.lineCap = "round";
		ctx.lineWidth = 4;
		ctx.beginPath();
		ctx.arc(882, 534, 15, 0.9, 5.4);
		ctx.stroke();
		ctx.beginPath();
		ctx.arc(890, 530, 4.4, 0, 7);
		ctx.fill();
		for (let i = 0; i < 90; i++) {
			ctx.globalAlpha = 0.25 + 0.6 * roll();
			ctx.fillRect(852 + roll() * 64, 502 + roll() * 64, 0.8 + roll() * 1.6, 0.8 + roll() * 1.4);
		}
		ctx.restore();
	},
	reveal: (ctx, share) => ctx.rect(840, 490 + 90 * (1 - Math.min(1, share * 1.4)), 90, 90),
};

const seed = (ctx: Ink, x: number, y: number, lean: number, size: number, at: number) => {
	const roll = dice(at);
	const [ca, sa] = [Math.cos(lean), Math.sin(lean)];
	ctx.save();
	ctx.strokeStyle = ctx.fillStyle = SUMI;
	ctx.lineCap = "round";
	ctx.globalAlpha = 0.5;
	ctx.lineWidth = 1;
	ctx.beginPath();
	ctx.moveTo(x, y);
	ctx.lineTo(x + ca * size, y + sa * size);
	for (let i = 0; i < 11; i++) {
		const turn = lean + (i / 10 - 0.5) * 2.5 + (roll() - 0.5) * 0.1;
		const long = size * (0.52 + 0.14 * roll());
		ctx.moveTo(x + ca * size, y + sa * size);
		ctx.lineTo(x + ca * size + Math.cos(turn) * long, y + sa * size + Math.sin(turn) * long);
	}
	ctx.stroke();
	ctx.globalAlpha = 0.85;
	ctx.beginPath();
	ctx.ellipse(x - ca * 2, y - sa * 2, size * 0.16 + 1, 1.4, lean, 0, 7);
	ctx.fill();
	ctx.restore();
};

export const seedHead: Mark = {
	box: [380, 60, 300, 300],
	*paint(ctx) {
		const roll = dice(21);
		const [x, y] = CENTER;
		wash(ctx, Array.from({ length: 11 }, (_, i): Point => [x + Math.cos((i / 11) * 6.283) * 112, y + Math.sin((i / 11) * 6.283) * 108]), "#7d8a86", 22, { layers: 12, alpha: 0.018, spread: 0.3, rim: 0.03 });
		yield;
		wash(ctx, Array.from({ length: 8 }, (_, i): Point => [x + Math.cos((i / 8) * 6.283) * 13, y + Math.sin((i / 8) * 6.283) * 12]), SUMI, 23, { layers: 14, alpha: 0.08, spread: 0.4, rim: 0.2 });
		for (let ring = 0; ring < 3; ring++) {
			yield;
			const count = [34, 24, 13][ring];
			for (let i = 0; i < count; i++) {
				const turn = (i / count) * 6.283 + roll() * 0.14 + ring;
				const far = [70, 46, 24][ring] + roll() * 8;
				seed(ctx, x + Math.cos(turn) * 13, y + Math.sin(turn) * 12, turn, far, ring * 100 + i);
			}
		}
	},
	reveal: blooming(CENTER[0], CENTER[1], 136, 13),
};

const DRIFT: [number, number, number, number][] = [[668, 176, -0.5, 26], [716, 236, -0.2, 24], [742, 132, -0.62, 25], [798, 196, -0.36, 23], [838, 112, -0.7, 22], [872, 254, -0.12, 22], [910, 160, -0.5, 20], [948, 90, -0.8, 18]];

export const seeds: Mark = {
	box: [640, 40, 350, 250],
	*paint(ctx) {
		for (const [i, [x, y, lean, size]] of DRIFT.entries()) seed(ctx, x, y, lean, size, 700 + i);
		yield;
	},
	reveal: (ctx, share) => ctx.rect(640, 40, 350 * share, 250),
};

export const wind = strokes(
	[
		{ path: [[40, 330], [240, 296], [470, 318], [700, 286], [960, 306]], wide: 44, ink: "#6e7f86", seed: 31, load: 0.2, dry: 0.85, press: 0.2, tail: 0.6 },
		{ path: [[120, 420], [380, 392], [640, 408], [900, 372]], wide: 26, ink: "#6e7f86", seed: 32, load: 0.18, dry: 0.95, press: 0.2, tail: 0.6 },
		{ path: [[300, 92], [520, 70], [760, 84], [980, 52]], wide: 30, ink: "#6e7f86", seed: 33, load: 0.17, dry: 0.9, press: 0.2, tail: 0.6 },
	],
	[20, 30, 980, 430],
	0.5,
);

export const blades = strokes(
	[
		{ path: [[420, 632], [352, 520], [318, 380], [250, 268]], wide: 62, ink: MOSS, seed: 71, load: 0.82, dry: 0.42, press: 0.35, tail: 0.65 },
		{ path: [[430, 634], [520, 560], [590, 450], [690, 372]], wide: 54, ink: MOSS, seed: 72, load: 0.76, dry: 0.46, press: 0.3, tail: 0.65 },
	],
	[210, 230, 520, 400],
	0.4,
);

const CUP: Point[][] = [
	[[520, 250], [468, 226], [446, 164], [462, 92], [492, 124], [516, 176]],
	[[522, 250], [578, 230], [606, 168], [596, 94], [562, 122], [536, 176]],
	[[520, 252], [484, 214], [480, 146], [526, 78], [570, 144], [566, 214]],
];

export const cup: Mark = {
	dye: "branch",
	box: [420, 50, 210, 230],
	*paint(ctx, { branch }) {
		for (const [i, shape] of CUP.entries()) {
			wash(ctx, shape, "#000", 80 + i, { spread: 0.26, alpha: 0.062 });
			yield;
		}
		const glow = ctx.createLinearGradient(0, 80, 0, 255);
		glow.addColorStop(0, tone(branch, 0.12));
		glow.addColorStop(0.6, branch);
		glow.addColorStop(1, tone(branch, -0.3));
		dip(ctx, cup.box, glow);
	},
	reveal: blooming(524, 246, 220, 6),
};

export const shade: Mark = {
	dye: "branch",
	box: [420, 50, 210, 230],
	*paint(ctx, { branch }) {
		const roll = dice(90);
		for (let i = 0; i < 26; i++) {
			if (i % 9 === 8) yield;
			const fan = (i / 25 - 0.5) * 2;
			const top = 112 + fan * fan * 22 + roll() * 26;
			brush(ctx, { path: [[522 + fan * 8, 246], [524 + fan * 48, 196], [525 + fan * 62 * (0.86 + 0.2 * roll()), top]], wide: 2 + roll() * 3.4, ink: tone(branch, -0.42), seed: 900 + i, load: 0.24 + 0.28 * roll(), dry: 0.4, press: 0.1, tail: 0.8 });
		}
	},
	reveal: blooming(524, 246, 220, 7),
};

export const grass = (n: number): Mark => {
	const roll = dice(1000 + n);
	const base = 90 + roll() * 760;
	const list = Array.from({ length: 9 }, (_, i): Stroke => {
		const x = base + (i - 4) * 13 + roll() * 8;
		const lean = (i - 4) * 9 + (roll() - 0.5) * 50;
		const high = 80 + roll() * 90;
		return { path: [[x, 634], [x + lean * 0.25, 620 - high * 0.5], [x + lean, 620 - high]], wide: 5 + roll() * 5, ink: i % 3 ? MOSS : SUMI, seed: 1100 + n * 20 + i, load: 0.75, dry: 0.4, press: 0.1, tail: 0.8 };
	});
	return strokes(list, [clamp(base - 130, 0, 760), 430, 260, 190], 0.6);
};

export const sun = (n: number): Mark => {
	const roll = dice(2000 + n);
	const [x, y, far] = [120 + roll() * 150 + (n % 2) * 560, 110 + roll() * 60, 44 + roll() * 20];
	return {
		dye: "branch",
		box: [x - far * 1.7, y - far * 1.7, far * 3.4, far * 3.4],
		*paint(ctx, { branch }) {
			wash(ctx, Array.from({ length: 12 }, (_, i): Point => [x + Math.cos((i / 12) * 6.283) * far, y + Math.sin((i / 12) * 6.283) * far]), tone(branch, -0.06), 2100 + n, { layers: 18, alpha: 0.05, spread: 0.2, rim: 0.12 });
			yield;
		},
		reveal: blooming(x, y, far * 1.6, 8),
	};
};

export const bee = (n: number): Mark => {
	const roll = dice(3000 + n);
	const [x, y] = [250 + roll() * 500, 70 + roll() * 250];
	const flip = roll() > 0.5 ? 1 : -1;
	const at = (u: number, v: number): Point => [x + u * flip, y + v];
	return {
		box: [x - 60, y - 60, 120, 100],
		*paint(ctx) {
			const wing = "#8b979b";
			wash(ctx, [at(-4, -6), at(-22, -34), at(-6, -44), at(8, -26)], wing, 3100 + n, { layers: 10, alpha: 0.045, spread: 0.2, rim: 0.2 });
			wash(ctx, [at(4, -6), at(8, -38), at(26, -36), at(20, -14)], wing, 3101 + n, { layers: 10, alpha: 0.045, spread: 0.2, rim: 0.2 });
			wash(ctx, [at(-24, 2), at(-12, -8), at(8, -8), at(18, 0), at(6, 9), at(-14, 9)], "#d99a1c", 3102 + n, { layers: 12, alpha: 0.09, spread: 0.18, rim: 0.2 });
			yield;
			for (const u of [-14, -4, 6]) brush(ctx, { path: [at(u, -9), at(u - 2, 0), at(u, 9)], wide: 5, ink: SUMI, seed: 3110 + u, load: 0.95, dry: 0.1, press: 0.2, tail: 0.2 });
			wash(ctx, [at(14, -6), at(24, -4), at(25, 4), at(16, 6)], SUMI, 3120 + n, { layers: 10, alpha: 0.13, spread: 0.2, rim: 0.2 });
			for (const v of [-5, -1]) brush(ctx, { path: [at(23, v), at(32, v - 7), at(36, v - 5)], wide: 1.6, ink: SUMI, seed: 3130 + v, load: 0.8, dry: 0.1, press: 0.1, tail: 0.3 });
		},
		reveal: blooming(x, y - 8, 76, 2),
	};
};

export const drawn = (path: Point[], n: number): Mark => {
	const { long } = spine(path, 2);
	const wide = clamp(22 - long * 0.012, 9, 22);
	const [xs, ys] = [path.map(([x]) => x), path.map(([, y]) => y)];
	const [left, top] = [Math.min(...xs) - wide * 2, Math.min(...ys) - wide * 2];
	return strokes([{ path, wide, ink: SUMI, seed: 4000 + n, load: 0.9, dry: 0.36, press: Math.min(0.3, 14 / (long + 1)), tail: Math.min(0.6, 60 / (long + 1)) }], [left, top, Math.max(...xs) - left + wide * 2, Math.max(...ys) - top + wide * 2]);
};

function makeSheet(wide: number, high: number) {
	const canvas = document.createElement("canvas");
	canvas.width = Math.max(1, Math.ceil(wide));
	canvas.height = Math.max(1, Math.ceil(high));
	return { canvas, ctx: canvas.getContext("2d", { willReadFrequently: true }) };
}

const COARSE = 5;

function makeTint(roll: () => number) {
	const [across, down] = [WIDE / COARSE, HIGH / COARSE];
	const { canvas, ctx } = makeSheet(across, down);
	if (!ctx) return canvas;
	const tones = new Float32Array(across * down * 4);
	for (let i = 0; i < tones.length; i += 4) tones.set([244, 236, 220, 255], i);
	for (let i = 0; i < 46; i++) {
		const [x, y, far] = [roll() * across, roll() * down, (60 + roll() * 200) / COARSE];
		const [red, green, blue] = roll() > 0.5 ? [255, 252, 244] : [196, 170, 128];
		const load = 0.05 + roll() * 0.06;
		for (let row = Math.max(0, Math.floor(y - far)); row < Math.min(down, y + far); row++) {
			for (let col = Math.max(0, Math.floor(x - far)); col < Math.min(across, x + far); col++) {
				const share = load * Math.max(0, 1 - Math.sqrt((col + 0.5 - x) ** 2 + (row + 0.5 - y) ** 2) / far);
				const at = (row * across + col) * 4;
				tones[at] += (red - tones[at]) * share;
				tones[at + 1] += (green - tones[at + 1]) * share;
				tones[at + 2] += (blue - tones[at + 2]) * share;
			}
		}
	}
	const image = ctx.createImageData(across, down);
	image.data.set(tones);
	ctx.putImageData(image, 0, 0);
	return canvas;
}

export const paper: Work = {
	box: [0, 0, WIDE, HIGH],
	*paint(ctx) {
		const roll = dice(99);
		ctx.drawImage(makeTint(roll), 0, 0, WIDE, HIGH);
		ctx.lineCap = "round";
		for (let i = 0; i < 760; i++) {
			if (i % 190 === 0) yield;
			const [x, y, turn, long] = [roll() * WIDE, roll() * HIGH, roll() * 6.283, 6 + roll() * 26];
			ctx.strokeStyle = roll() > 0.45 ? `rgb(255 253 247 / ${(0.2 + roll() * 0.4).toFixed(2)})` : `rgb(150 122 82 / ${(0.05 + roll() * 0.12).toFixed(2)})`;
			ctx.lineWidth = 0.4 + roll() * 0.9;
			ctx.beginPath();
			ctx.moveTo(x, y);
			ctx.quadraticCurveTo(x + Math.cos(turn) * long * 0.5 + (roll() - 0.5) * 9, y + Math.sin(turn) * long * 0.5 + (roll() - 0.5) * 9, x + Math.cos(turn) * long, y + Math.sin(turn) * long);
			ctx.stroke();
		}
	},
};

interface Picture {
	canvas: HTMLCanvasElement;
	scale: number;
	ink: string;
}

const pictures = new WeakMap<Work, Picture>();
const wet = new WeakMap<Work, Generator<undefined, Picture>>();
const inkOf = (mark: Work, inks: Inks) => (mark.dye ? inks[mark.dye] : "");

function* painting(mark: Work, inks: Inks, scale: number): Generator<undefined, Picture> {
	const [x, y, wide, high] = mark.box;
	const { canvas, ctx } = makeSheet(wide * scale, high * scale);
	if (ctx) {
		ctx.setTransform(scale, 0, 0, scale, -x * scale, -y * scale);
		const work = mark.paint(ctx, inks);
		while (!work.next().done) {
			ctx.getImageData(0, 0, 1, 1);
			yield;
		}
	}
	return { canvas, scale, ink: inkOf(mark, inks) };
}

function dab(mark: Work, inks: Inks, scale: number) {
	const work = wet.get(mark) ?? painting(mark, inks, scale);
	wet.set(mark, work);
	const { done, value } = work.next();
	if (!done || !value) return;
	wet.delete(mark);
	pictures.set(mark, value);
}

export const isDry = (mark: Work, inks: Inks, scale: number) => {
	const known = pictures.get(mark);
	return known?.scale === scale && known.ink === inkOf(mark, inks);
};

export function dry(marks: Work[], inks: Inks, scale: number, until: number) {
	for (const mark of marks) {
		while (!isDry(mark, inks, scale)) {
			if (performance.now() > until) return false;
			dab(mark, inks, scale);
		}
	}
	return true;
}

export function lay(ctx: Ink, mark: Work, inks: Inks, scale: number) {
	while (!pictures.has(mark)) dab(mark, inks, scale);
	const known = pictures.get(mark);
	if (!known) return;
	const { canvas } = known;
	const size = scale / known.scale;
	ctx.drawImage(canvas, Math.round(mark.box[0] * scale), Math.round(mark.box[1] * scale), canvas.width * size, canvas.height * size);
}
