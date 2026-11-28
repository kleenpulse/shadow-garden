"use client";

import { useEffect, useSyncExternalStore } from "react";
import {
	HERO_VARIANT_DEFAULT,
	readHeroVariant,
	setHeroVariant,
	stampHeroVariant,
	subscribeHeroVariant,
	type HeroVariant,
} from "@/lib/hero-variant";

const serverSnapshot = (): HeroVariant => HERO_VARIANT_DEFAULT;

export function useHeroVariant(): [HeroVariant, (next: HeroVariant) => void] {
	const variant = useSyncExternalStore(
		subscribeHeroVariant,
		readHeroVariant,
		serverSnapshot,
	);
	useEffect(() => {
		stampHeroVariant(variant);
	}, [variant]);
	return [variant, setHeroVariant];
}
