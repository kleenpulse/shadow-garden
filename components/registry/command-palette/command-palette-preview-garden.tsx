export type Hour = "dawn" | "noon" | "dusk" | "midnight";

const SKY: Record<Hour, string> = {
	dawn: "bg-[linear-gradient(#5d6f9e,#c08fa2_46%,#f3b98f_68%,#fbe0b4)]",
	noon: "bg-[linear-gradient(#3f86c4,#86bbe0_52%,#d6ebf0)]",
	dusk: "bg-[linear-gradient(#2b2350,#7a3f70_44%,#d8654f_66%,#f6ae5e)]",
	midnight: "bg-[linear-gradient(#060916,#101a38_52%,#24365c)]",
};
const LAND: Record<Hour, string[]> = {
	dawn: ["#a58aa3", "#75688a", "#4b4a68", "#2c2f45"],
	noon: ["#8fb9b8", "#5f9a7d", "#3b7755", "#20503a"],
	dusk: ["#8d4a63", "#5d3357", "#3a2444", "#1f152c"],
	midnight: ["#1f2f52", "#16233f", "#0e1830", "#070c1c"],
};
const ORB: Record<Hour, string> = {
	dawn: "translate-x-[14cqw] translate-y-[52cqh] bg-[#ffe9c4]",
	noon: "translate-x-[62cqw] translate-y-[9cqh] bg-[#fffbe8]",
	dusk: "translate-x-[80cqw] translate-y-[50cqh] bg-[#ffd08a]",
	midnight: "translate-x-[22cqw] translate-y-[10cqh] bg-[#e9ecff]",
};
const HILLS = [
	"M0 300C120 250 210 262 320 286S520 214 640 236S820 300 960 262S1120 230 1200 252V600H0Z",
	"M0 372C140 322 250 336 372 356S600 300 720 322S960 372 1200 318V600H0Z",
	"M0 452C160 412 300 398 440 430S700 456 840 412S1080 402 1200 432V600H0Z",
	"M0 540C200 506 380 520 560 532S900 500 1200 526V600H0Z",
];
const TREES = [
	[70, 456, 1], [104, 450, 0.8], [142, 446, 1.15], [198, 436, 0.7], [820, 428, 0.75], [866, 420, 1.1], [908, 416, 0.85], [1010, 414, 1.25], [1058, 416, 0.9], [1112, 424, 1.1], [1160, 432, 0.8],
];
const STARS = Array.from({ length: 44 }, (_, i) => [(i * 271) % 1200, (i * 97) % 250, 1 + (i % 3) * 0.7]);
const LAMPS = [[356, 500], [452, 512], [556, 508], [664, 512], [770, 500]];
const HOURS: Hour[] = ["dawn", "noon", "dusk", "midnight"];

export function Garden({ hour, isLit, isFoggy }: { hour: Hour; isLit: boolean; isFoggy: boolean }) {
	const [far, middle, near, ground] = LAND[hour];
	const slow = "transition-[fill,opacity] duration-500";
	return (
		<div aria-hidden className="absolute inset-0 overflow-clip [container-type:size]">
			{HOURS.map((one) => (
				<div key={one} className={`absolute inset-0 transition-opacity duration-500 ${SKY[one]} ${one === hour ? "" : "opacity-0"}`} />
			))}
			<svg viewBox="0 0 1200 600" preserveAspectRatio="xMidYMax slice" className={`absolute inset-0 size-full transition-opacity duration-500 ${hour === "midnight" ? "" : "opacity-0"}`}>
				{STARS.map(([x, y, r]) => (
					<circle key={`${x}/${y}`} cx={x} cy={y} r={r} fill="#dfe6ff" fillOpacity={0.35 + r * 0.25} />
				))}
			</svg>
			<div className={`absolute top-0 left-0 size-[13cqh] rounded-full transition-[translate,background-color] duration-700 ease-in-out ${ORB[hour]}`} />
			<svg viewBox="0 0 1200 600" preserveAspectRatio="xMidYMax slice" className="absolute inset-0 size-full">
				<path d={HILLS[0]} fill={far} className={slow} />
				<path d={HILLS[1]} fill={middle} className={slow} />
				<g fill={near} className={slow}>
					<path d={HILLS[2]} />
					{TREES.map(([x, y, size]) => (
						<path key={x} d={`M${x} ${y - 58 * size}l${13 * size} ${30 * size}h${-6 * size}l${11 * size} ${28 * size}h${-7 * size}v${12 * size}h${-22 * size}v${-12 * size}h${-7 * size}l${11 * size} ${-28 * size}h${-6 * size}Z`} />
					))}
					<path d="M560 420l44 -26l44 26v34h-88Z" />
				</g>
				<g className={slow} opacity={isLit ? 1 : 0} fill="#ffcf7a">
					<rect x="578" y="428" width="13" height="16" rx="1" />
					<rect x="616" y="428" width="13" height="16" rx="1" />
				</g>
				<path d={HILLS[3]} fill={ground} className={slow} />
				{LAMPS.map(([x, y]) => (
					<g key={x}>
						<path d={`M${x} ${y + 40}v-34`} stroke={ground} strokeWidth="3" className="transition-[stroke] duration-500" />
						<g className={slow} opacity={isLit ? 1 : 0}>
							<circle cx={x} cy={y} r="34" fill="url(#cp-glow)" />
							<circle cx={x} cy={y} r="4.5" fill="#fff0c8" />
						</g>
					</g>
				))}
				<defs>
					<radialGradient id="cp-glow">
						<stop offset="0" stopColor="#ffcf7a" stopOpacity=".75" />
						<stop offset="1" stopColor="#ffb14e" stopOpacity="0" />
					</radialGradient>
				</defs>
			</svg>
			<div className={`absolute inset-x-0 bottom-0 h-3/5 bg-[linear-gradient(transparent,#e8edf5b8_45%,#e8edf5d9_70%,#e8edf566)] transition-opacity duration-700 ${isFoggy ? "" : "opacity-0"}`} />
		</div>
	);
}
