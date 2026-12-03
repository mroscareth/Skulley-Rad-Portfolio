// Los logros de quien visita, para la tienda (Oscar, 2026-12-02): la skin Cyborg ya tuya no se vuelve a llevar y los
// productos con `requires` (los archivos de la skin, desde 100 USD) solo salen para quien tiene ese logro. Los pone
// App con los de useAchievements (con sesión, los del servidor); el teléfono no los pone y ahí esos productos no salen.
// Sin three ni nada pesado: lo lee shopDataContext.
import { useEffect, useState } from 'react'

const EVENTO = 'logros-tienda-cambio'
let logros = new Set()

export function setLogrosTienda(lista) {
  const n = new Set(lista || [])
  if (n.size === logros.size && [...n].every((k) => logros.has(k))) return
  logros = n
  try { window.dispatchEvent(new CustomEvent(EVENTO, { detail: n })) } catch { }
}

/** El Set de logros; cambia cuando llegan o se gana uno. */
export function useLogrosTienda() {
  const [v, setV] = useState(logros)
  useEffect(() => {
    const f = (e) => setV(e.detail || new Set())
    window.addEventListener(EVENTO, f)
    setV(logros)
    return () => window.removeEventListener(EVENTO, f)
  }, [])
  return v
}
