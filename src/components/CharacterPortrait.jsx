import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import IconoTinta from './ui/IconoTinta.jsx'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { tickPantallaMochila } from '../lib/mochilaTraductor.js'
import { useGLTF, useAnimations } from '@react-three/drei'
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js'
import * as THREE from 'three'
import '../lib/esqueletoPorCuadro.js'
import { extendGLTFLoaderKTX2, detectKTX2Support } from '../lib/ktx2Setup.js'
import { EffectComposer, Bloom, DotScreen, Glitch, ChromaticAberration } from '@react-three/postprocessing'
import { BlendFunction, GlitchMode } from 'postprocessing'
import { playSfx, getSfxBus } from '../lib/sfx.js'
import { useLanguage } from '../i18n/LanguageContext.jsx'
import PortraitGlobo from './PortraitGlobo.jsx'
import { applyToonBanding } from '../lib/toonBanding.js'
import { compileAsyncSafe } from '../lib/compileAsyncSafe.js'
import { applyCharacterColorsToScene, getCharacterColors, CHARACTER_COLOR_EVENT, EYES_ORB_ONLY } from '../lib/characterColors.js'
import { URL_LENTES, URL_LENTES3D, URL_MOCHILA, URL_BOXERS, URL_CHAMARRA, URL_HOODIE, URL_INFLADA, URL_PANTALONES, URL_MUNEQUERAS, URL_BEANIE, URL_CYBORG, URL_MECHA, URL_IDLE, conClipsDelBlend, ponerLentes, ponerLentes3D, ponerMochila, ponerBoxers, ponerChamarra, ponerHoodie, ponerInflada, ponerPantalones, ponerMunequeras, ponerBeanie, ponerCyborg, ponerMecha, ponerReposoSkin, mostrarAccesorios, getAccesorios, tapadoPorProp, ACCESORIOS_EVENT } from '../lib/accesorios.js'
import { crearApartaManos } from '../lib/apartaManos.js'
import { applyCharacterSkinShader, materialTakesSkin, skinLineColor, SKIN_LINE_COLOR_EVENT, getSkinForcedColors } from '../lib/skinShaders.js'
import CharacterNormalPass from './fx/CharacterNormalPass.jsx'
import EdgeInkEffect from './fx/EdgeInkEffect.jsx'
import { portraitNormalTexture } from '../lib/toonInkBuffer.js'
import { hardenContextAttributes } from '../lib/canvasSetup.js'
import LlamaMano from './fx/LlamaMano.jsx'

function ContextLossGuard({ setOk }) {
  const { gl } = useThree()
  useEffect(() => {
    const el = gl?.domElement
    if (!el) return undefined
    // initial check: if already invalid, avoid mounting composer
    try { setOk(!!gl?.getContextAttributes?.()) } catch { try { setOk(false) } catch { } }
    const onLost = () => { try { setOk(false) } catch { } }
    const onRestored = () => { try { setOk(true) } catch { } }
    try {
      el.addEventListener('webglcontextlost', onLost)
      el.addEventListener('webglcontextrestored', onRestored)
    } catch { }
    return () => {
      try { el.removeEventListener('webglcontextlost', onLost) } catch { }
      try { el.removeEventListener('webglcontextrestored', onRestored) } catch { }
    }
  }, [gl, setOk])
  return null
}

// Warm-up del canvas del retrato mientras está pausado (frameloop 'never').
// El retrato monta detrás del boot preloader pero `paused` no se suelta hasta
// `homeLanded` — sin esto, su set completo de shaders (toon + Bloom + EdgeInk
// + normal pass, en SU propio contexto WebGL) compila en el frame exacto del
// aterrizaje. Mismo patrón que PreloaderWarmRender en HomeScene: compileAsync
// no bloquea, y el advance() con el delta drenado ejecuta el composer sin
// avanzar animaciones; gl.clear() en el mismo tick evita componer el frame
// (el retrato está en opacity-0 de todos modos).
// Entrando directo a una sección el retrato nunca está pausado y se saltaba
// esto: su primer cuadro compilaba todo de golpe (487 + 204 ms en el Brave de
// Oscar, 2026-11-11). Por eso el loop no arranca hasta `onDone` (CharacterPortrait).
function PortraitWarmRender({ active, onDone }) {
  const gl = useThree((s) => s.gl)
  const scene = useThree((s) => s.scene)
  const camera = useThree((s) => s.camera)
  const advance = useThree((s) => s.advance)
  const clock = useThree((s) => s.clock)
  const doneRef = useRef(false)
  useEffect(() => {
    if (!active || doneRef.current || !gl || !scene || !camera) return undefined
    doneRef.current = true
    let cancelled = false
    const timers = []
    const warmTick = () => {
      if (cancelled) return
      try {
        clock.getDelta()
        advance(performance.now())
        gl.clear()
      } catch { }
    }
    // El retrato se dibuja dentro de su EffectComposer: se compila con un
    // render target puesto para sacar la misma llave (ver compileAsyncSafe).
    const rt = new THREE.WebGLRenderTarget(16, 16)
    ;(async () => {
      try { await compileAsyncSafe(gl, scene, camera, 10000, rt) } catch { }
      if (cancelled) return
      warmTick()
      onDone?.()
      timers.push(window.setTimeout(warmTick, 500))
    })()
    return () => {
      cancelled = true
      for (const t of timers) window.clearTimeout(t)
      try { rt.dispose() } catch { }
    }
  }, [active, gl, scene, camera, advance, clock]) // eslint-disable-line react-hooks/exhaustive-deps
  return null
}

function CharacterModel({ modelRef, glowVersion = 0, goldSkinActive = false }) {
  const { gl } = useThree()
  // Always load base model (for animations). Los GLB antes de cualquier efecto
  // (ver Player: si suspenden después de un useEffect, React 19 avisa en desarrollo).
  const baseGltf = useGLTF(
    `${import.meta.env.BASE_URL}character.glb`,
    true, true, extendGLTFLoaderKTX2,
  )
  const lentesGltf = useGLTF(URL_LENTES, true)
  const boxersGltf = useGLTF(URL_BOXERS, true)
  const chamarraGltf = useGLTF(URL_CHAMARRA, true)
  const hoodieGltf = useGLTF(URL_HOODIE, true)
  const infladaGltf = useGLTF(URL_INFLADA, true)
  const pantalonesGltf = useGLTF(URL_PANTALONES, true)
  const munequerasGltf = useGLTF(URL_MUNEQUERAS, true)
  const beanieGltf = useGLTF(URL_BEANIE, true)
  const lentes3dGltf = useGLTF(URL_LENTES3D, true)
  const mochilaGltf = useGLTF(URL_MOCHILA, true)
  // las piezas de la skin Cyborg (picos y ojo robot: el retrato es de busto)
  const cyborgGltf = useGLTF(URL_CYBORG, true)
  const mechaGltf = useGLTF(URL_MECHA, true)
  // la carita de la mochila de Argus parpadea y pasea la mirada (lib/mochilaTraductor.js; una vez por cuadro)
  useFrame(() => tickPantallaMochila())
  const idleGltf = useGLTF(URL_IDLE, true)
  // Detect GPU compressed-texture support once per renderer
  useEffect(() => { detectKTX2Support(gl) }, [gl])
  // Load gold model WITHOUT KTX2 (re-exported with standard JPEG textures)
  // Gold ahora es shader (modo 6), no GLB aparte → siempre el modelo base.
  const activeScene = baseGltf.scene
  const baseAnimations = baseGltf.animations
  // Deep clone to avoid sharing hierarchies/skin with the player
  // CRITICAL: Also remove any outline meshes that Player.jsx may have added to the cached GLB.
  // This must happen synchronously during clone, not in useEffect (which runs after render).
  const cloned = useMemo(() => {
    const clone = SkeletonUtils.clone(activeScene)

    // Remove outline meshes immediately after cloning (before first render)
    // Detect by multiple criteria: name suffix, material properties, or renderOrder
    try {
      const toRemove = []
      clone.traverse((obj) => {
        if (!obj) return

        // Method 1: Check name suffix
        const hasOutlineName = obj.name && obj.name.endsWith('_outline')

        // Method 2: Check material properties (outline uses BackSide + MeshBasicMaterial)
        let hasOutlineMaterial = false
        if (obj.material) {
          const mat = Array.isArray(obj.material) ? obj.material[0] : obj.material
          hasOutlineMaterial = mat && mat.side === THREE.BackSide && mat.type === 'MeshBasicMaterial'
        }

        // Method 3: Check renderOrder (outlines use -1)
        const hasOutlineRenderOrder = obj.renderOrder === -1 && obj.isSkinnedMesh

        if (hasOutlineName || hasOutlineMaterial || hasOutlineRenderOrder) {
          toRemove.push(obj)
        }
      })

      toRemove.forEach((obj) => {
        try {
          if (obj.parent) obj.parent.remove(obj)
          // Dispose geometry and material (these are cloned, not shared)
          if (obj.geometry) obj.geometry.dispose()
          if (obj.material) {
            if (Array.isArray(obj.material)) obj.material.forEach((m) => m?.dispose?.())
            else obj.material.dispose?.()
          }
        } catch { }
      })
    } catch { }

    try { ponerReposoSkin(clone) } catch { }
    try { ponerLentes(clone, lentesGltf) } catch { }
    try { ponerLentes3D(clone, lentes3dGltf) } catch { }
    try { ponerMochila(clone, mochilaGltf) } catch { }
    try { ponerBoxers(clone, boxersGltf) } catch { }
    try { ponerChamarra(clone, chamarraGltf) } catch { }
    try { ponerHoodie(clone, hoodieGltf) } catch { }
    try { ponerInflada(clone, infladaGltf) } catch { }
    try { ponerPantalones(clone, pantalonesGltf) } catch { }
    try { ponerMunequeras(clone, munequerasGltf) } catch { }
    try { ponerBeanie(clone, beanieGltf) } catch { }
    try { ponerCyborg(clone, cyborgGltf) } catch { }
    try { ponerMecha(clone, mechaGltf) } catch { }
    // Las mangas de la chamarra, el hoodie y la inflada (y las manos con los bóxers o los pantalones) se apartan igual que en Player
    try {
      clone.updateMatrixWorld(true)
      const raizInv = new THREE.Matrix4().copy(clone.matrixWorld).invert()
      clone.userData.apartaManos = crearApartaManos(clone, (b) => new THREE.Matrix4().multiplyMatrices(raizInv, b.matrixWorld))
    } catch { }
    return clone
  }, [activeScene, lentesGltf, boxersGltf, chamarraGltf, hoodieGltf, infladaGltf, pantalonesGltf, munequerasGltf, beanieGltf, lentes3dGltf, mochilaGltf, cyborgGltf, mechaGltf])

  // Los props que se prenden y apagan en Customize, y lo que tapan (el pelo con el beanie)
  useEffect(() => {
    const aplicar = (e) => {
      const estado = e?.detail || getAccesorios()
      mostrarAccesorios(cloned, estado)
      cloned.traverse((o) => {
        if (!o.userData?.ocultaCon) return
        if (tapadoPorProp(o, estado)) { o.visible = false; o.userData.__ocultoPorProp = true }
        else if (o.userData.__ocultoPorProp) { o.visible = true; o.userData.__ocultoPorProp = false }
      })
    }
    aplicar()
    window.addEventListener(ACCESORIOS_EVENT, aplicar)
    return () => window.removeEventListener(ACCESORIOS_EVENT, aplicar)
  }, [cloned])

  // Clone animation clips per scene swap to avoid stale PropertyBinding cache (T-pose)
  const animations = useMemo(
    () => conClipsDelBlend(baseAnimations, idleGltf).map((clip) => clip.clone()),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [baseAnimations, idleGltf, activeScene],
  )

  // Isolate portrait materials so they don't share instances with the Player
  useEffect(() => {
    if (!cloned) return
    try {
      cloned.traverse((obj) => {
        if (obj && obj.isMesh && obj.material) {
          // Cel-shading toon (mismo banding que Player) para que el retrato
          // matchee el look del personaje. Ver DESIGN.md §7.8.
          const toonify = (mm) => {
            if (!mm || !mm.isMaterial) return mm
            // Pupilas full toon: negro plano sin brillo (igual que Player).
            if (mm.name && /pupil/i.test(mm.name)) {
              return new THREE.MeshBasicMaterial({ color: 0x000000, toneMapped: false })
            }
            mm.transparent = false
            mm.opacity = 1
            mm.depthWrite = true
            mm.userData = { ...(mm.userData || {}), __portraitMaterial: true }
            try {
              if ('metalness' in mm) {
                if ('envMapIntensity' in mm) mm.envMapIntensity = 0.5
                // Skins por shader (oil/hologram/void/lava/slime/gold) — mismo
                // modo global que la escena (skinShaders.js). Solo Head/Hair.
                // Gold ahora también es shader (modo 6) → se aplica igual.
                if (materialTakesSkin(mm)) {
                  try { applyCharacterSkinShader(mm) } catch { }
                }
                applyToonBanding(mm, { steps: 2, minBand: 0.04, bandIndirect: true, especularDuro: true })
              }
            } catch { }
            return mm
          }
          if (Array.isArray(obj.material)) {
            // la pantalla de la mochila de Argus lleva su shader y uniforms compartidos (accesorios.js): tal cual
            obj.material = obj.material.map((m) => (m?.userData?.pantallaMochila || m?.userData?.materialPropio ? m : toonify(m?.isMaterial ? m.clone() : m)))
          } else if (obj.material.isMaterial && !obj.material.userData?.pantallaMochila && !obj.material.userData?.materialPropio) {
            obj.material = toonify(obj.material.clone())
          }
        }
      })
    } catch { }
    // (Gold ya no fuerza metalness por material: es shader procedural, modo 6.)
  }, [cloned])

  // Personalización de color del personaje — mismo slot que la escena principal.
  // No se toca la skin dorada.
  useEffect(() => {
    if (!cloned) return
    const apply = () => {
      try {
        const forced = getSkinForcedColors() // ej. void → blancos; slime → ojos morados
        const stored = getCharacterColors()
        const colors = forced ? { ...stored, ...forced } : stored
        const allow = (forced || goldSkinActive) ? EYES_ORB_ONLY : null
        applyCharacterColorsToScene(cloned, colors, allow)
      } catch { }
    }
    apply()
    window.addEventListener(CHARACTER_COLOR_EVENT, apply)
    window.addEventListener(SKIN_LINE_COLOR_EVENT, apply) // re-aplica al cambiar skin
    return () => {
      window.removeEventListener(CHARACTER_COLOR_EVENT, apply)
      window.removeEventListener(SKIN_LINE_COLOR_EVENT, apply)
    }
  }, [cloned, goldSkinActive])

  // Antes del mixer el brazo regresa a lo que él dejó (registrado antes de useAnimations)
  useFrame(() => { cloned.userData.apartaManos?.restaurar() })
  const { actions } = useAnimations(animations, cloned)
  // Y después del mixer se abre lo justo (mismas reglas que Player)
  const propsPuestosRef = useRef(null)
  useFrame((_, delta) => {
    // los tubos de la nuca de la Cyborg siguen al cuello y la cabeza (lib/tubosCyborg.js)
    cloned.userData.tubosCyborg?.paso()
    const manos = cloned.userData.apartaManos
    if (!manos) return
    if (!propsPuestosRef.current) {
      const l = []
      cloned.traverse((o) => { if (['boxers', 'pantalones', 'chamarra', 'hoodie', 'inflada', 'munequeras'].includes(o.userData?.accesorio)) l.push(o) })
      propsPuestosRef.current = l
    }
    const puestos = { boxers: false, pantalones: false, chamarra: false, hoodie: false, inflada: false, munequeras: false }
    for (const o of propsPuestosRef.current) if (o.visible) puestos[o.userData.accesorio] = true
    try { manos.aplicar(Math.min(Math.max(delta || 0, 0), 0.1), puestos) } catch { }
  })
  const matUniformsRef = useRef(new Map())
  const glowColorRef = useRef(new THREE.Color('#ffd480'))
  const glowAmountRef = useRef(0)
  const PERMA_GLOW = true
  // Additive fragment glow: if too high, burns materials (appears white) with some GLBs.
  const GLOW_ADD_MULT = 0.35
  const prevGlowVRef = useRef(glowVersion)

  // Select explicit idle clip if available; otherwise use heuristic
  const idleName = useMemo(() => {
    const names = actions ? Object.keys(actions) : []
    const explicitIdle = 'root|root|Iddle'
    if (names.includes(explicitIdle)) return explicitIdle
    return names.find((n) => n.toLowerCase().includes('idle')) || names[0]
  }, [actions])

  useEffect(() => {
    if (!actions || !idleName) return
    Object.values(actions).forEach((a) => a.stop())
    const idle = actions[idleName]
    if (idle) idle.reset().fadeIn(0.1).play()
  }, [actions, idleName])

  // Inject emissive glow uniform into materials and cache base emissive
  useEffect(() => {
    if (!cloned) return
    matUniformsRef.current.clear()
    try {
      cloned.traverse((obj) => {
        if (!obj || !obj.isMesh || !obj.material) return
        const materials = Array.isArray(obj.material) ? obj.material : [obj.material]
        materials.forEach((mm) => {
          if (!mm || !mm.isMaterial) return
          const original = mm.onBeforeCompile
          mm.onBeforeCompile = (shader) => {
            try {
              shader.uniforms.uGlow = { value: 0 }
              shader.uniforms.uGlowColor = { value: new THREE.Color('#ffe9b0') }
              const target = 'gl_FragColor = vec4( outgoingLight, diffuseColor.a );'
              const repl = `
                vec3 _outGlow = outgoingLight + uGlowColor * (uGlow * ${GLOW_ADD_MULT.toFixed(3)});
                gl_FragColor = vec4(_outGlow, diffuseColor.a );
              `
              if (shader.fragmentShader.includes(target)) {
                shader.fragmentShader = shader.fragmentShader.replace(target, repl)
              }
              matUniformsRef.current.set(mm, shader.uniforms)
            } catch { }
            if (typeof original === 'function') try { original(shader) } catch { }
          }
          mm.needsUpdate = true
        })
      })
    } catch { }
  }, [cloned])

  // Trigger glow on version change
  useEffect(() => {
    if (glowVersion !== prevGlowVRef.current) {
      prevGlowVRef.current = glowVersion
      glowAmountRef.current = 1.0
    }
  }, [glowVersion])

  useFrame((_, delta) => {
    const val = PERMA_GLOW ? 1.0 : glowAmountRef.current
    if (!PERMA_GLOW) {
      if (glowAmountRef.current <= 0) return
      glowAmountRef.current = Math.max(0, glowAmountRef.current * (1 - 2 * delta))
    }
    matUniformsRef.current.forEach((u) => {
      if (u && u.uGlow) u.uGlow.value = val
    })
  })

  // Position model so the head is visible inside the capsule
  return (
    <group position={[0, -1.45, 0]}>
      <primitive ref={modelRef} object={cloned} scale={1.65} />
      <LlamaMano raiz={cloned} />
      <LlamaMano raiz={cloned} fuente="pelo" />
    </group>
  )
}


import CameraAim, { isEyeBoneName } from './fx/CharacterCursorAim.jsx'

function SyncOrthoCamera({ y, zoom }) {
  const { camera } = useThree()
  useFrame(() => {
    if (!camera) return
    // Fix a stable ortho camera pose to avoid drift between reloads
    camera.position.set(0, y, 10)
    camera.rotation.set(0, 0, 0)
    if (typeof camera.zoom === 'number') camera.zoom = zoom
    camera.updateProjectionMatrix()
  })
  return null
}

function EggCameraShake({ active, amplitude = 0.012, rot = 0.005, frequency = 18, burstUntilRef }) {
  const { camera } = useThree()
  const base = useRef({ pos: camera.position.clone(), rot: camera.rotation.clone() })
  useEffect(() => {
    return () => {
      // restore camera on unmount
      camera.position.copy(base.current.pos)
      camera.rotation.copy(base.current.rot)
    }
  }, [camera])
  useFrame((state) => {
    const now = (typeof performance !== 'undefined' ? performance.now() : Date.now())
    const burstActive = Boolean(burstUntilRef?.current && now < burstUntilRef.current)
    const isActive = active || burstActive
    if (!isActive) {
      camera.position.lerp(base.current.pos, 0.2)
      camera.rotation.x = THREE.MathUtils.lerp(camera.rotation.x, base.current.rot.x, 0.2)
      camera.rotation.y = THREE.MathUtils.lerp(camera.rotation.y, base.current.rot.y, 0.2)
      camera.rotation.z = THREE.MathUtils.lerp(camera.rotation.z, base.current.rot.z, 0.2)
      return
    }
    const t = state.clock.getElapsedTime()
    const ampNow = burstActive ? amplitude * 4 : amplitude
    const rotNow = burstActive ? rot * 3 : rot
    const freqNow = burstActive ? frequency * 1.25 : frequency
    const ax = Math.sin(t * freqNow) * ampNow
    const ay = Math.cos(t * (freqNow * 1.27)) * ampNow * 0.75
    const az = (Math.sin(t * (freqNow * 0.83)) + Math.sin(t * (freqNow * 1.91))) * 0.5 * ampNow * 0.6
    camera.position.x = base.current.pos.x + ax
    camera.position.y = base.current.pos.y + ay
    camera.position.z = base.current.pos.z + az
    camera.rotation.z = base.current.rot.z + Math.sin(t * (freqNow * 0.6)) * rotNow
  })
  return null
}

function PinBackLight({ modelRef, intensity, angle, penumbra, posY, posZ, color }) {
  const lightRef = useRef(null)
  const targetRef = useRef(null)
  const headObjRef = useRef(null)
  const tmp = useRef({ target: new THREE.Vector3(), size: new THREE.Vector3(), box: new THREE.Box3() })

  useEffect(() => {
    if (!modelRef.current) return
    let found = null
    modelRef.current.traverse((o) => {
      if (!found && o.name && /head/i.test(o.name)) found = o
    })
    headObjRef.current = found
  }, [modelRef])

  useFrame(() => {
    if (!lightRef.current || !targetRef.current || !modelRef.current) return
    const { target, size, box } = tmp.current
    if (headObjRef.current) {
      headObjRef.current.getWorldPosition(target)
    } else {
      box.setFromObject(modelRef.current)
      box.getCenter(target)
      box.getSize(size)
      target.y = box.max.y - size.y * 0.1
    }
    // Place target at head and aim the spotlight
    targetRef.current.position.copy(target)
    lightRef.current.target = targetRef.current
    lightRef.current.target.updateMatrixWorld()
  })

  return (
    <>
      {/* Spot light behind the model for rim light */}
      <spotLight
        ref={lightRef}
        position={[0, posY, posZ]}
        angle={angle}
        penumbra={penumbra}
        intensity={intensity}
        color={color}
      />
      <object3D ref={targetRef} />
    </>
  )
}

function HeadNudge({ modelRef, version }) {
  const rndRef = React.useRef({})
  // elastic damper that returns to neutral after the hit
  React.useEffect(() => {
    if (!modelRef.current) return
    // locate head by name or heuristic
    let head = null
    modelRef.current.traverse((o) => { if (!head && o.name && /head/i.test(o.name)) head = o })
    if (!head) return
    // IMPORTANT: always return to portrait base pose (not momentary state)
    const base = (head.userData && head.userData.__portraitBaseRot)
      ? head.userData.__portraitBaseRot
      : { x: head.rotation.x, y: head.rotation.y, z: head.rotation.z }
    const baseX = base.x
    const baseY = base.y
    const baseZ = base.z
    const kickX = (Math.random() * 0.7 - 0.35)
    const kickY = (Math.random() * 1.4 - 0.7)
    const kickZ = (Math.random() * 0.7 - 0.35)
    let vx = 0, vy = 0, vz = 0
    let x = head.rotation.x + kickX
    let y = head.rotation.y + kickY
    let z = head.rotation.z + kickZ
    // Faster adjustments with higher damping to shorten duration
    const stiffness = 28
    const damping = 1.8
    let last = (typeof performance !== 'undefined' ? performance.now() : Date.now())
    let anim = true
    const loop = () => {
      if (!anim) return
      const now = (typeof performance !== 'undefined' ? performance.now() : Date.now())
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      // spring toward base
      vx += (-(x - baseX) * stiffness - vx * damping) * dt
      vy += (-(y - baseY) * stiffness - vy * damping) * dt
      vz += (-(z - baseZ) * stiffness - vz * damping) * dt
      x += vx * dt
      y += vy * dt
      z += vz * dt
      head.rotation.x = x
      head.rotation.y = y
      head.rotation.z = z
      // More aggressive stop criterion; on finish, set exactly the base pose
      if (Math.abs(x - baseX) + Math.abs(y - baseY) + Math.abs(z - baseZ) < 0.004 && Math.abs(vx) + Math.abs(vy) + Math.abs(vz) < 0.006) {
        anim = false
        head.rotation.x = baseX
        head.rotation.y = baseY
        head.rotation.z = baseZ
        // Force tracker recenter to prevent residue after click spam
        try { window.dispatchEvent(new CustomEvent('portrait-recenter')) } catch { }
        return
      }
      requestAnimationFrame(loop)
    }
    requestAnimationFrame(loop)
  }, [modelRef, version])
  return null
}

export default function CharacterPortrait({
  dotEnabled = true,
  dotScale = 1,
  dotAngle = Math.PI / 4,
  dotCenterX = 0.38,
  dotCenterY = 0.44,
  dotOpacity = 0.04,
  dotBlend = 'screen',
  showUI = true,
  onEggActiveChange,
  glowVersion = 0,
  zIndex = 600,
  showExit = false,
  // Optional override: force compact layout (small portrait) from App
  forceCompact,
  // Hero mode: re-parent UI into a target container and change layout/scale
  mode = 'overlay', // 'overlay' | 'hero'
  portalTargetSelector = '#about-hero-anchor',
  eggEnabled = true,
  eggClicksRequired = 5,
  // Extra CSS class for enter/exit animations
  className = '',
  // Pause rendering when hidden (performance optimization)
  paused = false,
  // Oculto pero montado (Customize, la música abierta…): nada adentro se puede
  // picar ni enfocar. `inert` gana aunque un hijo traiga pointer-events-auto,
  // como el hitbox del retrato, que seguía picable a opacidad 0 (Oscar).
  inactivo = false,
  // Optional: show gold skin in portrait
  goldSkinActive = false,
  // Escala proporcional del retrato (1 = tamaño normal). Se aplica al wrapper
  // interno con origin bottom-left, así el retrato encoge hacia su esquina
  // anclada sin moverse. Todo lo que se posiciona midiendo ese wrapper
  // (GoldenTicketBadge, botón de customize) usa getBoundingClientRect, que ya
  // refleja el transform → siguen alineados solos.
  // OJO: va en el wrapper interno y NO en [data-portrait-root], porque el root
  // recibe las animaciones de enter/exit (animate-ui-enter-left) que también
  // animan `transform` y ganarían sobre el estilo inline.
  scale = 1,
  // El botón de música colgado del borde derecho (escritorio). Sin él, no sale.
  onToggleMusic,
}) {
  const { lang, t } = useLanguage()
  const modelRef = useRef()
  const containerRef = useRef(null)
  const portraitRef = useRef(null)
  const [portraitCtxOk, setPortraitCtxOk] = useState(true)
  const [warmed, setWarmed] = useState(false)
  const onWarmed = useCallback(() => setWarmed(true), [])
  // Camera limits: user-defined maximums
  const CAM_Y_MAX = 0.8
  const CAM_Y_MIN = -1.0
  const ZOOM_MAX = 160
  const ZOOM_MIN = 15
  const clickShakeUntilRef = useRef(0)
  // Compact UI breakpoint (aligned with App: ≤1100px)
  const COMPACT_UI_BP_PX = 1100
  const COMPACT_ZOOM_OUT_MULT = 0.7
  // Local mobile/low-perf profile detection to optimize the portrait
  const isLowPerf = React.useMemo(() => {
    if (typeof window === 'undefined' || typeof navigator === 'undefined') return false
    const ua = navigator.userAgent || ''
    const isMobileUA = /Mobi|Android|iPhone|iPad|iPod/i.test(ua)
    const coarse = typeof window.matchMedia === 'function' && window.matchMedia('(pointer:coarse)').matches
    const saveData = navigator.connection && (navigator.connection.saveData || (navigator.connection.effectiveType && /2g/.test(navigator.connection.effectiveType)))
    // Solo si son de verdad mínimos: Brave altera memoria y núcleos (ver index.html).
    const lowMemory = navigator.deviceMemory && navigator.deviceMemory <= 2
    const lowThreads = navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 2
    const highDPR = window.devicePixelRatio && window.devicePixelRatio > 2
    return Boolean(isMobileUA || coarse || saveData || lowMemory || lowThreads || highDPR)
  }, [])
  // Dispositivo táctil sin cursor real (teléfono/tablet): no hay puntero que
  // seguir, así que el gaze-tracking del retrato (CameraAim) no aporta nada y
  // solo cuesta GPU/CPU por frame. Distinto de isLowPerf: un desktop lento SÍ
  // tiene cursor (hover:hover) y debe conservar la mirada.
  const isTouchPrimary = React.useMemo(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false
    try {
      return window.matchMedia('(hover: none)').matches && window.matchMedia('(pointer: coarse)').matches
    } catch { return false }
  }, [])
  // Light controls (user-adjustable)
  const [lightIntensity, setLightIntensity] = useState(20)
  const [lightAngle, setLightAngle] = useState(1)
  const [lightPenumbra, setLightPenumbra] = useState(0.28)
  const [lightPosY, setLightPosY] = useState(2.7)
  const [lightPosZ, setLightPosZ] = useState(-0.2)
  const [lightColor, setLightColor] = useState('#ffffff')
  const [copied, setCopied] = useState(false)
  // Exit button ya no vive en este componente — se movió a App.jsx para
  // integrarse con el marquee-push wrapper del top-right-group. El event
  // 'portrait-exit-mode' lo escucha App.jsx ahora.

  // Custom cursor (slap.svg) inside the portrait
  const [cursorVisible, setCursorVisible] = useState(false)
  const [cursorPos, setCursorPos] = useState({ x: 0, y: 0 })
  const [cursorScale, setCursorScale] = useState(1)
  // Free vertical camera (no forced lookAt) and distortion-free zoom
  const [camY, setCamY] = useState(CAM_Y_MAX)
  const [camZoom, setCamZoom] = useState(ZOOM_MAX)
  const [isCompactViewport, setIsCompactViewport] = useState(false)
  useEffect(() => {
    // In hero mode, do not apply overlay viewport rules.
    if (mode === 'hero') { setIsCompactViewport(false); return }
    // If App forces compact mode, respect it without listening to viewport.
    if (typeof forceCompact === 'boolean') { setIsCompactViewport(forceCompact); return }
    try {
      const mql = window.matchMedia(`(max-width: ${COMPACT_UI_BP_PX}px)`)
      const update = () => {
        // Force compact on iPad/Tesla even if viewport is large (iPad Pro / Tesla browser)
        let ipadLike = false
        let tesla = false
        try {
          const ua = navigator.userAgent || ''
          const isIpadUa = /iPad/i.test(ua)
          const isIpadOs = (navigator.platform === 'MacIntel' && (navigator.maxTouchPoints || 0) > 1)
          ipadLike = Boolean(isIpadUa || isIpadOs)
          tesla = Boolean(/Tesla\/\S+/i.test(ua) || /QtCarBrowser/i.test(ua))
        } catch { }
        setIsCompactViewport(Boolean(mql.matches || ipadLike || tesla))
      }
      update()
      try { mql.addEventListener('change', update) } catch { window.addEventListener('resize', update) }
      return () => { try { mql.removeEventListener('change', update) } catch { window.removeEventListener('resize', update) } }
    } catch {
      setIsCompactViewport(false)
      return () => { }
    }
  }, [mode, forceCompact])
  // Escala efectiva de la píldora. En hero y en compact no aplica: hero tiene
  // su propio layout y compact ya entra chico.
  const boxScale = (mode === 'hero' || isCompactViewport) ? 1 : scale

  // Rect del retrato CACHEADO. `CameraAim` consultaba el centro y el rect en
  // cada frame, y cada consulta era un getBoundingClientRect() → 2 reflows
  // sincrónicos por frame, de forma continua (este canvas no se pausa mientras
  // navegás una sección). Se usan solo para la dead-zone del cursor, que
  // tolera de sobra estar desactualizada unos ms; el retrato además es
  // `fixed`, así que su rect solo cambia al hacer resize o al animar la
  // escala. Refrescamos como mucho cada 250ms y solo cuando alguien pregunta.
  const rectCacheRef = useRef({ t: 0, rect: null })
  const readPortraitRect = useCallback(() => {
    const now = performance.now()
    const c = rectCacheRef.current
    if (c.rect && now - c.t < 250) return c.rect
    try {
      const el = portraitRef.current
      if (!el) return null
      const r = el.getBoundingClientRect()
      rectCacheRef.current = { t: now, rect: r }
      return r
    } catch { return null }
  }, [])
  const getPortraitRect = useCallback(() => readPortraitRect(), [readPortraitRect])
  const getPortraitCenter = useCallback(() => {
    const r = readPortraitRect()
    if (!r) return null
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
  }, [readPortraitRect])
  const effectiveCamZoom = useMemo(() => {
    if (mode === 'hero') return ZOOM_MAX
    // La cámara es ORTOGRÁFICA: el frustum es (tamaño / zoom). Si achicamos la
    // caja sin tocar el zoom, no se ve el personaje más chico — se ve RECORTADO,
    // porque entra menos escena. Escalar el zoom por el mismo factor mantiene
    // exactamente el mismo encuadre, solo que renderizado más chico.
    const base = isCompactViewport ? camZoom * COMPACT_ZOOM_OUT_MULT : camZoom
    const next = base * boxScale
    return Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, next))
  }, [camZoom, isCompactViewport, mode, boxScale])
  // On hero mode entry, fix stable camera and lock interactions
  useEffect(() => {
    if (mode !== 'hero') return
    setCamY(CAM_Y_MAX)
    setCamZoom(ZOOM_MAX)
    // Extra: recenter camera briefly after entry to avoid initial drift
    let t = 0
    const id = setInterval(() => {
      setCamY((v) => (t < 6 ? CAM_Y_MAX : v))
      setCamZoom((z) => (t < 6 ? ZOOM_MAX : z))
      t += 1
      if (t >= 6) clearInterval(id)
    }, 32)
    return () => clearInterval(id)
  }, [mode])
  const [headNudgeV, setHeadNudgeV] = useState(0)

  // Click audio (punch) with polyphony: instance pool
  const clickAudioPoolRef = useRef([])
  const clickAudioIdxRef = useRef(0)
  const audioCtxRef = useRef(null)
  const audioBufferRef = useRef(null)
  // El pool de <audio> es SOLO el fallback de WebAudio, así que se construye
  // la primera vez que hace falta. Montarlo al entrar costaba 8 descargas del
  // mismo mp3 (`preload='auto'` + `load()` en cada nodo) justo detrás del
  // preloader, más la del fetch de WebAudio: 9 en total, medidas.
  const ensureClickAudioPool = useCallback(() => {
    if (clickAudioPoolRef.current.length) return clickAudioPoolRef.current
    const POOL_SIZE = 8
    clickAudioPoolRef.current = new Array(POOL_SIZE).fill(null).map(() => {
      const a = new Audio(`${import.meta.env.BASE_URL}punch.mp3`)
      a.preload = 'auto'
      a.volume = 0.5
      return a
    })
    return clickAudioPoolRef.current
  }, [])
  useEffect(() => () => { clickAudioPoolRef.current = [] }, [])

  // Web Audio: preload and decode audio for near-zero latency
  useEffect(() => {
    const Ctx = window.AudioContext || window.webkitAudioContext
    if (!Ctx) return
    const ctx = new Ctx()
    audioCtxRef.current = ctx
    let cancelled = false
      ; (async () => {
        try {
          const res = await fetch(`${import.meta.env.BASE_URL}punch.mp3`, { cache: 'force-cache' })
          const arr = await res.arrayBuffer()
          const buf = await ctx.decodeAudioData(arr)
          if (!cancelled) audioBufferRef.current = buf
        } catch { }
      })()
    return () => {
      cancelled = true
      try { ctx.close() } catch { }
    }
  }, [])

  // Easter egg: multi-click on the portrait (i18n)
  const eggPhrases = useMemo(() => {
    try {
      const arr = t('portrait.eggPhrases')
      if (Array.isArray(arr) && arr.length) return arr
    } catch { }
    return [
      "Even after life, you poke my very soul to make your logo bigger? Let me rest…",
      "Yeah, a graphic designer's job is also to entertain you, right?",
      "Fuck off, I'm tired of you…",
      "Did you know that this is considered bullying, right?",
      "Everything OK at home?",
      "So this is what it feels like not being registered in social security?",
      "“Let me rest… go away, dude!”",
      "If you keep poking my soul, I will not make your logo bigger.",
      "I'm sending you an invoice for this, OK?",
      "I will report you for using pirate software.",
      "¡Deja de chingar! …That's what my uncle says when he's mad.",
    ]
  }, [lang])
  const [eggActive, setEggActive] = useState(false)
  const eggTimerRef = useRef(null)
  const clickCountRef = useRef(0)
  const lastClickTsRef = useRef(0)

  async function handlePortraitClick() {
    // Portrait camera shake burst (~480ms)
    const nowTs = (typeof performance !== 'undefined' ? performance.now() : Date.now())
    clickShakeUntilRef.current = nowTs + 480
    // Larger cursor animation with slight bounce on click
    setCursorScale(1.9)
    window.setTimeout(() => setCursorScale(0.96), 110)
    window.setTimeout(() => setCursorScale(1.08), 200)
    window.setTimeout(() => setCursorScale(1), 280)
    // Punch sound (Web Audio preferred for low latency)
    let played = false
    // Por el bus de los SFX (la bocina lo calla y entra en la mezcla de
    // lib/mezcla.js; 0.9 ahí suena igual que antes directo a la bocina). El
    // buffer decodificado aquí sirve en cualquier contexto.
    const bus = getSfxBus()
    const ctx = bus?.ctx || audioCtxRef.current
    const buffer = audioBufferRef.current
    if (ctx && buffer) {
      try { if (ctx.state !== 'running') await ctx.resume() } catch { }
      try {
        const src = ctx.createBufferSource()
        src.buffer = buffer
        const gain = ctx.createGain()
        gain.gain.value = 0.9
        src.connect(gain).connect(bus ? bus.out : ctx.destination)
        src.start(0)
        played = true
      } catch { }
    }
    // Fallback to HTMLAudio pool if Web Audio fails
    if (!played) {
      const pool = ensureClickAudioPool()
      if (pool && pool.length) {
        const i = clickAudioIdxRef.current % pool.length
        clickAudioIdxRef.current += 1
        const a = pool[i]
        try { a.currentTime = 0 } catch { }
        try { a.play() } catch { }
      }
    }
    // Head nudge
    setHeadNudgeV((v) => v + 1)
    try { window.dispatchEvent(new CustomEvent('portrait-recenter')) } catch { }
    const now = Date.now()
    const delta = now - lastClickTsRef.current
    // More permissive window for fast clicks (mouse/trackpad/touch)
    if (delta > 1200) {
      clickCountRef.current = 0
    }
    lastClickTsRef.current = now
    clickCountRef.current += 1
    // Easter-egg: when activated, ONLY triggers the 3D speech bubble (portrait speech bubble is deprecated)
    const clicksNeeded = Math.max(4, Math.round(Number(eggClicksRequired) || 4))
    if (eggEnabled && clickCountRef.current >= clicksNeeded && !eggActive) {
      const idx = Math.floor(Math.random() * Math.max(1, eggPhrases.length))
      setEggActive(true)
      // Easter egg controlled via `eggActive` (no character disassembly).
      if (typeof onEggActiveChange === 'function') onEggActiveChange(true)
      // Broadcast global → la babosa de slime 'wander' (en HomeScene) solo es
      // visible mientras el modo easter-egg está activo.
      try { window.dispatchEvent(new CustomEvent('easter-egg-changed', { detail: { active: true } })) } catch { }
      // Fire easter egg phrase to 3D speech bubble (if present)
      try {
        window.dispatchEvent(new CustomEvent('speech-bubble-override', { detail: { phrasesKey: 'portrait.eggPhrases', idx, durationMs: 7000 } }))
      } catch { }
      clickCountRef.current = 0
      if (eggTimerRef.current) window.clearTimeout(eggTimerRef.current)
      const EGG_MS = 7000
      eggTimerRef.current = window.setTimeout(() => {
        setEggActive(false)
        if (typeof onEggActiveChange === 'function') onEggActiveChange(false)
        try { window.dispatchEvent(new CustomEvent('easter-egg-changed', { detail: { active: false } })) } catch { }
      }, EGG_MS)
    }
  }

  function handleMouseEnter() {
    setCursorVisible(true)
    const ctx = audioCtxRef.current
    if (ctx && ctx.state !== 'running') {
      // Try resuming on first user gesture to eliminate first-click latency
      ctx.resume().catch(() => { })
    }
  }
  function handleMouseLeave() { setCursorVisible(false) }
  function handleMouseMove(e) {
    const el = portraitRef.current
    if (!el) return
    const r = el.getBoundingClientRect()
    setCursorPos({ x: e.clientX - r.left, y: e.clientY - r.top })
  }
  // Nota: el drag vertical para mover camY y el wheel para zoom se quitaron
  // porque sacaban al personaje del encuadre. El encuadre ahora es fijo.

  const handleCopy = async () => {
    const snippet = `{
  "intensity": ${lightIntensity},
  "angle": ${lightAngle},
  "penumbra": ${lightPenumbra},
  "posY": ${lightPosY},
  "posZ": ${lightPosZ},
  "color": "${lightColor}"
}`
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(snippet)
      } else {
        const ta = document.createElement('textarea')
        ta.value = snippet
        document.body.appendChild(ta)
        ta.select()
        document.execCommand('copy')
        document.body.removeChild(ta)
      }
      setCopied(true)
      setTimeout(() => setCopied(false), 1200)
    } catch (e) {
      console.warn(t('errors.copyFailed'), e)
    }
  }
  // Compute dynamic container classes depending on mode (iPad/Tesla should force compact layout)
  const containerClass = mode === 'hero'
    ? 'relative mx-auto flex items-center justify-center pt-1 min-[1101px]:pt-2 scale-[1.06] min-[1101px]:scale-[1.12] min-[1200px]:scale-[1.18] transition-transform duration-300 w-[min(86vw,780px)] aspect-square'
    : `fixed ${isCompactViewport ? 'left-4 bottom-4' : 'left-10 bottom-10'} flex gap-3 items-end`
  const containerStyle = mode === 'hero' ? { zIndex: 10 } : { zIndex }
  const lockCamera = mode === 'hero'

  // If in hero mode and a portal target exists, render into that container via DOM move
  useEffect(() => {
    if (mode !== 'hero') return
    try {
      const target = document.querySelector(portalTargetSelector)
      const el = containerRef.current
      if (!target || !el) return
      target.appendChild(el)
    } catch { }
  }, [mode, portalTargetSelector])

  return (
    // `visibility: hidden` con `paused`: la visibilidad SÍ se hereda a los
    // descendientes y les suprime los clicks — a diferencia de
    // pointer-events-none, que cualquier hijo con pointer-events-auto (el
    // hitbox del pill, el botón de poder) revierte. Con el retrato montado
    // detrás del boot preloader, esos hitbox invisibles quedaban ENCIMA del
    // ENTER en viewport compacto y se comían el click.
    <div ref={containerRef} className={`${containerClass} ${className}`} style={{ ...containerStyle, visibility: paused ? 'hidden' : undefined }} inert={inactivo || undefined} data-portrait-root>
      {/* Relative wrapper to position button outside portrait without masking */}
      {/* Mobile 20% smaller: 9rem→7.2rem, 13rem→10.4rem */}
      {/* OJO: la escala va en el TAMAÑO DE LAYOUT, no en un `transform`.
          Un transform en cualquier ancestro del <Canvas> de R3F rompe el
          retrato: R3F mide con getBoundingClientRect (que ya incluye el
          transform) y three.js hace gl.setSize(), que además escribe el ancho
          y alto del canvas en px. Ese canvas ya reducido lo vuelve a encoger
          el transform del ancestro → doble reducción, y el personaje queda
          chico y descuadrado dentro de la píldora. */}
      <div
        className="relative"
        style={{
          width: `${(isCompactViewport ? 7.2 : 12) * boxScale}rem`,
          height: `${(isCompactViewport ? 10.4 : 18) * boxScale}rem`,
          // El delay NO es decorativo: sin él el escalado arranca en el mismo
          // frame que el cambio de sección (montaje del DOM + ajuste de la
          // escena 3D), el momento más cargado del main thread, y la
          // interpolación se come los frames. Con ~200ms el retrato ya entró y
          // el encogimiento se lee como un beat propio.
          transition: 'width 520ms cubic-bezier(0.16, 1, 0.3, 1) 200ms, height 520ms cubic-bezier(0.16, 1, 0.3, 1) 200ms',
        }}
      >
        {/* `pointer-events-auto` fijo anulaba el pointer-events-none del wrapper
            de App con uiAnimPhase='hidden'. El retrato ahora monta detrás del
            boot preloader (warm-up), y sin el gate por `paused` el click al
            ENTER — misma esquina — golpeaba este hitbox invisible y sonaba el
            SFX del retrato. */}
        <div
          ref={portraitRef}
          className={`${paused ? 'pointer-events-none' : 'pointer-events-auto'} cursor-pointer absolute inset-0 rounded-full overflow-hidden border-[3px] border-white/[0.12] shadow-[0_4px_20px_rgba(0,0,0,0.4)] transform-gpu will-change-transform transition-transform duration-200 ease-out ${lockCamera ? '' : 'hover:scale-105'} ${eggActive ? 'bg-red-600' : 'bg-[#06061D]'}`}
          onClick={handlePortraitClick}
          onMouseEnter={lockCamera ? undefined : handleMouseEnter}
          onMouseLeave={lockCamera ? undefined : handleMouseLeave}
          onMouseMove={lockCamera ? undefined : handleMouseMove}
          aria-label={t('a11y.characterPortrait')}
          title=""
          style={{ cursor: 'none' }}
        >
          <Canvas
            // El retrato es un canvas chico (~150px), así que subir DPR cuesta
            // poco en absoluto pero quita el aspecto "basurilla" en pantallas 2x/3x.
            dpr={[1, isLowPerf ? 2 : 1.5]}
            orthographic
            camera={{ position: [0, camY, 10], zoom: effectiveCamZoom, near: -100, far: 100 }}
            // Pause rendering when hidden to save GPU resources; y hasta que el
            // warm-up termina (PortraitWarmRender).
            frameloop={(paused || !warmed) ? 'never' : 'always'}
            gl={{ antialias: false, powerPreference: 'high-performance', alpha: true, stencil: false, preserveDrawingBuffer: false }}
            onCreated={({ gl }) => {
              // Robust fallback: prevent getContextAttributes() === null (alpha null in postprocessing)
              try {
                // Avoid warning if WEBGL_lose_context doesn't exist
                try {
                  const ctx = gl?.getContext?.()
                  const ext = ctx?.getExtension?.('WEBGL_lose_context')
                  if (!ext) {
                    // @ts-ignore
                    gl.forceContextLoss = () => { }
                    // @ts-ignore
                    gl.forceContextRestore = () => { }
                  }
                } catch { }
                const orig = gl.getContextAttributes?.bind(gl)
                const cached = (typeof orig === 'function') ? orig() : null
                const safe = cached || {
                  alpha: true,
                  antialias: false,
                  depth: true,
                  stencil: false,
                  premultipliedAlpha: true,
                  preserveDrawingBuffer: false,
                  powerPreference: 'high-performance',
                  failIfMajorPerformanceCaveat: false,
                  desynchronized: false,
                }
                if (typeof orig === 'function') {
                  // @ts-ignore
                  gl.__cachedContextAttributes = safe
                  // @ts-ignore
                  gl.getContextAttributes = () => {
                    try {
                      const cur = orig()
                      return cur || safe
                    } catch {
                      return safe
                    }
                  }
                }
                // Parche real: `postprocessing` lee getContextAttributes() del
                // CONTEXTO NATIVO (gl.getContext()), no del wrapper THREE de
                // arriba. Sin esto, contexto perdido → null → TypeError en
                // cada rAF (EffectComposer de este retrato también usa Bloom/
                // DotScreen/Glitch/ChromaticAberration).
                hardenContextAttributes(gl)
              } catch { }
            }}
          >
            <ContextLossGuard setOk={setPortraitCtxOk} />
            {/* Sync ortho camera; in hero mode we fix it static */}
            <SyncOrthoCamera y={mode === 'hero' ? CAM_Y_MAX : camY} zoom={mode === 'hero' ? ZOOM_MAX : effectiveCamZoom} />
            {/* Ambient bajo + key direccional fuerte → el banding toon muestra
                el corte luz/sombra (igual que la escena principal). */}
            <ambientLight intensity={0.45} />
            <directionalLight intensity={1.5} position={[2, 4, 3]} />
            <CharacterModel modelRef={modelRef} glowVersion={glowVersion} goldSkinActive={goldSkinActive} />
            {/* Warm-up: compila los shaders del retrato mientras está pausado
                detrás del preloader, no en el frame del aterrizaje; y, entrando
                directo a una sección, antes de su primer cuadro. */}
            <PortraitWarmRender active={paused || !warmed} onDone={onWarmed} />
            {/* Normal-render exclusivo del personaje del retrato → EdgeInk. */}
            <CharacterNormalPass playerRef={modelRef} target={portraitNormalTexture} fixedScale resolutionScale={isLowPerf ? 0.9 : 1} />
            {mode !== 'hero' && !isTouchPrimary && (
              <CameraAim
                modelRef={modelRef}
                goldSkinActive={goldSkinActive}
                getPortraitCenter={getPortraitCenter}
                getPortraitRect={getPortraitRect}
              />)}
            <HeadNudge modelRef={modelRef} version={headNudgeV} />
            {/* Keep ortho camera facing forward */}
            <group position={[0, 0, 0]} />
            {/* Free camera: no forced lookAt; no shake for framing precision */}
            <PinBackLight
              modelRef={modelRef}
              intensity={lightIntensity}
              angle={lightAngle}
              penumbra={lightPenumbra}
              posY={lightPosY}
              posZ={lightPosZ}
              color={lightColor}
            />
            {/* Portrait post-processing composer */}
            {portraitCtxOk ? (
              <EffectComposer multisampling={0} resolutionScale={isLowPerf ? 0.9 : 0.8}>
                {/* Portrait bloom (needed after lowering glow intensity) */}
                <Bloom mipmapBlur intensity={0.85} luminanceThreshold={0.72} luminanceSmoothing={0.18} />
                {/* Toon ink lines de crease (mismo look que la escena principal).
                    El retrato no lleva hull: su silueta es el borde interno, que
                    va después del bloom (sin él, la silueta salía del Laplaciano:
                    de un pixel, gris y cortada). */}
                <EdgeInkEffect bufferRef={portraitNormalTexture} thickness={1.1} strength={0.9} threshold={0.3} soft={0.16} color={skinLineColor}
                  silhouette silhouetteWidth={2.4} silhouetteStrength={1} />
                {dotEnabled && (
                  <DotScreen
                    blendFunction={{
                      normal: BlendFunction.NORMAL,
                      multiply: BlendFunction.MULTIPLY,
                      screen: BlendFunction.SCREEN,
                      overlay: BlendFunction.OVERLAY,
                      softlight: BlendFunction.SOFT_LIGHT,
                      add: BlendFunction.ADD,
                      darken: BlendFunction.DARKEN,
                      lighten: BlendFunction.LIGHTEN,
                    }[(dotBlend || 'normal').toLowerCase()] || BlendFunction.NORMAL}
                    angle={dotAngle}
                    scale={dotScale}
                    center={[dotCenterX, dotCenterY]}
                    opacity={dotOpacity}
                  />
                )}
                {eggActive && (
                  <>
                    <ChromaticAberration offset={[0.012, 0.009]} />
                    <Glitch
                      delay={[0.02, 0.06]}
                      duration={[0.6, 1.4]}
                      strength={[1.0, 1.8]}
                      mode={GlitchMode.CONSTANT}
                      active
                      columns={0.006}
                    />
                  </>
                )}
              </EffectComposer>
            ) : null}
          </Canvas>
          {/* Custom slap cursor that follows the mouse inside the portrait */}
          <img
            src={`${import.meta.env.BASE_URL}slap.svg`}
            alt=""
            aria-hidden
            draggable="false"
            className="pointer-events-none select-none absolute"
            style={{
              left: `${cursorPos.x}px`,
              top: `${cursorPos.y}px`,
              width: '80px',
              height: '80px',
              transform: `translate(-50%, -50%) scale(${cursorScale})`,
              opacity: cursorVisible ? 1 : 0,
              transition: 'transform 90ms ease-out, opacity 120ms ease-out',
            }}
          />
          {/* Easter egg phrase overlay (text now lives in speech bubble; removed from portrait) */}
        </div>
        {/* Música — el botón del MEDIO de la columna del borde recto derecho
            (pincel arriba, en ShopCart.jsx; cámara abajo, en App.jsx). Antes
            era el rayo del poder; la música salió de la barra de abajo, que
            ahora tiene la bocina (Oscar, 2026-11-13). Porcentajes y no rem:
            sigue centrado en el borde aunque el retrato encoja en las
            secciones (la escala es de layout, así que mide 44 px siempre). */}
        {mode !== 'hero' && !isCompactViewport && onToggleMusic && (
          <button
            type="button"
            onClick={onToggleMusic}
            onMouseEnter={() => { try { playSfx('hover', { volume: 0.9 }) } catch { } }}
            className="absolute z-[1] h-11 w-11 grid place-items-center burbuja-vidrio tecla-amarilla"
            style={{ left: '100%', top: '50%', transform: 'translate(-50%, calc(-50% - var(--alto, 5px)))' }}
            aria-label={t('nav.music')}
            data-tip={t('nav.music')}
          >
            <IconoTinta nombre="nota" tam={32} />
          </button>
        )}
        {mode !== 'hero' && <PortraitGlobo compact={isCompactViewport} />}
      </div>
      {/* Light controls (interactive) */}
      {showUI && (
        <div className="pointer-events-auto select-none p-2 rounded-md bg-[#0d0714] border-2 border-white/[0.12] text-white w-52 space-y-2">
          <div className="text-xs font-semibold opacity-90">{t('portrait.uiTitle')}</div>
          {/* Camera */}
          <div className="text-[11px] font-medium opacity-80 mt-1">{t('portrait.labels.camera')}</div>
          <label className="block text-[11px] opacity-80">{t('portrait.labels.heightY')}: {camY.toFixed(2)}
            <input
              className="w-full"
              type="range"
              min={CAM_Y_MIN}
              max={CAM_Y_MAX}
              step="0.01"
              value={camY}
              onChange={(e) => setCamY(parseFloat(e.target.value))}
            />
          </label>
          <label className="block text-[11px] opacity-80">{t('portrait.labels.zoom')}: {Math.round(camZoom)}
            <input
              className="w-full"
              type="range"
              min={ZOOM_MIN}
              max={ZOOM_MAX}
              step="1"
              value={camZoom}
              onChange={(e) => setCamZoom(parseFloat(e.target.value))}
            />
          </label>
          <button
            type="button"
            className="mt-1 w-full py-1.5 text-[12px] rounded bg-white/10 hover:bg-white/20 transition-colors"
            onClick={async () => {
              const preset = JSON.stringify({ camY: parseFloat(camY.toFixed(2)), camZoom: Math.round(camZoom) }, null, 2)
              try { await navigator.clipboard.writeText(preset) } catch {
                const ta = document.createElement('textarea'); ta.value = preset; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); document.body.removeChild(ta)
              }
            }}
          >{t('portrait.copyCameraPreset')}</button>
          <div className="h-px bg-white/10 my-1" />
          <div className="text-[11px] font-medium opacity-80">{t('portrait.labels.light')}</div>
          <label className="block text-[11px] opacity-80">{t('portrait.labels.intensity')}: {lightIntensity.toFixed(1)}
            <input
              className="w-full"
              type="range"
              min="0"
              max="20"
              step="0.1"
              value={lightIntensity}
              onChange={(e) => setLightIntensity(parseFloat(e.target.value))}
            />
          </label>
          <label className="block text-[11px] opacity-80">{t('portrait.labels.angle')}: {lightAngle.toFixed(2)}
            <input
              className="w-full"
              type="range"
              min="0.1"
              max="1.0"
              step="0.01"
              value={lightAngle}
              onChange={(e) => setLightAngle(parseFloat(e.target.value))}
            />
          </label>
          <label className="block text-[11px] opacity-80">{t('portrait.labels.penumbra')}: {lightPenumbra.toFixed(2)}
            <input
              className="w-full"
              type="range"
              min="0"
              max="1"
              step="0.01"
              value={lightPenumbra}
              onChange={(e) => setLightPenumbra(parseFloat(e.target.value))}
            />
          </label>
          <div className="flex gap-2">
            <label className="flex-1 block text-[11px] opacity-80">{t('portrait.labels.heightY')}
              <input
                className="w-full"
                type="range"
                min="1.0"
                max="3.5"
                step="0.05"
                value={lightPosY}
                onChange={(e) => setLightPosY(parseFloat(e.target.value))}
              />
            </label>
            <label className="flex-1 block text-[11px] opacity-80">{t('portrait.labels.distZ')}
              <input
                className="w-full"
                type="range"
                min="-3.0"
                max="-0.2"
                step="0.02"
                value={lightPosZ}
                onChange={(e) => setLightPosZ(parseFloat(e.target.value))}
              />
            </label>
          </div>
          <div className="flex items-center justify-between text-[11px] opacity-80">
            <span>{t('portrait.labels.color')}</span>
            <input
              type="color"
              value={lightColor}
              onChange={(e) => setLightColor(e.target.value)}
              className="h-6 w-10 bg-transparent border-0 outline-none cursor-pointer"
            />
          </div>
          <button
            type="button"
            onClick={handleCopy}
            className="mt-1 w-full py-1.5 text-[12px] rounded bg-white/10 hover:bg-white/20 transition-colors"
          >
            {copied ? t('common.copied') : t('portrait.copyValues')}
          </button>
        </div>
      )}
    </div>
  )
}

// Model preload (with KTX2 support)
useGLTF.preload(`${import.meta.env.BASE_URL}character.glb`, true, true, extendGLTFLoaderKTX2)
