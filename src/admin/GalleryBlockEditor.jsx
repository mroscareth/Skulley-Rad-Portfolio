/**
 * Los textos de un bloque de la historia de un proyecto, en los dos idiomas.
 * En un bloque de texto son título y texto; en una imagen o un video, el pie.
 * Lo que se escribe sale de inmediato en la vista previa (`onDraft`) y se
 * guarda con el botón.
 */

import React, { useEffect, useRef, useState } from 'react'
import { LanguageIcon } from '@heroicons/react/24/solid'

const ERRORS = {
  unauthorized: 'Tu sesión se cerró. Vuelve a iniciar sesión.',
  not_found: 'Este bloque ya no existe.',
  rate_limit: 'Hiciste muchas traducciones seguidas. Espera un minuto.',
}
const CONNECTION = 'No se pudo conectar con el servidor. Intenta de nuevo.'

export async function sendJson(url, method, body, fallback = 'No se pudo guardar. Intenta de nuevo.') {
  let data
  try {
    const res = await fetch(url, {
      method,
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    data = await res.json()
  } catch {
    throw new Error(CONNECTION)
  }
  if (!data.ok) throw new Error(ERRORS[data.error] || fallback)
  return data
}

const FIELDS = ['title_es', 'title_en', 'text_es', 'text_en']

export default function GalleryBlockEditor({ block, onDraft, onSaved, onClose }) {
  const isText = block.file_type === 'text'
  const [form, setForm] = useState(() => Object.fromEntries(FIELDS.map((k) => [k, block[k] || ''])))
  const [busy, setBusy] = useState(null) // null | 'save' | 'translate'
  const [error, setError] = useState(null)
  const firstRef = useRef(null)

  useEffect(() => {
    firstRef.current?.focus({ preventScroll: true })
    firstRef.current?.closest('li')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [])

  const change = (patch) => {
    const next = { ...form, ...patch }
    setForm(next)
    onDraft?.({ id: block.id, ...next })
  }

  const run = async (kind, fn) => {
    setBusy(kind)
    setError(null)
    try {
      await fn()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(null)
    }
  }

  const save = () => run('save', async () => {
    const data = await sendJson('/api/upload.php?action=block', 'PUT', { id: block.id, ...form })
    onSaved(data.file)
  })

  const translate = () => run('translate', async () => {
    const texts = Object.fromEntries([['title', form.title_es], ['text', form.text_es]].filter(([, v]) => v.trim()))
    const { translations = {} } = await sendJson('/api/translate.php', 'POST', { texts, from: 'es', to: 'en' }, 'No se pudo traducir. Intenta de nuevo.')
    change({
      ...(translations.title ? { title_en: translations.title } : {}),
      ...(translations.text ? { text_en: translations.text } : {}),
    })
  })

  const id = (key) => `bloque-${block.id}-${key}`

  return (
    <div className="px-3 sm:px-4 pt-1 pb-4 space-y-4">
      <div className="grid gap-4 md:grid-cols-2">
        {[['es', 'español'], ['en', 'inglés']].map(([l, name]) => (
          <div key={l} className="space-y-4 min-w-0">
            {isText && (
              <div>
                <label className="a-label" htmlFor={id(`title_${l}`)}>Título en {name}</label>
                <input
                  ref={l === 'es' ? firstRef : undefined}
                  id={id(`title_${l}`)}
                  lang={l}
                  className="a-input"
                  maxLength={200}
                  value={form[`title_${l}`]}
                  onChange={(e) => change({ [`title_${l}`]: e.target.value })}
                  // Enter aquí mandaría el formulario del proyecto.
                  onKeyDown={(e) => { if (e.key === 'Enter') e.preventDefault() }}
                />
              </div>
            )}
            <div>
              <label className="a-label" htmlFor={id(`text_${l}`)}>{isText ? 'Texto' : 'Pie'} en {name}</label>
              <textarea
                ref={!isText && l === 'es' ? firstRef : undefined}
                id={id(`text_${l}`)}
                lang={l}
                className="a-input"
                rows={isText ? 7 : 3}
                maxLength={5000}
                value={form[`text_${l}`]}
                onChange={(e) => change({ [`text_${l}`]: e.target.value })}
              />
            </div>
          </div>
        ))}
      </div>
      <p className="a-help">Deja un renglón vacío para separar párrafos. Si falta un idioma, el sitio enseña el otro.</p>

      {error && <div className="a-alert a-alert--danger" role="alert">{error}</div>}

      <div className="flex flex-wrap items-center justify-end gap-3">
        <button
          type="button"
          onClick={translate}
          disabled={Boolean(busy) || !(form.title_es.trim() || form.text_es.trim())}
          className="a-btn a-btn--ghost a-btn--sm max-sm:min-h-11 mr-auto"
        >
          <LanguageIcon className="w-3.5 h-3.5" aria-hidden />
          {busy === 'translate' ? 'Traduciendo…' : 'Traducir al inglés'}
        </button>
        <button type="button" onClick={onClose} disabled={busy === 'save'} className="a-btn a-btn--secondary a-btn--sm max-sm:min-h-11">
          Cancelar
        </button>
        <button type="button" onClick={save} disabled={Boolean(busy)} className="a-btn a-btn--primary a-btn--sm max-sm:min-h-11">
          {busy === 'save' ? 'Guardando…' : 'Guardar textos'}
        </button>
      </div>
    </div>
  )
}
