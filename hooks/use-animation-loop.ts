"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef } from "react";

export interface Metrics {
  width: number;
  height: number;
  dpr: number;
  bufferWidth: number;
  bufferHeight: number;
}

export interface FrameInfo {
  now: number;
  dt: number;
  elapsed: number;
  frame: number;
}

export interface AnimationLoopHandle {
  start(): void;
  stop(): void;
  paint(): void;
  resize(): void;
  readonly running: boolean;
}

export interface AnimationLoopOptions {
  target: React.RefObject<HTMLElement | null>;
  resizesWith?: React.RefObject<HTMLElement | null>;
  halted?: boolean;
  haltOffscreen?: boolean;
  dpr?: number | "auto";
  onResize?(metrics: Metrics): void;
  onFrame?(info: FrameInfo): void | false;
  paintWhenHalted?: boolean;
  resizeDebounceMs?: number;
  gl?(): WebGLRenderingContext | WebGL2RenderingContext | null | undefined;
  onDispose?(): void;
  deps?: unknown[];
}

const MAX_DT = 1 / 15;
const LOOKS = 20;
const LOOK_MS = 100;
const LOOK_SLOWLY_MS = 500;
const AT_FIRST = { more: 2, less: 2 };
const LATER = { more: 5, less: LOOKS };
const STILL = 0.001;
const WATCHED_FRAMES = 12;

const differ = (a: number, b: number, by: number) => Math.abs(a - b) > by;

const boxesOf = ({ target, resizesWith }: AnimationLoopOptions) =>
  [target.current, resizesWith?.current]
    .map((el) => `${el?.offsetWidth} ${el?.offsetHeight}`)
    .join();

const isTransformed = (now: Metrics, el: HTMLElement) =>
  differ(now.width, el.offsetWidth, 1) ||
  differ(now.height, el.offsetHeight, 1);

const isTurned = (now: Metrics, el: HTMLElement) =>
  differ(
    now.width * el.offsetHeight,
    now.height * el.offsetWidth,
    now.width + now.height,
  );

const reachInTurn = (has: Metrics, now: Metrics, el: HTMLElement) => {
  const shape = (now.width * el.offsetHeight) / (now.height * el.offsetWidth);
  const distortion = Math.max(shape, 1 / shape);
  return distortion * Math.hypot(has.bufferWidth, has.bufferHeight);
};

const isBeyondView = (now: Metrics) =>
  now.width * now.height > 2 * window.innerWidth * window.innerHeight;

const needOf = (has: Metrics, now: Metrics, el: HTMLElement) => {
  const isNatural = !isTransformed(now, el);
  if (!isNatural && isBeyondView(now)) return null;
  const reach =
    !isNatural && isTurned(now, el) ? reachInTurn(has, now, el) : 0;
  const needsMore =
    now.bufferWidth > Math.max(has.bufferWidth, reach) + 1 ||
    now.bufferHeight > Math.max(has.bufferHeight, reach) + 1;
  if (needsMore) return "more";
  const needsLess =
    isNatural &&
    (now.bufferWidth < has.bufferWidth - 1 ||
      now.bufferHeight < has.bufferHeight - 1);
  return needsLess ? "less" : null;
};

const HAIR = 1e-6;

const isSeen = ({
  isIntersecting,
  boundingClientRect: box,
  intersectionRect: part,
}: IntersectionObserverEntry) =>
  isIntersecting &&
  (part.width * part.height > 0 || box.width * box.height === 0);

export function useAnimationLoop(
  options: AnimationLoopOptions,
): AnimationLoopHandle {
  const opts = useRef(options);
  useLayoutEffect(() => {
    opts.current = options;
  });

  const raf = useRef<number | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const look = useRef<ReturnType<typeof setTimeout> | null>(null);
  const drawn = useRef<Metrics | null>(null);
  const running = useRef(false);
  const disposed = useRef(false);
  const offscreen = useRef(false);
  const resting = useRef(false);
  const startedAt = useRef(0);
  const last = useRef(0);
  const beat = useRef(0);
  const frame = useRef(0);
  const fitted = useRef("");
  const watched = useRef(0);
  const isUnheard = useRef(false);
  const isAhead = useRef(false);
  const redrawn = useRef(false);
  const redrawnInARow = useRef(0);

  const measure = useCallback((): Metrics | null => {
    const el = opts.current.target.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    const cap = opts.current.dpr ?? "auto";
    const limit = cap === "auto" ? 2 : cap;
    const dpr = Math.min(
      typeof window === "undefined" ? 1 : window.devicePixelRatio || 1,
      limit,
    );
    return {
      width: rect.width,
      height: rect.height,
      dpr,
      bufferWidth: Math.max(1, Math.round(rect.width * dpr)),
      bufferHeight: Math.max(1, Math.round(rect.height * dpr)),
    };
  }, []);

  const draw = useCallback((): boolean => {
    const now = beat.current;
    if (startedAt.current === 0) startedAt.current = now;
    const dt = last.current === 0 ? 0 : Math.min((now - last.current) / 1000, MAX_DT);
    last.current = now;

    const info: FrameInfo = {
      now,
      dt,
      elapsed: (now - startedAt.current) / 1000,
      frame: frame.current++,
    };

    const verdict = opts.current.onFrame?.(info);

    if (disposed.current) return false;

    if (verdict === false || opts.current.halted || offscreen.current) {
      resting.current = verdict !== false && !opts.current.halted;
      running.current = false;
      raf.current = null;
      return false;
    }
    return true;
  }, []);

  const fit = useCallback(() => {
    const metrics = measure();
    if (!metrics) return false;
    drawn.current = metrics;
    fitted.current = boxesOf(opts.current);
    opts.current.onResize?.(metrics);
    return true;
  }, [measure]);

  const tick = useCallback(
    function tick(now: number) {
      if (disposed.current) return;
      const isOwed = last.current > 0 && last.current < beat.current;
      if (isOwed && !draw()) return;
      beat.current = Math.max(beat.current, now);
      isAhead.current =
        isUnheard.current ||
        (watched.current > 0 && boxesOf(opts.current) !== fitted.current);
      isUnheard.current = false;
      watched.current -= 1;
      if (isAhead.current) {
        const mine = raf.current;
        fit();
        isAhead.current = raf.current === mine;
        if (!isAhead.current) return;
      }
      redrawnInARow.current = redrawn.current ? redrawnInARow.current + 1 : 0;
      redrawn.current = false;
      const isLeftToObserver = redrawnInARow.current > 1 && !isAhead.current;
      if (isLeftToObserver || draw()) raf.current = requestAnimationFrame(tick);
    },
    [draw, fit],
  );

  const drawBeforePaint = useCallback(() => {
    if (raf.current === null) return;
    cancelAnimationFrame(raf.current);
    redrawn.current = draw();
    if (redrawn.current) raf.current = requestAnimationFrame(tick);
  }, [draw, tick]);

  const start = useCallback(() => {
    if (disposed.current || running.current) return;
    resting.current = false;
    running.current = true;
    redrawn.current = false;
    last.current = 0;
    beat.current = Math.max(beat.current, performance.now());
    raf.current = requestAnimationFrame(tick);
  }, [tick]);

  const stop = useCallback(() => {
    resting.current = false;
    running.current = false;
    if (raf.current !== null) {
      cancelAnimationFrame(raf.current);
      raf.current = null;
    }
  }, []);

  const paint = useCallback(() => start(), [start]);

  const resize = useCallback(() => {
    if (!fit()) return;
    isAhead.current = false;
    redrawn.current = false;
    if (opts.current.paintWhenHalted !== false) paint();
    else if (!opts.current.halted) start();
  }, [fit, paint, start]);

  const follow = useCallback(() => {
    let looks = 0;
    let rest = AT_FIRST;
    let before = drawn.current;
    const again = () => {
      look.current = null;
      const el = opts.current.target.current;
      const now = measure();
      const sized = drawn.current;
      if (disposed.current || !el || !now || !before || !sized) return;
      const isStill =
        !differ(now.width, before.width, STILL) &&
        !differ(now.height, before.height, STILL);
      const need = needOf(sized, now, el);
      const isDebouncing = timer.current !== null;
      looks = isStill ? looks + 1 : 0;
      before = now;
      if (need && looks >= rest[need] && !isDebouncing) {
        resize();
        rest = LATER;
      }
      if (looks < LOOKS) look.current = setTimeout(again, LOOK_MS);
      else if (isTransformed(now, el))
        look.current = setTimeout(again, LOOK_SLOWLY_MS);
    };
    if (look.current !== null) clearTimeout(look.current);
    look.current = setTimeout(again, LOOK_MS);
  }, [measure, resize]);

  const deps = options.deps ?? [];

  useEffect(() => {
    disposed.current = false;
    const el = opts.current.target.current;
    if (!el) return;

    const run = () => {
      if (disposed.current) return;
      resize();
      follow();
    };

    const observer = new ResizeObserver(() => {
      const wait = opts.current.resizeDebounceMs ?? 0;
      if (wait <= 0) {
        const isDrawn =
          isAhead.current && boxesOf(opts.current) === fitted.current;
        isAhead.current = false;
        isUnheard.current = false;
        watched.current = WATCHED_FRAMES;
        if (isDrawn) {
          follow();
          return;
        }
        run();
        drawBeforePaint();
        return;
      }
      if (timer.current !== null) clearTimeout(timer.current);
      timer.current = setTimeout(() => {
        timer.current = null;
        run();
      }, wait);
    });
    observer.observe(el);
    const other = opts.current.resizesWith?.current;
    if (other) observer.observe(other);
    isUnheard.current = !opts.current.resizeDebounceMs;

    let density: MediaQueryList | undefined;
    const hearDensity = () => {
      density?.removeEventListener("change", hearDensity);
      density = window.matchMedia?.(
        `(resolution: ${window.devicePixelRatio}dppx)`,
      );
      density?.addEventListener("change", hearDensity);
      follow();
    };

    resize();
    hearDensity();
    if (!opts.current.halted) start();

    return () => {
      disposed.current = true;
      running.current = false;
      if (raf.current !== null) {
        cancelAnimationFrame(raf.current);
        raf.current = null;
      }
      if (timer.current !== null) {
        clearTimeout(timer.current);
        timer.current = null;
      }
      if (look.current !== null) {
        clearTimeout(look.current);
        look.current = null;
      }
      density?.removeEventListener("change", hearDensity);
      observer.disconnect();
      resting.current = false;
      opts.current.onDispose?.();
      const context = opts.current.gl?.();
      context?.getExtension("WEBGL_lose_context")?.loseContext();
      startedAt.current = 0;
      last.current = 0;
      frame.current = 0;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- options live in a ref; deps is the caller's rebuild key
  }, deps);

  const halted = options.halted ?? false;
  useEffect(() => {
    if (!halted) start();
  }, [halted, start]);

  const haltOffscreen = options.haltOffscreen ?? false;
  useEffect(() => {
    const el = opts.current.target.current;
    if (!haltOffscreen || !el) return;
    const wake = () => {
      if (resting.current && !opts.current.halted) start();
    };
    const watcher = new IntersectionObserver(
      (entries) => {
        offscreen.current = !isSeen(entries[entries.length - 1]);
        if (!offscreen.current) wake();
      },
      { rootMargin: "64px", threshold: [0, HAIR] },
    );
    watcher.observe(el);
    return () => {
      watcher.disconnect();
      offscreen.current = false;
      wake();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- options live in a ref; deps is the caller's rebuild key
  }, [haltOffscreen, start, ...deps]);

  return useMemo<AnimationLoopHandle>(
    () => ({
      start,
      stop,
      paint,
      resize,
      get running() {
        return running.current;
      },
    }),
    [start, stop, paint, resize],
  );
}
