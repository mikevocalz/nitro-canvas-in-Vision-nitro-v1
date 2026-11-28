#include "CanvasInViroCore.h"

#include <unistd.h>  // ::close for FD ownership transfer

#if defined(__ANDROID__)
#include <android/log.h>
#endif

namespace nitrocanvasinVision {

namespace {

// Registry holds weak_ptrs so lifetime is owned by the HybridObject, not the map.
std::mutex &registryMutex() {
    static std::mutex m;
    return m;
}

std::unordered_map<int, std::weak_ptr<CanvasInViroCore>> &registry() {
    static std::unordered_map<int, std::weak_ptr<CanvasInViroCore>> r;
    return r;
}

int nextId() {
    static std::atomic<int> counter {1};
    return counter.fetch_add(1, std::memory_order_relaxed);
}

} // namespace

std::shared_ptr<CanvasInViroCore> CanvasInViroCore::allocate(int width, int height,
                                                              bool sRGB, BackingRoute route) {
    int id = nextId();
    auto core = std::shared_ptr<CanvasInViroCore>(
        new CanvasInViroCore(id, width, height, sRGB, route));
    std::lock_guard<std::mutex> lock(registryMutex());
    registry().emplace(id, core);
    return core;
}

std::shared_ptr<CanvasInViroCore> CanvasInViroCore::lookup(int id) {
    std::lock_guard<std::mutex> lock(registryMutex());
    auto it = registry().find(id);
    if (it == registry().end()) return nullptr;
    return it->second.lock();
}

bool CanvasInViroCore::lookup(int id, SharedHandlePayload *outHandle) {
    std::lock_guard<std::mutex> lock(registryMutex());
    auto it = registry().find(id);
    if (it == registry().end()) return false;
    auto core = it->second.lock();
    if (!core) return false;
    auto payload = core->consumeIfDirty();
    if (!payload) return false;
    *outHandle = *payload;
    return true;
}

CanvasInViroCore::CanvasInViroCore(int id, int width, int height, bool sRGB, BackingRoute route)
    : _id(id), _width(width), _height(height), _sRGB(sRGB), _route(route) {}

CanvasInViroCore::~CanvasInViroCore() {
    dispose();
}

void CanvasInViroCore::dispose() {
    bool wasAlive = !_disposed.exchange(true, std::memory_order_acq_rel);
    if (!wasAlive) return;

    {
        std::lock_guard<std::mutex> lock(registryMutex());
        registry().erase(_id);
    }
    {
        std::lock_guard<std::mutex> lock(_payloadMutex);
        if (_pendingFenceFd >= 0) {
            ::close(_pendingFenceFd);
            _pendingFenceFd = -1;
        }
        _payload = {};
    }
    {
        std::lock_guard<std::mutex> lock(_inputMutex);
        _inputQueue.clear();
    }
}

void CanvasInViroCore::submitFrame(const SharedHandlePayload &payload) {
    if (_disposed.load(std::memory_order_acquire)) return;
    {
        std::lock_guard<std::mutex> lock(_payloadMutex);
        _payload = payload;
        // submitFrame() is the CPU-readback path (pixels already on the AHB);
        // any pending fence becomes stale. Drop it on the floor.
        _payload.fenceFd = -1;
    }
    _frameSeq.fetch_add(1, std::memory_order_release);
}

void CanvasInViroCore::signalFrameReady(int fenceFd) {
    if (_disposed.load(std::memory_order_acquire)) {
        if (fenceFd >= 0) ::close(fenceFd);
        return;
    }
    {
        std::lock_guard<std::mutex> lock(_payloadMutex);
        // Close any prior unconsumed fence — consumer skipped a frame.
        if (_pendingFenceFd >= 0) {
            ::close(_pendingFenceFd);
        }
        _pendingFenceFd = fenceFd;
    }
    _frameSeq.fetch_add(1, std::memory_order_release);
}

void CanvasInViroCore::markDirty() {
    if (_disposed.load(std::memory_order_acquire)) return;
    _frameSeq.fetch_add(1, std::memory_order_release);
}

std::optional<SharedHandlePayload> CanvasInViroCore::consumeIfDirty() {
    if (_disposed.load(std::memory_order_acquire)) return std::nullopt;

    uint64_t frame    = _frameSeq.load(std::memory_order_acquire);
    uint64_t consumed = _consumedSeq.load(std::memory_order_relaxed);
    if (frame == consumed) return std::nullopt;

    // Value-init: SharedHandlePayload is now a plain C struct with no default
    // member initializers, so a bare declaration would leave it full of stack
    // garbage until the assignment below.
    SharedHandlePayload out {};
    {
        std::lock_guard<std::mutex> lock(_payloadMutex);
        out = _payload;
        // Move fence FD ownership to the consumer. Set to -1 here so a
        // subsequent submitFrame() / signalFrameReady(-1) doesn't double-close.
        out.fenceFd = _pendingFenceFd;
        _pendingFenceFd = -1;
    }
    _consumedSeq.store(frame, std::memory_order_release);
    return out;
}

void CanvasInViroCore::resize(int width, int height) {
    _width.store(width,  std::memory_order_relaxed);
    _height.store(height, std::memory_order_relaxed);
    _frameSeq.fetch_add(1, std::memory_order_release);
}

void CanvasInViroCore::dispatchInput(PointerPhase phase, float uvX, float uvY) {
    if (_disposed.load(std::memory_order_acquire)) return;
    InputEvent ev { phase, uvX, uvY, _inputSeq.fetch_add(1, std::memory_order_relaxed) };
    std::lock_guard<std::mutex> lock(_inputMutex);
    _inputQueue.push_back(ev);
}

std::vector<InputEvent> CanvasInViroCore::drainInputs() {
    std::vector<InputEvent> out;
    std::lock_guard<std::mutex> lock(_inputMutex);
    out.swap(_inputQueue);
    return out;
}

} // namespace nitrocanvasinVision

// C ABI consumed by ViroCore's VROExternalSurfaceTextureRegistry, resolved via
// dlsym at runtime. Both sides declare `out` from the same vendored header
// (cpp/NitroCanvasSharedTextureABI.h here, ViroRenderer/ there), so the layout
// is settled at compile time rather than by a comment listing the fields.
//
// The size/version handshake covers the case the header cannot: a ViroCore
// build that linked against an older or newer copy. The caller zero-fills
// `out` and stamps structSize + abiVersion; a mismatch returns 0 with nothing
// else written, so a stale peer renders a blank panel instead of scribbling
// past the end of its own struct. The symbol carries the version too, so a
// peer built against v1 fails to resolve v2 and disables itself at dlsym time.
extern "C" __attribute__((visibility("default")))
int nitro_canvas_lookup_v2(int32_t surfaceId, NitroCanvasSharedTextureHandle *out) {
    if (out == nullptr) return 0;
    if (out->structSize != sizeof(NitroCanvasSharedTextureHandle) ||
        out->abiVersion != NITRO_CANVAS_ABI_VERSION) {
        return 0;
    }

    bool ok = nitrocanvasinVision::CanvasInViroCore::lookup(surfaceId, out);
    if (!ok) return 0;

    // consumeIfDirty() copies the stored payload wholesale, which carries the
    // stamp the producer wrote at submit time. Re-stamp from our own header so
    // the returned struct always describes itself, even on the
    // signalFrameReady-before-first-submit path where the payload is still
    // value-initialized.
    out->structSize = sizeof(NitroCanvasSharedTextureHandle);
    out->abiVersion = NITRO_CANVAS_ABI_VERSION;

#if defined(__ANDROID__)
    static int sLogCount = 0;
    if (sLogCount < 5) {
        sLogCount++;
        __android_log_print(ANDROID_LOG_INFO, "Viro",
            "nitro_canvas_lookup_v2: id=%d w=%d h=%d sRGB=%d iosurface=%p ahb=%p glId=%u fenceFd=%d",
            surfaceId, out->width, out->height,
            (out->flags & NITRO_CANVAS_FLAG_SRGB) ? 1 : 0,
            (void *)(uintptr_t)out->iosurface, (void *)(uintptr_t)out->ahardwareBuffer,
            (unsigned)out->surfaceTextureGLId, out->fenceFd);
    }
#endif
    return 1;
}
