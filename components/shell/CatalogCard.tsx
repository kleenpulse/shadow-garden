"use client";

import { useRef } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useCardWake } from "@/hooks/use-card-wake";
import { CARD_LIVE } from "@/lib/card-live";
import { displayName } from "@/lib/display-name";
import { useDataCopy } from "@/lib/i18n/data-copy";
import { cn } from "@/lib/utils";
import CatalogLive from "./CatalogLive";
import FavoriteButton from "./FavoriteButton";

function hideIfBroken(image: HTMLImageElement | null) {
	if (image?.complete && !image.naturalWidth) image.hidden = true;
}

export default function CatalogCard({
	slug,
	name,
	description,
	tint,
	fills,
	hasStill,
	eager,
}: {
	slug: string;
	name: string;
	description: string;
	tint?: string;
	fills: boolean;
	hasStill: boolean;
	eager: boolean;
}) {
	const t = useTranslations("chrome.catalogCard");
	const about = useDataCopy()(`catalog.${slug}.description`, description);
	const card = useRef<HTMLElement>(null);
	const { still, pointer } = CARD_LIVE[slug] ?? {};
	const { phase, handlers, spot } = useCardWake({
		still: !hasStill || Boolean(still),
		focusWakes: pointer !== "only",
	});

	return (
		<article
			ref={card}
			data-catalog-card={slug}
			className="dark group/catalog @container relative isolate aspect-square rounded-2xl text-ink"
			{...handlers}
		>
			<div
				className="absolute inset-0 overflow-hidden rounded-2xl bg-panel"
				style={
					tint
						? {
								backgroundImage: `radial-gradient(120% 100% at 30% 0%, ${tint}22, transparent 70%)`,
							}
						: undefined
				}
			>
				{hasStill && (
					// eslint-disable-next-line @next/next/no-img-element -- a prebuilt still, kept away from the image optimiser
					<img
						ref={hideIfBroken}
						data-card-still
						src={`/posters/${slug}.webp`}
						alt=""
						width={640}
						height={640}
						loading={eager ? "eager" : "lazy"}
						decoding="async"
						draggable={false}
						onError={(event) => hideIfBroken(event.currentTarget)}
						className="absolute inset-0 size-full object-cover"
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
			</div>
			<Link
				href={`/components/${slug}`}
				aria-label={t("open", { name })}
				className="absolute inset-0 rounded-2xl"
			/>
			<div
				data-card-copy
				className={cn(
					"card-scrim pointer-events-none absolute inset-0 flex flex-col justify-end gap-1.5 rounded-2xl p-[clamp(0.75rem,6cqw,1.25rem)]",
					!fills && "bg-size-[100%_66%] bg-bottom bg-no-repeat",
				)}
			>
				<h3 className="font-title text-[clamp(1rem,8cqw,1.625rem)] leading-[1.05] font-medium tracking-tight">
					{displayName(name)}
				</h3>
				<p
					dir={/\p{Script=Arabic}/u.test(about) ? "rtl" : "ltr"}
					className="line-clamp-2 text-[clamp(0.6875rem,3.8cqw,0.8125rem)] leading-snug text-ink-dim"
				>
					{about}
				</p>
			</div>
			<FavoriteButton
				slug={slug}
				name={name}
				className="absolute end-3 top-3 bg-surface/70 text-ink-dim opacity-0 backdrop-blur group-focus-within/catalog:opacity-100 group-hover/catalog:opacity-100 [@media(hover:none)]:hidden"
			/>
		</article>
	);
}
