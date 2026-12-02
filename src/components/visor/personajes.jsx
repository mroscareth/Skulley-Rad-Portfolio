import React, { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { useGLTF } from '@react-three/drei'
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js'
import * as THREE from 'three'
import { applyToonBanding } from '../../lib/toonBanding.js'
import { extendGLTFLoaderKTX2 } from '../../lib/ktx2Setup.js'
import { URL_IDLES, URL_GUITARRA, URL_PUA } from '../../lib/siestaSkulley.js'
import { URL_CORRER, URL_IDLE, VERSION_PROPUESTAS, conClipsDelBlend } from '../../lib/accesoriosEstado.js'
import { crearGuitarraSolo } from '../../lib/guitarraSolo.js'
import { ponerGuitarra } from '../../lib/accesorios.js'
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

const CLIPS_SKULLEY = [
  { id: 'Idle', clip: 'root|root|Iddle', nombre: 'Idle', bucle: true },
  { id: 'Caminar', clip: 'root|root|Walking', nombre: 'Caminar', bucle: true },
  { id: 'Correr', clip: 'Correr', nombre: 'Correr', bucle: true },
  { id: 'Guitarra', clip: 'Guitarra', nombre: 'Solo de guitarra' },
  { id: 'Dormir_entra', clip: 'Dormir_entra', nombre: 'Se duerme' },
  { id: 'Dormir', clip: 'Dormir', nombre: 'Dormido', bucle: true },
  { id: 'Dormir_sale', clip: 'Dormir_sale', nombre: 'Despierta' },
  // propuestas (scripts/skulley-anim/propuestas.py): no reemplazan a las de Oscar; solo las enseña el visor
  { id: 'PropIdle', clip: 'Propuesta_IdleCansado', nombre: 'Propuesta: idle cansado', bucle: true },
  { id: 'PropIdleFunky', clip: 'Propuesta_IdleFunky', nombre: 'Propuesta: idle funky', bucle: true },
  { id: 'PropDormirEntra', clip: 'Propuesta_DormirEntra', nombre: 'Propuesta: se duerme' },
  { id: 'PropDormirSale', clip: 'Propuesta_DormirSale', nombre: 'Propuesta: despierta' },
  { id: 'PropCaminar', clip: 'Propuesta_Caminar', nombre: 'Propuesta: pavoneo funky', bucle: true },
  { id: 'PropBorracho', clip: 'Propuesta_CaminarBorracho', nombre: 'Propuesta: caminar borracho', bucle: true },
  { id: 'PropCorrer', clip: 'Propuesta_Correr', nombre: 'Propuesta: correr funky', bucle: true },
]
const URL_PROPUESTAS = ['idle_cansado', 'idle_funky', 'dormir_entra', 'dormir_sale', 'caminar', 'caminar_borracho', 'correr']
  .map((n) => `${import.meta.env.BASE_URL}animaciones/propuestas/${n}.glb?v=${VERSION_PROPUESTAS}`)
const ESCALA_SKULLEY = 1.5
const HUESOS_SKULLEY = { cuerpo: 'rootx', cara: 'headx', manoL: 'handl', manoR: 'handr', pua: 'thumb3r' }

function ModeloSkulley({ reloj, alListo }) {
  const base = useGLTF(`${import.meta.env.BASE_URL}character.glb`, true, true, extendGLTFLoaderKTX2)
  const extra = useGLTF([URL_IDLE, URL_CORRER, URL_IDLES.guitarra, URL_IDLES.entra, URL_IDLES.dormido, URL_IDLES.sale, ...URL_PROPUESTAS], true)
  const guitarraGltf = useGLTF(URL_GUITARRA, true)
  const puaGltf = useGLTF(URL_PUA, true)
  const armado = useMemo(() => {
    const escena = SkeletonUtils.clone(base.scene)
    // la guitarra del solo, como en el sitio: cae, la cacha, se quema y se deshace
    ponerGuitarra(escena, guitarraGltf, puaGltf)
    escena.traverse((o) => {
      if (!o.isMesh) return
      o.frustumCulled = false
      // como en el sitio: Standard con el banding (el clearcoat del GLB deja brillos 3D suaves)
      const toon = (x) => {
        if (!x.isMeshStandardMaterial) return x
        const s = new THREE.MeshStandardMaterial({
          name: x.name, color: x.color.clone(), map: x.map, emissive: x.emissive.clone(), emissiveMap: x.emissiveMap,
          emissiveIntensity: x.emissiveIntensity, roughness: Math.max(0.6, x.roughness), metalness: 0, side: x.side,
        })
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
      lista.push({ id: def.id, nombre: def.nombre, accion: def.clip.replace('root|root|', ''), dur: clip.duration, bucle: Boolean(def.bucle) })
    }
    escena.updateMatrixWorld(true)
    const caja = new THREE.Box3().setFromObject(escena)
    return { escena, mixer, acciones, lista, activa: null, solo: crearGuitarraSolo(escena), alto: Math.max(0.5, caja.max.y - caja.min.y) * ESCALA_SKULLEY }
  }, [base, extra, guitarraGltf, puaGltf])

  const datos = useMemo(() => ({
    clips: armado.lista,
    alto: armado.alto,
    hueso: (k) => armado.escena.getObjectByName(HUESOS_SKULLEY[k] || HUESOS_SKULLEY.cuerpo),
  }), [armado])
  useAvisarListo(alListo, datos)

  const eje = useMemo(() => new THREE.Vector3(), [])
  useFrame(({ camera }) => {
    const a = posar(armado, reloj.current)
    if (!a) return
    camera.getWorldDirection(eje)
    armado.escena.updateMatrixWorld(true)
    armado.solo?.aplicar(reloj.current.clip === 'Guitarra' ? a.time * FPS : null, 1, eje)
  })

  return (
    <group scale={ESCALA_SKULLEY}>
      <primitive object={armado.escena} />
      {/* la flama de la mano, como en el sitio (esconde la esfera y la sigue) */}
      <LlamaMano raiz={armado.escena} />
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
