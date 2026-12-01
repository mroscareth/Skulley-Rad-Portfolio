// Ubica en el código fuente el nodo de cada ruta de diálogo de la página de revisión (dialogos.html), con
// @babel/parser, para editarlo en su lugar sin tocar lo demás del archivo.
import { createRequire } from 'node:module'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..').replace(/\\/g, '/')
const require = createRequire(`${REPO}/package.json`)
export const { parse } = require('@babel/parser')

export const tokens = (p) => [...p.matchAll(/\.?([A-Za-z_$][\w$]*)|\[(\d+)\]|\['([^']+)'\]/g)].map((m) => m[1] ?? (m[2] != null ? Number(m[2]) : m[3]))

// archivo → cómo pasar de la ruta del catálogo (la española) a [raíz, ...pasos] en cada idioma. dialogoArgus.js
// no está: arma sus renglones con plantillas y números del juego, y se edita a mano.
export const RAICES = {
  'src/lib/dialogoMadre.js': (t, lang) => [lang === 'en' ? 'EN' : 'ES', ...t.slice(1)],
  'src/lib/escenasArgusMadre.js': (t, lang) => [lang === 'en' ? 'EN' : 'ES', ...t.slice(1)],
  'src/lib/dialogoAlien.js': (t, lang) => ['DIALOGO_ALIEN', lang, ...t.slice(2)],
  'src/lib/dialogoRenderbox.js': (t, lang) => ['GUION', lang, ...t.slice(2)],
  'src/lib/cinematicaOfrenda.js': (t, lang) => ['GUION_FINAL', lang, ...t.slice(2)],
  'src/i18n/LanguageContext.jsx': (t, lang) => ['resources', lang, ...t.slice(1)],
}

export function cargar(archivo) {
  const src = fs.readFileSync(`${REPO}/${archivo}`, 'utf8')
  const ast = parse(src, { sourceType: 'module', plugins: ['jsx'] })
  const raices = {}
  const visitar = (n) => {
    if (!n || typeof n !== 'object') return
    if (n.type === 'VariableDeclarator' && n.id?.type === 'Identifier' && n.init) raices[n.id.name] ??= n.init
    for (const k of Object.keys(n)) {
      if (k === 'loc' || k === 'start' || k === 'end') continue
      const v = n[k]
      if (Array.isArray(v)) v.forEach(visitar)
      else if (v && typeof v.type === 'string') visitar(v)
    }
  }
  visitar(ast.program)
  return { archivo, src, ast, raices }
}

const clave = (p) => (p.key.type === 'Identifier' ? p.key.name : p.key.value)

export function nodo(f, pasos) {
  let n = f.raices[pasos[0]]
  let padre = null
  let indice = null
  for (const paso of pasos.slice(1)) {
    if (!n) return null
    if (n.type === 'ObjectExpression') {
      const p = n.properties.find((q) => q.type === 'ObjectProperty' && clave(q) === paso)
      if (!p) return null
      padre = n; indice = paso; n = p.value
    } else if (n.type === 'ArrayExpression') {
      if (typeof paso !== 'number') return null
      padre = n; indice = paso; n = n.elements[paso]
    } else return null
  }
  return n ? { n, padre, indice } : null
}

export const textoDe = (n) => {
  if (!n) return undefined
  if (n.type === 'StringLiteral') return n.value
  if (n.type === 'TemplateLiteral' && n.expressions.length === 0) return n.quasis[0].value.cooked
  if (n.type === 'ObjectExpression') {
    const p = n.properties.find((q) => q.type === 'ObjectProperty' && clave(q) === 't')
    return p ? textoDe(p.value) : undefined
  }
  return undefined
}
export const propDe = (n, k) => (n?.type === 'ObjectExpression' ? n.properties.find((q) => q.type === 'ObjectProperty' && clave(q) === k) : null)

export function lit(s) {
  const t = String(s)
  if (t.includes("'") && !t.includes('"')) return `"${t.replace(/\\/g, '\\\\')}"`
  return `'${t.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`
}

// El renglón español y su gemelo inglés. Si la página recalculó las rutas (Oscar siguió editando mientras se
// aplicaba y un renglón de arriba cambió o se quitó), lo busca por su texto original entre sus hermanos.
export function ubicar(f, c) {
  const t = tokens(c.ruta)
  const pEs = RAICES[f.archivo](t, 'es')
  const pEn = RAICES[f.archivo](t, 'en')
  let es = nodo(f, pEs)
  let idx = null
  if (!es || textoDe(es.n) !== c.original) {
    const padre = nodo(f, pEs.slice(0, -1))
    if (padre?.n?.type === 'ArrayExpression') {
      const i = padre.n.elements.findIndex((n) => textoDe(n) === c.original)
      if (i >= 0) { idx = i; es = { n: padre.n.elements[i], padre: padre.n, indice: i } }
    }
  }
  if (!es || textoDe(es.n) !== c.original) return null
  const en = nodo(f, idx != null ? [...pEn.slice(0, -1), idx] : pEn)
  return en ? { es, en } : null
}
