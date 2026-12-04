import React, { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { blipMadre } from '../../lib/blipMadre.js'
import { wordTiming, latinLetterTiming, useRuneSplit, ajustarAnchoRunas, whenRuneFontsReady } from '../../lib/runeReveal.js'
import { RUNE_FONT_FAMILY_BOLD } from '../../lib/installRuneFont.js'

// Un renglón de M.A.D.R.E. que llega en SKULLEYGLYPH y se revela letra por
// letra, como el título del preloader y el About (lib/runeReveal.js), con un
// bip cada dos letras cuando aparecen. Lo usan su diálogo (DialogoMadre) y sus
// avisos del juego (AvisoMadre), y la escena del trato de Argus con su propia
// voz (`bip`; `alBip` avisa en cada bip, para su quijada). `completo` se salta
// el revelado; `alTerminar` avisa cuando ya se leen todas las letras.
// Las runas van en Bold y en mayúsculas, como las del Unemployed Alien sin la
// mochila (Oscar, 2026-11-30), cada palabra a lo ancho de la suya en letras.
// Una tecla se escribe entre corchetes (`[Espacio]`, `[E]`) y sale como la tecla
// toon de los controles (`.tecla`), que brinca cuando el revelado llega a ella
// (Oscar, 2026-12-04: "cuando mencione las teclas se deben de ver como teclas").

const LETRAS_POR_S = 46
const RUNA_MS = 560          // lo que tarda en irse cada runa
const PAUSA_PUNTO_MS = 170   // respiro después de una palabra con punto o coma
const TECLA = /\[([^\]]+)\]/

// lo que se lee (sin los corchetes de las teclas)
export const textoLeido = (texto) => String(texto || '').replace(/\[([^\]]+)\]/g, '$1')

export default function RenglonRunas({ texto, completo = false, alTerminar, className = '', bip = blipMadre, alBip, espera = 0 }) {
  const ref = useRef(null)
  // el ancho se mide antes de partir las runas por letra: las copias heredan --rt-fit
  useLayoutEffect(() => {
    let vivo = true
    if (ref.current) ajustarAnchoRunas(ref.current)
    whenRuneFontsReady().then(() => { if (vivo && ref.current) ajustarAnchoRunas(ref.current) })
    return () => { vivo = false }
  }, [texto])
  useRuneSplit(ref, [texto])
  const { partes, fin, tiempos } = useMemo(() => {
    const step = 1000 / LETRAS_POR_S
    const out = []
    const t = []
    let at = espera
    const palabra = (parte) => {
      const w = wordTiming(parte.length, step, RUNA_MS)
      const o = { parte, at, w }
      for (let i = 0; i < parte.length; i++) t.push(at + i * step + RUNA_MS * 0.3)
      at += parte.length * step
      return o
    }
    for (const parte of texto.split(/(\s+)/)) {
      if (!parte) continue
      if (/^\s+$/.test(parte)) { out.push(parte); continue }
      const m = parte.match(TECLA)
      if (m) {
        // la tecla, con lo que traiga pegado (un paréntesis, la coma): una pieza que no se parte de renglón
        const antes = parte.slice(0, m.index), despues = parte.slice(m.index + m[0].length)
        const pieza = { tecla: m[1], antes: antes ? palabra(antes) : null }
        pieza.at = at
        for (let i = 0; i < m[1].length; i++) t.push(at + i * step + RUNA_MS * 0.3)
        at += m[1].length * step
        pieza.despues = despues ? palabra(despues) : null
        out.push(pieza)
      } else out.push(palabra(parte))
      if (/[.,…?!:;]$/.test(parte)) at += PAUSA_PUNTO_MS
    }
    return { partes: out, fin: (t[t.length - 1] || 0) + RUNA_MS * 0.6, tiempos: t }
  }, [texto, espera])

  const alTerminarRef = useRef(alTerminar)
  alTerminarRef.current = alTerminar
  const bipRef = useRef(bip)
  bipRef.current = bip
  const alBipRef = useRef(alBip)
  alBipRef.current = alBip
  useEffect(() => {
    if (completo) { alTerminarRef.current?.(); return undefined }
    const t0 = performance.now()
    let raf = 0
    let k = 0
    const paso = () => {
      const ms = performance.now() - t0
      let sono = false
      while (k < tiempos.length && tiempos[k] <= ms) {
        if (!sono && k % 2 === 0) { bipRef.current?.(); alBipRef.current?.(); sono = true }
        k += 1
      }
      if (ms >= fin) { alTerminarRef.current?.(); return }
      raf = requestAnimationFrame(paso)
    }
    raf = requestAnimationFrame(paso)
    return () => cancelAnimationFrame(raf)
  }, [texto, completo, fin, tiempos])

  const palabraRunas = (p, key) => (
    <span key={key} className="rt-word" aria-hidden="true" style={{ '--at': `${p.at}ms`, '--dur': `${p.w.dur}ms` }} data-step={p.w.step} data-letter={p.w.letter}>
      <span className="rt-latin">
        {[...p.parte].map((ch, j) => <span key={j} className="rt-l" style={latinLetterTiming(j, p.at, p.w.step, RUNA_MS)}>{ch}</span>)}
      </span>
      <span className="rt-runes" style={{ fontFamily: RUNE_FONT_FAMILY_BOLD }}>{p.parte}</span>
    </span>
  )
  return (
    <p ref={ref} className={`dlg-texto${completo ? ' is-completo' : ''} ${className}`} aria-label={textoLeido(texto)}>
      {partes.map((p, i) => {
        if (typeof p === 'string') return p
        if (!p.tecla) return palabraRunas(p, i)
        return (
          <span key={i} className="dlg-tecla-pieza" aria-hidden="true">
            {p.antes && palabraRunas(p.antes, 'a')}
            <kbd className="tecla tecla--dlg" style={{ '--at': `${p.at}ms` }}><span className="tecla__cara">{p.tecla}</span></kbd>
            {p.despues && palabraRunas(p.despues, 'd')}
          </span>
        )
      })}
    </p>
  )
}
