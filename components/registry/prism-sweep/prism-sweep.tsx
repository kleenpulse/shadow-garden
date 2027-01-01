"use client";

import { memo, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { useAnimationLoop, type Metrics } from "@/hooks/use-animation-loop";

export interface PrismSweepProps {
  children?: ReactNode;
  trigger?: number;
  duration?: number;
  intensity?: number;
  tilt?: number;
  frost?: number;
  warpFilter?: boolean;
  warpStrength?: number;
  warpRipple?: number;
  paused?: boolean;
  reducedMotion?: boolean;
  className?: string;
}

const PHASE_START = 0.16;
const PHASE_STEP = 0.27;
const WARP_SIGMA = 0.09;
const WARP_LEAD = 0.05;
const WARP_LIFT = 0.5;
const WARP_REACH = 3.6;
const RIPPLE_PERIOD = 46;
const SIDE_HOLD = 24;
const MAP_MAX_WIDTH = 256;
const EDGE_FADE =
  "linear-gradient(to bottom, transparent, #000 16px, #000 calc(100% - 16px), transparent)";

const VERTEX = `
attribute vec2 a_pos;
void main() {
  gl_Position = vec4(a_pos, 0.0, 1.0);
}
`;

const FRAGMENT = `
precision highp float;

uniform vec2 u_resolution;
uniform float u_progress;
uniform float u_phase;
uniform float u_intensity;
uniform float u_tilt;

float smax(float a, float b, float k) {
  float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0);
  return mix(a, b, h) + k * h * (1.0 - h);
}

vec3 prismSpectrum(float t) {
  float x = fract(t) * 6.0;
  int seg = int(floor(x));
  float f = smoothstep(0.0, 1.0, fract(x));

  vec3 c0 = vec3(0.49, 0.79, 1.00);
  vec3 c1 = vec3(0.66, 0.42, 0.98);
  vec3 c2 = vec3(0.94, 0.29, 0.89);
  vec3 c3 = vec3(0.98, 0.56, 0.53);
  vec3 c4 = vec3(0.84, 0.92, 0.44);
  vec3 c5 = vec3(0.42, 0.89, 0.56);

  if (seg == 0) return mix(c0, c1, f);
  if (seg == 1) return mix(c1, c2, f);
  if (seg == 2) return mix(c2, c3, f);
  if (seg == 3) return mix(c3, c4, f);
  if (seg == 4) return mix(c4, c5, f);
  return mix(c5, c0, f);
}

float ign(vec2 p) {
  return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715))));
}

void main() {
  vec2 uv = vec2(gl_FragCoord.x / u_resolution.x, 1.0 - gl_FragCoord.y / u_resolution.y);

  float p = clamp(u_progress, 0.0, 1.0);
  float travel = 1.0 - pow(1.0 - p, 1.75);
  float baseY = mix(-0.22, 1.28, travel);

  float fold = smax(0.0, uv.x - 0.5, 0.045);
  float frontY = baseY + fold * u_tilt;

  float dy = uv.y - frontY;
  float sigma = dy < 0.0 ? 0.22 : 0.175;
  float band = exp(-(dy * dy) / (sigma * sigma));

  float fromSeam = (uv.x - 0.5) / 0.075;
  float seam = exp(-fromSeam * fromSeam) * mix(-0.035, 0.085, smoothstep(0.46, 0.54, uv.x));
  float env = smoothstep(0.0, 0.11, p) * (1.0 - smoothstep(0.66, 1.0, p));

  float alpha = clamp(band * (1.0 + seam) * env * u_intensity, 0.0, 1.0);

  float centerDist = abs(uv.x - 0.5);
  float hue = u_phase + uv.y * 0.74 - (0.5 - centerDist) * 0.12;
  vec3 col = prismSpectrum(hue);

  float crest = exp(-(dy * dy) / (0.065 * 0.065)) * env * 0.16 * u_intensity;
  col = clamp(col + crest, 0.0, 1.0);

  float dither = (ign(gl_FragCoord.xy) - 0.5) / 255.0;
  alpha = clamp(alpha + dither * step(0.002, alpha), 0.0, 1.0);

  gl_FragColor = vec4(col * alpha, alpha);
}
`;

interface Light {
  gl: WebGLRenderingContext;
  program: WebGLProgram;
  buffer: WebGLBuffer;
  uResolution: WebGLUniformLocation | null;
  uProgress: WebGLUniformLocation | null;
  uPhase: WebGLUniformLocation | null;
  uIntensity: WebGLUniformLocation | null;
  uTilt: WebGLUniformLocation | null;
}

interface WarpMap {
  href: string;
  width: number;
  height: number;
  reach: number;
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

const smoothstep = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a || 1e-6));
  return t * t * (3 - 2 * t);
};

const smax = (a: number, b: number, k: number) => {
  const h = clamp01(0.5 + (0.5 * (b - a)) / k);
  return a + (b - a) * h + k * h * (1 - h);
};

const foldAt = (x: number) => smax(0, x - 0.5, 0.045);

const frontAt = (progress: number) => {
  const p = clamp01(progress);
  return -0.22 + 1.5 * (1 - Math.pow(1 - p, 1.75));
};

const envelopeAt = (progress: number) => {
  const p = clamp01(progress);
  return smoothstep(0, 0.11, p) * (1 - smoothstep(0.66, 1, p));
};

const WARP_TOP = WARP_LEAD - WARP_REACH * WARP_SIGMA;
const WARP_BOTTOM = WARP_LEAD + WARP_REACH * WARP_SIGMA;

const waveAt = (dy: number) => {
  const u = (dy - WARP_LEAD) / WARP_SIGMA;
  const w = -u * Math.exp((1 - u * u) / 2);
  return w > 0 ? w : w * WARP_LIFT;
};

function buildWarpMap(
  w: number,
  h: number,
  tilt: number,
  strength: number,
  ripple: number,
): WarpMap | null {
  if (w < 2 || h < 2) return null;
  const span = WARP_BOTTOM - WARP_TOP + tilt * foldAt(1);
  const height = span * h;
  const cw = Math.max(2, Math.min(MAP_MAX_WIDTH, Math.round(w)));
  const ch = Math.max(2, Math.round((height * cw) / w));
  const canvas = document.createElement("canvas");
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  const reach = Math.max(strength, ripple, 1e-3);
  const pushShare = strength / reach;
  const rippleShare = ripple / reach;
  const img = ctx.createImageData(cw, ch);
  const data = img.data;
  for (let py = 0; py < ch; py++) {
    const rel = WARP_TOP + ((py + 0.5) / ch) * span;
    for (let px = 0; px < cw; px++) {
      const x = (px + 0.5) / cw;
      const dy = rel - foldAt(x) * tilt;
      const u = (dy - WARP_LEAD) / WARP_SIGMA;
      const xCss = x * w;
      const hold = smoothstep(0, SIDE_HOLD, Math.min(xCss, w - xCss));
      const wobble =
        Math.sin((xCss / RIPPLE_PERIOD) * Math.PI * 2 + u * 1.7) *
        Math.exp(-(u * u) / 2) *
        hold;
      const i = (py * cw + px) * 4;
      data[i] = Math.round(255 * clamp01(0.5 + 0.5 * rippleShare * wobble));
      data[i + 1] = Math.round(255 * clamp01(0.5 - 0.5 * pushShare * waveAt(dy)));
      data[i + 2] = 128;
      data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return { href: canvas.toDataURL(), width: w, height, reach };
}

function compile(gl: WebGLRenderingContext, type: number, source: string) {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return shader;
  gl.deleteShader(shader);
  return null;
}

function createLight(canvas: HTMLCanvasElement): Light | null {
  const gl = canvas.getContext("webgl", {
    alpha: true,
    antialias: false,
    depth: false,
    stencil: false,
    premultipliedAlpha: true,
    powerPreference: "low-power",
  });
  if (!gl) return null;
  const vs = compile(gl, gl.VERTEX_SHADER, VERTEX);
  const fs = compile(gl, gl.FRAGMENT_SHADER, FRAGMENT);
  const program = gl.createProgram();
  if (!vs || !fs || !program) return null;
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  const buffer = gl.createBuffer();
  if (!buffer) return null;
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(
    gl.ARRAY_BUFFER,
    new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
    gl.STATIC_DRAW,
  );
  const pos = gl.getAttribLocation(program, "a_pos");
  gl.enableVertexAttribArray(pos);
  gl.vertexAttribPointer(pos, 2, gl.FLOAT, false, 0, 0);
  gl.useProgram(program);
  return {
    gl,
    program,
    buffer,
    uResolution: gl.getUniformLocation(program, "u_resolution"),
    uProgress: gl.getUniformLocation(program, "u_progress"),
    uPhase: gl.getUniformLocation(program, "u_phase"),
    uIntensity: gl.getUniformLocation(program, "u_intensity"),
    uTilt: gl.getUniformLocation(program, "u_tilt"),
  };
}

const PrismSweep = memo(
  ({
    children,
    trigger = 0,
    duration = 1350,
    intensity = 0.84,
    tilt = 0.27,
    frost = 5,
    warpFilter = true,
    warpStrength = 14,
    warpRipple = 4,
    paused = false,
    reducedMotion = false,
    className,
  }: PrismSweepProps) => {
    const rootRef = useRef<HTMLDivElement>(null);
    const contentRef = useRef<HTMLDivElement>(null);
    const overlayRef = useRef<HTMLDivElement>(null);
    const frostRef = useRef<HTMLDivElement>(null);
    const lightRef = useRef<Light | null>(null);
    const glRef = useRef<WebGLRenderingContext | null>(null);
    const mapImageRef = useRef<SVGFEImageElement>(null);
    const dispRef = useRef<SVGFEDisplacementMapElement>(null);
    const rawId = useId();
    const filterId = `sg-prism-${rawId.replace(/[^a-zA-Z0-9_-]/g, "")}`;

    const box = useRef({ w: 0, h: 0, bw: 1, bh: 1 });
    const sweep = useRef({ active: false, progress: 0, phase: PHASE_START - PHASE_STEP });
    const lastTrigger = useRef(trigger);
    const [map, setMap] = useState<WarpMap | null>(null);
    const mapRef = useRef(map);
    mapRef.current = map;

    const live = useRef({ duration, intensity, tilt, warpFilter, warpStrength, warpRipple, reducedMotion });
    live.current = { duration, intensity, tilt, warpFilter, warpStrength, warpRipple, reducedMotion };

    const rebuild = useRef<(() => void) | null>(null);
    rebuild.current = () => {
      const l = live.current;
      const { w, h } = box.current;
      setMap(l.warpFilter ? buildWarpMap(w, h, l.tilt, l.warpStrength, l.warpRipple) : null);
    };

    const render = useRef<(() => void) | null>(null);
    render.current = () => {
      const l = live.current;
      const s = sweep.current;
      const envelope = envelopeAt(s.progress);
      const front = frontAt(s.progress);

      const light = lightRef.current;
      if (light && !light.gl.isContextLost()) {
        const { gl } = light;
        gl.viewport(0, 0, box.current.bw, box.current.bh);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        if (s.active) {
          gl.useProgram(light.program);
          gl.uniform2f(light.uResolution, box.current.bw, box.current.bh);
          gl.uniform1f(light.uProgress, s.progress);
          gl.uniform1f(light.uPhase, s.phase);
          gl.uniform1f(light.uIntensity, l.intensity);
          gl.uniform1f(light.uTilt, l.tilt);
          gl.drawArrays(gl.TRIANGLES, 0, 6);
        }
      }

      const frostEl = frostRef.current;
      if (frostEl) {
        const peak = (front + 0.06) * 100;
        frostEl.style.opacity = s.active ? envelope.toFixed(3) : "0";
        frostEl.style.setProperty("--prism-start", `${(peak - 24).toFixed(1)}%`);
        frostEl.style.setProperty("--prism-peak", `${peak.toFixed(1)}%`);
        frostEl.style.setProperty("--prism-end", `${(peak + 20).toFixed(1)}%`);
      }

      const m = mapRef.current;
      const warping = s.active && l.warpFilter && m !== null;
      if (warping) {
        mapImageRef.current?.setAttribute("y", ((front + WARP_TOP) * box.current.h).toFixed(2));
        dispRef.current?.setAttribute("scale", (2 * m.reach * envelope).toFixed(3));
      }
      const content = contentRef.current;
      if (content) content.style.filter = warping ? `url(#${filterId})` : "";

      const overlay = overlayRef.current;
      if (overlay) overlay.style.visibility = s.active ? "visible" : "hidden";
    };

    const loop = useAnimationLoop({
      target: rootRef,
      halted: paused,
      onResize: (m: Metrics) => {
        const changed =
          Math.abs(m.width - box.current.w) > 1 || Math.abs(m.height - box.current.h) > 1;
        box.current = { w: m.width, h: m.height, bw: m.bufferWidth, bh: m.bufferHeight };
        const canvas = lightRef.current?.gl.canvas;
        if (canvas instanceof HTMLCanvasElement) {
          canvas.width = m.bufferWidth;
          canvas.height = m.bufferHeight;
        }
        if (changed) rebuild.current?.();
      },
      onFrame: ({ dt }) => {
        const s = sweep.current;
        if (!s.active) {
          render.current?.();
          return false;
        }
        s.progress = Math.min(1, s.progress + (dt * 1000) / Math.max(live.current.duration, 1));
        if (s.progress >= 1) s.active = false;
        render.current?.();
        return s.active ? undefined : false;
      },
      gl: () => glRef.current,
    });

    useEffect(() => {
      const overlay = overlayRef.current;
      if (!overlay) return;
      const canvas = document.createElement("canvas");
      canvas.className = "pointer-events-none absolute inset-0 h-full w-full";
      canvas.style.setProperty("mask-image", EDGE_FADE);
      canvas.style.setProperty("-webkit-mask-image", EDGE_FADE);
      overlay.appendChild(canvas);
      const light = createLight(canvas);
      lightRef.current = light;
      glRef.current = light?.gl ?? null;
      loop.resize();
      return () => {
        lightRef.current = null;
        glRef.current = null;
        canvas.remove();
      };
    }, [loop]);

    useEffect(() => {
      rebuild.current?.();
    }, [warpFilter, warpStrength, warpRipple, tilt]);

    useEffect(() => {
      if (trigger === lastTrigger.current) return;
      lastTrigger.current = trigger;
      if (trigger <= 0 || live.current.reducedMotion) return;
      const s = sweep.current;
      sweep.current = { active: true, progress: 0, phase: (s.phase + PHASE_STEP) % 1 };
      loop.start();
    }, [trigger, loop]);

    useEffect(() => {
      if (!reducedMotion || !sweep.current.active) return;
      sweep.current.active = false;
      render.current?.();
    }, [reducedMotion]);

    useEffect(() => {
      loop.paint();
    }, [intensity, tilt, frost, map, loop]);

    return (
      <div ref={rootRef} className={className ?? "relative"}>
        <svg aria-hidden focusable="false" className="pointer-events-none absolute h-0 w-0">
          <defs>
            <filter
              id={filterId}
              colorInterpolationFilters="sRGB"
              x="0"
              y="0"
              width="100%"
              height="100%"
            >
              {map ? (
                <>
                  <feFlood floodColor="rgb(128, 128, 128)" result="neutral" />
                  <feImage
                    ref={mapImageRef}
                    href={map.href}
                    x="0"
                    y={-map.height}
                    width={map.width}
                    height={map.height}
                    preserveAspectRatio="none"
                    result="wave"
                  />
                  <feComposite in="wave" in2="neutral" operator="over" result="map" />
                  <feDisplacementMap
                    ref={dispRef}
                    in="SourceGraphic"
                    in2="map"
                    scale={0}
                    xChannelSelector="R"
                    yChannelSelector="G"
                  />
                </>
              ) : null}
            </filter>
          </defs>
        </svg>

        <div ref={contentRef}>{children}</div>

        <div
          ref={overlayRef}
          aria-hidden
          className="pointer-events-none absolute inset-0 overflow-hidden"
          style={{ visibility: "hidden" }}
        >
          <div
            ref={frostRef}
            className="absolute inset-0"
            style={{
              opacity: 0,
              backdropFilter: `blur(${frost}px)`,
              WebkitBackdropFilter: `blur(${frost}px)`,
              maskImage: `linear-gradient(to bottom, transparent var(--prism-start, 0%), #000 var(--prism-peak, 0%), transparent var(--prism-end, 0%)), ${EDGE_FADE}`,
              WebkitMaskImage: `linear-gradient(to bottom, transparent var(--prism-start, 0%), #000 var(--prism-peak, 0%), transparent var(--prism-end, 0%)), ${EDGE_FADE}`,
              maskComposite: "intersect",
              WebkitMaskComposite: "source-in",
            }}
          />
        </div>
      </div>
    );
  },
);

PrismSweep.displayName = "PrismSweep";

export default PrismSweep;
