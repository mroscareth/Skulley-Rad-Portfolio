import React from 'react'
import { useShopData } from '../../lib/shopDataContext.jsx'
import { formatAmount } from '../../lib/shopProduct.js'

// La mochila de Argus (lib/ticketMochila.js, `premio` del adapter): gratis con su ticket, con candado sin él
// y ya canjeada, tuya. Sin precio en ningún caso: no se compra con dinero.
const PREMIO = {
  gratis: { es: { palabra: 'Gratis', nota: 'Con tu ticket de la mochila' }, en: { palabra: 'Free', nota: 'With your backpack ticket' } },
  candado: { es: { palabra: 'Solo con ticket', nota: 'Gánalo con Argus en una partida de 1,000 puntos' }, en: { palabra: 'Ticket only', nota: 'Win it from Argus in a 1,000-point game' } },
  tuya: { es: { palabra: 'Ya es tuya', nota: 'Póntela en Inventario → Props' }, en: { palabra: 'Already yours', nota: 'Wear it from Inventory → Props' } },
}
export const textoPremio = (product, lang) => PREMIO[product?.premio]?.[lang === 'en' ? 'en' : 'es'] || null

/**
 * Precio de una pieza: el monto grande y la moneda chica aparte. Debajo, si
 * hay, el precio tachado — el de comparación del CMS o, con golden ticket, el
 * de antes del descuento junto al porcentaje.
 */
export default function PriceTag({ amount, struck = null, pct = 0, size = 'md', className = '', gratis = null }) {
  const { currency } = useShopData()
  // con el ticket de la mochila de Argus: la palabra en lugar del monto y, debajo, por qué
  if (gratis) {
    return (
      <div className={`min-w-0 ${className}`}>
        <p className={`shop-price ${size === 'lg' ? 'shop-price--lg' : size === 'sm' ? 'shop-price--sm' : ''}`}>{gratis.palabra}</p>
        {gratis.nota ? <p className="mt-1 text-sm text-white/60">{gratis.nota}</p> : null}
      </div>
    )
  }
  return (
    <div className={`min-w-0 ${className}`}>
      <p className={`shop-price ${size === 'lg' ? 'shop-price--lg' : size === 'sm' ? 'shop-price--sm' : ''}`}>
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
