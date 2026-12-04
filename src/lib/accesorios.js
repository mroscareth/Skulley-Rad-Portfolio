import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { prepararCordones } from './cordonesHoodie.js'
export { pasoCordones } from './cordonesHoodie.js'
import { PANTALLA_MOCHILA } from './mochilaTraductor.js'
import { prepararGiroPinza, islasQuijadas } from './giroPinza.js'
import { prepararTubos } from './tubosCyborg.js'
import { ponAtlasRunasSkin } from './skinShaders.js'
import { getRuneAtlas } from './runeAtlas.js'
import { cachePrendas, memo, fuenteDe, ponerFuente } from './cachePrendas.js'
export { cachePrendas } from './cachePrendas.js'

// Props de Skulley hechos en Blender (Character/SkulleyRad.blend). Cada GLB trae
// el prop en la pose de reposo, en las coordenadas del personaje: aquí se
// vuelve una pieza más del personaje, una SkinnedMesh con todo su peso en un
// hueso. Así hereda lo que ya tienen las piezas del cuerpo sin código aparte:
// el banding toon y el brillo duro (se los pone quien clona los materiales),
// el contorno de silueta (Player arma hulls para cada SkinnedMesh), la tinta
// (CharacterNormalPass solo entinta SkinnedMesh), los fundidos de opacidad y
// el despiece (Player despieza los nodos Egg_*: por eso se llama Egg_Lentes).
// Estado (cuáles van puestos) y URLs, en un módulo sin three
export { URL_LENTES, URL_LENTES3D, URL_MOCHILA, URL_BOXERS, URL_CHAMARRA, URL_HOODIE, URL_TENIS, URL_INFLADA, URL_BOTAS, URL_PANTALONES, URL_MUNEQUERAS, URL_BEANIE, URL_CYBORG, URL_MECHA, URL_CORRER, URL_IDLE, CAMINAR_DEL_JUEGO, comoCaminata, IDLE_DEL_JUEGO, comoIdle, CORRER_DEL_JUEGO, comoCorrer, conClipsDelBlend, ACCESORIOS, ACCESORIOS_EVENT, getAccesorios, setAccesorio, mostrarAccesorios, tapadoPorProp } from './accesoriosEstado.js'

const MATERIALES_LENTES = {
  Lentes_Armazon: { color: 0x121212, roughness: 0.32, metalness: 0 },
  Lentes_Mica: { color: 0x0c1813, roughness: 0.12, metalness: 0 },
  // Los remaches, plateados (Oscar). Con metalness 1 y sin un reflejo que
  // tomar (el toon apaga el del HDRI) salían negros: plateado de caricatura.
  Lentes_Metal: { color: 0xd4d8de, roughness: 0.3, metalness: 0 },
}
const LENTES = { id: 'lentes', malla: 'Egg_Lentes', materiales: MATERIALES_LENTES, base: 'Lentes_Armazon' }

// Lentes 3D de cartón (Oscar, 2026-11-19: "de esos blancos cuadrados con un
// lente rojo y otro azul"), de scripts/skulley-anim/lentes3d.py: entran igual
// que los Lentes. Las micas son opacas: translúcidas habría que ordenarlas y
// dibujarlas aparte de lo opaco (y recompilar con los fundidos de Skulley).
const MATERIALES_LENTES3D = {
  Lentes3D_Armazon: { color: 0xeeece6, roughness: 0.6, metalness: 0 },
  // la roja del ojo izquierdo de Skulley, la azul del derecho (como los de anáglifo)
  Lentes3D_Rojo: { color: 0xe3122c, roughness: 0.2, metalness: 0 },
  Lentes3D_Azul: { color: 0x1668ff, roughness: 0.2, metalness: 0 },
}
const LENTES3D = { id: 'lentes3d', malla: 'Egg_Lentes3D', materiales: MATERIALES_LENTES3D, base: 'Lentes3D_Armazon' }

// La Flying V amarilla del solo de guitarra (Oscar, 2026-11-23, primero azul; el amarillo, de su muestra;
// scripts/skulley-anim/guitarra.py): no es un prop de
// Customize, la saca el idle (lib/siestaSkulley.js). Entra como los lentes, colgada de un hueso (el pecho).
const MATERIALES_GUITARRA = {
  Guitarra_Cuerpo: { color: 0xeca323, roughness: 0.45, metalness: 0 },
  Guitarra_Canto: { color: 0xf7d27a, roughness: 0.45, metalness: 0 },
  Guitarra_Negro: { color: 0x121212, roughness: 0.4, metalness: 0 },
  Guitarra_Madera: { color: 0x8a5a35, roughness: 0.7, metalness: 0 },
  Guitarra_Diapason: { color: 0x3a1f17, roughness: 0.7, metalness: 0 },
  Guitarra_Metal: { color: 0xd4d8de, roughness: 0.3, metalness: 0 },
  Guitarra_Blanco: { color: 0xf2efe8, roughness: 0.5, metalness: 0 },
}
const GUITARRA = { id: 'guitarra', malla: 'Egg_Guitarra', materiales: MATERIALES_GUITARRA, base: 'Guitarra_Cuerpo' }
// su púa (Oscar: "como si estuviera tocando con una púa"), colgada del pulgar derecho entre él y el índice
const PUA = { id: 'pua', malla: 'Egg_GuitarraPua', materiales: { Pua: { color: 0xf5ff00, roughness: 0.4, metalness: 0 } }, base: 'Pua' }

function material(cfg, nombre) {
  const p = cfg.materiales[nombre] || cfg.materiales[cfg.base]
  const m = new THREE.MeshStandardMaterial(p)
  m.name = cfg.materiales[nombre] ? nombre : cfg.base
  return m
}

// Lo caro de armar un prop se calcula una vez por GLB y lo reusan todas las copias de Skulley (lib/cachePrendas.js)
const memoProp = memo
// Qué huesos del GLB trae el personaje: entra a la llave (con otros huesos, los pesos salen distintos)
function firmaHuesos(gltf, porNombre) {
  const nombres = new Set()
  gltf.scene.traverse((o) => { if (o.isSkinnedMesh && o.skeleton) for (const b of o.skeleton.bones) nombres.add(b.name) })
  let f = ''
  for (const n of nombres) f += porNombre[n] ? '1' : '0'
  return f
}

/**
 * Pega los lentes al hueso de la cabeza (`headx`) de una escena del personaje
 * recién clonada, todavía en su pose de reposo y sin padre. No usa el
 * esqueleto de las piezas: en character.glb (cuantizado con gltf-transform)
 * cada pieza trae su propia escala metida en sus inverseBindMatrices. Los
 * lentes llevan un esqueleto propio de un solo hueso, la cabeza, cuyo inverso
 * es su matriz de reposo; así, en cualquier pose, quedan en
 * cabeza(ahora) · cabeza(reposo)⁻¹ · lentes(reposo). Las tres partes (armazón,
 * micas, remaches) van en una sola malla con tres materiales, para que el
 * despiece la tire entera. Regresa las mallas creadas; si ya los tiene, no los
 * duplica.
 */
export function ponerLentes(escena, gltfLentes, hueso = 'headx') {
  return ponerEnCabeza(escena, gltfLentes, LENTES, hueso)
}

/** Los lentes 3D como `Egg_Lentes3D`, igual que los Lentes (armazón y micas en una malla). */
export function ponerLentes3D(escena, gltf, hueso = 'headx') {
  return ponerEnCabeza(escena, gltf, LENTES3D, hueso)
}

/** La guitarra del solo como `Egg_Guitarra`, colgada del pecho (`spine_03x`), y su púa como `Egg_GuitarraPua`,
 *  del pulgar (`thumb3r`); `userData.deIdle`: las muestra el idle, no Customize. */
// La mochila de Argus (Oscar, 2026-11-29; scripts/skulley-anim/mochila.py): el disco con pantalla de su espalda,
// rígido en el pecho (spine_03, como la guitarra), con dos tirantes. La pantalla es la carita de Argus en su propio
// shader (lib/mochilaTraductor.js): hace caras y, cuando traduce al Unemployed Alien, habla.
const MATERIALES_MOCHILA = {
  Mochila_Cuerpo: { color: 0x101014, roughness: 0.55, metalness: 0 },
  Mochila_Aro: { color: 0x44444e, roughness: 0.45, metalness: 0 },
  Mochila_Tirante: { color: 0x131318, roughness: 0.85, metalness: 0 },
}
const MOCHILA = { id: 'mochila', malla: 'Egg_Mochila', materiales: MATERIALES_MOCHILA, base: 'Mochila_Cuerpo', conUv: true, especial: { Mochila_Pantalla: materialPantallaMochila } }

export function ponerMochila(escena, gltf) {
  return ponerEnCabeza(escena, gltf, MOCHILA, 'spine_03x')
}

// La carita de la mochila de Skulley, en unidades de la pantalla (-1..1; x = la izquierda del dueño, vista desde
// atrás). Sale del UV de la pantalla (mochila.py lo pone de 0 a 1; el GLB voltea la v). Los ojos son los del drone de
// M.A.D.R.E. (lib/pantallaDrone.js; Oscar, 2026-11-29: "para los ojos básate en los que hiciste para M.A.D.R.E."): sus
// pastillas, sus ^ ^ gruesos, la cuchilla filosa del enojo, el ojo chiquito y alzado con el ? de la confundida, los
// taches que se mecen, la ceja caída con la lágrima de la tristeza, el parpadeo que se estira al abrir, los ojos que
// se angostan al voltear y crece el del lado al que miran, las fallas de señal, la rejilla de LEDs y la luz roja del
// enojo; más los de la mochila (corazones, estrellas, la tapa plana del aburrido). La boca es un tubo de globo de
// payaso (Oscar: "que se vean más como tubos o globos, como esos globos con los que hacen figuritas"): grosor parejo,
// puntas redondas y su brillo de globo en bandas, que se dobla en cada gesto (recto, en arco, en aro para la O, en D
// para la risa), ondula, saca un globito de lengua o son las barras de ecualizador. Las expresiones, el parpadeo y la
// mirada viven en lib/mochilaTraductor.js: aquí todo son uniforms (cambiar de cara no compila nada). Player y los
// demás no la clonan (`userData.pantallaMochila`): los uniforms son los compartidos de PANTALLA_MOCHILA. Su clave de
// programa es propia: con la de Argus ('pantallaMochila1') three le daba el programa de él, sin su dibujo.
const PANTALLA_VERT_PARS = /* glsl */`
varying vec2 vPantUv;
`
const PANTALLA_FRAG_PARS = /* glsl */`
varying vec2 vPantUv;
uniform float uTiempo;
uniform float uBarras;
uniform float uLatido;
uniform float uGlitch;
uniform float uRojo;
uniform vec2 uMirar;
uniform vec2 uCara;
uniform vec4 uOjoA;     // abre (el parpadeo; de más, se estira), feliz (^; negativo, v), enojo (la cuchilla), triste
uniform vec4 uOjoA2;    // alto de la tapa plana, escala, giro, cuánto sube
uniform vec4 uOjoB;
uniform vec4 uOjoB2;
uniform vec2 uChicos;   // el ojo chiquito de la confundida, de cada lado
uniform vec4 uBoca;     // medio ancho, flecha del arco (+ sonrisa: las puntas arriba), radio del tubo, onda
uniform vec2 uBoca2;    // abre (el tubo da la vuelta como un aro), tapa (otro tubo arriba cierra la D de la risa)
uniform vec2 uBocaPos;
uniform vec4 uExtra;    // corazones, taches, estrellas, lengua
uniform vec2 uPregunta; // el ? de la confundida: tamaño (con su brinco) y lado
// las pastillas de M.A.D.R.E. (miden 0.508 de alto y 0.19 de ancho), arriba de la boca
#define OJO_X 0.213
#define OJO_Y 0.13
#define OJO_H 0.1596
#define OJO_R 0.0946
#define BOCA vec3(-0.0113, -0.3024, 0.028)
#define BOCA_W 0.3208
vec2 giraP(vec2 p, float a) { float c = cos(a), s = sin(a); return vec2(c * p.x - s * p.y, s * p.x + c * p.y); }
float capsVP(vec2 p, float h, float r) { p.y -= clamp(p.y, -h, h); return length(p) - r; }
float capsHP(vec2 p, float w, float r) { p.x -= clamp(p.x, -w, w); return length(p) - r; }
float dot2P(vec2 v) { return dot(v, v); }
float hashP(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float segP(vec2 p, vec2 a, vec2 b) {
  vec2 pa = p - a, ba = b - a;
  return length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0));
}
// almendra de puntas filosas arriba y abajo (iq): ancho 2(r - d), alto 2·sqrt(r² - d²)
float vesicaP(vec2 p, float r, float d) {
  p = abs(p);
  float b = sqrt(r * r - d * d);
  return ((p.y - b) * d > p.x * b) ? length(p - vec2(0.0, b)) : length(p - vec2(-d, 0.0)) - r;
}
// arco de radio r entre los ángulos a0 y a1 (a0 < a1), grosor th
float arcoAP(vec2 p, float r, float a0, float a1, float th) {
  float a = atan(p.y, p.x);
  float am = 0.5 * (a0 + a1), ah = 0.5 * (a1 - a0);
  float da = mod(a - am + 3.14159265, 6.2831853) - 3.14159265;
  if (abs(da) <= ah) return abs(length(p) - r) - th;
  vec2 e0 = r * vec2(cos(a0), sin(a0)), e1 = r * vec2(cos(a1), sin(a1));
  return min(length(p - e0), length(p - e1)) - th;
}
// signo de interrogación de ~0.24 de alto, con el punto abajo
float preguntaP(vec2 p) {
  float th = 0.024;
  float gancho = arcoAP(p - vec2(0.0, 0.055), 0.058, -1.25, 3.4, th);
  float palo = segP(p, vec2(0.024, 0.003), vec2(0.0, -0.035)) - th;
  float punto = length(p - vec2(0.0, -0.1)) - th * 1.15;
  return min(min(gancho, palo), punto);
}
float corazonP(vec2 p) {
  p.x = abs(p.x);
  if (p.y + p.x > 1.0) return sqrt(dot2P(p - vec2(0.25, 0.75))) - 0.35355;
  return sqrt(min(dot2P(p - vec2(0.0, 1.0)), dot2P(p - 0.5 * max(p.x + p.y, 0.0)))) * sign(p.x - p.y);
}
float estrellaP(vec2 p, float r, float rf) {
  const vec2 k1 = vec2(0.809016994375, -0.587785252292);
  const vec2 k2 = vec2(-0.809016994375, -0.587785252292);
  p.x = abs(p.x);
  p -= 2.0 * max(dot(k1, p), 0.0) * k1;
  p -= 2.0 * max(dot(k2, p), 0.0) * k2;
  p.x = abs(p.x);
  p.y -= r;
  vec2 ba = rf * vec2(-k1.y, k1.x) - vec2(0.0, 1.0);
  float h = clamp(dot(p, ba) / dot(ba, ba), 0.0, r);
  return length(p - ba * h) * sign(p.y * ba.x - p.x * ba.y);
}
// Un ojo, como los de M.A.D.R.E.: e relativo a su centro, con x volteada en el de la derecha (x > 0 es hacia el
// centro de la cara en los dos). der: 1 en el de la derecha (el de la lágrima).
float ojoP(vec2 e, vec4 o, vec4 o2, float chico, float der) {
  e = giraP(e - vec2(0.0, o2.w), o2.z);
  float d = capsVP(e, OJO_H * mix(1.0, 0.38, chico), OJO_R * mix(1.0, 0.92, chico));
  // feliz: ^ (o v)
  float f = min(abs(o.y), 1.0);
  if (f > 0.001) {
    vec2 q = vec2(e.x, e.y * sign(o.y)) - vec2(0.0, -0.11);
    float a = max(abs(length(q) - 0.15) - 0.05, -q.y);
    a = min(a, min(length(q + vec2(0.15, 0.0)), length(q - vec2(0.15, 0.0))) - 0.05);
    d = mix(d, a, f);
  }
  // enojo: una almendra larga inclinada (la punta de adentro abajo) con la orilla de arriba cortada recta, como ceja
  if (o.z > 0.001) {
    vec2 q = e - vec2(-0.045, 0.01);
    vec2 u = vec2(-0.72617, 0.68692);
    float b = vesicaP(giraP(q, 1.5708 - atan(u.y, u.x)), 0.47, 0.37);
    d = mix(d, max(b, dot(q, vec2(u.y, -u.x)) - 0.03), o.z);
  }
  // triste: la pastilla cortada arriba por una ceja que cae hacia afuera, y una lágrima que escurre del derecho
  if (o.w > 0.001) {
    vec2 q = e - vec2(0.0, -0.035);
    float t = max(capsVP(q, OJO_H * 0.62, OJO_R), q.y - (0.03 + 0.42 * q.x));
    if (der > 0.5) {
      float c = fract(uTiempo * 0.32);
      vec2 l = e - vec2(-0.11, -0.2 - c * 0.42);
      float gota = length(l * vec2(1.0, 0.8)) - 0.042 * (1.0 - c * 0.55);
      gota = min(gota, max(segP(l, vec2(0.0), vec2(0.0, 0.085)) - 0.026 * (1.0 - c * 0.55), -l.y));
      t = min(t, gota + step(0.92, c) + (1.0 - o.w) * 0.3);
    }
    d = mix(d, t, o.w);
  }
  // la tapa plana (aburrido, sospecha)
  d = max(d, e.y - o2.x);
  if (uExtra.x > 0.001) {
    float s = 0.3 * uLatido;
    d = mix(d, corazonP((e + vec2(0.0, 0.14 * uLatido)) / s) * s, uExtra.x);
  }
  if (uExtra.y > 0.001) {
    vec2 q = giraP(e, 0.18 * sin(uTiempo * 2.6 + der * 2.1));
    float b = 0.105;
    d = mix(d, min(segP(q, vec2(-b, -b), vec2(b, b)), segP(q, vec2(-b, b), vec2(b, -b))) - 0.04, uExtra.y);
  }
  if (uExtra.z > 0.001) d = mix(d, estrellaP(giraP(e, uTiempo * 0.6), 0.18 * uLatido, 0.45) - 0.012, uExtra.z);
  // el parpadeo cierra en una rayita (los ^, los taches, los corazones y las estrellas no parpadean)
  float ab = max(o.x, max(f * 0.6, max(uExtra.x, max(uExtra.y, uExtra.z))));
  return mix(capsHP(e - vec2(0.0, -0.03), OJO_R * 1.05, 0.038), d, clamp(ab, 0.0, 1.0));
}
// Los dos ojos (y el ? de la confundida). Al voltear se angostan y crece el del lado al que miran; al abrir de más
// se estiran (squash and stretch), como los de M.A.D.R.E.
float ojosP(vec2 p) {
  vec2 m = uMirar * vec2(0.2, 0.12);
  float ang = 1.0 - 0.14 * abs(uMirar.x);
  vec2 c = vec2(0.0, OJO_Y) + m;
  float estA = max(uOjoA.x, 1.0), estB = max(uOjoB.x, 1.0);
  vec2 sA = vec2(ang / sqrt(estA), estA) * (1.0 - 0.08 * uMirar.x) * uOjoA2.y;
  vec2 sB = vec2(ang / sqrt(estB), estB) * (1.0 + 0.08 * uMirar.x) * uOjoB2.y;
  vec2 ea = (p - c + vec2(OJO_X, 0.0)) / sA;
  vec2 eb = (p - c - vec2(OJO_X, 0.0)) / sB;
  eb.x = -eb.x;
  float d = min(ojoP(ea, uOjoA, uOjoA2, uChicos.x, 0.0) * min(sA.x, sA.y), ojoP(eb, uOjoB, uOjoB2, uChicos.y, 1.0) * min(sB.x, sB.y));
  if (uPregunta.x > 0.01) {
    float s = uPregunta.x * (1.0 + 0.04 * sin(uTiempo * 6.0));
    vec2 q = giraP(p - vec2(0.42 * uPregunta.y, 0.36 + 0.015 * sin(uTiempo * 3.1)), -0.18 * uPregunta.y) / s;
    d = min(d, preguntaP(q) * s);
  }
  return d;
}
// la línea por el centro del tubo de la boca: un arco de medio ancho w y flecha s (+ las puntas arriba), o una recta
float bocaCentroP(vec2 q, float w, float s) {
  if (abs(s) < 0.003) { q.x -= clamp(q.x, -w, w); return length(q); }
  q.y *= sign(s);
  s = abs(s);
  w = max(w, 0.001);
  float R = (w * w + s * s) / (2.0 * s);
  vec2 r = vec2(abs(q.x), R - 0.5 * s - q.y);
  float k = min(w / R, 1.0);
  float ap = s > R ? 3.14159265 - asin(k) : asin(k);
  vec2 sc = vec2(sin(ap), cos(ap));
  return (sc.y * r.x > sc.x * r.y) ? length(r - sc * R) : abs(length(r) - R);
}
float bocaP(vec2 pb) {
  vec2 q = pb;
  q.y -= uBoca.w * 0.03 * sin(q.x * 26.0 + uTiempo * 5.0);
  float s = uBoca.y, rt = uBoca.z, h = max(uBoca2.x, 0.0), w = max(uBoca.x, 0.0);
  // el tubo; abierta, da la vuelta alrededor de la línea como un aro
  float d = abs(bocaCentroP(q, w, s) - h) - rt;
  // la risa: otro tubo de punta a punta cierra la D
  d = min(d, capsHP(q - vec2(0.0, 0.5 * s), w, rt) + 0.2 * (1.0 - clamp(uBoca2.y, 0.0, 1.0)));
  // la lengua: un globito que cuelga de un lado
  d = min(d, capsVP(q - vec2(0.07, -0.5 * abs(s) - h - 0.06), 0.035, rt * 1.1) + 0.2 * (1.0 - clamp(uExtra.w, 0.0, 1.0)));
  // procesando: nueve barras que suben y bajan a lo ancho de la boca
  if (uBarras > 0.01) {
    float barras = 1e3;
    for (int i = 0; i < 9; i++) {
      float fi = float(i);
      float x = -BOCA_W + fi * (BOCA_W / 4.0);
      float hb = 0.025 + 0.19 * abs(sin(uTiempo * (7.0 + fi * 1.7) + fi * 2.1)) * (0.45 + 0.55 * abs(sin(uTiempo * 3.1 + fi)));
      barras = min(barras, capsVP(pb - vec2(x, 0.0), hb, 0.036));
    }
    d = mix(d, barras, smoothstep(0.15, 0.6, uBarras));
  }
  return d;
}
`
const PANTALLA_FRAG = /* glsl */`
{
  vec2 ps = vec2(1.0 - 2.0 * vPantUv.x, 1.0 - 2.0 * vPantUv.y);
  // la cara a 1.4 veces: en la pantalla de Skulley se perdía en lo negro
  vec2 p = ps * 0.72 - uCara;
  // falla de señal: franjas que se recorren de lado un instante (la de M.A.D.R.E.)
  if (uGlitch > 0.0) {
    float franja = floor(p.y * 9.0);
    float tg = floor(uTiempo * 24.0);
    p.x += step(0.55, hashP(vec2(franja, tg))) * (hashP(vec2(franja, tg + 9.0)) - 0.5) * 0.13 * uGlitch;
  }
  float d = ojosP(p);
  vec2 pb = giraP(p - BOCA.xy - uBocaPos - uMirar * vec2(0.1, 0.06), BOCA.z);
  float boca = bocaP(pb);
  vec3 cian = mix(vec3(4.0 / 255.0, 229.0 / 255.0, 242.0 / 255.0), vec3(1.0, 0.165, 0.11), uRojo);
  // la rejilla de LEDs de M.A.D.R.E.: no recorta la forma, le da textura a los ojos y en el negro se alcanzan a ver
  // los apagados; si la pantalla se ve chica se funde para no hacer moiré
  vec2 f = fract((ps * 0.5 + 0.5) * 40.0) - 0.5;
  float celdaPx = (2.0 / 40.0) / max(fwidth(ps.x), 1e-5);
  float aaL = 1.2 / max(celdaPx, 1.0);
  float led = 1.0 - smoothstep(-aaL, aaL, length(max(abs(f) - 0.2, 0.0)) - 0.17);
  led = mix(1.0, led, smoothstep(3.0, 7.0, celdaPx));
  vec3 apagado = mix(vec3(0.043, 0.09, 0.133), vec3(0.165, 0.031, 0.024), uRojo) * led;
  float aa = max(fwidth(d), 1e-5) * 0.7;
  vec3 col = mix(apagado, cian * mix(0.5, 1.0, led), 1.0 - smoothstep(-aa, aa, d));
  // el globo: el tubo visto como un cilindro inflado (su normal sale de cuánto se mete cada pixel y hacia dónde
  // queda la orilla), con la luz arriba a la izquierda vista desde atrás, en bandas duras: orilla oscura, cian y brillo
  vec2 gb = vec2(bocaP(pb + vec2(0.003, 0.0)) - boca, bocaP(pb + vec2(0.0, 0.003)) - boca);
  float rt = mix(uBoca.z, 0.036, smoothstep(0.15, 0.6, uBarras));
  float u = clamp(1.0 + boca / max(rt, 0.01), 0.0, 1.0);
  vec3 N = vec3(normalize(gb + 1e-7) * u, sqrt(max(1.0 - u * u, 0.0)));
  float luz = dot(N, vec3(0.43, 0.53, 0.73));
  float fl = max(fwidth(luz), 1e-3);
  vec3 colBoca = mix(cian * 0.42, cian, smoothstep(0.22 - fl, 0.22 + fl, luz));
  colBoca = mix(colBoca, mix(cian, vec3(1.0), 0.78), smoothstep(0.93 - fl, 0.93 + fl, luz));
  float ab = max(fwidth(boca), 1e-5) * 0.7;
  outgoingLight = mix(col, colBoca, 1.0 - smoothstep(-ab, ab, boca));
}
`
function materialPantallaMochila() {
  const m = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false })
  m.name = 'Mochila_Pantalla'
  m.userData.pantallaMochila = true
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, PANTALLA_MOCHILA)
    shader.vertexShader = PANTALLA_VERT_PARS + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvPantUv = uv;')
    shader.fragmentShader = PANTALLA_FRAG_PARS + shader.fragmentShader.replace('#include <opaque_fragment>', PANTALLA_FRAG + '\n#include <opaque_fragment>')
  }
  m.customProgramCacheKey = () => 'pantallaMochilaSkulley5'
  return m
}

export function ponerGuitarra(escena, gltf, gltfPua = null) {
  const hechos = [...ponerEnCabeza(escena, gltf, GUITARRA, 'spine_03x')]
  if (gltfPua) hechos.push(...ponerEnCabeza(escena, gltfPua, PUA, 'thumb3r'))
  for (const m of hechos) m.userData.deIdle = true
  return hechos
}

// Las piezas de un prop en reposo (en las coordenadas de la escena del personaje), juntas en una geometría con un
// grupo por material, y sus materiales. La geometría se arma una vez por GLB (cachePrendas) y cada quien lleva su copia.
function geoDeProp(gltf, cfg) {
  gltf.scene.updateMatrixWorld(true)
  const geos = []
  const nombres = []
  gltf.scene.traverse((o) => {
    if (!o.isMesh || !o.geometry) return
    const g = o.geometry.clone()
    g.applyMatrix4(o.matrixWorld)          // reposo, en las coordenadas de la escena del personaje
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal' && !(cfg.conUv && k === 'uv')) g.deleteAttribute(k)
    geos.push(g)
    nombres.push(o.material?.name)
  })
  return { geo: geos.length ? mergeGeometries(geos, true) : null, nombres }
}
function mallaDeProp(gltf, cfg) {
  const h = memoProp(gltf, `prop|${cfg.id}`, () => geoDeProp(gltf, cfg))
  if (!h.geo) return { geo: null, mats: [] }
  const mats = h.nombres.map((n) => {
    const especial = cfg.especial?.[n]
    return especial ? especial() : material(cfg, n)
  })
  return { geo: h.geo.clone(), mats }
}

/** La mochila de Argus sola, sin Skulley (el visor 3D de la tienda): una malla fija con su pantalla animada
 *  (tickPantallaMochila), con el centro de todo (disco y tirantes) en el eje vertical, como en un plato giratorio.
 *  Sobre el centro de la pantalla el disco no se mecía, pero los tirantes salen tanto al frente que el encuadre le
 *  dejaba la mitad del ancho al disco y se veía chiquito. */
export function armarMochilaSola(gltf) {
  const { geo, mats } = mallaDeProp(gltf, MOCHILA)
  if (!geo) return null
  const c = new THREE.Vector3()
  geo.computeBoundingBox()
  geo.boundingBox.getCenter(c)
  geo.translate(-c.x, 0, -c.z)
  geo.computeBoundingBox()
  geo.computeBoundingSphere()
  const m = new THREE.Mesh(geo, mats)
  m.name = MOCHILA.malla
  return m
}

function ponerEnCabeza(escena, gltfLentes, cfg, hueso) {
  const llave = `__${cfg.id}`
  if (!escena || !gltfLentes?.scene) return []
  if (escena.userData[llave]) return escena.userData[llave]
  let cabeza = null
  escena.traverse((o) => { if (!cabeza && o.isBone && o.name === hueso) cabeza = o })
  if (!cabeza) return []
  escena.updateMatrixWorld(true)
  const raizInv = new THREE.Matrix4().copy(escena.matrixWorld).invert()
  const cabezaReposo = new THREE.Matrix4().multiplyMatrices(raizInv, cabeza.matrixWorld)
  const esqueleto = new THREE.Skeleton([cabeza], [cabezaReposo.clone().invert()])
  const { geo, mats } = mallaDeProp(gltfLentes, cfg)
  if (!geo) return []
  const n = geo.attributes.position.count
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(new Uint16Array(n * 4), 4))
  const peso = new Float32Array(n * 4)
  for (let k = 0; k < n; k++) peso[k * 4] = 1
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(peso, 4))
  const sm = new THREE.SkinnedMesh(geo, mats)
  sm.name = cfg.malla
  sm.userData.accesorio = cfg.id
  sm.frustumCulled = false
  escena.add(sm)
  sm.updateMatrixWorld(true)
  // bindMode 'attached': three anula la matriz de la malla, así que dónde
  // cuelga no importa; manda el hueso.
  sm.bind(esqueleto, new THREE.Matrix4())
  const hechos = [sm]
  escena.userData[llave] = hechos
  if (import.meta.env.DEV && typeof window !== 'undefined') {
    // window.__lentes / __lentes3d: las escenas que ya los traen (para revisar dónde se dibujan)
    ;(window[llave] ||= []).push({ escena, hechos })
  }
  return hechos
}

// ---------------------------------------------------------------------------
// Bóxers (Oscar, 2026-11-16): blancos con corazoncitos rojos. A diferencia de
// los lentes van con varios huesos: la pelvis (root.x), cada muslo
// (thigh_twist) y, en medio, prop_cadera, un hueso del .blend que gira la
// mitad que el muslo para que la tela de la ingle no se doble. Ese hueso no
// existe en el personaje: en la GPU su peso se reparte entre pelvis y muslo,
// y la tela (telaProp.js, solo en Player) calcula el de verdad.
// ---------------------------------------------------------------------------

const TINTA_CORAZON = '#d4142e'
const TELA = '#f3efe7'

function corazon(ctx, x, y, s, rot) {
  ctx.save()
  ctx.translate(x, y); ctx.rotate(rot); ctx.scale(s, s)
  ctx.beginPath()
  ctx.moveTo(0, 0.42)
  ctx.bezierCurveTo(-0.62, 0.02, -0.5, -0.52, 0, -0.2)
  ctx.bezierCurveTo(0.5, -0.52, 0.62, 0.02, 0, 0.42)
  ctx.closePath()
  ctx.fill()
  ctx.restore()
}

let texturasBoxers = null
function texturas() {
  if (texturasBoxers) return texturasBoxers
  const S = 256
  // Un mosaico con dos corazones (a medio paso, como tela estampada), cada uno
  // con su giro; los que tocan la orilla se repiten del otro lado para que el
  // mosaico no tenga costura.
  const c = document.createElement('canvas'); c.width = S; c.height = S
  const ctx = c.getContext('2d')
  ctx.fillStyle = TELA; ctx.fillRect(0, 0, S, S)
  ctx.fillStyle = TINTA_CORAZON
  const pos = [[0.25, 0.27, -0.28], [0.75, 0.77, 0.24]]
  for (const [u, v, r] of pos) {
    for (const dx of [-1, 0, 1]) for (const dy of [-1, 0, 1]) corazon(ctx, (u + dx) * S, (v + dy) * S, S * 0.36, r)
  }
  const tela = new THREE.CanvasTexture(c)
  tela.wrapS = tela.wrapT = THREE.RepeatWrapping
  tela.colorSpace = THREE.SRGBColorSpace
  tela.anisotropy = 4
  // El elástico: blanco con dos rayas rojas. Su v va de 0 arriba a 1 abajo
  // (3 cm de banda) y el canvas se voltea: la fila de arriba es v = 1. De
  // 3 mm casi no se veían; van de 5 mm.
  const e = document.createElement('canvas'); e.width = 16; e.height = 64
  const ex = e.getContext('2d')
  ex.fillStyle = TELA; ex.fillRect(0, 0, 16, 64)
  ex.fillStyle = TINTA_CORAZON
  for (const v of [0.3, 0.68]) ex.fillRect(0, 64 * (1 - v) - 5, 16, 10)
  const elastico = new THREE.CanvasTexture(e)
  elastico.wrapS = elastico.wrapT = THREE.RepeatWrapping
  elastico.colorSpace = THREE.SRGBColorSpace
  texturasBoxers = { tela, elastico }
  return texturasBoxers
}

function materialBoxers(nombre) {
  const t = texturas()
  const base = { roughness: 0.85, metalness: 0, side: THREE.DoubleSide }
  let m
  if (nombre === 'Boxers_Elastico') m = new THREE.MeshStandardMaterial({ ...base, map: t.elastico })
  else if (nombre === 'Boxers_Interior') m = new THREE.MeshStandardMaterial({ ...base, color: 0xe6e1d8 })
  else m = new THREE.MeshStandardMaterial({ ...base, map: t.tela })
  m.name = nombre
  return m
}

// Huesos que usa el GLB de los bóxers, con el nombre que les deja GLTFLoader.
const HUESOS_BOXERS = ['rootx', 'thigh_twistl', 'thigh_twistr', 'prop_caderal', 'prop_caderar']
// Para la GPU: prop_cadera.l = mitad pelvis + mitad muslo izquierdo.
const MITAD_DE = { 3: 1, 4: 2 }

/**
 * Pega los bóxers a una escena del personaje recién clonada (en reposo y sin
 * padre). Las tres partes del GLB (tela, elástico, interior) van en una sola
 * malla `Egg_Boxers` con tres materiales, para que el despiece la tire entera.
 * Su esqueleto son tres huesos del personaje (pelvis y muslos); los inversos
 * son su reposo en el espacio de la escena (character.glb trae la escala de
 * cada pieza en sus inverseBindMatrices y no sirven). Deja en
 * `userData.tela` lo que necesita la física.
 */
// El horneado de los bóxers (ver cachePrendas): su malla en reposo con los pesos para la GPU y los de la física.
function hornearBoxers(gltfBoxers) {
  gltfBoxers.scene.updateMatrixWorld(true)
  const geos = []; const nombresMat = []; const cpuIdx = []; const cpuW = []
  const v = new THREE.Vector3()
  gltfBoxers.scene.traverse((o) => {
    if (!o.isSkinnedMesh || !o.geometry) return
    o.skeleton.update()
    const g = o.geometry
    const n = g.attributes.position.count
    const pos = new Float32Array(n * 3)
    // La posición de reposo sale del propio skinning del GLB (no depende de
    // cómo exporte Blender las inverseBindMatrices).
    for (let i = 0; i < n; i++) {
      o.getVertexPosition(i, v)
      v.applyMatrix4(o.matrixWorld)
      pos[i * 3] = v.x; pos[i * 3 + 1] = v.y; pos[i * 3 + 2] = v.z
    }
    const si = g.attributes.skinIndex; const sw = g.attributes.skinWeight
    const nombres = o.skeleton.bones.map((b) => b.name)
    const ci = new Uint8Array(n * 4); const cw = new Float32Array(n * 4)
    for (let i = 0; i < n; i++) {
      let k = 0
      for (let c = 0; c < 4; c++) {
        const w = sw.getComponent(i, c)
        if (w <= 1e-5) continue
        const h = HUESOS_BOXERS.indexOf(nombres[si.getComponent(i, c)])
        if (h < 0) continue
        ci[i * 4 + k] = h; cw[i * 4 + k] = w; k++
      }
      let s = 0; for (let c = 0; c < 4; c++) s += cw[i * 4 + c]
      if (s > 0) for (let c = 0; c < 4; c++) cw[i * 4 + c] /= s
      else { ci[i * 4] = 0; cw[i * 4] = 1 }
    }
    const ng = new THREE.BufferGeometry()
    ng.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    ng.setAttribute('normal', g.attributes.normal.clone().applyNormalMatrix(new THREE.Matrix3().getNormalMatrix(o.matrixWorld)))
    if (g.attributes.uv) ng.setAttribute('uv', g.attributes.uv.clone())
    if (g.index) ng.setIndex(g.index.clone())
    geos.push(ng); nombresMat.push(o.material?.name); cpuIdx.push(ci); cpuW.push(cw)
  })
  if (!geos.length) return null
  const geo = mergeGeometries(geos, true)
  if (!geo) return null
  const n = geo.attributes.position.count
  const idx = new Uint8Array(n * 4); const w = new Float32Array(n * 4)
  { let o = 0; for (let k = 0; k < cpuIdx.length; k++) { idx.set(cpuIdx[k], o); w.set(cpuW[k], o); o += cpuIdx[k].length } }
  // Pesos para la GPU sin la física: prop_cadera repartido mitad y mitad.
  const lbsI = new Uint16Array(n * 4); const lbsW = new Float32Array(n * 4)
  for (let i = 0; i < n; i++) {
    const acc = [0, 0, 0]
    for (let c = 0; c < 4; c++) {
      const h = idx[i * 4 + c]; const ww = w[i * 4 + c]
      if (ww <= 0) continue
      if (h <= 2) acc[h] += ww
      else { acc[0] += ww * 0.5; acc[MITAD_DE[h]] += ww * 0.5 }
    }
    for (let c = 0; c < 3; c++) { lbsI[i * 4 + c] = c; lbsW[i * 4 + c] = acc[c] }
  }
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(lbsI, 4))
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(lbsW, 4))
  return { geo, nombresMat, idx, w, lbsI, lbsW }
}

export function ponerBoxers(escena, gltfBoxers) {
  if (!escena || !gltfBoxers?.scene) return []
  if (escena.userData.__boxers) return escena.userData.__boxers
  const porNombre = {}
  escena.traverse((o) => { if (o.isBone) porNombre[o.name] = o })
  if (!porNombre.rootx || !porNombre.thigh_twistl || !porNombre.thigh_twistr) return []
  escena.updateMatrixWorld(true)
  const raizInv = new THREE.Matrix4().copy(escena.matrixWorld).invert()
  const reposo = (b) => new THREE.Matrix4().multiplyMatrices(raizInv, b.matrixWorld)
  const horneada = memoProp(gltfBoxers, 'boxers', () => hornearBoxers(gltfBoxers))
  if (!horneada) return []
  const geo = horneada.geo.clone()
  const mats = horneada.nombresMat.map((nombre) => materialBoxers(nombre))
  const idx = horneada.idx.slice(), w = horneada.w.slice(), lbsI = horneada.lbsI.slice(), lbsW = horneada.lbsW.slice()
  const huesos = [porNombre.rootx, porNombre.thigh_twistl, porNombre.thigh_twistr]
  const reposos = huesos.map(reposo)
  const esqueleto = new THREE.Skeleton(huesos, reposos.map((m) => m.clone().invert()))
  const sm = new THREE.SkinnedMesh(geo, mats)
  sm.name = 'Egg_Boxers'
  sm.userData.accesorio = 'boxers'
  sm.frustumCulled = false
  escena.add(sm)
  sm.updateMatrixWorld(true)
  sm.bind(esqueleto, new THREE.Matrix4())
  sm.userData.tela = {
    reposo: Float32Array.from(geo.attributes.position.array),
    normalReposo: Float32Array.from(geo.attributes.normal.array),
    cpuIdx: idx, cpuW: w, lbsI, lbsW,
    huesos, reposos,
    rodillas: [porNombre.leg_stretchl, porNombre.leg_stretchr],
  }
  const hechos = [sm]
  escena.userData.__boxers = hechos
  if (import.meta.env.DEV && typeof window !== 'undefined') {
    ;(window.__boxers ||= []).push({ escena, sm })
  }
  return hechos
}

// ---------------------------------------------------------------------------
// Chamarra de piel (Oscar, 2026-11-17): abierta, con solapas, tres picos de
// tornillo en cada hombro, cierre y broches. Sale de scripts/skulley-anim/
// chamarra.py (procedural). Va con los huesos del torso, el cuello y los
// brazos (19); el GLB trae su propia lista de huesos y aquí se empata por
// nombre con los del personaje. Tiene grosor (cara de afuera y forro), así que
// sus materiales van de un solo lado. Con la chamarra, apartaManos abre los
// brazos lo justo para que las mangas no se metan al costado.
// ---------------------------------------------------------------------------

const MATERIALES_CHAMARRA = {
  // mate (Oscar): con 0.34 el brillo se veía de plástico
  Chamarra_Piel: { color: 0x19191c, roughness: 0.68, metalness: 0 },
  Chamarra_Forro: { color: 0x2a2220, roughness: 0.8, metalness: 0 },
  // plateado de caricatura, como los remaches de los lentes (con metalness 1 salen negros)
  Chamarra_Metal: { color: 0xd4d8de, roughness: 0.28, metalness: 0 },
  // el estampado de la espalda (la imagen de Oscar): su textura viene en el GLB;
  // es un cuadro y lo transparente se recorta (el pico se sale del círculo)
  Chamarra_Estampado: { color: 0xffffff, roughness: 0.68, metalness: 0, alphaTest: 0.5 },
  // el parche del pecho (la carita con copete de Oscar), igual: textura del GLB y recorte
  Chamarra_Parche: { color: 0xffffff, roughness: 0.68, metalness: 0, alphaTest: 0.5 },
}
const ORDEN_CHAMARRA = ['Chamarra_Piel', 'Chamarra_Forro', 'Chamarra_Metal', 'Chamarra_Estampado', 'Chamarra_Parche']

const CHAMARRA = { id: 'chamarra', malla: 'Egg_Chamarra', materiales: MATERIALES_CHAMARRA, orden: ORDEN_CHAMARRA, mapa: ['Chamarra_Estampado', 'Chamarra_Parche'] }

/**
 * Pone una prenda (chamarra, hoodie) en una escena del personaje recién clonada
 * (en reposo y sin padre), como `cfg.malla`: una malla con un grupo por
 * material (las partes del GLB con el mismo material se juntan). La posición de
 * reposo sale del propio skinning del GLB, igual que los bóxers. `cfg.mapa`:
 * materiales que conservan la textura del GLB (con su UV).
 */
// El horneado de una prenda: su malla en reposo (en las coordenadas de la escena del personaje) con un grupo por
// material, y los nombres de sus huesos en el orden de sus índices. `existe(nombre)`: si el personaje trae ese hueso.
function hornearPrenda(gltf, cfg, existe) {
  gltf.scene.updateMatrixWorld(true)
  const nombresHuesos = []
  const indiceDe = new Map()
  const porMaterial = new Map()
  const mapas = {}
  const conUV = !!cfg.mapa
  const v = new THREE.Vector3()
  gltf.scene.traverse((o) => {
    if (!o.isSkinnedMesh || !o.geometry) return
    o.skeleton.update()
    const g = o.geometry
    const n = g.attributes.position.count
    const pos = new Float32Array(n * 3)
    for (let i = 0; i < n; i++) {
      o.getVertexPosition(i, v)
      v.applyMatrix4(o.matrixWorld)
      pos[i * 3] = v.x; pos[i * 3 + 1] = v.y; pos[i * 3 + 2] = v.z
    }
    const si = g.attributes.skinIndex; const sw = g.attributes.skinWeight
    const nombres = o.skeleton.bones.map((b) => b.name)
    const ci = new Uint16Array(n * 4); const cw = new Float32Array(n * 4)
    for (let i = 0; i < n; i++) {
      let k = 0
      for (let c = 0; c < 4; c++) {
        const w = sw.getComponent(i, c)
        const nombre = nombres[si.getComponent(i, c)]
        if (w <= 1e-5 || !existe(nombre)) continue
        let h = indiceDe.get(nombre)
        if (h === undefined) { h = nombresHuesos.length; nombresHuesos.push(nombre); indiceDe.set(nombre, h) }
        ci[i * 4 + k] = h; cw[i * 4 + k] = w; k++
      }
      let s = 0; for (let c = 0; c < 4; c++) s += cw[i * 4 + c]
      if (s > 0) for (let c = 0; c < 4; c++) cw[i * 4 + c] /= s
      else cw[i * 4] = 1
    }
    const ng = new THREE.BufferGeometry()
    ng.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    ng.setAttribute('normal', g.attributes.normal.clone().applyNormalMatrix(new THREE.Matrix3().getNormalMatrix(o.matrixWorld)))
    if (conUV) ng.setAttribute('uv', g.attributes.uv ? g.attributes.uv.clone() : new THREE.BufferAttribute(new Float32Array(n * 2), 2))
    ng.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(ci, 4))
    ng.setAttribute('skinWeight', new THREE.Float32BufferAttribute(cw, 4))
    if (g.index) ng.setIndex(g.index.clone())
    const nombre = cfg.materiales[o.material?.name] ? o.material.name : cfg.orden[0]
    if (cfg.mapa?.includes(nombre) && o.material?.map) mapas[nombre] = o.material.map
    if (!porMaterial.has(nombre)) porMaterial.set(nombre, [])
    porMaterial.get(nombre).push(ng)
  })
  if (!nombresHuesos.length) return null
  const geos = []; const nombresMat = []
  for (const nombre of cfg.orden) {
    const lista = porMaterial.get(nombre)
    if (!lista) continue
    const g = lista.length > 1 ? mergeGeometries(lista, false) : lista[0]
    if (!g) continue
    geos.push(g)
    nombresMat.push(nombre)
  }
  const geo = mergeGeometries(geos, true)
  if (!geo) return null
  return { geo, nombresHuesos, nombresMat, mapas }
}

function ponerPrenda(escena, gltf, cfg) {
  const llave = `__${cfg.id}`
  if (!escena || !gltf?.scene) return []
  if (escena.userData[llave]) return escena.userData[llave]
  const porNombre = {}
  escena.traverse((o) => { if (o.isBone) porNombre[o.name] = o })
  escena.updateMatrixWorld(true)
  const raizInv = new THREE.Matrix4().copy(escena.matrixWorld).invert()
  // huesos del .blend que el personaje no trae (prop_cadera de los pantalones): la prenda los arma aquí
  if (cfg.huesos) cfg.huesos(porNombre, raizInv)
  const horneada = memoProp(gltf, `prenda|${cfg.id}|${firmaHuesos(gltf, porNombre)}`, () => hornearPrenda(gltf, cfg, (n) => !!porNombre[n]))
  if (!horneada) return []
  const huesos = horneada.nombresHuesos.map((n) => porNombre[n])
  const geo = horneada.geo.clone()
  const mats = horneada.nombresMat.map((nombre) => {
    const m = new THREE.MeshStandardMaterial(cfg.materiales[nombre])
    if (horneada.mapas[nombre]) m.map = horneada.mapas[nombre]
    m.name = nombre
    return m
  })
  const reposos = huesos.map((b) => new THREE.Matrix4().multiplyMatrices(raizInv, b.matrixWorld))
  // huesos propios de la prenda (los cordones del hoodie), antes del esqueleto
  const extra = cfg.preparar ? cfg.preparar(geo, mats.map((m) => m.name), huesos, reposos, porNombre, raizInv) : null
  const esqueleto = new THREE.Skeleton(huesos, reposos.map((m) => m.clone().invert()))
  const sm = new THREE.SkinnedMesh(geo, mats)
  sm.name = cfg.malla
  sm.userData.accesorio = cfg.id
  if (extra) sm.userData.cordones = extra
  sm.frustumCulled = false
  escena.add(sm)
  sm.updateMatrixWorld(true)
  sm.bind(esqueleto, new THREE.Matrix4())
  ponerFuente(sm, horneada)
  const hechos = [sm]
  escena.userData[llave] = hechos
  if (import.meta.env.DEV && typeof window !== 'undefined') {
    ;(window[llave] ||= []).push({ escena, sm })
  }
  return hechos
}

/** La chamarra como `Egg_Chamarra` (las dos partes de piel del GLB se juntan). */
export function ponerChamarra(escena, gltf) {
  return ponerPrenda(escena, gltf, CHAMARRA)
}

/**
 * Opciones de telaSuelta para la chamarra despiezada (Oscar: "que tampoco sea
 * rígida, como los bóxers"). Simula solo la piel de afuera; el forro (a medio
 * centímetro) y el metal (picos, dientes, broches) la siguen como piel. Las
 * solapas, que en la piel de afuera no se tocan con el pecho, quedan amarradas
 * a él (`pegar`). Nodos más grandes que los de los bóxers: la chamarra tiene 7
 * veces sus vértices (medido: 507 nodos, 1.4 ms el paso y 2 ms escribir la
 * malla, hasta que se duerme a los ~2.5 s; con las dos capas eran 5.4 ms).
 */
export function opcionesTelaChamarra(mesh) {
  return opcionesTela(mesh, 'Chamarra_Piel')
}

function opcionesTela(mesh, material) {
  const g = mesh?.geometry
  if (!g?.index) return {}
  const simula = new Uint8Array(g.attributes.position.count)
  const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
  for (const gr of g.groups) {
    if (mats[gr.materialIndex]?.name !== material) continue
    for (let k = gr.start; k < gr.start + gr.count; k++) simula[g.index.getX(k)] = 1
  }
  return { simula, lado: 0.06, k: 5, pegar: 0.014 }
}

// ---------------------------------------------------------------------------
// Hoodie (Oscar, 2026-11-17): negro, pegado al cuerpo, con resorte y puños
// acanalados, capucha caída y cordones; SKULLEYRAD en SKULLEYGLYPH a lo largo
// de las dos mangas. Sale de scripts/skulley-anim/hoodie.py. Como la chamarra:
// 19 huesos del torso, el cuello y los brazos, con grosor (tela y forro), y
// apartaManos abre los brazos para que las mangas no se metan al costado. La
// tela de afuera trae la textura del GLB (negro con el texto); lo demás va de
// color. La capucha va en su propio material para que la tela suelta la lleve
// como piel y no cuente como costado del torso.
// ---------------------------------------------------------------------------

const MATERIALES_HOODIE = {
  // el negro lo pone la textura (con el texto de las mangas)
  Hoodie_Tela: { color: 0xffffff, roughness: 0.9, metalness: 0 },
  Hoodie_Capucha: { color: 0x121214, roughness: 0.9, metalness: 0 },
  Hoodie_Forro: { color: 0x26262b, roughness: 0.95, metalness: 0 },
  Hoodie_Puno: { color: 0x0f0f11, roughness: 0.9, metalness: 0 },
  Hoodie_Cordon: { color: 0x141416, roughness: 0.7, metalness: 0 },
  Hoodie_Punta: { color: 0x5a5c62, roughness: 0.4, metalness: 0 },
}
const HOODIE = {
  id: 'hoodie', malla: 'Egg_Hoodie', materiales: MATERIALES_HOODIE, mapa: ['Hoodie_Tela'],
  // los cordones se mecen (cordonesHoodie.js): una cadena de huesos propios por cordón
  preparar: prepararCordones,
  orden: ['Hoodie_Tela', 'Hoodie_Capucha', 'Hoodie_Forro', 'Hoodie_Puno', 'Hoodie_Cordon', 'Hoodie_Punta'],
}

/** El hoodie como `Egg_Hoodie`. */
export function ponerHoodie(escena, gltf) {
  return ponerPrenda(escena, gltf, HOODIE)
}

/**
 * Opciones de telaSuelta para el hoodie despiezado (Oscar: "es tela, que no sea
 * rígida cuando el personaje se despieza"). Como la chamarra: simula la tela de
 * afuera; el forro, la capucha, el resorte, los puños y los cordones la siguen
 * como piel.
 */
export function opcionesTelaHoodie(mesh) {
  return opcionesTela(mesh, 'Hoodie_Tela')
}

// ---------------------------------------------------------------------------
// Chamarra inflada (Oscar, 2026-11-17): de plumas, amarilla, pegada al cuerpo
// con gajos chicos y redondos, cuello de rollo, cierre negro y una fila de
// picos de tela cyan (el del pelo) en el lado de afuera de cada manga. Sale de
// scripts/skulley-anim/inflada.py. Como el hoodie: 19 huesos, tela y forro, y
// apartaManos abre los brazos para que las mangas no se metan al costado. El
// cuello va en su propio material (la tela suelta lo lleva como piel); los
// picos siguen la tela en la base y son rígidos hacia la punta. La X magenta de
// Oscar va grande en la espalda y chica en el pecho: rejillas pegadas a la tela
// con la imagen del GLB, y lo transparente se recorta (como el estampado de la
// chamarra).
// ---------------------------------------------------------------------------

const MATERIALES_INFLADA = {
  Inflada_Tela: { color: 0xffcc1a, roughness: 0.6, metalness: 0 },
  Inflada_Cuello: { color: 0xffcc1a, roughness: 0.6, metalness: 0 },
  // casi el amarillo de la tela: en los pliegues de la axila y del codo se asoma
  Inflada_Forro: { color: 0xe0b312, roughness: 0.8, metalness: 0 },
  Inflada_Puno: { color: 0xffcc1a, roughness: 0.7, metalness: 0 },
  Inflada_Cierre: { color: 0x141416, roughness: 0.5, metalness: 0 },
  // el cyan del pelo por defecto (characterColors.js, hair); Oscar los quiso de ese azul
  Inflada_Picos: { color: 0x00ebff, roughness: 0.9, metalness: 0 },
  // la X: su textura viene en el GLB
  Inflada_Estampado: { color: 0xffffff, roughness: 0.6, metalness: 0, alphaTest: 0.5 },
}
const INFLADA = {
  id: 'inflada', malla: 'Egg_Inflada', materiales: MATERIALES_INFLADA, mapa: ['Inflada_Estampado'],
  orden: ['Inflada_Tela', 'Inflada_Cuello', 'Inflada_Forro', 'Inflada_Puno', 'Inflada_Cierre', 'Inflada_Picos', 'Inflada_Estampado'],
}

/** La chamarra inflada como `Egg_Inflada`. */
export function ponerInflada(escena, gltf) {
  return ponerPrenda(escena, gltf, INFLADA)
}

/** Opciones de telaSuelta para la inflada despiezada: simula la tela de afuera; lo demás la sigue como piel. */
export function opcionesTelaInflada(mesh) {
  return opcionesTela(mesh, 'Inflada_Tela')
}

// ---------------------------------------------------------------------------
// Tenis (Oscar, 2026-11-17): tipo Converse de bota, lona negra y suela crema
// con línea negra. Salen de scripts/skulley-anim/tenis.py con la piel del pie y
// la espinilla (foot, toes_01, leg_twist, leg_twist_2, leg_stretch). No
// envuelven al pie (un bloque con dedos de 14 cm que los dejaba cuadrados):
// tienen forma propia y el pie se oculta mientras los trae puestos, por eso
// marcan Egg_Foot_L/R con `ocultaCon` (quien los pinta lo respeta, también en
// sus contornos y en el despiece). El GLB trae los dos en una malla y aquí se
// parten en Egg_TenisL y Egg_TenisR: el despiece tira una pieza por nodo Egg_*
// y juntos caían como un solo cuerpo de pie a pie.
// ---------------------------------------------------------------------------

const MATERIALES_TENIS = {
  Tenis_Lona: { color: 0x353538, roughness: 0.85, metalness: 0 },
  Tenis_Forro: { color: 0x454549, roughness: 0.9, metalness: 0 },
  Tenis_Suela: { color: 0xe7ddc5, roughness: 0.6, metalness: 0 },
  Tenis_Agujetas: { color: 0xf0e8d7, roughness: 0.8, metalness: 0 },
  // ojillos plateados de caricatura (con metalness 1 y sin reflejo salen negros)
  Tenis_Metal: { color: 0xdddee1, roughness: 0.35, metalness: 0 },
}
const TENIS = {
  id: 'tenis', malla: 'Egg_Tenis', materiales: MATERIALES_TENIS,
  orden: ['Tenis_Lona', 'Tenis_Forro', 'Tenis_Suela', 'Tenis_Agujetas', 'Tenis_Metal'],
}
const PIES = /^Egg_Foot_[LR]$/
// La tinta de los pliegues llenaba de líneas las agujetas y los ojillos y no se
// veía el detalle (Oscar): no entran al buffer de normales (CharacterNormalPass).
const SIN_TINTA_TENIS = ['Tenis_Agujetas', 'Tenis_Metal']

/** Copia de una malla con solo los triángulos cuyo centro cumple `quedan(x, y, z, a)` (a: su primer vértice). */
function partirMalla(g, quedan) {
  const pos = g.attributes.position
  const idx = g.index
  const mapa = new Int32Array(pos.count).fill(-1)
  const viejos = []
  const nuevo = []
  const grupos = []
  for (const gr of g.groups) {
    const ini = nuevo.length
    for (let k = gr.start; k < gr.start + gr.count; k += 3) {
      const a = idx.getX(k), b = idx.getX(k + 1), c = idx.getX(k + 2)
      const x = (pos.getX(a) + pos.getX(b) + pos.getX(c)) / 3
      const y = (pos.getY(a) + pos.getY(b) + pos.getY(c)) / 3
      const z = (pos.getZ(a) + pos.getZ(b) + pos.getZ(c)) / 3
      if (!quedan(x, y, z, a)) continue
      for (const v of [a, b, c]) {
        if (mapa[v] < 0) { mapa[v] = viejos.length; viejos.push(v) }
        nuevo.push(mapa[v])
      }
    }
    if (nuevo.length > ini) grupos.push([ini, nuevo.length - ini, gr.materialIndex])
  }
  const ng = new THREE.BufferGeometry()
  for (const [nombre, attr] of Object.entries(g.attributes)) {
    const n = attr.itemSize
    const arr = new attr.array.constructor(viejos.length * n)
    for (let i = 0; i < viejos.length; i++) for (let c = 0; c < n; c++) arr[i * n + c] = attr.array[viejos[i] * n + c]
    ng.setAttribute(nombre, new THREE.BufferAttribute(arr, n, attr.normalized))
  }
  ng.setIndex(nuevo)
  for (const [s, n, m] of grupos) ng.addGroup(s, n, m)
  return ng
}

/**
 * Calzado (tenis, botas): el GLB trae el par en una malla y aquí se parte en
 * `<malla>L` y `<malla>R`; los pies quedan marcados para ocultarse con él
 * (`ocultaCon` junta los ids de todo el calzado que los tapa). `tapa`: qué
 * piezas del cuerpo oculta (las muñequeras no ocultan nada).
 */
function ponerCalzado(escena, gltf, cfg, sinTinta, tapa = PIES) {
  const llave = `__${cfg.id}Par`
  if (!escena) return []
  if (escena.userData[llave]) return escena.userData[llave]
  const [par] = ponerPrenda(escena, gltf, cfg)
  if (!par) return []
  // el izquierdo va en x > 0 (en las coordenadas del personaje); partido una vez por prenda horneada (cachePrendas)
  const lados = [(x) => x > 0, (x) => x <= 0]
  const horneada = cachePrendas.activa ? fuenteDe(par) : null
  let partes
  if (horneada) partes = (horneada.partes ||= lados.map((quedan) => partirMalla(par.geometry, quedan))).map((g) => g.clone())
  else partes = lados.map((quedan) => partirMalla(par.geometry, quedan))
  const hechos = [`${cfg.malla}L`, `${cfg.malla}R`].map((nombre, k) => {
    const sm = new THREE.SkinnedMesh(partes[k], par.material)
    sm.name = nombre
    sm.userData.accesorio = cfg.id
    sm.userData.sinTinta = sinTinta
    sm.frustumCulled = false
    escena.add(sm)
    sm.updateMatrixWorld(true)
    sm.bind(par.skeleton, new THREE.Matrix4())
    return sm
  })
  escena.remove(par)
  par.geometry.dispose()
  if (tapa) escena.traverse((o) => {
    if (!tapa.test(o.name)) return
    o.traverse((h) => {
      const antes = h.userData.ocultaCon
      const ids = Array.isArray(antes) ? antes : antes ? [antes] : []
      if (!ids.includes(cfg.id)) h.userData.ocultaCon = [...ids, cfg.id]
    })
  })
  escena.userData[`__${cfg.id}`] = hechos
  escena.userData[llave] = hechos
  return hechos
}

/** Los tenis como `Egg_TenisL` y `Egg_TenisR`; los pies quedan marcados para ocultarse con ellos. */
export function ponerTenis(escena, gltf) {
  return ponerCalzado(escena, gltf, TENIS, SIN_TINTA_TENIS)
}

// ---------------------------------------------------------------------------
// Botas (Oscar, 2026-11-18): tenis-bota futurista, azul con suela blanca,
// calcetín gris carbón, lengüeta grande y dos correas con hebillas amarillas.
// Salen de scripts/skulley-anim/botas.py con la piel del pie y la espinilla
// (el frente dobla como bisagra en el tobillo: ver el script). Como los tenis:
// el par se parte en izquierda y derecha y los pies se ocultan con ellas.
// ---------------------------------------------------------------------------

const MATERIALES_BOTAS = {
  Botas_Azul: { color: 0x3045da, roughness: 0.55, metalness: 0 },
  Botas_Cuello: { color: 0x292a2e, roughness: 0.75, metalness: 0 },
  Botas_Suela: { color: 0xe7e7ea, roughness: 0.6, metalness: 0 },
  Botas_Amarillo: { color: 0xf5ff00, roughness: 0.5, metalness: 0 },
  Botas_Forro: { color: 0x38383c, roughness: 0.85, metalness: 0 },
  Botas_Perforado: { color: 0x161f6f, roughness: 0.6, metalness: 0 },
  Botas_Huella: { color: 0x959599, roughness: 0.7, metalness: 0 },
}
const BOTAS = {
  id: 'botas', malla: 'Egg_Botas', materiales: MATERIALES_BOTAS,
  orden: ['Botas_Azul', 'Botas_Cuello', 'Botas_Suela', 'Botas_Amarillo', 'Botas_Forro', 'Botas_Perforado', 'Botas_Huella'],
}
// los puntitos perforados y el dibujo de la suela se llenarían de tinta
const SIN_TINTA_BOTAS = ['Botas_Perforado', 'Botas_Huella']

/** Las botas como `Egg_BotasL` y `Egg_BotasR`; los pies quedan marcados para ocultarse con ellas. */
export function ponerBotas(escena, gltf) {
  return ponerCalzado(escena, gltf, BOTAS, SIN_TINTA_BOTAS)
}

// ---------------------------------------------------------------------------
// Muñequeras de picos (Oscar, 2026-11-18): aro negro grueso en segmentos, con
// picos triangulares planos del lado del dorso y del meñique (el cuerpo solo se
// acerca al antebrazo por la palma y el pulgar), escalón y tornillo en cada
// pico, cinchos y la correa tejida por dentro. Salen de scripts/skulley-anim/
// munequeras.py, rígidas: todo su peso en forearm_twist, que gira con la
// muñeca sin doblarse. Su hueco libra la manga de la chamarra; el puño del
// hoodie y el de la inflada no caben (se excluyen). Como el calzado, el par se
// parte en Egg_MunequeraL y Egg_MunequeraR para que el despiece tire dos piezas.
// ---------------------------------------------------------------------------

const MATERIALES_MUNEQUERAS = {
  Munequera_Placa: { color: 0x202024, roughness: 0.45, metalness: 0 },
  Munequera_Correa: { color: 0x34343a, roughness: 0.9, metalness: 0 },
  Munequera_Pico: { color: 0x27272c, roughness: 0.4, metalness: 0 },
  // el escalón de cada pico, un poco más claro para que se lea la placa encima
  Munequera_Escalon: { color: 0x44444d, roughness: 0.25, metalness: 0 },
  // tornillos plateados de caricatura (con metalness 1 y sin reflejo salen negros)
  Munequera_Metal: { color: 0xd4d8de, roughness: 0.3, metalness: 0 },
  Munequera_Cincho: { color: 0x121214, roughness: 0.6, metalness: 0 },
}
const MUNEQUERAS = {
  id: 'munequeras', malla: 'Egg_Munequera', materiales: MATERIALES_MUNEQUERAS,
  orden: ['Munequera_Placa', 'Munequera_Correa', 'Munequera_Pico', 'Munequera_Escalon', 'Munequera_Metal', 'Munequera_Cincho'],
}
// los tornillos y los cinchos son chiquitos: la tinta de los pliegues los llenaría de negro
const SIN_TINTA_MUNEQUERAS = ['Munequera_Metal', 'Munequera_Cincho']

/** Las muñequeras como `Egg_MunequeraL` y `Egg_MunequeraR` (no ocultan nada del cuerpo). */
export function ponerMunequeras(escena, gltf) {
  const hechas = ponerCalzado(escena, gltf, MUNEQUERAS, SIN_TINTA_MUNEQUERAS, null)
  try { prepararMangasCenidas(escena) } catch (e) { if (import.meta.env.DEV) console.warn('[mangas ceñidas]', e) }
  return hechas
}

// Con el hoodie y la inflada, la muñequera aprieta la manga (Oscar, 2026-11-18: "déjalas en su tamaño normal
// para todos"; con el hueco de 10 cm que pedía el puño del hoodie le parecieron demasiado grandes). El puño
// del hoodie llega a 9.5 cm del eje del antebrazo y el de la inflada a 7.8; el hueco mide 6.9. Desde 3 cm
// antes del aro, lo de la manga se aprieta hacia el eje, de `dentro` (más afuera que el antebrazo y la mano
// al doblarse) a `fuera` (medio centímetro menos que el hueco), conservando el orden de las capas; los picos
// de la inflada no cuentan para la escala pero también entran. Mismo cálculo que munequeras.py (cenido,
// CINE_*), medido allá cuadro por cuadro. Medidas en metros, en el marco de forearm_twist en reposo.
// Pasando la cara de enfrente del aro (y1) la manga se suelta y el puño vuelve a abrirse: ceñido hasta la
// punta, la mano al doblarse se metía en el final del puño del hoodie caminando.
const CINE = { y0: -0.008, y1: 0.06, desde: 0.03, lleno: 0.003, suelta: [0.0015, 0.006], dentro: 0.058, fuera: 0.064, picos: ['Inflada_Picos'] }
const CON_MANGAS = ['hoodie', 'inflada']

function suave(a, b, x) {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

/**
 * Para cada prenda con mangas que ya esté en la escena (hoodie, inflada), arma sus posiciones con las mangas
 * ceñidas y deja en `escena.userData.cenirMangas(estado)` el cambio entre unas y otras: se ciñen cuando van
 * puestas junto con las muñequeras. Escribe encima de las posiciones (el contorno comparte la geometría).
 */
function prepararMangasCenidas(escena) {
  const porNombre = {}
  escena.traverse((o) => { if (o.isBone) porNombre[o.name] = o })
  escena.updateMatrixWorld(true)
  const raizInv = new THREE.Matrix4().copy(escena.matrixWorld).invert()
  const marcos = {}
  for (const s of ['l', 'r']) {
    const b = porNombre[`forearm_twist${s}`]
    if (!b) return
    const R = new THREE.Matrix4().multiplyMatrices(raizInv, b.matrixWorld)
    const t = new THREE.Vector3(), q = new THREE.Quaternion(), e = new THREE.Vector3()
    R.decompose(t, q, e)
    const marco = new THREE.Matrix4().compose(t, q, new THREE.Vector3(1, 1, 1))
    marcos[s] = { marco, inv: marco.clone().invert() }
  }
  const mallas = []
  escena.traverse((o) => { if (o.isSkinnedMesh && CON_MANGAS.includes(o.userData?.accesorio) && !o.geometry.userData.posCenida) mallas.push(o) })
  for (const m of mallas) {
    const g = m.geometry
    const pos = g.attributes.position, si = g.attributes.skinIndex, sw = g.attributes.skinWeight
    const nombres = m.skeleton.bones.map((b) => b.name)
    const mats = Array.isArray(m.material) ? m.material : [m.material]
    const esPico = new Uint8Array(pos.count)
    if (g.index) {
      for (const gr of g.groups) {
        if (!CINE.picos.includes(mats[gr.materialIndex]?.name)) continue
        for (let k = gr.start; k < gr.start + gr.count; k++) esPico[g.index.getX(k)] = 1
      }
    }
    const original = Float32Array.from(pos.array)
    const cenida = Float32Array.from(pos.array)
    const p = new THREE.Vector3()
    for (const s of ['l', 'r']) {
      const brazo = new RegExp(`^(arm|forearm|hand).*${s}$`)
      const esBrazo = nombres.map((n) => brazo.test(n))
      const lado = []
      for (let i = 0; i < pos.count; i++) {
        let w = 0
        for (let c = 0; c < 4; c++) if (esBrazo[si.getComponent(i, c)]) w += sw.getComponent(i, c)
        if (w < 0.5) continue
        p.fromBufferAttribute(pos, i).applyMatrix4(marcos[s].inv)
        lado.push([i, p.x, p.y, p.z])
      }
      const yLleno = CINE.y0 - CINE.lleno
      let rmax = 0
      for (const [i, x, y, z] of lado) if (y >= yLleno && !esPico[i]) rmax = Math.max(rmax, Math.hypot(x, z))
      if (rmax <= CINE.fuera) continue
      const k = (CINE.fuera - CINE.dentro) / (rmax - CINE.dentro)
      for (const [i, x, y, z] of lado) {
        const w = suave(CINE.y0 - CINE.desde, yLleno, y) * (1 - suave(CINE.y1 + CINE.suelta[0], CINE.y1 + CINE.suelta[1], y))
        const r = Math.hypot(x, z)
        if (w <= 0 || r <= CINE.dentro) continue
        const r2 = Math.min(CINE.dentro + (r - CINE.dentro) * k, CINE.fuera)
        const f = (r + w * (r2 - r)) / r
        p.set(x * f, y, z * f).applyMatrix4(marcos[s].marco)
        cenida[i * 3] = p.x; cenida[i * 3 + 1] = p.y; cenida[i * 3 + 2] = p.z
      }
    }
    g.userData.posOriginal = original
    g.userData.posCenida = cenida
    g.userData.cenida = false
  }
  const todas = []
  escena.traverse((o) => { if (o.isSkinnedMesh && o.geometry?.userData?.posCenida && !todas.some((t) => t.geometry === o.geometry)) todas.push(o) })
  escena.userData.cenirMangas = (estado) => {
    for (const m of todas) {
      const quiere = !!estado?.munequeras && !!estado?.[m.userData.accesorio]
      const g = m.geometry
      if (g.userData.cenida === quiere) continue
      g.attributes.position.array.set(quiere ? g.userData.posCenida : g.userData.posOriginal)
      g.attributes.position.needsUpdate = true
      g.userData.cenida = quiere
    }
  }
}

// ---------------------------------------------------------------------------
// Pantalones de mezclilla (Oscar, 2026-11-18): grises deslavados, rectos, rotos
// de las rodillas con hilos blancos, la cintura pegada a la pelvis y dos vueltas
// de rollo arriba de las botas. Salen de scripts/skulley-anim/pantalones.py con
// la textura deslavada en el GLB (JPEG). Van con la pelvis (y su spine_01), los
// muslos, las espinillas y prop_cadera: el hueso del .blend que gira la mitad
// que el muslo, en la ingle, para que la tela no se aplaste al subir la pierna.
// El personaje no lo trae; aquí es un hueso que calcula su matriz cada vez que
// se actualiza la del muslo (HuesoMitad), así que Player, el retrato y el rig lo
// tienen sin código por cuadro. Repartido mitad pelvis, mitad muslo (como los
// bóxers en la GPU) la tela de la ingle se metía: con la rodilla arriba, la
// mezcla lineal de dos giros corta por dentro del arco. Se excluyen con los
// bóxers (no caben debajo).
// ---------------------------------------------------------------------------

const MATERIALES_PANTALONES = {
  // el gris deslavado, las costuras, las bolsas y lo deshilachado del roto los pone la textura
  Pantalones_Mezclilla: { color: 0xffffff, roughness: 0.85, metalness: 0 },
  // el revés de la mezclilla: adentro y los rollos de la bastilla
  Pantalones_Forro: { color: 0xb0b2b6, roughness: 0.9, metalness: 0 },
  // canto del roto e hilos atravesados
  Pantalones_Hilos: { color: 0xf0eee6, roughness: 0.9, metalness: 0 },
  // botón y remaches, plateados de caricatura (con metalness 1 y sin reflejo salen negros)
  Pantalones_Metal: { color: 0xd4d8de, roughness: 0.3, metalness: 0 },
}

const IDENTIDAD = new THREE.Quaternion()

/**
 * prop_cadera del .blend (Copy Transforms 0.5 del thigh_twist): cada vez que se
 * actualiza, su matriz es la de la pelvis más la mitad del giro del muslo
 * respecto a ella, alrededor de la articulación de la cadera. Su reposo es la
 * identidad en el espacio de la escena del personaje (ponerPrenda le saca a
 * cada hueso su reposo de matrixWorld). Va colgado del muslo para que se
 * actualice después de él.
 */
class HuesoMitad extends THREE.Bone {
  constructor(pelvis, muslo, raizInv) {
    super()
    // un clon (Object3D.clone llama al constructor sin nada) se queda como hueso normal
    if (!pelvis || !muslo) return
    this.pelvis = pelvis
    this.muslo = muslo
    this.invPelvis = new THREE.Matrix4().multiplyMatrices(raizInv, pelvis.matrixWorld).invert()
    const reposoMuslo = new THREE.Matrix4().multiplyMatrices(raizInv, muslo.matrixWorld)
    this.invMuslo = reposoMuslo.clone().invert()
    this.pivote = new THREE.Vector3().setFromMatrixPosition(reposoMuslo)
    this.matrixAutoUpdate = false
    this._a = new THREE.Matrix4(); this._b = new THREE.Matrix4(); this._h = new THREE.Matrix4()
    this._t = new THREE.Vector3(); this._s = new THREE.Vector3(); this._r = new THREE.Vector3()
    this._q = new THREE.Quaternion()
  }

  calcular() {
    // lo que se movieron la pelvis y el muslo desde el reposo (del reposo de la escena al mundo)
    const sp = this._a.multiplyMatrices(this.pelvis.matrixWorld, this.invPelvis)
    const sm = this._b.multiplyMatrices(this.muslo.matrixWorld, this.invMuslo)
    // el muslo respecto a la pelvis, en el reposo de la escena: un giro alrededor de la cadera
    const d = this._h.copy(sp).invert().multiply(sm)
    d.decompose(this._t, this._q, this._s)
    this._r.copy(this.pivote).applyMatrix4(d).sub(this.pivote).multiplyScalar(0.5)   // lo que se corrió la cadera, a la mitad
    // (slerpQuaternions(IDENTIDAD, this._q) no: copia la identidad encima de this._q antes de mezclar)
    this._q.slerp(IDENTIDAD, 0.5)
    // h(x) = q½ (x − c) + c + r/2
    d.makeRotationFromQuaternion(this._q)
    this._t.copy(this.pivote).applyQuaternion(this._q).negate().add(this.pivote).add(this._r)
    d.setPosition(this._t)
    this.matrixWorld.multiplyMatrices(sp, d)
  }

  updateMatrixWorld(force) {
    if (!this.pelvis) return super.updateMatrixWorld(force)
    this.calcular()
    for (const c of this.children) c.updateMatrixWorld(force)
  }

  updateWorldMatrix(padres, hijos) {
    if (!this.pelvis) return super.updateWorldMatrix(padres, hijos)
    if (padres && this.parent) this.parent.updateWorldMatrix(true, false)
    this.calcular()
    if (hijos) for (const c of this.children) c.updateWorldMatrix(false, true)
  }
}

/** Arma prop_caderal y prop_caderar (los nombres que les deja GLTFLoader) colgados de cada muslo. */
function huesosCadera(porNombre, raizInv) {
  const pelvis = porNombre.rootx
  if (!pelvis) return
  for (const s of ['l', 'r']) {
    const nombre = `prop_cadera${s}`
    const muslo = porNombre[`thigh_twist${s}`]
    if (porNombre[nombre] || !muslo) continue
    const h = new HuesoMitad(pelvis, muslo, raizInv)
    h.name = nombre
    muslo.add(h)
    h.calcular()
    porNombre[nombre] = h
  }
}

const PANTALONES = {
  id: 'pantalones', malla: 'Egg_Pantalones', materiales: MATERIALES_PANTALONES, mapa: ['Pantalones_Mezclilla'],
  huesos: huesosCadera,
  orden: ['Pantalones_Mezclilla', 'Pantalones_Forro', 'Pantalones_Hilos', 'Pantalones_Metal'],
}

/** Los pantalones como `Egg_Pantalones`. */
export function ponerPantalones(escena, gltf) {
  return ponerPrenda(escena, gltf, PANTALONES)
}

/**
 * Opciones de telaSuelta para los pantalones despiezados: como las prendas,
 * simula la mezclilla de afuera; el revés, los rollos, la pretina, los hilos y
 * el metal la siguen como piel.
 */
export function opcionesTelaPantalones(mesh) {
  return opcionesTela(mesh, 'Pantalones_Mezclilla')
}

// ---------------------------------------------------------------------------
// Beanie (Oscar, 2026-11-18): largo, de tejido negro, con la copa aguada que
// cae hacia atrás, el dobladillo enrollado y una etiqueta blanca con
// SKULLEYRAD en SKULLEYGLYPH. Sale de scripts/skulley-anim/beanie.py, todo en
// head.x: va rígido con la cabeza, igual que el cráneo y los lentes, así que lo
// que libra en reposo libra en cualquier animación. Las costillas del tejido y
// la etiqueta son texturas del GLB. El mohawk no cabe: se oculta mientras va
// puesto (Oscar escogió esconderlo), con `ocultaCon` en la malla del pelo, como
// los pies con los tenis; con la skin Inferno, el pelo escondido no arde.
// ---------------------------------------------------------------------------

const MATERIALES_BEANIE = {
  // el negro y las costillas los pone la textura
  Beanie_Tejido: { color: 0xffffff, roughness: 0.95, metalness: 0 },
  Beanie_Dobladillo: { color: 0xffffff, roughness: 0.95, metalness: 0 },
  Beanie_Etiqueta: { color: 0xffffff, roughness: 0.8, metalness: 0 },
}
const BEANIE = {
  id: 'beanie', malla: 'Egg_Beanie', materiales: MATERIALES_BEANIE,
  mapa: ['Beanie_Tejido', 'Beanie_Dobladillo', 'Beanie_Etiqueta'],
  orden: ['Beanie_Tejido', 'Beanie_Dobladillo', 'Beanie_Etiqueta'],
}

/** El beanie como `Egg_Beanie`; la malla del pelo (material Hair) queda marcada para ocultarse con él. */
export function ponerBeanie(escena, gltf) {
  const hechos = ponerPrenda(escena, gltf, BEANIE)
  if (!hechos.length) return hechos
  escena.traverse((o) => {
    if (!o.isMesh || o.userData?.accesorio) return
    const mats = Array.isArray(o.material) ? o.material : [o.material]
    if (!mats.some((m) => /^Hair$/i.test(m?.name || ''))) return
    const antes = o.userData.ocultaCon
    const ids = Array.isArray(antes) ? antes : antes ? [antes] : []
    if (!ids.includes('beanie')) o.userData.ocultaCon = [...ids, 'beanie']
  })
  return hechos
}

/** Opciones de telaSuelta para el beanie despiezado: simula la copa; el dobladillo y la etiqueta la siguen como piel. */
export function opcionesTelaBeanie(mesh) {
  return opcionesTela(mesh, 'Beanie_Tejido')
}

// ---------------------------------------------------------------------------
// La skin Cyborg (Oscar, 2026-12-02: "tipo robot, inspirado en Terminator"; scripts/skulley-anim/cyborg.py): lo que
// cambia de forma con ella. Un solo GLB con todo, partido aquí por hueso en cuatro piezas (el despiece tira una por
// nodo Egg_*): los picos de metal del mohawk (head.x), el ojo robot con su foco rojo (los pesos del ojo izquierdo),
// el antebrazo mecánico (forearm_stretch.r) y la pinza (hand.r). No son de Customize: se ven con la skin puesta
// (accesoriosEstado.js, setPropsDeSkin) y esconden lo que reemplazan con `ocultaCon`, como los tenis a los pies: el
// mohawk, el ojo izquierdo con su pupila y el antebrazo y la mano derechos (la flama va en la izquierda). Los picos
// van aparte ('cyborgPicos') porque con el beanie se quitan: lo atravesarían. El plateado y el óxido de
// Cyborg_Metal los pinta el shader de la skin (skinShaders.js, modo 9; materialTakesSkin), igual que en el cuerpo.
// ---------------------------------------------------------------------------

const MATERIALES_CYBORG = {
  Cyborg_Metal: { color: 0xa9adb5, roughness: 0.35, metalness: 0 },
  Cyborg_Oscuro: { color: 0x1c1e23, roughness: 0.5, metalness: 0 },
  // cromo de caricatura (con metalness 1 y sin reflejo que tomar sale negro)
  Cyborg_Cromo: { color: 0xd4d8de, roughness: 0.25, metalness: 0 },
  // el foco del ojo: brilla muy por encima del umbral del bloom
  Cyborg_Foco: { color: 0x300000, emissive: 0xff1608, emissiveIntensity: 6, roughness: 0.3, metalness: 0 },
  // el líquido de los tubos de la nuca: verde fluorescente que corre hacia el cráneo (prepararLiquido)
  Cyborg_Liquido: { color: 0x031f08, emissive: 0x1aff3d, emissiveIntensity: 1.6, roughness: 1, metalness: 0 },
}
const CYBORG = {
  id: 'cyborg', malla: 'Egg_Cyborg', materiales: MATERIALES_CYBORG,
  orden: ['Cyborg_Metal', 'Cyborg_Oscuro', 'Cyborg_Cromo', 'Cyborg_Foco', 'Cyborg_Liquido'],
  // sin textura, pero con su UV: el líquido corre a lo largo del tubo (u de 0 en el cuello a 1 en el cráneo)
  mapa: [],
}
// Los tubos de líquido verde de la nuca (Oscar, 2026-12-02: "unos tubos con líquido verde fluorescente que vayan de
// una vértebra de Skulley a la parte trasera del cráneo"; cyborg.py, tubos()). Cada uno va en dos mitades para el
// despiece (la del cuello y la del cráneo, por el hueso que pesa más en cada vértice): armado se ve continuo y al
// despiezarse cada mitad cae con su hueso. Se esconden con el hoodie y la inflada (la capucha y el cuello alto los
// atraviesan: 2.1–2.6 cm, medido) y en la siesta y la cinemática (acostado, se meterían en el piso).
const TUBO_LIMITE = { alto: 150, atras: -8 } // cm del cuerpo en reposo: el tapón de la nuca (los picos van arriba de 160)
// El líquido: un uniform de tiempo compartido por todos los tubos, que avanza solo
const LIQUIDO = { uLiqT: { value: 0 } }
let liquidoRaf = 0
function tickLiquido() {
  LIQUIDO.uLiqT.value = performance.now() / 1000
  liquidoRaf = requestAnimationFrame(tickLiquido)
}
/** El material del líquido: verde fluorescente con una corriente y burbujas que suben al cráneo, y el canto claro
 *  de un tubo de vidrio. Con su propio shader, que `clone()` no copia: los que clonan los materiales del personaje lo
 *  dejan tal cual (`userData.materialPropio`). Brilla sobre el umbral del bloom. */
function prepararLiquido(m) {
  m.userData.materialPropio = true
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uLiqT = LIQUIDO.uLiqT
    sh.vertexShader = 'varying vec2 vLiqUv;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vLiqUv = uv;')
    sh.fragmentShader = 'uniform float uLiqT;\nvarying vec2 vLiqUv;\n' + sh.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
      {
        float u = vLiqUv.x, v = vLiqUv.y;
        // la corriente: franjas que suben al cráneo
        float flujo = step(0.6, fract(u * 5.0 - uLiqT * 0.9));
        // las burbujas: una por tramo, en su lugar alrededor del tubo, que suben más rápido
        float c = u * 9.0 - uLiqT * 1.5;
        float id = floor(c);
        float h1 = fract(sin(id * 91.7) * 43758.5453), h2 = fract(sin(id * 37.3) * 24634.6345);
        float dv = abs(fract(v - h1 + 0.5) - 0.5);
        float bur = step(length(vec2((fract(c) - 0.5) * 1.4, dv * 3.2)), 0.16 + 0.1 * h2) * step(0.3, h2);
        // el canto del vidrio, claro
        vec3 vd = isOrthographic ? vec3(0.0, 0.0, 1.0) : normalize(vViewPosition);
        float canto = step(0.9, 1.0 - abs(dot(normalize(vNormal), vd)));
        vec3 verde = vec3(0.06, 1.0, 0.2);
        totalEmissiveRadiance = verde * (0.85 + flujo * 1.15) + vec3(0.6, 1.0, 0.65) * bur * 1.5 + verde * canto * 0.6;
      }`
    )
  }
  m.customProgramCacheKey = () => 'cyborgLiquido1'
  m.needsUpdate = true
  if (!liquidoRaf && typeof requestAnimationFrame !== 'undefined') liquidoRaf = requestAnimationFrame(tickLiquido)
}
// En orden de prioridad: el ojo lleva un tercio en head.x (como el ojo de hueso) y va antes que los picos
const PIEZAS_CYBORG = [
  { nombre: 'Egg_CyborgOjo', accesorio: 'cyborg', huesos: ['c_eyel', 'c_eye_offsetl'] },
  { nombre: 'Egg_CyborgPinza', accesorio: 'cyborg', huesos: ['handr'] },
  { nombre: 'Egg_CyborgBrazo', accesorio: 'cyborg', huesos: ['forearm_stretchr'] },
  { nombre: 'Egg_CyborgPicos', accesorio: 'cyborgPicos', huesos: ['headx'] },
  // los tubos de la nuca no van por hueso: los aparta el ciclo de abajo (por sus pesos y su lugar)
  { nombre: 'Egg_CyborgTuboBajo', accesorio: 'cyborgTubos', huesos: [] },
  { nombre: 'Egg_CyborgTuboAlto', accesorio: 'cyborgTubos', huesos: [] },
]
// lo que reemplaza: el ojo izquierdo y su pupila, el antebrazo y la mano derechos (piezas de character.glb)
const TAPA_CYBORG = /^Skull0(44|02)(_1)?$/

/** Las piezas de la skin Cyborg como Egg_CyborgOjo, Egg_CyborgPinza, Egg_CyborgBrazo y Egg_CyborgPicos; lo que
 *  reemplazan queda marcado para ocultarse con ellas. */
// Las piezas de la Cyborg partidas por hueso (con la pinza en rótula y quijadas) y las bisagras de las quijadas, de
// la malla que dejó ponerPrenda (ver cachePrendas): todo sale de la malla y de la escala de las piezas del cuerpo.
function partirCyborg(todo, escala) {
  const g = todo.geometry
  const si = g.attributes.skinIndex, sw = g.attributes.skinWeight
  const nombres = todo.skeleton.bones.map((b) => b.name)
  const piezaDe = new Int8Array(si.count).fill(-1)
  // los tubos primero: lo que pesa al cuello, y el tapón de la nuca (todo en la cabeza, atrás y abajo de los picos).
  // El líquido se parte a la mitad de su largo (la u de su UV: 0 en el cuello, 1 en la nuca); los tapones, por su hueso
  {
    const iBajo = PIEZAS_CYBORG.findIndex((p) => p.nombre === 'Egg_CyborgTuboBajo')
    const iAlto = PIEZAS_CYBORG.findIndex((p) => p.nombre === 'Egg_CyborgTuboAlto')
    const pos = g.attributes.position
    const uvT = g.attributes.uv
    const iLiq = todo.material.findIndex((m) => m.name === 'Cyborg_Liquido')
    const esLiq = new Uint8Array(si.count)
    if (iLiq >= 0) for (const gr of g.groups) if (gr.materialIndex === iLiq) for (let q = gr.start; q < gr.start + gr.count; q++) esLiq[g.index.getX(q)] = 1
    const k = escala
    for (let i = 0; i < si.count; i++) {
      let wCuello = 0, wCabeza = 0
      for (let c = 0; c < 4; c++) {
        const w = sw.getComponent(i, c)
        const n = nombres[si.getComponent(i, c)]
        if (n === 'neckx') wCuello += w
        else if (n === 'headx') wCabeza += w
      }
      const tapon = wCabeza > 0.99 && pos.getY(i) * k < TUBO_LIMITE.alto && pos.getZ(i) * k < TUBO_LIMITE.atras
      if (esLiq[i] && uvT) piezaDe[i] = uvT.getX(i) >= 0.5 ? iAlto : iBajo
      else if (wCuello > 1e-4 || tapon) piezaDe[i] = wCabeza >= 0.5 ? iAlto : iBajo
    }
  }
  for (let i = 0; i < si.count; i++) {
    for (let p = 0; p < PIEZAS_CYBORG.length && piezaDe[i] < 0; p++) {
      for (let c = 0; c < 4; c++) {
        if (sw.getComponent(i, c) > 1e-4 && PIEZAS_CYBORG[p].huesos.includes(nombres[si.getComponent(i, c)])) { piezaDe[i] = p; break }
      }
    }
  }
  // su reposo en el espacio del cuerpo (ver ponerReposoSkin): ya están en reposo, en el de la escena
  {
    const pos = g.attributes.position, n = pos.count, k = escala, rest = new Float32Array(n * 3)
    for (let i = 0; i < n; i++) { rest[i * 3] = pos.getX(i) * k; rest[i * 3 + 1] = pos.getY(i) * k; rest[i * 3 + 2] = pos.getZ(i) * k }
    g.setAttribute('aSkinRest', new THREE.BufferAttribute(rest, 3))
    // en la Mecha todas las piezas robot (picos, ojo, brazo con pinza, tubos) van del color secundario
    const zona = new Float32Array(n * 2)
    for (let i = 0; i < n; i++) zona[i * 2] = 1
    g.setAttribute('aSkinZona', new THREE.BufferAttribute(zona, 2))
  }
  // la pinza va en tres: la rótula y las dos quijadas, que abren y cierran (lib/giroPinza.js)
  const piezas = []
  let bisagras = {}
  PIEZAS_CYBORG.forEach((pz, p) => {
    const geo = partirMalla(g, (x, y, z, a) => piezaDe[a] === p)
    if (pz.nombre !== 'Egg_CyborgPinza') { piezas.push({ geo, nombre: pz.nombre, accesorio: pz.accesorio }); return }
    try {
      const iMano = todo.skeleton.bones.findIndex((b) => b.name === 'handr')
      const q = islasQuijadas(geo, new THREE.Matrix4().multiplyMatrices(todo.skeleton.boneInverses[iMano], todo.bindMatrix))
      if (!q.bisagras[1] || !q.bisagras[-1]) throw new Error('sin quijadas')
      bisagras = q.bisagras
      piezas.push({ geo: partirMalla(geo, (x, y, z, a) => q.lado[a] === 0), nombre: pz.nombre, accesorio: pz.accesorio })
      for (const [l, nombre] of [[1, 'Egg_CyborgQuijadaA'], [-1, 'Egg_CyborgQuijadaB']]) {
        piezas.push({ geo: partirMalla(geo, (x, y, z, a) => q.lado[a] === l), nombre, accesorio: pz.accesorio, lado: l })
      }
      geo.dispose()
    } catch (e) {
      if (import.meta.env.DEV) console.warn('[quijadas]', e)
      piezas.push({ geo, nombre: pz.nombre, accesorio: pz.accesorio })
    }
  })
  return { escala, piezas, bisagras }
}

/** Las piezas de la skin Cyborg como Egg_CyborgOjo, Egg_CyborgPinza, Egg_CyborgBrazo y Egg_CyborgPicos; lo que
 *  reemplazan queda marcado para ocultarse con ellas. */
export function ponerCyborg(escena, gltf) {
  const llave = '__cyborgPiezas'
  if (!escena) return []
  if (escena.userData[llave]) return escena.userData[llave]
  const [todo] = ponerPrenda(escena, gltf, CYBORG)
  if (!todo) return []
  // El shader de la skin mide el óxido en el espacio del cuerpo ya posado (cm del GLB, adentro de los nodos a
  // 0.01); estas piezas cuelgan de la raíz de la escena, así que su escala es la inversa de la de una pieza.
  let escala = 0
  escena.traverse((o) => {
    if (escala || !o.isSkinnedMesh || o.userData?.accesorio || !/^Skull/.test(o.name)) return
    if (o.scale.x > 0) escala = 1 / o.scale.x
  })
  escala = escala || 100
  for (const m of todo.material) if (m.name === 'Cyborg_Metal') m.userData.skinCharEscala = escala
  for (const m of todo.material) if (m.name === 'Cyborg_Liquido') prepararLiquido(m)
  // las runas que la Mecha pinta en el cráneo (skinShaders.js) salen del atlas del sitio
  try { ponAtlasRunasSkin(getRuneAtlas()) } catch { }
  const horneada = cachePrendas.activa ? fuenteDe(todo) : null
  let datos
  if (horneada) datos = horneada.cyborg?.escala === escala ? horneada.cyborg : (horneada.cyborg = partirCyborg(todo, escala))
  else datos = partirCyborg(todo, escala)
  const hechos = []
  const crear = (geo, nombre, accesorio) => {
    if (!geo.index || !geo.index.count) return null
    const sm = new THREE.SkinnedMesh(geo, todo.material)
    sm.name = nombre
    sm.userData.accesorio = accesorio
    // el líquido no entra a la tinta: el tubo mide 2.5 cm y, con Skulley chico en pantalla (la tarjeta de la tienda,
    // la cámara del juego), sus dos orillas de tinta se juntaban y el tubo se veía negro
    sm.userData.sinTinta = ['Cyborg_Liquido']
    sm.frustumCulled = false
    escena.add(sm)
    sm.updateMatrixWorld(true)
    sm.bind(todo.skeleton, new THREE.Matrix4())
    hechos.push(sm)
    return sm
  }
  const quijadas = []
  for (const pz of datos.piezas) {
    const sm = crear(horneada ? pz.geo.clone() : pz.geo, pz.nombre, pz.accesorio)
    if (sm && pz.lado) { sm.userData.ladoQuijada = pz.lado; quijadas.push(sm) }
  }
  // cada escena con sus bisagras (prepararGiroPinza las lee)
  const bisagras = {}
  for (const [l, b] of Object.entries(datos.bisagras)) bisagras[l] = { ...b, pie: b.pie.clone(), eje: b.eje.clone() }
  escena.remove(todo)
  todo.geometry.dispose()
  // los tubos de la nuca se doblan sobre su cadena de huesos (lib/tubosCyborg.js), antes de que se armen los contornos
  try { prepararTubos(escena, hechos.filter((m) => /^Egg_CyborgTubo/.test(m.name))) } catch (e) { if (import.meta.env.DEV) console.warn('[tubos]', e) }
  // el gesto de la pinza (lib/giroPinza.js): sus huesos propios, antes de que se armen los contornos
  try {
    prepararGiroPinza(escena, { brazo: hechos.find((m) => m.name === 'Egg_CyborgBrazo'), pinza: hechos.find((m) => m.name === 'Egg_CyborgPinza'), quijadas, bisagras })
  } catch (e) { if (import.meta.env.DEV) console.warn('[giroPinza]', e) }
  escena.traverse((o) => {
    if (!o.isMesh || o.userData?.accesorio) return
    const mats = Array.isArray(o.material) ? o.material : [o.material]
    if (!TAPA_CYBORG.test(o.name) && !mats.some((m) => /^Hair$/i.test(m?.name || ''))) return
    const antes = o.userData.ocultaCon
    const ids = Array.isArray(antes) ? antes : antes ? [antes] : []
    if (!ids.includes('cyborg')) o.userData.ocultaCon = [...ids, 'cyborg']
  })
  escena.userData.__cyborg = hechos
  escena.userData[llave] = hechos
  if (import.meta.env.DEV && typeof window !== 'undefined') (window.__cyborgPiezas ||= []).push({ escena, hechos })
  return hechos
}

// ---------------------------------------------------------------------------
// La variante Mecha de la Cyborg en hard surface (Oscar, 2026-12-03 y 04: "que la mandíbula y las costillas se vean
// más mecha... que siga siendo un esqueleto"; scripts/skulley-anim/mecha.py): caja torácica gruesa de una pieza,
// rígida, con el tubo de líquido del esternón; columna de tambores con fuelles y dos tubos en C atrás; clavículas con
// pistón, omóplatos de escápula con espina, rejilla y perno; hombros con rótula y hombrera con foco y picos; quijada
// con dientes, y la pierna izquierda completa. Solo con la Cyborg en su variante Mecha ('cyborgMecha', que además
// apaga los props: accesoriosEstado.js): esconde el tórax de hueso (sus once piezas, por dónde quedan en reposo), la
// quijada y la pierna izquierda. Base y secundario los pinta el shader de la skin con los colores que escoge quien
// juega (aSkinZona por material); lo oscuro, el cromo, el foco y el líquido van de su color.
// ---------------------------------------------------------------------------
const MECHA = {
  id: 'cyborgMecha', malla: 'Egg_CyborgMecha',
  materiales: {
    Mecha_Base: { color: 0xa9adb5, roughness: 0.3, metalness: 0 },
    Mecha_Sec: { color: 0xa9adb5, roughness: 0.3, metalness: 0 },
    Mecha_Oscuro: { color: 0x16181d, roughness: 0.45, metalness: 0 },
    // el tubo del esternón: el mismo líquido que los de la nuca (prepararLiquido)
    Mecha_Liquido: MATERIALES_CYBORG.Cyborg_Liquido,
    // el bisel y el foco de las hombreras: los del ojo robot
    Mecha_Cromo: MATERIALES_CYBORG.Cyborg_Cromo,
    Mecha_Foco: MATERIALES_CYBORG.Cyborg_Foco,
  },
  orden: ['Mecha_Base', 'Mecha_Sec', 'Mecha_Oscuro', 'Mecha_Liquido', 'Mecha_Cromo', 'Mecha_Foco'],
  // sin textura, pero con su UV: el líquido corre a lo largo del tubo
  mapa: [],
}
// el tórax de hueso: lo que en reposo cae entre la cadera y la base del cráneo, sin los brazos (cm del cuerpo, y arriba)
const TORAX_REPOSO = { y: [72, 141.5], x: 23.6 }
// la pierna mecha es la izquierda (la del lado contrario al brazo robot): reemplaza el muslo, la espinilla y el pie
const PIERNA_MECHA = /^Egg_(Leg1|Leg2|Foot)_L$/

/** La malla de la Mecha partida en una pieza por hueso (cada isla va con el hueso que más pesa en ella), para que el
 *  despiece las tire por separado como las demás piezas Egg_. Los tubos de la columna (líquido atrás y sus
 *  collarines) y las hombreras van aparte, marcados: acostado (la siesta, la cinemática) se meterían en el piso y en la
 *  quijada, y se esconden como los tubos de la nuca. Usa el reposo en cm (aSkinRest; glTF: y arriba, z al frente). */
function partirMecha(sm) {
  const g = sm.geometry
  const idx = g.index, n = g.attributes.position.count
  const rest = g.attributes.aSkinRest, si = g.attributes.skinIndex, sw = g.attributes.skinWeight
  const nombres = sm.skeleton.bones.map((b) => b.name)
  const raiz = new Int32Array(n).map((_, i) => i)
  const buscar = (i) => { while (raiz[i] !== i) { raiz[i] = raiz[raiz[i]]; i = raiz[i] } return i }
  for (let k = 0; k < idx.count; k += 3) {
    const a = buscar(idx.getX(k)), b = buscar(idx.getX(k + 1)), c = buscar(idx.getX(k + 2))
    raiz[b] = a; raiz[buscar(c)] = a
  }
  const matDe = new Int8Array(n)
  for (const gr of g.groups) for (let k = gr.start; k < gr.start + gr.count; k++) matDe[idx.getX(k)] = gr.materialIndex
  const iLiq = sm.material.findIndex((m) => m.name === 'Mecha_Liquido')
  const iSec = sm.material.findIndex((m) => m.name === 'Mecha_Sec')
  const islas = new Map()
  for (let i = 0; i < n; i++) {
    const r = buscar(i)
    let d = islas.get(r)
    if (!d) islas.set(r, (d = { pesos: new Map(), c: [0, 0, 0], n: 0, mat: matDe[i] }))
    d.n++; d.c[0] += rest.getX(i); d.c[1] += rest.getY(i); d.c[2] += rest.getZ(i)
    for (let c = 0; c < 4; c++) {
      const w = sw.getComponent(i, c)
      if (w > 1e-4) { const b = si.getComponent(i, c); d.pesos.set(b, (d.pesos.get(b) || 0) + w) }
    }
  }
  const clave = new Map()
  for (const [r, d] of islas) {
    const [x, y, z] = d.c.map((v) => v / d.n)
    let mejor = -1, mw = -1
    for (const [b, w] of d.pesos) if (w > mw) { mw = w; mejor = b }
    const hueso = nombres[mejor] || 'root'
    const tubo = (d.mat === iLiq && z < -5) || (d.mat === iSec && z < -14 && Math.abs(x) < 3 && y < 120)
    const acostado = tubo || /^arm_twist/.test(hueso)
    clave.set(r, `${acostado ? 'A' : 'P'}|${tubo ? 'TuboColumna' : hueso}`)
  }
  const claveDe = (a) => clave.get(buscar(a))
  return [...new Set(clave.values())].map((k) => {
    const [tipo, nombre] = k.split('|')
    return { geo: partirMalla(g, (x, y, z, a) => claveDe(a) === k), nombre: `Egg_CyborgMecha_${nombre}`, acostado: tipo === 'A' }
  })
}

/** Las piezas mecha (torso, columna, hombros, quijada y la pierna izquierda) como Egg_CyborgMecha_<hueso>; lo que
 *  reemplazan queda marcado para ocultarse con ellas. Después de ponerReposoSkin (usa el reposo de cada pieza para
 *  saber cuál es del tórax). */
export function ponerMecha(escena, gltf) {
  const llave = '__cyborgMechaPiezas'
  if (!escena) return []
  if (escena.userData[llave]) return escena.userData[llave]
  const [sm] = ponerPrenda(escena, gltf, MECHA)
  if (!sm) return []
  let escala = 0
  escena.traverse((o) => {
    if (escala || !o.isSkinnedMesh || o.userData?.accesorio || !/^Skull/.test(o.name)) return
    if (o.scale.x > 0) escala = 1 / o.scale.x
  })
  escala = escala || 100
  for (const m of sm.material) {
    if (/^Mecha_(Base|Sec)$/.test(m.name)) m.userData.skinCharEscala = escala
    if (m.name === 'Mecha_Liquido') prepararLiquido(m)
  }
  // el reposo, la zona de color y las piezas solo dependen del GLB y de la escala: la primera copia los calcula y las
  // demás clonan sus geometrías (cachePrendas)
  const horneada = cachePrendas.activa ? fuenteDe(sm) : null
  let datos = horneada?.mecha?.escala === escala ? horneada.mecha : null
  if (!datos) {
    const g = sm.geometry
    const pos = g.attributes.position, n = pos.count
    const rest = new Float32Array(n * 3)
    for (let i = 0; i < n; i++) { rest[i * 3] = pos.getX(i) * escala; rest[i * 3 + 1] = pos.getY(i) * escala; rest[i * 3 + 2] = pos.getZ(i) * escala }
    g.setAttribute('aSkinRest', new THREE.BufferAttribute(rest, 3))
    const zona = new Float32Array(n * 2)
    const iSec = sm.material.findIndex((m) => m.name === 'Mecha_Sec')
    for (const gr of g.groups) if (gr.materialIndex === iSec) for (let q = gr.start; q < gr.start + gr.count; q++) zona[g.index.getX(q) * 2] = 1
    g.setAttribute('aSkinZona', new THREE.BufferAttribute(zona, 2))
    datos = { escala, piezas: partirMecha(sm) }
    if (horneada) horneada.mecha = datos
  }
  escena.remove(sm)
  sm.geometry.dispose()
  const hechos = []
  for (const pz of datos.piezas) {
    const pm = new THREE.SkinnedMesh(horneada ? pz.geo.clone() : pz.geo, sm.material)
    pm.name = pz.nombre
    pm.userData.accesorio = 'cyborgMecha'
    // el líquido no entra a la tinta (como el de la nuca: chico en pantalla se veía negro)
    pm.userData.sinTinta = ['Mecha_Liquido']
    if (pz.acostado) pm.userData.escondeAcostado = true
    pm.frustumCulled = false
    escena.add(pm)
    pm.updateMatrixWorld(true)
    pm.bind(sm.skeleton, sm.bindMatrix)
    hechos.push(pm)
  }
  escena.userData.__cyborgMecha = hechos
  // lo que reemplaza: la quijada y las piezas del tórax de hueso
  const caja = new THREE.Box3()
  escena.traverse((o) => {
    if (!o.isSkinnedMesh || o.userData?.accesorio) return
    const mats = Array.isArray(o.material) ? o.material : [o.material]
    if (!mats.some((m) => /^Head$/i.test(m?.name || ''))) return
    let tapa = o.name === 'Egg_Jaw' || PIERNA_MECHA.test(o.name)
    const r = o.geometry.attributes.aSkinRest
    if (!tapa && r) {
      caja.makeEmpty()
      for (let i = 0; i < r.count; i++) caja.expandByPoint(new THREE.Vector3(r.getX(i), r.getY(i), r.getZ(i)))
      tapa = caja.min.y >= TORAX_REPOSO.y[0] && caja.max.y <= TORAX_REPOSO.y[1] && Math.max(-caja.min.x, caja.max.x) <= TORAX_REPOSO.x
    }
    if (!tapa) return
    const antes = o.userData.ocultaCon
    const ids = Array.isArray(antes) ? antes : antes ? [antes] : []
    if (!ids.includes('cyborgMecha')) o.userData.ocultaCon = [...ids, 'cyborgMecha']
  })
  escena.userData[llave] = hechos
  return hechos
}

/**
 * La posición de reposo de cada vértice del cuerpo en el espacio del cuerpo (cm del GLB) como atributo `aSkinRest`,
 * para lo que la skin pinta pegado a la superficie (el óxido de la Cyborg, skinShaders.js): leído en el cuerpo ya
 * posado, el patrón resbalaba sobre él al moverse (Oscar, 2026-12-02: "se mueve"). Las piezas de character.glb van
 * cuantizadas y la escala de cada una viene en sus inverseBindMatrices, así que su reposo es una sola
 * transformación afín de `position` por pieza: bindMatrixInverse · (hueso · inverso) · bindMatrix, con el esqueleto
 * en reposo (igual para cualquier hueso de la pieza). Llamar con la escena recién clonada, antes de animarla. Una vez
 * por geometría: los clones la comparten.
 */
export function ponerReposoSkin(escena) {
  if (!escena) return
  escena.updateMatrixWorld(true)
  const R = new THREE.Matrix4()
  const v = new THREE.Vector3()
  escena.traverse((o) => {
    if (!o.isSkinnedMesh || o.userData?.accesorio || !o.skeleton || !o.geometry?.attributes?.position) return
    const g = o.geometry
    if (g.attributes.aSkinRest) return
    const mats = Array.isArray(o.material) ? o.material : [o.material]
    if (!mats.some((m) => /^(Head|Hair)$/i.test(m?.name || ''))) return
    o.skeleton.update()
    R.fromArray(o.skeleton.boneMatrices, 0).premultiply(o.bindMatrixInverse).multiply(o.bindMatrix)
    const pos = g.attributes.position
    const n = pos.count
    const rest = new Float32Array(n * 3)
    for (let i = 0; i < n; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(R)
      rest[i * 3] = v.x; rest[i * 3 + 1] = v.y; rest[i * 3 + 2] = v.z
    }
    g.setAttribute('aSkinRest', new THREE.BufferAttribute(rest, 3))
    ponerZonaSkin(o)
  })
}

// De qué color va cada hueso en la Cyborg Mecha (skinShaders.js): el cráneo, las costillas, la pelvis, el húmero y el
// fémur del color base; la quijada, el cuello y la columna, las clavículas, el antebrazo, la mano, la tibia y el pie
// del secundario. Como atributo `aSkinZona` (x: cuánto pesan los huesos del secundario, y: cuánto el del cráneo); el
// shader corta en 0.5, así el cambio de color cae en la articulación y no a saltos de triángulo.
const HUESOS_SECUNDARIO = /^(c_lips|neckx|spine_0[12]x|shoulder|forearm_|hand|thumb|index|middle|ring|pinky|leg_|foot|toes)/
const HUESOS_CRANEO = /^(headx|spline_|c_eye)/
function ponerZonaSkin(o) {
  const g = o.geometry
  if (g.attributes.aSkinZona || !g.attributes.skinIndex || !g.attributes.skinWeight) return
  const nombres = o.skeleton.bones.map((b) => b.name)
  const sec = nombres.map((n) => HUESOS_SECUNDARIO.test(n))
  const cra = nombres.map((n) => HUESOS_CRANEO.test(n))
  const si = g.attributes.skinIndex, sw = g.attributes.skinWeight
  const n = si.count
  const zona = new Float32Array(n * 2)
  for (let i = 0; i < n; i++) {
    let s = 0, c = 0
    for (let k = 0; k < 4; k++) {
      const w = sw.getComponent(i, k), b = si.getComponent(i, k)
      if (sec[b]) s += w
      else if (cra[b]) c += w
    }
    zona[i * 2] = s
    zona[i * 2 + 1] = c
  }
  g.setAttribute('aSkinZona', new THREE.BufferAttribute(zona, 2))
}
