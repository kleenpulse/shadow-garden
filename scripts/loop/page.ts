import type { AnimationLoopHandle, AnimationLoopOptions } from "@/hooks/use-animation-loop";
import { createRoot, render, unmount } from "./react";

export type Act =
	| { do: "width" | "height" | "other" | "scale"; to: number }
	| { do: "halt"; to: boolean }
	| { do: "away"; to: boolean | "edge" }
	| { do: "stop" | "start" | "paint" | "resize" | "finish" | "wake" | "rebuild" | "leave" };
export type Phase = "task" | "before" | "after" | "observer";
export type Frame = { ms: number } & Partial<Record<Phase, Act[]>>;
export type Story = {
	frames: Frame[];
	hasOther?: boolean;
	isPageFirst?: boolean;
	isHalted?: boolean;
	isHidden?: boolean;
	restsAway?: boolean;
	paintsItself?: boolean;
	inResize?: "stop" | "startOver";
	wordsFollow?: boolean;
	leavesInDraw?: number;
	debounce?: number;
	scale?: number;
	cost?: number;
	lag?: number;
};
type Hook = (options: AnimationLoopOptions) => AnimationLoopHandle;
type Watch = { depth: number; size: () => string; seen: string };
type Observer = { run: () => void; watches: Watch[] };
type Side = { width: number; height: number };
type View = { isIntersecting: boolean; boundingClientRect: Side; intersectionRect: Side };
type Eye = { run: (entries: View[]) => void; steps: number[]; seen: number; isOn: boolean };

export function play(useLoop: Hook, story: Story) {
	const box = { width: 600, height: 400, other: 200, scale: story.scale ?? 1 };
	if (story.isHidden) box.width = box.height = 0;
	const seen = {
		draws: [] as { now: number; dt: number; elapsed: number; life: number }[],
		perFrame: [] as number[],
		cuts: [] as number[],
		empty: [] as number[],
		old: [] as number[],
		begins: new Map<number, number>(),
		most: 0,
		measured: 0,
		undelivered: 0,
		afterTheEnd: 0,
		told: "",
		box: "",
		isRunning: false,
		isMounted: true,
		asked: 0,
	};
	let time = 1000;
	let at = -1;
	let ids = 0;
	let isHalted = story.isHalted ?? false;
	let isAway: boolean | "edge" = false;
	let isDone = false;
	let isMounted = true;
	let life = 0;
	let isCut = false;
	let pageWork: Act[] = [];
	const frames = new Map<number, (now: number) => void>();
	const timers = new Map<number, { at: number; run: () => void }>();
	const observers: Observer[] = [];
	const eyes: Eye[] = [];

	const element = {
		get offsetWidth() {
			return Math.round(box.width);
		},
		get offsetHeight() {
			return Math.round(box.height);
		},
		getBoundingClientRect: () => {
			seen.measured++;
			return { width: box.width * box.scale, height: box.height * box.scale };
		},
	};
	const words = {
		get offsetWidth() {
			return Math.round(box.other);
		},
		offsetHeight: 40,
	};

	const sizeOf = (width: number, height: number) => [width, height, story.hasOther ? box.other : ""].join(" ").trim();
	const sizeNow = () => sizeOf(box.width * box.scale, box.height * box.scale);

	class PageResizeObserver {
		own: Observer;
		constructor(run: () => void) {
			this.own = { run, watches: [] };
		}
		observe(el: unknown) {
			if (!observers.includes(this.own)) observers.push(this.own);
			const isWords = el === words;
			this.own.watches.push({
				depth: isWords ? 7 : 5,
				size: isWords ? () => `${box.other} 40` : () => `${box.width} ${box.height}`,
				seen: "0 0",
			});
		}
		disconnect() {
			this.own.watches = [];
		}
	}
	class PageIntersectionObserver {
		own: Eye;
		constructor(run: Eye["run"], { threshold = 0 }: { threshold?: number | number[] } = {}) {
			this.own = { run, steps: [threshold].flat(), seen: -1, isOn: false };
			eyes.push(this.own);
		}
		observe() {
			this.own.isOn = true;
		}
		disconnect() {
			this.own.isOn = false;
		}
	}
	const page: Record<string, unknown> = {
		innerWidth: 1600,
		innerHeight: 900,
		devicePixelRatio: 1,
		performance: { now: () => time - (story.lag ?? 0) },
		requestAnimationFrame: (run: (now: number) => void) => {
			if (!isMounted) seen.afterTheEnd++;
			frames.set(++ids, run);
			seen.most = Math.max(seen.most, frames.size);
			return ids;
		},
		cancelAnimationFrame: (id: number) => frames.delete(id),
		setTimeout: (run: () => void, ms = 0) => {
			if (!isMounted) seen.afterTheEnd++;
			timers.set(++ids, { at: time + ms, run });
			return ids;
		},
		clearTimeout: (id: number) => timers.delete(id),
		matchMedia: () => ({ addEventListener() {}, removeEventListener() {} }),
		ResizeObserver: PageResizeObserver,
		IntersectionObserver: PageIntersectionObserver,
		window: globalThis,
	};
	const before = Object.keys(page).map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)] as const);
	for (const name of Object.keys(page))
		Object.defineProperty(globalThis, name, { configurable: true, get: () => page[name] });

	const pageObserver: Observer = {
		run: () => pageWork.splice(0).forEach(perform),
		watches: [{ depth: 3, size: () => `${pageWork.length}`, seen: "0" }],
	};
	const target = { current: element as unknown as HTMLElement };
	const resizesWith = { current: words as unknown as HTMLElement };
	const root = createRoot();
	let loop: AnimationLoopHandle | undefined;
	const show = () => {
		loop = render(root, () =>
			useLoop({
				target,
				resizesWith: story.hasOther ? resizesWith : undefined,
				halted: isHalted,
				haltOffscreen: story.restsAway,
				paintWhenHalted: !story.paintsItself,
				resizeDebounceMs: story.debounce,
				deps: [life],
				onResize: ({ width, height }) => {
					if (!isMounted) seen.afterTheEnd++;
					isCut = true;
					seen.cuts.push(at);
					seen.told = sizeOf(width, height);
					if (story.wordsFollow) box.other = Math.round(width / 3);
					if (story.inResize) loop?.stop();
					if (story.inResize === "startOver") loop?.start();
				},
				onFrame: ({ now, dt, elapsed }) => {
					if (!isMounted) seen.afterTheEnd++;
					isCut = false;
					time += story.cost ?? 0;
					seen.draws.push({ now, dt, elapsed, life });
					if (seen.draws.length === story.leavesInDraw) perform({ do: "leave" });
					if (isDone) return false;
				},
			}),
		);
	};
	function perform(act: Act) {
		if (!isMounted) return;
		if (act.do === "halt") {
			isHalted = act.to;
			show();
		} else if (act.do === "away") isAway = act.to;
		else if (act.do === "finish") isDone = true;
		else if (act.do === "wake") {
			isDone = false;
			loop?.start();
		} else if (act.do === "rebuild") {
			life++;
			show();
		} else if (act.do === "leave") {
			unmount(root);
			isMounted = false;
		} else if ("to" in act) box[act.do] = act.to;
		else loop?.[act.do]();
	}
	const runTimers = (until: number) => {
		for (;;) {
			const next = [...timers].filter(([, timer]) => timer.at <= until).sort(([, a], [, b]) => a.at - b.at)[0];
			if (!next) return;
			timers.delete(next[0]);
			time = Math.max(time, next[1].at);
			next[1].run();
		}
	};
	const deliver = () => {
		for (let depth = 0; ;) {
			const active = observers
				.map((own) => ({
					own,
					news: own.watches.filter((watch) => watch.depth > depth && watch.size() !== watch.seen),
				}))
				.filter(({ news }) => news.length > 0);
			if (active.length === 0) break;
			depth = Math.min(...active.flatMap(({ news }) => news.map((watch) => watch.depth)));
			for (const { news } of active) for (const watch of news) watch.seen = watch.size();
			for (const { own } of active) if (own.watches.length > 0) own.run();
			pageObserver.watches[0].seen = "0";
		}
		if (observers.some((own) => own.watches.some((watch) => watch.size() !== watch.seen))) seen.undelivered++;
	};

	const look = (eye: Eye) => {
		const boundingClientRect = { width: box.width * box.scale, height: box.height * box.scale };
		const hasArea = boundingClientRect.width * boundingClientRect.height > 0;
		const isIntersecting = isAway !== true;
		const ratio = isIntersecting && !(hasArea && isAway) ? 1 : 0;
		const step = isIntersecting ? eye.steps.filter((one) => one <= ratio).length : 0;
		if (step === eye.seen) return;
		eye.seen = step;
		eye.run([
			{ isIntersecting, boundingClientRect, intersectionRect: isAway ? { width: 0, height: 0 } : boundingClientRect },
		]);
	};

	if (story.isPageFirst) observers.push(pageObserver);
	show();
	if (!story.isPageFirst) observers.push(pageObserver);
	let end = time;
	for (const frame of story.frames) {
		at++;
		const drawn = seen.draws.length;
		const begin = end + frame.ms;
		seen.begins.set(begin, frame.ms);
		runTimers(begin);
		time = Math.max(time, end + frame.ms * 0.6);
		frame.task?.forEach(perform);
		end = begin;
		time = Math.max(time, begin);
		const asked = [...frames];
		frame.before?.forEach(perform);
		for (const [id, run] of asked) if (frames.delete(id)) run(begin);
		frame.after?.forEach(perform);
		pageWork = [...(frame.observer ?? [])];
		deliver();
		const isShown = isMounted && !isAway && box.width > 0;
		if (isShown && isCut) seen.empty.push(at);
		if (isShown && seen.told !== sizeNow()) seen.old.push(at);
		for (const eye of eyes) if (eye.isOn) look(eye);
		seen.perFrame.push(seen.draws.length - drawn);
	}
	seen.isRunning = isMounted && loop!.running;
	seen.isMounted = isMounted;
	seen.asked = frames.size;
	seen.box = sizeNow();
	perform({ do: "leave" });
	if (frames.size + timers.size > 0) seen.afterTheEnd++;
	for (const [name, own] of before)
		if (own) Object.defineProperty(globalThis, name, own);
		else delete (globalThis as Record<string, unknown>)[name];
	return { ...seen, isHalted, isAway, isDone };
}
