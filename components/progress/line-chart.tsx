'use client'

import { useEffect, useRef, useState } from 'react'
import { formatNumber, niceTicks, type Point } from '@/lib/progress'

const HEIGHT = 200
const TOP = 24
const BOTTOM = 24
const RIGHT = 14

/** One measure over time. Every value is also in the table next to it, so the chart is described, not repeated, to screen readers. */
export function LineChart({ points, unit, label, timeZone }: { points: Point[]; unit: string; label: string; timeZone: string }) {
  const box = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  const [active, setActive] = useState<number | null>(null)

  useEffect(() => {
    const el = box.current
    if (!el) return
    const observer = new ResizeObserver(([entry]) => setWidth(Math.round(entry.contentRect.width)))
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  const date = (t: number, long = false) =>
    new Intl.DateTimeFormat('es-AR', { day: 'numeric', month: 'short', ...(long ? { year: 'numeric' as const } : {}), timeZone }).format(new Date(t))

  if (points.length === 0) return null
  const last = points.length - 1
  const values = points.map((p) => p.value)
  const ticks = niceTicks(Math.min(...values), Math.max(...values))
  const left = Math.max(...ticks.map((t) => formatNumber(t, 2).length)) * 7 + 12
  const plotWidth = Math.max(width - left - RIGHT, 1)
  const [t0, t1] = [points[0].t, points[last].t]
  const x = (t: number) => (t1 === t0 ? left + plotWidth / 2 : left + ((t - t0) / (t1 - t0)) * plotWidth)
  const y = (v: number) => TOP + (1 - (v - ticks[0]) / (ticks[ticks.length - 1] - ticks[0])) * (HEIGHT - TOP - BOTTOM)
  const shown = active === null ? null : points[Math.min(active, last)]
  const valueText = (v: number) => `${formatNumber(v)} ${unit}`

  function pick(clientX: number) {
    const rect = box.current?.getBoundingClientRect()
    if (!rect) return
    const px = clientX - rect.left
    let nearest = 0
    points.forEach((p, i) => {
      if (Math.abs(x(p.t) - px) < Math.abs(x(points[nearest].t) - px)) nearest = i
    })
    setActive(nearest)
  }

  function onKeyDown(e: React.KeyboardEvent) {
    const from = active ?? last
    if (e.key === 'ArrowLeft') setActive(Math.max(from - 1, 0))
    else if (e.key === 'ArrowRight') setActive(Math.min(from + 1, last))
    else if (e.key === 'Escape') setActive(null)
    else return
    e.preventDefault()
  }

  const summary = `${label}: ${points.length === 1 ? `${valueText(values[0])} el ${date(t0, true)}` : `de ${valueText(values[0])} (${date(t0, true)}) a ${valueText(values[last])} (${date(t1, true)}), ${points.length} registros`}.`

  return (
    <div
      ref={box}
      role="group"
      tabIndex={0}
      aria-label={`${summary} Usá las flechas para recorrer los valores.`}
      className="relative w-full touch-pan-y rounded-lg outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
      style={{ height: HEIGHT }}
      onPointerMove={(e) => pick(e.clientX)}
      onPointerDown={(e) => pick(e.clientX)}
      onPointerLeave={() => setActive(null)}
      onFocus={(e) => e.currentTarget.matches(':focus-visible') && setActive(last)}
      onBlur={() => setActive(null)}
      onKeyDown={onKeyDown}
    >
      {width > 0 ? (
        <svg width={width} height={HEIGHT} aria-hidden="true" className="block">
          {ticks.map((tick) => (
            <g key={tick}>
              <line x1={left} x2={width - RIGHT} y1={y(tick)} y2={y(tick)} className="stroke-border" strokeWidth={1} />
              <text x={left - 8} y={y(tick)} dy="0.32em" textAnchor="end" className="fill-muted-foreground text-[11px] tabular-nums">
                {formatNumber(tick, 2)}
              </text>
            </g>
          ))}
          <text x={points.length === 1 ? x(t0) : left} y={HEIGHT - 6} textAnchor={points.length === 1 ? 'middle' : 'start'} className="fill-muted-foreground text-[11px]">
            {date(t0)}
          </text>
          {points.length > 1 && date(t0) !== date(t1) ? (
            <text x={width - RIGHT} y={HEIGHT - 6} textAnchor="end" className="fill-muted-foreground text-[11px]">
              {date(t1)}
            </text>
          ) : null}
          {shown ? <line x1={x(shown.t)} x2={x(shown.t)} y1={TOP} y2={HEIGHT - BOTTOM} className="stroke-muted-foreground" strokeWidth={1} /> : null}
          <polyline points={points.map((p) => `${x(p.t)},${y(p.value)}`).join(' ')} fill="none" className="stroke-primary" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
          {points.map((p, i) =>
            // With many sessions only the line, the last one and the one being read keep a dot.
            points.length <= 20 || i === last || p === shown ? (
              <circle key={i} cx={x(p.t)} cy={y(p.value)} r={p === shown ? 6 : 4} className="fill-primary stroke-card" strokeWidth={2} />
            ) : null,
          )}
          {!shown ? (
            <text x={points.length === 1 ? x(t1) : width - RIGHT + 6} y={y(values[last]) - 11} textAnchor={points.length === 1 ? 'middle' : 'end'} className="fill-foreground text-xs font-semibold tabular-nums">
              {valueText(values[last])}
            </text>
          ) : null}
        </svg>
      ) : null}
      {shown ? (
        <div
          role="status"
          className="pointer-events-none absolute top-0 flex -translate-x-1/2 flex-col whitespace-nowrap rounded-lg border bg-popover px-2.5 py-1.5 text-popover-foreground shadow-sm"
          style={{ left: Math.min(Math.max(x(shown.t), 60), Math.max(width - 60, 60)) }}
        >
          <span className="text-sm font-bold tabular-nums">{valueText(shown.value)}</span>
          <span className="text-xs text-muted-foreground">{date(shown.t, true)}</span>
        </div>
      ) : null}
    </div>
  )
}

/** Small preview for a list row: shape only, the numbers are written beside it. */
export function Sparkline({ points }: { points: Point[] }) {
  if (points.length < 2) return null
  const [w, h, pad] = [72, 28, 4]
  const values = points.map((p) => p.value)
  const [min, max] = [Math.min(...values), Math.max(...values)]
  const [t0, t1] = [points[0].t, points[points.length - 1].t]
  const at = (p: Point) => [pad + ((p.t - t0) / (t1 - t0 || 1)) * (w - pad * 2), max === min ? h / 2 : pad + (1 - (p.value - min) / (max - min)) * (h - pad * 2)]
  const [cx, cy] = at(points[points.length - 1])
  return (
    <svg width={w} height={h} aria-hidden="true" className="shrink-0">
      <polyline points={points.map((p) => at(p).join(',')).join(' ')} fill="none" className="stroke-muted-foreground" strokeWidth={1.5} strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={cx} cy={cy} r={3} className="fill-primary" />
    </svg>
  )
}

/** Chooses which measure the chart shows. */
export function MetricPicker<K extends string>({ options, value, onChange, label }: { options: { key: K; label: string }[]; value: K; onChange: (key: K) => void; label: string }) {
  if (options.length < 2) return null
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-1.5">
      {options.map((o) => (
        <button
          key={o.key}
          type="button"
          aria-pressed={o.key === value}
          onClick={() => onChange(o.key)}
          className="min-h-8 rounded-full border px-3 text-xs font-semibold outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground"
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}
