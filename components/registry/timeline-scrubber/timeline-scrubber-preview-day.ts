const VERTEX = `#version 300 es
void main() {
	vec2 at = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 4.0 - 1.0;
	gl_Position = vec4(at, 0.0, 1.0);
}`;

const FRAGMENT = `#version 300 es
precision highp float;
uniform vec4 uMood[10];
uniform sampler2D uNoise;
out vec4 outColor;

#define uSize uMood[0].xy
#define uFoot uMood[0].z
#define uDay uMood[0].w
#define uNight uMood[1].x
#define uGlow uMood[1].y
#define uCover uMood[1].z
#define uSunAt uMood[2].xy
#define uMoonAt uMood[2].zw
#define uHigh uMood[3].rgb
#define uMid uMood[4].rgb
#define uLow uMood[5].rgb
#define uSun uMood[6].rgb
#define uLit uMood[7].rgb
#define uDark uMood[8].rgb
#define uShade uMood[9].rgb

float pixel;
float left = 1.0;
vec3 got = vec3(0.0);

void lay(vec3 tint, float mask) {
	got += tint * mask * left;
	left *= 1.0 - mask;
}
void shine(vec3 light) { got += light * left; }

float hash(vec2 p) {
	vec3 q = fract(vec3(p.xyx) * 0.1031);
	q += dot(q, q.yzx + 33.33);
	return fract((q.x + q.y) * q.z);
}

float sq(float v) { return v * v; }
float under(float edge, float value) { return 1.0 - smoothstep(edge - pixel * 0.7, edge + pixel * 0.7, value); }
float block(float reach, float value, float soft) { return 1.0 - smoothstep(reach - soft, reach + soft, abs(value)); }
float cloth(vec2 at) { return textureLod(uNoise, at, 0.0).r; }
float weave(vec2 at) { return textureLod(uNoise, at, 0.0).g; }

float haze(vec2 p) {
	vec2 s = p - uSunAt;
	return exp(-length(s * vec2(0.75, 1.5)) * 2.4);
}

vec3 heaven(vec2 p) {
	float h = clamp(p.y / 0.8, 0.0, 1.0);
	vec3 c = mix(uLow, uMid, smoothstep(0.0, 0.4, h));
	c = mix(c, uHigh, smoothstep(0.2, 1.0, h));
	if (uSun.r > 0.001) {
		vec2 s = p - uSunAt;
		float d = length(s);
		c += uSun * (haze(p) * 0.5 + exp(-d * d * 120.0) * 0.7);
		c = mix(c, uSun * 2.2 + 0.35, block(0.034, d, pixel));
	}
	if (uNight <= 0.0) return c;
	vec2 m = p - uMoonAt;
	float e = length(m);
	c += vec3(0.42, 0.47, 0.6) * exp(-e * 9.0) * 0.32 * uNight;
	c = mix(c, vec3(0.93, 0.9, 0.82) * (0.62 + 0.62 * cloth(m * 3.2 + 0.4)), block(0.027, e, pixel) * uNight);

	float turn = uDay * 6.2831853;
	mat2 spin = mat2(cos(turn), sin(turn), -sin(turn), cos(turn));
	vec2 q = spin * (p - vec2(0.18, 0.5)) * 30.0;
	vec2 cell = floor(q);
	float r = hash(cell);
	vec2 at = fract(q) - 0.5 - (vec2(hash(cell + 7.1), hash(cell + 3.7)) - 0.5) * 0.7;
	float size = max(0.035 + 0.05 * r * r, pixel * 18.0);
	float star = exp(-dot(at, at) / (size * size)) * smoothstep(0.55, 1.0, hash(cell + 1.9));
	return c + mix(vec3(0.75, 0.84, 1.0), vec3(1.0, 0.86, 0.7), r) * star * uNight * smoothstep(0.04, 0.3, p.y) * smoothstep(0.03, 0.12, e);
}

float billow(vec2 p, float blur) {
	float y = max(p.y, 0.0) + 0.14;
	vec2 at = vec2(p.x * 0.1, 0.17) / y;
	float size = 8.0 + log2(pixel * max(0.1, length(at)) / y) + blur;
	return textureLod(uNoise, at + vec2(uDay * 2.0, 0.0), size).r * 0.66 + textureLod(uNoise, at * 2.0 + vec2(uDay * 3.0 + 0.37, uDay), size + 1.0).g * 0.34;
}

vec3 sky(vec2 p, float blur) {
	vec3 c = heaven(p);
	float here = billow(p, blur);
	if (here <= uCover) return c;
	float there = billow(p + normalize(mix(uSunAt, uMoonAt, uNight) - p + 0.0001) * 0.028, blur);
	vec2 s = p - uSunAt;
	float body = smoothstep(uCover, uCover + 0.2, here) * (1.0 - 0.72 * exp(-dot(s, s) * 170.0) * step(0.001, uSun.r));
	float lit = clamp(0.5 + (here - there) * 5.5 - (here - uCover) * 0.7, 0.0, 1.0);
	vec3 tint = mix(uDark, uLit, lit) + uSun * haze(p) * (1.0 - body * 0.75) * 0.75;
	tint = mix(tint, uLow, exp(-max(p.y, 0.0) * 9.0) * 0.65);
	return mix(c, tint, body * 0.93);
}

void hills(vec2 p) {
	float near = 0.015 + 0.15 * cloth(vec2(p.x * 0.11 + 0.61, 0.41)) + 0.02 * weave(vec2(p.x * 0.4, 0.27));
	lay(mix(uShade * 0.34, uLow, 0.42 - 0.24 * uNight), under(near, p.y) * 0.95);
	float far = 0.05 + 0.2 * cloth(vec2(p.x * 0.085 + 0.13, 0.11)) + 0.03 * weave(vec2(p.x * 0.31, 0.63));
	lay(mix(uShade * 0.42, uLow, 0.66 - 0.3 * uNight), under(far, p.y) * 0.92);
}

float awake(float one, float two) {
	float t = fract(uDay - 0.5) * 24.0;
	float from = 4.9 + one * 3.4, until = 9.4 + two * two * 6.5;
	float dusk = smoothstep(from, from + 0.06, t) * (1.0 - smoothstep(until, until + 0.06, t));
	float dawnFrom = 16.7 + two * 2.0, dawnUntil = 19.2 + one;
	float dawn = smoothstep(dawnFrom, dawnFrom + 0.06, t) * (1.0 - smoothstep(dawnUntil, dawnUntil + 0.06, t)) * step(0.6, fract(one * 7.3));
	return max(dusk * step(0.24, fract(two * 13.7)), dawn);
}

void row(vec2 p, float w, float tall, float seed, float mist) {
	float x = p.x / w + seed * 3.7;
	float id = floor(x), u = x - id - 0.5;
	float a = hash(vec2(id, seed)), b = hash(vec2(id, seed + 3.1));
	float middle = (id + 0.5 - seed * 3.7) * w;
	float crown = exp(-middle * middle * 3.4);
	float high = tall * (0.2 + 0.3 * a + crown * (0.12 + 0.8 * b * b));
	if (p.y > high * 1.3 + tall * 0.2 * step(0.8, b) + pixel) return;
	float k = hash(vec2(id, seed + 7.7)), d = hash(vec2(id, seed + 11.3));
	float wide = mix(0.36, 0.49, k), slim = wide * mix(0.5, 0.82, d);
	float upper = high * (1.0 + 0.3 * step(0.45, d)), mast = upper + tall * 0.2 * step(0.8, b);
	float soft = pixel / w * 0.7;
	float body = max(block(wide, u, soft) * under(high, p.y), block(slim, u, soft) * under(upper, p.y));
	float mask = max(body, block(0.008, u, soft) * under(mast, p.y) * 0.8);
	if (mask <= 0.0) return;

	float columns = clamp(floor(w / pixel / 2.7), 1.0, floor(mix(5.0, 9.99, a)));
	vec2 g = vec2((u + 0.5) * columns, p.y / w * columns * 0.78);
	vec2 cell = floor(g), f = fract(g) - 0.5;
	float fine = soft * columns;
	float pane = block(0.27, f.x, fine) * block(0.3, f.y, fine);
	float many = smoothstep(1.5, 3.2, w / columns / pixel);
	float one = hash(cell + vec2(id * 17.0, seed * 5.0)), two = hash(cell.yx + vec2(id * 5.3, seed * 9.1));
	float light = mix(uGlow * 0.3, awake(one, two) * pane, many);

	float side = clamp(u / wide * sign(uSunAt.x - middle), 0.0, 1.0);
	vec3 wall = mix(vec3(0.17, 0.2, 0.28), vec3(0.42, 0.38, 0.36), b) * uShade;
	wall += uSun * 0.3 * side * side * side;
	wall = mix(wall, wall * 0.55 + uMid * 0.16, pane * many);
	wall += uSun * haze(p) * 0.22;
	wall = mix(wall, uLow, clamp(mist + exp(-p.y * 16.0) * 0.18, 0.0, 1.0) * (1.0 - 0.55 * uNight));
	wall += mix(vec3(1.0, 0.56, 0.2), vec3(0.8, 0.88, 1.0), step(0.8, fract(two * 5.1))) * light * (0.55 + 0.75 * one) * (1.0 - mist * 0.5);
	lay(wall, mask);
}

void needle(vec2 p) {
	vec2 q = p - vec2(-0.3, 0.0);
	if (abs(q.x) > 0.07) return;
	float ring = block(0.0022, q.y - 0.34, pixel) * block(0.024, q.x, pixel);
	shine((vec3(1.0, 0.7, 0.36) * ring * 1.8 + vec3(1.0, 0.14, 0.08) * exp(-length(q - vec2(0.0, 0.5)) * 160.0) * 2.4) * uGlow);
	float shaft = 0.0035 + 0.011 * exp(-q.y * 14.0) - 0.0035 * smoothstep(0.34, 0.5, q.y);
	float mask = block(shaft, q.x, pixel * 0.7) * under(0.5, q.y);
	float pod = 1.0 - smoothstep(1.0 - pixel * 40.0, 1.0 + pixel * 40.0, length((q - vec2(0.0, 0.34)) / vec2(0.026, 0.013)));
	pod = max(pod, block(0.012, q.x, pixel) * block(0.02, q.y - 0.352, pixel));
	vec3 wall = mix(uShade * 0.42, uLow, 0.12 * (1.0 - uNight)) + uSun * 0.25 * clamp(q.x * sign(uSunAt.x + 0.3) * 60.0, 0.0, 1.0);
	lay(wall, max(mask, pod));
}

void bridge(vec2 p) {
	if (p.x < 0.153 || p.y > 0.21 + pixel) return;
	float x = p.x - 0.96, L = 0.4, a = abs(x);
	float lamp = exp(-sq(fract(x * 23.0) - 0.5) * 60.0) * exp(-sq((p.y - 0.057) * 210.0));
	float cars = smoothstep(0.56, 0.72, weave(vec2(x * 1.9 - uDay * 37.0, 0.77))) * exp(-sq((p.y - 0.0535) * 330.0));
	shine((vec3(1.0, 0.66, 0.3) * lamp + vec3(1.0, 0.86, 0.66) * cars) * uGlow * 1.7);
	float rope = a < L ? 0.062 + 0.135 * (x * x) / (L * L) : 0.197 - 0.36 * (a - L);
	float deck = block(0.0034, p.y - 0.05, pixel * 0.7);
	float legs = block(0.0052, a - L, pixel * 0.7) * under(0.205, p.y);
	float slope = a < L ? 0.27 * a / (L * L) : 0.36;
	float cable = block(0.0014 * sqrt(1.0 + slope * slope), p.y - rope, pixel * 0.9) * step(0.05, p.y);
	float hang = block(0.045, fract(x * 46.0) - 0.5, pixel * 40.0) * step(0.05, p.y) * step(p.y, rope) * 0.4;
	lay(mix(vec3(0.5, 0.13, 0.08) * uShade + uSun * 0.14 * haze(p), uLow, 0.14 * (1.0 - uNight)), max(max(deck, legs), max(cable, hang)));
}

vec3 world(vec2 p, float blur) {
	if (p.y < 0.6) {
		bridge(p);
		row(p + vec2(0.013, 0.0), 0.078, 0.4, 5.0, 0.14);
		needle(p);
		if (left > 0.0) row(p, 0.047, 0.34, 2.0, 0.46);
		if (left > 0.0 && p.y < 0.3) hills(p);
	}
	if (left > 0.0) {
		shine(vec3(0.5, 0.26, 0.12) * uGlow * exp(-p.y * 8.0) * exp(-p.x * p.x * 0.9) * 0.3);
		lay(sky(p, blur), 1.0);
	}
	return got;
}

void main() {
	float free = uSize.y - uFoot;
	pixel = 1.0 / free;
	vec2 p = vec2(gl_FragCoord.x - uSize.x * 0.5, gl_FragCoord.y - uFoot - free * 0.24) / free;
	vec3 c;
	if (p.y > 0.0) c = world(p, 0.0);
	else {
		float far = 1.0 / (0.035 - p.y);
		vec2 swell = vec2(p.x * far * 0.16, far * 0.5);
		float size = 8.0 + log2(pixel * far * max(0.16, length(swell)));
		float n = textureLod(uNoise, swell + vec2(uDay * 5.0, uDay * 9.0), size).g - 0.5 + (textureLod(uNoise, swell * 2.7 - vec2(uDay * 7.0, 0.0), size + 1.43).r - 0.5) * 0.8;
		c = world(vec2(p.x + n * 0.02, abs(n) * (0.03 - p.y * 0.7) - p.y * 1.25), 1.0);
		c = c * mix(vec3(0.86, 0.9, 0.94), vec3(0.42, 0.5, 0.58), smoothstep(0.0, 0.34, -p.y)) + mix(uShade, uMid, 0.5) * vec3(0.02, 0.05, 0.07);
	}
	c = mix(c, uLow, exp(-abs(p.y) * 70.0) * 0.3 * (1.0 - 0.6 * uNight));
	vec2 v = gl_FragCoord.xy / uSize - 0.5;
	c *= 1.0 - dot(v, v) * 0.34;
	vec3 over = max(c - 0.7, 0.0);
	c = min(c, 0.7) + over / (1.0 + over * 3.3);
	c = mix(c * 12.92, 1.055 * pow(max(c, 0.0001), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
	outColor = vec4(c + (hash(gl_FragCoord.xy) - 0.5) / 255.0, 1.0);
}`;

const SKY: [hour: number, high: string, mid: string, low: string, sun: string, power: number, lit: string, dark: string, shade: string, night: number, cover: number][] = [
	[0, "#060b20", "#0b1636", "#1b2547", "#000000", 0, "#2a3358", "#0b1128", "#141b33", 1, 0.6],
	[4.2, "#080e28", "#121d47", "#2c3260", "#000000", 0, "#343c69", "#10173a", "#1a2140", 1, 0.56],
	[5.2, "#14225a", "#3f478c", "#c4717a", "#ff7a50", 0.3, "#8a6a9c", "#2a2f63", "#333b66", 0.5, 0.52],
	[6, "#2a4a92", "#8e7fb4", "#ff9d78", "#ff8a4c", 0.75, "#ffa890", "#5b578f", "#6a6690", 0.06, 0.5],
	[6.9, "#3d6bb5", "#b8a9c6", "#ffcf9a", "#ffb070", 0.85, "#ffd6b4", "#8488b4", "#a2a0b8", 0, 0.5],
	[8.5, "#3f82cc", "#93bfe6", "#e6eef2", "#fff0d0", 0.7, "#ffffff", "#9fb2cc", "#c4cedc", 0, 0.52],
	[12.5, "#2c74c8", "#6fabe2", "#cde4f3", "#fffaf0", 0.65, "#ffffff", "#a4b8d0", "#d4dce6", 0, 0.54],
	[16, "#356fbc", "#83b1dd", "#e9e2cf", "#fff0cc", 0.7, "#fffaf0", "#9aa9c2", "#cfcfd2", 0, 0.52],
	[17.8, "#3c5f9f", "#c3a690", "#ffc670", "#ffb050", 0.9, "#ffdba0", "#8d7f96", "#b59d92", 0, 0.5],
	[18.8, "#2f437f", "#b3667f", "#ff8840", "#ff6a2c", 0.85, "#ff9468", "#5c4a78", "#7c6278", 0.02, 0.49],
	[19.5, "#1b2a64", "#5d4c8a", "#e0705e", "#ff5a30", 0.3, "#c0688a", "#342f63", "#47406a", 0.3, 0.52],
	[20.4, "#0e1744", "#22306a", "#5c4a78", "#000000", 0, "#4a4a80", "#161d46", "#232a50", 0.8, 0.56],
	[21.6, "#070d26", "#0e1a40", "#222c50", "#000000", 0, "#2c365c", "#0c1230", "#161e38", 1, 0.6],
	[24, "#060b20", "#0b1636", "#1b2547", "#000000", 0, "#2a3358", "#0b1128", "#141b33", 1, 0.6],
];

const SIDE = 256;
const LAMPS = 240;

const toLight = (hex: string) => [1, 3, 5].map((at) => (Number.parseInt(hex.slice(at, at + 2), 16) / 255) ** 2.2);
const KEYS = SKY.map(([hour, high, mid, low, sun, power, lit, dark, shade, night, cover]) => ({
	hour,
	night,
	cover,
	colors: [high, mid, low, sun, lit, dark, shade].flatMap((hex, i) => [...toLight(hex).map((value) => (i === 3 ? value * power : value)), 0]),
}));

const chance = (seed: number) => {
	let state = seed;
	return () => {
		state = (state * 1664525 + 1013904223) >>> 0;
		return state / 4294967296;
	};
};

interface Cloth {
	bytes: Uint8Array;
	lamps: Float32Array;
}

function* weaving(): Generator<undefined, Cloth> {
	const roll = chance(11);
	const sum = [new Float32Array(SIDE * SIDE), new Float32Array(SIDE * SIDE)];
	for (const [channel, start] of [4, 7].entries()) {
		let loud = 0.5;
		for (let octave = 0; octave < 5; octave++) {
			const cells = start * 2 ** octave;
			const lattice = Float32Array.from({ length: cells * cells }, roll);
			const at = Float32Array.from({ length: SIDE }, (_, i) => (i * cells) / SIDE);
			const ease = at.map((value) => { const t = value - Math.floor(value); return t * t * t * (t * (t * 6 - 15) + 10); });
			for (let y = 0; y < SIDE; y++) {
				const y0 = Math.floor(at[y]) * cells;
				const y1 = ((Math.floor(at[y]) + 1) % cells) * cells;
				for (let x = 0; x < SIDE; x++) {
					const x0 = Math.floor(at[x]);
					const x1 = (x0 + 1) % cells;
					const top = lattice[y0 + x0] + (lattice[y0 + x1] - lattice[y0 + x0]) * ease[x];
					const low = lattice[y1 + x0] + (lattice[y1 + x1] - lattice[y1 + x0]) * ease[x];
					const value = top + (low - top) * ease[y];
					sum[channel][y * SIDE + x] += loud * (channel === 1 ? 1 - Math.abs(value * 2 - 1) : value);
				}
			}
			loud *= 0.5;
			yield;
		}
	}
	const bytes = new Uint8Array(SIDE * SIDE * 4);
	for (const [channel, values] of sum.entries()) {
		let least = 9;
		let most = -9;
		for (const value of values) {
			least = Math.min(least, value);
			most = Math.max(most, value);
		}
		for (let i = 0; i < values.length; i++) bytes[i * 4 + channel] = ((values[i] - least) / (most - least)) * 255;
	}
	const lamps = new Float32Array(LAMPS + 1);
	for (let i = 0; i <= LAMPS; i++) {
		if (i % 60 === 0) yield;
		lamps[i] = glowAt(i / LAMPS);
	}
	return { bytes, lamps };
}

const step = (low: number, high: number, value: number) => {
	const t = Math.min(1, Math.max(0, (value - low) / (high - low)));
	return t * t * (3 - 2 * t);
};
const SLEEPERS = (() => {
	const roll = chance(5);
	return Array.from({ length: 160 }, () => [roll(), roll()]);
})();
const glowAt = (day: number) => {
	const t = ((day + 0.5) % 1) * 24;
	let lit = 0;
	for (const [one, two] of SLEEPERS) {
		const dusk = step(4.9 + one * 3.4, 4.96 + one * 3.4, t) * (1 - step(9.4 + two * two * 6.5, 9.46 + two * two * 6.5, t)) * ((two * 13.7) % 1 > 0.24 ? 1 : 0);
		const dawn = step(16.7 + two * 2, 16.76 + two * 2, t) * (1 - step(19.2 + one, 19.26 + one, t)) * ((one * 7.3) % 1 > 0.6 ? 1 : 0);
		lit += Math.max(dusk, dawn);
	}
	const night = step(5.6, 7, t) * (1 - step(17.6, 18.6, t));
	return Math.max(lit / SLEEPERS.length, night * 0.42);
};

const work = weaving();
let cloth: Cloth | undefined;
const weave = () => {
	if (cloth) return cloth;
	const { done, value } = work.next();
	if (done && value) cloth = value;
	return cloth;
};
const lampsAt = ({ lamps }: Cloth, day: number) => {
	const at = day * LAMPS;
	const low = Math.min(LAMPS - 1, Math.floor(at));
	return lamps[low] + (lamps[low + 1] - lamps[low]) * (at - low);
};

const NOTHING = { x: 0, y: 0, wide: 0, high: 0 };

export interface Day {
	canvas: HTMLCanvasElement;
	draw: (day: number, width: number, height: number, foot: number, hidden?: typeof NOTHING) => boolean;
	hasFailed: () => boolean;
	isLost: () => boolean;
	close: () => void;
}

const mood = new Float32Array(40);
const setMood = (day: number) => {
	const hour = (((day % 1) + 1) % 1) * 24;
	let next = 1;
	while (next < KEYS.length - 1 && KEYS[next].hour <= hour) next++;
	const a = KEYS[next - 1];
	const b = KEYS[next];
	const share = (hour - a.hour) / (b.hour - a.hour);
	mood[3] = hour / 24;
	mood[4] = a.night + (b.night - a.night) * share;
	mood[6] = a.cover + (b.cover - a.cover) * share;
	for (let i = 0; i < 28; i++) mood[12 + i] = a.colors[i] + (b.colors[i] - a.colors[i]) * share;
	return hour;
};

function openPlainDay(canvas: HTMLCanvasElement): Day | null {
	const context = canvas.getContext("2d");
	if (!context) return null;
	const draw = (day: number, width: number, height: number) => {
		setMood(day);
		const top = canvas.height - height;
		const air = context.createLinearGradient(0, top, 0, canvas.height);
		for (const [i, stop] of [0, 0.5, 0.9].entries()) {
			const tint = [0, 1, 2].map((n) => Math.round(255 * mood[12 + i * 4 + n] ** (1 / 2.2)));
			air.addColorStop(stop, `rgb(${tint.join(" ")})`);
		}
		context.fillStyle = air;
		context.fillRect(0, top, width, height);
		return true;
	};
	return { canvas, draw, hasFailed: () => false, isLost: () => false, close: () => {} };
}

export function openDay(canvas: HTMLCanvasElement): Day | null {
	const gl = canvas.getContext("webgl2", { alpha: false, antialias: false, depth: false, stencil: false });
	if (!gl) return openPlainDay(canvas);
	const program = gl.createProgram();
	for (const [kind, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
		const shader = gl.createShader(kind);
		if (!shader) return null;
		gl.shaderSource(shader, source);
		gl.compileShader(shader);
		gl.attachShader(program, shader);
	}
	gl.linkProgram(program);
	const parallel = gl.getExtension("KHR_parallel_shader_compile");
	const fence = parallel ? null : gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
	if (fence) gl.flush();
	let slot: WebGLUniformLocation | null = null;
	let state: "waiting" | "ready" | "failed" = "waiting";

	const isReady = () => {
		if (state !== "waiting") return state === "ready";
		const noise = weave();
		const isDone = fence ? gl.getSyncParameter(fence, gl.SYNC_STATUS) === gl.SIGNALED : !parallel || gl.getProgramParameter(program, parallel.COMPLETION_STATUS_KHR);
		if (!isDone || !noise) return false;
		if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
			state = "failed";
			for (const shader of gl.getAttachedShaders(program) ?? []) console.error(gl.getShaderInfoLog(shader));
			return false;
		}
		gl.useProgram(program);
		slot = gl.getUniformLocation(program, "uMood");
		gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
		gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, SIDE, SIDE, 0, gl.RGBA, gl.UNSIGNED_BYTE, noise.bytes);
		gl.generateMipmap(gl.TEXTURE_2D);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
		gl.enable(gl.SCISSOR_TEST);
		state = "ready";
		return true;
	};

	const strip = (left: number, low: number, width: number, height: number) => {
		if (width <= 0 || height <= 0) return;
		gl.scissor(left, low, width, height);
		gl.drawArrays(gl.TRIANGLES, 0, 3);
	};

	const draw = (day: number, width: number, height: number, foot: number, hidden = NOTHING) => {
		if (!isReady() || !cloth) return false;
		const hour = setMood(day);
		const wide = width / (height - foot);
		const reach = Math.min(1.02, wide * 0.42);
		const sun = ((hour - 5.9) / 12.9) * Math.PI;
		const moon = ((((hour - 19.4 + 24) % 24) / 10.4) * Math.PI);
		gl.viewport(0, 0, width, height);
		mood[0] = width;
		mood[1] = height;
		mood[2] = foot;
		mood[5] = lampsAt(cloth, hour / 24);
		mood[8] = -Math.cos(sun) * reach;
		mood[9] = Math.sin(sun) * 0.6 - 0.012;
		mood[10] = -Math.cos(moon) * reach * 0.8;
		mood[11] = moon < Math.PI ? Math.sin(moon) * 0.52 : -1;
		gl.uniform4fv(slot, mood);
		const { x, y, wide: across, high } = hidden;
		strip(0, y + high, width, height - y - high);
		strip(0, 0, width, y);
		strip(0, y, x, high);
		strip(x + across, y, width - x - across, high);
		return true;
	};

	return { canvas, draw, hasFailed: () => state === "failed", isLost: () => gl.isContextLost(), close: () => gl.getExtension("WEBGL_lose_context")?.loseContext() };
}

export function humOfADay(count: number, start: number) {
	const roll = chance(23);
	const near = (hour: number, middle: number, wide: number) => Math.exp(-(((((hour - middle + 36) % 24) - 12) / wide) ** 2));
	let drift = 0;
	return Float32Array.from({ length: count }, (_, i) => {
		const hour = ((start + i / count) % 1) * 24;
		drift = drift * 0.86 + (roll() - 0.5) * 0.5;
		const town = 0.1 + 0.62 * near(hour, 8.3, 1.7) + 0.4 * near(hour, 13, 3) + 0.66 * near(hour, 17.8, 1.8) + 0.3 * near(hour, 21, 2.4);
		const birds = near(hour, 5.6, 0.7) * (roll() > 0.62 ? 0.75 : 0.08);
		const beat = near(hour, 22, 1.6) * (i % 9 < 2 ? 0.4 : 0);
		return Math.min(1, Math.max(0.04, town * (0.55 + Math.abs(drift) * 1.1) * (0.55 + 0.45 * roll()) + birds + beat));
	});
}
