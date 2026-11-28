/** Pass into a ViroMaterial channel (typically `emissive` for glowing displays). */
export function canvasSource(surface) {
    return { canvasSource: surface.id };
}
