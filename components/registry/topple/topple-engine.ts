import type { Metrics } from "@/hooks/use-animation-loop";
import { clamp, MOST, THICK, WIDE, type Camera } from "./topple-layout";
import type { Run } from "./topple-run";

export type Rgb = number[];

interface Palette {
	first: string;
	middle: string;
	last: string;
	bone: string;
	floor: string;
}

export interface Look {
	inks: Float32Array;
	bones: Float32Array;
	floor: Rgb;
	sun: number[];
	softness: number;
	gloss: number;
}

interface Mesh {
	array: WebGLVertexArrayObject;
	corners: number;
}

interface Target {
	texture: WebGLTexture;
	buffer: WebGLFramebuffer;
}

const BOX = [WIDE / 2, 0.5, THICK / 2];
const BEVEL = 0.032;
const PIXELS = { most: 3_700_000, fewer: 2_400_000, share: 0.45, growth: 1.5 };
const TEMPO = { from: 300, settles: 70, round: 400, again: 200, slow: 20, good: 13, longest: 1000, tries: 4 };
const UNTRIED = { most: PIXELS.most, enough: 0, slow: 0, pixels: 0, tries: 0, isProven: false, isOver: false };
const SMALL_BLOCK = 120;
const CASTERS = 4;
const SUNLIGHT = [1.43, 1.265, 1.02];
export const SKYLIGHT = [0.4, 0.465, 0.595];
const SUN_HEIGHT = (36 * Math.PI) / 180;
const NO_WINDOW = new Float32Array(12).fill(1);

const vec3 = (value: number[]) => `vec3(${value.map((n) => n.toFixed(4)).join(", ")})`;

const HEAD = `#version 300 es
precision highp float;
precision highp int;
layout(std140) uniform Scene {
  mat4 uView;
  vec4 uFoot[${MOST}];
  vec4 uPose[${MOST}];
  vec4 uSunIn[${MOST}];
  vec4 uCasters[${MOST}];
  vec4 uInk[${MOST}];
  vec4 uBone[${MOST}];
  vec4 uEye;
  vec4 uSun;
  vec4 uFloor;
  vec4 uWindow;
  vec4 uPane;
  vec4 uBars;
};
const vec3 BOX = ${vec3(BOX)};
const float BEVEL = ${BEVEL};
const vec3 SUNLIGHT = ${vec3(SUNLIGHT)};
const vec3 SKYLIGHT = ${vec3(SKYLIGHT)};
`;

const SPACE = `
float throughWindow(vec3 at) {
  vec2 lands = at.xz - uSun.xz / uSun.y * at.y;
  vec2 pane = vec2(dot(lands, uWindow.xy), dot(lands, uWindow.zw));
  float soft = 0.06 + uSun.w * 4.0;
  vec2 low = smoothstep(uPane.xz - soft, uPane.xz + soft, pane);
  vec2 high = 1.0 - smoothstep(uPane.yw - soft, uPane.yw + soft, pane);
  vec2 bars = mix(vec2(0.25), vec2(1.0), smoothstep(0.02, 0.06 + soft, abs(pane - uBars.xy)));
  return max(uBars.z, low.x * low.y * high.x * high.y * bars.x * bars.y);
}
vec3 turnIn(int i, vec3 way) {
  vec2 facing = uFoot[i].zw;
  vec2 lean = uPose[i].xy;
  float along = dot(way.xz, facing);
  return vec3(way.x * facing.y - way.z * facing.x, along * lean.x + way.y * lean.y, along * lean.y - way.y * lean.x);
}
vec3 turnOut(int i, vec3 way) {
  vec2 facing = uFoot[i].zw;
  vec2 lean = uPose[i].xy;
  float along = way.y * lean.x + way.z * lean.y;
  return vec3(facing.x * along + facing.y * way.x, way.y * lean.y - way.z * lean.x, facing.y * along - facing.x * way.x);
}
vec3 hinge(int i) {
  vec2 at = uFoot[i].xy + uFoot[i].zw * uPose[i].z;
  return vec3(at.x, uSunIn[i].w, at.y);
}
vec3 moveIn(int i, vec3 at) {
  return turnIn(i, at - hinge(i)) + vec3(0.0, -0.5 * uPose[i].w, uPose[i].z);
}
vec3 moveOut(int i, vec3 at) {
  return turnOut(i, at + vec3(0.0, 0.5 * uPose[i].w, -uPose[i].z)) + hinge(i);
}
float clearOf(vec3 from, vec3 way, vec3 box, float spread, float least) {
  vec3 size = max(abs(way), 1e-4);
  vec3 go = mix(-size, size, step(0.0, way));
  vec3 square = go * go;
  vec3 miss = abs(cross(from, go)) - box.yzx * size.zxy - box.zxy * size.yzx;
  vec3 beside = miss * inversesqrt(square.yzx + square.zxy);
  vec3 middle = -from / go;
  vec3 reach = box / size;
  float enter = max(middle.x - reach.x, max(middle.y - reach.y, middle.z - reach.z));
  float leave = min(middle.x + reach.x, min(middle.y + reach.y, middle.z + reach.z));
  float blur = spread * max(min(enter, leave), 0.0) + least;
  return leave < 0.0 ? 1.0 : smoothstep(-blur, blur, max(beside.x, max(beside.y, beside.z)));
}`;

const DEVELOP = `
vec4 develop(vec3 given) {
  vec3 light = min(max(given, 0.0), 64.0);
  float peak = max(light.r, max(light.g, light.b));
  float kept = peak < 0.8 ? peak : 1.0 - 0.04 / (peak - 0.6);
  vec3 shown = light * kept / max(peak, 1e-4);
  shown = mix(shown, vec3(kept), smoothstep(1.0, 3.0, peak) * 0.6);
  float grain = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5;
  return vec4(pow(shown, vec3(1.0 / 2.2)) + grain / 255.0, 1.0);
}`;

const SHADE_VERTEX = `${HEAD}${SPACE}
flat out int vId;
out vec2 vFloor;
void main() {
  vId = gl_InstanceID;
  float h = uPose[vId].w;
  vec2 along = -normalize(uSun.xz);
  vec2 across = vec2(-along.y, along.x);
  float slant = length(uSun.xz) / uSun.y;
  vec2 low = vec2(1e9);
  vec2 high = vec2(-1e9);
  for (int k = 0; k < 8; k++) {
    vec3 corner = moveOut(vId, (vec3(k & 1, (k >> 1) & 1, (k >> 2) & 1) * 2.0 - 1.0) * BOX * h);
    float up = max(corner.y, 0.0);
    vec2 lands = corner.xz + along * up * slant;
    vec2 at = vec2(dot(lands, along), dot(lands, across));
    float pad = uSun.w * up / uSun.y * 1.1 + 0.12 * h;
    low = min(low, at - pad);
    high = max(high, at + pad);
  }
  vec2 at = mix(low, high, vec2(gl_VertexID & 1, gl_VertexID >> 1));
  vFloor = along * at.x + across * at.y;
  gl_Position = uView * vec4(vFloor.x, 0.0, vFloor.y, 1.0);
}`;

const SHADE_FRAGMENT = `${HEAD}${SPACE}
flat in int vId;
in vec2 vFloor;
out vec4 color;
void main() {
  float h = uPose[vId].w;
  vec3 at = moveIn(vId, vec3(vFloor.x, 0.0, vFloor.y));
  float pixel = length(vec2(length(dFdx(vFloor)), length(dFdy(vFloor))));
  float sunny = clearOf(at, uSunIn[vId].xyz, (BOX - 0.016) * h, uSun.w, pixel * 0.55 + 0.004 * h);
  float gap = max(length(max(abs(at) / h - BOX + BEVEL, 0.0)) - BEVEL, 0.0);
  float touch = 0.7 * exp(-gap * 80.0) + 0.24 * exp(-gap * 13.0);
  color = vec4(sunny, 1.0 - touch, 1.0, 1.0);
}`;

const NEAR_VERTEX = `${HEAD}${SPACE}
flat out int vId;
out vec2 vFloor;
out vec2 vFrom;
void main() {
  vId = gl_InstanceID;
  float h = uPose[vId].w;
  vec2 middle = uFoot[vId].xy + uFoot[vId].zw * (uPose[vId].z + uPose[vId].x * h * 0.5);
  vFrom = (vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0) * 1.6;
  vFloor = middle + vFrom * h;
  gl_Position = uView * vec4(vFloor.x, 0.0, vFloor.y, 1.0);
}`;

const NEAR_FRAGMENT = `${HEAD}${SPACE}
flat in int vId;
in vec2 vFloor;
in vec2 vFrom;
out vec4 color;
void main() {
  float h = uPose[vId].w;
  vec3 at = moveIn(vId, vec3(vFloor.x, 0.0, vFloor.y));
  float gap = length(max(abs(at) - BOX * h, 0.0));
  float tall = mix(BOX.z * 2.0, 1.0, uPose[vId].y) * h;
  float wide = BOX.x * 2.0 * h;
  float hidden = 0.5 * (1.0 - gap / sqrt(gap * gap + tall * tall)) * wide / (wide + 1.4 * gap);
  hidden *= 1.0 - smoothstep(0.8, 1.6, length(vFrom));
  vec2 away = vFloor - uFoot[vId].xy;
  away /= max(length(away), 0.0001);
  float lit = max(dot(away, uSun.xz), 0.0);
  float front = smoothstep(-0.2, 0.2, turnIn(vId, vec3(away.x, 0.0, away.y)).z);
  vec3 body = mix(uInk[vId].rgb, uBone[vId].rgb, front);
  color = vec4(body * lit * hidden, 1.0 - min(hidden * 0.95, 0.9));
}`;

const BLOCK_VERTEX = `${HEAD}${SPACE}
layout(location = 0) in vec3 aPoint;
uniform int uFirst;
uniform sampler2D uShade;
flat out int vId;
flat out float vPixel;
out vec3 vPoint;
centroid out vec3 vSafe;
centroid out vec3 vAt;
centroid out float vOpen;
float openBeside(int other, vec3 at, vec3 up, vec3 left, vec3 right) {
  float h = uPose[other].w;
  vec3 from = moveIn(other, at);
  vec3 box = (BOX - 0.016) * h;
  float least = 0.004 * h;
  return 0.5 * clearOf(from, turnIn(other, up), box, 0.75, least)
    + 0.25 * clearOf(from, turnIn(other, left), box, 0.75, least)
    + 0.25 * clearOf(from, turnIn(other, right), box, 0.75, least);
}
void main() {
  vId = gl_InstanceID + uFirst;
  float h = uPose[vId].w;
  vec3 normal = turnOut(vId, normalize(aPoint - clamp(aPoint, BEVEL - BOX, BOX - BEVEL)));
  vec3 side = turnOut(vId, vec3(0.9, 0.0, 0.0));
  vPoint = vSafe = aPoint;
  vPixel = 2.0 / (length(vec3(uView[0].y, uView[1].y, uView[2].y)) * float(textureSize(uShade, 0).y) * h);
  vAt = moveOut(vId, aPoint * h);
  vec3 at = vAt + normal * h * 0.004;
  vec3 up = normalize(normal + vec3(0.0, 0.9, 0.0));
  vec3 left = normalize(normal * 0.8 - side + vec3(0.0, 0.35, 0.0));
  vec3 right = normalize(normal * 0.8 + side + vec3(0.0, 0.35, 0.0));
  vOpen = 1.0;
  if (vId > 0) vOpen *= openBeside(vId - 1, at, up, left, right);
  if (vId < int(uFloor.w) - 1) vOpen *= openBeside(vId + 1, at, up, left, right);
  gl_Position = uView * vec4(vAt, 1.0);
}`;

const BLOCK_FRAGMENT = `${HEAD}${SPACE}${DEVELOP}
uniform sampler2D uShade;
flat in int vId;
flat in float vPixel;
in vec3 vPoint;
centroid in vec3 vSafe;
centroid in vec3 vAt;
centroid in float vOpen;
out vec4 color;

const float PIP = 0.047;
const float PITCH = 0.137;
const float BOWL = 1.097;
const float RIM = 0.45;
const float HOLLOW = 0.6;
const float GROOVE = 0.0065;
const float PIN = 0.026;
const vec3 BRASS = vec3(0.86, 0.56, 0.22);

vec3 place;

struct Skin {
  vec3 base;
  vec3 normal;
  float open;
  float sunny;
  float metal;
  float bend;
  float carved;
  float turns;
};

float disc(float radius, float at, float pixel) {
  return 1.0 - smoothstep(radius - pixel, radius + pixel, at);
}

bool hasPip(vec2 cell, float value) {
  if (cell == vec2(0.0)) return mod(value, 2.0) > 0.5;
  if (cell.x == 0.0) return false;
  if (cell.y == 0.0) return value > 5.5;
  return value > (cell.x == cell.y ? 3.5 : 1.5);
}

void drill(inout Skin skin, vec2 at, vec3 paint, float side, vec3 toEye, vec3 toSun, float pixel) {
  float r = length(at);
  float inside = disc(1.0, r, pixel);
  vec3 rim = vec3(at / max(r, 1.0), -RIM);
  float ahead = dot(rim, toEye);
  float chord = sqrt(max(ahead * ahead + 1.0 - dot(rim.xy, rim.xy), 0.0004));
  vec3 hit = rim - toEye * (ahead + chord);
  float depth = -hit.z - RIM;
  vec2 slant = toSun.xy / max(toSun.z, 0.05);
  float fine = min(pixel * (1.0 + length(rim.xy - ahead * toEye.xy) / chord) * (0.6 + 0.4 * length(slant)), 0.7);
  float sunny = (1.0 - smoothstep(0.94 - fine, 1.06 + fine, length(hit.xy + slant * depth))) * smoothstep(0.0, 0.1, toSun.z);
  skin.base = mix(skin.base * (1.0 - 0.3 * exp(-max(r - 1.0, 0.0) * 7.0)), paint * 0.66, inside);
  skin.normal = normalize(mix(skin.normal, vec3(-hit.x * side, -hit.y, -hit.z * side) / BOWL, inside));
  skin.sunny *= mix(1.0, sunny, inside);
  skin.open *= mix(1.0, HOLLOW, inside);
  skin.carved = inside;
  skin.turns = mix(skin.turns, 1.2 * pixel, inside);
}

void carve(inout Skin skin, float side, float pixel, vec3 toEye) {
  vec2 face = vec2(place.x * side, place.y);
  vec3 mirror = vec3(side, 1.0, side);
  float code = uInk[vId].w;
  float high = floor(code / 8.0 + 0.001);
  bool upper = face.y > 0.0;
  vec2 from = vec2(face.x, upper ? face.y - 0.25 : face.y + 0.25);
  vec2 cell = clamp(floor(from / PITCH + 0.5), -1.0, 1.0);
  bool inked = side > 0.0 && vId > 0;
  vec3 paint = inked ? mix(uBone[vId].rgb * 0.1, uInk[vId].rgb * 0.32, 0.35) : uBone[vId].rgb;
  if (hasPip(cell, upper ? high : code - high * 8.0))
    drill(skin, (from - cell * PITCH) / PIP, paint, side, toEye * mirror, uSunIn[vId].xyz * mirror, pixel / PIP * 0.6);
  float bar = disc(GROOVE, abs(face.y), pixel * 0.6) * disc(0.2, abs(face.x), pixel);
  skin.base = mix(skin.base, paint, bar * 0.8);
  skin.normal = normalize(skin.normal - vec3(0.0, clamp(face.y / GROOVE, -1.0, 1.0) * 0.9 * bar, 0.0));
  float r = length(face);
  skin.base *= 1.0 - 0.6 * disc(PIN * 1.22, r, pixel * 0.6 + 0.001);
  skin.metal = disc(PIN, r, pixel * 0.6);
  vec2 dome = face / PIN;
  skin.normal = normalize(mix(skin.normal, vec3(dome.x * side * 0.85, dome.y * 0.85, side), skin.metal));
  skin.carved = max(skin.carved, max(bar, skin.metal));
  skin.bend = max(skin.bend, skin.carved);
}

vec2 polish(vec3 at, float seed) {
  float turn = seed * 6.2832;
  return 0.014 * vec2(sin(at.y * 9.0 + sin(at.x * 13.0 + turn)), sin(at.x * 15.0 + at.y * 6.0 + turn * 2.0));
}

vec3 marbled(vec3 ink, vec3 at, float seed, float pixel) {
  vec3 p = at * vec3(8.0, 3.4, 8.0) + seed * vec3(17.0, 31.0, 11.0);
  float bend = sin(p.y * 1.3 + p.z * 0.6 + sin(p.x * 0.9 + seed * 40.0));
  float flow = p.x * 1.5 + p.z * 1.1 + bend * 1.7;
  float vein = sin(flow + 0.8 * sin(p.y * 2.1 + flow * 0.6));
  float thread = sin(flow * 5.1 + vein * 2.4 + p.y * 1.7) * (1.0 - smoothstep(0.004, 0.016, pixel));
  return ink * (1.02 + vein * 0.13 + thread * 0.05 * (1.0 + vein));
}

vec3 grained(vec3 bone, vec3 at, float seed, float pixel) {
  float drift = sin(at.y * 5.0 + seed * 50.0) * 0.6 + sin(at.y * 11.0 + seed * 20.0) * 0.25;
  float line = sin((at.x + at.z) * 95.0 + drift * 2.6) * 0.6 + sin((at.x - at.z) * 41.0 - drift * 3.1) * 0.4;
  float shown = 1.0 - smoothstep(0.004, 0.02, pixel);
  return bone * (1.0 + line * shown * vec3(0.018, 0.028, 0.055));
}

float sunAt(vec3 at, float least) {
  float sunny = throughWindow(at);
  for (int k = 0; k < ${CASTERS}; k++) {
    int other = int(uCasters[vId][k]);
    if (other < 0) break;
    sunny *= clearOf(moveIn(other, at), uSunIn[other].xyz, (BOX - 0.016) * uPose[other].w, uSun.w, least);
  }
  return sunny;
}

int nextTo(float ahead) {
  return ahead > 0.0 ? min(vId + 1, int(uFloor.w) - 1) : max(vId - 1, 0);
}
vec3 sideOf(int other, float ahead) {
  return ahead > 0.0 && other != vId ? uInk[other].rgb : uBone[other].rgb;
}

vec3 floorSeen(vec3 at, vec3 ray, float blur) {
  vec3 lands = at - ray * (at.y / min(ray.y, -0.02));
  vec4 clip = uView * vec4(lands.x, 0.0, lands.z, 1.0);
  vec2 shade = mix(textureLod(uShade, clip.xy / clip.w * 0.5 + 0.5, 0.0).rg, vec2(0.6), blur);
  return uFloor.rgb * (SUNLIGHT * uSun.y * shade.r * throughWindow(vec3(lands.x, 0.0, lands.z)) + SKYLIGHT) * shade.g;
}

vec3 roomSeen(vec3 ray, float turns) {
  vec2 at = ray.xz / (1.0 + max(ray.y, 0.0));
  float soft = 0.05 + 0.8 * turns;
  vec2 pane = 1.0 - smoothstep(-soft, soft, abs(at - vec2(-0.09, -0.55)) - vec2(0.585, 0.2));
  return mix(vec3(0.34, 0.36, 0.4), vec3(1.9, 1.85, 1.75), pane.x * pane.y / max(1.0, 3.3 * turns));
}

void main() {
  float h = uPose[vId].w;
  float fine = vPixel / gl_FragCoord.w;
  bool isOnBlock = all(lessThan(abs(vPoint), BOX + 0.006)) && distance(vPoint, vSafe) < 2.0 * fine;
  place = isOnBlock ? vPoint : vSafe;
  vec3 toEye = normalize(uEye.xyz - vAt);
  float pixel = fwidth(vPoint.y) + fwidth(vPoint.x) * 0.5;
  float least = length(fwidth(vAt)) * 0.45 + 0.003 * h;

  Skin skin;
  skin.normal = normalize(place - clamp(place, BEVEL - BOX, BOX - BEVEL));
  vec3 eyeIn = turnIn(vId, toEye);
  float frontal = max(abs(dot(skin.normal, eyeIn)), 0.02);
  float across = fine * (1.0 + abs(eyeIn.z) / frontal);
  vec3 past = abs(place) - BOX + BEVEL;
  float most = max(past.x, max(past.y, past.z));
  float edge = past.x + past.y + past.z - most - min(past.x, min(past.y, past.z));
  vec3 flatWay = step(most, past);
  float slope = dot(step(edge, past) - flatWay, abs(eyeIn)) / max(dot(flatWay, abs(eyeIn)), 0.02);
  skin.turns = fine / (BEVEL * max(frontal, 0.1));
  skin.bend = smoothstep(-1.4 * fine * sqrt(1.0 + slope * slope), 0.0, edge);
  skin.open = vOpen;
  skin.sunny = 1.0;
  skin.metal = 0.0;
  skin.carved = 0.0;
  skin.normal.xy += polish(place, uBone[vId].w) * (1.0 - skin.bend);
  float pale = vId == 0 ? 0.0 : smoothstep(-across, across, place.z);
  skin.base = vec3(0.0);
  if (pale < 1.0) skin.base += marbled(uInk[vId].rgb, place, uBone[vId].w, pixel) * (1.0 - pale);
  if (pale > 0.0) skin.base += grained(uBone[vId].rgb, place, uBone[vId].w, pixel) * pale;
  float seam = (1.0 - smoothstep(0.0015, 0.0045 + across, abs(place.z))) * min(1.0, 0.006 / (across + 0.0045));
  vec3 face = skin.normal;
  if (abs(skin.normal.z) > 0.9) carve(skin, sign(skin.normal.z), pixel, eyeIn);

  vec3 normal = turnOut(vId, skin.normal);
  vec3 at = vAt + normal * h * 0.004;
  float facing = max(dot(normal, uSun.xyz), 0.0);
  float sunny = facing > 0.0 && skin.sunny > 0.0 ? skin.sunny * sunAt(at, least) : 0.0;

  float ahead = dot(normal.xz, uFoot[vId].zw);
  vec3 ray = reflect(-toEye, normal);
  float leads = dot(ray.xz, uFoot[vId].zw);
  int beside = nextTo(leads);
  float clear = beside == vId ? 1.0 : clearOf(moveIn(beside, at), turnIn(beside, ray), (BOX - 0.016) * uPose[beside].w, 0.1, least);

  float low = smoothstep(0.0, 0.32, vAt.y / h);
  vec3 sky = SKYLIGHT * mix(0.42, 1.0, normal.y * 0.5 + 0.5) * skin.open;
  vec3 bounce = uFloor.rgb * (SUNLIGHT * uSun.y * 0.72 + SKYLIGHT * 0.4) * (0.5 - 0.5 * normal.y) * mix(0.35, 1.0, skin.open) * mix(0.55, 0.95, low);
  vec3 glow = sideOf(nextTo(ahead), ahead) * (1.0 - skin.open) * 0.23 * SUNLIGHT * smoothstep(0.1, 0.7, abs(ahead));
  vec3 rich = skin.base * mix(vec3(1.0), skin.base / max(dot(skin.base, vec3(0.3, 0.5, 0.2)), 0.05), 0.22);
  vec3 light = (skin.base * SUNLIGHT * facing * sunny + rich * (sky + bounce + glow)) * (1.0 - skin.metal);

  float grazing = pow(1.0 - clamp(dot(normal, toEye), 0.2, 1.0), 5.0);
  vec3 tint = skin.base / max(max(skin.base.r, max(skin.base.g, skin.base.b)), 0.02);
  vec3 coat = mix(tint, vec3(1.0), 0.35) * 0.04 + 0.96 * grazing;
  vec3 mirror = mix(coat * uEye.w, mix(BRASS, vec3(1.0), grazing), skin.metal);
  float upward = smoothstep(-0.1, 0.1, ray.y);
  vec3 seen = sideOf(beside, leads) * (SKYLIGHT + SUNLIGHT * 0.25) * (1.0 - clear);
  if (clear * upward > 0.0) seen += roomSeen(ray, skin.turns * skin.bend) * clear * upward;
  if (clear * (1.0 - upward) > 0.0)
    seen += floorSeen(at, ray, skin.bend) * mix(1.0, smoothstep(-0.01, 0.07, vAt.y / h), skin.bend) * clear * (1.0 - upward);
  light += seen * mirror * mix(0.5, 1.0, skin.open) * (1.0 - seam);

  float focus = mix(1.0, 1.0 / (1.0 + 130.0 * min(skin.turns * skin.turns, 0.08)), skin.bend);
  vec3 halfway = normalize(toEye + uSun.xyz);
  float shine = max(dot(skin.carved > 0.99 ? normal : turnOut(vId, face), halfway), 0.0);
  vec3 glint = mix(vec3(0.04 + 0.96 * grazing), BRASS, skin.metal) * uEye.w;
  float kept = skin.carved > 0.99 ? 1.0 : 1.0 - skin.carved;
  light += SUNLIGHT * (pow(shine, 420.0 * focus) * 34.0 * focus * kept + pow(shine, 30.0) * 0.4) * sunny * glint;
  color = develop(light * (1.0 - seam * 0.45));
}`;

const FLOOR_VERTEX = `${HEAD}
out vec2 vAt;
out vec3 vRay;
void main() {
  vAt = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2) * 2.0 - 1.0;
  vec4 near = inverse(uView) * vec4(vAt, 0.0, 1.0);
  vRay = near.xyz - uEye.xyz * near.w;
  gl_Position = vec4(vAt, 0.99999, 1.0);
}`;

const FLOOR_FRAGMENT = `${HEAD}${SPACE}${DEVELOP}
uniform sampler2D uShade;
uniform sampler2D uNear;
uniform sampler2D uGrain;
in vec2 vAt;
in vec3 vRay;
out vec4 color;
void main() {
  vec3 at = uEye.xyz + vRay * (uEye.y / -vRay.y);
  vec2 shade = texture(uShade, vAt * 0.5 + 0.5).rg;
  vec4 near = texture(uNear, vAt * 0.5 + 0.5);
  float pool = mix(1.06, 0.8, smoothstep(0.2, 1.5, length((vAt - vec2(-0.15, 0.12)) * vec2(0.85, 1.0))));
  vec2 fine = at.xz * 0.43;
  float relief = texture(uGrain, fine).r - texture(uGrain, fine + uSun.xz * 0.004).r;
  float cloud = texture(uGrain, at.zx * 0.017).r - 0.5;
  vec3 sunlight = SUNLIGHT * throughWindow(at) * (1.0 + relief * 0.09);
  float depth = mix(1.1, 0.74, smoothstep(0.35, 1.75, length(vAt - vec2(-0.1, 0.15))));
  vec3 light = sunlight * (uSun.y * shade.r * pool + near.rgb * 0.4) + SKYLIGHT * near.a * depth;
  color = develop(uFloor.rgb * light * shade.g * (1.0 + cloud * 0.05));
}`;

export const toLinear = (hex: string): Rgb => {
	const value = Number.parseInt(hex.slice(1), 16);
	return [16, 8, 0].map((shift) => {
		const channel = ((value >> shift) & 255) / 255;
		return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
	});
};

const toLab = ([r, g, b]: Rgb) => {
	const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
	const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
	const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
	return [
		0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
		1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
		0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
	];
};

const fromLab = ([light, a, b]: number[]): Rgb => {
	const l = (light + 0.3963377774 * a + 0.2158037573 * b) ** 3;
	const m = (light - 0.1055613458 * a - 0.0638541728 * b) ** 3;
	const s = (light - 0.0894841775 * a - 1.291485548 * b) ** 3;
	return [
		4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
		-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
		-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
	].map((channel) => Math.max(0, channel));
};

export function develop(light: Rgb) {
	const peak = Math.max(...light, 1e-4);
	const kept = peak < 0.8 ? peak : 1 - 0.04 / (peak - 0.6);
	const far = clamp((peak - 1) / 2, 0, 1);
	const white = far * far * (3 - 2 * far) * 0.6;
	const shown = light.map((value) => {
		const tone = (value * kept) / peak;
		return Math.round(255 * Math.max(0, tone + (kept - tone) * white) ** (1 / 2.2));
	});
	return `rgb(${shown.join(" ")})`;
}

export const shadedFloor = (floor: Rgb) => develop(floor.map((value, k) => value * SKYLIGHT[k]));

export function litFloor(floor: string, at: number) {
	const far = clamp((at * 1.5 - 0.2) / 1.3, 0, 1);
	const pool = 1.06 - 0.26 * far * far * (3 - 2 * far);
	return develop(toLinear(floor).map((value, k) => value * (SUNLIGHT[k] * Math.sin(SUN_HEIGHT) * pool + SKYLIGHT[k])));
}

const FULL_SET = Array.from({ length: 28 }, (_, i) => {
	const high = Math.floor((Math.sqrt(8 * i + 1) - 1) / 2);
	return [high, i - (high * (high + 1)) / 2];
}).sort((p, q) => p[0] + p[1] - q[0] - q[1] || p[0] - q[0]);

const spreadOut = (i: number, step: number) => ((i * step) % 1) * 2 - 1;

export function createLook(
	palette: Palette,
	count: number,
	tallest: number,
	sunAngle: number,
	softness: number,
	gloss: number,
): Look {
	const stops = [palette.first, palette.middle, palette.last].map((hex) => toLab(toLinear(hex)));
	const [boneLight, boneA, boneB] = toLab(toLinear(palette.bone));
	const inks = new Float32Array(MOST * 4);
	const bones = new Float32Array(MOST * 4);
	for (let i = 0; i < count; i++) {
		const share = i / (count - 1);
		const grown = tallest > 1.01 ? (tallest ** share - 1) / (tallest - 1) : share;
		const from = grown < 0.5 ? 0 : 1;
		const mixed = stops[from].map((value, k) => value + (stops[from + 1][k] - value) * (grown * 2 - from));
		const [high, low] = FULL_SET[Math.round(share * 27)];
		mixed[0] += spreadOut(i, 0.618) * 0.012;
		inks.set([...fromLab(mixed), high * 8 + low], i * 4);
		const aged = [boneLight + spreadOut(i, 0.755) * 0.012, boneA, boneB + spreadOut(i, 0.57) * 0.008];
		bones.set([...fromLab(aged), (i * 0.618) % 1], i * 4);
	}
	const side = (clamp(sunAngle, -70, 70) * Math.PI) / 180;
	const level = Math.cos(SUN_HEIGHT);
	return {
		inks,
		bones,
		floor: toLinear(palette.floor),
		sun: [Math.sin(side) * level, Math.sin(SUN_HEIGHT), Math.cos(side) * level],
		softness: clamp(softness, 0.002, 0.5),
		gloss: clamp(gloss, 0, 3),
	};
}

function createMesh(gl: WebGL2RenderingContext, cells: number[], segments: number): Mesh {
	const points: number[] = [];
	const corners: number[] = [];
	const round = (k: number) => BEVEL * Math.tan((k / segments) * (Math.PI / 4));
	const linesAlong = (axis: number) => {
		const flat = BOX[axis] - BEVEL;
		const lines: number[] = [];
		for (let k = segments; k >= 0; k--) lines.push(-flat - round(k));
		for (let k = 1; k < cells[axis]; k++) lines.push(-flat + (2 * flat * k) / cells[axis]);
		for (let k = 0; k <= segments; k++) lines.push(flat + round(k));
		return lines;
	};
	const addPoint = (point: number[]) => {
		const inner = point.map((c, k) => Math.min(BOX[k] - BEVEL, Math.max(BEVEL - BOX[k], c)));
		const far = Math.hypot(point[0] - inner[0], point[1] - inner[1], point[2] - inner[2]);
		for (let k = 0; k < 3; k++) points.push(inner[k] + ((point[k] - inner[k]) / far) * BEVEL);
	};
	for (let face = 0; face < 6; face++) {
		const axis = face >> 1;
		const side = face & 1 ? 1 : -1;
		const a = (axis + 1) % 3;
		const b = (axis + 2) % 3;
		const rows = linesAlong(a);
		const columns = linesAlong(b);
		const base = points.length / 3;
		for (const row of rows)
			for (const column of columns) {
				const point = [0, 0, 0];
				point[axis] = side * BOX[axis];
				point[a] = row;
				point[b] = column;
				addPoint(point);
			}
		for (let i = 0; i < rows.length - 1; i++)
			for (let j = 0; j < columns.length - 1; j++) {
				const p = base + i * columns.length + j;
				const q = p + columns.length;
				if (side > 0) corners.push(p, q, q + 1, p, q + 1, p + 1);
				else corners.push(p, q + 1, q, p, p + 1, q + 1);
			}
	}
	const array = gl.createVertexArray() as WebGLVertexArrayObject;
	gl.bindVertexArray(array);
	gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
	gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(points), gl.STATIC_DRAW);
	gl.enableVertexAttribArray(0);
	gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
	gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
	gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(corners), gl.STATIC_DRAW);
	gl.bindVertexArray(null);
	return { array, corners: corners.length };
}

function createTarget(gl: WebGL2RenderingContext): Target {
	const texture = gl.createTexture() as WebGLTexture;
	const buffer = gl.createFramebuffer() as WebGLFramebuffer;
	gl.bindTexture(gl.TEXTURE_2D, texture);
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
	gl.bindFramebuffer(gl.FRAMEBUFFER, buffer);
	gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
	return { texture, buffer };
}

function createGrain(gl: WebGL2RenderingContext) {
	const texels = new Uint8Array(256 * 256);
	let seed = 1;
	for (let i = 0; i < texels.length; i++) {
		seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
		texels[i] = seed >>> 24;
	}
	const texture = gl.createTexture() as WebGLTexture;
	gl.bindTexture(gl.TEXTURE_2D, texture);
	gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 256, 256, 0, gl.RED, gl.UNSIGNED_BYTE, texels);
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
	gl.generateMipmap(gl.TEXTURE_2D);
	return texture;
}

function createSceneData() {
	const all = new Float32Array(16 + MOST * 24 + 24);
	const perBlock = (k: number) => all.subarray(16 + MOST * 4 * k, 16 + MOST * 4 * (k + 1));
	const last = 16 + MOST * 24;
	return {
		all,
		view: all.subarray(0, 16),
		foot: perBlock(0),
		pose: perBlock(1),
		sunIn: perBlock(2),
		casters: perBlock(3),
		inks: perBlock(4),
		bones: perBlock(5),
		eye: all.subarray(last, last + 4),
		sun: all.subarray(last + 4, last + 8),
		floor: all.subarray(last + 8, last + 12),
		window: all.subarray(last + 12, last + 24),
		sunView: new Float64Array(MOST * 6),
	};
}

type SceneData = ReturnType<typeof createSceneData>;

const across = [0, 0, 0];
const above = [0, 0, 0];

function writeBlock({ foot, pose, sunIn, sunView }: SceneData, run: Run, sun: number[], i: number) {
	const { x, z, wayX, wayZ, height, angle, lift } = run;
	const size = height[i];
	const sin = Math.sin(angle[i]);
	const cos = Math.cos(angle[i]);
	const hinge = (angle[i] >= 0 ? 0.5 : -0.5) * THICK * size;
	foot[i * 4] = x[i];
	foot[i * 4 + 1] = z[i];
	foot[i * 4 + 2] = wayX[i];
	foot[i * 4 + 3] = wayZ[i];
	pose[i * 4] = sin;
	pose[i * 4 + 1] = cos;
	pose[i * 4 + 2] = hinge;
	pose[i * 4 + 3] = size;
	sunIn[i * 4 + 3] = lift[i];
	const along = hinge * (1 - cos) + 0.5 * size * sin;
	const middleX = x[i] + wayX[i] * along;
	const middleY = 0.5 * size * cos + hinge * sin + lift[i];
	const middleZ = z[i] + wayZ[i] * along;
	for (let k = 0; k < 3; k++) {
		const way = k === 0 ? sun : k === 1 ? across : above;
		const ahead = way[0] * wayX[i] + way[2] * wayZ[i];
		const inX = way[0] * wayZ[i] - way[2] * wayX[i];
		const inY = ahead * sin + way[1] * cos;
		const inZ = ahead * cos - way[1] * sin;
		if (k === 0) {
			sunIn[i * 4] = inX;
			sunIn[i * 4 + 1] = inY;
			sunIn[i * 4 + 2] = inZ;
		}
		sunView[i * 6 + k] = middleX * way[0] + middleY * way[1] + middleZ * way[2];
		sunView[i * 6 + 3 + k] = (Math.abs(inX) * BOX[0] + Math.abs(inY) * BOX[1] + Math.abs(inZ) * BOX[2]) * size;
	}
}

function canShade(sunView: Float64Array, i: number, other: number) {
	const a = i * 6;
	const b = other * 6;
	if (sunView[b] + sunView[b + 3] < sunView[a] - sunView[a + 3]) return false;
	for (let k = 1; k < 3; k++)
		if (Math.abs(sunView[a + k] - sunView[b + k]) > (sunView[a + 3 + k] + sunView[b + 3 + k]) * 1.02) return false;
	return true;
}

function findCasters({ casters, sunView }: SceneData, count: number, i: number) {
	let found = 0;
	for (let away = 1; away < count && found < CASTERS; away++)
		for (let side = -1; side <= 1 && found < CASTERS; side += 2) {
			const other = i + side * away;
			if (other >= 0 && other < count && canShade(sunView, i, other)) casters[i * 4 + found++] = other;
		}
	if (found < CASTERS) casters[i * 4 + found] = -1;
}

function writeLook(data: SceneData, look: Look, count: number) {
	data.inks.set(look.inks);
	data.bones.set(look.bones);
	data.sun.set(look.sun);
	data.sun[3] = look.softness;
	data.floor.set(look.floor);
	data.floor[3] = count;
}

function writePoses(data: SceneData, { sun, gloss }: Look, camera: Camera, run: Run) {
	const flat = Math.hypot(sun[0], sun[2]);
	across[0] = sun[2] / flat;
	across[2] = -sun[0] / flat;
	above[0] = (-sun[0] * sun[1]) / flat;
	above[1] = flat;
	above[2] = (-sun[2] * sun[1]) / flat;
	for (let i = 0; i < run.count; i++) writeBlock(data, run, sun, i);
	for (let i = 0; i < run.count; i++) findCasters(data, run.count, i);
	data.view.set(camera.matrix);
	data.eye.set(camera.eye);
	data.eye[3] = gloss;
}

function countSmall({ matrix }: Camera, { x, z, height, count }: Run, pixels: number) {
	let small = 0;
	while (small < count) {
		const away = matrix[3] * x[small] + matrix[11] * z[small] + matrix[15];
		if ((height[small] * matrix[5] * pixels) / away > SMALL_BLOCK * 2) break;
		small++;
	}
	return small;
}

function createTempo() {
	const box = { shown: 0, pixels: 0, drawn: 0 };
	const round = { last: 0, waits: TEMPO.from, frames: 0, time: 0 };
	const trial = { ...UNTRIED };

	const judgeFull = (frame: number) => {
		const before = trial.isProven ? frame : Math.min(trial.slow, frame);
		trial.slow = frame > TEMPO.slow ? frame : 0;
		trial.isProven &&= trial.slow > 0;
		if (before <= TEMPO.slow) return;
		const wanted = Math.max(box.shown * PIXELS.share, (box.drawn * TEMPO.good) / before);
		trial.most = Math.min(PIXELS.fewer, wanted);
		trial.enough = Math.max(TEMPO.slow, before * 0.9);
		trial.pixels = box.pixels;
		trial.slow = 0;
	};
	const judgeFewer = (frame: number) => {
		const helps = frame < trial.enough;
		const isSure = helps && trial.isProven;
		trial.isOver = !helps || isSure || ++trial.tries === TEMPO.tries;
		trial.isProven = helps;
		trial.enough = 0;
		if (!isSure) trial.most = PIXELS.most;
	};
	const pixelsFor = (isStill: boolean) => Math.min(box.pixels, isStill ? PIXELS.most : trial.most);

	return {
		isSharp: () => box.drawn === pixelsFor(true),
		shareOf({ width, height, bufferWidth, bufferHeight }: Metrics, isStill: boolean) {
			box.pixels = bufferWidth * bufferHeight;
			box.shown = Math.min(width * height, box.pixels);
			if (trial.pixels > 0 && box.pixels > trial.pixels * PIXELS.growth) Object.assign(trial, UNTRIED);
			const drawn = pixelsFor(isStill);
			if (drawn !== box.drawn) {
				round.waits = Math.max(round.waits, TEMPO.settles);
				round.frames = round.time = 0;
			}
			box.drawn = drawn;
			return Math.sqrt(drawn / box.pixels);
		},
		count(now: number, isStill: boolean) {
			const frame = now - round.last;
			const wasStill = round.last === 0;
			round.last = isStill ? 0 : now;
			if (trial.isOver || isStill || wasStill || frame > TEMPO.longest) return;
			round.waits -= frame;
			if (round.waits > 0) return;
			round.frames++;
			round.time += frame;
			if (round.time < (trial.isProven && !trial.enough ? TEMPO.again : TEMPO.round)) return;
			const mean = round.time / round.frames;
			round.frames = round.time = 0;
			if (trial.enough > 0) judgeFewer(mean);
			else judgeFull(mean);
		},
	};
}

function buildProgram(gl: WebGL2RenderingContext, sources: string[]) {
	const program = gl.createProgram() as WebGLProgram;
	sources.forEach((source, i) => {
		const shader = gl.createShader(i ? gl.FRAGMENT_SHADER : gl.VERTEX_SHADER) as WebGLShader;
		gl.shaderSource(shader, source);
		gl.compileShader(shader);
		gl.attachShader(program, shader);
	});
	gl.linkProgram(program);
	return program;
}

function explainFailure(gl: WebGL2RenderingContext, program: WebGLProgram) {
	const logs = (gl.getAttachedShaders(program) ?? []).map((shader) => gl.getShaderInfoLog(shader));
	console.warn("Topple:", gl.getProgramInfoLog(program), ...logs);
}

export type Engine = NonNullable<ReturnType<typeof createEngine>>;

export function createEngine(canvas: HTMLCanvasElement, metrics: Metrics) {
	let wanted = metrics;
	const tempo = createTempo();
	const share = tempo.shareOf(metrics, true);
	let width = (canvas.width = Math.round(metrics.bufferWidth * share));
	let height = (canvas.height = Math.round(metrics.bufferHeight * share));
	const gl = canvas.getContext("webgl2", {
		alpha: false,
		antialias: true,
		depth: true,
		stencil: false,
		powerPreference: "high-performance",
	});
	if (!gl) return null;
	if (!gl.getExtension("EXT_color_buffer_float") && !gl.getExtension("EXT_color_buffer_half_float")) return null;
	const parallel = gl.getExtension("KHR_parallel_shader_compile");
	const provoking = gl.getExtension("WEBGL_provoking_vertex");
	provoking?.provokingVertexWEBGL(provoking.FIRST_VERTEX_CONVENTION_WEBGL);

	const shadeProgram = buildProgram(gl, [SHADE_VERTEX, SHADE_FRAGMENT]);
	const nearProgram = buildProgram(gl, [NEAR_VERTEX, NEAR_FRAGMENT]);
	const blockProgram = buildProgram(gl, [BLOCK_VERTEX, BLOCK_FRAGMENT]);
	const floorProgram = buildProgram(gl, [FLOOR_VERTEX, FLOOR_FRAGMENT]);
	const programs = [shadeProgram, nearProgram, blockProgram, floorProgram];
	const fence = parallel ? null : gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
	if (fence) gl.flush();
	const isCompiled = () =>
		fence
			? gl.getSyncParameter(fence, gl.SYNC_STATUS) === gl.SIGNALED
			: programs.every((program) => !parallel || gl.getProgramParameter(program, parallel.COMPLETION_STATUS_KHR));

	const large = createMesh(gl, [3, 5, 0], 2);
	const small = createMesh(gl, [2, 4, 0], 1);
	const shadeMap = createTarget(gl);
	const nearMap = createTarget(gl);
	const grain = createGrain(gl);
	const data = createSceneData();
	const sceneBuffer = gl.createBuffer();
	gl.bindBuffer(gl.UNIFORM_BUFFER, sceneBuffer);
	gl.bufferData(gl.UNIFORM_BUFFER, data.all.byteLength, gl.DYNAMIC_DRAW);
	gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, sceneBuffer);

	let state: "compiling" | "ready" | "failed" = "compiling";
	let first: WebGLUniformLocation | null = null;
	let warm = 0;
	let lastLook: Look | null = null;

	const sizeMaps = () => {
		gl.bindTexture(gl.TEXTURE_2D, shadeMap.texture);
		gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG8, width, height, 0, gl.RG, gl.UNSIGNED_BYTE, null);
		gl.bindTexture(gl.TEXTURE_2D, nearMap.texture);
		const nearWidth = Math.ceil(width / 4);
		const nearHeight = Math.ceil(height / 4);
		gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, nearWidth, nearHeight, 0, gl.RGBA, gl.HALF_FLOAT, null);
	};
	sizeMaps();

	const fit = (isStill: boolean) => {
		const share = tempo.shareOf(wanted, isStill);
		const wide = Math.round(wanted.bufferWidth * share);
		const high = Math.round(wanted.bufferHeight * share);
		if (width === wide && height === high) return;
		width = canvas.width = wide;
		height = canvas.height = high;
		sizeMaps();
	};

	const passes = [
		({ count }: Run) => {
			gl.disable(gl.DEPTH_TEST);
			gl.enable(gl.BLEND);
			gl.blendFunc(gl.ZERO, gl.SRC_COLOR);
			gl.bindFramebuffer(gl.FRAMEBUFFER, shadeMap.buffer);
			gl.viewport(0, 0, width, height);
			gl.clearColor(1, 1, 1, 1);
			gl.clear(gl.COLOR_BUFFER_BIT);
			gl.useProgram(shadeProgram);
			gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
		},
		({ count }: Run) => {
			gl.blendFuncSeparate(gl.ONE, gl.ONE, gl.ZERO, gl.SRC_ALPHA);
			gl.bindFramebuffer(gl.FRAMEBUFFER, nearMap.buffer);
			gl.viewport(0, 0, Math.ceil(width / 4), Math.ceil(height / 4));
			gl.clearColor(0, 0, 0, 1);
			gl.clear(gl.COLOR_BUFFER_BIT);
			gl.useProgram(nearProgram);
			gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
			gl.disable(gl.BLEND);
		},
		(run: Run, camera: Camera) => {
			const smallCount = countSmall(camera, run, height);
			gl.enable(gl.DEPTH_TEST);
			gl.enable(gl.CULL_FACE);
			gl.frontFace(camera.mirrored ? gl.CW : gl.CCW);
			gl.depthFunc(gl.LEQUAL);
			gl.bindFramebuffer(gl.FRAMEBUFFER, null);
			gl.viewport(0, 0, width, height);
			gl.clear(gl.DEPTH_BUFFER_BIT);
			gl.activeTexture(gl.TEXTURE0);
			gl.bindTexture(gl.TEXTURE_2D, shadeMap.texture);
			gl.useProgram(blockProgram);
			gl.uniform1i(first, 0);
			gl.bindVertexArray(small.array);
			gl.drawElementsInstanced(gl.TRIANGLES, small.corners, gl.UNSIGNED_SHORT, 0, smallCount);
			gl.uniform1i(first, smallCount);
			gl.bindVertexArray(large.array);
			gl.drawElementsInstanced(gl.TRIANGLES, large.corners, gl.UNSIGNED_SHORT, 0, run.count - smallCount);
			gl.bindVertexArray(null);
			gl.disable(gl.CULL_FACE);
		},
		() => {
			gl.bindFramebuffer(gl.FRAMEBUFFER, null);
			gl.viewport(0, 0, width, height);
			gl.activeTexture(gl.TEXTURE2);
			gl.bindTexture(gl.TEXTURE_2D, grain);
			gl.activeTexture(gl.TEXTURE1);
			gl.bindTexture(gl.TEXTURE_2D, nearMap.texture);
			gl.activeTexture(gl.TEXTURE0);
			gl.bindTexture(gl.TEXTURE_2D, shadeMap.texture);
			gl.useProgram(floorProgram);
			gl.drawArrays(gl.TRIANGLES, 0, 3);
		},
	];

	const connect = () => {
		for (const program of programs)
			gl.uniformBlockBinding(program, gl.getUniformBlockIndex(program, "Scene"), 0);
		gl.useProgram(blockProgram);
		gl.uniform1i(gl.getUniformLocation(blockProgram, "uShade"), 0);
		first = gl.getUniformLocation(blockProgram, "uFirst");
		gl.useProgram(floorProgram);
		gl.uniform1i(gl.getUniformLocation(floorProgram, "uShade"), 0);
		gl.uniform1i(gl.getUniformLocation(floorProgram, "uNear"), 1);
		gl.uniform1i(gl.getUniformLocation(floorProgram, "uGrain"), 2);
	};

	return {
		gl,
		state() {
			if (state !== "compiling" || gl.isContextLost() || !isCompiled()) return state;
			const broken = programs.find((program) => !gl.getProgramParameter(program, gl.LINK_STATUS));
			if (broken && gl.isContextLost()) return state;
			if (broken) explainFailure(gl, broken);
			else connect();
			state = broken ? "failed" : "ready";
			return state;
		},
		isSharp: tempo.isSharp,
		resize(metrics: Metrics) {
			wanted = metrics;
		},
		draw(look: Look, panes: Float32Array | null, camera: Camera, run: Run, hasMoved: boolean, isStill: boolean) {
			tempo.count(performance.now(), !hasMoved);
			fit(isStill);
			if (look !== lastLook) writeLook(data, look, run.count);
			lastLook = look;
			data.window.set(panes ?? NO_WINDOW);
			writePoses(data, look, camera, run);
			gl.bufferSubData(gl.UNIFORM_BUFFER, 0, data.all);
			if (warm < passes.length) {
				passes[warm](run, camera);
				warm++;
				return false;
			}
			for (let k = 0; k < passes.length; k++) passes[k](run, camera);
			return true;
		},
		dispose() {
			gl.getExtension("WEBGL_lose_context")?.loseContext();
		},
	};
}
