/**
 * La historia de un proyecto: sus bloques (texto, imagen, video) en el orden
 * en que se leen en el sitio. A la izquierda se ordenan, se acomodan y se
 * insertan en cualquier punto; a la derecha, la vista previa en vivo con el
 * mismo componente que pinta la ficha (ProjectGallery).
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { DndContext, closestCenter, KeyboardSensor, PointerSensor, useSensor, useSensors } from '@dnd-kit/core'
import { arrayMove, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import {
  Bars3Icon,
  CheckIcon,
  CloudArrowUpIcon,
  DocumentTextIcon,
  PencilSquareIcon,
  PhotoIcon,
  PlayIcon,
  PlusIcon,
  TrashIcon,
  XMarkIcon,
} from '@heroicons/react/24/solid'
import GalleryBlockEditor, { sendJson } from './GalleryBlockEditor'
import ProjectGallery, { agrupar, bloquesDeGaleria } from '../components/work/ProjectGallery'
import { TONOS } from '../components/work/ProjectDetail'

const ACCEPTED_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'video/mp4', 'video/webm']

const SERVER_ERRORS = {
  unauthorized: 'Tu sesión se cerró. Vuelve a iniciar sesión.',
  invalid_file_type: 'Este tipo de archivo no se puede subir',
  file_too_large: 'Pesa demasiado',
  not_found: 'Ya no existe',
}
const serverError = (code, fallback) => SERVER_ERRORS[code] || fallback

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`
const tap = 'max-sm:min-h-11'

const LAYOUTS = [
  { id: 'full', label: 'Completo', tip: 'Completo: todo el ancho' },
  { id: 'half', label: 'Mitad', tip: 'Mitad: dos seguidos van lado a lado' },
  { id: 'carousel', label: 'Carrusel', tip: 'Carrusel: los seguidos forman uno' },
]

// Ancho al que se pinta la vista previa: el de la ficha en escritorio. Luego se
// encoge a lo que mida la columna.
const PREVIEW_WIDTH = 1120

const SR_INSTRUCTIONS = {
  draggable:
    'Para mover un bloque, presiona la barra espaciadora. Cámbialo de lugar con las flechas y presiona la barra otra vez para soltarlo, o Escape para cancelar.',
}

const validateFile = (file) => {
  if (!ACCEPTED_TYPES.includes(file.type)) return 'Este tipo de archivo no se puede subir'
  const isVideo = file.type.startsWith('video/')
  if (file.size > (isVideo ? 50 : 10) * 1024 * 1024) return `Pesa demasiado (máximo ${isVideo ? '50 MB' : '10 MB'})`
  return null
}

const kindOf = (file) => (file.file_type === 'text' ? 'Texto' : file.file_type === 'video' ? 'Video' : 'Imagen')
const urlOf = (file) => (file.path?.startsWith('http') ? file.path : `/${file.path || file.file_path}`)

export default function StoryEditor({
  projectId,
  files = [],
  onFileUploaded,
  onFileRemoved,
  onFilesReordered,
  onFileUpdated,
  onEnsureProject, // Crea el borrador si todavía no hay proyecto
}) {
  const [isDragging, setIsDragging] = useState(false)
  const [uploading, setUploading] = useState([])
  const [errors, setErrors] = useState([])
  const [working, setWorking] = useState(false)
  const [savingOrder, setSavingOrder] = useState(false)
  const [selectMode, setSelectMode] = useState(false)
  const [selectedIds, setSelectedIds] = useState(new Set())
  const [toDelete, setToDelete] = useState(null) // null | [ids]
  const [deleting, setDeleting] = useState(false)
  const [editingId, setEditingId] = useState(null)
  const [draft, setDraft] = useState(null)
  const [insertAt, setInsertAt] = useState(null)
  const [view, setView] = useState('blocks') // en pantallas angostas
  const inputRef = useRef(null)
  const insertRef = useRef(null) // dónde entran los archivos que se elijan
  const projectIdRef = useRef(projectId)
  if (projectId) projectIdRef.current = projectId
  const filesRef = useRef(files)
  filesRef.current = files

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 3 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  )

  const fail = (name, error) => setErrors((prev) => [...prev, { name, error }])

  const ensureProject = async () => {
    if (!projectIdRef.current) projectIdRef.current = await onEnsureProject?.()
    if (!projectIdRef.current) throw new Error('No se pudo crear el proyecto')
    return projectIdRef.current
  }

  const saveOrder = async (list) => {
    const before = filesRef.current
    onFilesReordered?.(list)
    setSavingOrder(true)
    try {
      await sendJson('/api/upload.php?action=reorder', 'PUT', {
        orders: list.map((f, i) => ({ id: f.id, display_order: i + 1 })),
      })
    } catch (err) {
      onFilesReordered?.(before)
      fail('Orden', err.message)
    } finally {
      setSavingOrder(false)
    }
  }

  // El servidor agrega al final; si se pidió en medio, se mueven a su lugar.
  const place = async (added, at) => {
    if (!added.length) return
    const ids = new Set(added.map((f) => Number(f.id)))
    const rest = filesRef.current.filter((f) => !ids.has(Number(f.id)))
    if (at == null || at >= rest.length) return
    await saveOrder([...rest.slice(0, at), ...added, ...rest.slice(at)])
  }

  const uploadFile = async (file, id) => {
    const formData = new FormData()
    formData.append('file', file)
    formData.append('project_id', id)
    const tempId = `temp-${Date.now()}-${Math.random()}`
    setUploading((prev) => [...prev, { id: tempId, name: file.name }])
    try {
      const res = await fetch('/api/upload.php', { method: 'POST', credentials: 'include', body: formData })
      const data = await res.json()
      if (data.ok && data.file) {
        onFileUploaded?.(data.file, data.optimization || null)
        return data.file
      }
      fail(file.name, serverError(data.error, 'No se pudo subir'))
    } catch {
      fail(file.name, 'No se pudo conectar con el servidor')
    } finally {
      setUploading((prev) => prev.filter((u) => u.id !== tempId))
    }
    return null
  }

  const handleFiles = async (list, at = null) => {
    const valid = list.filter((file) => {
      const error = validateFile(file)
      if (error) fail(file.name, error)
      return !error
    })
    if (!valid.length) return
    setWorking(true)
    setInsertAt(null)
    try {
      const id = await ensureProject()
      const added = []
      for (const file of valid) {
        const up = await uploadFile(file, id)
        if (up) added.push(up)
      }
      await place(added, at)
    } catch (err) {
      fail('Subida', err.message)
    } finally {
      setWorking(false)
    }
  }

  const addText = async (at = null) => {
    setWorking(true)
    setInsertAt(null)
    try {
      const id = await ensureProject()
      const { file } = await sendJson('/api/upload.php?action=block', 'POST', { project_id: id }, 'No se pudo agregar')
      onFileUploaded?.(file, null)
      await place([file], at)
      openEditor(file.id)
    } catch (err) {
      fail('Texto', err.message)
    } finally {
      setWorking(false)
    }
  }

  const pickFiles = (at = null) => {
    insertRef.current = at
    inputRef.current?.click()
  }

  const openEditor = (id) => {
    setDraft(null)
    setEditingId(id == null ? null : Number(id))
  }

  const setLayout = async (file, layout) => {
    if (file.layout === layout) return
    onFileUpdated?.({ id: file.id, layout })
    try {
      await sendJson('/api/upload.php?action=block', 'PUT', { id: file.id, layout })
    } catch (err) {
      onFileUpdated?.({ id: file.id, layout: file.layout || 'full' })
      fail(kindOf(file), err.message)
    }
  }

  const executeDelete = async () => {
    setDeleting(true)
    for (const id of toDelete) {
      try {
        const res = await fetch(`/api/upload.php?id=${id}`, { method: 'DELETE', credentials: 'include' })
        const data = await res.json()
        if (data.ok) onFileRemoved?.(id)
        else fail('Bloque', serverError(data.error, 'No se pudo eliminar'))
      } catch {
        fail('Bloque', 'No se pudo conectar con el servidor')
      }
    }
    setDeleting(false)
    setToDelete(null)
    setSelectMode(false)
    setSelectedIds(new Set())
  }

  const toggleSelected = (id) => setSelectedIds((prev) => {
    const next = new Set(prev)
    if (!next.delete(id)) next.add(id)
    return next
  })

  const handleSortEnd = ({ active, over }) => {
    if (!over || active.id === over.id) return
    const from = files.findIndex((f) => f.id === active.id)
    const to = files.findIndex((f) => f.id === over.id)
    saveOrder(arrayMove(files, from, to))
  }

  const announcements = useMemo(() => {
    const posOf = (id) => files.findIndex((f) => f.id === id) + 1
    return {
      onDragStart: ({ active }) => `Tomaste el bloque ${posOf(active.id)} de ${files.length}.`,
      onDragOver: ({ active, over }) => (over ? `El bloque ${posOf(active.id)} va en la posición ${posOf(over.id)}.` : undefined),
      onDragEnd: ({ over }) => (over ? `Soltaste el bloque en la posición ${posOf(over.id)} de ${files.length}.` : 'Soltaste el bloque.'),
      onDragCancel: ({ active }) => `Cancelaste el movimiento. El bloque se queda en la posición ${posOf(active.id)}.`,
    }
  }, [files])

  // Qué bloques van juntos (un par o un carrusel): la barra magenta los une.
  const joined = useMemo(() => {
    const map = new Map()
    const all = files.map((f) => ({ id: f.id, layout: f.layout || 'full' }))
    for (const { tipo, items } of agrupar(all)) {
      if (tipo !== 'completo') items.forEach((b, i) => map.set(b.id, { first: i === 0, last: i === items.length - 1 }))
    }
    return map
  }, [files])

  const previewFiles = useMemo(
    () => files.map((f, i) => ({ ...f, ...(draft && Number(draft.id) === Number(f.id) ? draft : {}), display_order: i + 1 })),
    [files, draft]
  )

  const dropProps = {
    onDragEnter: (e) => { e.preventDefault(); setIsDragging(true) },
    onDragLeave: (e) => { e.preventDefault(); setIsDragging(false) },
    onDragOver: (e) => e.preventDefault(),
    onDrop: (e) => {
      e.preventDefault()
      setIsDragging(false)
      if (e.dataTransfer?.files?.length) handleFiles(Array.from(e.dataTransfer.files))
    },
  }

  return (
    <div className="space-y-4">
      <input
        ref={inputRef}
        type="file"
        multiple
        accept={ACCEPTED_TYPES.join(',')}
        className="hidden"
        onChange={(e) => {
          const list = Array.from(e.target.files || [])
          e.target.value = ''
          if (list.length) handleFiles(list, insertRef.current)
        }}
      />

      {errors.length > 0 && (
        <div className="space-y-2" role="alert">
          {errors.map((err, i) => (
            <div key={i} className="a-alert a-alert--danger items-center justify-between pl-4 pr-2 py-2">
              <span className="min-w-0 break-words"><strong className="font-bold">{err.name}:</strong> {err.error}</span>
              <button
                type="button"
                onClick={() => setErrors((prev) => prev.filter((_, j) => j !== i))}
                className="a-icon-btn a-icon-btn--sm border-transparent text-inherit max-sm:w-11 max-sm:h-11"
                aria-label="Cerrar aviso"
              >
                <XMarkIcon className="w-4 h-4" />
              </button>
            </div>
          ))}
        </div>
      )}

      {files.length > 0 && (
        <div className="a-tabs xl:hidden" role="tablist" aria-label="Historia del proyecto">
          {[['blocks', 'Bloques'], ['preview', 'Vista previa']].map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={view === id} className="a-tab" onClick={() => setView(id)}>{label}</button>
          ))}
        </div>
      )}

      <div className={files.length > 0 ? 'grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,27rem)] xl:items-start' : ''}>
        <div className={`min-w-0 space-y-4 ${view === 'preview' && files.length ? 'max-xl:hidden' : ''}`}>
          {files.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 min-h-9">
              <p className="a-meta">
                {selectMode
                  ? (selectedIds.size ? plural(selectedIds.size, 'seleccionado', 'seleccionados') : 'Elige los bloques que quieres eliminar')
                  : plural(files.length, 'bloque', 'bloques')}
                {savingOrder && <span role="status"> · Guardando orden…</span>}
              </p>
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  className={`a-btn a-btn--ghost a-btn--sm ${tap}`}
                  onClick={() => { setSelectMode((v) => !v); setSelectedIds(new Set()); openEditor(null); setInsertAt(null) }}
                >
                  {selectMode ? 'Cancelar' : 'Seleccionar'}
                </button>
                {selectMode && (
                  <>
                    <button
                      type="button"
                      className={`a-btn a-btn--ghost a-btn--sm ${tap}`}
                      onClick={() => setSelectedIds(selectedIds.size === files.length ? new Set() : new Set(files.map((f) => Number(f.id))))}
                    >
                      {selectedIds.size === files.length ? 'Quitar selección' : 'Seleccionar todos'}
                    </button>
                    <button
                      type="button"
                      disabled={!selectedIds.size || deleting}
                      className={`a-btn a-btn--danger a-btn--sm ${tap}`}
                      onClick={() => setToDelete([...selectedIds])}
                    >
                      <TrashIcon className="w-3.5 h-3.5" aria-hidden />
                      Eliminar ({selectedIds.size})
                    </button>
                  </>
                )}
              </div>
            </div>
          )}

          {toDelete && (
            <div className="a-alert a-alert--danger flex-col sm:flex-row sm:items-center sm:justify-between gap-3 p-4" role="alert">
              <div className="min-w-0">
                <p className="font-bold text-white">
                  {toDelete.length === 1
                    ? `¿Eliminar el bloque ${files.findIndex((f) => Number(f.id) === toDelete[0]) + 1}?`
                    : `¿Eliminar ${toDelete.length} bloques?`}
                </p>
                <p className="mt-1">Se borra del servidor y no se puede deshacer.</p>
              </div>
              <div className="flex flex-wrap items-center justify-end gap-3 self-end sm:self-auto shrink-0">
                <button type="button" onClick={() => setToDelete(null)} disabled={deleting} className={`a-btn a-btn--ghost a-btn--sm ${tap}`}>Cancelar</button>
                <button type="button" onClick={executeDelete} disabled={deleting} className={`a-btn a-btn--danger-solid a-btn--sm ${tap}`}>
                  <TrashIcon className="w-3.5 h-3.5" aria-hidden />
                  {deleting ? 'Eliminando…' : 'Eliminar'}
                </button>
              </div>
            </div>
          )}

          {files.length > 0 && (
            <DndContext
              sensors={sensors}
              collisionDetection={closestCenter}
              onDragStart={() => { openEditor(null); setInsertAt(null) }}
              onDragEnd={handleSortEnd}
              accessibility={{ announcements, screenReaderInstructions: SR_INSTRUCTIONS }}
            >
              <SortableContext items={files.map((f) => f.id)} strategy={verticalListSortingStrategy}>
                <ol className="a-card p-0">
                  {files.map((file, i) => (
                    <BlockRow
                      key={file.id}
                      file={file}
                      index={i}
                      group={joined.get(file.id)}
                      selectMode={selectMode}
                      selected={selectedIds.has(Number(file.id))}
                      editing={editingId === Number(file.id)}
                      inserting={insertAt === i}
                      busy={working}
                      onToggle={() => toggleSelected(Number(file.id))}
                      onEdit={() => openEditor(editingId === Number(file.id) ? null : file.id)}
                      onDelete={() => setToDelete([Number(file.id)])}
                      onLayout={(layout) => setLayout(file, layout)}
                      onInsert={() => setInsertAt(insertAt === i ? null : i)}
                      onAddText={() => addText(i)}
                      onAddFiles={() => pickFiles(i)}
                    >
                      <GalleryBlockEditor
                        block={file}
                        onDraft={setDraft}
                        onSaved={(saved) => { onFileUpdated?.(saved); openEditor(null) }}
                        onClose={() => openEditor(null)}
                      />
                    </BlockRow>
                  ))}
                </ol>
              </SortableContext>
            </DndContext>
          )}

          {uploading.map((file) => (
            <div key={file.id} className="a-inset flex items-center gap-3 px-3 py-2.5" role="status">
              <span className="a-spinner a-spinner--sm" aria-hidden />
              <span className="a-code flex-1 min-w-0 truncate">{file.name}</span>
              <span className="a-meta shrink-0">Subiendo…</span>
            </div>
          ))}

          {/* El final de la historia: aquí se sueltan archivos o se agrega un texto. */}
          <div
            {...dropProps}
            className={`flex flex-col items-center gap-3 px-4 py-7 text-center rounded-[var(--a-radius)] border-2 border-dashed transition-colors ${
              isDragging ? 'border-section-quests bg-[var(--a-accent-soft)]' : 'border-white/15 bg-[var(--a-surface-2)]'}`}
          >
            <CloudArrowUpIcon className={`w-9 h-9 pointer-events-none ${isDragging ? 'text-section-quests' : 'text-white/30'}`} aria-hidden />
            <p className="text-sm text-white/70 pointer-events-none">
              {isDragging ? 'Suéltalos para subirlos' : files.length ? 'Sigue la historia: arrastra archivos aquí o agrega un bloque' : 'Empieza la historia: arrastra archivos aquí o agrega un bloque'}
            </p>
            <AddButtons busy={working} onText={() => addText()} onFiles={() => pickFiles()} />
            <p className="a-help pointer-events-none">Imágenes de hasta 10 MB (se optimizan solas) · Videos MP4 o WebM de hasta 50 MB</p>
          </div>
        </div>

        {files.length > 0 && (
          <div className={`min-w-0 xl:sticky xl:top-6 ${view === 'blocks' ? 'max-xl:hidden' : ''}`}>
            <StoryPreview files={previewFiles} activeId={editingId} onPick={(id) => { setView('blocks'); if (!selectMode) openEditor(id) }} />
          </div>
        )}
      </div>
    </div>
  )
}

function AddButtons({ busy, onText, onFiles }) {
  return (
    <div className="flex flex-wrap items-center justify-center gap-3">
      <button type="button" disabled={busy} onClick={onText} className={`a-btn a-btn--secondary a-btn--sm ${tap}`}>
        <DocumentTextIcon className="w-3.5 h-3.5" aria-hidden />
        Texto
      </button>
      <button type="button" disabled={busy} onClick={onFiles} className={`a-btn a-btn--secondary a-btn--sm ${tap}`}>
        <PhotoIcon className="w-3.5 h-3.5" aria-hidden />
        Imágenes o video
      </button>
    </div>
  )
}

// Cada acomodo, dibujado en chiquito.
function LayoutGlyph({ id }) {
  const caja = 'h-2.5 rounded-[2px] bg-current'
  return (
    <span className="flex items-center gap-0.5 w-5" aria-hidden>
      {id === 'full' && <span className={`${caja} w-full`} />}
      {id === 'half' && <><span className={`${caja} flex-1`} /><span className={`${caja} flex-1`} /></>}
      {id === 'carousel' && <><span className="h-1.5 w-[3px] rounded-[1px] bg-current opacity-60" /><span className={`${caja} flex-1`} /><span className="h-1.5 w-[3px] rounded-[1px] bg-current opacity-60" /></>}
    </span>
  )
}

function BlockRow({
  file, index, group, selectMode, selected, editing, inserting, busy, children,
  onToggle, onEdit, onDelete, onLayout, onInsert, onAddText, onAddFiles,
}) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({
    id: file.id,
    attributes: { roleDescription: 'bloque que se puede mover' },
  })
  const isText = file.file_type === 'text'
  const title = file.title_es || file.title_en
  const text = file.text_es || file.text_en
  const kind = kindOf(file)
  const layout = file.layout || 'full'

  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition, zIndex: isDragging ? 20 : undefined }}
      className={`relative ${index ? 'border-t-2 border-white/10' : ''} ${isDragging ? 'bg-[var(--a-surface-3)] rounded-[var(--a-radius-sm)]' : ''}`}
    >
      {!selectMode && !isDragging && (
        <button
          type="button"
          onClick={onInsert}
          aria-expanded={inserting}
          aria-label={`Insertar antes del bloque ${index + 1}`}
          data-tip="Insertar aquí"
          className={`absolute left-1/2 -top-3.5 -translate-x-1/2 z-10 w-7 h-7 grid place-items-center rounded-full border-2 bg-[var(--a-surface)] transition-[opacity,color,border-color,rotate] focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--a-accent)] ${
            inserting
              ? 'rotate-45 border-section-quests text-section-quests'
              : 'border-white/20 text-white/70 hover:border-white hover:text-white [@media(hover:hover)]:opacity-0 hover:opacity-100'}`}
        >
          <PlusIcon className="w-3.5 h-3.5" aria-hidden />
        </button>
      )}
      {inserting && (
        <div className="pt-7 pb-4 px-4 border-b-2 border-white/10">
          <AddButtons busy={busy} onText={onAddText} onFiles={onAddFiles} />
        </div>
      )}

      <div className="relative flex flex-wrap items-center gap-x-3 gap-y-2 py-3 pl-3 pr-3 sm:pl-4">
        {/* Une a los que salen juntos en el sitio. */}
        {group && (
          <span
            className={`absolute left-0 w-1 bg-section-quests ${group.first ? 'top-3 rounded-t-full' : '-top-0.5'} ${group.last ? 'bottom-3 rounded-b-full' : 'bottom-0'}`}
            aria-hidden
          />
        )}

        {selectMode ? (
          <button
            type="button"
            role="checkbox"
            aria-checked={selected}
            aria-label={`Seleccionar bloque ${index + 1}`}
            onClick={onToggle}
            className={`w-6 h-6 shrink-0 rounded-md grid place-items-center border-2 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--a-accent)] ${
              selected ? 'bg-section-quests border-section-quests text-[var(--a-on-accent)]' : 'border-white/50 text-transparent'}`}
          >
            <CheckIcon className="w-4 h-4" />
          </button>
        ) : (
          <button
            type="button"
            ref={setActivatorNodeRef}
            {...attributes}
            {...listeners}
            aria-label={`Mover bloque ${index + 1}`}
            className="w-6 h-11 -mx-1 shrink-0 grid place-items-center rounded-md text-white/40 hover:text-white cursor-grab active:cursor-grabbing touch-none focus-visible:outline-2 focus-visible:outline-[var(--a-accent)]"
          >
            <Bars3Icon className="w-4 h-4" aria-hidden />
          </button>
        )}

        <button
          type="button"
          onClick={selectMode ? onToggle : onEdit}
          aria-expanded={selectMode ? undefined : editing}
          className="flex flex-1 basis-40 items-center gap-3 min-w-0 text-left rounded-[var(--a-radius-sm)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--a-accent)]"
        >
          <span className="relative w-[4.5rem] h-12 shrink-0 rounded-lg overflow-hidden grid place-items-center bg-[var(--a-surface-3)] text-white/50">
            {isText && <DocumentTextIcon className="w-5 h-5" aria-hidden />}
            {file.file_type === 'image' && <img src={urlOf(file)} alt="" loading="lazy" draggable="false" className="w-full h-full object-cover" />}
            {file.file_type === 'video' && (
              <>
                <video src={`${urlOf(file)}#t=1`} preload="metadata" muted playsInline tabIndex={-1} className="absolute inset-0 w-full h-full object-cover" />
                <PlayIcon className="relative w-5 h-5 text-white" aria-hidden />
              </>
            )}
          </span>
          <span className="min-w-0">
            <span className={`block text-sm font-semibold truncate ${isText && !title && !text ? 'text-white/50' : 'text-white'}`}>
              {isText ? (title || text || 'Texto vacío') : `${kind} ${index + 1}`}
            </span>
            {(isText ? title && text : true) && (
              <span className="a-meta block truncate">{text || 'Sin pie'}</span>
            )}
          </span>
        </button>

        {!selectMode && (
          <div className="flex items-center gap-2 ml-auto shrink-0">
            <div className="flex items-center rounded-full border-2 border-white/10 p-0.5" role="group" aria-label={`Acomodo del bloque ${index + 1}`}>
              {LAYOUTS.filter((l) => !(isText && l.id === 'carousel')).map((l) => (
                <button
                  key={l.id}
                  type="button"
                  aria-pressed={layout === l.id}
                  aria-label={l.label}
                  data-tip={l.tip}
                  onClick={() => onLayout(l.id)}
                  className={`h-7 max-sm:h-10 px-2 grid place-items-center rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-[var(--a-accent)] ${
                    layout === l.id ? 'bg-white text-[var(--a-bg)]' : 'text-white/40 hover:text-white'}`}
                >
                  <LayoutGlyph id={l.id} />
                </button>
              ))}
            </div>
            <button type="button" onClick={onEdit} aria-expanded={editing} aria-label={`Editar textos del bloque ${index + 1}`} data-tip={isText ? 'Editar texto' : 'Escribir el pie'} className="a-icon-btn a-icon-btn--sm max-sm:w-11 max-sm:h-11">
              <PencilSquareIcon className="w-4 h-4" />
            </button>
            <button type="button" onClick={onDelete} aria-label={`Eliminar bloque ${index + 1}`} data-tip="Eliminar" className="a-icon-btn a-icon-btn--sm a-icon-btn--danger max-sm:w-11 max-sm:h-11">
              <TrashIcon className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>
      {editing && !selectMode && children}
    </li>
  )
}

function StoryPreview({ files, activeId, onPick }) {
  const [lang, setLang] = useState('es')
  const [zoom, setZoom] = useState(0)
  const boxRef = useRef(null)
  const blocks = useMemo(() => bloquesDeGaleria(files), [files])

  useEffect(() => {
    const el = boxRef.current
    const ro = new ResizeObserver(() => { if (el.clientWidth) setZoom(el.clientWidth / PREVIEW_WIDTH) })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  // Al abrir un bloque, la vista previa va a él (solo se mueve su propia caja).
  const showActive = useCallback(() => {
    const box = boxRef.current
    const target = activeId != null && box?.querySelector(`[data-bloque="${activeId}"]`)
    if (!target) return
    const top = target.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop
    box.scrollTo({ top: top - box.clientHeight * 0.2, behavior: 'smooth' })
  }, [activeId])
  useEffect(showActive, [showActive])

  return (
    <div>
      <div className="flex items-center justify-between gap-3 min-h-9 mb-4">
        <p className="a-meta">Así se ve en el sitio</p>
        <div className="flex gap-2" role="group" aria-label="Idioma de la vista previa">
          {[['es', 'Español'], ['en', 'Inglés']].map(([id, label]) => (
            <button key={id} type="button" className="a-chip" aria-pressed={lang === id} onClick={() => setLang(id)}>{label}</button>
          ))}
        </div>
      </div>
      <div
        ref={boxRef}
        className="a-inset a-scroll overflow-y-auto overflow-x-hidden h-[70vh] xl:h-[calc(100vh-9rem)] bg-[#0a0510]"
        onClick={(e) => {
          if (e.target.closest('button, video, a')) return
          const id = e.target.closest('[data-bloque]')?.dataset.bloque
          if (id) onPick(id)
        }}
      >
        {zoom > 0 && (
          <div style={{ width: PREVIEW_WIDTH, zoom }} className="p-10 space-y-8 cursor-pointer">
            {blocks.length
              ? <ProjectGallery bloques={blocks} tono={TONOS.oscuro} idioma={lang} />
              : <p className="text-3xl text-white/50">Aquí va a salir la historia.</p>}
          </div>
        )}
      </div>
    </div>
  )
}
