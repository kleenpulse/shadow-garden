"use client";

import { type CSSProperties, Fragment, type KeyboardEvent, type PointerEvent as PressEvent, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useAnimationLoop, type Metrics } from "@/hooks/use-animation-loop";
import { cn } from "@/lib/utils";
import { createMetal, type Hand, type Lane, type LiquidMetal, type Setting } from "./liquid-chrome-physics";
import { AIM, type Camera, createEngine, createTempo, type Engine, type Frame, heightAt, type Look, PITCH, type Rgb, scaleAt } from "./liquid-chrome-scene";

export interface LiquidChromeProps {
	title?: string;
	subtitle?: string;
	ctaLabel?: string;
	ctaHref?: string;
	onCtaClick?: () => void;
	metalLabel?: string;
	chromeColor?: string;
	accentColor?: string;
	backgroundColor?: string;
	blobCount?: number | string;
	morphSpeed?: number;
	smoothness?: number;
	gloss?: number;
	parallax?: boolean;
	paused?: boolean;
	reducedMotion?: boolean;
	className?: string;
}

interface Copy {
	shown: boolean;
	wide: boolean;
	titleSide: number;
	titleFoot: number;
	footSide: number;
	foot: number;
}

interface Drag {
	id: number;
	startX: number;
	x: number;
	y: number;
	time: number;
	far: boolean;
	from: { x: number; y: number };
	speed: [number, number];
}

const DEFAULTS = { chrome: "#eef0f3", accent: "#ff5a1f", room: "#e9e6e1" };
const INK = { dark: "#0a0a0a", light: "#f3f0ea" };
const TITLE_FONT = "var(--font-title, ui-sans-serif, system-ui, sans-serif)";
const HAND_DEPTH = 0.1;
const POOL_TOP = 0.55;
const STEPS_AT_ONCE = 50;
const TEXT_FIRST = 100;
const WARM_UP_STEP = 100;
const GROWN_IN = 2000;
const MOUSE_PULL = 0.04;
const FINGER_PULL_PX = 10;
const TURN_PER_UNIT = 0.9;
const LEAN = { yaw: 0.28, pitch: 0.13 };
const BESIDE_TEXT = 24;

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));
const near = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);
const linear = (part: number) => (part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4);
const grayOf = (color: Rgb) => 0.2126 * linear(color[0]) + 0.7152 * linear(color[1]) + 0.0722 * linear(color[2]);
const numberOr = (value: unknown, fallback: number) => (Number.isFinite(Number(value ?? NaN)) ? Number(value) : fallback);
const contrast = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
const isPale = (room: Rgb) => grayOf(room) > 0.19;

function colorOf(value: string, fallback: string): Rgb {
	const digits = /^#([\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/i.exec(String(value ?? "").trim())?.[1] ?? fallback.slice(1);
	const full = digits.length < 6 ? digits.replace(/./g, "$&$&") : digits;
	const whole = Number.parseInt(full.slice(0, 6), 16);
	return [((whole >> 16) & 255) / 255, ((whole >> 8) & 255) / 255, (whole & 255) / 255];
}

const cssOf = (color: Rgb) => `rgb(${color.map((part) => Math.round(part * 255)).join(" ")})`;

function inksFor(room: Rgb) {
	const gray = grayOf(room);
	const pale = isPale(room);
	const [soft, full, other] = pale ? [INK.dark, "#000000", INK.light] : [INK.light, "#ffffff", INK.dark];
	const readable = contrast(grayOf(colorOf(soft, soft)), gray) >= 4.5;
	const edge = pale ? gray * 0.76 : gray;
	const ink = contrast(grayOf(colorOf(soft, soft)), edge) >= 4.5 ? soft : full;
	return { ink, label: readable ? cssOf(room) : other };
}

function lookOf(chrome: Rgb, accent: Rgb, room: Rgb, gloss: number): Look {
	const pale = isPale(room);
	return {
		metal: chrome.map(linear) as Rgb,
		accent: accent.map(linear) as Rgb,
		room: room.map(linear) as Rgb,
		base: room,
		paper: pale ? [1.35, 1.3, 1.22] : [0.03, 0.03, 0.031],
		ink: pale ? [0.012, 0.012, 0.012] : [1.5, 1.46, 1.4],
		blur: 0.22 * Math.max(1 - gloss, 0) ** 1.4,
		power: 0.7 * Math.max(gloss - 1, 0),
		falloff: pale ? clamp(6.25 - 1.26 / grayOf(room), 0, 1) : clamp(6.25 - 0.97 / grayOf(room), 0.3, 1),
	};
}

const LETTER_WIDTHS: [RegExp, number][] = [
	[/[iljI.,:;'\u2019!|()[\]\s]/, 0.34],
	[/[tfr\-]/, 0.42],
	[/W/, 1.02],
	[/[mwM@%&\u2014]/, 0.92],
	[/[BEFJLPSTZ\d]/, 0.65],
	[/\p{Lu}/u, 0.78],
	[/[\u2e80-\uffff]/, 1],
];
const STEM_FIRST = /^[BDEFHIKLMNPRUbhiklmnpru]/;
const CURVE_FIRST = /^[CGOQSacdegoqst\d]/;
const BREAKS_ANYWHERE = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/u;
const TALL_SCRIPT = /[\u0590-\u1dff\u1ea0-\u1eff\u2e80-\uffff]/;
const STACKED_SCRIPT = /[\u0900-\u0dff]/;
const TALLEST_SCRIPT = /[\u1000-\u109f]/;
const DEEP_THEN_A_LINE = /[gjpqy\u0323-\u0328\u0370-\u058f]\S*\s/;
const MARKED_CAPITAL = /\p{Lu}\p{M}/u;
const MARKED_IN_A_LATER_LINE = /\s\S*\p{Lu}\p{M}/u;
const wordsOf = (title: string) => String(title ?? "").split(/[^\S\u00a0\u2007\u202f]+/).filter(Boolean);
const lettersOf = (title: string) => wordsOf(title).join(" ").normalize("NFD");
const roomOverTitle = (title: string) => (MARKED_CAPITAL.test(lettersOf(title)) ? 0.08 : -0.06);
const airBefore = (word = "") => (STEM_FIRST.test(word) ? 0.059 : CURVE_FIRST.test(word) ? 0.027 : 0);
const lengthOf = (word: string) => [...word].reduce((sum, letter) => sum + (LETTER_WIDTHS.find(([kind]) => kind.test(letter))?.[1] ?? 0.58) - 0.045, 0);

function wrap(widths: number[], gap: number, room: number) {
	const starts = [0];
	let line = 0;
	widths.forEach((width, i) => {
		const longer = line + gap + width;
		if (i && longer > room) starts.push(i);
		line = i && longer <= room ? longer : width;
	});
	return starts;
}

const piecesOf = (title: string) => wordsOf(title).flatMap((word) => (BREAKS_ANYWHERE.test(word) ? (word.match(/.{1,3}/gu) ?? []) : word));

function measureTitle(title: string, font: string) {
	const pen = document.createElement("canvas").getContext("2d");
	if (!pen) return [];
	pen.font = `900 100px ${font}`;
	const words = [" ", ...piecesOf(title)];
	const widths = words.map((word) => pen.measureText(word).width / 100 - 0.045 * [...word].length);
	return widths.some((width, i) => width > (i ? lengthOf(words[i]) : 0.2)) ? widths : [];
}

function leadingOf(title: string) {
	const deep = DEEP_THEN_A_LINE.test(lettersOf(title));
	const high = MARKED_IN_A_LATER_LINE.test(lettersOf(title));
	if (TALLEST_SCRIPT.test(title)) return 1.54;
	if (STACKED_SCRIPT.test(title)) return 1.28;
	if (TALL_SCRIPT.test(title)) return 1.14;
	return deep && high ? 1.2 : deep || high ? 1.02 : 0.84;
}

function fitTitle(title: string, [space = 0, ...measured]: number[], width: number, height: number, most: number, limit: (high: number) => string) {
	const widths = piecesOf(title).map((word, i) => Math.max(lengthOf(word), measured[i] ?? 0));
	const linesIn = (room: number) => wrap(widths, Math.max(0.2, space), room).length;
	const leading = leadingOf(title);
	const longest = Math.max(...widths, 0.1);
	let size = most;
	while (size > 1.5 && (longest > width / size || linesIn(width / size) * leading * size > height)) size *= 0.95;
	const lines = linesIn(width / size);
	const sizes = Array.from({ length: lines }, (_, i) => {
		let room = width / size;
		while (linesIn(room) > i + 1) room *= 1.04;
		return `min(${(width / room).toFixed(2)}cqi, ${limit((i + 1) * leading)})`;
	});
	return { leading, high: lines * leading, size: `max(${sizes})` };
}

const linesOf = (text: string) => Math.ceil(String(text ?? "").replace(/[\u2e80-\uffff]/g, "$&$&").length / 26);

function printTitle(title: string, font: string, mirrored: boolean) {
	const sheet = document.createElement("canvas");
	sheet.width = 1024;
	sheet.height = 710;
	const pen = sheet.getContext("2d", { willReadFrequently: true });
	if (!pen) return sheet;
	const setSize = (size: number) => {
		pen.font = `900 ${size}px ${font}`;
		if ("letterSpacing" in pen) pen.letterSpacing = `${-0.045 * size}px`;
	};
	setSize(100);
	const words = wordsOf(title);
	const widths = words.map((word) => pen.measureText(word).width / 100);
	const gap = pen.measureText(" ").width / 100;
	const longest = Math.max(...widths, 0.1);
	let size = 340;
	while (size > 40 && (longest * size > 850 || wrap(widths, gap, 850 / size).length * 0.82 * size > 560)) size -= 6;
	setSize(size);
	pen.direction = mirrored ? "rtl" : "ltr";
	if (mirrored) pen.setTransform(-1, 0, 0, 1, 1024, 0);
	const starts = wrap(widths, gap, 850 / size);
	const top = (710 - starts.length * size * 0.82) / 2;
	starts.forEach((start, i) => pen.fillText(words.slice(start, starts[i + 1]).join(" "), mirrored ? 940 : 84, top + size * (0.72 + i * 0.82)));
	return sheet;
}

function endOfText(element: HTMLElement, box: DOMRect, mirrored: boolean) {
	const range = document.createRange();
	range.selectNodeContents(element);
	const text = range.getBoundingClientRect();
	return mirrored ? box.right - text.left : text.right - box.left;
}

function readCopy(root: HTMLElement, title: HTMLElement | null, foot: HTMLElement | null, mirrored: boolean, wide: boolean): Copy {
	const box = root.getBoundingClientRect();
	const head = title?.getBoundingClientRect();
	const base = foot?.getBoundingClientRect();
	const hasTitle = Boolean(head?.height);
	const hasFoot = Boolean(base?.height);
	return {
		shown: hasTitle || hasFoot,
		wide,
		titleSide: title && hasTitle ? endOfText(title, box, mirrored) : 0,
		titleFoot: head && hasTitle ? head.bottom - box.top : 0,
		footSide: foot && hasFoot ? endOfText(foot, box, mirrored) : 0,
		foot: base && hasFoot ? base.top - box.top : box.height,
	};
}

function placeOf(width: number, height: number, copy: Copy) {
	if (!copy.shown) {
		const unit = Math.min(width / 2.75, height / 4.3);
		return { unit, x: width * 0.48, y: height * 0.6 - unit };
	}
	if (copy.wide) {
		const unit = Math.min(height / 3.9, width / 5.2);
		return { unit, x: Math.max(width * 0.693, width - 3.1 * unit), y: height * 0.5 };
	}
	const unit = Math.min(width / 3.05, height / 5.2, Math.max(copy.foot - copy.titleFoot, height * 0.32) / 2.95);
	return { unit, x: width * 0.52, y: copy.foot - 1.62 * unit };
}

function frameOf({ width, height, bufferWidth, bufferHeight }: Metrics, copy: Copy, mirrored: boolean, shrink: number): Frame {
	return {
		width,
		height,
		bufferWidth: Math.max(1, Math.round(bufferWidth * shrink)),
		bufferHeight: Math.max(1, Math.round(bufferHeight * shrink)),
		...placeOf(width, height, copy),
		mirrored,
	};
}

function besideText({ x, y, unit }: Frame, copy: Copy): Lane {
	const radius = 0.3;
	const depth = -0.75;
	const spots = [1.95, 2.35].map((high) => {
		const scale = scaleAt(high, depth);
		const lowest = y - (scale * ((high - AIM) * Math.cos(PITCH) - depth * Math.sin(PITCH)) - radius) * unit;
		const text = lowest + BESIDE_TEXT > copy.foot ? Math.max(copy.titleSide, copy.footSide) : copy.titleSide;
		return { high, across: text ? ((text + BESIDE_TEXT - x) / unit) / scale + radius : -1.45 };
	});
	const { high, across } = spots.find((spot) => spot.across < -1) ?? spots[1];
	return { at: [clamp(across, -1.95, -1), high, depth], radius };
}

function lanesOf(frame: Frame, copy: Copy): Lane[] {
	return copy.shown && copy.wide
		? [{ at: [0.34, 2.05, 0.1], radius: 0.44 }, besideText(frame, copy), { at: [0.95, 1.05, 0.95], radius: 0.2 }, { at: [-0.42, 2.56, -0.5], radius: 0.15 }]
		: [
				{ at: [0.2, 2.02, 0.05], radius: 0.44 },
				{ at: [-0.86, 1.75, -0.7], radius: 0.28 },
				{ at: [0.84, 1, 0.9], radius: 0.19 },
				{ at: [-0.42, 2.5, -0.5], radius: 0.14 },
			];
}

function viewOf({ width, x, y, unit }: Frame, copy: Copy): Pick<Setting, "view" | "open"> {
	const title = copy.wide ? copy.titleSide : 0;
	const right = (width - x) / unit;
	return { view: { left: -x / unit, right, top: heightAt(y / unit) }, open: { left: (title - x) / unit, right } };
}

const depthAt = (up: number, height: number) => ((height - AIM) * Math.cos(PITCH) - up) / Math.sin(PITCH);

function fenceOf({ width, x, y, unit }: Frame, copy: Copy): Setting["fence"] {
	const { wide } = copy;
	return {
		left: Math.max(-2.7, ((wide ? copy.footSide : 0) - x) / unit / 1.14 + 0.1),
		right: Math.min(2.5, (width - x) / unit / 1.14 - 0.1),
		near: wide ? 1.8 : clamp(depthAt((y - copy.foot) / unit, -0.1) - 0.12, 1.05, 1.8),
		far: -2.2,
	};
}

function StandIn() {
	return (
		<svg
			aria-hidden
			viewBox="600 150 680 670"
			className="pointer-events-none absolute inset-x-[8cqi] top-[35.5cqh] m-auto h-[42cqh] max-w-[84cqi] overflow-visible print:hidden [&:dir(rtl)]:-scale-x-100 [@container(min-aspect-ratio:21/20)]:start-auto [@container(min-aspect-ratio:21/20)]:end-[10.8cqi] [@container(min-aspect-ratio:21/20)]:top-[16.7cqh] [@container(min-aspect-ratio:21/20)]:h-[74.4cqh] [@container(min-aspect-ratio:21/20)]:w-[48cqi]"
		>
			<ellipse cx="985" cy="778" rx="204" ry="16" fill="var(--ink)" opacity="0.14" />
			<g fill="var(--ink)">
				<path d="M797 690C797 640 860 600 985 590C1110 584 1213 628 1213 682C1213 740 1100 780 960 780C850 780 797 738 797 690Z" />
				<path d="M1079 177C1138 177 1180 222 1180 277C1180 334 1132 372 1068 408C1006 372 977 334 977 277C977 222 1020 177 1079 177Z" />
				<path d="M1030 377C1054 394 1062 410 1061 442C1060 490 1050 540 1036 570C1025 593 1002 600 972 597L980 660H1140L1146 612C1118 607 1103 594 1094 570C1082 540 1075 490 1075 442C1075 410 1084 394 1108 377Z" />
				<circle cx="693" cy="303" r="67" />
				<path d="M700 369C726 368 742 386 760 412C800 470 846 534 860 574C870 604 858 620 826 640L900 680L1000 594C948 594 916 576 890 544C850 494 806 430 780 388C764 362 757 340 760 306Z" />
				<circle cx="1233" cy="562" r="48" />
				<path d="M1186 556C1187 588 1166 602 1140 616C1118 628 1096 630 1066 622L1080 690H1136C1137 660 1164 634 1188 619C1204 609 1218 610 1238 610Z" />
			</g>
			<g fill="var(--room)">
				<path d="M1046 210Q1082 196 1126 213L1111 238Q1083 226 1059 234Z" />
				<path d="M671 254Q692 245 717 255L709 271Q692 264 679 269Z" />
				<path d="M1217 531Q1233 524 1252 532L1246 544Q1233 538 1222 543Z" />
				<path d="M878 685Q985 666 1090 667L1105 684Q990 684 890 701Z" />
			</g>
			<g fill="none" strokeLinecap="round" strokeWidth="7">
				<path d="M997 248Q984 284 996 320M642 282Q635 304 644 327M836 690Q811 707 833 737" stroke="var(--room)" />
				<path d="M1104 250Q1113 279 1105 306M704 280Q712 300 706 321M1249 551Q1254 562 1251 574M989 712Q1000 728 995 745" stroke="var(--accent)" />
			</g>
		</svg>
	);
}

export default function LiquidChrome({
	title = "Hold still",
	subtitle = "Eta wants one sharp portrait of twenty kilos of mercury. This is attempt 412.",
	ctaLabel = "Let go",
	ctaHref,
	onCtaClick,
	metalLabel = "Liquid metal on a turntable. Turn it with the arrow keys, poke it with Enter.",
	chromeColor = DEFAULTS.chrome,
	accentColor = DEFAULTS.accent,
	backgroundColor = DEFAULTS.room,
	blobCount = 4,
	morphSpeed = 1,
	smoothness = 0.35,
	gloss = 1,
	parallax = true,
	paused = false,
	reducedMotion = false,
	className,
}: LiquidChromeProps) {
	const rootRef = useRef<HTMLDivElement>(null);
	const filmRef = useRef<HTMLDivElement>(null);
	const titleRef = useRef<HTMLHeadingElement>(null);
	const footRef = useRef<HTMLDivElement>(null);
	const canvasRef = useRef<HTMLCanvasElement | null>(null);
	const engineRef = useRef<Engine | null>(null);
	const refusedRef = useRef(false);
	const stillRef = useRef(reducedMotion);
	const metalRef = useRef<LiquidMetal | null>(null);
	const sizeRef = useRef<Metrics | null>(null);
	const frameRef = useRef<Frame | null>(null);
	const staleRef = useRef(true);
	const openRef = useRef(false);
	const settingRef = useRef<Setting>({
		drops: 3,
		pace: 1,
		neck: 0.35,
		lanes: [],
		fence: { left: -2.7, right: 2.5, near: 1.8, far: -2.2 },
		view: { left: -4, right: 2, top: 3.3 },
		open: { left: -2, right: 2 },
		scaleAt,
	});
	const cameraRef = useRef<Camera & { toYaw: number; toPitch: number }>({ yaw: 0, pitch: PITCH, toYaw: 0, toPitch: PITCH });
	const handRef = useRef<Hand>({ active: false, at: [0, 0, 0], deep: 0 });
	const dragRef = useRef<Drag>({ id: -1, startX: 0, x: 0, y: 0, time: 0, far: false, from: { x: 0, y: 0 }, speed: [0, 0] });
	const followRef = useRef<(event: PointerEvent) => void>(undefined);
	const [phase, setPhase] = useState<"compiling" | "running" | "failed">("compiling");
	const [epoch, setEpoch] = useState(0);
	const [widths, setWidths] = useState<number[]>([]);
	const [tempo] = useState(createTempo);

	const still = reducedMotion;
	const awake = phase === "running" && !paused;
	const chrome = colorOf(chromeColor, DEFAULTS.chrome);
	const accent = colorOf(accentColor, DEFAULTS.accent);
	const room = colorOf(backgroundColor, DEFAULTS.room);
	const lookKey = JSON.stringify(lookOf(chrome, accent, room, clamp(numberOr(gloss, 1), 0, 2)));
	const { ink, label } = inksFor(room);

	const layOut = () => {
		const root = rootRef.current;
		const film = filmRef.current;
		const size = sizeRef.current;
		if (!root || !film || !size) return;
		const style = getComputedStyle(film);
		const mirrored = style.direction === "rtl";
		const copy = readCopy(root, titleRef.current, footRef.current, mirrored, Number(style.getPropertyValue("--wide")) === 1);
		const frame = frameOf(size, copy, mirrored, tempo.fit(size));
		frameRef.current = frame;
		Object.assign(settingRef.current, viewOf(frame, copy), { lanes: lanesOf(frame, copy), fence: fenceOf(frame, copy) });
		engineRef.current?.resize(frame);
		metalRef.current?.pose();
	};

	const moveCamera = (dt: number) => {
		const camera = cameraRef.current;
		if (Math.abs(camera.toYaw - camera.yaw) + Math.abs(camera.toPitch - camera.pitch) < 1e-5) return;
		const share = near(3.2, dt);
		camera.yaw += (camera.toYaw - camera.yaw) * share;
		camera.pitch += (camera.toPitch - camera.pitch) * share;
	};

	const reveal = () => {
		const canvas = canvasRef.current;
		if (!canvas || canvas.style.opacity === "1") return;
		canvas.style.opacity = "1";
		setPhase("running");
	};

	const loop = useAnimationLoop({
		target: filmRef,
		halted: phase !== "compiling" && paused,
		haltOffscreen: true,
		dpr: 2,
		onResize: (size) => {
			sizeRef.current = size.width < 2 || size.height < 2 ? null : size;
			staleRef.current = true;
		},
		onFrame: ({ dt }) => {
			const engine = engineRef.current;
			if (refusedRef.current) setPhase("failed");
			if (!engine || !sizeRef.current) return false;
			if (staleRef.current) {
				layOut();
				staleRef.current = false;
			}
			const metal = (metalRef.current ??= createMetal(settingRef.current));
			const state = engine.prepare((still || paused) && canvasRef.current?.style.opacity !== "1");
			if (state === "failed") {
				engineRef.current = null;
				setPhase("failed");
				return false;
			}
			const settled = openRef.current || metal.posed || metal.settle(STEPS_AT_ONCE, () => engine.rehearse(metal));
			if (!settled || state === "compiling") return;
			if (!openRef.current && !still && !paused) metal.arrive();
			openRef.current = true;
			if (!still && !paused) {
				metal.advance(dt, handRef.current);
				moveCamera(dt);
				if (tempo.wantsNewSize(dt)) staleRef.current = true;
			}
			engine.draw(metal, cameraRef.current);
			reveal();
			if (still && state === "whole") return false;
		},
		gl: () => engineRef.current?.gl,
	});

	useEffect(() => {
		const timer = setTimeout(() => setEpoch((count) => count || 1), TEXT_FIRST);
		return () => clearTimeout(timer);
	}, []);

	useEffect(() => {
		const film = filmRef.current;
		if (!film || !epoch) return;
		const canvas = document.createElement("canvas");
		canvas.className = "absolute inset-0 size-full opacity-0 transition-opacity duration-250 motion-reduce:transition-none print:hidden";
		const engine = createEngine(canvas);
		refusedRef.current = !engine;
		if (!engine) return loop.start();
		film.append(canvas);
		canvasRef.current = canvas;
		engineRef.current = engine;
		staleRef.current = true;
		loop.start();
		const onLost = (event: Event) => {
			event.preventDefault();
			engineRef.current = null;
			canvas.style.transition = "none";
			canvas.style.opacity = "0";
			setPhase("failed");
		};
		const onRestored = () => setEpoch((count) => count + 1);
		canvas.addEventListener("webglcontextlost", onLost);
		canvas.addEventListener("webglcontextrestored", onRestored);
		return () => {
			canvas.removeEventListener("webglcontextlost", onLost);
			canvas.removeEventListener("webglcontextrestored", onRestored);
			engineRef.current = null;
			canvasRef.current = null;
			engine.dispose();
			canvas.remove();
			setPhase("compiling");
		};
	}, [epoch, loop]);

	useEffect(() => {
		if (!epoch || phase === "failed") return;
		const compiling = phase === "compiling";
		const check = () => {
			const root = rootRef.current;
			if (!root?.offsetWidth || !root.offsetHeight) return clearInterval(timer);
			const { width, height } = root.getBoundingClientRect();
			const size = sizeRef.current;
			if (!size || Math.abs(width - size.width) + Math.abs(height - size.height) > 1) loop.resize();
			else if (compiling) loop.start();
		};
		const timer = compiling ? setInterval(check, WARM_UP_STEP) : setTimeout(check, GROWN_IN);
		return () => clearInterval(timer);
	}, [epoch, phase, loop]);

	useEffect(() => {
		engineRef.current?.setLook(JSON.parse(lookKey));
		loop.paint();
	}, [lookKey, epoch, loop]);

	useEffect(() => {
		const root = rootRef.current;
		if (!root) return;
		const print = () => {
			const font = getComputedStyle(titleRef.current ?? root).fontFamily;
			const wider = measureTitle(title, font);
			setWidths((before) => (String(before) === String(wider) ? before : wider));
			engineRef.current?.setLetters((mirrored) => printTitle(title, font, mirrored));
			staleRef.current = true;
			loop.paint();
		};
		print();
		document.fonts?.addEventListener("loadingdone", print);
		return () => document.fonts?.removeEventListener("loadingdone", print);
	}, [title, epoch, loop]);

	const changePose = (change: (metal: LiquidMetal) => void) => {
		const canvas = canvasRef.current;
		const metal = metalRef.current;
		if (!canvas || !metal) return;
		canvas.animate({ opacity: [1, 0] }, { duration: 120, fill: "forwards" }).onfinish = () => {
			change(metal);
			loop.paint();
			canvas.getAnimations().forEach((fade) => fade.cancel());
			canvas.animate({ opacity: [0, 1] }, { duration: 200 });
		};
	};

	useLayoutEffect(() => {
		const setting = settingRef.current;
		const { drops, neck } = setting;
		setting.drops = clamp(Math.round(numberOr(blobCount, 4)) - 1, 1, 4);
		setting.pace = clamp(numberOr(morphSpeed, 1), 0, 2.5);
		setting.neck = clamp(numberOr(smoothness, 0.35), 0.1, 0.7);
		staleRef.current = true;
		if (openRef.current && (paused || still) && (drops !== setting.drops || neck !== setting.neck)) metalRef.current?.settle();
		loop.paint();
	}, [subtitle, ctaLabel, widths, blobCount, morphSpeed, smoothness, parallax, paused, still, loop]);

	useLayoutEffect(() => {
		const quieter = still && !stillRef.current;
		stillRef.current = still;
		if (quieter && openRef.current) changePose((metal) => metal.settle());
	});

	const worldAt = ({ clientX, clientY }: { clientX: number; clientY: number }, depth: number) => {
		const box = rootRef.current?.getBoundingClientRect();
		const frame = frameRef.current;
		if (!box || !frame) return null;
		const across = frame.mirrored ? box.right - clientX : clientX - box.left;
		const scale = frame.width / box.width;
		const up = (frame.y - (clientY - box.top) * scale) / frame.unit;
		return { x: (across * scale - frame.x) / frame.unit, y: AIM + (up + depth * Math.sin(PITCH)) / Math.cos(PITCH), up };
	};

	const putHand = ({ x, y, up }: { x: number; y: number; up: number }, depth: number) => {
		const hand = handRef.current;
		hand.at[0] = x;
		hand.at[1] = y;
		hand.at[2] = depth;
		hand.deep = depthAt(up, POOL_TOP);
	};

	const lean = (event: PointerEvent, side: number) => {
		const camera = cameraRef.current;
		const box = rootRef.current?.getBoundingClientRect();
		if (!box || !parallax) return;
		camera.toYaw = side * (0.5 - (event.clientX - box.left) / box.width) * LEAN.yaw;
		camera.toPitch = PITCH + ((event.clientY - box.top) / box.height - 0.5) * LEAN.pitch;
	};

	const isPulling = ({ pointerType }: PointerEvent, unit: number) => {
		const { at } = handRef.current;
		const { from } = dragRef.current;
		const across = Math.abs(at[0] - from.x);
		const along = Math.abs(at[1] - from.y);
		return pointerType === "mouse" ? Math.hypot(across, along) > MOUSE_PULL : across > along && across * unit > FINGER_PULL_PX;
	};

	const pull = (event: PointerEvent, metal: LiquidMetal, unit: number, side: number) => {
		const drag = dragRef.current;
		if (!drag.far && isPulling(event, unit)) {
			drag.far = true;
			if (!metal.held) metal.grab(drag.from.x, drag.from.y, true);
			if (metal.held) metal.leaveTable(false, false);
			else metal.takeTable();
		}
		const seconds = Math.max((event.timeStamp - drag.time) / 1000, 0.004);
		drag.speed[0] += ((side * (event.clientX - drag.x)) / unit / seconds - drag.speed[0]) * 0.5;
		drag.speed[1] += ((drag.y - event.clientY) / unit / seconds - drag.speed[1]) * 0.5;
		drag.x = event.clientX;
		drag.y = event.clientY;
		drag.time = event.timeStamp;
		if (drag.far) metal.turnTo(((side * (event.clientX - drag.startX)) / unit) * TURN_PER_UNIT);
	};

	const endDrag = (event: { clientX: number; clientY: number; timeStamp: number }, lifted: boolean) => {
		const metal = metalRef.current;
		const frame = frameRef.current;
		const drag = dragRef.current;
		drag.id = -1;
		if (!metal || !frame) return;
		const thrown = lifted && drag.far && event.timeStamp - drag.time < 90;
		metal.leaveTable(thrown, !lifted);
		metal.release(thrown ? [drag.speed[0], drag.speed[1], 0] : null);
		const spot = worldAt(event, HAND_DEPTH);
		if (!spot || !lifted || drag.far || Math.hypot(spot.x - drag.from.x, spot.y - drag.from.y) * frame.unit > FINGER_PULL_PX) return;
		metal.tap(spot.x, spot.y, depthAt(spot.up, POOL_TOP));
	};

	const follow = (event: PointerEvent) => {
		const metal = metalRef.current;
		const frame = frameRef.current;
		if (!awake || still || !metal || !sizeRef.current || !frame || !event.isPrimary) return;
		const depth = metal.held?.at[2] ?? HAND_DEPTH;
		const spot = worldAt(event, depth);
		if (!spot) return;
		putHand(spot, depth);
		const side = frame.mirrored ? -1 : 1;
		if (event.pointerType === "mouse") {
			handRef.current.active = true;
			lean(event, side);
		}
		if (dragRef.current.id !== event.pointerId) return;
		if (event.buttons & 1) pull(event, metal, frame.unit, side);
		else endDrag(event, false);
	};

	useLayoutEffect(() => {
		followRef.current = follow;
	});

	useEffect(() => {
		const root = rootRef.current;
		const onPointerMove = (event: PointerEvent) => followRef.current?.(event);
		root?.addEventListener("pointermove", onPointerMove);
		return () => root?.removeEventListener("pointermove", onPointerMove);
	}, []);

	const onPointerDown = (event: PressEvent) => {
		const metal = metalRef.current;
		if (!awake || still || !metal || !event.isPrimary || event.button !== 0 || (event.target as Element).closest("button, a")) return;
		const spot = worldAt(event, HAND_DEPTH);
		if (!spot) return;
		event.currentTarget.setPointerCapture(event.pointerId);
		putHand(spot, HAND_DEPTH);
		dragRef.current = { id: event.pointerId, startX: event.clientX, x: event.clientX, y: event.clientY, time: event.timeStamp, far: false, from: spot, speed: [0, 0] };
		if (event.pointerType === "mouse") {
			metal.grab(spot.x, spot.y, false);
			if (!metal.held) metal.takeTable();
		}
		loop.start();
	};

	const onPointerUp = (event: PressEvent) => {
		if (dragRef.current.id === event.pointerId) endDrag(event, event.type === "pointerup");
	};

	const onPointerLeave = () => {
		handRef.current.active = false;
		cameraRef.current.toYaw = 0;
		cameraRef.current.toPitch = PITCH;
	};

	const onKeyDown = (event: KeyboardEvent) => {
		const metal = metalRef.current;
		const across = (event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0) * (frameRef.current?.mirrored ? -1 : 1);
		const rise = event.key === "ArrowUp" ? 1 : event.key === "ArrowDown" ? -1 : 0;
		const pokes = event.key === "Enter" || event.key === " ";
		if (!awake || !metal || !(across || (rise && !still) || pokes) || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
		event.preventDefault();
		if (still) {
			if (across) metal.pose(across * 0.35);
			else if (pokes && !event.repeat) changePose((now) => now.toggleRest());
		} else if (across) metal.push(across * 0.35);
		else if (rise) metal.lift(rise);
		else if (!event.repeat) metal.tap(0, 0.5, 0.2);
		loop.start();
	};

	const letGo = () => {
		const metal = metalRef.current;
		if (metal && awake) {
			if (still) changePose((now) => now.toggleRest());
			else metal.letGo();
			loop.start();
		}
		onCtaClick?.();
	};

	const stir = (force: number) => {
		if (awake && !still) metalRef.current?.poke(0, 0.1, force);
	};

	const over = roomOverTitle(title);
	const landscape = useMemo(() => fitTitle(title, widths, 42.5, 33, 18.2, (high) => `(var(--rest) - var(--top)) / ${(high + over).toFixed(2)}`), [title, widths, over]);
	const portrait = useMemo(() => fitTitle(title, widths, 85, 62, 40, (high) => `${(36 / high).toFixed(2)}cqh`), [title, widths]);
	const call = {
		onClick: letGo,
		onPointerEnter: (event: PressEvent) => event.pointerType === "mouse" && stir(1.4),
		onPointerDown: () => stir(3),
		onFocus: () => stir(1.4),
		className: cn(
			"pointer-events-auto grid min-h-(--disc) min-w-(--disc) max-w-[min(100%,20rem)] shrink-0 cursor-pointer place-items-center rounded-full bg-(--ink) px-[1.1em] py-[0.8em] text-center text-[clamp(0.9375rem,1.12cqi,1.25rem)] leading-tight font-medium text-(--label) shadow-[0_0_0_0_var(--accent)] outline-offset-8 outline-(--ink) transition-[box-shadow,scale] duration-300 ease-out hover:shadow-[0_0_0_0.375rem_var(--accent)] focus-visible:shadow-[0_0_0_0.375rem_var(--accent)] focus-visible:outline-2 active:scale-94 active:duration-75 motion-reduce:transition-none print:bg-transparent! print:text-black! print:shadow-none!",
			still && "transition-none",
		),
		children: <span className="min-w-0 [overflow-wrap:anywhere]">{ctaLabel}</span>,
	};

	return (
		<div
			ref={rootRef}
			onPointerDown={onPointerDown}
			onPointerUp={onPointerUp}
			onPointerCancel={onPointerUp}
			onLostPointerCapture={onPointerUp}
			onPointerLeave={onPointerLeave}
			className={cn(
				"touch-pan-y [container-type:size] overflow-hidden select-none print:bg-white! print:text-black! [:where(&)]:relative [:where(&)]:h-full [:where(&)]:w-full",
				awake && !still && "cursor-grab active:cursor-grabbing",
				className,
			)}
			style={
				{
					backgroundColor: cssOf(room),
					color: ink,
					"--ink": ink,
					"--room": cssOf(room),
					"--label": label,
					"--accent": cssOf(accent),
					"--text": "clamp(0.9375rem, 1.18cqi, 1.375rem)",
					"--disc": "clamp(5.5rem, 7.8cqi, 8.5rem)",
					"--rest": `(100cqh - ${linesOf(subtitle)} * 1.35 * var(--text) - ${ctaLabel ? "var(--disc)" : "0px"} - 2.75rem - 20px)`,
					"--top": "max(20px, min(4.4cqi, var(--rest) / 2))",
					"--landscape": `min(${(56 / landscape.high).toFixed(2)}cqh, (100cqh - 17.5rem) / ${landscape.high.toFixed(2)}, ${landscape.size})`,
					"--portrait": portrait.size,
				} as CSSProperties
			}
		>
			{phase === "failed" ? <StandIn /> : null}
			<div className="pointer-events-none absolute inset-0 flex flex-col justify-between gap-6 p-[max(20px,4.4cqi)] pt-(--top)">
				{title ? (
					<h1
						ref={titleRef}
						className="max-w-[88cqi] text-[length:max(1.75rem,var(--portrait))] font-black tracking-[-0.045em] [overflow-wrap:anywhere] [@container(min-aspect-ratio:21/20)]:max-w-[44cqi] [@container(min-aspect-ratio:21/20)]:text-[length:max(1.75rem,var(--landscape))]"
						style={{ marginTop: `${over}em`, fontFamily: TITLE_FONT, lineHeight: landscape.leading }}
					>
						{wordsOf(title).map((word, i, words) => (
							<Fragment key={i}>
								{i ? " " : null}
								<span style={{ marginInlineStart: `${-airBefore(word)}em`, marginInlineEnd: `${airBefore(words[i + 1])}em` }}>{word}</span>
							</Fragment>
						))}
					</h1>
				) : (
					<span />
				)}
				{subtitle || ctaLabel ? (
					<div
						ref={footRef}
						className="relative z-1 flex flex-wrap items-end justify-between gap-5 [@container(min-aspect-ratio:21/20)]:w-[min(34cqi,30rem)] [@container(min-aspect-ratio:21/20)]:flex-col [@container(min-aspect-ratio:21/20)]:flex-nowrap [@container(min-aspect-ratio:21/20)]:items-start [@container(min-aspect-ratio:21/20)]:justify-start"
					>
						{subtitle ? (
							<p className="max-w-[27ch] grow basis-[45cqi] text-(length:--text) leading-[1.35] font-medium text-pretty [overflow-wrap:anywhere] [@container(min-aspect-ratio:21/20)]:grow-0 [@container(min-aspect-ratio:21/20)]:basis-auto">{subtitle}</p>
						) : null}
						{ctaLabel ? ctaHref ? <a href={ctaHref} {...call} /> : <button type="button" {...call} /> : null}
					</div>
				) : null}
			</div>
			<div ref={filmRef} aria-hidden className="pointer-events-none absolute inset-0 [--wide:0] [&:dir(rtl)]:-scale-x-100 [&:dir(rtl)]:p-px [@container(min-aspect-ratio:21/20)]:[--wide:1]" />
			{phase === "failed" ? null : (
				<div
					role="application"
					aria-label={metalLabel}
					aria-disabled={!awake}
					tabIndex={awake ? 0 : -1}
					onKeyDown={onKeyDown}
					className="pointer-events-none absolute inset-x-[8cqi] bottom-[17cqh] h-[24cqh] rounded-[2rem] outline-current/60 focus-visible:outline-2 [@container(min-aspect-ratio:21/20)]:start-auto [@container(min-aspect-ratio:21/20)]:end-[4cqi] [@container(min-aspect-ratio:21/20)]:bottom-[8cqh] [@container(min-aspect-ratio:21/20)]:h-[30cqh] [@container(min-aspect-ratio:21/20)]:w-[44cqi]"
				/>
			)}
		</div>
	);
}
