import { useState } from 'react'
import { modelById } from '../../lib/config'
import type { Training } from '../../lib/useTrainingSim'
import { Button, Pill, SectionTitle } from '../ui'

interface Msg {
  role: 'user' | 'model'
  text: string
}

const REPLIES = [
  'Mock reply: once the backend is wired, this streams from the OpenAI-compatible endpoint above.',
  'Mock reply: your fine-tuned adapter would answer here, in the style of your dataset.',
  'Mock reply: try comparing this against the base model to see what training changed.',
]

export function DeployPanel({ training, modelId }: { training: Training; modelId: string }) {
  const [live, setLive] = useState(false)
  const [input, setInput] = useState('')
  const [msgs, setMsgs] = useState<Msg[]>([])
  const ckpt = training.checkpoints[training.checkpoints.length - 1]
  const target = ckpt ? `checkpoint-${ckpt.step}` : 'base model'

  const send = () => {
    const text = input.trim()
    if (!text || !live) return
    setInput('')
    setMsgs((m) => [...m, { role: 'user', text }])
    setTimeout(() => setMsgs((m) => [...m, { role: 'model', text: REPLIES[m.length % REPLIES.length] }]), 500)
  }

  return (
    <div className="space-y-5">
      <section className="space-y-2">
        <SectionTitle aside={<Pill tone={live ? 'ok' : 'dim'}>{live ? 'serving' : 'offline'}</Pill>}>Endpoint</SectionTitle>
        <div className="border border-bp-line/50 bg-bp-950/60 p-2 text-[11px] text-ink/80">
          <div>
            <span className="text-bp-dim">POST</span> http://localhost:8000/v1/chat/completions
          </div>
          <div className="mt-1 text-[10px] text-bp-dim">
            {modelById(modelId).label} + {target} · via llamafactory-cli api
          </div>
        </div>
        <Button variant={live ? 'danger' : 'primary'} onClick={() => setLive((v) => !v)} className="w-full">
          {live ? 'Stop serving' : `Deploy ${target}`}
        </Button>
      </section>

      <section>
        <SectionTitle>Chat</SectionTitle>
        <div className="bp-scroll h-56 space-y-2 overflow-y-auto border border-bp-line/50 bg-bp-950/50 p-3 text-[11px]">
          {msgs.length === 0 && <div className="text-bp-dim">{live ? 'Say something…' : 'Deploy to start chatting.'}</div>}
          {msgs.map((m, i) => (
            <div key={i} className={m.role === 'user' ? 'text-right' : ''}>
              <span className={`inline-block max-w-[85%] border px-2 py-1 text-left ${m.role === 'user' ? 'border-signal/40 bg-signal/10 text-ink' : 'border-bp-line text-ink/80'}`}>
                {m.text}
              </span>
            </div>
          ))}
        </div>
        <form
          className="mt-2 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            send()
          }}
        >
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            disabled={!live}
            placeholder={live ? 'Message…' : 'offline'}
            className="flex-1 border border-bp-line bg-bp-950/60 px-2 py-1.5 text-[12px] text-ink outline-none placeholder:text-bp-dim focus:border-signal/70 disabled:opacity-40"
          />
          <Button type="submit" variant="primary" disabled={!live}>
            Send
          </Button>
        </form>
      </section>
    </div>
  )
}
