package com.margelo.nitro.nitrocanvasinVision

import android.os.Handler
import android.os.Looper
import android.util.Base64
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.atomic.AtomicInteger
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch

/**
 * Small legacy NativeModule control plane for the GPU-native Rive producer.
 *
 * The actual pixel path never crosses the React Native bridge. JS only sends:
 *  - one .riv payload at setup,
 *  - semantic Data Binding changes (name/score/state),
 *  - lifecycle/dispose events.
 *
 * Frames remain Rive GPU -> AHardwareBuffer -> Viro.
 */
internal class RiveCanvasModule(
    reactContext: ReactApplicationContext,
) : ReactContextBaseJavaModule(reactContext) {
    private val nextSessionId = AtomicInteger(1)
    private val sessions = ConcurrentHashMap<Int, RiveCanvasBridge>()
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    private val mainHandler = Handler(Looper.getMainLooper())

    override fun getName(): String = NAME

    @ReactMethod
    fun create(
        surfaceId: Double,
        rivBase64: String,
        artboardName: String?,
        stateMachineName: String?,
        fit: String?,
        promise: Promise,
    ) {
        val surface = HybridCanvasSurface.lookup(surfaceId.toInt())
        if (surface == null) {
            promise.reject(
                "E_RIVE_SURFACE",
                "Nitro canvas surface ${surfaceId.toInt()} is unavailable.",
            )
            return
        }

        val bytes = try {
            Base64.decode(rivBase64, Base64.DEFAULT)
        } catch (error: Throwable) {
            promise.reject("E_RIVE_BYTES", "Invalid Rive base64 payload.", error)
            return
        }

        val sessionId = nextSessionId.getAndIncrement()
        val bridge = RiveCanvasBridge(
            context = reactApplicationContext.applicationContext,
            surface = surface,
            rivBytes = bytes,
            stateMachineName = stateMachineName,
            artboardName = artboardName,
            fitName = fit,
        )
        sessions[sessionId] = bridge

        scope.launch {
            try {
                bridge.attach()
                // The bridge converts only WritableNativeMap/Array and
                // primitives; a Kotlin mapOf (java.util.LinkedHashMap) makes
                // the promise reject with "Cannot convert argument of type".
                val created = Arguments.createMap().apply {
                    putInt("sessionId", sessionId)
                    putDouble("artboardWidth", bridge.width)
                    putDouble("artboardHeight", bridge.height)
                }
                promise.resolve(created)
            } catch (error: Throwable) {
                sessions.remove(sessionId)
                bridge.releaseBridge()
                promise.reject(
                    "E_RIVE_CREATE",
                    error.message ?: "Unable to create Rive GPU session.",
                    error,
                )
            }
        }
    }

    @ReactMethod
    fun setActive(sessionId: Double, active: Boolean) =
        withSession(sessionId) { it.setActive(active) }

    @ReactMethod
    fun setString(sessionId: Double, path: String, value: String) =
        withSession(sessionId) { it.setString(path, value) }

    @ReactMethod
    fun setNumber(sessionId: Double, path: String, value: Double) =
        withSession(sessionId) { it.setNumber(path, value) }

    @ReactMethod
    fun setBoolean(sessionId: Double, path: String, value: Boolean) =
        withSession(sessionId) { it.setBoolean(path, value) }

    @ReactMethod
    fun setEnum(sessionId: Double, path: String, value: String) =
        withSession(sessionId) { it.setEnum(path, value) }

    @ReactMethod
    fun setColor(sessionId: Double, path: String, value: Double) =
        withSession(sessionId) { it.setColor(path, value.toLong().toInt()) }

    @ReactMethod
    fun fireTrigger(sessionId: Double, path: String) =
        withSession(sessionId) { it.fireTrigger(path) }

    @ReactMethod
    fun dispose(sessionId: Double) {
        val bridge = sessions.remove(sessionId.toInt()) ?: return
        mainHandler.post { bridge.releaseBridge() }
    }

    override fun invalidate() {
        super.invalidate()
        val active = sessions.values.toList()
        sessions.clear()
        mainHandler.post {
            active.forEach { it.releaseBridge() }
        }
        scope.cancel()
    }

    private inline fun withSession(
        sessionId: Double,
        crossinline block: (RiveCanvasBridge) -> Unit,
    ) {
        val bridge = sessions[sessionId.toInt()] ?: return
        mainHandler.post {
            if (sessions[sessionId.toInt()] === bridge) {
                block(bridge)
            }
        }
    }

    private companion object {
        const val NAME = "NitroRiveCanvas"
    }
}
