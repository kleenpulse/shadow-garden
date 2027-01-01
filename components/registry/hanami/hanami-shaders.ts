import { FIRST_LEAF, unit } from "./hanami-tree";

export const SUN = unit([-0.108, 0.466, -1]);
export const SHADE = unit([-0.108, 0.6, -1]);
const glf = (value: number) => (Number.isInteger(value) ? value.toFixed(1) : String(value));

export const DAPPLE_MIDDLE = 2.5;
export const DAPPLE_REACH = 10.5;
const TURF_LONG = 2.6;
export const ACROSS = [0.42, -0.9075] as const;
export const EDGE = 6;
export const SHORE = [
	[0.2, 0.83, 0],
	[0.1, 2.3, 1],
	[0.05, 6.1, 4],
] as const;
export const BANK = 27;
export const LEVEL = -0.55;
export const BENCH_AT = [-1.75, 0.42, 0.95] as const;
export const BENCH_TURN = 0.2;
export const GROVE_LONG = 72;
export const GROVE_HIGH = 9;

const NEAREST = 0.3;
const FARTHEST = 160;

const head = (baking: boolean) => `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
layout(std140) uniform Stage {
	vec3 uEye; float uFocal;
	vec3 uRight; float uAspect;
	vec3 uUp; float uPixel;
	vec3 uAhead; float uHeight;
	vec2 uShift; float uOpened; float uAmount;
	vec3 uSunlight; float uGlare;
	vec3 uSkylight; float uHaze;
	vec3 uBounce; float uNight;
	vec3 uZenith; float uCloud;
	vec3 uHorizon; float uMist;
	vec3 uBlossom; float uWordsTop;
	vec3 uLying; float uDriftX;
	vec3 uFlying; float uDriftZ;
	vec3 uGrass; float uYonder;
	vec2 uWind; float uJolt; float uShake;
	float uFinest; float uFalling; float uGrow; float uStorm;
	vec2 uHand; vec2 uPush;
	vec2 uClock; float uPart;
	vec3 uLeaf; float uLeaves;
	mat4 uLens;
};
const bool BAKING = ${baking};
const float TAU = 6.2831853;
const vec3 SUN = vec3(${SUN.map((v) => v.toFixed(5)).join(", ")});
const vec3 SHADE = vec3(${SHADE.map((v) => v.toFixed(5)).join(", ")});
const vec2 SUNWARD = normalize(SUN.xz);
const float NEAREST = ${glf(NEAREST)};
const float FARTHEST = ${glf(FARTHEST)};
float steep(float y) { return (min(y, 2.2) + 0.08 * max(y - 2.2, 0.0)) / SHADE.y; }
vec4 project(vec3 at) {
	if (BAKING) return uLens * vec4(at.x, mix(at.y, steep(at.y), uFalling), at.z, 1.0);
	vec3 off = at - uEye;
	float deep = dot(off, uAhead);
	vec2 aside = vec2(dot(off, uRight) / uAspect, dot(off, uUp)) * uFocal + uShift * deep;
	return vec4(aside, ((FARTHEST + NEAREST) * deep - 2.0 * FARTHEST * NEAREST) / (FARTHEST - NEAREST), deep);
}
vec3 tone(vec3 light) {
	vec3 shown = pow(1.0 - exp(-1.6 * max(light, 0.0)), vec3(1.0 / 2.2));
	return mix(shown, shown * shown * (3.0 - 2.0 * shown), 0.45);
}
vec3 air(vec3 dir) {
	float low = 1.0 - clamp(dir.y, 0.0, 1.0);
	low *= low;
	return mix(uZenith, uHorizon, low * low * low);
}
vec3 veil(vec3 dir) {
	float near = log2(clamp(dot(dir, SUN), 0.001, 1.0));
	vec4 rings = exp2(near * vec4(9.0, 80.0, 480.0, 1900.0));
	return dot(uSunlight, vec3(0.34)) * vec3(1.0, 0.955, 0.905) * uGlare * dot(rings, vec4(0.012, 0.034, 0.13, 0.34 * (1.0 - uNight)));
}`;
const HEAD = head(false);
const BAKED = head(true);

const MIST = `
float mistAt(vec2 at) { return uMist * (1.0 - smoothstep(-0.4, 0.02, at.x)) * (1.0 - smoothstep(uWordsTop, uWordsTop + 0.48, at.y)) * smoothstep(-0.44, -0.18, at.y); }`;

const HAZED = `
vec4 hazed(vec3 at, vec4 spot) {
	vec3 from = at - uEye;
	float far = length(from);
	vec3 dir = from / far;
	float clear = exp(-max(far - 10.0, 0.0) * uHaze) * (1.0 - mistAt(spot.xy / max(spot.w, 0.001)));
	return vec4(air(vec3(dir.x, max(dir.y, 0.0), dir.z)) * (1.0 - clear) + veil(dir), clear);
}`;

const DITHER = `
float dither(vec2 at) { return fract(52.9829189 * fract(dot(at, vec2(0.06711056, 0.00583715)))) - 0.5; }`;

const SHOW = `${MIST}
${DITHER}
float mist() {
	vec2 at = gl_FragCoord.xy / (uHeight * vec2(uAspect, 1.0)) * 2.0 - 1.0;
	return mistAt(at);
}
vec4 show(vec3 color, vec3 dir, float far, float cover) {
	float clear = exp(-max(far - 10.0, 0.0) * uHaze) * (1.0 - mist());
	color = mix(air(vec3(dir.x, max(dir.y, 0.0), dir.z)), color, clear) + veil(dir);
	return vec4(tone(color) + dither(gl_FragCoord.xy) / 255.0, cover);
}`;

const DAPPLE = `
uniform sampler2D uDapple;
vec4 shadeAt(vec2 ground, float soft) { return textureLod(uDapple, (ground - vec2(0.0, ${glf(DAPPLE_MIDDLE)})) / ${glf(DAPPLE_REACH * 2)} + 0.5, soft); }
vec4 shadeOver(vec3 at, float soft) {
	vec2 ground = at.xz - SHADE.xz * steep(at.y);
	vec2 beat = uClock.x * vec2(0.9, 2.1);
	ground += vec2(sin(ground.y * 1.3 - beat.x) + 0.6 * sin(ground.x * 2.9 - beat.y), sin(ground.x * 1.1 - beat.x) + 0.6 * sin(ground.y * 3.1 - beat.y)) * (0.012 + 0.02 * min(length(uWind), 2.0));
	vec4 past = shadeAt(ground, soft + 2.0 * smoothstep(1.2, 5.0, length(ground)));
	return vec4(past.r, mix(1.0, past.g, clamp(uOpened, 0.0, 1.0)), at.y < 0.42 ? past.b : 1.0, at.y > 0.42 && at.y < 0.45 ? past.a : 1.0);
}
float sunOn(vec3 at, float soft) {
	vec4 past = shadeOver(at, soft);
	return past.r * past.g * past.b * past.a;
}`;

const NOOK = `
float openAbove(vec2 at) {
	vec2 off = at - vec2(${glf(BENCH_AT[0])}, ${glf(BENCH_AT[2])});
	vec2 bench = vec2(off.x * ${glf(Math.cos(BENCH_TURN))} - off.y * ${glf(Math.sin(BENCH_TURN))}, off.x * ${glf(Math.sin(BENCH_TURN))} + off.y * ${glf(Math.cos(BENCH_TURN))});
	vec2 beside = max(abs(bench) - vec2(0.82, 0.2), 0.0);
	vec2 foot = abs(bench) - vec2(0.76, 0.24);
	float trunk = max(length(at) - 0.5, 0.0);
	return (1.0 - 0.66 * exp(-dot(beside, beside) / 0.045)) * (1.0 - 0.6 * exp(-trunk / 0.22)) * (1.0 - 0.7 * exp(-dot(foot, foot) / 0.005));
}`;

export const SCREEN = `${HEAD}
out vec2 vAt;
void main() {
	vAt = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2) * 2.0 - 1.0;
	gl_Position = vec4(vAt, 1.0, 1.0);
}`;

const SWAY = `
vec3 sway(vec3 at, float flex) {
	if (BAKING) return vec3(0.0);
	vec3 beat = uClock.x * vec3(0.9, 2.1, 4.6);
	float slow = sin(dot(at.xz, vec2(0.31, 0.23)) - beat.x);
	float mid = sin(dot(at, vec3(0.9, 0.7, -0.6)) - beat.y);
	float quick = sin(dot(at, vec3(-2.7, 2.1, 3.1)) - beat.z);
	float gale = length(uWind);
	vec2 wind = uWind * 0.205 / (1.0 + 0.12 * gale);
	float limber = smoothstep(1.5, 6.0, gale);
	vec3 blown = vec3(wind.x, 0.0, wind.y) * (0.45 + 0.4 * slow + 0.22 * mid) + vec3(-wind.y, 0.55 + 0.2 * limber, wind.x) * (0.16 * mid + (0.12 - 0.03 * limber) * quick);
	vec3 moved = vec3(0.0);
	if (uPush.x != 0.0 || uPush.y != 0.0 || uPart != 0.0) {
		vec2 aim = (uHand - uShift) * vec2(uAspect, 1.0) / uFocal;
		vec3 ray = normalize(uAhead + uRight * aim.x + uUp * aim.y);
		vec3 beside = at - uEye;
		float away = dot(beside, ray);
		beside -= ray * away;
		float near = dot(beside, beside) / (away * away + 1.0);
		float aside = uPart * 0.05 * away / (length(beside) + 0.06);
		moved = (uRight * uPush.x + uUp * uPush.y) * exp(-near / 0.009) + beside * aside * exp(-near / 0.014);
	}
	if (uShake > 0.0) {
		vec3 jolt = vec3(sin(0.42 * uJolt + at.z) + 0.5 * sin(uJolt + at.y * 2.3), 0.4 * sin(0.61 * uJolt + at.x) + 0.4 * sin(1.21 * uJolt + at.x * 2.1), cos(0.47 * uJolt + at.x) + 0.5 * cos(0.93 * uJolt + at.z * 1.9));
		moved += 0.1 * uShake * jolt;
	}
	return blown * flex * (1.0 + 0.5 * limber) * mix(flex, 1.0, 0.7 * limber) + moved * smoothstep(0.05, 0.26, flex);
}`;

const HASH = `
float hash(vec2 cell) {
	uvec2 q = uvec2(ivec2(cell)) * uvec2(1597334673u, 3812015801u);
	return float((q.x ^ q.y) * 1597334673u) * (1.0 / 4294967295.0);
}`;

const NOISE = `${HASH}
float noise(vec2 at, vec2 period) {
	vec2 cell = floor(at);
	vec2 t = at - cell;
	t = t * t * t * (t * (t * 6.0 - 15.0) + 10.0);
	vec2 a = mod(cell, period);
	vec2 b = mod(cell + 1.0, period);
	return mix(mix(hash(a), hash(vec2(b.x, a.y)), t.x), mix(hash(vec2(a.x, b.y)), hash(b), t.x), t.y);
}
`;

export const GRAIN = `${HEAD}
in vec2 vAt;
out vec4 color;
uniform int uOctaves;
${NOISE}
float fbm(vec2 at, vec2 period) {
	float sum = 0.0;
	float gain = 0.5;
	for (int i = 0; i < uOctaves; i++) {
		sum += gain * noise(at + float(i) * 17.0, period);
		at *= 2.0;
		period *= 2.0;
		gain *= 0.5;
	}
	return sum / 0.96875;
}
void main() {
	vec2 at = vAt * 0.5 + 0.5;
	float soft = fbm(at * 4.0, vec2(4.0));
	float fine = fbm(at * 16.0 + 3.0, vec2(16.0));
	float speck = fbm(at * 64.0 + 9.0, vec2(64.0));
	float bent = fbm(at * vec2(4.0, 12.0) + vec2(1.4 * soft, 0.0), vec2(4.0, 12.0));
	color = vec4(soft, fine, speck, bent);
}`;

export const HIDE = `${HEAD}
in vec2 vAt;
out vec4 hide;
uniform sampler2D uGrain;
uniform int uMarks;
${NOISE}
float dashes(vec2 at, vec2 grid, vec2 least, vec2 most, float share) {
	vec2 cell = floor(at * grid);
	float mark = 0.0;
	for (int k = 0; k < uMarks; k++) {
		vec2 here = cell + vec2(float(k % 3), float(k / 3)) - 1.0;
		vec2 key = mod(here, grid) + grid.x * 7.0;
		vec2 off = at * grid - here - vec2(hash(key + 3.0), 0.2 + 0.6 * hash(key + 11.0));
		off.y += 0.14 * sin(off.x * 4.0 + hash(key) * 6.0);
		vec2 reach = mix(least, most, vec2(hash(key + 23.0), hash(key + 31.0)));
		mark = max(mark, (1.0 - smoothstep(0.45, 1.0, length(off / reach))) * smoothstep(-0.12, 0.12, share * (0.3 + 1.4 * hash(vec2(5.0, key.y + 13.0))) - hash(key + 41.0)));
	}
	return mark;
}
void main() {
	vec2 at = vAt * 0.5 + 0.5;
	vec4 grain = texture(uGrain, at);
	vec2 bent = at + (vec2(grain.r, texture(uGrain, at + 0.43).r) - 0.5) * vec2(0.1, 0.07);
	float cork = dashes(at, vec2(6.0, 13.0), vec2(0.16, 0.12), vec2(0.62, 0.21), 0.72);
	float welt = max(dashes(bent, vec2(3.0, 8.0), vec2(0.16), vec2(0.56, 0.34), 0.62), 0.6 * dashes(bent + 0.37, vec2(6.0, 15.0), vec2(0.2, 0.18), vec2(0.5, 0.36), 0.42)) * (0.5 + 1.1 * texture(uGrain, at * vec2(1.0, 2.0)).b);
	float satin = noise(at * vec2(3.0, 40.0), vec2(3.0, 40.0));
	float crack = min(pow(abs(2.0 * noise(bent * vec2(7.0, 2.0), vec2(7.0, 2.0)) - 1.0), 0.4), 0.35 + pow(abs(2.0 * noise(bent * vec2(13.0, 5.0) + 7.0, vec2(13.0, 5.0)) - 1.0), 0.5));
	float young = 0.3 + 0.42 * cork + 0.12 * satin + 0.16 * grain.b;
	float old = 0.05 + 0.62 * crack * crack * (0.3 + 1.2 * grain.g) + 0.5 * welt * (0.35 + 0.65 * crack) + 0.03 * satin;
	hide = vec4(young * 0.85, old * 0.85, cork, 1.0);
}`;

export const HUSK = `${HEAD}
in vec2 vAt;
out vec4 husk;
uniform sampler2D uHide;
uniform sampler2D uGrain;
uniform float uAge;
void main() {
	ivec2 cell = ivec2(gl_FragCoord.xy);
	vec3 here = texelFetch(uHide, cell, 0).xyz;
	vec2 east = texelFetch(uHide, (cell + ivec2(1, 0)) & 511, 0).xy - here.xy;
	vec2 north = texelFetch(uHide, (cell + ivec2(0, 1)) & 511, 0).xy - here.xy;
	vec4 young = vec4(vec2(east.x, north.x) * 5.0 + 0.5, here.x / 0.85, here.z);
	vec2 at = vAt * 0.5 + 0.5;
	float speckle = smoothstep(0.52, 0.56, 0.5 * texture(uGrain, at * 4.0).r + 0.5 * texture(uGrain, at * 2.0).g);
	vec4 old = vec4(vec2(east.y, north.y) * 5.0 + 0.5, here.y / 0.85, speckle);
	husk = mix(young, old, uAge);
}`;

export const TURF = `${HEAD}
in vec2 vAt;
out vec4 turf;
uniform int uBlades;
uniform int uPetals;
${NOISE}
vec4 lots(vec2 cell, float pick) {
	return vec4(hash(cell + pick * 37.0), hash(cell + pick * 71.0 + 13.0), hash(cell + pick * 113.0 + 29.0), hash(cell + pick * 157.0 + 43.0));
}
vec3 blades(vec2 at) {
	const float GRID = 88.0;
	vec2 cell = floor(at * GRID);
	vec3 top = vec3(0.1, 0.4, 0.0);
	for (int k = 0; k < uBlades; k++) {
		vec2 here = cell + vec2(float(k % 3), float(k / 3 % 3)) - 1.0;
		vec4 lot = lots(mod(here, GRID), float(k / 9));
		vec2 root = here + lot.xy;
		vec2 along = vec2(cos(lot.z * TAU), sin(lot.z * TAU)) * (0.55 + 0.75 * lot.w);
		vec2 from = at * GRID - root;
		float t = clamp(dot(from, along) / dot(along, along), 0.0, 1.0);
		vec2 off = from - along * t;
		float wide = 0.115 * (1.0 - 0.8 * t * t);
		float high = 0.2 + 0.55 * t + 0.25 * lot.y;
		if (dot(off, off) > wide * wide || high < top.z) continue;
		float side = (off.x * along.y - off.y * along.x) / wide;
		top = vec3((0.3 + 0.7 * t) * (0.72 + 0.28 * lot.x) * (0.86 + 0.14 * side), lot.w, high);
	}
	return top;
}
float petals(vec2 at, float grid, float share, out float paint) {
	vec2 cell = floor(at * grid);
	float cover = 0.0;
	paint = 0.8;
	for (int k = 0; k < uPetals; k++) {
		vec2 here = cell + vec2(float(k % 3), float(k / 3 % 3)) - 1.0;
		vec4 lot = lots(mod(here, grid), float(k / 9) + grid);
		if (fract(lot.w * 7.0) > share) continue;
		vec2 from = at * grid - here - lot.xy;
		float turn = lot.z * TAU;
		vec2 spot = vec2(from.x * cos(turn) + from.y * sin(turn), from.y * cos(turn) - from.x * sin(turn)) / vec2(0.2 + 0.07 * lot.x, 0.33);
		float low = spot.y * 0.5 + 0.5;
		float wide = 0.98 * pow(clamp(low, 0.0, 1.0), 0.55) * sqrt(max(1.0 - pow(max(low - 0.45, 0.0) / 0.56, 2.4), 0.0));
		float edge = min(wide - abs(spot.x), 1.0 - 0.13 * (1.0 - smoothstep(0.0, 0.26, abs(spot.x))) - low);
		if (edge <= 0.0 || low < 0.0) continue;
		cover = 1.0;
		paint = 0.66 + 0.34 * low * (0.7 + 0.3 * lot.w) - 0.12 * abs(spot.x);
	}
	return cover;
}
void main() {
	vec2 at = vAt * 0.5 + 0.5;
	vec3 blade = blades(at);
	float loose, thick;
	float few = petals(at, 46.0, 0.34, loose);
	float many = petals(at + 0.37, 52.0, 0.85, thick);
	turf = vec4(blade.x, blade.y, few * loose, many * thick);
}`;

export const FLOWER = `${HEAD}
layout(location = 0) in vec2 aSpot;
layout(location = 1) in vec4 aAt;
layout(location = 2) in vec4 aAcross;
layout(location = 3) in vec4 aAlong;
out vec3 vNormal;
out vec3 vPlace;
out vec2 vSpot;
flat out float vKind;
flat out float vSeed;
void main() {
	float turn = aSpot.x;
	float reach = aSpot.y;
	vec2 round = vec2(sin(turn), cos(turn)) * reach;
	vec2 sheet = round;
	vec2 slope = vec2(0.0);
	float lift = 0.0;
	if (aAt.w < 0.5) {
		float notch = 0.15 * exp(-turn * turn / 0.03) * reach * reach;
		sheet = vec2(round.x * 0.47 * mix(0.42, 1.0, smoothstep(-1.0, 0.25, round.y)), 0.54 + round.y * (round.y > 0.0 ? 0.46 : 0.54) - notch);
		float ripple = 0.05 * sin(turn * 3.0 + aAcross.w * 20.0) * reach * reach;
		lift = 0.5 * sheet.x * sheet.x + 0.24 * sheet.y * sheet.y + ripple;
		slope = vec2(sheet.x, 0.48 * sheet.y);
	} else if (aAt.w > 1.5) {
		sheet = vec2(round.x, round.y * 0.5 + 0.5);
		lift = 0.12 * sheet.y * (1.0 - sheet.y);
	}
	if (aAt.w > 2.5) {
		sheet.x *= mix(1.0, 0.2, smoothstep(0.0, 1.0, round.y));
		lift = 0.12 * abs(sheet.x) - 0.2 * sheet.y * sheet.y;
		sheet.x += 1.4 * (aAcross.w - 0.5) * sheet.y * sheet.y;
		slope = vec2(0.72 * sign(round.x) * step(0.001, abs(round.x)), -0.4 * sheet.y);
	}
	vec3 across = aAcross.xyz;
	vec3 along = aAlong.xyz;
	float size = length(along);
	vec3 up = normalize(cross(across, along));
	vec3 place = aAt.xyz + across * sheet.x + along * sheet.y + up * lift * size;
	vNormal = normalize(up - normalize(across) * slope.x - normalize(along) * slope.y);
	vPlace = place;
	vSpot = aAt.w < 0.5 ? sheet : round;
	vKind = aAt.w;
	vSeed = aAcross.w;
	vec2 cell = vec2(mod(aAlong.w, 4.0), floor(aAlong.w / 4.0));
	gl_Position = vec4((cell + 0.5 + 0.5 * place.xy) * 0.5 - 1.0, -place.z * 0.5, 1.0);
}`;

export const FLOWER_INK = `${HEAD}
in vec3 vNormal;
in vec3 vPlace;
in vec2 vSpot;
flat in float vKind;
flat in float vSeed;
uniform float uDyed;
out vec4 part;
void main() {
	vec3 normal = normalize(vNormal);
	normal *= normal.z < 0.0 ? -1.0 : 1.0;
	float pigment = 0.0;
	float wood = 0.0;
	float leaf = 0.0;
	if (vKind < 0.5) {
		float vein = 0.5 + 0.5 * sin(atan(vSpot.x, vSpot.y + 0.12) * 46.0);
		pigment = 0.95 * exp(-vSpot.y * 7.5) + 0.2 * smoothstep(0.62, 1.0, vSpot.y) + 0.1 * vein * (1.0 - smoothstep(0.4, 0.95, vSpot.y)) + 0.12 * vSeed;
	} else if (vKind < 1.5) {
		float reach = length(vSpot);
		float turn = atan(vSpot.x, vSpot.y) / TAU * 15.0 + vSeed * 7.0;
		float ray = abs(fract(turn) - 0.5);
		float own = 0.6 + 0.34 * fract(floor(turn) * 0.618034 + vSeed * 7.3);
		float thread = step(ray * reach, 0.045) * step(reach, own);
		float bead = step(length(vec2(ray * reach * 0.42, reach - own)), 0.075);
		if (thread + bead < 0.5 && reach > 0.17) discard;
		pigment = reach < 0.17 ? 1.0 : 0.55 * (1.0 - bead);
		wood = bead > 0.5 ? 0.5 : 0.0;
	} else if (vKind < 2.5) {
		wood = 1.0;
	} else {
		float rib = 1.0 - smoothstep(0.0, 0.16, abs(vSpot.x));
		float vein = 0.5 + 0.5 * sin((vSpot.y - 0.7 * abs(vSpot.x)) * 21.0);
		pigment = 0.3 + 0.3 * vSeed + 0.24 * smoothstep(0.3, 1.0, length(vSpot)) - 0.3 * rib - 0.1 * vein;
		leaf = 1.0;
	}
	float inside = mix(smoothstep(0.12, 0.8, length(vPlace)), 1.0, 0.7 * leaf);
	part = mix(vec4(normal.xy * 0.5 + 0.5, 0.125, 1.0), vec4(clamp(pigment, 0.0, 1.0), wood, leaf, inside), uDyed);
}`;

const branch = (top: string) => `${top}
layout(location = 0) in vec4 aAt;
layout(location = 1) in vec4 aNormal;
layout(location = 2) in vec2 aSkin;
layout(location = 3) in vec4 aLit;
centroid out vec3 vPlace;
centroid out vec3 vNormal;
centroid out vec2 vSkin;
centroid out vec4 vLit;
centroid out vec4 vFar;
centroid out float vCover;
${MIST}
${HAZED}
${SWAY}
void main() {
	bool isRibbon = aLit.w > 0.1;
	vec3 normal = normalize(aNormal.xyz);
	vec3 core = isRibbon ? aAt.xyz : aAt.xyz - normal * aAt.w;
	vec3 moved = sway(core, aNormal.w);
	if (isRibbon) normal = normalize(cross(normal, BAKING ? cross(uRight, uUp) : uEye - core)) * (aLit.w > 0.7 ? -1.0 : 1.0);
	float depth = max(dot(core - uEye, uAhead), 0.2);
	float least = BAKING ? uFinest : 0.5 * uPixel * depth;
	float radius = max(aAt.w, least);
	vCover = aAt.w / radius * (BAKING || aAt.w > 0.05 ? 1.0 : smoothstep(1.4, 3.0, depth));
	vPlace = core + normal * radius + moved;
	vNormal = normal;
	vSkin = aSkin;
	vLit = vec4(aLit.xyz, isRibbon ? 1.0 : 0.0);
	gl_Position = project(vPlace);
	vFar = hazed(vPlace, gl_Position);
}`;
export const BRANCH = branch(HEAD);
export const BRANCH_BAKED = branch(BAKED);

export const BRANCH_INK = `${HEAD}
${DITHER}
centroid in vec3 vPlace;
centroid in vec3 vNormal;
centroid in vec2 vSkin;
centroid in vec4 vLit;
centroid in vec4 vFar;
centroid in float vCover;
out vec4 color;
uniform sampler2D uYoung;
uniform sampler2D uOld;
uniform sampler2D uGrain;
const vec3 TWIG = vec3(0.13, 0.08, 0.07);
const vec3 LIMB = vec3(0.19, 0.154, 0.146);
const vec3 TRUNK = vec3(0.1, 0.072, 0.067);
const vec3 CORK = vec3(0.21, 0.128, 0.09);
const vec3 MOSS = vec3(0.075, 0.09, 0.034);
const vec3 LICHEN = vec3(0.185, 0.19, 0.15);
${DAPPLE}
void main() {
	vec3 dir = normalize(vPlace - uEye);
	vec4 young = texture(uYoung, vSkin);
	vec4 old = texture(uOld, vSkin);
	vec4 weathered = textureLod(uGrain, vPlace.xy * vec2(0.31, 0.43) + vPlace.z * vec2(0.27, 0.19), 1.0);
	vec4 skin = mix(young, old, vLit.z);
	vec3 normal = normalize(vNormal - dir * vLit.w * sqrt(max(1.0 - dot(vNormal, vNormal), 0.0)));
	vec3 dx = dFdx(vPlace);
	vec3 dy = dFdy(vPlace);
	vec2 sx = dFdx(vSkin);
	vec2 sy = dFdy(vSkin);
	vec3 bx = cross(dy, normal);
	vec3 by = cross(normal, dx);
	vec3 tangent = bx * sx.x + by * sy.x;
	vec3 rise = bx * sx.y + by * sy.y;
	float scale = inversesqrt(max(max(dot(tangent, tangent), dot(rise, rise)), 1e-20));
	vec2 slope = skin.xy * 2.0 - 1.0;
	normal = normalize(normal - (tangent * slope.x + rise * slope.y) * scale * mix(0.5, 1.1, vLit.z));

	float sunny = vLit.x;
	if (vPlace.y < 2.6) {
		vec4 past = shadeOver(vPlace, 1.0);
		sunny *= mix(past.g * past.b, 1.0, smoothstep(1.2, 2.6, vPlace.y));
	}
	float facing = dot(normal, SUN);
	vec3 bark = mix(mix(TWIG, LIMB, smoothstep(0.0, 0.35, vLit.z)), TRUNK, smoothstep(0.4, 1.0, vLit.z)) * (0.35 + 1.25 * skin.z);
	bark = mix(bark, CORK, young.w * (1.0 - 0.75 * vLit.z) * 0.55);
	bark = mix(bark, MOSS, vLit.z * smoothstep(0.42, 0.62, weathered.r) * (1.0 - smoothstep(0.0, 1.2, vPlace.y - 0.4 * normal.y)) * 0.75);
	float lichen = old.w * smoothstep(0.42, 0.54, weathered.g + 0.1 * normal.y) * smoothstep(0.08, 0.4, vLit.z) * smoothstep(0.5, 1.5, vPlace.y);
	bark = mix(bark, LICHEN * (0.7 + 0.9 * skin.z), 0.8 * lichen);
	float hollow = mix(1.0, smoothstep(0.02, 0.5, old.z), vLit.z);
	float under = mix(0.4, 1.0, vLit.y);
	vec3 light = uSunlight * sunny * max(facing, 0.0);
	light += uSkylight * under * (0.4 + 0.3 * normal.y + 0.3 * dot(normal.xz, SUNWARD) - 1.1 * min(normal.x, 0.0)) * hollow;
	light += uBounce * (0.42 - 0.35 * normal.y) * hollow * mix(mix(0.9, 0.12, smoothstep(0.0, 4.5, vPlace.y)), 1.0 - smoothstep(1.0, 8.0, vPlace.y), uNight);
	vec3 mirrored = reflect(dir, normal);
	float graze = 1.0 - clamp(-dot(dir, normal), 0.0, 1.0);
	graze *= graze * graze * graze;
	float sharp = clamp(dot(mirrored, SUN), 0.0, 1.0);
	float broad = sharp * sharp * sharp * sharp;
	vec3 gloss = (air(mirrored) * under * 0.26 * (0.026 + 0.24 * graze) + uSunlight * sunny * (0.7 * broad * broad * broad * broad * broad + 0.3 * broad) * (0.026 + 0.85 * graze)) * hollow;
	color = vec4(tone((bark * light + gloss) * vFar.w + vFar.rgb) + dither(gl_FragCoord.xy) / 255.0, vCover);
}`;

export const BLADE = `${HEAD}
layout(location = 0) in vec4 aBlade;
layout(location = 1) in vec4 aTuft;
out vec4 vInk;
${DAPPLE}
${NOOK}
void main() {
	float key = fract(aTuft.w * 7.31 + aBlade.z * 0.618);
	float turn = (aTuft.w + aBlade.z * 0.37) * TAU;
	vec2 heading = vec2(cos(turn), sin(turn));
	vec3 root = vec3(aTuft.x, 0.0, aTuft.y) + vec3(heading.x, 0.0, heading.y) * (0.012 + 0.05 * key);
	float tall = aTuft.z * (0.55 + 0.6 * key);
	float breeze = sin(dot(root.xz, vec2(1.1, 0.7)) - uClock.x * 2.1) + 0.5 * sin(dot(root.xz, vec2(-2.3, 3.1)) - uClock.x * 4.6);
	vec3 tip = root + vec3(heading.x * 0.5 * tall, tall, heading.y * 0.5 * tall) + vec3(uWind.x, 0.0, uWind.y) * 0.205 / (1.0 + 0.12 * length(uWind)) * tall * (0.5 + 0.5 * breeze);
	float depth = max(dot(root - uEye, uAhead), 0.1);
	vec4 spot = project(root);
	if (depth < 0.6 || abs(spot.x) > spot.w * 1.04 || abs(spot.y) > spot.w * 1.1) {
		vInk = vec4(0.0);
		gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
		return;
	}
	float real = 0.0032 + 0.0016 * key;
	float wide = max(real, 0.55 * uPixel * depth);
	vec3 place = mix(root, tip, aBlade.y) + uRight * aBlade.x * wide;
	gl_Position = project(place);
	vec3 dir = normalize(place - uEye);
	float sun = sunOn(root, 1.6);
	sun *= mix(0.55, 1.0, sun);
	float against = 0.5 + 0.5 * dot(normalize(dir.xz), SUNWARD);
	vec3 blade = uGrass * mix(vec3(0.66, 0.84, 0.72), vec3(1.24, 1.08, 0.74), key);
	vec3 light = blade * uSkylight * (0.25 + 0.6 * aBlade.y) * openAbove(root.xz);
	light += uSunlight * sun * blade * (0.2 + aBlade.y * mix(0.4, 1.0, against)) * vec3(1.04, 1.0, 0.7);
	float far = length(place - uEye);
	light = mix(light, air(vec3(dir.x, 0.0, dir.z)), 1.0 - exp(-max(far - 10.0, 0.0) * uHaze)) + veil(dir);
	vInk = vec4(light, clamp(real / wide * 1.6, 0.0, 1.0));
}`;

export const BLADE_INK = `${HEAD}
in vec4 vInk;
out vec4 color;
void main() { color = vec4(tone(vInk.rgb), vInk.a); }`;

const PETAL_POSE = `
void lay(vec3 pose, out vec3 across, out vec3 along) {
	float ct = cos(pose.x), st = sin(pose.x);
	float cl = cos(pose.y), sl = sin(pose.y);
	float cr = cos(pose.z), sr = sin(pose.z);
	vec3 a = vec3(ct, 0.0, st);
	vec3 b = vec3(-st * cl, sl, ct * cl);
	across = a * cr + b * sr;
	along = b * cr - a * sr;
}
float sunOnPetal(vec3 at) { return max(sunOn(at, 0.6), 0.55 * smoothstep(0.3, 1.6, at.y)); }`;

const PETAL_LIGHT = `
vec3 petalLight(vec3 at, float low, float seed, float aloft, vec3 normal, float sun, float open) {
	vec3 petal = mix(uBlossom, uFlying, 0.6 * exp(-low * 4.0) + 0.1 * seed);
	float facing = dot(normal, SUN);
	vec3 lamp = uNight * uBounce * exp(-dot(at.xz, at.xz) / 16.0) * mix(0.34, 0.7, aloft);
	vec3 light = mix(petal, uFlying, (0.6 - 0.35 * uStorm) * aloft) * (uSkylight * (0.75 + 0.25 * normal.y) * open + lamp);
	return light + uSunlight * sun * 0.66 * (petal * (max(facing, 0.0) * 0.9 + 0.06) + mix(min(petal, uLying), uFlying, 0.85 * aloft) * (max(-facing, 0.0) * 0.6 + 0.06));
}`;

export const PETAL = `${HEAD}
layout(location = 0) in vec4 aAt;
layout(location = 1) in vec4 aPose;
centroid out vec2 vSpot;
centroid out vec3 vPlace;
flat out vec3 vNormal;
flat out vec4 vLit;
${DAPPLE}
${NOOK}
${PETAL_POSE}
void main() {
	vec2 corner = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1)) * 2.0 - 1.0;
	vec3 across, along;
	lay(aPose.xyz, across, along);
	float depth = max(dot(aAt.xyz - uEye, uAhead), 0.1);
	float size = max(aAt.w, 0.75 * uPixel * depth);
	vec3 off = (across * corner.x * 0.82 + along * corner.y) * size;
	vec3 path = aPose.w < 1.0 || aAt.y < 0.1 ? vec3(0.0) : vec3(uWind.x, -0.9, uWind.y) * 0.011;
	vPlace = aAt.xyz + off + path * dot(normalize(off), normalize(path + 1e-6));
	vSpot = corner;
	vNormal = cross(across, along);
	float lain = aPose.w < 1.0 ? smoothstep(0.0, 0.12, min((uOpened - 1.1) / 2.8, 1.2 * uAmount) - 0.88 * fract(aPose.x * 9.7)) : 1.0;
	float shown = clamp(aAt.w / max(size, 1e-5) * 1.3, 0.0, 1.0) * smoothstep(2.0, 2.6, depth) * lain;
	vLit = vec4(sunOnPetal(aAt.xyz), aPose.w * (aAt.y < 0.1 ? openAbove(aAt.xz) : 1.0), shown, fract(aPose.x * 3.7));
	gl_Position = aAt.w <= 0.0 ? vec4(0.0, 0.0, 2.0, 1.0) : project(vPlace);
}`;

export const PETAL_INK = `${HEAD}
${SHOW}
${PETAL_LIGHT}
centroid in vec2 vSpot;
centroid in vec3 vPlace;
flat in vec3 vNormal;
flat in vec4 vLit;
out vec4 color;
void main() {
	float low = vSpot.y * 0.5 + 0.5;
	float wide = 0.98 * pow(max(low, 0.0), 0.55) * sqrt(max(1.0 - pow(max(low - 0.45, 0.0) / 0.56, 2.4), 0.0));
	float notch = 0.13 * (1.0 - smoothstep(0.0, 0.26, abs(vSpot.x)));
	float edge = min(wide - abs(vSpot.x), 1.0 - notch - low);
	float cover = clamp(edge / max(fwidth(edge), 1e-3) + 0.5, 0.0, 1.0) * vLit.z;
	if (cover < 0.05) discard;
	vec3 from = vPlace - uEye;
	float far = length(from);
	vec3 dir = from / far;
	vec3 normal = normalize(vNormal * (dot(vNormal, dir) > 0.0 ? -1.0 : 1.0) + vec3(0.5 * vSpot.x, 0.0, 0.0));
	color = show(petalLight(vPlace, low, vLit.w, smoothstep(0.1, 0.4, vPlace.y), normal, vLit.x, vLit.y), dir, far, cover);
}`;

const bench = (top: string) => `${top}
layout(location = 0) in vec3 aAt;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in float aKind;
out vec3 vPlace;
out vec3 vNormal;
out float vKind;
void main() {
	vPlace = aAt;
	vNormal = aNormal;
	vKind = aKind;
	gl_Position = project(aAt);
}`;
export const BENCH = bench(HEAD);
export const BENCH_BAKED = bench(BAKED);

export const BENCH_INK = `${HEAD}
${SHOW}
in vec3 vPlace;
in vec3 vNormal;
in float vKind;
out vec4 color;
uniform sampler2D uGrain;
${DAPPLE}
void main() {
	vec3 from = vPlace - uEye;
	float far = length(from);
	vec3 dir = from / far;
	vec3 normal = normalize(vNormal);
	normal *= dot(normal, dir) > 0.0 ? -1.0 : 1.0;
	float facing = dot(normal, SUN);
	bool isCloth = vKind < 0.5;
	vec4 past = shadeOver(vPlace, 0.8);
	float sun = past.r * past.g * past.a * (isCloth && facing > 0.0 ? 1.0 : past.b);
	vec4 felt = texture(uGrain, vPlace.xz * 1.7 + vPlace.y);
	float hem = 1.0 - smoothstep(0.004, 0.012, abs(vPlace.y - 0.216));
	vec3 cloth = vec3(0.48, 0.026, 0.025) * (0.84 + 0.32 * felt.b) * (1.0 - 0.45 * hem) * (1.0 - 1.4 * vKind);
	vec3 timber = vec3(0.075, 0.045, 0.034) * (0.7 + 0.6 * felt.a);
	bool isChina = vKind > 1.5;
	vec3 skin = isCloth ? cloth : isChina ? vec3(0.72, 0.74, 0.76) : timber;
	float under = isCloth || vPlace.y > 0.42 ? 0.82 : 0.3;
	float open = max(dot(normal, normalize(vec3(-0.5, 0.75, 0.42))), 0.0);
	vec3 light = skin * uSkylight * (0.16 + 1.15 * open * open) * under;
	light += skin * uBounce * (0.5 - 0.5 * normal.y) * 0.3;
	light += uSunlight * sun * skin * (max(facing, 0.0) * (isCloth ? 0.34 + 0.66 * normal.y : 1.0) + (isCloth ? 0.09 : isChina ? 0.16 : 0.0) * max(-facing, 0.0));
	float graze = pow(1.0 - clamp(-dot(dir, normal), 0.0, 1.0), 3.0);
	light += (isCloth ? vec3(0.5, 0.1, 0.1) : isChina ? vec3(1.4) : vec3(0.2)) * graze * (uSkylight * 0.35 + uSunlight * sun * 0.18);
	if (isChina) light = mix(light, light * vec3(0.2, 0.32, 0.62), 1.0 - smoothstep(0.05, 0.1, abs(fract(vPlace.y * 21.0) - 0.5)));
	color = show(light, dir, far, 1.0);
}`;

export const SPREAD = `${HEAD}
${DITHER}
${HASH}
in vec2 vAt;
out vec4 color;
uniform sampler2D uFar;
float glitter(float chance) {
	vec2 at = gl_FragCoord.xy / (max(uHeight / 1080.0, 1.0) * vec2(8.0, 3.0));
	at.x += 8.0 * hash(vec2(3.0, floor(at.y)));
	vec2 cell = floor(at);
	float key = hash(cell);
	float beat = uClock.y * (1.1 + 1.7 * key) + 9.0 * key;
	float flash = fract(beat);
	float lot = hash(cell + 7.0 * floor(beat));
	if (lot > 2.6 * chance) return 0.0;
	vec3 luck = fract(lot * vec3(97.0, 211.0, 401.0));
	float strong = luck.z * luck.z;
	vec2 off = (at - cell - 0.3 - 0.4 * luck.xy) / mix(vec2(0.17, 0.26), vec2(0.32, 0.38), strong);
	return (0.6 + 0.4 * strong) * smoothstep(0.0, 0.15, flash) * (1.0 - smoothstep(0.15, 0.6, flash)) * exp(-dot(off, off));
}
void main() {
	vec4 far = texture(uFar, vAt * 0.5 + 0.5);
	color = vec4(far.rgb + dither(gl_FragCoord.xy) / 255.0, 1.0);
	if (far.a < 0.99) color.rgb += (1.0 - color.rgb) * min(uSunlight * uGlare * 0.5, 1.0) * glitter(1.0 - far.a);
}`;

const REACH_OF_CARD = [
	[76, 76, 69, 86, 83, 84],
	[73, 75, 77, 78, 75, 73],
	[78, 67, 73, 74, 72, 67],
	[81, 75, 72, 70, 78, 67],
	[82, 77, 83, 81, 70, 75],
	[79, 70, 78, 74, 76, 73],
	[68, 79, 84, 65, 71, 83],
	[78, 68, 74, 73, 76, 65],
	[77, 77, 81, 68, 75, 75],
	[71, 67, 74, 73, 65, 70],
	[87, 89, 83, 90, 66, 74],
	[66, 78, 91, 60, 80, 73],
	[78, 83, 51, 87, 71, 78],
	[79, 83, 55, 67, 73, 61],
	[78, 79, 52, 83, 72, 71],
	[63, 80, 53, 76, 72, 69],
].flat();

const cluster = (top: string) => `${top}
layout(location = 0) in vec4 aAt;
layout(location = 1) in vec4 aLit;
layout(location = 2) in vec4 aKind;
${MIST}
${HAZED}
out vec2 vSkin;
out vec3 vPlace;
out vec4 vFar;
flat out vec4 vSun;
flat out vec4 vTop;
flat out vec4 vLit;
${SWAY}
const float REACH[${REACH_OF_CARD.length}] = float[](${REACH_OF_CARD.map((reach) => glf(reach / 100)).join(", ")});
vec2 cornerOf(int cell, int k, float spare) {
	int side = k % 2 == 0 ? k / 2 : 5 - k / 2;
	float turn = (float(side) + 0.75) * TAU / 6.0;
	vec2 way = vec2(cos(turn), sin(turn));
	float reach = REACH[cell * 6 + side] + spare;
	float next = REACH[cell * 6 + (side + 1) % 6] + spare;
	return way * reach + vec2(-way.y, way.x) * (next - 0.5 * reach) * 1.1547;
}
void main() {
	float cell = floor(aKind.x * 255.0 + 0.5);
	bool isLeaf = cell > ${glf(FIRST_LEAF - 0.5)};
	float open = smoothstep(aLit.w - 0.02, aLit.w + 0.16, uOpened);
	float amount = isLeaf ? uLeaves : uAmount;
	float kept = smoothstep(0.0, 0.06, amount * 1.06 - aKind.w);
	float size = aAt.w * mix(isLeaf ? 0.6 : 0.4, 1.0, open) * kept * (0.86 + 0.14 * amount) * (BAKING ? uGrow : smoothstep(1.8, 2.8, dot(aAt.xyz - uEye, uAhead)));
	float blur = BAKING ? 0.06 : 0.01 + 0.35 * uPixel * dot(aAt.xyz - uEye, uAhead) / max(size, 1e-4);
	vec2 corner = cornerOf(int(cell), gl_VertexID, min(blur, 0.12));
	float roll = aKind.y * TAU;
	if (isLeaf) {
		vec3 outward = aAt.xyz - vec3(-0.4, 3.0, 0.0);
		outward.y = abs(outward.y) + 1.2;
		float flutter = BAKING ? 0.0 : 0.09 * sin(uClock.x * 3.7 + aKind.z * 40.0) * min(length(uWind), 2.5);
		roll = atan(-dot(outward, uRight), dot(outward, uUp)) + (aKind.y - 0.5) * 2.6 + flutter;
	}
	vec2 spin = vec2(cos(roll), sin(roll));
	vec3 cardX = uRight * spin.x + uUp * spin.y;
	vec3 cardY = uUp * spin.x - uRight * spin.y;
	vPlace = aAt.xyz + sway(aAt.xyz, aLit.z) + (cardX * corner.x + cardY * (corner.y + (isLeaf ? 0.7 : 0.0))) * size;
	gl_Position = project(vPlace);
	vSkin = (vec2(mod(cell, 4.0), floor(cell / 4.0)) + 0.5 + corner * 0.5) * 0.25;

	float fleck = smoothstep(-0.1, 0.1, max(aLit.x, 0.28 * smoothstep(2.0, 3.6, aAt.y)) - 0.08 - fract(aKind.z * 7.13) + 0.05 * sin(uClock.x * 0.9 + aKind.z * 40.0));
	float sunny = mix(aLit.x * aLit.x * (1.5 - 0.5 * aLit.x), fleck, 0.75) * mix(0.16, 1.0, smoothstep(2.4, 3.2, aAt.y));
	float below = mix(0.5, 1.25 * (1.0 - smoothstep(2.0, 9.5, aAt.y)) * exp(-0.012 * dot(aAt.xz, aAt.xz)), uNight);
	float nearSun = pow(max(dot(normalize(aAt.xyz - uEye), SUN), 0.0), 14.0);
	vSun = vec4(dot(cardX, SUN), dot(cardY, SUN), -dot(uAhead, SUN), (sunny + 0.2 * nearSun) * mix(0.75, 1.5, nearSun));
	vTop = vec4(cardX.y, cardY.y, -uAhead.y, mix(0.36, 1.25, aLit.y));
	vLit = vec4(aLit.x, below, aKind.z, 1.0 - open);
	vFar = hazed(vPlace, gl_Position);
}`;
export const CLUSTER = cluster(HEAD);
export const CLUSTER_BAKED = cluster(BAKED);

export const CLUSTER_INK = `${HEAD}
in vec2 vSkin;
in vec4 vFar;
flat in vec4 vSun;
flat in vec4 vTop;
flat in vec4 vLit;
out vec4 color;
uniform sampler2D uForm;
uniform sampler2D uDye;
const vec3 STAMEN = vec3(0.88, 0.64, 0.42);
const vec3 STALK = vec3(0.2, 0.105, 0.06);
void main() {
	vec4 form = texture(uForm, vSkin, -0.6);
	float cover = clamp((form.a - 0.4) / max(fwidth(form.a), 0.02) + 0.5, 0.0, 1.0);
	if (cover < 0.04 || form.a < 0.1) discard;
	vec4 dye = clamp(texture(uDye, vSkin, -0.6) / form.a, 0.0, 1.0);
	vec2 tilt = form.xy / form.a * 2.0 - 1.0;
	vec3 normal = vec3(tilt, sqrt(max(1.0 - dot(tilt, tilt), 0.05)));
	float facing = dot(normal, vSun.xyz);
	float up = dot(normal, vTop.xyz);
	float layers = max(form.z / form.a * 8.0, 1.0);

	vec3 deep = uBlossom * uBlossom;
	vec3 petal = mix(uBlossom * mix(vec3(1.0), vec3(1.0, 0.9, 0.95), vLit.z * 0.25), deep * vec3(0.86, 0.2, 0.34), min(dye.r + 0.8 * vLit.w, 1.0) * 0.8);
	vec3 other = mix(mix(petal, STAMEN, min(dye.g * 2.0, 1.0)), STALK, max(dye.g * 2.0 - 1.0, 0.0));
	vec3 flesh = mix(petal, other, smoothstep(0.1, 0.6, dye.g));
	float leaf = smoothstep(0.25, 0.75, dye.b);
	float youth = clamp(dye.r + 0.7 * smoothstep(0.6, 1.0, vLit.z), 0.0, 1.0);
	vec3 bronze = vec3(1.9, 0.62, 0.5) * dot(uLeaf, vec3(0.4, 0.5, 0.1));
	flesh = mix(flesh, mix(uLeaf * mix(vec3(0.72, 0.9, 0.7), vec3(1.15, 1.1, 1.0), dye.r), bronze, youth * youth * 0.7) * 0.72, leaf);

	vec3 through = mix(mix(vec3(1.0), uBlossom, 0.7), vec3(0.8, 0.9, 1.5), leaf) * exp(-0.24 * (layers - 1.0)) * (0.46 + 0.62 * max(-facing, 0.0));
	vec3 around = uSkylight * vec3(0.97, 1.0, 1.05) * vTop.w * (0.62 + 0.38 * up) + uBlossom * uSunlight * 0.062 * (0.5 + vLit.x) + uBounce * vLit.y * (0.5 - 0.5 * up);
	vec3 light = uSunlight * vSun.w * (max(facing, 0.0) * 0.85 + through) + mix(0.42, 1.0, dye.a) * around;
	color = vec4(tone(flesh * light * vFar.w + vFar.rgb), cover);
}`;

export const NEAR = `${HEAD}
layout(location = 0) in vec4 aAt;
layout(location = 1) in vec4 aPose;
out vec2 vSpot;
flat out vec4 vInk;
${DAPPLE}
${HASH}
${PETAL_POSE}
${PETAL_LIGHT}
const vec3 SKY_BOX = vec3(8.0, 6.0, 8.0);
void squall(vec2 corner) {
	vInk = vec4(0.5 * tone(uZenith), uAspect > 1.0 && uWordsTop > -0.99 ? 0.3 * uStorm : 0.0);
	vSpot = corner;
	gl_Position = vec4(vec2(-0.62, uWordsTop - 0.32) + corner * vec2(0.9, 0.84), -1.0, 1.0);
}
void rain(vec2 corner) {
	float drop = float(gl_InstanceID);
	vec3 lot = vec3(hash(vec2(drop, 3.0)), hash(vec2(drop, 17.0)), hash(vec2(drop, 29.0)));
	vec3 middle = uEye + uAhead * 4.6;
	vec3 at = lot * SKY_BOX + vec3(uDriftX, -7.2 * uClock.y, uDriftZ) - middle;
	at = middle + (fract(at / SKY_BOX) - 0.5) * SKY_BOX;
	float depth = dot(at - uEye, uAhead);
	vec3 path = vec3(uWind.x, -7.2, uWind.y) * 0.024;
	vec2 slant = vec2(dot(path, uRight), dot(path, uUp));
	float reach = length(slant);
	slant /= reach;
	float wide = max(0.0012, 0.75 * uPixel * depth);
	vec2 off = slant * corner.y * (0.5 * reach + wide) + vec2(slant.y, -slant.x) * corner.x * wide;
	vInk = vec4(tone(uSkylight * 1.4 + uBounce * 0.3), 0.55 * uStorm * min(0.0024 / wide, 1.0) * smoothstep(0.8, 1.6, depth) * (1.0 - smoothstep(5.6, 8.4, depth)));
	vSpot = corner;
	gl_Position = depth < 0.8 ? vec4(0.0, 0.0, 2.0, 1.0) : project(at + uRight * off.x + uUp * off.y);
}
void main() {
	vec2 corner = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1)) * 2.0 - 1.0;
	if (aAt.w < 0.0) {
		if (gl_InstanceID == 0) squall(corner);
		else rain(corner);
		return;
	}
	vec3 across, along;
	lay(aPose.xyz, across, along);
	float depth = dot(aAt.xyz - uEye, uAhead);
	float shown = (1.0 - smoothstep(2.0, 2.6, depth)) * smoothstep(1.0, 1.5, depth);
	float blur = 0.016 * (1.0 - depth / 4.0);
	vec2 a = vec2(dot(across, uRight), dot(across, uUp)) * 0.82 * aAt.w;
	vec2 b = vec2(dot(along, uRight), dot(along, uUp)) * aAt.w;
	vec2 spread = a * a + b * b + blur * blur;
	vec2 slant = vec2(0.5 * (spread.x - spread.y) + 1e-9, a.x * a.y + b.x * b.y);
	vec2 radius = sqrt(max(0.5 * (spread.x + spread.y) + length(slant) * vec2(1.0, -1.0), 0.0)) * 1.12;
	float turn = 0.5 * atan(slant.y, slant.x);
	vec2 off = corner * radius;
	vec3 place = aAt.xyz + uRight * (off.x * cos(turn) - off.y * sin(turn)) + uUp * (off.x * sin(turn) + off.y * cos(turn));
	vec3 dir = normalize(aAt.xyz - uEye);
	vec3 normal = cross(across, along);
	normal *= dot(normal, dir) > 0.0 ? -1.0 : 1.0;
	vInk = vec4(tone(petalLight(aAt.xyz, 0.6, fract(aPose.x * 3.7), 1.0, normal, sunOnPetal(aAt.xyz), aPose.w) + veil(dir)), shown * 0.9);
	vSpot = corner;
	gl_Position = aAt.w * shown <= 0.0 ? vec4(0.0, 0.0, 2.0, 1.0) : project(place);
}`;

export const NEAR_INK = `${HEAD}
in vec2 vSpot;
flat in vec4 vInk;
out vec4 color;
void main() {
	float reach = length(vSpot);
	color = vec4(vInk.rgb, vInk.a * (1.0 - smoothstep(0.42, 1.0, reach)));
}`;

export const CLUSTER_SHADE = `${HEAD}
in vec2 vSkin;
out vec4 color;
uniform sampler2D uForm;
void main() {
	if (texture(uForm, vSkin).a < 0.4) discard;
	color = vec4(0.62);
}`;

export const BRANCH_SHADE = `${HEAD}
out vec4 color;
void main() { color = vec4(1.0); }`;

export const BENCH_SHADE = `${HEAD}
in float vKind;
out vec4 color;
void main() { color = vKind > 1.5 ? vec4(0.0, 0.0, 0.0, 1.0) : vec4(0.0, 0.0, 1.0, 0.0); }`;

export const CLUSTER_GROVE = `${HEAD}
in vec2 vSkin;
in vec3 vPlace;
flat in vec4 vTop;
flat in vec4 vLit;
out vec4 color;
uniform sampler2D uForm;
uniform vec3 uToward;
void main() {
	if (vPlace.y < 2.7 || texture(uForm, vSkin).a < 0.36) discard;
	vec3 outward = normalize(vPlace - vec3(-0.4, 3.6, 0.0));
	float lit = smoothstep(-0.3, 0.6, dot(outward, uToward));
	color = vec4(lit * (0.7 + 0.3 * vLit.z), (vTop.w - 0.36) / 0.89, 0.0, 1.0);
}`;

export const BRANCH_GROVE = `${HEAD}
centroid in vec3 vPlace;
centroid in vec3 vNormal;
out vec4 color;
uniform vec3 uToward;
void main() {
	color = vec4(max(dot(normalize(vNormal), uToward), 0.0), 1.0 - smoothstep(0.4, 3.6, vPlace.y), 1.0, 1.0);
}`;

const PLACES = `
const vec2 ACROSS = vec2(${ACROSS.join(", ")});
const vec2 ALONG = vec2(${-ACROSS[1]}, ${ACROSS[0]});
const float EDGE = ${glf(EDGE)};`;

const MEADOW = `${PLACES}
${NOOK}
uniform sampler2D uGrain;
uniform sampler2D uTurf;
vec3 meadow(vec2 at, vec3 dir) {
	vec4 broad = textureLod(uGrain, at * 0.061, 1.0);
	vec4 tuft = texture(uGrain, at * 0.31);
	vec4 turf = texture(uTurf, at / ${glf(TURF_LONG)});
	float wave = textureLod(uGrain, (at - vec2(uDriftX, uDriftZ)) * 0.0625, 1.5).g - 0.5;
	float sun = sunOn(vec3(at.x, 0.0, at.y), 0.8) * (1.0 - 0.6 * (1.0 - shadeAt(at, 5.6).g) * clamp(uOpened, 0.0, 1.0));
	vec3 blade = uGrass * mix(vec3(0.7, 0.86, 0.78), vec3(1.2, 1.05, 0.74), clamp(0.55 * turf.g + 0.9 * (broad.g - 0.25), 0.0, 1.0)) * (0.24 + 1.3 * turf.r) * (0.45 + 1.1 * smoothstep(0.3, 0.72, 0.6 * tuft.g + 0.4 * tuft.b)) * (1.0 + min(0.55 * length(uWind), 2.4) * wave);
	blade = mix(blade, vec3(0.12, 0.09, 0.055) * (0.4 + turf.r), smoothstep(0.55, 0.75, broad.b + 0.5 * (broad.a - 0.5)) * 0.55);
	float against = 0.5 + 0.5 * dot(normalize(dir.xz), SUNWARD);
	vec3 skylight = uSkylight * openAbove(at);
	vec3 light = blade * skylight * 0.7 + uSunlight * sun * blade * (0.26 + vec3(0.62, 0.6, 0.36) * against);
	float crown = exp(-dot(at, at) / 46.0);
	float carpet = clamp(crown * 1.15 + 2.0 * (broad.r - 0.5) + 1.1 * (broad.g - 0.5) + 0.03 + 0.6 * exp(-max(length(at) - 0.55, 0.0) / 0.35), 0.0, 1.0) * smoothstep(1.1, 3.9, uOpened) * min(1.2 * uAmount, 1.0);
	float fallen = max(turf.b * smoothstep(0.02, 0.4, carpet), turf.a * smoothstep(0.42, 0.95, carpet));
	vec3 pink = uLying * uSunlight * 0.07 * crown;
	light += blade * pink;
	vec3 petal = mix(uBlossom, uLying, 0.85) * (skylight * 0.95 + pink * 1.4 + uSunlight * sun * (0.12 + 0.07 * against));
	vec3 lamp = uNight * uBounce * exp(-dot(at, at) / 11.0) * 0.34;
	return mix(light + blade * lamp * 2.0, petal + uBlossom * lamp, clamp(fallen * 1.1, 0.0, 1.0));
}`;

export const GROUND = `${HEAD}
${PLACES}
out vec3 vPlace;
void main() {
	vec2 at = vec2(gl_VertexID & 1, gl_VertexID >> 1);
	vec2 spot = ALONG * mix(-120.0, 120.0, at.x) + ACROSS * mix(-23.8, EDGE, at.y);
	vPlace = vec3(spot.x, 0.0, spot.y);
	gl_Position = project(vPlace);
}`;

export const GROUND_INK = `${HEAD}
${SHOW}
in vec3 vPlace;
out vec4 color;
${DAPPLE}
${MEADOW}
float shore(float along) { return EDGE - 0.3${SHORE.map(([reach, pace, shift]) => ` - ${glf(reach)} * sin(along * ${glf(pace)} + ${glf(shift)})`).join("")}; }
void main() {
	float inland = shore(dot(vPlace.xz, ALONG)) - dot(vPlace.xz, ACROSS);
	float cover = clamp(inland / max(fwidth(inland), 1e-4) + 0.5, 0.0, 1.0);
	vec3 from = vPlace - uEye;
	float far = length(from);
	vec3 dir = from / far;
	color = show(meadow(vPlace.xz, dir), dir, far, cover);
}`;

const VIEW = `${PLACES}
uniform sampler2D uGrain;
uniform sampler2D uGrove;
const float LEVEL = ${glf(LEVEL)};
const float BANK = ${glf(BANK)};
float mipFor(float texelsPerRadian) { return log2(max(texelsPerRadian * 2.0 * uPixel, 1.0)); }
vec3 skylightAfar() { return uSkylight * mix(0.36, 1.0, uYonder); }

vec3 sky(vec3 dir) {
	float closer = 1.0 / (max(dir.y, 0.0) + 0.24);
	vec2 at = dir.xz * closer;
	vec2 drift = vec2(uDriftX, uDriftZ) * 0.00125;
	vec4 a = textureLod(uGrain, at * 0.075 - drift, mipFor(38.0 * closer * closer));
	vec4 b = textureLod(uGrain, at * vec2(0.19, 0.24) - drift * 2.0 + vec2(0.0, 0.31), mipFor(123.0 * closer * closer));
	float mass = a.r * 0.62 + b.g * 0.38;
	float cloud = smoothstep(0.6 - 0.4 * uCloud, 0.8 - 0.2 * uCloud, mass + 0.24 * (b.a - 0.5)) * smoothstep(0.02, 0.3, dir.y);
	float mu = clamp(dot(dir, SUN), 0.0, 1.0);
	vec3 lit = mix(uHorizon, uZenith, mix(0.2, 0.86, uStorm * smoothstep(0.1, 0.36, dir.y + 0.24 * (a.g - 0.5)))) * 1.16 + uSunlight * 0.14 * pow(mu, 5.0);
	vec3 base = air(dir);
	vec3 clouded = mix(base, mix(lit, uZenith * 0.72 + uHorizon * 0.1, uCloud * smoothstep(0.45 - 0.06 * uStorm, 0.8 - 0.18 * uStorm, mass) * (0.8 + 0.2 * uStorm)), cloud * 0.85);
	vec3 sun = (1.0 - uNight) * (1.0 - uStorm) * uGlare * uSunlight * (0.8 * exp2(log2(max(mu, 0.001)) * 2600.0) + 6.0 * smoothstep(0.99985, 0.99995, mu));
	vec3 moon = uNight * smoothstep(0.99968, 0.99978, mu) * vec3(1.5, 1.42, 1.24) * (0.72 + 0.5 * a.g);
	return clouded + sun * (1.0 - 0.97 * cloud) + moon;
}
float ridge(float turn, vec4 at) {
	return at.x + at.y * sin(turn * 3.0 + at.z) + 0.45 * at.y * sin(turn * 7.0 + at.w) + 0.16 * at.y * sin(turn * 17.0 + at.z * 3.0);
}
vec3 hills(vec3 dir, vec3 behind) {
	float turn = atan(dir.x, -dir.z);
	float rise = dir.y / length(dir.xz);
	float line = uPixel * 2.0;
	vec4 wood = textureLod(uGrain, vec2(turn * 9.0 / TAU, rise * 3.6), mipFor(1843.0));
	float far = ridge(turn, vec4(0.128, 0.034, 0.9, 2.3)) + 0.004 * wood.g;
	float near = ridge(turn, vec4(0.066, 0.026, 3.6, 0.4)) + 0.012 * (wood.b - 0.5);
	float dull = smoothstep(0.4, 1.0, uCloud);
	vec3 haze = air(vec3(dir.x, 0.03, dir.z)) * mix(mix(vec3(0.82, 0.95, 1.06), vec3(0.95, 0.98, 1.0), dull), vec3(1.0), uNight);
	vec3 blue = mix(haze, uSkylight * uYonder * mix(vec3(0.62, 0.86, 1.0), vec3(0.8, 0.88, 0.92), dull), 0.5);
	vec3 green = mix(haze, uSkylight * uYonder * mix(vec3(0.3, 0.46, 0.4), vec3(1.15, 0.86, 0.94), smoothstep(0.56, 0.66, wood.r + 0.14 * wood.b)) * (0.6 + 0.8 * wood.g), 0.6);
	vec3 color = mix(behind, blue, smoothstep(-line, line, far - rise));
	return mix(color, green, smoothstep(-line, line, near - rise));
}
float crossing(vec3 dir) {
	float facing = dot(dir.xz, ACROSS);
	return facing > 0.0 ? max(facing, 0.001) : min(facing, -0.001);
}
vec3 hedge(vec3 behind, vec3 at, vec3 dir) {
	float facing = crossing(dir);
	float reach = ((facing > 0.0 ? 50.0 : -46.0) - dot(at.xz, ACROSS)) / facing;
	float high = at.y + dir.y * reach;
	vec4 bush = textureLod(uGrain, vec2(dot(at.xz + dir.xz * reach, ALONG), high * 1.6) * 0.043, mipFor(22.0 * abs(reach / facing)));
	float line = 2.0 * uPixel * reach;
	float top = 1.2 + 2.6 * bush.r * bush.r + 0.9 * bush.g + 0.7 * bush.b;
	vec3 leaves = uYonder * (uSkylight * vec3(0.3, 0.42, 0.2) * (0.1 + bush.b + 0.8 * bush.g) + uSunlight * vec3(0.05, 0.06, 0.02) * smoothstep(top - 0.7, top, high));
	leaves = mix(leaves, air(vec3(dir.x, 0.02, dir.z)), 1.0 - exp(-reach * uHaze));
	return mix(behind, leaves, smoothstep(-line, line, top - high) * smoothstep(-line, line, high));
}
struct Rows { vec4 fore; vec4 rear; vec2 far; };
Rows lookAcross(vec2 planes, vec3 at, vec3 dir, float soft) {
	const vec2 SHRINK = vec2(1.0, 0.92);
	float facing = crossing(dir);
	vec2 far = (planes - dot(at.xz, ACROSS)) / facing;
	vec2 high = at.y + dir.y * far;
	vec2 along = (dot(at.xz, ALONG) + dot(dir.xz, ALONG) * far) * SHRINK / ${glf(GROVE_LONG)} + vec2(0.0, 0.37);
	vec2 up = (high * SHRINK + 0.35) / ${glf(GROVE_HIGH)};
	vec2 mip = log2(max(${glf(8192 / GROVE_LONG)} * uPixel * SHRINK * abs(far / facing), 1.0)) + vec2(soft, soft + 0.6);
	vec2 shown = step(0.0, far) * step(up, vec2(0.98)) * smoothstep(0.0, 0.2, high) * smoothstep(0.02, 0.09, abs(facing));
	return Rows(textureLod(uGrove, vec2(along.x, up.x), mip.x) * shown.x, textureLod(uGrove, vec2(along.y, up.y), mip.y) * shown.y, abs(far));
}
vec3 bloomed(vec4 part, float front, float far, vec3 dir) {
	vec3 petal = uBlossom * mix(vec3(0.92, 0.72, 0.82), vec3(1.0, 0.94, 0.97), part.r);
	vec3 light = petal * uYonder * (uSkylight * (0.45 + 0.65 * part.g) + uSunlight * mix(part.r * 0.42, 0.08 + 0.5 * part.g, front));
	vec3 bark = vec3(0.1, 0.078, 0.07) * uYonder * (uSkylight * (0.4 + part.g) + uSunlight * mix(part.r, 0.1 + 0.2 * part.g, front));
	light = mix(light, bark, part.b * 0.95);
	return mix(light, air(vec3(dir.x, 0.02, dir.z)), (1.0 - exp(-far * uHaze)) * (1.0 - 0.4 * part.b));
}
vec2 rowsAhead(vec3 dir) { return dot(dir.xz, ACROSS) > 0.0 ? vec2(30.0, 39.0) : vec2(-24.0, -34.0); }
float sunPast(vec2 planes, vec3 at) {
	Rows shade = lookAcross(planes, at, SHADE, 4.0);
	return (1.0 - 0.9 * shade.fore.a) * (1.0 - 0.9 * shade.rear.a);
}
vec3 plant(vec3 color, vec2 planes, vec3 at, vec3 dir, float soft) {
	Rows rows = lookAcross(planes, at, dir, soft);
	vec2 cover = clamp(vec2(rows.fore.a, rows.rear.a) * 1.3, 0.0, 1.0);
	vec4 part = mix(rows.rear / max(rows.rear.a, 0.001), rows.fore / max(rows.fore.a, 0.001), cover.x);
	vec3 trees = bloomed(part, step(planes.x, 0.0), mix(rows.far.y * 1.5, rows.far.x, cover.x), dir);
	return mix(color, trees, 1.0 - (1.0 - cover.x) * (1.0 - cover.y));
}
`;

const RIVER = `
vec4 footprint(vec3 dir, float far) {
	vec2 ray = normalize(vec2(dot(dir.xz, ALONG), dot(dir.xz, ACROSS)));
	return vec4(-ray.y, ray.x, ray / max(-dir.y, 0.0005)) * far * 2.0 * uPixel;
}
vec4 current(vec2 at, vec2 scale, vec2 shift, vec4 slopes) { return textureGrad(uGrain, at * scale + shift, slopes.xy * scale, slopes.zw * scale); }
vec3 mirror(vec3 dir, vec4 slow, vec4 quick) {
	vec2 slope = (slow.gb - 0.5) * 0.12 + (quick.gb - 0.5) * 0.1;
	vec3 mirrored = reflect(dir, normalize(vec3(slope.x, 1.0, slope.y * 1.6)));
	mirrored.y = abs(mirrored.y) + 0.002;
	return mirrored;
}
float sunnyFacets(vec3 dir) {
	vec3 facing = normalize(SUN - dir) * vec3(0.4, 1.0, 1.0);
	return exp(-0.5 * dot(facing.xz, facing.xz) / (facing.y * facing.y * (0.006 + 0.017 * min(length(uWind), 2.0))));
}
vec3 river(vec3 image, vec3 dir, float sun, float facets, vec4 broad, vec4 slow, vec4 quick) {
	float ruffled = smoothstep(0.42, 0.62, 0.7 * broad.r + 0.3 * slow.b);
	float facet = smoothstep(0.42, 0.62, 0.5 * quick.g + 0.5 * slow.b);
	image = mix(image * vec3(0.8, 0.82, 0.88), mix(uZenith, uHorizon, 0.12), 0.04 + 0.18 * facet + 0.28 * ruffled);
	float graze = 0.05 + 0.95 * pow(1.0 - clamp(-dir.y, 0.0, 1.0), 5.0);
	vec3 color = mix(skylightAfar() * vec3(0.08, 0.19, 0.25), image, clamp(graze, 0.0, 0.9) * mix(0.36, 0.6, uCloud));
	color += uSunlight * uGlare * facets * (0.05 + 0.7 * ruffled * facet);
	return mix(color, uLying * (skylightAfar() + uSunlight * 0.2 * sun), 0.75 * smoothstep(0.56, 0.68, broad.a + 0.5 * (slow.g - 0.5)));
}`;

export const BACKDROP = `${HEAD}
in vec2 vAt;
out vec4 color;
${DITHER}
${VIEW}
${RIVER}
vec3 hazed(vec3 paint, vec3 dir, float far) { return mix(paint, air(vec3(dir.x, 0.0, dir.z)), min(1.0 - exp(-max(far, 0.0) * uHaze), 0.62)); }
vec3 field(vec2 at, vec3 dir, float sun) {
	vec4 broad = textureLod(uGrain, at * 0.061, 2.5);
	float strewn = smoothstep(0.42, 0.62, 0.7 * broad.g + 0.3 * broad.a);
	vec3 grass = uGrass * mix(vec3(0.74, 0.88, 0.76), vec3(1.14, 1.04, 0.76), broad.r) * (0.75 + 0.5 * broad.g);
	vec3 petals = mix(uBlossom, uLying, 0.5);
	float against = 0.5 + 0.5 * dot(normalize(dir.xz), SUNWARD);
	return mix(grass * (skylightAfar() * 0.7 + uSunlight * sun * (0.2 + 0.36 * against)), petals * (skylightAfar() * 0.8 + uSunlight * sun * 0.24), 0.04 + 0.24 * strewn);
}
vec3 bankside(float high, vec4 rough) {
	vec3 grass = uGrass * mix(vec3(0.55, 0.7, 0.42), vec3(1.0, 1.05, 0.62), rough.b);
	return mix(vec3(0.05, 0.045, 0.03), grass, smoothstep(LEVEL + 0.02, LEVEL + 0.3, high + 0.3 * (rough.g - 0.5))) * skylightAfar() * 0.85;
}
void main() {
	vec3 dir = normalize(uAhead + uRight * ((vAt.x - uShift.x) * uAspect / uFocal) + uUp * ((vAt.y - uShift.y) / uFocal));
	float dip = min(dir.y, -0.0005);
	float far = -uEye.y / dip;
	float low = (LEVEL - uEye.y) / dip;
	vec2 land = uEye.xz + dir.xz * far;
	vec3 hit = uEye + dir * low;
	vec2 bed = vec2(dot(hit.xz, ALONG), dot(hit.xz, ACROSS));
	vec4 slopes = footprint(dir, low);
	vec2 rows = rowsAhead(dir);
	float inland = dot(land, ACROSS);
	bool isSky = dir.y > -0.0005;
	if (!isSky && inland < EDGE - 1.0 && inland > -20.0 && abs(dot(land, ALONG)) < 90.0) {
		color = vec4(0.0, 0.0, 0.0, 1.0);
		return;
	}
	float reach = (BANK - dot(uEye.xz, ACROSS)) / max(dot(dir.xz, ACROSS), 0.001);
	float high = uEye.y + dir.y * reach;
	float line = 2.0 * uPixel * reach;
	vec4 rough = textureLod(uGrain, vec2(dot(uEye.xz + dir.xz * reach, ALONG) * 0.043, 0.37), 1.0);
	float brow = 0.4 * (rough.g - 0.5) + 0.3 * (rough.b - 0.5);
	float shore = LEVEL + 0.36 * (rough.r - 0.5);
	float wet = step(EDGE - 2.0, bed.y) * clamp((shore - high) / line + 0.5, 0.0, 1.0);
	bool isWater = !isSky && wet > 0.0;

	vec3 from = uEye;
	vec3 ray = dir;
	vec4 broad = vec4(0.5);
	vec4 slow = vec4(0.5);
	vec4 quick = vec4(0.5);
	float facets = 0.0;
	if (isWater) {
		float flow = uClock.y * 0.006;
		slow = current(bed, vec2(0.12, 0.34), vec2(flow, 0.0), slopes);
		quick = current(bed, vec2(0.31, 0.93), vec2(flow * 1.7, 0.4), slopes);
		broad = current(bed, vec2(0.031, 0.14), vec2(flow * 0.6, 0.7), slopes);
		from = vec3(hit.x, LEVEL * 2.0, hit.z);
		ray = mirror(dir, slow, quick);
	}
	vec3 ground = vec3(0.0);
	float sun = 1.0;
	if (!isSky) {
		sun = sunPast(rows, vec3(isWater ? hit.x : land.x, 0.0, isWater ? hit.z : land.y)) * (1.0 - 0.9 * smoothstep(38.0, 48.0, abs(inland)));
		ground = hazed(mix(field(land, dir, sun), bankside(high, rough), step(0.001, dot(dir.xz, ACROSS)) * clamp((brow - high) / line + 0.5, 0.0, 1.0)), dir, 0.5 * far - 5.0);
	}
	if (isWater) facets = wet * sun * sunnyFacets(dir);
	vec3 image = ground;
	if (isSky) image = sky(ray);
	if (isWater) image = air(ray) + veil(ray) * 0.6;
	if (ray.y < 0.42) {
		if (isSky || isWater) image = hills(ray, image);
		image = hedge(image, from, ray);
		image = plant(image, rows, from, ray, isWater ? 1.4 : 0.0);
	}
	if (isWater) image = mix(image, bankside(-0.1, rough), 1.0 - smoothstep(-0.1, 0.1, LEVEL - brow + ray.y * (BANK - bed.y) / max(dot(ray.xz, ACROSS), 0.001)));
	if (isWater) image = mix(ground, hazed(river(image, dir, sun, facets, broad, slow, quick), dir, low * 0.7), wet);
	color = vec4(tone(image + veil(dir)), 1.0 - facets + dither(gl_FragCoord.xy) * 0.33 * step(0.001, facets));
}`;

const STAGE_SIZES = {
	eye: 4,
	right: 4,
	up: 4,
	ahead: 4,
	shift: 4,
	sunlight: 4,
	skylight: 4,
	bounce: 4,
	zenith: 4,
	horizon: 4,
	blossom: 4,
	lying: 4,
	flying: 4,
	grass: 4,
	wind: 4,
	bake: 4,
	hand: 4,
	clock: 4,
	leaf: 4,
	lens: 16,
};
export type Slot = keyof typeof STAGE_SIZES;
export const SLOT = {} as Record<Slot, number>;
export const STAGE_LENGTH = (Object.keys(STAGE_SIZES) as Slot[]).reduce((at, name) => {
	SLOT[name] = at;
	return at + STAGE_SIZES[name];
}, 0);
