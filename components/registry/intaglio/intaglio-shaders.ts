import { EVERYWHERE, REST, WAVES } from "./intaglio-motion";
import { BANDS, LEGEND, MEDAL, RIM, SEAL, SOLID } from "./intaglio-plate";

export const MARK_SIDE = 512;
export const TOOTH = 256;
export const OVERPRINT = 0.72;
const FRONT = 260;

const float = (value: number) => value.toFixed(1);

export const VERTEX = `#version 300 es
void main() {
	vec2 corner = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
	gl_Position = vec4(corner * 2.0 - 1.0, 0.0, 1.0);
}`;

export const FRAGMENT = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;

uniform sampler2D uMark;
uniform sampler2D uLegend;
uniform sampler2D uTooth;
uniform vec2 uSize;
uniform vec2 uCenter;
uniform float uUnit;
uniform float uRatio;
uniform float uPitch;
uniform float uCell;
uniform float uWidth;
uniform float uRelief;
uniform float uUnder;
uniform float uShift;
uniform float uRepeats;
uniform float uMedal;
uniform float uLit;
uniform vec2 uTilt;
uniform vec2 uLean;
uniform vec3 uSpread;
uniform vec4 uTurns;
uniform vec4 uOpens;
uniform vec4 uArcs;
uniform vec4 uRings[${BANDS}];
uniform vec4 uPetals[${BANDS}];
uniform vec4 uWeaves[${BANDS}];
uniform vec4 uWaves[${WAVES}];
uniform vec3 uInkA;
uniform vec3 uInkB;
uniform vec3 uPlum;
uniform vec3 uPaper;
out vec4 color;

const float PI = 3.14159265;
const float TAU = 6.28318531;
const float RIM = ${float(RIM)};
const float MEDAL = ${float(MEDAL)};
const float SOLID = ${float(SOLID.radius)};
const float SOLID_WIDTH = ${float(SOLID.width)};
const float LIP = 0.5 * (SOLID - SOLID_WIDTH - MEDAL);
const vec2 LIGHT = vec2(-0.6, -0.8);
const vec2 REST = vec2(${REST});
const vec2 ROLL = vec2(0.92, 0.39);
const vec2 RISING = vec2(0.70710678, 0.70710678);
const vec2 FALLING = vec2(-0.70710678, 0.70710678);

struct Spot {
	vec2 at;
	vec2 outward;
	vec2 around;
	vec2 tilt;
	float far;
	float angle;
	mat2 view;
};

vec3 encode(vec3 light) {
	return mix(12.92 * light, 1.055 * pow(max(light, 0.0), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, light));
}

float covered(float inside) {
	return clamp(inside * uRatio + 0.5, 0.0, 1.0);
}

vec4 upTo(vec4 at, vec4 wide, vec4 slim) {
	at = clamp(at, -wide, wide);
	vec4 a = at + wide;
	vec4 b = max(at + slim, 0.0);
	vec4 c = max(at - slim, 0.0);
	return a * a - b * b - c * c;
}

vec4 inked(vec4 away, vec4 reach, vec4 x, vec4 y) {
	vec4 a = max(abs(x), 0.02) / uRatio;
	vec4 b = max(abs(y), 0.02) / uRatio;
	vec4 wide = 0.5 * (a + b);
	vec4 slim = 0.5 * abs(a - b);
	return (upTo(away + reach, wide, slim) - upTo(away - reach, wide, slim)) * 0.5 / (a * b);
}

vec2 hatched(vec2 place, vec2 slopeA, vec2 slopeB, float width, float relief, vec2 tilt) {
	float steepA = length(slopeA);
	float steepB = length(slopeB);
	vec2 near = place - floor(place + 0.5);
	vec2 next = near - (step(0.0, near) * 2.0 - 1.0);
	vec4 x = vec4(slopeA.xx / steepA, slopeB.xx / steepB);
	vec4 y = vec4(slopeA.yy / steepA, slopeB.yy / steepB);
	vec4 away = vec4(near.x, next.x, near.y, next.y) / vec4(steepA, steepA, steepB, steepB);
	vec4 ink = inked(away, width + uRelief * relief * abs(x * tilt.x + y * tilt.y), x, y);
	return min(vec2(ink.x + ink.y, ink.z + ink.w), 1.0);
}

float unrolled(Spot spot, int band) {
	float start = 0.25 + 0.382 * float(band);
	return uArcs[band] * 0.72 - 0.5 + abs(fract(spot.angle / TAU + start) - 0.5);
}

float lace(Spot spot, int band, float relief) {
	float behind = unrolled(spot, band);
	if (behind <= 0.0) return 0.0;
	vec4 ring = uRings[band];
	vec4 petal = uPetals[band];
	vec4 weave = uWeaves[band];
	float open = uOpens[band] * smoothstep(0.0, 0.22, behind);
	float x = spot.far - ring.x * uUnit;
	float whirl = weave.z / (ring.y * uUnit);
	float leaning = ring.z * (spot.angle + whirl * x);
	float c1 = cos(leaning);
	float s1 = sin(leaning);
	float c2 = 2.0 * c1 * c1 - 1.0;
	float s2 = 2.0 * s1 * c1;
	vec2 lobe = vec2(petal.x * c1 + petal.y * c2, petal.z * c1 + petal.w * c2) * uUnit * open;
	vec2 bend = -ring.z * vec2(petal.x * s1 + 2.0 * petal.y * s2, petal.z * s1 + 2.0 * petal.w * s2) * uUnit * open;
	float swing = max(ring.y * uUnit * open + lobe.y, 0.02);
	x -= lobe.x;
	float s = clamp(x / swing, -1.0, 1.0);
	float q = sqrt(1.0 - s * s);
	float u = asin(s);
	float gap = TAU / weave.x;
	vec2 k = (vec2(u, PI - u) - ring.w * spot.angle - uTurns[band]) / gap;
	vec2 near = (floor(k + 0.5) - k) * gap;
	vec2 next = near - (step(0.0, near) * 2.0 - 1.0) * gap;
	vec4 ahead = vec4(near.x, next.x, -near.y, -next.y);
	vec4 square = ahead * ahead;
	vec4 c = 1.0 - square * (0.5 - square * (1.0 / 24.0 - square / 720.0));
	vec4 t = ahead * (1.0 - square * (1.0 / 6.0 - square / 120.0));
	vec4 high = s * c + q * t;
	vec4 run = q * c - s * t;
	vec4 drop = bend.x + bend.y * high;
	vec4 rise = 1.0 - whirl * drop;
	vec4 side = (drop + swing * ring.w * vec4(run.xy, -run.zw)) / max(spot.far, 1.0);
	vec4 gx = spot.outward.x * rise - spot.around.x * side;
	vec4 gy = spot.outward.y * rise - spot.around.y * side;
	vec4 vx = spot.view[0].x * gx + spot.view[0].y * gy;
	vec4 vy = spot.view[1].x * gx + spot.view[1].y * gy;
	vec4 scale = inversesqrt(vx * vx + vy * vy);
	vec4 away = (x - swing * high) * scale;
	vx *= scale;
	vy *= scale;
	float form = 1.0 - 0.5 * s * dot(spot.outward, LIGHT);
	vec4 reach = max(uWidth * form + uRelief * relief * abs(vx * spot.tilt.x + vy * spot.tilt.y), 0.12);
	vec4 ink = inked(away, reach, vx, vy) * step(0.0, run);
	vec2 apart = abs(vec2(away.x - away.y, away.z - away.w)) / vec2(reach.x + reach.y, reach.z + reach.w);
	vec2 family = min(max(ink.xz, ink.yw) + min(ink.xz, ink.yw) * min(apart, 1.0), 1.0);
	float crossed = family.x + family.y - family.x * family.y;
	return mix(max(family.x, family.y), crossed, clamp(0.3 * swing, 0.0, 1.0)) * smoothstep(0.0, 0.01, behind);
}

float legend(Spot spot) {
	float high = (spot.far / uUnit - ${float(LEGEND.from)}) / ${float(LEGEND.height)};
	if (high < 0.0 || high > 1.0) return 0.0;
	return textureLod(uLegend, vec2(fract(spot.angle / TAU * uRepeats), 1.0 - high), 0.0).r;
}

float solid(Spot spot) {
	float grown = (SOLID_WIDTH + 0.6) * smoothstep(0.0, 0.22, unrolled(spot, ${SEAL})) - 0.6;
	return covered(grown * uUnit - abs(spot.far - SOLID * uUnit));
}

float medal(Spot spot, vec2 tilt) {
	float edge = MEDAL * uUnit;
	float scale = uCell / (0.8 * uPitch);
	vec2 place = vec2(dot(spot.at, RISING), dot(spot.at, FALLING)) / uCell;
	float zoom = 2.0 * edge * uRatio / ${float(MARK_SIDE)};
	float mark = textureLod(uMark, spot.at / (2.0 * edge) + 0.5, -log2(zoom)).r;
	float isMark = clamp((mark - 0.5) * max(zoom, 1.0) + 0.5, 0.0, 1.0);
	float form = 1.0 - 0.3 * dot(spot.at, LIGHT) / edge;
	vec2 lines = hatched(place + 0.5, RISING / uCell * spot.view, FALLING / uCell * spot.view, uWidth * 1.05 * form * scale * uMedal, 1.25 * scale * uMedal, tilt.x * RISING + tilt.y * FALLING);
	float disc = mix(lines.y, lines.x, isMark) * covered(edge - 2.0 - spot.far) * step(0.001, uMedal);
	float rim = covered(1.0 - abs(spot.far - edge)) * smoothstep(0.0, 0.01, unrolled(spot, ${SEAL}));
	return max(disc, rim);
}

float ground(Spot spot) {
	float past = spot.far / uUnit - RIM;
	vec3 reached = 1.0 - smoothstep(uSpread - ${float(FRONT)}, uSpread, vec3(min(past, ${float(EVERYWHERE - FRONT)})));
	float deep = 13.0 * uUnit * exp(-max(past, 0.0) / 450.0) * (1.0 - reached.x) * reached.y;
	float faster = past > 0.0 ? -deep / (450.0 * uUnit) : 0.0;
	float petals = uRings[0].z;
	float phase = petals * (spot.angle + 0.25 * past / RIM);
	float whirl = petals * 0.25 / (RIM * uUnit);
	float point = uPetals[0].x == 0.0 ? 0.0 : clamp(uPetals[0].y / uPetals[0].x, -0.25, 0.25);
	float c1 = cos(phase);
	float s1 = sin(phase);
	float lobe = c1 + point * (2.0 * c1 * c1 - 1.0);
	float bend = -(s1 + 4.0 * point * s1 * c1);
	vec2 slope = spot.outward * (1.0 - faster * lobe - deep * bend * whirl) - spot.around * deep * bend * petals / max(spot.far, 1.0);
	float pitch = uPitch * 1.42;
	vec2 across = slope / pitch * spot.view;
	return hatched(vec2((spot.far - deep * lobe) / pitch), across, across, uWidth * 0.68, 0.62, spot.tilt).x * reached.z;
}

vec2 shaken(vec2 at) {
	vec2 slope = vec2(0.0);
	for (int i = 0; i < ${WAVES}; i++) {
		if (uWaves[i].w == 0.0) continue;
		vec2 from = at - uWaves[i].xy;
		float far = length(from);
		float ring = (far - uWaves[i].z) / 64.0;
		slope += from / max(far, 1.0) * uWaves[i].w * 2.3 * ring * exp(-ring * ring);
	}
	return slope;
}

Spot find(vec2 from) {
	float depth = max(3.0 * min(uSize.x, uSize.y), max(uSize.x, uSize.y));
	float near = 1.0 / (1.0 - dot(uLean, from) / depth);
	vec2 landed = from * near;
	vec2 right = vec2(near, 0.0) + from * near * near * uLean.x / depth;
	vec2 down = vec2(0.0, near) + from * near * near * uLean.y / depth;
	Spot spot;
	spot.at = landed + 0.5 * uLean * dot(uLean, landed);
	spot.view = mat2(right + 0.5 * uLean * dot(uLean, right), down + 0.5 * uLean * dot(uLean, down));
	spot.far = length(spot.at);
	spot.outward = spot.at / max(spot.far, 0.001);
	spot.around = vec2(-spot.outward.y, spot.outward.x);
	spot.angle = atan(spot.at.y, spot.at.x);
	return spot;
}

float struck(Spot spot) {
	float across = (spot.far / uUnit - MEDAL) / LIP - 1.0;
	return 4.0 * across * max(0.0, 1.0 - across * across) * dot(spot.outward, LIGHT - 0.6 * uTilt);
}

vec3 printed(vec3 under, vec3 ink, float share) {
	vec3 seen = (under + 0.001) / (uPaper + 0.001);
	return mix(under, ink * min(mix(vec3(1.0), seen, ${OVERPRINT}), 1.0), share);
}

void main() {
	vec2 at = vec2(gl_FragCoord.x, uSize.y * uRatio - gl_FragCoord.y) / uRatio;
	Spot spot = find(at - uCenter);
	vec2 tilt = uTilt + shaken(at);
	spot.tilt = tilt + spot.at / max(1500.0 * max(uUnit, 0.5), 0.58 * max(uSize.x, uSize.y));

	float roll = dot(spot.tilt, ROLL) + dot(spot.at, ROLL) / (1320.0 * uUnit);
	float swap = uShift * smoothstep(0.18, 0.52, roll);
	vec3 halfway = 4.0 * swap * (1.0 - swap) * (uPlum - 0.5 * (uInkA + uInkB));
	vec3 inkA = mix(uInkA, uInkB, swap) + halfway;
	vec3 inkB = mix(uInkB, uInkA, swap) + halfway;

	float tooth = textureLod(uTooth, spot.at / ${float(TOOTH)}, 0.0).r - 0.5;
	float fall = dot(0.25 * (uTilt - REST) + (at - 0.5 * uSize) / max(uSize.x, uSize.y), -LIGHT);
	float bead = 0.0;
	vec3 light = uPaper;
	float rim = RIM * uUnit;
	if (spot.far > 0.86 * rim) {
		vec3 iris = mix(uInkB, uInkA, smoothstep(0.12, 0.88, at.x / uSize.x + uTilt.x * 0.25));
		light = printed(light, iris, ground(spot) * uUnder * smoothstep(0.86 * rim, rim, spot.far));
	}
	if (spot.far < rim + 12.0) {
		vec2 bare = vec2(1.0);
		for (int band = 0; band < ${BANDS}; band++) {
			bool isSeal = band == ${SEAL};
			vec4 petal = abs(uPetals[band]);
			float most = isSeal ? SOLID_WIDTH : uRings[band].y * uOpens[band] + petal.x + petal.y + petal.z + petal.w + 4.0;
			float middle = isSeal ? SOLID : uRings[band].x;
			if (abs(spot.far - middle * uUnit) > most * uUnit + 3.0) continue;
			float ink = lace(spot, band, isSeal ? -0.4 : 0.62);
			if (isSeal) ink = solid(spot) * (1.0 - max(ink, legend(spot)));
			float isB = uWeaves[band].y;
			bare *= 1.0 - ink * vec2(1.0 - isB, isB);
		}
		if (spot.far < MEDAL * uUnit + 3.0) bare.x *= 1.0 - medal(spot, tilt);
		vec2 held = (1.0 - bare) * (1.0 - 0.24 * smoothstep(0.04, 0.3, tooth));
		bead = struck(spot);
		light = printed(printed(light, inkA, held.x), inkB, held.y);
		if (spot.far < (SOLID + SOLID_WIDTH) * uUnit) {
			float gloss = dot(spot.at / rim + 2.6 * (uTilt - REST), vec2(0.8, 0.6)) + 1.6;
			light = mix(light, uPaper, 0.16 * held.x * exp(-7.0 * gloss * gloss));
		}
	}
	float shade = (1.0 - 0.1 * smoothstep(-0.35, 0.55, fall)) * (1.0 + 0.16 * tooth) * (1.0 + 0.1 * bead);
	light = light * mix(1.0, shade, uLit) + uLit * (0.01 * tooth + 0.012 * max(bead, 0.0));
	color = vec4(encode(light), 1.0);
}`;
