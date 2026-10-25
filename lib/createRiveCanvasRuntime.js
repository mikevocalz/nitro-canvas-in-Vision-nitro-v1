import { RivePanelFactory } from './specs/RivePanelFactory.nitro';
/** Quest/PICO renderer; allocate the CanvasSurface with androidRoute: 'surface-texture'. */
export async function createRiveCanvasRuntime(surface, options) {
    if (surface.route !== 'surface-texture') {
        throw new Error("Native Rive requires androidRoute: 'surface-texture'");
    }
    // Nitro V1: Android-only class; `new` throws on Apple, as createHybridObject did.
    const factory = new RivePanelFactory();
    const panel = await factory.create(surface.id, options.rivBytes, options.artboard, options.stateMachine, options.fit ?? 'contain');
    return {
        panel,
        managesOwnFrames: true,
        advance: () => { },
        drawInto: () => { },
        pointerDown: (x, y) => panel.pointer('down', x, y),
        pointerMove: (x, y) => panel.pointer('move', x, y),
        pointerUp: (x, y) => panel.pointer('up', x, y),
        pointerCancel: (x, y) => panel.pointer('cancel', x, y),
        fireInput: (name) => panel.fireTrigger(name),
        setInput: (name, value) => typeof value === 'boolean'
            ? panel.setBoolean(name, value) : panel.setNumber(name, value),
        setActive: (active) => panel.setActive(active),
        dispose: () => panel.dispose(),
    };
}
