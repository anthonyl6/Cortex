export type RegionId = 'data' | 'model' | 'training' | 'neurons' | 'eval' | 'system' | 'deploy'

export interface Region {
  id: RegionId
  /** Index used by the point shader. */
  index: number
  code: string
  name: string
  anatomy: string
  role: string
}

/** Each brain region maps to one stage of the ML pipeline. */
export const REGIONS: Region[] = [
  { id: 'data', index: 0, code: '01', name: 'DATA', anatomy: 'Occipital lobe', role: 'Sensory input: datasets, upload, preview' },
  { id: 'model', index: 1, code: '02', name: 'MODEL', anatomy: 'Frontal lobe', role: 'Planning: base model and hyperparameters' },
  { id: 'training', index: 2, code: '03', name: 'TRAINING', anatomy: 'Motor cortex', role: 'Action: run and monitor fine-tuning' },
  { id: 'neurons', index: 3, code: '04', name: 'NEURONS', anatomy: 'Parietal lobe', role: 'Integration: inspect activations' },
  { id: 'eval', index: 4, code: '05', name: 'EVAL', anatomy: 'Temporal lobe', role: 'Memory: checkpoints and evaluation' },
  { id: 'system', index: 5, code: '06', name: 'SYSTEM', anatomy: 'Cerebellum', role: 'Coordination: GPU and resources' },
  { id: 'deploy', index: 6, code: '07', name: 'DEPLOY', anatomy: 'Brain stem', role: 'Output: serve and chat with your model' },
]

export const REGION_BY_ID = Object.fromEntries(REGIONS.map((r) => [r.id, r])) as Record<RegionId, Region>
