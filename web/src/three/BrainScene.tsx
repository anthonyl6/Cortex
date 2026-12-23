import { Grid, OrbitControls } from '@react-three/drei'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { Suspense, useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import type { RegionId } from '../lib/regions'
import { Brain, type BrainProps } from './Brain'
import { useBrain } from './brainGeometry'
import { ViewOffset } from './ViewOffset'

const HOME_TARGET = new THREE.Vector3(0, -0.1, 0)
const HOME_CAMERA = new THREE.Vector3(2.5, 0.9, 2.5)

interface ControlsLike {
  target: THREE.Vector3
  update: () => void
  addEventListener: (type: string, fn: () => void) => void
  removeEventListener: (type: string, fn: () => void) => void
}

/** Flies the camera to the selected region, or back home. User drag cancels the flight. */
function CameraRig({ selected }: { selected: RegionId | null }) {
  const controls = useThree((s) => s.controls) as unknown as ControlsLike | null
  const camera = useThree((s) => s.camera)
  const aspect = useThree((s) => s.size.width / s.size.height)
  const { anchors } = useBrain()
  const flying = useRef(true)

  useEffect(() => {
    flying.current = true
  }, [selected, aspect])

  useEffect(() => {
    if (!controls) return
    const stop = () => {
      flying.current = false
    }
    controls.addEventListener('start', stop)
    return () => controls.removeEventListener('start', stop)
  }, [controls])

  useFrame((_, dt) => {
    if (!controls || !flying.current) return
    // Horizontal FOV shrinks on narrow windows: back the camera off to keep the brain in frame.
    const fit = Math.min(2, Math.max(1, 0.75 / aspect))
    let target = HOME_TARGET
    let cam = HOME_CAMERA.clone().sub(HOME_TARGET).multiplyScalar(fit).add(HOME_TARGET)
    if (selected) {
      const a = anchors[selected]
      target = a.clone().multiplyScalar(0.55)
      const dir = a.clone().normalize()
      dir.y = dir.y * 0.5 + 0.15
      cam = dir.normalize().multiplyScalar(2.3 * fit).add(target)
    }
    const k = 1 - Math.exp(-dt * 3)
    controls.target.lerp(target, k)
    camera.position.lerp(cam, k)
    controls.update()
    if (controls.target.distanceTo(target) < 0.003 && camera.position.distanceTo(cam) < 0.003) flying.current = false
  })
  return null
}

/** Turntable ring with degree ticks under the brain. */
function Plate() {
  const ticks = useMemo(() => {
    const arr: number[] = []
    const R = 1.2
    for (let d = 0; d < 360; d += 5) {
      const a = (d * Math.PI) / 180
      const len = d % 30 === 0 ? 0.09 : 0.035
      arr.push(Math.cos(a) * R, 0, Math.sin(a) * R, Math.cos(a) * (R + len), 0, Math.sin(a) * (R + len))
    }
    for (let i = 0; i < 128; i++) {
      const a0 = (i / 128) * Math.PI * 2
      const a1 = ((i + 1) / 128) * Math.PI * 2
      arr.push(Math.cos(a0) * R, 0, Math.sin(a0) * R, Math.cos(a1) * R, 0, Math.sin(a1) * R)
    }
    return new Float32Array(arr)
  }, [])
  return (
    <group position={[0, -0.86, 0]}>
      <Grid
        args={[10, 10]}
        cellSize={0.1}
        cellThickness={0.6}
        cellColor="#0e3352"
        sectionSize={0.5}
        sectionThickness={1}
        sectionColor="#1d5f8c"
        fadeDistance={7}
        fadeStrength={1.5}
        infiniteGrid
      />
      <lineSegments position={[0, 0.002, 0]}>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[ticks, 3]} />
        </bufferGeometry>
        <lineBasicMaterial color="#5ee7ff" transparent opacity={0.35} />
      </lineSegments>
    </group>
  )
}

export function BrainScene({ active, ...props }: BrainProps & { active: boolean }) {
  const interactive = active && props.hover != null

  useEffect(() => {
    document.body.style.cursor = interactive ? 'pointer' : 'auto'
    return () => {
      document.body.style.cursor = 'auto'
    }
  }, [interactive])

  return (
    <div className={`absolute inset-0 ${active ? '' : 'pointer-events-none invisible'}`}>
    <Canvas
      frameloop={active ? 'always' : 'never'}
      className="absolute! inset-0"
      camera={{ position: HOME_CAMERA.toArray(), fov: 40, near: 0.05, far: 50 }}
      dpr={[1, 2]}
      gl={{ antialias: true, alpha: true }}
    >
      <Suspense fallback={null}>
        <Brain {...props} />
        <CameraRig selected={props.selected} />
      </Suspense>
      <Plate />
      <OrbitControls
        makeDefault
        enableDamping
        dampingFactor={0.08}
        enablePan={false}
        minDistance={1.4}
        maxDistance={7}
        autoRotate={!props.selected && !props.hover}
        autoRotateSpeed={0.45}
      />
      <ViewOffset right={props.selected != null} bottom={props.selected != null} />
    </Canvas>
    </div>
  )
}
