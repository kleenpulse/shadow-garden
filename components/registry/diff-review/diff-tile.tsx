import { type CSSProperties, memo, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { columnAt, type DiffLine, type DiffStrings, type HunkVerdict, type Marks, type Part, type Run } from "./diff-lines";
import { type Cut, cutOf, edgeOf, lineOf, REACH, seamOf, seeded, specksOf, veinsOf } from "./diff-shards";

export interface Look {
	gold: string;
	isCompact: boolean;
	showLineNumbers: boolean;
	words: DiffStrings;
	unfolded: Record<string, boolean>;
	onUnfold: (fold: string, button: HTMLElement) => void;
	renderText?: (line: DiffLine) => ReactNode;
}

export type Column = "whole" | "old" | "new";

interface Stone {
	key: string;
	tone: "slab" | "add" | "del" | "hole";
	runs: Run[];
	crack: string | null;
	rows: number;
}

const PAD = 6;
const GAP = { pending: 7, accepted: 3, rejected: 1 } as const;
const STAGGER_CAP = 12;

export const inUnits = (count: number) => `calc(var(--unit) * ${count})`;

const rowsIn = (runs: Run[]) => runs.reduce((sum, run) => sum + run.lines.length, 0);

function stonesOf(parts: Part[], verdict: HunkVerdict, column: Column): Stone[] {
	const stones: Stone[] = [];
	for (const [i, part] of parts.entries()) {
		if (part.kind === "slab") {
			const before = i > 0 && stones.length > 0 ? parts[i - 1].key : null;
			stones.push({ key: part.key, tone: "slab", runs: part.runs, crack: before, rows: 0 });
			continue;
		}
		const lost = verdict === "accepted" ? "del" : verdict === "rejected" ? "add" : null;
		if (column === "whole") {
			for (const { kind, run } of part.shards) {
				if (kind !== lost) stones.push({ key: run.key, tone: kind, runs: [run], crack: stones.length > 0 ? part.key : null, rows: 0 });
			}
			continue;
		}
		const of = (kind: "add" | "del") => part.shards.filter((shard) => shard.kind === kind).map((shard) => shard.run);
		const [dels, adds] = [of("del"), of("add")];
		const runs = column === "old" ? dels : adds;
		const tone = runs.length === 0 ? "hole" : column === "old" ? "del" : "add";
		stones.push({ key: runs[0]?.key ?? `${part.key}/hole`, tone, runs, crack: stones.length > 0 ? part.key : null, rows: Math.max(rowsIn(dels), rowsIn(adds)) });
	}
	return stones;
}

interface TileProps {
	name: string;
	parts: Part[];
	marks: Marks;
	verdict: HunkVerdict;
	column: Column;
	look: Look;
}

export const Tile = memo(function Tile({ name, parts, marks, verdict, column, look }: TileProps) {
	const stones = stonesOf(parts, verdict, column);
	const row = look.isCompact ? 20 : 24;
	const foldOf = (run: Run) => (run.isFold && !look.unfolded[`${name}/${run.key}`] ? `${name}/${run.key}` : null);
	const shown = parts.flatMap((part) => (part.kind === "break" ? part.shards.map((shard) => shard.run) : part.runs)).filter((run) => !foldOf(run));
	const longest = shown.reduce((most, run) => run.lines.reduce((least, line) => Math.max(least, columnAt(line.text)), most), 0);
	const gutter = (look.showLineNumbers ? (look.isCompact ? 36 : 44) : 0) + 48;
	return (
		<div className="relative w-max min-w-full font-mono [tab-size:4]" style={{ fontSize: inUnits(look.isCompact ? 11.5 : 13), minWidth: column === "whole" ? undefined : `max(100%, ${longest}ch + ${inUnits(gutter)})` }}>
			<span aria-hidden data-fly="bed" className="absolute inset-0.5 origin-top-left rounded-[--spacing(2)] bg-(--bed)" />
			{stones.map((stone, i) => (
				<div key={stone.key} className="relative" style={{ paddingTop: stone.crack ? inUnits(GAP[verdict]) : 0, minHeight: stone.rows > 0 ? inUnits(stone.rows * row + PAD * 2 + GAP[verdict]) : undefined }}>
					{stone.tone === "hole" ? null : (
						<div data-stone={stone.key} data-tone={stone.tone} className="relative py-1.5">
							<Glaze stone={stone} below={stones[i + 1]?.crack ?? null} isOpen={verdict === "pending"} />
							{stone.runs.map((run) => (
								<Lines key={run.key} run={run} fold={foldOf(run)} marks={marks} column={column} isPlain={verdict !== "pending"} look={look} />
							))}
						</div>
					)}
					{stone.crack ? <Crack name={stone.key} crack={stone.crack} verdict={verdict} gold={look.gold} /> : null}
				</div>
			))}
		</div>
	);
});

const LOOSE = {
	del: [
		"-translate-x-1",
		"group-has-[[data-verb=accept]:focus-visible]/hunk:translate-y-1 group-has-[[data-verb=reject]:focus-visible]/hunk:translate-x-0",
		"[@media(hover:hover)]:group-has-[[data-verb=accept]:hover]/hunk:translate-y-1 [@media(hover:hover)]:group-has-[[data-verb=reject]:hover]/hunk:translate-x-0",
	],
	add: [
		"translate-x-1.5",
		"group-has-[[data-verb=accept]:focus-visible]/hunk:translate-x-0 group-has-[[data-verb=reject]:focus-visible]/hunk:translate-y-1",
		"[@media(hover:hover)]:group-has-[[data-verb=accept]:hover]/hunk:translate-x-0 [@media(hover:hover)]:group-has-[[data-verb=reject]:hover]/hunk:translate-y-1",
	],
};
const DOOMED = {
	context: "",
	del: "transition-opacity duration-(--reveal) group-has-[[data-verb=accept]:focus-visible]/hunk:opacity-45 [@media(hover:hover)]:group-has-[[data-verb=accept]:hover]/hunk:opacity-45",
	add: "transition-opacity duration-(--reveal) group-has-[[data-verb=reject]:focus-visible]/hunk:opacity-45 [@media(hover:hover)]:group-has-[[data-verb=reject]:hover]/hunk:opacity-45",
};

const TINT = {
	del: "text-[color-mix(in_srgb,var(--glaze)_80%,var(--del))]",
	add: "text-[color-mix(in_srgb,var(--glaze)_80%,var(--add))]",
};
const FINE = { fill: "none", vectorEffect: "non-scaling-stroke" } as const;

function Glaze({ stone, below, isOpen }: { stone: Stone; below: string | null; isOpen: boolean }) {
	const shard = isOpen && (stone.tone === "del" || stone.tone === "add") ? stone.tone : null;
	const random = seeded(stone.key);
	const cloud = `radial-gradient(${18 + random() * 16}rem 50% at ${20 + random() * 75}% 50%, var(--cloud), transparent)`;
	return (
		<span aria-hidden data-glaze="" data-fly={`glaze ${stone.key}`} className="absolute inset-0 origin-top-left forced-colors:invisible">
			<span className={cn("absolute inset-0 transition-[color,translate] duration-(--morph) ease-out", shard ? [TINT[shard], LOOSE[shard]] : "text-(--glaze)")}>
				<span className={cn("absolute inset-x-0 overflow-clip", stone.crack ? "top-2" : "top-0", below ? "bottom-2" : "-bottom-0.75")}>
					{below ? null : <span className="absolute inset-x-0 bottom-0 h-6 rounded-[--spacing(2.5)] bg-(--foot)" />}
					<span className={cn("absolute inset-x-0 rounded-[--spacing(2.5)] bg-(--clay)", stone.crack ? "-top-4" : "top-0", below ? "-bottom-4" : "bottom-0.75")}>
						{stone.crack ? null : <span className="absolute inset-x-px top-px h-6 rounded-[--spacing(2.25)] bg-(--shine)" />}
						<span className="absolute inset-px top-0.5 rounded-[--spacing(2.25)] bg-current" />
					</span>
				</span>
				<span className={cn("absolute inset-x-px", stone.crack ? "top-2" : "top-px", below ? "bottom-2" : "bottom-px")} style={{ backgroundImage: cloud }} />
				<svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full">
					<path d={specksOf(stone.key, Math.min(24, 2 + Math.round(rowsIn(stone.runs) / 2)))} stroke="var(--speck)" strokeWidth={2} strokeLinecap="round" {...FINE} />
				</svg>
				{stone.crack ? <Edge cut={cutOf(stone.crack)} isTop /> : null}
				{below ? <Edge cut={cutOf(below)} /> : null}
			</span>
		</span>
	);
}

function Edge({ cut, isTop = false }: { cut: Cut; isTop?: boolean }) {
	return (
		<svg viewBox={isTop ? "0 -8 100 17" : "0 -9 100 21"} preserveAspectRatio="none" className={cn("absolute left-[0.5px] w-[calc(100%-1px)] overflow-visible", isTop ? "-top-2 h-4.25" : "-bottom-3 h-5.25")}>
			{isTop ? null : <path d={edgeOf(cut, -9, 3)} fill="var(--foot)" />}
			<path d={edgeOf(cut, isTop ? 9 : -9)} stroke="var(--clay)" strokeWidth={1.1} {...FINE} fill="currentColor" />
			{isTop ? <path d={lineOf(cut, 1.2)} stroke="var(--shine)" {...FINE} /> : null}
		</svg>
	);
}

export function Gold({ d, sheen }: { d: string; sheen: string }) {
	return (
		<g stroke="none">
			<path d={d} fill="var(--seam)" />
			<path d={d} fill={`url(#${sheen})`} />
		</g>
	);
}

function Crack({ name, crack, verdict, gold }: { name: string; crack: string; verdict: HunkVerdict; gold: string }) {
	const [gap, cut] = [GAP[verdict], cutOf(crack)];
	const { trunks, tips } = veinsOf(name, cut, gap);
	const isMended = verdict === "accepted";
	const drawing = (
		<svg viewBox={`0 ${-REACH} 100 ${gap + REACH * 2}`} preserveAspectRatio="none" stroke={isMended ? "var(--seam)" : "var(--bed)"} className="absolute inset-0 size-full">
			<path d={trunks} strokeWidth={1.3} {...FINE} />
			<path d={tips} strokeWidth={0.7} {...FINE} />
			{isMended ? <Gold d={seamOf(name, cut, gap)} sheen={`${gold}${Math.round(seeded(name)())}`} /> : null}
			{verdict === "rejected" ? <path d={lineOf(cut, gap / 2)} strokeWidth={1.6} {...FINE} /> : null}
		</svg>
	);
	return (
		<span aria-hidden data-fly={`crack ${name}`} className={cn("pointer-events-none absolute inset-x-0 z-1 origin-top-left", !isMended && "forced-colors:invisible")} style={{ top: inUnits(-REACH), height: inUnits(gap + REACH * 2) }}>
			{isMended ? (
				<>
					<span data-gold={crack} className="absolute inset-0 overflow-clip">
						{drawing}
					</span>
					<span className="absolute inset-x-0 h-4 bg-[radial-gradient(5px_4px_at_0_50%,#fff,#fff0),radial-gradient(9px_7px_at_0_50%,var(--seam),transparent)] opacity-0" style={{ top: inUnits(REACH + gap / 2 - 8) }} />
				</>
			) : (
				drawing
			)}
		</span>
	);
}

const SIGN = { add: "+", del: "−", context: " " } as const;

function Lines({ run, fold, marks, column, isPlain, look }: { run: Run; fold: string | null; marks: Marks; column: Column; isPlain: boolean; look: Look }) {
	const { isCompact, words, showLineNumbers } = look;
	const isTwin = column === "new" && run.lines[0].kind === "context";
	const size = isCompact ? "h-5" : "h-6";
	if (fold) {
		return (
			<div data-fly={`run ${run.key}`} className={cn("relative z-2 flex items-center", size)}>
				{isTwin ? (
					<span aria-hidden className="pl-14 opacity-50 select-none">
						⋯
					</span>
				) : (
					<button
						type="button"
						onClick={(event) => look.onUnfold(fold, event.currentTarget)}
						className="mx-1.5 flex h-full items-center gap-2 rounded-md px-3 text-(--accent-ink) hover:bg-(--accent)/15 outline-(--accent) focus-visible:outline-2"
					>
						<span aria-hidden>⋯</span>
						{words.unfold(run.lines.length)}
					</button>
				)}
			</div>
		);
	}
	return (
		<div data-fly={`run ${run.key}`} aria-hidden={isTwin || undefined} className={cn("relative z-2 w-max", !isPlain && DOOMED[run.lines[0].kind])}>
			{run.lines.map((line, i) => {
				const mark = isPlain ? undefined : marks.get(line.id);
				const number = column === "old" ? line.oldNo : column === "new" ? line.newNo : (line.newNo ?? line.oldNo);
				const kind = isPlain ? "context" : line.kind;
				const drawn = look.renderText ? look.renderText(line) : line.text;
				const text = line.text === "" ? <br /> : drawn;
				return (
					<div
						key={line.id}
						data-row=""
						style={{ "--i": Math.min(i, STAGGER_CAP) } as CSSProperties}
						className={cn(
							"flex items-center pr-6 whitespace-pre transition-[opacity,translate] delay-[calc(var(--i)*var(--stagger))] duration-(--reveal) ease-out in-data-settled:transition-none starting:-translate-x-1.5 starting:opacity-0",
							size,
						)}
					>
						{showLineNumbers ? <span className={cn("shrink-0 pr-2 text-right text-[length:--spacing(2.75)] opacity-70 select-none dark:opacity-80", isCompact ? "w-9" : "w-11")}>{number ?? ""}</span> : null}
						<span aria-hidden className={cn("w-6 shrink-0 text-center select-none", kind === "add" ? "text-(--add-ink)" : kind === "del" ? "text-(--del-ink)" : "")}>
							{SIGN[kind]}
						</span>
						{kind === "context" ? null : <span className="sr-only select-none">{kind === "add" ? words.added : words.removed}, </span>}
						{mark ? (
							<span className="relative">
								<span
									aria-hidden
									className={cn("absolute -inset-y-px rounded-[3px] bg-(--mark)/30 dark:bg-[color-mix(in_srgb,var(--mark)_26%,black)]", kind === "add" ? "[--mark:var(--add)]" : "[--mark:var(--del)]")}
									style={{ left: `${mark[0]}ch`, width: `${mark[1]}ch` }}
								/>
								<span className="relative">{text}</span>
							</span>
						) : (
							<span>{text}</span>
						)}
					</div>
				);
			})}
		</div>
	);
}
