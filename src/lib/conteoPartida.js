// El arranque de la partida de las esferas (Oscar, 2026-11-30): antes de que corra
// el reloj, un conteo 3, 2, 1, ¡YA! con números enormes al centro (JuegoHUD) que
// llegan en SKULLEYGLYPH y se glitchean a Luckiest Guy, un golpe por número y otro
// sonido al arrancar (juegoSonidos.js). Mientras dura, la partida ya se ve (el HUD,
// las esferas de la primera oleada, los letreros guardándose en su fosa) pero el
// reloj no corre, las esferas se quedan quietas, Skulley no se mueve ni patea y
// nadie habla (turnoGlobos). La partida y su boleto del servidor (gameSession)
// arrancan en el ¡YA!: el conteo no le quita tiempo al jugador ni mueve las
// ventanas de la dorada y del portal en llamas, que se miden desde ahí.
//
// Lo llaman los dos caminos a la partida (App, `empezarPartida`): el trato de
// Argus y Jugar de nuevo. `detenerJuego` lo cancela (END GAME, salir de la home).

import { prepararJuego, avisoJuego, escuchar } from './juegoEsferas.js'
import { callarTurnos } from './turnoGlobos.js'
import { playConteoNumero, playConteoArranque } from './juegoSonidos.js'

// En segundos: el respiro antes del 3 (el HUD entra y la cámara regresa del trato),
// lo que dura cada número, lo que se queda en runas antes del glitch y lo que se
// queda el ¡YA! ya corriendo la partida.
export const CONTEO = { desde: 3, respiro: 0.6, paso: 0.95, runas: 0.24, ya: 0.9, temblor: 0.5 }

let timers = []
const limpiar = () => {
  for (const id of timers) clearTimeout(id)
  timers = []
}

export function empezarConteo(alArrancar) {
  limpiar()
  prepararJuego()
  callarTurnos(true)
  const a = (s, fn) => timers.push(setTimeout(fn, s * 1000))
  for (let i = 0; i < CONTEO.desde; i += 1) {
    a(CONTEO.respiro + i * CONTEO.paso, () => {
      playConteoNumero()
      avisoJuego('conteo', { n: CONTEO.desde - i })
    })
  }
  a(CONTEO.respiro + CONTEO.desde * CONTEO.paso, () => {
    timers = []
    callarTurnos(false)
    playConteoArranque()
    avisoJuego('conteo', { n: 0 })
    if (!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      window.dispatchEvent(new CustomEvent('camera-temblor', { detail: { fuerza: CONTEO.temblor } }))
    }
    alArrancar()
  })
}

escuchar((tipo) => {
  if (tipo !== 'conteo-cancelado') return
  limpiar()
  callarTurnos(false)
})
