import { LAMPS, LONG_NIGHT } from "./eclipse-flare-moon";

export const HELMETS = 7;
export const EYES = 4;
export const DEPTH = Math.log(6.2);
export const FLAME_HEIGHT = 0.147;
export const TREES = [
	{ at: 1.2, tall: 0.0145 },
	{ at: 1.262, tall: 0.0195 },
	{ at: 1.31, tall: 0.012 },
	{ at: 1.53, tall: 0.0175 },
	{ at: 1.582, tall: 0.011 },
	{ at: 1.82, tall: 0.021 },
	{ at: 1.9, tall: 0.0145 },
];

export const SCREEN = `#version 300 es
out vec2 at;
void main() {
	at = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
	gl_Position = vec4(at * 2.0 - 1.0, 0.0, 1.0);
}`;

export const PLATE_SCREEN = `#version 300 es
precision highp float;
uniform float uSeconds;
uniform float uBreath;
flat out vec4 tide;
flat out vec4 wind;

const float REACH = 0.02;

void main() {
	gl_Position = vec4(vec2((gl_VertexID << 1) & 2, gl_VertexID & 2) * 2.0 - 1.0, 0.0, 1.0);
	float flow = fract(uSeconds / ${(LONG_NIGHT / 240).toFixed(1)});
	float share = abs(2.0 * flow - 1.0);
	float keen = 1.0 + 0.7 * (inversesqrt(share * share + (1.0 - share) * (1.0 - share)) - 1.0);
	tide = vec4((flow - 0.5) * REACH, (flow < 0.5 ? flow : flow - 1.0) * REACH, share, fract(uSeconds / ${(LONG_NIGHT / 110).toFixed(1)}));
	wind = vec4(uSeconds * 512.0 / ${LONG_NIGHT.toFixed(1)}, keen, uBreath, fract(uSeconds / ${(LONG_NIGHT / 275).toFixed(1)}));
}`;

const HASH = `
float hash(uvec2 cell, uint salt) {
	uvec2 mixed = (cell + salt * 7919u) * uvec2(1597334673u, 3812015801u);
	uint bits = (mixed.x ^ mixed.y) * 1597334673u;
	bits ^= bits >> 15;
	bits *= 2654435761u;
	return float(bits >> 8) / 16777215.0;
}
`;

export const NOISE = `#version 300 es
precision highp float;
precision highp int;
out vec4 color;
${HASH}
void main() {
	uvec2 cell = uvec2(gl_FragCoord.xy);
	color = vec4(hash(cell, 1u), hash(cell, 2u), hash(cell, 3u), hash(cell, 4u));
}`;

export const PAGE = `#version 300 es
precision highp float;
in vec2 at;
uniform sampler2D uNoise;
uniform vec4 uHelmets[${HELMETS}];
uniform vec4 uStalks[${HELMETS}];
uniform vec4 uEyes[${EYES}];
uniform vec2 uPage;
out vec4 color;

const float TAU = 6.28318531;

float wrap(float angle) {
	return angle - TAU * floor(angle / TAU + 0.5);
}

float grain(vec2 spot, vec2 scale, vec2 shift, vec2 dx, vec2 dy) {
	return textureGrad(uNoise, spot * scale + shift, dx * scale, dy * scale).r - 0.5;
}

float threads(vec2 spot, vec2 seed, vec2 dx, vec2 dy) {
	float broad = grain(spot, vec2(0.021, 0.0009), seed, dx, dy);
	float mid = grain(spot, vec2(0.071, 0.0016), seed.yx, dx, dy);
	float fine = grain(spot, vec2(0.23, 0.0022), seed + 0.37, dx, dy);
	float hair = grain(spot, vec2(0.61, 0.003), seed.yx + 0.71, dx, dy);
	return broad * 0.8 + mid * 0.9 + fine * 0.95 + hair * 1.05;
}

void main() {
	float angle = at.x * TAU;
	float climb = at.y * ${DEPTH.toFixed(6)};
	float r = exp(climb);
	float up = r - 1.0;
	float lowGap = 9.0;
	float highGap = 9.0;
	float lowFoot = 0.0;
	float highFoot = 0.0;
	vec4 low = vec4(0.0);
	vec4 high = vec4(0.0);
	float arch = -1.0;
	float archFoot = 0.0;
	float archLight = 0.0;
	for (int i = 0; i < ${HELMETS}; i++) {
		vec4 helmet = uHelmets[i];
		vec4 stalk = uStalks[i];
		float bend = 1.0 - exp(-up * 1.4);
		float center = mix(helmet.x, stalk.x, bend);
		float x = clamp(up / (helmet.z - 1.0), 0.0, 1.0);
		float rest = 1.0 - x;
		float wide = helmet.y * rest * sqrt(rest) * (1.0 + 0.62 * x);
		float off = wrap(angle - center);
		float edge = abs(off) - wide;
		if (edge < 0.0) {
			float steep = (helmet.z - 1.0) / (1.15 * helmet.y);
			float tall = steep * x / (1.0 + (steep - 1.0) * x);
			float side = off / wide;
			float level = (1.0 - tall * tall) * (1.0 - side * side);
			if (level > arch) {
				arch = level;
				archFoot = helmet.x + helmet.y * sqrt(max(1.0 - level, 0.0));
				archLight = helmet.w;
			}
		} else if (off > 0.0) {
			if (edge < lowGap) {
				lowGap = edge;
				lowFoot = helmet.x + helmet.y;
				low = vec4(helmet.w, stalk.yzw);
			}
		} else if (edge < highGap) {
			highGap = edge;
			highFoot = helmet.x - helmet.y;
			high = vec4(helmet.w, stalk.yzw);
		}
	}
	float whorl = 0.0;
	float whorlFoot = 0.0;
	float cavity = 1.0;
	for (int i = 0; i < ${EYES}; i++) {
		vec4 eye = uEyes[i];
		vec2 off = vec2(wrap(angle - eye.x) * r / eye.y, (up - eye.z) / eye.w);
		off.x += 0.45 * sin(eye.x * 9.0) * off.y * (1.0 - 0.6 * off.y);
		float ring = length(off) * (1.0 + 0.1 * sin(atan(off.y, off.x) * 3.0 + eye.x * 20.0));
		if (ring < 1.0) {
			whorl = 1.0 - smoothstep(0.45, 1.0, ring);
			whorlFoot = eye.x + 0.16 * ring;
			cavity = 1.0 - 0.42 * exp(-ring * ring * 7.0) + 0.16 * exp(-(ring - 0.62) * (ring - 0.62) * 40.0);
		}
	}
	bool closed = arch >= 0.0;
	float share = lowGap / (lowGap + highGap);
	float span = highFoot - lowFoot;
	span -= TAU * floor(span / TAU);
	float foot = closed ? archFoot : lowFoot + share * span;
	vec2 spot = vec2(foot, climb);
	vec2 dx = dFdx(spot);
	vec2 dy = dFdy(spot);
	vec2 seed = vec2(uPage.x * 0.618, uPage.x * 0.383);
	float weave = threads(spot, seed, dx, dy);
	if (whorl > 0.0) {
		vec2 loop = vec2(whorlFoot, 0.0);
		weave = mix(weave, 1.25 * threads(loop, seed + 0.13, dFdx(loop), dFdy(loop)), whorl);
	}
	float nearLow = r * lowGap / low.y;
	float nearHigh = r * highGap / high.y;
	float sheath = low.x * exp(-nearLow) + high.x * exp(-nearHigh);
	float hole = 0.3 * exp(-up * 0.8) + 0.05;
	float light = closed
		? archLight * (0.8 + 0.3 * arch) * (1.0 + 0.95 * weave)
		: hole * (1.0 + 1.6 * weave) + sheath * (1.0 + 1.1 * weave);
	color = vec4(max(light, 0.0) * cavity * uPage.y, 0.0, 0.0, uPage.y);
}`;

export const DEVELOP = `#version 300 es
precision highp float;
in vec2 at;
uniform sampler2D uPile;
out vec4 color;

void main() {
	float sum = textureLod(uPile, at, 0.0).r;
	float near = 0.5 * (textureLod(uPile, at, 4.0).r + textureLod(uPile, at, 3.0).r);
	float far = textureLod(uPile, at, 6.0).r;
	float crisp = clamp(sum / max(near, 1e-4), 0.0, 3.0);
	float bulk = clamp(near / max(far, 1e-4), 0.0, 3.0);
	color = vec4(sqrt(clamp(near * 0.5, 0.0, 1.0)), crisp / 3.0, bulk / 3.0, 1.0);
}`;

const SOFT = `
uniform sampler2D uNoise;
vec3 soft(vec2 spot) {
	vec2 cell = floor(spot);
	vec2 part = spot - cell;
	return textureLod(uNoise, (cell + part * part * (3.0 - 2.0 * part) + 0.5) / 512.0, 0.0).rgb;
}
vec3 cloud(vec2 spot) {
	return 0.5 * soft(spot) + 0.25 * soft(spot * 2.03 + 11.0) + 0.125 * soft(spot * 4.01 + 23.0) + 0.0625 * soft(spot * 8.07 + 5.0) + 0.03125 * soft(spot * 16.1 + 41.0);
}
`;

const SEAS = [
	[-16, 34, 17.5, 1],
	[-31, 44, 6, 0.9],
	[17.5, 27, 10.5, 1],
	[26, 11, 9.5, 1],
	[35, 5, 9, 1],
	[59, 17, 6.6, 1],
	[51, -3, 8.5, 0.9],
	[52, -11, 7, 0.85],
	[35, -15, 5.6, 0.95],
	[-16, -20, 9.5, 0.85],
	[-8, -14, 5, 0.6],
	[-23, -10, 6.4, 0.9],
	[-39, -24, 6.6, 1],
	[-40, 16, 10, 0.8],
	[-36, -3, 8, 0.8],
	[-29, 21, 9, 0.95],
	[-44, 34, 9, 0.9],
	[43, 0, 6, 0.85],
	[-31, 7, 8, 0.75],
	[-46, 2, 9, 0.85],
	[-55, 14, 11, 0.95],
	[-57, 28, 11, 1],
	[-58, 42, 9, 0.9],
	[-45, 54, 6, 0.8],
	[-20, 57, 5, 0.75],
	[-2, 58, 5, 0.75],
	[14, 57, 5, 0.7],
	[29, 55, 5, 0.6],
	[3.6, 13, 4.2, 0.4],
	[1.7, 2, 4.4, 0.35],
	[-9, 11, 4.4, 0.35],
	[28, 38, 5, 0.6],
	[86, 13, 5, 0.6],
	[88, -1, 5, 0.6],
	[-68, -5.5, 2.4, 1.1],
	[-9, 51.6, 1.6, 1.1],
	[81, 57, 4, 0.6],
];
const RAYS = [
	[-11, -43, 1, 1],
	[-20, 9.6, 0.42, 0.8],
	[-38, 8, 0.26, 0.7],
	[-47.4, 23.7, 0.2, 1],
	[46.8, 16, 0.2, 0.7],
	[-10, 73, 0.4, 0.5],
	[54, -33, 0.26, 0.7],
	[16, 16.3, 0.1, 0.5],
	[-64, -24.5, 0.16, 0.6],
	[61, -9, 0.12, 0.4],
];
const DEG = Math.PI / 180;
const seenFromEarth = ([lon, lat]: number[]) => [Math.sin(lon * DEG) * Math.cos(lat * DEG), Math.sin(lat * DEG)];
export const SEA_SPOTS = new Float32Array(SEAS.flatMap((sea) => [...seenFromEarth(sea), sea[2] * DEG, sea[3]]));
export const RAY_SPOTS = new Float32Array(RAYS.flatMap((ray) => [...seenFromEarth(ray), ray[2], ray[3]]));

export const MOON = `#version 300 es
precision highp float;
in vec2 at;
out vec4 color;
${SOFT}
uniform vec4 uSeas[${SEAS.length}];
uniform vec4 uRays[${RAYS.length}];

vec3 onGlobe(vec2 spot) {
	return vec3(spot, sqrt(max(1.0 - dot(spot, spot), 0.0)));
}

void main() {
	vec2 disc = (at * 2.0 - 1.0) * 1.02;
	float flat2 = min(dot(disc, disc), 0.9999);
	vec3 n = vec3(disc, sqrt(1.0 - flat2));
	vec2 map = disc * (1.0 + 0.35 * flat2) * 9.0 + 60.0;
	vec3 bent = n + 0.1 * (cloud(map) - 0.48);
	vec3 torn = bent + 0.045 * (cloud(map * 5.0) - 0.48);
	float dry = 1.0;
	for (int i = 0; i < ${SEAS.length}; i++) {
		float far = distance(torn, onGlobe(uSeas[i].xy)) / uSeas[i].z;
		dry *= 1.0 - uSeas[i].w * (1.0 - smoothstep(0.5, 1.4, far));
	}
	float sea = 1.0 - dry;
	float bright = 0.0;
	for (int i = 0; i < ${RAYS.length}; i++) {
		vec3 away = n - onGlobe(uRays[i].xy);
		float far = length(away);
		vec2 spin = normalize(away.xy + 1e-4);
		float spoke = soft(spin * 5.0 + float(i) * 13.0 + 40.0).r * soft(spin * 14.0 + float(i) * 7.0 + 90.0).r;
		float reach = uRays[i].z;
		bright += uRays[i].w * (0.8 * exp(-far * far / (reach * reach * 0.0016)) + 1.5 * spoke * spoke * exp(-far / (reach * 0.5)) + 0.24 * exp(-far / (reach * 0.12)));
	}
	float rough = cloud(map * 3.1).r;
	float fine = cloud(map * 11.0 + 9.0).r;
	float pits = smoothstep(0.62, 0.8, soft(map * 7.0).r) * soft(map * 19.0).r;
	float broad = cloud(map * 0.7 + 31.0).r;
	float land = 0.68 + 0.34 * (broad - 0.48) + 0.2 * (rough - 0.48) + 0.26 * (fine - 0.48) + 0.2 * pits;
	float mare = 0.4 + 0.26 * (broad - 0.48) + 0.12 * (rough - 0.48) + 0.06 * (fine - 0.48);
	float tone = mix(land, mare, sea) + bright * mix(0.36, 0.2, sea);
	color = vec4(clamp(tone, 0.0, 1.0), sea, bright, 1.0);
}`;

const VIEW = `
uniform sampler2D uRimLight;
uniform vec4 uFrame;
uniform vec4 uMoon;
uniform vec4 uLight;
uniform vec4 uInk;

const float TAU = 6.28318531;

vec3 encode(vec3 light) {
	vec3 low = light * 12.92;
	vec3 high = 1.055 * pow(max(light, vec3(0.0031308)), vec3(1.0 / 2.4)) - 0.055;
	return mix(low, high, step(0.0031308, light));
}

float limbAt(vec2 away, float relief) {
	float side = uMoon.x * away.y - uMoon.y * away.x;
	return dot(uMoon.xy, away) + uMoon.z + relief - 0.5 * side * side;
}

float dither() {
	return (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) / 255.0;
}
`;

export const PLATE = `#version 300 es
precision highp float;
${VIEW}
uniform sampler2D uNoise;
uniform sampler2D uCorona;
uniform sampler2D uMoonMap;
uniform sampler2D uFlames;
uniform vec4 uPlanets;
uniform vec3 uCore;
uniform vec3 uRim;
uniform vec3 uSky;
uniform float uGrain;
uniform float uGrove;
uniform float uDeveloped;
flat in vec4 tide;
flat in vec4 wind;
out vec4 color;

const float DEEP = ${DEPTH.toFixed(6)};
const float FLAME = ${FLAME_HEIGHT.toFixed(4)};

float soft(vec2 spot) {
	vec2 cell = floor(spot);
	vec2 part = spot - cell;
	return textureLod(uNoise, (cell + part * part * (3.0 - 2.0 * part) + 0.5) / 512.0, 0.0).r;
}

const vec2 TREES[${TREES.length}] = vec2[${TREES.length}](${TREES.map(({ at, tall }) => `vec2(${at.toFixed(3)}, ${tall.toFixed(4)})`).join(", ")});

float landAt(float side, float height) {
	float across = gl_FragCoord.x / uFrame.w;
	float hill = 0.01 + 0.015 * soft(vec2(across * 3.0, 7.0)) + 0.007 * soft(vec2(across * 11.0, 19.0)) + 0.002 * soft(vec2(across * 47.0, 33.0));
	float land = clamp((hill - height) * uFrame.w + 0.5, 0.0, 1.0);
	if (land == 1.0) return land;
	for (int i = 0; i < ${TREES.length}; i++) {
		float tall = (height - hill) / TREES[i].y;
		float away = abs(side - uGrove * TREES[i].x);
		if (tall < 1.0 && away < 0.004 * uFrame.w) {
			float taper = tall < 0.22 ? 0.72 + 1.27 * max(tall, 0.0) : 1.0 - pow((tall - 0.22) / 0.78, 1.5);
			float wide = uFrame.w * (0.0007 + 0.082 * TREES[i].y) * taper * (0.8 + 0.4 * soft(vec2(height * 700.0, float(i) * 9.0)));
			land = max(land, clamp(wide - away + 0.5, 0.0, 1.0));
		}
	}
	return land;
}

float ridgeAt(float height) {
	float across = gl_FragCoord.x / uFrame.w;
	float ridge = 0.012 + 0.024 * soft(vec2(across * 2.6, 23.0)) + 0.008 * abs(2.0 * soft(vec2(across * 8.0, 63.0)) - 1.0) + 0.003 * soft(vec2(across * 33.0, 71.0)) + 0.001 * soft(vec2(across * 120.0, 77.0));
	return clamp((ridge - height) * uFrame.w + 0.5, 0.0, 1.0);
}

vec3 starlight(vec2 dots) {
	vec2 plot = dots * 11.0 / uFrame.w + 64.0;
	vec4 chance = textureLod(uNoise, (floor(plot) + 0.5) / 512.0, 0.0);
	vec2 off = (fract(plot) - 0.15 - 0.7 * chance.xy) * uFrame.w / 11.0 / uGrain;
	float size = chance.z * chance.z * chance.z;
	float twinkle = 0.86 + 0.14 * sin(TAU * (tide.w * (5.0 + floor(chance.y * 8.0)) + chance.x));
	float star = step(0.66, chance.w) * (0.08 + 1.1 * size * size) * twinkle * exp(-dot(off, off) / (0.5 + 0.4 * size));
	vec2 first = (dots - uPlanets.xy) / uGrain;
	vec2 second = (dots - uPlanets.zw) / uGrain;
	float near = dot(first, first);
	float far = dot(second, second);
	float planets = 1.7 * exp(-near / 2.4) + 0.02 * exp(-sqrt(near) / 4.0) + 0.95 * exp(-far / 1.4) + 0.01 * exp(-sqrt(far) / 3.0);
	return star * mix(vec3(0.75, 0.88, 1.1), vec3(1.1, 0.95, 0.8), chance.x) + planets * vec3(1.0, 0.95, 0.86);
}

void main() {
	vec2 dots = gl_FragCoord.xy - uFrame.xy;
	vec2 p = dots / uFrame.z;
	float r = max(length(p), 0.0001);
	vec2 away = p / r;
	float turn = atan(p.y, p.x) / TAU;
	float limb = limbAt(away, textureLod(uRimLight, vec2(turn, 0.5), 0.0).r);
	float cover = clamp((limb - r) * uFrame.z + 0.5, 0.0, 1.0);
	float open = uLight.y;
	bool print = uInk.a > 0.5;

	vec3 back = vec3(0.0);
	if (cover < 1.0) {
		float climb = log(r) / DEEP;
		vec2 along = vec2(-away.y, away.x) / (r * uFrame.z * TAU);
		vec2 up = away / (r * uFrame.z * DEEP);
		vec2 dx = vec2(along.x, up.x);
		vec2 dy = vec2(along.y, up.y);
		vec4 plate = mix(
			textureGrad(uCorona, vec2(turn, climb - tide.x), dx, dy),
			textureGrad(uCorona, vec2(turn, climb - tide.y), dx, dy),
			tide.z
		);
		float bulk = plate.r * plate.r * 2.0;
		float reach = max(r, 1.0);
		float fall = (3.0 * pow(reach, -7.5) + 0.62 * pow(reach, -2.8)) * (1.0 - smoothstep(3.4, 6.2, r));
		float puff = soft(away * 9.0 + 40.0 + vec2(climb * 7.0 - wind.x, 0.0));
		float breath = 1.0 + wind.z * sin(TAU * (wind.w - 0.4 * climb));
		float body = fall * pow(bulk, 1.6) * pow(plate.b * 3.0, 0.8) * uLight.x * open * (0.82 + 0.36 * puff) * breath;
		float crisp = max(1.0 + (plate.g * 3.0 - 1.0) * wind.y, 0.0);
		float light = (1.0 - exp(-2.1 * body)) * pow(crisp, 1.5);

		float height = gl_FragCoord.y / uFrame.w;
		vec3 dusk = vec3(0.0);
		if (height < 0.7) dusk = vec3(0.005, 0.009, 0.02) * exp(-max(height - 0.016, 0.0) * 7.0);
		if (height < 0.24) {
			vec2 streak = gl_FragCoord.xy / uFrame.w;
			float veil = 0.6 * textureLod(uNoise, streak * vec2(0.006, 0.085), 0.0).r + 0.4 * textureLod(uNoise, streak * vec2(0.017, 0.21) + 0.3, 0.0).g;
			float low = max(height - 0.016 - 0.012 * (veil - 0.5), 0.0);
			dusk += vec3(0.62, 0.25, 0.065) * exp(-low * 62.0) * (0.7 + 0.6 * veil) + vec3(0.05, 0.03, 0.026) * exp(-low * 24.0) * (0.85 + 0.3 * veil);
		}
		vec3 stars = height > 0.12 ? starlight(dots) * open * open * smoothstep(0.12, 0.34, height) : vec3(0.0);
		float tall = (r - 1.0) / FLAME;
		float shade = 1.0;
		vec4 gas = vec4(0.0);
		if (tall < 1.0) {
			float knots = 0.7 + 0.6 * soft(vec2(turn * 512.0, tall * 5.0 - wind.x * 3.0));
			float flame = textureGrad(uFlames, vec2(turn, tall), 0.7 * vec2(along.x, away.x / uFrame.z / FLAME), 0.7 * vec2(along.y, away.y / uFrame.z / FLAME)).r * knots * uDeveloped;
			vec3 deep = pow(uRim, vec3(1.8));
			vec3 hot = mix(uRim, vec3(1.0), 0.6);
			gas.rgb = print ? mix(uRim, deep, smoothstep(0.1, 0.5, flame)) : mix(deep, hot, smoothstep(0.1, 0.72, flame)) * (0.85 + 0.15 * flame);
			gas.a = 1.0 - exp(-8.0 * flame);
			shade = 1.0 - 0.5 * uDeveloped * smoothstep(0.0, 0.3, textureLod(uFlames, vec2(turn, tall), 4.5).r) * (1.0 - smoothstep(0.8, 1.0, tall));
		}
		float land = height < 0.06 ? landAt(dots.x, height) : 0.0;
		float ridge = height < 0.06 && land < 1.0 ? 0.6 * ridgeAt(height) : 0.0;
		if (print) {
			float dark = encode(vec3(min(light * 0.88 + stars.g + dusk.r * 0.35 + uLight.z * 0.02, 1.0))).g;
			back = mix(encode(uSky), uInk.rgb, dark * (1.0 - ridge) * (1.0 - land));
			back = mix(back, encode(gas.rgb), gas.a);
		} else {
			vec3 tint = mix(vec3(0.72, 0.87, 1.12), vec3(1.0), smoothstep(0.0, 0.4, light));
			vec3 day = (uSky + vec3(0.036, 0.07, 0.125)) * uLight.w * (0.42 + 0.9 * exp(-r * 0.4));
			vec3 seen = uSky * (0.62 + 0.75 * exp(-r * 0.5)) * (0.4 + 0.6 * open) + day + dusk * (0.5 + 0.5 * open + 0.6 * uLight.w) + stars + uCore * tint * light * shade;
			seen = mix(mix(seen, uSky * 0.7, ridge), uSky * 0.4, land);
			back = encode(min(mix(seen, gas.rgb, gas.a), vec3(1.0)));
		}
	}

	vec3 front = vec3(0.0);
	if (cover > 0.0) {
		vec2 q = p - uMoon.xy;
		float ca = cos(uMoon.w);
		float sa = sin(uMoon.w);
		float tone = textureLod(uMoonMap, mat2(ca, -sa, sa, ca) * q / (uMoon.z * 2.04) + 0.5, log2(1024.0 / (uFrame.z * 2.08))).r;
		float inside = min(r - limb, 0.0);
		float haze = 0.6 * exp(inside * 26.0) + 0.4 * exp(inside * 7.0);
		float face = tone * tone * (0.05 + 0.95 * open * open);
		vec3 ground = vec3(0.8, 0.92, 1.14) * (0.0016 + 0.001 * open + 0.034 * face) + uCore * 0.034 * haze * (0.25 + 0.75 * open);
		front = print ? mix(mix(encode(uSky), vec3(1.0), 0.7), uInk.rgb, 0.27 * face + 0.09 * haze) : encode(ground);
	}
	color = vec4(mix(back, front, cover) + dither(), 1.0);
}`;

export const GLARE = `#version 300 es
precision highp float;
${VIEW}
uniform vec3 uLamps[${LAMPS}];
out vec4 color;

void main() {
	vec2 p = (gl_FragCoord.xy - uFrame.xy) / uFrame.z;
	float r = max(length(p), 0.0001);
	vec4 rim = textureLod(uRimLight, vec2(atan(p.y, p.x) / TAU, 0.5), 0.0);
	float limb = limbAt(p / r, rim.r) * uFrame.z;
	float dots = r * uFrame.z;
	float sliver = clamp(min(uFrame.z, dots + 0.5) - max(limb, dots - 0.5), 0.0, 1.0);
	float off = (r - 1.0) * (r - 1.0);
	float hug = exp(-abs(r - 1.0) * 6.0) * uLight.w;
	vec3 glare = vec3(1.0, 0.98, 0.95) * sliver * 30.0 + vec3(1.0, 0.86, 0.62) * hug * rim.b * 6.0 / (off + 0.00002);
	glare += vec3(1.0, 0.62, 0.24) * hug * rim.a * 11.0 / (off + 0.008);
	for (int i = 0; i < ${LAMPS}; i++) {
		vec2 gap = p - uLamps[i].xy;
		float far = dot(gap, gap);
		glare += uLight.z * uLamps[i].z * (vec3(1.0, 0.86, 0.62) * 0.034 / (far + 0.012) + vec3(1.0, 0.6, 0.26) * (0.06 / (far + 0.1) + 0.05) * exp(-sqrt(far) * 1.8));
	}
	vec3 shine = clamp(encode(1.0 - exp(-glare)) + dither(), 0.0, 1.0);
	color = uInk.a > 0.5 ? vec4(uInk.rgb * shine.g, shine.g) : vec4(shine, 1.0);
}`;
