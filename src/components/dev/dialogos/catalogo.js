// Todos los diálogos del sitio en español, leídos en vivo de los módulos que usa el juego, para la
// página de revisión (dialogos.html, solo en desarrollo). Cada renglón trae de dónde sale (`archivo`,
// `ruta`) para que Claude aplique lo que Oscar edite. Si un texto cambia en el código, aquí cambia solo;
// lo que hay que tocar aquí es cuando se agrega un módulo o una lista nueva de diálogos.

import { dialogoMadre } from '../../../lib/dialogoMadre.js'
import { dialogoArgus } from '../../../lib/dialogoArgus.js'
import { escenasArgusMadre } from '../../../lib/escenasArgusMadre.js'
import { DIALOGO_ALIEN } from '../../../lib/dialogoAlien.js'
import { GUION_RENDERBOX } from '../../../lib/dialogoRenderbox.js'
import { GUION_FINAL } from '../../../lib/cinematicaOfrenda.js'
import { lineasMadre } from '../../../lib/vozMadre.js'
import { resources } from '../../../i18n/LanguageContext.jsx'
import fuenteEscenas from '../../../lib/escenasArgusMadre.js?raw'
import fuenteTelefono from '../../mobile/MobileScrollHome.jsx?raw'

import retratoMadre from './retratos/madre.png'
import retratoArgus from './retratos/argus.png'
import retratoSkulley from './retratos/skulley.png'
import retratoAlien from './retratos/alien.png'

export const F = {
  madre: 'src/lib/dialogoMadre.js',
  argus: 'src/lib/dialogoArgus.js',
  escenas: 'src/lib/escenasArgusMadre.js',
  alien: 'src/lib/dialogoAlien.js',
  renderbox: 'src/lib/dialogoRenderbox.js',
  final: 'src/lib/cinematicaOfrenda.js',
  voz: 'src/lib/vozMadre.js',
  i18n: 'src/i18n/LanguageContext.jsx',
  telefono: 'src/components/mobile/MobileScrollHome.jsx',
}

export const PERSONAS = {
  madre: { nombre: 'M.A.D.R.E.', color: '#2fe6ff', retrato: retratoMadre, caras: ['normal', 'feliz', 'enojada', 'confundida', 'triste'] },
  argus: { nombre: 'Argus', color: '#ff5c93', retrato: retratoArgus, caras: ['neutral', 'feliz', 'carcajada', 'sorpresa', 'furia', 'aburrido', 'sospecha', 'apretados', 'encoge'] },
  skulley: { nombre: 'Skulley', color: '#ff3b2f', retrato: retratoSkulley, caras: [] },
  alien: { nombre: 'El alien', color: '#5cf0a8', retrato: retratoAlien, caras: [] },
}

export const CARAS = {
  normal: '😐', neutral: '😐', feliz: '😊', enojada: '😠', confundida: '😕', triste: '😢',
  carcajada: '😂', sorpresa: '😮', furia: '🤬', aburrido: '😑', sospecha: '🤨', apretados: '😬', encoge: '🤷',
}

export const VARIABLES = {
  seg: 'segundos reales',
  titulo: 'nombre del proyecto',
  n: 'cuántos proyectos viste',
  cosa: 'la cosa que guarda',
}

// ---------------------------------------------------------------- piezas

function linea(archivo, ruta, quien, x, extra = {}) {
  const o = typeof x === 'string' ? { t: x } : (x || {})
  const evento = o.rayo ? 'rayo' : o.castigo ? 'castigo' : o.pausa != null ? 'pausa' : null
  return {
    id: `${archivo}#${ruta}`,
    archivo,
    ruta,
    quien: o.quien || quien,
    t: evento ? '' : String(o.t ?? ''),
    evento,
    pausa: o.pausa,
    cara: o.cara,
    accion: o.accion,
    toma: o.toma,
    voltear: o.voltear,
    muestra: o.muestra,
    ...extra,
  }
}
const lista = (archivo, ruta, quien, arr, extra) => (arr || []).map((x, i) => linea(archivo, `${ruta}[${i}]`, quien, x, extra))
const bloque = (id, titulo, lineas, extra = {}) => ({ id, titulo, lineas, ...extra })
const grupo = (id, titulo, cuando, estilo, bloques, extra = {}) => ({ id, titulo, cuando, estilo, bloques, ...extra })

function hash(s) {
  let h = 5381
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0
  return (h >>> 0).toString(36)
}

// ---------------------------------------------------------------- M.A.D.R.E.

const TIPOS = {
  personajes3d: 'Personajes 3D',
  ilustracion: 'Ilustración',
  juguetes: 'Juguetes',
  juego: 'Juegos',
  coleccion3d: 'Colección 3D',
  estudio: 'Estudio (Heritage)',
  generico: 'Cualquier otro proyecto',
}
const OBJETOS = { ipad: 'iPad', leica: 'Cámara', teclado: 'Teclado', album: 'Álbum', cerillos: 'Cerillos', almohada: 'Almohada' }

function gruposMadre() {
  const M = dialogoMadre('es')
  const A = F.madre
  const i18n = resources.es
  const saludos = (clave) => M[clave].map((s, i) => bloque(String(i), `Saludo ${i + 1}`, lista(A, `ES.${clave}[${i}]`, 'madre', s)))
  return [
    grupo('bienvenida', 'Bienvenida', 'La primera vez que alguien entra a la experiencia completa, en cuanto aterriza Skulley. Al cerrarla salen los controles.', 'charla',
      [bloque('0', null, lista(A, 'ES.bienvenida', 'madre', M.bienvenida))]),
    grupo('saludo', 'Primer saludo', 'La primera vez que la picas en la pestaña.', 'charla',
      [bloque('0', null, lista(A, 'ES.saludo', 'madre', M.saludo))]),
    grupo('otraVez', 'Saludos de las siguientes veces', 'Cuando la vuelves a picar; saca uno distinto cada vez.', 'charla', saludos('otraVez'), { nuevoBloque: true }),
    grupo('seguido', 'Si le hablas recién despedido', 'La picas otra vez justo después de decirle adiós.', 'charla', saludos('seguido'), { nuevoBloque: true }),
    grupo('vuelta', 'De regreso de una sección', 'La picas al volver de un portal.', 'charla', saludos('vuelta'), { nuevoBloque: true }),
    grupo('regano', 'Te regaña', 'La dejaste hablando sola hace poco (la cortaste con Esc o te fuiste sin despedirte).', 'charla', saludos('regano'), { nuevoBloque: true }),
    grupo('perdon', 'Te perdona', 'La primera charla después de que no te quiso hablar.', 'charla', saludos('perdon'), { nuevoBloque: true }),
    grupo('preguntas', 'Preguntas del menú', 'Lo que dice al abrir su menú de preguntas.', 'frases', [
      bloque('abre', 'Al abrir el menú', lista(A, 'ES.preguntas', 'madre', M.preguntas)),
      bloque('otra', 'Al volver al menú', lista(A, 'ES.preguntasOtra', 'madre', M.preguntasOtra)),
      bloque('no', 'Después de decirle que no a un proyecto', lista(A, 'ES.preguntasNo', 'madre', M.preguntasNo)),
    ]),
    ...M.temas.map((tema, i) => grupo(`tema-${tema.id}`, tema.label, 'Una opción de su menú. Tiene dos versiones con los mismos hechos: si preguntas otra vez, sale la otra.', 'charla', [
      bloque('opcion', 'Botón del menú', [linea(A, `ES.temas[${i}].label`, 'madre', tema.label, { tipo: 'opcion' })]),
      ...tema.variantes.map((v, j) => bloque(`v${j}`, `Versión ${j + 1}`, lista(A, `ES.temas[${i}].variantes[${j}]`, 'madre', v))),
    ], { nuevoBloque: true })),
    grupo('adios', 'Adiós', 'Cuando te despides desde su menú: dice una al azar.', 'frases', [
      bloque('opcion', 'Botón del menú', [linea(A, 'ES.adios.label', 'madre', M.adios.label, { tipo: 'opcion' })]),
      bloque('lineas', 'Lo que te dice', lista(A, 'ES.adios.lineas', 'madre', M.adios.lineas)),
    ]),
    grupo('proyectos', 'Proyectos que recomienda', 'De vez en cuando, en su globo, te dice qué es un proyecto de Trabajo (el gancho) y si quieres verlo. Si la picas, en su charla de cine te dice lo que opina (el resto) y te pregunta si lo quieres ver.', 'frases', [
      ...Object.entries(M.proyectos).map(([slug, p]) => bloque(`p-${slug}`, p.titulo, [
        ...(p.gancho ? [linea(A, `ES.proyectos['${slug}'].gancho`, 'madre', p.gancho, { etiqueta: `${TIPOS[p.tipo] || p.tipo} · en su globo` })] : []),
        linea(A, `ES.proyectos['${slug}'].t`, 'madre', p.t, { etiqueta: p.gancho ? 'al picarla, en su charla' : TIPOS[p.tipo] || p.tipo }),
      ])),
      bloque('generico', 'Un proyecto nuevo sin texto todavía', [linea(A, 'ES.proyectoGenerico', 'madre', M.proyectoGenerico)]),
      bloque('pista', 'Después de recomendarlo', lista(A, 'ES.pistaProyecto', 'madre', M.pistaProyecto)),
      bloque('llevar', 'Al picarla: te pregunta si lo quieres ver', lista(A, 'ES.llevar', 'madre', M.llevar)),
      bloque('fuera', 'Si el proyecto es un sitio aparte (Heritage, The Ethereans)', [
        ...lista(A, 'ES.pistaFuera', 'madre', M.pistaFuera, { etiqueta: 'pista' }),
        ...lista(A, 'ES.llevarFuera', 'madre', M.llevarFuera, { etiqueta: 'pregunta' }),
        ...lista(A, 'ES.vamosFuera', 'madre', M.vamosFuera, { etiqueta: 'ya lo abrió' }),
      ]),
      bloque('opcion', 'Botón del menú', [linea(A, 'ES.contarProyectos', 'madre', M.contarProyectos, { tipo: 'opcion' })]),
    ]),
    grupo('usos', 'Al regresar de ver un proyecto', 'Cuando cierras la ficha de un proyecto que ella te enseñó, dice en su globo dónde lo usaría una marca.', 'frases', [
      ...Object.entries(M.usosProyecto).map(([slug, arr]) => bloque(`up-${slug}`, `Solo ${M.proyectos[slug]?.titulo || slug}`, lista(A, `ES.usosProyecto['${slug}']`, 'madre', arr))),
      ...Object.entries(M.usos).map(([tipo, arr]) => bloque(`u-${tipo}`, TIPOS[tipo] || tipo, lista(A, `ES.usos.${tipo}`, 'madre', arr))),
    ]),
    grupo('cosas', 'Las cosas de Skulley (la ofrenda)', 'Opción de su menú: te cuenta de los objetos de Skulley y te los va soltando de uno en uno con su pista.', 'charla', [
      bloque('opcion', 'Botón del menú', [linea(A, 'ES.cosas.label', 'madre', M.cosas.label, { tipo: 'opcion' })]),
      bloque('intro', 'La primera vez', lista(A, 'ES.cosas.intro', 'madre', M.cosas.intro)),
      ...Object.entries(M.cosas.pistas).map(([id, arr]) => bloque(`pista-${id}`, `Pista: ${OBJETOS[id] || id}`, lista(A, `ES.cosas.pistas.${id}`, 'madre', arr))),
      bloque('recuerda', 'Si le vuelves a preguntar (y luego repite la pista)', [linea(A, 'ES.cosas.recuerda', 'madre', M.cosas.recuerda)]),
      bloque('cosa', 'Cómo nombra cada cosa en {cosa}', Object.entries(M.cosas.cosa).map(([id, t]) => linea(A, `ES.cosas.cosa.${id}`, 'madre', t, { tipo: 'opcion', etiqueta: OBJETOS[id] }))),
      bloque('fin', 'Ya te dio las cuatro', lista(A, 'ES.cosas.fin', 'madre', M.cosas.fin)),
      bloque('finTodo', 'Ya tienes las seis', lista(A, 'ES.cosas.finTodo', 'madre', M.cosas.finTodo)),
    ]),
    grupo('entregas', 'Te entrega un objeto', 'En cinemática, cuando cumpliste lo que pedía la pista. Dice una de dos, por frases.', 'frases',
      Object.entries(M.entregas).map(([id, arr]) => bloque(id, OBJETOS[id] || id, lista(A, `ES.entregas.${id}`, 'madre', arr)))),
    grupo('humor', 'Su humor', 'En su globo, cuando la tratas mal.', 'frases', [
      bloque('cortada', 'La cortas a media frase', lista(A, 'ES.cortada', 'madre', M.cortada)),
      bloque('sinAdios', 'Te vas sin despedirte', lista(A, 'ES.sinAdios', 'madre', M.sinAdios)),
      bloque('rechazo', 'No te habla: la dejaste hablando sola', lista(A, 'ES.rechazo', 'madre', M.rechazo)),
      bloque('harta', 'No te habla: la picaste mucho', lista(A, 'ES.harta', 'madre', M.harta)),
      bloque('insiste', 'La sigues picando', lista(A, 'ES.insiste', 'madre', M.insiste)),
    ]),
    grupo('teVe', 'Cuando te ve', 'En su globo, sin que la piques.', 'frases', [
      bloque('veCerca', 'Pasas cerca de ella', lista(A, 'ES.veCerca', 'madre', M.veCerca)),
      bloque('regreso', 'Vuelves de una sección', lista(A, 'ES.regreso', 'madre', M.regreso)),
      bloque('portal', 'Skulley está en el portal de la tienda', [linea(A, 'ES.portal', 'madre', M.portal)]),
    ]),
    grupo('siesta', 'La siesta de Skulley', 'Skulley se queda dormido en el piso y ella le trae una cobija.', 'frases', [
      bloque('cobija', 'Al taparlo', lista(A, 'ES.cobija', 'madre', M.cobija)),
      bloque('despierta', 'Si lo despiertas', lista(A, 'ES.despierta', 'madre', M.despierta)),
    ]),
    grupo('ataque', 'Si la atacas', 'Las bolas de fuego que para su escudo (a la tercera se enoja) y la patada.', 'frases', [
      bloque('escudo', 'Le pegas a su escudo (1.ª, 2.ª y 3.ª)', lista(A, 'ES.escudo', 'madre', M.escudo)),
      bloque('patada', 'La pateas (dice una al azar)', lista(A, 'ES.patada', 'madre', M.patada)),
    ]),
    grupo('corrupta', 'La esfera corrupta', 'De vez en cuando va a ver la esfera corrupta y la comenta.', 'frases', [
      bloque('0', null, lista(A, 'ES.corrupta', 'madre', M.corrupta)),
    ]),
    grupo('juego', 'En la partida de las esferas', 'Al aceptar el trato llega junto a Argus; luego te juzga en su globo según cómo vas.', 'frases', [
      bloque('empieza', 'Al empezar (en la escena del trato, dice una al azar)', lista(A, 'ES.juego.empieza', 'madre', M.juego.empieza)),
      bloque('bien', 'Si vas bien', lista(A, 'ES.juego.bien', 'madre', M.juego.bien)),
      bloque('mal', 'Si vas mal', lista(A, 'ES.juego.mal', 'madre', M.juego.mal)),
    ]),
    grupo('trampas', 'Las trampas', 'Si arrastras una esfera con el cursor hasta un portal: avisos abajo de la pantalla.', 'frases', [
      bloque('0', null, [
        linea(F.i18n, 'es.cheat.alert2', 'madre', i18n.cheat.alert2, { etiqueta: '2.ª trampa' }),
        linea(F.i18n, 'es.cheat.alert3', 'madre', i18n.cheat.alert3, { etiqueta: '3.ª trampa: el castigo' }),
        linea(F.i18n, 'es.cheat.alertBlocked', 'madre', i18n.cheat.alertBlocked, { etiqueta: 'ya no puedes arrastrar' }),
      ]),
    ]),
    grupo('historia', 'Conocer la historia', 'Su voz en el preloader y en la primera pantalla del teléfono, con subtítulos.', 'subtitulos',
      lineasMadre('es').map((p, i) => bloque(String(i), `Párrafo ${i + 1}`, lista(F.voz, `LINEAS.es[${i}]`, 'madre', p))),
      { nota: 'Cada línea tiene su audio grabado con la voz de M.A.D.R.E.; si cambias una, hay que volver a generar su voz.' }),
    grupo('final', 'La cinemática del final', 'Al completar la ofrenda: tapa a Skulley dormido, dice su soliloquio, abre el portal de SKULLEYGLYPH y se despide.', 'charla', [
      bloque('soliloquio', 'El soliloquio', lista(F.final, 'GUION_FINAL.es.soliloquio', 'madre', GUION_FINAL.es.soliloquio)),
      bloque('despedida', 'La despedida, ya abierto el portal', lista(F.final, 'GUION_FINAL.es.despedida', 'madre', GUION_FINAL.es.despedida)),
      bloque('titulo', 'Título en pantalla', [linea(F.final, 'GUION_FINAL.es.titulo', 'madre', GUION_FINAL.es.titulo, { tipo: 'titulo' })]),
    ]),
    grupo('alien', 'Lo que dice del alien', 'En su globo, después de que el alien habla cerca de ella.', 'frases', [
      bloque('oye', 'Cuando lo oye', lista(F.alien, 'DIALOGO_ALIEN.es.madre', 'madre', DIALOGO_ALIEN.es.madre)),
      bloque('quemado', 'Cuando al alien le cae el rayo', lista(F.alien, 'DIALOGO_ALIEN.es.quemadoMadre', 'madre', DIALOGO_ALIEN.es.quemadoMadre)),
    ]),
    grupo('botones', 'Botones de su diálogo', 'Los botones del globo y del Sí / No.', 'frases', [
      bloque('0', null, ['continuar', 'saltar', 'si', 'no'].map((k) => linea(A, `ES.${k}`, 'madre', M[k], { tipo: 'opcion' }))),
    ]),
  ]
}

// ---------------------------------------------------------------- Argus

// dialogoArgus arma el guion con los números del juego y escoge variantes con una semilla: para verlas
// todas se llama con varias semillas y con cada caso (cuántos dorados quedan, táctil, lo que recuerda).
const SEMILLAS = Array.from({ length: 40 }, (_, i) => i / 40)
const BASE_ARGUS = { gold: { score: 6000, pct: 35, monthly_cap: 10, left_this_month: 7 }, silver: { score: 1500, pct: 10 }, resetsAt: '2026-12-01' }

function conFinalVisto(fn) {
  const k = 'skulley_final_ofrenda'
  let antes = null
  try { antes = localStorage.getItem(k); localStorage.setItem(k, '1') } catch { }
  try { return fn() } finally {
    try { if (antes === null) localStorage.removeItem(k); else localStorage.setItem(k, antes) } catch { }
  }
}
const argus = (extra) => conFinalVisto(() => dialogoArgus('es', { ...BASE_ARGUS, ...extra }))

function lineaArgus(clave, r, extra = {}) {
  const o = typeof r === 'string' ? { t: r } : r
  const l = linea(F.argus, clave, 'argus', o, extra)
  l.id = `${F.argus}#${clave}:${hash(l.t)}`
  // el renglón de M.A.D.R.E. en "A jugar" es una de sus `juego.empieza`: mismo id, así la edición sale en los dos lados
  if (o.quien === 'madre') {
    const i = Math.max(0, dialogoMadre('es').juego.empieza.findIndex((x) => x.t === o.t))
    l.archivo = F.madre; l.ruta = `ES.juego.empieza[${i}]`; l.id = `${F.madre}#${l.ruta}`
  }
  return l
}
function unicas(fn, clave, extra) {
  const vistas = new Set()
  const out = []
  for (const s of SEMILLAS) {
    for (const r of [].concat(fn(s) || [])) {
      if (!r || vistas.has(r.t)) continue
      vistas.add(r.t)
      out.push(lineaArgus(clave, r, extra))
    }
  }
  return out
}
// dos versiones del mismo guion (p. ej. con mouse y en táctil): los renglones iguales salen una vez
function juntar(clave, a, b, etiquetaA, etiquetaB) {
  const out = []
  a.forEach((r, i) => {
    const otro = b[i]
    if (!otro || otro.t === r.t) out.push(lineaArgus(`${clave}[${i}]`, r))
    else {
      out.push(lineaArgus(`${clave}[${i}]`, r, { etiqueta: etiquetaA }))
      out.push(lineaArgus(`${clave}[${i}]`, otro, { etiqueta: etiquetaB }))
    }
  })
  return out
}

function gruposArgus() {
  const base = argus()
  const sinConteo = argus({ gold: { ...BASE_ARGUS.gold, left_this_month: undefined } })
  const agotados = argus({ gold: { ...BASE_ARGUS.gold, left_this_month: 0 } })
  const tactil = argus({ tactil: true })
  const i18n = resources.es.zoidian
  const I = F.i18n
  const saludo = (titulo, datos, clave) => bloque(clave, titulo, unicas((s) => argus({ ...datos, semilla: s }).otraVez, `otraVez:${clave}`))
  const z = (ruta, quien, arr, extra) => lista(I, `es.zoidian.${ruta}`, quien, arr, extra)
  return [
    grupo('trato', 'El trato', 'La primera vez en la pestaña que lo picas: te explica el juego de las esferas. El último renglón cambia según cuántos dorados quedan.', 'charla', [
      bloque('0', null, [
        ...base.trato.slice(0, 5).map((r, i) => lineaArgus(`trato[${i}]`, r)),
        lineaArgus('trato[5]', base.trato[5], { etiqueta: 'si quedan dorados' }),
        lineaArgus('trato[5]', agotados.trato[5], { etiqueta: 'si ya se acabaron' }),
        lineaArgus('trato[5]', sinConteo.trato[5], { etiqueta: 'si no hay conteo' }),
      ]),
    ], { nota: 'Los números (6,000 y 1,500 puntos, 35 % y 10 %, 10 dorados al mes, cuántos quedan) salen del juego: si los cambias aquí, no cambian en el juego.' }),
    grupo('otraVez', 'Saludos de las siguientes veces', 'Cuando lo vuelves a picar: depende de lo que recuerda de ti.', 'frases', [
      saludo('Normal', {}, 'normal'),
      saludo('Le dijiste "Ahora no" la última vez', { memoria: { ultimo: 'adios' } }, 'adios'),
      saludo('Tu última partida pasó del dorado', { memoria: { ultimo: 'jugo', puntos: 7200 } }, 'oro'),
      saludo('Tu última partida pasó del plateado', { memoria: { ultimo: 'jugo', puntos: 2100 } }, 'plata'),
      saludo('Tu última partida quedó en negativo', { memoria: { ultimo: 'jugo', puntos: -40 } }, 'negativo'),
      saludo('Tu última partida fue de pocos puntos', { memoria: { ultimo: 'jugo', puntos: 380 } }, 'poco'),
      saludo('Lo dejaste hablando solo (regaño)', { humor: 'regano' }, 'regano'),
      saludo('Ya se le pasó (perdón)', { humor: 'perdon' }, 'perdon'),
    ], { nota: 'Los puntos que menciona salen de tu última partida (aquí van de ejemplo).' }),
    grupo('menu', 'Su menú', 'Las preguntas y las opciones que te da después de hablar.', 'frases', [
      bloque('pregunta', 'Pregunta', [lineaArgus('pregunta', base.pregunta, { etiqueta: 'la primera vez' }), lineaArgus('preguntaOtra', base.preguntaOtra, { etiqueta: 'al volver al menú' })]),
      bloque('opciones', 'Opciones', Object.entries(base.opciones).map(([k, t]) => lineaArgus(`opciones.${k}`, t, { tipo: 'opcion' }))),
    ]),
    grupo('como', '¿Cómo se juega?', 'Opción de su menú. Cambia si juegas con mouse o en pantalla táctil.', 'charla', [
      bloque('0', null, juntar('como', base.como, tactil.como, 'con mouse', 'en táctil')),
    ]),
    grupo('premios', '¿Qué me gano?', 'Opción de su menú: los boletos de descuento. La de la mochila sale solo después del final de la ofrenda.', 'charla', [
      bloque('0', null, juntar('premios', base.premios, agotados.premios, 'si quedan dorados', 'si ya se acabaron')),
    ]),
    grupo('jugar', '¡Trato! A jugar', 'Al aceptar: Argus festeja y llega M.A.D.R.E. a apagar los portales.', 'charla', [
      bloque('0', null, base.jugar.map((r, i) => lineaArgus(`jugar[${i}]`, r))),
    ], { quienes: ['argus', 'madre'] }),
    grupo('adios', 'Ahora no', 'Si le dices que no: dice una al azar.', 'frases', [
      bloque('0', null, unicas((s) => argus({ semilla: s }).adios, 'adios')),
    ]),
    grupo('cosas', 'Las cosas de Skulley (la ofrenda)', 'Opción de su menú: tiene dos objetos de Skulley que le robó a M.A.D.R.E.', 'charla', [
      bloque('intro', 'La primera vez', base.cosas.intro.map((r, i) => lineaArgus(`cosas.intro[${i}]`, r))),
      ...Object.entries(base.cosas.pistas).map(([id, arr]) => bloque(`pista-${id}`, `Pista: ${OBJETOS[id] || id}`, arr.map((r, i) => lineaArgus(`cosas.pistas.${id}[${i}]`, r)))),
      bloque('recuerda', 'Si le vuelves a preguntar (y luego repite la pista)', [lineaArgus('cosas.recuerda', base.cosas.recuerda)]),
      bloque('cosa', 'Cómo nombra cada cosa en {cosa}', Object.entries(base.cosas.cosa).map(([id, t]) => lineaArgus(`cosas.cosa.${id}`, t, { tipo: 'opcion', etiqueta: OBJETOS[id] }))),
      bloque('fin', 'Ya te dio las suyas', base.cosas.fin.map((r, i) => lineaArgus(`cosas.fin[${i}]`, r))),
      bloque('finTodo', 'Ya tienes las seis', base.cosas.finTodo.map((r, i) => lineaArgus(`cosas.finTodo[${i}]`, r))),
    ]),
    grupo('entregas', 'Te entrega un objeto', 'Cuando cumpliste su pista: te llama de lejos y, ya enfrente, te lo da en cinemática.', 'frases', [
      bloque('llama', 'Te llama de lejos', z('ofrenda.llama', 'argus', i18n.ofrenda.llama)),
      bloque('cerillos', 'Cerillos', z('ofrenda.cerillos', 'argus', i18n.ofrenda.cerillos)),
      bloque('almohada', 'Almohada', z('ofrenda.almohada', 'argus', i18n.ofrenda.almohada)),
    ]),
    grupo('humor', 'Su humor', 'En su globo, cuando lo tratas mal o lo picas de lejos.', 'frases', [
      bloque('cortada', 'Lo cortas a media frase', z('harto.cortada', 'argus', i18n.harto.cortada)),
      bloque('sinAdios', 'Te vas sin despedirte', z('harto.sinAdios', 'argus', i18n.harto.sinAdios)),
      bloque('cortes', 'No te habla: lo dejaste hablando solo', z('harto.cortes', 'argus', i18n.harto.cortes)),
      bloque('clics', 'No te habla: lo picaste mucho', z('harto.clics', 'argus', i18n.harto.clics)),
      bloque('insiste', 'Lo sigues picando', z('harto.insiste', 'argus', i18n.harto.insiste)),
      bloque('lejos', 'Lo picas de lejos', z('harto.lejos', 'argus', i18n.harto.lejos)),
      bloque('empujon', 'Skulley se le pega mucho (lo empuja)', z('mockPush', 'argus', i18n.mockPush)),
    ]),
    grupo('rayo', 'Cuando un rayo le pega a alguien', 'Se burla en su globo.', 'frases', [
      bloque('skulley', 'Le pegó a Skulley', z('rayo.skulley', 'argus', i18n.rayo.skulley)),
      bloque('madre', 'Le pegó a M.A.D.R.E. (el de la esfera)', z('rayo.madre', 'argus', i18n.rayo.madre)),
      bloque('madreSkulley', 'Skulley le aventó el rayo a M.A.D.R.E.', z('rayo.madreSkulley', 'argus', i18n.rayo.madreSkulley)),
      bloque('ambos', 'Les pegó a los dos', z('rayo.ambos', 'argus', i18n.rayo.ambos)),
    ]),
    grupo('juego', 'En la partida de las esferas', 'Te va gritando lo que pasa mientras juegas.', 'frases', [
      ['x3', 'Racha ×3'], ['x4', 'Racha ×4'], ['fiebre', 'Fiebre'], ['carambola', 'Carambola'], ['doblete', 'Doblete'],
      ['rompe', 'Se te cae la racha'], ['dorada', 'Sale la dorada'], ['doradaAtrapada', 'Agarras la dorada'], ['doradaFin', 'Se te va la dorada'],
      ['fuego', 'Portal en llamas'], ['tiempo', 'Se acaba el tiempo'], ['oleada', 'Caen más esferas'],
    ].map(([k, titulo]) => bloque(k, titulo, z(`juego.${k}`, 'argus', i18n.juego[k])))),
    grupo('alien', 'Lo que dice del alien', 'En su globo, después de que el alien habla cerca de él.', 'frases', [
      bloque('oye', 'Cuando lo oye', lista(F.alien, 'DIALOGO_ALIEN.es.argus', 'argus', DIALOGO_ALIEN.es.argus)),
      bloque('quemado', 'Cuando al alien le cae el rayo', lista(F.alien, 'DIALOGO_ALIEN.es.quemadoArgus', 'argus', DIALOGO_ALIEN.es.quemadoArgus)),
    ]),
  ]
}

// ---------------------------------------------------------------- Skulley

function historiaTelefono() {
  const i = fuenteTelefono.indexOf("key: 'historia'")
  const m = i >= 0 ? fuenteTelefono.slice(i).match(/body:\s*es\s*\?\s*\[([\s\S]*?)\]/) : null
  if (!m) return []
  return [...m[1].matchAll(/'((?:[^'\\]|\\.)*)'/g)].map((x) => x[1].replace(/\\'/g, "'"))
}

function gruposSkulley() {
  const P = resources.es.portrait
  const I = F.i18n
  const R = GUION_RENDERBOX.es
  return [
    grupo('picar', 'Cuando lo picas', 'Una frase por cada tres clics seguidos sobre él en la home.', 'frases', [
      bloque('0', null, lista(I, 'es.portrait.phrases', 'skulley', P.phrases)),
    ], { nota: 'La de "Se suponía que el chiste del Mcdonalds…" solo sale justo después de "Volver al Mcdonalds?".' }),
    grupo('retrato', 'Si picas su retrato', 'El retrato de arriba: cada piquete de más le saca una queja.', 'frases', [
      bloque('0', null, lista(I, 'es.portrait.eggPhrases', 'skulley', P.eggPhrases)),
    ]),
    grupo('carrito', 'El carrito de la tienda', 'Su globo junto al retrato al agregar o quitar piezas.', 'frases', [
      bloque('agrega', 'Al agregar (una por escalón: 1, 5, 10 y 15 piezas)', lista(I, 'es.portrait.cartPhrases', 'skulley', P.cartPhrases)),
      bloque('quita', 'Al quitar (en orden)', lista(I, 'es.portrait.cartSadPhrases', 'skulley', P.cartSadPhrases)),
    ]),
    grupo('avisos', 'Avisos', 'Frases sueltas en su globo.', 'frases', [
      bloque('trampa', 'La primera trampa (arrastrar una esfera)', lista(I, 'es.cheat.phrases', 'skulley', resources.es.cheat.phrases)),
      bloque('portal', 'Llega al portal escondido cerrado', [linea(I, 'es.cta.rejection', 'skulley', resources.es.cta.rejection)]),
    ]),
    grupo('renderbox', 'Junto a la Renderbox', 'Cada vez que se acerca a la Renderbox (después de la primera escena con M.A.D.R.E.) dice una suelta.', 'frases', [
      bloque('sueltas', 'Prendida', lista(F.renderbox, 'GUION.es.sueltas', 'skulley', R.sueltas)),
      bloque('apagada', 'Apagada (de una patada)', lista(F.renderbox, 'GUION.es.apagada', 'skulley', R.apagada)),
    ]),
    grupo('alien', 'Después de hablar con el alien', 'Cada plática del alien trae su propio remate (míralos en Entre ellos → Skulley y el alien); estos salen al azar solo si una plática no trae.', 'frases', [
      bloque('skulley', 'Sin la mochila (no le entiende)', lista(F.alien, 'DIALOGO_ALIEN.es.skulley', 'skulley', DIALOGO_ALIEN.es.skulley)),
      bloque('entiende', 'Con la mochila de Argus (le entiende)', lista(F.alien, 'DIALOGO_ALIEN.es.skulleyEntiende', 'skulley', DIALOGO_ALIEN.es.skulleyEntiende)),
    ]),
    grupo('despierta', 'Al despertar Poltergeist', 'Al final de la cinemática de la ofrenda, ya de pie.', 'frases', [
      bloque('0', null, [linea(F.final, 'GUION_FINAL.es.despierta', 'skulley', GUION_FINAL.es.despierta)]),
    ]),
    grupo('telefono', 'Su historia en el teléfono', 'La pantalla "Sobre mí" de la versión de teléfono: la cuenta él, en primera persona.', 'charla', [
      bloque('0', null, historiaTelefono().map((t, i) => linea(F.telefono, `buildBeats → historia.body (es)[${i}]`, 'skulley', t))),
    ]),
  ]
}

// ---------------------------------------------------------------- El alien

function gruposAlien() {
  const D = DIALOGO_ALIEN.es
  const A = F.alien
  return [
    grupo('globos', 'Sus globos en el mundo', 'Mientras pasea por el claro, el camino y la plaza. En el juego salen en runas.', 'frases', [
      bloque('0', null, lista(A, 'DIALOGO_ALIEN.es.globos', 'alien', D.globos)),
    ]),
    grupo('lejos', 'Si lo pican desde muy lejos', 'Desde media distancia, Skulley camina hasta él y se abre su charla; más lejos dice esto en su globo.', 'frases', [
      bloque('0', null, lista(A, 'DIALOGO_ALIEN.es.lejos', 'alien', D.lejos)),
    ]),
    grupo('quemado', 'Cuando le cae el rayo', 'El rayo de la esfera corrupta: ya repuesto, lo comenta.', 'frases', [
      bloque('0', null, lista(A, 'DIALOGO_ALIEN.es.quemado', 'alien', D.quemado)),
    ]),
    grupo('traductor', 'Con la mochila de Argus', 'Skulley trae puesta la mochila que traduce: la primera vez que el alien se da cuenta de que le entiende.', 'frases', [
      bloque('0', null, lista(A, 'DIALOGO_ALIEN.es.traductor', 'alien', D.traductor)),
    ]),
  ]
}

// ---------------------------------------------------------------- Entre ellos

// Los títulos de las escenas son los comentarios del código (// el aumento) antes de cada una.
function titulosEscenas() {
  const ini = fuenteEscenas.indexOf('const ES = {')
  const fin = fuenteEscenas.indexOf('const EN = {')
  const out = {}
  let cat = null
  let pendiente = null
  for (const l of fuenteEscenas.slice(ini, fin).split(/\r?\n/)) {
    const c = l.match(/^ {2}(\w+): \[\s*$/)
    if (c) { cat = c[1]; out[cat] = []; pendiente = null; continue }
    const t = l.match(/^ {4}\/\/ (.+)$/)
    if (t) { pendiente = t[1]; continue }
    if (cat && /^ {4}\[\s*$/.test(l)) { out[cat].push(pendiente); pendiente = null }
  }
  return out
}

function gruposEntreEllos() {
  const E = escenasArgusMadre('es')
  const titulos = titulosEscenas()
  const escenas = (cat) => E[cat].map((pasos, i) => {
    const primera = pasos.find((p) => p.t)?.t || ''
    const titulo = titulos[cat]?.[i] || `«${primera.length > 38 ? `${primera.slice(0, 38)}…` : primera}»`
    return bloque(String(i), titulo, lista(F.escenas, `ES.${cat}[${i}]`, 'argus', pasos))
  })
  const extra = { quienes: ['argus', 'madre'], eventos: true, nuevoBloque: true }
  return [
    grupo('ambiente', 'Argus y M.A.D.R.E.: las que salen solas', 'De vez en cuando, si Skulley anda cerca de Argus, ella vuela con él y se contestan en sus globos. Sin repetir hasta acabarlas.', 'charla', escenas('ambiente'), extra),
    grupo('venganza', 'La venganza de M.A.D.R.E.', 'Argus se burló de ella porque le cayó el rayo de la esfera corrupta: en cuanto se recupera, va y se las cobra. Siempre acaban en rayo.', 'charla', escenas('venganza'), extra),
    grupo('chamusca', 'Skulley chamuscó a Argus', 'El rayo que avienta Skulley después de comerse la esfera corrupta le cae a Argus: él reclama y ella casi siempre defiende al humano.', 'charla', escenas('chamusca'), extra),
    grupo('chamuscaAmbos', 'El rayo los quemó a los dos', 'El mismo rayo de Skulley la quemó a ella también; ya recuperada, va con Argus.', 'charla', escenas('chamuscaAmbos'), extra),
    grupo('renderbox', 'Skulley y M.A.D.R.E. en la Renderbox', 'La primera vez en la pestaña que Skulley se acerca a su Renderbox.', 'charla', [
      bloque('0', null, lista(F.renderbox, 'GUION.es.escena', 'skulley', GUION_RENDERBOX.es.escena)),
    ], { quienes: ['skulley', 'madre'] }),
    // las pláticas del alien con lo que le contesta Skulley (dialogoAlien.js: `charlas` y `remates`)
    grupo('alien', 'Skulley y el alien: cuando le hablas', 'Picas al alien de cerca: te cuenta una plática (en runas, renglón por renglón) y Skulley le contesta con el remate de esa plática. Sin la mochila no le entiende y reacciona a lo que ve; con la mochila de Argus le contesta. Si una plática no trae remate, sale uno al azar de los de Skulley.', 'charla',
      DIALOGO_ALIEN.es.charlas.map((c, i) => bloque(String(i), `Plática ${i + 1}`, [
        ...lista(F.alien, `DIALOGO_ALIEN.es.charlas[${i}]`, 'alien', c),
        ...(DIALOGO_ALIEN.es.remates?.[i] ? [
          linea(F.alien, `DIALOGO_ALIEN.es.remates[${i}].sin`, 'skulley', DIALOGO_ALIEN.es.remates[i].sin, { etiqueta: 'sin la mochila' }),
          linea(F.alien, `DIALOGO_ALIEN.es.remates[${i}].con`, 'skulley', DIALOGO_ALIEN.es.remates[i].con, { etiqueta: 'con la mochila' }),
        ] : []),
      ])), { nuevoBloque: true, quienes: ['alien', 'skulley'] }),
  ]
}

// ---------------------------------------------------------------- todo

export function armarCatalogo() {
  const personajes = [
    {
      id: 'madre', titulo: 'M.A.D.R.E.', quienes: ['madre'],
      voz: 'La superinteligencia que construyó este mausoleo digital. Maternal: te cuida, se preocupa por ti, te regaña por tu bien y sabe más que tú, pero nunca te trata como niño. Te dice "humano". Habla en singular. El chiste va en lo que hace con cara seria y con datos exactos.',
      grupos: gruposMadre(),
    },
    {
      id: 'argus', titulo: 'Argus', quienes: ['argus'],
      voz: 'Cuida la plaza y organiza el juego de las esferas. Buscavidas y de "compa": se come las esferas con sal y limón y se le sale que las manda a su casa. Habla como cualquier cuate de aquí. A M.A.D.R.E. le dice "jefa".',
      grupos: gruposArgus(),
    },
    {
      id: 'skulley', titulo: 'Skulley', quienes: ['skulley'],
      voz: 'El avatar del último diseñador de la humanidad, que murió de hambre cuando las máquinas se quedaron con el trabajo creativo. Humor negro de diseñador: feedback, deadlines, suscripciones.',
      grupos: gruposSkulley(),
    },
    {
      id: 'alien', titulo: 'El alien', quienes: ['alien'],
      voz: 'The Unemployed Alien, del universo de los Ethereans: se quedó sin trabajo y en la Tierra busca uno. Habla de los humanos como seres extraños. Toda botarga va con su contexto (quién lo contrató y para qué) y cada frase se entiende sola. En el juego habla solo en runas.',
      grupos: gruposAlien(),
    },
    {
      id: 'juntos', titulo: 'Entre ellos', quienes: ['argus', 'madre', 'skulley', 'alien'],
      voz: 'Las escenas donde se contestan. Argus es un agente que hizo M.A.D.R.E.: si se pasa de la raya, ella le recuerda su lugar y a veces lo castiga con su rayo. Alta comedia, irreverente y una que otra oscura.',
      grupos: gruposEntreEllos(),
    },
  ]
  for (const p of personajes) {
    for (const g of p.grupos) {
      g.id = `${p.id}/${g.id}`
      g.personaje = p.id
      g.quienes = g.quienes || p.quienes
      for (const b of g.bloques) {
        b.id = `${g.id}/${b.id}`
        for (const l of b.lineas) { l.grupo = g.id; l.bloque = b.id }
      }
    }
  }
  return personajes
}
