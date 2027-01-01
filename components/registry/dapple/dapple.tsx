"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent as Typed } from "react";
import { useAnimationLoop } from "@/hooks/use-animation-loop";
import { grayOf, inkOn, isNight, readColor, tintOf, toCss, within, type Look } from "./dapple-look";
import { createScene, type Air, type Scene, type Wall } from "./dapple-scene";
import { createDawn, createMoon, createSun } from "./dapple-sky";
import { createStill, type Still } from "./dapple-still";
import { marginFor, plotFor, type Foliage, type Kind, type Quiet, type Tree } from "./dapple-tree";
import { createWind, type Spot } from "./dapple-wind";

export interface DappleProps {
	title?: string;
	subtitle?: string;
	ctaLabel?: string;
	ctaHref?: string;
	onCtaClick?: () => void;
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

const UPRIGHT = "[@container(max-aspect-ratio:13/10)]:justify-end";
const PLACES = {
	start: `items-start justify-center text-start ${UPRIGHT}`,
	end: `items-end justify-center text-end ${UPRIGHT}`,
	top: "items-start justify-start text-start",
	bottom: "items-start justify-end text-start",
	center: "items-center justify-center text-center",
	none: "items-start justify-center text-start",
};
const NO_SPACES = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/u;
const WIDE_LETTERS = /[\u0b80-\u0bff\u0d00-\u0d7f\u1100-\u11ff\u2e80-\u9fff\uac00-\ud7af\uf900-\ufaff\uff00-\uff60]/g;
const TALL_SCRIPT = /[\u0590-\u1dff\u1ea0-\u1eff\u2e80-\uffff]/;
const MARKED_CAPITAL = /\p{Lu}\p{M}/u;

const lettersIn = (text: string) => text.length + 0.8 * (text.match(WIDE_LETTERS)?.length ?? 0) + 0.3 * (text.match(/[\p{Lu}mw]/gu)?.length ?? 0);
const setLines = (text: string) => (TALL_SCRIPT.test(text) ? "leading-[1.28]" : `tracking-[-0.035em] ${MARKED_CAPITAL.test(text.normalize("NFD")) ? "leading-[1.2]" : "leading-[1.06]"}`);
const wordBreaks = (text: string) => `[overflow-wrap:anywhere] ${/\S{14}/.test(text) ? "hyphens-auto [hyphenate-limit-chars:14_5_4]" : ""}`;
const fitTitle = (title: string) => {
	const longest = NO_SPACES.test(title) ? 4 : Math.max(1, ...title.split(/\s+/).map(lettersIn));
	return { "--fit": Math.min(1, Math.sqrt(32 / lettersIn(title))).toFixed(3), "--word": Math.min(21, longest).toFixed(1) } as CSSProperties;
};
const refuseRepeats = (event: Typed) => {
	if (event.repeat && event.key === "Enter") event.preventDefault();
};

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
	title = "Shade for the whole afternoon",
	subtitle = "The Garden keeps seven seats under this tree. Bring the plans.",
	ctaLabel = "Call the moon",
	ctaHref,
	onCtaClick,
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
	const heading = String(title ?? "");
	const line = String(subtitle ?? "");
	const label = String(ctaLabel ?? "");
	const place = oneOf(quiet, ["start", "end", "top", "bottom", "center", "none"]);

	const look = useMemo<Look>(() => {
		const lit = readColor(litColor, USUAL.litColor);
		return { lit, shade: readColor(shadeColor, USUAL.shadeColor), tint: tintOf(lit), relief: within(relief, 0, 3, USUAL.relief) };
	}, [litColor, shadeColor, relief]);
	const isDark = isNight(look.shade);
	const kind = useMemo<Kind>(() => {
		const closed = within(clearing, 0, 1, USUAL.clearing);
		const radius = within(sunSize, 12, 120, USUAL.sunSize);
		return {
			sunSize: radius,
			margin: marginFor(radius),
			density: within(density, 0, 1, USUAL.density),
			foliage: oneOf(foliage, ["birch", "olive", "bamboo"]),
			hasBranch: branch !== "none",
			quiet: isTurned ? mirrored(place) : place,
			clearing: isDark ? closed * (2 - closed) : closed,
			isNight: isDark,
			seed: Math.round(within(seed, 0, 99999, USUAL.seed)),
		};
	}, [sunSize, density, foliage, branch, isTurned, place, clearing, isDark, seed]);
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

	const ink = inkOn(look.shade);
	const Action = ctaHref ? "a" : "button";
	const callOver = () => {
		if (awake) {
			air.moon.cross();
			loop.start();
		}
		onCtaClick?.();
	};

	return (
		<div
			className={`touch-pan-y overflow-hidden select-none [-webkit-touch-callout:none] [contain:size] [contain-intrinsic-height:32rem] [:where(&)]:relative [:where(&)]:h-full [:where(&)]:w-full print:bg-white! print:text-black! ${className ?? ""}`}
			style={{ backgroundColor: toCss(look.shade), color: ink }}
		>
			<div ref={root} aria-hidden className="absolute inset-0 [&:dir(rtl)]:p-px" />
			<div className="pointer-events-none absolute inset-0 z-10 [container-type:size]">
				<div
					className={`absolute inset-0 flex flex-col p-[clamp(1.25rem,min(5.5cqi,9cqh),8rem)] [--column:46cqi] [@container(max-aspect-ratio:13/10)]:[--column:calc(100cqi-2.5rem)] ${PLACES[place]}`}
				>
					{heading ? (
						<h1
							className={`max-w-(--column) font-[family-name:var(--font-title,ui-sans-serif,system-ui,sans-serif)] text-[min(var(--column)*1.7/var(--word),var(--fit)*clamp(min(2rem,10cqh),min(5.2cqi,10.5cqh),7rem))] font-medium text-balance [@container(max-aspect-ratio:13/10)]:text-[min(var(--column)*1.7/var(--word),var(--fit)*clamp(min(2rem,10cqh),min(11cqi,8cqh),7rem))] ${setLines(heading)} ${wordBreaks(heading)}`}
							style={fitTitle(heading)}
						>
							{heading.split("\n").map((words, i) => (
								<span key={i} className="block">
									{`${words} `}
								</span>
							))}
						</h1>
					) : null}
					{line ? (
						<p className={`mt-[1.1em] max-w-[min(var(--column),24em)] text-[clamp(min(0.9375rem,5cqh),min(1.45cqi,2.7cqh),1.75rem)] leading-normal text-pretty first:mt-0 ${wordBreaks(line)}`}>{line}</p>
					) : null}
					{label ? (
						<Action
							{...(ctaHref ? { href: ctaHref } : { type: "button" as const })}
							onKeyDown={refuseRepeats}
							onClick={callOver}
							className={`pointer-events-auto mt-[clamp(min(1rem,4cqh),3.6cqh,2.5rem)] flex min-h-12 max-w-full cursor-pointer items-center rounded-full px-[1.6em] py-[0.6em] text-center text-[clamp(min(0.9375rem,5cqh),min(1.3cqi,2.4cqh),1.5rem)] leading-tight font-medium outline-offset-4 first:mt-0 hover:brightness-105 focus-visible:outline-2 active:translate-y-px forced-colors:-outline-offset-4 print:bg-transparent! print:text-black! ${wordBreaks(label)}`}
							style={{ backgroundColor: toCss(look.lit), color: inkOn(look.lit, grayOf(look.lit) < 0.2), outlineColor: ink }}
						>
							{label}
						</Action>
					) : null}
				</div>
			</div>
		</div>
	);
}
