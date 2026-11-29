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

// Fed by ViroVRSceneNavigator's onHandUpdate (see CanvasQuestVrEntryPoint).
// On Quest and other OpenXR headsets Viro reads both hands through
// XR_EXT_hand_tracking once per rendered frame and sends a
// ViroHandUpdateEvent while at least one hand is tracked: each hand is a
// ViroHandJoints map of 25 joints (position in scene metres, radius) or null
// when untracked. When both hands are lost one last event sets both to null,
// so TrackedHandSkeletons stops drawing them. Other platforms never fire it.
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
