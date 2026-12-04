// Skulley camina solo hasta un punto y se voltea hacia otro (la escena del trato
// de Argus lo lleva hasta él). Player lo lee en cada cuadro con `pasoCaminata`:
// regresa la dirección en el mundo (con su fuerza, 0..1) mientras falta camino
// y, ya llegado, el ángulo hacia donde debe voltear. Sin three: lo pide el
// diálogo, que va en el chunk de entrada.
// Con quien le habla se mueve (el drone de M.A.D.R.E. vuela a su lugar enfrente de él), `voltearHacia` no lo
// hace caminar: lo voltea hacia `sigue` ({ x, z }, leído en cada cuadro) todo lo que dure el diálogo (Oscar,
// 2026-12-03: "cada que Skulley hable con alguien lo vea directamente").

export const caminata = {
  activa: false,
  x: 0,
  z: 0,
  // hacia dónde voltea al llegar
  mx: 0,
  mz: 0,
  llego: false,
  desde: 0,
  // si no es null, hacia dónde voltea se lee de aquí en cada cuadro
  sigue: null,
}

// cuánto le falta para darse por llegado (unidades del mundo)
const LLEGA = 0.35
// frena los últimos tramos para no pasarse
const FRENA = 1.4
const FUERZA_MIN = 0.45
// si en este tiempo no llega (algo lo tapó), se da por llegado donde esté
const TOPE_MS = 4500

export function caminarA(x, z, mx, mz, sigue = null) {
  caminata.activa = true
  caminata.x = x
  caminata.z = z
  caminata.mx = mx
  caminata.mz = mz
  caminata.sigue = sigue
  caminata.llego = false
  caminata.desde = performance.now()
  acomodoDesde = 0
}

// Sin caminar: ya está donde va y voltea hacia `sigue` mientras dure.
export function voltearHacia(x, z, sigue) {
  caminarA(x, z, sigue.x, sigue.z, sigue)
  caminata.llego = true
}

/**
 * Si ya quedaron frente a frente (Oscar, 2026-12-01: la voz y las letras salían mientras los personajes todavía se
 * acomodaban): Skulley llegó (o no caminaba) y ya volteó hacia quien le habla (`mira`: { x, z }), `otro`
 * ({ pos, rotY }, opcional) ya volteó hacia él, y así llevan `quietoS`. Se llama cada cuadro desde la entrada del diálogo.
 */
const ACOMODO = { giro: 0.18, quietoS: 0.3 }
let acomodoDesde = 0
export function frenteAFrente(player, mira, otro = null) {
  const ahora = performance.now() / 1000
  const listo = (() => {
    if (caminata.activa && !caminata.llego) return false
    if (!player) return true
    const p = player.position
    const ang = (a) => Math.abs(Math.atan2(Math.sin(a), Math.cos(a)))
    if (ang(player.rotation.y - Math.atan2(mira.x - p.x, mira.z - p.z)) > ACOMODO.giro) return false
    if (otro && ang(otro.rotY - Math.atan2(p.x - otro.pos.x, p.z - otro.pos.z)) > ACOMODO.giro) return false
    return true
  })()
  if (!listo) { acomodoDesde = 0; return false }
  if (!acomodoDesde) acomodoDesde = ahora
  return ahora - acomodoDesde >= ACOMODO.quietoS
}
// El globo del diálogo entra con transición (`.dlg-globo`: 220 ms de espera y 520 de rebote): el primer renglón
// espera esto para empezar a escribirse y a sonar, así no suena con la caja todavía entrando.
export const ESPERA_GLOBO_MS = 680

// `de`: solo si la que va es la de ese `sigue` (al cerrar un diálogo no suelta la de otro)
export function soltarCaminata(de = null) {
  if (de && caminata.sigue !== de) return
  caminata.activa = false
  caminata.llego = false
  caminata.sigue = null
}

// más cerca que esto (a lo ancho del piso, pasándole por encima) el ángulo brinca: se queda el de antes
const SIGUE_CERCA = 0.6

const salida = { x: 0, z: 0, mirar: null }

// `pos`: la posición simulada de Skulley. null si no hay caminata.
export function pasoCaminata(pos) {
  if (!caminata.activa) return null
  const dx = caminata.x - pos.x
  const dz = caminata.z - pos.z
  const d = Math.hypot(dx, dz)
  if (!caminata.llego && (d < LLEGA || performance.now() - caminata.desde > TOPE_MS)) caminata.llego = true
  if (!caminata.llego) {
    const f = Math.max(FUERZA_MIN, Math.min(1, d / FRENA))
    salida.x = (dx / d) * f
    salida.z = (dz / d) * f
    salida.mirar = null
    return salida
  }
  const sg = caminata.sigue
  if (sg && Math.hypot(sg.x - pos.x, sg.z - pos.z) > SIGUE_CERCA) {
    caminata.mx = sg.x
    caminata.mz = sg.z
  }
  salida.x = 0
  salida.z = 0
  salida.mirar = Math.atan2(caminata.mx - pos.x, caminata.mz - pos.z)
  return salida
}
