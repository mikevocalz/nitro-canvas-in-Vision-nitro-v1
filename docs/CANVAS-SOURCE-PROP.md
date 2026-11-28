# `canvasSource` — current Viro integration

The current private `mikevocalz/viro` fork already understands the Nitro canvas source contract. Consumers do **not** need to copy `MaterialManager.java`, patch a node_modules Viro package, or manually replace AAR files.

## Producer → consumer contract

`canvasSource(surface)` serializes the Nitro surface id into the Viro material source. Viro resolves that id through the versioned C ABI exported by this package:

```c
int nitro_canvas_lookup_v2(
  int32_t surfaceId,
  NitroCanvasSharedTextureHandle *out
);
```

The v2 wire structure in `cpp/NitroCanvasSharedTextureABI.h` contains dimensions, color-space flags, the platform surface handle and a fence slot. The Viro fork carries the matching ABI header and rejects incompatible size/version pairs.

## Android / Quest

1. Nitro allocates and owns the AHardwareBuffer.
2. WebGPU or the native Rive renderer writes it.
3. Nitro publishes a completed frame.
4. Viro resolves the surface id, imports the AHardwareBuffer through its external-texture machinery and samples it in the scene.

The current WebGPU example waits for `device.queue.onSubmittedWorkDone()` before `markDirty()`, so the Viro consumer does not see an in-progress producer write.

## Rive panels

`ViroRivePanel` uses the same CanvasSurface transport. On Android 14+, the native deferred Rive session renders into the AHardwareBuffer and View Model bindings are pushed through the Nitro/Rive control surface rather than through per-frame React state.

## Current Viro pin

`b4cd6aaf62ecc5f004f53da6ef271654cd19d044`

Update the Viro and Nitro consumers together whenever the shared-texture ABI changes.
