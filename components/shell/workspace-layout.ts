import type { PropKind } from "@/lib/registry/kinds";
import type { ComponentEntry } from "@/lib/registry/types";

// The workspace's sizes, shared by the real thing (LiveWorkspace, ControlsPanel)
// and the skeleton that stands in for it (WorkspaceSkeleton). The component page
// is served as a prebuilt file, so the skeleton is on screen until the page's
// script runs, and then the workspace takes its place. If the two differ in
// height, everything below jumps: measured at 0.09 to 0.37 layout shift with the
// old 220px placeholder. Change a size here, never in one of the three files.

/** The preview stage's minimum height, per breakpoint. */
const STAGE_SIZE = {
	component: "min-h-90 md:min-h-120 xl:min-h-150",
	// A template is a page, not an effect. A 360px stage shows the hero and
	// nothing after it, the half of a landing page nobody needs convincing about.
	template: "min-h-140 md:min-h-160 xl:min-h-[78vh]",
} as const;

export const TALLER_STAGE: Record<string, string> = {
	aperture: "min-h-106 md:min-h-120 xl:min-h-150",
	approach: "min-h-149 sm:min-h-90 md:min-h-120 xl:min-h-150",
	"approval-flow": "min-h-213 min-[390px]:min-h-198 min-[700px]:min-h-153",
	crossing: "min-h-100 md:min-h-120 xl:min-h-150",
	"file-explorer": "min-h-138 min-[352px]:min-h-103 md:min-h-120 xl:min-h-150",
	"flip-card": "min-h-155",
	"focus-grid": "min-h-90 sm:min-h-108 md:min-h-120 xl:min-h-150",
	"grow-dialog": "min-h-155",
	holofoil: "min-h-96 md:min-h-120 xl:min-h-150",
	"hover-list": "min-h-91 md:min-h-120 xl:min-h-150",
	"infinite-canvas": "min-h-110 md:min-h-120 xl:min-h-150",
	intaglio: "min-h-165 min-[440px]:min-h-200 sm:min-h-120 xl:min-h-150",
	keycast: "min-h-90 min-[624px]:min-h-120 xl:min-h-150",
	lens: "min-h-90 sm:min-h-150",
	lumen: "min-h-91 md:min-h-120 xl:min-h-150",
	masonry: "min-h-100 md:min-h-150",
	"morph-dialog": "min-h-[max(38.75rem,100vw-1.5rem)] md:min-h-155",
	"prism-sweep": "min-h-129 xl:min-h-150",
	reorder: "min-h-113 md:min-h-120 xl:min-h-150",
	stream: "min-h-93 md:min-h-120 xl:min-h-150",
	tilt: "min-h-101 md:min-h-120 xl:min-h-150",
	torchlight: "min-h-92 md:min-h-120 xl:min-h-150",
	visualizer: "min-h-200 md:min-h-194",
};

export const stageSize = ({ kind, slug }: Pick<ComponentEntry, "kind" | "slug">) =>
	kind === "template" ? STAGE_SIZE.template : (TALLER_STAGE[slug] ?? STAGE_SIZE.component);

export const WIDE_ENOUGH: Record<string, string> = {
	"data-grid": "@xl:hidden",
	"diff-review": "@md:hidden",
	"file-explorer": "@xl:hidden",
	kanban: "@md:hidden",
	"magnetic-dock": "@xl:hidden",
	masonry: "@lg:hidden",
	rotunda: "@2xl:hidden",
	telemetry: "@2xl:hidden",
};

export const noteSize = (slug: string) => (WIDE_ENOUGH[slug] ? `mb-3 min-h-12 rounded-lg ${WIDE_ENOUGH[slug]}` : null);

/** The Controls panel's grid: one cell per prop, flowing in columns. */
export const CONTROLS_GRID =
	"grid grid-cols-1 items-start gap-x-8 gap-y-5 p-4 sm:grid-cols-2 lg:grid-cols-3";

/** The Controls panel's header padding. */
export const CONTROLS_HEADER = "flex items-center justify-between bg-raised/30 px-4 py-2.5";

// Rendered height of one control cell, by kind, in px. Measured in the browser
// at 390, 820 and 1400px wide; the cells do not change height with the width.
// A control whose markup changes height needs its number updated here.
export const CONTROL_HEIGHT = {
	number: 46,
	enum: 52,
	boolean: 20,
	color: 20,
} as const satisfies Record<PropKind, number>;
