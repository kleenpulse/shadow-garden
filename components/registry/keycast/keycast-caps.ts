import { CAP, CAP_VERTEX, PLATE } from "./keycast-shaders";

export type Rgb = [number, number, number];

export interface Cap {
	sign: string;
	wide: number;
	isBright: boolean;
	press: number;
	rise: number;
	spot?: Spot;
	print?: string;
	round?: number;
}

type Spot = [left: number, top: number, right: number, bottom: number];

export interface Plate {
	x: number;
	y: number;
	wide: number;
	alpha: number;
	scale: number;
	caps: Cap[];
}

export interface Dress {
	cap: Rgb;
	accent: Rgb;
	plate: Rgb;
	face: string;
}

export interface Rack {
	canvas: HTMLCanvasElement;
	state: () => "waiting" | "ready" | "failed";
	resize: (width: number, height: number, ratio: number, unit: number) => void;
	paint: (plates: Plate[], dress: Dress) => void;
	forget: () => void;
	close: () => void;
}

const FLOATS = 16;
const SHEET = 1024;
const FACE = 0.69;
const RIM = 0.31;
const PRINT = 100;
const NOWHERE: Spot = [0, 0, 0, 0];
const GLYPHS = new Map(Object.entries({
	"⌘": "M9 9h6v6H9zM9 9H6.6A2.6 2.6 0 1 1 9 6.6zM15 9V6.6A2.6 2.6 0 1 1 17.4 9zM15 15h2.4a2.6 2.6 0 1 1-2.4 2.4zM9 15v2.4A2.6 2.6 0 1 1 6.6 15z",
	"⌥": "M3 6h5.5l7 12H21M14.5 6H21",
	"⇧": "M12 4l8 8.5h-4V19H8v-6.5H4z",
	"⇪": "M12 3l8 8h-4v4H8v-4H4zM8 19.5h8",
	"⌃": "M5.5 14.5L12 8l6.5 6.5",
	"⏎": "M20 6v7.5H5M9.5 9L5 13.5 9.5 18",
	"⌫": "M9 5.5h11.5v13H9L3.5 12zM12 9.5l5 5M17 9.5l-5 5",
	"⌦": "M15 5.5H3.5v13H15l5.5-6.5zM7 9.5l5 5M12 9.5l-5 5",
	"⇥": "M3.5 12H16M11 7l5 5-5 5M20 6v12",
	"␣": "M4 10v5.5h16V10",
	"⊞": "M4.5 4.5h6.5v6.5H4.5zM13.5 4.5H20v6.5h-6.5zM4.5 13.5h6.5V20H4.5zM13.5 13.5H20V20h-6.5z",
	"↑": "M12 19V5M6 11l6-6 6 6",
	"↓": "M12 5v14M6 13l6 6 6-6",
	"←": "M19 12H5M11 6l-6 6 6 6",
	"→": "M5 12h14M13 6l6 6-6 6",
}));

function writeSign(context: CanvasRenderingContext2D, sign: string, x: number, y: number, most: number, unit: number, face: string) {
	const glyph = GLYPHS.get(sign);
	context.save();
	context.translate(x, y);
	if (glyph) {
		const scale = (unit * 0.42) / 24;
		context.scale(scale, scale);
		context.translate(-12, -12);
		context.lineWidth = 2.1;
		context.lineCap = context.lineJoin = "round";
		context.stroke(new Path2D(glyph));
	} else {
		const isWord = sign.length > 1 && !sign.startsWith("×");
		context.textAlign = "center";
		context.textBaseline = "alphabetic";
		context.font = `600 ${PRINT}px ${face}`;
		const scale = Math.min((unit * (isWord ? 0.28 : 0.42)) / PRINT, most / context.measureText(sign).width);
		const { actualBoundingBoxAscent: up, actualBoundingBoxDescent: down } = context.measureText(isWord ? "Hx" : sign);
		context.scale(scale, scale);
		context.fillText(sign, 0, (up - down) / 2);
	}
	context.restore();
}

function openSheet(put: (context: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) => void) {
	const canvas = document.createElement("canvas");
	canvas.width = canvas.height = SHEET;
	const context = canvas.getContext("2d", { willReadFrequently: true });
	const spots = new Map<string, Spot>();
	const fresh: { sign: string; x: number; y: number; w: number; h: number }[] = [];
	const next = { x: 0, y: 0 };
	let round = 0;
	let sharp = 1;
	const clear = (to = 1) => {
		round++;
		sharp = to;
		spots.clear();
		fresh.length = next.x = next.y = 0;
		context?.clearRect(0, 0, SHEET, SHEET);
	};
	const place = (plates: Plate[], unit: number) => {
		const h = Math.ceil(FACE * unit);
		for (const { caps } of plates)
			for (const cap of caps) {
				const { sign, wide } = cap;
				if (cap.print === sign && cap.round === round) continue;
				const key = `${sign} ${wide}`;
				let spot = spots.get(key);
				if (!spot) {
					const w = Math.ceil((wide - RIM) * unit);
					if (next.x + w > SHEET) Object.assign(next, { x: 0, y: next.y + h });
					if (w > SHEET || next.y + h > SHEET) return false;
					spot = [(next.x + 0.5) / SHEET, (next.y + 0.5) / SHEET, (next.x + w - 0.5) / SHEET, (next.y + h - 0.5) / SHEET];
					spots.set(key, spot);
					fresh.push({ sign, x: next.x, y: next.y, w, h });
					next.x += w;
				}
				Object.assign(cap, { spot, print: sign, round });
			}
		return true;
	};
	const ink = (plates: Plate[], unit: number, face: string) => {
		let isPlaced = place(plates, unit * sharp) && (sharp === 1 || fresh.length === 0);
		for (let to = 1; !isPlaced && to > 0.001; to *= 0.8) {
			clear(to);
			isPlaced = place(plates, unit * sharp);
		}
		if (!context || fresh.length === 0) return;
		context.fillStyle = context.strokeStyle = "#fff";
		for (const { sign, x, y, w, h } of fresh) writeSign(context, sign, x + w / 2, y + h / 2, w * 0.9, unit * sharp, face);
		const first = fresh[0];
		const last = fresh[fresh.length - 1];
		const isRow = first.y === last.y;
		put(context, isRow ? first.x : 0, first.y, isRow ? last.x + last.w - first.x : SHEET, last.y + last.h - first.y);
		fresh.length = 0;
	};
	return { clear, ink };
}

const fit = (canvas: HTMLCanvasElement, { width, height, ratio }: { width: number; height: number; ratio: number }) => {
	const wide = Math.max(1, Math.round(width * ratio));
	const high = Math.max(1, Math.round(height * ratio));
	if (canvas.width !== wide) canvas.width = wide;
	if (canvas.height !== high) canvas.height = high;
};

export function openRack(canvas: HTMLCanvasElement): Rack | null {
	const gl = canvas.getContext("webgl2", { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false });
	if (!gl) return null;
	const parallel = gl.getExtension("KHR_parallel_shader_compile");
	const make = (fragment: string) => {
		const program = gl.createProgram();
		for (const [kind, source] of [[gl.VERTEX_SHADER, CAP_VERTEX], [gl.FRAGMENT_SHADER, fragment]] as const) {
			const shader = gl.createShader(kind);
			if (!shader) continue;
			gl.shaderSource(shader, source);
			gl.compileShader(shader);
			gl.attachShader(program, shader);
			gl.deleteShader(shader);
		}
		gl.linkProgram(program);
		return { program, at: {} as Record<string, WebGLUniformLocation | null> };
	};
	const cap = make(CAP);
	const plate = make(PLATE);
	const kits = [cap, plate];
	const fence = parallel ? null : gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
	if (fence) gl.flush();
	const isLinked = () => (fence ? gl.getSyncParameter(fence, gl.SYNC_STATUS) === gl.SIGNALED : !parallel || kits.every(({ program }) => gl.getProgramParameter(program, parallel.COMPLETION_STATUS_KHR)));

	let data = new Float32Array(100 * FLOATS);
	gl.bindVertexArray(gl.createVertexArray());
	gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
	gl.bufferData(gl.ARRAY_BUFFER, data.byteLength, gl.DYNAMIC_DRAW);
	for (let i = 0; i < 4; i++) {
		gl.enableVertexAttribArray(i);
		gl.vertexAttribDivisor(i, 1);
	}
	gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
	gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, SHEET, SHEET);
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
	gl.enable(gl.BLEND);
	gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
	gl.clearColor(0, 0, 0, 0);

	const sheet = openSheet((context, x, y, w, h) => gl.texSubImage2D(gl.TEXTURE_2D, 0, x, y, gl.RGBA, gl.UNSIGNED_BYTE, context.getImageData(x, y, w, h)));
	const size = { width: 1, height: 1, ratio: 1, unit: 64, inked: 0, face: "" };
	let phase: "waiting" | "ready" | "failed" = "waiting";
	let count = 0;

	const add = (item: Plate, cap: Cap | null, middle: number, color: Rgb) => {
		const at = count++ * FLOATS;
		const pixel = size.unit * item.scale;
		data[at] = item.x + middle * pixel;
		data[at + 1] = item.y;
		data[at + 6] = item.alpha;
		data[at + 7] = item.scale;
		data.set(color, at + 12);
		if (cap) {
			data[at + 2] = (cap.wide / 2 + 0.35) * pixel;
			data[at + 3] = (1 + cap.rise * 0.5) * pixel;
			data[at + 4] = cap.wide;
			data[at + 5] = cap.press;
			data[at + 15] = cap.rise;
			data.set(cap.spot ?? NOWHERE, at + 8);
		} else {
			data[at + 2] = (item.wide / 2 + 0.6) * pixel;
			data[at + 3] = 1.25 * pixel;
			data[at + 4] = item.wide;
		}
	};
	const draw = ({ program, at }: (typeof kits)[number], from: number, many: number, led: Rgb) => {
		if (many === 0) return;
		gl.useProgram(program);
		gl.uniform2f(at.uStage, size.width, size.height);
		gl.uniform1f(at.uUnit, size.unit);
		gl.uniform1f(at.uRatio, size.ratio);
		gl.uniform3f(at.uLed, led[0], led[1], led[2]);
		for (let i = 0; i < 4; i++) gl.vertexAttribPointer(i, 4, gl.FLOAT, false, FLOATS * 4, (from * FLOATS + i * 4) * 4);
		gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, many);
	};

	return {
		canvas,

		state() {
			if (phase !== "waiting" || gl.isContextLost() || !isLinked()) return phase;
			phase = "ready";
			for (const { program, at } of kits) {
				if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
					console.warn(`Keycast: ${gl.getProgramInfoLog(program) ?? "a program did not link"}`, ...(gl.getAttachedShaders(program) ?? []).map((shader) => gl.getShaderInfoLog(shader)));
					phase = "failed";
					break;
				}
				for (const name of ["uStage", "uUnit", "uRatio", "uLed"]) at[name] = gl.getUniformLocation(program, name);
			}
			return phase;
		},

		resize(width, height, ratio, unit) {
			Object.assign(size, { width, height, ratio, unit });
		},

		paint(plates, dress) {
			fit(canvas, size);
			const unit = size.unit * size.ratio;
			if (size.inked !== unit || size.face !== dress.face) {
				Object.assign(size, { inked: unit, face: dress.face });
				sheet.clear();
			}
			sheet.ink(plates, unit, dress.face);
			let many = plates.length;
			for (const { caps } of plates) many += caps.length;
			if (many * FLOATS > data.length) {
				data = new Float32Array(many * 2 * FLOATS);
				gl.bufferData(gl.ARRAY_BUFFER, data.byteLength, gl.DYNAMIC_DRAW);
			}
			count = 0;
			for (const item of plates) add(item, null, 0, dress.plate);
			const first = count;
			for (const item of plates) {
				let left = item.wide / -2;
				for (const cap of item.caps) {
					add(item, cap, left + cap.wide / 2, cap.isBright ? dress.accent : dress.cap);
					left += cap.wide;
				}
			}
			gl.viewport(0, 0, canvas.width, canvas.height);
			gl.clear(gl.COLOR_BUFFER_BIT);
			gl.bufferSubData(gl.ARRAY_BUFFER, 0, data, 0, count * FLOATS);
			draw(plate, 0, first, dress.accent);
			draw(cap, first, count - first, dress.accent);
		},

		forget() {
			size.inked = 0;
		},

		close() {
			gl.getExtension("WEBGL_lose_context")?.loseContext();
		},
	};
}

const toCss = (color: Rgb, light = 1) => `rgb(${color.map((value) => Math.round(255 * Math.min(1, value * light) ** (1 / 2.2))).join(" ")})`;

export function openFlatRack(canvas: HTMLCanvasElement): Rack | null {
	const context = canvas.getContext("2d");
	if (!context) return null;
	const size = { width: 1, height: 1, ratio: 1, unit: 64 };
	const box = (x: number, y: number, wide: number, high: number, round: number, color: string) => {
		context.fillStyle = color;
		context.beginPath();
		context.roundRect(x - wide / 2, y - high / 2, wide, high, round);
		context.fill();
	};
	return {
		canvas,
		state: () => "ready",
		resize(width, height, ratio, unit) {
			Object.assign(size, { width, height, ratio, unit });
		},
		paint(plates, dress) {
			fit(canvas, size);
			context.setTransform(size.ratio, 0, 0, size.ratio, 0, 0);
			context.clearRect(0, 0, size.width, size.height);
			for (const { x, y, wide, alpha, scale, caps } of plates) {
				context.setTransform(size.ratio * scale * size.unit, 0, 0, size.ratio * scale * size.unit, x * size.ratio, y * size.ratio);
				context.globalAlpha = alpha;
				box(0, 0.08, wide + 0.34, 1.14, 0.2, toCss(dress.plate, 0.4));
				box(0, 0, wide + 0.34, 1.14, 0.2, toCss(dress.plate));
				let left = wide / -2;
				for (const cap of caps) {
					const color = cap.isBright ? dress.accent : dress.cap;
					const middle = left + cap.wide / 2;
					const high = -0.1 - cap.rise + cap.press * 0.1;
					box(middle, 0, cap.wide - 0.06, 0.88, 0.1, toCss(color, 0.35));
					box(middle, high, cap.wide - 0.24, 0.68, 0.12, toCss(color));
					const isLight = color[0] * 0.3 + color[1] * 0.6 + color[2] * 0.1 > 0.32;
					context.fillStyle = context.strokeStyle = isLight ? toCss(color, 0.09) : "#e8e8ee";
					writeSign(context, cap.sign, middle, high, cap.wide - RIM, 1, dress.face);
					left += cap.wide;
				}
			}
			context.globalAlpha = 1;
		},
		forget: () => undefined,
		close: () => undefined,
	};
}
