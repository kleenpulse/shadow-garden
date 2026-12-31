"use client";

import { type CSSProperties, type KeyboardEvent, type MouseEvent, type ReactNode, type UIEvent, useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { type DiffHunk, type DiffLine, type DiffStrings, type HunkVerdict, marksOf, partsOf, tally, WORDS } from "./diff-lines";
import { type Before, fadeAway, land, play, pour, remember, shatter, slideAway, springOf } from "./diff-motion";
import { cutOf, REACH, seamOf, veinsOf } from "./diff-shards";
import { Gold, inUnits, type Look, Tile } from "./diff-tile";

export type { DiffHunk, DiffLine, DiffLineKind, DiffStrings, HunkVerdict } from "./diff-lines";

type View = "unified" | "split";

export interface DiffReviewProps {
	hunks?: DiffHunk[];
	onAccept?: (hunk: DiffHunk) => void;
	onReject?: (hunk: DiffHunk) => void;
	onVerdict?: (hunk: DiffHunk, verdict: HunkVerdict) => void;
	defaultVerdicts?: Record<string, HunkVerdict>;
	defaultView?: View;
	renderText?: (line: DiffLine) => ReactNode;
	strings?: Partial<DiffStrings>;
	morphDuration?: number;
	stiffness?: number;
	damping?: number;
	stagger?: number;
	density?: "comfortable" | "compact";
	showLineNumbers?: boolean;
	contextLines?: number;
	collapseDecided?: boolean;
	addColor?: string;
	delColor?: string;
	seamColor?: string;
	accentColor?: string;
	reducedMotion?: boolean;
	className?: string;
}

const useBeforePaint = typeof window === "undefined" ? useEffect : useLayoutEffect;
const DOUBLE_CLICK = 400;
const PROGRESS = cutOf("progress");
const PROGRESS_LINE = seamOf("progress", PROGRESS, 1, 0.5);
const PROGRESS_VEINS = veinsOf("progress", PROGRESS, 1);
const SHEEN = [["#000", 0.4, 0], ["#808080", 0, 0.48], ["#fff", 0.56, 1]] as const;
const NONE: Record<string, HunkVerdict> = {};

const sectionOf = (node: Element) => node.closest<HTMLElement>("[data-hunk]");

interface Move {
	among?: HTMLElement | null;
	isReveal?: boolean;
	leave?: (air: HTMLElement) => void;
}

function inkOn(color: string) {
	if (!/^#[\da-f]{6}$/i.test(color)) return "#fff";
	const [r, g, b] = [1, 3, 5].map((at) => (Number.parseInt(color.slice(at, at + 2), 16) / 255) ** 2.2);
	return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.2 ? "#14101a" : "#fff";
}

const RING = "outline-offset-2 outline-(--accent) focus-visible:outline-2";
const BUTTON = `rounded-full px-3.5 py-1.5 text-xs font-medium transition-[background-color,opacity] forced-colors:outline forced-colors:not-focus-visible:outline-offset-0 ${RING}`;

export default function DiffReview({
	hunks = [],
	onAccept,
	onReject,
	onVerdict,
	defaultVerdicts = NONE,
	defaultView = "unified",
	renderText,
	strings,
	morphDuration = 380,
	stiffness = 420,
	damping = 38,
	stagger = 14,
	density = "comfortable",
	showLineNumbers = true,
	contextLines = 3,
	collapseDecided = false,
	addColor = "#4ade80",
	delColor = "#f87171",
	seamColor = "#d9a441",
	accentColor = "#a855f7",
	reducedMotion = false,
	className,
}: DiffReviewProps) {
	const root = useRef<HTMLDivElement>(null);
	const layer = useRef<HTMLDivElement>(null);
	const gold = useId();
	const before = useRef<Before | null>(null);
	const falls = useRef<(() => void)[]>([]);
	const poured = useRef<HTMLElement | null>(null);
	const pressed = useRef({ id: "", time: 0 });
	const [view, setView] = useState<View>(defaultView);
	const [verdicts, setVerdicts] = useState(defaultVerdicts);
	const [unfolded, setUnfolded] = useState<Record<string, boolean>>({});
	const [shape, setShape] = useState({ contextLines, density, showLineNumbers, collapseDecided });

	const change = useCallback(
		(update: () => void, { among = root.current, isReveal = false, leave }: Move = {}) => {
			if (!reducedMotion && root.current && layer.current && among) {
				const bodies = [...among.querySelectorAll<HTMLElement>("[data-body]")];
				before.current = remember(root.current, bodies, before.current);
				leave?.(layer.current);
				[root.current, ...bodies].forEach(land);
				if (!isReveal) for (const body of bodies) body.dataset.settled = "";
			}
			update();
		},
		[reducedMotion],
	);

	useBeforePaint(() => {
		const past = before.current;
		before.current = null;
		if (!past || !root.current) return;
		play(root.current, past, springOf(stiffness, damping), morphDuration);
		for (const fall of falls.current.splice(0)) fall();
		if (poured.current) pour(poured.current, morphDuration);
		poured.current = null;
		for (const body of past.scenes.keys()) delete body.dataset.settled;
	});

	const turn = useCallback(
		(next: View) => {
			if (next === view) return;
			const leave = (air: HTMLElement) => {
				if (root.current) falls.current.push(slideAway(root.current, air, springOf(stiffness, damping)));
			};
			change(() => setView(next), { leave });
		},
		[change, view, stiffness, damping],
	);
	const seenView = useRef(defaultView);
	useEffect(() => {
		if (seenView.current === defaultView) return;
		seenView.current = defaultView;
		turn(defaultView);
	}, [turn, defaultView]);
	useEffect(() => {
		const next = { contextLines, density, showLineNumbers, collapseDecided };
		if (Object.entries(next).some(([name, value]) => shape[name as keyof typeof shape] !== value)) change(() => setShape(next), { isReveal: true });
	}, [change, shape, contextLines, density, showLineNumbers, collapseDecided]);

	const words = useMemo(() => ({ ...WORDS, ...strings }), [strings]);
	const onUnfold = useCallback(
		(fold: string, button: HTMLElement) => {
			const among = sectionOf(button);
			change(() => setUnfolded((all) => ({ ...all, [fold]: true })), { among, isReveal: true });
			among?.focus({ preventScroll: true });
		},
		[change],
	);
	const look = useMemo<Look>(
		() => ({ gold, isCompact: shape.density === "compact", showLineNumbers: shape.showLineNumbers, words, unfolded, onUnfold, renderText }),
		[gold, shape, words, unfolded, onUnfold, renderText],
	);
	const shown = useMemo(
		() => hunks.map((hunk) => ({ hunk, count: tally(hunk.lines), marks: marksOf(hunk), parts: partsOf(hunk.lines, shape.contextLines) })),
		[hunks, shape.contextLines],
	);
	const verdictOf = (hunk: DiffHunk) => verdicts[hunk.id] ?? "pending";
	const done = hunks.filter((hunk) => verdictOf(hunk) !== "pending").length;
	const sum = shown.reduce((all, { count }) => ({ add: all.add + count.add, del: all.del + count.del }), { add: 0, del: 0 });

	const press = (event: MouseEvent<HTMLElement>, hunk: DiffHunk, verdict: HunkVerdict) => {
		const { id, time } = pressed.current;
		if (event.detail > 0 && id === hunk.id && event.timeStamp - time < DOUBLE_CLICK) return;
		pressed.current = { id: hunk.id, time: event.timeStamp };
		rule(sectionOf(event.currentTarget), hunk, verdict);
	};

	const rule = (among: HTMLElement | null, hunk: DiffHunk, verdict: HunkVerdict) => {
		if (!among || verdictOf(hunk) === verdict) return;
		const leave = (air: HTMLElement) => {
			if (verdict === "accepted") poured.current = among;
			if (verdict === "pending") return;
			const lost = verdict === "accepted" ? "[data-tone=del]" : "[data-tone=add]";
			const rest = shape.collapseDecided ? fadeAway(among, lost, air, morphDuration) : slideAway(among, air, springOf(stiffness, damping));
			falls.current.push(shatter([...among.querySelectorAll<HTMLElement>(lost)], air, morphDuration), rest);
		};
		change(() => setVerdicts((all) => ({ ...all, [hunk.id]: verdict })), { among, leave });
		among.focus({ preventScroll: true });
		onVerdict?.(hunk, verdict);
		if (verdict === "accepted") onAccept?.(hunk);
		if (verdict === "rejected") onReject?.(hunk);
	};

	const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
		const from = event.target as HTMLElement;
		if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey || from.closest("input, textarea, select, [contenteditable]")) return;
		const sections = [...(root.current?.querySelectorAll<HTMLElement>("[data-hunk]") ?? [])];
		const at = sections.findIndex((section) => section.contains(from));
		const key = event.key.toLowerCase();
		const next = key === "j" ? sections[at + 1] : key === "k" ? sections[at - 1] : undefined;
		if (next) {
			next.focus({ preventScroll: true });
			next.scrollIntoView({ block: "nearest", behavior: reducedMotion ? "auto" : "smooth" });
			event.preventDefault();
			return;
		}
		const verdict = ({ a: "accepted", r: "rejected", x: "rejected", u: "pending" } as const)[key];
		if (!verdict || event.repeat || at < 0) return;
		rule(sections[at], hunks[at], verdict);
		event.preventDefault();
	};

	const style = {
		"--accent": accentColor,
		"--on-accent": inkOn(accentColor),
		"--add": addColor,
		"--del": delColor,
		"--seam": seamColor,
		"--morph": `${reducedMotion ? 0 : morphDuration}ms`,
		"--reveal": `${reducedMotion ? 0 : morphDuration / 2}ms`,
		"--stagger": `${reducedMotion ? 0 : stagger}ms`,
	} as CSSProperties;

	return (
		<div
			ref={root}
			onKeyDown={onKeyDown}
			style={style}
			className={cn(
				"relative isolate @container/diff w-full px-3 text-(--ink)",
				"[--accent-ink:color-mix(in_oklab,var(--accent)_72%,black)] [--add-ink:color-mix(in_oklab,var(--add)_50%,black)] [--del-ink:color-mix(in_oklab,var(--del)_66%,black)] dark:[--accent-ink:color-mix(in_oklab,var(--accent)_62%,white)] dark:[--add-ink:var(--add)] dark:[--del-ink:color-mix(in_oklab,var(--del)_72%,white)]",
				"[--unit:--spacing(0.25)] [--bed:#8d7f6c] [--clay:#c9a27f] [--foot:#a98a6d] [--glaze:#f6f2e8] [--ink:#25262d] [--shine:#fff] dark:[--bed:#040507] dark:[--clay:#7d6350] dark:[--foot:#3a2e27] dark:[--glaze:#222836] dark:[--ink:#e3e6ef] dark:[--shine:#4b556e]",
				"[--cloud:#ffffff99] [--speck:#8a6a4a66] dark:[--cloud:#93a5cc1f] dark:[--speck:#0a0c12b3]",
				reducedMotion && "**:transition-none!",
				className,
			)}
		>
			<div className="relative flex flex-wrap items-center justify-between gap-x-6 gap-y-3 pb-4">
				<div className="flex items-baseline gap-3 text-sm">
					<span className="font-medium">{words.title}</span>
					<Count {...sum} />
				</div>
				<div className="flex items-center gap-4">
					<span aria-live="polite" dir="auto" className={cn("text-xs", done === hunks.length && done > 0 ? "text-(--accent-ink)" : "opacity-65")}>
						{words.reviewed(done, hunks.length)}
					</span>
					<div role="group" aria-label={words.layout} className="relative grid grid-cols-2 rounded-full bg-current/8 p-0.5">
						<span data-slide={1} aria-hidden className={cn("absolute inset-y-0.5 w-[calc(50%-2px)] rounded-full bg-(--accent) forced-colors:bg-[color:Highlight]", view === "split" ? "start-1/2" : "start-0.5")} />
						{(["unified", "split"] as const).map((mode) => (
							<button
								key={mode}
								type="button"
								aria-pressed={view === mode}
								onClick={() => turn(mode)}
								className={cn("relative rounded-full px-3 py-1 text-xs font-medium transition-[color,opacity] duration-(--morph)", RING, view === mode ? "text-(--on-accent) forced-color-adjust-none forced-colors:text-[color:HighlightText]" : "opacity-65 hover:opacity-100")}
							>
								{words[mode]}
							</button>
						))}
					</div>
				</div>
				<Progress gold={gold} share={hunks.length > 0 ? done / hunks.length : 0} />
				<svg aria-hidden className="absolute size-0">
					{[0, 1].map((side) => (
						<linearGradient key={side} id={`${gold}${side}`} gradientUnits="userSpaceOnUse" spreadMethod="reflect" x1={side * 100} x2={21 + side * 50}>
							{SHEEN.map(([tone, share, at]) => (
								<stop key={at} offset={at} stopColor={tone} stopOpacity={share} />
							))}
						</linearGradient>
					))}
				</svg>
			</div>

			<div className="grid gap-7 pt-5">
				{shown.map(({ hunk, count, marks, parts }) => {
					const verdict = verdictOf(hunk);
					const isOpen = !shape.collapseDecided || verdict === "pending";
					const isSplit = view === "split" && verdict === "pending";
					const slash = hunk.file.lastIndexOf("/") + 1;
					return (
						<section
							key={hunk.id}
							data-hunk={hunk.id}
							data-verdict={verdict}
							tabIndex={-1}
							aria-label={hunk.header ? `${hunk.file} ${hunk.header}` : hunk.file}
							className="group/hunk min-w-0 rounded-xl outline-offset-8 outline-(--accent) focus-visible:outline-2"
						>
							<div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 ps-1 pb-2.5">
								<div className="flex min-w-0 flex-wrap items-baseline gap-x-3 font-mono text-[length:--spacing(3.25)]">
									<span dir="ltr" className="min-w-0 [overflow-wrap:anywhere]">
										<span className="opacity-65">{hunk.file.slice(0, slash)}</span>
										{hunk.file.slice(slash)}
									</span>
									{hunk.header ? <span dir="ltr" className="text-xs opacity-65">{hunk.header}</span> : null}
									<Count {...count} />
								</div>
								<div className="ms-auto flex items-center gap-1.5">
									{verdict === "pending" ? (
										<>
											<button type="button" data-verb="reject" aria-keyshortcuts="r" onClick={(event) => press(event, hunk, "rejected")} className={cn(BUTTON, "bg-current/8 hover:bg-current/15")}>
												{words.reject}
											</button>
											<button type="button" data-verb="accept" aria-keyshortcuts="a" onClick={(event) => press(event, hunk, "accepted")} className={cn(BUTTON, "bg-(--accent) text-(--on-accent) hover:opacity-90")}>
												{words.accept}
											</button>
										</>
									) : (
										<>
											<button type="button" data-verb="undo" aria-keyshortcuts="u" onClick={(event) => press(event, hunk, "pending")} className={cn(BUTTON, "bg-current/8 hover:bg-current/15")}>
												{words.undo}
											</button>
											<span className={cn("px-2.5 text-xs font-medium", verdict === "accepted" ? "text-(--add-ink)" : "text-(--del-ink)")}>{verdict === "accepted" ? words.accepted : words.rejected}</span>
										</>
									)}
								</div>
							</div>
							<div data-body={hunk.id} dir="ltr" inert={!isOpen} className={cn("relative -mx-3 px-3 [contain:layout]", isSplit && "grid gap-3 @lg/diff:grid-cols-2", !isOpen && "-mt-2 h-0 overflow-clip")}>
								{(isSplit ? (["old", "new"] as const) : (["whole"] as const)).map((column) => (
									<Port key={column} column={column}>
										<Tile name={hunk.id} parts={parts} marks={marks} verdict={verdict} column={column} look={look} />
									</Port>
								))}
							</div>
						</section>
					);
				})}
			</div>
			<div ref={layer} dir="ltr" aria-hidden inert className="pointer-events-none absolute inset-0 z-3 overflow-clip forced-colors:invisible" />
		</div>
	);
}

const echoes = new WeakMap<Element, number>();

function follow({ currentTarget: port }: UIEvent<HTMLDivElement>) {
	const isEcho = echoes.get(port) === port.scrollLeft;
	echoes.delete(port);
	if (isEcho) return;
	for (const other of port.parentElement?.querySelectorAll("[data-port]") ?? []) {
		const was = other.scrollLeft;
		if (other === port || Math.abs(was - port.scrollLeft) < 1) continue;
		other.scrollLeft = port.scrollLeft;
		if (other.scrollLeft !== was) echoes.set(other, other.scrollLeft);
	}
}

function Port({ column, children }: { column: string; children: ReactNode }) {
	return (
		<div data-port={column} data-fly="port" onScroll={follow} className="isolate -mx-2 -mt-2 -mb-3 min-w-0 overflow-x-auto px-2 pt-2 pb-3 outline-(--accent) [scrollbar-color:color-mix(in_oklab,currentColor_30%,transparent)_transparent] [scrollbar-width:thin] focus-visible:rounded-xl focus-visible:outline-2">
			{children}
		</div>
	);
}

function Count({ add, del }: { add: number; del: number }) {
	return (
		<span dir="ltr" className="font-mono text-xs whitespace-nowrap">
			<span className="text-(--add-ink)">+{add}</span> <span className="text-(--del-ink)">−{del}</span>
		</span>
	);
}

function Progress({ gold, share }: { gold: string; share: number }) {
	const line = (ink: string, className = "", start = 0, sheen?: string) => (
		<svg viewBox={`0 ${-REACH} 100 ${REACH * 2 + 1}`} preserveAspectRatio="none" fill="none" stroke={ink} className={cn("absolute inset-y-0 size-full", className)} style={{ insetInlineStart: `${start}%` }}>
			{sheen ? <Gold d={PROGRESS_LINE} sheen={sheen} /> : <path d={PROGRESS_LINE} fill={ink} stroke="none" />}
			<path d={PROGRESS_VEINS.trunks + PROGRESS_VEINS.tips} vectorEffect="non-scaling-stroke" />
		</svg>
	);
	const rest = (1 - share) * 100;
	return (
		<span aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 overflow-x-clip" style={{ height: inUnits(REACH * 2 + 1), marginBottom: inUnits(-REACH) }}>
			{line("currentColor", "opacity-20")}
			<span data-slide={2} className="absolute inset-y-0 w-full overflow-clip" style={{ insetInlineStart: `${-rest}%` }}>
				{line("var(--seam)", "", rest, `${gold}0`)}
			</span>
		</span>
	);
}
