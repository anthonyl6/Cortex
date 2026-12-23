import { Html, OrbitControls } from '@react-three/drei'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { COLS, LAYERS, ROWS, UNITS, flatIndex, neuronId, topUnits, type NeuronRef } from '../lib/activations'
import { makeDotMaterial } from './materials'
import { ViewOffset } from './ViewOffset'

const SPACING = 0.11
const layerX = (l: number) => (l - (LAYERS - 1) / 2) * 0.5
function unitPos(l: number, u: number, out = new THREE.Vector3()) {
  return out.set(layerX(l), (Math.floor(u / COLS) - (ROWS - 1) / 2) * SPACING, ((u % COLS) - (COLS - 1) / 2) * SPACING)
}

const RAMP = ['#0b2a45', '#1f6f9f', '#5ee7ff', '#ffffff'].map((c) => new THREE.Color(c))
function rampColor(a: number, out = new THREE.Color()) {
  const t = Math.max(0, Math.min(1, a)) * (RAMP.length - 1)
  const i = Math.min(RAMP.length - 2, Math.floor(t))
  return out.copy(RAMP[i]).lerp(RAMP[i + 1], t - i)
}

const SCAN_SECONDS = 1.4
const HOME_CAMERA = new THREE.Vector3(1.3, 1.5, 6.4)

/** Pull the camera back on narrow windows so all 12 layers fit (only on aspect change, so orbiting isn't fought). */
function CameraFit() {
  const camera = useThree((s) => s.camera)
  const aspect = useThree((s) => s.size.width / s.size.height)
  useEffect(() => {
    const fit = Math.min(2.2, Math.max(1, 1.6 / aspect))
    camera.position.copy(HOME_CAMERA).multiplyScalar(fit)
  }, [camera, aspect])
  return null
}
const PULSES = 120

interface SceneProps {
  acts: Float32Array
  selected: NeuronRef | null
  onSelect: (n: NeuronRef) => void
  scanKey: number
}

function Units({ acts, selected, onSelect, scanKey }: SceneProps) {
  const mesh = useRef<THREE.InstancedMesh>(null)
  const sweep = useRef<THREE.Mesh>(null)
  const marker = useRef<THREE.Mesh>(null)
  const [hovered, setHovered] = useState<number | null>(null)
  const scan = useRef({ pending: true, start: 0 })
  const tmp = useMemo(() => ({ c: new THREE.Color(), v: new THREE.Vector3(), m: new THREE.Matrix4(), q: new THREE.Quaternion(), s: new THREE.Vector3() }), [])

  useLayoutEffect(() => {
    const m = mesh.current
    if (!m) return
    for (let i = 0; i < LAYERS * UNITS; i++) {
      unitPos(Math.floor(i / UNITS), i % UNITS, tmp.v)
      tmp.s.setScalar(0.55 + 0.9 * acts[i])
      m.setMatrixAt(i, tmp.m.compose(tmp.v, tmp.q, tmp.s))
      m.setColorAt(i, rampColor(acts[i], tmp.c))
    }
    m.instanceMatrix.needsUpdate = true
    if (m.instanceColor) m.instanceColor.needsUpdate = true
  }, [acts, tmp])

  useEffect(() => {
    scan.current.pending = true
  }, [scanKey])

  const selIdx = selected ? flatIndex(selected) : -1

  useFrame(({ clock }) => {
    const m = mesh.current
    if (!m) return
    const now = clock.elapsedTime
    if (scan.current.pending) {
      scan.current.pending = false
      scan.current.start = now
    }
    const p = (now - scan.current.start) / SCAN_SECONDS
    const scanning = p < 1
    const sweepX = scanning ? -3.2 + p * 6.4 : Infinity
    for (let i = 0; i < LAYERS * UNITS; i++) {
      const l = Math.floor(i / UNITS)
      if (i === selIdx) tmp.c.set('#ffffff')
      else if (i === hovered) tmp.c.set('#bff4ff')
      else if (layerX(l) > sweepX) tmp.c.copy(RAMP[0]).multiplyScalar(0.6)
      else {
        rampColor(acts[i], tmp.c)
        if (scanning && Math.abs(layerX(l) - sweepX) < 0.3) tmp.c.lerp(RAMP[3], 0.5)
      }
      m.setColorAt(i, tmp.c)
    }
    if (m.instanceColor) m.instanceColor.needsUpdate = true

    if (sweep.current) {
      sweep.current.visible = scanning
      sweep.current.position.x = sweepX === Infinity ? 0 : sweepX
    }
    if (marker.current) {
      marker.current.visible = selIdx >= 0
      if (selected) unitPos(selected.layer, selected.unit, marker.current.position)
      marker.current.rotation.x = now * 0.8
      marker.current.rotation.y = now * 1.1
    }
  })

  return (
    <>
      <instancedMesh
        ref={mesh}
        args={[undefined, undefined, LAYERS * UNITS]}
        onPointerOver={(e) => {
          e.stopPropagation()
          setHovered(e.instanceId ?? null)
        }}
        onPointerOut={() => setHovered(null)}
        onClick={(e) => {
          e.stopPropagation()
          if (e.delta > 4 || e.instanceId == null) return
          onSelect({ layer: Math.floor(e.instanceId / UNITS), unit: e.instanceId % UNITS })
        }}
      >
        <boxGeometry args={[0.052, 0.052, 0.052]} />
        <meshBasicMaterial toneMapped={false} />
      </instancedMesh>

      <mesh ref={marker}>
        <boxGeometry args={[0.12, 0.12, 0.12]} />
        <meshBasicMaterial color="#5ee7ff" wireframe toneMapped={false} />
      </mesh>

      <mesh ref={sweep} rotation={[0, Math.PI / 2, 0]}>
        <planeGeometry args={[1.1, 1.1]} />
        <meshBasicMaterial color="#5ee7ff" transparent opacity={0.08} side={THREE.DoubleSide} depthWrite={false} />
      </mesh>

      <Html position={unitPos(Math.floor((hovered ?? 0) / UNITS), (hovered ?? 0) % UNITS)} zIndexRange={[30, 0]} style={{ pointerEvents: 'none' }}>
        <div
          className={`ml-3 -mt-3 whitespace-nowrap border border-signal/60 bg-bp-950/90 px-2 py-1 text-[10px] tracking-wider ${hovered == null || hovered === selIdx ? 'hidden' : ''}`}
        >
          <span className="text-signal">{neuronId({ layer: Math.floor((hovered ?? 0) / UNITS), unit: (hovered ?? 0) % UNITS })}</span>
          <span className="ml-2 text-ink">{acts[hovered ?? 0].toFixed(3)}</span>
        </div>
      </Html>
    </>
  )
}

/** Strongest pathways between consecutive layers, with signals flowing along them. */
function Pathways({ acts, selected }: Pick<SceneProps, 'acts' | 'selected'>) {
  const dpr = useThree((s) => s.viewport.dpr)
  const pulseMat = useMemo(() => makeDotMaterial('#e6fbff', 3.5), [])
  const pulseGeo = useRef<THREE.BufferGeometry>(null)

  const { positions, colors, segments } = useMemo(() => {
    const tops = Array.from({ length: LAYERS }, (_, l) => topUnits(acts, l, 3))
    const segs: [THREE.Vector3, THREE.Vector3, number][] = []
    for (let l = 0; l < LAYERS - 1; l++) {
      const from = new Set(tops[l])
      const to = new Set(tops[l + 1])
      if (selected?.layer === l) from.add(selected.unit)
      if (selected?.layer === l + 1) to.add(selected.unit)
      for (const a of from)
        for (const b of to) {
          const strength = Math.sqrt(acts[l * UNITS + a] * acts[(l + 1) * UNITS + b])
          const hl = (selected?.layer === l && selected.unit === a) || (selected?.layer === l + 1 && selected.unit === b)
          segs.push([unitPos(l, a), unitPos(l + 1, b), hl ? 1 : strength])
        }
    }
    const pos = new Float32Array(segs.length * 6)
    const col = new Float32Array(segs.length * 6)
    const c = new THREE.Color()
    segs.forEach(([a, b, s], i) => {
      a.toArray(pos, i * 6)
      b.toArray(pos, i * 6 + 3)
      c.set('#5ee7ff').multiplyScalar(0.15 + 0.85 * s)
      c.toArray(col, i * 6)
      c.toArray(col, i * 6 + 3)
    })
    return { positions: pos, colors: col, segments: segs }
  }, [acts, selected])

  const pulses = useMemo(() => {
    return {
      seg: Array.from({ length: PULSES }, () => Math.floor(Math.random() * segments.length)),
      t: Array.from({ length: PULSES }, () => Math.random()),
      positions: new Float32Array(PULSES * 3),
    }
  }, [segments])

  useFrame((_, dt) => {
    pulseMat.uniforms.uPixelRatio.value = dpr
    const { seg, t, positions: p } = pulses
    const v = new THREE.Vector3()
    for (let i = 0; i < PULSES; i++) {
      t[i] += dt * 0.9
      if (t[i] > 1) {
        t[i] = 0
        seg[i] = Math.floor(Math.random() * segments.length)
      }
      const [a, b] = segments[seg[i]]
      v.lerpVectors(a, b, t[i]).toArray(p, i * 3)
    }
    const attr = pulseGeo.current?.getAttribute('position')
    if (attr) attr.needsUpdate = true
  })

  return (
    <>
      <lineSegments key={positions.length}>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[positions, 3]} />
          <bufferAttribute attach="attributes-color" args={[colors, 3]} />
        </bufferGeometry>
        <lineBasicMaterial vertexColors transparent opacity={0.9} blending={THREE.AdditiveBlending} depthWrite={false} />
      </lineSegments>
      <points material={pulseMat}>
        <bufferGeometry ref={pulseGeo} key={pulses.positions.length}>
          <bufferAttribute attach="attributes-position" args={[pulses.positions, 3]} />
        </bufferGeometry>
      </points>
    </>
  )
}

function LayerFrames() {
  const frames = useMemo(() => {
    const h = ((ROWS - 1) / 2) * SPACING + 0.08
    const w = ((COLS - 1) / 2) * SPACING + 0.08
    const arr: number[] = []
    for (let l = 0; l < LAYERS; l++) {
      const x = layerX(l)
      const c = [
        [x, -h, -w],
        [x, h, -w],
        [x, h, w],
        [x, -h, w],
      ]
      for (let i = 0; i < 4; i++) arr.push(...c[i], ...c[(i + 1) % 4])
    }
    return new Float32Array(arr)
  }, [])
  return (
    <>
      <lineSegments>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[frames, 3]} />
        </bufferGeometry>
        <lineBasicMaterial color="#1d5f8c" transparent opacity={0.7} />
      </lineSegments>
      {Array.from({ length: LAYERS }, (_, l) => (
        <Html key={l} position={[layerX(l), -0.62, 0]} center zIndexRange={[10, 0]} style={{ pointerEvents: 'none' }}>
          <div className="text-[9px] tracking-[0.2em] text-bp-dim">L{String(l).padStart(2, '0')}</div>
        </Html>
      ))}
      <Html position={[layerX(0) - 0.45, 0, 0]} center style={{ pointerEvents: 'none' }}>
        <div className="text-[9px] tracking-[0.25em] whitespace-nowrap text-signal/70">INPUT →</div>
      </Html>
      <Html position={[layerX(LAYERS - 1) + 0.5, 0, 0]} center style={{ pointerEvents: 'none' }}>
        <div className="text-[9px] tracking-[0.25em] whitespace-nowrap text-signal/70">→ OUTPUT</div>
      </Html>
    </>
  )
}

export function ExplorerScene({ active, ...props }: SceneProps & { active: boolean }) {
  return (
    <div className={`absolute inset-0 ${active ? '' : 'pointer-events-none invisible'}`}>
    <Canvas frameloop={active ? 'always' : 'never'} className="absolute! inset-0" camera={{ position: HOME_CAMERA.toArray(), fov: 42, near: 0.05, far: 60 }} dpr={[1, 2]} gl={{ antialias: true, alpha: true }}>
      <LayerFrames />
      <Pathways acts={props.acts} selected={props.selected} />
      <Units {...props} />
      <OrbitControls makeDefault enableDamping dampingFactor={0.08} minDistance={1.5} maxDistance={16} />
      <CameraFit />
      <ViewOffset right bottom={props.selected != null} />
    </Canvas>
    </div>
  )
}
