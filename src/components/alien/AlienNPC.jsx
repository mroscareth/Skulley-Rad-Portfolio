import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import AlienModel from './AlienModel.jsx'
import SpeechBubble3D, { FUENTE_RUNAS_GLOBO } from '../SpeechBubble3D.jsx'
import { COLOR_PERSONAJE } from '../../lib/retratoDialogo.js'
import HumoDron from '../drone/HumoDron.jsx'
import { useLanguage } from '../../i18n/LanguageContext.jsx'
import { alien, escucharAlien, ALIEN_HOME } from '../../lib/alienNpc.js'
import { sacarAlien } from '../../lib/dialogoAlien.js'
import { pedirTurno, soltarTurno, alCompletar, registrarCallar, choque, TURNO, abrirConversacion, cerrarConversacion, terminarConversacion, hayConversacion } from '../../lib/turnoGlobos.js'
import { conTraductor, marcarHablaMochila } from '../../lib/mochilaTraductor.js'
import { argus, avisarArgus } from '../../lib/argusNpc.js'
import { dron, avisarDron } from '../../lib/droneNpc.js'
import { juego } from '../../lib/juegoEsferas.js'
import { setObstaculosExtra, sacarAlClaro, CELDA } from '../../lib/obstaculosHome.js'
import { escogerDestino, libre, ruta as rutaA, rutaLibre } from '../../lib/paseoAlien.js'
import { finalVisto } from '../../lib/cinematicaOfrenda.js'
import { EVENTO_OFRENDAS } from '../../lib/ofrendas.js'

// The Unemployed Alien en la home (Oscar, 2026-11-28). Pasea por todo el lugar (Oscar, 2026-11-29): el
// claro, el camino al norte y la plaza del portal de SKULLEYGLYPH (lib/paseoAlien.js escoge el destino y
// la ruta). Voltea en su lugar con sus pasitos de Voltear, camina con Caminar a la velocidad de su paso
// (no patina) y frena con Detenerse, que empieza con el talón izquierdo en el piso: por eso espera ese
// momento del ciclo para frenar. Se queda un rato y vuelve a salir. Cuando Skulley se acerca se detiene,
// voltea a verlo y lo saluda; de vez en cuando piensa o se encoge de hombros; con Skulley cerca suelta
// frases de buscar trabajo en su globo, en runas de SKULLEYGLYPH; y a veces Argus o M.A.D.R.E., si andan
// cerca, reaccionan tratándolo como un loquito que se coló (lib/dialogoAlien.js). Al darle click con
// Skulley cerca, App abre su charla (DialogoAlien).
//
// El rayo de la esfera corrupta lo quema (Oscar, 2026-11-29): el que cae al echarla a un portal (cae
// donde renace, en el centro del claro) y el que avienta Skulley después de comérsela. Toca su clip
// Rayo (electrocutado, cae y se marea), queda negro de caricatura y humeando (HumoDron, el del drone),
// y ya repuesto lo comenta; Argus o M.A.D.R.E. se burlan si andan cerca. Se oscurece con el color de sus
// materiales: no compila nada.
//
// Aparece después de la cinemática del Día de los Skulleys (Oscar, 2026-11-29): antes no está. Montado como
// Argus y el drone desde que la escena está como home y nunca se desmonta; mientras no aparece espera bajo el
// piso (`ESCONDIDO`) sin lógica, sin círculo sólido ni sombra: oculto, three no lo compilaría con la escena y
// sus programas se compilarían al aparecer.

const VER_R = 9            // a esta distancia se detiene y voltea a ver a Skulley
const CERCA_R = 6          // dentro de esto se puede abrir la charla
const CERCA_SALE = 7.5
// a media distancia o más cerca, picarlo abre su charla y Skulley camina hasta él; más lejos dice que te acerques
// (Oscar, 2026-12-01)
const ALCANCE_R = 14
const ALCANCE_SALE = 15.5
const GLOBO_R = 11         // con Skulley así de cerca suelta frases
// Habla cuando Skulley se le acerca y, si se queda, de vez en cuando (Oscar, 2026-11-30: "el tipo no se calla";
// antes era cada 11 a 20 s): `llega` s después de entrar al radio, si la última llegada fue hace más de `otraLlegada`
// `reintenta`: con otra conversación en curso espera a que acabe y lo vuelve a intentar a los tantos s
const GLOBOS = { llega: 0.8, otraLlegada: 25, cada: [45, 75], reintenta: 2 }
const GIRO_VEL = 2.4       // rad/s al voltear en su lugar
const GESTOS = [['Pensar', 3], ['Encogerse', 3], ['Risa', 1]]
export const PASEO_NPC = {
  vel: 0.6,                // m/s que avanza la caminata en Blender (× la escala del modelo)
  ciclo: 1,                // s de un ciclo de Caminar (30 cuadros): empieza con el talón izquierdo
  arranca: 0.4,            // s hasta llegar a su paso
  frena: 0.55,             // s del frenón de Detenerse (16.5 cuadros)
  giro: 1.6,               // rad/s que corrige el rumbo caminando
  alinear: 0.3,            // rad: ya ve hacia donde va y arranca
  llega: 0.9,              // a esto de un punto de paso, sigue al siguiente
  pausa: [5, 12],          // s quieto entre paseos
  reintenta: 3,            // s si no encontró destino
  vuelve: 3,               // s después de que Skulley se va, vuelve a pasear
  choca: 2.2,              // Skulley así de cerca: frena en seco
}
const ESCONDIDO = -60
const LEJOS = 1e5

/** Si ya llegó (vio la cinemática del final de la ofrenda). En desarrollo, localStorage.skulley_alien_forzar '1' / '0'. */
export function alienPresente() {
  if (import.meta.env.DEV && typeof localStorage !== 'undefined') {
    const f = localStorage.getItem('skulley_alien_forzar')
    if (f === '1' || f === '0') return f === '1'
  }
  return finalVisto()
}
export function useAlienPresente() {
  const [p, setP] = useState(alienPresente)
  useEffect(() => {
    const revisa = () => setP(alienPresente())
    window.addEventListener('quest-ofrenda-cambio', revisa)
    window.addEventListener(EVENTO_OFRENDAS, revisa)
    // la cuenta que trae el final visto de otra computadora lo escribe sin aviso (fusionarQuest)
    const id = setInterval(revisa, 2000)
    return () => {
      window.removeEventListener('quest-ofrenda-cambio', revisa)
      window.removeEventListener(EVENTO_OFRENDAS, revisa)
      clearInterval(id)
    }
  }, [])
  return p
}

export const QUEMA_ALIEN = { trueno: 2.8, portal: 4.0, dura: 6, sale: 3, negro: 0.86, habla: 0.6 }
const HABLA = ['Idle', 'Hablar', 'Hablar_Animado', 'Hablar_Queja', 'Hablar_Cuenta', 'Voltear']
const _p = new THREE.Vector3()

function escogerGesto() {
  const tot = GESTOS.reduce((a, [, w]) => a + w, 0)
  let r = Math.random() * tot
  for (const [g, w] of GESTOS) { if ((r -= w) <= 0) return g }
  return GESTOS[0][0]
}

const ang = (a) => Math.atan2(Math.sin(a), Math.cos(a))
const entre = ([a, b]) => a + Math.random() * (b - a)

export default function AlienNPC({ playerRef, onHablar, visible = true, presente = true, grupoRef = null }) {
  const { lang } = useLanguage()
  const ctrlRef = useRef(null)
  const raizRef = useRef(null)
  const giroRef = useRef(null)
  const anclaRef = useRef(null)
  const base = useMemo(() => Math.atan2(-ALIEN_HOME.x, -ALIEN_HOME.z), [])
  const [globo, setGlobo] = useState({ on: false, typed: '', full: '', letras: false })
  const E = useRef({
    pos: { x: ALIEN_HOME.x, z: ALIEN_HOME.z }, yaw: base,
    modo: 'quieto', ruta: null, iRuta: 0, v: 0, tMarcha: 0, frenaT: 0, vFrena: 0, armado: false, fasePrev: 0,
    quietoHasta: 4 + Math.random() * 6, skulleyEn: -99, saludoPend: false,
    clip: 'Idle', gesto: false, saludoEn: -99, gestoEn: 14 + Math.random() * 8,
    globoEn: 6 + Math.random() * 5, globoDentro: false, llegadaEn: -99, hablando: false, dialogo: false, pedido: null, t: 0,
    quemaT0: -1, quemado: 0,
  })
  // su círculo sólido (Skulley resbala alrededor, las esferas rebotan): se mueve con él y se vuelve a
  // registrar solo cuando cambia de celdas
  const obs = useMemo(() => ({ x: ALIEN_HOME.x, z: ALIEN_HOME.z, r: 0.75, esfera: true, alien: true }), [])
  const obsLlave = useRef('')
  const humo = useRef({ pos: new THREE.Vector3(ALIEN_HOME.x, ALIEN_HOME.alto * 0.75, ALIEN_HOME.z), nivel: 0 })
  const timers = useRef([])
  const langRef = useRef(lang)
  langRef.current = lang
  const visibleRef = useRef(visible)
  visibleRef.current = visible
  const presenteRef = useRef(presente)
  // el contorno blanco al pasar el mouse, como el de M.A.D.R.E. y Argus (Oscar, 2026-12-01: "para saber que es
  // clickeable"): siempre que picarlo haga algo
  const gl = useThree((st) => st.gl)
  const [hover, setHover] = useState(false)
  const puedePicar = () => presenteRef.current && !E.current.dialogo && !juego.activo && E.current.modo !== 'quemado'
  const sobre = (ev) => {
    ev.stopPropagation()
    if (!puedePicar()) return
    setHover(true)
    try { gl.domElement.style.cursor = 'pointer' } catch { }
  }
  const fuera = () => {
    setHover(false)
    try { gl.domElement.style.cursor = '' } catch { }
  }
  presenteRef.current = presente

  const ponerRaiz = useCallback((g) => {
    raizRef.current = g
    if (grupoRef) grupoRef.current = g
  }, [grupoRef])

  const registrarObs = () => {
    if (!presenteRef.current) {
      if (obsLlave.current !== 'fuera') { obsLlave.current = 'fuera'; setObstaculosExtra('alien', []) }
      return
    }
    const r = obs.r
    const k = `${Math.floor((obs.x - r) / CELDA)}|${Math.floor((obs.x + r) / CELDA)}|${Math.floor((obs.z - r) / CELDA)}|${Math.floor((obs.z + r) / CELDA)}`
    if (k === obsLlave.current) return
    obsLlave.current = k
    setObstaculosExtra('alien', [obs])
  }

  useEffect(() => {
    alien.pos = { x: E.current.pos.x, y: 0, z: E.current.pos.z }
    alien.rotY = E.current.yaw
    alien.alto = ALIEN_HOME.alto
    obsLlave.current = ''
    registrarObs()
    return () => { obsLlave.current = ''; setObstaculosExtra('alien', []) }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const limpiar = () => { for (const id of timers.current) { clearTimeout(id); clearInterval(id) } timers.current = [] }

  // su globo: pide turno (lib/turnoGlobos.js), se escribe a TURNO.letras y se queda lo que tarda en leerse
  // en mayúsculas: las runas grandes (las minúsculas miden la altura de la x y en el globo se perdían).
  // Con la mochila de Argus puesta (lib/mochilaTraductor.js) se escribe en letras, como los globos de Argus y
  // M.A.D.R.E. (Oscar, 2026-11-30).
  const decir = useMemo(() => (frase, { alAcabar = null, prioridad = 0, espera = 8, conversacion = null } = {}) => {
    if (!frase) return
    const runas = frase.toLocaleUpperCase()
    const mostrar = (d) => {
      limpiar()
      let i = 0
      E.current.hablando = true
      const letras = conTraductor()
      const texto = letras ? frase : runas
      setGlobo({ on: true, typed: '', full: texto, letras })
      const id = setInterval(() => {
        i += 1
        setGlobo({ on: true, typed: texto.slice(0, i), full: texto, letras })
        if (/[\p{L}\p{N}]/u.test(texto[i - 1] || '')) alien.hablaUltimo = performance.now()
        if (i >= texto.length) clearInterval(id)
      }, 1000 / TURNO.letras)
      timers.current.push(id)
      completar.current = () => {
        clearInterval(id)
        i = texto.length
        setGlobo({ on: true, typed: texto, full: texto, letras })
      }
      timers.current.push(setTimeout(() => {
        completar.current = null
        E.current.hablando = false
        setGlobo({ on: false, typed: '', full: '', letras: false })
        soltarTurno('alien')
        alAcabar?.()
      }, d.total * 1000))
    }
    pedirTurno({ quien: 'alien', texto: runas, espera, prioridad, iniciar: mostrar, conversacion })
  }, [])
  const completar = useRef(null)

  // después de que el alien habla, a veces Argus o M.A.D.R.E. (si andan cerca) reaccionan; después de la
  // quemada casi siempre, con su burla. Va en la conversación de su frase y la cierra.
  const reaccionar = (tipo, conv, forzar = false) => {
    const quemado = tipo === 'quemado'
    if (!forzar && Math.random() > (quemado ? 0.85 : 0.55)) { cerrarConversacion(conv); return }
    const { x, z } = E.current.pos
    const dA = Math.hypot(argus.pos.x - x, argus.pos.z - z)
    const dD = dron.montado ? Math.hypot(dron.pos.x - x, dron.pos.z - z) : Infinity
    const quien = dD < 12 && (dA > 17 || Math.random() < 0.5) ? 'madre' : dA < 17 && !argus.dialogo && !argus.escena ? 'argus' : null
    if (!quien) { cerrarConversacion(conv); return }
    const texto = sacarAlien(langRef.current, quemado ? (quien === 'madre' ? 'quemadoMadre' : 'quemadoArgus') : quien)
    if (quien === 'madre') avisarDron({ dice: { texto, prioridad: 1, espera: 10, cara: 'confundida', conversacion: conv } })
    else pedirTurno({ quien: 'argus', texto, espera: 10, prioridad: 1, conversacion: conv, iniciar: () => avisarArgus({ dice: texto }) })
    // si M.A.D.R.E. no puede contestar (en otra cosa, enojada) no queda nada pendiente y se cierra ya
    terminarConversacion(conv)
  }

  // Una plática del alien: su frase y la reacción de quien le contesta son una sola conversación
  // (lib/turnoGlobos.js), así nadie se mete entre las dos. Si hay otra en curso, espera su turno completa.
  const platicar = (frase, { tipo = null, prioridad = 0, espera = 8, forzar = false } = {}) => {
    if (!frase) return
    const conv = abrirConversacion({ nombre: 'alien', quien: ['alien', 'argus', 'madre'], espera })
    decir(frase, { prioridad, espera, conversacion: conv, alAcabar: () => reaccionar(tipo, conv, forzar) })
  }
  const platicarRef = useRef(platicar)
  platicarRef.current = platicar

  const salirAPasear = (destino = null) => {
    const e = E.current
    let ruta = null
    if (destino) {
      const r = rutaA(e.pos, destino)
      if (libre(destino.x, destino.z) && rutaLibre(e.pos, r)) ruta = r
    } else ruta = escogerDestino(e.pos)
    if (!ruta) return false
    e.ruta = ruta
    e.iRuta = 0
    e.modo = 'gira'
    return true
  }

  const frenar = () => {
    const e = E.current
    e.modo = 'frena'
    e.frenaT = 0
    e.vFrena = e.v
    e.ruta = null
  }

  // el rayo de la esfera corrupta
  const quemar = () => {
    const e = E.current
    if (e.dialogo || !visibleRef.current || !presenteRef.current) return
    choque({ quien: 'alien' })
    e.modo = 'quemado'
    e.ruta = null
    e.v = 0
    e.gesto = false
    e.saludoPend = false
    e.quemaT0 = performance.now()
    e.clip = 'Rayo'
    ctrlRef.current?.tocar('Rayo', {
      fade: 0.06,
      reinicia: true,
      alAcabar: () => {
        e.modo = 'quieto'
        e.clip = '__'
        e.quietoHasta = e.t + 6 + Math.random() * 4
        e.globoEn = Math.max(e.globoEn, e.t + 14)
        timers.current.push(setTimeout(() => {
          platicar(sacarAlien(langRef.current, 'quemado'), { tipo: 'quemado', prioridad: 1, espera: 10 })
        }, QUEMA_ALIEN.habla * 1000))
      },
    })
  }
  const quemarRef = useRef(quemar)
  quemarRef.current = quemar

  useEffect(() => {
    const cerca = (x, z, r) => Math.hypot(x - E.current.pos.x, z - E.current.pos.z) < r
    const onTrueno = (ev) => {
      const pts = ev?.detail?.points || []
      if (pts.some((q) => cerca(q.x, q.z, QUEMA_ALIEN.trueno))) quemarRef.current()
    }
    const onAntimateria = (ev) => {
      const d = ev?.detail || {}
      if (Number.isFinite(d.x) && Number.isFinite(d.z) && cerca(d.x, d.z, QUEMA_ALIEN.portal)) quemarRef.current()
    }
    window.addEventListener('thunder-strike', onTrueno)
    window.addEventListener('antimatter-orb-strike', onAntimateria)
    return () => {
      window.removeEventListener('thunder-strike', onTrueno)
      window.removeEventListener('antimatter-orb-strike', onAntimateria)
    }
  }, [])

  useEffect(() => {
    const q1 = alCompletar(() => completar.current?.())
    const q2 = registrarCallar('alien', () => {
      limpiar()
      completar.current = null
      E.current.hablando = false
      setGlobo({ on: false, typed: '', full: '', letras: false })
    })
    const q3 = escucharAlien((m) => {
      const e = E.current
      if (m.dialogo === true) {
        e.dialogo = true
        alien.dialogo = true
        limpiar()
        setGlobo({ on: false, typed: '', full: '', letras: false })
        e.hablando = false
        if (e.modo === 'camina') frenar()
        else if (e.modo === 'gira') { e.modo = 'quieto'; e.ruta = null }
      } else if (m.dialogo === false) {
        e.dialogo = false
        alien.dialogo = false
        e.pedido = 'Idle'
        e.globoEn = e.t + 12
        e.quietoHasta = Math.max(e.quietoHasta, e.t + 6)
      }
      if (m.clip) e.pedido = m.clip
    })
    if (import.meta.env.DEV) {
      window.__alienDice = (texto) => decir(texto || sacarAlien(langRef.current, 'globos'))
      // window.__alienPlatica(texto?) su frase y siempre la reacción de Argus o M.A.D.R.E. (si andan cerca)
      window.__alienPlatica = (texto) => platicarRef.current(texto || sacarAlien(langRef.current, 'globos'), { forzar: true })
      // window.__alienPasear() sale a un destino al azar; con (x, z), a ese punto si se puede
      window.__alienPasear = (x, z) => {
        const e = E.current
        if (e.modo !== 'quieto') return false
        e.quietoHasta = 0
        return salirAPasear(Number.isFinite(x) ? { x, z } : null)
      }
      window.__alienQuemar = () => quemarRef.current()
      window.__alien = () => ({ ...E.current, pos: { ...E.current.pos } })
      window.__alienCtrl = () => ctrlRef.current
    }
    return () => {
      q1?.(); q2?.(); q3?.(); limpiar()
      if (import.meta.env.DEV) { delete window.__alienDice; delete window.__alienPlatica; delete window.__alienPasear; delete window.__alienQuemar; delete window.__alien; delete window.__alienCtrl }
    }
  }, [decir]) // eslint-disable-line react-hooks/exhaustive-deps

  useFrame((_, dtReal) => {
    const e = E.current
    const dt = Math.min(dtReal, 0.1)
    e.t += dt
    const C = ctrlRef.current
    const pl = playerRef?.current
    // la pantalla de la mochila de Argus en Skulley: ondas mientras el alien habla y ella traduce
    {
      let cerca = e.dialogo
      if (!cerca && pl && presente) { pl.getWorldPosition(_p); cerca = Math.hypot(_p.x - e.pos.x, _p.z - e.pos.z) < GLOBO_R }
      if (cerca && conTraductor() && performance.now() - alien.hablaUltimo < 160) marcarHablaMochila()
    }
    if (!presente) {
      // todavía no llega: bajo el piso, sin lógica
      if (raizRef.current && raizRef.current.position.y !== ESCONDIDO) raizRef.current.position.set(ALIEN_HOME.x, ESCONDIDO, ALIEN_HOME.z)
      alien.cerca = false
      alien.alcance = false
      alien.pos.x = LEJOS
      alien.pos.z = LEJOS
      registrarObs()
      return
    }
    if (!C || !pl || !visible) return
    pl.getWorldPosition(_p)
    const dx = _p.x - e.pos.x
    const dz = _p.z - e.pos.z
    const d = Math.hypot(dx, dz)
    const antes = alien.cerca
    alien.cerca = antes ? d < CERCA_SALE : d < CERCA_R
    alien.alcance = alien.alcance ? d < ALCANCE_SALE : d < ALCANCE_R
    if (!antes && alien.cerca && e.t - e.saludoEn > 30) e.saludoPend = true
    if (!alien.cerca) e.saludoPend = false
    const ocupado = e.dialogo || juego.activo
    const skulleyCerca = d < VER_R
    if (d < VER_R + 2) e.skulleyEn = e.t
    const V = PASEO_NPC.vel * (C.escala || 1)

    // ---- el paseo
    if (e.modo === 'quieto' && !e.gesto && !e.hablando && !e.dialogo && !e.pedido
      && e.t > e.quietoHasta && e.t - e.skulleyEn > PASEO_NPC.vuelve) {
      if (!salirAPasear()) e.quietoHasta = e.t + PASEO_NPC.reintenta
    }
    let rumbo = null
    if ((e.modo === 'gira' || e.modo === 'camina') && e.ruta) {
      const q = e.ruta[e.iRuta]
      rumbo = Math.atan2(q.x - e.pos.x, q.z - e.pos.z)
    }
    if (e.modo === 'gira') {
      if (skulleyCerca || e.dialogo) { e.modo = 'quieto'; e.ruta = null }
      else if (Math.abs(ang(rumbo - e.yaw)) < PASEO_NPC.alinear) {
        e.modo = 'camina'
        e.tMarcha = 0
        e.v = 0
        e.armado = false
        e.fasePrev = 0
      }
    } else if (e.modo === 'camina') {
      e.tMarcha += dt
      e.v = V * Math.min(1, e.tMarcha / PASEO_NPC.arranca)
      let q = e.ruta[e.iRuta]
      if (e.iRuta < e.ruta.length - 1 && Math.hypot(q.x - e.pos.x, q.z - e.pos.z) < PASEO_NPC.llega) {
        e.iRuta += 1
        q = e.ruta[e.iRuta]
        rumbo = Math.atan2(q.x - e.pos.x, q.z - e.pos.z)
      }
      let resto = Math.hypot(q.x - e.pos.x, q.z - e.pos.z)
      for (let k = e.iRuta; k < e.ruta.length - 1; k++) {
        resto += Math.hypot(e.ruta[k + 1].x - e.ruta[k].x, e.ruta[k + 1].z - e.ruta[k].z)
      }
      // frena con el talón izquierdo en el piso (ahí empieza Detenerse): lo arma con tiempo para que
      // el ciclo que falta y el frenón quepan antes del final
      if (resto < V * PASEO_NPC.ciclo + V * PASEO_NPC.frena * 0.5 + 0.25 || skulleyCerca) e.armado = true
      const fase = (C.acciones.Caminar?.time || 0) % PASEO_NPC.ciclo
      if (e.dialogo || d < PASEO_NPC.choca || resto < 0.15) frenar()
      else if (e.armado && e.tMarcha > 0.2 && fase < e.fasePrev) frenar()
      e.fasePrev = fase
    } else if (e.modo === 'frena') {
      e.frenaT += dt
      e.v = e.vFrena * Math.max(0, 1 - e.frenaT / PASEO_NPC.frena)
      // por si Detenerse no avisa (otro clip lo pisó)
      if (e.frenaT > 3) { e.modo = 'quieto'; e.clip = '__'; e.quietoHasta = e.t + entre(PASEO_NPC.pausa) }
    } else if (e.modo !== 'camina') e.v = 0

    // ---- hacia dónde ve: al rumbo paseando; quieto, a Skulley si está cerca (o en la charla)
    let meta = e.yaw
    let vel = GIRO_VEL
    if (e.modo === 'camina') { meta = rumbo; vel = PASEO_NPC.giro }
    else if (e.modo === 'gira') meta = rumbo
    else if (e.modo === 'quieto' && (skulleyCerca || e.dialogo)) meta = Math.atan2(dx, dz)
    const falta = ang(meta - e.yaw)
    const paso = e.modo === 'camina'
      ? Math.sign(falta) * Math.min(Math.abs(falta), vel * dt)
      : Math.sign(falta) * Math.min(Math.abs(falta), vel * dt * Math.min(1, Math.abs(falta) * 2.5 + 0.2))
    e.yaw += paso
    if (giroRef.current) giroRef.current.rotation.y = e.yaw
    const volteando = e.modo === 'quieto' && Math.abs(falta) > 0.35

    // ---- avanza hacia donde ve
    if (e.v > 0) {
      e.pos.x += Math.sin(e.yaw) * e.v * dt
      e.pos.z += Math.cos(e.yaw) * e.v * dt
      sacarAlClaro(e.pos, 0.6)
    }
    if (raizRef.current) raizRef.current.position.set(e.pos.x, 0, e.pos.z)
    alien.pos.x = e.pos.x
    alien.pos.z = e.pos.z
    alien.rotY = e.yaw
    obs.x = e.pos.x
    obs.z = e.pos.z
    registrarObs()

    // ---- qué clip
    let quiere = e.clip
    let fin = null
    if (e.modo === 'quemado') quiere = 'Rayo'
    else if (e.modo === 'camina') quiere = 'Caminar'
    else if (e.modo === 'gira') quiere = 'Voltear'
    else if (e.modo === 'frena') {
      quiere = 'Detenerse'
      fin = () => {
        if (e.modo !== 'frena') return
        e.modo = 'quieto'
        e.clip = '__'
        e.v = 0
        e.quietoHasta = e.t + entre(PASEO_NPC.pausa)
      }
    } else if (e.pedido) {
      // el que pidió la charla
      quiere = e.pedido
      e.pedido = null
      e.gesto = !HABLA.includes(quiere)
    } else if (!e.dialogo && !e.gesto) {
      if (volteando) quiere = 'Voltear'
      else if (e.hablando) quiere = 'Hablar'
      else quiere = 'Idle'
      // saluda cuando llega Skulley (cada tanto)
      if (e.saludoPend && !ocupado) {
        quiere = 'Saludo'
        e.saludoPend = false
        e.saludoEn = e.t
        e.gesto = true
      } else if (!volteando && !e.hablando && e.t > e.gestoEn && !ocupado) {
        quiere = escogerGesto()
        e.gesto = true
        e.gestoEn = e.t + 16 + Math.random() * 12
      }
    }
    if (quiere !== e.clip) {
      e.clip = quiere
      if (e.gesto && e.modo === 'quieto') fin = () => { e.gesto = false; e.clip = '__' }
      C.tocar(quiere, { fade: quiere === 'Detenerse' ? 0.12 : 0.3, alAcabar: fin })
    }

    // ---- quemado: negro de caricatura y humo que se va apagando (el color, sin recompilar)
    let nivel = 0
    const H = humo.current
    if (e.quemaT0 >= 0) {
      const tq = (performance.now() - e.quemaT0) / 1000
      const { dura, sale } = QUEMA_ALIEN
      nivel = tq < dura ? 1 : Math.max(0, 1 - (tq - dura) / sale)
      H.nivel = tq < dura ? 1 - 0.55 * (tq / dura) : Math.max(0, 0.45 * (1 - (tq - dura) / sale))
      if (tq > dura + sale) { e.quemaT0 = -1; nivel = 0; H.nivel = 0 }
    } else if (H.nivel !== 0) H.nivel = 0
    if (nivel !== e.quemado) {
      e.quemado = nivel
      const f = 1 - QUEMA_ALIEN.negro * nivel
      for (const it of C.materiales || []) {
        it.m.color.copy(it.base).multiplyScalar(f)
        it.m.emissive.copy(it.baseE).multiplyScalar(f)
      }
    }
    H.pos.set(e.pos.x, ALIEN_HOME.alto * 0.75, e.pos.z)

    // ---- su globo: al llegar Skulley y, si se queda, de vez en cuando
    const dentro = d < GLOBO_R
    if (dentro && !e.globoDentro && e.t - e.llegadaEn > GLOBOS.otraLlegada) {
      e.llegadaEn = e.t
      e.globoEn = Math.min(e.globoEn, e.t + GLOBOS.llega)
    }
    e.globoDentro = dentro
    if (!ocupado && e.modo !== 'quemado' && !e.hablando && dentro && e.t > e.globoEn) {
      // con otra conversación en curso (Argus y M.A.D.R.E., la Renderbox) no se mete: lo intenta al rato
      if (hayConversacion()) e.globoEn = e.t + GLOBOS.reintenta
      else {
        e.globoEn = e.t + entre(GLOBOS.cada)
        platicar(sacarAlien(langRef.current, 'globos'))
      }
    }
  })

  const cuerpo = useMemo(() => ({ abajo: ALIEN_HOME.alto * 0.55, arriba: ALIEN_HOME.alto * 0.45 + 1.0, radio: ALIEN_HOME.alto * 0.4 }), [])
  return (
    <>
      <group ref={ponerRaiz} position={[ALIEN_HOME.x, 0, ALIEN_HOME.z]}>
        <mesh
          position={[0, ALIEN_HOME.alto * 0.5, 0]}
          onPointerOver={sobre}
          onPointerOut={fuera}
          onClick={(ev) => {
            ev.stopPropagation()
            if (!puedePicar()) return
            fuera()
            if (alien.alcance) onHablar?.()
            else decir(sacarAlien(langRef.current, 'lejos'))
          }}
        >
          <cylinderGeometry args={[0.75, 0.75, ALIEN_HOME.alto * 1.05, 10]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        </mesh>
        <group ref={giroRef} rotation={[0, base, 0]}>
          <Suspense fallback={null}>
            <AlienModel targetHeight={ALIEN_HOME.alto} ctrlRef={ctrlRef} retrato="alien" contornoColor={hover ? '#ffffff' : '#000000'} />
          </Suspense>
        </group>
        <object3D ref={anclaRef} position={[0, ALIEN_HOME.alto * 0.62, 0]} />
      </group>
      {/* el globo va fuera del grupo que gira (SpeechBubble3D arma su base viendo a cámara) */}
      <SpeechBubble3D
        anchorRef={anclaRef}
        visible={globo.on && visible}
        displayText={globo.typed}
        layoutText={globo.full}
        offset={[2.2, 0.2, 0]}
        evitar={cuerpo}
        fuente={globo.letras ? null : FUENTE_RUNAS_GLOBO}
        color={COLOR_PERSONAJE.alien}
      />
      {/* el humo de la quemada (en el mundo) */}
      <HumoDron fuenteRef={humo} />
    </>
  )
}
