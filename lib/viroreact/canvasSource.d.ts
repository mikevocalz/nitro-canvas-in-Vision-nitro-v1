import type { CanvasSurface } from '../specs/CanvasSurface.nitro';
export interface CanvasSource {
    canvasSource: number;
}
/** Pass into a ViroMaterial channel (typically `emissive` for glowing displays). */
export declare function canvasSource(surface: CanvasSurface): CanvasSource;
