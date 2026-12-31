"use client";

import { useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type MouseEvent, type PointerEvent } from "react";
import { Bug, Redo2, Sprout, Sun, Undo2 } from "lucide-react";
import { useAnimationLoop } from "@/hooks/use-animation-loop";
import type { PreviewProps } from "@/lib/registry/types";
import { cn } from "@/lib/utils";
import Rewind, { type RewindOrientation, type RewindTicks } from "./rewind";
import { bee, blades, bud, cup, drawn, dry, folds, grass, HIGH, isDry, lay, leftLeaf, paper, petals, rightLeaf, seal, seedHead, seeds, shade, stamens, stem, sun, WIDE, wind, type Inks, type Mark } from "./rewind-preview-ink";
import { enter, grow, plant, useRewind, walk, type RewindStep } from "./use-rewind";

type Page = RewindStep<Mark[]>;

const firstPages = () => {
	let history = plant<Mark[]>([], "Blank sheet");
	const add = (label: string, mark: Mark) => {
		history = grow(history, [...history.steps[history.path[history.index]].state, mark], label);
	};
	add("Stem", stem);
	add("Broad leaves", blades);
	add("Cup", cup);
	add("Tulip", shade);
	history = walk(history, 1);
	add("Left leaf", leftLeaf);
	add("Right leaf", rightLeaf);
	add("Petals", petals);
	add("Folds", folds);
	add("Stamens", stamens);
	add("Bud", bud);
	add("Seal", seal);
	history = walk(history, 3);
	add("Seed head", seedHead);
	add("Seeds", seeds);
	add("Dandelion", wind);
	return enter(history, 0);
};

function Thumb({ page, inks }: { page: Page; inks: Inks }) {
	return (
		<canvas
			width={336}
			height={Math.round((336 * HIGH) / WIDE)}
			className="mb-1.5 block w-42 rounded-md"
			ref={(canvas) => {
				const ctx = canvas?.getContext("2d");
				if (!canvas || !ctx) return;
				const scale = canvas.width / WIDE;
				ctx.globalCompositeOperation = "source-over";
				ctx.fillStyle = "#f4ecdc";
				ctx.fillRect(0, 0, canvas.width, canvas.height);
				ctx.globalCompositeOperation = "multiply";
				for (const mark of page.state) lay(ctx, mark, inks, scale);
			}}
		/>
	);
}

const NARROW = 600;
const TOOL = "flex size-(--tool) items-center justify-center rounded-full bg-raised/50 text-ink-dim transition-colors hover:bg-raised hover:text-ink focus-visible:outline-2 focus-visible:outline-accent disabled:pointer-events-none disabled:opacity-35";

const ignoreLongPress = (event: MouseEvent) => {
	if ((event.nativeEvent as globalThis.PointerEvent).pointerType === "touch") event.preventDefault();
};

export default function RewindPreview({ values, reducedMotion }: PreviewProps) {
	const { nodes, branches, index, state, push, go, enter: open, undo, redo } = useRewind(() => {
		const history = firstPages();
		return reducedMotion ? history : walk(history, 0);
	});
	const stage = useRef<HTMLDivElement>(null);
	const sheet = useRef<HTMLCanvasElement>(null);
	const desk = useRef({ scale: 0, from: null as Page | null, to: null as Page | null, share: 0, isOpen: false, fresh: null as Mark | null, path: [] as [number, number][], count: 0 });
	const [isDone, setIsDone] = useState(reducedMotion);
	const [isNarrow, setIsNarrow] = useState(false);
	const isTall = values.orientation === "vertical";
	const inks: Inks = { accent: values.accentColor as string, branch: values.branchColor as string };
	const end = nodes.length - 1;
	const marks = useMemo(() => [nodes, ...branches.map((branch) => branch.nodes)].flat().flatMap((page) => page.state.slice(-1)), [nodes, branches]);

	const draw = () => {
		const { scale, from, to, share, fresh, path, count } = desk.current;
		const ctx = sheet.current?.getContext("2d");
		if (!ctx || !scale || !from || !to) return;
		desk.current.isOpen ||= [paper, ...from.state].every((mark) => isDry(mark, inks, scale));
		if (!desk.current.isOpen) return;
		ctx.setTransform(1, 0, 0, 1, 0, 0);
		ctx.globalCompositeOperation = "source-over";
		lay(ctx, paper, inks, scale);
		ctx.globalCompositeOperation = "multiply";
		for (const mark of from.state) lay(ctx, mark, inks, scale);
		const next = to === from || share <= 0 ? undefined : to.state[to.state.length - 1];
		if (next) {
			ctx.save();
			ctx.setTransform(scale, 0, 0, scale, 0, 0);
			ctx.beginPath();
			if (next !== fresh) next.reveal(ctx, share);
			else ctx.rect(0, 0, WIDE, HIGH);
			ctx.clip();
			ctx.setTransform(1, 0, 0, 1, 0, 0);
			lay(ctx, next, inks, scale);
			ctx.restore();
		}
		if (path.length > 1) {
			ctx.setTransform(scale, 0, 0, scale, 0, 0);
			drawn(path, count).paint(ctx, inks);
		}
	};

	const loop = useAnimationLoop({
		target: sheet,
		resizeDebounceMs: 140,
		onResize: ({ bufferWidth }) => {
			const canvas = sheet.current;
			if (!canvas || bufferWidth < 2 || canvas.width === bufferWidth) return;
			canvas.width = bufferWidth;
			canvas.height = Math.round((bufferWidth * HIGH) / WIDE);
			desk.current.scale = bufferWidth / WIDE;
		},
		onFrame: () => {
			const isAllDry = dry([paper, ...marks], inks, desk.current.scale, performance.now() + 7);
			draw();
			return isAllDry ? false : undefined;
		},
	});

	useAnimationLoop({ target: stage, halted: true, onResize: ({ width }) => setIsNarrow(width < NARROW) });

	useEffect(() => {
		loop.paint();
	}, [inks.accent, inks.branch, loop]);

	useEffect(() => {
		if (isDone) return;
		const timer = setTimeout(() => {
			go(index + 1);
			if (index + 1 >= end) setIsDone(true);
		}, index === 0 ? 620 : 330);
		return () => clearTimeout(timer);
	}, [isDone, index, end, go]);

	const add = (label: string, make: (count: number) => Mark) => {
		setIsDone(true);
		desk.current.count++;
		push([...state, make(desk.current.count)], label);
	};

	const toSheet = (event: PointerEvent<HTMLCanvasElement>): [number, number] => {
		const box = event.currentTarget.getBoundingClientRect();
		return [((event.clientX - box.left) / box.width) * WIDE, ((event.clientY - box.top) / box.height) * HIGH];
	};
	const onPointerDown = (event: PointerEvent<HTMLCanvasElement>) => {
		if (!event.isPrimary || event.button !== 0) return;
		event.currentTarget.setPointerCapture(event.pointerId);
		setIsDone(true);
		desk.current.path = [toSheet(event)];
	};
	const onPointerMove = (event: PointerEvent<HTMLCanvasElement>) => {
		const { path } = desk.current;
		if (path.length === 0) return;
		const spot = toSheet(event);
		const last = path[path.length - 1];
		if (Math.hypot(spot[0] - last[0], spot[1] - last[1]) < 7) return;
		path.push(spot);
		loop.paint();
	};
	const onPointerUp = (event: PointerEvent<HTMLCanvasElement>) => {
		const { path } = desk.current;
		if (path.length === 0) return;
		const [x, y] = path[0];
		const line: [number, number][] = path.length > 1 ? path : [[x - 4, y - 2], [x + 4, y + 2]];
		desk.current.path = [];
		if (event.type === "pointercancel") {
			loop.paint();
			return;
		}
		add("Stroke", (count) => {
			const mark = drawn(line, count);
			desk.current.fresh = mark;
			return mark;
		});
	};

	const onKeyDown = (event: KeyboardEvent) => {
		const key = event.key.toLowerCase();
		if (!(event.ctrlKey || event.metaKey) || (key !== "z" && key !== "y")) return;
		event.preventDefault();
		setIsDone(true);
		if (key === "y" || event.shiftKey) redo();
		else undo();
	};

	const rail = (
		<Rewind
			nodes={nodes}
			branches={branches}
			index={index}
			onScrub={(to) => {
				setIsDone(true);
				go(to);
			}}
			onEnterBranch={(branch, to) => {
				setIsDone(true);
				open(branch, to);
			}}
			onTravel={(from, to, share) => {
				Object.assign(desk.current, { from, to, share });
				draw();
			}}
			renderPeek={(page) => <Thumb page={page} inks={inks} />}
			label="Steps of the drawing"
			orientation={values.orientation as RewindOrientation}
			scrubSnap={values.scrubSnap as boolean}
			branching={values.branching as boolean}
			branchDepth={values.branchDepth as number}
			stiffness={values.stiffness as number}
			damping={values.damping as number}
			tickDensity={values.tickDensity as RewindTicks}
			showLabels={(values.showLabels as boolean) && !(isTall && isNarrow)}
			railHeight={values.railHeight as number}
			accentColor={inks.accent}
			branchColor={inks.branch}
			reducedMotion={reducedMotion}
		/>
	);

	return (
		<div ref={stage} onKeyDown={onKeyDown} className="h-full w-full text-ink [container-type:size]">
			<div
				className={cn("flex h-full w-full items-center justify-center gap-5 [--rail:13.5rem] [--tool:clamp(1.75rem,(100cqh_-_var(--rail)_-_2rem)/5,2.25rem)] on-card:gap-3 on-card:[--rail:6.7rem]", isTall ? "flex-row px-6 @max-[37.5rem]:gap-3 @max-[37.5rem]:px-3" : "flex-col")}
				style={{ "--sheet": "max(min(100cqw - 5.5rem, (100cqh - var(--rail)) * 1.6, 46rem), 9rem)" } as CSSProperties}
			>
				{isTall ? <div className="h-[min(100%_-_3rem,26rem)] shrink-0">{rail}</div> : null}
				<div className={cn("flex items-center gap-3", isTall ? "max-w-[calc(min(46rem,(100cqh_-_3rem)_*_1.6)_+_3rem)] min-w-0 flex-1" : "shrink-0")}>
					<canvas
						ref={sheet}
						role="img"
						aria-label={`Ink drawing: ${nodes.slice(1, index + 1).map(({ label }) => label).join(", ") || "blank sheet"}`}
						onPointerDown={onPointerDown}
						onPointerMove={onPointerMove}
						onPointerUp={onPointerUp}
						onPointerCancel={onPointerUp}
						onContextMenu={ignoreLongPress}
						className={cn(isTall ? "min-w-0 flex-1" : "w-(--sheet) shrink-0", "block cursor-crosshair touch-none rounded-[3px] bg-[#f4ecdc] shadow-[0_24px_48px_-16px_rgb(0_0_0/0.6),0_2px_8px_rgb(0_0_0/0.28)]")}
						style={{ aspectRatio: `${WIDE} / ${HIGH}` }}
					/>
					<div className={cn("flex shrink-0 flex-col gap-1.5 on-card:hidden", isTall && "@max-[37.5rem]:hidden")}>
						<button type="button" className={TOOL} aria-label="Undo" title="Undo" disabled={index === 0} onClick={undo}><Undo2 className="size-4" /></button>
						<button type="button" className={TOOL} aria-label="Redo" title="Redo" disabled={index === end} onClick={redo}><Redo2 className="size-4" /></button>
						<button type="button" className={cn(TOOL, "mt-2")} aria-label="Paint grass" title="Grass" onClick={() => add("Grass", grass)}><Sprout className="size-4" /></button>
						<button type="button" className={TOOL} aria-label="Paint a sun" title="Sun" onClick={() => add("Sun", sun)}><Sun className="size-4" /></button>
						<button type="button" className={TOOL} aria-label="Paint a bee" title="Bee" onClick={() => add("Bee", bee)}><Bug className="size-4" /></button>
					</div>
				</div>
				{isTall ? null : <div className="w-[min(100%_-_2.5rem,max(var(--sheet)_+_3rem,34rem))] shrink-0 on-card:w-[min(100%_-_2rem,20rem)]">{rail}</div>}
			</div>
		</div>
	);
}
