// Cuáles props lleva Skulley (Customize → Props) y dónde están sus archivos.
// Sin three a propósito: CharacterCustomizer va en el chunk de entrada y no
// puede arrastrar la librería (presupuesto de scripts/check-entry-budget.mjs).
// Lo que arma las mallas vive en accesorios.js.

import { estiloCyborg, CYBORG_ESTILO_EVENT } from './paletaCyborg.js'
export const URL_LENTES = `${import.meta.env.BASE_URL}props/lentes.glb`
export const URL_BOXERS = `${import.meta.env.BASE_URL}props/boxers.glb`
export const URL_CHAMARRA = `${import.meta.env.BASE_URL}props/chamarra.glb`
export const URL_HOODIE = `${import.meta.env.BASE_URL}props/hoodie.glb`
export const URL_TENIS = `${import.meta.env.BASE_URL}props/tenis.glb`
export const URL_INFLADA = `${import.meta.env.BASE_URL}props/inflada.glb`
export const URL_BOTAS = `${import.meta.env.BASE_URL}props/botas.glb`
export const URL_PANTALONES = `${import.meta.env.BASE_URL}props/pantalones.glb`
export const URL_MUNEQUERAS = `${import.meta.env.BASE_URL}props/munequeras.glb`
// ?v= con la huella del archivo: los .glb de public/ salen sin Cache-Control y, con el mismo nombre, el navegador
// seguía enseñando el beanie de antes después del deploy (Oscar, 2026-11-18). Cambiarla al re-exportarlo
export const URL_BEANIE = `${import.meta.env.BASE_URL}props/beanie.glb?v=8f70b39a`
// Los lentes 3D de cartón (scripts/skulley-anim/lentes3d.py). Con su huella, como el beanie: cambiarla al re-exportarlos
export const URL_LENTES3D = `${import.meta.env.BASE_URL}props/lentes3d.glb?v=40ff4c8f`
// La mochila de Argus (scripts/skulley-anim/mochila.py). Con su huella: cambiarla al re-exportarla
export const URL_MOCHILA = `${import.meta.env.BASE_URL}props/mochila.glb?v=d311145f`
// Las piezas de la skin Cyborg (scripts/skulley-anim/cyborg.py): no son de Customize, las trae la skin. Con su huella:
// cambiarla al re-exportarlas
export const URL_CYBORG = `${import.meta.env.BASE_URL}props/cyborg.glb?v=7122175b`
// Las piezas de la variante Mecha de la Cyborg (scripts/skulley-anim/mecha.py: torso, columna, hombros, quijada y
// pierna izquierda en hard surface). Con su huella: cambiarla al re-exportarlas
export const URL_MECHA = `${import.meta.env.BASE_URL}props/mecha.glb?v=43b1434b`
// Clips nuevos del mismo .blend (scripts/skulley-anim/exportar_animaciones.py)
export const URL_CORRER = `${import.meta.env.BASE_URL}animaciones/correr.glb`
// El idle con el pie izquierdo corregido (2026-11-18): se llama igual que el de character.glb y solo trae
// las pistas que cambian (la pierna izquierda), que van encima de las suyas
export const URL_IDLE = `${import.meta.env.BASE_URL}animaciones/idle.glb`
// Las propuestas de animación (scripts/skulley-anim/propuestas.py, public/animaciones/propuestas/); subirla al
// re-exportarlas, si no el navegador sigue dando las de antes
export const VERSION_PROPUESTAS = 13
// Prueba de Oscar (2026-12-01: "me gustó más la de caminar borracho, ponla como la predeterminada, quiero probar
// cómo se siente"): la caminata del juego es la propuesta "borracho". Para regresar a la suya, CAMINAR_DEL_JUEGO = null.
export const CAMINAR_DEL_JUEGO = {
  url: `${import.meta.env.BASE_URL}animaciones/propuestas/caminar_borracho.glb?v=${VERSION_PROPUESTAS}`,
  clip: 'Propuesta_CaminarBorracho',
  // pega el talón en el cuadro 1 y en el 21 (de 41): ahí suena cada pisada (la suya, en 0.18 y 0.68)
  pasos: [0.02, 0.52],
  // el pie izquierdo apoyado, para empatar el paso con el correr al cambiar (la suya, cuadro 11 de 41)
  fasePisa: 0.05,
}
// El idle funky 2 de las propuestas en el juego (Oscar, 2026-12-01: "el idle funky es maravilloso, intégralo"; el
// 2026-12-02 lo quiso menos robot y aprobó el 2, con acentos, swing y la cabeza sin metrónomo). Para regresar al
// suyo, IDLE_DEL_JUEGO = null. Solo en el juego (Player): el retrato y el preloader siguen con el suyo.
export const IDLE_DEL_JUEGO = {
  url: `${import.meta.env.BASE_URL}animaciones/propuestas/idle_funky2.glb?v=${VERSION_PROPUESTAS}`,
  clip: 'Propuesta_IdleFunky2',
}

// La carrera funky de las propuestas en el juego (Oscar, 2026-12-01: "correr funky aprobado, integra"); mismo largo
// que la suya (21 cuadros) y el pie izquierdo pega en el cuadro 1, como en la suya (FASE_PISA_CORRER y las pisadas
// no cambian). Para regresar a la suya, CORRER_DEL_JUEGO = null.
export const CORRER_DEL_JUEGO = {
  url: `${import.meta.env.BASE_URL}animaciones/propuestas/correr.glb?v=${VERSION_PROPUESTAS}`,
  clip: 'Propuesta_Correr',
}

function comoClip(gltf, prueba, nombre) {
  const c = prueba && gltf?.animations?.find((a) => a.name === prueba.clip)
  if (!c) return null
  const r = c.clone()
  r.name = nombre
  return { animations: [r] }
}
/** El clip de la caminata de prueba con el nombre de la del juego, para que conClipsDelBlend la ponga en su lugar. */
export const comoCaminata = (gltf) => comoClip(gltf, CAMINAR_DEL_JUEGO, 'root|root|Walking')
/** Igual con el idle de prueba (va después del idle.glb de la pierna, así lo reemplaza completo). */
export const comoIdle = (gltf) => comoClip(gltf, IDLE_DEL_JUEGO, 'root|root|Iddle')
/** Igual con la carrera de prueba (va después de correr.glb, así la reemplaza). */
export const comoCorrer = (gltf) => comoClip(gltf, CORRER_DEL_JUEGO, 'Correr')

/** Los clips de character.glb con los del .blend: uno con el nombre de un clip de character.glb pone sus
 *  pistas encima de las de ese clip (las demás se quedan); uno nuevo se agrega. */
export function conClipsDelBlend(base, ...gltfs) {
  const nuevos = gltfs.flatMap((g) => g?.animations || [])
  const porNombre = new Map(nuevos.map((c) => [c.name, c]))
  const out = (base || []).map((c) => {
    const n = porNombre.get(c.name)
    if (!n) return c
    porNombre.delete(c.name)
    const encima = new Set(n.tracks.map((t) => t.name))
    const mezcla = c.clone()
    mezcla.tracks = [...c.tracks.filter((t) => !encima.has(t.name)), ...n.tracks.map((t) => t.clone())]
    // uno que reemplaza al de character.glb puede durar más (el idle funky: 161 cuadros contra 81)
    mezcla.duration = Math.max(c.duration, n.duration)
    return mezcla
  })
  return [...out, ...porNombre.values()]
}

export const ACCESORIOS = [
  { id: 'lentes', es: 'Lentes', en: 'Sunglasses' },
  { id: 'lentes3d', es: 'Lentes 3D', en: '3D glasses' },
  { id: 'boxers', es: 'Bóxers', en: 'Boxers' },
  { id: 'pantalones', es: 'Pantalones', en: 'Jeans' },
  { id: 'chamarra', es: 'Chamarra', en: 'Jacket' },
  { id: 'hoodie', es: 'Hoodie', en: 'Hoodie' },
  { id: 'inflada', es: 'Inflada', en: 'Puffer' },
  { id: 'tenis', es: 'Tenis', en: 'Sneakers' },
  { id: 'botas', es: 'Botas', en: 'Boots' },
  { id: 'munequeras', es: 'Muñequeras', en: 'Spiked cuffs' },
  { id: 'beanie', es: 'Beanie', en: 'Beanie' },
  { id: 'mochila', es: 'Mochila de Argus', en: "Argus's backpack" },
]
export const ACCESORIOS_EVENT = 'accesorios-cambiaron'
const LLAVE = 'skulley_accesorios'
// Los bóxers son broma: se descubren, no salen puestos
const PRENDIDOS_DE_INICIO = { lentes: true, lentes3d: false, boxers: false, pantalones: false, chamarra: false, hoodie: false, inflada: false, tenis: false, botas: false, munequeras: false, beanie: false, mochila: false }
// La chamarra, el hoodie y la inflada se encimaban (una adentro de la otra): ponerse una quita las otras.
// Igual los tenis y las botas: los dos van en los pies. Y los bóxers y los pantalones: los bóxers son más
// anchos y bajan casi a la rodilla, no caben debajo. Con el hoodie y la inflada, las muñequeras les aprietan
// la manga (accesorios.js, cenirMangas): su puño no cabe en el hueco. Los dos lentes van en la cara. La mochila de
// Argus va sobre las costillas (mochila.py la mide contra el cuerpo): con las chamarras, el disco y los tirantes
// atravesarían la tela.
const SE_EXCLUYEN = {
  lentes: ['lentes3d'], lentes3d: ['lentes'],
  chamarra: ['hoodie', 'inflada', 'mochila'], hoodie: ['chamarra', 'inflada', 'mochila'], inflada: ['chamarra', 'hoodie', 'mochila'],
  mochila: ['chamarra', 'hoodie', 'inflada'],
  tenis: ['botas'], botas: ['tenis'],
  boxers: ['pantalones'], pantalones: ['boxers'],
}

// Props que se ganan con un logro (su llave en achievementsCatalog.js): los lentes 3D, cuando el rayo de la esfera
// corrupta le pega al drone de M.A.D.R.E. (Oscar, 2026-11-19), y la mochila de Argus, que se lleva de la tienda
// (gratis con el ticket de 1,000 puntos; Oscar, 2026-11-29). Sin el logro no se pueden poner y, si ya estaban
// puestos, no se ven: getAccesorios los regresa apagados, así Player, el retrato y el rig no necesitan saber de
// logros. Los logros los pasa App (setLogrosDeProps, de useAchievements). Llegan unos segundos después de entrar
// (con sesión, del servidor): mientras tanto vale lo último que se supo en este navegador (`LLAVE_GANADOS`), si no
// la mochila no salía y el alien hablaba en runas aunque Skulley la trajera (Oscar, 2026-12-01). Ya cargados, mandan
// ellos y se guardan.
export const LOGRO_DE_PROP = { lentes3d: 'prop_lentes3d', mochila: 'prop_mochila' }
const LLAVE_GANADOS = 'skulley_props_ganados'
let logros = new Set()
try { logros = new Set(JSON.parse(localStorage.getItem(LLAVE_GANADOS) || '[]')) } catch { }

export function propDesbloqueado(id) {
  // en desarrollo, localStorage.skulley_props_sin_candado = '1' deja probar los props que se ganan
  if (import.meta.env.DEV && typeof localStorage !== 'undefined' && localStorage.getItem('skulley_props_sin_candado') === '1') return true
  const llave = LOGRO_DE_PROP[id]
  return !llave || logros.has(llave)
}

function guardados() {
  try {
    return { ...PRENDIDOS_DE_INICIO, ...JSON.parse(localStorage.getItem(LLAVE) || '{}') }
  } catch {
    return { ...PRENDIDOS_DE_INICIO }
  }
}

function conCandado(estado) {
  for (const id of Object.keys(LOGRO_DE_PROP)) if (!propDesbloqueado(id)) estado[id] = false
  return estado
}

function avisar(estado) {
  try { window.dispatchEvent(new CustomEvent(ACCESORIOS_EVENT, { detail: estado })) } catch { }
}

// Las piezas que trae la skin puesta (la Cyborg: lib/characterSkin.js, activateSkinShader → setPropsDeSkin). No se
// escogen en Customize: van en el estado como un prop más, así Player, el retrato y el rig las prenden y esconden lo
// que tapan sin saber de skins. 'cyborg' son el ojo, el antebrazo y la pinza; 'cyborgPicos', los picos del mohawk, que
// con el beanie se quitan (lo atravesarían).
let propsDeSkin = null
function conSkin(estado) {
  estado.cyborg = propsDeSkin === 'cyborg'
  // la variante Mecha trae su torso, su columna, sus hombros y la pierna izquierda (accesorios.js, ponerMecha) y no se
  // pone props (Oscar, 2026-12-04: "que este skin no pueda usar items"): los guardados se quedan para las demás skins
  estado.cyborgMecha = estado.cyborg && estiloCyborg().variante === 'mecha'
  if (estado.cyborgMecha) for (const a of ACCESORIOS) estado[a.id] = false
  estado.cyborgPicos = estado.cyborg && !estado.beanie
  // los tubos de la nuca: la capucha del hoodie y el cuello de la inflada los atraviesan
  estado.cyborgTubos = estado.cyborg && !estado.hoodie && !estado.inflada
  return estado
}

/** Las piezas de la skin activa (su `props` en skinRegistry.js, o null); si cambian, avisa como si cambiaran los props. */
export function setPropsDeSkin(id) {
  const nuevo = id || null
  if (nuevo === propsDeSkin) return
  propsDeSkin = nuevo
  avisar(getAccesorios())
}

export function getAccesorios() {
  return conSkin(conCandado(guardados()))
}
// cambiar entre Rusted y Mecha cambia las piezas que se ven y si van los props
if (typeof window !== 'undefined') window.addEventListener(CYBORG_ESTILO_EVENT, () => { if (propsDeSkin === 'cyborg') avisar(getAccesorios()) })

/**
 * Los logros del usuario (un Set de llaves); si cambia alguno que desbloquea un prop, avisa como si cambiaran los
 * props. `cargados`: ya son los de la cuenta (useAchievements `isLoaded`); antes solo suman a lo guardado.
 */
export function setLogrosDeProps(lista, cargados = true) {
  const deProps = Object.values(LOGRO_DE_PROP)
  const nuevo = new Set(lista || [])
  if (!cargados) for (const l of logros) nuevo.add(l)
  const cambia = deProps.some((l) => nuevo.has(l) !== logros.has(l))
  logros = nuevo
  if (cargados) {
    try { localStorage.setItem(LLAVE_GANADOS, JSON.stringify(deProps.filter((l) => nuevo.has(l)))) } catch { }
  }
  if (cambia) avisar(getAccesorios())
}

export function setAccesorio(id, prendido) {
  if (prendido && !propDesbloqueado(id)) return getAccesorios()
  const next = { ...guardados(), [id]: !!prendido }
  if (prendido) for (const otro of SE_EXCLUYEN[id] || []) next[otro] = false
  try { localStorage.setItem(LLAVE, JSON.stringify(next)) } catch { }
  const visto = conSkin(conCandado({ ...next }))
  avisar(visto)
  return visto
}

/** Si va puesto lo que tapa a `o` (`userData.ocultaCon`: un id o varios; los pies, con los tenis o con las botas; el pelo, con el beanie). */
export function tapadoPorProp(o, estado) {
  const c = o?.userData?.ocultaCon
  if (!c) return false
  return Array.isArray(c) ? c.some((id) => !!estado[id]) : !!estado[c]
}

/** Prende o apaga en una escena las mallas de los props (y sus contornos). */
export function mostrarAccesorios(escena, estado = getAccesorios(), extra = true) {
  escena?.traverse?.((o) => {
    const id = o.userData?.accesorio
    if (id) o.visible = !!estado[id] && extra
  })
  // con las muñequeras, las mangas del hoodie y la inflada van ceñidas
  escena?.userData?.cenirMangas?.(estado)
}
