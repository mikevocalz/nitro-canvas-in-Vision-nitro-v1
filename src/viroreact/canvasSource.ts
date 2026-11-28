import type { CanvasSurface } from '../specs/CanvasSurface.nitro'

export interface CanvasSource {
  canvasSource: number
}

/** Pass into a ViroMaterial channel (typically `emissive` for glowing displays). */
export function canvasSource(surface: CanvasSurface): CanvasSource {
  return { canvasSource: surface.id }
}
