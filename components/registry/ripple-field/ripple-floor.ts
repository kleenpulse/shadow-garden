import { tileFor } from "./ripple-water";

export interface Floor {
	cols: number;
	rows: number;
	tiles: Uint8Array;
}

const DOTS = 4;

const roll = (x: number, y: number) => {
	let dice = Math.imul(x, 374761393) + Math.imul(y, 668265263);
	dice = Math.imul(dice ^ (dice >>> 13), 1274126177);
	return dice ^ (dice >>> 16);
};

function write(text: string, canvas: HTMLCanvasElement, across: number, tall: number, face: CSSStyleDeclaration) {
	const context = canvas.getContext("2d", { willReadFrequently: true });
	if (!context) return null;
	const words = text.split(/\s+/).filter(Boolean);
	const air = 0.05 + (Number.parseFloat(face.letterSpacing) || 0) / (Number.parseFloat(face.fontSize) || 16);
	const setFont = (size: number) => {
		context.font = `${face.fontWeight} ${size}px ${face.fontFamily}`;
		context.letterSpacing = `${size * air}px`;
	};
	const wrap = (count: number) => {
		const lines: string[] = [];
		const most = words.join(" ").length / count;
		for (const word of words) {
			const last = lines[lines.length - 1];
			if (last !== undefined && (lines.length === count || `${last} ${word}`.length <= most + 1)) lines[lines.length - 1] = `${last} ${word}`;
			else lines.push(word);
		}
		return lines;
	};
	setFont(100);
	let best = { size: 0, lines: [text] };
	for (let count = 1; count <= Math.min(4, words.length); count++) {
		const lines = wrap(count);
		const wide = Math.max(...lines.map((line) => context.measureText(line).width));
		const size = Math.min((across * 0.86 * 100) / wide, (tall * 0.7) / (lines.length * 0.92));
		if (size > best.size) best = { size, lines };
	}
	setFont(best.size);
	context.textAlign = "center";
	context.textBaseline = "alphabetic";
	for (const [i, line] of best.lines.entries()) context.fillText(line, canvas.width / 2, canvas.height / 2 + (i - (best.lines.length - 1) / 2) * best.size * 0.92 + best.size * 0.35);
	return context.getImageData(0, 0, canvas.width, canvas.height).data;
}

export function layFloor(text: string, width: number, height: number, face: CSSStyleDeclaration): Floor {
	const tile = tileFor(width, height);
	const cols = Math.ceil(width / tile / 2) * 2 + 2;
	const rows = Math.ceil(height / tile / 2) * 2 + 2;
	const canvas = document.createElement("canvas");
	canvas.width = cols * DOTS;
	canvas.height = rows * DOTS;
	const ink = text ? write(text, canvas, (width / tile) * DOTS, (height / tile) * DOTS, face) : null;
	const tiles = new Uint8Array(cols * rows * 4);
	for (let i = 0; i < cols * rows; i++) {
		const x = i % cols;
		const y = Math.floor(i / cols);
		const dice = roll(x - cols / 2, y - rows / 2);
		tiles[i * 4] = dice;
		tiles[i * 4 + 1] = dice >>> 8;
		tiles[i * 4 + 2] = dice >>> 16;
		if (!ink) continue;
		let sum = 0;
		for (let dot = 0; dot < DOTS * DOTS; dot++) sum += ink[(((rows - 1 - y) * DOTS + Math.floor(dot / DOTS)) * canvas.width + x * DOTS + (dot % DOTS)) * 4 + 3];
		tiles[i * 4 + 3] = sum / (DOTS * DOTS);
	}
	return { cols, rows, tiles };
}
