/** Bind to a ViroMaterial diffuseTexture; use Constant lighting for UI panels. */
export function canvasSource(surface) {
    return { canvasSource: surface.id, width: surface.width, height: surface.height };
}
