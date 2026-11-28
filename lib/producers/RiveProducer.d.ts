import type { CanvasSurface } from '../specs/CanvasSurface.nitro';
import type { CanvasProducer } from './CanvasProducer';
/**
 * Minimal protocol the Rive runtime instance must expose.
 *
 * Native Android sessions (Rive 11 deferred renderer) own their frame clock and
 * never need the JS producer to advance/draw them. The legacy/custom runtime
 * contract remains available for Apple/custom producers.
 */
export interface RiveRuntime {
    readonly managesOwnFrames?: boolean;
    readonly artboardWidth?: number;
    readonly artboardHeight?: number;
    advance(deltaSeconds: number): void;
    pointerDown?(x: number, y: number): void;
    pointerMove?(x: number, y: number): void;
    pointerUp?(x: number, y: number): void;
    fireInput?(name: string): void;
    setInput?(name: string, value: number | boolean): void;
    setString?(path: string, value: string): void;
    setNumber?(path: string, value: number): void;
    setBoolean?(path: string, value: boolean): void;
    setEnum?(path: string, value: string): void;
    setColor?(path: string, value: number): void;
    fireTrigger?(path: string): void;
    setActive?(active: boolean): void;
    /** Called by JS-driven runtimes after advance(). Native deferred sessions no-op. */
    drawInto(surface: CanvasSurface): void;
    dispose?(): void;
}
export interface RiveProducerInit {
    createRuntime(surface: CanvasSurface): Promise<RiveRuntime>;
}
export declare class RiveProducer implements CanvasProducer {
    private init;
    private surface;
    private rive;
    private lastTickAt;
    constructor(init: RiveProducerInit);
    get runtime(): RiveRuntime | null;
    get managesOwnFrames(): boolean;
    attach(surface: CanvasSurface): Promise<void>;
    renderFrame(): void;
    resize(_width: number, _height: number): void;
    onPointer(phase: 'down' | 'move' | 'up', x: number, y: number): void;
    setActive(active: boolean): void;
    fireTrigger(name: string): void;
    setInput(name: string, value: number | boolean): void;
    setString(path: string, value: string): void;
    setNumber(path: string, value: number): void;
    setBoolean(path: string, value: boolean): void;
    setEnum(path: string, value: string): void;
    setColor(path: string, value: number): void;
    dispose(): void;
}
