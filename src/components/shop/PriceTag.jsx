import React, { useLayoutEffect, useRef } from 'react'
import { useShopData } from '../../lib/shopDataContext.jsx'
import { formatAmount } from '../../lib/shopProduct.js'

// La mochila de Argus (lib/ticketMochila.js, `premio` del adapter): gratis con su ticket, con candado sin él
// y ya canjeada, tuya. Sin precio en ningún caso: no se compra con dinero.
const PREMIO = {
  gratis: { es: { palabra: 'Gratis', nota: 'Con tu ticket de la mochila' }, en: { palabra: 'Free', nota: 'With your backpack ticket' } },
  candado: { es: { palabra: 'Solo con ticket', nota: 'Gánalo con Argus en una partida de 1,000 puntos' }, en: { palabra: 'Ticket only', nota: 'Win it from Argus in a 1,000-point game' } },
  tuya: { es: { palabra: 'Ya es tuya', nota: 'Póntela en Inventario → Props' }, en: { palabra: 'Already yours', nota: 'Wear it from Inventory → Props' } },
  // la skin Cyborg (lib/shopProduct.js): con el ticket oxidado de la terminal, y ya tuya
  // (lo que da el ticket lo dice la cinta de arriba de la foto, CintaProducto)
  gratisOxidado: { es: { palabra: 'Gratis', nota: '' }, en: { palabra: 'Free', nota: '' } },
  tuyaSkin: { es: { palabra: 'Ya es tuya', nota: 'Póntela en Inventario → Skins' }, en: { palabra: 'Already yours', nota: 'Wear it from Inventory → Skins' } },
}
// La skin Cyborg sin ticket: siempre en USD (Oscar, 2026-12-02). Lo del ticket oxidado va en la cinta de arriba de
// la foto (CintaProducto), no en el precio.
export const precioFijo = (product) => (product?.precioFijo != null
  ? { amount: product.precioFijo, moneda: 'USD' }
  : null)
export const textoPremio = (product, lang) => PREMIO[product?.premio]?.[lang === 'en' ? 'en' : 'es'] || null

/**
 * Precio de una pieza: el monto grande y la moneda chica aparte. Debajo, si
 * hay, el precio tachado — el de comparación del CMS o, con golden ticket, el
 * de antes del descuento junto al porcentaje.
 *
 * Va en el mismo renglón que su botón: si la cifra no cabe en lo que le deja, se
 * achica en proporción hasta caber (Oscar, 2026-12-02: "el precio y el botón deben
 * estar en la misma línea pero no amontonados, haz el número del precio dinámico").
 */
export default function PriceTag({ amount, struck = null, pct = 0, size = 'md', className = '', gratis = null, fijo = null }) {
  const { currency } = useShopData()
  const cajaRef = useRef(null)
  const cifraRef = useRef(null)
  const texto = fijo ? `${fijo.amount}${fijo.moneda}` : gratis ? gratis.palabra : `${amount}${currency}`
  useLayoutEffect(() => {
    const caja = cajaRef.current
    const cifra = cifraRef.current
    if (!caja || !cifra) return undefined
    const ajustar = () => {
      cifra.style.fontSize = ''
      const cabe = caja.clientWidth
      if (!cabe) return
      // la moneda va en rem y no se achica: dos pasadas llegan
      for (let i = 0; i < 3 && cifra.scrollWidth > cabe + 0.5; i++) {
        const f = parseFloat(getComputedStyle(cifra).fontSize)
        cifra.style.fontSize = `${Math.max(12, f * (cabe / cifra.scrollWidth) * 0.98)}px`
      }
    }
    ajustar()
    if (typeof ResizeObserver === 'undefined') return undefined
    const ro = new ResizeObserver(ajustar)
    ro.observe(caja)
    return () => ro.disconnect()
  }, [texto, size])

  const clase = `shop-price ${size === 'lg' ? 'shop-price--lg' : size === 'sm' ? 'shop-price--sm' : ''}`
  if (fijo) {
    return (
      <div ref={cajaRef} className={`min-w-0 ${className}`}>
        <p ref={cifraRef} className={clase}>
          {formatAmount(fijo.amount)}
          <span className="shop-price__currency">{fijo.moneda}</span>
        </p>
      </div>
    )
  }
  // con el ticket de la mochila de Argus: la palabra en lugar del monto y, debajo, por qué
  if (gratis) {
    return (
      <div ref={cajaRef} className={`min-w-0 ${className}`}>
        <p ref={cifraRef} className={clase}>{gratis.palabra}</p>
        {gratis.nota ? <p className="mt-1 text-sm text-white/60">{gratis.nota}</p> : null}
      </div>
    )
  }
  return (
    <div ref={cajaRef} className={`min-w-0 ${className}`}>
      <p ref={cifraRef} className={clase}>
        {formatAmount(amount)}
        <span className="shop-price__currency">{currency}</span>
      </p>
      {struck ? (
        <p className="mt-1 text-sm text-white/50 tabular-nums">
          <span className="line-through decoration-[#e600ff] decoration-2">{formatAmount(struck)}</span>
          {pct > 0 && <span className="ml-2 font-bold text-[#e600ff]">−{pct}%</span>}
        </p>
      ) : null}
    </div>
  )
}
