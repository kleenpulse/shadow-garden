"use client";

import {
	useEffect,
	useId,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
	useSyncExternalStore,
	type CSSProperties,
	type KeyboardEvent,
	type PointerEvent,
} from "react";
import { useAnimationLoop, type Metrics } from "@/hooks/use-animation-loop";
import { cn } from "@/lib/utils";

export interface MonolithProps {
	title?: string;
	subtitle?: string;
	ctaLabel?: string;
	ctaHref?: string;
	onCtaClick?: () => void;
	note?: string;
	stoneLabel?: string;
	slabColor?: string;
	rimColor?: string;
	sun?: boolean;
	sunColor?: string;
	backgroundColor?: string;
	spinSpeed?: number;
	floatAmp?: number;
	scale?: number;
	zoom?: number;
	autoSpin?: boolean;
	parallax?: boolean;
	paused?: boolean;
	reducedMotion?: boolean;
	className?: string;
}

type Rgb = [number, number, number];

const STONE = { width: 5.6, height: 18, depth: 1.8 };
const CHIPS = [
	[6.67, 19.73, 2.2, 6],
	[4.22, 14.3, 2.13, 2.2],
	[1.12, 19.6, 2.45, 2.4],
	[4.04, 16.47, -1.68, 1.8],
	[-4.69, 6.74, 2.79, 3],
	[-3.69, 8.19, 1.98, 1.6],
];
const FIGURE = { x: 4.9, z: 1.2, height: 1.78 };
const EYE_HEIGHT = 1.65;
const DISTANCE = 92;
const HIGHEST_RISE = 34;
const PACING = 0.008;
const FASTEST_PACE = 0.01;
const WALK_BACK = 0.55;
const SUN = { yaw: 0.383, rise: 0.07, size: 0.0066 };
const WATERLINE = 0.725;
const BELOW_MIDDLE = 2 * WATERLINE - 1;
const SEAM = { shut: 0.024, open: 1.2 };
const RINGS = 12;
const POSES = 8;
const FULL_TURN = Math.PI * 2;
const LAP = 3200;
const ARRIVAL = 3.2;
const INK = { dark: "#050403", light: "#ece8e0" };

const glsl = (...parts: number[]) => parts.map((part) => part.toFixed(6)).join(", ");

const BAKE_VERTEX = `#version 300 es
out vec2 at;
void main() {
	at = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2) * 2.0 - 1.0;
	gl_Position = vec4(at, 0.0, 1.0);
}`;

const NOISE = `#version 300 es
precision highp float;
precision highp int;
in vec2 at;
out vec4 color;

float hash(ivec2 cell) {
	uvec2 mixed = uvec2(cell) * uvec2(1597334673u, 3812015801u);
	uint bits = (mixed.x ^ mixed.y) * 1597334673u;
	return float(bits >> 8) / 16777215.0;
}

float lattice(ivec2 cell, vec2 part, ivec2 period) {
	ivec2 a = cell % period;
	ivec2 b = (a + 1) % period;
	return mix(
		mix(hash(a), hash(ivec2(b.x, a.y)), part.x),
		mix(hash(ivec2(a.x, b.y)), hash(b), part.x),
		part.y
	);
}

float noise(vec2 at, ivec2 period) {
	vec2 cell = floor(at);
	vec2 part = at - cell;
	return lattice(ivec2(cell), part * part * part * (part * (part * 6.0 - 15.0) + 10.0), period);
}

float facets(vec2 at) {
	vec2 cell = floor(at);
	return lattice(ivec2(cell), at - cell, ivec2(4096));
}

float layers(vec2 at, ivec2 period) {
	float sum = 0.0;
	float weight = 0.5;
	for (int i = 0; i < 5; i++) {
		sum += weight * noise(at, period);
		at *= 2.0;
		period *= 2;
		weight *= 0.5;
	}
	return sum;
}
`;

const MIST_BAKE = `${NOISE}
void main() {
	vec2 spot = at * 0.5 + 0.5;
	float drift = layers(spot * 4.0, ivec2(4));
	float calm = layers(spot * vec2(3.0, 6.0) + 11.0, ivec2(3, 6));
	float ripple = layers(spot * 8.0 + 5.0, ivec2(8));
	float across = layers((spot + vec2(1.0 / 256.0, 0.0)) * 8.0 + 5.0, ivec2(8));
	color = vec4(drift, calm, 0.5 + (ripple - 0.48), 0.5 + (across - ripple) * 8.0);
}`;

const GRAIN_BAKE = `${NOISE}
const ivec2 WHOLE = ivec2(4096);

void main() {
	vec2 spot = at * 0.5 + 0.5;
	vec2 place = spot * vec2(8.2, 18.0);
	vec2 turned = vec2(place.x * 0.82 + place.y * 0.57, place.y * 0.82 - place.x * 0.57 + 8.0);
	float cloud = layers(place * 0.55 + 3.0, WHOLE);
	float rough = layers(turned * 2.9 + 17.0, WHOLE);
	float fleck = noise(turned * 29.0 + 5.0, WHOLE);
	float bend = place.y + 0.11 * place.x + 1.1 * (cloud - 0.5) + 0.1 * (rough - 0.5) + 2.0;
	float stack = (bend + 0.9 * noise(vec2(7.5, bend * 0.6), WHOLE)) * 0.7;
	int bed = int(stack);
	float level = mix(hash(ivec2(11, bed - 1)), hash(ivec2(11, bed)), smoothstep(0.0, 0.05, fract(stack)));
	float lamina = 0.55 * noise(vec2(3.5, bend * 6.0), WHOLE) + 0.45 * noise(vec2(9.5, bend * 21.0), WHOLE);
	float parting = (1.0 - smoothstep(0.5, 1.5, fract(stack) / fwidth(stack))) * step(0.45, hash(ivec2(23, bed)));
	float vein = 0.88 * facets(turned * 0.4 + 31.0) + 0.12 * rough;
	float joint = (1.0 - smoothstep(0.5, 1.4, abs(vein - 0.5) / fwidth(vein))) * smoothstep(0.48, 0.6, noise(place * 0.4 + 40.0, WHOLE));
	float rim = min(place.x, min(abs(place.x - 5.6), abs(place.x - 7.4)));
	float skin = 0.72 * facets(turned * 0.85 + 21.0) + 0.28 * facets(turned * 3.4 + 2.0) + 0.2 * exp(-rim * 1.5);
	float flaked = smoothstep(0.72, 0.74, skin);
	float run = smoothstep(0.5, 0.74, layers(place * vec2(5.8, 0.11) + 7.0, WHOLE)) * (0.35 + 0.65 * spot.y);
	float pits = smoothstep(0.8, 0.95, noise(turned * 18.6 + 9.0, WHOLE)) * smoothstep(0.42, 0.62, rough);
	float tone = 0.5 + 0.3 * (level - 0.5) + 0.26 * (lamina - 0.5) + 0.3 * (rough - 0.5) + 0.2 * (fleck - 0.5) - 0.12 * run;
	color = vec4(
		tone + 0.2 * clamp(dFdy(flaked) * 1.5, -1.0, 1.0),
		flaked,
		max(max(parting * 0.8, joint), 0.7 * pits),
		0.6 * facets(turned * 1.9 + 4.0) + 0.28 * facets(turned * 5.3 + 9.0) + 0.12 * facets(turned * 15.0 + 1.0)
	);
}`;

const SALT_BAKE = `${NOISE}
void main() {
	vec2 spot = at * 0.5 + 0.5;
	vec2 bent = spot * 5.0 + 0.7 * (vec2(layers(spot * 6.0, ivec2(6)), layers(spot * 6.0 + 17.0, ivec2(6))) - 0.5);
	vec2 cell = floor(bent);
	float first = 9.0;
	float second = 9.0;
	for (int i = 0; i < 9; i++) {
		vec2 next = cell + vec2(i % 3 - 1, i / 3 - 1);
		ivec2 key = (ivec2(next) + 10) % 5;
		float far = distance(bent, next + 0.5 + 0.95 * (vec2(hash(key + 31), hash(key + 77)) - 0.5));
		second = min(second, max(first, far));
		first = min(first, far);
	}
	float gap = second - first;
	float rough = layers(spot * 64.0 + 3.0, ivec2(64));
	float clump = layers(spot * 24.0 + 8.0, ivec2(24));
	float alive = smoothstep(0.38, 0.62, layers(spot * 7.0 + 5.0, ivec2(7)));
	float ridge = (1.0 - smoothstep(0.0, 0.03 + 0.2 * rough * alive, gap)) * (0.2 + 0.8 * alive);
	float grains = noise(spot * 420.0, ivec2(420));
	float crumb = 0.34 * (1.0 - smoothstep(0.0, 0.3, gap)) * alive + 0.56 * clump + 0.42 * rough + 0.16 * grains;
	color = vec4(ridge * (0.3 + rough), smoothstep(0.82, 0.87, crumb), 0.5 * rough + 0.5 * grains, layers(spot * 5.0 + 9.0, ivec2(5)));
}`;

const BLOCK = `#version 300 es
precision highp float;
precision highp int;

layout(std140) uniform Scene {
	vec2 uSpan;
	vec2 uShift;
	vec3 uEye;
	float uPixel;
	vec3 uAhead;
	float uHold;
	vec3 uRight;
	float uLift;
	float uLap;
	float uTurn;
	float uFormed;
	float uPresent;
	vec3 uShade;
	float uLoss;
	vec3 uBeam;
	float uAdapt;
	vec3 uDisc;
	float uBroad;
	vec3 uSky;
	float uGap;
	vec3 uFloor;
	float uDrawn;
	vec3 uRock;
	float uOpen;
	vec3 uGlow;
	float uChipCount;
	vec3 uSlab;
	float uRingCount;
	vec3 uFigure;
	float uSquint;
	vec4 uTone;
	vec4 uChips[${CHIPS.length}];
	vec4 uRings[${RINGS * 2}];
};

const float SUN_SIZE = ${glsl(SUN.size)};
const vec3 SUN = vec3(${glsl(-Math.sin(SUN.yaw) * Math.cos(SUN.rise), Math.sin(SUN.rise), -Math.cos(SUN.yaw) * Math.cos(SUN.rise))});
const vec2 SHADOW = vec2(${glsl(Math.sin(SUN.yaw), Math.cos(SUN.yaw))});
const float SLOPE = ${glsl(Math.tan(SUN.rise))};
`;

const LOOKOUT = `${BLOCK}
out vec2 at;
flat out vec2 sight;

vec2 look() {
	float behind = dot(uEye.xz, SHADOW);
	float blur = SUN_SIZE * max(behind, 1.0);
	float beside = abs(dot(uEye.xz, vec2(-SHADOW.y, SHADOW.x))) - uBroad;
	float above = uEye.y + behind * SLOPE - uLift - uSlab.y;
	float showing = behind > 0.0 ? smoothstep(-blur, blur, max(beside, above)) : 1.0;
	float away = 0.5 + 0.5 * dot(uAhead.xz, SHADOW);
	float high = smoothstep(4.0, 30.0, uEye.y);
	return vec2(showing, uTone.x * (1.0 + uAdapt * (smoothstep(0.0, 0.3, away) + 0.3 * high)));
}
`;

const SCREEN_VERTEX = `${LOOKOUT}
void main() {
	at = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2) * 2.0 - 1.0;
	sight = look();
	gl_Position = vec4(at, 0.0, 1.0);
}`;

const boxVertex = (low: string, high: string, pad: string) => `${LOOKOUT}
flat out float mirrored;

void main() {
	mirrored = gl_InstanceID == 0 ? 1.0 : 0.0;
	vec3 low = ${low};
	vec3 high = ${high};
	vec2 pad = ${pad};
	vec2 least = vec2(9.0);
	vec2 most = vec2(-9.0);
	for (int i = 0; i < 8; i++) {
		vec3 corner = mix(low, high, vec3(i & 1, (i >> 1) & 1, i >> 2)) - uEye;
		vec2 spot = (vec2(dot(corner, uRight), corner.y) / dot(corner, uAhead) - uShift) / uSpan;
		least = min(least, spot - pad);
		most = max(most, spot + pad);
	}
	at = clamp(mix(least, most, vec2(gl_VertexID & 1, gl_VertexID >> 1)), -1.0, 1.0);
	sight = look();
	gl_Position = vec4(at, 0.0, 1.0);
}`;

const STONE_VERTEX = boxVertex(
	"vec3(-uSlab.x, mix(uLift, -uLift - uSlab.y, mirrored), -uSlab.z)",
	"vec3(uSlab.x, mix(uLift + uSlab.y, 0.0, mirrored), uSlab.z)",
	"mix(vec2(0.004), vec2(0.07, 0.01), mirrored)",
);

const HAZE_VERTEX = boxVertex(
	"vec3(min(-uSlab.x, uFigure.x - 0.45), -uLift - uSlab.y, min(-uSlab.z, uFigure.y - 0.45))",
	"vec3(max(uSlab.x, uFigure.x + 0.45), uLift + uSlab.y, max(uSlab.z, uFigure.y + 0.45))",
	"vec2(0.08, 0.02)",
);

const FIGURE_VERTEX = boxVertex(
	"vec3(uFigure.x - 0.45, mix(0.0, -2.4 * uFigure.z, mirrored), uFigure.y - 0.45)",
	"vec3(uFigure.x + 0.45, mix(uFigure.z, 0.0, mirrored), uFigure.y + 0.45)",
	"mix(vec2(0.002, 0.004), vec2(0.03, 0.004), mirrored)",
);

const SCENE = `${BLOCK}
in vec2 at;
flat in vec2 sight;

const float FAR = 6000.0;
const float DENSITY = 2.4;
const float GROWTH = 78.0 * 78.0;

vec3 rayOf(vec2 lens) {
	return normalize(uAhead + uRight * lens.x + vec3(0.0, lens.y, 0.0));
}

float thickness(float climb) {
	return DENSITY / (1.0 + 1.1 * abs(climb));
}

float clearTo(float reach, float thick) {
	float square = reach * reach;
	return exp(-thick * square / (square + GROWTH));
}

float throwOf(vec3 d) {
	float facing = dot(d, SUN);
	float wide = 1.6084 - 1.56 * facing;
	float tight = 1.7744 - 1.76 * facing;
	return 0.0196 / (wide * sqrt(wide)) + 0.0006 / (tight * sqrt(tight));
}

vec3 sunlit(vec3 d) {
	float facing = dot(d, SUN);
	vec3 seen = vec3(throwOf(d));
	if (facing < 0.3) {
		vec3 bow = (facing + vec3(0.779, 0.79, 0.8)) / 0.036;
		float inner = (facing + 0.874) / 0.022;
		seen += (1.0 - smoothstep(-1.0, 0.3, facing)) * (0.04 + 0.5 * exp(-9.0 * abs(d.y)));
		seen += 0.05 * (1.0 - smoothstep(-0.84, -0.77, facing)) + 0.03 * exp(-inner * inner) + 0.1 * exp(-bow * bow);
	}
	return uBeam * seen;
}

vec3 shadeOf(vec3 o, vec3 d) {
	vec2 aside = vec2(-SHADOW.y, SHADOW.x);
	float behind = dot(o.xz, SHADOW);
	float away = dot(d.xz, SHADOW);
	away = abs(away) < 1e-6 ? 1e-6 : away;
	float across = dot(o.xz, aside);
	float drift = dot(d.xz, aside);
	float tall = o.y + behind * SLOPE;
	float climb = d.y + away * SLOPE;
	vec4 level = vec4(across - uBroad, -across - uBroad, tall - uLift - uSlab.y, uLift > 0.0 ? uLift - tall : -FAR);
	vec4 slope = vec4(drift, -drift, climb, -climb);
	slope += (1.0 - step(vec4(1e-6), abs(slope))) * 1e-6;
	vec4 meet = -level / slope;
	vec4 leaving = step(0.0, slope);
	vec4 low = mix(meet, vec4(0.0), leaving);
	vec4 high = mix(vec4(FAR), meet, leaving);
	float plane = -behind / away;
	float start = max(max(low.x, low.y), max(max(low.z, low.w), away > 0.0 ? plane : 0.0));
	start = max(start, 0.0);
	float stop = max(start, min(min(high.x, high.y), min(min(high.z, high.w), away > 0.0 ? FAR : plane)));
	float middle = min(0.5 * (start + stop), start + 50.0);
	vec4 room = -level - slope * middle;
	float gone = max(behind + away * middle, 0.0);
	float cover = clamp(min(min(room.x, room.y), min(room.z, room.w)) / (2.4 * SUN_SIZE * gone + 0.05), 0.0, 1.0);
	return vec3(start, stop, cover * cover * (3.0 - 2.0 * cover));
}

vec3 veil(vec3 thrown, vec3 dark, float from, float to, float thick) {
	float all = clearTo(from, thick) - clearTo(to, thick);
	float lost = (clearTo(clamp(dark.x, from, to), thick) - clearTo(clamp(dark.y, from, to), thick)) * dark.z;
	return uShade * (all - uLoss * lost) + thrown * (all - lost);
}

vec3 glare(vec3 ray) {
	vec3 off = ray - SUN;
	float square = dot(off, off);
	float tight = 1.0 + square * 5000.0;
	return uDisc * sight.x * (0.05 / (tight * tight) + 0.0055 / ((1.0 + square * 900.0) * (1.0 + square * 360.0)));
}

vec3 mistLight(vec3 thrown, vec3 dark, float reach) {
	float inside = smoothstep(dark.x - 6.0, dark.x + 6.0, reach) * (1.0 - smoothstep(dark.y - 4.0, dark.y + 4.0, reach)) * dark.z;
	return uShade * (1.0 - uLoss * inside) + thrown * (1.0 - inside);
}

float spill(vec3 o, vec3 d, float reach) {
	float side = uEye.z < 0.0 ? -1.0 : 1.0;
	vec2 from = vec2(o.x, o.z * side - uSlab.z);
	vec2 way = vec2(d.x, d.z * side);
	float speed = dot(way, way) + 1e-6;
	float near = -dot(from, way) / speed;
	float plane = -from.y / (abs(way.y) < 1e-5 ? 1e-5 : way.y);
	float start = way.y < 0.0 ? 0.0 : max(plane, 0.0);
	float stop = way.y < 0.0 ? min(reach, plane) : reach;
	if (stop <= start) return 0.0;
	vec2 close = from + way * near;
	float tall = o.y + d.y * clamp(near, start, stop) - uLift;
	float over = max(max(tall - uSlab.y, -tall), 0.0);
	float square = dot(close, close) + over * over + 0.05;
	float miss = sqrt(square);
	float root = sqrt(speed);
	float a = start - near;
	float b = stop - near;
	float swell = 0.5 * way.y / speed * log((speed * b * b + square) / (speed * a * a + square));
	float turn = close.y / (root * miss) * (atan(root * b / miss) - atan(root * a / miss));
	float foot = 0.65 + 0.35 * tall / sqrt(tall * tall + 9.0);
	float head = uSlab.y - tall;
	head /= sqrt(head * head + 9.0);
	return max(swell + turn, 0.0) * max(0.5 * (foot + head), 0.0) * exp(-0.07 * miss) * uOpen;
}

vec3 develop(vec3 light) {
	light *= sight.y * (1.0 - 0.045 * dot(at, at));
	vec3 shown = 1.0 - exp(-light);
	shown = mix(shown, shown * shown * (3.0 - 2.0 * shown), 0.3);
	shown = mix(shown * 12.92, 1.055 * pow(max(shown, vec3(0.0031308)), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, shown));
	float dither = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5;
	return shown + dither / 255.0;
}
`;

const MIST = `
uniform sampler2D uMist;

const vec4 FAR_BANK = vec4(193.86, 4.0, 0.32, 0.1);
const vec4 MID_BANK = vec4(117.46, 1.0, 0.034, 0.63);
const vec4 NEAR_BANK = vec4(66.54, -1.0, 0.59, 0.4);
const vec3 FAR_MIST = vec3(1.6, 10.0, 0.07);
const vec3 MID_MIST = vec3(1.1, 16.0, 0.13);
const vec3 NEAR_MIST = vec3(0.5, 22.0, 0.55);

float wisp(vec4 bank, vec3 mist, vec2 lens) {
	float tall = abs(uEye.y + lens.y * bank.x);
	float across = lens.x * bank.x / 160.0 + mist.y * uLap - bank.y * uTurn + bank.z;
	float drift = textureLod(uMist, vec2(across, tall / 26.0 + bank.w), 0.0).x;
	return mist.x * exp(-tall * mist.z) * (smoothstep(0.3, 0.7, drift) - 0.4);
}

`;

const AIR = `${SCENE}${MIST}
out vec4 air;

float greyOf(vec3 light) {
	return dot(light, vec3(0.2126, 0.7152, 0.0722));
}

vec3 lay(vec3 light, vec4 bank, vec3 mist, vec3 thrown, vec3 dark, float thick, vec2 lens) {
	float amount = wisp(bank, mist, lens) * clearTo(bank.x, thick);
	return light * (1.0 + min(amount, 0.0)) + mistLight(thrown, dark, bank.x) * max(amount, 0.0);
}

void main() {
	vec2 lens = at * uSpan + uShift;
	vec3 ray = rayOf(lens);
	float thick = thickness(ray.y);
	bool wet = ray.y < -1e-5;
	float toWater = wet ? min(-uEye.y / ray.y, FAR) : FAR;
	vec3 dark = shadeOf(uEye, ray);
	vec3 thrown = sunlit(ray);
	vec3 before = veil(thrown, dark, 0.0, toWater, thick);
	vec3 beyond = uSky * clearTo(FAR, thick);
	vec3 farDark = dark;
	vec3 farThrown = thrown;
	vec3 o = uEye + ray * toWater;
	vec3 d = vec3(ray.x, abs(ray.y), ray.z);
	if (wet) {
		farDark = shadeOf(o, d);
		farDark.xy += toWater;
		farThrown = sunlit(d);
		beyond += veil(farThrown, farDark, toWater, FAR, thick);
	}
	if (uOpen > 0.001) {
		before += uGlow * spill(uEye, ray, toWater) * uTone.y;
		if (wet) beyond += uGlow * spill(o, d, FAR) * uTone.y;
	}
	vec3 light = before + beyond;
	float share = wet ? greyOf(before) / max(greyOf(light), 1e-5) : 1.0;
	light = lay(light, FAR_BANK, FAR_MIST, farThrown, farDark, thick, lens);
	light = lay(light, MID_BANK, MID_MIST, farThrown, farDark, thick, lens);
	float near = clamp(wisp(NEAR_BANK, NEAR_MIST, lens), 0.0, 1.0);
	air = vec4(mix(light, mistLight(thrown, dark, NEAR_BANK.x), near) + glare(ray), share);
}`;

const HAZE = `${SCENE}${MIST}
out vec4 color;

void main() {
	vec2 lens = at * uSpan + uShift;
	vec3 ray = rayOf(lens);
	float thick = thickness(ray.y) * uHold;
	float reach = -dot(uEye, uAhead) / dot(ray, uAhead);
	vec3 dark = shadeOf(uEye, ray);
	vec3 thrown = sunlit(ray);
	float near = clamp(wisp(NEAR_BANK, NEAR_MIST, lens), 0.0, 1.0);
	vec3 light = mix(veil(thrown, dark, 0.0, reach, thick), mistLight(thrown, dark, NEAR_BANK.x), near);
	color = vec4(light + glare(ray), clearTo(reach, thick) * (1.0 - near));
}`;

const RIPPLE = `${SCENE}
uniform sampler2D uMist;
out vec4 color;

vec2 rings(vec2 spot) {
	vec2 slope = vec2(0.0);
	for (int i = 0; i < int(uRingCount); i++) {
		vec4 ring = uRings[i * 2];
		vec4 wave = uRings[i * 2 + 1];
		vec2 away = spot - (ring.z > 0.0 ? clamp(spot, -uSlab.xz, uSlab.xz) : ring.xy);
		float span = length(away);
		float phase = (span - wave.x) * wave.y;
		slope += away / max(span, 0.02) * wave.z * exp(-phase * phase) * cos(phase * 4.2);
	}
	return slope;
}

void main() {
	vec3 ray = rayOf(at * uSpan + uShift);
	float reach = uEye.y / max(-ray.y, 1e-5);
	color = vec4(0.0);
	if (reach < 160.0) {
		vec2 spot = uEye.xz + ray.xz * reach;
		float calm = smoothstep(0.35, 0.65, textureLod(uMist, spot.yx * 0.037 - vec2(13.0, 20.0) * uLap, 1.0).x);
		float crust = smoothstep(0.32, 0.66, textureLod(uMist, spot * 0.013 + 0.3, 0.0).y);
		color = vec4(rings(spot) / (1.0 + reach * 0.02), 0.25 + calm, crust);
	}
}`;

const WATER = `
uniform sampler2D uMist;
uniform sampler2D uRipple;
uniform sampler2D uSalt;

struct Surface {
	vec3 at;
	vec3 toward;
	float reach;
	float keep;
	vec3 under;
};

vec3 doorOnFloor(vec2 spot) {
	vec2 off = vec2(spot.x, abs(spot.y) - uSlab.z);
	float square = dot(off, off);
	return uGlow * uOpen * 0.35 * max(off.y, 0.0) * (1.0 / (square + 0.4) - 1.0 / (square + uSlab.y * uSlab.y));
}

Surface surfaceOf(vec3 ray, float thick) {
	Surface face;
	face.reach = uEye.y / max(-ray.y, 1e-5);
	face.at = uEye + ray * face.reach;
	vec2 spot = face.at.xz;
	vec2 wide = uRight.xz * face.reach * uPixel;
	vec2 deep = normalize(ray.xz) * face.reach * uPixel / max(-ray.y, 1e-4);
	vec4 calm = textureLod(uRipple, at * 0.5 + 0.5, 0.0);
	vec4 fine = textureGrad(uMist, spot * 0.21 + vec2(20.0, 13.0) * uLap, wide * 0.21, deep * 0.21);
	vec2 slope = calm.xy + (fine.wz - 0.5) * 0.008 * calm.z / (1.0 + face.reach * 0.02);
	vec3 n = normalize(vec3(-slope.x, 1.0, -slope.y));
	face.toward = reflect(ray, n);
	face.toward.y = max(abs(face.toward.y), 0.0004);
	float rest = 1.0 - clamp(-dot(ray, n), 0.0, 1.0);
	face.keep = 0.02 + 0.98 * rest * rest * rest * rest * rest;
	vec4 crust = textureGrad(uSalt, spot / 8.0, wide / 8.0, deep / 12.5);
	float crumb = crust.y * smoothstep(0.35, 0.75, calm.w) * smoothstep(9.0, 16.0, face.reach);
	face.keep *= 1.0 - crumb;
	float pale = 0.13 + 0.3 * crust.w + 0.1 * crust.z + 0.34 * crust.x * (0.35 + 0.8 * calm.w);
	float behind = 0.5 - 0.5 * dot(ray, SUN);
	vec3 matte = (uShade * (0.25 + 0.9 * crust.z) + uBeam * (throwOf(ray) * 0.2 + 0.5 * behind * behind * crust.z) + doorOnFloor(spot)) * crumb;
	face.under = ((uFloor + doorOnFloor(spot)) * pale * (1.0 - face.keep) * (1.0 - crumb) + matte) * clearTo(face.reach, thick);
	return face;
}
`;

const GROUND = `${SCENE}${WATER}
uniform sampler2D uAir;
out vec4 color;

float disc(vec3 d) {
	vec3 off = d - SUN;
	vec2 spot = vec2(dot(off, uRight), off.y) / SUN_SIZE;
	float limb = 1.0 - smoothstep(0.55, 1.3, length(spot));
	return step(0.0, dot(d, SUN)) * min(sight.x * 5.0, 1.0) * limb * sqrt(limb);
}

float brokenDisc(vec3 d, vec2 spot) {
	vec3 off = d - SUN;
	float aside = dot(off, uRight) / SUN_SIZE;
	if (dot(d, SUN) < 0.0 || abs(aside) > 5.0) return 0.0;
	vec2 rows = vec2(dot(spot, uRight.xz) * 0.09, dot(spot, uAhead.xz) * 0.5 + 40.0 * uLap);
	float chop = textureLod(uMist, rows, 1.5).z + 0.6 * textureLod(uMist, rows * 0.325, 0.0).z - 0.8;
	float tall = off.y / SUN_SIZE + chop * 6.0;
	aside += chop;
	return min(sight.x * 5.0, 1.0) * (0.8 * exp(-aside * aside * 1.5 - tall * tall * 0.2) + 0.012 * exp(-aside * aside * 0.35 - abs(tall) * 0.24));
}

void main() {
	vec3 ray = rayOf(at * uSpan + uShift);
	vec2 spot = at * 0.5 + 0.5;
	float thick = thickness(ray.y);
	vec3 light;
	if (ray.y < -1e-5) {
		Surface face = surfaceOf(ray, thick);
		vec2 moved = vec2(dot(face.toward - ray, uRight), -face.toward.y - ray.y) / uSpan * 0.5;
		vec4 air = textureLod(uAir, spot + moved, 0.0);
		float tilt = clamp((face.toward.y + ray.y) * 9.0, -0.3, 0.45);
		light = air.rgb * mix(face.keep, 1.0, air.a) * (1.0 - tilt) + face.under;
		light += uDisc * brokenDisc(face.toward, face.at.xz) * clearTo(FAR, thick) * face.keep;
	} else {
		light = textureLod(uAir, spot, 0.0).rgb + uDisc * disc(ray) * clearTo(FAR, thick);
	}
	color = vec4(develop(light), 1.0);
}`;

const STONE_PASS = `${SCENE}${WATER}
uniform sampler2D uGrain;
uniform sampler2D uHaze;
flat in float mirrored;
out vec4 color;

struct Strike {
	float reach;
	float cover;
	float inside;
	vec3 at;
	vec3 face;
	vec3 back;
};

float strip(float from, float to, float spot, float width) {
	return clamp((spot - from) / width + 0.5, 0.0, 1.0) - clamp((spot - to) / width + 0.5, 0.0, 1.0);
}

void cut(vec3 normal, float level, vec3 o, vec3 d, float width, inout vec2 span, inout Strike hit) {
	float within = dot(normal, o) - level;
	float slope = dot(normal, d);
	float a = within + slope * span.x;
	float b = within + slope * span.y;
	float deep = min(a, b);
	hit.cover *= clamp(0.5 - deep / width, 0.0, 1.0);
	hit.inside = min(hit.inside, -deep);
	float meet = -within / (abs(slope) < 1e-6 ? 1e-6 : slope);
	if (a > 0.0 && b > 0.0) span = vec2(a < b ? span.x : span.y);
	else if (a > 0.0) {
		span.x = meet;
		hit.face = normal;
	} else if (b > 0.0) {
		span.y = meet;
		hit.back = normal;
	}
}

void scoop(vec4 ball, vec3 o, vec3 d, float width, float skin, inout vec2 span, inout Strike hit) {
	vec3 to = o - ball.xyz;
	float along = dot(to, d);
	float inner = ball.w * ball.w - dot(to, to) + along * along;
	if (inner <= 0.0) return;
	float leave = sqrt(inner) - along;
	float enter = -sqrt(inner) - along;
	if (enter > span.x + width * 4.0 || leave < span.x) return;
	vec3 hollow = ball.xyz - o - d * leave;
	vec3 mouth = ball.xyz - o - d * enter;
	vec3 slide = hollow / dot(hollow, d);
	vec3 front = hit.face / dot(hit.face, d);
	float gone = clamp(0.5 + (span.x - enter) / (width * length(front - mouth / dot(mouth, d))), 0.0, 1.0);
	float left = clamp(0.5 + (span.y - leave) / (width * length(slide - hit.back / dot(hit.back, d))), 0.0, 1.0);
	hit.cover *= mix(1.0, left, gone);
	if (gone < 0.5) return;
	hit.inside = min(hit.inside, (span.y - leave) * 0.35);
	hit.face = mix(hit.face, hollow / ball.w, clamp((leave - span.x - skin) / (width * length(slide - front)), 0.0, 1.0));
	span.x = min(leave, span.y);
}

Strike strike(vec3 o, vec3 d, float walked, float soft) {
	Strike hit;
	vec2 way = d.xz;
	way += (1.0 - step(vec2(1e-6), abs(way))) * 1e-6;
	vec2 inv = 1.0 / way;
	vec2 mid = -inv * o.xz;
	vec2 room = abs(inv) * uSlab.xz;
	vec2 enter = mid - room;
	vec2 leave = mid + room;
	float middle = max(-dot(o.xz, way) / dot(way, way), 0.0);
	float width = uPixel * (walked + middle) + soft * middle;
	float blur = log2(1.0 + width * 60.0);
	float turn = o.x * way.y - o.z * way.x;
	float aside = (abs(turn) - abs(way.y) * uSlab.x - abs(way.x) * uSlab.z) * inversesqrt(dot(way, way));
	float up = o.y + d.y * middle - uLift;
	float beside = turn < 0.0 ? 0.12 : 0.56;
	float bitten = smoothstep(0.42, 0.62, textureLod(uGrain, vec2(beside + 0.2, up * 0.012 + 0.2), 0.0).w);
	aside += 0.34 * bitten * max(textureLod(uGrain, vec2(beside, up * 0.045), blur).w - 0.42, 0.0);
	vec2 span = vec2(max(enter.x, enter.y), min(leave.x, leave.y));
	if (span.x > span.y) span = vec2(clamp(0.5 * (span.x + span.y), middle - length(uSlab.xz), middle + length(uSlab.xz)));
	hit.face = enter.x > enter.y ? vec3(-sign(way.x), 0.0, 0.0) : vec3(0.0, 0.0, -sign(way.y));
	hit.back = leave.x < leave.y ? vec3(sign(way.x), 0.0, 0.0) : vec3(0.0, 0.0, sign(way.y));
	hit.cover = clamp(0.5 - aside / width, 0.0, 1.0) * step(0.0, min(leave.x, leave.y));
	hit.inside = -aside;
	if (hit.cover > 0.0) {
		float jag = textureLod(uGrain, vec2(0.31, up * 0.05), blur).w - 0.5;
		vec3 entry = o + d * span.x;
		float skin = 0.5 * max(textureLod(uGrain, vec2(dot(entry.xz, vec2(0.13, 0.19)), entry.y * 0.06 + 0.4), blur + 0.5).w - 0.3, 0.0);
		float crown = textureLod(uGrain, vec2(0.77, dot(o.xz + way * span.x, vec2(0.045, 0.04)) + 0.5), blur + 2.0).w;
		cut(vec3(0.0, 1.0, 0.0), uLift + uSlab.y - 0.45 * max(crown - 0.52, 0.0), o, d, width, span, hit);
		cut(vec3(0.0, -1.0, 0.0), uLift > 0.0 ? -uLift : 1.0, o, d, width, span, hit);
		for (int i = 0; i < int(uChipCount); i++) scoop(uChips[i] * vec4(1.0, 1.0, 1.0, 1.0 + 0.13 * jag), o, d, width, skin, span, hit);
	}
	hit.reach = span.x;
	hit.at = o + d * span.x;
	return hit;
}

vec3 polish(vec3 n, vec3 d, vec3 body, float shine, float film, float sunny) {
	float glance = clamp(1.0 + dot(d, n), 0.0, 1.0);
	float square = glance * glance;
	float mirror = shine * film * (0.016 + 0.3 * square * square * glance);
	vec3 bounce = reflect(d, n);
	vec3 seen = uShade + uBeam * throwOf(vec3(bounce.x, abs(bounce.y), bounce.z)) * 0.8;
	vec3 direct = mix(vec3(uBeam.y), uBeam, 0.75) * max(dot(n, SUN), 0.0) * sunny * (body * 2.0 / (1.0 + 10.0 * dot(body, vec3(0.2126, 0.7152, 0.0722))) + 0.018 * shine / (film * film));
	return body * uShade * (1.0 + 0.2 * n.y) + seen * mirror + direct;
}

vec3 doorway(vec3 light, vec3 p, vec3 d, float up, float width, vec4 fine, float tone, bool hidden) {
	float ajar = smoothstep(0.05, 0.5, uGap);
	float taper = mix(1.0 - smoothstep(uSlab.y - 2.4, uSlab.y - 0.5, up), 1.0, ajar);
	float drawn = smoothstep(0.0, 0.8, up - uSlab.y * (1.0 - uDrawn * 1.05));
	float blur = log2(1.0 + width * 60.0);
	float x = p.x - 0.09 * (textureLod(uGrain, vec2(0.52, up * 0.045), max(blur, 3.0)).w - 0.5);
	float wide = uGap * taper * mix(0.85 + 0.3 * fine.w, 1.0, ajar) + 0.12 * ajar * max(fine.w - 0.58, 0.0);
	float off = max(abs(x) - wide, 0.0);
	vec3 ember = pow(uGlow / max(max(uGlow.r, uGlow.g), max(uGlow.b, 1e-4)), vec3(5.0));
	ember *= (uGlow.r + uGlow.g + uGlow.b) / max(3.0 * (ember.r + ember.g + ember.b), 1e-4);
	vec3 halo = uGlow * 0.045 * exp(-off * 11.0);
	halo += ember * mix(0.012, 0.085, uOpen) * exp(-off * mix(2.2, 3.2, uOpen));
	halo += ember * uOpen * (0.02 * exp(-off * 1.1) + 0.3 * exp(-off * 16.0));
	light += halo * drawn * taper * (0.35 + 0.95 * tone);
	float inside = strip(-wide, wide, x, width) * drawn;
	if (hidden || inside <= 0.0) return light;
	float through = d.x / max(abs(d.z), 0.05) * uSlab.z * 2.0;
	float deep = clamp((sign(through) * wide - x) / through, 0.0, 1.0);
	vec4 wall = textureLod(uGrain, vec2(0.69 + 0.22 * deep, up / 18.0), blur);
	vec3 jamb = mix(ember, uGlow, deep) * (0.08 + 0.5 * deep * deep) * (0.35 + 1.3 * wall.x) * (1.0 - 0.6 * wall.z);
	vec3 core = uGlow * (0.34 + 0.3 * exp(-0.14 * up));
	vec3 seen = mix(uGlow, mix(jamb, core, smoothstep(0.93, 1.0, deep)), ajar);
	return mix(light, seen, inside);
}

vec3 rock(Strike hit, vec3 d, float width) {
	vec3 p = hit.at;
	vec3 axis = normalize(hit.face);
	vec3 n = axis;
	float up = p.y - uLift;
	bool side = abs(n.x) > 0.99;
	bool front = abs(n.z) > 0.99;
	bool lying = abs(n.y) > 0.99;
	float dry = (1.0 - mirrored) * smoothstep(0.1, 1.8, p.y);
	float leaf = p.x - clamp(p.x, -uGap, uGap);
	float along = side ? uSlab.x * 2.0 + uSlab.z - p.z * n.x : leaf * (front ? n.z : 1.0) + uSlab.x;
	float slant = width / max(-dot(n, d), 0.08);
	vec2 place = vec2(along / 8.2, (lying ? 9.0 + p.z : up) / 18.0);
	vec2 run = vec2(slant / 8.2, 0.0);
	vec2 rise = vec2(0.0, width / 18.0);
	vec4 grain = textureGrad(uGrain, place, run, rise);
	mat2 askew = mat2(4.0, 1.3667, -6.5854, 4.0);
	vec4 fine = textureGrad(uGrain, askew * place + 0.37, askew * run, askew * rise);
	float tone = clamp(0.5 + 2.1 * (grain.x - 0.5) + 0.7 * (fine.x - 0.5), 0.05, 1.3) * (1.0 - 0.7 * grain.z);
	float tide = 0.5 + (grain.w - 0.5) * 0.8;
	float wet = (1.0 - smoothstep(tide - 0.3, tide + 0.2, up)) * step(uLift, 0.0);
	float broken = smoothstep(0.0, 0.05, 1.0 - max(abs(n.x), max(abs(n.y), abs(n.z))));
	float raw = max(broken, 0.75 * grain.y);
	float fresh = mix(6.0, 0.4, smoothstep(0.006, 0.04, dot(uRock, vec3(0.2126, 0.7152, 0.0722))));
	n = normalize(n + raw * 0.9 * (vec3(grain.w, fine.w, grain.x) - 0.5));
	vec3 body = uRock * (0.3 + 1.3 * tone) * (1.0 + fresh * (broken + 0.14 * grain.y)) * mix(1.0, 0.45, wet);
	float shine = (0.12 + 2.6 * tone * tone) * (1.0 - 0.8 * raw);
	float film = 1.0 + 0.7 * wet;
	float worn = smoothstep(0.3, 0.7, grain.w);
	if (side || front || lying) {
		vec3 room = vec3(uSlab.x - abs(p.x), uSlab.y - up, uSlab.z - abs(p.z)) + abs(axis) * FAR;
		float reach = min(room.x, min(room.y, room.z));
		vec3 beside = room.x <= reach ? vec3(sign(p.x), 0.0, 0.0) : room.y <= reach ? vec3(0.0, 1.0, 0.0) : vec3(0.0, 0.0, sign(p.z));
		float ridge = dry * strip(-0.012 - 0.03 * worn, 0.012 + 0.03 * worn, reach, slant) * (0.45 + 0.55 * worn);
		n = normalize(mix(n, beside, 0.5 * dry * max(ridge, 1.0 - 2.0 * reach / slant)));
		body = mix(body, uRock * (1.0 + 0.5 * fresh), ridge);
		shine = mix(shine, 1.6, ridge);
		film = mix(film, 1.0, ridge);
	}
	float high = clamp(up / uSlab.y, 0.0, 1.0);
	float sunny = 0.3 + 6.5 * high * high;
	if (dot(axis, SUN) > 0.0) {
		vec2 toSun = vec2((side ? -SUN.z * axis.x : SUN.x * axis.z) / 8.2, SUN.y / 18.0);
		vec4 sunward = textureGrad(uGrain, place + 0.16 * toSun, run, rise);
		sunny *= clamp(1.0 + 7.0 * (grain.x - sunward.x) + 1.4 * (grain.y - sunward.y), 0.12, 2.4);
	}
	vec3 light = polish(n, d, body, shine, film, sunny);
	light += dry * strip(0.0, 0.036, hit.inside, width) * uBeam * throwOf(d) * (0.15 + 1.1 * worn) * (0.05 + 2.0 * exp(-distance(d, SUN) * 26.0));
	if (uLift <= 0.0) {
		float level = up + 0.3 * (grain.w - 0.5);
		float grown = smoothstep(0.0, 0.2, 0.55 * fine.x + 0.6 * fine.w - 0.37 - 0.9 * max(level, 0.0));
		float off = (level - 0.72) / 0.03;
		float tideMark = exp(-off * off) * smoothstep(0.46, 0.62, fine.w) * smoothstep(0.4, 0.6, grain.x);
		vec3 salt = (uShade + uBeam * 0.35 * max(dot(axis, SUN), 0.0)) * (0.24 + 0.4 * fine.x);
		light = mix(light, salt, min(grown * 0.85 + 0.3 * tideMark, 1.0) * (1.0 - 0.45 * mirrored));
		light += (1.0 - mirrored) * strip(-0.03, 0.02, p.y, width) * (uShade * 0.3 + uBeam * throwOf(d) * 0.3) * smoothstep(0.4, 0.6, fine.w);
	}
	return doorway(light, p, d, up, slant, fine, tone, side || axis.y > 0.99);
}

void main() {
	vec3 ray = rayOf(at * uSpan + uShift);
	Surface face = Surface(uEye, ray, 0.0, 1.0, vec3(0.0));
	float soft = 0.0;
	if (mirrored > 0.5) {
		if (ray.y > -1e-5) discard;
		face = surfaceOf(ray, thickness(ray.y));
		if (uLift <= 0.0 && abs(face.at.x) < uSlab.x - 0.02 && abs(face.at.z) < uSlab.z - 0.02) discard;
		soft = 0.0016;
	}
	Strike hit = strike(face.at, face.toward, face.reach, soft);
	if (hit.cover <= 0.0 || (mirrored < 0.5 && uEye.y + ray.y * hit.reach < 0.0)) discard;
	vec3 light = rock(hit, face.toward, uPixel * (face.reach + hit.reach) + soft * hit.reach);
	vec4 haze = textureLod(uHaze, at * 0.5 + 0.5, 0.0);
	light = (light * face.keep + face.under) * haze.a + haze.rgb;
	float cover = mix(hit.cover, smoothstep(0.0, 1.0, hit.cover), mirrored);
	if (uFormed < 1.0) {
		float drift = textureLod(uMist, at * vec2(0.4, 0.26) + 0.4, 0.0).x;
		cover *= smoothstep(0.0, 1.0, uFormed * 2.0 - smoothstep(0.3, 0.68, drift));
	}
	color = vec4(develop(light), 1.0) * cover;
}`;

const FIGURE_PASS = `${SCENE}${WATER}
uniform sampler2D uBody;
uniform sampler2D uHaze;
flat in float mirrored;
out vec4 color;

vec3 cloth(float edge, vec3 d) {
	vec3 n = normalize(uRight * edge * 1.6 - uAhead * 0.8);
	float back = clamp(1.0 + dot(d, n), 0.0, 1.0);
	vec3 door = normalize(vec3(-uFigure.x, 0.0, uSlab.z - uFigure.y));
	float lit = max(dot(n, door), 0.0);
	vec3 warm = uGlow * uOpen * 0.09 * lit * lit * lit;
	return vec3(0.012, 0.012, 0.014) * uShade + (uShade + uBeam) * back * back * back * 0.05 + uBeam * 0.04 * max(dot(n, SUN), 0.0) + warm;
}

float pose(vec2 spot, float column, float blur) {
	return textureLod(uBody, vec2((column + 0.5 + spot.x * 1.594) / ${glsl(POSES + 1)}, 1.0 - 0.797 * spot.y), blur).a;
}

float body(vec2 spot, float side, float blur) {
	float lift = min(uSquint * 1.3, 1.0) * ${glsl(POSES - 1)};
	float from = min(floor(lift), ${glsl(POSES - 2)});
	float turned = mix(pose(spot, 1.0 + from, blur), pose(spot, 2.0 + from, blur), lift - from);
	return mix(pose(spot, 0.0, blur), turned, side);
}

void main() {
	vec3 ray = rayOf(at * uSpan + uShift);
	Surface face = Surface(uEye, ray, 0.0, 1.0, vec3(0.0));
	float soft = 0.0;
	if (mirrored > 0.5) {
		if (ray.y > -1e-5) discard;
		face = surfaceOf(ray, thickness(ray.y));
		soft = 0.0016;
	}
	vec2 facing = normalize(uFigure.xy - uEye.xz);
	float near = dot(uFigure.xy - face.at.xz, facing) / dot(face.toward.xz, facing);
	vec3 p = face.at + face.toward * near;
	float turned = dot(normalize(uFigure.xy), uRight.xz);
	float hand = turned < 0.0 ? -1.0 : 1.0;
	vec2 spot = vec2(dot(p.xz - uFigure.xy, vec2(-facing.y, facing.x)) * hand, p.y) / uFigure.z;
	if (near < 0.0 || abs(spot.x) > 0.25 || p.y < 0.0 || spot.y > 1.2) discard;
	float width = uPixel * (face.reach + near) + soft * near;
	float tail = smoothstep(0.0, 0.14, spot.x) * smoothstep(0.2, 0.3, spot.y) * (1.0 - smoothstep(0.36, 0.58, spot.y));
	spot.x -= tail * (0.012 * sin(uLap * ${glsl(FULL_TURN * 1187)}) + 0.008 * sin(uLap * ${glsl(FULL_TURN * 2069)}));
	float smear = mirrored * near * 0.0009;
	float blur = log2(max(max(width / uFigure.z, smear) * 204.0, 1.0));
	float side = smoothstep(0.3, 0.6, abs(turned));
	float ink = 0.0;
	for (int i = 0; i < 5; i++) ink += 0.2 * body(spot - vec2(0.0, (float(i) - 2.0) * smear), side, blur);
	float edge = body(spot - vec2(0.022, 0.0), side, blur + 1.0) - body(spot + vec2(0.022, 0.0), side, blur + 1.0);
	vec4 haze = textureLod(uHaze, at * 0.5 + 0.5, 0.0);
	vec3 light = (cloth(edge * hand, face.toward) * face.keep + face.under) * haze.a + haze.rgb;
	color = vec4(develop(light), 1.0) * ink * uPresent;
}`;

const BODY = {
	back: "M.6 4C6.6 4 10 8.8 9.8 15.4C9.6 20.6 8.2 24.4 5.8 27L6.8 31.6C10 34.6 15.4 35.6 19.4 38C24 40.8 25.4 46 26.2 53C27.2 62 28.6 71 28 80C27.4 88 25.4 94 23 98.6C23.4 114 25.6 130 28 145.4L20.6 147.6L21.6 192L23.6 204L8.8 204L8.4 192C7 176 5.4 162 3.6 149.6L1.6 149.4C-.4 164 -2.6 180 -3.4 193L-2.8 204L-17.4 204L-16.6 192C-17.2 176 -17 162 -16.6 147.8L-21.4 146.4C-20 130 -19 114 -19 98.4C-22.6 92 -24.6 86 -24.2 78C-23.6 68 -22.6 59 -21.2 50C-20 43 -17.4 39.4 -12 37C-8 35.2 -5.6 34 -4.8 31.4L-4 26.6C-6.6 23.6 -8.2 19.6 -8.2 15C-8.2 8.6 -5 4 .6 4Z",
	head: "M-7.6 -8.6C-9.6 -5.8 -9.6 -2.6 -9.4 -.4L-11.4 3.4L-9.6 4.8L-9.4 8.6C-8.6 11.2 -6 11.8 -2.6 11L-1.4 19L9.6 16.4C8.6 12 9.4 8.4 10.6 4.6C12.4 -2.6 11 -9.4 5.4 -12.4C.6 -14.8 -5 -12.8 -7.6 -8.6Z",
	coat: "M-5.6 35C-10.6 40 -13.8 49 -14.6 60C-15.2 70 -13.8 80 -12.6 90C-13 108 -12.6 128 -13.4 146.6L6 150L27.6 142.6C24.4 126 18.4 108 14.4 92C17.4 80 19 68 17.6 57C16.6 47.6 13.6 40 9.8 34.6L11 26.4L2.6 30Z",
	legs: "M-11.4 138C-11.4 158 -12.8 176 -13.2 192L-3 192C-1.6 176 1.2 160 3.4 147L6 192L15.6 192C16.6 174 18.6 158 19 138ZM-13.8 187L-14.6 194.6C-22 197 -26 200 -24.6 204L-1.6 204L-2.4 187ZM5.4 187L5 195C.2 197.2 -3.4 200.2 -3 204L17.4 204L16.2 187Z",
};
const OUTLINE =
	"M-91 1V-27L-90 -169L-84 -186L-83 -195L-85 -234L-88 -242V-261L-90 -275V-413L-89 -421L-90 -435L-89 -506L-90 -558L-39 -563L-26 -561L-16 -564L22 -565L60 -558V-545L73 -531L72 -528L79 -521L76 -514L80 -504L86 -499L90 -479V-450L89 -440L90 -399L88 -356L90 -348L91 -279L88 -272V-263L90 -254L91 1Z";

const mix = (a: number, b: number, share: number) => a + (b - a) * share;
const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));
const ease = (value: number) => {
	const part = clamp(value, 0, 1);
	return part * part * part * (part * (part * 6 - 15) + 10);
};
const settle = (value: number, goal: number, dt: number, lag: number) => {
	if (value === goal) return goal;
	const next = goal + (value - goal) * Math.exp(-dt / lag);
	return Math.abs(next - goal) < 0.0005 ? goal : next;
};

const toLinear = (hex: string): Rgb => {
	const digits = hex.replace("#", "");
	const value = Number.parseInt((digits.length < 6 ? digits.replace(/./g, "$&$&") : digits).slice(0, 6), 16);
	const channel = (shift: number) => {
		const part = ((value >> shift) & 255) / 255;
		return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
	};
	return [channel(16), channel(8), channel(0)];
};
const greyOf = ([r, g, b]: Rgb) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const scaled = (light: Rgb, by: Rgb | number): Rgb => light.map((part, i) => part * (typeof by === "number" ? by : by[i])) as Rgb;
const blend = (a: Rgb, b: Rgb, share: number): Rgb => a.map((part, i) => mix(part, b[i], share)) as Rgb;
const contrast = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);

const undevelop = (shown: Rgb): Rgb =>
	shown.map((part) => {
		let low = 0;
		let high = 0.985;
		for (let i = 0; i < 20; i++) {
			const guess = (low + high) / 2;
			if (0.7 * guess + 0.3 * guess * guess * (3 - 2 * guess) < part) low = guess;
			else high = guess;
		}
		return -Math.log(1 - low);
	}) as Rgb;

const expose = (light: Rgb) =>
	light.map((part) => {
		const seen = 1 - Math.exp(-part);
		return 0.7 * seen + 0.3 * seen * seen * (3 - 2 * seen);
	}) as Rgb;

const encoded = (shown: number) => (shown <= 0.0031308 ? shown * 12.92 : 1.055 * shown ** (1 / 2.4) - 0.055);

const bytesOf = (light: Rgb) => expose(light).map((shown) => Math.round(255 * encoded(shown)));

const develop = (light: Rgb, alpha = 1) => `rgb(${bytesOf(light).join(" ")} / ${alpha.toFixed(3)})`;

const throwAt = (angle: number) => {
	const facing = Math.cos(angle);
	return 0.0196 / (1.6084 - 1.56 * facing) ** 1.5 + 0.0006 / (1.7744 - 1.76 * facing) ** 1.5;
};

type Palette = Pick<Required<MonolithProps>, "slabColor" | "rimColor" | "sun" | "sunColor" | "backgroundColor">;

function lightOf({ slabColor, rimColor, sun, sunColor, backgroundColor }: Palette) {
	const base = toLinear(backgroundColor);
	const fog = undevelop(base);
	const grey = greyOf(fog);
	const vivid = ease(1 - (2 * Math.min(...base)) / Math.max(...base, 1e-4));
	const day = Math.min(grey, 1);
	const own = toLinear(sunColor);
	const tint = own.map((part) => (part / Math.max(greyOf(own), 0.02)) ** 1.15) as Rgb;
	const cool = scaled([0.82, 1, 1.23], grey * mix(0.86, 0.285, day));
	const shade = sun ? blend(cool, scaled(fog, mix(0.9, 0.3, day)), mix(0.2, 1, vivid)) : scaled(fog, 0.96);
	return {
		shade,
		beam: sun ? scaled(tint, 0.72 * grey + 0.05 * (1 - day)) : ([0, 0, 0] as Rgb),
		disc: sun ? scaled(tint, 7 + 27 * grey) : ([0, 0, 0] as Rgb),
		sky: scaled([0.4, 0.47, 0.58], grey),
		floor: sun ? scaled(shade, [0.92, 0.95, 0.9]) : scaled(fog, 0.36),
		rock: scaled(toLinear(slabColor), 0.9),
		glow: scaled(toLinear(rimColor), 1.9),
		dazzle: mix(0.42, 0.18, day),
	};
}

type Light = ReturnType<typeof lightOf>;

const fogAt = ({ shade, beam, sky }: Light, angle: number) =>
	shade.map((part, k) => (part + beam[k] * throwAt(angle)) * 0.91 + sky[k] * 0.09) as Rgb;

function fogPicture(light: Light) {
	const side = 48;
	const shades = 128;
	const pixels = 54 + shades * 4;
	const file = new Uint8Array(pixels + side * side);
	const head = new DataView(file.buffer);
	head.setUint16(0, 0x4d42, true);
	for (const [at, value] of [[2, file.length], [10, pixels], [14, 40], [18, side], [22, side], [26, 0x80001], [46, shades]]) head.setUint32(at, value, true);
	const shadeAt = (share: number) => bytesOf(fogAt(light, Math.atan(share * share * 0.546)));
	for (let i = 0; i < shades; i++) file.set(shadeAt(i / (shades - 1)).reverse(), 54 + i * 4);
	for (let i = 0; i < side * side; i++) {
		const far = Math.hypot((i % side) - side / 2 + 0.5, Math.floor(i / side) - side / 2 + 0.5) / (side / 2);
		file[pixels + i] = Math.sqrt(Math.min(far, 1)) * (shades - 1);
	}
	const url = `url(data:image/bmp;base64,${btoa(String.fromCharCode(...file))})`;
	return `rgb(${shadeAt(1).join(" ")}) ${url} calc(61cqi - 160.2cqh) -128.4cqh / 346cqh 346cqh no-repeat`;
}

function inkOn(light: Light) {
	const fog = greyOf(expose(fogAt(light, 0.33)));
	const [low, high] = [encoded(fog * 0.6), encoded(fog)];
	const lift = clamp((0.53 - low) / (1 - low), 0, 1);
	const sink = clamp((high - 0.386) / high, 0, 1);
	const pale = lift <= sink + 0.03;
	const soft = pale ? INK.dark : INK.light;
	const reached = contrast(greyOf(toLinear(soft)), fog * (pale ? 0.6 : 1));
	return { pale, ink: reached > 4.75 ? soft : pale ? "#000" : "#fff", veil: pale ? lift : sink };
}

const ROWS = [
	"lens",
	"eye",
	"ahead",
	"right",
	"now",
	"shade",
	"beam",
	"disc",
	"sky",
	"floor",
	"rock",
	"glow",
	"slab",
	"figure",
	"tone",
] as const;

function createScene() {
	const block = new Float32Array((ROWS.length + CHIPS.length + RINGS * 2) * 4);
	const row = (index: number) => block.subarray(index * 4, index * 4 + 4);
	const named = Object.fromEntries(ROWS.map((name, index) => [name, row(index)])) as Record<(typeof ROWS)[number], Float32Array>;
	return {
		...named,
		block,
		chips: CHIPS.map((_, index) => row(ROWS.length + index)),
		rings: Array.from({ length: RINGS * 2 }, (_, index) => row(ROWS.length + CHIPS.length + index)),
	};
}

type Scene = ReturnType<typeof createScene>;

function drawProfile(pen: CanvasRenderingContext2D, lift: number) {
	const elbow = [mix(4, -23, lift), mix(84, 47, lift)] as const;
	const wrist = [mix(-9, -18, lift), mix(100, 14, lift)] as const;
	const limb = (width: number, from: readonly [number, number], to: readonly [number, number]) => {
		pen.lineWidth = width;
		pen.beginPath();
		pen.moveTo(...from);
		pen.lineTo(...to);
		pen.stroke();
	};
	pen.save();
	pen.translate(4, 204);
	pen.rotate(0.05 * lift);
	pen.translate(-4, -204);
	pen.fill(new Path2D(BODY.coat));
	limb(11, [5, 48], elbow);
	limb(8.4, elbow, wrist);
	limb(5, wrist, [mix(-9, -7, lift), mix(104, 8.5, lift)]);
	pen.translate(3.6, 27.6);
	pen.rotate(mix(0.47, 0.2, lift));
	pen.translate(-3, -10);
	pen.fill(new Path2D(BODY.head));
	pen.restore();
	pen.fill(new Path2D(BODY.legs));
}

function drawFigure() {
	const canvas = document.createElement("canvas");
	canvas.width = 128 * (POSES + 1);
	canvas.height = 256;
	const pen = canvas.getContext("2d", { willReadFrequently: true });
	if (!pen) return canvas;
	pen.lineCap = "round";
	pen.translate(64, 52);
	pen.fill(new Path2D(BODY.back));
	for (let i = 0; i < POSES; i++) {
		pen.translate(128, 0);
		drawProfile(pen, i / (POSES - 1));
	}
	return canvas;
}

function createEngine(canvas: HTMLCanvasElement, scene: Scene) {
	const gl = canvas.getContext("webgl2", {
		alpha: false,
		antialias: false,
		depth: false,
		stencil: false,
		powerPreference: "high-performance",
	});
	if (!gl) return null;
	if (!gl.getExtension("EXT_color_buffer_float") && !gl.getExtension("EXT_color_buffer_half_float")) return null;
	const parallel = gl.getExtension("KHR_parallel_shader_compile");
	const sharper = gl.getExtension("EXT_texture_filter_anisotropic");

	const build = (vertex: string, fragment: string) => {
		const program = gl.createProgram() as WebGLProgram;
		for (const [kind, source] of [
			[gl.VERTEX_SHADER, vertex],
			[gl.FRAGMENT_SHADER, fragment],
		] as const) {
			const shader = gl.createShader(kind) as WebGLShader;
			gl.shaderSource(shader, source);
			gl.compileShader(shader);
			gl.attachShader(program, shader);
			gl.deleteShader(shader);
		}
		gl.linkProgram(program);
		return program;
	};

	const [mist, grain, salt] = [MIST_BAKE, GRAIN_BAKE, SALT_BAKE].map((fragment) => build(BAKE_VERTEX, fragment));
	const air = build(SCREEN_VERTEX, AIR);
	const ripple = build(SCREEN_VERTEX, RIPPLE);
	const haze = build(HAZE_VERTEX, HAZE);
	const ground = build(SCREEN_VERTEX, GROUND);
	const stone = build(STONE_VERTEX, STONE_PASS);
	const figure = build(FIGURE_VERTEX, FIGURE_PASS);
	const stoneFirst = [stone, figure];
	const figureFirst = [figure, stone];
	const targets = new Map([air, ripple, haze].map((program) => [program, gl.createFramebuffer()]));
	let light: WebGLTexture[] = [];
	let wide = 1;
	let high = 1;

	const switchTo = (program: WebGLProgram) => {
		gl.bindFramebuffer(gl.FRAMEBUFFER, targets.get(program) ?? null);
		gl.useProgram(program);
	};

	const bake = (program: WebGLProgram, unit: number, width: number, height: number, wrap: number, slants: number) => {
		gl.activeTexture(gl.TEXTURE0 + unit);
		const texture = gl.createTexture();
		gl.bindTexture(gl.TEXTURE_2D, texture);
		gl.texStorage2D(gl.TEXTURE_2D, Math.log2(Math.max(width, height)) + 1, gl.RGBA8, width, height);
		gl.bindFramebuffer(gl.FRAMEBUFFER, gl.createFramebuffer());
		gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
		gl.viewport(0, 0, width, height);
		gl.useProgram(program);
		gl.drawArrays(gl.TRIANGLES, 0, 3);
		gl.generateMipmap(gl.TEXTURE_2D);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
		for (const side of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, side, wrap);
		if (sharper) gl.texParameterf(gl.TEXTURE_2D, sharper.TEXTURE_MAX_ANISOTROPY_EXT, slants);
	};

	const loadFigure = () => {
		gl.activeTexture(gl.TEXTURE3);
		gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
		gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, drawFigure());
		gl.generateMipmap(gl.TEXTURE_2D);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
		for (const side of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, side, gl.CLAMP_TO_EDGE);
	};

	const half = (pixels: number, dpr: number) => Math.max(1, Math.round((pixels * 0.5) / dpr));

	const fit = ({ bufferWidth, bufferHeight, dpr }: Metrics) => {
		if (canvas.width === bufferWidth && canvas.height === bufferHeight && light.length > 0) return;
		canvas.width = bufferWidth;
		canvas.height = bufferHeight;
		wide = half(bufferWidth, dpr);
		high = half(bufferHeight, dpr);
		for (const texture of light) gl.deleteTexture(texture);
		light = [...targets.values()].map((target, index) => {
			const texture = gl.createTexture() as WebGLTexture;
			gl.activeTexture(gl.TEXTURE4 + index);
			gl.bindTexture(gl.TEXTURE_2D, texture);
			gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA16F, wide, high);
			for (const side of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, side, gl.CLAMP_TO_EDGE);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
			gl.bindFramebuffer(gl.FRAMEBUFFER, target);
			gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
			return texture;
		});
	};

	const layOut = (size: Metrics) => {
		gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, gl.createBuffer());
		gl.bufferData(gl.UNIFORM_BUFFER, scene.block.byteLength, gl.DYNAMIC_DRAW);
		gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
		loadFigure();
		fit(size);
	};

	const passes = [ripple, haze, figure, ground, air, stone];
	const unlinked = new Set([mist, salt, grain, ...passes]);

	const connect = (program: WebGLProgram) => {
		unlinked.delete(program);
		if (!passes.includes(program)) return;
		gl.useProgram(program);
		gl.uniformBlockBinding(program, gl.getUniformBlockIndex(program, "Scene"), 0);
		["uMist", "uGrain", "uSalt", "uBody", "uAir", "uRipple", "uHaze"].forEach((name, unit) =>
			gl.uniform1i(gl.getUniformLocation(program, name), unit),
		);
	};

	const warmUp = (program: WebGLProgram) => {
		switchTo(program);
		gl.viewport(0, 0, 1, 1);
		gl.drawArrays(gl.TRIANGLES, 0, 3);
	};

	const firstDraws = [
		{ program: mist, run: () => bake(mist, 0, 256, 256, gl.REPEAT, 1) },
		{ program: salt, run: () => bake(salt, 2, 1024, 1024, gl.REPEAT, 4) },
		{ program: grain, run: () => bake(grain, 1, 512, 1024, gl.MIRRORED_REPEAT, 4) },
		...passes.map((program) => ({ program, run: () => warmUp(program) })),
	];
	let fence = parallel ? null : gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
	if (fence) gl.flush();

	const drawNext = () => {
		const next = firstDraws[0];
		if (!next || unlinked.has(next.program)) return;
		firstDraws.shift();
		next.run();
		fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
		gl.flush();
	};

	return {
		gl,
		prepare(size: Metrics) {
			if (firstDraws.length === 0 && !fence) return "ready";
			if (gl.isContextLost()) return "compiling";
			if (light.length === 0) layOut(size);
			if (fence && gl.getSyncParameter(fence, gl.SYNC_STATUS) !== gl.SIGNALED) return "compiling";
			gl.deleteSync(fence);
			fence = null;
			for (const program of unlinked) {
				if (parallel && !gl.getProgramParameter(program, parallel.COMPLETION_STATUS_KHR)) continue;
				if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
					if (gl.isContextLost()) return "compiling";
					console.warn(gl.getProgramInfoLog(program), ...(gl.getAttachedShaders(program) ?? []).map((shader) => gl.getShaderInfoLog(shader)));
					return "failed";
				}
				connect(program);
				if (!parallel) break;
			}
			drawNext();
			return "compiling";
		},
		draw(size: Metrics) {
			fit(size);
			gl.bufferSubData(gl.UNIFORM_BUFFER, 0, scene.block);
			gl.viewport(0, 0, wide, high);
			switchTo(air);
			gl.drawArrays(gl.TRIANGLES, 0, 3);
			switchTo(ripple);
			gl.drawArrays(gl.TRIANGLES, 0, 3);
			switchTo(haze);
			gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
			switchTo(ground);
			gl.viewport(0, 0, canvas.width, canvas.height);
			gl.drawArrays(gl.TRIANGLES, 0, 3);
			const order = scene.figure[0] * scene.ahead[0] + scene.figure[1] * scene.ahead[2] < 0 ? stoneFirst : figureFirst;
			gl.enable(gl.BLEND);
			gl.useProgram(order[0]);
			gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, 2);
			gl.useProgram(order[1]);
			gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, 2);
			gl.disable(gl.BLEND);
		},
		dispose() {
			if (!gl.isContextLost()) gl.getExtension("WEBGL_lose_context")?.loseContext();
		},
	};
}

type Engine = NonNullable<ReturnType<typeof createEngine>>;

interface Look extends Light {
	homeYaw: number;
	sun: boolean;
	spinSpeed: number;
	floatAmp: number;
	scale: number;
	zoom: number;
	autoSpin: boolean;
	parallax: boolean;
	still: boolean;
	copy: boolean;
	pale: boolean;
}

function createVisit() {
	return {
		age: 0,
		time: 0,
		pace: 0,
		yaw: 0,
		yawSpeed: 0,
		climb: 0,
		climbSpeed: 0,
		home: true,
		held: false,
		rested: 0,
		hoverX: 0,
		hoverY: 0,
		leanX: 0,
		leanY: 0,
		near: 0,
		breath: 0,
		knock: 0,
		replies: 0,
		replyIn: 0,
		door: 0,
		doorSpeed: 0,
		squint: 0,
		openFor: 0,
		rings: Array.from({ length: RINGS }, () => ({ x: 0, z: 0, stone: 0, age: 0, force: 0, fade: 0, speed: 0, width: 0 })),
		nextStoneRing: 3.5,
	};
}

type Visit = ReturnType<typeof createVisit>;

const leftOf = ({ force, age, fade }: Visit["rings"][number]) => force * Math.exp(age * fade);

function dropRing({ rings }: Visit, x: number, z: number, reach: number, force: number, life = 2.6) {
	let slot = rings[0];
	for (const ring of rings) if (leftOf(ring) < leftOf(slot)) slot = ring;
	const size = clamp(reach / 16, 1, 3.6);
	slot.x = x;
	slot.z = z;
	slot.stone = 0;
	slot.age = 0;
	slot.force = force;
	slot.fade = -1 / life;
	slot.speed = 0.85 * size ** 0.8;
	slot.width = 0.24 * size;
	return slot;
}

function ringFromStone(visit: Visit, force: number) {
	dropRing(visit, 0, 0, DISTANCE, force).stone = 1;
	visit.nextStoneRing = visit.time + 9.5;
}

function spreadRings(scene: Scene, { rings }: Visit, dt: number) {
	let count = 0;
	for (let i = 0; i < RINGS; i++) {
		const ring = rings[i];
		if (ring.force === 0) continue;
		const age = ring.age + dt;
		ring.age = age;
		const left = ring.force * Math.exp(age * ring.fade);
		if (left < 0.0006) {
			ring.force = 0;
			continue;
		}
		const front = age * ring.speed;
		const at = scene.rings[count * 2];
		const wave = scene.rings[count * 2 + 1];
		at[0] = ring.x;
		at[1] = ring.z;
		at[2] = ring.stone;
		wave[0] = front;
		wave[1] = 1 / (ring.width + 0.1 * front);
		wave[2] = age < 0.25 ? left * age * 4 : left;
		count += 1;
	}
	scene.slab[3] = count;
}

function walk(visit: Visit, look: Look, dt: number) {
	if (visit.held) return;
	const pacing = look.autoSpin && !look.still;
	if (pacing) visit.pace += (dt * look.spinSpeed) / PACING;
	const goal = look.homeYaw + PACING * Math.sin(visit.pace);
	if (visit.home) {
		visit.yaw = goal;
		return;
	}
	visit.rested += dt;
	const back = pacing ? ease((visit.rested - 2.2) / 2) : 0;
	const drag = (1 - back) * (1 - Math.exp(-dt / 0.8));
	const lap = goal + Math.round((visit.yaw - goal) / FULL_TURN) * FULL_TURN;
	const along = look.spinSpeed * Math.cos(visit.pace);
	visit.yawSpeed +=
		back * WALK_BACK * (WALK_BACK * (lap - visit.yaw) + 2 * (along - visit.yawSpeed)) * dt - drag * visit.yawSpeed;
	visit.climbSpeed -= back * WALK_BACK * (WALK_BACK * visit.climb + 2 * visit.climbSpeed) * dt + drag * visit.climbSpeed;
	visit.yaw += visit.yawSpeed * dt;
	visit.climb = clamp(visit.climb + visit.climbSpeed * dt, 0, 1);
	if (back === 1 && Math.abs(lap - visit.yaw) < 0.0002 && visit.climb < 0.0002) {
		visit.home = true;
		visit.climb = 0;
	}
}

function swing(visit: Visit, look: Look, dt: number) {
	const goal = visit.openFor > 0 ? 1 : 0;
	visit.openFor = Math.max(0, visit.openFor - dt);
	if (look.still) {
		visit.door = settle(visit.door, goal, dt, 0.16);
		return;
	}
	const stiff = goal === 1 ? 3.4 : 2.6;
	visit.doorSpeed += (stiff * stiff * (goal - visit.door) - 2 * stiff * visit.doorSpeed) * dt;
	visit.door = clamp(visit.door + visit.doorSpeed * dt, 0, 1);
	if (goal === 0 && visit.door < 0.02) {
		visit.door = 0;
		visit.doorSpeed = 0;
		ringFromStone(visit, 0.08);
	}
}

function answer(visit: Visit, dt: number) {
	visit.replyIn -= dt;
	if (visit.replyIn > 0) return;
	if (visit.replies === 2) ringFromStone(visit, 0.045);
	visit.knock = Math.max(visit.knock, visit.replies === 2 ? 0.4 : 0.28);
	visit.replies -= 1;
	visit.replyIn = 0.27;
}

function knock(visit: Visit) {
	visit.knock = 1;
	visit.replies = 2;
	visit.replyIn = 0.75;
	ringFromStone(visit, 0.07);
}

function advance(scene: Scene, visit: Visit, look: Look, dt: number) {
	const leaning = look.parallax && !look.still;
	visit.age += dt;
	if (!look.still) visit.time += dt;
	walk(visit, look, dt);
	if (visit.openFor > 0 || visit.door > 0) swing(visit, look, dt);
	if (visit.replies > 0) answer(visit, dt);
	visit.leanX = settle(visit.leanX, leaning ? visit.hoverX : 0, dt, 0.45);
	visit.leanY = settle(visit.leanY, leaning ? visit.hoverY : 0, dt, 0.45);
	visit.breath = settle(visit.breath, visit.near, dt, 0.25);
	visit.knock = settle(visit.knock, 0, dt, 0.5);
	visit.squint = settle(visit.squint, visit.door, dt, 0.42);
	if (visit.time > visit.nextStoneRing && !look.still) ringFromStone(visit, 0.03);
	spreadRings(scene, visit, dt);
}

const isOpen = (visit: Visit) => visit.openFor > 0 || visit.door > 0.02;

const isReshaping = (visit: Visit, look: Look) => visit.openFor > 0 || visit.door > 0 || visit.squint > 0 || (look.floatAmp > 0 && !look.still);

const isGlowing = (visit: Visit, look: Look) =>
	visit.knock > 0 || visit.replies > 0 || visit.breath !== visit.near || (visit.breath > 0 && !look.still);

function furnish(scene: Scene, visit: Visit, look: Look, { width, height, bufferHeight }: Metrics) {
	const aspect = width / height;
	const plain = Math.min(0.62 * height, 1.1 * width);
	const most = look.copy ? Math.max(plain, (0.61 * width + 0.019 * height - Math.max(20, 0.06 * width) - 142) / 0.18) : Infinity;
	const back = Math.max(1, (plain * look.scale * look.zoom) / most);
	const span = (back * STONE.height * height) / (2 * plain * DISTANCE);
	scene.lens.set([span * aspect, span, -(0.22 * aspect + 0.038) * span]);
	scene.eye[3] = (2 * span) / bufferHeight;
	scene.shade.set([...look.shade, look.sun ? 0.4 : 0]);
	scene.beam.set([...look.beam, look.sun ? 0.38 : 0]);
	scene.disc.set(look.disc);
	scene.sky.set(look.sky);
	scene.floor.set(look.floor);
	scene.rock.set(look.rock);
	scene.figure.set([FIGURE.x * look.scale, FIGURE.z * look.scale, FIGURE.height]);
	scene.glow[3] = CHIPS.length;
	scene.tone[1] = 0.045 * (look.copy && !look.pale ? mix(0.26, 0.92, clamp((aspect - 0.56) / 0.7, 0, 1)) : 1);
	if (look.still) for (const ring of visit.rings) ring.force = 0;
}

function arrive(scene: Scene, age: number, door: number) {
	scene.ahead[3] = 1.2 * (0.02 / 1.2) ** ease(age / 1.7);
	scene.now[2] = ease(age / 2.1);
	scene.now[3] = ease((age - 0.5) / 1.5);
	scene.floor[3] = Math.max(ease((age - 1.4) / 1.5), ease(door * 4));
}

function lightSeam(scene: Scene, visit: Visit, { scale, glow, dazzle, still }: Look) {
	const { time, door, knock, squint } = visit;
	const breath = visit.breath * (still ? 1 : 0.8 + 0.2 * Math.sin(time * 2.6));
	const force = 1 + 0.5 * breath + 1.2 * knock + 2.2 * door + 1.6 * Math.max(door - squint, 0);
	scene.sky[3] = (SEAM.shut * (1 + 0.9 * breath + 1.4 * knock) + door * SEAM.open) * scale;
	scene.rock[3] = door;
	scene.figure[3] = squint;
	scene.tone[0] = 1 - dazzle * squint;
	scene.glow[0] = glow[0] * force;
	scene.glow[1] = glow[1] * force;
	scene.glow[2] = glow[2] * force;
}

function shapeStone(scene: Scene, { time, door }: Visit, { scale, floatAmp, still }: Look) {
	const ajar = door * 0.12 * scale;
	const half = (STONE.width / 2) * scale + ajar;
	const deep = (STONE.depth / 2) * scale;
	const tall = STONE.height * scale;
	const lift = tall * floatAmp * (still ? 1 : 1 + 0.06 * Math.sin(time * 0.5));
	scene.right[3] = lift;
	scene.disc[3] = half * Math.cos(SUN.yaw) + deep * Math.sin(SUN.yaw);
	scene.slab[0] = half;
	scene.slab[1] = tall;
	scene.slab[2] = deep;
	for (let i = 0; i < CHIPS.length; i++) {
		const chip = scene.chips[i];
		chip[0] = CHIPS[i][0] * scale + Math.sign(CHIPS[i][0]) * ajar;
		chip[1] = CHIPS[i][1] * scale + lift;
		chip[2] = CHIPS[i][2] * scale;
		chip[3] = CHIPS[i][3] * scale;
	}
}

function lookFrom({ lens, eye, ahead, right, now }: Scene, visit: Visit, look: Look) {
	const late = look.still || visit.age > ARRIVAL ? 0 : 0.03 * (1 - ease(visit.age / ARRIVAL));
	const yaw = visit.yaw + visit.leanX * (0.017 + 0.005 * visit.leanX) - late;
	const reach = DISTANCE / look.zoom;
	const sin = Math.sin(yaw);
	const cos = Math.cos(yaw);
	const tall = EYE_HEIGHT + HIGHEST_RISE * visit.climb ** 1.5 + visit.leanY * 0.45;
	eye[0] = sin * reach;
	eye[1] = tall;
	eye[2] = cos * reach;
	ahead[0] = right[2] = -sin;
	ahead[2] = -cos;
	right[0] = cos;
	lens[3] = (0.5 * right[3] - tall) / reach + BELOW_MIDDLE * lens[1];
	now[0] = (visit.time / LAP) % 1;
	now[1] = yaw / FULL_TURN;
}

interface Spot {
	x: number;
	y: number;
}

function hitsStone({ lens, eye, right, slab }: Scene, spot: Spot, zoom: number) {
	const reach = DISTANCE / zoom;
	const across = (spot.x * lens[0] + lens[2]) * reach;
	const up = eye[1] + (spot.y * lens[1] + lens[3]) * reach - right[3];
	return Math.abs(across) < slab[0] * Math.abs(right[0]) + slab[2] * Math.abs(right[2]) && up > 0 && up < slab[1];
}

function waterUnder({ lens, eye, ahead, right }: Scene, spot: Spot) {
	const down = -(spot.y * lens[1] + lens[3]);
	if (down < eye[1] / 130) return null;
	const reach = eye[1] / down;
	const aside = spot.x * lens[0] + lens[2];
	return { x: eye[0] + (ahead[0] + right[0] * aside) * reach, z: eye[2] + (ahead[2] + right[2] * aside) * reach, reach };
}

const sideOf = (element: Element) => (getComputedStyle(element).direction === "rtl" ? -1 : 1);

const spotOf = (event: PointerEvent): Spot => {
	const { left, top, width, height } = event.currentTarget.getBoundingClientRect();
	return {
		x: sideOf(event.currentTarget) * (((event.clientX - left) / width) * 2 - 1),
		y: 1 - ((event.clientY - top) / height) * 2,
	};
};

const FADE = Array.from({ length: 11 }, (_, i) => 1 - ease(i / 10));
const CRUMBS = Array.from({ length: 60 }, (_, i) => {
	const place = (seed: number) => (seed * 0.61803) % 1;
	const near = place((i % 11) + 0.4) ** 2;
	const wide = (3 + 30 * near) * (0.2 + place(i * 3.7));
	const x = (place((i % 11) * 5.3) - 0.5) * 760 + (place(i * 2.3) - 0.5) * (70 + 160 * near);
	const y = 9 + 225 * near + (place(i * 1.9) - 0.5) * (3 + 14 * near);
	return `M${x.toFixed(1)} ${y.toFixed(1)}q${(wide / 2).toFixed(1)} ${(-wide * 0.1).toFixed(1)} ${wide.toFixed(1)} 0q${(-wide / 3).toFixed(1)} ${(wide * 0.07).toFixed(1)} ${(-wide).toFixed(1)} 0Z`;
}).join("");

function Still({ slabColor, rimColor, sun, sunColor, backgroundColor, light }: Palette & { light: Light }) {
	const id = useId();
	const disc = develop(scaled(light.disc, 0.09));
	const shadow = scaled(undevelop(toLinear(backgroundColor)), 0.55);
	const dusk = develop(shadow);
	const salt = develop(scaled(light.shade, 0.8));
	const door = "origin-center scale-x-0 [transform-box:fill-box]";
	const stone = (
		<>
			<path d={OUTLINE} fill={slabColor} />
			<path d="M-9.6 -545L-8 -470L-9 -360L-7.6 -240L-8.8 -110V1H-11.2V-110L-10 -240L-11.4 -360L-10.6 -470Z" fill={rimColor} />
			<path data-door d="M-46 -559V1H27V-564Z" fill={rimColor} className={door} />
		</>
	);
	const person = (
		<g transform="translate(133 1) scale(0.274) translate(0 -202)" fill={slabColor}>
			<path d={BODY.coat} />
			<path d={BODY.legs} />
			<path d={BODY.head} transform="translate(.6 17.6) rotate(27 3 10)" />
		</g>
	);
	return (
		<>
			<svg
				viewBox="-250 -560 500 840"
				className="absolute top-[calc(72.5cqh-var(--stone))] left-[calc(61cqi+1.9cqh)] h-[calc(var(--stone)*1.5)] -translate-x-1/2 overflow-visible"
			>
				<defs>
					{Object.entries({ sun: disc, warm: sunColor }).map(([name, tone]) => (
						<radialGradient key={name} id={id + name}>
							{FADE.map((left, i) => (
								<stop key={i} offset={i / 10} stopColor={tone} stopOpacity={left} />
							))}
						</radialGradient>
					))}
					<clipPath id={`${id}stone`}>
						<path d={OUTLINE} />
					</clipPath>
					<linearGradient id={`${id}shade`} x1="1" x2="0">
						{FADE.map((left, i) => (
							<stop key={i} offset={i / 10} stopColor={dusk} stopOpacity={left * 0.72} />
						))}
					</linearGradient>
				</defs>
				{sun ? <path d="M88 -542L52 -900H-480V900H52L88 542Z" fill={`url(#${id}shade)`} className="blur-[7px]" /> : null}
				<g transform="scale(1 -1)" className="opacity-90">
					{stone}
				</g>
				<g transform="scale(1 -1)" className="opacity-55 blur-[1.2px]">
					{person}
				</g>
				{sun ? <ellipse cx="121" cy="152" rx="28" ry="92" fill={`url(#${id}sun)`} /> : null}
				{sun ? <circle cx="121" cy="-252" r="125" fill={`url(#${id}sun)`} opacity="0.5" /> : null}
				{stone}
				{person}
				<path d="M-90 1H-63M-54 1H-24M-3 1H31M42 1H50M60 1H90" stroke={salt} opacity="0.6" />
				<path d={CRUMBS} fill={salt} opacity="0.55" />
				<path data-door d="M-60 -558V600H40V-564Z" fill={rimColor} opacity="0.4" className={cn(door, "blur-[10px]")} />
				{sun ? <circle cx="121" cy="-252" r="125" fill={`url(#${id}warm)`} clipPath={`url(#${id}stone)`} opacity="0.5" /> : null}
				{sun ? <circle cx="121" cy="-252" r="19" fill={disc} className="blur-[2px]" /> : null}
			</svg>
			<div
				className="absolute inset-x-0 bottom-0 h-[27.5cqh]"
				style={{
					background: `linear-gradient(${develop(shadow, 0)}, ${develop(shadow, 0.04)} 20%, ${develop(shadow, 0.2)} 60%, ${develop(shadow, 0.32)})`,
				}}
			/>
		</>
	);
}

const neverChanges = () => () => {};

export default function Monolith({
	title = "A door with no handle",
	subtitle = "Eighteen meters of black basalt in a hand’s depth of water. One seam runs down the middle. At first light, it opens.",
	ctaLabel = "Open it",
	ctaHref,
	onCtaClick,
	note = "Property of the Garden. Please do not knock.",
	stoneLabel = "Black stone. Walk around it with the arrow keys, knock with Enter.",
	slabColor = "#181715",
	rimColor = "#fff0d2",
	sun = true,
	sunColor = "#ffdcb0",
	backgroundColor = "#d8cfc6",
	spinSpeed = 0.002,
	floatAmp = 0,
	scale = 1,
	zoom = 1,
	autoSpin = true,
	parallax = true,
	paused = false,
	reducedMotion = false,
	className,
}: MonolithProps) {
	const rootRef = useRef<HTMLDivElement>(null);
	const filmRef = useRef<HTMLDivElement>(null);
	const canvasRef = useRef<HTMLCanvasElement | null>(null);
	const engineRef = useRef<Engine | null>(null);
	const sizeRef = useRef<Metrics | null>(null);
	const sceneRef = useRef(createScene());
	const visitRef = useRef(createVisit());
	const dragRef = useRef({ id: -1, x: 0, y: 0, yaw: 0, climb: 0, time: 0, side: 1, rises: true, far: false });
	const trailRef = useRef({ x: 0, z: 0, time: 0 });
	const staleRef = useRef(true);
	const [phase, setPhase] = useState<"compiling" | "running" | "failed">("compiling");
	const [epoch, setEpoch] = useState(0);
	const [drawn, setDrawn] = useState(false);
	const cameFromServer = useSyncExternalStore(neverChanges, () => false, () => true);
	const [overdue, setOverdue] = useState(cameFromServer);
	const awake = phase === "running" && !paused;
	const copy = Boolean(title || subtitle || ctaLabel);

	const palette = useMemo(
		() => ({ slabColor, rimColor, sun, sunColor, backgroundColor }),
		[slabColor, rimColor, sun, sunColor, backgroundColor],
	);
	const light = useMemo(() => lightOf(palette), [palette]);
	const fog = useMemo(() => fogPicture(light), [light]);
	const { pale, ink, veil } = useMemo(() => inkOn(light), [light]);
	const homeYaw = SUN.yaw + 0.0053 + 0.0317 * scale * zoom;
	const look: Look = { ...light, homeYaw, sun, spinSpeed: clamp(spinSpeed, 0, FASTEST_PACE), floatAmp, scale, zoom, autoSpin, parallax, still: reducedMotion, copy, pale };

	const paint = (engine: Engine, size: Metrics, dt: number) => {
		const scene = sceneRef.current;
		const visit = visitRef.current;
		const stale = staleRef.current;
		const reshaping = stale || isReshaping(visit, look);
		const glowing = reshaping || isGlowing(visit, look);
		advance(scene, visit, look, dt);
		if (stale) furnish(scene, visit, look, size);
		if (stale || visit.age < ARRIVAL) arrive(scene, look.still ? 9 : visit.age, visit.door);
		if (glowing) lightSeam(scene, visit, look);
		if (reshaping) {
			shapeStone(scene, visit, look);
			rootRef.current?.toggleAttribute("data-open", isOpen(visit));
		}
		staleRef.current = false;
		lookFrom(scene, visit, look);
		engine.draw(size);
		return !look.still || isReshaping(visit, look) || isGlowing(visit, look);
	};

	const fail = () => {
		setPhase("failed");
		setDrawn(true);
	};

	const loop = useAnimationLoop({
		target: rootRef,
		resizesWith: filmRef,
		halted: phase !== "compiling" && paused,
		haltOffscreen: true,
		dpr: 2,
		onResize: (size) => {
			sizeRef.current = size;
			staleRef.current = true;
			const root = rootRef.current;
			root?.style.setProperty("--side", String(sideOf(root)));
		},
		onFrame: ({ dt }) => {
			const engine = engineRef.current;
			const size = sizeRef.current;
			if (!engine || !size || size.width < 2 || size.height < 2) return false;
			const state = engine.prepare(size);
			if (state === "failed") {
				fail();
				return false;
			}
			if (state === "compiling") return;
			const moving = paint(engine, size, dt);
			const canvas = canvasRef.current;
			if (canvas && canvas.style.opacity !== "1") {
				canvas.style.opacity = "1";
				setPhase("running");
			}
			if (!moving) return false;
		},
		gl: () => engineRef.current?.gl,
	});

	useEffect(() => {
		const film = filmRef.current;
		if (!film) return;
		const canvas = document.createElement("canvas");
		canvas.className =
			"absolute inset-0 size-full opacity-0 transition-opacity duration-500 motion-reduce:transition-none print:hidden";
		const engine = createEngine(canvas, sceneRef.current);
		if (!engine) {
			setPhase("failed");
			setDrawn(true);
			return;
		}
		film.append(canvas);
		canvasRef.current = canvas;
		engineRef.current = engine;
		staleRef.current = true;
		loop.start();
		const onLost = (event: Event) => {
			event.preventDefault();
			engineRef.current = null;
			canvas.style.transition = "none";
			canvas.style.opacity = "0";
			setPhase("failed");
			setDrawn(true);
		};
		const onRestored = () => setEpoch((count) => count + 1);
		canvas.addEventListener("webglcontextlost", onLost);
		canvas.addEventListener("webglcontextrestored", onRestored);
		return () => {
			canvas.removeEventListener("webglcontextlost", onLost);
			canvas.removeEventListener("webglcontextrestored", onRestored);
			engineRef.current = null;
			engine.dispose();
			canvas.remove();
			setPhase("compiling");
		};
	}, [epoch, loop]);

	useEffect(() => {
		const timer = setTimeout(() => setOverdue(true), 1500);
		return () => clearTimeout(timer);
	}, []);

	useLayoutEffect(() => {
		const visit = visitRef.current;
		staleRef.current = true;
		if (reducedMotion || (paused && visit.age === 0)) visit.age = 9;
		loop.paint();
	});

	const turn = (event: PointerEvent) => {
		const drag = dragRef.current;
		const visit = visitRef.current;
		const across = (event.clientX - drag.x) * drag.side;
		const down = drag.rises ? event.clientY - drag.y : 0;
		if (!drag.far && Math.hypot(across, down) < 6) return;
		drag.far = true;
		visit.home = false;
		const yaw = drag.yaw - across * 0.0024;
		const climb = clamp(drag.climb + down * 0.0019, 0, 1);
		const step = Math.max((event.timeStamp - drag.time) / 1000, 0.004);
		if (!reducedMotion) {
			visit.yawSpeed = mix(visit.yawSpeed, clamp((yaw - visit.yaw) / step, -2.4, 2.4), 0.5);
			visit.climbSpeed = mix(visit.climbSpeed, clamp((climb - visit.climb) / step, -1.6, 1.6), 0.5);
		}
		visit.yaw = yaw;
		visit.climb = climb;
		drag.time = event.timeStamp;
		loop.start();
	};

	const wade = (event: PointerEvent) => {
		const scene = sceneRef.current;
		const visit = visitRef.current;
		const last = trailRef.current;
		const spot = spotOf(event);
		if (event.pointerType !== "touch") {
			visit.hoverX = spot.x;
			visit.hoverY = spot.y;
		}
		if (reducedMotion || event.timeStamp - last.time < 130 || hitsStone(scene, spot, zoom)) return;
		const water = waterUnder(scene, spot);
		if (!water) return;
		const far = Math.hypot(water.x - last.x, water.z - last.z) / water.reach;
		if (far < 0.028) return;
		const haste = clamp((far * 900) / (event.timeStamp - last.time), 0.25, 1);
		dropRing(visit, water.x, water.z, water.reach, 0.07 * haste, 1.3);
		trailRef.current = { x: water.x, z: water.z, time: event.timeStamp };
	};

	const tap = (event: PointerEvent) => {
		const scene = sceneRef.current;
		const visit = visitRef.current;
		const spot = spotOf(event);
		if (hitsStone(scene, spot, zoom)) return knock(visit);
		const water = waterUnder(scene, spot);
		if (water) dropRing(visit, water.x, water.z, water.reach, 0.16);
	};

	const onMove = (event: PointerEvent) => {
		if (!awake) return;
		if (dragRef.current.id === event.pointerId) turn(event);
		else wade(event);
	};

	const onDown = (event: PointerEvent) => {
		if (!awake || !event.isPrimary || event.button !== 0 || (event.target as Element).closest("button, a")) return;
		const visit = visitRef.current;
		event.currentTarget.setPointerCapture(event.pointerId);
		dragRef.current = {
			id: event.pointerId,
			x: event.clientX,
			y: event.clientY,
			yaw: visit.yaw,
			climb: visit.climb,
			time: event.timeStamp,
			side: sideOf(event.currentTarget),
			rises: event.pointerType === "mouse",
			far: false,
		};
		visit.held = true;
		visit.yawSpeed = 0;
		visit.climbSpeed = 0;
	};

	const onUp = (event: PointerEvent) => {
		const drag = dragRef.current;
		const visit = visitRef.current;
		if (drag.id !== event.pointerId) return;
		drag.id = -1;
		visit.held = false;
		visit.rested = 0;
		if (event.type !== "pointerup" || event.timeStamp - drag.time > 90) {
			visit.yawSpeed = 0;
			visit.climbSpeed = 0;
		}
		if (event.type === "pointercancel") {
			visit.yaw = drag.yaw;
			loop.start();
		}
		if (!drag.far && event.type === "pointerup" && !reducedMotion) tap(event);
	};

	const onLeave = () => {
		visitRef.current.hoverX = 0;
		visitRef.current.hoverY = 0;
	};

	const onKeyDown = (event: KeyboardEvent) => {
		const visit = visitRef.current;
		const across = (event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0) * sideOf(event.currentTarget);
		const rise = event.key === "ArrowUp" ? 1 : event.key === "ArrowDown" ? -1 : 0;
		const knocks = event.key === "Enter" || event.key === " ";
		if (!awake || !(across || rise || knocks)) return;
		event.preventDefault();
		if (knocks) {
			if (!event.repeat && !reducedMotion) knock(visit);
		} else {
			visit.home = false;
			visit.rested = 0;
			if (reducedMotion) {
				visit.yaw += across * 0.16;
				visit.climb = clamp(visit.climb + rise * 0.12, 0, 1);
			} else {
				visit.yawSpeed = clamp(visit.yawSpeed + across * 0.24, -1.1, 1.1);
				visit.climbSpeed = clamp(visit.climbSpeed + rise * 0.18, -0.7, 0.7);
			}
		}
		loop.start();
	};

	const setNear = (near: number) => {
		visitRef.current.near = near;
		if (!paused) loop.start();
	};

	const open = () => {
		if (phase === "failed" && !reducedMotion) {
			for (const door of rootRef.current?.querySelectorAll("[data-door]") ?? []) {
				door.animate({ scale: ["0 1", "1 1", "1 1", "0 1"] }, { duration: 3600, easing: "ease-in-out" });
			}
		} else if (!paused) {
			visitRef.current.openFor = 2.4;
			if (!reducedMotion) ringFromStone(visitRef.current, 0.1);
			loop.start();
		}
		onCtaClick?.();
	};

	const started = phase !== "compiling" || overdue;
	const rise = (order: number): CSSProperties => ({
		opacity: started ? 1 : 0,
		transform: started ? "none" : "translateY(12px)",
		transitionDelay: started && !reducedMotion ? `${500 + order * 160}ms` : "0ms",
	});
	const moves =
		!reducedMotion &&
		"transition-[opacity,transform] duration-1000 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none";
	const plate = pale ? slabColor : rimColor;
	const wanted = pale ? rimColor : slabColor;
	const plateGrey = greyOf(toLinear(plate));
	const label = contrast(plateGrey, greyOf(toLinear(wanted))) >= 4.5 ? wanted : plateGrey > 0.18 ? INK.dark : INK.light;
	const longest = Math.max(1, ...title.split(/\s+/).map((word) => word.length));
	const wrap = (text: string) => cn("[overflow-wrap:anywhere]", /\S{14}/.test(text) && "hyphens-auto [hyphenate-limit-chars:14_5_4]");
	const call = {
		onClick: open,
		onPointerEnter: () => setNear(1),
		onPointerLeave: () => setNear(0),
		onFocus: () => setNear(1),
		onBlur: () => setNear(0),
		className:
			"group/cta pointer-events-auto relative flex min-h-11 w-fit max-w-full cursor-pointer items-center overflow-hidden rounded-none bg-(--plate) px-[1.7em] py-[0.55em] text-start text-[clamp(0.875rem,1.05cqi,1.125rem)] leading-snug font-medium text-(--label) outline-offset-4 outline-(--plate) focus-visible:outline-2 print:bg-transparent print:px-0 print:text-black",
		children: (
			<>
				<span
					aria-hidden
					className="absolute inset-y-0 start-0 -end-px origin-[calc(50%+50%*var(--side))_50%] scale-x-0 bg-(--label) transition-transform duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover/cta:scale-x-[0.035] group-focus-visible/cta:scale-x-[0.035] group-active/cta:scale-x-100 group-active/cta:duration-150 group-data-open/hero:scale-x-[0.07] motion-reduce:transition-none"
				/>
				<span className={cn("relative min-w-0 transition-colors duration-150 group-active/cta:text-(--plate)", wrap(ctaLabel))}>{ctaLabel}</span>
			</>
		),
	};

	return (
		<div
			ref={rootRef}
			onPointerMove={onMove}
			onPointerDown={onDown}
			onPointerUp={onUp}
			onPointerCancel={onUp}
			onPointerLeave={onLeave}
			className={cn(
				"group/hero relative h-full w-full touch-pan-y overflow-hidden select-none [container-type:size] [--side:1] [&:dir(rtl)]:[--side:-1] print:bg-white! print:text-black!",
				awake && "cursor-grab active:cursor-grabbing",
				className,
			)}
			style={
				{
					backgroundColor,
					color: ink,
					"--plain": "min(62cqh, 110cqi)",
					"--stone": copy
						? `min(var(--plain) * ${(scale * zoom).toFixed(3)}, max(var(--plain), (61cqi + 1.9cqh - max(20px, 6cqi) - 142px) / 0.18))`
						: `var(--plain) * ${(scale * zoom).toFixed(3)}`,
					"--column": "min(max(210px, 25cqi), 61cqi + 1.9cqh - 0.18 * var(--stone) - max(20px, 6cqi) - 14px)",
					"--plate": plate,
					"--label": label,
				} as CSSProperties
			}
		>
			<div aria-hidden className="absolute inset-0 scale-x-(--side) print:hidden" style={{ background: fog }}>
				{drawn ? <Still {...palette} light={light} /> : null}
			</div>
			<div ref={filmRef} aria-hidden className="absolute inset-0 scale-x-(--side) [&:dir(rtl)]:p-px" />
			{copy && veil > 0.004 ? (
				<div
					aria-hidden
					className="pointer-events-none absolute inset-y-0 start-0 w-[max(66cqi,var(--column)*2.4)] scale-x-(--side) print:hidden"
					style={{ background: `linear-gradient(90deg, ${FADE.map((left) => `rgb(${pale ? "255 255 255" : "0 0 0"} / ${(left * veil).toFixed(3)})`).join(", ")})` }}
				/>
			) : null}
			{copy ? (
				<div className="pointer-events-none absolute inset-y-0 start-[max(20px,6cqi)] z-10 flex w-(--column) flex-col pt-[max(12px,2cqh)] pb-[27.5cqh] before:basis-[calc(72.5cqh-min(66.5cqh,var(--stone))-max(12px,2cqh))] print:*:transform-none! print:*:opacity-100! print:*:transition-none!">
					{title ? (
						<h1
							className={cn(
								"-mt-[0.16em] mb-[0.5em] font-[family-name:var(--font-title,ui-sans-serif,system-ui,sans-serif)] leading-[1.08] font-medium tracking-[-0.022em] text-balance",
								wrap(title),
								moves,
							)}
							style={{
								fontSize: `max(1.15rem, min(clamp(1.35rem, 2.5cqi, 3.375rem), var(--column) / ${(longest * 0.56).toFixed(2)}))`,
								...rise(0),
							}}
						>
							{title}
						</h1>
					) : null}
					{subtitle ? (
						<p className={cn("text-[clamp(0.875rem,1.05cqi,1.125rem)] leading-[1.52] text-balance", wrap(subtitle), moves)} style={rise(1)}>
							{subtitle}
						</p>
					) : null}
					{ctaLabel ? (
						<div className={cn("mt-auto pt-[max(16px,3cqh)]", moves)} style={rise(2)}>
							{ctaHref ? <a href={ctaHref} {...call} /> : <button type="button" {...call} />}
						</div>
					) : null}
					{note ? (
						<p
							className={cn(
								"absolute bottom-[max(18px,5.5cqh)] w-[min(44ch,39cqi)] text-[clamp(0.75rem,0.86cqi,0.9375rem)] leading-normal text-balance",
								wrap(note),
								moves,
							)}
							style={rise(4)}
						>
							{note}
						</p>
					) : null}
				</div>
			) : null}
			{phase === "failed" ? null : (
				<div
					role="application"
					aria-label={stoneLabel}
					aria-disabled={!awake}
					tabIndex={awake ? 0 : -1}
					onKeyDown={onKeyDown}
					className="absolute start-[calc(61cqi+1.9cqh)] bottom-[26.5cqh] w-[calc(var(--stone)*0.37)] translate-x-[calc(-50%*var(--side))] rounded-none outline-current/70 focus-visible:outline-2"
					style={{ top: "max(10px, 71cqh - var(--stone))" }}
				/>
			)}
		</div>
	);
}
