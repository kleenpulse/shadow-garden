"use client";

import { createRef, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties, type KeyboardEvent, type MouseEvent, type PointerEvent } from "react";
import { useAnimationLoop, type Metrics } from "@/hooks/use-animation-loop";
import { createSea, createSheet, type Sea, type Sheet } from "./tidal-sea";
import { CUTS } from "./tidal-shaders";
import { REACH, calmChop, createTempo, createVoyage, viewHeight, type Look, type Voyage } from "./tidal-voyage";
import { rollSeeds } from "./tidal-waves";
import { COLORS, HORIZON, SUN_AT, createSkies, drawGlitter, dressSea, paintStandIn, readLight, readSky } from "./tidal-weather";

export interface TidalProps {
	title?: string;
	subtitle?: string;
	ctaLabel?: string;
	ctaHref?: string;
	onCtaClick?: () => void;
	sceneLabel?: string;
	waterColor?: string;
	skyColor?: string;
	sunColor?: string;
	foamColor?: string;
	swellHeight?: number;
	choppiness?: number;
	speed?: number;
	sunHeight?: number;
	clouds?: number;
	boat?: boolean;
	parallax?: boolean;
	paused?: boolean;
	reducedMotion?: boolean;
	className?: string;
}

const WORDS_WAIT = 1000;
const FAR_OFF = -1e5;
const NO_TITLE = 0.075;

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));
const within = (value: number, low: number, high: number, spare: number) => {
	const given = Number(value ?? NaN);
	return clamp(Number.isFinite(given) ? given : spare, low, high);
};
const neverChanges = () => () => {};
const refuseFocus = (event: MouseEvent) => event.preventDefault();

const SHOWN = "transition-colors duration-1000 ease-out group-data-[copy=before]/sea:text-transparent group-data-[copy=before]/sea:transition-none motion-reduce:transition-none print:transition-none";

const LETTERS = {
	short: "[--letters:min(7.7cqi,12.4cqh)] [@container(max-aspect-ratio:1/1)]:[--letters:min(13.8cqi,8cqh)] [@container(max-aspect-ratio:1/1)]:[--widest:var(--full)]",
	medium: "[--letters:min(4.7cqi,7.8cqh)] [@container(max-aspect-ratio:1/1)]:[--letters:min(9.4cqi,5.4cqh)] [@container(max-aspect-ratio:1/1)]:[--lift:9cqh] [@container(max-aspect-ratio:1/1)]:[--widest:56cqi]",
	long: "[--letters:min(3.4cqi,5.6cqh)] [@container(max-aspect-ratio:1/1)]:[--letters:min(7.2cqi,4.1cqh)] [@container(max-aspect-ratio:1/1)]:[--lift:9cqh] [@container(max-aspect-ratio:1/1)]:[--widest:56cqi]",
};

const WIDE = /[\u1100-\u11ff\u2e80-\u9fff\uac00-\ud7af\uf900-\ufaff\uff00-\uff60]/g;
const NO_SPACES = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/u;
const TALL = /[\u0590-\u1dff\u1ea0-\u1eff\u2e80-\uffff]/;

const NARROW = /[-.,:;!'’\u00a0\u202ffijlrtIгт]/g;
const BROAD = /[mwMWжмфшщыюЖМФШЩЫЮ]/g;
const CAPITAL = /\p{Lu}/gu;
const SEAM = /(?<=[\u00ad\u200b\u2010\u2012-\u2014])/;

const textOf = (given: unknown) => String(given ?? "");
const count = (text: string, kind: RegExp) => text.match(kind)?.length ?? 0;
const widthOf = (text: string) => text.length + 0.8 * count(text, WIDE);
const rowsOf = (text: string, row: number) => text.split("\n").reduce((rows, line) => rows + Math.max(1, Math.ceil(widthOf(line) / row)), 0);
const rowsFor = (text: string) => ({ "--wide": rowsOf(text, 40), "--slim": rowsOf(text, 30), "--thin": rowsOf(text, 20) });
const emsOf = (word: string) => 0.6 * word.length - 0.16 * count(word, NARROW) + 0.28 * count(word, BROAD) + 0.08 * count(word, CAPITAL);
const wordsOf = (title: string) => (NO_SPACES.test(title) ? [""] : title.replace(/\p{M}/gu, "").split(/[^\S\u00a0\u202f]+|(?<=-)(?!\d)/));

const lettersFor = (title: string) => {
	const wide = widthOf(title);
	const longestWord = Math.max(...wordsOf(title).map((word) => word.length));
	const size = wide <= 16 ? "short" : wide <= 44 && longestWord <= 18 ? "medium" : "long";
	return `${LETTERS[size]} ${TALL.test(title) ? "[--line:1.3]" : "[--line:1]"}`;
};

const longestOf = (title: string) => Math.max(1, ...wordsOf(title).flatMap((word) => word.split(SEAM)).map(emsOf)).toFixed(2);
const isWet = (cover?: Float32Array) => {
	for (let i = 0; cover && i < cover.length; i++) if (cover[i] > 0) return true;
	return false;
};

function createWords(sheet: Sheet) {
	const page = createRef<HTMLDivElement>();
	const line = createRef<HTMLHeadingElement>();
	const letters = createRef<HTMLSpanElement>();
	const log = createRef<HTMLParagraphElement>();
	let edges: string[] = [];
	let panned = NaN;
	let sank = NaN;
	let wasCut = false;
	let foot = 0;
	let logAt = 0;

	const cutAtWater = (sunk: number, high: number, cover?: Float32Array) => {
		const level = HORIZON * high;
		const under = clamp(1 - 6 * sunk, 0, 1) * (foot - level);
		let path = "";
		for (let i = 0; i < edges.length; i++) {
			const above = cover ? cover[i] * high : 0;
			path += edges[i] + (level - above + under * clamp(1 - above / 3, 0, 1)).toFixed(1);
		}
		return `polygon(${edges[0].slice(3)}0${path}${edges[CUTS - 1]}0)`;
	};

	const words = {
		page,
		line,
		letters,
		log,
		side: 1,
		measure(box: HTMLElement, bufferWidth: number) {
			const { clientWidth: wide, clientHeight: high } = box;
			const lines = log.current;
			const block = lines?.offsetParent;
			const name = letters.current;
			words.side = getComputedStyle(box).direction === "rtl" ? -1 : 1;
			box.style.setProperty("--side", String(words.side));
			panned = NaN;
			if (lines && block instanceof HTMLElement) {
				const scale = bufferWidth / wide;
				const x = block.offsetLeft + lines.offsetLeft + lines.offsetWidth / 2;
				logAt = block.offsetTop + lines.offsetTop + lines.offsetHeight / 2;
				sheet.quiet.set([(words.side > 0 ? x : wide - x) * scale, 0, (lines.offsetWidth / 2) * scale, (lines.offsetHeight / 2) * scale]);
			} else sheet.quiet[0] = FAR_OFF;
			if (!name?.offsetWidth) return NO_TITLE;
			const ends = [name.offsetLeft, name.offsetLeft + name.offsetWidth].map((x) => words.side * ((2 * x) / wide - 1));
			const from = Math.min(...ends) - 0.03;
			const step = (Math.max(...ends) + 0.03 - from) / (CUTS - 1);
			sheet.title.set([from, from + step * (CUTS - 1)]);
			edges = Array.from({ length: CUTS }, (_, i) => `px,${Math.round((0.5 + 0.5 * words.side * (from + step * i)) * wide)}px `);
			foot = line.current?.offsetHeight ?? 0;
			return Math.ceil((HORIZON - name.offsetTop / high) * 80 * viewHeight(wide / high)) / 40;
		},
		place({ title, shot }: Voyage, { height, bufferHeight }: Metrics, cover?: Float32Array) {
			const { rise, tilt, sunk, pan } = title;
			if (line.current) {
				const isCut = edges.length > 0 && (sunk > 0.02 || (shot.isWashed && isWet(cover)));
				line.current.style.transform = `translateY(${rise.toFixed(2)}px) rotate(${(words.side * tilt).toFixed(5)}rad)`;
				if (isCut || wasCut) line.current.style.clipPath = isCut ? cutAtWater(sunk, height, cover) : "";
				wasCut = isCut;
			}
			if (sunk !== sank && letters.current) letters.current.style.transform = `translateY(calc(${sunk.toFixed(4)} * (92% + var(--lift))))`;
			if (pan !== panned) {
				if (page.current) page.current.style.transform = `translateY(${pan.toFixed(2)}px)`;
				sheet.quiet[1] = ((height - logAt - pan) * bufferHeight) / height;
			}
			panned = pan;
			sank = sunk;
		},
		release() {
			for (const part of [page, line, letters]) part.current?.style.removeProperty("transform");
			line.current?.style.removeProperty("clip-path");
			panned = sank = NaN;
			wasCut = false;
		},
	};
	return words;
}

export default function Tidal({
	title = "Still afloat",
	subtitle = "16:10  Force 11. Lost the antenna.\n17:20  Force 8. Lost the soup.",
	ctaLabel = "One more wave",
	ctaHref,
	onCtaClick,
	sceneLabel,
	waterColor = COLORS.water,
	skyColor = COLORS.sky,
	sunColor = COLORS.sun,
	foamColor = COLORS.foam,
	swellHeight = 1,
	choppiness = 1,
	speed = 1,
	sunHeight = 0.12,
	clouds = 0.6,
	boat = true,
	parallax = true,
	paused = false,
	reducedMotion = false,
	className,
}: TidalProps) {
	const root = useRef<HTMLDivElement>(null);
	const film = useRef<HTMLDivElement>(null);
	const canvasRef = useRef<HTMLCanvasElement | null>(null);
	const sea = useRef<Sea | null>(null);
	const voyage = useRef<Voyage | null>(null);
	const size = useRef<Metrics | null>(null);
	const [tempo] = useState(createTempo);
	const settled = useRef(false);
	const drag = useRef({ id: -1, x: 0, y: 0, yaw: 0, pitch: 0, pixel: 0, time: 0, rises: true, far: false });
	const [sheet] = useState(createSheet);
	const [words] = useState(() => createWords(sheet));
	const { page, line, letters, log } = words;
	const [skies] = useState(createSkies);
	const cameFromServer = useSyncExternalStore(neverChanges, () => false, () => true);
	const [alreadyShown] = useState(cameFromServer);
	const [phase, setPhase] = useState<"compiling" | "sketched" | "running" | "failed">("compiling");
	const [copy, setCopy] = useState<"before" | "here">(alreadyShown || reducedMotion ? "here" : "before");
	const [clearStrip, setClearStrip] = useState(NO_TITLE);
	const [epoch, setEpoch] = useState(0);
	const awake = (phase === "sketched" || phase === "running") && !paused;

	const sky = useMemo(
		() => readSky({ skyColor, sunColor, sunHeight: within(sunHeight, 0.02, 0.34, 0.12), clouds: within(clouds, 0, 1, 0.6), clearStrip }),
		[skyColor, sunColor, sunHeight, clouds, clearStrip],
	);
	const light = useMemo(() => readLight(sky, waterColor, foamColor), [sky, waterColor, foamColor]);
	const standIn = useMemo(() => paintStandIn(light), [light]);
	const look = useRef<Look>({ swellHeight: 1, choppiness: 1, speed: 1, boat, still: reducedMotion, steady: reducedMotion });

	const measureWords = useCallback(() => {
		const box = root.current;
		if (box && box.clientHeight > 1) setClearStrip(words.measure(box, size.current?.bufferWidth ?? box.clientWidth));
	}, [words]);

	const bringWords = useCallback(() => {
		if (voyage.current && size.current) {
			voyage.current.surface();
			words.place(voyage.current, size.current, sea.current?.coverAhead(false));
		}
		setCopy("here");
	}, [words]);

	const giveUp = useCallback(() => {
		canvasRef.current?.remove();
		canvasRef.current = sea.current = voyage.current = null;
		settled.current = false;
		words.release();
		setPhase("failed");
		setCopy("here");
	}, [words]);

	const loop = useAnimationLoop({
		target: root,
		halted: phase === "running" && paused,
		haltOffscreen: true,
		dpr: 2,
		onResize: (metrics) => {
			const box = root.current;
			size.current = null;
			if (!box || metrics.width < 2 || metrics.height < 2) return;
			const shrink = tempo.fit(metrics);
			size.current = {
				width: box.clientWidth,
				height: box.clientHeight,
				dpr: metrics.dpr * shrink,
				bufferWidth: Math.max(1, Math.round(metrics.bufferWidth * shrink)),
				bufferHeight: Math.max(1, Math.round(metrics.bufferHeight * shrink)),
			};
			voyage.current?.frameScene(size.current);
			measureWords();
		},
		onFrame: ({ dt, now }) => {
			const box = size.current;
			const trip = voyage.current;
			const water = sea.current;
			const canvas = canvasRef.current;
			if (!box || !canvas) return false;
			if (!trip) {
				if (rollSeeds(0)) voyage.current = createVoyage();
				return;
			}
			const still = paused || reducedMotion;
			const isFirst = canvas.style.opacity !== "1";
			if (!settled.current) {
				settled.current = true;
				trip.frameScene(box);
				trip.settle(look.current);
				if (copy === "before" && !still) trip.await();
			}
			const passed = still || isFirst ? 0 : dt;
			const flow = trip.step(passed, paused ? 0 : dt, look.current);
			if (still) trip.calm(reducedMotion);
			dressSea(sheet, light, skies.seen() ?? sky);
			trip.describe(sheet, box, look.current);
			words.place(trip, box, water?.coverAhead(false));
			const readiness = water?.prepare(sheet) ?? "failed";
			if (!water || readiness === "failed") {
				giveUp();
				return false;
			}
			if (readiness === "preparing") return;
			const inView = trip.turn.yaw === 0 ? "ahead" : "whole";
			skies.tend(water, sky, flow, passed, still ? inView : null);
			if (!skies.seen()) return;
			skies.describe(sheet);
			water.draw(box, sheet, trip.shot, flow);
			const isDone = look.current.still && trip.isResting(look.current) && skies.isSettled(water, still ? inView : "whole");
			if (still || isDone) words.place(trip, box, water.coverAhead(true));
			if (isFirst) {
				canvas.style.opacity = "1";
				bringWords();
			}
			const state = skies.isRough() ? "sketched" : "running";
			if (phase !== state) setPhase(state);
			if (isDone) return false;
			if (reducedMotion) return;
			if (tempo.isOff(now, dt > 0)) loop.resize();
		},
		gl: () => sea.current?.gl,
	});

	useEffect(() => {
		const host = film.current;
		if (!host) return;
		const canvas = document.createElement("canvas");
		canvas.className = "absolute inset-0 size-full opacity-0 transition-opacity duration-500 motion-reduce:transition-none print:hidden";
		if (size.current) {
			canvas.width = size.current.bufferWidth;
			canvas.height = size.current.bufferHeight;
		}
		const water = createSea(canvas);
		host.append(canvas);
		canvasRef.current = canvas;
		voyage.current = null;
		settled.current = false;
		skies.forget();
		sea.current = water;
		loop.start();
		const onLost = (event: Event) => {
			event.preventDefault();
			giveUp();
		};
		const onRestored = () => setEpoch((count) => count + 1);
		canvas.addEventListener("webglcontextlost", onLost);
		canvas.addEventListener("webglcontextrestored", onRestored);
		return () => {
			canvas.removeEventListener("webglcontextlost", onLost);
			canvas.removeEventListener("webglcontextrestored", onRestored);
			sea.current = null;
			water?.dispose();
			canvas.remove();
			words.release();
			setPhase("compiling");
		};
	}, [epoch, skies, words, loop, giveUp]);

	useEffect(() => {
		const timer = setTimeout(bringWords, WORDS_WAIT);
		return () => clearTimeout(timer);
	}, [bringWords]);

	useLayoutEffect(() => {
		const height = within(swellHeight, 0, 2, 1);
		const pace = within(speed, 0, 3, 1);
		const before = look.current;
		look.current = {
			swellHeight: height,
			choppiness: calmChop(height, within(choppiness, 0, 2, 1)),
			speed: pace,
			boat,
			still: reducedMotion || pace === 0,
			steady: reducedMotion,
		};
		sheet.sea.set([height, Math.sqrt(height), 1, look.current.choppiness]);
		const { choppiness: chop, still } = look.current;
		const isOther = before.swellHeight !== height || before.choppiness !== chop || before.steady !== reducedMotion || (boat && !before.boat);
		if ((isOther && (still || paused)) || (still && !paused && voyage.current?.isFlooded())) {
			sea.current?.forgetFoam();
			voyage.current?.pose(look.current);
		}
		loop.paint();
	}, [swellHeight, choppiness, speed, boat, reducedMotion, paused, light, sheet, loop]);

	useLayoutEffect(() => {
		measureWords();
		loop.paint();
	}, [title, subtitle, measureWords, loop]);

	useEffect(() => {
		if (ctaLabel) return;
		voyage.current?.notice(false);
		loop.paint();
	}, [ctaLabel, loop]);

	useEffect(() => {
		document.fonts?.addEventListener("loadingdone", loop.resize);
		return () => document.fonts?.removeEventListener("loadingdone", loop.resize);
	}, [loop]);

	const disturb = () => {
		if (look.current.still) sea.current?.forgetFoam();
		loop.start();
	};

	const splashAt = (x: number, y: number) => {
		const place = sea.current?.waterAt(x, y);
		if (place) voyage.current?.splash(x, y, place, look.current);
	};

	const spotOf = (event: PointerEvent) => {
		const box = event.currentTarget.getBoundingClientRect();
		const x = ((event.clientX - box.left) / Math.max(box.width, 1)) * 2 - 1;
		return { x: x * words.side, y: 1 - ((event.clientY - box.top) / Math.max(box.height, 1)) * 2 };
	};

	const turnBy = (event: PointerEvent, trip: Voyage) => {
		const press = drag.current;
		const across = (event.clientX - press.x) * words.side;
		const down = press.rises ? event.clientY - press.y : 0;
		if (!press.far && Math.hypot(across, down) < 6) return;
		press.far = true;
		trip.turnTo(press.yaw - across * press.pixel, press.pitch + down * press.pixel, (event.timeStamp - press.time) / 1000, look.current);
		press.time = event.timeStamp;
		loop.start();
	};

	const onMove = (event: PointerEvent) => {
		const trip = voyage.current;
		const isHeld = drag.current.id === event.pointerId;
		if (isHeld && !(event.buttons & 1)) return letGo(event);
		if (!awake || !trip) return;
		if (isHeld) turnBy(event, trip);
		else if (event.pointerType === "mouse" && parallax && !reducedMotion) {
			const spot = spotOf(event);
			trip.point(spot.x, spot.y);
			loop.start();
		}
	};

	const onDown = (event: PointerEvent) => {
		const trip = voyage.current;
		if (!event.isPrimary || !awake || !trip || event.button !== 0 || (event.target as Element).closest("button, a")) return;
		event.currentTarget.setPointerCapture(event.pointerId);
		drag.current = {
			id: event.pointerId,
			x: event.clientX,
			y: event.clientY,
			yaw: trip.turn.yaw,
			pitch: trip.turn.pitch,
			pixel: (2 * trip.lens.spanY) / Math.max(event.currentTarget.getBoundingClientRect().height, 1),
			time: event.timeStamp,
			rises: event.pointerType === "mouse",
			far: false,
		};
		trip.turn.held = true;
		trip.turn.yawSpeed = 0;
		trip.turn.pitchSpeed = 0;
	};

	const letGo = (event: PointerEvent) => {
		const press = drag.current;
		const trip = voyage.current;
		if (press.id !== event.pointerId) return;
		press.id = -1;
		if (!trip) return;
		const isAnswered = awake && event.type === "pointerup";
		trip.turn.held = false;
		trip.turn.rested = 0;
		if (!isAnswered || event.timeStamp - press.time > 90) trip.turn.yawSpeed = trip.turn.pitchSpeed = 0;
		if (event.type === "pointercancel") Object.assign(trip.turn, { yaw: press.yaw, pitch: press.pitch });
		if (isAnswered && !press.far) {
			const spot = spotOf(event);
			splashAt(spot.x, spot.y);
		}
		disturb();
	};

	const onLeave = (event: PointerEvent) => {
		if (event.pointerType !== "mouse") return;
		voyage.current?.point(0, 0);
		if (awake) loop.start();
	};

	const onKeyDown = (event: KeyboardEvent) => {
		if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
		const trip = voyage.current;
		const across = (event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0) * words.side;
		const rise = event.key === "ArrowUp" ? 1 : event.key === "ArrowDown" ? -1 : 0;
		const sends = event.key === "Enter" || event.key === " ";
		if (!awake || !trip || !(across || rise || sends)) return;
		event.preventDefault();
		trip.turn.rested = 0;
		if (sends) {
			if (event.repeat) return;
			splashAt(0, -0.55);
			disturb();
		} else if (reducedMotion) {
			trip.turn.yaw += across * 0.12;
			trip.turn.pitch = clamp(trip.turn.pitch + rise * 0.02, REACH.down, REACH.up);
		} else {
			trip.turn.yawSpeed = clamp(trip.turn.yawSpeed + across * 0.22, -1, 1);
			trip.turn.pitchSpeed = clamp(trip.turn.pitchSpeed + rise * 0.05, -0.2, 0.2);
		}
		loop.start();
	};

	const callWave = () => {
		if (awake) {
			voyage.current?.callBigOne(look.current);
			disturb();
		}
		onCtaClick?.();
	};

	const notice = (near: boolean) => {
		voyage.current?.notice(near && awake);
		if (awake) loop.start();
	};

	const Action = ctaHref ? "a" : "button";
	const shown = reducedMotion || paused ? "" : SHOWN;

	return (
		<div
			ref={root}
			data-copy={copy}
			onPointerMove={onMove}
			onPointerDown={onDown}
			onPointerUp={letGo}
			onPointerCancel={letGo}
			onLostPointerCapture={letGo}
			onPointerLeave={onLeave}
			className={`group/sea isolate touch-pan-y overflow-hidden select-none [contain:size] [contain-intrinsic-height:20rem] [:where(&)]:relative [:where(&)]:h-full [:where(&)]:w-full [--side:1] [&:dir(rtl)]:[--side:-1] [&:dir(rtl)]:p-px print:bg-white! print:text-black! ${awake ? "cursor-grab active:cursor-grabbing" : ""} ${className ?? ""}`}
			style={{ "--ring": light.plate.ground, "--paper": light.plate.ground, "--lit": light.plate.lit } as CSSProperties}
		>
			<div className="absolute inset-0 [container-type:size]">
				<div aria-hidden className="absolute inset-0 bg-no-repeat scale-x-(--side) print:hidden" style={standIn}>
					{phase === "failed" ? <Engraving sunColor={sunColor} boat={boat} /> : null}
				</div>
				<div ref={film} aria-hidden className="absolute inset-0 scale-x-(--side)" />
				{phase === "failed" ? null : (
					<div
						role="application"
						aria-label={sceneLabel ?? `The sea after a storm${boat ? ", with a fishing boat" : ""}. Look around with the arrow keys, make a splash with Enter.`}
						aria-disabled={!awake}
						tabIndex={awake ? 0 : -1}
						onKeyDown={onKeyDown}
						onMouseDown={refuseFocus}
						className="absolute inset-0 -outline-offset-8 outline-white/70 focus-visible:outline-2"
					/>
				)}
				<div ref={page} className={`pointer-events-none absolute inset-0 [--lift:0px] [--widest:43cqi] [--full:calc(100cqi_-_max(20px,5.5cqi)_-_1.25rem)] ${lettersFor(textOf(title))}`} style={{ "--longest": longestOf(textOf(title)) } as CSSProperties}>
					{title ? (
						<h1
							ref={line}
							className="absolute inset-x-0 top-0 flex origin-[50%_59cqh] [align-items:last_baseline] overflow-clip ps-[max(20px,5.5cqi)] pe-5 pb-(--lift) text-[length:min(var(--letters),max(var(--widest)/var(--longest),min(16px,var(--full)/var(--longest))))] leading-(--line) font-bold tracking-[-0.042em] before:h-[calc(59.25cqh-var(--lift))] print:transform-none! print:text-black! print:[clip-path:none]!"
							style={{ color: light.horizonInk }}
						>
							<span
								ref={letters}
								className="block max-w-[max(var(--widest),var(--longest)*1em)] pb-[0.1em] text-balance [overflow-wrap:anywhere] group-data-[copy=before]/sea:[clip-path:inset(100%)] print:transform-none! print:[clip-path:none]!"
							>
								{title}
							</span>
						</h1>
					) : null}
					<div className="absolute start-[max(20px,5.5cqi)] top-[calc(59cqh+max(26px,5.2cqh))] flex [--gap:max(18px,2.6cqh)] [--room:calc(41cqh_-_max(26px,5.2cqh)_-_var(--gap)_-_max(60px,7cqh,2.75rem))] [@container(max-height:360px)]:top-[64cqh] [@container(max-height:360px)]:[--gap:10px] [@container(max-height:360px)]:[--room:calc(36cqh_-_max(62px,2.75rem_+_10px))] max-w-[min(38rem,100cqi-40px)] flex-col items-start">
						{subtitle ? (
							<p
								ref={log}
								className={`${shown} [--rows:var(--wide)] [@container(min-width:17rem)_and_(max-width:22.4rem)]:[--rows:var(--slim)] [@container(max-width:16.99rem)]:[--rows:var(--thin)] font-mono text-[min(clamp(0.8125rem,1.05cqi,1.375rem),max(10px,var(--room)/var(--rows)/1.25))] leading-[clamp(1.25em,var(--room)/var(--rows),1.75em)] whitespace-pre-wrap text-(--ink) print:text-black!`}
								style={{ "--ink": light.waterInk, ...rowsFor(textOf(subtitle)) } as CSSProperties}
							>
								{subtitle}
							</p>
						) : null}
						{ctaLabel ? (
							<Action
								{...(ctaHref ? { href: ctaHref } : { type: "button" as const })}
								onClick={callWave}
								onPointerEnter={() => notice(true)}
								onPointerLeave={() => notice(false)}
								onFocus={() => notice(true)}
								onBlur={() => notice(false)}
								className={`${shown} pointer-events-auto relative mt-(--gap) flex min-h-11 cursor-pointer items-center rounded-[3px] bg-(--paper) text-(--ink) group-data-[copy=before]/sea:bg-transparent px-[1.45em] py-[0.72em] text-start text-[min(clamp(0.9375rem,1.12cqi,1.5rem),8cqi)] leading-tight font-semibold outline-offset-4 outline-(--ring) first:mt-0 hover:bg-(--lit) hover:duration-150 focus-visible:outline-2 active:top-px active:bg-(--paper) print:bg-transparent! print:text-black!`}
								style={{ "--ink": light.plate.text } as CSSProperties}
							>
								{ctaLabel}
							</Action>
						) : null}
					</div>
				</div>
			</div>
		</div>
	);
}

function Engraving({ sunColor, boat }: { sunColor: string; boat: boolean }) {
	return (
		<>
			<svg viewBox="0 0 100 41" preserveAspectRatio="none" className="absolute bottom-0 h-[41%] w-full" style={{ left: `${(SUN_AT - 0.5) * 100}%` }}>
				<path d={drawGlitter()} fill="none" stroke={sunColor} strokeWidth="1.5" strokeLinecap="round" opacity="0.7" vectorEffect="non-scaling-stroke" />
			</svg>
			{boat ? (
				<svg
					viewBox="-10 -10 20 11"
					className="absolute top-[calc(59%-7.9cqh)] left-[58.5%] h-[13cqh] -translate-x-1/2 [@container(max-aspect-ratio:1/1)]:top-[calc(59%-4.7cqh)] [@container(max-aspect-ratio:1/1)]:left-[85.5%] [@container(max-aspect-ratio:1/1)]:h-[7.7cqh]"
				>
					<path fill="#081116" d="M-8.6-2.9Q-7.8-1.2-7.2.1H7L7.2-1.5Q2-1-2-1.3-6-1.9-8.6-2.9M.7-1.2V-3H.2V-3.3H4.6V-3H4.4V-1.2M3.6-3.2V-4.4H4V-3.2" />
					<path fill="#8f3416" d="M5.2-6.3 8.2-2.3 5.2-2.2" />
					<path fill="none" stroke="#081116" strokeWidth=".22" d="M-3.1-1V-9.1M5-1V-6.7M-3.1-2.1.7-5.3" />
					<path fill="none" stroke="#081116" strokeWidth=".07" d="M-8.6-2.9-3.1-8.9 5-6.6 7.3-1.5M-4.4-1.6-3.1-8.9-1.8-1.4M.7-5.3-3.1-8.9" />
				</svg>
			) : null}
		</>
	);
}
