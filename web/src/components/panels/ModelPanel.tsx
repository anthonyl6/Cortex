import { useState } from 'react'
import { MODELS, estimateVram, formatLr, toLlamaFactoryYaml, type Method, type TrainConfig } from '../../lib/config'
import { Button, Segmented, SectionTitle, Slider } from '../ui'

export function ModelPanel({ config, onChange, locked }: { config: TrainConfig; onChange: (p: Partial<TrainConfig>) => void; locked: boolean }) {
  const [copied, setCopied] = useState(false)
  const yaml = toLlamaFactoryYaml(config)
  const copy = async () => {
    await navigator.clipboard.writeText(yaml)
    setCopied(true)
    setTimeout(() => setCopied(false), 1200)
  }

  return (
    <div className={`space-y-5 ${locked ? 'pointer-events-none opacity-60' : ''}`}>
      {locked && <div className="border border-warn/50 px-3 py-2 text-[10px] tracking-wider text-warn">CONFIG LOCKED WHILE TRAINING</div>}
      <section>
        <SectionTitle>Base model</SectionTitle>
        <div className="space-y-1">
          {MODELS.map((m) => {
            const on = m.id === config.modelId
            const vram = estimateVram(m.paramsB, config.method, config.batchSize)
            return (
              <button
                key={m.id}
                onClick={() => onChange({ modelId: m.id })}
                className={`flex w-full cursor-pointer items-center gap-3 border px-3 py-2 text-left transition ${on ? 'border-signal/70 bg-signal/10' : 'border-bp-line/50 hover:border-bp-line'}`}
              >
                <span className={`size-2 rotate-45 border ${on ? 'border-signal bg-signal' : 'border-bp-dim'}`} />
                <span className="flex-1">
                  <span className="block text-[12px] text-ink">{m.label}</span>
                  <span className="block text-[10px] text-bp-dim">
                    {m.paramsB}B params · {m.layers} layers
                  </span>
                </span>
                <span className={`text-[10px] tabular-nums ${vram > 24 ? 'text-warn' : 'text-bp-dim'}`}>~{vram.toFixed(1)} GB</span>
              </button>
            )
          })}
        </div>
      </section>

      <section>
        <SectionTitle>Method</SectionTitle>
        <Segmented<Method>
          value={config.method}
          onChange={(method) => onChange({ method })}
          options={[
            { value: 'lora', label: 'LoRA' },
            { value: 'qlora', label: 'QLoRA 4-bit' },
            { value: 'full', label: 'Full' },
          ]}
        />
      </section>

      <section className="space-y-4">
        <SectionTitle>Hyperparameters</SectionTitle>
        {config.method !== 'full' && (
          <Slider
            label="LoRA rank"
            min={3}
            max={7}
            step={1}
            value={Math.log2(config.loraRank)}
            display={String(config.loraRank)}
            onChange={(v) => onChange({ loraRank: 2 ** v })}
          />
        )}
        <Slider
          label="Learning rate"
          min={-5}
          max={-3}
          step={0.1}
          value={Math.log10(config.learningRate)}
          display={formatLr(config.learningRate)}
          onChange={(v) => onChange({ learningRate: Number((10 ** v).toPrecision(2)) })}
        />
        <Slider label="Epochs" min={1} max={10} step={1} value={config.epochs} display={String(config.epochs)} onChange={(epochs) => onChange({ epochs })} />
        <Slider
          label="Batch size"
          min={0}
          max={4}
          step={1}
          value={Math.log2(config.batchSize)}
          display={String(config.batchSize)}
          onChange={(v) => onChange({ batchSize: 2 ** v })}
        />
      </section>

      <section>
        <SectionTitle aside={<Button onClick={copy} className="px-2! py-0.5!">{copied ? 'Copied' : 'Copy'}</Button>}>
          llamafactory config.yaml
        </SectionTitle>
        <pre className="bp-scroll max-h-64 overflow-auto border border-bp-line/50 bg-bp-950/60 p-3 text-[11px] leading-relaxed">
          {yaml.split('\n').map((line, i) => (
            <div key={i} className={line.startsWith('#') ? 'text-bp-dim' : 'text-ink/85'}>
              {line.includes(':') && !line.startsWith('#') ? (
                <>
                  <span className="text-signal">{line.slice(0, line.indexOf(':'))}</span>
                  {line.slice(line.indexOf(':'))}
                </>
              ) : (
                line || ' '
              )}
            </div>
          ))}
        </pre>
      </section>
    </div>
  )
}
