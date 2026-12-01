// The Unemployed Alien, NPC de la home (components/alien/AlienNPC.jsx), y su charla
// (components/alien/DialogoAlien.jsx). Estado compartido sin three: App y el diálogo van en
// el chunk de entrada.
//
// El diálogo le avisa al NPC por `avisarAlien`:
//   { dialogo: true | false }   empieza / termina la charla (sin gestos sueltos ni globos)
//   { clip }                     toca ese clip (Hablar, Hablar_Animado, Hablar_Queja,
//                                Hablar_Cuenta, Saludo, Encogerse, Risa, Pensar…)
//   { mirar: 'skulley' | 'camara' }
// y `alien.hablaUltimo` es el performance.now() de la última letra que dijo.

// dónde aparece en la home (entre los portales de About y Tienda); de ahí sale a pasear (AlienNPC)
export const ALIEN_HOME = { x: 11.0, z: 3.6, alto: 2.7 }

export const alien = {
  hablaUltimo: 0,
  // Skulley está dentro de su radio (lo escribe AlienNPC): solo así se abre la charla
  cerca: false,
  // dónde está parado y hacia dónde ve (los de AlienNPC en HomeScene)
  pos: { x: 0, y: 0, z: 0 },
  rotY: 0,
  alto: 2.2,
  dialogo: false,
  // a media distancia o más cerca (lo escribe AlienNPC): picarlo abre su charla y Skulley camina hasta él
  alcance: false,
}

const oyentes = new Set()
export function escucharAlien(fn) {
  oyentes.add(fn)
  return () => oyentes.delete(fn)
}
export function avisarAlien(msg) {
  for (const fn of oyentes) {
    try { fn(msg) } catch { }
  }
}
