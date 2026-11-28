package com.margelo.nitro.nitrocanvasinVision

import android.content.Context
import android.graphics.Rect
import android.os.Build
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleOwner
import androidx.lifecycle.LifecycleRegistry
import app.rive.Artboard
import app.rive.ExperimentalHardwareBitmapRendering
import app.rive.Fit
import app.rive.RenderBackend
import app.rive.RiveCanvasSession
import app.rive.RiveFile
import app.rive.RiveFileSource
import app.rive.StateMachine
import app.rive.ViewModelInstance
import app.rive.ViewModelSource
import app.rive.core.RiveWorker
import app.rive.runtime.kotlin.core.Rive
import java.util.concurrent.atomic.AtomicBoolean
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.collect
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/**
 * Current Rive 11 hardware-canvas bridge for Viro's Nitro canvas surface.
 *
 * Playback and Data Binding live entirely in RiveCanvasSession. Each published
 * hardware frame is GPU-composited into the exact AHardwareBuffer that Viro
 * samples; there is no JS frame pump and no CPU pixel readback.
 *
 * This intentionally uses Rive's public non-Compose worker API. Authored
 * GPU-Canvas/Ore content needs Rive's deferred worker, whose non-Compose
 * constructor is still internal in 11.12.1; do not reach into that internal API
 * from this package. Standard state machines, animations, and Data Binding are
 * the supported Quest scoreboard lane.
 *
 * Quest / Horizon OS uses Android 14 (API 34), which is also where Android's
 * HardwareBufferRenderer becomes available for the final GPU-to-GPU composite.
 */
@OptIn(ExperimentalHardwareBitmapRendering::class)
internal class RiveCanvasBridge(
    private val context: Context,
    private val surface: HybridCanvasSurface,
    private val rivBytes: ByteArray,
    private val stateMachineName: String?,
    private val artboardName: String?,
    private val fitName: String?,
) {
    private val released = AtomicBoolean(false)
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    private val lifecycleOwner = BridgeLifecycleOwner()

    private var worker: RiveWorker? = null
    private var file: RiveFile? = null
    private var artboard: Artboard? = null
    private var stateMachine: StateMachine? = null
    private var viewModelInstance: ViewModelInstance? = null
    private var session: RiveCanvasSession? = null
    private var pollingJob: Job? = null
    private var playbackJob: Job? = null
    private var frameJob: Job? = null

    val width: Double
        get() = surface.width

    val height: Double
        get() = surface.height

    suspend fun attach() = withContext(Dispatchers.Main.immediate) {
        check(!released.get()) { "RiveCanvasBridge has already been released." }
        require(Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            "Rive/Viro GPU panels require Android 14 / API 34 or newer."
        }

        Rive.init(context.applicationContext)
        lifecycleOwner.resume()

        val activeWorker = RiveWorker(
            renderBackend = RenderBackend.Vulkan,
            tracingEnabled = false,
        )
        worker = activeWorker

        // Rive resource creation is callback-backed; polling must start before
        // the first suspending file/artboard/state-machine creation call.
        pollingJob = scope.launch {
            activeWorker.beginPolling(lifecycleOwner.lifecycle)
        }

        val activeFile = RiveFile.load(
            RiveFileSource.Bytes(rivBytes),
            activeWorker,
        )
        file = activeFile

        val activeArtboard = Artboard.create(activeFile, artboardName)
        artboard = activeArtboard

        val activeStateMachine = StateMachine.create(
            activeArtboard,
            stateMachineName,
        )
        stateMachine = activeStateMachine

        val activeViewModel = ViewModelInstance.create(
            activeFile,
            ViewModelSource.DefaultForArtboard(activeArtboard).defaultInstance(),
        )
        viewModelInstance = activeViewModel

        val activeSession = RiveCanvasSession(
            context = context.applicationContext,
            riveWorker = activeWorker,
            artboard = activeArtboard,
            stateMachine = activeStateMachine,
            viewModelInstance = activeViewModel,
            fit = toRiveFit(fitName),
        )
        activeSession.setRegion(
            Rect(0, 0, surface.width.toInt(), surface.height.toInt()),
        )
        session = activeSession

        // Subscribe before beginPlaying so the first rendered frame cannot be
        // published before Viro's consumer is listening.
        frameJob = scope.launch {
            activeSession.frameAvailable.collect {
                surface.presentRiveFrame(activeSession)
            }
        }

        playbackJob = scope.launch {
            activeSession.beginPlaying(lifecycleOwner.lifecycle)
        }
    }

    fun setActive(active: Boolean) {
        if (released.get()) return
        if (active) lifecycleOwner.resume() else lifecycleOwner.pause()
    }

    fun setString(path: String, value: String) {
        viewModelInstance?.setString(path, value)
    }

    fun setNumber(path: String, value: Double) {
        viewModelInstance?.setNumber(path, value.toFloat())
    }

    fun setBoolean(path: String, value: Boolean) {
        viewModelInstance?.setBoolean(path, value)
    }

    fun setEnum(path: String, value: String) {
        viewModelInstance?.setEnum(path, value)
    }

    fun setColor(path: String, value: Int) {
        viewModelInstance?.setColor(path, value)
    }

    fun fireTrigger(path: String) {
        viewModelInstance?.fireTrigger(path)
    }

    fun releaseBridge() {
        if (!released.compareAndSet(false, true)) return

        lifecycleOwner.destroy()
        frameJob?.cancel()
        playbackJob?.cancel()
        pollingJob?.cancel()
        scope.cancel()

        session?.close()
        session = null

        viewModelInstance?.close()
        viewModelInstance = null

        stateMachine?.close()
        stateMachine = null

        artboard?.close()
        artboard = null

        file?.close()
        file = null

        worker?.let { activeWorker ->
            if (!activeWorker.isDisposed) {
                activeWorker.release(TAG, "Nitro Rive panel disposed")
            }
        }
        worker = null
    }

    private fun toRiveFit(value: String?): Fit = when (value?.lowercase()) {
        "cover" -> Fit.Cover()
        "fill" -> Fit.Fill
        else -> Fit.Contain()
    }

    private class BridgeLifecycleOwner : LifecycleOwner {
        private val registry = LifecycleRegistry(this)

        override val lifecycle: Lifecycle
            get() = registry

        fun resume() {
            registry.currentState = Lifecycle.State.RESUMED
        }

        fun pause() {
            if (registry.currentState != Lifecycle.State.DESTROYED) {
                registry.currentState = Lifecycle.State.STARTED
            }
        }

        fun destroy() {
            registry.currentState = Lifecycle.State.DESTROYED
        }
    }

    private companion object {
        const val TAG = "NitroRiveCanvas"
    }
}
