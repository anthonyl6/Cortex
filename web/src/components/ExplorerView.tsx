import { useMemo, useState } from 'react'
import {
  LAYERS,
  UNITS,
  computeActivations,
  flatIndex,
  neuronId,
  tokenize,
  topUnits,
  topVocab,
  unitTokenActivation,
  type NeuronRef,
} from '../lib/activations'
import type { ExplorerRequest } from '../App'
import { modelById } from '../lib/config'
import { ExplorerScene } from '../three/ExplorerScene'
import { Hints, SIDE_PANEL } from './Hud'
import { Button, Frame, Meter, Pill, SectionTitle } from './ui'

const DEFAULT_PROMPT = 'The model learned to write clean TypeScript code for the brain.'

export function ExplorerView({ active, request, modelId }: { active: boolean; request: ExplorerRequest; modelId: string }) {
  const [draft, setDraft] = useState(DEFAULT_PROMPT)
  const [prompt, setPrompt] = useState(DEFAULT_PROMPT)
  const [scanKey, setScanKey] = useState(0)
  const [selected, setSelected] = useState<NeuronRef | null>(request.neuron)
  // A new open request (e.g. a neuron clicked in the brain) refocuses and replays the scan.
  const [seenNonce, setSeenNonce] = useState(request.nonce)
  if (request.nonce !== seenNonce) {
    setSeenNonce(request.nonce)
    setSelected(request.neuron)
    setScanKey((k) => k + 1)
  }
  const tokens = useMemo(() => tokenize(prompt), [prompt])
  const acts = useMemo(() => computeActivations(tokens), [tokens])

  const run = () => {
    setPrompt(draft)
    setScanKey((k) => k + 1)
  }

  return (
    <>
      <ExplorerScene active={active} acts={acts} selected={selected} onSelect={setSelected} scanKey={scanKey} />
      {active && (
        <>
          <Frame className="absolute inset-x-3 top-16 z-20 p-3 sm:inset-x-5 lg:right-auto lg:w-[min(640px,calc(100vw-480px))] short:p-2">
            <form
              className="flex items-center gap-3"
              onSubmit={(e) => {
                e.preventDefault()
                run()
              }}
            >
              <span className="text-[10px] tracking-[0.22em] text-bp-dim">PROMPT</span>
              <input
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                className="flex-1 border-b border-bp-line bg-transparent py-1 text-[13px] text-ink outline-none focus:border-signal"
              />
              <Button type="submit" variant="primary">
                ▶ Run
              </Button>
            </form>
            <div className="bp-scroll mt-2 flex max-h-14 flex-wrap gap-1 overflow-y-auto tiny:hidden">
              {tokens.map((t, i) => (
                <span key={i} className="border border-bp-line/60 px-1.5 text-[10px] text-ink/70">
                  {t}
                </span>
              ))}
            </div>
            <div className="mt-2 text-[10px] text-bp-dim short:hidden">
              {modelById(modelId).label} · showing {LAYERS} sampled layers × {UNITS} units · mock activations
            </div>
          </Frame>

          <Frame className={`${SIDE_PANEL} ${selected ? '' : 'max-lg:h-auto! max-lg:py-4'}`}>
            {selected ? (
              <NeuronDetail neuron={selected} tokens={tokens} acts={acts} onSelect={setSelected} />
            ) : (
              <div className="m-auto max-w-60 text-center text-[11px] leading-relaxed text-bp-dim">
                <div className="mb-2 text-signal">◇</div>
                Click any unit to inspect it. Brighter means it fired harder on your prompt.
              </div>
            )}
          </Frame>

          <div className="absolute bottom-5 left-5 z-20 hidden w-64 lg:block short:hidden">
            <div className="mb-1 flex justify-between text-[9px] tracking-[0.2em] text-bp-dim">
              <span>ACTIVATION</span>
              <span>0 → 1</span>
            </div>
            <div className="h-1.5 bg-[linear-gradient(90deg,#0b2a45,#1f6f9f,#5ee7ff,#ffffff)]" />
          </div>
          <Hints items={['Drag · rotate', 'Scroll · zoom', 'Click · inspect', 'Esc · back to brain']} />
        </>
      )}
    </>
  )
}

function NeuronDetail({
  neuron,
  tokens,
  acts,
  onSelect,
}: {
  neuron: NeuronRef
  tokens: string[]
  acts: Float32Array
  onSelect: (n: NeuronRef) => void
}) {
  const value = acts[flatIndex(neuron)]
  const perToken = tokens.map((t) => ({ t, v: unitTokenActivation(neuron.layer, neuron.unit, t) }))
  const maxTok = Math.max(0.001, ...perToken.map((p) => p.v))
  const vocab = topVocab(neuron)
  const next = neuron.layer < LAYERS - 1 ? topUnits(acts, neuron.layer + 1, 3) : []
  const prev = neuron.layer > 0 ? topUnits(acts, neuron.layer - 1, 3) : []

  return (
    <>
      <div className="border-b border-bp-line/60 px-4 py-3">
        <div className="text-[10px] tracking-[0.22em] text-bp-dim uppercase">Neuron · layer {neuron.layer}</div>
        <div className="mt-0.5 text-lg font-medium tracking-[0.2em] text-white">{neuronId(neuron)}</div>
        <div className="mt-2">
          <Meter value={value} label="Activation on prompt" right={value.toFixed(3)} />
        </div>
      </div>
      <div className="bp-scroll flex-1 space-y-5 overflow-y-auto p-4">
        <section>
          <SectionTitle>Per-token activation</SectionTitle>
          <div className="flex h-28 items-end gap-0.5 border-b border-bp-line/60">
            {perToken.map((p, i) => (
              <div key={i} className="group relative flex-1" style={{ height: `${Math.max(2, (p.v / maxTok) * 100)}%` }}>
                <div className={`h-full ${p.v / maxTok > 0.6 ? 'bg-signal shadow-[0_0_8px_#5ee7ff]' : 'bg-signal/35'}`} />
                <div className="pointer-events-none absolute bottom-full left-1/2 mb-1 hidden -translate-x-1/2 border border-signal/50 bg-bp-950 px-1 text-[9px] whitespace-nowrap group-hover:block">
                  {p.t} · {p.v.toFixed(3)}
                </div>
              </div>
            ))}
          </div>
          <div className="mt-1 flex gap-0.5">
            {perToken.map((p, i) => (
              <div key={i} className="flex-1 truncate text-center text-[8px] text-bp-dim" title={p.t}>
                {p.t}
              </div>
            ))}
          </div>
        </section>

        <section>
          <SectionTitle aside={<Pill>vocab scan</Pill>}>Top activating tokens</SectionTitle>
          <div className="space-y-1.5">
            {vocab.map((v) => (
              <div key={v.token} className="flex items-center gap-2 text-[11px]">
                <span className="w-24 truncate text-ink">"{v.token}"</span>
                <div className="h-1 flex-1 bg-bp-800">
                  <div className="h-full bg-signal" style={{ width: `${(v.value / vocab[0].value) * 100}%` }} />
                </div>
                <span className="w-12 text-right text-[10px] text-bp-dim tabular-nums">{v.value.toFixed(3)}</span>
              </div>
            ))}
          </div>
        </section>

        <section>
          <SectionTitle>Auto-interpretation</SectionTitle>
          <p className="text-[11px] leading-relaxed text-ink/80">
            Likely responds to <span className="text-signal">"{vocab[0].token}"</span>, <span className="text-signal">"{vocab[1].token}"</span> and{' '}
            <span className="text-signal">"{vocab[2].token}"</span>.
          </p>
          <p className="mt-1 text-[10px] text-bp-dim">Mock. Real labels come from an LLM summarising top-activating examples.</p>
        </section>

        <section>
          <SectionTitle>Connected units</SectionTitle>
          <div className="flex flex-wrap gap-1.5">
            {prev.map((u) => (
              <Button key={`p${u}`} className="px-2! py-0.5!" onClick={() => onSelect({ layer: neuron.layer - 1, unit: u })}>
                ← {neuronId({ layer: neuron.layer - 1, unit: u })}
              </Button>
            ))}
            {next.map((u) => (
              <Button key={`n${u}`} className="px-2! py-0.5!" onClick={() => onSelect({ layer: neuron.layer + 1, unit: u })}>
                {neuronId({ layer: neuron.layer + 1, unit: u })} →
              </Button>
            ))}
          </div>
        </section>
      </div>
    </>
  )
}
