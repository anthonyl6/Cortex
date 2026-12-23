import { hash01, hashString } from './random'

/*
 * MOCK activations. Deterministic per (layer, unit, token) so the explorer
 * behaves consistently. The real version comes from forward hooks
 * (TransformerLens / nnsight) on the backend.
 */

export const LAYERS = 12
export const ROWS = 8
export const COLS = 8
export const UNITS = ROWS * COLS

export interface NeuronRef {
  layer: number
  unit: number
}

export const neuronId = (n: NeuronRef) => `L${String(n.layer).padStart(2, '0')}·U${String(n.unit).padStart(3, '0')}`
export const flatIndex = (n: NeuronRef) => n.layer * UNITS + n.unit

/** Brain-view node index -> explorer neuron. */
export const nodeToNeuron = (i: number): NeuronRef => ({ layer: i % LAYERS, unit: (i * 37) % UNITS })

export function tokenize(prompt: string): string[] {
  return (prompt.toLowerCase().match(/[a-z0-9']+|[^\sa-z0-9]/g) ?? []).slice(0, 32)
}

const sensitivity = (layer: number, unit: number) => 0.4 + 0.6 * hash01(Math.imul(layer + 7, 2654435761) ^ (unit * 97))

export function unitTokenActivation(layer: number, unit: number, token: string): number {
  const r = hash01(hashString(token) ^ Math.imul(layer + 1, 73856093) ^ Math.imul(unit + 1, 19349663))
  return Math.pow(r, 10) * sensitivity(layer, unit)
}

export function computeActivations(tokens: string[]): Float32Array {
  const out = new Float32Array(LAYERS * UNITS)
  for (let l = 0; l < LAYERS; l++)
    for (let u = 0; u < UNITS; u++) {
      let m = 0.02 * hash01(l * 131 + u)
      for (const t of tokens) m = Math.max(m, unitTokenActivation(l, u, t))
      out[l * UNITS + u] = m
    }
  return out
}

export function topUnits(acts: Float32Array, layer: number, k: number): number[] {
  return Array.from({ length: UNITS }, (_, u) => u)
    .sort((a, b) => acts[layer * UNITS + b] - acts[layer * UNITS + a])
    .slice(0, k)
}

const VOCAB = (
  'the a of and to in is that for it with as was on be by this are from at or an but not have ' +
  'code function return const type class import error bug test data model train loss learn ' +
  'brain neuron signal memory think write read cat dog house water fire light dark night day ' +
  'happy sad love fear money price buy sell market city river mountain music song dance ' +
  'python typescript react json api server cloud gpu fast slow big small red blue green ' +
  'one two three first last because however therefore ! ? . , ( ) { } = => : ;'
).split(' ')

export function topVocab(n: NeuronRef, k = 8): { token: string; value: number }[] {
  return VOCAB.map((token) => ({ token, value: unitTokenActivation(n.layer, n.unit, token) }))
    .sort((a, b) => b.value - a.value)
    .slice(0, k)
}
