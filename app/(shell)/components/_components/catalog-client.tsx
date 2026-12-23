"use client";

// String-bearing pieces of /components — extracted so the page can stay a
// server component (metadata, full prerender) while copy goes through
// next-intl. Category display names come from pages.categories.<slug>, keyed
// by the same English-derived slug the in-page anchors use; the anchors and
// hrefs themselves never change.

import Link from "next/link";
import { useTranslations } from "next-intl";
import { useDataCopy } from "@/lib/i18n/data-copy";
import { anchorFor } from "@/components/landing/data";
import SectionRail from "@/components/shell/SectionRail";
import type { Category } from "@/lib/registry/types";

const TOP = "top";

export function CatalogHeader() {
	const t = useTranslations("pages.components");

	return (
		<header id={TOP} className="mb-10 scroll-mt-32">
			<p className="font-display text-[11px] uppercase tracking-[0.25em] text-ink-mute">
				{t("eyebrow")}
			</p>
			<h1 className="mt-2 font-title text-4xl font-black uppercase leading-none tracking-[0.02em] text-balance text-ink sm:text-5xl">
				{t("title")}
			</h1>
			<p className="mt-3 max-w-xl font-sans text-sm text-ink-dim">
				{t("intro")}
			</p>
		</header>
	);
}

export function CatalogRail({ categories }: { categories: Category[] }) {
	const t = useTranslations("landing.nav");
	const copy = useDataCopy();

	return (
		<SectionRail
			label={t("ariaLabel")}
			sections={[
				{ id: TOP, label: t("hero") },
				...categories.map((category) => ({
					id: anchorFor(category),
					label: copy(`pages.categories.${anchorFor(category)}`, category),
				})),
			]}
			className="top-14 bottom-0 z-10 w-8 [--rail-line:1.125rem]"
		/>
	);
}

export function CategoryHeading({
	category,
	aboutHref,
}: {
	category: Category;
	aboutHref?: string;
}) {
	const t = useTranslations("pages.components");
	const copy = useDataCopy();
	const display = copy(`pages.categories.${anchorFor(category)}`, category);

	return (
		<h2 className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4 font-display text-[11px] uppercase tracking-[0.2em] text-ink-mute sticky top-10 lg:top-14 z-10 bg-surface py-2 sm:py-3">
			{display}
			{/* Topical link down into the category's own landing page — the
			    catalog is the hub, these are four of the spokes. */}
			{aboutHref && (
				<Link
					href={aboutHref}
					className="text-[10px] tracking-[0.18em] text-ink-dim transition-colors hover:text-accent"
				>
					{t("aboutCategory", { category: display })}
				</Link>
			)}
		</h2>
	);
}
