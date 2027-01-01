"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent as Typed, type PointerEvent as PressEvent, type ReactNode } from "react";
import { useAnimationLoop } from "@/hooks/use-animation-loop";
import { createDensity, createEngine, type Engine } from "./intaglio-engine";
import { readableOn, readHex, toLight } from "./intaglio-inks";
import { createMotion } from "./intaglio-motion";
import { paintNote, type Look, type Page } from "./intaglio-paper";

export interface IntaglioProps {
	title?: string;
	subtitle?: string;
	ctaLabel?: string;
	ctaHref?: string;
	onCtaClick?: () => void;
	children?: ReactNode;
	serial?: string;
	legend?: string;
	mark?: string;
	markFont?: string;
	side?: "start" | "end" | "above" | "below";
	size?: number;
	relief?: number;
	drift?: number;
	lineWeight?: number;
	pitch?: number;
	underprint?: number;
	colorShift?: boolean;
	inkA?: string;
	inkB?: string;
	paperColor?: string;
	paused?: boolean;
	reducedMotion?: boolean;
	className?: string;
}

interface Hold {
	id: number;
	x: number;
	y: number;
	isMouse: boolean;
	isOnPrint: boolean;
	isPulling: boolean;
	hasMoved: boolean;
}

const COLORS = { inkA: "#16356b", inkB: "#b03a24", paper: "#eef2f5" };
const SIDEWAYS = 8;
const TAP = 10;
const ON_PAPER = { width: 720, unseen: 480, coarse: 1.5, fine: 3 };
const PAINTS_FOR = 6;
const REINKED_FROM = 0.4;
const FILL = "grid [grid-template:minmax(0,1fr)/minmax(0,1fr)]";
const ROOT = `${FILL} [:where(&)]:relative [:where(&)]:h-full [:where(&)]:min-h-0 [:where(&)]:w-full [:where(&)]:text-(color:--on-paper) isolate overflow-clip touch-pan-y print:bg-white! print:text-black!`;
const HALL = `${FILL} relative [container-type:inline-size] [contain-intrinsic-width:36rem]`;
const GAUGE = "pointer-events-none absolute end-0 bottom-0 size-[110%] transition-none [grid-area:1/1/auto/auto] [padding:inherit] [&:dir(rtl)]:w-[120%]";
const STACKED = {
	column: "items-center px-5 text-center [--tall:9cqh]",
	words: "min-w-0 flex-[1_0_auto] empty:min-h-[46%]",
	room: "min-h-[calc(min(42%,100cqw)*var(--size))] w-[calc(100%*var(--size))] flex-[0_1_calc(100cqw*var(--size))] self-center",
};
const BESIDE = {
	words: `${STACKED.words} [@container(min-width:36rem)]:min-w-[38cqw] [@container(min-width:36rem)]:flex-1`,
	room: `${STACKED.room} [contain-intrinsic-height:min(36rem,62cqw)] [@container(min-width:36rem)]:h-[calc(100%*var(--size))] [@container(min-width:36rem)]:min-h-0 [@container(min-width:36rem)]:w-[calc(62cqw*var(--size))] [@container(min-width:36rem)]:flex-none`,
};
const LAYOUTS = {
	start: { ...BESIDE, flow: "flex flex-col-reverse [@container(min-width:36rem)]:flex-row-reverse", column: "ps-[clamp(1rem,5cqi,3rem)] pe-[clamp(1.25rem,9cqi,5rem)]" },
	end: { ...BESIDE, flow: "flex flex-col [@container(min-width:36rem)]:flex-row", column: "ps-[clamp(1.25rem,9cqi,5rem)] pe-[clamp(1rem,5cqi,3rem)]" },
	above: { ...STACKED, flow: "flex flex-col-reverse" },
	below: { ...STACKED, flow: "flex flex-col" },
};

const NO_SPACES = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/u;
const WIDE_LETTERS = /[\u0b80-\u0bff\u0d00-\u0d7f\u1100-\u11ff\u2e80-\u9fff\uac00-\ud7af\uf900-\ufaff\uff00-\uff60]/g;
const TALL_SCRIPT = /[\u0590-\u1dff\u1ea0-\u1eff\u2e80-\uffff]/;
const MARKED_CAPITAL = /\p{Lu}\p{M}/u;

const lettersIn = (text: string) => text.length + 0.8 * (text.match(WIDE_LETTERS)?.length ?? 0) + 0.3 * (text.match(/[\p{Lu}mw]/gu)?.length ?? 0);
const setLines = (text: string) => (TALL_SCRIPT.test(text) ? "leading-[1.28]" : `tracking-[-0.015em] ${MARKED_CAPITAL.test(text.normalize("NFD")) ? "leading-[1.2]" : "leading-[1.08]"}`);
const wordBreaks = (text: string) => `[overflow-wrap:anywhere] ${/\S{14}/.test(text) ? "hyphens-auto [hyphenate-limit-chars:14_5_4]" : ""}`;
const fitTitle = (title: string) => {
	const longest = NO_SPACES.test(title) ? 4 : Math.max(1, ...title.split(/\s+/).map(lettersIn));
	return { "--fit": Math.min(1, Math.sqrt(32 / lettersIn(title))).toFixed(3), "--word": Math.min(21, longest).toFixed(1) } as CSSProperties;
};
const refuseRepeats = (event: Typed) => {
	if (event.repeat && event.key === "Enter") event.preventDefault();
};

const within = (value: number, low: number, high: number, usual: number) => Math.min(high, Math.max(low, Number.isFinite(value) ? value : usual));
const zoomOf = (element: HTMLElement & { currentCSSZoom?: number }) => element.currentCSSZoom ?? 1;
const isInView = ({ top, right, bottom, left }: DOMRect) => bottom > 0 && right > 0 && top < window.innerHeight && left < window.innerWidth;

export default function Intaglio({
	title = "Issued to the seventh seat",
	subtitle = "Every member of the council holds a note with its own engraving, cut from the serial.",
	ctaLabel = "Claim your note",
	ctaHref,
	onCtaClick,
	children,
	serial = "0002",
	legend = serial,
	mark = "VII",
	markFont = 'Georgia, "Times New Roman", serif',
	side = "end",
	size = 1,
	relief = 1,
	drift = 1,
	lineWeight = 1,
	pitch = 4.2,
	underprint = 1,
	colorShift = true,
	inkA = COLORS.inkA,
	inkB = COLORS.inkB,
	paperColor = COLORS.paper,
	paused = false,
	reducedMotion = false,
	className,
}: IntaglioProps) {
	const heading = String(title ?? "");
	const line = String(subtitle ?? "");
	const label = String(ctaLabel ?? "");
	const text = String(serial ?? "");
	const ring = String(legend ?? "");
	const initials = String(mark ?? "");
	const gauge = useRef<HTMLDivElement>(null);
	const sheet = useRef<HTMLDivElement>(null);
	const slot = useRef<HTMLDivElement>(null);
	const seat = useRef<HTMLDivElement>(null);
	const copy = useRef<HTMLCanvasElement>(null);
	const waves = useRef<HTMLCanvasElement>(null);
	const place = useRef<Page>({ width: 0, height: 0, x: 0, y: 0 });
	const engineRef = useRef<Engine | null>(null);
	const lookRef = useRef<Look | null>(null);
	const note = useRef({ serial: text, legend: ring });
	const shown = useRef(initials);
	const held = useRef<Hold | null>(null);
	const painting = useRef<ReturnType<typeof paintNote> | null>(null);
	const [motion] = useState(createMotion);
	const [density] = useState(createDensity);
	const [phase, setPhase] = useState<"compiling" | "running" | "failed">("compiling");
	const [epoch, setEpoch] = useState(0);
	const isAwake = phase === "running" && !paused;
	const isPressable = isAwake && !reducedMotion;
	const pace = within(drift, 0, 4, 1);
	const isLively = !paused && !reducedMotion && pace > 0;
	const isDrifting = isAwake && isLively;

	const first = useMemo(() => readHex(inkA, COLORS.inkA), [inkA]);
	const second = useMemo(() => readHex(inkB, COLORS.inkB), [inkB]);
	const paper = useMemo(() => readHex(paperColor, COLORS.paper), [paperColor]);
	const look = useMemo(
		() => ({
			mark: initials,
			relief: within(relief, 0, 3, 1),
			lineWeight: within(lineWeight, 0.3, 3, 1),
			pitch: within(pitch, 2.5, 12, 4.2),
			underprint: within(underprint, 0, 3, 1),
			colorShift,
			inkA: toLight(first),
			inkB: toLight(second),
			paper: toLight(paper),
		}),
		[initials, relief, lineWeight, pitch, underprint, colorShift, first, second, paper],
	);

	const engrave = useCallback(() => engineRef.current?.engrave(note.current.serial, note.current.legend), []);
	const present = useCallback((ink: number) => (isPressable ? motion.show(ink) : motion.rest()), [isPressable, motion]);
	const startCopy = useCallback((ratio: number, isOnWhite: boolean) => {
		const width = isOnWhite ? ON_PAPER.width : (seat.current?.offsetWidth ?? 0);
		if (!copy.current || !lookRef.current || width < 2) return null;
		return paintNote(copy.current, isOnWhite ? null : waves.current, { ...note.current, look: lookRef.current, page: place.current, width, ratio, isOnWhite });
	}, []);
	const renewCopy = useCallback(() => {
		if (phase === "failed" && !engineRef.current) painting.current = startCopy(window.devicePixelRatio, false);
	}, [phase, startCopy]);
	const paintOn = useCallback(() => {
		const until = performance.now() + PAINTS_FOR;
		while (painting.current && performance.now() < until) {
			if (painting.current.next().done) painting.current = null;
		}
		return painting.current ? undefined : false;
	}, []);

	const loop = useAnimationLoop({
		target: gauge,
		resizesWith: slot,
		halted: phase === "running" && paused,
		haltOffscreen: true,
		dpr: 2,
		onResize: ({ dpr }) => {
			const page = sheet.current;
			const print = seat.current;
			if (!page || !print || page.clientWidth < 2 || page.clientHeight < 2 || print.offsetWidth < 2) {
				engineRef.current?.sit(null);
				return;
			}
			const room = print.offsetParent as HTMLElement;
			const hall = room.offsetParent as HTMLElement;
			const { clientWidth: width, clientHeight: height } = page;
			const x = hall.offsetLeft + room.offsetLeft + print.offsetLeft + print.offsetWidth / 2;
			const y = hall.offsetTop + room.offsetTop + print.offsetTop + print.offsetHeight / 2;
			const ratio = density.ratioFor(width * height, dpr * zoomOf(page), paused || reducedMotion);
			place.current = { width, height, x, y };
			motion.fit(x, y, print.offsetWidth / 2);
			engineRef.current?.sit({ ...place.current, ratio, unit: print.offsetWidth / 720 });
			renewCopy();
		},
		onFrame: ({ dt }) => {
			const engine = engineRef.current;
			if (!engine) return paintOn();
			if (!engine.isSeated()) return false;
			const state = engine.state();
			if (state === "compiling") {
				if (dt) engine.prepare();
				return;
			}
			if (state === "failed") {
				engineRef.current = null;
				setPhase("failed");
				return false;
			}
			let isMoving = false;
			if (reducedMotion) motion.settle();
			else if (!paused) isMoving = motion.advance(dt, pace, engrave);
			engine.draw(motion.pose);
			if (phase !== "running") {
				engine.canvas.style.opacity = "1";
				setPhase("running");
			}
			if (isMoving && density.changesAfter(dt)) loop.resize();
			return isMoving ? undefined : false;
		},
		gl: () => engineRef.current?.gl,
	});

	useLayoutEffect(() => {
		if (!seat.current) return;
		lookRef.current = { ...look, family: getComputedStyle(seat.current).fontFamily };
		engineRef.current?.wear(lookRef.current);
		loop.paint();
	}, [look, markFont, loop]);

	useLayoutEffect(() => {
		loop.resize();
	}, [side, size, loop]);

	useLayoutEffect(() => {
		if (paused || reducedMotion) {
			motion.finish();
			engrave();
		}
		loop.resize();
	}, [paused, reducedMotion, motion, engrave, loop]);

	useEffect(() => {
		if (!isLively) return;
		motion.stir();
		loop.start();
	}, [isLively, pace, motion, loop]);

	useEffect(() => {
		const host = sheet.current;
		if (!host) return;
		const canvas = document.createElement("canvas");
		canvas.className = "absolute inset-0 size-full opacity-0 print:hidden";
		const engine = createEngine(canvas);
		if (!engine) {
			queueMicrotask(() => setPhase("failed"));
			return;
		}
		host.append(canvas);
		engineRef.current = engine;
		if (lookRef.current) engine.wear(lookRef.current);
		engrave();
		loop.resize();
		const onLost = (event: Event) => {
			event.preventDefault();
			canvas.style.opacity = "0";
			engineRef.current = null;
			setPhase("failed");
		};
		const onRestored = () => setEpoch((times) => times + 1);
		canvas.addEventListener("webglcontextlost", onLost);
		canvas.addEventListener("webglcontextrestored", onRestored);
		return () => {
			canvas.removeEventListener("webglcontextlost", onLost);
			canvas.removeEventListener("webglcontextrestored", onRestored);
			engineRef.current = null;
			engine.dispose();
			canvas.remove();
			setPhase((now) => (now === "failed" ? now : "compiling"));
		};
	}, [epoch, engrave, loop]);

	useEffect(() => {
		const before = note.current;
		const isNew = before.serial !== text;
		if (!isNew && before.legend === ring) return;
		note.current = { serial: text, legend: ring };
		if (isNew) present(1);
		if (isPressable && (isNew || motion.isClosing())) motion.close();
		else engrave();
		loop.start();
	}, [text, ring, isPressable, motion, present, engrave, loop]);

	useEffect(() => {
		if (shown.current === initials) return;
		shown.current = initials;
		present(REINKED_FROM);
		loop.start();
	}, [initials, present, loop]);

	useEffect(() => {
		renewCopy();
		loop.start();
	}, [renewCopy, text, ring, look, markFont, loop]);

	useEffect(() => {
		const onFaces = () => {
			engineRef.current?.reletter();
			renewCopy();
			loop.paint();
		};
		const beforePrint = () => {
			const size = seat.current?.offsetWidth || ON_PAPER.unseen;
			const paper = startCopy(within((ON_PAPER.fine * size) / ON_PAPER.width, ON_PAPER.coarse, ON_PAPER.fine, ON_PAPER.fine), true);
			painting.current = null;
			while (paper && !paper.next().done);
		};
		const afterPrint = () => {
			if (copy.current) copy.current.width = 0;
			renewCopy();
			loop.start();
		};
		document.fonts?.addEventListener("loadingdone", onFaces);
		window.addEventListener("beforeprint", beforePrint);
		window.addEventListener("afterprint", afterPrint);
		return () => {
			document.fonts?.removeEventListener("loadingdone", onFaces);
			window.removeEventListener("beforeprint", beforePrint);
			window.removeEventListener("afterprint", afterPrint);
		};
	}, [renewCopy, startCopy, loop]);

	useEffect(() => {
		if (!lookRef.current) return;
		document.fonts?.load(`700 100px ${lookRef.current.family}`, initials + ring || "0").catch(() => {});
	}, [markFont, initials, ring]);

	const spotOf = useCallback(({ clientX, clientY }: { clientX: number; clientY: number }) => {
		const page = sheet.current;
		const box = page?.getBoundingClientRect();
		if (!page || !box?.width || !box.height) return null;
		const x = (clientX - box.left) / box.width;
		const y = (clientY - box.top) / box.height;
		return { x: x * page.clientWidth, y: y * page.clientHeight, isInside: x >= 0 && x <= 1 && y >= 0 && y <= 1 };
	}, []);

	useEffect(() => {
		if (!isAwake) return;
		const wake = () => {
			motion.stir();
			if (isDrifting && sheet.current && isInView(sheet.current.getBoundingClientRect())) loop.start();
		};
		const letGo = () => {
			held.current = null;
			motion.release();
			motion.pull(0);
		};
		const pull = (hold: Hold, event: PointerEvent) => {
			const across = event.clientX - hold.x;
			const down = Math.abs(event.clientY - hold.y);
			hold.hasMoved ||= Math.hypot(across, down) > TAP;
			hold.isPulling ||= Math.abs(across) > SIDEWAYS && Math.abs(across) > 1.5 * down;
			if (hold.isPulling) motion.pull(across / (sheet.current?.getBoundingClientRect().width || 1));
		};
		const onMove = (event: PointerEvent) => {
			const hold = held.current?.id === event.pointerId ? held.current : null;
			const spot = spotOf(event);
			const isOver = event.pointerType === "mouse" && !!spot?.isInside;
			if (hold && !(event.buttons & 1)) letGo();
			else if (hold && !hold.isMouse) pull(hold, event);
			if (isOver) motion.point(spot.x, spot.y);
			const hasLeft = event.pointerType === "mouse" && !isOver && motion.leave();
			if (hold || isOver || hasLeft) loop.start();
			wake();
		};
		const onUp = (event: PointerEvent) => {
			const hold = held.current;
			if (hold?.id !== event.pointerId) return;
			const spot = spotOf(event);
			letGo();
			if (spot && hold.isOnPrint && (hold.isMouse || !hold.hasMoved)) {
				motion.ripple(spot.x, spot.y);
				motion.close();
				if (!hold.isMouse) motion.show(1);
			}
			motion.stir();
			loop.start();
		};
		const onCancel = (event: PointerEvent) => {
			if (held.current?.id !== event.pointerId) return;
			letGo();
			loop.start();
		};
		const onOut = (event: PointerEvent) => {
			if (event.pointerType !== "mouse" || event.relatedTarget) return;
			motion.leave();
			loop.start();
		};
		window.addEventListener("pointermove", onMove, { passive: true });
		window.addEventListener("pointerup", onUp);
		window.addEventListener("pointercancel", onCancel);
		window.addEventListener("pointerout", onOut);
		window.addEventListener("scroll", wake, { passive: true, capture: true });
		window.addEventListener("keydown", wake);
		return () => {
			letGo();
			motion.leave();
			window.removeEventListener("pointermove", onMove);
			window.removeEventListener("pointerup", onUp);
			window.removeEventListener("pointercancel", onCancel);
			window.removeEventListener("pointerout", onOut);
			window.removeEventListener("scroll", wake, { capture: true });
			window.removeEventListener("keydown", wake);
		};
	}, [isAwake, isDrifting, motion, loop, spotOf]);

	const onPress = (event: PressEvent) => {
		const spot = spotOf(event);
		if (!isAwake || !event.isPrimary || event.button !== 0 || event.ctrlKey || !spot) return;
		const isMouse = event.pointerType === "mouse";
		const isOnPrint = isPressable && !!seat.current?.contains(event.target as Node);
		held.current = { id: event.pointerId, x: event.clientX, y: event.clientY, isMouse, isOnPrint, isPulling: false, hasMoved: false };
		if (isMouse && isOnPrint) {
			motion.point(spot.x, spot.y);
			motion.press();
		}
		motion.stir();
		loop.start();
	};

	const foldOver = () => {
		if (isPressable) {
			motion.ripple(place.current.x, place.current.y);
			motion.close();
			motion.show(1);
			motion.stir();
			loop.start();
		}
		onCtaClick?.();
	};

	const { flow, words, room, column } = LAYOUTS[side] ?? LAYOUTS.end;
	const Action = ctaHref ? "a" : "button";

	return (
		<div onPointerDown={onPress} className={className ? `${ROOT} ${className}` : ROOT} style={{ backgroundColor: paper, "--on-paper": readableOn(toLight(paper)) } as CSSProperties}>
			<div ref={gauge} aria-hidden className={GAUGE} />
			<div ref={sheet} aria-hidden className="absolute inset-0">
				{phase === "failed" && <canvas ref={waves} className="absolute inset-0 size-full print:hidden" />}
			</div>
			<div className={HALL}>
				<div className={flow}>
					<div ref={slot} className={`relative transition-none ${words}`}>
						{heading || line || label || children ? (
							<div className="h-full [container-type:inline-size]">
								<div className={`flex h-full flex-col justify-center py-[clamp(1rem,4cqh,3rem)] ${column}`}>
									{heading ? (
										<h1
											className={`text-[min(165cqi/var(--word),var(--fit)*clamp(1.75rem,min(12.5cqi,var(--tall,13cqh)),7rem))] font-normal text-balance ${setLines(heading)} ${wordBreaks(heading)}`}
											style={{ ...fitTitle(heading), fontFamily: markFont }}
										>
											{heading.split("\n").map((row, i) => (
												<span key={i} className="block">
													{`${row} `}
												</span>
											))}
										</h1>
									) : null}
									{line ? <p className={`mt-[1em] max-w-[34ch] text-[clamp(0.9375rem,min(3.4cqi,2.6cqh),1.625rem)] leading-normal text-pretty first:mt-0 ${wordBreaks(line)}`}>{line}</p> : null}
									{children}
									{label ? (
										<Action
											{...(ctaHref ? { href: ctaHref } : { type: "button" as const })}
											onKeyDown={refuseRepeats}
											onClick={foldOver}
											className={`mt-[clamp(1.25rem,4.5cqh,2.75rem)] flex min-h-12 w-fit max-w-full cursor-pointer items-center rounded-[2px] border-4 border-double bg-clip-padding px-[1.5em] py-[0.5em] text-center text-[clamp(1rem,min(3.2cqi,2.4cqh),1.5rem)] leading-tight first:mt-0 hover:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-4 active:translate-y-px forced-colors:focus-visible:-outline-offset-8 print:bg-transparent! print:text-black! ${wordBreaks(label)}`}
											style={{ backgroundColor: first, borderColor: first, color: readableOn(toLight(first)), outlineColor: "var(--on-paper)", fontFamily: markFont }}
										>
											{label}
										</Action>
									) : null}
								</div>
							</div>
						) : null}
					</div>
					<div className={`relative flex items-center justify-center transition-none [container-type:size] ${room}`} style={{ "--size": within(size, 0.3, 3, 1) } as CSSProperties}>
						<div
							ref={seat}
							aria-hidden
							className={`aspect-square w-[100cqmin] shrink-0 rounded-full transition-none select-none [-webkit-tap-highlight-color:transparent] ${isPressable ? "cursor-pointer" : ""}`}
							style={{ fontFamily: markFont }}
						>
							<canvas ref={copy} width={0} className={`size-full ${phase === "failed" ? "block" : "hidden print:block"}`} />
						</div>
					</div>
				</div>
			</div>
		</div>
	);
}
