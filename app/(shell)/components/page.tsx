import type { Metadata } from "next";
import { fillsCard } from "@/lib/card-live";
import { COLUMN_COUNTS, mixShapes, SHAPES, shapeOf } from "@/lib/card-shape";
import { gridArea, packCards } from "@/lib/pack-cards";
import { groupByCategory } from "@/lib/registry";
import { firstColor } from "@/lib/registry/first-color";
import type { ComponentEntry } from "@/lib/registry/types";
import { categoryCollection, collectionPath } from "@/lib/collections";
import CatalogCard from "@/components/shell/CatalogCard";
import PageBottomBlur from "@/components/landing/PageBottomBlur";
import { anchorFor } from "@/components/landing/data";
import {
	CatalogHeader,
	CatalogRail,
	CategoryHeading,
} from "./_components/catalog-client";
import JsonLd from "@/components/seo/JsonLd";
import { breadcrumbSchema, catalogSchema } from "@/lib/schema";
import { SITE_OG_IMAGE } from "@/lib/seo";

const EAGER_STILLS = 6;

const pictureOf = ({ slug, kind }: ComponentEntry) =>
	kind === "template" ? undefined : `/posters/${slug}.webp?${shapeOf(slug)}`;

function placeCards(entries: ComponentEntry[]) {
	const sizes = entries.map(({ slug }) => SHAPES[shapeOf(slug)]);
	const layouts = COLUMN_COUNTS.map((columns) => packCards(sizes, columns));
	return entries.map((_, card) =>
		Object.fromEntries(
			COLUMN_COUNTS.map((columns, i) => [
				`--at-${columns}`,
				gridArea(layouts[i][card]),
			]),
		),
	);
}

const SECTIONS = groupByCategory().map(({ category, entries }) => {
	const cards = mixShapes(entries);
	return { category, cards, places: placeCards(cards) };
});

const TITLE = "All Components";
const DESCRIPTION =
	"Browse every Motion Garden component :: WebGL backgrounds, text animations, micro-interactions and power-user systems. Each one live, tunable in the browser, and ready to copy into React or Next.js.";

export const metadata: Metadata = {
	title: TITLE,
	description: DESCRIPTION,
	alternates: { canonical: "/components" },
	openGraph: {
		title: TITLE,
		description: DESCRIPTION,
		url: "/components",
		type: "website",
		images: [SITE_OG_IMAGE],
	},
	twitter: {
		card: "summary_large_image",
		title: TITLE,
		description: DESCRIPTION,
		images: [SITE_OG_IMAGE.url],
	},
};

export default function CatalogPage() {
	return (
		<div className="mx-auto max-w-7xl">
			{/* The landing's frosted bottom strip, kept off the sidebar column. No
			    hero here, so it is up from the first pixel and sinks at the footer. */}
			<PageBottomBlur
				hero={false}
				shade
				className="not-dark:hidden lg:start-(--sg-sidebar-w,230px)"
			/>
			<JsonLd
				data={[
					catalogSchema(),
					breadcrumbSchema([
						{ name: "Home", path: "/" },
						{ name: "Components", path: "/components" },
					]),
				]}
			/>
			<CatalogHeader />
			<CatalogRail categories={SECTIONS.map(({ category }) => category)} />

			<div className="@container space-y-10">
				{SECTIONS.map(({ category, cards, places }, sectionIndex) => {
					const collection = categoryCollection(category);

					return (
					<section
						key={category}
						id={anchorFor(category)}
						className="scroll-mt-10 lg:scroll-mt-14"
					>
						<CategoryHeading
							category={category}
							aboutHref={collection ? collectionPath(collection) : undefined}
						/>
						<div className="dark card-grid text-ink">
							{cards.map((entry, index) => (
								<CatalogCard
									key={entry.slug}
									slug={entry.slug}
									name={entry.name}
									description={entry.description}
									places={places[index]}
									tint={firstColor(entry)}
									fills={fillsCard(entry.slug, entry.category)}
									picture={pictureOf(entry)}
									eager={sectionIndex === 0 && index < EAGER_STILLS}
								/>
							))}
						</div>
					</section>
					);
				})}
			</div>
		</div>
	);
}
