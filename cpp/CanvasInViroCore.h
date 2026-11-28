// Platform-agnostic state for one CanvasSurface: payload handoff, dirty
// tracking, input queue, process-wide registry. Swift/Kotlin shims own GPU
// allocation; the ViroReact bridge resolves canvasSource ids against the
// registry without a JS round-trip.

#pragma once

#include <atomic>
#include <cstdint>
#include <memory>
#include <mutex>
#include <optional>
#include <unordered_map>
#include <vector>

#include "NitroCanvasSharedTextureABI.h"

namespace nitrocanvasinVision {

enum class PointerPhase : uint8_t {
    Down = 0,
    Move = 1,
    Up   = 2,
};

enum class BackingRoute : uint8_t {
    AHardwareBuffer = 0, // Android Route B; iOS/visionOS placeholder.
    SurfaceTexture  = 1, // Android Route A.
};

// The wire struct itself, not a parallel copy of it. ViroCore's
// VROSharedTextureHandle is an alias for the same type out of the same
// vendored header, so the two sides cannot drift into the layout mismatch
// they had while both hand-declared their own version: on armeabi-v7a the
// producer's struct was 28 bytes and ViroCore's was 24, and the lookup wrote
// the larger one into the smaller one.
//
// Platform-disjoint: only one of iosurface / ahardwareBuffer /
// surfaceTextureGLId is meaningful per payload. sRGB lives in `flags` as
// NITRO_CANVAS_FLAG_SRGB, and `fenceFd` carries the SSC v1.1 handoff —
// producer-owned at submit, consumer-owned once the lookup returns it
// (consumeIfDirty resets the stored copy to -1 so nobody double-closes).
using SharedHandlePayload = NitroCanvasSharedTextureHandle;

struct InputEvent {
    PointerPhase phase;
    float        uvX;
    float        uvY;
    uint64_t     seq;
};

// submitFrame() and consumeIfDirty() may run on different threads (producer
// GPU submission vs Viro render). _payloadMutex protects both payload and
// sequence publication/consumption, including resize and disposal checks.
// Input sequence assignment and queue insertion share _inputMutex.
class CanvasInViroCore {
public:
    static std::shared_ptr<CanvasInViroCore> allocate(int width, int height,
                                                      bool sRGB, BackingRoute route);

    // Returns nullptr if the surface has been disposed.
    static std::shared_ptr<CanvasInViroCore> lookup(int id);

    // Lookup with handle output for Viro JNI bridge (avoids exposing internals).
    // Returns true and fills handle if surface exists and has a pending frame.
    static bool lookup(int id, SharedHandlePayload *outHandle);

    ~CanvasInViroCore();

    int  id()     const { return _id; }
    int  width()  const { return _width.load(std::memory_order_relaxed); }
    int  height() const { return _height.load(std::memory_order_relaxed); }
    bool sRGB()   const { return _sRGB; }
    BackingRoute route() const { return _route; }

    void submitFrame(const SharedHandlePayload &payload);

    // Producer signals its GPU write is enqueued; consumer must wait on
    // `fenceFd` before sampling. Takes ownership of fenceFd: closes any
    // previously-pending fence, stores the new one, bumps frame seq. Pass
    // -1 to bump dirty without a fence.
    void signalFrameReady(int fenceFd);

    // Bump dirty without changing payload. Used for Route A (SurfaceTexture)
    // where the GL name is stable but updateTexImage() consumed a new frame.
    void markDirty();

    // Latest payload if changed since the previous call.
    std::optional<SharedHandlePayload> consumeIfDirty();

    // Invalidates the stored payload until a matching replacement is submitted.
    // Already consumed GPU handles still require platform lifetime synchronization.
    void resize(int width, int height);

    void dispatchInput(PointerPhase phase, float uvX, float uvY);
    std::vector<InputEvent> drainInputs();

    // Removes from registry and clears payload. Platform GPU buffer is owned
    // by the Swift/Kotlin shim and released separately. Idempotent.
    void dispose();
    bool isDisposed() const { return _disposed.load(std::memory_order_acquire); }

private:
    CanvasInViroCore(int id, int width, int height, bool sRGB, BackingRoute route);
    CanvasInViroCore(const CanvasInViroCore &) = delete;
    CanvasInViroCore &operator=(const CanvasInViroCore &) = delete;

    const int          _id;
    std::atomic<int>   _width;
    std::atomic<int>   _height;
    const bool         _sRGB;
    const BackingRoute _route;

    mutable std::mutex     _payloadMutex;
    SharedHandlePayload    _payload {};
    int                    _pendingFenceFd {-1};  // guarded by _payloadMutex
    std::atomic<uint64_t>  _frameSeq    {0};
    std::atomic<uint64_t>  _consumedSeq {0};

    std::mutex             _inputMutex;
    std::vector<InputEvent> _inputQueue;
    std::atomic<uint64_t>  _inputSeq {0};

    std::atomic<bool>      _disposed {false};
};

} // namespace nitrocanvasinVision
