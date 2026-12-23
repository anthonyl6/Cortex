import { useCallback, useEffect, useState } from 'react'
import { modelById, type TrainConfig } from './config'

/*
 * Simulated trainer. Mirrors what the real backend will stream from
 * LLaMA-Factory's trainer_log.jsonl (step, loss, lr, epoch) so the UI
 * can be swapped to a WebSocket feed later without changes.
 */

export type TrainStatus = 'idle' | 'running' | 'paused' | 'done'

export interface LogLine {
  step: number
  epoch: number
  loss: number
  lr: number
}

export interface Checkpoint {
  step: number
  evalLoss: number
  time: string
}

interface SimState {
  status: TrainStatus
  step: number
  totalSteps: number
  baseLr: number
  losses: number[]
  logs: LogLine[]
  checkpoints: Checkpoint[]
  tokensPerSec: number
}

export interface Training extends SimState {
  start: () => void
  pause: () => void
  reset: () => void
  /** 0..1, used to animate the brain. */
  activity: number
  stepsPerEpoch: number
  /** Simulated seconds remaining. */
  etaSec: number
}

const STEPS_PER_EPOCH = 200
const TICK_MS = 120
const STEPS_PER_TICK = 2

const lossAt = (step: number, total: number) => {
  const p = step / total
  return 0.42 + 1.9 * Math.exp(-p * 5) + 0.06 * Math.sin(step * 0.7) * Math.exp(-p * 2) + (Math.random() - 0.5) * 0.07
}
const lrAt = (step: number, total: number, base: number) => {
  const warm = Math.min(1, step / (total * 0.05))
  return base * warm * 0.5 * (1 + Math.cos((Math.PI * step) / total))
}

const fresh = (totalSteps: number, baseLr: number): SimState => ({
  status: 'idle',
  step: 0,
  totalSteps,
  baseLr,
  losses: [],
  logs: [],
  checkpoints: [],
  tokensPerSec: 0,
})

export function useTrainingSim(config: TrainConfig): Training {
  const configTotal = config.epochs * STEPS_PER_EPOCH
  const [s, setS] = useState<SimState>(() => fresh(configTotal, config.learningRate))
  const baseTps = modelById(config.modelId).tokensPerSec

  useEffect(() => {
    if (s.status !== 'running') return
    const id = setInterval(() => {
      setS((prev) => {
        if (prev.status !== 'running') return prev
        const step = Math.min(prev.totalSteps, prev.step + STEPS_PER_TICK)
        const loss = lossAt(step, prev.totalSteps)
        const lr = lrAt(step, prev.totalSteps, prev.baseLr)
        const logs =
          step % 10 === 0 ? [...prev.logs.slice(-49), { step, epoch: +(step / STEPS_PER_EPOCH).toFixed(2), loss, lr }] : prev.logs
        const checkpoints =
          step % 100 === 0
            ? [...prev.checkpoints, { step, evalLoss: loss + 0.05 + Math.random() * 0.04, time: new Date().toLocaleTimeString() }]
            : prev.checkpoints
        return {
          ...prev,
          step,
          losses: [...prev.losses, loss],
          logs,
          checkpoints,
          tokensPerSec: baseTps * (0.92 + Math.random() * 0.16),
          status: step >= prev.totalSteps ? 'done' : 'running',
        }
      })
    }, TICK_MS)
    return () => clearInterval(id)
  }, [s.status, baseTps])

  const start = useCallback(() => {
    setS((prev) =>
      prev.status === 'paused' ? { ...prev, status: 'running' } : { ...fresh(configTotal, config.learningRate), status: 'running' },
    )
  }, [configTotal, config.learningRate])
  const pause = useCallback(() => setS((prev) => (prev.status === 'running' ? { ...prev, status: 'paused' } : prev)), [])
  const reset = useCallback(() => setS(fresh(configTotal, config.learningRate)), [configTotal, config.learningRate])

  const totalSteps = s.status === 'idle' ? configTotal : s.totalSteps
  return {
    ...s,
    totalSteps,
    start,
    pause,
    reset,
    activity: s.status === 'running' ? 1 : 0,
    stepsPerEpoch: STEPS_PER_EPOCH,
    etaSec: ((totalSteps - s.step) / STEPS_PER_TICK) * (TICK_MS / 1000),
  }
}
