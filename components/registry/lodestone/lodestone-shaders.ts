const SEGMENTS = 4;
export const RIBBON = (SEGMENTS + 1) * 2;
export const KNOCKS = 5;
const FALL_TIME = 0.3;
export const MEMORY_WIDTH = 512;

const HEAD = `#version 300 es
precision highp float;
precision highp int;
`;

const DICE = `
vec4 dice(uint seed) {
	uint n = seed * 747796405u + 2891336453u;
	n = ((n >> ((n >> 28u) + 4u)) ^ n) * 277803737u;
	n = (n >> 22u) ^ n;
	return vec4(n & 255u, (n >> 8u) & 255u, (n >> 16u) & 255u, n >> 24u) / 255.0;
}`;

const KNOCKING = `
uniform float uTime;
uniform float uWave;
uniform int uAlive;
uniform vec4 uKnocks[${KNOCKS}];
float sinceKnock(int i, vec2 at) { return uTime - uKnocks[i].z - distance(at, uKnocks[i].xy) / uWave; }`;

const FIELD = `
uniform sampler2D uField;
uniform vec2 uCover;
uniform vec4 uPoles;
uniform vec2 uMagnet;
vec3 fieldAt(vec2 at) {
	vec3 letters = textureLod(uField, at / uCover, 0.0).xyz;
	vec2 toNorth = at - uPoles.xy;
	vec2 toSouth = at - uPoles.zw;
	float north = dot(toNorth, toNorth) + uMagnet.x * uMagnet.x;
	float south = dot(toSouth, toSouth) + uMagnet.x * uMagnet.x;
	north = uMagnet.y / (north * sqrt(north));
	south = uMagnet.y / (south * sqrt(south));
	return letters + vec3(toNorth * north - toSouth * south, uMagnet.x * (north - south));
}`;

export const STEP_VERTEX = `${HEAD}
layout(location = 0) in vec4 aPose;
layout(location = 1) in vec4 aShape;
layout(location = 2) in vec4 aGlide;
layout(location = 3) in vec4 aHome;
layout(location = 4) in vec4 aFall;
layout(location = 5) in vec4 aTuft;
layout(location = 6) in vec4 aOrigin;
uniform highp sampler2D uMemory;
uniform float uGrowth;
uniform bool uIsFirst;
uniform float uStep;
uniform float uFriction;
uniform float uHeal;
uniform vec2 uFront;
uniform float uShake;
uniform float uSlide;
uniform vec3 uGrasp;
out vec4 vPose;
out vec4 vShape;
out vec4 vGlide;
${DICE}
${KNOCKING}
${FIELD}
const float PI = 3.14159265;

float toward(float rate) { return 1.0 - exp(-rate * uStep); }

float turnTo(vec2 way, float angle) {
	return mod(atan(way.y, way.x + 1e-6) - angle + PI * 0.5, PI) - PI * 0.5;
}

float looseAt(vec2 at) {
	float loose = uShake;
	for (int i = 0; i < uAlive; i++) {
		float since = sinceKnock(i, at);
		if (since > 0.0) loose = max(loose, uKnocks[i].w * exp(-7.0 * since));
	}
	return loose;
}

vec4 recall(int part) {
	int origin = int(aOrigin.x);
	return texelFetch(uMemory, ivec2((origin % ${MEMORY_WIDTH}) * 3 + part, origin / ${MEMORY_WIDTH}), 0);
}

void main() {
	uint seed = floatBitsToUint(aFall.w);
	vec4 luck = dice(seed);
	vec4 pose = aPose;
	vec4 shape = aShape;
	vec4 glide = aGlide;
	if (uIsFirst) {
		pose = vec4(aFall.xy, luck.y * 2.0 * PI, 0.0);
		shape = vec4(0.0, 0.0, 0.08, 0.0);
		glide = vec4(0.0, 0.0, 0.0, aHome.w);
		if (uGrowth > 0.0 && aOrigin.x >= 0.0) {
			pose = recall(0);
			pose.xy = pose.xy * uGrowth + aOrigin.zw;
			shape = recall(1);
			shape.xyz *= vec3(1.0 / aOrigin.y, 1.0 / aOrigin.y, aOrigin.y);
			glide = recall(2) * vec4(uGrowth, uGrowth, 1.0, uGrowth);
		}
	}

	vec2 home = aHome.xy;
	vec2 offset = pose.xy;
	float angle = pose.z;
	float spin = pose.w;
	float reach = shape.z;
	vec2 speed = glide.xy;
	float held = glide.z;

	vec2 at = home + offset;
	vec2 along = vec2(cos(angle), sin(angle));
	vec2 beside = vec2(-along.y, along.x);
	float probe = max(0.02, 0.25 * aHome.z * reach);
	vec3 here = fieldAt(at);
	vec3 ahead = fieldAt(at + along * probe);
	vec3 behind = fieldAt(at - along * probe);
	vec3 left = fieldAt(at + beside * probe);
	vec3 right = fieldAt(at - beside * probe);
	float strength = length(here);
	float level = length(here.xy);
	float grip = level / (level + 0.2);
	float loose = looseAt(at);
	float called = smoothstep(0.0, 1.0, (uFront.x - uFront.y * home.x) * 1.5);

	float crooked = (luck.x + luck.y - 1.0) * 0.28;
	float lean = turnTo(here.xy, angle - crooked);
	float shiver = dice(seed + uint(uTime * 24.0)).x - 0.5;
	float torque = 520.0 * grip * sqrt(grip) * called * sin(2.0 * lean) + 260.0 * loose * shiver * (1.0 - 0.6 * grip);
	float drag = 42.0 * uFriction * (1.0 - loose);
	bool sticks = abs(torque) < drag && abs(spin) < 0.6;
	spin = sticks ? 0.0 : (spin + torque * uStep - sign(spin) * min(0.5 * drag * uStep, abs(spin))) * exp(-15.0 * uStep);
	angle = mod(angle + spin * uStep, 2.0 * PI);

	vec2 middle = 0.5 * (uPoles.xy + uPoles.zw);
	vec2 bar = normalize(uPoles.xy - uPoles.zw + vec2(1e-6, 0.0));
	float away = distance(at, middle);
	if (aTuft.z >= uGrasp.x) held = 0.0;
	else if (away < uGrasp.y * (0.55 + 0.9 * luck.z)) held = 1.0;
	vec2 tuft = middle + (bar * aTuft.x + vec2(-bar.y, bar.x) * aTuft.y) * uGrasp.z - home;

	vec2 climb = along * (dot(ahead, ahead) - dot(behind, behind)) + beside * (dot(left, left) - dot(right, right));
	float steep = length(climb);
	float pull = 0.2 * uSlide * called * exp(-2.0 * away * away) * min(1.0, 2.0 * uMagnet.y) * (1.0 - exp(-2.2 * steep));
	vec2 goal = held > 0.5 ? tuft : mix(aFall.xy, climb / (steep + 1e-6) * pull, called);
	float pace = held > 0.5 ? mix(24.0, 8.0, min(1.0, length(aTuft.xy))) : max(uHeal * mix(1.4, 11.0, grip * grip), 16.0 * loose);
	bool sits = distance(goal, offset) + 9.0 * loose < 0.012 * uFriction && dot(speed, speed) < 0.01;
	speed = sits ? vec2(0.0) : speed + ((goal - offset) * pace - 1.7 * speed) * pace * uStep;
	offset += speed * uStep;

	vec2 bend = vec2(turnTo(ahead.xy, angle + lean), -turnTo(behind.xy, angle + lean)) * 0.5 * aHome.z / probe;
	float straight = min(1.0, 0.7 / max(0.1, max(abs(bend.x), abs(bend.y))));
	float aligned = smoothstep(0.35, 0.9, cos(lean) * cos(lean));
	float linked = mix(0.08, 1.0, smoothstep(0.01, 0.17, strength) * aligned * straight) * (1.0 - 0.5 * loose);
	reach += (linked - reach) * toward(linked > reach ? 9.0 : mix(0.8 * uHeal, 18.0, loose)) * called;
	float facing = dot(along, here.xy) < 0.0 ? -1.0 : 1.0;
	float lift = here.z / (strength + 1e-6) * facing * smoothstep(0.1, 0.6, strength);
	vec3 bow = vec3(shape.xy, shape.w);
	bow += (vec3(clamp(bend, -1.4, 1.4), lift) - bow) * toward(12.0) * called;

	vPose = vec4(offset, angle, spin);
	vShape = vec4(bow.xy, reach, bow.z);
	vGlide = vec4(speed, held, glide.w + (aHome.w - glide.w) * toward(9.0) * called);
	gl_Position = vec4(0.0);
	gl_PointSize = 1.0;
}`;

export const STEP_FRAGMENT = `${HEAD}
out vec4 color;
void main() { color = vec4(0.0); }`;

export const STRAND_VERTEX = `${HEAD}
layout(location = 0) in vec4 aPose;
layout(location = 1) in vec4 aShape;
layout(location = 2) in vec4 aGlide;
layout(location = 3) in vec4 aHome;
layout(location = 4) in vec4 aFall;
layout(location = 5) in vec4 aTuft;
uniform vec2 uSheet;
uniform vec2 uSun;
uniform float uPixels;
uniform float uThinnest;
uniform float uPour;
out vec2 vAt;
out float vLit;
flat out vec4 vStrand;
flat out vec3 vCut;
${DICE}
${KNOCKING}

float heightAt(vec2 at, float luck) {
	float hop = 0.0;
	for (int i = 0; i < uAlive; i++) {
		float share = clamp(sinceKnock(i, at) / (0.2 + 0.2 * luck), 0.0, 1.0);
		float force = uKnocks[i].w * (0.7 + 0.5 * exp(-distance(at, uKnocks[i].xy)));
		hop = max(hop, force * 4.0 * share * (1.0 - share));
	}
	float landed = clamp((uPour - aFall.z) / ${FALL_TIME}, 0.0, 1.0);
	return hop * (0.08 + 0.17 * luck) + (1.0 - landed * landed) * 1.1;
}

void main() {
	bool isShadow = gl_VertexID < ${RIBBON};
	int corner = gl_VertexID % ${RIBBON};
	float share = float(corner / 2) / ${SEGMENTS}.0 * 2.0 - 1.0;
	float side = float(corner % 2) * 2.0 - 1.0;

	vec4 luck = dice(floatBitsToUint(aFall.w));
	vec2 at = aHome.xy + aPose.xy;
	float high = heightAt(at, luck.w);
	float halfLength = 0.5 * aHome.z;
	float sliver = 0.022 + 0.02 * luck.z;
	float links = max(0.0, aShape.z * halfLength / sliver - 0.5);
	float s = share * (links + 1.1) * sliver;

	float turned = clamp((s > 0.0 ? aShape.x : aShape.y) * s / halfLength, -1.6, 1.6);
	float chord = s * (1.0 - turned * turned / 24.0);
	vec2 along = vec2(cos(aPose.z + turned), sin(aPose.z + turned));
	float slope = aShape.w;
	float lying = sqrt(max(0.25, 1.0 - slope * slope));
	vec2 onCurve = at + chord * lying * vec2(cos(aPose.z + 0.5 * turned), sin(aPose.z + 0.5 * turned));
	float rise = high + max(0.0, abs(slope) * (s * sign(slope) + (links + 0.5) * sliver));

	float wide = 0.5 * max(aGlide.w * uPixels, uThinnest) * mix(0.7, 1.0, aShape.z);
	float pale = min(1.0, aGlide.w / 0.0036);
	float soft = 0.7 + 0.16 * rise * uPixels;
	float room = isShadow ? 0.7 * wide + 0.6 * soft + 0.3 : 1.75 * wide + 0.6;
	vec2 thrown = isShadow ? uSun * (rise + 0.8 * aGlide.w) : vec2(0.0, -0.55 * high);
	vec2 place = onCurve + thrown + vec2(-along.y, along.x) * side * room / uPixels;
	float seen = pale < 1.0 ? 0.0 : aTuft.w < 0.72 ? 1.0 : smoothstep(0.01, 0.08, length(aPose.xy) + high);
	if (uPour < aFall.z || (isShadow && seen == 0.0)) place = vec2(-1e4);

	float dark = 0.34 * seen * min(1.0, 2.0 * wide / soft) * (1.0 - smoothstep(0.15, 0.5, high));
	float sunny = dot(vec2(along.y, -along.x), uSun);
	vec3 halfway = normalize(normalize(vec3(-uSun, 0.25)) + vec3(0.0, 0.0, 1.0));
	vLit = dot(vec3(along * lying, slope), halfway);
	vAt = vec2(s / sliver, side * room);
	vStrand = vec4(wide, links, isShadow ? soft : 0.0, isShadow ? dark : sunny);
	vCut = vec3(floor(luck.x * 15.9) + 0.5, aTuft.w, pale);
	vec2 screen = place / uSheet * 2.0 - 1.0;
	gl_Position = vec4(screen.x, -screen.y, 0.0, 1.0);
}`;

export const STRAND_FRAGMENT = `${HEAD}
in vec2 vAt;
in float vLit;
flat in vec4 vStrand;
flat in vec3 vCut;
uniform sampler2D uSlivers;
uniform vec3 uIron;
uniform vec3 uGlint;
uniform vec3 uShade;
out vec4 color;

void main() {
	float ends = clamp((vStrand.y + 0.6 - abs(vAt.x)) * 1.6, 0.0, 1.0);
	if (vStrand.z > 0.0) {
		float shade = clamp(0.5 + (0.7 * vStrand.x - abs(vAt.y)) / vStrand.z, 0.0, 1.0) * ends * vStrand.w;
		color = vec4(uShade * shade, shade);
		return;
	}
	vec3 cut = textureLod(uSlivers, vec2((vAt.x + vCut.x) / 16.0, vCut.y), 0.0).rgb;
	float wide = 1.4 * vStrand.x * cut.r * ends;
	float across = vAt.y - 0.7 * vStrand.x * (cut.g - 0.5);
	float ink = clamp(wide - abs(across) + 0.5, 0.0, 1.0) * clamp(2.0 * wide, 0.0, 1.0) * vCut.z;
	float ridge = max(0.0, 1.0 - abs(across / max(wide, 1.0) - 0.4 * vStrand.w));
	float lit = vLit + (cut.b - 0.5) * 0.2;
	float shine = pow(max(0.0, 1.0 - lit * lit), 12.0) * ridge;
	vec3 iron = uIron * (0.45 + 0.6 * cut.b + 0.5 * ridge) + uGlint * shine * (0.6 + 0.9 * cut.b);
	color = vec4(iron * ink, ink);
}`;

export const SCREEN_VERTEX = `${HEAD}
void main() {
	vec2 corner = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
	gl_Position = vec4(corner * 2.0 - 1.0, 0.0, 1.0);
}`;

export const PAPER_FRAGMENT = `${HEAD}
uniform sampler2D uGrain;
uniform vec2 uSheet;
uniform vec4 uPoles;
uniform vec2 uSun;
uniform vec2 uBeneath;
uniform float uPixels;
uniform float uRatio;
uniform vec3 uPaper;
out vec4 color;

void main() {
	vec2 at = vec2(gl_FragCoord.x, uSheet.y * uPixels - gl_FragCoord.y) / uPixels;
	vec2 place = gl_FragCoord.xy / (256.0 * uRatio);
	float fiber = textureLod(uGrain, place, 0.0).r - 0.5;
	float cloud = 0.25 * (sin(4.0 * place.x + 1.7 * sin(2.9 * place.y)) + sin(4.6 * place.y + 1.3 * sin(2.3 * place.x)));
	vec3 sheet = uPaper * (1.02 + 0.09 * fiber + 0.024 * cloud - 0.04 * dot(at / uSheet, vec2(0.45, 0.55)));
	vec2 rim = min(at, uSheet - at) * uPixels / (48.0 * uRatio);
	sheet = mix(uPaper, sheet, smoothstep(0.0, 1.0, min(rim.x, rim.y)));
	vec2 bar = uPoles.zw - uPoles.xy;
	vec2 from = at - uPoles.xy;
	vec2 away = from - bar * clamp(dot(from, bar) / dot(bar, bar), 0.0, 1.0);
	sheet *= 1.0 - 0.09 * uBeneath.x * (1.0 - smoothstep(0.05, 0.16, length(away)));
	away /= 0.17;
	sheet *= 1.0 - 0.2 * uBeneath.y * dot(away, uSun) * exp(-dot(away, away));
	float dither = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5;
	color = vec4(sheet + dither / 255.0, 1.0);
}`;
