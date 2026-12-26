export const LAPS = 60;
export const BEHIND = 1.5;
export const MOST_STARS = 36000;
export const NOISE_SIZE = 512;
export const SEED_SIZE = 256;
export const SWARM_SIZE = 768;
export const SUN_RADIUS = 0.0062;
export const GALAXY = { width: 2048, height: 768, breadth: 1.4 };

export const SHEET = {
	size: 0,
	focal: 2,
	exposure: 3,
	ahead: 4,
	roll: 6,
	bend: 8,
	bendBefore: 9,
	shift: 10,
	trail: 11,
	planet: 12,
	reach: 15,
	sun: 16,
	glare: 19,
	air: 20,
	airDepth: 23,
	dusk: 24,
	shine: 27,
	space: 28,
	paper: 31,
	thread: 32,
	farLight: 35,
	galaxy: 36,
	galaxyLight: 39,
	galaxyFrame: 40,
	twist: 44,
	travel: 45,
	turn: 46,
	rush: 47,
	moon: 48,
	moonSize: 51,
	sigma: 52,
	mirror: 53,
	beam: 54,
	glow: 55,
	ring: 56,
	ringLight: 59,
	strike: 60,
	presence: 63,
	dawn: 64,
	starlight: 65,
	moonlight: 66,
	lamplight: 67,
	shore: 68,
	heart: 70,
	weather: 72,
	swarm: 74,
	linger: 75,
	length: 76,
} as const;

export const HEAD = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
`;

const FLIGHT = `
layout(std140) uniform Flight {
	vec2 size;
	float focal;
	float exposure;
	vec2 ahead;
	vec2 roll;
	float bend;
	float bendBefore;
	float shift;
	float trail;
	vec3 planet;
	float reach;
	vec3 sun;
	float glare;
	vec3 air;
	float airDepth;
	vec3 dusk;
	float shine;
	vec3 space;
	float paper;
	vec3 thread;
	float farLight;
	vec3 galaxy;
	float galaxyLight;
	vec4 galaxyFrame;
	float twist;
	float travel;
	float turn;
	float rush;
	vec3 moon;
	float moonSize;
	float sigma;
	float mirror;
	float beam;
	float glow;
	vec3 ring;
	float ringLight;
	vec3 strike;
	float presence;
	float dawn;
	float starlight;
	float moonlight;
	float lamplight;
	vec2 shore;
	vec2 heart;
	vec2 weather;
	float swarm;
	float linger;
} flight;
`;

const SKY = `
uniform sampler2D uGalaxy;

vec3 fromPlane(vec2 q) {
	float s = dot(q, q);
	return vec3(2.0 * q, 1.0 - s) / (1.0 + s);
}

float heightOf(float toward) {
	float side = max(toward, 0.0);
	return flight.reach * sqrt(1.0 - side * side) - 1.0;
}

vec3 galaxyAt(vec2 q, float lod) {
	vec2 turn = flight.galaxyFrame.xy;
	vec2 at = vec2(q.x * turn.x + q.y * turn.y, q.y * turn.x - q.x * turn.y);
	vec2 spot = vec2(flight.galaxyFrame.w + at.x * ${(2 / Math.PI).toFixed(4)}, 0.5 + (at.y + flight.galaxyFrame.z) * ${(2 / GALAXY.breadth).toFixed(4)});
	vec3 light = textureLod(uGalaxy, spot, lod).rgb;
	return light * light;
}
`;

export const FULL_SCREEN = `#version 300 es
void main() {
	vec2 corner = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
	gl_Position = vec4(corner * 2.0 - 1.0, 0.0, 1.0);
}`;

export const NOISE = `${HEAD}
uniform sampler2D uSeed;
out vec4 color;

vec4 slopes(vec2 at, float cells, ivec2 page) {
	vec2 cell = floor(at * cells);
	vec2 spot = at * cells - cell;
	vec2 ease = spot * spot * spot * (spot * (spot * 6.0 - 15.0) + 10.0);
	vec4 sum = vec4(0.0);
	for (int i = 0; i < 4; i++) {
		vec2 corner = vec2(i & 1, i >> 1);
		ivec2 place = ivec2(mod(cell + corner, cells)) + page;
		vec4 a = texelFetch(uSeed, place & ${SEED_SIZE - 1}, 0) * 2.0 - 1.0;
		vec4 b = texelFetch(uSeed, (place + ivec2(97, 31)) & ${SEED_SIZE - 1}, 0) * 2.0 - 1.0;
		vec2 away = spot - corner;
		vec2 share = mix(1.0 - ease, ease, corner);
		sum += share.x * share.y * vec4(dot(a.xy, away), dot(a.zw, away), dot(b.xy, away), dot(b.zw, away));
	}
	return sum;
}

void main() {
	vec2 at = gl_FragCoord.xy / ${NOISE_SIZE.toFixed(1)};
	vec4 sum = vec4(0.0);
	float cells = 4.0;
	float size = 1.0;
	for (int i = 0; i < 6; i++) {
		sum += size * slopes(at, cells, ivec2(i * 53, i * 29));
		cells *= 2.0;
		size *= 0.55;
	}
	color = 0.5 + sum * 0.62;
}`;

export const MILKY_WAY = `${HEAD}
uniform sampler2D uNoise;
out vec4 color;

vec4 cloudAt(vec2 at) {
	return textureLod(uNoise, at, 0.0) - 0.5;
}

void main() {
	vec2 at = gl_FragCoord.xy / vec2(${GALAXY.width.toFixed(1)}, ${GALAXY.height.toFixed(1)});
	vec2 sheet = vec2(at.x, (at.y - 0.5) * ${(GALAXY.breadth / Math.PI).toFixed(4)});
	vec4 drift = cloudAt(sheet * 3.0);
	vec4 broad = cloudAt(sheet * vec2(6.0, 9.0) + drift.xy * 0.2);
	vec4 fine = cloudAt(sheet * vec2(17.0, 23.0) + broad.xy * 0.3);
	vec4 wisps = cloudAt(sheet * vec2(37.0, 53.0) + broad.zw * 0.6 + fine.zw * 0.2);

	float along = (at.x - 0.5) * 3.1416;
	float off = (at.y - 0.5) * ${GALAXY.breadth.toFixed(1)} + 0.06 * drift.z;
	float middle = exp(-along * along * 3.0);
	float bulge = exp(-length(vec2(along * 0.6, off)) / 0.09);
	float disc = exp(-abs(off) / (0.04 + 0.03 * middle));
	float stars = (0.2 + 0.45 * middle) * disc + 0.9 * bulge;
	stars *= clamp(1.0 + (1.8 * broad.x + 1.2 * fine.x) * exp(-off * off / 0.03), 0.2, 2.2);

	float ragged = off - 0.02 - 0.05 * drift.w + 0.2 * broad.y + 0.1 * fine.y + 0.045 * wisps.y;
	float rift = 1.0 - smoothstep(0.012, 0.062, abs(ragged));
	float soot = smoothstep(0.62, 1.2, 0.5 + 2.0 * broad.z + 1.5 * fine.z + 0.9 * wisps.z) * exp(-off * off / 0.02);
	vec3 passed = exp(-(2.3 * rift * (0.7 + 1.6 * fine.w + 0.4 * middle) + 2.0 * soot) * vec3(0.86, 1.08, 1.42));
	vec3 hue = mix(vec3(0.62, 0.77, 1.0), vec3(1.0, 0.77, 0.48), clamp(bulge * 1.3 + 0.85 * middle, 0.0, 1.0));
	color = vec4(sqrt(hue * stars * passed + vec3(0.004, 0.006, 0.01) * (1.0 + 2.0 * drift.x)), 1.0);
}`;

export const SWARM = `${HEAD}
out vec4 color;

const int CELL = 3;
const int CELLS = ${SWARM_SIZE / 3};

float chanceAt(ivec2 cell, int salt) {
	uint word = uint(cell.x) * 1664525u + uint(cell.y) * 22695477u + uint(salt) * 1013904223u;
	word = ((word >> ((word >> 28u) + 4u)) ^ word) * 277803737u;
	return float((word >> 22u) ^ word) / 4294967295.0;
}

void main() {
	ivec2 home = ivec2(gl_FragCoord.xy) / CELL;
	float light = 0.0;
	for (int i = 0; i < 9; i++) {
		ivec2 cell = home + ivec2(i % 3, i / 3) - 1;
		ivec2 star = (cell + CELLS) % CELLS;
		vec2 miss = gl_FragCoord.xy - (vec2(cell) + vec2(chanceAt(star, 1), chanceAt(star, 2))) * float(CELL);
		light += min(0.013 * pow(max(chanceAt(star, 3), 0.0008), -0.74), 1.0) * exp(-1.5 * dot(miss, miss));
	}
	color = vec4(light);
}`;

export const SCENE_VERTEX = `${HEAD}${FLIGHT}
out vec2 vAim;
flat out vec3 vEast;
flat out vec3 vNorth;
flat out vec2 vSunward;
flat out vec2 vMoonward;
flat out float vPatch;
flat out vec3 vBolt;
flat out vec3 vDusk;

void main() {
	vec2 corner = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2) * 2.0 - 1.0;
	vec2 at = 0.5 * corner * vec2(flight.mirror * flight.size.x / flight.size.y, 1.0);
	at = vec2(at.x * flight.roll.y + at.y * flight.roll.x, at.y * flight.roll.y - at.x * flight.roll.x);
	vAim = (at - flight.ahead) / flight.focal;
	vEast = normalize(vec3(flight.planet.z, 0.0, -flight.planet.x));
	vNorth = cross(flight.planet, vEast);
	vSunward = normalize(vec2(dot(flight.sun, vEast), dot(flight.sun, vNorth)));
	vMoonward = vec2(-vSunward.y, vSunward.x);
	vPatch = sqrt(1.0 - 1.0 / (flight.reach * flight.reach));
	vec2 aside = vec2(cos(flight.strike.x), sin(flight.strike.x));
	float horizon = acos(1.0 / flight.reach);
	vBolt.xy = sin(flight.strike.y * horizon) * vec2(vSunward.x * aside.x - vSunward.y * aside.y, vSunward.y * aside.x + vSunward.x * aside.y);
	vBolt.z = 0.055 * horizon;
	vDusk = log(flight.dusk);
	gl_Position = vec4(corner, 0.0, 1.0);
}`;

export const SCENE = `${HEAD}${FLIGHT}${SKY}
uniform sampler2D uNoise;
uniform sampler2D uSwarm;
uniform sampler2D uStars;
in vec2 vAim;
flat in vec3 vEast;
flat in vec3 vNorth;
flat in vec2 vSunward;
flat in vec2 vMoonward;
flat in float vPatch;
flat in vec3 vBolt;
flat in vec3 vDusk;
out vec4 color;

const float SUN = ${SUN_RADIUS};

float softly(float pixels) {
	return smoothstep(-0.8, 0.8, pixels);
}

float bell(float x) {
	return exp(-x * x);
}

vec3 airAt(float up, float lit, float apart) {
	float density = exp(-max(up, 0.0));
	vec3 passed = exp(vDusk * (1.2 * exp(-0.78 * max(lit, -1.5)) + density * 0.85));
	vec3 tint = flight.air * flight.air + density * vec3(0.6, 0.5, 0.42);
	float phase = 0.3 + 1.5 * exp(-apart * 2.4) + 7.0 * exp(-apart * 8.0) + 26.0 * exp(-apart * 38.0);
	return tint * passed * (density * phase * smoothstep(-0.2, 1.2, lit));
}

vec3 glowAt(float height) {
	float over = (height - 0.0196) / 0.0021;
	float shell = over > 0.0 ? bell(over) : 1.0 / (1.0 - 1.1 * over + 0.35 * over * over);
	return (flight.air.rbg * 0.75 + 0.25 * flight.dusk) * shell;
}

vec3 cloudsAt(vec2 ground, float lod) {
	vec2 place = ground + flight.weather;
	vec4 broad = textureLod(uNoise, place * 0.9 + vec2(flight.turn, 0.13), max(lod - 3.8, 0.0)) - 0.5;
	vec4 body = textureLod(uNoise, place * vec2(2.7, 4.2) + broad.xy * 0.35 + vec2(flight.turn * 3.0, 0.0), max(lod - 1.9, 0.0)) - 0.5;
	vec4 fine = textureLod(uNoise, place * vec2(12.6, 17.0) + body.zw * 0.3 + vec2(flight.turn * 14.0, 0.0), lod) - 0.5;
	vec4 crumbs = textureLod(uNoise, place * vec2(47.0, 61.0) + fine.zw * 0.5 + vec2(flight.turn * 52.0, 0.0), lod + 1.9) - 0.5;
	return vec3(broad.z, body.x, fine.x + 0.65 * crumbs.x);
}

vec3 groundAt(vec3 ray, float toward, float apart, vec3 lamps) {
	float far = flight.reach * toward - sqrt(max(1.0 - flight.reach * flight.reach * (1.0 - toward * toward), 0.0));
	vec3 up = ray * far - flight.planet * flight.reach;
	vec2 place = vec2(dot(up, vEast), dot(up, vNorth));
	float facing = -dot(up, ray);
	float brim = smoothstep(0.0, 0.14, facing);
	float lod = max(0.0, log2(${(NOISE_SIZE * 14).toFixed(1)} * far / (flight.size.y * flight.focal * sqrt(max(facing, 0.02)))));
	vec3 mass = cloudsAt(place, lod);
	float cloud = smoothstep(0.1, 0.95, 0.4 + dot(mass, vec3(1.5, 1.7, 0.9)));
	vec3 light = cloud * vec3(0.0009, 0.0013, 0.0019) + lamps * exp(-2.4 * cloud) * brim;
	float moonlit = brim * smoothstep(-0.09, 0.22, dot(place, vMoonward) / vPatch);
	if (moonlit > 0.002) {
		float relief = 0.4 + 1.6 * clamp(0.5 + 2.0 * mass.z, 0.0, 1.0);
		light += moonlit * (vec3(0.0008, 0.0013, 0.0022) + cloud * cloud * relief * vec3(0.0115, 0.0145, 0.0198));
	}

	float sunUp = min(dot(up, flight.sun), 0.0);
	float twilight = 0.056 * flight.shine * exp(sunUp * 38.0 - apart * 2.0) * brim;
	if (twilight > 0.0001) {
		vec3 ahead = cloudsAt(place + vSunward * 0.006, lod);
		float relief = clamp(0.5 + dot(mass.yz - ahead.yz, vec2(5.0, 3.4)), 0.0, 1.6);
		vec3 low = mix(flight.air * 0.5, flight.dusk, 0.25 + 0.6 * exp(sunUp * 60.0));
		light += (0.12 + cloud) * relief * twilight * low;
	}
	if (flight.strike.z > 0.0002) {
		vec2 miss = (place - vBolt.xy) / vBolt.z;
		float spread = dot(miss, miss);
		float glow = (0.1 + 1.4 * cloud * cloud) / (1.0 + spread * (1.0 + spread)) + (0.3 + cloud) * 5.0 * exp(-16.0 * spread);
		light += flight.strike.z * glow * (flight.thread * 0.6 + 0.4 * flight.air);
	}
	return light;
}

float cratersAt(vec2 place, float lod) {
	vec4 rock = abs(textureLod(uNoise, place, lod) - 0.5);
	return min(rock.x, 0.09) + 0.6 * min(rock.y, 0.07);
}

vec4 moonAt(vec3 ray, float resolution) {
	vec3 off = (ray - flight.moon * dot(ray, flight.moon)) / flight.moonSize;
	float across = length(off);
	float depth = sqrt(max(1.0 - across * across, 0.0));
	vec3 lamp = normalize(flight.sun - 0.84 * flight.moon);
	vec2 place = off.xy / (1.0 + depth) + 0.31;
	float lod = max(0.0, 0.8 + log2(${NOISE_SIZE.toFixed(1)} * 0.9 / (flight.moonSize * resolution)));
	float relief = cratersAt(place * 0.9, lod) - cratersAt(place * 0.9 + 0.013 * lamp.xy, lod);
	float seas = smoothstep(0.42, 0.6, textureLod(uNoise, place * 0.27, 0.0).z);
	float sunUp = dot(off - flight.moon * depth, lamp) + 2.6 * relief * depth;
	sunUp = max(0.5 * (sunUp + sqrt(sunUp * sunUp + 0.006)) - 0.012, 0.0);
	float day = 1.35 * sunUp / (sunUp + 0.7 * depth + 0.2);
	vec3 light = (vec3(1.0, 0.94, 0.86) * day + flight.air * 0.006) * (0.42 + 0.58 * seas) + flight.space * (1.0 - flight.paper);
	return vec4(light, flight.moonlight * (1.0 - softly((across - 1.0) * flight.moonSize * resolution)));
}

vec4 ringAt(vec3 ray, float apart, float resolution) {
	vec3 center = flight.planet * flight.reach;
	float slant = dot(flight.ring, ray);
	float along = dot(flight.ring, center) / (abs(slant) < 1e-4 ? 1e-4 : slant);
	vec3 spot = ray * along - center;
	float radius = length(spot);
	if (along < 0.0 || radius > 2.6) return vec4(0.0);

	vec3 outward = spot / radius;
	float pixel = along * length(outward - flight.ring * dot(outward, ray) / slant) / resolution;
	float blur = log2(pixel * ${NOISE_SIZE.toFixed(1)});
	float broad = textureLod(uNoise, vec2(radius * 0.7, 0.37), max(blur - 0.5, 0.0)).x;
	float fine = textureLod(uNoise, vec2(radius * 4.6, 0.11), max(blur + 2.2, 0.0)).y;
	float hair = textureLod(uNoise, vec2(radius * 19.0, 0.83), max(blur + 4.2, 0.0)).z;
	float body = smoothstep(1.24, 1.42, radius) * (1.0 - smoothstep(2.21 - pixel, 2.22 + pixel, radius));
	float gap = 0.96 * bell((radius - 1.93) / 0.03);
	float width = 0.004 + 0.8 * pixel;
	float rim = 0.0025 / width * bell((radius - 2.31) / width);
	float dust = rim + 0.5 * body * (1.0 - gap) * exp2(7.0 * broad + 6.0 * fine + 5.0 * hair - 9.0);

	float sunward = dot(spot, flight.sun);
	float lit = sunward > 0.0 ? 1.0 : smoothstep(0.985, 1.03, length(spot - flight.sun * sunward));
	float sunlight = 0.03 + 0.7 * exp(-apart * 3.4) + 2.4 * exp(-apart * 7.5);
	vec3 through = 2.7 * dust * exp((vDusk * 0.26 - 0.9) * dust);
	return vec4(flight.thread * through * sunlight * lit, 1.0 - exp(-1.6 * dust)) * flight.ringLight;
}

vec3 starsAt(ivec2 pixel) {
	vec3 film = texelFetch(uStars, pixel, 0).rgb;
#ifdef EIGHT_BITS
	return -log(max(1.0 - film, 0.002));
#else
	return film;
#endif
}

vec3 lightAhead(float aside, float veil) {
	vec3 light = veil * flight.beam * (flight.air * 0.034 + flight.thread * 0.006) / ((0.0035 + aside) * (1.0 + 7.0 * aside));
	if (flight.glare + flight.dawn > 0.0) {
		float bloom = aside / (0.0019 + 0.0036 * min(flight.glare, 1.0));
		light += flight.glare * (veil * vec3(1.1, 1.02, 0.92) / (1.0 + bloom * bloom * bloom) + flight.air * 0.022 / (1.0 + aside * aside * 640.0));
		light += veil * flight.dawn * mix(flight.thread, flight.air, smoothstep(0.0, 0.08, aside)) * 0.01 / ((0.0015 + aside) * (1.0 + 28.0 * aside));
	}
	return light;
}

float grain(vec2 at) {
	return fract(52.9829189 * fract(dot(at, vec2(0.06711056, 0.00583715)))) - 0.5;
}

vec3 inkOf(vec3 light) {
	float most = max(light.r, max(light.g, light.b));
	return exp(-2.6 * (1.4 * most - light));
}

void main() {
	vec2 q = vAim / ((sqrt(dot(vAim, vAim) + 1.0) + 1.0) * flight.bend);
	vec3 ray = fromPlane(q);
	float toward = dot(ray, flight.planet);
	float height = heightOf(toward);
	float up = height / flight.airDepth;
	float apart = distance(ray, flight.sun);
	float resolution = flight.size.y * flight.focal;

	float tops = 0.0;
	float bleed = 0.0026 * exp(-abs(up) * 0.05);
	vec3 clear = vec3(1.0);
	vec3 haze = vec3(0.0);
	if (abs(up) < 18.0) {
		float side = sqrt(max(1.0 - toward * toward, 1e-4));
		vec3 around = ray - flight.planet * toward;
		vec2 rim = vec2(around.x * flight.planet.z - around.z * flight.planet.x, around.y) / side;
		float decks = textureLod(uNoise, rim * 1.9 + vec2(flight.turn * 2.0, 0.4), 0.0).x;
		float towers = textureLod(uNoise, rim * 8.0 + vec2(flight.turn * 9.0, 0.7), 0.0).y;
		float bank = textureLod(uNoise, rim * (5.0 + 0.16 * up) + vec2(flight.turn * 5.0, 0.2), 0.0).z;
		tops = (0.42 * smoothstep(0.42, 0.62, decks) + 0.42 * smoothstep(0.56, 0.74, towers)) * (1.0 - 0.75 * exp(-apart * 9.0)) - 0.1;
		float streaks = 1.0 - 0.75 * smoothstep(0.5, 0.66, bank) * (1.0 - smoothstep(0.6, 3.6, up));
		float rise = min((dot(ray, flight.sun) * toward - dot(flight.planet, flight.sun)) / side, 0.0);
		haze = airAt(up, up - 0.5 * rise * rise / flight.airDepth, apart) * flight.shine * flight.presence * streaks + glowAt(height) * flight.glow;
		clear = exp(-flight.presence * exp(-0.8 * max(up, 0.0)) * smoothstep(-1.4, -0.2, up) * (4.0 + 5.0 * flight.air));
		bleed += 0.011 * exp(-abs(up) * 0.3);
	}
	float over = up - tops;
	float edge = 1.0 - flight.presence * (1.0 - smoothstep(-0.6, 0.6, over / (fwidth(over) + 1e-6)));

	vec3 points = starsAt(ivec2(gl_FragCoord.xy));
	vec3 light = vec3(0.0);
	if (edge > 0.0) {
		if (flight.galaxyLight > 0.0) {
			float detail = log2(flight.size.y * flight.bend);
			float swarm = textureLod(uSwarm, vAim * 2.0 / flight.bend, max(10.4 - detail, 0.0)).r;
			light = galaxyAt(q, max(9.2 - detail, 0.0)) * flight.galaxy * flight.galaxyLight * (0.62 + flight.swarm * swarm * flight.thread);
		}
		light = (light + points) * clear;
		if (distance(ray, flight.moon) < flight.moonSize * 1.4) {
			vec4 moon = moonAt(ray, resolution);
			light = mix(light, moon.rgb, moon.a);
		}
		if (flight.ringLight > 0.0) {
			vec4 ring = ringAt(ray, apart, resolution);
			light = light * (1.0 - ring.a) + ring.rgb * exp(-2.0 * exp(-max(up, 0.0)) * (1.0 - flight.air));
		}
		if (flight.glare > 0.0 && apart < 2.0 * SUN) light += 40.0 * flight.glare * (1.0 - softly((apart - SUN) * resolution)) * exp(vDusk * 2.4 * exp(-max(up, 0.0) * 0.7));
		light = (light + haze) * edge;
	}
	if (edge < 1.0) light += groundAt(ray, toward, apart, points * min(flight.lamplight * 2.0, 1.0)) * (1.0 - edge);

	light += (flight.air * 0.5 + 0.35 * flight.dusk + 0.1) * bleed * (0.25 + 4.0 * exp(-apart * 6.0)) * flight.shine * 0.11;
	light += lightAhead(distance(q, flight.heart), 0.1 + 0.9 * edge);

	light *= flight.exposure;
	vec3 film = flight.paper > 0.5 ? flight.space * inkOf(light) : 1.0 - exp(-light - flight.space * (0.05 + 0.95 * edge));
	color = vec4(pow(max(film, 0.0), vec3(1.0 / 2.2)) + grain(gl_FragCoord.xy) / 255.0, 1.0);
}`;

export const STAR_VERTEX = `${HEAD}${FLIGHT}${SKY}
layout(location = 0) in vec4 aPath;
layout(location = 1) in vec2 aLight;
out vec2 vSpot;
out vec3 vTint;
flat out vec4 vShape;
flat out vec4 vTail;

vec3 hueOf(float heat, vec3 light) {
	float octave = log2(clamp(heat, 900.0, 40000.0) / 6000.0) * (1.0 + 0.9 * flight.rush);
	vec3 warm = flight.dusk / max(flight.dusk.r, max(flight.dusk.g, flight.dusk.b));
	vec3 cool = flight.air / max(flight.air.r, max(flight.air.g, flight.air.b));
	vec3 hue = light * pow(warm, vec3(1.6 * smoothstep(-0.1, 2.0, -octave))) * pow(cool, vec3(smoothstep(-0.1, 1.9, octave)));
	return hue / dot(hue, vec3(0.25, 0.6, 0.15));
}

float boostAt(vec2 q) {
	float s = dot(q, q);
	return pow((1.0 + s * flight.shift * flight.shift) / (pow(flight.shift, 0.29) * (1.0 + s)), 1.7);
}

vec2 planeOf(vec3 star) {
	return star.xy / (length(star) + star.z);
}

vec2 onScreen(vec2 q) {
	q *= min(1.0, 0.92 / max(length(q), 1e-4));
	vec2 at = flight.ahead + flight.focal * 2.0 * q / (1.0 - dot(q, q));
	at = vec2(at.x * flight.roll.y - at.y * flight.roll.x, at.y * flight.roll.y + at.x * flight.roll.x);
	return vec2(at.x * flight.mirror, at.y) * flight.size.y;
}

vec3 lampAt(vec2 place) {
	vec3 sunward = normalize(flight.sun - flight.planet * dot(flight.sun, flight.planet));
	float inland = length(place);
	float arc = inland * acos(1.0 / flight.reach);
	vec2 bearing = vec2(place.x * flight.shore.x - place.y * flight.shore.y, place.y * flight.shore.x + place.x * flight.shore.y) / inland;
	return flight.planet * (flight.reach - cos(arc)) + (sunward * bearing.x + cross(flight.planet, sunward) * bearing.y) * sin(arc);
}

void main() {
	vec3 now = aPath.xyz;
	vec3 before;
	float power = aLight.x;
	bool passing = aPath.w > 0.5;
	bool ashore = aPath.w < -0.5;
	if (ashore) {
		now = lampAt(aPath.xy);
		before = now;
		power *= flight.lamplight;
	} else if (passing) {
		float phase = fract(aPath.z + aPath.w * flight.travel);
		now.z = ${LAPS.toFixed(1)} / aPath.w * (1.0 - phase) - ${BEHIND.toFixed(2)} * length(aPath.xy);
		before = vec3(now.xy, now.z + flight.trail);
		vec3 middle = 0.5 * (now + before);
		power *= flight.starlight / dot(middle, middle);
		power = mix(power, 330.0 * pow(power, 1.45), flight.rush);
		power *= smoothstep(0.0, 0.08, phase) * (1.0 - smoothstep(0.94, 1.0, phase));
	} else {
		float share = fract(aLight.y * 0.137) * 2.0 - 1.0;
		float angle = flight.twist * mix(sign(share), share, 0.65);
		now.xy = vec2(now.x * cos(angle) - now.y * sin(angle), now.x * sin(angle) + now.y * cos(angle));
		before = now;
		power *= flight.starlight * flight.farLight;
	}

	vec2 rest = planeOf(now);
	vec2 restBefore = planeOf(before);
	vec2 to = onScreen(rest * flight.bend);
	vec2 from = onScreen(restBefore * flight.bendBefore);
	vec2 run = to - from;
	float far = length(run);
	vec2 axis = far > 1e-3 ? run / far : vec2(1.0, 0.0);
	float rim = far + 99.0;

	if (!ashore) {
		float head = heightOf(dot(fromPlane(rest), flight.planet));
		float tail = heightOf(dot(fromPlane(restBefore), flight.planet));
		float seen = max(head, tail);
		power *= 1.0 - flight.presence * step(seen, 0.0);
		if (head < 0.0 && tail > 0.0 && flight.lamplight > 0.0) rim = far * (tail / (tail - head) - 0.5);
		if (!passing && seen > 0.0) power *= 0.3 + 2.2 * dot(galaxyAt(rest, 0.0), vec3(0.3, 0.5, 0.2));
	}

	float drawn = smoothstep(0.7, 5.0, 0.35 * far / flight.sigma);
	float peak = power / pow(1.0 + far / (flight.sigma * flight.linger * 2.5), 0.72);
	peak /= 1.0 + mix(0.2 * drawn, 0.45, flight.rush) * peak;
	peak *= mix(1.0, smoothstep(0.0, 0.02, peak), flight.rush);
	float boost = boostAt(rest);
	float boostBefore = boostAt(restBefore);
	bool front = gl_VertexID % 2 == 1;
	float heat = mix(aLight.y, 6000.0, 0.7 * smoothstep(0.0, 0.3, flight.rush));
	vTint = hueOf(heat * (front ? boost : boostBefore), ashore ? vec3(1.0) : flight.thread) * peak * pow(front ? boost : boostBefore, 1.4);
	float strongest = peak * pow(max(boost, boostBefore), 1.4) * 1.5;
	float halo = min(strongest * 0.0035, 0.09);
	float pad = strongest < 0.0004 + 0.0036 * flight.rush ? 0.0 : flight.sigma * sqrt(2.0 * log(max(strongest * 700.0, 1.4))) + 0.2;
	pad = max(pad, halo > 0.0012 ? flight.sigma * min(sqrt(halo * 700.0) * 2.4, 16.0) : 0.0);

	vTail = vec4(drawn, 2.0 + log2(1.0 + strongest), smoothstep(0.4, 1.0, flight.rush), rim);

	vec2 corner = vec2(front ? 1.0 : -1.0, gl_VertexID < 2 ? -1.0 : 1.0);
	vSpot = vec2(corner.x * (0.5 * far + pad), corner.y * pad);
	float narrow = 0.5 / (flight.sigma * flight.sigma);
	vShape = vec4(0.5 * far, narrow, strongest > 0.0 ? halo / strongest : 0.0, pow(1.0 + pad * pad * narrow * 0.16, -1.5));
	vec2 at = 0.5 * (from + to) + axis * vSpot.x + vec2(-axis.y, axis.x) * vSpot.y;
	gl_Position = pad > 0.0 ? vec4(at / (0.5 * flight.size), 0.0, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
}`;

export const STAR_FRAGMENT = `${HEAD}
in vec2 vSpot;
in vec3 vTint;
flat in vec4 vShape;
flat in vec4 vTail;
out vec4 color;

void main() {
	float past = max(abs(vSpot.x) - vShape.x, 0.0);
	float away = (past * past + vSpot.y * vSpot.y) * vShape.y;
	float wide = 1.0 + away * 0.16;
	float halo = vShape.z * max(1.0 / (wide * sqrt(wide)) - vShape.w, 0.0);
	float along = clamp(0.5 + 0.5 * vSpot.x / max(vShape.x, 0.5), 0.0, 1.0);
	float needle = smoothstep(0.0, 0.675, along) * (1.0 - smoothstep(0.86, 1.0, along) * 0.85) * 1.5;
	float thread = mix(1.0, mix(1.5 * pow(along, vTail.y), needle, vTail.z), vTail.x);
	vec3 light = vTint * (exp(-away) + halo) * thread * step(vSpot.x, vTail.w);
#ifdef EIGHT_BITS
	light = 1.0 - exp(-light);
#endif
	color = vec4(light, 1.0);
}`;
