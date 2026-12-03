// Lo caro de armar a Skulley con sus prendas (pasar cada vértice por el skinning del GLB en la CPU, juntar y partir
// las mallas, las muestras de apartaManos) sale igual para cada copia: depende de los GLB y de los nombres de los
// huesos, no de la copia. Se armaban cuatro (el rig del preloader, el retrato, el Player y sus copias del warm-up),
// cada una de 250 a 450 ms en un solo cuadro, y el preloader se trababa una y otra vez (medido el 2026-12-03). Ahora
// la primera copia lo calcula y las demás lo reusan: clonan las geometrías (cada copia lleva la suya: la tela de los
// bóxers, las mangas ceñidas y los cordones escriben encima) y comparten lo que nadie modifica.
// `cachePrendas.activa = false` (desarrollo) regresa al cálculo completo para comparar.
export const cachePrendas = { activa: true }

const POR_OBJETO = new WeakMap()
/** `hacer()` una vez por `objeto` (un GLB, una geometría compartida, una prenda horneada) y `llave`. */
export function memo(objeto, llave, hacer) {
  if (!cachePrendas.activa || !objeto) return hacer()
  let m = POR_OBJETO.get(objeto)
  if (!m) { m = new Map(); POR_OBJETO.set(objeto, m) }
  if (!m.has(llave)) m.set(llave, hacer())
  return m.get(llave)
}

// La prenda horneada de cada malla que se armó con ella (accesorios.js): la llave de lo que se calcula sobre esa malla
const HORNEADA_DE = new WeakMap()
export const fuenteDe = (malla) => (malla ? HORNEADA_DE.get(malla) : undefined)
export const ponerFuente = (malla, horneada) => { if (malla && horneada) HORNEADA_DE.set(malla, horneada) }

if (import.meta.env?.DEV && typeof window !== 'undefined') window.__cachePrendas = cachePrendas
