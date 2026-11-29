// Installs navigator.gpu and the native shared-texture extensions.
import 'react-native-webgpu'
import React, { useState } from 'react'
import {
  AppRegistry,
  StyleSheet,
  View,
  Text,
  TouchableOpacity,
  StatusBar,
} from 'react-native'
import { ViroXRSceneNavigator } from '@reactvision/react-viro'
import { CanvasQuestVrEntryPoint } from './src/CanvasQuestVrEntryPoint'
import { CanvasInViroQuestScene } from './src/CanvasInViroQuestScene'

AppRegistry.registerComponent('VRQuestScene', () => CanvasQuestVrEntryPoint)

const vrScene = { scene: CanvasInViroQuestScene }

export default function App() {
  const [inXR, setInXR] = useState(false)

  if (inXR) {
    return (
      <ViroXRSceneNavigator
        style={StyleSheet.absoluteFill}
        vrInitialScene={vrScene}
        handTrackingEnabled
        hdrEnabled={false}
        pbrEnabled={false}
        bloomEnabled={false}
        shadowsEnabled={false}
        multisamplingEnabled
      />
    )
  }

  return (
    <View style={styles.container}>
      {/* RN 0.88 StatusBarProps has no backgroundColor: Android draws edge to
          edge, so the container's #0a0f1e already fills the area behind it. */}
      <StatusBar barStyle="light-content" />

      <View style={styles.header}>
        <Text style={styles.title}>nitro-canvas-in-Vision</Text>
        <Text style={styles.subtitle}>
          Live GPU canvas → ViroReact texture bridge
        </Text>
      </View>

      <View style={styles.infoCard}>
        <Text style={styles.cardTitle}>What this demo shows</Text>
        <InfoRow
          label="CanvasSurfaceFactory"
          value="Nitro HybridObject registered & working"
          ok
        />
        <InfoRow
          label="createCanvasSurface()"
          value="Allocates AHardwareBuffer (Route B)"
          ok
        />
        <InfoRow
          label="canvasSource(surface)"
          value="Binds GPU buffer to ViroMaterial emissive"
          ok
        />
        <InfoRow
          label="useCanvasInViroInput"
          value="Raycast → UV pointer dispatch"
          ok
        />
        <InfoRow
          label="Producer"
          value="WebGPU 0.10 native AHardwareBuffer import"
          ok
        />
      </View>

      <View style={styles.infoCard}>
        <Text style={styles.cardTitle}>Architecture</Text>
        <Text style={styles.cardBody}>
          WebGPU imports Nitro&apos;s AHardwareBuffer as shared texture memory,
          renders into it directly, waits for GPU completion, then publishes the
          surface to Viro. No CPU readback and no patched WebGPU package.
        </Text>
      </View>

      <TouchableOpacity
        style={styles.enterButton}
        onPress={() => setInXR(true)}
        activeOpacity={0.8}
      >
        <Text style={styles.enterButtonText}>Enter XR Scene →</Text>
      </TouchableOpacity>

      <Text style={styles.hint}>Put on your Quest headset after tapping</Text>
    </View>
  )
}

function InfoRow({
  label,
  value,
  ok,
}: {
  label: string
  value: string
  ok?: boolean
}) {
  return (
    <View style={styles.infoRow}>
      <Text style={[styles.dot, ok ? styles.dotGreen : styles.dotYellow]}>
        {ok ? '●' : '○'}
      </Text>
      <View style={styles.infoRowText}>
        <Text style={styles.infoLabel}>{label}</Text>
        <Text style={styles.infoValue}>{value}</Text>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0a0f1e',
    paddingHorizontal: 24,
    paddingTop: 16,
  },
  header: {
    alignItems: 'center',
    marginBottom: 28,
    paddingTop: 16,
  },
  title: {
    fontSize: 26,
    fontWeight: '700',
    color: '#e8f0fe',
    letterSpacing: 0.4,
  },
  subtitle: {
    fontSize: 13,
    color: '#7b8eab',
    marginTop: 6,
    textAlign: 'center',
  },
  infoCard: {
    backgroundColor: '#111827',
    borderRadius: 14,
    padding: 18,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#1e2a3a',
  },
  cardTitle: {
    fontSize: 13,
    fontWeight: '600',
    color: '#3dd6c6',
    textTransform: 'uppercase',
    letterSpacing: 1,
    marginBottom: 12,
  },
  cardBody: {
    fontSize: 13,
    color: '#94a3b8',
    lineHeight: 20,
  },
  code: {
    fontFamily: 'monospace',
    color: '#c084fc',
    fontSize: 12,
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: 10,
  },
  dot: {
    fontSize: 10,
    marginTop: 3,
    marginRight: 10,
    width: 12,
  },
  dotGreen: { color: '#3dd6c6' },
  dotYellow: { color: '#f59e0b' },
  infoRowText: { flex: 1 },
  infoLabel: {
    fontSize: 13,
    color: '#c7d2e4',
    fontFamily: 'monospace',
  },
  infoValue: {
    fontSize: 11,
    color: '#64748b',
    marginTop: 1,
  },
  enterButton: {
    backgroundColor: '#3dd6c6',
    borderRadius: 14,
    paddingVertical: 18,
    alignItems: 'center',
    marginTop: 8,
    shadowColor: '#3dd6c6',
    shadowOpacity: 0.35,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 8,
  },
  enterButtonText: {
    fontSize: 17,
    fontWeight: '700',
    color: '#0a0f1e',
    letterSpacing: 0.3,
  },
  hint: {
    textAlign: 'center',
    color: '#3b4a60',
    fontSize: 12,
    marginTop: 12,
    marginBottom: 8,
  },
})
