import { Html } from '@react-three/drei'
import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber'
import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { REGIONS, REGION_BY_ID, type RegionId } from '../lib/regions'
import { useBrain } from './brainGeometry'
import { makeCortexMaterial, makeDotMaterial } from './materials'

export interface BrainProps {
  selected: RegionId | null
  hover: RegionId | null
  /** 0 idle .. 1 training. Drives pulse speed and the cortex wave. */
  activity: number
  onHover: (r: RegionId | null) => void
  onSelect: (r: RegionId) => void
  onOpenNeuron: (nodeIndex: number) => void
}

const PULSES = 180
const NODE_IDLE = new THREE.Color('#3a95cc')
const NODE_ACTIVE = new THREE.Color('#bff4ff')
const NODE_HOVER = new THREE.Color('#ffffff')

export function Brain({ selected, hover, activity, onHover, onSelect, onOpenNeuron }: BrainProps) {
  const brain = useBrain()
  const dpr = useThree((s) => s.viewport.dpr)
  const cortexMat = useMemo(makeCortexMaterial, [])
  const pulseMat = useMemo(() => makeDotMaterial('#e6fbff', 3.2), [])
  const synapseMat = useMemo(
    () => new THREE.LineBasicMaterial({ color: '#5ee7ff', transparent: true, opacity: 0.12, depthWrite: false, blending: THREE.AdditiveBlending }),
    [],
  )
  const contourMat = useMemo(
    () => new THREE.LineBasicMaterial({ color: '#5ee7ff', transparent: true, opacity: 0.05, depthWrite: false }),
    [],
  )
  const nodesRef = useRef<THREE.InstancedMesh>(null)
  const [hoverNode, setHoverNode] = useState<number | null>(null)
  const act = useRef(0)
  const labelEls = useRef<(HTMLDivElement | null)[]>([])
  const labelNormals = useMemo(() => REGIONS.map((r) => brain.anchorNormals[r.id]), [brain])
  const tmp = useMemo(() => ({ v: new THREE.Vector3(), d: new THREE.Vector3() }), [])

  const synapsePositions = useMemo(() => {
    const arr = new Float32Array(brain.edges.length * 6)
    brain.edges.forEach(([a, b], i) => {
      brain.nodes[a].toArray(arr, i * 6)
      brain.nodes[b].toArray(arr, i * 6 + 3)
    })
    return arr
  }, [brain])

  const pulses = useMemo(() => {
    const edge = new Uint16Array(PULSES)
    const t = new Float32Array(PULSES)
    const speed = new Float32Array(PULSES)
    for (let i = 0; i < PULSES; i++) {
      edge[i] = Math.floor(Math.random() * brain.edges.length)
      t[i] = Math.random()
      speed[i] = 0.3 + Math.random() * 0.7
    }
    return { edge, t, speed, positions: new Float32Array(PULSES * 3) }
  }, [brain])
  const pulseGeo = useRef<THREE.BufferGeometry>(null)

  // Node transforms (once)
  useLayoutEffect(() => {
    const mesh = nodesRef.current
    if (!mesh) return
    const m = new THREE.Matrix4()
    brain.nodes.forEach((p, i) => mesh.setMatrixAt(i, m.makeTranslation(p.x, p.y, p.z)))
    mesh.instanceMatrix.needsUpdate = true
  }, [brain])

  // Node colours follow selection / hover
  useLayoutEffect(() => {
    const mesh = nodesRef.current
    if (!mesh) return
    const c = new THREE.Color()
    brain.nodeRegion.forEach((r, i) => {
      if (i === hoverNode) c.copy(NODE_HOVER)
      else if (r === selected || r === hover) c.copy(NODE_ACTIVE)
      else c.copy(NODE_IDLE).multiplyScalar(selected ? 0.45 : 1)
      mesh.setColorAt(i, c)
    })
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
  }, [brain, selected, hover, hoverNode])

  useFrame(({ clock, camera, size }, dt) => {
    act.current += (activity - act.current) * Math.min(1, dt * 2)

    // Labels: extend away from screen centre (flip if they'd overflow), fade when on the far side.
    REGIONS.forEach((r, i) => {
      const el = labelEls.current[i]
      if (!el) return
      const anchor = brain.anchors[r.id]
      const px = ((tmp.v.copy(anchor).project(camera).x + 1) / 2) * size.width
      const LABEL_W = 200
      let side: 'left' | 'right' = px >= size.width / 2 ? 'right' : 'left'
      if (side === 'right' && px + LABEL_W > size.width) side = 'left'
      else if (side === 'left' && px - LABEL_W < 0) side = 'right'
      if (el.dataset.side !== side) el.dataset.side = side
      const compact = size.width < 640 ? 'true' : 'false'
      if (el.dataset.compact !== compact) el.dataset.compact = compact

      const facing = labelNormals[i].dot(tmp.d.copy(camera.position).sub(anchor).normalize())
      const face = THREE.MathUtils.smoothstep(facing, -0.35, 0.15)
      const isActive = selected === r.id || hover === r.id
      const muted = selected != null && !isActive
      const opacity = isActive ? 1 : (0.15 + 0.85 * face) * (muted ? 0.3 : 1)
      el.style.opacity = opacity.toFixed(3)
      const back = opacity < 0.35 ? 'true' : 'false'
      if (el.dataset.back !== back) el.dataset.back = back
    })
    const u = cortexMat.uniforms
    u.uTime.value = clock.elapsedTime
    u.uHover.value = hover ? REGION_BY_ID[hover].index : -1
    u.uSelected.value = selected ? REGION_BY_ID[selected].index : -1
    u.uActivity.value = act.current
    u.uPixelRatio.value = dpr
    pulseMat.uniforms.uPixelRatio.value = dpr
    pulseMat.uniforms.uOpacity.value = 0.55 + 0.45 * act.current
    synapseMat.opacity = 0.1 + 0.22 * act.current

    const speedMul = 0.25 + 1.8 * act.current
    const { edge, t, speed, positions } = pulses
    for (let i = 0; i < PULSES; i++) {
      t[i] += dt * speed[i] * speedMul
      if (t[i] > 1) {
        t[i] = 0
        edge[i] = Math.floor(Math.random() * brain.edges.length)
      }
      const [a, b] = brain.edges[edge[i]]
      const pa = brain.nodes[a]
      const pb = brain.nodes[b]
      positions[i * 3] = pa.x + (pb.x - pa.x) * t[i]
      positions[i * 3 + 1] = pa.y + (pb.y - pa.y) * t[i]
      positions[i * 3 + 2] = pa.z + (pb.z - pa.z) * t[i]
    }
    const attr = pulseGeo.current?.getAttribute('position')
    if (attr) attr.needsUpdate = true
  })

  // --- pointer handling on an invisible, decimated copy of the real surface ---
  const hitsNode = (e: ThreeEvent<MouseEvent>) => e.intersections.some((i) => i.object === nodesRef.current)

  return (
    <group>
      {/* Cortex point cloud */}
      <points material={cortexMat}>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[brain.pointPositions, 3]} />
          <bufferAttribute attach="attributes-aRegion" args={[brain.pointRegion, 1]} />
          <bufferAttribute attach="attributes-aSeed" args={[brain.pointSeed, 1]} />
        </bufferGeometry>
      </points>

      {/* Blueprint contour lines */}
      <lineSegments material={contourMat}>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[brain.contours, 3]} />
        </bufferGeometry>
      </lineSegments>

      {/* Synapses + travelling signals */}
      <lineSegments material={synapseMat}>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[synapsePositions, 3]} />
        </bufferGeometry>
      </lineSegments>
      <points material={pulseMat}>
        <bufferGeometry ref={pulseGeo}>
          <bufferAttribute attach="attributes-position" args={[pulses.positions, 3]} />
        </bufferGeometry>
      </points>

      {/* Neurons (clickable) */}
      <instancedMesh
        ref={nodesRef}
        args={[undefined, undefined, brain.nodes.length]}
        onPointerOver={(e) => {
          e.stopPropagation()
          setHoverNode(e.instanceId ?? null)
        }}
        onPointerOut={() => setHoverNode(null)}
        onClick={(e) => {
          e.stopPropagation()
          if (e.delta <= 4 && e.instanceId != null) onOpenNeuron(e.instanceId)
        }}
      >
        <octahedronGeometry args={[0.0095, 0]} />
        <meshBasicMaterial toneMapped={false} />
      </instancedMesh>

      <Html position={brain.nodes[hoverNode ?? 0]} zIndexRange={[30, 0]} style={{ pointerEvents: 'none' }}>
        <div className={`ml-3 -mt-3 whitespace-nowrap border border-signal/60 bg-bp-950/90 px-2 py-1 text-[10px] tracking-wider text-ink ${hoverNode == null ? 'hidden' : ''}`}>
          <div className="text-signal">N-{String(hoverNode ?? 0).padStart(4, '0')}</div>
          <div className="text-bp-dim">{REGION_BY_ID[brain.nodeRegion[hoverNode ?? 0]].name} · click to inspect</div>
        </div>
      </Html>

      {/* Invisible hit surface: region = nearest labelled surface point */}
      <mesh
        onPointerMove={(e) => onHover(brain.regionAt(e.point))}
        onPointerOut={() => onHover(null)}
        onClick={(e) => {
          if (e.delta > 4 || hitsNode(e)) return
          onSelect(brain.regionAt(e.point))
        }}
      >
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[brain.hitPositions, 3]} />
          <bufferAttribute attach="index" args={[brain.hitIndex, 1]} />
        </bufferGeometry>
        <meshBasicMaterial transparent opacity={0} depthWrite={false} side={THREE.DoubleSide} />
      </mesh>

      {/* Region callouts */}
      {REGIONS.map((r) => (
        <Html key={r.id} position={brain.anchors[r.id]} zIndexRange={[20, 0]} style={{ pointerEvents: 'none' }}>
          <RegionLabel
            rootRef={(el) => {
              labelEls.current[REGION_BY_ID[r.id].index] = el
            }}
            code={r.code}
            name={r.name}
            anatomy={r.anatomy}
            active={selected === r.id || hover === r.id}
            onEnter={() => onHover(r.id)}
            onLeave={() => onHover(null)}
            onClick={() => onSelect(r.id)}
          />
        </Html>
      ))}
    </group>
  )
}

function RegionLabel(props: {
  rootRef: (el: HTMLDivElement | null) => void
  code: string
  name: string
  anatomy: string
  active: boolean
  onEnter: () => void
  onLeave: () => void
  onClick: () => void
}) {
  const { active } = props
  // Geometry is mirrored with group-data variants; Brain's frame loop sets data-side / data-back / opacity.
  return (
    <div ref={props.rootRef} data-side="right" data-back="false" data-compact="false" className="group relative">
      <span
        className={`absolute -left-[5px] -top-[5px] size-[10px] rounded-full border border-signal ${active ? 'bg-signal shadow-[0_0_12px_#5ee7ff]' : 'bg-bp-950'}`}
      />
      <span
        className={`absolute top-0 left-[4px] h-px w-[46px] origin-left ${active ? '' : 'group-data-[compact=true]:hidden'} -rotate-[32deg] bg-signal/60 group-data-[side=left]:left-auto group-data-[side=left]:right-[4px] group-data-[side=left]:origin-right group-data-[side=left]:rotate-[32deg]`}
      />
      <span className={`absolute -top-[25px] left-[42px] h-px w-[18px] bg-signal/60 ${active ? '' : 'group-data-[compact=true]:hidden'} group-data-[side=left]:left-auto group-data-[side=left]:right-[42px]`} />
      <button
        onPointerEnter={props.onEnter}
        onPointerLeave={props.onLeave}
        onClick={props.onClick}
        className={`pointer-events-auto absolute -top-[34px] left-[62px] cursor-pointer px-1.5 py-0.5 text-left leading-tight whitespace-nowrap transition-colors group-data-[back=true]:pointer-events-none ${active ? '' : 'group-data-[compact=true]:hidden'} group-data-[side=left]:left-auto group-data-[side=left]:right-[62px] group-data-[side=left]:text-right ${active ? 'bg-signal/10' : ''}`}
      >
        <div className={`text-[11px] font-medium tracking-[0.18em] ${active ? 'text-white' : 'text-signal'}`}>
          <span className="text-bp-dim">{props.code}</span> {props.name}
        </div>
        <div className="text-[9px] tracking-[0.15em] text-bp-dim uppercase">{props.anatomy}</div>
      </button>
    </div>
  )
}
