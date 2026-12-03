import React, { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { useGLTF } from '@react-three/drei'
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js'
import * as THREE from 'three'
import { applyToonBanding } from '../../lib/toonBanding.js'
import { extendGLTFLoaderKTX2 } from '../../lib/ktx2Setup.js'
import { crearUniformContorno, medirContorno, glslContorno, CASCO_PERSONAJES } from '../../lib/contornoPantalla.js'
import { registrarPersonaje } from '../../lib/retratoDialogo.js'

// The Unemployed Alien: el GLB que sale de Character/UnemployedAlien.blend
// (scripts/alien/clips_alien.py → exportar(): solo los huesos que deforman y los clips v2) con
// el look del sitio: toon de 3 bandas con brillo duro y contorno de silueta medido en pantalla
// (contornoPantalla.js), como Skulley, Argus y el drone. Mide 1.6 de alto en metros de Blender.
// Si se vuelve a exportar, subir VERSION (va en la URL: el navegador guardaba el de antes).
export const VERSION_ALIEN = 3
export const URL_ALIEN = `${import.meta.env.BASE_URL}3dmodels/unemployedAlien_rig.glb?v=${VERSION_ALIEN}`

// los clips que se repiten; los demás se tocan una vez y se quedan en su último cuadro
export const CLIPS_BUCLE = new Set(['Idle', 'Caminar', 'Voltear', 'Hablar', 'Hablar_Animado', 'Hablar_Queja', 'Hablar_Cuenta'])
export const CLIPS_ALIEN = ['Idle', 'Caminar', 'Voltear', 'Detenerse', 'Saludo', 'Hablar', 'Hablar_Animado', 'Hablar_Queja',
  'Hablar_Cuenta', 'Encogerse', 'Risa', 'Sorpresa', 'Pensar', 'Rayo']

// Normales promediadas por posición para inflar el contorno (las del modelo van partidas en
// las costuras y abrían picos en el trazo).
function normalesSuaves(geo) {
  if (geo.attributes.normalSuave) return
  const pos = geo.attributes.position
  const nor = geo.attributes.normal
  const n = pos.count
  const grupos = new Map()
  const idx = new Int32Array(n)
  const suma = []
  for (let i = 0; i < n; i++) {
    const k = `${Math.round(pos.getX(i) * 1e4)}|${Math.round(pos.getY(i) * 1e4)}|${Math.round(pos.getZ(i) * 1e4)}`
    let g = grupos.get(k)
    if (g === undefined) { g = suma.length / 3; grupos.set(k, g); suma.push(0, 0, 0) }
    idx[i] = g
    suma[g * 3] += nor.getX(i); suma[g * 3 + 1] += nor.getY(i); suma[g * 3 + 2] += nor.getZ(i)
  }
  const ns = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) {
    const g = idx[i]
    const x = suma[g * 3], y = suma[g * 3 + 1], z = suma[g * 3 + 2]
    const l = Math.hypot(x, y, z) || 1
    ns[i * 3] = x / l; ns[i * 3 + 1] = y / l; ns[i * 3 + 2] = z / l
  }
  geo.setAttribute('normalSuave', new THREE.BufferAttribute(ns, 3))
}

const _centro = new THREE.Vector3()
const _escala = new THREE.Vector3()

// dónde va su cara en el retrato en vivo, en fracción de lo que mide
const RETRATO_CARA = 0.8

// `ctrlRef.current` = { tocar(nombre, { fade, alAcabar }), acciones, mixer, escena, alto, escala, materiales }
// `manual`: el visor maneja el tiempo de los clips (no corre el mixer solo).
export default function AlienModel({ targetHeight = null, ctrlRef = null, manual = false, onListo = null, retrato = null, contornoColor = '#000000' }) {
  const { scene: src, animations } = useGLTF(URL_ALIEN, true, true, extendGLTFLoaderKTX2)
  const grupo = useRef()
  const { size, gl } = useThree()

  const armado = useMemo(() => {
    const escena = SkeletonUtils.clone(src)
    const contorno = crearUniformContorno()
    const matContorno = new THREE.MeshBasicMaterial({ color: 0x000000, side: THREE.BackSide, fog: false, toneMapped: false })
    matContorno.onBeforeCompile = (shader) => {
      shader.uniforms.uContorno = contorno
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>
        uniform float uContorno;
        attribute vec3 normalSuave;`)
        .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = normalSuave;')
        .replace('#include <project_vertex>', glslContorno({ normalSinPiel: 'normalSuave' }))
    }
    matContorno.customProgramCacheKey = () => 'contornoAlien1'
    const conContorno = []
    // los del cuerpo con su color: la quemada del rayo los oscurece (AlienNPC), sin recompilar
    const materiales = []
    escena.traverse((o) => {
      if (!o.isMesh) return
      o.frustumCulled = false
      o.raycast = () => { }
      const ojos = o.name.startsWith('Alien_ojos')
      const toon = (m) => {
        const s = new THREE.MeshStandardMaterial({
          name: m.name, color: ojos ? new THREE.Color(0.02, 0.02, 0.03) : m.color.clone(), map: ojos ? null : m.map,
          emissive: m.emissive.clone(), emissiveMap: m.emissiveMap, emissiveIntensity: m.emissiveIntensity,
          roughness: ojos ? 0.18 : Math.max(0.6, m.roughness), metalness: 0, side: THREE.FrontSide,
        })
        // los ojos: negro brillante con una mancha de luz dura (el brillo suave del GLB se veía 3D)
        applyToonBanding(s, { steps: 3, minBand: 0.04, bandIndirect: true, especularDuro: true })
        if (!ojos) materiales.push({ m: s, base: s.color.clone(), baseE: s.emissive.clone() })
        return s
      }
      o.material = Array.isArray(o.material) ? o.material.map(toon) : toon(o.material)
      // los párpados viven en la cuenca: su contorno se saldría de la piel como mancha negra
      if (o.isSkinnedMesh && !o.name.startsWith('Alien_parpados')) conContorno.push(o)
    })
    for (const o of conContorno) {
      normalesSuaves(o.geometry)
      const hull = new THREE.SkinnedMesh(o.geometry, matContorno)
      hull.name = `${o.name}_contorno`
      hull.bindMode = o.bindMode
      hull.bind(o.skeleton, o.bindMatrix)
      hull.position.copy(o.position)
      hull.quaternion.copy(o.quaternion)
      hull.scale.copy(o.scale)
      hull.frustumCulled = false
      hull.raycast = () => { }
      o.parent.add(hull)
    }
    const mixer = new THREE.AnimationMixer(escena)
    const acciones = {}
    for (const clip of animations) {
      const a = mixer.clipAction(clip, escena)
      if (CLIPS_BUCLE.has(clip.name)) a.setLoop(THREE.LoopRepeat, Infinity)
      else { a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true }
      acciones[clip.name] = a
    }
    escena.updateMatrixWorld(true)
    const caja = new THREE.Box3()
    escena.traverse((o) => {
      if (!o.isSkinnedMesh || o.name.endsWith('_contorno')) return
      if (!o.geometry.boundingBox) o.geometry.computeBoundingBox()
      caja.union(o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld))
    })
    const altoNativo = Math.max(0.1, caja.max.y - caja.min.y)
    return { escena, mixer, acciones, contorno, matContorno, altoNativo, materiales }
  }, [src, animations])

  const escala = targetHeight ? targetHeight / armado.altoNativo : 1

  const ctrl = useMemo(() => {
    let actual = null
    let alAcabar = null
    armado.mixer.addEventListener('finished', (e) => {
      if (e.action === actual && alAcabar) { const f = alAcabar; alAcabar = null; f() }
    })
    return {
      acciones: armado.acciones,
      mixer: armado.mixer,
      escena: armado.escena,
      materiales: armado.materiales,
      alto: armado.altoNativo * escala,
      // de metros de Blender a unidades de la escena (la caminata avanza 0.6 m/s en Blender)
      escala,
      get actual() { return actual },
      // pasa a otro clip con mezcla; los de una vez llaman alAcabar al llegar al final
      tocar(nombre, { fade = 0.25, alAcabar: fin = null, reinicia = false } = {}) {
        const a = armado.acciones[nombre]
        if (!a) return false
        // el mismo clip: si sigue corriendo no se reinicia (salvo con `reinicia`); uno de una vez que ya acabó, sí
        if (a === actual && a.isRunning() && !reinicia) { alAcabar = fin; return true }
        const mismo = a === actual
        a.reset()
        a.enabled = true
        a.setEffectiveWeight(1)
        a.play()
        if (actual && !mismo && fade > 0) actual.crossFadeTo(a, fade, false)
        else if (actual && !mismo) actual.stop()
        actual = a
        alAcabar = fin
        return true
      },
    }
  }, [armado, escala])

  useEffect(() => {
    if (ctrlRef) ctrlRef.current = ctrl
    if (!manual && !ctrl.actual) ctrl.tocar('Idle', { fade: 0 })
    onListo?.(ctrl)
  }, [ctrl, ctrlRef, manual, onListo])

  // el contorno blanco al pasar el mouse (AlienNPC): el color es un uniform, no compila
  useEffect(() => { armado.matContorno.color.set(contornoColor) }, [armado, contornoColor])

  // su retrato en vivo cuando habla en un diálogo de cine (lib/retratoDialogo.js); `grupo` cuelga del que gira
  useEffect(() => {
    if (!retrato) return undefined
    const s = new THREE.Vector3()
    const altoMundo = () => { grupo.current.getWorldScale(s); return armado.altoNativo * s.y }
    return registrarPersonaje(retrato, {
      get raiz() { return grupo.current },
      get alto() { return altoMundo() },
      contornos: [armado.contorno],
      casco: CASCO_PERSONAJES,
      cabeza: (v) => { const a = altoMundo(); grupo.current.getWorldPosition(v); v.y += a * RETRATO_CARA; return v },
      centro: (v) => { const a = altoMundo(); grupo.current.getWorldPosition(v); v.y += a * 0.5; return v },
      frente: (v) => grupo.current.getWorldDirection(v),
    })
  }, [retrato, armado])

  useFrame(({ camera }, dt) => {
    if (!manual) armado.mixer.update(Math.min(dt, 0.1))
    const g = grupo.current
    if (!g) return
    g.getWorldPosition(_centro)
    g.getWorldScale(_escala)
    const alto = armado.altoNativo * escala * _escala.y
    _centro.y += alto * 0.5
    // sin casco (su silueta es la tinta de EdgeInk); con el hover, el casco blanco de siempre
    medirContorno(armado.contorno, camera, size, gl.getPixelRatio(), _centro, alto, contornoColor === '#000000' ? CASCO_PERSONAJES : 1)
  })

  return (
    <group ref={grupo} scale={escala}>
      <primitive object={armado.escena} />
    </group>
  )
}
