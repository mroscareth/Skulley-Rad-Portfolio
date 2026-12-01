import React from 'react'
import { useLanguage } from '../../i18n/LanguageContext.jsx'

// El aviso de "sigue" de los diálogos de cine (Oscar, 2026-12-01: "como en los videojuegos, que te pide
// presionar un botón para seguir leyendo"): la tecla Espacio de los controles (`.tecla`) en la orilla de abajo
// del globo, que se aprieta sola, cuando el renglón ya se terminó de escribir. Con pantalla táctil dice Toca.

const tactil = () => {
  try { return window.matchMedia('(hover: none) and (pointer: coarse)').matches } catch { return false }
}

export default function SigueDialogo({ etiqueta }) {
  const { lang } = useLanguage()
  const es = lang !== 'en'
  const texto = tactil() ? (es ? 'Toca' : 'Tap') : (es ? 'Espacio' : 'Space')
  return (
    <span className="dlg-sigue-tecla" role="img" aria-label={etiqueta || (es ? 'Continuar' : 'Continue')}>
      <span className="tecla tecla--ancha" aria-hidden="true"><span className="tecla__cara">{texto}</span></span>
    </span>
  )
}
