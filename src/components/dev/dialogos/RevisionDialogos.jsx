import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { armarCatalogo, PERSONAS, CARAS, VARIABLES } from './catalogo.js'
import { useTituloOrilla } from '../../../hooks/useTituloOrilla.js'
import { useGlitchRunas, textoGlitch } from '../../../hooks/useGlitchRunas.js'
import IconoTinta from '../../ui/IconoTinta.jsx'
import { ALPHABET_MAP } from '../../../lib/runeAlphabet.js'
import { RUNE_FONT_FAMILY } from '../../../lib/installRuneFont.js'

// La página de revisión de diálogos (dialogos.html, solo en desarrollo; Oscar, 2026-11-30): todos los
// diálogos en español, por personaje y por situación, para editarlos uno por uno, quitarlos, agregar
// nuevos o dejarle a Claude una dirección general. Todo se guarda solo en dialogos-revision.json (el
// plugin revision-dialogos de vite.config.js); Claude lo aplica al código y lo traduce al inglés.

const URL_REV = '/__dialogos/revision'
const LLAVE_LOCAL = 'skulley_revision_dialogos'
const vacia = () => ({ version: 1, general: '', personajes: {}, grupos: {}, lineas: {}, nuevas: [], bloquesNuevos: [] })
const normalizar = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
let contador = 0
const nuevoId = (p) => `${p}-${Date.now().toString(36)}${(contador++).toString(36)}`
const limpio = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== null && v !== undefined && v !== '' && v !== false))
const ACCIONES = { IdleJugueton: 'juguetona', IdleTranquilo: 'tranquila', Senalar: 'señala', Encogerse: 'se encoge', Celebrar: 'celebra', Impresionado: 'impresionado', IdleComer: 'come', IdleImpaciente: 'impaciente' }

function indexar(cat) {
  const lineas = new Map()
  const grupos = new Map()
  const bloques = new Map()
  const personajes = new Map()
  for (const p of cat) {
    personajes.set(p.id, p)
    for (const g of p.grupos) {
      grupos.set(g.id, g)
      for (const b of g.bloques) {
        bloques.set(b.id, b)
        for (const l of b.lineas) if (!lineas.has(l.id)) lineas.set(l.id, l)
      }
    }
  }
  return { lineas, grupos, bloques, personajes }
}

// ---------------------------------------------------------------- cambios (funciones puras)

// `autor: 'claude'` marca las propuestas de Claude; en cuanto Oscar toca el texto, la cara o lo quita, el
// cambio ya es suyo. `notaClaude` es lo que Claude le comenta de un renglón.
const DE_OSCAR = ['nuevo', 'cara', 'borrar', 'texto', 'quien']

function cambiarLinea(rev, l, cambio, idx) {
  const g = idx.grupos.get(l.grupo)
  const p = idx.personajes.get(g.personaje)
  const b = idx.bloques.get(l.bloque)
  const sig = { ...(rev.lineas[l.id] || {}), ...cambio }
  if (DE_OSCAR.some((k) => k in cambio)) sig.autor = null
  if (sig.nuevo != null && sig.nuevo.trim() === l.t.trim()) sig.nuevo = null
  if (sig.cara != null && sig.cara === (l.cara || '')) sig.cara = null
  if (sig.comentario != null && !sig.comentario.trim()) sig.comentario = null
  const lineas = { ...rev.lineas }
  if (sig.nuevo == null && sig.cara == null && !sig.borrar && sig.comentario == null && !sig.notaClaude) delete lineas[l.id]
  else {
    lineas[l.id] = limpio({
      nuevo: sig.nuevo, cara: sig.cara, borrar: sig.borrar, comentario: sig.comentario,
      autor: (sig.nuevo != null || sig.cara != null || sig.borrar) ? sig.autor : null, notaClaude: sig.notaClaude,
      personaje: p.titulo, grupo: g.titulo, bloque: b?.titulo || null,
      quien: PERSONAS[l.quien]?.nombre || l.quien, archivo: l.archivo, ruta: l.ruta, original: l.t,
    })
  }
  return { ...rev, lineas }
}

function agregarNueva(rev, { grupoId, bloqueId, bloqueTitulo, despuesDe, quien, evento = null, pausa = null }, idx) {
  const g = idx.grupos.get(grupoId)
  const p = idx.personajes.get(g.personaje)
  const ref = despuesDe ? (idx.lineas.get(despuesDe) || rev.nuevas.find((n) => n.id === despuesDe)) : null
  const n = limpio({
    id: nuevoId('n'), personaje: p.titulo, grupo: g.titulo, grupoId, bloqueId, bloque: bloqueTitulo || null,
    despuesDe: despuesDe || null, despuesDeTexto: ref ? (ref.t ?? ref.texto ?? null) : null,
    quien, texto: '', evento, pausa,
  })
  return [{ ...rev, nuevas: [...rev.nuevas, n] }, n.id]
}

function cambiarNueva(rev, id, cambio) {
  const deOscar = DE_OSCAR.some((k) => k in cambio)
  return { ...rev, nuevas: rev.nuevas.map((n) => (n.id === id ? limpio({ ...n, ...cambio, ...(deOscar ? { autor: null } : {}) }) : n)) }
}

const esPropuesta = (x) => x?.autor === 'claude'
const pideRevision = (x) => esPropuesta(x) || Boolean(x?.notaClaude)

function quitarNueva(rev, id) {
  const quitada = rev.nuevas.find((n) => n.id === id)
  if (!quitada) return rev
  const nuevas = rev.nuevas.filter((n) => n.id !== id).map((n) => (n.despuesDe === id ? limpio({ ...n, despuesDe: quitada.despuesDe }) : n))
  const bloquesNuevos = rev.bloquesNuevos.filter((b) => b.id !== quitada.bloqueId || nuevas.some((n) => n.bloqueId === b.id))
  return { ...rev, nuevas, bloquesNuevos }
}

// las nuevas van justo después del renglón que eligió (las que se agregan al mismo renglón, en orden)
function itemsDe(lineas, bloqueId, rev) {
  const items = lineas.map((l) => ({ id: l.id, l }))
  for (const n of rev.nuevas) {
    if (n.bloqueId !== bloqueId) continue
    const it = { id: n.id, n }
    const i = n.despuesDe ? items.findIndex((x) => x.id === n.despuesDe) : -1
    if (i < 0) { items.push(it); continue }
    let j = i + 1
    while (j < items.length && items[j].n && items[j].n.despuesDe === n.despuesDe) j++
    items.splice(j, 0, it)
  }
  return items
}

function sinRuna(texto) {
  const faltan = new Set()
  for (const ch of String(texto || '')) if (!/\s/.test(ch) && !ALPHABET_MAP[ch]) faltan.add(ch)
  return [...faltan]
}

// ---------------------------------------------------------------- texto con variables

function TextoConVariables({ texto, busca }) {
  const partes = String(texto || '').split(/(\{\w+\})/g)
  return partes.map((p, i) => {
    const m = p.match(/^\{(\w+)\}$/)
    if (m) return <span key={i} className="dlgr-var" data-tip={`Se llena solo: ${VARIABLES[m[1]] || m[1]}`}>{m[1]}</span>
    if (!busca) return <React.Fragment key={i}>{p}</React.Fragment>
    const n = normalizar(p)
    const out = []
    let desde = 0
    let k = n.indexOf(busca)
    while (k >= 0) {
      out.push(p.slice(desde, k), <mark key={`${i}-${k}`}>{p.slice(k, k + busca.length)}</mark>)
      desde = k + busca.length
      k = n.indexOf(busca, desde)
    }
    out.push(p.slice(desde))
    return <React.Fragment key={i}>{out}</React.Fragment>
  })
}

function Retrato({ quien, tam = 44, className = '', style }) {
  const p = PERSONAS[quien]
  if (!p) return null
  return (
    <span className={`dlgr-retrato ${className}`} style={{ ...style, '--tam': `${tam}px`, '--color': p.color }}>
      <img src={p.retrato} alt="" draggable={false} />
    </span>
  )
}

function BotonIcono({ icono, tip, onClick, activo, peligro }) {
  return (
    <button
      type="button"
      className={`dlgr-icono${activo ? ' es-activo' : ''}${peligro ? ' es-peligro' : ''}`}
      data-tip={tip}
      aria-label={tip}
      onClick={(e) => { e.stopPropagation(); onClick() }}
    >
      <IconoTinta nombre={icono} tam={22} />
    </button>
  )
}

// ---------------------------------------------------------------- un renglón

const Burbuja = memo(function Burbuja({ item, lado, estilo, quienes, eventos, rev, busca, editando, setEditando, acciones }) {
  const { l, n } = item
  const esNueva = Boolean(n)
  const cambio = l ? rev.lineas[l.id] : null
  const quien = esNueva ? n.quien : l.quien
  const persona = PERSONAS[quien]
  const evento = esNueva ? n.evento : l.evento
  const tipo = l?.tipo
  const original = l?.t ?? ''
  const texto = esNueva ? n.texto : (cambio?.nuevo ?? original)
  const cara = esNueva ? n.cara : (cambio?.cara ?? l.cara)
  const borrada = Boolean(cambio?.borrar)
  const editada = cambio?.nuevo != null || cambio?.cara != null
  const comentario = esNueva ? n.comentario : cambio?.comentario
  const propuesta = esPropuesta(esNueva ? n : cambio)
  const notaClaude = esNueva ? n.notaClaude : cambio?.notaClaude
  const enEdicion = editando?.id === item.id && editando.modo === 'texto'
  const comentando = editando?.id === item.id && editando.modo === 'comentario'
  const [borrador, setBorrador] = useState(texto ?? '')
  const [borradorCom, setBorradorCom] = useState(comentario || '')
  const ref = useRef(null)

  useEffect(() => { if (enEdicion) setBorrador(texto ?? '') }, [enEdicion]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (comentando) setBorradorCom(comentario || '') }, [comentando]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if ((enEdicion || comentando) && ref.current) {
      const el = ref.current
      el.focus()
      el.setSelectionRange(el.value.length, el.value.length)
    }
  }, [enEdicion, comentando])

  // sin cambios no se guarda: entrar a leer una propuesta y salir la aceptaba sin querer
  const guardar = () => {
    const sinCambio = borrador.trim() === (texto || '').trim()
    if (esNueva) {
      if (!borrador.trim()) acciones.quitarNueva(n.id)
      else if (!sinCambio) acciones.cambiarNueva(n.id, { texto: borrador.trim() })
    } else if (!sinCambio) acciones.cambiarLinea(l, { nuevo: borrador.trim() || original })
    setEditando(null)
  }
  const cancelar = () => {
    if (esNueva && !n.texto) acciones.quitarNueva(n.id)
    setEditando(null)
  }
  const guardarComentario = () => {
    if (esNueva) acciones.cambiarNueva(n.id, { comentario: borradorCom.trim() || null })
    else acciones.cambiarLinea(l, { comentario: borradorCom })
    setEditando(null)
  }
  const teclas = (fn, salir) => (e) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); fn() }
    if (e.key === 'Escape') { e.preventDefault(); salir() }
  }
  const ponerCara = (c) => {
    if (esNueva) acciones.cambiarNueva(n.id, { cara: c === cara ? null : c })
    else acciones.cambiarLinea(l, { cara: c })
  }

  if (evento) {
    const etiqueta = evento === 'rayo' ? 'Le cae un rayo a Argus' : evento === 'castigo' ? 'Deja a Argus y va por Skulley con su rayo' : `Silencio${(esNueva ? n.pausa : l.pausa) ? ` (${esNueva ? n.pausa : l.pausa} s)` : ''}`
    return (
      <div className={`dlgr-evento dlgr-evento--${evento}${borrada ? ' es-borrada' : ''}${esNueva ? ' es-nueva' : ''}`}>
        <span className="dlgr-evento__linea" />
        <span className="dlgr-evento__chip">
          {evento === 'pausa' ? <span className="dlgr-evento__puntos">…</span> : <IconoTinta nombre="rayo" tam={22} />}
          {etiqueta}
        </span>
        <span className="dlgr-evento__linea" />
        <span className="dlgr-acciones dlgr-acciones--evento">
          {esNueva
            ? <BotonIcono icono="basura" tip="Quitar" peligro onClick={() => acciones.quitarNueva(n.id)} />
            : <BotonIcono icono={borrada ? 'deshacer' : 'basura'} tip={borrada ? 'Recuperar' : 'Quitar'} peligro={!borrada} onClick={() => acciones.cambiarLinea(l, { borrar: !borrada })} />}
        </span>
      </div>
    )
  }

  const runasFaltan = quien === 'alien' ? sinRuna(texto) : []
  const clases = [
    'dlgr-burbuja',
    `dlgr-burbuja--${lado}`,
    tipo ? `dlgr-burbuja--${tipo}` : '',
    estilo === 'subtitulos' ? 'dlgr-burbuja--subtitulo' : '',
    borrada ? 'es-borrada' : '',
    editada ? 'es-editada' : '',
    esNueva ? 'es-nueva' : '',
    comentario ? 'es-comentada' : '',
    propuesta ? 'es-propuesta' : '',
    enEdicion ? 'es-editando' : '',
  ].filter(Boolean).join(' ')

  return (
    <div className={clases} style={{ '--color': persona?.color || '#fff' }} data-linea={item.id}>
      {estilo !== 'subtitulos' && tipo !== 'opcion' && tipo !== 'titulo' && <Retrato quien={quien} tam={42} className="dlgr-burbuja__retrato" />}
      <div className="dlgr-burbuja__cuerpo">
        {!enEdicion && (
          <div className="dlgr-acciones">
            {!borrada && <BotonIcono icono="lapiz" tip="Editar" onClick={() => setEditando({ id: item.id, modo: 'texto' })} />}
            <BotonIcono icono="globo" tip={comentario ? 'Editar comentario' : 'Comentar'} activo={Boolean(comentario)} onClick={() => setEditando({ id: item.id, modo: 'comentario' })} />
            {esNueva
              ? <BotonIcono icono="basura" tip="Quitar" peligro onClick={() => acciones.quitarNueva(n.id)} />
              : <BotonIcono icono={borrada ? 'deshacer' : 'basura'} tip={borrada ? 'Recuperar' : 'Quitar'} peligro={!borrada} onClick={() => acciones.cambiarLinea(l, { borrar: !borrada })} />}
            <BotonIcono icono="mas" tip="Agregar uno debajo" onClick={() => acciones.agregar(item.id, quien)} />
            {eventos && <BotonIcono icono="rayo" tip="Agregar un rayo debajo" onClick={() => acciones.agregarEvento(item.id, 'rayo')} />}
          </div>
        )}
        {(estilo === 'charla' && quienes.length > 1 && tipo !== 'opcion') && <span className="dlgr-nombre">{persona?.nombre || quien}</span>}
        <div
          className="dlgr-globo"
          onClick={() => { if (!enEdicion && !borrada) setEditando({ id: item.id, modo: 'texto' }) }}
          role="button"
          tabIndex={enEdicion ? -1 : 0}
          onKeyDown={(e) => { if (!enEdicion && (e.key === 'Enter' || e.key === ' ') && e.target === e.currentTarget) { e.preventDefault(); setEditando({ id: item.id, modo: 'texto' }) } }}
          aria-label={enEdicion ? undefined : `Editar: ${texto}`}
        >
          {tipo === 'opcion' && <span className="dlgr-opcion__cursor">▶</span>}
          {enEdicion ? (
            <textarea
              ref={ref}
              className="dlgr-editor"
              value={borrador}
              onChange={(e) => setBorrador(e.target.value)}
              onKeyDown={teclas(guardar, cancelar)}
              onBlur={guardar}
              placeholder={esNueva ? 'Escribe el nuevo renglón…' : ''}
              rows={1}
            />
          ) : (
            <p className="dlgr-texto">
              {texto ? <TextoConVariables texto={texto} busca={busca} /> : <span className="dlgr-vacio">Sin texto todavía</span>}
            </p>
          )}
          {quien === 'alien' && texto && !enEdicion && (
            <p className="dlgr-runas" style={{ fontFamily: RUNE_FONT_FAMILY }} aria-hidden>{texto}</p>
          )}
          {propuesta ? (
            <span className="dlgr-sello dlgr-sello--propuesta">{borrada ? 'Propuesta: quitar' : esNueva ? 'Propuesta nueva' : 'Propuesta'}</span>
          ) : (
            <>
              {borrada && <span className="dlgr-sello dlgr-sello--quitada">Quitada</span>}
              {editada && !borrada && <span className="dlgr-sello dlgr-sello--editada">Editada</span>}
              {esNueva && <span className="dlgr-sello dlgr-sello--nueva">Nueva</span>}
            </>
          )}
        </div>

        {enEdicion && (
          <div className="dlgr-editor-barra" onMouseDown={(e) => e.preventDefault()}>
            {persona?.caras?.length > 0 && (
              <span className="dlgr-caras" role="group" aria-label="Cara">
                {persona.caras.map((c) => (
                  <button key={c} type="button" className={`dlgr-cara${cara === c ? ' es-activa' : ''}`} data-tip={c} aria-label={c} aria-pressed={cara === c} onClick={() => ponerCara(c)}>{CARAS[c] || c}</button>
                ))}
              </span>
            )}
            {esNueva && quienes.length > 1 && (
              <span className="dlgr-quienes" role="group" aria-label="Quién lo dice">
                {quienes.map((q) => (
                  <button key={q} type="button" className={`dlgr-quien${quien === q ? ' es-activa' : ''}`} data-tip={PERSONAS[q].nombre} aria-label={PERSONAS[q].nombre} aria-pressed={quien === q} onClick={() => acciones.cambiarNueva(n.id, { quien: q })}>
                    <Retrato quien={q} tam={30} />
                  </button>
                ))}
              </span>
            )}
            <span className="dlgr-editor-ayuda">Enter guarda · Shift+Enter salto de línea · Esc cancela</span>
            {!esNueva && editada && (
              <button type="button" className="dlgr-mini" onClick={() => { acciones.cambiarLinea(l, { nuevo: null, cara: null }); setEditando(null) }}>Regresar al original</button>
            )}
            <button type="button" className="shop-btn shop-btn--primary dlgr-guardar" onClick={guardar}>Guardar</button>
          </div>
        )}

        {editada && !enEdicion && cambio?.nuevo != null && (
          <p className="dlgr-antes"><span>Antes:</span> {original}</p>
        )}

        {propuesta && !enEdicion && (
          <div className="dlgr-decide">
            <button type="button" className="dlgr-decide__si" onClick={() => (esNueva ? acciones.cambiarNueva(n.id, { autor: null }) : acciones.cambiarLinea(l, { autor: null }))}>
              <IconoTinta nombre="palomita" tam={18} /> Me quedo con esta
            </button>
            <button type="button" className="dlgr-decide__no" onClick={() => (esNueva ? acciones.quitarNueva(n.id) : acciones.cambiarLinea(l, { nuevo: null, cara: null, borrar: null }))}>
              <IconoTinta nombre="deshacer" tam={18} /> {esNueva ? 'No la agregues' : 'Dejar la original'}
            </button>
          </div>
        )}

        {notaClaude && !enEdicion && (
          <div className="dlgr-nota-claude">
            <span className="dlgr-nota-claude__quien">Claude</span>
            <p>{notaClaude}</p>
            <button type="button" onClick={() => (esNueva ? acciones.cambiarNueva(n.id, { notaClaude: null }) : acciones.cambiarLinea(l, { notaClaude: null }))}>Entendido</button>
          </div>
        )}

        <div className="dlgr-chips">
          {l?.etiqueta && <span className="dlgr-chip dlgr-chip--etiqueta">{l.etiqueta}</span>}
          {cara && <span className={`dlgr-chip${cambio?.cara != null || (esNueva && cara) ? ' es-cambio' : ''}`}>{CARAS[cara] || ''} {cara}</span>}
          {l?.voltear && <span className="dlgr-chip">↺ voltea</span>}
          {l?.accion && <span className="dlgr-chip dlgr-chip--tenue">{ACCIONES[l.accion] || l.accion}</span>}
          {l?.toma && <span className="dlgr-chip dlgr-chip--tenue">cámara: {l.toma}</span>}
          {l?.muestra && <span className="dlgr-chip dlgr-chip--tenue">en pantalla: {l.muestra}</span>}
          {runasFaltan.length > 0 && <span className="dlgr-chip dlgr-chip--alerta" data-tip="El alien habla en runas y estas letras no tienen runa">Sin runa: {runasFaltan.join(' ')}</span>}
        </div>

        {(comentario || comentando) && (
          <div className="dlgr-nota dlgr-nota--linea">
            {comentando ? (
              <>
                <textarea
                  ref={ref}
                  className="dlgr-nota__texto"
                  value={borradorCom}
                  onChange={(e) => setBorradorCom(e.target.value)}
                  onKeyDown={teclas(guardarComentario, () => setEditando(null))}
                  onBlur={guardarComentario}
                  placeholder="¿Qué le cambiarías? Por ejemplo: más corta, más enojada, que mencione la tienda…"
                  rows={2}
                />
              </>
            ) : (
              <button type="button" className="dlgr-nota__leer" onClick={() => setEditando({ id: item.id, modo: 'comentario' })}>{comentario}</button>
            )}
          </div>
        )}
      </div>
    </div>
  )
})

// ---------------------------------------------------------------- notas de dirección

function Nota({ valor, onCambio, titulo, placeholder, grande = false }) {
  const [abierta, setAbierta] = useState(false)
  const [borrador, setBorrador] = useState(valor || '')
  useEffect(() => { if (!abierta) setBorrador(valor || '') }, [valor, abierta])
  if (!abierta && !valor) {
    return (
      <button type="button" className={`dlgr-nota-boton${grande ? ' dlgr-nota-boton--grande' : ''}`} onClick={() => setAbierta(true)}>
        <IconoTinta nombre="globo" tam={24} /> {titulo}
      </button>
    )
  }
  const guardar = () => { onCambio(borrador.trim()); setAbierta(false) }
  return (
    <div className={`dlgr-nota${grande ? ' dlgr-nota--grande' : ''}`}>
      <span className="dlgr-nota__titulo">{titulo}</span>
      {abierta ? (
        <textarea
          autoFocus
          className="dlgr-nota__texto"
          value={borrador}
          onChange={(e) => setBorrador(e.target.value)}
          onBlur={guardar}
          onKeyDown={(e) => { if (e.key === 'Escape') { setBorrador(valor || ''); setAbierta(false) } }}
          placeholder={placeholder}
          rows={grande ? 4 : 3}
        />
      ) : (
        <button type="button" className="dlgr-nota__leer" onClick={() => setAbierta(true)}>{valor}</button>
      )}
    </div>
  )
}

// ---------------------------------------------------------------- un grupo

function lineaVisible(it, rev, busca, ver) {
  const { l, n } = it
  const texto = n ? n.texto : (rev.lineas[l.id]?.nuevo ?? l.t)
  if (busca && !normalizar(texto).includes(busca) && !(l && normalizar(l.t).includes(busca))) return false
  if (ver === 'cambios' && !n && !rev.lineas[l.id]) return false
  if (ver === 'propuestas' && !pideRevision(n || rev.lineas[l.id])) return false
  return true
}

const Grupo = memo(function Grupo({ g, rev, busca, ver, editando, setEditando, acciones, orden }) {
  const bloques = useMemo(() => [
    ...g.bloques,
    ...rev.bloquesNuevos.filter((b) => b.grupoId === g.id).map((b) => ({ id: b.id, titulo: b.titulo, lineas: [], esNuevo: true })),
  ], [g, rev.bloquesNuevos])
  const comentario = rev.grupos[g.id]?.comentario
  const filtrando = Boolean(busca) || ver !== 'todo'
  const conItems = bloques.map((b) => {
    const items = itemsDe(b.lineas, b.id, rev)
    return { b, items, visibles: filtrando ? items.filter((it) => lineaVisible(it, rev, busca, ver)) : items }
  })
  const total = conItems.reduce((s, x) => s + x.visibles.length, 0)
  if (filtrando && !total && !(ver === 'cambios' && comentario && !busca)) return null
  const cambios = conItems.reduce((s, x) => s + x.items.filter((it) => it.n || rev.lineas[it.l.id]).length, 0)
  const ladoDe = (q) => (g.quienes.indexOf(q) % 2 === 1 ? 'der' : 'izq')
  const estilo = g.estilo

  return (
    <section className={`dlgr-grupo dlgr-grupo--${estilo}`} id={`g-${g.id}`} style={{ '--orden': orden }}>
      <header className="dlgr-grupo__cabeza">
        <div className="dlgr-grupo__titulos">
          <h3 className="dlgr-grupo__titulo">{g.titulo}</h3>
          <p className="dlgr-grupo__cuando"><IconoTinta nombre="reloj" tam={20} /> {g.cuando}</p>
          {g.nota && <p className="dlgr-grupo__aviso"><IconoTinta nombre="info" tam={20} /> {g.nota}</p>}
        </div>
        {cambios > 0 && <span className="dlgr-contador">{cambios} {cambios === 1 ? 'cambio' : 'cambios'}</span>}
      </header>

      <Nota
        valor={comentario}
        onCambio={(v) => acciones.comentarGrupo(g, v)}
        titulo="Dirección para este grupo"
        placeholder="Dime cómo lo quieres y yo reescribo todo el grupo. Por ejemplo: más cortas, que suenen más preocupadas, que no repitan «humano» en cada frase…"
      />

      <div className={`dlgr-bloques${bloques.length > 1 ? ' dlgr-bloques--varios' : ''}`}>
        {conItems.map(({ b, items, visibles }) => {
          if (filtrando && !visibles.length) return null
          const ultimo = items[items.length - 1]
          return (
            <div key={b.id} className={`dlgr-bloque${b.esNuevo ? ' es-nuevo' : ''}`}>
              {b.titulo && <h4 className="dlgr-bloque__titulo">{b.titulo}</h4>}
              <div className={`dlgr-lineas dlgr-lineas--${estilo}`}>
                {visibles.map((it) => (
                  <Burbuja
                    key={it.id}
                    item={it}
                    lado={estilo === 'charla' ? ladoDe(it.l?.quien || it.n?.quien) : 'izq'}
                    estilo={estilo}
                    quienes={g.quienes}
                    eventos={g.eventos}
                    rev={rev}
                    busca={busca}
                    editando={editando}
                    setEditando={setEditando}
                    acciones={acciones.para(g, b)}
                  />
                ))}
              </div>
              {!filtrando && (
                <button type="button" className="dlgr-agregar" onClick={() => acciones.para(g, b).agregar(ultimo?.id || null, ultimo?.l?.quien || ultimo?.n?.quien || g.quienes[0])}>
                  <IconoTinta nombre="mas" tam={22} /> {estilo === 'charla' ? 'Agregar renglón' : 'Agregar frase'}
                </button>
              )}
            </div>
          )
        })}
      </div>

      {g.nuevoBloque && !filtrando && (
        <button type="button" className="dlgr-agregar dlgr-agregar--bloque" onClick={() => acciones.nuevoBloque(g)}>
          <IconoTinta nombre="mas" tam={24} /> {g.personaje === 'juntos' ? 'Nueva escena' : 'Nueva conversación'}
        </button>
      )}
    </section>
  )
})

// ---------------------------------------------------------------- cabecera del personaje

function Cabecera({ p, rev, acciones }) {
  const orilla = useTituloOrilla(p.titulo)
  const llegada = useGlitchRunas(true, { sonido: false, sostieneMs: 1e9 })
  const { disparar } = llegada
  useEffect(() => { const id = setTimeout(disparar, 650); return () => clearTimeout(id) }, [disparar])
  const fase = llegada.fase
  const enRunas = !fase?.letras
  const lineas = p.grupos.reduce((s, g) => s + g.bloques.reduce((t, b) => t + b.lineas.filter((l) => !l.evento).length, 0), 0)
  const quien = p.id === 'juntos' ? null : p.id
  return (
    <header className="dlgr-cabeza" style={{ '--color': PERSONAS[quien]?.color || 'var(--amarillo)' }}>
      <div className="dlgr-cabeza__titulo">
        <h1
          className={`dlgr-display ${orilla ? 'titulo-orilla' : ''}${enRunas ? ' display-title--runas' : ''}${fase?.tiembla ? ' glitch-runas' : ''}`}
          style={orilla || undefined}
          aria-label={p.titulo}
        >
          <span aria-hidden>{textoGlitch(p.titulo, fase)}</span>
        </h1>
      </div>
      <div className="dlgr-cabeza__fila">
        <div className="dlgr-cabeza__retratos">
          {quien ? <Retrato quien={quien} tam={132} className="dlgr-flota" /> : p.quienes.map((q, i) => <Retrato key={q} quien={q} tam={96} className="dlgr-flota" style={{ '--i': i }} />)}
        </div>
        <div className="dlgr-cabeza__voz">
          <p>{p.voz}</p>
          <p className="dlgr-cabeza__cuenta">{lineas} frases en {p.grupos.length} situaciones</p>
        </div>
      </div>
      <Nota
        grande
        valor={rev.personajes[p.id]?.comentario}
        onCambio={(v) => acciones.comentarPersonaje(p, v)}
        titulo={`Dirección general para ${p.titulo}`}
        placeholder={`Lo que quieras cambiar de ${p.titulo} en todos sus diálogos: su tono, palabras que no diría, chistes que ya cansan, algo que tiene que saber…`}
      />
      <nav className="dlgr-indice" aria-label="Situaciones">
        {p.grupos.map((g) => (
          <a key={g.id} href={`#g-${g.id}`} onClick={(e) => { e.preventDefault(); document.getElementById(`g-${g.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }) }}>{g.titulo}</a>
        ))}
      </nav>
    </header>
  )
}

// ---------------------------------------------------------------- resumen

function cuentaCambios(p, rev) {
  let n = rev.personajes[p.id]?.comentario ? 1 : 0
  for (const g of p.grupos) {
    if (rev.grupos[g.id]?.comentario) n++
    for (const b of g.bloques) for (const l of b.lineas) if (rev.lineas[l.id]) n++
    n += rev.nuevas.filter((x) => x.grupoId === g.id).length
  }
  return n
}

function cuentaPropuestas(p, rev) {
  const vistos = new Set()
  let n = 0
  for (const g of p.grupos) {
    for (const b of g.bloques) for (const l of b.lineas) if (!vistos.has(l.id) && pideRevision(rev.lineas[l.id])) { vistos.add(l.id); n++ }
    n += rev.nuevas.filter((x) => x.grupoId === g.id && pideRevision(x)).length
  }
  return n
}

function textoResumen(cat, rev) {
  const out = ['# Revisión de diálogos', '']
  const vistos = new Set()
  if (rev.general) out.push(`Dirección general: ${rev.general}`, '')
  for (const p of cat) {
    const partes = []
    if (rev.personajes[p.id]?.comentario) partes.push(`Dirección para ${p.titulo}: ${rev.personajes[p.id].comentario}`)
    for (const g of p.grupos) {
      const lin = []
      if (rev.grupos[g.id]?.comentario) lin.push(`- Dirección del grupo: ${rev.grupos[g.id].comentario}`)
      for (const b of g.bloques) {
        for (const l of b.lineas) {
          const c = rev.lineas[l.id]
          if (!c || vistos.has(l.id)) continue
          vistos.add(l.id)
          const quien = PERSONAS[l.quien]?.nombre || l.quien
          const de = esPropuesta(c) ? ' [propuesta de Claude]' : ''
          if (c.borrar) lin.push(`- Quitar (${quien})${de}: «${l.t}»`)
          else if (c.nuevo != null) lin.push(`- Cambiar (${quien})${de}: «${l.t}» → «${c.nuevo}»`)
          if (c.cara) lin.push(`- Cara: «${c.nuevo ?? l.t}» → ${c.cara}`)
          if (c.comentario) lin.push(`- Comentario en «${c.nuevo ?? l.t}»: ${c.comentario}`)
        }
      }
      for (const n of rev.nuevas.filter((x) => x.grupoId === g.id)) {
        const quien = PERSONAS[n.quien]?.nombre || n.quien
        const donde = n.despuesDeTexto ? ` después de «${n.despuesDeTexto}»` : n.bloque ? ` en «${n.bloque}»` : ''
        lin.push(n.evento ? `- Agregar un ${n.evento}${donde}` : `- Agregar (${quien})${donde}: «${n.texto}»${n.comentario ? ` (comentario: ${n.comentario})` : ''}`)
      }
      if (lin.length) partes.push(`### ${g.titulo}`, ...lin)
    }
    if (partes.length) out.push(`## ${p.titulo}`, ...partes, '')
  }
  return out.join('\n')
}

function Resumen({ cat, rev, abierto, cerrar, acciones, irA }) {
  const [copiado, setCopiado] = useState(false)
  const items = []
  const vistos = new Set()
  for (const p of cat) {
    for (const g of p.grupos) {
      for (const b of g.bloques) {
        for (const l of b.lineas) {
          const c = rev.lineas[l.id]
          if (!c || vistos.has(l.id)) continue
          vistos.add(l.id)
          items.push({ id: l.id, p, g, tipo: esPropuesta(c) ? 'propuesta' : c.borrar ? 'quitada' : c.nuevo != null || c.cara ? 'editada' : 'comentada', antes: l.t, despues: c.nuevo, comentario: c.comentario, notaClaude: c.notaClaude, quien: l.quien })
        }
      }
      for (const n of rev.nuevas.filter((x) => x.grupoId === g.id)) items.push({ id: n.id, p, g, tipo: esPropuesta(n) ? 'propuesta' : 'nueva', despues: n.evento ? `(${n.evento})` : n.texto, comentario: n.comentario, notaClaude: n.notaClaude, quien: n.quien })
      if (rev.grupos[g.id]?.comentario) items.push({ id: `g-${g.id}`, p, g, tipo: 'grupo', comentario: rev.grupos[g.id].comentario })
    }
  }
  const copiar = async () => {
    try { await navigator.clipboard.writeText(textoResumen(cat, rev)); setCopiado(true); setTimeout(() => setCopiado(false), 1800) } catch { }
  }
  return (
    <aside className={`dlgr-resumen${abierto ? ' es-abierto' : ''}`} aria-hidden={!abierto} inert={!abierto || undefined}>
      <div className="dlgr-resumen__cabeza">
        <h2>Tus cambios</h2>
        <button type="button" className="burbuja-vidrio dlgr-cerrar" aria-label="Cerrar" onClick={cerrar}><IconoTinta nombre="cerrar" tam={26} /></button>
      </div>
      <Nota
        grande
        valor={rev.general}
        onCambio={acciones.comentarGeneral}
        titulo="Dirección para todos los diálogos"
        placeholder="Lo que aplique a todos: el tono del sitio, palabras prohibidas, cosas que ya no existen, chistes que se repiten entre personajes…"
      />
      <div className="dlgr-resumen__lista">
        {!items.length && <p className="dlgr-resumen__vacio">Todavía no cambias nada. Pica cualquier globo para editarlo.</p>}
        {items.map((it) => (
          <button key={it.id} type="button" className={`dlgr-resumen__item dlgr-resumen__item--${it.tipo}`} onClick={() => irA(it.p.id, it.g.id, it.id)}>
            <span className="dlgr-resumen__donde">{it.p.titulo} · {it.g.titulo}</span>
            {it.tipo === 'grupo' && <span className="dlgr-resumen__com">Dirección: {it.comentario}</span>}
            {it.antes && <s className="dlgr-resumen__antes">{it.antes}</s>}
            {it.despues != null && <span className="dlgr-resumen__despues">{it.despues}</span>}
            {it.tipo === 'quitada' && <span className="dlgr-resumen__tag">Quitar</span>}
            {it.tipo !== 'grupo' && it.comentario && <span className="dlgr-resumen__com">💬 {it.comentario}</span>}
            {it.tipo === 'propuesta' && <span className="dlgr-resumen__tag dlgr-resumen__tag--propuesta">Propuesta de Claude</span>}
            {it.notaClaude && <span className="dlgr-resumen__com dlgr-resumen__com--claude">Claude: {it.notaClaude}</span>}
          </button>
        ))}
      </div>
      <div className="dlgr-resumen__pie">
        <p>Se guarda solo en <code>dialogos-revision.json</code>. Cuando termines, dime en el chat <strong>«aplica la revisión de diálogos»</strong> y lo paso al código y lo traduzco al inglés.</p>
        <div className="dlgr-resumen__botones">
          <button type="button" className="shop-btn shop-btn--primary" onClick={copiar}>{copiado ? '¡Copiado!' : 'Copiar como texto'}</button>
          <button type="button" className="shop-btn shop-btn--ghost" onClick={acciones.descartarTodo} disabled={!items.length && !rev.general}>Descartar todo</button>
        </div>
      </div>
    </aside>
  )
}

// ---------------------------------------------------------------- la página

export default function RevisionDialogos() {
  const cat = useMemo(() => armarCatalogo(), [])
  const idx = useMemo(() => indexar(cat), [cat])
  const [rev, setRev] = useState(vacia)
  const [cargado, setCargado] = useState(false)
  const [estado, setEstado] = useState('')
  const [sel, setSel] = useState(() => {
    const h = location.hash.slice(1)
    return cat.some((p) => p.id === h) ? h : cat[0].id
  })
  const [busqueda, setBusqueda] = useState('')
  const [ver, setVer] = useState('todo')
  const [editando, setEditando] = useState(null)
  const [resumen, setResumen] = useState(false)
  const sucios = useRef(0)
  const guardadoRef = useRef(null)
  const mainRef = useRef(null)
  const busca = normalizar(busqueda.trim())

  // Lo guardado manda: si el servidor contesta, su archivo (aunque venga vacío, por ejemplo después de que
  // Claude aplicó la revisión); el respaldo del navegador solo si no hay servidor.
  const leer = useCallback(async () => {
    try {
      const r = await fetch(URL_REV, { cache: 'no-store' })
      if (!r.ok) throw new Error(String(r.status))
      return { ...vacia(), ...(await r.json()) }
    } catch {
      try { return { ...vacia(), ...JSON.parse(localStorage.getItem(LLAVE_LOCAL) || '{}') } } catch { return vacia() }
    }
  }, [])

  useEffect(() => {
    leer().then((d) => { setRev(d); guardadoRef.current = d.actualizado || null; setCargado(true) })
  }, [leer])

  // Si el archivo cambió por fuera (Claude aplicó la revisión o escribió propuestas), se recarga: al regresar a
  // la pestaña y cada pocos segundos mientras se ve, siempre que no haya algo propio sin guardar.
  useEffect(() => {
    const revisar = () => {
      if (document.visibilityState !== 'visible' || sucios.current) return
      leer().then((d) => {
        if (sucios.current || (d.actualizado || null) === guardadoRef.current) return
        setRev(d)
        guardadoRef.current = d.actualizado || null
      })
    }
    const id = setInterval(revisar, 2500)
    window.addEventListener('focus', revisar)
    document.addEventListener('visibilitychange', revisar)
    return () => { clearInterval(id); window.removeEventListener('focus', revisar); document.removeEventListener('visibilitychange', revisar) }
  }, [leer])

  const cambiar = useCallback((fn) => { sucios.current++; setRev((r) => fn(r)) }, [])

  useEffect(() => {
    if (!cargado || !sucios.current) return undefined
    const datos = { ...rev, actualizado: new Date().toISOString() }
    try { localStorage.setItem(LLAVE_LOCAL, JSON.stringify(datos)) } catch { }
    setEstado('guardando')
    const id = setTimeout(() => {
      fetch(URL_REV, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(datos) })
        .then((r) => {
          if (!r.ok) throw new Error()
          guardadoRef.current = datos.actualizado
          sucios.current = 0
          setEstado('guardado')
        })
        .catch(() => setEstado('error'))
    }, 450)
    return () => clearTimeout(id)
  }, [rev, cargado])

  useEffect(() => { history.replaceState(null, '', `#${sel}`) }, [sel])

  const acciones = useMemo(() => {
    const base = {
      comentarGrupo: (g, v) => cambiar((r) => {
        const grupos = { ...r.grupos }
        if (v) grupos[g.id] = { personaje: idx.personajes.get(g.personaje).titulo, grupo: g.titulo, comentario: v }
        else delete grupos[g.id]
        return { ...r, grupos }
      }),
      comentarPersonaje: (p, v) => cambiar((r) => {
        const personajes = { ...r.personajes }
        if (v) personajes[p.id] = { nombre: p.titulo, comentario: v }
        else delete personajes[p.id]
        return { ...r, personajes }
      }),
      comentarGeneral: (v) => cambiar((r) => ({ ...r, general: v })),
      descartarTodo: () => { if (window.confirm('¿Descartar todos tus cambios y comentarios?')) cambiar(() => vacia()) },
      nuevoBloque: (g) => {
        const bloqueId = `${g.id}/${nuevoId('b')}`
        const titulo = g.personaje === 'juntos' ? 'Escena nueva' : 'Conversación nueva'
        let nuevaId = null
        cambiar((r) => {
          const r2 = { ...r, bloquesNuevos: [...r.bloquesNuevos, { id: bloqueId, grupoId: g.id, titulo }] }
          const [r3, id] = agregarNueva(r2, { grupoId: g.id, bloqueId, bloqueTitulo: titulo, despuesDe: null, quien: g.quienes[0] }, idx)
          nuevaId = id
          return r3
        })
        setTimeout(() => nuevaId && setEditando({ id: nuevaId, modo: 'texto' }), 0)
      },
    }
    const cache = new Map()
    base.para = (g, b) => {
      const k = b.id
      if (cache.has(k)) return cache.get(k)
      const a = {
        cambiarLinea: (l, c) => cambiar((r) => cambiarLinea(r, l, c, idx)),
        cambiarNueva: (id, c) => cambiar((r) => cambiarNueva(r, id, c)),
        quitarNueva: (id) => cambiar((r) => quitarNueva(r, id)),
        agregar: (despuesDe, quien) => {
          let nuevaId = null
          cambiar((r) => {
            const [r2, id] = agregarNueva(r, { grupoId: g.id, bloqueId: b.id, bloqueTitulo: b.titulo, despuesDe, quien }, idx)
            nuevaId = id
            return r2
          })
          setTimeout(() => nuevaId && setEditando({ id: nuevaId, modo: 'texto' }), 0)
        },
        agregarEvento: (despuesDe, evento) => cambiar((r) => agregarNueva(r, { grupoId: g.id, bloqueId: b.id, bloqueTitulo: b.titulo, despuesDe, quien: 'madre', evento }, idx)[0]),
      }
      cache.set(k, a)
      return a
    }
    return base
  }, [cambiar, idx])

  const p = cat.find((x) => x.id === sel) || cat[0]
  const coincidencias = useMemo(() => {
    if (!busca) return null
    const out = {}
    for (const per of cat) {
      let n = 0
      for (const g of per.grupos) for (const b of g.bloques) for (const l of b.lineas) if (normalizar(rev.lineas[l.id]?.nuevo ?? l.t).includes(busca)) n++
      out[per.id] = n
    }
    return out
  }, [busca, cat, rev.lineas])

  const irA = (pid, gid, lid) => {
    setResumen(false)
    setVer('todo')
    setBusqueda('')
    setSel(pid)
    setTimeout(() => {
      const el = document.querySelector(`[data-linea="${CSS.escape(lid)}"]`) || document.getElementById(`g-${gid}`)
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' })
      el?.classList.add('es-señalada')
      setTimeout(() => el?.classList.remove('es-señalada'), 1600)
    }, 80)
  }

  const totalCambios = Object.keys(rev.lineas).length + rev.nuevas.length + Object.keys(rev.grupos).length
    + Object.keys(rev.personajes).length + (rev.general ? 1 : 0)
  const totalPropuestas = Object.values(rev.lineas).filter(pideRevision).length + rev.nuevas.filter(pideRevision).length

  return (
    <div className="dlgr">
      <aside className="dlgr-lado">
        <div className="dlgr-marca">
          <span className="dlgr-marca__titulo">Diálogos</span>
          <span className="dlgr-marca__sub">Revisión en español</span>
        </div>
        <nav className="dlgr-personajes" aria-label="Personajes">
          {cat.map((per) => {
            const n = cuentaCambios(per, rev)
            const pendientes = cuentaPropuestas(per, rev)
            const quien = per.id === 'juntos' ? null : per.id
            return (
              <button
                key={per.id}
                type="button"
                className={`dlgr-personaje${per.id === sel ? ' es-elegido' : ''}`}
                style={{ '--color': PERSONAS[quien]?.color || 'var(--amarillo)' }}
                onClick={() => { setSel(per.id); setEditando(null); mainRef.current?.scrollTo({ top: 0 }) }}
                aria-current={per.id === sel ? 'page' : undefined}
              >
                <span className="dlgr-personaje__retratos">
                  {quien ? <Retrato quien={quien} tam={52} /> : ['argus', 'madre'].map((q) => <Retrato key={q} quien={q} tam={40} />)}
                </span>
                <span className="dlgr-personaje__nombre">{per.titulo}</span>
                {coincidencias && <span className="dlgr-personaje__busca">{coincidencias[per.id]}</span>}
                {n > 0 && <span className="dlgr-personaje__cambios">{n}</span>}
                {pendientes > 0 && <span className="dlgr-personaje__propuestas" data-tip="Propuestas y notas de Claude por revisar">{pendientes}</span>}
              </button>
            )
          })}
        </nav>
        <div className="dlgr-lado__pie">
          <button type="button" className="shop-btn shop-btn--primary dlgr-ver-cambios" onClick={() => setResumen(true)}>
            Tus cambios {totalCambios > 0 && <span className="dlgr-ver-cambios__n">{totalCambios}</span>}
          </button>
          <p className={`dlgr-estado dlgr-estado--${estado || 'nada'}`}>
            {estado === 'guardando' ? 'Guardando…' : estado === 'guardado' ? 'Guardado en dialogos-revision.json' : estado === 'error' ? 'No se pudo guardar en el archivo (quedó en el navegador)' : 'Todo lo que cambies se guarda solo'}
          </p>
        </div>
      </aside>

      <main className="dlgr-main" ref={mainRef}>
        <div className="dlgr-barra">
          <label className="dlgr-buscar">
            <IconoTinta nombre="lupa" tam={24} />
            <input type="search" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} placeholder="Buscar una frase o palabra…" aria-label="Buscar" />
          </label>
          <div className="dlgr-filtro" role="group" aria-label="Qué ver">
            <button type="button" className="shop-chip" aria-pressed={ver === 'todo'} onClick={() => setVer('todo')}>Todo</button>
            <button type="button" className="shop-chip" aria-pressed={ver === 'cambios'} onClick={() => setVer('cambios')}>Solo cambios</button>
            {totalPropuestas > 0 && (
              <button type="button" className="shop-chip dlgr-chip-propuestas" aria-pressed={ver === 'propuestas'} onClick={() => setVer('propuestas')}>Propuestas de Claude <span>{totalPropuestas}</span></button>
            )}
          </div>
        </div>

        <div className="dlgr-contenido" key={p.id}>
          <Cabecera p={p} rev={rev} acciones={acciones} />
          {p.grupos.map((g, i) => (
            <Grupo key={g.id} g={g} rev={rev} busca={busca} ver={ver} editando={editando} setEditando={setEditando} acciones={acciones} orden={i} />
          ))}
          {((busca && !coincidencias?.[p.id] && !rev.nuevas.some((x) => x.grupoId.startsWith(`${p.id}/`) && normalizar(x.texto).includes(busca)))
            || (ver === 'cambios' && !busca && !cuentaCambios(p, rev))
            || (ver === 'propuestas' && !busca && !cuentaPropuestas(p, rev))) && (
            <p className="dlgr-sin-nada">{busca ? `Nada con «${busqueda.trim()}» en ${p.titulo}.` : ver === 'propuestas' ? `No tengo propuestas pendientes para ${p.titulo}.` : `Todavía no cambias nada de ${p.titulo}.`}</p>
          )}
        </div>
      </main>

      <Resumen cat={cat} rev={rev} abierto={resumen} cerrar={() => setResumen(false)} acciones={acciones} irA={irA} />
      {resumen && <div className="dlgr-velo" onClick={() => setResumen(false)} />}
    </div>
  )
}
