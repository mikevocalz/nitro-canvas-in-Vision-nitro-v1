import { Android, Apple, type HybridObject } from 'react-native-nitro-modules'

export type PointerPhase = 'down' | 'move' | 'up'

/** On Android: which import route the native side uses. iOS/visionOS always use IOSurface. */
export type CanvasBackingRoute = 'ahb' | 'surface-texture'

@Apple({ language: 'swift', implementation: { className: 'HybridCanvasSurface' } })
@Android({ language: 'kotlin', implementation: { className: 'HybridCanvasSurface' } })
export declare class CanvasSurface extends HybridObject {
  readonly id: number
  readonly width: number
  readonly height: number
  readonly route: CanvasBackingRoute

  /** Bump the frame seq so Viro re-imports next render. Drive from the producer's own dirty signal, not a per-frame tick. */
  markDirty(): void

  /**
   * CPU-side frame submit: copies `pixels` (tightly packed RGBA8, width*height*4 bytes,
   * top-left origin) into the backing AHardwareBuffer / IOSurface and bumps the frame seq.
   * Use this when the producer cannot render directly into the shared GPU buffer
   * (e.g. WebGPU read-back path). Zero-copy producers should write the buffer
   * themselves and call {@link markDirty} instead.
   */
  submitFrame(pixels: ArrayBuffer): void

  /**
   * Android-only. Returns the underlying AHardwareBuffer* address as a Double
   * (safe — Android user-space addresses sit well below 2^53). The pointer
   * is owned by the surface and stays valid until {@link dispose} is called.
   * Convert this safe integer to `BigInt` and pass it to modern
   * `react-native-webgpu` via `device.importSharedTextureMemory({ handle })`.
   * The returned shared memory aliases this surface without a CPU copy.
   *
   * Throws on the `surface-texture` route or on platforms other than Android.
   */
  getAHardwareBufferPointer(): number

  /**
   * iOS / visionOS only. Returns the global IOSurfaceID for the surface's
   * IOSurface backing. The peer side recovers the `IOSurfaceRef` via
   * `IOSurfaceLookupFromMachPort` or `IOSurfaceLookup(id)`. Used to thread
   * the surface through the platform shared-texture import path used by
   * `GPUDevice.importSharedTextureMemory` for zero-copy producers.
   *
   * Throws on Android.
   */
  getIOSurfaceID(): number

  resize(width: number, height: number): void

  /** uvX/uvY ∈ [0,1], origin top-left. Native side maps to producer pixels. */
  dispatchInput(phase: PointerPhase, uvX: number, uvY: number): void
}

@Apple({ language: 'swift', implementation: { className: 'HybridCanvasSurfaceFactory' } })
@Android({ language: 'kotlin', implementation: { className: 'HybridCanvasSurfaceFactory' } })
export declare class CanvasSurfaceFactory extends HybridObject {
  constructor()

  create(
    width: number,
    height: number,
    scale: number,
    sRGB: boolean,
    androidRoute: CanvasBackingRoute
  ): CanvasSurface
}

export * from '#nitro/CanvasSurface'
export * from '#nitro/CanvasSurfaceFactory'
