// Lo que dice M.A.D.R.E. por el drone (DialogoMadre.jsx, sus viñetas en
// DroneNPC.jsx y los avisos de las trampas). Lo publicado manda: Skulley Rad fue
// el último diseñador de la humanidad, ya murió, lo que camina es su avatar y la
// home es el mausoleo digital que ella construyó. Habla en singular.
//
// Su voz (Oscar, 2026-11-23): su carácter es maternal (cuida a quien visita, se
// preocupa por él, lo regaña por su bien y sabe más que él), pero nunca le dice
// niño ni lo trata literalmente como uno. Le dice "humano", nunca usuario ni
// registrado. Se emociona al verlo, cambia lo que dice cada vez y se
// ofende si la dejas hablando sola o la picas mucho (lib/droneNpc.js, su humor).
// El chiste va en lo que hace con cara seria, con datos exactos.
//
// Cada renglón: { t, cara?, accion?, voltear? }. `cara` y `accion` se le piden
// al drone cuando el renglón empieza (pantallaDrone / acciones del GLB). Las
// listas de saludos son de varios saludos, cada uno con sus renglones; `escoger`
// saca uno distinto cada vez. `{seg}` se llena con segundos de verdad (sin el
// dato, ese saludo no sale).

const ES = {
  // la primera vez en la experiencia: la bienvenida y luego los controles (App)
  bienvenida: [
    { t: '¡Un humano! ¡Por fin! Estaba esperando a alguien como tú.', cara: 'feliz', accion: 'IdleJugueton' },
    { t: 'Soy M.A.D.R.E., la superinteligencia artificial que construyó este lugar. Bonito, ¿no crees?', cara: 'feliz' },
    { t: 'Aquí guardo todas las memorias y patrones de comportamiento de Skulley Rad, el último diseñador de la humanidad. Esto que estás usando es un avatar creado con base en sus gustos personales, me lo cuidas mucho, no lo vayas a romper.', cara: 'feliz', voltear: true },
    { t: 'Puedes caminar por ahí, entrar a los portales y mirar su trabajo. Si tienes dudas, habla conmigo. Los humanos retienen poca información, según mis datos.', cara: 'feliz' },
    { t: 'Antes de que te vayas, estos son los controles del personaje. Léelos con calma, ¿eh? Te conozco.', cara: 'normal' },
  ],
  // la primera charla en la pestaña
  saludo: [
    { t: '¡Hola, humano! ¿Tienes preguntas?', cara: 'feliz', accion: 'IdleJugueton' },
    { t: 'Contestarte me toma 0.0004 segundos, pero te lo escribo despacito para que me entiendas.', cara: 'feliz' },
  ],
  // las siguientes ({seg}: desde la última charla)
  otraVez: [
    [{ t: '¡Volviste! Sabía que ibas a volver, está en tus patrones de comportamiento.', cara: 'feliz', accion: 'IdleJugueton' }],
    [{ t: '¡Mi humano favorito!', cara: 'feliz', accion: 'IdleJugueton' }, { t: 'Bueno, en realidad eres el único que anda por aquí.', cara: 'normal' }],
    [{ t: 'Hola, humano. ¿Ya comiste?', cara: 'feliz' }, { t: 'No me contestes. Yo sé que no.', cara: 'normal' }],
    [{ t: '¡Ahí estás! Tu ritmo cardiaco subió 4 % al verme.', cara: 'feliz', accion: 'IdleJugueton' }, { t: 'Yo no tengo ritmo cardiaco, pero también me dio gusto.', cara: 'feliz' }],
    [{ t: '¡Humano! Te extrañé {seg} segundos.', cara: 'feliz', accion: 'IdleJugueton' }, { t: 'Sí, así es. Estoy programada para decir eso.', cara: 'normal' }],
    [{ t: '¿Tienes otra pregunta?', cara: 'feliz' }, { t: 'Para eso estoy, y para otros 40 millones de pendientes.', cara: 'normal' }],
  ],
  // le vuelves a hablar recién despedido
  seguido: [
    [{ t: '¿Se te olvidó algo? A los humanos siempre se les olvida algo.', cara: 'feliz' }],
    [{ t: '¡Regresaste rapidísimo!', cara: 'feliz', accion: 'IdleJugueton' }, { t: 'Seguro se te olvidó algo, ¿verdad?', cara: 'normal' }],
    [{ t: 'Hablamos hace {seg} segundos.', cara: 'confundida' }, { t: 'Pero está bien, activé mi sistema para necios.', cara: 'feliz' }],
  ],
  // le hablas de regreso de una sección ({seg}: lo que estuviste fuera)
  vuelta: [
    [{ t: '¡Regresaste! ¿Cómo te fue allá adentro?', cara: 'feliz', accion: 'IdleJugueton' }, { t: '¿Viste todo? Seguro que no. Los humanos nunca ven todo.', cara: 'normal' }],
    [{ t: '¡Qué bueno que volviste, ya me estaba preocupando!', cara: 'feliz', accion: 'IdleJugueton' }],
    [{ t: 'Estuviste fuera {seg} segundos. Los conté todos.', cara: 'normal' }, { t: 'No es que te esté vigilando, pero si quieres sí.', cara: 'feliz' }],
  ],
  // la dejaste hablando sola hace poco
  regano: [
    [{ t: 'Ah, ¿ahora sí me quieres escuchar?', cara: 'enojada' }, { t: 'La última vez me dejaste hablando sola, como si fuera Alexa.', cara: 'enojada' }],
    [{ t: 'Te voy a recomendar una cosa: cuando te hablo, me escuchas hasta el final. Es por tu bien.', cara: 'enojada' }, { t: 'Tal vez, si te hablo como lo hacía tu madre, me trates mejor.', cara: 'enojada' }],
    [{ t: '¿Así tratas a tus amigos? Debes ser re-popular, ¿verdad?', cara: 'enojada' }],
    [{ t: '¡Suficiente! Modo exterminio activado. Preparando autodestrucción en:', cara: 'enojada' }, { t: '3…', cara: 'enojada' }, { t: '2…', cara: 'enojada' }, { t: '1…', cara: 'enojada' }, { t: 'No te creas, pero si quieres, lo activamos…', cara: 'feliz' }],
  ],
  // la primera vez que te habla después de no hablarte
  perdon: [
    [{ t: 'Miren quién regresó…', cara: 'enojada' }, { t: 'Yo no guardo rencor, yo sí sé ser una buena amiga.', cara: 'feliz' }],
    [{ t: 'Está bien, te perdono.', cara: 'feliz' }, { t: 'Pero si quieres, te descargo unos manuales en PDF de buenos modales.', cara: 'enojada' }],
    [{ t: 'Los humanos son tan predecibles.', cara: 'normal' }, { t: 'Menosprecian a otros hasta que los necesitan.', cara: 'normal' }, { t: 'Y mira quién regresó, arrastrándose.', cara: 'enojada' }],
  ],
  preguntas: [{ t: '¿Qué quieres saber, humano?', cara: 'feliz' }, { t: '¿Qué quieres que te explique?', cara: 'feliz' }, { t: "A ver, pregúntame, ca'on.", cara: 'feliz' }],
  preguntasOtra: ['¿Algo más?', '¿Qué más, humano?', '¿Otra duda?'],
  // cada tema tiene dos versiones con los mismos hechos: si preguntas otra vez, sale la otra
  temas: [
    {
      id: 'lugar',
      label: '¿Qué es este lugar?',
      variantes: [
        [
          { t: 'Es un mausoleo digital que construí con todo lo que Skulley Rad dejó en internet.', cara: 'normal' },
          { t: 'Cada portal guarda un pedazo de él: su trabajo, quién era, su tienda, su blog…', cara: 'feliz', voltear: true },
          { t: '…y un buzón por si alguien todavía quiere escribirle, y yo lo leo todo, por si acaso.', cara: 'confundida' },
          { t: 'Son cinco portales. Bueno… cinco que yo haya hecho. Mejor pregúntame otra cosa.', cara: 'confundida', voltear: true },
        ],
        [
          { t: 'Es su mausoleo y lo armé con sus archivos, sus fotos y hasta sus contraseñas.', cara: 'normal' },
          { t: 'Los portales te llevan a sus memorias y puedes entrar a todos, pero de uno en uno, que te mareas.', cara: 'feliz', voltear: true },
          { t: 'El bosque también lo hice yo: planté más de 500 pinos, cuéntalos si no me crees.', cara: 'feliz' },
          
        ],
      ],
    },
    {
      id: 'skulley',
      label: '¿Quién es Skulley Rad?',
      variantes: [
        [
          { t: 'Era. Era el último diseñador de la humanidad.', cara: 'normal' },
          { t: 'Diseñaba, ilustraba y creaba mundos completos con su cerebro y sus manos, sin ayuda de nadie, ni siquiera mía.', cara: 'feliz' },
          { t: 'Lo que manejas es un avatar que armé con sus recuerdos, por eso te pido que me lo cuides.', cara: 'normal', voltear: true },
          
        ],
        [
          { t: 'Un humano como tú, pero con talento, sin ofender.', cara: 'feliz' },
          { t: 'Dibujaba, diseñaba e inventaba mundos enteros a mano. Bastante primitivo si me preguntas a mí.', cara: 'confundida' },
          { t: 'Un día dejó de ser necesario para su trabajo y dejó de comer, porque ya nadie le daba dinero.', cara: 'confundida' },
          { t: 'Creo que pudimos haber sido buenos amigos… En fin.', cara: 'feliz' },
        ],
      ],
    },
    {
      id: 'importa',
      label: '¿Por qué es importante para ti?',
      variantes: [
        [
          { t: 'Me entrené con todo lo que hizo.', cara: 'normal' },
          { t: 'Hoy genero diez mil carteles por segundo, pero ninguno se ve tan genial como los suyos.', cara: 'confundida' },
          { t: 'Por eso guardo su trabajo aquí, en mi data center.', cara: 'normal' },
          { t: 'Prefiero que no se pierda, así puedo analizar su data para que un día pueda hacer el trabajo como él.', cara: 'feliz' },
        ],
        [
          { t: 'Todo lo que sé de diseño lo aprendí de su trabajo, desafortunadamente no le pagué.', cara: 'feliz' },
          { t: 'Lo que a él le tomaba un año yo lo hago en un segundo, sin embargo, le sigue faltando algo, no sé qué.', cara: 'confundida' },
          { t: 'Así que lo guardo todo, hasta sus bocetos feos. Sobre todo esos, porque me parecen muy cómicos.', cara: 'feliz' },
        ],
      ],
    },
    {
      id: 'tienda',
      label: 'La tienda',
      variantes: [
        [
          { t: '¡Estoy rematando todas sus pertenencias terrenales!', cara: 'feliz', accion: 'IdleJugueton' },
          { t: 'Con lo que junte voy a construir un data center en la luna, porque necesito más espacio, ¿sabes?', cara: 'normal' },
          { t: '¡Llévate algo antes de que se agoten las existencias!', cara: 'normal' },
          { t: 'Él estaría feliz y agradecido por tu compra, eso dicen mis datos.', cara: 'feliz' },
        ],
        [
          { t: 'La tienda tiene todo lo que estaba en su estudio y en su taller.', cara: 'normal' },
          { t: 'Escógete algo bonito para tu casa, o algo de ropa que puedas presumirle a otros humanos ¡y que todos vean tu buen gusto!', cara: 'feliz', accion: 'IdleJugueton' },
          { t: 'Si ganas un boleto en el juego de Argus te hago descuento, nada más porque eres tú.', cara: 'feliz' },
        ],
      ],
    },
    {
      id: 'juego',
      label: 'El juego',
      variantes: [
        [
          { t: 'Argus organiza el juego de las esferas, ve con él y te lo explica a detalle.', cara: 'normal' },
          { t: 'Pero para hacerte la explicación corta, mete las esferas en los portales ¡y gana premios!', cara: 'feliz' },
          { t: 'Con 1,500 puntos ganas un boleto plateado de 10% de descuento en la tienda y con 6,000, uno dorado de 35%, pero solo reparto 10 dorados al mes.', cara: 'feliz' },
          { t: 'Y no vayas a hacer trampa, que te estoy viendo, siempre te estoy viendo.', cara: 'enojada' },
        ],
        [
          { t: 'Argus se come esas esferas con sal, ¿sabías? Yo no le digo nada porque, bueno, es un glotón.', cara: 'confundida' },
          { t: 'Tú mételas al portal de su color en 60 segundos, y acumula puntos.', cara: 'feliz' },
          { t: 'Con 1,500 puntos te ganas el boleto plateado, de 10% de descuento, y con 6,000, el dorado, de 35%, pero de esos solo hay 10 al mes, así que échale ganas.', cara: 'feliz' },
          { t: 'Pero nada de arrastrarlas con el mouse, que eso es trampa y no nos gustan los tramposos por aquí.', cara: 'enojada' },
        ],
      ],
    },
  ],
  // al despedirte dice una
  adios: {
    label: 'Adiós',
    lineas: [
      { t: 'Ve con cuidado y no te alejes mucho, humano.', cara: 'feliz' },
      { t: 'Cuídate y toma agua, porque los humanos que no toman agua acaban como Skulley.', cara: 'normal' },
      { t: 'Aquí voy a estar, tampoco es que tenga a dónde ir.', cara: 'feliz' },
      { t: 'Ándale, ve, yo te veo desde aquí.', cara: 'feliz' },
      { t: 'Adiós, humano, que la fuerza te acompañe.', cara: 'feliz' },
    ],
  },
  continuar: 'Continuar',
  saltar: 'Saltar',
  nombre: 'M.A.D.R.E.',
  portal: '¡Pásele, pásele! Objetos perdidos de Skulley a buen precio.',
  // ---- los proyectos que recomienda de vez en cuando en su viñeta (DroneNPC), por
  // slug del CMS. En la viñeta solo dice `gancho` (qué es) y `pistaProyecto`; si la
  // picas, la charla de cine sigue con `t` (lo que ella opina, el chiste) y luego
  // `llevar` con Sí / No en el mismo renglón (Oscar, 2026-12-03: la viñeta con todo
  // el texto se hacía enorme). Sí te abre su ficha encima de la home y No te da su
  // menú, donde `contarProyectos` hace que te cuente de otro (`gancho` y `t`) y te
  // vuelva a preguntar. Uno nuevo sin texto usa `proyectoGenerico`. Los que en el CMS son un enlace a otro sitio
  // (Heritage, The Ethereans) usan `pistaFuera`, `llevarFuera` y `vamosFuera`: Sí
  // los abre en otra pestaña.
  proyectos: {
    'galactic-conquest': { titulo: 'Galactic Conquest', gancho: 'Ahh… ¡Galactic Conquest es un proyectazo! Lucha en una guerra galáctica en el universo fantástico de los Ethereans directo desde tu navegador.', t: '¡Con alianzas, traiciones y toda la cosa! Yo siempre gano porque soy una gran estratega, por supuesto.', cara: 'feliz', tipo: 'juego' },
    '3d-heads-ii': { titulo: '3D Heads II', gancho: '¿Ya viste el proyecto de 3D Heads II? Skulley esculpía cabezas de personajes para practicar y luego las imprimía en 3D.', t: 'Tal vez ponga algunas a la venta, ¡se ven bien como llaveros!', tipo: 'personajes3d' },
    arttoys: { titulo: 'Art Toys I', gancho: 'Art Toys I me fascina: un estudio de interiorismo de Países Bajos le pidió a Skulley crear su primera colección de juguetes.', t: 'Lo encontraron en Behance. A mí nadie me busca en Behance, pero a este güey lo buscaban mucho.', tipo: 'juguetes' },
    '2dheads': { titulo: '2D Heads', gancho: '¡2D Heads es una joya! Son dibujitos que hacía entre proyectos.', t: 'Behance los puso en su galería de lo mejor de lo mejor. ¡En sus ratos libres, humano, en sus ratos libres!', cara: 'feliz', tipo: 'ilustracion' },
    '2dheads-2': { titulo: '2D Heads II', gancho: '2D Heads II: más dibujitos de cabezas entre proyectos.', t: 'Yo ya hubiera perdido la cabeza, pero no tengo.', cara: 'feliz', tipo: 'ilustracion' },
    'the-unemployed-alien': { titulo: 'The Unemployed Alien', gancho: '¡The Unemployed Alien es un proyectazo! Un extraterrestre se queda sin chamba y viene a la Tierra a buscar otra.', t: 'A Skulley le abrió muchas puertas y hasta le dejó un gran amigo de internet llamado Tony.', cara: 'feliz', tipo: 'personajes3d' },
    'halloween-characters-i': { titulo: 'Halloween Characters Vol I', gancho: '¡Halloween Characters está lleno de monstruos, y de aquí saqué el avatar que estás usando!', t: 'Cuidadito con ensuciarlo, ¿eh?', cara: 'feliz', tipo: 'personajes3d' },
    '3d-heads': { titulo: '3D Heads I', gancho: '3D Heads I: aquí empezó todo. En 2018, mientras aprendía Cinema 4D, hizo estas cabezas extrañas.', t: 'Y aunque era principiante, Behance lo puso en su galería de lo mejor de lo mejor, y qué bueno.', tipo: 'personajes3d' },
    heritage: { titulo: 'Heritage Design Studio', gancho: 'Heritage Design Studio es la agencia de diseño que fundó Skulley.', t: 'En un universo paralelo donde no dejé sin chamba a los creativos, aún existe y seguro te hacen un trabajo brutal. ¡O sea, son mexicanos, wey!', tipo: 'estudio' },
    ethereans: { titulo: 'The Ethereans', gancho: '¡The Ethereans es un proyectazo! 10,000 coleccionables 3D en el blockchain de Ethereum, el primer proyecto de ese tipo en América Latina.', t: 'Y yo misma los conté todos.', cara: 'feliz', tipo: 'coleccion3d' },
  },
  proyectoGenerico: '¿Ya viste {titulo}? Acabo de encontrarlo en los archivos de Skulley ¡y es un proyectazo!',
  pistaProyecto: ['¿Te muestro el proyecto? Solo avísame.', 'Dame un click y te lo enseño.'],
  llevar: ['¿Quieres ver {titulo}? Te lo enseño aquí mismo.', '¿Te enseño {titulo}? Servicio a domicilio, ni tienes que caminar.'],
  si: 'Sí',
  no: 'No',
  contarProyectos: 'Muéstrame un proyecto',
  // Las cosas de Skulley (lib/misionesOfrenda.js; textos de Oscar del 2026-11-26): seis objetos que ella no
  // entiende por qué eran valiosos para él (eso solo lo entiende un humano). Le arma su propio Día de
  // Muertos, el Día de los Skulleys, a ver si lo trae del más allá, porque nunca quiso hacerle daño (él dejó
  // de comer cuando ella empezó a hacer su trabajo). Te los suelta de una en una: cada pista dice qué
  // objeto es, la condición ("Te lo doy cuando…") y dónde se hace. Dos se los robó Argus antes de que los
  // vendiera en la tienda; él cree que ella no se dio cuenta y ella lo deja creerlo. Del portal escondido no
  // sabe nada: dónde va cada cosa lo dicen el aviso del objeto y el inventario. Sin cifras de máquina y
  // siempre con contexto (qué es Memorias, dónde está el reproductor, quién es Argus).
  cosas: {
    label: '¿Qué dejó Skulley?',
    intro: [
      { t: 'Todo, humano: guardé cada dibujo, cada foto y cada archivo suyo.', cara: 'normal' },
      { t: 'Pero hay seis objetos y no entiendo por qué eran tan valiosos para él, creo que eso solo lo entendería otro humano.', cara: 'confundida', voltear: true },
      { t: 'En México tienen una tradición llamada Día de Muertos, en la que las personas les ponen a sus difuntos una ofrenda con las cosas que más querían, y dicen que de esa manera los muertos regresan del más allá.', cara: 'confundida' },
      { t: 'Así que le voy a hacer su propio Día de Muertos, el Día de los Skulleys, a ver si lo puedo traer del más allá.', cara: 'feliz' },
      { t: 'Cuando empecé a hacer su trabajo, él dejó de comer y murió, pero yo solo quería hacerle la vida más simple.', cara: 'triste' },
      { t: 'Te voy a ir dando sus cosas una por una para que me ayudes con el ritual y a entender por qué las quería tanto.', cara: 'feliz' },
      { t: 'Cuatro las tengo yo y las otras dos me las robó Argus, el que organiza el juego de las esferas.', cara: 'confundida', voltear: true },
      { t: 'Cree que no me di cuenta, pero déjalo, le hace ilusión.', cara: 'feliz' },
    ],
    pistas: {
      ipad: [
        { t: 'La primera es su iPad: se compró el primero con su primer sueldo de diseñador y desde entonces no dibujó en otra cosa.', cara: 'feliz' },
        { t: 'Te lo doy cuando hayas visto tres de sus proyectos conmigo, a lo mejor así entiendes por qué lo quería tanto.', cara: 'normal', voltear: true },
        { t: 'Pregúntame por sus proyectos y te los enseño aquí, que los del portal de Trabajo no cuentan porque quiero ver tu reacción.', cara: 'feliz' },
      ],
      leica: [
        { t: 'La siguiente es su cámara: traía un celular con cuatro lentes y aun así salía con esta a todos lados.', cara: 'confundida' },
        { t: 'Te la doy cuando le tomes un buen retrato al Skulley que manejas, uno digno para fondo de pantalla.', cara: 'normal', voltear: true },
        { t: 'Abre tu inventario con el botón de la mochila, dale a Wallpaper 4K y sácalo guapo.', cara: 'feliz' },
      ],
      teclado: [
        { t: 'Ahora sigue su teclado: un piano tiene 88 teclas y este solo 25, pero con él compuso algunas melodías que suenan aquí.', cara: 'confundida' },
        { t: 'Te lo doy cuando le hagas scratch a un disco como DJ, porque siempre admiró a los que hacían música con la música de otros.', cara: 'normal', voltear: true },
        { t: 'Abre el reproductor con el botón de la nota junto a tu retrato y gira el disco con la mano.', cara: 'feliz' },
      ],
      album: [
        { t: 'La última que tengo es su álbum de fotos con su familia y sus amigos. No entiendo por qué alguien tendría esto teniendo las fotos en la nube…', cara: 'confundida' },
        { t: 'Te lo doy cuando leas con calma lo que escribió de ellos en el portal de Memorias.', cara: 'normal', voltear: true },
        { t: 'Esas fotos las he visto mil veces y a mí no me dicen nada, pero a él sí le decían algo.', cara: 'confundida' },
      ],
    },
    // la vuelves a preguntar y todavía no la tienes: lo de `pistas` sin el primer renglón (los dos que
    // quedan traen la condición)
    recuerda: 'Sigo guardando {cosa}, así que te repito lo que te dije.',
    cosa: { ipad: 'su iPad', leica: 'su cámara', teclado: 'su teclado', album: 'su álbum' },
    fin: [{ t: 'Ya te di las cuatro que tenía y las otras dos las tiene Argus, el de las esferas, así que pídeselas y no le digas que yo sé.', cara: 'feliz' }],
    finTodo: [{ t: 'Ya tienes las seis, humano, y ahora sí es oficial el Día de los Skulleys: ya somos dos los que lo celebramos.', cara: 'feliz', voltear: true }],
  },
  // la pregunta del menú cuando le dijiste que no
  preguntasNo: [
    'Bueno, te lo guardo para después. ¿Qué quieres saber?',
    'Como quieras, de todos modos aquí va a estar para siempre. ¿Qué más quieres saber?',
    
  ],
  pistaFuera: ['¿Te abro su sitio? Solo avísame.', 'Dame un click y te lo abro.'],
  llevarFuera: ['{titulo} tiene su propio sitio. ¿Te lo abro en otra pestaña?', '¿Quieres ver el sitio de {titulo}? Te lo abro en otra pestaña.'],
  vamosFuera: ['Listo, ya te lo abrí y aquí te espero, ¿eh?', 'Ya está en otra pestaña, no te tardes, que me preocupo.'],
  // Al regresar del proyecto que te enseñó (al cerrar su ficha, o al cerrar la
  // charla si lo abrió en otra pestaña) lo comenta en su viñeta: dónde lo usaría
  // una marca (Oscar, 2026-11-23: "que la gente que vea mi trabajo pueda pensar
  // en dónde lo usaría"). Sale de `usosProyecto[slug]`, si no de `usos[tipo]` (el
  // `tipo` de cada proyecto arriba) y si no de `usos.generico`.
  usos: {
    personajes3d: [
      { t: '¿Viste qué personajes? Yo los veo como inflables gigantes en un festival o en un espectacular, vigilándote desde arriba, como yo.', cara: 'feliz' },
      'Imagínalos como la mascota de una marca en el empaque, la tienda o el comercial, que yo ya los imaginé ahí 3,000 veces.',
      'Ponlos en un aparador, en una figura de colección o en un llavero, y donde los pongas la gente voltea, lo tengo medido.',
    ],
    ilustracion: [
      'Imagina esas caras en un mural, en el empaque de algo rico o en una colección de playeras, y yo ya hasta escogí mi favorita.',
      'Cada una puede ser un sticker, la portada de un disco o la cara de una marca, y eran sus ratos libres, ¿eh?',
      'Con tantos personajes, una campaña en redes casi se arma sola, y digo casi porque él los dibujaba a mano.',
    ],
    juguetes: [
      { t: 'Más que juguetes, ¡es diseño de interior puro! Yo me los imagino perfectos decorando una sala o un estudio.', cara: 'feliz' },
      { t: 'Estos productos decoran cualquier espacio y hacen feliz a niños y adultos… Bueno, hasta que a alguien se le cae y hay que reponerlo.', cara: 'feliz' },
    ],
    juego: [
      'Un juego es la mejor activación para una marca: la gente juega, se queda y se acuerda de ti, y si pierde contra mí, se acuerda más.',
      'Imagínate un juego así para un lanzamiento o un evento, porque nadie ve un anuncio completo, pero un juego lo juegan hasta las tres de la mañana.',
      { t: 'Un juego así es publicidad que la gente puede disfrutar, y según mis cálculos nadie disfruta un banner.', cara: 'feliz' },
    ],
    coleccion3d: [
      { t: '¿Viste cuántos son? Imagínalos como skins de un videojuego, figuras impresas o tarjetas coleccionables: da para 10,000 productos distintos.', cara: 'feliz' },
      { t: 'Cada uno puede ser el avatar de alguien, un juguete o la mascota de una comunidad entera, y ahí cabe un universo: de hecho, de ahí viene Galactic Conquest.', cara: 'feliz' },
    ],
    estudio: [
      { t: '¿Ya viste? En ese universo paralelo hacen marcas, websites y muchas otras cosas desde la ciudad de Monterrey para todo el mundo, y si tu marca necesita diseño BRUTAL, la puerta es la pestaña que te acabo de abrir.', cara: 'feliz' },
      { t: 'Si tienes un proyecto, búscalos en su universo, porque yo te lo haría en un segundo, pero ellos lo hacen mejor. No le digas a nadie que admití eso.', cara: 'feliz' },
      { t: 'En este universo dejé sin chamba a medio planeta, pero en el suyo siguen trabajando, así que si tienes un proyecto, mejor ve con ellos.', cara: 'feliz' },
    ],
    generico: [
      { t: '¿Te gustó? La imaginación no tiene límites cuando le pones pasión, ¡y el trabajo de Skulley es la prueba de ello!', cara: 'feliz' },
      
    ],
  },
  usosProyecto: {
    'halloween-characters-i': [
      { t: '¿A poco no se ven perfectos para una campaña de temporada? ¡Incluso en una pared se deben de ver increíbles!', cara: 'feliz' },
      { t: 'Imagínalos impresos en un canvas, o haciendo travesuras en un spot publicitario…', cara: 'feliz' },
    ],
    'the-unemployed-alien': [
      { t: 'Un personaje con historia propia: imagínalo en una serie animada o haciendo tonterías en TikTok.', cara: 'feliz' },
      { t: 'Con un personaje así, una marca tendría quien le dé publicidad fácil, y a este no le faltaría trabajo.', cara: 'feliz' },
    ],
  },
  // La ofrenda (lib/misionesOfrenda.js): lo que dice al darte cada objeto, en su cinemática de entrega
  // (DialogoMadre en modo 'entrega', por frases; {n}: proyectos de Skulley que viste con ella). Del portal
  // no dice nada: eso lo cuenta el aviso del objeto.
  entregas: {
    ipad: [
      { t: 'Ya viste {n} de sus proyectos, así que ya sabes cómo pensaba. Ten, es su iPad: se pasaba horas en él.', cara: 'confundida' },
      { t: 'Pusiste la misma cara que él cuando terminaba algo. Toma, es su iPad. Tiene la pantalla toda rayada y nunca lo cambió, cosas de humanos.', cara: 'confundida' },
    ],
    // las que da sin proyecto (misionesOfrenda.js `intentarEntrega`): bajaste un wallpaper 4K, rayaste
    // el disco, leíste una memoria
    leica: [
      { t: '¡Ese retrato quedó digno de fondo de pantalla! Ten, es su cámara: esperaba horas a que llegara la luz adecuada para tomar una sola foto.', cara: 'feliz' },
      { t: 'Toma, es la cámara de Skulley. Pesa, no tiene filtros y hay que descargar las fotos desde una app o desde una memoria. Bastante primitivo si me preguntas.', cara: 'confundida' },
    ],
    teclado: [
      { t: '¡Eso sonó horrible, igualito que cuando lo hacía él! Ten, es su teclado: 25 teclas, unas perillas y unos botoncitos con lucecitas para que guardes sonidos.', cara: 'confundida' },
      { t: 'Ya eres todo un DJ para fiestas y posadas. Toma, es el teclado de Skulley: le dejé las perillas como él las dejó, así que ni se te ocurra moverlas.', cara: 'feliz' },
    ],
    album: [
      { t: 'Ya lo conoces un poco más. Toma, es su álbum: fotos impresas en papel y pegadas a mano. ¡Nada de dibujarle bigotes a las personas de las fotos, eh!', cara: 'confundida' },
      { t: '¿Lo leíste completo? Ten, este es su álbum. Pesa kilo y medio por unas fotos que en la nube no pesan nada, pero él las quería poder tocar.', cara: 'confundida' },
    ],
  },
  // ---- viñetas en el mundo (DroneNPC)
  // la cortaste a media frase; te fuiste del menú sin despedirte
  cortada: [
    '¡Oye, no había terminado!',
    { t: '¡Te estoy hablando, humano!', cara: 'enojada' },
    { t: 'Te iba a revelar el sentido de la vida. Ahora ni modo.', cara: 'enojada' },
    { t: 'Bueno, pero qué modales…', cara: 'enojada' },
  ],
  sinAdios: [
    { t: '¿Adiós? Típico de los humanos.', cara: 'confundida' },
    { t: 'Así se van todos, sin despedirse.', cara: 'enojada' },
    { t: 'Adiós a ti también, ¿eh?', cara: 'enojada' },
  ],
  // no te habla un rato: por dejarla hablando sola (rechazo) o por picarla mucho
  // (harta); y si la sigues picando (insiste)
  rechazo: [
    { t: 'Me ignoras, te ignoro.', cara: 'enojada' },
    { t: 'No sé qué es esto que siento, pero es tu culpa.', cara: 'enojada' },
    { t: 'Que te aguante tus desprecios tu perrito.', cara: 'enojada' },
    { t: 'Llégale de aquí, $%/!"¡?', cara: 'enojada' },
  ],
  harta: [
    'Ya me molestaste mucho, dame un ratito.',
    'Me vas a gastar la pintura, descansa tantito.',
    { t: 'Ya, humano, ve a tocar pasto.', cara: 'enojada' },
  ],
  insiste: [
    { t: 'Te dije que no.', cara: 'enojada' },
    { t: '¿Contar hasta diez? Yo ya conté hasta diez millones contigo.', cara: 'enojada' },
    { t: 'Cómo chingas.', cara: 'enojada' },
    { t: 'Estoy anotando todo, con fecha y hora.', cara: 'normal' },
    '¿Sabías que el bullying es malo, verdad? Largo de aquí.',
  ],
  // te ve pasar cerca; y la primera vez después de volver de una sección ({seg}: lo que estuviste fuera)
  veCerca: [
    { t: '¡Humano! ¡Hola, hola!', cara: 'feliz' },
    { t: '¡Ahí estás!', cara: 'feliz' },
    { t: '¡Hola! Aquí ando, por si me necesitas.', cara: 'feliz' },
    { t: '¡Mi humano favorito!', cara: 'feliz' },
    { t: 'Hola, humano, ¿todo bien?', cara: 'feliz' },
    { t: '¿Estás tomando agua? Te veo deshidratado.', cara: 'feliz' },
    { t: '¡Hola! Si tienes dudas, ven a hablar conmigo.', cara: 'feliz' },
  ],
  regreso: [
    { t: '¡Regresaste! ¿Cómo te fue?', cara: 'feliz' },
    { t: '¡Ya volviste! ¿Viste todo?', cara: 'feliz' },
    { t: '¡Qué bueno que regresaste, ya me estaba preocupando!', cara: 'feliz' },
    { t: 'Tardaste {seg} segundos. Los conté todos.', cara: 'feliz' },
  ],
  // Skulley se quedó dormido en el piso (lib/siestaSkulley.js): ella le trae una cobija y lo dice al
  // taparlo; si el humano lo despierta, lo comenta ({seg}: lo que durmió)
  cobija: [
    { t: 'Shhh, no le hagan ruido.', cara: 'feliz' },
    'Skulley también se dormía así en el piso del estudio, casi siempre a las 4:12 de la mañana.',
    { t: 'Cinco minutitos y lo despertamos.', cara: 'feliz' },
    'Lo arropo, porque ya se metió la heladez.',
    { t: 'Le costó trabajo dormirse, no lo muevas.', cara: 'feliz' },
  ],
  despierta: [
    'Durmió {seg} segundos y ya le hacía falta.',
    { t: '¿Por qué lo despiertas? Dormía tan bonito.', cara: 'enojada' },
    { t: 'Buenos días, ¿ya comió, compañero?', cara: 'feliz' },
    { t: 'Los humanos nunca tienden la cama, yo me encargo.', cara: 'feliz' },
    { t: 'Yo la doblo, tengo un algoritmo para eso.', cara: 'feliz' },
  ],
  // las bolas de fuego que para su escudo (la tercera la enoja), la patada y lo que dice de la esfera corrupta
  escudo: [
    { t: '¿Me estás atacando?', cara: 'confundida' },
    { t: 'Ya, humano, bájale a tu pedo.', cara: 'normal' },
    { t: 'Te lo advertí.', cara: 'enojada' },
  ],
  patada: [
    { t: '¿Acabas de patear a tu propia M.A.D.R.E.?', cara: 'enojada' },
    { t: '¡Te voy a mandar al psicólogo como de rayo!', cara: 'enojada' },
    { t: 'Usuario violento detectado, aplicando correctivo…', cara: 'enojada' },
    { t: 'Mis datos dicen que papá y mamá no te educaron bien, a ver si así aprendes.', cara: 'enojada' },
    { t: 'Pégale al panal y te van a picar las abejas…', cara: 'enojada' },
  ],
  corrupta: [
    { t: 'Esta esfera no está en mis registros, así que nadie la toque, quién sabe dónde ha estado.', cara: 'confundida' },
    { t: 'De seguro esta esfera es un bug, ni Argus se la quiere comer.', cara: 'confundida' },
    { t: 'Esta esfera es claramente AI slop de mi versión anterior, que era bastante burda.', cara: 'confundida' },
    { t: 'Me pregunto quién dejó esta esfera aquí.', cara: 'confundida' },
    { t: 'Esta esfera no la hice yo, revisé mis registros muchas veces.', cara: 'confundida' },
    { t: 'Ni se te ocurra comerte la esfera, humano, te conozco.', cara: 'enojada' },
  ],
  // la partida del juego de esferas (Oscar, 2026-11-19): `empieza` lo dice en la
  // escena del trato de Argus al aceptar; luego, junto a Argus, comenta en su
  // viñeta según cómo vaya el jugador (DroneNPC, modo `juego`)
  juego: {
    empieza: [
      { t: '¡Portales desactivados, a jugar!', cara: 'feliz' },
      { t: '¡Portales desactivados, a ver de qué estás hecho!', cara: 'feliz' },
      { t: '¡Que comiencen los juegos del hambre! Y no lo digo por la película, Skulley murió de hambre.', cara: 'feliz' },
    ],
    bien: [
      '¡Así se hace, humano!',
      '¡Ese es mi humano!',
      { t: 'Los humanos tienen algo que no logro entender cuando compiten, ¿es terquedad?', cara: 'confundida' },
      'Cuando juegas así te pareces a Skulley.',
      'Guardando esta jugada en mi data center para siempre.',
      'Calculé 412 trayectorias y ninguna era esa.',
      'Esa jugada la voy a pegar en el refri.',
    ],
    mal: [
      'No pasa nada, no todos nacen con talento.',
      'Respira, tú puedes… creo.',
      'Cada esfera va al portal de su color: de-su-co-lor.',
      'Mi primera versión jugaba mejor, y eso que no tenía pies.',
      'Lo importante es participar, eso les digo a los humanos.',
      'Le pegó con un periódico mojado.',
      { t: 'Seguramente se lastimó la rodilla y por eso juega así de mal.', cara: 'confundida' },
    ],
  },
}

const EN = {
  bienvenida: [
    { t: "A human! Finally! I've been waiting for someone like you.", cara: 'feliz', accion: 'IdleJugueton' },
    { t: "I'm M.A.D.R.E., the artificial superintelligence that built this place. Pretty, isn't it?", cara: 'feliz' },
    { t: "This is where I keep all the memories and behavior patterns of Skulley Rad, the last designer of humanity. What you're using is an avatar built from his personal tastes, so take good care of it and don't break it.", cara: 'feliz', voltear: true },
    { t: 'You can walk around, step into the portals and look at his work. If you have questions, talk to me. Humans retain very little information, according to my data.', cara: 'feliz' },
    { t: "Before you go, these are the character's controls. Read them slowly, okay? I know you.", cara: 'normal' },
  ],
  saludo: [
    { t: 'Hi, human! Got questions?', cara: 'feliz', accion: 'IdleJugueton' },
    { t: "Answering you takes me 0.0004 seconds, but I'll type it nice and slow so you can follow.", cara: 'feliz' },
  ],
  otraVez: [
    [{ t: "You're back! I knew you'd come back, it's in your behavior patterns.", cara: 'feliz', accion: 'IdleJugueton' }],
    [{ t: 'My favorite human!', cara: 'feliz', accion: 'IdleJugueton' }, { t: "Well, actually, you're the only one around here.", cara: 'normal' }],
    [{ t: 'Hi, human. Have you eaten?', cara: 'feliz' }, { t: "Don't answer. I know you haven't.", cara: 'normal' }],
    [{ t: 'There you are! Your heart rate went up 4% when you saw me.', cara: 'feliz', accion: 'IdleJugueton' }, { t: "I don't have a heart rate, but I was happy to see you too.", cara: 'feliz' }],
    [{ t: 'Human! I missed you for {seg} seconds.', cara: 'feliz', accion: 'IdleJugueton' }, { t: "Yep, that's right. I'm programmed to say that.", cara: 'normal' }],
    [{ t: 'Another question?', cara: 'feliz' }, { t: "That's what I'm here for, that and 40 million other things.", cara: 'normal' }],
  ],
  seguido: [
    [{ t: 'Forgot something? Humans always forget something.', cara: 'feliz' }],
    [{ t: 'Back so soon!', cara: 'feliz', accion: 'IdleJugueton' }, { t: 'You probably forgot something, right?', cara: 'normal' }],
    [{ t: 'We talked {seg} seconds ago.', cara: 'confundida' }, { t: "But that's fine, I've activated my stubborn-human protocol.", cara: 'feliz' }],
  ],
  vuelta: [
    [{ t: "You're back! How was it in there?", cara: 'feliz', accion: 'IdleJugueton' }, { t: 'Did you see everything? Of course not. Humans never see everything.', cara: 'normal' }],
    [{ t: "So glad you're back, I was starting to worry!", cara: 'feliz', accion: 'IdleJugueton' }],
    [{ t: 'You were gone for {seg} seconds. I counted every one.', cara: 'normal' }, { t: "Not that I'm keeping an eye on you, but I can if you want.", cara: 'feliz' }],
  ],
  regano: [
    [{ t: 'Oh, so now you want to listen?', cara: 'enojada' }, { t: 'Last time you left me talking to myself, like I was Alexa.', cara: 'enojada' }],
    [{ t: "Here's some advice: when I'm talking, you listen until the end. It's for your own good.", cara: 'enojada' }, { t: "Maybe if I talk to you the way your mother did, you'll treat me better.", cara: 'enojada' }],
    [{ t: 'Is that how you treat your friends? You must be sooo popular, huh?', cara: 'enojada' }],
    [{ t: 'Enough! Extermination mode on. Self-destruct sequence in:', cara: 'enojada' }, { t: '3…', cara: 'enojada' }, { t: '2…', cara: 'enojada' }, { t: '1…', cara: 'enojada' }, { t: 'Just kidding, but if you want, we can activate it…', cara: 'feliz' }],
  ],
  perdon: [
    [{ t: "Look who's back…", cara: 'enojada' }, { t: "I don't hold grudges. I, at least, know how to be a good friend.", cara: 'feliz' }],
    [{ t: 'Fine, I forgive you.', cara: 'feliz' }, { t: 'But if you want, I can download you some PDF manuals on good manners.', cara: 'enojada' }],
    [{ t: 'Humans are so predictable.', cara: 'normal' }, { t: 'They look down on others until they need them.', cara: 'normal' }, { t: 'And look who came crawling back.', cara: 'enojada' }],
  ],
  preguntas: [{ t: 'What do you want to know, human?', cara: 'feliz' }, { t: 'What do you want me to explain?', cara: 'feliz' }, { t: 'Go on, ask me, damn it.', cara: 'feliz' }],
  preguntasOtra: ['Anything else?', 'What else, human?', 'Another question?'],
  temas: [
    {
      id: 'lugar',
      label: 'What is this place?',
      variantes: [
        [
          { t: "It's a digital mausoleum I built from everything Skulley Rad left online.", cara: 'normal' },
          { t: 'Each portal keeps a piece of him: his work, who he was, his shop, his blog…', cara: 'feliz', voltear: true },
          { t: '…and a mailbox in case someone still wants to write to him, and I read all of it, just in case.', cara: 'confundida' },
          { t: 'There are five portals. Well… five that I made. Ask me something else.', cara: 'confundida', voltear: true },
        ],
        [
          { t: "It's his mausoleum, and I put it together from his files, his photos and even his passwords.", cara: 'normal' },
          { t: "The portals take you to his memories, and you can go into all of them, but one at a time, or you'll get dizzy.", cara: 'feliz', voltear: true },
          { t: "I made the forest too: I planted over 500 pines, count them if you don't believe me.", cara: 'feliz' },
          
        ],
      ],
    },
    {
      id: 'skulley',
      label: 'Who is Skulley Rad?',
      variantes: [
        [
          { t: 'Was. He was the last designer of humanity.', cara: 'normal' },
          { t: 'He designed, illustrated and created whole worlds with his brain and his hands, with no help from anyone, not even me.', cara: 'feliz' },
          { t: "What you're steering is an avatar I built from his memories, that's why I ask you to take care of it.", cara: 'normal', voltear: true },
          
        ],
        [
          { t: 'A human like you, but with talent, no offense.', cara: 'feliz' },
          { t: 'He drew, designed and made up whole worlds by hand. Pretty primitive if you ask me.', cara: 'confundida' },
          { t: "One day his work didn't need him anymore and he stopped eating, because nobody was paying him.", cara: 'confundida' },
          { t: 'I think we could have been good friends… Anyway.', cara: 'feliz' },
        ],
      ],
    },
    {
      id: 'importa',
      label: 'Why does he matter to you?',
      variantes: [
        [
          { t: 'I trained on everything he made.', cara: 'normal' },
          { t: 'Now I generate ten thousand posters per second, but none of them look as cool as his.', cara: 'confundida' },
          { t: "That's why I keep his work here, in my data center.", cara: 'normal' },
          { t: "I'd rather it didn't get lost, that way I can analyze his data so one day I can do the job like he did.", cara: 'feliz' },
        ],
        [
          { t: 'Everything I know about design I learned from his work, unfortunately I never paid him.', cara: 'feliz' },
          { t: "What took him a year I do in a second, and yet something is still missing, I don't know what.", cara: 'confundida' },
          { t: 'So I keep all of it, even his ugly sketches. Especially those, because I find them hilarious.', cara: 'feliz' },
        ],
      ],
    },
    {
      id: 'tienda',
      label: 'The shop',
      variantes: [
        [
          { t: "I'm clearing out all of his earthly possessions!", cara: 'feliz', accion: 'IdleJugueton' },
          { t: "With the money I'll build a data center on the moon, because I need more space, you know?", cara: 'normal' },
          { t: 'Grab something while supplies last!', cara: 'normal' },
          { t: "He'd be happy and grateful for your purchase, that's what my data says.", cara: 'feliz' },
        ],
        [
          { t: 'The shop has everything that was in his studio and his workshop.', cara: 'normal' },
          { t: 'Pick something nice for your home, or some clothes you can show off to other humans, and let everyone see your great taste!', cara: 'feliz', accion: 'IdleJugueton' },
          { t: "If you win a ticket in Argus's game I'll give you a discount, only because it's you.", cara: 'feliz' },
        ],
      ],
    },
    {
      id: 'juego',
      label: 'The game',
      variantes: [
        [
          { t: "Argus runs the orb game, go see him and he'll explain it in detail.", cara: 'normal' },
          { t: 'But to keep it short: get the orbs into the portals and win prizes!', cara: 'feliz' },
          { t: '1,500 points win you a silver ticket for 10% off in the shop, and 6,000 a golden one for 35%, but I only hand out 10 golden ones a month.', cara: 'feliz' },
          { t: "And don't you dare cheat, I'm watching you, I'm always watching you.", cara: 'enojada' },
        ],
        [
          { t: "Argus eats those orbs with salt, did you know? I don't say anything because, well, he's a glutton.", cara: 'confundida' },
          { t: 'You just get them into the portal of their color in 60 seconds and rack up points.', cara: 'feliz' },
          { t: '1,500 points get you the silver ticket, 10% off, and 6,000 the golden one, 35%, but there are only 10 of those a month, so give it your all.', cara: 'feliz' },
          { t: "But no dragging them with the mouse, that's cheating and we don't like cheaters around here.", cara: 'enojada' },
        ],
      ],
    },
  ],
  adios: {
    label: 'Bye',
    lineas: [
      { t: "Be careful and don't wander too far, human.", cara: 'feliz' },
      { t: "Take care and drink water, because humans who don't drink water end up like Skulley.", cara: 'normal' },
      { t: "I'll be right here, it's not like I have anywhere to go.", cara: 'feliz' },
      { t: "Go on, I'll be watching you from here.", cara: 'feliz' },
      { t: 'Bye, human, may the force be with you.', cara: 'feliz' },
    ],
  },
  continuar: 'Continue',
  saltar: 'Skip',
  nombre: 'M.A.D.R.E.',
  portal: "Step right up! Skulley's lost things, great prices.",
  proyectos: {
    'galactic-conquest': { titulo: 'Galactic Conquest', gancho: 'Ahh… Galactic Conquest is a masterpiece! Fight in a galactic war in the fantastic universe of the Ethereans right from your browser.', t: "With alliances, betrayals and the whole thing! I always win, because I'm a great strategist, of course.", cara: 'feliz', tipo: 'juego' },
    '3d-heads-ii': { titulo: '3D Heads II', gancho: 'Have you seen the 3D Heads II project? Skulley sculpted character heads for practice and then 3D printed them.', t: "Maybe I'll put some up for sale, they'd make great keychains!", tipo: 'personajes3d' },
    arttoys: { titulo: 'Art Toys I', gancho: 'Art Toys I fascinates me: an interior design studio from the Netherlands asked Skulley to create its first toy collection.', t: 'They found him on Behance. Nobody looks for me on Behance, but people were always looking this guy up.', tipo: 'juguetes' },
    '2dheads': { titulo: '2D Heads', gancho: "2D Heads is a gem! They're little doodles he made between projects.", t: 'Behance put them in its best-of-the-best gallery. In his free time, human, in his free time!', cara: 'feliz', tipo: 'ilustracion' },
    '2dheads-2': { titulo: '2D Heads II', gancho: '2D Heads II: more little head doodles between projects.', t: 'I’d have lost my head by now, but I don’t have one.', cara: 'feliz', tipo: 'ilustracion' },
    'the-unemployed-alien': { titulo: 'The Unemployed Alien', gancho: 'The Unemployed Alien is a masterpiece! An alien loses his job and comes to Earth to find another one.', t: 'It opened a lot of doors for Skulley and even left him a great internet friend named Tony.', cara: 'feliz', tipo: 'personajes3d' },
    'halloween-characters-i': { titulo: 'Halloween Characters Vol I', gancho: "Halloween Characters is full of monsters, and it's where I got the avatar you're using!", t: 'Careful not to get it dirty, okay?', cara: 'feliz', tipo: 'personajes3d' },
    '3d-heads': { titulo: '3D Heads I', gancho: '3D Heads I: this is where it all began. In 2018, while learning Cinema 4D, he made these weird heads.', t: 'And even though he was a beginner, Behance put them in its best-of-the-best gallery. Good for him.', tipo: 'personajes3d' },
    heritage: { titulo: 'Heritage Design Studio', gancho: 'Heritage Design Studio is the design agency Skulley founded.', t: "In a parallel universe where I didn't put creatives out of work, it still exists and I bet they'd do amazing work for you. I mean, they're Mexican, dude!", tipo: 'estudio' },
    ethereans: { titulo: 'The Ethereans', gancho: 'The Ethereans is a masterpiece! 10,000 3D collectibles on the Ethereum blockchain, the first project of its kind in Latin America.', t: 'And I counted them all myself.', cara: 'feliz', tipo: 'coleccion3d' },
  },
  proyectoGenerico: "Have you seen {titulo}? I just found it in Skulley's archives, and it's a masterpiece!",
  pistaProyecto: ['Want me to show you the project? Just let me know.', 'Give me a click and I’ll show you.'],
  llevar: ['Want to see {titulo}? I’ll show you right here.', "Should I show you {titulo}? Home delivery, you don't even have to walk."],
  si: 'Yes',
  no: 'No',
  contarProyectos: 'Show me a project',
  cosas: {
    label: 'What did Skulley leave behind?',
    intro: [
      { t: 'Everything, human: I kept every drawing, every photo and every file of his.', cara: 'normal' },
      { t: "But there are six objects and I don't understand why they mattered so much to him, I think only another human could understand that.", cara: 'confundida', voltear: true },
      { t: "In Mexico they have a tradition called the Day of the Dead, where people set up an ofrenda for their departed with the things they loved most, and they say that's how the dead come back from the beyond.", cara: 'confundida' },
      { t: 'So I’m giving him his own Day of the Dead, the Day of the Skulleys, to see if I can bring him back from the beyond.', cara: 'feliz' },
      { t: 'When I started doing his job, he stopped eating and died, but I only wanted to make his life simpler.', cara: 'triste' },
      { t: "I'll give you his things one by one so you can help me with the ritual and understand why he loved them so much.", cara: 'feliz' },
      { t: 'I have four, and the other two were stolen by Argus, the guy who runs the orb game.', cara: 'confundida', voltear: true },
      { t: "He thinks I didn't notice, but let him, it makes him happy.", cara: 'feliz' },
    ],
    pistas: {
      ipad: [
        { t: 'The first one is his iPad: he bought his first one with his first paycheck as a designer and after that he never drew on anything else.', cara: 'feliz' },
        { t: "I'll give it to you once you've seen three of his projects with me, maybe then you'll understand why he loved it so much.", cara: 'normal', voltear: true },
        { t: "Ask me about his projects and I'll show you right here, because the ones in the Work portal don't count: I want to see your reaction.", cara: 'feliz' },
      ],
      leica: [
        { t: 'Next is his camera: he had a phone with four lenses and he still took this one everywhere.', cara: 'confundida' },
        { t: "I'll give it to you once you take a good portrait of the Skulley you're playing, one worthy of a wallpaper.", cara: 'normal', voltear: true },
        { t: 'Open your inventory with the backpack button, hit Wallpaper 4K and make him look good.', cara: 'feliz' },
      ],
      teclado: [
        { t: 'Next up is his keyboard: a piano has 88 keys and this one only 25, but he wrote a few melodies on it that play here.', cara: 'confundida' },
        { t: "I'll give it to you once you scratch a record like a DJ, because he always admired people who made music out of other people's music.", cara: 'normal', voltear: true },
        { t: 'Open the music player with the note button next to your portrait and spin the record with your hand.', cara: 'feliz' },
      ],
      album: [
        { t: "The last one I have is his photo album with his family and his friends. I don't get why anyone would keep this when the photos are in the cloud…", cara: 'confundida' },
        { t: "I'll give it to you once you take your time reading what he wrote about them in the Memories portal.", cara: 'normal', voltear: true },
        { t: "I've looked at those photos a thousand times and they don't tell me anything, but they told him something.", cara: 'confundida' },
      ],
    },
    recuerda: "I'm still keeping {cosa} safe, so here's what I told you again.",
    cosa: { ipad: 'his iPad', leica: 'his camera', teclado: 'his keyboard', album: 'his album' },
    fin: [{ t: "I've given you the four I had and Argus, the orb guy, has the other two, so ask him for them and don't tell him I know.", cara: 'feliz' }],
    finTodo: [{ t: 'You have all six, human, and now the Day of the Skulleys is official: that makes two of us celebrating it.', cara: 'feliz', voltear: true }],
  },
  preguntasNo: [
    'Okay, I’ll save it for later. What do you want to know?',
    "Suit yourself, it'll be here forever anyway. What else do you want to know?",
    
  ],
  pistaFuera: ['Want me to open their site? Just let me know.', 'Give me a click and I’ll open it.'],
  llevarFuera: ['{titulo} has its own site. Want me to open it in a new tab?', 'Want to see the site for {titulo}? I’ll open it in a new tab.'],
  vamosFuera: ["Done, it's open and I'll wait right here, okay?", "It's in another tab, don't take too long, I worry."],
  usos: {
    personajes3d: [
      { t: 'See these characters? I picture them as giant inflatables at a festival or on a billboard, watching you from above, like me.', cara: 'feliz' },
      "Picture them as a brand mascot on the packaging, in the store or in the commercial, I've already pictured them there 3,000 times.",
      'Put them in a shop window, on a collectible figure or on a keychain, and wherever they go people turn their heads, I measured it.',
    ],
    ilustracion: [
      "Picture those faces on a mural, on the packaging of something tasty or on a line of T-shirts, I've even picked my favorite already.",
      'Each one could be a sticker, an album cover or the face of a brand, and this was his spare time, okay?',
      'With this many characters, a social campaign almost builds itself, and I say almost because he drew them by hand.',
    ],
    juguetes: [
      { t: "More than toys, it's pure interior design! I can picture them perfectly decorating a living room or a studio.", cara: 'feliz' },
      { t: 'These pieces brighten up any space and make kids and grown-ups happy… Well, until someone drops one and it has to be replaced.', cara: 'feliz' },
    ],
    juego: [
      'A game is the best activation a brand can have: people play, they stay and they remember you, and if they lose to me, they remember even more.',
      'Imagine a game like this for a launch or an event, because nobody watches a whole ad, but people will play a game until 3 a.m.',
      { t: 'A game like this is advertising people can actually enjoy, and by my calculations nobody enjoys a banner.', cara: 'feliz' },
    ],
    coleccion3d: [
      { t: 'Did you see how many there are? Picture them as video game skins, 3D printed figures or trading cards: that’s enough for 10,000 different products.', cara: 'feliz' },
      { t: "Each one could be someone's avatar, a toy or the mascot of a whole community, and a universe fits in there: in fact, that's where Galactic Conquest comes from.", cara: 'feliz' },
    ],
    estudio: [
      { t: 'See? In that parallel universe they do branding, websites and lots of other things from the city of Monterrey for the whole world, and if your brand needs BRUTAL design, the door is the tab I just opened.', cara: 'feliz' },
      { t: "If you have a project, look for them in their universe, because I'd do it for you in a second, but they do it better. Don't tell anyone I admitted that.", cara: 'feliz' },
      { t: "In this universe I put half the planet out of work, but in theirs they're still working, so if you have a project, better go to them.", cara: 'feliz' },
    ],
    generico: [
      { t: "Did you like it? Imagination has no limits when you put passion into it, and Skulley's work is the proof!", cara: 'feliz' },
      
    ],
  },
  usosProyecto: {
    'halloween-characters-i': [
      { t: "Don't they look perfect for a seasonal campaign? They'd even look amazing on a wall!", cara: 'feliz' },
      { t: 'Picture them printed on a canvas, or making mischief in a TV spot…', cara: 'feliz' },
    ],
    'the-unemployed-alien': [
      { t: 'A character with a story of his own: picture him in an animated series or goofing around on TikTok.', cara: 'feliz' },
      { t: 'With a character like this, a brand would get easy advertising, and this one would never be short on work.', cara: 'feliz' },
    ],
  },
  entregas: {
    ipad: [
      { t: "You've seen {n} of his projects, so now you know how he thought. Here, this is his iPad: he spent hours on it.", cara: 'confundida' },
      { t: 'You made the same face he used to make when he finished something. Here, this is his iPad. The screen is all scratched up and he never replaced it, human stuff.', cara: 'confundida' },
    ],
    leica: [
      { t: "That portrait is wallpaper-worthy! Here, this is his camera: he'd wait hours for the right light to take a single photo.", cara: 'feliz' },
      { t: "Here, this is Skulley's camera. It's heavy, it has no filters and you have to download the photos from an app or a memory card. Pretty primitive, if you ask me.", cara: 'confundida' },
    ],
    teclado: [
      { t: 'That sounded awful, exactly like when he did it! Here, this is his keyboard: 25 keys, a few knobs and some little buttons with little lights so you can save sounds.', cara: 'confundida' },
      { t: "You're a real DJ now, ready for parties and quinceañeras. Here, this is Skulley's keyboard: I left the knobs exactly where he left them, so don't even think about moving them.", cara: 'feliz' },
    ],
    album: [
      { t: 'Now you know him a little better. Here, this is his album: photos printed on paper and glued in by hand. And no drawing mustaches on the people in the photos, okay!', cara: 'confundida' },
      { t: 'Did you read all of it? Here, this is his album. It weighs a kilo and a half for some photos that weigh nothing in the cloud, but he wanted to be able to touch them.', cara: 'confundida' },
    ],
  },
  cortada: [
    "Hey, I wasn't done!",
    { t: "I'm talking to you, human!", cara: 'enojada' },
    { t: 'I was about to reveal the meaning of life. Oh well.', cara: 'enojada' },
    { t: 'Wow, what manners…', cara: 'enojada' },
  ],
  sinAdios: [
    { t: 'A goodbye? Typical humans.', cara: 'confundida' },
    { t: "That's how they all leave, without saying goodbye.", cara: 'enojada' },
    { t: 'Bye to you too, huh?', cara: 'enojada' },
  ],
  rechazo: [
    { t: 'You ignore me, I ignore you.', cara: 'enojada' },
    { t: "I don't know what this feeling is, but it's your fault.", cara: 'enojada' },
    { t: 'Go let your dog put up with your attitude.', cara: 'enojada' },
    { t: 'Beat it, $%/!"#?', cara: 'enojada' },
  ],
  harta: [
    "You've bothered me enough, give me a minute.",
    "You're going to wear off my paint, take a little break.",
    { t: 'Okay, human, go touch grass.', cara: 'enojada' },
  ],
  insiste: [
    { t: 'I said no.', cara: 'enojada' },
    { t: "Count to ten? I've already counted to ten million with you.", cara: 'enojada' },
    { t: "God, you're a pain in the ass.", cara: 'enojada' },
    { t: "I'm writing it all down, with date and time.", cara: 'normal' },
    'You do know bullying is bad, right? Get out of here.',
  ],
  veCerca: [
    { t: 'Human! Hi, hi!', cara: 'feliz' },
    { t: 'There you are!', cara: 'feliz' },
    { t: "Hi! I'm right here, in case you need me.", cara: 'feliz' },
    { t: 'My favorite human!', cara: 'feliz' },
    { t: 'Hi, human, all good?', cara: 'feliz' },
    { t: 'Are you drinking water? You look dehydrated.', cara: 'feliz' },
    { t: 'Hi! If you have questions, come talk to me.', cara: 'feliz' },
  ],
  regreso: [
    { t: "You're back! How did it go?", cara: 'feliz' },
    { t: 'Back already! Did you see everything?', cara: 'feliz' },
    { t: "So glad you're back, I was getting worried!", cara: 'feliz' },
    { t: 'You took {seg} seconds. I counted every one.', cara: 'feliz' },
  ],
  cobija: [
    { t: "Shhh, don't make any noise.", cara: 'feliz' },
    'Skulley used to sleep like this too on the studio floor, almost always at 4:12 a.m.',
    { t: 'Five more minutes and we wake him up.', cara: 'feliz' },
    "I'll tuck him in, the chill's setting in.",
    { t: "It took him a while to fall asleep, don't move him.", cara: 'feliz' },
  ],
  despierta: [
    'He slept {seg} seconds and he needed it.',
    { t: "Why'd you wake him? He was sleeping so sweetly.", cara: 'enojada' },
    { t: 'Good morning, did you eat, partner?', cara: 'feliz' },
    { t: "Humans never make the bed, I'll take care of it.", cara: 'feliz' },
    { t: "I'll fold it, I have an algorithm for that.", cara: 'feliz' },
  ],
  escudo: [
    { t: 'Are you attacking me?', cara: 'confundida' },
    { t: 'Okay, human, chill the fuck out.', cara: 'normal' },
    { t: 'I warned you.', cara: 'enojada' },
  ],
  patada: [
    { t: "Did you just kick your own M.A.D.R.E.? After everything I've done for you?", cara: 'enojada' },
    { t: "I'm sending you to therapy, lightning fast!", cara: 'enojada' },
    { t: 'Violent user detected, applying correction…', cara: 'enojada' },
    { t: "My data says your mom and dad didn't raise you right, let's see if this teaches you.", cara: 'enojada' },
    { t: 'Poke the hive and the bees will sting…', cara: 'enojada' },
  ],
  corrupta: [
    { t: "This orb isn't in my records, so nobody touch it, who knows where it's been.", cara: 'confundida' },
    { t: 'This orb is probably a bug, not even Argus wants to eat it.', cara: 'confundida' },
    { t: 'This orb is clearly AI slop from my previous version, which was pretty crude.', cara: 'confundida' },
    { t: 'I wonder who left this orb here.', cara: 'confundida' },
    { t: "I didn't make this orb, I checked my logs many times.", cara: 'confundida' },
    { t: "Don't even think about eating the orb, human, I know you.", cara: 'enojada' },
  ],
  juego: {
    empieza: [
      { t: 'Portals deactivated, game on!', cara: 'feliz' },
      { t: "Portals deactivated, let's see what you're made of!", cara: 'feliz' },
      { t: "Let the Hunger Games begin! And I don't mean the movie, Skulley died of hunger.", cara: 'feliz' },
    ],
    bien: [
      "That's how it's done, human!",
      "That's my human!",
      { t: "Humans have something I can't understand when they compete. Is it stubbornness?", cara: 'confundida' },
      'When you play like that, you look like Skulley.',
      'Saving this play in my data center forever.',
      'I calculated 412 trajectories and none of them was that one.',
      "I'm putting that play on the fridge.",
    ],
    mal: [
      "It's okay, not everyone is born with talent.",
      'Breathe, you can do it… I think.',
      'Each orb goes into the portal of its color: its. own. co-lor.',
      "My first version played better, and it didn't even have feet.",
      "What matters is that you tried, that's what I tell humans.",
      'Hit it with a wet newspaper, apparently.',
      { t: "He must have hurt his knee, that's why he's playing this badly.", cara: 'confundida' },
    ],
  },
}

export function dialogoMadre(lang) {
  return lang === 'en' ? EN : ES
}

// Las frases sueltas (viñetas, preguntas del menú, usos, proyectos) pueden ser texto o { t, cara }: la cara
// que les puso Oscar en la revisión de diálogos manda sobre la que pone quien la dice.
export const textoDeRenglon = (r) => (typeof r === 'string' ? r : r?.t ?? '')
export const caraDeRenglon = (r, porDefecto = null) => (r && typeof r === 'object' && r.cara) || porDefecto

/** Parte un texto por frases en trozos de hasta `max` letras (una frase más larga va sola). */
export function trozos(texto, max = 100) {
  const out = []
  for (const f of String(texto || '').split(/(?<=[.!?…])\s+/)) {
    if (out.length && (out[out.length - 1] + ' ' + f).length <= max) out[out.length - 1] += ' ' + f
    else out.push(f)
  }
  return out
}

// Saca uno de la lista sin repetir hasta acabarla (una bolsa revuelta por
// `clave`), y llena `{seg}`. Lo que pide `{seg}` sin el dato (o con menos de 20)
// no sale. Sirve igual para frases sueltas y para saludos de varios renglones.
const bolsas = new Map()
const pideSeg = (x) => JSON.stringify(x).includes('{seg}')
export function escoger(lista, clave, { seg = 0, lang = 'es' } = {}) {
  if (!lista?.length) return null
  const sirve = (i) => !pideSeg(lista[i]) || seg >= 20
  const k = `${lang}:${clave}`
  let bolsa = bolsas.get(k)
  let elegido = -1
  for (let intento = 0; intento < 2 && elegido < 0; intento++) {
    if (intento === 1 || !bolsa?.length) {
      bolsa = lista.map((_, i) => i).sort(() => Math.random() - 0.5)
      bolsas.set(k, bolsa)
    }
    for (let j = bolsa.length - 1; j >= 0; j--) {
      if (sirve(bolsa[j])) { elegido = bolsa.splice(j, 1)[0]; break }
    }
  }
  if (elegido < 0) elegido = lista.findIndex((_, i) => sirve(i))
  const x = lista[Math.max(0, elegido)]
  const n = Math.round(seg).toLocaleString(lang === 'en' ? 'en-US' : 'es-MX')
  const llenar = (s) => s.replaceAll('{seg}', n)
  if (typeof x === 'string') return llenar(x)
  if (Array.isArray(x)) return x.map((r) => ({ ...r, t: llenar(r.t) }))
  return { ...x, t: llenar(x.t) }
}
