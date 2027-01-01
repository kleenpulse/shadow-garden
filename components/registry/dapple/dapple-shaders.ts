import { RAYS, RAYS_PER_LEAF } from "./dapple-sky";

export const PLASTER_SIZE = 1024;

const HEAD = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
`;

const FILL = `${HEAD}
void main() {
	gl_Position = vec4(vec2((gl_VertexID << 1) & 2, gl_VertexID & 2) * 2.0 - 1.0, 0.0, 1.0);
}`;

const LEAF_VERTEX = `${HEAD}
layout(location = 0) in vec4 aBody;
layout(location = 1) in vec4 aForm;
layout(location = 2) in vec4 aTwig;
uniform vec2 uBox;
uniform vec2 uCorner;
uniform vec4 uFrame;
uniform vec4 uPhase;
uniform float uWind;
uniform vec2 uSway;
uniform float uSoft;
uniform sampler2D uGust;
out vec2 vAt;
out vec4 vForm;
out vec4 vTurn;

mat2 turn(float angle) {
	float c = cos(angle), s = sin(angle);
	return mat2(c, s, -s, c);
}
vec3 gust(vec2 p) {
	vec2 cells = vec2(textureSize(uGust, 0));
	return textureLod(uGust, (clamp(p / uBox, 0.0, 1.0) * (cells - 1.0) + 0.5) / cells, 0.0).xyz;
}
vec2 sway(vec2 p, float beat, float phase) {
	float swell = 0.55 + 0.45 * sin(uPhase.z + p.x * 0.0031 - p.y * 0.0017);
	float slow = 0.62 * sin(uPhase.x - p.x * 0.0042 - p.y * 0.0018 + uSway.x) + 0.38 * sin(uPhase.y - p.x * 0.0023 + p.y * 0.0031 + 1.7 - uSway.x);
	return swell * uSway.y * (vec2(9.0, 4.2) * slow + vec2(2.2, 1.7) * sin(beat * uPhase.w + phase));
}
void main() {
	vec2 corner = vec2(gl_VertexID & 1, gl_VertexID >> 1);
	float beat = aForm.w, isLeaf = min(beat, 1.0);
	vec2 root = aBody.xy + uCorner, joint = aTwig.xy + uCorner;
	vec3 hand = gust(root);
	vec2 pushed = uWind * sway(root, beat, aForm.z) + hand.xy;
	float rustle = 0.45 * hand.z * sin(9.0 * beat * uPhase.w + aForm.z * 2.0);
	float flutter = isLeaf * (0.09 * uWind * sin(beat * uPhase.w + aForm.z) + 0.012 * pushed.x + rustle);
	float tilt = 0.8 + 0.2 * mix(cos(aForm.z * 3.0), cos((beat - 2.0) * uPhase.w + aForm.z * 3.0), min(uWind, 1.0));
	float broad = aForm.x * mix(1.0, tilt, isLeaf);
	float swing = uWind * (0.026 * sin(3.0 * uPhase.w + aTwig.z) + 0.012 * sin(5.0 * uPhase.w + aTwig.z * 2.0));
	float angle = aBody.z + flutter;
	float pad = aForm.y * 1.2 + uSoft * 0.6, bow = abs(aTwig.w) * aBody.w * 0.25;
	vAt = vec2(mix(-pad, aBody.w + pad, corner.x), mix(-broad - pad - bow, broad + pad + bow, corner.y));
	vForm = vec4(aBody.w, broad, aTwig.w, isLeaf);
	vTurn = vec4(cos(angle + swing), sin(angle + swing), aForm.y, 0.74 + 0.16 * fract(aForm.z * 1.7));
	vec2 p = joint + turn(swing) * (root + turn(angle) * vAt - joint) + pushed;
	gl_Position = vec4(p * uFrame.xy + uFrame.zw, 0.0, 1.0);
}`;

const LEAF = `${HEAD}
in vec2 vAt;
in vec4 vForm;
in vec4 vTurn;
uniform vec3 uRays[${RAYS_PER_LEAF}];
uniform int uMany;
uniform float uSoft;
uniform vec3 uShape;
uniform vec2 uEdge;
uniform vec3 uTint;
out vec4 light;

float depth(vec2 p) {
	float along = p.x / vForm.x;
	float t = clamp((along - uEdge.x) / (1.0 - uEdge.x), 0.002, 0.998);
	float outline = vForm.y * uShape.z * exp2(uShape.x * log2(t) + uShape.y * log2(1.0 - t));
	float slope = min(abs(outline * (uShape.x / t - uShape.y / (1.0 - t))) / vForm.x, 3.0);
	outline = max(outline * (1.0 - uEdge.y * fract(t * 13.0)), 0.9 * step(along, 0.5));
	float across = abs(p.y - vForm.z * vForm.x * along * (1.0 - along));
	float side = (mix(vForm.y, outline, vForm.w) - across) * inversesqrt(1.0 + slope * slope * vForm.w);
	return min(side, min(p.x, vForm.x - p.x));
}
float simpleDepth(vec2 p) {
	float t = clamp(p.x / vForm.x, 0.0, 1.0);
	return min(vForm.y * 2.6 * sqrt(t) * (1.0 - t) - abs(p.y), min(p.x, vForm.x - p.x));
}
void main() {
	if (uMany == 1) {
		light = vec4(1.0 - 0.97 * clamp(simpleDepth(vAt) / uSoft + 0.5, 0.0, 1.0));
		return;
	}
	float reach = vTurn.z, soft = uSoft + reach * 0.45;
	float shade = depth(vAt) / soft + 0.5;
	if (abs(shade - 0.5) * soft < reach * 1.5 + soft) {
		shade = 0.0;
		for (int i = 0; i < uMany; i++) {
			vec2 ray = uRays[i].xy * reach;
			shade += clamp(depth(vAt + vec2(dot(ray, vTurn.xy), dot(ray, vec2(-vTurn.y, vTurn.x)))) / soft + 0.5, 0.0, 1.0);
		}
		shade /= float(uMany);
	}
	float spine = (vAt.y - vForm.z * vAt.x * (1.0 - vAt.x / vForm.x)) / soft;
	float thick = mix(0.97, vTurn.w + 0.18 / soft * exp(-spine * spine), vForm.w);
	float open = 1.0 - thick * clamp(shade, 0.0, 1.0);
	light = vec4(open * mix(vec3(1.0), uTint, 1.15 * (1.0 - open)), 1.0);
}`;

const SUNLIGHT = `${HEAD}
uniform sampler2D uCrown;
uniform vec3 uRays[${RAYS}];
uniform mat2 uMirror;
uniform vec4 uWindow;
uniform vec2 uReach;
uniform vec3 uTint;
uniform float uGain;
out vec4 light;
void main() {
	vec2 at = gl_FragCoord.xy * uWindow.xy + uWindow.zw;
	vec2 reach = uReach * (1.0 + 0.17 * sin(at.x * 7.0 + 0.6) * cos(at.y * 5.0 + at.x * 3.0));
	mat2 view = ((int(gl_FragCoord.x) + int(gl_FragCoord.y)) & 1) == 0 ? mat2(1.0) : uMirror;
	view = mat2(view[0] * reach, view[1] * reach);
	vec2 seen = vec2(0.0);
	for (int i = 0; i < ${RAYS}; i++) {
		vec3 ray = uRays[i];
		vec2 open = textureLod(uCrown, at + view * ray.xy, 0.0).rg;
		seen += open.x * open.y * vec2(1.0, ray.z);
	}
	seen /= ${RAYS}.0;
	vec3 limb = 1.03 - 0.4 * uTint, sun = max(seen.x - limb * seen.y, 0.0) * 1.28;
	light = vec4(1.0 - exp(-sun * sqrt(sun) * uGain * uTint), 1.0);
}`;

const PLASTER = `${HEAD}
uniform int uThree;
out vec4 wall;

const vec4 LAYERS[9] = vec4[9](
	vec4(7, 7, 39, 9.0), vec4(210, 210, 27, 0.8), vec4(430, 430, 33, 0.95),
	vec4(5, 46, 15, 1.9), vec4(9, 120, 21, 0.8), vec4(13, 260, 69, 0.35),
	vec4(6, 6, 45, 0.5), vec4(19, 19, 51, 0.3), vec4(83, 83, 57, 0.3)
);
const int GROUND = 0, STROKES = 3, STAINS = 6;

vec4 dice(vec4 x, vec4 y) {
	vec4 a = fract(x * 0.1031), b = fract(y * 0.1030), c = fract(x * 0.0973);
	vec4 all = a * (b + 33.33) + b * (c + 33.33) + c * (a + 33.33);
	return fract((a + b + 2.0 * all) * (c + all));
}
float noise(vec2 q, vec2 period, float seed) {
	vec2 p = q * period, i = floor(p), f = p - i, w = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
	vec4 corners = mod(vec4(i, i + 1.0), period.xyxy) + seed;
	vec4 v = dice(corners.xzxz, corners.yyww);
	return mix(mix(v.x, v.y, w.x), mix(v.z, v.w, w.x), w.y) - 0.5;
}
float pits(vec2 q, float many) {
	vec2 p = q * many, i = floor(p), cell = mod(i, many) + 61.0;
	vec4 roll = dice(cell.xxxx + vec4(0, 7, 13, 29), cell.yyyy);
	vec2 away = p - i - 0.25 - 0.5 * roll.xy;
	float wide = 0.05 + 0.11 * roll.z * roll.z;
	return -wide * step(0.45, roll.w) * exp(-dot(away, away) / (wide * wide));
}
float three(vec2 q, int first) {
	float sum = 0.0;
	for (int i = first; i < first + uThree; i++) sum += LAYERS[i].w * noise(q, LAYERS[i].xy, LAYERS[i].z);
	return sum;
}
float height(vec2 q, vec2 bend) {
	return three(q, GROUND) + three(q + bend, STROKES) + 9.0 * pits(q, 23.0) + 5.0 * pits(q + 0.37, 51.0);
}
void main() {
	const float texel = 1.0 / ${PLASTER_SIZE}.0;
	vec2 q = gl_FragCoord.xy * texel;
	vec2 bend = vec2(0.12 * noise(q, vec2(4), 3.0), 0.26 * noise(q, vec2(3), 9.0));
	vec3 tall = vec3(0.0);
	for (int i = 0; i < uThree; i++) {
		vec3 tap = vec3(i == 0, i == 1, i == 2);
		tall += tap * height(q + tap.xy * texel, bend);
	}
	vec2 slope = tall.xy - tall.z;
	float stain = three(q, STAINS) + 0.5 * dice(gl_FragCoord.xxxx, gl_FragCoord.yyyy).x - 0.25;
	wall = vec4(0.5 + 0.5 * vec3(slope, stain), 1.0);
}`;

const SOFTEN = `${HEAD}
uniform sampler2D uLight;
uniform vec2 uCanvas;
out vec4 light;
void main() {
	vec2 at = gl_FragCoord.xy / uCanvas;
	vec2 size = vec2(textureSize(uLight, 0)), p = at * size - 0.5, i = floor(p), f = p - i, g = 1.0 - f;
	vec2 w0 = g * g * g / 6.0, w1 = (4.0 - 6.0 * f * f + 3.0 * f * f * f) / 6.0, w3 = f * f * f / 6.0, w2 = 1.0 - w0 - w1 - w3;
	vec2 low = w0 + w1, high = w2 + w3;
	vec2 a = (i - 0.5 + w1 / low) / size, b = (i + 1.5 + w3 / high) / size;
	light.rgb = low.y * (low.x * textureLod(uLight, a, 0.0).rgb + high.x * textureLod(uLight, vec2(b.x, a.y), 0.0).rgb)
		+ high.y * (low.x * textureLod(uLight, vec2(a.x, b.y), 0.0).rgb + high.x * textureLod(uLight, b, 0.0).rgb);
	light.a = textureLod(uLight, at, 5.0).g;
}`;

const WALL = `${HEAD}
uniform sampler2D uSoftLight;
uniform sampler2D uBranch;
uniform sampler2D uPlaster;
uniform vec2 uCanvas;
uniform vec2 uView;
uniform vec3 uLit;
uniform vec3 uShade;
uniform vec3 uTint;
uniform vec3 uDusk;
uniform float uDawn;
uniform float uRelief;
uniform float uTile;
out vec4 color;

void main() {
	vec2 at = gl_FragCoord.xy / uCanvas, spot = 0.5 + (at - 0.5) * uView;
	vec3 fine = textureLod(uPlaster, gl_FragCoord.xy * uTile, 0.0).rgb - 0.5;
	vec3 broad = textureLod(uPlaster, gl_FragCoord.xy * uTile * 0.218 + 0.37, 0.0).rgb - 0.5;
	float worn = smoothstep(-0.16, 0.2, broad.z);
	float relief = clamp(-dot(fine.xy * (0.35 + 0.9 * worn) + 1.3 * broad.xy, vec2(1.2, 1.6)) * uRelief, -1.0, 1.0);
	float stain = fine.z + 0.6 * broad.z;
	float cloud = smoothstep(0.0, 1.0, clamp(uDawn * 1.6 + 0.12 - 0.72 * dot(1.0 - at, vec2(0.62, 0.38)), 0.0, 1.0));
	vec4 sun = textureLod(uSoftLight, spot, 0.0) * cloud;
	vec3 sky = (uShade * (0.91 + 0.18 * at.y) * (1.0 + 0.05 * relief) + uLit * uTint * 0.063 * sun.a) * uDusk;
	vec3 c = sky + (uLit - uShade) * sun.rgb * textureLod(uBranch, spot, 0.0).rgb * (0.95 + 0.3 * relief);
	c = mix(uShade, c * (0.99 + 0.06 * stain), smoothstep(0.0, 0.12, uDawn));
	float dither = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5;
	color = vec4(sqrt(max(c, 0.0)) + dither / 255.0, 1.0);
}`;

export const SHADERS = {
	leaf: [LEAF_VERTEX, LEAF],
	sunlight: [FILL, SUNLIGHT],
	soften: [FILL, SOFTEN],
	plaster: [FILL, PLASTER],
	wall: [FILL, WALL],
} as const;
export type ProgramName = keyof typeof SHADERS;
