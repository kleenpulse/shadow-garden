import type { ReactNode } from "react";

const LONG = 5400;
const HIGH = 600;
const STRIP = 600;
const DEEP = HIGH + 300;

type Point = [x: number, y: number];

const dice = (seed: number) => {
	let state = (seed * 2654435761) >>> 0;
	return () => {
		state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
		return ((state >>> 8) & 0xffffff) / 0x1000000;
	};
};
const mix = (a: number, b: number, share: number) => a + (b - a) * share;
const spot = (x: number, y: number) => `${x.toFixed(1)} ${y.toFixed(1)}`;

const inStrips = (shapes: [x: number, shape: string][]) => {
	const strips: string[] = [];
	for (const [x, shape] of shapes) {
		const at = Math.max(0, Math.floor(x / STRIP));
		strips[at] = (strips[at] ?? "") + shape;
	}
	return Array.from(strips, (strip) => strip ?? "");
};
const land = (points: Point[]) => {
	const shapes: [number, string][] = [];
	for (let from = 0; from < points.length - 1; ) {
		let until = from + 1;
		while (until < points.length - 1 && points[until][0] - points[from][0] < STRIP) until++;
		const some = points.slice(from, until + 2);
		shapes.push([some[0][0], `M${spot(some[0][0], DEEP)}${some.map(([x, y]) => `L${spot(x, y)}`).join("")}L${spot(some[some.length - 1][0], DEEP)}Z`]);
		from = until;
	}
	return shapes;
};

const waves = (seed: number, sizes: [length: number, high: number][]) => {
	const roll = dice(seed);
	const list = sizes.map(([length, high]) => ({ length, high, start: roll() * 6.283 }));
	return (x: number) => list.reduce((sum, { length, high, start }) => sum + Math.sin((x / length) * 6.283 + start) * high, 0);
};

function ridge(seed: number, base: number, high: number, wide: number) {
	const roll = dice(seed);
	const tops: Point[] = [];
	for (let x = -wide; x < LONG + wide; x += wide * mix(0.55, 1.15, roll())) tops.push([x, base - high * (0.35 + 0.65 * roll() ** 1.4)]);
	const line: Point[] = [];
	const snow: [number, string][] = [];
	for (const [i, [x, y]] of tops.entries()) {
		line.push([x, y]);
		const next = tops[i + 1];
		if (!next) break;
		const low = Math.max(y, next[1]) + high * mix(0.12, 0.34, roll());
		const middle = mix(x, next[0], mix(0.4, 0.6, roll()));
		for (const share of [0.3, 0.62]) line.push([mix(x, middle, share) + (roll() - 0.5) * wide * 0.09, mix(y, low, share) + (roll() - 0.3) * high * 0.07]);
		line.push([middle, low]);
		const deep = (low - y) * mix(0.5, 0.95, roll());
		const out = (middle - x) * (deep / (low - y));
		snow.push([x, `M${spot(x, y)}L${spot(x + out, y + deep)}L${spot(x + out * 0.62, y + deep * 0.78)}L${spot(x + out * 0.45, y + deep * 1.08)}L${spot(x + out * 0.24, y + deep * 0.66)}L${spot(x - out * 0.04, y + deep * 0.8)}Z`]);
		for (const share of [0.36, 0.7]) line.push([mix(middle, next[0], share) + (roll() - 0.5) * wide * 0.09, mix(low, next[1], share) + (roll() - 0.3) * high * 0.07]);
	}
	return { land: inStrips(land(line)), snow: inStrips(snow) };
}

function pine(x: number, y: number, high: number, roll: () => number) {
	const tiers = Math.round(mix(6, 9, roll()));
	const wide = high * mix(0.17, 0.24, roll());
	const right: string[] = [];
	const left: string[] = [];
	for (let i = 1; i <= tiers; i++) {
		const share = i / tiers;
		const level = y - high * (1 - share * 0.9);
		const [a, b] = [wide * share * mix(0.8, 1.15, roll()), wide * share * mix(0.8, 1.15, roll())];
		right.push(`L${spot(x + a, level + high * 0.035)}L${spot(x + a * 0.42, level)}`);
		left.unshift(`L${spot(x - b * 0.42, level)}L${spot(x - b, level + high * 0.035)}`);
	}
	return `M${spot(x, y - high)}${right.join("")}L${spot(x + high * 0.018, y - high * 0.1)}L${spot(x + high * 0.022, y + 4)}L${spot(x - high * 0.022, y + 4)}L${spot(x - high * 0.018, y - high * 0.1)}${left.join("")}Z`;
}

function woods(seed: number, base: number, sizes: [length: number, high: number][], tall: [number, number], each: number) {
	const roll = dice(seed);
	const ground = waves(seed + 1, sizes);
	const thick = waves(seed + 2, [[1900, 0.5], [700, 0.35]]);
	const shapes = land(Array.from({ length: LONG / 30 + 1 }, (_, i) => [i * 30, base + ground(i * 30)]));
	for (let x = 0; x < LONG; x += each * mix(0.5, 1.6, roll())) {
		if (roll() > 0.62 + thick(x)) continue;
		shapes.push([x, pine(x, base + ground(x) + 3, mix(tall[0], tall[1], roll() ** 1.6), roll)]);
	}
	return { strips: inStrips(shapes), ground: (x: number) => base + ground(x) };
}

function bough(x: number, y: number, way: number, long: number, roll: () => number) {
	const drop = long * mix(0.12, 0.34, roll());
	const at = (t: number): Point => [x + way * long * t, y - long * 0.16 * Math.sin(t * 2.4) + drop * t * t];
	const thick = long * 0.032;
	const spine = Array.from({ length: 9 }, (_, i) => at(i / 8));
	const wood = `M${spine.map(([sx, sy], i) => spot(sx, sy - thick * (1.1 - i / 8))).join("L")}L${[...spine].reverse().map(([sx, sy], i) => spot(sx, sy + thick * (0.1 + i / 8))).join("L")}Z`;
	let needles = "";
	for (let i = 0; i < 17; i++) {
		const t = 0.1 + (0.9 * i) / 16;
		const [sx, sy] = at(t);
		const turn = i === 16 ? 0.3 : (i % 2 ? -1 : 1) * mix(0.45, 0.95, roll());
		const reach = long * mix(0.4, 0.17, t) * mix(0.75, 1.15, roll());
		const [ex, ey] = [sx + way * Math.cos(turn) * reach, sy + Math.sin(turn) * reach * 0.62 + reach * 0.22];
		needles += `M${spot(sx, sy)}L${spot(ex, ey)}`;
		const many = Math.round(reach / 3.6);
		for (let k = 1; k <= many; k++) {
			const [nx, ny] = [mix(sx, ex, k / many), mix(sy, ey, k / many)];
			const lean = turn * 0.62 + (k % 2 ? -1 : 1) * mix(0.55, 0.9, roll());
			const size = mix(9, 15, roll());
			needles += `M${spot(nx, ny)}l${spot(way * Math.cos(lean) * size, Math.sin(lean) * size + 2)}`;
		}
	}
	return { wood, needles };
}

function tallPine(seed: number, wide: number) {
	const roll = dice(seed);
	const side = (y: number) => wide * mix(0.36, 0.5, y / HIGH);
	const lean = (y: number) => -26 * (1 - y / HIGH);
	let wood = `M${spot(lean(-10) - side(-10), -10)}`;
	for (const y of [110, 230, 350, 450, 540]) wood += `L${spot(lean(y) - side(y) + (roll() - 0.5) * 4, y)}`;
	wood += `Q${spot(-wide * 0.62, 588)} ${spot(-wide * 1.45, 612)}L${spot(wide * 1.35, 612)}Q${spot(wide * 0.6, 586)} ${spot(lean(540) + side(540), 540)}`;
	for (const y of [450, 350, 230, 110]) wood += `L${spot(lean(y) + side(y) + (roll() - 0.5) * 4, y)}`;
	wood += `L${spot(lean(-10) + side(-10), -10)}Z`;
	let bark = "";
	for (let i = 0; i < 26; i++) {
		const [across, y, long] = [mix(-0.8, 0.8, roll()), roll() * 540, mix(18, 64, roll())];
		bark += `M${spot(lean(y) + side(y) * across, y)}Q${spot(lean(y) + side(y) * across + mix(-4, 4, roll()), y + long / 2)} ${spot(lean(y + long) + side(y) * across, y + long)}`;
	}
	let boughs = "";
	let needles = "";
	for (const [y, way, long] of [[18, 1, 250], [36, -1, 236], [98, 1, 190], [128, -1, 214], [186, 1, 158], [214, -1, 132], [262, 1, 88]]) {
		const one = bough(lean(y) + way * side(y) * 0.7, y, way, long, roll);
		boughs += one.wood;
		needles += one.needles;
	}
	return { wood, boughs, bark, needles };
}

function grass(seed: number, high: number) {
	const roll = dice(seed);
	const blades: [number, string][] = [];
	for (let x = 0; x < LONG; x += mix(5, 15, roll())) {
		const tall = high * (0.25 + 0.75 * roll() ** 2);
		const lean = (roll() - 0.45) * tall * 0.8;
		blades.push([x, `M${spot(x - 3, 604)}Q${spot(x + lean * 0.2, 604 - tall * 0.6)} ${spot(x + lean, 604 - tall)}Q${spot(x + lean * 0.4 + 3, 604 - tall * 0.5)} ${spot(x + 5, 604)}Z`]);
	}
	return inStrips(blades);
}

const FAR = ridge(3, 430, 250, 240);
const NEARER = ridge(8, 470, 150, 170);
const HILLS = woods(14, 470, [[1700, 34], [620, 14]], [26, 62], 15);
const WOOD = woods(21, 520, [[1500, 22], [430, 8]], [90, 230], 34);
const PINE = tallPine(33, 54);
const GRASS = grass(41, 74);
const STARS = (() => {
	const roll = dice(52);
	const sizes = ["", "", ""];
	for (let i = 0; i < 330; i++) sizes[Math.min(2, Math.floor(roll() ** 2.6 * 3))] += `M${spot(roll() * 3200, roll() ** 1.3 * 400)}h.01`;
	return sizes;
})();

const CASTLE = (() => {
	const at = 1180;
	const base = HILLS.ground(at) + 6;
	const wall = (x: number, wide: number, high: number) => `M${spot(at + x, base)}v${-high}h${wide}v${high}Z`;
	const roof = (x: number, wide: number, low: number, high: number) => `M${spot(at + x - 3, base - low)}L${spot(at + x + wide / 2, base - low - high)}L${spot(at + x + wide + 3, base - low)}Z`;
	const teeth = (x: number, wide: number, high: number) => Array.from({ length: Math.floor(wide / 8) }, (_, i) => `M${spot(at + x + i * 8, base - high)}v-5h4v5Z`).join("");
	return {
		line: [
			wall(-92, 184, 42), teeth(-92, 184, 42), wall(-70, 26, 88), roof(-70, 26, 88, 40), wall(-26, 44, 112), teeth(-26, 44, 112), wall(-14, 20, 150), roof(-14, 20, 150, 54), wall(34, 22, 76), roof(34, 22, 76, 34), wall(68, 24, 60), roof(68, 24, 60, 30),
		].join(""),
		lights: [[-60, 62], [-60, 40], [-14, 92], [2, 92], [-14, 68], [2, 68], [-6, 130], [42, 56], [77, 42], [-34, 24], [18, 24]].map(([x, y]) => `M${spot(at + x, base - y)}v-7q2.5-4 5 0v7Z`).join(""),
	};
})();

function Sheet({ children, long = LONG }: { children: ReactNode; long?: number }) {
	return (
		<svg viewBox={`0 0 ${long} ${HIGH}`} preserveAspectRatio="xMinYMax slice" className="block h-full w-auto max-w-none shrink-0" style={{ aspectRatio: `${long} / ${HIGH}` }}>
			{children}
		</svg>
	);
}

function Strips({ of, ...paint }: { of: string[]; fill: string; fillOpacity?: string }) {
	return of.map((strip, i) => <path key={i} d={strip} {...paint} />);
}

function Fade({ id, from, to, top }: { id: string; from: string; to: string; top: number }) {
	return (
		<linearGradient id={id} gradientUnits="userSpaceOnUse" x1="0" y1={top} x2="0" y2={HIGH}>
			<stop offset="0" stopColor={from} />
			<stop offset="1" stopColor={to} />
		</linearGradient>
	);
}

export function Sky() {
	return (
		<div className="relative h-full w-full bg-[linear-gradient(to_bottom,var(--sky-a),var(--sky-b)_48%,var(--sky-c)_82%)]">
			<div className="absolute inset-0 overflow-hidden opacity-(--stars)">
				<Sheet long={3200}>
					{STARS.map((line, i) => (
						<path key={i} d={line} stroke="#e8ecff" strokeLinecap="round" strokeWidth={[1.3, 2.1, 3.2][i]} strokeOpacity={[0.5, 0.75, 1][i]} />
					))}
				</Sheet>
			</div>
			<div className="absolute top-[7%] left-[max(16rem,46cqw)] aspect-square h-[26%]">
				<div className="absolute -inset-[130%] bg-[radial-gradient(closest-side,var(--halo),transparent)]" />
				<div className="absolute inset-0 bg-[radial-gradient(closest-side,#fffdf4,var(--moon)_70%_98%,transparent)]" />
				<div className="absolute inset-0 bg-[radial-gradient(circle_at_34%_30%,rgb(0_0_0/0.09)_0_9%,transparent_15%),radial-gradient(circle_at_62%_56%,rgb(0_0_0/0.08)_0_13%,transparent_20%),radial-gradient(circle_at_40%_72%,rgb(0_0_0/0.06)_0_7%,transparent_13%)] opacity-(--stars)" />
			</div>
		</div>
	);
}

export function Mountains() {
	return (
		<Sheet>
			<defs>
				<Fade id="pr-far" from="var(--far-a)" to="var(--far-b)" top={170} />
				<Fade id="pr-nearer" from="var(--mid-a)" to="var(--far-b)" top={320} />
			</defs>
			<Strips of={FAR.land} fill="url(#pr-far)" />
			<Strips of={FAR.snow} fill="var(--moon)" fillOpacity="0.16" />
			<Strips of={NEARER.land} fill="url(#pr-nearer)" />
			<Strips of={NEARER.snow} fill="var(--moon)" fillOpacity="0.08" />
		</Sheet>
	);
}

export function Hills() {
	return (
		<Sheet>
			<defs>
				<Fade id="pr-hill" from="var(--hill-a)" to="var(--hill-b)" top={400} />
			</defs>
			<path d={CASTLE.line} fill="var(--hill-a)" />
			<Strips of={HILLS.strips} fill="url(#pr-hill)" />
			<path d={CASTLE.lights} fill="var(--lamp)" />
		</Sheet>
	);
}

export function Woods() {
	return (
		<Sheet>
			<defs>
				<Fade id="pr-wood" from="var(--wood-a)" to="var(--wood-b)" top={340} />
			</defs>
			<Strips of={WOOD.strips} fill="url(#pr-wood)" />
		</Sheet>
	);
}

export function Thicket({ rate, meadows }: { rate: number; meadows: number }) {
	return (
		<>
			{Array.from({ length: meadows }, (_, i) => (
				<Sheet key={i}>
					<Strips of={GRASS} fill="var(--near)" />
				</Sheet>
			))}
			<svg viewBox="-300 0 600 600" className="absolute inset-y-0 h-full w-[100cqh] -translate-x-1/2 overflow-visible" style={{ left: `calc(50cqw + var(--way, 0px) * ${rate / 2})` }}>
				<path d={PINE.wood} fill="var(--near)" />
				<path d={PINE.boughs} fill="var(--near)" />
				<path d={PINE.needles} fill="none" stroke="var(--near)" strokeWidth="1.7" strokeLinecap="round" />
				<path d={PINE.bark} fill="none" stroke="var(--bark)" strokeWidth="1.6" strokeLinecap="round" />
			</svg>
		</>
	);
}
