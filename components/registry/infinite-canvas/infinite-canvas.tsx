"use client";

import { type CSSProperties, type DragEvent, type FocusEvent, type KeyboardEvent, type MouseEvent, type PointerEvent, type ReactNode, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { useAnimationLoop } from "@/hooks/use-animation-loop";
import { firstView, move, newCamera, type Point, showBox, toWorld, zoomAround } from "./canvas-camera";
import { ask, boundsOf, type Card, drag, gripOf, GUESS, HEAD, holdAt, isAtRest, moveCard, newCard, PIN, pinOf, showCard, showPin, tiltOf, WIDTH } from "./canvas-card";
import { CanvasMap, type CanvasStrings, Plate, showBounds, showLine, showSpot, showView } from "./canvas-map";
import { firstLine, fit, hang, newThread, showThread, type Thread } from "./canvas-thread";
import { CORK, DAY, GRAINS, NIGHT, REACH, wallAt } from "./canvas-wall";

export type { CanvasStrings } from "./canvas-map";
export type CanvasBackdrop = "cork" | "dots" | "lines" | "none";
export type CanvasLink = readonly [from: string, to: string];

export interface InfiniteCanvasNode {
	id: string;
	x: number;
	y: number;
	width?: number;
	title?: string;
	tone?: string;
	isBare?: boolean;
	content: ReactNode;
}

export interface InfiniteCanvasProps {
	nodes?: InfiniteCanvasNode[];
	links?: CanvasLink[];
	friction?: number;
	zoomSpeed?: number;
	minZoom?: number;
	maxZoom?: number;
	gridSnap?: boolean;
	gridSize?: number;
	minimap?: boolean;
	backdrop?: CanvasBackdrop;
	threadColor?: string;
	accentColor?: string;
	onNodeMove?: (id: string, at: Point) => void;
	strings?: Partial<CanvasStrings>;
	paused?: boolean;
	reducedMotion?: boolean;
	className?: string;
}

interface Hand {
	kind: "none" | "pan" | "card" | "pinch";
	card: Card | null;
	grip: Point;
	at: Point;
	start: Point;
	hasMoved: boolean;
	wasDrag: boolean;
	pressed: Node | null;
	trail: { x: number; y: number; time: number }[];
	fingers: Map<number, Point>;
	far: number;
}

const WORDS: CanvasStrings = {
	label: "Board",
	keys: "Arrow keys move the board, or the card that has the focus. Plus and minus zoom, 0 shows everything, Enter goes close to a card.",
	hint: "Click the board first, or hold Ctrl",
	closer: "Closer",
	farther: "Farther",
	all: "Show everything",
	linked: (titles) => `Linked to ${titles}`,
};
const NO_NODES: InfiniteCanvasNode[] = [];
const NO_LINKS: CanvasLink[] = [];
const HOME = 65536;
const FAR = [0.5, 0.34];
const BACK = 1.12;
const STRETCH = [0.7, 1.3];
const HURRY = [0.5, 2.5];
const PATIENCE = 20;
const CALM = 0.08;
const FIRST = { width: 1600, height: 1200 };
const EDGE = 44;
const TOUCHY = "input, textarea, select, button, a, summary, [contenteditable], [controls], [data-own]";
const WRITES = "[&_:is(input,textarea,[contenteditable])]:select-text";
const STRANDS = [
	{ stroke: "#14080266", strokeWidth: 2.6, transform: "translate(3 7)" },
	{ stroke: "var(--thread)", strokeWidth: 2.4 },
	{ stroke: "#ffffff47", strokeDasharray: "2.2 3.4", className: "in-data-far:hidden in-data-rough:invisible" },
];
const WAYS: Record<string, Point> = { ArrowLeft: { x: -1, y: 0 }, ArrowRight: { x: 1, y: 0 }, ArrowUp: { x: 0, y: -1 }, ArrowDown: { x: 0, y: 1 } };
const WALLS: Record<CanvasBackdrop, string> = {
	cork: "",
	dots: "bg-[radial-gradient(color-mix(in_oklab,currentColor_26%,transparent)_1px,transparent_1.5px)]",
	lines: "bg-[linear-gradient(color-mix(in_oklab,currentColor_12%,transparent)_1px,transparent_1px),linear-gradient(90deg,color-mix(in_oklab,currentColor_12%,transparent)_1px,transparent_1px)]",
	none: "hidden",
};
const useBeforePaint = typeof window === "undefined" ? useEffect : useLayoutEffect;
const newHand = (): Hand => ({ kind: "none", card: null, grip: { x: 0, y: 0 }, at: { x: 0, y: 0 }, start: { x: 0, y: 0 }, hasMoved: false, wasDrag: false, pressed: null, trail: [], fingers: new Map(), far: 1 });
const limit = (value: number, low: number, high: number, usual: number) => Math.min(high, Math.max(low, Number.isFinite(value) ? value : usual));
const push = (at: number, size: number) => (at < EDGE ? EDGE - at : at > size - EDGE ? size - EDGE - at : 0);
const spanOf = ([one, two]: Point[]) => ({ at: { x: (one.x + two.x) / 2, y: (one.y + two.y) / 2 }, far: Math.max(1, Math.hypot(two.x - one.x, two.y - one.y)) });

function scrollerFrom(start: Element | null | undefined, end: Element | null) {
	for (let node = start; node && node !== end; node = node.parentElement) {
		if (node.scrollHeight <= node.clientHeight + 1) continue;
		if (node === document.scrollingElement || /auto|scroll/.test(getComputedStyle(node).overflowY)) return node;
	}
	return null;
}

export default function InfiniteCanvas({
	nodes = NO_NODES,
	links = NO_LINKS,
	friction = 0.92,
	zoomSpeed = 1,
	minZoom = 0.25,
	maxZoom = 3,
	gridSnap = true,
	gridSize = 24,
	minimap = true,
	backdrop = "cork",
	threadColor = "#c2263a",
	accentColor = "#a855f7",
	onNodeMove,
	strings,
	paused = false,
	reducedMotion = false,
	className,
}: InfiniteCanvasProps) {
	const root = useRef<HTMLDivElement>(null);
	const wall = useRef<HTMLDivElement>(null);
	const frame = useRef<HTMLDivElement>(null);
	const world = useRef<HTMLDivElement>(null);
	const sheets = useRef<HTMLDivElement>(null);
	const strung = useRef<SVGSVGElement>(null);
	const threads = useRef<SVGGElement>(null);
	const pins = useRef<SVGGElement>(null);
	const map = useRef<SVGSVGElement>(null);
	const share = useRef<HTMLSpanElement>(null);
	const hint = useRef<HTMLDivElement>(null);
	const keys = useId();
	const board = useRef({ camera: newCamera(), cards: [] as Card[], threads: [] as Thread[], hand: newHand(), view: { width: 0, height: 0 }, slide: { x: 0, y: 0 }, drawn: { x: 0, y: 0, zoom: 1, aim: 1, calm: 0, age: 0, lag: 0, isRough: false }, level: 1, isOwn: false });
	const words = useMemo(() => ({ ...WORDS, ...strings }), [strings]);
	const { ties, friends } = useMemo(() => {
		const ends = new Map(nodes.map(({ id, title, x, y, width = WIDTH }) => [id, { name: title || id, x, y, wide: width }]));
		const known = new Map<string, { key: string; from: string; to: string; line: string }>();
		const linked = new Map<string, string[]>();
		for (const [from, to] of links) {
			const [one, other, key] = [ends.get(from), ends.get(to), JSON.stringify([from, to].sort())];
			if (!one || !other || one === other || known.has(key)) continue;
			known.set(key, { key, from, to, line: firstLine(one, other) });
			linked.set(from, [...(linked.get(from) ?? []), other.name]);
			linked.set(to, [...(linked.get(to) ?? []), one.name]);
		}
		return { ties: [...known.values()], friends: linked };
	}, [nodes, links]);
	const least = limit(minZoom, 0.02, 4, 0.25);
	const most = limit(maxZoom, least, 32, 3);
	const [first] = useState(() => firstView(boundsOf(nodes.map(({ x, y, width = WIDTH }) => ({ x, y, wide: width, high: width * GUESS, goal: null })), 0), Math.min(1, most), least));
	const ground = backdrop === "none" ? "" : "bg-inherit";
	const feel = { friction: limit(friction, 0.01, 0.999, 0.92), zoomSpeed: limit(zoomSpeed, 0.01, 20, 1), least, most, gridSnap, step: limit(gridSize, 2, 2000, 24), backdrop, isStill: paused || reducedMotion, onNodeMove };
	const live = useRef(feel);
	useBeforePaint(() => {
		live.current = feel;
	});

	const reach = (zoom: number) => Math.max(live.current.least, Math.min(live.current.most, zoom));
	const center = () => ({ x: board.current.view.width / 2, y: board.current.view.height / 2 });

	const middleAt = (drawn: number): Point => {
		const { x, y } = toWorld(board.current.camera, center());
		return { x: x * drawn, y: y * drawn };
	};

	const draw = (zoom: number, isRough: boolean) => {
		const { view, drawn, cards } = board.current;
		const { backdrop, step } = live.current;
		if (!root.current || !wall.current) return;
		Object.assign(drawn, middleAt(zoom), { zoom, age: 0, lag: 0, isRough });
		root.current.toggleAttribute("data-rough", isRough);
		for (const card of cards) showCard(card, zoom);
		strung.current?.firstElementChild?.setAttribute("transform", `scale(${zoom.toFixed(6)})`);
		Object.assign(wall.current.style, wallAt(backdrop === "cork" ? GRAINS : [step], drawn, view, zoom));
		const was = Number(root.current.dataset.far ?? 0);
		const far = FAR.filter((edge, i) => zoom < edge * (was > i ? BACK : 1)).length;
		if (far === was) return;
		if (far > 0) root.current.dataset.far = `${far}`;
		else delete root.current.dataset.far;
	};

	const showCamera = (isSudden = false) => {
		const { camera, view, slide, drawn } = board.current;
		const { x, y, zoom } = camera;
		if (!world.current || !strung.current) return;
		const aim = camera.goal?.zoom ?? camera.zoomGoal;
		const isArriving = drawn.calm > CALM && Math.abs(zoom / aim - 1) < 0.02;
		const middle = middleAt(drawn.zoom);
		const isOff = Math.abs(middle.x - drawn.x) > view.width * REACH || Math.abs(middle.y - drawn.y) > view.height * REACH;
		const [low, high] = drawn.age < drawn.lag * PATIENCE ? HURRY : STRETCH;
		const isLate = zoom < drawn.zoom * low || zoom > drawn.zoom * high;
		const isWhole = isArriving || isSudden || live.current.isStill;
		const next = isArriving ? aim : isWhole || isOff || isLate ? zoom : drawn.zoom;
		if (isSudden || isOff || next !== drawn.zoom || (isWhole && drawn.isRough)) draw(next, !isWhole);
		const stretch = zoom / drawn.zoom;
		const place = (at: number) => (stretch === 1 ? Math.round(at * devicePixelRatio) / devicePixelRatio : at).toFixed(4);
		world.current.style.transform = `translate3d(${place(slide.x + x)}px,${place(slide.y + y)}px,1px) scale(${stretch.toFixed(6)})`;
		for (const { style } of [world.current, strung.current]) style.willChange = stretch === 1 ? "" : "transform";
		if (map.current) showView(map.current, camera, view);
		const text = `${Math.round(zoom * 100)}%`;
		if (share.current && share.current.textContent !== text) share.current.textContent = text;
	};

	const goHome = () => {
		frame.current?.scrollTo({ left: HOME, top: HOME, behavior: "instant" });
		board.current.slide = { x: 0, y: 0 };
		showCamera();
	};

	const sizeUp = () => {
		const { cards } = board.current;
		const sizes = cards.map(({ node }) => node.offsetHeight);
		for (const [i, high] of sizes.entries()) {
			if (high === cards[i].high) continue;
			cards[i].high = high;
			showSpot(cards[i]);
		}
	};

	const allOf = () => {
		const { view, cards } = board.current;
		return showBox(boundsOf(cards, 0), view, Math.min(1, live.current.most), live.current.least);
	};

	const measure = (isGliding: boolean) => {
		const { camera, view, isOwn } = board.current;
		const [width, height] = [root.current?.clientWidth ?? 0, root.current?.clientHeight ?? 0];
		if (!width || !height) return;
		sizeUp();
		goHome();
		board.current.view = { width, height };
		if (isOwn) {
			const shift = <T extends Point>(at: T) => ({ ...at, x: at.x + (width - view.width) / 2, y: at.y + (height - view.height) / 2 });
			Object.assign(camera, shift(camera), { anchor: shift(camera.anchor), goal: camera.goal && shift(camera.goal) });
			return;
		}
		const all = allOf();
		Object.assign(camera, { vx: 0, vy: 0 }, isGliding && view.width > 0 ? { goal: all } : { ...all, zoomGoal: all.zoom, goal: null });
	};

	const loop = useAnimationLoop({
		target: root,
		halted: false,
		haltOffscreen: true,
		onResize: () => {
			measure(board.current.camera.goal !== null);
			showCamera(true);
		},
		onFrame: ({ dt }) => {
			const { camera, cards, threads, hand, view, drawn } = board.current;
			const { isStill } = live.current;
			if (isStill) {
				if (camera.goal) Object.assign(camera, { ...camera.goal, zoomGoal: camera.goal.zoom, goal: null });
				else if (camera.zoom !== camera.zoomGoal) zoomAround(camera, camera.anchor, camera.zoomGoal);
				Object.assign(camera, { vx: 0, vy: 0 });
			}
			let isBusy = move(camera, dt, live.current.friction, hand.kind !== "none");
			const aim = camera.goal?.zoom ?? camera.zoomGoal;
			Object.assign(drawn, { aim, calm: aim === drawn.aim ? drawn.calm + dt : 0, age: drawn.age + dt, lag: Math.max(drawn.lag, dt) });
			const held = hand.kind === "card" && hand.hasMoved ? hand.card : null;
			if (held && !isStill) Object.assign(camera, { x: camera.x + push(hand.at.x, view.width) * 9 * dt, y: camera.y + push(hand.at.y, view.height) * 9 * dt });
			const moved = new Set<Card>();
			for (const card of cards) {
				if (card !== held && isAtRest(card)) continue;
				const isMoving = moveCard(card, dt, card === held, isStill);
				if (card === held) holdAt(card, hand.grip, toWorld(camera, hand.at));
				showCard(card, drawn.zoom);
				showPin(card);
				showSpot(card);
				moved.add(card);
				isBusy = isMoving || isBusy;
			}
			for (const thread of threads) {
				if (!thread.isLoose && !moved.has(thread.from) && !moved.has(thread.to)) continue;
				isBusy = hang(thread, dt, isStill) || isBusy;
				showThread(thread);
				showLine(thread);
			}
			if (map.current && moved.size > 0) showBounds(map.current, cards);
			showCamera();
			if (!isBusy && drawn.zoom === camera.zoom && !drawn.isRough) return false;
		},
	});

	useBeforePaint(() => {
		const now = board.current;
		const [nodeList, pinList, strandList] = [sheets, pins, threads].map((group) => group.current?.children);
		if (!nodeList || !pinList || !strandList) return;
		const [mapLines, mapSpots] = map.current?.children ?? [];
		const past = new Map(now.cards.map((card) => [card.id, card]));
		now.cards = nodes.map(({ id, x, y, width = WIDTH }, i) => {
			const parts = { node: nodeList[i] as HTMLElement, pin: pinList[i] as Element, spot: mapSpots?.children[i] };
			const card = past.get(id);
			if (!card) return newCard(id, { x, y }, width, parts);
			ask(card, { x, y });
			return Object.assign(card, parts, { wide: width });
		});
		const ends = new Map(now.cards.map((card) => [card.id, card]));
		const old = new Map(now.threads.map((thread) => [thread.key, thread]));
		now.threads = ties.flatMap((tie, i) => {
			const [from, to, known] = [ends.get(tie.from), ends.get(tie.to), old.get(tie.key)];
			if (!from || !to) return [];
			const parts = { key: tie.key, from, to, strands: Array.from(strandList, (strand) => strand.children[i]), line: mapLines?.children[i] };
			if (!known) return [newThread(from, to, parts)];
			if (from.goal || to.goal) fit(Object.assign(known, parts));
			return [Object.assign(known, parts)];
		});
		if (now.hand.card && !now.cards.includes(now.hand.card)) Object.assign(now.hand, { kind: "none", card: null });
		measure(past.size > 0);
		const zoom = now.camera.goal?.zoom ?? now.camera.zoomGoal;
		if (now.isOwn && zoom !== reach(zoom)) Object.assign(now.camera, { anchor: center(), zoomGoal: reach(zoom), goal: null });
		for (const card of now.cards) {
			showPin(card);
			showSpot(card);
		}
		for (const thread of now.threads) {
			showThread(thread);
			showLine(thread);
		}
		if (map.current) showBounds(map.current, now.cards);
		Object.assign(world.current?.style ?? {}, { left: `${HOME}px`, top: `${HOME}px` });
		showCamera(true);
		loop.start();
	}, [nodes, ties, minimap, backdrop, gridSize, feel.least, feel.most]);

	const placeOf = (event: { clientX: number; clientY: number }): Point => {
		const { left = 0, top = 0, width = 0 } = root.current?.getBoundingClientRect() ?? {};
		const scale = width / (root.current?.offsetWidth ?? 0) || 1;
		return { x: (event.clientX - left) / scale, y: (event.clientY - top) / scale };
	};

	const go = (goal: { x: number; y: number; zoom: number }, isOwn = true) => {
		goHome();
		board.current.isOwn = isOwn;
		Object.assign(board.current.camera, { goal, vx: 0, vy: 0 });
		loop.start();
	};

	const showAll = () => {
		sizeUp();
		go(allOf(), false);
	};

	const visit = (card: Card, zoom: number) => {
		const { width, height } = board.current.view;
		const close = reach(Math.min(zoom, (width - 16) / card.wide, (height - 16) / Math.max(1, card.high)));
		const at = card.goal ?? card;
		go({ x: width / 2 - (at.x + card.wide / 2) * close, y: height / 2 - (at.y + card.high / 2) * close, zoom: close });
	};

	const zoomBy = (by: number, anchor: Point) => {
		const { camera } = board.current;
		goHome();
		board.current.isOwn = true;
		Object.assign(camera, { anchor, zoomGoal: reach((camera.goal?.zoom ?? camera.zoomGoal) * by), goal: null });
		loop.start();
	};

	const send = (card: Card, goal: Point) => {
		board.current.isOwn = true;
		Object.assign(card, { goal, told: [...card.told.slice(-30), goal] });
		for (const thread of board.current.threads) if (thread.from === card || thread.to === card) fit(thread);
		live.current.onNodeMove?.(card.id, goal);
		loop.start();
	};

	const putDown = (card: Card) => {
		const { gridSnap: isSnapping, step } = live.current;
		send(card, isSnapping ? { x: Math.round(card.x / step) * step, y: Math.round(card.y / step) * step } : { x: card.x, y: card.y });
	};

	const regrip = (time: number) => {
		const { hand, camera } = board.current;
		const fingers = [...hand.fingers.values()];
		if (hand.kind === "card" && hand.card && hand.hasMoved) putDown(hand.card);
		Object.assign(camera, { goal: null, zoomGoal: camera.zoom, vx: 0, vy: 0 });
		Object.assign(hand, { card: null, hasMoved: true }, fingers.length > 1 ? { kind: "pinch", ...spanOf(fingers) } : { kind: "pan", at: fingers[0], trail: [{ ...fingers[0], time }] });
	};

	const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
		const { hand, camera, cards } = board.current;
		const target = event.target as Element;
		if (event.button !== 0 || target.closest(TOUCHY)) return;
		if (event.pointerType !== "mouse" && scrollerFrom(target, root.current)) return;
		const at = placeOf(event);
		if (event.isPrimary && hand.fingers.size > 0) {
			if (hand.card && hand.hasMoved) putDown(hand.card);
			hand.fingers.clear();
		}
		target.setPointerCapture(event.pointerId);
		hand.fingers.set(event.pointerId, at);
		if (hand.fingers.size > 1) {
			regrip(event.timeStamp);
			return;
		}
		goHome();
		sizeUp();
		const card = cards.find(({ node }) => node.contains(target)) ?? null;
		Object.assign(camera, { goal: null, zoomGoal: camera.zoom, vx: 0, vy: 0 });
		Object.assign(hand, { kind: card ? "card" : "pan", card, grip: card ? gripOf(card, toWorld(camera, at)) : hand.grip, at, start: at, hasMoved: false, trail: [{ ...at, time: event.timeStamp }] });
		event.currentTarget.dataset.hand = hand.kind;
	};

	const onPointerEnd = (event: PointerEvent<HTMLDivElement>) => {
		const { hand, camera } = board.current;
		if (!hand.fingers.delete(event.pointerId)) return;
		if (hand.fingers.size > 0) {
			regrip(event.timeStamp);
			return;
		}
		const { kind, card, hasMoved } = hand;
		const isDone = event.type === "pointerup";
		Object.assign(hand, { kind: "none", card: null, wasDrag: hasMoved });
		delete event.currentTarget.dataset.hand;
		if (card && hasMoved) putDown(card);
		else if (card && isDone && root.current?.hasAttribute("data-far")) visit(card, 1);
		else if (kind === "pan" && hasMoved && isDone && !live.current.isStill) {
			const [first, last] = [hand.trail.find((step) => event.timeStamp - step.time < 90), hand.trail.at(-1)];
			const long = first && last ? (last.time - first.time) / 1000 : 0;
			if (first && last && long > 0.008) Object.assign(camera, { vx: (last.x - first.x) / long, vy: (last.y - first.y) / long });
		}
		loop.start();
	};

	const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
		const { hand, camera } = board.current;
		if (!hand.fingers.has(event.pointerId)) return;
		if (event.pointerType === "mouse" && event.buttons === 0) {
			onPointerEnd(event);
			return;
		}
		if (!(event.target as Element).hasPointerCapture(event.pointerId)) event.currentTarget.setPointerCapture(event.pointerId);
		const at = placeOf(event);
		hand.fingers.set(event.pointerId, at);
		if (hand.kind === "none") return;
		if (hand.kind === "pinch") {
			const { at: middle, far } = spanOf([...hand.fingers.values()]);
			Object.assign(camera, { x: camera.x + middle.x - hand.at.x, y: camera.y + middle.y - hand.at.y });
			zoomAround(camera, middle, reach((camera.zoom * far) / hand.far));
			camera.zoomGoal = camera.zoom;
			Object.assign(hand, { at: middle, far });
			loop.start();
			return;
		}
		if (!hand.hasMoved && Math.hypot(at.x - hand.start.x, at.y - hand.start.y) < (event.pointerType === "mouse" ? 4 : 9)) return;
		const { card } = hand;
		const way = { x: at.x - hand.at.x, y: at.y - hand.at.y };
		if (card && !hand.hasMoved) {
			card.node.style.zIndex = `${++board.current.level}`;
			Object.assign(card, { goal: null, vx: 0, vy: 0 });
		}
		board.current.isOwn = true;
		Object.assign(hand, { at, hasMoved: true, trail: [...hand.trail.slice(-11), { ...at, time: event.timeStamp }] });
		if (!card) Object.assign(camera, { x: camera.x + way.x, y: camera.y + way.y });
		else if (!live.current.isStill) drag(card, hand.grip, { x: way.x / camera.zoom, y: way.y / camera.zoom });
		loop.start();
	};

	const follow = (card: Card) => {
		const { camera, view } = board.current;
		const from = camera.goal ?? camera;
		const at = card.goal ?? card;
		const missing = (start: number, size: number, room: number) => {
			const edge = Math.max(0, Math.min(16, (room - size) / 2));
			return Math.max(edge - start, Math.min(0, room - edge - size - start));
		};
		const x = missing(at.x * from.zoom + from.x, card.wide * from.zoom, view.width);
		const y = missing(at.y * from.zoom + from.y, card.high * from.zoom, view.height);
		if (x !== 0 || y !== 0) go({ x: from.x + x, y: from.y + y, zoom: from.zoom });
	};

	const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
		const { camera, cards, hand } = board.current;
		const target = event.target as Element;
		hand.pressed = null;
		if (event.ctrlKey || event.metaKey || event.altKey || target.closest(TOUCHY)) return;
		const [way, card] = [WAYS[event.key], cards.find(({ node }) => node === target)];
		if (way && card) {
			const step = (live.current.gridSnap ? live.current.step : 8) * (event.shiftKey ? 4 : 1);
			const from = card.goal ?? card;
			card.loose -= way.x * 3;
			send(card, { x: from.x + way.x * step, y: from.y + way.y * step });
			follow(card);
		} else if (way) {
			const from = camera.goal ?? camera;
			go({ x: from.x - way.x * 96, y: from.y - way.y * 96, zoom: from.zoom });
		} else if (event.key === "+" || event.key === "=") zoomBy(1.25, center());
		else if (event.key === "-" || event.key === "_") zoomBy(0.8, center());
		else if (event.key === "0" || event.key === "Home") showAll();
		else if (event.key === "Enter" && card) visit(card, 1);
		else return;
		event.preventDefault();
	};

	const onFocus = (event: FocusEvent<HTMLDivElement>) => {
		const { camera, view, cards, hand } = board.current;
		const isPressed = event.target.contains(hand.pressed);
		const card = cards.find(({ node }) => node.contains(event.target));
		hand.pressed = null;
		if (!card || isPressed || !event.target.matches(":focus-visible")) return;
		const { x, y, zoom } = camera.goal ?? camera;
		const at = card.goal ?? card;
		const [left, top] = [at.x * zoom + x, at.y * zoom + y];
		const isInView = left > 0 && top > 0 && left + card.wide * zoom < view.width && top + card.high * zoom < view.height;
		if (!isInView || zoom < FAR[0] * BACK) visit(card, Math.max(zoom, 0.8));
	};

	const onScroll = () => {
		const { camera, slide } = board.current;
		const { clientWidth = 0, scrollLeft = HOME, scrollTop = HOME } = frame.current ?? {};
		const now = { x: scrollLeft - HOME, y: scrollTop - HOME };
		if (!clientWidth || Math.hypot(now.x - slide.x, now.y - slide.y) < 1) return;
		if (camera.goal) {
			goHome();
			return;
		}
		Object.assign(board.current, { slide: now, isOwn: true });
		Object.assign(camera, { x: camera.x + slide.x - now.x, y: camera.y + slide.y - now.y, zoomGoal: camera.zoom, vx: 0, vy: 0 });
		showCamera();
	};

	const onClickCapture = (event: MouseEvent<HTMLDivElement>) => {
		const { hand } = board.current;
		hand.pressed = null;
		if (!hand.wasDrag || event.detail === 0) return;
		event.preventDefault();
		event.stopPropagation();
	};

	const onDoubleClick = (event: MouseEvent<HTMLDivElement>) => {
		const target = event.target as Element;
		if (!target.closest(TOUCHY) && !sheets.current?.contains(target)) showAll();
	};

	const onDragStart = (event: DragEvent<HTMLDivElement>) => {
		if (!(event.target as Element).closest?.(TOUCHY)) event.preventDefault();
	};

	const onContextMenu = (event: MouseEvent<HTMLDivElement>) => {
		const isFinger = (event.nativeEvent as globalThis.PointerEvent).pointerType === "touch";
		if (isFinger && !(event.target as Element).closest(TOUCHY)) event.preventDefault();
	};

	const onWheel = useRef<(event: WheelEvent) => void>(() => {});
	useBeforePaint(() => {
		onWheel.current = (event) => {
			const box = root.current;
			if (!box) return;
			const isPinch = event.ctrlKey || event.metaKey;
			if (!isPinch && scrollerFrom(event.target as Element, box)) return;
			if (!isPinch && !box.contains(document.activeElement) && scrollerFrom(box.parentElement, null)) {
				if (hint.current?.getAnimations().length === 0) hint.current.animate([{ opacity: 0 }, { opacity: 1, offset: 0.12 }, { opacity: 1, offset: 0.8 }, { opacity: 0 }], 1800);
				return;
			}
			event.preventDefault();
			const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? innerHeight : 1;
			zoomBy(Math.exp(-event.deltaY * unit * (isPinch && Math.abs(event.deltaY) < 40 ? 0.01 : 0.0014) * live.current.zoomSpeed), placeOf(event));
		};
	});
	useEffect(() => {
		const fitPaper = () => {
			sizeUp();
			const fit = firstView(boundsOf(board.current.cards, 0), Math.min(1, live.current.most), live.current.least, board.current.drawn.zoom);
			for (const [name, value] of Object.entries(fit)) world.current?.style.setProperty(name, value);
		};
		addEventListener("beforeprint", fitPaper);
		return () => removeEventListener("beforeprint", fitPaper);
	}, []);
	useEffect(() => {
		const box = root.current;
		const spin = (event: WheelEvent) => onWheel.current(event);
		box?.addEventListener("wheel", spin, { passive: false });
		return () => box?.removeEventListener("wheel", spin);
	}, []);

	return (
		<div
			ref={root}
			role="group"
			aria-label={words.label}
			aria-describedby={keys}
			tabIndex={0}
			style={{ "--thread": threadColor, "--accent": accentColor } as CSSProperties}
			onPointerDownCapture={(event) => {
				Object.assign(board.current.hand, { wasDrag: false, pressed: event.target });
			}}
			onPointerDown={onPointerDown}
			onPointerMove={onPointerMove}
			onPointerUp={onPointerEnd}
			onPointerCancel={onPointerEnd}
			onLostPointerCapture={onPointerEnd}
			onClickCapture={onClickCapture}
			onKeyDown={onKeyDown}
			onFocus={onFocus}
			onDoubleClick={onDoubleClick}
			onDragStart={onDragStart}
			onContextMenu={onContextMenu}
			className={cn(
				"relative isolate h-full w-full cursor-grab touch-none overflow-clip [container-type:size] print:max-h-[80vh] outline-(--accent) select-none focus-visible:outline-2 focus-visible:-outline-offset-2 data-hand:cursor-grabbing",
				"[--ink:#2a2420] [--panel:#f7f1e4] [--paper:#fbf6ea] dark:[--panel:#201a17] dark:[--paper:#e2dac7]",
				backdrop === "cork" ? "bg-[#c99f70] text-[#2a2420] dark:bg-[#402c1e] dark:text-[#efe6d6]" : "bg-[#ebe8e1] text-[#2a2420] dark:bg-[#17171b] dark:text-[#e9e6df]",
				WRITES,
				className,
			)}
		>
			<div ref={frame} onScroll={onScroll} className={cn("absolute inset-0 overflow-hidden scroll-auto [direction:ltr]", ground)}>
				<div aria-hidden className="absolute top-0 left-0" style={{ width: `calc(100% + ${HOME * 2}px)`, height: `calc(100% + ${HOME * 2}px)` }} />
				<div ref={world} className={cn("absolute top-0 left-0 transform-gpu print:[transform:var(--shown)]! [--spacing:4px] [&:dir(rtl)]:[direction:rtl]", ground)} style={{ ...first, transform: "var(--shown)" } as CSSProperties}>
					<div ref={wall} aria-hidden className={cn("pointer-events-none absolute print:hidden", ground, WALLS[backdrop])} style={{ ...wallAt(backdrop === "cork" ? GRAINS : [feel.step], { x: 0, y: 0 }, FIRST, 1), ...(backdrop === "cork" ? { backgroundImage: CORK } : {}) }} />
					<div ref={sheets} className="absolute top-0 left-0 isolate">
						{nodes.map(({ id, x, y, width = WIDTH, title, tone, isBare, content }) => (
							<div
								key={id}
								role="group"
								aria-label={title}
								tabIndex={0}
								className="absolute top-0 left-0 rounded-[3px] outline-offset-4 outline-(--accent) focus-visible:outline-3"
								style={{ width, transformOrigin: `50% ${PIN}px`, transform: `translate(${x}px,${y}px) rotate(${tiltOf(id).toFixed(3)}deg)`, ...(tone ? { "--paper": tone } : {}) } as CSSProperties}
							>
								<span aria-hidden className="pointer-events-none absolute top-3 -bottom-1.5" style={{ left: -width - 35, width: width - 10, boxShadow: `${width + 40}px 0 14px ${isBare ? "#14080266" : "#14080299"}` }} />
								<div className={cn("relative forced-colors:outline-1", title && "in-data-far:pointer-events-none", !isBare && "scheme-light rounded-[3px] bg-(--paper) before:absolute before:inset-x-[3px] before:top-0 before:h-px before:bg-[#fff9] px-4 pt-7 pb-4 text-[13px] leading-relaxed text-(--ink)")}>
									{content}
								</div>
								{friends.has(id) ? <span className="sr-only">{words.linked(friends.get(id)?.join(", ") ?? "")}</span> : null}
								{title ? (
									<span aria-hidden className="pointer-events-none absolute inset-0 hidden items-center justify-center text-center print:hidden! text-[30px] leading-[1.16] font-semibold [overflow-wrap:anywhere] text-(--ink) in-data-far:flex in-data-[far='2']:text-[44px]">
										<span className={cn("px-1", !isBare && "w-full bg-(--paper)")}>
											<span className="rounded-[2px] bg-(--paper) box-decoration-clone px-1.5">{title}</span>
										</span>
									</span>
								) : null}
							</div>
						))}
					</div>
					<svg ref={strung} aria-hidden className="pointer-events-none absolute top-0 left-0 size-px transform-gpu overflow-visible" fill="none" strokeLinecap="round">
						<g>
							<g ref={threads}>
								{STRANDS.map((look) => (
									<g key={look.stroke} {...look}>
										{ties.map(({ key, line }) => (
											<path key={key} d={line} />
										))}
									</g>
								))}
							</g>
							<g ref={pins}>
								{nodes.map(({ id, x, y, width = WIDTH }) => {
									const at = pinOf({ x, y, wide: width });
									return (
										<g key={id}>
											{HEAD.map(({ dx, dy, look }) => (
												<ellipse key={look.rx} cx={at.x + dx} cy={at.y + dy} {...look} />
											))}
										</g>
									);
								})}
							</g>
						</g>
					</svg>
				</div>
			</div>
			<div aria-hidden className="pointer-events-none absolute inset-0 bg-(image:--day) dark:bg-(image:--night) print:hidden" style={{ "--day": DAY, "--night": NIGHT } as CSSProperties} />
			{minimap ? (
				<CanvasMap
					map={map}
					share={share}
					nodes={nodes}
					links={ties}
					words={words}
					onJump={(at) => {
						const { camera, view } = board.current;
						const zoom = camera.goal?.zoom ?? camera.zoom;
						go({ x: view.width / 2 - at.x * zoom, y: view.height / 2 - at.y * zoom, zoom });
					}}
					onZoom={(by) => zoomBy(by, center())}
					onAll={showAll}
				/>
			) : null}
			<div ref={hint} aria-hidden className="pointer-events-none absolute top-1/2 left-1/2 w-max max-w-[calc(100%-1rem)] -translate-1/2 opacity-0 print:hidden">
				<Plate className="px-4 py-2 text-center text-sm text-balance">{words.hint}</Plate>
			</div>
			<p id={keys} className="sr-only">
				{words.keys}
			</p>
		</div>
	);
}
