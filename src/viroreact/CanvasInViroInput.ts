import { useCallback, useMemo } from 'react'
import type { CanvasSurface, PointerPhase } from '../specs/CanvasSurface.nitro'

export interface FlatQuadBounds {
  width: number
  height: number
  /** Rotation of the U axis relative to the parent's +X (radians). */
  rotationRad?: number
}

export interface CanvasInViroInputHandlers {
  onClickState: (
    state: number,
    position: [number, number, number],
    source: number
  ) => void
  onDrag: (dragToPos: [number, number, number], source: number) => void
}

// Viro ClickState codes. 3 ("clicked") coincides with the up tick we already get from 2.
const CLICK_DOWN = 1
const CLICK_UP = 2

/**
 * Wires a ViroQuad's onClickState/onDrag to surface.dispatchInput, mapping
 * the node-local hit position to UV space. ViroQuad's local frame is XY
 * with +Y up; we flip V so origin is top-left (image coords).
 */
export function useCanvasInViroInput(
  surface: CanvasSurface,
  bounds: FlatQuadBounds
): CanvasInViroInputHandlers {
  const dispatch = useCallback(
    (phase: PointerPhase, lx: number, ly: number) => {
      const cos = Math.cos(bounds.rotationRad ?? 0)
      const sin = Math.sin(bounds.rotationRad ?? 0)
      const ux = cos * lx + sin * ly
      const uy = -sin * lx + cos * ly
      const u = clamp01((ux + bounds.width / 2) / bounds.width)
      const v = clamp01(1 - (uy + bounds.height / 2) / bounds.height)
      surface.dispatchInput(phase, u, v)
    },
    [surface, bounds.width, bounds.height, bounds.rotationRad]
  )

  return useMemo<CanvasInViroInputHandlers>(
    () => ({
      onClickState: (state, position) => {
        const phase: PointerPhase | null =
          state === CLICK_DOWN ? 'down' : state === CLICK_UP ? 'up' : null
        if (phase) dispatch(phase, position[0], position[1])
      },
      onDrag: (dragToPos) => dispatch('move', dragToPos[0], dragToPos[1]),
    }),
    [dispatch]
  )
}

function clamp01(n: number): number {
  return Math.max(0, Math.min(1, n))
}
