import type { PointerEvent, ReactNode, RefObject } from "react";
import { cn } from "@/lib/utils";
import type { Camera, Point } from "./canvas-camera";
import { boundsOf, type Card, pinOf } from "./canvas-card";
import type { Thread } from "./canvas-thread";

export interface CanvasStrings {
	label: string;
	keys: string;
	hint: string;
	closer: string;
	farther: string;
	all: string;
	linked: (titles: string) => string;
}

interface CanvasMapProps {
	map: RefObject<SVGSVGElement | null>;
	share: RefObject<HTMLSpanElement | null>;
	nodes: readonly { id: string }[];
	links: readonly { key: string }[];
	words: CanvasStrings;
	onJump: (at: Point) => void;
	onZoom: (by: number) => void;
	onAll: () => void;
}

const BUTTON = "flex h-7 min-w-9 items-center justify-center rounded-md px-2 text-xs outline-(--accent) hover:bg-current/10 focus-visible:outline-2 [@media(pointer:coarse)]:h-11";

export function Plate({ className, children }: { className: string; children: ReactNode }) {
	return (
		<>
			<span aria-hidden className="absolute inset-x-2.5 top-5 bottom-0 shadow-[0_0_24px_#000a]" />
			<div className="relative rounded-xl bg-[color-mix(in_srgb,currentColor_15%,var(--panel))] p-px forced-colors:outline-1">
				<div className={cn("rounded-[11px] bg-(--panel)", className)}>{children}</div>
			</div>
		</>
	);
}

export function CanvasMap({ map, share, nodes, links, words, onJump, onZoom, onAll }: CanvasMapProps) {
	const jump = (event: PointerEvent<SVGSVGElement>) => {
		const frame = event.currentTarget.getScreenCTM();
		if (!frame) return;
		const { x, y } = new DOMPoint(event.clientX, event.clientY).matrixTransform(frame.inverse());
		onJump({ x, y });
	};
	return (
		<div onPointerDown={(event) => event.stopPropagation()} onDoubleClick={(event) => event.stopPropagation()} className="absolute end-3 bottom-3 z-1 w-36 cursor-default print:hidden">
			<Plate className="p-1">
				<div dir="ltr" className="flex justify-between pb-1">
					<button type="button" aria-label={words.farther} onClick={() => onZoom(1 / 1.4)} className={BUTTON}>
						−
					</button>
					<button type="button" onClick={onAll} className={BUTTON}>
						<span className="sr-only">{words.all} </span>
						<span ref={share} />
					</button>
					<button type="button" aria-label={words.closer} onClick={() => onZoom(1.4)} className={BUTTON}>
						+
					</button>
				</div>
				<svg
					ref={map}
					aria-hidden
					className="block h-20 w-full cursor-pointer touch-none rounded-lg bg-current/6"
					onPointerDown={(event) => {
						if (!event.isPrimary) return;
						event.currentTarget.setPointerCapture(event.pointerId);
						jump(event);
					}}
					onPointerMove={(event) => {
						if (event.buttons > 0 && event.currentTarget.hasPointerCapture(event.pointerId)) jump(event);
					}}
				>
					<g>
						{links.map(({ key }) => (
							<line key={key} stroke="var(--thread)" strokeWidth={1} vectorEffect="non-scaling-stroke" />
						))}
					</g>
					<g fill="currentColor" fillOpacity={0.5}>
						{nodes.map(({ id }) => (
							<rect key={id} rx={10} />
						))}
					</g>
					<rect rx={14} fill="var(--accent)" fillOpacity={0.14} stroke="var(--accent)" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
				</svg>
			</Plate>
		</div>
	);
}

const write = (node: Element | undefined | null, values: Record<string, number>) => {
	for (const [name, value] of Object.entries(values)) node?.setAttribute(name, value.toFixed(1));
};

export const showSpot = ({ spot, x, y, wide, high }: Card) => write(spot, { x, y, width: wide, height: high });

export function showLine({ line, from, to }: Thread) {
	const [a, b] = [pinOf(from), pinOf(to)];
	write(line, { x1: a.x, y1: a.y, x2: b.x, y2: b.y });
}

export function showBounds(map: Element, cards: Card[]) {
	const { left, top, right, bottom } = boundsOf(cards, 90);
	const box = [left, top, right - left, bottom - top].map((value) => value.toFixed(0)).join(" ");
	if (map.getAttribute("viewBox") !== box) map.setAttribute("viewBox", box);
}

export function showView(map: Element, { x, y, zoom }: Camera, view: { width: number; height: number }) {
	write(map.lastElementChild, { x: -x / zoom, y: -y / zoom, width: view.width / zoom, height: view.height / zoom });
}
