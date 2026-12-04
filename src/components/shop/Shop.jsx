import React, { useEffect, useRef, useState } from 'react'
import { useLanguage } from '../../i18n/LanguageContext.jsx'
import { useShopCartCtx } from '../../lib/shopCartContext.jsx'
import { useShopData } from '../../lib/shopDataContext.jsx'
import { addProductToCart } from '../../lib/addToCart.js'
import ShopHero from './ShopHero.jsx'
import WelcomeNote from './WelcomeNote.jsx'
import FeaturedArtifact from './FeaturedArtifact.jsx'
import ProductGrid from './ProductGrid.jsx'
import ArchiveToast from './ArchiveToast.jsx'
import ArchiveTape from './ArchiveTape.jsx'
import ProductInspectModal from './ProductInspectModal.jsx'
import HelpLink from '../help/HelpLink.jsx'

// Shell de la tienda. Orquesta hero, featured, grid, toasts e inspect modal.
// El cart (botón + panel) es global — vive en App.jsx (y en MobileApp en el
// sitio de teléfono) y lee del ShopCartProvider.
export default function Shop({ initialSlug = null, onSlugChange }) {
  const { lang } = useLanguage()
  const cart = useShopCartCtx()
  const { products } = useShopData()
  const [inspecting, setInspecting] = useState(null)
  const rootRef = useRef(null)
  const gridSectionRef = useRef(null)

  // Abrir una pieza también cambia la URL a /lost-and-found-shop/{slug}: es la
  // página que Google indexa como producto (api/shop-prerender.php).
  const openPiece = (product) => {
    setInspecting(product)
    onSlugChange?.(product?.handle || null)
  }
  const closePiece = () => {
    setInspecting(null)
    onSlugChange?.(null)
  }

  // Otra parte del sitio abre una ficha (el pedido de la skin Cyborg con el ticket oxidado abre la de sus archivos):
  // `shop-open-piece` con { slug } o { requires } (el producto que pide ese logro).
  useEffect(() => {
    const abrir = (e) => {
      const d = e?.detail || {}
      const pieza = products.find((p) => (d.slug && p.handle === d.slug) || (d.requires && p.requires === d.requires))
      if (pieza) openPiece(pieza)
    }
    window.addEventListener('shop-open-piece', abrir)
    return () => window.removeEventListener('shop-open-piece', abrir)
  }, [products]) // eslint-disable-line react-hooks/exhaustive-deps

  // Deep link: la ficha se abre en cuanto llega el catálogo. Atrás/adelante
  // del navegador la cierran o la cambian.
  useEffect(() => {
    if (!initialSlug) {
      if (inspecting) setInspecting(null)
      return
    }
    if (inspecting?.handle === initialSlug) return
    const piece = products.find(p => p.handle === initialSlug)
    if (piece) setInspecting(piece)
  }, [initialSlug, products])

  // Añadir al carrito. Si el producto tiene opciones (Color/Size/etc.) y no
  // llega variantId, forzamos abrir el inspect para que el usuario elija —
  // agregar un default cuando los precios dependen de la variante es un bug.
  // El tope de stock y el aviso viven en addProductToCart.
  const handleAdd = (product, qty = 1, selectedOptions = null, variantId = null) => {
    if (!variantId && (product.hasOptions || product.donativo)) {
      openPiece(product)
      return
    }
    addProductToCart(cart, product, qty, selectedOptions, variantId)
  }

  // Inspeccionar = abrir modal
  const handleInspect = openPiece

  // CTA del hero: scroll al grid
  const handleHeroCta = () => {
    try {
      gridSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    } catch { }
  }

  // Cards animan via CSS-only stagger (index.css). Mantener la sección sin
  // efectos con scroll por ahora — los glitches de GSAP ScrollTrigger no
  // valen la pena vs el riesgo de dejar items invisibles.

  return (
    <div
      ref={rootRef}
      className="relative w-full min-h-screen text-white"
      data-shop-root
    >
      {/* H1 para Google, como el de Work; con una pieza abierta, el H1 es su
          nombre (ProductInspectModal). */}
      {!inspecting && (
        <h1 className="sr-only">
          {lang === 'es'
            ? 'Tiendita: arte original, impresiones y juguetes de Oscar Moctezuma'
            : 'Shop: original art, prints and toys by Oscar Moctezuma'}
        </h1>
      )}

      {/* Tape top */}
      <ArchiveTape lang={lang} />

      {/* Hero slideshow — a sangre completa */}
      <ShopHero lang={lang} onCtaClick={handleHeroCta} />

      {/* Los módulos ya no son bloques redondeados flotando sobre magenta:
          cada uno corre sobre el fondo casi-negro de la sección y define su
          propio ritmo vertical con su padding. Sin spacers intermedios. */}
      <WelcomeNote lang={lang} />

      {/* El selector de región/moneda ya no vive en el flujo de la página:
          es el chip fijo junto al carrito (App.jsx → RegionChip), así que
          sigue a mano con el grid scrolleado. */}

      <FeaturedArtifact
        lang={lang}
        onAdd={handleAdd}
        onInspect={handleInspect}
      />

      <div ref={gridSectionRef}>
        <ProductGrid lang={lang} onAdd={handleAdd} onInspect={handleInspect} />
      </div>

      {/* Qué implica comprar aquí (envíos, cancelaciones, devoluciones), a la
          vista al terminar de ver las piezas (LFPC art. 76 bis). El padding de
          abajo deja respirar el grid sobre la nav flotante del bottom. */}
      <div className="flex justify-center px-4 pt-6 pb-24 sm:pb-32">
        <HelpLink lang={lang} />
      </div>

      {/* Toast stack (el cart button + panel ahora son globales — viven en App.jsx) */}
      <ArchiveToast lang={lang} />

      {/* Inspect modal */}
      {inspecting && (
        <ProductInspectModal
          product={inspecting}
          lang={lang}
          onClose={closePiece}
          onAdd={handleAdd}
        />
      )}
    </div>
  )
}
