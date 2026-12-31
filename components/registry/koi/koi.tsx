"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type FocusEvent, type KeyboardEvent, type MouseEvent, type PointerEvent as PressEvent } from "react";
import { useAnimationLoop, type Metrics } from "@/hooks/use-animation-loop";
import { COLORS, clamp, inkOn, paintWater, readColor, relativeToFloor, type Look } from "./koi-colors";
import { createLife, layPond, type Spot, type Words } from "./koi-life";
import { KoiStill } from "./koi-still";
import { createTempo, createWater, type Coat, type Water } from "./koi-water";

export interface KoiProps {
	title?: string;
	subtitle?: string;
	ctaLabel?: string;
	ctaHref?: string;
	onCtaClick?: () => void;
	pondLabel?: string;
	count?: number;
	fishSize?: number;
	pace?: number;
	trust?: number;
	waterColor?: string;
	floorColor?: string;
	patchColor?: string;
	caustics?: number;
	ripple?: number;
	clarity?: number;
	seed?: number;
	paused?: boolean;
	reducedMotion?: boolean;
	className?: string;
}

const USUAL = { count: 7, fishSize: 1, pace: 1, trust: 1, caustics: 0.6, ripple: 1, clarity: 1, seed: 1 };
const FIRST_BROOD = 18;
const HOLD_TIME = 220;
const FINGER_SLOP = 10;
const KEY_STEP = 0.16;
const FADE = { out: 160, in: 320 };
const ROOF_BEYOND_WORDS = 28;
const NO_PRESS = { id: -1, x: 0, y: 0, leads: false, scrolls: false };
const ARROWS: Record<string, [x: number, y: number]> = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] };

const NO_SPACES = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/u;
const CAPITALS = /\p{Lu}/gu;
const WIDE_LETTERS = /[\u0b80-\u0bff\u0d00-\u0d7f\u1100-\u11ff\u2e80-\u9fff\uac00-\ud7af\uf900-\ufaff\uff00-\uff60]/g;
const TALL_SCRIPT = /[\u0590-\u1dff\u1ea0-\u1eff\u2e80-\uffff]/;
const MARKED_CAPITAL = /\p{Lu}\p{M}/u;

const within = (value: number, low: number, high: number, usual: number) => {
	const given = Number(value ?? NaN);
	return clamp(Number.isFinite(given) ? given : usual, low, high);
};
const isControl = (target: EventTarget | null) => target instanceof Element && target.closest("a, button") !== null;
const refuseFocus = (event: MouseEvent) => event.preventDefault();
const zoomOf = (element: HTMLElement & { currentCSSZoom?: number }) => element.currentCSSZoom ?? 1;
const wordBreaks = (text: string) => `[overflow-wrap:anywhere] ${/\S{14}/.test(text) ? "hyphens-auto [hyphenate-limit-chars:14_5_4]" : ""}`;

const lineHeight = (text: string) => (TALL_SCRIPT.test(text) ? "leading-[1.28]" : MARKED_CAPITAL.test(text.normalize("NFD")) ? "leading-[1.2]" : "leading-[1.1]");
const lettersIn = (text: string) => text.length + 0.8 * (text.match(WIDE_LETTERS)?.length ?? 0) + 0.4 * (text.match(CAPITALS)?.length ?? 0);

function fitTitle(title: string) {
	const longest = NO_SPACES.test(title) ? 4 : Math.max(1, ...title.split(/\s+/).map(lettersIn));
	return { "--share": Math.min(1, Math.sqrt(36 / lettersIn(title))).toFixed(3), "--word": Math.min(21, longest).toFixed(1) } as CSSProperties;
}

export default function Koi({
	title = "Hold still.\nThey come to you.",
	subtitle = "The oldest koi in the Garden has seen seven masters.",
	ctaLabel = "Feed the koi",
	ctaHref,
	onCtaClick,
	pondLabel = "Koi pond. Move your hand over the water with the arrow keys, drop food with Enter.",
	count = USUAL.count,
	fishSize = USUAL.fishSize,
	pace = USUAL.pace,
	trust = USUAL.trust,
	waterColor = COLORS.water,
	floorColor = COLORS.floor,
	patchColor = COLORS.patches,
	caustics = USUAL.caustics,
	ripple = USUAL.ripple,
	clarity = USUAL.clarity,
	seed = USUAL.seed,
	paused = false,
	reducedMotion = false,
	className,
}: KoiProps) {
	const root = useRef<HTMLDivElement>(null);
	const mirror = useRef<HTMLDivElement>(null);
	const film = useRef<HTMLDivElement>(null);
	const copy = useRef<HTMLDivElement>(null);
	const canvasRef = useRef<HTMLCanvasElement | null>(null);
	const waterRef = useRef<Water | null>(null);
	const box = useRef<Metrics | null>(null);
	const side = useRef(1);
	const press = useRef(NO_PRESS);
	const holding = useRef<ReturnType<typeof setTimeout> | null>(null);
	const keyHand = useRef<Spot | null>(null);
	const fedByMouse = useRef(false);
	const isAsleep = useRef(false);
	const fade = useRef<Animation | null>(null);
	const isPosing = useRef(false);
	const followRef = useRef<((event: PointerEvent) => void) | null>(null);
	const [life] = useState(createLife);
	const [tempo] = useState(createTempo);
	const [phase, setPhase] = useState<"compiling" | "running" | "failed">("compiling");
	const [epoch, setEpoch] = useState(0);
	const isStill = paused || reducedMotion;
	const awake = phase === "running" && !paused;

	const look = useMemo<Look>(
		() => ({
			water: readColor(waterColor, COLORS.water),
			bed: relativeToFloor(readColor(floorColor, COLORS.floor)),
			caustics: within(caustics, 0, 1.6, USUAL.caustics),
			ripple: within(ripple, 0, 1.6, USUAL.ripple),
			clarity: within(clarity, 0.3, 2, USUAL.clarity),
		}),
		[waterColor, floorColor, caustics, ripple, clarity],
	);
	const brood = FIRST_BROOD + Math.round(within(seed, 0, 9999, USUAL.seed));
	const coat = useMemo<Coat>(() => ({ patches: readColor(patchColor, COLORS.patches), seed: brood }), [patchColor, brood]);
	const heading = String(title ?? "");
	const story = String(subtitle ?? "");
	const action = String(ctaLabel ?? "");

	const measureWords = (): Words | null => {
		const page = copy.current?.offsetParent;
		if (!copy.current?.offsetHeight || !(page instanceof HTMLElement)) return null;
		const { offsetLeft, offsetTop, offsetWidth, offsetHeight } = copy.current;
		const end = side.current > 0 ? offsetLeft + offsetWidth : page.clientWidth - offsetLeft;
		return {
			right: (end + ROOF_BEYOND_WORDS) / page.clientWidth,
			top: (offsetTop - ROOF_BEYOND_WORDS) / page.clientHeight,
			bottom: (offsetTop + offsetHeight) / page.clientHeight,
		};
	};

	const loop = useAnimationLoop({
		target: root,
		resizesWith: copy,
		halted: phase === "running" && paused,
		haltOffscreen: true,
		dpr: 2,
		onResize: (metrics) => {
			const host = root.current;
			box.current = null;
			if (!host || host.clientWidth < 2 || host.clientHeight < 2) return;
			const { clientWidth: width, clientHeight: height } = host;
			const full = metrics.dpr * zoomOf(host);
			const dpr = full * tempo.fit(width * height, full);
			box.current = { width, height, dpr, bufferWidth: Math.max(1, Math.round(width * dpr)), bufferHeight: Math.max(1, Math.round(height * dpr)) };
			side.current = getComputedStyle(host).direction === "rtl" ? -1 : 1;
			if (mirror.current) mirror.current.style.scale = side.current < 0 ? "-1 1" : "none";
			life.lay(layPond(width, height, measureWords()), isStill);
		},
		onFrame: ({ now, dt }) => {
			const size = box.current;
			const canvas = canvasRef.current;
			if (!size || !canvas) return false;
			const state = waterRef.current ? waterRef.current.prepare(life.sheet, life.count, coat, size) : "failed";
			if (state === "failed") {
				giveUp();
				return false;
			}
			const isWarm = life.warmUp(isStill, isStill && phase === "running");
			life.describe();
			if (state === "compiling" || !isWarm) return;
			const isFirst = canvas.style.opacity !== "1";
			const passed = isStill || isFirst ? 0 : dt;
			if (press.current.leads) life.wake();
			const isMoving = life.step(passed);
			life.describe();
			waterRef.current?.draw(life.sheet, life.count, coat, size);
			if (isFirst) {
				canvas.style.opacity = "1";
				setPhase("running");
			}
			if (isPosing.current) {
				isPosing.current = false;
				if (paused) fade.current?.cancel();
				else fadeTo(canvas, 1, FADE.in);
			}
			if (tempo.wantsNewSize(now, passed > 0)) loop.resize();
			isAsleep.current = !isMoving;
			return isMoving && !reducedMotion ? undefined : false;
		},
		gl: () => waterRef.current?.gl,
	});

	const fadeTo = (canvas: HTMLCanvasElement, opacity: number, duration: number) => {
		const next = canvas.animate([{ opacity: getComputedStyle(canvas).opacity }, { opacity }], { duration, fill: "forwards" });
		fade.current?.cancel();
		fade.current = next;
		if (opacity) next.onfinish = () => next.cancel();
		return next;
	};
	const giveUp = () => {
		canvasRef.current?.remove();
		canvasRef.current = waterRef.current = null;
		setPhase("failed");
	};

	useEffect(() => {
		const host = film.current;
		if (!host) return;
		const canvas = document.createElement("canvas");
		canvas.className = "absolute inset-0 size-full opacity-0 transition-opacity duration-700 motion-reduce:transition-none print:hidden";
		const made = createWater(canvas);
		host.append(canvas);
		canvasRef.current = canvas;
		waterRef.current = made;
		loop.start();
		const onLost = (event: Event) => {
			event.preventDefault();
			fade.current?.cancel();
			canvas.style.transition = "none";
			canvas.style.opacity = "0";
			waterRef.current = canvasRef.current = null;
			setPhase("failed");
		};
		const onRestored = () => setEpoch((times) => times + 1);
		canvas.addEventListener("webglcontextlost", onLost);
		canvas.addEventListener("webglcontextrestored", onRestored);
		return () => {
			canvas.removeEventListener("webglcontextlost", onLost);
			canvas.removeEventListener("webglcontextrestored", onRestored);
			if (holding.current) clearTimeout(holding.current);
			press.current = NO_PRESS;
			waterRef.current = canvasRef.current = null;
			made?.dispose();
			canvas.remove();
			setPhase("compiling");
		};
	}, [epoch, loop]);

	useLayoutEffect(() => {
		life.dress(look);
		loop.paint();
	}, [look, coat, life, loop]);

	useLayoutEffect(() => {
		const habits = {
			count: Math.round(within(count, 1, 14, USUAL.count)),
			size: within(fishSize, 0.5, 1.8, USUAL.fishSize),
			pace: within(pace, 0, 3, USUAL.pace),
			trust: within(trust, 0.2, 4, USUAL.trust),
			seed: brood,
		};
		life.keep(habits, !isStill && phase === "running");
		loop.paint();
	}, [count, fishSize, pace, trust, brood, isStill, phase, life, loop]);

	useLayoutEffect(() => {
		fade.current?.cancel();
		if (paused) life.freeze();
		loop.paint();
	}, [paused, life, loop]);

	useLayoutEffect(() => {
		fade.current?.cancel();
		if (reducedMotion) life.pose(null);
		loop.paint();
	}, [reducedMotion, life, loop]);

	const ctaKind = action ? (ctaHref ? "link" : "button") : "none";
	useLayoutEffect(() => {
		life.leave();
	}, [ctaKind, life]);

	useEffect(() => {
		const rouse = () => {
			life.wake();
			if (!isAsleep.current) return;
			isAsleep.current = false;
			loop.start();
		};
		const signs = ["pointermove", "pointerdown", "pointerup", "keydown", "scroll"] as const;
		for (const sign of signs) window.addEventListener(sign, rouse, { passive: true, capture: true });
		return () => {
			for (const sign of signs) window.removeEventListener(sign, rouse, { capture: true });
		};
	}, [life, loop]);

	const spotOf = (event: PressEvent | PointerEvent): Spot | null => {
		const pond = life.pond;
		const area = event.target as HTMLElement;
		const { offsetX, offsetY } = "nativeEvent" in event ? event.nativeEvent : event;
		const zoom = zoomOf(area);
		if (!pond || !area.clientWidth) return null;
		const x = offsetX / zoom / area.clientWidth;
		return { x: (side.current > 0 ? x : 1 - x) * pond.width, y: (1 - offsetY / zoom / area.clientHeight) * pond.height };
	};
	const callTo = (spot: Spot) => {
		const canvas = canvasRef.current;
		if (!canvas) return;
		const pose = () => {
			life.pose(spot);
			isPosing.current = true;
			loop.start();
		};
		if (isPosing.current) return pose();
		fadeTo(canvas, 0, FADE.out).onfinish = pose;
	};
	const holdOver = (spot: Spot | null | undefined, isCall = false) => {
		if (reducedMotion || !spot) return;
		life.point(spot, isCall);
		if (awake) loop.start();
	};
	const letGo = () => {
		life.leave();
		if (awake) loop.start();
	};
	const feed = (spot: Spot | null) => {
		if (!awake || !spot) return;
		if (reducedMotion) return callTo(spot);
		life.drop(spot.x, spot.y);
		loop.start();
	};
	const feedAll = () => {
		const spot = life.pond?.call;
		if (!spot || paused || phase === "failed") return;
		if (reducedMotion) return awake ? callTo(spot) : undefined;
		life.throwHandful(spot);
		loop.start();
	};

	const forgetFinger = () => {
		const { leads } = press.current;
		if (holding.current) clearTimeout(holding.current);
		press.current = NO_PRESS;
		if (leads) letGo();
	};
	const onPointerDown = (event: PressEvent) => {
		if (!awake || !event.isPrimary || event.button !== 0 || event.ctrlKey || isControl(event.target)) return;
		const spot = spotOf(event);
		if (event.pointerType === "mouse") return feed(spot);
		forgetFinger();
		press.current = { id: event.pointerId, x: event.clientX, y: event.clientY, leads: false, scrolls: false };
		holding.current = setTimeout(() => {
			press.current.leads = true;
			holdOver(spot);
		}, HOLD_TIME);
	};
	const follow = (event: PointerEvent) => {
		if (event.pointerType === "mouse") return isControl(event.target) ? undefined : holdOver(spotOf(event));
		const finger = press.current;
		if (finger.id !== event.pointerId || finger.scrolls) return;
		if (!(event.buttons & 1)) return onPointerEnd(event);
		const x = Math.abs(event.clientX - finger.x);
		const y = Math.abs(event.clientY - finger.y);
		if (!finger.leads && Math.max(x, y) >= FINGER_SLOP) {
			if (holding.current) clearTimeout(holding.current);
			finger.leads = x > y;
			finger.scrolls = !finger.leads;
		}
		if (finger.leads) holdOver(spotOf(event));
	};
	const onPointerEnd = (event: PressEvent | PointerEvent) => {
		const { id, leads, scrolls } = press.current;
		if (id !== event.pointerId) return;
		forgetFinger();
		if (event.type === "pointerup" && !scrolls && (!leads || reducedMotion)) feed(spotOf(event));
	};
	const onPointerLeave = (event: PressEvent) => {
		if (event.pointerType === "mouse") letGo();
	};
	const onContextMenu = (event: MouseEvent) => {
		const { pointerType } = event.nativeEvent as PointerEvent;
		if (awake && pointerType === "touch" && !isControl(event.target)) event.preventDefault();
	};

	useLayoutEffect(() => {
		followRef.current = follow;
	});
	useEffect(() => {
		const host = root.current;
		const onPointerMove = (event: PointerEvent) => followRef.current?.(event);
		host?.addEventListener("pointermove", onPointerMove);
		return () => host?.removeEventListener("pointermove", onPointerMove);
	}, []);

	const reachIn = (event: FocusEvent) => {
		if (!event.currentTarget.matches(":focus-visible") || !life.pond) return;
		keyHand.current = { ...life.pond.heart };
		holdOver(keyHand.current, true);
	};
	const onKeyDown = (event: KeyboardEvent) => {
		const pond = life.pond;
		const arrow = ARROWS[event.key];
		const drops = event.key === "Enter" || event.key === " ";
		if (!awake || !pond || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
		if (!arrow && !drops) return;
		event.preventDefault();
		if (event.repeat && (drops || reducedMotion)) return;
		const hand = keyHand.current ?? { ...pond.heart };
		keyHand.current = hand;
		if (drops) return feed({ ...hand });
		const { x, y } = event.repeat ? life.hand : hand;
		hand.x = clamp(x + arrow[0] * side.current * KEY_STEP, pond.box.left + 0.2, pond.box.right - 0.2);
		hand.y = clamp(y + arrow[1] * KEY_STEP, pond.box.bottom + 0.2, pond.box.top - 0.2);
		if (reducedMotion) callTo({ ...hand });
		else holdOver(hand, true);
	};

	const ink = inkOn(look);
	const Action = ctaHref ? "a" : "button";
	const call = {
		onKeyDown: (event: KeyboardEvent) => {
			if (event.repeat && event.key === "Enter") event.preventDefault();
		},
		onPointerDown: (event: PressEvent) => {
			fedByMouse.current = event.pointerType === "mouse" && event.button === 0 && !event.ctrlKey;
			if (fedByMouse.current) feedAll();
		},
		onClick: (event: MouseEvent) => {
			const isFromKeyboard = event.detail === 0;
			if (isFromKeyboard || !fedByMouse.current) feedAll();
			onCtaClick?.();
		},
		onPointerEnter: (event: PressEvent) => event.pointerType === "mouse" && holdOver(life.pond?.call, true),
		onFocus: (event: FocusEvent) => event.currentTarget.matches(":focus-visible") && holdOver(life.pond?.call, true),
		onBlur: letGo,
	};

	return (
		<div
			ref={root}
			onPointerDown={onPointerDown}
			onPointerUp={onPointerEnd}
			onPointerCancel={onPointerEnd}
			onLostPointerCapture={onPointerEnd}
			onPointerLeave={onPointerLeave}
			onContextMenu={onContextMenu}
			className={`touch-pan-y overflow-hidden select-none [contain:size] [contain-intrinsic-height:32rem] [:where(&)]:relative [:where(&)]:h-full [:where(&)]:w-full [&:dir(rtl)]:p-px print:bg-white! print:text-black! ${className ?? ""}`}
			style={{ backgroundColor: paintWater(look, 0), color: ink }}
		>
			<div className="absolute inset-0 isolate [container-type:size]">
				<div ref={mirror} aria-hidden className="absolute inset-0 [&:dir(rtl)]:-scale-x-100 print:hidden">
					{phase === "failed" ? <KoiStill look={look} patches={coat.patches} /> : null}
					<div ref={film} className="absolute inset-0" />
				</div>
				<div
					ref={copy}
					className="pointer-events-none absolute z-10 transition-none [&_*]:transition-none start-[max(20px,5cqi)] bottom-[max(24px,min(5cqi,9cqh))] flex max-w-(--column) flex-col items-start text-start font-serif [--column:min(36rem,100cqi-40px)] [@container(min-aspect-ratio:1/1)]:[--column:max(15rem,29cqi)]"
				>
					{heading ? (
						<h1
							className={`text-[min(var(--column)*1.95/var(--word),var(--share)*clamp(min(2.25rem,11cqi,12cqh),min(5.3cqi,9.4cqh),5.5rem))] font-normal tracking-[-0.03em] [@container(max-aspect-ratio:1/1)]:text-[min(var(--column)*1.95/var(--word),var(--share)*clamp(min(2.25rem,11cqi),min(11cqi,8cqh),5.5rem))] ${lineHeight(heading)} ${wordBreaks(heading)}`}
							style={fitTitle(heading)}
						>
							{heading.split("\n").map((line, i) => (
								<span key={i} className="block text-balance">
									{`${line} `}
								</span>
							))}
						</h1>
					) : null}
					{story ? <p className={`mt-[1em] max-w-[26em] [@container(min-aspect-ratio:1/1)]:max-w-[max(min(14rem,50cqi),21cqi)] font-sans text-[clamp(min(0.875rem,5cqh),min(1.25cqi,2.3cqh),1.375rem)] leading-[1.5] text-pretty first:mt-0 ${wordBreaks(story)}`}>{story}</p> : null}
					{action ? (
						<Action
							{...(ctaHref ? { href: ctaHref } : { type: "button" as const })}
							{...call}
							className={`pointer-events-auto mt-[clamp(min(1rem,4cqh),3.4cqh,2.25rem)] flex min-h-[44px] max-w-full cursor-pointer items-center rounded-[3px] bg-[#eef4f1] px-[1.35em] py-[0.6em] text-center text-[clamp(min(0.9375rem,5.4cqh),min(1.3cqi,2.4cqh),1.5rem)] leading-tight text-[#0c2523] outline-offset-4 outline-current first:mt-0 hover:bg-white focus-visible:outline-2 active:translate-y-px forced-colors:-outline-offset-4 print:bg-transparent! print:text-black! ${wordBreaks(action)}`}
							style={{ outlineColor: ink }}
						>
							{action}
						</Action>
					) : null}
				</div>
				{phase === "failed" ? null : (
					<div
						role="application"
						aria-label={pondLabel}
						aria-disabled={!awake}
						tabIndex={awake ? 0 : -1}
						onKeyDown={onKeyDown}
						onFocus={reachIn}
						onBlur={letGo}
						onMouseDown={refuseFocus}
						className="absolute inset-0 forced-color-adjust-none -outline-offset-8 outline-current/70 focus-visible:outline-2"
						style={{ color: ink }}
					/>
				)}
			</div>
		</div>
	);
}
