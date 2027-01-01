import { MELT } from "./sakura-tree-painting";

export const CLOUD_REACH = 0.16;
export const MOST_BARS = 12;
export const GRAIN_SIZE = 512;
export const ATLAS_SIZE = 1024;
export const ATLAS_CELLS = 4;

export const real = (value: number) => value.toFixed(6);

export const NOISE = `
uint stir(uint x) {
	x ^= x >> 16u;
	x *= 0x7feb352du;
	x ^= x >> 15u;
	x *= 0x846ca68bu;
	return x ^ (x >> 16u);
}
float die(ivec2 c, int kind) {
	return float(stir(uint(c.x) * 0x1f123bb5u ^ stir(uint(c.y) * 0x5f356495u + uint(kind) * 0x9e3779b9u)) >> 8u) / 16777216.0;
}
`;

export const FILL = `#version 300 es
void main() {
	gl_Position = vec4(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0, 0.0, 1.0);
}`;

export const GRAIN = `#version 300 es
precision highp float;
precision highp int;
uniform int uOne;
out vec4 paint;
${NOISE}
ivec2 around(ivec2 c, int period) {
	return (c + period) % period;
}
float noise(vec2 p, int period, int kind) {
	vec2 f = fract(p);
	f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
	ivec2 a = around(ivec2(floor(p)), period);
	ivec2 b = (a + 1) % period;
	return mix(mix(die(a, kind), die(ivec2(b.x, a.y), kind), f.x), mix(die(ivec2(a.x, b.y), kind), die(b, kind), f.x), f.y);
}
vec2 facet(vec2 p, int period, int kind) {
	vec2 at = p * float(period);
	ivec2 cell = ivec2(floor(at));
	ivec2 best = cell;
	float near = 9.0;
	for (int y = -uOne; y <= uOne; y++)
		for (int x = -uOne; x <= uOne; x++) {
			ivec2 c = cell + ivec2(x, y);
			ivec2 w = around(c, period);
			vec2 from = vec2(c) + vec2(die(w, kind), die(w, kind + 1)) - at;
			float far = dot(from, from);
			if (far < near) {
				near = far;
				best = w;
			}
		}
	return vec2(die(best, kind + 2), die(best, kind + 3)) - 0.5;
}
vec2 crumple(vec2 p) {
	vec2 bent = p + 0.02 * vec2(noise(p * 8.0, 8, 11), noise(p * 8.0, 8, 12));
	const ivec2 SIZES[3] = ivec2[3](ivec2(11, 1), ivec2(31, 5), ivec2(83, 9));
	const float MUCH[3] = float[3](0.42, 0.5, 0.4);
	vec2 sum = vec2(0.0);
	for (int i = 0; i < 3 * uOne; i++) sum += MUCH[i] * facet(i < 2 ? bent : p, SIZES[i].x, SIZES[i].y);
	return sum;
}
float heap(vec2 p, int period, int kind) {
	float sum = 0.0;
	float much = 0.5;
	for (int i = 0; i < 5 * uOne; i++) {
		sum += much * noise(p * float(period), period, kind + i);
		period *= 2;
		much *= 0.5;
	}
	return sum / 0.96875;
}
void main() {
	vec2 p = gl_FragCoord.xy / ${real(GRAIN_SIZE)};
	paint = vec4(clamp(0.5 + crumple(p), 0.0, 1.0), smoothstep(0.2, 0.8, heap(p, 21, 30)), smoothstep(0.22, 0.78, heap(p, 3, 50)));
}`;

export const CLOUD = `#version 300 es
precision highp float;
uniform vec4 uBars[${MOST_BARS}];
uniform vec2 uTexel;
uniform int uCount;
out vec4 paint;
float inside(vec2 p) {
	float sum = 0.0;
	for (int i = 0; i < uCount; i++) {
		vec4 bar = uBars[i];
		sum += exp((bar.w - length(vec2(max(max(bar.x - p.x, p.x - bar.y), 0.0), p.y - bar.z))) / ${real(MELT)});
	}
	return ${real(MELT)} * log(sum + 1e-12);
}
void main() {
	vec2 p = gl_FragCoord.xy * uTexel;
	const vec2 E = vec2(0.002, 0.0);
	vec2 slope = vec2(inside(p + E) - inside(p - E), inside(p + E.yx) - inside(p - E.yx)) / (2.0 * E.x);
	paint = vec4(clamp(0.5 + inside(p) / ${real(CLOUD_REACH)}, 0.0, 1.0), 0.5 + 0.5 * clamp(slope, -1.0, 1.0), 1.0);
}`;

export const ATLAS = `#version 300 es
precision highp float;
precision highp int;
uniform int uCell;
uniform int uOne;
layout(location = 0) out vec4 shape;
layout(location = 1) out vec4 tint;
${NOISE}
const float TURN = 6.2831853;
struct Dab {
	float height;
	float cover;
	float pink;
	float gold;
	float part;
	float shade;
};
const Dab BARE = Dab(0.0, 0.0, 0.0, 0.0, 0.0, 1.0);
float soft(float d, float width) {
	return smoothstep(-width, width, d);
}
float band(float x, float low, float high) {
	return step(low, x) * step(x, high);
}
vec3 petalAt(vec2 q, float angle, float far, float wide, float cut) {
	vec2 c = vec2(cos(angle), sin(angle));
	float u = dot(q, c) / far;
	float v = dot(q, vec2(-c.y, c.x)) / far;
	float along = clamp(u, 0.0, 1.0);
	float reach = wide * pow(along, 0.58) * sqrt(max(0.0, 1.0 - pow(along, 4.5)));
	float end = 1.0 - cut * exp(-v * v / 0.0045) - u;
	return vec3(min(reach - abs(v), end * 0.8) + min(u, 0.0), u, v);
}
void lay(inout Dab dab, vec2 q, float angle, float far, float wide, float cut, float part) {
	vec3 petal = petalAt(q, angle, far, wide, cut);
	float d = petal.x;
	float cover = soft(d, 0.009);
	if (cover <= 0.0) return;
	float rib = 0.5 + 0.5 * sin(petal.z * 46.0 / (0.35 + max(petal.y, 0.0)));
	float cup = smoothstep(0.0, 0.16, d);
	float rim = (d - 0.035) / 0.035;
	float height = 0.3 + 0.34 * cup * (0.5 + 0.5 * petal.y) + 0.24 * exp(-rim * rim) + 0.06 * rib * cup * petal.y + 0.05 * part;
	dab.height = mix(dab.height, height, cover);
	dab.pink = mix(dab.pink, 0.75 * exp(-petal.y * 3.4) + 0.28 * exp(-d / 0.03) + 0.1 * rib * (1.0 - petal.y), cover);
	dab.shade = mix(dab.shade * mix(1.0, 0.7, soft(d + 0.05, 0.05)), mix(0.8, 1.0, smoothstep(0.0, 0.05, d)), cover);
	dab.part = mix(dab.part, part / 6.0, step(0.5, cover));
	dab.cover = max(dab.cover, cover);
	dab.gold *= 1.0 - cover;
}
void cap(inout Dab dab, float calyx, float stalk) {
	float cover = max(calyx, stalk);
	dab.height = mix(dab.height, 0.5, cover);
	dab.pink = mix(dab.pink, 0.0, cover);
	dab.gold = mix(dab.gold, 0.0, cover);
	dab.part = mix(dab.part, 1.0, step(0.5, cover));
	dab.cover = max(dab.cover, cover);
}
Dab flower(vec2 q, int kind) {
	Dab dab = BARE;
	bool isFront = kind < 8;
	bool isSide = kind < 11;
	int order = isFront ? 0x31420 : isSide ? 0x2130 : 0x10;
	float turn = isFront ? TURN * die(ivec2(kind, 1), 7) : TURN / 4.0;
	for (int i = 0; i < (isFront ? 5 : isSide ? 4 : 2); i++) {
		int k = (order >> (i * 4)) & 15;
		vec3 lot = vec3(die(ivec2(kind, k), 2), die(ivec2(kind, k), 3), die(ivec2(kind, k), 4));
		float from = float(k) - 1.5;
		float lean = lot.x - 0.5;
		vec4 petal = vec4(0.3 * from + 0.29, 0.83 - 0.06 * from, 0.345 + 0.01 * from, 0.0);
		if (isSide) petal = vec4(0.52 * from + 0.24 * lean, 0.92 - 0.16 * abs(from) + 0.1 * lean, 0.35, 0.08);
		if (isFront) petal = vec4(TURN / 5.0 * (float(k) + 0.16 * lean), 0.78 + 0.1 * lot.y, 0.44 + 0.07 * lot.z, 0.09 + 0.1 * lot.x);
		lay(dab, q, turn + petal.x, petal.y, petal.z, petal.w, float(k + 1));
	}
	return dab;
}
void open(inout Dab dab, vec2 q, int kind) {
	float heart = exp(-dot(q, q) / 0.0072);
	float stamens = 0.0;
	float tips = 0.0;
	for (int i = 0; i < 17 * uOne; i++) {
		float a = TURN * (float(i) + 0.7 * die(ivec2(kind, i), 5)) / 17.0;
		float far = 0.24 + 0.17 * die(ivec2(kind, i), 6);
		vec2 c = vec2(cos(a), sin(a));
		float u = dot(q, c);
		float v = abs(dot(q, vec2(-c.y, c.x)) + 0.03 * sin(u * 9.0 + float(i)));
		stamens = max(stamens, soft(0.007 - v, 0.005) * band(u, 0.05, far));
		tips = max(tips, soft(0.022 - length(q - c * far), 0.006));
	}
	dab.pink = max(dab.pink, heart);
	dab.gold = max(0.75 * stamens, tips);
	dab.height += 0.3 * heart + 0.1 * stamens + 0.26 * tips;
}
void aside(inout Dab dab, vec2 base) {
	cap(dab, soft(0.1 - length((base - vec2(0.0, 0.02)) * vec2(1.0, 0.55)), 0.012), soft(0.022 - abs(base.x + 0.16 * base.y * base.y), 0.008) * band(base.y, -0.56, 0.0));
}
void shut(inout Dab dab, vec2 q, vec2 base) {
	dab.pink = max(dab.pink, 0.85 * dab.cover);
	cap(dab, soft(0.16 - length(base * vec2(1.0, 0.62)), 0.012), soft(0.028 - abs(q.x + 0.1 * base.y), 0.008) * band(q.y, -0.94, -0.3));
}
Dab leaf(vec2 q, int kind) {
	Dab dab = BARE;
	float a = die(ivec2(kind, 0), 21) - 0.5;
	float u = (q.x + 0.9) / 1.8;
	float along = clamp(u, 0.0, 1.0);
	float middle = q.y - 0.32 * a * sin(TURN / 2.0 * along);
	float reach = (0.63 + 0.126 * a) * pow(along, 0.62) * pow(1.0 - along, 0.72);
	float teeth = 0.04 * abs(fract(u * 15.0) - 0.5) * smoothstep(0.03, 0.2, u);
	float d = reach - teeth - abs(middle);
	float blade = soft(d, 0.008) * band(u, 0.0, 1.0);
	float stalk = soft(0.016 - abs(middle), 0.006) * band(q.x, -0.98, -0.7);
	float off = middle / 0.016;
	float lane = (fract((abs(middle) * 1.25 - u) * 7.5) - 0.5) / 0.075;
	float vein = exp(-lane * lane) * smoothstep(0.02, 0.05, d) * step(0.06, u);
	dab.cover = max(blade, stalk);
	dab.height = 0.25 + 0.22 * smoothstep(0.0, 0.12, d) + (middle > 0.0 ? 0.3 : -0.12) * abs(middle);
	dab.gold = max(exp(-off * off) * step(u, 0.97), 0.62 * vein) * dab.cover;
	dab.shade = middle > 0.0 ? 1.0 : 0.82;
	dab.pink = die(ivec2(kind, 3), 22) * 0.2 + 0.5 * exp(-max(d, 0.0) / 0.035);
	return dab;
}
Dab dabAt(vec2 q) {
	if (uCell > 11) return leaf(q, uCell);
	vec2 base = q + vec2(0.0, uCell < 8 ? 0.0 : uCell < 11 ? 0.36 : 0.34);
	Dab dab = flower(base, uCell);
	if (uCell < 8) open(dab, q, uCell);
	else if (uCell < 11) aside(dab, base);
	else shut(dab, q, base);
	return dab;
}
void main() {
	vec2 q = fract(gl_FragCoord.xy / ${real(ATLAS_SIZE / ATLAS_CELLS)}) * 2.0 - 1.0;
	const float STEP = 0.008;
	Dab here = BARE;
	vec2 beside = vec2(0.0);
	for (int i = 2 * uOne; i >= 0; i--) {
		here = dabAt(q + STEP * vec2(i == 1, i == 2));
		if (i == 1) beside.x = here.height;
		if (i == 2) beside.y = here.height;
	}
	vec2 slope = (beside - here.height) / STEP;
	shape = vec4(clamp(0.5 - slope * 0.09, 0.0, 1.0), here.shade, here.cover);
	tint = vec4(here.pink, here.gold, here.part, here.height);
}`;
