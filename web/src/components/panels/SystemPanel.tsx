import { useEffect, useState } from 'react'
import { estimateVram, modelById, type TrainConfig } from '../../lib/config'
import { Meter, SectionTitle, Stat } from '../ui'

const VRAM_TOTAL = 24

export function SystemPanel({ activity, config }: { activity: number; config: TrainConfig }) {
  const [tick, setTick] = useState(0)
  useEffect(() => {
    const id = setInterval(() => setTick((t) => t + 1), 900)
    return () => clearInterval(id)
  }, [])

  const busy = activity > 0.5
  const jitter = (base: number, amp: number) => base + Math.sin(tick * 1.7 + base) * amp + (Math.random() - 0.5) * amp
  const util = busy ? jitter(0.94, 0.03) : jitter(0.04, 0.02)
  const need = estimateVram(modelById(config.modelId).paramsB, config.method, config.batchSize)
  const vram = busy ? Math.min(VRAM_TOTAL, need) : 0.6
  const temp = busy ? jitter(74, 2) : jitter(41, 1)
  const power = busy ? jitter(318, 12) : jitter(28, 3)

  return (
    <div className="space-y-5">
      <section className="space-y-3">
        <SectionTitle>GPU 0 · simulated 24 GB card</SectionTitle>
        <Meter value={util} label="Utilisation" right={`${(util * 100).toFixed(0)}%`} />
        <Meter value={vram / VRAM_TOTAL} label="VRAM" right={`${vram.toFixed(1)} / ${VRAM_TOTAL} GB`} tone={need > VRAM_TOTAL ? 'warn' : 'signal'} />
        <Meter value={(temp - 30) / 60} label="Temperature" right={`${temp.toFixed(0)} °C`} tone={temp > 80 ? 'warn' : 'signal'} />
      </section>

      <section className="grid grid-cols-2 gap-2">
        <Stat label="Power" value={power.toFixed(0)} unit="W" />
        <Stat label="Needed" value={need.toFixed(1)} unit="GB" tone={need > VRAM_TOTAL ? 'warn' : 'ok'} />
      </section>

      {need > VRAM_TOTAL && (
        <div className="border border-warn/50 px-3 py-2 text-[10px] leading-relaxed text-warn">
          The current config needs ~{need.toFixed(0)} GB. Switch to QLoRA or a smaller model in 02 / MODEL.
        </div>
      )}

      <section>
        <SectionTitle>Processes</SectionTitle>
        <div className="border border-bp-line/50 bg-bp-950/60 p-2 text-[10px] leading-relaxed text-ink/70">
          {busy ? (
            <div>
              <span className="text-signal">●</span> llamafactory-cli train config.yaml
            </div>
          ) : (
            <div className="text-bp-dim">no training process</div>
          )}
          <div>
            <span className="text-ok">●</span> cortex-api (uvicorn :8080)
          </div>
        </div>
      </section>
    </div>
  )
}
