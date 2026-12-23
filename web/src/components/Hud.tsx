import { useEffect, useState, type ReactNode } from 'react'
import { APP_NAME, APP_TAGLINE, APP_VERSION } from '../lib/brand'
import { REGIONS, type Region, type RegionId } from '../lib/regions'
import type { Training } from '../lib/useTrainingSim'
import { useBrain } from '../three/brainGeometry'
import { Corners, Frame } from './ui'

function Logo() {
  return (
    <svg viewBox="0 0 24 24" className="size-6 text-signal" fill="none" stroke="currentColor" strokeWidth="1.2">
      <path d="M12 2 21 7v10l-9 5-9-5V7z" />
      <path d="M12 7v10M7.5 9.5 12 12l4.5-2.5M7.5 14.5 12 12l4.5 2.5" strokeOpacity="0.6" />
      <circle cx="12" cy="12" r="1.6" fill="currentColor" />
    </svg>
  )
}

function useClock() {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000)
    return () => clearInterval(id)
  }, [])
  return now
}

export function TopBar({ crumbs, training, onHome }: { crumbs: ReactNode[]; training: Training; onHome: () => void }) {
  const now = useClock()
  const running = training.status === 'running'
  const last = training.losses[training.losses.length - 1]
  return (
    <header className="absolute inset-x-0 top-0 z-30 flex h-12 items-center gap-4 border-b border-bp-line/60 bg-bp-950/70 px-3 backdrop-blur-sm sm:px-5 lg:gap-6">
      <button onClick={onHome} className="flex shrink-0 cursor-pointer items-center gap-2.5">
        <Logo />
        <span className="text-sm font-bold tracking-[0.4em] text-ink uppercase">{APP_NAME}</span>
        <span className="hidden text-[10px] tracking-[0.2em] text-bp-dim uppercase xl:inline">
          // {APP_TAGLINE} · {APP_VERSION}
        </span>
      </button>

      <nav className="hidden min-w-0 items-center gap-2 truncate text-[11px] sm:flex tracking-[0.18em] text-bp-dim uppercase">
        {crumbs.map((c, i) => (
          <span key={i} className="flex items-center gap-2">
            {i > 0 && <span className="text-bp-line">/</span>}
            <span className={i === crumbs.length - 1 ? 'text-signal' : ''}>{c}</span>
          </span>
        ))}
      </nav>

      <div className="ml-auto flex min-w-0 items-center gap-5 text-[10px] tracking-[0.18em] text-bp-dim uppercase">
        <span className="flex min-w-0 items-center gap-2">
          <span className={`size-1.5 shrink-0 rounded-full ${running ? 'bp-blink bg-signal shadow-[0_0_8px_#5ee7ff]' : training.status === 'done' ? 'bg-ok' : 'bg-bp-dim'}`} />
          {running || training.status === 'paused' ? (
            <span className="truncate tabular-nums text-ink">
              Trainer {training.status} · {training.step}/{training.totalSteps}
              {last != null && <span className="hidden text-signal md:inline"> · loss {last.toFixed(3)}</span>}
            </span>
          ) : (
            <span>Trainer {training.status}</span>
          )}
        </span>
        <span className="hidden lg:inline">GPU 0 · sim</span>
        <span className="hidden tabular-nums text-ink/80 sm:inline">{now.toISOString().slice(11, 19)} UTC</span>
      </div>
    </header>
  )
}

/** Side panel: right-hand column on wide screens, bottom sheet on narrow ones. */
export const SIDE_PANEL =
  'absolute z-20 flex flex-col max-lg:inset-x-3 max-lg:bottom-3 max-lg:h-[55dvh] lg:top-16 lg:right-5 lg:bottom-16 lg:w-[400px]'

export function RegionIndex({
  selected,
  hover,
  onHover,
  onSelect,
  compact,
}: {
  selected: RegionId | null
  hover: RegionId | null
  onHover: (r: RegionId | null) => void
  onSelect: (r: RegionId) => void
  /** A panel is open: below lg the list folds away so it can't collide with it. */
  compact: boolean
}) {
  const [open, setOpen] = useState(() => window.innerWidth >= 640)
  const listHidden = !open ? 'hidden' : compact ? 'max-lg:hidden' : ''
  return (
    <Frame className="absolute top-16 left-3 z-20 flex max-h-[calc(100dvh-5.5rem)] w-56 flex-col p-3 sm:left-5 lg:w-64 lg:max-h-[calc(100dvh-10rem)] lg:short:max-h-[calc(100dvh-5.5rem)] short:p-2">
      <button
        onClick={() => setOpen((o) => !o)}
        className="flex cursor-pointer items-center justify-between text-[10px] tracking-[0.22em] text-bp-dim uppercase hover:text-signal"
        aria-expanded={open}
      >
        <span>Index</span>
        <span className="flex items-center gap-2">
          7 regions <span className={`transition-transform ${open ? 'rotate-180' : ''}`}>▾</span>
        </span>
      </button>
      <ul className={`bp-scroll mt-2 min-h-0 overflow-y-auto short:mt-1 ${listHidden}`}>
        {REGIONS.map((r) => {
          const active = selected === r.id
          const hot = hover === r.id
          return (
            <li key={r.id}>
              <button
                onClick={() => onSelect(r.id)}
                onPointerEnter={() => onHover(r.id)}
                onPointerLeave={() => onHover(null)}
                className={`group flex w-full cursor-pointer items-center gap-3 border-l px-2 py-1.5 text-left transition short:py-1 ${active ? 'border-signal bg-signal/10' : hot ? 'border-signal/60 bg-signal/5' : 'border-transparent'}`}
              >
                <span className="text-[10px] text-bp-dim tabular-nums">{r.code}</span>
                <span className="flex-1">
                  <span className={`block text-[11px] tracking-[0.18em] ${active || hot ? 'text-white' : 'text-ink/85'}`}>{r.name}</span>
                  <span className="block text-[9px] tracking-[0.14em] text-bp-dim uppercase tiny:hidden">{r.anatomy}</span>
                </span>
                <span className={`text-[10px] text-signal transition ${active || hot ? 'opacity-100' : 'opacity-0'}`}>→</span>
              </button>
            </li>
          )
        })}
      </ul>
    </Frame>
  )
}

export function RegionPanel({ region, onClose, children }: { region: Region; onClose: () => void; children: ReactNode }) {
  return (
    <Frame className={SIDE_PANEL}>
      <div className="flex items-start justify-between border-b border-bp-line/60 px-4 py-3">
        <div>
          <div className="text-[10px] tracking-[0.22em] text-bp-dim uppercase">
            {region.code} / {region.anatomy}
          </div>
          <div className="mt-0.5 text-lg font-medium tracking-[0.3em] text-white">{region.name}</div>
          <div className="mt-0.5 text-[10px] text-bp-dim">{region.role}</div>
        </div>
        <button onClick={onClose} className="cursor-pointer px-1 text-bp-dim hover:text-signal" aria-label="Close">
          ✕
        </button>
      </div>
      <div className="bp-scroll flex-1 overflow-y-auto p-4">{children}</div>
    </Frame>
  )
}

/** Engineering-drawing title block. */
export function TitleBlock({ sheet, title }: { sheet: string; title: string }) {
  const cell = 'border-bp-line/60 px-2 py-1'
  return (
    <div className="absolute bottom-5 left-5 z-20 hidden border border-bp-line/70 bg-bp-950/70 text-[9px] tracking-[0.18em] text-bp-dim uppercase backdrop-blur-sm lg:block short:hidden">
      <Corners />
      <div className="grid grid-cols-[auto_auto_auto]">
        <div className={`${cell} col-span-3 border-b text-[11px] text-ink`}>
          {APP_NAME} / {title}
        </div>
        <div className={`${cell} border-r`}>Sheet {sheet}</div>
        <div className={`${cell} border-r`}>Scale 1:1</div>
        <div className={cell}>Rev A</div>
      </div>
    </div>
  )
}

/** Required credit for the CC BY-SA brain mesh. Suspends until the asset has loaded. */
export function MeshAttribution() {
  const { attribution: a } = useBrain()
  const link = 'pointer-events-auto underline decoration-bp-line underline-offset-2 hover:text-signal'
  return (
    <div className="absolute bottom-1 left-5 z-20 text-[8px] tracking-[0.12em] text-bp-dim/80 max-lg:left-3 tiny:hidden">
      Brain mesh:{' '}
      <a className={link} href={a.url} target="_blank" rel="noreferrer">
        {a.title}
      </a>{' '}
      by {a.author} ·{' '}
      <a className={link} href={a.licenseUrl} target="_blank" rel="noreferrer">
        {a.license}
      </a>{' '}
      · adapted
    </div>
  )
}

export function Hints({ items }: { items: string[] }) {
  return (
    <div className="absolute right-5 bottom-5 z-10 hidden gap-4 text-[9px] tracking-[0.2em] text-bp-dim uppercase md:flex tiny:hidden">
      {items.map((h) => (
        <span key={h}>{h}</span>
      ))}
    </div>
  )
}
