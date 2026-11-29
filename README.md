# nitro-canvas-in-Vision

A shared-GPU surface bridge for React Native spatial apps. WebGPU, Rive and other renderers can produce frames into platform-native GPU memory that Viro samples directly on a 3D surface.

## Current baseline

This is the Nitro V1 build of `0.0.2-rive.5` (published as
`0.0.2-rive.5-nitro-v1.0`). It was ported from the `0.37.1` build at
`mikevocalz/nitro-canvas-in-Vision` commit `aa581cd833a7`.

- React Native integration line: **0.88.1** / React **19.3.0**.
- Nitro Modules / Nitrogen / nitro-core: **1.0.0-alpha.nightly.138.g43e09c161101**.
- iOS builds through SwiftPM (`Package.swift`); the podspec only lets the RN CLI discover the library.
- TypeScript: **5.9.3**.
- Android Rive runtime: **11.12.1**.
- Example host: **Expo 58.0.0** + `expo-horizon-core@57.0.2`.
  Its Nitro pins follow the library (nightly.138, RN 0.88.1).
- WebGPU: **react-native-webgpu 0.10.4**.
- Viro example: private `mikevocalz/viro` fork pinned at `b4cd6aaf62ecc5f004f53da6ef271654cd19d044`.

The old `react-native-wgpu@0.5.11` patch and the old `~/viro` postinstall/AAR-copy flow are gone. Modern react-native-webgpu exposes native shared-texture memory directly, and the Viro fork already contains the canvas/Rive integration used by Danger Room.

## Android / Quest shared GPU path

The default `ahb` route allocates an `AHardwareBuffer`. Import it directly into WebGPU:

```ts
import 'react-native-webgpu'

const adapter = await navigator.gpu.requestAdapter()
const device = await adapter!.requestDevice({
  requiredFeatures: ['rnwebgpu/native-texture' as GPUFeatureName],
})

const memory = device.importSharedTextureMemory({
  handle: BigInt(surface.getAHardwareBufferPointer()),
})
const texture = memory.createTexture()

memory.beginAccess(texture, false)
// encode + submit WebGPU commands that fully write texture
memory.endAccess(texture)

await device.queue.onSubmittedWorkDone()
surface.markDirty()
```

The example waits for queue completion before exposing a new dirty frame to Viro. The native v2 ABI already carries a fence slot for a future lower-latency sync-fd handoff, but queue completion is the current safe public path.

## Rive

On Android 14 / API 34+, the native Rive 11 deferred renderer draws into the CanvasSurface AHardwareBuffer using `HardwareBufferRenderer`. The Rive session owns its frame clock and exposes typed data-binding calls used by `ViroRivePanel`.

## Package usage

```tsx
import {
  createCanvasSurface,
  canvasSource,
  useCanvasInViroInput,
} from 'nitro-canvas-in-Vision'

const surface = createCanvasSurface({
  width: 1024,
  height: 1024,
  androidRoute: 'ahb',
})

const source = canvasSource(surface)
const input = useCanvasInViroInput(surface, {
  width: 0.4,
  height: 0.4,
})
```

Always call `surface.dispose()` after the Viro node is gone.

## Development

Git installs run `prepare -> build -> tsc`, producing the declared `lib/` JavaScript and type entry points automatically.

```bash
npm install
npm run typecheck
npm run lint-ci
npm run specs
```

## Expo 58 / Quest example

`example-app/` is the current acceptance host, not a historical Expo fixture.

```bash
cd example-app
npm install
npx expo prebuild --platform android --clean
npm run android:mobile
npm run android:quest
```

The example requires GitHub credentials that can read the private `mikevocalz/viro` fork.

## License

MIT.
