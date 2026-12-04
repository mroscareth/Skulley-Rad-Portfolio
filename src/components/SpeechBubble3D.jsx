import React, { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { Text } from '@react-three/drei'

function clamp(v, min, max) { return Math.max(min, Math.min(max, v)) }
function suave(x) { return x * x * (3 - 2 * x) }

const SPIKES = 12
const INNER_RATIO = 0.78
const CY = 0.72          // local Y center of the bubble
const TAIL_K = 1.25      // la punta de la colita, en radios del globo
const TAIL_EXTRA = 0.09  // lo que el borde negro de la colita sale de más
const SHADOW_OFF = 0.12  // la sombra va corrida esto a la derecha y abajo
const BORDER = 0.07      // black outline thickness
const INCLINA = -0.04    // el globo va un poco chueco, como dibujado a mano

// ── El estilo del globo (Oscar, 2026-12-03: "las viñetas se hacen enormes y el texto queda muy comprimido";
// en lugar de la estrella, rectángulos irregulares, "que no tengan sus lados iguales"). La estrella es un círculo
// que tiene que encerrar las esquinas del texto: un bloque de varios renglones desperdicia casi todo el círculo.
// - forma: 'estrella' (la de siempre) | 'recorte' (rectángulo de lados rectos y chuecos) | 'pincel' (lados
//   combados y tinta de grueso disparejo) | 'dientes' (rectángulo con picos, como de grito)
// - sombra: 'negra' | 'color' (la del personaje que habla, la de los diálogos de cine)
// - gritos: las frases con ¡ o ! van en 'dientes'
// En desarrollo, window.__globoEstilo({ forma, sombra, gritos }) lo cambia en vivo. Oscar se quedó con la
// estrella y la sombra del color de quien habla (2026-12-03); las cajas se quedan para probar.
const ESTILO = { forma: 'estrella', sombra: 'color', gritos: false }
let estiloVersion = 0
const oyentesEstilo = new Set()
export function ponerEstiloGlobo(e) {
  Object.assign(ESTILO, e)
  estiloVersion++
  for (const f of oyentesEstilo) f()
}
const suscribirEstilo = (f) => { oyentesEstilo.add(f); return () => oyentesEstilo.delete(f) }
const versionEstilo = () => estiloVersion
if (import.meta.env.DEV && typeof window !== 'undefined') {
  window.__globoEstilo = (e) => { if (e) ponerEstiloGlobo(e); return { ...ESTILO } }
}
// El renglón: en la estrella, angosto (su círculo crece con lo ancho y con lo alto); en las cajas, el doble de
// ancho, así una frase larga queda en 2 o 3 renglones y la caja se ajusta a ella.
const RENGLON_ESTRELLA = 2.2
const RENGLON_CAJA = 3.4
// Las cajas: aire entre el texto y la orilla, lo menos que miden, cuánto se sale cada esquina (unidades del globo)
// y la colita (lo que se mete en el globo, lo que sale y su medio ancho).
const CAJA = { padX: 0.26, padY: 0.2, minX: 0.55, minY: 0.34, esquinaX: [0.04, 0.34], esquinaY: [0.03, 0.24], difMin: 0.09 }
const COLA_CAJA = { dentro: 0.22, largo: 0.5, medio: 0.17 }

function semillaDe(texto) {
  let h = 2166136261
  const s = String(texto || '')
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) }
  return h >>> 0
}
function azarDe(semilla) {
  let a = semilla || 1
  return () => {
    a = (a + 0x6D2B79F5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// Un contorno ([x, y] en orden) como malla, con su pose "recogida" (`reg`, mismos puntos en el mismo orden): al
// entrar y al salir el globo pasa de la una a la otra (en la estrella, los picos se recogen hasta los valles; en
// las cajas, las esquinas se meten hasta el rectángulo del texto).
function mallaDeContorno(base, reg) {
  const n = base.length
  const pos = new Float32Array(n * 3), uv = new Float32Array(n * 2), r = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) {
    pos[i * 3] = base[i][0]; pos[i * 3 + 1] = base[i][1]
    uv[i * 2] = base[i][0]; uv[i * 2 + 1] = base[i][1]
    r[i * 3] = reg[i][0]; r[i * 3 + 1] = reg[i][1]
  }
  const tris = THREE.ShapeUtils.triangulateShape(base.map((p) => new THREE.Vector2(p[0], p[1])), [])
  const idx = []
  for (const t of tris) idx.push(t[0], t[1], t[2])
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  geo.setIndex(idx)
  geo.userData.forma = { base: Float32Array.from(pos), reg: r, f: 1 }
  return geo
}

// f = 1: en su forma; 0: recogido (más de 1, exagerado: al irse se infla tantito).
function ponerForma(geo, f) {
  const p = geo?.userData?.forma
  if (!p || Math.abs(p.f - f) < 1e-4) return
  p.f = f
  const a = geo.attributes.position.array
  for (let i = 0; i < a.length; i++) a[i] = p.reg[i] + (p.base[i] - p.reg[i]) * f
  geo.attributes.position.needsUpdate = true
}

// El contorno corrido `d` hacia afuera (inglete topado a `maxM` veces d, para los picos).
function contornoAfuera(pts, d, maxM = 2.4) {
  const n = pts.length
  let area = 0
  for (let i = 0; i < n; i++) { const p = pts[i], q = pts[(i + 1) % n]; area += p[0] * q[1] - q[0] * p[1] }
  const s = area > 0 ? 1 : -1
  const out = []
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n], p1 = pts[i], p2 = pts[(i + 1) % n]
    const ax = p1[0] - p0[0], ay = p1[1] - p0[1], la = Math.hypot(ax, ay) || 1
    const bx = p2[0] - p1[0], by = p2[1] - p1[1], lb = Math.hypot(bx, by) || 1
    const n1x = (s * ay) / la, n1y = (-s * ax) / la, n2x = (s * by) / lb, n2y = (-s * bx) / lb
    let mx = n1x + n2x, my = n1y + n2y
    const lm = Math.hypot(mx, my)
    if (lm < 1e-6) { mx = n1x; my = n1y } else { mx /= lm; my /= lm }
    const c = Math.max(mx * n1x + my * n1y, 1 / maxM)
    out.push([p1[0] + (mx * d) / c, p1[1] + (my * d) / c])
  }
  return out
}

// Desde el centro, en la dirección (ux, uy), a qué distancia está la orilla de un polígono que lo contiene.
function salidaPoligono(pts, ux, uy) {
  let mejor = Infinity
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length]
    const ex = b[0] - a[0], ey = b[1] - a[1]
    const den = ux * ey - uy * ex
    if (Math.abs(den) < 1e-9) continue
    const t = (a[0] * ey - a[1] * ex) / den
    const u = (a[0] * uy - a[1] * ux) / den
    if (t > 0 && u >= -1e-6 && u <= 1 + 1e-6 && t < mejor) mejor = t
  }
  return isFinite(mejor) ? mejor : 0
}

function cajaDe(pts) {
  const c = { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity }
  for (const p of pts) {
    if (p[0] < c.x0) c.x0 = p[0]
    if (p[0] > c.x1) c.x1 = p[0]
    if (p[1] < c.y0) c.y0 = p[1]
    if (p[1] > c.y1) c.y1 = p[1]
  }
  return c
}

// La estrella de siempre (los picos con su temblor fijo).
function puntosEstrella(outerR, innerR) {
  const base = [], reg = []
  for (let i = 0; i < SPIKES * 2; i++) {
    const ang = (i / (SPIKES * 2)) * Math.PI * 2 - Math.PI / 2
    const j = i % 2 === 0 ? 1 + 0.06 * Math.sin(i * 12.9898) : 1 + 0.04 * Math.sin(i * 4.137)
    const rad = (i % 2 === 0 ? outerR : innerR) * j
    base.push([Math.cos(ang) * rad, Math.sin(ang) * rad])
    const rr = i % 2 === 0 ? innerR : rad
    reg.push([Math.cos(ang) * rr, Math.sin(ang) * rr])
  }
  return { base, reg }
}

// Las cuatro esquinas de una caja (en sentido antihorario desde abajo a la izquierda) salidas del rectángulo
// del texto, cada una distinto: ningún lado queda derecho ni igual a su contrario.
function esquinasChuecas(hx, hy, az, k = 1) {
  const o = (r) => (r[0] + az() * (r[1] - r[0])) * k
  const ox = [o(CAJA.esquinaX), o(CAJA.esquinaX), o(CAJA.esquinaX), o(CAJA.esquinaX)]
  const oy = [o(CAJA.esquinaY), o(CAJA.esquinaY), o(CAJA.esquinaY), o(CAJA.esquinaY)]
  const separa = (arr, i, j) => {
    if (Math.abs(arr[i] - arr[j]) >= CAJA.difMin * k) return
    if (arr[i] < arr[j]) arr[j] = arr[i] + CAJA.difMin * k
    else arr[i] = arr[j] + CAJA.difMin * k
  }
  separa(oy, 0, 1); separa(oy, 2, 3); separa(ox, 0, 3); separa(ox, 1, 2)
  return [[-hx - ox[0], -hy - oy[0]], [hx + ox[1], -hy - oy[1]], [hx + ox[2], hy + oy[2]], [-hx - ox[3], hy + oy[3]]]
}
const rectDe = (hx, hy) => [[-hx, -hy], [hx, -hy], [hx, hy], [-hx, hy]]

// Una curva cuadrática de a a b combada `k` hacia afuera (positivo), en `n` tramos (sin el punto b).
function combar(a, b, k, n, out) {
  const ex = b[0] - a[0], ey = b[1] - a[1], L = Math.hypot(ex, ey) || 1
  // contorno antihorario: afuera es (ey, -ex)
  const cx = (a[0] + b[0]) / 2 + (ey / L) * k * 2, cy = (a[1] + b[1]) / 2 - (ex / L) * k * 2
  for (let i = 0; i < n; i++) {
    const t = i / n, u = 1 - t
    out.push([u * u * a[0] + 2 * u * t * cx + t * t * b[0], u * u * a[1] + 2 * u * t * cy + t * t * b[1]])
  }
}

// La forma de una frase: las mallas del relleno y del borde, la caja que ocupa (con el borde), dónde está su
// orilla en cada dirección (para la colita) y la colita.
function armarForma(tipo, tx, ty, semilla) {
  const az = azarDe(semilla)
  if (tipo === 'estrella') {
    const R = Math.max(0.62, (Math.hypot(tx, ty) + 0.2) / INNER_RATIO)
    const inner = R * INNER_RATIO
    const f = puntosEstrella(R, inner)
    const b = puntosEstrella(R + BORDER, inner + BORDER)
    const r = R + BORDER
    return {
      tipo, R,
      relleno: mallaDeContorno(f.base, f.reg),
      borde: mallaDeContorno(b.base, b.reg),
      caja: { x0: -r, x1: r, y0: -r, y1: r },
      salida: () => inner,
      cola: { dentro: inner - 0.55 * R, largo: (TAIL_K - INNER_RATIO) * R, medio: 0.22 * R },
    }
  }
  const hx = Math.max(CAJA.minX, tx + CAJA.padX), hy = Math.max(CAJA.minY, ty + CAJA.padY)
  const rect = rectDe(hx, hy)
  let fBase, fReg, bBase, bReg, orilla
  if (tipo === 'pincel') {
    const q = esquinasChuecas(hx, hy, az, 0.75)
    const N = 8
    fBase = []; fReg = []; bBase = []; bReg = []
    // el borde: sus esquinas más afuera y sus lados más combados que los del relleno, distinto en cada uno,
    // así la tinta sale de grueso disparejo, como de pincel
    const qb = contornoAfuera(q, BORDER).map((p, i) => {
      const L = Math.hypot(p[0], p[1]) || 1, extra = 0.015 + az() * 0.07
      return [p[0] + (p[0] / L) * extra, p[1] + (p[1] / L) * extra]
    })
    const rb = contornoAfuera(rect, BORDER)
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4
      const kf = 0.015 + az() * 0.035
      combar(q[i], q[j], kf, N, fBase)
      combar(qb[i], qb[j], kf + 0.02 + az() * 0.06, N, bBase)
      combar(rect[i], rect[j], 0, N, fReg)
      combar(rb[i], rb[j], 0, N, bReg)
    }
    orilla = fBase
  } else if (tipo === 'dientes') {
    const q = esquinasChuecas(hx, hy, az)
    const paso = 0.34, amp = 0.13
    fBase = []; fReg = []
    for (let i = 0; i < 4; i++) {
      const a = q[i], b = q[(i + 1) % 4], ra = rect[i], rb2 = rect[(i + 1) % 4]
      const ex = b[0] - a[0], ey = b[1] - a[1], L = Math.hypot(ex, ey) || 1
      const nx = ey / L, ny = -ex / L
      const k = Math.max(2, Math.round(L / paso))
      for (let j = 0; j < k; j++) {
        const u = j / k, u2 = (j + 0.5) / k, A = amp * (0.55 + az() * 0.9)
        fBase.push([a[0] + ex * u, a[1] + ey * u])
        fBase.push([a[0] + ex * u2 + nx * A, a[1] + ey * u2 + ny * A])
        fReg.push([ra[0] + (rb2[0] - ra[0]) * u, ra[1] + (rb2[1] - ra[1]) * u])
        fReg.push([ra[0] + (rb2[0] - ra[0]) * u2, ra[1] + (rb2[1] - ra[1]) * u2])
      }
    }
    bBase = contornoAfuera(fBase, BORDER)
    bReg = contornoAfuera(fReg, BORDER)
    orilla = q
  } else {
    const q = esquinasChuecas(hx, hy, az)
    fBase = q; fReg = rect
    bBase = contornoAfuera(q, BORDER, 4); bReg = contornoAfuera(rect, BORDER, 4)
    orilla = q
  }
  const c = cajaDe(bBase)
  return {
    tipo, R: Math.max(c.x1 - c.x0, c.y1 - c.y0) / 2,
    relleno: mallaDeContorno(fBase, fReg),
    borde: mallaDeContorno(bBase, bReg),
    caja: c,
    salida: (ux, uy) => salidaPoligono(orilla, ux, uy),
    cola: COLA_CAJA,
  }
}

// La colita: un triángulo de la orilla del globo hacia su personaje, que se rehace cada cuadro (3 vértices). La
// base queda DENTRO del globo (el blanco la tapa); el borde es más ancho y más largo, así solo se ve su contorno
// en lo que sale.
function mallaColita() {
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3))
  return geo
}
// (ux, uy): hacia su personaje, en el marco del globo ya inclinado.
function ponerColita(forma, ux, uy, relleno, borde) {
  if (!forma || !relleno || !borde) return
  const sal = forma.salida(ux, uy)
  const { dentro, largo, medio } = forma.cola
  const d0 = Math.max(0, sal - dentro), L = sal + largo
  const px = -uy, py = ux
  const adentro = (x, y) => {
    const r = Math.hypot(x, y)
    if (r < 1e-6) return [x, y]
    const s = Math.max(0, forma.salida(x / r, y / r) - 0.05)
    return r > s ? [(x / r) * s, (y / r) * s] : [x, y]
  }
  const escribe = (geo, w, punta) => {
    const a = geo.attributes.position.array
    const b1 = adentro(ux * d0 + px * w, uy * d0 + py * w)
    const b2 = adentro(ux * d0 - px * w, uy * d0 - py * w)
    a[0] = b1[0]; a[1] = b1[1]; a[2] = 0
    a[3] = b2[0]; a[4] = b2[1]; a[5] = 0
    a[6] = ux * punta; a[7] = uy * punta; a[8] = 0
    geo.attributes.position.needsUpdate = true
  }
  escribe(relleno, medio, L)
  escribe(borde, medio + 0.05, L + TAIL_EXTRA)
}
// La punta de la colita (en el marco del globo inclinado), para la animación y el acomodo.
function largoColita(forma, ux, uy) {
  return forma.salida(ux, uy) + forma.cola.largo
}

// ── Dónde va cada globo (Oscar, 2026-11-22) ──────────────────────────────────
// Los globos (Skulley, Argus, M.A.D.R.E.) y los cuerpos de quienes hablan se
// anotan aquí. Cada cuadro, del globo más viejo al más nuevo, cada uno prueba
// lugares alrededor de su personaje (su diagonal de siempre, más alto, o del
// otro lado) y se queda con el que no tapa ningún cuerpo (el suyo ni el de los
// demás, hablen o no) ni a los globos ya acomodados, no se sale de la pantalla y
// lo aleja menos. Su lugar manda mientras siga libre: cambia si se ocupa o si
// hay uno mucho mejor, y no más de una vez cada CAMBIO_MS. Dentro de un lado se
// desliza; al otro lado se va y renace. Se aparta al instante (nunca se ve
// encimado) y regresa suave. Todo se mide en pixeles de la pantalla.
const GLOBOS = new Set()
const CUERPOS = new Set()
const coordina = { cuadro: -1, orden: 0 }
// desarrollo: window.__globos da los globos y los cuerpos (para medir encimados)
if (import.meta.env.DEV && typeof window !== 'undefined') window.__globos = { GLOBOS, CUERPOS, depurar: () => depurar() }
// Con aire para el rebote de la entrada (se pasa 12 % de tamaño un instante).
const MARGEN_GLOBOS_PX = 16
const MARGEN_CUERPO_PX = 8
const MARGEN_PANTALLA_PX = 14
// Franjas de la interfaz (botones arriba, barra de secciones y retrato abajo):
// meterse ahí cuesta, para que el texto no quede detrás.
const FRANJA_ARRIBA_PX = 80
const FRANJA_ABAJO_PX = 100
const PESO_FRANJA = 1.5
const T_MAX = 5           // lo más que se aleja de su lugar (unidades del mundo)
const ELEV_MAX = (80 * Math.PI) / 180
const PASOS_ELEV = 5
const BAJAR = [20, 40]    // grados por debajo de su diagonal que también prueba
const ELEV_MIN = (-40 * Math.PI) / 180
const PESO_ELEV = 1.2     // px por cada grado que sube de su diagonal
const PESO_BAJA = 2       // y por cada grado que baja (se lee menos natural)
const PESO_LADO = 40      // px por irse del otro lado
const PESO_PANTALLA = 4   // px por cada px que se sale de la pantalla
const PESO_COLA = 60      // la colita encima de otro personaje
const QUEDARSE = 30       // ventaja de su lugar actual, para que no brinque por nada
const CAMBIO_MS = 600
const URGE = 120          // tan peor está su lugar que cambia sin esperar
const REVISAR_MS = 90
const RESORTE = 11        // el deslizamiento a otro lugar del mismo lado
const F = { cam: null, w: 1, h: 1 }
const _pos = new THREE.Vector3(), _c = new THREE.Vector3(), _b = new THREE.Vector3()
const _v = new THREE.Vector3(), _proy = new THREE.Vector3()
const _fwd = new THREE.Vector3(), _der = new THREE.Vector3(), _hz = new THREE.Vector3()
const _q = [0, 0]
const _e0 = {}, _e1 = {}

function crearGlobo() {
  return {
    vivo: false, nacio: 0, porDecidir: false, cuadro: -1, saltar: false, menosMov: false, espera: false,
    quiere: false, listo: false, frase: '',
    g: null, geos: null, cuerpo: null,
    partes: { anim: null, sombra: null, sombraCola: null, colaBorde: null, colaRelleno: null },
    anim: { fase: 'oculto', t: 0, k: 0, w: 0, e: 0, picos: 1, sombra: 1, k0: 0, w0: 0, e0: 0, p0: 1, s0: 1, rapido: false, luego: null, frase: null },
    phi: 0, phiObj: 0, vel: 0, t: 0, objetivo: -1, cambio: 0, revisar: 0, atorado: false,
    candidatos: [], phi0: 0, len: 1,
    caja: { x: 0, y: 0, x0: 0, y0: 0, x1: 0, y1: 0, cx: 0, cy: 0 },
    ax: 0, ay: 0, dirX: -0.6, dirY: -0.8,
    ancla: new THREE.Vector3(), derecha: new THREE.Vector3(), frente: new THREE.Vector3(),
    arriba: new THREE.Vector3(), vertical: new THREE.Vector3(0, 1, 0), off: new THREE.Vector3(),
    s: 1, forma: null,
  }
}

function crearCuerpo() {
  return { ancla: new THREE.Vector3(), ev: null, cuadro: -1, vivo: false, ok: false, rect: { x0: 0, y0: 0, x1: 0, y1: 0 } }
}

function aPantalla(v, out) {
  _proy.copy(v).project(F.cam)
  out[0] = (_proy.x + 1) * F.w / 2
  out[1] = (1 - _proy.y) * F.h / 2
  return _proy.z < 1
}

function distRect(x, y, r) {
  return Math.hypot(Math.max(r.x0 - x, 0, x - r.x1), Math.max(r.y0 - y, 0, y - r.y1))
}

// El cuerpo es un cilindro vertical alrededor del ancla ({ abajo, arriba, radio }
// en unidades del mundo); en pantalla, la caja de sus ocho esquinas.
function rectCuerpo(cu) {
  const { abajo, arriba, radio } = cu.ev
  const r = cu.rect
  r.x0 = Infinity; r.y0 = Infinity; r.x1 = -Infinity; r.y1 = -Infinity
  cu.ok = true
  for (let i = 0; i < 8; i++) {
    _v.copy(cu.ancla)
      .addScaledVector(F.cam.up, i & 1 ? arriba : -abajo)
      .addScaledVector(_der, i & 2 ? radio : -radio)
      .addScaledVector(_hz, i & 4 ? radio : -radio)
    if (!aPantalla(_v, _q)) { cu.ok = false; return }
    if (_q[0] < r.x0) r.x0 = _q[0]
    if (_q[0] > r.x1) r.x1 = _q[0]
    if (_q[1] < r.y0) r.y0 = _q[1]
    if (_q[1] > r.y1) r.y1 = _q[1]
  }
}

// Donde va el grupo del globo en el ángulo `phi` (0 = a la derecha de su
// personaje, π/2 = arriba, π = a la izquierda), alejado `t` más de lo normal.
function basePos(e, phi, t, out) {
  const d = e.len + t
  return out.copy(e.ancla)
    .addScaledVector(e.derecha, Math.cos(phi) * d)
    .addScaledVector(e.vertical, Math.sin(phi) * d)
    .addScaledVector(e.frente, e.off.z)
}

// Distancia entre dos cajas de la pantalla ({ x0, y0, x1, y1 }): negativa si se enciman (lo que falta para
// separarlas por el lado más corto).
function huecoCajas(a, b) {
  const gx = Math.max(b.x0 - a.x1, a.x0 - b.x1), gy = Math.max(b.y0 - a.y1, a.y0 - b.y1)
  return gx > 0 && gy > 0 ? Math.hypot(gx, gy) : Math.max(gx, gy)
}
// Distancia con signo de un punto a una caja (negativa adentro).
function huecoPunto(x, y, b) {
  const dx = Math.max(b.x0 - x, x - b.x1), dy = Math.max(b.y0 - y, y - b.y1)
  if (dx <= 0 && dy <= 0) return Math.max(dx, dy)
  return Math.hypot(Math.max(dx, 0), Math.max(dy, 0))
}

// Su caja en pantalla (con el borde, la inclinación, el aire del rebote y la sombra) y la punta de la colita
// (hacia su personaje). Hasta el 2026-12-03 era un círculo: con las cajas anchas habría apartado de más.
const MARGEN_REBOTE = 1.06
function evaluar(e, phi, t, out) {
  basePos(e, phi, t, _pos)
  _c.copy(_pos).addScaledVector(e.arriba, CY * e.s)
  if (!aPantalla(_c, _q) || !e.forma) {
    // Detrás de la cámara: no se ve ni estorba a nadie.
    out.x = out.cx = out.x0 = out.x1 = -1e6; out.y = out.cy = out.y0 = out.y1 = -1e6
    return out
  }
  const x = _q[0], y = _q[1]
  _b.copy(_c).addScaledVector(e.derecha, e.s)
  aPantalla(_b, _q)
  const ppu = Math.hypot(_q[0] - x, _q[1] - y) // px de una unidad del globo
  const c = e.forma.caja
  const ci = Math.cos(INCLINA), si = Math.sin(INCLINA)
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity
  for (let i = 0; i < 4; i++) {
    const lx = i & 1 ? c.x1 : c.x0, ly = i & 2 ? c.y1 : c.y0
    const X = (ci * lx - si * ly) * MARGEN_REBOTE, Y = (si * lx + ci * ly) * MARGEN_REBOTE
    const sx = x + X * ppu, sy = y - Y * ppu
    if (sx < x0) x0 = sx
    if (sx > x1) x1 = sx
    if (sy < y0) y0 = sy
    if (sy > y1) y1 = sy
  }
  const sombra = SHADOW_OFF * ppu
  out.x = x; out.y = y
  out.x0 = x0; out.x1 = x1 + sombra; out.y0 = y0; out.y1 = y1 + sombra
  const dx = e.ax - x, dy = e.ay - y
  const dl = Math.hypot(dx, dy) || 1
  // hacia su personaje en el marco del globo inclinado (la pantalla va con y hacia abajo)
  const ux = dx / dl, uy = -dy / dl
  const lu = largoColita(e.forma, ci * ux + si * uy, -si * ux + ci * uy)
  const cola = Math.min(dl, (lu + TAIL_EXTRA) * ppu)
  out.cx = x + (dx / dl) * cola
  out.cy = y + (dy / dl) * cola
  return out
}

// Lo menos que hay que alejarlo en ese ángulo para que no tape ningún cuerpo ni
// a los globos ya acomodados (ni su colita a ellos, ni las suyas a él).
// Infinity si no hay lugar antes de T_MAX; entonces _traza dice dónde tapa menos.
const _traza = { t: 0, falta: Infinity }
function trazar(e, phi, hechos, cuerpos) {
  let t = 0
  _traza.t = 0; _traza.falta = Infinity
  for (let it = 0; it < 16; it++) {
    const a = evaluar(e, phi, t, _e0)
    let falta = 0
    for (const cu of cuerpos) falta = Math.max(falta, MARGEN_CUERPO_PX - huecoCajas(a, cu.rect))
    for (const o of hechos) {
      const c = o.caja
      falta = Math.max(falta,
        MARGEN_GLOBOS_PX - huecoCajas(a, c),
        MARGEN_GLOBOS_PX * 0.5 - huecoPunto(a.cx, a.cy, c),
        MARGEN_GLOBOS_PX * 0.5 - huecoPunto(c.cx, c.cy, a))
    }
    if (falta <= 0.5) return t
    if (falta < _traza.falta) { _traza.falta = falta; _traza.t = t }
    // Alejarse 1 unidad lo mueve k px y la distancia sube a lo más eso: nunca se pasa.
    const b = evaluar(e, phi, t + 0.25, _e1)
    const k = Math.hypot(b.x - a.x, b.y - a.y) / 0.25
    if (k < 1e-3) return Infinity
    t += falta / k
    if (t > T_MAX) return Infinity
  }
  return Infinity
}

function ladoDe(phi) { return Math.cos(phi) >= 0 ? 1 : -1 }

// Cuánto cuesta ese lugar, en px: lo que se aleja, lo que sube, irse del otro
// lado, salirse de la pantalla y dejar la colita encima de otro personaje.
function puntuar(e, phi, t, ladoPref, cuerpos) {
  if (!isFinite(t)) return Infinity
  const a = evaluar(e, phi, t, _e0)
  const b = evaluar(e, phi, t + 0.25, _e1)
  let s = t * (Math.hypot(b.x - a.x, b.y - a.y) / 0.25)
  const elev = ladoDe(phi) > 0 ? phi : Math.PI - phi
  s += (elev >= e.phi0 ? PESO_ELEV : PESO_BAJA) * Math.abs(elev - e.phi0) * (180 / Math.PI)
  if (ladoDe(phi) !== ladoPref) s += PESO_LADO
  const M = MARGEN_PANTALLA_PX
  s += PESO_PANTALLA * (Math.max(0, M - a.x0) + Math.max(0, a.x1 - (F.w - M))
    + Math.max(0, M - a.y0) + Math.max(0, a.y1 - (F.h - M)))
  s += PESO_FRANJA * (Math.max(0, FRANJA_ARRIBA_PX - a.y0) + Math.max(0, a.y1 - (F.h - FRANJA_ABAJO_PX)))
  for (const cu of cuerpos) {
    if (cu !== e.cuerpo && distRect(a.cx, a.cy, cu.rect) < 1) { s += PESO_COLA; break }
  }
  return s
}

const _mejor = { i: -1, phi: 0, s: Infinity, actual: Infinity, valido: false }
function elegir(e, hechos, cuerpos, ladoPref, actualIdx) {
  _mejor.i = -1; _mejor.s = Infinity; _mejor.actual = Infinity
  const C = e.candidatos
  let menosMalo = 0, faltaMin = Infinity
  for (let i = 0; i < C.length; i++) {
    const t = trazar(e, C[i], hechos, cuerpos)
    if (!isFinite(t) && _traza.falta < faltaMin) { faltaMin = _traza.falta; menosMalo = i }
    const s = puntuar(e, C[i], t, ladoPref, cuerpos)
    if (i === actualIdx) _mejor.actual = s
    if (s < _mejor.s) { _mejor.s = s; _mejor.i = i; _mejor.phi = C[i] }
  }
  _mejor.valido = _mejor.i >= 0
  if (!_mejor.valido) {
    // Sin lugar libre en ningún lado (todos amontonados): donde tapa menos.
    _mejor.i = menosMalo
    _mejor.phi = C[menosMalo]
  }
  return _mejor
}

function visibleEnEscena(o) {
  for (; o; o = o.parent) if (!o.visible) return false
  return true
}

function coordinarGlobos(state, delta) {
  const cuadro = state.clock.elapsedTime
  if (coordina.cuadro === cuadro) return
  coordina.cuadro = cuadro
  F.cam = state.camera; F.w = state.size.width; F.h = state.size.height
  const activos = [], esperan = []
  for (const e of GLOBOS) {
    const enEscena = e.g && e.cuadro === cuadro && visibleEnEscena(e.g.parent)
    if (enEscena && e.espera && e.quiere && e.anim.fase === 'oculto') esperan.push(e)
    if (!enEscena || e.anim.fase === 'oculto') { e.vivo = false; continue }
    if (!e.vivo) { e.vivo = true; e.nacio = ++coordina.orden; e.porDecidir = true }
    activos.push(e)
  }
  if (!activos.length && !esperan.length) return
  F.cam.getWorldDirection(_fwd)
  _der.crossVectors(_fwd, F.cam.up).normalize()
  _hz.set(_fwd.x, 0, _fwd.z)
  if (_hz.lengthSq() < 1e-8) _hz.set(0, 0, -1)
  _hz.normalize()
  const cuerpos = []
  for (const cu of CUERPOS) {
    if (cu.cuadro !== cuadro || !cu.vivo || !cu.ev) continue
    rectCuerpo(cu)
    if (cu.ok) cuerpos.push(cu)
  }
  activos.sort((p, q) => p.nacio - q.nacio)
  const dt = Math.min(delta, 0.1)
  const ahora = performance.now()
  const hechos = []
  for (const e of activos) {
    const enCuadro = aPantalla(e.ancla, _q) && _q[0] >= 0 && _q[0] <= F.w && _q[1] >= 0 && _q[1] <= F.h
    e.ax = _q[0]; e.ay = _q[1]
    if (e.saltar) {
      // Ya se encogió del lado de antes: renace en el nuevo.
      e.saltar = false
      e.phi = e.phiObj; e.vel = 0; e.t = 0
    }
    const enPop = e.anim.luego != null
    if (e.porDecidir) {
      e.porDecidir = false
      const m = elegir(e, hechos, cuerpos, 1, -1)
      if (!m.valido || !enCuadro) {
        // No cabe sin tapar a alguien (o su personaje no se ve): espera su turno.
        e.espera = true; e.vivo = false
        e.anim.fase = 'oculto'; e.anim.k = 0; e.g.visible = false
        continue
      }
      e.phi = e.phiObj = m.phi; e.vel = 0; e.t = 0
      e.objetivo = m.i; e.cambio = ahora; e.revisar = ahora + REVISAR_MS
    } else if (!enPop && e.anim.fase !== 'sale' && (ahora >= e.revisar || e.atorado)) {
      // Los demás lugares se revisan cada REVISAR_MS (o ya, si en el suyo no cabe).
      e.revisar = ahora + REVISAR_MS
      const m = elegir(e, hechos, cuerpos, ladoDe(e.phiObj), e.objetivo)
      if (e.atorado) {
        // Lo encerraron (quieto o deslizándose): nunca se queda ni cruza encima
        // de nadie. Se va y renace en el mejor lugar libre, o espera a que haya uno.
        if (m.valido) { e.objetivo = m.i; e.phiObj = m.phi; e.cambio = ahora }
        iniciarAnim(e.anim, 'sale', { rapido: true, luego: m.valido ? 'salta' : 'espera' })
      } else if (m.i !== e.objetivo && (!isFinite(m.actual)
        || (m.s + QUEDARSE < m.actual && (ahora - e.cambio > CAMBIO_MS || m.actual - m.s > URGE)))) {
        e.objetivo = m.i; e.phiObj = m.phi; e.cambio = ahora
        // Al otro lado se va y renace allá; del mismo lado se desliza.
        if (ladoDe(m.phi) !== ladoDe(e.phi)) iniciarAnim(e.anim, 'sale', { rapido: true, luego: 'salta' })
      }
    }
    const phiAntes = e.phi
    if (e.anim.luego == null && e.phi !== e.phiObj) {
      // Resorte crítico exacto: no se pasa de largo con ningún dt (a pocos
      // cuadros por segundo el de Euler cruzaba por encima de la cabeza).
      const x0 = e.phi - e.phiObj, v0 = e.vel
      const ex = Math.exp(-RESORTE * dt), c = v0 + RESORTE * x0
      e.phi = e.phiObj + (x0 + c * dt) * ex
      e.vel = (v0 - RESORTE * c * dt) * ex
      // Nunca cruza al otro lado deslizándose (eso es con pop).
      const lado = ladoDe(e.phiObj)
      if (ladoDe(e.phi) !== lado) { e.phi = lado > 0 ? Math.PI / 2 : Math.PI / 2 + 1e-4; e.vel = 0 }
      if (Math.abs(e.phi - e.phiObj) < 1e-4 && Math.abs(e.vel) < 1e-3) { e.phi = e.phiObj; e.vel = 0 }
    }
    let falta = trazar(e, e.phi, hechos, cuerpos)
    e.atorado = !isFinite(falta)
    if (e.atorado && e.phi !== phiAntes) {
      // El paso del deslizamiento cae encima de alguien: no lo da (se queda
      // donde sí cabe) y en el siguiente cuadro se va y renace en su lugar.
      const antes = trazar(e, phiAntes, hechos, cuerpos)
      if (isFinite(antes)) { e.phi = phiAntes; e.vel = 0; falta = antes }
      else falta = trazar(e, e.phi, hechos, cuerpos)
    }
    if (!isFinite(falta)) e.t = _traza.t
    else e.t = falta >= e.t ? falta : e.t + (falta - e.t) * (1 - Math.exp(-6 * dt))
    evaluar(e, e.phi, e.t, e.caja)
    hechos.push(e)
  }
  for (const e of hechos) aplicarGlobo(e)
  // Los que esperan turno entran en cuanto hay un lugar libre.
  for (const e of esperan) {
    if (ahora < e.revisar) continue
    e.revisar = ahora + REVISAR_MS
    const enCuadro = aPantalla(e.ancla, _q) && _q[0] >= 0 && _q[0] <= F.w && _q[1] >= 0 && _q[1] <= F.h
    e.ax = _q[0]; e.ay = _q[1]
    if (enCuadro && elegir(e, hechos, cuerpos, 1, -1).valido) e.espera = false
  }
  if (import.meta.env.DEV) coordina.ultimo = { activos: hechos, cuerpos }
}

// desarrollo: window.__globos.depurar() da, por globo, cada lugar que prueba
// (ángulo, cuánto se aleja, lo que le falta si no cabe, su costo).
function depurar() {
  const u = coordina.ultimo
  if (!u) return null
  return u.activos.map((e, i) => {
    const hechos = u.activos.slice(0, i)
    return {
      fase: e.anim.fase, phi: Math.round(e.phi * 57.3), t: +e.t.toFixed(2), atorado: e.atorado,
      caja: [Math.round(e.caja.x0), Math.round(e.caja.y0), Math.round(e.caja.x1), Math.round(e.caja.y1)],
      lugares: e.candidatos.map((phi) => {
        const t = trazar(e, phi, hechos, u.cuerpos)
        const falta = isFinite(t) ? 0 : Math.round(_traza.falta)
        const c = evaluar(e, phi, isFinite(t) ? t : _traza.t, {})
        return { phi: Math.round(phi * 57.3), t: isFinite(t) ? +t.toFixed(2) : null, falta, costo: Math.round(puntuar(e, phi, t, ladoDe(e.phiObj), u.cuerpos)), c: [Math.round(c.x0), Math.round(c.y0), Math.round(c.x1), Math.round(c.y1)] }
      }),
    }
  })
}

// Lugar, colita, sombra, picos y la animación (escala, estirón y giro alrededor
// de la punta de la colita: sale de la boca de su personaje y regresa a ella).
function aplicarGlobo(e) {
  const g = e.g, an = e.anim, P = e.partes
  basePos(e, e.phi, e.t, g.position)
  g.scale.setScalar(e.s)
  _v.copy(e.ancla).sub(g.position)
  const lx = _v.dot(e.derecha) / e.s, ly = _v.dot(e.arriba) / e.s - CY
  const dl = Math.hypot(lx, ly)
  if (dl > 1e-3) { e.dirX = lx / dl; e.dirY = ly / dl }
  // la colita, en el marco del globo inclinado
  const ci = Math.cos(INCLINA), si = Math.sin(INCLINA)
  const ux = ci * e.dirX + si * e.dirY, uy = -si * e.dirX + ci * e.dirY
  const so = SHADOW_OFF * an.sombra
  ponerColita(e.forma, ux, uy, e.geos?.tailFill, e.geos?.tailBorder)
  if (P.sombra) P.sombra.position.set(so, -so, -0.02)
  if (P.sombraCola) P.sombraCola.position.set(so, -so, -0.021)
  ponerForma(e.geos?.fill, an.picos)
  ponerForma(e.geos?.border, an.picos)
  if (!P.anim || !e.forma) return
  // la punta de la colita, de regreso al marco de la animación
  const L = largoColita(e.forma, ux, uy)
  const px = (ci * ux - si * uy) * L, py = CY + (si * ux + ci * uy) * L
  const k = Math.max(an.k, 0.001)
  const sa = k * (1 + an.e), sp = k * (1 - 0.6 * an.e)
  const cb = -e.dirX, sb = -e.dirY // eje: de la punta de la colita al centro
  const m00 = sa * cb * cb + sp * sb * sb, m01 = (sa - sp) * cb * sb, m11 = sa * sb * sb + sp * cb * cb
  const cw = Math.cos(an.w), sw = Math.sin(an.w)
  const l00 = cw * m00 - sw * m01, l01 = cw * m01 - sw * m11
  const l10 = sw * m00 + cw * m01, l11 = sw * m01 + cw * m11
  P.anim.matrix.set(
    l00, l01, 0, px - (l00 * px + l01 * py),
    l10, l11, 0, py - (l10 * px + l11 * py),
    0, 0, 1, 0,
    0, 0, 0, 1,
  )
  P.anim.matrixWorldNeedsUpdate = true
}

// ── Cómo entra y sale (Oscar, 2026-11-22: "no solo un fade in and out") ─────
// Entra: sale disparado de la punta de la colita, se pasa de tamaño y regresa
// con rebote, estirado hacia afuera al principio y aplastado en el rebote; los
// picos brotan, se mece hasta su lugar y la sombra se despega del piso.
// Frase nueva con el globo puesto: rebote chico (tapa el cambio de tamaño).
// Sale: se infla un poquito, la sombra se pega, y lo chupa la colita girando.
const ENTRA = 0.5, REBOTE = 0.42, SALE_A = 0.07, SALE_B = 0.19
const TAU = Math.PI * 2

function iniciarAnim(an, fase, extra) {
  an.k0 = an.k; an.w0 = an.w; an.e0 = an.e; an.p0 = an.picos; an.s0 = an.sombra
  an.fase = fase; an.t = 0; an.rapido = false; an.luego = null
  if (extra) Object.assign(an, extra)
}

function quieto(an) { an.k = 1; an.w = 0; an.e = 0; an.picos = 1; an.sombra = 1 }

function terminarSalida(e) {
  const an = e.anim
  if (an.luego === 'espera') e.espera = true
  if (an.luego === 'salta') {
    iniciarAnim(an, 'entra', { rapido: true })
    an.k = 0
    e.saltar = true
  } else {
    an.fase = 'oculto'
    an.k = 0
  }
}

function avanzarAnim(e, dt) {
  const an = e.anim
  const enPie = an.fase === 'entra' || an.fase === 'visible' || an.fase === 'rebote'
  if (!e.quiere) e.espera = false
  if (e.quiere) {
    if ((an.fase === 'oculto' || (an.fase === 'sale' && !an.luego)) && e.listo && !e.espera) {
      iniciarAnim(an, 'entra')
      an.frase = e.frase
    } else if (enPie && e.listo && e.frase !== an.frase) {
      an.frase = e.frase
      if (an.fase !== 'entra') iniciarAnim(an, 'rebote')
    }
  } else if (enPie) iniciarAnim(an, 'sale')
  else if (an.fase === 'sale' && an.luego) an.luego = null
  if (an.fase === 'oculto') return
  an.t += dt
  // desarrollo: window.__globoAnimT = 0.12 congela la animación en ese segundo
  if (import.meta.env.DEV && typeof window !== 'undefined' && window.__globoAnimT != null) an.t = window.__globoAnimT
  const t = an.t
  const lado = ladoDe(e.phi)

  if (e.menosMov) {
    an.w = 0; an.e = 0; an.picos = 1; an.sombra = 1
    if (an.fase === 'entra') {
      an.k = suave(Math.min(1, t / 0.14))
      if (t >= 0.14) an.fase = 'visible'
    } else if (an.fase === 'sale') {
      an.k = an.k0 * (1 - suave(Math.min(1, t / 0.12)))
      if (t >= 0.12) terminarSalida(e)
    } else {
      an.fase = 'visible'
      an.k = 1
    }
    return
  }

  if (an.fase === 'entra') {
    const T = t * (an.rapido ? 1.4 : 1)
    an.k = 1 - Math.exp(-T / 0.085) * Math.cos(TAU * 2.7 * T)
    an.e = 0.3 * Math.exp(-T / 0.09) * Math.cos(TAU * 3.4 * T)
    an.w = -lado * 0.2 * Math.exp(-T / 0.11) * Math.cos(TAU * 2.2 * T)
    an.picos = 1 - Math.exp(-T / 0.07) * Math.cos(TAU * 3 * T)
    an.sombra = suave(clamp((T - 0.06) / 0.24, 0, 1))
    if (T >= ENTRA) { an.fase = 'visible'; quieto(an) }
  } else if (an.fase === 'rebote') {
    an.k = 1 - 0.13 * Math.exp(-t / 0.09) * Math.cos(TAU * 2.8 * t)
    an.e = -0.12 * Math.exp(-t / 0.08) * Math.cos(TAU * 3.4 * t)
    an.w = -lado * 0.07 * Math.exp(-t / 0.1) * Math.sin(TAU * 2.4 * t)
    an.picos = 1 - 0.6 * Math.exp(-t / 0.07) * Math.cos(TAU * 3 * t)
    an.sombra = 1
    if (t >= REBOTE) { an.fase = 'visible'; quieto(an) }
  } else if (an.fase === 'sale') {
    // Si se quita porque lo encerraron (luego): sin inflarse y el doble de rápido,
    // para que no se quede encima de quien se le metió.
    const T = t * (an.luego ? 2.2 : an.rapido ? 1.5 : 1)
    const A = an.luego ? 0 : SALE_A
    if (T < A) {
      const u = suave(T / A)
      an.k = an.k0 * (1 + 0.07 * u)
      an.sombra = an.s0 * (1 - u)
      an.picos = an.p0 + (1.12 - an.p0) * u
      an.e = an.e0 * (1 - u)
      an.w = an.w0
    } else {
      const u = Math.min(1, (T - A) / SALE_B)
      an.k = an.k0 * (A ? 1.07 : 1) * (1 - u * u)
      an.sombra = A ? 0 : an.s0 * (1 - u)
      an.picos = (A ? 1.12 : an.p0) * (1 - 0.75 * u)
      an.e = 0.25 * u
      an.w = an.w0 + lado * 0.3 * u * u
      if (u >= 1) terminarSalida(e)
    }
  } else quieto(an)
}

// Los programas que estrena la primera viñeta de la visita (el texto de troika y la
// trama encima del globo): montados desde el warm-up bajo el piso, donde no se ven,
// para que se compilen con la escena. Antes se compilaban 2 programas con la primera
// frase de Skulley, Argus o el drone (un congelón en una visita sin caché).
// Mismas props que lo que pinta el globo: lo que cambie allá cambia aquí.
// Siempre encima de todo (al final de lo transparente, sin que la profundidad lo tape) y
// sus piezas sólidas (relleno, borde, sombra, colita) escriben profundidad 0, pegada a
// la cámara: la profundidad de campo (PostFX, parcharBurbuja) no desenfoca esa marca
// (2026-11-23, Oscar: cerca del borde de arriba les tocaba el desenfoque del bosque y no
// se leían). El texto y la trama no escriben: heredan la marca del relleno de abajo.
function materialesDeGlobo(g) {
  if (!g) return
  try {
    g.traverse((o) => {
      o.renderOrder = 9999
      if (!o.material) return
      const mats = Array.isArray(o.material) ? o.material : [o.material]
      for (const m of mats) {
        if (!m) continue
        m.transparent = true
        const solido = !m.isTroikaTextMaterial && !m.map
        // Con la prueba de profundidad apagada WebGL tampoco escribe profundidad: las
        // sólidas la llevan prendida con "pasa siempre" (igual de encima de todo).
        m.depthTest = solido
        m.depthFunc = THREE.AlwaysDepth
        m.depthWrite = solido
        if (solido) profundidadCero(m)
      }
    })
  } catch {}
}

function profundidadCero(m) {
  if (m.userData.profundidadCero) return
  m.userData.profundidadCero = true
  const previo = m.onBeforeCompile
  m.onBeforeCompile = function (shader, renderer) {
    previo?.call(this, shader, renderer)
    shader.fragmentShader = shader.fragmentShader.replace(/}\s*$/, '\tgl_FragDepth = 0.0;\n}\n')
  }
  m.customProgramCacheKey = () => 'globo-profundidad-cero'
  m.needsUpdate = true
}

const FUENTE_GLOBO = `${import.meta.env.BASE_URL}fonts/LuckiestGuy-Regular.ttf`
// la de las runas (globos del Unemployed Alien), en Bold: con el trazo delgado se veían débiles
const ESCALA_RUNAS = 1.35
export const FUENTE_RUNAS_GLOBO = `${import.meta.env.BASE_URL}fonts/skulley-glyph/SkulleyGlyphVariable-Bold.otf?v=2.2`

export function PrecalentarGlobo() {
  const grupo = useRef(null)
  useLayoutEffect(() => { materialesDeGlobo(grupo.current) })
  const tex = useMemo(() => {
    const t = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1)
    t.needsUpdate = true
    return t
  }, [])
  useEffect(() => () => tex.dispose(), [tex])
  return (
    <group ref={grupo} position={[0, -6, 0]} scale={0.01}>
      <mesh frustumCulled={false}>
        <planeGeometry args={[1, 1]} />
        <meshBasicMaterial color={'#fbfbfb'} opacity={0.98} />
      </mesh>
      <mesh frustumCulled={false}>
        <planeGeometry args={[1, 1]} />
        <meshBasicMaterial map={tex} transparent opacity={0.30} />
      </mesh>
      <Text
        fontSize={0.27}
        maxWidth={2.2}
        font={`${import.meta.env.BASE_URL}fonts/LuckiestGuy-Regular.ttf`}
        lineHeight={1.30}
        letterSpacing={0.025}
        color={'#111111'}
        anchorX="center"
        anchorY="middle"
        textAlign="center"
        outlineWidth={0.003}
        outlineColor={'#fbfbfb'}
        frustumCulled={false}
      >
        a
      </Text>
      {/* las runas del alien: así la fuente y sus letras ya están listas en su primer globo */}
      <Text
        fontSize={0.27}
        maxWidth={2.2}
        font={FUENTE_RUNAS_GLOBO}
        lineHeight={1.30}
        color={'#111111'}
        anchorX="center"
        anchorY="middle"
        textAlign="center"
        outlineWidth={0.003}
        outlineColor={'#fbfbfb'}
        frustumCulled={false}
      >
        abcdefghijklmnñopqrstuvwxyz¿?¡!.,
      </Text>
    </group>
  )
}

export default function SpeechBubble3D({
  anchorRef,
  visible = false,
  // displayText: what is shown (typing)
  // layoutText: full text to measure size (avoids jitter during typing)
  displayText = '',
  layoutText = '',
  // theme: enables special styles (easter egg)
  theme = 'normal', // 'normal' | 'egg'
  // Comic-style offset: to the right and above the character.
  // Note: applied relative to camera (right/up), not world.
  offset = [1.05, 0.85, 0],
  // El cuerpo de su personaje, que ningún globo debe tapar: cilindro vertical
  // alrededor del ancla, { abajo, arriba, radio } en unidades del mundo. Se
  // anota aunque este globo no hable.
  evitar = null,
  // fuente del texto (el Unemployed Alien habla en runas de SKULLEYGLYPH)
  fuente = null,
  // el color de quien habla (COLOR_PERSONAJE de lib/retratoDialogo.js): la sombra con el estilo sombra 'color'
  color = null,
}) {
  const { camera } = useThree()
  useSyncExternalStore(suscribirEstilo, versionEstilo)
  const fuenteTexto = fuente || FUENTE_GLOBO
  // las runas dibujan más chico que Luckiest Guy en el mismo tamaño: se agrandan (y caben menos
  // por renglón) para que se lean igual; sin espaciado (la ligadura LL no se arma con él)
  const runas = fuenteTexto === FUENTE_RUNAS_GLOBO
  const espaciado = runas ? 0 : 0.025
  const interlineado = runas ? 1.12 : 1.30
  const groupRef = useRef(null)
  const isEgg = theme === 'egg'
  const glob = useMemo(() => crearGlobo(), [])
  const cuerpo = useMemo(() => crearCuerpo(), [])
  const evitarRef = useRef(evitar)
  evitarRef.current = evitar
  useEffect(() => {
    GLOBOS.add(glob)
    CUERPOS.add(cuerpo)
    glob.cuerpo = cuerpo
    return () => { GLOBOS.delete(glob); CUERPOS.delete(cuerpo) }
  }, [glob, cuerpo])
  useEffect(() => {
    const mq = typeof window !== 'undefined' && window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null
    if (!mq) return undefined
    const f = () => { glob.menosMov = mq.matches }
    f()
    mq.addEventListener?.('change', f)
    return () => mq.removeEventListener?.('change', f)
  }, [glob])

  // ── SIZING MODEL ─────────────────────────────────────────────────────────
  // 1) FONT: the text size is FIXED and readable (never shrinks → no tiny text).
  // 2) The bubble GROWS to fit the text. Sin tope: con el de 2.4 la frase más
  //    larga quedaba a 0.02 del tope y una más larga se desbordaba.
  // El renglón es fijo por forma (no depende del tamaño del globo), así la medida converge una vez por frase
  // y nunca tiembla. La forma sale de la mitad del ancho y del alto del texto (`x`, `y`).
  const FONT = 0.27         // ← text size (fixed)
  const tamTexto = runas ? FONT * ESCALA_RUNAS : FONT
  const tipoDe = (texto) => (ESTILO.gritos && /[!¡]/.test(texto || '') ? 'dientes' : ESTILO.forma)
  // La medida va con el texto que se midió. Antes cada frase nueva regresaba el
  // globo a su tamaño base y esperaba el onSync del texto de medida; si la frase se
  // repetía, troika no tenía nada que sincronizar, no llegaba onSync y el globo
  // se quedaba chico con el texto desbordado (o "cortado": el texto oscuro que
  // cae fuera del blanco casi no se ve sobre el azul).
  const [medida, setMedida] = useState({ texto: null, x: 0.38, y: 0.3 })

  const tmp = useMemo(() => ({
    p: new THREE.Vector3(),
    right: new THREE.Vector3(),
    up: new THREE.Vector3(),
    fwd: new THREE.Vector3(),
    off: new THREE.Vector3(...offset),
    zAxis: new THREE.Vector3(),
    basisMat: new THREE.Matrix4(),
    smoothScale: 1,
    initialized: false,
    // IMPORTANT: deps must be [] so this object (and its smoothing state) is
    // created ONCE. `offset` arrives as a fresh array literal every parent
    // render; tmp.off is refreshed in useFrame instead.
  }), []) // eslint-disable-line react-hooks/exhaustive-deps

  // Nace ya en su escala (arrancando en 1 se encogía el primer segundo).
  useEffect(() => {
    if (visible) tmp.initialized = false
  }, [visible, tmp])

  // Los lugares que prueba: su diagonal de siempre (offset) y más alto, de los
  // dos lados de su personaje.
  const ox = offset?.[0] ?? 1.05
  const oy = offset?.[1] ?? 0.85
  useMemo(() => {
    glob.len = Math.hypot(ox, oy) || 1
    glob.phi0 = Math.atan2(oy, Math.abs(ox))
    const C = []
    const pasos = glob.phi0 < ELEV_MAX ? PASOS_ELEV : 0
    for (let i = 0; i <= pasos; i++) {
      const elev = glob.phi0 + (ELEV_MAX - glob.phi0) * (i / Math.max(1, pasos))
      C.push(elev, Math.PI - elev)
    }
    C.push(Math.PI / 2) // justo arriba
    for (const g of BAJAR) {
      const elev = glob.phi0 - (g * Math.PI) / 180
      if (elev >= ELEV_MIN) C.push(elev, Math.PI - elev)
    }
    glob.candidatos = C
  }, [glob, ox, oy])

  // La forma de la frase medida (se rehace cuando cambia la medida o el estilo). La irregularidad de las cajas
  // sale del texto: cada frase trae la suya y no cambia mientras se ve.
  const tipo = tipoDe(medida.texto)
  const forma = useMemo(
    () => armarForma(tipo, medida.x, medida.y, semillaDe(medida.texto)),
    [tipo, medida], // eslint-disable-line react-hooks/exhaustive-deps
  )
  const colitas = useMemo(() => ({ fill: mallaColita(), border: mallaColita() }), [])
  const burstGeos = useMemo(() => ({ fill: forma.relleno, border: forma.borde, tailFill: colitas.fill, tailBorder: colitas.border }), [forma, colitas])
  glob.geos = burstGeos
  glob.forma = forma
  useEffect(() => () => { try { forma.relleno.dispose(); forma.borde.dispose() } catch { } }, [forma])
  useEffect(() => () => { try { colitas.fill.dispose(); colitas.border.dispose() } catch { } }, [colitas])
  const sombraColor = ESTILO.sombra === 'color' && color ? color : '#000000'

  const halftoneTex = useMemo(() => {
    // Comic-style dot texture (procedural, no assets)
    const c = document.createElement('canvas')
    c.width = 256
    c.height = 256
    const ctx = c.getContext('2d')
    if (!ctx) return null

    ctx.clearRect(0, 0, c.width, c.height)
    // Transparent background
    ctx.globalAlpha = 1
    ctx.fillStyle = 'rgba(0,0,0,0)'
    ctx.fillRect(0, 0, c.width, c.height)

    // Dots
    const step = 16
    for (let y = 0; y < c.height + step; y += step) {
      for (let x = 0; x < c.width + step; x += step) {
        // radial gradient: denser at bottom-right
        const nx = x / c.width
        const ny = y / c.height
        const k = Math.pow(clamp((nx * 0.85 + ny * 1.05) * 0.62, 0, 1), 1.8)
        const r = 1 + k * 4.6
        const a = 0.05 + k * 0.35
        ctx.beginPath()
        ctx.fillStyle = `rgba(0,0,0,${a})`
        ctx.arc(x + (y / step % 2 ? step * 0.5 : 0), y, r, 0, Math.PI * 2)
        ctx.fill()
      }
    }

    const tex = new THREE.CanvasTexture(c)
    tex.wrapS = THREE.RepeatWrapping
    tex.wrapT = THREE.RepeatWrapping
    tex.repeat.set(1, 1)
    tex.needsUpdate = true
    return tex
  }, [])

  // Force always-visible (no occlusion) for readability. En cada render y no al
  // montar: al montar el componente regresa null (el grupo nace con la primera
  // frase) y nunca se aplicaba; así también alcanza al halftone que regresa al
  // salir del tema egg. Layout effect para que corra antes del primer cuadro.
  useLayoutEffect(() => { materialesDeGlobo(groupRef.current) })

  useFrame((state, delta) => {
    const a = anchorRef?.current
    if (!a) return
    try {
      const dt = Math.min(delta, 0.1) // cap for tab-out
      const cuadro = state.clock.elapsedTime
      if (offset) tmp.off.set(offset[0] || 0, offset[1] || 0, offset[2] || 0)
      a.getWorldPosition(tmp.p)
      // La cámara sin suavizar: con retraso el globo se mecía al orbitarla.
      camera.getWorldDirection(tmp.fwd).normalize()
      tmp.right.crossVectors(tmp.fwd, camera.up).normalize()

      // El cuerpo de su personaje, para que ningún globo lo tape (hable o no).
      const ev = evitarRef.current
      cuerpo.ev = ev
      if (ev) {
        cuerpo.ancla.copy(tmp.p)
        cuerpo.cuadro = cuadro
        cuerpo.vivo = visibleEnEscena(a)
      }

      const g = groupRef.current
      if (!g) return
      if (!tmp.initialized) { tmp.smoothScale = -1; tmp.initialized = true }

      // Mira a la cámara con una base ortonormal (sin cizalla al inclinarla).
      tmp.zAxis.copy(tmp.fwd).negate()
      tmp.up.crossVectors(tmp.zAxis, tmp.right).normalize()
      tmp.basisMat.makeBasis(tmp.right, tmp.up, tmp.zAxis)
      g.quaternion.setFromRotationMatrix(tmp.basisMat)

      // Escala por distancia, medida en su lugar de siempre: mide lo mismo en
      // pantalla (de lejos se achica un poco). Con el tope de 0.5 de antes, un
      // personaje cerca de la cámara traía un globo enorme que tapaba todo.
      _v.copy(tmp.p).addScaledVector(tmp.right, tmp.off.x).addScaledVector(camera.up, tmp.off.y)
      const targetScale = clamp(camera.position.distanceTo(_v) * 0.048, 0.12, 1.12)
      tmp.smoothScale = tmp.smoothScale < 0 ? targetScale : THREE.MathUtils.lerp(tmp.smoothScale, targetScale, 1 - Math.exp(-8 * dt))

      // Pegado al ancla, sin suavizar: el ancla es un empty fijo al personaje y
      // este paso corre después de moverse él y la cámara (prioridad 0.5).
      glob.g = g
      glob.cuadro = cuadro
      glob.ancla.copy(tmp.p)
      glob.derecha.copy(tmp.right)
      glob.frente.copy(tmp.fwd)
      glob.arriba.copy(tmp.up)
      glob.vertical.copy(camera.up).normalize()
      glob.off.copy(tmp.off)
      glob.s = tmp.smoothScale
      avanzarAnim(glob, dt)
      g.visible = glob.anim.fase !== 'oculto'
    } catch {}
  }, 0.5) // después de todo lo de prioridad 0 (jugador, cámara), antes del composer (1)
  // Ya con todos en su escala y su animación, cada uno en su lugar.
  useFrame((state, delta) => { try { coordinarGlobos(state, delta) } catch {} }, 0.6)

  const shouldRender = Boolean(visible && (displayText || layoutText))
  // Después de su primera frase el globo se queda montado y solo se oculta: al
  // desmontarse, la siguiente frase creaba Text nuevos de troika y three
  // compilaba 2 programas cada vez que alguien hablaba (medido el 2026-11-15 con
  // las reacciones de Argus en el juego de esferas; a Skulley le pasaba igual).
  // Lo que se ve es la última frase ya medida: una frase nueva espera su medida
  // (un par de cuadros) con la anterior puesta, y al irse se va con la suya.
  const fraseNueva = shouldRender ? (layoutText || displayText) : null
  const medido = shouldRender && medida.texto === fraseNueva
  const mostradoRef = useRef({ display: '', frase: '' })
  if (medido) mostradoRef.current = { display: displayText, frase: fraseNueva }
  const mostrado = mostradoRef.current
  glob.quiere = shouldRender
  glob.listo = medido
  glob.frase = mostrado.frase
  if (!shouldRender && !mostrado.frase) return null
  const textoMedir = fraseNueva || mostrado.frase
  const renglon = tipoDe(textoMedir) === 'estrella' ? RENGLON_ESTRELLA : RENGLON_CAJA

  // Avoid any interference with controls/clicks: no raycast
  const noRaycast = () => null

  return (
    <group ref={groupRef} raycast={noRaycast}>
      <group ref={(o) => { glob.partes.anim = o }} matrixAutoUpdate={false}>
        <group position={[0, CY, 0]} rotation={[0, 0, INCLINA]}>
          {/* Shadow: hard offset black burst + tail (pop-art drop). Su lugar lo
              pone aplicarGlobo (se despega al entrar). */}
          <mesh ref={(m) => { glob.partes.sombra = m }} geometry={burstGeos.border} frustumCulled={false} raycast={noRaycast}>
            <meshBasicMaterial color={sombraColor} opacity={0.9} />
          </mesh>
          <mesh ref={(m) => { glob.partes.sombraCola = m }} geometry={burstGeos.tailBorder} frustumCulled={false} raycast={noRaycast}>
            <meshBasicMaterial color={sombraColor} opacity={0.9} />
          </mesh>

          {/* Tail border (black) — drawn BEFORE the burst so its base is hidden by
              the white fill; only the protruding part keeps its black outline. */}
          <mesh ref={(m) => { glob.partes.colaBorde = m }} geometry={burstGeos.tailBorder} position-z={-0.001} frustumCulled={false} raycast={noRaycast}>
            <meshBasicMaterial color={isEgg ? '#ff2a2a' : '#000000'} opacity={0.98} />
          </mesh>

          {/* Border (thick black outline burst) */}
          <mesh geometry={burstGeos.border} frustumCulled={false} raycast={noRaycast}>
            <meshBasicMaterial color={isEgg ? '#ff2a2a' : '#000000'} opacity={0.98} />
          </mesh>

          {/* Fill (white burst) — covers the tail border's base → connected look */}
          <mesh geometry={burstGeos.fill} position-z={0.002} frustumCulled={false} raycast={noRaycast}>
            <meshBasicMaterial color={isEgg ? '#000000' : '#fbfbfb'} opacity={0.98} />
          </mesh>

          {/* Halftone overlay clipped to the burst — reduced opacity for readability */}
          {halftoneTex && !isEgg && (
            <mesh geometry={burstGeos.fill} position-z={0.003} frustumCulled={false} raycast={noRaycast}>
              <meshBasicMaterial map={halftoneTex} transparent opacity={0.30} />
            </mesh>
          )}

          {/* Tail fill (white) — on top; its base merges with the burst's white. */}
          <mesh ref={(m) => { glob.partes.colaRelleno = m }} geometry={burstGeos.tailFill} position-z={0.0035} frustumCulled={false} raycast={noRaycast}>
            <meshBasicMaterial color={isEgg ? '#000000' : '#fbfbfb'} opacity={0.98} />
          </mesh>

          {/* MEASUREMENT text (invisible): always renders the FULL phrase so the
              bubble is sized for the complete text — not the partial string being
              typed. This is what makes the bubble grow with the text reliably. */}
          <Text
            position={[0, 0, 0.009]}
            fontSize={tamTexto}
            maxWidth={renglon}
            font={fuenteTexto}
            lineHeight={interlineado}
            letterSpacing={espaciado}
            anchorX="center"
            anchorY="middle"
            textAlign="center"
            fillOpacity={0}
            visible={false}
            raycast={noRaycast}
            onSync={(troika) => {
              try {
                const info = troika?.textRenderInfo
                const bb = info?.blockBounds
                if (!bb || bb.length < 4) return
                // Grow the bubble to fit the FULL text: la mitad del ancho y del alto del bloque. Con la tinta
                // (visibleBounds) por si una palabra sola mide más que el renglón.
                const vb = info.visibleBounds?.length === 4 ? info.visibleBounds : bb
                const x = Math.max(Math.abs(bb[0]), Math.abs(bb[2]), Math.abs(vb[0]), Math.abs(vb[2]))
                const y = Math.max(Math.abs(bb[1]), Math.abs(bb[3]), Math.abs(vb[1]), Math.abs(vb[3]))
                // El texto que midió este resultado: si cambió a media medición,
                // troika.text ya es el nuevo y su onSync llega después.
                const texto = info.parameters?.text ?? troika.text
                setMedida((m) => (m.texto === texto && m.x === x && m.y === y ? m : { texto, x, y }))
              } catch {}
            }}
          >
            {textoMedir}
          </Text>

          {/* VISIBLE text: lo tecleado (vacío al empezar: antes salía la frase
              completa un instante). No onSync: no cambia el tamaño. */}
          <Text
            position={[0, 0, 0.01]}
            fontSize={tamTexto}
            maxWidth={renglon}
            font={fuenteTexto}
            lineHeight={interlineado}
            letterSpacing={espaciado}
            color={isEgg ? '#ff2a2a' : '#111111'}
            anchorX="center"
            anchorY="middle"
            textAlign="center"
            outlineWidth={0.003}
            outlineColor={isEgg ? '#000000' : '#fbfbfb'}
            raycast={noRaycast}
          >
            {mostrado.display}
          </Text>
        </group>
      </group>
    </group>
  )
}
