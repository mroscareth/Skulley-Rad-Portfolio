// Compara el armado de Skulley con todas sus prendas sin caché y con ella (lib/cachePrendas.js): geometrías, pesos,
// huesos, materiales, la tela de los bóxers, las mangas ceñidas y lo que precalcula apartaManos. Con el servidor de
// desarrollo levantado, en una pestaña de /robots.txt (sin la app):
//   const m = await import('/scripts/perf/verificar-prendas.js'); await m.correr2()
// Regresa las diferencias (tienen que salir vacías) y lo que tardó cada paso sin caché, llenándola y usándola.
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js'
import * as A from '/src/lib/accesorios.js'
import { crearApartaManos } from '/src/lib/apartaManos.js'

const loader = new GLTFLoader()
const draco = new DRACOLoader()
draco.setDecoderPath('/three/draco/gltf/')
loader.setDRACOLoader(draco)
loader.setMeshoptDecoder(MeshoptDecoder)
const cargar = (url) => loader.loadAsync(url)

export async function cargarTodo() {
  const urls = {
    base: '/character.glb', lentes: A.URL_LENTES, lentes3d: A.URL_LENTES3D, boxers: A.URL_BOXERS, chamarra: A.URL_CHAMARRA,
    hoodie: A.URL_HOODIE, tenis: A.URL_TENIS, inflada: A.URL_INFLADA, botas: A.URL_BOTAS, pantalones: A.URL_PANTALONES,
    munequeras: A.URL_MUNEQUERAS, beanie: A.URL_BEANIE, mochila: A.URL_MOCHILA, cyborg: A.URL_CYBORG,
  }
  const g = {}
  await Promise.all(Object.entries(urls).map(async ([k, u]) => { g[k] = await cargar(u) }))
  return g
}

export function vestir(g, cache, apartar = true) {
  A.cachePrendas.activa = cache
  const t = {}
  const paso = (nombre, f) => { const t0 = performance.now(); f(); t[nombre] = +(performance.now() - t0).toFixed(1) }
  let s
  paso('clon', () => { s = SkeletonUtils.clone(g.base.scene) })
  paso('reposo', () => A.ponerReposoSkin(s))
  paso('lentes', () => A.ponerLentes(s, g.lentes))
  paso('lentes3d', () => A.ponerLentes3D(s, g.lentes3d))
  paso('boxers', () => A.ponerBoxers(s, g.boxers))
  paso('chamarra', () => A.ponerChamarra(s, g.chamarra))
  paso('hoodie', () => A.ponerHoodie(s, g.hoodie))
  paso('tenis', () => A.ponerTenis(s, g.tenis))
  paso('inflada', () => A.ponerInflada(s, g.inflada))
  paso('botas', () => A.ponerBotas(s, g.botas))
  paso('pantalones', () => A.ponerPantalones(s, g.pantalones))
  paso('munequeras', () => A.ponerMunequeras(s, g.munequeras))
  paso('beanie', () => A.ponerBeanie(s, g.beanie))
  paso('mochila', () => A.ponerMochila(s, g.mochila))
  paso('cyborg', () => A.ponerCyborg(s, g.cyborg))
  if (apartar) {
    paso('apartaManos', () => {
      s.updateMatrixWorld(true)
      const raizInv = new THREE.Matrix4().copy(s.matrixWorld).invert()
      s.userData.apartaManos = crearApartaManos(s, (b) => new THREE.Matrix4().multiplyMatrices(raizInv, b.matrixWorld))
    })
  }
  A.cachePrendas.activa = true
  t.total = +Object.values(t).reduce((a, b) => a + b, 0).toFixed(1)
  return { s, t }
}

const iguales = (a, b, tol = 0) => {
  if (!a || !b) return a === b
  if (a.length !== b.length) return false
  for (let i = 0; i < a.length; i++) if (Math.abs(a[i] - b[i]) > tol) return false
  return true
}

function resumenMalla(m) {
  const g = m.geometry
  return {
    nombre: m.name,
    attrs: Object.fromEntries(Object.entries(g.attributes).map(([k, a]) => [k, a])),
    index: g.index?.array,
    groups: JSON.stringify(g.groups),
    mats: (Array.isArray(m.material) ? m.material : [m.material]).map((x) => `${x.name}|${x.type}|${x.color?.getHexString?.()}|${x.map ? 'map' : ''}|${x.alphaTest}|${x.side}`).join(','),
    huesos: m.skeleton?.bones.map((b) => b.name).join(','),
    inversos: m.skeleton ? m.skeleton.boneInverses.flatMap((x) => x.elements) : null,
    bind: m.bindMatrix?.elements,
    ud: m.userData,
    padre: m.parent?.name,
  }
}

export function comparar(r1, r2) {
  const mallas = (s) => { const l = []; s.traverse((o) => { if (o.isSkinnedMesh && o.userData?.accesorio) l.push(o) }); return l }
  const a = mallas(r1.s), b = mallas(r2.s)
  const fallas = []
  if (a.length !== b.length) fallas.push(`num mallas ${a.length} vs ${b.length}`)
  a.forEach((ma, i) => {
    const mb = b[i]
    if (!mb) return
    const x = resumenMalla(ma), y = resumenMalla(mb)
    if (x.nombre !== y.nombre) fallas.push(`nombre ${i}: ${x.nombre} vs ${y.nombre}`)
    const ka = Object.keys(x.attrs).sort().join(), kb = Object.keys(y.attrs).sort().join()
    if (ka !== kb) fallas.push(`${x.nombre} attrs ${ka} vs ${kb}`)
    for (const k of Object.keys(x.attrs)) {
      const p = x.attrs[k], q = y.attrs[k]
      if (!q) continue
      if (p.itemSize !== q.itemSize || p.normalized !== q.normalized || p.array.constructor !== q.array.constructor || !iguales(p.array, q.array)) fallas.push(`${x.nombre}.${k} distinto`)
      if (p.array === q.array) fallas.push(`${x.nombre}.${k} COMPARTIDO`)
    }
    if (!iguales(x.index, y.index)) fallas.push(`${x.nombre} index`)
    if (x.groups !== y.groups) fallas.push(`${x.nombre} groups`)
    if (x.mats !== y.mats) fallas.push(`${x.nombre} mats ${x.mats} vs ${y.mats}`)
    if (x.huesos !== y.huesos) fallas.push(`${x.nombre} huesos`)
    if (!iguales(x.inversos, y.inversos, 1e-6)) fallas.push(`${x.nombre} inversos`)
    if (!iguales(x.bind, y.bind, 1e-9)) fallas.push(`${x.nombre} bind`)
    if (x.padre !== y.padre) fallas.push(`${x.nombre} padre`)
    const kua = Object.keys(x.ud).sort().join(), kub = Object.keys(y.ud).sort().join()
    if (kua !== kub) fallas.push(`${x.nombre} userData ${kua} vs ${kub}`)
    if (x.ud.ladoQuijada !== y.ud.ladoQuijada) fallas.push(`${x.nombre} ladoQuijada`)
    if (x.ud.tela) for (const k of ['reposo', 'normalReposo', 'cpuIdx', 'cpuW', 'lbsI', 'lbsW']) if (!iguales(x.ud.tela[k], y.ud.tela[k])) fallas.push(`${x.nombre} tela.${k}`)
    const gu = (m) => m.geometry.userData
    for (const k of ['posOriginal', 'posCenida']) if (!iguales(gu(ma)[k], gu(mb)[k])) fallas.push(`${x.nombre} geo.${k}`)
  })
  // huesos que se agregan a la escena (cordones, pinza, tubos, caderas)
  const huesos = (s) => { const l = []; s.traverse((o) => { if (o.isBone) l.push(`${o.name}@${o.parent?.name}:${o.position.toArray().map((v) => v.toFixed(5))}`) }); return l.join('|') }
  if (huesos(r1.s) !== huesos(r2.s)) fallas.push('huesos de la escena distintos')
  const otros = (s) => { const l = []; s.traverse((o) => { if (o.isMesh && !o.userData?.accesorio) l.push(`${o.name}:${JSON.stringify(o.userData.ocultaCon || null)}:${o.visible}`) }); return l.join('|') }
  if (otros(r1.s) !== otros(r2.s)) fallas.push('ocultaCon del cuerpo distinto')
  if (typeof r1.s.userData.cenirMangas !== typeof r2.s.userData.cenirMangas) fallas.push('cenirMangas')
  return fallas
}

export async function correr() {
  const g = await cargarTodo()
  const sinCache = vestir(g, false)
  const llena = vestir(g, true)
  const usa = vestir(g, true)
  const usa2 = vestir(g, true)
  return {
    fallasSinVsUsa: comparar(sinCache, usa),
    fallasSinVsLlena: comparar(sinCache, llena),
    fallasUsaVsUsa2: comparar(usa, usa2),
    tiempos: { sinCache: sinCache.t, llena: llena.t, usa: usa.t, usa2: usa2.t },
  }
}

// apartaManos: lo que se calcula en reposo, igual en las dos copias
const arr = (x) => (x ? Array.from(x) : null)
const v3 = (v) => (v ? v.toArray().map((n) => +n.toFixed(7)) : null)
const m4 = (m) => (m ? m.elements.map((n) => +n.toFixed(7)) : null)
function grupoTxt(g) {
  return JSON.stringify({ h: g.hueso?.name, hp: g.hueso?.parent?.name, post: m4(g.post), malla: g.malla?.name || null, idx: arr(g.idx), local: arr(g.local), rac: arr(g.racimos), c: v3(g.centro), r: g.radio })
}
function apartaTxt(ap) {
  if (!ap) return 'null'
  const out = {}
  out.cuerpo = ap.cuerpo.map(grupoTxt)
  out.cuerpoPrenda = Object.fromEntries(Object.entries(ap.cuerpoPrenda || {}).map(([k, l]) => [k, l.map(grupoTxt)]))
  for (const id of ['chamarra', 'hoodie', 'inflada']) {
    const pr = ap[id]
    out[id] = pr ? JSON.stringify({ sm: pr.sm.name, h: pr.huesos.map((b) => b.name), M: pr.M.length, lados: Object.fromEntries(Object.entries(pr.lados).map(([k, L]) => [k, ['torso', 'manga'].map((t) => L[t].map((m) => [m.i, v3(m.p), v3(m.n), m.h, m.w, m.mueve]))])) }) : null
  }
  out.lados = ap.lados.map((l) => JSON.stringify({
    s: l.s, brazo: l.brazo?.name, puntos: l.puntos.map((p) => [p.a?.name, p.b?.name, p.r, !!p.mitad]),
    vert: l.vertices.map((v) => [v.malla.name, v.idx]), mun: l.munequera ? [l.munequera.malla.name, l.munequera.idx] : null,
    perfil: l.perfil ? { h: l.perfil.hueso.name, post: m4(l.perfil.post), aro: arr(l.perfil.aro), pico: arr(l.perfil.pico), y: [l.perfil.y0, l.perfil.y1, l.perfil.ys0, l.perfil.ys1], c: v3(l.perfil.centro), r: l.perfil.radio } : null,
  }))
  return out
}
export function compararAparta(r1, r2) {
  const a = apartaTxt(r1.s.userData.apartaManos), b = apartaTxt(r2.s.userData.apartaManos)
  const fallas = []
  if (a === 'null' || b === 'null') return [`null ${a === 'null'} ${b === 'null'}`]
  if (a.cuerpo.length !== b.cuerpo.length) fallas.push(`cuerpo grupos ${a.cuerpo.length} vs ${b.cuerpo.length}`)
  a.cuerpo.forEach((x, i) => { if (x !== b.cuerpo[i]) fallas.push(`cuerpo grupo ${i}`) })
  for (const k of Object.keys(a.cuerpoPrenda)) {
    const x = a.cuerpoPrenda[k], y = b.cuerpoPrenda[k] || []
    if (x.length !== y.length) fallas.push(`cuerpoPrenda ${k} ${x.length} vs ${y.length}`)
    x.forEach((g, i) => { if (g !== y[i]) fallas.push(`cuerpoPrenda ${k} grupo ${i}`) })
  }
  for (const id of ['chamarra', 'hoodie', 'inflada']) if (a[id] !== b[id]) fallas.push(`manga ${id}`)
  a.lados.forEach((x, i) => { if (x !== b.lados[i]) fallas.push(`lado ${i}`) })
  const comp = (ap1, ap2) => { // nada compartido que se escriba
    const out = []
    for (const id of ['chamarra', 'hoodie', 'inflada']) if (ap1[id] && ap1[id].M === ap2[id].M) out.push(`M ${id} compartida`)
    return out
  }
  fallas.push(...comp(r1.s.userData.apartaManos, r2.s.userData.apartaManos))
  return fallas
}

export async function correr2() {
  const g = await cargarTodo()
  const sinCache = vestir(g, false)
  const llena = vestir(g, true)
  const usa = vestir(g, true)
  return {
    prendas: comparar(sinCache, usa),
    aparta: compararAparta(sinCache, usa),
    apartaLlena: compararAparta(sinCache, llena),
    tiempos: { sinCache: sinCache.t, llena: llena.t, usa: usa.t },
  }
}
