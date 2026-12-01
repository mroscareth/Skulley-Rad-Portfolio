// El turno de palabra de los globos de la home (Oscar, 2026-11-25: "que no se pueda interrumpir los
// diálogos cuando activamos otros… se quitan muy rápido o se sienten muy acelerados"). Skulley, Argus
// y M.A.D.R.E. piden turno antes de hablar:
//   · nadie corta a nadie: una frase que empezó se escribe y se lee completa;
//   · hablan uno a la vez: el siguiente hace fila y entra `entre` después de que se va el globo;
//   · la fila es corta y caduca: cada frase dice cuánto puede esperar (`espera`) y lo viejo se tira, para
//     que nada salga fuera de contexto; si alguien ya tenía frase en la fila, la nueva la reemplaza;
//   · mientras hay una charla abierta (las barras de cine) la fila se pausa y se vacía;
//   · en el conteo de la partida (lib/conteoPartida.js) nadie habla: lo que se pida se tira;
//   · un susto sí corta (Oscar, 2026-11-25: "eso sí debería ser un shock moment que corte los
//     diálogos"): un rayo que le pega a alguien sin guion o el despiece de Skulley llaman `choque()`:
//     todos se callan de golpe, la fila se vacía y hay un respiro (`silencioChoque`) antes de que
//     alguien reaccione (las burlas y las escenas que provoca el susto se piden después y sí salen).
//   · una conversación no se interrumpe (Oscar, 2026-12-01: "cuando Argus y Madre estén hablando,
//     ninguna conversación los pueda interrumpir… que cada conversación tenga su timing y que el
//     usuario pueda ver las interacciones completas"). Todo lo que tenga más de un renglón seguido (la
//     escena de Argus y M.A.D.R.E., el alien y quien le contesta, la plática de la Renderbox, la frase
//     de Skulley con remate) abre una con `abrirConversacion` y pide cada renglón con ella
//     (`pedirTurno({ conversacion })`). Mientras está abierta solo hablan sus renglones, también en los
//     huecos entre uno y otro (el rayo, las pausas, el vuelo de M.A.D.R.E. hacia Argus): lo demás
//     espera en la fila y, si caduca, se tira. Hay una sola a la vez: la que se abre con otra en curso
//     espera completa su turno (`convEspera`) y empieza `entreConversaciones` después de que acaba la
//     anterior. Quien la abre la cierra (`cerrarConversacion`, o `terminarConversacion` si ya pidió su
//     último renglón y que se cierre al acabarse). Solo la cortan un susto y una charla de cine (las
//     barras, que abre el jugador): entonces avisa a `alCortar` para que quien la abrió suelte lo suyo.
// El tiempo de cada globo sale de una sola fórmula (`tiempoLinea`): se escribe a `letras` por segundo y,
// ya completo, se queda lo que se tarda en leerlo. Sin three: lo usan Player, ZoidianNPC y DroneNPC.

export const TURNO = {
  letras: 20,        // letras por segundo al escribirse
  base: 1.2,         // ya completo: base + porPalabra por palabra, entre minLeer y maxLeer (s)
  porPalabra: 0.3,
  minLeer: 2.5,
  maxLeer: 8,
  entre: 0.5,        // entre un globo y el siguiente (s)
  esperaDef: 8,      // cuánto puede esperar en la fila una frase (s); lo que dura una frase larga
  abreTras: 0.9,     // si picas a alguien para platicar con otro a media frase: la frase se completa
                     // de golpe y la charla abre después de esto (s)
  silencioChoque: 0.6, // después de un susto, nadie habla en este rato (s)
  entreConversaciones: 1.0, // del último renglón de una conversación al primero de lo que sigue (s)
  convEspera: 30,    // lo que una conversación espera a que acabe la que tiene la palabra (s)
  convMax: 180,      // tope de una conversación abierta, por si quien la abrió nunca la cierra (s)
}

export function tiempoLinea(texto) {
  const t = String(texto || '')
  const palabras = t.trim() ? t.trim().split(/\s+/).length : 0
  const escribe = t.length / TURNO.letras
  const leer = Math.min(TURNO.maxLeer, Math.max(TURNO.minLeer, TURNO.base + palabras * TURNO.porPalabra))
  return { escribe, leer, total: escribe + leer }
}

const ahora = () => performance.now() / 1000

const st = {
  habla: null,      // { quien, hasta, texto, conv }
  libreEn: 0,
  fila: [],         // { quien, texto, iniciar, d, caduca, prioridad, conv }
  pausa: false,
  callado: false,
  vigia: 0,
  conv: null,       // la conversación que tiene la palabra
  convFila: [],     // las que esperan su turno, en orden
  convN: 0,
}
const completadores = new Set()
const calladores = new Map()
const oyentesChoque = new Set()

function puede() {
  const t = ahora()
  return !st.pausa && !st.callado && (!st.habla || t >= st.habla.hasta) && t >= st.libreEn
}

// con una conversación abierta solo hablan sus renglones; los de una que espera su turno, tampoco
function elegible(p) {
  return st.conv ? p.conv === st.conv : !p.conv
}

function arrancar(p) {
  const t = ahora()
  st.habla = { quien: p.quien, hasta: t + p.d.total, texto: p.texto, conv: p.conv || null }
  st.libreEn = st.habla.hasta + TURNO.entre
  if (p.conv) p.conv.ultimoFin = st.habla.hasta
  try { p.iniciar(p.d) } catch (e) { console.warn('[turno] no arrancó', e) }
}

function vigilar() {
  if (st.vigia) return
  st.vigia = setInterval(() => {
    const t = ahora()
    revisarConversaciones(t)
    // los renglones de una conversación no caducan: esperan lo que ella espere y se van con ella
    st.fila = st.fila.filter((p) => (p.conv ? p.conv.estado !== 'cerrada' : p.caduca > t))
    if (puede()) {
      const i = st.fila.findIndex(elegible)
      if (i >= 0) arrancar(st.fila.splice(i, 1)[0])
    }
    if (!st.fila.length && !st.conv && !st.convFila.length) { clearInterval(st.vigia); st.vigia = 0 }
  }, 100)
}

/**
 * Pide turno para decir `texto`. `iniciar(d)` se llama cuando le toca (enseguida si nadie habla), con
 * los tiempos de la línea (d.escribe, d.leer, d.total en segundos). Regresa true si arrancó enseguida.
 * `prioridad` ordena la fila (lo que provocó el jugador va antes; los trozos de una misma frase, más).
 * `conversacion`: el renglón es de esa conversación (abrirConversacion); si ya se cerró, no se dice.
 */
export function pedirTurno({ quien, texto, iniciar, espera = TURNO.esperaDef, prioridad = 0, conversacion = null }) {
  if (st.callado) return false
  if (conversacion && conversacion.estado === 'cerrada') return false
  const d = tiempoLinea(texto)
  const p = { quien, texto, iniciar, d, caduca: ahora() + espera, prioridad, conv: conversacion }
  if (puede() && elegible(p) && !st.fila.some(elegible)) { arrancar(p); return true }
  // lo nuevo de alguien reemplaza lo que ya tenía en la fila, pero solo de la misma conversación (o
  // fuera de todas): una frase suelta no le quita su lugar a un renglón de una escena
  st.fila = st.fila.filter((q) => !(q.quien === quien && q.conv === p.conv))
  st.fila.push(p)
  st.fila.sort((a, b) => b.prioridad - a.prioridad)
  vigilar()
  return false
}

/** El siguiente trozo de una frase larga: sigue con el turno sin soltarlo ni respiro (el globo no se
 * va entre trozos). Solo para quien está hablando. */
export function seguirTurno({ quien, texto, iniciar }) {
  arrancar({ quien, texto, iniciar, d: tiempoLinea(texto), conv: st.habla?.conv || null })
}

/** Quien hablaba ya se calló antes de tiempo (lo cortó una escena, el despiece, etc.). */
export function soltarTurno(quien) {
  if (st.habla?.quien !== quien) return
  const t = ahora()
  if (st.habla.conv) st.habla.conv.ultimoFin = Math.min(st.habla.conv.ultimoFin || t, t)
  st.habla = null
  st.libreEn = Math.min(st.libreEn, t + TURNO.entre)
}

// ---- Conversaciones (ver la cabecera)

function activar(c, t) {
  c.estado = 'activa'
  c.desde = t
  c.maxHasta = t + c.maxDura
  st.conv = c
}

// la cierra y le pasa la palabra a la siguiente; no avisa a nadie
function cerrar(c, t = ahora()) {
  if (!c || c.estado === 'cerrada') return
  const eraActiva = st.conv === c
  c.estado = 'cerrada'
  st.fila = st.fila.filter((p) => p.conv !== c)
  if (eraActiva) {
    st.conv = null
    // lo que sigue entra `entreConversaciones` después de su último renglón (o del que esté hablando)
    const fin = Math.max(c.ultimoFin || 0, st.habla && t < st.habla.hasta ? st.habla.hasta : 0)
    st.libreEn = Math.max(st.libreEn, fin + TURNO.entreConversaciones)
    const sig = st.convFila.shift()
    if (sig) activar(sig, t)
  } else st.convFila = st.convFila.filter((q) => q !== c)
  vigilar()
}

// la cierra porque algo la cortó (susto, charla de cine, tope) y avisa a quien la abrió, una vez
function cortar(c, motivo) {
  if (!c) return
  cerrar(c)
  if (c.avisada) return
  c.avisada = true
  try { c.alCortar?.(motivo) } catch (e) { console.warn('[turno] alCortar', e) }
}

function cortarTodas(motivo) {
  const todas = [st.conv, ...st.convFila].filter(Boolean)
  for (const c of todas) cortar(c, motivo)
}

function revisarConversaciones(t) {
  const c = st.conv
  if (c) {
    const hablaElla = st.habla?.conv === c && t < st.habla.hasta
    if (c.terminando && !hablaElla && !st.fila.some((p) => p.conv === c)) cerrar(c, t)
    else if (t > c.maxHasta) {
      if (import.meta.env?.DEV) console.warn(`[turno] la conversación "${c.nombre}" pasó su tope (${c.maxDura} s) sin cerrarse`)
      cortar(c, 'tope')
    }
  }
  for (const q of st.convFila.slice()) if (t > q.vence) cortar(q, 'espera')
}

/**
 * Abre una conversación: de aquí a que se cierre, solo hablan los renglones que se pidan con ella.
 * Si otra tiene la palabra, espera su turno (hasta `espera` s; si no llega, se corta). `quien`: quiénes
 * platican (para depurar). `alCortar(motivo)`: si un susto, una charla de cine o el tope la cortan
 * ('choque' | 'pausa' | 'callado' | 'espera' | 'tope'), para que quien la abrió suelte lo suyo.
 * Regresa la conversación (lo que se pasa a pedirTurno, cerrarConversacion y terminarConversacion).
 */
export function abrirConversacion({ nombre = 'conversacion', quien = [], alCortar = null, espera = TURNO.convEspera, maxDura = TURNO.convMax } = {}) {
  const t = ahora()
  const c = { id: ++st.convN, nombre, quien: [...quien], alCortar, maxDura, vence: t + espera, estado: 'espera', ultimoFin: 0, terminando: false, avisada: false }
  if (st.pausa || st.callado) {
    // con las barras de cine o en el conteo no se platica: se corta (después, ya que quien la abrió la guardó)
    c.estado = 'cerrada'
    queueMicrotask(() => {
      if (c.avisada) return
      c.avisada = true
      try { alCortar?.(st.pausa ? 'pausa' : 'callado') } catch (e) { console.warn('[turno] alCortar', e) }
    })
    return c
  }
  if (!st.conv) activar(c, t)
  else st.convFila.push(c)
  vigilar()
  return c
}

/** Se acabó la conversación (su último renglón ya se dijo, o quien la abrió la suelta). */
export function cerrarConversacion(c) { cerrar(c) }

/** Ya se pidió su último renglón: se cierra sola en cuanto se diga (o enseguida, si no hay nada pendiente). */
export function terminarConversacion(c) {
  if (!c || c.estado === 'cerrada') return
  c.terminando = true
  if (c.estado === 'espera' && !st.fila.some((p) => p.conv === c)) { cerrar(c); return }
  vigilar()
}

/** Si hay una conversación en curso o esperando (lo de fondo, como los globos del alien, mejor se espera). */
export function hayConversacion() {
  return Boolean(st.conv || st.convFila.length)
}

/** Saca de la fila lo que tenga alguien (p. ej. al empezar una escena o al dormirse). */
export function quitarDeFila(quien) {
  st.fila = st.fila.filter((p) => p.quien !== quien)
}

export function hablando() {
  return st.habla && ahora() < st.habla.hasta ? st.habla.quien : null
}

/** Lo que se está diciendo ahora (para quien espera un renglón exacto). */
export function hablandoTexto() {
  return st.habla && ahora() < st.habla.hasta ? st.habla.texto : null
}

/** Las charlas de las barras de cine pausan la fila y la vacían (y cortan las conversaciones: las abrió
 * el jugador); al cerrarse, siguen los globos. El globo que ya estaba en el mundo también se calla: si no,
 * se quedaba hasta acabar encima de la charla (Oscar, 2026-12-01: el alien hablando durante el trato). */
export function pausarTurnos(on) {
  const antes = st.pausa
  st.pausa = Boolean(on)
  if (st.pausa) {
    if (!antes) {
      for (const fn of calladores.values()) { try { fn() } catch { } }
      st.habla = null
    }
    st.fila = []
    cortarTodas('pausa')
  }
  else st.libreEn = Math.max(st.libreEn, ahora() + TURNO.entre)
}

/** El conteo de la partida: nadie pide turno mientras dura (lo que se pida se tira, no espera al ¡YA!). */
export function callarTurnos(on) {
  st.callado = Boolean(on)
  if (st.callado) { st.fila = []; cortarTodas('callado') }
  else st.libreEn = Math.max(st.libreEn, ahora() + TURNO.entre)
}

/** Cada globo que escribe letra por letra se registra para completarse de golpe cuando hace falta. */
export function alCompletar(fn) {
  completadores.add(fn)
  return () => completadores.delete(fn)
}

/** Cada quien registra cómo se calla de golpe (esconder su globo ya) para los sustos. */
export function registrarCallar(quien, fn) {
  calladores.set(quien, fn)
  return () => { if (calladores.get(quien) === fn) calladores.delete(quien) }
}

/** Lo que tiene que soltar algo más al susto (p. ej. la escena de Argus y M.A.D.R.E.). */
export function escucharChoque(fn) {
  oyentesChoque.add(fn)
  return () => oyentesChoque.delete(fn)
}

/**
 * Un susto: un rayo que le pega a alguien sin guion, el despiece de Skulley. Todos se callan de golpe,
 * la fila se vacía y nadie habla en `silencio` segundos. `quien` es a quien le pegó (para los oyentes).
 */
export function choque({ quien = null, silencio = TURNO.silencioChoque } = {}) {
  for (const fn of calladores.values()) { try { fn() } catch { } }
  st.habla = null
  st.fila = []
  cortarTodas('choque')
  st.libreEn = ahora() + silencio
  for (const fn of oyentesChoque) { try { fn({ quien }) } catch { } }
}

// Los sustos que avisan por ventana: el despiece de Skulley (rayo, castigo, easter egg, empujón de
// Argus) y el rayo que quema a M.A.D.R.E. (DroneNPC). El de Argus lo llama ZoidianNPC al chamuscarlo.
// Este archivo se carga antes que los personajes, así que el susto calla antes de que reaccionen.
if (typeof window !== 'undefined') {
  for (const [evento, quien] of [
    ['character-disassembled-by-bolt', 'skulley'], ['character-disassembled-by-madre', 'skulley'],
    ['character-disassembled-by-egg', 'skulley'], ['character-disassembled-by-argus', 'skulley'],
    ['madre-quemada', 'madre'],
  ]) window.addEventListener(evento, () => choque({ quien }))
}

/**
 * Abre algo (una charla) sin cortarle la frase a quien está hablando: si alguien está a media frase,
 * se completa de golpe y `abrir` corre `abreTras` después, para que alcance a leerse. Si nadie habla,
 * abre enseguida. Regresa true si abrió enseguida.
 */
let abriendo = 0
export function abrirTrasTurno(abrir) {
  if (abriendo) return false
  if (!hablando()) { abrir(); return true }
  for (const fn of completadores) { try { fn() } catch { } }
  abriendo = setTimeout(() => { abriendo = 0; abrir() }, TURNO.abreTras * 1000)
  return false
}

if (typeof window !== 'undefined' && import.meta.env?.DEV) {
  window.__turnoGlobos = { st, TURNO, tiempoLinea, choque, pedirTurno, abrirConversacion, cerrarConversacion, terminarConversacion, hayConversacion }
}
