import React, { useEffect, useRef, useState } from 'react'
import {
  BackHandler,
  StyleSheet,
  findNodeHandle,
  type NativeSyntheticEvent,
} from 'react-native'
import {
  VRQuestNavigatorBridge,
  ViroVRSceneNavigator,
  exitVRScene,
  type ViroHandUpdateEvent,
} from '@reactvision/react-viro'
import { CanvasInViroQuestScene } from './CanvasInViroQuestScene'
import { useTrackedHandsStore } from './trackedHandsStore'

type QuestIntent = NonNullable<
  ReturnType<typeof VRQuestNavigatorBridge.getIntent>
>

// Used when VRActivity starts without a panel-side intent, for example when
// Horizon launches the immersive entry directly.
const DIRECT_LAUNCH_SCENE = { scene: CanvasInViroQuestScene }

/**
 * Root component for VRActivity, registered as 'VRQuestScene' in App.tsx.
 *
 * Follows Viro's ViroQuestEntryPoint (components/ViroQuestEntryPoint.tsx):
 * reads the intent that ViroXRSceneNavigator stores in VRQuestNavigatorBridge,
 * mounts a fresh ViroVRSceneNavigator per intentKey, forwards navigator ops,
 * publishes the view tag and maps the hardware back button to exitVRScene().
 * It differs in two ways: it passes onHandUpdate into the tracked-hands store,
 * and it hosts CanvasInViroQuestScene with hand tracking on when no intent
 * exists.
 */
export function CanvasQuestVrEntryPoint() {
  const [intent, setIntent] = useState<QuestIntent | null>(() =>
    VRQuestNavigatorBridge.getIntent()
  )
  const navRef = useRef<ViroVRSceneNavigator>(null)
  const applyHandUpdate = useTrackedHandsStore((state) => state.applyHandUpdate)
  const clearHands = useTrackedHandsStore((state) => state.clear)

  useEffect(() => VRQuestNavigatorBridge.onIntent(setIntent), [])

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      VRQuestNavigatorBridge.getIntent()?.rendererConfig?.onExitViro?.()
      exitVRScene()
      return true
    })
    return () => sub.remove()
  }, [])

  useEffect(
    () => () => {
      VRQuestNavigatorBridge.setVRActive(false)
      clearHands()
    },
    [clearHands]
  )

  const intentKey = intent?.intentKey

  useEffect(() => {
    return VRQuestNavigatorBridge.subscribeOps((op) => {
      const nav = navRef.current
      if (!nav) return
      if (op.type === 'push') nav.push(op.scene)
      else if (op.type === 'pop') nav.pop()
      else if (op.type === 'popN') nav.popN(op.n)
      else if (op.type === 'replace') nav.replace(op.scene)
      else if (op.type === 'jump') nav.jump(op.scene)
    })
  }, [intentKey])

  // Runs after commit, when the native navigator view already exists.
  useEffect(() => {
    const tag = findNodeHandle(navRef.current)
    if (tag != null) VRQuestNavigatorBridge.setViewTag(tag)
    return () => VRQuestNavigatorBridge.setViewTag(null)
  }, [intentKey])

  const onHandUpdate = (event: NativeSyntheticEvent<ViroHandUpdateEvent>) =>
    applyHandUpdate(event.nativeEvent)

  if (!intent) {
    return (
      <ViroVRSceneNavigator
        ref={navRef}
        initialScene={DIRECT_LAUNCH_SCENE}
        handTrackingEnabled
        onHandUpdate={onHandUpdate}
        style={StyleSheet.absoluteFill}
      />
    )
  }

  return (
    <ViroVRSceneNavigator
      ref={navRef}
      key={intent.intentKey}
      initialScene={intent.initialScene}
      {...intent.rendererConfig}
      onHandUpdate={onHandUpdate}
      style={StyleSheet.absoluteFill}
    />
  )
}
