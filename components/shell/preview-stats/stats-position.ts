import type { StatsCorner } from "@/lib/store";

export const STATS_EDGE = 8;
export const STATS_DRAG_THRESHOLD = 4;
export const STATS_SNAP_MS = 260;

export type CornerInsets = Record<StatsCorner, { x: number; y: number }>;

export const WORKSPACE_STATS_INSETS: CornerInsets = {
	tl: { x: 12, y: 12 },
	tr: { x: 12, y: 52 },
	bl: { x: 12, y: 12 },
	br: { x: 12, y: 12 },
};

export const FULLSCREEN_STATS_INSETS: CornerInsets = {
	tl: { x: 12, y: 52 },
	tr: { x: 12, y: 12 },
	bl: { x: 12, y: 12 },
	br: { x: 12, y: 56 },
};

export function cornerStyle(corner: StatsCorner, insets: CornerInsets) {
	const { x, y } = insets[corner];
	const top = corner[0] === "t";
	const left = corner[1] === "l";
	return {
		top: top ? y : "auto",
		bottom: top ? "auto" : y,
		left: left ? x : "auto",
		right: left ? "auto" : x,
	};
}

export function nearestCorner(
	centerX: number,
	centerY: number,
	stageWidth: number,
	stageHeight: number,
): StatsCorner {
	const row = centerY < stageHeight / 2 ? "t" : "b";
	const col = centerX < stageWidth / 2 ? "l" : "r";
	return `${row}${col}` as StatsCorner;
}

export function stepCorner(corner: StatsCorner, key: string): StatsCorner | null {
	const row = corner[0];
	const col = corner[1];
	switch (key) {
		case "ArrowUp":
			return `t${col}` as StatsCorner;
		case "ArrowDown":
			return `b${col}` as StatsCorner;
		case "ArrowLeft":
			return `${row}l` as StatsCorner;
		case "ArrowRight":
			return `${row}r` as StatsCorner;
		default:
			return null;
	}
}
