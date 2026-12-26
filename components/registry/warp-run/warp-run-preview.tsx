"use client";

import { useState } from "react";
import type { PreviewProps } from "@/lib/registry/types";
import WarpRun, { type WarpDensity } from "./warp-run";

const WORLDS = [
	["Alpha", "first"],
	["Beta", "second"],
	["Gamma", "third"],
	["Delta", "fourth"],
	["Epsilon", "fifth"],
	["Zeta", "sixth"],
	["Eta", "last"],
];

const worldAt = (place: number) => WORLDS[(place - 1) % WORLDS.length];

export default function WarpRunPreview({ values, reducedMotion, paused }: PreviewProps) {
	const place = Math.max(1, Math.round(values.place as number));
	const jumpSeconds = values.jumpSeconds as number;
	const [trip, setTrip] = useState({ from: place, to: place });
	if (trip.from !== place) setTrip({ from: place, to: place });
	const [here, order] = worldAt(trip.to);
	const [next] = worldAt(trip.to + 1);

	return (
		<div className="relative h-full min-h-80 w-full @container-size">
			<WarpRun
				subtitle={`This is ${here}, ${order} of seven worlds.\n${next} is ${jumpSeconds} seconds away.`}
				onArrive={(to) => setTrip({ from: place, to })}
				place={place}
				jumpSeconds={jumpSeconds}
				density={values.density as WarpDensity}
				streakColor={values.streakColor as string}
				accentColor={values.accentColor as string}
				warmColor={values.warmColor as string}
				backgroundColor={values.backgroundColor as string}
				speed={values.speed as number}
				streakLength={values.streakLength as number}
				steer={values.steer as number}
				rollOnDrag={values.rollOnDrag as boolean}
				paused={paused}
				reducedMotion={reducedMotion}
			/>
		</div>
	);
}
