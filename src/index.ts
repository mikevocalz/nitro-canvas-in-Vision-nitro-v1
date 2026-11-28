import { NativeModules, Platform } from 'react-native'
import { NitroModules } from 'react-native-nitro-modules'
import type {
  CanvasSurface,
  CanvasSurfaceFactory,
  CanvasBackingRoute,
  PointerPhase,
} from './specs/CanvasSurface.nitro'

export type { CanvasSurface, CanvasBackingRoute, PointerPhase }
export * from './producers'
export * from './viroreact'

const Factory =
  NitroModules.createHybridObject<CanvasSurfaceFactory>('CanvasSurfaceFactory')

export interface CreateCanvasSurfaceOptions {
  width: number
  height: number
  /** Device scale hint. Defaults to 1. */
  scale?: number
  /** Match the producer's color space. Defaults to true (sRGB). */
  sRGB?: boolean
  /** Android-only import route. Defaults to 'ahb' (Route B, zero-copy). */
  androidRoute?: CanvasBackingRoute
}

/**
 * Allocate a new {@link CanvasSurface} that the ViroReact `canvasSource` prop
 * can bind to a material. The producer (Skia / TypeGPU / Rive) renders into
 * the surface's shared GPU buffer; Viro samples it as a live texture on a 3D
 * mesh.
 *
 * Always pair with `surface.dispose()` on unmount.
 */
export function createCanvasSurface(
  opts: CreateCanvasSurfaceOptions
): CanvasSurface {
  return Factory.create(
    opts.width,
    opts.height,
    opts.scale ?? 1,
    opts.sRGB ?? true,
    opts.androidRoute ?? 'ahb'
  )
}


export type RiveCanvasFit = 'contain' | 'cover' | 'fill'

export interface RiveCanvasOptions {
  rivBytes: ArrayBuffer
  artboard?: string
  stateMachine?: string
  fit?: RiveCanvasFit
}

export interface NativeRivePanelRuntime {
  readonly artboardWidth: number
  readonly artboardHeight: number
  readonly managesOwnFrames: true
  advance(deltaSeconds: number): void
  drawInto(surface: CanvasSurface): void
  setActive(active: boolean): void
  setString(path: string, value: string): void
  setNumber(path: string, value: number): void
  setBoolean(path: string, value: boolean): void
  setEnum(path: string, value: string): void
  setColor(path: string, value: number): void
  fireTrigger(path: string): void
  fireInput(path: string): void
  setInput(path: string, value: number | boolean): void
  dispose(): void
}

type NativeRiveCanvasModule = {
  create(
    surfaceId: number,
    rivBase64: string,
    artboardName: string | null,
    stateMachineName: string | null,
    fit: string | null
  ): Promise<{
    sessionId: number
    artboardWidth: number
    artboardHeight: number
  }>
  setActive(sessionId: number, active: boolean): void
  setString(sessionId: number, path: string, value: string): void
  setNumber(sessionId: number, path: string, value: number): void
  setBoolean(sessionId: number, path: string, value: boolean): void
  setEnum(sessionId: number, path: string, value: string): void
  setColor(sessionId: number, path: string, value: number): void
  fireTrigger(sessionId: number, path: string): void
  dispose(sessionId: number): void
}

function encodeBase64(bytes: ArrayBuffer): string {
  const input = new Uint8Array(bytes)
  const chars =
    'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
  let output = ''

  for (let index = 0; index < input.length; index += 3) {
    const a = input[index] ?? 0
    const b = input[index + 1]
    const d = input[index + 2]
    const hasB = b !== undefined
    const hasD = d !== undefined
    const packed = (a << 16) | ((b ?? 0) << 8) | (d ?? 0)

    output += chars[(packed >> 18) & 63]
    output += chars[(packed >> 12) & 63]
    output += hasB ? chars[(packed >> 6) & 63] : '='
    output += hasD ? chars[packed & 63] : '='
  }

  return output
}

/**
 * Create the native Rive 11 deferred-renderer runtime used by ViroRivePanel.
 *
 * Android 14+ is intentionally required: the final Rive hardware frame is
 * GPU-composited into Nitro's AHardwareBuffer via HardwareBufferRenderer.
 * No CPU pixel readback or per-frame React Native bridge traffic is used.
 */
export async function createRiveCanvasRuntime(
  surface: CanvasSurface,
  options: RiveCanvasOptions
): Promise<NativeRivePanelRuntime> {
  if (Platform.OS !== 'android') {
    throw new Error(
      'The native deferred Rive canvas runtime is currently implemented for Android/Quest only.'
    )
  }

  const apiLevel =
    typeof Platform.Version === 'number'
      ? Platform.Version
      : Number.parseInt(String(Platform.Version), 10)
  if (!Number.isFinite(apiLevel) || apiLevel < 34) {
    throw new Error(
      'Rive/Viro GPU panels require Android 14 / API 34 or newer.'
    )
  }
  if (surface.route !== 'ahb') {
    throw new Error(
      "Rive/Viro GPU panels require CanvasSurface androidRoute='ahb'."
    )
  }

  const nativeModule = NativeModules.NitroRiveCanvas as
    | NativeRiveCanvasModule
    | undefined
  if (!nativeModule) {
    throw new Error(
      'NitroRiveCanvas native module is unavailable. Rebuild the Android app after updating nitro-canvas-in-Vision.'
    )
  }

  const created = await nativeModule.create(
    surface.id,
    encodeBase64(options.rivBytes),
    options.artboard ?? null,
    options.stateMachine ?? null,
    options.fit ?? 'contain'
  )
  const sessionId = created.sessionId
  let disposed = false

  const call = (fn: () => void) => {
    if (!disposed) fn()
  }

  return {
    artboardWidth: created.artboardWidth,
    artboardHeight: created.artboardHeight,
    managesOwnFrames: true as const,

    // RiveCanvasSession owns advance + draw. These methods intentionally no-op
    // so RiveProducer remains compatible with JS-driven runtimes on other paths.
    advance(_deltaSeconds: number) {},
    drawInto(_surface: CanvasSurface) {},

    setActive(active) {
      call(() => nativeModule.setActive(sessionId, active))
    },
    setString(path, value) {
      call(() => nativeModule.setString(sessionId, path, value))
    },
    setNumber(path, value) {
      call(() => nativeModule.setNumber(sessionId, path, value))
    },
    setBoolean(path, value) {
      call(() => nativeModule.setBoolean(sessionId, path, value))
    },
    setEnum(path, value) {
      call(() => nativeModule.setEnum(sessionId, path, value))
    },
    setColor(path, value) {
      call(() => nativeModule.setColor(sessionId, path, value))
    },
    fireTrigger(path) {
      call(() => nativeModule.fireTrigger(sessionId, path))
    },
    fireInput(path) {
      call(() => nativeModule.fireTrigger(sessionId, path))
    },
    setInput(path, value) {
      if (typeof value === 'boolean') {
        call(() => nativeModule.setBoolean(sessionId, path, value))
      } else {
        call(() => nativeModule.setNumber(sessionId, path, value))
      }
    },
    dispose() {
      if (disposed) return
      disposed = true
      nativeModule.dispose(sessionId)
    },
  }
}
