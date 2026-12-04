// Lo que dice Argus en su escena del trato (components/ZoidianDialog.jsx).
// Es el que cuida la plaza y el dueño del juego de esferas: buscavidas, de
// "compa", se come las esferas con sal y limón y se le sale que las manda a su
// casa. Habla como cualquier cuate de aquí (Oscar, 2026-11-23: "más humanos,
// español mexicano, sin wording AI o extraño"). Lo que promete es lo que el juego
// hace hoy (lib/juegoEsferas.js, game-tickets.php): si cambia un número del juego,
// cambia aquí.
//
// Cada renglón: { t, accion?, cara?, mirar?, muestra?, quien? }. `quien: 'madre'`
// lo dice M.A.D.R.E. (su nombre en el globo, su bip y la cara del drone).
// accion, cara y mirar se le piden a Argus al empezar el renglón
// (lib/argusNpc.js); mirar 'portal' es el portal más cercano a él (lo resuelve el
// diálogo). muestra: lo que sale en pantalla junto al globo (el boleto, las
// teclas…), en ZoidianDialog.
//
// El saludo de las siguientes veces sale de lo que recuerda (`memoria`, en
// lib/argusNpc.js): si le dijiste "Ahora no" o cuánto hiciste en tu última
// partida. `semilla` (fija mientras dura la escena) escoge entre las variantes:
// el guion se vuelve a armar cuando llega el conteo de dorados y no debe cambiar
// el renglón a media lectura.

import { dialogoMadre } from './dialogoMadre.js'
import { finalVisto } from './cinematicaOfrenda.js'

const num = (n, lang) => Number(n || 0).toLocaleString(lang === 'es' ? 'es-MX' : 'en-US')

function fecha(iso, lang) {
  if (!iso) return ''
  const [y, m] = String(iso).split('-').map(Number)
  if (!y || !m) return ''
  return new Date(y, m - 1, 1).toLocaleDateString(lang === 'es' ? 'es-MX' : 'en-US', { day: 'numeric', month: 'long' })
}

// `humor` (lib/humorNpc.js, lo toma ZoidianDialog al abrir): 'regano' si lo
// dejaste hablando solo hace poco y 'perdon' la primera vez después de no hablarte;
// mandan sobre el saludo de la memoria.
//
// `datos`: { gold, silver, resetsAt, tactil, memoria, semilla, humor }. gold y silver
// traen score y pct; gold además left_this_month y monthly_cap (sin conteo, undefined).
export function dialogoArgus(lang, datos) {
  const { gold = {}, silver = {}, resetsAt = null, tactil = false, memoria = null, semilla = 0, humor = null } = datos || {}
  const es = lang === 'es'
  const g = num(gold.score, lang)
  const s = num(silver.score, lang)
  const cap = gold.monthly_cap || 10
  const quedan = gold.left_this_month
  const sinConteo = quedan === undefined || quedan === null
  const agotados = !sinConteo && quedan <= 0
  const gPct = gold.pct || 35
  const sPct = silver.pct || 10
  // de una lista, la que toque con la semilla (`k` separa listas distintas)
  const una = (lista, k = 0) => lista[Math.floor(((semilla + k * 0.618) % 1) * lista.length)] || lista[0]
  // cómo le fue la última vez: 'oro' | 'plata' | 'negativo' | 'poco' | null
  const p = memoria?.ultimo === 'jugo' && Number.isFinite(memoria.puntos) ? memoria.puntos : null
  const pTxt = num(p, lang)
  const nivel = p === null ? null
    : p >= (gold.score || 6000) ? 'oro'
      : p >= (silver.score || 1500) ? 'plata'
        : p < 0 ? 'negativo' : 'poco'
  const saludo = (linea) => [{ accion: 'Saludo', cara: 'feliz', ...linea }]

  if (es) {
    const stock = sinConteo
      ? { t: `Nomás hay ${cap} dorados al mes para todo el sitio, así que no te duermas.`, cara: 'sospecha', muestra: 'dorado' }
      : agotados
        ? { t: `Este mes ya se acabaron los dorados; el ${fecha(resetsAt, lang) || '1'} llegan más. Mientras, con ${g} te llevas el plateado.`, cara: 'encoge', muestra: 'dorado' }
        : { t: `Quedan ${quedan} de ${cap} este mes. Aguas, que vuelan.`, cara: 'sospecha', muestra: 'stock' }
    const otraVez = humor === 'regano' ? saludo(una([
      { t: '¿Ahora sí me vas a escuchar o me vuelves a dejar hablando solo como loco?', cara: 'sospecha' },
      { t: 'La otra vez me dejaste hablando solo. Estoy grandote y fuerte, pero también tengo sentimientos, ¿ok?', cara: 'furia' },
      { t: 'Yo te explico con gusto, pero si me vuelves a dejar hablando solo, te cobro la plática.', cara: 'aburrido' },
    ], 2))
      : humor === 'perdon' ? saludo(una([
        { t: 'Ya se me pasó, compa. ¿Qué onda?' },
        { t: 'Bueno, ya, borrón y cuenta nueva. ¿Trato?' },
      ], 2))
      : nivel === 'oro' ? saludo(una([
        { t: `¡Llegó el campeón! ${pTxt} puntos la otra vez, ¿vienes por más?`, cara: 'carcajada' },
        { t: '¡Llegó la leyenda, en carne y hueso! Bueno, en puro hueso pero igual de legendario, ¡felicidades, compa!', cara: 'feliz' },
        { t: '¡Compa, estás enfermo! En el buen sentido de la palabra: jugaste muy bien.', cara: 'feliz' },
        { t: '¡Aposté todo mi dinero a ti y ganaste! Una lástima que solo eran 20 pesitos.', cara: 'neutral' },
      ]))
      : nivel === 'plata' ? saludo({ t: `¡Quiúbole! ${pTxt} puntos la otra vez, nada mal. ¿Le subimos?` })
        : nivel === 'negativo' ? saludo(una([
          { t: 'La otra vez terminaste en negativo, compa, y eso ni queriendo se logra. ¿La revancha?', cara: 'sorpresa' },
          { t: '¿Felicidades? Te fue mal, pero por lo menos te divertiste, ¿verdad?', cara: 'apretados' },
          { t: 'Eres malísimo, compa, pero la práctica hace al maestro.', cara: 'feliz' },
          { t: 'Si alguien pregunta por qué eres tan malo en este juego, les diré que te lastimaste la rodilla, ¿ok?', cara: 'carcajada' },
          { t: '¿Sí sabías que los resultados son públicos, verdad? ¡Es hora de la revancha, compa!' },
        ]))
          : nivel === 'poco' ? saludo(una([
            { t: `¿La revancha? La otra vez hiciste ${pTxt} puntos. Yo sé que das para más.` },
            { t: `${pTxt} puntos la otra vez… Échale ganas, compa, tú puedes.`, cara: 'sospecha' },
          ]))
            : memoria?.ultimo === 'adios' ? saludo(una([
              { t: '¿Qué pasó, compa? ¿Ya lo consultaste con la almohada?', cara: 'sospecha' },
              { t: '¡Volviste! ¿Ahora sí le entras?' },
              { t: '¿Ya te animaste o nomás vienes a hacer bulto?', cara: 'sospecha' },
              { t: '¿Robando oxígeno de nuevo, o ahora sí juegas?', cara: 'furia' },
            ]))
              : saludo(una([
                { t: '¡Regresaste, compi! Las esferas no se van a meter solas, acuérdate.' },
                { t: '¡Quiúbole, compa! Ya me anda dando hambre, ¿me ayudas con eso?', cara: 'feliz' },
                { t: '¡Mi compa! ¿Ahora sí jugamos o no?' },
                { t: '¡Carnalito mío, nos falta uno para el equipo y el equipo es de uno, y tú eres el capitán!', cara: 'feliz' },
              ]))
    return {
      nombre: 'Argus',
      trato: [
        { t: '¡Quiúbole, compa! Soy Argus, el que cuida este changarro.', accion: 'Saludo', cara: 'feliz' },
        { t: 'No sé de dónde salen estas esferas, pero con sal, limón y chilito saben deliciosas.', cara: 'sospecha' },
        { t: 'Te propongo un trato: tú las metes en los portales y se van derechito a mi cas… digo, al vacío.', accion: 'Trato', cara: 'sospecha' },
        { t: 'Cada una va al portal de su color. Tienes 60 segundos, y cada vez que le atinas te ganas más tiempo.', accion: 'Senalar', mirar: 'portal', muestra: 'reloj' },
        { t: `Y yo te consigo un descuento con M.A.D.R.E.: si haces ${g} puntos, te llevas el boleto dorado. ${gPct} % en la tienda.`, accion: 'Presumir', cara: 'feliz', muestra: 'dorado' },
        stock,
      ],
      otraVez,
      pregunta: '¿Trato?',
      preguntaOtra: '¿Entonces qué, le entras o le sacas?',
      opciones: {
        jugar: '¡Trato hecho! A jugar',
        como: '¿Cómo se juega?',
        premios: '¿Qué me gano?',
        cosas: '¿Tienes algo de Skulley?',
        adios: 'Ahora no',
      },
      // Las cosas de Skulley que tiene él (lib/misionesOfrenda.js; textos de Oscar del 2026-11-26): se las
      // robó a M.A.D.R.E. antes de que las vendiera en la tienda, porque le gustaron, pero no les halla el uso
      // (él también es creación de ella). Cree que ella no se dio cuenta; ella sí sabe (dialogoMadre.js,
      // cosas). De una en una, con la condición clara. La entrega usa `zoidian.ofrenda.<id>`
      // (LanguageContext), igual que en su globo.
      cosas: {
        intro: [
          { t: '¿Cosas de Skulley? Shhh, compa, no tan fuerte.', accion: 'Encogerse', cara: 'sospecha' },
          { t: 'Te cuento, pero no le digas a la jefa: le volé dos cositas antes de que las pusiera a la venta en la tienda.', cara: 'sospecha' },
          { t: 'Me gustaron un chorro, nomás que no les hallo el uso, será cosa de humanos.', accion: 'Encogerse', cara: 'encoge' },
          { t: 'La jefa dice que quiere traer a Skulley del más allá con una ofrenda. Yo no creo en esas cosas, pero si te sirven, te las paso.', cara: 'neutral' },
          { t: 'Eso sí, aquí todo es trato, y ni una palabra a la jefa, ¿eh?', accion: 'Trato', cara: 'sospecha' },
        ],
        pistas: {
          cerillos: [
            { t: 'Primero, sus cerillos: se los regaló su novia y nomás prendió uno. ¿Para qué guardas cerillos si no los vas a prender? Humanos…', accion: 'Presumir', cara: 'encoge' },
            { t: 'Te los paso cuando me enseñes que no le tienes miedo a la lumbre.', cara: 'sospecha' },
            { t: 'Quémame unos 30 pétalos naranjas del camino con tu bola de fuego. Tranquilo, vuelven a salir solos… creo.', accion: 'Senalar', cara: 'sospecha' },
          ],
          almohada: [
            { t: 'Lo último que tengo es su almohada: decía que ahí se le ocurrían sus mejores ideas. Yo la probé y nomás me dio sueño.', cara: 'feliz' },
            { t: 'Esa sí te la cobro caro: mil puntos en una partida de las esferas, ni uno menos.', accion: 'Trato', cara: 'sospecha' },
            { t: 'Y no me veas así, que yo no hago las reglas. Bueno, sí, pero esta me encanta.', accion: 'Risa', cara: 'carcajada' },
          ],
        },
        recuerda: 'Aquí sigo escondiendo {cosa}, compa, te repito el trato.',
        cosa: { cerillos: 'los cerillos', almohada: 'la almohada' },
        fin: [{ t: 'Ya te di lo que le volé… digo, lo que rescaté. Lo demás lo tiene la jefa: pregúntale qué dejó Skulley.', cara: 'feliz', accion: 'Presumir' }],
        // las palabras de Oscar (2026-11-26)
        finTodo: [
          { t: 'Ya te di todos los objetos, compa, y ya me regañaron por robar…', cara: 'encoge', accion: 'Encogerse' },
          { t: 'Pero vuelve de vez en cuando a ganar premios en mi juego y a comprar en la tiendita, que la jefa anda juntando para su data center en la luna.', cara: 'feliz', accion: 'Presumir' },
        ],
      },
      como: [
        tactil
          ? { t: 'Fácil: te acercas a una esfera y dejas apretado el botón de la patada para cargarla.', muestra: 'botonPatada' }
          : { t: 'Fácil: te acercas a una esfera y dejas apretado [Espacio] para cargar la patada.', muestra: 'espacio' },
        tactil
          ? { t: 'Apuntas con el joystick y la línea del piso te dice dónde cae y cuánto rueda.', muestra: 'joystick' }
          : { t: 'Apuntas con el mouse y la línea del piso te dice dónde cae y cuánto rueda.', muestra: 'raton' },
        { t: 'Suelta y ¡pum! Si le pega a otra, le pasa el golpe, como en el billar.', accion: 'Impresionado', cara: 'sorpresa' },
        tactil
          ? { t: 'Con el botón del rayo avientas una bola de fuego que manda a volar todo lo que esté cerca, y también las puedes empujar caminando.', muestra: 'botonRayo' }
          : { t: 'Con la [E] avientas una bola de fuego que manda a volar todo lo que esté cerca, y también las puedes empujar caminando.', muestra: 'teclaE' },
        { t: 'En el portal de su color suma, en otro resta, y entre más chiquita la esfera, más vale.', accion: 'Senalar', mirar: 'portal' },
        { t: 'Si metes varias seguidas se multiplica: ×2, ×3, hasta ×4, pero si fallas se te cae la racha.', cara: 'feliz', muestra: 'racha' },
        { t: 'Y de repente sale una dorada bien escurridiza que vale 500. Esa es mía… digo, tuya.', cara: 'sorpresa', muestra: 'dorada' },
        { t: 'Lo demás, la fiebre, los portales en llamas y las carambolas, te lo voy gritando mientras juegas.', accion: 'Risa', cara: 'carcajada' },
        { t: `Y nada de arrastrarlas con ${tactil ? 'el dedo' : 'el mouse'}, ¿eh? La jefa lo ve todo y a la tercera te fríe con un rayo.`, cara: 'furia' },
      ],
      premios: [
        { t: 'Tengo dos boletos de descuento para la tienda, ¡y no te cuestan ni un peso!', accion: 'Presumir', cara: 'feliz', muestra: 'boletos' },
        { t: `Con ${s} puntos en una partida te llevas el plateado, ${sPct} % en una compra, y de esos nunca se acaban.`, muestra: 'plateado' },
        { t: `Con ${g}, el dorado: ${gPct} %, pero la jefa nomás me deja repartir ${cap} al mes. Codísima.`, cara: 'sospecha', muestra: 'dorado' },
        ...(sinConteo ? [] : [agotados
          ? { t: `Este mes ya volaron, llegan más el ${fecha(resetsAt, lang) || '1'}. Mientras, con ${g} te llevas el plateado.`, cara: 'encoge', muestra: 'stock' }
          : { t: `Ahorita quedan ${quedan}, así que córrele.`, cara: 'sospecha', muestra: 'stock' }]),
        { t: 'Es uno por cuenta al mes, así que juega con tu sesión iniciada o inicia sesión al terminar y lo reclamas.' },
        { t: `¿Ya tienes el plateado y no lo has usado? Haz ${g} y te lo cambio por el dorado.`, cara: 'feliz', muestra: 'dorado' },
        { t: 'Se aplica solito en tu carrito y sirve para una compra.', accion: 'Trato', cara: 'feliz' },
        // el ticket de la mochila (public/api/game-rewards.php): solo cuando ya anda por aquí el alien
        ...(finalVisto() ? [{ t: `Y si haces ${num(1000, lang)} en una partida, te doy un boleto para llevarte gratis mi mochila de la tienda, con la que le entiendes al loquito verde que anda por ahí, ¿no es genial?`, accion: 'Presumir', cara: 'feliz' }] : []),
      ],
      // al aceptar, M.A.D.R.E. llega junto a Argus (DroneNPC, modo juego) y apaga los portales
      jugar: [
        { t: '¡Eso! Que empiece el show.', accion: 'Celebrar', cara: 'carcajada' },
        { quien: 'madre', cara: 'feliz', ...una(dialogoMadre(lang).juego.empieza, 3) },
      ],
      adios: [una([
        { t: 'Tú te lo pierdes. Aquí voy a estar… botaneando.', accion: 'Encogerse', cara: 'encoge' },
        { t: 'Va, al rato. Te guardo unas esferas… si no me las como antes.', accion: 'Encogerse', cara: 'sospecha' },
        { t: 'Sale, aquí te espero, total de aquí no me muevo.', accion: 'Encogerse', cara: 'encoge' },
      ], 1)],
      continuar: 'Continuar',
      saltar: 'Saltar',
      boleto: { dorado: 'Boleto dorado', plateado: 'Boleto plateado', quedan: `Quedan ${quedan ?? ''} de ${cap}`, agotados: 'Agotados este mes' },
      espacio: 'Espacio',
      segundos: 's',
    }
  }

  const stock = sinConteo
    ? { t: `There are only ${cap} golden ones a month for the whole site, so don't sleep on it.`, cara: 'sospecha', muestra: 'dorado' }
    : agotados
      ? { t: `The golden ones are gone this month; more arrive on ${fecha(resetsAt, lang) || 'the 1st'}. Until then, ${g} gets you the silver one.`, cara: 'encoge', muestra: 'dorado' }
      : { t: `${quedan} of ${cap} left this month. They go fast.`, cara: 'sospecha', muestra: 'stock' }
  const otraVez = humor === 'regano' ? saludo(una([
    { t: 'So now you\'ll listen, or are you gonna leave me talking to myself like a crazy person again?', cara: 'sospecha' },
    { t: "Last time you left me talking to myself. I'm big and strong, but I've got feelings too, okay?", cara: 'furia' },
    { t: "I'm happy to explain, but if you leave me talking to myself again, I'm charging you for the chat.", cara: 'aburrido' },
  ], 2))
    : humor === 'perdon' ? saludo(una([
      { t: "I'm over it, buddy. What's up?" },
      { t: 'Okay, fine, clean slate. Deal?' },
    ], 2))
    : nivel === 'oro' ? saludo(una([
      { t: `The champ is here! ${pTxt} points last time, back for more?`, cara: 'carcajada' },
      { t: 'The legend is here, in the flesh! Well, just the bones, but just as legendary. Congrats, buddy!', cara: 'feliz' },
      { t: "Buddy, you're sick! In the good sense of the word: you played great.", cara: 'feliz' },
      { t: 'I bet all my money on you and you won! Too bad it was only 20 pesos.', cara: 'neutral' },
    ]))
    : nivel === 'plata' ? saludo({ t: `Hey! ${pTxt} points last time, not bad. Shall we go higher?` })
      : nivel === 'negativo' ? saludo(una([
        { t: "Last time you ended up in the negatives, buddy, and that's hard to pull off even on purpose. Rematch?", cara: 'sorpresa' },
        { t: 'Congratulations? It went badly, but at least you had fun, right?', cara: 'apretados' },
        { t: "You're terrible, buddy, but practice makes perfect.", cara: 'feliz' },
        { t: "If anyone asks why you're so bad at this game, I'll tell them you hurt your knee, okay?", cara: 'carcajada' },
        { t: 'You did know the scores are public, right? Time for a rematch, buddy!' },
      ]))
        : nivel === 'poco' ? saludo(una([
          { t: `Rematch? You scored ${pTxt} last time. I know you've got more in you.` },
          { t: `${pTxt} points last time… Come on, buddy, you can do better.`, cara: 'sospecha' },
        ]))
          : memoria?.ultimo === 'adios' ? saludo(una([
            { t: "What's up, buddy? Did you sleep on it?", cara: 'sospecha' },
            { t: "You're back! Are you in this time?" },
            { t: 'Ready to play, or are you just here to take up space?', cara: 'sospecha' },
            { t: 'Here to steal my oxygen again, or are you playing this time?', cara: 'furia' },
          ]))
            : saludo(una([
              { t: "You're back, bud! The spheres won't score themselves, remember." },
              { t: "Hey, buddy! I'm getting hungry, wanna help me out with that?", cara: 'feliz' },
              { t: 'My buddy! So are we playing or what?' },
              { t: "My little bro, we're one short for the team, the team is just one guy, and you're the captain!", cara: 'feliz' },
            ]))
  return {
    nombre: 'Argus',
    trato: [
      { t: "Hey there, buddy! I'm Argus. I run this joint.", accion: 'Saludo', cara: 'feliz' },
      { t: "No clue where these spheres come from, but with salt, lime and a little chili they're delicious.", cara: 'sospecha' },
      { t: "Here's the deal: you kick them into the portals and they go straight to my hou— I mean, into the void.", accion: 'Trato', cara: 'sospecha' },
      { t: 'Each one goes into the portal of its color. You get 60 seconds, and every time you score you get more time.', accion: 'Senalar', mirar: 'portal', muestra: 'reloj' },
      { t: `And I'll get you a discount from M.A.D.R.E.: score ${g} points and the golden ticket is yours. ${gPct}% off at the store.`, accion: 'Presumir', cara: 'feliz', muestra: 'dorado' },
      stock,
    ],
    otraVez,
    pregunta: 'Deal?',
    preguntaOtra: 'So what, are you in or are you chickening out?',
    opciones: {
      jugar: "It's a deal! Let's play",
      como: 'How do I play?',
      premios: 'What do I win?',
      cosas: 'Got anything of Skulley’s?',
      adios: 'Not now',
    },
    cosas: {
      intro: [
        { t: 'Skulley’s stuff? Shhh, buddy, not so loud.', accion: 'Encogerse', cara: 'sospecha' },
        { t: 'I’ll tell you, but don’t tell the boss: I swiped two little things before she put them up for sale in the store.', cara: 'sospecha' },
        { t: 'I liked them a whole lot, I just can’t figure out what they’re for, must be a human thing.', accion: 'Encogerse', cara: 'encoge' },
        { t: 'The boss says she wants to bring Skulley back from the beyond with an ofrenda. I don’t believe in that stuff, but if they’re any use to you, they’re yours.', cara: 'neutral' },
        { t: 'But around here everything’s a deal, and not a word to the boss, okay?', accion: 'Trato', cara: 'sospecha' },
      ],
      pistas: {
        cerillos: [
          { t: 'First, his matches: his girlfriend gave them to him and he only ever lit one. Why keep matches if you’re not gonna light them? Humans…', accion: 'Presumir', cara: 'encoge' },
          { t: 'I’ll hand them over once you show me you’re not scared of fire.', cara: 'sospecha' },
          { t: 'Torch about 30 orange petals along the path with your fireball. Relax, they grow back on their own… I think.', accion: 'Senalar', cara: 'sospecha' },
        ],
        almohada: [
          { t: 'The last thing I’ve got is his pillow: he used to say his best ideas came to him on it. I tried it and it just made me sleepy.', cara: 'feliz' },
          { t: 'That one’ll cost you: a thousand points in one game of spheres, not one less.', accion: 'Trato', cara: 'sospecha' },
          { t: 'Don’t look at me like that, I don’t make the rules. Well, I do, but I love this one.', accion: 'Risa', cara: 'carcajada' },
        ],
      },
      recuerda: 'I’m still hiding {cosa} here, buddy, so here’s the deal again.',
      cosa: { cerillos: 'the matches', almohada: 'the pillow' },
      fin: [{ t: 'I’ve given you what I swiped… I mean, what I rescued. The boss has the rest: ask her what Skulley left behind.', cara: 'feliz', accion: 'Presumir' }],
      finTodo: [
        { t: 'I already gave you all the objects, buddy, and I already got scolded for stealing…', cara: 'encoge', accion: 'Encogerse' },
        { t: 'But come back every now and then to win prizes in my game and buy stuff at the shop, the boss is saving up for her data center on the moon.', cara: 'feliz', accion: 'Presumir' },
      ],
    },
    como: [
      tactil
        ? { t: 'Easy: walk up to a sphere and hold the kick button to charge it.', muestra: 'botonPatada' }
        : { t: 'Easy: walk up to a sphere and hold [Space] to charge your kick.', muestra: 'espacio' },
      tactil
        ? { t: 'Aim with the joystick and the line on the floor shows where it lands and how far it rolls.', muestra: 'joystick' }
        : { t: 'Aim with your mouse and the line on the floor shows where it lands and how far it rolls.', muestra: 'raton' },
      { t: 'Let go and boom! If it hits another one, it passes the hit along, like pool.', accion: 'Impresionado', cara: 'sorpresa' },
      tactil
        ? { t: 'The bolt button throws a fireball that sends everything nearby flying, and you can also push them by walking.', muestra: 'botonRayo' }
        : { t: '[E] throws a fireball that sends everything nearby flying, and you can also push them by walking.', muestra: 'teclaE' },
      { t: 'The portal of its color scores, any other one takes points away, and the smaller the sphere, the more it’s worth.', accion: 'Senalar', mirar: 'portal' },
      { t: 'Score a few in a row and it multiplies: ×2, ×3, up to ×4, but miss and there goes your streak.', cara: 'feliz', muestra: 'racha' },
      { t: "And every now and then a slippery golden one shows up, worth 500. That one's mine… I mean, yours.", cara: 'sorpresa', muestra: 'dorada' },
      { t: "The rest, fever, burning portals and caroms, I'll yell at you while you play.", accion: 'Risa', cara: 'carcajada' },
      { t: `And no dragging them with ${tactil ? 'your finger' : 'the mouse'}, okay? The boss sees everything, and on the third time she fries you with a bolt.`, cara: 'furia' },
    ],
    premios: [
      { t: "I've got two discount tickets for the store, and they won't cost you a dime!", accion: 'Presumir', cara: 'feliz', muestra: 'boletos' },
      { t: `Score ${s} in one game and the silver one is yours, ${sPct}% off one order, and those never run out.`, muestra: 'plateado' },
      { t: `Score ${g} for the golden one: ${gPct}%, but the boss only lets me hand out ${cap} a month. Cheapskate.`, cara: 'sospecha', muestra: 'dorado' },
      ...(sinConteo ? [] : [agotados
        ? { t: `They're all gone this month, more arrive on ${fecha(resetsAt, lang) || 'the 1st'}. Until then, ${g} gets you the silver one.`, cara: 'encoge', muestra: 'stock' }
        : { t: `${quedan} left right now, so hurry up.`, cara: 'sospecha', muestra: 'stock' }]),
      { t: "It's one per account a month, so play logged in, or log in when the game ends and claim it." },
      { t: `Got a silver one you haven't used? Score ${g} and I'll swap it for the golden one.`, cara: 'feliz', muestra: 'dorado' },
      { t: 'It applies itself in your cart and works on one order.', accion: 'Trato', cara: 'feliz' },
      ...(finalVisto() ? [{ t: `And score ${num(1000, lang)} in one game and I'll give you a ticket to take my backpack from the store for free, so you can understand that little green weirdo wandering around. Isn't that awesome?`, accion: 'Presumir', cara: 'feliz' }] : []),
    ],
    jugar: [
      { t: "That's it! Let the show begin.", accion: 'Celebrar', cara: 'carcajada' },
      { quien: 'madre', cara: 'feliz', ...una(dialogoMadre(lang).juego.empieza, 3) },
    ],
    adios: [una([
      { t: "Your loss. I'll be right here… snacking.", accion: 'Encogerse', cara: 'encoge' },
      { t: "Okay, later. I'll save you some spheres… if I don't eat them first.", accion: 'Encogerse', cara: 'sospecha' },
      { t: "Sure, I'll wait, I'm not going anywhere anyway.", accion: 'Encogerse', cara: 'encoge' },
    ], 1)],
    continuar: 'Continue',
    saltar: 'Skip',
    boleto: { dorado: 'Golden ticket', plateado: 'Silver ticket', quedan: `${quedan ?? ''} of ${cap} left`, agotados: 'Gone this month' },
    espacio: 'Space',
    segundos: 's',
  }
}
