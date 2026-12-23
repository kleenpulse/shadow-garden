import type { Shape } from "../../lib/card-shape";
import { cardSize, COLUMN } from "./frame";

const CORNER = 200;

export type Frame = { x: number; y: number; width: number; height: number };

export const frameOf = (shape: Shape): Frame => ({
	x: CORNER,
	y: CORNER,
	...cardSize(shape),
});

export const CAPTURE_CSS = `
[data-catalog-card][data-on-stage] {
	--card-column: ${COLUMN}px !important;
	position: fixed !important;
	left: ${CORNER}px !important;
	top: ${CORNER}px !important;
	z-index: 2147483647 !important;
}
[data-catalog-card] > :first-child { border-radius: 0 !important; }
[data-catalog-card] > :not(:first-child),
[data-card-copy],
[data-card-still] { visibility: hidden !important; }
[data-live] { transition: none !important; }
nextjs-portal { display: none !important; }
`;

export const STAGED_PIECE = ".h-dvh > :first-child:not(:has(> a))";

export const fullscreenCss = (column: number) => `
html { --card-column: ${column}px; background: var(--color-panel) !important; }
body.card-melt { min-height: 0 !important; transform: scale(1); }
body.card-melt, .card-melt .h-dvh {
	height: calc(100dvh - var(--card-column) * 0.28) !important;
	background: none !important;
}
.h-dvh { grid-template: minmax(0, 1fr) / minmax(0, 1fr) !important; }
.h-dvh > :first-child { min-height: 0 !important; }
[class*="bg-black/50"] { background-color: rgb(0 0 0 / 12%) !important; }
.h-dvh > :not(:first-child),
.h-dvh nav,
.h-dvh :has(> :is(h1, h2)),
nextjs-portal { display: none !important; }
`;

export function liftOffText() {
	document.body.classList.add("card-melt");
}

export function centreOf(selector: string) {
	const box = document.querySelector(selector)?.getBoundingClientRect();
	if (!box) throw new Error(`nothing matches ${selector}`);
	return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

export function isHydrated(selector: string) {
	const found = [...document.querySelectorAll(selector)];
	return (
		found.length > 0 &&
		found.every((node) =>
			Object.keys(node).some((key) => key.startsWith("__reactProps")),
		)
	);
}

export function putOnStage(slug: string, width: number, height: number) {
	document
		.querySelector("[data-on-stage]")
		?.removeAttribute("data-on-stage");
	const card = document.querySelector<HTMLElement>(
		`[data-catalog-card="${slug}"]`,
	);
	if (!card) return false;
	card.setAttribute("data-on-stage", "");
	card.style.width = `${width}px`;
	card.style.height = `${height}px`;
	return true;
}

export function liveState() {
	return (
		document
			.querySelector("[data-on-stage] [data-live]")
			?.getAttribute("data-live") ?? null
	);
}

export function demoState() {
	return (
		document
			.querySelector("[data-on-stage] [data-live]")
			?.getAttribute("data-demo") ?? null
	);
}

export function leftovers() {
	return document.querySelectorAll(
		"[data-live], [data-catalog-card] canvas",
	).length;
}

export function countFrames(ms: number) {
	return new Promise<number>((resolve) => {
		const end = performance.now() + ms;
		let frames = 0;
		const tick = () => {
			frames += 1;
			if (performance.now() < end) requestAnimationFrame(tick);
			else resolve(frames);
		};
		requestAnimationFrame(tick);
	});
}

export async function changedShare(first: string, second: string | null) {
	const read = async (source: string) => {
		const image = new Image();
		image.src = source;
		await image.decode();
		const canvas = Object.assign(document.createElement("canvas"), {
			width: 320,
			height: 320,
		});
		const context = canvas.getContext("2d", { willReadFrequently: true });
		if (!context) throw new Error("no 2d context");
		context.drawImage(image, 0, 0, canvas.width, canvas.height);
		return context.getImageData(0, 0, canvas.width, canvas.height).data;
	};
	const a = await read(first);
	const b = second ? await read(second) : null;
	let changed = 0;
	for (let i = 0; i < a.length; i += 4) {
		const far = [0, 1, 2].some(
			(channel) =>
				Math.abs(a[i + channel] - (b ? b[i + channel] : a[channel])) > 10,
		);
		if (far) changed += 1;
	}
	return changed / (a.length / 4);
}
