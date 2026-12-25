"use client";

import {
	useCallback,
	useEffect,
	useId,
	useLayoutEffect,
	useRef,
	useState,
	type KeyboardEvent as ReactKeyboardEvent,
	type PointerEvent as ReactPointerEvent,
	type ReactNode,
	type RefObject,
} from "react";
import { useTranslations } from "next-intl";
import { ChevronDown, ChevronUp, GripHorizontal } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useUIStore, type StatsCorner } from "@/lib/store";
import { cn } from "@/lib/utils";
import { probeGpu } from "./probe-gpu";
import {
	cornerStyle,
	nearestCorner,
	stepCorner,
	STATS_DRAG_THRESHOLD,
	STATS_EDGE,
	STATS_SNAP_MS,
	type CornerInsets,
} from "./stats-position";
import { GRAPH_POINTS, useFrameSampler, type FrameStats } from "./use-frame-sampler";

type RunState = "running" | "paused" | "idle";

const STATE_CODE: Record<RunState, string> = {
	running: "RUNNING",
	paused: "PAUSED",
	idle: "IDLE",
};

const TICK_MS = 250;
const TICK_MS_REDUCED = 1000;
const LOG_LINES = 4;
const GRAPH_W = 100;
const GRAPH_H = 40;
const GRAPH_PAD = 3;

interface Drag {
	id: number;
	x: number;
	y: number;
	minX: number;
	maxX: number;
	minY: number;
	maxY: number;
	moved: boolean;
}

function cornerClip(corner: StatsCorner, amount: number): string {
	const v = `${amount}%`;
	const top = corner[0] === "t";
	const left = corner[1] === "l";
	return `inset(${top ? "0%" : v} ${left ? v : "0%"} ${top ? v : "0%"} ${left ? "0%" : v} round 8px)`;
}

function formatUptime(ms: number): string {
	const total = Math.floor(ms / 1000);
	const h = Math.floor(total / 3600);
	const m = Math.floor((total % 3600) / 60);
	const s = total % 60;
	const mm = String(m).padStart(2, "0");
	const ss = String(s).padStart(2, "0");
	return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

function boxDigit(char: string): Node | string {
	if (char < "0" || char > "9") return char;
	const box = document.createElement("span");
	box.className = "inline-block w-[1ch] text-center";
	box.textContent = char;
	return box;
}

function graphPaths(history: readonly number[]) {
	const top = Math.max(1, ...history) * 1.15;
	const step = GRAPH_W / (GRAPH_POINTS - 1);
	const start = GRAPH_W - (history.length - 1) * step;
	const points = history.map((fps, i) => {
		const x = start + i * step;
		const y = GRAPH_H - GRAPH_PAD - (fps / top) * (GRAPH_H - GRAPH_PAD * 2);
		return [x, y] as const;
	});
	const line = points
		.map(([x, y], i) => `${i === 0 ? "M" : "L"}${x.toFixed(2)} ${y.toFixed(2)}`)
		.join(" ");
	const area =
		points.length > 1
			? `${line} L${GRAPH_W} ${GRAPH_H} L${start.toFixed(2)} ${GRAPH_H} Z`
			: "";
	return { line, area, head: points[points.length - 1] };
}

export default function PreviewStatsCard({
	slug,
	stageRef,
	paused,
	reducedMotion,
	epoch,
	insets,
}: {
	slug: string;
	stageRef: RefObject<HTMLElement | null>;
	paused: boolean;
	reducedMotion: boolean;
	epoch: string;
	insets: CornerInsets;
}) {
	const t = useTranslations("chrome.previewStats");
	const noteId = useId();
	const corner = useUIStore((s) => s.statsCorner);
	const setCorner = useUIStore((s) => s.setStatsCorner);
	const collapsed = useUIStore((s) => s.statsCollapsed);
	const setCollapsed = useUIStore((s) => s.setStatsCollapsed);
	const visible = useUIStore((s) => s.statsVisible);

	const [onScreen, setOnScreen] = useState(true);
	const [docHidden, setDocHidden] = useState(false);
	const runState: RunState =
		!onScreen || docHidden ? "idle" : paused ? "paused" : "running";

	const cardRef = useRef<HTMLDivElement>(null);
	const drag = useRef<Drag | null>(null);
	const flipFrom = useRef<DOMRect | null>(null);
	const snapTimer = useRef(0);
	const log = useRef<{ tag: string; msg: string }[]>([]);
	const lastRes = useRef("");
	const lastStats = useRef<FrameStats | null>(null);

	const write = useCallback((name: string, text: string) => {
		cardRef.current
			?.querySelectorAll<HTMLElement>(`[data-stat="${name}"]`)
			.forEach((el) => {
				if (el.textContent === text) return;
				if (el.dataset.digits === undefined) el.textContent = text;
				else el.replaceChildren(...Array.from(text, boxDigit));
			});
	}, []);

	const renderLog = useCallback(() => {
		const card = cardRef.current;
		if (!card) return;
		const lines = log.current;
		for (let i = 0; i < LOG_LINES; i += 1) {
			const line = lines[i];
			const tagEl = card.querySelector<HTMLElement>(`[data-log-tag="${i}"]`);
			const msgEl = card.querySelector<HTMLElement>(`[data-log-msg="${i}"]`);
			if (tagEl) tagEl.textContent = line ? `[${line.tag}]` : "";
			if (msgEl) msgEl.textContent = line ? line.msg : "";
		}
	}, []);

	const pushLog = useCallback(
		(tag: string, msg: string) => {
			log.current.push({ tag, msg });
			if (log.current.length > LOG_LINES) log.current.shift();
			renderLog();
		},
		[renderLog],
	);

	const flip = useCallback(() => {
		const card = cardRef.current;
		const from = flipFrom.current;
		flipFrom.current = null;
		if (!card || !from) return;
		const to = card.getBoundingClientRect();
		const dx = from.left - to.left;
		const dy = from.top - to.top;
		if (reducedMotion || (Math.abs(dx) < 1 && Math.abs(dy) < 1)) return;
		window.clearTimeout(snapTimer.current);
		card.style.transition = "none";
		card.style.transform = `translate(${dx}px, ${dy}px)`;
		card.getBoundingClientRect();
		card.style.transition = `transform ${STATS_SNAP_MS}ms cubic-bezier(0.2, 0.8, 0.2, 1)`;
		card.style.transform = "";
		snapTimer.current = window.setTimeout(() => {
			card.style.transition = "";
		}, STATS_SNAP_MS + 40);
	}, [reducedMotion]);

	useLayoutEffect(() => {
		flip();
	}, [corner, flip]);

	useEffect(() => () => window.clearTimeout(snapTimer.current), []);

	const moveTo = (next: StatsCorner) => {
		const card = cardRef.current;
		if (card) flipFrom.current = card.getBoundingClientRect();
		if (next === corner) flip();
		else setCorner(next);
	};

	useEffect(() => {
		const stage = stageRef.current;
		if (!stage) return;
		const io = new IntersectionObserver(([entry]) => {
			if (entry) setOnScreen(entry.isIntersecting);
		});
		io.observe(stage);
		return () => io.disconnect();
	}, [stageRef]);

	useEffect(() => {
		const sync = () => setDocHidden(document.hidden);
		document.addEventListener("visibilitychange", sync);
		return () => document.removeEventListener("visibilitychange", sync);
	}, []);

	const readRes = useCallback(() => {
		const stage = stageRef.current;
		if (!stage) return null;
		const canvas = stage.querySelector("canvas");
		if (canvas && canvas.width > 0 && canvas.height > 0) {
			return { w: canvas.width, h: canvas.height, src: "canvas" };
		}
		const dpr = window.devicePixelRatio || 1;
		return {
			w: Math.round(stage.clientWidth * dpr),
			h: Math.round(stage.clientHeight * dpr),
			src: stage.querySelector("iframe") ? "frame" : "dom",
		};
	}, [stageRef]);

	const paint = useCallback(
		(stats: FrameStats) => {
			lastStats.current = stats;
			write("fps", stats.fps.toFixed(1));
			write("ms", stats.ms.toFixed(1));
			write("min", stats.minMs.toFixed(1));
			write("max", stats.maxMs.toFixed(1));
			write("frames", stats.frames.toLocaleString("en-US"));
			write("up", formatUptime(stats.elapsed));
			const smooth = Math.round((1 - stats.jank) * 100);
			write("smooth", `${smooth}%`);
			const dpr = window.devicePixelRatio || 1;
			write("dpr", `DPR ${Number(dpr.toFixed(2))}`);
			const res = readRes();
			if (res) {
				const text = `${res.w}x${res.h}`;
				write("res", text);
				write("src", res.src);
				const key = `${text} ${res.src}`;
				if (key !== lastRes.current) {
					lastRes.current = key;
					pushLog("RES", `${text} ${res.src}`);
				}
			}
			if (stats.hitch !== null) pushLog("HITCH", `${stats.hitch.toFixed(1)}ms frame`);
			const card = cardRef.current;
			if (!card) return;
			const bar = card.querySelector<HTMLElement>("[data-bar]");
			if (bar) bar.style.width = `${smooth}%`;
			const { line, area, head } = graphPaths(stats.history);
			card.querySelector('[data-graph="line"]')?.setAttribute("d", line);
			card.querySelector('[data-graph="area"]')?.setAttribute("d", area);
			const dot = card.querySelector<HTMLElement>('[data-graph="dot"]');
			if (dot && head) {
				dot.style.left = `${(head[0] / GRAPH_W) * 100}%`;
				dot.style.top = `${(head[1] / GRAPH_H) * 100}%`;
				dot.style.opacity = "1";
			}
		},
		[write, pushLog, readRes],
	);

	const clear = useCallback(() => {
		lastStats.current = null;
		write("fps", "--");
		write("ms", "--");
		write("frames", "0");
		write("up", "00:00");
		const card = cardRef.current;
		card?.querySelector('[data-graph="line"]')?.setAttribute("d", "");
		card?.querySelector('[data-graph="area"]')?.setAttribute("d", "");
		const dot = card?.querySelector<HTMLElement>('[data-graph="dot"]');
		if (dot) dot.style.opacity = "0";
		pushLog("RESET", "history cleared");
	}, [write, pushLog]);

	useFrameSampler({
		active: visible && runState === "running",
		epoch,
		interval: reducedMotion ? TICK_MS_REDUCED : TICK_MS,
		onTick: paint,
		onClear: clear,
	});

	useEffect(() => {
		if (runState !== "running") {
			write("fps", "--");
			write("ms", "--");
		}
		pushLog("STATE", STATE_CODE[runState]);
	}, [runState, write, pushLog]);

	const loopLogged = useRef(false);
	useEffect(() => {
		if (loopLogged.current) return;
		loopLogged.current = true;
		pushLog("LOOP", "sampling page paint");
	}, [pushLog]);

	const repaint = useCallback(() => {
		renderLog();
		const gpuLines = cardRef.current?.querySelectorAll<HTMLElement>(
			'[data-stat="gpu"]',
		);
		if (gpuLines?.length) {
			const gpu = probeGpu();
			write("gpu", gpu ?? "GPU n/a");
			gpuLines.forEach((el) => {
				el.title = gpu ?? "";
			});
		}
		const stats = lastStats.current;
		if (stats) paint({ ...stats, hitch: null });
		if (runState !== "running") {
			write("fps", "--");
			write("ms", "--");
		}
	}, [runState, renderLog, paint, write]);

	const repaintRef = useRef(repaint);
	useEffect(() => {
		repaintRef.current = repaint;
		repaint();
	}, [repaint]);

	const onSurface = useCallback((el: HTMLDivElement | null) => {
		if (el) repaintRef.current();
	}, []);

	const onPointerDown = (e: ReactPointerEvent<HTMLElement>) => {
		if (e.button !== 0) return;
		if ((e.target as HTMLElement).closest("[data-no-drag]")) return;
		const stage = stageRef.current;
		const card = cardRef.current;
		if (!stage || !card) return;
		const s = stage.getBoundingClientRect();
		const c = card.getBoundingClientRect();
		window.clearTimeout(snapTimer.current);
		card.style.transition = "none";
		drag.current = {
			id: e.pointerId,
			x: e.clientX,
			y: e.clientY,
			minX: Math.min(0, s.left + STATS_EDGE - c.left),
			maxX: Math.max(0, s.right - STATS_EDGE - c.right),
			minY: Math.min(0, s.top + STATS_EDGE - c.top),
			maxY: Math.max(0, s.bottom - STATS_EDGE - c.bottom),
			moved: false,
		};
		e.currentTarget.setPointerCapture(e.pointerId);
	};

	const onPointerMove = (e: ReactPointerEvent<HTMLElement>) => {
		const d = drag.current;
		const card = cardRef.current;
		if (!d || !card || d.id !== e.pointerId) return;
		const rawX = e.clientX - d.x;
		const rawY = e.clientY - d.y;
		if (!d.moved && Math.hypot(rawX, rawY) < STATS_DRAG_THRESHOLD) return;
		d.moved = true;
		const dx = Math.min(d.maxX, Math.max(d.minX, rawX));
		const dy = Math.min(d.maxY, Math.max(d.minY, rawY));
		card.style.transform = `translate(${dx}px, ${dy}px)`;
	};

	const endDrag = (e: ReactPointerEvent<HTMLElement>) => {
		const d = drag.current;
		const card = cardRef.current;
		const stage = stageRef.current;
		if (!d || d.id !== e.pointerId) return;
		drag.current = null;
		if (e.currentTarget.hasPointerCapture(e.pointerId)) {
			e.currentTarget.releasePointerCapture(e.pointerId);
		}
		if (!card) return;
		card.style.transition = "";
		if (!d.moved || !stage) {
			card.style.transform = "";
			return;
		}
		const s = stage.getBoundingClientRect();
		const c = card.getBoundingClientRect();
		flipFrom.current = c;
		card.style.transform = "";
		const next = nearestCorner(
			c.left + c.width / 2 - s.left,
			c.top + c.height / 2 - s.top,
			s.width,
			s.height,
		);
		if (next === corner) flip();
		else setCorner(next);
	};

	const onGripKey = (e: ReactKeyboardEvent<HTMLButtonElement>) => {
		const next = e.key === "Home" ? "br" : stepCorner(corner, e.key);
		if (!next) return;
		e.preventDefault();
		moveTo(next);
	};

	const handle = {
		onPointerDown,
		onPointerMove,
		onPointerUp: endDrag,
		onPointerCancel: endDrag,
	};

	const grip = (
		<button
			type="button"
			aria-label={t("moveAria")}
			onKeyDown={onGripKey}
			className="grid size-5 shrink-0 cursor-grab place-items-center rounded text-ink-mute transition-colors hover:text-ink focus-visible:text-accent focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-accent"
		>
			<GripHorizontal className="size-3.5" aria-hidden />
		</button>
	);

	const toggle = (
		<button
			type="button"
			data-no-drag
			onClick={() => setCollapsed(!collapsed)}
			aria-expanded={!collapsed}
			aria-label={collapsed ? t("expand") : t("collapse")}
			className="grid size-5 shrink-0 place-items-center rounded text-ink-mute transition-colors hover:text-ink focus-visible:text-accent focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-accent"
		>
			{collapsed ? (
				<ChevronUp className="size-3.5" aria-hidden />
			) : (
				<ChevronDown className="size-3.5" aria-hidden />
			)}
		</button>
	);

	const collapseText = (
		<button
			type="button"
			data-no-drag
			onClick={() => setCollapsed(true)}
			aria-expanded
			className="grid h-5 shrink-0 place-items-center rounded px-0.5 text-ink-mute transition-colors hover:text-accent focus-visible:text-accent focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-accent"
		>
			<span className="hidden text-[11px] xl:inline">
				{t("collapseLabel")}
			</span>
			<ChevronDown className="size-3.5 xl:hidden" aria-hidden />
			<span className="sr-only xl:hidden">{t("collapse")}</span>
		</button>
	);

	const state = (
		<>
			<span aria-hidden>
				{STATE_CODE[runState]}
				{reducedMotion ? " · RM" : ""}
			</span>
			<span className="sr-only">
				{t(`state.${runState}`)}
				{reducedMotion ? `, ${t("reducedMotion")}` : ""}
			</span>
		</>
	);

	const top = corner[0] === "t";
	const left = corner[1] === "l";
	const origin = `${left ? "0%" : "100%"} ${top ? "0%" : "100%"}`;

	const footer = (pill: boolean) => (
		<div
			{...(pill ? handle : {})}
			className={cn(
				"flex items-stretch whitespace-nowrap bg-raised/80 tabular-nums",
				pill && "cursor-grab touch-none active:cursor-grabbing",
			)}
		>
			{pill && <span className="flex items-center ps-1">{grip}</span>}
			<span title={t("note")} className="flex items-center bg-accent px-2 py-1 text-on-accent">
				[0] bench
			</span>
			{!pill && (
				<>
					<Segment className="hidden @[420px]:flex">
						<span data-stat="res">--</span>
					</Segment>
					<Divider className="hidden @[420px]:flex" />
				</>
			)}
			<Segment className="font-bold text-accent">
				<span data-stat="fps" data-digits>--</span>&nbsp;FPS
			</Segment>
			<Divider />
			<Segment className="text-ink-dim">
				<span data-stat="ms" data-digits>--</span>ms
			</Segment>
			<Divider />
			<Segment>{state}</Segment>
			<span className="ms-auto flex items-center pe-1 ps-2">{pill ? toggle : collapseText}</span>
		</div>
	);

	const surface =
		"overflow-hidden rounded-lg border border-hairline bg-surface/85 shadow-sm shadow-black/5 backdrop-blur-md dark:shadow-lg dark:shadow-black/20";

	return (
		<div
			ref={cardRef}
			dir="ltr"
			role="group"
			aria-label={t("groupAria")}
			aria-describedby={noteId}
			inert={!visible}
			style={cornerStyle(corner, insets)}
			className={cn(
				"absolute z-10 flex max-w-[calc(100%-16px)] select-none flex-col font-display text-[11px] leading-snug text-ink transition-[opacity,filter] motion-reduce:transition-none",
				left ? "items-start" : "items-end",
				visible
					? "duration-300 ease-out"
					: "pointer-events-none opacity-0 blur-sm duration-[420ms] ease-in",
			)}
		>
			<p id={noteId} className="sr-only">
				{t("note")}
			</p>
			<AnimatePresence mode="wait" initial={false}>
				{collapsed ? (
					<motion.div
						key="pill"
						ref={onSurface}
						style={{ transformOrigin: origin }}
						initial={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.6 }}
						animate={{
							opacity: 1,
							scale: 1,
							transition: reducedMotion
								? { duration: 0.12 }
								: {
										type: "spring",
										stiffness: 420,
										damping: 22,
										mass: 0.8,
										opacity: { duration: 0.12 },
									},
						}}
						exit={{
							opacity: 0,
							scale: reducedMotion ? 1 : 0.94,
							transition: { duration: 0.08 },
						}}
						className={cn(surface, "w-max max-w-full")}
					>
						{footer(true)}
					</motion.div>
				) : (
					<motion.div
						key="panel"
						ref={onSurface}
						initial={reducedMotion ? { opacity: 0 } : { clipPath: cornerClip(corner, 92) }}
						animate={
							reducedMotion
								? { opacity: 1, transition: { duration: 0.12 } }
								: {
										clipPath: cornerClip(corner, 0),
										transition: { duration: 0.4, ease: [0.32, 0.72, 0, 1] },
									}
						}
						exit={
							reducedMotion
								? { opacity: 0, transition: { duration: 0.12 } }
								: {
										clipPath: cornerClip(corner, 100),
										opacity: 0,
										transition: { duration: 0.25, ease: "linear" },
									}
						}
						className={cn(surface, "@container w-[34rem] max-w-full")}
					>
						<div
							{...handle}
							className="flex cursor-grab touch-none items-center gap-2 bg-raised/30 px-2 py-1.5 active:cursor-grabbing"
						>
							{grip}
							<span className="min-w-0 truncate text-ink-dim">
								bench <span className="text-ink-mute">::</span>{" "}
								<span className="text-accent">{slug}</span>{" "}
								<span className="text-ink-mute">--live</span>
							</span>
							<span data-stat="dpr" className="ms-auto shrink-0 tabular-nums text-accent">
								DPR --
							</span>
							{toggle}
						</div>
						<div className="grid gap-2 p-2 @[440px]:grid-cols-[1.25fr_1fr]">
							<Panel>
								<p title={t("note")} className="text-[10px] uppercase tracking-[0.18em] text-ink-mute">
									Live frame graph
								</p>
								<p className="mt-1 flex items-baseline gap-1.5 tabular-nums">
									<span data-stat="fps" data-digits className="text-2xl font-bold leading-none text-accent">
										--
									</span>
									<span className="font-bold">FPS</span>
									<span className="text-ink-dim">
										(<span data-stat="ms" data-digits>--</span>ms)
									</span>
								</p>
								{reducedMotion ? (
									<p className="mt-2 tabular-nums text-ink-dim">
										MIN <span data-stat="min" data-digits className="text-ink">--</span>ms
										<span className="text-ink-mute"> · </span>
										MAX <span data-stat="max" data-digits className="text-ink">--</span>ms
									</p>
								) : (
									<div aria-hidden className="relative mt-2 h-14">
										<svg
											viewBox={`0 0 ${GRAPH_W} ${GRAPH_H}`}
											preserveAspectRatio="none"
											className="absolute inset-0 size-full overflow-visible"
										>
											<path data-graph="area" d="" className="fill-accent/15" />
											<path
												data-graph="line"
												d=""
												fill="none"
												strokeWidth={1.5}
												vectorEffect="non-scaling-stroke"
												className="stroke-accent"
											/>
										</svg>
										<span
											data-graph="dot"
											className="absolute size-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-ink opacity-0"
										/>
									</div>
								)}
							</Panel>
							<Panel>
								<p data-stat="gpu" className="truncate text-accent">
									GPU --
								</p>
								<dl className="mt-1.5 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 tabular-nums">
									<dt className="text-ink-mute">RES</dt>
									<dd className="truncate">
										<span data-stat="res">--</span>{" "}
										<span data-stat="src" className="text-ink-mute" />
									</dd>
									<dt className="text-ink-mute">FRAMES</dt>
									<dd data-stat="frames">0</dd>
									<dt className="text-ink-mute">UP</dt>
									<dd data-stat="up">00:00</dd>
									<dt className="text-ink-mute">SMOOTH</dt>
									<dd data-stat="smooth">--</dd>
								</dl>
								<div className="mt-2 h-1 overflow-hidden rounded-full bg-hairline">
									<div data-bar className="h-full w-0 rounded-full bg-accent" />
								</div>
							</Panel>
						</div>
						<ol aria-hidden className="hidden space-y-0.5 px-3 pb-2 @[440px]:block">
							{Array.from({ length: LOG_LINES }, (_, i) => (
								<li key={i} className="flex h-4 gap-2 truncate">
									<span data-log-tag={i} className="shrink-0 text-accent" />
									<span data-log-msg={i} className="truncate text-ink-dim" />
								</li>
							))}
						</ol>
						{footer(false)}
					</motion.div>
				)}
			</AnimatePresence>
		</div>
	);
}

function Panel({ children }: { children: ReactNode }) {
	return (
		<section className="min-w-0 rounded-md bg-raised/40 p-2">
			{children}
		</section>
	);
}

function Segment({ children, className }: { children: ReactNode; className?: string }) {
	return <span className={cn("flex items-center px-2", className)}>{children}</span>;
}

function Divider({ className }: { className?: string }) {
	return (
		<span aria-hidden className={cn("flex items-center text-ink-mute", className)}>
			|
		</span>
	);
}
