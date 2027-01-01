"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useAnimationLoop } from "@/hooks/use-animation-loop";
import { createAir, type Air, type Weather } from "./sakura-tree-air";
import { clamp, paintTree } from "./sakura-tree-painting";
import { createRoom, type Lens, type Light, type Room, type SakuraWeather, type Wish } from "./sakura-tree-room";
import { createScene, type Frame, type Scene } from "./sakura-tree-scene";
import { createStill, type Still } from "./sakura-tree-still";

export type { SakuraWeather };

export interface SakuraTreeProps {
	windSpeed?: number;
	fallingPetals?: number;
	bloomAmount?: number;
	weather?: SakuraWeather;
	windDirection?: number;
	cameraDistance?: number;
	blossomColor?: string;
	leafColor?: string;
	seed?: number;
	paused?: boolean;
	reducedMotion?: boolean;
	className?: string;
}

const USUAL = { windSpeed: 3, fallingPetals: 129, bloomAmount: 0.85, windDirection: 45, cameraDistance: 8, blossomColor: "#fbeeec", leafColor: "#8fae4c", seed: 1 };
const MOST_PIXELS = 3_200_000;
const MOST_DROPS = 120;
const STEADY_HAND = 7;
const ON_TIME = 0.04;
const CALM_FRAMES = 4;
const LONGEST_WAIT = 12;
const NO_PRESS = { id: -1, lastX: 0, lastY: 0, isMouse: true, isDrag: false };

const sane = (value: number, usual: number, low: number, high: number) => (Number.isFinite(value) ? clamp(value, low, high) : usual);
const toLight = (color: string, usual: string): Light => {
	const [, short, long] = /^#(?:([\da-f]{3})|([\da-f]{6}))$/i.exec(color.trim()) ?? [];
	if (!short && !long) return toLight(usual, usual);
	const digits = long ?? short.replace(/./g, "$&$&");
	return [0, 2, 4].map((i) => (Number.parseInt(digits.slice(i, i + 2), 16) / 255) ** 2.2) as Light;
};

export default function SakuraTree({
	windSpeed = USUAL.windSpeed,
	fallingPetals = USUAL.fallingPetals,
	bloomAmount = USUAL.bloomAmount,
	weather = "clear",
	windDirection = USUAL.windDirection,
	cameraDistance = USUAL.cameraDistance,
	blossomColor = USUAL.blossomColor,
	leafColor = USUAL.leafColor,
	seed = USUAL.seed,
	paused = false,
	reducedMotion = false,
	className,
}: SakuraTreeProps) {
	const root = useRef<HTMLDivElement>(null);
	const canvasRef = useRef<HTMLCanvasElement | null>(null);
	const sceneRef = useRef<Scene | null>(null);
	const stillRef = useRef<Still | null>(null);
	const airRef = useRef<Air | null>(null);
	const roomRef = useRef<Room | null>(null);
	const sizeRef = useRef<(Lens & Pick<Frame, "width" | "height" | "dpr" | "bufferWidth" | "bufferHeight">) | null>(null);
	const calmFrames = useRef(0);
	const isAsleep = useRef(false);
	const shown = useRef<Wish | null>(null);
	const [phase, setPhase] = useState<"compiling" | "running" | "failed">("compiling");
	const [epoch, setEpoch] = useState(0);
	const awake = phase === "running" && !paused;

	const grain = Math.round(sane(seed, USUAL.seed, 0, 99999));
	const wish = useMemo<Wish>(
		() => ({
			distance: sane(cameraDistance, USUAL.cameraDistance, 3, 20),
			weather,
			wind: sane(windSpeed, USUAL.windSpeed, 0, 10),
			direction: (sane(windDirection, USUAL.windDirection, -3600, 3600) * Math.PI) / 180,
			petals: Math.round(sane(fallingPetals, USUAL.fallingPetals, 0, 300)),
			bloomAmount: sane(bloomAmount, USUAL.bloomAmount, 0, 1),
			blossom: toLight(blossomColor, USUAL.blossomColor),
			leaf: toLight(leafColor, USUAL.leafColor),
		}),
		[cameraDistance, weather, windSpeed, windDirection, fallingPetals, bloomAmount, blossomColor, leafColor],
	);

	const sizeUp = (width: number, height: number, widthOnScreen: number, dpr: number) => {
		const sharp = Math.min(dpr * Math.max(1, widthOnScreen / width), Math.sqrt(MOST_PIXELS / (width * height)));
		return { wide: width, high: height, width, height, dpr: sharp, bufferWidth: Math.max(1, Math.round(width * sharp)), bufferHeight: Math.max(1, Math.round(height * sharp)) };
	};
	const weatherOf = (room: Room): Weather => ({ ...wish, wind: wish.wind * room.wind });
	const hold = (room: Room, air: Air) => {
		const before = shown.current ?? wish;
		if (reducedMotion || !shown.current) room.finish(wish);
		else room.follow(wish, before);
		if (wish.wind !== before.wind || wish.direction !== before.direction || wish.weather !== before.weather) air.blow();
		if (air.wantedBy(wish) !== air.wantedBy(before)) air.fill(weatherOf(room));
	};
	const hasPageSettled = (dt: number, frame: number) => {
		calmFrames.current = dt > 0 && dt < ON_TIME ? calmFrames.current + 1 : 0;
		return calmFrames.current >= CALM_FRAMES || frame >= LONGEST_WAIT;
	};
	const frameOf = (room: Room, air: Air, size: NonNullable<typeof sizeRef.current>): Frame => {
		return { ...size, room: room.floats, ...room.set(size, wish, air, air.windOf(weatherOf(room))), rain: room.rain * air.strength > 0.01 ? MOST_DROPS : 0, flock: { lost: air.lost, list: air.list, shades: air.shades, ...air.write(room.lamp) } };
	};

	const loop = useAnimationLoop({
		target: root,
		halted: phase === "running" && paused,
		haltOffscreen: true,
		dpr: 2,
		onResize: ({ width: widthOnScreen, dpr }) => {
			const { clientWidth: width = 0, clientHeight: height = 0 } = root.current ?? {};
			sizeRef.current = width < 2 || height < 2 ? null : sizeUp(width, height, widthOnScreen, dpr);
		},
		onFrame: ({ dt, frame }) => {
			const size = sizeRef.current;
			const canvas = canvasRef.current;
			if (!size || !canvas) return false;
			const isStill = paused || reducedMotion;
			const isHidden = canvas.style.visibility === "hidden";
			if (isHidden && !sceneRef.current) {
				if (!hasPageSettled(dt, frame)) return;
				sceneRef.current = createScene(canvas);
				if (!sceneRef.current) showStill();
				return;
			}
			if (airRef.current?.painting.seed !== grain) {
				airRef.current = createAir(paintTree(grain));
				if (isHidden) return;
			}
			const room = (roomRef.current ??= createRoom(wish));
			const air = airRef.current;
			if (stillRef.current) {
				stillRef.current.draw(air.painting, wish, size);
				return false;
			}
			if (!air.isRehearsed) {
				air.rehearse(weatherOf(room));
				if (isHidden) return;
			}
			if (isHidden) {
				const state = sceneRef.current?.prepare(air.painting);
				if (state === "failed") showStill();
				if (state !== "ready") return;
				if (isStill) hold(room, air);
				sceneRef.current?.draw(air.painting, frameOf(room, air, size));
				shown.current = wish;
				canvas.style.visibility = "";
				setPhase("running");
				return;
			}
			if (isStill) hold(room, air);
			const isMoving = paused ? false : room.step(dt, wish, air.clock, reducedMotion ? 0 : air.strength);
			if (!isStill) air.pass(weatherOf(room), dt);
			sceneRef.current?.draw(air.painting, frameOf(room, air, size));
			shown.current = wish;
			isAsleep.current = isStill ? !isMoving : !isMoving && air.isCalm;
			return isAsleep.current ? false : undefined;
		},
		gl: () => sceneRef.current?.gl,
	});

	const hang = (canvas: HTMLCanvasElement) => {
		canvas.className = "absolute inset-0 size-full print:hidden";
		root.current?.replaceChildren(canvas);
		canvasRef.current = canvas;
	};
	const showStill = () => {
		const canvas = document.createElement("canvas");
		hang(canvas);
		stillRef.current = createStill(canvas);
		setPhase("failed");
	};
	const breathe = (x: number, y: number) => {
		const [room, size] = [roomRef.current, sizeRef.current];
		const spot = room && size && !reducedMotion ? room.spotAt(x, y, size) : null;
		if (room && spot) airRef.current?.breathe(spot[0], spot[1], weatherOf(room));
	};
	const actions = useRef({ hang, showStill, breathe });
	useLayoutEffect(() => {
		actions.current = { hang, showStill, breathe };
	});

	useEffect(() => {
		const canvas = document.createElement("canvas");
		canvas.style.visibility = "hidden";
		actions.current.hang(canvas);
		loop.start();
		const onLost = (event: Event) => {
			event.preventDefault();
			actions.current.showStill();
			loop.paint();
		};
		const onRestored = () => setEpoch((times) => times + 1);
		canvas.addEventListener("webglcontextlost", onLost);
		canvas.addEventListener("webglcontextrestored", onRestored);
		return () => {
			canvas.removeEventListener("webglcontextlost", onLost);
			canvas.removeEventListener("webglcontextrestored", onRestored);
			sceneRef.current?.dispose();
			canvasRef.current?.remove();
			canvasRef.current = sceneRef.current = stillRef.current = null;
			setPhase("compiling");
		};
	}, [epoch, loop]);

	useLayoutEffect(() => {
		airRef.current?.wake();
		loop.paint();
	}, [grain, wish, paused, reducedMotion, loop]);

	useEffect(() => {
		if (!awake || reducedMotion) return;
		const rouse = () => {
			airRef.current?.wake();
			if (!isAsleep.current) return;
			isAsleep.current = false;
			loop.start();
		};
		rouse();
		const signs = ["pointermove", "pointerdown", "keydown", "scroll"] as const;
		for (const sign of signs) window.addEventListener(sign, rouse, { passive: true, capture: true });
		return () => {
			for (const sign of signs) window.removeEventListener(sign, rouse, { capture: true });
		};
	}, [awake, reducedMotion, loop]);

	useEffect(() => {
		const host = root.current;
		if (!awake || !host) return;
		let press = NO_PRESS;
		const placeOf = ({ clientX, clientY }: PointerEvent) => {
			const { left, top, width, height } = host.getBoundingClientRect();
			return { x: ((clientX - left) / width) * 2 - 1, y: 1 - ((clientY - top) / height) * 2 };
		};
		const letGo = (event: PointerEvent | null) => {
			if (press.id === -1 || (event && event.pointerId !== press.id)) return;
			const { isDrag, lastX, lastY } = press;
			press = NO_PRESS;
			if (!event) roomRef.current?.stay();
			else if (event.type === "pointercancel") roomRef.current?.undo();
			else {
				roomRef.current?.release(event.type === "pointerup" && !reducedMotion);
				const isTap = !isDrag && Math.hypot(event.clientX - lastX, event.clientY - lastY) < STEADY_HAND * 2;
				const { x, y } = placeOf(event);
				if (isTap && event.type === "pointerup") actions.current.breathe(x, y);
			}
			loop.start();
		};
		const onDown = (event: PointerEvent) => {
			if (!event.isPrimary || event.button !== 0) return;
			letGo(null);
			host.setPointerCapture(event.pointerId);
			press = { id: event.pointerId, lastX: event.clientX, lastY: event.clientY, isMouse: event.pointerType === "mouse", isDrag: false };
			roomRef.current?.grab();
		};
		const onDrag = (event: PointerEvent) => {
			if (event.pointerId !== press.id) return;
			if (!(event.buttons & 1)) return letGo(event);
			const right = event.clientX - press.lastX;
			const down = event.clientY - press.lastY;
			let counts = 1;
			if (!press.isDrag) {
				const far = press.isMouse ? Math.hypot(right, down) : Math.abs(right);
				if (far < STEADY_HAND || (!press.isMouse && Math.abs(down) > far)) return;
				counts = 1 - STEADY_HAND / far;
			}
			roomRef.current?.pull((right * counts) / host.clientHeight, press.isMouse ? (down * counts) / host.clientHeight : 0);
			press = { ...press, isDrag: true, lastX: event.clientX, lastY: event.clientY };
			loop.start();
		};
		const onMove = (event: PointerEvent) => {
			if (reducedMotion || event.pointerType !== "mouse" || press.id !== -1) return;
			const { x, y } = placeOf(event);
			if (Math.abs(x) > 1 || Math.abs(y) > 1) return;
			roomRef.current?.carry(x, y);
			loop.start();
		};
		host.addEventListener("pointerdown", onDown);
		host.addEventListener("pointermove", onDrag);
		host.addEventListener("pointerup", letGo);
		host.addEventListener("pointercancel", letGo);
		host.addEventListener("lostpointercapture", letGo);
		window.addEventListener("pointermove", onMove, { passive: true });
		return () => {
			letGo(null);
			host.removeEventListener("pointerdown", onDown);
			host.removeEventListener("pointermove", onDrag);
			host.removeEventListener("pointerup", letGo);
			host.removeEventListener("pointercancel", letGo);
			host.removeEventListener("lostpointercapture", letGo);
			window.removeEventListener("pointermove", onMove);
		};
	}, [awake, reducedMotion, loop]);

	return <div ref={root} aria-hidden className={`touch-pan-y overflow-hidden bg-[#0c0a09] select-none [-webkit-touch-callout:none] [:where(&)]:relative [:where(&)]:h-full [:where(&)]:w-full print:bg-white! ${className ?? ""}`} />;
}
