"use client";

import {
	Children,
	createContext,
	isValidElement,
	useCallback,
	useContext,
	useEffect,
	useImperativeHandle,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
	useSyncExternalStore,
	type CSSProperties,
	type FocusEvent,
	type PointerEvent,
	type ReactElement,
	type ReactNode,
	type Ref,
} from "react";
import { useAnimationLoop } from "@/hooks/use-animation-loop";
import { cn } from "@/lib/utils";

export interface DepthStageHandle {
	bow(): void;
}

export interface DepthStageProps {
	children?: ReactNode;
	accentColor?: string;
	depth?: number;
	tiltMax?: number;
	shadow?: number;
	entrance?: boolean;
	float?: boolean;
	spotlight?: boolean;
	depthOfField?: boolean;
	paused?: boolean;
	reducedMotion?: boolean;
	className?: string;
	style?: CSSProperties;
	ref?: Ref<DepthStageHandle>;
}

type Enter = "rise" | "drop" | "lift" | "flare" | "still";

export interface DepthSheetProps {
	"data-depth"?: number;
	"data-shadow"?: number;
	"data-enter"?: Enter;
	"data-delay"?: number;
	"data-swing"?: number;
	"data-turn"?: number;
	"data-pivot"?: string;
	"data-sharp"?: boolean;
	shade?: ReactNode;
}

type Sheet = {
	node: ReactElement<DepthSheetProps>;
	depth: number;
	gap: number;
	enter: Enter;
	delay: number;
	swing: number;
	turn: number;
	pivot: string;
	sharp: boolean;
};

type Settings = { depth: number; tiltMax: number; spotlight: boolean; reducedMotion: boolean };
type Feel = { stiffness: number; damping: number };
type Spring = { at: number; speed: number };
type Curve = { easing: string; duration: number };
type Push = Record<Exclude<Enter, "still">, number>;
type Curves = Record<keyof Push, Curve>;
type Layer = { element: HTMLElement; travel: number };
type Part = { view: HTMLElement; hinge: HTMLElement; enter: Enter; delay: number; fromFocus: number };
type Spot = { x: number; y: number; here: boolean; level: boolean };

const EYE = 1870;
const DRAWN = { width: 1440, height: 900 };
const STEP_BACK = 4.6;
const DEGREE = Math.PI / 180;
const FINGER_INTENT = 10;
const FOLDED = 88;
const IN_FOCUS = 0.5;
const SHADOW_BLUR = 8.5;
const LAMP_REST = { x: -0.6, y: -0.7 };
const POOL_REACH = 0.16;
const HEAD: Feel = { stiffness: 52, damping: 13 };
const LAMP: Feel = { stiffness: 34, damping: 8.4 };

const ShadowBlur = createContext(0);
export const useShadowBlur = () => useContext(ShadowBlur);

const numberOr = (value: unknown, fallback: number) => (Number.isFinite(Number(value ?? undefined)) ? Number(value) : fallback);
const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));
const tidy = (value: number) => Math.round(value * 100) / 100;
const inSteps = (value: number) => (value > 0 ? tidy(1.2 ** Math.round(Math.log(value) / Math.log(1.2))) : 0);
const stagePx = (amount: number) => `calc(var(--stage-px) * ${tidy(amount)})`;
const slide = (x: number, y: number) => `translate(${tidy(x)}px,${tidy(y)}px)`;

const gapOf = (sheet: Sheet, depth: number) => sheet.gap * (0.3 + depth * 0.0175);
const fadeOver = (gap: number) => 1 / (1 + Math.max(0, gap - 1.6) * 0.4);
const shadowAcross = (lampX: number, headX: number) => headX * 12 - lampX * 52;
const shadowDown = (lampY: number, headY: number) => 22 - lampY * 17 + headY * 8;

function poseOf(enter: Enter, pose: number) {
	if (enter === "flare") return { opacity: pose };
	return { transform: enter === "rise" ? `perspective(${stagePx(EYE)}) rotateX(${tidy(pose * FOLDED)}deg)` : `translateY(${tidy(pose * (enter === "lift" ? 74 : -86))}%)` };
}

function swingAt(away: number, speed: number, { stiffness, damping }: Feel, seconds: number) {
	const decay = damping / 2;
	const beat = Math.sqrt(stiffness - decay * decay);
	return Math.exp(-decay * seconds) * (away * Math.cos(beat * seconds) + ((speed + decay * away) / beat) * Math.sin(beat * seconds));
}

function pull(spring: Spring, target: number, feel: Feel, seconds: number) {
	const away = spring.at - target;
	const speed = spring.speed;
	if (away === 0 && speed === 0) return false;
	spring.at = target + swingAt(away, speed, feel, seconds);
	spring.speed = swingAt(speed, -feel.stiffness * away - feel.damping * speed, feel, seconds);
	if (Math.abs(spring.at - target) < 0.0006 && Math.abs(spring.speed) < 0.006) {
		spring.at = target;
		spring.speed = 0;
	}
	return true;
}

function springCurve(stiffness: number, damping: number, start: number, push: number): Curve {
	const seconds = 14 / damping;
	const poses = Array.from({ length: 48 }, (_, step) => swingAt(start, push, { stiffness, damping }, (step / 48) * seconds).toFixed(4));
	return { easing: `linear(${poses.join(",")},0)`, duration: seconds * 1000 };
}

const FLARE: Curve = { easing: "linear(0, 1 5%, 0.78 14%, 0.52 28%, 0.28 46%, 0.11 68%, 0.03 86%, 0)", duration: 1300 };
const ENTRANCE: Curves = { rise: springCurve(92, 10.8, 1, 0), drop: springCurve(46, 9.2, 1, 0), lift: springCurve(30, 9.2, 1, 0), flare: FLARE };
const FLUTTER: Curves = { rise: springCurve(92, 6.5, 0, 1), drop: springCurve(46, 5.5, 0, 1), lift: springCurve(30, 5.5, 0, 1), flare: FLARE };
const BOW: Curves = { ...FLUTTER, rise: springCurve(40, 7, 0, 1) };

const isSheet = (child: ReactNode): child is ReactElement<DepthSheetProps> => isValidElement(child);

function toSheets(children: ReactNode): Sheet[] {
	return Children.toArray(children).map((child, index) => {
		const node: Sheet["node"] = isSheet(child) ? child : <span key={`text-${index}`}>{child}</span>;
		const enter = node.props["data-enter"] ?? "rise";
		const swing = numberOr(node.props["data-swing"], 0);
		return {
			node,
			enter,
			depth: clamp(numberOr(node.props["data-depth"], 0.35), -1.5, 1.5),
			gap: Math.max(0, numberOr(node.props["data-shadow"], 0)),
			delay: numberOr(node.props["data-delay"], enter === "still" ? 0 : 0.3 + index * 0.075),
			swing: swing > 0 ? Math.max(1, swing) : 0,
			turn: clamp(numberOr(node.props["data-turn"], 0), 0, 80),
			pivot: node.props["data-pivot"] ?? (enter === "rise" ? "50% var(--stage-floor, 100%)" : "50% -20%"),
			sharp: Boolean(node.props["data-sharp"]),
		};
	});
}

const byTravel = (one: Layer, other: Layer) => one.travel - other.travel;

function slideAll(layers: Layer[], across: number, down: number) {
	let travel = Number.NaN;
	let place = "";
	for (let index = 0; index < layers.length; index++) {
		const layer = layers[index];
		if (layer.travel !== travel) {
			travel = layer.travel;
			place = slide(across * travel, down * travel);
		}
		layer.element.style.transform = place;
	}
}

const motionsOf = ({ hinge }: Part) => hinge.getAnimations().filter((motion) => !(motion instanceof CSSAnimation));
const stillWaits = ({ currentTime, effect }: Animation) => Number(currentTime) <= Number(effect?.getTiming().delay);

function createRig(root: HTMLElement, hidden: boolean, held: boolean) {
	const box = root.querySelector(":scope > [data-stage-box]") as HTMLElement;
	const springy = CSS.supports("animation-timing-function", ENTRANCE.rise.easing);
	const gazeX: Spring = { at: 0, speed: 0 };
	const gazeY: Spring = { at: 0, speed: 0 };
	const climb: Spring = { at: 0, speed: 0 };
	const lampX: Spring = { at: LAMP_REST.x, speed: 0 };
	const lampY: Spring = { at: LAMP_REST.y, speed: 0 };
	const hand: Spot = { x: 0, y: 0, here: false, level: false };
	const focus: Spot = { x: 0, y: 0, here: false, level: false };
	const aim = { x: 0, y: 0, climb: 0 };
	const stage = { width: 0, height: 0, unit: 0, eye: 0 };
	const papers: Layer[] = [];
	const casts: Layer[] = [];
	let lead: Spot | null = null;
	let unread = false;
	let pool: HTMLElement | null = null;
	let parts: Part[] = [];
	let settings: Settings = { depth: 0, tiltMax: 0, spotlight: true, reducedMotion: false };
	let act: "hidden" | "folded" | "open" = hidden ? "hidden" : "open";

	const draw = () => {
		if (stage.unit === 0) return;
		const headY = gazeY.at + climb.at;
		const turnX = tidy(gazeY.at * settings.tiltMax);
		const turnY = tidy(-gazeX.at * settings.tiltMax);
		const lean = (Math.abs(turnX) * stage.height + Math.abs(turnY) * stage.width) * 0.5 * DEGREE;
		box.style.transform =
			lean > 0 ? `perspective(${stage.eye}px)translateZ(${tidy((-STEP_BACK * lean * lean) / stage.eye)}px)rotateX(${turnX}deg)rotateY(${turnY}deg)` : "none";
		slideAll(papers, gazeX.at * stage.unit, headY * stage.unit * 0.6);
		slideAll(casts, shadowAcross(lampX.at, gazeX.at) * stage.unit, shadowDown(lampY.at, headY) * stage.unit);
		if (pool) pool.style.transform = slide((lampX.at - LAMP_REST.x) * POOL_REACH * stage.width, (lampY.at - LAMP_REST.y) * POOL_REACH * stage.height);
	};

	const move = (part: Part, pose: number, curve: Curve, delay: number) => {
		const under = motionsOf(part).length;
		const poses = [poseOf(part.enter, 0), poseOf(part.enter, pose / (1 + under))];
		return part.hinge.animate(poses, { ...curve, delay: delay * 1000, fill: "backwards", composite: under > 0 ? "add" : "replace" });
	};

	const uncover = (view: HTMLElement, hinge: HTMLElement) => {
		view.style.opacity = "1";
		hinge.style.transform = "";
	};

	const fold = () => {
		act = held || settings.reducedMotion || !springy ? "open" : "folded";
		for (const part of parts) {
			uncover(part.view, part.hinge);
			for (const motion of motionsOf(part)) motion.cancel();
			if (act === "folded" && part.enter !== "still") move(part, 1, ENTRANCE[part.enter], part.delay).pause();
		}
	};

	const unfold = () => {
		act = "open";
		for (const part of parts) for (const motion of motionsOf(part)) motion.play();
	};

	const goHome = () => {
		gazeX.at = gazeY.at = climb.at = 0;
		lampX.at = LAMP_REST.x;
		lampY.at = LAMP_REST.y;
		gazeX.speed = gazeY.speed = climb.speed = lampX.speed = lampY.speed = 0;
	};

	const flutter = (push: Push, curves: Curves) => {
		if (held || !springy || act !== "open") return;
		for (const part of parts) {
			if (part.enter === "still" || (settings.reducedMotion && part.enter !== "flare")) continue;
			move(part, push[part.enter], curves[part.enter], Math.max(0, part.fromFocus - 0.12) * 0.4);
		}
	};

	const follow = (spot: Spot, x: number, y: number, level = false) => {
		spot.x = x;
		spot.y = y;
		spot.here = true;
		spot.level = level;
		lead = spot;
		unread = true;
	};

	const leave = (spot: Spot, other: Spot) => {
		spot.here = false;
		if (lead !== spot) return;
		lead = other.here ? other : null;
		unread = true;
	};

	const readAim = () => {
		unread = false;
		if (!lead) return;
		const { left, top, width, height } = root.getBoundingClientRect();
		if (width === 0 || height === 0) return;
		aim.x = clamp(((lead.x - left) / width) * 2 - 1, -1, 1);
		aim.y = clamp(((lead.y - top) / height) * 2 - 1, -1, 1);
	};

	return {
		measure(width: number, height: number) {
			stage.width = width;
			stage.height = height;
			stage.unit = Number.parseFloat(getComputedStyle(box).getPropertyValue("--stage-px")) || Math.max(width / DRAWN.width, height / DRAWN.height);
			stage.eye = tidy(EYE * Math.max(stage.unit, width / DRAWN.width));
			draw();
		},
		arrange(sheets: Sheet[], next: Settings) {
			settings = next;
			pool = root.querySelector<HTMLElement>(":scope > [data-stage-pool]");
			papers.length = 0;
			casts.length = 0;
			parts = sheets.map((sheet, index) => {
				const view = box.children[index] as HTMLElement;
				const hinge = view.firstElementChild as HTMLElement;
				const cast = hinge.querySelector<HTMLElement>(":scope > [data-stage-cast]");
				papers.push({ element: view, travel: sheet.depth * next.depth });
				if (cast) casts.push({ element: cast, travel: gapOf(sheet, next.depth) });
				if (act !== "hidden") uncover(view, hinge);
				return { view, hinge, enter: sheet.enter, delay: sheet.delay, fromFocus: Math.abs(sheet.depth - IN_FOCUS) };
			});
			if (next.reducedMotion) {
				fold();
				goHome();
			}
			papers.sort(byTravel);
			casts.sort(byTravel);
			draw();
		},
		point: (x: number, y: number, level: boolean) => follow(hand, x, y, level),
		letGo: () => leave(hand, focus),
		lookAt: (x: number, y: number) => follow(focus, x, y),
		lookAway: () => leave(focus, hand),
		followScroll() {
			const { top, bottom } = root.getBoundingClientRect();
			const seen = bottom > 0 && top < innerHeight;
			aim.climb = clamp(0.5 - (top + bottom) / 2 / innerHeight, -1, 1);
			if (!seen) climb.at = aim.climb;
			root.toggleAttribute("data-stage-away", !seen);
			return seen;
		},
		hold(paused: boolean) {
			if (held === paused) return;
			held = paused;
			if (held && parts.every((part) => motionsOf(part).every(stillWaits))) fold();
			for (const part of parts)
				for (const motion of motionsOf(part))
					if (held) motion.pause();
					else if (act === "open") motion.play();
		},
		puff: () => flutter({ rise: 1.5, drop: -0.5, lift: -0.35, flare: 0.3 }, FLUTTER),
		bow: () => flutter({ rise: -4.4, drop: -1.2, lift: 1.5, flare: 1 }, BOW),
		replay: fold,
		frame(seconds: number) {
			if (act === "hidden") fold();
			else if (act === "folded" && !held) unfold();
			if (unread) readAim();
			const looks = lead !== null && !settings.reducedMotion;
			const points = looks && settings.spotlight;
			const level = lead !== null && lead.level;
			let moving = pull(gazeX, looks ? aim.x : 0, HEAD, seconds);
			moving = pull(gazeY, looks && !level ? aim.y : 0, HEAD, seconds) || moving;
			moving = pull(climb, settings.reducedMotion ? 0 : aim.climb, HEAD, seconds) || moving;
			moving = pull(lampX, points ? aim.x : LAMP_REST.x, LAMP, seconds) || moving;
			moving = pull(lampY, points && !level ? aim.y : LAMP_REST.y, LAMP, seconds) || moving;
			if (moving) draw();
			return moving || act !== "open";
		},
	};
}

export function afterFirstFrame(run: () => void) {
	const watcher = new IntersectionObserver(() => {
		watcher.disconnect();
		run();
	});
	watcher.observe(document.documentElement);
	return () => watcher.disconnect();
}

export function paintGlow(width: number, height: number, [x, y, reach]: [x: number, y: number, reach: number], colorAt: (away: number) => string) {
	const canvas = document.createElement("canvas");
	canvas.width = width;
	canvas.height = height;
	const context = canvas.getContext("2d", { willReadFrequently: true });
	if (!context) return "";
	const glow = context.createRadialGradient(x, y, 0, x, y, reach);
	for (let step = 0; step <= 12; step++) glow.addColorStop(step / 12, colorAt(step / 12));
	context.fillStyle = glow;
	context.fillRect(0, 0, width, height);
	return canvas.toDataURL();
}

const darknessAt = (away: number) => `rgb(0 0 0 / ${1 - 1 / (1 + (away * 1.7) ** 2) ** 1.5})`;

let falloff = "";
const lampFalloff = () => falloff;
const noFalloff = () => "";
const paintFalloffOnce = (tell: () => void) => {
	if (falloff) return () => {};
	return afterFirstFrame(() => {
		falloff = paintGlow(160, 100, [70, 34, 144], darknessAt);
		tell();
	});
};

const SWAY = Array.from({ length: 17 }, (_, step) => {
	const turn = (step / 8) * Math.PI;
	return `${step * 6.25}% { translate: calc(var(--sway) * ${tidy(Math.sin(turn))}) calc(var(--sway) * ${tidy(Math.sin(turn * 2) * 0.3)}); }`;
}).join(" ");

const STYLES = `
@property --stage-px { syntax: "<length>"; inherits: true; initial-value: 1px; }
@property --stage-accent { syntax: "<color>"; inherits: true; initial-value: #e2583a; }
@keyframes depth-stage-sway { ${SWAY} }
@keyframes depth-stage-swing { from { rotate: calc(var(--swing) * -1); } to { rotate: var(--swing); } }
@keyframes depth-stage-turn { to { scale: var(--turn) 1; } }
[data-stage-away] > [data-stage-box] * { animation-play-state: paused !important; }
`;

const CAN_BE_PRESSED = "[:where(&_:is(a,button,input,label,select,textarea,[tabindex]))]:pointer-events-auto";

const SETTLES_AFTER = 3;
const SEEN_IN_QUARTERS = [0, 0.25, 0.5, 0.75, 1];

const focusBlur = (depth: number) => {
	const steps = Math.round((Math.abs(depth - IN_FOCUS) - 0.42) * 3.2);
	return steps > 0 ? `blur(${stagePx(steps)})` : undefined;
};

const never = () => () => {};

export default function DepthStage({
	children,
	accentColor = "#e2583a",
	depth: anyDepth = 40,
	tiltMax: anyTilt = 3.5,
	shadow: anyShadow = 1,
	entrance = true,
	float = true,
	spotlight = true,
	depthOfField = true,
	paused = false,
	reducedMotion = false,
	className,
	style,
	ref,
}: DepthStageProps) {
	const depth = clamp(numberOr(anyDepth, 40), 0, 160);
	const tiltMax = clamp(numberOr(anyTilt, 3.5), 0, 14);
	const shadow = clamp(numberOr(anyShadow, 1), 0, 2);

	const root = useRef<HTMLDivElement>(null);
	const rig = useRef<ReturnType<typeof createRig> | null>(null);
	const grip = useRef({ id: -1, x: 0, y: 0, pulls: false, taps: false });
	const lamplight = useSyncExternalStore(paintFalloffOnce, lampFalloff, noFalloff);
	const hydrating = useSyncExternalStore(never, () => false, () => true);
	const [hidden] = useState(entrance && !reducedMotion && !paused);
	const [startsPaused] = useState(paused);
	const hadEntrance = useRef(entrance);

	const sheets = useMemo(() => toSheets(children), [children]);
	const [waiting, setWaiting] = useState(() => (hidden && !hydrating ? sheets.slice(0, -1).map(({ node }) => node.key) : []));
	const absent = waiting.length;
	if (absent > 0 && (paused || reducedMotion)) setWaiting([]);
	const framesToPaint = useRef(hidden && hydrating ? sheets.length : 0);
	const shown = useMemo(() => sheets.filter(({ node }) => !waiting.includes(node.key)), [sheets, waiting]);
	const frontIsUp = absent <= sheets.findIndex(({ delay }) => delay === 0);

	const loop = useAnimationLoop({
		target: root,
		halted: paused,
		haltOffscreen: true,
		onResize: ({ width, height }) => rig.current?.measure(width, height),
		onFrame: ({ dt }) => {
			if (absent > 0) return setWaiting(waiting.slice(0, -1));
			if (framesToPaint.current > 0) return void framesToPaint.current--;
			return rig.current?.frame(dt) ? undefined : false;
		},
	});

	useLayoutEffect(() => {
		if (!root.current) return;
		rig.current ??= createRig(root.current, hidden, startsPaused);
		rig.current.arrange(shown, { depth, tiltMax, spotlight, reducedMotion });
		loop.start();
	}, [loop, hidden, startsPaused, shown, depth, tiltMax, shadow, spotlight, reducedMotion]);

	useLayoutEffect(() => rig.current?.hold(paused), [paused]);

	useEffect(() => {
		if (paused) return;
		if (entrance && !hadEntrance.current && !reducedMotion) {
			rig.current?.replay();
			loop.start();
		}
		hadEntrance.current = entrance;
	}, [loop, entrance, paused, reducedMotion]);

	useEffect(() => {
		const stage = root.current;
		if (!stage || reducedMotion) return;
		const follow = () => {
			if (rig.current?.followScroll() && !paused) loop.start();
		};
		const watcher = new IntersectionObserver(follow, { threshold: SEEN_IN_QUARTERS });
		watcher.observe(stage);
		window.addEventListener("scroll", follow, { capture: true, passive: true });
		return () => {
			watcher.disconnect();
			window.removeEventListener("scroll", follow, { capture: true });
			stage.removeAttribute("data-stage-away");
		};
	}, [loop, paused, reducedMotion]);

	const wake = useCallback(() => {
		if (!paused) loop.start();
	}, [loop, paused]);

	useEffect(() => {
		const stage = root.current;
		const onMove = (event: globalThis.PointerEvent) => {
			const hovers = event.pointerType === "mouse";
			if (!hovers) {
				const hold = grip.current;
				if (event.pointerId !== hold.id) return;
				const across = Math.abs(event.clientX - hold.x);
				const along = Math.abs(event.clientY - hold.y);
				hold.taps &&= across + along < FINGER_INTENT;
				hold.pulls ||= across > FINGER_INTENT && across > along;
				if (!hold.pulls) return;
			}
			rig.current?.point(event.clientX, event.clientY, !hovers);
			wake();
		};
		stage?.addEventListener("pointermove", onMove);
		return () => stage?.removeEventListener("pointermove", onMove);
	}, [wake]);

	useImperativeHandle(ref, () => ({ bow: () => rig.current?.bow() }), []);

	const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
		const { button, clientX, clientY, isPrimary, pointerId, target } = event;
		const onPaper = button === 0 && !(target as Element).closest("a, button, input, label, select, textarea");
		if (event.pointerType === "mouse") {
			rig.current?.point(clientX, clientY, false);
			wake();
			if (onPaper) rig.current?.puff();
		} else if (isPrimary) {
			grip.current = { id: onPaper ? pointerId : -1, x: clientX, y: clientY, pulls: false, taps: true };
		}
	};

	const release = ({ pointerType, pointerId, type }: PointerEvent<HTMLDivElement>) => {
		const hold = grip.current;
		if (pointerType === "mouse" ? type === "pointerup" : pointerId !== hold.id) return;
		if (type === "pointerup" && hold.taps) rig.current?.puff();
		hold.id = -1;
		rig.current?.letGo();
		wake();
	};

	const onFocus = (event: FocusEvent<HTMLDivElement>) => {
		if (!event.target.matches(":focus-visible")) return;
		const { left, top, width, height } = event.target.getBoundingClientRect();
		rig.current?.lookAt(left + width / 2, top + height / 2);
		wake();
	};

	const onBlur = () => {
		rig.current?.lookAway();
		wake();
	};

	const drifts = float && !reducedMotion;
	const playState = paused ? "paused" : "running";
	const swayOf = (sheet: Sheet): CSSProperties => {
		const reach = sheet.depth * depth * 0.28;
		if (!drifts || Math.abs(reach) < 3) return {};
		return { "--sway": stagePx(reach), animation: "depth-stage-sway 14s linear infinite", animationPlayState: playState } as CSSProperties;
	};
	const swingOf = ({ swing, turn }: Sheet, index: number): CSSProperties => {
		if (!drifts || !swing) return {};
		const beat = (name: string, seconds: number) => `${name} ${tidy(seconds)}s ease-in-out ${tidy(-seconds * ((index * 0.62) % 2))}s infinite alternate`;
		return {
			"--swing": `${tidy(1.5 / swing)}deg`,
			"--turn": Math.cos((turn * Math.PI) / 180).toFixed(3),
			animation: [beat("depth-stage-swing", swing), ...(turn ? [beat("depth-stage-turn", swing * 2.3)] : [])].join(","),
			animationPlayState: playState,
		} as CSSProperties;
	};

	const seen = (content: ReactNode) => <div className="visible contents">{content}</div>;
	const shadeOf = (node: Sheet["node"], blur: number) =>
		node.props.shade ? (
			<div className="absolute inset-0">{seen(node.props.shade)}</div>
		) : (
			<div className="absolute inset-0 opacity-(--stage-shade)" style={{ filter: `brightness(0) blur(${stagePx(blur)})` }}>
				{seen(node)}
			</div>
		);

	return (
		<div
			ref={root}
			className={cn("relative isolate size-full touch-pan-y overflow-clip select-none [container-type:size] [contain-intrinsic-height:20rem]", className)}
			style={{ "--stage-accent": accentColor, ...style } as CSSProperties}
			onPointerDown={onPointerDown}
			onPointerUp={release}
			onPointerLeave={release}
			onPointerCancel={release}
			onFocus={onFocus}
			onBlur={onBlur}
		>
			<style href="depth-stage" precedence="default">
				{STYLES}
			</style>
			<div
				data-stage-box
				className={cn("pointer-events-none invisible absolute inset-0 will-change-transform", CAN_BE_PRESSED)}
				style={
					{
						"--stage-px": "var(--stage-unit, max(0.069444cqw, 0.111111cqh))",
						"--stage-deep": Math.max(40, Math.ceil(depth / 40) * 40),
						"--stage-lean": Math.max(7, Math.ceil(tiltMax / 7) * 7),
						"--stage-idle": drifts && !paused ? "running" : "paused",
					} as CSSProperties
				}
			>
				{shown.map((sheet, index) => {
					const { node, enter, delay } = sheet;
					const gap = gapOf(sheet, depth);
					const blur = inSteps(gap * SHADOW_BLUR);
					const settled = index >= SETTLES_AFTER || absent === 0;
					return (
						<div key={node.key ?? index} className="absolute inset-0 [will-change:transform,opacity] print:opacity-100!" style={{ opacity: hidden && (delay > 0 || !frontIsUp) ? 0.004 : 1, ...swayOf(sheet) }}>
							<div
								className={cn("absolute inset-0 will-change-transform", enter !== "flare" && "print:transform-none!")}
								style={{
									...(enter === "flare" ? poseOf(enter, 0) : hidden && delay === 0 && enter !== "still" ? poseOf(enter, 1) : {}),
									transformOrigin: sheet.pivot,
									...swingOf(sheet, absent + index),
								}}
							>
								<div className="absolute inset-0 isolate" style={{ filter: depthOfField && !sheet.sharp && settled ? focusBlur(sheet.depth) : undefined }}>
									{seen(node)}
								</div>
								{gap > 0 && shadow > 0 && settled ? (
									<div
										data-stage-cast
										aria-hidden
										inert
										className="absolute inset-0 -z-10 will-change-transform"
										style={
											{
												"--stage-shade": tidy(Math.min(1, shadow * 0.62) * fadeOver(gap)),
												transform: `translate(${stagePx(gap * shadowAcross(LAMP_REST.x, 0))}, ${stagePx(gap * shadowDown(LAMP_REST.y, 0))})`,
											} as CSSProperties
										}
									>
										<ShadowBlur value={blur}>{shadeOf(node, blur)}</ShadowBlur>
									</div>
								) : null}
							</div>
						</div>
					);
				})}
			</div>
			{spotlight ? (
				<div
					data-stage-pool
					aria-hidden
					className={cn("pointer-events-none absolute -top-[40%] -left-[30%] h-[148%] w-[146%] bg-[length:100%_100%] will-change-transform", hidden && "transition-opacity duration-500")}
					style={{ backgroundImage: lamplight ? `url(${lamplight})` : undefined, opacity: lamplight ? "var(--stage-dark, 0.5)" : 0 }}
				/>
			) : null}
		</div>
	);
}
