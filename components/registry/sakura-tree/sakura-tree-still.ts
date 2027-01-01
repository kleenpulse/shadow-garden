import { NODE, PANELS, PANEL_WIDE, SCREEN_HIGH, SCREEN_LONG, TAU, dice, mix, type Painting } from "./sakura-tree-painting";
import { HALF_VIEW, standAt, type Light, type SakuraWeather, type Wish } from "./sakura-tree-room";

const LEAF_OF: Record<SakuraWeather, [lit: string, shade: string, dark: string]> = {
	clear: ["#e3b95c", "#a77b31", "#5d3f17"],
	breezy: ["#dfb255", "#a2752d", "#583b15"],
	overcast: ["#d8d6cf", "#a9abae", "#63666b"],
	storm: ["#a9a6a3", "#73747a", "#3c3d44"],
};
const toCss = (light: Light, dim: number) => `rgb(${light.map((part) => Math.round(255 * Math.min(1, part * dim) ** (1 / 2.2))).join(" ")})`;

export function createStill(canvas: HTMLCanvasElement) {
	const ctx = canvas.getContext("2d");

	const paintGold = (context: CanvasRenderingContext2D, [lit, shade, dark]: [string, string, string], lampAt: number) => {
		for (let panel = 0; panel < PANELS; panel++) {
			const from = panel * PANEL_WIDE;
			const glow = context.createRadialGradient(lampAt, 0.1, 0.1, lampAt + 0.2, 0.3, 2.9);
			glow.addColorStop(0, panel % 2 ? lit : shade);
			glow.addColorStop(0.45, shade);
			glow.addColorStop(1, dark);
			context.fillStyle = glow;
			context.fillRect(from, 0, PANEL_WIDE, SCREEN_HIGH);
		}
		context.strokeStyle = "rgb(0 0 0 / 0.1)";
		context.lineWidth = 0.0016;
		context.beginPath();
		for (let x = 0.109; x < SCREEN_LONG; x += 0.109) context.rect(x, 0, 0, SCREEN_HIGH);
		for (let y = 0.109; y < SCREEN_HIGH; y += 0.109) context.rect(0, y, SCREEN_LONG, 0);
		context.stroke();
	};
	const paintWood = (context: CanvasRenderingContext2D, { stems }: Painting) => {
		for (const { nodes, count, level } of [...stems].sort((a, b) => b.level - a.level)) {
			context.fillStyle = ["#2a201a", "#2f241d", "#3a2c22", "#46362a"][level];
			context.beginPath();
			for (let k = 0; k < 2 * count; k++) {
				const isBack = k >= count;
				const i = isBack ? 2 * count - 1 - k : k;
				const [before, after] = [Math.max(i - 1, 0) * NODE, Math.min(i + 1, count - 1) * NODE];
				const [dx, dy] = [nodes[after] - nodes[before], nodes[after + 1] - nodes[before + 1]];
				const reach = (nodes[i * NODE + 2] / (Math.hypot(dx, dy) || 1)) * (isBack ? -1 : 1);
				context.lineTo(nodes[i * NODE] - dy * reach, nodes[i * NODE + 1] + dx * reach);
			}
			context.fill();
		}
	};
	const paintClouds = (context: CanvasRenderingContext2D, { clouds }: Painting, [lit, shade]: string[]) => {
		context.lineCap = "round";
		for (const [grown, color] of [[0.05, "rgb(60 32 8 / 0.5)"], [0.046, lit], [0.041, shade]] as const) {
			context.strokeStyle = color;
			for (const { from, to, y, radius } of clouds) {
				context.lineWidth = 2 * (radius + grown);
				context.beginPath();
				context.moveTo(from, y);
				context.lineTo(to, y);
				context.stroke();
			}
		}
	};
	const paintPetal = (context: CanvasRenderingContext2D, long: number) => {
		context.moveTo(0, 0);
		context.bezierCurveTo(long * 0.2, long * 0.46, long * 0.9, long * 0.5, long, long * 0.07);
		context.lineTo(long * 0.9, 0);
		context.lineTo(long, -long * 0.07);
		context.bezierCurveTo(long * 0.9, -long * 0.5, long * 0.2, -long * 0.46, 0, 0);
	};
	const paintLantern = (context: CanvasRenderingContext2D, x: number, y: number) => {
		const glow = context.createRadialGradient(x, y + 0.14, 0.01, x, y + 0.14, 0.5);
		glow.addColorStop(0, "rgb(255 214 150 / 0.5)");
		glow.addColorStop(0.35, "rgb(255 205 140 / 0.12)");
		glow.addColorStop(1, "rgb(255 205 140 / 0)");
		context.fillStyle = glow;
		context.fillRect(x - 0.5, y - 0.36, 1, 1);
		const paper = context.createLinearGradient(0, y + 0.04, 0, y + 0.28);
		paper.addColorStop(0, "#f3cf94");
		paper.addColorStop(0.35, "#fff1cf");
		paper.addColorStop(1, "#dcb47c");
		context.fillStyle = paper;
		context.fillRect(x - 0.078, y + 0.04, 0.156, 0.24);
		context.fillStyle = "#1a0f0c";
		for (const side of [-1, 1]) context.fillRect(x + side * 0.08 - 0.004, y, 0.008, 0.29);
		for (const high of [0.04, 0.276]) context.fillRect(x - 0.088, y + high, 0.176, 0.01);
	};
	const at = (context: CanvasRenderingContext2D, x: number, y: number, turn: number, paint: () => void) => {
		context.save();
		context.translate(x, y);
		context.rotate(turn);
		context.beginPath();
		paint();
		context.fill();
		context.restore();
	};
	const paintFlowers = (context: CanvasRenderingContext2D, { leaves, blossoms }: Painting, { leaf, blossom, bloomAmount }: Wish) => {
		for (const { x, y, size, turn, shade } of leaves) {
			context.fillStyle = shade > 0.62 ? "#7a3320" : toCss(leaf, 0.55 + 0.5 * shade);
			at(context, x, y, turn, () => context.ellipse(0, 0, size * 0.48, size * 0.17, 0, 0, TAU));
		}
		for (const { x, y, size, turn, shade, kind, rank } of blossoms) {
			if (rank > bloomAmount) continue;
			const petals = kind === 11 ? 1 : kind > 7 ? 3 : 5;
			context.fillStyle = petals === 1 ? "#d98a97" : toCss(blossom, mix(0.72, 0.95, shade));
			at(context, x, y, turn, () => {
				for (let i = 0; i < petals; i++) {
					paintPetal(context, size * 0.48);
					context.rotate(petals === 5 ? TAU / 5 : 0.5);
				}
			});
			context.fillStyle = "#b4505c";
			if (petals > 1) at(context, x, y, 0, () => context.arc(0, 0, size * 0.07, 0, TAU));
		}
	};

	return {
		draw(painting: Painting, wish: Wish, { bufferWidth, bufferHeight }: { bufferWidth: number; bufferHeight: number }) {
			if (!ctx) return;
			canvas.width = bufferWidth;
			canvas.height = bufferHeight;
			const leafOf = LEAF_OF[wish.weather] ?? LEAF_OF.clear;
			const { away, home, lamp } = standAt(wish.distance, bufferWidth / bufferHeight);
			const scale = bufferHeight / (2 * HALF_VIEW * away);
			const lampAt = SCREEN_LONG / 2 + lamp;
			ctx.fillStyle = "#0c0a09";
			ctx.fillRect(0, 0, bufferWidth, bufferHeight);
			ctx.translate(bufferWidth / 2 - (SCREEN_LONG / 2 + home) * scale * 0.93, bufferHeight / 2 + 0.81 * scale);
			ctx.scale(scale * 0.93, -scale);
			const floor = ctx.createRadialGradient(lampAt, -0.1, 0.05, lampAt, -0.1, 2.2);
			floor.addColorStop(0, "#a8703a");
			floor.addColorStop(0.3, "#4a2b17");
			floor.addColorStop(1, "#120c09");
			ctx.fillStyle = floor;
			ctx.fillRect(-9, -3, 22, 3.02);
			ctx.save();
			ctx.beginPath();
			ctx.rect(0, 0, SCREEN_LONG, SCREEN_HIGH);
			ctx.clip();
			paintGold(ctx, leafOf, lampAt);
			paintWood(ctx, painting);
			paintClouds(ctx, painting, leafOf);
			paintFlowers(ctx, painting, wish);
			ctx.fillStyle = "rgb(0 0 0 / 0.16)";
			for (let panel = 0; panel < PANELS; panel += 2) ctx.fillRect(panel * PANEL_WIDE, 0, PANEL_WIDE, SCREEN_HIGH);
			ctx.restore();
			ctx.strokeStyle = "#1a0f0c";
			ctx.lineWidth = 0.036;
			ctx.strokeRect(0.018, 0.018, SCREEN_LONG - 0.036, SCREEN_HIGH - 0.036);
			const roll = dice(painting.seed + 3);
			ctx.fillStyle = toCss(wish.blossom, 0.8);
			for (let i = 0; i < 90; i++) at(ctx, roll() * SCREEN_LONG, i < 60 ? -0.03 - roll() * 0.2 : roll() * SCREEN_HIGH, roll() * TAU, () => ctx.ellipse(0, 0, 0.016, 0.006, 0, 0, TAU));
			paintLantern(ctx, lampAt, -0.16);
		},
	};
}
export type Still = ReturnType<typeof createStill>;
