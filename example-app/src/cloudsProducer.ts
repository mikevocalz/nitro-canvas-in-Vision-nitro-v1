import type {
  CanvasProducer,
  CanvasSurface,
} from 'nitro-canvas-in-Vision'

/**
 * Procedural sky-with-clouds producer driven from JS.
 *
 * Tradeoffs are deliberate:
 * - 4-octave value noise (not Perlin/Worley) — cheap enough to run in pure
 *   JS at 512×256 without blocking the loop while we wait on the proper
 *   zero-copy WebGPU path.
 * - Single sky/horizon gradient + a single cloud layer composited on top,
 *   so the per-pixel work stays tight. Cloud density biased so we get
 *   bright fluffy fronts against a cool blue sky.
 * - Time + wind offset baked into the noise sample so the layer drifts
 *   slowly toward the user without re-allocating anything per frame.
 *
 * Drop-in for `CpuDemoProducer`. Same `CanvasProducer` shape, so swapping
 * back to a WebGPU producer later is just `useMemo` substitution.
 */
export class CloudsProducer implements CanvasProducer {
  private surface: CanvasSurface | null = null
  private bytes: Uint8Array | null = null
  private width = 0
  private height = 0
  private startedAt = 0
  private hashTable: Uint8Array | null = null

  async attach(surface: CanvasSurface): Promise<void> {
    if (this.surface === surface) return
    this.surface = surface
    this.width = surface.width
    this.height = surface.height
    this.bytes = new Uint8Array(this.width * this.height * 4)
    this.startedAt = Date.now()
    this.hashTable = buildHashTable()
    console.log(
      `[CloudsProducer] attached: ${this.width}x${this.height}`
    )
  }

  renderFrame(): void {
    if (!this.surface || !this.bytes || !this.hashTable) return

    const w = this.width
    const h = this.height
    const buf = this.bytes
    const hash = this.hashTable
    const t = (Date.now() - this.startedAt) / 1000

    // Drift the cloud layer slowly so motion reads as wind, not strobing.
    const driftU = t * 0.04
    const driftV = t * 0.015

    for (let y = 0; y < h; y++) {
      const v = y / (h - 1)
      // Sky gradient: warm horizon → cool zenith. Quad on the ceiling
      // means y=0 is the far horizon for the viewer, y=1 is overhead.
      const skyR = lerp(0.96, 0.34, v)
      const skyG = lerp(0.74, 0.58, v)
      const skyB = lerp(0.55, 0.86, v)
      const rowBase = y * w * 4

      // World-space scale per row. Pull the v axis slightly toward the
      // horizon so distant clouds compress into a perspective band.
      const vWorld = (v - 0.5) * 6.0 + driftV

      for (let x = 0; x < w; x++) {
        const u = x / (w - 1)
        const uWorld = (u - 0.5) * 6.0 + driftU

        // 4-octave value noise. Each octave doubles frequency and halves
        // amplitude — that's the FBM hump that reads as cloud detail.
        let amp = 0.55
        let freq = 1.0
        let n = 0
        for (let o = 0; o < 4; o++) {
          n += amp * valueNoise(uWorld * freq, vWorld * freq, hash)
          amp *= 0.5
          freq *= 2.0
        }
        // Soft cutoff so we get fluffy edges, not a solid overcast.
        const cloudMask = smoothstep(0.42, 0.78, n + 0.5)
        const cloudShade = 0.92 + 0.08 * smoothstep(0.55, 0.95, n + 0.5)

        // Compositing: blend cloud-white over sky by cloudMask.
        const r = lerp(skyR, cloudShade, cloudMask)
        const g = lerp(skyG, cloudShade, cloudMask)
        const b = lerp(skyB, cloudShade * 1.04, cloudMask)

        const i = rowBase + x * 4
        buf[i] = (clamp01(r) * 255) | 0
        buf[i + 1] = (clamp01(g) * 255) | 0
        buf[i + 2] = (clamp01(b) * 255) | 0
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
    this.hashTable = null
  }
}

export function createCloudsProducer(): CloudsProducer {
  return new CloudsProducer()
}

// ── helpers ─────────────────────────────────────────────────────────────

const HASH_SIZE = 256
const HASH_MASK = HASH_SIZE - 1

function buildHashTable(): Uint8Array {
  // Deterministic permutation, doubled so we can index without modulo wraps
  // in the inner loop.
  const table = new Uint8Array(HASH_SIZE * 2)
  const perm = new Uint8Array(HASH_SIZE)
  for (let i = 0; i < HASH_SIZE; i++) perm[i] = i
  // Stable seed so the cloud layout is identical between sessions.
  let seed = 0xa3b5c1
  for (let i = HASH_SIZE - 1; i > 0; i--) {
    seed = (seed * 1664525 + 1013904223) >>> 0
    const j = seed % (i + 1)
    const tmp = perm[i]!
    perm[i] = perm[j]!
    perm[j] = tmp
  }
  for (let i = 0; i < HASH_SIZE; i++) {
    table[i] = perm[i]!
    table[i + HASH_SIZE] = perm[i]!
  }
  return table
}

function hash2(ix: number, iy: number, hash: Uint8Array): number {
  return hash[((hash[ix & HASH_MASK] ?? 0) + iy) & HASH_MASK] ?? 0
}

function valueNoise(x: number, y: number, hash: Uint8Array): number {
  const ix = Math.floor(x)
  const iy = Math.floor(y)
  const fx = x - ix
  const fy = y - iy
  // Smoothstep blending across the cell.
  const ux = fx * fx * (3 - 2 * fx)
  const uy = fy * fy * (3 - 2 * fy)
  const a = hash2(ix, iy, hash) / 255
  const b = hash2(ix + 1, iy, hash) / 255
  const c = hash2(ix, iy + 1, hash) / 255
  const d = hash2(ix + 1, iy + 1, hash) / 255
  const ab = a + (b - a) * ux
  const cd = c + (d - c) * ux
  return (ab + (cd - ab) * uy) - 0.5
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)))
  return t * t * (3 - 2 * t)
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t
}

function clamp01(x: number): number {
  return x < 0 ? 0 : x > 1 ? 1 : x
}
