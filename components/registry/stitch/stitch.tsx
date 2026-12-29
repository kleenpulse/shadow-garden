"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent, type PointerEvent, type Ref } from "react";
import { useAnimationLoop } from "@/hooks/use-animation-loop";
import { cn } from "@/lib/utils";
import { planeOf, readLayout, type Layout } from "./stitch-digitize";
import { createEngine, type Engine, type Look, type Rgb, type Sheet } from "./stitch-engine";
import { createScene, type Scene, type Settings } from "./stitch-scene";

export interface StitchProps {
	text: string;
	as?: "h1" | "h2" | "h3" | "p";
	thread?: string;
	cloth?: string;
	sheen?: number;
	loft?: number;
	threads?: number;
	weave?: number;
	pucker?: number;
	duration?: number;
	lamp?: number;
	drift?: number;
	give?: number;
	loose?: boolean;
	threadLabel?: string;
	formatProgress?: (percent: number) => string;
	onSewn?: () => void;
	paused?: boolean;
	reducedMotion?: boolean;
	className?: string;
}

type Phase = "starting" | "laying" | "ready" | "failed";
type Kit = { canvas: HTMLCanvasElement; engine: Engine; scene: Scene; placed: string; told: Phase };

const COLORS = { thread: "#cf2f1d", cloth: "#b8cce2" };
const NUMBERS = { sheen: 1, loft: 0.14, threads: 78, weave: 1, pucker: 1, duration: 3.6, lamp: 2.6, drift: 14, give: 0.2 };
const HEX = /^#?([\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/i;
const PLAIN_ROWS = "repeating-linear-gradient(98deg, #0000 0 2px, #0003 2px 3px, #0000 3px 7px, #fff3 7px 8px), repeating-linear-gradient(#fff4 0 1px, #0000 1px 2px, #0005 2px 4px)";
const PLAIN_WEAVE = "repeating-linear-gradient(90deg, #0002 0 1px, #0000 1px 4px), repeating-linear-gradient(#0002 0 1px, #fff2 1px 2px, #0000 2px 4px)";
const CORNERS = ["top-0 left-0", "top-0 left-full", "top-full left-full", "top-full left-0"];
const TYPING_PAUSE = 120;
const MOST_PIXELS = 3e6;
const GRIP = 44;
const SWIPE = 8;
const NOBODY = { id: -1, x: 0, y: 0, plays: false };
const STEPS: Record<string, number> = { ArrowLeft: -3, ArrowDown: -3, PageDown: -15, ArrowRight: 3, ArrowUp: 3, PageUp: 15, Home: -100, End: 100 };

const within = (low: number, value: number, high: number) => Math.min(high, Math.max(low, value));
const numberOf = (name: keyof typeof NUMBERS, value: number, low: number, high: number) => within(low, Number.isFinite(value) ? value : NUMBERS[name], high);
const onPixels = (from: number, to: number, size: number, dpr: number) => (Math.abs(to - from - size) < 1 ? (Math.round(to * dpr) - Math.round(from * dpr)) / dpr : size);

const toHex = (color: string, fallback: string) => {
	const digits = HEX.exec(String(color).trim())?.[1];
	if (!digits) console.warn(`Stitch needs a hex color, not "${color}". It uses ${fallback}.`);
	const given = digits ?? fallback.slice(1);
	return `#${(given.length < 5 ? given.replace(/./g, "$&$&") : given).slice(0, 6)}`;
};
const partsOf = (hex: string) => [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16) / 255);
const toLinear = (hex: string) => partsOf(hex).map((part) => part ** 2) as Rgb;
const toCss = (color: Rgb, alpha: number) => `rgb(${color.map((part) => Math.round(Math.sqrt(part) * 255)).join(" ")} / ${alpha})`;

const chalkOn = ([r, g, b]: Rgb): Rgb => {
	const light = r * 0.21 + g * 0.72 + b * 0.07 > 0.18;
	const mark = (part: number) => (light ? part * part * 0.17 : 0.6 + part * 0.4);
	return [mark(r), mark(g), mark(b)];
};

const lightOf = (hex: string) => {
	const [r, g, b] = partsOf(hex).map((part) => (part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4));
	return r * 0.2126 + g * 0.7152 + b * 0.0722 + 0.05;
};
const readableOn = (ground: string, ink: string) => {
	const [under, over] = [lightOf(ground), lightOf(ink)];
	return Math.max(under, over) / Math.min(under, over) >= 4.5 ? ink : under > 0.229 ? "#000" : "#fff";
};

const signature = ({ font, spacing, direction, lines }: Layout, sheet: Sheet) => {
	const words = lines.flatMap(({ glyphs }) => glyphs.map(({ sign }) => sign)).join("");
	const places = lines.map(({ baseline, glyphs }) => [baseline, ...glyphs.map(({ x }) => x)].map((place) => place.toFixed(1)));
	return [...Object.values(sheet), font, document.fonts.check(font, words), spacing, direction, words, ...places].join("~");
};

type LooseThreadProps = {
	ref: Ref<HTMLDivElement>;
	awake: boolean;
	color: string;
	label: string;
	format: (percent: number) => string;
	onPull: (event: PointerEvent) => void;
	onDrop: () => void;
	onHold: (percent: number) => void;
	onMend: () => void;
};

function LooseThread({ ref, awake, color, label, format, onPull, onDrop, onHold, onMend }: LooseThreadProps) {
	const held = useRef(-1);

	const take = (event: PointerEvent<HTMLDivElement>) => {
		if (!awake || !event.isPrimary || event.button !== 0) return;
		event.preventDefault();
		event.currentTarget.setPointerCapture(event.pointerId);
		held.current = event.pointerId;
		onPull(event);
	};
	const pull = (event: PointerEvent) => {
		if (held.current !== event.pointerId) return;
		if (!(event.buttons & 1)) drop(event);
		else if (awake) onPull(event);
	};
	const drop = (event: PointerEvent) => {
		if (held.current !== event.pointerId) return;
		held.current = -1;
		onDrop();
	};
	const stay = (event: MouseEvent) => {
		event.preventDefault();
		event.stopPropagation();
	};
	const press = (event: KeyboardEvent) => {
		const step = STEPS[event.key];
		if (!awake || !step || event.altKey || event.ctrlKey || event.metaKey) return;
		event.preventDefault();
		const percent = Number(event.currentTarget.getAttribute("aria-valuenow"));
		onHold(within(1, percent + (event.repeat ? Math.sign(step) : step), 100));
	};

	return (
		<div
			ref={ref}
			role="slider"
			tabIndex={awake ? 0 : -1}
			aria-disabled={!awake}
			aria-label={label}
			aria-valuemin={1}
			aria-valuemax={100}
			aria-valuenow={100}
			aria-valuetext={format(100)}
			onPointerDown={take}
			onPointerMove={pull}
			onPointerUp={drop}
			onPointerCancel={drop}
			onLostPointerCapture={drop}
			onKeyDown={press}
			onBlur={onMend}
			onClick={stay}
			className={cn(
				"absolute top-0 left-0 size-11 touch-none rounded-full outline-none focus-visible:ring-2 focus-visible:ring-current print:hidden forced-colors:hidden",
				awake && "cursor-grab active:cursor-grabbing",
			)}
			style={{ color }}
		/>
	);
}

export default function Stitch({
	text,
	as: Tag = "h2",
	thread = COLORS.thread,
	cloth = COLORS.cloth,
	sheen = NUMBERS.sheen,
	loft = NUMBERS.loft,
	threads = NUMBERS.threads,
	weave = NUMBERS.weave,
	pucker = NUMBERS.pucker,
	duration = NUMBERS.duration,
	lamp = NUMBERS.lamp,
	drift = NUMBERS.drift,
	give = NUMBERS.give,
	loose = true,
	threadLabel = "Loose thread",
	formatProgress = (percent) => `${percent} percent sewn`,
	onSewn,
	paused = false,
	reducedMotion = false,
	className,
}: StitchProps) {
	const film = useRef<HTMLDivElement>(null);
	const word = useRef<HTMLHeadingElement>(null);
	const grip = useRef<HTMLDivElement | null>(null);
	const spot = useRef("");
	const kit = useRef<Kit | null>(null);
	const sharpness = useRef(0);
	const swipe = useRef(NOBODY);
	const stale = useRef(true);
	const broken = useRef(false);
	const sewnText = useRef("");
	const [phase, setPhase] = useState<Phase>("starting");
	const [whole, setWhole] = useState(false);
	const [tiny, setTiny] = useState(false);
	const [epoch, setEpoch] = useState(0);

	const ink = useMemo(() => toHex(thread, COLORS.thread), [thread]);
	const ground = useMemo(() => toHex(cloth, COLORS.cloth), [cloth]);
	const chalk = useMemo(() => chalkOn(toLinear(ground)), [ground]);
	const small = useMemo(() => readableOn(ground, ink), [ground, ink]);
	const look = useMemo<Look>(
		() => ({ thread: toLinear(ink), cloth: toLinear(ground), chalk, sheen: numberOf("sheen", sheen, 0, 4), loft: numberOf("loft", loft, 0, 0.5), pucker: numberOf("pucker", pucker, 0, 4) }),
		[ink, ground, chalk, sheen, loft, pucker],
	);
	const settings = useMemo<Settings>(
		() => ({
			duration: numberOf("duration", duration, 0, 60),
			lamp: numberOf("lamp", lamp, 0.4, 10),
			drift: reducedMotion ? 0 : numberOf("drift", drift, 0, 120),
			give: numberOf("give", give, 0.05, 2),
			loose,
			still: reducedMotion,
			paused,
		}),
		[duration, lamp, drift, give, loose, reducedMotion, paused],
	);
	const grain = useMemo(() => ({ threads: numberOf("threads", threads, 20, 160), weave: numberOf("weave", weave, 0.3, 4) }), [threads, weave]);
	const latest = useRef({ look, grain, onSewn, formatProgress });
	const awake = whole && phase === "ready" && !paused;

	const arrange = (current: Kit) => {
		const [frame, node, dpr] = [film.current, word.current, sharpness.current];
		if (!frame || !node || frame.offsetWidth < 2 || frame.offsetHeight < 2) return true;
		const plane = planeOf(frame);
		const layout = plane && readLayout(node, plane);
		if (!layout) return false;
		const { left, right, top, bottom } = frame.getBoundingClientRect();
		const [width, height] = [onPixels(left, right, frame.offsetWidth, dpr), onPixels(top, bottom, frame.offsetHeight, dpr)];
		const ratio = Math.min(dpr, Math.max(1, Math.sqrt(MOST_PIXELS / (width * height))));
		const pitch = Math.max(ratio > 1 ? 1.5 : 2, layout.size / latest.current.grain.threads);
		const sheet: Sheet = { width, height, ratio, em: layout.size, pitch, weave: latest.current.grain.weave };
		const next = signature(layout, sheet);
		if (next === current.placed) return true;
		current.placed = next;
		current.canvas.style.objectFit = "";
		current.scene.begin(layout, sheet);
		return true;
	};

	const loop = useAnimationLoop({
		target: film,
		halted: paused && phase === "ready",
		haltOffscreen: true,
		dpr: 2,
		onResize: ({ dpr }) => {
			const { offsetWidth = 0, offsetHeight = 0 } = film.current ?? {};
			if (offsetWidth < 2 || offsetHeight < 2) return kit.current?.scene.drop();
			sharpness.current = dpr;
			stale.current = true;
		},
		onFrame: ({ dt }) => {
			const current = kit.current;
			const state = current?.engine.state();
			if (broken.current || state === "failed") {
				setPhase("failed");
				return false;
			}
			if (!current || sharpness.current === 0) return false;
			if (state === "compiling") return;
			if (stale.current && !arrange(current)) return;
			stale.current = false;
			const moves = current.scene.step(paused ? 0 : dt, settings);
			if (!current.scene.laid()) return;
			current.scene.draw();
			if (current.told === "starting") {
				if (settings.still) current.canvas.style.transition = "none";
				current.canvas.style.opacity = "1";
			}
			const now = current.scene.busy() ? "laying" : "ready";
			if (now !== current.told) setPhase((current.told = now));
			return moves ? undefined : false;
		},
		gl: () => kit.current?.engine.gl,
	});
	const layAgain = useCallback(() => {
		stale.current = true;
		loop.paint();
	}, [loop]);
	useAnimationLoop({ target: word, halted: true, paintWhenHalted: false, resizeDebounceMs: TYPING_PAUSE, onResize: layAgain, deps: [Tag] });

	useLayoutEffect(() => {
		latest.current.look = look;
		kit.current?.engine.wear(look);
		loop.paint();
	}, [look, loop]);

	useLayoutEffect(() => {
		latest.current.grain = grain;
		layAgain();
	}, [grain, layAgain]);

	useLayoutEffect(() => {
		Object.assign(latest.current, { onSewn, formatProgress });
	}, [onSewn, formatProgress]);

	useLayoutEffect(() => {
		if (paused) kit.current?.scene.drop();
		loop.paint();
	}, [settings, paused, loop]);

	useEffect(() => {
		const timer = setTimeout(layAgain, TYPING_PAUSE);
		return () => clearTimeout(timer);
	}, [text, className, layAgain]);

	const say = useCallback((percent: number) => {
		grip.current?.setAttribute("aria-valuenow", `${percent}`);
		grip.current?.setAttribute("aria-valuetext", latest.current.formatProgress(percent));
	}, []);

	useEffect(() => {
		const frame = film.current;
		if (!frame) return;
		const canvas = document.createElement("canvas");
		canvas.className = "absolute inset-0 size-full object-cover opacity-0 transition-opacity duration-500 motion-reduce:transition-none";
		const engine = createEngine(canvas, latest.current.look);
		broken.current = !engine;
		loop.start();
		if (!engine) return;
		frame.append(canvas);
		const written = () => word.current?.textContent ?? "";
		const events = {
			thin: setTiny,
			whole: (done: boolean, sewn = false) => {
				setWhole(done);
				if (!sewn) return;
				sewnText.current = written();
				queueMicrotask(() => latest.current.onSewn?.());
			},
			share: (percent: number) => queueMicrotask(() => say(percent)),
			tail: (x: number, y: number) => {
				const left = within(0, x - GRIP / 2, frame.clientWidth - GRIP);
				const top = within(0, y - GRIP / 2, frame.clientHeight - GRIP);
				spot.current = `translate(${Math.round(left)}px, ${Math.round(top)}px)`;
				if (grip.current) grip.current.style.transform = spot.current;
			},
		};
		kit.current = { canvas, engine, scene: createScene(engine, events, sewnText.current !== "" && sewnText.current === written()), placed: "", told: "starting" };
		stale.current = true;

		const onLost = (event: Event) => {
			event.preventDefault();
			broken.current = true;
			kit.current = null;
			engine.dispose();
			canvas.style.transition = "none";
			canvas.style.opacity = "0";
			setPhase("failed");
		};
		const onRestored = () => setEpoch((count) => count + 1);
		document.fonts.addEventListener("loadingdone", layAgain);
		canvas.addEventListener("webglcontextlost", onLost);
		canvas.addEventListener("webglcontextrestored", onRestored);
		return () => {
			document.fonts.removeEventListener("loadingdone", layAgain);
			canvas.removeEventListener("webglcontextlost", onLost);
			canvas.removeEventListener("webglcontextrestored", onRestored);
			if (kit.current) engine.dispose();
			kit.current = null;
			engine.gl.getExtension("WEBGL_lose_context")?.loseContext();
			canvas.remove();
			setPhase("starting");
		};
	}, [epoch, loop, layAgain, say]);

	const failed = phase === "failed";
	const plainly = (failed || tiny) && text.trim() !== "";
	useEffect(() => {
		if (!plainly || sewnText.current === text) return;
		sewnText.current = text;
		queueMicrotask(() => latest.current.onSewn?.());
	}, [plainly, text]);

	const placeGrip = useCallback((node: HTMLDivElement | null) => {
		grip.current = node;
		if (node) node.style.transform = spot.current;
	}, []);
	const ask = (act: (scene: Scene) => void) => {
		if (kit.current) act(kit.current.scene);
		loop.start();
	};
	const reach = (event: PointerEvent, act: (scene: Scene, x: number, y: number) => void) => {
		const frame = film.current;
		if (!frame) return;
		const { x, y } = frame.children[0].getBoundingClientRect();
		const end = frame.children[2].getBoundingClientRect();
		const straight = Math.abs(end.x - x - frame.offsetWidth) < 1 && Math.abs(end.y - y - frame.offsetHeight) < 1;
		const at = straight ? ([event.clientX - x, event.clientY - y] as const) : planeOf(frame)?.from(event.clientX, event.clientY);
		if (at) ask((scene) => act(scene, ...at));
	};
	const plays = ({ pointerType, pointerId, clientX, clientY }: PointerEvent) => {
		if (pointerType === "mouse") return true;
		const from = swipe.current;
		if (from.id !== pointerId) return false;
		const across = Math.abs(clientX - from.x);
		from.plays ||= across > SWIPE && across > 1.5 * Math.abs(clientY - from.y);
		return from.plays;
	};
	const onPointerDown = ({ isPrimary, pointerType, pointerId, clientX, clientY }: PointerEvent) => {
		if (isPrimary && pointerType !== "mouse") swipe.current = { id: pointerId, x: clientX, y: clientY, plays: false };
	};
	const onPointerMove = (event: PointerEvent) => {
		if (!paused && plays(event)) reach(event, (scene, x, y) => scene.point(x, y));
	};
	const onPointerGone = ({ type, pointerType, pointerId }: PointerEvent) => {
		const { id, plays: played } = swipe.current;
		if (id === pointerId) swipe.current = NOBODY;
		if (pointerType === "mouse" ? type === "pointerleave" : id === pointerId && played) ask((scene) => scene.leave());
	};

	const starting = phase === "starting";
	const sewn = whole || settings.still || settings.duration === 0;
	const plain = failed ? { backgroundColor: ink, backgroundImage: PLAIN_ROWS, backgroundClip: "text", WebkitTextFillColor: "transparent", filter: "drop-shadow(0 0.012em 0.012em #0008)" } : undefined;

	return (
		<div
			onPointerDown={onPointerDown}
			onPointerMove={onPointerMove}
			onPointerUp={onPointerGone}
			onPointerCancel={onPointerGone}
			onPointerLeave={onPointerGone}
			className={cn("relative isolate grid h-full w-full touch-pan-y place-items-center overflow-hidden p-[0.4em] text-center text-[clamp(3.5rem,16vw,14rem)] leading-none font-bold tracking-[-0.03em] print:bg-white! print:bg-none!", className)}
			style={{ backgroundColor: ground, backgroundImage: failed ? PLAIN_WEAVE : undefined }}
		>
			<div ref={film} aria-hidden className="pointer-events-none absolute inset-0 print:hidden forced-colors:hidden [&:dir(rtl)]:p-px">
				{CORNERS.map((corner) => (
					<i key={corner} className={cn("absolute", corner)} />
				))}
			</div>
			<Tag
				ref={word}
				className={cn(
					"relative max-w-full [text-wrap-style:balance] [overflow-wrap:anywhere] normal-nums [text-shadow:none] [-webkit-text-stroke-width:0] [font-feature-settings:normal] [font-variation-settings:normal] selection:bg-white/25 print:text-black! print:transition-none print:filter-none! print:[-webkit-text-fill-color:currentcolor]! forced-colors:text-[CanvasText]! forced-colors:[-webkit-text-fill-color:currentcolor]!",
					(starting || tiny) && !failed ? "selection:text-current" : "selection:text-transparent",
					!reducedMotion && "transition-[color] duration-500",
				)}
				style={{ color: tiny ? small : failed ? ink : !starting ? "transparent" : sewn ? ink : toCss(chalk, 0.8), ...plain }}
			>
				{text}
			</Tag>
			{loose && whole && !plainly && text.trim() !== "" && (
				<LooseThread
					ref={placeGrip}
					awake={awake}
					color={toCss(chalk, 1)}
					label={threadLabel}
					format={formatProgress}
					onPull={(event) => reach(event, (scene, x, y) => scene.grab(x, y))}
					onDrop={() => ask((scene) => scene.drop())}
					onHold={(percent) => {
						say(percent);
						ask((scene) => scene.hold(percent / 100));
					}}
					onMend={() => {
						say(100);
						ask((scene) => scene.mend());
					}}
				/>
			)}
		</div>
	);
}
