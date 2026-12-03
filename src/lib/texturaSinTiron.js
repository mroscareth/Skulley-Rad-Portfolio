import * as THREE from 'three'

// Texturas que se suben en cuanto llegan (con sus mipmaps, no en el primer cuadro que las dibuja) sin congelar
// un cuadro. Subir un <img> a WebGL lo vuelve a decodificar y convertir en el hilo principal: una de 4096 eran
// 450–630 ms en un cuadro (medido el 2026-12-03 en el Brave de Oscar, en un estado lento de la laptop; las del
// piso caían tres seguidas al entrar). Aquí la imagen se decodifica fuera del hilo como ImageBitmap (subirla de
// ahí, ~100 ms la de 4096) y, las de un canal (`rojo`, R8), un Worker saca el rojo y manda un arreglo (subirlo,
// ~19 ms). Comparado contra la subida de antes: de 16 millones de pixeles, ~80 difieren en 1 de 255
// (decodificadores distintos). El ImageBitmap sale ya volteado si la textura lo pedía (flipY) y la textura se
// queda con flipY apagado: así la orientación es la misma. Quien la crea puede ajustar flipY y colorSpace justo
// después (se leen al decodificar). Sin createImageBitmap, por el camino de siempre.

let worker = null
let siguienteId = 0
const pedidos = new Map()

function canalRojo(url) {
  return new Promise((resolve, reject) => {
    if (!worker) {
      worker = new Worker(new URL('./canalRojo.worker.js', import.meta.url), { type: 'module' })
      worker.onmessage = ({ data }) => {
        const p = pedidos.get(data.id)
        if (!p) return
        pedidos.delete(data.id)
        if (data.rojo) p.resolve(data)
        else p.reject(new Error(data.error || 'worker'))
        if (!pedidos.size) { try { worker.terminate() } catch { } worker = null }
      }
      worker.onerror = () => {
        for (const p of pedidos.values()) p.reject(new Error('worker'))
        pedidos.clear()
        try { worker.terminate() } catch { }
        worker = null
      }
    }
    siguienteId += 1
    pedidos.set(siguienteId, { resolve, reject })
    worker.postMessage({ id: siguienteId, url: new URL(url, location.href).href })
  })
}

const subir = (gl, t, alLista) => {
  t.needsUpdate = true
  try { gl?.initTexture?.(t) } catch { }
  alLista?.(t)
}

function conBitmap(gl, t, url, alLista) {
  fetch(url)
    .then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.blob() })
    .then((blob) => createImageBitmap(blob, {
      imageOrientation: t.flipY ? 'flipY' : 'from-image',
      premultiplyAlpha: t.premultiplyAlpha ? 'premultiply' : 'none',
      colorSpaceConversion: t.colorSpace === THREE.NoColorSpace ? 'none' : 'default',
    }))
    .then((bmp) => {
      t.image = bmp
      t.flipY = false
      subir(gl, t, alLista)
    })
    .catch(() => {
      new THREE.ImageLoader().load(url, (img) => { t.image = img; subir(gl, t, alLista) })
    })
}

/**
 * Una THREE.Texture que se llena sola. `rojo`: de un canal (R8, con mipmaps); en ese caso es un DataTexture.
 * `alLista(t)`: avisa cuando ya se subió.
 */
export function texturaSinTiron(gl, url, { rojo = false, alLista } = {}) {
  if (typeof createImageBitmap !== 'function') {
    const t = new THREE.TextureLoader().load(url, (tex) => subir(gl, tex, alLista))
    if (rojo) t.format = THREE.RedFormat
    return t
  }
  if (rojo && typeof Worker === 'function' && typeof OffscreenCanvas === 'function') {
    // Sin needsUpdate: three no la sube (ni su placeholder) hasta que llega el arreglo.
    const t = new THREE.DataTexture(null, 1, 1, THREE.RedFormat)
    t.unpackAlignment = 1
    t.generateMipmaps = true
    t.minFilter = THREE.LinearMipmapLinearFilter
    t.magFilter = THREE.LinearFilter
    canalRojo(url)
      .then(({ rojo: datos, width, height }) => {
        t.image = { data: datos, width, height }
        subir(gl, t, alLista)
      })
      .catch(() => {
        // Respaldo: el ImageBitmap entero (ya volteado), que three sube tomando el rojo como a una imagen
        // (`isDataTexture` en falso: si no, buscaría un arreglo). Un poco más lento, sin congelar tanto.
        fetch(url)
          .then((r) => r.blob())
          .then((blob) => createImageBitmap(blob, { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' }))
          .then((bmp) => {
            t.isDataTexture = false
            t.image = bmp
            subir(gl, t, alLista)
          })
          .catch(() => { })
      })
    return t
  }
  const t = new THREE.Texture()
  if (rojo) t.format = THREE.RedFormat
  conBitmap(gl, t, url, alLista)
  return t
}
