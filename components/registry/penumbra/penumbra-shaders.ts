import { FRAME_HALF_DEPTH, FRAME_HALF_WIDTH } from "./penumbra-cloud";

export const GRAIN_CELLS = 256;
const STEEPEST = 2;
const TALLEST_BUMP = 30;

const ROOM = `#version 300 es
precision highp float;
precision highp int;
layout(std140) uniform Room {
	vec4 uStage;
	vec4 uEye;
	vec4 uLamp;
	vec4 uRest;
	vec4 uAxis;
	vec4 uSway;
	vec4 uLampColor;
	vec4 uWall;
	vec4 uMetal;
	vec4 uRim;
	vec4 uNight;
	vec4 uPivot;
	vec4 uHand;
	vec4 uCopy;
};
`;

const COPY = `
float awayFromCopy(vec2 spot) {
	return length(max(abs(spot - uCopy.xy) - uCopy.zw, 0.0));
}
`;

const HANGING = `
float frameOffWall() {
	return max(${FRAME_HALF_WIDTH} * abs(uAxis.w) + ${FRAME_HALF_DEPTH} * abs(uAxis.z) + 0.01 - uAxis.y, 0.0);
}
vec3 turned(vec3 p, float offWall) {
	vec2 r = p.xz - uAxis.xy;
	r = vec2(r.x * uAxis.z + r.y * uAxis.w, r.y * uAxis.z - r.x * uAxis.w);
	return vec3(r.x + uAxis.x, p.y + r.y * uSway.x, max(r.y + uAxis.y + offWall, 0.01));
}
vec3 onRay(vec3 corner) {
	return uRest.xyz + (vec3(corner.xy, 0.0) - uRest.xyz) / corner.z;
}
vec4 framed(vec3 p) {
	float w = 1.0 - p.z / uEye.z;
	vec2 seen = uEye.xy * w + p.xy - uEye.xy;
	return vec4(seen * uStage.xy + uStage.zw * w, -p.z * 0.6, w);
}
`;

const PIECE = `
layout(location = 0) in vec3 aCorner0;
layout(location = 1) in vec3 aCorner1;
layout(location = 2) in vec3 aCorner2;
layout(location = 3) in vec3 aCorner3;
layout(location = 4) in vec3 aCorner4;
layout(location = 5) in vec3 aCorner5;
layout(location = 6) in vec4 aNature;
layout(location = 7) in vec4 aMetal;
vec2 turnAt(vec3 hung) {
	vec2 off = hung.xy - uHand.xy;
	float draft = uHand.z * exp(-dot(off, off) * 90.0);
	float angle = uMetal.w * (aNature.w + 1.0) + uSway.y * aNature.x * sin(uSway.z * aNature.y + aNature.z) + 1.3 * draft * sin(uSway.w * (2.0 + floor(aMetal.w * 3.0)) + aNature.z);
	return vec2(cos(angle), sin(angle));
}
vec3 swung(vec3 corner, vec3 hook, vec3 hung, vec2 turn) {
	vec3 p = onRay(corner) - hook;
	vec2 r = vec2(p.x * turn.x + p.z * turn.y, p.z * turn.x - p.x * turn.y);
	return vec3(hung.x + r.x, hung.y + p.y + r.y * uSway.x, max(hung.z + r.y, 0.01));
}
`;

const THROWN = `
vec3 thrown(vec3 p, vec3 lamp) {
	float grown = lamp.z / max(lamp.z - p.z, lamp.z * 0.13);
	return vec3(lamp.xy + (p.xy - lamp.xy) * grown, grown - 1.0);
}
`;

const LIGHT = `
float glowAlong(vec3 end) {
	vec3 ray = end - uEye.xyz;
	float reach = length(ray);
	ray /= reach;
	vec3 toLamp = uLamp.xyz - uEye.xyz;
	float along = dot(toLamp, ray);
	float gap = sqrt(max(dot(toLamp, toLamp) - along * along, 0.0009));
	return (atan((reach - along) / gap) + atan(along / gap)) / gap;
}
vec3 developed(vec3 light) {
	vec3 film = light * (2.51 * light + 0.03) / (light * (2.43 * light + 0.59) + 0.14);
	return pow(clamp(film, 0.0, 1.0), vec3(1.0 / 2.2));
}
`;

const CHANCE = `
vec2 chance(vec2 cell) {
	uvec2 v = uvec2(ivec2(cell) + 40000);
	v = v * 1664525u + 1013904223u;
	v.x += v.y * 1664525u;
	v.y += v.x * 1664525u;
	v ^= v >> 16u;
	v.x += v.y * 1664525u;
	v.y += v.x * 1664525u;
	v ^= v >> 16u;
	return vec2(v >> 8u) / 16777215.0;
}
`;

const GRAIN = `
uniform sampler2D uGrain;
vec4 grain(vec2 p) {
	vec2 cell = floor(p);
	vec2 f = p - cell;
	f = f * f * (3.0 - 2.0 * f);
	return textureLod(uGrain, (cell + f + 0.5) / ${GRAIN_CELLS}.0, 0.0) - 0.5;
}
`;

export const FULL = `#version 300 es
void main() {
	gl_Position = vec4(vec2(gl_VertexID & 1, gl_VertexID >> 1) * 4.0 - 1.0, 0.0, 1.0);
}`;

const BOARDS = `
const float BOARD = 0.122;
float seamAt(float index) {
	return (index + 0.42 * (chance(vec2(index, 91.0)).x - 0.5)) * BOARD;
}
vec4 seen(vec2 p, vec2 often) {
	float size = max(often.x, often.y) / uEye.w;
	return grain(p * often) * (1.0 - smoothstep(0.3, 0.9, size));
}
float bell(float x) {
	return exp(-x * x);
}
vec2 onWall() {
	return ((gl_FragCoord.xy * uPivot.zw) * 2.0 - 1.0 - uStage.zw) / uStage.xy + vec2(11.0, 7.0);
}
vec2 tieAt(vec2 p) {
	vec2 tie = p - vec2(11.0 - 0.78, 7.0 + 0.545);
	return tie - vec2(1.36, 0.98) * floor(tie / vec2(1.36, 0.98) + 0.5);
}
`;

export const DENT = `${ROOM}${CHANCE}${GRAIN}${BOARDS}
out vec4 color;
float pit(vec2 p, float size, float seed, float often) {
	vec2 cell = floor(p / size);
	vec2 corner = step(fract(p / size), vec2(0.5));
	vec2 bent = p + grain(p * 170.0).xy * 0.0026;
	float depth = 0.0;
	for (int i = 0; i < 4; i++) {
		vec2 near = cell + vec2(i & 1, i >> 1) - corner;
		vec2 place = chance(near + seed);
		vec2 build = chance(near.yx + seed + 57.0);
		float wide = size * (0.03 + 0.17 * build.x * build.x * build.x * build.x);
		vec2 off = bent - (near + 0.2 + 0.6 * place) * size;
		off.x *= 0.65 + 0.7 * build.y;
		float inside = 1.0 - smoothstep(0.3, 1.0, length(off) / wide);
		depth = max(depth, inside * smoothstep(0.0, 0.05, often - fract(build.y * 7.3)));
	}
	return depth;
}
void main() {
	vec2 p = onWall();
	float seam = abs(fract(p.y / BOARD + 0.5) - 0.5) * BOARD;
	float crowd = smoothstep(0.0, 0.26, grain(p * vec2(2.1, 2.9) + 47.0).y + 0.4 * grain(p * vec2(3.4, 4.6) + 17.0).y) + 0.35 * exp(-seam * 80.0);
	float holes = max(pit(p, 0.061, 3.0, 0.02 + 0.3 * crowd), 0.8 * pit(p + 0.5, 0.021, 19.0, 0.26 * crowd * crowd));
	float ring = length(tieAt(p)) + 0.0016 * seen(p, vec2(34.0)).x;
	float cone = 1.0 - smoothstep(0.0125, 0.0185, ring);
	float plug = 1.0 - smoothstep(0.0055, 0.0072, ring);
	float wander = p.x - (11.0 - 0.45 + 0.14 * grain(vec2(p.y * 1.7, 9.0)).x + 0.03 * grain(vec2(p.y * 9.0, 31.0)).x + 0.008 * grain(vec2(p.y * 60.0, 5.0)).x);
	float crack = bell(wander / 0.0009) * smoothstep(-0.12, 0.2, grain(vec2(p.y * 4.0, 77.0)).x);
	color = vec4(holes, cone, plug, crack);
}`;

export const POUR = `${ROOM}${COPY}${CHANCE}${GRAIN}${BOARDS}
out vec4 color;
uniform sampler2D uDents;
void main() {
	vec2 p = onWall();
	float bare = smoothstep(0.0, 0.06, awayFromCopy(p - vec2(11.0, 7.0)));
	vec4 dents = texelFetch(uDents, ivec2(gl_FragCoord.xy), 0) * bare;
	float holes = dents.x;
	float cone = dents.y;
	float plug = dents.z;
	float crack = dents.w;

	float y = p.y + grain(vec2(p.x * 0.9, 3.0)).x * 0.012 + seen(p, vec2(21.0)).x * 0.0016;
	float board = floor(y / BOARD + 0.5);
	board += step(seamAt(board), y) - 1.0;
	float under = y - seamAt(board);
	float over = seamAt(board + 1.0) - y;
	float seam = min(under, over);
	float edge = board + step(over, under);
	vec2 luck = chance(vec2(board, 5.0));
	float run = p.x / 2.3 + luck.x * 3.0;
	float plank = floor(run + 0.5);
	float butt = abs(run - plank) * 2.3;
	vec2 trait = chance(vec2(board * 3.0 + floor(run), 23.0));
	vec2 shift = vec2(trait.x * 71.0, board * 3.7);

	vec4 broad = grain(p * vec2(1.1, 1.7) + 3.0) * 0.5 + grain(p * vec2(3.4, 4.6) + 17.0) * 0.32 + seen(p + 4.0, vec2(11.0, 13.0)) * 0.18;
	vec4 mottle = seen(p, vec2(34.0)) * 0.6 + seen(p, vec2(83.0)) * 0.4;
	vec4 grit = seen(p, vec2(260.0));
	vec2 sand = chance(gl_FragCoord.xy) - 0.5;

	vec4 arch = grain(vec2(p.x * 0.9, y * 7.0) + shift);
	float rings = y + arch.x * 0.05;
	vec4 wide = seen(vec2(p.x + shift.x, rings), vec2(2.4, 95.0));
	vec4 fine = seen(vec2(p.x + shift.x, rings), vec2(5.0, 240.0));
	vec4 hair = seen(vec2(p.x + shift.x, rings), vec2(9.0, 560.0));
	float printed = smoothstep(-0.25, 0.3, arch.y) * (0.15 + 0.6 * trait.y * trait.y) * mix(0.3, 1.0, bare);

	float leaked = smoothstep(-0.02, 0.2, grain(vec2(p.x * 3.1, edge * 5.3)).x + 0.55 * chance(vec2(edge, 63.0)).x - 0.28);
	float ragged = 0.55 + 1.5 * abs(seen(vec2(p.x, edge), vec2(70.0, 1.0)).y);
	float fin = bare * leaked * ragged * bell(seam / 0.0015);
	vec2 aside = abs(p - vec2(11.0, 7.2)) - vec2(0.5, 0.48);
	float relief = (1.0 - 0.75 * smoothstep(0.0, 0.22, max(aside.x, aside.y))) * mix(0.25, 1.0, bare);
	float groove = bare * relief * (1.0 - leaked) * (0.35 + 1.1 * abs(seen(vec2(p.x + 9.0, edge), vec2(24.0, 1.0)).x)) * bell(seam / 0.0013);
	float end = bare * relief * bell(butt / 0.0013) * smoothstep(0.0, 0.004, seam);

	float height = relief * ((luck.y - 0.5) * 0.0042 + (trait.x - 0.5) * 0.018 * (under - BOARD * 0.5));
	height += printed * (wide.x * 0.0017 + fine.x * 0.0011 + hair.x * 0.0005) + broad.x * 0.009 + mottle.x * 0.0009 + grit.x * 0.0004;
	height += fin * 0.0026 - groove * 0.0019 - end * 0.0016 - holes * 0.0034 - cone * 0.0125 - plug * 0.006 - crack * 0.0008;

	float tone = 1.0 + 0.75 * broad.z + 0.1 * (luck.x - 0.5) + 0.08 * (trait.y - 0.5) + printed * (0.2 * wide.y + 0.2 * fine.y + 0.16 * hair.y) + 0.26 * mottle.y + 0.18 * grit.y + 0.07 * sand.x;
	float tide = grain(p * vec2(0.8, 1.15) + 71.0).w + 0.06 * mottle.z;
	tone *= 1.0 - 0.13 * smoothstep(0.045, 0.06, tide) - 0.1 * bell((tide - 0.052) / 0.007);
	tone *= 1.0 + 0.16 * smoothstep(0.12, 0.3, broad.w) * (0.6 + mottle.w);
	tone *= 1.0 - 0.45 * holes - 0.2 * cone - 0.45 * plug - 0.5 * crack - 0.28 * groove - 0.2 * end;
	tone *= 1.0 + 0.12 * fin;

	float level = clamp(height * ${TALLEST_BUMP}.0 + 0.6, 0.0, 1.0) * 65535.0;
	float coarse = floor(level / 256.0);
	color = vec4(coarse / 255.0, (level - coarse * 256.0) / 255.0, clamp(tone * 0.5, 0.0, 1.0), holes);
}`;

export const SET = `${ROOM}${CHANCE}${GRAIN}${BOARDS}
uniform sampler2D uPoured;
out vec4 color;
float heightAt(ivec2 at) {
	vec2 pair = texelFetch(uPoured, clamp(at, ivec2(0), textureSize(uPoured, 0) - 1), 0).rg;
	return (pair.x * 256.0 + pair.y) * 255.0 / 65535.0 / ${TALLEST_BUMP}.0;
}
float chalkAt(vec2 p) {
	float off = p.y - 7.0 - uNight.w - 0.0011 * grain(vec2(p.x * 2.0, 3.0)).x;
	float dust = 0.5 + 1.2 * seen(p, vec2(150.0, 210.0)).z + 1.5 * seen(p, vec2(420.0)).w + 1.1 * grain(vec2(p.x * 7.0, 51.0)).y;
	return (bell(off / 0.0011) + 0.16 * bell(off / 0.0045)) * clamp(dust, 0.0, 1.0) * (1.0 - smoothstep(0.545, 0.56, abs(p.x - 11.0 + 0.006)));
}
float rustAt(vec2 p) {
	vec2 tie = tieAt(p);
	float down = max(-tie.y, 0.0);
	float run = bell((tie.x + 0.006 * grain(vec2(p.y * 7.0, 13.0)).x) / (0.0035 + 0.02 * down)) * smoothstep(0.006, 0.03, down) * exp(-down * 4.2);
	return run * (0.55 + 0.9 * abs(seen(p, vec2(190.0, 6.0)).x));
}
void main() {
	vec2 p = onWall();
	ivec2 at = ivec2(gl_FragCoord.xy);
	vec2 slope = vec2(heightAt(at + ivec2(1, 0)) - heightAt(at - ivec2(1, 0)), heightAt(at + ivec2(0, 1)) - heightAt(at - ivec2(0, 1))) * 0.5 * uEye.w;
	vec2 toFoot = uRest.xy + vec2(11.0, 7.0) - p;
	float far = max(length(toFoot), 1e-3);
	float climb = uRest.z / far;
	float here = heightAt(at);
	float hidden = 0.0;
	for (int i = 1; i < 13; i++) {
		float reach = (0.14 * float(i * i) + 0.86 * float(i)) * 0.0013;
		float above = heightAt(at + ivec2(round(toFoot / far * reach * uEye.w))) - here - climb * reach;
		hidden = max(hidden, smoothstep(0.0, 0.25 * reach + 0.0004, above));
	}
	vec4 poured = texelFetch(uPoured, at, 0);
	float tone = min(poured.b + 0.55 * chalkAt(p) * (1.0 - poured.a), 1.0) * (1.0 - 0.8 * hidden);
	color = vec4(sign(slope) * sqrt(min(abs(slope) / ${STEEPEST}.0, 1.0)) * 0.5 + 0.5, tone, rustAt(p));
}`;

export const CAST = `${ROOM}${COPY}${HANGING}${PIECE}${THROWN}
uniform float uMirror;
out vec4 vNear;
out vec3 vFar;
out vec3 vInk;
void main() {
	vec3 corners[6] = vec3[6](aCorner0, aCorner1, aCorner2, aCorner3, aCorner4, aCorner5);
	vec3 hook = onRay((aCorner0 + aCorner3) * 0.5);
	vec3 hung = turned(hook, 0.0);
	vec2 turn = turnAt(hung);
	vec3 lamp = uLamp.xyz;
	vec3 sheet = vec3(0.0);
	for (int i = 0; i < 6; i++) corners[i] = swung(corners[i], hook, hung, turn);
	for (int i = 1; i < 5; i++) sheet += cross(corners[i] - corners[0], corners[i + 1] - corners[0]);
	sheet = normalize(sheet + vec3(0.0, 0.0, 1e-9));
	lamp -= uMirror * 2.0 * dot(lamp - hung, sheet) * sheet;
	vec3 spots[6];
	vec2 middle = vec2(0.0);
	for (int i = 0; i < 6; i++) {
		spots[i] = thrown(corners[i], lamp);
		middle += spots[i].xy / 6.0;
	}
	vec2 axis = vec2(0.0);
	for (int i = 0; i < 3; i++) {
		vec2 across = spots[i + 3].xy - spots[i].xy;
		if (dot(across, across) > dot(axis, axis)) axis = across;
	}
	axis = normalize(axis + vec2(1e-6, 0.0));
	vec4 low = vec4(1e3);
	vec4 high = vec4(-1e3);
	float twice = 0.0;
	for (int i = 0; i < 6; i++) {
		vec2 from = spots[i].xy - middle;
		vec2 to = spots[(i + 1) % 6].xy - middle;
		twice += from.x * to.y - from.y * to.x;
		vec4 here = vec4(dot(from, axis), dot(from, vec2(-axis.y, axis.x)), spots[i].z, 0.0);
		if (here.x < low.x) low.xz = here.xz;
		if (here.x > high.x) high.xz = here.xz;
		low.y = min(low.y, here.y);
		high.y = max(high.y, here.y);
	}
	float even = 1.0 - 2.0 * abs(aMetal.w - 0.5);
	float rough = uMirror * mix(0.05, 0.015, even) * distance(lamp, hung);
	vec2 blur = max(vec2(low.z, high.z) * (uRest.w + rough), 1.2 / uEye.w);
	float margin = max(blur.x, blur.y);
	vec2 at = vec2(gl_VertexID & 1, gl_VertexID >> 1);
	vec2 local = mix(low.xy - margin, high.xy + margin, at);
	vec2 spot = middle + axis * local.x + vec2(-axis.y, axis.x) * local.y;
	float side = twice < 0.0 ? -1.0 : 1.0;
	float inside[6];
	for (int i = 0; i < 6; i++) {
		vec2 rim = spots[(i + 1) % 6].xy - spots[i].xy;
		float size = length(rim);
		vec2 off = spot - spots[i].xy;
		inside[i] = size < 1e-5 ? 9.0 : side * (rim.x * off.y - rim.y * off.x) / size;
	}
	float along = (local.x - low.x) / max(high.x - low.x, 1e-5);
	vNear = vec4(inside[0], inside[1], inside[2], mix(blur.x, blur.y, along));
	vFar = vec3(inside[3], inside[4], inside[5]);
	vInk = float(gl_InstanceID) < uHand.w ? vec3(0.5, 0.0, 0.0) : vec3(0.0, 0.5, 0.0);
	gl_Position = vec4(spot * uStage.xy + uStage.zw, 0.0, 1.0);
	if (uMirror < 0.5) return;
	float path = length(vec3(middle - lamp.xy, lamp.z));
	float free = smoothstep(0.0, 0.16, length(max(abs(middle) - vec2(0.5, -uNight.w), 0.0))) * smoothstep(0.0, 0.2, awayFromCopy(middle));
	float light = (1.0 - aMetal.x) * even * free * smoothstep(1.3, 1.9, lamp.z / hung.z) * lamp.z / (path * path * path) * exp(-0.75 * path) * 1.7;
	vInk = vec3(0.0, 0.0, max(light - 0.01, 0.0) * 2.5);
	if (light < 0.01) gl_Position = vec4(0.0);
}`;

export const SHADOW = `#version 300 es
precision highp float;
in vec4 vNear;
in vec3 vFar;
in vec3 vInk;
out vec4 color;
void main() {
	float sharp = 0.5 / max(vNear.w, 1e-4);
	vec3 one = clamp(vNear.xyz * sharp + 0.5, 0.0, 1.0);
	vec3 other = clamp(vFar * sharp + 0.5, 0.0, 1.0);
	vec3 slab = max(one * one * (3.0 - 2.0 * one) + other * other * (3.0 - 2.0 * other) - 1.0, 0.0);
	float widest = max(slab.x, max(slab.y, slab.z));
	float shade = slab.x * slab.y * slab.z / max(widest, 1e-3);
	color = vec4(shade * vInk, 0.0);
}`;

export const LINE = `${ROOM}
layout(location = 0) in vec4 aFrom;
layout(location = 1) in vec4 aTo;
layout(location = 2) in vec4 aSkin;
${HANGING}${THROWN}
out vec4 vSoft;
void main() {
	vec3 from = thrown(turned(aFrom.xyz, frameOffWall() * aTo.w), uLamp.xyz);
	vec3 to = thrown(turned(aTo.xyz, frameOffWall()), uLamp.xyz);
	vec3 here = gl_VertexID < 2 ? from : to;
	vec2 along = to.xy - from.xy;
	along /= max(length(along), 1e-5);
	float thick = max(aFrom.w, 0.0005) * (here.z + 1.0);
	float blur = max(here.z * uRest.w, 1.2 / uEye.w);
	float across = (float(gl_VertexID & 1) * 2.0 - 1.0) * (thick + blur);
	vec2 spot = here.xy + vec2(-along.y, along.x) * across;
	vSoft = vec4(across, thick, blur, mix(0.105, 0.465, aTo.w));
	gl_Position = aSkin.x > 0.5 ? vec4(0.0) : vec4(spot * uStage.xy + uStage.zw, 0.0, 1.0);
}`;

export const SOFT_LINE = `#version 300 es
precision highp float;
in vec4 vSoft;
out vec4 color;
void main() {
	float covered = min(vSoft.y, vSoft.x + vSoft.z) - max(-vSoft.y, vSoft.x - vSoft.z);
	color = vec4(0.0, clamp(covered / (2.0 * vSoft.z), 0.0, 1.0) * vSoft.w, 0.0, 0.0);
}`;

export const WALL = `${ROOM}${COPY}${LIGHT}
uniform sampler2D uConcrete;
uniform sampler2D uShadow;
out vec4 color;
const float FLECKS = 4.0;
float held(float bright) {
	float over = uWall.w > 0.0 ? bright / uWall.w : -uWall.w / bright;
	over *= over;
	float gentle = inversesqrt(sqrt(1.0 + over * over));
	return uWall.w > 0.0 ? gentle : 1.0 / gentle;
}
void main() {
	vec2 at = gl_FragCoord.xy * uPivot.zw;
	vec2 spot = (at * 2.0 - 1.0 - uStage.zw) / uStage.xy;
	vec4 concrete = texelFetch(uConcrete, ivec2(gl_FragCoord.xy), 0);
	vec2 bump = concrete.rg * 2.0 - 1.0;
	vec2 slope = bump * abs(bump) * ${STEEPEST}.0;
	vec3 mask = texture(uShadow, at).rgb;
	vec2 shade = min(mask.rg * 2.0, 1.0);
	float open = 1.0 - 0.86 * max(shade.r, shade.g) - 0.14 * shade.r * shade.g;
	vec3 flecks = sqrt(uMetal.rgb) * mask.b * FLECKS;
	vec3 toLamp = vec3(uLamp.xy - spot, uLamp.z);
	float square = dot(toLamp, toLamp);
	float facing = max(0.0, toLamp.z - dot(slope, toLamp.xy)) * inversesqrt(1.0 + dot(slope, slope));
	float fall = open * inversesqrt(square * square * square) * exp(-0.75 * sqrt(square)) * 1.7;
	vec3 albedo = uWall.rgb * concrete.b * 2.0 * mix(vec3(1.0), vec3(0.78, 0.6, 0.44), concrete.a);
	vec3 echo = 0.035 / (0.4 + square) + 0.08 * uWall.rgb * uWall.rgb * uWall.rgb;
	vec3 hot = uLampColor.rgb * uLamp.w;
	float window = sign(uRest.x);
	vec3 night = uNight.rgb * mix(1.5, 0.6, smoothstep(0.0, 0.8, window > 0.0 ? at.x : 1.0 - at.x));
	vec3 veil = hot * uLampColor.w * glowAlong(vec3(spot, 0.0));
	vec2 off = at * (1.0 - at);
	float corner = 0.55 + 0.45 * smoothstep(0.0, 0.03, off.x * off.y);
	vec3 seen = (albedo * (hot * (facing * fall + echo + flecks) + night * (1.0 + 0.9 * window * slope.x)) + veil) * corner;
	float bright = dot(uWall.rgb * (hot * (toLamp.z * fall + echo + flecks) + night) + veil, vec3(0.2126, 0.7152, 0.0722)) * corner * (0.5 + concrete.b);
	float away = awayFromCopy(spot);
	float near = 1.0 - smoothstep(0.0, uWall.w > 0.0 ? 0.45 : 0.8, away);
	if (uWall.w < 0.0) near *= 1.0 - max(shade.r, shade.g) * smoothstep(0.0, 0.1, away);
	seen *= mix(1.0, held(bright), near);
	float speck = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5;
	color = vec4(developed(seen) + speck * 0.008, 1.0);
}`;

export const SHARD = `${ROOM}${HANGING}${PIECE}
out vec3 vPlace;
out vec3 vNormal;
out vec3 vRim;
out vec3 vAlong;
out vec4 vMetal;
out vec3 vSheet;
const float THICKNESS = 0.0014;
const int IS_AT_END[9] = int[9](0, 0, 1, 0, 1, 1, 0, 1, 0);
const float IN_FRONT[9] = float[9](1.0, 1.0, 1.0, 1.0, 1.0, -1.0, 1.0, -1.0, -1.0);
void main() {
	vec3 corners[6] = vec3[6](aCorner0, aCorner1, aCorner2, aCorner3, aCorner4, aCorner5);
	vec3 hook = onRay((aCorner0 + aCorner3) * 0.5);
	vec3 hung = turned(hook, 0.0);
	vec2 turn = turnAt(hung);
	for (int i = 0; i < 6; i++) corners[i] = swung(corners[i], hook, hung, turn) - hung;
	vec3 sheet = vec3(0.0);
	for (int i = 0; i < 6; i++) sheet += cross(corners[i], corners[(i + 1) % 6]);
	sheet /= max(length(sheet), 1e-9);
	int facet = gl_VertexID / 9;
	int corner = gl_VertexID % 9;
	bool isWall = corner > 2;
	vec3 from = corners[facet];
	vec3 to = corners[(facet + 1) % 6];
	vec3 edge = to - from;
	edge /= max(length(edge), 1e-6);
	vec3 outward = cross(edge, sheet);
	vec3 normal = isWall ? outward : cross(from, to);
	vec3 place = corner == 0 ? vec3(0.0) : IS_AT_END[corner] == 1 ? to : from;
	vec3 along = normalize(corners[3] + vec3(1e-6, 0.0, 0.0));
	vec3 aside = cross(normal, along) / max(length(normal), 1e-9);
	float front = dot(sheet, uEye.xyz - hung) < 0.0 ? -IN_FRONT[corner] : IN_FRONT[corner];
	vPlace = hung + place + sheet * front * 0.5 * max(THICKNESS, 1.0 / uEye.w);
	vNormal = normal / max(length(normal), 1e-9);
	vAlong = along;
	vRim = outward;
	vMetal = aMetal;
	vSheet = isWall ? vec3(0.0) : vec3(dot(place, along), dot(place, aside), corner == 0 ? abs(dot(from, outward)) : 0.0);
	gl_Position = framed(vPlace);
}`;

export const METAL = `${ROOM}${LIGHT}${GRAIN}
uniform sampler2D uShadow;
in vec3 vPlace;
in vec3 vNormal;
in vec3 vRim;
in vec3 vAlong;
in vec4 vMetal;
in vec3 vSheet;
out vec4 color;
vec3 roomAt(vec3 place, vec3 way) {
	vec2 spot = place.xy + way.xy * (place.z / max(-way.z, 0.02));
	vec3 off = vec3(uLamp.xy - spot, uLamp.z);
	float square = dot(off, off);
	vec3 wall = uWall.rgb * uLampColor.rgb * uLamp.w * off.z * inversesqrt(square * square * square);
	vec3 dark = uRim.rgb * smoothstep(-0.2, 0.9, -way.x * sign(uRest.x)) + uNight.rgb * 0.15 + uLampColor.rgb * uLamp.w * 0.07;
	return mix(dark, wall, smoothstep(-0.02, 0.2, -way.z));
}
float behindOthers(vec3 place) {
	float grown = uLamp.z / max(uLamp.z - place.z, uLamp.z * 0.13);
	vec2 spot = uLamp.xy + (place.xy - uLamp.xy) * grown;
	vec2 cover = textureLod(uShadow, (spot * uStage.xy + uStage.zw) * 0.5 + 0.5, 0.0).rg * 2.0;
	return clamp(cover.r + cover.g - 1.0, 0.0, 1.0) * (1.0 - smoothstep(1.7, 3.0, grown));
}
void main() {
	vec3 view = normalize(uEye.xyz - vPlace);
	vec3 normal = normalize(vNormal);
	normal *= sign(dot(normal, view));
	vec3 aside = cross(normal, normalize(vAlong));
	float isSteel = vMetal.x;
	vec4 brushed = grain(vec2(vSheet.y * 900.0 + vMetal.w * 300.0, vSheet.x * 40.0));
	vec4 patina = grain(vSheet.xy * 160.0 + vMetal.w * 400.0) * 0.6 + grain(vSheet.xy * 620.0 + vMetal.w * 700.0) * 0.4 + 0.5;
	float curl = (vMetal.w - 0.5) * 34.0;
	normal = normalize(normal + aside * (vSheet.y * curl + brushed.x * 0.05));
	vec3 toLamp = uLamp.xyz - vPlace;
	float square = dot(toLamp, toLamp);
	toLamp *= inversesqrt(square);
	float fall = uLamp.w / max(square, 0.02) * (1.0 - 0.86 * behindOthers(vPlace));
	vec3 halfway = normalize(toLamp + view);
	float facing = max(dot(normal, toLamp), 0.0);
	float tight = vMetal.y * mix(0.75, 1.0, isSteel);
	float peak = max(dot(normal, halfway), 0.0);
	float spread = peak * peak * (tight * tight - 1.0) + 1.0;
	float gleam = tight * tight / (3.14 * spread * spread);
	float worn = smoothstep(0.35, 0.8, patina.x);
	vec3 clean = pow(uMetal.rgb, vec3(0.72));
	vec3 brass = clean * mix(vec3(1.0), vec3(0.62, 0.64, 0.55), worn);
	vec3 steel = vec3(dot(uMetal.rgb, vec3(0.3, 0.5, 0.2))) * mix(0.1, 0.2, worn) + uNight.rgb * 0.1;
	vec3 skin = mix(brass, steel, isSteel) * vMetal.z;
	float grazing = pow(1.0 - clamp(dot(normal, view), 0.0, 1.0), 5.0);
	vec3 mirror = mix(skin, vec3(1.0), grazing * mix(0.7, 0.25, isSteel));
	vec3 bounce = roomAt(vPlace, reflect(-view, normal)) * (0.9 + brushed.y * 0.12);
	vec3 light = uLampColor.rgb * fall * facing;
	vec3 seen = skin * light * 0.16 + mirror * (light * gleam * mix(0.8, 0.34, isSteel) + bounce * 1.15);
	float thick = max(0.0016, 1.1 / uEye.w);
	float rim = 1.0 - smoothstep(thick * 0.55, thick, vSheet.z);
	float caught = max(dot(vRim, toLamp), 0.0);
	vec3 raw = mix(clean * 1.1, vec3(0.45), isSteel);
	vec3 edge = raw * (uLampColor.rgb * fall * (0.02 + 0.4 * caught) + bounce * 0.4);
	seen = mix(seen, max(edge, seen * 0.8), rim);
	seen += uLampColor.rgb * uLamp.w * uLampColor.w * glowAlong(vPlace);
	color = vec4(developed(seen), 1.0);
}`;

export const WIRE = `${ROOM}
layout(location = 0) in vec4 aFrom;
layout(location = 1) in vec4 aTo;
layout(location = 2) in vec4 aSkin;
${LIGHT}${HANGING}
out vec4 vShown;
out float vAcross;
const float STEPS = 15.0;
void main() {
	float along = float(gl_VertexID >> 1) / STEPS;
	float side = float(gl_VertexID & 1) * 2.0 - 1.0;
	vec3 place = turned(mix(aFrom.xyz, aTo.xyz, along), frameOffWall() * along);
	vec4 here = framed(place);
	float cover = aFrom.w * uEye.w / here.w * 2.0;
	float wide = max(cover, 1.0) * 0.5 + 0.5;
	here.x += side * wide / uEye.w * uStage.x * here.w;
	vec3 view = normalize(uEye.xyz - place);
	vec3 toLamp = uLamp.xyz - place;
	float square = dot(toLamp, toLamp);
	toLamp *= inversesqrt(square);
	float kink = 0.5 * sin(along * 9.0 + aFrom.x * 917.0) + 0.3 * sin(along * 23.0 + aFrom.x * 3301.0);
	float tilt = normalize(view + toLamp).y + kink * 0.7;
	float gleam = 2.0 * pow(max(1.0 - tilt * tilt, 0.0), 90.0);
	vec3 seen = uLampColor.rgb * uLamp.w / max(square, 0.02) * (0.02 * sqrt(max(1.0 - toLamp.y * toLamp.y, 0.0)) + 0.6 * gleam * aSkin.y);
	seen += uWall.rgb * uLampColor.rgb * uLamp.w * 0.05;
	vShown = vec4(developed(seen + uLampColor.rgb * uLamp.w * uLampColor.w * glowAlong(place)), min(cover, 1.0));
	vAcross = side * wide;
	gl_Position = here;
}`;

export const THREAD = `#version 300 es
precision highp float;
in vec4 vShown;
in float vAcross;
out vec4 color;
void main() {
	color = vec4(vShown.rgb, 1.0) * vShown.a * clamp(1.0 - abs(vAcross), 0.0, 1.0);
}`;

export const ROD = `${ROOM}
layout(location = 0) in vec4 aFrom;
layout(location = 1) in vec4 aTo;
layout(location = 2) in vec4 aSkin;
${HANGING}
out vec3 vPlace;
out vec3 vSide;
out vec3 vUp;
out vec4 vSkin;
out float vAcross;
vec3 hung(vec3 p, float isCord) {
	if (isCord < 0.5) return turned(p, frameOffWall());
	if (p.y > uPivot.y) return vec3(uPivot.xy + vec2(0.0, p.y - uPivot.y), uRest.z);
	float reach = uPivot.y - p.y;
	vec2 down = normalize(uLamp.xy - uPivot.xy);
	return vec3(uPivot.xy + down * reach, uLamp.z);
}
void main() {
	vec3 from = hung(aFrom.xyz, aSkin.x);
	vec3 to = hung(aTo.xyz, aSkin.x);
	float end = float(gl_VertexID >> 1);
	float side = float(gl_VertexID & 1) * 2.0 - 1.0;
	vec4 a = framed(from);
	vec4 b = framed(to);
	vec4 here = mix(a, b, end);
	vec2 scale = 1.0 / abs(uStage.xy);
	vec2 along = (b.xy / b.w - a.xy / a.w) * scale;
	along /= max(length(along), 1e-6);
	vec2 normal = vec2(-along.y, along.x);
	float radius = aFrom.w / here.w;
	float pixel = 1.0 / uEye.w;
	float wide = max(radius, 0.5 * pixel) + pixel;
	here.xy += normal * side * wide / scale * here.w;
	vPlace = mix(from, to, end);
	vUp = to - from;
	vSide = vec3(normal, 0.0);
	vSkin = vec4(aSkin.yzw, radius / pixel);
	vAcross = side * wide / pixel;
	gl_Position = here;
}`;

export const STEEL = `${ROOM}${LIGHT}
in vec3 vPlace;
in vec3 vSide;
in vec3 vUp;
in vec4 vSkin;
in float vAcross;
out vec4 color;
void main() {
	float radius = vSkin.w;
	float wide = max(radius, 0.5);
	float cover = clamp(wide + 0.5 - abs(vAcross), 0.0, 1.0) * min(radius / 0.5, 1.0);
	if (cover < 0.004) discard;
	vec3 axis = normalize(vUp);
	vec3 view = normalize(uEye.xyz - vPlace);
	vec3 front = normalize(view - axis * dot(view, axis));
	vec3 side = cross(axis, front);
	side *= sign(dot(side.xy, vSide.xy) + 1e-6);
	float turn = clamp(vAcross / wide, -1.0, 1.0);
	vec3 normal = normalize(side * turn + front * sqrt(max(1.0 - turn * turn, 0.0)));
	vec3 toLamp = uLamp.xyz - vPlace;
	float square = dot(toLamp, toLamp);
	toLamp *= inversesqrt(square);
	float fall = uLamp.w / max(square, 0.02);
	float facing = max(dot(normal, toLamp), 0.0);
	float gleam = pow(max(dot(normal, normalize(toLamp + view)), 0.0), 24.0);
	vec3 seen = vSkin.xyz * (uLampColor.rgb * fall * (0.2 * facing + 0.5 * gleam) + uWall.rgb * uLampColor.rgb * uLamp.w * 0.1 + uRim.rgb * 0.5 * max(-normal.x * sign(uRest.x), 0.0));
	seen += uLampColor.rgb * uLamp.w * uLampColor.w * glowAlong(vPlace) * 0.3;
	color = vec4(developed(seen), 1.0) * cover;
}`;

export const BULB = `${ROOM}${HANGING}
out vec3 vAt;
void main() {
	vec2 at = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0;
	vec4 middle = framed(uLamp.xyz);
	vAt = vec3(at * 0.25, middle.w / uEye.w);
	vec2 down = normalize(uLamp.xy - uPivot.xy);
	vec2 side = vec2(-down.y, down.x);
	middle.xy += (side * vAt.x - down * vAt.y) * uStage.xy;
	middle.z = -0.9 * middle.w;
	gl_Position = middle;
}`;

export const GLASS = `${ROOM}${LIGHT}
in vec3 vAt;
out vec4 color;
float box(vec2 p, vec2 size, float bend) {
	vec2 q = abs(p) - size + bend;
	return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - bend;
}
vec4 over(vec4 under, vec3 light, float cover) {
	return mix(under, vec4(developed(light), 1.0), cover);
}
void main() {
	vec2 at = vAt.xy;
	float pixel = vAt.z;
	float r = length(at);
	float neck = box(at - vec2(0.0, 0.034), vec2(0.0125, 0.026), 0.003);
	float globe = r - 0.0295;
	float blend = clamp(0.5 + 0.5 * (neck - globe) / 0.026, 0.0, 1.0);
	float glass = mix(neck, globe, blend) - 0.026 * blend * (1.0 - blend);
	vec3 hot = uLampColor.rgb * uLamp.w;
	float away = max(glass, 0.0);
	float halo = 2.2 / (1.0 + pow(away / 0.0105, 2.0)) + 0.16 * exp(-away / 0.08);
	halo *= (1.0 - smoothstep(0.1, 0.24, r)) * mix(1.0, 0.6, smoothstep(0.02, 0.06, at.y));
	float shown = 1.0 - exp(-halo * (0.5 + 0.5 * uLamp.w));
	vec3 bloom = mix(pow(uLampColor.rgb, vec3(0.6)), vec3(1.0, 0.985, 0.95), smoothstep(0.5, 1.0, shown));
	vec4 result = vec4(bloom * shown, shown * 0.85);
	vec3 lit = (hot + 0.2 * max(hot.r, max(hot.g, hot.b))) * mix(9.0, 5.0, smoothstep(0.02, 0.058, at.y));
	result = over(result, lit, 1.0 - smoothstep(-3.5, 1.5, glass / pixel));
	result.rgb = max(result.rgb, bloom * shown);
	float turn = clamp(at.x / 0.0165, -1.0, 1.0);
	float front = sqrt(1.0 - turn * turn);
	float up = clamp((at.y - 0.057) / 0.0095, 0.0, 1.0);
	vec3 cap = vec3(0.95, 0.7, 0.38) * hot * mix(4.5, 0.35, sqrt(up)) * (0.35 + 0.65 * front) * (0.8 + 0.2 * sin(at.y * 2100.0));
	float onCap = clamp(0.5 - box(at - vec2(0.0, 0.0635), vec2(0.0128, 0.0065), 0.001) / pixel, 0.0, 1.0);
	result = over(result, cap, onCap);
	float edge = pow(abs(turn), 6.0);
	vec3 bakelite = hot * (0.006 + 1.1 * exp(-max(at.y - 0.0668, 0.0) / 0.0016) * (0.35 + 0.65 * front) + 0.05 * exp(-max(at.y - 0.067, 0.0) / 0.012) + 0.03 * exp(-25.0 * (turn + 0.45) * (turn + 0.45)) + 0.1 * edge * exp(-max(at.y - 0.067, 0.0) / 0.02));
	float socket = min(box(at - vec2(0.0, 0.086), vec2(0.0165, 0.0195), 0.004), box(at - vec2(0.0, 0.108), vec2(0.0085, 0.01), 0.003));
	float onSocket = clamp(0.5 - socket / pixel, 0.0, 1.0);
	color = over(result, bakelite, onSocket);
	color.rgb += (1.0 - color.rgb) * bloom * 0.42 * exp(-away / 0.012) * max(onCap, onSocket);
}`;
