import type { CanvasSurface } from '../specs/CanvasSurface.nitro';
export interface FlatQuadBounds {
    width: number;
    height: number;
    /** Rotation of the U axis relative to the parent's +X (radians). */
    rotationRad?: number;
}
export interface CanvasInViroInputHandlers {
    onClickState: (state: number, position: [number, number, number], source: number) => void;
    onDrag: (dragToPos: [number, number, number], source: number) => void;
}
/**
 * Wires a ViroQuad's onClickState/onDrag to surface.dispatchInput, mapping
 * the node-local hit position to UV space. ViroQuad's local frame is XY
 * with +Y up; we flip V so origin is top-left (image coords).
 */
export declare function useCanvasInViroInput(surface: CanvasSurface, bounds: FlatQuadBounds): CanvasInViroInputHandlers;
