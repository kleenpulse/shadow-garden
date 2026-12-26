"use client";

import type { PreviewProps } from "@/lib/registry/types";
import ShardOrbit, { type ShardCount, type ShardFormation } from "./shard-orbit";

const SERIF = "'Iowan Old Style', 'Palatino Linotype', 'URW Palladio L', P052, 'Book Antiqua', serif";

const LABEL = [
	["Lot", "7"],
	["Weight", "1,204 ct"],
	["Refraction", "1.544"],
	["Price", "ask for Gamma"],
];

export default function ShardOrbitPreview({ values, reducedMotion, paused }: PreviewProps) {
	const ground = Number.parseInt((values.backgroundColor as string).slice(3, 5), 16);
	const enter = reducedMotion ? "" : "transition-opacity delay-500 duration-[1400ms] starting:opacity-0 motion-reduce:transition-none";
	return (
		<div className="relative h-full min-h-80 w-full @container-size">
			<ShardOrbit
				formation={values.formation as ShardFormation}
				count={values.count as ShardCount}
				shardColor={values.shardColor as string}
				coreColor={values.coreColor as string}
				rimColor={values.rimColor as string}
				backgroundColor={values.backgroundColor as string}
				orbitRadius={values.orbitRadius as number}
				spread={values.spread as number}
				beltSpeed={values.beltSpeed as number}
				ringSpeed={values.ringSpeed as number}
				tumbleSpeed={values.tumbleSpeed as number}
				corePulse={values.corePulse as number}
				glow={values.glow as number}
				dispersion={values.dispersion as number}
				inclusions={values.inclusions as number}
				zoom={values.zoom as number}
				autoSpin={values.autoSpin as boolean}
				paused={paused}
				reducedMotion={reducedMotion}
			/>
			<div
				data-page-only
				className={`pointer-events-none absolute end-[max(22px,5cqi)] top-[max(26px,4.4cqi)] hidden @min-[640px]:block ${enter}`}
				style={{ fontFamily: SERIF, color: ground > 123 ? "#1c1916" : "#f5eee4" }}
			>
				<p className="text-[clamp(17px,1.7cqi,30px)] leading-none">Mitsugoshi</p>
				{values.formation === "helix" ? null : (
					<dl className="mt-[1.1em] hidden w-[13.5cqi] text-[clamp(12px,0.94cqi,17px)] leading-none @min-[1000px]:block">
						{LABEL.map(([name, value]) => (
							<div key={name} className="flex justify-between border-t border-current/20 py-[0.62em]">
								<dt className="opacity-60">{name}</dt>
								<dd className="opacity-90">{value}</dd>
							</div>
						))}
					</dl>
				)}
			</div>
		</div>
	);
}
