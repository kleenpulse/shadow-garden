import type { StatsOffset } from "@/lib/store";

export const STATS_EDGE = 8;
export const STATS_KEY_STEP = 8;
export const STATS_KEY_STEP_LARGE = 32;
export const STATS_DRAG_THRESHOLD = 4;
export const STATS_NARROW_STAGE = 560;

export function clampOffset(
	want: StatsOffset,
	stageWidth: number,
	stageHeight: number,
	cardWidth: number,
	cardHeight: number,
): StatsOffset {
	const maxRight = Math.max(STATS_EDGE, stageWidth - cardWidth - STATS_EDGE);
	const maxBottom = Math.max(STATS_EDGE, stageHeight - cardHeight - STATS_EDGE);
	return {
		right: Math.round(Math.min(maxRight, Math.max(STATS_EDGE, want.right))),
		bottom: Math.round(Math.min(maxBottom, Math.max(STATS_EDGE, want.bottom))),
	};
}

export const WORKSPACE_STATS_OFFSET: StatsOffset = { right: 12, bottom: 12 };
export const FULLSCREEN_STATS_OFFSET: StatsOffset = { right: 12, bottom: 56 };
