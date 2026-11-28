import type { GPUSharedTextureMemory } from 'react-native-webgpu'
import type {
  CanvasProducer,
  CanvasSurface,
} from 'nitro-canvas-in-Vision'

const CLOUDS_WGSL = /* wgsl */ `
struct Uniforms {
  time : f32,
  aspect : f32,
  _pad0 : f32,
  _pad1 : f32,
};

@group(0) @binding(0) var<uniform> u : Uniforms;

struct VsOut {
  @builtin(position) pos : vec4<f32>,
  @location(0) uv : vec2<f32>,
};

@vertex
fn vs(@builtin(vertex_index) vi : u32) -> VsOut {
  var p = array<vec2<f32>, 3>(
    vec2<f32>(-1.0, -1.0),
    vec2<f32>(3.0, -1.0),
    vec2<f32>(-1.0, 3.0),
  );
  var out : VsOut;
  out.pos = vec4<f32>(p[vi], 0.0, 1.0);
  out.uv = p[vi] * 0.5 + vec2<f32>(0.5, 0.5);
  return out;
}

fn hash21(p : vec2<f32>) -> f32 {
  var q = vec3<f32>(p.x, p.y, p.x);
  q = fract(q * vec3<f32>(0.1031, 0.1030, 0.0973));
  q = q + dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}

fn valueNoise(p : vec2<f32>) -> f32 {
  let i = floor(p);
  let f = fract(p);
  let s = f * f * (3.0 - 2.0 * f);
  let a = hash21(i);
  let b = hash21(i + vec2<f32>(1.0, 0.0));
  let c = hash21(i + vec2<f32>(0.0, 1.0));
  let d = hash21(i + vec2<f32>(1.0, 1.0));
  return mix(mix(a, b, s.x), mix(c, d, s.x), s.y) - 0.5;
}

fn fbm(p : vec2<f32>) -> f32 {
  var amp = 0.55;
  var freq = 1.0;
  var sum = 0.0;
  for (var o = 0u; o < 4u; o = o + 1u) {
    sum = sum + amp * valueNoise(p * freq);
    amp = amp * 0.5;
    freq = freq * 2.0;
  }
  return sum;
}

@fragment
fn fs(in : VsOut) -> @location(0) vec4<f32> {
  let v = in.uv.y;
  let sky = mix(
    vec3<f32>(0.96, 0.74, 0.55),
    vec3<f32>(0.34, 0.58, 0.86),
    v
  );
  let world = vec2<f32>(
    (in.uv.x - 0.5) * 6.0 * u.aspect + u.time * 0.04,
    (v - 0.5) * 6.0 + u.time * 0.015
  );
  let n = fbm(world);
  let cloudMask = smoothstep(0.42, 0.78, n + 0.5);
  let cloudShade = 0.92 + 0.08 * smoothstep(0.55, 0.95, n + 0.5);
  let col = mix(
    sky,
    vec3<f32>(cloudShade, cloudShade, cloudShade * 1.04),
    cloudMask
  );
  return vec4<f32>(col, 1.0);
}
`

/**
 * Zero-copy WebGPU producer using react-native-webgpu's public native shared
 * texture API. The CanvasSurface AHardwareBuffer is imported directly into
 * Dawn; no patched host function and no CPU readback are involved.
 *
 * The sample waits for queue completion before making the frame visible to
 * Viro. This is deliberately conservative and correct while the lower-latency
 * native sync-fd slot remains an internal ABI optimization.
 */
export class WebGPUCloudsProducer implements CanvasProducer {
  private surface: CanvasSurface | null = null
  private device: GPUDevice | null = null
  private memory: GPUSharedTextureMemory | null = null
  private target: GPUTexture | null = null
  private view: GPUTextureView | null = null
  private pipeline: GPURenderPipeline | null = null
  private uniformBuffer: GPUBuffer | null = null
  private bindGroup: GPUBindGroup | null = null
  private startedAt = 0
  private frameInFlight = false
  private frameDone: Promise<void> = Promise.resolve()
  private generation = 0

  async attach(surface: CanvasSurface): Promise<void> {
    if (this.surface === surface) return

    const gpu = globalThis.navigator?.gpu
    if (!gpu) {
      throw new Error(
        "[WebGPUCloudsProducer] navigator.gpu unavailable — import 'react-native-webgpu' before creating the producer."
      )
    }

    const adapter = await gpu.requestAdapter()
    if (!adapter) throw new Error('[WebGPUCloudsProducer] no GPU adapter')

    const nativeTextureFeature = 'rnwebgpu/native-texture' as GPUFeatureName
    const device = await adapter.requestDevice({
      requiredFeatures: [nativeTextureFeature],
    })

    const pointer = surface.getAHardwareBufferPointer()
    if (!Number.isSafeInteger(pointer) || pointer <= 0) {
      device.destroy()
      throw new Error(
        `[WebGPUCloudsProducer] invalid AHardwareBuffer pointer: ${pointer}`
      )
    }

    const memory = device.importSharedTextureMemory({
      handle: BigInt(pointer),
      label: `nitro-canvas-${surface.id}`,
    })
    const target = memory.createTexture()

    const module = device.createShaderModule({ code: CLOUDS_WGSL })
    const pipeline = device.createRenderPipeline({
      layout: 'auto',
      vertex: { module, entryPoint: 'vs' },
      fragment: {
        module,
        entryPoint: 'fs',
        targets: [{ format: 'rgba8unorm' }],
      },
      primitive: { topology: 'triangle-list' },
    })
    const uniformBuffer = device.createBuffer({
      size: 16,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    })
    const bindGroup = device.createBindGroup({
      layout: pipeline.getBindGroupLayout(0),
      entries: [{ binding: 0, resource: { buffer: uniformBuffer } }],
    })

    this.surface = surface
    this.device = device
    this.memory = memory
    this.target = target
    this.view = target.createView()
    this.pipeline = pipeline
    this.uniformBuffer = uniformBuffer
    this.bindGroup = bindGroup
    this.startedAt = Date.now()
    this.generation += 1
    console.log(
      `[WebGPUCloudsProducer] native shared surface attached: ${surface.width}x${surface.height}`
    )
  }

  renderFrame(): void {
    if (
      this.frameInFlight ||
      !this.surface ||
      !this.device ||
      !this.memory ||
      !this.target ||
      !this.view ||
      !this.pipeline ||
      !this.uniformBuffer ||
      !this.bindGroup
    ) {
      return
    }

    const surface = this.surface
    const device = this.device
    const memory = this.memory
    const target = this.target
    const generation = this.generation
    this.frameInFlight = true

    try {
      memory.beginAccess(target, false)

      const t = (Date.now() - this.startedAt) / 1000
      const aspect = surface.width / Math.max(surface.height, 1)
      device.queue.writeBuffer(
        this.uniformBuffer,
        0,
        new Float32Array([t, aspect, 0, 0]).buffer
      )

      const encoder = device.createCommandEncoder()
      const pass = encoder.beginRenderPass({
        colorAttachments: [{
          view: this.view,
          loadOp: 'clear',
          storeOp: 'store',
          clearValue: { r: 0, g: 0, b: 0, a: 1 },
        }],
      })
      pass.setPipeline(this.pipeline)
      pass.setBindGroup(0, this.bindGroup)
      pass.draw(3, 1, 0, 0)
      pass.end()

      device.queue.submit([encoder.finish()])
      memory.endAccess(target)

      this.frameDone = device.queue
        .onSubmittedWorkDone()
        .then(() => {
          if (this.surface === surface && this.generation === generation) {
            surface.markDirty()
          }
        })
        .catch((error) => {
          console.warn('[WebGPUCloudsProducer] frame completion failed', error)
        })
        .finally(() => {
          if (this.generation === generation) {
            this.frameInFlight = false
          }
        })
    } catch (error) {
      this.frameInFlight = false
      console.warn('[WebGPUCloudsProducer] render failed', error)
    }
  }

  waitForFrame(): Promise<void> {
    return this.frameDone
  }

  resize(_w: number, _h: number): void {}

  onPointer(_p: 'down' | 'move' | 'up', _x: number, _y: number): void {}

  dispose(): void {
    this.generation += 1
    this.frameInFlight = false
    this.target?.destroy?.()
    this.uniformBuffer?.destroy?.()
    this.device?.destroy?.()
    this.surface = null
    this.device = null
    this.memory = null
    this.target = null
    this.view = null
    this.pipeline = null
    this.uniformBuffer = null
    this.bindGroup = null
    this.frameDone = Promise.resolve()
  }
}

export function createWebGPUCloudsProducer(): WebGPUCloudsProducer {
  return new WebGPUCloudsProducer()
}
