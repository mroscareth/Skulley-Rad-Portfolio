// Por dónde pasea The Unemployed Alien (components/alien/AlienNPC.jsx; Oscar, 2026-11-29: "que pasee
// por todo el lugar, incluso el lugar del portal de SKULLEYGLYPH"). Escoge un destino en el claro, en el
// camino al norte o en la plaza del glifo y arma la ruta: de una zona a otra pasa por la boca del camino
// (a un lado del portal de Work, que está justo en la entrada) y por la entrada de la plaza. Un destino
// solo vale si él cabe ahí y si todo el trayecto va por lo que se camina, lejos de los portales y de
// Argus, sin cruzar nada sólido (troncos, peñascos, letreros, la Renderbox, las piedras de la ofrenda).
// Sin three.
import { getClaro, sacarAlClaro, cercanos } from './obstaculosHome.js'

// los portales de la home (App.jsx) y el del glifo: no los pisa
export const PORTALES_HOME = [[0, -16], [15.22, -4.94], [9.4, 12.94], [-9.4, 12.94], [-15.22, -4.94], [0, -120]]
const ARGUS = [0, 12.9]
export const PASEO = {
  cuerpo: 0.9,          // radio de su cuerpo para no chocar
  portal: 3.8,          // no pasa a menos de esto del centro de un portal
  argus: 3.4,
  orilla: 0.8,          // y de la orilla del bosque
  paso: 0.5,            // cada cuánto se revisa el trayecto
  zonas: [['claro', 0.5], ['camino', 0.2], ['plaza', 0.3]],
}
// la boca del camino (a un lado del portal de Work) y la entrada de la plaza del glifo
const BOCA = { x: 4.6, z: -22 }
const ENTRADA = { x: 3.6, z: -104 }

/** ¿Cabe ahí? (lo que se camina, sin portales, Argus ni nada sólido; su propio círculo no cuenta) */
export function libre(x, z) {
  const c = getClaro()
  if (c) {
    const p = { x, z }
    if (sacarAlClaro(p, PASEO.cuerpo + PASEO.orilla)) return false
  }
  for (const [px, pz] of PORTALES_HOME) if (Math.hypot(x - px, z - pz) < PASEO.portal) return false
  if (Math.hypot(x - ARGUS[0], z - ARGUS[1]) < PASEO.argus) return false
  let choca = false
  cercanos(x, z, PASEO.cuerpo, (o) => {
    if (o.alien || choca) return
    if (Math.hypot(x - o.x, z - o.z) < o.r + PASEO.cuerpo) choca = true
  })
  return !choca
}

function zona(x, z) {
  const c = getClaro()
  if (!c) return 'claro'
  if (Math.hypot(x, z) < c.radio - 1) return 'claro'
  const [gx, gz] = c.glifo
  if (Math.hypot(x - gx, z - gz) < c.radioGlifo - 1) return 'plaza'
  return 'camino'
}

const ORDEN = ['claro', 'camino', 'plaza']

/** Los puntos por los que pasa de `desde` a `hasta` (el último es `hasta`). */
export function ruta(desde, hasta) {
  const i = ORDEN.indexOf(zona(desde.x, desde.z))
  const j = ORDEN.indexOf(zona(hasta.x, hasta.z))
  const pts = []
  if (i < j) {
    if (i === 0) pts.push({ ...BOCA })
    if (j === 2) pts.push({ ...ENTRADA })
  } else if (i > j) {
    if (i === 2) pts.push({ ...ENTRADA })
    if (j === 0) pts.push({ ...BOCA })
  }
  pts.push({ x: hasta.x, z: hasta.z })
  return pts
}

/** ¿Todo el trayecto va por donde cabe? */
export function rutaLibre(desde, pts) {
  let a = desde
  for (const b of pts) {
    const L = Math.hypot(b.x - a.x, b.z - a.z)
    const n = Math.max(1, Math.ceil(L / PASEO.paso))
    // el primer tramo arranca donde está parado (aunque ahí roce algo, ya está ahí)
    for (let k = a === desde ? 1 : 0; k <= n; k++) {
      const t = k / n
      if (!libre(a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t)) return false
    }
    a = b
  }
  return true
}

function puntoEn(z, rnd) {
  const c = getClaro()
  if (z === 'claro' || !c) {
    // también por el centro, donde renace la esfera corrupta (y cae su rayo al echarla a un portal)
    const r = 2.5 + rnd() * ((c ? c.radio : 24) - 4.5)
    const a = rnd() * Math.PI * 2
    return { x: Math.cos(a) * r, z: Math.sin(a) * r }
  }
  const [gx, gz] = c.glifo
  if (z === 'plaza') {
    const r = 5 + rnd() * (c.radioGlifo - 7)
    const a = rnd() * Math.PI * 2
    return { x: gx + Math.cos(a) * r, z: gz + Math.sin(a) * r }
  }
  const w = Math.max(1, c.ancho - 3)
  return { x: (rnd() * 2 - 1) * w, z: -c.radio * 0.5 - 12 - rnd() * (Math.abs(gz) - c.radioGlifo - c.radio * 0.5 - 14) }
}

/** Un destino libre y su ruta, o null si no encontró (lo vuelve a intentar después). */
export function escogerDestino(desde, rnd = Math.random) {
  const tot = PASEO.zonas.reduce((s, [, w]) => s + w, 0)
  for (let intento = 0; intento < 40; intento++) {
    let r = rnd() * tot
    let z = PASEO.zonas[0][0]
    for (const [nombre, w] of PASEO.zonas) { if ((r -= w) <= 0) { z = nombre; break } }
    const hasta = puntoEn(z, rnd)
    if (Math.hypot(hasta.x - desde.x, hasta.z - desde.z) < 4) continue
    if (!libre(hasta.x, hasta.z)) continue
    const pts = ruta(desde, hasta)
    if (rutaLibre(desde, pts)) return pts
  }
  return null
}
