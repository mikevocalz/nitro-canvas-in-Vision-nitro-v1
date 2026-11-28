import type {
  CanvasProducer,
  CanvasSurface,
} from 'nitro-canvas-in-Vision'

/**
 * Stand-in CPU producer for environments where WebGPU's AsyncRunner can't
 * pump (VRActivity, where setTimeout never fires so mapAsync never resolves).
 * Renders a procedural rgba8 palette/glow pattern directly into a Uint8Array
 * each frame and pushes it to the surface synchronously — no Promises, no
 * timers. The shader matches the WGSL one in `webgpuDemoProducer.ts` closely
 * enough that flipping back to WebGPU later is visually a no-op.
 */
export class CpuDemoProducer implements CanvasProducer {
  private surface: CanvasSurface | null = null
  private bytes: Uint8Array | null = null
  private width = 0
  private height = 0
  private startedAt = 0

  async attach(surface: CanvasSurface): Promise<void> {
    if (this.surface === surface) return
    this.surface = surface
    this.width = surface.width
    this.height = surface.height
    this.bytes = new Uint8Array(this.width * this.height * 4)
    this.startedAt = Date.now()
    console.log(
      `[CpuDemoProducer] attached: ${this.width}x${this.height} ` +
        `(${this.bytes.byteLength} bytes)`
    )
  }

  renderFrame(): void {
    if (!this.surface || !this.bytes) return
    const w = this.width
    const h = this.height
    const t = (Date.now() - this.startedAt) / 1000
    const buf = this.bytes
    const aspect = w / h
    const cx = 0.5
    const cy = 0.5

    for (let y = 0; y < h; y++) {
      const v = y / (h - 1)
      const dy = (v - cy) * 2
      const rowBase = y * w * 4
      for (let x = 0; x < w; x++) {
        const u = x / (w - 1)
        const dx = (u - cx) * 2 * aspect
        const r = Math.sqrt(dx * dx + dy * dy)
        const a = Math.atan2(dy, dx)
        const wave = Math.sin(8 * r - t * 1.6 + 3 * a)
        const tt = 0.5 + 0.5 * wave
        // palette() from the WGSL shader (matched cosines)
        const pr = 0.1 + 0.85 * Math.cos(6.28318 * (0.3 * tt + 0.0))
        const pg = 0.1 + 0.85 * Math.cos(6.28318 * (0.85 * tt + 0.33))
        const pb = 0.15 + 0.85 * Math.cos(6.28318 * (0.8 * tt + 0.67))
        const glow = Math.exp(-2.5 * r)
        const mul = 0.35 + 0.65 * glow
        const i = rowBase + x * 4
        buf[i] = Math.max(0, Math.min(255, (pr * mul * 255) | 0))
        buf[i + 1] = Math.max(0, Math.min(255, (pg * mul * 255) | 0))
        buf[i + 2] = Math.max(0, Math.min(255, (pb * mul * 255) | 0))
        buf[i + 3] = 255
      }
    }

    this.surface.submitFrame(this.bytes.buffer as ArrayBuffer)
  }

  resize(_width: number, _height: number): void {}
  onPointer(): void {}

  dispose(): void {
    this.surface = null
    this.bytes = null
  }
}

export function createCpuDemoProducer(): CpuDemoProducer {
  return new CpuDemoProducer()
}
