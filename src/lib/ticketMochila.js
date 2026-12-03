// El ticket de la mochila de Argus (Oscar, 2026-11-29): 1,000 puntos en una partida lo ganan (lo otorga
// el servidor, public/api/game-rewards.php) y deja llevarse gratis de la tienda el producto cuyo `reward` es
// 'mochila'. Aquí vive el estado que trae el perfil (`mochila_ticket`: null | 'available' | 'used') para que
// el catálogo y el carrito sepan si la mochila sale en 0. Sin three ni React pesado: lo lee shopDataContext.
import { useEffect, useState } from 'react'
import { finalVisto } from './cinematicaOfrenda.js'

const EVENTO = 'ticket-mochila-cambio'
let estado = null

export function getTicketMochila() { return estado }
export function setTicketMochila(v) {
  const n = v === 'available' || v === 'used' ? v : null
  if (n === estado) return
  estado = n
  try { window.dispatchEvent(new CustomEvent(EVENTO, { detail: n })) } catch { }
}

// La mochila sale en la tienda desde que llega The Unemployed Alien (Oscar, 2026-11-30), o sea desde que se vio
// la cinemática del final de la ofrenda: sin el ticket, con candado. Antes no sale para nadie. En desarrollo,
// localStorage.skulley_alien_forzar '1' / '0', como el alien (AlienNPC).
function alienLlego() {
  if (import.meta.env.DEV) {
    try {
      const f = localStorage.getItem('skulley_alien_forzar')
      if (f === '1' || f === '0') return f === '1'
    } catch { }
  }
  return finalVisto()
}
export function useAlienLlego() {
  const [v, setV] = useState(alienLlego)
  useEffect(() => {
    const revisa = () => setV(alienLlego())
    window.addEventListener('quest-ofrenda-cambio', revisa)
    // la cuenta que trae el final visto de otra computadora lo escribe sin aviso (fusionarQuest)
    const id = setInterval(revisa, 2000)
    return () => { window.removeEventListener('quest-ofrenda-cambio', revisa); clearInterval(id) }
  }, [])
  return v
}

// El toast de lo que se gana en la tienda: el canje recarga la página (sale de Stripe o del pedido gratis), así
// que se anota antes y App lo enseña cuando los logros ya traen el objeto (lo otorga el servidor al cumplir).
const LLAVE_GANADO = 'skulley_objetos_ganados'
export function anotarObjetosGanados(logros) {
  if (!logros?.length) return
  try { sessionStorage.setItem(LLAVE_GANADO, JSON.stringify(logros)) } catch { }
}
export function objetosPorAvisar() {
  try { return JSON.parse(sessionStorage.getItem(LLAVE_GANADO) || '[]') } catch { return [] }
}
export function yaAvisado(logro) {
  try {
    const resto = objetosPorAvisar().filter((l) => l !== logro)
    if (resto.length) sessionStorage.setItem(LLAVE_GANADO, JSON.stringify(resto))
    else sessionStorage.removeItem(LLAVE_GANADO)
  } catch { }
}

/** 'available' | 'used' | null; cambia con el perfil. */
export function useTicketMochila() {
  const [v, setV] = useState(estado)
  useEffect(() => {
    const f = (e) => setV(e.detail ?? null)
    window.addEventListener(EVENTO, f)
    setV(estado)
    return () => window.removeEventListener(EVENTO, f)
  }, [])
  return v
}

// El ticket oxidado (Oscar, 2026-12-02): se gana en la terminal de la Cintiq junto a la Renderbox con la contraseña
// que se revela al picar "The Ethereans" en el About, y deja llevarse gratis la skin Cyborg de la tienda (el producto
// cuyo `reward` es 'cyborg'), sin los archivos. Mismo trato que el de la mochila: lo trae el perfil (`cyborg_ticket`).
const EVENTO_CYBORG = 'ticket-cyborg-cambio'
let estadoCyborg = null
export function getTicketCyborg() { return estadoCyborg }
export function setTicketCyborg(v) {
  const n = v === 'available' || v === 'used' ? v : null
  if (n === estadoCyborg) return
  estadoCyborg = n
  try { window.dispatchEvent(new CustomEvent(EVENTO_CYBORG, { detail: n })) } catch { }
}
export function useTicketCyborg() {
  const [v, setV] = useState(estadoCyborg)
  useEffect(() => {
    const f = (e) => setV(e.detail ?? null)
    window.addEventListener(EVENTO_CYBORG, f)
    setV(estadoCyborg)
    return () => window.removeEventListener(EVENTO_CYBORG, f)
  }, [])
  return v
}
