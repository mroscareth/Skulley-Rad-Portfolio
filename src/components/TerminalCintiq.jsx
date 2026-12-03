import React, { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { TicketArt } from './GoldenTicketBadge.jsx'
import { playSfx } from '../lib/sfx.js'
import { sonarObjetoGanado } from '../lib/ofrendaSonidos.js'
import { LEMA_TEXTO } from '../lib/lemaEthereans.js'

// La terminal de la Cintiq junto a la Renderbox (Oscar, 2026-12-02): picar su pantalla la abre (App, con la home
// quieta y la Renderbox prendida). Da la bienvenida, pide la contraseña ("Long live the etherean empire", la que se
// revela al picar "The Ethereans" en el About) y, si es, le da a la cuenta el ticket oxidado (profile.php?action=terminal,
// public/api/game-rewards.php), que se cambia en la tienda por la skin Cyborg. Sin sesión revisa la contraseña aquí
// mismo (es pública: está en el About) y pide entrar; al entrar la manda sola. Es la computadora de Skulley, no
// M.A.D.R.E.: habla seco, como un sistema.

const TEXTOS = {
  es: {
    titulo: 'RENDERBOX NANO · SESIÓN DE SKULLEY RAD',
    bienvenida: ['Último acceso: hace 1,206 días.', 'Bienvenido. Esta computadora sigue esperando a su dueño.', 'Escribe la contraseña para entrar.'],
    prompt: 'contraseña',
    revisando: 'Revisando…',
    mal: 'Contraseña incorrecta.',
    pista: 'Skulley la dejó escrita junto a uno de sus proyectos.',
    bien: 'Contraseña correcta.',
    login: ['Skulley guardaba aquí algo para quien llegara.', 'Inicia sesión para que te lo guarde.'],
    entrar: 'Iniciar sesión',
    concedido: 'Acceso concedido.',
    // al acertar, un gracias de Skulley (Oscar, 2026-12-02: "un mensaje distinto… un agradecimiento"): la computadora
    // reproduce lo que él dejó para quien supiera la contraseña
    premioIntro: 'Skulley dejó un mensaje para quien supiera la contraseña:',
    premioMensaje: ['«Long live the etherean empire. Si llegaste hasta aquí, le pusiste a mi trabajo más atención que casi nadie. Gracias, de verdad.»', '«Te guardé un ticket oxidado. Cámbialo en la tienda por algo mío.»'],
    premioFin: 'El ticket ya está en tu cuenta.',
    yaTiene: ['Ya tienes el ticket oxidado.', 'Cámbialo en la tienda.'],
    yaEsTuyo: ['Lo que Skulley guardaba aquí ya es tuyo.'],
    error: 'No me pude conectar. Inténtalo otra vez.',
    tienda: 'Ir a la tienda',
    cerrar: 'Cerrar',
    ticket: 'Ticket oxidado',
  },
  en: {
    titulo: "RENDERBOX NANO · SKULLEY RAD'S SESSION",
    bienvenida: ['Last login: 1,206 days ago.', 'Welcome. This computer is still waiting for its owner.', 'Type the password to log in.'],
    prompt: 'password',
    revisando: 'Checking…',
    mal: 'Wrong password.',
    pista: 'Skulley wrote it down next to one of his projects.',
    bien: 'Password accepted.',
    login: ['Skulley kept something here for whoever made it.', 'Log in so I can save it for you.'],
    entrar: 'Log in',
    concedido: 'Access granted.',
    premioIntro: 'Skulley left a message for whoever knew the password:',
    premioMensaje: ['"Long live the etherean empire. If you made it this far, you paid more attention to my work than almost anyone. Thank you, really."', '"I saved you an old ticket. Trade it in at the store for something of mine."'],
    premioFin: 'The ticket is in your account now.',
    yaTiene: ['You already have the old ticket.', 'Trade it in at the store.'],
    yaEsTuyo: ['What Skulley kept here is already yours.'],
    error: "Couldn't connect. Try again.",
    tienda: 'Go to the store',
    cerrar: 'Close',
    ticket: 'Old ticket',
  },
}

const normalizar = (s) => String(s || '').toLowerCase().replace(/[^a-z]+/g, ' ').trim()
const CLAVE = normalizar(LEMA_TEXTO)
const LETRAS_POR_S = 55

// Un renglón que se escribe solo; `listo` avisa al terminar.
function Renglon({ texto, clase = '', listo }) {
  const [n, setN] = useState(0)
  const avisado = useRef(false)
  useEffect(() => {
    const reducido = (() => { try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches } catch { return false } })()
    if (reducido) { setN(texto.length); return undefined }
    const t0 = performance.now()
    let raf = 0
    const paso = () => {
      const k = Math.min(texto.length, Math.floor(((performance.now() - t0) / 1000) * LETRAS_POR_S))
      setN(k)
      if (k < texto.length) raf = requestAnimationFrame(paso)
    }
    raf = requestAnimationFrame(paso)
    return () => cancelAnimationFrame(raf)
  }, [texto])
  useEffect(() => {
    if (n >= texto.length && !avisado.current) { avisado.current = true; listo?.() }
  }, [n, texto, listo])
  return <p className={`terminal-cintiq__linea ${clase}`}>{texto.slice(0, n)}</p>
}

export default function TerminalCintiq({ open, onClose, lang = 'es', autenticado, claim, ticket, skinPropia, onTienda }) {
  const T = TEXTOS[lang === 'en' ? 'en' : 'es']
  // las líneas que ya se escribieron (cada una: { texto, clase }); la última se escribe y avisa
  const [lineas, setLineas] = useState([])
  const [escribiendo, setEscribiendo] = useState(true)
  const [fase, setFase] = useState('clave') // clave | revisando | login | premio | listo
  const [valor, setValor] = useState('')
  const [fallos, setFallos] = useState(0)
  const [conTicket, setConTicket] = useState(false)
  const cola = useRef([])
  const inputRef = useRef(null)
  const pendienteLogin = useRef(false)

  const escribir = useCallback((textos, clase = '') => {
    const lista = (Array.isArray(textos) ? textos : [textos]).map((t) => ({ texto: t, clase }))
    if (!lista.length) return
    setEscribiendo(true)
    setLineas((ls) => [...ls, lista[0]])
    cola.current.push(...lista.slice(1))
  }, [])
  const siguiente = useCallback(() => {
    const sig = cola.current.shift()
    if (sig) {
      setLineas((ls) => [...ls, sig])
      sig.alEntrar?.()
    } else setEscribiendo(false)
  }, [])

  // al abrir: limpia y da la bienvenida
  useEffect(() => {
    if (!open) return
    cola.current = []
    setLineas([])
    setValor('')
    setFallos(0)
    setConTicket(false)
    pendienteLogin.current = false
    setFase('clave')
    try { playSfx('click', { volume: 0.7 }) } catch { }
    escribir(T.bienvenida)
  }, [open]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (open && !escribiendo && fase === 'clave') inputRef.current?.focus()
  }, [open, escribiendo, fase])
  // siempre a la vista el último renglón (y el campo o los botones)
  const cuerpoRef = useRef(null)
  useEffect(() => {
    const c = cuerpoRef.current
    if (!c) return undefined
    const bajar = () => { c.scrollTop = c.scrollHeight }
    bajar()
    const mo = new MutationObserver(bajar)
    mo.observe(c, { childList: true, subtree: true, characterData: true })
    return () => mo.disconnect()
  }, [open])

  const resultado = useCallback((r) => {
    if (r?.error) { setFase('clave'); escribir(T.error, 'terminal-cintiq__linea--mal'); return }
    if (r.awarded) {
      setFase('premio')
      escribir(T.concedido, 'terminal-cintiq__linea--bien')
      cola.current.push({ texto: T.premioIntro, clase: 'terminal-cintiq__linea--tenue' })
      for (const m of T.premioMensaje) cola.current.push({ texto: m, clase: 'terminal-cintiq__linea--mensaje' })
      // el ticket sale con el último renglón
      cola.current.push({ texto: T.premioFin, clase: 'terminal-cintiq__linea--bien', alEntrar: () => { setConTicket(true); try { sonarObjetoGanado() } catch { } } })
      return
    }
    setFase('listo')
    if (r.reason === 'already_has') escribir(T.yaTiene)
    else if (r.reason === 'owned') escribir(T.yaEsTuyo)
    else { setFase('clave'); escribir(T.mal, 'terminal-cintiq__linea--mal') }
  }, [T, escribir])

  const mandar = useCallback(async () => {
    if (!claim) return
    setFase('revisando')
    escribir(T.revisando, 'terminal-cintiq__linea--tenue')
    resultado(await claim(LEMA_TEXTO))
  }, [claim, T, escribir, resultado])

  // al entrar con la contraseña ya puesta, se manda sola
  useEffect(() => {
    if (!open || !autenticado || !pendienteLogin.current) return
    pendienteLogin.current = false
    mandar()
  }, [open, autenticado, mandar])

  const enviar = (e) => {
    e.preventDefault()
    if (escribiendo || fase !== 'clave') return
    const escrito = valor
    setValor('')
    setLineas((ls) => [...ls, { texto: `${T.prompt} > ${'•'.repeat(Math.min(escrito.length, 40))}`, clase: 'terminal-cintiq__linea--eco', fijo: true }])
    if (normalizar(escrito) !== CLAVE) {
      const n = fallos + 1
      setFallos(n)
      try { playSfx('hover', { volume: 0.8 }) } catch { }
      escribir(n >= 2 ? [T.mal, T.pista] : T.mal, 'terminal-cintiq__linea--mal')
      return
    }
    try { playSfx('click', { volume: 0.9 }) } catch { }
    if (skinPropia) { setFase('listo'); escribir([T.bien, ...T.yaEsTuyo], 'terminal-cintiq__linea--bien'); return }
    if (ticket === 'available') { setFase('listo'); escribir([T.bien, ...T.yaTiene], 'terminal-cintiq__linea--bien'); return }
    if (!autenticado) {
      setFase('login')
      pendienteLogin.current = true
      escribir([T.bien, ...T.login], 'terminal-cintiq__linea--bien')
      return
    }
    escribir(T.bien, 'terminal-cintiq__linea--bien')
    mandar()
  }

  useEffect(() => {
    if (!open) return undefined
    const tecla = (e) => { if (e.key === 'Escape') { e.preventDefault(); onClose?.() } }
    window.addEventListener('keydown', tecla)
    return () => window.removeEventListener('keydown', tecla)
  }, [open, onClose])

  if (!open || typeof document === 'undefined') return null
  const ultima = lineas.length - 1
  return createPortal(
    <div className="terminal-cintiq__velo" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose?.() }}>
      <div className="terminal-cintiq" role="dialog" aria-modal="true" aria-label={T.titulo} onMouseDown={() => inputRef.current?.focus()}>
        <div className="terminal-cintiq__barra">
          <span>{T.titulo}</span>
          <button type="button" className="terminal-cintiq__cerrar" onClick={onClose} aria-label={T.cerrar}>×</button>
        </div>
        <div className="terminal-cintiq__cuerpo" aria-live="polite" ref={cuerpoRef}>
          {lineas.map((l, i) => (l.fijo || i < ultima
            ? <p key={i} className={`terminal-cintiq__linea ${l.clase}`}>{l.texto}</p>
            : <Renglon key={i} texto={l.texto} clase={l.clase} listo={siguiente} />))}
          {conTicket && (
            <div className="terminal-cintiq__ticket">
              <TicketArt tier="oxidado" talon="OLD" label={T.ticket} className="golden-ticket--idle w-full" />
            </div>
          )}
          {!escribiendo && fase === 'clave' && (
            <form className="terminal-cintiq__prompt" onSubmit={enviar}>
              <label htmlFor="terminal-cintiq-clave">{T.prompt} &gt;</label>
              <input
                id="terminal-cintiq-clave"
                ref={inputRef}
                type="password"
                value={valor}
                onChange={(e) => setValor(e.target.value)}
                autoComplete="off"
                spellCheck={false}
                maxLength={120}
              />
            </form>
          )}
          {!escribiendo && fase === 'login' && !autenticado && (
            <div className="terminal-cintiq__acciones">
              <button type="button" className="terminal-cintiq__boton" onClick={() => window.dispatchEvent(new CustomEvent('auth-login-request'))}>{T.entrar}</button>
            </div>
          )}
          {!escribiendo && (fase === 'premio' || fase === 'listo') && (
            <div className="terminal-cintiq__acciones">
              {!skinPropia && <button type="button" className="terminal-cintiq__boton" onClick={() => { onClose?.(); onTienda?.() }}>{T.tienda}</button>}
              <button type="button" className="terminal-cintiq__boton terminal-cintiq__boton--tenue" onClick={onClose}>{T.cerrar}</button>
            </div>
          )}
          {escribiendo && <span className="terminal-cintiq__cursor" aria-hidden="true" />}
        </div>
      </div>
    </div>,
    document.body,
  )
}
