"use client";

import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useAnimationLoop, type Metrics } from "@/hooks/use-animation-loop";
import {
	ARRIVED,
	LONGEST_WAIT,
	advance,
	aimCamera,
	clamp,
	copyToCome,
	createCamera,
	createEngine,
	createJourney,
	discAt,
	drawWords,
	finish,
	floorUnder,
	foldLayers,
	launch,
	mixPalette,
	reachOfPull,
	ridgeHeight,
	sinkOfTitle,
	smooth,
	warmJoints,
	type Engine,
	type Journey,
	type Look,
	type Palette,
	type Words,
} from "./grid-horizon-scene";
import { EYE, GROUP, HORIZON, LAYER_SPAN, LAYER_STEPS, SLAB, SUN_ASIDE } from "./grid-horizon-shaders";

export interface GridHorizonProps {
	title?: string;
	subtitle?: string;
	ctaLabel?: string;
	ctaHref?: string;
	onCtaClick?: () => void;
	lineColor?: string;
	sunColor?: string;
	hazeColor?: string;
	backgroundColor?: string;
	scrollSpeed?: number;
	gridDensity?: number;
	sunSize?: number;
	mirage?: number;
	horizonGlow?: number;
	wetness?: number;
	walkers?: number;
	enableMouseInteraction?: boolean;
	paused?: boolean;
	reducedMotion?: boolean;
	className?: string;
}

const FADE_STEPS = Array.from({ length: 11 }, (_, i) => i / 10);

function printSun(mirage: number, palette: Palette) {
	const layers = foldLayers();
	const right: string[] = [];
	const left: string[] = [];
	const bands: string[] = [];
	for (let i = 0; i <= 400; i++) {
		const v = 1.2 - i * 0.00625;
		const slot = Math.floor((((v + LAYER_SPAN) % LAYER_SPAN) / LAYER_SPAN) * LAYER_STEPS) * 4;
		const low = 1 - smooth(-1, 0.25, v);
		const bend = (1.2 + 5.7 * low ** 1.5 + 1.4 * smooth(0.55, 1.1, v)) * layers[slot] + (0.4 + 3.6 * low ** 2) * layers[slot + 1];
		const height = v * (1 + 0.08 * mirage) + mirage * (layers[slot + 2] - bend);
		const half = Math.sqrt(Math.max(0, 1 - height * height));
		right.push(`${half.toFixed(3)} ${(-v).toFixed(3)}`);
		left.unshift(`${(-half).toFixed(3)} ${(-v).toFixed(3)}`);
		if (i % 10 > 0) continue;
		const aboveMist = (8 + 92 * smooth(-0.15, 0.6, v)).toFixed(0);
		bands.push(`color-mix(in oklab, ${discAt(palette, smooth(-1.05, 1.1, 0.6 * v + 0.4 * height))} max(${aboveMist}%, var(--clear)), var(--ember))`);
	}
	return { outline: `M${right.concat(left).join("L")}Z`, bands };
}

function printHill(ridge: number) {
	const points = Array.from({ length: 306 }, (_, i) => {
		const azimuth = -1.9 + i * 0.01;
		return `${azimuth.toFixed(2)} ${(-ridgeHeight(ridge, azimuth)).toFixed(4)}`;
	});
	return `M-1.9 0L${points.join("L")}L1.15 0Z`;
}

function printJoints() {
	const long = Array.from({ length: 25 }, (_, i) => `M0 0L${((((i - 15.37) * SLAB) / EYE) * 0.34).toFixed(3)} 0.34`);
	const cross = Array.from({ length: 22 }, (_, i) => (EYE / ((i + 3) * SLAB)).toFixed(4)).map((down) => `M-1.9 ${down}H1.15`);
	return long.concat(cross).join("");
}

const PRINTED_SUN = { left: "calc(var(--radius) * -1.3)", width: "calc(var(--radius) * 2.6)", height: "calc(var(--radius) * 2.6)" };
const OFF_THE_GROUND = "calc(var(--unit) * 0.03 - var(--radius) * 0.48)";
const REFLECTION_FADE = `linear-gradient(to bottom, ${FADE_STEPS.map((step) => `rgb(0 0 0 / ${(0.62 * (1 - smooth(0, 1, step))).toFixed(3)}) ${100 * step}%`).join(", ")})`;

function PrintedSunset({ sunSize, mirage, palette }: { sunSize: number; mirage: number; palette: Palette }) {
	const id = useId();
	const sun = useMemo(() => printSun(mirage, palette), [mirage, palette]);
	const hills = useMemo(() => [0, 2, 3, 5].map(printHill), []);
	const joints = useMemo(() => printJoints(), []);
	const place = {
		insetInlineStart: `${50 + SUN_ASIDE * 50}%`,
		top: `${HORIZON * 100}%`,
		"--unit": "max(120cqh, 35.3cqi)",
		"--radius": `min(calc(var(--unit) * ${sunSize}), 32cqi)`,
	} as React.CSSProperties;
	return (
		<div aria-hidden className="absolute scale-x-(--side) print:hidden" style={place}>
			<svg viewBox="-1.3 -1.3 2.6 2.6" className="absolute overflow-visible" style={{ ...PRINTED_SUN, bottom: OFF_THE_GROUND }}>
				<radialGradient id={`${id}halo`}>
					{FADE_STEPS.map((step) => (
						<stop key={step} offset={step} stopColor="var(--sun)" stopOpacity={(0.34 * (Math.exp(-3.2 * step) - Math.exp(-3.2))).toFixed(3)} />
					))}
				</radialGradient>
				<circle r="4" fill={`url(#${id}halo)`} />
				<linearGradient id={`${id}sun`} gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="-1.2" y2="1.3">
					{sun.bands.map((band, i) => (
						<stop key={i} offset={i / (sun.bands.length - 1)} stopColor={band} />
					))}
				</linearGradient>
				<path d={sun.outline} fill={`url(#${id}sun)`} />
			</svg>
			<svg viewBox="-1.3 -1.3 2.6 2.6" className="absolute" style={{ ...PRINTED_SUN, top: OFF_THE_GROUND, maskImage: REFLECTION_FADE }}>
				<path d={sun.outline} fill={`url(#${id}sun)`} transform="scale(1 -1)" />
			</svg>
			<svg viewBox="0 0 1 1" className="absolute top-0 left-0 size-(--unit) overflow-visible">
				<linearGradient id={`${id}haze`} gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="-0.075" y2="0">
					{FADE_STEPS.map((step) => (
						<stop key={step} offset={step} stopColor="var(--mist)" stopOpacity={0.9 * smooth(0, 1, step)} />
					))}
				</linearGradient>
				<linearGradient id={`${id}joint`} gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="0.02" y2="0.3">
					{FADE_STEPS.map((step) => (
						<stop key={step} offset={step} stopColor="var(--joint)" stopOpacity={0.85 * smooth(0, 1, step)} />
					))}
				</linearGradient>
				{hills.map((hill, i) => (
					<path key={i} d={hill} fill={`color-mix(in oklab, var(--shade) ${10 + i * 11}%, var(--ember))`} />
				))}
				<path d="M-1.9 -0.075H1.15V0H-1.9Z" fill={`url(#${id}haze)`} />
				<path d={joints} fill="none" stroke={`url(#${id}joint)`} strokeWidth="0.0022" />
			</svg>
		</div>
	);
}

const RIM = [
	{
		side: "bottom-0 left-0 h-full w-0.5 origin-bottom scale-y-0 group-hover/slab:scale-y-100 group-focus-visible/slab:scale-y-100 group-active/slab:scale-y-100",
		run: "group-hover/slab:delay-0 group-hover/slab:duration-75",
	},
	{
		side: "top-0 left-0 h-0.5 w-full origin-left scale-x-0 group-hover/slab:scale-x-100 group-focus-visible/slab:scale-x-100 group-active/slab:scale-x-100",
		run: "group-hover/slab:delay-75 group-hover/slab:duration-200",
	},
	{
		side: "top-0 right-0 h-full w-0.5 origin-top scale-y-0 group-hover/slab:scale-y-100 group-focus-visible/slab:scale-y-100 group-active/slab:scale-y-100",
		run: "group-hover/slab:delay-275 group-hover/slab:duration-75",
	},
	{
		side: "right-0 bottom-0 h-0.5 w-full origin-right scale-x-0 group-hover/slab:scale-x-100 group-focus-visible/slab:scale-x-100 group-active/slab:scale-x-100",
		run: "group-hover/slab:delay-350 group-hover/slab:duration-200",
	},
];

const RUNNING = "transition-transform delay-500 duration-0 ease-linear group-focus-visible/slab:delay-0 group-active/slab:delay-0 group-active/slab:duration-0";

const LIGHT_LEAVES = [
	{ opacity: 1, offset: 0 },
	{ opacity: 0, offset: 0.25 },
	{ opacity: 0, offset: 0.6 },
];

const SLAB_SPILL = {
	boxShadow: "inset 0 0 1.1em color-mix(in srgb, var(--light) 42%, transparent), 0 0 1.6em color-mix(in srgb, var(--light) 26%, transparent)",
};

type SlabProps = { light: React.Ref<HTMLSpanElement>; face: string; still: boolean; children: string };

function StoneSlab({ light, face, still, children }: SlabProps) {
	return (
		<>
			<span aria-hidden className="absolute -inset-1 bg-(--shade) opacity-70 print:hidden" />
			<span aria-hidden className="absolute -inset-[3px] shadow-[inset_0_0_0_1px_var(--brass)]" />
			<span aria-hidden className="absolute inset-0 print:hidden" style={{ backgroundImage: face }} />
			<span aria-hidden className="absolute inset-0 bg-(--mist) opacity-0 transition-opacity duration-700 group-active/slab:opacity-35 group-active/slab:duration-0" />
			<span
				aria-hidden
				className="absolute inset-0 opacity-0 transition-opacity duration-500 group-hover/slab:opacity-100 group-focus-visible/slab:opacity-100 group-active/slab:opacity-100 group-active/slab:duration-75"
				style={SLAB_SPILL}
			/>
			<span
				ref={light}
				aria-hidden
				className="absolute -inset-[3.5px] opacity-0 transition-opacity duration-500 group-hover/slab:opacity-100 group-hover/slab:duration-0 group-focus-visible/slab:opacity-100 group-focus-visible/slab:duration-0 group-active/slab:opacity-100 group-active/slab:duration-0"
			>
				{RIM.map(({ side, run }) => (
					<span key={side} className={`absolute bg-(--light) ${side} ${still ? "" : `${RUNNING} ${run}`}`} />
				))}
			</span>
			<span className="relative">{children}</span>
		</>
	);
}

const TITLE_FONT = "font-[family-name:var(--font-title,ui-sans-serif,system-ui,sans-serif)]";
const MIRAGE_AT_ONE = 1.8;

const LIT_LETTERS = {
	backgroundPosition: "calc(var(--sun-x, 60cqi) - 36cqh) calc(var(--sun-y, -10cqh) - 36cqh), 0 100%",
	backgroundRepeat: "no-repeat",
	backgroundSize: "72cqh 72cqh, 100% 0.76em",
};

const sane = (value: number, low: number, high: number, instead: number) => (Number.isFinite(value) ? clamp(value, low, high) : instead);

const doNothing = () => {};
const neverChanges = () => doNothing;

export default function GridHorizon({
	title = "Almost there",
	subtitle = "Seven of us left the Garden at sunset. It is still sunset.",
	ctaLabel = "Light the way",
	ctaHref,
	onCtaClick,
	lineColor = "#ffd9a8",
	sunColor = "#ff5a2c",
	hazeColor = "#f0a17c",
	backgroundColor = "#0b2229",
	scrollSpeed = 0.35,
	gridDensity = 1,
	sunSize = 0.18,
	mirage = 1,
	horizonGlow = 1,
	wetness = 0.65,
	walkers = 7,
	enableMouseInteraction = true,
	paused = false,
	reducedMotion = false,
	className,
}: GridHorizonProps) {
	const host = useRef<HTMLDivElement>(null);
	const gauge = useRef<HTMLDivElement>(null);
	const heading = useRef<HTMLHeadingElement>(null);
	const copy = useRef<HTMLDivElement>(null);
	const slabLight = useRef<HTMLSpanElement>(null);
	const canvas = useRef<HTMLCanvasElement | null>(null);
	const engine = useRef<Engine | null>(null);
	const journey = useRef<Journey | null>(null);
	const look = useRef<Look | null>(null);
	const metrics = useRef<Metrics | null>(null);
	const words = useRef<Words | null>(null);
	const bounds = useRef<DOMRect | null>(null);
	const camera = useRef(createCamera());
	const posed = useRef({ across: 0, down: 0, roll: 0, risen: false });
	const grip = useRef({ id: -1, x: 0, y: 0, pull: 0, at: 0, moved: false });
	const noWebGL = useRef(false);
	const [phase, setPhase] = useState<"compiling" | "running" | "failed">("compiling");
	const [epoch, setEpoch] = useState(0);
	const cameFromServer = useSyncExternalStore(neverChanges, () => false, () => true);
	const [rises] = useState(!cameFromServer);
	const palette = useMemo(
		() => mixPalette(lineColor, sunColor, hazeColor, backgroundColor),
		[lineColor, sunColor, hazeColor, backgroundColor],
	);
	const discSize = sane(sunSize, 0.01, 0.4, 0.18);
	const folded = sane(mirage, 0, 3, 1) * MIRAGE_AT_ONE;

	const poseTitle = (time: Journey, unit: number) => {
		const letters = heading.current;
		const placed = words.current;
		if (!letters || !placed) return;
		const sink = sinkOfTitle(time);
		const across = time.shift.at * unit;
		const down = time.lift.at * unit + sink * placed.tall;
		const risen = sink === 0;
		const last = posed.current;
		if (risen === last.risen && Math.abs(across - last.across) + Math.abs(down - last.down) + Math.abs(time.roll.at - last.roll) * unit < 0.02) return;
		last.across = across;
		last.down = down;
		last.roll = time.roll.at;
		last.risen = risen;
		letters.style.transform = `rotate(${last.roll.toFixed(5)}rad) translate3d(${across.toFixed(2)}px, ${down.toFixed(2)}px, 0)`;
		letters.style.clipPath = risen ? "" : `inset(-1em -1em ${(placed.hidden * smooth(0, 0.1, sink) + sink * placed.tall).toFixed(1)}px -1em)`;
	};

	const poseCopy = (time: Journey) => {
		const block = copy.current;
		if (!block || (time.clock >= ARRIVED && block.style.opacity === "")) return;
		const away = copyToCome(time);
		block.style.opacity = away > 0 ? (1 - away).toFixed(3) : "";
		block.style.transform = away > 0 ? `translate3d(0, ${(away * 14).toFixed(1)}px, 0)` : "";
	};

	const findQuiet = (frame: DOMRect) => {
		const block = copy.current;
		const paragraph = block?.querySelector("p");
		const unit = frame.height / 2;
		const ink = document.createRange();
		if (paragraph) ink.selectNodeContents(paragraph);
		const rise = block?.style.transform ?? "";
		if (block) block.style.transform = "none";
		const text = paragraph ? ink.getBoundingClientRect() : null;
		if (block) block.style.transform = rise;
		camera.current.quiet = text?.width
			? [(text.left + text.width / 2 - frame.left - frame.width / 2) / unit, (frame.top + unit - text.top - text.height / 2) / unit, text.width / 2 / unit, text.height / 2 / unit]
			: [9, 9, 0, 0];
	};

	const castTitle = (frame: DOMRect) => {
		const letters = heading.current;
		words.current = null;
		if (!letters || letters.getClientRects().length === 0) return;
		letters.style.transform = "none";
		const { picture, words: placed, outer } = drawWords(letters, frame, camera.current.side);
		words.current = placed;
		posed.current.across = Number.POSITIVE_INFINITY;
		letters.style.transformOrigin = `${frame.left + frame.width / 2 - outer.left}px ${frame.top + frame.height / 2 - outer.top}px`;
		letters.style.setProperty("--sun-x", `${frame.left + frame.width * (0.5 + (camera.current.side * SUN_ASIDE) / 2) - outer.left}px`);
		letters.style.setProperty("--sun-y", `${outer.height - placed.hidden - frame.height * 0.2}px`);
		engine.current?.castWords(picture);
		if (journey.current) poseTitle(journey.current, frame.height / 2);
	};

	const loop = useAnimationLoop({
		target: gauge,
		halted: phase !== "compiling" && paused,
		haltOffscreen: true,
		dpr: 2,
		onResize: (next) => {
			const root = host.current;
			bounds.current = null;
			metrics.current = null;
			if (!root || next.width < 2 || next.height < 2) return;
			metrics.current = next;
			camera.current.aspect = next.width / next.height;
			camera.current.side = getComputedStyle(root).direction === "rtl" ? -1 : 1;
			root.style.setProperty("--side", String(camera.current.side));
			const frame = root.getBoundingClientRect();
			findQuiet(frame);
			castTitle(frame);
			if (journey.current) journey.current.stirred = true;
		},
		onFrame: ({ dt }) => {
			const scene = engine.current;
			const time = journey.current;
			const size = metrics.current;
			const state = noWebGL.current ? "failed" : scene?.state();
			if (state === "failed") {
				setPhase("failed");
				return false;
			}
			if (!scene || !time || !size || !look.current) return false;
			if (state === "compiling" && time.clock === 0 && (time.waited += dt) < LONGEST_WAIT) return;
			const moving = advance(time, look.current, camera.current, dt);
			if (time.stirred) {
				poseTitle(time, size.height / 2);
				poseCopy(time);
				aimCamera(camera.current, time, look.current, words.current !== null);
			}
			if (state === "compiling") return;
			scene.draw(look.current, time, camera.current, size, words.current);
			if (canvas.current && canvas.current.style.opacity !== "1") {
				canvas.current.style.opacity = "1";
				setPhase("running");
			}
			return moving ? undefined : false;
		},
		gl: () => engine.current?.gl,
	});

	useLayoutEffect(() => {
		look.current = {
			palette,
			pace: sane(scrollSpeed, -4, 4, 0.35) * 1.6,
			slabsPerMeter: sane(gridDensity, 0.2, 6, 1) / SLAB,
			sunSize: discSize,
			mirage: folded,
			glow: sane(horizonGlow, 0, 4, 1),
			wetness: sane(wetness, 0, 1, 0.65),
			walkers: Math.round(sane(walkers, 0, GROUP.length, GROUP.length)),
			steer: enableMouseInteraction,
			still: reducedMotion,
		};
		if (journey.current) {
			journey.current.stirred = true;
			if (!enableMouseInteraction) journey.current.warmGoal = 0;
		}
		loop.paint();
	}, [palette, scrollSpeed, gridDensity, discSize, folded, horizonGlow, wetness, walkers, enableMouseInteraction, reducedMotion, loop]);

	useLayoutEffect(() => {
		if (metrics.current) loop.resize();
	}, [title, subtitle, ctaLabel, loop]);

	useLayoutEffect(() => {
		const time = (journey.current ??= createJourney(rises));
		if (reducedMotion || (paused && time.clock === 0)) finish(time);
		if (time.clock === 0 && rises) {
			if (heading.current) heading.current.style.clipPath = "inset(0 0 100% 0)";
			if (copy.current) copy.current.style.opacity = "0";
		}
	}, [rises, paused, reducedMotion]);

	useEffect(() => {
		const root = host.current;
		if (!root) return;
		let strikeStage = doNothing;
		const raiseStage = () => {
			const surface = document.createElement("canvas");
			surface.ariaHidden = "true";
			surface.className = "absolute inset-0 size-full opacity-0 transition-opacity duration-500 motion-reduce:transition-none print:hidden";
			if (metrics.current) {
				surface.width = metrics.current.bufferWidth;
				surface.height = metrics.current.bufferHeight;
			}
			root.prepend(surface);
			const scene = createEngine(surface);
			noWebGL.current = !scene;
			if (!scene) {
				surface.remove();
				loop.start();
				return;
			}
			canvas.current = surface;
			engine.current = scene;
			if (metrics.current) loop.resize();
			loop.start();

			let lost = false;
			const onLost = (event: Event) => {
				event.preventDefault();
				lost = true;
				engine.current = null;
				surface.style.transition = "none";
				surface.style.opacity = "0";
				setPhase("failed");
			};
			const onRestored = () => setEpoch((count) => count + 1);
			surface.addEventListener("webglcontextlost", onLost);
			surface.addEventListener("webglcontextrestored", onRestored);
			strikeStage = () => {
				surface.removeEventListener("webglcontextlost", onLost);
				surface.removeEventListener("webglcontextrestored", onRestored);
				engine.current = null;
				canvas.current = null;
				if (!lost) scene.dispose();
				scene.gl.getExtension("WEBGL_lose_context")?.loseContext();
				surface.remove();
				setPhase("compiling");
			};
		};
		const aFrameLater = window.setTimeout(raiseStage, 20);
		return () => {
			window.clearTimeout(aFrameLater);
			strikeStage();
		};
	}, [epoch, loop]);

	useEffect(() => {
		if (phase !== "failed") return;
		if (journey.current) finish(journey.current);
		for (const part of [heading.current, copy.current])
			if (part) {
				part.style.transform = "";
				part.style.clipPath = "";
				part.style.opacity = "";
			}
	}, [phase]);

	useEffect(() => {
		const recast = () => loop.resize();
		document.fonts.addEventListener("loadingdone", recast);
		return () => document.fonts.removeEventListener("loadingdone", recast);
	}, [loop]);

	useEffect(() => {
		const root = host.current;
		if (!root) return;
		const hold = grip.current;
		const spot = { near: 0, x: 0, z: 0 };
		const follow = (event: PointerEvent) => {
			const time = journey.current;
			const size = metrics.current;
			if (!time || !size || !look.current?.steer) return;
			const frame = (bounds.current ??= root.getBoundingClientRect());
			const x = event.clientX - frame.left;
			const y = event.clientY - frame.top;
			const held = event.pointerId === hold.id;
			if (held) {
				const across = event.clientX - hold.x;
				if (Math.abs(across) + Math.abs(event.clientY - hold.y) > 8) hold.moved = true;
				time.pull = hold.pull + across / (size.height / 2);
			} else if (event.pointerType === "touch") return;
			else {
				time.aimX = clamp((x / size.width) * 2 - 1, -1, 1);
				time.aimY = clamp((y / size.height) * 2 - 1, -1, 1);
				if ((event.target as Element).closest("a, button")) return;
			}
			floorUnder(camera.current, size, x, y, spot);
			warmJoints(time, spot.x, spot.z, spot.near * 0.8);
			if (look.current.still) loop.start();
		};
		const forgetBounds = () => {
			bounds.current = null;
		};
		root.addEventListener("pointermove", follow);
		window.addEventListener("scroll", forgetBounds, { capture: true, passive: true });
		return () => {
			root.removeEventListener("pointermove", follow);
			window.removeEventListener("scroll", forgetBounds, { capture: true });
			hold.id = -1;
			if (journey.current) journey.current.held = false;
		};
	}, [loop]);

	const spotUnder = (x: number, y: number) => {
		const frame = host.current?.getBoundingClientRect();
		return frame && metrics.current ? floorUnder(camera.current, metrics.current, x - frame.left, y - frame.top) : null;
	};

	const spotOf = (slab: Element) => {
		const { left, top, width, height } = slab.getBoundingClientRect();
		return spotUnder(left + width / 2, top + height / 2);
	};

	const warmFloor = (slab: Element, goal: number) => {
		const spot = spotOf(slab);
		if (!journey.current || !spot) return;
		warmJoints(journey.current, spot.x, spot.z, goal);
		loop.paint();
	};

	const lightTheWay = (event: React.MouseEvent<HTMLElement>) => {
		const time = journey.current;
		const spot = spotOf(event.currentTarget);
		if (time && spot) {
			if (reducedMotion) time.flash = 1;
			else {
				launch(time, "sent", spot.x, spot.z);
				slabLight.current?.animate(LIGHT_LEAVES, 1300);
			}
			time.untilWave = 2.7;
			loop.paint();
		}
		onCtaClick?.();
	};

	const onPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
		const time = journey.current;
		const hold = grip.current;
		const root = event.currentTarget;
		if (!time || !metrics.current || !enableMouseInteraction || event.button !== 0 || (event.target as Element).closest("a, button")) return;
		if (hold.id !== -1 && root.hasPointerCapture(hold.id)) return;
		const limit = reachOfPull(time.shift.at, camera.current.side, camera.current.aspect);
		hold.id = event.pointerId;
		hold.x = event.clientX;
		hold.y = event.clientY;
		hold.at = event.timeStamp;
		hold.moved = false;
		hold.pull = limit * Math.atanh(clamp(time.shift.at / limit, -0.95, 0.95));
		time.pull = hold.pull;
		time.held = !reducedMotion;
		const spot = spotUnder(event.clientX, event.clientY);
		if (spot && spot.near > 0 && !paused) {
			warmJoints(time, spot.x, spot.z, spot.near * 0.8, spot.near * 1.8);
			loop.paint();
		}
		root.setPointerCapture(event.pointerId);
	};

	const release = (event: React.PointerEvent<HTMLDivElement>) => {
		const time = journey.current;
		const hold = grip.current;
		if (!time || event.pointerId !== hold.id) return;
		hold.id = -1;
		time.held = false;
		if (event.pointerType === "touch") time.warmGoal = 0;
		if (event.type !== "pointerup" || hold.moved || event.timeStamp - hold.at > 500 || reducedMotion) return;
		const spot = spotUnder(event.clientX, event.clientY);
		if (!spot || spot.near === 0) return;
		launch(time, "tapped", spot.x, spot.z, spot.near);
		loop.paint();
	};

	const onPointerLeave = () => {
		bounds.current = null;
		const time = journey.current;
		if (!time) return;
		time.aimX = 0;
		time.aimY = 0;
		time.warmGoal = 0;
		const focused = copy.current?.querySelector(":focus-visible");
		if (focused) warmFloor(focused, 1);
		else loop.start();
	};

	const longest = Math.max(4, ...title.split(/\s+/).map((word) => word.length));
	const titleSize = {
		"--wide": `min(${clamp(124 / Math.max(1, title.length), 5, 10.4).toFixed(2)}cqi, 24cqh)`,
		"--tall": `min(${Math.min(21, 158 / longest, 102 / Math.sqrt(Math.max(1, title.length))).toFixed(2)}cqi, 15cqh)`,
		...LIT_LETTERS,
		backgroundImage: palette.letters,
	} as React.CSSProperties;
	const Action = ctaHref ? "a" : "button";

	return (
		<div
			ref={host}
			onPointerDown={onPointerDown}
			onPointerUp={release}
			onPointerCancel={release}
			onLostPointerCapture={release}
			onPointerLeave={onPointerLeave}
			className={["[:where(&)]:relative [:where(&)]:h-full [:where(&)]:w-full cursor-default overflow-hidden select-none [container-type:size] [--side:1] [&:dir(rtl)]:[--side:-1] print:bg-white! print:bg-none! [&_canvas]:touch-pan-y", className]
				.filter(Boolean)
				.join(" ")}
			style={{ ...palette.page, background: palette.standIn } as React.CSSProperties}
		>
			<div ref={gauge} aria-hidden className="pointer-events-none absolute inset-0 [&:dir(rtl)]:p-px" />
			{phase === "failed" ? <PrintedSunset sunSize={discSize} mirage={folded} palette={palette} /> : null}
			<div className="pointer-events-none absolute inset-0 px-[max(20px,4.4cqi)] whitespace-nowrap">
				<span aria-hidden className="inline-block w-0 align-baseline" style={{ height: `${HORIZON * 100}cqh` }} />
				{title ? (
					<h1
						ref={heading}
						style={titleSize}
						className={`-mr-[0.1em] -mb-[0.2em] inline-block max-w-[70cqi] bg-(--ink) bg-clip-text pr-[0.1em] pb-[0.2em] align-baseline text-(length:--wide) leading-[0.92] font-black tracking-[-0.045em] text-balance whitespace-normal text-transparent forced-colors:text-[CanvasText] [@container(max-aspect-ratio:9/10)]:max-w-[92cqi] [@container(max-aspect-ratio:9/10)]:text-(length:--tall) print:transform-none! print:bg-transparent! print:bg-none! print:text-black print:[clip-path:none]! ${TITLE_FONT}`}
					>
						{title}
					</h1>
				) : null}
				<div
					ref={copy}
					className="absolute inset-x-[max(20px,4.4cqi)] bottom-[max(24px,min(4.4cqi,7cqh))] flex flex-col items-start gap-[max(16px,min(1.9cqi,3cqh))] whitespace-normal print:transform-none! print:opacity-100!"
				>
					{subtitle ? (
						<p className="max-w-[34ch] text-[clamp(0.875rem,min(1.4cqi,2.4cqh),2.1rem)] leading-[1.45] [@container(max-aspect-ratio:9/10)]:text-[clamp(0.875rem,min(4.2cqi,1.75cqh),2.1rem)] text-balance text-(--copy) print:text-black [@container(max-height:350px)]:hidden">{subtitle}</p>
					) : null}
					{ctaLabel ? (
						<Action
							{...(ctaHref ? { href: ctaHref } : { type: "button" as const })}
							onClick={lightTheWay}
							onPointerEnter={(event) => event.pointerType === "mouse" && warmFloor(event.currentTarget, 1)}
							onPointerLeave={(event) => warmFloor(event.currentTarget, 0)}
							onFocus={(event) => event.currentTarget.matches(":focus-visible") && warmFloor(event.currentTarget, 1)}
							onBlur={(event) => warmFloor(event.currentTarget, 0)}
							className={`group/slab pointer-events-auto relative inline-flex min-h-12 cursor-pointer items-center rounded-none px-[1.55em] py-[0.78em] text-center text-[clamp(0.9375rem,min(1.3cqi,2.2cqh),2.2rem)] leading-tight font-medium text-balance [@container(max-aspect-ratio:9/10)]:text-[clamp(0.9375rem,min(4.2cqi,1.65cqh),2.2rem)] text-(--pale) outline-offset-8 transition-transform duration-200 focus-visible:outline-2 focus-visible:outline-(--light) active:translate-y-0.5 active:duration-75 print:text-black ${TITLE_FONT}`}
						>
							<StoneSlab light={slabLight} face={palette.slabFace} still={reducedMotion}>
								{ctaLabel}
							</StoneSlab>
						</Action>
					) : null}
				</div>
			</div>
		</div>
	);
}
