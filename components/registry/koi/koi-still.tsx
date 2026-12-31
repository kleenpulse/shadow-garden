import { useId } from "react";
import { paintWater, writeColor, type Look, type Rgb } from "./koi-colors";

const STEPS = 24;
const COATS = [
	"M22-20q14-4 22 6q4 14-6 34H20q-8-20 2-40zM56-40h22q-8 20 0 60H60q-12-30-4-60z",
	"M6.6 0a5.4 5.4 0 1 0 10.8 0a5.4 5.4 0 1 0-10.8 0z",
	"M14-24h30q6 16-2 20q-10 4-8 24H18q-10-20-4-44zM62-40h40v60H66q6-30-4-60z",
	"M30-30h18q-10 30 4 60H34q-14-30-4-60zM70-40h8q-6 40 4 60H72q-10-30-2-60z",
];
const SCHOOL = [
	{ turn: 8, bend: 0.5, size: 1.75 },
	{ turn: 78, bend: -0.45, size: 1.5 },
	{ turn: 150, bend: 0.7, size: 1.85 },
	{ turn: 222, bend: 0.4, size: 1.6 },
	{ turn: 292, bend: -0.6, size: 1.7 },
];
const POOLS = [
	{ box: "0 0 1280 720", x: 880, y: 350, scale: 1.1, className: "hidden [@container(min-aspect-ratio:1/1)]:block" },
	{ box: "0 0 390 700", x: 191, y: 215, scale: 0.68, className: "[@container(min-aspect-ratio:1/1)]:hidden" },
];

const along = (s: number, bend: number) => ({ x: (100 * Math.sin(bend * s)) / bend, y: (100 * (1 - Math.cos(bend * s))) / bend, angle: bend * s });

function outline(bend: number) {
	const sides = [1, -1].map((side) =>
		Array.from({ length: STEPS + 1 }, (_, i) => {
			const s = (i / STEPS) ** 1.8;
			const { x, y, angle } = along(s, bend);
			const half = 10.8 * (3.135 * s ** 0.52 * (1 - s) ** 1.35 + 0.17 * s ** 6) * side;
			return `${(x - Math.sin(angle) * half).toFixed(1)} ${(y + Math.cos(angle) * half).toFixed(1)}`;
		}),
	);
	return `M${sides[0].join("L")}L${sides[1].reverse().join("L")}Z`;
}

const BODIES = SCHOOL.map(({ bend }) => {
	const { x, y, angle } = along(0.97, bend);
	return { shape: outline(bend), tail: `translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${((angle * 180) / Math.PI).toFixed(1)})` };
});

export function KoiStill({ look, patches }: { look: Look; patches: Rgb }) {
	const id = useId();
	const place = ({ turn, size }: (typeof SCHOOL)[number]) => `rotate(${turn}) translate(34 0) scale(${size})`;
	return POOLS.map(({ box, x, y, scale, className }, pool) => (
		<svg key={box} viewBox={box} className={`absolute inset-0 size-full ${className}`}>
			<radialGradient id={`${id}sun${pool}`}>
				{[0, 0.2, 0.4, 0.6, 0.8, 1].map((at) => (
					<stop key={at} offset={at} stopColor={paintWater(look, 0.8)} stopOpacity={(1 + Math.cos(at * Math.PI)) / 2} />
				))}
			</radialGradient>
			<g transform={`translate(${x} ${y}) scale(${scale})`}>
				<circle r={520} fill={`url(#${id}sun${pool})`} />
				<g opacity={0.35} transform="translate(34 46)">
					{SCHOOL.map((one, i) => (
						<path key={i} transform={place(one)} d={BODIES[i].shape} />
					))}
				</g>
				{SCHOOL.map((one, i) => (
					<g key={i} transform={place(one)} fill="#e4e3d8">
						<g fillOpacity={0.5}>
							<path d="M21 9q5 15 21 19q0-12-11-20z" />
							<path d="M21-9q5-15 21-19q0 12-11 20z" />
							<path transform={BODIES[i].tail} d="M-3 0q9-3 25-13q-5 8-9 13q4 5 9 13q-16-10-25-13z" />
						</g>
						<clipPath id={`${id}${pool}${i}`}>
							<path d={BODIES[i].shape} />
						</clipPath>
						<path d={BODIES[i].shape} />
						<path clipPath={`url(#${id}${pool}${i})`} d={COATS[i % COATS.length]} fill={writeColor(patches)} />
						<circle cx={7} cy={7} r={0.9} fill="#101416" />
						<circle cx={7} cy={-7} r={0.9} fill="#101416" />
					</g>
				))}
			</g>
		</svg>
	));
}
