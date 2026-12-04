import * as THREE from 'three'

// Normales promediadas por posición: los vértices que caen en el mismo lugar (a 1e-4) suman sus normales. Las usan
// los contornos (hull) de los objetos de superficie dura: con las normales partidas en las aristas, el casco se abría
// en las esquinas. Eran cuatro copias (props pintados, objetos de la ofrenda, drone, alien) que armaban una llave de
// texto por vértice; al montar la home eso eran cientos de ms (medido el 2026-12-03). Aquí la llave es un número (las
// tres coordenadas cuantizadas empacadas, exacto mientras quepan en 17 bits cada una) y la suma va en el mismo orden,
// así que sale idéntica. Si algo no cabe, la llave de texto de siempre.
const MITAD = 65536
const LADO = 131072

export function normalesSoldadas(pos, nor) {
  const n = pos.count
  const qx = new Int32Array(n), qy = new Int32Array(n), qz = new Int32Array(n)
  let cabe = true
  for (let i = 0; i < n; i++) {
    const x = Math.round(pos.getX(i) * 1e4), y = Math.round(pos.getY(i) * 1e4), z = Math.round(pos.getZ(i) * 1e4)
    qx[i] = x; qy[i] = y; qz[i] = z
    if (x <= -MITAD || x >= MITAD || y <= -MITAD || y >= MITAD || z <= -MITAD || z >= MITAD) cabe = false
  }
  const grupos = new Map()
  const idx = new Int32Array(n)
  const suma = new Float64Array(n * 3)
  let total = 0
  for (let i = 0; i < n; i++) {
    const k = cabe ? ((qx[i] + MITAD) * LADO + (qy[i] + MITAD)) * LADO + (qz[i] + MITAD) : `${qx[i]}|${qy[i]}|${qz[i]}`
    let g = grupos.get(k)
    if (g === undefined) { g = total++; grupos.set(k, g) }
    idx[i] = g
    suma[g * 3] += nor.getX(i); suma[g * 3 + 1] += nor.getY(i); suma[g * 3 + 2] += nor.getZ(i)
  }
  const out = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) {
    const g = idx[i]
    const x = suma[g * 3], y = suma[g * 3 + 1], z = suma[g * 3 + 2]
    const l = Math.hypot(x, y, z) || 1
    out[i * 3] = x / l; out[i * 3 + 1] = y / l; out[i * 3 + 2] = z / l
  }
  return out
}

/** Pone el atributo `normalSuave` (el que leen los contornos). */
export function ponerNormalesSuaves(geo) {
  geo.setAttribute('normalSuave', new THREE.BufferAttribute(normalesSoldadas(geo.attributes.position, geo.attributes.normal), 3))
  return geo
}
