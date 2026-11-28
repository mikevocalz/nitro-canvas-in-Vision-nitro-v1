# October 1, 2026 integrated upgrade

This update consolidates the current Nitro/Rive/Viro work into a Git-consumable package and moves its validation host onto the same generation as Danger Room.

## Package/toolchain

- package version: `0.0.2-rive.5`
- React: `19.3.0`
- React Native: `0.88.0-rc.3` (Expo 58 integration line)
- Nitro Modules / Nitrogen: `0.37.1`
- TypeScript: `7.0.2`
- ESLint: `9.39.5` with flat config (latest maintenance line accepted by `@react-native/eslint-config@0.88.0-rc.3`)
- Prettier: `3.9.9`

ESLint 10.10.0 is newer on npm, but React Native's 0.88.0-rc.3 lint config currently declares `eslint ^8 || ^9`; using ESLint 10 makes a clean npm install fail peer resolution. This repo therefore uses the newest compatible ESLint 9 maintenance release rather than forcing an invalid tree.

## Expo/Quest host

The old Expo 56 example is retired. `example-app` now uses Expo 58, RN 0.88.0-rc.3, Horizon Core 57.0.2, react-native-webgpu 0.10.4, Nitro Modules 0.37.1 and the current Viro fork pin.

## WebGPU cleanup

The old `react-native-wgpu@0.5.11` patch added a private `__rnwgpu_importAHardwareBuffer` function. Modern `react-native-webgpu` provides native shared texture import publicly, so the patch and the old postinstall patching flow are deleted.

The sample uses shared AHardwareBuffer memory directly and waits for `queue.onSubmittedWorkDone()` before publishing the dirty frame.

## Packaging

Git installs now run `prepare -> build -> tsc`, producing the package's declared `lib/index` JS and type entry points. Stale root/example lockfiles are not carried and should be regenerated from an authenticated release checkout.

## Native Rive

Android Rive `11.12.1` remains the current deferred GPU runtime. This update preserves that working hardware-buffer renderer rather than reintroducing older experimental Rive branches.
