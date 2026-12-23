"use client";

import { useTranslations } from "next-intl";
import { useLenis } from "lenis/react";
import { SECTION_IDS, type NavSection } from "@/components/landing/data";
import SectionRail from "@/components/shell/SectionRail";
import { useDataCopy } from "@/lib/i18n/data-copy";

const STATIC_NAV_IDS = new Set<string>(Object.values(SECTION_IDS));
const GLIDE = { duration: 1.4, easing: (t: number) => 1 - Math.pow(1 - t, 3) };

export default function LandingRail({ sections }: { sections: NavSection[] }) {
	const t = useTranslations("landing.nav");
	const copy = useDataCopy();
	const lenis = useLenis();

	return (
		<SectionRail
			label={t("ariaLabel")}
			sections={sections.map(({ id, label }) => ({
				id,
				label: copy(
					STATIC_NAV_IDS.has(id) ? `landing.nav.${id}` : `pages.categories.${id}`,
					label,
				),
			}))}
			className="inset-y-0 z-40 w-12 [--rail-line:1.75rem]"
			glide={
				lenis &&
				((target) =>
					lenis.scrollTo(target.id === SECTION_IDS.hero ? 0 : target, GLIDE))
			}
		/>
	);
}
