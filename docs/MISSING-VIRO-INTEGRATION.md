# Viro integration gap — resolved

This file originally described the missing consumer-side path in upstream `@reactvision/react-viro@2.55.0`. That is no longer the active architecture.

The current `mikevocalz/viro` fork consumes Nitro's versioned `nitro_canvas_lookup_v2` ABI and includes the external canvas/Rive surface integration. The old postinstall script, `MaterialManager.java` copy, local AAR replacement instructions, and `react-native-wgpu@0.5.11` patch are retired.

## Current WebGPU path

`react-native-webgpu@0.10.4` exposes `GPUDevice.importSharedTextureMemory()`. The example imports Nitro's AHardwareBuffer directly, renders with Dawn, ends the shared-memory access window, waits for submitted GPU work, then marks the surface dirty for Viro.

A direct JS-visible sync-fd handoff remains an optional latency optimization, not a correctness requirement.

## Remaining acceptance work

Physical Quest, Android/foldable and Apple-device runs remain the final GPU-driver acceptance gate. CI compiles the private Viro host when its GitHub credential is available.
