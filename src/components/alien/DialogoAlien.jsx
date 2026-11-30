import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useLanguage } from '../../i18n/LanguageContext.jsx'
import { alien, avisarAlien } from '../../lib/alienNpc.js'
import { sacarAlien } from '../../lib/dialogoAlien.js'
import { caminarA, caminata, soltarCaminata } from '../../lib/caminataAuto.js'
import { blipAlien } from '../../lib/blipAlien.js'
import { RUNE_FONT_FAMILY_BOLD } from '../../lib/installRuneFont.js'
import { conTraductor, TRADUCE } from '../../lib/mochilaTraductor.js'
import { playHechizo } from '../../lib/hechizoSound.js'
import RenglonRunas from '../drone/RenglonRunas.jsx'

// La charla con The Unemployed Alien (Oscar, 2026-11-28), con las barras de cine de las escenas de
// M.A.D.R.E. y Argus (.dlg-*): Skulley camina hasta quedar frente a él, el alien cuenta una plática
// de tres renglones (lib/dialogoAlien.js) en runas de SKULLEYGLYPH (texto de verdad en esa fuente:
// quien lo copie lee lo que dijo) con su gorjeo y un clip de hablar distinto por renglón, y al final
// Skulley SIEMPRE remata en letras normales. Click, Espacio o Enter avanzan; Esc o Saltar salen.
// Con la mochila de Argus puesta (lib/mochilaTraductor.js), cada renglón ya escrito en runas se traduce a
// letras de izquierda a derecha, y la primera vez en la pestaña él se da cuenta de que lo entienden.

const ENTRADA_MS = 700
const SALIDA_MS = 650
const FRENTE_DIST = 3.0
const LETRAS_POR_S = 32
const TRADUCE_POR_S = 60
const LLAVE_ENTIENDE = 'skulley_alien_traductor'
const CLIPS_HABLA = ['Hablar', 'Hablar_Animado', 'Hablar_Cuenta', 'Hablar_Queja']
const TXT = {
  es: { nombre: 'Unemployed Alien', skulley: 'Skulley Rad', saltar: 'Saltar' },
  en: { nombre: 'Unemployed Alien', skulley: 'Skulley Rad', saltar: 'Skip' },
}

const quietoPreferido = () => {
  try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches } catch { return false }
}

// el renglón del alien: se escribe en runas, letra por letra, con su voz; con la mochila (`traduce`), ya
// escrito se traduce a letras de izquierda a derecha
function RenglonAlien({ texto, completo, alTerminar, traduce = false }) {
  const [n, setN] = useState(completo ? texto.length : 0)
  const [tr, setTr] = useState(completo && traduce ? texto.length : 0)
  const fin = useRef(alTerminar)
  fin.current = alTerminar
  useEffect(() => {
    if (completo) { setN(texto.length); setTr(traduce ? texto.length : 0); fin.current?.(); return undefined }
    let i = 0
    let k = 0
    let idTr = 0
    let espera = 0
    setN(0)
    setTr(0)
    const id = setInterval(() => {
      i += 1
      setN(i)
      if (/[\p{L}\p{N}]/u.test(texto[i - 1] || '')) {
        alien.hablaUltimo = performance.now()
        if (i % 2 === 0) blipAlien()
      }
      if (i < texto.length) return
      clearInterval(id)
      if (!traduce) { fin.current?.(); return }
      espera = setTimeout(() => {
        try { playHechizo(false) } catch { }
        idTr = setInterval(() => {
          k += 1
          setTr(k)
          alien.hablaUltimo = performance.now()
          if (k >= texto.length) { clearInterval(idTr); fin.current?.() }
        }, 1000 / TRADUCE_POR_S)
      }, TRADUCE.espera * 1000)
    }, 1000 / LETRAS_POR_S)
    return () => { clearInterval(id); clearInterval(idTr); clearTimeout(espera) }
  }, [texto, completo, traduce])
  if (!traduce) {
    return (
      <p className="dlg-texto dlg-texto--runas" style={{ fontFamily: RUNE_FONT_FAMILY_BOLD }} aria-label={texto}>
        <span>{texto.slice(0, n)}</span>
        <span className="dlg-texto-resto" aria-hidden="true">{texto.slice(n)}</span>
      </p>
    )
  }
  return (
    <p className="dlg-texto" aria-label={texto}>
      <span>{texto.slice(0, tr)}</span>
      <span className="dlg-runas" style={{ fontFamily: RUNE_FONT_FAMILY_BOLD }} aria-hidden="true">{texto.slice(tr, n)}</span>
      <span className="dlg-runas dlg-texto-resto" style={{ fontFamily: RUNE_FONT_FAMILY_BOLD }} aria-hidden="true">{texto.slice(Math.max(n, tr))}</span>
    </p>
  )
}

export default function DialogoAlien({ playerRef, onClose }) {
  const { lang } = useLanguage()
  const T = TXT[lang === 'en' ? 'en' : 'es']
  const traduce = useMemo(() => conTraductor(), [])
  const renglones = useMemo(() => {
    const charla = sacarAlien(lang, 'charlas') || []
    const clips = [...CLIPS_HABLA].sort(() => Math.random() - 0.5)
    // con la mochila, la primera vez en la pestaña se da cuenta de que lo entienden
    let primera = false
    if (traduce) {
      try { primera = sessionStorage.getItem(LLAVE_ENTIENDE) !== '1'; sessionStorage.setItem(LLAVE_ENTIENDE, '1') } catch { }
    }
    const lineas = primera ? [sacarAlien(lang, 'traductor'), ...charla] : charla
    return [
      ...lineas.map((t, i) => ({ quien: 'alien', t, clip: i === 0 && primera ? 'Sorpresa' : clips[i % clips.length] })),
      { quien: 'skulley', t: sacarAlien(lang, traduce ? 'skulleyEntiende' : 'skulley') || '', clip: Math.random() < 0.5 ? 'Encogerse' : 'Idle' },
    ]
    // una charla por vez que se abre: no cambia si cambia el idioma a media charla
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const [fase, setFase] = useState('entra')
  const [i, setI] = useState(0)
  const [completo, setCompleto] = useState(false)
  const salidaRef = useRef(0)
  const faseRef = useRef(fase)
  faseRef.current = fase

  const cerrar = useCallback(() => {
    if (faseRef.current === 'sale') return
    avisarAlien({ dialogo: false })
    soltarCaminata()
    setFase('sale')
    salidaRef.current = setTimeout(() => onClose?.(), quietoPreferido() ? 1 : SALIDA_MS)
  }, [onClose])
  useEffect(() => () => clearTimeout(salidaRef.current), [])

  // entrada: el alien voltea, Skulley camina hasta quedar frente a él y empieza la plática
  useEffect(() => {
    avisarAlien({ dialogo: true })
    const p = playerRef?.current
    if (p) {
      const px = p.position.x, pz = p.position.z
      let dx = px - alien.pos.x, dz = pz - alien.pos.z
      const d = Math.hypot(dx, dz) || 1
      dx /= d; dz /= d
      caminarA(alien.pos.x + dx * FRENTE_DIST, alien.pos.z + dz * FRENTE_DIST, alien.pos.x, alien.pos.z)
    }
    const t0 = performance.now()
    let raf = 0
    const espera = () => {
      if (performance.now() - t0 >= ENTRADA_MS && (!caminata.activa || caminata.llego)) { setFase('texto'); return }
      raf = requestAnimationFrame(espera)
    }
    raf = requestAnimationFrame(espera)
    return () => { cancelAnimationFrame(raf); avisarAlien({ dialogo: false }); soltarCaminata() }
  }, [playerRef])

  const linea = renglones[i]
  useEffect(() => {
    if (fase !== 'texto' || !linea) return
    avisarAlien({ clip: linea.clip })
  }, [fase, i, linea])

  const avanzar = useCallback(() => {
    if (faseRef.current !== 'texto') return
    if (!completo) { setCompleto(true); return }
    if (i + 1 >= renglones.length) { cerrar(); return }
    setI(i + 1)
    setCompleto(false)
  }, [completo, i, renglones.length, cerrar])

  // el remate de Skulley se cierra solo un rato después de leerse
  useEffect(() => {
    if (fase !== 'texto' || !completo || linea?.quien !== 'skulley') return undefined
    const id = setTimeout(() => cerrar(), 2600)
    return () => clearTimeout(id)
  }, [fase, completo, linea, cerrar])

  useEffect(() => {
    const tecla = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); cerrar(); return }
      if (e.code === 'Space' || e.key === 'Enter') { e.preventDefault(); e.stopImmediatePropagation(); avanzar() }
    }
    window.addEventListener('keydown', tecla, true)
    return () => window.removeEventListener('keydown', tecla, true)
  }, [avanzar, cerrar])

  const quieto = quietoPreferido()
  const deSkulley = linea?.quien === 'skulley'
  return (
    <div className={`dlg-raiz dlg-raiz--alien is-${fase}${quieto ? ' is-quieto' : ''}`} role="dialog" aria-modal="true" aria-label={T.nombre}
      onClick={() => { if (fase === 'texto') avanzar() }}>
      <div className="dlg-barra dlg-barra--arriba">
        <button type="button" className="dlg-salir" onClick={(e) => { e.stopPropagation(); cerrar() }}>
          <span className="dlg-tecla">Esc</span>{T.saltar}
        </button>
      </div>
      <div className="dlg-barra dlg-barra--abajo" />
      <div className="dlg-globo">
        {deSkulley ? (
          <>
            <span className="dlg-nombre">{T.skulley}</span>
            <RenglonRunas key={`s-${i}`} texto={linea.t} completo={completo} alTerminar={() => setCompleto(true)} bip={null} />
          </>
        ) : linea ? (
          <>
            {traduce
              ? <span className="dlg-nombre">{T.nombre}</span>
              : <span className="dlg-nombre dlg-nombre--runas" style={{ fontFamily: RUNE_FONT_FAMILY_BOLD }}>{T.nombre}</span>}
            <RenglonAlien key={`a-${i}`} texto={linea.t} completo={completo} traduce={traduce} alTerminar={() => setCompleto(true)} />
          </>
        ) : null}
      </div>
      {fase === 'texto' && completo && <span className="dlg-sigue" aria-hidden="true">▼</span>}
    </div>
  )
}
