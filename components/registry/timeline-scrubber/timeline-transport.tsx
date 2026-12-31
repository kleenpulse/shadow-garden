import type { ReactNode } from "react";
import { ChevronFirst, ChevronLast, Pause, Play, StepBack, StepForward, ZoomIn, ZoomOut } from "lucide-react";
import { cn } from "@/lib/utils";

export interface TransportStrings {
	play: string;
	pause: string;
	start: string;
	end: string;
	back: string;
	forth: string;
	closer: string;
	wider: string;
}

interface TransportProps {
	code: string;
	length: string;
	pace: number;
	isPlaying: boolean;
	accent: string;
	words: TransportStrings;
	onToggle: () => void;
	onStep: (frames: number) => void;
	onEnd: (isLast: boolean) => void;
	onZoom: (factor: number) => void;
}

const KEY = "flex size-9 shrink-0 items-center justify-center rounded-full outline-current/60 transition-[background-color,opacity] duration-150 focus-visible:outline-2 [&_svg]:size-4";

const isBright = (hex: string) => {
	const long = /^#?([\da-f])([\da-f])([\da-f])$/i.test(hex) ? hex.replace(/[\da-f]/gi, "$&$&") : hex;
	const [r, g, b] = [1, 3, 5].map((at) => Number.parseInt(long.slice(at, at + 2), 16) || 0);
	return r * 0.299 + g * 0.587 + b * 0.114 > 168;
};

export default function TimelineTransport({ code, length, pace, isPlaying, accent, words, onToggle, onStep, onEnd, onZoom }: TransportProps) {
	const key = (name: string, icon: ReactNode, onClick: () => void, className?: string) => (
		<button type="button" aria-label={name} title={name} onClick={onClick} className={cn(KEY, "opacity-65 hover:bg-current/8 hover:opacity-100", className)}>
			{icon}
		</button>
	);
	return (
		<div className="grid grid-cols-[1fr_auto] items-center gap-3 @lg:grid-cols-[1fr_auto_1fr]">
			<p aria-hidden="true" className="flex items-baseline gap-2 whitespace-nowrap">
				<span data-part="code" dir="ltr" className="text-xl font-medium">
					{[...code].map((sign, i) => (
						<span key={i} className={cn("inline-block text-center", sign === ":" ? "w-[0.5ch] opacity-70" : "w-[1ch]")}>{sign}</span>
					))}
				</span>
				<span dir="ltr" className="hidden text-xs opacity-70 @md:inline">{length}</span>
				{pace === 1 ? null : <span dir="ltr" className="rounded-full bg-current/10 px-2 py-0.5 text-xs">{`${pace}×`}</span>}
			</p>
			<div dir="ltr" className="flex items-center gap-1">
				{key(words.start, <ChevronFirst />, () => onEnd(false), "hidden @md:flex")}
				{key(words.back, <StepBack />, () => onStep(-1))}
				<button
					type="button"
					aria-label={isPlaying ? words.pause : words.play}
					title={isPlaying ? words.pause : words.play}
					onClick={onToggle}
					onKeyDown={(event) => {
						if (event.repeat && event.key === "Enter") event.preventDefault();
					}}
					className={cn(KEY, "mx-1 size-11 transition-[scale] active:scale-94 motion-reduce:transition-none [&_svg]:size-5 [&_svg]:fill-current")}
					style={{ background: accent, color: isBright(accent) ? "#111" : "#fff" }}
				>
					{isPlaying ? <Pause strokeWidth={0} /> : <Play strokeWidth={0} className="translate-x-px" />}
				</button>
				{key(words.forth, <StepForward />, () => onStep(1))}
				{key(words.end, <ChevronLast />, () => onEnd(true), "hidden @md:flex")}
			</div>
			<div className="hidden items-center justify-end gap-1 @lg:flex">
				{key(words.wider, <ZoomOut />, () => onZoom(1 / 1.6))}
				{key(words.closer, <ZoomIn />, () => onZoom(1.6))}
			</div>
		</div>
	);
}
