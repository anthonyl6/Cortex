import type { ButtonHTMLAttributes, ReactNode } from 'react'

/** Corner brackets: the blueprint "registration marks" on every frame. */
export function Corners() {
  const c = 'absolute size-2.5 border-signal/80'
  return (
    <div className="pointer-events-none absolute inset-0">
      <span className={`${c} -left-px -top-px border-l border-t`} />
      <span className={`${c} -right-px -top-px border-r border-t`} />
      <span className={`${c} -bottom-px -left-px border-b border-l`} />
      <span className={`${c} -bottom-px -right-px border-b border-r`} />
    </div>
  )
}

export function Frame({ children, className = '' }: { children: ReactNode; className?: string }) {
  // Don't stack `relative` with a caller's `absolute`: Tailwind emits `relative` later, so it would win.
  const position = /\b(absolute|fixed)\b/.test(className) ? '' : 'relative '
  return (
    <div className={`${position}border border-bp-line/70 bg-bp-900/80 backdrop-blur-sm ${className}`}>
      <Corners />
      {children}
    </div>
  )
}

export function SectionTitle({ children, aside }: { children: ReactNode; aside?: ReactNode }) {
  return (
    <div className="mb-2 flex items-center gap-2 text-[10px] tracking-[0.22em] text-bp-dim uppercase">
      <span>{children}</span>
      <span className="h-px flex-1 bg-bp-line/60" />
      {aside}
    </div>
  )
}

export function Stat({ label, value, unit, tone = 'ink' }: { label: string; value: ReactNode; unit?: string; tone?: 'ink' | 'signal' | 'warn' | 'ok' }) {
  const color = { ink: 'text-ink', signal: 'text-signal', warn: 'text-warn', ok: 'text-ok' }[tone]
  return (
    <div className="border border-bp-line/50 bg-bp-950/40 px-2.5 py-2">
      <div className="text-[9px] tracking-[0.2em] text-bp-dim uppercase">{label}</div>
      <div className={`mt-0.5 text-sm tabular-nums ${color}`}>
        {value}
        {unit && <span className="ml-1 text-[10px] text-bp-dim">{unit}</span>}
      </div>
    </div>
  )
}

type Variant = 'primary' | 'ghost' | 'danger'
export function Button({ variant = 'ghost', className = '', ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  const styles: Record<Variant, string> = {
    primary: 'border-signal bg-signal/15 text-signal hover:bg-signal/25 hover:shadow-[0_0_18px_rgba(94,231,255,0.35)]',
    ghost: 'border-bp-line text-ink/80 hover:border-signal/70 hover:text-signal',
    danger: 'border-warn/60 text-warn hover:bg-warn/10',
  }
  return (
    <button
      {...rest}
      className={`cursor-pointer border px-3 py-1.5 text-[11px] tracking-[0.18em] uppercase transition disabled:cursor-not-allowed disabled:opacity-35 ${styles[variant]} ${className}`}
    />
  )
}

export function Meter({ value, label, right, tone = 'signal' }: { value: number; label?: string; right?: ReactNode; tone?: 'signal' | 'warn' | 'ok' }) {
  const bar = { signal: 'bg-signal', warn: 'bg-warn', ok: 'bg-ok' }[tone]
  const pct = Math.max(0, Math.min(1, value)) * 100
  return (
    <div>
      {(label || right) && (
        <div className="mb-1 flex justify-between text-[10px] tracking-wider text-bp-dim">
          <span>{label}</span>
          <span className="tabular-nums text-ink/80">{right}</span>
        </div>
      )}
      <div className="relative h-1.5 bg-bp-800">
        <div className={`absolute inset-y-0 left-0 ${bar} transition-[width] duration-500`} style={{ width: `${pct}%` }} />
        {/* tick marks */}
        <div className="absolute inset-0 bg-[repeating-linear-gradient(90deg,transparent_0,transparent_calc(10%-1px),rgba(2,10,20,0.9)_calc(10%-1px),rgba(2,10,20,0.9)_10%)]" />
      </div>
    </div>
  )
}

export function Slider(props: {
  label: string
  value: number
  min: number
  max: number
  step: number
  onChange: (v: number) => void
  display: string
}) {
  return (
    <label className="block">
      <div className="mb-1 flex justify-between text-[10px] tracking-[0.18em] text-bp-dim uppercase">
        <span>{props.label}</span>
        <span className="tabular-nums text-signal">{props.display}</span>
      </div>
      <input
        type="range"
        className="w-full"
        min={props.min}
        max={props.max}
        step={props.step}
        value={props.value}
        onChange={(e) => props.onChange(Number(e.target.value))}
      />
    </label>
  )
}

export function Segmented<T extends string>({ options, value, onChange }: { options: { value: T; label: string }[]; value: T; onChange: (v: T) => void }) {
  return (
    <div className="flex border border-bp-line">
      {options.map((o) => (
        <button
          key={o.value}
          onClick={() => onChange(o.value)}
          className={`flex-1 cursor-pointer px-2 py-1.5 text-[11px] tracking-[0.16em] uppercase transition ${o.value === value ? 'bg-signal/15 text-signal' : 'text-bp-dim hover:text-ink'}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

/** Blueprint line chart (SVG). */
export function LineChart({ data, height = 140, emptyLabel = 'NO DATA' }: { data: number[]; height?: number; emptyLabel?: string }) {
  const W = 320
  const H = height
  const pad = { l: 30, r: 8, t: 8, b: 16 }
  const max = data.length ? Math.max(...data) * 1.05 : 1
  const min = data.length ? Math.max(0, Math.min(...data) * 0.9) : 0
  const x = (i: number) => pad.l + (i / Math.max(1, data.length - 1)) * (W - pad.l - pad.r)
  const y = (v: number) => pad.t + (1 - (v - min) / (max - min || 1)) * (H - pad.t - pad.b)
  const pts = data.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ')
  const last = data[data.length - 1]
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full">
      {[0, 0.25, 0.5, 0.75, 1].map((f) => {
        const yy = pad.t + f * (H - pad.t - pad.b)
        const v = max - f * (max - min)
        return (
          <g key={f}>
            <line x1={pad.l} x2={W - pad.r} y1={yy} y2={yy} stroke="#1b4466" strokeDasharray={f === 1 ? undefined : '2 3'} />
            <text x={pad.l - 4} y={yy + 3} textAnchor="end" fontSize="8" fill="#5b84a8">
              {data.length ? v.toFixed(2) : ''}
            </text>
          </g>
        )
      })}
      <line x1={pad.l} x2={pad.l} y1={pad.t} y2={H - pad.b} stroke="#1b4466" />
      {data.length > 1 ? (
        <>
          <polyline points={`${pad.l},${H - pad.b} ${pts} ${x(data.length - 1)},${H - pad.b}`} fill="rgba(94,231,255,0.06)" />
          <polyline points={pts} fill="none" stroke="#5ee7ff" strokeWidth="1.2" />
          <line x1={x(data.length - 1)} x2={x(data.length - 1)} y1={pad.t} y2={H - pad.b} stroke="#5ee7ff" strokeOpacity="0.3" />
          <circle cx={x(data.length - 1)} cy={y(last)} r="2.5" fill="#dff9ff" />
        </>
      ) : (
        <text x={W / 2} y={H / 2} textAnchor="middle" fontSize="9" letterSpacing="2" fill="#5b84a8">
          {emptyLabel}
        </text>
      )}
    </svg>
  )
}

export function Pill({ children, tone = 'dim' }: { children: ReactNode; tone?: 'dim' | 'signal' | 'warn' | 'ok' }) {
  const s = {
    dim: 'border-bp-line text-bp-dim',
    signal: 'border-signal/60 text-signal',
    warn: 'border-warn/60 text-warn',
    ok: 'border-ok/60 text-ok',
  }[tone]
  return <span className={`border px-1.5 py-px text-[9px] tracking-[0.18em] uppercase ${s}`}>{children}</span>
}
