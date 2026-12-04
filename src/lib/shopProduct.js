// Adapter: producto de /api/shop.php → shape que consume la UI de la tienda.
//
// La API manda cada producto con los dos idiomas y las dos monedas. Aquí se
// resuelve para UN idioma (nombres de opciones/valores, alt de imágenes) y
// UNA moneda (la de la región elegida). Si cambia el contrato de la UI, solo
// se toca este archivo.

// La UI trata 9999 como "sin límite" (no muestra contador ni tope de qty).
export const UNLIMITED_UNITS = 9999

function formatRecoveredDate(raw) {
  if (!raw) return ''
  const m = String(raw).match(/^(\d{4})-(\d{2})-(\d{2})/)
  return m ? `${m[1]}.${m[2]}.${m[3]}` : ''
}

const pick = (obj, base, lang) => obj?.[`${base}_${lang}`] || obj?.[`${base}_${lang === 'es' ? 'en' : 'es'}`] || ''

export function adaptProduct(p, { lang = 'es', currency = 'MXN', ticketMochila = null, alienLlego = false, ticketCyborg = null, logros = null } = {}) {
  // Con el ticket del juego vivo (public/api/game-rewards.php, ticketMochila 'available'), el producto de ese
  // premio sale en 0 y una pieza: el servidor lo vuelve a decidir en el checkout. Sin precio y sin ticket se
  // enseña con candado desde que llega el alien (alienLlego), y ya canjeado ('used'), como tuyo.
  const esPremio = p.reward === 'mochila'
  // La skin Cyborg (Oscar, 2026-12-02): se vende en 9,999 USD (siempre en USD: `precioFijo`) "or trade for an old
  // ticket": con el ticket oxidado de la terminal de la Cintiq sale gratis (sin los archivos) y, ya tuya, no se
  // vuelve a llevar. `requires`: solo se enseña a quien tiene ese logro (los archivos, para quien ya tiene la skin).
  const esCyborg = p.reward === 'cyborg'
  const propia = !!(p.unlocks && logros?.has?.(p.unlocks))
  // ya tuya, la skin no sale: queda un solo producto, el de los archivos (Oscar, 2026-12-02: "solo debe quedar un
  // solo item, no dos")
  const oculto = !!(p.requires && !logros?.has?.(p.requires)) || (esCyborg && propia)
  const gratis = (esPremio && ticketMochila === 'available') || (esCyborg && !propia && ticketCyborg === 'available')
  const priceKey = currency === 'MXN' ? 'price_mxn' : 'price_usd'
  const compareKey = currency === 'MXN' ? 'compare_mxn' : 'compare_usd'

  // Valores de opción: la variante guarda el valor canónico (EN); la UI ve el
  // del idioma activo. El mapa canónico→local se arma por posición de opción.
  const options = (p.options || []).map((o) => ({
    name: pick(o, 'name', lang),
    values: (o.values || []).map(v => (lang === 'es' ? (v.es || v.en) : (v.en || v.es))),
  }))
  const localValue = (optIndex, canonical) => {
    const val = p.options?.[optIndex]?.values?.find(v => v.en === canonical)
    if (!val) return canonical
    return lang === 'es' ? (val.es || val.en) : (val.en || val.es)
  }

  const variants = (p.variants || []).map((v) => {
    const selectedOptions = {}
    ;(v.option_values || []).forEach((canonical, i) => {
      if (options[i]) selectedOptions[options[i].name] = localValue(i, canonical)
    })
    const price = gratis ? 0 : (v[priceKey] != null ? Number(v[priceKey]) : null)
    const compare = v[compareKey] != null ? Number(v[compareKey]) : null
    const available = v.available // null = sin límite
    return {
      id: v.id,
      sku: v.sku || null,
      selectedOptions,
      // Sin precio en esta moneda la variante no se vende en esta región.
      availableForSale: (gratis || (price !== null && price > 0)) && (available === null || available > 0),
      quantityAvailable: available,
      price: price ?? 0,
      priceOriginal: compare !== null && price !== null && compare > price ? compare : null,
      currency,
      image: v.image_url || null,
    }
  })

  const priced = variants.filter(v => v.price > 0 || (gratis && v.availableForSale))
  const premio = esCyborg ? (propia ? 'tuyaSkin' : gratis ? 'gratisOxidado' : '')
    : !esPremio ? ''
      : gratis ? 'gratis'
        : priced.length ? ''
          : ticketMochila === 'used' ? 'tuya'
            : alienLlego ? 'candado' : ''
  const defaultVariant = variants.find(v => v.availableForSale) || priced[0] || variants[0] || null

  let unitsRemaining = 0
  for (const v of priced) {
    if (v.quantityAvailable === null) { unitsRemaining = UNLIMITED_UNITS; break }
    unitsRemaining += v.quantityAvailable
  }

  const title = pick(p, 'title', lang)
  const images = (p.images || []).map(img => ({ url: img.url, alt: pick(img, 'alt', lang) || title }))
  for (const v of variants) {
    if (v.image && !images.some(i => i.url === v.image)) images.push({ url: v.image, alt: title })
  }

  const cat = p.category
  return {
    id: p.id,
    handle: p.slug,
    archiveId: p.archive_id,
    defaultVariantId: defaultVariant?.id ?? null,
    options,
    variants,
    hasOptions: options.length > 0,
    title_en: p.title_en || p.title_es || '',
    title_es: p.title_es || p.title_en || '',
    description_en: p.description_en || p.description_es || '',
    description_es: p.description_es || p.description_en || '',
    category: cat?.slug || 'uncategorized',
    categoryLabel: cat ? pick(cat, 'name', lang) : '',
    categoryColor: cat?.color || null,
    price: defaultVariant?.price ?? 0,
    priceOriginal: defaultVariant?.priceOriginal ?? null,
    currency,
    image: images[0]?.url || '',
    images,
    recoveredDate: formatRecoveredDate(p.created_at),
    unitsRemaining,
    inStock: variants.some(v => v.availableForSale),
    // Ninguna variante tiene precio en la moneda de la región → no se ofrece ahí.
    sellableInRegion: !oculto && (priced.length > 0 || !!premio),
    featured: !!p.featured,
    kind: p.kind,
    digital: p.kind === 'digital' || !!p.unlocks,
    reward: p.reward || '',
    unlocks: p.unlocks || '',
    requires: p.requires || '',
    gratis,
    premio,
    // La cinta que corre arriba de la foto (CintaProducto; Oscar: "como un marquee en la parte superior… no en el
    // precio"): la skin sin ticket, con el ticket, y los archivos para quien ya la tiene
    cinta: esCyborg ? (gratis ? 'oxidadoTuyo' : 'oxidado') : p.requires === 'skin_cyborg' ? 'skinObtenida' : '',
    // En lugar de foto, en 3D dando vueltas (SkulleyCyborg3D): Mecha-Skulley y, desde el 2026-12-03, la mochila de
    // Argus (Oscar: "tenemos unas imágenes horrendas")
    modelo3d: esCyborg || p.requires === 'skin_cyborg' ? 'cyborg' : p.reward === 'mochila' ? 'mochila' : '',
    // la skin Cyborg se enseña siempre en USD (PriceTag `fijo`)
    precioFijo: esCyborg && !premio && p.variants?.[0]?.price_usd != null ? Number(p.variants[0].price_usd) : null,
    // y su precio en USD siempre, para las dos formas de llevársela de su ficha
    precioUsd: esCyborg && p.variants?.[0]?.price_usd != null ? Number(p.variants[0].price_usd) : null,
    // Donativo libre (Oscar, 2026-12-04: los archivos de Mecha-Skulley, "desde 100 dólares a la cantidad que el usuario
    // quiera"): desde y hasta cuánto en la moneda de la región; sus variantes son atajos de cantidad. Sin tickets.
    donativo: p.donation ? (currency === 'MXN'
      ? { min: Number(p.donation.min_mxn), max: Number(p.donation.max_mxn) }
      : { min: Number(p.donation.min_usd), max: Number(p.donation.max_usd) }) : null,
    edition: p.edition,
    editionSize: p.edition_size ?? null,
  }
}

export function findVariantBySelection(product, selectedOptions) {
  if (!product?.variants?.length || !selectedOptions) return null
  return product.variants.find(v => (
    Object.entries(selectedOptions).every(([k, val]) => v.selectedOptions?.[k] === val)
  )) || null
}

// Solo el monto ("$1,873"), para cuando la moneda se pinta aparte.
export function formatAmount(amount) {
  const n = Number(amount || 0)
  const formatted = n.toLocaleString('en-US', {
    minimumFractionDigits: Number.isInteger(n) ? 0 : 2,
    maximumFractionDigits: 2,
  })
  return `$${formatted}`
}

export function formatPriceWithCurrency(amount, currency = 'MXN') {
  return `${formatAmount(amount)} ${currency}`
}

// Etiqueta de edición para la ficha: "Pieza única · 1/1", "Tiraje de 50".
export function editionLabel(product, lang = 'es') {
  const es = lang === 'es'
  if (product?.edition === 'unique') return es ? 'Pieza única · 1/1' : 'One of one · 1/1'
  if (product?.edition === 'limited' && product.editionSize) {
    return es ? `Tiraje de ${product.editionSize}` : `Edition of ${product.editionSize}`
  }
  return null
}
