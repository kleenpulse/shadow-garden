"use client";

import { useRef, type CSSProperties } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useCardWake } from "@/hooks/use-card-wake";
import { CARD_LIVE } from "@/lib/card-live";
import { displayName } from "@/lib/display-name";
import { useDataCopy } from "@/lib/i18n/data-copy";
import { cn } from "@/lib/utils";
import CatalogLive from "./CatalogLive";
import DirectionalText from "./DirectionalText";
import FavoriteButton from "./FavoriteButton";

function hideIfBroken(image: HTMLImageElement | null) {
	if (image?.complete && !image.naturalWidth) image.hidden = true;
}

export default function CatalogCard({
	slug,
	name,
	description,
	places,
	tint,
	fills,
	picture,
	eager,
}: {
	slug: string;
	name: string;
	description: string;
	places: CSSProperties;
	tint?: string;
	fills: boolean;
	picture?: string;
	eager: boolean;
}) {
	const t = useTranslations("chrome.catalogCard");
	const about = useDataCopy()(`catalog.${slug}.description`, description);
	const card = useRef<HTMLElement>(null);
	const { still, pointer } = CARD_LIVE[slug] ?? {};
	const { phase, handlers, spot } = useCardWake({
		still: !picture || Boolean(still),
		focusWakes: pointer !== "only",
	});

	return (
		<article
			ref={card}
			data-catalog-card={slug}
			className="group/catalog relative isolate"
			style={places}
			{...handlers}
		>
			<div
				className="absolute inset-0 overflow-hidden rounded-2xl bg-panel"
				style={
					tint
						? {
								backgroundColor: `color-mix(in srgb, ${tint} 8%, var(--color-panel))`,
							}
						: undefined
				}
			>
				{picture && (
					// eslint-disable-next-line @next/next/no-img-element -- a prebuilt still, kept away from the image optimiser
					<img
						ref={hideIfBroken}
						data-card-still
						src={picture}
						alt=""
						loading={eager ? "eager" : "lazy"}
						decoding="async"
						draggable={false}
						onError={(event) => hideIfBroken(event.currentTarget)}
						className={cn(
							"absolute inset-0 size-full",
							fills ? "object-cover" : "object-contain object-top",
						)}
					/>
				)}
				{phase !== "asleep" && (
					<CatalogLive
						slug={slug}
						shown={phase === "awake"}
						card={card}
						spot={spot}
					/>
				)}
				<div
					data-card-copy
					className={cn(
						"card-scrim absolute inset-0 flex flex-col justify-end gap-1.5 p-[clamp(0.75rem,calc(var(--card-column)*0.06),1.25rem)]",
						!fills && "[--card-shade:0.51]",
					)}
				>
					<h3 className="font-title text-[clamp(1rem,calc(var(--card-column)*0.08),1.625rem)] leading-[1.05] font-medium tracking-tight">
						{displayName(name)}
					</h3>
					<DirectionalText className="line-clamp-2 max-w-md text-pretty text-[clamp(0.6875rem,calc(var(--card-column)*0.038),0.8125rem)] leading-snug text-ink-dim">
						{about}
					</DirectionalText>
				</div>
			</div>
			<Link
				href={`/components/${slug}`}
				aria-label={t("open", { name })}
				className="absolute inset-0 rounded-2xl"
			/>
			<FavoriteButton
				slug={slug}
				name={name}
				className="absolute end-3 top-3 bg-surface/85 text-ink-dim opacity-0 group-focus-within/catalog:opacity-100 group-hover/catalog:opacity-100 [@media(hover:none)]:hidden"
			/>
		</article>
	);
}
