# Cortex architecture

Cortex is a fine-tuning platform with a 3D "brain" interface. Each brain region is one stage of the
pipeline: data, model, training, neurons, eval, system and deploy. This document describes the
backend that replaces the frontend's simulated data. It is built so the GPU work can run on any number
of machines.

**Status:** proposal. The frontend (`web/`) exists and runs entirely on mock data. None of the backend
described here exists yet.

---

## 1. Goals and non-goals

**Goals**
- Fine-tune open models with [LLaMA-Factory](https://github.com/hiyouga/LLaMA-Factory) from the UI,
  with live progress (loss, steps, GPU) driving the brain animation.
- **Modular GPU work.** Training, serving and activation inspection can run on the same machine or
  on different machines (a home PC, a rented cloud GPU, a laptop), with no code changes.
- Start simple: everything runs on one PC by default. Adding a machine means starting one program on it.
- Keep the frontend's existing data shapes, so mocks can be swapped for real data panel by panel.

**Non-goals (for now)**
- Multiple users, accounts or permissions. Cortex is single-user.
- Training one model across several GPUs at once. Each job runs on one GPU of one machine.
- Autoscaling or renting cloud GPUs automatically. Workers are started by hand.

---

## 2. Overview

Two kinds of process:

- **Controller (`cortex-api`):** the brain of the system. It needs no GPU. It serves the UI, keeps
  the database, queues jobs, decides which machine runs what, and stores artifacts (datasets,
  checkpoints, adapters).
- **Worker (`cortex-worker`):** runs on every machine with a GPU. It connects *out* to the
  controller, says what it can do, runs the jobs it is given and streams results back.

```mermaid
flowchart TB
    UI["Browser · Cortex UI"]
    subgraph C["cortex-api (controller) · no GPU needed"]
        API["REST + event stream"]
        SCHED["Scheduler + job queue"]
        DB[("SQLite")]
        STORE[("Artifact store")]
    end
    subgraph W1["cortex-worker · roles: train"]
        LF["llamafactory-cli train"]
    end
    subgraph W2["cortex-worker · roles: serve"]
        SRV["llamafactory-cli api"]
    end
    subgraph W3["cortex-worker · roles: inspect"]
        HOOKS["model + activation hooks"]
    end
    UI <--> API
    API --- SCHED
    SCHED --- DB
    API --- STORE
    W1 -- "outbound WebSocket" --> API
    W2 -- "outbound WebSocket" --> API
    W3 -- "outbound WebSocket" --> API
```

In the default setup, the controller and **one worker with all three roles** run on the same PC.
The modular split costs nothing there, and it is ready for more machines later.

---

## 3. Components

### 3.1 Frontend (`web/`, exists)
React, TypeScript, Tailwind and react-three-fiber. Today the following are mocked:

| Region | Mock today | Replaced by |
|---|---|---|
| 01 Data | 3 hard-coded datasets | `/api/datasets` (upload, validate, preview) |
| 02 Model | Builds the YAML config in the browser | Config sent with `POST /api/runs`. The controller generates the YAML |
| 03 Training | `useTrainingSim` | Run events from `/api/events`, same `Training` shape |
| 04 Neurons | Hash-based fake activations | `POST /api/inspect` |
| 05 Eval | Simulated metrics | Checkpoints + `POST /api/evals` |
| 06 System | Fake 24 GB GPU | Worker heartbeats, shown as a **fleet view** of all machines |
| 07 Deploy | Canned chat replies | `/api/deployments` + chat forwarded to the serving worker |

In development, Vite forwards `/api/*` to the controller, so the browser only ever talks to one origin.

### 3.2 Controller (`cortex-api`)
FastAPI, a Python web framework, on a single process.
- **API:** REST for actions, plus a single event stream (`/api/events`, WebSocket) the UI subscribes to.
- **Scheduler:** matches queued jobs to connected workers (§5).
- **Database:** SQLite: workers, datasets, runs, checkpoints, deployments, artifacts.
- **Artifact store:** files on the controller's disk, served over HTTP. It can be swapped later for
  S3-compatible storage (e.g. MinIO).
- **Config generation:** turns a run's settings into LLaMA-Factory YAML. This logic is in the frontend
  today (`toLlamaFactoryYaml`) and moves to the controller, so the YAML that actually runs is
  stored with the run.

### 3.3 Worker (`cortex-worker`)
A small Python program. Each one is started with the controller address, a secret token and the roles
it should take:

```bash
cortex-worker --controller https://cortex.example --token XXXX --roles train,serve,inspect
```

It handles three kinds of work:

| Role | What it does | GPU memory profile |
|---|---|---|
| `train` | Runs `llamafactory-cli train <config.yaml>`, follows `trainer_log.jsonl`, uploads checkpoints | Heavy, held for the whole run (minutes to hours) |
| `serve` | Runs `llamafactory-cli api` (OpenAI-compatible) with a base model + adapter. Answers chat | Medium, held while deployed |
| `inspect` | Loads a model with forward hooks (nnsight / TransformerLens) and returns per-layer activations | Medium, per request (model kept warm) |

Each worker reports its GPU state (via NVIDIA's NVML library) in every heartbeat.

### 3.4 Shared protocol
Controller and worker are one Python package with two entry points. The message types live in one
module of shared Pydantic models (`cortex/protocol.py`), so the two sides can't drift apart.

---

## 4. Worker protocol

Workers open a WebSocket **to** the controller. Because of that, a machine behind a home router
or a rented cloud GPU needs no open ports. Every message is a JSON envelope:

```json
{ "type": "job.event", "id": "msg_01H…", "ts": "2026-12-22T20:15:03Z", "payload": { } }
```

**Worker → controller**

| Type | When | Payload (abridged) |
|---|---|---|
| `hello` | On connect | `worker_id`, `version`, `llamafactory_version`, `roles`, `gpus[]` (name, total memory), `cached_models[]` |
| `heartbeat` | Every 5 s | per-GPU `util`, `mem_used`, `mem_total`, `temp_c`, `power_w`; `running_jobs[]` |
| `job.accepted` | Job started | `job_id` |
| `job.event` | During a job | `job_id`, `kind` (`progress` / `log` / `checkpoint`), data, e.g. one parsed `trainer_log.jsonl` line |
| `job.finished` / `job.failed` | Job ends | `job_id`, summary or error |
| `chat.chunk` | While serving | `request_id`, streamed tokens |
| `inspect.result` | Inspect reply | `request_id`, activations |

**Controller → worker**

| Type | Payload |
|---|---|
| `welcome` | accepted roles, heartbeat interval |
| `job.assign` | `job_id`, `kind` (`train` / `eval`), YAML config, artifact references to download |
| `job.cancel` | `job_id` |
| `deploy.start` / `deploy.stop` | `deployment_id`, base model, adapter reference |
| `chat.request` | `request_id`, `deployment_id`, OpenAI-style messages |
| `inspect.request` | `request_id`, model, adapter?, prompt, layers, `top_k` |

**Large files never go over the WebSocket.** Workers download and upload artifacts over plain HTTP
(`GET/PUT /api/artifacts/{id}`), using a short-lived token tied to the job.

```mermaid
sequenceDiagram
    participant UI
    participant C as Controller
    participant W as Worker (train)
    UI->>C: POST /api/runs {config, dataset}
    C->>C: queue job, pick worker (role + free GPU memory)
    C->>W: job.assign {yaml, dataset ref}
    W->>C: GET /api/artifacts/{dataset}
    W->>W: llamafactory-cli train config.yaml
    loop every log line
        W->>C: job.event {progress: step, loss, lr}
        C-->>UI: /api/events run.progress
    end
    W->>C: PUT /api/artifacts/{checkpoint}
    W->>C: job.finished
    C-->>UI: run.finished
```

---

## 5. Jobs and scheduling

**Kinds of work**
- **Jobs** (`train`, `eval`) are batch work with a lifecycle: `queued → assigned → running →
  succeeded | failed | cancelled | lost`.
- **Deployments** (`serve`) are long-lived. They stay up until stopped.
- **Requests** (`inspect`, `chat`) are short and synchronous, routed to a worker that already has the
  model loaded where possible.

**Placement rules (v1, deliberately simple)**
1. The worker must have the needed role, and enough free GPU memory for the job's estimate (§8).
2. At most one `train` job per GPU.
3. Prefer a worker that already has the base model cached (it avoids a multi-GB download).
4. **No preemption.** If nothing fits, the job waits and the UI says why ("waiting: 7B QLoRA needs
   ~8 GB, largest free GPU has 5 GB"). Stopping a deployment to make room is the user's decision.

**Failure handling**
- A worker missing heartbeats for 30 s is marked offline, and its running jobs become `lost`.
- A `lost` training run can be **resumed** from its last uploaded checkpoint (LLaMA-Factory's
  `resume_from_checkpoint`), on any worker with the `train` role.
- Jobs record the LLaMA-Factory version that ran them. The controller warns when workers' versions
  differ.

---

## 6. Data and artifacts

| Artifact | Typical size | Produced by | Consumed by |
|---|---|---|---|
| Dataset (`.json` / `.jsonl`) | KB–hundreds of MB | Upload (UI) | `train`, `eval` workers |
| LoRA adapter / checkpoint | 10–200 MB | `train` worker | `serve`, `inspect`, `eval`, resume |
| Full fine-tune checkpoint | GBs | `train` worker | as above (S3-compatible store recommended) |
| Base models | 1–15 GB | Hugging Face Hub | each worker downloads and caches locally, **never stored by Cortex** |

**Layout on the controller** (default `~/.cortex/`):
```
~/.cortex/
  cortex.db                 SQLite
  artifacts/<id>/...        datasets, checkpoints, adapters (+ metadata.json)
```
**Layout on a worker** (default `~/.cortex-worker/`):
```
~/.cortex-worker/
  jobs/<job_id>/            config.yaml, dataset copy, LLaMA-Factory output_dir
  hf-cache/                 Hugging Face model cache (shared across jobs)
```

Dataset registration: the worker writes a job-local `dataset_info.json` that points at the downloaded
file, so LLaMA-Factory's global dataset registry is never edited.

---

## 7. UI-facing API

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/workers` | Fleet: machines, roles, GPU stats, current work |
| GET / POST | `/api/datasets` | List / upload (validates Alpaca or ShareGPT format) |
| GET | `/api/datasets/{id}/preview` | First N records |
| GET | `/api/models` | Catalog of base models + memory estimates |
| POST | `/api/runs` | Create a training run from config + dataset |
| GET | `/api/runs`, `/api/runs/{id}` | Runs with status, metrics, checkpoints |
| POST | `/api/runs/{id}/cancel`, `/resume` | Control a run |
| POST | `/api/evals` | Evaluate a checkpoint (vs base) |
| POST / DELETE | `/api/deployments` | Deploy / stop a checkpoint |
| POST | `/api/deployments/{id}/chat` | Chat (streamed) |
| POST | `/api/inspect` | Activations for a prompt |
| WS | `/api/events` | One event stream: `worker.*`, `run.*`, `deployment.*` |

A single event stream keeps the UI simple: one connection feeds the top bar, the brain animation and
every panel.

---

## 8. Hardware notes

The reference machine is an **NVIDIA GeForce RTX 4070, 12 GB**, under WSL2 (CUDA works through
`/usr/lib/wsl/lib`; `nvidia-smi` lives there but is not on `PATH` by default).

Rough GPU memory needs (estimates, to be calibrated in phase 2):

| Model | LoRA (bf16) | QLoRA (4-bit) | Full fine-tune |
|---|---|---|---|
| Qwen2.5 0.5B | ~2–3 GB | ~1.5 GB | ~8–10 GB |
| Llama 3.2 1B | ~4–5 GB | ~2–3 GB | does not fit in 12 GB |
| Qwen2.5 7B | does not fit in 12 GB | ~7–9 GB | does not fit in 12 GB |

The frontend currently assumes a 24 GB card: the Model panel warns above 24 GB, and the System panel uses
`VRAM_TOTAL = 24`. Both should compare `estimateVram` (`web/src/lib/config.ts`) against the real
per-worker totals instead.

---

## 9. Technology choices

| Choice | Why |
|---|---|
| Python 3.12 via `uv` | LLaMA-Factory, PyTorch and the activation libraries are Python. The machine has 3.13, so a pinned 3.12 environment avoids dependency surprises |
| FastAPI + Pydantic | Async WebSockets and REST in one place. Pydantic models double as the shared protocol |
| SQLite | Single-user and zero setup. Swappable for Postgres if Cortex ever becomes multi-user |
| LLaMA-Factory (CLI, as a subprocess) | Proven training/serving. A crashed run can't take down the worker |
| NVML (`pynvml`) | GPU stats without parsing `nvidia-smi` output |
| nnsight / TransformerLens | Forward hooks for real activations (decide in phase 6) |
| Custom worker, not Ray/Kubernetes | Needs are small (a few machines, one job per GPU). Ray would add a lot of weight and still need the artifact and UI parts |

---

## 10. Security

- Every worker authenticates with a **secret token** issued by the controller. Tokens can be revoked.
- Workers execute whatever training configs the controller sends, so **only run workers on machines you
  trust, connected to a controller you trust.**
- Anything crossing the internet uses TLS. The simplest option is a private network such as Tailscale
  (machines see each other as if on one LAN, with nothing exposed publicly).
- Datasets go to every training machine that runs a job on them. Consider that before sending private
  data to rented cloud GPUs.
- Model licenses: Llama models are gated on Hugging Face (accept Meta's license and provide an access
  token on each worker). Qwen models are not gated.

---

## 11. Deployment setups

| Setup | Controller | Workers |
|---|---|---|
| **Single PC (default)** | your PC | one local worker, roles `train,serve,inspect` |
| **Home + cloud** | your PC (reachable via Tailscale) | rented GPU: `train`; your PC: `serve,inspect` |
| **Lab** | small always-on box (no GPU needed) | each GPU machine runs a worker with the roles you choose |

---

## 12. Repository layout (planned)

```
training-platform/
  docs/ARCHITECTURE.md        this document
  web/                        frontend (exists)
  server/                     backend (planned)
    pyproject.toml            one package, two entry points: cortex-api, cortex-worker
    cortex/
      protocol.py             shared message models
      controller/             app, api/, scheduler, db, artifacts, events
      worker/                 agent, gpu, runners/{train,serve,inspect}
    tests/
```

---

## 13. Roadmap

Each phase ends with something visible working in the UI.

| Phase | Scope | Done when |
|---|---|---|
| 0 ✅ | Frontend with mocks | Done |
| 1 | Controller + worker skeleton, `hello` / `heartbeat`, real GPU stats, Vite proxy | The System panel shows the RTX 4070 live, reported by a worker |
| 2 | Training runs: config → YAML, start/cancel, progress streaming, checkpoint upload | A Qwen2.5-0.5B LoRA run on ~1k rows streams loss into the Training panel and the brain pulses |
| 3 | Datasets: upload, validate, preview | A user-uploaded dataset trains end to end |
| 4 | Checkpoints + evaluation | The Eval panel compares a real checkpoint against the base model |
| 5 | Deploy + chat | Chatting with a fine-tuned adapter from the Deploy panel |
| 6 | Real neuron explorer | The explorer shows real activations from the selected model |
| 7 | Multi-machine | A second machine joins as a worker, the fleet view shows both, and a run is placed on the remote GPU |

---

## 14. Open questions

1. **Controller reachability** for multi-machine setups: is Tailscale acceptable, or should Cortex
   support a public HTTPS endpoint?
2. **Eval metric:** held-out loss only, or task-specific metrics/benchmarks per dataset?
3. **Inspect model choice:** always the small model (fast, fits next to training), or whichever model
   the user deployed?
4. **Retention:** how many checkpoints per run to keep (LLaMA-Factory's `save_total_limit`)?
5. **To verify in phase 2:** the exact fields LLaMA-Factory writes to `trainer_log.jsonl`, and the
   default port and launch options of `llamafactory-cli api`, for the pinned version.
