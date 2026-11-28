import React, { useEffect, useMemo } from 'react'
// Viro's types don't include the props we use; cast at the import boundary once.
import * as ViroRaw from '@reactvision/react-viro'
const Viro = ViroRaw as {
  ViroNode: React.ComponentType<any>
  ViroQuad: React.ComponentType<any>
  Viro3DObject: React.ComponentType<any>
  ViroMaterials: { createMaterials(materials: Record<string, any>): void }
}

import {
  createCanvasSurface,
  canvasSource,
  useCanvasInViroInput,
} from '../src'

// Register both materials once at module load. ViroMaterials is global and
// keyed by name, so re-registering inside an effect would churn the entries.
Viro.ViroMaterials.createMaterials({
  liveCanvas: { diffuseColor: '#000' },
  Screen: { diffuseColor: '#000' },
})

const PHONE_GLB = require('./assets/phone.glb')

export function RiveQuadDemo() {
  const surface = useMemo(
    () => createCanvasSurface({ width: 1024, height: 1024 }),
    []
  )

  // The Rive producer is wired by the consumer app (it depends on the
  // installed @rive-app/react-native version's runtime API). See README.
  useEffect(() => () => surface.dispose(), [surface])

  // Emissive so scene lighting doesn't dim the live content.
  useEffect(() => {
    Viro.ViroMaterials.createMaterials({
      liveCanvas: { emissive: canvasSource(surface), diffuseColor: '#000' },
    })
  }, [surface])

  const input = useCanvasInViroInput(surface, { width: 0.3, height: 0.3 })

  return (
    <Viro.ViroNode position={[0, 0, -1.5]}>
      <Viro.ViroQuad
        width={0.3}
        height={0.3}
        materials={['liveCanvas']}
        onClickState={input.onClickState}
        onDrag={input.onDrag}
      />
    </Viro.ViroNode>
  )
}

export function PhoneScreenDemo() {
  const surface = useMemo(
    () => createCanvasSurface({ width: 540, height: 960 }),
    []
  )

  useEffect(() => () => surface.dispose(), [surface])

  // The glb declares a material slot named "Screen"; overriding that name
  // replaces the screen-mesh material without touching the bezel.
  useEffect(() => {
    Viro.ViroMaterials.createMaterials({
      Screen: { emissive: canvasSource(surface), diffuseColor: '#000' },
    })
  }, [surface])

  return (
    <Viro.ViroNode position={[0.4, 0, -1.5]} rotation={[0, -30, 0]}>
      <Viro.Viro3DObject source={PHONE_GLB} type="GLB" />
    </Viro.ViroNode>
  )
}

export function DemoScene() {
  return (
    <Viro.ViroNode>
      <RiveQuadDemo />
      <PhoneScreenDemo />
    </Viro.ViroNode>
  )
}

