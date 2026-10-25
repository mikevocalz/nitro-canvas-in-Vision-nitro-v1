export class RiveProducer {
    init;
    surface = null;
    rive = null;
    lastTickAt = 0;
    generation = 0;
    get runtime() { return this.rive; }
    get managesOwnFrames() { return this.rive?.managesOwnFrames ?? false; }
    setActive(active) { this.rive?.setActive?.(active); }
    constructor(init) {
        this.init = init;
    }
    async attach(surface) {
        if (this.surface === surface)
            return;
        const generation = ++this.generation;
        const runtime = await this.init.createRuntime(surface);
        if (generation !== this.generation) {
            runtime.dispose?.();
            return;
        }
        this.rive?.dispose?.();
        this.rive = runtime;
        this.surface = surface;
        this.lastTickAt = performance.now();
    }
    renderFrame() {
        if (!this.surface || !this.rive || this.managesOwnFrames)
            return;
        const now = performance.now();
        const dt = Math.max(0, Math.min((now - this.lastTickAt) / 1000, 0.1));
        this.lastTickAt = now;
        this.rive.advance(dt);
        this.rive.drawInto(this.surface);
        this.surface.markDirty();
    }
    resize(_width, _height) { }
    onPointer(phase, x, y) {
        if (!this.rive)
            return;
        if (phase === 'down')
            this.rive.pointerDown?.(x, y);
        else if (phase === 'move')
            this.rive.pointerMove?.(x, y);
        else if (phase === 'up')
            this.rive.pointerUp?.(x, y);
        else
            this.rive.pointerCancel?.(x, y);
    }
    fireTrigger(name) {
        this.rive?.fireInput?.(name);
    }
    setInput(name, value) {
        this.rive?.setInput?.(name, value);
    }
    dispose() {
        ++this.generation;
        this.rive?.dispose?.();
        this.rive = null;
        this.surface = null;
    }
}
