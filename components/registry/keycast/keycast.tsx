"use client";

import { useEffect, useLayoutEffect, useRef } from "react";
import { useAnimationLoop } from "@/hooks/use-animation-loop";
import { openFlatRack, openRack, type Cap, type Plate, type Rack, type Rgb } from "./keycast-caps";
import { chordOf, isKey, isLetter, isWriting, labelOf, readKeys, writeKeys, type Chord, type KeycastPlatform } from "./keycast-keys";

export type { KeycastPlatform };
export type KeycastCorner = "bottom-left" | "bottom-center" | "bottom-right";

export interface KeycastProps {
	lifetime?: number;
	maxVisible?: number;
	corner?: KeycastCorner;
	combineRepeats?: boolean;
	joinLetters?: boolean;
	platform?: KeycastPlatform;
	demo?: boolean;
	reel?: string[];
	onChord?: (keys: string, isReel: boolean) => void;
	capSize?: number;
	capColor?: string;
	accent?: string;
	paused?: boolean;
	reducedMotion?: boolean;
	className?: string;
}

interface Key extends Cap {
	key: string;
	code: string;
	isDown: boolean;
	speed: number;
	fall: number;
	wait: number;
	hold: number;
}

type Place = Omit<Plate, "caps">;

interface Held extends Plate {
	caps: Key[];
	goal: Place;
	keys: string;
	isWord: boolean;
	isReel: boolean;
	count: number;
	age: number;
	struck: number;
	isLeaving: boolean;
}

const REEL = ["Meta+K", "Shift+Meta+P", "G", "G", "D", "D", "Alt+Tab", "Meta+Z"];
const QUIET = 3.5;
const BEAT = 1 / 240;
const MOST_LETTERS = 12;
const PACE = 0.9;
const ROW = 1.42;
const PLACE = ["x", "y", "wide", "scale", "alpha"] as const;

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

function toLight(color: string): Rgb {
	const canvas = document.createElement("canvas");
	canvas.width = canvas.height = 1;
	const context = canvas.getContext("2d", { willReadFrequently: true });
	if (!context) return [0.5, 0.5, 0.5];
	context.fillStyle = color;
	context.fillRect(0, 0, 1, 1);
	const [r, g, b] = context.getImageData(0, 0, 1, 1).data;
	return [(r / 255) ** 2.2, (g / 255) ** 2.2, (b / 255) ** 2.2];
}

export default function Keycast({
	lifetime = 2.4,
	maxVisible = 5,
	corner = "bottom-center",
	combineRepeats = true,
	joinLetters = true,
	platform = "mac",
	demo = true,
	reel = REEL,
	onChord,
	capSize = 80,
	capColor = "#26262e",
	accent = "#c4b5fd",
	paused = false,
	reducedMotion = false,
	className,
}: KeycastProps) {
	const root = useRef<HTMLDivElement>(null);
	const rack = useRef<Rack | null>(null);
	const scene = useRef({ width: 0, height: 0, plates: [] as Held[], quiet: 0, next: 0, wait: 0.7, seen: 0, isStale: true, isWaiting: false, hasMoved: false, dress: null as { cap: Rgb; accent: Rgb; plate: Rgb; face: string } | null });

	const show = (chord: Chord, code: string, isReel: boolean) => {
		const { plates } = scene.current;
		const keys = writeKeys(chord);
		if (reducedMotion && !isReel) for (const plate of plates) plate.isLeaving ||= plate.isReel;
		const last = plates[plates.length - 1];
		const isFresh = last !== undefined && !last.isLeaving;
		const capOf = (key: string, isBright: boolean, code: string, order: number): Key => {
			const { sign, wide } = labelOf(key, platform);
			return { key, sign, wide, isBright, code, isDown: false, press: 0, speed: 0, rise: reducedMotion ? 0 : 0.55, fall: 0, wait: isReel ? 0.07 * order : 0, hold: isReel ? (chord.mods.length ? 0.4 : 0.1) : 5 };
		};
		const strike = (plate: Held, cap: Key) => {
			Object.assign(cap, { isDown: cap.wait <= 0, speed: 0 });
			plate.age = 0;
			plate.struck = performance.now();
		};
		scene.current.isStale = true;
		onChord?.(keys, isReel);

		if (isFresh && combineRepeats && last.keys === keys && last.isWord === isLetter(chord)) {
			last.count++;
			const caps = last.caps.filter(({ code }) => code !== "");
			const badge = last.caps[caps.length] ?? { ...capOf("", true, "", 0), wide: 1 };
			last.caps = [...caps, { ...badge, sign: `×${last.count}`, wide: last.count > 9 ? 1.25 : 1 }];
			for (const [i, cap] of caps.entries()) strike(last, Object.assign(cap, { wait: 0, hold: isReel ? 0.1 + 0.05 * i : 5 }));
			return;
		}
		if (isFresh && joinLetters && isLetter(chord) && last.isWord && last.count === 1 && last.age < PACE && last.caps.length < MOST_LETTERS && last.caps[last.caps.length - 1].sign !== "␣") {
			const cap = capOf(chord.key, false, code, 0);
			last.caps.push(cap);
			last.keys += keys;
			strike(last, cap);
			return;
		}
		const caps = [...chord.mods.map((mod, i) => capOf(mod, true, mod, i)), capOf(chord.key, false, code, chord.mods.length)];
		const place: Place = { x: Number.NaN, y: 0, wide: 0, alpha: 0, scale: 1 };
		const plate: Held = { ...place, goal: place, caps, keys, isWord: isLetter(chord), isReel, count: 1, age: 0, struck: 0, isLeaving: false };
		for (const cap of caps) strike(plate, cap);
		plates.push(plate);
		if (plates.length > maxVisible + 4) plates.shift();
	};

	const lift = (code: string | null) => {
		for (const { caps } of scene.current.plates) for (const cap of caps) if (code === null || cap.code === code) cap.isDown = false;
		loop.start();
	};

	const play = (dt: number) => {
		const now = scene.current;
		now.quiet += dt;
		if (!demo || reel.length === 0 || now.quiet < 0 || (reducedMotion && now.plates.length > 0)) return;
		now.wait -= dt;
		if (now.wait > 0) return;
		const keys = reel[now.next % reel.length];
		const after = reel[(now.next + 1) % reel.length];
		now.next++;
		const chord = keys === "" ? null : readKeys(keys);
		const isTyping = chord !== null && isLetter(chord) && after !== "" && isLetter(readKeys(after));
		now.wait = isTyping ? 0.11 + ((now.next * 7) % 5) * 0.018 : 1.05 + ((now.next * 3) % 4) * 0.12;
		if (chord) show(chord, `reel ${chord.key}`, true);
	};

	const move = (plate: Held, from: number, dt: number, isPlaced: boolean) => {
		const { goal } = plate;
		if (reducedMotion) {
			let isNew = PLACE.some((side) => plate[side] !== goal[side]);
			Object.assign(plate, goal);
			for (const cap of plate.caps) {
				const press = cap.isDown ? 1 : 0;
				isNew ||= cap.press !== press;
				Object.assign(cap, { press, rise: 0 });
			}
			return isNew;
		}
		if (Number.isNaN(plate.x)) {
			Object.assign(plate, goal, { y: from, scale: goal.scale * 0.86, alpha: 0 });
			return true;
		}
		const share = isPlaced ? 1 : 1 - Math.exp(-16 * dt);
		const rest = Math.abs(goal.x - plate.x) + Math.abs(goal.y - plate.y) + (Math.abs(goal.scale - plate.scale) + Math.abs(goal.wide - plate.wide)) * capSize + Math.abs(goal.alpha - plate.alpha) * 60;
		let isMoving = rest > 0.15;
		plate.x += (goal.x - plate.x) * share;
		plate.y += (goal.y - plate.y) * share;
		plate.scale += (goal.scale - plate.scale) * share;
		plate.wide += (goal.wide - plate.wide) * share;
		plate.alpha += isPlaced ? goal.alpha - plate.alpha : clamp(goal.alpha - plate.alpha, -dt * (plate.age > lifetime ? 3.4 : 8), dt * 9);
		for (const cap of plate.caps) {
			const depth = cap.isDown ? 1 : 0;
			if (Math.abs(depth - cap.press) + Math.abs(cap.speed) * 0.02 + cap.rise > 0.002) isMoving = true;
			for (let left = dt; left > 0; left -= BEAT) {
				const beat = Math.min(BEAT, left);
				cap.speed += ((depth - cap.press) * 1500 - cap.speed * (cap.isDown ? 66 : 30)) * beat;
				cap.press = Math.min(1, cap.press + cap.speed * beat);
				if (cap.rise <= 0) continue;
				cap.fall += 26 * beat;
				cap.rise -= cap.fall * beat;
				if (cap.rise > 0) continue;
				cap.rise = 0;
				cap.speed = Math.max(cap.speed, 7);
			}
		}
		return isMoving;
	};

	const advance = (dt: number) => {
		const now = scene.current;
		const isPlaced = paused && now.hasMoved;
		const margin = Math.min(24, now.width * 0.04) + capSize * 0.2;
		let floor = now.height - margin * 0.6;
		let rank = 0;
		let isMoving = now.isStale;
		now.isWaiting = now.hasMoved = false;
		for (let i = now.plates.length - 1; i >= 0; i--) {
			const plate = now.plates[i];
			const { goal } = plate;
			let isHeld = false;
			goal.wide = 0;
			for (const cap of plate.caps) {
				goal.wide += cap.wide;
				if (cap.wait > 0) {
					cap.wait -= dt;
					if (cap.wait <= 0) cap.isDown = true;
				} else if (cap.isDown) {
					cap.hold -= dt;
					if (cap.hold <= 0) cap.isDown = false;
				}
				isHeld ||= cap.isDown || cap.wait > 0;
			}
			const isStanding = reducedMotion && plate.isReel;
			if (!isHeld && !isStanding) plate.age += dt;
			now.isWaiting ||= isHeld || !isStanding;
			if (rank >= maxVisible || plate.age > lifetime) plate.isLeaving = true;
			const wide = goal.wide + 0.36;
			const scale = Math.min(rank === 0 ? 1 : 0.8 * 0.93 ** (rank - 1), (now.width - margin * 2) / (wide * capSize));
			const pixel = scale * capSize;
			const half = (wide * pixel) / 2 + margin;
			goal.x = plate.isLeaving ? plate.x : corner === "bottom-left" ? half : corner === "bottom-right" ? now.width - half : now.width / 2;
			goal.y = floor - 0.72 * pixel;
			goal.scale = plate.isLeaving ? plate.scale * 0.985 : scale;
			goal.alpha = plate.isLeaving ? 0 : Math.max(0.4, 1 - rank * 0.17);
			if (move(plate, goal.y + (now.plates.length > 1 ? ROW : 0.35) * capSize, dt, isPlaced)) isMoving = true;
			if (plate.isLeaving && plate.alpha <= 0.004) {
				now.plates.splice(i, 1);
				isMoving = true;
				continue;
			}
			if (plate.isLeaving) continue;
			floor -= ROW * pixel;
			rank++;
		}
		return isMoving;
	};

	const open = (make: (canvas: HTMLCanvasElement) => Rack | null) => {
		const canvas = document.createElement("canvas");
		canvas.className = "absolute inset-0 size-full";
		canvas.addEventListener("webglcontextlost", (event) => {
			if (rack.current?.canvas !== canvas) return;
			event.preventDefault();
			rack.current = null;
		});
		canvas.addEventListener("webglcontextrestored", () => {
			if (rack.current || !canvas.isConnected) return;
			rack.current = openRack(canvas);
			loop.resize();
		});
		rack.current?.canvas.remove();
		rack.current?.close();
		root.current?.append(canvas);
		rack.current = make(canvas);
	};

	const loop = useAnimationLoop({
		target: root,
		halted: paused,
		haltOffscreen: true,
		onResize: ({ width, height, dpr }) => {
			const now = scene.current;
			for (const plate of now.plates) {
				plate.x += (width - now.width) * (corner === "bottom-left" ? 0 : corner === "bottom-right" ? 1 : 0.5);
				plate.y += height - now.height;
			}
			Object.assign(now, { width, height, isStale: true, hasMoved: true });
			rack.current?.resize(width, height, dpr, capSize);
		},
		onFrame: ({ dt, now: stamp }) => {
			const now = scene.current;
			const pen = rack.current;
			if (!pen || now.width < 2) return false;
			if (!paused && now.seen > 0 && stamp - now.seen > lifetime * 1000) {
				now.plates = now.plates.filter(({ struck, isReel }) => stamp - struck < lifetime * 1000 || (reducedMotion && isReel));
				now.isStale = true;
			}
			now.seen = stamp;
			const phase = pen.state();
			if (phase === "failed") {
				open(openFlatRack);
				loop.resize();
				return;
			}
			if (!paused) play(dt);
			const isMoving = advance(dt);
			if (phase === "ready" && now.dress && isMoving) {
				pen.paint(now.plates, now.dress);
				now.isStale = false;
			}
			const isPlaying = demo && reel.length > 0 && !(reducedMotion && now.plates.length > 0);
			return isMoving || isPlaying || now.isWaiting || now.isStale ? undefined : false;
		},
	});

	const heard = useRef({ show, lift, paused, combineRepeats });
	const start = useRef(open);
	useLayoutEffect(() => {
		heard.current = { show, lift, paused, combineRepeats };
		start.current = open;
	});

	useEffect(() => {
		const onDown = (event: KeyboardEvent) => {
			const { show, paused, combineRepeats } = heard.current;
			if (paused || !isKey(event) || isWriting(event.composedPath()[0])) return;
			const chord = chordOf(event);
			if (!chord || (event.repeat && !combineRepeats)) return;
			Object.assign(scene.current, { quiet: -QUIET, wait: 0, next: 0 });
			show(chord, event.code, false);
			loop.start();
		};
		const onUp = (event: KeyboardEvent) => {
			if (!isKey(event)) return;
			const { key, code } = event;
			heard.current.lift(key === "Meta" ? null : ["Control", "Alt", "Shift"].includes(key) ? key : code);
		};
		const onBlur = () => heard.current.lift(null);
		window.addEventListener("keydown", onDown);
		window.addEventListener("keyup", onUp);
		window.addEventListener("blur", onBlur);
		return () => {
			window.removeEventListener("keydown", onDown);
			window.removeEventListener("keyup", onUp);
			window.removeEventListener("blur", onBlur);
		};
	}, [loop]);

	useEffect(() => {
		start.current(openRack);
		if (!rack.current) start.current(openFlatRack);
		loop.resize();
		return () => {
			const last = rack.current;
			rack.current = null;
			last?.close();
			last?.canvas.remove();
		};
	}, [loop]);

	useEffect(() => {
		const now = scene.current;
		const cap = toLight(capColor);
		const face = root.current ? getComputedStyle(root.current).fontFamily : "sans-serif";
		now.dress = { cap, accent: toLight(accent), plate: cap.map((value) => 0.05 + value * 0.5) as Rgb, face };
		now.isStale = true;
		loop.resize();
	}, [capColor, accent, capSize, corner, maxVisible, loop]);

	useEffect(() => {
		for (const { caps } of scene.current.plates) for (const cap of caps) if (cap.key) Object.assign(cap, labelOf(cap.key, platform));
		loop.resize();
	}, [platform, loop]);

	useEffect(() => {
		const again = () => {
			rack.current?.forget();
			scene.current.isStale = true;
			loop.paint();
		};
		document.fonts.addEventListener("loadingdone", again);
		return () => document.fonts.removeEventListener("loadingdone", again);
	}, [loop]);

	useEffect(() => {
		Object.assign(scene.current, { isStale: true, seen: 0 });
		loop.start();
	}, [paused, demo, lifetime, reducedMotion, reel.length, loop]);

	return <div ref={root} aria-hidden="true" className={`pointer-events-none relative h-full w-full ${className ?? ""}`.trim()} />;
}
