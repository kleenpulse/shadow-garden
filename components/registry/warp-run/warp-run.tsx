"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties, type KeyboardEvent, type MouseEvent, type PointerEvent } from "react";
import { flushSync } from "react-dom";
import { useAnimationLoop, type Metrics } from "@/hooks/use-animation-loop";
import { COLORS, createFlight, paintOf, readPalette, withinRange, type CopySpot, type Look, type Palette, type Stage } from "./warp-run-flight";
import { createSky, dice, type Sky } from "./warp-run-sky";

export type WarpDensity = "6000" | "12000" | "24000" | "36000";

export interface WarpRunProps {
	title?: string;
	subtitle?: string;
	ctaLabel?: string;
	ctaHref?: string;
	onCtaClick?: () => void;
	place?: number;
	onArrive?: (place: number) => void;
	sceneLabel?: string;
	jumpSeconds?: number;
	density?: WarpDensity;
	streakColor?: string;
	accentColor?: string;
	warmColor?: string;
	backgroundColor?: string;
	speed?: number;
	streakLength?: number;
	steer?: number;
	rollOnDrag?: boolean;
	paused?: boolean;
	reducedMotion?: boolean;
	className?: string;
}

const PATIENCE = 1.5;
const MOST_PIXELS = 3.7e6;
const FULL_BANK = 0.48;
const BANK_BY_KEY = 0.3;
const SOFT_HOLD = 22;

const APPEAR =
	"group-data-[copy=away]/ship:opacity-0 group-data-[copy=before]/ship:opacity-0 group-data-[copy=before]/ship:transition-none group-data-[copy=away]/ship:duration-350 group-data-[copy=away]/ship:ease-in group-data-[copy=here]/ship:ease-out motion-reduce:transition-none";
const APPEAR_LAST = `${APPEAR} transition-opacity group-data-[copy=here]/ship:delay-450 group-data-[copy=here]/ship:duration-700`;
const ON_PAPER = "print:translate-none! print:opacity-100! print:transition-none!";
const FOLLOW_PAGE = "[text-align:-webkit-match-parent] [text-align:match-parent]";

const SPLITS_INTO_LETTERS = /^[\p{Script=Latin}\p{Script=Greek}\p{Script=Cyrillic}\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Lm}\p{N}\p{P}]+$/u;
const BREAKS_ANYWHERE = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u;
const HAS_WIDE_LETTERS = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u;
const LETTER_AND_ITS_MARKS = /[\p{Ps}\p{Pi}]*.[\p{Pe}\p{Pf}\p{Po}\p{Lm}]*/gu;

const piecesOf = (word: string) => (SPLITS_INTO_LETTERS.test(word) && word.match(LETTER_AND_ITS_MARKS)) || [word];
const widthOf = (word: string) => word.length * (HAS_WIDE_LETTERS.test(word) ? 1.8 : 1);
const narrowest = (word: string) => (BREAKS_ANYWHERE.test(word) ? Math.min(widthOf(word), 10.8) : widthOf(word));
const directionOf = (text: string) => (/^\P{L}*[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufeff]/u.test(text) ? "rtl" : "ltr");

function measureLetters(heading: HTMLElement, mirrored: boolean) {
	const letters = Array.from(heading.querySelectorAll<HTMLElement>("[data-piece]"), (piece) => ({
		piece,
		word: piece.parentElement,
		line: Math.round(piece.offsetTop / piece.offsetHeight),
		start: mirrored ? heading.offsetWidth - piece.offsetLeft - piece.offsetWidth : piece.offsetLeft,
		width: piece.offsetWidth,
	})).sort((a, b) => a.line - b.line || a.start - b.start);
	let rank = 0;
	const ranks = letters.map(({ line, word }, i) => {
		const before = letters[i - 1];
		rank = before?.line === line ? rank + (before.word === word ? 1 : 2) : 0;
		return rank;
	});
	const widest = Math.max(...letters.map(({ start, width }) => start + width));
	const step = ((mirrored ? -1 : 1) * widest) / (Math.max(...ranks) + 1);
	letters.forEach(({ piece }, i) => piece.style.setProperty("--along", `${(ranks[i] * step).toFixed(1)}px`));
}

function Title({ text }: { text: string }) {
	const words = text.normalize("NFC").split(/\s+/).filter(Boolean);
	const longest = Math.max(4, ...words.map(narrowest));
	const scale = Math.min(1, Math.max(0.5, Math.sqrt(30 / words.reduce((sum, word) => sum + widthOf(word), words.length))));

	return (
		<h1
			dir={directionOf(text)}
			aria-label={text}
			className={`${FOLLOW_PAGE} relative -ms-[0.055em] font-[family-name:var(--font-title,ui-sans-serif,system-ui,sans-serif)] leading-[1.02] font-medium [&:dir(rtl)]:leading-[1.24] tracking-[-0.012em] text-balance [--column:41cqi] [--high:7.5rem] [--low:min(3rem,10.5cqh,7cqi)] [--want:min(6.6cqi,11.4cqh)] [@container(orientation:portrait)]:[--column:86cqi] [@container(orientation:portrait)]:[--high:6rem] [@container(orientation:portrait)]:[--low:min(2.5rem,9cqh,15cqi)] [@container(orientation:portrait)]:[--want:min(12.6cqi,9cqh)]`}
			style={{ fontSize: `min(calc(clamp(var(--low), var(--want), var(--high)) * ${scale.toFixed(3)}), calc(var(--column) / ${(longest * 0.56).toFixed(2)}))` }}
		>
			{words.map((word, at) => (
				<span key={at} aria-hidden>
					{at > 0 ? " " : null}
					<span dir={directionOf(word)} className={BREAKS_ANYWHERE.test(word) ? undefined : "inline-block whitespace-nowrap"}>
						{piecesOf(word).map((piece, i) => (
							<span
								key={i}
								data-piece
								className={`${APPEAR} ${ON_PAPER} inline-block transition-[opacity,translate] group-data-[copy=away]/ship:translate-x-[calc(var(--along,0px)*0.33)] group-data-[copy=before]/ship:translate-x-[calc(var(--along,0px)*0.16)] group-data-[copy=here]/ship:duration-1300 group-data-[copy=here]/ship:ease-[cubic-bezier(0.16,1,0.3,1)]`}
							>
								{piece}
							</span>
						))}
					</span>
				</span>
			))}
		</h1>
	);
}

function Thread({ className }: { className: string }) {
	return (
		<svg viewBox="0 0 100 3" preserveAspectRatio="none" fill="currentColor" className={`absolute top-[2px] right-1/2 h-[3px] origin-right opacity-90 ${className}`}>
			<path d="M0 1.5L100 0.5V2.5Z" />
		</svg>
	);
}

function StarOnRail() {
	return (
		<span aria-hidden className="relative block h-[7px] w-[3.4em] shrink-0 scale-x-(--side) [@container(max-width:16rem)]:hidden [@container(orientation:landscape)_and_(max-width:32rem)]:hidden">
			<span className={`${APPEAR_LAST} absolute inset-x-0 top-[3px] h-px bg-current opacity-22`} />
			<span className="absolute top-0 -left-[3px] size-[7px] translate-x-(--throttle) transition-[translate,opacity] duration-500 ease-out group-active/throttle:duration-200 group-data-[copy=away]/ship:translate-x-[60cqi] group-data-[copy=away]/ship:opacity-0 group-data-[copy=away]/ship:[transition:translate_600ms_cubic-bezier(0.4,0,1,1),opacity_240ms_ease-out_420ms] group-data-[copy=before]/ship:-translate-x-[12em] group-data-[copy=before]/ship:opacity-0 group-data-[copy=before]/ship:transition-none motion-reduce:transition-none">
				<Thread className="w-[60cqi] scale-x-0 group-data-[copy=away]/ship:scale-x-100 group-data-[copy=away]/ship:[transition:scale_600ms_cubic-bezier(0.4,0,1,1)]" />
				<Thread className="w-[3.1em] scale-x-25 transition-[scale] duration-500 ease-out group-active/throttle:duration-200 group-hover/throttle:scale-x-100 group-focus-visible/throttle:scale-x-100 group-active/throttle:scale-x-40 group-data-[copy=away]/ship:scale-x-100 group-data-[copy=before]/ship:scale-x-500 motion-reduce:transition-none" />
				<span className="absolute inset-0 rounded-full bg-current shadow-[0_0_10px_2px_color-mix(in_srgb,var(--air)_60%,transparent)]" />
			</span>
		</span>
	);
}

const PAINTED_STARS = (() => {
	const random = dice(29);
	return Array.from({ length: 150 }, () => {
		const x = random() * 100;
		const y = random() * 100;
		return { x, y, size: 0.5 + 1.1 * random() ** 4, light: 0.25 + 0.65 * random() ** 2 };
	});
})();

function Painting({ palette, place }: { palette: Palette; place: number }) {
	const { hex } = palette;
	const { air, ground, moonlit } = paintOf(palette, place);
	const limb = "circle at calc(50% + var(--x)) calc(50% + var(--y) - var(--lift, 0cqh))";
	return (
		<div
			aria-hidden
			className="absolute inset-0 -z-10 overflow-hidden [--r:296cqh] [--x:124.6cqh] [--y:256.9cqh] [--sun-x:-17.6cqh] [--sun-y:-3cqh] print:hidden [@container(orientation:portrait)]:[--r:263.9cqh] [@container(orientation:portrait)]:[--x:56.9cqh] [@container(orientation:portrait)]:[--y:247.2cqh] [@container(orientation:portrait)]:[--sun-x:-2cqh] [@container(orientation:portrait)]:[--sun-y:-10cqh] scale-x-(--side)"
		>
			<div
				className="absolute top-[calc(24cqh-var(--lift,0cqh))] left-[calc(50%-60cqh)] h-[54cqh] w-[128cqh] -translate-1/2 rotate-[54deg] opacity-45 [@container(orientation:portrait)]:left-[calc(50%-17cqh)]"
				style={{ background: "radial-gradient(closest-side, rgb(188 166 128 / 0.6), rgb(178 159 128 / 0.52) 12%, rgb(164 150 128 / 0.38) 26%, rgb(150 143 130 / 0.24) 42%, rgb(141 139 132 / 0.12) 60%, rgb(134 134 132 / 0.04) 80%, transparent)" }}
			/>
			<svg className="absolute inset-0 size-full" fill={hex.thread}>
				{PAINTED_STARS.map(({ x, y, size, light }, i) => (
					<circle key={i} cx={`${x}%`} cy={`${y}%`} r={size} opacity={light} />
				))}
			</svg>
			<div
				className="absolute inset-0"
				style={{
					background: `radial-gradient(${limb}, transparent var(--r), ${hex.dusk} calc(var(--r) + 0.2cqh), ${hex.thread} calc(var(--r) + 1cqh), rgb(${air} / 0.92) calc(var(--r) + 2.4cqh), rgb(${air} / 0.58) calc(var(--r) + 3.8cqh), rgb(${air} / 0.26) calc(var(--r) + 5.4cqh), rgb(${air} / 0.09) calc(var(--r) + 7.2cqh), rgb(${air} / 0.02) calc(var(--r) + 9cqh), transparent calc(var(--r) + 11cqh))`,
					maskImage: "radial-gradient(circle at calc(50% + var(--sun-x)) calc(50% + var(--sun-y) - var(--lift, 0cqh)), black 0, rgb(0 0 0 / 0.82) 14cqh, rgb(0 0 0 / 0.5) 32cqh, rgb(0 0 0 / 0.24) 52cqh, rgb(0 0 0 / 0.1) 74cqh, rgb(0 0 0 / 0.03) 96cqh, transparent 120cqh)",
				}}
			/>
			<div className="absolute inset-0" style={{ background: `radial-gradient(${limb}, rgb(${moonlit}) calc(var(--r) - 75cqh), rgb(${ground}) calc(var(--r) - 2cqh), rgb(${ground}) var(--r), transparent calc(var(--r) + 0.12cqh))` }} />
		</div>
	);
}

const neverChanges = () => () => {};
const refuseFocus = (event: MouseEvent) => event.preventDefault();

function spotOf(copy: HTMLElement, { offsetWidth: width, offsetHeight: height }: HTMLElement, mirrored: boolean): CopySpot | null {
	if (copy.offsetHeight === 0 || height < 2) return null;
	const start = mirrored ? width - copy.offsetLeft - copy.offsetWidth : copy.offsetLeft;
	return { left: (start - width / 2) / height, top: 0.5 - copy.offsetTop / height };
}

export default function WarpRun({
	title = "Elsewhere by midnight",
	subtitle = "The night ship calls at seven worlds. The next one is a few seconds away.",
	ctaLabel = "Open the throttle",
	ctaHref,
	onCtaClick,
	place = 1,
	onArrive,
	sceneLabel = "View from the ship. Use the arrow keys to steer.",
	jumpSeconds = 4,
	density = "24000",
	streakColor = COLORS.thread,
	accentColor = COLORS.air,
	warmColor = COLORS.dusk,
	backgroundColor = COLORS.space,
	speed = 0.3,
	streakLength = 0.2,
	steer = 0.6,
	rollOnDrag = true,
	paused = false,
	reducedMotion = false,
	className,
}: WarpRunProps) {
	const host = useRef<HTMLDivElement>(null);
	const gauge = useRef<HTMLDivElement>(null);
	const copyBlock = useRef<HTMLDivElement>(null);
	const canvasRef = useRef<HTMLCanvasElement | null>(null);
	const sky = useRef<Sky | null | undefined>(undefined);
	const box = useRef<Metrics | null>(null);
	const mirrored = useRef(false);
	const [flight] = useState(createFlight);
	const stage = useRef<Stage>("here");
	const waited = useRef(0);
	const entered = useRef(false);
	const asked = useRef(false);
	const wheel = useRef<number | null>(null);
	const keys = useRef({ x: 0, y: 0 });
	const startedFrom = useRef<number | null>(null);
	const cameFromServer = useSyncExternalStore(neverChanges, () => false, () => true);
	const [alreadyShown] = useState(cameFromServer);
	const [phase, setPhase] = useState<"compiling" | "running" | "failed">("compiling");
	const awake = phase === "running" && !paused;
	const [copy, setCopy] = useState<"before" | "here" | "away">(alreadyShown || reducedMotion ? "here" : "before");
	const [painted, setPainted] = useState<number | null>(null);
	const [pressed, setPressed] = useState(false);
	const [epoch, setEpoch] = useState(0);
	const palette = useMemo(() => readPalette(streakColor, accentColor, warmColor, backgroundColor), [streakColor, accentColor, warmColor, backgroundColor]);
	const look = useRef<Look>(withinRange({ palette, speed, streakLength, steer, seconds: jumpSeconds, stars: density }));
	const calls = useRef({ onCtaClick, onArrive, ctaHref });

	const ask = () => {
		asked.current = true;
		setPressed(true);
	};

	const answer = () => {
		const { onCtaClick, ctaHref } = calls.current;
		asked.current = false;
		setPressed(false);
		if (onCtaClick) queueMicrotask(onCtaClick);
		if (ctaHref) queueMicrotask(() => window.location.assign(ctaHref));
	};

	const announce = () => {
		const { place } = flight;
		queueMicrotask(() => flushSync(() => calls.current.onArrive?.(place)));
	};

	const showCopy = () =>
		queueMicrotask(() => {
			host.current?.getBoundingClientRect();
			setCopy("here");
		});

	const cutToNext = () => {
		flight.next();
		if (painted !== null) setPainted(flight.place);
		answer();
		announce();
	};

	const leave = () => {
		flight.leave();
		stage.current = "leaving";
		setCopy("away");
	};

	const reach = (next: Stage) => {
		const arrives = stage.current !== "arriving";
		stage.current = next;
		if (next === "corridor") {
			setCopy("before");
			if (asked.current) answer();
			return;
		}
		if (arrives && entered.current) announce();
		if (arrives) showCopy();
		if (next === "arriving") return;
		entered.current = true;
		if (asked.current) leave();
	};

	const land = () => {
		if (asked.current && flight.dipping()) cutToNext();
		else if (asked.current) answer();
		flight.settle();
		if (stage.current !== "here") reach("here");
	};

	const standIn = () => {
		setPainted(flight.place);
		setCopy("here");
	};

	const giveUp = () => {
		land();
		setPhase("failed");
		standIn();
	};

	const loop = useAnimationLoop({
		target: gauge,
		halted: phase !== "compiling" && paused,
		haltOffscreen: !pressed,
		dpr: 2,
		onResize: (metrics) => {
			const root = host.current;
			const block = copyBlock.current;
			if (!root) return;
			const shrink = Math.min(1, Math.sqrt(MOST_PIXELS / (metrics.bufferWidth * metrics.bufferHeight)));
			box.current = {
				...metrics,
				dpr: metrics.dpr * shrink,
				bufferWidth: Math.max(1, Math.round(metrics.bufferWidth * shrink)),
				bufferHeight: Math.max(1, Math.round(metrics.bufferHeight * shrink)),
			};
			mirrored.current = getComputedStyle(root).direction === "rtl";
			root.style.setProperty("--side", mirrored.current ? "-1" : "1");
			const heading = block?.querySelector("h1");
			if (heading) measureLetters(heading, mirrored.current);
			flight.layOut(metrics, block && spotOf(block, root, mirrored.current));
			root.style.setProperty("--lift", `${(flight.firstLift * 100).toFixed(2)}cqh`);
		},
		onFrame: ({ dt }) => {
			const scene = sky.current;
			if (scene === undefined) return;
			const canvas = canvasRef.current;
			const size = box.current;
			const state = scene ? scene.state() : "failed";
			if (!scene || !canvas || state === "failed") {
				giveUp();
				return false;
			}
			if (state === "compiling" || !size || size.width < 2 || size.height < 2) {
				if (asked.current) land();
				waited.current += dt;
				if (waited.current > PATIENCE && painted === null) standIn();
				return;
			}
			const first = canvas.style.opacity !== "1";
			const returns = first && entered.current;
			if ((paused || returns) && (stage.current !== "here" || flight.dipping())) land();
			if (first && !entered.current && !paused && !reducedMotion && painted === null) flight.enter(alreadyShown);
			if (reducedMotion && asked.current && !flight.dipping()) answer();
			flight.step(first ? 0 : dt, look.current, reducedMotion);
			if (asked.current && flight.isDark()) cutToNext();
			flight.describe(size, look.current, mirrored.current);
			scene.draw(size, flight.sheet, look.current.stars);
			if (first) {
				canvas.style.opacity = "1";
				setPhase("running");
				stage.current = flight.stage();
				if (stage.current === "here") {
					entered.current = true;
					setCopy("here");
				}
			} else if (flight.stage() !== stage.current) reach(flight.stage());
			return reducedMotion && !flight.dipping() ? false : undefined;
		},
	});

	useEffect(() => {
		const root = host.current;
		if (!root) return;
		const canvas = document.createElement("canvas");
		canvas.className = "absolute inset-0 size-full opacity-0 transition-opacity duration-500 motion-reduce:transition-none print:hidden";
		root.prepend(canvas);
		if (box.current) {
			canvas.width = box.current.bufferWidth;
			canvas.height = box.current.bufferHeight;
		}
		const scene = createSky(canvas);
		sky.current = scene;
		canvasRef.current = canvas;
		waited.current = 0;
		loop.start();
		if (!scene) {
			canvas.remove();
			return;
		}
		const onLost = (event: Event) => {
			event.preventDefault();
			sky.current = null;
			canvas.style.transition = "none";
			canvas.style.opacity = "0";
			loop.start();
		};
		const onRestored = () => setEpoch((count) => count + 1);
		canvas.addEventListener("webglcontextlost", onLost);
		canvas.addEventListener("webglcontextrestored", onRestored);
		return () => {
			canvas.removeEventListener("webglcontextlost", onLost);
			canvas.removeEventListener("webglcontextrestored", onRestored);
			sky.current = undefined;
			asked.current = false;
			scene.dispose();
			canvas.remove();
			setPressed(false);
			setPhase("compiling");
		};
	}, [epoch, flight, loop]);

	useLayoutEffect(() => {
		look.current = withinRange({ palette, speed, streakLength, steer, seconds: jumpSeconds, stars: density });
		calls.current = { onCtaClick, onArrive, ctaHref };
		loop.paint();
	}, [palette, speed, streakLength, steer, jumpSeconds, density, paused, reducedMotion, onCtaClick, onArrive, ctaHref, loop]);

	useLayoutEffect(() => {
		if (startedFrom.current === place) return;
		startedFrom.current = place;
		flight.goTo(place);
		loop.paint();
	}, [place, flight, loop]);

	useLayoutEffect(() => {
		loop.resize();
		document.fonts?.addEventListener("loadingdone", loop.resize);
		return () => document.fonts?.removeEventListener("loadingdone", loop.resize);
	}, [title, subtitle, ctaLabel, loop]);

	const openThrottle = (event: MouseEvent) => {
		if (ctaHref && (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)) {
			onCtaClick?.();
			return;
		}
		event.preventDefault();
		if (!awake) {
			cutToNext();
			loop.paint();
		} else if (reducedMotion) {
			ask();
			flight.dip();
			loop.start();
		} else if (stage.current !== "corridor" || !entered.current) {
			ask();
			if (stage.current === "here") leave();
		}
	};

	const steerTo = (event: PointerEvent<HTMLDivElement>) => {
		const mouse = event.pointerType === "mouse";
		if (!event.isPrimary || !(mouse || event.buttons)) return;
		const area = event.currentTarget.getBoundingClientRect();
		const side = mirrored.current ? -1 : 1;
		const rise = mouse ? 1 - ((event.clientY - area.top) / area.height) * 2 : 0;
		flight.aim(side * (((event.clientX - area.left) / area.width) * 2 - 1), rise);
		if (wheel.current === null) return;
		if (!(event.buttons & 1)) return letGo(event);
		const turned = ((event.clientX - wheel.current) / area.height) * 1.1;
		flight.bankTo(side * FULL_BANK * Math.tanh(turned / FULL_BANK));
	};
	const takeWheel = (event: PointerEvent<HTMLDivElement>) => {
		if (!rollOnDrag || !event.isPrimary || event.button !== 0 || (event.target as Element).closest("a, button")) return;
		wheel.current = event.clientX;
		event.currentTarget.setPointerCapture(event.pointerId);
	};
	const letGo = (event?: PointerEvent) => {
		if (event && !event.isPrimary) return;
		wheel.current = null;
		flight.bankTo(null);
		if (event?.type === "pointercancel") flight.stopSwing();
		if (event && event.pointerType !== "mouse") flight.aim(0, 0);
	};
	const lookAhead = (event: PointerEvent) => {
		if (event.isPrimary) flight.aim(0, 0);
	};

	const steerByKey = (event: KeyboardEvent) => {
		const across = (event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0) * (mirrored.current ? -1 : 1);
		const rise = event.key === "ArrowUp" ? 1 : event.key === "ArrowDown" ? -1 : 0;
		if (!across && !rise) return;
		const held = event.type === "keydown" && awake && !event.altKey && !event.ctrlKey && !event.metaKey;
		if (held) event.preventDefault();
		if (across) keys.current.x = held ? across : 0;
		else keys.current.y = held ? rise : 0;
		flight.aim(keys.current.x, keys.current.y);
		if (across && rollOnDrag) flight.bankTo(held ? BANK_BY_KEY * across : null, SOFT_HOLD);
	};
	const leaveKeys = () => {
		keys.current = { x: 0, y: 0 };
		flight.aim(0, 0);
		letGo();
	};

	const Action = ctaHref ? "a" : "button";

	return (
		<div
			ref={host}
			data-copy={copy}
			onPointerMove={steerTo}
			onPointerDown={takeWheel}
			onPointerUp={letGo}
			onPointerCancel={letGo}
			onLostPointerCapture={letGo}
			onPointerLeave={lookAhead}
			className={["group/ship isolate [:where(&)]:relative [:where(&)]:h-full [:where(&)]:w-full touch-pan-y overflow-hidden select-none [container-type:size] [--side:1] [&:dir(rtl)]:[--side:-1] print:bg-white! print:text-black!", className].filter(Boolean).join(" ")}
			style={{ backgroundColor: palette.hex.space, color: palette.ink, "--air": palette.hex.air } as CSSProperties}
		>
			<div ref={gauge} aria-hidden className="pointer-events-none absolute inset-0 [&:dir(rtl)]:p-px" />
			{painted === null ? null : <Painting palette={palette} place={painted} />}
			{phase === "failed" || reducedMotion ? null : (
				<div
					role="application"
					aria-label={sceneLabel}
					aria-disabled={!awake}
					tabIndex={awake ? 0 : -1}
					onKeyDown={steerByKey}
					onKeyUp={steerByKey}
					onBlur={leaveKeys}
					onMouseDown={refuseFocus}
					className="absolute inset-0 -outline-offset-8 outline-current/70 focus-visible:outline-2"
				/>
			)}
			<div ref={copyBlock} className="pointer-events-none absolute start-[55cqi] bottom-[11cqh] w-[41cqi] [overflow-wrap:anywhere] [@container(orientation:portrait)]:start-[7cqi] [@container(orientation:portrait)]:bottom-[9cqh] [@container(orientation:portrait)]:w-[86cqi]">
				{title ? <Title text={title} /> : null}
				{subtitle ? (
					<p dir="auto" aria-live="polite" className={`${APPEAR} ${ON_PAPER} ${FOLLOW_PAGE} mt-[1.5em] max-w-[34ch] text-[clamp(0.9375rem,1.3cqi,1.75rem)] leading-normal text-pretty whitespace-pre-line opacity-80 transition-opacity group-data-[copy=here]/ship:delay-300 group-data-[copy=here]/ship:duration-900 [@container(orientation:portrait)]:text-[clamp(1rem,4.2cqi,1.75rem)]`}>{subtitle}</p>
				) : null}
				{ctaLabel ? (
					<Action
						{...(ctaHref ? { href: ctaHref } : { type: "button" as const })}
						onClick={openThrottle}
						onPointerEnter={() => flight.arm(true)}
						onPointerLeave={() => flight.arm(false)}
						onFocus={(event) => {
							if (event.currentTarget.matches(":focus-visible")) flight.arm(true);
						}}
						onBlur={() => flight.arm(false)}
						onPointerDown={(event) => flight.pull(event.button === 0)}
						onPointerUp={() => flight.pull(false)}
						onPointerCancel={() => flight.pull(false)}
						onKeyDown={(event) => flight.pull(event.key === " " && !ctaHref)}
						onKeyUp={() => flight.pull(false)}
						className="group/throttle pointer-events-auto relative [--throttle:0.2em] hover:[--throttle:3.2em] focus-visible:[--throttle:3.2em] active:[--throttle:0.7em] mt-[1.9em] inline-flex min-h-13 max-w-full items-center gap-[1.1em] rounded-full py-[0.7em] ps-[1.7em] pe-[1.5em] text-start text-[clamp(0.9375rem,1.2cqi,1.5rem)] font-medium outline-2 outline-offset-4 outline-transparent transition-[outline-color] duration-300 first:mt-0 group-data-[copy=here]/ship:focus-visible:outline-current [@container(orientation:portrait)]:text-[clamp(1rem,4.2cqi,1.5rem)]"
					>
						<span aria-hidden className={`${APPEAR_LAST} absolute inset-0 print:hidden`}>
							<span className="absolute inset-0 rounded-full bg-[color-mix(in_srgb,var(--air)_50%,currentColor)] opacity-18 transition-opacity duration-300 ease-out group-hover/throttle:opacity-28 group-focus-visible/throttle:opacity-28" />
						</span>
						<span dir="auto" className={`${APPEAR_LAST} ${ON_PAPER} relative leading-tight text-balance`}>{ctaLabel}</span>
						<StarOnRail />
					</Action>
				) : null}
			</div>
		</div>
	);
}
