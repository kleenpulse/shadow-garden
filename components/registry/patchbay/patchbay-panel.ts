import { sizeCanvas, type Box } from "./patchbay-paint";

type Point = { x: number; y: number };
type Pen = CanvasRenderingContext2D;

export interface Panel {
	width: number;
	height: number;
	unit: number;
	jacks: (Point & { turn: number })[];
	leds: Point[];
	screens: Box[];
}

const SCREW = 7;
const TILE = { width: 640, height: 320 };
const STREAKS = 5;
const STRIP = 2;

let grain: HTMLCanvasElement | null = null;

function grainTile() {
	if (grain) return grain;
	const tile = document.createElement("canvas");
	const pen = tile.getContext("2d", { willReadFrequently: true });
	Object.assign(tile, TILE);
	if (!pen) return tile;
	const picture = pen.createImageData(TILE.width, TILE.height);
	const dots = new Uint32Array(picture.data.buffer);
	const steps = new Float32Array(TILE.width);
	let seed = 20827;
	const dice = () => {
		seed = (seed * 16807) % 2147483647;
		return seed / 2147483647;
	};
	for (let y = 0; y < TILE.height; y++) {
		let tone = 0;
		steps.fill(0);
		for (let n = 0; n < STREAKS; n++) {
			const from = Math.floor(dice() * TILE.width);
			const to = from + Math.floor(60 + dice() * 420);
			const step = (dice() - 0.5) * 0.11;
			steps[from] += step;
			steps[to % TILE.width] -= step;
			if (to >= TILE.width) tone += step;
		}
		for (let x = 0; x < TILE.width; x++) {
			tone += steps[x];
			const isLight = tone > 0;
			const alpha = Math.min(255, Math.abs(tone) * (isLight ? 255 : 290));
			dots[y * TILE.width + x] = (alpha << 24) | (isLight ? 0xffffff : 0);
		}
	}
	pen.putImageData(picture, 0, 0);
	grain = tile;
	return tile;
}

function ramp(pen: Pen, reach: number, stops: [number, string][]) {
	const paint = pen.createLinearGradient(-0.5 * reach, -reach, 0.5 * reach, reach);
	for (const [at, color] of stops) paint.addColorStop(at, color);
	return paint;
}

function disc(pen: Pen, radius: number, paint: string | CanvasGradient) {
	pen.beginPath();
	pen.arc(0, 0, radius, 0, 2 * Math.PI);
	pen.fillStyle = paint;
	pen.fill();
}

function ring(pen: Pen, radius: number, width: number, paint: string) {
	pen.beginPath();
	pen.arc(0, 0, radius, 0, 2 * Math.PI);
	pen.lineWidth = width;
	pen.strokeStyle = paint;
	pen.stroke();
}

const cornerOf = (turn: number, i: number, reach: number) => {
	const angle = ((i * 60 + turn) * Math.PI) / 180;
	return [reach * Math.cos(angle), reach * Math.sin(angle)] as const;
};

function hexagon(pen: Pen, turn: number, reach: number) {
	pen.beginPath();
	for (let i = 0; i < 6; i++) pen.lineTo(...cornerOf(turn, i, reach));
	pen.closePath();
}

function fall(pen: Pen, x: number, y: number, reach: number) {
	const dark = pen.createRadialGradient(x, y, reach * 0.6, x, y, reach);
	dark.addColorStop(0, "rgb(0 0 0 / 0.55)");
	dark.addColorStop(0.45, "rgb(0 0 0 / 0.2)");
	dark.addColorStop(1, "rgb(0 0 0 / 0)");
	pen.fillStyle = dark;
	pen.fillRect(x - reach, y - reach, reach * 2, reach * 2);
}

const NUT: [number, string][] = [
	[0, "#d9dde2"],
	[0.45, "#8b9199"],
	[1, "#4c5159"],
];
const BORE: [number, string][] = [
	[0, "#5d636b"],
	[0.5, "#a4aab2"],
	[1, "#e4e7eb"],
];
const LIP: [number, string][] = [
	[0, "#24272c"],
	[1, "#7d838b"],
];

function jack(pen: Pen, turn: number) {
	fall(pen, 3, 6, 35);
	for (let i = 0; i < 6; i++) {
		const light = 0.5 + 0.5 * Math.cos(((i * 60 + 30 + turn + 118) * Math.PI) / 180);
		const tone = Math.round(52 + light * 186);
		pen.beginPath();
		pen.lineTo(...cornerOf(turn, i, 29));
		pen.lineTo(...cornerOf(turn, i + 1, 29));
		pen.lineTo(...cornerOf(turn, i + 1, 25.6));
		pen.lineTo(...cornerOf(turn, i, 25.6));
		pen.closePath();
		pen.fillStyle = pen.strokeStyle = `rgb(${tone} ${tone + 3} ${tone + 8})`;
		pen.lineWidth = 0.6;
		pen.fill();
		pen.stroke();
	}
	hexagon(pen, turn, 25.8);
	pen.fillStyle = ramp(pen, 26, NUT);
	pen.fill();
	ring(pen, 21.6, 0.7, "rgb(255 255 255 / 0.2)");
	disc(pen, 18.4, "#17191d");
	disc(pen, 17.2, ramp(pen, 17, BORE));
	ring(pen, 14.6, 0.8, "rgb(29 32 37 / 0.55)");
	disc(pen, 12.6, ramp(pen, 12.6, LIP));
	disc(pen, 10.4, "#050608");
	pen.beginPath();
	pen.arc(0, 0, 8.7, 0.18 * Math.PI, 0.82 * Math.PI);
	pen.lineWidth = 1.1;
	pen.strokeStyle = "rgb(174 180 188 / 0.32)";
	pen.stroke();
}

function screw(pen: Pen, turn: number) {
	fall(pen, 0.5, 1.5, SCREW * 1.35);
	disc(pen, SCREW * 0.88, ramp(pen, SCREW, NUT));
	disc(pen, SCREW * 0.68, ramp(pen, SCREW * 0.7, BORE));
	hexagon(pen, turn, SCREW * 0.42);
	pen.fillStyle = "#0a0b0d";
	pen.fill();
}

function glass(pen: Pen, { x, y, width, height }: Box) {
	pen.beginPath();
	pen.roundRect(x, y + 1, width, height, 4);
	pen.fillStyle = "rgb(255 255 255 / 0.14)";
	pen.fill();
	pen.beginPath();
	pen.roundRect(x, y, width, height, 4);
	pen.fillStyle = "#07080b";
	pen.fill();
	const shine = pen.createLinearGradient(x, y, x + height * 0.27, y + height);
	shine.addColorStop(0, "rgb(255 255 255 / 0.1)");
	shine.addColorStop(0.5, "rgb(255 255 255 / 0.025)");
	shine.addColorStop(0.51, "rgb(255 255 255 / 0)");
	pen.fillStyle = shine;
	pen.fill();
	pen.fillStyle = "rgb(0 0 0 / 0.6)";
	pen.fillRect(x + 3, y, width - 6, 1);
}

export function openPanel(canvas: HTMLCanvasElement, width: number, height: number, dpr: number) {
	const pen = canvas.getContext("2d", { willReadFrequently: true });
	sizeCanvas(canvas, width, height, dpr);
	pen?.setTransform(1, 0, 0, 1, 0, 0);
	pen?.clearRect(0, 0, canvas.width, canvas.height);
	return pen;
}

export function paintPanel(canvas: HTMLCanvasElement, { width, height, unit, jacks, leds, screens }: Panel, dpr: number) {
	const pen = openPanel(canvas, width, height, dpr);
	if (!pen || width < 2 || height < 2) return;
	const place = (x: number, y: number, scale: number, draw: () => void) => {
		pen.setTransform(dpr * scale, 0, 0, dpr * scale, x * dpr, y * dpr);
		draw();
		pen.setTransform(dpr, 0, 0, dpr, 0, 0);
	};

	const metal = pen.createPattern(grainTile(), "repeat");
	if (metal) {
		pen.fillStyle = metal;
		pen.fillRect(0, 0, canvas.width, canvas.height);
	}
	pen.setTransform(dpr, 0, 0, dpr, 0, 0);
	for (let y = 0; y < height; y += STRIP) {
		const down = y / height;
		pen.fillStyle = down < 0.38 ? `rgb(255 255 255 / ${0.06 - 0.118 * down})` : `rgb(0 0 0 / ${0.26 * (down - 0.38)})`;
		pen.fillRect(0, y, width, STRIP);
	}
	pen.fillStyle = "rgb(255 255 255 / 0.13)";
	pen.fillRect(0, 0, width, 1);
	pen.fillStyle = "rgb(0 0 0 / 0.4)";
	pen.fillRect(0, height - 1, width, 1);

	const inset = 10 + SCREW;
	const corner = inset + SCREW + 3;
	const isCrowded = screens.some((box) => (box.x < corner || box.x + box.width > width - corner) && box.y + box.height > height - corner);
	const low = isCrowded ? Math.min(...screens.map(({ y }) => y)) - SCREW - 6 : height - inset;
	if (height > 340)
		[
			[inset, inset, 11],
			[width - inset, inset, 38],
			[inset, low, 52],
			[width - inset, low, 24],
		].forEach(([x, y, turn]) => place(x, y, 1, () => screw(pen, turn)));
	for (const { x, y, turn } of jacks) place(x, y, unit, () => jack(pen, turn));
	for (const { x, y } of leds) place(x, y, Math.max(0.8, unit), () => disc(pen, 4.2, "rgb(0 0 0 / 0.5)"));
	for (const box of screens) glass(pen, box);
}
