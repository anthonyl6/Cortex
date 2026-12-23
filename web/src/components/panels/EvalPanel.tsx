import type { Training } from '../../lib/useTrainingSim'
import { Meter, Pill, SectionTitle } from '../ui'

const BASE_EVAL_LOSS = 2.31
const BASE_ACC = 0.41

export function EvalPanel({ training }: { training: Training }) {
  const cks = training.checkpoints
  const best = cks.reduce<(typeof cks)[number] | null>((b, c) => (!b || c.evalLoss < b.evalLoss ? c : b), null)
  const maxLoss = Math.max(BASE_EVAL_LOSS, ...cks.map((c) => c.evalLoss))
  const tunedAcc = best ? Math.min(0.95, BASE_ACC + (BASE_EVAL_LOSS - best.evalLoss) * 0.2) : null

  return (
    <div className="space-y-5">
      <section>
        <SectionTitle aside={<Pill>{cks.length} saved</Pill>}>Checkpoints</SectionTitle>
        {cks.length === 0 ? (
          <div className="border border-dashed border-bp-line px-4 py-6 text-center text-[10px] tracking-wider text-bp-dim">
            NO CHECKPOINTS YET. START A RUN IN 03 / TRAINING.
          </div>
        ) : (
          <div className="space-y-2">
            {[...cks].reverse().map((c) => (
              <div key={c.step} className={`border px-3 py-2 ${c === best ? 'border-ok/60 bg-ok/5' : 'border-bp-line/50'}`}>
                <div className="mb-1 flex items-center justify-between text-[11px]">
                  <span className="text-ink">checkpoint-{c.step}</span>
                  <span className="flex items-center gap-2 text-[10px] text-bp-dim">
                    {c === best && <Pill tone="ok">best</Pill>}
                    {c.time}
                  </span>
                </div>
                <Meter value={c.evalLoss / maxLoss} label="eval loss" right={c.evalLoss.toFixed(3)} tone={c === best ? 'ok' : 'signal'} />
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="space-y-3">
        <SectionTitle>Base vs fine-tuned</SectionTitle>
        <Meter value={BASE_EVAL_LOSS / maxLoss} label="BASE · eval loss" right={BASE_EVAL_LOSS.toFixed(3)} tone="warn" />
        <Meter value={best ? best.evalLoss / maxLoss : 0} label="TUNED · eval loss" right={best ? best.evalLoss.toFixed(3) : '—'} tone="ok" />
        <Meter value={BASE_ACC} label="BASE · task accuracy" right={`${(BASE_ACC * 100).toFixed(0)}%`} tone="warn" />
        <Meter value={tunedAcc ?? 0} label="TUNED · task accuracy" right={tunedAcc ? `${(tunedAcc * 100).toFixed(0)}%` : '—'} tone="ok" />
        <div className="text-[10px] text-bp-dim">Simulated metrics. Wire to LLaMA-Factory's do_eval / do_predict output.</div>
      </section>
    </div>
  )
}
