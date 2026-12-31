"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent, type PointerEvent } from "react";
import { useAnimationLoop } from "@/hooks/use-animation-loop";
import { layFloor } from "./ripple-floor";
import { MOST_PUSHES, openPool, TICK, unitFor, type Look, type Pool, type Rgb, type Ring, type RippleQuality } from "./ripple-water";

export type { RippleQuality };

export interface RippleFieldProps {
	waterColor?: string;
	deepColor?: string;
	quality?: RippleQuality;
	tension?: number;
	damping?: number;
	splatForce?: number;
	splatRadius?: number;
	refraction?: number;
	specular?: number;
	glossiness?: number;
	caustics?: number;
	autoRipple?: boolean;
	swell?: number;
	ring?: boolean;
	ringColor?: string;
	grain?: number;
	text?: string;
	label?: string;
	paused?: boolean;
	reducedMotion?: boolean;
	fallbackSrc?: string;
	className?: string;
}

interface Drop {
	x: number;
	y: number;
	radius: number;
	force: number;
	age: number;
	arrives: number;
	push: number;
}

const HEX = /^#?([\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/i;
const WATER = "#F7FAFF";
const DEEP = "#0a88d8";
const CORAL = "#ff5b3d";
const WARM_UP = 78;
const SLACK = 9;
const USUAL = 0.036;

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));
const flatten = (radius: number, usual: number) => Math.min(1, usual / radius) ** 0.6;
const limit = (value: number, low: number, high: number, usual: number) => clamp(Number.isFinite(value) ? value : usual, low, high);

const toRgb = (color: string, usual: string): Rgb => {
	const digits = HEX.exec(String(color).trim())?.[1] ?? usual.slice(1);
	const long = digits.length < 5 ? digits.replace(/./g, "$&$&") : digits;
	return [0, 2, 4].map((at) => {
		const value = Number.parseInt(long.slice(at, at + 2), 16) / 255;
		return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
	}) as Rgb;
};

const ignoreLongPress = (event: MouseEvent) => {
	if ((event.nativeEvent as globalThis.PointerEvent).pointerType === "touch") event.preventDefault();
};

export default function RippleField({
	waterColor = WATER,
	deepColor = DEEP,
	quality = "medium",
	tension = 0.35,
	damping = 0.99,
	splatForce = 1,
	splatRadius = 0.03,
	refraction = 1,
	specular = 0.4,
	glossiness = 96,
	caustics = 1.5,
	autoRipple = true,
	swell = 1,
	ring = true,
	ringColor = CORAL,
	grain = 0,
	text = "",
	label,
	paused = false,
	reducedMotion = false,
	fallbackSrc,
	className,
}: RippleFieldProps) {
	const root = useRef<HTMLDivElement>(null);
	const pool = useRef<Pool | null>(null);
	const [isLit, setIsLit] = useState(false);
	const [hasFailed, setHasFailed] = useState(false);
	const [isNear, setIsNear] = useState(false);

	const look = useMemo(
		(): Look => ({
			water: toRgb(waterColor, WATER),
			deep: toRgb(deepColor, DEEP),
			ring: toRgb(ringColor, CORAL),
			refraction: limit(refraction, 0, 4, 1),
			specular: limit(specular, 0, 4, 0.4),
			gloss: limit(glossiness, 4, 400, 96),
			caustics: limit(caustics, 0, 4, 1.5),
			grain: limit(grain, 0, 0.5, 0),
		}),
		[waterColor, deepColor, ringColor, refraction, specular, glossiness, caustics, grain],
	);
	const feel = {
		look,
		quality,
		speed: Math.sqrt(limit(tension, 0.01, 0.6, 0.35) / 0.35) * 122,
		keep: limit(damping, 0.8, 0.9995, 0.99),
		force: limit(splatForce, 0, 5, 1),
		radius: limit(splatRadius, 0.004, 0.2, 0.03),
		swell: limit(swell, 0, 3, 1),
		text: text.trim(),
		autoRipple,
		hasRing: ring,
		paused,
		reducedMotion,
	};
	const tuned = useRef(feel);
	useLayoutEffect(() => {
		tuned.current = feel;
	});

	const stage = useRef({
		width: 0,
		height: 0,
		unit: 1,
		time: 20,
		owed: 0,
		idle: 0,
		nextDrop: 0.9,
		seed: 7,
		isWarm: false,
		isKnown: false,
		isAdrift: false,
		isBare: true,
		floor: "",
		pushes: 0,
		drops: [] as Drop[],
		float: { x: 0, y: 0, dx: 0, dy: 0, spin: 0.05, turn: 0.3, size: 0, tube: 0 },
		before: { x: 0, y: 0, turn: 0.3 },
		shown: { x: 0, y: 0, turn: 0, size: 0, tube: 0 } as Ring,
		hand: { x: 0, y: 0, atX: 0, atY: 0, downX: 0, downY: 0, isOver: false, isHolding: false, isWaiting: false, gripX: 0, gripY: 0, pointer: -1 },
	});

	const chance = () => {
		const now = stage.current;
		now.seed = (Math.imul(now.seed, 1664525) + 1013904223) >>> 0;
		return now.seed / 4294967296;
	};

	const drop = (x: number, y: number, force: number, radius: number) => {
		const now = stage.current;
		const { float } = now;
		const far = Math.hypot(float.x - x, float.y - y);
		if (now.drops.length > 15) now.drops.shift();
		now.drops.push({ x, y, force: force * tuned.current.force, radius, age: 0, arrives: Math.max(0, far - float.size) / (tuned.current.speed * now.unit), push: (force * tuned.current.force * 900 * now.unit) / (60 + far) });
		now.idle = 0;
	};

	const sizeOf = (share = 1) => Math.max(5, Math.min(stage.current.width, stage.current.height) * tuned.current.radius * share);

	const push = (pen: Pool, x: number, y: number, radius: number, amount: number) => {
		const now = stage.current;
		if (now.pushes >= MOST_PUSHES) return;
		const at = now.pushes * 4;
		pen.pushes[at] = x;
		pen.pushes[at + 1] = y;
		pen.pushes[at + 2] = radius;
		pen.pushes[at + 3] = amount;
		now.pushes++;
	};

	const tick = (pen: Pool) => {
		const now = stage.current;
		const { drops, float, before, hand, unit } = now;
		const { speed, keep, force, swell: tide, hasRing, autoRipple: isRaining } = tuned.current;
		const run = speed * unit;
		const usual = Math.min(now.width, now.height) * USUAL;
		now.pushes = 0;
		now.time += TICK;
		now.idle += TICK;

		if (isRaining) {
			now.nextDrop -= TICK;
			if (now.nextDrop <= 0) {
				now.nextDrop = 0.9 + chance() * 1.7;
				drop((chance() - 0.5) * now.width * 0.86, (chance() - 0.5) * now.height * 0.86, 0.3 + chance() * 0.26, sizeOf(0.9));
			}
		}

		for (let i = drops.length - 1; i >= 0; i--) {
			const fall = drops[i];
			const period = (3.4 * fall.radius) / run;
			if (fall.age < period * 3.4) push(pen, fall.x, fall.y, fall.radius, -0.008 * fall.force * usual * flatten(fall.radius, usual) * Math.cos((fall.age / period) * 2 * Math.PI) * Math.exp(-fall.age / (period * 0.9)));
			const age = fall.age;
			fall.age += TICK;
			if (hasRing && !hand.isHolding && age <= fall.arrives && fall.age > fall.arrives) {
				const x = float.x - fall.x;
				const y = float.y - fall.y;
				const far = Math.hypot(x, y) || 1;
				float.dx += (x / far) * fall.push;
				float.dy += (y / far) * fall.push;
				float.spin += (chance() - 0.5) * fall.push * 0.012;
			}
			if (fall.age > period * 3.4 && fall.age > fall.arrives) drops.splice(i, 1);
		}

		const stepX = (hand.x - hand.atX) * 0.42;
		const stepY = (hand.y - hand.atY) * 0.42;
		const moved = Math.hypot(stepX, stepY);
		if (hand.isOver && moved > 0.15) {
			now.idle = 0;
			const radius = sizeOf();
			const parts = Math.min(8, Math.ceil(moved / (radius * 0.4)));
			for (let i = 1; i <= parts && !hand.isHolding; i++) {
				const share = i / parts;
				push(pen, hand.atX + stepX * share, hand.atY + stepY * share, radius, -0.14 * force * Math.min(1, moved / parts / (radius * 0.7)) * flatten(radius, usual) * (radius / 14));
			}
			hand.atX += stepX;
			hand.atY += stepY;
		}

		if (hasRing) {
			const outer = float.size + float.tube;
			before.x = float.x;
			before.y = float.y;
			before.turn = float.turn;
			if (hand.isHolding) {
				float.dx += ((hand.x - hand.gripX - float.x) * 130 - float.dx * 17) * TICK;
				float.dy += ((hand.y - hand.gripY - float.y) * 130 - float.dy * 17) * TICK;
				now.idle = 0;
			} else {
				if (hand.isOver && moved > 0.15) {
					const near = Math.exp(-(((hand.atX - float.x) ** 2 + (hand.atY - float.y) ** 2) / (outer * outer * 1.3)));
					float.dx += stepX * near * 1.5;
					float.dy += stepY * near * 1.5;
					float.spin += (((hand.atX - float.x) * stepY - (hand.atY - float.y) * stepX) / (outer * outer)) * near * 0.12;
				}
				const drag = 1 - Math.exp(-0.62 * TICK);
				const flow = Math.min(1, tide) * 7 * unit;
				float.dx += (Math.cos(now.time * 0.11 + 1) * flow - float.dx) * drag;
				float.dy += (Math.sin(now.time * 0.083) * flow - float.dy) * drag;
			}
			const wallX = Math.max(0, now.width / 2 - outer * 0.9);
			const wallY = Math.max(0, now.height / 2 - outer * 0.9);
			const overX = float.x - clamp(float.x, -wallX, wallX);
			const overY = float.y - clamp(float.y, -wallY, wallY);
			float.dx -= overX * 46 * TICK;
			float.dy -= overY * 46 * TICK;
			float.x += float.dx * TICK;
			float.y += float.dy * TICK;
			float.spin += (0.03 * Math.min(1, tide) - float.spin) * 0.008;
			float.turn += float.spin * TICK;
			const fast = Math.hypot(float.dx, float.dy);
			now.isAdrift = fast + Math.abs(float.spin) * outer + Math.abs(overX) + Math.abs(overY) > 1;
			if (fast > 20) now.idle = 0;
			if (fast > 2) {
				const x = float.dx / fast;
				const y = float.dy / fast;
				const bow = (0.0016 * unit * fast) / (1 + fast / 150);
				push(pen, float.x + x * outer * 0.9, float.y + y * outer * 0.9, float.tube * 1.1, bow);
				push(pen, float.x - x * outer * 0.9, float.y - y * outer * 0.9, float.tube * 1.1, -bow);
			}
		}
		pen.step(now.pushes, run, keep);
	};

	const measure = (dpr: number) => {
		const now = stage.current;
		const pen = pool.current;
		const { offsetWidth: width = 0, offsetHeight: height = 0 } = root.current ?? {};
		if (!pen || width < 2 || height < 2) return;
		const { float, hand } = now;
		const unit = unitFor(width, height);
		const body = unit * Math.max(0.62, Math.min(1, Math.min(width, height) / 640));
		const outer = 86 * body;
		if (now.width === 0) Object.assign(float, { x: Math.min(width * 0.36, width / 2 - outer), y: Math.min(height * 0.34, height / 2 - outer * 1.1) });
		else {
			for (const spot of [float, now.before]) Object.assign(spot, { x: (spot.x * width) / now.width, y: (spot.y * height) / now.height });
		}
		Object.assign(float, { size: 62 * body, tube: 24 * body });
		Object.assign(now, { width, height, unit, isBare: true });
		hand.isOver = hand.isHolding = false;
		pen.resize(width, height, dpr, tuned.current.quality);
	};

	const warmUp = (pen: Pool) => {
		const now = stage.current;
		const { width, height, time, isKnown } = now;
		const float = { ...now.float };
		now.isWarm = now.isKnown = true;
		now.drops.length = 0;
		drop(width * -0.2, height * 0.08, 1.1, sizeOf());
		for (let i = 0; i < WARM_UP; i++) {
			if (i === 30) drop(width * 0.05, height * -0.22, 0.8, sizeOf(0.8));
			tick(pen);
		}
		if (!isKnown) return;
		now.time = time;
		Object.assign(now.float, float);
		Object.assign(now.before, { x: float.x, y: float.y, turn: float.turn });
	};

	const lay = (pen: Pool) => {
		const now = stage.current;
		if (!now.isBare || !root.current) return;
		now.isBare = false;
		const face = getComputedStyle(root.current);
		const key = `${tuned.current.text} ${face.fontFamily} ${face.fontWeight} ${face.letterSpacing} ${now.width} ${now.height}`;
		if (now.floor === key) return;
		now.floor = key;
		pen.lay(layFloor(tuned.current.text, now.width, now.height, face));
	};

	const loop = useAnimationLoop({
		target: root,
		halted: paused && isLit,
		haltOffscreen: true,
		onResize: ({ dpr }) => measure(dpr),
		onFrame: ({ dt }) => {
			const now = stage.current;
			const pen = pool.current;
			if (!pen || now.width < 2) return false;
			const phase = pen.state();
			if (phase === "failed") {
				setHasFailed(true);
				return false;
			}
			if (phase === "waiting") return;
			const { paused: isPaused, reducedMotion: isCalm, swell: tide, hasRing, autoRipple: isRaining, keep } = tuned.current;
			if (!now.isWarm) warmUp(pen);
			lay(pen);
			const isStill = isPaused || isCalm;
			const { float, before, shown } = now;
			if (!isStill) {
				now.owed = Math.min(now.owed + dt, TICK * 4);
				while (now.owed >= TICK) {
					now.owed -= TICK;
					tick(pen);
				}
			}
			const share = now.owed / TICK;
			const time = now.time - TICK + now.owed;
			shown.x = before.x + (float.x - before.x) * share;
			shown.y = before.y + (float.y - before.y) * share;
			shown.turn = before.turn + (float.turn - before.turn) * share;
			shown.size = float.size;
			shown.tube = float.tube;
			pen.paint(time, share, tide, hasRing ? shown : null, tuned.current.look, isStill || !tuned.current.look.grain ? 0 : Math.floor(time * 24) % 512);
			if (!isLit) {
				pen.canvas.style.opacity = "1";
				setIsLit(true);
			}
			if (isStill) return false;
			const isMoving = tide > 0 || isRaining || now.drops.length > 0 || now.hand.isHolding || (hasRing && now.isAdrift) || now.idle < Math.min(60, -5 / (30 * Math.log(keep)));
			return isMoving ? undefined : false;
		},
	});

	const place = (event: { clientX: number; clientY: number }) => {
		const { width, height } = stage.current;
		const rect = root.current?.getBoundingClientRect() ?? { left: 0, top: 0, width, height };
		return { x: ((event.clientX - rect.left) / (rect.width || 1) - 0.5) * width, y: (0.5 - (event.clientY - rect.top) / (rect.height || 1)) * height };
	};
	const isOnRing = ({ x, y }: { x: number; y: number }) => {
		const { float } = stage.current;
		return ring && Math.hypot(x - float.x, y - float.y) < float.size + float.tube;
	};
	const isDeaf = paused || reducedMotion;

	const onPointerDown = (event: PointerEvent) => {
		if (isDeaf || !event.isPrimary || event.button !== 0) return;
		const { hand, float } = stage.current;
		const spot = place(event);
		Object.assign(hand, spot, { atX: spot.x, atY: spot.y, pointer: event.pointerId });
		if (isOnRing(spot)) {
			if (event.isTrusted) event.currentTarget.setPointerCapture(event.pointerId);
			Object.assign(hand, { isOver: true, isHolding: true, isWaiting: false, gripX: spot.x - float.x, gripY: spot.y - float.y });
		} else {
			const isMouse = event.pointerType === "mouse";
			Object.assign(hand, { downX: spot.x, downY: spot.y, isOver: isMouse, isWaiting: !isMouse });
			if (!isMouse) return;
			drop(spot.x, spot.y, 0.85, sizeOf(1.2));
		}
		loop.paint();
	};
	const follow = (event: globalThis.PointerEvent) => {
		const { hand, width, height } = stage.current;
		const isFromOutside = event.pointerType !== "mouse" && event.buttons > 0 && event.pointerId !== hand.pointer;
		if (isDeaf || !event.isPrimary || isFromOutside) return;
		const spot = place(event);
		if (!hand.isHolding && (Math.abs(spot.x) > width / 2 || Math.abs(spot.y) > height / 2)) {
			hand.isOver = false;
			return;
		}
		if (hand.isWaiting) {
			const across = Math.abs(spot.x - hand.downX);
			if (across < SLACK || across < Math.abs(spot.y - hand.downY)) return;
			hand.isWaiting = false;
		}
		if (!hand.isOver) Object.assign(hand, { atX: spot.x, atY: spot.y, isOver: true });
		Object.assign(hand, spot);
		const isClose = isOnRing(spot);
		if (isClose !== isNear) setIsNear(isClose);
		loop.paint();
	};
	const onPointerEnd = (event: PointerEvent) => {
		const { hand, float } = stage.current;
		if (event.type === "pointerleave") setIsNear(false);
		if (hand.isHolding && event.pointerId === hand.pointer) {
			hand.isHolding = false;
			if (isDeaf || event.type === "pointercancel") float.dx = float.dy = 0;
		}
		if (hand.isWaiting && event.type === "pointerup" && !isDeaf) {
			const spot = place(event);
			if (Math.hypot(spot.x - hand.downX, spot.y - hand.downY) < SLACK) drop(spot.x, spot.y, 0.85, sizeOf(1.2));
			loop.paint();
		}
		hand.isWaiting = false;
		if (event.type !== "pointerup" || event.pointerType === "touch") hand.isOver = hand.isHolding;
	};
	const onKeyDown = (event: KeyboardEvent) => {
		const { float, unit, width, height } = stage.current;
		const x = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
		const y = event.key === "ArrowUp" ? 1 : event.key === "ArrowDown" ? -1 : 0;
		const isStone = event.key === "Enter" || event.key === " ";
		if (isDeaf || event.altKey || event.ctrlKey || event.metaKey || !(isStone || ((x || y) && ring))) return;
		event.preventDefault();
		if (isStone) {
			if (!event.repeat) drop((chance() - 0.5) * width * 0.4, (chance() - 0.5) * height * 0.4, 0.85, sizeOf(1.2));
		} else {
			float.dx += x * 90 * unit;
			float.dy += y * 90 * unit;
			stage.current.idle = 0;
		}
		loop.paint();
	};

	const start = () => {
		const box = root.current;
		if (!box) return;
		const canvas = document.createElement("canvas");
		canvas.width = Math.max(1, box.offsetWidth);
		canvas.height = Math.max(1, box.offsetHeight);
		canvas.className = "pointer-events-none absolute inset-0 -z-10 size-full opacity-0 transition-opacity duration-500 motion-reduce:transition-none";
		canvas.addEventListener("webglcontextlost", (event) => {
			if (pool.current?.canvas !== canvas) return;
			event.preventDefault();
			pool.current = null;
			Object.assign(canvas.style, { transition: "none", opacity: "0" });
		});
		canvas.addEventListener("webglcontextrestored", () => {
			if (pool.current || !canvas.isConnected) return;
			pool.current = openPool(canvas);
			Object.assign(stage.current, { isWarm: false, isBare: true, floor: "" });
			setIsLit(false);
			loop.resize();
		});
		box.append(canvas);
		pool.current = openPool(canvas);
		if (!pool.current) {
			canvas.remove();
			setHasFailed(true);
		}
	};
	const holdsRing = (touch: Touch) => !isDeaf && isOnRing(place(touch));
	const latest = useRef({ start, follow, holdsRing });
	useLayoutEffect(() => {
		latest.current = { start, follow, holdsRing };
	});

	useLayoutEffect(() => {
		const now = stage.current;
		latest.current.start();
		return () => {
			const pen = pool.current;
			pool.current = null;
			pen?.canvas.remove();
			pen?.close();
			Object.assign(now, { isWarm: false, isBare: true, floor: "" });
			now.hand.isOver = now.hand.isHolding = false;
			setIsLit(false);
		};
	}, []);

	useEffect(() => {
		const box = root.current;
		if (!box) return;
		const keepPage = (event: TouchEvent) => {
			if (event.cancelable && latest.current.holdsRing(event.changedTouches[0])) event.preventDefault();
		};
		const onMove = (event: globalThis.PointerEvent) => latest.current.follow(event);
		box.addEventListener("touchstart", keepPage, { passive: false });
		window.addEventListener("pointermove", onMove, true);
		return () => {
			box.removeEventListener("touchstart", keepPage);
			window.removeEventListener("pointermove", onMove, true);
		};
	}, []);

	useEffect(() => {
		loop.resize();
	}, [quality, loop]);
	useEffect(() => {
		stage.current.isBare = true;
		loop.paint();
	});
	useEffect(() => {
		const box = root.current;
		if (!box || !feel.text) return;
		let isGone = false;
		const { fontWeight, fontFamily } = getComputedStyle(box);
		const layAgain = () => {
			if (isGone) return;
			Object.assign(stage.current, { isBare: true, floor: "" });
			loop.paint();
		};
		document.fonts?.load(`${fontWeight} 40px ${fontFamily}`, feel.text).then(layAgain, layAgain);
		return () => {
			isGone = true;
		};
	}, [feel.text, loop]);

	const name = label ?? (reducedMotion ? "Pool of water" : `Pool of water. Move over it to make waves, press to drop a stone${ring ? ", drag the swim ring" : ""}. Enter drops a stone${ring ? ", arrow keys push the ring" : ""}.`);
	const dry = `rgb(${look.deep.map((value, i) => Math.round(255 * (0.75 * value + [0.02, 0.09, 0.14][i]) ** (1 / 2.2))).join(" ")})`;
	const grid = "repeating-linear-gradient(0deg, rgb(255 255 255 / 0.18) 0 1px, transparent 1px 15px), repeating-linear-gradient(90deg, rgb(255 255 255 / 0.18) 0 1px, transparent 1px 15px)";
	return (
		<div
			ref={root}
			role={name ? (reducedMotion ? "img" : "application") : undefined}
			aria-label={name || undefined}
			aria-hidden={name ? undefined : true}
			tabIndex={name && !reducedMotion ? 0 : undefined}
			onKeyDown={onKeyDown}
			onPointerDown={onPointerDown}
			onPointerUp={onPointerEnd}
			onPointerCancel={onPointerEnd}
			onPointerLeave={onPointerEnd}
			onContextMenu={ignoreLongPress}
			className={`relative isolate h-full w-full touch-pan-y overflow-hidden -outline-offset-4 outline-white/80 select-none focus-visible:outline-2 ${isNear && ring && !isDeaf ? "cursor-grab active:cursor-grabbing" : "cursor-default"} ${className ?? ""}`}
			style={{ backgroundColor: dry, backgroundImage: hasFailed ? (fallbackSrc ? `url(${JSON.stringify(fallbackSrc)})` : grid) : undefined, backgroundPosition: "center", backgroundSize: hasFailed && fallbackSrc ? "cover" : undefined }}
		/>
	);
}
