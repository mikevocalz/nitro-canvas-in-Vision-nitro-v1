import {
  WebGPUReadbackProducer,
  type WebGPUReadbackProducerInit,
  type WebGPUReadbackSetup,
} from 'nitro-canvas-in-Vision'

const SHADER = /* wgsl */ `
struct Uniforms { time : f32, aspect : f32, _pad0 : f32, _pad1 : f32 }
@group(0) @binding(0) var<uniform> u : Uniforms;

struct VsOut {
  @builtin(position) pos : vec4<f32>,
  @location(0) uv : vec2<f32>,
}

@vertex
fn vs(@builtin(vertex_index) vi : u32) -> VsOut {
  // Fullscreen triangle.
  var p = array<vec2<f32>, 3>(
    vec2<f32>(-1.0, -1.0),
    vec2<f32>( 3.0, -1.0),
    vec2<f32>(-1.0,  3.0),
  );
  var out : VsOut;
  out.pos = vec4<f32>(p[vi], 0.0, 1.0);
  out.uv  = p[vi] * 0.5 + vec2<f32>(0.5, 0.5);
  return out;
}

fn palette(t : f32) -> vec3<f32> {
  let a = vec3<f32>(0.10, 0.10, 0.15);
  let b = vec3<f32>(0.85, 0.30, 0.60);
  let c = vec3<f32>(0.30, 0.85, 0.80);
  let d = vec3<f32>(0.00, 0.33, 0.67);
  return a + b * cos(6.28318 * (c * t + d));
}

@fragment
fn fs(in : VsOut) -> @location(0) vec4<f32> {
  var p = in.uv * 2.0 - vec2<f32>(1.0, 1.0);
  p.x = p.x * u.aspect;
  let r = length(p);
  let a = atan2(p.y, p.x);
  let v = sin(8.0 * r - u.time * 1.6 + 3.0 * a);
  let glow = exp(-2.5 * r);
  let col = palette(0.5 + 0.5 * v) * (0.35 + 0.65 * glow);
  return vec4<f32>(col, 1.0);
}
`

export function createWebGPUDemoProducer(): WebGPUReadbackProducer {
  let cachedDevice: GPUDevice | null = null

  const getDevice = async (): Promise<GPUDevice> => {
    if (cachedDevice) return cachedDevice
    const gpu = (globalThis as { navigator?: { gpu?: GPU } }).navigator?.gpu
    if (!gpu) {
      throw new Error(
        'navigator.gpu is unavailable — make sure react-native-wgpu is installed and the dev client was rebuilt.'
      )
    }
    const adapter = await gpu.requestAdapter()
    if (!adapter) throw new Error('No WebGPU adapter available.')
    cachedDevice = await adapter.requestDevice()
    return cachedDevice
  }

  const init: WebGPUReadbackProducerInit = {
    getDevice,
    setup: ({ device, width, height }): WebGPUReadbackSetup => {
      const module = device.createShaderModule({ code: SHADER })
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
      const aspect = width / Math.max(height, 1)
      const startedAt = performance.now()
      const uniforms = new Float32Array(4)

      return {
        render(encoder, view) {
          uniforms[0] = (performance.now() - startedAt) / 1000
          uniforms[1] = aspect
          device.queue.writeBuffer(uniformBuffer, 0, uniforms.buffer)
          const pass = encoder.beginRenderPass({
            colorAttachments: [
              {
                view,
                loadOp: 'clear',
                storeOp: 'store',
                clearValue: { r: 0, g: 0, b: 0, a: 1 },
              },
            ],
          })
          pass.setPipeline(pipeline)
          pass.setBindGroup(0, bindGroup)
          pass.draw(3, 1, 0, 0)
          pass.end()
        },
        dispose() {
          uniformBuffer.destroy()
        },
      }
    },
  }

  return new WebGPUReadbackProducer(init)
}
