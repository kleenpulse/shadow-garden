"use client";

import { type CSSProperties, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { useAnimationLoop } from "@/hooks/use-animation-loop";
import { Bail, MachineFront } from "./ledger-machine";
import { type Layout, linesOf, PrintedEvent, Row, worstOf } from "./ledger-paper";
import { drive, feedBy, isAtRest, type Machine, newPress, putUnderHead, settleIn, show } from "./ledger-press";
import { advance, columnsIn, deliver, follow, type LedgerEntry, type LedgerStrings, type Printed, startStream, WORDS } from "./ledger-stream";

export type { LedgerEntry, LedgerSeverity, LedgerStrings } from "./ledger-stream";

export interface LedgerProps {
	entries?: LedgerEntry[];
	speed?: number;
	charsPerSecond?: number;
	entryGap?: number;
	jitter?: number;
	maxEntries?: number;
	scrollback?: number;
	group?: boolean;
	showTimestamps?: boolean;
	caret?: boolean;
	loop?: boolean;
	replay?: boolean;
	density?: "comfortable" | "compact";
	accentColor?: string;
	warnColor?: string;
	denyColor?: string;
	barColor?: string;
	strings?: Partial<LedgerStrings>;
	paused?: boolean;
	reducedMotion?: boolean;
	className?: string;
}

interface Sheet {
	events: Printed[];
	shown: number;
	isFed: boolean;
	isDone: boolean;
}

const useBeforePaint = typeof window === "undefined" ? useEffect : useLayoutEffect;
const NONE: LedgerEntry[] = [];
const BLANK: Sheet = { events: [], shown: 0, isFed: true, isDone: false };
const FOOT = 14;
const SPARE = 3;
const RULER = "0".repeat(50);
const LAZY = 12;
const READING = 1000;
const SMALL = 480;

const SEAM = "linear-gradient(var(--seam),var(--seam))";

const inUnits = (count: number) => `calc(var(--unit) * ${count})`;
const isTurned = (node: HTMLElement) => getComputedStyle(node).direction === "rtl";
const limit = (value: number, low: number, high: number, usual: number) => Math.min(high, Math.max(low, Number.isFinite(value) ? value : usual));

function trim(events: Printed[], keep: number, isRead: boolean) {
	const most = isRead ? keep + READING : keep;
	return events.length > most + Math.max(LAZY, keep / 4) ? events.slice(-most) : events;
}

function inkOn(color: string) {
	if (!/^#[\da-f]{6}$/i.test(color)) return "#fff";
	const [r, g, b] = [1, 3, 5].map((at) => (Number.parseInt(color.slice(at, at + 2), 16) / 255) ** 2.2);
	return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.2 ? "#14101a" : "#fff";
}

export default function Ledger({
	entries = NONE,
	speed = 1,
	charsPerSecond = 90,
	entryGap = 520,
	jitter = 0.35,
	maxEntries = 12,
	scrollback = 60,
	group = true,
	showTimestamps = true,
	caret = true,
	loop = true,
	replay = true,
	density = "comfortable",
	accentColor = "#a855f7",
	warnColor = "#f0a830",
	denyColor = "#f87171",
	barColor = "#6fae82",
	strings,
	paused = false,
	reducedMotion = false,
	className,
}: LedgerProps) {
	const root = useRef<HTMLDivElement>(null);
	const scroller = useRef<HTMLDivElement>(null);
	const paper = useRef<HTMLDivElement>(null);
	const ruler = useRef<HTMLSpanElement>(null);
	const machine = useRef<Machine | null>(null);
	const stream = useRef(startStream(entries.length));
	const press = useRef(newPress());
	const seen = useRef(entries);
	const isPinned = useRef(true);
	const place = useRef(0);
	const last = useRef<{ node: HTMLElement; top: number; tail: number; layout: Layout } | null>(null);

	const [sheet, setSheet] = useState<Sheet>(BLANK);
	const [size, setSize] = useState({ columns: 74, width: 0, unit: 1, isSmall: false, isRtl: false });
	const [reading, setReading] = useState({ isAway: false, unread: 0 });

	const most = Math.round(limit(maxEntries, 1, 200, 12));
	const keep = most + Math.round(limit(scrollback, 0, 5000, 60));
	const pause = limit(entryGap, 0, 600000, 520);
	const tempo = { speed: limit(speed, 0.01, 50, 1), charsPerSecond: limit(charsPerSecond, 1, 20000, 90), entryGap: pause, jitter: limit(jitter, 0, 1, 0.35) };
	const isCompact = density === "compact";
	const high = isCompact ? 20 : 26;
	const [strip, pad] = size.isSmall ? [16, 6] : [24, 8];
	const words = useMemo(() => ({ ...WORDS, ...strings }), [strings]);
	const sourceWidth = useMemo(() => Math.min(14, entries.reduce((most, entry) => Math.max(most, columnsIn(entry.source)), 4)) + 2, [entries]);
	const layout = useMemo<Layout>(() => ({ columns: size.columns, isGrouped: group, hasTime: showTimestamps, sourceWidth }), [size.columns, group, showTimestamps, sourceWidth]);
	const delivered = useMemo<Sheet | null>(() => {
		if (!reducedMotion) return null;
		const events = deliver(startStream(), entries, pause).slice(-keep);
		return { events, shown: Number.POSITIVE_INFINITY, isFed: true, isDone: true };
	}, [reducedMotion, entries, pause, keep]);
	const page = delivered ?? sheet;
	const worst = useMemo(() => worstOf(page.events), [page.events]);

	const live = useRef({ ...tempo, entries, loop, replay, layout, high, size, reducedMotion, caret, keep });
	useBeforePaint(() => {
		live.current = { ...tempo, entries, loop, replay, layout, high, size, reducedMotion, caret, keep };
	});

	const onFrame = ({ dt, elapsed }: { dt: number; elapsed: number }) => {
		const now = live.current;
		if (!machine.current || now.reducedMotion) return false;
		if (seen.current !== now.entries) {
			seen.current = now.entries;
			if (!follow(stream.current, now.entries)) {
				stream.current = startStream(now.entries.length);
				const { home, x, lamp } = press.current;
				press.current = { ...newPress(), home, x, lamp };
				last.current = null;
				setSheet(BLANK);
				setReading((all) => ({ ...all, unread: 0 }));
				return;
			}
		}
		if (now.entries.length === 0) return false;
		if (!now.replay && stream.current.total === 0) {
			const events = deliver(stream.current, now.entries.slice(0, stream.current.first));
			if (events.length > 0) {
				setSheet({ ...BLANK, events: events.slice(-now.keep), shown: Number.POSITIVE_INFINITY });
				return;
			}
		}
		const [flow, tool] = [stream.current, press.current];
		const started = dt > 0 ? advance(flow, now.entries, now, dt) : [];
		const event = flow.last;
		const lines = event ? linesOf(event, now.layout) : [];
		const signs = lines.reduce((sum, line) => sum + line.text.length, 0);
		const long = event?.entry.text.length ?? 0;
		const cell = now.size.width / Math.max(1, now.size.columns);
		const reach = Math.max(4500, 3 * now.charsPerSecond * now.speed * flow.rate * cell);
		const isPast = tool.line?.owner !== event?.key;
		const isLineDone = drive(tool, dt, isPast || long === 0 ? Number.POSITIVE_INFINITY : (flow.chars / long) * signs, reach, now.high * now.size.unit);
		if (started.length > 0) {
			tool.isBusy = true;
			setSheet((all) => ({ events: trim([...all.events, ...started], now.keep, !isPinned.current), shown: 1, isFed: false, isDone: false }));
			if (!isPinned.current) {
				place.current = scroller.current?.scrollTop ?? 0;
				setReading((all) => ({ ...all, unread: all.unread + started.length }));
			}
		} else if (isLineDone && !tool.isBusy) {
			tool.isBusy = true;
			setSheet((all) => (all.shown < lines.length ? { ...all, shown: all.shown + 1 } : { ...all, isFed: true }));
		}
		const { caret: mark } = machine.current;
		if (mark) mark.style.opacity = flow.isDone ? "0" : flow.isTyping || elapsed % 1 < 0.5 ? "0.85" : "0";
		show(tool, machine.current, now.size.width, now.size.isRtl);
		if (dt === 0 || !flow.isDone || !isAtRest(tool)) return;
		setSheet((all) => (all.isDone ? all : { ...all, isDone: true }));
		return false;
	};

	const onResize = useCallback(() => {
		const [box, sheetBox, rule] = [scroller.current, paper.current, ruler.current];
		if (!box || !sheetBox || !rule || !root.current) return;
		root.current.style.setProperty("--left", `${sheetBox.parentElement?.offsetLeft ?? 0}px`);
		const unit = Number.parseFloat(getComputedStyle(rule).height) / 100 || 1;
		const width = sheetBox.offsetWidth - 2 * strip * unit;
		const next = { columns: Math.max(16, Math.floor(((width - 2 * pad * unit) * 50) / Math.max(1, rule.offsetWidth))), width, unit, isSmall: root.current.offsetWidth < SMALL * unit, isRtl: isTurned(box) };
		setSize((all) => (Object.entries(next).every(([name, value]) => all[name as keyof typeof all] === value) ? all : next));
		if (isPinned.current) box.scrollTop = box.scrollHeight;
	}, [strip, pad]);

	const handle = useAnimationLoop({ target: root, resizesWith: ruler, halted: paused || reducedMotion, haltOffscreen: true, onResize, onFrame: (info) => onFrame(info) });

	useBeforePaint(onResize, [onResize, density]);
	useEffect(() => {
		if (!paused && !reducedMotion) handle.start();
	}, [handle, paused, reducedMotion, entries, loop]);

	useBeforePaint(() => {
		const [box, sheetBox] = [scroller.current, paper.current];
		if (!root.current || !box || !sheetBox) return;
		const pick = (name: string) => root.current?.querySelector<HTMLElement>(`[data-${name}]`) as HTMLElement;
		machine.current = { paper: sheetBox, head: pick("head"), lamp: pick("lamp"), caret: pick("caret"), knobs: [...root.current.querySelectorAll<HTMLElement>("[data-knob]")] };
		const tool = press.current;
		if (isTurned(box) !== size.isRtl) onResize();
		settleIn(tool, pad * size.unit, reducedMotion);
		if (machine.current.caret && reducedMotion) machine.current.caret.style.opacity = "0";
		const events = sheetBox.querySelectorAll<HTMLElement>("[data-event]");
		const node = events[events.length - 1];
		const event = page.events[page.events.length - 1];
		const isStruck = node && event && !page.isFed;
		putUnderHead(tool, event?.key ?? "", isStruck ? node.querySelectorAll<HTMLElement>("[data-line]")[page.shown - 1] : null, isStruck ? linesOf(event, layout)[page.shown - 1] : null, size.isRtl);
		const [tall, end, past] = [sheetBox.offsetHeight, box.scrollHeight, last.current];
		const isOnward = past?.layout === layout && past.node.isConnected;
		const risen = isOnward ? past.top - past.node.offsetTop : 0;
		if (isOnward && isPinned.current && !reducedMotion) feedBy(tool, tall - past.node.offsetTop - past.tail);
		last.current = node ? { node, top: node.offsetTop, tail: tall - node.offsetTop, layout } : null;
		if (isPinned.current) box.scrollTop = end;
		else if (risen > 0) box.scrollTop = Math.max(0, place.current - risen);
		tool.isBusy = false;
		show(tool, machine.current, size.width, size.isRtl);
	}, [page, layout, size, reducedMotion, high, pad, most, onResize]);

	const onScroll = () => {
		const box = scroller.current;
		if (!box) return;
		const isAtEnd = box.scrollHeight - box.scrollTop - box.clientHeight < 24;
		if (isAtEnd === isPinned.current) return;
		isPinned.current = isAtEnd;
		setReading({ isAway: !isAtEnd, unread: 0 });
	};

	const onCatchUp = () => {
		const box = scroller.current;
		if (!box) return;
		const way = box.scrollHeight - box.clientHeight - box.scrollTop;
		isPinned.current = true;
		box.scrollTop = box.scrollHeight;
		if (!reducedMotion && !paused) feedBy(press.current, Math.min(way, box.clientHeight), true);
		if (machine.current) show(press.current, machine.current, size.width, size.isRtl);
		setReading({ isAway: false, unread: 0 });
		box.focus({ preventScroll: true });
	};

	const rows = page.events.reduce((sum, event, i) => sum + Math.min(linesOf(event, layout).length, i === page.events.length - 1 ? page.shown : Number.POSITIVE_INFINITY), 0) + (page.isFed ? 1 : 0);
	const newest = page.events.at(-1);
	const light = newest?.entry.severity === "deny" ? "var(--deny)" : newest?.entry.severity === "warn" ? "var(--warn)" : "var(--ok)";
	const style = { "--seams": `${SEAM},${SEAM}`, "--line": inUnits(high), "--strip": inUnits(strip), "--pad": inUnits(pad), "--foot": inUnits(FOOT), "--ok": accentColor, "--on-ok": inkOn(accentColor), "--warn": warnColor, "--deny": denyColor, "--bar": barColor } as CSSProperties;

	return (
		<div
			ref={root}
			style={style}
			className={cn(
				"isolate flex h-full w-full flex-col justify-center",
				"[--unit:--spacing(0.25)] [--case-dim:#c9c2b2] [--case-lit:#f4f0e6] [--case-rim:#fffdf6] [--case:#e2dccd] [--dusk:.1] [--head-lit:#4a4850] [--head:#2f2e35] [--ink:#25232b] [--label:#4a463d] [--led-off:#a89f8c] [--left:20px] [--paper:#fbf8ee] [--ribbon:#1d1c21] [--rubber-dim:#1a191d] [--rubber-lit:#5a5862] [--rubber:#2d2c32] [--seam:#25232b33] [--shade:74_62_44] [--steel-dim:#8b857a] [--steel-lit:#fff] [--steel:#cfc9bd] [--void:#9a907b] [--wheel-ink:#f4f0e6] [--wheel:#2f2e35] [--window:#1d1c21]",
				"dark:[--case-dim:#141519] dark:[--case-lit:#33353e] dark:[--case-rim:#4b4e5a] dark:[--case:#212329] dark:[--dusk:.3] dark:[--head-lit:#4b4e5a] dark:[--head:#26272e] dark:[--ink:#17161b] dark:[--label:#c3c5cf] dark:[--led-off:#4b4e5a] dark:[--paper:#dcd8c8] dark:[--ribbon:#101014] dark:[--rubber-dim:#08080a] dark:[--rubber-lit:#3f414c] dark:[--rubber:#17181c] dark:[--seam:#17161b33] dark:[--shade:5_5_10] dark:[--steel-dim:#23242b] dark:[--steel-lit:#8b8f9f] dark:[--steel:#4d505c] dark:[--void:#15151a] dark:[--wheel-ink:#e6e3d8] dark:[--wheel:#0d0d11] dark:[--window:#000]",
				className,
			)}
		>
			<div className="relative flex min-h-0 flex-col">
				<Bail />
				<div className="relative min-h-0 shrink overflow-clip" style={{ flexBasis: `calc(var(--line) * ${most} + var(--foot))` }}>
					<div aria-hidden className="absolute inset-y-0 left-0 w-(--left) bg-[radial-gradient(100%_60%_at_100%_62%,rgb(var(--shade)/.34),transparent)]" />
					<div aria-hidden className="absolute inset-y-0 right-0 w-(--left) bg-[radial-gradient(100%_60%_at_0_62%,rgb(var(--shade)/.34),transparent)]" />
					<div
						ref={scroller}
						role="log"
						aria-live="polite"
						aria-label={words.label}
						tabIndex={0}
						onScroll={onScroll}
						className="peer absolute inset-0 overflow-y-auto px-3 sm:px-5 outline-none [overflow-anchor:none] [scrollbar-color:color-mix(in_oklab,currentColor_30%,transparent)_transparent] [scrollbar-gutter:stable_both-edges] [scrollbar-width:thin]"
					>
						<div className="relative overflow-clip" style={{ minHeight: "100%", height: `calc(var(--line) * ${rows} + var(--foot))` }}>
							<div ref={paper} className="absolute inset-x-0 bottom-0 bg-(--paper) font-mono text-(--ink) will-change-transform" style={{ fontSize: inUnits(isCompact ? 12 : size.isSmall ? 13 : 14) }}>
								<span ref={ruler} aria-hidden className="invisible absolute h-25 [&:dir(rtl)]:py-px">
									{RULER}
								</span>
								{Array.from({ length: most + SPARE }, (_, i) => (
									<Row key={i} className="bg-(--paper)" />
								))}
								{page.events.map((event, i) => (
									<PrintedEvent key={event.key} printed={event} layout={layout} shown={i === page.events.length - 1 ? page.shown : Number.POSITIVE_INFINITY} worst={worst.get(event.run) ?? "info"} words={words} />
								))}
								{page.isFed ? <Row className="bg-(--paper)" /> : null}
								<div className="h-(--foot) bg-(--paper)" />
							</div>
						</div>
					</div>
					<div aria-hidden className="pointer-events-none absolute inset-y-0 inset-x-(--left) overflow-clip">
						<div data-lamp className="absolute inset-y-0 -left-[calc(100%-24px)] w-[200%] bg-[linear-gradient(90deg,rgb(var(--shade)/var(--dusk)),rgb(var(--shade)/0)_50%,rgb(var(--shade)/var(--dusk)))] will-change-transform" />
						<div className="absolute inset-x-0 top-0 h-[26px] bg-[linear-gradient(rgb(var(--shade)/.75),transparent)]" />
						<div className="absolute inset-0 bg-[linear-gradient(rgb(var(--shade)/.14),transparent)]" />
						<div className="absolute inset-x-0 bottom-0 h-6 bg-[linear-gradient(transparent,rgb(var(--shade)/.55))]" />
						<div className="absolute inset-y-0 left-0 w-px bg-[#fff4]" />
						<div className="absolute inset-y-0 right-0 w-px bg-[#fff2]" />
					</div>
					<div aria-hidden className="pointer-events-none absolute inset-0 z-1 -outline-offset-2 outline-(--ok) peer-focus-visible:outline-2" />
				</div>
				<div aria-hidden className="absolute inset-x-(--left) -top-[0.5px] h-[1.5px] bg-[color-mix(in_oklab,rgb(var(--shade))_45%,var(--paper))]" />
				<MachineFront state={paused ? "held" : page.isDone ? "complete" : "live"} light={light} count={newest?.number ?? 0} unread={reading.unread} isAway={reading.isAway} hasCaret={caret} words={words} onCatchUp={onCatchUp} />
			</div>
		</div>
	);
}
