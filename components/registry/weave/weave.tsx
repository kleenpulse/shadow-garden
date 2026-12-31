"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode } from "react";
import { useAnimationLoop } from "@/hooks/use-animation-loop";
import { cn } from "@/lib/utils";
import { centerCloth, dropCloth, fanCloth, gripCloth, hangCloth, makeCloth, scaleCloth, STEP, stepCloth, windCloth, type Cloth, type Feel, type Place, type WeavePin } from "./weave-cloth";
import { createPainter, createPlainPainter, dyeOf, lookAt, reachFor, sizeCanvas, type Painter, type WeaveShading } from "./weave-paint";

export type { WeavePin, WeaveShading };

export interface WeaveProps {
	cols?: number;
	rows?: number;
	iterations?: number;
	gravity?: number;
	wind?: number;
	stiffness?: number;
	damping?: number;
	tearThreshold?: number;
	mendAfter?: number;
	pinMode?: WeavePin;
	shading?: WeaveShading;
	tint?: string;
	strainColor?: string;
	label?: string;
	paused?: boolean;
	reducedMotion?: boolean;
	className?: string;
	children?: ReactNode;
}

const TINT = "#a855f7";
const STRAIN = "#f87171";
const HEX = /^#?([\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/i;
const YAW = 1;
const PITCH = 0.6;
const SETTLE = 130;
const LIFT = 1.75;
const RISK = 1;
const ARRIVAL = 1.1;
const PINS: WeavePin[] = ["top-row", "corners", "top-and-bottom", "free"];

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));
const limit = (value: number, low: number, high: number, usual: number) => clamp(Number.isFinite(value) ? value : usual, low, high);
const sharpness = () => Math.min(window.devicePixelRatio || 1, 2);
const toHex = (color: string, usual: string) => {
	const digits = HEX.exec(String(color).trim())?.[1];
	if (!digits) console.warn(`Weave needs a hex color, not "${color}". It uses ${usual}.`);
	const given = digits ?? usual.slice(1);
	return `#${(given.length < 5 ? given.replace(/./g, "$&$&") : given).slice(0, 6)}`;
};

const placeFor = (width: number, height: number, cols: number, rows: number, pin: WeavePin, isStill: boolean): Place => {
	const wide = Math.min(width * clamp(0.6 + (0.18 * width) / height, 0.7, 0.84), height * 1.3) / (cols - 1);
	const high = Math.min(height * Math.min(0.64, 0.44 + height / 3000), width * 0.95) / (rows - 1);
	const cellX = Math.min(wide, high * 2.2);
	const cellY = Math.min(high, wide * 2.2);
	const tall = (rows - 1) * cellY;
	const sag = (pin === "corners" ? (cols - 1) * cellX : tall) * 0.245;
	const top = pin !== "free" ? Math.max(18 - height / 2, height * -0.4, (tall + sag) / -2) : isStill ? tall * -0.3 : height / -2 - tall * 0.45;
	return { cellX, cellY, top };
};

const ignoreLongPress = (event: MouseEvent) => {
	if ((event.nativeEvent as globalThis.PointerEvent).pointerType === "touch") event.preventDefault();
};

export default function Weave({
	cols = 40,
	rows = 30,
	iterations = 6,
	gravity = 9.8,
	wind = 4.2,
	stiffness = 0.9,
	damping = 0.02,
	tearThreshold = 1.5,
	mendAfter = 4,
	pinMode = "corners",
	shading = "strain",
	tint = TINT,
	strainColor = STRAIN,
	label = "Sheet of cloth. Drag to pull it. Arrow keys turn the view, Enter blows a gust.",
	paused = false,
	reducedMotion = false,
	className,
	children,
}: WeaveProps) {
	const root = useRef<HTMLDivElement>(null);
	const film = useRef<HTMLDivElement>(null);
	const painter = useRef<Painter | null>(null);
	const [isLit, setIsLit] = useState(false);
	const stage = useRef({
		cloth: null as Cloth | null,
		place: null as Place | null,
		camera: { width: 0, height: 0, yaw: 0, pitch: 0 },
		dpr: 1,
		aim: { yaw: 0, pitch: 0, ease: 16 },
		hand: { isDown: false, isTurning: false, pointer: 0, x: 0, y: 0, dx: 0, dy: 0, near: 0, at: 0 },
		breeze: { x: 0, y: 0, dx: 0, dy: 0, dz: 0, reach: 1, isOn: false },
		hover: { x: 0, y: 0, at: 0 },
		point: new Float64Array(3),
		owed: 0,
		risk: 0,
		idle: 0,
		age: 0,
		cuts: 0,
		toSettle: 0,
		law: "",
	});

	const warp = useMemo(() => toHex(tint, TINT), [tint]);
	const hot = useMemo(() => toHex(strainColor, STRAIN), [strainColor]);
	const dye = useMemo(() => dyeOf(warp, hot), [warp, hot]);
	const feel = {
		gravity: reducedMotion && pinMode === "free" ? 0 : limit(gravity, 0, 40, 9.8),
		wind: reducedMotion ? 0 : limit(wind, 0, 30, 4.2),
		damping: Math.max(limit(damping, 0, 0.9, 0.02), reducedMotion ? 0.05 : 0),
		stiffness: limit(stiffness, 0.02, 1, 0.9),
		passes: Math.round(limit(iterations, 1, 24, 6)),
		tear: limit(tearThreshold, 1.02, 100, 1.5),
		mendAfter: limit(mendAfter, 0, 600, 4),
		cols: Math.round(limit(cols, 4, 96, 40)),
		rows: Math.round(limit(rows, 3, 96, 30)),
		pin: PINS.includes(pinMode) ? pinMode : "corners",
		shading,
		dye,
		paused,
		reducedMotion,
	};
	const tuned = useRef(feel);
	useLayoutEffect(() => {
		tuned.current = feel;
	});

	const hangUp = (place: Place) => {
		const now = stage.current;
		const { cols: across, rows: along, pin, gravity: weight, paused: isPaused, reducedMotion: isCalm } = tuned.current;
		const isStill = isPaused || isCalm;
		if (now.cloth?.cols !== across || now.cloth.rows !== along || now.cloth.pin !== pin) now.cloth = makeCloth(across, along, pin);
		hangCloth(now.cloth, place, weight < 3 ? 0 : isStill ? 0.7 : LIFT);
		now.place = place;
		now.toSettle = !isStill ? 0 : pin === "free" ? SETTLE / 2 : SETTLE;
		now.hand.isDown = false;
		now.owed = now.risk = now.idle = now.age = now.cuts = 0;
		if (isStill) setIsLit(false);
	};

	const isArriving = ({ cols: across, rows: along, pin, at }: Cloth) => {
		const { age, camera } = stage.current;
		const middle = ((along >> 1) * across + (across >> 1)) * 3;
		return pin === "free" ? Math.abs(at[middle]) > camera.width * 0.3 || Math.abs(at[middle + 1]) > camera.height * 0.3 : age < ARRIVAL;
	};

	const measure = (dpr: number) => {
		const now = stage.current;
		const { offsetWidth: width = 0, offsetHeight: height = 0 } = film.current ?? {};
		const { cols: across, rows: along, pin, paused: isPaused, reducedMotion: isCalm } = tuned.current;
		const { cloth, camera, place } = now;
		if (width < 2 || height < 2) return;
		camera.width = width;
		camera.height = height;
		now.dpr = dpr;
		const next = placeFor(width, height, across, along, pin, isPaused || isCalm);
		const isSame = cloth?.cols === across && cloth.rows === along && cloth.pin === pin && !(isPaused && !now.toSettle && isArriving(cloth));
		if (isSame && place?.cellX === next.cellX && place.cellY === next.cellY) return;
		if (!isSame || !place || isCalm || now.toSettle) {
			hangUp(next);
			return;
		}
		scaleCloth(cloth, next);
		now.place = next;
		now.idle = 0;
	};

	const settle = () => {
		const now = stage.current;
		const until = performance.now() + 7;
		const isFree = tuned.current.pin === "free";
		const calm: Feel = isFree ? { ...tuned.current, gravity: 9.8, wind: 7 } : { ...tuned.current, wind: 0, damping: 0.03 };
		if (!now.cloth) return;
		do {
			windCloth(now.cloth, calm);
			stepCloth(now.cloth, calm, 1e5, 0, 0);
			now.toSettle--;
		} while (now.toSettle > 0 && performance.now() < until);
		if (now.toSettle > 0) return;
		now.idle = now.age = 1e3;
		if (isFree) centerCloth(now.cloth);
	};

	const isGone = () => {
		const { cloth, camera } = stage.current;
		if (!cloth) return false;
		const side = camera.width * 0.62;
		const floor = camera.height * 0.56;
		for (let k = 0; k < cloth.at.length; k += 3) if (cloth.at[k + 1] < floor && Math.abs(cloth.at[k]) < side) return false;
		return true;
	};

	const advance = (cloth: Cloth, dt: number) => {
		const now = stage.current;
		const { camera, aim, hand, breeze } = now;
		const { wind: gale, mendAfter: rest, paused: isPaused, reducedMotion: isCalm, pin } = tuned.current;
		const follow = isPaused ? 1 : 1 - Math.exp(-aim.ease * dt);
		camera.yaw += (aim.yaw - camera.yaw) * follow;
		camera.pitch += (aim.pitch - camera.pitch) * follow;
		const isTurned = Math.abs(aim.yaw - camera.yaw) + Math.abs(aim.pitch - camera.pitch) < 0.0004;
		if (isPaused) return true;

		now.age += dt;
		now.idle = hand.isDown || breeze.isOn ? 0 : now.idle + dt;
		now.risk = cloth.holds ? RISK : now.risk - dt;
		cloth.isSafe = now.risk <= 0;
		const isTorn = cloth.cuts > 0 && rest > 0;
		if (isCalm && isTorn && now.idle > rest && now.place) {
			hangUp(now.place);
			return false;
		}
		const isAdrift = pin === "free" && !isCalm;
		const still = isAdrift || gale > 0 || (isTorn && !isCalm) ? 0 : now.idle / (isCalm ? 0.4 : 1);
		const pace = 1 - clamp((still - 6) / 3, 0, 1);
		if (pace === 0) return isTurned && !isTorn;

		now.owed = Math.min(now.owed + dt * pace, STEP * 4);
		while (now.owed >= STEP) {
			now.owed -= STEP;
			windCloth(cloth, tuned.current);
			if (breeze.isOn) {
				fanCloth(cloth, breeze.x, breeze.y, breeze.dx, breeze.dy, breeze.dz, breeze.reach);
				breeze.dx *= 0.9;
				breeze.dy *= 0.9;
				breeze.dz *= 0.9;
				breeze.isOn = Math.abs(breeze.dx) + Math.abs(breeze.dy) + Math.abs(breeze.dz) > 40;
			}
			if (cloth.holds) reachFor(camera, hand.x, hand.y, hand.near, cloth.goal);
			const healing = isTorn ? clamp((now.idle - rest) / 0.8, 0, 1) * 14 : 0;
			stepCloth(cloth, tuned.current, camera.height * 1.6, healing, clamp((still - 3) / 4, 0, 1) * 0.4);
			if (cloth.cuts > now.cuts || (healing > 0 && cloth.cuts === 0)) now.idle = 0;
			now.cuts = cloth.cuts;
		}
		if (isAdrift && !cloth.holds && now.place && isGone()) hangUp(now.place);
		return false;
	};

	const open = (make: (canvas: HTMLCanvasElement) => Painter | null) => {
		const canvas = document.createElement("canvas");
		const { offsetWidth = 1, offsetHeight = 1 } = film.current ?? {};
		sizeCanvas(canvas, offsetWidth, offsetHeight, sharpness());
		canvas.className = "pointer-events-none absolute inset-0 size-full opacity-0 transition-opacity duration-300 motion-reduce:transition-none";
		canvas.addEventListener("webglcontextlost", (event) => {
			if (painter.current?.canvas !== canvas) return;
			event.preventDefault();
			painter.current = null;
			Object.assign(canvas.style, { transition: "none", opacity: "0" });
		});
		canvas.addEventListener("webglcontextrestored", () => {
			if (painter.current || !canvas.isConnected) return;
			painter.current = createPainter(canvas);
			setIsLit(false);
			loop.resize();
		});
		painter.current?.canvas.remove();
		painter.current?.close();
		film.current?.append(canvas);
		painter.current = make(canvas);
	};

	const loop = useAnimationLoop({
		target: root,
		halted: paused && isLit,
		haltOffscreen: true,
		onResize: ({ dpr }) => measure(dpr),
		onFrame: ({ dt }) => {
			const now = stage.current;
			const pen = painter.current;
			if (!pen || !now.cloth) return false;
			const phase = pen.state();
			if (phase === "failed") {
				open(createPlainPainter);
				loop.resize();
				return;
			}
			if (now.toSettle > 0) settle();
			if (now.toSettle > 0 || phase === "waiting") return;
			const isQuiet = advance(now.cloth, dt);
			pen.resize(now.camera.width, now.camera.height, now.dpr);
			pen.paint({ cloth: now.cloth, camera: now.camera, dye: tuned.current.dye, shading: tuned.current.shading, share: now.owed / STEP });
			if (!isLit) {
				pen.canvas.style.opacity = "1";
				setIsLit(true);
			}
			return isQuiet ? false : undefined;
		},
	});

	const toLocal = (event: PointerEvent) => {
		const box = film.current;
		const rect = box?.getBoundingClientRect();
		if (!box || !rect) return { x: 0, y: 0 };
		return { x: ((event.clientX - rect.left) * box.offsetWidth) / (rect.width || 1), y: ((event.clientY - rect.top) * box.offsetHeight) / (rect.height || 1) };
	};

	const nodeAt = (cloth: Cloth, x: number, y: number) => {
		const { camera, point } = stage.current;
		const reach = Math.max(cloth.cellX, cloth.cellY) * 1.3 + 4;
		let node = -1;
		let near = -1e9;
		for (let n = 0; n < cloth.loose.length; n++) {
			lookAt(camera, cloth.at[n * 3], cloth.at[n * 3 + 1], cloth.at[n * 3 + 2], point);
			if (Math.abs(point[0] - x) + Math.abs(point[1] - y) > reach * 1.3 || point[2] < near) continue;
			near = point[2];
			node = n;
		}
		return node;
	};

	const onDown = (event: PointerEvent) => {
		const now = stage.current;
		const { cloth, camera, hand, aim, point } = now;
		if (!cloth || !painter.current || !event.isPrimary || event.button !== 0) return;
		if (event.isTrusted) film.current?.setPointerCapture(event.pointerId);
		const { x, y } = toLocal(event);
		const node = nodeAt(cloth, x, y);
		Object.assign(hand, { isDown: true, isTurning: node < 0 || tuned.current.paused, pointer: event.pointerId, x, y, dx: 0, dy: 0, at: event.timeStamp });
		if (hand.isTurning) Object.assign(aim, { yaw: camera.yaw, pitch: camera.pitch, ease: 22 });
		else {
			lookAt(camera, cloth.at[node * 3], cloth.at[node * 3 + 1], cloth.at[node * 3 + 2], point);
			hand.near = point[2] + 40;
			reachFor(camera, x, y, hand.near, point);
			gripCloth(cloth, node, point[0], point[1], point[2]);
			now.risk = RISK;
		}
		loop.paint();
	};

	const fan = (x: number, y: number, at: number) => {
		const { hover, breeze, camera, point } = stage.current;
		const time = clamp((at - hover.at) / 1000, 0.004, 0.1);
		const dx = (x - hover.x) / time;
		const dy = (y - hover.y) / time;
		const isFresh = at - hover.at > 160;
		Object.assign(hover, { x, y, at });
		if (isFresh || Math.abs(dx) + Math.abs(dy) < 60) return;
		reachFor(camera, x, y, 0, point);
		const push = clamp(2600 / Math.sqrt(dx * dx + dy * dy), 0, 3.4);
		Object.assign(breeze, { x: point[0], y: point[1], dx: dx * push, dy: dy * push * 0.5, dz: -5200 * Math.min(1, push), reach: 60 + camera.height * 0.2, isOn: true });
		loop.paint();
	};

	const onMove = (event: PointerEvent) => {
		const { hand, aim } = stage.current;
		const { x, y } = toLocal(event);
		if (!hand.isDown) {
			if (event.pointerType === "mouse" && !tuned.current.paused && !tuned.current.reducedMotion) fan(x, y, event.timeStamp);
			return;
		}
		if (event.pointerId !== hand.pointer) return;
		const time = Math.max(4, event.timeStamp - hand.at);
		hand.dx = x - hand.x === 0 ? hand.dx * 0.5 : (x - hand.x) / time;
		hand.dy = y - hand.y === 0 ? hand.dy * 0.5 : (y - hand.y) / time;
		if (hand.isTurning) {
			aim.yaw = clamp(aim.yaw + (x - hand.x) * 0.005, -YAW, YAW);
			aim.pitch = clamp(aim.pitch - (y - hand.y) * 0.004, -PITCH, PITCH);
		}
		Object.assign(hand, { x, y, at: event.timeStamp });
		loop.paint();
	};

	const onUp = (event: PointerEvent) => {
		const { hand, aim, cloth } = stage.current;
		if (!hand.isDown || event.pointerId !== hand.pointer) return;
		hand.isDown = false;
		const isThrown = event.type === "pointerup" && event.timeStamp - hand.at < 60 && !tuned.current.reducedMotion && !tuned.current.paused;
		if (hand.isTurning && isThrown) {
			aim.yaw = clamp(aim.yaw + hand.dx * 0.9, -YAW, YAW);
			aim.pitch = clamp(aim.pitch - hand.dy * 0.7, -PITCH, PITCH);
			aim.ease = 4;
		}
		if (cloth) dropCloth(cloth, event.type === "pointerup");
		loop.paint();
	};

	const onKeyDown = (event: KeyboardEvent) => {
		const { aim, camera, breeze } = stage.current;
		const across = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
		const rise = event.key === "ArrowUp" ? 1 : event.key === "ArrowDown" ? -1 : 0;
		const isHome = event.key === "Home" || event.key === "Escape";
		const isGust = (event.key === "Enter" || event.key === " ") && !paused && !reducedMotion;
		if (event.altKey || event.ctrlKey || event.metaKey || !(across || rise || isHome || isGust)) return;
		event.preventDefault();
		if (isGust) {
			if (event.repeat) return;
			Object.assign(breeze, { x: 0, y: camera.height * 0.1, dx: 5200, dy: -1500, dz: 5200, reach: Math.max(camera.width, camera.height), isOn: true });
		} else {
			aim.yaw = isHome ? 0 : clamp(aim.yaw + across * 0.16, -YAW, YAW);
			aim.pitch = isHome ? 0 : clamp(aim.pitch + rise * 0.12, -PITCH, PITCH);
			aim.ease = reducedMotion ? 1e3 : 8;
		}
		loop.paint();
	};

	const start = () => {
		open(createPainter);
		if (!painter.current) open(createPlainPainter);
	};

	const latest = useRef({ start, onDown, onMove, onUp });
	useLayoutEffect(() => {
		latest.current = { start, onDown, onMove, onUp };
	});

	useLayoutEffect(() => {
		const box = film.current;
		const now = stage.current;
		const down = (event: PointerEvent) => latest.current.onDown(event);
		const move = (event: PointerEvent) => latest.current.onMove(event);
		const up = (event: PointerEvent) => latest.current.onUp(event);
		box?.addEventListener("pointerdown", down);
		box?.addEventListener("pointermove", move);
		for (const type of ["pointerup", "pointercancel", "lostpointercapture"] as const) box?.addEventListener(type, up);
		latest.current.start();
		return () => {
			box?.removeEventListener("pointerdown", down);
			box?.removeEventListener("pointermove", move);
			for (const type of ["pointerup", "pointercancel", "lostpointercapture"] as const) box?.removeEventListener(type, up);
			const pen = painter.current;
			painter.current = null;
			pen?.canvas.remove();
			pen?.close();
			if (now.cloth) dropCloth(now.cloth, false);
			now.hand.isDown = false;
			setIsLit(false);
		};
	}, [loop]);

	useEffect(() => {
		loop.resize();
	}, [feel.cols, feel.rows, feel.pin, reducedMotion, paused, loop]);
	const law = [feel.gravity, feel.wind, feel.damping, feel.stiffness, feel.passes, feel.tear, feel.mendAfter].join(" ");
	useEffect(() => {
		const now = stage.current;
		if (now.law === law) return;
		now.law = law;
		now.idle = 0;
		if (tuned.current.paused || tuned.current.reducedMotion) now.place = null;
		loop.resize();
	}, [law, loop]);
	useEffect(() => {
		loop.paint();
	}, [dye, shading, loop]);

	return (
		<div ref={root} className={cn("relative h-full min-h-64 w-full overflow-hidden", className)}>
			{children}
			<div
				ref={film}
				role="application"
				aria-label={label}
				tabIndex={0}
				onKeyDown={onKeyDown}
				onContextMenu={ignoreLongPress}
				className="absolute inset-0 cursor-grab touch-none -outline-offset-4 outline-current/60 select-none focus-visible:outline-2 active:cursor-grabbing"
			/>
		</div>
	);
}
