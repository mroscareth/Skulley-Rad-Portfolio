// Las dos variantes de la skin Cyborg (Oscar, 2026-12-02: "quiero que este skin tenga una variante de color, como el
// skin Inferno"): Rusted, el metal azul grisáceo con óxido (la de siempre), y Mecha, inspirada en sus referencias de
// robots de caricatura: plástico brillante en dos colores, unos huesos de un color y otros de otro, con runas
// pintadas en el cráneo. Quien la usa escoge los tres colores. Se recuerda en el navegador, como las llamas de Inferno
// (paletaFuego.js); el cuerpo lo lee de uniforms compartidos (skinShaders.js, ponEstiloCyborg), así que cambiar de
// variante o de color no compila nada. Sin three: Customize va en el chunk de entrada.
export const VARIANTES_CYBORG = ['oxido', 'mecha']
export const COLORES_MECHA = { base: '#f6b42c', sec: '#ff4f93', runas: '#e3266b' }

const LLAVE = 'skulley_cyborg_estilo'
export const CYBORG_ESTILO_EVENT = 'cyborg-estilo'

const esHex = (v) => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v)

export function estiloCyborg() {
  let guardado = null
  try { guardado = JSON.parse(localStorage.getItem(LLAVE) || 'null') } catch { }
  const g = guardado && typeof guardado === 'object' ? guardado : {}
  return {
    variante: VARIANTES_CYBORG.includes(g.variante) ? g.variante : 'oxido',
    base: esHex(g.base) ? g.base : COLORES_MECHA.base,
    sec: esHex(g.sec) ? g.sec : COLORES_MECHA.sec,
    runas: esHex(g.runas) ? g.runas : COLORES_MECHA.runas,
  }
}

/** Cambia la variante o alguno de los tres colores (`{ variante, base, sec, runas }`, lo que venga) y avisa. */
export function guardarEstiloCyborg(cambios) {
  const actual = estiloCyborg()
  const nuevo = { ...actual }
  if (VARIANTES_CYBORG.includes(cambios?.variante)) nuevo.variante = cambios.variante
  for (const k of ['base', 'sec', 'runas']) if (esHex(cambios?.[k])) nuevo[k] = cambios[k].toLowerCase()
  try { localStorage.setItem(LLAVE, JSON.stringify(nuevo)) } catch { }
  try { window.dispatchEvent(new CustomEvent(CYBORG_ESTILO_EVENT, { detail: nuevo })) } catch { }
  return nuevo
}

/** Los tres colores de Mecha como venían (la variante se queda). */
export function reiniciarColoresMecha() {
  return guardarEstiloCyborg({ ...COLORES_MECHA })
}
