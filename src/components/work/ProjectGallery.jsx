import React from 'react'
import { useLanguage } from '../../i18n/LanguageContext.jsx'
import IconoTinta from '../ui/IconoTinta.jsx'

// La galería de un proyecto por bloques: imágenes, videos y textos en el orden
// del CMS. Cada bloque dice cómo se acomoda (`layout`): completo, a la mitad
// (dos seguidos van lado a lado; en teléfono, uno abajo del otro) o carrusel
// (los seguidos forman uno). Los proyectos sin acomodo salen como siempre:
// una pieza por renglón.

export function urlDeMedia(path) {
  const limpio = path?.startsWith('/') ? path.slice(1) : path
  return `${import.meta.env.BASE_URL}${limpio}`
}

// De los `files` de la API a los bloques que pinta la galería.
export function bloquesDeGaleria(files = []) {
  return files
    .filter((f) => ['image', 'video', 'text'].includes(f.file_type))
    .sort((a, b) => (a.display_order || 0) - (b.display_order || 0))
    .map((f) => ({
      id: f.id,
      type: f.file_type,
      path: f.file_path || f.path || '',
      layout: f.layout || 'full',
      titulo: { en: f.title_en || '', es: f.title_es || '' },
      texto: { en: f.text_en || '', es: f.text_es || '' },
    }))
    .filter((b) => (b.type === 'text'
      ? b.titulo.en || b.titulo.es || b.texto.en || b.texto.es
      : b.path))
}

export function agrupar(bloques) {
  const grupos = []
  for (let i = 0; i < bloques.length; i++) {
    const { layout } = bloques[i]
    if (layout === 'carousel') {
      const items = [bloques[i]]
      while (bloques[i + 1]?.layout === 'carousel') items.push(bloques[++i])
      grupos.push({ tipo: items.length > 1 ? 'carrusel' : 'completo', items })
    } else if (layout === 'half' && bloques[i + 1]?.layout === 'half') {
      grupos.push({ tipo: 'par', items: [bloques[i], bloques[++i]] })
    } else {
      grupos.push({ tipo: 'completo', items: [bloques[i]] })
    }
  }
  return grupos
}

// Si falta un idioma sale el otro: mejor eso que un hueco.
const enIdioma = (par, lang) => (lang === 'es' ? par.es || par.en : par.en || par.es)

function Parrafos({ texto }) {
  return texto.split(/\n\s*\n/).map((p, i) => (
    <p key={i} className="whitespace-pre-line">{p.trim()}</p>
  ))
}

function BloqueTexto({ bloque, tono, lang, enPar = false }) {
  const titulo = enIdioma(bloque.titulo, lang)
  const texto = enIdioma(bloque.texto, lang)
  return (
    <div data-bloque={bloque.id} className={`max-w-[62ch] ${enPar ? 'self-center' : 'pt-8 sm:pt-12 pb-2'}`}>
      {titulo && (
        <h2 className={`text-[clamp(1.75rem,4vw,2.5rem)] font-bold leading-[1.1] tracking-tight ${tono.titulo}`}>{titulo}</h2>
      )}
      {texto && (
        <div className={`${titulo ? 'mt-4' : ''} ${tono.texto} text-[1.0625rem] sm:text-lg leading-[1.7] [&_p+p]:mt-4`}>
          <Parrafos texto={texto} />
        </div>
      )}
    </div>
  )
}

function Pieza({ bloque, n, tono, lang, primera, alListo, recorta = false, enCarrusel = false }) {
  const { t } = useLanguage()
  const url = urlDeMedia(bloque.path)
  const pie = enIdioma(bloque.texto, lang)
  const listo = primera ? () => alListo(url) : undefined
  const [proporcion, setProporcion] = React.useState(16 / 9)
  // En un par las dos piezas miden lo mismo, aunque sus archivos no.
  const forma = recorta ? 'aspect-[8/5] object-cover' : 'h-auto'
  return (
    <figure data-bloque={bloque.id} className="min-w-0">
      {bloque.type === 'video' ? (
        // El marco toma la forma del video, sin franjas negras, y mide de
        // ancho lo que las imágenes (Oscar, 2026-12-30). Solo uno vertical
        // queda al centro, a lo más de 85vh de alto.
        <div
          className={`relative mx-auto rounded-xl overflow-hidden ${recorta ? 'aspect-[8/5]' : ''}`}
          style={recorta ? undefined : { aspectRatio: proporcion, width: proporcion < 1 ? `min(100%, ${(85 * proporcion).toFixed(3)}vh)` : '100%' }}
        >
          <video
            src={url}
            className="block w-full h-full object-cover"
            onLoadedMetadata={(e) => {
              const { videoWidth: w, videoHeight: h } = e.currentTarget
              if (w && h) setProporcion(w / h)
            }}
            controls
            playsInline
            preload={primera ? 'auto' : 'metadata'}
            controlsList="nodownload"
            onLoadedData={listo}
            onError={(e) => {
              listo?.()
              console.error('Video load error:', url, e)
            }}
          >
            <p className={`${tono.respaldo} p-4`}>
              Tu navegador no soporta este formato de video.
              <a href={url} className={`${tono.enlace} ml-2 underline`} target="_blank" rel="noopener noreferrer">
                Descargar video
              </a>
            </p>
          </video>
        </div>
      ) : (
        <img
          src={url}
          alt={(!enCarrusel && pie) ? '' : t('common.imageAlt', { n })}
          className={`w-full block rounded-xl ${forma}`}
          loading={primera ? 'eager' : 'lazy'}
          fetchPriority={primera ? 'high' : undefined}
          decoding="async"
          draggable={enCarrusel ? false : undefined}
          onLoad={listo}
          onError={listo}
        />
      )}
      {pie && !enCarrusel && (
        <figcaption className={`mt-3 max-w-[62ch] ${tono.texto} text-base leading-[1.6] [&_p+p]:mt-2`}>
          <Parrafos texto={pie} />
        </figcaption>
      )}
    </figure>
  )
}

function Carrusel({ items, tono, lang, pintar }) {
  const es = lang === 'es'
  const riel = React.useRef(null)
  const [actual, setActual] = React.useState(0)
  const alDeslizar = () => {
    const el = riel.current
    if (el?.clientWidth) setActual(Math.min(items.length - 1, Math.round(el.scrollLeft / el.clientWidth)))
  }
  const ir = (i) => {
    const el = riel.current
    const quieto = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    el?.scrollTo({ left: i * el.clientWidth, behavior: quieto ? 'auto' : 'smooth' })
  }
  const pie = enIdioma(items[actual].texto, lang)
  const boton = `w-11 h-11 shrink-0 grid place-items-center rounded-full border-2 active:scale-95 transition-colors disabled:opacity-30 disabled:pointer-events-none focus-visible:outline-2 focus-visible:outline-offset-2 ${tono.icono}`
  return (
    <div role="group" aria-roledescription={es ? 'carrusel' : 'carousel'} aria-label={es ? 'Galería' : 'Gallery'}>
      <div
        ref={riel}
        onScroll={alDeslizar}
        className="flex overflow-x-auto snap-x snap-mandatory rounded-xl overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {items.map((b, i) => (
          <div key={b.id ?? i} className="w-full shrink-0 snap-center snap-always self-center" inert={i !== actual}>
            {pintar(b, { enCarrusel: true })}
          </div>
        ))}
      </div>
      <div className="mt-3 flex items-start justify-between gap-4">
        <div className={`min-w-0 max-w-[62ch] pt-2 ${tono.texto} text-base leading-[1.6]`}>
          {pie && <Parrafos texto={pie} />}
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <span className={`${tono.aviso} text-base tabular-nums`} aria-live="polite">{actual + 1} / {items.length}</span>
          <button type="button" className={boton} disabled={actual === 0} onClick={() => ir(actual - 1)} aria-label={es ? 'Anterior' : 'Previous'}>
            <IconoTinta nombre="chevronIzq" tam={24} />
          </button>
          <button type="button" className={boton} disabled={actual === items.length - 1} onClick={() => ir(actual + 1)} aria-label={es ? 'Siguiente' : 'Next'}>
            <IconoTinta nombre="chevronDer" tam={24} />
          </button>
        </div>
      </div>
    </div>
  )
}

// `idioma`: la vista previa del CMS escoge cuál enseñar.
export default function ProjectGallery({ bloques, tono, alListo = () => {}, idioma }) {
  const { lang: delSitio } = useLanguage()
  const lang = idioma || delSitio
  const grupos = React.useMemo(() => agrupar(bloques), [bloques])
  const piezas = bloques.filter((b) => b.type !== 'text')
  const pintar = (b, extra = {}) => (
    <Pieza bloque={b} n={piezas.indexOf(b) + 1} primera={b === piezas[0]} alListo={alListo} tono={tono} lang={lang} {...extra} />
  )
  return grupos.map(({ tipo, items }, g) => {
    const key = items[0].id ?? g
    if (tipo === 'carrusel') return <Carrusel key={key} items={items} tono={tono} lang={lang} pintar={pintar} />
    if (tipo === 'par') {
      const conTexto = items.some((b) => b.type === 'text')
      return (
        <div key={key} className="grid gap-6 sm:gap-8 md:grid-cols-2">
          {items.map((b, i) => (b.type === 'text'
            ? <BloqueTexto key={b.id ?? i} bloque={b} tono={tono} lang={lang} enPar />
            : <React.Fragment key={b.id ?? i}>{pintar(b, { recorta: !conTexto })}</React.Fragment>))}
        </div>
      )
    }
    return items[0].type === 'text'
      ? <BloqueTexto key={key} bloque={items[0]} tono={tono} lang={lang} />
      : <React.Fragment key={key}>{pintar(items[0])}</React.Fragment>
  })
}
