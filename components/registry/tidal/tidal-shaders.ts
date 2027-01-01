import { DOME_MAP } from "./tidal-sky";
import { GRID, LAP, LIP, RING, SWELL_HEADING, TILES, TURN, WAVES, WIND } from "./tidal-waves";

export const MESH = { columns: 208, rows: 332, near: 1.6, far: 3400 };
export const FOAM = { size: 512, reach: [44, 170, 760] };
export const LACE = 1024;
export const CUTS = 32;
export const RIPPLES = 512;
export const VAULT = { columns: 48, rows: 24 };
const VEIL = { columns: 72, rows: 5, layers: 2 };
const SPLASH = 44;
export const SPRAY = { near: 900, far: 700, splash: RING.many * SPLASH, veil: VEIL.columns * VEIL.rows * VEIL.layers };
export const BOAT_HEADING = { x: -0.88, z: 0.475 };

export const SHEET = ["lens", "eye", "ahead", "sun", "sea", "front", "frontShape", "ring0", "ring1", "ring2", "water", "beam", "foam", "frame", "afloat", "rocking", "print", "quiet", "title"] as const;

const float = (value: number) => (Number.isInteger(value) ? value.toFixed(1) : String(value));

export const FULL_SCREEN = `#version 300 es
void main() {
	gl_Position = vec4(vec2((gl_VertexID << 1) & 2, gl_VertexID & 2) * 2.0 - 1.0, 0.0, 1.0);
}`;

export const HEAD = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
precision highp sampler2DArray;
precision highp sampler3D;

const int WAVES = ${WAVES};
const int GRID = ${GRID};
const vec3 TILES = vec3(${TILES.map(float).join(", ")});
const vec3 FOAM_REACH = vec3(${FOAM.reach.map(float).join(", ")});
const float TAU = 6.283185307;
const vec2 DOWNWAVE = vec2(${Math.sin(SWELL_HEADING).toFixed(5)}, ${Math.cos(SWELL_HEADING).toFixed(5)});
const vec2 WIND = vec2(${float(WIND.x)}, ${float(WIND.z)});
const mat2 ASKEW = mat2(${[Math.cos(TURN), Math.sin(TURN), -Math.sin(TURN), Math.cos(TURN)].map((part) => part.toFixed(7)).join(", ")});

vec2 cmul(vec2 a, vec2 b) {
	return vec2(a.x * b.x - a.y * b.y, a.x * b.y + a.y * b.x);
}
`;

export const BLOCK = `
layout(std140) uniform Sheet {
	vec2 uSpan;
	float uShift;
	float uRoll;
	vec3 uEye;
	float uPixel;
	vec3 uAhead;
	float uClock;
	vec4 uSun;
	vec3 uHeights;
	float uChop;
	vec4 uFront;
	vec4 uFrontShape;
	vec4 uRings[${RING.many}];
	vec3 uWater;
	vec3 uBeam;
	float uFade;
	vec3 uFoam;
	float uLamp;
	vec2 uFrame;
	vec2 uBlown;
	vec4 uAfloat;
	vec2 uRocking;
	vec2 uDrift;
	vec4 uPrint;
	vec4 uQuiet;
	vec2 uTitle;
	float uBoatSize;
};

const vec2 HEADING = vec2(${BOAT_HEADING.x}, ${BOAT_HEADING.z});

vec2 rightOf(vec2 ahead) {
	return vec2(-ahead.y, ahead.x);
}

vec2 lensOf(vec3 from, float depth) {
	return vec2(dot(from.xz, rightOf(uAhead.xz)), from.y - uShift * depth);
}

vec2 onScreen(vec2 lens) {
	return (lens - uRoll * vec2(-lens.y, lens.x)) / uSpan;
}

vec3 rayThrough(vec2 at) {
	vec2 lens = at * uSpan;
	lens += uRoll * vec2(-lens.y, lens.x) + vec2(0.0, uShift);
	return uAhead + vec3(rightOf(uAhead.xz) * lens.x, lens.y).xzy;
}

vec2 waterline() {
	float horizon = -uShift / uSpan.y;
	float tilt = abs(uRoll) * uSpan.x / uSpan.y;
	float crest = (0.12 * max(1.0, uHeights.x * uHeights.x) + uFront.w * (uFront.z > -60.0 ? 1.0 : 0.05)) / uSpan.y;
	return vec2(max(-1.0, horizon - tilt - 0.02), min(1.0, horizon + tilt + crest));
}

mat3 aboard() {
	vec3 bow = normalize(vec3(HEADING.x, uRocking.x, HEADING.y));
	vec3 starboard = normalize(vec3(rightOf(HEADING), -uRocking.y).xzy);
	return uBoatSize * mat3(bow, cross(starboard, bow), starboard);
}

vec4 frontLift(vec2 rest) {
	if (uFront.w <= 0.0) return vec4(0.0);
	float along = dot(rest, uFront.xy) - uFront.z;
	vec2 edge = vec2(along * uFrontShape.y, (rest.x * uFront.y - rest.y * uFront.x - uFrontShape.z) * uFrontShape.w);
	float high = uFront.w * exp(-dot(edge, edge));
	float turn = along * uFrontShape.x;
	float peak = high * exp(-${float(LIP.narrow)} * turn * turn);
	float aside = peak * (${float(LIP.lean)} - ${float(LIP.pinch)} * along) - 0.9 * high * sin(turn);
	return vec4(uFront.x * aside, high * cos(turn), uFront.y * aside, peak);
}

vec3 frontSlope(vec2 rest) {
	if (uFront.w <= 0.0) return vec3(0.0);
	float along = dot(rest, uFront.xy) - uFront.z;
	vec2 edge = vec2(along * uFrontShape.y, (rest.x * uFront.y - rest.y * uFront.x - uFrontShape.z) * uFrontShape.w);
	float high = uFront.w * exp(-dot(edge, edge));
	float fading = 2.0 * along * uFrontShape.y * uFrontShape.y;
	float turn = along * uFrontShape.x;
	vec2 wave = vec2(cos(turn), sin(turn));
	float peak = exp(-${float(LIP.narrow)} * turn * turn) * (${float(LIP.pinch)} + (fading + ${float(2 * LIP.narrow)} * turn * uFrontShape.x) * (${float(LIP.lean)} - ${float(LIP.pinch)} * along));
	return high * vec3(-uFront.xy * (uFrontShape.x * wave.y + fading * wave.x), -0.9 * (uFrontShape.x * wave.x - fading * wave.y) - peak);
}

float scaleOf(vec4 ring) {
	return clamp(${float(RING.near)} * length(ring.xy), ${float(RING.least)}, ${float(RING.most)});
}

vec3 ringsLift(vec2 rest) {
	vec3 sum = vec3(0.0);
	for (int i = 0; i < ${RING.many}; i++) {
		vec4 ring = uRings[i];
		if (ring.w <= 0.0) continue;
		float k = ${float(RING.wave)} / scaleOf(ring);
		vec2 way = rest - ring.xy;
		float far = max(length(way), 0.01);
		float turn = (far - ring.z) * k;
		float high = ring.w * exp(-0.35 * turn * turn);
		way *= -0.6 * high * sin(turn) * min(k * far, 1.0) / far;
		sum += vec3(way.x, high * cos(turn), way.y);
	}
	return sum;
}

vec3 ringsSlope(vec2 rest) {
	vec3 sum = vec3(0.0);
	for (int i = 0; i < ${RING.many}; i++) {
		vec4 ring = uRings[i];
		if (ring.w <= 0.0) continue;
		float k = ${float(RING.wave)} / scaleOf(ring);
		vec2 way = rest - ring.xy;
		float far = max(length(way), 0.01);
		float turn = (far - ring.z) * k;
		vec2 wave = vec2(cos(turn), sin(turn));
		sum += ring.w * k * exp(-0.35 * turn * turn) * vec3(-way / far * (wave.y + 0.7 * turn * wave.x), -0.6 * (wave.x - 0.7 * turn * wave.y));
	}
	return sum;
}

vec3 sentSlope(vec2 rest) {
	vec3 sum = frontSlope(rest) + ringsSlope(rest);
	return vec3(sum.xy / clamp(1.0 + sum.z, 0.2, 1.0), sum.z);
}

float hushAt(vec2 pixel) {
	float beside = length(max(abs(pixel - uQuiet.xy) - uQuiet.zw, 0.0) * vec2(0.4, 1.0));
	return (1.0 - smoothstep(0.0, 0.11 * uFrame.y, beside)) * uSun.w;
}
`;

export const AMPLITUDES = `${HEAD}${BLOCK}
uniform sampler2D uSeeds;
out vec4 color;

void main() {
	ivec2 at = ivec2(gl_FragCoord.xy);
	int tile = at.y / WAVES;
	ivec2 wave = ivec2(at.x, at.y - tile * WAVES);
	ivec2 back = (WAVES - wave) % WAVES;
	vec4 here = texelFetch(uSeeds, at, 0);
	vec4 there = texelFetch(uSeeds, ivec2(back.x, back.y + tile * WAVES), 0);
	float turn = fract(here.z * uClock) * TAU;
	vec2 spin = vec2(cos(turn), -sin(turn));
	vec2 a = cmul(here.xy, spin);
	vec2 b = cmul(there.xy, spin);
	color = vec4(0.5 * vec2(a.x + b.x, a.y - b.y), 0.0, 1.0);
}`;

export const COLUMNS = `${HEAD}
uniform sampler2D uAmplitudes;
uniform int uKeepLoops;
out vec4 color;

void main() {
	ivec2 at = ivec2(gl_FragCoord.xy);
	int tile = at.x / WAVES;
	int column = at.x - tile * WAVES;
	float across = float(column - WAVES / 2);
	float turn = TAU * float(at.y) / float(GRID);
	vec2 stride = vec2(cos(turn), sin(turn));
	float start = -turn * float(WAVES / 2);
	vec2 spin = vec2(cos(start), sin(start));
	vec4 sum = vec4(0.0);
	for (int i = 0; i < WAVES * uKeepLoops; i++) {
		float along = float(i - WAVES / 2);
		vec2 wave = cmul(texelFetch(uAmplitudes, ivec2(column, tile * WAVES + i), 0).xy, spin);
		float size = max(length(vec2(across, along)), 0.5);
		vec2 quarter = vec2(-wave.y, wave.x);
		sum += vec4(quarter * (across / size + 1.0), quarter * (along / size));
		spin = cmul(spin, stride);
	}
	color = sum;
}`;

export const ROWS = `${HEAD}
uniform sampler2D uColumns;
uniform int uKeepLoops;
uniform int uTile;
out vec4 color;

void main() {
	ivec2 at = ivec2(gl_FragCoord.xy);
	float turn = TAU * float(at.x) / float(GRID);
	vec2 stride = vec2(cos(turn), sin(turn));
	float start = -turn * float(WAVES / 2);
	vec2 spin = vec2(cos(start), sin(start));
	vec3 sum = vec3(0.0);
	for (int i = 0; i < WAVES * uKeepLoops; i++) {
		vec4 column = texelFetch(uColumns, ivec2(uTile * WAVES + i, at.y), 0);
		sum += vec3(cmul(column.xy, spin), column.z * spin.x - column.w * spin.y);
		spin = cmul(spin, stride);
	}
	color = vec4(sum, 1.0);
}`;

export const SLOPES = `${HEAD}
uniform sampler2DArray uLift;
uniform int uTile;
out vec4 color;

vec3 lift(ivec2 at) {
	return texelFetch(uLift, ivec3((at + GRID) % GRID, uTile), 0).xyz;
}

void main() {
	ivec2 at = ivec2(gl_FragCoord.xy);
	float scale = float(GRID) / (2.0 * TILES[uTile]);
	vec3 across = (lift(at + ivec2(1, 0)) - lift(at - ivec2(1, 0))) * scale;
	vec3 along = (lift(at + ivec2(0, 1)) - lift(at - ivec2(0, 1))) * scale;
	vec2 slope = vec2(across.y, along.y);
	color = vec4(slope, across.x + along.z, dot(slope, slope));
}`;

export const RIPPLE_PASS = `${HEAD}
uniform sampler2DArray uSlope;
out vec4 color;
void main() {
	vec2 at = gl_FragCoord.xy / ${float(RIPPLES)};
	const mat2 FINER = mat2(5.0, 2.0, -2.0, 5.0);
	vec2 slope = textureLod(uSlope, vec3(at, 2.0), 0.0).xy + 0.7 * textureLod(uSlope, vec3(FINER * at, 2.0), 0.0).xy * FINER / 5.385;
	color = vec4(slope, 0.0, dot(slope, slope));
}`;

export const FADE_PASS = `#version 300 es
precision mediump float;
out vec4 color;

void main() {
	color = vec4(0.0);
}`;

export const FOAM_PASS = `${HEAD}${BLOCK}
uniform sampler2DArray uSlope;
uniform sampler3D uPuffs;
uniform int uTile;
out vec4 color;

float pinchAt(vec2 flatly, vec2 level, float spilling) {
	vec2 rest = ASKEW * flatly;
	float squeezed = uHeights.x * textureLod(uSlope, vec3(rest / TILES.x, 0.0), level.x).z + uHeights.y * textureLod(uSlope, vec3(rest / TILES.y, 1.0), level.y).z;
	return 1.0 + uChop * squeezed + spilling * frontSlope(flatly).z + 0.8 * ringsSlope(flatly).z;
}

void main() {
	float reach = FOAM_REACH[uTile];
	vec2 flatly = (gl_FragCoord.xy / ${float(FOAM.size)} * 2.0 - 1.0) * reach;
	vec2 level = max(log2(2.0 * reach / ${float(FOAM.size)} * float(GRID) / TILES.xy), vec2(0.0, 3.0));
	vec2 along = vec2(dot(flatly, vec2(DOWNWAVE.y, -DOWNWAVE.x)), dot(flatly, DOWNWAVE));
	float torn = textureLod(uPuffs, vec3(along / vec2(41.0, 19.0), 0.37), 0.0).y;
	float spilling = 0.8 * smoothstep(0.4, 0.62, textureLod(uPuffs, vec3(along / vec2(37.0, 110.0), 0.71), 0.0).w);
	float pinch = min(pinchAt(flatly, level, spilling), pinchAt(flatly - DOWNWAVE * 2.4, level, spilling) + 0.05);
	float breaking = 1.0 - smoothstep(0.3, 0.7, pinch + 0.5 * (torn - 0.5));
	vec2 beside = flatly - uAfloat.xz + uDrift;
	float hull = length(vec2(dot(beside, HEADING) / 8.4, dot(beside, rightOf(HEADING)) / 3.0));
	breaking = max(breaking, uAfloat.w * (1.0 - smoothstep(0.85, 1.5, hull)));
	for (int i = 0; i < ${RING.many}; i++) {
		vec4 ring = uRings[i];
		float scale = scaleOf(ring);
		if (ring.w > 0.0 && ring.z < 2.8 * scale) breaking = max(breaking, 1.0 - smoothstep(0.6, 1.5, length(flatly - ring.xy) / scale + 1.4 * torn - 0.7));
	}
	color = vec4(vec2(clamp(breaking, 0.0, 1.0)), 0.0, 1.0);
}`;

export const LACE_PASS = `${HEAD}
uniform sampler3D uPuffs;
uniform int uKeepLoops;
out vec4 color;

vec2 scatter(ivec2 cell, int period) {
	uvec2 v = uvec2((cell + period * 8) % period);
	v = v * 1664525u + 1013904223u;
	v.x += v.y * 1664525u;
	v.y += v.x * 1664525u;
	v ^= v >> 16u;
	v.x += v.y * 1664525u;
	v.y += v.x * 1664525u;
	v ^= v >> 16u;
	return vec2(v >> 8u) / 16777216.0;
}

float soft(vec2 at, float slice) {
	return textureLod(uPuffs, vec3(at, slice), 0.0).w - 0.5;
}

float thread(vec2 at, float slice) {
	return 1.0 - min(abs(soft(at, slice)) * 9.0, 1.0);
}

vec2 cells(vec2 at, int period) {
	at *= float(period);
	ivec2 cell = ivec2(floor(at));
	float hole = 1.1;
	float nearest = 1.0;
	for (int i = 0; i < 9 * uKeepLoops; i++) {
		ivec2 next = cell + ivec2(i % 3, i / 3) - 1;
		vec2 lot = scatter(next, period);
		float far = length(at - vec2(next) - lot);
		hole = min(hole, far / (0.4 + 0.55 * fract(lot.x * 7.0 + lot.y * 13.0)));
		nearest = min(nearest, far);
	}
	return vec2(hole, 1.0 - nearest * nearest);
}

void main() {
	vec2 at = gl_FragCoord.xy / ${float(LACE)};
	vec2 bend = vec2(soft(at, 0.1), soft(at, 0.6));
	vec2 curl = vec2(soft(at * 4.0, 0.3), soft(at * 4.0, 0.8));
	vec2 spot = at + 0.07 * bend + 0.012 * curl;
	vec2 broad = cells(spot, 8);
	vec2 mid = cells(spot + 0.3, 17);
	vec2 small = cells(spot + 0.7 + 0.01 * curl, 41);
	float film = min(broad.x, min(0.3 + 0.8 * mid.x, 0.55 + 0.55 * small.x));
	float threads = 0.35 * thread(at * 3.0 + 0.15 * bend, 0.2) + 0.3 * thread(at * 7.0 + 0.3 * bend, 0.7);
	float order = clamp((0.4 * film + threads) * (0.8 + 1.1 * soft(at * 2.0, 0.45)), 0.0, 1.0);
	float heaps = 0.5 * cells(at + 0.1 * bend, 11).y + 0.3 * cells(at + 0.3 + 0.03 * curl, 25).y + 0.2 * cells(at + 0.6, 57).y;
	float high = 0.5 * order + heaps;
	vec2 relief = vec2(dFdx(high), dFdy(high)) * ${float(LACE)};
	color = vec4(order, clamp(0.5 + 0.01 * relief, 0.0, 1.0), heaps);
}`;

const LIFT = `
uniform sampler2DArray uLift;

vec3 swell(vec2 rest, float gap) {
	vec2 at = ASKEW * rest;
	vec3 level = max(log2(gap * float(GRID) / TILES), 0.0);
	vec3 sum = uHeights.x * textureLod(uLift, vec3(at / TILES.x, 0.0), level.x).xyz
		+ uHeights.y * textureLod(uLift, vec3(at / TILES.y, 1.0), level.y).xyz
		+ uHeights.z * textureLod(uLift, vec3(at / TILES.z, 2.0), level.z).xyz;
	vec4 front = frontLift(rest);
	vec2 aside = (sum.xz * uChop * (1.0 - ${float(LIP.calm)} * front.w)) * ASKEW;
	return vec3(aside.x, sum.y, aside.y) + front.xyz;
}

vec3 lift(vec2 rest, float gap) {
	return swell(rest, gap) + ringsLift(rest);
}
`;

export const SEA_VERTEX = `${HEAD}${BLOCK}${LIFT}
out vec4 place;

const int WIDE = ${MESH.columns};
const float NEAR = ${float(MESH.near)};
const float STEP = ${Math.log(MESH.far / MESH.near) / (MESH.rows - 1)};

float heightNear(vec2 rest) {
	vec2 at = ASKEW * rest;
	return uHeights.x * textureLod(uLift, vec3(at / TILES.x, 0.0), 0.0).y + uHeights.y * textureLod(uLift, vec3(at / TILES.y, 1.0), 1.0).y
		+ frontLift(rest).y + ringsLift(rest).y;
}

float thickness(vec2 rest, float high) {
	float inside = 0.0;
	float from = 0.0;
	float level = length(uSun.xz);
	vec2 sunward = uSun.xz / level / clamp(1.0 + sentSlope(rest).z, 0.2, 1.0);
	float open = 1.0;
	for (int i = 0; i < 5; i++) {
		float to = from + 0.3 * exp2(float(i) * 0.75);
		float over = heightNear(rest + sunward * 0.5 * (from + to)) - high - 0.5 * (from + to) * uSun.y / level;
		open *= smoothstep(-0.35, 0.05, over);
		inside += (to - from) * open;
		from = to;
	}
	return inside;
}

vec3 pulledOut(vec3 from, bool isNearest, float column) {
	from.xz += rightOf(uAhead.xz) * column * 9.0 * step(0.9999, abs(column));
	if (!isNearest) return from;
	from += uAhead * (0.5 - dot(from, uAhead));
	return vec3(from.x, min(from.y, -1.0), from.z);
}

void main() {
	int row = gl_VertexID / WIDE;
	float column = float(gl_VertexID - row * WIDE) / float(WIDE - 1) * 2.0 - 1.0;
	float far = NEAR * exp(STEP * float(row));
	float across = column * (uSpan.x * 1.08 + 4.0 / (far + 1.0));
	vec2 rest = uEye.xz + (uAhead.xz + rightOf(uAhead.xz) * across) * far;
	vec3 moved = lift(rest, far * STEP);
	vec3 from = pulledOut(vec3(rest.x, 0.0, rest.y) + moved - uEye, row == 0, column);
	float depth = dot(from, uAhead);
	place = vec4(moved.xz, depth, far < 260.0 ? thickness(rest, moved.y) : 9.0);
	gl_Position = vec4(onScreen(lensOf(from, depth)), 0.6 - depth, depth);
}`;

export const SEA_FRAGMENT = `${HEAD}
in vec4 place;
out vec4 color;
void main() {
	color = place;
}`;

export const CREST_LINE = `${HEAD}${BLOCK}
uniform sampler2D uPlaces;
uniform int uKeepLoops;
out vec4 color;

bool isWater(vec2 at) {
	return texelFetch(uPlaces, ivec2(clamp(at * 0.5 + 0.5, 0.0, 0.9999) * uFrame), 0).z > 0.0;
}

void main() {
	float x = mix(uTitle.x, uTitle.y, (gl_FragCoord.x - 0.5) / ${float(CUTS - 1)});
	float level = -(uShift + uRoll * x * uSpan.x) / uSpan.y;
	float step = (waterline().y - level) / 48.0;
	int high = 48 * uKeepLoops;
	for (; high > 0; high--) if (isWater(vec2(x, level + step * float(high)))) break;
	float under = float(high);
	float over = under + 1.0;
	for (int i = 0; i < 5 * uKeepLoops; i++) {
		float middle = 0.5 * (under + over);
		if (isWater(vec2(x, level + step * middle))) under = middle;
		else over = middle;
	}
	if (under <= 0.0) discard;
	float crest = clamp(0.5 * step * under, 0.0, 1.0) * 255.0;
	color = vec4(floor(crest) / 255.0, fract(crest), 0.0, 1.0);
}`;

export const DEVELOP = `
vec3 printed(vec3 shown) {
	shown = mix(shown * 12.92, 1.055 * pow(max(shown, vec3(0.0031308)), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, shown));
	float dither = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5;
	return shown + dither / 255.0;
}

vec3 develop(vec3 light) {
	return printed(1.0 - exp(-light));
}
`;

export const VAULT_VERTEX = `${HEAD}${BLOCK}${DOME_MAP}
out vec4 spots;
out vec3 ray;

vec2 spotOn(vec3 way, vec2 drift) {
	float loose = 1.0 - smoothstep(0.985, 0.998, dot(way, uSun.xyz));
	vec2 turn = turnOf(normalize(way + vec3(drift.x, 0.0, drift.y) * loose * max(way.y, 0.0) / 900.0));
	float home = turnOf(uAhead).x;
	float lap = floor((turn.x + 2.0 * round((home - turn.x) * 0.5) + 1.0) * 0.5);
	vec2 spot = crowd(turn);
	return vec2(spot.x * 0.5 + 0.5 + lap, spot.y);
}

void main() {
	vec2 cell = vec2(gl_VertexID >> 1, gl_InstanceID + (gl_VertexID & 1)) / vec2(${float(VAULT.columns)}, ${float(VAULT.rows)});
	vec2 at = vec2(cell.x * 2.0 - 1.0, mix(waterline().x, 1.0, cell.y));
	ray = rayThrough(at);
	vec3 way = normalize(ray);
	spots = vec4(spotOn(way, WIND * uBlown.x), spotOn(way, WIND * uBlown.y));
	gl_Position = vec4(at, 0.0, 1.0);
}`;

export const VAULT_FRAGMENT = `${HEAD}${BLOCK}${DEVELOP}
uniform sampler2D uDome;
uniform sampler2D uNextDome;
in vec4 spots;
in vec3 ray;
out vec4 color;
void main() {
	vec4 sky = textureLod(uDome, spots.xy, 0.0);
	if (uFade > 0.0) sky = mix(sky, textureLod(uNextDome, spots.zw, 0.0), uFade);
	vec3 shown = sky.rgb * sky.rgb;
	float off = length(cross(normalize(ray), uSun.xyz));
	if (off < 0.05 && dot(ray, uSun.xyz) > 0.0) shown = 1.0 - (1.0 - shown) * exp(-uBeam * 40.0 * sky.a * exp(-pow(off / 0.0062, 1.5)));
	color = vec4(printed(shown), 1.0);
}`;

export const WATER_VERTEX = `${HEAD}${BLOCK}${DOME_MAP}
uniform sampler2D uMirror;
uniform sampler2D uDome;
uniform sampler2D uNextDome;
out vec3 ray;
out vec3 air;
out vec3 dusk;
out vec3 beam;
out vec3 soak;
void main() {
	vec2 at = vec2(float(gl_VertexID >> 1) / ${float(VAULT.columns)} * 2.0 - 1.0, (gl_VertexID & 1) == 0 ? -1.0 : waterline().y);
	ray = rayThrough(at);
	vec3 level = normalize(vec3(ray.x, 0.02, ray.z));
	air = textureLod(uMirror, level.xz / (1.0 + level.y) * 0.5 + 0.5, 1.0).rgb;
	soak = log(max(uWater / max(uWater.r, max(uWater.g, uWater.b)), 0.03));
	dusk = textureLod(uMirror, vec2(0.5, 0.42), 6.0).rgb;
	vec2 sun = domeAt(uSun.xyz);
	beam = uBeam * mix(0.15, 0.72, mix(textureLod(uDome, sun, 0.0).a, textureLod(uNextDome, sun, 0.0).a, uFade));
	gl_Position = vec4(at, 0.0, 1.0);
}`;

const WATER = `${HEAD}${BLOCK}${DEVELOP}
uniform sampler2D uPlaces;
uniform sampler2DArray uSlope;
uniform sampler2DArray uSuds;
uniform sampler2D uLace;
uniform sampler2D uMirror;
uniform sampler2D uRipples;
in vec3 ray;
in vec3 air;
in vec3 dusk;
in vec3 beam;
in vec3 soak;
out vec4 color;

vec3 mirrored(vec3 way, float blur) {
	return textureLod(uMirror, way.xz / (1.0 + way.y) * 0.5 + 0.5, blur).rgb;
}

float glitter(float mean, vec2 flatly, float climb) {
	float far = length(flatly);
	float loose = (1.0 - smoothstep(30.0, 170.0, far)) * (1.0 - 0.6 * smoothstep(0.12, 0.7, mean)) * smoothstep(0.002, 0.05, mean);
	if (loose <= 0.0) return mean;
	float tall = exp2(ceil(log2(3.0 * climb / far)));
	vec2 cell = vec2(atan(flatly.x, flatly.y) / (3.0 * uPixel), log(far) / tall);
	uvec3 v = uvec3(ivec3(floor(cell), floatBitsToInt(tall))) * 1664525u + 1013904223u;
	v.x += v.y * v.z;
	v.y += v.z * v.x;
	v.z += v.x * v.y;
	v ^= v >> 16u;
	v.x += v.y * v.z;
	v.y += v.z * v.x;
	v.z += v.x * v.y;
	vec3 lot = vec3(v >> 8u) / 16777216.0;
	vec2 size = vec2(3.0, tall * far / climb);
	vec2 off = (fract(cell) - 0.5) * size - (lot.xy - 0.5);
	float wide = 0.45 + 1.0 * lot.z * lot.z * lot.z;
	float shape = 1.0 - smoothstep(wide * 0.5, wide * 1.6, length(off));
	float peak = 2.0 + 9.0 * fract(lot.x * 13.0) * lot.z;
	float share = min(mean * size.x * size.y / (peak * 1.9 * wide * wide), 0.3);
	float age = fract(lot.x * 7.0 + uClock * floor(300.0 + 500.0 * lot.y)) / share;
	float lit = smoothstep(0.0, 0.25, age) * (1.0 - smoothstep(0.7, 1.0, age));
	return mean * (1.0 - 0.6 * loose) + 1.3 * peak * shape * lit * loose;
}

vec3 water(vec3 ray, vec4 place, float climb) {
	float reach = place.z;
	vec3 at = uEye + ray * reach;
	vec2 flatly = at.xz - place.xy;
	vec2 rest = ASKEW * flatly;
	float stretch = length(ray);
	vec3 way = ray / stretch;
	float level = length(way.xz);
	vec2 onward = way.xz / level;
	float grain = uPixel * reach;

	vec4 broad = uHeights.x * textureLod(uSlope, vec3(rest / TILES.x, 0.0), log2(grain * 3.0 * float(GRID) / TILES.x));
	vec3 surge = sentSlope(flatly);
	vec2 leaning = broad.xy * ASKEW + surge.xy;
	float depth = clamp(climb, grain, grain * 24.0);
	vec2 far = onward * depth;
	vec2 aside = vec2(-onward.y, onward.x) * grain;
	vec2 onwardIn = ASKEW * onward;
	vec2 span = onwardIn * depth * 0.27;
	float blur = log2(max(grain * 1.25, depth * 0.45));
	vec4 middle = 0.5 * uHeights.y * (textureLod(uSlope, vec3((rest - span) / TILES.y, 1.0), blur + ${Math.log2(GRID / TILES[1]).toFixed(4)}) + textureLod(uSlope, vec3((rest + span) / TILES.y, 1.0), blur + ${Math.log2(GRID / TILES[1]).toFixed(4)}));
	vec4 small = 0.5 * uHeights.z * clamp(0.85 - 0.7 * (broad.z + surge.z), 0.5, 1.5) * (textureLod(uRipples, (rest - span) / TILES.z, blur + ${Math.log2(RIPPLES / TILES[2]).toFixed(4)}) + textureLod(uRipples, (rest + span) / TILES.z, blur + ${Math.log2(RIPPLES / TILES[2]).toFixed(4)}));

	vec2 slope = leaning + (middle.xy + small.xy) * ASKEW;
	float rising = dot(slope, onward) - way.y / level;
	slope += onward * 0.5 * (sqrt(rising * rising + 0.008) - rising);
	float lost = 0.013 + max(middle.w - dot(middle.xy, middle.xy), 0.0) + max(small.w - dot(small.xy, small.xy), 0.0);
	vec3 up = normalize(vec3(-slope.x, 1.0, -slope.y));
	float seen = clamp(dot(up, -way), 0.0, 1.0);

	float away = max(abs(flatly.x), abs(flatly.y));
	int ring = away < FOAM_REACH.x * 0.98 ? 0 : away < FOAM_REACH.y * 0.98 ? 1 : 2;
	vec2 suds = textureLod(uSuds, vec3(flatly / FOAM_REACH[ring] * 0.5 + 0.5, float(ring)), 0.0).xy;
	suds *= 1.0 - smoothstep(FOAM_REACH.z * 0.8, FOAM_REACH.z, away);
	suds.x = max(suds.x, smoothstep(30.0, 90.0, reach) * (1.0 - smoothstep(0.12, 0.42, 1.0 + uChop * (broad.z + middle.z) + 0.4 * surge.z)));

	float rough = sqrt(lost);
	vec3 bounce = reflect(way, normalize(vec3(-slope.x - way.x * rough * 0.5, 1.0, -slope.y - way.z * rough * 0.5)));
	float clearing = smoothstep(-0.24, 0.28, bounce.y);
	bounce.y = abs(bounce.y) + rough * 0.2;
	float mirror = 0.02 + 0.98 * pow(1.0 - seen, 5.0 * exp(-2.69 * rough)) / (1.0 + 22.7 * lost / sqrt(rough));

	vec3 halfway = normalize(uSun.xyz - way);
	vec2 off = -halfway.xz / halfway.y - slope;
	float glint = exp(-0.5 * dot(off, off) / lost) / (TAU * lost);
	float facet = halfway.y * halfway.y;
	float miss = 1.0 - dot(halfway, uSun.xyz);
	float sparkle = glint * (0.02 + 0.98 * miss * miss * miss * miss * miss) / (4.0 * facet * facet * max(seen, 0.08));

	float milky = min(0.8 + suds.y + 2.5 * suds.y * suds.y, 0.6 / max(uWater.r, max(uWater.g, uWater.b)));
	vec3 deep = dusk * (uWater * milky + uFoam * 0.05 * suds.y);
	float crown = smoothstep(0.7, 4.8, at.y) * smoothstep(-0.1, 0.3, rising);
	float thick = mix(place.w, min(place.w, 2.9), crown);
	float lip = smoothstep(0.8, 3.0, at.y) * exp(-0.6 * place.w);
	float ahead = max(dot(way, uSun.xyz), 0.0);
	float facing = max(smoothstep(-0.14, 0.24, dot(leaning, onward)), lip);
	vec3 through = 1.5 * facing * exp(soak * (0.4 - 0.32 * lip + 0.5 * thick) - 0.42 * thick - reach / (70.0 + 110.0 * crown)) * (pow(ahead, 3.0) + lip * (0.25 + 2.4 * pow(ahead, 40.0)));
	mirror *= 1.0 - 0.9 * smoothstep(0.0, 0.5, lip);
	vec3 body = deep + beam * through * clamp(0.75 - 1.6 * dot(middle.xy + small.xy, onwardIn), 0.2, 1.4);
	float hush = hushAt(gl_FragCoord.xy);
	vec3 light = mix(body, mix(deep, mirrored(normalize(bounce), log2(max(rough * mix(170.0, 90.0, smoothstep(10.0, 90.0, reach)), 1.0))), clearing), mirror) + beam * glitter(sparkle * (0.4 - 0.3 * hush), flatly, depth);

	float froth = max(suds.x, suds.y);
	if (froth > 0.05) {
		float distant = smoothstep(14.0, 90.0, reach);
		float finer = abs(2.0 * distant - 1.0);
		float fresh = smoothstep(0.15, 0.8, suds.x);
		float need = min(0.7 - 0.45 * sqrt(suds.y), 1.04 - mix(0.88, 0.92, distant) * suds.x);
		float holes = 0.9 * fresh - 0.5 * smoothstep(0.6, 1.0, suds.x);
		vec4 lace = textureGrad(uLace, flatly / 7.3, aside / 7.3, far / 7.3);
		if (0.62 * lace.x + 0.38 * mix(0.42, 1.0, finer) + holes * (0.6 * lace.w - 0.38) > need) {
			float scale = distant < 0.5 ? 2.3 : 31.0;
			vec4 other = textureGrad(uLace, vec2(flatly.y, -flatly.x) / scale + 0.37, vec2(aside.y, -aside.x) / scale, vec2(far.y, -far.x) / scale);
			float heaps = 0.6 * lace.w + 0.4 * other.w;
			float raised = 0.62 * lace.x + 0.38 * mix(0.42, other.x, finer) + holes * (heaps - 0.78) - need;
			float cover = smoothstep(0.0, mix(0.2, mix(0.6, 0.3, fresh), distant), raised) * smoothstep(0.05, 0.14, froth);
			vec2 relief = (lace.yz - 0.5) * mix(1.4, 2.5, fresh) + vec2(0.5 - other.z, other.y - 0.5) * mix(0.8, 2.4 - 1.2 * distant, fresh);
			float close = 1.0 - smoothstep(9.0, 28.0, reach);
			if (close > 0.0) {
				vec4 bubbles = textureGrad(uLace, flatly / 0.61, aside / 0.61, far / 0.61);
				heaps += 0.55 * close * (bubbles.w - 0.76);
				relief += close * (bubbles.yz - 0.5) * 1.7;
			}
			vec3 lump = normalize(vec3(-slope.x - relief.x, 1.0, -slope.y - relief.y));
			float tips = smoothstep(0.64, 0.98, heaps);
			float open = mix(clamp(0.35 + 1.1 * raised, 0.35, 1.0), 0.32 + 0.95 * tips, fresh);
			float toward = 0.5 + 0.5 * dot(lump, normalize(vec3(uSun.x, 0.6, uSun.z)));
			float glow = 0.2 * exp(-5.0 * max(raised, 0.0)) + 1.6 * exp(-1.1 * place.w) * tips * tips;
			vec3 lit = uFoam * (dusk * open * (0.9 + 2.4 * toward * toward) + beam * (0.42 * max(dot(lump, uSun.xyz) + 0.04, 0.0) + glow * ahead * ahead));
			light = mix(light, lit, cover * mix(0.62 + 0.3 * lace.x, 0.94, fresh) * (1.0 - hush));
		}
	}
	light *= 1.0 - 0.45 * hush;
	float haze = 1.0 - exp(-reach * stretch / 5200.0);
	return mix(light, air, haze);
}
`;

export const WATER_FRAGMENT = `${WATER}
void main() {
	vec4 place = texelFetch(uPlaces, ivec2(gl_FragCoord.xy), 0);
	float climb = abs(dFdy(place.z));
	if (place.z <= 0.0) discard;
	color = vec4(develop(water(ray, place, climb)), 1.0);
}`;

const BEYOND = `
bool isBeyond(float near, float other) {
	return other <= 0.0 || other > near * 1.1 + 0.5;
}
`;

export const CREST_VERTEX = `${HEAD}${BLOCK}
void main() {
	gl_Position = vec4(float(gl_VertexID >> 1) * 2.0 - 1.0, (gl_VertexID & 1) == 0 ? -1.0 : waterline().y, 0.0, 1.0);
}`;

export const CREST_FRAGMENT = `${HEAD}${BEYOND}
uniform sampler2D uPlaces;
out vec4 color;
void main() {
	ivec2 spot = ivec2(gl_FragCoord.xy);
	float under = texelFetch(uPlaces, ivec2(spot.x, max(spot.y - 1, 0)), 0).z;
	float over = texelFetch(uPlaces, spot, 0).z;
	if (under <= 0.0 || !isBeyond(under, over) || (under > 400.0 && over > 0.0)) discard;
	color = vec4(0.0);
}`;

export const SEAM_FRAGMENT = `${WATER}${BEYOND}
uniform int uKeepLoops;

const int FARTHEST = 8;
const float EDGE = ${float(MESH.far)};

vec4 placeAt(ivec2 at) {
	return texelFetch(uPlaces, clamp(at, ivec2(0), textureSize(uPlaces, 0) - 1), 0);
}

vec2 followCrest(ivec2 from, int side, float near) {
	for (int i = 1; i <= FARTHEST * uKeepLoops; i++) {
		ivec2 at = from + ivec2(i * side, 0);
		if (isBeyond(near, placeAt(at).z)) return vec2(float(i) - 0.5, -0.5);
		if (!isBeyond(near, placeAt(at + ivec2(0, 1)).z)) return vec2(float(i) - 0.5, 0.5);
	}
	return vec2(float(FARTHEST) + 0.5, 0.0);
}

float crestHeight(ivec2 top, float near) {
	vec2 left = followCrest(top, -1, near);
	vec2 right = followCrest(top, 1, near);
	float middle = 0.5 * (right.x - left.x);
	return (middle > 0.0 ? left.y : right.y) * abs(middle) / (0.5 * (left.x + right.x));
}

void main() {
	ivec2 top = ivec2(gl_FragCoord.xy) - ivec2(0, 1);
	vec4 under = placeAt(top);
	float climb = abs(dFdy(under.z));
	float horizon = 1.0 - (ray.y + uEye.y / EDGE) / uPixel;
	float share = under.z > 400.0 && abs(horizon - 0.5) < 1.5 ? clamp(horizon, 0.0, 1.0) : 0.5 + crestHeight(top, under.z);
	color = vec4(develop(water(ray - vec3(0.0, uPixel, 0.0), under, climb)) * share, share);
}`;

const LUCK = `
vec4 luck(uint first, uint second) {
	uvec4 v = uvec4(first, second, first ^ 7919u, second ^ 104729u) * 1664525u + 1013904223u;
	v.x += v.y * v.w;
	v.y += v.z * v.x;
	v.z += v.x * v.y;
	v.w += v.y * v.z;
	v ^= v >> 16u;
	v.x += v.y * v.w;
	v.y += v.z * v.x;
	v.z += v.x * v.y;
	v.w += v.y * v.z;
	return vec4(v >> 8u) / 16777216.0;
}
`;

export const SPRAY_VERTEX = `${HEAD}${BLOCK}${LIFT}${LUCK}
uniform sampler2DArray uSuds;
uniform sampler2D uMirror;
uniform sampler2D uLace;
out vec4 spot;
out vec4 light;
out vec2 grain;

const ivec3 VEIL = ivec3(${VEIL.columns}, ${VEIL.rows}, ${VEIL.layers});
const int NEAR = ${SPRAY.near};
const int FAR = NEAR + ${SPRAY.far};
const int THROWN = FAR + ${SPRAY.splash};

vec2 around(vec2 lot, vec2 middle, float field) {
	return (lot + round(middle / field - lot)) * field;
}

vec3 breakingBeside(vec2 rest, bool close) {
	float reach = close ? FOAM_REACH.x : FOAM_REACH.y;
	vec3 sum = vec3(0.0);
	for (int i = 0; i < 7; i++) {
		vec2 at = rest + DOWNWAVE * (float(i) - 3.0) * (close ? 1.0 : 2.2);
		float fresh = max(textureLod(uSuds, vec3(at / reach * 0.5 + 0.5, close ? 0.0 : 1.0), 0.0).x - 0.5, 0.0);
		sum += vec3(at, 1.0) * fresh;
	}
	return vec3(sum.xy / max(sum.z, 0.0001), smoothstep(0.1, 0.9, sum.z));
}

void main() {
	int id = gl_InstanceID;
	bool isVeil = id >= THROWN;
	vec2 corner = vec2(gl_VertexID & 1, gl_VertexID >> 1);
	vec3 from;
	vec2 aside = vec2(0.0);
	float share;
	if (isVeil) {
		id -= THROWN;
		vec4 front = uFront;
		vec2 side = vec2(front.y, -front.x);
		int row = id / VEIL.x;
		float layer = float(row / VEIL.y);
		vec2 cell = (vec2(id % VEIL.x, row % VEIL.y) + corner) / vec2(VEIL.xy);
		float ahead = front.z / min(dot(uAhead.xz, front.xy), -0.2);
		float across = dot(uAhead.xz * ahead, side) + (cell.x * 2.0 - 1.0) * (1.1 * uSpan.x * abs(ahead) + 8.0);
		float age = cell.y;
		float thrown = uClock * ${float(LAP)} - age * 1.2 + layer * 40.0;
		vec2 rest = front.xy * (front.z + 0.7 - 1.3 * layer) + side * across;
		float wide = (across - uFrontShape.z) * uFrontShape.w;
		float gust = textureLod(uLace, vec2(across / 47.0, thrown * 0.05), 5.0).w + 0.3 * (textureLod(uLace, vec2(across / 9.0, thrown * 0.125), 5.0).w - 0.75);
		float white = textureLod(uSuds, vec3(rest / FOAM_REACH.y * 0.5 + 0.5, 1.0), 0.0).x;
		share = smoothstep(1.4, 4.4, front.w) * exp(-wide * wide) * smoothstep(0.72, 0.92, gust + 0.1 * white) * smoothstep(0.0, 0.05, age) * (1.0 - age);
		from = vec3(rest.x, 0.0, rest.y) + lift(rest, 0.4) - uEye;
		from += vec3(WIND.x - 12.0 * front.x, 0.0, WIND.y - 12.0 * front.y) * age * age * 0.6;
		from.y += age * (2.0 - age) * 6.0 * max(gust + 0.1 * white - 0.55, 0.05);
		grain = vec2(across - 5.0 * age * age, thrown * 5.0);
		corner = vec2(0.0, age);
	} else if (id >= FAR) {
		vec4 ring = uRings[(id - FAR) / ${SPLASH}];
		float scale = scaleOf(ring);
		float seconds = (ring.z / scale - ${float(RING.start)}) / ${float(RING.swift)};
		vec4 lot = luck(uint(id), floatBitsToUint(ring.x));
		float wide = 0.5 + 2.6 * lot.y;
		vec3 thrown = sqrt(scale) * vec3(cos(TAU * lot.x) * wide, 2.6 + 5.0 * lot.z * lot.z + 1.4 * lot.y, sin(TAU * lot.x) * wide);
		from = vec3(ring.x, 0.0, ring.y) + (ring.w > 0.0 ? swell(ring.xy, 0.4) : vec3(0.0)) + (thrown - vec3(0.0, 4.9 * seconds, 0.0)) * seconds - uEye;
		thrown.y -= 9.8 * seconds;
		vec2 along = vec2(dot(thrown.xz, rightOf(uAhead.xz)), thrown.y);
		along /= max(length(along), 0.001);
		vec2 size = scale * (0.16 + 0.4 * lot.w) * (0.6 + 1.2 * seconds) * vec2(1.8, 0.7);
		corner = corner * 2.0 - 1.0;
		aside = mat2(along, rightOf(along)) * (size * corner);
		share = ring.w > 0.0 ? 0.62 * smoothstep(-0.02, 0.03, seconds) * (1.0 - smoothstep(0.2, 1.0, seconds / (0.8 + 0.7 * lot.z))) : 0.0;
		grain = corner * size * vec2(0.5, 1.4) + lot.zw * 50.0;
	} else {
		vec4 lot = luck(uint(id), 5u);
		float laps = 300.0 + floor(lot.x * 180.0);
		float life = uClock * laps + lot.y;
		float age = fract(life);
		float seconds = age * ${float(LAP)} / laps;
		lot = luck(uint(id), uint(life) % uint(laps) + 9u);
		bool close = id < NEAR;
		float field = close ? 34.0 : 120.0;
		vec3 breaking = breakingBeside(around(lot.xy, uAhead.xz * field * 0.52, field), close);
		vec3 blown = vec3(0.5 * WIND.x, 1.2 + 2.6 * lot.w * lot.w - 4.4 * seconds, WIND.y - 5.0);
		from = vec3(breaking.x, 0.0, breaking.y) + (breaking.z > 0.0 ? lift(breaking.xy, 0.4) : vec3(0.0)) + blown * seconds - uEye;
		vec2 along = vec2(dot(blown.xz, rightOf(uAhead.xz)), blown.y - 4.4 * seconds);
		along /= max(length(along), 0.001);
		vec2 size = (close ? 0.3 : 0.9) * (0.5 + 0.8 * lot.z) * (0.4 + 0.9 * age) * vec2(1.6, 0.6);
		corner = corner * 2.0 - 1.0;
		aside = mat2(along, rightOf(along)) * (size * corner);
		share = breaking.z * smoothstep(9.0, 15.0, distance(breaking.xy, uAfloat.xz)) * 0.5 * smoothstep(0.0, 0.08, age) * pow(1.0 - age, 3.0);
		grain = corner * size * vec2(0.6, 1.8) + lot.zw * 50.0;
	}
	float depth = dot(from, uAhead);
	float facing = max(dot(normalize(from), uSun.xyz), 0.0);
	vec3 dusk = textureLod(uMirror, vec2(0.5, 0.42), 6.0).rgb;
	share *= smoothstep(2.0, 7.0, depth);
	light = vec4(uFoam * (isVeil ? dusk * 0.5 + uBeam * (0.06 + 0.4 * pow(facing, 6.0) + 1.1 * pow(facing, 30.0)) : dusk * 1.3 + uBeam * (0.05 + 0.2 * pow(facing, 6.0))), max(share - 0.03, 0.0));
	spot = vec4(corner, depth, isVeil ? 1.0 : 0.0);
	gl_Position = share > 0.0 || isVeil ? vec4(onScreen(lensOf(from, depth) + aside), 0.0, depth) : vec4(2.0, 2.0, 2.0, 1.0);
}`;

export const SPRAY_FRAGMENT = `${HEAD}${BLOCK}${DEVELOP}${LUCK}
uniform sampler2D uPlaces;
uniform sampler2D uLace;
in vec4 spot;
in vec4 light;
in vec2 grain;
out vec4 color;

float openAt(ivec2 pixel) {
	float water = texelFetch(uPlaces, pixel, 0).z;
	return water > 0.0 ? smoothstep(-0.3, 0.8, water - spot.z) : 1.0;
}

float drops(vec2 at, float dense) {
	ivec2 cell = ivec2(floor(at));
	vec4 lot = luck(uint(cell.x), uint(cell.y));
	float wide = 0.11 + 0.24 * lot.z * lot.z * lot.z;
	return step(1.0 - dense, lot.w) * (1.0 - smoothstep(wide * 0.5, wide * 1.5, length(fract(at) - 0.3 - 0.4 * lot.xy)));
}

void main() {
	if (light.a <= 0.0) discard;
	ivec2 pixel = ivec2(gl_FragCoord.xy);
	float open = 0.5 * (openAt(pixel) + openAt(pixel - ivec2(0, 1)));
	float inside = max(1.0 - dot(spot.xy, spot.xy), 0.0);
	float share = light.a * inside * open * (1.0 - 0.85 * hushAt(gl_FragCoord.xy));
	float cell = exp2(ceil(log2(max(3.0 * uPixel * spot.z, 0.02))));
	float torn = mix(1.0, texture(uLace, grain * vec2(0.23, 0.05)).w, spot.w);
	float mist = spot.w * smoothstep(0.0, 0.4, torn + 0.45 * texture(uLace, grain.yx * vec2(0.07, 0.61)).w - 1.3 + 0.6 * share);
	float wet = drops(grain / cell, 0.55 * share * smoothstep(0.65, 0.95, torn)) + drops(mat2(0.8, 0.6, -0.6, 0.8) * grain / (cell * 1.6), 0.3 * share);
	color = vec4(develop(light.rgb * (1.0 + 1.5 * wet)), 0.5) * min(0.8 * mist * share + wet * min(share * 3.0, 0.9), 1.0);
}`;
