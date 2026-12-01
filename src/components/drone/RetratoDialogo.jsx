import React, { useEffect, useRef, useState } from 'react'
import { ponerRetrato, soltarRetrato, COLOR_PERSONAJE } from '../../lib/retratoDialogo.js'

// El marco del retrato en vivo de quien habla (lib/retratoDialogo.js): encima de la caja de texto, a la
// izquierda, con el nombre a su derecha arriba (Oscar, 2026-12-01). Lleva un <canvas> donde la escena de la
// home copia al personaje que graba (home/RetratoEnVivo.jsx); su fondo es el color del personaje, por si
// todavía no llega la primera copia. Cuando cambia quién habla, el de antes sale y el nuevo entra con rebote.
// `activo`: si el globo ya está hablando (en la entrada y la salida del diálogo no hay a quién enseñar).

const SALE_MS = 150

export default function RetratoDialogo({ quien, activo = true }) {
  const lienzoRef = useRef(null)
  const pedido = activo ? quien || null : null
  const [vista, setVista] = useState({ q: null, fase: 'fuera' })

  useEffect(() => {
    if (vista.q === pedido) {
      if (vista.fase === 'sale') setVista({ q: pedido, fase: 'entra' })
      return undefined
    }
    if (vista.q && vista.fase !== 'sale') { setVista({ q: vista.q, fase: 'sale' }); return undefined }
    const id = setTimeout(() => setVista(pedido ? { q: pedido, fase: 'entra' } : { q: null, fase: 'fuera' }), vista.q ? SALE_MS : 0)
    return () => clearTimeout(id)
  }, [pedido, vista])

  // a quién graba la escena; al cambiar, se borra la copia del anterior (queda su color mientras llega la nueva)
  useEffect(() => {
    const lienzo = lienzoRef.current
    if (!lienzo) return
    try { lienzo.getContext('2d').clearRect(0, 0, lienzo.width, lienzo.height) } catch { }
    ponerRetrato(lienzo, vista.q)
  }, [vista.q])
  useEffect(() => {
    const lienzo = lienzoRef.current
    return () => soltarRetrato(lienzo)
  }, [])

  return (
    <span className="dlg-retrato" aria-hidden="true">
      <span className={`dlg-retrato__marco is-${vista.fase}`} style={{ '--ret-color': COLOR_PERSONAJE[vista.q] || '#ffffff' }}>
        <canvas ref={lienzoRef} className="dlg-retrato__lienzo" width={16} height={16} />
      </span>
    </span>
  )
}

/** El color del que habla para el globo (la etiqueta y la sombra dura); enojado, el rojo de `.is-enojo`. */
export const colorDeGlobo = (quien, enojo = false) => (enojo ? undefined : { '--dlg-color': COLOR_PERSONAJE[quien] || 'var(--amarillo)' })
