"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useAnimationLoop } from "@/hooks/use-animation-loop";
import { isNight, readColor, tintOf, toCss, within, type Look } from "./dapple-look";
import { createScene, type Air, type Scene, type Wall } from "./dapple-scene";
import { createDawn, createMoon, createSun } from "./dapple-sky";
import { createStill, type Still } from "./dapple-still";
import { marginFor, plotFor, type Foliage, type Kind, type Quiet, type Tree } from "./dapple-tree";
import { createWind, type Spot } from "./dapple-wind";

export interface DappleProps {
	sunSize?: number;
	density?: number;
	foliage?: Foliage;
	branch?: "start" | "end" | "none";
	quiet?: Quiet;
	clearing?: number;
	wind?: number;
	eclipse?: number;
	eclipseOnPress?: boolean;
	onEclipseChange?: (isCovered: boolean) => void;
	relief?: number;
	litColor?: string;
	shadeColor?: string;
	seed?: number;
	paused?: boolean;
	reducedMotion?: boolean;
	className?: string;
}

const USUAL = { sunSize: 28, density: 0.55, clearing: 0.5, wind: 1, eclipse: 0, relief: 1, litColor: "#fbf0dd", shadeColor: "#9ea8b6", seed: 12 };
const MOST_PIXELS = 3_700_000;
const HOLD_TIME = 220;
const SLOP = 10;
const MENU_TIME = 500;
const TAKES_THE_PRESS = "a, button, label, summary, [role=button], [data-no-press]";
const NOT_THE_WALL =
	"input, textarea, select, img, video, canvas, svg, progress, meter, dialog, [role=slider], [role=menu], [role=listbox], [role=dialog], [draggable=true], [contenteditable]";
const NO_PRESS = { id: -1, x: 0, y: 0, isFinger: false, isHeld: false, leads: false };

const mirrored = (quiet: Quiet) => (quiet === "start" ? "end" : quiet === "end" ? "start" : quiet);
const oneOf = <T extends string>(value: T, choices: readonly T[]) => (choices.includes(value) ? value : choices[0]);

const holdsText = ({ childNodes }: Element) => Array.from(childNodes).some((node) => node.nodeType === Node.TEXT_NODE && node.nodeValue?.trim());
const paints = (layer: Element) =>
	["", "::before", "::after"].some((part) => {
		const { content, visibility, opacity, backgroundColor, backgroundImage, backdropFilter = "none" } = getComputedStyle(layer, part);
		const isClear = /^transparent$|^rgba.*, 0\)$|\/ 0\)$/.test(backgroundColor) && backgroundImage === "none" && backdropFilter === "none";
		return !isClear && content !== "none" && visibility === "visible" && opacity !== "0";
	});
const isPanel = (layer: Element, { clientX, clientY }: PointerEvent, wall: Element) => {
	const over = layer.getBoundingClientRect();
	const under = wall.getBoundingClientRect();
	const isHit = clientX >= over.left && clientX <= over.right && clientY >= over.top && clientY <= over.bottom;
	const isScrim = over.left < under.left + 1 && over.top < under.top + 1 && over.right > under.right - 1 && over.bottom > under.bottom - 1;
	return isHit && !isScrim && paints(layer);
};
const isInSight = ({ clientX, clientY }: PointerEvent, wall: Element) =>
	getComputedStyle(wall).pointerEvents === "none" || (wall.getRootNode() as Document | ShadowRoot).elementsFromPoint(clientX, clientY).some((layer) => wall.contains(layer));
const isBareWall = (event: PointerEvent, wall: Element | null) => {
	const path = event.composedPath().filter((layer): layer is Element => layer instanceof Element);
	const [target] = path;
	if (!wall || !target || path.some((layer) => layer.matches(TAKES_THE_PRESS))) return false;
	if (wall.contains(target)) return true;
	if (event.defaultPrevented || holdsText(target) || !isInSight(event, wall)) return false;
	const above = path.slice(0, path.findIndex((layer) => layer.contains(wall)));
	return !above.some((layer) => layer.matches(NOT_THE_WALL) || [layer, ...layer.children].some((one) => isPanel(one, event, wall)));
};

export default function Dapple({
	sunSize = USUAL.sunSize,
	density = USUAL.density,
	foliage = "birch",
	branch = "end",
	quiet = "start",
	clearing = USUAL.clearing,
	wind = USUAL.wind,
	eclipse = USUAL.eclipse,
	eclipseOnPress = true,
	onEclipseChange,
	relief = USUAL.relief,
	litColor = USUAL.litColor,
	shadeColor = USUAL.shadeColor,
	seed = USUAL.seed,
	paused = false,
	reducedMotion = false,
	className,
}: DappleProps) {
	const root = useRef<HTMLDivElement>(null);
	const canvasRef = useRef<HTMLCanvasElement | null>(null);
	const sceneRef = useRef<Scene | null>(null);
	const stillRef = useRef<Still | null>(null);
	const wallRef = useRef<Wall | null>(null);
	const treeRef = useRef<Tree | null>(null);
	const isAsleep = useRef(false);
	const isMirrored = useRef(false);
	const [air] = useState<Air>(() => ({ sun: createSun(), moon: createMoon(), wind: createWind(), dawn: createDawn() }));
	const [phase, setPhase] = useState<"compiling" | "running" | "failed">("compiling");
	const [epoch, setEpoch] = useState(0);
	const awake = phase === "running" && !paused;
	const breeze = within(wind, 0, 3, USUAL.wind);
	const moonAt = within(eclipse, 0, 1, USUAL.eclipse);
	const isTurned = branch === "start";

	const look = useMemo<Look>(() => {
		const lit = readColor(litColor, USUAL.litColor);
		return { lit, shade: readColor(shadeColor, USUAL.shadeColor), tint: tintOf(lit), relief: within(relief, 0, 3, USUAL.relief) };
	}, [litColor, shadeColor, relief]);
	const isDark = isNight(look.shade);
	const kind = useMemo<Kind>(() => {
		const calm = oneOf(quiet, ["start", "end", "top", "bottom", "center", "none"]);
		const closed = within(clearing, 0, 1, USUAL.clearing);
		const radius = within(sunSize, 12, 120, USUAL.sunSize);
		return {
			sunSize: radius,
			margin: marginFor(radius),
			density: within(density, 0, 1, USUAL.density),
			foliage: oneOf(foliage, ["birch", "olive", "bamboo"]),
			hasBranch: branch !== "none",
			quiet: isTurned ? mirrored(calm) : calm,
			clearing: isDark ? closed * (2 - closed) : closed,
			isNight: isDark,
			seed: Math.round(within(seed, 0, 99999, USUAL.seed)),
		};
	}, [sunSize, density, foliage, branch, isTurned, quiet, clearing, isDark, seed]);
	const mirror = () => {
		const canvas = canvasRef.current;
		if (!canvas) return;
		isMirrored.current = (getComputedStyle(canvas).direction === "rtl") !== isTurned;
		canvas.style.scale = isMirrored.current ? "-1 1" : "none";
	};
	const plant = () => {
		mirror();
		const wall = wallRef.current;
		if (!wall) return;
		const width = plotFor(wall.unitsWide);
		const height = plotFor(wall.unitsHigh);
		const isUpright = wall.width < wall.height * 1.3;
		const now = treeRef.current;
		if (now?.kind === kind && now.width === width && now.height === height && now.isUpright === isUpright) return;
		treeRef.current = { kind, width, height, isUpright };
		air.wind.fit(width, height);
	};

	const passTime = (dt: number) => {
		if (paused) return air.moon.waitAt(moonAt);
		if (reducedMotion) return air.moon.fadeTo(dt, moonAt);
		const isBlowing = air.wind.step(dt, breeze);
		const isCrossing = air.moon.step(dt, moonAt);
		const isRising = air.dawn.rise(dt);
		return isBlowing || isCrossing || isRising;
	};

	const loop = useAnimationLoop({
		target: root,
		halted: phase === "running" && paused,
		haltOffscreen: true,
		dpr: 2,
		onResize: ({ width: widthOnScreen, dpr }) => {
			const { clientWidth: width = 0, clientHeight: height = 0 } = root.current ?? {};
			wallRef.current = null;
			if (width < 2 || height < 2) return;
			const sharp = Math.min(dpr * Math.max(1, widthOnScreen / width), Math.sqrt(MOST_PIXELS / (width * height)));
			const unit = Math.min(1.4, Math.max(0.55, Math.sqrt(width * height) / 960));
			wallRef.current = {
				width,
				height,
				unitsWide: width / unit,
				unitsHigh: height / unit,
				dpr: sharp,
				bufferWidth: Math.max(1, Math.round(width * sharp)),
				bufferHeight: Math.max(1, Math.round(height * sharp)),
			};
			plant();
		},
		onFrame: ({ dt }) => {
			const wall = wallRef.current;
			const tree = treeRef.current;
			const canvas = canvasRef.current;
			if (!wall || !tree || !canvas) return false;
			if (stillRef.current) {
				air.moon.place(moonAt);
				air.sun.aim(air.moon);
				const isDone = stillRef.current.draw(tree, look, air, wall);
				return isDone ? false : undefined;
			}
			if (canvas.style.visibility === "hidden") {
				if (paused || reducedMotion) air.dawn.finish();
				air.moon.place(moonAt);
				air.sun.aim(air.moon);
				const state = sceneRef.current?.prepare(tree, look, air, wall);
				if (state === "failed") showStill();
				if (state !== "ready") return;
				unveil(canvas);
				setPhase("running");
				return;
			}
			const isMoving = passTime(dt);
			air.sun.aim(air.moon);
			sceneRef.current?.draw(tree, look, air, wall, dt === 0 || !isMoving);
			isAsleep.current = !isMoving;
			return isMoving ? undefined : false;
		},
		gl: () => sceneRef.current?.gl,
	});

	const hang = (canvas: HTMLCanvasElement) => {
		canvas.className = "absolute inset-0 size-full print:hidden";
		root.current?.append(canvas);
		canvasRef.current = canvas;
		mirror();
	};
	const unveil = (canvas: HTMLCanvasElement) => {
		canvas.style.visibility = "";
		while (canvas.previousSibling) canvas.previousSibling.remove();
	};
	const showStill = () => {
		const canvas = document.createElement("canvas");
		hang(canvas);
		unveil(canvas);
		sceneRef.current = null;
		stillRef.current = createStill(canvas);
		air.dawn.finish();
		setPhase("failed");
	};
	const actions = useRef({ hang, showStill, onEclipseChange });
	useLayoutEffect(() => {
		actions.current = { hang, showStill, onEclipseChange };
	});

	useEffect(() => {
		let isRestored = false;
		const canvas = document.createElement("canvas");
		canvas.style.visibility = "hidden";
		const scene = createScene(canvas);
		if (scene) {
			actions.current.hang(canvas);
			sceneRef.current = scene;
		} else actions.current.showStill();
		loop.start();
		const onLost = (event: Event) => {
			event.preventDefault();
			actions.current.showStill();
			loop.paint();
		};
		const onRestored = () => {
			isRestored = true;
			setEpoch((times) => times + 1);
		};
		canvas.addEventListener("webglcontextlost", onLost);
		canvas.addEventListener("webglcontextrestored", onRestored);
		return () => {
			canvas.removeEventListener("webglcontextlost", onLost);
			canvas.removeEventListener("webglcontextrestored", onRestored);
			scene?.dispose();
			if (!isRestored) {
				canvasRef.current?.remove();
				air.dawn.restart();
			}
			canvasRef.current = sceneRef.current = stillRef.current = null;
			setPhase("compiling");
		};
	}, [epoch, air, loop]);

	const plantRef = useRef(plant);
	useLayoutEffect(() => {
		plantRef.current = plant;
	});
	useLayoutEffect(() => {
		plantRef.current();
	}, [kind]);
	useLayoutEffect(() => {
		if (paused || reducedMotion) air.dawn.finish();
		if (reducedMotion) air.wind.calmDown();
	}, [paused, reducedMotion, air]);
	useLayoutEffect(() => {
		loop.paint();
	}, [kind, look, breeze, moonAt, paused, reducedMotion, loop]);

	useEffect(() => {
		if (breeze === 0 || !awake || reducedMotion) return;
		const rouse = () => {
			air.wind.wake();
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
	}, [breeze, awake, reducedMotion, air, loop]);

	useEffect(() => {
		if (!awake) return;
		const { wind: leaves, moon } = air;
		let press = NO_PRESS;
		let timer: ReturnType<typeof setTimeout> | undefined;
		let liftedAt = -Infinity;

		const spotOf = ({ clientX, clientY }: PointerEvent): Spot | null => {
			const wall = wallRef.current;
			const tree = treeRef.current;
			const frame = root.current?.getBoundingClientRect();
			if (!wall || !tree || !frame?.width || !frame.height) return null;
			const right = (clientX - frame.left) / frame.width - 0.5;
			const down = (clientY - frame.top) / frame.height - 0.5;
			if (Math.abs(right) > 0.5 || Math.abs(down) > 0.5) return null;
			return { x: tree.width / 2 + (isMirrored.current ? -right : right) * wall.unitsWide, y: tree.height / 2 + down * wall.unitsHigh };
		};
		const puff = (event: PointerEvent) => {
			const spot = spotOf(event);
			if (!spot || reducedMotion) return;
			leaves.puff(spot);
			loop.start();
		};
		const tell = (isCovered: boolean) => queueMicrotask(() => actions.current.onEclipseChange?.(isCovered));
		const callMoon = (event: PointerEvent) => {
			if (press.isFinger) puff(event);
			press = { ...press, isHeld: true };
			moon.hold();
			tell(true);
			loop.start();
		};
		const letGo = (isCancelled: boolean) => {
			if (press.id === -1) return;
			const { isFinger, isHeld } = press;
			press = NO_PRESS;
			clearTimeout(timer);
			if (isCancelled && isFinger) leaves.hush();
			if (isCancelled) moon.takeBack();
			else moon.release();
			if (isHeld) tell(false);
			loop.start();
		};

		const onDown = (event: PointerEvent) => {
			if (!event.isPrimary || event.button !== 0 || !spotOf(event) || !isBareWall(event, root.current)) return;
			letGo(true);
			press = { ...NO_PRESS, id: event.pointerId, x: event.clientX, y: event.clientY, isFinger: event.pointerType !== "mouse" };
			if (!press.isFinger) puff(event);
			if (eclipseOnPress) timer = setTimeout(callMoon, HOLD_TIME, event);
		};
		const onMove = (event: PointerEvent) => {
			if (!event.isPrimary) return;
			if (event.pointerId === press.id) {
				if (!(event.buttons & 1)) return letGo(false);
				const across = Math.abs(event.clientX - press.x);
				const along = Math.abs(event.clientY - press.y);
				if (press.isFinger && !press.isHeld && !press.leads && Math.max(across, along) >= SLOP) {
					clearTimeout(timer);
					press = across > along ? { ...press, leads: true } : NO_PRESS;
				}
			}
			if (reducedMotion || (event.pointerType !== "mouse" && !press.leads)) return;
			const spot = spotOf(event);
			if (!spot) return leaves.lift();
			leaves.sweep(spot);
			loop.start();
		};
		const onUp = (event: PointerEvent) => {
			if (event.pointerId !== press.id) return;
			if (press.isFinger && !press.isHeld && !press.leads) puff(event);
			if (press.isFinger && press.isHeld) liftedAt = event.timeStamp;
			letGo(false);
			if (event.pointerType !== "mouse") leaves.lift();
		};
		const onCancel = (event: PointerEvent) => {
			if (event.pointerId === press.id) letGo(true);
		};
		const onMenu = (event: MouseEvent) => {
			if ((press.isFinger && press.isHeld) || event.timeStamp - liftedAt < MENU_TIME) event.preventDefault();
			else if (!press.isFinger) letGo(true);
		};

		window.addEventListener("pointerdown", onDown, { passive: true });
		window.addEventListener("pointermove", onMove, { passive: true });
		window.addEventListener("pointerup", onUp);
		window.addEventListener("pointercancel", onCancel);
		window.addEventListener("lostpointercapture", onCancel);
		window.addEventListener("contextmenu", onMenu);
		return () => {
			letGo(true);
			leaves.hush();
			window.removeEventListener("pointerdown", onDown);
			window.removeEventListener("pointermove", onMove);
			window.removeEventListener("pointerup", onUp);
			window.removeEventListener("pointercancel", onCancel);
			window.removeEventListener("lostpointercapture", onCancel);
			window.removeEventListener("contextmenu", onMenu);
		};
	}, [awake, eclipseOnPress, reducedMotion, air, loop]);

	return (
		<div
			ref={root}
			aria-hidden
			className={`touch-pan-y overflow-hidden select-none [-webkit-touch-callout:none] [:where(&)]:relative [:where(&)]:h-full [:where(&)]:w-full [&:dir(rtl)]:p-px print:bg-white! ${className ?? ""}`}
			style={{ backgroundColor: toCss(look.shade) }}
		/>
	);
}
