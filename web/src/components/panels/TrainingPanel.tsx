import { formatLr, modelById, type TrainConfig } from '../../lib/config'
import type { Training } from '../../lib/useTrainingSim'
import { Button, LineChart, Meter, Pill, SectionTitle, Stat } from '../ui'

const mmss = (s: number) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`

export function TrainingPanel({ training: t, config }: { training: Training; config: TrainConfig }) {
  const running = t.status === 'running'
  const loss = t.losses[t.losses.length - 1]
  const lr = t.logs[t.logs.length - 1]?.lr
  const tone = running ? 'signal' : t.status === 'done' ? 'ok' : t.status === 'paused' ? 'warn' : 'dim'

  return (
    <div className="space-y-5">
      <section className="flex items-center gap-2">
        {running ? (
          <Button variant="danger" onClick={t.pause}>
            ❚❚ Pause
          </Button>
        ) : (
          <Button variant="primary" onClick={t.start}>
            ▶ {t.status === 'paused' ? 'Resume' : t.status === 'done' ? 'Run again' : 'Start run'}
          </Button>
        )}
        <Button onClick={t.reset} disabled={t.status === 'idle'}>
          Reset
        </Button>
        <span className="ml-auto">
          <Pill tone={tone}>{t.status}</Pill>
        </span>
      </section>

      <div className="text-[10px] text-bp-dim">
        {modelById(config.modelId).label} · {config.method.toUpperCase()} · {config.datasetId}
      </div>

      <section>
        <Meter value={t.step / t.totalSteps} label={`STEP ${t.step} / ${t.totalSteps}`} right={`${((t.step / t.totalSteps) * 100).toFixed(0)}%`} />
      </section>

      <section className="grid grid-cols-3 gap-2">
        <Stat label="Loss" value={loss != null ? loss.toFixed(3) : '—'} tone="signal" />
        <Stat label="Epoch" value={(t.step / t.stepsPerEpoch).toFixed(2)} />
        <Stat label="LR" value={lr != null ? formatLr(lr) : '—'} />
        <Stat label="Tok/s" value={running ? Math.round(t.tokensPerSec).toLocaleString() : '—'} />
        <Stat label="ETA" value={t.status === 'done' ? '00:00' : mmss(t.etaSec)} />
        <Stat label="Ckpts" value={t.checkpoints.length} />
      </section>

      <section>
        <SectionTitle>Training loss</SectionTitle>
        <div className="border border-bp-line/50 bg-bp-950/40 p-2">
          <LineChart data={t.losses} height={150} emptyLabel="PRESS START RUN" />
        </div>
      </section>

      <section>
        <SectionTitle>trainer_log.jsonl</SectionTitle>
        <div className="h-36 overflow-hidden border border-bp-line/50 bg-bp-950/60 p-2 font-mono text-[10px] leading-relaxed">
          {t.logs.length === 0 && <div className="text-bp-dim">waiting for first log…</div>}
          {t.logs.slice(-8).map((l) => (
            <div key={l.step} className="truncate text-ink/70">
              {'{'}"current_steps": <span className="text-signal">{l.step}</span>, "loss": <span className="text-signal">{l.loss.toFixed(4)}</span>,
              "lr": {formatLr(l.lr)}, "epoch": {l.epoch}
              {'}'}
            </div>
          ))}
        </div>
      </section>
    </div>
  )
}
