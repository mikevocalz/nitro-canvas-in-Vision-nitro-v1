import { NitroModules } from 'react-native-nitro-modules';
/**
 * Allocate a new {@link CanvasSurface} that the ViroReact `canvasSource` prop
 * can bind to a material. The producer (Skia / TypeGPU / Rive) renders into
 * the surface's shared GPU buffer; Viro samples it as a live texture on a 3D
 * mesh.
 *
 * Always pair with `surface.dispose()` on unmount.
 */
export function createCanvasSurface(opts) {
    const factory = NitroModules.createHybridObject('CanvasSurfaceFactory');
    return factory.create(opts.width, opts.height, opts.scale ?? 1, opts.sRGB ?? true, opts.androidRoute ?? 'ahb');
}
