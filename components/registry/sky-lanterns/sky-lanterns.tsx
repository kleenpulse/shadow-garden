"use client";

import { memo, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useAnimationLoop, type Metrics } from "@/hooks/use-animation-loop";

// A night lake with paper lanterns rising off it, beside left-aligned copy.
//
// THE LANTERNS. Each one is a quad that turns to face the camera about its
// vertical axis, shaded as a lit paper shell: a hot mouth where the flame is,
// warm paper above it, darker shoulders. They are drawn three times from one
// instance buffer. First the shells, written to depth with alpha to coverage,
// so they sort themselves and still have soft edges. Then a larger additive
// quad per lantern for the glow, depth tested against the shells but never
// written, so a glow can be hidden by a nearer lantern and can never hide
// one. Last, the same lanterns mirrored under the water as a stretched,
// shearing smear of light.
//
// A PATH, AND A KNOCK OFF IT. Where a lantern would be if nothing touched it
// is a function of one wrapped phase and its own seed, worked out in the
// vertex shader: where it started, how far up it is, how far the wind has
// leaned it. Every lantern climbs a whole number of times per cycle, so the
// phase can wrap without a single one jumping, and no value in the shader
// ever grows with time. On top of that path each lantern carries an offset
// and a tilt. Those are the only simulated state, and they go back to zero
// each time the lantern leaves the water.
//
// THE POINTER IS A SOLID THING. The loop works out the same path on the CPU,
// sweeps the pointer's travel since the last frame across the lanterns as
// discs on the screen, and hits the nearest one under it. The blow is a
// collision, not a shove: it acts along the line from the point of contact to
// the middle of the lantern, and only on the speed the two are closing at. A
// hit through the middle sends the lantern the way the pointer was going, a
// graze sends it sideways and spins it, and a lantern already moving away
// faster than the pointer is not hit again. Paper is light, so the air takes
// a fast lantern down hard and lets a slow one drift. A knocked lantern
// swings with its top trailing and rights itself, bounces off the water, and
// hands some of its speed to a lantern it runs into.
//
// A CLICK lets go of a cluster from the water under the pointer. Those are a
// small second pool in the same buffer, placed from the age of the click that
// owns them.
//
// THE CAMERA orbits the middle of the cloud. Drag turns it, a release coasts,
// and the pitch is held between "just above the water" and "looking down on
// the lake". The pointer hits lanterns on hover and turns the camera on drag,
// so looking around never disturbs the scene by accident.
//
// The sky, the hills and the water are one fullscreen fragment shader. The
// water is a mirror with ripples: it reflects that same sky function along a
// disturbed ray.

export interface SkyLanternsProps {
	/** Headline, left-aligned over the scene. */
	title?: string;
	/** One or two lines under the headline. */
	subtitle?: string;
	/** Label of the button. Leave it out for no button. */
	ctaLabel?: string;
	ctaHref?: string;
	onCtaClick?: () => void;
	/** How many lanterns are in the air, in fixed steps. Each step rebuilds them. */
	count?: "150" | "300" | "600";
	/** The paper. */
	lanternColor?: string;
	/** The flame, and the light it throws. */
	glowColor?: string;
	/** The sky overhead. */
	skyColor?: string;
	/** The lake. */
	waterColor?: string;
	/** How fast the lanterns climb. 0 holds them in the air. */
	rise?: number;
	/** How much each flame wavers. */
	flicker?: number;
	/** How far the wind leans the lanterns as they climb. */
	wind?: number;
	/** Mist in the air. More mist gives each lantern a bigger glow. */
	haze?: number;
	/** How strong the reflections on the water are. */
	reflection?: number;
	/** Turn slowly while nothing is held. */
	autoRotate?: boolean;
	/** The camera leans toward the pointer. */
	parallax?: boolean;
	/** Halt the scene where it is. */
	paused?: boolean;
	/** A still scene. The pointer and the drag still answer. */
	reducedMotion?: boolean;
	className?: string;
}

export type SkyLanternsCount = NonNullable<SkyLanternsProps["count"]>;

type RGB = [number, number, number];
type Vec3 = [number, number, number];

const TAU = Math.PI * 2;

/** Seconds in one cycle of the rise phase at speed 1. */
const CYCLE = 780;
/** Whole climbs per cycle: the slowest lantern takes 130s, the fastest 60s. */
const LAPS_MIN = 6;
const LAPS_SPAN = 8;
/** Radius of the lake the lanterns rise from, and how high they go. */
const FIELD = 24;
const TOP = 26;

/** Clusters let go by a click. */
const BURSTS = 4;
const PER_BURST = 14;
const BURST_LIFE = 32;

const TARGET_Y = 4.5;
const DIST = 16;
const ELEV_MIN = -0.2;
const ELEV_MAX = 0.45;
const ELEV_REST = -0.13;
const IDLE_SPIN = 0.035;
const DRAG_PX = 6;
const FOG_K = 0.03;
/** The bearing the wind blows across the lake. */
const WIND_X = 0.82;
const WIND_Z = 0.57;

/** A lantern is hit as a ball this many times its size in radius. */
const BODY = 0.44;
/** The tip of the pointer, in half frame heights. About four pixels. */
const TIP = 0.012;
/** Nearer than this a lantern is an out-of-focus disc and cannot be hit. */
const NEAR = 5;
/** Below this a lantern is too faint to hit, and at nothing it is reset. */
const SOLID = 0.25;
/** What the pointer weighs next to a lantern, which weighs its size squared. */
const HAND_MASS = 1.2;
/** Paper gives: a blow keeps about a third of its bounce. */
const RESTITUTION = 0.35;
/** How much of a glancing blow grips the paper instead of sliding off. */
const FRICTION = 0.3;
/** Air drag: a steady part, and a part that grows with speed. */
const DRAG = 1.4;
const DRAG_FAST = 0.4;
/** The fastest the pointer counts as moving, in world units a second. */
const MAX_HIT = 24;
/** How far a hit carries the lantern away from the eye, next to across. */
const DEPTH_PUSH = 0.3;
/** Spin from a glancing blow, and the swing that rights a lantern after. */
const SPIN = 0.35;
const SWING_STIFFNESS = 30;
const SWING_DAMPING = 2.2;
const SWING_LEAN = 0.05;
/** The lowest a knocked lantern can go before it bounces off the water. */
const WATER = 0.35;

const COUNTS: Record<string, number> = { "150": 150, "300": 300, "600": 600 };

const LENS_NEAR = 0.1;
const LENS_FAR = 160;
const HIT_STRIDE = 5;
const SHELL = 0;
const HALO = 1;
const MIRROR = 2;
const QUAD = new Float32Array([-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1]);
const BLACK: RGB = [0, 0, 0];
const CSS_STOPS = 10;
const LANDSCAPE_FROM = 0.9999;
const HUGE_IF_LANDSCAPE = `(100cqw - 100cqh * ${LANDSCAPE_FROM}) * 1e6`;
const CSS_HORIZON = `min(66.2cqh, max(49.5cqh, 45cqh + 10cqw, ${HUGE_IF_LANDSCAPE}))`;
const TEXT_WAIT_MS = 1500;

function hexToRgb01(hex: string): RGB {
	const raw = hex.trim().replace(/^#/, "");
	const full =
		raw.length === 3
			? raw
					.split("")
					.map((c) => c + c)
					.join("")
			: raw;
	if (!/^[0-9a-f]{6}$/i.test(full)) return [1, 1, 1];
	const n = parseInt(full, 16);
	return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

function mixRgb(a: ArrayLike<number>, b: ArrayLike<number>, k: number): RGB {
	return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
}

function addRgb(a: ArrayLike<number>, b: ArrayLike<number>, k: number): RGB {
	return [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
}

function cssRgb(color: ArrayLike<number>): string {
	return `rgb(${Array.from(color, (c) => (c * 255).toFixed(1)).join(" ")})`;
}

function clamp(v: number, lo: number, hi: number): number {
	return v < lo ? lo : v > hi ? hi : v;
}

/** The GLSL one, so the path worked out here matches the shader's. */
function smoothstep(a: number, b: number, x: number): number {
	const t = clamp((x - a) / (b - a), 0, 1);
	return t * t * (3 - 2 * t);
}

/** Deterministic PRNG: the same count always gives the same sky. */
function mulberry32(seed: number) {
	let a = seed | 0;
	return () => {
		a = (a + 0x6d2b79f5) | 0;
		let t = Math.imul(a ^ (a >>> 15), 1 | a);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

/**
 * Per-lantern data. `home` is x, z, size and climbs per cycle; `seed` is
 * three phases and the click cluster the lantern belongs to, or -1.
 */
function buildLanterns(count: number) {
	const total = count + BURSTS * PER_BURST;
	const home = new Float32Array(total * 4);
	const seed = new Float32Array(total * 4);
	const rand = mulberry32(0x1a27 + count);
	for (let i = 0; i < count; i++) {
		const j = i * 4;
		const a = rand() * TAU;
		// Denser toward the middle, with a thin scatter out to the edge.
		const r = FIELD * Math.pow(rand(), 0.75);
		home[j] = Math.cos(a) * r;
		home[j + 1] = Math.sin(a) * r;
		home[j + 2] = 0.6 + rand() * 0.4;
		home[j + 3] = LAPS_MIN + Math.floor(rand() * LAPS_SPAN);
		seed[j] = rand();
		seed[j + 1] = rand();
		seed[j + 2] = rand();
		seed[j + 3] = -1;
	}
	for (let b = 0; b < BURSTS; b++) {
		for (let k = 0; k < PER_BURST; k++) {
			const j = (count + b * PER_BURST + k) * 4;
			const a = rand() * TAU;
			const r = 1.8 * Math.sqrt(rand());
			home[j] = Math.cos(a) * r;
			home[j + 1] = Math.sin(a) * r;
			home[j + 2] = 0.6 + rand() * 0.35;
			home[j + 3] = 0;
			seed[j] = rand();
			seed[j + 1] = rand();
			seed[j + 2] = rand();
			seed[j + 3] = b;
		}
	}
	return { home, seed };
}

const HASH = `
vec2 hash22(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  q += dot(q, q.yzx + 33.33);
  return fract((q.xx + q.yz) * q.zy);
}
`;

const SKY_VERT = `#version 300 es
out vec2 vNdc;
void main() {
  vNdc = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2) * 2.0 - 1.0;
  gl_Position = vec4(vNdc, 0.0, 1.0);
}
`;

const SKY_FRAG = `#version 300 es
precision highp float;
in vec2 vNdc;
uniform vec3 uCamPos;
uniform vec3 uRight;
uniform vec3 uUp;
uniform vec3 uFwd;
uniform float uTanHalf;
uniform float uAspect;
uniform vec2 uShift;
uniform vec3 uSky;
uniform vec3 uWater;
uniform vec3 uLantern;
uniform vec3 uHorizon;
uniform float uTwinkle;
uniform float uRipA;
uniform float uRipB;
uniform float uHaze;
uniform float uReflect;
uniform float uFogK;
out vec4 fragColor;
${HASH}

// Whole-number frequencies only, so the ridge meets itself where the angle wraps.
float ridge(float a, float s) {
  return 0.034 * s
    + 0.022 * s * sin(a * 3.0 + 1.0 + s)
    + 0.016 * s * sin(a * 7.0 + 2.3 * s)
    + 0.009 * sin(a * 13.0 + 0.7)
    + 0.005 * sin(a * 29.0 + s * 4.0);
}

float stars(vec3 d) {
  vec2 uv = vec2(atan(d.z, d.x), asin(clamp(d.y, -1.0, 1.0))) * 58.0;
  vec2 id = floor(uv);
  vec2 f = fract(uv) - 0.5;
  vec2 h = hash22(id);
  vec2 off = (hash22(id + 17.0) - 0.5) * 0.6;
  vec2 q = f - off;
  float tw = 0.72 + 0.28 * sin(uTwinkle * (1.0 + floor(h.y * 3.0)) + h.y * 40.0);
  return step(0.86, h.x) * tw * (1.0 - smoothstep(0.0, 0.012, dot(q, q))) * (0.3 + 0.7 * h.y);
}

vec3 sky(vec3 d) {
  float h = clamp(d.y, 0.0, 1.0);
  vec3 col = mix(uHorizon, uSky, pow(h, 0.42));
  // The lantern light the mist holds, low in the sky.
  col += uLantern * (0.05 + 0.1 * uHaze) * exp(-h * 7.0);
  col += vec3(0.82, 0.86, 1.0) * stars(d) * smoothstep(0.03, 0.22, h) * (1.0 - 0.5 * uHaze);
  float a = atan(d.z, d.x);
  float el = d.y / max(length(d.xz), 1e-4);
  float far = smoothstep(0.0, 0.004, ridge(a, 1.0) - el);
  float near = smoothstep(0.0, 0.004, ridge(a + 2.1, 0.62) - el);
  col = mix(col, mix(uHorizon, uSky, 0.55) * 0.72, far);
  col = mix(col, uSky * 0.5, near);
  return col;
}

void main() {
  vec2 ndc = vNdc - uShift;
  vec3 dir = normalize(uFwd + uRight * ndc.x * uAspect * uTanHalf + uUp * ndc.y * uTanHalf);
  vec3 col;
  if (dir.y >= 0.0) {
    col = sky(dir);
  } else {
    float t = -uCamPos.y / dir.y;
    vec2 w = uCamPos.xz + dir.xz * t;
    // Ripples get shallower with distance, or the far water turns to noise.
    float amp = 0.07 / (1.0 + t * 0.07);
    vec2 n = vec2(
      sin(w.x * 1.7 + uRipA) * cos(w.y * 1.3 - uRipB),
      cos(w.x * 1.1 - uRipB) * sin(w.y * 2.1 + uRipA * 2.0)
    ) * amp;
    n += vec2(sin(w.x * 5.3 + w.y * 2.0 + uRipA * 3.0), cos(w.y * 4.7 - w.x * 1.6 + uRipB * 2.0)) * amp * 0.35;
    vec3 r = normalize(vec3(dir.x + n.x, -dir.y + abs(n.x + n.y) * 0.25, dir.z + n.y));
    float fresnel = 0.22 + 0.78 * pow(1.0 - clamp(-dir.y, 0.0, 1.0), 4.0);
    col = mix(uWater, sky(r), fresnel * (0.3 + 0.7 * uReflect));
    // The pool of light under the middle of the cloud.
    col += uLantern * 0.05 * (0.4 + uReflect) * exp(-dot(w, w) / 260.0);
    col = mix(uHorizon, col, exp(-t * uFogK * 0.7));
  }
  // A grain of noise under the 8-bit step, so the night sky does not band.
  float grain = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  col += (grain - 0.5) / 255.0;
  fragColor = vec4(col, 1.0);
}
`;

const LANTERN_VERT = `#version 300 es
precision highp float;
layout(location = 0) in vec2 position;
layout(location = 1) in vec4 aHome;
layout(location = 2) in vec4 aSeed;
layout(location = 3) in vec4 aKick;
uniform mat4 viewMatrix;
uniform mat4 projectionMatrix;
uniform vec3 uRight;
uniform float uDrift;
uniform float uSway;
uniform float uFlick;
uniform float uRipA;
uniform vec3 uWind;
uniform vec4 uBursts[${BURSTS}];
uniform float uPass;
uniform float uFogK;
uniform float uFlicker;
out vec2 vUv;
out float vFade;
out float vHeat;
out float vFog;
out float vLift;

const float TAU = 6.28318530718;

void main() {
  float burst = aSeed.w;
  vec3 p;
  float fade;
  if (burst < 0.0) {
    float t = fract(aSeed.x + uDrift * aHome.w);
    float lean = t * 7.0 * uWind.z;
    float meander = sin(t * TAU * 3.0 + aSeed.y * TAU) * 0.7;
    p = vec3(
      aHome.x + uWind.x * lean - uWind.y * meander,
      0.4 + t * ${TOP.toFixed(1)},
      aHome.y + uWind.y * lean + uWind.x * meander
    );
    fade = smoothstep(0.0, 0.03, t) * (1.0 - smoothstep(0.82, 1.0, t));
  } else {
    vec4 b = uBursts[int(burst)];
    // Each lantern in a cluster lets go a little after the last.
    float mine = b.z - aSeed.x * 2.5;
    float up = max(mine, 0.0);
    float speed = 0.5 + 0.4 * aSeed.y;
    float climbed = speed * (up - 1.5 * (1.0 - exp(-up / 1.5)));
    float spread = 0.3 + 0.7 * smoothstep(0.0, 9.0, up);
    float lean = climbed * 0.27 * uWind.z;
    p = vec3(
      b.x + aHome.x * spread + uWind.x * lean,
      0.35 + climbed,
      b.y + aHome.y * spread + uWind.y * lean
    );
    fade = b.w * smoothstep(0.0, 0.7, mine) * (1.0 - smoothstep(${(BURST_LIFE - 9).toFixed(1)}, ${BURST_LIFE.toFixed(1)}, b.z));
  }

  // Where the pointer has knocked it to since it left the water.
  p += aKick.xyz;
  p.y = max(p.y, 0.3);
  vLift = p.y;

  // A lantern close to the lens goes out of focus: the paper fades and its
  // glow swells into a soft disc, instead of a hard box filling the frame.
  float depth = -(viewMatrix * vec4(p, 1.0)).z;
  float sharp = smoothstep(5.0, 6.6, depth);

  float size = aHome.z;
  vec2 q = position;
  vec2 local;
  if (uPass < 0.5) {
    local = q * vec2(0.36, 0.5) * size;
    fade *= sharp;
  } else if (uPass < 1.5) {
    q *= 3.4;
    local = q * vec2(0.36, 0.5) * size * (1.0 + (1.0 - sharp) * 0.9);
    fade *= smoothstep(0.8, 2.6, depth) * mix(0.45, 1.0, sharp);
  } else {
    // Under the water: mirrored, stretched down, and sheared by the ripples.
    q *= 2.6;
    local = q * vec2(0.36, 0.5) * size * vec2(1.0, 2.2);
    p.y = -p.y;
    local.x += sin(q.y * 2.4 + uRipA * 3.0 + aSeed.z * TAU) * 0.16 * size;
    fade *= smoothstep(1.5, 5.0, depth);
  }
  vUv = q;

  float a = 0.14 * sin(uSway * (1.0 + floor(aSeed.y * 3.0)) + aSeed.y * TAU) + aKick.w;
  if (uPass > 1.5) a = 0.0;
  vec2 r = vec2(local.x * cos(a) - local.y * sin(a), local.x * sin(a) + local.y * cos(a));
  vec4 view = viewMatrix * vec4(p + uRight * r.x + vec3(0.0, r.y, 0.0), 1.0);
  // The glow sits a little behind its own shell, along the line of sight.
  // In the same plane the two fight for depth and the shell comes out striped.
  if (uPass > 0.5 && uPass < 1.5) view.xyz += normalize(view.xyz) * 0.6;
  gl_Position = projectionMatrix * view;

  vFog = exp(-depth * uFogK);
  vFade = fade;
  float f = 0.6 * sin(uFlick * (2.0 + floor(aSeed.z * 4.0)) + aSeed.z * TAU)
          + 0.4 * sin(uFlick * (5.0 + floor(aSeed.y * 5.0)) + aSeed.x * TAU);
  vHeat = 1.0 + uFlicker * 0.4 * f;
  if (vFade <= 0.002) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}
`;

const LANTERN_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
in float vFade;
in float vHeat;
in float vFog;
in float vLift;
uniform float uPass;
uniform vec3 uLantern;
uniform vec3 uGlow;
uniform float uHalo;
uniform float uReflect;
out vec4 fragColor;

// Distance to the paper shell: a rounded box, narrower at the mouth.
float shell(vec2 uv) {
  float widen = mix(0.74, 1.0, smoothstep(-1.0, 0.7, uv.y));
  vec2 q = vec2(uv.x / widen, uv.y);
  vec2 d = abs(q) - vec2(0.66);
  return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0) - 0.34;
}

void main() {
  if (uPass < 0.5) {
    float sd = shell(vUv);
    float aa = fwidth(sd);
    float alpha = 1.0 - smoothstep(-aa, aa, sd);
    if (alpha < 0.02) discard;
    // The flame sits in the mouth and lights the paper from inside.
    vec2 f = (vUv - vec2(0.0, -0.72)) * vec2(1.3, 0.9);
    float core = exp(-dot(f, f) * 1.1);
    float side = 1.0 - 0.42 * vUv.x * vUv.x;
    float ribs = 1.0 - 0.07 * pow(abs(sin(vUv.x * 7.0)), 6.0);
    vec3 col = mix(uLantern * (0.6 + 0.5 * core) * side * ribs, uGlow, core * 0.8) * vHeat;
    col *= 1.0 - 0.2 * smoothstep(0.45, 1.0, vUv.y);
    // The wire ring that holds the mouth open.
    col *= 1.0 - 0.4 * smoothstep(0.88, 0.97, -vUv.y);
    // A light does not fog to the horizon color. It dims.
    col *= 0.3 + 0.7 * vFog;
    fragColor = vec4(col, alpha * vFade);
  } else if (uPass < 1.5) {
    vec2 g = vUv * vec2(1.0, 0.8);
    // Falls to nothing before the edge of the quad, so the quad never shows.
    float edge = 1.0 - smoothstep(0.7, 1.0, max(abs(vUv.x), abs(vUv.y)) / 3.4);
    float halo = exp(-dot(g, g) * 0.55) * edge;
    vec3 col = mix(uLantern, uGlow, 0.35) * halo * 0.4 * uHalo * vHeat * vFade * (0.3 + 0.7 * vFog);
    fragColor = vec4(col, 0.0);
  } else {
    vec2 g = vUv * vec2(1.0, 0.5);
    float edge = 1.0 - smoothstep(0.7, 1.0, max(abs(vUv.x), abs(vUv.y)) / 2.6);
    float smear = exp(-dot(g, g) * 0.9) * edge;
    // High lanterns reflect weaker: more ripples lie between them and the eye.
    vec3 col = mix(uLantern, uGlow, 0.2) * smear * 0.5 * uReflect * vHeat * vFade * vFog * exp(-vLift * 0.07);
    fragColor = vec4(col, 0.0);
  }
}
`;

type Tuned = Required<
	Pick<
		SkyLanternsProps,
		| "lanternColor"
		| "glowColor"
		| "skyColor"
		| "waterColor"
		| "rise"
		| "flicker"
		| "wind"
		| "haze"
		| "reflection"
		| "autoRotate"
		| "parallax"
		| "paused"
		| "reducedMotion"
	>
>;

function toSettings(props: Tuned) {
	const lantern = hexToRgb01(props.lanternColor);
	const sky = hexToRgb01(props.skyColor);
	const haze = clamp(props.haze, 0, 1);
	// The horizon: the sky lifted, with some of the lantern light the
	// mist holds. The far water fogs toward it, so the two meet.
	const horizon = mixRgb(
		[sky[0] * 1.9 + 0.012, sky[1] * 1.9 + 0.014, sky[2] * 1.9 + 0.02],
		lantern,
		0.05 + 0.13 * haze,
	);
	return {
		lantern: new Float32Array(lantern),
		glow: new Float32Array(hexToRgb01(props.glowColor)),
		sky: new Float32Array(sky),
		water: new Float32Array(hexToRgb01(props.waterColor)),
		horizon: new Float32Array(horizon),
		haze,
		fog: FOG_K * (0.45 + 1.1 * haze),
		halo: 0.55 + 1.3 * haze,
		flicker: clamp(props.flicker, 0, 1),
		reflection: clamp(props.reflection, 0, 1),
		// Wind blows across the lake at a fixed bearing.
		wind: Math.max(0, props.wind),
		rise: Math.max(0, props.rise),
		autoRotate: props.autoRotate,
		parallax: props.parallax,
		paused: props.paused,
		reducedMotion: props.reducedMotion,
	};
}

function sceneAsCss({ sky, water, lantern, horizon, haze, fog, reflection }: Settings): string {
	const nearHills = mixRgb(BLACK, sky, 0.5);
	const farHills = mixRgb(BLACK, mixRgb(horizon, sky, 0.55), 0.72);
	const airAt = (h: number) => {
		const mist = (0.05 + 0.1 * haze) * Math.exp(-7 * h);
		return addRgb(mixRgb(horizon, sky, Math.pow(h, 0.42)), lantern, mist);
	};
	const skyAt = (h: number) => {
		const hills = mixRgb(nearHills, farHills, smoothstep(0.005, 0.035, h));
		return mixRgb(hills, airAt(h), smoothstep(0.02, 0.065, h));
	};
	const lakeAt = (h: number) => {
		const mirror = (0.22 + 0.78 * Math.pow(1 - h, 4)) * (0.3 + 0.7 * reflection);
		const lit = addRgb(mixRgb(water, airAt(h), mirror), lantern, 0.04 * (0.4 + reflection));
		return mixRgb(horizon, lit, Math.exp((-1.7 * fog) / h));
	};
	const above: string[] = [];
	const below: string[] = [];
	for (let i = 0; i <= CSS_STOPS; i++) {
		const away = (i / CSS_STOPS) ** 2;
		above.unshift(`${cssRgb(skyAt(away / 2))} calc(var(--sky-lanterns-horizon) * ${(1 - away).toFixed(2)})`);
		below.push(`${cssRgb(lakeAt(away / 2))} calc(var(--sky-lanterns-horizon) * ${(1 + away).toFixed(2)})`);
	}
	return `linear-gradient(180deg, ${[...above, ...below].join(", ")})`;
}

function createFlock(count: number) {
	const { home, seed } = buildLanterns(count);
	const total = home.length / 4;
	return {
		total,
		home,
		seed,
		// `kick` is the one buffer that changes: the offset from the path and
		// the tilt, per lantern. `vel` is its rate of change, `pos` is this
		// frame's place in the world, and `awake` marks the ones still moving.
		kick: new Float32Array(total * 4),
		vel: new Float32Array(total * 4),
		pos: new Float32Array(total * 4),
		awake: new Uint8Array(total),
		discs: new Float64Array(total * 4),
		hits: new Float64Array(total * HIT_STRIDE),
		// Lanterns still moving. The reduced-motion halt waits for zero.
		moving: 0,
		kicked: false,
	};
}

function createWorld() {
	return {
		clock: { time: 0, drift: 0 },
		bursts: Array.from({ length: BURSTS }, () => ({ x: 0, z: 0, age: 0, lit: 0 })),
		camera: {
			aspect: 1,
			tanHalf: Math.tan((44 * Math.PI) / 360),
			shiftX: 0,
			shiftY: 0,
			// This frame's camera, kept for the pointer rays.
			eye: [0, 2, DIST],
			right: [1, 0, 0],
			up: [0, 1, 0],
			back: [0, 0, 1],
			view: new Float32Array(16),
			projection: new Float32Array(16),
		},
		// Where the pointer was on the last frame, for the sweep.
		tip: { x: 0, y: 0, live: false },
		orbit: {
			yaw: 0.5,
			elev: ELEV_REST,
			vYaw: 0,
			vElev: 0,
			dragging: false,
			lastX: 0,
			lastY: 0,
			lastT: 0,
		},
		hover: { inside: false, nx: 0, ny: 0, leanX: 0, leanY: 0 },
		press: {
			down: false,
			moved: false,
			pointerId: -1,
			startX: 0,
			startY: 0,
			startYaw: 0,
			nx: 0,
			ny: 0,
			tap: null as null | { nx: number; ny: number },
		},
	};
}

type Settings = ReturnType<typeof toSettings>;
type Flock = ReturnType<typeof createFlock>;
type World = ReturnType<typeof createWorld>;
type Camera = World["camera"];
type Bursts = World["bursts"];

function setLens(camera: Camera, width: number, height: number) {
	const aspect = Math.max(1, width) / Math.max(1, height);
	// Landscape pushes the middle of the cloud to the right of the copy
	// with a lens shift, which moves the picture without turning the
	// camera, so the lanterns stay upright. Portrait widens the lens (a
	// narrow frame otherwise sees a sliver of lake) and lifts the
	// horizon above the copy.
	const landscape = aspect >= LANDSCAPE_FROM;
	const fov = landscape ? 44 : Math.min(64, 44 + (1 - aspect) * 36);
	camera.aspect = aspect;
	camera.tanHalf = Math.tan((fov * Math.PI) / 360);
	camera.shiftX = landscape ? 0.2 : 0;
	camera.shiftY = landscape ? 0 : 0.22;

	const { projection } = camera;
	projection[0] = 1 / (aspect * camera.tanHalf);
	projection[5] = 1 / camera.tanHalf;
	projection[8] = -camera.shiftX;
	projection[9] = -camera.shiftY;
	projection[10] = (LENS_FAR + LENS_NEAR) / (LENS_NEAR - LENS_FAR);
	projection[11] = -1;
	projection[14] = (2 * LENS_FAR * LENS_NEAR) / (LENS_NEAR - LENS_FAR);
}

function setAxis(axis: number[], view: Float32Array, row: number, x: number, y: number, z: number) {
	axis[0] = x;
	axis[1] = y;
	axis[2] = z;
	view[row] = x;
	view[row + 4] = y;
	view[row + 8] = z;
}

function aimCamera({ eye, right, up, back, view }: Camera, yaw: number, elev: number) {
	const sinYaw = Math.sin(yaw);
	const cosYaw = Math.cos(yaw);
	const sinElev = Math.sin(elev);
	const cosElev = Math.cos(elev);
	setAxis(right, view, 0, cosYaw, 0, -sinYaw);
	setAxis(up, view, 1, -sinElev * sinYaw, cosElev, -sinElev * cosYaw);
	setAxis(back, view, 2, cosElev * sinYaw, sinElev, cosElev * cosYaw);
	eye[0] = DIST * back[0];
	eye[1] = DIST * back[1] + TARGET_Y;
	eye[2] = DIST * back[2];
	view[13] = -TARGET_Y * cosElev;
	view[14] = -TARGET_Y * sinElev - DIST;
	view[15] = 1;
}

// A ray through a point of the frame, with the exact projection the
// scene renders with (basis, aspect, field of view, lens shift).
function rayAt({ aspect, tanHalf, shiftX, shiftY, right, up, back }: Camera, nx: number, ny: number): Vec3 {
	const dx = (nx - shiftX) * aspect * tanHalf;
	const dy = (ny - shiftY) * tanHalf;
	const rx = right[0] * dx - back[0] + up[0] * dy;
	const ry = right[1] * dx - back[1] + up[1] * dy;
	const rz = right[2] * dx - back[2] + up[2] * dy;
	const len = Math.hypot(rx, ry, rz) || 1;
	return [rx / len, ry / len, rz / len];
}

function phase(time: number, rate: number) {
	return (time * rate) % TAU;
}

// Orbit: the fling coasts first, then the idle turn takes over as
// the coast dies away, so a release hands off instead of fighting.
function coastOrbit(orbit: World["orbit"], step: number, idling: boolean) {
	if (orbit.vYaw !== 0 || orbit.vElev !== 0) {
		orbit.yaw += orbit.vYaw * step;
		orbit.elev += orbit.vElev * step;
		const decay = Math.pow(0.92, step * 60);
		orbit.vYaw *= decay;
		orbit.vElev *= decay;
	}
	if (idling) {
		orbit.yaw += IDLE_SPIN * step * (1 - Math.min(1, Math.abs(orbit.vYaw) / 0.06));
	}
	orbit.yaw %= TAU;
}

// Parallax: a small lean toward the pointer, eased both ways.
function leanToPointer(hover: World["hover"], step: number, leaning: boolean) {
	if (!leaning && hover.leanX === 0 && hover.leanY === 0) return 0;
	const leanK = 1 - Math.exp(-step * 3.5);
	const leanToX = leaning ? -hover.nx * 0.05 : 0;
	const leanToY = leaning ? -hover.ny * 0.03 : 0;
	hover.leanX += (leanToX - hover.leanX) * leanK;
	hover.leanY += (leanToY - hover.leanY) * leanK;
	return Math.abs(leanToX - hover.leanX) + Math.abs(leanToY - hover.leanY);
}

// A release that never became a drag: a cluster lets go from the
// water under the pointer, or under the ray where it passes the
// middle of the lake if it never meets the water.
function releaseCluster({ bursts, camera }: World, nx: number, ny: number) {
	const ray = rayAt(camera, nx, ny);
	let t = ray[1] < -0.02 ? -camera.eye[1] / ray[1] : DIST;
	t = Math.min(t, DIST * 2.2);
	let slot = bursts[0];
	for (const burst of bursts) {
		if (slot.lit > 0 && (burst.lit <= 0 || burst.age > slot.age)) slot = burst;
	}
	slot.x = camera.eye[0] + ray[0] * t;
	slot.z = camera.eye[2] + ray[2] * t;
	slot.age = 0;
	slot.lit = 1;
}

function ageBursts(bursts: Bursts, step: number) {
	for (let i = 0; i < bursts.length; i++) {
		const burst = bursts[i];
		if (burst.lit <= 0) continue;
		burst.age += step;
		if (burst.age > BURST_LIFE) burst.lit = 0;
	}
}

// 1. Every lantern's place this frame: the shader's path, plus
// its own offset. One that has faded out goes back on its path.
function placeLanterns(flock: Flock, bursts: Bursts, drift: number, wind: number) {
	const { total, home, seed, kick, vel, pos, awake } = flock;
	for (let i = 0; i < total; i++) {
		const j = i * 4;
		const cluster = seed[j + 3];
		let x: number;
		let y: number;
		let z: number;
		let fade: number;
		if (cluster < 0) {
			const raw = seed[j] + drift * home[j + 3];
			const t = raw - Math.floor(raw);
			const lean = t * 7 * wind;
			const meander = Math.sin(t * TAU * 3 + seed[j + 1] * TAU) * 0.7;
			x = home[j] + WIND_X * lean - WIND_Z * meander;
			y = 0.4 + t * TOP;
			z = home[j + 1] + WIND_Z * lean + WIND_X * meander;
			fade = smoothstep(0, 0.03, t) * (1 - smoothstep(0.82, 1, t));
		} else {
			const burst = bursts[cluster];
			const mine = burst.age - seed[j] * 2.5;
			const risen = Math.max(mine, 0);
			const climbed = (0.5 + 0.4 * seed[j + 1]) * (risen - 1.5 * (1 - Math.exp(-risen / 1.5)));
			const spread = 0.3 + 0.7 * smoothstep(0, 9, risen);
			const lean = climbed * 0.27 * wind;
			x = burst.x + home[j] * spread + WIND_X * lean;
			y = 0.35 + climbed;
			z = burst.z + home[j + 1] * spread + WIND_Z * lean;
			fade = burst.lit * smoothstep(0, 0.7, mine) * (1 - smoothstep(BURST_LIFE - 9, BURST_LIFE, burst.age));
		}
		if (fade < 0.02 && (awake[i] || kick[j] !== 0 || kick[j + 1] !== 0 || kick[j + 2] !== 0)) {
			kick.fill(0, j, j + 4);
			vel.fill(0, j, j + 4);
			awake[i] = 0;
			flock.kicked = true;
		}
		pos[j] = x + kick[j];
		pos[j + 1] = y + kick[j + 1];
		pos[j + 2] = z + kick[j + 2];
		pos[j + 3] = fade;
	}
}

// 2. The pointer. Its travel since the last frame is a segment on
// the screen, and each lantern is a disc there, so a fast pointer
// cannot step over one between two frames. The first frame after
// a halt has no elapsed time to take a speed from.
function strikeLanterns(flock: Flock, { camera, hover, tip }: World, dt: number, calm: boolean) {
	if (!tip.live || dt <= 0) {
		tip.live = true;
		tip.x = hover.nx;
		tip.y = hover.ny;
		return;
	}
	// Screen units: half frame heights, measured from the lens axis.
	const ax = (tip.x - camera.shiftX) * camera.aspect;
	const ay = tip.y - camera.shiftY;
	const mx = (hover.nx - camera.shiftX) * camera.aspect - ax;
	const my = hover.ny - camera.shiftY - ay;
	tip.x = hover.nx;
	tip.y = hover.ny;
	if (mx * mx + my * my <= 1e-9) return;
	projectLanterns(flock, camera);
	const end = findHits(flock, ax, ay, mx, my);
	const rate = 1 / Math.max(dt, 1 / 120);
	for (let h = 0; h < end; h += HIT_STRIDE) {
		if (!isCovered(flock, end, h)) knock(flock, camera, h, mx * rate, my * rate, calm);
	}
}

function projectLanterns({ total, home, pos, discs }: Flock, { eye, right, up, back, tanHalf }: Camera) {
	for (let i = 0; i < total; i++) {
		const j = i * 4;
		const rx = pos[j] - eye[0];
		const ry = pos[j + 1] - eye[1];
		const rz = pos[j + 2] - eye[2];
		const depth = -(rx * back[0] + ry * back[1] + rz * back[2]);
		const inv = 1 / (depth * tanHalf);
		const solid = pos[j + 3] >= SOLID && depth >= NEAR;
		discs[j] = (rx * right[0] + ry * right[1] + rz * right[2]) * inv;
		discs[j + 1] = (rx * up[0] + ry * up[1] + rz * up[2]) * inv;
		discs[j + 2] = solid ? BODY * home[j + 2] * inv + TIP : 0;
		discs[j + 3] = depth;
	}
}

// Where the segment first meets the disc. A pointer that
// began the frame inside is in contact where it stands.
function contactAt(discs: Float64Array, j: number, ax: number, ay: number, mx: number, my: number) {
	const radius = discs[j + 2];
	if (radius === 0) return -1;
	const fx = ax - discs[j];
	const fy = ay - discs[j + 1];
	const c = fx * fx + fy * fy - radius * radius;
	if (c <= 0) return 0;
	const b = fx * mx + fy * my;
	if (b >= 0) return -1;
	const len2 = mx * mx + my * my;
	const disc = b * b - len2 * c;
	if (disc < 0) return -1;
	const t = (-b - Math.sqrt(disc)) / len2;
	return t > 1 ? -1 : t;
}

function findHits({ total, discs, hits }: Flock, ax: number, ay: number, mx: number, my: number) {
	let end = 0;
	for (let i = 0; i < total; i++) {
		const j = i * 4;
		const t = contactAt(discs, j, ax, ay, mx, my);
		if (t < 0) continue;
		const ex = ax + mx * t;
		const ey = ay + my * t;
		let nx = discs[j] - ex;
		let ny = discs[j + 1] - ey;
		let nl = Math.sqrt(nx * nx + ny * ny);
		if (nl < 1e-6) {
			nx = mx;
			ny = my;
			nl = Math.sqrt(mx * mx + my * my);
		}
		hits[end] = i;
		hits[end + 1] = ex;
		hits[end + 2] = ey;
		hits[end + 3] = nx / nl;
		hits[end + 4] = ny / nl;
		end += HIT_STRIDE;
	}
	return end;
}

// The pointer touches what is in front. A lantern whose
// point of contact is behind a nearer one is left alone.
function isCovered({ discs, hits }: Flock, end: number, h: number) {
	const depth = discs[hits[h] * 4 + 3];
	for (let g = 0; g < end; g += HIT_STRIDE) {
		const j = hits[g] * 4;
		if (discs[j + 3] >= depth) continue;
		const dx = hits[h + 1] - discs[j];
		const dy = hits[h + 2] - discs[j + 1];
		if (dx * dx + dy * dy < discs[j + 2] * discs[j + 2]) return true;
	}
	return false;
}

function knock(flock: Flock, camera: Camera, h: number, speedX: number, speedY: number, calm: boolean) {
	const { home, vel, pos, awake, discs, hits } = flock;
	const { eye, right, up, tanHalf } = camera;
	const i = hits[h];
	const j = i * 4;
	const nx = hits[h + 3];
	const ny = hits[h + 4];
	// The pointer's speed in the world at this lantern's depth.
	const scale = discs[j + 3] * tanHalf;
	let pr = speedX * scale;
	let pu = speedY * scale;
	const speed = Math.sqrt(pr * pr + pu * pu);
	if (speed > MAX_HIT) {
		pr *= MAX_HIT / speed;
		pu *= MAX_HIT / speed;
	}
	// Against the lantern's own speed across the view: only the
	// speed the two are closing at counts.
	const relR = pr - (vel[j] * right[0] + vel[j + 1] * right[1] + vel[j + 2] * right[2]);
	const relU = pu - (vel[j] * up[0] + vel[j + 1] * up[1] + vel[j + 2] * up[2]);
	const closing = relR * nx + relU * ny;
	if (closing <= 0) return;
	const size = home[j + 2];
	const give = ((1 + RESTITUTION) * HAND_MASS) / (HAND_MASS + size * size);
	const along = closing * give * (calm ? 0.45 : 1);
	// Friction carries some of the sideways speed across too,
	// never more than the blow itself can grip.
	const slide = clamp((-relR * ny + relU * nx) * give, -FRICTION * along, FRICTION * along);
	const dr = along * nx - slide * ny;
	const du = along * ny + slide * nx;
	// A hit also carries the lantern away from the eye a little.
	const rx = pos[j] - eye[0];
	const ry = pos[j + 1] - eye[1];
	const rz = pos[j + 2] - eye[2];
	const away = (DEPTH_PUSH * along) / (Math.sqrt(rx * rx + ry * ry + rz * rz) || 1);
	vel[j] += right[0] * dr + up[0] * du + rx * away;
	vel[j + 1] += right[1] * dr + up[1] * du + ry * away;
	vel[j + 2] += right[2] * dr + up[2] * du + rz * away;
	// Only the sideways part turns it: a blow through the middle
	// has no lever.
	if (!calm) vel[j + 3] -= slide * SPIN;
	awake[i] = 1;
}

// 3. A moving lantern that runs into another one hands over some
// of its speed, by their weights.
function bumpLanterns(flock: Flock) {
	const { total, vel, pos, awake } = flock;
	for (let i = 0; i < total; i++) {
		if (!awake[i]) continue;
		const j = i * 4;
		if (pos[j + 3] < SOLID) continue;
		if (vel[j] * vel[j] + vel[j + 1] * vel[j + 1] + vel[j + 2] * vel[j + 2] < 0.09) continue;
		for (let o = 0; o < total; o++) {
			if (o !== i && touching(flock, i, o)) bounce(flock, i, o);
		}
	}
}

function touching({ home, pos }: Flock, i: number, o: number) {
	const j = i * 4;
	const k = o * 4;
	if (pos[k + 3] < SOLID) return false;
	const reach = BODY * (home[j + 2] + home[k + 2]);
	const dx = pos[j] - pos[k];
	if (Math.abs(dx) > reach) return false;
	const dy = pos[j + 1] - pos[k + 1];
	const dz = pos[j + 2] - pos[k + 2];
	const d2 = dx * dx + dy * dy + dz * dz;
	return d2 <= reach * reach && d2 >= 1e-6;
}

function bounce({ home, vel, pos, awake }: Flock, i: number, o: number) {
	const j = i * 4;
	const k = o * 4;
	const dx = pos[j] - pos[k];
	const dy = pos[j + 1] - pos[k + 1];
	const dz = pos[j + 2] - pos[k + 2];
	const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
	const closing =
		((vel[j] - vel[k]) * dx + (vel[j + 1] - vel[k + 1]) * dy + (vel[j + 2] - vel[k + 2]) * dz) / d;
	if (closing >= 0) return;
	const mi = home[j + 2] * home[j + 2];
	const mo = home[k + 2] * home[k + 2];
	const impulse = (-(1 + RESTITUTION) * closing) / (1 / mi + 1 / mo) / d;
	vel[j] += (impulse / mi) * dx;
	vel[j + 1] += (impulse / mi) * dy;
	vel[j + 2] += (impulse / mi) * dz;
	vel[k] -= (impulse / mo) * dx;
	vel[k + 1] -= (impulse / mo) * dy;
	vel[k + 2] -= (impulse / mo) * dz;
	awake[o] = 1;
}

// 4. Move the ones that are awake.
function moveLanterns(flock: Flock, right: number[], step: number, calm: boolean) {
	const { total, kick, vel, pos, awake } = flock;
	flock.moving = 0;
	for (let i = 0; i < total; i++) {
		if (!awake[i]) continue;
		const j = i * 4;
		const speed = Math.sqrt(vel[j] * vel[j] + vel[j + 1] * vel[j + 1] + vel[j + 2] * vel[j + 2]);
		const keep = Math.exp(-(DRAG + DRAG_FAST * speed) * step);
		vel[j] *= keep;
		vel[j + 1] *= keep;
		vel[j + 2] *= keep;
		const pathY = pos[j + 1] - kick[j + 1];
		kick[j] += vel[j] * step;
		kick[j + 1] += vel[j + 1] * step;
		kick[j + 2] += vel[j + 2] * step;
		if (pathY + kick[j + 1] < WATER) {
			kick[j + 1] = WATER - pathY;
			if (vel[j + 1] < 0) vel[j + 1] *= -RESTITUTION;
		}
		// The swing: the top trails the way the lantern is going, and
		// a loose spring stands it back up with a few wobbles.
		const across = vel[j] * right[0] + vel[j + 1] * right[1] + vel[j + 2] * right[2];
		const lean = calm ? 0 : clamp(across * SWING_LEAN, -0.45, 0.45);
		vel[j + 3] += (SWING_STIFFNESS * (lean - kick[j + 3]) - SWING_DAMPING * vel[j + 3]) * step;
		kick[j + 3] = clamp(kick[j + 3] + vel[j + 3] * step, -0.9, 0.9);
		if (speed * keep < 0.02 && Math.abs(kick[j + 3]) < 0.003 && Math.abs(vel[j + 3]) < 0.02) {
			// At rest it stays where it was knocked to, upright.
			vel.fill(0, j, j + 4);
			kick[j + 3] = 0;
			awake[i] = 0;
		} else {
			flock.moving++;
		}
		flock.kicked = true;
	}
}

function advance(world: World, flock: Flock, settings: Settings, dt: number) {
	const { clock, bursts, camera, tip, orbit, hover, press } = world;
	const { paused, reducedMotion } = settings;
	const step = Math.min(dt, 1 / 30);
	// Still: nothing climbs, wavers or ripples. Paused freezes the
	// pointer too; reduced motion lets it ease, since it answers the
	// visitor's own hand.
	const still = paused || reducedMotion;

	if (!still) {
		clock.time += step;
		clock.drift = (clock.drift + (step * settings.rise) / CYCLE) % 1;
	}

	if (reducedMotion) {
		orbit.vYaw = 0;
		orbit.vElev = 0;
	}
	if (!still && !orbit.dragging) coastOrbit(orbit, step, settings.autoRotate && !press.down);
	orbit.elev = clamp(orbit.elev, ELEV_MIN, ELEV_MAX);

	const leaning = settings.parallax && hover.inside && !orbit.dragging;
	const leanLeft = leanToPointer(hover, paused ? 0 : step, leaning);
	aimCamera(camera, orbit.yaw + hover.leanX, clamp(orbit.elev + hover.leanY, ELEV_MIN, ELEV_MAX));

	if (press.tap && !reducedMotion) releaseCluster(world, press.tap.nx, press.tap.ny);
	press.tap = null;
	if (!still) ageBursts(bursts, step * Math.max(0.25, settings.rise));

	// The pointer only hits while it hovers: a press is a click or an
	// orbit. Paused holds every lantern where it is. Reduced motion
	// still answers the hand, with a softer blow and no swing.
	const hitting = !paused && hover.inside && !press.down && !orbit.dragging;
	if (!hitting) tip.live = false;
	if (!paused) {
		placeLanterns(flock, bursts, clock.drift, settings.wind);
		if (hitting) strikeLanterns(flock, world, dt, reducedMotion);
		bumpLanterns(flock);
		moveLanterns(flock, camera.right, step, reducedMotion);
	}

	// Reduced motion settles to one painted pose, then halts until a
	// hand arrives (every handler restarts the loop).
	const busy = press.down || orbit.dragging || flock.moving > 0 || leanLeft > 0.0005;
	return reducedMotion && !paused && !busy;
}

type Uniforms = Record<string, WebGLUniformLocation | null>;

function link(gl: WebGL2RenderingContext, vertex: string, fragment: string) {
	const program = gl.createProgram();
	const attach = (type: number, source: string) => {
		const shader = gl.createShader(type) as WebGLShader;
		gl.shaderSource(shader, source);
		gl.compileShader(shader);
		gl.attachShader(program, shader);
		gl.deleteShader(shader);
	};
	attach(gl.VERTEX_SHADER, vertex);
	attach(gl.FRAGMENT_SHADER, fragment);
	gl.linkProgram(program);
	return program;
}

function uniformsOf(gl: WebGL2RenderingContext, program: WebGLProgram) {
	const found: Uniforms = {};
	const count: number = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS);
	for (let i = 0; i < count; i++) {
		const name = gl.getActiveUniform(program, i)?.name ?? "";
		found[name.replace("[0]", "")] = gl.getUniformLocation(program, name);
	}
	return found;
}

function createScene(canvas: HTMLCanvasElement) {
	const gl = canvas.getContext("webgl2", {
		// Alpha to coverage on the shells needs a multisampled buffer.
		antialias: true,
		alpha: false,
		powerPreference: "high-performance",
	});
	if (!gl) return null;

	const parallel = gl.getExtension("KHR_parallel_shader_compile");
	const skyProgram = link(gl, SKY_VERT, SKY_FRAG);
	const lanternProgram = link(gl, LANTERN_VERT, LANTERN_FRAG);
	const programs = [skyProgram, lanternProgram];
	const fence = parallel ? null : gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
	if (fence) gl.flush();
	let state: "compiling" | "ready" | "failed" = "compiling";
	let sky: Uniforms = {};
	let lantern: Uniforms = {};

	const attribute = (location: number, size: number, divisor: number) => {
		const buffer = gl.createBuffer();
		gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
		gl.enableVertexAttribArray(location);
		gl.vertexAttribPointer(location, size, gl.FLOAT, false, 0, 0);
		gl.vertexAttribDivisor(location, divisor);
		return buffer;
	};
	const fill = (buffer: WebGLBuffer, data: Float32Array, usage: number) => {
		gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
		gl.bufferData(gl.ARRAY_BUFFER, data, usage);
	};
	const lanterns = gl.createVertexArray();
	gl.bindVertexArray(lanterns);
	fill(attribute(0, 2, 0), QUAD, gl.STATIC_DRAW);
	const homes = attribute(1, 4, 1);
	const seeds = attribute(2, 4, 1);
	const kicks = attribute(3, 4, 1);
	gl.bindVertexArray(null);
	// Light only adds: a glow can brighten what is behind it, never stain it.
	gl.blendFunc(gl.ONE, gl.ONE);

	const burstData = new Float32Array(BURSTS * 4);
	let loaded: Flock | null = null;
	let look: Settings | null = null;

	const upload = (flock: Flock) => {
		if (flock !== loaded) {
			fill(homes, flock.home, gl.STATIC_DRAW);
			fill(seeds, flock.seed, gl.STATIC_DRAW);
			fill(kicks, flock.kick, gl.DYNAMIC_DRAW);
			loaded = flock;
		} else if (flock.kicked) {
			gl.bindBuffer(gl.ARRAY_BUFFER, kicks);
			gl.bufferSubData(gl.ARRAY_BUFFER, 0, flock.kick);
		}
		flock.kicked = false;
	};

	const setVec3 = (at: WebGLUniformLocation | null, v: number[]) => gl.uniform3f(at, v[0], v[1], v[2]);

	const setLook = (settings: Settings) => {
		const { horizon } = settings;
		gl.clearColor(horizon[0], horizon[1], horizon[2], 1);
		gl.useProgram(skyProgram);
		gl.uniform3fv(sky.uSky, settings.sky);
		gl.uniform3fv(sky.uWater, settings.water);
		gl.uniform3fv(sky.uLantern, settings.lantern);
		gl.uniform3fv(sky.uHorizon, horizon);
		gl.uniform1f(sky.uHaze, settings.haze);
		gl.uniform1f(sky.uReflect, settings.reflection);
		gl.uniform1f(sky.uFogK, settings.fog);
		gl.useProgram(lanternProgram);
		gl.uniform3f(lantern.uWind, WIND_X, WIND_Z, settings.wind);
		gl.uniform1f(lantern.uFogK, settings.fog);
		gl.uniform1f(lantern.uFlicker, settings.flicker);
		gl.uniform3fv(lantern.uLantern, settings.lantern);
		gl.uniform3fv(lantern.uGlow, settings.glow);
		gl.uniform1f(lantern.uHalo, settings.halo);
		gl.uniform1f(lantern.uReflect, settings.reflection);
		look = settings;
	};

	const drawSky = ({ clock, camera }: World) => {
		gl.useProgram(skyProgram);
		setVec3(sky.uCamPos, camera.eye);
		setVec3(sky.uRight, camera.right);
		setVec3(sky.uUp, camera.up);
		gl.uniform3f(sky.uFwd, -camera.back[0], -camera.back[1], -camera.back[2]);
		gl.uniform1f(sky.uTanHalf, camera.tanHalf);
		gl.uniform1f(sky.uAspect, camera.aspect);
		gl.uniform2f(sky.uShift, camera.shiftX, camera.shiftY);
		gl.uniform1f(sky.uTwinkle, phase(clock.time, 0.8));
		gl.uniform1f(sky.uRipA, phase(clock.time, 0.5));
		gl.uniform1f(sky.uRipB, phase(clock.time, 0.31));
		gl.drawArrays(gl.TRIANGLES, 0, 3);
	};

	const setLanternView = ({ clock, camera, bursts }: World) => {
		gl.useProgram(lanternProgram);
		gl.uniformMatrix4fv(lantern.viewMatrix, false, camera.view);
		gl.uniformMatrix4fv(lantern.projectionMatrix, false, camera.projection);
		setVec3(lantern.uRight, camera.right);
		gl.uniform1f(lantern.uDrift, clock.drift);
		gl.uniform1f(lantern.uSway, phase(clock.time, 0.6));
		gl.uniform1f(lantern.uFlick, phase(clock.time, 1.7));
		gl.uniform1f(lantern.uRipA, phase(clock.time, 0.5));
		for (let i = 0; i < BURSTS; i++) {
			burstData[i * 4] = bursts[i].x;
			burstData[i * 4 + 1] = bursts[i].z;
			burstData[i * 4 + 2] = bursts[i].age;
			burstData[i * 4 + 3] = bursts[i].lit;
		}
		gl.uniform4fv(lantern.uBursts, burstData);
	};

	const drawLanterns = (pass: number, total: number) => {
		gl.uniform1f(lantern.uPass, pass);
		gl.drawArraysInstanced(gl.TRIANGLES, 0, QUAD.length / 2, total);
	};

	return {
		canvas,
		state() {
			if (state !== "compiling" || gl.isContextLost()) return state;
			if (fence && gl.getSyncParameter(fence, gl.SYNC_STATUS) !== gl.SIGNALED) return state;
			for (const program of programs) {
				if (parallel && !gl.getProgramParameter(program, parallel.COMPLETION_STATUS_KHR)) return state;
			}
			for (const program of programs) {
				if (gl.getProgramParameter(program, gl.LINK_STATUS)) continue;
				if (gl.isContextLost()) return state;
				const shaders = gl.getAttachedShaders(program) ?? [];
				console.warn(gl.getProgramInfoLog(program), ...shaders.map((shader) => gl.getShaderInfoLog(shader)));
				state = "failed";
				return state;
			}
			sky = uniformsOf(gl, skyProgram);
			lantern = uniformsOf(gl, lanternProgram);
			state = "ready";
			return state;
		},
		draw(world: World, flock: Flock, settings: Settings) {
			if (settings !== look) setLook(settings);
			upload(flock);
			gl.viewport(0, 0, canvas.width, canvas.height);
			gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
			drawSky(world);

			setLanternView(world);
			gl.bindVertexArray(lanterns);
			gl.enable(gl.DEPTH_TEST);
			gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE);
			drawLanterns(SHELL, flock.total);
			gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE);

			gl.depthMask(false);
			gl.enable(gl.BLEND);
			if (settings.reflection > 0.001) drawLanterns(MIRROR, flock.total);
			drawLanterns(HALO, flock.total);
			gl.disable(gl.BLEND);
			gl.depthMask(true);
			gl.disable(gl.DEPTH_TEST);
			gl.bindVertexArray(null);
		},
		dispose() {
			gl.getExtension("WEBGL_lose_context")?.loseContext();
		},
	};
}

type Scene = NonNullable<ReturnType<typeof createScene>>;

const neverChanges = () => () => {};

const SkyLanterns = memo(
	({
		title,
		subtitle,
		ctaLabel,
		ctaHref,
		onCtaClick,
		count = "300",
		lanternColor = "#ff8a3c",
		glowColor = "#ffd9a0",
		skyColor = "#070a1c",
		waterColor = "#080d20",
		rise = 1,
		flicker = 0.5,
		wind = 0.6,
		haze = 0.4,
		reflection = 0.6,
		autoRotate = true,
		parallax = true,
		paused = false,
		reducedMotion = false,
		className,
	}: SkyLanternsProps) => {
		const containerRef = useRef<HTMLDivElement>(null);
		const sceneRef = useRef<Scene | null>(null);
		const flockRef = useRef<Flock | null>(null);
		// Orbit, hover and press live in refs written by the handlers and read by
		// the loop. React state here would re-render on every pointer tick.
		const worldRef = useRef(createWorld());
		const [fallback, setFallback] = useState(false);
		const [running, setRunning] = useState(false);
		const cameFromServer = useSyncExternalStore(neverChanges, () => false, () => true);
		const [entered, setEntered] = useState(cameFromServer);

		const settings = useMemo(
			() =>
				toSettings({
					lanternColor, glowColor, skyColor, waterColor, rise, flicker, wind, haze,
					reflection, autoRotate, parallax, paused, reducedMotion,
				}),
			[
				lanternColor, glowColor, skyColor, waterColor, rise, flicker, wind, haze,
				reflection, autoRotate, parallax, paused, reducedMotion,
			],
		);

		const draw = (dt: number): void | false => {
			const scene = sceneRef.current;
			const flock = flockRef.current;
			if (!scene || !flock) return false;
			const state = scene.state();
			if (state === "compiling") return;
			if (state === "failed") {
				setFallback(true);
				return false;
			}
			const settled = advance(worldRef.current, flock, settings, dt);
			scene.draw(worldRef.current, flock, settings);
			if (!running) {
				scene.canvas.style.transition = reducedMotion ? "none" : "";
				scene.canvas.style.opacity = "1";
				setRunning(true);
				setEntered(true);
			}
			return settled ? false : undefined;
		};

		const loop = useAnimationLoop({
			target: containerRef,
			halted: running && paused,
			haltOffscreen: true,
			dpr: "auto",
			onResize: ({ width, height, bufferWidth, bufferHeight }: Metrics) => {
				const scene = sceneRef.current;
				if (!scene) return;
				setLens(worldRef.current.camera, width, height);
				scene.canvas.width = bufferWidth;
				scene.canvas.height = bufferHeight;
				if (running) draw(0);
			},
			onFrame: ({ dt }) => draw(dt),
		});

		useEffect(() => {
			flockRef.current = createFlock(COUNTS[count] ?? 300);
			loop.paint();
		}, [count, loop]);

		useEffect(() => {
			loop.paint();
		}, [settings, loop]);

		useEffect(() => {
			const container = containerRef.current;
			if (fallback || !container) return;

			const canvas = document.createElement("canvas");
			canvas.className =
				"absolute inset-0 size-full opacity-0 transition-opacity duration-500 motion-reduce:transition-none print:hidden";
			container.appendChild(canvas);
			const build = () => {
				const scene = createScene(canvas);
				sceneRef.current = scene;
				if (scene) loop.resize();
				else setFallback(true);
			};
			const onLost = (e: Event) => {
				e.preventDefault();
				sceneRef.current = null;
				canvas.style.transition = "none";
				canvas.style.opacity = "0";
				setRunning(false);
			};
			canvas.addEventListener("webglcontextlost", onLost);
			canvas.addEventListener("webglcontextrestored", build);
			build();

			return () => {
				canvas.removeEventListener("webglcontextlost", onLost);
				canvas.removeEventListener("webglcontextrestored", build);
				sceneRef.current?.dispose();
				sceneRef.current = null;
				canvas.remove();
				setRunning(false);
			};
		}, [fallback, loop]);

		useEffect(() => {
			if (entered) return;
			const late = setTimeout(() => setEntered(true), TEXT_WAIT_MS);
			return () => clearTimeout(late);
		}, [entered]);

		const hoverAt = (e: React.PointerEvent<HTMLDivElement>) => {
			const { hover } = worldRef.current;
			const r = e.currentTarget.getBoundingClientRect();
			hover.inside = true;
			hover.nx = ((e.clientX - r.left) / Math.max(r.width, 1)) * 2 - 1;
			hover.ny = 1 - ((e.clientY - r.top) / Math.max(r.height, 1)) * 2;
		};

		const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
			// A press on the button is a click, never an orbit: with capture taken
			// here, the click would land on this element instead.
			if ((e.target as HTMLElement).closest("button, a")) return;
			if (!e.isPrimary || (e.pointerType === "mouse" && e.button !== 0)) return;
			const { orbit, hover, press } = worldRef.current;
			hoverAt(e);
			press.down = true;
			press.moved = false;
			press.pointerId = e.pointerId;
			press.startX = e.clientX;
			press.startY = e.clientY;
			press.startYaw = orbit.yaw;
			press.nx = hover.nx;
			press.ny = hover.ny;
			orbit.lastX = e.clientX;
			orbit.lastY = e.clientY;
			orbit.lastT = e.timeStamp;
			orbit.vYaw = 0;
			orbit.vElev = 0;
			e.currentTarget.setPointerCapture(e.pointerId);
			loop.start();
		};

		const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
			const { orbit, hover, press } = worldRef.current;
			// A touch only hovers while the finger is down.
			if (e.pointerType === "mouse" || press.down) hoverAt(e);
			if (press.down && e.pointerId === press.pointerId) {
				press.nx = hover.nx;
				press.ny = hover.ny;
				if (!press.moved && Math.hypot(e.clientX - press.startX, e.clientY - press.startY) > DRAG_PX) {
					// Past the slop the press becomes an orbit, starting from this
					// point so the view does not jump.
					press.moved = true;
					orbit.dragging = true;
				}
				if (orbit.dragging) {
					const dx = e.clientX - orbit.lastX;
					const dy = e.clientY - orbit.lastY;
					const dt = (e.timeStamp - orbit.lastT) / 1000;
					// The camera moves, not the lanterns, so the vertical is the
					// opposite of a geometry rotation: drag down raises the eye and
					// the top of the cloud comes toward you.
					const dYaw = -dx * 0.005;
					const dElev = e.pointerType === "mouse" ? dy * 0.003 : 0;
					orbit.yaw += dYaw;
					orbit.elev = clamp(orbit.elev + dElev, ELEV_MIN, ELEV_MAX);
					// Speed from the last segment only: an average over the whole
					// drag would fling a slow, careful release.
					if (dt > 0.001) {
						orbit.vYaw = dYaw / dt;
						orbit.vElev = dElev / dt;
					}
				}
				orbit.lastX = e.clientX;
				orbit.lastY = e.clientY;
				orbit.lastT = e.timeStamp;
			}
			loop.start();
		};

		const endPress = (e: React.PointerEvent<HTMLDivElement>, cancelled: boolean) => {
			const { orbit, hover, press } = worldRef.current;
			if (e.pointerId !== press.pointerId) return;
			if (e.currentTarget.hasPointerCapture(e.pointerId)) {
				e.currentTarget.releasePointerCapture(e.pointerId);
			}
			if (!cancelled && press.down && !press.moved) press.tap = { nx: press.nx, ny: press.ny };
			if (cancelled) orbit.yaw = press.startYaw;
			const rested = e.timeStamp - orbit.lastT > 90;
			if (cancelled || rested) {
				orbit.vYaw = 0;
				orbit.vElev = 0;
			}
			press.down = false;
			press.moved = false;
			press.pointerId = -1;
			orbit.dragging = false;
			// The finger left the glass, so nothing hovers any more.
			if (e.pointerType !== "mouse") hover.inside = false;
			loop.start();
		};

		const onPointerLeave = (e: React.PointerEvent<HTMLDivElement>) => {
			const { hover, press } = worldRef.current;
			if (press.down) return;
			if (e.pointerType === "mouse") hover.inside = false;
			loop.start();
		};

		const shown = entered || fallback;

		// Copy rises in with a stagger; reduced motion renders the final state
		// at once. Inline styles keep the entrance inside the pasted file.
		const enter = (i: number): React.CSSProperties =>
			reducedMotion
				? {}
				: {
						opacity: shown ? 1 : 0,
						transform: shown ? "none" : "translateY(14px)",
						transition: `opacity 700ms cubic-bezier(0.22,1,0.36,1) ${i * 110}ms, transform 700ms cubic-bezier(0.22,1,0.36,1) ${i * 110}ms`,
					};

		const Action = ctaHref ? "a" : "button";

		// The button is a lit paper pill: a warm edge on a smoked fill that takes
		// the lantern's color on hover or focus.
		const overlay = (
			<div className="pointer-events-none absolute inset-0 z-10 flex flex-col items-start justify-end bg-[linear-gradient(0deg,rgba(3,4,12,0.72),rgba(3,4,12,0)_58%)] px-[max(20px,5.5cqi)] pb-[max(20px,6cqi)] text-left [@container(orientation:landscape)]:justify-center [@container(orientation:landscape)]:bg-[linear-gradient(90deg,rgba(3,4,12,0.62),rgba(3,4,12,0)_56%)] [@container(orientation:landscape)]:pb-0 print:bg-none! print:*:transform-none! print:*:opacity-100! print:*:transition-none!">
				{title ? (
					<h1
						className="max-w-[max(260px,44cqi)] text-[max(28px,5.4cqi)] leading-[1.02] font-semibold tracking-tight text-white print:text-black"
						style={enter(0)}
					>
						{title}
					</h1>
				) : null}
				{subtitle ? (
					<p
						className="mt-[max(10px,1.4cqi)] max-w-[max(220px,38cqi)] text-[max(12px,1.7cqi)] leading-snug text-white/70 print:text-black"
						style={enter(1)}
					>
						{subtitle}
					</p>
				) : null}
				{ctaLabel ? (
					<style>{`.__sg_sl_cta { transition: border-color 420ms ease, box-shadow 420ms ease, background-color 420ms ease, color 420ms ease; }
.__sg_sl_cta:hover, .__sg_sl_cta:focus-visible { border-color: var(--sky-lanterns-glow); background-color: color-mix(in srgb, var(--sky-lanterns-paper) 26%, rgba(8,7,18,0.5)); box-shadow: 0 0 30px -8px var(--sky-lanterns-paper), inset 0 -10px 18px -12px var(--sky-lanterns-glow); }`}</style>
				) : null}
				{ctaLabel ? (
					<div className="mt-[max(18px,2.6cqi)]" style={enter(2)}>
						<Action
							{...(ctaHref ? { href: ctaHref } : { type: "button" as const })}
							onClick={onCtaClick}
							className="__sg_sl_cta pointer-events-auto inline-block cursor-pointer rounded-full border border-(--sky-lanterns-edge) bg-[rgba(8,7,18,0.4)] px-[max(26px,3.3cqi)] py-[max(10px,1.25cqi)] text-center text-[max(11px,1.25cqi)] font-medium tracking-[0.22em] text-white uppercase shadow-[inset_0_1px_0_rgba(255,255,255,0.08)] backdrop-blur-[3px] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white/70 print:border-black print:bg-transparent print:text-black print:shadow-none print:backdrop-blur-none print:transition-none!"
							style={{
								["--sky-lanterns-edge" as string]: `color-mix(in srgb, ${glowColor} 55%, transparent)`,
								["--sky-lanterns-glow" as string]: glowColor,
								["--sky-lanterns-paper" as string]: lanternColor,
							}}
						>
							{ctaLabel}
						</Action>
					</div>
				) : null}
			</div>
		);

		const rootClass = [
			"relative h-full w-full cursor-default overflow-hidden select-none [container-type:size] [&_canvas]:touch-pan-y print:bg-white! print:bg-none!",
			className,
		]
			.filter(Boolean)
			.join(" ");

		if (fallback) {
			// The poster: night falling to a warm horizon, the lake under it, and
			// a few lights hung in the sky.
			return (
				<div
					className={rootClass}
					style={{
						backgroundColor: skyColor,
						backgroundImage: `radial-gradient(circle at 70% 30%, ${glowColor} 0%, color-mix(in srgb, ${lanternColor} 55%, transparent) 0.9%, transparent 3%), radial-gradient(circle at 58% 44%, ${glowColor} 0%, color-mix(in srgb, ${lanternColor} 55%, transparent) 0.7%, transparent 2.4%), radial-gradient(circle at 82% 18%, ${glowColor} 0%, color-mix(in srgb, ${lanternColor} 55%, transparent) 0.5%, transparent 1.8%), radial-gradient(circle at 64% 14%, ${glowColor} 0%, color-mix(in srgb, ${lanternColor} 55%, transparent) 0.4%, transparent 1.5%), linear-gradient(180deg, ${skyColor} 0%, color-mix(in srgb, ${skyColor} 78%, ${lanternColor}) 62%, color-mix(in srgb, ${waterColor} 80%, ${lanternColor}) 66%, ${waterColor} 100%)`,
					}}
				>
					{overlay}
				</div>
			);
		}

		return (
			<div
				ref={containerRef}
				// A size container, not the default inline-size one: the copy's
				// orientation query needs the block axis, and cqi still resolves.
				// select-none because the drag surface holds text: a drag across the
				// copy would select it, and the next press would start a native
				// drag-and-drop instead of an orbit.
				className={rootClass}
				onPointerDown={onPointerDown}
				onPointerMove={onPointerMove}
				onPointerUp={(e) => endPress(e, false)}
				onPointerCancel={(e) => endPress(e, true)}
				onPointerLeave={onPointerLeave}
			>
				{overlay}
				<div
					aria-hidden
					className="absolute inset-0 print:hidden"
					style={{ ["--sky-lanterns-horizon" as string]: CSS_HORIZON, backgroundImage: sceneAsCss(settings) }}
				/>
			</div>
		);
	},
);

SkyLanterns.displayName = "SkyLanterns";

export default SkyLanterns;
