// Adapted from React Bits (https://reactbits.dev) - MIT licensed.
// Restyled and re-tooled for the Motion Garden bench.
'use client'

import React, { useEffect, useRef } from 'react'
import { useAnimationLoop, type Metrics } from '@/hooks/use-animation-loop'

interface RibbonsOptions {
  colorSaturation: string
  colorBrightness: string
  colorAlpha: number
  colorCycleSpeed: number
  verticalPosition: 'top' | 'middle' | 'bottom' | 'random'
  horizontalSpeed: number
  ribbonCount: number
  strokeSize: number
  parallaxAmount: number
  animateSections: boolean
  color?: string
  paused?: boolean
}

interface Point {
  x: number
  y: number
}

interface RibbonSection {
  point1: Point
  point2: Point
  point3: Point
  color: number | string
  delay: number
  dir: 'left' | 'right'
  alpha: number
  phase: number
}

const FRAMES_PER_SECTION = 8
const FRAMES_TO_FULL = 78
const FRAMES_TO_GONE = 157
const FRESH = 0.5

const seeded = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}

const Ribbons: React.FC<RibbonsOptions> = (options) => {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  // Live options for the frame body. The init effect below runs once, so it
  // must not close over props.
  const optionsRef = useRef(options)
  useEffect(() => {
    optionsRef.current = options
  })

  const drawRef = useRef<((dt: number) => void | false) | null>(null)
  const measureRef = useRef<((m: Metrics) => void) | null>(null)
  const isLaid = useRef(false)
  const luck = useRef(0)
  const moved = useRef(0)

  const loop = useAnimationLoop({
    target: containerRef,
    halted: options.paused ?? false,
    haltOffscreen: true,
    // Ribbon geometry is computed in CSS pixels, so the backing store stays 1:1.
    dpr: 1,
    onResize: (metrics) => measureRef.current?.(metrics),
    onFrame: ({ dt }) => (drawRef.current ? drawRef.current(dt) : false),
  })
  // Persist ribbons across effect re-runs — the effect re-runs on every option
  // change (including pause), so keeping the field in a ref freezes it in place
  // instead of clearing and respawning on each toggle.
  const ribbonsRef = useRef<RibbonSection[][]>([])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return

    const context = canvas.getContext('2d')
    if (!context) return

    let width = 0
    let height = 0
    let scroll = 0
    const ribbons = ribbonsRef.current

    let chance = Math.random
    const random = (min: number, max: number): number => {
      return chance() * (max - min) + min
    }

    const screenInfo = (): {
      width: number
      height: number
      scrolly: number
    } => {
      const w = window
      const d = document.documentElement
      const b = document.body
      return {
        width: w.innerWidth || d.clientWidth || b.clientWidth,
        height: w.innerHeight || d.clientHeight || b.clientHeight,
        scrolly: w.scrollY || d.scrollTop || b.scrollTop,
      }
    }

    const createPoint = (x: number, y: number): Point => ({ x, y })

    const stop = 1000
    const hide = 200

    const lay = (
      ribbon: RibbonSection[],
      from: Point,
      to: Point,
      { dir, color, delay: wait }: Pick<RibbonSection, 'dir' | 'color' | 'delay'>
    ) => {
      const min = 0 - hide
      const max = width + hide
      let point1 = from
      let point2 = to
      let delay = wait

      for (let i = 0; i < stop; i++) {
        const movex = Math.round(random(-0.2, 0.8) * optionsRef.current.horizontalSpeed)
        const movey = Math.round(random(-0.5, 0.5) * (height * 0.25))

        const point3 = createPoint(
          point2.x + (dir === 'right' ? movex : -movex),
          point2.y + movey
        )

        if (
          (dir === 'right' && point2.x >= max) ||
          (dir === 'left' && point2.x <= min)
        ) {
          break
        }

        ribbon.push({
          point1: createPoint(point1.x, point1.y),
          point2: createPoint(point2.x, point2.y),
          point3,
          color,
          delay,
          dir,
          alpha: 0,
          phase: 0,
        })

        point1 = createPoint(point2.x, point2.y)
        point2 = createPoint(point3.x, point3.y)

        delay += 4
      }
    }

    const addRibbon = () => {
      const dir = Math.round(random(1, 9)) > 5 ? 'right' : 'left'
      const min = 0 - hide
      const max = width + hide
      const startx = dir === 'right' ? min : max
      let starty = Math.round(random(0, height))

      if (/^(top|min)$/i.test(optionsRef.current.verticalPosition)) {
        starty = 0 + hide
      } else if (/^(middle|center)$/i.test(optionsRef.current.verticalPosition)) {
        starty = height / 2
      } else if (/^(bottom|max)$/i.test(optionsRef.current.verticalPosition)) {
        starty = height - hide
      }

      const ribbon: RibbonSection[] = []
      const start = createPoint(startx, starty)

      const color = optionsRef.current.color || Math.round(random(35, 40))
      lay(ribbon, start, start, { dir, color, delay: 0 })
      ribbons.push(ribbon)
    }

    let speed = optionsRef.current.horizontalSpeed
    const layAnew = (ribbon: RibbonSection[]) => {
      const next = ribbon.findIndex(({ delay }) => delay > 0)
      if (next < 1) return
      const { point2, point3, dir, color } = ribbon[next - 1]
      const { delay } = ribbon[next]
      ribbon.length = next
      lay(ribbon, point2, point3, { dir, color, delay })
    }

    const layStill = () => {
      luck.current ||= 1 + Math.floor(Math.random() * 1e9)
      ribbons.length = 0
      while (ribbons.length < optionsRef.current.ribbonCount) {
        chance = seeded(luck.current + ribbons.length * 7919)
        addRibbon()
      }
      chance = Math.random
      for (const ribbon of ribbons) {
        const now = (ribbon.length / 2) * FRAMES_PER_SECTION + FRAMES_TO_FULL
        const seen = ribbon.flatMap((section, i) => {
          const age = now - i * FRAMES_PER_SECTION
          if (age >= FRAMES_TO_GONE) return []
          const phase = Math.max(0, age * 0.02)
          return [{ ...section, delay: Math.max(0, -age / 2), phase, alpha: Math.sin(phase) }]
        })
        const middle = seen.reduce((sum, { point2 }) => sum + point2.y, 0) / Math.max(seen.length, 1)
        const shift = Math.min(Math.max(middle, height * 0.2), height * 0.8) - middle
        for (const { point1, point2, point3 } of seen)
          for (const point of [point1, point2, point3]) point.y += shift
        ribbon.splice(0, ribbon.length, ...seen)
      }
      isLaid.current = true
    }
    const stretch = (across: number, down: number) => {
      for (const { point1, point2, point3 } of ribbons.flat())
        for (const point of [point1, point2, point3]) {
          point.x *= across
          point.y *= down
        }
    }

    const drawRibbonSection = (section: RibbonSection, steps: number): boolean => {
      if (section.phase >= 1 && section.alpha <= 0) {
        return true
      }

      if (section.delay <= 0) {
        section.phase += 0.02 * steps
        section.alpha = Math.sin(section.phase) * 1
        section.alpha = Math.max(0, Math.min(section.alpha, 1))

        if (optionsRef.current.animateSections) {
          const mod = Math.sin(1 + (section.phase * Math.PI) / 2) * 0.1 * steps

          if (section.dir === 'right') {
            section.point1.x += mod
            section.point2.x += mod
            section.point3.x += mod
          } else {
            section.point1.x -= mod
            section.point2.x -= mod
            section.point3.x -= mod
          }

          section.point1.y += mod
          section.point2.y += mod
          section.point3.y += mod
        }
      } else {
        section.delay -= 0.5 * steps
      }

      const color = optionsRef.current.color || section.color
      let c: string
      if (typeof color === 'string') {
        c = `${color}${Math.round(section.alpha * 255)
          .toString(16)
          .padStart(2, '0')}`
      } else {
        c = `hsla(${color}, ${optionsRef.current.colorSaturation}, ${optionsRef.current.colorBrightness}, ${section.alpha})`
      }

      context.save()

      if (optionsRef.current.parallaxAmount !== 0) {
        context.translate(0, scroll * optionsRef.current.parallaxAmount)
      }

      context.beginPath()
      context.moveTo(section.point1.x, section.point1.y)
      context.lineTo(section.point2.x, section.point2.y)
      context.lineTo(section.point3.x, section.point3.y)
      context.fillStyle = c
      context.fill()

      if (optionsRef.current.strokeSize > 0) {
        context.lineWidth = optionsRef.current.strokeSize
        context.strokeStyle = c
        context.lineCap = 'round'
        context.stroke()
      }

      context.restore()

      return false
    }

    const onDraw = (dt: number) => {
      const isStill = optionsRef.current.paused
      if (width <= 0 || height <= 0) return isStill ? false : undefined
      moved.current += isStill ? 0 : dt
      if (speed !== optionsRef.current.horizontalSpeed) {
        speed = optionsRef.current.horizontalSpeed
        ribbons.forEach(layAnew)
      }
      if (isStill && moved.current < FRESH && !isLaid.current) layStill()
      context.globalAlpha = optionsRef.current.colorAlpha

      for (let i = 0; i < ribbons.length; i++) {
        if (!ribbons[i]) {
          ribbons.splice(i, 1)
          i--
        }
      }

      context.clearRect(0, 0, width, height)

      for (let i = 0; i < ribbons.length; i++) {
        const ribbon = ribbons[i]
        if (ribbon) {
          for (let j = 0; j < ribbon.length; j++) {
            if (drawRibbonSection(ribbon[j], dt * 60)) {
              ribbon.splice(j, 1)
              j--
            }
          }

          if (ribbon.length === 0) {
            // @ts-expect-error slot is tombstoned with null and compacted by the filter below
            ribbons[i] = null
          }
        }
      }

      if (isStill) return false
      if (ribbons.filter(Boolean).length < optionsRef.current.ribbonCount) {
        addRibbon()
      }
    }
    drawRef.current = onDraw

    // Measures the container, not the canvas. Observing the canvas whose size
    // you are setting is a feedback loop.
    measureRef.current = ({ width: w, height: h }) => {
      if (w <= 0 || h <= 0) return
      if (optionsRef.current.paused && width > 0 && height > 0) stretch(w / width, h / height)
      width = w
      height = h
      canvas.width = w
      canvas.height = h
    }

    const onScroll = () => {
      scroll = screenInfo().scrolly
    }

    window.addEventListener('scroll', onScroll)
    loop.resize()
    loop.start()

    return () => {
      drawRef.current = null
      measureRef.current = null
      window.removeEventListener('scroll', onScroll)
    }
    // Runs once: every live value is read through optionsRef inside the frame.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const { verticalPosition, horizontalSpeed, ribbonCount } = options
  useEffect(() => {
    isLaid.current = false
    loop.paint()
  }, [verticalPosition, horizontalSpeed, ribbonCount, loop])

  const { color, colorAlpha, colorSaturation, colorBrightness, strokeSize } = options
  useEffect(() => {
    loop.paint()
  }, [color, colorAlpha, colorSaturation, colorBrightness, strokeSize, loop])

  return (
    <div ref={containerRef} className="absolute inset-0">
      <canvas ref={canvasRef} className="absolute inset-0 block h-full w-full" />
    </div>
  )
}

export default Ribbons
