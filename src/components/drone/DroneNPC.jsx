import React, { useEffect, useMemo, useRef, useState } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import DroneModel, { INVOCAR_GOLPE_S } from './DroneModel.jsx'
import SpeechBubble3D from '../SpeechBubble3D.jsx'
import { COLOR_PERSONAJE } from '../../lib/retratoDialogo.js'
import { pedirTurno, seguirTurno, soltarTurno, quitarDeFila, alCompletar, registrarCallar, escucharChoque, choque, TURNO, tiempoLinea, abrirConversacion, cerrarConversacion, hayConversacion } from '../../lib/turnoGlobos.js'
import SilhouetteShadow from '../SilhouetteShadow.jsx'
import DomeShield from '../fx/DomeShield.jsx'
import HumoDron from './HumoDron.jsx'
import { dron, escucharDron, juntoArgus, picarMadre, madreEnojada, salioDeHome, volvioAHome, cargarProyectos, siguienteProyecto, recomendo } from '../../lib/droneNpc.js'
import { alien } from '../../lib/alienNpc.js'
import { caminata } from '../../lib/caminataAuto.js'
import { camaraDeDialogo, cajaEnPantalla, encimado, CUERPO_ENCUADRE } from '../../lib/encuadreDialogo.js'
import { dialogoMadre, escoger, trozos, textoDeRenglon, caraDeRenglon } from '../../lib/dialogoMadre.js'
import { escuchar as escucharJuego } from '../../lib/juegoEsferas.js'
import scoreStore from '../../lib/scoreStore.js'
import { useLanguage } from '../../i18n/LanguageContext.jsx'
import { argus, avisarArgus } from '../../lib/argusNpc.js'
import { escenasArgusMadre } from '../../lib/escenasArgusMadre.js'
import { siesta, pedirCobija } from '../../lib/siestaSkulley.js'
import { cine } from '../../lib/cinematicaOfrenda.js'

// El drone de M.A.D.R.E. como NPC de la home (Oscar, 2026-11-19). Anda por ahí
// feliz y despacio entre los portales; al picarlo se abre su diálogo
// (DialogoMadre en App) y se pone enfrente de Skulley, a la altura de su cara,
// para que la cámara lo vea por encima del hombro. Cuando Skulley se para en el
// portal de Work se le acerca con su viñeta de la tienda. En la tercera trampa
// del juego (castigarConDron, App) vuela enojada hacia él, lo ve e invoca el
// rayo: el rayo cae en el cuadro en que azota (INVOCAR_GOLPE_S).
//
// Skulley le puede tirar bolas de fuego (Player, lib/droneNpc.js): nunca la tocan,
// las para un escudo con el efecto del domo (DomeShield en esfera); a la tercera
// se enoja y lo castiga con el rayo. Una patada la empuja un poco y el castigo es
// inmediato (Oscar, 2026-11-19). Muy de vez en cuando va a ver la esfera corrupta
// con cara de duda y dice algo de ella (`CURIOSA`). El rayo de la esfera
// corrupta sí le hace daño: la deja quemada un rato, humeando, mareada y con
// ojos de tache (`QUEMADA`), y eso da el logro de los lentes 3D (App).
//
// En la partida del juego de esferas (Oscar, 2026-11-19) se va junto a Argus
// (`juntoArgus`, desde que se acepta el trato en su escena) y desde ahí ve a
// Skulley y lo juzga en su viñeta cada tanto (`JUEGO`): bien si va bien, mal si
// va mal (aciertos y fallas recientes, rato sin meter nada, puntaje negativo).
// Habla solo si se ve en cámara; si no, espera. Al acabar regresa a pasear.
//
// Se siente viva (Oscar, 2026-11-23): se emociona al ver a Skulley de cerca y lo
// saluda en su viñeta (`SALUDA`, no muy seguido), y al regresar de una sección va
// volando hacia él y le dice cuánto tardó. Tiene humor (lib/droneNpc.js): si la
// cortas a media frase te lo reclama; si la picas mucho o la cortas seguido, no te
// habla un rato, te da la espalda y, si sigues picándola, se va. De vez en cuando
// (`RECOMIENDA`) va hacia Skulley y le cuenta de un proyecto de Trabajo al azar
// (`T.proyectos`, la lista del CMS en lib/droneNpc.js); si la pica en ese rato, la
// charla le ofrece llevarlo (DialogoMadre, `onVerProyecto` en App).
//
// Argus es un agente que ella hizo (Oscar, 2026-11-23: "alta comedia"): de vez en
// cuando (`CHARLA`) vuela con él y tienen una escena en sus globos
// (lib/escenasArgusMadre.js, modo 'conArgus'); si él se pasa de la raya, ella le
// recuerda su lugar y a veces le cae su rayo (se chamusca, ZoidianNPC). Si Argus
// se burla de ella porque le cayó el rayo de la esfera corrupta, en cuanto se
// recupera va y se las cobra (`venganza`). Si es Skulley el que lo chamusca con el
// rayo de la corrupta, ella va y lo defiende casi siempre (`chamusca`; si el rayo
// la quemó a ella también, `chamuscaAmbos`, ya recuperada), y a veces lo castiga.
//
// Monta desde el warm-up con Argus (comoHome), así sus programas se compilan
// detrás del preloader. Todo lo que anima va por refs; el estado de React solo
// cambia con la acción del GLB, el contorno del hover y la viñeta.

const TAM = 1.35           // ancho del drone en el mundo (Skulley mide ~2.5)
const ALTO = 2.6           // altura de vuelo, al centro del drone
// Lo que ningún globo debe tapar, desde el ancla de su viñeta (0.35 arriba de su
// centro): alas, pantalla y el fuego de la turbina, medido con los vértices.
const CUERPO_VINETA = { abajo: 1.1, arriba: 0.3, radio: 0.95 }
const VEL = { paseo: 1.4, prisa: 8, oferta: 13, castigo: 15 }
// en la charla de otro, más cerca que esto de la cámara se ve enorme en primer plano (ver `tapa`)
const ESTORBA_CERCA = 5
const ARGUS = { x: 0, z: 12.9 }
// El portal donde ofrece la tienda: el de Store (Oscar, 2026-11-19; primero lo
// pidió en el de Work). Va de prisa, se queda junto al portal mientras Skulley
// siga ahí (a `junto` del centro hacia la plaza y `lado` a un lado) y lo
// pregona en ciclos: la viñeta `dice` segundos de cada `ciclo`.
const PORTAL_OFERTA = 'section3'
const OFERTA = { espera: 6, letras: 34, junto: 2.7, lado: 2.2, ciclo: 8, dice: 5 }
// Cuando Skulley pasa así de cerca se detiene donde va y lo sigue con el cuerpo y
// los ojos desde ahí (Oscar); retoma su paseo cuando él se aleja `+ VER_SUELTA`.
const VER_CERCA = 5
const VER_SUELTA = 1.5
// Diálogo: enfrente de Skulley, a esta distancia y altura (la cámara va detrás de él).
// `aCamara`: cuánto se voltea de Skulley hacia la cámara (0 = a él, 1 = a la cámara).
const DIALOGO = { dist: 3.1, alto: 2.45, aCamara: 0.45 }
// Castigo: frente a Skulley, un poco arriba, viéndolo; vuela a lo más tanto antes de invocar.
const CASTIGO = { dist: 3.4, alto: 3.1, vueloMax: 1.1, despues: 2.6 }
// El escudo: radio (cubre las alas), celda y alcance de la onda a su medida.
const ESCUDO = { radio: 1.15, celda: 0.24, alcance: 1.5 }
// La patada: el empujón (se frena solo) y en cuánto empieza a invocar el rayo.
const PATADA = { empuje: 4.5, sube: 0.3, invoca: 0.3 }
// La esfera corrupta: la primera visita y cada cuánto (segundos), a qué distancia
// y altura sobre ella se queda, cuánto la mira y cuánto dura su viñeta.
const CURIOSA = { primera: [55, 100], cada: [160, 280], dist: 2.3, alto: 1.7, vel: 3, mira: 7.5, dice: 5.5 }
// Las viñetas se escriben a este paso (letras por segundo).
// El rayo de la esfera corrupta: le pega si cae a menos de `radio` (en el piso,
// bajo ella); queda quemada `dura` segundos, más abajo y meciéndose, y al final
// se sacude (`sacude` segundos) y el hollín se va solo.
const QUEMADA = { radio: 2.3, dura: 11, alto: 1.95, sacude: 0.7 }
// La partida: la primera viñeta y cada cuánto (segundos), cuánto espera si Argus
// acaba de comentar una captura o si ella no sale en cámara (y hasta cuándo deja
// de esperar), y con qué juzga: aciertos y fallas de los últimos `ventana`
// segundos, y `sinAcierto` segundos sin meter nada cuenta como ir mal. Si la
// mandaron y la partida no empieza en `sinPartida` segundos, regresa a pasear.
const JUEGO = { primera: [9, 13], cada: [14, 22], tapaArgus: 1.4, esperaMax: 10, ventana: 15, sinAcierto: 15, sinPartida: 8 }
// El saludo al verlo cerca: cada cuánto a lo más (segundos), cuánto espera después
// de una charla, a qué distancia de él se detiene al ir a recibirlo de una sección
// y cuándo reclama al cortarla (segundos después de cerrar: ya se fueron las barras).
const SALUDA = { cada: [60, 120], trasCharla: 40, recibe: 3.5, reclamo: 0.9 }
// Ofendida: a la tercera insistencia se va lejos (a más de `lejos` de Skulley).
// Los proyectos que recomienda: la primera vez (segundos desde que Skulley cae a la
// home) y cada cuánto después; si Skulley está a menos de `lejos`, va hacia él y lo
// dice ya viéndolo; si no, lo vuelve a intentar en `espera`. Nunca jugando ni enojada.
const RECOMIENDA = { primera: [45, 75], cada: [110, 190], lejos: 16, espera: 10, trasCharla: 40 }
const OFENDIDA = { seVaEn: 3, lejos: 9 }
// Las escenas con Argus (lib/escenasArgusMadre.js): la primera (segundos desde que
// Skulley cae a la home) y cada cuánto; solo si Skulley anda a menos de `lejos` de
// Argus y Argus sale en cámara (si no, lo intenta en `espera`). Ella se pone
// enfrente y a la izquierda de él (`frente`, `lado`; `alto`: arriba de su cabeza),
// abierta a la cámara `aCamara`; espera `antes` al llegar, `entre` renglones y
// `trasRayo` después de que le cae el rayo.
// El rayo que le cae a Argus: a qué altura de él termina, cuándo caen los destellos
// de más (ms), cuándo se chamusca y qué tanto tiembla la cámara.
const RAYO_ARGUS = { cabeza: 0.95, destellos: [140, 330], quema: 60, temblor: 1.1 }
// Skulley se durmió en el piso (lib/siestaSkulley.js): tras `espera` s va sobre él, a `alto` del
// centro de la cobija, la imprime y la suelta; lo dice `dice` s después y se queda `queda` s viéndolo.
// Si el humano lo despierta, lo comenta `despierta` s después.
const COBIJA = { espera: 2.4, alto: 1.25, vel: 5.5, dice: 1.5, queda: 5, despierta: 1.6 }
const CHARLA = { primera: [60, 100], cada: [140, 230], espera: 12, lejos: 18, frente: 2.7, lado: 2.1, alto: 3.4, aCamara: 0.35, antes: 0.5, entre: 0.25, trasRayo: 1.6 }
// Skulley chamuscó a Argus: si en `espera` s no pudo ir (castigo, su diálogo, la
// partida), ya no va (ya quemada, espera a recuperarse)
const CHAMUSCA = { espera: 6 }

const azar = (a, b) => a + Math.random() * (b - a)
const angulo = (a) => Math.atan2(Math.sin(a), Math.cos(a))

export default function DroneNPC({
  playerRef,
  portals = [],
  nearPortalId = null,
  activo = true,
  juegoActivo = false,
  dialogo = false,
  puedeHablar = true,
  onHablar,
  buscarCorrupta = null,
}) {
  const { gl, camera } = useThree()
  const { lang } = useLanguage()
  const textos = dialogoMadre(lang)
  const textosRef = useRef(textos)
  textosRef.current = textos
  const langRef = useRef(lang)
  langRef.current = lang
  const grupoRef = useRef()
  const caraRef = useRef(null)
  const anclaRef = useRef()
  const escudoRef = useRef(null)
  const escudoGrupoRef = useRef()
  const humoRef = useRef({ pos: new THREE.Vector3(), nivel: 0 })
  const [accion, setAccion] = useState({ nombre: 'IdleTranquilo', n: 0 })
  const [hover, setHover] = useState(false)
  const [vineta, setVineta] = useState({ on: false, texto: '', layout: '' })
  // desarrollo: window.__dronOferta() hace como si Skulley estuviera en el portal
  const [probarOferta, setProbarOferta] = useState(0)
  useEffect(() => {
    if (!import.meta.env.DEV) return undefined
    window.__dronOferta = () => { est.current.ofertaEspera = 0; setProbarOferta((n) => n + 1) }
    // y window.__dronDice('texto', 'trozo 2', …) le pone una frase, en trozos si se quiere (probar los globos)
    window.__dronDice = (texto, ...trozos) => decirRef.current?.(texto, 0, { cola: trozos })
    return () => { delete window.__dronOferta; delete window.__dronDice }
  }, [])
  const onHablarRef = useRef(onHablar)
  onHablarRef.current = onHablar
  useEffect(() => {
    if (!import.meta.env.DEV) return undefined
    window.__dronHablar = () => onHablarRef.current?.()
    return () => { delete window.__dronHablar }
  }, [])

  const portalesXZ = useMemo(() => portals.filter((p) => p.id !== 'section6').map((p) => ({ id: p.id, x: p.position[0], z: p.position[2] })), [portals])
  const est = useRef(null)
  if (!est.current) {
    est.current = {
      modo: 'deambular',        // deambular | oferta | dialogo | castigo
      fase: 'quieto',           // quieto | girar | viaje
      t: 0,
      hasta: azar(1.5, 3),
      pos: new THREE.Vector3(-6, ALTO, 4),
      v: new THREE.Vector3(),
      yaw: Math.PI * 0.8,
      meta: null,
      alto: ALTO,
      vel: VEL.paseo,
      mirar: null,
      sonando: 'IdleTranquilo',
      tOferta: -1,
      ofertaEspera: 0,
      probandoHasta: 0,
      viendo: false,
      golpe: null,
      ofertaTexto: '',
      dice: null,               // viñeta que está diciendo: { texto, t, dura }
      golpesEscudo: 0,
      alertaHasta: 0,           // después de un golpe al escudo lo sigue viendo
      ladeo: { x: 0, z: 0, vx: 0, vz: 0 },
      curiosaCuando: performance.now() / 1000 + azar(CURIOSA.primera[0], CURIOSA.primera[1]),
      tCur: -1,
      dijoCur: false,
      ultimaCur: -1,
      tQuemada: 0,
      sacudida: 0,
      juegoPedido: 0,           // cuándo la mandaron junto a Argus
      comentaEn: 0,             // cuándo toca la siguiente viñeta de la partida
      esperaDesde: 0,           // desde cuándo espera para decirla
      bolsas: { bien: [], mal: [] },
      saludaEn: 0,              // desde cuándo puede saludarlo otra vez
      regreso: 0,               // regresó de una sección: cuánto estuvo fuera (lo dice al verlo)
      huyeHasta: 0,             // ofendida, se va: hasta entonces no se detiene a verlo
      reclamoHasta: 0,          // reclamando: la cara no cambia sola
      recomiendaEn: Infinity,   // cuándo recomienda un proyecto (lo pone la primera llegada)
      diceCola: [],             // las viñetas que siguen al acabar la que dice (una recomendación larga va en trozos)
      escena: null,             // la escena con Argus: { pasos, i, t, hasta, rayoEn, tipo }
      charlaEn: Infinity,       // cuándo toca la siguiente (lo pone la primera llegada)
      bolsaEscenas: [],         // no repite escena hasta acabarlas
      bolsaVenganzas: [],       // ni venganza
      bolsaChamusca: [],        // ni las de cuando Skulley chamusca a Argus
      bolsaChamuscaAmbos: [],
      chamusca: null,           // Skulley chamuscó a Argus y ella todavía no va: { en, ambos }
      burlaArgusEn: 0,          // cuándo se burló Argus de ella (la quemó el rayo de la esfera)
      quemadaDesde: 0,
      tCobija: -1,              // la cobija: desde que llegó sobre Skulley dormido
      dijoCobija: false,
      tapo: false,              // ella lo tapó en esta siesta (al despertarlo lo comenta)
      siestaAntes: 'nada',
      despiertaEn: 0,           // cuándo dice lo de que lo despertaron
      despiertaSeg: 0,
    }
  }
  const pedir = (nombre) => setAccion((a) => ({ nombre, n: a.n + 1 }))
  const juegoActivoRef = useRef(juegoActivo)
  juegoActivoRef.current = juegoActivo
  const cercaPortalRef = useRef(nearPortalId)
  cercaPortalRef.current = nearPortalId

  // el estado compartido: montado solo de verdad en la home
  useEffect(() => {
    dron.montado = Boolean(activo)
    dron.escudo = activo ? ESCUDO.radio : 0
    return () => { dron.montado = false; dron.castigo = null; dron.escudo = 0 }
  }, [activo])

  // Skulley se va a una sección y regresa: al volver se emociona, va hacia él y lo
  // saluda con lo que tardó (la primera llegada no cuenta)
  const estuvoRef = useRef(false)
  useEffect(() => {
    if (!activo) {
      if (estuvoRef.current) salioDeHome()
      return
    }
    if (!estuvoRef.current) {
      estuvoRef.current = true
      cargarProyectos()
      est.current.recomiendaEn = performance.now() / 1000 + azar(RECOMIENDA.primera[0], RECOMIENDA.primera[1])
      est.current.charlaEn = performance.now() / 1000 + azar(CHARLA.primera[0], CHARLA.primera[1])
      return
    }
    const fuera = volvioAHome()
    const e = est.current
    if (!fuera || juegoActivoRef.current || madreEnojada()) return
    e.regreso = fuera
    e.saludaEn = 0
    // lo vuelve a "ver": si ya estaba cerca, lo saluda en el siguiente cuadro
    e.viendo = false
    const s = playerRef?.current?.position
    if (e.modo !== 'deambular' || !s) return
    const dx = e.pos.x - s.x
    const dz = e.pos.z - s.z
    const L = Math.hypot(dx, dz) || 1
    if (L < VER_CERCA) return
    const meta = new THREE.Vector3(s.x + (dx / L) * SALUDA.recibe, ALTO, s.z + (dz / L) * SALUDA.recibe)
    viajar(meta, VEL.prisa, 'skulley')
    e.fase = 'viaje'
    pedir(L > 9 ? 'Arrancar' : 'Avanzar')
    caraRef.current?.poner('feliz')
  }, [activo]) // eslint-disable-line react-hooks/exhaustive-deps

  // dice algo en su viñeta (se escribe letra por letra)
  // Pide turno (lib/turnoGlobos.js): no corta su frase ni la de nadie; cuando le toca se escribe a
  // TURNO.letras y se queda lo que se tarda en leerla. `cola`: los trozos que siguen (una frase larga).
  // `alEmpezar`: cuando de verdad empieza a escribirse (si caduca en la fila, nunca).
  // `frase`: texto o { t, cara }. Su cara se pone al empezar y, en el mismo turno, otra vez después de la
  // que pone quien la pidió (que suele ponerla justo después de llamar aquí).
  // `conversacion`: el renglón es parte de una conversación de alguien más (el alien, la Renderbox).
  const decir = (frase, _dura, { prioridad = 0, espera = TURNO.esperaDef, cola = [], alEmpezar = null, conversacion = null } = {}) => {
    const texto = textoDeRenglon(frase)
    const caraPropia = caraDeRenglon(frase)
    if (!texto) return
    pedirTurno({
      quien: 'madre', texto, espera, prioridad, conversacion,
      iniciar: (d) => {
        const e = est.current
        e.dice = { texto, t: 0, dura: d.total }
        e.diceCola = cola
        if (caraPropia) { caraRef.current?.poner(caraPropia); queueMicrotask(() => caraRef.current?.poner(caraPropia)) }
        if (alEmpezar) { try { alEmpezar() } catch (err) { console.warn('[dron] alEmpezar', err) } }
      },
    })
  }
  const decirRef = useRef(decir)
  decirRef.current = decir
  // calla lo que dice y lo que tenga en la fila (empieza una escena, la charla, la cobija…)
  const callar = () => {
    const e = est.current
    e.dice = null
    e.diceCola = []
    soltarTurno('madre')
    quitarDeFila('madre')
  }
  // si alguien abre una charla a media frase, se completa de golpe
  useEffect(() => alCompletar(() => { const d = est.current.dice; if (d) d.t = Math.max(d.t, d.texto.length / TURNO.letras) }), [])
  // un susto (turnoGlobos `choque`: un rayo que le pega a alguien sin guion, el despiece de Skulley):
  // se calla a media frase y la escena con Argus se acaba ahí (si el susto fue su quemada, esa manda)
  const callarRef = useRef(callar)
  callarRef.current = callar
  const terminarEscenaRef = useRef(null)
  useEffect(() => {
    const quitarCallar = registrarCallar('madre', () => callarRef.current())
    const quitarChoque = escucharChoque(() => {
      const e = est.current
      if (!e.escena) return
      if (e.modo === 'conArgus') terminarEscenaRef.current?.()
      else { cerrarConversacion(e.escena.conv); e.escena = null; avisarArgus({ escena: false }) }
    })
    return () => { quitarCallar(); quitarChoque() }
  }, [])
  const reclamoRef = useRef(0)
  useEffect(() => () => clearTimeout(reclamoRef.current), [])
  // lo ve llegar cerca: se emociona y lo saluda (no muy seguido); ofendida, se voltea
  const saludar = (ahora, yaQuieta) => {
    const e = est.current
    if (juegoActivoRef.current || e.dice || ahora < e.saludaEn) return
    const cara = caraRef.current
    if (madreEnojada()) { cara?.voltear(); return }
    const T = textosRef.current
    const regreso = e.regreso > 0
    const texto = escoger(regreso ? T.regreso : T.veCerca, regreso ? 'regreso' : 'veCerca', { seg: e.regreso, lang: langRef.current })
    e.regreso = 0
    decir(texto, 0, { espera: 4 })
    cara?.poner('feliz')
    if (yaQuieta) pedir('IdleJugueton')
    e.saludaEn = ahora + azar(SALUDA.cada[0], SALUDA.cada[1])
  }
  // un golpe la ladea hacia donde la empujan (resorte en su marco)
  const ladear = (dx, dz, fuerza) => {
    const e = est.current
    const L = Math.hypot(dx, dz) || 1
    const fx = dx / L
    const fz = dz / L
    const sy = Math.sin(e.yaw)
    const cy = Math.cos(e.yaw)
    e.ladeo.vx += (fx * sy + fz * cy) * fuerza * 6
    e.ladeo.vz -= (fx * cy - fz * sy) * fuerza * 6
  }
  // su rayo, sin las reglas del juego: el mismo del castigo, sin -9999
  const rayoASkulley = () => {
    const p = playerRef?.current?.position
    try {
      window.dispatchEvent(new CustomEvent('madre-castigo-strike', { detail: { x: p?.x || 0, y: 0, z: p?.z || 0 } }))
      window.dispatchEvent(new CustomEvent('bolt-strike', { detail: { at: performance.now() } }))
    } catch { }
  }

  // lo que pide el diálogo, y los golpes de Skulley (lib/droneNpc.js)
  useEffect(() => escucharDron((msg) => {
    const cara = caraRef.current
    const e = est.current
    const T = textosRef.current
    if (msg.cara && cara) cara.poner(msg.cara)
    if (msg.voltear && cara) cara.voltear()
    if (msg.accion) pedir(msg.accion)
    if (msg.fin) {
      cara?.poner('normal')
      pedir('IdleTranquilo')
      e.saludaEn = Math.max(e.saludaEn, performance.now() / 1000 + SALUDA.trasCharla)
      e.recomiendaEn = Math.max(e.recomiendaEn, performance.now() / 1000 + RECOMIENDA.trasCharla)
      // la dejaste hablando sola (o sin adiós, a veces): te lo reclama ya sin las barras
      const como = msg.como
      if (como === 'cortada' || (como === 'sinAdios' && Math.random() < 0.6)) {
        clearTimeout(reclamoRef.current)
        reclamoRef.current = setTimeout(() => {
          const e2 = est.current
          if (e2.modo !== 'deambular') return
          const texto = escoger(textosRef.current[como], como, { lang: langRef.current })
          decir(texto, 0, { prioridad: 2, espera: 10 })
          caraRef.current?.poner(como === 'cortada' ? 'enojada' : 'confundida')
          const ahora = performance.now() / 1000
          e2.alertaHasta = ahora + 4
          e2.reclamoHasta = ahora + 4
        }, SALUDA.reclamo * 1000)
      }
    }
    // una frase que le pide alguien de fuera (el diálogo de la Renderbox, lib/dialogoRenderbox.js): pide
    // turno como cualquiera y, si Skulley está lejos, vuela hacia él para que su globo salga en cuadro.
    // Solo paseando, sin estar enojada y sin partida; si no, no dice nada (quien la pidió se da cuenta).
    const acercarseASkulley = () => {
      const s = playerRef?.current?.position
      if (!s) return
      const dx = e.pos.x - s.x
      const dz = e.pos.z - s.z
      const L = Math.hypot(dx, dz) || 1
      if (L > VER_CERCA) {
        viajar(new THREE.Vector3(s.x + (dx / L) * SALUDA.recibe, ALTO, s.z + (dz / L) * SALUDA.recibe), VEL.prisa, 'skulley')
        e.fase = 'viaje'
        pedir(L > 9 ? 'Arrancar' : 'Avanzar')
      }
    }
    if (msg.dice?.texto && e.modo === 'deambular' && !madreEnojada() && !juegoActivoRef.current) {
      const d = msg.dice
      if (d.acercarse) acercarseASkulley()
      decir(d.cara ? { t: d.texto, cara: d.cara } : d.texto, 0, { prioridad: d.prioridad ?? 3, espera: d.espera ?? 15, conversacion: d.conversacion || null })
      caraRef.current?.poner(d.cara || 'feliz')
      const ahora = performance.now() / 1000
      e.saludaEn = Math.max(e.saludaEn, ahora + SALUDA.trasCharla)
      e.recomiendaEn = Math.max(e.recomiendaEn, ahora + RECOMIENDA.trasCharla)
    }
    if (msg.burlaArgus) e.burlaArgusEn = performance.now() / 1000
    if (msg.argusChamuscado) e.chamusca = { en: performance.now() / 1000, ambos: Boolean(msg.argusChamuscado.ambos) }
    if (msg.alJuego === true && e.modo !== 'castigo' && e.modo !== 'quemada' && e.modo !== 'dialogo') {
      e.juegoPedido = performance.now() / 1000
      if (e.modo !== 'juego') entrarAJuego()
    }
    if (msg.alJuego === false && e.modo === 'juego' && !juegoActivoRef.current) salirDeJuego()
    if (msg.escudo) {
      const { x, y, z, fuerza } = msg.escudo
      escudoRef.current?.hit({ x, y, z }, 0.6 + 0.4 * fuerza)
      ladear(e.pos.x - x, e.pos.z - z, 0.25 + 0.35 * fuerza)
      if (e.modo === 'castigo' || e.modo === 'dialogo' || e.modo === 'quemada') return
      // un golpe es un susto (turnoGlobos `choque`): se calla a media frase, se acaba la escena con Argus y
      // su reacción sale después de un respiro corto (Oscar: "que se corten si le disparas o la pateas")
      choque({ quien: 'madre', silencio: 0.25 })
      e.golpesEscudo += 1
      const n = e.golpesEscudo
      if (n >= 3) {
        // la tercera: se enoja y va por él
        e.golpesEscudo = 0
        decir(T.escudo[2], 0, { prioridad: 2, espera: 10 })
        if (e.modo === 'curiosa') terminarCuriosa(false)
        dron.castigo = { alGolpe: rayoASkulley, pedido: performance.now() }
        return
      }
      decir(T.escudo[n - 1], 0, { prioridad: 2, espera: 10 })
      cara?.poner(n === 1 ? 'feliz' : 'enojada')
      e.alertaHasta = performance.now() / 1000 + 6
      if (e.modo === 'curiosa') terminarCuriosa(false)
    }
    if (msg.patada) {
      // quemada y mareada no castiga: solo se mece del golpe
      if (e.modo === 'quemada') { ladear(msg.patada.dx, msg.patada.dz, 1.2); return }
      if (e.modo === 'castigo' || e.modo === 'dialogo') return
      choque({ quien: 'madre', silencio: 0.25 })
      // el empujón y, en el acto, el rayo
      if (e.modo === 'curiosa') terminarCuriosa(false)
      e.modo = 'castigo'
      e.fase = 'empujada'
      e.t = 0
      e.meta = null
      e.mirar = 'skulley'
      e.golpe = rayoASkulley
      e.ofertaTexto = ''
      e.v.set(msg.patada.dx * PATADA.empuje, 0, msg.patada.dz * PATADA.empuje)
      e.pos.y += PATADA.sube
      ladear(msg.patada.dx, msg.patada.dz, 1.4)
      cara?.poner('enojada')
      decir(escoger(T.patada, 'patada', { lang: langRef.current }), 0, { prioridad: 2, espera: 10 })
      pedir('Detenerse')
    }
  }), []) // eslint-disable-line react-hooks/exhaustive-deps

  // el rayo de la esfera corrupta (el que lanza Skulley después de comérsela, o el
  // de la esfera al caer en un portal): si cae cerca de ella, la quema
  useEffect(() => {
    const cerca = (x, z) => Math.hypot(x - est.current.pos.x, z - est.current.pos.z) < QUEMADA.radio
    const onTrueno = (ev) => {
      const pts = ev?.detail?.points || []
      if (pts.some((q) => cerca(q.x, q.z))) quemar('trueno')
    }
    const onAntimateria = (ev) => {
      const d = ev?.detail || {}
      if (Number.isFinite(d.x) && Number.isFinite(d.z) && cerca(d.x, d.z)) quemar('portal')
    }
    window.addEventListener('thunder-strike', onTrueno)
    window.addEventListener('antimatter-orb-strike', onAntimateria)
    return () => {
      window.removeEventListener('thunder-strike', onTrueno)
      window.removeEventListener('antimatter-orb-strike', onAntimateria)
    }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // desarrollo: window.__dronCuriosa() la manda a ver la esfera corrupta
  useEffect(() => {
    if (!import.meta.env.DEV) return undefined
    window.__dronCuriosa = () => {
      const e = est.current
      e.curiosaCuando = 0
      if (e.modo === 'deambular') {
        e.viendo = false
        e.alertaHasta = 0
        if (e.fase === 'quieto') e.hasta = 0
        else quieto(0, 'IdleTranquilo')
      }
    }
    // window.__dronRecomendar() hace que recomiende un proyecto ya (va hacia Skulley si está a medio camino)
    window.__dronRecomendar = () => { est.current.recomiendaEn = 0; est.current.dice = null }
    // window.__dronEscena() la manda a una escena con Argus (un número: esa; 'venganza',
    // 'chamusca' o 'chamuscaAmbos': una de esas). Para chamuscarlo de verdad:
    // dispatchEvent('thunder-strike', { detail: { points: [argus.pos] } })
    window.__dronEscena = (cual = null) => {
      const E = escenasArgusMadre(langRef.current)
      if (cual === 'chamusca' || cual === 'chamuscaAmbos') { empezarEscena(sacarChamusca(cual === 'chamuscaAmbos'), 'chamusca'); return }
      const venganza = cual === 'venganza'
      const pasos = venganza ? sacarVenganza() : Number.isInteger(cual) ? E.ambiente[cual] : sacarEscena()
      empezarEscena(pasos, venganza ? 'venganza' : 'ambiente')
    }
    // window.__dronQuemar() hace como si le cayera el rayo de la esfera corrupta
    window.__dronQuemar = (fuente = 'portal') => quemar(fuente)
    // y window.__dronEscudo(fuerza) enciende el escudo del lado de Skulley, sin contar
    window.__dronEscudo = (fuerza = 1) => {
      const e = est.current
      const s = playerRef?.current?.position
      if (!s) return
      const dx = s.x - e.pos.x
      const dz = s.z - e.pos.z
      const L = Math.hypot(dx, dz) || 1
      escudoRef.current?.hit({ x: e.pos.x + (dx / L) * ESCUDO.radio, y: e.pos.y - 0.25, z: e.pos.z + (dz / L) * ESCUDO.radio }, 0.6 + 0.4 * fuerza)
    }
    return () => { delete window.__dronCuriosa; delete window.__dronEscudo; delete window.__dronQuemar; delete window.__dronRecomendar; delete window.__dronEscena }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // ---- metas
  const libre = (x, z, s) => {
    if (Math.hypot(x - ARGUS.x, z - ARGUS.z) < 4.2) return false
    if (Math.hypot(x - alien.pos.x, z - alien.pos.z) < 3.6) return false
    for (const p of portalesXZ) if (Math.hypot(x - p.x, z - p.z) < 4.5) return false
    if (s && Math.hypot(x - s.x, z - s.z) < 3.2) return false
    return true
  }
  const elegirMeta = (s) => {
    const e = est.current
    for (let i = 0; i < 24; i++) {
      const a = Math.random() * Math.PI * 2
      // jugando, ronda a Skulley (lo está viendo); si no, la plaza de los portales
      const r = juegoActivo ? azar(5, 8) : azar(3, 12.5)
      const cx = juegoActivo && s ? s.x : 0
      const cz = juegoActivo && s ? s.z : 0
      const x = cx + Math.sin(a) * r
      const z = cz + Math.cos(a) * r
      if (Math.hypot(x - e.pos.x, z - e.pos.z) < 3) continue
      if (!libre(x, z, s)) continue
      return new THREE.Vector3(x, ALTO + azar(-0.25, 0.35), z)
    }
    return new THREE.Vector3(e.pos.x * 0.5, ALTO, e.pos.z * 0.5)
  }

  // le cuenta de un proyecto al azar, sin repetir hasta acabarlos (la bolsa de
  // `siguienteProyecto`, la misma de "Cuéntame de sus proyectos" en su charla); luego
  // la pista de que si la pica lo lleva (lib/droneNpc.js `recomendo`)
  const recomendar = (ahora) => {
    const e = est.current
    const T = textosRef.current
    const p = siguienteProyecto(T.proyectos)
    if (!p) { e.recomiendaEn = ahora + 60; return }
    const propio = T.proyectos?.[p.slug]
    const titulo = propio?.titulo || p.titulo
    // en la viñeta solo qué es (`gancho`); lo que ella opina va en su charla, si la picas
    const texto = propio?.gancho || propio?.t || T.proyectoGenerico.replace('{titulo}', titulo)
    // en trozos por frase: un globo de 8 renglones no se lee
    const [primero, ...resto] = trozos(texto)
    const cola = [...resto, p.url
      ? escoger(T.pistaFuera, 'pistaFuera', { lang: langRef.current })
      : escoger(T.pistaProyecto, 'pistaProyecto', { lang: langRef.current })]
    decir(primero, 0, { prioridad: 1, espera: 10, cola })
    caraRef.current?.poner(propio?.cara || 'feliz')
    if (e.fase === 'quieto') pedir('IdleJugueton')
    recomendo({ slug: p.slug, titulo, url: p.url || null }, [primero, ...cola].reduce((s, t) => s + tiempoLinea(t).total, 0) + 10)
    e.recomiendaEn = ahora + azar(RECOMIENDA.cada[0], RECOMIENDA.cada[1])
    e.saludaEn = Math.max(e.saludaEn, ahora + 30)
  }

  // un lugar de la plaza lejos de Skulley (ofendida, se va)
  const lejosDe = (s) => {
    if (!s) return null
    for (let i = 0; i < 32; i++) {
      const a = Math.random() * Math.PI * 2
      const r = azar(4, 12.5)
      const x = Math.sin(a) * r
      const z = Math.cos(a) * r
      if (Math.hypot(x - s.x, z - s.z) < OFENDIDA.lejos || !libre(x, z, s)) continue
      return new THREE.Vector3(x, ALTO + azar(-0.2, 0.3), z)
    }
    return null
  }

  // ir a un lugar: si es lejos, arranca con el giro; si no, solo avanza
  const viajar = (meta, vel, mirar = null) => {
    const e = est.current
    e.meta = meta
    e.vel = vel
    e.mirar = mirar
    e.fase = 'girar'
    e.t = 0
  }
  const quieto = (seg, nombre = Math.random() < 0.35 ? 'IdleJugueton' : 'IdleTranquilo') => {
    const e = est.current
    e.fase = 'quieto'
    e.t = 0
    e.hasta = seg
    e.meta = null
    if (e.sonando === 'Avanzar' || e.sonando === 'Arrancar') pedir('Detenerse')
    else pedir(nombre)
    if (nombre === 'IdleJugueton') caraRef.current?.poner('feliz')
  }

  // ---- en una charla no se pone encima de nadie (Oscar, 2026-12-01: "hay veces que madre se mueve a una
  // posición en donde se empalma con algún personaje"). Con la regla de la cámara de los diálogos
  // (lib/encuadreDialogo.js) se sabe cómo se va a ver la charla antes de que la cámara llegue: en la suya
  // escoge de qué lado de Skulley ponerse para no tapar ni quedar detrás de Argus o del alien, y en la de
  // Argus o la del alien no pasea y, si queda encima de alguien, se hace a un lado (o se sale del cuadro).
  const enc = useMemo(() => ({
    cam: new THREE.PerspectiveCamera(),
    der: new THREE.Vector3(),
    v: new THREE.Vector3(),
    cd: { pos: { x: 0, y: 0, z: 0 }, mira: { x: 0, y: 0, z: 0 } },
    revisaEn: 0,
  }), [])
  const proyecta = (x, y, z) => enc.v.set(x, y, z).project(enc.cam)
  const prepararToma = (base, otro, con) => {
    const cd = camaraDeDialogo(base, otro, con, enc.cd)
    enc.cam.fov = camera.fov || 50
    enc.cam.aspect = camera.aspect || 1.6
    enc.cam.near = 0.1
    enc.cam.far = 400
    enc.cam.position.set(cd.pos.x, cd.pos.y, cd.pos.z)
    enc.cam.lookAt(cd.mira.x, cd.mira.y, cd.mira.z)
    enc.cam.updateProjectionMatrix()
    enc.cam.updateMatrixWorld()
    enc.der.setFromMatrixColumn(enc.cam.matrixWorld, 0)
  }
  // los demás personajes que pueden salir en el cuadro (el alien, si ya llegó)
  const cuerposEnLaHome = (sin = null) => {
    const l = []
    if (sin !== 'argus') l.push({ pos: argus.pos, cuerpo: CUERPO_ENCUADRE.argus })
    if (sin !== 'alien' && Math.abs(alien.pos.x) < 1e4) l.push({ pos: alien.pos, cuerpo: CUERPO_ENCUADRE.alien })
    return l
  }
  const cajasDe = (lista) => lista.map((c) => cajaEnPantalla(proyecta, enc.der, c.pos, c.cuerpo))
  // cuánto estorba en ese lugar: lo que se encima con los demás. `ajena`: en la charla de otro, además, cortada
  // por la orilla del cuadro o enorme frente a la cámara también estorba (o sale entera, o no sale)
  const tapa = (pos, cajas, ajena = false) => {
    const c = cajaEnPantalla(proyecta, enc.der, pos, CUERPO_ENCUADRE.madre)
    if (!c) return 0
    let t = 0
    for (const o of cajas) t += encimado(c, o)
    if (ajena) {
      const fuera = c.x1 < -1 || c.x0 > 1 || c.y1 < -1 || c.y0 > 1
      const dentro = c.x0 > -0.94 && c.x1 < 0.94 && c.y0 > -0.94 && c.y1 < 0.94
      if (!fuera && !dentro) t += 1
      if (!fuera && enc.cam.position.distanceTo(pos) < ESTORBA_CERCA) t += 1
    }
    return t
  }
  // su lugar en su diálogo: enfrente de Skulley, girándose hacia un lado hasta que no tape a nadie
  const lugarDialogo = (p) => {
    const S = p.position
    const fy = p.rotation.y
    const otros = cuerposEnLaHome()
    let mejor = null
    for (const g of [0, 15, -15, 30, -30, 45, -45, 60, -60, 80, -80]) {
      const a = fy + (g * Math.PI) / 180
      const D = new THREE.Vector3(S.x + Math.sin(a) * DIALOGO.dist, DIALOGO.alto, S.z + Math.cos(a) * DIALOGO.dist)
      prepararToma(S, D, 'dron')
      const t = tapa(D, cajasDe(otros))
      if (t === 0) return D
      if (!mejor || t < mejor.t) mejor = { D, t }
    }
    return mejor.D
  }
  // el lugar libre más cerca de `desde` en la toma que ya se preparó: sin tapar a nadie, o fuera del cuadro
  const lugarLibre = (desde, cajas, cuerpos) => {
    const e = est.current
    const y = Math.max(desde.y, 1.6)
    for (const r of [1.5, 3, 4.5, 6, 8, 10]) {
      let mejor = null
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2
        const c = new THREE.Vector3(desde.x + Math.cos(a) * r, y, desde.z + Math.sin(a) * r)
        if (cuerpos.some((b) => Math.hypot(c.x - b.x, c.z - b.z) < 1.8)) continue
        if (tapa(c, cajas, true) > 0) continue
        const d = c.distanceToSquared(e.pos)
        if (!mejor || d < mejor.d) mejor = { c, d }
      }
      if (mejor) return mejor.c
    }
    return null
  }
  // en la charla de Argus o la del alien: si su lugar (o a donde va) tapa a alguien en la toma, se hace a un lado
  const apartarseDeLaToma = (s, ajena) => {
    const e = est.current
    const otro = ajena === 'argus' ? argus.pos : alien.pos
    // Skulley camina hasta quedar frente a quien le habla: la toma es la de donde va a quedar
    const base = caminata.activa && !caminata.llego ? { x: caminata.x, y: s.y, z: caminata.z } : s
    prepararToma(base, otro, ajena)
    const cajas = cajasDe([
      { pos: base, cuerpo: CUERPO_ENCUADRE.skulley },
      { pos: otro, cuerpo: CUERPO_ENCUADRE[ajena] },
      ...cuerposEnLaHome(ajena),
    ])
    const objetivo = e.meta || e.pos
    if (tapa(objetivo, cajas, true) === 0) return
    const libre = lugarLibre(objetivo, cajas, [base, otro])
    if (libre) viajar(libre, VEL.prisa, e.mirar)
  }

  // ---- el rayo de la esfera corrupta: quemada, humeando y con ojos de tache.
  // `fuente`: 'portal' (la esfera que cae en un portal) o 'trueno' (el que lanza
  // Skulley); Argus se burla de los dos y ella se las cobra.
  function quemar(fuente) {
    const e = est.current
    if (!dron.montado || e.modo === 'dialogo') return
    if (e.modo === 'curiosa') terminarCuriosa(false)
    // el rayo le gana a todo, hasta a su castigo (el de las trampas lo remata App a su tiempo)
    e.modo = 'quemada'
    e.quemadaDesde = performance.now() / 1000
    e.tQuemada = 0
    e.sacudida = 0
    e.golpe = null
    e.meta = null
    e.mirar = null
    e.ofertaTexto = ''
    callar()
    e.v.set(0, 0, 0)
    e.pos.y -= 0.35
    e.ladeo.vx += (Math.random() - 0.5) * 9
    e.ladeo.vz += (Math.random() < 0.5 ? -1 : 1) * 7
    const cara = caraRef.current
    cara?.poner('tache')
    cara?.quemar(1)
    pedir('Detenerse')
    try { window.dispatchEvent(new CustomEvent('madre-quemada', { detail: { fuente } })) } catch { }
  }

  // ---- la esfera corrupta: se queda a un lado y arriba de ella, viéndola
  const puntoCurioso = (c) => {
    const e = est.current
    let dx = e.pos.x - c.pos.x
    let dz = e.pos.z - c.pos.z
    const L = Math.hypot(dx, dz)
    if (L < 1e-3) { dx = 1; dz = 0 } else { dx /= L; dz /= L }
    return new THREE.Vector3(c.pos.x + dx * CURIOSA.dist, Math.max(1.7, c.pos.y + CURIOSA.alto), c.pos.z + dz * CURIOSA.dist)
  }
  const empezarCuriosa = (c) => {
    const e = est.current
    e.modo = 'curiosa'
    e.tCur = -1
    e.dijoCur = false
    caraRef.current?.poner('normal')
    viajar(puntoCurioso(c), CURIOSA.vel)
  }
  function terminarCuriosa(descansa = true) {
    const e = est.current
    e.modo = 'deambular'
    e.tCur = -1
    e.dijoCur = false
    e.curiosaCuando = performance.now() / 1000 + azar(CURIOSA.cada[0], CURIOSA.cada[1])
    caraRef.current?.mirar(0, 0)
    if (descansa) {
      caraRef.current?.poner('normal')
      quieto(azar(1.5, 2.5), 'IdleTranquilo')
    }
  }

  // ---- la partida: lo que va metiendo el jugador, para juzgarlo
  const partidaRef = useRef({ capturas: [], ultimaCaptura: 0, ultimoAcierto: 0 })
  useEffect(() => escucharJuego((tipo, d) => {
    const P = partidaRef.current
    const ahora = performance.now() / 1000
    // desde el conteo (lib/conteoPartida.js): no juzga con lo de la partida anterior
    if (tipo === 'preparar' || tipo === 'inicio') {
      P.capturas = []
      P.ultimaCaptura = 0
      P.ultimoAcierto = ahora
      est.current.comentaEn = ahora + azar(JUEGO.primera[0], JUEGO.primera[1])
      est.current.esperaDesde = 0
    } else if (tipo === 'captura') {
      P.capturas.push({ t: ahora, bien: d.puntos > 0 })
      if (P.capturas.length > 40) P.capturas.shift()
      P.ultimaCaptura = ahora
      if (d.puntos > 0) P.ultimoAcierto = ahora
    }
  }), [])
  // > 0: va bien
  const comoVa = (ahora) => {
    const P = partidaRef.current
    let bien = 0
    let mal = 0
    for (const c of P.capturas) {
      if (ahora - c.t > JUEGO.ventana) continue
      if (c.bien) bien += 1
      else mal += 1
    }
    let n = bien - mal * 1.5
    if (ahora - P.ultimoAcierto > JUEGO.sinAcierto) n -= 2
    if (scoreStore.get() < 0) n -= 2
    return n
  }
  // de una bolsa revuelta, sin repetir hasta que se acabe
  const sacar = (tipo) => {
    const e = est.current
    const lista = textosRef.current.juego[tipo]
    if (!e.bolsas[tipo].length) e.bolsas[tipo] = lista.map((_, i) => i).sort(() => Math.random() - 0.5)
    return lista[e.bolsas[tipo].pop()] || lista[0]
  }
  const _enCuadro = useMemo(() => new THREE.Vector3(), [])
  const enCuadro = () => {
    const e = est.current
    _enCuadro.set(e.pos.x, e.pos.y, e.pos.z).project(camera)
    return _enCuadro.z < 1 && Math.abs(_enCuadro.x) < 0.85 && Math.abs(_enCuadro.y) < 0.85
  }
  // ---- las escenas con Argus (lib/escenasArgusMadre.js)
  const _cuadroArgus = useMemo(() => new THREE.Vector3(), [])
  const argusEnCuadro = () => {
    _cuadroArgus.set(argus.pos.x, argus.alto * 0.6, argus.pos.z).project(camera)
    return _cuadroArgus.z < 1 && Math.abs(_cuadroArgus.x) < 0.8 && Math.abs(_cuadroArgus.y) < 0.8
  }
  // enfrente y a la izquierda de él, arriba de su cabeza; y si así, en la cámara de ahora, queda encima de él (o de
  // Skulley), a un lado de él en la pantalla (Oscar, 2026-12-01: "madre se mueve a una posición en donde se empalma")
  const cajasConArgus = () => {
    enc.cam.copy(camera)
    enc.cam.updateMatrixWorld()
    enc.der.setFromMatrixColumn(enc.cam.matrixWorld, 0)
    const sk = playerRef?.current?.position
    return cajasDe([
      { pos: argus.pos, cuerpo: CUERPO_ENCUADRE.argus },
      ...(sk ? [{ pos: sk, cuerpo: CUERPO_ENCUADRE.skulley }] : []),
      ...cuerposEnLaHome('argus'),
    ])
  }
  const puntoConArgus = () => {
    const fx = Math.sin(argus.rotY)
    const fz = Math.cos(argus.rotY)
    const fijo = new THREE.Vector3(argus.pos.x + fx * CHARLA.frente + fz * CHARLA.lado, CHARLA.alto, argus.pos.z + fz * CHARLA.frente - fx * CHARLA.lado)
    const cajas = cajasConArgus()
    if (tapa(fijo, cajas) === 0) return fijo
    const hacia = new THREE.Vector3(camera.position.x - argus.pos.x, 0, camera.position.z - argus.pos.z).normalize()
    let mejor = null
    for (const k of [2.6, -2.6, 3.3, -3.3, 4.2, -4.2]) {
      const c = new THREE.Vector3(argus.pos.x + enc.der.x * k + hacia.x * 1.2, CHARLA.alto, argus.pos.z + enc.der.z * k + hacia.z * 1.2)
      const t = tapa(c, cajas)
      if (t === 0) return c
      if (!mejor || t < mejor.t) mejor = { c, t }
    }
    return mejor.c
  }
  const sacarEscena = () => {
    const e = est.current
    const lista = escenasArgusMadre(langRef.current).ambiente
    if (!e.bolsaEscenas.length) e.bolsaEscenas = lista.map((_, i) => i).sort(() => Math.random() - 0.5)
    return lista[e.bolsaEscenas.pop()] || lista[0]
  }
  const sacarVenganza = () => {
    const e = est.current
    const lista = escenasArgusMadre(langRef.current).venganza
    if (!e.bolsaVenganzas.length) e.bolsaVenganzas = lista.map((_, i) => i).sort(() => Math.random() - 0.5)
    return lista[e.bolsaVenganzas.pop()] || lista[0]
  }
  const sacarChamusca = (ambos) => {
    const e = est.current
    const lista = escenasArgusMadre(langRef.current)[ambos ? 'chamuscaAmbos' : 'chamusca']
    const bolsa = ambos ? 'bolsaChamuscaAmbos' : 'bolsaChamusca'
    if (!e[bolsa].length) e[bolsa] = lista.map((_, i) => i).sort(() => Math.random() - 0.5)
    return lista[e[bolsa].pop()] || lista[0]
  }
  // su rayo, encima de Argus: el mismo del castigo, que a Skulley no lo toca
  // (Player). Termina en su cabeza (si baja al piso pasa por dentro de él y casi
  // no se ve) y cae en `RAYO_ARGUS.destellos` (un solo trueno: los demás van con
  // `repite`), con el estallido del juego a sus pies y un temblor de cámara.
  const rayoAArgus = () => {
    const golpe = (repite) => {
      try {
        window.dispatchEvent(new CustomEvent('madre-castigo-strike', { detail: { x: argus.pos.x, y: 0, z: argus.pos.z, y0: argus.alto * RAYO_ARGUS.cabeza, blanco: 'argus', repite } }))
      } catch { }
    }
    golpe(false)
    try {
      window.dispatchEvent(new CustomEvent('bolt-strike', { detail: { at: performance.now() } }))
      window.dispatchEvent(new CustomEvent('bolt-ground-impact', { detail: { x: argus.pos.x, z: argus.pos.z } }))
      window.dispatchEvent(new CustomEvent('camera-temblor', { detail: { fuerza: RAYO_ARGUS.temblor } }))
    } catch { }
    for (const ms of RAYO_ARGUS.destellos) setTimeout(() => golpe(true), ms)
    // se chamusca en el destello
    setTimeout(() => avisarArgus({ quemar: true }), RAYO_ARGUS.quema)
  }
  // La escena es una conversación (lib/turnoGlobos.js): desde que decide ir con Argus hasta su último
  // renglón nadie más habla, tampoco en los huecos (el vuelo, el rayo, las pausas). Si hay otra en curso,
  // espera completa su turno. Si la cortan (un susto, una charla de cine), la escena se acaba.
  function empezarEscena(pasos, tipo) {
    const e = est.current
    if (!pasos?.length) return
    if (e.modo === 'curiosa') terminarCuriosa(false)
    e.modo = 'conArgus'
    const conv = abrirConversacion({
      nombre: `argus-madre:${tipo}`, quien: ['madre', 'argus'], maxDura: 240,
      alCortar: () => {
        const e2 = est.current
        if (e2.escena?.conv !== conv) return
        if (e2.modo === 'conArgus') terminarEscena()
        else { e2.escena = null; avisarArgus({ escena: false }) }
      },
    })
    e.escena = { pasos, i: -1, t: 0, hasta: CHARLA.antes, rayoEn: -1, tipo, conv }
    e.ofertaTexto = ''
    callar()
    e.viendo = false
    caraRef.current?.poner(tipo === 'venganza' ? 'enojada' : 'normal')
    caraRef.current?.mirar(0, 0)
    avisarArgus({ escena: true, mirar: 'dron' })
    const meta = puntoConArgus()
    viajar(meta, VEL.prisa, 'argus')
    e.fase = 'viaje'
    pedir(e.pos.distanceTo(meta) > 6 ? 'Arrancar' : 'Avanzar')
  }
  terminarEscenaRef.current = terminarEscena
  function terminarEscena() {
    const e = est.current
    cerrarConversacion(e.escena?.conv)
    e.escena = null
    e.modo = 'deambular'
    avisarArgus({ escena: false })
    caraRef.current?.poner('normal')
    const ahora = performance.now() / 1000
    e.charlaEn = ahora + azar(CHARLA.cada[0], CHARLA.cada[1])
    e.saludaEn = Math.max(e.saludaEn, ahora + 20)
    e.recomiendaEn = Math.max(e.recomiendaEn, ahora + 30)
    quieto(azar(1.5, 3), 'IdleTranquilo')
  }
  // un renglón tras otro, ya llegada con él
  const correrEscena = (dt) => {
    const e = est.current
    const sc = e.escena
    if (!sc) return
    sc.t += dt
    if (sc.rayoEn >= 0 && sc.t >= sc.rayoEn) { sc.rayoEn = -1; rayoAArgus() }
    if (sc.t < sc.hasta) return
    sc.i += 1
    const paso = sc.pasos[sc.i]
    if (!paso) { terminarEscena(); return }
    const cara = caraRef.current
    if (paso.pausa) { sc.hasta = sc.t + paso.pausa; return }
    if (paso.rayo) {
      // se enoja e invoca: el rayo cae cuando azota
      cara?.poner('enojada')
      pedir('Invocar')
      sc.rayoEn = sc.t + INVOCAR_GOLPE_S
      sc.hasta = sc.t + INVOCAR_GOLPE_S + CHARLA.trasRayo
      return
    }
    if (paso.castigo) {
      // deja a Argus y va por Skulley con su rayo: el mismo castigo del escudo
      terminarEscena()
      dron.castigo = { alGolpe: rayoASkulley, pedido: performance.now() }
      return
    }
    const texto = paso.t || ''
    // cada renglón pide turno con la conversación de la escena (si alguien de fuera estaba a media frase
    // cuando empezó, la escena espera a que acabe; después ya nadie se mete)
    sc.hasta = Infinity
    const quien = paso.quien === 'madre' ? 'madre' : 'argus'
    pedirTurno({
      quien, texto, espera: 15, prioridad: 4, conversacion: sc.conv,
      iniciar: (d) => {
        if (est.current.escena !== sc) { soltarTurno(quien); return }
        if (quien === 'madre') {
          // le habla al humano: lo voltea a ver; si no, a Argus
          e.mirar = paso.mirar === 'skulley' ? 'skulley' : 'argus'
          e.dice = { texto, t: 0, dura: d.total }
          e.diceCola = []
          cara?.poner(paso.cara || 'normal')
          if (paso.accion) pedir(paso.accion)
          if (paso.oye !== undefined) avisarArgus({ cara: paso.oye })
        } else {
          e.mirar = 'argus'
          avisarArgus({ dice: texto, cara: paso.cara ?? null, accion: paso.accion, mirar: paso.mirar || 'dron' })
          if (paso.oye) cara?.poner(paso.oye)
        }
        sc.hasta = sc.t + d.total + CHARLA.entre
      },
    })
  }

  // ---- la siesta de Skulley: va sobre él con la cobija y lo tapa
  const empezarCobija = () => {
    const e = est.current
    if (e.modo === 'curiosa') terminarCuriosa(false)
    e.modo = 'cobija'
    e.tCobija = -1
    e.dijoCobija = false
    e.ofertaTexto = ''
    callar()
    e.viendo = false
    caraRef.current?.poner('feliz')
    const c = siesta.cobijaCentro
    const meta = new THREE.Vector3(c.x, c.y + COBIJA.alto, c.z)
    viajar(meta, COBIJA.vel)
    e.fase = 'viaje'
    pedir(e.pos.distanceTo(meta) > 6 ? 'Arrancar' : 'Avanzar')
  }
  function terminarCobija() {
    const e = est.current
    e.modo = 'deambular'
    e.tCobija = -1
    caraRef.current?.mirar(0, 0)
    caraRef.current?.poner('normal')
    const ahora = performance.now() / 1000
    // dormido no lo saluda ni le recomienda nada: que descanse
    e.saludaEn = Math.max(e.saludaEn, ahora + 30)
    e.recomiendaEn = Math.max(e.recomiendaEn, ahora + 40)
    e.charlaEn = Math.max(e.charlaEn, ahora + 40)
    quieto(azar(3, 5), 'IdleTranquilo')
  }

  // junto a Argus, de prisa; se queda ahí viendo a Skulley
  function entrarAJuego() {
    const e = est.current
    if (e.modo === 'curiosa') terminarCuriosa(false)
    e.modo = 'juego'
    e.ofertaTexto = ''
    const j = juntoArgus()
    const meta = new THREE.Vector3(j.x, j.y, j.z)
    viajar(meta, VEL.oferta, 'skulley')
    e.fase = 'viaje'
    pedir(e.pos.distanceTo(meta) > 6 ? 'Arrancar' : 'Avanzar')
    caraRef.current?.poner('feliz')
  }
  function salirDeJuego() {
    const e = est.current
    e.modo = 'deambular'
    e.juegoPedido = 0
    caraRef.current?.poner('normal')
    caraRef.current?.mirar(0, 0)
    quieto(azar(1.5, 3), 'IdleTranquilo')
  }

  // ---- la viñeta de la tienda
  useEffect(() => {
    const e = est.current
    if (!activo || juegoActivo || dialogo || e.modo !== 'deambular') return
    if (nearPortalId !== PORTAL_OFERTA && !probarOferta) return
    if (performance.now() / 1000 < e.ofertaEspera) return
    const s = playerRef?.current?.position
    if (!s) return
    e.modo = 'oferta'
    e.tOferta = -1
    e.probandoHasta = probarOferta && nearPortalId !== PORTAL_OFERTA ? performance.now() + 9000 : 0
    // junto al portal, del lado de la plaza, viendo a Skulley; de prisa y sin
    // voltear antes de salir (con el arrancón si está lejos)
    const P = portalesXZ.find((q) => q.id === PORTAL_OFERTA)
    const base = P ? new THREE.Vector3(P.x, 0, P.z) : new THREE.Vector3(s.x, 0, s.z)
    const haciaCentro = new THREE.Vector3(-base.x, 0, -base.z).normalize()
    const lado = new THREE.Vector3(haciaCentro.z, 0, -haciaCentro.x)
    const meta = new THREE.Vector3(base.x, ALTO + 0.2, base.z).addScaledVector(haciaCentro, OFERTA.junto).addScaledVector(lado, OFERTA.lado)
    viajar(meta, VEL.oferta, 'skulley')
    e.fase = 'viaje'
    pedir(e.pos.distanceTo(meta) > 6 ? 'Arrancar' : 'Avanzar')
  }, [nearPortalId, activo, juegoActivo, dialogo, playerRef, probarOferta])

  // ---- el diálogo
  useEffect(() => {
    const e = est.current
    if (dialogo) {
      e.modo = 'dialogo'
      e.ofertaTexto = ''
      callar()
      const p = playerRef?.current
      if (!p) return
      const D = lugarDialogo(p)
      dron.lugar = { x: D.x, z: D.z }
      viajar(D, VEL.prisa, 'skulley')
    } else if (e.modo === 'dialogo') {
      dron.lugar = null
      e.modo = 'deambular'
      caraRef.current?.poner('normal')
      quieto(azar(1.5, 3))
    }
  }, [dialogo, playerRef])

  useFrame((_, dtReal) => {
    const dt = Math.min(dtReal, 1 / 20)
    const e = est.current
    const g = grupoRef.current
    const p = playerRef?.current
    const s = p?.position
    const cara = caraRef.current
    e.t += dt

    // si algo le ganó a la escena (castigo, quemada, su diálogo), Argus queda libre
    if (e.escena && e.modo !== 'conArgus') { cerrarConversacion(e.escena.conv); e.escena = null; avisarArgus({ escena: false }) }
    // el castigo manda sobre todo, menos quemada: ahí no puede (el de las trampas lo remata App)
    if (dron.castigo && e.modo === 'quemada') dron.castigo = null
    if (dron.castigo && e.modo !== 'castigo' && s) {
      e.modo = 'castigo'
      e.golpe = dron.castigo.alGolpe
      dron.castigo = null
      e.ofertaTexto = ''
      cara?.poner('enojada')
      const desde = new THREE.Vector3(e.pos.x - s.x, 0, e.pos.z - s.z)
      if (desde.lengthSq() < 0.01) desde.set(0, 0, 1)
      desde.normalize()
      const meta = new THREE.Vector3(s.x, CASTIGO.alto, s.z).addScaledVector(desde, CASTIGO.dist)
      viajar(meta, VEL.castigo, 'skulley')
      e.fase = 'viaje'
      pedir(e.pos.distanceTo(meta) > 6 ? 'Arrancar' : 'Avanzar')
    }

    // ---- la cinemática del final de la ofrenda (lib/cinematicaOfrenda.js): al empezar suelta lo que hacía
    // (la cobija la sigue haciendo sola, con Skulley dormido) y, cuando la cinemática la pide, entra a su
    // modo 'guion': vuela a donde le digan, ve a quien le digan y pone la cara y la acción que le toquen.
    if (cine.activo) {
      cine.dronModo = e.modo
      if (!e.cineVisto) {
        e.cineVisto = true
        if (e.modo === 'curiosa') terminarCuriosa(false)
        else if (e.modo === 'conArgus') terminarEscenaRef.current?.()
        else if (e.modo === 'oferta') { e.modo = 'deambular'; e.ofertaTexto = '' }
        callar()
      }
      const cobijaPuesta = e.modo === 'cobija' && siesta.cobija.fase === 'puesta'
      if (cine.dron && e.modo !== 'guion' && e.modo !== 'castigo' && e.modo !== 'quemada' && (e.modo !== 'cobija' || cobijaPuesta)) {
        if (cobijaPuesta) e.tCobija = -1
        e.modo = 'guion'
        e.guionN = -1
        e.ofertaTexto = ''
        callar()
      }
    } else e.cineVisto = false
    // sin nada que hacer en la escena (o ya sin escena): a lo suyo (con Skulley dormido, la cobija)
    if (e.modo === 'guion' && (!cine.activo || !cine.dron)) {
      e.modo = 'deambular'
      e.guionQuema = null
      e.altoGuion = null
      caraRef.current?.mirar(0, 0)
      caraRef.current?.poner('normal')
      quieto(azar(1.5, 3))
    }
    if (e.modo === 'guion' && cine.dron && cine.dron.n !== e.guionN) {
      const d = cine.dron
      e.guionN = d.n
      e.guionMira = d.mira
      // `salta`: aparece ahí antes de volar (lejos y fuera de cuadro)
      if (d.salta) { e.pos.set(d.salta[0], d.salta[1], d.salta[2]); e.v.set(0, 0, 0) }
      if (d.pos) {
        const meta = new THREE.Vector3(d.pos[0], d.pos[1], d.pos[2])
        e.altoGuion = d.pos[1]
        viajar(meta, d.vel, d.mira === 'skulley' ? 'skulley' : null)
        e.fase = 'viaje'
        if (!d.accion) pedir(e.pos.distanceTo(meta) > 6 ? 'Arrancar' : 'Avanzar')
      } else e.mirar = d.mira === 'skulley' ? 'skulley' : null
      // achicharrada por su propio rayo (el final de la ofrenda): hollín, tache y humo un rato, y se sacude
      if (d.quema) {
        e.guionQuema = { t: 0, dura: d.quema, sacude: 0 }
        cara?.poner('tache')
        cara?.quemar(1)
        e.pos.y -= 0.35
        e.ladeo.vx += (Math.random() - 0.5) * 9
        e.ladeo.vz += (Math.random() < 0.5 ? -1 : 1) * 7
        pedir('Detenerse')
      }
      const quemandose = e.guionQuema && e.guionQuema.t < e.guionQuema.dura
      if (d.cara && !quemandose) cara?.poner(d.cara)
      if (d.accion) pedir(d.accion)
    }
    if (e.guionQuema) {
      const q = e.guionQuema
      if (e.modo !== 'guion') e.guionQuema = null
      else if (q.t < q.dura) q.t += dt
      else {
        if (q.sacude === 0) { cara?.quemar(0); cara?.poner(cine.dron?.cara || 'feliz') }
        const antes = q.sacude
        q.sacude += dt
        const paso = 0.09
        if (Math.floor(q.sacude / paso) !== Math.floor(antes / paso)) e.ladeo.vz += (Math.floor(q.sacude / paso) % 2 ? 1 : -1) * 5
        if (q.sacude > QUEMADA.sacude) e.guionQuema = null
      }
    }

    // ---- decidir
    const ahora = performance.now() / 1000
    // la charla de Argus o la del alien: ella no pasea, no va con Skulley y no se pone encima de nadie
    const charlaAjena = argus.dialogo ? 'argus' : alien.dialogo ? 'alien' : null
    if (charlaAjena && s && ahora > enc.revisaEn
      && (e.modo === 'deambular' || e.modo === 'juego' || e.modo === 'oferta' || e.modo === 'curiosa')) {
      enc.revisaEn = ahora + 0.3
      apartarseDeLaToma(s, charlaAjena)
    }
    if (e.modo !== 'deambular') e.viendo = false
    // la siesta de Skulley: dormido, nada de saludos, escenas ni recomendaciones
    const enSiesta = siesta.estado !== 'nada' && siesta.estado !== 'guitarra'
    if (siesta.estado === 'sale' && e.siestaAntes === 'dormido' && e.tapo) {
      e.despiertaEn = ahora + COBIJA.despierta
      e.despiertaSeg = Math.round(siesta.desde - siesta.dormidoDesde)
    }
    if (siesta.estado !== 'dormido' && siesta.estado !== 'sale') e.tapo = e.tapo && e.despiertaEn > 0
    e.siestaAntes = siesta.estado
    if (e.despiertaEn && ahora > e.despiertaEn && e.modo === 'deambular' && !e.dice && !juegoActivo) {
      const T = textosRef.current
      const texto = escoger(T.despierta, 'despierta', { seg: e.despiertaSeg, lang: langRef.current })
      if (texto) {
        decir(texto, 0, { prioridad: 1 })
        cara?.poner('feliz')
      }
      e.despiertaEn = 0
      e.tapo = false
    }
    if (e.modo === 'deambular' && s && siesta.estado === 'dormido' && siesta.cobija.fase === 'nada'
      && ahora - siesta.dormidoDesde > COBIJA.espera && !juegoActivo && !dialogo && !madreEnojada() && !charlaAjena) {
      empezarCobija()
    }
    // Skulley chamuscó a Argus: ella va con él (si el mismo rayo la quemó, ya recuperada)
    if (e.chamusca) {
      if (e.modo === 'quemada') e.chamusca.en = ahora
      else if (ahora - e.chamusca.en > CHAMUSCA.espera) e.chamusca = null
      else if (s && (e.modo === 'deambular' || e.modo === 'oferta' || e.modo === 'curiosa') && !juegoActivo && !dialogo
        && !charlaAjena && activo && !madreEnojada() && !enSiesta) {
        const { ambos } = e.chamusca
        e.chamusca = null
        empezarEscena(sacarChamusca(ambos), 'chamusca')
      }
    }
    if (e.modo === 'deambular' && s && !charlaAjena) {
      const dS = Math.hypot(s.x - e.pos.x, s.z - e.pos.z)
      const alerta = ahora < e.alertaHasta
      if (!e.viendo && (dS < VER_CERCA || alerta) && ahora > e.huyeHasta) {
        e.viendo = true
        const yaQuieta = e.fase === 'quieto'
        if (yaQuieta) e.hasta = Infinity
        else quieto(Infinity, 'IdleTranquilo')
        if (!alerta && !enSiesta) saludar(ahora, yaQuieta)
      } else if (e.viendo && dS > VER_CERCA + VER_SUELTA && !alerta) {
        e.viendo = false
        e.hasta = e.t + azar(0.8, 1.6)
        cara?.mirar(0, 0)
      }
    }
    // de vez en cuando va con Argus y tienen una escena (si Skulley anda cerca de él y se ve)
    // (con otra conversación en curso, como el alien con alguien, espera a que acabe)
    if (e.modo === 'deambular' && e.fase === 'quieto' && s && !juegoActivo && !dialogo && !e.dice && ahora > e.charlaEn && !enSiesta
      && ahora > e.huyeHasta && !madreEnojada() && !charlaAjena && !hayConversacion()) {
      const dA = Math.hypot(s.x - argus.pos.x, s.z - argus.pos.z)
      if (dA < CHARLA.lejos && argusEnCuadro()) empezarEscena(sacarEscena(), 'ambiente')
      else e.charlaEn = ahora + CHARLA.espera
    }
    // de vez en cuando le recomienda un proyecto: viéndolo lo dice; a medio camino va hacia él
    if (e.modo === 'deambular' && s && !juegoActivo && !e.dice && ahora > e.recomiendaEn && ahora > e.huyeHasta && !madreEnojada() && !enSiesta && !charlaAjena) {
      const dS = Math.hypot(s.x - e.pos.x, s.z - e.pos.z)
      if (e.viendo && dS < VER_CERCA + VER_SUELTA) recomendar(ahora)
      else if (dS < RECOMIENDA.lejos && e.fase === 'quieto') {
        const L = dS || 1
        e.viendo = false
        e.saludaEn = Math.max(e.saludaEn, ahora + 20)
        viajar(new THREE.Vector3(s.x + ((e.pos.x - s.x) / L) * SALUDA.recibe, ALTO, s.z + ((e.pos.z - s.z) / L) * SALUDA.recibe), VEL.prisa * 0.6, 'skulley')
        e.recomiendaEn = ahora + 3
      } else e.recomiendaEn = ahora + (e.fase === 'quieto' ? RECOMIENDA.espera : 3)
    }
    // la partida: desde pasear (o al acabar un castigo o la quemada) se va junto a Argus
    if (juegoActivo && e.modo === 'deambular') entrarAJuego()
    let corrupta = null
    if (e.modo === 'juego') {
      if (!juegoActivo && ahora - e.juegoPedido > JUEGO.sinPartida) salirDeJuego()
      else if (juegoActivo && e.fase === 'quieto' && !e.dice && ahora > e.comentaEn) {
        const P = partidaRef.current
        // Argus acaba de comentar una captura, o ella no sale en cámara: espera
        if (!e.esperaDesde) e.esperaDesde = ahora
        const tapa = ahora - P.ultimaCaptura < JUEGO.tapaArgus
        if (!P.capturas.length && ahora - P.ultimoAcierto < JUEGO.sinAcierto) {
          // todavía no hay con qué juzgarlo (nada metido y poco rato)
          e.comentaEn = ahora + 1.5
          e.esperaDesde = 0
        } else if (ahora - e.esperaDesde > JUEGO.esperaMax) {
          e.esperaDesde = 0
          e.comentaEn = ahora + azar(JUEGO.cada[0], JUEGO.cada[1]) * 0.5
        } else if (!tapa && enCuadro()) {
          const bien = comoVa(ahora) > 0
          const texto = sacar(bien ? 'bien' : 'mal')
          decir(texto, 0, { prioridad: 1, espera: 4 })
          if (bien) { cara?.poner('feliz'); pedir('IdleJugueton') }
          else if (Math.random() < 0.5) cara?.poner('confundida')
          else { cara?.poner('normal'); cara?.voltear() }
          e.esperaDesde = 0
          e.comentaEn = ahora + azar(JUEGO.cada[0], JUEGO.cada[1])
        }
      }
    } else if (e.modo === 'deambular') {
      if (e.fase === 'quieto' && e.t > e.hasta && !charlaAjena) {
        // muy de vez en cuando, en lugar de pasear, va a ver la esfera corrupta
        if (!juegoActivo && ahora > e.curiosaCuando) {
          corrupta = buscarCorrupta?.() || null
          if (corrupta) empezarCuriosa(corrupta)
          else e.curiosaCuando = ahora + 20
        }
        if (e.modo === 'deambular') {
          viajar(elegirMeta(s), VEL.paseo)
          if (Math.random() < 0.25) cara?.poner('normal')
        }
      } else if (e.fase === 'quieto' && cara && e.t > 0.9 && e.t - dt <= 0.9 && ahora > e.reclamoHasta && !madreEnojada()) {
        const r = Math.random()
        if (r < 0.3) cara.poner('feliz')
        else if (r < 0.5) cara.voltear()
      }
    } else if (e.modo === 'cobija') {
      // lo despertaron antes de que llegara, o algo más importante (la partida, el trato)
      if ((siesta.estado !== 'dormido' && siesta.cobija.fase === 'nada') || juegoActivo || dialogo || !activo) terminarCobija()
      else if (e.fase === 'quieto') {
        if (e.tCobija < 0) {
          e.tCobija = 0
          if (pedirCobija()) e.tapo = true
          pedir('IdleJugueton')
        }
        e.tCobija += dt
        if (!e.dijoCobija && e.tCobija > COBIJA.dice) {
          e.dijoCobija = true
          const texto = escoger(textosRef.current.cobija, 'cobija', { lang: langRef.current })
          if (texto) decir(texto, 0, { prioridad: 1 })
        }
        if (e.tCobija > COBIJA.queda) terminarCobija()
      }
    } else if (e.modo === 'conArgus') {
      // el trato con Argus, su charla, la partida o salir de la home la cortan
      if (juegoActivo || dialogo || argus.dialogo || !activo) terminarEscena()
      else if (e.fase === 'quieto') {
        correrEscena(dt)
        // la cámara sigue a Skulley: si al moverse ella queda encima de Argus, se acomoda a un lado
        if (e.modo === 'conArgus' && e.fase === 'quieto' && ahora > enc.revisaEn) {
          enc.revisaEn = ahora + 0.6
          if (tapa(e.pos, cajasConArgus()) > 0) viajar(puntoConArgus(), VEL.prisa * 0.5, 'argus')
        }
      }
    } else if (e.modo === 'oferta') {
      // se queda mientras Skulley siga en el portal; lo pregona en ciclos
      const sigue = cercaPortalRef.current === PORTAL_OFERTA || performance.now() < e.probandoHasta
      if (e.fase === 'quieto') {
        if (e.tOferta < 0) {
          e.tOferta = 0
          cara?.poner('feliz')
          pedir('IdleJugueton')
        }
        const antes = e.tOferta
        e.tOferta += dt
        if (antes < OFERTA.ciclo * 0.8 && e.tOferta >= OFERTA.ciclo * 0.8) pedir('IdleTranquilo')
        const c = e.tOferta % OFERTA.ciclo
        e.ofertaTexto = c < OFERTA.dice ? textos.portal.slice(0, Math.min(textos.portal.length, Math.floor(c * OFERTA.letras))) : ''
      }
      if (!sigue) {
        e.ofertaTexto = ''
        e.modo = 'deambular'
        e.ofertaEspera = performance.now() / 1000 + OFERTA.espera
        cara?.poner('normal')
        quieto(azar(1, 2), 'IdleTranquilo')
      }
    } else if (e.modo === 'curiosa') {
      corrupta = buscarCorrupta?.() || null
      if (!corrupta || juegoActivo) terminarCuriosa()
      else if (e.fase === 'girar' || e.fase === 'viaje') {
        // la esfera se mueve: la meta la sigue
        if (e.meta) e.meta.copy(puntoCurioso(corrupta))
      } else if (e.fase === 'quieto') {
        if (e.tCur < 0) {
          e.tCur = 0
          cara?.poner('confundida')
        }
        e.tCur += dt
        if (e.tCur > 0.8 && !e.dijoCur) {
          e.dijoCur = true
          const lista = textos.corrupta
          let i = Math.floor(Math.random() * lista.length)
          if (i === e.ultimaCur) i = (i + 1) % lista.length
          e.ultimaCur = i
          decir(lista[i], CURIOSA.dice)
        }
        if (e.tCur > CURIOSA.mira) terminarCuriosa()
        else if (Math.hypot(corrupta.pos.x - e.pos.x, corrupta.pos.z - e.pos.z) > CURIOSA.dist + 2.5) {
          // se le fue rodando: se le vuelve a acercar
          viajar(puntoCurioso(corrupta), CURIOSA.vel)
        }
      }
    } else if (e.modo === 'quemada') {
      e.tQuemada += dt
      if (e.tQuemada > QUEMADA.dura) {
        // se sacude como perro mojado y vuelve a lo suyo; el hollín se va solo
        if (e.sacudida === 0) { cara?.poner('normal'); cara?.quemar(0) }
        const antes = e.sacudida
        e.sacudida += dt
        const paso = 0.09
        if (Math.floor(e.sacudida / paso) !== Math.floor(antes / paso)) {
          e.ladeo.vz += (Math.floor(e.sacudida / paso) % 2 ? 1 : -1) * 5
        }
        if (e.sacudida > QUEMADA.sacude) {
          // Argus se burló de ella mientras humeaba: va y se las cobra
          if (e.burlaArgusEn > e.quemadaDesde && !juegoActivo && activo && !argus.dialogo) {
            e.burlaArgusEn = 0
            empezarEscena(sacarVenganza(), 'venganza')
          } else {
            e.modo = 'deambular'
            quieto(azar(1.5, 2.5), 'IdleTranquilo')
          }
        }
      }
    } else if (e.modo === 'castigo') {
      if (e.fase === 'empujada' && e.t > PATADA.invoca) {
        e.fase = 'invocar'
        e.t = 0
        pedir('Invocar')
      }
      if (e.fase === 'viaje' && e.t > CASTIGO.vueloMax) {
        // se acabó el tiempo de vuelo: llega de un jalón para no atrasar el rayo
        e.pos.lerp(e.meta, 1 - Math.exp(-dt * 14))
      }
      if (e.fase === 'invocar') {
        if (e.golpe && e.t >= INVOCAR_GOLPE_S) {
          const golpe = e.golpe
          e.golpe = null
          try { golpe() } catch { }
        }
        if (e.t > INVOCAR_GOLPE_S + CASTIGO.despues) {
          e.modo = 'deambular'
          cara?.poner('normal')
          quieto(azar(1.5, 2.5), 'IdleTranquilo')
        }
      }
    }

    // ---- moverse
    let yawMeta = e.yaw
    if (e.meta) {
      const dx = e.meta.x - e.pos.x
      const dz = e.meta.z - e.pos.z
      const d = Math.hypot(dx, dz)
      if (e.fase === 'girar') {
        // primero voltea hacia donde va, luego sale
        yawMeta = Math.atan2(dx, dz)
        if (Math.abs(angulo(yawMeta - e.yaw)) < 0.35 || e.vel > VEL.paseo) {
          e.fase = 'viaje'
          e.t = 0
          if (e.sonando !== 'Avanzar' && e.sonando !== 'Arrancar') pedir(d > 9 ? 'Arrancar' : 'Avanzar')
        }
      }
      if (e.fase === 'viaje') {
        const frena = Math.min(1, d / Math.max(1.2, e.vel * 0.5))
        const vx = d > 1e-3 ? (dx / d) * e.vel * frena : 0
        const vz = d > 1e-3 ? (dz / d) * e.vel * frena : 0
        const k = 1 - Math.exp(-dt * (e.vel > VEL.paseo ? 5 : 2.2))
        e.v.x += (vx - e.v.x) * k
        e.v.z += (vz - e.v.z) * k
        if (Math.hypot(e.v.x, e.v.z) > 0.3) yawMeta = Math.atan2(e.v.x, e.v.z)
        if (d < 0.35 && Math.hypot(e.v.x, e.v.z) < 0.6) {
          e.v.set(0, 0, 0)
          if (e.modo === 'castigo') {
            e.fase = 'invocar'
            e.t = 0
            pedir('Invocar')
          } else {
            const seg = e.modo === 'deambular' ? azar(2.5, 6) : 9999
            quieto(seg, e.modo === 'deambular' && Math.random() < 0.4 ? 'IdleJugueton' : 'IdleTranquilo')
            e.meta = null
          }
        }
      }
    } else {
      e.v.multiplyScalar(Math.exp(-dt * 3))
    }
    e.pos.x += e.v.x * dt
    e.pos.z += e.v.z * dt
    const altoMeta = e.modo === 'quemada' && e.sacudida === 0
      ? QUEMADA.alto + 0.12 * Math.sin(e.tQuemada * 2.4)
      // en la cinemática se queda a la altura de su toma también ya llegada (al soltar la meta subía a ALTO,
      // 0.8 arriba de donde ve la cámara, y quedaba en lo alto del cuadro: Oscar, 2026-11-26)
      : (e.meta ? e.meta.y : e.modo === 'guion' && e.altoGuion != null ? e.altoGuion : ALTO)
    e.pos.y += (altoMeta - e.pos.y) * (1 - Math.exp(-dt * 2.5))

    // si Skulley se le mete encima, se hace apenas a un lado (si no, se queda donde se detuvo)
    if (s && e.modo === 'deambular') {
      const ax = e.pos.x - s.x
      const az = e.pos.z - s.z
      const d = Math.hypot(ax, az)
      if (d < 1.6 && d > 1e-3) {
        e.pos.x += (ax / d) * (1.6 - d) * Math.min(1, dt * 6)
        e.pos.z += (az / d) * (1.6 - d) * Math.min(1, dt * 6)
      }
    }

    // a quién ve: a Skulley cuando habla, ofrece o castiga y ya no viaja
    const quietoEnSitio = !e.meta || e.fase === 'quieto' || e.fase === 'invocar' || (e.fase === 'viaje' && Math.hypot(e.v.x, e.v.z) < 0.8)
    if (e.mirar === 'skulley' && s && quietoEnSitio) {
      // en el diálogo se abre un poco a la cámara, como en el teatro: la cámara la
      // ve desde un lado de Skulley y de frente a él se le veía la cara de perfil
      const k = e.modo === 'dialogo' ? DIALOGO.aCamara : 0
      const mx = s.x + (camera.position.x - s.x) * k
      const mz = s.z + (camera.position.z - s.z) * k
      yawMeta = Math.atan2(mx - e.pos.x, mz - e.pos.z)
    }
    // con Argus: hacia él, abierta a la cámara como en el teatro
    if (e.mirar === 'argus' && quietoEnSitio) {
      const k = CHARLA.aCamara
      const mx = argus.pos.x + (camera.position.x - argus.pos.x) * k
      const mz = argus.pos.z + (camera.position.z - argus.pos.z) * k
      yawMeta = Math.atan2(mx - e.pos.x, mz - e.pos.z)
    }
    // detenida por Skulley (o pregonando): lo sigue con el cuerpo, y los ojos se adelantan al giro
    const loSigue = (e.modo === 'deambular' && e.viendo) || ((e.modo === 'oferta' || e.modo === 'juego') && e.fase === 'quieto')
    if (loSigue && s && cara) {
      const hacia = Math.atan2(s.x - e.pos.x, s.z - e.pos.z)
      yawMeta = hacia
      cara.mirar(THREE.MathUtils.clamp(angulo(hacia - e.yaw) / 0.9, -1, 1), -0.35)
    }
    // ofendida: le da la espalda mientras no le habla
    if (e.modo === 'deambular' && e.viendo && s && cara && quietoEnSitio && madreEnojada()) {
      yawMeta = Math.atan2(e.pos.x - s.x, e.pos.z - s.z)
      cara.mirar(0, -0.5)
    }
    // tapándolo: de frente a la cámara, con los ojos abajo (hacia él)
    if (e.modo === 'cobija' && quietoEnSitio && cara) {
      yawMeta = Math.atan2(camera.position.x - e.pos.x, camera.position.z - e.pos.z)
      cara.mirar(0, -0.8)
    }
    // quemada y mareada: gira despacio sobre sí misma
    if (e.modo === 'quemada' && e.sacudida === 0) yawMeta = e.yaw + 0.35
    // en la cinemática: a la cámara o a un punto ('skulley' ya lo hace `e.mirar` arriba), con los ojos
    // a donde le pidan
    if (e.modo === 'guion' && quietoEnSitio) {
      const m = e.guionMira
      if (m === 'camara') yawMeta = Math.atan2(camera.position.x - e.pos.x, camera.position.z - e.pos.z)
      else if (Array.isArray(m)) yawMeta = Math.atan2(m[0] - e.pos.x, m[2] - e.pos.z)
      const o = cine.dron?.ojos
      if (o && cara) cara.mirar(o[0], o[1])
    }
    // viendo la esfera corrupta: de frente y con los ojos abajo, hacia ella
    if (e.modo === 'curiosa' && corrupta && quietoEnSitio && cara) {
      const hacia = Math.atan2(corrupta.pos.x - e.pos.x, corrupta.pos.z - e.pos.z)
      yawMeta = hacia
      cara.mirar(THREE.MathUtils.clamp(angulo(hacia - e.yaw) / 0.9, -1, 1), -0.75)
    }
    const giro = e.modo === 'castigo' ? 9 : e.fase === 'girar' ? 3.2 : 4
    e.yaw += angulo(yawMeta - e.yaw) * (1 - Math.exp(-dt * giro))

    // el ladeo de los golpes: resorte que se mece y se asienta
    const L = e.ladeo
    const mareo = e.modo === 'quemada' && e.sacudida === 0 ? 0.16 : 0
    const ox = mareo * Math.sin(e.tQuemada * 2.2)
    const oz = mareo * Math.cos(e.tQuemada * 2.2)
    L.vx += (-70 * (L.x - ox) - 7 * L.vx) * dt
    L.vz += (-70 * (L.z - oz) - 7 * L.vz) * dt
    L.x = THREE.MathUtils.clamp(L.x + L.vx * dt, -0.7, 0.7)
    L.z = THREE.MathUtils.clamp(L.z + L.vz * dt, -0.7, 0.7)

    if (g) {
      g.position.copy(e.pos)
      g.rotation.order = 'YXZ'
      g.rotation.set(L.x, e.yaw, L.z)
    }
    if (escudoGrupoRef.current) escudoGrupoRef.current.position.copy(e.pos)
    // humea fuerte al principio y menos con el tiempo; ya sacudida, lo que quede de hollín
    const H = humoRef.current
    H.pos.set(e.pos.x, e.pos.y + 0.2, e.pos.z)
    H.nivel = e.modo === 'quemada' && e.sacudida === 0
      ? Math.max(0.35, 1 - 0.65 * (e.tQuemada / QUEMADA.dura))
      : e.guionQuema && e.guionQuema.t < e.guionQuema.dura ? 1
        : (cara ? cara.estado.quemado * 0.35 : 0)

    // la viñeta: lo que esté diciendo manda sobre el pregón de la tienda
    let texto = ''
    let layout = ''
    if (e.dice) {
      // con el tiempo de verdad, como el turno de palabra: con el dt topado, abajo de 20 cuadros por
      // segundo su globo seguía escribiendo cuando el turno ya había pasado a otro y salían dos encimados
      e.dice.t += Math.min(dtReal, 1)
      if (e.dice.t < e.dice.dura) {
        texto = e.dice.texto.slice(0, Math.min(e.dice.texto.length, Math.floor(e.dice.t * TURNO.letras)))
        layout = e.dice.texto
      } else {
        // el siguiente trozo de una frase larga sigue con el mismo turno, en el mismo globo
        const cola = e.modo === 'deambular' ? e.diceCola : []
        if (cola.length) {
          const [sigue, ...resto] = cola
          seguirTurno({ quien: 'madre', texto: sigue, iniciar: (d) => { e.dice = { texto: sigue, t: 0, dura: d.total }; e.diceCola = resto } })
        } else {
          e.dice = null
          e.diceCola = []
          soltarTurno('madre')
        }
      }
    }
    if (!e.dice && e.modo === 'oferta' && e.ofertaTexto) {
      texto = e.ofertaTexto
      layout = textos.portal
    }
    if (e.modo === 'dialogo') texto = ''
    setVineta((v) => (v.on === Boolean(texto) && v.texto === texto && (v.layout === layout || !layout) ? v : { on: Boolean(texto), texto, layout: layout || v.layout }))
    if (anclaRef.current) anclaRef.current.position.set(e.pos.x, e.pos.y + 0.35, e.pos.z)
    dron.pos.x = e.pos.x
    dron.enDialogo = e.modo === 'dialogo' && e.fase === 'quieto'
    dron.pos.y = e.pos.y
    dron.pos.z = e.pos.z
    if (import.meta.env.DEV) { dron.debug = e; dron.debugObj = { grupo: g, camara: camera, player: p, cara } }
  })

  const clic = (ev) => {
    ev.stopPropagation()
    const e = est.current
    if (!puedeHablar || e.modo === 'castigo' || e.modo === 'quemada' || e.modo === 'conArgus' || dialogo) return
    const r = picarMadre()
    if (r.tipo === 'charla') {
      try { onHablar?.() } catch { }
      return
    }
    // no te habla: te lo dice en su viñeta, enojada, y a la tercera insistencia se va
    const T = textosRef.current
    const clave = r.tipo === 'rechazo' ? (r.por === 'clics' ? 'harta' : 'rechazo') : 'insiste'
    const texto = escoger(T[clave], clave, { lang: langRef.current })
    decir(texto, 0, { prioridad: 2, espera: 10 })
    caraRef.current?.poner('enojada')
    e.reclamoHasta = performance.now() / 1000 + 4
    if (r.tipo === 'insiste' && r.n === OFENDIDA.seVaEn && e.modo === 'deambular') {
      const meta = lejosDe(playerRef?.current?.position)
      if (meta) {
        e.viendo = false
        e.huyeHasta = performance.now() / 1000 + 5
        viajar(meta, VEL.prisa)
      }
    }
  }
  const sobre = (ev) => {
    ev.stopPropagation()
    if (!puedeHablar) return
    setHover(true)
    try { gl.domElement.style.cursor = 'pointer' } catch { }
  }
  const fuera = () => {
    setHover(false)
    try { gl.domElement.style.cursor = '' } catch { }
  }
  useEffect(() => { if (!puedeHablar && hover) fuera() }, [puedeHablar]) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <>
      <DroneModel
        ref={grupoRef}
        retrato="madre"
        caraRef={caraRef}
        size={TAM}
        caraAuto={false}
        accion={accion.nombre}
        accionN={accion.n}
        onAccion={(n) => { est.current.sonando = n }}
        contornoColor={hover && !dialogo ? '#ffffff' : '#000000'}
        fuegoEscala={est.current.modo === 'deambular' || est.current.modo === 'quemada' || est.current.modo === 'juego' ? 0.55 : 1}
      >
        {/* el área para picarlo: más grande que el drone, barata de raycastear */}
        <mesh onClick={clic} onPointerOver={sobre} onPointerOut={fuera} raycast={puedeHablar ? THREE.Mesh.prototype.raycast : () => null}>
          <sphereGeometry args={[TAM * 0.62, 10, 8]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        </mesh>
      </DroneModel>
      {/* sombra en el piso: la silueta vista desde arriba, como la de Argus */}
      <SilhouetteShadow playerRef={grupoRef} enabled={Boolean(activo)} size={2.4} opacity={0.4} resolution={128} blur={1.2} height={6} />
      {/* el humo de cuando la quema el rayo de la esfera corrupta */}
      <HumoDron fuenteRef={humoRef} />
      {/* el escudo: no gira ni se ladea con ella; solo se ve donde pega una bola */}
      <group ref={escudoGrupoRef}>
        <DomeShield ref={escudoRef} esfera radius={ESCUDO.radio} celda={ESCUDO.celda} alcance={ESCUDO.alcance} />
      </group>
      {/* la viñeta va fuera del grupo girado: SpeechBubble3D mira a cámara con padre sin rotación */}
      <object3D ref={anclaRef} />
      <SpeechBubble3D anchorRef={anclaRef} visible={vineta.on} displayText={vineta.texto} layoutText={vineta.layout || textos.portal} offset={[1.3, 0.6, 0]} evitar={CUERPO_VINETA} color={COLOR_PERSONAJE.madre} />
    </>
  )
}
