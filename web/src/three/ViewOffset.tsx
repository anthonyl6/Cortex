import { useFrame } from '@react-three/fiber'
import { useRef } from 'react'
import type * as THREE from 'three'

/** Matches SIDE_PANEL in Hud.tsx: 400px column + 20px margin from lg (1024px) up, bottom sheet (55dvh) below. */
const LG = 1024
const PANEL_W = 420
const SHEET_FRACTION = 0.55

/**
 * Shifts the camera's projection (not its position) so the scene centres in the space a
 * side panel leaves free. Orbiting still pivots around the real target; the shift eases in and out.
 */
export function ViewOffset({ right, bottom }: { right: boolean; bottom: boolean }) {
  const cur = useRef({ x: 0, y: 0 })
  useFrame(({ camera, size }, dt) => {
    const wide = size.width >= LG
    const tx = right && wide ? PANEL_W / 2 : 0
    const ty = bottom && !wide ? (size.height * SHEET_FRACTION) / 2 : 0
    const k = 1 - Math.exp(-dt * 4)
    const c = cur.current
    c.x += (tx - c.x) * k
    c.y += (ty - c.y) * k
    const cam = camera as THREE.PerspectiveCamera
    if (Math.abs(c.x) < 0.5 && Math.abs(c.y) < 0.5 && tx === 0 && ty === 0) {
      if (cam.view?.enabled) cam.clearViewOffset()
      return
    }
    cam.setViewOffset(size.width, size.height, c.x, c.y, size.width, size.height)
  })
  return null
}
