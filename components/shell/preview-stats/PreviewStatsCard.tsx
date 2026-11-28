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
import { useUIStore, type StatsOffset } from "@/lib/store";
import { cn } from "@/lib/utils";
import { probeGpu } from "./probe-gpu";
import {
	clampOffset,
	STATS_DRAG_THRESHOLD,
	STATS_KEY_STEP,
	STATS_KEY_STEP_LARGE,
	STATS_NARROW_STAGE,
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
	from: StatsOffset;
	moved: boolean;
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
	defaultOffset,
}: {
	slug: string;
	stageRef: RefObject<HTMLElement | null>;
	paused: boolean;
	reducedMotion: boolean;
	epoch: string;
	defaultOffset: StatsOffset;
}) {
	const t = useTranslations("chrome.previewStats");
	const noteId = useId();
	const offset = useUIStore((s) => s.statsOffset);
	const setOffset = useUIStore((s) => s.setStatsOffset);
	const collapsedPref = useUIStore((s) => s.statsCollapsed);
	const setCollapsed = useUIStore((s) => s.setStatsCollapsed);

	const [narrow, setNarrow] = useState(false);
	const [onScreen, setOnScreen] = useState(true);
	const [docHidden, setDocHidden] = useState(false);
	const collapsed = collapsedPref ?? narrow;
	const runState: RunState =
		!onScreen || docHidden ? "idle" : paused ? "paused" : "running";

	const cardRef = useRef<HTMLDivElement>(null);
	const drag = useRef<Drag | null>(null);
	const liveOffset = useRef<StatsOffset | null>(null);
	const log = useRef<{ tag: string; msg: string }[]>([]);
	const lastRes = useRef("");
	const lastStats = useRef<FrameStats | null>(null);

	const { right: defaultRight, bottom: defaultBottom } = defaultOffset;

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

	const place = useCallback((): StatsOffset | null => {
		const stage = stageRef.current;
		const card = cardRef.current;
		if (!stage || !card) return null;
		if (stage.clientWidth === 0 || stage.clientHeight === 0) return null;
		const want = liveOffset.current ??
			offset ?? { right: defaultRight, bottom: defaultBottom };
		const clamped = clampOffset(
			want,
			stage.clientWidth,
			stage.clientHeight,
			card.offsetWidth,
			card.offsetHeight,
		);
		card.style.right = `${clamped.right}px`;
		card.style.bottom = `${clamped.bottom}px`;
		return clamped;
	}, [stageRef, offset, defaultRight, defaultBottom]);

	const placeRef = useRef(place);
	useEffect(() => {
		placeRef.current = place;
	});

	useLayoutEffect(() => {
		place();
	}, [place, collapsed]);

	useEffect(() => {
		const stage = stageRef.current;
		const card = cardRef.current;
		if (!stage || !card) return;
		const ro = new ResizeObserver(() => {
			const width = stage.clientWidth;
			if (width > 0) setNarrow(width < STATS_NARROW_STAGE);
			placeRef.current();
		});
		ro.observe(stage);
		ro.observe(card);
		const io = new IntersectionObserver(([entry]) => {
			if (entry) setOnScreen(entry.isIntersecting);
		});
		io.observe(stage);
		return () => {
			ro.disconnect();
			io.disconnect();
		};
	}, [stageRef]);

	useEffect(() => {
		const sync = () => setDocHidden(document.hidden);
		document.addEventListener("visibilitychange", sync);
		return () => document.removeEventListener("visibilitychange", sync);
	}, []);

	useEffect(() => {
		const gpu = probeGpu();
		write("gpu", gpu ?? "GPU n/a");
		cardRef.current
			?.querySelectorAll<HTMLElement>('[data-stat="gpu"]')
			.forEach((el) => {
				el.title = gpu ?? "";
			});
	}, [write, collapsed]);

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
		active: runState === "running",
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

	useEffect(() => {
		pushLog("LOOP", "sampling page paint");
	}, [pushLog]);

	useEffect(() => {
		renderLog();
		const stats = lastStats.current;
		if (stats) paint({ ...stats, hitch: null });
		if (runState !== "running") {
			write("fps", "--");
			write("ms", "--");
		}
	}, [collapsed, runState, renderLog, paint, write]);

	const currentOffset = (): StatsOffset => {
		const card = cardRef.current;
		return {
			right: card ? parseFloat(card.style.right) || defaultRight : defaultRight,
			bottom: card ? parseFloat(card.style.bottom) || defaultBottom : defaultBottom,
		};
	};

	const onPointerDown = (e: ReactPointerEvent<HTMLElement>) => {
		if (e.button !== 0) return;
		if ((e.target as HTMLElement).closest("[data-no-drag]")) return;
		drag.current = {
			id: e.pointerId,
			x: e.clientX,
			y: e.clientY,
			from: currentOffset(),
			moved: false,
		};
		e.currentTarget.setPointerCapture(e.pointerId);
	};

	const onPointerMove = (e: ReactPointerEvent<HTMLElement>) => {
		const d = drag.current;
		if (!d || d.id !== e.pointerId) return;
		const dx = e.clientX - d.x;
		const dy = e.clientY - d.y;
		if (!d.moved && Math.hypot(dx, dy) < STATS_DRAG_THRESHOLD) return;
		d.moved = true;
		liveOffset.current = { right: d.from.right - dx, bottom: d.from.bottom - dy };
		place();
	};

	const endDrag = (e: ReactPointerEvent<HTMLElement>) => {
		const d = drag.current;
		if (!d || d.id !== e.pointerId) return;
		drag.current = null;
		if (e.currentTarget.hasPointerCapture(e.pointerId)) {
			e.currentTarget.releasePointerCapture(e.pointerId);
		}
		if (!d.moved) return;
		const settled = place();
		liveOffset.current = null;
		if (settled) setOffset(settled);
	};

	const onGripKey = (e: ReactKeyboardEvent<HTMLButtonElement>) => {
		if (e.key === "Home") {
			e.preventDefault();
			setOffset(null);
			return;
		}
		const step = e.shiftKey ? STATS_KEY_STEP_LARGE : STATS_KEY_STEP;
		const cur = currentOffset();
		const moves: Record<string, StatsOffset> = {
			ArrowLeft: { right: cur.right + step, bottom: cur.bottom },
			ArrowRight: { right: cur.right - step, bottom: cur.bottom },
			ArrowUp: { right: cur.right, bottom: cur.bottom + step },
			ArrowDown: { right: cur.right, bottom: cur.bottom - step },
		};
		const next = moves[e.key];
		if (!next) return;
		e.preventDefault();
		const stage = stageRef.current;
		const card = cardRef.current;
		if (!stage || !card) return;
		setOffset(
			clampOffset(
				next,
				stage.clientWidth,
				stage.clientHeight,
				card.offsetWidth,
				card.offsetHeight,
			),
		);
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

	return (
		<div
			ref={cardRef}
			role="group"
			aria-label={t("groupAria")}
			aria-describedby={noteId}
			style={{ right: defaultRight, bottom: defaultBottom }}
			className={cn(
				"absolute z-10 select-none overflow-hidden rounded-lg border border-hairline bg-surface/85 font-display text-[11px] leading-snug text-ink shadow-lg shadow-black/20 backdrop-blur-md",
				collapsed ? "w-max max-w-[calc(100%-16px)]" : "@container w-[min(34rem,calc(100%-16px))]",
			)}
		>
			<p id={noteId} className="sr-only">
				{t("note")}
			</p>
			{!collapsed && (
				<>
					<div
						{...handle}
						className="flex cursor-grab touch-none items-center gap-2 border-b border-hairline px-2 py-1.5 active:cursor-grabbing"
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
								<span>FPS</span>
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
				</>
			)}
			<div
				{...(collapsed ? handle : {})}
				className={cn(
					"flex items-stretch whitespace-nowrap bg-raised/80 tabular-nums",
					collapsed && "cursor-grab touch-none active:cursor-grabbing",
				)}
			>
				{collapsed && <span className="flex items-center ps-1">{grip}</span>}
				<span title={t("note")} className="flex items-center bg-accent px-2 py-1 text-on-accent">
					[0] bench
				</span>
				{!collapsed && (
					<>
						<Segment className="hidden @[420px]:flex">
							<span data-stat="res">--</span>
						</Segment>
						<Divider className="hidden @[420px]:flex" />
					</>
				)}
				<Segment className="text-accent">
					<span data-stat="fps" data-digits>--</span>&nbsp;FPS
				</Segment>
				<Divider />
				<Segment className="text-ink-dim">
					<span data-stat="ms" data-digits>--</span>ms
				</Segment>
				<Divider />
				<Segment>{state}</Segment>
				{collapsed && <span className="ms-auto flex items-center pe-1">{toggle}</span>}
			</div>
		</div>
	);
}

function Panel({ children }: { children: ReactNode }) {
	return (
		<section className="min-w-0 rounded-md border border-hairline bg-panel/60 p-2">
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
