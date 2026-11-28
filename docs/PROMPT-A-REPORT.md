# Prompt A — gap report (live clouds on the ceiling)

Sweep of the actual repo state against the working spec. Every claim
references a file, symbol, or version. Things I can't pin are marked
**UNVERIFIED** with the check needed.

## 1. Inventory — what's installed

| Package                       | Required | Installed                         | File                                                                                       |
| ----------------------------- | -------- | --------------------------------- | ------------------------------------------------------------------------------------------ |
| `@reactvision/react-viro`     | 2.55.0   | **2.55.0** ✓                      | `example-app/node_modules/@reactvision/react-viro/package.json`                            |
| `react-native-webgpu`         | current  | **`react-native-wgpu` 0.5.11**    | `example-app/node_modules/react-native-wgpu/package.json` — **stale package name + version** |
| `@shopify/react-native-skia`  | resolved | **absent**                        | no `@shopify/` dir in `node_modules`                                                       |
| `typegpu`                     | required | **absent**                        | not in `example-app/node_modules`                                                          |
| `unplugin-typegpu`            | required | **absent**                        | not in `example-app/node_modules`                                                          |
| `@webgpu/types`               | required | present (workspace + example-app) | `package.json` devDep                                                                      |

Existing patches in the family:

- `~/expo-pico/patches/virocore/virocore-v2.55.0-nitro-canvas.patch` — applied
  to `~/virocore` working copy and extended in this session.
- `~/expo-pico/patches/virocore/VROSceneRendererOpenXR.pico-compat.{diff,patch}` —
  Pico-specific, orthogonal.
- React Viro Java patch — **NOT in `expo-pico/patches/`**. Lives directly in
  `~/viro/android/viro_bridge/src/main/java/.../MaterialManager.java` (this
  session). Needs to be turned into a `patch-package` diff against
  `@reactvision/react-viro@2.55.0`.

## 2. GPU device / context boundary, per renderer

| Renderer            | iOS backend                                  | Android backend                                                                | Exposes native handle?                                                |
| ------------------- | -------------------------------------------- | ------------------------------------------------------------------------------ | --------------------------------------------------------------------- |
| **ViroCore 2.55.0** | OpenGL ES (`VRODriverOpenGLiOS`) via `CVOpenGLESTextureCache` — *Metal driver exists only on visionOS* | OpenGL ES (`VRODriverOpenGLAndroid`) via EGL | No public API. We exposed one this session — `VROMaterial::setExternalSurfaceTexture` (`~/virocore/ViroRenderer/VROMaterial.cpp:518`) + `VROExternalSurfaceTextureRegistry`.            |
| **react-native-wgpu** 0.5.11 | Dawn → Metal                       | Dawn → Vulkan                                                                  | No JS-side handle. Dawn `SharedTextureMemory` (`rnwebgpu/shared-texture-memory` feature) is C++ only per the project's own writeup ([DEV.to](https://dev.to/kbrandwijk/zero-copy-gpu-compute-on-camera-frames-in-react-native-what-actually-worked-512j)). **Patch required to expose the native device/queue to JS or to a sibling native module.** |
| **Skia**            | n/a (absent)                                 | n/a (absent)                                                                   | n/a                                                                   |

**Sharing today: none.** All three are separate device/context worlds.

## 3. Skia's role — **dropped**

Skia is not installed. Adding it for this path is harmful:

- Producer is **TypeGPU** (a WebGPU toolkit). Routing through Skia means
  WebGPU → readback → SkImage → AHB, which loses zero-copy.
- Skia's native `SkImage::MakeFromAHardwareBuffer` is a *consumer* of an
  AHB, which our ViroCore consumer already does. Skia in the middle just
  adds another renderer.
- Skia's WebGPU backend (Graphite) is iOS/Android-incomplete on the RN
  Skia release line; AHB-backed `SkSurface` on Android requires its
  Vulkan backend.

**Decision: drop Skia from this path. Producer = WebGPU/TypeGPU; consumer = patched ViroCore. Skia not needed.**

## 4. End-to-end data path — hop-by-hop classification

Target: `TypeGPU shader → WebGPU GPUTexture → shared GPU texture → ViroCore samples on ceiling quad → XR compositor.`

| Hop                                                              | Status            | Owner             | Sync waiter   | Notes                                                                                                                                                                                                  |
| ---------------------------------------------------------------- | ----------------- | ------------------ | ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1. TypeGPU shader compiles                                       | needs setup       | producer           | n/a           | TypeGPU + babel plugin not installed (§1).                                                                                                                                                              |
| 2. WebGPU device runs the shader                                 | works today       | producer           | n/a           | `navigator.gpu` polyfill via `import 'react-native-wgpu'` confirmed (this session).                                                                                                                     |
| 3. WebGPU writes into a **shared** texture                       | **NEEDS PATCH**   | producer           | producer pre-frame | RN-WGPU does not expose Dawn `SharedTextureMemory` to JS. Patch RN-WGPU to call `device.ImportSharedTextureMemory()` and return a JS-side `GPUTexture` wrapping the AHB / IOSurface. Until then the only path is CPU readback, which violates the spec.            |
| 4. Producer signals SSC value N                                  | **NOT IMPLEMENTED** | producer         | n/a           | No sync primitive in either codebase today. See §6.                                                                                                                                                     |
| 5. Texture handle crosses the boundary                           | works on Android  | producer           | n/a           | Today: `HardwareBuffer` (`HybridCanvasSurface.kt`) → JNI `nSubmitFrameAHB` → `CIVSubmitFrame` → registry payload. Symmetric path for IOSurface on iOS (`HybridCanvasSurface.swift:publishCurrentHandle`). |
| 6. ViroCore receives handle                                      | works today       | consumer            | n/a           | `nitro_canvas_lookup_v2` exported (`cpp/CanvasInViroCore.cpp`), `VROExternalSurfaceTextureRegistry` resolves it via `dlsym`.                                                                                |
| 7. ViroCore samples external texture in material                 | **fix in flight** | consumer            | consumer pre-bind | Android consumer just shipped — `VROExternalSurfaceTextureImpl::importHandle` is now unguarded (`#if __ANDROID_API__ >= 26` removed) and `viroreact` `minSdkVersion` bumped to 26. **Not yet verified on device** (Quest dropped off adb). iOS path is **still GLES via `CVOpenGLESTextureCache`** — not Metal, can't accept `MTLSharedTextureHandle`. |
| 8. ViroCore composites into XR projection layer                  | works today       | consumer            | n/a           | Verified by `xrEndFrame: state=5 shouldRender=1`.                                                                                                                                                       |

**Hops missing for the spec-compliant zero-copy path:**

- 3: RN-WGPU patch to expose `SharedTextureMemory` import.
- 4: producer-side SSC.
- 7 (iOS): replace `CVOpenGLESTextureCache` impl with `IOSurface → MTLDevice.makeTexture(descriptor:iosurface:plane:)` — and that requires a Metal-backed `VRODriver` on the consumer side, which **stock ViroCore on iOS does not have** (only visionOS).

## 5. Broken / missing contracts

**Type & boundary**

- React Viro material types in JS don't know about `{ canvasSource: id }`. The
  Material patch in `~/viro/.../MaterialManager.java` is real, but the JS-side
  `ViroMaterial` type from `@reactvision/react-viro` still rejects unknown
  shapes — the example app currently `as unknown as ViroMaterial` casts.
  **Add a `.d.ts` augmentation** so `diffuseTexture: { canvasSource: number }`
  is a first-class option, or feed the JS shape through `canvasSource()`'s
  return type (`CanvasSource`). Today `canvasSource()` returns
  `{ canvasSource: number }` but `ViroMaterial.diffuseTexture` is typed as
  `string | { uri: string } | number`, so the union has no `CanvasSource` arm.

**Build**

- `react-native-wgpu` is installed as the **old package name** at 0.5.11.
  Spec says current name is `react-native-webgpu`. Need to confirm: at the
  time of this report, npm still resolves both? If yes, no action; if only
  the new name is live, the SDK upgrade is its own task. **UNVERIFIED** —
  check `npm view react-native-webgpu version` and
  `npm view react-native-wgpu deprecated`.
- `unplugin-typegpu` not configured in `example-app/babel.config.js`. Adding
  TypeGPU requires this; without it shaders won't transform.
- App is prebuilt (the `example-app/android` folder is present from prior
  `expo run:android`). Good — WebGPU + ViroCore both require prebuild.
- Library `android/build.gradle` no longer applies `com.facebook.react`
  (this session). Re-applying it will re-introduce the dex-merge collision
  with `react-native-wgpu`'s `WebGPUViewManagerDelegate`. **Don't.**

**Sync**

- Neither side implements SSC. See §6.

**Existing-patch conflicts**

- The `virocore-v2.55.0-nitro-canvas` patch only added the C++
  `VROExternalSurfaceTexture` class. Everything else added in this
  session (registry, JNI bridge in Material_JNI.cpp, MaterialManager.java
  hook, refreshAll hook in `VROSceneRendererOpenXR.cpp`, the `surface_texture`
  shader modifier, `setExternalSurfaceTexture()`, the C ABI export
  `nitro_canvas_lookup_v2`) **needs to be rolled into a new unified diff**
  before it can be reapplied to a fresh ViroCore checkout. Right now those
  changes live only in `~/virocore` and `~/viro`.

## 6. SSC v1 — reconciled against the actual code

Conflict resolved: **SSC v1 says "Vulkan timeline semaphore" on Android, but
ViroCore on Android is GLES, not Vulkan.** A Vulkan-only sync primitive on
the consumer side is unimplementable without rewriting ViroCore against
Vulkan. The patch below keeps SSC v1's *protocol* exactly and only swaps
the concrete primitive name on the Android consumer.

```
SSC v1.1 PATCH (Android consumer only)
======================================
- Sync primitive (Android):
    Producer:  Vulkan timeline VkSemaphore (Dawn / TypeGPU). Export to a
               sync FD via VK_KHR_external_semaphore_fd (binary semaphore
               + opaque-fd, or timeline + sync-fd if timeline-FD is
               exportable on the target driver — confirm on Quest).
    Consumer:  Import the FD as an EGLSyncKHR via EGL_KHR_native_fence_sync,
               then glWaitSync before sampling.
- Everything else in SSC v1 stays as written (per-frame N, double-buffer,
  release value, handle passing through the existing Nitro bridge, ownership
  on the producer, last-good-frame on timeout).
- iOS path: SSC v1 MTLSharedEvent unchanged in spec, but blocked until
  ViroCore on iOS has a Metal driver. Document and defer.
```

Practical consequence for the build order: **the Android sync layer is
EGL-side on the consumer, Vulkan-side on the producer, glued by a sync FD.**
Hide this asymmetry behind one method (`Surface.setSync(fd: number)`) so
the JS doesn't see it.

## 7. Prioritized report

### Confirmed working

- ViroCore consumer registry + JNI bridge + shader modifier injection +
  refreshAll hook + `dlsym` symbol resolution.
- `surface.submitFrame(ArrayBuffer)` Android (lock AHB / memcpy / unlock /
  publish handle) and iOS (lock IOSurface / swizzle RGBA → BGRA / publish).
- `ViroXRSceneNavigator` actually launches the immersive VRActivity on
  Quest (the `ViroVRSceneNavigator`-inline trap is fixed).
- `passthroughEnabled` prop maps to `XR_FB_passthrough` (confirmed via
  `XR_FB_passthrough initialised` logcat). Clear color now flips to
  transparent when enabled (this session).

### Needs patch (file → symbol → change)

1. **Sibling C++ module that links against RN-WGPU's headers + Dawn.**
   RN-WGPU 0.5.11 *does* vendor Dawn's full `webgpu.h` with `WGPUSharedTextureMemory` + `WGPUSharedTextureMemoryAHardwareBufferDescriptor` + `WGPUSharedTextureMemoryIOSurfaceDescriptor`, and its own C++ wrapper `rnwgpu::GPUDevice` exposes the underlying `wgpu::Device` via `GPUDevice::get()` (`cpp/rnwgpu/api/GPUDevice.h`). It does **not** wrap `ImportSharedTextureMemory` — but we don't need it to: we can write the bridge ourselves in a sibling C++ module that depends on the same headers. Concretely:
     - From JS, hand the existing `GPUDevice` instance to a new Nitro method `importCanvasSurface(device, surface) → GPUTexture`.
     - In C++, downcast the JSI object to `rnwgpu::GPUDevice*`, call `.get()` for the `wgpu::Device`.
     - Build a `WGPUSharedTextureMemoryAHardwareBufferDescriptor` from the AHB pointer in `CanvasInViroCore::lookup()`.
     - Call `device.ImportSharedTextureMemory(desc).CreateTexture(...)` → wrap as a `rnwgpu::GPUTexture` and return it.
   No RN-WGPU patch required — strictly an additive native module. **Highest-priority work item for M3.**
2. **`~/virocore/ios/ViroKit/VROExternalSurfaceTextureImpl.mm`** → swap
   `CVOpenGLESTextureCache` for `MTLDevice.makeTexture(descriptor:iosurface:plane:)`. Prerequisite: stock ViroCore needs a Metal-backed
   `VRODriver` on iOS (only visionOS today). **Treat as a follow-up patch, not
   a hop in the Android-first build.**
3. **`@reactvision/react-viro` JS types** → augment so
   `ViroMaterial.diffuseTexture | emissive` accepts `CanvasSource`. Drop the
   `as unknown as ViroMaterial` cast in the example app.
4. **`~/virocore` + `~/viro`** → consolidate this session's changes into a
   unified diff named `virocore-v2.55.0-nitro-canvas-external-texture-v2.patch`
   (and a separate `@reactvision-react-viro+2.55.0.patch` via patch-package).
   Today the patches exist only as in-place edits.
5. **`~/virocore/android/sharedCode/src/main/cpp/VROSceneRendererOpenXR.cpp`**
   → before `refreshAll`, accept a sync FD via the registry and call
   `eglCreateSync(EGL_NATIVE_FENCE_ANDROID_KHR, { EGL_SYNC_NATIVE_FENCE_FD_KHR, fd })`
   + `glWaitSync`. **Implements SSC v1.1 consumer side.**
6. **`example-app/babel.config.js`** → add `unplugin-typegpu`. Required for
   the shader to compile.

### Impossible without native work

- iOS path. Stock ViroCore on iOS has no Metal driver. Either land a Metal
  driver (large) or accept iOS lag. **Recommend: Android-first; iOS is a
  follow-up workstream.**

### Locked sync contract

§6 above. **SSC v1 stays canon; v1.1 patch covers ViroCore's GLES reality on
Android. The protocol does not change.**

### Other missing contracts to define

- JS-side type for `CanvasSource` as a `ViroMaterial` texture (§5).
- Convention for **what the consumer renders when no good frame ever
  arrives** — SSC says last-good, but until a frame lands there's no
  last-good. Current code falls back to whatever color the underlying
  `VROMaterial` has set; explicitly document that as the no-frame fallback.

### Recommended build order — reconciled

Three milestones, each independently verifiable.

1. **M1 — consumer alone, no sync, CPU-fill test pattern.**
   Land what we already have. CpuDemoProducer / CloudsProducer fills the AHB
   via `submitFrame`, ViroCore samples it. No sync (CPU write is synchronous
   so no tearing). Verifies hop 7 (Android) end-to-end. **In progress;
   pending Quest reconnect.**
2. **M2 — consumer SSC v1.1 wait, still CPU producer.**
   Add EGL sync-FD wait on the consumer; producer side calls
   `eglCreateSync` after the AHB unlock and exports the FD. Proves the
   producer side of the sync handshake works even without a GPU producer.
3. **M3 — WebGPU/TypeGPU producer.**
   Patch `react-native-wgpu` to expose `SharedTextureMemory`. Producer
   imports the AHB as a `GPUTexture`, renders the TypeGPU clouds shader,
   signals via the Vulkan timeline semaphore → sync FD. Consumer is
   unchanged from M2.

### Highest-risk item to prove first

The RN-WGPU `SharedTextureMemory` exposure (hop 3). If we can't reach Dawn's
import API from JS or from a sibling native module, the entire spec collapses
to a CPU-readback path. Prove this with a tiny throwaway: get a
`GPUTexture` whose backing is the same AHB our `CanvasSurface` allocated, fill
it with `clearColor`, see it on the ceiling. **Until that proof exists, M3 is
unbacked.**
