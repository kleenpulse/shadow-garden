"use client";

import {
	useEffect,
	useId,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
	type CSSProperties,
	type FocusEvent,
	type KeyboardEvent,
	type MouseEvent,
	type PointerEvent,
	type RefObject,
} from "react";
import { useAnimationLoop, type AnimationLoopHandle, type Metrics } from "@/hooks/use-animation-loop";
import { cn } from "@/lib/utils";
import { createEngine, createLook, develop, litFloor, shadedFloor, toLinear, type Engine } from "./topple-engine";
import {
	aimCamera,
	clamp,
	createCamera,
	hangWindow,
	layOut,
	MOST,
	projectCorner,
	reachOf,
	searchAgain,
	spot,
	unitsPerPixel,
	type Box,
	type Camera,
	type Plan,
} from "./topple-layout";
import {
	createStage,
	endAtOnce,
	gaze,
	holdStill,
	isIdle,
	isUnderWay,
	lookHome,
	nodAlong,
	pick,
	play,
	pressAt,
	reachTo,
	rehearse,
	rockFirst,
	showDown,
	standUp,
	strike,
	turnBy,
	weigh,
	type Knock,
	type Stage,
} from "./topple-run";
import { drawStill, type Shape } from "./topple-still";

export interface ToppleProps {
	title?: string;
	subtitle?: string;
	ctaLabel?: string;
	ctaHref?: string;
	onCtaClick?: () => void;
	onLand?: () => void;
	knock?: Knock;
	sceneLabel?: string;
	count?: number;
	tallest?: number;
	spacing?: number;
	realHeight?: number;
	first?: string;
	middle?: string;
	last?: string;
	bone?: string;
	floor?: string;
	sunAngle?: number;
	shadowSoftness?: number;
	gloss?: number;
	windowLight?: boolean;
	paused?: boolean;
	reducedMotion?: boolean;
	className?: string;
}

interface Scene {
	stage: Stage;
	camera: Camera;
	plan: Plan;
	panes: Float32Array | null;
	key: string;
	placed: boolean;
	rehearsed: boolean;
	dirty: boolean;
	still: number;
}

interface Press {
	id: number;
	x: number;
	y: number;
	time: number;
	yaw: number;
	onBlock: boolean;
	moved: boolean;
}

interface Drawing {
	width: number;
	height: number;
	shapes: Shape[];
}

type Phase = "compiling" | "running" | "failed";
type Timer = ReturnType<typeof setTimeout>;

const COLORS = { first: "#f4b73e", middle: "#1b8f70", last: "#164a6e", bone: "#f8f1e2", floor: "#ece6dc" };
const SOFT_INKS = ["#241f1b", "#f8f1e4"];
const FULL_INKS = ["#000000", "#ffffff"];
const PLUNGE = { duration: 460, hits: 0.2 };
const CLICK_SLOP = 6;
const FINGER_INTENT = { turns: 10, sweeps: 18 };
const LINK_WAITS = 1400;
const LEAVES = ["beforeunload", "pagehide", "hashchange"];
const SHARPENS_AFTER = 0.6;
const GREETS = { every: 12_000, after: 350 };
const POOL = [0.13, 0.32, 0.5, 0.68, 0.84, 1];
const SOFT_EDGE = [
	{ spread: 0.2, shade: 15 },
	{ spread: 0.14, shade: 18 },
	{ spread: 0.08, shade: 22 },
	{ spread: 0.02, shade: 28 },
	{ spread: -0.04, shade: 38 },
	{ spread: -0.1, shade: 62 },
];

const HEX = /^#([\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/i;
const TALL_SCRIPT = /[\u0590-\u1dff\u1ea0-\u1eff\u2e80-\uffff]/;
const HANGS_BELOW = /[gjpqy\u00a1\u00bf\u00fe\u014a\u014b\u0323-\u0328\u0370-\u058f]/;
const RISES_ABOVE = /(?![\u0370-\u03ff]\u0301)\p{Lu}[\u0323-\u0328]*[\u0300-\u0314]/u;
const BREAKS_ANYWHERE = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/u;
const LETTERS: [RegExp, number][] = [
	[/[\u2e80-\uffff]/, 1.06],
	[/[mwMW]/, 0.98],
	[/\p{Lu}/u, 0.76],
	[/[ijl.,:;'!|]/, 0.32],
	[/[frt]/, 0.46],
	[/./, 0.64],
];

const textOf = (value: unknown) => String(value ?? "");
const numberOr = (value: number, fallback: number) => (Number.isFinite(value) ? value : fallback);

function toHex(color: string, fallback: string) {
	const digits = HEX.exec(textOf(color).trim())?.[1];
	if (!digits) console.warn(`Topple needs a hex color, not "${color}". It uses ${fallback}.`);
	const full = digits ?? fallback.slice(1);
	return `#${(full.length < 5 ? full.replace(/./g, "$&$&") : full).slice(0, 6)}`;
}

function inksOn(floor: string) {
	const [red, green, blue] = toLinear(floor);
	const light = 0.2126 * red + 0.7152 * green + 0.0722 * blue;
	const black = (light * 1.12 + 0.05) / 0.05;
	const white = 1.05 / (Math.min(light * 1.23, 1) + 0.05);
	const contrast = Math.max(black, white);
	const [dark, pale] = contrast > 7 ? SOFT_INKS : FULL_INKS;
	return { contrast, ...(black > white ? { ink: dark, paper: pale } : { ink: pale, paper: dark }) };
}

const roomOf = (floor: string) =>
	`radial-gradient(88% 75% at 42.5% 44%, ${POOL.map((at) => `${litFloor(floor, at)} ${at * 100}%`).join(", ")})`;

const widthOf = (text: string) =>
	[...text].reduce((sum, letter) => sum + (LETTERS.find(([kind]) => kind.test(letter))?.[1] ?? 0), 0);

const narrowest = (word: string) => (BREAKS_ANYWHERE.test(word) ? Math.min(widthOf(word), 4.3) : widthOf(word));

const fitOf = (title: string) =>
	({
		"--fit": Math.min(1, Math.sqrt(10.4 / Math.max(1, widthOf(title)))).toFixed(3),
		"--longest": Math.max(1, ...title.split(/\s+/).map(narrowest)).toFixed(2),
	}) as CSSProperties;

const wrapOf = (text: string) =>
	cn("[overflow-wrap:anywhere]", /\S{14}/.test(text) && "hyphens-auto [hyphenate-limit-chars:14_5_4]");

const boxOf = (element: HTMLElement | null): Box | null =>
	element && element.offsetWidth
		? {
				left: element.offsetLeft,
				top: element.offsetTop,
				right: element.offsetLeft + element.offsetWidth,
				bottom: element.offsetTop + element.offsetHeight,
			}
		: null;

const callOf = (copy: HTMLElement | null) => copy?.querySelector<HTMLElement>("[data-call]") ?? null;

function wordsOf(copy: HTMLElement | null, mirrored: boolean): Box | null {
	const box = boxOf(copy);
	if (!copy || !box) return null;
	const lines = [...copy.querySelectorAll<HTMLElement>("[data-line]")];
	const width = Math.max(0, ...lines.map((line) => line.offsetWidth));
	if (!width) return box;
	return mirrored ? { ...box, left: box.right - width } : { ...box, right: box.left + width };
}

const slackOf = (event: PointerEvent, camera: Camera) =>
	(event.pointerType === "mouse" ? 5 : 22) * unitsPerPixel(camera);

const opensElsewhere = (event: MouseEvent) => event.metaKey || event.ctrlKey || event.shiftKey || event.altKey;

function hop(copy: HTMLElement, { height, mirrored }: Camera) {
	const tilt = mirrored ? 1 : -1;
	const jump = Math.max(8, height * 0.016);
	copy.querySelectorAll<HTMLElement>("[data-slab]").forEach((slab, i) => {
		slab.animate(
			[
				{ transform: "none", easing: "cubic-bezier(0.2,0.7,0.4,1)" },
				{ transform: `translateY(${-jump}px) rotate(${tilt}deg)`, easing: "cubic-bezier(0.5,0,0.8,0.5)", offset: 0.3 },
				{ transform: "none", easing: "cubic-bezier(0.2,0.7,0.4,1)", offset: 0.62 },
				{ transform: `translateY(${jump * -0.24}px)`, easing: "cubic-bezier(0.5,0,0.8,0.5)", offset: 0.8 },
				{ transform: "none" },
			],
			{ duration: 500, delay: 30 + i * 36 },
		);
	});
}

function plunge(button: HTMLElement | null, { stage, camera }: Scene) {
	const box = boxOf(button);
	const face = button?.firstElementChild;
	if (!box || !face) return 0;
	projectCorner(stage.run, camera, 0, 0, 0.4, -1);
	const gap = camera.mirrored ? spot[0] - box.left : spot[0] - box.right;
	if (Math.abs(spot[1] - box.bottom) > 44) return 0;
	const isPlunging = face.getAnimations().some(({ id }) => id === "plunge");
	if (isPlunging) return 0;
	face.animate(
		[
			{ translate: "0", easing: "cubic-bezier(0.5,0,0.9,0.6)" },
			{ translate: `${gap}px`, offset: PLUNGE.hits, easing: "cubic-bezier(0.3,0.6,0.3,1)" },
			{ translate: `${gap * -0.12}px`, offset: 0.7, easing: "ease-in-out" },
			{ translate: "0" },
		],
		{ duration: PLUNGE.duration, id: "plunge" },
	);
	return (PLUNGE.duration * PLUNGE.hits) / 1000;
}

function useLanding(onLand?: () => void) {
	const latest = useRef(onLand);
	const watch = useRef<Timer>(undefined);
	useLayoutEffect(() => {
		latest.current = onLand;
	});

	const landing = useMemo(() => {
		const forget = () => {
			clearInterval(watch.current);
			watch.current = undefined;
		};
		const settle = () => {
			if (watch.current === undefined) return;
			forget();
			queueMicrotask(() => latest.current?.());
		};
		const expect = (loop: AnimationLoopHandle) => {
			forget();
			watch.current = setInterval(() => {
				if (!loop.running) settle();
			}, 400);
		};
		return { expect, forget, settle };
	}, []);
	useEffect(() => landing.forget, [landing]);
	return landing;
}

function useLateLink() {
	const opens = useRef<Timer>(undefined);
	const link = useMemo(() => {
		const forget = () => {
			clearTimeout(opens.current);
			opens.current = undefined;
			for (const event of LEAVES) window.removeEventListener(event, forget);
		};
		const openSoon = (href: string) => {
			const { pathname } = window.location;
			opens.current = setTimeout(() => {
				forget();
				if (window.location.pathname === pathname) window.location.assign(href);
			}, LINK_WAITS);
			for (const event of LEAVES) window.addEventListener(event, forget);
		};
		return { forget, openSoon, isWaiting: () => opens.current !== undefined };
	}, []);
	useEffect(() => link.forget, [link]);
	return link;
}

function useGreetings(place: RefObject<HTMLElement | null>, isOn: boolean, isOver: RefObject<boolean>, greet: () => void) {
	const latest = useRef(greet);
	useLayoutEffect(() => {
		latest.current = greet;
	});
	useEffect(() => {
		if (!isOn || !place.current) return;
		let isSeen = true;
		let soon: Timer;
		const watch = new IntersectionObserver((entries) => {
			const isBack = entries[entries.length - 1].isIntersecting;
			clearTimeout(soon);
			if (isBack && !isSeen) soon = setTimeout(() => latest.current(), GREETS.after);
			isSeen = isBack;
		});
		watch.observe(place.current);
		const often = setInterval(() => {
			if (isOver.current) clearInterval(often);
			else if (isSeen && !document.hidden) latest.current();
		}, GREETS.every);
		return () => {
			watch.disconnect();
			clearTimeout(soon);
			clearInterval(often);
		};
	}, [place, isOn, isOver]);
}

function Still({ width, height, shapes }: Drawing) {
	const blur = useId();
	return (
		<svg className="absolute inset-0 size-full" viewBox={`0 0 ${width} ${height}`}>
			<filter id={blur} x="-10%" y="-10%" width="120%" height="120%">
				<feGaussianBlur stdDeviation={height * 0.006} />
			</filter>
			<g filter={`url(#${blur})`} opacity={0.9}>
				{shapes.map(({ path, fill, shadow }, i) => (shadow ? <path key={i} d={path} fill={fill} fillRule="evenodd" /> : null))}
			</g>
			{shapes.map(({ path, fill, shadow }, i) => (shadow ? null : <path key={i} d={path} fill={fill} />))}
		</svg>
	);
}

interface CallProps {
	label: string;
	href?: string;
	ink: string;
	colors: CSSProperties;
	still: boolean;
	onPress: () => void;
	onLean: () => void;
	onClick: (event: MouseEvent) => void;
}

function Call({ label, href, ink, colors, still, onPress, onLean, onClick }: CallProps) {
	const pressedByMouse = useRef(false);
	const call = {
		"data-call": true,
		"data-line": true,
		"data-slab": true,
		onPointerEnter: (event: PointerEvent) => {
			if (event.pointerType === "mouse") onLean();
		},
		onFocus: (event: FocusEvent) => {
			if (event.currentTarget.matches(":focus-visible")) onLean();
		},
		onPointerDown: (event: PointerEvent) => {
			pressedByMouse.current = event.pointerType === "mouse" && event.button === 0 && !event.ctrlKey;
			if (pressedByMouse.current) onPress();
		},
		onKeyDown: (event: KeyboardEvent) => {
			if (event.repeat && event.key === "Enter") event.preventDefault();
		},
		onClick: (event: MouseEvent) => {
			const byKeyboard = event.detail === 0;
			if (byKeyboard || !pressedByMouse.current) onPress();
			onClick(event);
		},
		className:
			"group/call pointer-events-auto mt-[max(20px,var(--u)*2.4)] block w-fit max-w-full cursor-pointer rounded-[max(9px,var(--u)*0.8)] text-start focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-current forced-color-adjust-none print:transform-none!",
		style: { color: ink },
		children: (
			<span
				className={cn(
					"relative block text-[clamp(0.9375rem,var(--u)*1.35,2rem)] leading-tight font-bold tracking-[-0.01em] forced-color-adjust-auto [--corner:max(9px,var(--u)*0.8)]",
					!still &&
						"transition-[translate] duration-300 ease-[cubic-bezier(0.2,0.8,0.3,1)] group-hover/call:translate-x-[calc(var(--side)*3px)] group-active/call:translate-x-[calc(var(--side)*-4px)] group-active/call:duration-100",
				)}
				style={colors}
			>
				<span aria-hidden className="absolute inset-0 translate-x-[calc(var(--side)*var(--away-x))] translate-y-(--away-y) forced-colors:hidden print:hidden">
					{SOFT_EDGE.map(({ spread, shade }) => (
						<span
							key={spread}
							className="absolute rounded-(--corner)"
							style={{ inset: `${-spread}em`, backgroundColor: `color-mix(in srgb, var(--shade) ${shade}%, transparent)` }}
						/>
					))}
				</span>
				<span aria-hidden className="absolute inset-x-0 top-[0.38em] -bottom-[0.38em] rounded-(--corner) bg-[rgb(40_36_48_/_0.25)] forced-colors:hidden print:hidden" />
				<span aria-hidden className="absolute inset-x-0 top-[0.28em] -bottom-[0.28em] rounded-(--corner) bg-(--edge) forced-colors:hidden print:hidden" />
				<span
					className={cn(
						"relative flex min-h-11 items-center rounded-(--corner) bg-(--face) px-[max(20px,var(--u)*2)] py-[max(11px,var(--u)*1.05)] text-(--label) print:bg-white! print:px-0! print:text-black!",
						wrapOf(label),
					)}
				>
					{label}
				</span>
			</span>
		),
	};
	return href ? <a href={href} {...call} /> : <button type="button" {...call} />;
}

export default function Topple({
	title = "Start\nsmall.",
	subtitle = "One push is enough.\nThe Garden began with less.",
	ctaLabel = "Give it a push",
	ctaHref,
	onCtaClick,
	onLand,
	knock = "press",
	sceneLabel = `A run of dominoes. Look around with the arrow keys${knock === "none" ? "." : ", press Enter to push the first one."}`,
	count = 28,
	tallest = 16,
	spacing = 0.45,
	realHeight = 0.8,
	first = COLORS.first,
	middle = COLORS.middle,
	last = COLORS.last,
	bone = COLORS.bone,
	floor = COLORS.floor,
	sunAngle = 24,
	shadowSoftness = 0.05,
	gloss = 0.85,
	windowLight = true,
	paused = false,
	reducedMotion = false,
	className,
}: ToppleProps) {
	const root = useRef<HTMLDivElement>(null);
	const gauge = useRef<HTMLDivElement>(null);
	const film = useRef<HTMLDivElement>(null);
	const copy = useRef<HTMLDivElement>(null);
	const canvasRef = useRef<HTMLCanvasElement | null>(null);
	const engine = useRef<Engine | null | undefined>(undefined);
	const size = useRef<Metrics | null>(null);
	const scene = useRef<Scene | null>(null);
	const press = useRef<Press | null>(null);
	const searching = useRef<Timer>(undefined);
	const fading = useRef<Timer>(undefined);
	const wasReduced = useRef(reducedMotion);
	const wasPushed = useRef(false);
	const framesSeen = useRef(0);
	const landing = useLanding(onLand);
	const link = useLateLink();
	const [phase, setPhase] = useState<Phase>("compiling");
	const [still, setStill] = useState<Drawing | null>(null);
	const [epoch, setEpoch] = useState(0);
	const awake = phase === "running" && !paused;

	const blocks = Math.round(clamp(numberOr(count, 28), 5, MOST));
	const colors = useMemo(
		() => ({
			first: toHex(first, COLORS.first),
			middle: toHex(middle, COLORS.middle),
			last: toHex(last, COLORS.last),
			bone: toHex(bone, COLORS.bone),
			floor: toHex(floor, COLORS.floor),
		}),
		[first, middle, last, bone, floor],
	);
	const look = useMemo(
		() => createLook(colors, blocks, numberOr(tallest, 16), numberOr(sunAngle, 24), numberOr(shadowSoftness, 0.05), numberOr(gloss, 0.85)),
		[colors, blocks, tallest, sunAngle, shadowSoftness, gloss],
	);

	const arrange = ({ clientWidth: width, clientHeight: height }: HTMLDivElement, mirrored: boolean) => {
		const words = wordsOf(copy.current, mirrored);
		const plan: Plan = { words, button: boxOf(callOf(copy.current)), tallest: numberOr(tallest, 16), spacing: numberOr(spacing, 0.45) };
		const key = JSON.stringify([width, height, mirrored, blocks, plan]);
		const was = scene.current;
		if (was?.key === key) return was;
		const resized = was !== null && (was.camera.width !== width || was.camera.height !== height);
		const stage = was?.stage.run.count === blocks ? was.stage : createStage(blocks);
		clearTimeout(searching.current);
		if (was) searching.current = setTimeout(() => loop.resize(), 120);
		if (!resized) searchAgain(stage.run);
		return {
			stage,
			camera: createCamera(width, height, mirrored),
			plan,
			panes: null,
			key: resized ? "" : key,
			placed: false,
			rehearsed: was?.rehearsed || !words,
			dirty: true,
			still: 0,
		};
	};

	const placeBlocks = (it: Scene, rounds: number) => {
		const { stage, camera, plan } = it;
		const { run, yaw, tilt } = stage;
		it.placed = layOut(run, camera, plan, rounds);
		it.panes = windowLight ? hangWindow(run, camera, plan, look.sun) : null;
		it.dirty = true;
		weigh(run, numberOr(realHeight, 0.8));
		if (!it.placed) return;
		camera.pivot = [run.x[0], run.z[0]];
		yaw.low = reachOf(run, camera, plan, -0.15, 0);
		yaw.high = reachOf(run, camera, plan, 0.15, 0);
		tilt.low = reachOf(run, camera, plan, 0, -0.1);
		tilt.high = reachOf(run, camera, plan, 0, 0.1);
		aimCamera(camera, yaw.at, tilt.at, stage.dip.at);
	};

	const prepare = (it: Scene) => {
		if (!it.rehearsed && (reducedMotion || paused)) {
			standUp(it.stage);
			it.rehearsed = true;
		}
		const until = performance.now() + 8;
		while (performance.now() < until) {
			if (!it.placed) placeBlocks(it, 1);
			else if (!it.rehearsed) it.rehearsed = rehearse(it.stage, 4);
			else return true;
		}
		return false;
	};

	const fallBack = (it: Scene, canvas: HTMLCanvasElement) => {
		const { stage, camera } = it;
		engine.current?.dispose();
		engine.current = null;
		canvas.style.transition = "none";
		canvas.style.opacity = "0";
		placeBlocks(it, Infinity);
		setPhase("failed");
		setStill({ width: camera.width, height: camera.height, shapes: drawStill(stage.run, camera, look, it.panes) });
	};

	const loop = useAnimationLoop({
		target: gauge,
		resizesWith: copy,
		halted: phase !== "compiling" && paused,
		haltOffscreen: true,
		dpr: 2,
		onResize: ({ dpr }) => {
			const box = root.current;
			if (!box || box.clientWidth < 2 || box.clientHeight < 2) return;
			const { clientWidth: width, clientHeight: height } = box;
			size.current = { width, height, dpr, bufferWidth: Math.round(width * dpr), bufferHeight: Math.round(height * dpr) };
			engine.current?.resize(size.current);
			const mirrored = getComputedStyle(box).direction === "rtl";
			box.style.setProperty("--side", mirrored ? "-1" : "1");
			scene.current = arrange(box, mirrored);
			placeBlocks(scene.current, phase === "compiling" ? 0 : Infinity);
		},
		onFrame: ({ dt }) => {
			const it = scene.current;
			const canvas = canvasRef.current;
			if (!it || !canvas || !size.current) return false;
			if (engine.current === undefined) {
				if (framesSeen.current++ > 1) engine.current = createEngine(canvas, size.current);
				return;
			}
			const gpu = engine.current;
			const state = gpu?.state() ?? "failed";
			if (!gpu || state === "failed") {
				fallBack(it, canvas);
				return false;
			}
			const { stage, camera } = it;
			if (phase !== "running") {
				if (!prepare(it) || state === "compiling" || !gpu.draw(look, it.panes, camera, stage.run, false, true)) return;
				canvas.style.opacity = "1";
				setPhase("running");
				return;
			}
			const isStill = reducedMotion || paused;
			const beat = isStill ? "rest" : play(stage, camera, dt, knock);
			const moves = beat === "move" || beat === "land";
			it.still = moves ? 0 : it.still + dt;
			if (beat === "land") {
				if (copy.current) hop(copy.current, camera);
				if (stage.pushed) landing.settle();
			}
			if (isIdle(stage)) landing.settle();
			const sharpens = !gpu.isSharp() && (isStill || it.still > SHARPENS_AFTER);
			if (moves || sharpens || it.dirty) gpu.draw(look, it.panes, camera, stage.run, moves, isStill || it.still > 0);
			it.dirty = false;
			const cursor = stage.hand.over && awake ? "pointer" : "";
			if (root.current && root.current.style.cursor !== cursor) root.current.style.cursor = cursor;
			if (beat === "rest" && gpu.isSharp()) return false;
		},
		gl: () => engine.current?.gl,
	});

	useEffect(() => {
		const canvas = document.createElement("canvas");
		canvas.className = "absolute inset-0 size-full opacity-0 transition-opacity duration-500 motion-reduce:transition-none";
		film.current?.append(canvas);
		canvasRef.current = canvas;
		engine.current = undefined;
		loop.start();

		const onLost = (event: Event) => {
			event.preventDefault();
			if (!engine.current) return;
			engine.current = null;
			if (scene.current) standUp(scene.current.stage);
			loop.start();
		};
		const onRestored = () => setEpoch((times) => times + 1);
		canvas.addEventListener("webglcontextlost", onLost);
		canvas.addEventListener("webglcontextrestored", onRestored);
		return () => {
			canvas.removeEventListener("webglcontextlost", onLost);
			canvas.removeEventListener("webglcontextrestored", onRestored);
			engine.current?.dispose();
			engine.current = undefined;
			canvasRef.current = null;
			canvas.remove();
			clearTimeout(fading.current);
			if (scene.current) {
				endAtOnce(scene.current.stage, scene.current.camera);
				scene.current.rehearsed = !scene.current.plan.words;
			}
			setPhase("compiling");
		};
	}, [epoch, loop]);

	useLayoutEffect(() => {
		loop.resize();
	}, [title, subtitle, ctaLabel, spacing, realHeight, look, windowLight, loop]);

	useLayoutEffect(() => {
		if (wasReduced.current === reducedMotion) return;
		wasReduced.current = reducedMotion;
		clearTimeout(fading.current);
		if (scene.current) endAtOnce(scene.current.stage, scene.current.camera);
		landing.settle();
		loop.resize();
	}, [reducedMotion, landing, loop]);

	useEffect(() => {
		const onNewWords = () => loop.resize();
		const words = new MutationObserver(onNewWords);
		if (copy.current) words.observe(copy.current, { characterData: true, childList: true, subtree: true });
		document.fonts.addEventListener("loadingdone", onNewWords);
		return () => {
			words.disconnect();
			document.fonts.removeEventListener("loadingdone", onNewWords);
			clearTimeout(searching.current);
		};
	}, [loop]);

	const crossFade = (pose: () => void) => {
		film.current?.animate([{ opacity: 1 }, { opacity: 0 }, { opacity: 1 }], { duration: 320 });
		fading.current = setTimeout(() => {
			pose();
			loop.resize();
		}, 160);
	};
	const showFallen = ({ stage }: Scene) => {
		clearTimeout(fading.current);
		crossFade(() => {
			showDown(stage);
			fading.current = setTimeout(() => crossFade(() => standUp(stage)), 3000);
		});
	};

	const push = () => {
		const it = scene.current;
		if (!it || paused) return;
		wasPushed.current = true;
		if (reducedMotion || phase === "failed") {
			if (phase !== "compiling") showFallen(it);
			return;
		}
		strike(it.stage, phase === "running" ? plunge(callOf(copy.current), it) : 0);
		loop.start();
	};
	const onCall = (event: MouseEvent) => {
		const stage = paused || reducedMotion || phase === "failed" ? null : scene.current?.stage;
		const isShowing = awake && stage && isUnderWay(stage);
		onCtaClick?.();
		if (!root.current) return;
		if (stage && !isIdle(stage)) landing.expect(loop);
		else onLand?.();
		if (!ctaHref || opensElsewhere(event)) return;
		const isSecond = link.isWaiting();
		link.forget();
		if (isSecond || !isShowing) return;
		event.preventDefault();
		link.openSoon(ctaHref);
	};
	useGreetings(gauge, awake && !reducedMotion, wasPushed, () => {
		if (!scene.current) return;
		nodAlong(scene.current.stage);
		loop.start();
	});
	const lean = () => {
		if (!scene.current || !awake || reducedMotion) return;
		rockFirst(scene.current.stage);
		loop.start();
	};

	const isOnWords = ({ target }: PointerEvent) => target instanceof Node && copy.current?.contains(target);
	const placeOn = (event: PointerEvent<HTMLDivElement>, { width, height }: Camera) => {
		if (!isOnWords(event)) return { x: event.nativeEvent.offsetX, y: event.nativeEvent.offsetY };
		const box = event.currentTarget.getBoundingClientRect();
		return {
			x: ((event.clientX - box.left) * width) / Math.max(box.width, 1),
			y: ((event.clientY - box.top) * height) / Math.max(box.height, 1),
		};
	};
	const isDragging = (held: Press, x: number, y: number, byMouse: boolean) => {
		const across = Math.abs(x - held.x);
		const down = Math.abs(y - held.y);
		if (byMouse) return Math.hypot(across, down) > CLICK_SLOP;
		return across > down && across > FINGER_INTENT[held.onBlock ? "sweeps" : "turns"];
	};
	const beginDrag = (event: PointerEvent<HTMLDivElement>, stage: Stage, held: Press, x: number, y: number) => {
		stage.sweeps = held.onBlock;
		stage.held = !held.onBlock;
		if (held.onBlock) {
			stage.hand.on = false;
			reachTo(stage, held.x, held.y);
		}
		held.moved = true;
		held.x = x;
		held.y = y;
		held.time = event.timeStamp;
		if (event.pointerType === "mouse") event.currentTarget.setPointerCapture(event.pointerId);
	};
	const turn = (event: PointerEvent, { stage, camera }: Scene, held: Press, x: number, y: number) => {
		const across = camera.mirrored ? held.x - x : x - held.x;
		const down = event.pointerType === "mouse" ? y - held.y : 0;
		turnBy(stage, camera, across, down, (event.timeStamp - held.time) / 1000);
		held.x = x;
		held.y = y;
		held.time = event.timeStamp;
	};
	const tip = (it: Scene, x: number, y: number) => {
		wasPushed.current = true;
		if (reducedMotion) showFallen(it);
		else pressAt(it.stage, it.camera, x, y);
		loop.start();
	};

	const onMove = (event: PointerEvent<HTMLDivElement>) => {
		const it = scene.current;
		const held = press.current?.id === event.pointerId ? press.current : null;
		if (held && !(event.buttons & 1)) return letGo(event);
		const byMouse = event.pointerType === "mouse";
		if (!it || !awake || reducedMotion || (!held && !byMouse)) return;
		const { stage, camera } = it;
		const { x, y } = placeOn(event, camera);
		stage.hand.slack = slackOf(event, camera);
		if (held && !held.moved && isDragging(held, x, y, byMouse)) beginDrag(event, stage, held, x, y);
		if (held && !held.moved) return;
		if (held && stage.held) turn(event, it, held, x, y);
		else reachTo(stage, x, y);
		loop.start();
	};
	const onDown = (event: PointerEvent<HTMLDivElement>) => {
		const it = scene.current;
		if (!it || !awake || isOnWords(event) || press.current || !event.isPrimary || event.button !== 0 || event.ctrlKey) return;
		const { stage, camera } = it;
		const { x, y } = placeOn(event, camera);
		stage.hand.slack = slackOf(event, camera);
		const onBlock = knock !== "none" && pick(stage.run, camera, x, y, stage.hand.slack);
		press.current = { id: event.pointerId, x, y, time: event.timeStamp, yaw: stage.yaw.at, onBlock, moved: false };
		if (onBlock && event.pointerType === "mouse") tip(it, x, y);
	};
	const letGo = (event: PointerEvent<HTMLDivElement>) => {
		const it = scene.current;
		const held = press.current;
		if (held?.id !== event.pointerId) return;
		press.current = null;
		if (!it) return;
		const { stage, camera } = it;
		const tapped = event.type === "pointerup" && event.pointerType !== "mouse" && held.onBlock && !held.moved;
		stage.held = stage.sweeps = stage.hand.on = stage.hand.over = false;
		const wasResting = event.timeStamp - held.time > 60;
		if (event.type === "pointercancel") {
			holdStill(stage, held.yaw);
			aimCamera(camera, stage.yaw.at, stage.tilt.at, stage.dip.at);
			it.dirty = true;
		} else if (paused || wasResting) holdStill(stage);
		if (tapped && awake) tip(it, held.x, held.y);
		loop.start();
	};
	const onLeave = (event: PointerEvent) => {
		if (event.pointerType !== "mouse" || !scene.current) return;
		const { hand } = scene.current.stage;
		hand.on = hand.over = false;
	};

	const lookAround = (right: number, up: number) => {
		if (!scene.current) return;
		const { stage, camera } = scene.current;
		gaze(stage, camera.mirrored ? -right : right, up);
		loop.start();
	};
	const lookBack = (after?: number) => {
		if (!scene.current) return;
		lookHome(scene.current.stage, after);
		loop.start();
	};
	const onKeyDown = (event: KeyboardEvent) => {
		if (!awake || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
		const right = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
		const up = event.key === "ArrowUp" ? 1 : event.key === "ArrowDown" ? -1 : 0;
		const pushes = knock !== "none" && (event.key === "Enter" || event.key === " ");
		if (!pushes && (reducedMotion || (!right && !up))) return;
		event.preventDefault();
		if (!pushes) lookAround(right, up);
		else if (!event.repeat) push();
	};
	const onKeyUp = (event: KeyboardEvent) => {
		if (event.key.startsWith("Arrow")) lookBack();
	};

	const heading = textOf(title);
	const letters = heading.normalize("NFD");
	const line = textOf(subtitle);
	const label = textOf(ctaLabel);
	const { ink, paper, contrast } = inksOn(colors.floor);
	const [sunX, , sunZ] = look.sun;
	const slab = {
		"--face": ink,
		"--label": paper,
		"--edge": develop(toLinear(colors.bone).map((value) => value * (ink < paper ? 0.74 : 0.45))),
		"--shade": shadedFloor(toLinear(colors.floor)),
		"--away-x": `${(sunX * -0.6).toFixed(2)}em`,
		"--away-y": `${(sunZ * -0.3).toFixed(2)}em`,
	} as CSSProperties;

	return (
		<div
			ref={root}
			className={cn(
				"[:where(&)]:relative [:where(&)]:h-full [:where(&)]:w-full touch-pan-y overflow-hidden select-none [--side:1] [contain-intrinsic-height:32rem] [contain:size] [&:dir(rtl)]:[--side:-1] print:bg-white! print:bg-none! print:text-black!",
				className,
			)}
			style={{ backgroundColor: litFloor(colors.floor, 0.5), backgroundImage: phase === "failed" ? roomOf(colors.floor) : undefined, color: ink }}
			onPointerMove={onMove}
			onPointerDown={onDown}
			onPointerUp={letGo}
			onPointerCancel={letGo}
			onLostPointerCapture={letGo}
			onPointerLeave={onLeave}
		>
			<div ref={gauge} aria-hidden className="pointer-events-none absolute inset-0 [&:dir(rtl)]:pl-px" />
			<div ref={film} aria-hidden className="absolute inset-0 print:hidden">
				{still && phase !== "running" ? <Still {...still} /> : null}
			</div>
			<div
				role="application"
				aria-label={sceneLabel}
				aria-disabled={!awake}
				tabIndex={awake ? 0 : -1}
				onKeyDown={onKeyDown}
				onKeyUp={onKeyUp}
				onBlur={() => lookBack(0)}
				className="absolute inset-0 forced-color-adjust-none -outline-offset-8 outline-current/70 focus-visible:outline-2 print:hidden"
				style={{ color: ink }}
			/>
			<div className="pointer-events-none absolute inset-0 z-10 [container-type:size]">
				<div className="absolute inset-0 flex flex-col items-start justify-end px-(--pad) pb-[max(20px,var(--u)*6)] text-start [--column:min(100cqi-2*var(--pad)-2.5rem,max(20rem,var(--u)*36))] [--pad:calc(max(20px,var(--u)*5.5)+max(0px,(100cqi-178cqh)*0.45))] [--u:min(1cqi,1.8cqh)] [@container(min-aspect-ratio:1/1)]:py-[20px]">
					<div ref={copy} className="[@container(min-aspect-ratio:1/1)]:my-auto">
						{heading ? (
							<h1
								style={fitOf(heading)}
								className={cn(
									"pointer-events-auto max-w-(--column) font-[family-name:var(--font-title,ui-sans-serif,system-ui,sans-serif)] text-[min(clamp(3.25rem,var(--u)*8.4,13.5rem)*var(--fit),20cqh*var(--fit),var(--column)/var(--longest))] leading-[0.86] font-black tracking-[clamp(-0.035em,0.14rem-0.065em,-0.01em)] text-balance select-text print:text-black!",
									HANGS_BELOW.test(letters) && "leading-[1.04]",
									RISES_ABOVE.test(letters) && (HANGS_BELOW.test(letters) ? "leading-[1.24]" : "leading-[1.04]"),
									TALL_SCRIPT.test(heading) && "leading-[1.3] tracking-normal",
									wrapOf(heading),
								)}
							>
								{heading.split("\n").map((words, i) => (
									<span key={i} data-slab className="block origin-[calc(50%-50%*var(--side))_100%] print:transform-none!">
										<span data-line>{`${words} `}</span>
									</span>
								))}
							</h1>
						) : null}
						{line ? (
							<p
								data-slab
								className={cn(
									"pointer-events-auto mt-[max(16px,var(--u)*2)] max-w-[min(100cqi-var(--pad)-76px,max(14rem,var(--u)*22),15em)] text-[clamp(0.9375rem,var(--u)*1.5,2.25rem)] leading-[1.35] text-pretty whitespace-pre-line select-text print:transform-none! print:text-black!",
									contrast > 9 && "opacity-85",
									wrapOf(line),
								)}
							>
								<span data-line>{line}</span>
							</p>
						) : null}
						{label ? (
							<Call
								label={label}
								href={ctaHref || undefined}
								ink={ink}
								colors={slab}
								still={reducedMotion}
								onPress={push}
								onLean={lean}
								onClick={onCall}
							/>
						) : null}
					</div>
				</div>
			</div>
		</div>
	);
}
