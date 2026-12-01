// El retrato en vivo de quien habla en los diálogos de cine (Oscar, 2026-12-01: "es casi imperceptible
// distinguir quién está diciendo qué, porque solo cambia el nombre"). Escogió el retrato en vivo: el
// personaje de verdad de la escena, grabado de frente por una segunda cámara (home/RetratoEnVivo.jsx) y
// copiado al lienzo del marco que pone el diálogo (drone/RetratoDialogo.jsx), encima de la caja de texto a
// la izquierda, con el nombre a su derecha arriba. Así se ven su cara del momento, la quijada de Argus al
// hablar, la pantalla de M.A.D.R.E., la skin y los props de Skulley, lo quemado… sin arte aparte.
//
// Este módulo es lo que comparten las dos mitades, sin three: a quién se graba, el lienzo donde se copia y
// los personajes que se pueden grabar (cada uno se registra desde su componente). Cada personaje tiene su
// color (la etiqueta, la sombra del globo y el fondo del marco).

export const COLOR_PERSONAJE = {
  madre: '#2fe6ff',   // el de su pantalla
  argus: '#ff5c93',
  alien: '#5cf0a8',
  skulley: '#f5ff00', // el amarillo de la marca, el que llevaban todos
}

export const retrato = {
  mostrado: null,     // a quién se graba (null: a nadie); lo decide el marco, que lleva la animación
  lienzo: null,       // el <canvas> del marco en el DOM
  personajes: {},     // quien → { raiz, contornos, alto, cabeza(v), centro(v), frente(v) }
  luz: null,          // la luz principal de la escena { luz, objetivo } (ToonKeyLight en HomeScene)
}

/**
 * Lo llama cada personaje desde su componente. `raiz`: lo que se dibuja (todo lo de adentro); `alto`: lo
 * que mide en el mundo; `cabeza(v)` / `centro(v)`: dónde está su cara y su centro en el mundo; `frente(v)`:
 * hacia dónde ve; `contornos`: los uniforms del grosor de su contorno (lib/contornoPantalla.js), que se
 * miden otra vez para la cámara del retrato.
 */
export function registrarPersonaje(quien, datos) {
  retrato.personajes[quien] = datos
  return () => { if (retrato.personajes[quien] === datos) delete retrato.personajes[quien] }
}

/** El marco enseña a `quien` (null: a nadie) en su lienzo. */
export function ponerRetrato(lienzo, quien) {
  retrato.lienzo = lienzo
  retrato.mostrado = quien || null
}

/** El diálogo se va: si el lienzo sigue siendo el suyo, ya no hay retrato. */
export function soltarRetrato(lienzo) {
  if (retrato.lienzo !== lienzo) return
  retrato.lienzo = null
  retrato.mostrado = null
}

if (typeof window !== 'undefined' && import.meta.env?.DEV) window.__retratoDialogo = retrato
