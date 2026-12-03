import React, { Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { useGLTF, useAnimations } from '@react-three/drei'
import { EffectComposer, Bloom } from '@react-three/postprocessing'
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js'
import * as THREE from 'three'
import { extendGLTFLoaderKTX2, detectKTX2Support } from '../../lib/ktx2Setup.js'
import { applyToonBanding } from '../../lib/toonBanding.js'
import { applyCharacterSkinShader, materialTakesSkin } from '../../lib/skinShaders.js'
import { URL_CYBORG, URL_IDLE, IDLE_DEL_JUEGO, comoIdle, conClipsDelBlend, ponerCyborg, ponerReposoSkin } from '../../lib/accesorios.js'
import { hardenContextAttributes } from '../../lib/canvasSetup.js'
import CharacterNormalPass from '../fx/CharacterNormalPass.jsx'
import EdgeInkEffect from '../fx/EdgeInkEffect.jsx'
import LlamaMano from '../fx/LlamaMano.jsx'
import { AZUL_CYBORG } from './cyborgAzul.js'

// Skulley Cyborg en la tienda (Oscar, 2026-12-02: "quiero poner el modelo 3D dando vueltas… el usuario debe poder
// girarlo a voluntad también y después sigue girando en auto"). El mismo personaje del juego con su idle, la skin
// Cyborg fija (`modoFijo`: no le cambia la skin a quien visita), el toon, la tinta y la flama, sobre el azul de
// Customize. Gira solo; arrastrado de lado gira con el dedo o el mouse y, suelto, sigue con su inercia y a los
// `REANUDA_S` regresa a girar solo. Solo dibuja mientras se ve, y la ficha (`principal`) pausa a los de las tarjetas.

const AUTO = 0.58 // rad/s: una vuelta en ~11 s, como el video que reemplaza
const GIRO_POR_PX = 0.012
const REANUDA_S = 1.4
const VEL_MAX = 5
const PIEZAS_CYBORG = /^Egg_Cyborg/
// sin el HDRI de la escena: más luz que el retrato para que el cromo se vea plateado, como en el juego
const LUZ = { ambiente: 0.9, key: 2.1, relleno: 0.6 }

// La ficha abierta pausa los visores de las tarjetas de atrás
let principales = 0
const oyentes = new Set()
const avisar = () => oyentes.forEach((f) => f(principales))

function Modelo({ grupoRef, estado, alListo }) {
  const { gl } = useThree()
  const base = useGLTF(`${import.meta.env.BASE_URL}character.glb`, true, true, extendGLTFLoaderKTX2)
  const idle = useGLTF(URL_IDLE, true)
  const idleJuego = useGLTF(IDLE_DEL_JUEGO?.url || URL_IDLE, true)
  const cyborg = useGLTF(URL_CYBORG, true)
  useEffect(() => { detectKTX2Support(gl) }, [gl])

  const armado = useMemo(() => {
    const escena = SkeletonUtils.clone(base.scene)
    // lo que Player le cuelga a la escena del GLB en caché (los hulls del contorno) no viaja
    const fuera = []
    escena.traverse((o) => {
      const m = Array.isArray(o.material) ? o.material[0] : o.material
      if ((o.name && o.name.endsWith('_outline')) || (o.isSkinnedMesh && m?.side === THREE.BackSide && m?.type === 'MeshBasicMaterial') || (o.isSkinnedMesh && o.renderOrder === -1)) fuera.push(o)
    })
    for (const o of fuera) o.parent?.remove(o)
    try { ponerReposoSkin(escena) } catch { }
    try { ponerCyborg(escena, cyborg) } catch { }
    escena.traverse((o) => {
      if (!o.isMesh) return
      o.frustumCulled = false
      // las piezas de la skin se ven; lo que reemplazan (el pelo, el ojo izquierdo, el antebrazo derecho), no
      const tapa = o.userData?.ocultaCon
      const ids = Array.isArray(tapa) ? tapa : tapa ? [tapa] : []
      if (ids.includes('cyborg')) o.visible = false
      if (o.userData?.accesorio && !PIEZAS_CYBORG.test(o.name)) o.visible = false
      const toon = (mm) => {
        if (!mm?.isMaterial) return mm
        if (mm.name && /pupil/i.test(mm.name)) return new THREE.MeshBasicMaterial({ color: 0x000000, toneMapped: false })
        const m = mm.clone()
        m.transparent = false
        m.opacity = 1
        m.depthWrite = true
        m.userData = { ...(m.userData || {}), __portraitMaterial: true }
        if ('metalness' in m) {
          if ('envMapIntensity' in m) m.envMapIntensity = 0.5
          if (materialTakesSkin(m)) { try { applyCharacterSkinShader(m, { modoFijo: 9 }) } catch { } }
          applyToonBanding(m, { steps: 2, minBand: 0.04, bandIndirect: true, especularDuro: true })
        }
        return m
      }
      o.material = Array.isArray(o.material) ? o.material.map(toon) : toon(o.material)
    })
    return { escena }
  }, [base, cyborg])

  // el idle del juego (el funky), como en el video
  const clips = useMemo(
    () => conClipsDelBlend(base.animations, idle, comoIdle(idleJuego)).map((c) => c.clone()),
    [base, idle, idleJuego],
  )
  const { actions } = useAnimations(clips, armado.escena)
  useEffect(() => {
    const a = actions?.['root|root|Iddle']
    a?.reset().play()
    return () => { a?.stop() }
  }, [actions])
  // la pinza gira de vez en cuando (lib/giroPinza.js), después del mixer; aterriza en un tiempo del idle funky
  useFrame((_, dt) => {
    const a = actions?.['root|root|Iddle']
    armado.escena.userData.giroPinza?.paso(dt, { ritmo: a && IDLE_DEL_JUEGO ? { t: a.time, fase: 20 / 30, periodo: 40 / 30, escala: 1 } : null })
  })

  // El alto se mide ya en el idle (Oscar: "el personaje se ve diminuto": la pose de reposo es ~9 % más alta que el
  // idle, que se agacha), con lo que se ve: el cuerpo y las piezas de la skin. Mientras, no se dibuja.
  const medido = useRef(0)
  useFrame(() => {
    const g = grupoRef.current
    if (medido.current > 2) return
    if (g) g.visible = false
    if (++medido.current < 3) return
    armado.escena.updateMatrixWorld(true)
    const caja = new THREE.Box3()
    const b = new THREE.Box3()
    armado.escena.traverse((o) => {
      if (!o.isSkinnedMesh || !o.visible || !/^(Skull|Egg_)/.test(o.name)) return
      o.computeBoundingBox()
      caja.union(b.copy(o.boundingBox).applyMatrix4(o.matrixWorld))
    })
    // un 4 % de aire para el rebote del idle
    const medida = { ...armado, alto: Math.max(0.1, (caja.max.y - caja.min.y) * 1.04), centroY: (caja.max.y + caja.min.y) / 2 }
    if (g) g.visible = true
    alListo(medida)
    if (import.meta.env.DEV) (window.__skulley3d ||= []).push(medida)
  }, -2)

  // el tiempo de la skin (su óxido no se mueve, pero el shader lo lee) y el giro
  const mats = useMemo(() => {
    const l = []
    armado.escena.traverse((o) => {
      if (!o.isMesh) return
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) if (m?.userData?.__skinShaded) l.push(m)
    })
    return l
  }, [armado])
  useFrame((st, dt) => {
    const t = st.clock.elapsedTime
    for (const m of mats) { const u = m.userData.__skinUniforms; if (u?.uSkinTime) u.uSkinTime.value = t }
    const S = estado.current
    const d = Math.min(dt, 0.1)
    if (!S.arrastra) {
      const quieto = performance.now() - S.suelto > REANUDA_S * 1000
      const meta = quieto && S.auto !== false ? AUTO : 0
      S.vel += (meta - S.vel) * (1 - Math.exp(-d * (quieto ? 1.6 : 3.2)))
      S.giro += S.vel * d
    }
    if (grupoRef.current) grupoRef.current.rotation.y = S.giro
  }, -1)

  return (
    <>
      <primitive object={armado.escena} />
      <LlamaMano raiz={armado.escena} />
    </>
  )
}

// La cámara ortográfica (como Customize) con Skulley entero y al centro, en cualquier proporción del marco.
// `reserva`: los px de arriba que ocupa la cinta del producto; Skulley va centrado en lo que queda debajo.
function Encuadre({ armado, reserva = 0, enfoque = null }) {
  const { camera, size } = useThree()
  // en la página de revisión (cyborg.html): la cámara pegada a la pinza
  const mano = useMemo(() => armado?.escena.getObjectByName('cyborg_muneca') || armado?.escena.getObjectByName('handr'), [armado])
  const pm = useMemo(() => new THREE.Vector3(), [])
  useFrame(() => {
    if (enfoque !== 'pinza' || !mano) return
    mano.getWorldPosition(pm)
    camera.zoom = (size.height * 0.85) / (armado.alto * 0.34)
    camera.position.set(pm.x, pm.y - armado.alto * 0.06, 10)
    camera.lookAt(pm.x, pm.y - armado.alto * 0.06, 0)
    camera.updateProjectionMatrix()
  }, -0.5)
  useEffect(() => {
    if (!armado || enfoque) return
    const { alto, centroY } = armado
    const libre = Math.max(40, size.height - reserva)
    // de alto, lo libre casi completo; de ancho, lo que ocupa girando con los brazos y la flama
    camera.zoom = Math.min((libre * 0.96) / alto, (size.width * 0.92) / (alto * 0.6))
    const y = centroY + reserva / 2 / camera.zoom
    camera.position.set(0, y, 10)
    camera.lookAt(0, y, 0)
    camera.updateProjectionMatrix()
  }, [armado, camera, size, reserva])
  return null
}

export default function SkulleyCyborg3D({ principal = false, className = '', etiqueta = 'Skulley Cyborg', reserva = 0, enfoque = null, giroAuto = true }) {
  const cajaRef = useRef(null)
  const grupoRef = useRef(null)
  const tinta = useMemo(() => ({ current: null, scale: 1 }), [])
  const estado = useRef({ giro: -0.35, vel: AUTO, arrastra: false, suelto: -1e9, x: 0, t: 0, movio: 0 })
  estado.current.auto = giroAuto
  if (!giroAuto && estado.current.vel === AUTO) estado.current.vel = 0
  const [armado, setArmado] = useState(null)
  const [visible, setVisible] = useState(false)
  const [tapado, setTapado] = useState(false)

  useEffect(() => {
    const el = cajaRef.current
    if (!el || typeof IntersectionObserver === 'undefined') { setVisible(true); return undefined }
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting), { rootMargin: '120px' })
    io.observe(el)
    return () => io.disconnect()
  }, [])
  useEffect(() => {
    if (principal) {
      principales++
      avisar()
      return () => { principales--; avisar() }
    }
    const f = (n) => setTapado(n > 0)
    oyentes.add(f)
    f(principales)
    return () => { oyentes.delete(f) }
  }, [principal])

  const cursor = (state) => { try { window.dispatchEvent(new CustomEvent('camera-grab', { detail: { state } })) } catch { } }
  useEffect(() => () => cursor(''), [])
  const S = estado.current
  const alBajar = (e) => {
    if (e.button != null && e.button !== 0) return
    S.arrastra = true
    S.x = e.clientX
    S.t = performance.now()
    S.movio = 0
    try { e.currentTarget.setPointerCapture(e.pointerId) } catch { }
    cursor('grabbing')
  }
  const alMover = (e) => {
    if (!S.arrastra) return
    const dx = e.clientX - S.x
    const ahora = performance.now()
    const dt = Math.max(16, ahora - S.t) / 1000
    S.x = e.clientX
    S.t = ahora
    S.movio += Math.abs(dx)
    S.giro += dx * GIRO_POR_PX
    // la inercia con la que sale al soltarlo, con tope: un jalón no lo deja girando como ventilador
    S.vel = THREE.MathUtils.clamp(THREE.MathUtils.lerp(S.vel, (dx * GIRO_POR_PX) / dt, 0.5), -VEL_MAX, VEL_MAX)
  }
  const alSoltar = (e) => {
    if (!S.arrastra) return
    S.arrastra = false
    S.suelto = performance.now()
    // si lo soltó quieto, no sale disparado
    if (performance.now() - S.t > 80) S.vel = 0
    try { e.currentTarget.releasePointerCapture(e.pointerId) } catch { }
    cursor('grab')
  }

  const corre = visible && !tapado
  return (
    <div
      ref={cajaRef}
      className={`skulley3d ${className}`}
      style={{ background: AZUL_CYBORG }}
      role="img"
      aria-label={etiqueta}
      onPointerDown={alBajar}
      onPointerMove={alMover}
      onPointerUp={alSoltar}
      onPointerCancel={alSoltar}
      onPointerEnter={() => cursor('grab')}
      onPointerLeave={() => { if (!S.arrastra) cursor('') }}
      // un arrastre no abre la ficha (la tarjeta entera es el botón)
      onClickCapture={(e) => { if (S.movio > 6) { e.stopPropagation(); e.preventDefault() } }}
    >
      <Canvas
        orthographic
        dpr={[1, 1.75]}
        camera={{ position: [0, 1, 10], zoom: 100, near: -100, far: 100 }}
        frameloop={corre ? 'always' : 'never'}
        gl={{ antialias: false, alpha: true, stencil: false, powerPreference: 'high-performance' }}
        onCreated={({ gl }) => { try { hardenContextAttributes(gl) } catch { } }}
        style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}
      >
        <ambientLight intensity={LUZ.ambiente} />
        <directionalLight intensity={LUZ.key} position={[2, 4, 3]} />
        <directionalLight intensity={LUZ.relleno} position={[-3, 2, 2]} />
        <group ref={grupoRef}>
          <Suspense fallback={null}>
            <Modelo grupoRef={grupoRef} estado={estado} alListo={setArmado} />
          </Suspense>
        </group>
        <Encuadre armado={armado} reserva={reserva} enfoque={enfoque} />
        <CharacterNormalPass playerRef={grupoRef} target={tinta} fixedScale />
        <EffectComposer multisampling={0}>
          <Bloom mipmapBlur intensity={0.85} luminanceThreshold={0.72} luminanceSmoothing={0.18} />
          <EdgeInkEffect bufferRef={tinta} thickness={1.1} strength={0.9} threshold={0.3} soft={0.16} silhouette silhouetteWidth={2.4} silhouetteStrength={1} />
        </EffectComposer>
      </Canvas>
    </div>
  )
}
