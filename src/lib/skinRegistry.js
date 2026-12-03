// Registro de skins del personaje — fuente única de verdad para qué skins
// existen y cómo se aplican. Cada skin declara su ESTRATEGIA:
//   - 'recolor'  → usa los colores del customizer (characterColors.js). Base.
//   - 'glbSwap'  → cambia de modelo GLB. La dorada (characterGold.glb).
//   - 'shader'   → inyecta un shader animado (skinShaders.js) sobre el modelo
//                  base. Cambiar entre shader skins = escribir un uniform.
//
// Ownership se resuelve fuera (useSkinSystem):
//   - alwaysOwned: base, siempre.
//   - source 'gold_skin': flag del perfil (score ≥ 5000).
//   - achievementKey: logro/quest (sistema de achievements). Ver CHARACTER.md.

import { PALETA_INFERNO } from './paletaFuego.js'

export const SKINS = [
  {
    id: 'base',
    type: 'recolor',
    alwaysOwned: true,
    swatch: 'conic-gradient(from 210deg, #ff0000, #ffc500, #00ebff, #ff0000)',
    label: { en: 'Custom', es: 'Personalizada' },
  },
  {
    id: 'gold',
    // Shader procedural (modo 6) sobre el MISMO modelo base — ya NO swap de GLB.
    // Así la viñeta/anchors siguen al hueso de cabeza del modelo base (el GLB
    // dorado rompía el tracking → viñeta atorada en el centro).
    type: 'shader',
    shaderMode: 6,
    amount: 1.0,
    source: 'gold_skin',
    // Cuerpo/pelo = oro (shader); solo ojos + orb editables.
    editableColors: ['eyes', 'orb'],
    swatch: 'linear-gradient(135deg, #fff6c2 0%, #f2cf52 38%, #c79a23 70%, #8a6d1d 100%)',
    label: { en: 'Legendary Gold', es: 'Dorada Legendaria' },
    hint: {
      en: 'Score 5000 in the sphere game to earn it.',
      es: 'Anota 5000 en el juego de esferas para ganarla.',
    },
  },
  {
    id: 'oilslick',
    type: 'shader',
    shaderMode: 1,
    // amount 1.0 = albedo 100% procedural → el color del skin Custom no se
    // asoma por debajo (sin overlap). El banding toon igual lo sombrea.
    amount: 1.0,
    achievementKey: 'skin_oilslick',
    swatch: 'linear-gradient(135deg, #ff00cc 0%, #3333ff 30%, #00ffcc 55%, #ffcc00 80%, #ff00cc 100%)',
    label: { en: 'Oil Slick', es: 'Aceite Iridiscente' },
    hint: {
      en: 'Unlocked through a M.A.D.R.E. quest.',
      es: 'Se desbloquea completando una quest de M.A.D.R.E.',
    },
  },
  {
    id: 'hologram',
    type: 'shader',
    shaderMode: 2,
    amount: 1.0,
    achievementKey: 'skin_hologram',
    swatch: 'linear-gradient(135deg, #00eaff 0%, #7a5cff 50%, #00eaff 100%)',
    label: { en: 'Hologram', es: 'Holograma' },
    hint: {
      en: 'Unlocked through a M.A.D.R.E. quest.',
      es: 'Se desbloquea completando una quest de M.A.D.R.E.',
    },
  },
  {
    id: 'void',
    type: 'shader',
    shaderMode: 3,
    amount: 1.0,
    achievementKey: 'skin_void',
    // Stroke (outline) + ink lines en BLANCO: la superficie es casi negra, el
    // negro por default desaparecería. useSkinSystem lo pasa a setActiveSkinShader.
    lineColor: [1, 1, 1],
    // Ojos y orb SIEMPRE blancos y NO editables (cosmos monocromo). forcedColors
    // los fuerza en el render; editableColors:[] oculta sus pickers en el customizer.
    forcedColors: { eyes: '#ffffff', orb: '#ffffff' },
    editableColors: [],
    swatch: 'radial-gradient(circle at 32% 30%, #4a4a82 0%, #1a1a3a 45%, #05050f 80%)',
    label: { en: 'Void', es: 'Vacío' },
    hint: {
      en: 'Unlocked through a M.A.D.R.E. quest.',
      es: 'Se desbloquea completando una quest de M.A.D.R.E.',
    },
  },
  {
    id: 'slime',
    type: 'shader',
    shaderMode: 5,
    amount: 1.0,
    achievementKey: 'skin_slime',
    // Ojos morados neón forzados (look de la referencia); orb editable.
    forcedColors: { eyes: '#b026ff' },
    editableColors: ['orb'],
    swatch: 'linear-gradient(135deg, #b8ff2e 0%, #16e000 45%, #0a8a16 100%)',
    label: { en: 'Green Slime', es: 'Slime Verde' },
    hint: {
      en: 'Unlocked through a M.A.D.R.E. quest.',
      es: 'Se desbloquea completando una quest de M.A.D.R.E.',
    },
  },
  {
    id: 'pixel',
    type: 'shader',
    shaderMode: 7,
    amount: 1.0,
    achievementKey: 'skin_pixel',
    // El shader usa el color del customizer como base → head/hair siguen
    // siendo editables (única shader skin con las 4), solo se posterizan.
    editableColors: ['eyes', 'head', 'hair', 'orb'],
    swatch: 'repeating-conic-gradient(#e43b44 0% 25%, #8a2231 0% 50%) 0% 0% / 10px 10px',
    label: { en: 'Pixel Art', es: 'Pixel Art' },
    hint: {
      en: 'Score 500 points in the sphere game.',
      es: 'Anota 500 puntos en el juego de esferas.',
    },
  },
  {
    // INFERNO (antes Molten Lava; Oscar, 2026-11-16). El id y la llave del logro se
    // quedan: quien la tenía puesta o ganada no la pierde. Cuerpo de fuego en bandas
    // (skinShaders modo 4) y el mohawk en llamas (LlamaMano fuente="pelo"); la llama
    // de la mano y la del pelo toman la paleta del cuerpo (`fuego`). Llamas rojas o
    // azules (`variantesFuego`: characterSkin.js pone la paleta que se escogió).
    id: 'lava',
    type: 'shader',
    shaderMode: 4,
    amount: 1.0,
    achievementKey: 'skin_lava',
    forcedColors: { orb: PALETA_INFERNO[1], fuego: PALETA_INFERNO },
    variantesFuego: true,
    editableColors: ['eyes'],
    swatch: `radial-gradient(circle at 50% 42%, ${PALETA_INFERNO[3]} 0%, ${PALETA_INFERNO[2]} 30%, ${PALETA_INFERNO[1]} 58%, ${PALETA_INFERNO[0]} 100%)`,
    label: { en: 'Inferno', es: 'Inferno' },
    hint: {
      en: 'Unlocked through a M.A.D.R.E. quest.',
      es: 'Se desbloquea completando una quest de M.A.D.R.E.',
    },
  },
  {
    id: 'poltergeist',
    type: 'shader',
    shaderMode: 8,
    amount: 1.0,
    achievementKey: 'skin_poltergeist',
    // Ojos de fantasma, verde pálido que brilla; orb editable.
    forcedColors: { eyes: '#8cffb8' },
    editableColors: ['orb'],
    swatch: 'radial-gradient(circle at 34% 30%, #8dffc0 0%, #1fa865 30%, #0a4a2e 62%, #020f09 100%)',
    label: { en: 'Poltergeist', es: 'Poltergeist' },
    hint: {
      en: 'Some songs hide something at half speed.',
      es: 'Algunas canciones esconden algo a media velocidad.',
    },
  },
  {
    // CYBORG (Oscar, 2026-12-02: "tipo robot, inspirado en Terminator"). El cuerpo plateado con óxido es el
    // shader (modo 9); lo que cambia de forma (los picos de metal del mohawk, el ojo robot con su foco rojo y el
    // brazo derecho con pinza) son las piezas de `props` (accesorios.js, ponerCyborg), que se ven con la skin.
    id: 'cyborg',
    type: 'shader',
    shaderMode: 9,
    amount: 1.0,
    achievementKey: 'skin_cyborg',
    props: 'cyborg',
    // dos variantes (Oscar, 2026-12-02): Rusted y Mecha, con su color base, el secundario y el de las runas
    // (paletaCyborg.js; characterSkin.js pone la que se escogió)
    variantesCyborg: true,
    // el ojo que queda (el derecho) y el orb, editables
    editableColors: ['eyes', 'orb'],
    swatch: 'linear-gradient(135deg, #e6eef8 0%, #8f9db0 34%, #3a4659 56%, #8f9db0 66%, #b0501a 82%, #5e260c 100%)',
    label: { en: 'Cyborg', es: 'Cyborg' },
    // se gana en la tienda: gratis con el ticket oxidado (la terminal de la Cintiq) o en 9,999 USD
    hint: {
      en: 'An old computer keeps something for whoever knows the password.',
      es: 'Una computadora vieja guarda algo para quien sepa la contraseña.',
    },
  },
]

export function getSkin(id) {
  return SKINS.find((s) => s.id === id) || SKINS[0]
}

export function localizeSkin(skin, lang = 'en') {
  const L = (v) => (v && typeof v === 'object' ? (v[lang] ?? v.en) : v)
  return {
    ...skin,
    label: L(skin.label),
    hint: L(skin.hint),
  }
}
