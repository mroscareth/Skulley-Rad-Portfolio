import * as THREE from 'three'
import { compileAsyncSafe, compilarPorPartes } from './compileAsyncSafe.js'

// Los pases de un EffectComposer no están en la escena: compileAsync no los ve y el primer cuadro los compilaba
// de golpe, en serie (~15 programas y 63–109 ms esperando su link, medido el 2026-11-11 detrás del About). Se
// juntan sus materiales, también los de adentro de cada efecto (el bloom trae los suyos), y se compilan en
// paralelo, cada uno con el destino al que dibuja: el último pase va a la pantalla y los demás a un render
// target, y la llave del programa cambia entre uno y otro (ver compileAsyncSafe). Lo usan el warm-up de la home
// (HomeScene) y los visores 3D de la tienda (shop/SkulleyCyborg3D.jsx), cada uno con su canvas.
export function materialesDelComposer(composer) {
  const aRT = new Set()
  const aPantalla = new Set()
  const visto = new Set()
  const recorrer = (obj, prof) => {
    if (!obj || typeof obj !== 'object' || visto.has(obj) || prof > 8) return
    visto.add(obj)
    if (obj.isMaterial) { aRT.add(obj); return }
    if (obj.isTexture || obj.isWebGLRenderTarget || obj.isBufferGeometry || obj.isWebGLRenderer) return
    if (obj.isObject3D && !obj.isMesh) return
    if (Array.isArray(obj)) { for (const v of obj) recorrer(v, prof + 1); return }
    for (const k of Object.keys(obj)) {
      if (k === 'renderer' || k === 'parent' || k === 'children') continue
      recorrer(obj[k], prof + 1)
    }
  }
  recorrer(composer, 0)
  for (const p of composer.passes || []) {
    const m = p.renderToScreen ? p.fullscreenMaterial : null
    if (!m) continue
    // lo mismo que hace EffectPass.render antes de dibujar: entra a la llave (`opaque`)
    if ('alpha' in p) m.transparent = Boolean(p.renderToScreen && p.alpha)
    aRT.delete(m)
    aPantalla.add(m)
  }
  return { aRT, aPantalla }
}

/** Compila en paralelo los materiales de `composer`. `target`: un render target cualquiera (no de XR).
 *  `siguiente` (opcional, una promesa por cuadro): los arma por partes, sin congelar un cuadro (compilarPorPartes). */
export async function compilarComposer(gl, camera, composer, target, siguiente = null) {
  const geo = composer?.passes?.find((p) => p.screen)?.screen.geometry
  if (!geo) return false
  const { aRT, aPantalla } = materialesDelComposer(composer)
  const escena = (mats) => {
    const s = new THREE.Scene()
    for (const m of mats) {
      const mesh = new THREE.Mesh(geo, m)
      mesh.frustumCulled = false
      s.add(mesh)
    }
    return s
  }
  const enRT = escena(aRT)
  const enPantalla = escena(aPantalla)
  if (siguiente) {
    await compilarPorPartes(gl, enRT, camera, target, siguiente)
    await compilarPorPartes(gl, enPantalla, camera, null, siguiente)
  }
  await Promise.all([
    compileAsyncSafe(gl, enRT, camera, 10000, target),
    compileAsyncSafe(gl, enPantalla, camera, 10000, null),
  ])
  return true
}
