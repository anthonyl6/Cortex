import { Suspense, useEffect, useState, type ReactNode } from 'react'
import { ExplorerView } from './components/ExplorerView'
import { Hints, MeshAttribution, RegionIndex, RegionPanel, TitleBlock, TopBar } from './components/Hud'
import { DataPanel } from './components/panels/DataPanel'
import { DeployPanel } from './components/panels/DeployPanel'
import { EvalPanel } from './components/panels/EvalPanel'
import { ModelPanel } from './components/panels/ModelPanel'
import { NeuronsPanel } from './components/panels/NeuronsPanel'
import { SystemPanel } from './components/panels/SystemPanel'
import { TrainingPanel } from './components/panels/TrainingPanel'
import { nodeToNeuron, type NeuronRef } from './lib/activations'
import { DEFAULT_CONFIG, type TrainConfig } from './lib/config'
import { REGION_BY_ID, type RegionId } from './lib/regions'
import { useTrainingSim } from './lib/useTrainingSim'
import { BrainScene } from './three/BrainScene'

type View = { kind: 'brain' } | { kind: 'explorer' }
/** Ask the (always-mounted) explorer to focus a neuron; nonce makes repeat requests distinct. */
export interface ExplorerRequest {
  neuron: NeuronRef | null
  nonce: number
}

export default function App() {
  const [config, setConfig] = useState<TrainConfig>(DEFAULT_CONFIG)
  const training = useTrainingSim(config)
  const [selected, setSelected] = useState<RegionId | null>(null)
  const [hover, setHover] = useState<RegionId | null>(null)
  const [view, setView] = useState<View>({ kind: 'brain' })
  // Mounted lazily on first open, then kept: unmounting a scene with drei <Html> labels breaks React.
  const [explorerRequest, setExplorerRequest] = useState<ExplorerRequest | null>(null)

  const updateConfig = (p: Partial<TrainConfig>) => setConfig((c) => ({ ...c, ...p }))
  const openExplorer = (neuron: NeuronRef | null) => {
    setHover(null)
    setExplorerRequest((r) => ({ neuron, nonce: (r?.nonce ?? 0) + 1 }))
    setView({ kind: 'explorer' })
  }
  const goHome = () => {
    setView({ kind: 'brain' })
    setSelected(null)
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      if (view.kind === 'explorer') setView({ kind: 'brain' })
      else setSelected(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [view.kind])

  const locked = training.status === 'running' || training.status === 'paused'
  const panels: Record<RegionId, ReactNode> = {
    data: <DataPanel config={config} onChange={locked ? () => {} : updateConfig} />,
    model: <ModelPanel config={config} onChange={updateConfig} locked={locked} />,
    training: <TrainingPanel training={training} config={config} />,
    neurons: <NeuronsPanel modelId={config.modelId} onEnter={() => openExplorer(null)} />,
    eval: <EvalPanel training={training} />,
    system: <SystemPanel activity={training.activity} config={config} />,
    deploy: <DeployPanel training={training} modelId={config.modelId} />,
  }

  const crumbs =
    view.kind === 'explorer'
      ? [
          <button key="b" className="cursor-pointer hover:text-signal" onClick={() => setView({ kind: 'brain' })}>
            ← Brain
          </button>,
          '04 Neurons',
          'Explorer',
        ]
      : ['Brain', ...(selected ? [`${REGION_BY_ID[selected].code} ${REGION_BY_ID[selected].name}`] : ['Overview'])]

  return (
    <div className="bp-grid relative h-full w-full overflow-hidden">
      <BrainScene
          active={view.kind === 'brain'}
          selected={selected}
          hover={hover}
          activity={training.activity}
          onHover={setHover}
          onSelect={setSelected}
          onOpenNeuron={(i) => openExplorer(nodeToNeuron(i))}
        />
      {explorerRequest && <ExplorerView active={view.kind === 'explorer'} request={explorerRequest} modelId={config.modelId} />}
      <div className="bp-vignette pointer-events-none absolute inset-0 z-0" />

      <TopBar crumbs={crumbs} training={training} onHome={goHome} />

      {view.kind === 'brain' && (
        <>
          <RegionIndex selected={selected} hover={hover} onHover={setHover} onSelect={setSelected} compact={selected != null} />
          {selected && (
            <RegionPanel region={REGION_BY_ID[selected]} onClose={() => setSelected(null)}>
              {panels[selected]}
            </RegionPanel>
          )}
          <Suspense fallback={null}>
            <MeshAttribution />
          </Suspense>
          <TitleBlock sheet={selected ? `${REGION_BY_ID[selected].code}/07` : '00/07'} title={selected ? REGION_BY_ID[selected].anatomy : 'Whole brain'} />
          {!selected && <Hints items={['Drag · rotate', 'Scroll · zoom', 'Click · region', 'Click ◆ · neuron', 'Esc · back']} />}
        </>
      )}
    </div>
  )
}
