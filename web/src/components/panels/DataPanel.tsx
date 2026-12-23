import { DATASETS, datasetById, type TrainConfig } from '../../lib/config'
import { Pill, SectionTitle, Stat } from '../ui'

export function DataPanel({ config, onChange }: { config: TrainConfig; onChange: (p: Partial<TrainConfig>) => void }) {
  const ds = datasetById(config.datasetId)
  return (
    <div className="space-y-5">
      <section>
        <SectionTitle aside={<Pill>{DATASETS.length} sets</Pill>}>Datasets</SectionTitle>
        <div className="space-y-1">
          {DATASETS.map((d) => {
            const on = d.id === ds.id
            return (
              <button
                key={d.id}
                onClick={() => onChange({ datasetId: d.id })}
                className={`flex w-full cursor-pointer items-center gap-3 border px-3 py-2 text-left transition ${on ? 'border-signal/70 bg-signal/10' : 'border-bp-line/50 hover:border-bp-line'}`}
              >
                <span className={`size-2 rotate-45 border ${on ? 'border-signal bg-signal' : 'border-bp-dim'}`} />
                <span className="flex-1">
                  <span className="block text-[12px] text-ink">{d.file}</span>
                  <span className="block text-[10px] text-bp-dim">
                    {d.format} · {d.rows.toLocaleString()} rows
                  </span>
                </span>
              </button>
            )
          })}
        </div>
      </section>

      <section className="grid grid-cols-3 gap-2">
        <Stat label="Rows" value={ds.rows.toLocaleString()} />
        <Stat label="Avg tok" value={ds.avgTokens} />
        <Stat label="Format" value={ds.format} tone="signal" />
      </section>

      <section>
        <SectionTitle>Sample record</SectionTitle>
        <pre className="bp-scroll max-h-52 overflow-auto border border-bp-line/50 bg-bp-950/60 p-3 text-[11px] leading-relaxed whitespace-pre-wrap text-ink/80">
          {JSON.stringify(ds.sample, null, 2)}
        </pre>
      </section>

      <section className="border border-dashed border-bp-line px-4 py-6 text-center">
        <div className="text-[11px] tracking-[0.2em] text-signal uppercase">Drop .json / .jsonl</div>
        <div className="mt-1 text-[10px] text-bp-dim">Uploads register in LLaMA-Factory's dataset_info.json once the backend is connected.</div>
      </section>
    </div>
  )
}
