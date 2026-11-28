"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { Maximize2 } from "lucide-react";
import type { ComponentEntry } from "@/lib/registry/types";
import { trackView } from "@/lib/stats/track";
import { useTunedProps } from "@/lib/registry/useTunedProps";
import { registerWorkspace } from "@/lib/agent/bench-bridge";
import { usePrefersReducedMotion } from "@/hooks/use-prefers-reduced-motion";
import { usePauseState } from "@/hooks/use-pause-state";
import { previews } from "@/components/registry/previews";
import PlaceholderPreview from "./PlaceholderPreview";
import PreviewBoundary from "./PreviewBoundary";
import ControlsPanel from "./ControlsPanel";
import WorkspaceTabs from "./WorkspaceTabs";
import { STAGE_SIZE } from "./workspace-layout";
import PreviewStatsCard from "./preview-stats/PreviewStatsCard";
import { WORKSPACE_STATS_OFFSET } from "./preview-stats/stats-position";

// Owns the tuned-state source (the URL, via nuqs) shared by the preview stage and
// the controls. The Preview/Code tabs sit on top; the controls run full-width
// underneath so dragging a control updates the preview directly above it.
// `code` and `promptSlot` are server-rendered nodes (the source panel and the
// Copy Prompt control) passed straight through.
export default function LiveWorkspace({
	entry,
	code,
	promptSlot,
}: {
	entry: ComponentEntry;
	code: ReactNode;
	promptSlot?: ReactNode;
}) {
	const { values, setValue, syncValue, setMany, reset } = useTunedProps(entry.props);
	const reducedMotion = usePrefersReducedMotion();
	const paused = usePauseState(entry.slug);
	const t = useTranslations("chrome.liveWorkspace");
	const stageRef = useRef<HTMLDivElement>(null);
	const [crashed, setCrashed] = useState(false);
	const [resetCount, setResetCount] = useState(0);

	// One view ping per component, the first time this browser opens it (incl.
	// on client-side nav between components). Later views send nothing: the
	// server would not count them again. Fire-and-forget, anonymous.
	useEffect(() => {
		trackView(entry.slug);
	}, [entry.slug]);

	// Hand the browser agent (public/agent, via lib/agent/bench-bridge) the same
	// setters the Controls panel uses. The ref keeps the registration stable
	// across renders while always reading the latest values.
	const live = useRef({ values, setMany, reset });
	useEffect(() => {
		live.current = { values, setMany, reset };
	});
	useEffect(
		() =>
			registerWorkspace({
				slug: entry.slug,
				props: entry.props,
				getValues: () => live.current.values,
				setMany: (patch) => live.current.setMany(patch),
				reset: () => live.current.reset(),
			}),
		[entry.slug, entry.props],
	);
	const searchParams = useSearchParams();
	const Preview = previews[entry.slug] ?? PlaceholderPreview;
	// Stable key for resetKeys: re-running the boundary when the tuned values
	// change lets a crash caused by a bad control value auto-recover on the next tweak.
	const valuesKey = useMemo(() => JSON.stringify(values), [values]);

	const isTemplate = entry.kind === "template";
	const showStats =
		entry.pausable === true && Preview !== PlaceholderPreview && !crashed;
	const qs = searchParams.toString();
	// A template's fullscreen IS its own route: it is already a whole page, so
	// the /full stage would only wrap a page in a stage.
	const fullBase = isTemplate
		? `/templates/${entry.slug}`
		: `/components/${entry.slug}/full`;
	const fullHref = qs ? `${fullBase}?${qs}` : fullBase;

	return (
		<div className="space-y-4">
			<WorkspaceTabs
				slug={entry.slug}
				preview={
					// grid, not block: previews size with `h-full`, which resolves to auto
					// against a min-height-only block parent. A stretched grid area is
					// definite, so `h-full` gets the real stage height.
					// `data-preview-stage` is the handle scripts/verify-loop.mjs uses to
					// scope its DOM-liveness observer to the entry under test. An attribute,
					// not a class match: a harness keyed off a Tailwind string breaks
					// silently the day these breakpoints change, and a silent harness is
					// worse than none.
					<div className="relative">
						<div
							ref={stageRef}
							data-preview-stage
							// Previews are the shipped product — they render as authored (LTR)
							// regardless of the page's direction.
							dir="ltr"
							// The size lives in workspace-layout.ts: the skeleton that stands in
							// for this stage has to match it.
							className={`group relative grid ${
								isTemplate ? STAGE_SIZE.template : STAGE_SIZE.component
							} overflow-hidden rounded-lg bg-panel`}
						>
							<PreviewBoundary
								slug={entry.slug}
								variant="stage"
								resetKeys={[entry.slug, valuesKey]}
								onCrashChange={setCrashed}
							>
								<Preview
									values={values}
									reducedMotion={reducedMotion}
									paused={paused}
									onValueChange={syncValue}
								/>
							</PreviewBoundary>
							{/* Hidden until stage hover on hover-capable devices; always visible on
							    touch, and revealed by keyboard focus either way. */}
							<Link
								href={fullHref}
								aria-label={t("fullscreenAria")}
								className="absolute end-2 top-2 z-10 grid h-8 w-8 place-items-center rounded-md border border-hairline bg-surface/80 text-ink-dim backdrop-blur transition-[color,opacity] hover:text-accent focus-visible:text-accent focus-visible:outline-none [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100 [@media(hover:hover)]:focus-visible:opacity-100"
							>
								<Maximize2 className="h-4 w-4" aria-hidden />
							</Link>
						</div>
						{showStats && (
							<PreviewStatsCard
								slug={entry.slug}
								stageRef={stageRef}
								paused={paused}
								reducedMotion={reducedMotion}
								epoch={`${entry.slug}:${resetCount}`}
								defaultOffset={WORKSPACE_STATS_OFFSET}
							/>
						)}
					</div>
				}
				code={code}
				promptSlot={promptSlot}
			/>
			<ControlsPanel
				props={entry.props}
				values={values}
				onChange={setValue}
				onReset={() => {
					reset();
					setResetCount((n) => n + 1);
				}}
				pausable={entry.pausable}
			/>
		</div>
	);
}
