import { create } from 'zustand'
import type {
  ViroHandJoints,
  ViroHandUpdateEvent,
} from '@reactvision/react-viro'

export type TrackedHands = {
  left: ViroHandJoints | null
  right: ViroHandJoints | null
}

type TrackedHandsState = TrackedHands & {
  applyHandUpdate: (event: ViroHandUpdateEvent) => void
  clear: () => void
}

// Decision: the store is fed only by ViroVRSceneNavigator's onHandUpdate
// (components/ViroVRSceneNavigator.tsx:127 in @reactvision/react-viro
// b4cd6aa), whose payload is ViroHandUpdateEvent. That Viro build declares the
// prop and registers "onHandUpdateViro" in VRTVRSceneNavigatorManager.java,
// but no native code dispatches it, so both hands stay null and
// TrackedHandSkeletons renders nothing until Viro emits joint data.
export const useTrackedHandsStore = create<TrackedHandsState>()((set) => ({
  left: null,
  right: null,
  applyHandUpdate: (event) => set({ left: event.left, right: event.right }),
  clear: () => set({ left: null, right: null }),
}))

export function useTrackedHands(): TrackedHands {
  const left = useTrackedHandsStore((state) => state.left)
  const right = useTrackedHandsStore((state) => state.right)
  return { left, right }
}
