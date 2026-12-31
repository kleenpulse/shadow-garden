import { cutOf, seeded } from "./diff-shards";

interface Place {
	x: number;
	y: number;
	w: number;
	h: number;
	node: HTMLElement;
}

interface Scene {
	top: number;
	places: Map<string, Place>;
}

export interface Before {
	length: number;
	slides: number[];
	tops: Map<HTMLElement, number>;
	scenes: Map<HTMLElement, Scene>;
}

export interface Spring {
	easing: string;
	duration: number;
}

export function springOf(stiffness: number, damping: number): Spring {
	const pace = Math.sqrt(stiffness);
	const ratio = damping / (2 * pace);
	const drag = ratio * pace;
	const swing = Math.sqrt(Math.abs(drag * drag - stiffness));
	const left = (t: number) => {
		if (swing < 0.01) return Math.exp(-drag * t) * (1 + drag * t);
		if (ratio < 1) return Math.exp(-drag * t) * (Math.cos(swing * t) + (drag / swing) * Math.sin(swing * t));
		const [slow, fast] = [swing - drag, -swing - drag];
		return (fast * Math.exp(slow * t) - slow * Math.exp(fast * t)) / (fast - slow);
	};
	const seconds = Math.min(3, 6 / (ratio < 1 ? drag : drag - swing));
	if (!CSS.supports("animation-timing-function", "linear(0, 1)")) return { easing: "cubic-bezier(0.22, 1, 0.36, 1)", duration: seconds * 1000 };
	const count = Math.ceil(seconds * 50);
	const end = 1 - left(seconds);
	const steps = Array.from({ length: count + 1 }, (_, i) => Number(((1 - left((i / count) * seconds)) / end).toFixed(4)));
	return { easing: `linear(${steps.join(",")})`, duration: seconds * 1000 };
}

const COLUMNS = ["whole", "old", "new"];
const columnOf = (node: HTMLElement) => node.closest<HTMLElement>("[data-port]")?.dataset.port ?? "";
let scale = 1;
const boxOf = (node: Element | Range) => {
	const { left, top, width, height } = node.getBoundingClientRect();
	return new DOMRect(left / scale, top / scale, width / scale, height / scale);
};
const slidesOf = (root: HTMLElement) => [...root.querySelectorAll<HTMLElement>("[data-slide]")];
const leftOf = (node: HTMLElement) => boxOf(node).left;
const windowHigh = () => innerHeight / scale;
const isSeen = (top: number, height: number) => top < windowHigh() && top + height > 0;
const within = (way: number) => Math.max(-windowHigh(), Math.min(windowHigh(), way));

function frameOf(root: HTMLElement) {
	const seen = root.getBoundingClientRect().width / root.offsetWidth;
	scale = Math.abs(seen - 1) > 0.01 && Number.isFinite(seen) && seen > 0 ? seen : 1;
	const { top, height } = boxOf(root);
	const { paddingBottom, marginBottom } = getComputedStyle(root);
	const [pad, margin] = [Number.parseFloat(paddingBottom), Number.parseFloat(marginBottom)];
	const floor = Math.max(...Array.from(root.children, (child) => (child.hasAttribute("inert") ? top : boxOf(child).bottom)));
	return { top, height, pad, margin, length: floor - top + pad + margin };
}

function sceneOf(body: HTMLElement): Scene {
	const { left, top, height } = boxOf(body);
	const places: Scene["places"] = new Map();
	if (height < 1) return { top, places };
	for (const node of body.querySelectorAll<HTMLElement>("[data-fly]")) {
		const box = boxOf(node);
		places.set(`${columnOf(node)}/${node.dataset.fly}`, { x: box.left - left, y: box.top - top, w: box.width, h: box.height, node });
	}
	return { top, places };
}

export function remember(root: HTMLElement, bodies: HTMLElement[], past: Before | null): Before {
	const { top, height, length } = frameOf(root);
	const topOf = (section: HTMLElement) => [section, boxOf(section).top - top] as const;
	const before = past ?? { length, slides: slidesOf(root).map(leftOf), tops: new Map([...root.querySelectorAll<HTMLElement>("[data-hunk]")].map(topOf)), scenes: new Map() };
	for (const body of bodies) if (!before.scenes.has(body)) before.scenes.set(body, sceneOf(body));
	if (!past) root.style.minHeight = `${height}px`;
	return before;
}

const flights = new WeakMap<HTMLElement, Animation[]>();

export function land(node: HTMLElement) {
	for (const flight of flights.get(node) ?? []) flight.cancel();
	flights.delete(node);
	if (node.dataset.body === undefined) return;
	for (const box of [node, ...node.querySelectorAll<HTMLElement>("[data-port]")]) box.removeAttribute("style");
}

function launch(node: HTMLElement, running: Animation[]) {
	flights.set(node, running);
	Promise.allSettled(running.map((flight) => flight.finished)).then(() => {
		if (flights.get(node) === running) land(node);
	});
}

export function play(root: HTMLElement, before: Before, spring: Spring, time: number) {
	const { top, pad, margin, length } = frameOf(root);
	const moves = [...before.tops].filter(([section]) => section.isConnected).map(([section, was]) => ({ section, was, box: boxOf(section) }));
	const scenes = [...before.scenes].filter(([body]) => body.isConnected).map(([body, was]) => ({ body, was, now: sceneOf(body) }));
	const running: Animation[] = [];
	for (const { section, was, box } of moves) {
		const way = was - (box.top - top);
		if (Math.abs(way) < 0.5 || !(isSeen(box.top, box.height) || isSeen(box.top + way, box.height))) continue;
		running.push(section.animate([{ transform: `translateY(${within(way)}px)` }, { transform: "none" }], spring));
	}
	for (const [i, node] of slidesOf(root).entries()) {
		const way = before.slides[i] - leftOf(node);
		if (Math.abs(way) < 0.5) continue;
		const slow = Number(node.dataset.slide);
		const pace = { duration: time * slow, easing: slow > 1 ? "ease-in-out" : "ease-out" };
		running.push(node.animate([{ transform: `translateX(${way}px)` }, { transform: "none" }], pace));
		for (const line of node.children) running.push(line.animate([{ transform: `translateX(${-way}px)` }, { transform: "none" }], pace));
	}
	const less = before.length - length;
	if (less > 0.5) running.push(root.animate([{ paddingBottom: `${pad + less}px` }, { paddingBottom: `${pad}px` }], spring));
	if (less < -0.5) running.push(root.animate([{ marginBottom: `${margin + less}px` }, { marginBottom: `${margin}px` }], spring));
	root.style.minHeight = "";
	launch(root, running);
	for (const { body, was, now } of scenes) {
		body.style.overflowX = "clip";
		launch(body, fly(was, now, spring, time));
	}
}

function fly(was: Scene, now: Scene, spring: Spring, time: number) {
	const running: Animation[] = [];
	for (const [name, { node, x, y, w, h }] of now.places) {
		const [column, piece] = [name.slice(0, name.indexOf("/")), name.slice(name.indexOf("/") + 1)];
		const from = [column, ...COLUMNS].flatMap((one) => was.places.get(`${one}/${piece}`) ?? [])[0];
		if (!isSeen(now.top + y, h) && !(from && isSeen(was.top + from.y, from.h))) continue;
		if (piece === "port" && from?.node !== node) {
			node.style.overflow = "visible";
			continue;
		}
		if (piece === "port") {
			const high = Math.max(h, from?.h ?? 0);
			Object.assign(node.style, { overflow: "hidden", height: `${high}px`, marginBottom: `calc(${h - high}px - var(--unit) * 12)` });
			continue;
		}
		if (!from) {
			running.push(node.animate([{ opacity: 0, transform: "translateY(10px)" }, { opacity: 1, transform: "none" }], { duration: time, easing: "ease-out" }));
			continue;
		}
		const [dx, dy] = [from.x - x, within(from.y - y)];
		const [sx, sy] = [Math.min(4, from.w / w), Math.min(4, from.h / h)];
		const isBox = !piece.startsWith("run");
		if (piece === "bed" && column === "new" && from.node !== node) running.push(node.animate([{ opacity: 0 }, { opacity: 1 }], { duration: spring.duration, easing: "ease-in" }));
		const isStill = Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5 && (!isBox || (Math.abs(sx - 1) < 0.002 && Math.abs(sy - 1) < 0.002));
		if (!isStill) running.push(node.animate([{ transform: `translate(${dx}px, ${dy}px)${isBox ? ` scale(${sx}, ${sy})` : ""}` }, { transform: "none" }], spring));
	}
	return running;
}

const GRAVITY = 2600;
const between = (random: () => number, low: number, high: number) => low + random() * (high - low);

interface Word {
	text: string;
	ink: string;
	x: number;
	y: number;
	high: number;
	letter: number;
}

interface Plan {
	name: string;
	font: string;
	color: string;
	box: DOMRect;
	words: Word[];
	left: number;
	right: number;
	top: number;
	bottom: number;
}

interface Piece {
	node: HTMLElement;
	push: number;
	wait: number;
}

function wordsIn(stone: HTMLElement, box: DOMRect) {
	const words: Word[] = [];
	const range = document.createRange();
	for (const row of stone.querySelectorAll<HTMLElement>("[data-row]")) {
		const line = boxOf(row);
		if (!isSeen(line.top, line.height)) continue;
		const fade = Number(getComputedStyle(row.parentElement ?? row).opacity);
		const walk = document.createTreeWalker(row, NodeFilter.SHOW_TEXT);
		while (walk.nextNode()) {
			const [text, parent] = [(walk.currentNode.nodeValue ?? "").replaceAll("\t", "    "), walk.currentNode.parentElement ?? row];
			if (!text.trim() || parent.closest(".sr-only")) continue;
			range.selectNode(walk.currentNode);
			const [place, { color, opacity }] = [boxOf(range), getComputedStyle(parent)];
			words.push({ text, ink: `color:${color};opacity:${fade * Number(opacity)}`, x: place.left - box.left, y: place.top - box.top, high: place.height, letter: place.width / text.length });
		}
	}
	return words;
}

function planOf(stone: HTMLElement): Plan[] {
	const glaze = stone.querySelector("[data-glaze] > span");
	if (!glaze) return [];
	const [box, port] = [boxOf(glaze), stone.closest("[data-port]")];
	const view = port ? boxOf(port) : box;
	const [left, right] = [Math.max(box.left, view.left) - box.left, Math.min(box.right, view.right) - box.left];
	const [top, bottom] = [Math.max(box.top, 0) - box.top, Math.min(box.bottom, windowHigh()) - box.top];
	if (bottom - top < 8 || right - left < 8) return [];
	return [{ name: stone.dataset.stone ?? "", font: getComputedStyle(stone).font, color: getComputedStyle(glaze).color, box, words: wordsIn(stone, box), left, right, top, bottom }];
}

function acrossAt(edge: number[][], y: number) {
	const hits = edge.flatMap(([ax, ay], i) => {
		const [bx, by] = edge[(i + 1) % edge.length];
		return ay < y === by < y ? [] : [ax + ((bx - ax) * (y - ay)) / (by - ay)];
	});
	return [Math.min(...hits), Math.max(...hits)];
}

const SVG = "http://www.w3.org/2000/svg";

function splinterOf(edge: number[][], { box, color, font, words }: Plan, frame: DOMRect) {
	const [xs, ys] = [edge.map(([x]) => x), edge.map(([, y]) => y)];
	const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
	const [node, svg, shape] = [document.createElement("div"), document.createElementNS(SVG, "svg"), document.createElementNS(SVG, "polygon")];
	node.style.cssText = `position:absolute;font:${font};white-space:pre;left:${box.left - frame.left + x0}px;top:${box.top - frame.top + y0}px;width:${x1 - x0}px;height:${y1 - y0}px`;
	svg.style.cssText = "position:absolute;width:100%;height:100%;overflow:visible";
	shape.setAttribute("points", edge.map(([x, y]) => `${(x - x0).toFixed(1)},${(y - y0).toFixed(1)}`).join(" "));
	shape.style.cssText = `fill:${color};stroke:var(--clay)`;
	svg.append(shape);
	node.append(svg);
	for (const { text, ink, x, y, high, letter } of words) {
		const [from, to] = acrossAt(edge, y + high / 2).map((at) => Math.max(0, Math.min(text.length, Math.round((at - x) / letter))));
		if (!(to > from)) continue;
		const word = document.createElement("span");
		word.textContent = text.slice(from, to);
		word.style.cssText = `position:absolute;line-height:${high}px;${ink};left:${x + from * letter - x0}px;top:${y - y0}px`;
		node.append(word);
	}
	return node;
}

function breakUp(plan: Plan, frame: DOMRect, layer: HTMLElement): Piece[] {
	const { name, box, left, right, top, bottom } = plan;
	const random = seeded(`${name}${box.width}`);
	const across = Math.max(3, Math.min(8, Math.round((right - left) / 105)));
	const down = Math.max(1, Math.min(3, Math.round((bottom - top) / 70)));
	const [wide, high] = [(right - left) / across, (bottom - top) / down];
	const shake = (size: number, isEdge: boolean) => (isEdge ? 0 : between(random, -size, size));
	const point = (x: number, y: number, isSide: boolean, isEnd: boolean) => [left + x * wide + shake(wide * 0.3, isSide), top + y * high + shake(high * 0.25, isEnd)];
	const corners = Array.from({ length: down + 1 }, (_, y) => Array.from({ length: across + 1 }, (_, x) => point(x, y, x === 0 || x === across, y === 0 || y === down)));
	const beams = Array.from({ length: down + 1 }, (_, y) => Array.from({ length: across }, (_, x) => point(x + 0.5, y, false, y === 0 || y === down)));
	const posts = Array.from({ length: down }, (_, y) => Array.from({ length: across + 1 }, (_, x) => point(x, y + 0.5, x === 0 || x === across, false)));
	const pieces: Piece[] = [];
	for (let y = 0; y < down; y++) {
		for (let x = 0; x < across; x++) {
			const node = splinterOf([corners[y][x], beams[y][x], corners[y][x + 1], posts[y][x + 1], corners[y + 1][x + 1], beams[y + 1][x], corners[y + 1][x], posts[y][x]], plan, frame);
			pieces.push({ node, push: ((x + 0.5) / across - 0.5) * 220, wait: (1 - x / across) * 70 + y * 40 });
		}
	}
	for (let i = 0; i < across * 2; i++) {
		const node = document.createElement("span");
		const [crumbWide, crumbHigh, isLow] = [between(random, 3, 7), between(random, 2, 6), random() < 0.6];
		node.style.cssText = `position:absolute;left:${box.left - frame.left + between(random, left, right)}px;top:${box.top - frame.top + (isLow ? bottom : top) + between(random, -5, 4)}px;width:${crumbWide}px;height:${crumbHigh}px;background:var(--clay)`;
		pieces.push({ node, push: between(random, -140, 140), wait: between(random, 0, 60) });
	}
	layer.append(...pieces.map(({ node }) => node));
	return pieces;
}

export function shatter(stones: HTMLElement[], layer: HTMLElement, time: number) {
	const frame = boxOf(layer);
	const pieces = stones.flatMap(planOf).flatMap((plan) => breakUp(plan, frame, layer));
	const random = seeded(`${pieces.length}`);
	const seconds = 0.62;
	return () => {
		for (const { node, push, wait } of pieces) {
			const [vx, vy, spin] = [push + between(random, -40, 40), between(random, -150, -20), between(random, -70, 70)];
			const frames = Array.from({ length: 11 }, (_, i) => {
				const t = (i / 10) * seconds;
				return { transform: `translate(${vx * t}px, ${vy * t + (GRAVITY / 2) * t * t}px) rotate(${spin * t}deg)`, opacity: i < 6 ? 1 : (10 - i) / 4 };
			});
			const settle = () => node.remove();
			node.animate(frames, { duration: time * 1.65, delay: wait, fill: "both" }).finished.then(settle, settle);
		}
	};
}

function ghostOf(node: HTMLElement, box: DOMRect, frame: DOMRect, layer: HTMLElement) {
	const ghost = node.cloneNode(true) as HTMLElement;
	ghost.style.cssText = `position:absolute;font:${getComputedStyle(node).font};left:${box.left - frame.left}px;top:${box.top - frame.top}px;width:${box.width}px;height:${box.height}px`;
	layer.append(ghost);
	return ghost;
}

export function slideAway(among: HTMLElement, layer: HTMLElement, spring: Spring) {
	const frame = boxOf(layer);
	const twins = [...among.querySelectorAll<HTMLElement>("[data-port=new] [data-tone=slab]")].flatMap((stone) => {
		const [body, box] = [stone.closest<HTMLElement>("[data-body]"), boxOf(stone)];
		return body && isSeen(box.top, box.height) ? [{ stone, box, body, origin: boxOf(body) }] : [];
	});
	const ghosts = twins.map(({ stone, box, body, origin }) => ({ ghost: ghostOf(stone, box, frame, layer), body, x: box.left - origin.left, y: box.top - origin.top, name: stone.dataset.stone }));
	return () => {
		const ways = ghosts.map(({ ghost, body, x, y, name }) => {
			const target = [...body.querySelectorAll<HTMLElement>("[data-stone]")].find((stone) => stone.dataset.stone === name);
			if (!target) return { ghost, way: "none" };
			const [now, home] = [boxOf(body), boxOf(target)];
			return { ghost, way: `translate(${home.left - now.left - x}px, ${home.top - now.top - y}px)` };
		});
		for (const { ghost, way } of ways) {
			const settle = () => ghost.remove();
			ghost.animate([{ transform: "none", opacity: 1 }, { opacity: 0, offset: 0.7 }, { transform: way, opacity: 0 }], { ...spring, fill: "both" }).finished.then(settle, settle);
		}
	};
}

export function fadeAway(among: HTMLElement, lost: string, layer: HTMLElement, time: number) {
	const frame = boxOf(layer);
	const ports = [...among.querySelectorAll<HTMLElement>("[data-port]")].map((port) => ({ port, box: boxOf(port), way: port.scrollLeft }));
	const ghosts = ports.map(({ port, box, way }) => {
		const ghost = ghostOf(port, box, frame, layer);
		ghost.style.overflow = "hidden";
		ghost.scrollLeft = way;
		for (const stone of ghost.querySelectorAll<HTMLElement>(lost)) stone.style.visibility = "hidden";
		return ghost;
	});
	return () => {
		for (const ghost of ghosts) {
			const settle = () => ghost.remove();
			ghost.animate([{ opacity: 1, transform: "none" }, { opacity: 0, transform: "translateY(-10px)" }], { duration: time * 0.8, easing: "ease-out", fill: "both" }).finished.then(settle, settle);
		}
	};
}

export function pour(among: HTMLElement, time: number) {
	for (const gold of among.querySelectorAll<HTMLElement>("[data-gold]")) {
		const options: KeyframeAnimationOptions = { duration: time * 2.2, delay: time * 0.8, easing: "cubic-bezier(0.45, 0, 0.25, 1)", fill: "backwards" };
		gold.animate([{ transform: "translateX(-100%)" }, { transform: "none" }], options);
		gold.firstElementChild?.animate([{ transform: "translateX(100%)" }, { transform: "none" }], options);
		const path = cutOf(gold.dataset.gold ?? "").map(({ x, y }) => ({ offset: x / 100, transform: `translate(${x}%, ${(y * 6.25).toFixed(1)}%)`, opacity: x > 0 && x < 100 ? 1 : 0 }));
		gold.nextElementSibling?.animate(path, options);
	}
}
