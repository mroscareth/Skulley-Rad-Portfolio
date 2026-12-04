import React, { useEffect, useMemo, useRef, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import { useGLTF } from '@react-three/drei'
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js'
import * as THREE from 'three'
import { applyToonBanding } from '../../lib/toonBanding.js'
import { extendGLTFLoaderKTX2 } from '../../lib/ktx2Setup.js'
import { URL_IDLES, URL_GUITARRA, URL_PUA, CLIP_IDLE, SOLOS_GUITARRA, tiemposSolo } from '../../lib/siestaSkulley.js'
import { URL_IDLE, URL_CYBORG, URL_MECHA, IDLE_DEL_JUEGO, CAMINAR_DEL_JUEGO, CORRER_DEL_JUEGO, conClipsDelBlend, tapadoPorProp } from '../../lib/accesoriosEstado.js'
import { crearGuitarraSolo } from '../../lib/guitarraSolo.js'
import { ponerGuitarra, ponerCyborg, ponerMecha, ponerReposoSkin } from '../../lib/accesorios.js'
import { estiloCyborg, CYBORG_ESTILO_EVENT } from '../../lib/paletaCyborg.js'
import { activateSkinShader, applySkinColorsToScene } from '../../lib/characterSkin.js'
import { applyCharacterSkinShader, materialTakesSkin } from '../../lib/skinShaders.js'
import { getSkin } from '../../lib/skinRegistry.js'
import LlamaMano from '../fx/LlamaMano.jsx'
import { ZoidianModel } from '../ZoidianNPC.jsx'
import DroneModel from '../drone/DroneModel.jsx'
import AlienModel, { CLIPS_ALIEN, CLIPS_BUCLE as BUCLE_ALIEN } from '../alien/AlienModel.jsx'

// Los personajes del visor de animaciones. Cada modelo recibe `reloj` ({ clip, t }: el clip y
// el segundo exacto que se ve) y, ya cargado, avisa con `alListo` qué clips tiene, cuánto mide
// y cómo encontrar los huesos que siguen las cámaras.

export const FPS = 30

// Dirección de la cámara (desde lo que sigue) y distancia en altos del personaje. Todos ven a +Z.
const TOMAS_CUERPO = {
  frente: { nombre: 'Frente', dir: [0, 0.22, 1], dist: 2.8 },
  tresCuartos: { nombre: 'Tres cuartos', dir: [0.8, 0.28, 1], dist: 2.8 },
  izq: { nombre: 'Su izquierda', dir: [1, 0.15, 0.08], dist: 2.8 },
  der: { nombre: 'Su derecha', dir: [-1, 0.15, 0.08], dist: 2.8 },
  atras: { nombre: 'Atrás', dir: [0, 0.25, -1], dist: 2.8 },
  arriba: { nombre: 'Arriba', dir: [0.02, 1, 0.14], dist: 3.1 },
}
const TOMAS_CERCA = {
  cara: { nombre: 'Cara', dir: [0.25, 0.08, 1], dist: 0.7, sigue: 'cara' },
  manoL: { nombre: 'Mano izquierda', dir: [0.6, 0.35, 1], dist: 0.6, sigue: 'manoL' },
  manoR: { nombre: 'Mano derecha', dir: [-0.6, 0.35, 1], dist: 0.6, sigue: 'manoR' },
}

// Pone una acción en un segundo exacto (el mixer no corre solo).
function posar(armado, reloj) {
  const a = armado.acciones[reloj.clip]
  if (!a) return null
  if (armado.activa !== a) {
    armado.mixer.stopAllAction()
    a.reset().play()
    a.paused = false
    armado.activa = a
  }
  a.time = reloj.t
  armado.mixer.update(0)
  return a
}

function useAvisarListo(alListo, datos) {
  const avisado = useRef(false)
  useEffect(() => {
    if (datos && !avisado.current) { avisado.current = true; alListo(datos) }
  }, [datos, alListo])
}

// ---------------------------------------------------------------- Skulley

// Lo que usa el sitio hoy (2026-12-02, Oscar: "depura el visor con lo que vamos descartando"): el idle y la caminata
// de Oscar (retrato, preloader y teléfono), los del juego (lib/accesoriosEstado.js) y la siesta (lib/siestaSkulley.js).
// Las propuestas descartadas (idle cansado, pavoneo funky, idle funky 1) y las versiones viejas de la siesta y del
// correr ya no salen; una propuesta nueva se agrega aquí con su archivo. Un clip de una skin (Oscar, 2026-12-02: "la de
// cyborg va a tener su animación custom") lleva `skin: 'cyborg'` y solo sale en la lista con esa skin escogida.
const CLIPS_SKULLEY = [
  { id: 'Idle', clip: 'root|root|Iddle', nombre: 'Idle de Oscar', bucle: true },
  { id: 'Caminar', clip: 'root|root|Walking', nombre: 'Caminar de Oscar', bucle: true },
  IDLE_DEL_JUEGO && { id: 'IdleJuego', clip: IDLE_DEL_JUEGO.clip, nombre: 'Idle del juego', bucle: true },
  CAMINAR_DEL_JUEGO && { id: 'CaminarJuego', clip: CAMINAR_DEL_JUEGO.clip, nombre: 'Caminar del juego', bucle: true },
  CORRER_DEL_JUEGO && { id: 'CorrerJuego', clip: CORRER_DEL_JUEGO.clip, nombre: 'Correr del juego', bucle: true },
  // los cinco solos del juego (SOLOS_GUITARRA), cada uno con su pista, que el visor toca sincronizada
  ...SOLOS_GUITARRA.map((S) => ({
    id: `Solo${S.n}`, clip: S.clip, nombre: `Solo de guitarra ${S.n}`, guitarra: true, suelta: S.suelta, audio: { url: S.audio, en: S.en },
  })),
  { id: 'Dormir_entra', clip: CLIP_IDLE.entra, nombre: 'Se duerme' },
  { id: 'Dormir', clip: CLIP_IDLE.dormido, nombre: 'Dormido', bucle: true },
  { id: 'Dormir_sale', clip: CLIP_IDLE.sale, nombre: 'Despierta' },
].filter(Boolean)
const URL_JUEGO = [IDLE_DEL_JUEGO, CAMINAR_DEL_JUEGO, CORRER_DEL_JUEGO].filter(Boolean).map((c) => c.url)
// propuestas pendientes de ver (scripts/skulley-anim/propuestas.py): ninguna por ahora
const URL_PROPUESTAS = []
const AUDIO_DE = Object.fromEntries(CLIPS_SKULLEY.filter((c) => c.audio).map((c) => [c.id, c.audio]))

// La pista de un clip, sincronizada con su reloj: suena desde `en` mientras el clip corre, sigue la velocidad, se
// pausa y se acomoda si el reloj brinca (más de 80 ms de diferencia).
function useAudioDelClip(reloj) {
  const ref = useRef(null)
  useEffect(() => () => { ref.current?.pause() }, [])
  useFrame(() => {
    const R = reloj.current
    const def = AUDIO_DE[R.clip]
    let el = ref.current
    if (!def) { if (el && !el.paused) el.pause(); return }
    if (!el || el.dataset.url !== def.url) {
      el?.pause()
      el = new Audio(def.url)
      el.dataset.url = def.url
      el.preload = 'auto'
      el.volume = 0.7
      ref.current = el
    }
    const t = R.t - def.en / FPS
    const dur = Number.isFinite(el.duration) ? el.duration : Infinity
    el.playbackRate = R.vel
    el.preservesPitch = false
    if (R.reproduce && t >= 0 && t < dur - 0.02) {
      if (el.paused) { el.currentTime = t; el.play().catch(() => { }) } else if (Math.abs(el.currentTime - t) > 0.08) el.currentTime = t
    } else if (!el.paused) el.pause()
  })
}
// los clips que llevan la guitarra del solo (cae, la cacha, se quema)
const CON_GUITARRA = new Set(CLIPS_SKULLEY.filter((c) => c.guitarra).map((c) => c.id))
// y cuándo la suelta cada solo con pista (la caída es la misma; el final, corrido)
const TIEMPOS_DE = Object.fromEntries(CLIPS_SKULLEY.filter((c) => c.suelta).map((c) => [c.id, tiemposSolo(c.suelta)]))
const ESCALA_SKULLEY = 1.5
const HUESOS_SKULLEY = { cuerpo: 'rootx', cara: 'headx', manoL: 'handl', manoR: 'handr', pua: 'thumb3r' }

// Las propuestas que ya existen: una que todavía no se exporta (Vite contesta con la página, no con un GLB) no tumba el
// visor; se ve en cuanto existe al recargar.
let propuestasListas = null
function usePropuestasQueExisten() {
  if (!propuestasListas) {
    propuestasListas = Promise.all(URL_PROPUESTAS.map((u) => fetch(u, { method: 'HEAD' })
      .then((r) => (r.ok && !/text\/html/.test(r.headers.get('content-type') || '') ? u : null)).catch(() => null)))
      .then((us) => { propuestasListas.valor = us.filter(Boolean) })
  }
  if (!propuestasListas.valor) throw propuestasListas
  return propuestasListas.valor
}

function ModeloSkulley({ reloj, alListo, skin = 'base' }) {
  const base = useGLTF(`${import.meta.env.BASE_URL}character.glb`, true, true, extendGLTFLoaderKTX2)
  const propuestas = usePropuestasQueExisten()
  const extra = useGLTF([URL_IDLE, URL_IDLES.entra, URL_IDLES.dormido, URL_IDLES.sale, ...SOLOS_GUITARRA.map((S) => S.url), ...URL_JUEGO, ...propuestas], true)
  const guitarraGltf = useGLTF(URL_GUITARRA, true)
  const puaGltf = useGLTF(URL_PUA, true)
  const cyborgGltf = useGLTF(URL_CYBORG, true)
  const mechaGltf = useGLTF(URL_MECHA, true)
  const armado = useMemo(() => {
    const escena = SkeletonUtils.clone(base.scene)
    // la guitarra del solo, como en el sitio: cae, la cacha, se quema y se deshace
    ponerGuitarra(escena, guitarraGltf, puaGltf)
    // las piezas de la skin Cyborg (salen solo con ella, ver el efecto de la skin) y el reposo de cada vértice para
    // su óxido, como en el sitio
    try { ponerReposoSkin(escena) } catch (e) { console.warn('[visor reposo]', e) }
    try { ponerCyborg(escena, cyborgGltf) } catch (e) { console.warn('[visor cyborg]', e) }
    // el torso, la columna, los hombros, la quijada y la pierna mecha (las dos variantes de la Cyborg)
    try { ponerMecha(escena, mechaGltf) } catch (e) { console.warn('[visor mecha]', e) }
    escena.traverse((o) => {
      if (!o.isMesh) return
      o.frustumCulled = false
      // como en el sitio: Standard con el banding (el clearcoat del GLB deja brillos 3D suaves)
      const toon = (x) => {
        // el líquido de los tubos trae su propio shader (prepararLiquido): se queda como viene
        if (!x.isMeshStandardMaterial || x.userData?.materialPropio) return x
        const s = new THREE.MeshStandardMaterial({
          name: x.name, color: x.color.clone(), map: x.map, emissive: x.emissive.clone(), emissiveMap: x.emissiveMap,
          emissiveIntensity: x.emissiveIntensity, roughness: Math.max(0.6, x.roughness), metalness: 0, side: x.side,
        })
        // la skin (cuerpo, pelo y el metal de la Cyborg), antes del banding como en Player; con todas sus variantes,
        // así cambiar de skin en el visor no recompila
        if (materialTakesSkin(s)) try { applyCharacterSkinShader(s) } catch (e) { console.warn('[visor skin]', e) }
        applyToonBanding(s, { steps: 3, minBand: 0.04, bandIndirect: true, especularDuro: true })
        return s
      }
      o.material = Array.isArray(o.material) ? o.material.map(toon) : toon(o.material)
    })
    // el idle con la pierna izquierda corregida encima (idle.glb), como en el sitio
    const clips = [...conClipsDelBlend(base.animations, extra[0]), ...extra.slice(1).flatMap((g) => g.animations || [])]
    const mixer = new THREE.AnimationMixer(escena)
    const acciones = {}
    const lista = []
    for (const def of CLIPS_SKULLEY) {
      const clip = clips.find((c) => c.name === def.clip)
      if (!clip) continue
      const a = mixer.clipAction(clip, escena)
      a.setLoop(THREE.LoopRepeat, Infinity)
      acciones[def.id] = a
      lista.push({ id: def.id, nombre: def.nombre, accion: def.clip.replace('root|root|', ''), dur: clip.duration, bucle: Boolean(def.bucle), skin: def.skin || null })
    }
    escena.updateMatrixWorld(true)
    const caja = new THREE.Box3().setFromObject(escena)
    const tubos = []
    escena.traverse((o) => { if (o.userData?.accesorio === 'cyborgTubos') tubos.push(o) })
    return { escena, mixer, acciones, lista, tubos, activa: null, solo: crearGuitarraSolo(escena), alto: Math.max(0.5, caja.max.y - caja.min.y) * ESCALA_SKULLEY }
  }, [base, extra, guitarraGltf, puaGltf, cyborgGltf, mechaGltf])

  // la skin escogida: su shader (uniforms compartidos), sus colores y, si trae piezas (la Cyborg), esas piezas en
  // lugar de lo que reemplazan
  const conTubos = useRef(false)
  const [variante, setVariante] = useState(() => estiloCyborg().variante)
  useEffect(() => {
    const alCambiar = () => setVariante(estiloCyborg().variante)
    window.addEventListener(CYBORG_ESTILO_EVENT, alCambiar)
    return () => window.removeEventListener(CYBORG_ESTILO_EVENT, alCambiar)
  }, [])
  useEffect(() => {
    activateSkinShader(skin)
    const piezas = getSkin(skin)?.props === 'cyborg'
    const mecha = piezas
    conTubos.current = piezas
    const puestos = { cyborg: piezas, cyborgPicos: piezas, cyborgMecha: mecha }
    armado.escena.traverse((o) => {
      const acc = o.userData?.accesorio
      if (acc === 'cyborg' || acc === 'cyborgPicos') o.visible = piezas
      else if (acc === 'cyborgMecha') o.visible = mecha
      else if (o.userData?.ocultaCon) o.visible = !tapadoPorProp(o, puestos)
    })
    try { applySkinColorsToScene(armado.escena) } catch { }
    return () => activateSkinShader('base')
  }, [skin, armado, variante])

  const datos = useMemo(() => ({
    clips: armado.lista,
    alto: armado.alto,
    hueso: (k) => armado.escena.getObjectByName(HUESOS_SKULLEY[k] || HUESOS_SKULLEY.cuerpo),
  }), [armado])
  useAvisarListo(alListo, datos)

  useAudioDelClip(reloj)
  const eje = useMemo(() => new THREE.Vector3(), [])
  useFrame(({ camera }) => {
    const a = posar(armado, reloj.current)
    if (!a) return
    // los tubos de la nuca de la Cyborg se trazan sobre la pose (lib/tubosCyborg.js; sin esto se quedaban donde van en
    // reposo) y, como en el juego, no salen en la siesta
    const tubos = conTubos.current && !/^Dormir/.test(reloj.current.clip)
    for (const m of armado.tubos) m.visible = tubos
    if (tubos) armado.escena.userData.tubosCyborg?.paso()
    camera.getWorldDirection(eje)
    armado.escena.updateMatrixWorld(true)
    armado.solo?.aplicar(CON_GUITARRA.has(reloj.current.clip) ? a.time * FPS : null, 1, eje, TIEMPOS_DE[reloj.current.clip])
  })

  return (
    <group scale={ESCALA_SKULLEY}>
      <primitive object={armado.escena} />
      {/* la flama de la mano, como en el sitio (esconde la esfera y la sigue), y el mohawk en llamas de Inferno */}
      <LlamaMano raiz={armado.escena} />
      <LlamaMano raiz={armado.escena} fuente="pelo" />
    </group>
  )
}

// ---------------------------------------------------------------- Argus

const ORDEN_ARGUS = ['Idle', 'IdleMirar', 'IdleImpaciente', 'IdleComer', 'Saludo', 'Risa', 'Impresionado', 'Hablar', 'Empujon',
  'Trato', 'Senalar', 'Presumir', 'Encogerse', 'Celebrar']
const NOMBRES_ARGUS = {
  Idle: 'Idle', IdleMirar: 'Mirar alrededor', IdleImpaciente: 'Impaciente', IdleComer: 'Se come la esfera', Saludo: 'Saludo',
  Risa: 'Risa', Impresionado: 'Impresionado', Hablar: 'Hablar', Empujon: 'Empujón', Trato: 'Trato', Senalar: 'Señalar',
  Presumir: 'Presumir', Encogerse: 'Encogerse', Celebrar: 'Celebrar',
}
const BUCLE_ARGUS = new Set(['Idle', 'Hablar'])
const HUESOS_ARGUS = { cuerpo: 'hips_01', cara: 'head_05', manoL: 'handL_011', manoR: 'handR_027', esfera: 'esfera' }
const ALTO_ARGUS = 2.4

function ordenar(nombres, orden) {
  return [...nombres].sort((a, b) => {
    const ia = orden.indexOf(a), ib = orden.indexOf(b)
    if (ia < 0 && ib < 0) return a.localeCompare(b)
    if (ia < 0) return 1
    if (ib < 0) return -1
    return ia - ib
  })
}

function ModeloArgus({ reloj, alListo }) {
  const ctrlRef = useRef(null)
  const datosRef = useRef(null)
  useFrame(() => {
    const C = ctrlRef.current
    if (!C?.acciones || datosRef.current) return
    datosRef.current = {
      clips: ordenar(Object.keys(C.acciones), ORDEN_ARGUS).map((id) => ({
        id, nombre: NOMBRES_ARGUS[id] || id, accion: id, dur: C.acciones[id].getClip().duration, bucle: BUCLE_ARGUS.has(id),
      })),
      alto: C.alto,
      hueso: (k) => C.escena.getObjectByName(HUESOS_ARGUS[k] || HUESOS_ARGUS.cuerpo),
    }
    alListo(datosRef.current)
  })
  // el modelo lee `reloj` como congelado: el clip quieto en ese segundo, con su cara y su esfera
  return <ZoidianModel targetHeight={ALTO_ARGUS} ctrlRef={ctrlRef} congelaRef={reloj} />
}

// ---------------------------------------------------------------- M.A.D.R.E.

const ORDEN_DRONE = ['IdleTranquilo', 'IdleJugueton', 'Arrancar', 'Avanzar', 'Detenerse', 'Invocar']
const NOMBRES_DRONE = {
  IdleTranquilo: 'Idle tranquilo', IdleJugueton: 'Idle juguetón', Arrancar: 'Arrancar', Avanzar: 'Avanzar', Detenerse: 'Detenerse', Invocar: 'Invocar el rayo',
}
const UNA_VEZ_DRONE = new Set(['Arrancar', 'Detenerse', 'Invocar'])
const ALTO_VUELO = 1.35
const TAM_DRONE = 1.3

function ModeloDrone({ reloj, alListo }) {
  const ctrlRef = useRef(null)
  const datosRef = useRef(null)
  useFrame(() => {
    const C = ctrlRef.current
    if (!C?.acciones || datosRef.current) return
    datosRef.current = {
      clips: ordenar(Object.keys(C.acciones), ORDEN_DRONE).map((id) => ({
        id, nombre: NOMBRES_DRONE[id] || id, accion: id, dur: C.acciones[id].getClip().duration, bucle: !UNA_VEZ_DRONE.has(id),
      })),
      // lo que mide de lado a lado (es más ancho que alto): así la cámara lo encuadra entero
      alto: TAM_DRONE * 1.15,
      hueso: () => C.escena.getObjectByName('cuerpo') || C.escena,
    }
    alListo(datosRef.current)
  })
  return <DroneModel size={TAM_DRONE} position={[0, ALTO_VUELO, 0]} ctrlRef={ctrlRef} congelaRef={reloj} caraAuto />
}

// ---------------------------------------------------------------- The Unemployed Alien

const NOMBRES_ALIEN = {
  Idle: 'Idle', Caminar: 'Caminar', Voltear: 'Voltear', Detenerse: 'Detenerse', Saludo: 'Saludo', Hablar: 'Hablar',
  Hablar_Animado: 'Hablar animado', Hablar_Queja: 'Hablar queja', Hablar_Cuenta: 'Hablar cuenta', Encogerse: 'Encogerse',
  Risa: 'Risa', Sorpresa: 'Sorpresa', Pensar: 'Pensar', Rayo: 'Le cae el rayo',
}
const HUESOS_ALIEN = { cuerpo: 'hips', cara: 'head', manoL: 'hand_L', manoR: 'hand_R' }

function ModeloAlien({ reloj, alListo }) {
  const ctrlRef = useRef(null)
  const datosRef = useRef(null)
  useFrame(() => {
    const C = ctrlRef.current
    if (!C) return
    if (!datosRef.current) {
      C.activa = null
      datosRef.current = {
        clips: ordenar(Object.keys(C.acciones), CLIPS_ALIEN).map((id) => ({
          id, nombre: NOMBRES_ALIEN[id] || id, accion: id, dur: C.acciones[id].getClip().duration, bucle: BUCLE_ALIEN.has(id),
        })),
        alto: C.alto,
        hueso: (k) => C.escena.getObjectByName(HUESOS_ALIEN[k] || HUESOS_ALIEN.cuerpo),
      }
      alListo(datosRef.current)
    }
    posar(C, reloj.current)
  })
  return <AlienModel ctrlRef={ctrlRef} manual />
}

// ---------------------------------------------------------------- la lista

export const PERSONAJES = [
  {
    id: 'skulley', nombre: 'Skulley', archivo: 'Character/SkulleyRad.blend', primerCuadro: 1, centroY: 0.12, Modelo: ModeloSkulley,
    tomas: { ...TOMAS_CUERPO, ...TOMAS_CERCA, pua: { nombre: 'Púa', dir: [0.15, -1, 0.45], dist: 0.28, sigue: 'pua' } },
  },
  {
    id: 'argus', nombre: 'Argus', archivo: 'Argus.blend', primerCuadro: 0, centroY: 0.1, Modelo: ModeloArgus,
    tomas: { ...TOMAS_CUERPO, ...TOMAS_CERCA, esfera: { nombre: 'La esfera', dir: [-0.5, 0.3, 1], dist: 0.55, sigue: 'esfera' } },
  },
  {
    id: 'madre', nombre: 'M.A.D.R.E.', archivo: 'MadreDrone.blend', primerCuadro: 0, centroY: 0, Modelo: ModeloDrone, tinta: 'todo',
    tomas: { ...TOMAS_CUERPO, cara: { nombre: 'Pantalla', dir: [0, 0.05, 1], dist: 1.4 } },
  },
  {
    id: 'alien', nombre: 'Alien', archivo: 'Character/UnemployedAlien.blend', primerCuadro: 0, centroY: 0.06, Modelo: ModeloAlien,
    tomas: { ...TOMAS_CUERPO, ...TOMAS_CERCA },
  },
]
