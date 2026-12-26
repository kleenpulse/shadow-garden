export const SHARDS_MOST = 192;
export const TILES_ACROSS = 8;
export const TILES_DOWN = 6;
export const TILE = 96;
export const BEAM_ACROSS = 60;
export const BEAM_DOWN = 104;
export const BANDS = 10;
export const PHANTOM_SCALE = 0.6;
export const FOCAL = 3.35;
export const BLUR = 0.015;
export const WIDEST_EDGE = 0.024;
export const RING_ROLL = -0.098;

const TILE_SOFTNESS = 1.5 / (TILE / 2);
const BEAM_WIDE = 0.66;
const BEAM_TALL = 1.42;
const MAP_SIZE = 2.9;
const RAINBOW = Array.from({ length: BANDS }, (_, band) =>
	[-0.7, 0, 0.7].map((middle) => Math.max(1 - (((band / (BANDS - 1)) * 2 - 1 - middle) / 0.62) ** 2, 0)),
);
const RAINBOW_SUM = [0, 1, 2].map((part) => RAINBOW.reduce((sum, light) => sum + light[part], 0));

const HEAD = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
layout(std140) uniform Stage {
	mat4 uStone[3];
	vec4 uStoneMiddle[3];
	vec4 uPhantomMiddle[3];
	mat4 uChip[2];
	vec4 uChipMiddle[2];
	mat4 uLights;
	vec4 uLightSize;
	vec4 uLightPower;
	mat4 uTurn;
	vec3 uSeen; float uFire;
	vec3 uMirrored; float uTwo;
	vec3 uEye; float uFloor;
	vec3 uUp; float uAspect;
	vec3 uForward; float uPixel;
	vec3 uLampDir; float uHeight;
	vec3 uBeam; float uFocus;
	vec3 uAcross; float uCast;
	vec3 uAlong; float uShown;
	vec3 uLamp; float uUnfold;
	vec3 uWarm; float uMapX;
	vec3 uCold; float uMapZ;
	vec3 uRoom; float uInside;
	vec3 uSmoke; float uGrain;
	vec3 uHeart; float uBelt;
	vec3 uHeartAt; float uTumble;
	vec2 uShift; float uRadius; float uSpread;
	float uHelix; float uAlone; float uSurge; float uLean;
	vec4 uWarmBox;
};
const float INDEX = 1.544;
const float FOCAL = ${FOCAL};
const float MAP_SIZE = ${MAP_SIZE};
const vec2 RING_ROLL = vec2(${Math.cos(RING_ROLL)}, ${Math.sin(RING_ROLL)});
vec3 finite(vec3 light) { return min(vec3(64.0), max(vec3(0.0), light)); }
vec3 tone(vec3 light) {
	light += 0.02 * max(light.r, max(light.g, light.b));
	return 1.0 - exp(-1.5 * light) + 0.012 * max(light - 2.0, 0.0);
}
vec3 untone(vec3 shown) { return -log(1.0 - min(shown, 0.98)) / 1.5; }
float paleness() { return dot(tone(uRoom), vec3(0.2126, 0.7152, 0.0722)); }
`;

const SCREEN = `${HEAD}
out vec2 vUv;
void main() {
	vUv = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
	gl_Position = vec4(vUv * 2.0 - 1.0, 0.0, 1.0);
}`;

const LENS = `
vec4 project(vec3 world) {
	vec3 from = world - uEye;
	float depth = dot(from, uForward);
	return vec4(from.x * FOCAL / uAspect + uShift.x * depth, dot(from, uUp) * FOCAL + uShift.y * depth, 0.0, depth);
}
vec3 rayAt(vec2 screen) {
	return uForward + vec3((screen.x - uShift.x) * uAspect / FOCAL, 0.0, 0.0) + uUp * (screen.y - uShift.y) / FOCAL;
}
float haze(float depth) {
	return ${BLUR} * max(uFocus - depth, 0.12 * (depth - uFocus)) / depth;
}`;

const SPHERE = `
vec3 fromSquare(vec2 at) {
	vec3 dir = vec3(at.x, 1.0 - abs(at.x) - abs(at.y), at.y);
	float under = max(-dir.y, 0.0);
	dir.x += dir.x >= 0.0 ? -under : under;
	dir.z += dir.z >= 0.0 ? -under : under;
	return normalize(dir);
}
vec2 toSquare(vec3 dir) {
	dir /= abs(dir.x) + abs(dir.y) + abs(dir.z);
	vec2 at = dir.y >= 0.0 ? dir.xz : (1.0 - abs(dir.zx)) * vec2(dir.x >= 0.0 ? 1.0 : -1.0, dir.z >= 0.0 ? 1.0 : -1.0);
	return at * 0.5 + 0.5;
}`;

const BACKDROP = `
float backlight(vec3 dir) {
	return 0.0016 * exp(-dir.x * dir.x * 10.0 - (dir.y + 0.1) * (dir.y + 0.1) * 12.0) * step(dir.z, 0.0);
}`;

const NOISE = `
vec3 hash(vec2 at, vec2 period) {
	vec3 q = vec3(mod(at, period), period.y);
	q = fract(q * vec3(0.1031, 0.1030, 0.0973));
	q += dot(q, q.yxz + 33.33);
	return fract((q.xxy + q.yzz) * q.zyx);
}
float noise(vec2 at, vec2 period) {
	vec2 cell = floor(at);
	vec2 f = at - cell;
	f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
	return mix(
		mix(hash(cell, period).x, hash(cell + vec2(1.0, 0.0), period).x, f.x),
		mix(hash(cell + vec2(0.0, 1.0), period).x, hash(cell + 1.0, period).x, f.x), f.y);
}
float cloud(vec2 at, vec2 period) {
	float sum = 0.0;
	float gain = 0.5;
	for (int i = 0; i < 5; i++) {
		sum += gain * noise(at * period + float(i) * 7.3, period);
		period *= 2.0;
		gain *= 0.5;
	}
	return sum;
}`;

const SLABS = `
float least(vec4 v) { return min(min(v.x, v.y), min(v.z, v.w)); }
float most(vec4 v) { return max(max(v.x, v.y), max(v.z, v.w)); }
vec4 along(mat4 slabs, vec3 dir) { return slabs[0] * dir.x + slabs[1] * dir.y + slabs[2] * dir.z; }
vec3 facing(mat4 slabs, vec4 pick) { return normalize(vec3(dot(slabs[0], pick), dot(slabs[1], pick), dot(slabs[2], pick))); }
float fresnel(float straight) {
	float m = 1.0 - clamp(straight, 0.0, 1.0);
	float m2 = m * m;
	return 0.0458 + 0.9542 * m2 * m2 * m;
}
float keptInside(float slope) { return mix(1.0, fresnel(slope), smoothstep(0.0, 0.3, slope)); }`;

const ENTER = `
struct Hit { float reach; float gap; float name; vec3 normal; };
void enterSlabs(mat4 slabs, vec4 middle, vec3 from, vec3 way, float name, inout vec4 first, inout vec4 second, inout vec4 exit, inout Hit hit) {
	vec4 rate = along(slabs, way);
	vec4 per = 1.0 / rate;
	vec4 center = (middle - along(slabs, from)) * per;
	vec4 wide = slabs[3] * abs(per);
	vec4 far = center + wide;
	float soonest = least(far);
	if (soonest < exit.w) exit = vec4(facing(slabs, vec4(equal(far, vec4(soonest))) * sign(rate)), soonest);
	vec4 t = center - wide;
	second = max(second, min(first, t));
	first = max(first, t);
	float best = most(t);
	if (best > hit.reach) {
		vec4 pick = vec4(equal(t, vec4(best))) * sign(rate);
		hit.reach = best;
		hit.normal = -facing(slabs, pick);
		hit.name = name - dot(pick, vec4(1.0, 2.0, 3.0, 4.0));
	}
}
Hit enterStone(vec3 from, vec3 way, out vec4 exit) {
	Hit hit = Hit(-1e3, 0.0, 0.0, vec3(0.0, 1.0, 0.0));
	vec4 first = vec4(-1e3);
	vec4 second = vec4(-1e3);
	exit = vec4(0.0, 1.0, 0.0, 1e3);
	for (int k = 0; k <= int(uTwo); k++) enterSlabs(uStone[k], uStoneMiddle[k], from, way, 5.0 + 9.0 * float(k), first, second, exit, hit);
	hit.gap = hit.reach - most(mix(first, second, equal(first, vec4(hit.reach))));
	return hit;
}
float fromOutline(Hit hit, vec4 exit, vec3 way) {
	vec3 slope = exit.xyz * exit.w / dot(exit.xyz, way) - hit.normal * hit.reach / dot(hit.normal, way);
	slope -= way * dot(slope, way);
	return (exit.w - hit.reach) / (uPixel * max(length(slope), 1e-4));
}`;

const LEAVE = `
void leaveSlabs(mat4 slabs, vec4 middle, vec3 at, vec3 dir, float name, inout vec4 first, inout vec4 second, inout Hit hit) {
	vec4 rate = along(slabs, dir);
	vec4 per = 1.0 / rate;
	vec4 t = (middle - along(slabs, at)) * per + slabs[3] * abs(per);
	second = min(second, max(first, t));
	first = min(first, t);
	float best = least(t);
	if (best < hit.reach) {
		vec4 pick = vec4(equal(t, vec4(best))) * sign(rate);
		hit.reach = best;
		hit.normal = facing(slabs, pick);
		hit.name = name + dot(pick, vec4(1.0, 2.0, 3.0, 4.0));
	}
}
Hit nextWall(vec3 at, vec3 dir) {
	Hit hit = Hit(1e3, 0.0, 0.0, vec3(0.0));
	vec4 first = vec4(1e3);
	vec4 second = vec4(1e3);
	for (int k = 0; k <= int(uTwo); k++) leaveSlabs(uStone[k], uStoneMiddle[k], at, dir, 5.0 + 9.0 * float(k), first, second, hit);
	hit.gap = least(mix(first, second, equal(first, vec4(hit.reach)))) - hit.reach;
	hit.reach = max(hit.reach, 0.0);
	return hit;
}`;

const BEND = `
struct Bend { vec3 dir; vec3 split; float kept; };
Bend bendIn(vec3 way, vec3 normal) {
	float eta = 1.0 / INDEX;
	float etaSplit = -uFire * eta * eta;
	float straight = max(-dot(way, normal), 0.02);
	float slope = sqrt(1.0 - eta * eta * (1.0 - straight * straight));
	float slopeSplit = etaSplit * straight + eta * etaSplit * (1.0 - straight * straight) / slope;
	return Bend(eta * way + (eta * straight - slope) * normal, etaSplit * way + slopeSplit * normal, fresnel(straight));
}
Bend bendOut(vec3 dir, vec3 split, vec3 normal) {
	float straight = dot(dir, normal);
	float open = 1.0 - INDEX * INDEX * (1.0 - straight * straight);
	float slope = sqrt(max(open, 1e-6));
	float turned = dot(split, normal);
	float slopeSplit = clamp((INDEX * INDEX * straight * turned - INDEX * uFire * (1.0 - straight * straight)) / slope, -0.3, 0.3);
	return Bend(INDEX * dir + (slope - INDEX * straight) * normal, uFire * dir + INDEX * split + (slopeSplit - uFire * straight - INDEX * turned) * normal, open > 0.0 ? keptInside(slope) : 1.0);
}`;

const LIGHTS = `
uniform sampler2D uStudio;
${SPHERE}
vec3 boxes(vec3 dir, float blur) {
	vec4 seen = textureLod(uStudio, toSquare(vec3(dir.x, abs(dir.y), dir.z)), blur);
	return uWarm * seen.x + uCold * (seen.y + seen.z * 1.6) + uRoom * seen.w;
}`;

const SOFTLY = `
vec4 softly(sampler2D from, vec2 at, vec2 reach, float blur) {
	vec4 sum = textureLod(from, at, blur) * 0.16;
	vec2 spoke = vec2(1.0, 0.0);
	for (int i = 0; i < 6; i++) {
		vec2 between = vec2(spoke.x * 0.866 - spoke.y * 0.5, spoke.y * 0.866 + spoke.x * 0.5);
		sum += textureLod(from, at + spoke * reach * 0.48, blur) * 0.09 + textureLod(from, at + between * reach, blur) * 0.05;
		spoke = vec2(spoke.x * 0.5 - spoke.y * 0.866, spoke.y * 0.5 + spoke.x * 0.866);
	}
	return sum;
}`;

const FLOOR = `
uniform sampler2D uCaustics;
vec2 onTable(vec3 at) { return (at.xz - vec2(uMapX, uMapZ)) / MAP_SIZE; }
vec3 floorLight(vec3 at, vec4 thrown) {
	vec2 spot = onTable(at);
	thrown *= 1.0 - smoothstep(0.75, 1.0, max(abs(spot.x), abs(spot.y)));
	return uLamp * exp(-dot(spot, spot) * 2.2) * smoothstep(-2.2, -1.2, at.x) * (0.28 * (1.0 - 0.9 * thrown.a) + (10.0 - 9.5 * paleness()) * thrown.rgb) + uHeart * 0.03 / (1.0 + 2.0 * dot(at.xz, at.xz));
}
vec3 floorTint() { return uRoom * 0.8 + 0.035; }
float gloss(float down) {
	float m = 1.0 + down;
	return 0.1 + 0.9 * m * m * m * m * m;
}`;

const STUDIO = `${HEAD}
in vec2 vUv;
out vec4 color;
${SPHERE}
${BACKDROP}
vec3 toward(float turn, float rise) {
	return vec3(sin(turn) * cos(rise), sin(rise), cos(turn) * cos(rise));
}
float softbox(vec3 dir, vec3 to, vec2 reach, float soft, float core) {
	vec3 side = normalize(cross(vec3(0.0, 1.0, 0.0), to));
	vec3 rise = cross(to, side);
	float depth = dot(dir, to);
	vec2 at = vec2(dot(dir, side), dot(dir, rise)) / max(depth, 1e-3);
	vec2 over = abs(at) - reach;
	float edge = length(max(over, 0.0)) + min(max(over.x, over.y), 0.0);
	vec2 part = at / reach;
	return depth > 0.0 ? smoothstep(-soft, soft, -edge) / (1.0 + core * dot(part, part)) : 0.0;
}
void main() {
	vec3 dir = fromSquare(vUv * 2.0 - 1.0);
	float warm = 2.2 * softbox(dir, uWarmBox.xyz, vec2(0.25, 0.19), 0.012, 14.0) + 0.013 * softbox(dir, uWarmBox.xyz, vec2(0.7, 0.6), 0.3, 4.0);
	float cold = 1.9 * softbox(dir, toward(1.35, 0.25), vec2(0.24, 0.8), 0.015, 10.0) + 0.6 * softbox(dir, toward(2.5, 0.85), vec2(0.4, 0.2), 0.015, 3.0);
	cold += backlight(dir);
	float strip = softbox(dir, toward(-1.75, 0.3), vec2(0.05, 0.9), 0.015, 2.0) + 0.7 * softbox(dir, toward(-0.35, 0.2), vec2(0.03, 0.5), 0.012, 2.0);
	float room = 0.18 + 0.72 * smoothstep(-0.5, 0.4, -dir.z) * (1.0 - 0.5 * smoothstep(0.2, 1.0, dir.y));
	color = vec4(warm, cold, strip, room);
}`;

const VEIL = `${HEAD}
in vec2 vUv;
out vec4 color;
${NOISE}
struct Speck { float cover; float turn; float depth; };
Speck nearestSpeck(vec2 at, vec2 period) {
	vec2 cell = floor(at * period);
	Speck best = Speck(0.0, 0.0, -1e3);
	for (int i = 0; i < 9; i++) {
		vec2 near = cell + vec2(float(i % 3) - 1.0, float(i / 3) - 1.0);
		vec3 seed = hash(near, period);
		float size = 0.02 + 0.65 * pow(max(seed.z * 1.6 - 0.6, 0.0), 3.0);
		float away = length(at * period - near - seed.xy);
		if (size - away > best.depth) best = Speck(1.0 - smoothstep(size * 0.4, size, away), fract(seed.x * 17.0 + seed.y * 5.0), size - away);
	}
	best.depth /= period.x;
	return best;
}
void main() {
	float torn = cloud(vUv + (cloud(vUv, vec2(3.0)) - 0.5) * 0.45, vec2(4.0));
	Speck coarse = nearestSpeck(vUv, vec2(40.0));
	Speck fine = nearestSpeck(vUv + 0.13, vec2(96.0));
	color = vec4(max(coarse.cover, fine.cover * 0.6), coarse.depth > -0.008 ? coarse.turn : fine.turn, cloud(vUv, vec2(3.0, 48.0)), torn);
}`;

const FOIL = `${HEAD}
in vec2 vUv;
out vec4 color;
${NOISE}
float feather(vec2 at) {
	float sum = 0.0;
	float gain = 0.01;
	vec2 period = vec2(3.0, 14.0);
	for (int i = 0; i < 4; i++) {
		sum += gain * noise(at * period + float(i) * 3.7, period);
		period *= 2.0;
		gain *= 0.5;
	}
	return sum;
}
void main() {
	vec2 bent = vUv + vec2(0.0, 0.22) * (cloud(vUv, vec2(2.0)) - 0.5);
	vec2 texel = vec2(1.0 / 512.0, 0.0);
	vec2 slope = (vec2(feather(bent + texel.xy), feather(bent + texel.yx)) - feather(bent)) * 512.0;
	slope += 0.5 * (vec2(noise(vUv * 5.0, vec2(5.0)), noise(vUv * 5.0 + 1.7, vec2(5.0))) - 0.5);
	color = vec4(clamp(slope + 0.5, 0.0, 1.0), noise(vUv * 7.0 + 2.3, vec2(7.0)), cloud(vUv + 0.6, vec2(5.0)));
}`;

const HULL = `${HEAD}
layout(location = 0) in vec3 aAt;
uniform vec4 uDraw;
out vec3 vAt;
${LENS}
void main() {
	vAt = aAt * 1.03;
	vec3 world = mat3(uTurn) * vAt;
	world.y = uDraw.y < 0.0 ? 2.0 * uFloor - world.y : world.y;
	gl_Position = project(world);
}`;

const STONE = `${HEAD}
in vec3 vAt;
uniform vec4 uDraw;
uniform sampler2D uVeil;
out vec4 color;
${SLABS}
${ENTER}
${LEAVE}
${BEND}
${LIGHTS}
${FLOOR}
vec3 spectrum(float at) {
	vec3 x = clamp((at - vec3(-0.62, 0.0, 0.62)) * 0.66 + 0.5, 0.0, 1.0);
	return x * x * (3.0 - 2.0 * x);
}
vec3 lamps(vec3 dir, vec3 split) {
	vec4 near = along(uLights, dir);
	vec4 pick = vec4(equal(near, vec4(most(near))));
	vec3 off = dir - facing(uLights, pick);
	float size = dot(uLightSize, pick);
	float apart = dot(off, off);
	float wide = dot(split, split) + 1e-7;
	float mid = -dot(off, split) / wide;
	float left = size * size - apart + mid * mid * wide;
	float reach = sqrt(max(left, 0.0) / wide);
	vec3 seen = (spectrum(mid + reach) - spectrum(mid - reach)) * smoothstep(0.0, size * size * 0.3, left) * (0.4 + 0.6 * max(left, 0.0) / (size * size));
	return mix(uLamp, uCold * 0.11, pick.z) * dot(uLightPower, pick) * (seen + 0.004 * exp(-apart * 12.0));
}
vec3 around(vec3 at, vec3 dir, vec3 split, float pins) {
	mat3 turn = mat3(uTurn);
	vec3 world = turn * dir;
	bool down = world.y < 0.0;
	vec3 light = lamps(world, turn * split) * pins + boxes(world, 0.0) * (down ? gloss(world.y) : 1.0);
	if (down) {
		vec3 from = turn * at;
		vec3 spot = from + world * (uFloor - from.y) / min(world.y, -0.02);
		light += floorLight(spot, textureLod(uCaustics, onTable(spot) * 0.5 + 0.5, 1.5)) * floorTint();
	}
	return light;
}
vec3 growth(vec3 at, vec3 normal, float speck) {
	float upright = 1.0 - smoothstep(0.05, 0.35, abs(normal.y));
	vec4 grain = textureLod(uVeil, vec2(at.x * 0.1 + normal.x * 0.37, at.y * 1.3), log2(max(speck * 1300.0, 1.0)));
	float line = (grain.b - 0.5) * smoothstep(0.42, 0.62, grain.a);
	vec3 side = normalize(vec3(normal.z, 0.0, -normal.x));
	vec3 rise = cross(normal, side);
	vec2 spot = vec2(dot(at, side), dot(at, rise) * (1.0 - upright) - 0.42 * (1.0 - upright)) + 0.16 * sin(normal.xz * 9.0);
	vec3 slope = vec3(spot.y, 0.866 * spot.x - 0.5 * spot.y, -0.866 * spot.x - 0.5 * spot.y);
	vec2 hill = slope.x > max(slope.y, slope.z) ? vec2(0.0, 1.0) : slope.y > slope.z ? vec2(0.866, -0.5) : vec2(-0.866, -0.5);
	vec2 tilt = spot * 0.14 + hill * 0.008 * (1.0 - upright);
	return side * tilt.x + rise * (tilt.y + line * 0.12 * upright);
}
vec4 trace(vec3 from, vec3 way, float inward, out float chord) {
	vec4 exit;
	Hit hit = enterStone(from, way, exit);
	chord = exit.w - hit.reach;
	bool flipped = uDraw.y < 0.0;
	float pixel = uPixel * (flipped ? 4.0 : 1.0);
	float pins = flipped ? 0.03 : inward;
	int bounces = flipped ? 3 : 5;
	vec3 at = from + way * hit.reach;
	float path = hit.name;
	float gap = hit.gap;

	vec3 grown = growth(at, hit.normal, pixel * hit.reach) * clamp(-3.0 * dot(way, hit.normal), 0.0, 1.0);
	Bend bend = bendIn(way, normalize(hit.normal + 0.3 * grown));
	vec3 dir = bend.dir;
	vec3 split = bend.split;
	float share = bend.kept;
	vec3 through = vec3(1.0);
	vec3 light = vec3(0.0);
	if (flipped) {
		vec3 off = cross(uHeartAt - at, dir);
		light = uHeart * uShown * 0.12 / (1.0 + 60.0 * dot(off, off));
	}
	bend.dir = reflect(way, normalize(hit.normal + grown));
	bend.split = vec3(0.0);
	for (int i = 0; i <= bounces; i++) {
		if (share > 0.002) light += through * share * around(at, bend.dir, bend.split, pins);
		through *= 1.0 - share;
		if (i == bounces || through.g < 0.02) break;
		hit = nextWall(at, dir);
		at += dir * hit.reach;
		path = mod(path * 28.0 + hit.name, 509.0);
		gap = min(gap, hit.gap);
		through *= exp(-uSmoke * hit.reach) * (i == 1 ? inward : 1.0);
		bend = bendOut(dir, split, hit.normal);
		share = 1.0 - bend.kept;
		dir = reflect(dir, hit.normal);
		split = reflect(split, hit.normal);
	}
	float near = clamp(12.6 + 2.9 * log2(gap / uPixel + 1e-9), 1.0, 31.0);
	return vec4(light, unpackHalf2x16(15360u + uint(path + 0.5) * 32u + uint(near)).x);
}
vec3 tamed(vec3 light) {
	float over = max(max(light.r, max(light.g, light.b)) - 1.5, 0.0);
	return light / (1.0 + 0.4 * over) + 0.008 * over;
}
void main() {
	bool flipped = uDraw.y < 0.0;
	vec3 from = flipped ? uMirrored : uSeen;
	vec3 to = vAt - from;
	vec3 way = normalize(to);
	vec4 exit;
	Hit hit = enterStone(from, way, exit);
	float chord = 0.0;
	float inside = fromOutline(hit, exit, way) * (flipped ? 0.25 : 1.0);
	if (inside <= -0.5) discard;
	vec3 right = dFdx(to);
	vec3 up = dFdy(to);
	vec2 deeper = vec2(dFdx(inside), dFdy(inside));
	int rays = flipped || inside > 2.5 ? 1 : 4;
	vec2 nudge = rays > 1 ? vec2(0.125, 0.375) : vec2(0.0);
	vec4 sum = vec4(0.0);
	float path = 1.0;
	for (int i = 0; i < rays; i++) {
		float inward = smoothstep(0.5, 3.5, inside + dot(deeper, nudge));
		vec4 seen = trace(from, normalize(to + right * nudge.x + up * nudge.y), inward, chord);
		sum += vec4(tamed(finite(seen.rgb)), 1.0) * step(0.0, chord);
		path = rays > 1 ? 1.0 : seen.a;
		nudge = vec2(-nudge.y, nudge.x);
	}
	float cover = sum.a > 0.0 ? clamp(inside + 0.5, 0.0, 1.0) : 0.0;
	sum.rgb /= max(sum.a, 1.0);
	color = flipped ? vec4(sum.rgb * cover, cover) : vec4(sum.rgb, cover < 1.0 ? cover : path);
}`;

const INSIDE = `${HEAD}
in vec3 vAt;
uniform vec4 uDraw;
uniform sampler2D uVeil;
uniform sampler2D uFoil;
out vec4 color;
${SLABS}
${ENTER}
${LIGHTS}
const vec4 SHEET[3] = vec4[3](vec4(0.62, 0.17, 0.766, 0.05), vec4(-0.69, 0.46, 0.559, -0.12), vec4(0.62, 0.52, 0.587, -0.42));
const vec3 SIDE[3] = vec3[3](vec3(0.777, 0.0, -0.629), vec3(0.63, 0.0, 0.777), vec3(0.687, 0.0, -0.726));
const vec4 SEAT[3] = vec4[3](vec4(0.13, 0.31, 0.06, -0.3), vec4(0.61, 0.07, -0.1, 0.25), vec4(0.37, 0.83, 0.0, 0.0));
struct Leg { float reach; vec3 normal; vec2 near; vec2 far; };
void passSlabs(mat4 slabs, vec4 middle, vec4 inner, vec3 at, vec3 dir, inout Leg leg) {
	vec4 rate = along(slabs, dir);
	vec4 per = 1.0 / rate;
	vec4 here = along(slabs, at);
	vec4 wide = slabs[3] * abs(per);
	vec4 t = (middle - here) * per + wide;
	float best = least(t);
	if (best < leg.reach) {
		leg.reach = best;
		leg.normal = facing(slabs, vec4(equal(t, vec4(best))) * sign(rate));
	}
	vec4 center = (inner - here) * per;
	vec4 start = center - wide * ${PHANTOM_SCALE};
	vec4 end = center + wide * ${PHANTOM_SCALE};
	float near = most(start);
	float far = least(end);
	if (near > leg.near.x) leg.near = vec2(near, dot(abs(rate), vec4(equal(start, vec4(near)))));
	if (far < leg.far.x) leg.far = vec2(far, dot(abs(rate), vec4(equal(end, vec4(far)))));
}
float warmth(vec3 p) {
	vec3 off = p - uHeartAt;
	return 0.05 / (0.05 + dot(off, off));
}
vec3 ember(vec3 at, vec3 dir, float reach) {
	vec3 to = uHeartAt - at;
	float mid = dot(to, dir);
	float off = sqrt(max(dot(to, to) - mid * mid, 0.0) + 5e-3);
	return uHeart * uLamp * 0.006 * (atan(mid / off) + atan((reach - mid) / off)) * exp(-4.5 * off) / off;
}
float dust(vec3 p, float rate, float speck) {
	float mip = log2(max(speck * 450.0 / max(rate, 0.15), 1.0));
	vec4 seen = textureLod(uVeil, vec2(p.x + p.z * 0.8, p.y * 1.25 + p.z * 0.4) * 1.1, mip);
	return (0.05 + warmth(p)) * smoothstep(0.3, 0.7, seen.a) * (0.3 + seen.r) * 0.05 * smoothstep(0.02, 0.2, rate) / (0.2 + rate);
}
float phantom(Leg leg, vec3 at, vec3 dir, float speck) {
	float shell = 0.0;
	for (int k = 0; k < int(uTwo); k++) {
		vec2 wall = k == 0 ? leg.near : leg.far;
		if (wall.x > 0.0 && wall.x < leg.reach) shell += dust(at + dir * wall.x, wall.y, speck);
	}
	return shell * smoothstep(0.0, 2.5 * speck / leg.near.y + 2.5 * speck / leg.far.y, leg.far.x - leg.near.x) * uInside;
}
vec4 crack(vec3 plane, vec3 side, vec3 rise, vec4 seat, vec2 spot, vec3 p, vec3 dir, float mip) {
	vec4 seen = textureLod(uFoil, spot * 0.8 + seat.xy, mip);
	float room = 0.24 * uInside - length(spot - seat.zw) + (seen.a - 0.45) * 0.7;
	vec3 normal = normalize(plane + side * (seen.r - 0.5) + rise * (seen.g - 0.5));
	float straight = dot(dir, normal);
	float open = 1.0 - INDEX * INDEX * (1.0 - straight * straight);
	float mirror = smoothstep(0.0, 0.05, room) * fresnel(sqrt(0.5 * (open + sqrt(open * open + 0.012))));
	vec3 back = mat3(uTurn) * (dir - 2.0 * straight * normal);
	vec3 off = back - uLampDir;
	vec3 film = 0.8 + 0.3 * exp(-max(room, 0.0) * 8.0) * cos(6.2832 * (room * 9.0 + seen.b + vec3(0.0, 0.33, 0.67)));
	vec3 caught = boxes(back, 3.0) * 0.25 + uLamp * uLightPower.x * 0.05 * exp(-dot(off, off) * 10.0) + uHeart * warmth(p) * smoothstep(0.3, 0.8, seen.g);
	return vec4(mirror * film * caught, mirror);
}
vec4 veil(vec3 plane, vec3 side, vec3 rise, vec4 seat, vec2 spot, vec3 p, vec3 dir, float mip) {
	vec4 seen = textureLod(uVeil, spot * 0.8 + seat.xy, mip);
	float film = smoothstep(0.42, 0.68, seen.a) * uInside;
	float turn = seen.g * 6.2832;
	vec3 flake = normalize(plane + (side * cos(turn) + rise * sin(turn)) * 0.45);
	float flash = max(dot(reflect(dir, flake), uBeam), 0.0);
	flash *= flash; flash *= flash; flash *= flash;
	return vec4(film * (uLamp * (0.02 * seen.a + seen.r * (0.08 + 1.6 * flash * flash)) + uHeart * seen.r * 0.5 * warmth(p)), min(0.3 * film * seen.r, 0.9));
}
void main() {
	vec3 way = normalize(vAt - uSeen);
	vec4 exit;
	Hit hit = enterStone(uSeen, way, exit);
	float shown = uShown * smoothstep(0.0, 1.5, fromOutline(hit, exit, way));
	if (shown <= 0.0) discard;
	vec3 at = uSeen + way * hit.reach;
	vec3 dir = refract(way, hit.normal, 1.0 / INDEX);
	float traveled = hit.reach;
	float mirror = fresnel(-dot(way, hit.normal));
	vec3 shine = mirror * boxes(mat3(uTurn) * reflect(way, hit.normal), 0.0);
	vec3 light = vec3(0.0);
	vec3 through = vec3(1.0 - mirror);
	float clear = 1.0;
	for (int i = 0; i <= int(uTwo); i++) {
		Leg leg = Leg(1e3, vec3(0.0), vec2(-1e3, 1.0), vec2(1e3, 1.0));
		for (int k = 0; k <= int(uTwo); k++) passSlabs(uStone[k], uStoneMiddle[k], uPhantomMiddle[k], at, dir, leg);
		float speck = uPixel * traveled;
		vec3 faded = exp(-uSmoke * leg.reach);
		vec3 midway = through * sqrt(faded);
		light += midway * ember(at, dir, leg.reach);
		if (i < 2) {
			float shell = i == 0 ? phantom(leg, at, dir, speck) : 0.0;
			light += midway * shell * uHeart;
			float still = 1.0 - min(0.4 * shell, 0.5);
			for (int k = 0; k <= int(uTwo); k++) {
				vec4 plane = SHEET[k];
				float rate = dot(plane.xyz, dir);
				float t = (plane.w - dot(plane.xyz, at)) / rate;
				if (t < 0.0 || t > leg.reach) continue;
				vec3 p = at + dir * t;
				vec3 side = SIDE[k];
				vec3 rise = cross(plane.xyz, side);
				vec2 spot = vec2(dot(p, side), dot(p, rise));
				float mip = log2(max(speck * 520.0 / max(abs(rate), 0.15), 1.0));
				vec4 seen = k < 2 ? crack(plane.xyz, side, rise, SEAT[k], spot, p, dir, mip) : veil(plane.xyz, side, rise, SEAT[k], spot, p, dir, mip);
				light += midway * still * seen.rgb;
				still *= 1.0 - seen.a;
			}
			clear *= still;
			through *= still;
		}
		at += dir * leg.reach;
		traveled += leg.reach;
		through *= faded;
		float straight = dot(dir, leg.normal);
		through *= fresnel(sqrt(max(1.0 - INDEX * INDEX * (1.0 - straight * straight), 0.0)));
		if (through.g < 0.02) break;
		dir = reflect(dir, leg.normal);
	}
	color = vec4(finite(light + shine * (1.0 - clear)) * shown, mix(1.0, clear, shown));
}`;

const SETTLE = `${HEAD}
uniform sampler2D uGem;
uniform sampler2D uInner;
in vec3 vAt;
out vec4 color;
vec4 read(ivec2 at) {
	vec4 outer = texelFetch(uGem, at, 0);
	vec4 inner = texelFetch(uInner, at, 0);
	return vec4(tone(outer.rgb * inner.a + inner.rgb), outer.a);
}
uint pathOf(vec4 seen) { return packHalf2x16(vec2(seen.a, 0.0)) - 15360u; }
float closeness(uint mine, uint theirs) {
	float over = 1.0 + exp2((float(theirs & 31u) - float(mine & 31u)) / 2.9);
	return mine >> 5u == theirs >> 5u ? 0.0 : over * over;
}
void main() {
	ivec2 at = ivec2(gl_FragCoord.xy);
	vec4 here = read(at);
	if (here.a <= 0.0) discard;
	vec3 darkest = vec3(1e3);
	vec3 brightest = vec3(0.0);
	vec4 across = vec4(0.0);
	for (int i = 0; i < 9; i++) {
		ivec2 off = ivec2(i % 3, i / 3) - 1;
		vec4 there = i == 4 ? vec4(0.0) : read(at + off);
		if (there.a <= 0.0) continue;
		darkest = min(darkest, there.rgb);
		brightest = max(brightest, there.rgb);
		if (abs(off.x) + abs(off.y) == 1 && min(here.a, there.a) > 1.0) across += vec4(there.rgb, 1.0) * closeness(pathOf(here), pathOf(there));
	}
	here.rgb = clamp(here.rgb, darkest, brightest);
	float part = max(0.5 - inversesqrt(max(across.a, 1e-4)), 0.0);
	color = vec4(mix(here.rgb, across.rgb / max(across.a, 1e-4), part), 1.0) * min(here.a, 1.0);
}`;

const RIDGE = `${HEAD}
layout(location = 0) in vec3 aStart;
layout(location = 1) in vec3 aEnd;
layout(location = 2) in vec3 aOne;
layout(location = 3) in vec3 aTwo;
out vec3 vAt;
out vec3 vSpan;
flat out vec3 vAlong;
flat out vec3 vOne;
flat out vec3 vTwo;
${LENS}
void main() {
	mat3 turn = mat3(uTurn);
	vec3 start = turn * aStart;
	vec3 end = turn * aEnd;
	vOne = turn * aOne;
	vTwo = turn * aTwo;
	vAlong = normalize(end - start);
	bool shown = dot(vOne, uEye - start) > 0.0 || dot(vTwo, uEye - start) > 0.0;
	float which = float(gl_VertexID & 1);
	float side = float((gl_VertexID >> 1) & 1) * 2.0 - 1.0;
	vec4 a = project(start);
	vec4 b = project(end);
	vec2 view = vec2(uAspect, 1.0) * uHeight * 0.5;
	vec2 line = (b.xy / b.w - a.xy / a.w) * view;
	float span = max(length(line), 1e-3);
	line /= span;
	vec2 push = (vec2(-line.y, line.x) * side * 2.5 + line * (which * 2.0 - 1.0) * 1.5) * uGrain;
	vec4 at = which < 0.5 ? a : b;
	vAt = which < 0.5 ? start : end;
	vSpan = vec3(side * 2.5, which < 0.5 ? -1.5 : span / uGrain + 1.5, span / uGrain);
	gl_Position = shown ? vec4(at.xy + push / view * at.w, 0.0, at.w) : vec4(2.0, 2.0, 2.0, 1.0);
}`;

const RIDGE_INK = `${HEAD}
in vec3 vAt;
in vec3 vSpan;
flat in vec3 vAlong;
flat in vec3 vOne;
flat in vec3 vTwo;
uniform sampler2D uVeil;
out vec4 color;
vec3 toward(vec3 light) { return normalize(light * 2.2 - vAt); }
float caught(vec3 to, vec3 view, float wide) {
	vec3 mid = normalize(to + view);
	float off = dot(mid, vAlong);
	vec3 level = normalize(mid - vAlong * off);
	float both = dot(vOne, vTwo);
	float inside = smoothstep(both - 0.25, both + 0.05, min(dot(level, vOne), dot(level, vTwo)));
	return inside * exp(-off * off / (wide * wide));
}
void main() {
	vec3 view = normalize(uEye - vAt);
	vec3 light = uLamp * uLightPower.x * 0.05 * caught(toward(uLampDir), view, 0.09);
	light += uWarm * 0.05 * caught(toward(uWarmBox.xyz), view, 0.12);
	light += uCold * 0.06 * caught(toward(vec3(0.945, 0.247, 0.212)), view, 0.12);
	light += uCold * 0.08 * caught(toward(vec3(-0.94, 0.295, -0.17)), view, 0.07);
	float wear = textureLod(uVeil, vec2(vSpan.y * 0.006, vOne.x), 1.0).a;
	float profile = exp(-vSpan.x * vSpan.x * 1.4) * clamp(vSpan.y + 0.5, 0.0, 1.0) * clamp(vSpan.z - vSpan.y + 0.5, 0.0, 1.0);
	color = vec4(tone(light * smoothstep(0.3, 0.7, wear) * 1.4) * profile, 0.0);
}`;

const BEAM = `${HEAD}
out uvec4 spot;
${SLABS}
${ENTER}
${LEAVE}
${BEND}
vec3 landing(vec3 at, vec3 dir) {
	mat3 turn = mat3(uTurn);
	vec3 from = turn * at;
	vec3 way = turn * dir;
	return from + way * ((uFloor - from.y) / min(way.y, -1e-3));
}
void main() {
	bool second = gl_FragCoord.y > ${BEAM_DOWN}.0;
	vec2 cell = gl_FragCoord.xy - vec2(0.5, second ? ${BEAM_DOWN}.5 : 0.5);
	vec2 grid = cell / vec2(${BEAM_ACROSS - 1}.0, ${BEAM_DOWN - 1}.0) * 2.0 - 1.0;
	vec3 way = -uBeam;
	vec3 from = uBeam * 3.0 + uAcross * grid.x * ${BEAM_WIDE} + uAlong * grid.y * ${BEAM_TALL};
	vec4 exit;
	Hit hit = enterStone(from, way, exit);
	float chord = exit.w - hit.reach;
	vec4 landed = vec4(0.0);
	vec4 known = vec4(0.0, 0.0, 0.0, chord);
	vec3 at = from + way * hit.reach;
	Bend bend = bendIn(way, hit.normal);
	vec3 dir = bend.dir;
	vec3 split = bend.split;
	float light = 1.0 - bend.kept;
	float path = hit.name;
	float gap = min(hit.gap, chord);
	for (int i = 0; i < 2 * int(uTwo); i++) {
		if (chord <= 0.0) break;
		hit = nextWall(at, dir);
		at += dir * hit.reach;
		gap = min(gap, hit.gap);
		path = mod(path * 28.0 + hit.name, 997.0);
		bend = bendOut(dir, split, hit.normal);
		if (bend.kept < 1.0) {
			if ((mat3(uTurn) * bend.dir).y < -0.12) {
				landed.xy = landing(at, bend.dir).xz;
				landed.zw = landing(at, normalize(bend.dir + 0.65 * bend.split)).xz - landed.xy;
				known.xyz = vec3(light * (1.0 - bend.kept), path + 1.0, gap);
			}
			break;
		}
		dir = reflect(dir, hit.normal);
		split = reflect(split, hit.normal);
	}
	spot = floatBitsToUint(second ? known : landed);
}`;

const CAUSTIC = `${HEAD}
uniform highp usampler2D uSpots;
flat out vec4 vLight;
out vec3 vGap;
const vec3 RAINBOW[${BANDS}] = vec3[${BANDS}](${RAINBOW.map((light) => `vec3(${light.map((v, part) => (v / RAINBOW_SUM[part]).toFixed(4)).join(", ")})`).join(", ")});
const vec2 CELL = vec2(${BEAM_WIDE}, ${BEAM_TALL}) * 2.0 / vec2(${BEAM_ACROSS - 1}.0, ${BEAM_DOWN - 1}.0);
vec4 known(ivec2 at) { return uintBitsToFloat(texelFetch(uSpots, at + ivec2(0, ${BEAM_DOWN}), 0)); }
vec2 thrown(ivec2 at, float band) {
	vec4 landed = uintBitsToFloat(texelFetch(uSpots, at, 0));
	return landed.xy + landed.zw * (band * ${2 / (BANDS - 1)} - 1.0);
}
vec2 straight(ivec2 at) {
	vec2 beam = vec2(at) * CELL - vec2(${BEAM_WIDE}, ${BEAM_TALL});
	vec3 world = mat3(uTurn) * (uAcross * beam.x + uAlong * beam.y);
	return world.xz - uLampDir.xz * (world.y - uFloor) / uLampDir.y;
}
vec4 lean(ivec2 at, ivec2 along, vec2 here, vec4 mine, float band) {
	vec4 next = known(at + along);
	if (next.y == mine.y) return vec4(thrown(at + along, band) - here, next.z - mine.z, 0.5);
	next = known(at - along);
	return next.y == mine.y ? vec4(here - thrown(at - along, band), mine.z - next.z, 1.0) : vec4(0.0);
}
vec2 stretch(inout vec2 beside, inout vec2 above, vec2 drift) {
	bool sideways = abs(dot(beside, drift)) > abs(dot(above, drift));
	drift *= sign(dot(sideways ? beside : above, drift));
	if (sideways) beside += drift;
	else above += drift;
	return 0.5 * drift;
}
void main() {
	int cell = gl_VertexID / 4;
	ivec2 at = ivec2(cell % ${BEAM_ACROSS}, cell / ${BEAM_ACROSS});
	ivec2 corner = ivec2(gl_VertexID & 1, (gl_VertexID >> 1) & 1);
	int band = gl_InstanceID;
	vec4 mine = known(at);
	gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
	vLight = vec4(0.0, 0.0, 0.0, uCast);
	vGap = vec3(0.0);
	vec2 place;
	if (band == ${BANDS}) {
		at = min(at + corner, ivec2(${BEAM_ACROSS - 1}, ${BEAM_DOWN - 1}));
		place = straight(at);
		vGap.x = known(at).w;
	} else {
		if (mine.y < 0.5) return;
		vec2 here = thrown(at, float(band));
		vec4 beside = lean(at, ivec2(2 * corner.x - 1, 0), here, mine, float(band));
		vec4 above = lean(at, ivec2(0, 2 * corner.y - 1), here, mine, float(band));
		place = here + beside.xy * beside.w + above.xy * above.w;
		place += stretch(beside.xy, above.xy, 1.6 * (thrown(at, float(band) + 1.0) - here));
		float area = abs(beside.x * above.y - beside.y * above.x);
		vGap = vec3(mine.z + beside.z * beside.w + above.z * above.w, vec2(at) + (vec2(corner) * 2.0 - 1.0) * vec2(beside.w, above.w));
		vLight = vec4(RAINBOW[band] * uCast * mine.x * min(CELL.x * CELL.y / max(area, 1e-7), 24.0), 0.0);
	}
	gl_Position = vec4((place - vec2(uMapX, uMapZ)) / MAP_SIZE, 0.0, 1.0);
}`;

const CAUSTIC_INK = `${HEAD}
flat in vec4 vLight;
in vec3 vGap;
uniform sampler2D uVeil;
out vec4 color;
void main() {
	float cover = clamp(vGap.x / max(fwidth(vGap.x), 1e-6) + 0.5, 0.0, 1.0);
	float grown = textureLod(uVeil, vGap.yz * vec2(0.002, 0.011), 0.0).b;
	color = vec4(vLight.rgb * (0.25 + 1.3 * grown + 1.2 * exp(-max(vGap.x, 0.0) * 45.0)), vLight.a) * cover;
}`;

const GLOW = `${HEAD}
uniform sampler2D uHalf;
uniform sampler2D uGround;
in vec2 vUv;
out vec4 color;
${SOFTLY}
void main() {
	color = softly(uHalf, vUv, 5.8 / vec2(textureSize(uHalf, 0)), 0.0);
	color += textureLod(uGround, vUv, 0.0) * (1.0 - color.a);
	color = vec4(finite(color.rgb), clamp(color.a, 0.0, 1.0));
}`;

const GROUND = `${HEAD}
uniform sampler2D uMirror;
in vec2 vUv;
out vec4 color;
${LENS}
${BACKDROP}
${SOFTLY}
${FLOOR}
vec4 streaked(vec2 at, float reach) {
	float blur = log2(max(max(reach * 0.25, 0.009) * float(textureSize(uMirror, 0).y), 1.0));
	vec4 sum = vec4(0.0);
	float whole = 0.0;
	for (int i = -6; i <= 6; i++) {
		float share = float(i) / 6.0;
		float weight = exp(-3.0 * share * share);
		sum += weight * textureLod(uMirror, at + vec2(0.0, share * reach), blur);
		whole += weight;
	}
	return sum / whole;
}
void main() {
	vec3 way = rayAt(vUv * 2.0 - 1.0);
	vec3 dir = normalize(way);
	vec3 light = uRoom * 0.8 + uCold * backlight(dir);
	if (way.y < 0.0) {
		vec3 spot = uEye + way * (uFloor - uEye.y) / min(way.y, -1e-3);
		vec4 mirror = streaked(vUv, 0.006 + 0.075 * max(spot.z - 0.35, 0.0)) * smoothstep(0.3, 0.65, spot.z);
		vec4 thrown = softly(uCaustics, onTable(spot) * 0.5 + 0.5, vec2(0.0065), 1.0);
		vec3 seen = uRoom * (1.0 - mirror.a) + mirror.rgb * 0.9;
		vec3 table = uRoom * 0.5 + floorLight(spot, thrown) * floorTint() + seen * gloss(dir.y);
		light = mix(light, table, exp(-dot(spot.xz, spot.xz) * 0.022) * mix(0.4, 1.0, smoothstep(-3.5, -2.7, spot.z)));
	}
	color = vec4(tone(light), 1.0);
}`;

const CORNER = `
vec2 corner() { return vec2(float(gl_VertexID & 1), float((gl_VertexID >> 1) & 1)) * 2.0 - 1.0; }`;

const CROWD = `
layout(std140) uniform Crowd { mat4 uShards[${SHARDS_MOST}]; };
uniform vec4 uDraw;
struct Shard { vec3 at; mat3 turn; vec3 reach; };
Shard pickShard() {
	mat4 row = uShards[int(uDraw.x) + gl_InstanceID];
	return Shard(row[0].xyz, mat3(row[1].xyz, row[2].xyz, row[3].xyz), vec3(row[1].w, row[2].w, row[3].w) * row[0].w);
}
vec2 girth(Shard shard, vec3 eye, vec3 up, vec3 forward, float depth) {
	vec3 from = shard.at - eye;
	vec3 wide = vec3(1.0, 0.0, 0.0) - forward * from.x / depth;
	vec3 tall = up - forward * dot(from, up) / depth;
	return vec2(length(wide * shard.turn * shard.reach), length(tall * shard.turn * shard.reach)) * 1.08;
}
float tileReach(vec2 girth, float lens) { return 1.05 * max(girth.x, girth.y) + 1.4 * lens; }
${CORNER}
vec2 tileMiddle() { return vec2(float(gl_InstanceID % ${TILES_ACROSS}), float(gl_InstanceID / ${TILES_ACROSS})) + 0.5; }
float tileShare(float blurred) { return clamp(0.19 / blurred, 0.2, 1.0); }
vec4 tilePlace(float share) { return vec4((tileMiddle() + corner() * 0.5 * share) / vec2(${TILES_ACROSS / 2}.0, ${TILES_DOWN / 2}.0) - 1.0, 0.0, 1.0); }`;

const SHARD = `${HEAD}
out vec3 vWay;
flat out vec3 vFrom;
flat out vec3 vReach;
flat out mat3 vTurn;
flat out vec3 vPlace;
flat out vec4 vLook;
flat out vec3 vFire;
${LENS}
${CROWD}
vec3 rainbow(vec3 at) {
	vec2 lamp = normalize(uLampDir.xz);
	vec2 place = normalize(at.xz + 1e-4);
	float ahead = (place.x * lamp.y - place.y * lamp.x) / 0.32;
	vec3 off = ahead + vec3(0.45, 0.0, -0.45);
	vec3 part = max(1.0 - off * off, 0.0);
	return uLamp * part * part * step(0.0, dot(place, lamp)) * uSurge;
}
void main() {
	Shard shard = pickShard();
	bool flipped = uDraw.y < 0.0;
	bool soft = uDraw.z > 0.5;
	vec3 eye = vec3(uEye.x, flipped ? 2.0 * uFloor - uEye.y : uEye.y, uEye.z);
	vec3 up = vec3(0.0, uUp.y * uDraw.y, uUp.z);
	vec3 forward = vec3(0.0, uForward.y * uDraw.y, uForward.z);
	float depth = dot(shard.at - eye, forward);
	float lens = haze(depth) * depth;
	float pixel = uPixel * depth;
	vec2 reach = girth(shard, eye, up, forward, depth);
	float edge = clamp(lens, 0.75 * pixel, max(1.3 * pixel, ${WIDEST_EDGE} * max(shard.reach.x, shard.reach.y)));
	float share = tileShare(lens / tileReach(reach, lens));
	reach = soft ? vec2(tileReach(reach, lens)) : reach + edge;
	edge = soft ? reach.x * ${2.4 / TILE} / share : edge;
	vec3 at = shard.at + vec3(corner().x * reach.x, 0.0, 0.0) + up * corner().y * reach.y;
	vWay = (at - eye) * shard.turn / depth;
	vFrom = (eye - shard.at) * shard.turn;
	vReach = shard.reach;
	vTurn = shard.turn;
	vPlace = shard.at;
	float shade = 1.0 - 0.6 * smoothstep(0.2, 1.3, uFocus - depth);
	float spread = max(lens / (1.2 * pixel), 1.0);
	float edgeLight = max(min(1.3 * pixel / edge, 1.0) / (spread * spread), 0.08);
	vLook = vec4(edge / depth, depth > uFocus && !flipped ? 1.0 : 0.0, shade, edgeLight);
	vFire = rainbow(shard.at);
	at.y = flipped ? 2.0 * uFloor - at.y : at.y;
	gl_Position = soft ? tilePlace(share) : project(at);
}`;

const SHARD_INK = `${HEAD}
in vec3 vWay;
flat in vec3 vFrom;
flat in vec3 vReach;
flat in mat3 vTurn;
flat in vec3 vPlace;
flat in vec4 vLook;
flat in vec3 vFire;
uniform vec4 uDraw;
uniform sampler2D uGlow;
uniform sampler2D uGem;
out vec4 color;
${SLABS}
${LIGHTS}
${LENS}
${BACKDROP}
const float ENTERING = -1.0;
const float LEAVING = 1.0;
struct Wall { float reach; float name; vec4 plane; };
struct Pair { Wall one; Wall two; float gap; };
vec4 slopesFrom(vec3 base, mat4 slabs, vec4 per) {
	vec4 x = (slabs[0] * per - base.x) / vReach.x;
	vec4 y = (slabs[1] * per - base.y) / vReach.y;
	vec4 z = (slabs[2] * per - base.z) / vReach.z;
	return sqrt(max(x * x + y * y + z * z, 1e-8));
}
Pair wallsAt(vec3 from, vec3 go, float sense) {
	Pair pair = Pair(Wall(1e6, -1.0, vec4(0.0, 1.0, 0.0, 0.0)), Wall(1e6, -1.0, vec4(0.0, 1.0, 0.0, 0.0)), 1e6);
	vec3 base = vec3(0.0);
	for (int k = 0; k < 2 * int(uTwo); k++) {
		int part = k & 1;
		mat4 slabs = uChip[part];
		vec4 rate = along(slabs, go);
		vec4 per = 1.0 / rate;
		vec4 here = along(slabs, from) - uChipMiddle[part];
		vec4 names = vec4(0.0, 1.0, 2.0, 3.0) + 4.0 * float(part);
		vec4 reach = slabs[3] * abs(per) - sense * here * per;
		vec4 gap = mix((reach - pair.one.reach) / slopesFrom(base, slabs, per), vec4(1e6), equal(names, vec4(pair.one.name)));
		vec4 rank = k < 2 ? reach : gap;
		float best = least(rank);
		if (best < (k < 2 ? pair.one.reach : pair.gap)) {
			vec4 pick = vec4(equal(rank, vec4(best)));
			pick /= dot(pick, vec4(1.0));
			vec4 side = sense * sign(rate);
			Wall wall = Wall(dot(reach, pick), dot(names, pick), vec4(facing(slabs, pick * side), dot(slabs[3] - side * here, pick)));
			if (k < 2) {
				pair.one = wall;
				base = wall.plane.xyz / dot(wall.plane.xyz, go);
			} else {
				pair.two = wall;
				pair.gap = best;
			}
		}
	}
	pair.one.reach *= sense;
	pair.two.reach *= sense;
	return pair;
}
float swell(float at) {
	float x = clamp(at, 0.0, 1.0);
	return x * x * (3.0 - 2.0 * x);
}
vec4 rimOf(vec4 a, vec4 b, vec3 go, vec3 way) {
	vec3 slope = (a.w * b.xyz - b.w * a.xyz) / vReach;
	slope -= way * dot(slope, way);
	return vec4(slope, a.w * dot(b.xyz, go) - b.w * dot(a.xyz, go)) / max(length(slope), 1e-6);
}
vec4 nearer(vec4 a, vec4 b) { return a.w < b.w ? a : b; }
float reachOf(vec4 plane, vec3 go) { return plane.w / dot(plane.xyz, go); }
vec3 ridgeSlope(vec4 one, vec4 two, vec3 go) { return (two.xyz / dot(two.xyz, go) - one.xyz / dot(one.xyz, go)) / vReach; }
vec3 around(vec3 dir, float boxed) {
	vec3 world = vTurn * dir;
	vec3 off = world - uLampDir;
	vec3 light = uLamp * uLightPower.x * 0.4 * exp(-dot(off, off) * 340.0);
	light += boxes(world, 1.0) * vLook.z * boxed * mix(0.27, 1.0, smoothstep(-0.03, 0.03, world.y));
	float toStone = dot(world, normalize(-vPlace));
	light += uHeart * 0.3 * smoothstep(0.9, 1.0, toStone) + vFire * (0.02 + 5.0 * smoothstep(0.75, 1.0, toStone));
	float ahead = dot(world, uForward);
	if (uDraw.z > 0.5 && ahead > 0.3) {
		vec4 at = project(vPlace - world * dot(vPlace, uForward) / ahead);
		vec2 screen = at.xy / at.w * 0.5 + 0.5;
		vec2 inside = step(abs(screen - 0.5), vec2(0.5));
		light += untone(textureLod(uGlow, screen, 1.0).rgb) * inside.x * inside.y;
	} else light += uRoom * (0.25 + 0.6 * smoothstep(-0.3, 0.6, ahead)) + uCold * backlight(world);
	return light;
}
vec3 leaving(vec3 dir, vec4 plane) {
	vec3 normal = normalize(plane.xyz / vReach);
	float straight = dot(dir, normal);
	float open = 1.0 - INDEX * INDEX * (1.0 - straight * straight);
	float slope = sqrt(max(open, 0.0));
	bool gone = open > 0.0;
	return around(gone ? INDEX * dir + (slope - INDEX * straight) * normal : reflect(dir, normal), 0.07) * (gone ? 1.0 - keptInside(slope) : 0.85);
}
vec3 facet(vec3 spot, vec3 way, vec4 plane, float blur) {
	vec3 normal = normalize((plane.xyz + 0.25 * spot) / vReach);
	float mirror = fresnel(max(-dot(way, normal), 0.03));
	vec3 dir = refract(way, normal, 1.0 / INDEX);
	vec3 through = dir / vReach;
	Pair away = wallsAt(spot, through, LEAVING);
	vec3 slope = ridgeSlope(away.one.plane, away.two.plane, through);
	slope -= normal * dot(slope, way) / dot(normal, way);
	float part = swell(0.5 - 0.5 * (away.two.reach - away.one.reach) / (length(slope) * blur));
	vec3 light = mirror * around(reflect(way, normal), 0.6);
	for (int side = 0; side < int(uTwo); side++) {
		float share = side == 0 ? 1.0 - part : part;
		if (share > 0.004) light += (1.0 - mirror) * share * leaving(dir, side == 0 ? away.one.plane : away.two.plane);
	}
	return light;
}
vec3 glass(Pair into, vec3 from, vec3 go, vec3 way, vec4 rim, float ridge, float blur) {
	float edge = min(rim.w, blur);
	float covered = max(0.5 * (blur + edge), 1e-5);
	vec3 middle = go + rim.xyz * (covered - edge) / vReach;
	vec3 spot = from + middle * max(reachOf(into.one.plane, middle), reachOf(into.two.plane, middle));
	float inner = 0.5 + 0.5 * dot(normalize(ridgeSlope(into.two.plane, into.one.plane, go)), rim.xyz);
	float part = clamp((mix(edge, blur, inner) - ridge) / (2.0 * covered), 0.0, 1.0);
	vec3 light = vec3(0.0);
	for (int side = 0; side < int(uTwo); side++) {
		float share = side == 0 ? 1.0 - part : part;
		if (share > 0.004) light += share * facet(spot, way, side == 0 ? into.one.plane : into.two.plane, covered * max(into.one.reach, 1.0));
	}
	return light * exp(-uSmoke * 0.4);
}
vec3 outward(Wall wall) { return normalize(wall.plane.xyz / vReach); }
vec3 nearest(Pair pair, float twoIsNearer, float blur) {
	return mix(outward(pair.one), outward(pair.two), clamp(0.5 + 0.5 * twoIsNearer / blur, 0.0, 1.0));
}
float line(float off) { return exp(-off * off / 2.5); }
void addEdge(inout vec3 light, vec3 between, vec3 way, float share) {
	vec3 normal = normalize(between);
	vec3 world = vTurn * normalize(normal + reflect(way, normal));
	vec3 seen = boxes(world, 2.0) * vLook.z + uLamp * uLightPower.x * 0.08 * exp(-24.0 * dot(world - uLampDir, world - uLampDir));
	light = light * (1.0 - share * paleness()) + seen * share * vLook.w;
}
void main() {
	vec3 from = vFrom / vReach;
	vec3 go = vWay / vReach;
	vec3 way = normalize(vWay);
	float blur = vLook.x;
	Pair into = wallsAt(from, go, ENTERING);
	Pair away = wallsAt(from, go, LEAVING);
	vec4 oneToNear = rimOf(into.one.plane, away.one.plane, go, way);
	vec4 oneToFar = rimOf(into.one.plane, away.two.plane, go, way);
	vec4 twoToNear = rimOf(into.two.plane, away.one.plane, go, way);
	vec4 twoToFar = rimOf(into.two.plane, away.two.plane, go, way);
	vec4 rimOfOne = nearer(oneToNear, oneToFar);
	vec4 rimOfTwo = nearer(twoToNear, twoToFar);
	vec4 rim = nearer(rimOfOne, rimOfTwo);
	float cover = swell(0.5 + 0.5 * rim.w / blur);
	if (vLook.y > 0.5) cover *= 1.0 - min(texelFetch(uGem, ivec2(gl_FragCoord.xy), 0).a, 1.0);
	if (cover <= 0.0) discard;
	float ridge = into.gap / into.one.reach;
	float outer = rimOfTwo.w - rimOfOne.w;
	vec3 front = nearest(into, -outer, blur);
	vec3 back = nearest(away, min(oneToNear.w, twoToNear.w) - min(oneToFar.w, twoToFar.w), blur);
	vec3 bulge = (vFrom - way * dot(vFrom, way)) / vReach;
	float outerWall = outer > 0.0 ? rim.w + ridge : rim.w - ridge;
	vec3 light = glass(into, from, go, way, rim, ridge, blur);
	addEdge(light, outward(into.one) + outward(into.two) + bulge, way, line(ridge / blur) * clamp(outerWall / blur, 0.0, 1.0));
	addEdge(light, front + back + bulge, way, line(rim.w / blur));
	light = finite(light);
	color = vec4((uDraw.y < 0.0 || uDraw.z > 0.5 ? light : tone(light)) * cover, cover * mix(0.6, 1.0, paleness()));
}`;

const SMEAR = `${HEAD}
out vec2 vAt;
flat out vec2 vMiddle;
flat out vec3 vBlur;
${LENS}
${CROWD}
void main() {
	Shard shard = pickShard();
	float depth = dot(shard.at - uEye, uForward);
	float lens = haze(depth) * depth;
	float blurred = lens / tileReach(girth(shard, uEye, uUp, uForward, depth), lens);
	float share = tileShare(blurred);
	float missing = sqrt(max(blurred * blurred - share * share * ${(TILE_SOFTNESS ** 2).toFixed(6)}, 0.0));
	vBlur = vec3(missing, share, min(log2(max(missing * share * ${(TILE / 9).toFixed(2)}, 1.0)), 1.0));
	vAt = corner();
	vMiddle = tileMiddle();
	gl_Position = tilePlace(share);
}`;

const SMEAR_INK = `${HEAD}
in vec2 vAt;
flat in vec2 vMiddle;
flat in vec3 vBlur;
uniform sampler2D uAtlas;
out vec4 color;
void main() {
	vec4 sum = vec4(0.0);
	float start = 1.5708 * float((int(gl_FragCoord.x) & 1) + 2 * (int(gl_FragCoord.y) & 1)) / 4.0;
	vec2 spoke = vec2(cos(start), sin(start)) * vBlur.x / 4.9;
	for (int i = 0; i < 12 * int(uTwo); i++) {
		vec2 at = clamp(vAt + spoke * sqrt(float(i) + 0.5), -0.96, 0.96);
		sum += textureLod(uAtlas, (vMiddle + at * 0.5 * vBlur.y) / vec2(${TILES_ACROSS}.0, ${TILES_DOWN}.0), vBlur.z);
		spoke = mat2(-0.73736888, 0.67549030, -0.67549030, -0.73736888) * spoke;
	}
	color = sum / 24.0;
}`;

const NEAR = `${HEAD}
out vec2 vAt;
${LENS}
${CROWD}
void main() {
	Shard shard = pickShard();
	float depth = dot(shard.at - uEye, uForward);
	float lens = haze(depth) * depth;
	float reach = tileReach(girth(shard, uEye, uUp, uForward, depth), lens);
	vAt = (tileMiddle() + corner() * 0.47 * tileShare(lens / reach)) / vec2(${TILES_ACROSS}.0, ${TILES_DOWN}.0);
	gl_Position = project(shard.at + (vec3(corner().x, 0.0, 0.0) + uUp * corner().y) * reach * 0.94);
}`;

const NEAR_INK = `${HEAD}
in vec2 vAt;
uniform sampler2D uSmear;
out vec4 color;
void main() {
	vec2 texel = 0.5 / vec2(textureSize(uSmear, 0));
	vec4 seen = 0.25 * (textureLod(uSmear, vAt + texel, 0.0) + textureLod(uSmear, vAt - texel, 0.0)
		+ textureLod(uSmear, vAt + vec2(texel.x, -texel.y), 0.0) + textureLod(uSmear, vAt + vec2(-texel.x, texel.y), 0.0));
	float bright = max(seen.r, max(seen.g, seen.b)) * mix(0.6, 1.0, paleness()) / max(seen.a, 1e-3);
	float over = max(bright - 0.4, 0.0);
	seen.rgb *= min((0.4 + over / (1.0 + 2.0 * over)) / max(bright, 1e-3), 1.0);
	color = vec4(tone(seen.rgb), seen.a);
}`;

const GLITTER = `${HEAD}
uniform vec4 uDraw;
uniform sampler2D uCaustics;
out vec2 vAt;
flat out vec4 vLight;
flat out float vBehind;
${LENS}
${CORNER}
uint state;
float roll() {
	state = state * 747796405u + 2891336453u;
	uint word = ((state >> ((state >> 28u) + 4u)) ^ state) * 277803737u;
	return float((word >> 22u) ^ word) / 4294967296.0;
}
vec3 afloat() {
	float seat = roll();
	float lane = floor(roll() * 11.0) - 5.0;
	float angle = 6.2832 * seat + uBelt * (16.0 - lane) / 16.0;
	float jitter = roll() - 0.5;
	float lift = roll() + roll() + roll() - 1.5;
	float reach = uRadius * (1.0 + 0.24 * (lane + jitter) / 5.5);
	vec3 halo = vec3(cos(angle) * reach, lift * (0.05 + 0.3 * uSpread), sin(angle) * reach);
	float strand = step(0.5, roll()) * 3.1416 + seat * 9.4248 + uBelt;
	vec3 helix = vec3(cos(strand) * uRadius * (0.82 + 0.1 * jitter), mix(-1.15, 1.45, seat) + 0.08 * lift, sin(strand) * uRadius * (0.82 + 0.1 * jitter));
	vec3 alone = vec3(cos(angle) * reach * 0.75, lift * 0.9, sin(angle) * reach * 0.75);
	vec3 at = mix(mix(halo, helix, uHelix), alone, uAlone) * uUnfold;
	at.yz = vec2(at.y * cos(uLean) - at.z * sin(uLean), at.y * sin(uLean) + at.z * cos(uLean));
	return vec3(RING_ROLL.x * at.x - RING_ROLL.y * at.y, RING_ROLL.y * at.x + RING_ROLL.x * at.y, at.z);
}
void main() {
	state = uint(gl_InstanceID) * 7919u + 17u;
	bool fallen = float(gl_InstanceID) >= uDraw.x;
	vec3 at = fallen ? vec3((roll() * 2.0 - 1.0) * 3.4, uFloor, roll() * 4.6 - 2.2) : afloat();
	float turn = 6.2832 * roll() + (fallen ? 0.0 : uTumble * (1.0 + floor(roll() * 4.0)));
	float lean = roll() * 2.0 - 1.0;
	vec3 normal = vec3(cos(turn) * sqrt(1.0 - lean * lean), lean, sin(turn) * sqrt(1.0 - lean * lean));
	float flash = pow(max(dot(normal, normalize(uLampDir + normalize(uEye - at))), 0.0), 40.0);
	float depth = dot(at - uEye, uForward);
	float grain = (fallen ? 0.35 + 0.45 * roll() : 0.55 + 0.7 * roll()) * uGrain;
	float blur = haze(depth) * FOCAL * uHeight * 0.5;
	float size = sqrt(grain * grain + blur * blur) + 0.5;
	vec3 tint = roll() < 0.3 ? uCold * 0.12 : uLamp;
	vec3 caught = tint * min(0.05 + 5.0 * flash + 120.0 * flash * flash * flash, 6.0);
	if (fallen) {
		vec2 spot = (at.xz - vec2(uMapX, uMapZ)) / MAP_SIZE;
		caught = uLamp * (0.05 + textureLod(uCaustics, spot * 0.5 + 0.5, 0.0).rgb * 2.0) * exp(-dot(spot, spot) * 2.2) * (0.3 + 2.0 * flash);
	}
	vLight = vec4(min(caught * grain * grain / (size * size), 1.2), size);
	vAt = corner() * (size + 1.0);
	vec4 place = project(at);
	vBehind = depth > uFocus ? 1.0 : 0.0;
	gl_Position = max(vLight.r, vLight.b) > 0.004 ? vec4(place.xy + vAt * 2.0 / vec2(uAspect * uHeight, uHeight) * place.w, 0.0, place.w) : vec4(2.0, 2.0, 2.0, 1.0);
}`;

const GLITTER_INK = `${HEAD}
in vec2 vAt;
flat in vec4 vLight;
flat in float vBehind;
uniform sampler2D uGem;
out vec4 color;
void main() {
	float reach = length(vAt);
	float rim = reach / vLight.a;
	float shown = 1.0 - smoothstep(0.5 * vLight.a - 0.6, vLight.a + 0.5, reach);
	if (vBehind > 0.5) shown *= 1.0 - min(texelFetch(uGem, ivec2(gl_FragCoord.xy), 0).a, 1.0);
	color = vec4(tone(vLight.rgb * (0.7 + 0.5 * rim * rim * rim)) * shown, 0.0);
}`;

const PRINT = `${HEAD}
uniform sampler2D uScene;
uniform sampler2D uGround;
uniform sampler2D uGlow;
in vec2 vUv;
out vec4 color;
float dither(vec2 at) { return fract(52.9829189 * fract(dot(at, vec2(0.06711056, 0.00583715)))) - 0.5; }
void main() {
	vec4 scene = texelFetch(uScene, ivec2(gl_FragCoord.xy), 0);
	vec3 light = scene.rgb + textureLod(uGround, vUv, 0.0).rgb * (1.0 - scene.a);
	light += textureLod(uGlow, vUv, 0.0).rgb * 0.05 + textureLod(uGlow, vUv, 3.0).rgb * 0.05;
	light = clamp(light, 0.0, 1.0);
	vec3 shown = mix(1.055 * pow(light, vec3(1.0 / 2.4)) - 0.055, light * 12.92, step(light, vec3(0.0031308)));
	color = vec4(shown + dither(gl_FragCoord.xy) / 255.0, 1.0);
}`;

export const SHADERS = {
	stone: [HULL, STONE],
	shard: [SHARD, SHARD_INK],
	inside: [HULL, INSIDE],
	beam: [SCREEN, BEAM],
	studio: [SCREEN, STUDIO],
	veil: [SCREEN, VEIL],
	foil: [SCREEN, FOIL],
	ground: [SCREEN, GROUND],
	settle: [HULL, SETTLE],
	glow: [SCREEN, GLOW],
	print: [SCREEN, PRINT],
	glitter: [GLITTER, GLITTER_INK],
	ridge: [RIDGE, RIDGE_INK],
	smear: [SMEAR, SMEAR_INK],
	near: [NEAR, NEAR_INK],
	caustic: [CAUSTIC, CAUSTIC_INK],
} as const;
