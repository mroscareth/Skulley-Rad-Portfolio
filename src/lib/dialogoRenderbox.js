// Lo que platican Skulley y M.A.D.R.E. cuando él se acerca a la Renderbox del claro (Oscar, 2026-11-25:
// "la Renderbox fue la primer workstation que compré… en esta computadora he hecho de todo: diseño,
// programación, gaming, modelos de AI locales, películas… siempre me ha molestado el sonido, comparable
// al camión de la basura. El soporte jamás pudo calibrar el software de los abanicos, así que lo tuve que
// hacer con AI: ahí podemos decir que M.A.D.R.E. lo solucionó").
//
// Tono (Oscar): halago, no queja. "No quiero beef con ellos, me encanta mi Renderbox": el ruido es de bestia que
// trabaja y lo de los ventiladores no culpa a nadie (el software de los abanicos ni siquiera es de Renderbox).
//
// La primera vez en la pestaña va la escena completa; después, cada vez que llega (Oscar: "¿no se disparan
// cada que vamos?"), una frase suelta de Skulley sin repetir la anterior, con un respiro (`cadaS`) para
// que dar vueltas junto a ella no la vuelva cantaleta. Apagada (de una patada) dice otra cosa. La escena
// completa es una conversación (lib/turnoGlobos.js): cada renglón pide turno con ella y nadie más habla
// hasta el último; si hay otra en curso, espera su turno. Un susto (`choque`) la corta. Skulley habla con el
// evento de sus globos (`speech-bubble-override`); M.A.D.R.E., con `avisarDron({ dice })` (DroneNPC), y si
// no puede hablar (en otra escena, enojada, jugando) la escena se acaba ahí. Sin three.

import { hablandoTexto, escucharChoque, abrirConversacion, cerrarConversacion } from './turnoGlobos.js'
import { avisarDron } from './droneNpc.js'

export const DIALOGO_RENDERBOX = {
  radio: 4.2,        // a qué distancia de la Renderbox (del centro, en unidades) arranca
  cadaS: 20,         // respiro mínimo entre frases sueltas (s); cada llegada dice algo
  esperaInicio: 12,  // cuánto espera a que el primer renglón empiece antes de rendirse (s)
  esperaSigue: 3,    // y los demás (ya con la palabra, el siguiente entra enseguida: si no, es que no pudo)
}

const GUION = {
  es: {
    escena: [
      { quien: 'skulley', t: 'Mi Renderbox: la primera workstation que compré.' },
      { quien: 'skulley', t: 'Aquí hice de todo: diseño, código, gaming, IA local y maratones de películas.' },
      { quien: 'skulley', t: 'Ruge como camión de la basura… y carga como uno.' },
      { quien: 'madre', t: 'Yo le ajusté la curva de los ventiladores, ya me tenía harta.' },
      { quien: 'skulley', t: 'Desde entonces ruge con estilo.' },
      { quien: 'madre', t: 'Y trabaja sin despertar a nadie.', cara: 'feliz' },
      // remate (Oscar): "esto no es publicidad pagada… pero si me quieren patrocinar, con gusto"
      { quien: 'madre', t: 'Aviso legal: esto no es publicidad pagada.' },
      { quien: 'skulley', t: '…pero si me quieren patrocinar, no me enojo.' },
    ],
    sueltas: [
      'Brrrrr… ahí viene el camión de la basura.',
      'Diseño, código, juegos y películas: esta bestia aguanta todo.',
      'Mi primera workstation, ruidosa pero mía.',
      'Esto no es publicidad pagada… Lo juro.',
      'Aquí rendericé más horas de las que dormí.',
      'Si las paredes hablaran… esta diría "brrrrr".',
      'Diseño de día, gaming de noche, y nunca se quejó.',
      'Aquí corrí mis primeros modelos de IA. Sí, yo solito cavé mi tumba.',
      'En invierno me calienta el cuarto. ¡Calefacción incluida sin costo extra!',
      'Ruge, pero nunca me dejó colgado en una entrega.',
      'Mi copiloto de todas las desveladas.',
      'Película, render y videojuego al mismo tiempo, y no es broma.',
      'Le dicen camión de la basura, yo le digo MI camión de la basura.',
      'Si suena así es porque está pensando.',
      'Cuando arranca, los vecinos saben que ya empecé a trabajar.',
      'No le toques los ventiladores, que ya quedaron perfectos.',
    ],
    apagada: [
      'Shhh. Hasta las bestias descansan.',
      'Shhh. Que duerma tantito.',
      'Ni la patees mucho, que es de la familia.',
    ],
  },
  en: {
    escena: [
      { quien: 'skulley', t: 'My Renderbox: the first workstation I ever bought.' },
      { quien: 'skulley', t: 'I did everything on it: design, code, gaming, local AI and movie marathons.' },
      { quien: 'skulley', t: 'It roars like a garbage truck… and hauls like one too.' },
      { quien: 'madre', t: 'I tuned its fan curve myself. I was sick of it.' },
      { quien: 'skulley', t: 'Now it roars with style.' },
      { quien: 'madre', t: 'And it works without waking anyone up.', cara: 'feliz' },
      { quien: 'madre', t: 'Legal notice: this is not paid advertising.' },
      { quien: 'skulley', t: '…but if they want to sponsor me, I won’t say no.' },
    ],
    sueltas: [
      'Brrrrr… here comes the garbage truck.',
      'Design, code, games and movies: this beast handles it all.',
      'My first workstation, loud but mine.',
      'This is not paid advertising… I swear.',
      'I\'ve rendered more hours here than I\'ve slept.',
      'If these walls could talk… this one would say "brrrrr".',
      'Design by day, gaming by night, and she never complained.',
      'I ran my first AI models here. Yep, I dug my own grave.',
      'In winter she heats my room. Free heating at no extra cost!',
      'She roars, but she never let me down on a deadline.',
      'My copilot for every all-nighter.',
      "Movie, render and video game at the same time, and I'm not kidding.",
      'They call her a garbage truck, I call her MY garbage truck.',
      'If she sounds like that, it\'s because she\'s thinking.',
      'When she starts up, the neighbors know I\'m working.',
      "Don't touch her fans, they're perfect now.",
    ],
    apagada: [
      'Shhh. Even beasts need to rest.',
      'Shhh. Let it sleep a little.',
      'Easy on the kicks, she\'s family.',
    ],
  },
}

// lo lee la página de revisión de diálogos (dialogos.html, solo en desarrollo)
export { GUION as GUION_RENDERBOX }

const LLAVE = 'skulley_renderbox_dialogo'
const st = { corriendo: false, ultimaSuelta: -Infinity, vista: leerVista(), ultima: -1 }
function leerVista() { try { return sessionStorage.getItem(LLAVE) === '1' } catch { return false } }
function marcarVista() { st.vista = true; try { sessionStorage.setItem(LLAVE, '1') } catch { } }

const ahora = () => performance.now() / 1000

function decirRenglon(quien, texto, cara, conversacion) {
  if (quien === 'skulley') {
    try { window.dispatchEvent(new CustomEvent('speech-bubble-override', { detail: { text: texto, conversacion } })) } catch { }
  } else {
    avisarDron({ dice: { texto, acercarse: true, cara, conversacion } })
  }
}

// Espera a que ese renglón exacto empiece y termine (el mismo personaje puede tener otra frase suya en
// medio). Regresa false si nunca empezó o hubo un susto.
function esperarRenglon(texto, cortado, espera) {
  return new Promise((listo) => {
    const desde = ahora()
    let empezo = false
    const id = setInterval(() => {
      if (cortado()) { clearInterval(id); listo(false); return }
      const h = hablandoTexto()
      if (!empezo) {
        if (h === texto) empezo = true
        else if (ahora() - desde > espera) { clearInterval(id); listo(false) }
        return
      }
      if (h !== texto) { clearInterval(id); listo(true) }
    }, 100)
  })
}

async function correrEscena(pasos) {
  st.corriendo = true
  let susto = false
  const quitar = escucharChoque(() => { susto = true })
  // con más de un renglón, una conversación: nadie se mete entre ellos (una frase suelta no la necesita)
  const conv = pasos.length > 1
    ? abrirConversacion({ nombre: 'renderbox', quien: ['skulley', 'madre'], espera: DIALOGO_RENDERBOX.esperaInicio, alCortar: () => { susto = true } })
    : null
  try {
    for (let i = 0; i < pasos.length; i++) {
      const paso = pasos[i]
      decirRenglon(paso.quien, paso.t, paso.cara, conv)
      const ok = await esperarRenglon(paso.t, () => susto, i === 0 ? DIALOGO_RENDERBOX.esperaInicio : DIALOGO_RENDERBOX.esperaSigue)
      if (!ok) break
    }
  } finally {
    quitar()
    cerrarConversacion(conv)
    st.corriendo = false
  }
}

/** Skulley llegó junto a la Renderbox. `prendida`: si está encendida. */
export function skulleyJuntoARenderbox({ lang = 'es', prendida = true } = {}) {
  if (st.corriendo) return
  const G = GUION[lang === 'en' ? 'en' : 'es']
  if (!prendida) {
    if (ahora() - st.ultimaSuelta < DIALOGO_RENDERBOX.cadaS) return
    st.ultimaSuelta = ahora()
    correrEscena([{ quien: 'skulley', t: G.apagada[Math.floor(Math.random() * G.apagada.length)] }])
    return
  }
  if (!st.vista) {
    marcarVista()
    st.ultimaSuelta = ahora()
    correrEscena(G.escena)
    return
  }
  if (ahora() - st.ultimaSuelta < DIALOGO_RENDERBOX.cadaS) return
  st.ultimaSuelta = ahora()
  // sin repetir hasta que salgan todas (una bolsa por idioma)
  const clave = lang === 'en' ? 'en' : 'es'
  if (!st.bolsa?.[clave]?.length) {
    st.bolsa = st.bolsa || {}
    st.bolsa[clave] = G.sueltas.map((_, k) => k).sort(() => Math.random() - 0.5)
    if (st.bolsa[clave][0] === st.ultima && st.bolsa[clave].length > 1) st.bolsa[clave].push(st.bolsa[clave].shift())
  }
  const i = st.bolsa[clave].shift()
  st.ultima = i
  correrEscena([{ quien: 'skulley', t: G.sueltas[i] }])
}

if (typeof window !== 'undefined' && import.meta.env?.DEV) {
  window.__dialogoRenderbox = {
    st,
    escena: (lang = 'es') => correrEscena(GUION[lang === 'en' ? 'en' : 'es'].escena),
    olvidar() { st.vista = false; st.ultimaSuelta = -Infinity; try { sessionStorage.removeItem(LLAVE) } catch { } },
  }
}
