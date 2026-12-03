import React from 'react'

// Una foto de producto o, si es un MP4 / WebM, un video corto en loop sin sonido (Oscar, 2026-12-02: la skin Cyborg
// animada en lugar de una foto fuera del estilo del sitio). El video lleva los mismos className y estilos que la foto.
export const esVideo = (url) => /\.(mp4|webm)(\?|#|$)/i.test(String(url || ''))

export default function MediaProducto({ src, alt = '', className = '', style, draggable, loading, ...resto }) {
  if (esVideo(src)) {
    return (
      <video
        src={src}
        className={className}
        style={style}
        aria-label={alt || undefined}
        autoPlay
        muted
        loop
        playsInline
        preload="metadata"
        disablePictureInPicture
      />
    )
  }
  return <img src={src} alt={alt} className={className} style={style} draggable={draggable} loading={loading} {...resto} />
}
