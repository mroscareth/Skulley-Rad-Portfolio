// La mochila de Argus en Skulley es un traductor (Oscar, 2026-11-29: "un prop para que Skulley entienda al
// Unemployed Alien"). Con ella puesta, lo que dice el alien se lee en letras (sus globos se escriben como los
// de Argus y su charla se revela como la de M.A.D.R.E.), y la pantalla de la mochila hace caras con los ojos de M.A.D.R.E.: parpadea, pasea la mirada,
// cambia de expresión sola de vez en cuando, reacciona a lo que le pasa a Skulley y, mientras traduce, habla.
// Sin three: lo leen AlienNPC, DialogoAlien y la pantalla (accesorios.js, que dibuja con estos uniforms).
import { getAccesorios, ACCESORIOS_EVENT } from './accesoriosEstado.js'

// La skin Cyborg también lo entiende (Oscar, 2026-12-04: "que con este skin el usuario también entienda al alien,
// como si trajera la mochila"): trae su traductor de fábrica.
let puesta = false
let cyborg = false
const tomar = (d) => { puesta = !!d?.mochila; cyborg = !!d?.cyborg }
function leer() { try { tomar(getAccesorios()) } catch { puesta = false; cyborg = false } }
if (typeof window !== 'undefined') {
  leer()
  window.addEventListener(ACCESORIOS_EVENT, (e) => {
    const d = e?.detail
    if (d) tomar(d)
    else leer()
  })
}

/** Si Skulley entiende al alien: trae puesta la mochila (y ya la ganó: getAccesorios la regresa apagada sin el
 *  logro) o la skin Cyborg. */
export function conTraductor() { return puesta || cyborg }
/** Si lo que traduce es la mochila (las frases que hablan de ella solo van con ella). */
export function conMochila() { return puesta }

// Los uniforms de la pantalla: los comparten todas las copias de la mochila (Player, retrato, rig), así que la
// carita es la misma en todos lados. Ojos (los de M.A.D.R.E.): abre (parpadeo), feliz (^), enojo (la cuchilla),
// triste (ceja y lágrima); y alto de la tapa plana, escala, giro y cuánto sube; uChicos: el ojo chiquito de la
// confundida. Boca, un tubo de globo: medio ancho, flecha del arco (+ sonrisa), radio del tubo, onda; uBoca2: abre
// (el tubo da la vuelta como un aro) y tapa (cierra la D de la risa). Extra: corazones, taches, estrellas, lengua.
export const PANTALLA_MOCHILA = {
  uTiempo: { value: 0 },
  uBarras: { value: 0 },
  uLatido: { value: 1 },
  uGlitch: { value: 0 },
  uRojo: { value: 0 },
  uMirar: { value: { x: 0, y: 0 } },
  uCara: { value: { x: 0, y: 0 } },
  uOjoA: { value: { x: 1, y: 0, z: 0, w: 0 } },
  uOjoA2: { value: { x: 0.6, y: 1, z: 0, w: 0 } },
  uOjoB: { value: { x: 1, y: 0, z: 0, w: 0 } },
  uOjoB2: { value: { x: 0.6, y: 1, z: 0, w: 0 } },
  uChicos: { value: { x: 0, y: 0 } },
  uBoca: { value: { x: 0.24, y: 0, z: 0.06, w: 0 } },
  uBoca2: { value: { x: 0, y: 0 } },
  uBocaPos: { value: { x: 0, y: 0 } },
  uExtra: { value: { x: 0, y: 0, z: 0, w: 0 } },
  uPregunta: { value: { x: 0, y: 1 } },
}
// cada cuánto cambia de cara sola (s), y el resorte con que llega a la nueva (un poco de rebote, de caricatura)
export const CARAS_MOCHILA = { cada: [2.2, 4.6], normalCada: [1.6, 3.2], rigidez: 240, amortigua: 0.72 }
// La mirada de M.A.D.R.E. (lib/pantallaDrone.js): brinca a donde va con un resorte que se pasa un poco, cada
// `cada` s; a veces lejos, a veces al centro.
export const MIRADA_MOCHILA = { cada: [0.7, 2.4], lejos: 0.35, centro: 0.3, hz: 5.5, hzVoltea: 4.2, amortigua: 0.36 }
// Su parpadeo de caricatura: cierra rápido, se queda un instante, abre pasándose (el ojo se estira de más) y se
// asienta; cada 1.8 a 4.8 s y a veces doble.
const PARPADEO = { cierra: 0.055, cerrado: 0.04, abre: 0.09, asienta: 0.16, pasa: 1.12, cada: [1.8, 4.8], doble: 0.22 }
// Voltear a los lados: [segundo, mirada x]
const VOLTEAR = [[0, -1], [0.75, 1], [1.5, -0.95], [2.05, 0]]
const VOLTEAR_DURA = 2.4
// el enojo pone la luz roja como alarma ([segundo, nivel]) y sale en 0.35 s; las fallas de señal, cada 5 a 10 s
const ALARMA = [[0, 1], [0.05, 0.15], [0.1, 1], [0.15, 0.35], [0.2, 1]]
const ROJO_SALE = 0.35
const FALLA = { cada: [5, 10], dura: [0.06, 0.16] }

// ---------------------------------------------------------------- las caras
// Los números de una cara, en un solo arreglo para mezclarlas con el resorte.
const OJO = { abre: 1, feliz: 0, enojo: 0, triste: 0, alto: 0.6, esc: 1, gira: 0, sube: 0, chico: 0 }
// la boca es un tubo: ancho y flecha del arco, radio del tubo (grosor), y abre: cuánto da la vuelta como aro
const BOCA = { ancho: 0.24, curva: 0, grosor: 0.06, onda: 0, x: 0, y: 0, abre: 0, tapa: 0 }
const EXTRA = { corazon: 0, tache: 0, estrella: 0, lengua: 0, barras: 0, pregunta: 0 }
const K_OJO = Object.keys(OJO), K_BOCA = Object.keys(BOCA), K_EXTRA = Object.keys(EXTRA)
const I_A = 0, I_B = K_OJO.length, I_BOCA = 2 * K_OJO.length, I_EXTRA = I_BOCA + K_BOCA.length

// mirar: { x, y } fija la mirada; 'circulo' la hace dar vueltas (mareado); 'voltea' voltea a los lados
function cara({ ojo = {}, ojoA = {}, ojoB = {}, boca = {}, extra = {}, mirar = null, anima = null, rojo = false }) {
  const a = { ...OJO, ...ojo, ...ojoA }
  const b = { ...OJO, ...ojo, ...ojoB }
  const m = { ...BOCA, ...boca }
  const x = { ...EXTRA, ...extra }
  return { v: [...K_OJO.map((k) => a[k]), ...K_OJO.map((k) => b[k]), ...K_BOCA.map((k) => m[k]), ...K_EXTRA.map((k) => x[k])], mirar, anima, rojo }
}

// a = el ojo de la izquierda del dueño (x negativa en la pantalla), b = el de la derecha (el de la lágrima)
export const CARAS = {
  normal: cara({}),
  feliz: cara({ ojo: { feliz: 1 }, boca: { ancho: 0.21, curva: 0.11, grosor: 0.052 } }),
  risa: cara({ ojo: { feliz: 1 }, boca: { ancho: 0.22, curva: 0.2, grosor: 0.05, tapa: 1 }, anima: 'risa' }),
  sorpresa: cara({ ojo: { abre: 1.12, esc: 1.08 }, boca: { ancho: 0, abre: 0.11, grosor: 0.052, y: -0.03 } }),
  enojo: cara({ ojo: { enojo: 1 }, boca: { ancho: 0.19, curva: -0.09, grosor: 0.05 }, mirar: { x: 0, y: -0.15 }, anima: 'tiembla', rojo: true }),
  triste: cara({ ojo: { triste: 1 }, boca: { ancho: 0.16, curva: -0.11, grosor: 0.05 }, mirar: { x: 0, y: -0.55 }, anima: 'triste' }),
  guino: cara({ ojoA: { feliz: 1 }, boca: { ancho: 0.19, curva: 0.09, grosor: 0.052, x: 0.05 } }),
  amor: cara({ extra: { corazon: 1 }, boca: { ancho: 0.18, curva: 0.1, grosor: 0.052 }, anima: 'latido' }),
  mareado: cara({ extra: { tache: 1 }, boca: { ancho: 0.22, onda: 1, grosor: 0.045 }, mirar: 'circulo', anima: 'mareo' }),
  sospecha: cara({ ojo: { alto: 0.02, chico: 0.35 }, ojoB: { alto: 0.05 }, boca: { ancho: 0.1, curva: -0.025, grosor: 0.048, x: 0.12 }, mirar: { x: 0.85, y: 0 } }),
  aburrido: cara({ ojo: { alto: -0.01 }, boca: { ancho: 0.15, curva: -0.02, grosor: 0.05 }, mirar: { x: 0, y: -0.3 } }),
  confundido: cara({ ojoA: { gira: -0.16 }, ojoB: { chico: 1, sube: 0.07, gira: 0.22 }, extra: { pregunta: 1 }, boca: { ancho: 0.19, onda: 0.8, grosor: 0.045, x: -0.05 }, mirar: { x: 0.6, y: 0.22 } }),
  estrellas: cara({ extra: { estrella: 1 }, boca: { ancho: 0.17, curva: 0.14, abre: 0.045, grosor: 0.042 }, anima: 'estrellas' }),
  travieso: cara({ ojoA: { abre: 0 }, ojoB: { feliz: 1 }, boca: { ancho: 0.19, curva: 0.09, grosor: 0.05 }, extra: { lengua: 1 } }),
  procesando: cara({ extra: { barras: 1 }, mirar: { x: 0.6, y: 0.65 } }),
  atento: cara({ ojo: { esc: 1.06 }, boca: { ancho: 0.2 } }),
  voltea: cara({ mirar: 'voltea' }),
}
// cuántas veces sale cada una al cambiar sola (de las que no reaccionan a nada)
const AL_AZAR = { feliz: 3, risa: 1.5, sorpresa: 1, enojo: 1, triste: 1, guino: 2, amor: 1.5, mareado: 0.7, sospecha: 1.5, aburrido: 1.5, confundido: 1.5, estrellas: 1, travieso: 1.5, procesando: 1.5, voltea: 2 }

if (import.meta.env?.DEV && typeof window !== 'undefined') {
  window.__pantallaMochila = {
    u: PANTALLA_MOCHILA, caras: Object.keys(CARAS),
    cara: (nombre, s = 4) => ponerCara(nombre, s),
    hablar: (s = 3) => { hablaHasta = PANTALLA_MOCHILA.uTiempo.value + s },
  }
}

// ---------------------------------------------------------------- estado
const N = CARAS.normal.v.length
const val = CARAS.normal.v.slice()
const vel = new Array(N).fill(0)
let actual = 'normal'
let hasta = 2              // cuándo cambia de cara (tiempo de la pantalla)
let reaccion = null        // { nombre, hasta, luego }
let cuandoEntro = 0, anterior = 'normal'
const animas = { risa: 0, tiembla: 0, triste: 0, latido: 0, mareo: 0, estrellas: 0 }

let ultimo = 0
let parpadeo = -1, parpadeoDoble = false, siguienteParpadeo = 2.5
let hablaHasta = 0
let habla = 0
let silaba = 0, silabaMeta = 0, silabaHasta = 0
let siguienteMirada = 1.2
const mirada = [0, 0], velMirada = [0, 0], meta = [0, 0]
let falla = -1, fallaDura = 0.1, siguienteFalla = 7
let rojo = 0

function ponerCara(nombre, s) {
  if (!CARAS[nombre]) return
  const t = PANTALLA_MOCHILA.uTiempo.value
  reaccion = { nombre, hasta: t + s }
}

function escoger(sin) {
  const op = Object.entries(AL_AZAR).filter(([k]) => k !== sin)
  let r = Math.random() * op.reduce((a, [, w]) => a + w, 0)
  for (const [k, w] of op) { r -= w; if (r <= 0) return k }
  return op[0][0]
}

function abiertoParpadeo(t) {
  const P = PARPADEO
  if (t < P.cierra) { const k = t / P.cierra; return 1 - k * k }
  t -= P.cierra
  if (t < P.cerrado) return 0
  t -= P.cerrado
  if (t < P.abre) { const k = t / P.abre; return P.pasa * (1 - (1 - k) * (1 - k)) }
  t -= P.abre
  if (t < P.asienta) { const k = t / P.asienta; return 1 + (P.pasa - 1) * Math.cos(k * Math.PI * 1.5) * (1 - k) }
  return 1
}
const DURA_PARPADEO = PARPADEO.cierra + PARPADEO.cerrado + PARPADEO.abre + PARPADEO.asienta
const azar = (a, b) => a + Math.random() * (b - a)

// lo que le pasa a Skulley: despiezado, primero el susto y luego mareado; una esfera en su portal, contento
if (typeof window !== 'undefined') {
  const susto = () => {
    const t = PANTALLA_MOCHILA.uTiempo.value
    reaccion = { nombre: 'sorpresa', hasta: t + 0.75, luego: { nombre: 'mareado', s: 4.5 } }
  }
  for (const ev of ['character-disassembled-by-bolt', 'character-disassembled-by-madre', 'character-disassembled-by-argus', 'character-disassembled-by-egg']) {
    window.addEventListener(ev, susto)
  }
  window.addEventListener('orb-captured', () => {
    if (reaccion && reaccion.nombre === 'mareado') return
    const op = ['feliz', 'estrellas', 'risa', 'guino']
    ponerCara(op[Math.floor(Math.random() * op.length)], 2.2)
  })
}

/** El alien habla cerca de Skulley y la mochila traduce (lo llama AlienNPC cada cuadro mientras dura). */
export function marcarHablaMochila() { hablaHasta = PANTALLA_MOCHILA.uTiempo.value + 0.35 }

/** Avanza la carita. Lo llaman todos los que la dibujan cada cuadro (home, retrato, rig): corre una vez por
 *  cuadro aunque la llamen varios. */
export function tickPantallaMochila() {
  const ahora = performance.now()
  if (ahora - ultimo < 4) return
  const dt = ultimo ? Math.min(0.1, (ahora - ultimo) / 1000) : 0
  ultimo = ahora
  const u = PANTALLA_MOCHILA
  u.uTiempo.value += dt
  const t = u.uTiempo.value

  // qué cara toca: una reacción manda; traduciendo, atento; si no, cambia sola de vez en cuando
  const hablando = t < hablaHasta
  if (reaccion && t > reaccion.hasta) {
    const luego = reaccion.luego
    reaccion = luego ? { nombre: luego.nombre, hasta: t + luego.s } : null
    hasta = t + 0.8
  }
  let nombre
  if (reaccion) nombre = reaccion.nombre
  else if (hablando) nombre = 'atento'
  else {
    if (t > hasta) {
      const C = CARAS_MOCHILA
      // entre una cara y otra casi siempre regresa a la suya
      if (actual !== 'normal' && Math.random() < 0.6) {
        actual = 'normal'
        hasta = t + C.normalCada[0] + Math.random() * (C.normalCada[1] - C.normalCada[0])
      } else {
        actual = escoger(actual)
        hasta = t + (actual === 'voltea' ? VOLTEAR_DURA + 0.4 : C.cada[0] + Math.random() * (C.cada[1] - C.cada[0]))
      }
    }
    nombre = actual
  }
  if (nombre !== anterior) { anterior = nombre; cuandoEntro = t }
  const desde = t - cuandoEntro
  const c = CARAS[nombre] || CARAS.normal

  // el resorte hacia la cara (con subpasos: a pocos cuadros por segundo no se dispara)
  const k = CARAS_MOCHILA.rigidez, amort = 2 * Math.sqrt(k) * CARAS_MOCHILA.amortigua
  const pasos = Math.max(1, Math.ceil(dt / (1 / 120)))
  const h = dt / pasos
  for (let s = 0; s < pasos; s++) {
    for (let i = 0; i < N; i++) {
      vel[i] += (k * (c.v[i] - val[i]) - amort * vel[i]) * h
      val[i] += vel[i] * h
    }
  }
  for (const a in animas) animas[a] += ((c.anima === a ? 1 : 0) - animas[a]) * Math.min(1, dt * 8)

  // el parpadeo de M.A.D.R.E. (mareado no parpadea)
  if (c.mirar === 'circulo') { parpadeo = -1; siguienteParpadeo = t + 1 }
  if (parpadeo < 0 && t >= siguienteParpadeo) { parpadeo = 0; parpadeoDoble = Math.random() < PARPADEO.doble }
  let abierto = 1
  if (parpadeo >= 0) {
    parpadeo += dt
    abierto = abiertoParpadeo(parpadeo)
    if (parpadeo >= DURA_PARPADEO) {
      if (parpadeoDoble) { parpadeoDoble = false; parpadeo = 0.02 }
      else { parpadeo = -1; abierto = 1; siguienteParpadeo = t + azar(...PARPADEO.cada) }
    }
  }

  // hablando: sílabas al azar que abren y cierran la boca
  habla += ((hablando ? 1 : 0) - habla) * Math.min(1, dt * (hablando ? 10 : 5))
  if (t > silabaHasta) {
    silabaHasta = t + 0.07 + Math.random() * 0.08
    silabaMeta = Math.random() < 0.18 ? 0.05 : 0.25 + Math.random() * 0.75
  }
  silaba += (silabaMeta - silaba) * Math.min(1, dt * 30)
  const abreBoca = habla * silaba

  // las animaciones de cada cara
  const A = animas
  const risa = Math.abs(Math.sin(t * 16))
  let cx = 0, cy = A.risa * 0.018 * risa + A.triste * (-0.012 + 0.006 * Math.sin(t * 2.2))
  if (A.tiembla > 0.01) { cx += (Math.random() - 0.5) * 0.012 * A.tiembla; cy += (Math.random() - 0.5) * 0.012 * A.tiembla }
  cx += A.mareo * 0.014 * Math.cos(t * 3.1); cy += A.mareo * 0.014 * Math.sin(t * 3.1)
  u.uCara.value.x = cx
  u.uCara.value.y = cy
  const lub = Math.max(0, Math.sin(t * 7.5)) ** 6 + 0.6 * Math.max(0, Math.sin(t * 7.5 - 1.1)) ** 6
  u.uLatido.value = 1 + A.latido * 0.14 * lub + A.estrellas * 0.08 * Math.sin(t * 9)

  const v = val
  const ojo = (i0, o, o2) => {
    o.x = v[i0] * abierto; o.y = v[i0 + 1]; o.z = Math.max(0, v[i0 + 2]); o.w = Math.max(0, v[i0 + 3])
    o2.x = v[i0 + 4]; o2.y = v[i0 + 5]; o2.z = v[i0 + 6]; o2.w = v[i0 + 7]
  }
  ojo(I_A, u.uOjoA.value, u.uOjoA2.value)
  ojo(I_B, u.uOjoB.value, u.uOjoB2.value)
  u.uChicos.value.x = Math.max(0, v[I_A + 8]); u.uChicos.value.y = Math.max(0, v[I_B + 8])
  const b = I_BOCA
  // hablando, el tubo se abre en aro por sílabas
  u.uBoca.value.x = Math.max(0, v[b] * (1 - 0.5 * abreBoca))
  u.uBoca.value.y = v[b + 1] * (1 - habla * 0.85) + A.risa * 0.02 * Math.sin(t * 16)
  u.uBoca.value.z = Math.max(0.02, v[b + 2])
  u.uBoca.value.w = v[b + 3]
  u.uBocaPos.value.x = v[b + 4]; u.uBocaPos.value.y = v[b + 5]
  u.uBoca2.value.x = Math.max(0, v[b + 6] + 0.13 * abreBoca)
  u.uBoca2.value.y = v[b + 7]
  const e = I_EXTRA
  u.uExtra.value.x = Math.max(0, v[e]); u.uExtra.value.y = Math.max(0, v[e + 1]); u.uExtra.value.z = Math.max(0, v[e + 2]); u.uExtra.value.w = Math.max(0, v[e + 3])
  u.uBarras.value = Math.max(0, v[e + 4])
  u.uPregunta.value.x = Math.max(0, v[e + 5])

  // la mirada de M.A.D.R.E.: brinca con resorte; traduciendo se queda al centro (está escuchando); algunas caras
  // miran a un lado, el mareado da vueltas y la que voltea mira a un lado, al otro y regresa
  const M = MIRADA_MOCHILA
  if (c.mirar === 'voltea') {
    let x = 0
    for (const [s0, mx] of VOLTEAR) if (desde >= s0) x = mx
    meta[0] = x; meta[1] = 0
  } else if (c.mirar === 'circulo') {
    meta[0] = 0.3 * Math.cos(t * 2.2); meta[1] = 0.18 * Math.sin(t * 2.2)
  } else if (c.mirar) {
    meta[0] = c.mirar.x; meta[1] = c.mirar.y
  } else if (hablando) {
    meta[0] = 0; meta[1] = 0
  } else if (t > siguienteMirada) {
    siguienteMirada = t + azar(...M.cada)
    const lejos = Math.random() < M.lejos
    if (Math.random() < M.centro) { meta[0] = 0; meta[1] = 0 }
    else { meta[0] = azar(-1, 1) * (lejos ? 0.8 : 0.45); meta[1] = azar(-0.8, 0.8) * (lejos ? 0.8 : 0.4) }
  }
  const w = 2 * Math.PI * (c.mirar === 'voltea' ? M.hzVoltea : M.hz)
  const pasosM = Math.max(1, Math.ceil(dt * 120))
  for (let j = 0; j < 2; j++) {
    let x = mirada[j], vv = velMirada[j]
    for (let i = 0; i < pasosM; i++) {
      vv += (-w * w * (x - meta[j]) - 2 * M.amortigua * w * vv) * (dt / pasosM)
      x += vv * (dt / pasosM)
    }
    if (!Number.isFinite(x) || !Number.isFinite(vv)) { x = meta[j]; vv = 0 }
    mirada[j] = x; velMirada[j] = vv
  }
  u.uMirar.value.x = mirada[0]
  u.uMirar.value.y = mirada[1]

  // las fallas de señal
  if (falla < 0 && t >= siguienteFalla) { falla = 0; fallaDura = azar(...FALLA.dura) }
  if (falla >= 0) {
    falla += dt
    u.uGlitch.value = falla < fallaDura ? 1 : 0
    if (falla >= fallaDura) { falla = -1; u.uGlitch.value = 0; siguienteFalla = t + azar(...FALLA.cada) }
  }
  // la luz roja del enojo: entra parpadeando como alarma
  if (c.rojo) {
    let r = 1
    for (const [s0, n] of ALARMA) if (desde >= s0) r = n
    rojo = r
  } else rojo = Math.max(0, rojo - dt / ROJO_SALE)
  u.uRojo.value = rojo
}
