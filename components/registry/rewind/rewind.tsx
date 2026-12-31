"use client";

import { useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent, type PointerEvent, type ReactNode } from "react";
import { useAnimationLoop } from "@/hooks/use-animation-loop";
import { cn } from "@/lib/utils";
import { chainTo, laneAt, layTracks, meetOf, nearest, remember, trace, type RewindBranch, type RewindNode, type Yard } from "./rewind-tracks";

export type { RewindBranch, RewindNode };
export type RewindOrientation = "horizontal" | "vertical";
export type RewindTicks = "sparse" | "even" | "all";

export interface RewindStrings {
	step: (label: string, at: number, of: number) => string;
	future: (label: string, at: number) => string;
	empty: string;
}

export interface RewindProps<N extends RewindNode = RewindNode> {
	nodes?: N[];
	branches?: RewindBranch<N>[];
	index?: number;
	onScrub?: (index: number) => void;
	onEnterBranch?: (branch: number, index: number) => void;
	onTravel?: (from: N, to: N, share: number) => void;
	renderPeek?: (node: N) => ReactNode;
	label?: string;
	strings?: Partial<RewindStrings>;
	orientation?: RewindOrientation;
	scrubSnap?: boolean;
	branching?: boolean;
	branchDepth?: number;
	stiffness?: number;
	damping?: number;
	tickDensity?: RewindTicks;
	showLabels?: boolean;
	railHeight?: number;
	accentColor?: string;
	branchColor?: string;
	reducedMotion?: boolean;
	className?: string;
}

interface Scene {
	yard: Yard;
	lanes: number[];
	reach: number[];
	span: number;
	chain: number[];
	goal: number[];
	at: number;
	to: number;
	speed: number;
	pace: number;
	tail: number;
	under: number;
	hand: { id: string; depth: number } | null;
	asked: Yard | null;
}

const NONE: never[] = [];
const WIDEST = { horizontal: 88, vertical: 44 };
const MASS = 0.6;
const BEAT = 1 / 240;
const WORDS: RewindStrings = {
	step: (label, at, of) => `${label}, step ${at} of ${of}`,
	future: (label, at) => `Go to ${label}, step ${at} of a future you left`,
	empty: "No steps yet",
};
const LAYER = "pointer-events-none absolute inset-0";
const SHEET = "pointer-events-none absolute left-0 top-0 overflow-visible";
const GLASS = [
	{ x: 0.5, y: 0.46, reach: 0.736, from: 0.45, start: "rgb(0 0 0 / 0)", end: "rgb(0 0 0 / 0.55)" },
	{ x: 0.64, y: 0.76, reach: 0.477, from: 0, start: "rgb(255 255 255 / 0.65)", end: "rgb(255 255 255 / 0)" },
	{ x: 0.34, y: 0.28, reach: 0.293, from: 0.27, start: "rgb(255 255 255)", end: "rgb(255 255 255 / 0)" },
];

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

const polish = (canvas: HTMLCanvasElement | null) => {
	const context = canvas?.getContext("2d", { willReadFrequently: true });
	if (!canvas || !context) return;
	const size = 56;
	canvas.width = canvas.height = size;
	context.arc(size / 2, size / 2, size / 2, 0, 7);
	context.clip();
	for (const { x, y, reach, from, start, end } of GLASS) {
		const light = context.createRadialGradient(x * size, y * size, 0, x * size, y * size, reach * size);
		light.addColorStop(from, start);
		light.addColorStop(1, end);
		context.fillStyle = light;
		context.fillRect(0, 0, size, size);
	}
};

const settled = (yard: Yard) => ({
	yard,
	lanes: yard.spots.map(({ track }) => yard.tracks[track].lane),
	reach: yard.tracks.map(({ chain }) => chain.length - 1),
	span: yard.span,
});

const ignoreLongPress = (event: MouseEvent) => {
	if ((event.nativeEvent as globalThis.PointerEvent).pointerType === "touch") event.preventDefault();
};

export default function Rewind<N extends RewindNode>({
	nodes = NONE,
	branches = NONE,
	index = 0,
	onScrub,
	onEnterBranch,
	onTravel,
	renderPeek,
	label = "History",
	strings,
	orientation = "horizontal",
	scrubSnap = true,
	branching = true,
	branchDepth = 3,
	stiffness = 420,
	damping = 34,
	tickDensity = "even",
	showLabels = true,
	railHeight = 4,
	accentColor = "#a855f7",
	branchColor = "#f0a830",
	reducedMotion = false,
	className,
}: RewindProps<N>) {
	const rail = useRef<HTMLDivElement>(null);
	const slider = useRef<HTMLDivElement>(null);
	const [isHeld, setIsHeld] = useState(false);
	const [isByHand, setIsByHand] = useState(false);
	const [peek, setPeek] = useState<string | null>(null);

	const words = { ...WORDS, ...strings };
	const isTall = orientation === "vertical";
	const thick = clamp(railHeight, 1, 24);
	const gap = 21 + thick * 1.5;
	const bead = thick + 15;
	const edge = bead / 2 + 5;
	const side = edge + (showLabels && !isTall ? 26 : 0);

	const [order, setOrder] = useState(() => remember(new Map(), nodes, branches));
	const seen = remember(order, nodes, branches);
	if (seen !== order) setOrder(seen);
	const yard = useMemo(() => layTracks(nodes, branching ? branches : NONE, seen, Math.max(1, branchDepth)), [nodes, branches, branching, seen, branchDepth]);
	const known = useMemo(() => new Map([...branches.map((branch) => branch.nodes), nodes].flat().map((node) => [node.id, node])), [nodes, branches]);
	const lines = useMemo(() => new Map([...yard.ends].map(([branch, spot]) => [branch, chainTo(yard, spot)])), [yard]);
	const lineThrough = (spot: number): number[] => lines.get(yard.spots[spot].branch) ?? NONE;
	const trunk: number[] = lines.get(-1) ?? NONE;
	const rest = useMemo(() => settled(yard), [yard]);
	const last = Math.max(0, nodes.length - 1);
	const here = clamp(Math.round(index), 0, last);
	const stride = tickDensity === "all" ? 1 : Math.max(1, Math.ceil(nodes.length / (tickDensity === "even" ? 24 : 5)));
	const marks = useMemo(() => {
		const forks = new Set(yard.tracks.map(({ chain, fork }) => chain[fork]));
		const ends = new Set(yard.ends.values());
		return yard.spots.map((_, i) => i).filter((i) => yard.spots[i].depth % stride === 0 || forks.has(i) || ends.has(i));
	}, [yard, stride]);

	const parts = useRef(new Map<string, (HTMLElement | SVGElement)[]>());
	const scene = useRef<Scene>({ ...rest, chain: trunk, goal: trunk, at: here, to: here, speed: 0, pace: 10, tail: here, under: -1, hand: null, asked: null });

	const pen = (span: number) => (along: number, lane: number) => {
		const a = ((along / span) * 1000).toFixed(1);
		const b = (side + lane * gap).toFixed(1);
		return isTall ? `${b} ${a}` : `${a} ${b}`;
	};
	const seat = (along: number, lane: number, span: number) => {
		const a = `${((along / span) * 100).toFixed(3)}%`;
		const b = `${(side + lane * gap).toFixed(2)}px`;
		return `translate(${isTall ? `${b}, ${a}` : `${a}, ${b}`})`;
	};
	const row = (along: number, span: number) => `translate${isTall ? "Y" : "X"}(${((along / span) * 100).toFixed(3)}%)`;
	const lean = (along: number, span: number) => `translateX(${((along / span) * -100).toFixed(2)}%)`;

	const drawYard = ({ lanes, reach, span }: Pick<Scene, "lanes" | "reach" | "span">) => {
		const put = pen(span);
		const isOn = new Set(trunk);
		const shown = marks.filter((i) => yard.spots[i].depth <= reach[yard.spots[i].track] + 0.05);
		const dots = (list: number[]) => list.map((i) => `M${put(yard.spots[i].depth, lanes[i])}h.01`).join("");
		const drawn = trunk.length ? reach[yard.spots[trunk[trunk.length - 1]].track] : 0;
		return {
			groove: yard.tracks.map(({ chain, fork }, i) => trace(lanes, chain, fork, reach[i], put)).join(""),
			wells: dots(shown),
			embers: yard.tracks.map(({ chain, fork }, i) => trace(lanes, chain, Math.max(fork, meetOf(chain, trunk)), reach[i], put)).join(""),
			sparks: dots(shown.filter((i) => !isOn.has(i))),
			ahead: trace(lanes, trunk, 0, drawn, put),
			beads: dots(shown.filter((i) => isOn.has(i))),
		};
	};
	const drawPearls = ({ lanes, span, chain, at }: Pick<Scene, "lanes" | "span" | "chain" | "at">) => {
		const put = pen(span);
		return marks.filter((i) => yard.spots[i].depth <= at + 0.02 && chain[yard.spots[i].depth] === i).map((i) => `M${put(yard.spots[i].depth, lanes[i])}h.01`).join("");
	};

	const gather = () => {
		parts.current.clear();
		for (const node of rail.current?.querySelectorAll<HTMLElement | SVGElement>("[data-part]") ?? []) {
			const name = node.dataset.part ?? "";
			parts.current.set(name, [...(parts.current.get(name) ?? NONE), node]);
		}
	};
	const write = (name: string, path: string) => {
		for (const node of parts.current.get(name) ?? NONE) node.setAttribute("d", path);
	};
	const move = (name: string, transform: string) => {
		for (const node of parts.current.get(name) ?? NONE) node.style.transform = transform;
	};

	const draw = (isWhole: boolean) => {
		const now = scene.current;
		const { lanes, chain, at, span, tail } = now;
		if (chain.length === 0 || !rail.current) return;
		const put = pen(span);
		const under = chain[Math.floor(at + 0.02)];
		if (isWhole) {
			for (const [name, path] of Object.entries(drawYard(now))) write(name, path);
			rail.current.style[isTall ? "height" : "width"] = `${span * WIDEST[orientation]}px`;
			for (const node of rail.current.querySelectorAll<HTMLElement>("[data-spot]")) {
				const spot = Number(node.dataset.spot);
				const { depth } = yard.spots[spot];
				node.style.transform = node.hasAttribute("data-row") ? row(depth, span) : seat(depth, lanes[spot], span);
			}
		}
		if (isWhole || under !== now.under) write("pearls", drawPearls(now));
		now.under = under;
		write("lit", trace(lanes, chain, 0, at, put));
		write("trail", trace(lanes, chain, Math.min(at, tail), Math.max(at, tail), put));
		move("bead", seat(at, laneAt(lanes, chain, at), span));
		move("tag", row(at, span));
		move("words", lean(at, span));
	};

	const steer = () => {
		const now = scene.current;
		const spot = now.hand ? yard.where.get(now.hand.id) : undefined;
		const goal = spot === undefined ? trunk : lineThrough(spot);
		const to = now.hand && spot !== undefined ? now.hand.depth : here;
		if (to !== now.to || goal[Math.ceil(to)] !== now.goal[Math.ceil(now.to)]) {
			const meet = meetOf(now.chain, goal);
			now.pace = Math.max(10, 1.9 * (now.at > meet && to > meet && now.chain[Math.ceil(now.at)] !== goal[Math.ceil(now.at)] ? now.at + to - 2 * meet : Math.abs(to - now.at)));
		}
		Object.assign(now, { goal, to });
	};

	const adopt = () => {
		const now = scene.current;
		const { yard: was } = now;
		if (was === yard) return;
		const isOther = !yard.spots.some(({ id }) => was.where.has(id));
		if (isOther || trunk.length === 0) {
			Object.assign(now, rest, { chain: trunk, goal: trunk, at: here, to: here, tail: here, speed: 0 });
			return;
		}
		const lanes: number[] = [];
		for (const { id, parent } of yard.spots) {
			const before = was.where.get(id);
			lanes.push(before === undefined ? (lanes[parent] ?? 0) : now.lanes[before]);
		}
		const reach = yard.tracks.map(({ id, chain, fork }) => {
			const before = was.tracks.findIndex((track) => track.id === id);
			return before < 0 ? fork : Math.min(chain.length - 1, now.reach[before]);
		});
		const under = was.spots[now.chain[Math.ceil(now.at)]];
		const spot = under && yard.where.get(under.id);
		const chain = spot === undefined ? trunk : lineThrough(spot);
		Object.assign(now, { yard, lanes, reach, chain, at: Math.min(now.at, chain.length - 1) });
	};

	const jump = () => {
		const now = scene.current;
		Object.assign(now, rest, { chain: now.goal, at: now.to, tail: now.to, speed: 0 });
	};

	const roll = (dt: number) => {
		const now = scene.current;
		const { goal, to } = now;
		const meet = meetOf(now.chain, goal);
		const end = goal.length - 1;
		const top = now.hand ? 200 : now.pace;
		let { at, speed } = now;
		let isAway = at > meet;
		if (!isAway) now.chain = goal;
		for (let left = dt; left > 0; left -= BEAT) {
			const beat = Math.min(BEAT, left);
			const isBack = isAway && now.chain !== goal;
			const aim = isBack && to > meet ? 2 * meet - to : to;
			speed = clamp(speed + ((stiffness * (aim - at) - damping * speed) / MASS) * beat, -top, top);
			at += speed * beat;
			if (isBack && at <= meet) {
				if (to > meet) {
					at = 2 * meet - at;
					speed *= -1;
				}
				now.chain = goal;
				now.tail = meet;
				isAway = false;
			}
			if (at < 0 || (now.chain === goal && at > end)) {
				at = clamp(at, 0, end);
				speed *= -0.35;
			}
		}
		const isCalm = now.chain === goal && Math.abs(to - at) <= 0.0015 && Math.abs(speed) <= 0.03;
		now.at = isCalm ? to : at;
		now.speed = isCalm ? 0 : speed;
		return isCalm;
	};

	const settle = (dt: number) => {
		const now = scene.current;
		const share = 1 - Math.exp(-13 * dt);
		let isDone = true;
		const ease = (from: number, to: number) => {
			if (from === to) return to;
			isDone = false;
			return Math.abs(to - from) < 0.004 ? to : from + (to - from) * share;
		};
		now.span = ease(now.span, rest.span);
		for (let i = 0; i < now.lanes.length; i++) now.lanes[i] = ease(now.lanes[i], rest.lanes[i]);
		for (let i = 0; i < now.reach.length; i++) {
			if (now.reach[i] === rest.reach[i]) continue;
			isDone = false;
			const isLed = yard.tracks[i].chain[Math.ceil(now.at)] === now.chain[Math.ceil(now.at)];
			now.reach[i] = Math.min(rest.reach[i], Math.max(now.reach[i] + 9 * dt, isLed ? now.at : 0));
		}
		return isDone;
	};

	const loop = useAnimationLoop({
		target: rail,
		haltOffscreen: true,
		onFrame: ({ dt }) => {
			const now = scene.current;
			if (now.yard !== yard || trunk.length === 0) return false;
			let isCalm = true;
			let isFixed = true;
			if (reducedMotion) jump();
			else {
				isFixed = settle(dt);
				isCalm = roll(dt);
				now.tail += (now.at - now.tail) * (1 - Math.exp(-9 * dt));
				if (Math.abs(now.at - now.tail) < 0.01) now.tail = now.at;
			}
			draw(!isFixed || reducedMotion);
			const low = Math.min(now.chain.length - 1, Math.floor(now.at));
			const from = known.get(yard.spots[now.chain[low]].id);
			const to = known.get(yard.spots[now.chain[Math.min(now.chain.length - 1, Math.ceil(now.at))]].id);
			if (from && to) onTravel?.(from, to, now.at - low);
			return isFixed && isCalm && now.tail === now.at ? false : undefined;
		},
	});

	useLayoutEffect(() => {
		gather();
		adopt();
		steer();
		if (reducedMotion) jump();
		draw(true);
		loop.paint();
	});

	const enter = (branch: number, to: number) => {
		slider.current?.focus({ preventScroll: true });
		onEnterBranch?.(branch, to);
	};

	const follow = (spot: number, depth: number) => {
		const now = scene.current;
		const near = Math.round(depth);
		const node = lineThrough(spot)[near];
		now.hand = { id: yard.spots[spot].id, depth: scrubSnap ? near : depth };
		if (trunk[near] === node) {
			if (near !== here) onScrub?.(near);
		} else if (now.asked !== yard) {
			now.asked = yard;
			enter(yard.spots[node].branch, near);
		}
		steer();
		loop.paint();
	};

	const find = (event: PointerEvent<HTMLElement>, pull: number) => {
		const { offsetWidth: wide, offsetHeight: high } = event.currentTarget;
		const box = event.currentTarget.getBoundingClientRect();
		const x = (event.clientX - box.left) / box.width;
		const y = (event.clientY - box.top) / box.height;
		const { span } = scene.current;
		const isPast = isTall && x > 1;
		return nearest(yard, trunk, (isTall ? y : x) * span, ((isTall ? x * wide : y * high) - side) / gap, (isTall ? high : wide) / span, gap, isPast ? 1e6 : pull);
	};

	const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
		if (event.button !== 0 || !event.isPrimary || yard.spots.length < 2) return;
		const end = (event.target as Element).closest<HTMLElement>("[data-branch]");
		const spot = end ? yard.ends.get(Number(end.dataset.branch)) : undefined;
		const found = spot === undefined ? find(event, 4) : { spot, depth: yard.spots[spot].depth };
		if (event.isTrusted) event.currentTarget.setPointerCapture(event.pointerId);
		slider.current?.focus({ preventScroll: true });
		scene.current.asked = null;
		setIsHeld(true);
		setIsByHand(true);
		setPeek(null);
		follow(found.spot, found.depth);
	};
	const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
		if (!event.isPrimary) return;
		if (isHeld) {
			const { spot, depth } = find(event, 12);
			follow(spot, depth);
			return;
		}
		if (event.pointerType !== "mouse" || yard.spots.length < 2) return;
		const { spot, depth, far } = find(event, 0);
		const node = lineThrough(spot)[Math.round(depth)];
		setPeek(far < gap * 0.8 ? yard.spots[node].id : null);
	};
	const onPointerUp = () => {
		scene.current.hand = null;
		setIsHeld(false);
		steer();
		loop.paint();
	};

	const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
		setIsByHand(false);
		if (event.altKey || event.ctrlKey || event.metaKey) return;
		const [back, forth, over, under] = isTall ? ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"] : ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"];
		const steps = new Map([[back, here - 1], [forth, here + 1], ["Home", 0], ["End", last]]);
		const to = steps.get(event.key);
		const turn = event.key === over ? -1 : event.key === under ? 1 : 0;
		if (to === undefined && turn === 0) return;
		event.preventDefault();
		if (to !== undefined) {
			onScrub?.(clamp(to, 0, last));
			return;
		}
		const lines = [...yard.ends].map(([branch, spot]) => ({ branch, depth: yard.spots[spot].depth, lane: yard.tracks[yard.spots[spot].track].lane })).sort((a, b) => a.lane - b.lane || a.depth - b.depth);
		const next = lines[lines.findIndex(({ branch }) => branch === -1) + turn];
		if (next) enter(next.branch, Math.min(here, next.depth));
	};

	const still = { ...drawYard(rest), lit: trace(rest.lanes, trunk, 0, here, pen(rest.span)), pearls: drawPearls({ ...rest, chain: trunk, at: here }) };
	const futures = [...yard.ends].filter(([branch]) => branch >= 0);
	const across = side + edge + (yard.lanes - 1) * gap;
	const size = isTall ? { width: across, height: "100%" } : { width: "100%", height: across };
	const box = isTall ? `0 0 ${across} 1000` : `0 0 1000 ${across}`;
	const spied = peek === null ? undefined : yard.where.get(peek);
	const spy = spied === undefined ? null : yard.spots[spied];
	const way = spied === undefined ? "" : trace(rest.lanes, lineThrough(spied), meetOf(lineThrough(spied), trunk), yard.spots[spied].depth, pen(rest.span));
	const line = { fill: "none", strokeLinecap: "round", strokeLinejoin: "round", vectorEffect: "non-scaling-stroke" } as const;
	const sheet = { className: SHEET, viewBox: box, preserveAspectRatio: "none", style: size, "aria-hidden": true } as const;

	return (
		<div
			className={cn("@container relative rounded-2xl bg-current/4 select-none", isTall ? "h-full px-4" : "w-full py-2.5", className)}
			style={isTall ? { paddingBlock: edge + 8, width: across + 32 + (showLabels ? 148 : 0) } : { paddingInline: edge + 10 }}
		>
			<div className={cn("relative", isTall ? "h-full" : "transition-[padding] duration-300", !isTall && showLabels && futures.length > 0 && "@md:pr-24")}>
				<div
					ref={rail}
					onMouseDown={(event) => event.preventDefault()}
					onPointerDown={onPointerDown}
					onPointerMove={onPointerMove}
					onPointerUp={onPointerUp}
					onPointerCancel={onPointerUp}
					onPointerLeave={() => setPeek(null)}
					onContextMenu={ignoreLongPress}
					className={cn("relative max-h-full max-w-full touch-none before:absolute", isTall ? "transition-[width] before:inset-x-0 before:-inset-y-5" : "transition-[height] before:-inset-x-5 before:inset-y-0", "duration-300 motion-reduce:transition-none", isHeld ? "cursor-grabbing" : "cursor-pointer")}
					style={isTall ? { width: across, height: yard.span * WIDEST.vertical } : { height: across, width: yard.span * WIDEST.horizontal }}
				>
					{["translate-y-px stroke-white opacity-80 dark:opacity-10", "stroke-black opacity-13 dark:opacity-55"].map((look) => (
						<svg key={look} {...sheet} className={cn(SHEET, look)}>
							<path {...line} data-part="groove" d={still.groove} strokeWidth={thick + 5} />
							<path {...line} data-part="wells" d={still.wells} strokeWidth={thick + 10} />
						</svg>
					))}
					<svg {...sheet} style={{ ...size, filter: `blur(${4 + thick / 2}px)` }}>
						<path {...line} data-part="lit" d={still.lit} stroke={accentColor} strokeOpacity={0.6} strokeWidth={thick + 5} />
					</svg>
					<svg {...sheet}>
						<path {...line} data-part="embers" d={still.embers} stroke={branchColor} strokeOpacity={0.62} strokeWidth={Math.max(1.5, thick * 0.6)} />
						<path {...line} data-part="sparks" d={still.sparks} stroke={branchColor} strokeWidth={thick + 2} />
						<path {...line} d={way} stroke={branchColor} strokeWidth={thick} />
						<path {...line} data-part="ahead" d={still.ahead} stroke={accentColor} strokeOpacity={0.34} strokeWidth={thick} />
						<path {...line} data-part="beads" d={still.beads} stroke={accentColor} strokeOpacity={0.62} strokeWidth={thick + 3} />
						<path {...line} data-part="lit" d={still.lit} stroke={accentColor} strokeWidth={thick} />
						<path {...line} data-part="lit" d={still.lit} stroke="#fff" strokeOpacity={0.5} strokeWidth={thick * 0.3} />
						<path {...line} data-part="pearls" d={still.pearls} stroke={accentColor} strokeWidth={thick + 5} />
						<path {...line} data-part="pearls" d={still.pearls} stroke="#fff" strokeOpacity={0.9} strokeWidth={thick * 0.5 + 1.5} />
						<path {...line} data-part="trail" d="" stroke="#fff" strokeOpacity={0.75} strokeWidth={thick * 0.7} />
					</svg>

					{futures.map(([branch, spot]) => {
						const { id, depth, label: name } = yard.spots[spot];
						return (
							<div key={id} data-spot={spot} className={LAYER} style={{ transform: seat(depth, rest.lanes[spot], yard.span) }}>
								<button
									type="button"
									data-branch={branch}
									aria-label={words.future(name, depth + 1)}
									onClick={({ detail }) => detail === 0 && enter(branch, depth)}
									className="pointer-events-auto absolute flex h-7 min-w-7 -translate-x-3.5 -translate-y-1/2 items-center rounded-full pl-7 text-xs opacity-65 outline-current/60 transition-opacity hover:opacity-100 focus-visible:opacity-100 focus-visible:outline-2"
								>
									{showLabels && !isTall ? <span className="hidden max-w-24 truncate pr-2 @md:block">{name}</span> : null}
								</button>
							</div>
						);
					})}

					{isTall && showLabels
						? trunk.map((spot, depth) =>
								marks.includes(spot) ? (
									<div key={yard.spots[spot].id} data-spot={spot} data-row="" className={LAYER} style={{ transform: row(depth, yard.span) }}>
										<span className={cn("pointer-events-auto absolute left-full flex w-36 -translate-y-1/2 items-baseline gap-2 py-1 pl-2 text-sm transition-opacity duration-200", depth === here ? "opacity-100" : depth < here ? "opacity-85" : "opacity-65")}>
											<span className="truncate">{yard.spots[spot].label}</span>
											{depth === here ? <span className="shrink-0 text-xs opacity-70">{`${here + 1} / ${nodes.length}`}</span> : null}
										</span>
									</div>
								) : null,
							)
						: null}

					{showLabels && !isTall && nodes.length > 0 ? (
						<div data-part="tag" className={LAYER} style={{ transform: row(here, yard.span) }}>
							<div data-part="words" className="absolute top-0 left-0 flex items-baseline gap-2 whitespace-nowrap" style={{ transform: lean(here, yard.span) }}>
								<span className="text-sm font-medium">{nodes[here].label}</span>
								<span className="text-xs opacity-70">{`${here + 1} / ${nodes.length}`}</span>
							</div>
						</div>
					) : null}

					<div data-part="bead" className={LAYER} style={{ transform: seat(here, trunk.length ? rest.lanes[trunk[here]] : 0, yard.span) }}>
						<div
							ref={slider}
							role="slider"
							tabIndex={0}
							aria-label={label}
							aria-orientation={orientation}
							aria-valuemin={1}
							aria-valuemax={Math.max(1, nodes.length)}
							aria-valuenow={here + 1}
							aria-valuetext={nodes.length ? words.step(nodes[here].label, here + 1, nodes.length) : words.empty}
							onKeyDown={onKeyDown}
							onBlur={() => setIsByHand(false)}
							className={cn("absolute -translate-x-1/2 -translate-y-1/2 rounded-full outline-offset-4 outline-current/60 transition-[scale] duration-200 motion-reduce:transition-none", isHeld && "scale-115", isByHand ? "outline-none" : "focus-visible:outline-2")}
							style={{
								width: bead,
								height: bead,
								backgroundColor: accentColor,
								boxShadow: `0 1px 4px rgb(0 0 0 / 0.45), 0 0 ${bead}px color-mix(in oklab, ${accentColor} 70%, transparent)`,
							}}
						>
							<canvas ref={polish} className="block size-full" />
						</div>
					</div>

					{spy && !isHeld ? (
						<>
							<div className={LAYER} style={{ transform: seat(spy.depth, rest.lanes[spied ?? 0], yard.span) }}>
								<div className="absolute size-6 -translate-x-1/2 -translate-y-1/2 rounded-full bg-current/15" />
							</div>
							<div className={cn(LAYER, "z-10")} style={{ transform: row(spy.depth, yard.span) }}>
								<div
									className={cn("absolute w-max rounded-lg bg-white/15 p-px", isTall ? "left-full ml-36" : "bottom-full mb-1.5")}
									style={{ transform: isTall ? "translateY(-50%)" : lean(spy.depth, yard.span) }}
								>
									<div className="rounded-[7px] bg-neutral-900 p-1.5 text-white">
										{renderPeek && known.has(spy.id) ? renderPeek(known.get(spy.id) as N) : null}
										<p className="px-1 text-xs">{spy.label}</p>
									</div>
								</div>
							</div>
						</>
					) : null}
				</div>
			</div>
		</div>
	);
}
