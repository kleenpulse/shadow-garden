const TOP = 44;
const HIGH = 270;
const RIBS = 15;
const BULGE = 13;

const half = (v: number) => 52 + 44 * Math.sqrt(1 - Math.abs(v) ** 2.7);
const arc = (y: number, reach: number, bend: number) => `${100 - reach} ${y}Q100 ${y + bend * 2} ${100 + reach} ${y}`;
const LEVELS = Array.from({ length: RIBS + 1 }, (_, i) => {
	const v = (i / RIBS) * 2 - 1;
	return { v, y: TOP + (HIGH * i) / RIBS, reach: half(v) };
});
const side = (way: 1 | -1) => (way > 0 ? LEVELS : [...LEVELS].reverse()).slice(1).map(({ v, y, reach }) => {
	const before = v - (way * 2) / RIBS;
	return `Q${(100 + way * ((reach + half(before)) / 2 + 3.4)).toFixed(1)} ${(y - (way * HIGH) / RIBS / 2).toFixed(1)} ${(100 + way * reach).toFixed(1)} ${y.toFixed(1)}`;
}).join("");

const [FIRST, LAST] = [LEVELS[0], LEVELS[RIBS]];
const PAPER = `M${arc(FIRST.y, FIRST.reach, -BULGE)}${side(1)}Q100 ${LAST.y + BULGE * 2} ${100 - LAST.reach} ${LAST.y}${side(-1)}Z`;
const FOLDS = LEVELS.slice(1, -1).map(({ v, y, reach }) => `M${arc(y, reach, v * BULGE)}`).join("");
const CAPS = [TOP - 15, TOP + HIGH].map((y, i) => `M50 ${y}Q100 ${y + (i ? 26 : -26)} 150 ${y}v15Q100 ${y + 15 + (i ? 26 : -26)} 50 ${y + 15}Z`).join("");
const STRANDS = Array.from({ length: 9 }, (_, i) => `M${97 + i * 0.75} 354Q${95.5 + i * 1.1} 372 ${93.5 + i * 1.6} ${397 - Math.abs(i - 4)}`).join("");

export function LampPaints() {
	return (
		<svg aria-hidden="true" className="absolute size-0">
			<defs>
				<radialGradient id="pr-paper" cx="0.5" cy="0.55" r="0.62">
					<stop offset="0" stopColor="var(--paper-a)" />
					<stop offset="0.5" stopColor="var(--paper-b)" />
					<stop offset="1" stopColor="var(--paper-c)" />
				</radialGradient>
				<linearGradient id="pr-round">
					{[[0, 0.48], [0.24, 0.05], [0.76, 0.05], [1, 0.48]].map(([offset, dark]) => (
						<stop key={offset} offset={offset} stopColor="#4a1500" stopOpacity={dark} />
					))}
				</linearGradient>
				<linearGradient id="pr-cap">
					{["#0e0808", "#4b2f28", "#1c1110", "#0a0606"].map((color, i) => (
						<stop key={color} offset={[0, 0.3, 0.62, 1][i]} stopColor={color} />
					))}
				</linearGradient>
			</defs>
		</svg>
	);
}

export const Post = () => <span className="absolute top-[11.5%] bottom-0 left-0 w-1.5 -translate-x-1/2 bg-[linear-gradient(to_bottom,var(--post),var(--post-lit)_38%,var(--post)_74%)]" />;

export function Lamp({ sign, name, work, isLit }: { sign: string; name: string; work: string; isLit: boolean }) {
	const flame = "opacity-0 group-data-lit:opacity-100";
	return (
		<li data-lit={isLit ? "" : undefined} className="group relative h-full w-[clamp(11rem,42cqh,34rem)] shrink-0">
			<svg viewBox="0 0 100 20" preserveAspectRatio="none" aria-hidden="true" className="absolute inset-x-0 top-[13%] h-[5%] w-full overflow-visible">
				<path d="M0 0Q50 34 100 0" fill="none" stroke="var(--post)" strokeWidth="2.5" vectorEffect="non-scaling-stroke" />
			</svg>
			<Post />
			<span data-flame="" className={`absolute bottom-[1%] left-1/2 h-[13%] w-[120%] -translate-x-1/2 bg-[radial-gradient(closest-side,var(--pool),transparent)] ${flame}`} />
			<article data-lamp="" className="absolute top-[17%] left-1/2 aspect-1/2 h-[52%] origin-top -translate-x-1/2 will-change-transform">
				<span data-flame="" className={`absolute -inset-x-[52%] -top-[17%] -bottom-[8%] bg-[radial-gradient(closest-side,var(--glow)_30%,var(--glow-out)_62%,transparent)] ${flame}`} />
				<svg viewBox="0 0 200 400" aria-hidden="true" className="absolute inset-0 size-full overflow-visible">
					<path d="M100 -2V22" stroke="var(--post)" strokeWidth="3" />
					<path d={STRANDS} fill="none" stroke="#a8301f" strokeWidth="1.5" />
					<path d="M100 340V352" stroke="#7c1f18" strokeWidth="2.5" />
					<circle cx="100" cy="352" r="5.5" fill="#c4452f" />
					<path d={PAPER} fill="var(--paper-off)" />
					<path data-flame="" className={flame} d={PAPER} fill="url(#pr-paper)" />
					<path d={FOLDS} fill="none" stroke="#6b2a00" strokeOpacity="0.34" strokeWidth="1.5" />
					<path d={FOLDS} fill="none" stroke="#fff" strokeOpacity="0.26" strokeWidth="1.3" transform="translate(0 1.6)" />
					<path d={PAPER} fill="url(#pr-round)" />
					<path d={CAPS} fill="url(#pr-cap)" />
				</svg>
				<div className="absolute inset-x-[4%] top-[11%] bottom-[21.5%] flex flex-col items-center justify-center gap-[2.6cqh] text-(--word-off) transition-colors delay-(--wait) duration-500 group-data-lit:text-[#3a1a08]">
					<span className="text-[max(0.6875rem,2cqh)] tracking-[0.2em] opacity-90">{sign}</span>
					<h3 className="font-title text-[max(1.125rem,4.6cqh)] leading-none font-black">{name}</h3>
					<p className="text-[max(0.6875rem,2.1cqh)] opacity-85">{work}</p>
				</div>
			</article>
		</li>
	);
}
