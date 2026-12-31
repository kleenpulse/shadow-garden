import { memo, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { columnsIn, cut, isPlain, type LedgerSeverity, type LedgerStrings, type Printed, wrap } from "./ledger-stream";

export interface Layout {
	columns: number;
	isGrouped: boolean;
	hasTime: boolean;
	sourceWidth: number;
}

export interface Line {
	key: string;
	kind: "head" | "text";
	time: string;
	source: string;
	sign: string;
	text: string;
	from: number;
	sum: number;
}

const TIME = 9;
const SUM = 4;
const HEAD = 12;
const NARROW = 56;
const SIGN: Record<LedgerSeverity, string> = { info: "", ok: "+", warn: "!", deny: "X" };
const RANK: Record<LedgerSeverity, number> = { info: 0, ok: 0, warn: 1, deny: 2 };

const isStacked = (layout: Layout) => layout.columns < NARROW;
const timeOf = ({ entry, stamp }: Printed) => entry.time ?? (stamp === null ? "" : `+${stamp < 1000 ? stamp.toFixed(1) : Math.round(stamp)}s`);

const known = new WeakMap<Printed, { layout: Layout; lines: Line[] }>();

export function linesOf(printed: Printed, layout: Layout): Line[] {
	const past = known.get(printed);
	if (past?.layout === layout) return past.lines;
	const { entry, place } = printed;
	const isHigh = isStacked(layout);
	const isFirst = !layout.isGrouped || place === 1;
	const time = isFirst && layout.hasTime ? cut(timeOf(printed), (isHigh ? HEAD : TIME) - 1) : "";
	const source = isFirst ? cut(entry.source, isHigh ? layout.columns - HEAD : layout.sourceWidth - 2) : "";
	const taken = 2 + (isHigh ? 0 : (layout.isGrouped ? SUM : 0) + layout.sourceWidth + (layout.hasTime ? TIME : 0));
	const rows = wrap(entry.text, Math.max(12, layout.columns - taken));
	const lines: Line[] = isHigh && isFirst ? [{ key: `${printed.key}/head`, kind: "head", time, source, sign: "", text: "", from: 0, sum: 0 }] : [];
	let from = 0;
	for (const [i, text] of rows.entries()) {
		const isTop = i === 0 && !isHigh;
		lines.push({
			key: `${printed.key}/${i}`,
			kind: "text",
			time: isTop ? time : "",
			source: isTop ? source : "",
			sign: i === 0 ? SIGN[entry.severity] : "",
			text,
			from,
			sum: layout.isGrouped && place > 1 && i === rows.length - 1 && columnsIn(text) + 2 + SUM <= layout.columns ? place : 0,
		});
		from += text.length;
	}
	known.set(printed, { layout, lines });
	return lines;
}

export function worstOf(events: Printed[]) {
	const worst = new Map<number, LedgerSeverity>();
	for (const { run, entry } of events) {
		const past = worst.get(run);
		if (!past || RANK[entry.severity] > RANK[past]) worst.set(run, entry.severity);
	}
	return worst;
}

const INK: Record<LedgerSeverity, string> = {
	info: "",
	ok: "text-[color-mix(in_oklab,var(--ok)_50%,black)]",
	warn: "text-[color-mix(in_oklab,var(--warn)_40%,black)]",
	deny: "font-bold text-[color-mix(in_oklab,var(--deny)_44%,black)]",
};

const HOLES = "[&::after,&::before]:mx-[calc((var(--strip)-(--spacing(2)))/2)] [&::after,&::before]:size-2 [&::after,&::before]:shrink-0 [&::after,&::before]:rounded-full [&::after,&::before]:bg-(--void) [&::after,&::before]:shadow-[0_1px_#fff6] [&::after,&::before]:content-['']";

function bandOf(place: number, worst: LedgerSeverity) {
	if (worst === "deny") return "bg-[color-mix(in_oklab,var(--deny)_30%,var(--paper))]";
	if (worst === "warn") return "bg-[color-mix(in_oklab,var(--warn)_30%,var(--paper))]";
	return place % 2 === 0 ? "bg-[color-mix(in_oklab,var(--bar)_34%,var(--paper))]" : "bg-(--paper)";
}

interface EventProps {
	printed: Printed;
	layout: Layout;
	shown: number;
	worst: LedgerSeverity;
	words: LedgerStrings;
}

export const PrintedEvent = memo(function PrintedEvent({ printed, layout, shown, worst, words }: EventProps) {
	const { entry, run, place, number } = printed;
	const time = layout.hasTime ? timeOf(printed) : "";
	const lines = linesOf(printed, layout);
	const severity = words[entry.severity];
	const isFirst = !layout.isGrouped || place === 1;
	return (
		<div data-event={printed.key} className="relative">
			<p className="sr-only select-none">{`${entry.source}${severity ? `, ${severity}` : ""}: ${entry.text}${time ? `, ${time}` : ""}`}</p>
			{lines.slice(0, shown).map((line) => (
				<Row key={line.key} hasEnd={line.kind === "head" || line.sum > 0} className={cn("transition-[background-color] duration-300", bandOf(layout.isGrouped ? run : number, layout.isGrouped ? worst : entry.severity))}>
					{line.kind === "head" ? (
						<>
							<bdi className="font-bold tracking-wider">{line.source}</bdi>{" "}
							<span className="absolute end-(--pad) opacity-80">
								<bdi>{line.time}</bdi>
							</span>
						</>
					) : (
						<>
							{layout.hasTime && !isStacked(layout) ? <Cell text={line.time} columns={TIME} className="opacity-80" /> : null}
							{isStacked(layout) ? null : <Cell text={line.source} columns={layout.sourceWidth} className="font-bold" />}
							<Cell text={line.sign} columns={2} className={INK[entry.severity]} />
							<span data-text className={cn("inline-block align-top", INK[entry.severity])}>
								{line.text}
							</span>
							{line.sum ? (
								<>
									{" "}
									<span className="absolute end-(--pad) opacity-90">
										<bdi dir="ltr">×{line.sum}</bdi>
									</span>
								</>
							) : null}
						</>
					)}
				</Row>
			))}
			{isFirst ? <span className="absolute inset-x-0 top-0 h-px bg-[color-mix(in_oklab,var(--bar)_60%,var(--paper))]" /> : null}
		</div>
	);
});

export function Row({ className, hasEnd = false, children }: { className?: string; hasEnd?: boolean; children?: ReactNode }) {
	return (
		<div aria-hidden data-line="" className={cn("flex h-(--line) items-center bg-(image:--seams) bg-[length:1px_calc(100%-6px)] bg-[position:var(--strip)_50%,calc(100%-var(--strip))_50%] bg-no-repeat", HOLES, className)}>
			<div data-clip className="min-w-0 flex-1">
				<div data-ink className={cn("h-(--line) px-(--pad) leading-(--line) whitespace-pre", hasEnd && "relative")}>
					{children}
				</div>
			</div>
		</div>
	);
}

const Cell = ({ text, columns, className }: { text: string; columns: number; className?: string }) => (
	<span className={cn("inline-block align-top", !isPlain(text) && "overflow-clip", className)} style={{ width: `${columns}ch` }}>
		{text ? <bdi>{text}</bdi> : null}
		{" ".repeat(Math.max(0, columns - columnsIn(text)))}
	</span>
);
