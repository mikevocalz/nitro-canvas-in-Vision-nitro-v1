# M3 — RN-WGPU patch for zero-copy `CanvasSurface → GPUTexture`

Concrete spec for the `react-native-wgpu@0.5.11` patch that closes the
zero-copy loop. With this patch landed, our existing `surface.getAHardwareBufferPointer()`
hands its AHB to Dawn and JS gets back a real `GPUTexture` that aliases
the same memory ViroCore samples.

## Why this patch is small

RN-WGPU 0.5.11 already vendors everything we need on the native side:

- `cpp/webgpu/webgpu.h` declares `WGPUSharedTextureMemory`,
  `WGPUSharedTextureMemoryAHardwareBufferDescriptor`,
  `WGPUSharedTextureMemoryIOSurfaceDescriptor`, and the feature flags.
- `cpp/rnwgpu/api/GPUDevice.h` exposes the underlying `wgpu::Device` via
  `GPUDevice::get()`.
- `cpp/rnwgpu/api/GPUTexture.{h,cpp}` wraps `wgpu::Texture` as a JSI
  `NativeObject<GPUTexture>` with the same JS surface as a regular
  texture (so it works with `commandEncoder.copyTextureToTexture`,
  `beginRenderPass({colorAttachments: [{view: ...}]})`, etc.).
- `cpp/jsi/NativeObject.h` exposes `obj.getNativeState<Derived>(runtime)`
  for round-tripping JSI Objects back to their C++ instances.

What's missing is the **one host function** that calls
`device.ImportSharedTextureMemory()` and wraps the result. That's the
whole patch.

## Patch surface

File: `cpp/rnwgpu/RNWebGPUManager.cpp` — add to `installWebGPUWorkletHelpers()`
(or to whichever `install*` runs at runtime setup, see note below).

```cpp
// __rnwgpu_importAHardwareBuffer(device, descriptor) → GPUTexture
//
// descriptor: {
//   ahb:    number,       // AHardwareBuffer* as uintptr_t (must be a
//                         // pointer obtained from a still-live AHB)
//   width:  number,
//   height: number,
//   format?: string,      // 'rgba8unorm' | 'rgba8unorm-srgb' | 'bgra8unorm'
//   usage?:  number,      // bitmask; defaults to RENDER_ATTACHMENT | TEXTURE_BINDING
//   label?:  string,
// }
//
// The device must have been requested with the
// 'shared-texture-memory-ahardwarebuffer' feature (Dawn name:
// SharedTextureMemoryAHardwareBuffer). Throws otherwise.
auto importAhbFunc = jsi::Function::createFromHostFunction(
    runtime,
    jsi::PropNameID::forUtf8(runtime, "__rnwgpu_importAHardwareBuffer"),
    2,
    [](jsi::Runtime &rt,
       const jsi::Value & /*thisVal*/,
       const jsi::Value *args,
       size_t count) -> jsi::Value {
  if (count < 2 || !args[0].isObject() || !args[1].isObject()) {
    throw jsi::JSError(rt,
        "__rnwgpu_importAHardwareBuffer(device, descriptor) requires two object args");
  }

  // 1. Resolve the GPUDevice JSI Object back to its C++ instance.
  auto deviceObj = args[0].asObject(rt);
  if (!deviceObj.hasNativeState(rt)) {
    throw jsi::JSError(rt,
        "__rnwgpu_importAHardwareBuffer: device is not a WebGPU native object");
  }
  auto rnwgpuDevice = deviceObj.getNativeState<GPUDevice>(rt);
  wgpu::Device device = rnwgpuDevice->get();

  // 2. Parse the descriptor.
  auto desc = args[1].asObject(rt);
  uint64_t ahbAddr = static_cast<uint64_t>(
      desc.getProperty(rt, "ahb").asNumber());
  AHardwareBuffer *ahb = reinterpret_cast<AHardwareBuffer *>(
      static_cast<uintptr_t>(ahbAddr));
  uint32_t width  = static_cast<uint32_t>(
      desc.getProperty(rt, "width").asNumber());
  uint32_t height = static_cast<uint32_t>(
      desc.getProperty(rt, "height").asNumber());

  std::string formatStr = "rgba8unorm-srgb";
  if (desc.hasProperty(rt, "format")) {
    formatStr = desc.getProperty(rt, "format").asString(rt).utf8(rt);
  }
  wgpu::TextureFormat format = parseTextureFormat(formatStr); // helper in RN-WGPU

  wgpu::TextureUsage usage =
      wgpu::TextureUsage::RenderAttachment |
      wgpu::TextureUsage::TextureBinding;
  if (desc.hasProperty(rt, "usage")) {
    usage = static_cast<wgpu::TextureUsage>(
        static_cast<uint32_t>(desc.getProperty(rt, "usage").asNumber()));
  }

  // 3. Import the AHB as a SharedTextureMemory.
  wgpu::SharedTextureMemoryAHardwareBufferDescriptor ahbDesc{};
  ahbDesc.handle      = ahb;
  ahbDesc.useExternalFormat = false; // pin to a Vulkan-known format

  wgpu::SharedTextureMemoryDescriptor sharedDesc{};
  sharedDesc.nextInChain = &ahbDesc;
  sharedDesc.label       = "nitro-canvas-ahb";

  auto memory = device.ImportSharedTextureMemory(&sharedDesc);
  if (!memory) {
    throw jsi::JSError(rt,
        "__rnwgpu_importAHardwareBuffer: ImportSharedTextureMemory returned null. "
        "Was the device requested with the SharedTextureMemoryAHardwareBuffer feature?");
  }

  // 4. Mint a Texture against the imported memory.
  wgpu::TextureDescriptor texDesc{};
  texDesc.size           = {width, height, 1};
  texDesc.format         = format;
  texDesc.usage          = usage;
  texDesc.mipLevelCount  = 1;
  texDesc.sampleCount    = 1;
  texDesc.dimension      = wgpu::TextureDimension::e2D;
  texDesc.label          = "nitro-canvas-imported";

  wgpu::Texture tex = memory.CreateTexture(&texDesc);

  std::string label = "nitro-canvas-imported";
  if (desc.hasProperty(rt, "label")) {
    label = desc.getProperty(rt, "label").asString(rt).utf8(rt);
  }

  // 5. Wrap and return as a JSI GPUTexture.
  // GPUTexture's create() factory hands back the JSI handle. We also stash
  // the SharedTextureMemory on the GPUTexture so it isn't dropped before
  // the texture itself — otherwise Dawn frees the import.
  auto gpuTexture = std::make_shared<GPUTexture>(
      tex, label, async, instance, contextWrapper);
  gpuTexture->_sharedTextureMemory = memory; // see RN-WGPU patch note below

  return GPUTexture::create(rt, gpuTexture);
});

runtime.global().setProperty(rt, "__rnwgpu_importAHardwareBuffer",
                             std::move(importAhbFunc));
```

iOS mirror function `__rnwgpu_importIOSurface(device, descriptor)` with
`descriptor.id: number` (the global `IOSurfaceID` from
`surface.getIOSurfaceID()`) and `wgpu::SharedTextureMemoryIOSurfaceDescriptor`.
Recover the `IOSurfaceRef` inside the host function via `IOSurfaceLookup(id)`.

## Required edits to `cpp/rnwgpu/api/GPUTexture.h`

Add one member to keep the SharedTextureMemory alive for the lifetime of
the texture:

```cpp
// After the existing wgpu::Texture _instance member.
wgpu::SharedTextureMemory _sharedTextureMemory; // empty for normal textures
```

`wgpu::SharedTextureMemory` is a thin ref-counted handle; leaving it
default-constructed for non-imported textures is a no-op.

## JS side, in `lib/typescript/src/main/index.d.ts` (or equivalent .d.ts)

```ts
declare global {
  var __rnwgpu_importAHardwareBuffer: (
    device: GPUDevice,
    descriptor: {
      ahb: number
      width: number
      height: number
      format?: GPUTextureFormat
      usage?: GPUTextureUsageFlags
      label?: string
    }
  ) => GPUTexture
}
```

…and the matching `__rnwgpu_importIOSurface` declaration.

## Where this hooks in our codebase

A new producer in `src/producers/WebGPUZeroCopyProducer.ts`:

```ts
import type { CanvasSurface } from '../specs/CanvasSurface.nitro'
import type { CanvasProducer } from './CanvasProducer'

export interface WebGPUZeroCopyProducerInit {
  /** Provide a device requested with the SharedTextureMemory feature. */
  getDevice(): Promise<GPUDevice>
  setup(args: {
    device: GPUDevice
    target: GPUTexture
    width: number
    height: number
  }): {
    render(encoder: GPUCommandEncoder, view: GPUTextureView): void
    dispose?(): void
  }
}

export class WebGPUZeroCopyProducer implements CanvasProducer {
  private surface: CanvasSurface | null = null
  private device: GPUDevice | null = null
  private target: GPUTexture | null = null
  private rendered: ReturnType<WebGPUZeroCopyProducerInit['setup']> | null = null
  private view: GPUTextureView | null = null

  constructor(private init: WebGPUZeroCopyProducerInit) {}

  async attach(surface: CanvasSurface): Promise<void> {
    if (this.surface === surface) return
    this.device = await this.init.getDevice()
    const ahb = surface.getAHardwareBufferPointer()
    // @ts-expect-error — installed by the RN-WGPU patch
    this.target = globalThis.__rnwgpu_importAHardwareBuffer(this.device, {
      ahb,
      width: surface.width,
      height: surface.height,
      format: 'rgba8unorm',
      usage:
        GPUTextureUsage.RENDER_ATTACHMENT |
        GPUTextureUsage.TEXTURE_BINDING,
      label: `canvas-surface-${surface.id}`,
    })
    this.view = this.target.createView()
    this.rendered = this.init.setup({
      device: this.device,
      target: this.target,
      width: surface.width,
      height: surface.height,
    })
    this.surface = surface
  }

  renderFrame(): void {
    if (!this.surface || !this.device || !this.target || !this.rendered || !this.view) return
    const encoder = this.device.createCommandEncoder()
    this.rendered.render(encoder, this.view)
    this.device.queue.submit([encoder.finish()])
    // SSC v1: signal here. Until the sync layer is plumbed, the consumer
    // tolerates the race (last-good-frame fallback per the contract).
    this.surface.markDirty()
  }

  resize(_w: number, _h: number): void {}
  onPointer(_phase: 'down' | 'move' | 'up', _x: number, _y: number): void {}

  dispose(): void {
    this.rendered?.dispose?.()
    this.target?.destroy?.()
    this.target = null
    this.view = null
    this.device = null
    this.surface = null
    this.rendered = null
  }
}
```

iOS mirror swaps `getAHardwareBufferPointer()` → `getIOSurfaceID()` and
`__rnwgpu_importAHardwareBuffer` → `__rnwgpu_importIOSurface`.

## Build / apply order

1. Land this `react-native-wgpu+0.5.11.patch` via `patch-package`. The
   patch must also bump the AAR build to include the new C++ file if any.
   Nothing in `webgpu.h` changes — we use what's already vendored.
2. Drop the new `WebGPUZeroCopyProducer` into the package's
   `src/producers/`. Wire it into the example's `cloudsProducer.ts` (or a
   `webgpuCloudsProducer.ts`) by translating the FBM into WGSL.
3. Rebuild the example dev client (`npx expo run:android --variant questDebug`).
4. Verify per the SSC v1.1 failure mode: if `__rnwgpu_importAHardwareBuffer`
   throws (no shared-texture-memory feature available, AHB pointer stale,
   etc.) the producer falls back to `WebGPUReadbackProducer`, which works
   today.

## Open items to confirm against RN-WGPU at apply time

- Exact constructor signature of `rnwgpu::GPUTexture` (the call above
  reads `(wgpu::Texture, label, async, instance, contextWrapper)` from
  the v0.5.11 header; check before applying).
- The `parseTextureFormat` helper is in RN-WGPU; confirm symbol path
  (likely under `cpp/rnwgpu/api/descriptors/`).
- Whether `wgpu::SharedTextureMemoryAHardwareBufferDescriptor::useExternalFormat`
  is the right pin for `RGBA8` on Quest's driver. If `true` is required,
  the producer has to swizzle.

These are confirm-on-apply, not architecture-changing.
