# Premier session — what landed and what's next

Single page. Every claim links to a commit (`git show <hash>` works
relative to repo root).

## What now exists in the tree

### M1 — visible CPU clouds on a world-locked ceiling quad ([`ece94f4`](#))

- `example-app/src/cloudsProducer.ts` — 4-octave value-noise FBM with a
  horizon→zenith palette + wind drift. Pure JS, 512×256, dimensioned
  so the FBM loop holds frame rate.
- `example-app/src/CanvasInViroQuestScene.tsx` — quad at
  `[0, 3.0, 0]`, `rotation [90, 0, 0]`, `8m × 8m`. Debug text + framed
  panel chrome stripped.
- Loop is `await Promise.resolve()` because VRActivity's
  TimerManager isn't Choreographer-driven (RAF / `setInterval` both
  inert there — Hermes microtasks are the only thing that ticks).
- `src/producers/WebGPUReadbackProducer.ts` gains `renderFrameAwait()`
  so a future producer can self-throttle on `mapAsync` without pegging
  the JS thread.

### M3 — zero-copy `AHardwareBuffer → GPUTexture` producer side ([`b53de95`](#), [`9e6fc44`](#), [`a7120a7`](#))

- `src/specs/CanvasSurface.nitro.ts` — adds
  `getAHardwareBufferPointer(): number` (Android AHB* as uintptr_t Double)
  and `getIOSurfaceID(): number` (iOS IOSurfaceID for IOSurfaceLookup).
- `android/src/main/cpp/JCanvasInViroBridge.cpp` —
  `Java_..._nGetAHBPointer(jobject)` → `AHardwareBuffer_fromHardwareBuffer`
  → `reinterpret_cast<jlong>`.
- `ios/HybridCanvasSurface.swift` —
  `getIOSurfaceID()` → `IOSurfaceGetID(liveIOSurface)`. AHB pointer call
  throws (Android-only).
- `example-app/patches/react-native-wgpu+0.5.11.patch` — installs
  `__rnwgpu_importAHardwareBuffer(device, descriptor) → GPUTexture`
  as a JSI global on Android. Downcasts the JSI GPUDevice via
  `getNativeState<GPUDevice>(rt)`, pulls `wgpu::Device` through
  `GPUDevice::get()`, calls `ImportSharedTextureMemory()`, parks the
  resulting `wgpu::SharedTextureMemory` on a new public member of
  `GPUTexture` so Dawn doesn't drop the import.
- `example-app/scripts/postinstall.sh` runs `npx patch-package` after
  the React Viro `MaterialManager.java` copy, so `npm install` lands
  both halves in one shot.
- `example-app/src/webgpuCloudsProducer.ts` — WGSL port of the FBM
  shader, requests
  `'shared-texture-memory-ahardwarebuffer'` at device creation, imports
  the AHB, renders to it, submits, marks dirty. **No CPU readback.**
- `example-app/src/CanvasInViroQuestScene.tsx` — wraps both producers
  in a `FallbackProducer` class that tries the GPU path and falls back
  to the CPU FBM on any attach failure (no adapter, missing feature,
  unpatched RN-WGPU, etc.). Matches the SSC v1.1 failure clause.

### M2 — sync FD plumbing

**Not built this session.** The SSC v1 spec → v1.1 reconciliation in
`docs/PROMPT-A-REPORT.md` swaps Vulkan timeline semaphore on the
Android consumer for `EGL_KHR_native_fence_sync` because ViroCore on
Android is GLES, not Vulkan. Producer (Vulkan side) signals a
timeline `VkSemaphore`, exports a sync FD, hands the FD over the
existing Nitro bridge; consumer imports as `EGLSyncKHR` and
`glWaitSync` before sampling. Current code has no sync — for the CPU
producer that's fine (memcpy is synchronous); for the GPU producer
it's the documented tearing risk.

## Verified on Quest 3S (M1 only)

`xrEndFrame: state=5 shouldRender=1` is hit; the ViroCore patch chain
binds the AHB-backed `VROExternalSurfaceTexture` and samples it via the
shader modifier. Last in-headset verification was the panel-style quad
showing the WGSL palette — the ceiling repositioning + the M3 zero-copy
path have not been visually confirmed because the device dropped off
adb mid-session.

## Build verification (no device)

- ViroCore AAR rebuilds clean from `~/virocore/android`
  (`viroreact:assembleRelease`).
- React Viro `viro_bridge` AAR rebuilds clean from `~/viro/android`
  (`viro_bridge:assembleRelease`).
- `react-native-wgpu+0.5.11.patch` applies clean via `npx patch-package`
  and the patched RN-WGPU compiles for `arm64-v8a`.
- Example app `app:assembleQuestDebug` builds clean with the whole
  stack in place.

## Open patches that live as in-place edits, not yet rolled into diffs

- `~/virocore/` — Android `VROExternalSurfaceTexture` + impl,
  `VROExternalSurfaceTextureRegistry`, `VROMaterial::setExternalSurfaceTexture`,
  shader-modifier wiring, `Material_JNI.cpp` host function,
  `VROSceneRendererOpenXR` per-frame refresh, `__ANDROID_API__ >= 26`
  guard removed, `minSdkVersion` bumped to 26. Should be one
  `virocore-v2.55.0-nitro-canvas-external-texture-v2.patch`.
- `~/viro/` — React Viro `MaterialManager.java` patches for
  `{canvasSource: id}` recognition. Should be a
  `@reactvision/react-viro+2.55.0.patch` under
  `example-app/patches/`. Currently copied across by
  `postinstall.sh` from `~/viro` directly, which only works on this
  workstation.

## Highest-leverage next moves (in order)

1. **Verify M1 on Quest.** Power-cycle the headset, reconnect adb,
   relaunch the example. The CPU clouds should show on the ceiling
   with no further edits.
2. **Roll the in-place edits in `~/virocore` and `~/viro` into proper
   `patch-package` / `patch -p1` diffs and check them in.** Right now
   the patches are only on this machine.
3. **Verify M3 on Quest.** Same scene, `FallbackProducer` either logs
   `using WebGPU zero-copy path` (success — clouds via WebGPU, no
   readback) or `using CPU FBM path` with the error reason
   ('shared-texture-memory-ahardwarebuffer' not exposed by the
   driver is the realistic failure mode — Quest 3S on Horizon OS may
   or may not advertise it).
4. **Land SSC v1.1 sync layer.** Spec is in
   `docs/PROMPT-A-REPORT.md` §6. Until that ships, M3 is best-effort,
   tearing-risk per the contract's failure clause.
5. **Augment the React Viro `ViroMaterial` JS types to accept
   `CanvasSource`** so the example app doesn't need
   `as unknown as ViroMaterial` casts.

## Where the spec ↔ reality lines up

- SSC v1 unchanged in spirit; v1.1 patch in `docs/PROMPT-A-REPORT.md`
  swaps the Android consumer primitive from Vulkan timeline semaphore
  to EGL native fence sync (ViroCore Android is GLES, not Vulkan).
- Skia explicitly dropped from the live path (`§3` of the report).
- iOS Metal path acknowledged as a follow-up workstream — stock
  ViroCore on iOS has no Metal driver, only OpenGL ES.
- `react-native-wgpu` (formerly `react-native-wgpu`, spec mentioned a
  rename to `react-native-webgpu`; the npm package at 0.5.11 is still
  `react-native-wgpu`). UNVERIFIED whether the rename has shipped to
  npm — check before bumping.
