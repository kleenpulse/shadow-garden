export interface TimelineMarker {
	id: string;
	time: number;
	label: string;
	color?: string;
}

export interface View {
	from: number;
	span: number;
}

export interface Level {
	count: number;
	each: number;
	depth: number;
}

const SECONDS = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 1800, 3600];
const FRAMES = [1, 2, 4, 5, 6, 8, 10, 12, 15, 20, 24, 30];

export const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

export const percent = (share: number) => `${(share * 100).toFixed(4)}%`;

const two = (value: number) => String(value).padStart(2, "0");

const frameSign = (frame: number, fps: number) => String(frame).padStart(Math.max(2, String(Math.ceil(fps) - 1).length), "0");

export function timecode(seconds: number, fps: number, isLong = false) {
	const frames = Math.floor(Math.max(0, seconds) * fps + 1e-6);
	const whole = Math.floor(frames / fps);
	const hours = Math.floor(whole / 3600);
	return `${isLong || hours > 0 ? `${two(hours)}:` : ""}${two(Math.floor(whole / 60) % 60)}:${two(whole % 60)}:${frameSign(Math.floor(frames - whole * fps + 1e-6), fps)}`;
}

export function ladder(fps: number) {
	const whole = Math.round(fps);
	return [...FRAMES.filter((count) => count < whole && whole % count === 0).map((count) => count / fps), ...SECONDS];
}

export function ticksFor(steps: number[], scale: number, room: number) {
	const major = steps.find((step) => step * scale >= room) ?? steps[steps.length - 1];
	const minor = steps.find((step) => step * scale >= 6 && Math.abs(major / step - Math.round(major / step)) < 1e-6) ?? major;
	return { major, minor };
}

export function tickLabel(time: number, major: number, fps: number) {
	const frames = Math.round(time * fps);
	const whole = Math.floor(frames / fps + 1e-6);
	const rest = Math.round(frames - whole * fps);
	if (major < 1 && rest > 0) return `:${frameSign(rest, fps)}`;
	const hours = Math.floor(whole / 3600);
	return `${hours > 0 ? `${hours}:${two(Math.floor(whole / 60) % 60)}` : Math.floor(whole / 60)}:${two(whole % 60)}`;
}

export function snapTo(time: number, markers: TimelineMarker[], reach: number) {
	let best: TimelineMarker | null = null;
	let near = reach;
	for (const marker of markers) {
		const far = Math.abs(marker.time - time);
		if (far >= near) continue;
		near = far;
		best = marker;
	}
	return best;
}

export function levelFor(duration: number, across: number, zoom: number, wide: number): Level {
	const depth = Math.max(0, Math.round(Math.log2(Math.max(1, zoom))));
	const count = Math.max(1, Math.round(across / wide)) * 2 ** depth;
	return { count, each: duration / count, depth };
}

export function fitView({ from, span }: View, duration: number, most: number): View {
	const wide = clamp(span, duration / most, duration);
	return { from: clamp(from, 0, duration - wide), span: wide };
}

export function zoomAbout(view: View, factor: number, share: number, duration: number, most: number): View {
	const span = clamp(view.span / factor, duration / most, duration);
	return fitView({ from: view.from + (view.span - span) * share, span }, duration, most);
}

export function barsOf(peaks: ArrayLike<number>, count: number) {
	const bars = new Float32Array(count);
	const each = peaks.length / count;
	for (let i = 0; i < count; i++) {
		if (each <= 1) {
			const at = clamp((i + 0.5) * each - 0.5, 0, peaks.length - 1);
			const low = Math.floor(at);
			const next = peaks[Math.min(peaks.length - 1, low + 1)];
			bars[i] = Math.abs(peaks[low] + (next - peaks[low]) * (at - low));
			continue;
		}
		let top = 0;
		for (let k = Math.floor(i * each); k < Math.min(peaks.length, Math.ceil((i + 1) * each)); k++) top = Math.max(top, Math.abs(peaks[k]));
		bars[i] = top;
	}
	return bars;
}
