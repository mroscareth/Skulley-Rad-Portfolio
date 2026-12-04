import React, { Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { useGLTF, useAnimations } from '@react-three/drei'
import { EffectComposer, Bloom } from '@react-three/postprocessing'
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js'
import * as THREE from 'three'
import { extendGLTFLoaderKTX2, detectKTX2Support } from '../../lib/ktx2Setup.js'
import { applyToonBanding } from '../../lib/toonBanding.js'
import { applyCharacterSkinShader, materialTakesSkin, estiloCyborgFijo } from '../../lib/skinShaders.js'
import { URL_CYBORG, URL_MECHA, URL_IDLE, URL_MOCHILA, IDLE_DEL_JUEGO, comoIdle, conClipsDelBlend, ponerCyborg, ponerMecha, ponerReposoSkin, armarMochilaSola } from '../../lib/accesorios.js'
import { tickPantallaMochila } from '../../lib/mochilaTraductor.js'
import { hardenContextAttributes } from '../../lib/canvasSetup.js'
import CharacterNormalPass from '../fx/CharacterNormalPass.jsx'
import EdgeInkEffect from '../fx/EdgeInkEffect.jsx'
import LlamaMano from '../fx/LlamaMano.jsx'
import { AZUL_CYBORG } from './cyborgAzul.js'
import { getSkin } from '../../lib/skinRegistry.js'
import { COLORES_MECHA } from '../../lib/paletaCyborg.js'
import { compileAsyncSafe } from '../../lib/compileAsyncSafe.js'
import { compilarComposer } from '../../lib/compilarComposer.js'

// Mecha-Skulley en la tienda (Oscar, 2026-12-02: "quiero poner el modelo 3D dando vueltas… el usuario debe poder
// girarlo a voluntad también y después sigue girando en auto"). El mismo personaje del juego con su idle, la skin
// Cyborg fija (`modoFijo`: no le cambia la skin a quien visita), el toon, la tinta y la flama, sobre el azul de
// Customize. Gira solo; arrastrado de lado gira con el dedo o el mouse y, suelto, sigue con su inercia y a los
// `REANUDA_S` regresa a girar solo. Solo dibuja mientras se ve, y la ficha (`principal`) pausa a los de las tarjetas.
// Enseña sus dos variantes en un slideshow (Oscar, mismo día: "usamos ambos modelos en un slideshow", la Mecha
// primero): cada `CAMBIA_CADA_S` pasa a la otra con una vuelta rápida que la cambia a medio giro, aplastándose tantito;
// los puntos (en la ficha, las dos muestras de Customize) escogen una. Cada visor lleva sus propios uniforms de la
// variante (`estiloCyborgFijo`: los colores de fábrica de la Mecha), así que cambiarla no compila nada.
// El mismo visor enseña la mochila de Argus (`modelo="mochila"`; Oscar, 2026-12-03: "que sea igual un objeto 3D que
// el usuario puede girar también, porque tenemos unas imágenes horrendas"): la mochila sola, con los tirantes como
// los trae puestos y la carita de su pantalla haciendo caras (tickPantallaMochila), empezando con la pantalla al frente.

const AUTO = 0.58 // rad/s: una vuelta en ~11 s, como el video que reemplaza
const GIRO_POR_PX = 0.012
const REANUDA_S = 1.4
const VEL_MAX = 5
const PIEZAS_CYBORG = /^Egg_Cyborg/
const VARIANTES = [
  { id: 'mecha', label: 'Mecha', muestra: `linear-gradient(135deg, ${COLORES_MECHA.base} 0% 50%, ${COLORES_MECHA.sec} 50% 100%)` },
  { id: 'oxido', label: 'Rusted', muestra: getSkin('cyborg')?.swatch },
]
const CAMBIA_CADA_S = 6
const VUELTA_S = 0.8
// sin el HDRI de la escena: más luz que el retrato para que el cromo se vea plateado, como en el juego
const LUZ = { ambiente: 0.9, key: 2.1, relleno: 0.6 }

// La ficha abierta pausa los visores de las tarjetas de atrás
let principales = 0
const oyentes = new Set()
const avisar = () => oyentes.forEach((f) => f(principales))

function Modelo({ grupoRef, alListo, alArmar, estilo }) {
  const { gl } = useThree()
  const base = useGLTF(`${import.meta.env.BASE_URL}character.glb`, true, true, extendGLTFLoaderKTX2)
  const idle = useGLTF(URL_IDLE, true)
  const idleJuego = useGLTF(IDLE_DEL_JUEGO?.url || URL_IDLE, true)
  const cyborg = useGLTF(URL_CYBORG, true)
  const mecha = useGLTF(URL_MECHA, true)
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
    try { ponerMecha(escena, mecha) } catch { }
    // las piezas de la variante Mecha y lo que tapan: se prenden con la variante que se enseña (ver abajo)
    const deMecha = [], tapadasMecha = []
    escena.traverse((o) => {
      if (!o.isMesh) return
      o.frustumCulled = false
      // las piezas de la skin se ven; lo que reemplazan (el pelo, el ojo izquierdo, el antebrazo derecho), no
      const tapa = o.userData?.ocultaCon
      const ids = Array.isArray(tapa) ? tapa : tapa ? [tapa] : []
      if (ids.includes('cyborg')) o.visible = false
      else if (ids.includes('cyborgMecha')) tapadasMecha.push(o)
      if (o.userData?.accesorio && !PIEZAS_CYBORG.test(o.name)) o.visible = false
      if (o.userData?.accesorio === 'cyborgMecha') deMecha.push(o)
      const toon = (mm) => {
        if (!mm?.isMaterial) return mm
        // el líquido de los tubos lleva su propio shader (accesorios.js): tal cual
        if (mm.userData?.materialPropio) return mm
        if (mm.name && /pupil/i.test(mm.name)) return new THREE.MeshBasicMaterial({ color: 0x000000, toneMapped: false })
        const m = mm.clone()
        m.transparent = false
        m.opacity = 1
        m.depthWrite = true
        m.userData = { ...(m.userData || {}), __portraitMaterial: true }
        if ('metalness' in m) {
          if ('envMapIntensity' in m) m.envMapIntensity = 0.5
          if (materialTakesSkin(m)) { try { applyCharacterSkinShader(m, { modoFijo: 9, cyborg: estilo }) } catch { } }
          applyToonBanding(m, { steps: 2, minBand: 0.04, bandIndirect: true, especularDuro: true })
        }
        return m
      }
      o.material = Array.isArray(o.material) ? o.material.map(toon) : toon(o.material)
    })
    return { escena, deMecha, tapadasMecha }
  }, [base, cyborg, mecha])
  // la variante que se ve cambia a medio giro (estilo.uCyborgVar): sus piezas con ella
  useFrame(() => {
    const m = (estilo?.uCyborgVar?.value ?? 0) > 0.5
    for (const o of armado.deMecha) o.visible = m
    for (const o of armado.tapadasMecha) o.visible = !m
  })

  // ya armado, se compila en paralelo antes del primer cuadro (Precalienta)
  useEffect(() => { alArmar?.(armado.escena) }, [armado, alArmar])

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
  // la pinza gira de vez en cuando (lib/giroPinza.js), después del mixer; aterriza en un tiempo del idle funky. Antes
  // del mixer, el brazo regresa a lo que dejó la animación
  useFrame(() => { armado.escena.userData.giroPinza?.restaurar() }, -2)
  useFrame((_, dt) => {
    const a = actions?.['root|root|Iddle']
    armado.escena.userData.giroPinza?.paso(dt, { ritmo: a && IDLE_DEL_JUEGO ? { t: a.time, fase: 20 / 30, periodo: 40 / 30, escala: 1 } : null })
    // los tubos de la nuca siguen al cuello y la cabeza (lib/tubosCyborg.js)
    armado.escena.userData.tubosCyborg?.paso()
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
  }, -1)

  return (
    <>
      <primitive object={armado.escena} />
      <LlamaMano raiz={armado.escena} />
    </>
  )
}

// La mochila de Argus sola (accesorios.js, armarMochilaSola), con el toon de Skulley y su pantalla animada.
function ModeloMochila({ alListo, alArmar }) {
  const gltf = useGLTF(URL_MOCHILA, true)
  const armado = useMemo(() => {
    const escena = new THREE.Group()
    const malla = armarMochilaSola(gltf)
    if (!malla) return { escena }
    for (const m of Array.isArray(malla.material) ? malla.material : [malla.material]) {
      if (m && 'metalness' in m) applyToonBanding(m, { steps: 2, minBand: 0.04, bandIndirect: true, especularDuro: true })
    }
    escena.add(malla)
    // lo que mide de alto y lo que ocupa girando (el doble de lo más lejos que llega del eje)
    const pos = malla.geometry.attributes.position
    let r = 0
    for (let i = 0; i < pos.count; i++) r = Math.max(r, Math.hypot(pos.getX(i), pos.getZ(i)))
    const caja = malla.geometry.boundingBox
    return { escena, alto: (caja.max.y - caja.min.y) * 1.08, centroY: (caja.max.y + caja.min.y) / 2, ancho: 2 * r * 1.04 }
  }, [gltf])
  useEffect(() => { alArmar?.(armado.escena); if (armado.alto) alListo(armado) }, [armado, alListo, alArmar])
  useFrame(() => tickPantallaMochila())
  return <primitive object={armado.escena} />
}

// El giro: solo, con la inercia del arrastre, y la vuelta del cambio de variante (la variante nueva a medio giro)
function Giro({ grupoRef, estado, estilo }) {
  useFrame((_, dt) => {
    const S = estado.current
    const d = Math.min(dt, 0.1)
    if (!S.arrastra) {
      const quieto = performance.now() - S.suelto > REANUDA_S * 1000
      const meta = quieto && S.auto !== false ? AUTO : 0
      S.vel += (meta - S.vel) * (1 - Math.exp(-d * (quieto ? 1.6 : 3.2)))
      S.giro += S.vel * d
    }
    let extra = 0, aplasta = 0
    const T = S.cambio
    if (T) {
      const p = Math.min(1, (performance.now() - T.t0) / (VUELTA_S * 1000))
      extra = (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2) * Math.PI * 2
      aplasta = Math.sin(Math.PI * p)
      if (p >= 0.5 && estilo) estilo.uCyborgVar.value = T.a
      if (p >= 1) S.cambio = null
    }
    const g = grupoRef.current
    if (g) {
      g.rotation.y = S.giro + extra
      g.scale.set(1 + 0.04 * aplasta, 1 - 0.06 * aplasta, 1 + 0.04 * aplasta)
    }
  }, -1)
  return null
}

// Cada visor es un canvas propio y nada de lo que compila un canvas le sirve a otro: el primer cuadro compilaba de
// golpe sus programas (el shader de la skin, el toon, la flama, las normales de la tinta y el bloom) y la tienda se
// congelaba ~0.7 s al llegar a la tarjeta (medido el 2026-12-03). Ya armado el modelo, se compila la escena (con un
// render target: se dibuja en el buffer del composer), los pases del composer y las normales de la tinta (el
// precalentado de CharacterNormalPass), todo en paralelo, y hasta entonces el canvas no dibuja ni se ve.
const esperar = (f, tope) => new Promise((resolve) => {
  const t0 = performance.now()
  const paso = () => (f() || performance.now() - t0 > tope ? resolve(f()) : requestAnimationFrame(paso))
  paso()
})
function Precalienta({ escena, composerRef, tinta, alListo }) {
  const { gl, scene, camera } = useThree()
  useEffect(() => {
    if (!escena) return undefined
    let vivo = true
    const rt = new THREE.WebGLRenderTarget(4, 4)
    ;(async () => {
      // un cuadro del navegador: que monten la flama y el composer, que van después del modelo
      await new Promise((r) => requestAnimationFrame(() => r()))
      if (!vivo) return
      const promesas = [compileAsyncSafe(gl, scene, camera, 10000, rt)]
      try { await esperar(() => composerRef.current?.passes?.length, 2000) } catch { }
      if (composerRef.current) promesas.push(compilarComposer(gl, camera, composerRef.current, rt))
      try { await Promise.all(promesas) } catch { }
      try { await (await esperar(() => tinta.precalentado, 3000)) } catch { }
      rt.dispose()
      if (vivo) alListo()
    })()
    return () => { vivo = false }
  }, [escena, gl, scene, camera, composerRef, tinta, alListo])
  return null
}

// La cámara ortográfica (como Customize) con Skulley entero y al centro, en cualquier proporción del marco.
// `reserva`: los px de arriba que ocupa la cinta del producto; Skulley va centrado en lo que queda debajo.
function Encuadre({ armado, reserva = 0, enfoque = null }) {
  const { camera, size } = useThree()
  // en la página de revisión (cyborg.html): la cámara pegada a la pinza
  const mano = useMemo(() => (enfoque === 'cabeza' ? armado?.escena.getObjectByName('headx')
    : armado?.escena.getObjectByName('cyborg_muneca') || armado?.escena.getObjectByName('handr')), [armado, enfoque])
  const pm = useMemo(() => new THREE.Vector3(), [])
  useFrame(() => {
    if (!enfoque || !mano) return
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
    // de alto, lo libre casi completo; de ancho, lo que ocupa girando (Skulley con los brazos y la flama, ~0.6 del alto)
    camera.zoom = Math.min((libre * 0.96) / alto, (size.width * 0.92) / (armado.ancho || alto * 0.6))
    const y = centroY + reserva / 2 / camera.zoom
    camera.position.set(0, y, 10)
    camera.lookAt(0, y, 0)
    camera.updateProjectionMatrix()
  }, [armado, camera, size, reserva])
  return null
}

export default function SkulleyCyborg3D({ modelo = 'cyborg', principal = false, className = '', etiqueta = 'Mecha-Skulley', reserva = 0, enfoque = null, giroAuto = true, slideshow: conSlideshow = true }) {
  const esMochila = modelo === 'mochila'
  const slideshow = conSlideshow && !esMochila
  const cajaRef = useRef(null)
  const grupoRef = useRef(null)
  const tinta = useMemo(() => ({ current: null, scale: 1 }), [])
  // la mochila empieza con la pantalla al frente (en reposo ve hacia la espalda de Skulley)
  const estado = useRef({ giro: esMochila ? Math.PI - 0.5 : -0.35, vel: AUTO, arrastra: false, suelto: -1e9, x: 0, t: 0, movio: 0 })
  estado.current.auto = giroAuto
  if (!giroAuto && estado.current.vel === AUTO) estado.current.vel = 0
  const [armado, setArmado] = useState(null)
  // el modelo armado y si ya se compiló todo (Precalienta): antes de eso el canvas no dibuja ni se ve
  const [escenaArmada, setEscenaArmada] = useState(null)
  const [listo, setListo] = useState(false)
  const alListo = React.useCallback(() => setListo(true), [])
  const composerRef = useRef(null)
  const [visible, setVisible] = useState(false)
  const [tapado, setTapado] = useState(false)
  // la variante que se enseña (VARIANTES: la Mecha primero) y sus uniforms
  const [slide, setSlide] = useState(0)
  const estilo = useMemo(() => estiloCyborgFijo(slideshow ? VARIANTES[0].id : 'oxido'), [slideshow])
  const primerSlide = useRef(true)
  useEffect(() => {
    if (primerSlide.current) { primerSlide.current = false; return }
    estado.current.cambio = { t0: performance.now(), a: VARIANTES[slide].id === 'mecha' ? 1 : 0 }
  }, [slide])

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

  const corre = visible && !tapado && listo
  // pasa a la otra variante cada CAMBIA_CADA_S mientras se ve (escoger una vuelve a contar)
  useEffect(() => {
    if (!slideshow || !corre) return undefined
    const id = setTimeout(() => setSlide((n) => (n + 1) % VARIANTES.length), CAMBIA_CADA_S * 1000)
    return () => clearTimeout(id)
  }, [slideshow, corre, slide])
  const escoge = (e, i) => {
    e.stopPropagation()
    e.preventDefault()
    if (i !== slide) setSlide(i)
  }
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
        style={{ position: 'absolute', inset: 0, pointerEvents: 'none', opacity: listo && armado ? 1 : 0, transition: 'opacity 0.3s ease-out' }}
      >
        <ambientLight intensity={LUZ.ambiente} />
        <directionalLight intensity={LUZ.key} position={[2, 4, 3]} />
        <directionalLight intensity={LUZ.relleno} position={[-3, 2, 2]} />
        <group ref={grupoRef}>
          <Suspense fallback={null}>
            {esMochila ? <ModeloMochila alListo={setArmado} alArmar={setEscenaArmada} /> : <Modelo grupoRef={grupoRef} alListo={setArmado} alArmar={setEscenaArmada} estilo={estilo} />}
          </Suspense>
        </group>
        <Giro grupoRef={grupoRef} estado={estado} estilo={esMochila ? null : estilo} />
        <Encuadre armado={armado} reserva={reserva} enfoque={esMochila ? null : enfoque} />
        <CharacterNormalPass playerRef={grupoRef} target={tinta} fixedScale allMeshes={esMochila} prewarm />
        <Precalienta escena={escenaArmada} composerRef={composerRef} tinta={tinta} alListo={alListo} />
        <EffectComposer ref={composerRef} multisampling={0}>
          <Bloom mipmapBlur intensity={0.85} luminanceThreshold={0.72} luminanceSmoothing={0.18} />
          <EdgeInkEffect bufferRef={tinta} thickness={1.1} strength={0.9} threshold={0.3} soft={0.16} silhouette silhouetteWidth={2.4} silhouetteStrength={1} />
        </EffectComposer>
      </Canvas>
      {/* qué variante se ve: en la tarjeta, los puntos del slideshow de fotos; en la ficha, las muestras de Customize.
          No arrastran ni abren la ficha. */}
      {slideshow && (
        <div
          className={`absolute left-1/2 -translate-x-1/2 z-[5] flex items-center ${principal ? 'bottom-5 gap-3' : 'bottom-3 gap-1.5'}`}
          role="group"
          aria-label="Mecha-Skulley"
          onPointerDown={(e) => { e.stopPropagation(); estado.current.movio = 0 }}
        >
          {VARIANTES.map((v, i) => (principal ? (
            <button
              key={v.id}
              type="button"
              onClick={(e) => escoge(e, i)}
              aria-pressed={i === slide}
              aria-label={v.label}
              data-tip={v.label}
              className={`block w-9 h-9 rounded-full border-2 transition-all shadow-elev-sm ${i === slide ? 'border-white scale-110' : 'border-white/30 hover:border-white/70'}`}
              style={{ background: v.muestra }}
            />
          ) : (
            <button
              key={v.id}
              type="button"
              onClick={(e) => escoge(e, i)}
              aria-pressed={i === slide}
              aria-label={v.label}
              className={`h-1.5 rounded-full transition-all ${i === slide ? 'w-5 bg-white' : 'w-1.5 bg-white/45 hover:bg-white/80'}`}
            />
          )))}
        </div>
      )}
    </div>
  )
}
