#!/usr/bin/env node
/*
 * Bakes the real brain mesh into a compact asset for the 3D scene.
 *
 * Source: "Brain for Blender" by Anderson Winkler (https://brainder.org/brain-for-blender),
 * FreeSurfer pial surfaces split by the Desikan-Killiany atlas, plus FreeSurfer subcortical
 * structures (cerebellum, brain stem). License: CC BY-SA 3.0. The generated files in
 * public/brain/ are an adaptation of that work and are distributed under the same license.
 *
 * Output (public/brain/):
 *   brain.json  manifest: sections, region names, bounds, attribution
 *   brain.bin   point cloud (float32 xyz + uint8 region), contour segments (int16),
 *               hit mesh (float32 xyz + uint32 indices)
 *
 * Usage: npm run build:brain   (downloads ~11 MB once into .cache/brain4blender)
 */
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const CACHE = path.join(ROOT, '.cache', 'brain4blender')
const OUT = path.join(ROOT, 'public', 'brain')
const BASE = 'https://s3.us-east-2.amazonaws.com/brainder/software/brain4blender/smallfiles'
const PACKS = ['pial_DK_obj', 'subcortical_obj']

// Scene regions (must match REGIONS order in src/lib/regions.ts)
const REGION_IDS = ['data', 'model', 'training', 'neurons', 'eval', 'system', 'deploy']
const R = Object.fromEntries(REGION_IDS.map((id, i) => [id, i]))

// Desikan-Killiany parcel -> lobe -> pipeline region
const DK_TO_REGION = {
  // frontal lobe -> MODEL
  superiorfrontal: 'model', rostralmiddlefrontal: 'model', caudalmiddlefrontal: 'model',
  parsopercularis: 'model', parstriangularis: 'model', parsorbitalis: 'model',
  lateralorbitofrontal: 'model', medialorbitofrontal: 'model', frontalpole: 'model',
  rostralanteriorcingulate: 'model', caudalanteriorcingulate: 'model',
  // primary motor cortex -> TRAINING
  precentral: 'training', paracentral: 'training',
  // parietal lobe -> NEURONS
  postcentral: 'neurons', superiorparietal: 'neurons', inferiorparietal: 'neurons',
  supramarginal: 'neurons', precuneus: 'neurons', posteriorcingulate: 'neurons', isthmuscingulate: 'neurons',
  // temporal lobe (+ insula) -> EVAL
  superiortemporal: 'eval', middletemporal: 'eval', inferiortemporal: 'eval', bankssts: 'eval',
  fusiform: 'eval', transversetemporal: 'eval', entorhinal: 'eval', temporalpole: 'eval',
  parahippocampal: 'eval', insula: 'eval',
  // occipital lobe -> DATA
  lateraloccipital: 'data', lingual: 'data', cuneus: 'data', pericalcarine: 'data',
}
const SUBCORTICAL = {
  'Left-Cerebellum-Cortex': 'system',
  'Right-Cerebellum-Cortex': 'system',
  'Brain-Stem': 'deploy',
}

const POINT_BUDGET = 26000
const CONTOUR_CELL_MM = 2.0 // vertex-clustering grid for the contour source mesh
const HIT_CELL_MM = 6.0 // coarser grid for the pointer hit mesh
const AXIAL_SLICES = 9
const CORONAL_SLICES = 8
const Q = 30000 // int16 quantisation: scene units * Q

// ---------------------------------------------------------------- download
async function ensurePacks() {
  fs.mkdirSync(CACHE, { recursive: true })
  for (const pack of PACKS) {
    const dir = path.join(CACHE, pack)
    if (fs.existsSync(dir)) continue
    const tarball = path.join(CACHE, `${pack}.tar.bz2`)
    if (!fs.existsSync(tarball)) {
      console.log(`downloading ${pack}…`)
      const res = await fetch(`${BASE}/${pack}.tar.bz2`)
      if (!res.ok) throw new Error(`download failed: ${res.status} ${pack}`)
      fs.writeFileSync(tarball, Buffer.from(await res.arrayBuffer()))
    }
    execFileSync('tar', ['-xjf', tarball, '-C', CACHE, '--no-same-owner'])
  }
}

// ---------------------------------------------------------------- mesh io
/** Parse a triangle-only OBJ and convert FreeSurfer RAS (mm) to scene axes (still mm). */
function readObj(file) {
  const pos = []
  const idx = []
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
    if (line.startsWith('v ')) {
      const [, x, y, z] = line.trim().split(/\s+/).map(Number)
      // RAS -> scene: x = -R (proper rotation, no mirroring), y = S (up), z = A (front)
      pos.push(-x, z, y)
    } else if (line.startsWith('f ')) {
      const f = line.trim().split(/\s+/).slice(1).map((t) => parseInt(t, 10) - 1)
      if (f.length !== 3) throw new Error(`non-triangle face in ${file}`)
      idx.push(...f)
    }
  }
  return { pos: new Float64Array(pos), idx: new Uint32Array(idx) }
}

function loadParts() {
  const parts = []
  const pialDir = path.join(CACHE, 'pial_DK_obj')
  for (const f of fs.readdirSync(pialDir).sort()) {
    const m = f.match(/^(lh|rh)\.pial\.DK\.(\w+)\.obj$/)
    if (!m || m[2] === 'unknown') continue
    const region = DK_TO_REGION[m[2]]
    if (!region) throw new Error(`unmapped DK parcel: ${m[2]}`)
    parts.push({ name: `${m[1]}.${m[2]}`, region: R[region], ...readObj(path.join(pialDir, f)) })
  }
  for (const [name, region] of Object.entries(SUBCORTICAL)) {
    parts.push({ name, region: R[region], ...readObj(path.join(CACHE, 'subcortical_obj', `${name}.obj`)) })
  }
  return parts
}

// ---------------------------------------------------------------- helpers
function mulberry32(seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function triArea(p, a, b, c) {
  const ux = p[b * 3] - p[a * 3], uy = p[b * 3 + 1] - p[a * 3 + 1], uz = p[b * 3 + 2] - p[a * 3 + 2]
  const vx = p[c * 3] - p[a * 3], vy = p[c * 3 + 1] - p[a * 3 + 1], vz = p[c * 3 + 2] - p[a * 3 + 2]
  const cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx
  return 0.5 * Math.hypot(cx, cy, cz)
}

/** Vertex clustering on a grid: cheap, robust decimation (merges vertices per cell, drops degenerate tris). */
function cluster(pos, idx, cell) {
  const map = new Map()
  const sums = []
  const remap = new Uint32Array(pos.length / 3)
  for (let i = 0; i < pos.length / 3; i++) {
    const key = `${Math.floor(pos[i * 3] / cell)},${Math.floor(pos[i * 3 + 1] / cell)},${Math.floor(pos[i * 3 + 2] / cell)}`
    let id = map.get(key)
    if (id === undefined) {
      id = sums.length
      map.set(key, id)
      sums.push([0, 0, 0, 0])
    }
    const s = sums[id]
    s[0] += pos[i * 3]
    s[1] += pos[i * 3 + 1]
    s[2] += pos[i * 3 + 2]
    s[3]++
    remap[i] = id
  }
  const out = new Float64Array(sums.length * 3)
  sums.forEach((s, i) => out.set([s[0] / s[3], s[1] / s[3], s[2] / s[3]], i * 3))
  const tris = []
  const seen = new Set()
  for (let t = 0; t < idx.length; t += 3) {
    const a = remap[idx[t]], b = remap[idx[t + 1]], c = remap[idx[t + 2]]
    if (a === b || b === c || a === c) continue
    const key = [a, b, c].sort((x, y) => x - y).join(',')
    if (seen.has(key)) continue
    seen.add(key)
    tris.push(a, b, c)
  }
  return { pos: out, idx: new Uint32Array(tris) }
}

/** Intersect a triangle mesh with the plane `p[axis] = value`; returns flat segment coords. */
function slice(pos, idx, axis, value, out) {
  for (let t = 0; t < idx.length; t += 3) {
    const v = [idx[t], idx[t + 1], idx[t + 2]]
    const d = v.map((i) => pos[i * 3 + axis] - value)
    const pts = []
    for (let e = 0; e < 3; e++) {
      const i = e, j = (e + 1) % 3
      if ((d[i] < 0) !== (d[j] < 0)) {
        const k = d[i] / (d[i] - d[j])
        const a = v[i] * 3, b = v[j] * 3
        pts.push(pos[a] + (pos[b] - pos[a]) * k, pos[a + 1] + (pos[b + 1] - pos[a + 1]) * k, pos[a + 2] + (pos[b + 2] - pos[a + 2]) * k)
      }
    }
    if (pts.length === 6) out.push(...pts)
  }
}

// ---------------------------------------------------------------- build
await ensurePacks()
const parts = loadParts()
console.log(`loaded ${parts.length} parts`)

// Bounds (mm, scene axes) -> normalise: centre on origin, longest front-back extent = 1.72 units, then drop by 0.1.
const lo = [Infinity, Infinity, Infinity]
const hi = [-Infinity, -Infinity, -Infinity]
for (const p of parts)
  for (let i = 0; i < p.pos.length; i++) {
    lo[i % 3] = Math.min(lo[i % 3], p.pos[i])
    hi[i % 3] = Math.max(hi[i % 3], p.pos[i])
  }
const scale = 1.72 / (hi[2] - lo[2])
const centre = [0, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2] // keep the anatomical midline at x = 0
const Y_SHIFT = -0.1
const toScene = (v, axis) => (v - centre[axis]) * scale + (axis === 1 ? Y_SHIFT : 0)
for (const p of parts) for (let i = 0; i < p.pos.length; i++) p.pos[i] = toScene(p.pos[i], i % 3)
const bounds = { min: lo.map((v, a) => toScene(v, a)), max: hi.map((v, a) => toScene(v, a)) }

// 1) Area-weighted point cloud, budget split by surface area.
const rng = mulberry32(1337)
const areas = parts.map((p) => {
  const cdf = new Float64Array(p.idx.length / 3)
  let acc = 0
  for (let t = 0; t < cdf.length; t++) {
    acc += triArea(p.pos, p.idx[t * 3], p.idx[t * 3 + 1], p.idx[t * 3 + 2])
    cdf[t] = acc
  }
  return { cdf, total: acc }
})
const totalArea = areas.reduce((s, a) => s + a.total, 0)
const pts = []
const ptRegion = []
parts.forEach((p, pi) => {
  const { cdf, total } = areas[pi]
  // Subcortical surfaces are smooth (no folds) so they'd be under-sampled by area: boost them.
  const boost = p.name in SUBCORTICAL ? 2.2 : 1
  const n = Math.round((POINT_BUDGET * total * boost) / totalArea)
  for (let s = 0; s < n; s++) {
    const r = rng() * total
    let lo = 0, hi = cdf.length - 1
    while (lo < hi) {
      const mid = (lo + hi) >> 1
      if (cdf[mid] < r) lo = mid + 1
      else hi = mid
    }
    const a = p.idx[lo * 3] * 3, b = p.idx[lo * 3 + 1] * 3, c = p.idx[lo * 3 + 2] * 3
    let u = rng(), v = rng()
    if (u + v > 1) {
      u = 1 - u
      v = 1 - v
    }
    for (let k = 0; k < 3; k++) pts.push(p.pos[a + k] + (p.pos[b + k] - p.pos[a + k]) * u + (p.pos[c + k] - p.pos[a + k]) * v)
    ptRegion.push(p.region)
  }
})

// 2) Contours: axial (y) and coronal (z) slices of a lightly decimated copy.
const segs = []
const ySpan = [bounds.min[1], bounds.max[1]]
const zSpan = [bounds.min[2], bounds.max[2]]
const cellScene = CONTOUR_CELL_MM * scale
for (const p of parts) {
  const m = cluster(p.pos, p.idx, cellScene)
  for (let k = 1; k <= AXIAL_SLICES; k++) slice(m.pos, m.idx, 1, ySpan[0] + ((ySpan[1] - ySpan[0]) * k) / (AXIAL_SLICES + 1), segs)
  for (let k = 1; k <= CORONAL_SLICES; k++) slice(m.pos, m.idx, 2, zSpan[0] + ((zSpan[1] - zSpan[0]) * k) / (CORONAL_SLICES + 1), segs)
}

// 3) Hit mesh: everything merged, coarse.
const merged = { pos: [], idx: [] }
for (const p of parts) {
  const m = cluster(p.pos, p.idx, HIT_CELL_MM * scale)
  const base = merged.pos.length / 3
  merged.pos.push(...m.pos)
  for (const i of m.idx) merged.idx.push(i + base)
}

// ---------------------------------------------------------------- write
const sections = []
const chunks = []
let offset = 0
function add(name, typed, meta) {
  const pad = (4 - (offset % 4)) % 4 // keep every section 4-byte aligned
  if (pad) {
    chunks.push(Buffer.alloc(pad))
    offset += pad
  }
  const buf = Buffer.from(typed.buffer, typed.byteOffset, typed.byteLength)
  sections.push({ name, type: typed.constructor.name, offset, length: typed.length, ...meta })
  chunks.push(buf)
  offset += buf.byteLength
}
add('points', new Float32Array(pts))
add('pointRegion', new Uint8Array(ptRegion))
add('contours', Int16Array.from(segs, (v) => Math.round(v * Q)), { quantization: Q })
add('hitPositions', new Float32Array(merged.pos))
add('hitIndex', new Uint32Array(merged.idx))

fs.mkdirSync(OUT, { recursive: true })
fs.writeFileSync(path.join(OUT, 'brain.bin'), Buffer.concat(chunks))
fs.writeFileSync(
  path.join(OUT, 'brain.json'),
  JSON.stringify(
    {
      version: 1,
      regions: REGION_IDS,
      bounds,
      sections,
      attribution: {
        title: 'Brain for Blender',
        author: 'Anderson M. Winkler',
        url: 'https://brainder.org/brain-for-blender',
        license: 'CC BY-SA 3.0',
        licenseUrl: 'https://creativecommons.org/licenses/by-sa/3.0/',
        changes: 'Resampled to a point cloud, sliced into contours, decimated, and regrouped into lobes by Cortex.',
      },
    },
    null,
    2,
  ),
)
console.log(
  `points ${ptRegion.length}, contour segments ${segs.length / 6}, hit tris ${merged.idx.length / 3}, ` +
    `bin ${(offset / 1024).toFixed(0)} KB`,
)
console.log('bounds', JSON.stringify(bounds))
