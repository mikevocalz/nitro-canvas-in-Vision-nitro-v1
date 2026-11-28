import React, { useEffect, useMemo } from 'react'
import {
  ViroAmbientLight,
  ViroDirectionalLight,
  ViroMaterials,
  ViroNode,
  ViroPolyline,
  ViroQuad,
  ViroScene,
  ViroSphere,
  ViroText,
  type ViroHandJoints,
  type ViroJoint,
  type ViroMaterial,
} from '@reactvision/react-viro'
import {
  canvasSource,
  createCanvasSurface,
  useCanvasInViroInput,
} from 'nitro-canvas-in-Vision'
import { createCloudsProducer } from './cloudsProducer'
import { createWebGPUCloudsProducer } from './webgpuCloudsProducer'
import type { CanvasProducer } from 'nitro-canvas-in-Vision'
import { useTrackedHands } from './trackedHandsStore'

type Vec3 = [number, number, number]
type Handedness = 'left' | 'right'
type HandJointName = keyof ViroHandJoints

// Smaller per-axis pixel budget than the panel demo — the JS-side FBM
// loop dominates frame cost and 1024×512 is the difference between ~2 fps
// and ~10 fps in CPU producer mode. The ceiling quad is far enough away
// that 512×256 still reads cleanly.
const CANVAS_WIDTH_PX = 512
const CANVAS_HEIGHT_PX = 256
const CEILING_QUAD_SIZE_METERS = 8.0
// World-locked, centered above the play space. ViroQuad lies in its XY
// plane by default → +90° around X tilts the painted face down toward
// the user, so we look up at the texture.
const CEILING_QUAD_POSITION: Vec3 = [0, 3.0, 0]
const CEILING_QUAD_ROTATION: Vec3 = [90, 0, 0]
const HAND_JOINT_RADIUS_METERS = 0.012
const HAND_BONE_THICKNESS_METERS = 0.006

const HAND_BONES: Array<[HandJointName, HandJointName]> = [
  ['wrist', 'thumbMetacarpal'],
  ['thumbMetacarpal', 'thumbProximal'],
  ['thumbProximal', 'thumbDistal'],
  ['thumbDistal', 'thumbTip'],
  ['wrist', 'indexMetacarpal'],
  ['indexMetacarpal', 'indexProximal'],
  ['indexProximal', 'indexIntermediate'],
  ['indexIntermediate', 'indexDistal'],
  ['indexDistal', 'indexTip'],
  ['wrist', 'middleMetacarpal'],
  ['middleMetacarpal', 'middleProximal'],
  ['middleProximal', 'middleIntermediate'],
  ['middleIntermediate', 'middleDistal'],
  ['middleDistal', 'middleTip'],
  ['wrist', 'ringMetacarpal'],
  ['ringMetacarpal', 'ringProximal'],
  ['ringProximal', 'ringIntermediate'],
  ['ringIntermediate', 'ringDistal'],
  ['ringDistal', 'ringTip'],
  ['wrist', 'littleMetacarpal'],
  ['littleMetacarpal', 'littleProximal'],
  ['littleProximal', 'littleIntermediate'],
  ['littleIntermediate', 'littleDistal'],
  ['littleDistal', 'littleTip'],
]

const JOINT_MATERIAL_BY_HAND: Record<Handedness, string> = {
  left: 'leftHandJoint',
  right: 'rightHandJoint',
}

ViroMaterials.createMaterials({
  canvasBacking: {
    diffuseColor: '#02070d',
    lightingModel: 'Constant',
  },
  canvasFrame: {
    diffuseColor: '#3dd6c6',
    lightingModel: 'Constant',
  },
  leftHandJoint: {
    diffuseColor: '#4cc9f0',
    lightingModel: 'Constant',
  },
  rightHandJoint: {
    diffuseColor: '#f72585',
    lightingModel: 'Constant',
  },
  handBone: {
    diffuseColor: '#f7f7f2',
    lightingModel: 'Constant',
  },
})

/**
 * Tries the zero-copy WebGPU producer first; if attach throws (missing
 * Dawn feature, missing host function, no adapter, etc.) silently falls
 * back to the CPU FBM producer so the scene still draws while the GPU
 * path is being debugged. Matches the SSC v1.1 failure clause: never
 * render blank — degrade to last-good or to the CPU fallback.
 */
class FallbackProducer {
  private active: CanvasProducer | null = null

  async attach(surface: import('nitro-canvas-in-Vision').CanvasSurface): Promise<void> {
    const gpu = createWebGPUCloudsProducer()
    try {
      await gpu.attach(surface)
      this.active = gpu
      console.log('[FallbackProducer] using WebGPU zero-copy path')
      return
    } catch (err) {
      console.warn(
        '[FallbackProducer] WebGPU path unavailable, falling back to CPU:',
        err
      )
      try {
        gpu.dispose()
      } catch {}
    }
    const cpu = createCloudsProducer()
    await cpu.attach(surface)
    this.active = cpu
    console.log('[FallbackProducer] using CPU FBM path')
  }

  renderFrame(): void {
    this.active?.renderFrame()
  }

  async renderFrameAwait(): Promise<void> {
    this.active?.renderFrame()
    const waitable = this.active as (CanvasProducer & {
      waitForFrame?: () => Promise<void>
    }) | null
    if (waitable?.waitForFrame) {
      await waitable.waitForFrame()
    } else {
      await Promise.resolve()
    }
  }
  resize(w: number, h: number): void {
    this.active?.resize(w, h)
  }
  onPointer(phase: 'down' | 'move' | 'up', x: number, y: number): void {
    this.active?.onPointer(phase, x, y)
  }
  dispose(): void {
    this.active?.dispose()
    this.active = null
  }
}

export function CanvasInViroQuestScene() {
  return (
    <ViroScene>
      <ViroAmbientLight color="#7f8fa6" intensity={180} />
      <ViroDirectionalLight
        color="#ffffff"
        direction={[-0.25, -0.6, -0.35]}
        intensity={250}
      />
      <CanvasSurfacePanel />
      <TrackedHandSkeletons />
    </ViroScene>
  )
}

function CanvasSurfacePanel() {
  const surface = useMemo(
    () =>
      createCanvasSurface({
        width: CANVAS_WIDTH_PX,
        height: CANVAS_HEIGHT_PX,
        androidRoute: 'ahb',
      }),
    []
  )
  // GPU first, CPU as graceful fallback. Modern react-native-webgpu imports
  // the CanvasSurface AHardwareBuffer directly; no local WebGPU patch is needed.
  const producer = useMemo<CanvasProducer>(
    () => new FallbackProducer(),
    []
  )
  const input = useCanvasInViroInput(surface, {
    width: CEILING_QUAD_SIZE_METERS,
    height: CEILING_QUAD_SIZE_METERS,
  })

  useEffect(() => () => surface.dispose(), [surface])

  useEffect(() => {
    const liveCanvasSurface: ViroMaterial = {
      diffuseTexture: canvasSource(surface),
      lightingModel: 'Constant',
    }
    const liveCanvasMaterial: Record<string, ViroMaterial> = {
      liveCanvasSurface: liveCanvasSurface,
    }

    ViroMaterials.createMaterials(liveCanvasMaterial)
    surface.markDirty()
  }, [surface])

  useEffect(() => {
    let alive = true

    void producer.attach(surface).then(async () => {
      if (!alive) return
      // VRActivity doesn't reliably pump setInterval / RAF because OpenXR owns
      // the frame loop. Drive from promise completion instead: the WebGPU path
      // waits for queue completion before publishing the next Viro-visible frame.
      console.log('[CanvasSurfacePanel] tick loop starting')
      let n = 0
      while (alive) {
        await (producer as FallbackProducer).renderFrameAwait()
        n++
        if (n === 1 || n % 60 === 0) {
          console.log(`[CanvasSurfacePanel] rendered frame ${n}`)
        }
        await Promise.resolve()
      }
    })

    return () => {
      alive = false
      producer.dispose()
    }
  }, [producer, surface])

  return (
    <ViroNode
      position={CEILING_QUAD_POSITION}
      rotation={CEILING_QUAD_ROTATION}
    >
      <ViroQuad
        width={CEILING_QUAD_SIZE_METERS}
        height={CEILING_QUAD_SIZE_METERS}
        materials={['liveCanvasSurface']}
        onClickState={input.onClickState}
        onDrag={input.onDrag}
      />
    </ViroNode>
  )
}

function TrackedHandSkeletons() {
  const hands = useTrackedHands()

  return (
    <ViroNode>
      <HandSkeleton handedness="left" joints={hands.left} />
      <HandSkeleton handedness="right" joints={hands.right} />
    </ViroNode>
  )
}

function HandSkeleton({
  handedness,
  joints,
}: {
  handedness: Handedness
  joints: ViroHandJoints | null
}) {
  if (!joints) return null

  const entries = Object.entries(joints) as Array<[HandJointName, ViroJoint]>
  const jointMaterial = JOINT_MATERIAL_BY_HAND[handedness]

  return (
    <ViroNode>
      {entries.map(([jointName, joint]) => (
        <ViroSphere
          key={`${handedness}-${jointName}`}
          position={joint.position as Vec3}
          radius={Math.max(joint.radius, HAND_JOINT_RADIUS_METERS)}
          materials={[jointMaterial]}
        />
      ))}
      {HAND_BONES.map(([startName, endName]) => (
        <ViroPolyline
          key={`${handedness}-${startName}-${endName}`}
          points={[
            joints[startName].position as Vec3,
            joints[endName].position as Vec3,
          ]}
          thickness={HAND_BONE_THICKNESS_METERS}
          materials={['handBone']}
        />
      ))}
    </ViroNode>
  )
}
