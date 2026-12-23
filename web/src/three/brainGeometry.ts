import { use } from 'react'
import * as THREE from 'three'
import { mulberry32 } from '../lib/random'
import { REGIONS, type RegionId } from '../lib/regions'

/*
 * Real brain geometry, baked by scripts/build-brain.mjs from "Brain for Blender"
 * (A. M. Winkler, CC BY-SA 3.0). Scene axes: x = left/right, y = up, z = front.
 * This module loads the asset and derives the extra scene data (neurons, synapses,
 * label anchors, region lookup) deterministically.
 */

export interface Attribution {
  title: string
  author: string
  url: string
  license: string
  licenseUrl: string
}

export interface BrainData {
  pointPositions: Float32Array
  pointRegion: Float32Array
  pointSeed: Float32Array
  contours: Float32Array
  hitPositions: Float32Array
  hitIndex: Uint32Array
  nodes: THREE.Vector3[]
  nodeRegion: RegionId[]
  edges: [number, number][]
  anchors: Record<RegionId, THREE.Vector3>
  /** Outward direction at each anchor, used to fade labels on the far side. */
  anchorNormals: Record<RegionId, THREE.Vector3>
  bounds: { min: [number, number, number]; max: [number, number, number] }
  attribution: Attribution
  /** Region of the surface point nearest to `p`. */
  regionAt: (p: THREE.Vector3) => RegionId
}

interface Section {
  name: string
  type: 'Float32Array' | 'Uint8Array' | 'Int16Array' | 'Uint32Array'
  offset: number
  length: number
  quantization?: number
}
interface Manifest {
  version: number
  regions: RegionId[]
  bounds: BrainData['bounds']
  sections: Section[]
  attribution: Attribution
}

const ARRAYS = { Float32Array, Uint8Array, Int16Array, Uint32Array }
const ASSET = `${import.meta.env.BASE_URL}brain/`

async function fetchBrain(): Promise<BrainData> {
  const [manifest, bin] = await Promise.all([
    fetch(`${ASSET}brain.json`).then((r) => {
      if (!r.ok) throw new Error(`brain.json: ${r.status}. Run \`npm run build:brain\`.`)
      return r.json() as Promise<Manifest>
    }),
    fetch(`${ASSET}brain.bin`).then((r) => {
      if (!r.ok) throw new Error(`brain.bin: ${r.status}. Run \`npm run build:brain\`.`)
      return r.arrayBuffer()
    }),
  ])
  const get = (name: string) => {
    const s = manifest.sections.find((x) => x.name === name)
    if (!s) throw new Error(`brain asset missing section ${name}`)
    return { data: new ARRAYS[s.type](bin, s.offset, s.length), q: s.quantization ?? 1 }
  }
  // The asset's region indices must line up with the app's REGIONS order.
  manifest.regions.forEach((id, i) => {
    if (REGIONS[i]?.id !== id) throw new Error(`brain asset region order mismatch at ${i}: ${id}`)
  })

  const points = get('points').data as Float32Array
  const regionU8 = get('pointRegion').data as Uint8Array
  const c = get('contours')
  const contours = Float32Array.from(c.data as Int16Array, (v) => v / c.q)
  return derive(manifest, points, regionU8, contours, get('hitPositions').data as Float32Array, get('hitIndex').data as Uint32Array)
}

function derive(
  manifest: Manifest,
  points: Float32Array,
  regionU8: Uint8Array,
  contours: Float32Array,
  hitPositions: Float32Array,
  hitIndex: Uint32Array,
): BrainData {
  const rng = mulberry32(1337)
  const n = regionU8.length
  const ids = manifest.regions
  const pointRegion = Float32Array.from(regionU8)
  const pointSeed = Float32Array.from({ length: n }, () => rng())
  const P = (i: number, out = new THREE.Vector3()) => out.fromArray(points, i * 3)

  // --- spatial hash for nearest-point region lookup
  const CELL = 0.06
  const grid = new Map<string, number[]>()
  const key = (x: number, y: number, z: number) => `${Math.floor(x / CELL)},${Math.floor(y / CELL)},${Math.floor(z / CELL)}`
  for (let i = 0; i < n; i++) {
    const k = key(points[i * 3], points[i * 3 + 1], points[i * 3 + 2])
    const list = grid.get(k)
    if (list) list.push(i)
    else grid.set(k, [i])
  }
  const dist2 = (i: number, p: THREE.Vector3) => (points[i * 3] - p.x) ** 2 + (points[i * 3 + 1] - p.y) ** 2 + (points[i * 3 + 2] - p.z) ** 2
  const regionAt = (p: THREE.Vector3): RegionId => {
    let best = -1
    let bestD = Infinity
    const cx = Math.floor(p.x / CELL), cy = Math.floor(p.y / CELL), cz = Math.floor(p.z / CELL)
    for (let dx = -1; dx <= 1; dx++)
      for (let dy = -1; dy <= 1; dy++)
        for (let dz = -1; dz <= 1; dz++)
          for (const i of grid.get(`${cx + dx},${cy + dy},${cz + dz}`) ?? []) {
            const d = dist2(i, p)
            if (d < bestD) {
              bestD = d
              best = i
            }
          }
    if (best < 0)
      for (let i = 0; i < n; i++) {
        const d = dist2(i, p)
        if (d < bestD) {
          bestD = d
          best = i
        }
      }
    return ids[regionU8[best]]
  }

  // --- groups of point indices
  const byRegion = new Map<RegionId, number[]>(ids.map((id) => [id, []]))
  for (let i = 0; i < n; i++) byRegion.get(ids[regionU8[i]])!.push(i)
  const isCortex = (id: RegionId) => id !== 'system' && id !== 'deploy'
  const centroid = (idx: number[]) => {
    const c = new THREE.Vector3()
    const v = new THREE.Vector3()
    for (const i of idx) c.add(P(i, v))
    return c.divideScalar(Math.max(1, idx.length))
  }
  const cortexSide = (side: number) => ids.filter(isCortex).flatMap((id) => byRegion.get(id)!.filter((i) => side * points[i * 3] > 0.02))
  const hemiCentre: Record<number, THREE.Vector3> = { 1: centroid(cortexSide(1)), [-1]: centroid(cortexSide(-1)) }
  const cerebellumCentre = centroid(byRegion.get('system')!)
  const stem = byRegion.get('deploy')!
  const stemCentre = centroid(stem)

  // --- label anchors: on the +x side, the point best aligned with the region's centroid direction
  const anchors = {} as Record<RegionId, THREE.Vector3>
  const anchorNormals = {} as Record<RegionId, THREE.Vector3>
  const v = new THREE.Vector3()
  for (const id of ids) {
    let cands = byRegion.get(id)!.filter((i) => points[i * 3] > 0.02)
    let origin: THREE.Vector3
    let want: THREE.Vector3
    if (id === 'deploy') {
      const ys = stem.map((i) => points[i * 3 + 1]).sort((a, b) => a - b)
      const y0 = ys[Math.floor(ys.length * 0.3)]
      const y1 = ys[Math.floor(ys.length * 0.7)]
      cands = cands.filter((i) => points[i * 3 + 1] > y0 && points[i * 3 + 1] < y1)
      origin = stemCentre
      want = new THREE.Vector3(1, 0, 0.25).normalize()
    } else {
      origin = id === 'system' ? cerebellumCentre : hemiCentre[1]
      want = centroid(cands).sub(origin).normalize()
    }
    let best = cands[0]
    let bestDot = -Infinity
    for (const i of cands) {
      const d = P(i, v).sub(origin).normalize().dot(want)
      if (d > bestDot) {
        bestDot = d
        best = i
      }
    }
    anchors[id] = P(best)
    anchorNormals[id] = anchors[id].clone().sub(origin).normalize()
  }

  // --- neurons: surface samples pulled inward toward their structure's centre
  const nodes: THREE.Vector3[] = []
  const nodeRegion: RegionId[] = []
  const pick = (list: number[]) => list[Math.floor(rng() * list.length)]
  const cortexAll = ids.filter(isCortex).flatMap((id) => byRegion.get(id)!)
  for (let k = 0; k < 220; k++) {
    const i = pick(cortexAll)
    const p = P(i)
    const c = hemiCentre[p.x >= 0 ? 1 : -1]
    nodes.push(p.sub(c).multiplyScalar(0.3 + 0.6 * rng()).add(c))
    nodeRegion.push(ids[regionU8[i]])
  }
  for (let k = 0; k < 24; k++) {
    const p = P(pick(byRegion.get('system')!))
    nodes.push(p.sub(cerebellumCentre).multiplyScalar(0.3 + 0.5 * rng()).add(cerebellumCentre))
    nodeRegion.push('system')
  }
  for (let k = 0; k < 10; k++) {
    const p = P(pick(stem))
    p.x = stemCentre.x + (p.x - stemCentre.x) * 0.3
    p.z = stemCentre.z + (p.z - stemCentre.z) * 0.3
    nodes.push(p)
    nodeRegion.push('deploy')
  }

  // --- synapses: each neuron to its 2 nearest neighbours
  const edges: [number, number][] = []
  const seen = new Set<string>()
  for (let i = 0; i < nodes.length; i++) {
    const near = nodes
      .map((nd, j) => ({ j, d: nd.distanceTo(nodes[i]) }))
      .filter((o) => o.j !== i && o.d < 0.32)
      .sort((a, b) => a.d - b.d)
      .slice(0, 2)
    for (const { j } of near) {
      const k = i < j ? `${i}-${j}` : `${j}-${i}`
      if (!seen.has(k)) {
        seen.add(k)
        edges.push([i, j])
      }
    }
  }

  return {
    pointPositions: points,
    pointRegion,
    pointSeed,
    contours,
    hitPositions,
    hitIndex,
    nodes,
    nodeRegion,
    edges,
    anchors,
    anchorNormals,
    bounds: manifest.bounds,
    attribution: manifest.attribution,
    regionAt,
  }
}

let pending: Promise<BrainData> | null = null
/** Starts (once) and returns the brain load. */
export function loadBrain(): Promise<BrainData> {
  return (pending ??= fetchBrain())
}
/** Suspends until the brain asset is loaded. */
export function useBrain(): BrainData {
  return use(loadBrain())
}
