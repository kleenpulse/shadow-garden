export const HORIZON = 0.6;
export const FOCAL = 2.4;
export const EYE = 0.55;
export const SLAB = 0.52;
export const EXPOSURE = 1.2;
export const SKY_TOP = 0.62;
export const SUN_ASIDE = 0.28;

export const LAYER_SPAN = 6;
export const LAYER_STEPS = 2048;
export const RIDGE_STEPS = 3072;
export const RIDGE_REACH = 1.3;
export const RIDGE_TOP = 0.115;
export const SLAB_ROWS = 64;
export const SLAB_TABLE_ROWS = SLAB_ROWS * 2 - 1 + 2 * (Math.log2(SLAB_ROWS) + 1);
export const GRAIN_SIZE = 1024;
export const CLOUD_WIDTH = 2048;
export const CLOUD_HEIGHT = 512;
export const CLOUD_REACH = 1.45;
export const CLOUD_TOP = 0.56;
export const STONE_SPAN = 10.5;
export const WORDS_TO_JOINT = 0.075;

export const MIRROR_WIDTH = 1024;
export const MIRROR_HEIGHT = 512;
export const EVEN_LEVELS = { rows: 688, second: 520, fourth: 656 };
export const ODD_LEVELS = { rows: 352, third: 264, fifth: 336 };

export const GROUP = [
	{ aside: 0, away: 44, tall: 1.76, seed: 0.13, hem: 0.2, flare: 0.5, hair: 0, pose: 1 },
	{ aside: 0.028, away: 52, tall: 1.64, seed: 0.37, hem: 0.37, flare: 0.9, hair: 1, pose: 0 },
	{ aside: 0.0465, away: 45, tall: 1.7, seed: 0.61, hem: 0.14, flare: 0.25, hair: 3, pose: 2 },
	{ aside: 0.0575, away: 47, tall: 1.72, seed: 0.05, hem: 0.3, flare: 0.65, hair: 1, pose: 0 },
	{ aside: 0.091, away: 53, tall: 1.74, seed: 0.83, hem: 0.24, flare: 0.8, hair: 2, pose: 0 },
	{ aside: 0.117, away: 43, tall: 1.84, seed: 0.29, hem: 0.12, flare: 1, hair: 0, pose: 3 },
	{ aside: 0.149, away: 48, tall: 1.58, seed: 0.72, hem: 0.4, flare: 0.4, hair: 2, pose: 1 },
];
export const WAVES = 3;
export const FARTHEST = 58;

export const VERTEX = `#version 300 es
void main() {
	vec2 corner = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
	gl_Position = vec4(corner * 2.0 - 1.0, 0.0, 1.0);
}`;

const HEAD = `#version 300 es
precision highp float;
precision highp int;
`;

const FRAME = `
layout(std140) uniform Frame {
	vec3 sunLight;
	float glow;
	vec3 farRidge;
	float mirage;
	vec3 nearRidge;
	float wetness;
	vec3 sun;
	float dryness;
	vec3 ink;
	float focal;
	vec3 shade;
	float lift;
	vec3 stone;
	float density;
	vec3 joint;
	float start;
	vec3 sunFoot;
	float sunGain;
	vec2 size;
	vec2 span;
	vec2 ahead;
	vec2 roll;
	vec4 wordsBox;
	vec4 quiet;
	float drift;
	float wind;
	float stride;
	float shown;
	vec2 slabAt;
	vec2 stoneAt;
	vec4 warm;
	vec4 waves[${WAVES}];
	vec3 mist;
	float room;
} frame;
`;
export const FRAME_FLOATS = (17 + WAVES) * 4;

const TONE = `
vec3 developed(vec3 light) {
	return pow(1.0 - exp(-light * ${EXPOSURE.toFixed(2)}), vec3(1.0 / 2.2));
}
`;

const SKY = `
uniform sampler2D uAir;
uniform sampler2D uLayers;
uniform sampler2D uRidges;
uniform sampler2D uStone;
uniform sampler2D uClouds;

vec4 layerAt(float v, float px) {
	float place = (v - frame.drift) / ${LAYER_SPAN.toFixed(1)};
	return textureLod(uLayers, vec2(place, 0.5), log2(max(px * ${(LAYER_STEPS / LAYER_SPAN).toFixed(1)}, 1.0)));
}

float trueHeight(float v, vec4 layer) {
	float low = 1.0 - smoothstep(-1.0, 0.25, v);
	float high = smoothstep(0.55, 1.1, v);
	float bend = (1.2 + 5.7 * low * sqrt(low) + 1.4 * high) * layer.r + (0.4 + 3.6 * low * low) * layer.g;
	return v * (1.0 + 0.08 * frame.mirage) + frame.mirage * (layer.b - bend);
}

vec3 throughDisc(vec3 behind, vec2 at, vec4 layer, float px) {
	if (abs(at.x) > 1.05 || abs(at.y) > 1.6) return behind;
	float height = trueHeight(at.y, layer);
	float above = trueHeight(at.y + px, layerAt(at.y + px, px));
	float inside = 1.0 - height * height - at.x * at.x;
	vec2 slope = vec2(-2.0 * at.x, (height * height - above * above) / px);
	float thick = 1.0 - smoothstep(-1.05, 0.35, at.y);
	float soft = 0.9 + 0.02 / px * thick * thick;
	vec3 seen = height - vec3(0.0, 0.004, 0.006);
	vec3 within = 1.0 - seen * seen - at.x * at.x;
	vec3 cover = smoothstep(-soft, soft, within / (sqrt(dot(slope, slope) + 12.0 * abs(within)) * px));
	float depth = smoothstep(-1.05, 1.1, 0.6 * at.y + 0.4 * height);
	float limb = 1.0 - mix(0.62, 0.28, thick) * (1.0 - sqrt(max(inside, 0.0)));
	vec3 thickAir = pow(frame.sunFoot, vec3((1.0 - depth) * (1.0 - depth)));
	vec3 disc = frame.sunLight * thickAir * (1.0 + frame.sunGain * depth * depth) * limb;
	return behind * (1.0 - 0.55 * cover) + disc * cover;
}

float sideLight(float x) {
	return 0.8 + 0.2 * exp(-x * x * 2.0);
}

vec3 airAt(vec2 at, float side) {
	float dome = at.y + 0.075 * at.x * at.x * (1.0 - exp(-at.y * 14.0));
	return textureLod(uAir, vec2(dome / ${SKY_TOP.toFixed(2)}, 0.5), 0.0).rgb * side;
}

vec3 haloAt(vec2 at) {
	float away = length(vec2(at.x, at.y - frame.sun.y));
	return frame.sunLight * frame.glow * (0.42 * exp(-away * 8.0) + 0.07 * exp(-away * 2.6 - at.y * 3.5));
}

vec3 mistAt(float x, float side) {
	return frame.mist * side + haloAt(vec2(x, 0.0));
}

vec3 clouds(vec3 light, vec3 behind, vec2 at) {
	vec4 cloud = textureLod(uClouds, vec2((at.x * sign(frame.room) + frame.wind) / ${(CLOUD_REACH * 2).toFixed(2)} + 0.5, at.y / ${CLOUD_TOP.toFixed(2)}), 0.0);
	float away = length(vec2(at.x * 0.55, at.y - frame.sun.y));
	vec3 glow = frame.sunLight * (1.1 * exp(-away * 6.0) + 0.16 * exp(-away * 2.2));
	float low = cloud.r * smoothstep(0.03, 0.09, at.y) * (1.0 - smoothstep(0.22, 0.4, at.y));
	float high = cloud.b * smoothstep(0.12, 0.34, at.y);
	light = mix(light, mix(light * 0.62, behind, exp(-at.y * 8.5)) + glow * 0.3, low * 0.8);
	light += glow * cloud.g * low * 0.9;
	return light + (glow * 0.45 + frame.sunLight * 0.012) * high * (0.6 + 0.9 * cloud.a);
}

vec3 ridges(vec3 light, vec3 behind, float side, vec2 at, float px) {
	if (at.y > ${RIDGE_TOP.toFixed(3)}) return light;
	vec3 mist = mistAt(at.x, side);
	float fog = 0.88 * exp(-at.y * 26.0);
	float thinner = exp(-at.y * 3.6);
	float place = at.x / ${(RIDGE_REACH * 2).toFixed(2)} + 0.5;
	vec4 far = textureLod(uRidges, vec2(place, 0.25), 0.0);
	vec4 near = textureLod(uRidges, vec2(place, 0.75), 0.0);
	float tops[6] = float[6](far.x, far.y, far.z, far.w, near.x, near.y);
	for (int i = 0; i < 6; i++) {
		float depth = float(i) / 5.0;
		float cover = smoothstep(-0.8, 0.8, (tops[i] - at.y) / px);
		vec3 rock = mix(behind, mix(frame.farRidge, frame.nearRidge, depth), 0.24 + 0.46 * depth * sqrt(depth));
		light = mix(light, mix(rock, mist, fog), cover);
		fog *= thinner;
	}
	return light;
}

float mistBehindWords(float height) {
	vec2 corner = frame.wordsBox.xy + frame.wordsBox.zw;
	float past = frame.room > 0.0 ? corner.x - frame.sun.x : frame.sun.x - frame.wordsBox.x;
	return min(frame.ink.g, 0.9) * smoothstep(-frame.sun.z, 0.0, past) * (1.0 - smoothstep(-0.01, 0.08, height - corner.y));
}

vec3 skyAt(vec2 view, float px) {
	vec2 at = vec2(view.x - frame.sun.x, view.y);
	vec2 disc = vec2(at.x, at.y - frame.sun.y) / frame.sun.z;
	float grain = px / frame.sun.z;
	float hot = 1.0 - smoothstep(-1.0, 1.1, disc.y);
	if (abs(disc.x) < 1.2 && abs(disc.y) < 1.7)
		disc.y += (textureLod(uStone, vec2(disc.x * 0.14 + frame.drift, disc.y * 0.42 - frame.drift * 4.0), 1.8).a - 0.5) * (0.01 + 0.042 * hot * hot) * min(frame.mirage, 1.6);
	vec4 layer = layerAt(disc.y, grain);
	float side = sideLight(at.x);
	vec3 air = airAt(at, side);
	vec3 halo = haloAt(at);
	float layered = (layer.a - 0.5) * exp(-at.y * 5.0) * smoothstep(0.0, 0.05, at.y);
	vec3 light = air * (1.0 + layered * 0.5) + halo * (1.0 + layered * 0.6);
	vec3 behind = air + halo;
	light = clouds(throughDisc(light, disc, layer, grain), behind, at);
	if (frame.ink.g > 0.01) light = mix(light, textureLod(uAir, vec2(view.y / ${SKY_TOP.toFixed(2)}, 0.5), 0.0).rgb * 0.8, mistBehindWords(view.y));
	return ridges(light, behind, side, at, px);
}
`;

export const MIRROR = `${HEAD}${FRAME}${SKY}
uniform sampler2D uWords;
out vec4 color;
void main() {
	vec2 at = gl_FragCoord.xy / vec2(${MIRROR_WIDTH.toFixed(1)}, ${MIRROR_HEIGHT.toFixed(1)});
	vec2 view = vec2((at.x * 2.0 - 1.0) * frame.span.x, at.y * frame.span.y);
	vec3 light = skyAt(view, 2.0 * frame.span.x / ${MIRROR_WIDTH.toFixed(1)});
	vec2 word = (view - frame.wordsBox.xy) / frame.wordsBox.zw;
	if (word.x > 0.0 && word.x < 1.0 && word.y > 0.0 && word.y < 1.0)
		light = mix(light, frame.ink, textureLod(uWords, word, 0.0).a);
	color = vec4(min(light, vec3(60.0)), 1.0);
}`;

export const SOFTEN = `${HEAD}
uniform sampler2D uSource;
uniform vec3 uRows;
out vec4 color;
void main() {
	vec2 texel = 1.0 / vec2(textureSize(uSource, 0));
	float row = (gl_FragCoord.y - uRows.z) * 2.0;
	float aside = ${MIRROR_HEIGHT.toFixed(1)} * row / (uRows.x * uRows.x) * texel.x;
	float x = gl_FragCoord.x * texel.x;
	vec2 rows = (clamp(row + vec2(-0.75, 0.75), 0.5, uRows.x - 0.5) + uRows.y) * texel.y;
	vec4 sum = textureLod(uSource, vec2(x - aside, rows.x), 0.0) + textureLod(uSource, vec2(x + aside, rows.y), 0.0);
	if (uRows.z > 0.0) sum = 0.5 * (sum + textureLod(uSource, vec2(x + aside, rows.x), 0.0) + textureLod(uSource, vec2(x - aside, rows.y), 0.0));
	color = 0.5 * sum;
}`;

const NOISE = `
float roll(ivec2 cell, int period, uint seed) {
	uvec2 p = uvec2((cell % period + period) % period);
	uint h = p.x * 374761393u + p.y * 668265263u + seed * 2246822519u;
	h = (h ^ (h >> 13u)) * 1274126177u;
	h ^= h >> 16u;
	return float(h & 65535u) / 65535.0;
}

float field(vec2 at, int period, uint seed) {
	ivec2 cell = ivec2(floor(at));
	vec2 part = at - floor(at);
	part = part * part * part * (part * (part * 6.0 - 15.0) + 10.0);
	return mix(
		mix(roll(cell, period, seed), roll(cell + ivec2(1, 0), period, seed), part.x),
		mix(roll(cell + ivec2(0, 1), period, seed), roll(cell + ivec2(1, 1), period, seed), part.x),
		part.y);
}
`;

export const CLOUDS = `${HEAD}
out vec4 color;
${NOISE}
float torn(vec2 at, uint seed) {
	float sum = 0.0;
	float size = 0.5;
	for (int i = 0; i < 6; i++) {
		sum += field(at, 4096, seed + uint(i)) * size;
		size *= 0.52;
		at = at * 2.07 + 19.3;
	}
	return sum;
}

float bars(vec2 view) {
	float far = 1.0 / (view.y + 0.11);
	vec2 at = vec2(view.x * far * 0.5 + 40.0, far * 2.1);
	float bend = field(at * vec2(1.7, 0.9), 4096, 71u) - 0.5;
	return torn(at + vec2(0.0, bend * 0.55), 47u);
}

float cirrus(vec2 view) {
	float far = 1.0 / (view.y + 0.3);
	vec2 at = vec2(view.x * far, far * 1.4);
	at = vec2(at.x * 0.9 + at.y * 0.7, at.y * 2.6 - at.x * 0.75);
	float bend = field(at * 0.8, 4096, 33u) - 0.5;
	return torn(at * vec2(0.9, 2.4) + vec2(60.0 + bend, bend * 2.2), 59u);
}

void main() {
	vec2 view = gl_FragCoord.xy / vec2(${CLOUD_WIDTH.toFixed(1)}, ${CLOUD_HEIGHT.toFixed(1)});
	view = vec2((view.x * 2.0 - 1.0) * ${CLOUD_REACH.toFixed(2)}, view.y * ${CLOUD_TOP.toFixed(2)});
	vec2 sun = vec2(0.0, 0.17) - view;
	vec2 toward = normalize(sun * vec2(0.35, 1.0)) * vec2(0.03, 0.007);
	float low = bars(view);
	float high = cirrus(view);
	float cover = smoothstep(0.52, 0.64, low);
	float rim = clamp((low - bars(view + toward)) * 7.0, 0.0, 1.0);
	float veil = smoothstep(0.46, 0.78, high);
	float edge = clamp((high - cirrus(view + toward * 1.5)) * 6.0, 0.0, 1.0);
	color = vec4(cover, rim, veil, edge);
}`;

export const GRAIN = `${HEAD}
out vec4 color;
${NOISE}
float rough(vec2 at, int period, uint seed, int octaves, float keep) {
	float sum = 0.0;
	float size = 1.0;
	float total = 0.0;
	for (int i = 0; i < octaves; i++) {
		sum += field(at * float(period), period, seed + uint(i)) * size;
		total += size;
		size *= keep;
		period *= 2;
	}
	return sum / total;
}

void main() {
	float step = ${(1 / GRAIN_SIZE).toFixed(10)};
	vec2 at = gl_FragCoord.xy * step;
	float height = rough(at, 6, 11u, 6, 0.52);
	float pool = rough(at + 0.06 * height, 5, 41u, 5, 0.42);
	float speck = rough(at, 128, 77u, 3, 1.1);
	vec2 slope = vec2(dFdx(height), dFdy(height));
	color = vec4(0.5 + slope * 20.0, clamp((vec2(pool, speck) - 0.5) * vec2(2.2, 1.5) + 0.5, 0.0, 1.0));
}`;

export const SCENE = `${HEAD}${FRAME}${TONE}${SKY}
uniform sampler2D uMirrorEven;
uniform sampler2D uMirrorOdd;
uniform sampler2D uSlabs;
out vec4 color;

vec3 mirrored(vec2 view, float blur) {
	vec2 over = 1.0 / frame.span;
	float level = clamp(log2(blur * over.y * ${MIRROR_HEIGHT.toFixed(1)}) + 1.0, 0.0, 5.0);
	vec2 levels = vec2(min(floor((level + 1.0) * 0.5) * 2.0, 4.0), floor(level * 0.5) * 2.0 + 1.0);
	vec2 second = step(1.5, levels);
	vec2 third = step(3.5, levels);
	vec2 rows = vec2(${MIRROR_HEIGHT.toFixed(1)}, ${(MIRROR_HEIGHT / 2).toFixed(1)}) * (1.0 - 0.75 * second) * (1.0 - 0.75 * third);
	vec2 first = second * vec2(${EVEN_LEVELS.second.toFixed(1)}, ${ODD_LEVELS.third.toFixed(1)}) + third * vec2(${(EVEN_LEVELS.fourth - EVEN_LEVELS.second).toFixed(1)}, ${(ODD_LEVELS.fifth - ODD_LEVELS.third).toFixed(1)});
	vec2 row = (clamp(view.y * over.y * rows, vec2(0.5), rows - 0.5) + first) / vec2(${EVEN_LEVELS.rows.toFixed(1)}, ${ODD_LEVELS.rows.toFixed(1)});
	float x = view.x * over.x * 0.5 + 0.5;
	return mix(textureLod(uMirrorOdd, vec2(x, row.y), 0.0).rgb, textureLod(uMirrorEven, vec2(x, row.x), 0.0).rgb, abs(level - levels.y));
}

vec2 lineShare(vec2 at, vec2 width, vec2 over, vec2 halfLine) {
	vec2 from = at - 0.5 * width + halfLine;
	vec2 to = from + width;
	vec2 first = floor(from);
	vec2 last = floor(to);
	vec2 line = 2.0 * halfLine;
	return ((last - first) * line + min(to - last, line) - min(from - first, line)) * over;
}

vec4 slabRow(vec2 grid, vec2 over, float level) {
	float share = exp2(-level);
	float rows = ${SLAB_ROWS.toFixed(1)} * share;
	vec2 at = grid * vec2(1.0, share);
	vec2 joint = floor(at + 0.5);
	vec2 spot = joint + clamp((at - joint) * over * vec2(1.0, exp2(level)), -0.5, 0.5);
	return textureLod(uSlabs, vec2(spot.x / ${SLAB_ROWS.toFixed(1)}, (mod(spot.y, rows) + ${(SLAB_ROWS * 2 + 1).toFixed(1)} - 2.0 * rows + 2.0 * level) / ${SLAB_TABLE_ROWS.toFixed(1)}), 0.0);
}

vec4 slabUnder(vec2 grid, vec2 width, vec2 over) {
	if (width.y <= 1.0) return slabRow(grid, over, 0.0);
	float level = min(log2(width.y), 5.99);
	float fine = floor(level);
	return mix(slabRow(grid, over, fine), slabRow(grid, over, fine + 1.0), level - fine);
}

vec2 delays(vec2 line) {
	return fract(mod(line, ${SLAB_ROWS.toFixed(1)}) * vec2(0.6180339887, 0.7548776662));
}

vec2 wayFrom(vec2 source, vec2 spot, vec2 joint) {
	vec2 fromSpot = abs(spot - source);
	vec2 fromJoint = abs(joint - source);
	return vec2(fromJoint.x + fromSpot.y, fromSpot.x + fromJoint.y);
}

vec3 runningLight(vec2 spot, vec2 line, vec2 lamp, vec2 foot, float reach) {
	vec2 joint = (line - frame.slabAt) / frame.density;
	float hand = length(frame.warm.xy);
	vec2 warmth = (0.62 + 0.06 * hand) * frame.warm.z * exp(-wayFrom(frame.warm.xy, spot, joint) * 4.2 / (1.0 + 0.24 * hand));
	vec3 gold = frame.joint * (0.45 + 0.7 * frame.joint);
	vec3 light = gold * dot(lamp, frame.warm.w + warmth);
	vec2 late = delays(line) * 1.6;
	float cooling = 1.1 / (1.0 + 0.17 * reach);
	float near = 1.0 - smoothstep(24.0, 96.0, reach);
	for (int i = 0; i < ${WAVES}; i++) {
		vec4 wave = frame.waves[i];
		if (wave.w <= 0.0) continue;
		vec2 behind = wave.z - wayFrom(wave.xy, spot, joint) - late * smoothstep(0.0, 4.0, wave.z);
		vec2 front = lamp * smoothstep(-foot.yx, foot.yx + 0.08 + 0.3 * max(reach - 3.0, 0.0), behind);
		behind = max(behind, 0.0);
		light += wave.w * near * (gold * dot(front, exp(-behind * cooling)) + frame.sunLight * 0.3 * dot(front, exp(-behind * cooling * 0.22)));
	}
	return light;
}

float dampness(vec2 grid, vec2 line, vec2 over, vec2 side, float own) {
	vec2 middle = line + clamp((grid - line) * over, -0.5, 0.5) - frame.slabAt;
	float down = ${EYE.toFixed(2)} * frame.density;
	float near = 1.0 / max(dot(middle, frame.ahead), down);
	vec2 seen = vec2(dot(middle, side), -down) * near * frame.focal - vec2(0.0, frame.lift);
	vec2 reach = 0.5 * frame.focal * near * vec2(1.0, down * near);
	vec2 gap = max(abs(seen - frame.quiet.xy) - frame.quiet.zw - reach, 0.0) / vec2(${WORDS_TO_JOINT.toFixed(3)} * (0.45 + 3.0 * own * own * own), 0.07 + 0.16 * own);
	return 1.0 - frame.dryness * (0.84 + 0.16 * own) * exp(-dot(gap, gap));
}

vec3 floorAt(vec2 view, float px) {
	float down = max(-view.y, px * 0.5);
	float reach = ${EYE.toFixed(2)} / down;
	vec2 side = vec2(frame.ahead.y, -frame.ahead.x);
	vec2 along = frame.ahead + side * view.x;
	vec2 spot = along * reach;
	vec2 acrossStep = side * reach * px;
	vec2 depthStep = spot * reach * px * ${(1 / EYE).toFixed(6)};
	vec2 foot = abs(acrossStep) + abs(depthStep);

	vec2 grid = spot * frame.density + frame.slabAt;
	vec2 line = floor(grid + 0.5);
	vec2 past = grid - line;
	vec2 width = max(foot * frame.density * 1.15, vec2(1e-4));
	vec2 over = 1.0 / width;
	vec4 slab = slabUnder(grid, width, over);

	float damp = 1.0;
	float open = 1.0;
	vec2 fromWords = abs(view * frame.focal - vec2(0.0, frame.lift) - frame.quiet.xy) - frame.quiet.zw;
	if (fromWords.x < 0.65 + 1.3 * frame.focal / (reach * frame.density)) {
		damp = dampness(grid, line, over, side, slab.w);
		vec2 outside = max(fromWords, 0.0);
		open -= frame.dryness * exp(-dot(outside, outside) * 60.0);
	}

	vec2 stoneAt = spot / ${STONE_SPAN.toFixed(1)} + frame.stoneAt;
	vec2 stoneAcross = acrossStep / ${STONE_SPAN.toFixed(1)};
	vec2 stoneDepth = depthStep / ${STONE_SPAN.toFixed(1)};
	vec4 ground = textureGrad(uStone, stoneAt, stoneAcross, stoneDepth);
	vec4 skin = textureGrad(uStone, stoneAt * 13.0, stoneAcross * 13.0, stoneDepth * 13.0);
	float level = mix(0.9, 0.42, frame.wetness);
	float water = smoothstep(0.0, 0.06, ground.b + (slab.z - 0.5) * 0.2 + (skin.b - 0.5) * 0.12 + damp - 1.0 - level);

	vec2 edge = 2.0 * past - clamp(2.0 * past * over, -1.0, 1.0);
	vec2 edgeTwice = edge * edge;
	float close = 1.0 / (1.0 + width.y * 3.0);
	vec2 worn = edge * (0.004 + 0.012 * slab.z + 0.014 * edgeTwice * edgeTwice) * close;
	vec2 slope = slab.xy + worn + (skin.rg - 0.5) * 0.005 + (ground.rg - 0.5) * 0.014;
	float rim = 4.0 * water * (1.0 - water) * close;
	slope = mix(slope, (skin.rg - 0.5) * 0.004, water) + vec2((ground.r - 0.5) * 0.05, 0.005) * rim;

	vec3 normal = vec3(-dot(slope, side), 1.0, -dot(slope, frame.ahead));
	vec3 ray = vec3(view.x, -down, 1.0);
	vec3 bounce = ray - 2.0 * dot(ray, normal) / dot(normal, normal) * normal;
	vec2 seen = vec2(bounce.x, abs(bounce.y)) / max(bounce.z, 0.2);
	float merged = 1.0 - min(over.y, 1.0);
	float blur = mix(0.004 + 0.013 * slab.z, 0.0007, water) + 0.024 * merged * (1.0 - 0.5 * water);

	float miss = 1.0 - min(down * inversesqrt(dot(ray, ray)), 1.0);
	float missTwice = miss * miss;
	float mirror = 0.03 + 0.97 * missTwice * missTwice * miss;
	mirror *= mix(mix(0.3, 0.76, frame.wetness) * (1.16 - 0.36 * slab.z) * (0.76 + 0.48 * skin.a), 1.0, water) * damp;

	float rake = max(0.0, frame.sun.y - slope.y * 2.2);
	float grit = 0.8 + (0.9 * (skin.a - 0.5) + 0.35 * (ground.a - 0.5)) * (0.4 + 0.6 * damp);
	vec3 stone = (frame.stone * (0.55 + 0.75 * slab.w) + frame.sunLight * 0.012 * rake) * grit * mix(1.0, 0.5, water);
	vec3 reflected = mirrored(seen, blur);
	vec3 light = stone * (1.0 - mirror) + reflected * mirror;

	float bare = 1.0 - 0.8 * water;
	float aside = view.x - frame.sun.x;
	vec2 thread = vec2(0.0);
	float metal = 0.0;
	vec2 toLine = abs(past) - 0.5 * width;
	if (min(toLine.x, toLine.y) < 0.021) {
		vec2 groove = lineShare(grid, width, over, vec2(0.011));
		vec2 arris = lineShare(grid + 0.016, width, over, vec2(0.003, 0.004));
		vec2 polish = lineShare(grid + 0.0022, width, over, vec2(0.0014));
		thread = lineShare(grid, width, over, vec2(0.0055));
		metal = 0.5 * (thread.x + thread.y) * (0.4 + 1.2 * skin.a) + 0.75 * (polish.x + polish.y);
		light *= 1.0 - (0.2 + 0.68 * open) * min(max(groove.x, groove.y), 1.0) * bare;
		light += frame.joint * (0.5 * arris.x + arris.y) * (0.05 + 1.3 * exp(-aside * aside * 26.0)) * mirror * bare;
	}

	vec2 fade = exp(-abs(past) * 6.5);
	vec2 spill = mix((0.5 * fade * fade * fade + 0.103) * fade, vec2(0.072), min(width * 1.4, 1.0));
	vec2 lamp = (thread * 5.0 + spill * 0.6) * (1.0 + 0.12 * reach / (1.0 + 0.035 * reach));
	vec3 gold = frame.joint * (0.45 + 0.7 * frame.joint);
	vec3 joints = bare * ((gold * 0.014 + frame.sunLight * 0.02) * (lamp.x + lamp.y) + gold * reflected * metal);
	if (frame.warm.z + frame.warm.w + frame.waves[0].w + frame.waves[1].w + frame.waves[2].w > 0.0) joints += runningLight(spot, line, lamp, foot, reach);
	light += open * open * open * joints;

	return mix(light, mistAt(aside, sideLight(aside)), 1.0 - exp(-reach / 95.0));
}

float dither(vec2 at) {
	return fract(52.9829189 * fract(dot(at, vec2(0.06711056, 0.00583715)))) - 0.5;
}

void main() {
	vec2 screen = (gl_FragCoord.xy * 2.0 - frame.size) / frame.size.y;
	vec2 at = vec2(screen.x * frame.roll.x - screen.y * frame.roll.y, screen.x * frame.roll.y + screen.y * frame.roll.x);
	vec2 view = vec2(at.x, at.y + frame.lift) / frame.focal;
	float px = 2.0 / (frame.size.y * frame.focal);
	float above = clamp(view.y / px + 0.5, 0.0, 1.0);
	vec3 light = vec3(0.0);
	if (above > 0.0) light += above * skyAt(vec2(view.x, max(view.y, 0.0)), px);
	if (above < 1.0) light += (1.0 - above) * floorAt(vec2(view.x, min(view.y, 0.0)), px);
	light += frame.sunLight * frame.glow * 0.05 * exp(-length(view - frame.sun.xy) * 5.0);
	light *= 0.8 + 0.2 * exp(-0.26 * dot(screen, screen));
	color = vec4(developed(light) + dither(gl_FragCoord.xy) / 255.0, 1.0);
}`;

export const WALK = `${HEAD}${FRAME}
uniform vec4 uWalker[${GROUP.length}];
uniform vec4 uOutfit[${GROUP.length}];
flat out vec4 vOutfit;
out vec2 vAt;
flat out float vSeed;
flat out float vShown;
flat out float vStride;
void main() {
	vec4 who = uWalker[gl_InstanceID];
	vec2 corner = vec2(gl_VertexID & 1, gl_VertexID >> 1);
	vAt = vec2(corner.x - 0.5, mix(-2.4, 1.12, corner.y));
	vSeed = who.w;
	vOutfit = uOutfit[gl_InstanceID];
	vShown = smoothstep(0.0, 0.4, frame.shown - float(gl_InstanceID) * 0.1);
	vStride = frame.stride * (47.0 + floor(fract(who.w * 7.7) * 7.0)) / 50.0 + who.w * 6.2831853;
	vec2 spot = vec2((frame.start + who.x * frame.room) * who.y, who.y);
	vec2 side = vec2(frame.ahead.y, -frame.ahead.x);
	vec2 view = vec2(dot(spot, side) + vAt.x * who.z, vAt.y * who.z - ${EYE.toFixed(2)}) / dot(spot, frame.ahead);
	vec2 at = view * frame.focal - vec2(0.0, frame.lift);
	at = vec2(at.x * frame.roll.x + at.y * frame.roll.y, at.y * frame.roll.x - at.x * frame.roll.y);
	gl_Position = vec4(at.x * frame.size.y / frame.size.x, at.y, 0.0, 1.0);
}`;

export const WALKER = `${HEAD}${FRAME}${TONE}
in vec2 vAt;
flat in vec4 vOutfit;
flat in float vSeed;
flat in float vShown;
flat in float vStride;
out vec4 color;

float rod(vec2 at, vec2 from, vec2 to, float thick, float thin) {
	vec2 way = to - from;
	float along = clamp(dot(at - from, way) / dot(way, way), 0.0, 1.0);
	return length(at - from - way * along) - mix(thick, thin, along);
}

float joined(float a, float b, float blend) {
	float near = max(blend - abs(a - b), 0.0) / blend;
	return min(a, b) - near * near * blend * 0.25;
}

float leg(vec2 at, float side, float raised) {
	vec2 heel = vec2(0.028 * side - 0.004 * raised * side, 0.018 + 0.1 * raised);
	vec2 knee = vec2(0.037 * side, 0.26 + 0.03 * raised);
	float limb = min(rod(at, vec2(0.036 * side, 0.46), knee, 0.047, 0.034), rod(at, knee, heel + vec2(0.0, 0.035), 0.034, 0.021));
	return min(limb, rod(at, heel + vec2(0.0, 0.004), heel + vec2(0.012 * side, -0.006 - 0.012 * raised), 0.021, 0.015));
}

float sleeve(vec2 at, float side, float forward, float pocket) {
	vec2 elbow = vec2(mix(0.094, 0.122, pocket) * side, 0.65 - 0.012 * forward);
	vec2 hand = vec2(mix(0.088 - 0.012 * forward, 0.08, pocket) * side, mix(0.5 + 0.05 * forward, 0.535, pocket));
	return min(rod(at, vec2(0.078 * side, 0.79), elbow, 0.034, 0.028), rod(at, elbow, hand, 0.028, mix(0.016, 0.024, pocket)));
}

float person(vec2 at, float seed, vec4 outfit, float stride) {
	float swing = sin(stride);
	float raised = cos(stride);
	float legs = min(leg(at, -1.0, max(raised, 0.0)), leg(at, 1.0, max(-raised, 0.0)));
	at -= vec2(0.009 * raised, 0.012 * abs(raised) - 0.004);

	float cloak = step(1.5, outfit.w) * step(outfit.w, 2.5);
	float fall = 1.0 - smoothstep(outfit.x - 0.04, 0.68, at.y);
	float blown = at.x - (0.012 + 0.05 * outfit.y + 0.012 * raised) * fall * fall * (1.0 + 0.25 * sin(at.y * 9.0 + seed * 30.0));
	float waist = mix(0.071, 0.098, cloak) + mix(0.014, 0.0, cloak) * smoothstep(0.62, 0.8, at.y);
	float wide = mix(waist, 0.1 + 0.035 * outfit.y, fall);
	float cut = outfit.x + (0.1 + 0.1 * outfit.y) * blown * (0.6 + 0.4 * swing) + 0.01 * sin(blown * 52.0 + seed * 40.0) - 0.02 * swing;
	float coat = max((abs(blown) - wide) * 0.95, max(cut - at.y, at.y - 0.81));

	float shoulders = rod(at, vec2(-0.072, 0.795), vec2(0.072, 0.8), 0.036, 0.034);
	float neck = rod(at, vec2(0.0, 0.905), vec2(0.0, 0.82), 0.024, 0.06);
	float body = joined(joined(coat, shoulders, 0.06), neck, 0.04);
	float pocket = step(0.5, outfit.w) * step(outfit.w, 1.5);
	float arms = min(sleeve(at, -1.0, -swing, pocket), sleeve(at, 1.0, swing, pocket));
	body = mix(joined(body, arms, 0.02), body, cloak);
	if (outfit.w > 2.5) body = min(body, rod(at, vec2(0.085, 0.57), vec2(-0.15, 0.4 + 0.012 * swing), 0.011, 0.007));

	vec2 turned = at - vec2(0.012 * (fract(seed * 7.3) - 0.5), 0.0);
	float head = joined(rod(turned, vec2(0.0, 0.957), vec2(0.0, 0.935), 0.044, 0.041), rod(turned, vec2(0.0, 0.93), vec2(0.0, 0.905), 0.036, 0.03), 0.02);
	float hair = 1.0;
	if (outfit.z < 0.5) hair = rod(turned, vec2(-0.004, 0.965), vec2(0.004, 0.94), 0.046, 0.043);
	else if (outfit.z < 1.5) hair = joined(rod(turned, vec2(0.0, 0.965), vec2(0.0, 0.95), 0.046, 0.044), rod(turned, vec2(0.016, 0.955), vec2(0.05 + 0.018 * raised, 0.77 - 0.012 * swing), 0.021, 0.008), 0.02);
	else if (outfit.z < 2.5) hair = rod(turned, vec2(0.0, 0.955), vec2(0.026 + 0.01 * raised, 0.71), 0.048, 0.036);
	else hair = joined(rod(turned, vec2(0.0, 0.962), vec2(0.0, 0.94), 0.052, 0.056), rod(turned, vec2(0.0, 0.92), vec2(0.0, 0.84), 0.058, 0.075), 0.03);
	return min(min(legs, body), joined(min(head, hair), body, 0.018));
}

void main() {
	float px = fwidth(vAt.y);
	float below = step(vAt.y, 0.0);
	float deep = below * abs(vAt.y);
	vec2 at = vec2(vAt.x, mix(vAt.y, deep * 0.62, below));
	at.x += deep * 0.03 * sin(at.y * 23.0 + vSeed * 40.0);
	float soft = px * 0.75 + below * (0.012 + 0.09 * deep);
	float edge = person(at, vSeed, vOutfit, vStride);
	float cover = (1.0 - smoothstep(-soft, soft, edge)) * mix(0.72, 1.0, smoothstep(0.0, 0.035, -edge));
	cover *= vShown * mix(0.95, 0.62 * exp(-deep * 1.1) * (1.0 - smoothstep(1.4, 2.3, deep)), below);
	color = vec4(developed(frame.shade * 0.35) * cover, cover);
}`;
