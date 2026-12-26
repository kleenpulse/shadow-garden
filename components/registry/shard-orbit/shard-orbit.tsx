"use client";

import { useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type MouseEvent, type PointerEvent, type RefObject } from "react";
import { useAnimationLoop, type Metrics } from "@/hooks/use-animation-loop";
import { createScene, engraveStone, frameFor, type Framing, type Light, type Look, type Scene, type ShardFormation } from "./shard-orbit-scene";
import { SHARDS_MOST } from "./shard-orbit-shaders";

export type { ShardFormation } from "./shard-orbit-scene";
export type ShardCount = "16" | "32" | "48" | "96" | "192";

export interface ShardOrbitProps {
	title?: string;
	subtitle?: string;
	ctaLabel?: string;
	ctaHref?: string;
	onCtaClick?: () => void;
	stoneLabel?: string;
	formation?: ShardFormation;
	count?: ShardCount;
	shardColor?: string;
	coreColor?: string;
	rimColor?: string;
	backgroundColor?: string;
	orbitRadius?: number;
	spread?: number;
	beltSpeed?: number;
	ringSpeed?: number;
	tumbleSpeed?: number;
	corePulse?: number;
	glow?: number;
	dispersion?: number;
	inclusions?: number;
	zoom?: number;
	autoSpin?: boolean;
	paused?: boolean;
	reducedMotion?: boolean;
	className?: string;
}

const SERIF = "'Iowan Old Style', 'Palatino Linotype', 'URW Palladio L', P052, 'Book Antiqua', serif";
const RAINBOW_PIXELS = "url(data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAcAAAABCAYAAAASC7TOAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAAJUlEQVQI12P4n+XLAMT//28J+f/5eeX/+geL/ufs+P9/Vtv//wANoxQEw9eXYgAAAABJRU5ErkJggg==) 0 0 / 100% 100%";
const SOFT_EDGE_PIXELS = "url(data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAAgCAQAAAB57NqRAAAAUElEQVR42h3CIQ5FAAAA0DdBkGRVdgEXcAEXcAAH0GVd1URNkRSbYDMz4zJ/+2+PgJCImISUjJyCkoqahpaOnoGRiZmFlY2dg5OLm4f3//sBIPkQzZYpXP4AAAAASUVORK5CYII=) 0 0 / 100% 100%";
const HEART_PIXELS = "url(data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAQAAADZc7J/AAABc0lEQVR42q2VQU/jMBBGn+2Jk8KhSL0hTiDu/P9fwR3BCXGrRA+0TmK7qMrEDax21VXikWUpyfdmxrFnDDOHufDd8ZKPpk9HG+WjXQAwWAwWWxCDNJM5kjn+G2CxOJ0DgiJPOvPfAAaDwyE4BIubABKZSCKSSNNkzA/vgqNCEASHwyogk0hEIpGeRCT/CbA4hKqYYLFYIJPJRPpikUT+CTA4BE+Fx+MRql8R9EQ6Ojp6OiKJ4xTgEBXX1HhN5BzBEHxHS6uQSDoDTv4rFTfUeEVMASd5R0tQSD/EYMr2neWNxuARHJCIdOo/TBCRPAJG/w0rRXgaGlbUQMuBQKBT+YFQYsCUBGoaFQ3rFTdsWAM7tnyyJxBUflrbIYkBIFTF/0rla2554A5455UPduwL4KCAeAaMCYyIazbc88Qj8MIzb2z5KvIxiSUBM1OYuYmzf+MCB2n2UZ59mRa4zrMLygIlbYGiOrusL9JYFmhtizTX/xjfmFZUMHsXQBEAAAAASUVORK5CYII=) 0 0 / 100% 100%";
const FRAMES_FOR_WORDS = 3;

const HEX = /^#?([\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/i;
const COLORS = { stone: "#e6ddd2", lamp: "#ffe9cf", rim: "#a9d2ff", room: "#0a0d10" };

const toHex = (color: string, fallback: string) => {
	const digits = HEX.exec(String(color).trim())?.[1];
	if (!digits && process.env.NODE_ENV !== "production") console.warn(`ShardOrbit needs a hex color, not "${color}". It uses ${fallback}.`);
	const given = digits ?? fallback.slice(1);
	return `#${(given.length < 5 ? given.replace(/./g, "$&$&") : given).slice(0, 6)}`;
};
const channels = (hex: string) => [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16));
const toLight = (hex: string) => channels(hex).map((v) => (v <= 10 ? v / 3294.6 : ((v / 255 + 0.055) / 1.055) ** 2.4)) as Light;
const toRoom = (hex: string) => toLight(hex).map((v) => -Math.log(1 - Math.min(v, 0.97)) / 1.5) as Light;
const inkOn = (hex: string) => {
	const [r, g, b] = toLight(hex);
	return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.2 ? "#1c1916" : "#f5eee4";
};
const backlight = (rim: string, room: string) => {
	const cold = channels(rim);
	const lit = channels(room).map((v, i) => Math.round(v + (cold[i] - v) * 0.09));
	return `radial-gradient(60% 70% at 67% 40%, rgb(${lit.join(" ")}), ${room})`;
};
const BREAKS_ANYWHERE = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/u;
const WIDE_LETTERS = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u;
const TALL_SCRIPT = /[\u0590-\u1dff\u1ea0-\u1eff\u2e80-\uffff]/;
const widthOf = (text: string) => text.length * (WIDE_LETTERS.test(text) ? 1.9 : 1);
const narrowest = (word: string) => (BREAKS_ANYWHERE.test(word) ? Math.min(widthOf(word), 7.6) : word.length);
const titleSize = (title: string) => {
	const width = widthOf(title);
	const share = width > 44 ? 0.56 : width > 26 ? 0.74 : 1;
	const longest = Math.max(1, ...title.split(/\s+/).map(narrowest));
	return `min(max(2rem, ${share} * max(36px, min(12.6cqi, 8.4cqb + 1.4cqi))), var(--room) / ${longest * 0.52})`;
};
const sideOf = (element: Element) => (getComputedStyle(element).direction === "rtl" ? -1 : 1);

type Phase = "loading" | "running" | "failed";

function useScene(stage: RefObject<HTMLDivElement | null>, look: Look, paused: boolean) {
	const canvasRef = useRef<HTMLCanvasElement | null>(null);
	const scene = useRef<Scene | null>(null);
	const box = useRef<Metrics | null>(null);
	const latest = useRef(look);
	const [aspect, setAspect] = useState(0);
	const [side, setSide] = useState(1);
	const [phase, setPhase] = useState<Phase>("loading");
	const [attempt, setAttempt] = useState(0);

	const loop = useAnimationLoop({
		target: stage,
		halted: phase !== "loading" && paused,
		haltOffscreen: true,
		dpr: 2,
		onResize: (metrics) => {
			const empty = metrics.width < 2 || metrics.height < 2;
			if (empty && box.current) return;
			box.current = metrics;
			scene.current?.resize(metrics);
			setAspect(metrics.width / Math.max(metrics.height, 1));
			if (stage.current) setSide(sideOf(stage.current));
		},
		onFrame: ({ dt, frame }) => {
			if (attempt === 0) {
				if (frame >= FRAMES_FOR_WORDS) setAttempt(1);
				return;
			}
			const current = scene.current;
			const canvas = canvasRef.current;
			const state = current ? current.state() : "failed";
			if (state === "compiling") return;
			if (!current || !canvas || state === "failed") {
				setPhase("failed");
				return false;
			}
			if (canvas.style.opacity !== "1") {
				if (paused) current.finish();
				canvas.style.opacity = "1";
				setPhase("running");
			}
			return current.draw(paused ? 0 : dt) ? undefined : false;
		},
		gl: () => scene.current?.gl,
	});

	useLayoutEffect(() => {
		latest.current = look;
		scene.current?.show(look);
		loop.paint();
	}, [look, loop]);

	useLayoutEffect(() => {
		const host = stage.current;
		if (attempt === 0 || !host || !box.current) return;
		const canvas = document.createElement("canvas");
		canvas.className = "absolute inset-0 size-full opacity-0 transition-opacity duration-500 motion-reduce:transition-none print:hidden";
		const current = createScene(canvas, box.current, latest.current);
		if (!current) return;
		host.append(canvas);
		canvasRef.current = canvas;
		scene.current = current;
		loop.start();

		const onLost = (event: Event) => {
			event.preventDefault();
			scene.current = null;
			canvas.style.transition = "none";
			canvas.style.opacity = "0";
			setPhase("failed");
		};
		const onRestored = () => setAttempt((count) => count + 1);
		canvas.addEventListener("webglcontextlost", onLost);
		canvas.addEventListener("webglcontextrestored", onRestored);
		return () => {
			canvas.removeEventListener("webglcontextlost", onLost);
			canvas.removeEventListener("webglcontextrestored", onRestored);
			scene.current = null;
			current.dispose();
			canvas.remove();
			setPhase("loading");
		};
	}, [stage, attempt, loop]);

	return { scene, loop, aspect, side, phase };
}

const SHOWING: Record<Phase, string> = {
	loading: "transition-[opacity,visibility] delay-500 starting:invisible starting:opacity-0",
	running: "opacity-0 transition-opacity delay-500 duration-0 print:opacity-100 print:transition-none",
	failed: "transition-opacity",
};
type DrawingProps = { framing: Framing; radius: number; phase: Phase; still: boolean; stone: string; lamp: string };

function Drawing({ framing: { distance, right, up }, radius, phase, still, stone, lamp }: DrawingProps) {
	const { faces, inner } = useMemo(() => engraveStone(distance), [distance]);
	const unit = 335 / distance;
	return (
		<div
			aria-hidden
			className={`pointer-events-none absolute -z-10 aspect-square h-full -translate-x-1/2 -translate-y-1/2 motion-reduce:duration-0 ${phase === "running" ? "" : still ? "duration-0" : "duration-700"} ${SHOWING[phase]}`}
			style={{ left: `${50 + 50 * right}%`, top: `${50 - 50 * up}%` }}
		>
			<svg viewBox="-100 -100 200 200" className="size-full overflow-visible" fill="none" stroke="currentColor" strokeLinejoin="round">
				{faces.map(({ points, light, front }) => (
					<polygon
						key={points}
						points={points}
						fill={front ? stone : undefined}
						fillOpacity={0.06 + 0.5 * light}
						strokeOpacity={front ? 0.75 : 0.3}
						strokeDasharray={front ? undefined : "3 4"}
						vectorEffect="non-scaling-stroke"
					/>
				))}
				{inner.map((points) => (
					<polygon key={points} points={points} strokeOpacity={0.35} strokeWidth={0.7} vectorEffect="non-scaling-stroke" />
				))}
				<ellipse rx={radius * unit} ry={radius * unit * 0.37} transform="rotate(6)" strokeOpacity={0.35} strokeDasharray="1 6" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
			</svg>
			<div
				className={`absolute top-1/2 left-1/2 aspect-square -translate-x-1/2 -translate-y-1/2 print:hidden ${phase === "failed" ? "" : "hidden"}`}
				style={{ width: `${0.6 * unit}%`, background: lamp, mask: HEART_PIXELS }}
			/>
		</div>
	);
}

type CallProps = { label: string; href?: string; onPress: () => void; onClick?: () => void };

function Call({ label, href, onPress, onClick }: CallProps) {
	const pressedByMouse = useRef(false);
	const call = {
		onPointerDown: (event: PointerEvent) => {
			pressedByMouse.current = event.pointerType === "mouse" && event.button === 0;
			if (pressedByMouse.current) onPress();
		},
		onClick: (event: MouseEvent) => {
			const byKeyboard = event.detail === 0;
			if (byKeyboard || !pressedByMouse.current) onPress();
			onClick?.();
		},
		className:
			"group/call pointer-events-auto relative mt-[0.7em] inline-flex min-h-[44px] cursor-pointer items-center pt-[0.3em] pb-[0.55em] text-start text-[clamp(1.0625rem,1.42cqi,1.625rem)] leading-[1.35] italic outline-offset-4 outline-current/70 focus-visible:outline-1",
		children: (
			<>
				{label}
				<span aria-hidden className="absolute inset-x-0 bottom-[0.3em] h-px scale-x-(--side) bg-current/50">
					<span
						className="absolute inset-0 origin-right scale-x-[0.34] transition-transform duration-700 ease-[cubic-bezier(0.2,0.8,0.2,1)] group-hover/call:scale-x-100 group-focus-visible/call:scale-x-100 group-active/call:scale-y-[3] group-active/call:duration-100 motion-reduce:transition-none"
						style={{ background: RAINBOW_PIXELS }}
					/>
				</span>
			</>
		),
	};
	return href ? <a href={href} {...call} /> : <button type="button" {...call} />;
}

export default function ShardOrbit({
	title = "Grown in the dark",
	subtitle = "A quartz point with both ends whole. It took nine million years. We only brought the lamp.",
	ctaLabel = "Hold it to the light",
	ctaHref,
	onCtaClick,
	stoneLabel = "Crystal. Use the arrow keys to turn it.",
	formation = "halo",
	count = "48",
	shardColor = COLORS.stone,
	coreColor = COLORS.lamp,
	rimColor = COLORS.rim,
	backgroundColor = COLORS.room,
	orbitRadius = 1.15,
	spread = 0.35,
	beltSpeed = 0.18,
	ringSpeed = 1,
	tumbleSpeed = 1,
	corePulse = 1,
	glow = 1,
	dispersion = 1,
	inclusions = 1,
	zoom = 1,
	autoSpin = true,
	paused = false,
	reducedMotion = false,
	className,
}: ShardOrbitProps) {
	const stage = useRef<HTMLDivElement>(null);
	const held = useRef({ id: -1, x: 0, y: 0 });
	const stone = useMemo(() => toHex(shardColor, COLORS.stone), [shardColor]);
	const lamp = useMemo(() => toHex(coreColor, COLORS.lamp), [coreColor]);
	const rim = useMemo(() => toHex(rimColor, COLORS.rim), [rimColor]);
	const room = useMemo(() => toHex(backgroundColor, COLORS.room), [backgroundColor]);
	const look = useMemo<Look>(
		() => ({
			formation,
			count: Math.min(Math.max(Number(count) || 0, 0), SHARDS_MOST),
			stone: toLight(stone),
			lamp: toLight(lamp),
			rim: toLight(rim),
			room: toRoom(room),
			orbitRadius,
			spread,
			beltSpeed,
			ringSpeed,
			tumbleSpeed,
			corePulse,
			glow,
			dispersion,
			inclusions,
			zoom,
			autoSpin,
			still: reducedMotion,
		}),
		[formation, count, stone, lamp, rim, room, orbitRadius, spread, beltSpeed, ringSpeed, tumbleSpeed, corePulse, glow, dispersion, inclusions, zoom, autoSpin, reducedMotion],
	);
	const { scene, loop, aspect, side, phase } = useScene(stage, look, paused);
	const awake = phase === "running" && !paused;
	const failed = phase === "failed";
	const framing = useMemo(() => (aspect > 0 ? frameFor(aspect, zoom) : null), [aspect, zoom]);
	const ink = inkOn(room);
	const enter = (delay = "") =>
		reducedMotion ? "" : `transition-[opacity,translate] duration-[1400ms] ease-[cubic-bezier(0.2,0.7,0.2,1)] starting:translate-y-[0.35em] starting:opacity-0 motion-reduce:transition-none ${delay}`;

	const answer = () => {
		if (awake) loop.start();
	};
	const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
		const { id } = held.current;
		if (!awake || !event.isPrimary || event.button !== 0 || (id !== -1 && id !== event.pointerId)) return;
		event.currentTarget.setPointerCapture(event.pointerId);
		held.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
		scene.current?.grab();
	};
	const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
		if (!awake || !framing) return;
		const { left, top, width, height } = event.currentTarget.getBoundingClientRect();
		if (width < 2 || height < 2) return;
		const { id, x, y } = held.current;
		if (id === event.pointerId && !(event.buttons & 1)) return letGo(event);
		if (id === event.pointerId) {
			const radian = (0.92 * height) / framing.distance;
			const down = event.pointerType === "mouse" ? event.clientY - y : 0;
			scene.current?.turn((side * (event.clientX - x)) / radian, down / radian);
			held.current = { id, x: event.clientX, y: event.clientY };
		} else if (id === -1 && event.pointerType === "mouse") {
			scene.current?.aim(side * (((event.clientX - left) / width) * 2 - 1), ((event.clientY - top) / height) * 2 - 1);
		}
		answer();
	};
	const letGo = (event: PointerEvent<HTMLDivElement>) => {
		if (held.current.id !== event.pointerId) return;
		held.current.id = -1;
		if (event.type === "pointercancel") scene.current?.undo();
		else scene.current?.release(awake && event.type === "pointerup");
		answer();
	};
	const onPointerLeave = (event: PointerEvent<HTMLDivElement>) => {
		if (held.current.id !== -1 || event.pointerType !== "mouse") return;
		scene.current?.aim(0, 0);
		answer();
	};
	const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
		const yaw = event.key === "ArrowRight" ? 0.35 : event.key === "ArrowLeft" ? -0.35 : 0;
		const pitch = event.key === "ArrowDown" ? 0.22 : event.key === "ArrowUp" ? -0.22 : 0;
		if (!awake || (!yaw && !pitch) || event.altKey || event.ctrlKey || event.metaKey) return;
		event.preventDefault();
		scene.current?.nudge(side * yaw, pitch);
		answer();
	};
	const swingLamp = () => {
		if (!paused) scene.current?.fire();
		answer();
	};

	return (
		<div
			className={["[:where(&)]:relative [:where(&)]:h-full [:where(&)]:w-full overflow-hidden select-none [container-type:size] print:bg-white! print:text-black!", className].filter(Boolean).join(" ")}
			style={{ background: room, color: ink, "--side": side } as CSSProperties}
			onPointerMove={onPointerMove}
			onPointerLeave={onPointerLeave}
		>
			<div
				ref={stage}
				className={`absolute inset-0 isolate scale-x-(--side) touch-pan-y print:bg-none! [&:dir(rtl)]:p-px ${awake ? "cursor-grab active:cursor-grabbing" : ""}`}
				style={failed ? { background: backlight(rim, room) } : undefined}
				onPointerDown={onPointerDown}
				onPointerUp={letGo}
				onPointerCancel={letGo}
				onLostPointerCapture={letGo}
			>
				{framing ? <Drawing framing={framing} radius={orbitRadius * 1.5} phase={phase} still={reducedMotion} stone={stone} lamp={lamp} /> : null}
				{framing && !failed ? (
					<div
						role="application"
						aria-label={stoneLabel}
						aria-disabled={!awake}
						tabIndex={awake ? 0 : -1}
						onKeyDown={onKeyDown}
						className="absolute z-10 aspect-[4/7] -translate-x-1/2 -translate-y-1/2 outline-current/60 focus-visible:outline-1"
						style={{ left: `${50 + 50 * framing.right}%`, top: `${50 - 50 * framing.up}%`, height: `${410 / framing.distance}%` }}
					/>
				) : null}
			</div>
			<div className="pointer-events-none absolute inset-0 flex flex-col justify-between" style={{ fontFamily: SERIF }}>
				{title ? (
					<h1
						className={`z-1 max-w-[92%] px-[max(22px,5cqi)] pt-[max(26px,4.4cqi)] leading-[0.98] text-balance italic [--room:calc(92cqi_-_2_*_max(22px,_5cqi))] [overflow-wrap:anywhere] [@container(min-aspect-ratio:4/5)]:max-w-[61cqi] [@container(min-aspect-ratio:4/5)]:[--room:calc(61cqi_-_2_*_max(22px,_5cqi))] ${enter()}`}
						style={{ fontSize: titleSize(title), lineHeight: TALL_SCRIPT.test(title) ? 1.16 : undefined, letterSpacing: "-0.018em" }}
					>
						{title}
					</h1>
				) : (
					<span />
				)}
				{subtitle || ctaLabel ? (
					<div className="relative px-[max(22px,5cqi)] pt-[3cqb] pb-[max(18px,3.4cqi)] [@container(min-aspect-ratio:5/4)]:max-w-[44cqi]">
						<div aria-hidden className="absolute inset-x-0 -top-[11cqb] bottom-0 print:hidden [@container(min-aspect-ratio:5/4)]:hidden" style={{ background: room, mask: SOFT_EDGE_PIXELS }} />
						<div className={`relative ${enter("delay-200")}`}>
							<span aria-hidden className="block h-px w-[max(40px,4.4cqi)] bg-current opacity-45" />
							{subtitle ? <p className="mt-[1.1em] max-w-[33ch] text-[clamp(0.9375rem,1.22cqi,1.375rem)] leading-[1.5] text-pretty opacity-80">{subtitle}</p> : null}
							{ctaLabel ? <Call label={ctaLabel} href={ctaHref} onPress={swingLamp} onClick={onCtaClick} /> : null}
						</div>
					</div>
				) : null}
			</div>
		</div>
	);
}
