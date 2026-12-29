export const PUFF = 96;
export const DOME = { width: 4096, height: 768 };
export const SKETCH = 4;
export const CLOUD_BASE = 640;
export const MIRROR = 256;
export const EMBER = [1.6, 1.4, 1.6];
export const REDDENING = [0.2, 0.16, 0.24];

const HOME = -0.2;
const FINEST = { around: 0.5, up: 0.42 };

const float = (value: number) => (Number.isInteger(value) ? value.toFixed(1) : String(value));

export const WEATHER = ["sunward", "wind", "deck", "band", "upper", "dawn"] as const;

const WEATHER_BLOCK = `
layout(std140) uniform Weather {
	vec4 uSunward;
	vec4 uWind;
	vec4 uDeck;
	vec4 uBand;
	vec4 uUpper;
	vec4 uDawn;
};
`;

export const DOME_MAP = `
const vec2 FINEST = vec2(${float(FINEST.around)}, ${float(FINEST.up)});
const vec2 QUARTER = vec2(3.14159265, 1.57079633);

vec2 turnOf(vec3 way) {
	return vec2(mod(atan(way.x, -way.z) - ${float(HOME)} + QUARTER.x, 2.0 * QUARTER.x) - QUARTER.x, asin(clamp(way.y, 0.0, 1.0))) / QUARTER;
}

vec2 farness(vec2 at) {
	at *= at;
	return vec2(at.x, at.y * at.y);
}

vec2 crowd(vec2 turn) {
	vec2 goal = abs(turn);
	vec2 at = min(goal / FINEST, 1.0);
	for (int i = 0; i < 5; i++) {
		vec2 far = farness(at);
		at -= (at * mix(FINEST, vec2(1.0), far) - goal) / (FINEST + vec2(3.0, 5.0) * (1.0 - FINEST) * far);
	}
	return at * sign(turn);
}

vec2 domeAt(vec3 way) {
	vec2 spot = crowd(turnOf(way));
	return vec2(spot.x * 0.5 + 0.5, spot.y);
}

vec3 wayTo(vec2 spot) {
	vec2 at = vec2(spot.x * 2.0 - 1.0, spot.y);
	vec2 turn = at * mix(FINEST, vec2(1.0), farness(at)) * QUARTER + vec2(${float(HOME)}, 0.0);
	return vec3(sin(turn.x) * cos(turn.y), sin(turn.y), -cos(turn.x) * cos(turn.y));
}

vec3 lightOf(vec3 kept) {
	return -log(1.0 - min(kept * kept, 0.998));
}
`;

export const PUFFS = `#version 300 es
precision highp float;
precision highp int;
uniform float uSlice;
uniform int uKeepLoops;
out vec4 color;

vec3 scatter(ivec3 cell, int period) {
	uvec3 v = uvec3((cell + period * 4) % period) * 1664525u + 1013904223u;
	v.x += v.y * v.z;
	v.y += v.z * v.x;
	v.z += v.x * v.y;
	v ^= v >> 16u;
	v.x += v.y * v.z;
	v.y += v.z * v.x;
	v.z += v.x * v.y;
	return vec3(v >> 8u) / 16777216.0;
}

float lump(vec3 at, int period) {
	at *= float(period);
	ivec3 cell = ivec3(floor(at));
	vec3 part = at - vec3(cell);
	float nearest = 1.0;
	for (int i = 0; i < 27 * uKeepLoops; i++) {
		ivec3 next = ivec3(i % 3, (i / 3) % 3, i / 9) - 1;
		vec3 away = vec3(next) + scatter(cell + next, period) - part;
		nearest = min(nearest, dot(away, away));
	}
	return 1.0 - sqrt(nearest);
}

float lumps(vec3 at, int period) {
	float sum = 0.0;
	float weight = 0.571;
	for (int i = 0; i < 3 * uKeepLoops; i++) {
		sum += weight * lump(at, period);
		period *= 2;
		weight *= 0.5;
	}
	return sum;
}

float wave(vec3 at, int period) {
	at *= float(period);
	ivec3 cell = ivec3(floor(at));
	vec3 part = at - vec3(cell);
	vec3 ease = part * part * part * (part * (part * 6.0 - 15.0) + 10.0);
	float sum = 0.0;
	for (int i = 0; i < 8 * uKeepLoops; i++) {
		ivec3 corner = ivec3(i & 1, (i >> 1) & 1, i >> 2);
		vec3 share = mix(1.0 - ease, ease, vec3(corner));
		sum += share.x * share.y * share.z * dot(scatter(cell + corner, period) * 2.0 - 1.0, part - vec3(corner));
	}
	return sum;
}

float waves(vec3 at, int period) {
	float sum = 0.0;
	float weight = 0.62;
	for (int i = 0; i < 3 * uKeepLoops; i++) {
		sum += weight * wave(at, period);
		period *= 2;
		weight *= 0.5;
	}
	return sum;
}

void main() {
	vec3 at = vec3(gl_FragCoord.xy / ${float(PUFF)}, uSlice);
	float soft = 0.5 + waves(at, 4);
	float heaps = lumps(at, 5);
	float body = clamp((soft - heaps + 1.0) / (2.0 - heaps), 0.0, 1.0);
	color = vec4(body, heaps, lumps(at, 9), soft);
}`;

export const SKY = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler3D;
uniform sampler3D uPuffs;
uniform float uGrain;
uniform int uKeepLoops;
out vec4 color;
${WEATHER_BLOCK}${DOME_MAP}
const float BASE = ${float(CLOUD_BASE)};
const float TOP = 1240.0;
const float SIGMA = 0.07;

float remap(float value, float low, float high) {
	return clamp((value - low) / (high - low), 0.0, 1.0);
}

vec2 besideSun(vec3 way) {
	vec3 side = normalize(vec3(-uSunward.z, 0.0, uSunward.x));
	return vec2(dot(way, side), dot(way, cross(side, uSunward.xyz)));
}

float carve(vec3 way, float ragged) {
	float off = length(besideSun(way) / vec2(0.2, 0.07)) * ragged;
	return dot(way, uSunward.xyz) > 0.0 ? mix(0.1, 1.0, smoothstep(0.5, 1.45, off)) : 1.0;
}

float coverAt(vec2 at) {
	vec2 blown = at + uWind.xy;
	vec4 wide = textureLod(uPuffs, vec3(blown / 23100.0, 0.31), 0.0);
	vec4 near = textureLod(uPuffs, vec3(blown.yx / 7700.0, 0.77), 0.0);
	float shore = 1.0 - smoothstep(0.75, 1.15, length(at) / uWind.w + 0.73 * (wide.w - 0.5) + 0.42 * (near.w - 0.5));
	return clamp(uWind.z + 1.3 * (wide.w - 0.5) + 0.8 * (near.w - 0.5) + 0.7 * (near.y - 0.5), 0.0, 1.0) * shore;
}

vec3 blownTo(vec3 p) {
	return vec3(p.x + uWind.x, p.z + uWind.y, p.y);
}

vec4 heapAt(vec3 p) {
	return textureLod(uPuffs, blownTo(p) / vec3(3300.0, 3300.0, 2400.0), 0.0);
}

float layerOf(vec4 heap, float height, float cover) {
	float high = (height + 300.0 * (heap.y - 0.55) - BASE) / (TOP - BASE);
	return remap(heap.x, 1.0 - cover, 1.42 - cover) * smoothstep(0.0, 0.22, high) * (1.0 - smoothstep(0.3 + 0.4 * cover, 0.55 + 0.5 * cover, high));
}

float roughDensity(vec4 heap, float height, float cover) {
	return clamp((layerOf(heap, height, cover) - 0.2) * 2.6, 0.0, 1.0);
}

float densityAt(vec3 p, vec4 heap, float cover) {
	vec4 knots = textureLod(uPuffs, blownTo(p) / vec3(924.0, 924.0, 1200.0), 0.0);
	float dense = layerOf(heap, p.y + 150.0 * (knots.y - 0.5), cover);
	if (dense <= 0.0 || dense > 0.8) return dense;
	float curls = 0.35 * knots.z + 0.65 * textureLod(uPuffs, blownTo(p) / vec3(330.0, 330.0, 300.0), 0.0).z;
	float worn = smoothstep(0.2, 0.75, mix(curls, 1.0 - curls, smoothstep(BASE + 60.0, BASE + 240.0, p.y)));
	return clamp((dense - 0.85 * worn * (1.0 - dense)) * 1.8, 0.0, 1.0);
}

float lobe(float facing, float g) {
	return (1.0 - g * g) / pow(1.0 + g * g - 2.0 * g * facing, 1.5);
}

float opposite(float facing) {
	return 1.0 - smoothstep(-0.8, 0.2, facing);
}

vec3 clearSky(vec3 way) {
	float away = acos(clamp(dot(way, uSunward.xyz), -1.0, 1.0));
	float along = length(vec2(atan(way.x, -way.z), asin(way.y) - asin(uSunward.y)) * vec2(0.6, 1.3));
	vec3 ember = pow(uDawn.rgb, vec3(${EMBER.join(", ")}));
	vec3 light = mix(uBand.rgb, uUpper.rgb, 1.0 - exp(-max(way.y, 0.0) * 7.0));
	light = mix(light, ember * light.g * 1.25, 0.78 * exp(-along / vec3(${REDDENING.join(", ")})));
	light = mix(light, light * 0.7 + uDawn.rgb * 0.2 * exp(-9.0 * way.y), opposite(dot(way, uSunward.xyz)));
	return light + ember * (0.2 * exp(-along / 0.4) + 1.1 * exp(-along / 0.15)) + uDawn.rgb * 1.8 * exp(-away / 0.035);
}

float shadeToward(vec3 p) {
	vec3 lamp = normalize(vec3(uSunward.x, 0.3 * uSunward.y, uSunward.z));
	float shade = 0.0;
	float gone = 0.0;
	float step = 26.0;
	for (int k = 0; k < 6 * uKeepLoops; k++) {
		vec3 q = p + lamp * (gone + step * 0.6);
		float cover = coverAt(q.xz) * carve(normalize(q), 1.1);
		vec4 heap = heapAt(q);
		shade += step * (k < 3 ? densityAt(q, heap, cover) : roughDensity(heap, q.y, cover));
		gone += step;
		step *= 1.9;
	}
	return shade;
}

float roofOver(vec3 p, float cover) {
	vec3 near = p + vec3(0.0, 110.0, 0.0);
	vec3 high = p + vec3(0.0, 320.0, 0.0);
	return 200.0 * roughDensity(heapAt(near), near.y, cover) + 250.0 * roughDensity(heapAt(high), high.y, cover);
}

vec3 lightIn(vec3 p, vec4 heap, float cover, float facing) {
	float shade = shadeToward(p) * SIGMA;
	float sunny = exp(-shade) * lobe(facing, 0.7) * 0.5 + 0.42 * exp(-0.42 * shade) * lobe(facing, 0.42) + 0.18 * exp(-0.18 * shade) * lobe(facing, 0.2);
	sunny *= mix(0.3, 1.3, smoothstep(0.8, 0.985, facing));
	float crease = mix(0.35, 1.45, smoothstep(0.35, 0.8, heap.z));
	float dim = crease / (1.0 + 0.24 * SIGMA * roofOver(p, cover));
	float hanging = 1.0 - smoothstep(BASE - 190.0, BASE + 90.0, p.y);
	vec3 tint = mix(uDeck.rgb / max(max(uDeck.r, uDeck.g), uDeck.b), vec3(1.0), min(dim * dim, 1.0));
	float solid = smoothstep(0.1, 0.5, layerOf(heap, p.y, cover));
	vec3 frontLit = mix(uDawn.rgb, uUpper.rgb, 0.4) * 1.3 * dim * dim * exp(-0.6 * shade) * opposite(facing) * solid;
	return frontLit + uDawn.rgb * 0.2 * sunny + uUpper.rgb * tint * (uDeck.a * crease + 0.17 * dim * dim) + uDawn.rgb * uUpper.g * 0.06 * dim * dim + uBand.rgb * tint * 0.16 * hanging;
}

float shaftsAt(vec3 way) {
	vec2 off = besideSun(way);
	float away = length(off);
	vec2 turn = off / max(away, 0.001);
	float streaks = 0.6 * textureLod(uPuffs, vec3(turn * 0.31 + 0.4, 0.13), 0.0).w + 0.4 * textureLod(uPuffs, vec3(turn * 0.97 + 0.2, 0.61), 0.0).w;
	return dot(way, uSunward.xyz) > 0.0 ? smoothstep(0.42, 0.7, streaks) * smoothstep(0.03, 0.15, away) * exp(-away / 0.24) * (0.7 - 0.5 * turn.y) : 0.0;
}

void main() {
	vec3 way = wayTo(gl_FragCoord.xy * uGrain / vec2(${float(DOME.width)}, ${float(DOME.height)}));
	float facing = dot(way, uSunward.xyz);
	float from = (BASE - 170.0) / max(way.y, 0.012);
	float to = min(TOP / max(way.y, 0.012), 1.5 * uWind.w);
	vec2 around = besideSun(way);
	float ragged = 0.45 + 0.8 * textureLod(uPuffs, vec3(around * vec2(1.6, 3.0), 0.43), 0.0).w + 0.5 * textureLod(uPuffs, vec3(around * vec2(5.0, 9.0), 0.17), 0.0).w;
	float open = carve(way, ragged);
	float jitter = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
	float coarse = clamp((to - from) / 40.0, 24.0, 110.0);
	float stride = coarse;
	float reach = from + (0.8 + 0.2 * jitter) * stride;
	bool searching = true;
	float edge = 0.0;
	vec3 light = vec3(0.0);
	vec3 lit = vec3(0.0);
	float owed = 0.0;
	float through = 1.0;
	float before = 0.0;
	float mean = 0.0;
	for (int i = 0; i < 300 * uKeepLoops; i++, reach += stride) {
		if (through < 0.01 || reach > to) break;
		float fine = 8.0 + 0.001 * reach;
		vec3 p = way * reach;
		float cover = coverAt(p.xz) * open;
		vec4 heap = heapAt(p);
		bool isNear = cover > 0.02 && layerOf(heap, p.y + 60.0, min(cover + 0.08, 1.0)) > 0.0;
		if (!isNear && reach > edge) {
			searching = true;
			stride = coarse;
			before = 0.0;
			continue;
		}
		if (searching) {
			searching = false;
			edge = reach;
			reach -= stride;
			stride = fine;
			continue;
		}
		float dense = densityAt(p, heap, cover);
		float thick = 0.5 * (dense + before);
		before = dense;
		stride = fine * mix(1.0, 2.0, dense);
		float kept = exp(-thick * SIGMA * stride);
		float caught = through * (1.0 - kept);
		mean += caught * reach;
		owed += caught;
		through *= kept;
		if (owed < 0.05) continue;
		lit = lightIn(p, heap, cover, facing);
		light += owed * lit;
		owed = 0.0;
	}
	light += owed * lit;
	vec3 behind = clearSky(way);
	float body = 1.0 - through;
	float haze = body > 0.0 ? 1.0 - exp(-mean / body / 24000.0) : 0.0;
	light = mix(light, mix(uBand.rgb, behind, 0.3) * body, haze * haze);
	light += uDawn.rgb * shaftsAt(way) * uDawn.a * (0.25 + 0.75 * body) + through * behind;
	bvec3 sound = greaterThanEqual(light, vec3(0.0));
	color = vec4(all(sound) ? sqrt(1.0 - exp(-light)) : vec3(0.0), through + (jitter - 0.5) / 3.0);
}`;

export const MIRROR_PASS = `#version 300 es
precision highp float;
uniform sampler2D uDome;
uniform sampler2D uNextDome;
uniform float uFade;
out vec4 color;
${DOME_MAP}
void main() {
	vec2 at = gl_FragCoord.xy / ${float(MIRROR)} * 2.0 - 1.0;
	float square = dot(at, at);
	vec3 way = vec3(2.0 * at.x, max(1.0 - square, 0.0), 2.0 * at.y) / (1.0 + square);
	vec2 spot = domeAt(normalize(way));
	vec3 sum = vec3(0.0);
	for (int i = 0; i < 9; i++) {
		vec2 off = spot + vec2(i % 3 - 1, i / 3 - 1) * vec2(0.004, 0.008);
		sum += min(lightOf(mix(textureLod(uDome, off, 0.0).rgb, textureLod(uNextDome, off, 0.0).rgb, uFade)), vec3(5.0));
	}
	color = vec4(sum / 9.0, 1.0);
}`;
