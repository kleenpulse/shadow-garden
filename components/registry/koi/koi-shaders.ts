export const MOST_FISH = 14;
export const JOINTS = 16;
export const WAVES = 14;
export const RINGS = 28;
export const PELLETS = 16;
export const TILE = 1.5;
export const NET_CELLS = 192;
export const STONES = ["46.0, 0.55, 40.0", "24.0, 0.60, 80.0", "12.0, 0.45, 120.0"];
export const FLOOR_DEPTH = 0.46;
const CANOPY = 2.3;
const BED = 1.6;

const ROWS = {
	view: 1,
	roof: 1,
	water: 1,
	bed: 1,
	breath: 1,
	waves: WAVES,
	fish: MOST_FISH,
	rings: RINGS,
	pellets: PELLETS,
	spines: MOST_FISH * JOINTS,
};

export type Sheet = Record<keyof typeof ROWS, Float32Array<ArrayBuffer>> & { block: Float32Array<ArrayBuffer> };

export function createSheet() {
	const rows = Object.entries(ROWS);
	const block = new Float32Array(rows.reduce((sum, [, count]) => sum + count, 0) * 4);
	let next = 0;
	const parts = rows.map(([name, count]) => {
		const from = next;
		next += count * 4;
		return [name, block.subarray(from, next)];
	});
	return { ...Object.fromEntries(parts), block } as Sheet;
}

const POND = `layout(std140) uniform Pond {
${Object.entries(ROWS)
	.map(([name, count]) => `  vec4 ${name}${count > 1 ? `[${count}]` : ""};`)
	.join("\n")}
};`;

const HEAD = `#version 300 es
precision highp float;
precision highp sampler2DArray;
const vec3 SUN = vec3(-0.500, 0.620, 0.605);
${POND}`;

const FULL_VERTEX = `#version 300 es
out vec2 vUv;
void main() {
  vUv = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(vUv * 2.0 - 1.0, 0.0, 1.0);
}`;

const FULL = `${HEAD}
in vec2 vUv;
out vec4 o;`;

const CORNER = `vec2 corner() {
  return vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0;
}`;

const NOISE = `float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float noise(vec2 p, float period) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash(mod(i, period));
  float b = hash(mod(i + vec2(1.0, 0.0), period));
  float c = hash(mod(i + vec2(0.0, 1.0), period));
  float d = hash(mod(i + 1.0, period));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}`;

const SLOPES = `uniform sampler2D uSurface;
const mat2 ASKEW = mat2(0.92866, -0.37092, 0.37092, 0.92866);
const float BENDING = 0.25;
vec2 tileOf(vec2 w) {
  return ASKEW * w / ${TILE.toFixed(1)};
}
vec2 slopeAt(vec2 w) {
  return texture(uSurface, tileOf(w)).xy * ASKEW / ${TILE.toFixed(1)};
}`;

const TREE = `uniform sampler2D uFloor;
float canopyAt(vec2 w, float blurred) {
  return textureLod(uFloor, w / ${CANOPY.toFixed(1)} + vec2(0.20, 0.55), blurred).a;
}
float underTree(vec2 w) {
  return dot(w, roof.xy) - roof.z;
}`;

const LIGHT = `${SLOPES}
${TREE}
uniform sampler2D uSwell;
uniform sampler2D uNet;
float dawnAt(vec2 place) {
  float late = 0.45 * place.x + 0.55 * (1.0 - place.y);
  return 0.12 + 0.88 * smoothstep(0.62 * late, 0.62 * late + 0.38, view.w);
}
float netAt(vec2 w) {
  return texture(uNet, tileOf(w)).r;
}
vec3 through(vec3 light, float depth) {
  float clearest = max(1e-4, max(water.r, max(water.g, water.b)));
  vec3 left = exp(-(0.42 + 0.78 * (1.0 - water.rgb / clearest)) * depth * water.a);
  return light * left + water.rgb * 1.224 * (1.0 - left);
}
vec3 skyOn(vec2 w, vec2 slope, vec2 swell, float sun) {
  vec2 all = slope + swell;
  float outside = mix(1.0, smoothstep(-0.25, 0.7, underTree(w)), roof.w);
  float gap = mix(0.10, 0.42, outside);
  float open = 1.0 - smoothstep(gap - 0.12, gap + 0.16, canopyAt(w + all * 0.55 + 0.6, 2.0));
  vec3 normal = normalize(vec3(-all, 1.0));
  float glint = pow(max(dot(reflect(vec3(0.0, 0.0, -1.0), normal), normalize(vec3(-0.45, 0.60, 1.55))), 0.0), 260.0);
  float crest = max(dot(swell, vec2(-0.6, 0.8)), 0.0);
  return vec3(0.46, 0.68, 0.74) * (0.034 * open + 0.42 * crest) * (0.35 + 0.65 * outside) + vec3(1.0, 0.95, 0.86) * 0.9 * glint * sun;
}
vec4 develop(vec3 light) {
  light = mix(light, 1.0 - 0.45 * exp(-(light - 0.55) / 0.45), step(0.55, light));
  float dither = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5;
  return vec4(pow(max(light, 0.0), vec3(1.0 / 2.2)) + dither / 255.0, 1.0);
}`;

const SURFACE_FRAGMENT = `${FULL}
void main() {
  vec2 slope = vec2(0.0);
  vec3 bend = vec3(0.0);
  for (int i = 0; i < ${WAVES}; i++) {
    vec4 wave = waves[i];
    float at = 6.2831853 * dot(wave.xy, vUv) + wave.z;
    slope -= wave.w * 6.2831853 * wave.xy * sin(at);
    bend -= wave.w * 39.478418 * cos(at) * vec3(wave.x * wave.x, wave.y * wave.y, wave.x * wave.y);
  }
  bend *= breath.y;
  o = vec4(slope, (1.0 + bend.x) * (1.0 + bend.y) - bend.z * bend.z, 0.0);
}`;

const NET_VERTEX = `${HEAD}
uniform sampler2D uSurface;
out vec2 vFrom;
void main() {
  vFrom = vec2(gl_VertexID >> 1, gl_InstanceID + (gl_VertexID & 1)) / float(${NET_CELLS}) * 1.16 - 0.08;
  gl_Position = vec4((vFrom + textureLod(uSurface, vFrom, 0.0).xy * breath.y) * 2.0 - 1.0, 0.0, 1.0);
}`;

const NET_FRAGMENT = `${HEAD}
uniform sampler2D uSurface;
in vec2 vFrom;
out vec4 o;
void main() {
  float squeezed = texture(uSurface, vFrom).z;
  o = vec4(1.0 / sqrt(squeezed * squeezed + 0.01));
}`;

const SOFTEN_FRAGMENT = `${FULL}
uniform sampler2D uSharp;
void main() {
  vec2 texel = 1.0 / vec2(textureSize(uSharp, 0));
  float light = 0.0;
  for (int i = 0; i < 8; i++) {
    float turn = float(i) * 2.39996;
    light += texture(uSharp, vUv + texel * 2.3 * sqrt((float(i) + 0.5) / 8.0) * vec2(cos(turn), sin(turn))).r;
  }
  o = vec4(min(light / 8.0, 40.0));
}`;

const SPIN = `mat2 spin(float turn) {
  return mat2(cos(turn), -sin(turn), sin(turn), cos(turn));
}`;

const LEAF_BAKE = `${FULL}
${NOISE}
${SPIN}
float leaf(vec2 p) {
  float angle = abs(atan(p.x, p.y));
  float lobe = min(floor(angle / 0.70 + 0.5), 3.0);
  float turn = min(abs(angle - lobe * 0.70), 0.34);
  float tip = 1.0 - 0.055 * lobe - 0.050 * lobe * lobe;
  float edge = tip * 0.10005 / (sin(turn) + 0.30 * sin(0.34 - turn)) * (1.0 + 0.32 * sin(turn * 9.24));
  float stem = (1.0 - smoothstep(0.0, 0.05, abs(p.x))) * step(p.y, 0.0);
  return max(smoothstep(0.0, 0.14, edge - length(p)), stem);
}
float crownAt(vec2 uv) {
  uv *= 6.2831853;
  return 0.5 + 0.17 * (sin(uv.x * 2.0 + uv.y + 1.3) + sin(uv.y * 3.0 - uv.x + 4.1) + sin(uv.x * 3.0 - uv.y * 2.0 + 2.2));
}
void main() {
  float best = 0.0;
  for (int layer = 0; layer < 3; layer++) {
    vec2 turn = layer < 1 ? vec2(17.0, 8.0) : layer < 2 ? vec2(9.0, 20.0) : vec2(24.0, 3.0);
    mat2 grid = mat2(turn, -turn.y, turn.x);
    float cells = dot(turn, turn);
    vec2 p = grid * vUv;
    for (int k = 0; k < 9; k++) {
      vec2 at = floor(p) + vec2(k % 3, k / 3) - 1.0;
      vec2 cell = mod((at + 0.5) * grid, cells) + float(layer) * 31.0;
      vec2 middle = at + vec2(hash(cell + 7.0), hash(cell + 19.0));
      vec2 v = (p - middle) / (0.56 + 0.30 * hash(cell + 11.0));
      if (dot(v, v) > 1.0) continue;
      float rank = 0.10 + 0.55 * smoothstep(0.15, 0.85, crownAt(middle * grid / cells)) + 0.35 * hash(cell + 5.0);
      if (rank > best) best = max(best, rank * leaf(spin(2.6 * hash(cell + 3.0) - 0.5) * v));
    }
  }
  o = vec4(best);
}`;

const STONE_BAKE = `${FULL}
${NOISE}
${SPIN}
uniform int uStones;
const vec3 STONES[${STONES.length}] = vec3[](${STONES.map((stone) => `vec3(${stone})`).join(", ")});
void lay(inout vec3 ground, vec2 uv, float cells, float share, float salt) {
  vec2 p = uv * cells;
  for (int k = 0; k < 9; k++) {
    vec2 at = floor(p) + vec2(k % 3, k / 3) - 1.0;
    vec2 cell = mod(at, cells) + salt;
    float luck = hash(cell + 23.0);
    if (luck > share) continue;
    vec2 middle = at + 0.2 + 0.6 * vec2(hash(cell + 7.0), hash(cell + 19.0));
    float size = 0.20 + 0.28 * hash(cell + 11.0);
    vec2 v = p - middle;
    if (dot(v, v) > size * size * 2.9) continue;
    if (luck > share * smoothstep(0.30, 0.75, noise(middle / cells * 5.0 + salt, 5.0))) continue;
    float turn = hash(cell + 3.0) * 3.14;
    vec2 oval = vec2(1.0, 0.62 + 0.34 * hash(cell + 13.0)) * size;
    vec2 behind = spin(turn) * (v - vec2(0.135, -0.18) * size) / oval;
    v = spin(turn) * v / oval;
    float wobble = 1.0 + 0.10 * sin(atan(v.y, v.x) * 3.0 + turn * 7.0);
    float far = length(v) * wobble;
    ground *= 1.0 - 0.62 * (1.0 - smoothstep(0.70, 1.25, length(behind) * wobble));
    if (far > 1.0) continue;
    vec3 normal = normalize(vec3((v / oval) * spin(turn) * size * 0.85, sqrt(1.0 - far * far * 0.92)));
    float tone = hash(cell + 29.0);
    vec3 stone = hash(cell + 31.0) > 0.80 ? vec3(0.42, 0.27, 0.17) : mix(vec3(0.17, 0.18, 0.17), vec3(0.74, 0.66, 0.50), tone * sqrt(tone));
    stone *= (0.88 + 0.24 * noise(p * 9.0 + cell * 3.0, 4096.0)) * (0.42 + 0.95 * max(dot(normal, SUN), 0.0));
    ground = mix(ground, stone, 1.0 - smoothstep(0.90, 1.0, far));
  }
}
void main() {
  float mud = noise(vUv * 4.0, 4.0) * 0.5 + noise(vUv * 9.0, 9.0) * 0.3 + noise(vUv * 21.0, 21.0) * 0.2;
  float grain = noise(vUv * 260.0, 260.0) * 0.5 + hash(floor(vUv * 1024.0)) * 0.5;
  vec3 ground = mix(vec3(0.17, 0.19, 0.14), vec3(0.54, 0.48, 0.34), smoothstep(0.2, 0.8, mud)) * (0.84 + 0.32 * grain);
  for (int i = 0; i < uStones; i++) lay(ground, vUv, STONES[i].x, STONES[i].y, STONES[i].z);
  o = vec4(sqrt(clamp(ground * 0.62, 0.0, 1.0)), 0.0);
}`;

const COAT_BAKE = `${FULL}
${NOISE}
uniform float uRow;
uniform vec3 uPatches;
uniform float uSeed;
const float FAR = 4096.0;
float blotch(vec2 p) {
  return noise(p, FAR) * 0.60 + noise(p * 2.1 + 3.7, FAR) * 0.28 + noise(p * 4.3 + 9.1, FAR) * 0.12;
}
vec4 scaleAt(vec2 p) {
  for (int i = -1; i <= 1; i++) {
    float c = floor(p.x) + float(i);
    float shift = 0.5 * mod(c, 2.0);
    vec2 middle = vec2(c, floor(p.y - shift + 0.5) + shift);
    vec2 v = (p - middle) / vec2(1.36, 0.70);
    float far = length(v);
    if (far < 1.0) return vec4(middle, far, v.x);
  }
  return vec4(p, 0.5, 0.0);
}
void main() {
  float s = vUv.x;
  float a = vUv.y * 2.0 - 1.0;
  float kind = mod(uRow, 9.0);
  vec2 many = vec2(36.0, 8.0);
  vec4 plate = scaleAt(vec2(s, a) * many);
  float scaled = smoothstep(0.185, 0.235, s + 0.035 * a * a) * (1.0 - smoothstep(0.93, 0.985, s));
  vec2 place = mix(vec2(s, a), plate.xy / many, step(0.5, scaled));
  vec2 p = vec2(place.x * 3.4, place.y) + uRow * 17.3 + uSeed * 7.1 + 60.0;
  float gill = s - 0.176 - 0.040 * (1.0 - a * a);
  float big = blotch(p);
  float small = blotch(p * 1.9 + 40.0);
  float fine = noise(vec2(s * 90.0, a * 24.0) + uRow * 9.0, FAR);
  float patches = smoothstep(0.485, 0.515, big + 0.10 * sin(place.x * 16.0 + uRow * 2.0));
  patches *= smoothstep(0.035, 0.055, s) * (1.0 - smoothstep(0.90, 0.93, s));
  vec3 white = mix(vec3(0.92, 0.89, 0.82), vec3(0.80, 0.84, 0.86), smoothstep(0.35, 1.0, abs(a)));
  white = mix(white, vec3(0.94, 0.72, 0.62), 0.22 * exp(-400.0 * (s - 0.20) * (s - 0.20)) * smoothstep(0.3, 0.9, abs(a)));
  vec3 red = uPatches * (0.80 + 0.34 * small) * mix(vec3(1.0), vec3(0.86, 0.66, 0.60), smoothstep(0.52, 0.62, big));
  vec3 black = vec3(0.016, 0.018, 0.024);
  vec3 c = white;
  float net = 0.20;
  if (kind == 0.0 || kind == 4.0) {
    c = mix(white, red, patches);
  } else if (kind == 1.0) {
    c = mix(mix(white, red, patches), black, smoothstep(0.62, 0.64, small) * smoothstep(0.0, 0.006, gill));
  } else if (kind == 2.0) {
    c = vec3(0.92, 0.42, 0.045);
    net = 0.30;
  } else if (kind == 3.0) {
    c = mix(mix(black, red, smoothstep(0.50, 0.52, big)), white, smoothstep(0.57, 0.59, small));
  } else if (kind == 5.0) {
    c = mix(white, uPatches, 1.0 - smoothstep(0.90, 1.0, length(vec2(s - 0.118, a * 0.120) / vec2(0.050, 0.048))));
  } else if (kind == 6.0) {
    c = mix(vec3(0.14, 0.21, 0.30), vec3(0.42, 0.52, 0.60), smoothstep(-0.1, 0.5, 1.0 - abs(a)));
    c = mix(c, vec3(0.62, 0.20, 0.05), smoothstep(0.62, 0.95, abs(a) + 0.15 * big) * step(0.12, s));
    net = 0.52;
  } else if (kind == 7.0) {
    c = mix(white, red, smoothstep(0.42, 0.45, big));
  } else {
    c = vec3(0.84, 0.85, 0.83);
    net = 0.26;
  }
  float rim = smoothstep(0.55, 1.0, plate.z) * scaled;
  c *= (1.0 - net * rim) * (0.95 + 0.10 * fine);
  vec2 nostril = vec2(s - 0.034, abs(a) - 0.34) * vec2(1.0, 0.09);
  c *= 0.35 + 0.65 * smoothstep(0.0028, 0.0052, length(nostril));
  c *= 1.0 - 0.50 * (1.0 - smoothstep(0.002, 0.012, abs(gill))) * smoothstep(0.18, 0.62, abs(a));
  float dome = 1.0 - 0.75 * max(plate.z * plate.z - plate.w * plate.w, 0.0);
  float height = mix(0.5, 0.26 + 0.50 * smoothstep(-0.2, 1.0, plate.w) * dome + 0.06 * fine, scaled);
  height += (1.0 - scaled) * (0.22 * exp(-400.0 * (s - 0.13) * (s - 0.13)) * (1.0 - smoothstep(0.1, 0.55, abs(a))) - 0.26 * smoothstep(0.0, 0.014, gill) * smoothstep(0.1, 0.6, abs(a)));
  o = vec4(sqrt(c), height);
}`;

const SHADE_FRAGMENT = `${FULL}
${TREE}
void main() {
  vec2 w = vUv * view.xy;
  float needed = 1.4 * smoothstep(-0.06, 0.70, underTree(w)) - 0.2;
  float shade = 0.0;
  for (int i = 0; i < 24; i++) {
    float turn = float(i) * 2.39996;
    vec2 at = w + 0.015 * sqrt((float(i) + 0.5) / 24.0) * vec2(cos(turn), sin(turn));
    shade += smoothstep(needed - 0.045, needed + 0.045, canopyAt(at, 2.0)) / 24.0;
  }
  float gaps = sin(dot(w, vec2(2.1, 1.3)) + 3.10) + sin(dot(w, vec2(-1.3, 2.9)) + 0.75) + 0.7 * sin(dot(w, vec2(4.3, -2.6)) + 0.32);
  o = vec4(0.0, 0.0, 0.0, (1.0 - roof.w * shade) * (0.16 + 0.84 * smoothstep(-1.7, 1.2, gaps)));
}`;

const RING_VERTEX = `${HEAD}
${CORNER}
out vec2 vPlace;
out vec2 vRing;
void main() {
  vec4 ring = rings[gl_InstanceID];
  vPlace = corner() * (0.27 * ring.z + 0.16) * step(1e-4, ring.w);
  vRing = ring.zw;
  gl_Position = vec4((ring.xy + vPlace) / view.xy * 2.0 - 1.0, 0.0, 1.0);
}`;

const RING_FRAGMENT = `${HEAD}
in vec2 vPlace;
in vec2 vRing;
out vec4 o;
void main() {
  float r = length(vPlace) + 1e-5;
  float width = 0.030 + 0.022 * vRing.x;
  float x = r - 0.27 * vRing.x;
  float k = 6.2831853 / 0.052;
  float q = 1.0 / (width * width);
  float height = vRing.y * 0.0026 * exp(-1.05 * vRing.x) / sqrt(1.0 + 5.0 * r) * exp(-x * x * q);
  float slope = height * (-k * sin(k * x) - 2.0 * x * q * cos(k * x));
  float bend = height * ((4.0 * x * x * q * q - 2.0 * q - k * k) * cos(k * x) + 4.0 * x * q * k * sin(k * x));
  o = vec4(vPlace / r * slope, bend, 0.0);
}`;

const fishVertex = (isShadow: boolean) => `${HEAD}
${SLOPES}
layout(location = 0) in vec4 aPart;
out vec4 vPart;
out vec4 vFish;
out vec2 vPlace;
out vec4 vFrame;
out vec2 vShape;
out vec2 vGloss;
const int BODY = 0, PECTORAL = 1, PELVIC = 2, TAIL = 3, DORSAL = 4, BARBEL = 5, MOUTH = 6;
const float ROOTS[7] = float[7](0.0, 0.225, 0.53, 0.95, 0.33, 0.022, 0.0);
vec2 spineAt(int first, float s) {
  float x = clamp(s, 0.0, 1.0) * 15.0;
  int i = min(int(x), 14);
  return mix(spines[first + i].xy, spines[first + i + 1].xy, x - float(i));
}
vec3 halfWidth(vec3 s) {
  vec3 belly = 3.135 * pow(s, vec3(0.52)) * pow(1.0 - s, vec3(1.35));
  vec3 eye = (s - 0.074) / 0.016;
  return 0.104 * (belly + 0.17 * smoothstep(0.62, 1.0, s) + 0.05 * exp(-eye * eye));
}
void main() {
  vec4 self = fish[gl_InstanceID];
  int first = int(self.z + 0.5) * ${JOINTS};
  float size = self.x;
  float stout = size * (0.94 + 0.14 * fract(self.z * 0.618));
  float s = aPart.x;
  float v = aPart.y;
  float side = aPart.w;
  int part = int(aPart.z + 0.5);
  float root = ROOTS[part] + s * (part == BODY ? 1.0 : part == DORSAL ? 0.37 : 0.0);
  float x = root * 15.0;
  int i = min(int(x), 14);
  float f = x - float(i);
  vec4 a = spines[first + max(i - 1, 0)];
  vec4 b = spines[first + i];
  vec4 c = spines[first + i + 1];
  vec4 d = spines[first + min(i + 2, 15)];
  vec4 slope = c - a;
  vec4 bend = 2.0 * a - 5.0 * b + 4.0 * c - d;
  vec4 twist = 3.0 * b - a - 3.0 * c + d;
  vec4 joint = b + 0.5 * f * (slope + f * (bend + f * twist));
  vec2 ahead = -normalize((slope + f * (2.0 * bend + 3.0 * f * twist)).xy);
  vec2 left = vec2(-ahead.y, ahead.x);
  vec3 wide = halfWidth(clamp(root + vec3(-0.012, 0.0, 0.012), 0.0, 1.0));
  float girth = wide.y * stout;
  float spread = joint.w;
  vec2 p = joint.xy;
  vShape = vec2(0.0);
  if (part == BODY) {
    p += left * v * girth;
    vShape.x = (wide.z - wide.x) / 0.024;
  } else if (part == PECTORAL || part == PELVIC) {
    float reach = (part == PECTORAL ? 0.195 : 0.105) * size;
    float row = 0.16 * sin(breath.x + self.z * 1.7 + side * 0.6);
    float open = (part == PECTORAL ? 0.42 + 0.72 * spread : 0.30 + 0.35 * spread) + row * spread;
    vec2 along = normalize(-ahead * cos(open) + left * side * sin(open));
    vec2 across = vec2(-along.y, along.x) * side;
    float fan = mix(0.15, 0.40 + 0.26 * spread, pow(s, 0.8)) * reach * (1.0 - 0.24 * s * s * s);
    float rounded = 1.0 - 0.13 * v * v - 0.24 * v * v * v * v + 0.10 * v;
    p += left * side * girth * 0.80 + along * s * reach * rounded + across * v * fan;
    p -= ahead * s * s * reach * 0.30 * (v * 0.5 + 0.5);
  } else if (part == TAIL) {
    vShape.y = joint.z;
    float curl = -0.5 * joint.z * s;
    vec2 along = -ahead * cos(curl) - left * sin(curl);
    float fork = 1.0 - 0.46 * (1.0 - abs(v)) * s;
    float fan = (0.017 + 0.112 * pow(s, 0.9) * (0.30 + 0.70 * abs(joint.z))) * size;
    p += along * s * 0.265 * size * fork + vec2(-along.y, along.x) * v * fan;
  } else if (part == DORSAL) {
    vec2 before = spineAt(first, root - 0.12) - joint.xy;
    vec2 after = joint.xy - spineAt(first, root + 0.12);
    float bow = (before.x * after.y - before.y * after.x) / (0.0144 * size * size);
    float lean = clamp((mod(self.z, 2.0) - 0.5) * 0.9 + 0.55 * bow + 0.30 * joint.z, -1.0, 1.0);
    float tall = 0.096 * size * smoothstep(0.0, 0.12, s) * (1.0 - 0.62 * s) * (1.0 - smoothstep(0.86, 1.0, s));
    float up = v * 0.5 + 0.5;
    p += (left * lean * tall - ahead * (0.35 + 0.5 * up) * tall) * up;
    vShape.y = lean;
  } else if (part == MOUTH) {
    float gape = (0.016 + 0.018 * joint.w) * stout;
    p += ahead * ((1.0 - 2.0 * s) * gape * 0.86 + (0.013 * joint.w - 0.013) * size) + left * v * gape;
    vShape.y = joint.w;
  } else {
    float reach = 0.040 * size;
    float thick = 0.0046 * size * (1.0 - 0.6 * s);
    float drawn = max(thick, 1.1 * view.z);
    vShape.x = thick / drawn;
    vec2 along = normalize(left * side * (0.85 + 0.15 * sin(breath.x + side)) + ahead * (0.75 - 1.1 * s));
    p += left * side * girth * 0.55 + along * s * reach + vec2(-along.y, along.x) * v * drawn;
  }
  float under = ${FLOOR_DEPTH} - self.y;
  ${isShadow ? "p += vec2(0.34, -0.46) * under;" : ""}
  p -= slopeAt(p) * ${isShadow ? FLOOR_DEPTH.toFixed(2) : "(self.y + 0.05)"} * BENDING * 2.2;
  vPart = aPart;
  vPlace = p;
  vFish = self;
  vFrame = vec4(left, ahead);
  float kind = mod(self.z, 9.0);
  vGloss = kind == 2.0 || kind == 8.0 ? vec2(0.80, 1.0) : kind == 6.0 ? vec2(0.40, 0.3) : vec2(0.20, 0.0);
  gl_Position = vec4(p / view.xy * 2.0 - 1.0, 0.0, 1.0);
}`;

const FISH_FRAGMENT = `${HEAD}
${LIGHT}
in vec4 vPart;
in vec4 vFish;
in vec2 vPlace;
in vec4 vFrame;
in vec2 vShape;
in vec2 vGloss;
out vec4 o;
uniform sampler2DArray uCoat;
const vec3 SUNLIGHT = vec3(1.62, 1.44, 1.18);
const vec3 SKYLIGHT = vec3(0.17, 0.24, 0.26);
vec4 coatAt(vec2 place) {
  return texture(uCoat, vec3(place, vFish.z));
}
void main() {
  float s = vPart.x;
  float v = vPart.y;
  float part = vPart.z;
  float edge = 1.0 - smoothstep(1.0 - 1.6 * fwidth(v), 1.0, abs(v));
  vec2 screen = vPlace / view.xy;
  vec2 slope = slopeAt(vPlace);
  vec4 swell = texture(uSwell, screen);
  float net = netAt(vPlace + 0.19);
  float open = swell.w * dawnAt(screen);
  float sun = open * mix(0.82, 0.50 + 0.50 * net, bed.a) * clamp(1.0 - swell.z * 0.06, 0.5, 2.0);
  float sky = mix(1.0, 0.42 + 0.58 * smoothstep(-0.1, 0.5, underTree(vPlace)), roof.w);
  vec2 toSun = vec2(-dot(SUN.xy, vFrame.zw), dot(SUN.xy, vFrame.xy));
  vec3 light;
  float cover;
  if (part < 0.5) {
    vec2 skin = vec2(s, 0.5 + 0.318 * asin(clamp(v, -1.0, 1.0)));
    vec4 coat = coatAt(skin);
    vec3 base = coat.rgb * coat.rgb;
    float up = sqrt(max(1.0 - v * v, 0.0));
    float relief = coat.a - coatAt(skin + toSun * vec2(0.0085, 0.034)).a;
    vec3 normal = normalize(vec3(vFrame.xy * v + vFrame.zw * clamp(vShape.x, -0.6, 2.4) * (0.35 + 0.65 * up), up * 0.95 + 0.06));
    float facing = max(dot(normal, SUN) + relief * mix(0.50, 0.75, vGloss.y) * up, 0.0);
    float shine = pow(max(dot(normal, normalize(SUN + vec3(0.0, 0.0, 1.0))) + relief * 0.10, 0.0), mix(16.0, 30.0, vGloss.y));
    light = base * (SKYLIGHT * sky * (0.35 + 0.65 * normal.z) * (1.0 + relief) + SUNLIGHT * facing * sun);
    light += mix(vec3(0.95, 0.98, 1.0), base * 2.2, vGloss.y) * shine * vGloss.x * (0.75 + 1.2 * max(relief, 0.0)) * (0.10 + 0.90 * sun);
    light *= mix(vec3(1.0), 0.26 + 0.14 * water.rgb / max(1e-4, max(water.r, max(water.g, water.b))), smoothstep(0.56, 1.0, abs(v)));
    light *= 1.0 - 0.20 * exp(-v * v / 0.003025) * smoothstep(0.30, 0.36, s) * (1.0 - smoothstep(0.66, 0.74, s));
    vec2 eye = vec2(s - 0.074, (abs(v) - 0.90) * 0.060);
    light = mix(light, vec3(0.006), 1.0 - smoothstep(0.0062, 0.0084, length(eye)));
    light += 0.55 * (1.0 - smoothstep(0.0004, 0.0022, length(eye - vec2(-0.0026, -0.0022)))) * sun;
    cover = edge * smoothstep(0.0, 1.5 * fwidth(s), s) * (1.0 - smoothstep(0.945, 0.998, s));
  } else {
    float root = part < 1.5 ? 0.24 : part < 2.5 ? 0.55 : part < 3.5 ? 0.95 : part < 4.5 ? mix(0.33, 0.70, s) : 0.015;
    vec3 base = coatAt(vec2(root, 0.5)).rgb;
    base *= base;
    float pale = part < 2.5 ? 0.35 + 0.45 * s : part < 3.5 ? 0.55 * smoothstep(0.10, 0.60, s) : part < 4.5 ? 0.25 + 0.45 * (v * 0.5 + 0.5) : 0.1;
    vec3 skin = mix(base, vec3(0.86, 0.87, 0.83), pale);
    float rays = part < 3.5 ? v * 19.0 : s * 34.0 + v * 2.0;
    float forked = mix(sin(rays * 2.0), sin(rays * 4.0), smoothstep(0.45, 0.80, s) * step(part, 3.5));
    float dim = (0.5 - 0.5 * forked) / (1.0 + 6.0 * fwidth(rays) * fwidth(rays));
    light = skin * (SKYLIGHT * 1.2 * sky + SUNLIGHT * 0.55 * sun) * (1.0 - 0.16 * dim);
    if (part < 2.5) cover = mix(0.78, 0.30, sqrt(s)) * (1.0 - 0.34 * dim) * (1.0 - smoothstep(0.72, 1.0, s)) * (1.0 - smoothstep(0.80, 1.0, abs(v)));
    else if (part < 3.5) cover = mix(1.0, 0.62, smoothstep(0.05, 0.70, s)) * (1.0 - 0.28 * s * dim) * (1.0 - smoothstep(0.72, 1.0, s)) * mix(0.72, 1.0, abs(vShape.y)) * mix(edge, 1.0 - smoothstep(0.84, 1.0, abs(v)), s);
    else if (part < 4.5) cover = mix(0.72, 0.34, v * 0.5 + 0.5) * (1.0 - 0.42 * dim) * smoothstep(-1.0, -1.0 + 1.5 * fwidth(v), v) * (1.0 - smoothstep(0.62, 1.0, v)) * smoothstep(0.0, 0.05, s) * (1.0 - smoothstep(0.90, 1.0, s));
    else if (part < 5.5) cover = vShape.x * (1.0 - v * v) * (1.0 - smoothstep(0.5, 1.0, s));
    else {
      vec2 at = vec2(1.0 - 2.0 * s, v);
      float far = length(at);
      float lip = smoothstep(0.44, 0.74, far - 0.06 * at.x);
      float bright = 0.95 + 0.30 * dot(at, toSun * vec2(-1.0, 1.0));
      light = mix(vec3(0.050, 0.018, 0.016) * (0.4 + far), mix(light, vec3(0.74, 0.40, 0.32) * (0.10 + sun), 0.40) * bright, lip);
      cover = (1.0 - smoothstep(mix(1.0 - 1.6 * fwidth(far), 0.55, 1.0 - smoothstep(-0.5, 0.1, at.x)), 1.0, far)) * smoothstep(0.02, 0.35, vShape.y);
    }
  }
  cover *= vFish.w;
  light = through(light, vFish.y) + skyOn(vPlace, slope, swell.xy, open);
  o = vec4(develop(light).rgb * cover, cover);
}`;

const SHADOW_FRAGMENT = `${HEAD}
in vec4 vPart;
in vec4 vFish;
out vec4 o;
void main() {
  float v = abs(vPart.y);
  float s = vPart.x;
  float dark = 0.0;
  if (vPart.z < 0.5) dark = 0.95 * (1.0 - smoothstep(0.35, 1.0, v)) * smoothstep(0.0, 0.05, s);
  else if (vPart.z < 2.5) dark = 0.30 * (1.0 - smoothstep(0.5, 1.0, v)) * (1.0 - smoothstep(0.6, 1.0, s));
  else if (vPart.z < 3.5) dark = 0.62 * (1.0 - smoothstep(0.2, 1.0, v)) * (1.0 - smoothstep(0.5, 1.0, s));
  o = vec4(dark * vFish.w);
}`;

const BLUR_FRAGMENT = `${FULL}
uniform sampler2D uSharp;
uniform vec2 uStep;
void main() {
  float s = texture(uSharp, vUv).r * 0.227;
  s += (texture(uSharp, vUv + uStep * 1.385).r + texture(uSharp, vUv - uStep * 1.385).r) * 0.3162;
  s += (texture(uSharp, vUv + uStep * 3.231).r + texture(uSharp, vUv - uStep * 3.231).r) * 0.0703;
  o = vec4(s);
}`;

const POND_FRAGMENT = `${FULL}
${LIGHT}
uniform sampler2D uShadow;
void main() {
  vec2 w = vUv * view.xy;
  vec3 swell = texture(uSwell, vUv).xyz;
  vec2 slope = slopeAt(w);
  vec2 all = slope + swell.xy;
  vec2 seen = w + all * ${FLOOR_DEPTH.toFixed(2)} * BENDING;
  vec3 ground = texture(uFloor, seen / ${BED.toFixed(1)}).rgb;
  ground *= ground * 1.55 * bed.rgb;
  float shadow = texture(uShadow, seen / view.xy).r;
  float net = max(1.0 + (netAt(seen) - 1.0) * bed.a, 0.12) * clamp(1.0 - swell.z * 0.10, 0.35, 2.6);
  vec2 above = (w + all * 0.62) / view.xy;
  float sun = texture(uSwell, above).w * dawnAt(above);
  vec3 light = ground * (vec3(0.26, 0.36, 0.40) * (0.74 + 0.26 * sun) + vec3(1.42, 1.16, 0.88) * net * (1.0 - shadow * 0.94) * sun);
  light *= 1.0 - 0.34 * shadow;
  light = through(light, ${FLOOR_DEPTH.toFixed(2)}) * (0.58 + 0.42 * sun);
  o = develop(light + skyOn(w, slope, swell.xy, sun));
}`;

const PELLET_VERTEX = `${HEAD}
${CORNER}
out vec2 vPlace;
void main() {
  vec4 pellet = pellets[gl_InstanceID];
  vPlace = corner() * 1.5;
  float size = 0.0105 * smoothstep(0.0, 0.06, pellet.z) * pellet.w;
  gl_Position = vec4((pellet.xy + vPlace * size) / view.xy * 2.0 - 1.0, 0.0, 1.0);
}`;

const PELLET_FRAGMENT = `${HEAD}
in vec2 vPlace;
out vec4 o;
void main() {
  float d = length(vPlace);
  float w = fwidth(d);
  float inside = 1.0 - smoothstep(1.0 - w, 1.0 + w, d);
  float dome = sqrt(max(1.0 - d * d, 0.0));
  vec3 crumb = vec3(0.50, 0.31, 0.17) * (0.45 + 0.55 * dome) + 0.22 * (1.0 - smoothstep(0.0, 0.5, length(vPlace - vec2(-0.35, 0.42))));
  float wet = 0.16 * (1.0 - smoothstep(1.0, 1.5, d)) * (1.0 - inside);
  o = vec4(crumb * inside + vec3(0.80, 0.92, 0.92) * wet, inside + wet * 0.6);
}`;

export const SHADERS = {
	surface: [FULL_VERTEX, SURFACE_FRAGMENT],
	net: [NET_VERTEX, NET_FRAGMENT],
	soften: [FULL_VERTEX, SOFTEN_FRAGMENT],
	stoneBake: [FULL_VERTEX, STONE_BAKE],
	leafBake: [FULL_VERTEX, LEAF_BAKE],
	coatBake: [FULL_VERTEX, COAT_BAKE],
	shade: [FULL_VERTEX, SHADE_FRAGMENT],
	ring: [RING_VERTEX, RING_FRAGMENT],
	shadow: [fishVertex(true), SHADOW_FRAGMENT],
	blur: [FULL_VERTEX, BLUR_FRAGMENT],
	pond: [FULL_VERTEX, POND_FRAGMENT],
	fish: [fishVertex(false), FISH_FRAGMENT],
	pellet: [PELLET_VERTEX, PELLET_FRAGMENT],
} as const;

export type ProgramName = keyof typeof SHADERS;
