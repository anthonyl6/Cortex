export type Method = 'lora' | 'qlora' | 'full'

export interface ModelOption {
  id: string
  hf: string
  label: string
  paramsB: number
  template: string
  layers: number
  mlpUnits: number
  tokensPerSec: number
}

export const MODELS: ModelOption[] = [
  { id: 'qwen2.5-0.5b', hf: 'Qwen/Qwen2.5-0.5B-Instruct', label: 'Qwen2.5 0.5B Instruct', paramsB: 0.5, template: 'qwen', layers: 24, mlpUnits: 4864, tokensPerSec: 5200 },
  { id: 'llama-3.2-1b', hf: 'meta-llama/Llama-3.2-1B-Instruct', label: 'Llama 3.2 1B Instruct', paramsB: 1.2, template: 'llama3', layers: 16, mlpUnits: 8192, tokensPerSec: 3400 },
  { id: 'qwen2.5-7b', hf: 'Qwen/Qwen2.5-7B-Instruct', label: 'Qwen2.5 7B Instruct', paramsB: 7.6, template: 'qwen', layers: 28, mlpUnits: 18944, tokensPerSec: 900 },
]

export interface DatasetOption {
  id: string
  file: string
  format: 'alpaca' | 'sharegpt'
  rows: number
  avgTokens: number
  sample: unknown
}

export const DATASETS: DatasetOption[] = [
  {
    id: 'alpaca_cleaned',
    file: 'alpaca-cleaned.json',
    format: 'alpaca',
    rows: 51760,
    avgTokens: 212,
    sample: {
      instruction: 'Give three tips for staying healthy.',
      input: '',
      output: '1. Eat a balanced diet... 2. Exercise regularly... 3. Get enough sleep...',
    },
  },
  {
    id: 'support_tickets',
    file: 'support-tickets.jsonl',
    format: 'sharegpt',
    rows: 8412,
    avgTokens: 486,
    sample: {
      conversations: [
        { from: 'human', value: 'My export keeps failing at 99%.' },
        { from: 'gpt', value: 'Sorry about that! Could you check whether the disk is nearly full?' },
      ],
    },
  },
  {
    id: 'field_notes',
    file: 'field-notes.json',
    format: 'alpaca',
    rows: 1204,
    avgTokens: 140,
    sample: { instruction: 'Summarise this note.', input: 'Site visit 14/03: pump B vibrating...', output: 'Pump B needs inspection.' },
  },
]

export interface TrainConfig {
  modelId: string
  datasetId: string
  method: Method
  loraRank: number
  learningRate: number
  epochs: number
  batchSize: number
}

export const DEFAULT_CONFIG: TrainConfig = {
  modelId: 'qwen2.5-0.5b',
  datasetId: 'alpaca_cleaned',
  method: 'lora',
  loraRank: 16,
  learningRate: 2e-4,
  epochs: 3,
  batchSize: 4,
}

export const modelById = (id: string) => MODELS.find((m) => m.id === id) ?? MODELS[0]
export const datasetById = (id: string) => DATASETS.find((d) => d.id === id) ?? DATASETS[0]

/** Rough VRAM estimate in GB (weights + optimizer + activations). */
export function estimateVram(paramsB: number, method: Method, batchSize: number): number {
  const perParam = method === 'full' ? 16 : method === 'qlora' ? 0.75 : 2.2
  return paramsB * perParam + 0.35 * batchSize + 1.2
}

export const formatLr = (lr: number) => lr.toExponential(1)

/** The config LLaMA-Factory consumes: `llamafactory-cli train config.yaml`. */
export function toLlamaFactoryYaml(c: TrainConfig): string {
  const m = modelById(c.modelId)
  const lines = [
    '### model',
    `model_name_or_path: ${m.hf}`,
    '',
    '### method',
    'stage: sft',
    'do_train: true',
    `finetuning_type: ${c.method === 'full' ? 'full' : 'lora'}`,
    ...(c.method === 'full' ? [] : ['lora_target: all', `lora_rank: ${c.loraRank}`]),
    ...(c.method === 'qlora' ? ['quantization_bit: 4'] : []),
    '',
    '### dataset',
    `dataset: ${c.datasetId}`,
    `template: ${m.template}`,
    'cutoff_len: 1024',
    '',
    '### output',
    `output_dir: saves/${m.id}/${c.method}/sft`,
    'logging_steps: 10',
    'save_steps: 100',
    '',
    '### train',
    `per_device_train_batch_size: ${c.batchSize}`,
    'gradient_accumulation_steps: 4',
    `learning_rate: ${formatLr(c.learningRate)}`,
    `num_train_epochs: ${c.epochs}.0`,
    'lr_scheduler_type: cosine',
    'warmup_ratio: 0.05',
    'bf16: true',
  ]
  return lines.join('\n')
}
