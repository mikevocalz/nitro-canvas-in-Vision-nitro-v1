export class WebGPUProducer {
    init;
    surface = null;
    device = null;
    target = null;
    rendered = null;
    constructor(init) {
        this.init = init;
    }
    async attach(surface) {
        if (this.surface === surface)
            return;
        const { device, target } = await this.init.importSurface(surface);
        this.surface = surface;
        this.device = device;
        this.target = target;
        this.rendered = this.init.setup({
            device,
            target,
            width: surface.width,
            height: surface.height,
        });
    }
    renderFrame() {
        if (!this.surface || !this.device || !this.target || !this.rendered)
            return;
        const encoder = this.device.createCommandEncoder();
        this.rendered.render(encoder, this.target.createView());
        this.device.queue.submit([encoder.finish()]);
        this.surface.markDirty();
    }
    // WebGPU textures are immutable. Reattach after surface.resize().
    resize(_width, _height) { }
    onPointer(phase, x, y) {
        this.rendered?.onPointer?.(phase, x, y);
    }
    dispose() {
        this.rendered?.dispose?.();
        this.target?.destroy?.();
        this.device?.destroy?.();
        this.surface = null;
        this.device = null;
        this.target = null;
        this.rendered = null;
    }
}
