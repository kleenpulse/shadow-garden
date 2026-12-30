export const VERTEX = `#version 300 es
layout(location = 0) in vec4 aPlace;
layout(location = 1) in vec4 aForm;
layout(location = 2) in vec4 aTint;
layout(location = 3) in vec4 aKind;
uniform vec2 uSize;
out vec4 vPlace;
out vec4 vForm;
out vec4 vTint;
out vec4 vKind;
void main() {
	vPlace = aPlace;
	vForm = aForm;
	vTint = aTint;
	vKind = aKind;
	gl_Position = vec4(aPlace.xy / uSize * vec2(2.0, -2.0) + vec2(-1.0, 1.0), 0.0, 1.0);
}`;

export const FRAGMENT = `#version 300 es
precision highp float;
in vec4 vPlace;
in vec4 vForm;
in vec4 vTint;
in vec4 vKind;
uniform vec3 uLamp;
uniform vec4 uPlate;
uniform vec3 uPulse;
out vec4 color;

vec3 encode(vec3 light) { return pow(clamp(light, 0.0, 1.0), vec3(0.4545)); }

float onPlate() {
	vec2 past = abs(vPlace.xy - uPlate.xy) - uPlate.zw + 8.0;
	return clamp(8.5 - length(max(past, 0.0)) - min(max(past.x, past.y), 0.0), 0.0, 1.0);
}

float reach(float away) { return 0.5 + 0.5 * tanh(1.3 * away); }

float pixel(float value) { return max(length(vec2(dFdx(value), dFdy(value))), 0.0001); }

vec3 rubber(vec3 body, float toLamp, float glance, float facing) {
	float lit = clamp(toLamp * 0.84 + 0.16, 0.0, 1.0);
	vec3 light = body * (0.03 + 1.02 * lit * lit) * mix(0.42, 1.0, smoothstep(0.0, 0.75, facing));
	light += body * 0.3 * pow(1.0 - facing, 3.0) * (1.0 - lit);
	return light + 0.66 * pow(glance, 90.0) + 0.09 * pow(glance, 12.0);
}

vec3 metal(vec3 normal, vec3 lamp) {
	vec3 mirror = vec3(2.0 * normal.z * normal.xy, 2.0 * normal.z * normal.z - 1.0);
	float sky = clamp(0.5 - 0.5 * mirror.y, 0.0, 1.0);
	float box = smoothstep(0.62, 0.98, dot(mirror, lamp));
	return vec3(0.9, 0.94, 1.0) * (0.035 + 0.5 * sky * sky + 0.95 * box);
}

vec4 shadow() {
	float away = abs(vPlace.z);
	float soft = vForm.y;
	float dark = reach((vForm.x - away) / soft) - reach((-vForm.x - away) / soft);
	dark *= reach(vPlace.w / soft) * reach((vForm.z - vPlace.w) / soft);
	return vec4(0.0, 0.0, 0.0, dark * vTint.a * onPlate());
}

vec3 inside(float share, float facing) {
	if (vKind.y < 0.5) return vec3(0.0);
	float away = (fract((share - vKind.z) * vKind.y + 0.5) - 0.5) / vKind.y;
	float from = share - away;
	float strength = clamp(min(from, 1.0 - from) * 12.0, 0.0, 1.0);
	float far = away * vKind.w;
	return strength * (vTint.rgb * exp(-far * far / 1100.0) * (0.5 + 1.7 * facing) + uPulse * exp(-far * far / 240.0) * facing * facing * 1.8);
}

vec4 cable() {
	float across = clamp(vPlace.z, -1.0, 1.0);
	float facing = sqrt(1.0 - across * across);
	float cover = clamp((1.0 - abs(vPlace.z)) / pixel(vPlace.z) + 0.5, 0.0, 1.0);
	float glance = max(across * vForm.z + facing * vForm.w, 0.0);
	vec3 light = rubber(vTint.rgb, across * vForm.x + facing * vForm.y, glance, facing);
	return vec4(encode(light + inside(vPlace.w, facing)), 1.0) * cover * vTint.a;
}

vec4 rod() {
	vec2 p = vPlace.zw;
	float size = vForm.x;
	float steep = clamp(length(vKind.yz), 0.001, 0.9999);
	vec2 along = vKind.yz / max(length(vKind.yz), 0.001);
	float open = sqrt(1.0 - steep * steep);
	float px = pixel(p.y);
	float radius = vForm.z;
	float at = 0.0;
	float root = 0.0;
	for (int i = 0; i < 3; i++) {
		root = sqrt(max(radius * radius - p.y * p.y, 0.0));
		at = clamp((p.x + open * root) / steep, 0.0, size);
		radius = mix(vForm.y, vForm.z, at / size);
	}
	vec2 foot = vec2(p.x / open, p.y);
	vec2 face = vec2((p.x - size * steep) / open, p.y);
	float rim = length(face);
	float back = (vForm.y - length(foot)) * length(foot) / max(length(vec2(foot.x / open, foot.y)), 0.001);
	float front = (vForm.z - rim) * rim / max(length(vec2(face.x / open, face.y)), 0.001);
	float side = min(radius - abs(p.y), min(p.x, size * steep - p.x));
	float cover = clamp(max(side, max(back, front)) / px + 0.5, 0.0, 1.0);

	vec3 axis = vec3(along * steep, open);
	vec3 inward = vec3(along * open, -steep);
	vec3 sideways = vec3(-along.y, along.x, 0.0);
	vec3 outward = (inward * face.x + sideways * face.y) / max(rim, 0.001);
	vec3 cap = normalize(axis + outward * smoothstep(0.7, 1.0, rim / vForm.z) * 1.3);
	float rib = 22.0 / size;
	float slope = (vForm.y - vForm.z) / size + vKind.w * sin(at * rib) * (1.0 - smoothstep(0.4, 1.2, rib * px / steep));
	vec3 wall = normalize((sideways * p.y - inward * root) / max(radius, 0.001) + axis * slope);
	vec3 normal = mix(wall, cap, clamp(front / px + 0.5, 0.0, 1.0));
	normal = normalize(normal);
	vec3 lamp = normalize(vec3(uLamp.xy - vPlace.xy, uLamp.z));
	float glance = max(dot(normal, normalize(lamp + vec3(0.0, 0.0, 1.0))), 0.0);
	vec3 light = vForm.w > 0.5 ? metal(normal, lamp) : rubber(vTint.rgb, dot(normal, lamp), glance, max(normal.z, 0.0));
	return vec4(encode(light), 1.0) * cover * vTint.a;
}

vec4 glow() {
	float away = dot(vPlace.zw, vPlace.zw);
	float level = pow(max(1.0 - away, 0.0), 2.0) * exp(-vForm.x * away) * vTint.a;
	if (vForm.y > 0.5) return vec4(vTint.rgb, 0.8) * level * onPlate();
	return vec4(vTint.rgb, 0.25) * level;
}

vec4 ball() {
	float away = length(vPlace.zw);
	float facing = sqrt(max(1.0 - away * away, 0.0));
	vec3 normal = vec3(vPlace.zw, facing);
	vec3 lamp = normalize(vec3(uLamp.xy - vPlace.xy, uLamp.z));
	float glance = max(dot(normal, normalize(lamp + vec3(0.0, 0.0, 1.0))), 0.0);
	float cover = clamp((1.0 - away) / pixel(vPlace.z) + 0.5, 0.0, 1.0);
	vec3 light = rubber(vTint.rgb, dot(normal, lamp), glance, facing) + inside(vForm.x, facing);
	return vec4(encode(light), 1.0) * cover * vTint.a;
}

vec4 sheen() {
	float at = vPlace.z + vPlace.w * 0.12;
	float band = exp(-at * at * 42.0);
	float shade = smoothstep(0.12, 0.9, abs(at));
	return vec4(vec3(0.115 * band), 0.115 * band + 0.2 * shade) * onPlate();
}

vec4 lamp() {
	float away = length(vPlace.zw);
	float cover = clamp((vForm.x - away) / pixel(vPlace.z) + 0.5, 0.0, 1.0);
	float level = vForm.y;
	vec3 light = vTint.rgb * cover * (0.2 + 0.8 * level) + cover * level * 0.7 * exp(-away * away / (vForm.x * vForm.x * 0.3));
	float halo = exp(-away * away / (vForm.x * vForm.x * 5.0)) * (1.0 - smoothstep(2.0, 6.0, away / vForm.x));
	return vec4(light + vTint.rgb * halo * level * 0.55, cover);
}

float dice(float cell) { return fract(sin(cell * 12.71 + 3.1) * 4375.85) * 2.0 - 1.0; }

vec4 screen() {
	float kind = vForm.w;
	float share = vPlace.z / vForm.x;
	float turn = share * vKind.z - vKind.y;
	float cycle = vForm.x / vKind.z;
	float phase = fract(turn);
	float here;
	float there = 0.0;
	float slope = 0.0;
	float jump = 99.0;
	if (kind < 0.5) {
		here = sin(phase * 6.2832);
		slope = cos(phase * 6.2832) * 6.2832;
	} else if (kind < 1.5) {
		here = 1.0 - 2.0 * phase;
		there = phase < 0.5 ? -1.0 : 1.0;
		slope = -2.0;
		jump = min(phase, 1.0 - phase) * cycle;
	} else if (kind < 2.5) {
		here = phase < 0.5 ? 1.0 : -1.0;
		there = -here;
		jump = min(abs(phase - 0.5), min(phase, 1.0 - phase)) * cycle;
	} else if (kind < 3.5) {
		here = 1.0 - 4.0 * abs(phase - 0.5);
		slope = phase < 0.5 ? 4.0 : -4.0;
	} else {
		float cell = floor(turn * 14.0);
		float part = fract(turn * 14.0);
		here = dice(cell);
		there = dice(cell + (part < 0.5 ? -1.0 : 1.0));
		jump = min(part, 1.0 - part) * cycle / 14.0;
	}
	float tall = vForm.z;
	float y = -vPlace.w;
	float near = abs(y - here * tall) / length(vec2(1.0, slope * tall / cycle));
	if (jump < 98.0) near = min(near, length(vec2(jump, max(max(y - max(here, there) * tall, min(here, there) * tall - y), 0.0))));
	float inside = smoothstep(0.0, 0.14, share) * (1.0 - smoothstep(0.86, 1.0, share));
	float level = clamp((0.65 - near) / vKind.w + 0.5, 0.0, 1.0) + 0.34 * exp(-near * near / 5.0) + 0.1 * exp(-near / 3.0);
	return vec4(vTint.rgb * level * inside * vTint.a, 0.0);
}

void main() {
	if (vKind.x < 0.5) color = shadow();
	else if (vKind.x < 1.5) color = cable();
	else if (vKind.x < 2.5) color = rod();
	else if (vKind.x < 3.5) color = glow();
	else if (vKind.x < 4.5) color = lamp();
	else if (vKind.x < 5.5) color = screen();
	else if (vKind.x < 6.5) color = ball();
	else color = sheen();
}`;
