import type { CanvasSurface } from '../specs/CanvasSurface.nitro'
import type { CanvasProducer } from './CanvasProducer'

/**
 * Minimal protocol the Rive runtime instance must expose.
 *
 * Native Android sessions (Rive 11 deferred renderer) own their frame clock and
 * never need the JS producer to advance/draw them. The legacy/custom runtime
 * contract remains available for Apple/custom producers.
 */
export interface RiveRuntime {
  readonly managesOwnFrames?: boolean
  readonly artboardWidth?: number
  readonly artboardHeight?: number
  advance(deltaSeconds: number): void
  pointerDown?(x: number, y: number): void
  pointerMove?(x: number, y: number): void
  pointerUp?(x: number, y: number): void
  fireInput?(name: string): void
  setInput?(name: string, value: number | boolean): void
  setString?(path: string, value: string): void
  setNumber?(path: string, value: number): void
  setBoolean?(path: string, value: boolean): void
  setEnum?(path: string, value: string): void
  setColor?(path: string, value: number): void
  fireTrigger?(path: string): void
  setActive?(active: boolean): void
  /** Called by JS-driven runtimes after advance(). Native deferred sessions no-op. */
  drawInto(surface: CanvasSurface): void
  dispose?(): void
}

export interface RiveProducerInit {
  createRuntime(surface: CanvasSurface): Promise<RiveRuntime>
}

export class RiveProducer implements CanvasProducer {
  private surface: CanvasSurface | null = null
  private rive: RiveRuntime | null = null
  private lastTickAt = 0

  constructor(private init: RiveProducerInit) {}

  get runtime(): RiveRuntime | null {
    return this.rive
  }

  get managesOwnFrames(): boolean {
    return this.rive?.managesOwnFrames === true
  }

  async attach(surface: CanvasSurface): Promise<void> {
    if (this.surface === surface) return
    this.rive = await this.init.createRuntime(surface)
    this.surface = surface
    this.lastTickAt = Date.now()
  }

  renderFrame(): void {
    if (!this.surface || !this.rive || this.managesOwnFrames) return
    const now = Date.now()
    const dt = (now - this.lastTickAt) / 1000
    this.lastTickAt = now
    this.rive.advance(dt)
    this.rive.drawInto(this.surface)
    this.surface.markDirty()
  }

  resize(_width: number, _height: number): void {}

  onPointer(phase: 'down' | 'move' | 'up', x: number, y: number): void {
    if (!this.rive) return
    if (phase === 'down') this.rive.pointerDown?.(x, y)
    else if (phase === 'move') this.rive.pointerMove?.(x, y)
    else this.rive.pointerUp?.(x, y)
  }

  setActive(active: boolean): void {
    this.rive?.setActive?.(active)
  }

  fireTrigger(name: string): void {
    this.rive?.fireTrigger?.(name)
    this.rive?.fireInput?.(name)
  }

  setInput(name: string, value: number | boolean): void {
    this.rive?.setInput?.(name, value)
    if (typeof value === 'boolean') this.rive?.setBoolean?.(name, value)
    else this.rive?.setNumber?.(name, value)
  }

  setString(path: string, value: string): void {
    this.rive?.setString?.(path, value)
  }

  setNumber(path: string, value: number): void {
    this.rive?.setNumber?.(path, value)
  }

  setBoolean(path: string, value: boolean): void {
    this.rive?.setBoolean?.(path, value)
  }

  setEnum(path: string, value: string): void {
    this.rive?.setEnum?.(path, value)
  }

  setColor(path: string, value: number): void {
    this.rive?.setColor?.(path, value)
  }

  dispose(): void {
    this.rive?.dispose?.()
    this.rive = null
    this.surface = null
  }
}
