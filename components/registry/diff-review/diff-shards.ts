export type Cut = ReadonlyArray<{ x: number; y: number }>;

export const REACH = 30;

export function seeded(key: string) {
	let state = 2166136261;
	for (let i = 0; i < key.length; i++) state = Math.imul(state ^ key.charCodeAt(i), 16777619);
	return () => {
		state = (state + 0x6d2b79f5) | 0;
		let mixed = Math.imul(state ^ (state >>> 15), state | 1);
		mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
		return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
	};
}

const near = (value: number) => Number(value.toFixed(1));
const points = (cut: Cut, drop = 0) => cut.map(({ x, y }) => `${Number(x.toFixed(2))} ${near(y + drop)}`).join("L");

export const lineOf = (cut: Cut, drop = 0) => `M${points(cut, drop)}`;
export const edgeOf = (cut: Cut, end: number, drop = 0) => `M0 ${end}L${points(cut, drop)}V${end}`;

export function cutOf(key: string): Cut {
	const random = seeded(key);
	const lean = (random() - 0.5) * 6;
	const bends = [{ x: 0, y: -lean + (random() - 0.5) * 4 }];
	while (bends[bends.length - 1].x < 100) {
		const x = bends[bends.length - 1].x + 6 + random() * 17;
		const end = x > 93 ? 100 : x;
		bends.push({ x: end, y: Math.max(-5, Math.min(5, lean * (end / 50 - 1) + (random() - 0.5) * 7)) });
	}
	return bends.flatMap((bend, i) => {
		const next = bends[i + 1];
		if (!next) return [bend];
		const chips = Math.round((next.x - bend.x) / 5);
		const between = Array.from({ length: chips }, (_, k) => {
			const share = (k + 0.3 + random() * 0.6) / (chips + 0.4);
			return { x: bend.x + (next.x - bend.x) * share, y: bend.y + (next.y - bend.y) * share + (random() - 0.5) * 2.6 };
		});
		return [bend, ...between];
	});
}

export function seamOf(key: string, cut: Cut, gap: number, thick = 1) {
	const random = seeded(`${key}/seam`);
	const side = (base: number) => cut.map(({ x, y }) => ({ x, y: y + base + thick * (0.5 + random()) * (base > 0 ? 1 : -1) }));
	return `${lineOf(side(0))}L${points(side(gap).reverse())}Z`;
}

export function veinsOf(key: string, cut: Cut, gap: number) {
	const random = seeded(`${key}/veins`);
	const veins = Array.from({ length: 3 + Math.floor(random() * 3) }, () => {
		const x = 34 + random() * 64;
		const out = random() < 0.5 ? -1 : 1;
		const next = Math.max(1, cut.findIndex((point) => point.x > x));
		const [a, b] = [cut[next - 1], cut[next]];
		const y = (out > 0 ? gap : 0) + a.y + ((b.y - a.y) * (x - a.x)) / Math.max(0.01, b.x - a.x);
		const [lean, long, kink] = [(random() - 0.5) * 3.6, 10 + random() * 16, 0.35 + random() * 0.3];
		return [`${near(x)} ${near(y)}`, `${near(x + lean * kink * 1.5)} ${near(y + out * long * kink)}`, `${near(x + lean)} ${near(y + out * long)}`];
	});
	return { trunks: veins.map(([start, bend]) => `M${start}L${bend}`).join(""), tips: veins.map(([, bend, tip]) => `M${bend}L${tip}`).join("") };
}

export function specksOf(key: string, count: number) {
	const random = seeded(`${key}/specks`);
	return Array.from({ length: count }, () => `M${near(4 + random() * 92)} ${near(8 + random() * 84)}h.01`).join("");
}
