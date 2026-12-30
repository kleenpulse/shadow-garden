import { barsOf, clamp, tickLabel, ticksFor, type Level, type View } from "./timeline-view";

export type PaintFrame = (context: CanvasRenderingContext2D, time: number, width: number, height: number, isHead: boolean) => void | boolean;

export interface Area {
	top: number;
	width: number;
	height: number;
	ratio: number;
}

interface Frame {
	picture: HTMLCanvasElement;
	born: number;
	pass: number;
}

const MOST_FRAMES = 240;
const MOST_PIXELS = 16_000_000;
const DEVELOP = 260;

export const clock = () => performance.now();

export function sizeTo(canvas: HTMLCanvasElement, width: number, height: number, ratio: number) {
	const wide = Math.max(1, Math.round(width * ratio));
	const high = Math.max(1, Math.round(height * ratio));
	if (canvas.width !== wide) canvas.width = wide;
	if (canvas.height !== high) canvas.height = high;
	const context = canvas.getContext("2d");
	context?.setTransform(ratio, 0, 0, ratio, 0, 0);
	return context;
}

export function openFilm() {
	const frames = new Map<number, Frame>();
	let pixels = 0;
	let pass = 0;
	const keyOf = (count: number, index: number) => count * 1e6 + index;

	const find = (level: Level, index: number) => {
		for (let up = 0; up <= level.depth; up++) {
			const frame = frames.get(keyOf(level.count / 2 ** up, index >> up));
			if (frame) return frame;
		}
		return undefined;
	};

	const has = (level: Level, index: number) => {
		const frame = frames.get(keyOf(level.count, index));
		if (frame) frame.pass = pass;
		return frame !== undefined;
	};

	const trim = () => {
		while (frames.size > MOST_FRAMES || pixels > MOST_PIXELS) {
			let least = pass;
			let oldest = -1;
			for (const [key, frame] of frames) {
				if (frame.pass >= least) continue;
				least = frame.pass;
				oldest = key;
			}
			const frame = frames.get(oldest);
			if (!frame) return;
			frames.delete(oldest);
			pixels -= frame.picture.width * frame.picture.height;
		}
	};

	return {
		find,
		has,
		begin: () => {
			pass++;
		},
		clear: () => {
			frames.clear();
			pixels = 0;
		},
		develop(level: Level, index: number, paint: PaintFrame, { width, height, ratio }: Area) {
			const picture = document.createElement("canvas");
			const context = sizeTo(picture, width, height, ratio);
			if (!context || paint(context, (index + 0.5) * level.each, width, height, false) === false) return false;
			frames.set(keyOf(level.count, index), { picture, born: clock(), pass });
			pixels += picture.width * picture.height;
			trim();
			return true;
		},
	};
}

export type Film = ReturnType<typeof openFilm>;

const cover = (context: CanvasRenderingContext2D, picture: HTMLCanvasElement, x: number, y: number, wide: number, high: number) => {
	const { width: w, height: h } = picture;
	const scale = Math.max(wide / w, high / h);
	const cutX = wide / scale;
	const cutY = high / scale;
	context.drawImage(picture, (w - cutX) / 2, (h - cutY) / 2, cutX, cutY, x, y, wide, high);
};

export function paintFilm(context: CanvasRenderingContext2D, film: Film, level: Level, { from, span }: View, duration: number, { top, width, height, ratio }: Area, ink: string) {
	const now = clock();
	const scale = width / span;
	const snap = (x: number) => Math.round(x * ratio) / ratio;
	const start = Math.max(-20, -from * scale);
	const end = Math.min(width + 20, (duration - from) * scale);
	const first = Math.max(0, Math.floor(from / level.each));
	const last = Math.min(level.count - 1, Math.ceil((from + span) / level.each) - 1);
	let isDeveloping = false;
	context.save();
	context.beginPath();
	context.roundRect(start, top, end - start, height, 9);
	context.clip();
	context.fillStyle = ink;
	context.globalAlpha = 0.1;
	context.fillRect(start, top, end - start, height);
	for (let i = first; i <= last; i++) {
		const x = snap((i * level.each - from) * scale);
		const wide = snap(((i + 1) * level.each - from) * scale) - x;
		const frame = film.find(level, i);
		if (!frame) continue;
		const age = clamp((now - frame.born) / DEVELOP, 0, 1);
		const coarse = age < 1 && film.has(level, i) && level.depth > 0 ? film.find({ count: level.count / 2, each: level.each * 2, depth: level.depth - 1 }, i >> 1) : undefined;
		if (coarse) {
			context.globalAlpha = 1;
			cover(context, coarse.picture, x, top, wide, height);
		}
		context.globalAlpha = age;
		cover(context, frame.picture, x, top, wide, height);
		isDeveloping ||= age < 1;
	}
	context.globalAlpha = 0.28;
	context.fillStyle = "#000";
	for (let i = first + 1; i <= last; i++) context.fillRect(snap((i * level.each - from) * scale), top, 1 / ratio, height);
	context.globalAlpha = 0.16;
	context.fillStyle = "#fff";
	context.fillRect(start, top, end - start, 1);
	context.globalAlpha = 0.3;
	context.fillStyle = "#000";
	context.fillRect(start, top + height - 1, end - start, 1);
	context.restore();
	return isDeveloping;
}

export function paintRuler(context: CanvasRenderingContext2D, steps: number[], { from, span }: View, duration: number, fps: number, { top, width, height, ratio }: Area, ink: string, face: string) {
	const scale = width / span;
	const { major, minor } = ticksFor(steps, scale, 76);
	const until = Math.min(duration, from + span) + 1e-6;
	const each = Math.round(major / minor);
	const thin = Math.max(1, Math.round(ratio)) / ratio;
	const faint = 0.14 + 0.16 * clamp((minor * scale - 6) / 10, 0, 1);
	context.save();
	context.fillStyle = ink;
	context.font = `500 11px ${face}`;
	context.textBaseline = "alphabetic";
	for (let i = Math.max(0, Math.ceil(from / minor - 1e-6)); i * minor <= until; i++) {
		const x = Math.min(width - thin, Math.round((i * minor - from) * scale * ratio) / ratio);
		const isMajor = i % each === 0;
		const high = isMajor ? 9 : i % each === each / 2 ? 6 : 4;
		context.globalAlpha = isMajor ? 0.5 : faint;
		context.fillRect(x, top + height - high, thin, high);
		if (!isMajor) continue;
		const text = tickLabel(i * minor, major, fps);
		const wide = context.measureText(text).width;
		if (x + 4 + wide > width) continue;
		context.globalAlpha = text.startsWith(":") ? 0.42 : 0.66;
		context.fillText(text, x === 0 ? 0 : x + 4, top + height - 12);
	}
	context.restore();
}

export function openWave() {
	const levels = new Map<number, Float32Array>();
	let source: ArrayLike<number> | null = null;
	return (context: CanvasRenderingContext2D, peaks: ArrayLike<number>, level: Level, { from, span }: View, { top, width, height }: Area, color: string, alpha: number) => {
		if (source !== peaks) {
			source = peaks;
			levels.clear();
		}
		const bars = levels.get(level.count) ?? barsOf(peaks, level.count);
		levels.set(level.count, bars);
		const pitch = (level.each * width) / span;
		const thick = Math.max(1, pitch * 0.58);
		const middle = top + height / 2;
		const first = Math.max(0, Math.floor(from / level.each));
		const last = Math.min(level.count - 1, Math.ceil((from + span) / level.each));
		context.save();
		context.fillStyle = color;
		context.globalAlpha = alpha;
		context.beginPath();
		for (let i = first; i <= last; i++) {
			const high = Math.max(thick, Math.min(1, bars[i]) * height);
			context.roundRect(((i * level.each - from) * width) / span + (pitch - thick) / 2, middle - high / 2, thick, high, thick / 2);
		}
		context.fill();
		context.restore();
	};
}

export function paintMini(context: CanvasRenderingContext2D, film: Film, base: Level, aspect: number, { width, height }: Area) {
	const count = Math.max(1, Math.round(width / (height * aspect)));
	const wide = width / count;
	for (let i = 0; i < count; i++) {
		const frame = film.find(base, Math.floor(((i + 0.5) / count) * base.count));
		if (frame) cover(context, frame.picture, i * wide, 0, wide + 0.5, height);
	}
}
