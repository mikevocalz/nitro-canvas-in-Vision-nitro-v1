package com.margelo.nitro.nitrocanvasinVision

import com.facebook.react.bridge.WritableMap

/**
 * The value `NitroRiveCanvas.create` resolves with. The caller passes
 * `Arguments.createMap()`: Promise.resolve converts only primitives,
 * WritableNativeMap and WritableNativeArray, and a Kotlin `mapOf`
 * (java.util.LinkedHashMap) makes it throw "Cannot convert argument of type".
 */
internal object RiveCreateResult {
    fun write(
        into: WritableMap,
        sessionId: Int,
        artboardWidth: Double,
        artboardHeight: Double,
    ): WritableMap = into.apply {
        putInt("sessionId", sessionId)
        putDouble("artboardWidth", artboardWidth)
        putDouble("artboardHeight", artboardHeight)
    }
}
