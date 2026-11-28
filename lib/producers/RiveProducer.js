export class RiveProducer {
    init;
    surface = null;
    rive = null;
    lastTickAt = 0;
    constructor(init) {
        this.init = init;
    }
    get runtime() {
        return this.rive;
    }
    get managesOwnFrames() {
        return this.rive?.managesOwnFrames === true;
    }
    async attach(surface) {
        if (this.surface === surface)
            return;
        this.rive = await this.init.createRuntime(surface);
        this.surface = surface;
        this.lastTickAt = Date.now();
    }
    renderFrame() {
        if (!this.surface || !this.rive || this.managesOwnFrames)
            return;
        const now = Date.now();
        const dt = (now - this.lastTickAt) / 1000;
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
        else
            this.rive.pointerUp?.(x, y);
    }
    setActive(active) {
        this.rive?.setActive?.(active);
    }
    fireTrigger(name) {
        this.rive?.fireTrigger?.(name);
        this.rive?.fireInput?.(name);
    }
    setInput(name, value) {
        this.rive?.setInput?.(name, value);
        if (typeof value === 'boolean')
            this.rive?.setBoolean?.(name, value);
        else
            this.rive?.setNumber?.(name, value);
    }
    setString(path, value) {
        this.rive?.setString?.(path, value);
    }
    setNumber(path, value) {
        this.rive?.setNumber?.(path, value);
    }
    setBoolean(path, value) {
        this.rive?.setBoolean?.(path, value);
    }
    setEnum(path, value) {
        this.rive?.setEnum?.(path, value);
    }
    setColor(path, value) {
        this.rive?.setColor?.(path, value);
    }
    dispose() {
        this.rive?.dispose?.();
        this.rive = null;
        this.surface = null;
    }
}
