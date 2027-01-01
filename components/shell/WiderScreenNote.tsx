"use client";

import { Monitor } from "lucide-react";
import { useTranslations } from "next-intl";
import { noteSize } from "./workspace-layout";

export default function WiderScreenNote({ slug }: { slug: string }) {
	const t = useTranslations("chrome.liveWorkspace");
	const size = noteSize(slug);
	if (!size) return null;
	return (
		<div className="@container">
			<p className={`${size} flex items-center gap-3 bg-accent/10 px-3.5 text-[0.8125rem] leading-snug text-ink-dim`}>
				<Monitor aria-hidden className="size-4 shrink-0 text-accent" />
				{t("widerScreen")}
			</p>
		</div>
	);
}
