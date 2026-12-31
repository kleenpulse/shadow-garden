import { cn } from "@/lib/utils";
import type { LedgerStrings } from "./ledger-stream";

interface MachineProps {
	state: "live" | "held" | "complete";
	light: string;
	count: number;
	unread: number;
	isAway: boolean;
	hasCaret: boolean;
	words: LedgerStrings;
	onCatchUp: () => void;
}

export function MachineFront({ state, light, count, unread, isAway, hasCaret, words, onCatchUp }: MachineProps) {
	return (
		<div className="relative z-2 h-16 shrink-0">
			<Roller className="left-0" />
			<Roller className="right-0 -scale-x-100" />
			<div aria-hidden className="absolute inset-x-(--left) top-0 h-1.5 bg-(--ribbon)" />
			<div aria-hidden className="absolute inset-x-2.5 top-0.5 h-4 bg-(--ribbon)">
				<div className="absolute inset-x-0 top-1.5 h-0.75 bg-[linear-gradient(var(--steel),var(--steel-dim))]" />
			</div>
			<div aria-hidden className={cn("pointer-events-none absolute top-0 left-[calc(var(--left)+var(--strip))] transition-[translate,opacity] duration-200", isAway && "translate-y-6 opacity-0")}>
				<div data-head className="absolute top-0 left-0 will-change-transform">
					{hasCaret ? <span data-caret className="absolute bottom-[calc(var(--foot)+--spacing(1))] left-0.5 h-[calc(var(--line)-var(--unit)*9)] w-[1ch] rounded-[1px] bg-(--ok) opacity-0" /> : null}
					<svg viewBox="-26 -14 52 42" className="absolute -top-3.5 -left-6.5 h-10.5 w-13">
						<path d="M-3 -13h6l3 9h14a5 5 0 0 1 5 5v22a4 4 0 0 1 -4 4h-42a4 4 0 0 1 -4 -4v-22a5 5 0 0 1 5 -5h14z" fill="var(--head)" />
						<path d="M-19.5 -3.5h14.4l2.6 -8.5h5l2.6 8.5h14.4" fill="none" stroke="var(--case-lit)" strokeWidth="1" />
						<rect x="-14" y="6" width="28" height="9" rx="2" fill="var(--head-lit)" />
						<circle cx="0" cy="-1" r="2.2" fill={light} />
					</svg>
				</div>
			</div>
			<div aria-hidden className="absolute inset-x-8 top-full h-4 bg-[radial-gradient(50%_100%_at_50%_0,rgb(var(--shade)/.5),transparent)]" />
			<div aria-hidden className="absolute inset-x-2.5 top-3.5 bottom-0 overflow-clip">
				<div className="absolute inset-x-0 -top-4 bottom-0 rounded-xl bg-(--case-dim)" />
				<div className="absolute inset-x-0 top-0 h-9 bg-[linear-gradient(var(--case-lit),var(--case)_30%,transparent)]" />
				<div className="absolute inset-x-0 top-0 h-px bg-(--case-rim)" />
			</div>
			<div className="absolute inset-x-2.5 top-3.5 bottom-0 flex items-center gap-2.5 px-4 text-xs">
				<span aria-hidden className="relative size-2 rounded-full transition-[background-color] duration-300" style={{ backgroundColor: state === "live" ? light : "var(--led-off)" }}>
					<span className={cn("absolute -inset-2 transition-opacity duration-300", state === "live" ? "opacity-60" : "opacity-0")} style={{ backgroundImage: `radial-gradient(closest-side,${light},transparent)` }} />
				</span>
				<span className="font-medium text-(--label)">{words[state]}</span>
				<span className="ms-auto flex items-center gap-2 text-(--label)">
					<span className="opacity-90">{words.printed}</span>
					<span dir="ltr" className="flex gap-px rounded-[3px] bg-(--window) p-px font-mono">
						{String(count).padStart(4, "0").split("").map((digit, i, all) => (
							<span key={all.length - i} className="w-[1.7ch] bg-(--wheel) text-center text-[length:--spacing(2.75)] leading-[--spacing(4.5)] text-(--wheel-ink)">
								{digit}
							</span>
						))}
					</span>
				</span>
			</div>
			{unread > 0 ? (
				<button
					type="button"
					onClick={onCatchUp}
					className="absolute -top-9 left-1/2 -translate-x-1/2 rounded-full bg-(--ok) px-3.5 py-1.5 text-xs font-medium text-(--on-ok) outline-offset-2 outline-(--ok) transition-[opacity,translate] duration-200 focus-visible:outline-2 forced-colors:outline starting:translate-y-2 starting:opacity-0"
				>
					{words.unread(unread)} <span aria-hidden>↓</span>
				</button>
			) : null}
		</div>
	);
}

export function Bail() {
	return (
		<div aria-hidden className="pointer-events-none absolute inset-x-[calc(var(--left)-var(--unit)*7)] top-3 bottom-20">
			{["left-0", "right-0"].map((side) => (
				<div key={side} className={cn("absolute inset-y-1 w-1 bg-[linear-gradient(90deg,var(--steel-lit),var(--steel)_45%,var(--steel-dim))]", side)} />
			))}
			<div className="absolute inset-x-0 top-0 z-2 h-1.25 bg-[linear-gradient(var(--steel-lit),var(--steel)_40%,var(--steel-dim))]">
				<div className="absolute inset-x-1 top-full h-1.5 bg-[linear-gradient(rgb(var(--shade)/.35),transparent)]" />
				{["left-[17%]", "right-[17%]"].map((side) => (
					<div key={side} className={cn("absolute -top-1 h-3.25 w-8", side)}>
						<div className="absolute inset-x-0.5 top-full h-1.5 bg-[linear-gradient(rgb(var(--shade)/.45),transparent)]" />
						<Rubber />
					</div>
				))}
			</div>
		</div>
	);
}

const Rubber = () => (
	<>
		<div className="absolute inset-0 rounded-[3px] bg-(--rubber)" />
		<div className="absolute inset-x-0.5 inset-y-0 overflow-clip">
			<div data-knob className="absolute inset-x-0 -inset-y-[6px] bg-[repeating-linear-gradient(var(--rubber-lit)_0_2px,transparent_2px_6px)]" />
			<div className="absolute inset-0 bg-[linear-gradient(var(--rubber-dim),transparent_45%,var(--rubber-dim))]" />
		</div>
	</>
);

function Roller({ className }: { className: string }) {
	return (
		<div aria-hidden className={cn("absolute bottom-[calc(100%-var(--unit)*6)] h-10 w-(--left)", className)}>
			<div className="absolute inset-y-1 right-0 left-2 bg-[linear-gradient(var(--rubber-dim),var(--rubber-lit)_35%,var(--rubber-dim))]" />
			<div className="absolute inset-y-0 left-0 w-2.5">
				<Rubber />
			</div>
		</div>
	);
}
