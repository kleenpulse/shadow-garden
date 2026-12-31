import type { Print } from "./stitch-digitize";
import { seeded } from "./stitch-strokes";

export type Rgb = [number, number, number];
export type Look = { thread: Rgb; cloth: Rgb; chalk: Rgb; sheen: number; loft: number; pucker: number };
export type Sheet = { width: number; height: number; ratio: number; em: number; pitch: number; weave: number };

export const NODES = 26;
export const NEEDLE = { size: 0.62, eye: 0.9 };
const PIECES = 6;
const LINKS = (NODES - 1) * PIECES;
const DARKEST_CLOTH = 0.007;

const NOISE = `
uniform sampler2D uNoise;
float noise(vec2 at) {
	vec2 cell = floor(at);
	vec2 f = fract(at);
	f = f * f * (3.0 - 2.0 * f);
	return textureLod(uNoise, (cell + f + 0.5) / 256.0, 0.0).r;
}`;

const SCREEN = `
void main() {
	vec2 corner = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
	gl_Position = vec4(corner * 2.0 - 1.0, 0.0, 1.0);
}`;

const PLACE = `
uniform vec2 uSize;
const vec4 NOWHERE = vec4(9.0, 9.0, 0.0, 1.0);
vec4 place(vec2 p) {
	vec2 s = p / uSize * 2.0 - 1.0;
	return vec4(s.x, -s.y, 0.0, 1.0);
}
vec2 corner() { return vec2(float(gl_VertexID & 1), float((gl_VertexID >> 1) & 1)); }`;

const CLOTH = `
uniform float uYarn;
out vec4 color;
${NOISE}
vec2 area(vec2 x) { return x * (1.0 - x * x * (0.1667 + 0.0479 * x * x)); }
vec4 rim(vec2 at, vec2 thick, vec2 full) {
	vec2 turn = floor(at * 0.5 + 0.5);
	vec2 x = clamp((at - 2.0 * turn) / thick, -1.0, 1.0);
	return vec4(sqrt(1.0 - x * x), turn * full + thick * area(x));
}
float drape(vec2 at) {
	vec2 q = mat2(0.8, 0.6, -0.6, 0.8) * at;
	return noise(q * vec2(0.022, 0.0065) + 20.0) + 0.45 * noise(q * vec2(0.05, 0.017) + 60.0);
}
void main() {
	vec2 at = gl_FragCoord.xy / uYarn;
	vec2 bent = at + vec2(noise(at * 0.05), noise(at * 0.05 + 90.0)) * 1.4;
	vec2 yarn = floor(bent);
	vec2 f = fract(bent) * 2.0 - 1.0;
	float wide = max(1.0, 2.0 - uYarn / 6.0);
	float reach = wide / uYarn;
	vec2 thick = 0.74 + 0.5 * vec2(noise(vec2(yarn.x * 5.3, bent.y * 0.08)), noise(vec2(bent.x * 0.08, yarn.y * 5.3 + 70.0)));
	vec2 full = 2.0 * thick * area(min(1.0 / thick, 1.0));
	vec4 before = rim(f - reach, thick, full);
	vec4 after = rim(f + reach, thick, full);
	vec2 high = (after.zw - before.zw) * 0.5 / reach;
	vec2 steep = (after.xy - before.xy) / wide;
	vec2 over = mod(yarn.x + yarn.y, 2.0) < 0.5 ? vec2(0.36, -0.36) : vec2(-0.36, 0.36);
	vec2 wave = 0.64 + over * cos(1.5708 * f.yx);
	vec2 roll = over * sin(1.5708 * f.yx) * -3.1416 / uYarn;
	vec2 yarns = high * wave;
	bool warp = yarns.x > yarns.y;
	float tone = noise(warp ? vec2(yarn.x * 7.7 + 30.0, bent.y * 0.04) : vec2(bent.x * 0.04, yarn.y * 7.7 + 130.0));
	float fiber = noise(gl_FragCoord.xy * (warp ? vec2(1.9, 0.45) : vec2(0.45, 1.9)));
	vec2 rise = mix(vec2(high.y * roll.y, steep.y * wave.y), vec2(steep.x * wave.x, high.x * roll.x), clamp((yarns.x - yarns.y) * 4.0 + 0.5, 0.0, 1.0));
	vec2 fold = vec2(drape(at + vec2(10.0, 0.0)), drape(at + vec2(0.0, 10.0))) - drape(at);
	color = vec4(0.5 - rise * 0.36 - fold * 0.36, max(yarns.x, yarns.y), ((warp ? 0.0 : 1.0) + clamp(tone * 0.65 + fiber * 0.35, 0.0, 0.98)) * 0.5);
}`;

const STITCH = `
layout(location = 0) in vec4 aEnds;
layout(location = 1) in vec4 aData;
${PLACE}
bool onTop() { return mod(aData.w, 2.0) > 0.5; }
float turned() { return mod(aData.w, 4.0) > 1.5 ? -1.0 : 1.0; }
float outward() {
	float near = floor(aData.w * 0.25);
	return (near > 3.5 ? 3.0 - near : near) / 3.0;
}`;

const THREAD_VERTEX = `
${STITCH}
uniform float uThick;
uniform float uLoft;
uniform float uEm;
out vec2 vAlong;
flat out vec2 vForm;
flat out vec4 vShape;
flat out vec4 vWay;
void main() {
	vec2 c = corner();
	float side = c.y * 2.0 - 1.0;
	vec2 way = (aEnds.zw - aEnds.xy) * turned();
	float size = max(length(way), 1e-3);
	way /= size;
	vec2 across = vec2(-way.y, way.x);
	float radius = uThick * (0.92 + 0.16 * aData.y);
	float cap = radius + 0.8;
	float rise = onTop() ? min(uLoft * size, uThick * 8.5) : size * 0.01;
	float bow = (aData.y - 0.5) * 0.24 + outward() * 0.66;
	float wide = radius * (1.0 + abs(bow)) + 0.8;
	vForm = vec2(bow, smoothstep(0.09, 0.2, size / uEm));
	vAlong = vec2(c.x * (size + 2.0 * cap) - cap, side * wide / radius);
	vShape = vec4(size, radius, rise * 1.6 / size, onTop() ? 1.0 : 0.0);
	float wander = 0.6 * sin(aData.x * 0.17) + 0.4 * sin(aData.x * 0.063 + 2.0);
	vWay = vec4(way, aData.z, (aData.y - 0.5) * 0.10 + wander * 0.05);
	vec2 p = 0.5 * (aEnds.xy + aEnds.zw) + way * (vAlong.x - 0.5 * size) + across * side * wide;
	gl_Position = place(p);
}`;

const threadInto = (result: string) => `
in vec2 vAlong;
flat in vec2 vForm;
flat in vec4 vShape;
flat in vec4 vWay;
uniform float uThick;
uniform float uTwist;
out vec4 color;
void main() {
	float size = vShape.x;
	float fine = fwidth(vAlong.y);
	float k = 2.0 * clamp(vAlong.x / size, 0.0, 1.0) - 1.0;
	float v = vAlong.y - vForm.x * (1.0 - k * k);
	float past = max(max(-vAlong.x, vAlong.x - size), 0.0) / vShape.y;
	float round = length(vec2(past, v));
	float cover = clamp((1.0 - round) / fine + 0.6, 0.0, 1.0);
	float crown = sqrt(max(0.0, 1.0 - round * round));
	float slope = vWay.w - vShape.z * k * mix(1.0 + abs(k), 0.55 + 2.2 * abs(k * k * k), vForm.y);
	float ply = sin(6.2832 * (vAlong.x / uTwist + v * 0.33 + vWay.z * 3.0));
	float lay = v * 9.0 - vAlong.x / uThick * 1.5 + vWay.z * 40.0;
	float hair = (sin(lay) + 0.7 * sin(lay * 1.9 + vAlong.x / uThick * 0.6)) * (1.0 - smoothstep(0.24, 0.44, fine));
	vec2 way = normalize(vWay.xy + vec2(-vWay.y, vWay.x) * (ply * 0.16 + hair * 0.05));
	float toEnd = min(vAlong.x, size - vAlong.x);
	float gain = (0.86 + 0.28 * vWay.z) * mix(0.5, 1.0, smoothstep(-0.6, 3.0, toEnd / uThick));
	gain *= (1.0 + 0.10 * ply * crown) * (1.0 + 0.13 * hair) * mix(0.55, 1.0, vShape.w);
	color = vec4(${result}, 1.0) * cover;
}`;
const TURN = threadInto("way * 0.5 + 0.5, gain * 0.75");
const SLOPE = threadInto("clamp(slope, -1.1, 1.1) * 0.45 + 0.5, clamp(v + hair * 0.12, -1.0, 1.0) * 0.5 + 0.5, crown");

const RELIEF_VERTEX = `
${STITCH}
uniform float uEm;
uniform float uPitch;
out vec2 vAt;
flat out vec4 vKind;
flat out float vShade;
flat out float vFold;
void main() {
	vec2 c = corner() * 2.0 - 1.0;
	vec2 way = (aEnds.zw - aEnds.xy) * turned();
	float size = max(length(way), 1e-3);
	way /= size;
	vec2 side = vec2(-way.y, way.x);
	vec2 p = 0.5 * (aEnds.xy + aEnds.zw);
	bool on;
	vShade = gl_VertexID < 4 ? 1.0 : 0.0;
	vFold = 0.0;
	if (vShade > 0.5) {
		float soft = uEm * 0.036;
		on = mod(aData.x, 2.0) < 0.5;
		vKind = vec4(size * 0.5, soft, 0.0, 0.0);
		vAt = c * vec2(size * 0.5 + soft, soft);
		p += way * vAt.x + side * vAt.y;
	} else {
		float end = gl_VertexID < 8 ? -1.0 : 1.0;
		float far = c.x * 0.5 + 0.5;
		float dice = fract(aData.y * 61.0 + end * 0.25);
		vFold = max(step(dice, 0.09), step(0.9, abs(outward())));
		on = onTop();
		vec2 along = normalize(way * end + side * (outward() * vFold * (0.4 + 1.4 * dice)));
		side = vec2(-along.y, along.x);
		vKind = vec4(along, side);
		vAt = vec2(far, c.y);
		vec2 reach = mix(vec2(uEm * 0.15, uPitch * (1.0 + 1.5 * far)), uEm * vec2(0.17 + min(dice, 0.09) * 2.2, 0.03 + 0.03 * far), vFold);
		p += way * end * size * 0.5 + along * far * reach.x + side * c.y * reach.y;
	}
	gl_Position = on ? place(p) : NOWHERE;
}`;

const RELIEF = `
in vec2 vAt;
flat in vec4 vKind;
flat in float vShade;
flat in float vFold;
out vec4 color;
void main() {
	if (vShade > 0.5) {
		float d = length(vec2(max(abs(vAt.x) - vKind.x, 0.0), vAt.y)) / vKind.y;
		float a = 1.0 - min(d, 1.0);
		color = vec4(0.0, 0.0, 0.0, a * a * (3.0 - 2.0 * a) * 0.17);
		return;
	}
	float far = 1.0 - vAt.x;
	vec2 dip = vKind.xy * exp(-3.4 * vAt.x) * far * -0.9 / (1.0 + 1.5 * vAt.x);
	vec2 fold = vKind.zw * vAt.y * exp(-4.0 * vAt.y * vAt.y) * smoothstep(0.0, 0.15, vAt.x) * far * far * 3.8;
	color = vec4(mix(dip, fold, vFold), 0.0, 0.0);
}`;

const SHINE = `
uniform vec3 uThread;
uniform vec3 uGloss;
uniform float uSheen;
const vec3 KEY = vec3(1.0, 0.93, 0.80);
const vec3 WINDOW = vec3(0.36, 0.30, 0.883);
const vec3 SKY = vec3(0.82, 0.95, 1.25);
vec3 shine(vec2 way, float slope, vec2 across, float crown, float gain, vec3 light, float fall) {
	vec3 along = vec3(way, slope) * inversesqrt(1.0 + slope * slope);
	float tight = dot(along, normalize(light + vec3(0.0, 0.0, 1.0)));
	float broad = dot(along, normalize(light + vec3(0.0, 0.0, 0.55)));
	float facing = dot(along, light);
	float side = dot(along, WINDOW);
	float glint = exp(-110.0 * tight * tight);
	float satin = exp(-12.0 * broad * broad);
	float white = 1.0 - 0.4 * dot(uThread, vec3(0.21, 0.72, 0.07));
	float cool = exp(-24.0 * side * side);
	float lit = (1.0 - facing * facing) * clamp(0.36 + 0.64 * (dot(across, light.xy) + crown * light.z), 0.0, 1.0);
	float crease = 0.44 + 0.56 * crown;
	vec3 body = uThread * (0.08 + mix(1.0, 0.36, min(uSheen, 1.0)) * lit * fall);
	vec3 gloss = (uGloss * satin * 0.95 + KEY * glint * 0.85 * white * crown) * fall * fall + uGloss * SKY * cool * 0.16;
	return (body + gloss * uSheen) * crease * gain;
}`;

const LIGHT = `
uniform sampler2D uCloth;
uniform sampler2D uRelief;
uniform sampler2D uTurn;
uniform sampler2D uSlope;
uniform vec2 uSize;
uniform float uPixel;
uniform float uEm;
uniform float uPucker;
uniform float uLoft;
uniform vec3 uLamp;
uniform vec3 uBase;
uniform vec3 uShade;
out vec4 color;
${SHINE}
vec3 shoulder(vec3 c) {
	float top = max(c.r, max(c.g, c.b));
	float held = top < 0.72 ? top : 0.72 + 0.28 * (1.0 - exp((0.72 - top) / 0.28));
	return mix(c * held / max(top, 1e-4), vec3(held), 0.3 * smoothstep(0.8, 1.8, top));
}
void main() {
	ivec2 at = ivec2(gl_FragCoord.xy);
	vec2 p = gl_FragCoord.xy / uPixel;
	p.y = uSize.y - p.y;
	vec2 q = (uLamp.xy - p) / uLamp.z;
	float far = dot(q, q);
	float fall = 1.0 / (1.0 + far * 0.62);
	vec3 light = vec3(q, 1.0) * inversesqrt(1.0 + far);
	vec4 turn = texelFetch(uTurn, at, 0);
	vec3 result = vec3(0.0);
	if (turn.a < 0.996) {
		vec4 weave = texelFetch(uCloth, at, 0);
		vec2 shift = clamp(-q, vec2(-1.6), vec2(1.6)) * uEm * uLoft * 0.32;
		float cover = textureLod(uRelief, vec2(p.x - shift.x, uSize.y - p.y + shift.y) / uSize, 0.0).a;
		vec4 near = textureLod(uRelief, vec2(p.x, uSize.y - p.y) / uSize, 0.0);
		vec2 pull = near.xy * uPucker;
		pull /= 1.0 + 0.45 * dot(pull, pull);
		vec3 normal = normalize(vec3((weave.xy - 0.5) * 2.2 * vec2(1.0, -1.0) + pull, 1.0));
		float weft = step(0.5, weave.w);
		float tone = weave.w * 2.0 - weft;
		vec3 yarn = uBase * (0.94 + weft * (0.10 + 0.40 * (1.0 - uBase))) * (0.86 + 0.28 * tone);
		float shade = (1.0 - min(cover * 1.02, 0.84)) * (1.0 - 0.5 * near.a);
		float day = 0.20 * (1.0 - 0.7 * near.a) + 1.12 * max(dot(normal, light), 0.0) * fall * shade;
		result = yarn * day * mix(uShade, mix(vec3(1.0), KEY, 0.35), smoothstep(0.1, 0.9, day)) * (0.50 + 0.56 * weave.z);
		result += 0.02 * day * weave.z * weave.z;
	}
	if (turn.a > 0.004) {
		float part = 1.0 / turn.a;
		vec3 shape = texelFetch(uSlope, at, 0).xyz * part;
		vec2 way = normalize(turn.xy * part * 2.0 - 1.0 + 1e-4);
		vec2 across = vec2(-way.y, way.x) * (shape.y * 2.0 - 1.0);
		vec3 thread = shine(way, (shape.x - 0.5) * 2.2222, across, shape.z, turn.z * part * 1.3333, normalize(vec3(q * 1.6, 1.0)), fall);
		result = result * (1.0 - turn.a) + thread * turn.a;
	}
	float dither = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5;
	color = vec4(sqrt(shoulder(result)) + dither / 255.0, 1.0);
}`;

const CHALK_VERTEX = `
${PLACE}
uniform vec4 uPrint;
uniform vec3 uLamp;
out vec2 vMask;
out vec2 vScreen;
out vec2 vLean;
void main() {
	vMask = corner();
	vec2 p = mix(uPrint.xy, uPrint.zw, vMask);
	vLean = (uLamp.xy - p) / uLamp.z;
	gl_Position = place(p);
	vScreen = gl_Position.xy * 0.5 + 0.5;
}`;

const CHALK = `
in vec2 vMask;
in vec2 vScreen;
in vec2 vLean;
uniform sampler2D uMask;
uniform sampler2D uCloth;
uniform sampler2D uRelief;
uniform vec3 uChalk;
uniform float uEm;
uniform float uPixel;
out vec4 color;
void main() {
	vec2 wide = uEm * 0.005 * vec2(dFdx(vMask.x), dFdy(vMask.y)) * uPixel;
	vec4 ink = vec4(texture(uMask, vMask + wide).r, texture(uMask, vMask - wide).r, texture(uMask, vMask + vec2(wide.x, -wide.y)).r, texture(uMask, vMask - vec2(wide.x, -wide.y)).r);
	vec2 low = min(ink.xy, ink.zw);
	vec2 high = max(ink.xy, ink.zw);
	float line = max(high.x, high.y) - min(low.x, low.y);
	float yarn = texelFetch(uCloth, ivec2(gl_FragCoord.xy), 0).z;
	float sewn = smoothstep(0.02, 0.15, textureLod(uRelief, vScreen, 0.0).a);
	float cover = line * (0.3 + 0.7 * yarn) * (1.0 - sewn) * 0.85;
	color = vec4(sqrt(uChalk * (0.2 + 0.9 / (1.0 + dot(vLean, vLean) * 0.62))), 1.0) * cover;
}`;

const HOLE_VERTEX = `
${STITCH}
uniform float uThick;
uniform vec3 uLamp;
out vec2 vAt;
flat out vec2 vLean;
void main() {
	vec2 c = corner() * 2.0 - 1.0;
	vAt = c * 2.4;
	vec2 p = gl_VertexID < 4 ? aEnds.xy : aEnds.zw;
	vLean = normalize(p - uLamp.xy + 1e-3);
	p += c * uThick * 2.1;
	gl_Position = onTop() ? place(p) : NOWHERE;
}`;

const HOLE = `
in vec2 vAt;
flat in vec2 vLean;
uniform vec3 uBase;
out vec4 color;
void main() {
	float d = length(vAt * vec2(1.0, 1.25));
	float pit = (1.0 - smoothstep(0.55, 1.05, d)) * 0.78;
	float rim = smoothstep(1.0, 1.35, d) * (1.0 - smoothstep(1.35, 2.2, d)) * clamp(0.5 + dot(vAt, vLean) * 0.4, 0.0, 1.0) * 0.15;
	color = vec4(uBase * uBase * pit * 0.2 + sqrt(uBase) * rim * 1.6, pit + rim * 0.5);
}`;

const CORD_VERTEX = `
${PLACE}
uniform vec3 uLamp;
uniform vec4 uNodes[${NODES}];
uniform vec2 uRope;
uniform float uPitch;
uniform float uThick;
out vec3 vAlong;
out vec2 vPoint;
flat out vec3 vWay;
flat out float vShadow;
vec2 node(int i) { return uNodes[clamp(i, 0, ${NODES - 1})].xy; }
vec2 curve(int link) {
	int i = min(link / ${PIECES}, ${NODES - 2});
	float t = float(link) / ${PIECES}.0 - float(i);
	vec2 a = node(i - 1);
	vec2 b = node(i);
	vec2 c = node(i + 1);
	vec2 d = node(i + 2);
	vec2 p = b + 0.5 * t * (c - a + t * (2.0 * a - 5.0 * b + 4.0 * c - d + t * (3.0 * (b - c) + d - a)));
	float along = float(link) * uRope.x / ${LINKS}.0;
	float left = uRope.x - along;
	float wave = (sin(left / (uPitch * 3.1)) * (0.65 + 0.35 * sin(left / (uPitch * 13.0))) + 0.5 * sin(left / (uPitch * 7.3) + 1.0)) * uPitch * uRope.y * min(1.0, along / (uPitch * 6.0)) * min(1.0, left / (uPitch * 6.0));
	return p + vec2(b.y - c.y, c.x - b.x) / max(length(c - b), 1e-3) * wave;
}
void main() {
	vec2 c = corner() * 2.0 - 1.0;
	int link = gl_InstanceID % ${LINKS};
	vShadow = gl_InstanceID < ${LINKS} ? 0.42 : 0.0;
	vec2 from = curve(link);
	vec2 to = curve(link + 1);
	vec2 way = to - from;
	float size = max(length(way), 1e-3);
	way /= size;
	float reach = size * 0.5 + uThick * 0.35;
	float middle = (float(link) + 0.5) * uRope.x / ${LINKS}.0;
	float wide = uThick * (vShadow > 0.0 ? 3.0 : 2.0) + 0.8;
	vec2 p = 0.5 * (from + to) + way * c.x * reach + vec2(-way.y, way.x) * c.y * wide;
	vAlong = vec3(c.x * reach, c.y * wide / uThick, middle + c.x * reach / size * uRope.x / ${LINKS}.0);
	vWay = vec3(way, size * 0.5);
	vPoint = p;
	if (vShadow > 0.0) p += uPitch * (clamp((p - uLamp.xy) / uLamp.z, -1.4, 1.4) * 1.5 + vec2(0.0, 0.6)) * min(1.0, middle / (uPitch * 9.0));
	gl_Position = place(p);
}`;

const CORD = `
in vec3 vAlong;
in vec2 vPoint;
flat in vec3 vWay;
flat in float vShadow;
uniform vec3 uLamp;
uniform vec2 uRope;
uniform float uThick;
out vec4 color;
${SHINE}
void main() {
	float grown = smoothstep(0.0, 3.5 * uThick, vAlong.z);
	float v = vAlong.y / mix(0.45, 1.0, grown);
	if (vShadow > 0.0) {
		float ends = 1.0 - smoothstep(vWay.z - uThick * 0.6, vWay.z + uThick * 0.6, abs(vAlong.x));
		color = vec4(0.0, 0.0, 0.0, vShadow * ends * (1.0 - smoothstep(0.3, 3.0, abs(v))) * smoothstep(0.0, 6.0 * uThick, uRope.x - vAlong.z));
		return;
	}
	float fray = 1.0 - smoothstep(0.0, 5.0 * uThick, uRope.x - vAlong.z);
	float turn = 6.2832 * vAlong.z / (uThick * 6.5);
	float lean = 0.34 * sin(turn) * (cos(turn) > 0.0 ? 1.0 : -1.0) + fray * 0.5;
	float front = (v - lean) / 0.74;
	float back = (v + lean) / 0.74;
	float strand = abs(front) < 1.0 ? front : back;
	float loose = 1.0 - fray * smoothstep(0.2, 0.9, abs(fract(strand * 1.5) - 0.5) * 2.0);
	float cover = clamp((1.0 - abs(strand)) * 0.74 / fwidth(v) + 0.5, 0.0, 1.0) * loose;
	float crown = sqrt(max(0.0, 1.0 - strand * strand)) * (abs(front) < 1.0 ? 1.0 : 0.7);
	vec2 side = vec2(-vWay.y, vWay.x);
	vec2 q = (uLamp.xy - vPoint) / uLamp.z;
	float far = dot(q, q);
	vec3 light = vec3(q, 1.0) * inversesqrt(1.0 + far);
	vec2 way = normalize(vWay.xy + side * 0.42 * abs(cos(turn)));
	vec3 thread = shine(way, 0.26, side * strand, crown, 0.9, light, 1.0 / (1.0 + far * 0.62));
	color = vec4(sqrt(thread * mix(0.3, 1.0, grown)), 1.0) * cover;
}`;

const NEEDLE_VERTEX = `
${PLACE}
uniform vec3 uLamp;
uniform vec4 uNeedle;
uniform vec3 uAim;
uniform float uEm;
out vec2 vAt;
flat out vec4 vGlow;
flat out float vShadow;
void main() {
	vec2 c = corner();
	vec2 way = uAim.xy;
	float size = uEm * ${NEEDLE.size} * uAim.z;
	float high = 6.0 + 10.0 * abs(cos(uNeedle.z));
	float soft = 1.5 + high * 0.35;
	float room = size * 0.09 + soft;
	vec2 tip = uNeedle.xy;
	vec2 lean = uLamp.xy - tip;
	vAt = vec2(mix(-room, size + room, c.x), mix(-room, room, c.y));
	vGlow = vec4(vec2(abs(dot(lean, way)), lean.y * way.x - lean.x * way.y) / max(length(lean), 1e-3), size, soft);
	vec2 p = tip + way * vAt.x + vec2(-way.y, way.x) * vAt.y;
	vShadow = gl_InstanceID == 0 ? 0.5 : 0.0;
	if (vShadow > 0.0) p += 2.0 + high * (vec2(0.0, 0.3) - 0.5 * lean / uLamp.z);
	gl_Position = place(p);
}`;

const STEEL = `
in vec2 vAt;
flat in vec4 vGlow;
flat in float vShadow;
uniform vec4 uNeedle;
uniform float uPixel;
out vec4 color;
void main() {
	float size = vGlow.z;
	float wide = size * 0.026;
	float t = clamp(vAt.x / size, 0.0, 1.0);
	float radius = wide * smoothstep(0.0, 0.30, t) * (1.0 - 0.22 * smoothstep(0.80, 1.0, t)) + 0.18;
	float thin = max(radius, 0.5 / uPixel);
	float past = max(max(-vAt.x, vAt.x - size), 0.0);
	float d = length(vec2(past, vAt.y)) - thin;
	float hole = length(vec2(max(abs(vAt.x - size * ${NEEDLE.eye}) - size * 0.032, 0.0), vAt.y)) - wide * 0.36;
	d = max(d, -hole);
	if (vShadow > 0.0) {
		color = vec4(0.0, 0.0, 0.0, (1.0 - smoothstep(-vGlow.w, vGlow.w, d)) * vShadow * uNeedle.w);
		return;
	}
	float v = clamp(vAt.y / max(radius, 0.4), -1.0, 1.0);
	float up = sqrt(1.0 - v * v);
	float sky = smoothstep(-0.2, 0.9, 2.0 * v * up * vGlow.y + (2.0 * up * up - 1.0) * 0.35);
	float fine = 1.4 / (max(radius, 0.4) * uPixel);
	float band = (1.0 - smoothstep(0.0, max(0.10, fine), abs(v - vGlow.y * 0.42))) * min(1.0, 0.16 / fine + 0.3);
	vec3 steel = mix(vec3(0.10, 0.105, 0.13), vec3(0.66, 0.69, 0.77), sky);
	steel += vec3(1.0, 0.98, 0.95) * band * 0.85 * (0.55 + 0.45 * vGlow.x);
	steel *= 0.82 + 0.18 * up;
	steel *= 1.0 - 0.45 * (1.0 - smoothstep(0.0, 1.2, hole * uPixel)) * step(0.0, hole);
	color = vec4(sqrt(steel), 1.0) * clamp(0.5 - d * uPixel, 0.0, 1.0) * radius / thin * uNeedle.w;
}`;

type Program = { handle: WebGLProgram; at: Record<string, WebGLUniformLocation | null> };
type Layer = { texture: WebGLTexture; frame: WebGLFramebuffer; width: number; height: number };

const STRIDE = 32;
const PAD = 0.4;
const SAMPLERS = ["uNoise", "uCloth", "uRelief", "uTurn", "uSlope", "uMask"] as const;

const alike = (a: Sheet, b: Sheet) => (Object.keys(a) as (keyof Sheet)[]).every((key) => a[key] === b[key]);

export function createEngine(canvas: HTMLCanvasElement, first: Look) {
	const gl = canvas.getContext("webgl2", { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: "high-performance" });
	if (!gl) return null;
	const parallel = gl.getExtension("KHR_parallel_shader_compile");
	const float = gl.getExtension("EXT_color_buffer_float") ?? gl.getExtension("EXT_color_buffer_half_float");
	const provoking = gl.getExtension("WEBGL_provoking_vertex");
	provoking?.provokingVertexWEBGL(provoking.FIRST_VERTEX_CONVENTION_WEBGL);

	const build = (vertex: string, fragment: string): Program => {
		const handle = gl.createProgram() as WebGLProgram;
		for (const [kind, body] of [
			[gl.VERTEX_SHADER, vertex],
			[gl.FRAGMENT_SHADER, fragment],
		] as const) {
			const shader = gl.createShader(kind) as WebGLShader;
			gl.shaderSource(shader, `#version 300 es\nprecision highp float;\nprecision highp int;\n${body}`);
			gl.compileShader(shader);
			gl.attachShader(handle, shader);
			gl.deleteShader(shader);
		}
		gl.linkProgram(handle);
		return { handle, at: {} };
	};
	const programs = {
		cloth: build(SCREEN, CLOTH),
		turn: build(THREAD_VERTEX, TURN),
		slope: build(THREAD_VERTEX, SLOPE),
		relief: build(RELIEF_VERTEX, RELIEF),
		light: build(SCREEN, LIGHT),
		chalk: build(CHALK_VERTEX, CHALK),
		hole: build(HOLE_VERTEX, HOLE),
		cord: build(CORD_VERTEX, CORD),
		needle: build(NEEDLE_VERTEX, STEEL),
	};
	const all = Object.values(programs);
	const fence = parallel ? null : gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
	if (fence) gl.flush();
	const compiled = () =>
		fence
			? gl.getSyncParameter(fence, gl.SYNC_STATUS) === gl.SIGNALED
			: !parallel || all.every(({ handle }) => gl.getProgramParameter(handle, parallel.COMPLETION_STATUS_KHR));
	let state: "compiling" | "ready" | "failed" = "compiling";

	const texture = (width: number, height: number, format: number, filter: number, data: Uint8Array | null = null, wrap: number = gl.CLAMP_TO_EDGE) => {
		const handle = gl.createTexture() as WebGLTexture;
		gl.activeTexture(gl.TEXTURE0 + SAMPLERS.length);
		gl.bindTexture(gl.TEXTURE_2D, handle);
		gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
		const layout = format === gl.R8 ? gl.RED : gl.RGBA;
		gl.texImage2D(gl.TEXTURE_2D, 0, format, width, height, 0, layout, format === gl.RGBA16F ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE, data);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
		return handle;
	};
	const layer = (width: number, height: number, format: number, filter: number): Layer => {
		const picture = texture(width, height, format, filter);
		const frame = gl.createFramebuffer() as WebGLFramebuffer;
		gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
		gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, picture, 0);
		return { texture: picture, frame, width, height };
	};
	const layersOf = ({ width, height, ratio }: Sheet) => {
		const [wide, high] = [width, height].map((size) => Math.max(1, Math.round(size * ratio)));
		return {
			cloth: layer(wide, high, gl.RGBA8, gl.NEAREST),
			relief: layer(Math.ceil(width / 2), Math.ceil(height / 2), float ? gl.RGBA16F : gl.RGBA8, gl.LINEAR),
			turn: layer(wide, high, gl.RGBA8, gl.NEAREST),
			slope: layer(wide, high, gl.RGBA8, gl.NEAREST),
		};
	};

	const random = seeded("grain");
	const noise = texture(256, 256, gl.R8, gl.LINEAR, Uint8Array.from({ length: 65536 }, () => random() * 256), gl.REPEAT);

	const blank = gl.createVertexArray();
	const elements = gl.createBuffer();
	const sewn = gl.createVertexArray();
	gl.bindVertexArray(sewn);
	gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, elements);
	gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array([0, 4, 8].flatMap((at) => [at, at + 1, at + 2, at + 2, at + 1, at + 3])), gl.STATIC_DRAW);
	for (const slot of [0, 1]) {
		gl.enableVertexAttribArray(slot);
		gl.vertexAttribDivisor(slot, 1);
	}
	gl.bindVertexArray(null);

	let sheet: Sheet = { width: 1, height: 1, ratio: 1, em: 100, pitch: 2, weave: 1 };
	let look = first;
	let dressed = false;

	let stitches: WebGLBuffer | null = null;
	let capacity = 0;
	let count = 0;
	let baked = 0;
	let layers = layersOf(sheet);
	let mask: WebGLTexture | null = null;
	const edges = new Float32Array(4);

	const pick = ({ handle, at }: Program) => {
		gl.useProgram(handle);
		return at;
	};
	const hold = (sampler: (typeof SAMPLERS)[number], picture: WebGLTexture) => {
		gl.activeTexture(gl.TEXTURE0 + SAMPLERS.indexOf(sampler));
		gl.bindTexture(gl.TEXTURE_2D, picture);
	};
	const sewFrom = (stitch: number) => {
		gl.bindVertexArray(sewn);
		gl.bindBuffer(gl.ARRAY_BUFFER, stitches);
		gl.vertexAttribPointer(0, 4, gl.FLOAT, false, STRIDE, stitch * STRIDE);
		gl.vertexAttribPointer(1, 4, gl.FLOAT, false, STRIDE, stitch * STRIDE + 16);
	};
	const free = () => {
		for (const { texture, frame } of Object.values(layers)) {
			gl.deleteTexture(texture);
			gl.deleteFramebuffer(frame);
		}
	};
	const dress = () => {
		if (dressed) return;
		dressed = true;
		const { width, height, em, pitch } = sheet;
		const top = Math.max(...look.thread);
		const gloss = look.thread.map((part) => part + (top - part) * 0.04);
		const base = look.cloth.map((part) => Math.max(DARKEST_CLOTH, part));
		const shade = base.map((part) => part / Math.max(...base));
		for (const { handle, at } of all) {
			gl.useProgram(handle);
			gl.uniform2f(at.uSize, width, height);
			gl.uniform1f(at.uPixel, sheet.ratio);
			gl.uniform1f(at.uEm, em);
			gl.uniform1f(at.uPitch, pitch);
			gl.uniform1f(at.uThick, pitch * 0.64);
			gl.uniform1f(at.uTwist, pitch * 3.1);
			gl.uniform1f(at.uLoft, look.loft);
			gl.uniform1f(at.uPucker, look.pucker);
			gl.uniform1f(at.uSheen, look.sheen);
			gl.uniform4fv(at.uPrint, edges);
			gl.uniform3fv(at.uBase, base);
			gl.uniform3fv(at.uShade, shade);
			gl.uniform3fv(at.uThread, look.thread);
			gl.uniform3fv(at.uChalk, look.chalk);
			gl.uniform3fv(at.uGloss, gloss);
		}
	};
	const into = ({ frame, width, height }: Layer, box: Float32Array | null) => {
		gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
		gl.viewport(0, 0, width, height);
		if (!box) return;
		const scale = width / sheet.width;
		const pad = sheet.em * PAD;
		const x = Math.max(0, Math.floor((box[0] - pad) * scale));
		const y = Math.max(0, Math.floor(height - (box[3] + pad) * scale));
		gl.scissor(x, y, Math.ceil((box[2] - box[0] + 2 * pad) * scale) + 1, Math.ceil((box[3] - box[1] + 2 * pad) * scale) + 1);
		gl.clear(gl.COLOR_BUFFER_BIT);
	};
	const stamp = (from: number, to: number, box: Float32Array | null) => {
		const { turn, slope, relief } = layers;
		dress();
		sewFrom(from);
		gl.enable(gl.BLEND);
		if (box) gl.enable(gl.SCISSOR_TEST);
		gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
		into(turn, box);
		pick(programs.turn);
		gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, to - from);
		into(slope, box);
		pick(programs.slope);
		gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, to - from);
		into(relief, box);
		gl.blendFuncSeparate(gl.ONE, gl.ONE, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
		pick(programs.relief);
		gl.drawElementsInstanced(gl.TRIANGLES, float ? 18 : 6, gl.UNSIGNED_SHORT, 0, to - from);
		gl.disable(gl.BLEND);
		if (box) gl.disable(gl.SCISSOR_TEST);
		baked = to;
	};
	const wipe = () => {
		for (const { frame } of [layers.turn, layers.slope, layers.relief]) {
			gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
			gl.clear(gl.COLOR_BUFFER_BIT);
		}
		baked = 0;
	};
	const weaveCloth = () => {
		into(layers.cloth, null);
		gl.disable(gl.BLEND);
		gl.bindVertexArray(blank);
		hold("uNoise", noise);
		gl.uniform1f(pick(programs.cloth).uYarn, Math.max(3, sheet.em / 92) * sheet.weave * sheet.ratio);
		gl.drawArrays(gl.TRIANGLES, 0, 3);
	};

	const stretch = () => {
		free();
		dressed = false;
		layers = layersOf(sheet);
		canvas.width = layers.cloth.width;
		canvas.height = layers.cloth.height;
		weaveCloth();
		hold("uCloth", layers.cloth.texture);
		hold("uRelief", layers.relief.texture);
		hold("uTurn", layers.turn.texture);
		hold("uSlope", layers.slope.texture);
	};
	const sewAgain = (to: number) => {
		wipe();
		if (to > 0) stamp(0, to, null);
	};

	return {
		gl,
		state() {
			if (state !== "compiling" || gl.isContextLost() || !compiled()) return state;
			gl.deleteSync(fence);
			for (const program of all) {
				if (!gl.getProgramParameter(program.handle, gl.LINK_STATUS)) {
					if (gl.isContextLost()) return state;
					const shaders = gl.getAttachedShaders(program.handle) ?? [];
					console.warn([gl.getProgramInfoLog(program.handle), ...shaders.map((shader) => gl.getShaderInfoLog(shader))].filter(Boolean).join("\n"));
					return (state = "failed");
				}
				const total = gl.getProgramParameter(program.handle, gl.ACTIVE_UNIFORMS) as number;
				for (let i = 0; i < total; i++) {
					const name = gl.getActiveUniform(program.handle, i)?.name ?? "";
					program.at[name.replace("[0]", "")] = gl.getUniformLocation(program.handle, name);
				}
				gl.useProgram(program.handle);
				SAMPLERS.forEach((name, unit) => gl.uniform1i(program.at[name] ?? null, unit));
			}
			return (state = "ready");
		},
		wear(next: Look) {
			const taller = look.loft !== next.loft;
			look = next;
			dressed = false;
			if (taller && baked > 0) sewAgain(baked);
		},
		sharpen(ratio: number) {
			sheet = { ...sheet, ratio };
			stretch();
			sewAgain(baked);
		},
		lay(next: Sheet, print: Print | null) {
			count = 0;
			dressed = false;
			canvas.style.objectFit = "fill";
			gl.deleteTexture(mask);
			mask = null;
			if (print) {
				const { tile, scale, left, top } = print;
				mask = texture(tile.width, tile.height, gl.R8, gl.LINEAR, print.mask);
				hold("uMask", mask);
				edges.set([left, top, left + tile.width / scale, top + tile.height / scale]);
			}
			if (alike(sheet, next)) return wipe();
			sheet = next;
			stretch();
			wipe();
		},
		add(data: Float32Array) {
			const needed = count + data.length / 8;
			if (needed > capacity) {
				const larger = gl.createBuffer() as WebGLBuffer;
				capacity = Math.max(needed, capacity * 2, 4096);
				gl.bindBuffer(gl.COPY_WRITE_BUFFER, larger);
				gl.bufferData(gl.COPY_WRITE_BUFFER, capacity * STRIDE, gl.STATIC_DRAW);
				if (stitches) {
					gl.bindBuffer(gl.COPY_READ_BUFFER, stitches);
					gl.copyBufferSubData(gl.COPY_READ_BUFFER, gl.COPY_WRITE_BUFFER, 0, 0, count * STRIDE);
					gl.deleteBuffer(stitches);
				}
				stitches = larger;
			}
			gl.bindBuffer(gl.ARRAY_BUFFER, stitches);
			gl.bufferSubData(gl.ARRAY_BUFFER, count * STRIDE, data);
			count = needed;
		},
		baked: () => baked,
		sew(to: number) {
			if (to > baked) stamp(baked, to, null);
		},
		unpick(from: number, to: number, box: Float32Array) {
			stamp(from, to, box);
		},
		light(lamp: Float32Array) {
			dress();
			gl.bindFramebuffer(gl.FRAMEBUFFER, null);
			gl.viewport(0, 0, canvas.width, canvas.height);
			gl.disable(gl.BLEND);
			gl.bindVertexArray(blank);
			gl.uniform3fv(pick(programs.light).uLamp, lamp);
			gl.drawArrays(gl.TRIANGLES, 0, 3);
			gl.enable(gl.BLEND);
			gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
		},
		chalk(lamp: Float32Array) {
			if (!mask) return;
			const at = pick(programs.chalk);
			gl.uniform3fv(at.uLamp, lamp);
			gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
		},
		holes(from: number, to: number, lamp: Float32Array) {
			if (to <= from) return;
			sewFrom(from);
			gl.uniform3fv(pick(programs.hole).uLamp, lamp);
			gl.drawElementsInstanced(gl.TRIANGLES, 12, gl.UNSIGNED_SHORT, 0, to - from);
		},
		needle(pose: Float32Array, aim: Float32Array, lamp: Float32Array) {
			gl.bindVertexArray(blank);
			const at = pick(programs.needle);
			gl.uniform4fv(at.uNeedle, pose);
			gl.uniform3fv(at.uAim, aim);
			gl.uniform3fv(at.uLamp, lamp);
			gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, 2);
		},
		cord(points: Float32Array, length: number, crimp: number, lamp: Float32Array) {
			gl.bindVertexArray(blank);
			const at = pick(programs.cord);
			gl.uniform4fv(at.uNodes, points);
			gl.uniform2f(at.uRope, length, crimp);
			gl.uniform3fv(at.uLamp, lamp);
			gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, 2 * LINKS);
		},
		dispose() {
			free();
			for (const picture of [noise, mask]) gl.deleteTexture(picture);
			for (const buffer of [stitches, elements]) gl.deleteBuffer(buffer);
			for (const array of [blank, sewn]) gl.deleteVertexArray(array);
			for (const { handle } of all) gl.deleteProgram(handle);
		},
	};
}

export type Engine = NonNullable<ReturnType<typeof createEngine>>;
