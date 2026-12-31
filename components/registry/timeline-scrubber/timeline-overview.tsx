import { useRef, type CSSProperties, type MouseEvent, type PointerEvent, type Ref } from "react";
import { clamp, fitView, percent, type View } from "./timeline-view";

interface OverviewProps {
	ref: Ref<HTMLDivElement>;
	length: number;
	start: number;
	first: View;
	needle: CSSProperties;
	most: () => number;
	goal: () => View;
	onGoal: (view: View) => void;
}

const HOLD = 12;
const LEAST = 14;

export const framed = ({ from, span }: View, length: number) => {
	const left = percent(from / length);
	const right = percent(Math.max(0, 1 - (from + span) / length));
	return { left, right, window: { left: `min(${left}, 100% - ${LEAST}px)`, right: `max(0px, min(${right}, 100% - ${left} - ${LEAST}px))` } };
};

export const ignoreLongPress = (event: MouseEvent) => {
	if ((event.nativeEvent as globalThis.PointerEvent).pointerType === "touch") event.preventDefault();
};

export default function TimelineOverview({ ref, length, start, first, needle, most, goal, onGoal }: OverviewProps) {
	const grab = useRef<{ kind: "from" | "until" | "pan"; at: number; view: View } | null>(null);

	const shareOf = (event: PointerEvent<HTMLDivElement>) => {
		const { left, width } = event.currentTarget.getBoundingClientRect();
		return (event.clientX - left) / (width || 1);
	};
	const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
		if (event.button !== 0 || !event.isPrimary) return;
		const at = shareOf(event);
		let view = goal();
		const [from, until] = [view.from / length, (view.from + view.span) / length];
		const reach = HOLD / event.currentTarget.offsetWidth;
		const inside = Math.min(reach, (until - from) / 3);
		const kind = at > from - reach && at < from + inside ? "from" : at < until + reach && at > until - inside ? "until" : "pan";
		if (kind === "pan" && (at < from || at > until)) view = fitView({ from: at * length - view.span / 2, span: view.span }, length, most());
		if (event.isTrusted) event.currentTarget.setPointerCapture(event.pointerId);
		grab.current = { kind, at, view };
		onGoal(view);
	};
	const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
		if (!grab.current || !event.isPrimary) return;
		const { kind, at, view } = grab.current;
		const by = (shareOf(event) - at) * length;
		const until = view.from + view.span;
		const least = length / most();
		if (kind === "pan") onGoal(fitView({ from: view.from + by, span: view.span }, length, most()));
		else if (kind === "until") onGoal({ from: view.from, span: clamp(view.span + by, least, length - view.from) });
		else {
			const from = clamp(view.from + by, 0, until - least);
			onGoal({ from, span: until - from });
		}
	};
	const onPointerUp = () => {
		grab.current = null;
	};

	const { left, right, window } = framed(first, length);
	return (
		<div
			ref={ref}
			dir="ltr"
			aria-hidden="true"
			onPointerDown={onPointerDown}
			onPointerMove={onPointerMove}
			onPointerUp={onPointerUp}
			onPointerCancel={onPointerUp}
			onContextMenu={ignoreLongPress}
			className="relative h-3.5 cursor-grab touch-none before:absolute before:inset-x-0 before:-inset-y-2 active:cursor-grabbing"
		>
			<div className="absolute inset-0 overflow-hidden rounded-full bg-current/10">
				<canvas data-part="chart" className="absolute inset-0 size-full" />
				<div data-part="before" className="absolute inset-y-0 left-0 bg-black/55" style={{ width: left }} />
				<div data-part="after" className="absolute inset-y-0 right-0 bg-black/55" style={{ width: right }} />
			</div>
			<div data-part="tick" className="absolute inset-0" style={{ transform: `translateX(${percent(start / length)})` }}>
				<div className="absolute -inset-y-0.5 left-0 w-0.5 -translate-x-1/2 rounded-full forced-color-adjust-none" style={needle} />
			</div>
			<div
				data-part="window"
				className="absolute inset-y-0 rounded-full shadow-[inset_0_0_0_2px_#fff,0_0_0_1px_rgb(0_0_0/0.35)] before:absolute before:inset-y-[5px] before:left-1.5 before:w-0.5 before:bg-white after:absolute after:inset-y-[5px] after:right-1.5 after:w-0.5 after:bg-white"
				style={window}
			/>
		</div>
	);
}
