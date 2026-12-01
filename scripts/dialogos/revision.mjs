// Aplica al código la revisión de diálogos que Oscar deja en dialogos-revision.json (la página dialogos.html,
// configuración `skulley-dev-dialogos` de .claude/launch.json, puerto 5194). Tres pasos:
//
//   node scripts/dialogos/revision.mjs preparar <traduccion.json>
//     Compara cada cambio contra el código (si no encuentra el texto original, lo deja en `aMano`) y escribe
//     traduccion.json: por cambio, el español de Oscar (`es`), el inglés de hoy (`enActual`) y un `en` vacío.
//     Quien aplica corrige ortografía en `es` (acentos, …, comas del vocativo; sin cambiarle la voz), llena
//     `en` (en el mismo tono, adaptando los juegos de palabras) y decide `propuestas` (las de Claude que Oscar no
//     tocó: se le preguntan; las que sí, se pasan a `cambios`). Lo de dialogoArgus.js va en `aMano`: sus
//     renglones salen de plantillas con los números del juego y se editan a mano, en español e inglés.
//   node scripts/dialogos/revision.mjs aplicar <traduccion.json> [--escribir]
//     Edita en su lugar (AST de @babel/parser) texto, cara, quitados y renglones nuevos, en español e inglés.
//     Sin --escribir deja las copias en <tmp>/dialogos-salida/ para compararlas.
//   node scripts/dialogos/revision.mjs verificar <traduccion.json>
//     Revisa que cada texto final esté en el código, en los dos idiomas.
//
// Al terminar: si cambió `lineasMadre` (src/lib/vozMadre.js) se regeneran sus voces (scripts/voz-madre/),
// `npm run build` y se borra dialogos-revision.json (la página abierta se vacía al volver a la pestaña).
// Ojo con un renglón que era texto suelto y recibe cara: pasa a { t, cara } y quien lo lee tiene que entender
// los dos (textoDeRenglon / caraDeRenglon de dialogoMadre.js); si no, se le quita la cara en traduccion.json.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { REPO, RAICES, cargar, nodo, textoDe, tokens, lit, propDe, ubicar, parse } from './ast.mjs'

const [, , paso, archivoTrad] = process.argv
const ESCRIBIR = process.argv.includes('--escribir')
const REVISION = process.env.DIALOGOS_REVISION || `${REPO}/dialogos-revision.json`
const leerJson = (f) => JSON.parse(fs.readFileSync(f, 'utf8'))
const archivoDe = (id) => (id && id.startsWith('src/') ? id.split('#')[0] : null)
// las pláticas del alien (antes en El alien, desde el 2026-11-30 en Entre ellos → Skulley y el alien)
const GRUPOS_CHARLA = new Set(['alien/charlas', 'juntos/alien'])

function preparar(salida) {
  const rev = leerJson(REVISION)
  const out = { cambios: {}, propuestas: {}, nuevas: {}, bloquesNuevos: rev.bloquesNuevos || [], aMano: {}, notas: { general: rev.general || '', personajes: rev.personajes || {}, grupos: rev.grupos || {} } }
  const cache = {}
  for (const [id, l] of Object.entries(rev.lineas || {})) {
    if (l.nuevo == null && !l.cara && !l.borrar) continue // solo nota
    const base = { archivo: l.archivo, ruta: l.ruta, quien: l.quien, grupo: [l.personaje, l.grupo, l.bloque].filter(Boolean).join(' → '), original: l.original }
    if (!RAICES[l.archivo]) { out.aMano[id] = { ...base, nuevo: l.nuevo ?? null, cara: l.cara ?? null, borrar: Boolean(l.borrar) }; continue }
    const f = (cache[l.archivo] ??= cargar(l.archivo))
    const u = ubicar(f, l)
    if (!u) { out.aMano[id] = { ...base, nuevo: l.nuevo ?? null, cara: l.cara ?? null, borrar: Boolean(l.borrar), problema: 'no se encontró el texto original en el código' }; continue }
    const e = { ...base, enActual: textoDe(u.en.n) ?? null, es: l.nuevo ?? null, en: l.nuevo != null ? '' : null, cara: l.cara ?? null, borrar: Boolean(l.borrar) }
    if (l.cara && u.es.n.type !== 'ObjectExpression' && u.es.padre?.type !== 'ObjectExpression') e.aviso = 'texto suelto: con cara pasa a { t, cara }'
    if (l.autor === 'claude') out.propuestas[id] = e
    else out.cambios[id] = e
  }
  for (const n of rev.nuevas || []) {
    out.nuevas[n.id] = { grupo: [n.personaje, n.grupo, n.bloque].filter(Boolean).join(' → '), grupoId: n.grupoId, bloqueId: n.bloqueId, despuesDe: n.despuesDe || null, despuesDeTexto: n.despuesDeTexto || null, quien: n.quien, es: n.texto, en: '', cara: n.cara || null }
  }
  fs.writeFileSync(salida, JSON.stringify(out, null, 1), 'utf8')
  const cuenta = (o) => Object.keys(o).length
  console.log(`${salida}\n  cambios ${cuenta(out.cambios)}, propuestas sin decidir ${cuenta(out.propuestas)}, nuevas ${cuenta(out.nuevas)}, pláticas nuevas ${out.bloquesNuevos.length}, a mano ${cuenta(out.aMano)}`)
  if (out.notas.general || cuenta(out.notas.personajes) || cuenta(out.notas.grupos)) console.log('  trae dirección general, por personaje o por grupo: leerla antes de traducir')
}

const indentDe = (src, pos) => {
  const ini = src.lastIndexOf('\n', pos - 1) + 1
  const pre = src.slice(ini, pos)
  return /^\s*$/.test(pre) ? pre : null
}
const valor = (texto, cara, comoObjeto) => (comoObjeto || cara ? `{ t: ${lit(texto)}${cara ? `, cara: '${cara}'` : ''} }` : lit(texto))

function aplicar(trad) {
  const T = leerJson(trad)
  const cambios = Object.entries(T.cambios || {})
  const nuevas = Object.entries(T.nuevas || {}).map(([id, n]) => ({ id, ...n }))
  const porId = Object.fromEntries(nuevas.map((n) => [n.id, n]))
  const faltan = []
  const pendiente = []
  // cadena de cada nueva hasta su ancla (un renglón del código) o hasta su plática nueva
  const cadenaDe = (n) => {
    const orden = [n]
    let a = n
    while (a.despuesDe && !archivoDe(a.despuesDe)) { a = porId[a.despuesDe]; if (!a) break; orden.unshift(a) }
    return { ancla: a?.despuesDe || null, bloqueId: a?.bloqueId, grupoId: a?.grupoId, orden }
  }
  const archivoDeNueva = (n) => {
    const c = cadenaDe(n)
    if (c.ancla) return archivoDe(c.ancla)
    return GRUPOS_CHARLA.has(c.grupoId) ? 'src/lib/dialogoAlien.js' : null
  }
  for (const n of nuevas) if (!archivoDeNueva(n)) pendiente.push(`nueva sin lugar: ${n.id} (${n.grupo})`)
  const archivos = new Set([...cambios.map(([, c]) => c.archivo), ...nuevas.map(archivoDeNueva).filter(Boolean)])
  for (const archivo of archivos) {
    if (!RAICES[archivo]) continue
    const f = cargar(archivo)
    const { src } = f
    const edits = []
    const poner = (start, end, text) => edits.push({ start, end, text })
    const ponerCara = (obj, cara, despuesDe) => {
      const p = propDe(obj, 'cara')
      if (p) poner(p.value.start, p.value.end, `'${cara}'`)
      else poner(despuesDe.end, despuesDe.end, `, cara: '${cara}'`)
    }
    const editar = (loc, texto, cara) => {
      const n = loc.n
      if (n.type === 'StringLiteral' || n.type === 'TemplateLiteral') {
        if (loc.padre?.type === 'ObjectExpression' && loc.indice === 't') {
          if (texto != null) poner(n.start, n.end, lit(texto))
          if (cara) ponerCara(loc.padre, cara, propDe(loc.padre, 't'))
        } else if (cara) poner(n.start, n.end, valor(texto ?? textoDe(n), cara))
        else if (texto != null) poner(n.start, n.end, lit(texto))
      } else if (n.type === 'ObjectExpression') {
        const tp = propDe(n, 't')
        if (texto != null) poner(tp.value.start, tp.value.end, lit(texto))
        if (cara) ponerCara(n, cara, tp)
      } else throw new Error(`no sé editar ${n.type} en ${archivo}`)
    }
    const quitar = (loc) => {
      const arr = loc.padre
      if (arr?.type !== 'ArrayExpression') throw new Error(`quitar fuera de una lista en ${archivo}`)
      const i = loc.indice
      const el = arr.elements[i]
      let fin = i < arr.elements.length - 1 ? arr.elements[i + 1].start : el.end
      if (i === arr.elements.length - 1) { const m = src.slice(el.end).match(/^\s*,/); if (m) fin = el.end + m[0].length }
      poner(el.start, fin, '')
    }
    for (const [id, c] of cambios) {
      if (c.archivo !== archivo) continue
      const u = ubicar(f, c)
      if (!u) { pendiente.push(`no ubicado: ${id}`); continue }
      if (c.borrar) { quitar(u.es); quitar(u.en); continue }
      if (c.es != null && !c.en) { faltan.push(id); continue }
      editar(u.es, c.es ?? null, c.cara)
      editar(u.en, c.es != null ? c.en : null, c.cara)
    }
    // las nuevas, en cadena después de su ancla (la cadena más larga de cada ancla trae a las demás)
    const cadenas = new Map()
    for (const n of nuevas) {
      if (archivoDeNueva(n) !== archivo) continue
      const c = cadenaDe(n)
      const k = c.ancla || `bloque:${c.bloqueId}`
      if (!cadenas.has(k) || cadenas.get(k).orden.length < c.orden.length) cadenas.set(k, c)
    }
    for (const [k, c] of cadenas) {
      const items = c.orden.map((n) => { if (!n.en) faltan.push(n.id); return { es: n.es, en: n.en, cara: n.cara, quien: n.quien } })
      if (k.startsWith('bloque:')) {
        // plática nueva del alien: sus renglones al final de las pláticas y los de Skulley, si trae, son sus
        // remates (el primero sin la mochila, el segundo con ella); vacíos salen en la página para llenarlos
        const delAlien = items.filter((x) => x.quien !== 'skulley')
        const deSkulley = items.filter((x) => x.quien === 'skulley')
        for (const lang of ['es', 'en']) {
          const tx = (x) => (x ? (lang === 'es' ? x.es : x.en) : '')
          const charlas = nodo(f, ['DIALOGO_ALIEN', lang, 'charlas']).n
          const ult = charlas.elements[charlas.elements.length - 1]
          const ind = indentDe(src, ult.start) ?? '      '
          poner(ult.end, ult.end, `,\n${ind}[${delAlien.map((x) => lit(tx(x))).join(', ')}]`)
          const remates = nodo(f, ['DIALOGO_ALIEN', lang, 'remates'])?.n
          if (remates?.type === 'ArrayExpression') {
            const ultR = remates.elements[remates.elements.length - 1]
            const indR = indentDe(src, ultR.start) ?? '      '
            poner(ultR.end, ultR.end, `,\n${indR}{ sin: ${lit(tx(deSkulley[0]))}, con: ${lit(tx(deSkulley[1]))} }`)
          }
        }
        continue
      }
      const ancla = { ruta: k.split('#')[1] }
      const t = tokens(ancla.ruta)
      for (const lang of ['es', 'en']) {
        const loc = nodo(f, RAICES[archivo](t, lang))
        if (!loc || loc.padre?.type !== 'ArrayExpression') { pendiente.push(`ancla fuera de una lista (convertir a lista a mano): ${k}`); break }
        const comoObjeto = loc.n.type === 'ObjectExpression'
        const ind = indentDe(src, loc.n.start)
        const sep = ind != null ? `,\n${ind}` : ', '
        // en una escena (objetos con quien), el renglón nuevo lleva su personaje
        const quien = comoObjeto && propDe(loc.n, 'quien')
        poner(loc.n.end, loc.n.end, items.map((x) => sep + (quien ? `{ quien: '${x.quien}', t: ${lit(lang === 'es' ? x.es : x.en)}${x.cara ? `, cara: '${x.cara}'` : ''} }` : valor(lang === 'es' ? x.es : x.en, comoObjeto ? x.cara : null, comoObjeto))).join(''))
      }
    }
    edits.sort((a, b) => b.start - a.start || b.end - a.end)
    for (let i = 1; i < edits.length; i++) {
      const vacio = (e) => e.start === e.end
      if (edits[i].end > edits[i - 1].start && !vacio(edits[i]) && !vacio(edits[i - 1])) throw new Error(`dos cambios encimados en ${archivo} @${edits[i].start}`)
    }
    let out = src
    for (const e of edits) out = out.slice(0, e.start) + e.text + out.slice(e.end)
    parse(out, { sourceType: 'module', plugins: ['jsx'] })
    const destino = ESCRIBIR ? `${REPO}/${archivo}` : path.join(os.tmpdir(), 'dialogos-salida', archivo)
    fs.mkdirSync(path.dirname(destino), { recursive: true })
    fs.writeFileSync(destino, out, 'utf8')
    console.log(`${archivo}: ${edits.length} ediciones → ${destino}`)
  }
  if (faltan.length) console.log('SIN INGLÉS (no se aplicaron):', faltan)
  if (pendiente.length) console.log('A MANO:', pendiente)
  if (Object.keys(T.aMano || {}).length) console.log('Y lo de aMano en traduccion.json:', Object.keys(T.aMano).length)
}

function verificar(trad) {
  const T = leerJson(trad)
  const textos = {}
  const juntar = (archivo) => {
    if (textos[archivo]) return textos[archivo]
    const set = new Set()
    const ver = (n) => {
      if (!n || typeof n !== 'object') return
      const t = textoDe(n)
      if (t != null) set.add(t)
      for (const k of Object.keys(n)) {
        if (k === 'loc' || k === 'start' || k === 'end') continue
        const v = n[k]
        if (Array.isArray(v)) v.forEach(ver)
        else if (v && typeof v.type === 'string') ver(v)
      }
    }
    ver(cargar(archivo).ast.program)
    return (textos[archivo] = set)
  }
  const mal = []
  const norm = (s) => String(s).replace(/[’‘]/g, "'")
  const tiene = (archivo, s) => { const set = juntar(archivo); return set.has(s) || [...set].some((x) => norm(x) === norm(s)) }
  for (const [id, c] of Object.entries(T.cambios || {})) {
    if (!RAICES[c.archivo] || c.borrar || c.es == null) continue
    if (!tiene(c.archivo, c.es)) mal.push(`falta ES ${id}`)
    if (!tiene(c.archivo, c.en)) mal.push(`falta EN ${id}`)
  }
  for (const [id, n] of Object.entries(T.nuevas || {})) {
    const a = archivoDe(n.despuesDe) || (GRUPOS_CHARLA.has(n.grupoId) ? 'src/lib/dialogoAlien.js' : null)
    if (!a || !n.es) continue
    if (!tiene(a, n.es)) mal.push(`falta ES nueva ${id}`)
    if (!tiene(a, n.en)) mal.push(`falta EN nueva ${id}`)
  }
  console.log(mal.length ? mal.join('\n') : 'todo en su lugar, en español e inglés')
}

if (paso === 'preparar') preparar(archivoTrad || path.join(os.tmpdir(), 'dialogos-traduccion.json'))
else if (paso === 'aplicar' && archivoTrad) aplicar(archivoTrad)
else if (paso === 'verificar' && archivoTrad) verificar(archivoTrad)
else console.log('uso: node scripts/dialogos/revision.mjs preparar <traduccion.json> | aplicar <traduccion.json> [--escribir] | verificar <traduccion.json>')
