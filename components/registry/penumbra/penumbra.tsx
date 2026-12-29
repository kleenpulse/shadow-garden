"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent as ClickEvent, type PointerEvent as PressEvent, type RefObject } from "react";
import { useAnimationLoop, type AnimationLoopHandle, type Metrics } from "@/hooks/use-animation-loop";
import { clamp, createMotion, type Feel, type Motion } from "./penumbra-motion";
import { createWorkshop, lampOnScreen, layOut, type Area, type Box, type Light, type Look, type Paint } from "./penumbra-cloud";
import { FAINT, GLANCE_REACH, createPrint, firstGlance, inkFor, plateFor } from "./penumbra-print";
import { createScene, type Scene } from "./penumbra-scene";

export interface PenumbraProps {
	title?: string;
	subtitle?: string;
	ctaLabel?: string;
	ctaHref?: string;
	onCtaClick?: () => void;
	word?: string;
	sceneLabel?: string;
	shardCount?: "400" | "800" | "1600";
	lightColor?: string;
	rimColor?: string;
	shardColor?: string;
	wallColor?: string;
	shardSize?: number;
	scatter?: number;
	softness?: number;
	lightIntensity?: number;
	haze?: number;
	drift?: number;
	snapBack?: boolean;
	parallax?: boolean;
	paused?: boolean;
	reducedMotion?: boolean;
	className?: string;
}

const HEX = /^#?([\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/i;
const toHex = (color: string, instead: string) => {
	const digits = HEX.exec(String(color).trim())?.[1];
	if (!digits && process.env.NODE_ENV !== "production") console.warn(`Penumbra needs a hex color, not "${color}". It uses ${instead}.`);
	const given = digits ?? instead.slice(1);
	return `#${(given.length < 5 ? given.replace(/./g, "$&$&") : given).slice(0, 6)}`;
};
const toLight = (hex: string) => [1, 3, 5].map((at) => (Number.parseInt(hex.slice(at, at + 2), 16) / 255) ** 2.2) as Light;
const useLight = (color: string, instead: string) => useMemo(() => toLight(toHex(color, instead)), [color, instead]);
const sane = (value: number, instead: number, low: number, high: number) => (Number.isFinite(value) ? clamp(value, low, high) : instead);
const COUNTS = { "400": 400, "800": 800, "1600": 1600 };
const DARKEST_WALL = 0.035;

const ON_TIME = 0.04;
const CALM_FRAMES = 4;
const LONGEST_WAIT = 12;

const NOWHERE: Area = [0, 0, -1e5, -1e5];

function areaOf(words: HTMLElement, zoom: number): Area {
	const parts = (Array.from(words.children) as HTMLElement[]).filter((part) => part.offsetHeight);
	if (!parts.length) return NOWHERE;
	const left = Math.min(...parts.map((part) => part.offsetLeft));
	const top = Math.min(...parts.map((part) => part.offsetTop));
	const right = Math.max(...parts.map((part) => part.offsetLeft + part.offsetWidth));
	const bottom = Math.max(...parts.map((part) => part.offsetTop + part.offsetHeight));
	return [((left + right) / 2) * zoom, ((top + bottom) / 2) * zoom, ((right - left) / 2) * zoom, ((bottom - top) / 2) * zoom];
}

function measureRoom(host: HTMLElement, words: HTMLElement, metrics: Metrics): Box {
	const side = getComputedStyle(host).direction === "rtl" ? -1 : 1;
	const zoom = metrics.width / host.offsetWidth;
	const { offsetLeft, offsetTop, offsetWidth, offsetHeight } = words;
	const room = { ...metrics, side, zoom, copy: areaOf(words, zoom), beside: 0, above: 0 };
	const isFull = offsetTop < 0.2 * host.offsetHeight;
	if (!offsetHeight) return room;
	if (offsetWidth > 0.7 * host.offsetWidth) return isFull ? room : { ...room, above: offsetTop * zoom };
	return { ...room, beside: (side > 0 ? offsetLeft + offsetWidth : host.offsetWidth - offsetLeft) * zoom, above: metrics.height };
}

function useScene(stage: RefObject<HTMLDivElement | null>, words: RefObject<HTMLDivElement | null>, look: Look, feel: Feel, paused: boolean) {
	const canvasRef = useRef<HTMLCanvasElement | null>(null);
	const scene = useRef<Scene | null>(null);
	const box = useRef<Box | null>(null);
	const calmFrames = useRef(0);
	const latest = useRef(look);
	const [motion] = useState(createMotion);
	const [workshop] = useState(createWorkshop);
	const [isUp, setUp] = useState(false);
	const [isPrinted, setPrinted] = useState(false);
	const [isFlat, setFlat] = useState(false);
	const [epoch, setEpoch] = useState(0);

	const hasPageSettled = (dt: number, frame: number) => {
		calmFrames.current = dt > 0 && dt < ON_TIME ? calmFrames.current + 1 : 0;
		return calmFrames.current >= CALM_FRAMES || frame >= LONGEST_WAIT;
	};
	const openScene = (canvas: HTMLCanvasElement, box: Box) => {
		const opened = (isPrinted ? null : createScene(canvas, box, workshop)) ?? createPrint(canvas, box, workshop);
		opened.show(latest.current);
		return opened;
	};
	const loop = useAnimationLoop({
		target: stage,
		halted: paused && isUp,
		haltOffscreen: true,
		dpr: 2,
		onResize: (metrics) => {
			const hasSize = metrics.width >= 2 && metrics.height >= 2;
			box.current = hasSize && stage.current && words.current ? measureRoom(stage.current, words.current, metrics) : null;
			if (!box.current) return;
			const lamp = lampOnScreen(box.current);
			for (const [name, length] of [["--lamp-x", lamp.x], ["--lamp-y", lamp.y], ["--unit", lamp.unit]] as const) {
				stage.current?.style.setProperty(name, `${length / box.current.zoom}px`);
			}
			scene.current?.resize(box.current);
		},
		onFrame: ({ dt, frame }) => {
			const canvas = canvasRef.current;
			if (!canvas || !box.current) return false;
			const current = scene.current;
			if (!current) {
				if (hasPageSettled(dt, frame)) scene.current = openScene(canvas, box.current);
				else workshop.work(latest.current, box.current.side);
				return;
			}
			const state = current.state();
			if (state === "compiling") return;
			if (state === "failed") {
				setPrinted(true);
				return false;
			}
			if (!isUp) motion.enter(!paused && !!current.gl);
			const isMoving = !paused && motion.advance(dt);
			const isBusy = current.draw(motion.pose, dt, paused);
			if (!isUp && !(isBusy && !current.gl)) {
				canvas.style.opacity = "1";
				setFlat(!current.gl);
				setUp(true);
			}
			return isMoving || isBusy ? undefined : false;
		},
		gl: () => scene.current?.gl,
	});
	useAnimationLoop({ target: words, haltOffscreen: true, onResize: () => loop.resize(), onFrame: () => false });

	useLayoutEffect(() => {
		motion.feel(isFlat ? { ...feel, still: true } : feel);
		latest.current = look;
		scene.current?.show(look);
		loop.paint();
	}, [look, feel, isFlat, motion, loop]);

	useEffect(() => {
		const host = stage.current;
		if (!host) return;
		const canvas = document.createElement("canvas");
		canvas.className = "absolute inset-0 -z-10 size-full opacity-0 transition-opacity duration-500 motion-reduce:transition-none print:hidden";
		host.append(canvas);
		canvasRef.current = canvas;
		loop.start();
		const letGo = () => {
			canvasRef.current = scene.current = null;
			setUp(false);
		};
		const onLost = (event: Event) => {
			event.preventDefault();
			canvas.style.transition = "none";
			canvas.style.opacity = "0";
			letGo();
		};
		const onRestored = () => setEpoch((count) => count + 1);
		canvas.addEventListener("webglcontextlost", onLost);
		canvas.addEventListener("webglcontextrestored", onRestored);
		return () => {
			canvas.removeEventListener("webglcontextlost", onLost);
			canvas.removeEventListener("webglcontextrestored", onRestored);
			scene.current?.gl?.getExtension("WEBGL_lose_context")?.loseContext();
			canvas.remove();
			letGo();
		};
	}, [stage, epoch, isPrinted, loop]);

	return { motion, box, loop, isUp, isFlat };
}

const TAP = 6;
const TURN_PER_WORD = 2.8;

function useHand(stage: RefObject<HTMLDivElement | null>, motion: Motion, box: RefObject<Box | null>, loop: AnimationLoopHandle, isAwake: boolean) {
	useEffect(() => {
		const host = stage.current;
		if (!host || !isAwake) return;
		let holding = -1;
		let lastX = 0;
		let lastY = 0;
		let lastAt = 0;
		let traveled = 0;
		const onDown = (event: PointerEvent) => {
			if (!event.isPrimary || event.button !== 0 || holding !== -1) return;
			host.setPointerCapture(event.pointerId);
			holding = event.pointerId;
			traveled = 0;
			lastX = event.clientX;
			lastY = event.clientY;
			motion.grab();
			loop.start();
		};
		const onMove = (event: PointerEvent) => {
			const isDrag = holding === event.pointerId;
			const isHover = holding === -1 && event.pointerType === "mouse";
			if (!box.current || !(isDrag || isHover)) return;
			if (isDrag && !(event.buttons & 1)) return onUp(event);
			const { unit, x, y } = layOut(box.current);
			const right = (event.clientX - lastX) / unit;
			const down = event.pointerType === "mouse" ? (event.clientY - lastY) / unit : 0;
			const seconds = Math.max((event.timeStamp - lastAt) / 1000, 0.004);
			lastX = event.clientX;
			lastY = event.clientY;
			lastAt = event.timeStamp;
			if (isDrag) {
				traveled += (Math.abs(right) + Math.abs(down)) * unit;
				motion.turn(right * TURN_PER_WORD, down * -1.4);
			} else {
				const { width, height, zoom } = box.current;
				const [atX, atY] = [event.offsetX * zoom, event.offsetY * zoom];
				motion.point((atX - x) / unit, (y - atY) / unit, (atX / width - 0.5) * 0.36, (0.5 - atY / height) * 0.14, (Math.hypot(right, down) / seconds) * 0.4);
			}
			loop.start();
		};
		const onUp = (event: PointerEvent) => {
			if (holding !== event.pointerId) return;
			holding = -1;
			const isTurned = traveled >= TAP;
			if (event.type === "pointercancel") motion.undo();
			else motion.release(isTurned);
			if (event.type === "pointerup" && !isTurned) motion.push(0.35, box.current?.side ?? 1);
			loop.start();
		};
		const ends = ["pointerup", "pointercancel", "lostpointercapture"] as const;
		host.addEventListener("pointerdown", onDown);
		host.addEventListener("pointermove", onMove);
		for (const end of ends) host.addEventListener(end, onUp);
		return () => {
			host.removeEventListener("pointerdown", onDown);
			host.removeEventListener("pointermove", onMove);
			for (const end of ends) host.removeEventListener(end, onUp);
			if (holding !== -1) motion.stop(traveled >= TAP);
		};
	}, [stage, motion, box, loop, isAwake]);
}

const PLATE_SHAPE = "[clip-path:polygon(0_4%,99%_0,100%_95%,1.2%_100%)]";
const PLATE_SHADOW = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100' preserveAspectRatio='none'%3E%3Cpath d='M0 4L99 0L100 95L1.2 100Z' opacity='.5'/%3E%3C/svg%3E")`;
const ARROWS: Record<string, [yaw: number, tilt: number]> = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] };

export default function Penumbra({
	title = "Scrap with a good memory.",
	subtitle = "Beta cut a word out of brass and black steel, then cut the word to pieces. One lamp and one angle put it back.",
	ctaLabel = "Swing the lamp",
	ctaHref,
	onCtaClick,
	word = "SHADE",
	sceneLabel,
	shardCount = "400",
	lightColor = "#ffe0ba",
	rimColor = "#86a6cf",
	shardColor = "#c08f4f",
	wallColor = "#8e8d8e",
	shardSize = 1,
	scatter = 0.6,
	softness = 0.35,
	lightIntensity = 1.2,
	haze = 0.35,
	drift = 0.5,
	snapBack = true,
	parallax = true,
	paused = false,
	reducedMotion = false,
	className,
}: PenumbraProps) {
	const stage = useRef<HTMLDivElement>(null);
	const words = useRef<HTMLDivElement>(null);
	const swungAtPress = useRef(false);
	const lamp = useLight(lightColor, "#ffe0ba");
	const rim = useLight(rimColor, "#86a6cf");
	const metal = useLight(shardColor, "#c08f4f");
	const wall = useLight(wallColor, "#8e8d8e");
	const paint = useMemo<Paint>(
		() => ({ lamp, rim, metal, wall: wall.map((v) => Math.max(v, DARKEST_WALL)) as Light, intensity: sane(lightIntensity, 1.2, 0, 3), haze: sane(haze, 0.35, 0, 1) }),
		[lamp, rim, metal, wall, lightIntensity, haze],
	);
	const { ink, hold } = useMemo(() => inkFor(paint), [paint]);
	const { color, picture } = useMemo(() => firstGlance(paint, hold), [paint, hold]);
	const { plate, tone, engraved } = useMemo(() => plateFor(paint), [paint]);
	const spelled = String(word ?? "");
	const look = useMemo<Look>(
		() => ({
			...paint,
			hold,
			word: spelled,
			shardCount: COUNTS[shardCount] ?? 400,
			shardSize: sane(shardSize, 1, 0.6, 1.6),
			scatter: sane(scatter, 0.6, 0, 1),
			softness: sane(softness, 0.35, 0, 1),
		}),
		[paint, hold, spelled, shardCount, shardSize, scatter, softness],
	);
	const feel = useMemo<Feel>(() => ({ drift: sane(drift, 0.5, 0, 1), snapBack, leans: parallax, still: reducedMotion }), [drift, snapBack, parallax, reducedMotion]);
	const { motion, box, loop, isUp, isFlat } = useScene(stage, words, look, feel, paused);
	const isAwake = isUp && !isFlat && !paused;
	useHand(stage, motion, box, loop, isAwake);
	useLayoutEffect(() => loop.resize(), [title, subtitle, ctaLabel, loop]);
	const seen = `Scrap metal on wires. Its shadow spells ${spelled.trim() || "nothing"}.`;
	const semantics = isFlat
		? { role: "img", "aria-label": sceneLabel ?? seen }
		: { role: "application", "aria-label": sceneLabel ?? `${seen} Use the arrow keys to turn it.`, "aria-disabled": !isAwake, tabIndex: isAwake ? 0 : -1 };
	const Action = ctaHref ? "a" : "button";
	const glide = (duration: string) => (reducedMotion ? "" : `${duration} transition-[background-position] group-active/plate:duration-75 motion-reduce:transition-none`);

	const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
		const arrow = ARROWS[event.key];
		if (!isAwake || !arrow || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
		event.preventDefault();
		motion.steer(...arrow, event.repeat);
		loop.start();
	};
	const letSteer = () => {
		motion.letSteer();
		loop.start();
	};
	const lookStraight = (event: PressEvent) => {
		if (event.pointerType !== "mouse") return;
		motion.leave();
		loop.start();
	};
	const swingLamp = () => {
		const side = box.current?.side ?? 1;
		if (paused || reducedMotion || isFlat) motion.moveLampAside(side);
		else motion.push(1, side);
		loop.start();
	};
	const onPress = (event: PressEvent) => {
		swungAtPress.current = event.pointerType === "mouse" && event.button === 0;
		if (swungAtPress.current) swingLamp();
	};
	const onCta = (event: ClickEvent) => {
		const isFromKeyboard = event.detail === 0;
		if (isFromKeyboard || !swungAtPress.current) swingLamp();
		onCtaClick?.();
	};

	return (
		<div
			className={["[:where(&)]:relative [:where(&)]:h-full [:where(&)]:w-full overflow-hidden select-none [contain:size] [contain-intrinsic-height:36rem] print:text-black!", className].filter(Boolean).join(" ")}
			style={{ color: ink }}
			onPointerLeave={lookStraight}
		>
			<div className="absolute inset-0 [container-type:size]">
				<div
					ref={stage}
					{...semantics}
					style={{ background: `${color} ${picture} calc(var(--lamp-x) - ${GLANCE_REACH} * var(--unit)) calc(var(--lamp-y) - ${GLANCE_REACH} * var(--unit)) / calc(${2 * GLANCE_REACH} * var(--unit)) calc(${2 * GLANCE_REACH} * var(--unit)) no-repeat` }}
					className={`absolute inset-0 isolate touch-pan-y [&:dir(rtl)]:p-px [--lamp-x:70cqw] [--lamp-y:19cqh] [--unit:86cqw] [&:dir(rtl)]:[--lamp-x:30cqw] [@container(min-aspect-ratio:27/20)]:[--lamp-x:84cqw] [@container(min-aspect-ratio:27/20)]:[&:dir(rtl)]:[--lamp-x:16cqw] [@container(min-aspect-ratio:27/20)]:[--lamp-y:17cqh] [@container(min-aspect-ratio:27/20)]:[--unit:51cqw] -outline-offset-8 outline-current/70 focus-visible:outline-2 print:bg-white! print:bg-none! ${isAwake ? "cursor-grab active:cursor-grabbing" : ""}`}
					onKeyDown={onKeyDown}
					onKeyUp={letSteer}
					onBlur={letSteer}
				/>
				<div className="pointer-events-none absolute inset-0 flex flex-col">
					<div
						ref={words}
						className="mt-auto flex min-h-0 w-full flex-col px-[max(22px,6cqi)] pb-[12px] text-[min(clamp(max(17px,1.0625rem),1.85cqi,max(36px,2.25rem)),max(17px,7cqb))] leading-[1.32] empty:hidden [@container(min-aspect-ratio:27/20)]:w-[clamp(33cqi,100cqi-147cqb,48cqi)] [@container(min-aspect-ratio:27/20)]:pe-0 before:shrink-[99999] [@container(min-aspect-ratio:27/20)]:before:basis-[3cqb] after:shrink-[99999999] after:basis-[max(12px,5cqb-12px)] [@container(min-aspect-ratio:27/20)]:after:basis-[calc(15.3cqb-12px)]"
					>
						{title ? <h1 className={`w-fit only:mb-[0.28em] text-[1.5em] leading-[1.16] font-medium tracking-[-0.02em] text-balance [overflow-wrap:anywhere] ${/\S{14}/.test(title) ? "hyphens-auto [hyphenate-limit-chars:14_5_4]" : ""}`}>{title}</h1> : null}
						{subtitle ? <p className="mt-[0.42em] max-w-[34em] columns-1 overflow-hidden text-pretty [overflow-wrap:anywhere] [@container(max-height:max(288px,18rem))]:hidden [@container(min-aspect-ratio:27/20)_and_(max-height:max(336px,21rem))]:hidden" style={{ color: `color-mix(in srgb, currentColor ${100 * FAINT}%, transparent)` }}>{subtitle}</p> : null}
						{ctaLabel ? (
							<div className="mt-[1.6em] w-fit max-w-full">
								<Action
									{...(ctaHref ? { href: ctaHref } : { type: "button" as const })}
									onPointerDown={onPress}
									onClick={onCta}
									className="group/plate pointer-events-auto relative isolate inline-flex min-h-[48px] max-w-full cursor-pointer items-center px-[1.5em] py-[0.6em] text-center text-[max(14px,0.72em)] leading-snug font-medium [overflow-wrap:anywhere] outline-offset-4 focus-visible:outline-2 print:text-black!"
									style={{ color: engraved, outlineColor: ink }}
								>
									<span className="absolute inset-0 -z-10 [&:dir(rtl)]:-scale-x-100 print:hidden">
										<span
											className={`absolute -inset-[12px] bg-[length:calc(100%-24px)_calc(100%-24px)] bg-[position:8px_16px] bg-no-repeat group-hover/plate:bg-[position:3px_19px] group-active/plate:bg-[position:12px_12px] ${glide("duration-300")}`}
											style={{ backgroundImage: PLATE_SHADOW }}
										/>
										<span className={`absolute inset-0 bg-[length:180%_100%] bg-[position:50%_0] group-hover/plate:bg-[position:95%_0] group-active/plate:bg-[position:63.5%_0] ${glide("duration-500")} ${PLATE_SHAPE}`} style={{ backgroundColor: tone, backgroundImage: plate }} />
									</span>
									{ctaLabel}
								</Action>
							</div>
						) : null}
					</div>
				</div>
			</div>
		</div>
	);
}
