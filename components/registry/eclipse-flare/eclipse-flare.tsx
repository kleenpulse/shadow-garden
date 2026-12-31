"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties, type FocusEvent, type KeyboardEvent, type PointerEvent } from "react";
import { useAnimationLoop, type Metrics } from "@/hooks/use-animation-loop";
import { cn } from "@/lib/utils";
import { advance, beginWithRing, callRing, createPassage, dropRing, finishAtOnce, leanFrom, MOON_SIZE, pull, RING_SIDE } from "./eclipse-flare-moon";
import { createEngine, engrave, grayOf, hangNotes, roomAbove, sunFrom, toCss, toLinear, toScreen, type Engine, type Look, type Rgb } from "./eclipse-flare-plate";

export interface EclipseFact {
	label: string;
	value: string;
}

export interface EclipseLabels {
	streamer: string;
	plumes: string;
	prominence: string;
	earth: string;
	exposure: string;
	moon: string;
}

export interface EclipseFlareProps {
	title?: string;
	subtitle?: string;
	ctaLabel?: string;
	ctaHref?: string;
	onCtaClick?: () => void;
	facts?: EclipseFact[];
	labels?: Partial<EclipseLabels>;
	captions?: boolean;
	coreColor?: string;
	rimColor?: string;
	backgroundColor?: string;
	discSize?: number;
	rayIntensity?: number;
	breathe?: number;
	speed?: number;
	parallax?: boolean;
	paused?: boolean;
	reducedMotion?: boolean;
	className?: string;
}

const FACTS: EclipseFact[] = [
	{ label: "Totality", value: "1 min 36 s" },
	{ label: "Height of the sun", value: "2.5°" },
];

const LABELS: EclipseLabels = {
	streamer: "Helmet streamer",
	plumes: "Polar plumes",
	prominence: "Prominence",
	earth: "Earth, to scale",
	exposure: "Exposure",
	moon: "The moon. Push it with the arrow keys, press Enter for the diamond ring.",
};

const EXPOSURES = ["4 s", "2 s", "1 s", "1/2 s", "1/4 s", "1/8 s", "1/15 s", "1/30 s", "1/60 s", "1/125 s", "1/250 s", "1/500 s", "1/1000 s", "1/2000 s"];

const NOTES = [
	{
		name: "streamer",
		before: true,
		places: [
			{ from: [-1.99, -1.2], to: [-2.56, -0.99] },
			{ from: [-1.46, -1.27], to: [-1.36, -1.82] },
		],
	},
	{ name: "plumes", before: false, places: [{ from: [0.86, -1.38], to: [1.3, -1.66] }] },
	{ name: "prominence", before: false, places: [{ from: [1.03, -0.46], to: [1.72, -0.94] }] },
] as const;

const DAYLIGHT = [0.024, 0.044, 0.078];

const CLICK_SLOP = 6;
const FINGER_INTENT = 10;

const numberOr = (value: number, fallback: number, low: number, high: number) => (Number.isFinite(value) ? Math.min(Math.max(value, low), high) : fallback);

const TALL_SCRIPT = /[\u0590-\u1dff\u1ea0-\u1eff\u2e80-\uffff]/;

const neverChanges = () => () => {};

const wrap = (text: string) => cn("[overflow-wrap:anywhere]", /\S{14}/.test(text) && "hyphens-auto [hyphenate-limit-chars:14_5_4]");

export default function EclipseFlare({
	title = "Ninety-six seconds of midnight",
	subtitle = "On August 12 the moon’s shadow crossed the Garden. This plate is seven exposures, laid one over the other.",
	ctaLabel = "Bring back the sun",
	ctaHref,
	onCtaClick,
	facts = FACTS,
	labels,
	captions = true,
	coreColor = "#f4f1ea",
	rimColor = "#ff5c9c",
	backgroundColor = "#070b14",
	discSize = 0.36,
	rayIntensity = 1,
	breathe = 0.6,
	speed = 1,
	parallax = true,
	paused = false,
	reducedMotion = false,
	className,
}: EclipseFlareProps) {
	const rootRef = useRef<HTMLDivElement>(null);
	const filmRef = useRef<HTMLDivElement>(null);
	const copyRef = useRef<HTMLDivElement>(null);
	const notesRef = useRef<HTMLDivElement>(null);
	const exposureRef = useRef<HTMLElement>(null);
	const canvasRef = useRef<HTMLCanvasElement | null>(null);
	const drawingRef = useRef<HTMLCanvasElement>(null);
	const diamondRef = useRef<HTMLSpanElement>(null);
	const engineRef = useRef<Engine | null | undefined>(undefined);
	const sizeRef = useRef<Metrics | null>(null);
	const roomRef = useRef(1);
	const passageRef = useRef(createPassage());
	const enteredRef = useRef(false);
	const cameFromServer = useSyncExternalStore(neverChanges, () => false, () => true);
	const wordsInRef = useRef(cameFromServer);
	const staleRef = useRef(true);
	const shownRef = useRef({ exposure: -1, stop: 0 });
	const dragRef = useRef({ id: -1, x: 0, y: 0, far: false, rang: false });
	const [phase, setPhase] = useState<"compiling" | "running" | "failed">("compiling");
	const [started, setStarted] = useState(cameFromServer);
	const [epoch, setEpoch] = useState(0);
	const awake = phase === "running" && !paused;
	const enters = started || phase === "failed";
	const words = { ...LABELS, ...labels };

	const look = useMemo<Look>(() => {
		const sky = toLinear(backgroundColor, "#070b14");
		const core = toLinear(coreColor, "#f4f1ea");
		const shade = grayOf(core) < grayOf(sky) * 0.12 ? 1 : (grayOf(sky) * 0.016) / Math.max(grayOf(core), 0.001);
		return {
			core,
			rim: toLinear(rimColor, "#ff5c9c"),
			sky,
			ink: toScreen(core.map((part) => part * shade) as Rgb),
			print: grayOf(sky) > 0.21,
			disc: numberOr(discSize, 0.36, 0.08, 0.6),
			rays: numberOr(rayIntensity, 1, 0, 3),
			breathe: numberOr(breathe, 0.6, 0, 2),
			speed: numberOr(speed, 1, 0, 4),
			leans: parallax,
			still: reducedMotion,
		};
	}, [backgroundColor, coreColor, rimColor, discSize, rayIntensity, breathe, speed, parallax, reducedMotion]);

	const glows = look.rays > 0.1 && (look.print || grayOf(look.core) > 0.01);
	const notes = NOTES.filter(({ name }) => words[name] && (glows || name === "prominence"));

	const tell = (exposure: number) => {
		const shown = shownRef.current;
		if (shown.exposure === exposure) return;
		shown.exposure = exposure;
		if (notesRef.current) notesRef.current.style.opacity = `${Math.round(Math.max(180 * exposure - 80, 0)) / 100}`;
		const stop = Math.round(Math.min((1 - exposure) / 0.86, 1) * (EXPOSURES.length - 1));
		if (stop === shown.stop || !exposureRef.current) return;
		shown.stop = stop;
		exposureRef.current.textContent = EXPOSURES[stop];
	};

	const loop = useAnimationLoop({
		target: rootRef,
		halted: phase !== "compiling" && paused,
		haltOffscreen: true,
		dpr: 2,
		onResize: (size) => {
			sizeRef.current = size;
			staleRef.current = true;
			if (size.width < 2 || size.height < 2 || !rootRef.current || !copyRef.current) return;
			const { clientWidth: width, clientHeight: height } = rootRef.current;
			const copy = [...copyRef.current.children].filter((part): part is HTMLElement => part !== notesRef.current && part instanceof HTMLElement);
			roomRef.current = roomAbove(copy, width, height, look.disc);
			if (notesRef.current) hangNotes(notesRef.current, notes, sunFrom(width, height, look.disc, roomRef.current), width);
			rootRef.current.style.setProperty("--room", `${roomRef.current}`);
			if (phase === "failed" && drawingRef.current) engrave(drawingRef.current, size, look, roomRef.current);
		},
		onFrame: ({ dt }) => {
			const engine = engineRef.current;
			const size = sizeRef.current;
			if (!size || size.width < 2 || size.height < 2) return false;
			if (engine === undefined) return;
			const state = engine ? engine.prepare() : "failed";
			if (!engine || state === "failed") {
				engine?.dispose();
				setPhase("failed");
				return false;
			}
			const baked = state === "ready";
			const waits = look.still || paused;
			if (state === "compiling" || (waits && !baked)) return;
			const passage = passageRef.current;
			if (!enteredRef.current) {
				enteredRef.current = true;
				if (waits) finishAtOnce(passage);
				else beginWithRing(passage);
			}
			if (staleRef.current) {
				staleRef.current = false;
				engine.dress(size, look, roomRef.current);
			}
			advance(passage, look, paused ? 0 : dt, baked, waits);
			engine.draw(look, passage);
			if (baked && !waits && engine.wantsNewSize(dt)) staleRef.current = true;
			tell(passage.exposure);
			const canvas = canvasRef.current;
			if (canvas && canvas.style.opacity !== "1") {
				canvas.style.opacity = "1";
				setStarted(true);
			}
			if (baked && phase !== "running") setPhase("running");
			if (baked && (look.still || look.speed === 0) && passage.settled) return false;
		},
		gl: () => engineRef.current?.gl,
	});

	useEffect(() => {
		const film = filmRef.current;
		if (!film) return;
		const canvas = document.createElement("canvas");
		canvas.className = "absolute inset-0 size-full opacity-0 transition-opacity duration-500 motion-reduce:transition-none print:hidden";
		film.append(canvas);
		canvasRef.current = canvas;
		enteredRef.current = false;
		staleRef.current = true;
		passageRef.current.rimStale = true;
		shownRef.current.exposure = -1;
		notesRef.current?.style.setProperty("opacity", "0");
		let engine: Engine | null = null;
		const afterFirstPaint = setTimeout(() => {
			engine = createEngine(canvas);
			engineRef.current = engine;
			if (!engine) canvas.remove();
			loop.start();
		}, 20);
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
			clearTimeout(afterFirstPaint);
			canvas.removeEventListener("webglcontextlost", onLost);
			canvas.removeEventListener("webglcontextrestored", onRestored);
			engine?.dispose();
			engineRef.current = undefined;
			canvas.remove();
			setPhase("compiling");
		};
	}, [epoch, loop]);

	useEffect(() => {
		const timer = setTimeout(() => setStarted(true), 1500);
		return () => clearTimeout(timer);
	}, []);

	useLayoutEffect(() => {
		if (!enters || wordsInRef.current || !copyRef.current) return;
		wordsInRef.current = true;
		if (reducedMotion || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
		const parts = [...copyRef.current.children].filter((part) => part !== notesRef.current);
		parts.forEach((part, i) => part.animate([{ color: "transparent" }, {}], { duration: 1000, delay: i * 110, easing: "ease-out", fill: "backwards" }));
	}, [enters, reducedMotion]);

	useLayoutEffect(() => {
		staleRef.current = true;
		loop.paint();
	}, [look, loop]);

	const rows = words.exposure ? [...facts, { label: words.exposure, value: EXPOSURES[0] }] : facts;
	const copyKey = [title, subtitle, ctaLabel, captions, words.earth, ...notes.map(({ name }) => words[name]), ...rows.flatMap(({ label, value }) => [label, value])].join("|");

	useEffect(() => {
		shownRef.current = { exposure: -1, stop: -1 };
		loop.resize();
	}, [copyKey, discSize, loop]);

	const ctaKind = ctaLabel ? (ctaHref ? "link" : "button") : "none";

	useEffect(() => {
		passageRef.current.nearGoal = 0;
		loop.start();
	}, [ctaKind, loop]);

	useEffect(() => {
		const remeasure = () => loop.resize();
		document.fonts.addEventListener("loadingdone", remeasure);
		return () => document.fonts.removeEventListener("loadingdone", remeasure);
	}, [loop]);

	useEffect(() => {
		if (phase !== "failed") return;
		if (drawingRef.current && sizeRef.current) engrave(drawingRef.current, sizeRef.current, look, roomRef.current);
		notesRef.current?.style.setProperty("opacity", "1");
		if (exposureRef.current) exposureRef.current.textContent = EXPOSURES[0];
		shownRef.current = { exposure: 1, stop: 0 };
	}, [phase, look, copyKey]);

	const spotOf = (event: PointerEvent) => {
		const box = event.currentTarget.getBoundingClientRect();
		const { left, top, radius } = sunFrom(box.width, box.height, look.disc, roomRef.current);
		return { x: (event.clientX - box.left - left) / radius, y: (top - event.clientY + box.top) / radius, radius };
	};

	const ringToward = (event: PointerEvent) => {
		const spot = spotOf(event);
		callRing(passageRef.current, Math.atan2(spot.y, spot.x), 0.97);
		loop.start();
	};

	const onMove = (event: PointerEvent) => {
		if (!(event.buttons & 1)) onUp(event);
		if (!awake) return;
		const passage = passageRef.current;
		const drag = dragRef.current;
		const spot = spotOf(event);
		const mouse = event.pointerType === "mouse";
		if (drag.id === event.pointerId) {
			const x = event.clientX - drag.x;
			const y = drag.y - event.clientY;
			const goes = mouse ? Math.hypot(x, y) >= CLICK_SLOP : Math.abs(x) >= FINGER_INTENT && Math.abs(x) > Math.abs(y);
			if (!drag.far && !goes) return;
			if (!drag.far && drag.rang) dropRing(passage);
			drag.far = true;
			pull(passage, x / spot.radius, mouse ? y / spot.radius : 0);
		} else if (mouse) {
			leanFrom(passage, spot.x, spot.y);
		}
		loop.start();
	};

	const onDown = (event: PointerEvent) => {
		if (!awake || !event.isPrimary || event.button !== 0 || (event.target as Element).closest("button, a")) return;
		event.currentTarget.setPointerCapture(event.pointerId);
		const rang = event.pointerType === "mouse";
		dragRef.current = { id: event.pointerId, x: event.clientX, y: event.clientY, far: false, rang };
		if (rang) ringToward(event);
	};

	const onUp = (event: PointerEvent) => {
		const drag = dragRef.current;
		if (drag.id !== event.pointerId) return;
		drag.id = -1;
		passageRef.current.held = false;
		const tapped = event.type === "pointerup" && !drag.far && Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < FINGER_INTENT;
		if (tapped && !drag.rang && awake) ringToward(event);
		if (!paused) loop.start();
	};

	const onLeave = () => {
		leanFrom(passageRef.current, 0, 0);
		if (!paused) loop.start();
	};

	const onKeyDown = (event: KeyboardEvent) => {
		const x = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
		const y = event.key === "ArrowUp" ? 1 : event.key === "ArrowDown" ? -1 : 0;
		const rings = event.key === "Enter" || event.key === " ";
		if (!awake || !(x || y || rings) || event.altKey || event.ctrlKey || event.metaKey) return;
		event.preventDefault();
		if (x || y) pull(passageRef.current, x * 0.55, y * 0.55);
		else if (!event.repeat) callRing(passageRef.current);
		loop.start();
	};

	const letGo = () => {
		if (dragRef.current.id !== -1) return;
		passageRef.current.held = false;
		if (!paused) loop.start();
	};

	const setNear = (near: number) => {
		passageRef.current.nearGoal = near;
		if (!paused) loop.start();
	};

	const ring = () => {
		if (phase === "failed") {
			const burst = { opacity: [0, 1, 1, 0], scale: reducedMotion ? "1" : ["0.2", "1", "0.8", "0.2"] };
			diamondRef.current?.animate(burst, { duration: 2600, easing: "ease-in-out" });
		} else if (!paused) {
			callRing(passageRef.current);
			loop.start();
		}
		onCtaClick?.();
	};

	const waits = paused || reducedMotion;
	const between = grayOf(look.sky) > 0.05 && grayOf(look.sky) < 0.5;
	const dawn = look.print || between || waits || phase === "failed" ? look.sky : (look.sky.map((part, i) => part + DAYLIGHT[i]) as Rgb);
	const [black, white] = between ? ["#000", "#fff"] : ["#1a1a1c", "#f4f1ea"];
	const quiet = between ? "" : "text-current/86";
	const flash: Rgb = look.print ? look.ink : [1, 0.93, 0.78];

	const call = {
		onClick: ring,
		onPointerEnter: (event: PointerEvent) => event.pointerType === "mouse" && setNear(1),
		onPointerLeave: () => setNear(0),
		onPointerDown: () => setNear(1.12),
		onPointerUp: () => setNear(1),
		onFocus: (event: FocusEvent) => event.currentTarget.matches(":focus-visible") && setNear(1),
		onBlur: () => setNear(0),
		className:
			"group/cta pointer-events-auto flex min-h-12 w-fit max-w-full cursor-pointer items-center gap-[0.75em] rounded-xs text-start text-[clamp(min(1rem,6cqi),1.2cqi,1.25rem)] leading-snug outline-offset-4 outline-current focus-visible:outline-2",
		children: (
			<>
				<svg viewBox="0 0 32 32" className="size-[2.1em] shrink-0 overflow-visible" aria-hidden>
					<circle cx="16" cy="16" r="12.5" fill="none" stroke="currentColor" strokeWidth="1.1" strokeOpacity="0.7" />
					<circle
						cx="24.8"
						cy="7.2"
						r="2.7"
						fill="currentColor"
						className="origin-[24.8px_7.2px] transition-transform duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover/cta:scale-[1.7] group-focus-visible/cta:scale-[1.7] group-active/cta:scale-[2.4] group-active/cta:duration-100 motion-reduce:transition-none"
					/>
				</svg>
				<span className={cn("min-w-0 underline decoration-1 underline-offset-[0.38em]", wrap(ctaLabel))}>{ctaLabel}</span>
			</>
		),
	};

	return (
		<div
			ref={rootRef}
			onPointerMove={onMove}
			onPointerDown={onDown}
			onPointerUp={onUp}
			onPointerCancel={onUp}
			onLostPointerCapture={onUp}
			onPointerLeave={onLeave}
			className={cn(
				"[:where(&)]:relative [:where(&)]:h-full [:where(&)]:w-full touch-pan-y overflow-hidden font-serif select-none [container-type:size] print:bg-[#fff]! print:text-black! print:transition-none",
				phase === "running" && "transition-[background-color] delay-700 duration-0",
				awake && "cursor-grab active:cursor-grabbing",
				className,
			)}
			style={
				{
					backgroundColor: toCss(toScreen(phase === "running" ? look.sky : dawn)),
					color: look.print ? black : white,
					"--sun-x": "50cqw",
					"--sun-y": "(min(44cqh, 30cqh + 12cqw) * var(--room, 1))",
					"--sun-r": `(min(50cqh, 60cqw) * ${look.disc} * var(--room, 1))`,
				} as CSSProperties
			}
		>
			<div aria-hidden className="absolute inset-0">
				{phase === "failed" ? (
					<canvas ref={drawingRef} className="absolute inset-0 size-full print:hidden" />
				) : (
					<span
						className="absolute aspect-square -translate-1/2 rounded-full outline outline-current/25"
						style={{ left: "var(--sun-x)", top: "calc(var(--sun-y))", width: `calc(var(--sun-r) * ${2 * MOON_SIZE})`, backgroundColor: look.print ? "#f2f1ed" : "#1b1a18" }}
					/>
				)}
			</div>
			<div ref={filmRef} aria-hidden className="absolute inset-0" />
			<div
				ref={copyRef}
				style={enters ? undefined : { color: "transparent" }}
				className="pointer-events-none absolute inset-0 z-10 grid content-end gap-x-10 px-[clamp(1.25rem,3.6cqi,4.5rem)] pb-[clamp(1.5rem,6cqh,4.5rem)] @min-[48rem]:grid-cols-[minmax(min(24rem,56%),1fr)_minmax(0,auto)] print:text-black! print:*:text-black!"
			>
				{captions ? (
					<div ref={notesRef} dir="ltr" aria-hidden className="absolute inset-0 opacity-0 @max-[52rem]:hidden [@container_(max-height:26rem)]:hidden print:hidden">
						<svg className="absolute inset-0 size-full">
							{notes.map(({ name }) => (
								<path key={name} stroke="currentColor" strokeOpacity="0.45" />
							))}
						</svg>
						{notes.map(({ name }) => (
							<div key={name} data-note className="absolute -translate-y-[0.62em] px-2 text-[clamp(0.75rem,0.9cqi,1rem)] leading-tight whitespace-nowrap italic">
								{words[name]}
								{name === "prominence" && words.earth ? (
									<span className="mt-1 flex items-center gap-1.5 opacity-85">
										<span className="size-[var(--earth)] rounded-full bg-current" />
										{words.earth}
									</span>
								) : null}
							</div>
						))}
					</div>
				) : null}
				{title ? (
					<h1
						className={cn("max-w-[10.5em] text-[clamp(min(1.75rem,9.5cqi),3.25cqi,4rem)] leading-[1.06] font-normal tracking-[-0.018em] text-balance @min-[48rem]:col-start-1 @min-[48rem]:row-start-1 @min-[48rem]:self-end", TALL_SCRIPT.test(title) && "leading-[1.24]", wrap(title))}
					>
						{title}
					</h1>
				) : null}
				{subtitle ? (
					<p
						className={cn("mt-[0.9em] max-w-[25em] text-[clamp(min(0.9375rem,5.6cqi),1.08cqi,1.25rem)] leading-relaxed [@container_(max-height:350px)]:hidden @min-[48rem]:col-start-1 @min-[48rem]:row-start-2", quiet, wrap(subtitle))}
					>
						{subtitle}
					</p>
				) : null}
				{captions && rows.length > 0 ? (
					<dl className="mt-5 flex flex-wrap gap-x-6 gap-y-2 text-[clamp(min(0.8125rem,4.6cqi),0.95cqi,1.0625rem)] leading-tight [@container_(max-width:768px)_and_(max-height:520px)]:hidden [@container_(max-width:48rem)_and_(max-height:22rem)]:hidden @min-[48rem]:col-start-2 @min-[48rem]:row-start-1 @min-[48rem]:mt-0 @min-[48rem]:grid @min-[48rem]:grid-cols-[minmax(0,auto)_minmax(0,auto)] @min-[48rem]:gap-x-5 @min-[48rem]:gap-y-1.5 @min-[48rem]:self-end">
						{rows.map(({ label, value }, i) => (
							<div key={i} className="grid gap-y-1 @min-[48rem]:contents">
								<dt className={cn("[overflow-wrap:anywhere] italic @min-[48rem]:text-end", quiet)}>{label}</dt>
								<dd className="min-w-[4.6em] [overflow-wrap:anywhere]">
									<bdi ref={i === facts.length ? exposureRef : undefined}>{value}</bdi>
								</dd>
							</div>
						))}
					</dl>
				) : null}
				{ctaLabel ? (
					<div className="mt-4 @min-[48rem]:col-start-2 @min-[48rem]:row-start-2 @min-[48rem]:mt-3 @min-[48rem]:justify-self-end">
						{ctaHref ? <a href={ctaHref} {...call} /> : <button type="button" {...call} />}
					</div>
				) : null}
			</div>
			{phase === "failed" ? (
				<span
					ref={diamondRef}
					aria-hidden
					className="absolute aspect-square -translate-1/2 rounded-full opacity-0"
					style={{
						left: `calc(var(--sun-x) + var(--sun-r) * ${Math.cos(RING_SIDE).toFixed(3)})`,
						top: `calc(var(--sun-y) - var(--sun-r) * ${Math.sin(RING_SIDE).toFixed(3)})`,
						width: "calc(var(--sun-r) * 1.3)",
						background: `radial-gradient(closest-side, ${toCss(flash)} 14%, ${toCss(flash, 0.5)} 24%, ${toCss(flash, 0.14)} 52%, transparent)`,
					}}
				/>
			) : (
				<div
					role="application"
					aria-label={words.moon}
					aria-disabled={!awake}
					tabIndex={awake ? 0 : -1}
					onKeyDown={onKeyDown}
					onKeyUp={letGo}
					onBlur={letGo}
					className="absolute aspect-square -translate-1/2 rounded-full -outline-offset-16 outline-current/80 focus-visible:outline-2"
					style={{ left: "var(--sun-x)", top: "calc(var(--sun-y))", width: "calc(var(--sun-r) * 2.1)" }}
				/>
			)}
		</div>
	);
}
