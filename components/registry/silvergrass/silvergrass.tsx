"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties, type FocusEvent, type KeyboardEvent, type MouseEvent as ClickEvent, type PointerEvent as PressEvent, type RefObject } from "react";
import { useAnimationLoop, type AnimationLoopHandle, type Metrics } from "@/hooks/use-animation-loop";
import { clamp } from "./silvergrass-field";
import { cssOf, drawStill, duskPicture, inkOf } from "./silvergrass-print";
import { LANE_TIME, createScene, nightOf, type Light, type Look, type Scene } from "./silvergrass-scene";

export type SilvergrassDensity = "16000" | "32000" | "64000";

export interface SilvergrassProps {
	title?: string;
	subtitle?: string;
	ctaLabel?: string;
	ctaHref?: string;
	onCtaClick?: () => void;
	sceneLabel?: string;
	density?: SilvergrassDensity;
	tipColor?: string;
	bladeColor?: string;
	glowColor?: string;
	skyColor?: string;
	windSpeed?: number;
	windStrength?: number;
	bladeHeight?: number;
	partRadius?: number;
	gust?: boolean;
	moon?: boolean;
	motes?: boolean;
	geese?: boolean;
	zoom?: number;
	autoSpin?: boolean;
	paused?: boolean;
	reducedMotion?: boolean;
	className?: string;
}

const PLANTS = {
	"16000": { plumes: 4500, leaves: 2000 },
	"32000": { plumes: 8000, leaves: 3500 },
	"64000": { plumes: 15000, leaves: 6500 },
};

const HEX = /^#?([\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/i;
function toLight(color: string, instead: string) {
	const given = HEX.exec(String(color).trim())?.[1];
	if (!given) console.warn(`Silvergrass needs a hex color, not "${color}". It uses ${instead}.`);
	const digits = given ?? instead.slice(1);
	const pairs = digits.length < 5 ? digits.replace(/./g, "$&$&") : digits;
	return [0, 2, 4].map((at) => (Number.parseInt(pairs.slice(at, at + 2), 16) / 255) ** 2) as Light;
}
const within = (value: number, instead: number, low: number, high: number) => (Number.isFinite(value) ? clamp(value, low, high) : instead);

type Phase = "compiling" | "running" | "drawn";

function useScene(stage: RefObject<HTMLDivElement | null>, copy: RefObject<HTMLDivElement | null>, look: Look) {
	const canvasRef = useRef<HTMLCanvasElement | null>(null);
	const scene = useRef<Scene | null>(null);
	const box = useRef<{ size: Metrics; room: number | null } | null>(null);
	const latest = useRef(look);
	const printed = useRef<unknown[]>([]);
	const [phase, setPhase] = useState<Phase>("compiling");
	const [isFlat, setIsFlat] = useState(false);
	const [epoch, setEpoch] = useState(0);

	const appear = (next: Phase) => {
		if (canvasRef.current) canvasRef.current.style.opacity = "1";
		setPhase(next);
	};

	const loop = useAnimationLoop({
		target: stage,
		resizesWith: copy,
		halted: look.paused && phase !== "compiling",
		haltOffscreen: true,
		dpr: 2,
		onResize: (size) => {
			const hasSize = size.width >= 2 && size.height >= 2;
			const words = copy.current;
			const high = stage.current?.clientHeight;
			const isAbove = words && high && getComputedStyle(words).textAlign === "center";
			box.current = hasSize ? { size, room: isAbove ? (words.offsetTop + words.offsetHeight) / high : null } : null;
			if (stage.current) stage.current.parentElement?.style.setProperty("--side", String(sideOf(stage.current)));
			if (box.current) scene.current?.resize(size, box.current.room);
		},
		onFrame: ({ dt }) => {
			const canvas = canvasRef.current;
			if (!canvas || !box.current) return false;
			if (isFlat) {
				const { size, room } = box.current;
				const wanted = [canvas, latest.current, room, ...Object.values(size)];
				if (wanted.some((part, i) => part !== printed.current[i])) drawStill(canvas, size, latest.current, room);
				printed.current = wanted;
				if (phase === "compiling") appear("drawn");
				return false;
			}
			const state = scene.current?.state();
			if (state === "failed") setIsFlat(true);
			if (!state || state === "failed") return false;
			if (state !== "ready") return;
			const isMoving = scene.current?.draw(dt);
			if (phase === "compiling") appear("running");
			return isMoving ? undefined : false;
		},
		gl: () => scene.current?.gl,
	});

	useLayoutEffect(() => {
		latest.current = look;
		scene.current?.show(look);
		loop.paint();
	}, [look, loop]);

	useEffect(() => {
		const host = stage.current;
		if (!host) return;
		const canvas = document.createElement("canvas");
		canvas.className = "absolute inset-0 -z-10 size-full opacity-0 transition-opacity duration-700 motion-reduce:transition-none print:hidden";
		host.append(canvas);
		canvasRef.current = canvas;
		if (!isFlat) {
			scene.current = createScene(canvas);
			if (!scene.current) setIsFlat(true);
			if (box.current) scene.current?.resize(box.current.size, box.current.room);
			scene.current?.show(latest.current);
		}
		loop.start();

		const onLost = (event: Event) => {
			event.preventDefault();
			scene.current = null;
			canvas.style.transition = "none";
			canvas.style.opacity = "0";
			setPhase("compiling");
		};
		const onRestored = () => setEpoch((count) => count + 1);
		canvas.addEventListener("webglcontextlost", onLost);
		canvas.addEventListener("webglcontextrestored", onRestored);
		canvas.addEventListener("contextrestored", onRestored);
		return () => {
			canvas.removeEventListener("webglcontextlost", onLost);
			canvas.removeEventListener("webglcontextrestored", onRestored);
			canvas.removeEventListener("contextrestored", onRestored);
			scene.current?.dispose();
			canvasRef.current = scene.current = null;
			canvas.remove();
			setPhase("compiling");
		};
	}, [stage, isFlat, epoch, loop]);

	return { scene, loop, phase };
}

const STEADY_HAND = 6;
const sideOf = (element: Element) => (getComputedStyle(element).direction === "rtl" ? -1 : 1);

function useHand(stage: RefObject<HTMLDivElement | null>, scene: RefObject<Scene | null>, loop: AnimationLoopHandle, paused: boolean) {
	useEffect(() => {
		const host = stage.current;
		if (!host || paused) return;
		const press = { id: -1, isMouse: false, isTap: false, hasHold: false, side: 1, fromX: 0, fromY: 0, x: 0, y: 0, time: 0, speed: 0 };
		const right = (event: PointerEvent) => (event.offsetX / host.clientWidth) * 2 - 1;
		const up = (event: PointerEvent) => 1 - (event.offsetY / host.clientHeight) * 2;
		const remember = (event: PointerEvent) => {
			press.x = event.clientX;
			press.y = event.clientY;
			press.time = event.timeStamp;
		};
		const takeHold = () => {
			press.hasHold = true;
			scene.current?.grab();
		};
		const pull = (event: PointerEvent) => {
			const share = 2 / host.clientHeight;
			const across = (event.clientX - press.x) * press.side * share;
			const seconds = Math.max(event.timeStamp - press.time, 1) / 1000;
			press.speed += (across / seconds - press.speed) * Math.min(1, seconds * 25);
			scene.current?.turn(across, press.isMouse ? (press.y - event.clientY) * share : 0);
			scene.current?.point(right(event), up(event));
		};

		const onDown = (event: PointerEvent) => {
			if (!event.isPrimary || event.button !== 0 || press.id !== -1) return;
			host.setPointerCapture(event.pointerId);
			press.id = event.pointerId;
			press.isMouse = event.pointerType === "mouse";
			press.isTap = !press.isMouse;
			press.hasHold = false;
			press.side = sideOf(host);
			press.fromX = event.clientX;
			press.fromY = event.clientY;
			press.speed = 0;
			remember(event);
			if (!press.isMouse) return;
			takeHold();
			scene.current?.ring(right(event), up(event));
			loop.start();
		};
		const onMove = (event: PointerEvent) => {
			const isHovering = press.id === -1 && event.pointerType === "mouse";
			if (press.id === event.pointerId && !event.buttons) return onUp(event);
			if (isHovering) scene.current?.point(right(event), up(event));
			else if (press.id !== event.pointerId) return;
			else if (press.hasHold) pull(event);
			else {
				const sideways = Math.abs(event.clientX - press.fromX);
				const upright = Math.abs(event.clientY - press.fromY);
				if (Math.max(sideways, upright) < STEADY_HAND) return;
				press.isTap = false;
				if (sideways < upright) return;
				takeHold();
			}
			remember(event);
			loop.start();
		};
		const onUp = (event: PointerEvent) => {
			if (press.id !== event.pointerId) return;
			press.id = -1;
			const isCanceled = event.type === "pointercancel";
			const isThrown = event.type === "pointerup" && event.timeStamp - press.time < 90;
			if (press.isTap && event.type === "pointerup") scene.current?.ring(right(event), up(event));
			if (press.hasHold && isCanceled) scene.current?.undo();
			if (press.hasHold && !isCanceled) scene.current?.release(isThrown ? press.speed : 0);
			if (!press.isMouse) scene.current?.leave();
			loop.start();
		};
		const onLeave = () => {
			scene.current?.leave();
			loop.start();
		};
		const letGo = () => {
			scene.current?.leave();
			if (press.id !== -1 && press.hasHold) scene.current?.release(0);
		};
		const listeners = { pointerdown: onDown, pointermove: onMove, pointerup: onUp, pointercancel: onUp, lostpointercapture: onUp, pointerleave: onLeave };
		for (const [name, listener] of Object.entries(listeners)) host.addEventListener(name, listener as EventListener);
		return () => {
			for (const [name, listener] of Object.entries(listeners)) host.removeEventListener(name, listener as EventListener);
			letGo();
		};
	}, [stage, scene, loop, paused]);
}

const ENTRANCE = 2100;

const neverChanges = () => () => {};

function useEntrance() {
	const cameFromServer = useSyncExternalStore(neverChanges, () => false, () => true);
	const [isEntering, setIsEntering] = useState(!cameFromServer);
	useEffect(() => {
		const timer = setTimeout(() => setIsEntering(false), ENTRANCE);
		return () => clearTimeout(timer);
	}, []);
	return isEntering;
}

const BREAKS_ANYWHERE = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/u;
const narrowest = (word: string) => (BREAKS_ANYWHERE.test(word) ? Math.min(word.length, 8) : word.length);
const fitWords = (words: string) => ({ "--crowd": Math.sqrt(words.length).toFixed(2) }) as CSSProperties;

const fitTitle = (title: string) => {
	const longest = Math.max(1, ...title.split(/\s+/).map(narrowest));
	const spacing = title.length > 44 ? 0.04 : title.length > 26 ? 0.1 : 0.2;
	return { ...fitWords(title), "--track": `${spacing}em`, "--word": `calc(var(--column) / ${(longest * (0.58 + spacing)).toFixed(2)})` } as CSSProperties;
};

const CLOTH =
	"absolute inset-y-0 w-[calc(50%+0.5px)] overflow-hidden bg-(--cloth) transition-transform duration-500 ease-[cubic-bezier(.3,1.25,.4,1)] [transform:translateX(calc(var(--open)*var(--side)*88%))_skewX(calc(var(--open)*var(--side)*-6deg))] motion-reduce:transition-none print:hidden";
const PRINTED = "absolute inset-y-0 flex w-[calc(200%-1px)] items-center justify-center px-[27.875px] opacity-[calc(1-var(--open))] transition-opacity duration-150 motion-reduce:transition-none";
const SEAM = "absolute left-1/2 h-[min(22%,10px)] w-px -translate-x-1/2 bg-current opacity-[calc(0.8-var(--open))] transition-opacity duration-150 motion-reduce:transition-none print:hidden";
const UNROLLED = "[clip-path:inset(-9px)] delay-500 duration-900 ease-[cubic-bezier(.2,.8,.2,1)] [transition-property:clip-path] starting:[clip-path:inset(-9px_-9px_100%)] motion-reduce:transition-none print:transition-none print:[clip-path:none]";
const LIT_LATER = "delay-900 [transition-property:visibility] starting:invisible [:is(:hover,:focus-visible,[data-parted])>&]:transition-none motion-reduce:transition-none";

interface CurtainButtonProps {
	label: string;
	href?: string;
	isParted: boolean;
	isEntering: boolean;
	onHover: (isHovered: boolean) => void;
	onPress: (event: PressEvent) => void;
	onClick: (event: ClickEvent) => void;
}

function CurtainButton({ label, href, isParted, isEntering, onHover, onPress, onClick }: CurtainButtonProps) {
	const Action = href ? "a" : "button";
	return (
		<Action
			{...(href ? { href } : { type: "button" as const })}
			data-parted={isParted || undefined}
			onPointerEnter={(event: PressEvent) => onHover(event.pointerType === "mouse")}
			onPointerLeave={() => onHover(false)}
			onFocus={(event: FocusEvent<HTMLElement>) => event.currentTarget.matches(":focus-visible") && onHover(true)}
			onBlur={() => onHover(false)}
			onPointerDown={onPress}
			onClick={onClick}
			style={fitWords(label)}
			className={`${isEntering ? UNROLLED : ""} pointer-events-auto relative inline-flex min-h-[48px] max-w-full cursor-pointer items-center justify-center overflow-hidden bg-(--cloth) px-[28px] py-[8px] text-center text-[length:min(clamp(0.9375rem,1.05cqi,1.1875rem),calc(var(--room)*0.5/var(--crowd)))] leading-snug font-medium text-balance [overflow-wrap:anywhere] outline-(--lamp) outline-offset-4 print:bg-transparent [--open:0] hover:[--open:1] focus-visible:outline-2 focus-visible:[--open:1] active:[--open:1.14] data-parted:[--open:1.14]`}
		>
			<span aria-hidden className={`${isEntering ? LIT_LATER : ""} absolute inset-px bg-(--lamp) print:hidden`} />
			<span className="relative text-(--cloth) print:text-black">{label}</span>
			<span aria-hidden className={`${CLOTH} left-0 origin-top-left [--side:-1]`}>
				<span className={`${PRINTED} left-0`}>{label}</span>
			</span>
			<span aria-hidden className={`${CLOTH} right-0 origin-top-right [--side:1]`}>
				<span className={`${PRINTED} right-0`}>{label}</span>
			</span>
			<span aria-hidden className={`${SEAM} top-0`} />
			<span aria-hidden className={`${SEAM} bottom-0`} />
		</Action>
	);
}

export default function Silvergrass({
	title = "No lamps tonight",
	subtitle = "The Garden waits in the tall grass. When the geese break their line, it begins.",
	ctaLabel = "Part the grass",
	ctaHref,
	onCtaClick,
	sceneLabel = "Field of silver grass under a full moon. Use the arrow keys to walk along it.",
	density = "32000",
	tipColor = "#d3dce8",
	bladeColor = "#1d2a36",
	glowColor = "#fbeecb",
	skyColor = "#0a1320",
	windSpeed = 1,
	windStrength = 1,
	bladeHeight = 1,
	partRadius = 1.2,
	gust = true,
	moon = true,
	motes = true,
	geese = true,
	zoom = 1,
	autoSpin = true,
	paused = false,
	reducedMotion = false,
	className,
}: SilvergrassProps) {
	const stage = useRef<HTMLDivElement>(null);
	const copy = useRef<HTMLDivElement>(null);
	const isAnswered = useRef(false);
	const [parted, setParted] = useState({ for: 0 });
	const silver = useMemo(() => toLight(tipColor, "#d3dce8"), [tipColor]);
	const blade = useMemo(() => toLight(bladeColor, "#1d2a36"), [bladeColor]);
	const glow = useMemo(() => toLight(glowColor, "#fbeecb"), [glowColor]);
	const sky = useMemo(() => nightOf(toLight(skyColor, "#0a1320")), [skyColor]);
	const look = useMemo<Look>(
		() => ({
			silver,
			blade,
			glow,
			sky,
			...(PLANTS[density] ?? PLANTS["32000"]),
			windSpeed: within(windSpeed, 1, 0, 3),
			windStrength: within(windStrength, 1, 0, 2),
			bladeHeight: within(bladeHeight, 1, 0.5, 1.6),
			partRadius: within(partRadius, 1.2, 0, 3),
			zoom: within(zoom, 1, 0.6, 1.8),
			hasGusts: gust,
			hasMoon: moon,
			hasSeeds: motes,
			hasGeese: geese,
			sways: autoSpin,
			still: reducedMotion,
			paused,
		}),
		[silver, blade, glow, sky, density, windSpeed, windStrength, bladeHeight, partRadius, zoom, gust, moon, motes, geese, autoSpin, reducedMotion, paused],
	);
	const paint = useMemo(
		() => ({ dusk: duskPicture(sky, glow, blade), colors: { "--lamp": inkOf(glow, 0.93), "--silk": inkOf(silver, 0.7), "--cloth": cssOf(sky.map((v) => v * 1.5 + 0.0015)) } as CSSProperties }),
		[sky, glow, blade, silver],
	);
	const isEntering = useEntrance();
	const { scene, loop, phase } = useScene(stage, copy, look);
	useHand(stage, scene, loop, paused);
	useEffect(() => {
		if (!parted.for) return;
		const timer = setTimeout(() => setParted({ for: 0 }), parted.for * 1000 + 200);
		return () => clearTimeout(timer);
	}, [parted]);
	const awake = phase === "running" && !paused;
	const role = phase === "drawn" ? { "aria-hidden": true } : { role: "application", "aria-label": sceneLabel, "aria-disabled": !awake, tabIndex: awake ? 0 : -1 };
	const lightUp = (delay: string) => (isEntering && !reducedMotion ? `${delay} transition-colors duration-1400 ease-out starting:text-transparent motion-reduce:transition-none print:transition-none` : "");

	const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
		if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || !event.currentTarget.matches(":focus-visible")) return;
		const right = Number(event.key === "ArrowRight") - Number(event.key === "ArrowLeft");
		const up = Number(event.key === "ArrowUp") - Number(event.key === "ArrowDown");
		if (!awake || (!right && !up)) return;
		event.preventDefault();
		scene.current?.step(right * sideOf(event.currentTarget), up);
		loop.start();
	};
	const partGrass = () => {
		if (paused) return;
		setParted({ for: scene.current?.part() ?? LANE_TIME });
		loop.start();
	};
	const onHover = (isHovered: boolean) => {
		scene.current?.peek(isHovered && !paused);
		loop.start();
	};
	const kindOfButton = ctaLabel ? (ctaHref ? "a" : "button") : null;
	useLayoutEffect(() => {
		scene.current?.peek(false);
		loop.start();
	}, [kindOfButton, scene, loop]);
	const onPress = (event: PressEvent) => {
		isAnswered.current = event.pointerType === "mouse" && event.button === 0;
		if (isAnswered.current) partGrass();
	};
	const onCta = (event: ClickEvent) => {
		const isFromKeyboard = event.detail === 0;
		if (isFromKeyboard || !isAnswered.current) partGrass();
		onCtaClick?.();
	};

	return (
		<div
			className={["[:where(&)]:relative [:where(&)]:h-full [:where(&)]:w-full overflow-hidden text-(--lamp) select-none [container-type:size] [--side:1] [&:dir(rtl)]:[--side:-1] print:bg-white! print:text-black", className].filter(Boolean).join(" ")}
			style={paint.colors}
		>
			<div
				ref={stage}
				{...role}
				style={{ background: paint.dusk }}
				className={`absolute inset-0 isolate touch-pan-y -outline-offset-8 outline-current/70 focus-visible:outline-2 print:invisible scale-x-(--side) [&:dir(rtl)]:p-px ${awake ? "cursor-grab active:cursor-grabbing" : ""}`}
				onKeyDown={onKeyDown}
			/>
			<div className="pointer-events-none absolute inset-0 flex flex-col pt-[max(28px,7.5cqb)] [@container(min-aspect-ratio:5/4)]:pt-0 [@container(min-aspect-ratio:5/4)]:before:min-h-[24px] [@container(min-aspect-ratio:5/4)]:before:flex-1 [@container(min-aspect-ratio:5/4)]:after:flex-[0_1_61cqb]">
				<div
					ref={copy}
					className="shrink-0 px-6 text-center [--column:calc(100cqi-48px)] [--room:62cqmin] empty:hidden [@container(min-aspect-ratio:5/4)]:ps-[57cqi] [@container(min-aspect-ratio:5/4)]:pe-[5cqi] [@container(min-aspect-ratio:5/4)]:text-start [@container(min-aspect-ratio:5/4)]:[--column:38cqi] [@container(min-aspect-ratio:5/4)]:[--room:46cqmin]"
				>
					{title ? (
						<h1
							className={`-me-(--track) text-[length:min(clamp(1.375rem,2.05cqi,2.75rem),var(--word),calc(var(--room)*0.8/var(--crowd)))] leading-[1.35] font-normal tracking-(--track) text-balance [overflow-wrap:anywhere] [&:dir(rtl)]:me-0 [&:dir(rtl)]:tracking-normal ${lightUp("")}`}
							style={fitTitle(title)}
						>
							{title}
						</h1>
					) : null}
					{subtitle ? (
						<p
							className={`mx-auto mt-[1.15em] max-w-[38ch] text-[length:min(clamp(0.875rem,1.05cqi,1.25rem),calc(var(--room)/var(--crowd)))] leading-[1.7] text-pretty [overflow-wrap:anywhere] text-(--silk) print:text-black [@container(min-aspect-ratio:5/4)]:mx-0 ${lightUp("delay-300")}`}
							style={fitWords(subtitle)}
						>
							{subtitle}
						</p>
					) : null}
					{ctaLabel ? (
						<div className={`absolute inset-x-6 bottom-[max(28px,6.5cqb)] [@container(min-aspect-ratio:5/4)]:static [@container(min-aspect-ratio:5/4)]:mt-[min(2em,32px)] ${lightUp("delay-600")}`}>
							<CurtainButton label={ctaLabel} href={ctaHref} isParted={parted.for > 0} isEntering={isEntering && !reducedMotion} onHover={onHover} onPress={onPress} onClick={onCta} />
						</div>
					) : null}
				</div>
			</div>
		</div>
	);
}
