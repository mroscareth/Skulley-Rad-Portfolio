import * as THREE from 'three'

// Los tubos de líquido verde de la nuca de la skin Cyborg (cyborg.py, tubos()), doblándose sin deformarse (Oscar,
// 2026-12-02: "hay algunas deformaciones feas… la idea es que la forma de C sí se deforme pero no así como boluda").
// Con los pesos repartidos entre el cuello y la cabeza, cada vértice mezclaba solo dos huesos y, al cabecear o voltear
// la cabeza, el tubo largo y curvo se inflaba, se adelgazaba y hacía eses. Ahora cada tubo lleva su cadena de
// `ESLABONES` huesos propios (hijos de la escena) y, cada cuadro, la C se vuelve a trazar entre su punta del cuello
// (que sigue a neck.x) y la de la nuca (que sigue a head.x), con los mismos tirones de reposo, y la cadena se acomoda
// sobre ella con marcos de giro mínimo: la C se dobla y se estira suave, y el tubo siempre es redondo y parejo.
// La curva de reposo sale de la malla: sus anillos se generaron justo sobre la curva (la u de la UV es el parámetro),
// así que de los centros de los anillos salen las puntas, sus direcciones y los tirones (mínimos cuadrados).
// Los tapones siguen con sus pesos (cuello o cabeza). Se llama `paso()` cada cuadro, después de la animación y antes
// de dibujar (prioridad 0 o menos): Player, el retrato, el rig y la tienda.
export const ESLABONES = 9

const Y = new THREE.Vector3(0, 1, 0)
const giroDe = (m) => { const q = new THREE.Quaternion(); m.decompose(new THREE.Vector3(), q, new THREE.Vector3()); return q }
const bez = (p0, p1, p2, p3, u, out) => {
  const a = 1 - u
  return out.set(0, 0, 0)
    .addScaledVector(p0, a * a * a).addScaledVector(p1, 3 * u * a * a)
    .addScaledVector(p2, 3 * u * u * a).addScaledVector(p3, u * u * u)
}
const bezD = (p0, p1, p2, p3, u, out) => {
  const a = 1 - u
  return out.set(0, 0, 0)
    .addScaledVector(p1.clone().sub(p0), 3 * a * a)
    .addScaledVector(p2.clone().sub(p1), 6 * a * u)
    .addScaledVector(p3.clone().sub(p2), 3 * u * u)
}

/** Arma las cadenas y pasa a ellas los vértices del líquido de las dos mitades de los tubos. Con la escena recién
 *  clonada (en reposo), después de crear las mitades. Regresa el objeto con `paso()`, o null. */
export function prepararTubos(escena, mallas, { liquido = 'Cyborg_Liquido' } = {}) {
  const cuello = escena.getObjectByName('neckx')
  const cabeza = escena.getObjectByName('headx')
  if (!cuello || !cabeza || !mallas.length) return null
  escena.updateMatrixWorld(true)
  const escInv = escena.matrixWorld.clone().invert()
  // qué vértices son del líquido (por los grupos de su material) y su u, de cada lado (por x)
  const lados = { 1: new Map(), [-1]: new Map() }
  const liq = mallas.map((m) => {
    const mats = Array.isArray(m.material) ? m.material : [m.material]
    const iLiq = mats.findIndex((x) => x?.name === liquido)
    const g = m.geometry
    const marca = new Uint8Array(g.attributes.position.count)
    if (iLiq < 0 || !g.attributes.uv) return marca
    for (const gr of g.groups) {
      if (gr.materialIndex !== iLiq) continue
      for (let k = gr.start; k < gr.start + gr.count; k++) marca[g.index.getX(k)] = 1
    }
    const pos = g.attributes.position, uv = g.attributes.uv
    for (let i = 0; i < marca.length; i++) {
      if (!marca[i]) continue
      const lado = pos.getX(i) >= 0 ? 1 : -1
      const u = Math.round(uv.getX(i) * 1000) / 1000
      const c = lados[lado].get(u) || { n: 0, p: new THREE.Vector3() }
      c.n++
      c.p.x += pos.getX(i); c.p.y += pos.getY(i); c.p.z += pos.getZ(i)
      lados[lado].set(u, c)
    }
    return marca
  })
  const reposoDe = (hueso) => new THREE.Matrix4().multiplyMatrices(escInv, hueso.matrixWorld)
  const cuelloInv = reposoDe(cuello).invert()
  const cabezaInv = reposoDe(cabeza).invert()
  const cadenas = {}
  for (const lado of [1, -1]) {
    const anillos = [...lados[lado].entries()].sort((a, b) => a[0] - b[0]).map(([u, c]) => ({ u, p: c.p.divideScalar(c.n) }))
    if (anillos.length < 4) return null
    const P0 = anillos[0].p, P3 = anillos[anillos.length - 1].p
    const T0 = anillos[1].p.clone().sub(P0).normalize()
    const T3 = anillos[anillos.length - 2].p.clone().sub(P3).normalize()
    // los tirones (P1 = P0 + a·T0, P2 = P3 + b·T3) por mínimos cuadrados con los anillos de en medio
    let aa = 0, ab = 0, bb = 0, ar = 0, br = 0
    const r = new THREE.Vector3(), A = new THREE.Vector3(), B = new THREE.Vector3()
    for (let i = 1; i < anillos.length - 1; i++) {
      const u = anillos[i].u, w = 1 - u
      r.copy(anillos[i].p).addScaledVector(P0, -(w * w * w + 3 * u * w * w)).addScaledVector(P3, -(3 * u * u * w + u * u * u))
      A.copy(T0).multiplyScalar(3 * u * w * w)
      B.copy(T3).multiplyScalar(3 * u * u * w)
      aa += A.dot(A); ab += A.dot(B); bb += B.dot(B); ar += A.dot(r); br += B.dot(r)
    }
    const det = aa * bb - ab * ab || 1e-9
    const ta = (ar * bb - br * ab) / det, tb = (br * aa - ar * ab) / det
    // la cadena en reposo, sobre la curva, con marcos de giro mínimo desde el del cuello
    const p1 = P0.clone().addScaledVector(T0, ta), p2 = P3.clone().addScaledVector(T3, tb)
    const huesos = [], q0 = new THREE.Quaternion()
    const tan = new THREE.Vector3(), prev = new THREE.Vector3(), dq = new THREE.Quaternion()
    for (let k = 0; k < ESLABONES; k++) {
      const u = k / (ESLABONES - 1)
      const h = new THREE.Bone()
      h.name = `cyborg_tubo_${lado > 0 ? 'a' : 'b'}${k}`
      bez(P0, p1, p2, P3, u, h.position)
      bezD(P0, p1, p2, P3, u, tan).normalize()
      if (k === 0) q0.setFromUnitVectors(Y, tan)
      else q0.premultiply(dq.setFromUnitVectors(prev, tan))
      h.quaternion.copy(q0)
      prev.copy(tan)
      escena.add(h)
      huesos.push(h)
    }
    cadenas[lado] = {
      P0: P0.clone().applyMatrix4(cuelloInv), T0: T0.clone().transformDirection(cuelloInv), a: ta,
      P3: P3.clone().applyMatrix4(cabezaInv), T3: T3.clone().transformDirection(cabezaInv), b: tb,
      // el marco de la punta del cuello en reposo, en el espacio del hueso del cuello (su giro con decompose: los
      // huesos traen escala)
      q0: giroDe(reposoDe(cuello)).invert().multiply(new THREE.Quaternion().setFromUnitVectors(Y, T0)),
      huesos,
    }
  }
  escena.updateMatrixWorld(true)
  // cada mitad: su esqueleto con las dos cadenas, y el líquido pesado entre los dos eslabones más cercanos por su u
  const todas = [...cadenas[1].huesos, ...cadenas[-1].huesos]
  mallas.forEach((m, mi) => {
    const sk = m.skeleton
    const base = sk.bones.length
    const huesos = [...sk.bones, ...todas]
    const invs = [...sk.boneInverses.map((x) => x.clone()), ...todas.map((h) => reposoDe(h).invert())]
    const g = m.geometry
    const pos = g.attributes.position, uv = g.attributes.uv
    const si = g.attributes.skinIndex, sw = g.attributes.skinWeight
    const marca = liq[mi]
    for (let i = 0; i < marca.length; i++) {
      if (!marca[i]) continue
      const off = base + (pos.getX(i) >= 0 ? 0 : ESLABONES)
      const s = Math.min(Math.max(uv.getX(i), 0), 1) * (ESLABONES - 1)
      const k = Math.min(Math.floor(s), ESLABONES - 2)
      const f = s - k
      si.setXYZW(i, off + k, off + k + 1, 0, 0)
      sw.setXYZW(i, 1 - f, f, 0, 0)
    }
    si.needsUpdate = true
    sw.needsUpdate = true
    m.bind(new THREE.Skeleton(huesos, invs), m.bindMatrix.clone())
  })

  const escNow = new THREE.Matrix4(), Mn = new THREE.Matrix4(), Mh = new THREE.Matrix4()
  const qN = new THREE.Quaternion(), tmpS = new THREE.Vector3(), tmpP = new THREE.Vector3()
  const p0 = new THREE.Vector3(), p1 = new THREE.Vector3(), p2 = new THREE.Vector3(), p3 = new THREE.Vector3()
  const tan = new THREE.Vector3(), prev = new THREE.Vector3(), dq = new THREE.Quaternion(), q = new THREE.Quaternion()
  const tubos = {
    cadenas,
    /** Una vez por cuadro, con la pose ya puesta: traza la C entre el cuello y la nuca y acomoda las cadenas. */
    paso() {
      // en desarrollo: window.__tubosGiraCabeza = { x, y, z } (grados) voltea la cabeza de más, para ver cómo se doblan
      const gira = import.meta.env.DEV && typeof window !== 'undefined' ? window.__tubosGiraCabeza : null
      if (gira) cabeza.quaternion.multiply(dq.setFromEuler(new THREE.Euler((gira.x || 0) * Math.PI / 180, (gira.y || 0) * Math.PI / 180, (gira.z || 0) * Math.PI / 180)))
      escena.updateWorldMatrix(true, false)
      cuello.updateWorldMatrix(true, false)
      cabeza.updateWorldMatrix(true, false)
      escNow.copy(escena.matrixWorld).invert()
      Mn.multiplyMatrices(escNow, cuello.matrixWorld)
      Mh.multiplyMatrices(escNow, cabeza.matrixWorld)
      Mn.decompose(tmpP, qN, tmpS)
      for (const lado of [1, -1]) {
        const c = cadenas[lado]
        p0.copy(c.P0).applyMatrix4(Mn)
        p1.copy(c.T0).transformDirection(Mn).multiplyScalar(c.a).add(p0)
        p3.copy(c.P3).applyMatrix4(Mh)
        p2.copy(c.T3).transformDirection(Mh).multiplyScalar(c.b).add(p3)
        q.copy(qN).multiply(c.q0)
        for (let k = 0; k < ESLABONES; k++) {
          const u = k / (ESLABONES - 1)
          const h = c.huesos[k]
          bez(p0, p1, p2, p3, u, h.position)
          bezD(p0, p1, p2, p3, u, tan).normalize()
          if (k > 0) q.premultiply(dq.setFromUnitVectors(prev, tan))
          h.quaternion.copy(q)
          prev.copy(tan)
        }
      }
    },
  }
  escena.userData.tubosCyborg = tubos
  if (import.meta.env.DEV && typeof window !== 'undefined') (window.__tubosCyborg ||= []).push(tubos)
  return tubos
}
