import { modelById } from '../../lib/config'
import { hash01 } from '../../lib/random'
import { Button, SectionTitle, Stat } from '../ui'

export function NeuronsPanel({ modelId, onEnter }: { modelId: string; onEnter: () => void }) {
  const m = modelById(modelId)
  return (
    <div className="space-y-5">
      <p className="text-[12px] leading-relaxed text-ink/80">
        Feed a prompt through the model and watch which units fire, layer by layer. Click any unit to see the tokens that excite it most.
      </p>

      <section className="grid grid-cols-3 gap-2">
        <Stat label="Layers" value={m.layers} />
        <Stat label="MLP units" value={m.mlpUnits.toLocaleString()} unit="/layer" />
        <Stat label="Total" value={((m.layers * m.mlpUnits) / 1000).toFixed(0)} unit="k" tone="signal" />
      </section>

      <section>
        <SectionTitle>Preview · layer activity</SectionTitle>
        <div className="grid grid-cols-12 gap-1 border border-bp-line/50 bg-bp-950/50 p-3">
          {Array.from({ length: 96 }, (_, i) => {
            const a = Math.pow(hash01(i * 7919), 4)
            return (
              <span
                key={i}
                className="aspect-square"
                style={{ background: `rgba(94,231,255,${0.08 + a * 0.9})`, boxShadow: a > 0.5 ? '0 0 8px rgba(94,231,255,0.7)' : undefined }}
              />
            )
          })}
        </div>
      </section>

      <Button variant="primary" className="w-full py-2.5!" onClick={onEnter}>
        Enter neuron explorer →
      </Button>
      <div className="text-[10px] leading-relaxed text-bp-dim">
        Tip: the glowing octahedra inside the brain are neurons too. Click one to jump straight to it.
      </div>
    </div>
  )
}
