"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type MouseEvent as ClickEvent, type PointerEvent as PressEvent, type RefObject } from "react";
import { useAnimationLoop, type AnimationLoopHandle } from "@/hooks/use-animation-loop";
import { horizonFor, type Box } from "./hanami-parts";
import { createPrint, firstGlance, softGround } from "./hanami-print";
import { createScene, isNight, type HanamiWeather, type Light, type Look, type Scene } from "./hanami-scene";
import { clamp } from "./hanami-tree";

export type { HanamiWeather } from "./hanami-scene";

export interface HanamiProps {
	title?: string;
	subtitle?: string;
	ctaLabel?: string;
	ctaHref?: string;
	onCtaClick?: () => void;
	sceneLabel?: string;
	weather?: HanamiWeather;
	windSpeed?: number;
	windDirection?: number;
	fallingPetals?: number;
	bloomAmount?: number;
	leafAmount?: number;
	blossomColor?: string;
	leafColor?: string;
	skyColor?: string;
	cameraDistance?: number;
	parallax?: boolean;
	parallaxStrength?: number;
	seed?: number;
	paused?: boolean;
	reducedMotion?: boolean;
	className?: string;
}

const HEX = /^#?([\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/i;
const toHex = (color: string, instead: string) => {
	const digits = HEX.exec(String(color).trim())?.[1];
	if (!digits) console.warn(`Hanami needs a hex color, not "${color}". It uses ${instead}.`);
	const given = digits ?? instead.slice(1);
	return `#${(given.length < 5 ? given.replace(/./g, "$&$&") : given).slice(0, 6)}`;
};
const sane = (value: number, instead: number, low = -Infinity, high = Infinity) => (Number.isFinite(value) ? clamp(value, low, high) : instead);

const channels = (hex: string) => [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16) / 255);
const toLight = (hex: string) => channels(hex).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)) as Light;
const toSky = (hex: string) => toLight(hex).map((v) => -Math.log(1 - Math.min(v, 0.97)) / 1.6) as Light;

const ON_TIME = 0.04;
const CALM_FRAMES = 4;
const LONGEST_WAIT = 12;

const roomAbove = (words: HTMLElement | null) => (words?.offsetParent && words.offsetHeight ? words.offsetTop / (words.offsetParent as HTMLElement).offsetHeight : 1);

function useScene(stage: RefObject<HTMLDivElement | null>, words: RefObject<HTMLDivElement | null>, look: Look) {
	const canvasRef = useRef<HTMLCanvasElement | null>(null);
	const scene = useRef<Scene | null>(null);
	const box = useRef<Box | null>(null);
	const calmFrames = useRef(0);
	const latest = useRef(look);
	const [planted, setPlanted] = useState<number | null>(null);
	const [printed, setPrinted] = useState(false);
	const [flat, setFlat] = useState(false);
	const [epoch, setEpoch] = useState(0);

	const hasPageSettled = (dt: number, frame: number) => {
		calmFrames.current = dt > 0 && dt < ON_TIME ? calmFrames.current + 1 : 0;
		return calmFrames.current >= CALM_FRAMES || frame >= LONGEST_WAIT;
	};
	const openScene = (canvas: HTMLCanvasElement, box: Box) => {
		const opened = (printed ? null : createScene(canvas, box)) ?? createPrint(canvas, box);
		opened.show(latest.current);
		return opened;
	};

	const loop = useAnimationLoop({
		target: stage,
		resizesWith: words,
		halted: look.paused && planted === look.seed,
		haltOffscreen: true,
		dpr: 2,
		onResize: (metrics) => {
			const hasSize = metrics.width >= 2 && metrics.height >= 2;
			box.current = hasSize ? { ...metrics, room: roomAbove(words.current) } : null;
			if (stage.current) stage.current.parentElement?.style.setProperty("--side", String(sideOf(stage.current)));
			if (!box.current) return;
			stage.current?.style.setProperty("--horizon", `${100 * horizonFor(box.current)}cqh`);
			scene.current?.resize(box.current);
		},
		onFrame: ({ dt, frame }) => {
			const canvas = canvasRef.current;
			if (!canvas || !box.current) return false;
			if (!scene.current && !hasPageSettled(dt, frame)) return;
			const current = (scene.current ??= openScene(canvas, box.current));
			const state = current.state();
			if (state === "compiling") return;
			if (state === "failed") {
				setPrinted(true);
				return false;
			}
			const moving = current.draw(dt);
			if (planted === null) canvas.style.opacity = "1";
			if (planted !== look.seed && !current.isGrowing()) {
				setPlanted(look.seed);
				setFlat(!current.gl);
			}
			return moving ? undefined : false;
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
		canvas.className = "absolute inset-0 -z-10 size-full opacity-0 transition-opacity duration-500 motion-reduce:transition-none";
		host.append(canvas);
		canvasRef.current = canvas;
		loop.start();

		const onLost = (event: Event) => {
			event.preventDefault();
			canvasRef.current = scene.current = null;
			canvas.style.transition = "none";
			canvas.style.opacity = "0";
			setPlanted(null);
		};
		const onRestored = () => setEpoch((count) => count + 1);
		canvas.addEventListener("webglcontextlost", onLost);
		canvas.addEventListener("webglcontextrestored", onRestored);
		return () => {
			canvas.removeEventListener("webglcontextlost", onLost);
			canvas.removeEventListener("webglcontextrestored", onRestored);
			scene.current?.gl?.getExtension("WEBGL_lose_context")?.loseContext();
			canvasRef.current = scene.current = null;
			canvas.remove();
			setPlanted(null);
		};
	}, [stage, epoch, printed, loop]);

	return { scene, loop, stands: planted !== null, flat };
}

const STEADY_HAND = 6;
const sideOf = (element: Element) => (getComputedStyle(element).direction === "rtl" ? -1 : 1);

function useHand(stage: RefObject<HTMLDivElement | null>, scene: RefObject<Scene | null>, loop: AnimationLoopHandle, { paused, still }: Look) {
	useEffect(() => {
		const host = stage.current;
		if (!host || paused) return;
		let holding = -1;
		let held: Scene | null = null;
		let side = 1;
		let lastX = 0;
		let lastY = 0;
		let traveled = 0;
		const across = (event: PointerEvent) => (event.offsetX / host.clientWidth) * 2 - 1;
		const above = (event: PointerEvent) => 1 - (event.offsetY / host.clientHeight) * 2;
		const onDown = (event: PointerEvent) => {
			if (!event.isPrimary || event.button !== 0 || holding !== -1) return;
			host.setPointerCapture(event.pointerId);
			holding = event.pointerId;
			side = sideOf(host);
			lastX = event.clientX;
			lastY = event.clientY;
			traveled = 0;
			held = scene.current;
			held?.grab(across(event), above(event));
			loop.start();
		};
		const onUp = (event: PointerEvent) => {
			if (holding !== event.pointerId) return;
			holding = -1;
			if (event.type === "pointercancel") held?.undo();
			else held?.release(event.type === "pointerup");
			held = null;
			loop.start();
		};
		const onMove = (event: PointerEvent) => {
			if (!(event.buttons & 1)) onUp(event);
			if (holding === event.pointerId) {
				const right = (event.clientX - lastX) * side;
				const down = event.clientY - lastY;
				const byMouse = event.pointerType === "mouse";
				const moved = Math.abs(right) + (byMouse ? Math.abs(down) : 0);
				if (!moved || (!byMouse && traveled < STEADY_HAND && Math.abs(down) > moved)) return;
				traveled += moved;
				const counts = clamp((traveled - STEADY_HAND) / moved, 0, 1);
				if (counts > 0) held?.turn(right * counts * -0.004, byMouse ? down * counts * 0.002 : 0);
				lastX = event.clientX;
				lastY = event.clientY;
			} else if (holding === -1 && !still && event.pointerType === "mouse") {
				scene.current?.point(across(event), above(event));
			} else return;
			loop.start();
		};
		host.addEventListener("pointerdown", onDown);
		host.addEventListener("pointermove", onMove);
		host.addEventListener("pointerup", onUp);
		host.addEventListener("pointercancel", onUp);
		host.addEventListener("lostpointercapture", onUp);
		return () => {
			host.removeEventListener("pointerdown", onDown);
			host.removeEventListener("pointermove", onMove);
			host.removeEventListener("pointerup", onUp);
			host.removeEventListener("pointercancel", onUp);
			host.removeEventListener("lostpointercapture", onUp);
			held?.release(false);
		};
	}, [stage, scene, loop, paused, still]);
}

const ROOMY = 20;
const BREAKS_ANYWHERE = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/u;
const HAS_WIDE_LETTERS = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u;
const widthOf = (text: string) => text.length * (HAS_WIDE_LETTERS.test(text) ? 1.9 : 1);
const narrowest = (word: string) => (BREAKS_ANYWHERE.test(word) ? Math.min(widthOf(word), 7.6) : word.length);
const fitTitle = (title: string) => {
	const longest = Math.max(1, ...title.split(/\s+/).map(narrowest));
	const width = widthOf(title);
	const isLong = width > ROOMY;
	return {
		"--fit": isLong ? Math.sqrt(ROOMY / width).toFixed(3) : 1,
		"--line": isLong ? "var(--column)" : "5.4em",
		"--word": `max(1.5rem, var(--column) / ${(longest * 0.52).toFixed(2)})`,
	} as CSSProperties;
};

export default function Hanami({
	title = "Five days a year",
	subtitle = "The rest of the time it is just a tree by a river. Full bloom is due on Thursday.",
	ctaLabel = "Keep me a seat",
	ctaHref,
	onCtaClick,
	sceneLabel = "Cherry tree. Use the arrow keys to walk around it.",
	weather = "clear",
	windSpeed = 3,
	windDirection = 45,
	fallingPetals = 129,
	bloomAmount = 0.85,
	leafAmount = 0.6,
	blossomColor = "#fbeaf0",
	leafColor = "#8fb84a",
	skyColor = "#cfe2ec",
	cameraDistance = 8,
	parallax = true,
	parallaxStrength = 4,
	seed = 1,
	paused = false,
	reducedMotion = false,
	className,
}: HanamiProps) {
	const stage = useRef<HTMLDivElement>(null);
	const words = useRef<HTMLDivElement>(null);
	const shookAtPress = useRef(false);
	const blossom = useMemo(() => toHex(blossomColor, "#fbeaf0"), [blossomColor]);
	const leaf = useMemo(() => toHex(leafColor, "#8fb84a"), [leafColor]);
	const sky = useMemo(() => toHex(skyColor, "#cfe2ec"), [skyColor]);
	const look = useMemo<Look>(
		() => ({
			blossom: toLight(blossom),
			leaf: toLight(leaf),
			sky: toSky(sky),
			bloomAmount: sane(bloomAmount, 0.85, 0, 1),
			leafAmount: sane(leafAmount, 0.6, 0, 1),
			fallingPetals: sane(fallingPetals, 129, 0, 300),
			windSpeed: sane(windSpeed, 3, 0, 10),
			windDirection: sane(windDirection, 45),
			weather,
			cameraDistance: sane(cameraDistance, 8, 4, 12),
			lean: parallax ? (sane(parallaxStrength, 4, 0, 12) * Math.PI) / 180 : 0,
			seed: sane(seed, 1),
			still: reducedMotion,
			paused,
		}),
		[blossom, leaf, sky, bloomAmount, leafAmount, fallingPetals, windSpeed, windDirection, weather, cameraDistance, parallax, parallaxStrength, seed, reducedMotion, paused],
	);
	const glance = useMemo(() => firstGlance(weather, channels(sky), channels(blossom), isNight(toSky(sky))), [weather, sky, blossom]);
	const { scene, loop, stands, flat } = useScene(stage, words, look);
	useHand(stage, scene, loop, look);
	const awake = stands && !flat && !paused;
	const role = flat ? { "aria-hidden": true } : { role: "application", "aria-label": sceneLabel, "aria-disabled": !awake, tabIndex: awake ? 0 : -1 };
	const Action = ctaHref ? "a" : "button";
	const dark = weather === "storm" || isNight(look.sky);
	const ink = dark ? "#fbeff2" : "#3a2436";
	const ground = useMemo(() => softGround(dark), [dark]);
	const enter = (delay: string) => (reducedMotion ? "" : `${delay} transition-[opacity,translate] duration-1000 ease-out starting:translate-y-[0.35em] starting:opacity-0 motion-reduce:transition-none`);

	const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
		const yaw = event.key === "ArrowRight" ? 0.35 : event.key === "ArrowLeft" ? -0.35 : 0;
		const pitch = event.key === "ArrowDown" ? 0.12 : event.key === "ArrowUp" ? -0.12 : 0;
		const stride = reducedMotion && event.repeat ? 0.1 : 1;
		if (!awake || (!yaw && !pitch) || event.altKey || event.ctrlKey || event.metaKey) return;
		event.preventDefault();
		scene.current?.step(yaw * stride * sideOf(event.currentTarget), pitch * stride);
		loop.start();
	};
	const shakeTree = () => {
		if (paused) return;
		scene.current?.shake();
		loop.start();
	};
	const onPress = (event: PressEvent) => {
		shookAtPress.current = event.pointerType === "mouse" && event.button === 0;
		if (shookAtPress.current) shakeTree();
	};
	const onCta = (event: ClickEvent) => {
		const fromKeyboard = event.detail === 0;
		if (fromKeyboard || !shookAtPress.current) shakeTree();
		onCtaClick?.();
	};

	return (
		<div
			className={["[:where(&)]:relative [:where(&)]:h-full [:where(&)]:w-full overflow-hidden select-none [container-type:size] [--side:1] [&:dir(rtl)]:[--side:-1]", className].filter(Boolean).join(" ")}
			style={{ color: ink }}
			onPointerLeave={() => scene.current?.leave()}
		>
			<div
				ref={stage}
				{...role}
				style={{ background: glance }}
				className={`absolute inset-0 isolate touch-pan-y -outline-offset-8 outline-current/70 focus-visible:outline-2 scale-x-(--side) [&:dir(rtl)]:p-px ${awake ? "cursor-grab active:cursor-grabbing" : ""}`}
				onKeyDown={onKeyDown}
			/>
			<div className="pointer-events-none absolute inset-0 flex flex-col justify-end [@container(orientation:landscape)]:justify-start [@container(orientation:landscape)]:py-[4cqb] [@container(orientation:landscape)]:before:flex-[0_1_28cqb]">
				<div
					ref={words}
					className="shrink-0 empty:hidden px-[max(22px,5cqi)] pt-[9cqb] pb-[max(24px,4.5cqb)] [--column:calc(100cqi_-_max(44px,10cqi))] [@container(orientation:landscape)]:w-[50cqi] [@container(orientation:landscape)]:bg-none! [@container(orientation:landscape)]:py-0 [@container(orientation:landscape)]:[--column:33cqi]"
					style={{ background: ground }}
				>
					{title ? (
						<h1
							className={`max-w-(--line) text-[length:min(clamp(2.5rem,min(13cqi,11cqb),5.25rem)*var(--fit),var(--word))] leading-[0.96] font-light tracking-[-0.045em] text-balance [overflow-wrap:anywhere] [&:dir(rtl)]:leading-[1.15] [&:dir(rtl)]:tracking-normal [@container(orientation:landscape)]:text-[length:min(clamp(3.75rem,7cqi,9.375rem)*var(--fit),max(2.5rem,16cqb_-_1rem)*var(--fit),9cqi,var(--word))] ${enter("")}`}
							style={fitTitle(title)}
						>
							{title}
						</h1>
					) : null}
					{subtitle ? <p className={`mt-[1.3em] max-w-[31ch] text-[clamp(0.9375rem,1.3cqi,1.5rem)] leading-[1.5] text-pretty [overflow-wrap:anywhere] ${enter("delay-200")}`}>{subtitle}</p> : null}
					{ctaLabel ? (
						<div className={`mt-[1.7em] ${enter("delay-300")}`}>
							<Action
								{...(ctaHref ? { href: ctaHref } : { type: "button" as const })}
								onPointerDown={onPress}
								onClick={onCta}
								onPointerEnter={() => !paused && !reducedMotion && scene.current?.tremble()}
								className="pointer-events-auto inline-flex min-h-12 max-w-full cursor-pointer items-center bg-[#9e1f27] px-[1.7em] py-[0.6em] text-center text-[clamp(0.9375rem,1.15cqi,1.3125rem)] leading-snug font-medium text-balance [overflow-wrap:anywhere] text-[#fff4f1] border-b-4 border-[#7f161d] outline-offset-4 transition-[background-color,translate] duration-300 hover:bg-[#b5262f] focus-visible:outline-2 print:[print-color-adjust:exact] active:translate-y-0.5 active:duration-75 motion-reduce:transition-none"
								style={{ outlineColor: ink }}
							>
								{ctaLabel}
							</Action>
						</div>
					) : null}
				</div>
			</div>
		</div>
	);
}
