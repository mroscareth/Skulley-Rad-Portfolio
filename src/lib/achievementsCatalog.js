// Catálogo de logros — metadata de display (título / descripción / icono / hint
// bloqueado) en EN/ES. La fuente de verdad del DESBLOQUEO vive en otro lado:
//   - source: 'achievement' → useAchievements() (backend user_achievements)
//   - source: 'gold_skin'   → userProfile.hasGoldSkin (flag de score ≥ el del Golden, 6,000)
//   - source: 'golden_ticket' → userProfile.hasGoldenTicket
//
// `live: true` marca logros que YA se desbloquean en el sitio hoy. Los marcados
// `live: false` son placeholders ("próximamente") — siempre se ven bloqueados
// hasta que se conecte el unlock correspondiente en el juego.

// Puntaje del juego de esferas que desbloquea la skin Pixel Art. Vive aquí
// (y no en App.jsx) porque lo usan el desbloqueo y el avance de Mi Cuenta.
export const PIXEL_SKIN_SCORE_THRESHOLD = 500

export const ACHIEVEMENTS = [
  {
    key: 'gold_skin',
    source: 'gold_skin',
    icon: '✨',
    live: true,
    title: { en: 'Legendary Gold Skin', es: 'Skin Dorada Legendaria' },
    description: {
      en: 'Scored 6,000+ in the sphere game and unlocked the gold skin.',
      es: 'Anotaste 6,000+ en el juego de esferas y desbloqueaste la skin dorada.',
    },
    hint: {
      en: 'Reach 6,000 points in the sphere game, the same score as the Golden Ticket.',
      es: 'Llega a 6,000 puntos en el juego de esferas, los mismos del Golden Ticket.',
    },
  },
  {
    key: 'golden_ticket',
    source: 'golden_ticket',
    icon: '🎫',
    live: true,
    // Silver (10 %) o Golden (35 %): game-tickets.php. La key se queda.
    title: { en: 'Store Ticket', es: 'Ticket de la tienda' },
    description: {
      en: 'Earned a discount ticket for one order in the store.',
      es: 'Ganaste un ticket de descuento para una compra de la tienda.',
    },
    hint: {
      en: 'Score 1,500 points in the sphere game for the Silver (10% off), or 6,000 for the Golden (35%).',
      es: 'Haz 1,500 puntos en el juego de esferas para el Silver (10 % de descuento), o 6,000 para el Golden (35 %).',
    },
  },
  {
    key: 'section6_unlocked',
    source: 'achievement',
    icon: '🌀',
    live: true,
    title: { en: 'Antimatter Portal', es: 'Portal de Antimateria' },
    description: {
      en: 'You crossed into SKULLEYGLYPH — the hidden runic section.',
      es: 'Cruzaste a SKULLEYGLYPH — la sección rúnica oculta.',
    },
    hint: {
      en: 'Find and cross the antimatter portal.',
      es: 'Encuentra y cruza el portal de antimateria.',
    },
  },
  {
    key: 'skin_oilslick',
    source: 'achievement',
    icon: '🛢️',
    live: true,
    title: { en: 'Oil Slick Skin', es: 'Skin Aceite Iridiscente' },
    description: {
      en: 'Unlocked the animated oil-slick skin.',
      es: 'Desbloqueaste la skin animada de aceite iridiscente.',
    },
    hint: {
      en: 'Eat the corrupted orb, cast its lightning, and knock two different-colored spheres into the same portal.',
      es: 'Cómete la esfera corrupta, lanza su rayo y mete dos esferas de distinto color al mismo portal.',
    },
  },
  {
    key: 'skin_hologram',
    source: 'achievement',
    icon: '📡',
    live: true,
    title: { en: 'Hologram Skin', es: 'Skin Holograma' },
    description: {
      en: 'Unlocked the animated hologram skin.',
      es: 'Desbloqueaste la skin animada de holograma.',
    },
    hint: {
      en: 'Visit all five sections and stay at least 15 seconds in each.',
      es: 'Visita las cinco secciones y permanece al menos 15 segundos en cada una.',
    },
  },
  {
    key: 'skin_void',
    source: 'achievement',
    icon: '🌌',
    live: true,
    title: { en: 'Void Skin', es: 'Skin Vacío' },
    description: {
      en: 'Unlocked the animated void skin.',
      es: 'Desbloqueaste la skin animada del vacío.',
    },
    hint: {
      en: 'Cross the antimatter portal into SKULLEYGLYPH.',
      es: 'Cruza el portal de antimateria hacia SKULLEYGLYPH.',
    },
  },
  {
    key: 'skin_slime',
    source: 'achievement',
    icon: '🧪',
    live: true,
    title: { en: 'Green Slime Skin', es: 'Skin Slime Verde' },
    description: {
      en: 'Unlocked the translucent green-slime skin (it drips!).',
      es: 'Desbloqueaste la skin de slime verde translúcido (¡gotea!).',
    },
    // Reto oculto: NO revelar dónde están las babosas. La UI añade el progreso X/5.
    hint: {
      en: 'Find and collect the 5 slime slugs hidden across the site.',
      es: 'Encuentra y junta las 5 babosas de slime escondidas en el sitio.',
    },
  },
  {
    key: 'skin_pixel',
    source: 'achievement',
    icon: '👾',
    live: true,
    title: { en: 'Pixel Art Skin', es: 'Skin Pixel Art' },
    description: {
      en: 'Unlocked the retro pixel-art skin.',
      es: 'Desbloqueaste la skin retro pixel art.',
    },
    hint: {
      en: 'Score 500 points in the sphere game.',
      es: 'Anota 500 puntos en el juego de esferas.',
    },
  },
  {
    key: 'skin_lava',
    source: 'achievement',
    icon: '🔥',
    live: true,
    title: { en: 'Inferno Skin', es: 'Skin Inferno' },
    description: {
      en: 'The lightning set you on fire: Skulley made of flames, mohawk included.',
      es: 'El rayo te prendió fuego: Skulley hecho de llamas, con todo y mohawk.',
    },
    hint: {
      en: 'Stand by a portal and let the corrupted orb\'s lightning bolt blow your character apart.',
      es: 'Párate junto a un portal y deja que el rayo de la esfera corrupta despiece a tu personaje.',
    },
  },
  {
    key: 'skin_poltergeist',
    source: 'achievement',
    icon: '👻',
    live: true,
    title: { en: 'Poltergeist Skin', es: 'Skin Poltergeist' },
    description: {
      en: 'Listened to the whole lobby song at half speed and unlocked the Poltergeist skin.',
      es: 'Escuchaste completa la canción del lobby a media velocidad y desbloqueaste la skin Poltergeist.',
    },
    hint: {
      en: 'Listen to the whole lobby song at half speed in the music player.',
      es: 'Escucha completa la canción del lobby a media velocidad en el reproductor.',
    },
  },
  {
    // La skin Cyborg (Oscar, 2026-12-02): la da el servidor al cambiar en la tienda el ticket oxidado (la terminal de
    // la Cintiq junto a la Renderbox, con la contraseña del About) o al pagarla.
    key: 'skin_cyborg',
    source: 'achievement',
    icon: '🤖',
    live: true,
    title: { en: 'Cyborg Skin', es: 'Skin Cyborg' },
    description: {
      en: 'Traded the rusty ticket from the old computer for the Cyborg skin: steel, rust, a red eye and a claw.',
      es: 'Cambiaste el ticket oxidado de la computadora vieja por la skin Cyborg: acero, óxido, un ojo rojo y una pinza.',
    },
    hint: {
      en: 'An old computer keeps something for whoever knows the password.',
      es: 'Una computadora vieja guarda algo para quien sepa la contraseña.',
    },
  },
  {
    // Desbloquea los lentes 3D en Customize → Props. Lo da App cuando el rayo de
    // la esfera corrupta le pega al drone de M.A.D.R.E. (evento 'madre-quemada').
    key: 'prop_lentes3d',
    source: 'achievement',
    icon: '👓',
    live: true,
    title: { en: '3D Glasses', es: 'Lentes 3D' },
    description: {
      en: "Hit M.A.D.R.E. with the corrupted orb's lightning and unlocked the 3D glasses.",
      es: 'Le diste a M.A.D.R.E. con el rayo de la esfera corrupta y desbloqueaste los lentes 3D.',
    },
    hint: {
      en: "There is something M.A.D.R.E.'s shield can't stop.",
      es: 'Hay algo que el escudo de M.A.D.R.E. no detiene.',
    },
  },
  {
    // Desbloquea la mochila de Argus en Customize → Props: con ella Skulley entiende al Unemployed Alien.
    // La da el servidor al llevársela de la tienda (gratis con el ticket de 1,000 puntos en una partida).
    key: 'prop_mochila',
    source: 'achievement',
    icon: '🎒',
    live: true,
    title: { en: "Argus's Backpack", es: 'Mochila de Argus' },
    description: {
      en: "Got Argus's backpack. Now you understand the Unemployed Alien.",
      es: 'Conseguiste la mochila de Argus. Ahora entiendes al Unemployed Alien.',
    },
    hint: {
      en: 'Score 1,000 points in one round and redeem the ticket in the shop.',
      es: 'Haz 1,000 puntos en una partida y canjea el ticket en la tienda.',
    },
  },
]

// Devuelve título/descr/hint resueltos al idioma dado.
export function localizeAchievement(a, lang = 'en') {
  const L = (v) => (v && typeof v === 'object' ? (v[lang] ?? v.en) : v)
  return {
    key: a.key,
    source: a.source,
    icon: a.icon,
    live: a.live,
    title: L(a.title),
    description: L(a.description),
    hint: L(a.hint),
  }
}
