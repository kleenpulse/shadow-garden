"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import { previews } from "@/components/registry/previews";
import type { PointerSpot } from "@/hooks/use-card-wake";
import { CARD_LIVE, fillsCard, isBackdrop } from "@/lib/card-live";
import { defaultsFromSchema, getEntry } from "@/lib/registry";
import { cn } from "@/lib/utils";
import { forwardPointer } from "./forward-pointer";
import { playDemo } from "./play-demo";
import PreviewBoundary from "./PreviewBoundary";
import { whenDrawn } from "./when-drawn";

const scaleOf = (stage: number) =>
	`tan(atan2(var(--card-column), ${stage}px))`;

export default function CatalogLive({
	slug,
	shown,
	card,
	spot,
}: {
	slug: string;
	shown: boolean;
	card: RefObject<HTMLElement | null>;
	spot: RefObject<PointerSpot | null>;
}) {
	const entry = getEntry(slug);
	const {
		demo,
		pointer,
		stage,
		values: overrides,
		waitFor,
	} = CARD_LIVE[slug] ?? {};
	const follows = Boolean(pointer) || isBackdrop(entry?.category);
	const layer = useRef<HTMLDivElement>(null);
	const host = useRef<HTMLDivElement>(null);
	const [ready, setReady] = useState(false);
	const [crashed, setCrashed] = useState(false);
	const [values, setValues] = useState(() => ({
		...defaultsFromSchema(entry?.props ?? []),
		...overrides,
	}));
	const Preview = previews[slug];

	useEffect(() => {
		if (!host.current) return;
		return whenDrawn(host.current, waitFor, () => setReady(true));
	}, [waitFor]);

	useEffect(() => {
		if (!ready || !follows || !card.current || !layer.current) return;
		const start = pointer === "only" ? spot.current : null;
		return forwardPointer(card.current, layer.current, start);
	}, [card, follows, pointer, ready, spot]);

	useEffect(() => {
		const visitor = card.current;
		if (!ready || !demo || !visitor || !layer.current) return;
		const stop = playDemo(layer.current, demo, (next) =>
			setValues((current) => ({ ...current, ...next })),
		);
		const onPress = (event: PointerEvent) => {
			if (event.isTrusted) stop();
		};
		visitor.addEventListener("pointerdown", onPress);
		return () => {
			visitor.removeEventListener("pointerdown", onPress);
			stop();
		};
	}, [card, demo, ready]);

	if (!Preview || crashed) return null;

	return (
		<div
			ref={layer}
			inert
			aria-hidden
			dir="ltr"
			data-live={ready ? "ready" : "loading"}
			className={cn(
				"absolute inset-0 overflow-hidden bg-panel transition-opacity duration-200 contain-layout contain-paint",
				ready && shown ? "opacity-100" : "opacity-0",
			)}
		>
			<div
				className={cn(
					"absolute inset-x-0 top-0 @container-size",
					fillsCard(slug, entry?.category)
						? "bottom-0"
						: "card-melt bottom-[calc(var(--card-column)*0.28)]",
				)}
			>
				<div
					ref={host}
					className={cn(
						"grid grid-cols-1 grid-rows-1 *:min-h-0! [&_[data-page-only]]:hidden [&>.items-center]:items-center-safe! [&>.justify-center]:justify-center-safe!",
						stage ? "origin-top-left" : "size-full",
						entry?.category === "Hero Templates" &&
							"[&_:has(>:is(h1,h2))]:hidden [&_nav]:hidden",
					)}
					style={
						stage
							? {
									width: `calc(100cqw / ${scaleOf(stage)})`,
									height: `calc(100cqh / ${scaleOf(stage)})`,
									transform: `scale(${scaleOf(stage)})`,
								}
							: undefined
					}
				>
					<PreviewBoundary
						slug={slug}
						variant="silent"
						onCrashChange={setCrashed}
					>
						<Preview
							values={values}
							reducedMotion={false}
							paused={false}
							onDarkSurface
						/>
					</PreviewBoundary>
				</div>
			</div>
		</div>
	);
}
