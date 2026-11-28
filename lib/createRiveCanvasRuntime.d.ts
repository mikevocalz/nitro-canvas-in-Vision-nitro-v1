import type { CanvasSurface } from './specs/CanvasSurface.nitro';
export type RiveCanvasFit = 'contain' | 'cover' | 'fill';
export interface RiveCanvasOptions {
    rivBytes: ArrayBuffer;
    artboard?: string;
    stateMachine?: string;
    fit?: RiveCanvasFit;
}
export interface NativeRivePanelRuntime {
    readonly artboardWidth: number;
    readonly artboardHeight: number;
    readonly managesOwnFrames: true;
    advance(deltaSeconds: number): void;
    drawInto(surface: CanvasSurface): void;
    setActive(active: boolean): void;
    setString(path: string, value: string): void;
    setNumber(path: string, value: number): void;
    setBoolean(path: string, value: boolean): void;
    setEnum(path: string, value: string): void;
    setColor(path: string, value: number): void;
    fireTrigger(path: string): void;
    fireInput(path: string): void;
    setInput(path: string, value: number | boolean): void;
    dispose(): void;
}
/**
 * Create the native Rive 11 deferred-renderer runtime used by ViroRivePanel.
 *
 * Android 14+ is intentionally required: the final Rive hardware frame is
 * GPU-composited into Nitro's AHardwareBuffer via HardwareBufferRenderer.
 * No CPU pixel readback or per-frame React Native bridge traffic is used.
 */
export declare function createRiveCanvasRuntime(surface: CanvasSurface, options: RiveCanvasOptions): Promise<NativeRivePanelRuntime>;
