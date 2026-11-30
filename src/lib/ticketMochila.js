// El ticket de la mochila de Argus (Oscar, 2026-11-29): 1,000 puntos en una partida lo ganan (lo otorga
// el servidor, public/api/game-rewards.php) y deja llevarse gratis de la tienda el producto cuyo `reward` es
// 'mochila'. Aquí vive el estado que trae el perfil (`mochila_ticket`: null | 'available' | 'used') para que
// el catálogo y el carrito sepan si la mochila sale en 0. Sin three ni React pesado: lo lee shopDataContext.
import { useEffect, useState } from 'react'

const EVENTO = 'ticket-mochila-cambio'
let estado = null

export function getTicketMochila() { return estado }
export function setTicketMochila(v) {
  const n = v === 'available' || v === 'used' ? v : null
  if (n === estado) return
  estado = n
  try { window.dispatchEvent(new CustomEvent(EVENTO, { detail: n })) } catch { }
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
