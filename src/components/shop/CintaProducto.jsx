import React from 'react'

// La cinta que corre en la orilla de arriba de la foto de un producto (Oscar, 2026-12-02: lo del ticket oxidado "como
// un marquee en la parte superior… no en el precio"). La de agotado (SoldOutTape) pero recta: mismas franjas y letra.
// `product.cinta` lo pone el adaptador (lib/shopProduct.js).
const TEXTOS = {
  oxidado: { es: 'Gratis con un ticket oxidado (solo la skin)', en: 'Free with an old ticket (skin only)' },
  oxidadoTuyo: { es: 'Gratis con tu ticket oxidado (solo la skin)', en: 'Free with your old ticket (skin only)' },
  skinObtenida: { es: 'Skin obtenida: si donas, te llevas los archivos', en: 'Skin unlocked: donate and take the files' },
}

export const textoCinta = (product, lang) => TEXTOS[product?.cinta]?.[lang === 'en' ? 'en' : 'es'] || ''

// `seg`: segundos que tarda en pasar cada repetición del texto, a ~55 px/s (Oscar: a ~10 px/s "está muy lento"; a 170
// y a 270, "muy rápido")
export default function CintaProducto({ product, lang = 'es', tiles = 4, seg = 8, className = '' }) {
  const texto = textoCinta(product, lang)
  if (!texto) return null
  return (
    <div className={`shop-cinta pointer-events-none ${className}`} role="note" aria-label={texto}>
      <div className="shop-soldout-tape-inner" style={{ animationDuration: `${tiles * seg}s` }}>
        {[0, 1].map((seq) => (
          <React.Fragment key={seq}>
            {Array.from({ length: tiles }).map((_, i) => (
              <span key={i} className="shop-soldout-tape-text" aria-hidden="true">
                {texto} &nbsp;·&nbsp;
              </span>
            ))}
          </React.Fragment>
        ))}
      </div>
    </div>
  )
}
