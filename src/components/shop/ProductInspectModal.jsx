import React, { useEffect, useMemo, useRef, useState } from 'react'
import useFocoModal from '../../hooks/useFocoModal.js'
import { createPortal } from 'react-dom'
import { findVariantBySelection, formatAmount } from '../../lib/shopProduct.js'
import { usePriceWithDiscount } from '../../lib/usePriceWithDiscount.js'
import ProductMeta from './ProductMeta.jsx'
import PriceTag, { textoPremio, precioFijo } from './PriceTag.jsx'
import SoldOutTape from './SoldOutTape.jsx'
import ProductDescription from './ProductDescription.jsx'
import HelpLink from '../help/HelpLink.jsx'
import IconoTinta from '../ui/IconoTinta.jsx'
import MediaProducto from './MediaProducto.jsx'
import CintaProducto from './CintaProducto.jsx'
import { AZUL_CYBORG } from './cyborgAzul.js'
import { useShopCartCtx } from '../../lib/shopCartContext.jsx'
import { useAuth } from '../../auth/authContext.js'

// Mecha-Skulley en 3D en lugar de foto (product.modelo3d): trae three, así que va aparte
const SkulleyCyborg3D = React.lazy(() => import('./SkulleyCyborg3D.jsx'))

// Detalle de una pieza. Misma anatomía que la card (DESIGN.md §14.6), en
// grande: nombre y línea de detalle arriba, descripción, opciones y ficha en
// medio, y abajo el precio a la izquierda con la acción a la derecha.
//
// Soporta variantes multi-opción (Color + Size, etc.): un grupo de chips por
// opción, y la variante exacta resuelve precio, stock e imagen.
//
// Lenguaje visual: SHOP v2 (§14). Sin monoespaciado, sin glows y sin
// eyebrows (§0.7).
export default function ProductInspectModal({ product, lang = 'en', onClose, onAdd }) {
  const [selectedOptions, setSelectedOptions] = useState({})
  const [qty, setQty] = useState(1)
  const [imageIndex, setImageIndex] = useState(0)
  // Donativo libre (product.donativo): lo que escribe el comprador, desde el mínimo; los chips de sus variantes son
  // atajos de cantidad
  const [monto, setMonto] = useState('')
  const [donando, setDonando] = useState(false)
  const [errorDon, setErrorDon] = useState(null)
  const cart = useShopCartCtx()
  const { getAccessToken, authenticated } = useAuth()
  const isEn = lang === 'en'
  const title = product ? (isEn ? product.title_en : product.title_es) : ''
  const description = product ? (isEn ? product.description_en : product.description_es) : ''

  // Variante activa resuelta por la selección. Si el producto no tiene opciones
  // reales, usamos la defaultVariant (primera disponible).
  const activeVariant = useMemo(() => {
    if (!product) return null
    if (!product.hasOptions) {
      return product.variants?.find(v => v.id === product.defaultVariantId) || product.variants?.[0] || null
    }
    // Verificar que TODAS las opciones del producto tengan selección.
    const allSelected = product.options.every(o => selectedOptions[o.name])
    if (!allSelected) return null
    return findVariantBySelection(product, selectedOptions)
  }, [product, selectedOptions])

  // Precio de la variante activa, fallback al producto.
  const displayPrice = activeVariant?.price ?? product?.price ?? 0
  const displayPriceOriginal = activeVariant?.priceOriginal ?? product?.priceOriginal ?? null

  // Si hay golden ticket activo, aplica el descuento sobre el precio unitario.
  const {
    finalPrice: unitFinalPrice,
    originalPrice: unitOriginalPrice,
    hasDiscount: ticketActive,
    pct: ticketPct,
  } = usePriceWithDiscount(displayPrice, displayPriceOriginal)

  // Galería: todas las imágenes del producto (dedupe de featured + images +
  // variant images, hecho en el adapter).
  const gallery = product?.images?.length ? product.images : (product?.image ? [{ url: product.image, alt: '' }] : [])
  const safeIndex = Math.min(imageIndex, Math.max(0, gallery.length - 1))
  const displayImage = gallery[safeIndex]?.url || ''
  const hasMultipleImages = gallery.length > 1 && !product?.modelo3d

  // Unidades disponibles (stock − lo apartado por checkouts abiertos). null en
  // la variante = sin límite (digitales, impresión bajo demanda).
  const variantUnits = activeVariant && typeof activeVariant.quantityAvailable === 'number'
    ? activeVariant.quantityAvailable
    : null
  const maxQty = variantUnits !== null ? variantUnits : 99

  // Sin precio en la moneda de la región la variante tampoco está a la venta:
  // el adapter lo resuelve en availableForSale.
  const isSoldOut = product && !product.premio && (
    activeVariant
      ? !activeVariant.availableForSale
      : !product.inStock
  )

  const tr = {
    detailsTitle: isEn ? 'Details' : 'Ficha',
    editionLabel: isEn ? 'Edition' : 'Edición',
    unique: isEn ? 'One of one · 1/1' : 'Pieza única · 1/1',
    editionOf: (n) => (isEn ? `Edition of ${n}` : `Tiraje de ${n}`),
    open: isEn ? 'Open edition' : 'Edición abierta',
    formatLabel: isEn ? 'Format' : 'Formato',
    digitalFormat: isEn ? 'Digital download' : 'Descarga digital',
    physicalFormat: isEn ? 'Physical, shipped to you' : 'Física, con envío',
    unitsLabel: isEn ? 'Available' : 'Disponibles',
    archiveIdLabel: isEn ? 'Archive ID' : 'ID de archivo',
    shipsLabel: isEn ? 'Ships in' : 'Sale en',
    shipsValue: isEn ? '7–10 business days' : '7 a 10 días hábiles',
    returnsLabel: isEn ? 'Returns' : 'Devoluciones',
    returnsPhysical: isEn ? '5 business days after delivery' : '5 días hábiles desde que lo recibes',
    returnsDigital: isEn ? 'Non-refundable' : 'Sin reembolso',
    // La skin Cyborg: las dos formas de llevársela, cada una con lo que da (Oscar: con el ticket, solo la skin, y
    // "queda muy confuso" entre los detalles: van aparte, antes de ellos)
    formasTitulo: isEn ? 'Two ways to get it' : 'Dos formas de llevártela',
    comprar: isEn ? 'Buy it' : 'Cómprala',
    comprarV: isEn ? 'The skin in the game, the rigged Blender file with textures and an STL to 3D print Skulley.' : 'La skin en el juego, el archivo de Blender riggeado con texturas y un STL para imprimir a Skulley en 3D.',
    cambiar: isEn ? 'Trade in an old ticket' : 'Cambia un ticket oxidado',
    cambiarV: isEn ? 'Just the skin in the game. The files are not included.' : 'Solo la skin en el juego. No incluye los archivos.',
    gratis: isEn ? 'Free' : 'Gratis',
    tienesUno: isEn ? 'You have one' : 'Tienes uno',
    qtyLabel: isEn ? 'Quantity' : 'Cantidad',
    addCta: isEn ? 'Add to cart' : 'Agregar al carrito',
    soldOutCta: isEn ? 'Sold out' : 'Agotado',
    candadoCta: isEn ? 'Ticket needed' : 'Necesitas el ticket',
    tuyaCta: isEn ? 'You have it' : 'Ya la tienes',
    pickCta: (name) => (isEn ? `Choose ${name.toLowerCase()}` : `Elige ${name.toLowerCase()}`),
    donarCta: isEn ? 'Donate' : 'Donar',
    donandoCta: isEn ? 'Opening checkout…' : 'Abriendo el pago…',
    otraCantidad: isEn ? 'Or another amount' : 'U otra cantidad',
    desde: (m) => (isEn ? `From ${m}` : `Desde ${m}`),
    hasta: (m) => (isEn ? `Up to ${m}` : `Hasta ${m}`),
    donFallo: isEn ? 'We couldn’t open the checkout. Try again in a moment.' : 'No se pudo abrir el pago. Intenta otra vez en un momento.',
    closeAria: isEn ? 'Close' : 'Cerrar',
    imageAria: (i) => (isEn ? `Image ${i}` : `Imagen ${i}`),
  }

  // Reset al abrir un producto distinto. NO depende de onClose — si lo
  // incluyéramos en deps, cada render del parent (identidad nueva de onClose)
  // re-ejecutaría este effect y pisaría la selección del usuario.
  useEffect(() => {
    if (!product) return
    const firstPick = product.variants?.find(v => v.availableForSale) || product.variants?.[0]
    setSelectedOptions(firstPick?.selectedOptions ? { ...firstPick.selectedOptions } : {})
    setQty(1)
    setImageIndex(0)
    setMonto(product.donativo ? String(Math.max(firstPick?.price || 0, product.donativo.min)) : '')
    setDonando(false)
    setErrorDon(null)
  }, [product])

  // en un donativo, escoger un chip pone su cantidad
  useEffect(() => {
    if (product?.donativo && activeVariant?.price) setMonto(String(Math.max(activeVariant.price, product.donativo.min)))
  }, [activeVariant?.id])

  // Cuando el usuario cambia de variante y esa variante tiene imagen asignada
  // en el CMS, saltamos a esa imagen. Si no tiene imagen propia, respetamos la
  // que el usuario está viendo.
  //
  // Sin autoplay: aquí se viene a VER la pieza, y una galería que cambia sola
  // cambia lo que estás mirando sin que lo pidas (heurística 03; ver también
  // DESIGN.md §14.9 sobre el autoplay).
  useEffect(() => {
    if (!activeVariant?.image || !gallery.length) return
    const idx = gallery.findIndex(g => g.url === activeVariant.image)
    if (idx >= 0) setImageIndex(idx)
  }, [activeVariant?.image])

  // Si el usuario tenía qty=5 y cambia a un color con solo 2 disponibles,
  // bajamos la qty al stock de ese color.
  useEffect(() => {
    if (variantUnits !== null && qty > variantUnits) {
      setQty(Math.max(1, variantUnits))
    }
  }, [variantUnits])

  // Escape — separado para que cambios en onClose no reseteen state. En
  // captura y con preventDefault: App también escucha Escape en window para
  // salir de la sección, y sin esto un Escape cerraba la ficha Y la tienda.
  // Las flechas pasan de foto, como en cualquier visor.
  useEffect(() => {
    if (!product) return
    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        onClose?.()
        return
      }
      if (gallery.length < 2) return
      const tag = e.target?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA') return
      if (e.key === 'ArrowRight') setImageIndex((i) => (i + 1) % gallery.length)
      if (e.key === 'ArrowLeft') setImageIndex((i) => (i - 1 + gallery.length) % gallery.length)
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [product, onClose, gallery.length])

  // Lock scroll del body mientras el modal está abierto — en mobile fullscreen
  // el scroll del section container detrás se seguía moviendo y se sentía raro.
  useEffect(() => {
    if (!product) return
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = prev }
  }, [product])

  const raizRef = useRef(null)
  useFocoModal(raizRef, !!product)

  if (!product) return null

  const selectOption = (optionName, value) => {
    setSelectedOptions((prev) => ({ ...prev, [optionName]: value }))
  }

  // Para cada valor de una opción, ¿resulta en una variante available si se
  // combina con las demás selecciones actuales? Si no, lo marcamos disabled.
  const isValueAvailable = (optionName, value) => {
    const tentative = { ...selectedOptions, [optionName]: value }
    const match = findVariantBySelection(product, tentative)
    // Si no hay match con selección completa, comprobar si ALGUNA variante
    // disponible tiene este value para esta opción (útil cuando faltan otras
    // selecciones).
    if (match) return match.availableForSale
    return product.variants.some(v => v.selectedOptions?.[optionName] === value && v.availableForSale)
  }

  const handleAdd = () => {
    if (isSoldOut) return
    if (product.hasOptions && !activeVariant) return
    const variantId = activeVariant?.id || product.defaultVariantId
    onAdd?.(product, qty, selectedOptions, variantId)
    onClose?.()
  }

  // El botón dice lo que falta o lo que va a pasar: qué opción elegir,
  // agotado, o agregar. El total ya lo dice el precio de al lado.
  const missingOption = product.hasOptions
    ? product.options.find(o => !selectedOptions[o.name])
    : null
  const bloqueada = product.premio === 'candado' || product.premio === 'tuya' || product.premio === 'tuyaSkin'
  const addDisabled = isSoldOut || bloqueada || (product.hasOptions && !activeVariant)
  const ctaLabel = product.premio === 'candado'
    ? tr.candadoCta
    : product.premio === 'tuya' || product.premio === 'tuyaSkin'
      ? tr.tuyaCta
      : isSoldOut
    ? tr.soldOutCta
    : missingOption
      ? tr.pickCta(missingOption.name)
      : tr.addCta
  const unitStruck = ticketActive ? unitOriginalPrice : displayPriceOriginal

  const don = product.donativo
  const montoNum = Number(monto)
  const montoValido = !!don && Number.isFinite(montoNum) && montoNum >= don.min && montoNum <= don.max
  const conMoneda = (m) => `${formatAmount(m)} ${product.currency}`
  const handleDonar = async () => {
    if (!montoValido || donando) return
    if (!authenticated) {
      try { window.dispatchEvent(new CustomEvent('auth-login-request')) } catch { }
      return
    }
    setDonando(true)
    setErrorDon(null)
    try {
      const authToken = await getAccessToken()
      window.location.href = await cart.donar({ variantId: activeVariant?.id || product.defaultVariantId, amount: Math.round(montoNum * 100) / 100, lang, authToken })
    } catch (err) {
      const p = err?.payload?.items?.find((x) => x.reason === 'donation_amount')
      if (err?.code === 'login_required') {
        try { window.dispatchEvent(new CustomEvent('auth-login-request')) } catch { }
        setErrorDon(null)
      } else setErrorDon(p ? tr.desde(conMoneda(p.min)) : tr.donFallo)
      setDonando(false)
    }
  }

  const editionValue = product.edition === 'unique'
    ? tr.unique
    : product.edition === 'limited' && product.editionSize
      ? tr.editionOf(product.editionSize)
      : tr.open
  // Disponibles solo cuando hay un número que decir: en una 1/1 la edición
  // ya lo dice, y "sin límite" no informa nada.
  const units = variantUnits !== null ? variantUnits : (product.unitsRemaining < 9999 ? product.unitsRemaining : null)
  const showUnits = !isSoldOut && product.edition !== 'unique' && units !== null

  // Portal a document.body: el modal se renderiza desde Shop.jsx, que vive
  // dentro del section-scroll de App.jsx (ese contenedor tiene opacity y
  // z-10, lo que crea un stacking context — todo adentro queda topado a z-10
  // globalmente, por más zIndex: 999999 que le pongas al modal). Al portalear
  // a document.body escapamos el stacking context y el zIndex inline sí
  // compite contra el UI global (portrait, music btn, hamburger).
  return createPortal(
    <div
      ref={raizRef}
      tabIndex={-1}
      className="fixed inset-0 flex items-stretch sm:items-center justify-center p-0 sm:p-4 lg:p-8 shop-inspect-enter outline-none"
      // Tiene que cubrir el retrato (999990) y el grupo flotante de música y
      // menú de mobile (999998): con la barra de compra pegada abajo, ese
      // grupo tapaba el botón. Mismo valor que el grupo; gana porque el
      // portal se monta al final del body. El cursor global (999999) sigue
      // encima.
      style={{ zIndex: 999998 }}
      // Clic fuera de la tarjeta = cerrar. El velo deja pasar el clic
      // (pointer-events-none): si lo atrapa, el target nunca es este fondo y
      // no cierra. Al presionar y no al soltar, para que seleccionar texto y
      // soltar afuera no lo cierre.
      onPointerDown={(e) => { if (e.target === e.currentTarget) onClose?.() }}
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      {/* Alpha <= /70 + blur fuerte: DESIGN.md §6.1 regla 2. */}
      <div className="absolute inset-0 bg-[#0a0510]/80 pointer-events-none" />

      <div className="shop-detail site-modal">
        <button
          type="button"
          onClick={onClose}
          className="absolute top-4 right-4 z-[10] w-11 h-11 grid place-items-center burbuja-vidrio"
          aria-label={tr.closeAria}
        >
          <IconoTinta nombre="cerrar" tam={30} />
        </button>

        <div className="flex-1 min-h-0 overflow-y-auto modal-scroll grid grid-cols-1 lg:grid-cols-[1.1fr_1fr]">
          {/* Foto. En desktop se queda fija mientras la columna de la derecha
              scrollea, así la pieza no se pierde de vista al elegir. */}
          <div className="shop-detail__media relative bg-[#150a1d] flex flex-col" style={product.modelo3d ? { background: AZUL_CYBORG } : undefined}>
            <div className="relative h-[46vh] sm:h-[52vh] lg:h-auto lg:flex-1 lg:min-h-0 overflow-hidden">
              {/* Mecha-Skulley en 3D sobre toda la columna, en su azul (Oscar: "para que toda la parte de la
                  izquierda se vea con el fondo azul, no como un cuadro"); gira solo y se arrastra */}
              {product.modelo3d && (
                <React.Suspense fallback={null}>
                  <SkulleyCyborg3D modelo={product.modelo3d} principal etiqueta={title} className="z-[1]" reserva={product.cinta ? 68 : 0} />
                </React.Suspense>
              )}
              <CintaProducto product={product} lang={isEn ? 'en' : 'es'} tiles={5} seg={10.5} className="shop-cinta--lg" />
              {/* `object-contain`: aquí se viene a ver la pieza ENTERA antes
                  de comprarla. Recortar es esconder lo que se vende (§14.7). */}
              {!product.modelo3d && <MediaProducto
                src={displayImage}
                alt={gallery[safeIndex]?.alt || title}
                className="absolute inset-0 w-full h-full object-contain p-4 sm:p-6 lg:p-8 z-[1]"
                draggable={false}
                key={displayImage}
              />}

              {hasMultipleImages && (
                <>
                  <button
                    type="button"
                    onClick={() => setImageIndex((i) => (i - 1 + gallery.length) % gallery.length)}
                    aria-label={isEn ? 'Previous image' : 'Imagen anterior'}
                    className="absolute left-3 top-1/2 -translate-y-1/2 z-[6] w-11 h-11 grid place-items-center burbuja-vidrio"
                  >
                    <IconoTinta nombre="chevronIzq" tam={30} />
                  </button>
                  <button
                    type="button"
                    onClick={() => setImageIndex((i) => (i + 1) % gallery.length)}
                    aria-label={isEn ? 'Next image' : 'Imagen siguiente'}
                    className="absolute right-3 top-1/2 -translate-y-1/2 z-[6] w-11 h-11 grid place-items-center burbuja-vidrio"
                  >
                    <IconoTinta nombre="chevronDer" tam={30} />
                  </button>
                </>
              )}

              {/* Marco grande: más repeticiones para que el loop sea seamless. */}
              {isSoldOut && <SoldOutTape label={tr.soldOutCta} tiles={12} />}
            </div>

            {/* Miniaturas en vez de puntos: se ve qué hay antes de pasar
                (heurística 06). */}
            {hasMultipleImages && (
              <div className="flex gap-2 px-4 sm:px-6 pb-4 sm:pb-6 overflow-x-auto no-native-scrollbar" role="tablist" aria-label={isEn ? 'Images' : 'Imágenes'}>
                {gallery.map((img, i) => (
                  <button
                    key={img.url || i}
                    type="button"
                    role="tab"
                    aria-selected={i === safeIndex}
                    aria-label={tr.imageAria(i + 1)}
                    onClick={() => setImageIndex(i)}
                    className="shop-thumb"
                  >
                    <MediaProducto src={img.url} alt="" className="w-full h-full object-contain" draggable={false} loading="lazy" />
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="flex flex-col">
            <div className="p-5 sm:p-8 lg:p-10 flex flex-col gap-6">
              <div className="pr-12">
                <h1 className="shop-detail__title">{title}</h1>
                <ProductMeta product={product} lang={lang} className="shop-meta--lg mt-2" />
              </div>

              <ProductDescription text={description} className="text-white/75 text-base leading-relaxed" />

              {/* Un grupo por opción real (Size, Color…). El label dice lo que
                  está elegido: no hay que deducirlo del chip relleno (H06). */}
              {product.options?.map((option) => (
                <fieldset key={option.name}>
                  <legend className="text-sm text-white/60 mb-3">
                    {option.name}
                    {selectedOptions[option.name] && (
                      <>: <span className="text-white font-bold">{selectedOptions[option.name]}</span></>
                    )}
                  </legend>
                  <div className="flex flex-wrap gap-2">
                    {option.values.map((value) => {
                      const isSelected = selectedOptions[option.name] === value
                      const available = isValueAvailable(option.name, value)
                      return (
                        <button
                          key={value}
                          type="button"
                          aria-pressed={isSelected}
                          onClick={() => selectOption(option.name, value)}
                          disabled={!available}
                          className={`shop-chip min-w-[52px] min-h-[44px] px-4 py-2 text-xs ${available ? '' : 'line-through opacity-30 cursor-not-allowed'}`}
                        >{value}</button>
                      )
                    })}
                  </div>
                </fieldset>
              ))}

              {/* Cantidad junto a las opciones: es otra elección de la compra,
                  y así la barra de abajo queda como la de la card. Un objeto del
                  juego es una sola pieza: sin cantidad. */}
              {/* El donativo: cualquier cantidad desde el mínimo (sin cantidad de piezas: es una) */}
              {don && (
                <fieldset>
                  <legend className="text-sm text-white/60 mb-3">{tr.otraCantidad}</legend>
                  <label className="inline-flex items-center gap-2 border-2 border-white/15 rounded-full pl-4 pr-3 min-h-[44px] focus-within:border-white/60">
                    <span className="text-white/60 font-bold">$</span>
                    <input
                      type="number"
                      inputMode="decimal"
                      min={don.min}
                      max={don.max}
                      step="1"
                      value={monto}
                      onChange={(e) => { setMonto(e.target.value); setErrorDon(null) }}
                      onKeyDown={(e) => { if (e.key === 'Enter') handleDonar() }}
                      aria-label={tr.otraCantidad}
                      aria-invalid={monto !== '' && !montoValido}
                      className="w-28 bg-transparent text-white font-bold text-base tabular-nums outline-none"
                    />
                    <span className="text-white/60 text-sm font-bold">{product.currency}</span>
                  </label>
                  <p className={`mt-2 text-xs ${monto !== '' && !montoValido ? 'text-red-400' : 'text-white/50'}`} aria-live="polite">
                    {montoNum > don.max ? tr.hasta(conMoneda(don.max)) : tr.desde(conMoneda(don.min))}
                  </p>
                </fieldset>
              )}

              {!don && !isSoldOut && !product.premio && !product.unlocks && (
                <fieldset>
                  <legend className="text-sm text-white/60 mb-3">{tr.qtyLabel}</legend>
                  <div className="inline-flex items-center border-2 border-white/15 rounded-full">
                    <button
                      type="button"
                      onClick={() => setQty((q) => Math.max(1, q - 1))}
                      disabled={qty <= 1}
                      className="w-11 h-11 grid place-items-center text-white hover:bg-white/10 rounded-full disabled:opacity-30 disabled:cursor-not-allowed active:scale-90"
                      aria-label={isEn ? 'Decrease quantity' : 'Reducir cantidad'}
                    >
                      <IconoTinta nombre="menos" tam={24} />
                    </button>
                    <span className="w-8 text-center text-white font-bold text-base tabular-nums" aria-live="polite">{qty}</span>
                    <button
                      type="button"
                      onClick={() => setQty((q) => Math.min(maxQty, q + 1))}
                      disabled={qty >= maxQty}
                      className="w-11 h-11 grid place-items-center text-white hover:bg-white/10 rounded-full disabled:opacity-30 disabled:cursor-not-allowed active:scale-90"
                      aria-label={isEn ? 'Increase quantity' : 'Aumentar cantidad'}
                    >
                      <IconoTinta nombre="mas" tam={24} />
                    </button>
                  </div>
                </fieldset>
              )}

              {/* La ficha informa, no decide: va después de lo que sí decide.
                  Sin "Recuperado" ni "Estatus" — la fecha de alta no ayuda a
                  comprar y el estado ya lo dicen el botón y la cinta. */}
              {product.reward === 'cyborg' && (
                <section aria-labelledby="shop-detail-formas">
                  <h3 id="shop-detail-formas" className="text-sm font-bold text-white mb-1">{tr.formasTitulo}</h3>
                  <ul>
                    <FormaRow titulo={tr.comprar} texto={tr.comprarV} precio={product.precioUsd != null ? `${formatAmount(product.precioUsd)} USD` : ''} />
                    <FormaRow
                      titulo={tr.cambiar}
                      texto={tr.cambiarV}
                      precio={tr.gratis}
                      nota={product.premio === 'gratisOxidado' ? tr.tienesUno : null}
                    />
                  </ul>
                </section>
              )}

              <section aria-labelledby="shop-detail-specs">
                <h3 id="shop-detail-specs" className="text-sm font-bold text-white mb-1">{tr.detailsTitle}</h3>
                <dl>
                  <SpecRow k={tr.editionLabel} v={editionValue} />
                  <SpecRow k={tr.formatLabel} v={product.digital ? tr.digitalFormat : tr.physicalFormat} />
                  {showUnits && (
                    <SpecRow
                      k={tr.unitsLabel}
                      v={<span className={units < 20 ? 'text-red-400' : ''}>{units}</span>}
                    />
                  )}
                  {/* Lo que pasa después de comprar, antes de decidir
                      (LFPC art. 76 bis). El detalle está en /help. */}
                  {!product.digital && <SpecRow k={tr.shipsLabel} v={tr.shipsValue} />}
                  <SpecRow k={tr.returnsLabel} v={product.digital ? tr.returnsDigital : tr.returnsPhysical} />
                  <SpecRow k={tr.archiveIdLabel} v={product.archiveId} />
                </dl>
                <HelpLink lang={lang} section={product.digital ? 'digital' : 'returns'} className="mt-4" />
              </section>
            </div>

            {/* Precio a la izquierda y la acción a la derecha, como en la
                card. Pegada abajo: en mobile sigue a mano mientras se lee. El
                precio es el total de lo que se va a agregar; sin desglose
                por unidad, que el selector de cantidad ya lo dice. */}
            <div className="sticky bottom-0 mt-auto bg-[#0d0714] border-t-2 border-white/10 px-5 sm:px-8 lg:px-10 py-4 flex items-center justify-between gap-4">
              {don ? (
                <PriceTag size="lg" className="flex-1" amount={montoValido ? montoNum : don.min} />
              ) : (
                <PriceTag
                  size="lg"
                  className="flex-1"
                  gratis={textoPremio(product, isEn ? 'en' : 'es')}
                  fijo={precioFijo(product)}
                  amount={unitFinalPrice * qty}
                  struck={unitStruck ? unitStruck * qty : null}
                  pct={ticketActive ? ticketPct : 0}
                />
              )}
              {don ? (
                <div className="shrink-0 flex flex-col items-end gap-1">
                  <button
                    type="button"
                    disabled={isSoldOut || !montoValido || donando}
                    onClick={handleDonar}
                    className="shop-btn shop-btn--primary min-h-[52px] px-6 text-sm"
                  >
                    {!donando && montoValido && <IconoTinta nombre="corazon" tam={26} className="shrink-0" />}
                    <span>{donando ? tr.donandoCta : tr.donarCta}</span>
                  </button>
                  {errorDon && <p role="alert" className="text-xs text-red-400 max-w-[16rem] text-right">{errorDon}</p>}
                </div>
              ) : (
                <button
                  type="button"
                  disabled={addDisabled}
                  onClick={handleAdd}
                  className="shop-btn shop-btn--primary shrink-0 min-h-[52px] px-6 text-sm"
                >
                  {!addDisabled && <IconoTinta nombre="carrito" tam={30} className="shrink-0" />}
                  <span>{ctaLabel}</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>,
    document.body
  )
}

// Una de las formas de llevarse la skin Cyborg: qué es y qué da a la izquierda, su precio a la derecha
function FormaRow({ titulo, texto, precio, nota = null }) {
  return (
    <li className="flex items-start justify-between gap-4 py-3 border-b border-white/10">
      <div className="min-w-0">
        <p className="text-white font-semibold text-sm sm:text-base">{titulo}</p>
        <p className="text-sm text-white/60 leading-snug mt-1">{texto}</p>
        {nota && <p className="text-sm text-amarillo font-semibold mt-1">{nota}</p>}
      </div>
      <p className="text-white font-semibold text-sm sm:text-base text-right whitespace-nowrap">{precio}</p>
    </li>
  )
}

function SpecRow({ k, v }) {
  return (
    <div className="flex items-center justify-between gap-4 py-3 border-b border-white/10">
      <dt className="text-sm text-white/55">{k}</dt>
      <dd className="text-white font-semibold text-sm sm:text-base text-right">{v}</dd>
    </div>
  )
}
