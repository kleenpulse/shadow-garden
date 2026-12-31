"use client";

import { useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type Ref } from "react";
import { useAnimationLoop } from "@/hooks/use-animation-loop";
import { cn } from "@/lib/utils";
import TimelineOverview, { framed, ignoreLongPress } from "./timeline-overview";
import { clock, openFilm, openWave, paintFilm, paintMini, paintRuler, sizeTo, type PaintFrame } from "./timeline-paint";
import TimelineTransport, { type TransportStrings } from "./timeline-transport";
import { clamp, fitView, ladder, levelFor, percent, snapTo, timecode, zoomAbout, type Level, type TimelineMarker, type View } from "./timeline-view";

export type { PaintFrame, TimelineMarker };
export type FollowMode = "off" | "page" | "center";

export interface TimelineStrings extends TransportStrings {
	marker: (label: string) => string;
}

export interface TimelineHandle {
	seek: (time: number) => void;
	play: () => void;
	pause: () => void;
}

export interface TimelineScrubberProps {
	ref?: Ref<TimelineHandle>;
	duration?: number;
	fps?: number;
	markers?: TimelineMarker[];
	paintFrame?: PaintFrame;
	frameAspect?: number;
	filmKey?: string | number;
	wave?: ArrayLike<number>;
	defaultTime?: number;
	autoPlay?: boolean;
	onTimeChange?: (time: number) => void;
	onPlayingChange?: (isPlaying: boolean, pace: number) => void;
	zoom?: number;
	snapThreshold?: number;
	showRuler?: boolean;
	showMarkers?: boolean;
	loop?: boolean;
	playbackRate?: number;
	follow?: FollowMode;
	trackHeight?: number;
	accent?: string;
	label?: string;
	strings?: Partial<TimelineStrings>;
	paused?: boolean;
	reducedMotion?: boolean;
	className?: string;
}

interface Hand {
	x: number;
	grip: number;
	from: number;
	isFree: boolean;
	isArmed: boolean;
}

interface Ask {
	moment: number;
	since: number;
}

interface Scene {
	width: number;
	ratio: number;
	view: View;
	goal: View;
	time: number;
	to: number;
	hand: Hand | null;
	touches: Map<number, number>;
	pinch: { time: number; reach: number; span: number } | null;
	isStale: boolean;
	isSeen: boolean;
	isAway: boolean;
	isMapped: boolean;
	code: string;
	shown: number;
	told: { time: number; isRunning: boolean; pace: number };
	strip: Ask;
	lens: Ask;
}

const NONE: never[] = [];
const MOST_ZOOM = 40;
const EDGE = 28;
const LENS = 7;
const ONCE = [" ", "j", "l"];
const INSIDE = "translate-x-[clamp(var(--at)*-100cqw,-50%,(1-var(--at))*100cqw-100%)]";
const served = (): Ask => ({ moment: Number.NaN, since: 0 });
const WORDS: TimelineStrings = {
	play: "Play",
	pause: "Pause",
	start: "Go to the start",
	end: "Go to the end",
	back: "One frame back",
	forth: "One frame forward",
	closer: "Zoom in",
	wider: "Zoom out",
	marker: (label) => `Go to ${label}`,
};

export default function TimelineScrubber({
	ref,
	duration = 24,
	fps = 30,
	markers = NONE,
	paintFrame,
	frameAspect = 16 / 9,
	filmKey,
	wave,
	defaultTime = 0,
	autoPlay = false,
	onTimeChange,
	onPlayingChange,
	zoom = 1,
	snapThreshold = 10,
	showRuler = true,
	showMarkers = true,
	loop: loops = true,
	playbackRate = 1,
	follow = "page",
	trackHeight = 72,
	accent = "#a855f7",
	label = "Timeline",
	strings,
	paused = false,
	reducedMotion = false,
	className,
}: TimelineScrubberProps) {
	const panel = useRef<HTMLDivElement>(null);
	const viewport = useRef<HTMLDivElement>(null);
	const map = useRef<HTMLDivElement>(null);
	const parts = useRef(new Map<string, HTMLElement>());
	const pins = useRef<HTMLElement[]>([]);
	const retry = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
	const [film] = useState(openFilm);
	const [paintWave] = useState(() => openWave());

	const words = { ...WORDS, ...strings };
	const length = duration > 0 ? duration : 1;
	const rate = Math.max(1, fps);
	const isLong = length >= 3600;
	const steps = ladder(rate);
	const flags = showMarkers ? [...markers].filter(({ time }) => time >= 0 && time <= length).sort((a, b) => a.time - b.time) : NONE;

	const high = clamp(trackHeight, 24, 400);
	const filmTop = (showRuler ? 30 : 0) + (flags.length > 0 ? 30 : showRuler ? LENS + 3 : 22);
	const waveTop = filmTop + high + LENS + 3;
	const waveHigh = wave && wave.length > 0 ? Math.round(high * 0.5) : 0;
	const whole = waveHigh > 0 ? waveTop + waveHigh : filmTop + high + LENS;
	const lensHigh = high + LENS * 2;
	const lensWide = lensHigh * frameAspect;
	const cell = high * clamp(frameAspect, 0.4, 1);

	const [start] = useState(() => clamp(defaultTime, 0, length));
	const [first] = useState((): View => zoomAbout({ from: 0, span: length }, Math.max(1, zoom), start / length, length, Math.max(MOST_ZOOM, zoom)));
	const [isPlaying, setIsPlaying] = useState(autoPlay && !reducedMotion);
	const [pace, setPace] = useState(1);
	const [isHeld, setIsHeld] = useState(false);
	const [said, setSaid] = useState(start);

	const scene = useRef<Scene>({
		width: 0,
		ratio: 1,
		view: first,
		goal: first,
		time: start,
		to: start,
		hand: null,
		touches: new Map(),
		pinch: null,
		isStale: true,
		isSeen: true,
		isAway: false,
		isMapped: false,
		code: "",
		shown: -1,
		told: { time: start, isRunning: isPlaying, pace: 1 },
		strip: served(),
		lens: served(),
	});

	const most = () => Math.max(MOST_ZOOM, zoom, (length * rate * 14) / Math.max(1, scene.current.width));
	const part = <T extends HTMLElement>(name: string) => parts.current.get(name) as T | undefined;
	const gather = () => {
		parts.current.clear();
		for (const node of panel.current?.querySelectorAll<HTMLElement>("[data-part]") ?? []) parts.current.set(node.dataset.part ?? "", node);
		pins.current = [...(viewport.current?.querySelectorAll<HTMLElement>("[data-flag]") ?? NONE)];
	};

	const askAgain = (ask: Ask, moment: number) => {
		const { strip, lens } = scene.current;
		if (ask.moment !== moment) {
			ask.moment = moment;
			ask.since = clock();
		}
		clearTimeout(retry.current);
		retry.current = setTimeout(() => loop.paint(), clamp((clock() - Math.max(strip.since, lens.since)) / 4, 4, 1000));
	};

	const develop = () => {
		const now = scene.current;
		const until = clock() + 5;
		const area = { top: 0, width: high * frameAspect, height: high, ratio: now.ratio };
		const here = levelFor(length, now.width, length / now.view.span, cell);
		const base = levelFor(length, now.width, 1, cell);
		const missing: [level: Level, index: number][] = [];
		film.begin();
		for (const level of !paintFrame ? NONE : here.depth > 0 ? [here, base] : [base]) {
			const isBase = level === base;
			const from = isBase ? 0 : Math.max(0, Math.floor(now.view.from / level.each));
			const until = isBase ? level.count : Math.min(level.count, Math.ceil((now.view.from + now.view.span) / level.each));
			for (let i = from; i < until; i++) if (!film.has(level, i)) missing.push([level, i]);
		}
		for (const [level, i] of missing) {
			if (clock() > until) return true;
			if (!paintFrame || !film.develop(level, i, paintFrame, area)) {
				askAgain(now.strip, (i + 0.5) * level.each);
				return false;
			}
			now.strip.moment = Number.NaN;
			now.isStale = true;
		}
		if (!now.isMapped) drawChart(base);
		return false;
	};

	const drawChart = (base: Level) => {
		const now = scene.current;
		const chart = part<HTMLCanvasElement>("chart");
		const context = chart && sizeTo(chart, chart.offsetWidth, chart.offsetHeight, now.ratio);
		if (!context) return;
		now.isMapped = true;
		const area = { top: 2, width: chart.offsetWidth, height: chart.offsetHeight - 4, ratio: now.ratio };
		context.clearRect(0, 0, area.width, chart.offsetHeight);
		if (paintFrame) paintMini(context, film, base, frameAspect, { ...area, height: chart.offsetHeight });
		else if (wave) paintWave(context, wave, levelFor(length, area.width, 1, 3.5), { from: 0, span: length }, area, getComputedStyle(chart).color, 0.5);
	};

	const drawLanes = () => {
		const now = scene.current;
		const { width, ratio, view } = now;
		const lanes = part<HTMLCanvasElement>("lanes");
		if (!lanes || width < 2) return false;
		const { color, fontFamily } = getComputedStyle(lanes);
		const context = sizeTo(lanes, width, whole, ratio);
		if (!context) return false;
		context.clearRect(0, 0, width, whole);
		if (showRuler) paintRuler(context, steps, view, length, rate, { top: 0, width, height: 26, ratio }, color, fontFamily);
		const isDeveloping = paintFilm(context, film, levelFor(length, width, length / view.span, cell), view, length, { top: filmTop, width, height: high, ratio }, color);
		const played = part<HTMLCanvasElement>("played");
		const over = played && waveHigh > 0 ? sizeTo(played, width, waveHigh, ratio) : null;
		if (wave && over) {
			const level = levelFor(length, width, length / view.span, 3.5);
			paintWave(context, wave, level, view, { top: waveTop, width, height: waveHigh, ratio }, color, 0.3);
			over.clearRect(0, 0, width, waveHigh);
			paintWave(over, wave, level, view, { top: 0, width, height: waveHigh, ratio }, accent, 1);
		}
		for (const [i, { time }] of flags.entries()) {
			const share = (time - view.from) / view.span;
			const next = i + 1 < flags.length ? (flags[i + 1].time - view.from) / view.span : 1;
			const node = pins.current[i];
			if (!node) continue;
			node.style.left = percent(share);
			node.style.width = percent(Math.max(0, Math.min(1, next) - share));
			node.style.visibility = share < -0.001 || share > 1.001 ? "hidden" : "";
		}
		const { left, right, window } = framed(view, length);
		for (const [name, side] of [["window", window], ["before", { width: left }], ["after", { width: right }]] as const) {
			const node = part(name);
			if (node) Object.assign(node.style, side);
		}
		return isDeveloping;
	};

	const draw = () => {
		const now = scene.current;
		const { width, view, time } = now;
		if (width < 2) return false;
		let isDeveloping = false;
		if (now.isStale) {
			now.isStale = false;
			isDeveloping = drawLanes();
		}
		const share = (time - view.from) / view.span;
		const head = part("head");
		if (head) {
			head.style.setProperty("--at", share.toFixed(5));
			head.style.visibility = share < -0.002 || share > 1.002 ? "hidden" : "";
		}
		const played = part("played");
		if (played) played.style.clipPath = `inset(0 ${percent(clamp(1 - share, 0, 1))} 0 0)`;
		const tick = part("tick");
		if (tick) tick.style.transform = `translateX(${percent(time / length)})`;

		const picture = part<HTMLCanvasElement>("picture");
		if (picture && paintFrame && now.shown !== time) {
			const context = sizeTo(picture, lensWide, lensHigh, now.ratio);
			if (context && paintFrame(context, time, lensWide, lensHigh, true) !== false) {
				now.shown = time;
				now.lens.moment = Number.NaN;
				part("lens")?.style.setProperty("opacity", "1");
			} else askAgain(now.lens, time);
		}

		const code = timecode(time, rate, isLong);
		if (code !== now.code) {
			for (const node of [part("code"), part("time")])
				for (let i = 0; i < code.length; i++) if (code[i] !== now.code[i] && node?.children[i]) node.children[i].textContent = code[i];
			now.code = code;
		}
		const reach = 0.5 / rate;
		for (let i = 0; i < flags.length; i++) pins.current[i]?.toggleAttribute("data-on", Math.abs(flags[i].time - time) < reach);
		return isDeveloping;
	};

	const scrub = () => {
		const now = scene.current;
		if (!now.hand) return;
		const { x, grip, isFree } = now.hand;
		const time = now.view.from + ((x - grip) / now.width) * now.view.span;
		const caught = isFree ? null : snapTo(time, flags, (snapThreshold / now.width) * now.view.span);
		now.to = clamp(caught ? caught.time : Math.round(time * rate) / rate, 0, length);
	};

	const tell = (isOn: boolean, way: number) => {
		const { told, hand } = scene.current;
		const isRunning = isOn && !hand?.isArmed;
		if (told.isRunning === isRunning && (told.pace === way || !isRunning)) return;
		Object.assign(told, { isRunning, pace: way });
		onPlayingChange?.(isRunning, way);
	};

	const stop = () => {
		tell(false, 1);
		setIsPlaying(false);
		setPace(1);
	};

	const advance = (dt: number) => {
		const now = scene.current;
		const isQuick = paused || reducedMotion;
		if (now.time !== now.to) {
			now.time = isQuick ? now.to : now.time + (now.to - now.time) * (1 - Math.exp(-(now.hand ? 30 : 10) * dt));
			if (Math.abs(now.to - now.time) * now.width < 0.2 * now.view.span) now.time = now.to;
			return true;
		}
		if (!isPlaying || paused || now.hand) return false;
		const next = now.time + dt * playbackRate * pace;
		const isPast = next >= length || next < 0;
		now.time = !isPast ? next : loops ? ((next % length) + length) % length : clamp(next, 0, length);
		now.to = now.time;
		if (isPast && !loops) stop();
		return true;
	};

	const look = (dt: number) => {
		const now = scene.current;
		const { hand, view, time } = now;
		const isWhole = now.goal.span >= length - 1e-6;
		if (hand?.isArmed && !isWhole) {
			const pull = hand.x < EDGE ? hand.x - EDGE : hand.x > now.width - EDGE ? hand.x - now.width + EDGE : 0;
			if (pull !== 0) {
				const moved = fitView({ from: view.from + view.span * clamp(pull / 40, -1.4, 1.4) * dt, span: view.span }, length, most());
				if (moved.from !== view.from) {
					now.view = now.goal = moved;
					now.isStale = true;
					scrub();
					return true;
				}
			}
		} else if (!hand && !isWhole && isPlaying && !paused && follow !== "off") {
			const share = (time - view.from) / view.span;
			if (share >= 0 && share <= 1 - EDGE / now.width) now.isAway = false;
			else if (!now.isAway && follow === "page") now.goal = fitView({ from: time - (now.goal.span * EDGE) / now.width, span: now.goal.span }, length, most());
			if (!now.isAway && follow === "center") now.goal = fitView({ from: time - now.goal.span / 2, span: now.goal.span }, length, most());
		}
		const { goal } = now;
		if (view.from === goal.from && view.span === goal.span) return false;
		const share = paused || reducedMotion ? 1 : 1 - Math.exp(-15 * dt);
		const next = { from: view.from + (goal.from - view.from) * share, span: view.span + (goal.span - view.span) * share };
		const isNear = Math.abs(next.from - goal.from) + Math.abs(next.span - goal.span) < goal.span * 0.0004;
		now.view = isNear || share === 1 ? goal : next;
		now.isStale = true;
		return true;
	};

	const loop = useAnimationLoop({
		target: viewport,
		onResize: ({ dpr }) => {
			const now = scene.current;
			const width = viewport.current?.offsetWidth ?? 0;
			if (width < 2 || (width === now.width && dpr === now.ratio)) return;
			if (dpr !== now.ratio) film.clear();
			Object.assign(now, { width, ratio: dpr, isStale: true, isMapped: false, shown: -1 });
			draw();
		},
		onFrame: ({ dt }) => {
			const now = scene.current;
			if (now.width < 2) return false;
			const isRolling = advance(dt);
			const isLooking = look(dt);
			const isPainting = now.isSeen && develop();
			const isDeveloping = now.isSeen && draw();
			if (isDeveloping) now.isStale = true;
			if (now.time !== now.told.time) {
				now.told.time = now.time;
				onTimeChange?.(now.time);
			}
			const isRunning = isPlaying && !paused && !now.hand;
			if (isRunning ? Math.floor(now.time) !== Math.floor(said) : now.time === now.to && now.time !== said) setSaid(now.time);
			return isRolling || isLooking || isPainting || isDeveloping || isRunning ? undefined : false;
		},
	});

	const seek = (time: number) => {
		const now = scene.current;
		now.to = clamp(Math.round(time * rate) / rate, 0, length);
		now.isAway = false;
		const share = (now.to - now.goal.from) / now.goal.span;
		if (share < 0.04 || share > 0.96) now.goal = fitView({ from: now.to - now.goal.span / 2, span: now.goal.span }, length, most());
		loop.paint();
	};
	const play = (way = 1) => {
		const now = scene.current;
		if (way > 0 && now.time >= length - 0.5 / rate) now.time = now.to = 0;
		if (way < 0 && now.time <= 0.5 / rate) now.time = now.to = length;
		tell(true, way);
		setPace(way);
		setIsPlaying(true);
	};
	const toggle = () => (isPlaying ? stop() : play());
	const step = (frames: number) => {
		stop();
		seek(scene.current.to + frames / rate);
	};
	const jump = (way: 1 | -1) => {
		const { to } = scene.current;
		const ahead = flags.filter(({ time }) => (time - to) * way > 0.5 / rate);
		const next = way > 0 ? ahead[0] : ahead[ahead.length - 1];
		seek(next ? next.time : way > 0 ? length : 0);
	};
	const zoomBy = (factor: number, at?: number) => {
		const now = scene.current;
		now.goal = zoomAbout(now.goal, factor, at ?? clamp((now.time - now.goal.from) / now.goal.span, 0, 1), length, most());
		loop.paint();
	};
	const lookAt = (view: View) => {
		scene.current.goal = view;
		scene.current.isAway = true;
		loop.paint();
	};

	const toX = (event: { clientX: number }, node: HTMLElement | null) => {
		const rect = node?.getBoundingClientRect();
		return node && rect ? ((event.clientX - rect.left) * node.offsetWidth) / (rect.width || 1) : 0;
	};

	const onWheel = (event: WheelEvent) => {
		const now = scene.current;
		const unit = event.deltaMode === 1 ? 18 : 1;
		if (event.ctrlKey || event.metaKey) {
			event.preventDefault();
			const isChart = event.currentTarget === map.current;
			zoomBy(Math.exp(clamp(-event.deltaY * unit, -90, 90) * 0.006), isChart ? undefined : clamp(toX(event, viewport.current) / now.width, 0, 1));
			return;
		}
		const push = event.shiftKey && event.deltaX === 0 ? event.deltaY : Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : 0;
		if (push === 0 || now.goal.span >= length - 1e-6) return;
		event.preventDefault();
		lookAt(fitView({ from: now.goal.from + ((push * unit) / now.width) * now.goal.span, span: now.goal.span }, length, most()));
	};

	const pinch = () => {
		const now = scene.current;
		const [a, b] = [...now.touches.values()];
		const reach = Math.max(24, Math.abs(a - b));
		const middle = (a + b) / 2 / now.width;
		if (!now.pinch) {
			now.pinch = { time: now.view.from + middle * now.view.span, reach, span: now.view.span };
			return;
		}
		const span = clamp((now.pinch.span * now.pinch.reach) / reach, length / most(), length);
		now.view = now.goal = fitView({ from: now.pinch.time - middle * span, span }, length, most());
		now.isStale = now.isAway = true;
		loop.paint();
	};

	const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
		if (event.button !== 0 || (event.target as Element).closest("button")) return;
		const now = scene.current;
		const isTouch = event.pointerType === "touch";
		const x = toX(event, viewport.current);
		if (event.isTrusted) event.currentTarget.setPointerCapture(event.pointerId);
		if (isTouch) now.touches.set(event.pointerId, x);
		if (now.touches.size === 2) {
			if (now.hand) now.to = now.time;
			now.hand = null;
			now.pinch = null;
			tell(isPlaying, pace);
			pinch();
			return;
		}
		if (!event.isPrimary) return;
		const head = ((now.time - now.view.from) / now.view.span) * now.width;
		const box = event.currentTarget.getBoundingClientRect();
		const y = ((event.clientY - box.top) * event.currentTarget.offsetHeight) / (box.height || 1);
		const isLens = paintFrame !== undefined && y > filmTop - LENS && y < filmTop + high + LENS;
		const isOnHead = Math.abs(x - head) < (isLens ? lensWide / 2 : 12);
		now.hand = { x, from: x, grip: isOnHead ? x - head : 0, isFree: event.altKey, isArmed: !isTouch };
		setIsHeld(!isTouch);
		tell(isPlaying, pace);
		if (!isTouch) scrub();
		loop.paint();
	};
	const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
		const now = scene.current;
		const x = toX(event, viewport.current);
		if (now.touches.has(event.pointerId)) now.touches.set(event.pointerId, x);
		if (now.touches.size > 1) {
			pinch();
			return;
		}
		const ghost = part("ghost");
		if (ghost && !now.hand) {
			ghost.style.transform = `translateX(${percent(x / now.width)})`;
			ghost.style.opacity = event.pointerType === "mouse" && !(event.target as Element).closest("button") ? "1" : "0";
		}
		if (!now.hand || !event.isPrimary) return;
		now.hand.x = x;
		now.hand.isFree = event.altKey;
		if (!now.hand.isArmed) {
			if (Math.abs(x - now.hand.from) < 6) return;
			now.hand.isArmed = true;
			setIsHeld(true);
			tell(isPlaying, pace);
		}
		if (ghost) ghost.style.opacity = "0";
		scrub();
		loop.paint();
	};
	const onPointerUp = (event: PointerEvent<HTMLDivElement>) => {
		const now = scene.current;
		now.touches.delete(event.pointerId);
		if (now.touches.size < 2) now.pinch = null;
		if (!now.hand || !event.isPrimary) return;
		if (event.type === "pointerup" && !now.hand.isArmed) {
			now.hand.grip = 0;
			scrub();
		}
		now.hand = null;
		setIsHeld(false);
		tell(isPlaying, pace);
		loop.paint();
	};

	const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
		const isOnFlag = (event.target as Element).closest("button") !== null;
		if ((isOnFlag && event.key === " ") || event.altKey || event.ctrlKey || event.metaKey) return;
		const frames = event.shiftKey ? rate : 1;
		const shuttle = (way: 1 | -1) => play(isPlaying && Math.sign(pace) === way ? clamp(pace * 2, -8, 8) : way);
		const keys: Record<string, () => void> = {
			" ": toggle,
			ArrowLeft: () => step(-frames),
			ArrowRight: () => step(frames),
			ArrowUp: () => jump(1),
			ArrowDown: () => jump(-1),
			Home: () => seek(0),
			End: () => seek(length),
			j: () => shuttle(-1),
			k: stop,
			l: () => shuttle(1),
			"+": () => zoomBy(1.6),
			"=": () => zoomBy(1.6),
			"-": () => zoomBy(1 / 1.6),
			"0": () => zoomBy(1 / 1e6),
		};
		const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
		const act = keys[key];
		if (!act) return;
		event.preventDefault();
		if (!event.repeat || !ONCE.includes(key)) act();
	};

	const restale = () => {
		Object.assign(scene.current, { isStale: true, isMapped: false });
		loop.paint();
	};

	const wheel = useRef(onWheel);
	useImperativeHandle(ref, () => ({ seek, play: () => play(), pause: stop }));
	useLayoutEffect(() => {
		wheel.current = onWheel;
		gather();
		Object.assign(scene.current, { code: "", shown: -1 });
		if (scene.current.isSeen && draw()) scene.current.isStale = true;
		loop.paint();
	});
	useLayoutEffect(() => {
		Object.assign(scene.current, { isStale: true, isMapped: false });
	}, [length, rate, high, frameAspect, showRuler, showMarkers, markers, wave, accent]);
	useLayoutEffect(() => {
		film.clear();
		scene.current.shown = -1;
	}, [film, length, high, frameAspect, filmKey]);
	useLayoutEffect(() => {
		const now = scene.current;
		const time = clamp(now.time, 0, length);
		Object.assign(now, { time, to: time, goal: zoomAbout({ from: 0, span: length }, Math.max(1, zoom), time / length, length, Math.max(MOST_ZOOM, zoom)) });
		if (now.view.span > length || now.view.from + now.view.span > length) now.view = now.goal;
	}, [length, zoom]);
	useEffect(() => {
		const nodes = [viewport.current, map.current];
		const hear = (event: WheelEvent) => wheel.current(event);
		for (const node of nodes) node?.addEventListener("wheel", hear, { passive: false });
		return () => {
			for (const node of nodes) node?.removeEventListener("wheel", hear);
			clearTimeout(retry.current);
		};
	}, []);
	useEffect(() => {
		if (!viewport.current) return;
		const watch = new IntersectionObserver((entries) => {
			const now = scene.current;
			now.isSeen = entries[entries.length - 1].isIntersecting;
			if (!now.isSeen) return;
			now.isStale = true;
			loop.paint();
		});
		watch.observe(viewport.current);
		return () => watch.disconnect();
	}, [loop]);

	const share = (start - first.from) / first.span;
	const code = timecode(said, rate, isLong);
	const reached = flags.find(({ time }) => Math.abs(time - said) < 0.5 / rate);
	const signs = [...code];
	const room = signs.reduce((sum, sign) => sum + (sign === ":" ? 0.5 : 1), 0);
	const needle: CSSProperties = { background: accent };
	return (
		<div ref={panel} className={cn("@container flex w-full flex-col gap-3 rounded-2xl bg-current/4 p-3 select-none", className)}>
			<TimelineTransport
				code={code}
				length={timecode(length, rate, isLong)}
				pace={pace}
				isPlaying={isPlaying}
				accent={accent}
				words={words}
				onToggle={toggle}
				onStep={step}
				onEnd={(isLast) => seek(isLast ? length : 0)}
				onZoom={(factor) => zoomBy(factor)}
			/>
			<div
				ref={viewport}
				dir="ltr"
				onKeyDown={onKeyDown}
				onPointerDown={onPointerDown}
				onPointerMove={onPointerMove}
				onPointerUp={onPointerUp}
				onPointerCancel={onPointerUp}
				onContextMenu={ignoreLongPress}
				onPointerLeave={() => {
					const ghost = part("ghost");
					if (ghost) ghost.style.opacity = "0";
				}}
				className={cn("relative isolate touch-pan-y [container-type:inline-size]", isHeld ? "cursor-grabbing" : "cursor-pointer")}
				style={{ height: whole }}
			>
				<div
					role="slider"
					tabIndex={0}
					aria-label={label}
					aria-valuemin={0}
					aria-valuemax={length}
					aria-valuenow={Number(said.toFixed(3))}
					aria-valuetext={reached ? `${code}, ${reached.label}` : code}
					className="absolute inset-0 rounded-lg outline-offset-4 outline-current/60 focus-visible:outline-2"
				>
					<canvas data-part="lanes" aria-hidden="true" onTransitionEnd={restale} className="absolute inset-0 size-full [transition:color_1ms]!" />
					{waveHigh > 0 ? <canvas data-part="played" aria-hidden="true" className="absolute left-0 w-full" style={{ top: waveTop, height: waveHigh, clipPath: `inset(0 ${percent(1 - share)} 0 0)` }} /> : null}

					<div data-part="ghost" className="pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-150">
						<div className="absolute bottom-0 left-0 w-px bg-current/45" style={{ top: showRuler ? 14 : 4 }} />
					</div>

					<div data-part="head" className="pointer-events-none absolute inset-0 z-10 translate-x-[calc(var(--at)*100%)]" style={{ "--at": share } as CSSProperties}>
						<div className="absolute left-0 w-0.5 -translate-x-1/2 forced-color-adjust-none" style={{ ...needle, top: 12, bottom: 0 }} />
						{paintFrame ? (
							<div data-part="lens" className={cn("absolute left-0 opacity-0 transition-opacity duration-200 motion-reduce:transition-none", INSIDE)} style={{ top: filmTop - LENS, width: lensWide, height: lensHigh }}>
								<div
									className={cn("size-full overflow-hidden rounded-xl bg-neutral-800 shadow-[0_10px_28px_-6px_rgb(0_0_0/0.6),0_0_0_1px_rgb(0_0_0/0.4)] transition-[scale] duration-200 motion-reduce:transition-none", isHeld && "scale-105")}
								>
									<canvas data-part="picture" aria-hidden="true" className="size-full" />
									<div className="absolute inset-0 rounded-xl shadow-[inset_0_0_0_2.5px_#fff,inset_0_0_0_3.5px_rgb(0_0_0/0.35),inset_0_14px_18px_-12px_rgb(255_255_255/0.5)]" />
								</div>
							</div>
						) : null}
						<div className={cn("absolute top-0 left-0 flex h-5 items-center justify-center overflow-hidden rounded-md text-xs font-medium text-white forced-color-adjust-none transition-[width] duration-200 motion-reduce:transition-none", INSIDE)} style={{ ...needle, width: isHeld ? `calc(${room}ch + 1.375rem)` : "0.75rem" }}>
							<span data-part="time" className={cn("flex transition-opacity duration-150", isHeld ? "opacity-100" : "opacity-0")}>
								{signs.map((sign, i) => (
									<span key={i} className={cn("inline-block text-center", sign === ":" ? "w-[0.5ch]" : "w-[1ch]")}>{sign}</span>
								))}
							</span>
						</div>
					</div>
				</div>

				{flags.map(({ id, time, label: name, color }, i) => (
					<div
						key={id}
						data-flag=""
						className="group @container pointer-events-none absolute"
						style={{ "--tint": color ?? accent, top: showRuler ? 32 : 0, left: percent((time - first.from) / first.span), width: percent(Math.max(0, ((flags[i + 1]?.time ?? first.from + first.span) - time) / first.span)) } as CSSProperties}
					>
						<button
							type="button"
							title={name}
							aria-label={words.marker(name)}
							onClick={() => seek(time)}
							className="pointer-events-auto flex h-5 max-w-[calc(100%-3px)] min-w-2.5 items-center overflow-hidden rounded-r-md bg-[color-mix(in_oklab,var(--tint)_24%,transparent)] text-[11px] leading-none outline-(--tint) transition-colors duration-200 group-data-on:bg-(--tint) group-data-on:text-black hover:bg-[color-mix(in_oklab,var(--tint)_42%,transparent)] group-data-on:hover:bg-(--tint) focus-visible:outline-2"
						>
							<span className="h-full w-0.5 shrink-0 bg-(--tint)" />
							<span dir="auto" className="hidden min-w-0 truncate px-1.5 @[3rem]:block">{name}</span>
						</button>
						<div className="absolute top-5 left-0 w-0.5 bg-(--tint) opacity-45 transition-opacity group-data-on:opacity-100" style={{ height: whole - (showRuler ? 52 : 20) }} />
					</div>
				))}
			</div>

			<TimelineOverview ref={map} length={length} start={start} first={first} needle={needle} most={most} goal={() => scene.current.goal} onGoal={lookAt} />
		</div>
	);
}
