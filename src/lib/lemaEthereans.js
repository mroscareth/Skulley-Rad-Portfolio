// El lema del imperio con la voz de M.A.D.R.E. (Oscar, 2026-12-02): "Long live the Etherean Empire!", la contraseña de
// la terminal de la Cintiq, que se revela al picar "The Ethereans" en el About. Es su voz pregrabada en inglés
// (scripts/voz-madre/gen_lema.py, Kokoro como las de la historia) con su reverb al revés y la cadena robot ligera
// (historiaMadre.js, que se pide hasta que suena: es pesada). Sale por el bus de SFX (respeta la bocina) y baja la
// música mientras habla (tts-start / tts-stop, como el lector del blog).
import { getSfxBus } from './sfx.js'

// con la huella del mp3: si se rehace, cambiarla (el CDN guarda los mp3 horas)
export const LEMA_URL = `${import.meta.env.BASE_URL}voz/madre/kokoro-heart/lema-ethereans.mp3?v=42f2038e`
export const LEMA_TEXTO = 'Long live the etherean empire'

let listo = null // Promise<AudioBuffer> ya con su reverb al revés
let sonando = null

function cargar(ctx) {
  if (!listo) {
    listo = (async () => {
      const [{ conPreReverb }, datos] = await Promise.all([
        import('./historiaMadre.js'),
        fetch(LEMA_URL).then((r) => { if (!r.ok) throw new Error(`lema ${r.status}`); return r.arrayBuffer() }),
      ])
      const buf = await ctx.decodeAudioData(datos)
      return conPreReverb(ctx, buf)
    })()
    listo.catch(() => { listo = null })
  }
  return listo
}

/** Lo pide antes de que suene (al pasar el puntero), así el clic no espera la descarga. */
export function prepararLema() {
  const bus = getSfxBus()
  if (bus) cargar(bus.ctx).catch(() => { })
}

/** M.A.D.R.E. dice el lema. Si ya lo está diciendo, no lo encima. */
export async function decirLema() {
  if (sonando) return
  const bus = getSfxBus()
  if (!bus) return
  const { ctx, out } = bus
  try {
    if (ctx.state === 'suspended') await ctx.resume()
    const [buf, { fuenteDeVoz }] = await Promise.all([cargar(ctx), import('./historiaMadre.js')])
    const { source, limpiar } = fuenteDeVoz(ctx, buf, out)
    sonando = source
    try { window.dispatchEvent(new CustomEvent('tts-start')) } catch { }
    source.onended = () => {
      sonando = null
      limpiar()
      try { window.dispatchEvent(new CustomEvent('tts-stop')) } catch { }
    }
    source.start()
  } catch (e) {
    sonando = null
    if (import.meta.env.DEV) console.warn('[lema]', e)
  }
}
