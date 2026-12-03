// Baja una imagen, la decodifica y saca su canal rojo, fuera del hilo principal (ver pisoPintado.js, cargarTextura).
// La imagen se voltea al decodificar: la textura que la recibe va con flipY apagado, como pide un DataTexture.
self.onmessage = async ({ data: { id, url } }) => {
  try {
    const blob = await (await fetch(url)).blob()
    const bmp = await createImageBitmap(blob, { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' })
    const { width, height } = bmp
    const lienzo = new OffscreenCanvas(width, height)
    const ctx = lienzo.getContext('2d', { willReadFrequently: true })
    ctx.drawImage(bmp, 0, 0)
    bmp.close()
    const rgba = ctx.getImageData(0, 0, width, height).data
    const rojo = new Uint8Array(width * height)
    for (let i = 0, j = 0; i < rojo.length; i += 1, j += 4) rojo[i] = rgba[j]
    self.postMessage({ id, rojo, width, height }, [rojo.buffer])
  } catch (e) {
    self.postMessage({ id, error: String(e?.message || e) })
  }
}
