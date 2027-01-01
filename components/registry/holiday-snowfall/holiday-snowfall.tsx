"use client";

import {
	useEffect,
	useLayoutEffect,
	useRef,
	useSyncExternalStore,
} from "react";
import { useAnimationLoop, type Metrics } from "@/hooks/use-animation-loop";

export interface HolidaySnowfallProps {
	snow?: number;
	trinkets?: number;
	trinketSize?: number;
	speed?: number;
	wind?: number;
	bounce?: number;
	interactive?: boolean;
	snowColor?: string;
	backgroundColor?: string;
	paused?: boolean;
	reducedMotion?: boolean;
	className?: string;
}

type Kind = "bauble" | "star" | "cane" | "holly";
type RGB = [number, number, number];
type Sprites = Record<Kind, HTMLCanvasElement[]>;

type Flake = {
	x: number;
	y: number;
	depth: number;
	size: number;
	fall: number;
	swayAmp: number;
	swayFreq: number;
	phase: number;
	alpha: number;
};

type Trinket = {
	kind: Kind;
	sprite: HTMLCanvasElement;
	size: number;
	r: number;
	invMass: number;
	invI: number;
	x: number;
	y: number;
	vx: number;
	vy: number;
	angle: number;
	w: number;
	air: number;
	depth: number;
	fall: number;
	swayAmp: number;
	swayFreq: number;
	phase: number;
	spin: number;
	flip: 1 | -1;
};

type Pointer = {
	active: boolean;
	x0: number;
	y0: number;
	x: number;
	y: number;
	vx: number;
	vy: number;
	r: number;
};

type Grab = { body: Trinket; ox: number; oy: number } | null;

const STEPS_PER_SECOND = 120;
const DRAG = 1.4;
const GRAVITY = 800;
const AIR_DECAY = 0.4;
const SPIN_DRAG = 1.1;
const FRICTION = 0.3;
const MAX_SPEED = 3200;
const MAX_SPIN = 30;
const GRAB_FOLLOW = 28;
const HIT_SPEED = 300;
const MOUSE_R = 14;
const TOUCH_R = 22;
const WIND_PX = 40;
const FLAKE_DENSITY = 1 / 11000;
const MIN_FLAKES = 40;
const MAX_FLAKES = 150;
const NEAR = 0.55;
const UNIT = 64;
const RES = 3;
const ATTR = "holidaySnowfall";
const INTERACTIVE =
	"a, button, input, textarea, select, summary, label, [role='button'], [contenteditable]";
const CURSOR_CSS =
	':root[data-holiday-snowfall="grab"] *{cursor:grab!important}' +
	':root[data-holiday-snowfall="grabbing"] *{cursor:grabbing!important;user-select:none}';

const BODY: Record<Kind, number> = {
	bauble: 0.36,
	star: 0.34,
	cane: 0.3,
	holly: 0.36,
};

const SIZE: Record<Kind, [number, number]> = {
	bauble: [36, 48],
	star: [28, 38],
	cane: [42, 54],
	holly: [38, 48],
};

const MIX: [Kind, number][] = [
	["bauble", 0.5],
	["star", 0.16],
	["cane", 0.17],
	["holly", 0.17],
];

const BAUBLES: [string, string, string][] = [
	["#ff7d8d", "#d4142f", "#7a0a1a"],
	["#6fe0a0", "#1f9150", "#0c4425"],
	["#fff0b8", "#e3ad24", "#86600a"],
	["#a0b6ff", "#2f56d6", "#132474"],
	["#ffffff", "#cdd2d9", "#6d737c"],
];

const LEAF = [
	[0, 0],
	[4, -4.5],
	[7.5, -3],
	[11, -7.5],
	[14.5, -4.5],
	[18, -6.5],
	[24, 0],
	[18, 6.5],
	[14.5, 4.5],
	[11, 7.5],
	[7.5, 3],
	[4, 4.5],
];

export default function HolidaySnowfall({
	snow = 1,
	trinkets = 14,
	trinketSize = 1,
	speed = 1,
	wind = 0.3,
	bounce = 0.55,
	interactive = true,
	snowColor = "#ffffff",
	backgroundColor = "#0b1020",
	paused = false,
	reducedMotion = false,
	className = "",
}: HolidaySnowfallProps) {
	const rootRef = useRef<HTMLDivElement>(null);
	const canvasRef = useRef<HTMLCanvasElement>(null);
	const drawRef = useRef<((dt: number) => void) | null>(null);
	const resizeRef = useRef<((m: Metrics) => void) | null>(null);

	const systemStill = useSyncExternalStore(
		subscribeMotion,
		readMotion,
		readMotionOnServer,
	);
	const still = reducedMotion || systemStill;

	const latest = {
		snow,
		trinkets,
		trinketSize,
		speed,
		wind,
		bounce,
		interactive,
		snowColor,
		backgroundColor,
		paused,
		still,
	};
	const live = useRef(latest);
	useLayoutEffect(() => {
		live.current = latest;
	});

	const loop = useAnimationLoop({
		target: rootRef,
		halted: paused || still,
		haltOffscreen: true,
		dpr: "auto",
		onResize: (m) => resizeRef.current?.(m),
		onFrame: ({ dt }) => (drawRef.current ? drawRef.current(dt) : false),
	});

	useEffect(() => {
		const root = rootRef.current;
		const canvas = canvasRef.current;
		const ctx = canvas?.getContext("2d");
		const probe = document.createElement("canvas");
		probe.width = 1;
		probe.height = 1;
		const pctx = probe.getContext("2d", { willReadFrequently: true });
		if (!root || !canvas || !ctx || !pctx) return;

		const html = document.documentElement;
		const style = document.createElement("style");
		style.textContent = CURSOR_CSS;
		document.head.appendChild(style);

		const sprites = makeSprites();
		let flakeSprite = makeFlakeSprite([255, 255, 255]);
		let flakeColor = "";
		let width = 0;
		let height = 0;
		let dpr = 1;
		let scale = Math.max(0.1, live.current.trinketSize);
		let time = 0;
		let grab: Grab = null;
		let cursor = "";
		const flakes: Flake[] = [];
		const bodies: Trinket[] = [];
		const pointer: Pointer = {
			active: false,
			x0: 0,
			y0: 0,
			x: 0,
			y: 0,
			vx: 0,
			vy: 0,
			r: MOUSE_R,
		};

		const sync = (l: typeof live.current) => {
			const base = clamp(width * height * FLAKE_DENSITY, MIN_FLAKES, MAX_FLAKES);
			const flakeCount = Math.round(base * Math.max(0, l.snow));
			if (flakes.length > flakeCount) flakes.length = flakeCount;
			while (flakes.length < flakeCount) flakes.push(makeFlake(width, height));

			const nextScale = Math.max(0.1, l.trinketSize);
			if (nextScale !== scale) {
				for (const b of bodies) rescale(b, nextScale / scale);
				scale = nextScale;
			}
			const count = Math.max(0, Math.round(l.trinkets));
			while (bodies.length > count) {
				const gone = bodies.pop();
				if (gone && gone === grab?.body) grab = null;
			}
			while (bodies.length < count) {
				bodies.push(makeTrinket(sprites, width, height, scale));
			}

			if (l.snowColor !== flakeColor) {
				flakeColor = l.snowColor;
				flakeSprite = makeFlakeSprite(readColor(pctx, l.snowColor, "#ffffff"));
			}
		};

		const drawFlakes = (near: boolean) => {
			for (const f of flakes) {
				if (f.depth >= NEAR !== near) continue;
				const x = f.x + Math.sin(time * f.swayFreq + f.phase) * f.swayAmp;
				ctx.globalAlpha = f.alpha;
				ctx.drawImage(flakeSprite, x - f.size / 2, f.y - f.size / 2, f.size, f.size);
			}
			ctx.globalAlpha = 1;
		};

		const draw = (dtIn: number) => {
			if (!width || !height) return;
			const l = live.current;
			const frozen = l.paused || l.still;
			const dt = frozen ? 0 : dtIn;
			sync(l);

			const pace = Math.max(0, l.speed);
			time += dt * pace;
			const gust = Math.sin(time * 0.07) * 10 + Math.sin(time * 0.023 + 1.3) * 6;
			const breeze = l.wind * WIND_PX + gust;

			for (const f of flakes) {
				f.y += f.fall * pace * dt;
				f.x += breeze * (0.35 + f.depth) * dt;
				const m = f.size;
				if (f.y > height + m) Object.assign(f, makeFlake(width, height, -m));
				if (f.x > width + m) f.x = -m;
				else if (f.x < -m) f.x = width + m;
			}

			const awake = l.interactive && !frozen;
			if (!awake) grab = null;
			if (awake && dt > 0) {
				pointer.vx = (pointer.x - pointer.x0) / dt;
				pointer.vy = (pointer.y - pointer.y0) / dt;
				pointerPass(bodies, pointer, grab, l.bounce);
			}
			pointer.x0 = pointer.x;
			pointer.y0 = pointer.y;

			if (!frozen) {
				const steps = dt > 0 ? Math.max(1, Math.round(dt * STEPS_PER_SECOND)) : 0;
				for (let i = 0; i < steps; i++) step(bodies, time, width, breeze, pace, l.bounce, grab, pointer, dt / steps);
				for (const b of bodies) {
					if (b === grab?.body) continue;
					const m = b.size;
					if (b.y > height + m || b.y < -height * 1.5) {
						Object.assign(b, makeTrinket(sprites, width, height, scale, -m));
					}
				}
			}

			ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
			ctx.clearRect(0, 0, width, height);
			ctx.fillStyle = l.backgroundColor;
			ctx.fillRect(0, 0, width, height);
			drawFlakes(false);
			for (const b of bodies) {
				const rock = b.spin
					? 0
					: Math.sin(time * b.swayFreq + b.phase) * 0.32 * (1 - b.air);
				ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
				ctx.translate(b.x, b.y);
				ctx.rotate(b.angle + rock);
				ctx.scale(b.flip, 1);
				ctx.drawImage(b.sprite, -b.size / 2, -b.size / 2, b.size, b.size);
			}
			ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
			drawFlakes(true);

			const over = grab
				? "grabbing"
				: awake &&
					  pointer.active &&
					  pointer.r === MOUSE_R &&
					  pick(bodies, pointer.x, pointer.y)
					? "grab"
					: "";
			if (over !== cursor) {
				cursor = over;
				if (over) html.dataset[ATTR] = over;
				else delete html.dataset[ATTR];
			}
		};

		const resize = (m: Metrics) => {
			if (width && height) {
				const sx = m.width / width;
				const sy = m.height / height;
				for (const f of flakes) {
					f.x *= sx;
					f.y *= sy;
				}
				for (const b of bodies) {
					b.x *= sx;
					b.y *= sy;
				}
			}
			width = m.width;
			height = m.height;
			dpr = m.dpr;
			canvas.width = m.bufferWidth;
			canvas.height = m.bufferHeight;
		};

		drawRef.current = draw;
		resizeRef.current = resize;

		const local = (cx: number, cy: number) => {
			const rect = root.getBoundingClientRect();
			const x = cx - rect.left;
			const y = cy - rect.top;
			return {
				x,
				y,
				inside: x >= 0 && y >= 0 && x <= rect.width && y <= rect.height,
			};
		};
		const place = (x: number, y: number, r: number) => {
			if (!pointer.active) {
				pointer.x0 = x;
				pointer.y0 = y;
			}
			pointer.x = x;
			pointer.y = y;
			pointer.r = r;
			pointer.active = true;
		};
		const track = (cx: number, cy: number, r: number) => {
			const at = local(cx, cy);
			if (grab || at.inside) place(at.x, at.y, r);
			else pointer.active = false;
		};
		const onPointerMove = (e: PointerEvent) => {
			if (e.pointerType !== "touch") track(e.clientX, e.clientY, MOUSE_R);
		};
		const onPointerDown = (e: PointerEvent) => {
			const l = live.current;
			if (!l.interactive || l.paused || l.still) return;
			if (e.pointerType === "touch" || e.button !== 0) return;
			const target = e.target instanceof Element ? e.target : null;
			if (target?.closest(INTERACTIVE)) return;
			const at = local(e.clientX, e.clientY);
			if (!at.inside) return;
			place(at.x, at.y, MOUSE_R);
			const body = pick(bodies, at.x, at.y);
			if (!body) return;
			e.preventDefault();
			grab = { body, ox: body.x - at.x, oy: body.y - at.y };
		};
		const swallow = (e: MouseEvent) => {
			e.preventDefault();
			e.stopPropagation();
		};
		const onPointerUp = () => {
			if (!grab) return;
			grab = null;
			window.addEventListener("click", swallow, { capture: true, once: true });
			setTimeout(() => window.removeEventListener("click", swallow, true), 0);
		};
		const onTouch = (e: TouchEvent) => {
			const touch = e.touches[0];
			if (touch) track(touch.clientX, touch.clientY, TOUCH_R);
		};
		const onLeave = () => {
			pointer.active = false;
		};
		const onBlur = () => {
			pointer.active = false;
			grab = null;
		};

		window.addEventListener("pointermove", onPointerMove, { passive: true });
		window.addEventListener("pointerdown", onPointerDown, { passive: false });
		window.addEventListener("pointerup", onPointerUp, { passive: true });
		window.addEventListener("pointercancel", onPointerUp, { passive: true });
		window.addEventListener("touchstart", onTouch, { passive: true });
		window.addEventListener("touchmove", onTouch, { passive: true });
		window.addEventListener("touchend", onLeave, { passive: true });
		window.addEventListener("touchcancel", onLeave, { passive: true });
		window.addEventListener("blur", onBlur);
		html.addEventListener("mouseleave", onLeave);

		loop.resize();
		loop.start();

		return () => {
			drawRef.current = null;
			resizeRef.current = null;
			window.removeEventListener("pointermove", onPointerMove);
			window.removeEventListener("pointerdown", onPointerDown);
			window.removeEventListener("pointerup", onPointerUp);
			window.removeEventListener("pointercancel", onPointerUp);
			window.removeEventListener("touchstart", onTouch);
			window.removeEventListener("touchmove", onTouch);
			window.removeEventListener("touchend", onLeave);
			window.removeEventListener("touchcancel", onLeave);
			window.removeEventListener("blur", onBlur);
			window.removeEventListener("click", swallow, true);
			html.removeEventListener("mouseleave", onLeave);
			delete html.dataset[ATTR];
			style.remove();
			for (const c of [probe, flakeSprite, ...Object.values(sprites).flat()]) {
				c.width = 0;
				c.height = 0;
			}
		};
	}, [loop]);

	useEffect(() => {
		loop.paint();
	}, [
		loop,
		snow,
		trinkets,
		trinketSize,
		speed,
		wind,
		bounce,
		interactive,
		snowColor,
		backgroundColor,
		paused,
		still,
	]);

	return (
		<div
			ref={rootRef}
			aria-hidden="true"
			className={`pointer-events-none relative h-full w-full overflow-hidden ${className}`.trim()}
		>
			<canvas ref={canvasRef} className="absolute inset-0 block size-full" />
		</div>
	);
}

function makeFlake(w: number, h: number, y = Math.random() * h): Flake {
	const depth = Math.random() ** 1.6;
	return {
		x: Math.random() * w,
		y,
		depth,
		size: 2.5 + depth * 7,
		fall: 16 + depth * 52,
		swayAmp: 6 + Math.random() * 18,
		swayFreq: 0.3 + Math.random() * 0.6,
		phase: Math.random() * Math.PI * 2,
		alpha: 0.4 + depth * 0.6,
	};
}

function pickKind(): Kind {
	let r = Math.random();
	for (const [kind, weight] of MIX) if ((r -= weight) < 0) return kind;
	return "bauble";
}

function makeTrinket(
	sprites: Sprites,
	w: number,
	h: number,
	scale: number,
	y = Math.random() * h,
): Trinket {
	const kind = pickKind();
	const pool = sprites[kind];
	const [min, max] = SIZE[kind];
	const size = (min + (max - min) * Math.random()) * scale;
	const r = size * BODY[kind];
	const mass = r * r;
	const depth = 0.55 + Math.random() * 0.45;
	const spin = kind === "star" ? (Math.random() < 0.5 ? -1 : 1) * 0.5 : 0;
	return {
		kind,
		sprite: pool[Math.floor(Math.random() * pool.length)],
		size,
		r,
		invMass: 1 / mass,
		invI: 2 / (mass * r * r),
		x: r + Math.random() * Math.max(0, w - 2 * r),
		y,
		vx: 0,
		vy: 20 + depth * 26,
		angle: (Math.random() - 0.5) * 0.6,
		w: spin,
		air: 0,
		depth,
		fall: 20 + depth * 26,
		swayAmp: 10 + Math.random() * 16,
		swayFreq: 0.25 + Math.random() * 0.35,
		phase: Math.random() * Math.PI * 2,
		spin,
		flip: Math.random() < 0.5 ? 1 : -1,
	};
}

function rescale(b: Trinket, k: number) {
	b.size *= k;
	b.r *= k;
	const mass = b.r * b.r;
	b.invMass = 1 / mass;
	b.invI = 2 / (mass * b.r * b.r);
}

function clampMotion(b: Trinket) {
	const s2 = b.vx * b.vx + b.vy * b.vy;
	if (s2 > MAX_SPEED * MAX_SPEED) {
		const k = MAX_SPEED / Math.sqrt(s2);
		b.vx *= k;
		b.vy *= k;
	}
	b.w = clamp(b.w, -MAX_SPIN, MAX_SPIN);
}

function impulse(
	a: Trinket | null,
	b: Trinket,
	nx: number,
	ny: number,
	e: number,
	vax = a ? a.vx : 0,
	vay = a ? a.vy : 0,
): number {
	const imA = a ? a.invMass : 0;
	const iiA = a ? a.invI : 0;
	const rA = a ? a.r : 0;
	const vn = (b.vx - vax) * nx + (b.vy - vay) * ny;
	if (vn >= 0) return 0;
	const jn = (-(1 + e) * vn) / (imA + b.invMass);
	if (a) {
		a.vx -= jn * nx * imA;
		a.vy -= jn * ny * imA;
	}
	b.vx += jn * nx * b.invMass;
	b.vy += jn * ny * b.invMass;

	const tx = -ny;
	const ty = nx;
	const wa = a ? a.w : 0;
	const vt = (b.vx - vax) * tx + (b.vy - vay) * ty - b.w * b.r - wa * rA;
	const k = imA + b.invMass + rA * rA * iiA + b.r * b.r * b.invI;
	const maxJt = FRICTION * jn;
	const jt = clamp(-vt / k, -maxJt, maxJt);
	if (a) {
		a.vx -= jt * tx * imA;
		a.vy -= jt * ty * imA;
		a.w -= jt * rA * iiA;
	}
	b.vx += jt * tx * b.invMass;
	b.vy += jt * ty * b.invMass;
	b.w -= jt * b.r * b.invI;
	return -vn;
}

function hitPointer(p: Pointer, b: Trinket, bounce: number) {
	const sx = p.x - p.x0;
	const sy = p.y - p.y0;
	const len2 = sx * sx + sy * sy;
	const s = len2
		? clamp(((b.x - p.x0) * sx + (b.y - p.y0) * sy) / len2, 0, 1)
		: 0;
	const qx = p.x0 + sx * s;
	const qy = p.y0 + sy * s;
	let dx = b.x - qx;
	let dy = b.y - qy;
	const reach = b.r + p.r;
	const d2 = dx * dx + dy * dy;
	if (d2 >= reach * reach) return;
	const d = Math.sqrt(d2);
	if (d > 0.001) {
		dx /= d;
		dy /= d;
	} else {
		dx = 0;
		dy = -1;
	}
	b.x = qx + dx * reach;
	b.y = qy + dy * reach;
	const hit = impulse(null, b, dx, dy, Math.min(1, bounce + 0.2), p.vx, p.vy);
	if (hit > 0) b.air = Math.min(1, b.air + hit / 600);
}

function pointerPass(bodies: Trinket[], p: Pointer, grab: Grab, bounce: number) {
	if (!p.active || p.vx * p.vx + p.vy * p.vy < HIT_SPEED * HIT_SPEED) return;
	for (const b of bodies) if (b !== grab?.body) hitPointer(p, b, bounce);
}

function step(
	bodies: Trinket[],
	t: number,
	w: number,
	wind: number,
	pace: number,
	bounce: number,
	grab: Grab,
	pointer: Pointer,
	dt: number,
) {
	const relax = 1 - Math.exp(-DRAG * dt);
	const spinRelax = 1 - Math.exp(-SPIN_DRAG * dt);

	for (const b of bodies) {
		if (b === grab?.body) {
			b.vx = (pointer.x + grab.ox - b.x) * GRAB_FOLLOW;
			b.vy = (pointer.y + grab.oy - b.y) * GRAB_FOLLOW;
			b.w *= 1 - spinRelax;
			b.air = 1;
		} else {
			const tx =
				wind * (0.2 + b.depth * 0.5) +
				b.swayAmp * b.swayFreq * pace * Math.cos(t * b.swayFreq + b.phase);
			b.vx += (tx - b.vx) * relax;
			b.vy += (b.fall * pace - b.vy) * relax + GRAVITY * b.air * dt;
			b.w += (b.spin * pace - b.w) * spinRelax;
			b.air = Math.max(0, b.air - AIR_DECAY * dt);
		}
		clampMotion(b);
		b.x += b.vx * dt;
		b.y += b.vy * dt;
		b.angle += b.w * dt;

		if (b.x < b.r) {
			b.x = b.r;
			if (b.vx < 0) b.vx = -b.vx * bounce;
		} else if (b.x > w - b.r) {
			b.x = w - b.r;
			if (b.vx > 0) b.vx = -b.vx * bounce;
		}
	}

	for (let i = 0; i < bodies.length; i++) {
		const a = bodies[i];
		for (let j = i + 1; j < bodies.length; j++) {
			const b = bodies[j];
			let nx = b.x - a.x;
			let ny = b.y - a.y;
			const reach = a.r + b.r;
			const d2 = nx * nx + ny * ny;
			if (d2 >= reach * reach || d2 === 0) continue;
			const d = Math.sqrt(d2);
			nx /= d;
			ny /= d;
			const heldA = a === grab?.body;
			const heldB = b === grab?.body;
			const imA = heldA ? 0 : a.invMass;
			const imB = heldB ? 0 : b.invMass;
			const total = imA + imB;
			if (!total) continue;
			const push = (reach - d) / total;
			a.x -= nx * push * imA;
			a.y -= ny * push * imA;
			b.x += nx * push * imB;
			b.y += ny * push * imB;

			const hit = heldA
				? impulse(null, b, nx, ny, bounce, a.vx, a.vy)
				: heldB
					? impulse(null, a, -nx, -ny, bounce, b.vx, b.vy)
					: impulse(a, b, nx, ny, bounce);
			if (hit > 40) {
				const air = hit / 900;
				if (!heldA) a.air = Math.min(1, a.air + air);
				if (!heldB) b.air = Math.min(1, b.air + air);
			}
		}
	}
}

function pick(bodies: Trinket[], x: number, y: number): Trinket | null {
	let best: Trinket | null = null;
	let bestD = Infinity;
	for (const b of bodies) {
		const d = Math.hypot(b.x - x, b.y - y) - b.r;
		if (d < 6 && d < bestD) {
			best = b;
			bestD = d;
		}
	}
	return best;
}

function makeFlakeSprite([r, g, b]: RGB): HTMLCanvasElement {
	const c = document.createElement("canvas");
	c.width = 32;
	c.height = 32;
	const x = c.getContext("2d");
	if (!x) return c;
	const grad = x.createRadialGradient(16, 16, 0, 16, 16, 16);
	grad.addColorStop(0, `rgba(${r},${g},${b},1)`);
	grad.addColorStop(0.45, `rgba(${r},${g},${b},0.85)`);
	grad.addColorStop(1, `rgba(${r},${g},${b},0)`);
	x.fillStyle = grad;
	x.fillRect(0, 0, 32, 32);
	return c;
}

function sprite(paint: (g: CanvasRenderingContext2D) => void): HTMLCanvasElement {
	const c = document.createElement("canvas");
	c.width = UNIT * RES;
	c.height = UNIT * RES;
	const g = c.getContext("2d");
	if (!g) return c;
	g.scale(RES, RES);
	g.shadowColor = "rgba(0,0,0,0.28)";
	g.shadowBlur = 3 * RES;
	g.shadowOffsetY = 1.5 * RES;
	paint(g);
	return c;
}

function bauble([light, body, edge]: [string, string, string]) {
	return sprite((g) => {
		const sphere = g.createRadialGradient(25, 31, 2, 32, 39, 23);
		sphere.addColorStop(0, light);
		sphere.addColorStop(0.45, body);
		sphere.addColorStop(1, edge);
		g.fillStyle = sphere;
		g.beginPath();
		g.arc(32, 39, 21, 0, Math.PI * 2);
		g.fill();

		g.shadowColor = "transparent";
		const cap = g.createLinearGradient(26, 0, 38, 0);
		cap.addColorStop(0, "#7d5d0d");
		cap.addColorStop(0.5, "#f6d978");
		cap.addColorStop(1, "#7d5d0d");
		g.fillStyle = cap;
		g.fillRect(27, 13, 10, 7);
		g.strokeStyle = "#c9a227";
		g.lineWidth = 1.8;
		g.beginPath();
		g.arc(32, 9.5, 3.4, 0, Math.PI * 2);
		g.stroke();

		const shine = g.createRadialGradient(24, 31, 0, 24, 31, 8);
		shine.addColorStop(0, "rgba(255,255,255,0.95)");
		shine.addColorStop(1, "rgba(255,255,255,0)");
		g.fillStyle = shine;
		g.beginPath();
		g.arc(24, 31, 8, 0, Math.PI * 2);
		g.fill();
	});
}

function star() {
	return sprite((g) => {
		g.beginPath();
		for (let i = 0; i < 10; i++) {
			const r = i % 2 ? 10.5 : 25;
			const a = -Math.PI / 2 + (i * Math.PI) / 5;
			g.lineTo(32 + Math.cos(a) * r, 34 + Math.sin(a) * r);
		}
		g.closePath();
		const fill = g.createLinearGradient(20, 10, 44, 58);
		fill.addColorStop(0, "#fff4b8");
		fill.addColorStop(0.45, "#ffcc33");
		fill.addColorStop(1, "#c98700");
		g.fillStyle = fill;
		g.fill();
		g.shadowColor = "transparent";
		g.lineJoin = "round";
		g.lineWidth = 1.4;
		g.strokeStyle = "#9c6700";
		g.stroke();
	});
}

function cane() {
	return sprite((g) => {
		const path = new Path2D();
		path.moveTo(37, 59);
		path.lineTo(37, 23);
		path.arc(28, 23, 9, 0, Math.PI, true);
		g.lineCap = "round";
		g.lineWidth = 8.5;
		g.strokeStyle = "#f6f3ee";
		g.stroke(path);
		g.shadowColor = "transparent";
		g.setLineDash([5, 5]);
		g.lineCap = "butt";
		g.strokeStyle = "#d42a3c";
		g.stroke(path);
	});
}

function holly() {
	return sprite((g) => {
		for (const angle of [-2.6, -0.55, 1.55]) {
			g.save();
			g.translate(32, 33);
			g.rotate(angle);
			g.translate(3, 0);
			g.beginPath();
			for (const [x, y] of LEAF) g.lineTo(x, y);
			g.closePath();
			const leaf = g.createLinearGradient(0, -7, 0, 7);
			leaf.addColorStop(0, "#3fae66");
			leaf.addColorStop(1, "#0d5128");
			g.fillStyle = leaf;
			g.lineJoin = "miter";
			g.fill();
			g.shadowColor = "transparent";
			g.strokeStyle = "rgba(0,0,0,0.3)";
			g.lineWidth = 0.8;
			g.beginPath();
			g.moveTo(1, 0);
			g.lineTo(21, 0);
			g.stroke();
			g.restore();
		}
		for (const [x, y] of [
			[28.5, 34],
			[35.5, 34],
			[32, 28.5],
		]) {
			const berry = g.createRadialGradient(x - 1.3, y - 1.3, 0, x, y, 4.4);
			berry.addColorStop(0, "#ff8a8a");
			berry.addColorStop(0.5, "#d8162b");
			berry.addColorStop(1, "#6e0611");
			g.fillStyle = berry;
			g.beginPath();
			g.arc(x, y, 4.2, 0, Math.PI * 2);
			g.fill();
		}
	});
}

function makeSprites(): Sprites {
	return {
		bauble: BAUBLES.map(bauble),
		star: [star()],
		cane: [cane()],
		holly: [holly()],
	};
}

function readColor(
	probe: CanvasRenderingContext2D,
	value: string,
	fallback: string,
): RGB {
	probe.fillStyle = fallback;
	probe.fillStyle = value;
	probe.clearRect(0, 0, 1, 1);
	probe.fillRect(0, 0, 1, 1);
	const d = probe.getImageData(0, 0, 1, 1).data;
	return [d[0], d[1], d[2]];
}

function clamp(v: number, lo: number, hi: number): number {
	return v < lo ? lo : v > hi ? hi : v;
}

function subscribeMotion(onChange: () => void): () => void {
	if (typeof window === "undefined" || !window.matchMedia) return () => {};
	const query = window.matchMedia("(prefers-reduced-motion: reduce)");
	query.addEventListener("change", onChange);
	return () => query.removeEventListener("change", onChange);
}

function readMotion(): boolean {
	return (
		typeof window !== "undefined" &&
		!!window.matchMedia &&
		window.matchMedia("(prefers-reduced-motion: reduce)").matches
	);
}

function readMotionOnServer(): boolean {
	return false;
}
