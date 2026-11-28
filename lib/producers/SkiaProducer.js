export class SkiaProducer {
    init;
    surface = null;
    sk = null;
    constructor(init) {
        this.init = init;
    }
    async attach(surface) {
        if (this.surface === surface)
            return;
        this.sk = await this.init.importSurface(surface);
        this.surface = surface;
    }
    renderFrame() {
        if (!this.surface || !this.sk)
            return;
        this.init.draw(this.sk.getCanvas(), this.surface.width, this.surface.height);
        this.sk.flush();
        this.surface.markDirty();
    }
    resize(_width, _height) { }
    onPointer(phase, x, y) {
        this.init.onPointer?.(phase, x, y);
    }
    dispose() {
        this.sk?.release?.();
        this.sk = null;
        this.surface = null;
    }
}
