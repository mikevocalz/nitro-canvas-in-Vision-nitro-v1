package com.margelo.nitro.nitrocanvasinVision

import com.facebook.react.bridge.JavaOnlyMap
import com.facebook.react.bridge.ReadableMap
import com.facebook.react.bridge.WritableMap
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Promise.resolve hands its value to Arguments.fromJavaArgs, which converts
 * primitives, WritableNativeMap and WritableNativeArray and throws
 * "Cannot convert argument of type class java.util.LinkedHashMap" for a
 * Kotlin mapOf. WritableNativeMap needs the RN native library, so the JVM
 * test writes into a JavaOnlyMap and checks the contract: the payload is the
 * WritableMap it was given, never a java.util.Map.
 */
class RiveCreateResultTest {
    @Test
    fun resolvesWithTheGivenWritableMapNotAJavaCollection() {
        val target = JavaOnlyMap()
        val result: Any = RiveCreateResult.write(target, 7, 1040.0, 640.0)

        assertFalse(
            "payload is ${result.javaClass}; the bridge rejects java.util.Map",
            result is java.util.Map<*, *>,
        )
        assertTrue("payload is ${result.javaClass}", result is WritableMap)
        assertTrue("payload must be the map passed in", result === target)
    }

    @Test
    fun carriesSessionIdAndArtboardSize() {
        val result = RiveCreateResult.write(JavaOnlyMap(), 7, 1040.0, 640.0) as ReadableMap

        assertEquals(7, result.getInt("sessionId"))
        assertEquals(1040.0, result.getDouble("artboardWidth"), 0.0)
        assertEquals(640.0, result.getDouble("artboardHeight"), 0.0)
    }
}
