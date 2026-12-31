import { GEESE } from "./silvergrass-geese";
import { DEGREE, NORTH_LEANS, RAYED, SEAS } from "./silvergrass-moon";
import { COARSE_ROWS, CREST, CREST_HEIGHT, FINE_ROWS, FOOT, GUST, IN_FOCUS, KINDS, LANE, MARGIN, NEAREST, RACEMES, SPAN } from "./silvergrass-field";

const JOINTS = 44;
const HAIRS = 7;
const LINKS = 18;
const STRIP_FILL = 0.33;
export const SHEET = { width: 2048, height: 2048, columns: 4, rows: 2 };
export const STROKES = RACEMES * (JOINTS * HAIRS + LINKS + JOINTS);
export const LAND = { columns: 96, rows: 14 };
export const MOON_SIZE = 1024;
const BRIGHTEST_GRASS = 0.8;
export const SOFT_SHEET = 1024;
const SOFT_TAPS = 48;
const SOFT_REACH = 0.016;
const SOFT_ROOM = 0.03;
const SOFT_STALK = 0.0056;
const SOFT_GLOW = 1.25;
const SOFT_DENSITY = 1.3;
export const STRAWS = 2600;
const MAT = 2.2;
const MAT_TURN = 0.33;
export const STAGE_ROWS = ["lens", "view", "moon", "wind", "drift", "field", "sky", "mist", "glow", "silver", "blade"] as const;

const glf = (value: number) => (Number.isInteger(value) ? value.toFixed(1) : String(value));
const tableOf = (rows: number[][], wide: number) => `vec${wide}[](${rows.map((row) => `vec${wide}(${row.slice(0, wide).map(glf).join(", ")})`).join(", ")})`;

const HEAD = `#version 300 es
precision highp float;
precision highp int;
`;

const LUCK = `
uint stir(uint x) {
	x = (x ^ (x >> 15)) * 0x2c1b3c6du;
	x = (x ^ (x >> 12)) * 0x297a2d39u;
	return x ^ (x >> 15);
}
float luck(uint seed, uint salt) {
	return float(stir(seed * 0x9e3779b1u + salt * 0x85ebca77u + 1u) >> 8) / 16777216.0;
}
`;

const TONE = `
vec3 toned(vec3 light) {
	float top = max(max(light.r, light.g), max(light.b, 1e-4));
	return light * ${glf(BRIGHTEST_GRASS)} * (1.0 - exp(-top / ${glf(BRIGHTEST_GRASS)})) / top;
}
`;

export const SCREEN = `${HEAD}
out vec2 vAt;
void main() {
	vAt = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
	gl_Position = vec4(vAt * 2.0 - 1.0, 0.0, 1.0);
}`;

export const NOISE = `${HEAD}
in vec2 vAt;
uniform int uOctaves;
out vec4 color;
${LUCK}
float corner(uvec2 cell, uint period, uint salt) {
	uvec2 at = cell % period;
	return luck(at.x + at.y * period, salt);
}
float value(vec2 at, uint period, uint salt) {
	uvec2 cell = uvec2(at);
	vec2 part = fract(at);
	vec2 ease = part * part * part * (part * (part * 6.0 - 15.0) + 10.0);
	return mix(
		mix(corner(cell, period, salt), corner(cell + uvec2(1, 0), period, salt), ease.x),
		mix(corner(cell + uvec2(0, 1), period, salt), corner(cell + uvec2(1, 1), period, salt), ease.x),
		ease.y);
}
float cloud(uint period, uint salt) {
	float sum = 0.0;
	float share = 0.5333;
	for (int i = 0; i < uOctaves; i++) {
		sum += share * value(vAt * float(period), period, salt + uint(i));
		share *= 0.5;
		period *= 2u;
	}
	return sum;
}
void main() {
	color = vec4(cloud(4u, 1u), cloud(8u, 11u), cloud(16u, 21u), cloud(48u, 31u));
}`;

export const COMB = `${HEAD}
uniform vec4 uRaceme[${RACEMES * 2}];
uniform vec4 uFrame;
uniform uint uKind;
out vec2 vSpot;
out vec4 vInk;
${LUCK}
const int HAIRY = ${JOINTS * HAIRS};
const int STEMMED = ${JOINTS * HAIRS + LINKS};
const int STROKES = ${JOINTS * HAIRS + LINKS + JOINTS};

vec2 turned(vec2 v, float angle) {
	float s = sin(angle);
	float c = cos(angle);
	return vec2(v.x * c + v.y * s, v.y * c - v.x * s);
}
vec2 along(vec2 a, vec2 b, vec2 c, float t) {
	return mix(mix(a, b, t), mix(b, c, t), t);
}

void main() {
	int raceme = gl_InstanceID / STROKES;
	int stroke = gl_InstanceID % STROKES;
	vec2 foot = uRaceme[raceme * 2].xy;
	vec2 knee = uRaceme[raceme * 2].zw;
	vec2 tip = uRaceme[raceme * 2 + 1].xy;
	bool isHair = stroke < HAIRY;
	bool isStem = !isHair && stroke < STEMMED;
	int joint = isHair ? stroke / ${HAIRS} : stroke - STEMMED;
	uint grain = (uKind * 64u + uint(raceme)) * 512u + uint(joint) + 4096u;
	float side = (joint & 1) == 0 ? 1.0 : -1.0;
	float t = isStem ? float(stroke - HAIRY) / ${glf(LINKS)} : mix(0.05, 1.0, (float(joint) + 0.9 * luck(grain, 1u)) / ${glf(JOINTS)});
	vec2 at = along(foot, knee, tip, t);
	vec2 way = normalize(mix(knee - foot, tip - knee, t));

	vec2 to;
	float wide;
	float silk;
	float body;
	if (isHair) {
		uint hair = grain * 16u + uint(stroke % ${HAIRS});
		float open = luck(hair, 2u);
		float shine = luck(grain, 5u);
		way = turned(way, side * (0.08 + 0.8 * open * open));
		to = at + way * mix(0.036, 0.018, t) * (0.55 + 0.75 * luck(hair, 3u));
		wide = 0.0011;
		silk = 0.35 + 0.65 * shine * shine;
		body = 0.72;
	} else if (isStem) {
		to = along(foot, knee, tip, t + ${glf(1 / LINKS)});
		way = normalize(to - at);
		wide = mix(raceme == 0 ? 0.0074 : 0.0026, 0.0011, sqrt(t));
		silk = 0.08;
		body = 1.0;
	} else {
		at += vec2(way.y, -way.x) * side * 0.0016;
		way = turned(way, side * 0.2);
		to = at + way * mix(0.0165, 0.010, t);
		wide = 0.0023;
		silk = 0.2;
		body = 0.95;
	}
	vec2 spot = vec2((gl_VertexID & 1) == 0 ? -1.0 : 1.0, float(gl_VertexID >> 1));
	vec2 p = mix(at, to, spot.y) + vec2(way.y, -way.x) * spot.x * wide;
	vSpot = vec2(spot.x, isHair ? spot.y : isStem ? 0.0 : abs(spot.y - 0.45) * 1.7);
	vInk = vec4(0.5 + 0.5 * vec2(way.y * way.y - way.x * way.x, 2.0 * way.x * way.y), silk, body);
	gl_Position = vec4((p - uFrame.xy) / uFrame.zw * 2.0 - 1.0, 0.0, 1.0);
}`;

export const COMB_INK = `${HEAD}
in vec2 vSpot;
in vec4 vInk;
out vec4 color;
void main() {
	float body = vInk.w * (1.0 - vSpot.x * vSpot.x) * (1.0 - vSpot.y * vSpot.y);
	color = vec4(vInk.xyz * body, body);
}`;

export const FINISH = `${HEAD}
in vec2 vAt;
uniform sampler2D uRaw;
out vec4 color;

float crowd(vec2 at) {
	vec2 px = vec2(${glf(20 / 2048)}, 0.0);
	float sum = textureLod(uRaw, at, 4.0).a * 2.0;
	sum += textureLod(uRaw, at + px.xy, 4.0).a + textureLod(uRaw, at - px.xy, 4.0).a;
	sum += textureLod(uRaw, at + px.yx, 4.0).a + textureLod(uRaw, at - px.yx, 4.0).a;
	return sum / 6.0;
}

float bump(float x, float wide) {
	x /= wide;
	return exp(-x * x);
}

vec4 leaf(float s) {
	float body = 1.0 - smoothstep(0.86, 1.0, abs(s));
	float light = 0.06 + 0.95 * bump(abs(s) - 0.84, 0.09) + 0.2 * bump(s - 0.06, 0.05);
	return vec4(body, 0.5 * body, body * light, body);
}

vec4 stalk(float s) {
	float body = 1.0 - smoothstep(0.86, 1.0, abs(s));
	return vec4(body, 0.5 * body, body * 0.36 * bump(s - 0.45, 0.45), body);
}

void main() {
	vec2 cell = vAt * vec2(${glf(SHEET.columns)}, ${glf(SHEET.rows)});
	if (cell.x > 3.0 && cell.y > 1.0) {
		float strip = fract(cell.x) * 2.0;
		float s = (fract(strip) * 2.0 - 1.0) / ${glf(STRIP_FILL)};
		color = abs(s) > 1.0 ? vec4(0.0) : strip > 1.0 ? stalk(s) : leaf(s);
		return;
	}
	vec4 raw = textureLod(uRaw, vAt, 0.0);
	float shade = exp(-2.6 * max(crowd(vAt) - 0.22, 0.0));
	color = vec4(raw.rg, raw.b * shade, raw.a);
}`;

export const SOFTEN = `${HEAD}
in vec2 vAt;
uniform sampler2D uAtlas;
uniform vec4 uFrames[${KINDS}];
out vec4 color;
void main() {
	vec2 cell = vAt * vec2(${glf(SHEET.columns)}, ${glf(SHEET.rows)});
	int kind = int(cell.x) + ${SHEET.columns} * int(cell.y);
	bool isPlume = kind < ${KINDS};
	vec4 frame = isPlume ? uFrames[kind] : vec4(0.0, 0.0, 1.0, 1.0);
	float room = isPlume ? ${glf(SOFT_ROOM)} : 0.0;
	vec2 at = frame.xy - room + fract(cell) * (frame.zw + 2.0 * room);
	vec4 sum = vec4(0.0);
	for (int i = 0; i < ${SOFT_TAPS}; i++) {
		float reach = (isPlume ? ${glf(SOFT_REACH)} : 0.07) * sqrt((float(i) + 0.5) / ${glf(SOFT_TAPS)});
		float turn = 2.39996 * float(i);
		vec2 spot = (at + reach * vec2(cos(turn), sin(turn)) - frame.xy) / frame.zw;
		vec2 inside = step(vec2(0.004, -1.0), spot) * step(spot, vec2(0.996));
		sum += textureLod(uAtlas, (floor(cell) + clamp(spot, 0.004, 0.996)) / vec2(${glf(SHEET.columns)}, ${glf(SHEET.rows)}), 2.0) * inside.x * inside.y;
	}
	color = sum / ${glf(SOFT_TAPS)};
	float body = 1.0 - pow(1.0 - color.a, ${glf(SOFT_DENSITY)});
	color *= body / max(color.a, 1e-3);
}`;

export const STRAW = `${HEAD}
out vec2 vSpot;
out float vShine;
${LUCK}
void main() {
	uint id = uint(gl_InstanceID / 4);
	float turn = ${glf(MAT_TURN)} + (luck(id, 1u) + luck(id, 2u) + luck(id, 3u) - 1.5) * 1.3;
	float reach = mix(0.2, 0.55, luck(id, 4u));
	float bend = (luck(id, 5u) - 0.5) * 0.12;
	vec2 way = vec2(sin(turn), cos(turn));
	vec2 beside = vec2(way.y, -way.x);
	vec2 again = vec2(gl_InstanceID & 1, (gl_InstanceID >> 1) & 1);
	float side = (gl_VertexID & 1) == 0 ? -1.0 : 1.0;
	float t = float(gl_VertexID >> 1) * 0.5;
	vec2 at = vec2(luck(id, 6u), luck(id, 7u)) - again * sign(way);
	at += way * t * reach + beside * (4.0 * bend * t * (1.0 - t) * reach + side * mix(0.006, 0.0115, luck(id, 8u)));
	float level = float(id) / ${glf(STRAWS)};
	vSpot = vec2(side, t);
	vShine = (0.12 + 0.88 * luck(id, 9u) * luck(id, 10u)) * mix(0.25, 1.0, level * level);
	gl_Position = vec4(at * 2.0 - 1.0, 0.0, 1.0);
}`;

export const STRAW_INK = `${HEAD}
in vec2 vSpot;
in float vShine;
out vec4 color;
void main() {
	float s = abs(vSpot.x) * 3.0;
	float taper = 1.0 - pow(abs(vSpot.y * 2.0 - 1.0), 6.0);
	float body = 1.0 - smoothstep(0.75, 1.15, s / max(taper, 0.05));
	float shadow = 0.6 * (1.0 - smoothstep(0.9, 3.0, s)) * taper;
	color = vec4(vec3(vShine * (1.0 - 0.6 * s * s) * body), max(body, shadow));
}`;

export const MOON = `${HEAD}
in vec2 vAt;
uniform sampler2D uNoise;
out vec4 color;
${LUCK}
const float DEGREE = ${glf(DEGREE)};
const vec4 SEAS[${SEAS.length}] = ${tableOf(SEAS.map(([east, north, wide, high]) => [east, north, Math.cos(north * DEGREE) / wide, 1 / high]), 4)};
const float DEPTHS[${SEAS.length}] = float[](${SEAS.map((sea) => glf(sea[4])).join(", ")});
const vec4 PLACES[${RAYED.length}] = ${tableOf(RAYED.map(([east, north]) => [Math.sin(east * DEGREE), Math.cos(east * DEGREE), Math.sin(north * DEGREE), Math.cos(north * DEGREE)]), 4)};
const vec3 CRATERS[${RAYED.length}] = ${tableOf(RAYED.map((crater) => crater.slice(2)), 3)};
uniform ivec3 uMany;

const float FULLY_BENT = 20.0;
float seaAt(vec2 spot, vec2 bend, vec2 chip) {
	vec2 dry = vec2(1.0);
	for (int i = 0; i < uMany.x; i++) {
		vec4 sea = SEAS[i];
		float give = min(1.0, 1.0 / (FULLY_BENT * min(sea.z, sea.w)));
		vec2 gap = (spot + bend * give - sea.xy) * sea.zw;
		if (max(abs(gap.x), abs(gap.y)) > 2.4) continue;
		vec2 off = vec2(length(gap + chip * sea.zw), length(gap));
		dry *= 1.0 - DEPTHS[i] * (1.0 - smoothstep(vec2(0.8, 0.45), vec2(1.1, 1.45), off));
	}
	return dot(1.0 - dry, vec2(0.6, 0.4));
}

vec2 raysAt(vec3 point, float rough) {
	vec2 sum = vec2(0.0);
	for (int i = 0; i < uMany.y; i++) {
		vec4 place = PLACES[i];
		vec3 crater = CRATERS[i];
		float deep = dot(point.xz, place.xy);
		float far = acos(clamp(dot(vec2(point.y, deep), place.zw), -1.0, 1.0)) / DEGREE;
		float past = max(far - crater.x, 0.0) / crater.y;
		if (past > 9.0) continue;
		float turn = atan(dot(vec2(point.y, -deep), place.wz), dot(vec2(point.x, -point.z), place.yx)) / 6.28319;
		vec4 spin = textureLod(uNoise, vec2(turn, 0.137 * float(i) + 0.0011 * far), 0.0);
		float spokes = smoothstep(0.52, 0.7, spin.b * 0.6 + spin.a * 0.4);
		sum.x += crater.z * (exp(-past / 0.22) * 0.7 + spokes * exp(-past) * 2.6 * smoothstep(0.25, 0.7, rough));
		sum.y += crater.z * (1.0 - smoothstep(crater.x * 0.6, crater.x * 1.25, far));
	}
	return sum;
}

float pitsAt(vec2 map) {
	float sum = 0.0;
	for (int i = 0; i < uMany.z; i++) {
		bool isSmall = i > 8;
		uint salt = isSmall ? 11u : 1u;
		vec2 at = map * (isSmall ? 31.0 : 13.0);
		ivec2 near = ivec2(floor(at)) + ivec2(i % 3, (i / 3) % 3) - 1;
		uint id = uint(near.x + 512 + (near.y + 512) * 1024);
		float away = length(at - vec2(near) - vec2(luck(id, salt), luck(id, salt + 1u)));
		if (away > 0.55) continue;
		float wide = mix(0.1, 0.42, pow(luck(id, salt + 2u), 4.0));
		float r = away / wide;
		float rim = (r - 1.0) * 5.0 * max(wide / 0.2, 0.7);
		sum += (exp(-rim * rim) - 0.45 * (1.0 - smoothstep(0.7, 1.0, r))) * luck(id, salt + 3u) * (isSmall ? 0.8 : 1.0);
	}
	return sum;
}

void main() {
	vec2 at = vAt * 2.0 - 1.0;
	vec2 disc = mat2(${glf(Math.cos(NORTH_LEANS))}, ${glf(-Math.sin(NORTH_LEANS))}, ${glf(Math.sin(NORTH_LEANS))}, ${glf(Math.cos(NORTH_LEANS))}) * at;
	disc /= max(1.0, length(disc) / 0.998);
	vec3 point = vec3(disc, sqrt(1.0 - dot(disc, disc)));
	vec2 spot = vec2(atan(point.x, point.z), asin(point.y)) / DEGREE;
	vec2 map = vec2(spot.x * cos(spot.y * DEGREE), spot.y) / 90.0;
	vec4 broad = textureLod(uNoise, map * 0.6 + 0.21, 0.0);
	vec4 rough = textureLod(uNoise, map * 1.9 + 0.43, 0.0);
	vec4 fine = textureLod(uNoise, map * 4.7 + 0.77, 0.0);
	vec2 bend = (broad.rg - 0.5) * 9.0 + (rough.rg - 0.5) * 11.0;
	float sea = seaAt(spot + (rough.ba - 0.5) * 4.0, bend, (fine.rg - 0.5) * 3.0);
	vec2 rays = raysAt(point, rough.g);
	float pits = pitsAt(map);
	float land = 0.64 + 0.45 * (broad.b - 0.5) + 0.5 * (rough.b - 0.5) + 0.4 * (fine.a - 0.5) + 0.18 * pits;
	float mare = 0.15 + 0.6 * (broad.g - 0.5) + 0.4 * (rough.r - 0.5) + 0.2 * (fine.b - 0.5) + 0.05 * pits;
	float tone = mix(land, mare, sea) + rays.x * mix(0.42, 0.3, sea) + rays.y * 0.35;
	color = vec4(clamp(tone, 0.0, 1.0), sea, 0.0, 1.0);
}`;

export const VEIL = `${HEAD}
in vec2 vAt;
uniform sampler2D uNoise;
out vec4 color;
void main() {
	vec4 broad = textureLod(uNoise, vAt + 0.17, 0.0);
	vec2 bend = (broad.rg - 0.5) * vec2(0.10, 0.12);
	vec4 sheet = textureLod(uNoise, vAt * vec2(1.0, 2.0) + bend, 0.0);
	vec4 thread = textureLod(uNoise, vAt * vec2(1.0, 3.0) + bend + 0.4, 1.0);
	float shape = sheet.r * 0.6 + sheet.g * 0.25 + thread.r * 0.15;
	float body = smoothstep(0.5, 0.82, shape + (broad.r - 0.5) * 0.5);
	color = vec4(body, shape, 0.0, 1.0);
}`;

const STAGE = `
layout(std140) uniform Stage {
	vec4 uLens;
	vec4 uView;
	vec4 uMoon;
	vec4 uWind;
	vec4 uDrift;
	vec4 uField;
	vec4 uSky;
	vec4 uMist;
	vec4 uGlow;
	vec4 uSilver;
	vec4 uBlade;
};
#define LENS uLens.x
#define ASPECT uLens.y
#define HORIZON uLens.z
#define PIXEL uLens.w
#define EYE uView.x
#define SIN_YAW uView.y
#define COS_YAW uView.z
#define WALK uView.w
#define QUIVER uDrift.z
#define SEED_DRIFT uDrift.w
#define TALL uField.x
#define WIND uField.y
#define LANE_FRONT uField.z
#define LANE_BACK uField.w
#define LANE_LIGHT uBlade.a
#define SKYLINE uSky.a
#define HALO uMist.a
#define POWER uGlow.a
#define SEEDS_ALOFT uSilver.a

vec3 airAt(vec2 at) {
	vec2 off = at - uMoon.xy;
	float r = length(off);
	float low = 1.0 - clamp((at.y - SKYLINE) / 1.5, 0.0, 1.0);
	float close = exp(-r * r * 7.0);
	float wide = exp(-1.7 * r);
	float crest = at.y - SKYLINE;
	float band = exp(-crest * crest * 9.0) * exp(-off.x * off.x * 1.6);
	vec3 night = mix(uSky.rgb, uMist.rgb, low * low * low);
	return night + HALO * (uGlow.rgb * (0.15 * close + 0.035 * wide + 0.07 * band) + uMist.rgb * 1.1 * wide);
}
float mistAt(float d, float thick) {
	float far = max(d - 4.0, 0.0);
	return 1.0 - exp(-(0.012 * far + 0.0014 * far * far) * thick);
}
vec3 mistLight(vec2 at) {
	float off = at.x - uMoon.x;
	return airAt(at) + uMist.rgb * 0.55 + uGlow.rgb * 0.07 * exp(-off * off * 1.2);
}
`;

const HILL = `
float laneAt(float d) {
	return (1.0 - smoothstep(LANE_FRONT - 8.0, LANE_FRONT, d)) * smoothstep(LANE_BACK - 7.0, LANE_BACK, d);
}
float hillAt(float x, float d) {
	float climb = clamp((d - ${glf(FOOT)}) / ${glf(CREST - FOOT)}, 0.0, 1.0);
	float rise = climb * climb * (3.0 - 2.0 * climb);
	float roll = sin((x + WALK) * 0.11 + 0.7) * 0.55 + sin((x + WALK) * 0.29 + 2.1) * 0.22;
	return ${glf(CREST_HEIGHT)} * rise + roll * climb;
}
`;

const FIELD = `
struct Spot {
	float across;
	float ahead;
	float side;
	float scale;
};
Spot spotAt(float turn, float d) {
	float period = ${glf(SPAN)} * d + ${glf(MARGIN)};
	float ahead = d * SIN_YAW / COS_YAW;
	float across = (fract(turn - (WALK + ahead) / period) - 0.5) * period;
	float away = across * SIN_YAW + d / COS_YAW;
	return Spot(across, ahead, across * COS_YAW, 1.0 / (away * LENS));
}
`;

const LIGHT = `
out vec3 vUv;
out vec4 vGlint;
out vec4 vSheen;
out vec4 vHaze;
void lightUp(vec2 at, vec2 along, vec2 beside, float silver, float sheen, float shown, float mist) {
	vec2 off = at - uMoon.xy;
	vec2 ray = off / max(length(off), 1e-4);
	vec2 lying = vec2(dot(ray, along), dot(ray, beside));
	float r = length(off * vec2(1.0, off.y < 0.0 ? 0.62 : 1.0));
	float near = exp(-r * r * 1.8);
	float forward = 2.3 * exp(-r * r * 3.0) + 0.75 * exp(-r);
	float power = shown * (1.0 - mist) * POWER;
	vec3 shade = uBlade.rgb * 0.08 + uGlow.rgb * 0.012 * exp(-r * r * 5.0);
	vUv.z = 0.12 + 0.88 * near;
	vGlint = vec4(mix(uSilver.rgb, uGlow.rgb, near) * forward * silver * 2.6 * power, 1.0);
	vSheen = vec4((uSilver.rgb * sheen + uMist.rgb * 1.2) * power, lying.x * lying.x - lying.y * lying.y);
	vHaze = vec4(mix(shade, mistLight(at), mist), 2.0 * lying.x * lying.y);
	gl_Position = vec4(at.x / ASPECT, at.y, 0.0, 1.0);
}
vec2 picture(int kind, vec2 spot) {
	vec2 cell = vec2(kind % ${SHEET.columns}, kind / ${SHEET.columns});
	return (cell + clamp(spot, 0.003, 0.997)) / vec2(${glf(SHEET.columns)}, ${glf(SHEET.rows)});
}
`;

export const SKY = `${HEAD}
in vec2 vAt;
uniform sampler2D uNoise;
uniform sampler2D uVeil;
uniform sampler2D uMoonFace;
out vec4 color;
${STAGE}

vec3 moonAt(vec2 face, float sink, float veil) {
	float level = log2(max(${glf(MOON_SIZE / 2)} * PIXEL / uMoon.z, 1.0));
	float tone = textureLod(uMoonFace, face * 0.5 + 0.5, level).r;
	float bright = mix(0.45, 1.08, tone) * (1.0 - 0.05 * dot(face, face));
	vec3 warm = mix(vec3(1.0), vec3(1.0, 0.70, 0.40), smoothstep(0.15, 1.0, sink));
	vec3 rock = uGlow.rgb * mix(vec3(0.87, 0.93, 1.14), vec3(1.0), smoothstep(0.1, 0.8, tone));
	vec3 surface = 1.0 - exp(-2.0 * rock * warm * bright * bright);
	float cover = (1.0 - exp(-1.3 * veil)) * 0.45 + 0.2 * sink * sink;
	return mix(surface, uGlow.rgb * warm * 0.40, cover);
}

void main() {
	vec2 at = (vAt * 2.0 - 1.0) * vec2(ASPECT, 1.0);
	vec2 off = at - uMoon.xy;
	float r = length(off);
	float veil = texture(uVeil, vec2(at.x * 0.17 + uDrift.x, at.y * 0.42 + 0.21)).r;
	float lining = veil * exp(-1.1 * veil);
	vec3 light = airAt(at);
	light += uGlow.rgb * HALO * lining * (0.26 * exp(-r * r * 3.0) + 0.03 * exp(-1.3 * r));
	light += uMist.rgb * lining * 0.4;
	float sink = clamp(0.5 - 0.5 * off.y / uMoon.z, 0.0, 1.0);
	float boil = textureLod(uNoise, vec2(atan(off.y, off.x) * 0.95493, uDrift.y), 0.0).a - 0.5;
	float radius = uMoon.z * (1.0 + boil * (0.004 + 0.012 * sink * sink));
	light += uGlow.rgb * HALO * 0.22 * exp(-max(r - radius, 0.0) * 13.0) * uMoon.w;
	float soft = 1.2 * PIXEL + 0.012 * sink * sink * uMoon.z;
	float disc = 1.0 - smoothstep(radius - soft, radius + soft, r);
	if (disc > 0.0) light = mix(light, moonAt(off / radius, sink, veil), disc * uMoon.w);
	float dither = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5;
	color = vec4(sqrt(light) + dither / 255.0, 1.0);
}`;

export const GROUND = `${HEAD}
${STAGE}
${HILL}
out vec4 vTone;
out vec4 vLane;
const int COLUMNS = ${LAND.columns};
const int ROWS = ${LAND.rows};
void main() {
	int quad = gl_VertexID / 6;
	int corner = gl_VertexID % 6;
	int right = corner == 1 || corner == 2 || corner == 4 ? 1 : 0;
	int up = corner == 2 || corner == 4 || corner == 5 ? 1 : 0;
	int row = ROWS - 1 - quad / COLUMNS + up;
	bool isEdge = row == ROWS;
	float across = (float(quad % COLUMNS + right) / float(COLUMNS) * 2.0 - 1.0) * 1.02;
	float d = ${glf(NEAREST)} * pow(${glf(CREST / NEAREST)}, min(float(row) / float(ROWS - 1), 1.0));
	float slope = across * LENS * ASPECT;
	float x = d * (slope * COS_YAW + SIN_YAW) / (COS_YAW - slope * SIN_YAW);
	float away = x * SIN_YAW + d * COS_YAW;
	float aside = (x - (uMoon.x * LENS + SIN_YAW / COS_YAW) * d) / (${glf(LANE.wide)} + ${glf(LANE.widen)} * d);
	float open = laneAt(d);
	float trodden = open * (1.0 - smoothstep(1.0, 1.9, abs(aside)));
	float body = mix(mix(0.2, 0.85, smoothstep(6.0, 24.0, d)), 0.03, trodden) + (isEdge ? mix(0.45, 0.32, trodden) : 0.0);
	vec2 at = vec2(across * ASPECT, row == 0 ? -1.05 : (hillAt(x, d) + TALL * body - EYE) / (away * LENS) + HORIZON);
	vec3 light = mix(uBlade.rgb * 0.22, mistLight(at) * 0.75, mistAt(d, 1.0));
	vTone = vec4(light, 1.0) * (isEdge ? 0.0 : 1.0);
	vLane = vec4(aside, LANE_LIGHT * open, x + WALK, log(d));
	gl_Position = vec4(at.x / ASPECT, at.y, 0.0, 1.0);
}`;

export const GROUND_INK = `${HEAD}
in vec4 vTone;
in vec4 vLane;
uniform sampler2D uNoise;
uniform sampler2D uStraw;
out vec4 color;
${STAGE}
${TONE}
vec3 pathAt(vec2 at, vec4 slope, float aside, bool isCrest) {
	float tuft = textureGrad(uNoise, at * 0.19, slope.xy * 0.19, slope.zw * 0.19).b;
	const mat2 MAT = mat2(${glf(Math.cos(MAT_TURN) / MAT)}, ${glf(-Math.sin(MAT_TURN) / MAT)}, ${glf(Math.sin(MAT_TURN) / MAT)}, ${glf(Math.cos(MAT_TURN) / MAT)});
	float straw = isCrest ? textureLod(uStraw, MAT * at, 6.0).r : textureGrad(uStraw, MAT * at, MAT * slope.xy, MAT * slope.zw).r;
	float far = 1.0 - smoothstep(${glf(CREST)}, 1.0, at.y);
	vec3 gold = uGlow.rgb * mix(vec3(1.0), vec3(1.05, 0.78, 0.52), far);
	float glade = exp(-aside * aside * 2.6);
	return gold * (0.1 + 2.4 * far * far) * glade * 2.4 * straw * (0.4 + 1.2 * tuft);
}
void main() {
	vec2 at = vec2(vLane.z, exp(vLane.w));
	vec4 slope = vec4(dFdx(at), dFdy(at));
	float body = vTone.a * vTone.a * (3.0 - 2.0 * vTone.a);
	vec3 light = vTone.rgb / max(vTone.a, 1e-3);
	if (vLane.y > 0.0 && abs(vLane.x) < 2.0) light += vLane.y * pathAt(at, slope, vLane.x, vTone.a < 0.999);
	color = vec4(sqrt(toned(light)) * body, body);
}`;

export const STRAND = `${HEAD}
layout(location = 0) in vec4 aRoot;
layout(location = 1) in vec4 aHabit;
uniform sampler2D uNoise;
uniform sampler2D uWake;
uniform vec4 uHull[${KINDS * (FINE_ROWS + COARSE_ROWS)}];
uniform vec4 uFrames[${KINDS}];
uniform int uHeadRows;
${STAGE}
${HILL}
${FIELD}
${LIGHT}
const int KINDS = ${KINDS};
const int FINE_ROWS = ${FINE_ROWS};
const int COARSE_ROWS = ${COARSE_ROWS};

float gustAt(vec2 at) {
	float broad = textureLod(uNoise, at * vec2(${glf(GUST.wide)}, 0.065) + uWind.xy, 0.0).r;
	float fine = textureLod(uNoise, at * vec2(${glf(GUST.fine)}, 0.12) + uWind.zw, 0.0).g;
	return smoothstep(0.38, 0.66, broad * 0.75 + fine * 0.25);
}

void main() {
	float d = aRoot.y;
	bool isSoft = d < ${glf(IN_FOCUS)};
	Spot spot = spotAt(aRoot.x, d);
	if (abs(spot.side * spot.scale) > ASPECT + 0.9 * spot.scale) {
		gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
		return;
	}
	int kind = int(aHabit.z);
	bool isPlume = kind < KINDS;
	bool isCoarse = uHeadRows == COARSE_ROWS;
	int stalkRows = isCoarse ? 2 : 3;
	int row = gl_VertexID >> 1;
	int crown = row - stalkRows;
	bool isRight = (gl_VertexID & 1) == 1;
	bool isHead = isPlume && crown >= 0;
	float tall = aRoot.z * TALL;
	float room = isSoft ? ${glf(SOFT_ROOM)} : 0.0;
	float neck = isPlume ? 1.0 - aRoot.w / tall : 1.0;
	vec4 hull = isHead ? uHull[(isCoarse ? KINDS * FINE_ROWS : 0) + kind * uHeadRows + crown] : vec4(0.0);
	vec4 frame = isHead ? uFrames[kind] : vec4(0.0);
	if (isHead) {
		hull.xyz += vec3(-room, room, hull.z * 2.0 * room / frame.w - room);
		frame += room * vec4(-1.0, -1.0, 2.0, 2.0);
	}
	float t = isHead ? mix(neck, 1.0, hull.z) : (isPlume ? neck - room * aRoot.w / tall : 1.0) * float(row) / float(isPlume ? stalkRows - 1 : stalkRows + uHeadRows - 1);

	vec2 root = vec2(spot.across + spot.ahead, d);
	float gust = gustAt(root + vec2(0.55 * t * t, 0.0));
	float quiver = sin(QUIVER * floor(6.0 + 5.0 * aHabit.w) + aHabit.y) * (0.25 + gust);
	vec2 wake = textureLod(uWake, vec2(aRoot.x, log(d / ${glf(NEAREST)}) / ${glf(Math.log(CREST / NEAREST))}), 0.0).rg;
	float bend = aHabit.x + WIND * (0.10 + 0.36 * gust + 0.045 * quiver) + wake.x;
	bend = 1.05 * bend / sqrt(1.0 + bend * bend * 0.9);
	float curl = isPlume ? 1.0 : 1.0 + 1.6 * aHabit.w;
	float sag = 0.34 * bend * bend * curl * t;
	float fallen = smoothstep(0.9, 1.8, abs(wake.x));
	float turn = sign(wake.x) * (0.1 + 0.8 * aHabit.w);
	float deep = fallen * cos(turn) * tall;
	float away = 1.0 / (spot.scale * LENS) + deep * t;
	float scale = 1.0 / (away * LENS);
	vec2 spine = mix(vec2(bend * curl * t * t, t * (1.0 - sag)), vec2(sin(turn) * t, 0.05 + 0.12 * t), fallen) * tall;
	vec2 climb = mix(vec2(2.0 * bend * curl * t, 1.0 - 2.0 * sag), vec2(sin(turn), 0.12), fallen) * tall;
	vec2 place = vec2(spot.side, hillAt(root.x, d + deep * t) - EYE) + spine;
	vec2 along = normalize(climb - place * deep / away);
	vec2 beside = vec2(along.y, -along.x);

	float thin = 1.0;
	if (isHead) {
		float x = isRight ? hull.y : hull.x;
		place += beside * x * aRoot.w * (0.74 + 0.4 * aHabit.w) * (1.0 - 0.45 * fallen);
		vUv.xy = picture(kind, (vec2(x, hull.z) - frame.xy) / frame.zw);
	} else {
		float full = isPlume ? 0.0052 : 0.017 * pow(max(1.0 - t, 0.0), 0.62) * min(1.0, 0.45 + 3.0 * t);
		float pixel = PIXEL / scale;
		float seen = isSoft ? full + 2.0 * ${glf(SOFT_STALK)} : max(full, 1.3 * pixel);
		float edge = 0.5 * (isSoft ? seen : seen + 1.6 * pixel) * (isRight ? 1.0 : -1.0);
		thin = min(isSoft ? 0.64 * full / ${glf(SOFT_STALK)} : full / seen, 1.0);
		place += beside * edge;
		vUv.xy = picture(KINDS, vec2((isPlume ? 0.75 : 0.25) + (isSoft ? 0.3 : ${glf(STRIP_FILL / 2)}) * edge / seen, 0.5));
	}

	vec2 at = place * scale + vec2(0.0, HORIZON);
	float open = max(smoothstep(0.6, 1.9, spine.y / TALL), 1.1 * fallen * LANE_LIGHT * t * t);
	float shown = isHead ? 0.12 + 0.88 * open : 0.35 * open;
	float silver = (0.25 + 1.1 * gust + 1.6 * wake.y + 0.5 * fallen) * (1.0 + 0.6 * min(abs(wake.x), 1.5)) * (0.7 + 0.6 * aHabit.w);
	float sheen = 0.012 + 0.42 * gust * gust * gust + 1.9 * wake.y * wake.y;
	lightUp(at, along, beside, silver, sheen, isSoft ? shown * ${glf(SOFT_GLOW)} : shown, mistAt(d, 1.5 - 0.6 * t));
	vGlint.a = thin;
}`;

export const STRAND_INK = `${HEAD}
in vec3 vUv;
in vec4 vGlint;
in vec4 vSheen;
in vec4 vHaze;
uniform sampler2D uAtlas;
out vec4 color;
${TONE}
void main() {
	vec4 silk = texture(uAtlas, vUv.xy, -0.6);
	float body = silk.a;
	float crossed = 0.5 - 0.5 * dot(2.0 * silk.rg - body, vec2(vSheen.a, vHaze.a)) / max(body, 0.02);
	float depth = vUv.z * max(1.0 - 1.6 * silk.b / max(body, 0.02), 0.0);
	vec3 through = vGlint.rgb * mix(vec3(1.0), vec3(1.05, 0.78, 0.52), depth);
	vec3 light = (silk.b * (through * (0.1 + 1.6 * crossed * crossed) + vSheen.rgb)) / max(body, 0.02) + vHaze.rgb;
	color = vec4(sqrt(toned(light)) * body, body) * vGlint.a;
}`;

export const SEED = `${HEAD}
${STAGE}
${FIELD}
${LIGHT}
${LUCK}
void main() {
	uint id = uint(gl_InstanceID);
	float d = mix(1.6, 14.0, luck(id, 1u) * luck(id, 2u));
	float hurry = 0.55 + 0.6 * luck(id, 3u);
	Spot spot = spotAt(luck(id, 4u) + SEED_DRIFT * hurry / (${glf(SPAN)} * d + ${glf(MARGIN)}), d);
	float phase = 6.283 * luck(id, 6u);
	float bob = sin(QUIVER * floor(1.0 + 3.0 * luck(id, 5u)) + phase);
	float high = mix(1.0, 1.75 + 0.14 * d, luck(id, 8u)) + 0.09 * bob;
	float shows = smoothstep(luck(id, 9u), luck(id, 9u) + 0.15, SEEDS_ALOFT);

	float tilt = phase + 0.8 * bob;
	vec2 along = vec2(sin(tilt), cos(tilt));
	vec2 beside = vec2(along.y, -along.x);
	vec2 corner = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1));
	float natural = 0.036 * spot.scale;
	float drawn = max(natural, 7.0 * PIXEL);
	vec2 at = vec2(spot.side, high * TALL + 0.06 * d - EYE) * spot.scale + vec2(0.0, HORIZON);
	shows *= smoothstep(0.03, 0.09, abs(length(at - uMoon.xy) / uMoon.z - 1.0));
	at += ((corner.y - 0.5) * along + (corner.x - 0.5) * 0.9 * beside) * drawn;
	vUv.xy = picture(gl_InstanceID % ${KINDS}, corner);
	lightUp(at, along, beside, 1.6, 0.05, 1.0, mistAt(d, 1.0));
	vGlint.a = shows * min(1.0, natural / drawn);
}`;

const BODY = [
	[-0.49, 0.035, 0.015],
	[-0.34, 0.07, -0.01],
	[-0.16, 0.095, -0.065],
	[0.06, 0.09, -0.08],
	[0.21, 0.055, -0.055],
	[0.34, 0.03, -0.02],
	[0.47, 0.032, -0.01],
	[0.54, 0.05, -0.008],
	[0.64, 0.012, 0],
];
const WING = [
	[0.05, 0.17, -0.1],
	[0.42, 0.24, -0.06],
	[0.74, 0.13, -0.1],
	[1, -0.07, -0.1],
];
const PARTS = { body: BODY.length - 1, wing: WING.length - 1 };
export const GOOSE_CORNERS = (PARTS.body + 2 * PARTS.wing) * 6;

export const GOOSE = `${HEAD}
uniform vec4 uGeese[${GEESE}];
out vec2 vEdge;
out vec3 vTone;
${STAGE}
const vec3 BODY[${BODY.length}] = ${tableOf(BODY, 3)};
const vec3 WING[${WING.length}] = ${tableOf(WING, 3)};

vec2 seen(float ahead, float up, float side) {
	float away = side * 0.86 - ahead * 0.5;
	return vec2(ahead * 0.86 + side * 0.5, up * 0.9 + away * 0.42);
}
vec2 onWing(vec3 row, float edge, float beat, float side) {
	float arm = 0.12 + 0.5 * sin(beat);
	float hand = arm + 0.45 * sin(beat - 1.2) - 0.1;
	float inner = min(row.x, 0.42);
	float outer = row.x - inner;
	return seen(edge, inner * sin(arm) + outer * sin(hand), side * (inner * cos(arm) + outer * cos(hand)));
}

vec4 ribAt(int strip, int row, float beat) {
	if (strip == 0) {
		vec3 rib = BODY[clamp(row, 0, ${PARTS.body})];
		return vec4(seen(rib.x, rib.y, 0.0), seen(rib.x, rib.z, 0.0));
	}
	vec3 rib = WING[clamp(row, 0, ${PARTS.wing})];
	float side = strip == 1 ? 1.0 : -1.0;
	return vec4(onWing(rib, rib.y, beat, side), onWing(rib, rib.z, beat, side));
}

void main() {
	vec4 goose = uGeese[gl_InstanceID];
	int part = gl_VertexID / 6 - ${PARTS.body};
	int corner = gl_VertexID % 6;
	int strip = part < 0 ? 0 : 1 + part / ${PARTS.wing};
	int row = (part < 0 ? part + ${PARTS.body} : part % ${PARTS.wing}) + (corner == 2 || corner == 4 || corner == 5 ? 1 : 0);
	float edge = corner == 1 || corner == 2 || corner == 4 ? 1.0 : -1.0;
	vec4 before = ribAt(strip, row - 1, goose.z);
	vec4 rib = ribAt(strip, row, goose.z);
	vec4 after = ribAt(strip, row + 1, goose.z);
	float turn = goose.w;
	mat2 heading = mat2(cos(turn), sin(turn), -sin(turn), cos(turn)) * 0.112 * uMoon.z;
	vec2 span = heading * (after.xy + after.zw - before.xy - before.zw);
	vec2 beside = vec2(-span.y, span.x) / max(length(span), 1e-5);
	vec2 across = heading * (rib.xy - rib.zw) * 0.5;
	float broad = dot(across, beside);
	float turned = min(abs(broad) / max(length(across), 1e-5) * 1.6, 1.0);
	beside *= broad < 0.0 ? -1.0 : 1.0;
	broad = max(abs(broad) / PIXEL, 0.45);
	across = mix(beside * broad * PIXEL, across, turned * turned);
	vec2 at = uMoon.xy + goose.xy * uMoon.z + heading * (rib.xy + rib.zw) * 0.5 + (across + beside * PIXEL) * edge;
	float dim = smoothstep(1.15, 2.1, length(goose.xy));
	vEdge = vec2(edge * (broad + 1.0), broad);
	vTone = airAt(at) * mix(0.2, 1.0, dim);
	gl_Position = vec4(at.x / ASPECT, at.y, 0.0, 1.0);
}`;

export const GOOSE_INK = `${HEAD}
in vec2 vEdge;
in vec3 vTone;
out vec4 color;
void main() {
	float body = clamp(vEdge.y - abs(vEdge.x) + 0.5, 0.0, min(1.0, 2.0 * vEdge.y));
	color = vec4(sqrt(vTone) * body, body);
}`;
