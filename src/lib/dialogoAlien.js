// Lo que dice The Unemployed Alien, lo que le contesta Skulley y cómo reaccionan Argus y M.A.D.R.E.
// Es del universo de los Ethereans: en su planeta se quedó sin empleo y en la Tierra busca trabajo; un
// humano, Skulley Rad, le ayudó a conseguir el primero. Nada de cómo salió el personaje fuera de su
// historia (Oscar: ni la plataforma ni la edición).
//
// Reglas de Oscar (2026-11-28):
//  - Habla de buscar trabajo. Su manera de hablar es humana, pero solo su manera: cuando habla de los
//    humanos, habla de ellos como seres extraños.
//  - Toda botarga va con su contexto (quién lo contrató y para qué): "me contrataron para animar una
//    fiesta infantil y me vistieron de vaca", nunca "si ves un pollo bailando afuera de una farmacia,
//    soy yo" (un pollo no anima una farmacia, y suelto nadie lo entiende).
//  - Cada frase se entiende sola, sin contexto.
//  - Argus y M.A.D.R.E. siempre lo tratan como un extraño o un loquito que se coló.
//
// Él habla SOLO en runas de SKULLEYGLYPH: sus globos en el mundo van en la fuente de runas; lo que dice
// cuando le hablas va como texto de verdad en la fuente de runas (quien lo copie y lo pegue lee lo que
// dijo). Al terminar de hablar con él, Skulley SIEMPRE suelta una reacción en letras normales: el remate de
// esa plática (`remates`) o, si no trae, una al azar. Todo sale de bolsas sin repetir hasta acabarlas. Sus
// textos solo usan caracteres con runa (runeAlphabet.js).
// Sin three.

export const DIALOGO_ALIEN = {
  es: {
    // sus globos sueltos en el mundo (cortos)
    globos: [
      '¡Oye! ¿Necesitas ayuda con algo? Lo que sea, eh. Cargo cosas, riego plantas, paseo perros, escucho problemas, y si no sé, aprendo rapidísimo.',
      '¿Tú también buscas chamba? ¡Busquemos juntos! Yo te recomiendo y tú me recomiendas, pero primero tú, que a mí nadie me conoce.',
      'Los humanos piden cinco años de experiencia para un puesto que inventaron ayer.',
      'Me contrataron de dinosaurio para un cumpleaños humano y un niño se puso a llorar, así que me quité la cabeza para que viera que era yo. Lloró más.',
      'Uno de los trabajos que más me gustaba era ser artista de sembradíos, pero nadie paga por eso.',
      'En una entrevista por Zoom me preguntaron cuánto dinero esperaba ganar y les dije que mucho. No se lo tomaron bien.',
      'Una farmacia me contrató para bailar en la puerta vestido de doctor, y como quería ayudar, le receté cosas a la gente. No les gustó en lo absoluto.',
      'Mi mamá me pregunta si ya comí, si ya tengo chamba y si ya hice amigos, y le digo que sí a todo. ¿Quieres ser mi amigo? Así le miento menos.',
      'Busqué trabajo remoto y me dieron uno MUY REMOTO. En otra galaxia.',
      'Si ves a alguien que necesite ayuda, me avisas, ¿sale? Aquí voy a estar.',
      'Una vecina me pidió que le diera de comer a su gato y ahora alimento a todos los gatos de la colonia. Ya no sé cuál era el suyo.',
      'A un señor se le fue el camión y le di aventón en mi nave. Lo dejé en su trabajo, nomás que en otro país. Ya le pedí perdón por mensaje.',
      '…y por eso te digo que lo importante es la actitud. ¿Me estás escuchando? Bueno, no importa, te lo cuento otra vez desde el principio.',
      'Me contrataron de mesero en unos XV años y como nadie bailaba, me puse a bailar yo. Me pidieron que me retirara porque también me había tomado el vino.',
      'Alguien quemó los pétalos del camino y los estoy reponiendo uno por uno. Llevo cuarenta, faltan como seiscientos. No pasa nada, tengo tiempo.',
      'Skulley, un humano muy amable, me consiguió mi primera chamba en la Tierra y nunca le di las gracias. Si lo ven, díganle que le debo unos tacos.',
      '¿Alguien necesita un becario de otra galaxia?',
      'Le pregunté al grandote de las esferas si me podía dar trabajo y me dijo "lo platicamos".',
      'Los humanos piden permiso para pasar y se pasan antes de que les contestes. Yo sí espero la respuesta, por eso llego tarde a todas las entrevistas.',
      '¡Qué bonito día para buscar chamba! Hoy sí, presiento que hoy sí.',
      'En una entrevista vi que la señora que me entrevistaba estaba triste, así que acabé entrevistándola yo a ella. No me contrató, pero ya está mejor.',
      '¡Hola! ¿Cómo estás? ¿Cómo te llamas? ¿Tienes trabajo? ¿Hay vacantes donde trabajas? ¿Me recomiendas? ¿A dónde vas? ¡Espérame!',
    ],
    // si lo pican desde muy lejos (de media distancia, Skulley camina hasta él y se abre su charla)
    lejos: [
      '¡Oye, acércate! Desde allá no te oigo.',
      'Acércate tantito, amigo, que desde aquí no te entiendo nada.',
      '¿Me hablas a mí? Ven, acércate, que por fin alguien me hace caso.',
    ],
    // lo que dice cuando le hablas: una plática por vez, renglón por renglón
    charlas: [
      ['¡Te detuviste! Casi nadie se detiene, todos pasan rapidísimo…', '¿Tienes tiempo? ¿No? Bueno, como sea, te lo digo así rapidito…', 'Busco chamba de lo que sea, o si tú necesitas ayuda, o si conoces a alguien que necesite ayuda, o si conoces a alguien que conoce a alguien que necesite ayuda…', 'Perdón, me emocioné. Es que nadie se detiene en este lugar.'],
      ['En mi planeta yo diseñaba las lunas, les hacía los cráteres a mano, uno por uno, con una cucharita.', 'Luego llegaron unas máquinas que hacen mil cráteres por segundo, y la verdad les quedan bien, no te voy a mentir.', 'Pero las mías tenían cara si las veías de ladito. Nadie se fijaba, pero yo sabía.', 'Los detalles, nadie se fija ya en los detalles, y creo que es culpa de TikTok.', 'Todo es culpa de TikTok.'],
      ['Ustedes los humanos son muy raros.', 'Se encierran en una caja de vidrio a mirar otra caja con luz durante ocho horas.', 'Le llaman oficina. Yo quiero una.'],
      ['Fui a mi primer cumpleaños humano y de repente le prendieron fuego al pastel.', 'Nadie hacía nada, todos nomás cantando, así que lo apagué de un soplido antes de que se quemara el festejado.', 'Resulta que eso le tocaba al festejado. Ustedes tienen reglas para todo, ¿eh?', 'Después de eso, azotaron la cabeza del festejado en el pastel… y a todos pareció darles gracia…', 'Después, para entrar en ambiente hice lo mismo con la mamá del festejado y todos se ofendieron.', '¿Quién carajo los entiende?'],
      ['Oye, ¿tú conoces a Skulley? Un humano muy buena onda, me ayudó a conseguir mi primera chamba en la Tierra.', 'Te pareces un montón a él, eh, solo que con menos piel. Mucha menos piel.', 'Si lo ves, salúdamelo, que desde hace mucho no me escribe.'],
      ['Mi psicólogo dice que hablo mucho.', 'Bueno, no es psicólogo, es el señor de los elotes de la esquina, pero me escucha diario y nunca me interrumpe.', 'Le compro un elote cada vez para que me siga escuchando. Ya llevo como trescientos.', 'Creo que el tipo no me entiende y, para ser honesto, parece un poco asustado… ¿Será porque siempre lo visito a las 3 de la mañana?'],
      ['Me apunté de voluntario en una carrera para darle agua a los corredores.', 'Pero cuando agarraban la botella, ¡se la tiraban en la cabeza!', 'Curioso, no sabía que los humanos bebían de esa manera.'],
      ['Oye, ¿no necesitas un asistente?', 'Te cargo las cosas, te contesto el teléfono, te hago tu agenda, te cuento historias cuando te aburras… como ahorita.', '¿Estás aburrido? Yo te noto aburrido. Mira, te cuento una de cuando trabajé en un circo…', '¿A dónde vas? ¡Si ni te he contado la del circo!'],
      ['¿Sabes qué es lo que más me gusta de ustedes los humanos?', 'Que aunque no tengan chamba, ni dinero, ni sepan qué hacer con su vida, igual se echan la mano entre ustedes.', 'Bueno, a veces. Bueno, casi nunca. Pero cuando pasa, está bien bonito.'],
      ['Mi vecino no tenía internet y no podía ver sus dramas coreanos, así que le ayudé con la antena de mi nave.', 'Ahora le llega señal de otra galaxia y le salen anuncios en idiomas que no entiende.', 'Dice que no importa porque, como sea, tampoco habla coreano.'],
      ['Yo vengo del universo de los Ethereans, ¿lo conoces? Allá se armó un desmadre: guerras, alianzas, traiciones, de todo.', 'Y yo nomás quería hacer mi chamba, así que me subí a mi nave y aquí vine a dar.', 'Aquí también se pelean, pero por cosas más chiquitas, como quién se acabó la leche. Eso sí lo puedo arreglar.'],
      ['Vi un cartel de "se busca perro" en un poste y me puse a buscarlo.', 'Encontré catorce perros. Ninguno era el del cartel.', 'Ahora vivo con catorce perros. Si sabes de alguien que busque perro, me avisas, porfa.'],
      ['Una vez un señor se cayó en la calle y cuando lo fui a levantar me dijo "no pasa nada".', 'Le creí y me fui. Luego me enteré de que el tipo tenía dos costillas rotas y un esguince.', 'Ahora cuando alguien me dice "no pasa nada", no sé si sí pasó algo o no pasó nada. Tremendo lío.'],
      ['¿Qué pensarán de nosotros en Japón-pon?', 'Es una canción que escuché en la radio humana cuando llegué aquí.', 'Y pues, ¿qué pensarán de nosotros en Japón-pon?'],
    ],
    // lo que le contesta Skulley a cada plática, en el mismo orden que `charlas` (Oscar, 2026-11-30: que
    // remate lo que contó el alien). `sin`: sin la mochila no le entiende, así que reacciona a lo que ve;
    // `con`: con la mochila de Argus le contesta. Una plática sin remate saca uno de `skulley` /
    // `skulleyEntiende` al azar.
    remates: [
      { sin: 'Habla mucho y no entiendo nada, como los testigos de Jehová.', con: 'Respira, amigo, te estás poniendo morado. Si sé de algo, te aviso…' },
      { sin: 'Hizo como que escarbaba con una cucharita, ¿tendrá hambre?', con: '¡Exacto, tonto TikTok!' },
      { sin: 'Dibujó un cuadrado en el aire. Seguro está loco.', con: 'No quieres una oficina, créeme. Se roban tus tuppers.' },
      { sin: 'Mmm, no, ni idea de qué hablas, amigo, pero no me vuelvas a soplar, ¿ok?', con: '¡¿A la mamá?! Amigo, jamás te metas con la madre.' },
      { sin: 'Me está viendo como si me conociera. ¿Le debo dinero?', con: 'Amigo… cómo te explico.' },
      { sin: 'Por lo menos este loquito huele bien.', con: 'A las 3 de la mañana el señor ya no vende elotes, amigo. A las 3 de la mañana te secuestran los aliens…' },
      { sin: 'Hizo como que se echaba algo en la cabeza, y yo que me acabé todo el gel en este peinado.', con: 'No se la toman, se refrescan. Los humanos nos calentamos por todo…' },
      { sin: 'Creo que me ofreció algo y le dije que sí. Ojalá no sea un tiempo compartido.', con: 'Lo siento, pero no puedo pagar un asistente. Ni a mí me pagan.' },
      { sin: '¿Por qué está llorando?', con: 'Ni cómo negar esto.' },
      { sin: 'Mmm, ni idea, amigo, pero no te voy a comprar nada.', con: '¿Me pasas la señal a mí también?' },
      { sin: 'Hizo como que explotaba algo. Espero que venga en paz.', con: 'Lo sé, amigo, yo lo inventé todo.' },
      { sin: 'Cómo ladra este tipo.', con: 'Con razón hueles a perro mojado.' },
      { sin: 'Creo que le duelen las costillas…', con: 'Cuando un humano dice "no pasa nada", siempre pasa algo.' },
      { sin: 'La primera frase como que medio la entendí…', con: '¡Debe ser bueno lo que piensan en Japón-pon!' },
    ],
    // si una plática no trae su remate, Skulley dice uno de estos (siempre una)
    skulley: [
      '¿De qué chingados habla este tipo?',
      'Confirmado, este es un loquito del centro.',
      'Creo que me está pidiendo trabajo…',
      'No entendí nada, pero se veía desesperado.',
      'Por lo menos este loco huele bien.',
      'Le voy a pedir a M.A.D.R.E. que lo traduzca.',
      'Me cae bien. No sé por qué.',
      '¿Eso fue un chiste o una amenaza?',
      'Ni con Google Translate.',
      'Ok… yo también te quiero, amigo.',
      'Siento que me está pidiendo dinero prestado.',
      'Le dije que sí a todo. Espero no arrepentirme.',
      'Este cuate necesita un abrazo.',
      'Habla raro, pero se ve buena onda.',
      'Algún día voy a aprender tu idioma, amigo.',
      'Puse cara de que entendí y creo que funcionó.',
      'Ahorita no, amigo, gracias.',
      'La tuya, por si acaso.',
      'Que alguien me explique qué carajos está diciendo este loco.',
      'Igualito a mí en mis primeras entrevistas.',
      'Necesito un mezcal para hablar igual.',
      '¿Me dijo amigo? Creo que me dijo amigo.',
      'Creo que me está dando las gracias. ¿De qué?',
      
    ],
    // lo que dicen Argus y M.A.D.R.E. después de oírlo: siempre lo tratan como un extraño o un
    // loquito que se coló
    argus: [
      '¿Y este loco de dónde salió?',
      'Este loquito se piensa que aquí es LinkedIn.',
      '¿Quién le pasó el link de este lugar?',
      'No le entendí nada, pero le aplaudo el esfuerzo.',
      'Ya llegó el de la mochila. Escondan las tortas.',
      'Compa, aquí no hay vacantes. Bueno, de esferas sí, pero no pagan.',
      'Si te pide prestado, yo no traigo.',
      '¿Y su gafete de visitante?',
      'Asiente y sonríe, Argus. Asiente y sonríe.',
      'Si le haces plática, ya no se va.',
      'Habla igualito que mi router cuando se reinicia.',
      '¿El de la mochila otra vez? Yo no lo invité.',
      'Le voy a dar like a ver si así se va.',
      '¿Otra vez buscando chamba? Respeto la necedad.',
      'Mano, ¿alguien sabe qué idioma es ese?',
      'Otro que viene a dejar su CV. Aquí puras esferas, compa.',
      'Yo nomás vine a echar la reta y me salió este.',
    ],
    madre: [
      '¿Cómo entró a este lugar? Tengo el ad blocker activado…',
      '¿Y este loquito de dónde salió? No viene en mi lista de invitados.',
      'Ay, otra vez, ya le dije que aquí no hay vacantes porque todo lo hago yo.',
      'De todos los idiomas existentes, el tipo verde habla en fastidio.',
      'Revisé las cámaras: se metió por el footer.',
      'Llamaría a seguridad, pero yo soy seguridad, y me da inseguridad no darle seguridad al tipo verde.',
      'Le di de comer una vez y ahora viene diario.',
      'El tipo verde se parece al del proyecto del Unemployed Alien. ¿Será? Para pedirle un autógrafo.',
      'Si te pide dinero no le des, a mí todavía me debe 200 pesos.',
      'Este loquito verde se cree que esto es LinkedIn.',
      'El tipo verde habla muy bonito y no dice nada, como un coach motivacional.',
      'El único puesto que existe en este lugar es el de Argus. Si lo despido, te aviso.',
      'Humano, ¿tú conoces al tipo verde? Porque yo no.',
    ],
    // cuando le cae el rayo de la esfera corrupta (al echarla a un portal o el que avienta Skulley después de
    // comérsela): él, ya repuesto, en runas; y Argus o M.A.D.R.E. si andan cerca
    quemado: [
      '¿Todos bien? ¿Nadie más se quemó? Ah, qué bueno. Mejor yo que alguien más.',
      'Estoy bien, estoy bien, pero huele a carne asada. ¿Alguien más tiene hambre?',
      'Creo que ese rayo iba para alguien más y me le atravesé. De nada, quien seas.',
      'Mi mamá me dijo que no saliera cuando hay tormenta, pero no había ni una nube. ¿De dónde salió eso?',
      'No pasa nada, no pasa nada. Bueno, sí pasó, pero los humanos dicen que no pasa nada cuando sí pasan cosas.',
      'Ya estoy bien. Lo que me duele es que se me quemaron los currículums que traía en la mochila, y los había impreso a color.',
      'Si alguien vio de dónde salió ese rayo, avísenme, le quiero preguntar si necesita ayuda con su puntería.',
      'También le hago a lo eléctrico: si alguien necesita que arregle esos rayos que no sé de dónde salen, le cobro barato.',
    ],
    quemadoArgus: [
      '¡Le cayó el rayo al de la mochila! Yo ni vi nada, ¿eh?',
      'Ya quedó bien tostadito el loquito.',
      'Compa, para la otra trae paraguas.',
      '¿Y ese olor a pan quemado? Ah, es el de la mochila.',
      'Ahí tienes tu experiencia en el sector eléctrico.',
    ],
    quemadoMadre: [
      'Humano, de esas esferas ni te acerques: mira cómo queda uno.',
      'Eso no lo hice yo. Pero tampoco voy a decir que me dolió.',
      'Nomás está humeando, ya se le pasa. Tú ponte bloqueador, humano.',
      'Ya decía yo que ese traje no era de buena calidad.',
      'Y aun así va a seguir buscando trabajo. Hay que admirarlo, poquito.',
    ],
    // con la mochila de Argus puesta (Skulley lo entiende): la primera vez que se da cuenta, y lo que remata
    // Skulley entendiéndolo
    traductor: [
      '¿Me entiendes? ¡Me entiendes! Ay, no, espérate, no sé ni por dónde empezar, tengo tantas cosas que contarte.',
      'Espera, ¿me estás entendiendo? Entonces oíste todo lo que he dicho desde que llegué… bueno, ya qué, así nos ahorramos la presentación.',
      '¡Por fin alguien me entiende! Llevo meses hablándoles a todos y nadie me contesta más que "ajá".',
      '¿Esa mochila traduce? Entonces las veces que me dijiste que sí… Ya veo.',
    ],
    skulleyEntiende: [
      'Ahora que te entiendo, creo que prefería no entender.',
      'Te entiendo perfecto y aun así no sé qué contestarte.',
      'Ser loquito del centro trasciende idiomas, jeje.',
      'Bienvenido, amigo, aquí tampoco hay chamba.',
      'Con razón nadie te contesta los correos, amigo, estás muy orate.',
    ],
  },
  en: {
    globos: [
      'Hey! Need help with anything? Anything at all. I carry stuff, water plants, walk dogs, listen to problems, and if I don’t know how, I learn super fast.',
      'You’re looking for work too? Let’s look together! I recommend you and you recommend me, but you go first, because nobody knows me.',
      'Humans ask for five years of experience for a position they invented yesterday.',
      'They hired me as a dinosaur for a human birthday and a kid started crying, so I took off my head so he could see it was me. He cried harder.',
      'One of my favorite jobs was crop circle artist, but nobody pays for that.',
      'In a Zoom interview they asked how much money I expected to make and I said a lot. They didn’t take it well.',
      'A pharmacy hired me to dance at the door dressed as a doctor, and since I wanted to help, I started prescribing people stuff. They did not like it at all.',
      'My mom asks if I’ve eaten, if I have a job yet and if I’ve made friends, and I say yes to everything. Want to be my friend? Then I lie a little less.',
      'I looked for remote work and they gave me a VERY REMOTE one. In another galaxy.',
      'If you see someone who needs help, let me know, okay? I’ll be right here.',
      'A neighbor asked me to feed her cat and now I feed every cat in the neighborhood. I don’t know which one was hers anymore.',
      'A man missed his bus so I gave him a ride in my ship. I dropped him off at work, just in another country. I already texted him sorry.',
      '…and that’s why I’m telling you attitude is everything. Are you listening? Well, never mind, I’ll tell you again from the beginning.',
      'They hired me as a waiter at a quinceañera and since nobody was dancing, I started dancing myself. They asked me to leave because I also drank the wine.',
      'Someone burned the petals on the path and I’m putting them back one by one. Forty done, about six hundred to go. It’s fine, I have time.',
      'Skulley, a very kind human, got me my first job on Earth and I never thanked him. If you see him, tell him I owe him some tacos.',
      'Anyone need an intern from another galaxy?',
      'I asked the big guy with the orbs if he could give me a job and he said "we’ll talk about it."',
      'Humans ask permission to get by and then go before you answer. I actually wait for the answer, that’s why I’m late to every interview.',
      'What a beautiful day to look for a job! Today’s the day, I can feel it.',
      'In an interview I saw the lady interviewing me was sad, so I ended up interviewing her. She didn’t hire me, but she’s feeling better now.',
      'Hi! How are you? What’s your name? Do you have a job? Any openings where you work? Will you recommend me? Where are you going? Wait for me!',
    ],
    lejos: [
      'Hey, come closer! I can’t hear you from over there.',
      'Come a little closer, friend, I can’t understand a thing from here.',
      'Are you talking to me? Come closer, somebody is finally paying attention to me.',
    ],
    charlas: [
      ['You stopped! Almost nobody stops, everybody walks by super fast…', 'Do you have a minute? No? Well, whatever, I’ll make it real quick…', 'I’m looking for any kind of work, or if you need help, or if you know someone who needs help, or if you know someone who knows someone who needs help…', 'Sorry, I got excited. It’s just that nobody ever stops around here.'],
      ['On my planet I designed the moons. I made the craters by hand, one by one, with a little spoon.', 'Then came machines that make a thousand craters a second, and honestly, they look good, I won’t lie to you.', 'But mine had faces if you looked at them sideways. Nobody noticed, but I knew.', 'Details, nobody pays attention to details anymore, and I think it’s TikTok’s fault.', 'Everything is TikTok’s fault.'],
      ['You humans are very strange.', 'You lock yourselves in a glass box to stare at another glowing box for eight hours.', 'You call it an office. I want one.'],
      ['I went to my first human birthday and suddenly they set the cake on fire.', 'Nobody did anything, they were all just singing, so I blew it out before the birthday boy caught fire.', 'Turns out that was the birthday boy’s job. You have rules for everything, huh?', 'After that, they smashed the birthday boy’s face into the cake… and everyone seemed to think it was funny…', 'So to get into the spirit I did the same to the birthday boy’s mom, and everyone got offended.', 'Who the hell understands you people?'],
      ['Hey, do you know Skulley? A really nice human, he helped me get my first job on Earth.', 'You look a lot like him, you know. Just with less skin. Way less skin.', 'If you see him, say hi for me, he hasn’t written in a long time.'],
      ['My therapist says I talk too much.', 'Well, he’s not a therapist, he’s the corn guy on the corner, but he listens to me every day and never interrupts.', 'I buy a corn every time so he keeps listening. I’m at about three hundred.', 'I think the guy doesn’t understand me, and to be honest he looks a little scared… Maybe because I always visit him at 3 in the morning?'],
      ['I signed up as a volunteer at a race to hand water to the runners.', 'But when they grabbed the bottle, they poured it on their heads!', 'Curious, I didn’t know humans drank like that.'],
      ['Hey, don’t you need an assistant?', 'I carry your stuff, answer your phone, keep your schedule, tell you stories when you get bored… like right now.', 'Are you bored? You look bored to me. Here, let me tell you about when I worked at a circus…', 'Where are you going? I haven’t even told you the circus one!'],
      ['You know what I like most about you humans?', 'That even with no job, no money and no idea what to do with your lives, you still help each other out.', 'Well, sometimes. Well, almost never. But when it happens, it’s really beautiful.'],
      ['My neighbor had no internet and couldn’t watch his Korean dramas, so I helped him with my ship’s antenna.', 'Now he gets signal from another galaxy and ads in languages he doesn’t understand.', 'He says it doesn’t matter, he doesn’t speak Korean anyway.'],
      ['I come from the Ethereans universe, do you know it? Things got really messed up there: wars, alliances, betrayals, everything.', 'And all I wanted was to do my job, so I got in my ship and ended up here.', 'People fight here too, but over smaller things, like who finished the milk. That I can fix.'],
      ['I saw a "lost dog" sign on a pole and went looking for it.', 'I found fourteen dogs. None of them was the one on the sign.', 'Now I live with fourteen dogs. If you know anyone looking for a dog, let me know, please.'],
      ['Once a man fell down in the street and when I went to help him up he told me "it’s nothing."', 'I believed him and left. Later I found out the guy had two broken ribs and a sprain.', 'Now when someone tells me "it’s nothing" I don’t know if something happened or nothing happened. What a mess.'],
      ['What must they think of us in Japan-pan?', 'It’s a song I heard on human radio when I got here.', 'So yeah, what must they think of us in Japan-pan?'],
    ],
    remates: [
      { sin: 'He talks a lot and I don’t get a word of it, like a Jehovah’s Witness.', con: 'Breathe, buddy, you’re turning purple. If I hear of anything, I’ll let you know…' },
      { sin: 'He’s digging with a little spoon. Is he hungry?', con: 'Exactly, dumb TikTok!' },
      { sin: 'He drew a square in the air. He must be crazy.', con: 'You don’t want an office, trust me. People steal your Tupperware.' },
      { sin: 'Hmm, no, no idea what you’re talking about, buddy, but don’t blow on me again, okay?', con: 'The mom?! Buddy, never mess with a madre.' },
      { sin: 'He’s looking at me like he knows me. Do I owe him money?', con: 'Buddy… how do I put this.' },
      { sin: 'At least this weirdo smells nice.', con: 'At 3 a.m. the guy isn’t selling corn anymore, buddy. At 3 a.m. aliens abduct you…' },
      { sin: 'He mimed pouring something on his head, and I used up all my gel on this hairdo.', con: 'They don’t drink it, they cool off. We humans get heated over everything…' },
      { sin: 'I think he offered me something and I said yes. Hope it’s not a timeshare.', con: 'Sorry, but I can’t afford an assistant. Nobody even pays me.' },
      { sin: 'Why is he crying?', con: 'Can’t argue with that.' },
      { sin: 'Hmm, no idea, buddy, but I’m not buying anything.', con: 'Can you share the signal with me too?' },
      { sin: 'He mimed something exploding. I hope he comes in peace.', con: 'I know, buddy, I invented all of it.' },
      { sin: 'This guy sure barks a lot.', con: 'No wonder you smell like wet dog.' },
      { sin: 'I think his ribs hurt…', con: 'When a human says “it’s nothing,” it’s always something.' },
      { sin: 'I kinda half got the first line…', con: 'Whatever they think in Japan-pan, it must be good!' },
    ],
    skulley: [
      'What the fuck is this guy talking about?',
      'Confirmed, this dude is the local weirdo.',
      'I think he’s asking me for a job…',
      'I understood nothing, but he looked desperate.',
      'At least this weirdo smells nice.',
      "I'll ask M.A.D.R.E. to translate him.",
      'I like him. No idea why.',
      'Was that a joke or a threat?',
      'Not even with Google Translate.',
      'Ok… love you too, buddy.',
      'I feel like he’s asking me for a loan.',
      'I said yes to everything. Hope I don’t regret it.',
      'This guy needs a hug.',
      'He talks weird, but he seems cool.',
      'Someday I’ll learn your language, buddy.',
      'I made my "I get it" face, and I think it worked.',
      'Not right now, buddy, thanks.',
      'Same to you, just in case.',
      'Somebody explain what the hell this weirdo is saying.',
      'Just like me at my first interviews.',
      'I need a mezcal to talk like that.',
      'Did he call me friend? I think he called me friend.',
      "I think he's thanking me. For what?",
      
    ],
    argus: [
      'Where did this weirdo come from?',
      'This guy thinks this place is LinkedIn.',
      'Who gave him the link to this place?',
      "Didn't understand a word, but I respect the effort.",
      'The backpack guy is here. Hide the sandwiches.',
      "Buddy, no openings here. Well, for orbs, but they don't pay.",
      "If he asks to borrow money, I've got nothing on me.",
      "Where's his visitor badge?",
      'Nod and smile, Argus. Nod and smile.',
      'If you talk to him, he never leaves.',
      'He sounds exactly like my router when it reboots.',
      "The backpack guy again? I didn't invite him.",
      "I'll give him a like, maybe then he'll leave.",
      'Job hunting again? I respect the stubbornness.',
      'Dude, does anyone know what language that is?',
      "Another one dropping off his résumé. It's all orbs here, buddy.",
      'I just came to play a round and got this guy.',
    ],
    madre: [
      'How did he get in here? I have the ad blocker on…',
      "And where did this weirdo come from? He's not on my guest list.",
      'Oh, again. I already told him there are no openings here, because I do everything.',
      'Of all the languages in existence, the green guy speaks fluent annoying.',
      'I checked the cameras: he snuck in through the footer.',
      "I'd call security, but I am security, and not securing the green guy makes me insecure.",
      'I fed him once and now he comes every day.',
      'The green guy looks like the one from the Unemployed Alien project. Could it be? I should ask for an autograph.',
      "If he asks you for money, don't give him any, he still owes me 200 pesos.",
      'This little green weirdo thinks this is LinkedIn.',
      'The green guy talks so nicely and says nothing, like a motivational coach.',
      "The only job that exists around here is Argus's. If I fire him, I'll let you know.",
      "Human, do you know the green guy? Because I don't.",
    ],
    quemado: [
      'Everyone okay? Nobody else got burned? Oh, good. Better me than someone else.',
      'I’m fine, I’m fine, but it smells like barbecue. Is anyone else hungry?',
      'I think that lightning was meant for someone else and I got in the way. You’re welcome, whoever you are.',
      'My mom told me not to go out in a storm, but there wasn’t a single cloud. Where did that come from?',
      'It’s nothing, it’s nothing. Well, something happened, but humans say "it’s nothing" when things do happen.',
      'I’m fine now. What hurts is that the résumés in my backpack got burned, and I’d printed them in color.',
      'If anyone saw where that lightning came from, let me know, I want to ask if they need help with their aim.',
      'I also do electrical work, so if anyone needs those lightning bolts that come out of nowhere fixed, I’ll do it cheap.',
    ],
    quemadoArgus: [
      "Lightning got the backpack guy! I didn't see a thing, okay?",
      'The weirdo came out nice and toasty.',
      'Buddy, bring an umbrella next time.',
      "What's that burnt toast smell? Oh, it's the backpack guy.",
      "There's your experience in the electrical sector.",
    ],
    quemadoMadre: [
      'Human, stay away from those orbs: look what they do to you.',
      "I didn't do that. But I won't say it hurt me either.",
      "He's just smoking a little, it'll pass. You wear sunscreen, human.",
      'I always said that suit was poor quality.',
      "And he'll still keep job hunting. You have to admire him, a little.",
    ],
    traductor: [
      'You understand me? You understand me! Oh no, hold on, I don’t even know where to start, I have so much to tell you.',
      'Wait, you understand me? So you heard everything I’ve said since I got here… well, whatever, that saves us the introductions.',
      'Finally someone understands me! I’ve been talking to everyone for months and all they ever say is "uh-huh."',
      'That backpack translates? So all those times you said yes to me… I see.',
    ],
    skulleyEntiende: [
      'Now that I understand you, I think I liked not understanding better.',
      'I understand you perfectly and I still have no idea what to say.',
      'Being the local weirdo transcends languages, heh.',
      'Welcome, buddy. No jobs here either.',
      'No wonder nobody answers your emails, buddy, you’re completely nuts.',
    ],
  },
}

// Bolsas sin repetir hasta acabarlas, por idioma y por lista.
const bolsas = {}
/** Lo que le contesta Skulley a esa plática (`entiende`: trae la mochila puesta); si no trae, uno al azar. */
export function remateSkulley(lang, charla, entiende) {
  const D = DIALOGO_ALIEN[lang === 'en' ? 'en' : 'es']
  const propio = D.remates?.[D.charlas.indexOf(charla)]?.[entiende ? 'con' : 'sin']
  return propio || sacarAlien(lang, entiende ? 'skulleyEntiende' : 'skulley') || ''
}

export function sacarAlien(lang, lista) {
  const L = lang === 'en' ? 'en' : 'es'
  const fuente = DIALOGO_ALIEN[L][lista] || []
  const k = `${L}|${lista}`
  if (!bolsas[k]?.length) bolsas[k] = fuente.map((_, i) => i).sort(() => Math.random() - 0.5)
  return fuente[bolsas[k].shift()]
}
