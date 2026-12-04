// Skins animadas por SHADER para el personaje (Skulley).
//
// En vez de un GLB nuevo por skin (como la dorada), inyectamos un bloque
// procedural en el fragment shader que MODULA el albedo (`diffuseColor.rgb`)
// ANTES de la iluminación. Como el banding toon (toonBanding.js) cuantiza por
// luminancia y reescala el RGB conservando el tono, un albedo que cambia en el
// tiempo FLUYE a través del cel-shading sin romperlo (DESIGN.md §7.8 regla 5).
//
// Se compone con applyToonBanding encadenando onBeforeCompile (mismo patrón).
// Un solo programa contiene los 3 modos (oil/hologram/void) gateados por el
// uniform `uSkinMode` → cambiar de skin = escribir un uniform, SIN recompilar.
//
// El tiempo (`uSkinTime`) lo avanza un único rAF de módulo → funciona para los
// dos canvas (escena + retrato) con un solo reloj. Solo corre cuando hay un skin
// shader activo (currentMode > 0).

import { paletaInferno, linealDeHex } from './paletaFuego.js'
import { estiloCyborg, COLORES_MECHA } from './paletaCyborg.js'
import { RUNE_ATLAS } from './runeAlphabet.js'

// Las bandas del fuego de Inferno (paletaFuego.js), en lineal: un solo juego de
// uniforms compartido por todos los materiales, así cambiar de llamas rojas a
// azules es escribir doce números, sin recompilar.
const FUEGO_UNIFORMS = {
  uFuegoHondo: { value: [0, 0, 0] },
  uFuegoMedio: { value: [0, 0, 0] },
  uFuegoClaro: { value: [0, 0, 0] },
  uFuegoCentro: { value: [0, 0, 0] },
}
export function ponPaletaInferno(paleta) {
  const llaves = ['uFuegoHondo', 'uFuegoMedio', 'uFuegoClaro', 'uFuegoCentro']
  paleta.forEach((hex, i) => {
    const v = linealDeHex(hex)
    const u = FUEGO_UNIFORMS[llaves[i]].value
    u[0] = v[0]; u[1] = v[1]; u[2] = v[2]
  })
}
ponPaletaInferno(paletaInferno())

// La variante de la Cyborg (paletaCyborg.js): Rusted (0) o Mecha (1) con sus tres colores, en lineal, y el atlas de
// las runas que pinta en el cráneo (lo pone ponerCyborg, que ya trae three: este módulo va en el chunk de entrada).
// Uniforms compartidos por todos los materiales: cambiar de variante o de color no compila nada.
const CYBORG_UNIFORMS = {
  uCyborgVar: { value: 0 },
  uCyborgBase: { value: [0, 0, 0] },
  uCyborgSec: { value: [0, 0, 0] },
  uCyborgRunas: { value: [0, 0, 0] },
  uRuneAtlas: { value: null },
}
// el Skulley Cyborg de la tienda (`modoFijo`) enseña siempre la Rusted, aunque quien visita traiga la Mecha
const CYBORG_FIJO = { ...CYBORG_UNIFORMS, uCyborgVar: { value: 0 } }
export function ponEstiloCyborg(estilo) {
  CYBORG_UNIFORMS.uCyborgVar.value = estilo?.variante === 'mecha' ? 1 : 0
  for (const [u, k] of [['uCyborgBase', 'base'], ['uCyborgSec', 'sec'], ['uCyborgRunas', 'runas']]) {
    const v = linealDeHex(estilo?.[k] || COLORES_MECHA[k])
    const d = CYBORG_UNIFORMS[u].value
    d[0] = v[0]; d[1] = v[1]; d[2] = v[2]
  }
}
ponEstiloCyborg(estiloCyborg())
/** Uniforms propios de la variante para un visor de la tienda (`applyCharacterSkinShader(m, { modoFijo: 9, cyborg })`):
 *  los colores de fábrica de la Mecha, no los de quien visita, y la variante que el visor cambie con
 *  `uCyborgVar.value` (1 Mecha, 0 Rusted). El atlas es el mismo. */
export function estiloCyborgFijo(variante = 'mecha') {
  const u = (hex) => ({ value: linealDeHex(hex) })
  return {
    uCyborgVar: { value: variante === 'mecha' ? 1 : 0 },
    uCyborgBase: u(COLORES_MECHA.base),
    uCyborgSec: u(COLORES_MECHA.sec),
    uCyborgRunas: u(COLORES_MECHA.runas),
    uRuneAtlas: CYBORG_UNIFORMS.uRuneAtlas,
  }
}
/** El atlas de las runas (runeAtlas.js, getRuneAtlas) para las que la Mecha pinta en el cráneo. */
export function ponAtlasRunasSkin(textura) {
  CYBORG_UNIFORMS.uRuneAtlas.value = textura || null
}
const fx = (n) => n.toFixed(1)

// Declaraciones + helpers (van antes de main en el fragment).
const GLSL_FRAG_HEAD = `
varying vec3 vSkinObjPos;
varying vec3 vSkinCharPos;
varying vec3 vSkinRest; // reposo en el espacio del cuerpo (cm), si la malla trae aSkinRest; si no, 0
varying vec2 vSkinZona; // de qué color va cada hueso en la Cyborg Mecha (x: secundario, y: cráneo; ponerReposoSkin)
uniform float uCyborgVar;
uniform vec3 uCyborgBase;
uniform vec3 uCyborgSec;
uniform vec3 uCyborgRunas;
uniform sampler2D uRuneAtlas;
// la distancia con signo a la runa cell (A = 0 … Z = 25) en su caja de 4 × 6 con la Y hacia abajo, en unidades de
// la runa (runeAtlas.js, RUNE_ATLAS_GLSL)
float skinRuneDist(float cell, vec2 g) {
  vec2 local = clamp((g + ${fx(RUNE_ATLAS.pad)}) / vec2(${fx(RUNE_ATLAS.cellW)}, ${fx(RUNE_ATLAS.cellH)}), 0.0, 1.0);
  float c = floor(cell + 0.5);
  vec2 slot = vec2(mod(c, ${fx(RUNE_ATLAS.cols)}), floor(c / ${fx(RUNE_ATLAS.cols)}));
  float v = texture2D(uRuneAtlas, (slot + local) / vec2(${fx(RUNE_ATLAS.cols)}, ${fx(RUNE_ATLAS.rows)})).r;
  return (0.5 - v) * ${fx(2 * RUNE_ATLAS.range)};
}
// las palabras que la Mecha pinta en el cráneo, en celdas del atlas: SKULLEY (con la ligadura LL, como se escribe en
// el sitio) y RAD
const float CYB_SKULLEY[6] = float[6](18.0, 10.0, 20.0, ${fx(RUNE_ATLAS.ll)}, 4.0, 24.0);
const float CYB_RAD[3] = float[3](17.0, 0.0, 3.0);
uniform float uSkinTime;
uniform float uSkinMode;
uniform float uSkinAmount;
uniform float uInPortrait; // 1 = retrato, 0 = escena (compensación de bloom/ACES)
uniform float uIsHair;     // 1 = material "Hair" (slime usa paleta morada en el pelo)
vec3 skinIriPal(float t){ return 0.5 + 0.5*cos(6.28318*(t + vec3(0.0, 0.33, 0.67))); }
float skinHash31(vec3 p){ p = fract(p*0.3183099 + vec3(0.1,0.2,0.3)); p *= 17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
vec3 skinHash33(vec3 p){
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.xxy + p.yxx) * p.zyx);
}
uniform vec3 uFuegoHondo;
uniform vec3 uFuegoMedio;
uniform vec3 uFuegoClaro;
uniform vec3 uFuegoCentro;
// Value noise 3D trilinear (mottling orgánico del gel slime).
float skinVN(vec3 p){
  vec3 i = floor(p); vec3 f = fract(p); f = f*f*(3.0-2.0*f);
  float a = skinHash31(i+vec3(0.,0.,0.)), b = skinHash31(i+vec3(1.,0.,0.));
  float c = skinHash31(i+vec3(0.,1.,0.)), d = skinHash31(i+vec3(1.,1.,0.));
  float e = skinHash31(i+vec3(0.,0.,1.)), g = skinHash31(i+vec3(1.,0.,1.));
  float h = skinHash31(i+vec3(0.,1.,1.)), k = skinHash31(i+vec3(1.,1.,1.));
  return mix(mix(mix(a,b,f.x), mix(c,d,f.x), f.y), mix(mix(e,g,f.x), mix(h,k,f.x), f.y), f.z);
}
// Glow procedural (inferno/slime/poltergeist): color block → emissive block.
vec3 _skinEmissive = vec3(0.0);
// Rugosidad que pide la skin por pixel (cyborg: el metal brilla y el óxido no); la usa metalnessmap_fragment.
float _skinRough = 0.5;
// Altura del relieve de la skin, en unidades de la vista (cyborg: óxido, picaduras, raspones); desvía la normal
// después de normal_fragment_maps, así el banding toon pinta el relieve en bandas duras.
float _skinAlt = 0.0;
// Sparkle de 4 picos AFILADOS sobre un plano 2D (se usa en triplanar para el oro
// → estrellas limpias en cualquier orientación de la malla, sin deformarse).
// Una por celda, sparsas, con centro jittered cerca del centro de celda (la
// estrella no cruza bordes) y titileo de fase random.
float skinSparkle(vec2 uv, float time){
  vec2 cell = floor(uv);
  vec3 r = skinHash33(vec3(cell, 11.0));
  if (r.z < 0.74) return 0.0;                       // sparsos (~26% de celdas)
  vec2 ctr = vec2(0.5) + (r.xy - 0.5) * 0.5;        // jitter suave (no toca bordes)
  vec2 d = abs(fract(uv) - ctr) / 0.34;             // 0.34 = largo del rayo (chico)
  float tw = pow(0.5 + 0.5*sin(time*3.0 + r.z*6.2832), 3.0);
  float rayH = max(0.0, 1.0 - (d.x + d.y*7.0));     // rayo horizontal afilado
  float rayV = max(0.0, 1.0 - (d.y + d.x*7.0));     // rayo vertical afilado
  return (rayH + rayV) * tw;
}
`

// Bloque que reescribe diffuseColor.rgb según el modo. _fres = thin-film por
// ángulo de vista; vSkinObjPos = posición local (rest pose) → el patrón "vive"
// sobre la superficie y fluye con el tiempo siguiendo al esqueleto/pelo.
const GLSL_FRAG_BLOCK = `
if (uSkinMode > 0.5) {
  vec3 _sN = normalize(vNormal);
  vec3 _sV = normalize(vViewPosition);
  float _fres = 1.0 - max(dot(_sN, _sV), 0.0);
  vec3 _p = vSkinObjPos;
  vec3 _skinCol = diffuseColor.rgb;
  if (uSkinMode < 1.5) {
    // OIL SLICK — aceite iridiscente que se desplaza sobre la superficie.
    float _flow = sin(_p.y*7.0 + uSkinTime*1.1)*0.5
                + sin(_p.x*5.0 - uSkinTime*0.8)*0.3
                + sin((_p.x+_p.y+_p.z)*4.0 + uSkinTime*0.6)*0.2;
    float _t = _fres*0.75 + _flow*0.22 + uSkinTime*0.03;
    _skinCol = skinIriPal(_t);
  } else if (uSkinMode < 2.5) {
    // HOLOGRAM — iridiscente cian con scanlines y flicker (lenguaje CRT).
    float _scan = 0.55 + 0.45*sin(_p.y*130.0 - uSkinTime*7.0);
    vec3 _holo = skinIriPal(_fres*0.4 + 0.55 + uSkinTime*0.04);
    _skinCol = _holo * (0.55 + 0.45*_scan) + _fres*0.3;
  } else if (uSkinMode < 3.5) {
    // VOID — negro profundo con estrellas que se desplazan (cosmos interior).
    vec3 _cell = floor(_p*42.0 + vec3(0.0, uSkinTime*0.6, uSkinTime*0.15));
    float _star = step(0.987, skinHash31(_cell));
    float _twk = 0.6 + 0.4*sin(uSkinTime*3.0 + skinHash31(_cell)*30.0);
    _skinCol = vec3(0.015,0.0,0.04) + _star*_twk*vec3(0.7,0.85,1.0);
    _skinCol += skinIriPal(_fres*1.2 + uSkinTime*0.02)*0.12*_fres;
  } else if (uSkinMode < 4.5) {
    // INFERNO — Skulley hecho del fuego de la mano (Oscar, 2026-11-16; reemplazó a
    // la lava de roca, que con su textura "realista" chocaba con el toon): las
    // mismas cuatro bandas duras de la llama, sin texturas. La densidad es lo que
    // da de frente (el centro de cada pieza arde más y la orilla es la banda
    // honda, como la orilla de la llama), movida por un ruido que sube por el
    // cuerpo ya posado (vSkinCharPos, el mismo espacio en las 27 piezas: por pieza
    // se cortaría en las uniones) y que además evoluciona, para que se lea como
    // lenguas y no como banda transportadora. Todo va a la emisión: al fuego no lo
    // alumbra nadie, y la tinta y el contorno le dan la forma.
    vec3 _vV = isOrthographic ? vec3(0.0, 0.0, 1.0) : _sV;
    float _ndv = max(dot(_sN, _vV), 0.0);
    vec3 _q = vSkinCharPos * 0.02;
    float _t = uSkinTime;
    float _n = skinVN(vec3(_q.x*1.2, _q.y*0.9 - _t*1.4, _q.z*1.2 + _t*0.35)) * 0.6
             + skinVN(vec3(_q.x*2.6 + 4.1, _q.y*2.0 - _t*2.9, _q.z*2.6)) * 0.3
             + skinVN(vec3(_q.x*5.2, _q.y*4.4 - _t*5.5, _q.z*5.2 + 1.7)) * 0.1;
    float _k = _ndv * 1.1 + (_n - 0.5) * 1.4;
    // El mohawk, como carbón al rojo (honda con vetas medias): las llamas que
    // salen de sus picos son del mismo fuego y, del mismo brillo, se perdían en él.
    if (uIsHair > 0.5) _k -= 0.5;
    vec3 _fuego = _k > 1.32 ? uFuegoCentro : (_k > 1.0 ? uFuegoClaro : (_k > 0.58 ? uFuegoMedio : uFuegoHondo));
    _skinCol = _fuego * 0.15;
    _skinEmissive = _fuego * 0.8;
  } else if (uSkinMode < 5.5) {
    // GREEN SLIME — gel verde translúcido glossy. Fresnel: centro blanco-hueso
    // (se ve "a través" del gel), bordes verde saturado + rim neón. Mottling
    // animado = superficie de gel viva. El rim/glow va al emissive (bloom neón).
    // Movimiento VIVO: domain warp (ruido que deforma al ruido en el tiempo) →
    // el gel "hierve"/se retuerce orgánicamente en vez de solo desplazarse.
    vec2 _w = vec2(
      skinVN(_p*1.7 + vec3(uSkinTime*0.5, 0.0, 0.0)),
      skinVN(_p*1.7 + vec3(0.0, uSkinTime*0.45, 9.0))
    ) - 0.5;
    vec3 _flow = vec3(_w * 1.5, 0.0);
    float _mott = skinVN((_p + _flow)*5.0 + vec3(0.0, uSkinTime*0.4, 0.0));
    // Paleta de gel SATURADA. Cuerpo = verde; pelo (uIsHair) = morado. Highlight
    // donde la luz "pasa" por el gel; rim neón en los bordes; glow al emissive.
    vec3 _base, _hi, _rimC, _emC;
    if (uIsHair > 0.5) {
      _base = vec3(0.42, 0.03, 0.80);   // morado saturado
      _hi   = vec3(0.82, 0.40, 1.0);    // highlight lavanda
      _rimC = vec3(0.70, 0.15, 1.0);    // rim magenta
      _emC  = vec3(0.40, 0.06, 0.70);   // glow morado
    } else {
      _base = vec3(0.05, 0.82, 0.03);   // verde slime saturado
      _hi   = vec3(0.55, 1.0, 0.28);    // highlight lima
      _rimC = vec3(0.30, 1.0, 0.15);    // rim neón verde
      _emC  = vec3(0.14, 0.72, 0.08);   // glow verde
    }
    float _lightZone = clamp(_mott*0.65 + (1.0 - _fres)*0.35, 0.0, 1.0);
    vec3 _col = mix(_base, _hi, _lightZone*0.6);
    // Detalle gooey: manchas OSCURAS (profundidad interna del gel) con un ruido
    // más grande → el efecto slime se lee mucho mejor.
    float _blob = skinVN((_p + _flow*1.4)*3.2 + vec3(0.0, uSkinTime*0.22, 5.0));
    float _dark = smoothstep(0.58, 0.16, _blob);
    _col = mix(_col, _base * 0.28, _dark * 0.7);
    // BURBUJAS: spots brillantes que SUBEN y aparecen/explotan (pop) → gel vivo.
    float _bub = skinVN((_p + _flow*0.6)*7.0 + vec3(0.0, -uSkinTime*0.7, 20.0));
    float _bubMask = smoothstep(0.70, 0.93, _bub) * (0.45 + 0.55*sin(uSkinTime*3.2 + _bub*40.0));
    _col += _hi * max(_bubMask, 0.0) * 1.2;
    float _rim = pow(_fres, 2.5);
    _col += _rimC * _rim * 0.9;                       // rim neón
    // Escena LINEAR (como el retrato) → compensación mínima (solo gap de bloom).
    float _emK = 1.0;
    if (uInPortrait < 0.5) {
      float _lum = dot(_col, vec3(0.299, 0.587, 0.114));
      _col = mix(vec3(_lum), _col, 1.10);            // saturación leve
      _emK = 1.3;                                     // glow leve
    }
    _skinCol = _col;
    // Glow saturado (R/B o R/G bajos evitan el blanco al florecer con el bloom).
    vec3 _emBase = (uIsHair > 0.5) ? vec3(0.06, 0.01, 0.13) : vec3(0.02, 0.26, 0.015);
    _skinEmissive = (_emBase * (0.5 + 0.5*_mott) + _emC * _rim) * _emK;
  } else if (uSkinMode < 6.5) {
    // GOLD (Legendary) — oro pulido toon sobre el MISMO modelo (sin GLB aparte).
    // Albedo dorado con fresnel (centro cálido, bordes claros) + una banda
    // especular que recorre la superficie (shimmer vivo). No metálico → conserva
    // el cel-shading; el brillo es procedural y florece levemente con el bloom.
    vec3 _gDeep = vec3(0.24, 0.12, 0.015);  // bronce profundo (sombra) → no "vainilla"
    vec3 _gBase = vec3(0.74, 0.48, 0.045);  // oro ámbar saturado rico (cuerpo)
    vec3 _gHi   = vec3(1.0, 0.79, 0.26);    // highlight dorado (NO crema)
    float _shine = pow(0.5 + 0.5*sin(_p.y*7.0 - uSkinTime*1.8 + _fres*5.0), 10.0);
    float _micro = 0.5 + 0.5*sin(_p.x*40.0 + _p.y*40.0 + uSkinTime*0.5);
    // Cuerpo: oscuro en los bordes/sombra → oro saturado al centro/luz.
    vec3 _g = mix(_gDeep, _gBase, smoothstep(0.0, 0.7, 1.0 - _fres));
    // Highlight SOLO en la banda animada del shimmer (+ micro sutil) → el cuerpo
    // se mantiene oro rico/oscuro en vez de lavarse a crema.
    _g = mix(_g, _gHi, clamp(_shine*0.85 + _micro*0.05, 0.0, 1.0));
    // SPARKLES de 4 picos (estrellitas coquetas) que titilan sobre el oro.
    // TRIPLANAR: mezcla el sparkle de los 3 planos según la normal → cada cara
    // usa el plano más alineado y la estrella NO se deforma/estira en superficies
    // anguladas (antes se veían como rectángulos al usar un solo plano).
    vec3 _wn = abs(_sN);
    _wn /= (_wn.x + _wn.y + _wn.z + 1e-4);
    float _spark = skinSparkle(_p.xy * 9.5, uSkinTime) * _wn.z
                 + skinSparkle(_p.yz * 9.5, uSkinTime) * _wn.x
                 + skinSparkle(_p.xz * 9.5, uSkinTime) * _wn.y;
    _g += vec3(1.0, 0.96, 0.78) * _spark * 1.3;
    _skinCol = _g;
    _skinEmissive = _gHi * _shine * 0.32 + vec3(1.0, 0.92, 0.65) * _spark * 0.9;
  } else if (uSkinMode < 7.5) {
    // PIXEL ART — texels cuadrados en espacio objeto (rest pose) + paleta
    // posterizada con dithering checker A RESOLUCIÓN DE TEXEL (no de pantalla:
    // el dither por pixel rompería la ilusión de baja resolución). Usa el color
    // del customizer como base → la skin sigue siendo personalizable; solo se
    // "des-resuelve" a 8-bit. El banding toon la sombrea encima (regla 5 §7.8).
    float _px = 14.0;                                  // texels por unidad de modelo
    vec3 _tex = floor(_p * _px);
    vec3 _tc = (_tex + 0.5) / _px;                     // centro del texel (sampling estable)
    float _dith = mod(_tex.x + _tex.y + _tex.z, 2.0);  // checker por texel (0/1)
    // Posterize del VALOR (brillo), NO de cada canal: separar cada canal
    // convierte los tintes sutiles de la textura (mejillas, huesos pintados) en
    // manchas de color. Escalonando solo el brillo y conservando el hue, los
    // píxeles pasan de luz a sombra limpiamente sin inventar color.
    vec3 _base = diffuseColor.rgb;
    float _val = max(max(_base.r, _base.g), _base.b);
    vec3 _hue = _base / max(_val, 1e-3);               // color unitario estable (hue+sat)
    // Glint diagonal pixelado DURO (banda con borde dithereado) — titileo retro.
    float _band = pow(0.5 + 0.5*sin((_tc.x + _tc.y)*5.0 - uSkinTime*1.6), 18.0);
    _val += 0.28 * step(0.60 - _dith * 0.25, _band);
    // Escalona el brillo a N niveles con dither ordenado por texel (medio nivel
    // alternado en checker → transición pixelada, no bandas planas gigantes).
    float _lv = 4.0;
    _val = floor(clamp(_val, 0.0, 1.0) * _lv + _dith * 0.5) / _lv;
    _skinCol = clamp(_hue * _val, 0.0, 1.0);
  } else if (uSkinMode < 8.5) {
    // POLTERGEIST — fantasma verdoso (referencia de Oscar: un espectro aguamarina).
    // Monocromo verde y limpio: el banding toon hace la sombra honda y la luz
    // menta. Baja un poco hacia los pies, como fantasma (poco: negros no,
    // Oscar), y lleva un fresnel verde claro en todo el contorno que cada
    // tanto se suelta hacia adentro: un aro de luz suave que va del contorno
    // al centro. La altura sale del cuerpo ya posado (vSkinCharPos), que es la
    // misma en las 27 piezas: lo que va por pieza (ruido, flamas) se cortaba
    // en cada unión y se veía roto (Oscar).
    float _t = uSkinTime;
    // Con cámara ortográfica (preloader, teléfono) la vista es el eje Z; con
    // vViewPosition el borde salía según la posición en pantalla.
    vec3 _vV = isOrthographic ? vec3(0.0, 0.0, 1.0) : _sV;
    float _ndv = max(dot(_sN, _vV), 0.0);
    float _fr = 1.0 - _ndv;
    float _h = vSkinCharPos.y;                    // cm del GLB: ~0 pies, ~186 punta del pelo
    float _alto = smoothstep(0.0, 130.0, _h);
    // Pulso cada 4.5 s, del contorno al centro. Avanza en radio de pantalla
    // (0 al centro, 1 en la orilla; en una esfera es lineal), no en fresnel,
    // que en la orilla corría y en el centro se arrastraba.
    // Filo duro, como el resto del cel-shading (Oscar: suave no se veía toon).
    float _rad = sqrt(max(1.0 - _ndv*_ndv, 0.0));
    float _cyc = fract(_t / 4.5);
    float _aro = 1.0 - smoothstep(0.06, 0.08, abs(_rad - mix(1.1, -0.1, _cyc)));
    float _pulso = _aro * smoothstep(0.0, 0.1, _cyc) * (1.0 - smoothstep(0.85, 1.0, _cyc));
    vec3 _hondo, _base, _rimC;
    if (uIsHair > 0.5) {
      _hondo = vec3(0.003, 0.05, 0.045);
      _base  = vec3(0.03, 0.27, 0.22);
      _rimC  = vec3(0.45, 1.0, 0.80);
    } else {
      _hondo = vec3(0.009, 0.085, 0.05);
      _base  = vec3(0.018, 0.16, 0.095);
      _rimC  = vec3(0.45, 1.0, 0.60);
    }
    vec3 _col = mix(_hondo, _base, _alto);
    // Degradado leve de verde claro de la orilla al centro, siempre: es lo que
    // lo hace ver translúcido, de espectro; sin él parecía jade (Oscar).
    float _grad = smoothstep(0.15, 1.0, _rad);
    _col = mix(_col, _rimC*0.5, _grad*0.45);
    float _rimF = smoothstep(0.50, 0.54, _fr);
    _col = mix(_col, _rimC*0.55, _rimF*0.6);
    _col = mix(_col, _rimC*0.5, _pulso*0.5);
    float _emK = (uInPortrait < 0.5) ? 1.3 : 1.0;
    _skinCol = _col;
    _skinEmissive = (_rimC * _grad * 0.22 + _rimC * _rimF * 0.55 + _rimC * _pulso * 0.3) * _emK;
  } else {
    // CYBORG — Skulley de metal (Oscar, 2026-12-02: "tipo robot, inspirado en Terminator: plateado, un poco
    // oxidado de algunas partes"; luego: "metal toon, un poco azul grisáceo; el óxido más ruidoso o granular y con
    // relieve sin perder el efecto toon; algunos raspones con profundidad; la mitad de la cara del lado del ojo robot
    // oxidada"). El metal es un cromo de caricatura azul grisáceo: lo que refleja en bandas duras (la dirección
    // reflejada en la vista: arriba el cielo claro, una línea de brillo, una franja oscura de horizonte y abajo el
    // suelo medio), y el banding toon lo sombrea encima. El óxido son manchas de filo roto con grano en tres tamaños,
    // picaduras y granitos que se levantan, una orilla naranja que escurre en chorreados y motas sueltas; del lado
    // del ojo robot (su izquierda, +x) hace una mancha grande de orilla rota. Los raspones son cortes cortos (donde
    // un plano al azar corta la superficie), con el surco oscuro, el labio claro y, sobre el óxido, el metal a la
    // vista. El relieve es una altura (_skinAlt) que desvía la normal antes de la luz (ver normal_fragment_maps),
    // así el banding lo pinta en bandas duras y no se pierde el toon. Todo se lee en la posición de REPOSO de cada
    // vértice en el espacio del cuerpo (vSkinRest, el mismo en las 27 piezas y en las del prop de la skin): con la
    // del cuerpo ya posado resbalaba al moverse (Oscar: "se mueve"). Lo fino se apaga cuando un pixel ya mide más
    // que él (fwidth), si no tiembla de lejos. El brillo duro cae en el metal y en los raspones, no en el óxido.
    vec3 _vV = isOrthographic ? vec3(0.0, 0.0, 1.0) : _sV;
    // sin aSkinRest (las piezas del desarme, sin skinning), cada pieza con su propia posición
    vec3 _q = dot(vSkinRest, vSkinRest) > 1.0 ? vSkinRest
            : ((vSkinCharPos.y == 100.0 && vSkinCharPos.x == 0.0) ? vSkinObjPos * 40.0 : vSkinCharPos);
    float _cmPx = max(length(fwidth(_q)), 1e-4);
    if (uCyborgVar > 0.5) {
    // MECHA (Oscar, 2026-12-02, con sus referencias de robots de caricatura: "algunos huesos de un color, otros de
    // otro, como si tuviéramos el color base y uno secundario, y que tenga runas pintadas en el cráneo"): plástico
    // brillante liso, el color de cada hueso por vSkinZona (los pesos de su hueso, así el cambio cae en la
    // articulación), runas pintadas y una junta grabada alrededor de la coronilla. Sin óxido ni raspones. Las runas
    // salen del mismo atlas de las del sitio, en dos lugares que no tapan los picos, el ojo robot ni los tubos:
    // SKULLEY en una banda que rodea la nuca y RAD en columna en la sien derecha, las dos de frente a quien ve.
    float _esSec = step(0.5, vSkinZona.x);
    float _esCraneo = step(0.5, vSkinZona.y) * (1.0 - _esSec);
    vec3 _col = mix(uCyborgBase, uCyborgSec, _esSec);
    vec2 _dc = _q.xz - vec2(0.0, 2.0);
    // la banda: el ángulo desde la nuca, positivo hacia su derecha (de espaldas, la derecha de quien ve); seis cajas
    // de 4.8 × 7.2 cm (1.2 cm por unidad) con avance de 4.9 unidades
    float _sB = 1.2;
    float _gxB = atan(-_dc.x, -_dc.y) * 22.0 / _sB + 14.25;
    float _gyB = (155.0 - _q.y) / _sB;
    float _slB = clamp(floor(_gxB / 4.9), 0.0, 5.0);
    float _dB = skinRuneDist(CYB_SKULLEY[int(_slB)], vec2(_gxB - _slB * 4.9, _gyB));
    // la columna: el ángulo desde su derecha (-x, un poco hacia atrás), positivo hacia el frente; cajas de
    // 4.6 × 6.9 cm (1.15 cm por unidad) una arriba de otra
    float _sC = 1.15;
    float _gxC = (atan(_dc.x, _dc.y) + 1.75) * 22.0 / _sC + 2.0;
    float _gyC = (163.5 - _q.y) / _sC;
    float _slC = clamp(floor(_gyC / 6.9), 0.0, 2.0);
    float _dC = skinRuneDist(CYB_RAD[int(_slC)], vec2(_gxC, _gyC - _slC * 6.9));
    // pintadas un poco más gruesas que la fuente, con la orilla de un pixel
    float _aaB = 0.75 * _cmPx / _sB, _aaC = 0.75 * _cmPx / _sC;
    float _run = max(1.0 - smoothstep(-_aaB, _aaB, _dB - 0.14), 1.0 - smoothstep(-_aaC, _aaC, _dC - 0.14)) * _esCraneo;
    // la junta de la coronilla: un surco de ~6 mm que se apaga de lejos
    float _yS = abs(_q.y - 166.0);
    float _seam = (1.0 - smoothstep(0.3 - _cmPx * 0.7, 0.3 + _cmPx * 0.7, _yS)) * _esCraneo
                * (1.0 - smoothstep(0.6, 1.4, _cmPx * 1.6));
    _col = mix(_col, uCyborgRunas, _run);
    // el brillo del plástico: una banda clara donde la superficie refleja el cielo (como el cromo de la Rusted, pero
    // del color de la pieza), en bandas duras
    float _ryM = reflect(-_vV, _sN).y;
    _col = mix(_col, min(_col * 0.45 + vec3(0.62), vec3(1.0)), step(0.62, _ryM) * 0.75);
    _skinCol = mix(_col, _col * 0.25, _seam);
    _skinRough = mix(0.26, 0.42, _run);
    _skinAlt = -_seam * 0.14 * length(fwidth(vViewPosition)) / _cmPx;
    } else {
    float _lod1 = 1.0 - smoothstep(0.6, 1.4, _cmPx * 0.9);   // grano de ~1 cm
    float _lod2 = 1.0 - smoothstep(0.6, 1.4, _cmPx * 2.3);   // de ~4 mm
    float _lod3 = 1.0 - smoothstep(0.6, 1.4, _cmPx * 5.0);   // de ~2 mm
    float _lodR = 1.0 - smoothstep(0.22, 0.55, _cmPx);         // los raspones (de 1 a 2 mm de ancho)

    // el metal: cromo de caricatura azul grisáceo
    float _ry = reflect(-_vV, _sN).y;
    vec3 _met = _ry > 0.5 ? vec3(0.70, 0.78, 0.88)
              : (_ry > 0.18 ? vec3(0.40, 0.47, 0.57)
              : (_ry > 0.12 ? vec3(0.86, 0.91, 0.97)
              : (_ry > -0.16 ? vec3(0.11, 0.14, 0.21) : vec3(0.27, 0.32, 0.40))));

    // el óxido: manchas, más la media cabeza del lado del ojo robot
    float _mancha = skinVN(_q * 0.11) * 0.6 + skinVN(_q * 0.27 + 3.7) * 0.25 + skinVN(_q * 0.62 + 9.1) * 0.15;
    float _g1 = skinVN(_q * 0.9 + 5.3) - 0.5;
    float _g2 = skinVN(_q * 2.3 + 11.0) - 0.5;
    float _g3 = skinVN(_q * 5.5 + 17.0) - 0.5;
    // una mancha grande alrededor del ojo robot (su izquierda: el centro del ojo en reposo, de cyborg.py OJO_C), de
    // orilla rota (Oscar: "no quiero el 100 % de la mitad cubierto… que en la parte del ojo haya una mancha grande")
    float _dOjo = length((_q - vec3(8.4, 146.0, 17.6)) * vec3(1.0, 0.85, 1.0))
                + (skinVN(_q * 0.33 + 61.0) - 0.5) * 6.0 + _g1 * 1.6;
    // (el centro es el del globo, metido en el cráneo: la piel de la cuenca queda a ~7 cm; la mancha llega a ~14)
    float _media = 1.0 - smoothstep(12.5, 15.5, _dOjo);
    float _ox = _mancha + (1.0 - smoothstep(20.0, 150.0, _q.y)) * 0.03 + _media * 0.45
              + _g1 * 0.12 * _lod1 + _g2 * 0.08 * _lod2 + _g3 * 0.05 * _lod3;
    // (con el grano más fuerte el umbral sube, para que cubra lo mismo que antes: "oxidado de algunas partes")
    float _oxido = step(0.705, _ox);
    // la orilla naranja, y chorreados que escurren hacia abajo junto a las manchas
    float _chorro = skinVN(vec3(_q.x * 0.7, _q.y * 0.045, _q.z * 0.7) + 21.0) + _g1 * 0.08 * _lod1;
    float _orilla = max(step(0.68, _ox) - _oxido, step(0.73, _chorro) * step(0.6, max(_mancha, _media * 0.9)) * (1.0 - _oxido));
    float _motas = step(0.84, skinVN(_q * 1.3 + 31.0)) * step(0.58, max(_mancha, _media)) * (1.0 - _oxido) * _lod1;
    // adentro: café hondo, café, naranja y ocre con grano en tres tamaños; picaduras hondas y granitos que se levantan
    float _t = skinVN(_q * 0.45 + 13.0) + _g1 * 0.6 * _lod1 + _g2 * 0.55 * _lod2 + _g3 * 0.45 * _lod3;
    vec3 _cafe = _t < 0.36 ? vec3(0.17, 0.06, 0.022)
               : (_t < 0.52 ? vec3(0.33, 0.12, 0.035)
               : (_t < 0.68 ? vec3(0.55, 0.23, 0.06) : vec3(0.70, 0.40, 0.13)));
    float _pica = step(0.8, skinVN(_q * 1.7 + 41.0)) * _lod1;
    float _granito = step(0.8, skinVN(_q * 4.2 + 71.0)) * _lod2 * (1.0 - _pica);
    _cafe = mix(_cafe, vec3(0.08, 0.03, 0.013), _pica);
    _cafe = mix(_cafe, vec3(0.80, 0.50, 0.19), _granito);

    // los raspones: segmentos cortos dibujados sobre la superficie, en la proyección que mejor la ve (la normal de
    // reposo sale de las derivadas de la posición); uno de cada dos cuadros de dos rejillas, sin salirse del suyo
    vec3 _nR = abs(normalize(cross(dFdx(_q), dFdy(_q)) + 1e-6));
    vec2 _pl = _nR.x > _nR.y && _nR.x > _nR.z ? _q.zy : (_nR.y > _nR.z ? _q.xz : _q.xy);
    float _eje = _nR.x > _nR.y && _nR.x > _nR.z ? 0.0 : (_nR.y > _nR.z ? 1.0 : 2.0);
    float _ras = 0.0, _rasLabio = 0.0;
    for (int k = 0; k < 2; k++) {
      float _cel = k == 0 ? 9.0 : 14.0;
      vec2 _ci = floor(_pl / _cel + float(k) * 0.41);
      vec3 _rr = skinHash33(vec3(_ci, _eje * 13.0 + float(k) * 29.0 + 83.0));
      if (_rr.z < 0.45) {
        vec2 _c = (_ci - float(k) * 0.41 + 0.32 + 0.36 * _rr.xy) * _cel;
        float _ang = skinHash31(vec3(_ci, _eje + float(k) * 3.0 + 191.0)) * 3.14159;
        vec2 _d = vec2(cos(_ang), sin(_ang));
        float _largo = mix(0.17, 0.28, _rr.y) * _cel;
        vec2 _dp = _pl - _c;
        float _s = clamp(dot(_dp, _d), -_largo, _largo);
        float _dist = length(_dp - _d * _s);
        // se afila hacia las puntas
        float _ancho = mix(0.11, 0.24, _rr.x) * (1.0 - smoothstep(0.45, 1.0, abs(_s) / _largo) * 0.85);
        float _u = _dist / max(_ancho, 1e-4);
        _ras = max(_ras, 1.0 - smoothstep(0.6, 1.0, _u));
        _rasLabio = max(_rasLabio, smoothstep(0.85, 1.1, _u) * (1.0 - smoothstep(1.1, 1.7, _u)));
      }
    }
    _ras *= _lodR;
    _rasLabio *= _lodR * (1.0 - _oxido);

    vec3 _metal = mix(_met, min(_met * 1.3 + 0.08, vec3(1.0)), _rasLabio * 0.8);
    vec3 _col = mix(mix(_metal, vec3(0.62, 0.26, 0.065), max(_orilla, _motas)), _cafe, _oxido);
    // el surco: oscuro en el metal; en el óxido, el metal a la vista (claro)
    vec3 _surco = mix(_met * 0.45, min(_met * 1.2 + 0.1, vec3(1.0)), _oxido);
    _skinCol = mix(_col, _surco, _ras);
    _skinRough = mix(mix(0.32, 1.0, max(max(_oxido, _orilla), _motas)), 0.3, _ras);

    // el relieve (cm): el óxido se levanta con su grano, la orilla se descarapela, las picaduras y los raspones se
    // hunden. A unidades de la vista con lo que mide un cm ahí (fwidth de la posición contra fwidth del reposo).
    float _oxS = smoothstep(0.685, 0.725, _ox);
    float _altCm = _oxS * (0.08 + (_g1 * 0.09 * _lod1 + _g2 * 0.08 * _lod2 + _g3 * 0.06 * _lod3) - _pica * 0.1 + _granito * 0.05)
                 + _orilla * 0.035 - _ras * 0.13 + _rasLabio * 0.03;
    _skinAlt = _altCm * length(fwidth(vViewPosition)) / _cmPx;
    }
  }
  diffuseColor.rgb = mix(diffuseColor.rgb, _skinCol, uSkinAmount);
}
`

// ── Estado de módulo ────────────────────────────────────────────────
// Set de objetos `uniforms` de los shaders compilados (escena + retrato).
const liveUniforms = new Set()
// Materiales con variante ligera (`applyCharacterSkinShader(m, { ligera: true })`,
// el rig del teléfono y del preloader): con la skin base se compilan SIN el bloque
// de skins. Con los 8 modos adentro, el programa de Head pesaba 93 KB y tardaba
// 662 ms en compilar en la Iris Xe (rendimiento.md, 2026-11-15), dos veces antes
// de que Skulley saliera; sin el bloque, lo que un material normal. Con la base el
// bloque no hace nada (`uSkinMode` 0 y emisión 0), así que se ve idéntico. Pasar
// de la base a una skin (o al revés) los recompila; `conVarianteDeSkin` deja la
// otra variante compilada antes (el rig lo hace al abrir el personalizador).
// WeakRef: el rig no desecha sus materiales al desmontarse.
const ligeros = new Set()
const cadaLigero = (fn) => ligeros.forEach((r) => {
  const m = r.deref()
  if (m) fn(m)
  else ligeros.delete(r)
})
let currentMode = 0
let currentAmount = 1
let rafId = null
let startMs = 0

// Color del stroke (outline inverted-hull) + ink lines de la skin activa.
// Por default negro; el void lo pone blanco. Se MUTA en sitio (identidad
// estable) para que EdgeInkEffect, que lee su prop `color` cada frame, lo
// recoja sin re-render. El evento notifica a quien necesite update inmediato
// (el outline material en Player/retrato).
export const skinLineColor = [0, 0, 0]
export const SKIN_LINE_COLOR_EVENT = 'character-skin-line-color'

// Colores forzados por la skin activa (ej. void → ojos/orb blancos, no
// editables). null = sin forzar (el usuario manda). Lo leen los effects de
// color de Player/retrato al re-aplicar tras un cambio de skin.
let skinForcedColors = null
export function getSkinForcedColors() { return skinForcedColors }

// Modo del shader de skin activo (0 ninguno, 1 oil, 2 hologram, 3 void, 4 inferno,
// 5 slime, 6 gold, 7 pixel, 8 poltergeist, 9 cyborg). Lo lee LlamaMano para el mohawk en llamas.
export function getCurrentSkinMode() { return currentMode }

function tick() {
  rafId = null
  if (currentMode <= 0 || liveUniforms.size === 0) return
  const t = (now() - startMs) / 1000
  liveUniforms.forEach((u) => { if (u.uSkinTime) u.uSkinTime.value = t })
  rafId = requestAnimationFrame(tick)
}

function now() {
  try { return performance.now() } catch { return Date.now() }
}

function ensureTicker() {
  if (rafId == null && currentMode > 0 && liveUniforms.size > 0) {
    if (!startMs) startMs = now()
    rafId = requestAnimationFrame(tick)
  }
}

// Activa un skin shader globalmente (todos los materiales del personaje).
// mode: 0 = ninguno (base), 1 oil, 2 hologram, 3 void, 4 inferno, 5 slime, 6 gold, 7 pixel, 8 poltergeist, 9 cyborg.
// lineColor: color del outline + ink lines (void = blanco, resto = negro).
// forcedColors: { eyes, orb } forzados por la skin (void) o null.
export function setActiveSkinShader(mode = 0, amount = 1, lineColor = [0, 0, 0], forcedColors = null) {
  const conSkinAntes = currentMode > 0
  currentMode = mode | 0
  currentAmount = amount
  liveUniforms.forEach((u) => {
    if (u.uSkinMode) u.uSkinMode.value = currentMode
    if (u.uSkinAmount) u.uSkinAmount.value = currentAmount
  })
  if (currentMode > 0) ensureTicker()
  if ((currentMode > 0) !== conSkinAntes) cadaLigero((m) => { m.needsUpdate = true })

  // Stroke + ink color (mutación en sitio) y colores forzados.
  skinLineColor[0] = lineColor[0]
  skinLineColor[1] = lineColor[1]
  skinLineColor[2] = lineColor[2]
  skinForcedColors = forcedColors || null
  // Evento de cambio de skin: el outline (Player) toma el lineColor; los effects
  // de color (Player/retrato) re-aplican (incl. los forcedColors). Se dispara
  // siempre — un cambio de skin es poco frecuente y los listeners son baratos.
  try {
    window.dispatchEvent(new CustomEvent(SKIN_LINE_COLOR_EVENT, { detail: { color: [skinLineColor[0], skinLineColor[1], skinLineColor[2]] } }))
  } catch { }
}

// Inyecta el shader de skins en un material (idempotente). Llamar SOLO en los
// materiales que deben recibir skin (Head/Hair) y ANTES de applyToonBanding.
// `ligera`: con la skin base se compila sin el bloque (ver `ligeros`).
// `modoFijo`: el material lleva siempre esa skin, aparte de la activa (el Skulley Cyborg de la tienda, 2026-12-02:
// enseñarla no le cambia la skin a quien visita). No entra a `liveUniforms`: su `uSkinTime` lo avanza quien lo dibuja
// (material.userData.__skinUniforms).
export function applyCharacterSkinShader(material, { ligera = false, modoFijo = 0, cyborg = null } = {}) {
  if (!material || !material.isMaterial) return material
  if (material.userData && material.userData.__skinShaded) return material

  // Se pregunta al armar la llave del programa y otra vez al compilarlo: three
  // llama las dos seguidas, así que siempre coinciden.
  const conBloque = () => {
    if (!ligera || modoFijo) return true
    const forzada = material.userData?.__skinVariante
    return forzada ? forzada === 'lleno' : currentMode > 0
  }
  const prev = material.onBeforeCompile
  material.onBeforeCompile = (shader, renderer) => {
    try { if (typeof prev === 'function') prev(shader, renderer) } catch { }
    if (!conBloque()) return
    shader.uniforms.uSkinTime = { value: 0 }
    shader.uniforms.uSkinMode = { value: modoFijo || currentMode }
    shader.uniforms.uSkinAmount = { value: modoFijo ? 1 : currentAmount }
    // El retrato setea __portraitMaterial antes de aplicar el skin shader. Lo
    // usamos para compensar el bloom débil + ACES de la escena (el slime emite
    // más en escena para que su rim florezca, igual que en el retrato).
    shader.uniforms.uInPortrait = { value: (material.userData && material.userData.__portraitMaterial) ? 1.0 : 0.0 }
    shader.uniforms.uIsHair = { value: (material.name && /^Hair$/i.test(material.name)) ? 1.0 : 0.0 }
    // Las piezas de metal de la skin Cyborg cuelgan de la raíz de la escena y no adentro de los nodos a 0.01:
    // su escala lleva su posición al mismo espacio del cuerpo (accesorios.js, ponerCyborg)
    shader.uniforms.uSkinCharEscala = { value: material.userData?.skinCharEscala || 1.0 }
    // `cyborg`: los uniforms de la variante de un visor de la tienda (estiloCyborgFijo)
    Object.assign(shader.uniforms, FUEGO_UNIFORMS, modoFijo ? (cyborg || CYBORG_FIJO) : CYBORG_UNIFORMS)
    // Vertex: varying de posición local (rest pose) y la del cuerpo ya posado.
    // `position` va normalizada por pieza (GLB cuantizado), pero las 27 mallas
    // cuelgan de la raíz con la misma escala, así que después del skinning
    // `transformed` queda en un solo espacio para todo Skulley (cm del GLB, con
    // los pies en ~0). Las piezas del desarme ya no llevan skinning: van a
    // media altura.
    shader.vertexShader = 'varying vec3 vSkinObjPos;\nvarying vec3 vSkinCharPos;\nvarying vec3 vSkinRest;\nvarying vec2 vSkinZona;\nattribute vec3 aSkinRest;\nattribute vec2 aSkinZona;\nuniform float uSkinCharEscala;\n' + shader.vertexShader
    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\n\tvSkinObjPos = position;\n\tvSkinRest = aSkinRest;\n\tvSkinZona = aSkinZona;'
    )
    shader.vertexShader = shader.vertexShader.replace(
      '#include <skinning_vertex>',
      `#include <skinning_vertex>
      #ifdef USE_SKINNING
        vSkinCharPos = transformed * uSkinCharEscala;
      #else
        vSkinCharPos = vec3(0.0, 100.0, 0.0);
      #endif`
    )
    // Fragment: modula el albedo justo después de resolverlo.
    shader.fragmentShader = GLSL_FRAG_HEAD + shader.fragmentShader
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <color_fragment>',
      '#include <color_fragment>\n' + GLSL_FRAG_BLOCK
    )
    // Metalness por skin: inferno MATE (roughness 1, sin reflejo dorado del HDRI),
    // slime GLOSSY/mojado (roughness baja → highlight húmedo). Ambos metalness 0.
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <metalnessmap_fragment>',
      `#include <metalnessmap_fragment>
      if (uSkinMode > 3.5) {
        metalnessFactor = 0.0;
        if (uSkinMode > 8.5) {
          roughnessFactor = _skinRough; // CYBORG: el metal brilla, el óxido no
        } else if (uSkinMode > 6.5) {
          roughnessFactor = 1.0; // PIXEL y POLTERGEIST: mate total (el especular delataría la superficie lisa)
        } else if (uSkinMode > 5.5) {
          // GOLD: glossy en el RETRATO (lighting controlado → bandas toon nítidas),
          // pero más SATIN en la ESCENA. Con el HDRI fuerte, un gold muy glossy
          // refleja tanto que el especular LAVA las bandas negras del toon; subir
          // la roughness deja que el difuso/banding domine y las bandas vuelvan.
          roughnessFactor = (uInPortrait > 0.5) ? 0.22 : 0.55;
        } else {
          roughnessFactor = (uSkinMode > 4.5) ? 0.18 : 1.0; // slime glossy / inferno mate
        }
      }`
    )
    // Relieve procedural (cyborg): la normal se desvía con la derivada de pantalla de la altura, como un bump map
    // (perturbNormalArb de three) pero sin textura
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <normal_fragment_maps>',
      `#include <normal_fragment_maps>
      if (uSkinMode > 8.5) {
        vec3 _bsx = dFdx(-vViewPosition);
        vec3 _bsy = dFdy(-vViewPosition);
        vec2 _bdh = vec2(dFdx(_skinAlt), dFdy(_skinAlt));
        vec3 _br1 = cross(_bsy, normal);
        vec3 _br2 = cross(normal, _bsx);
        float _bdet = dot(_bsx, _br1) * faceDirection;
        vec3 _bgrad = sign(_bdet) * (_bdh.x * _br1 + _bdh.y * _br2);
        normal = normalize(abs(_bdet) * normal - _bgrad);
      }`
    )
    // Emissive: inferno/slime/poltergeist suman su glow a totalEmissiveRadiance
    // (bloom lo recoge). Otros modos dejan _skinEmissive en 0.
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
      totalEmissiveRadiance += _skinEmissive * (uSkinMode > 4.5 ? 0.85 : 1.0);`
    )
    if (!modoFijo) liveUniforms.add(shader.uniforms)
    material.userData.__skinUniforms = shader.uniforms
    if (!modoFijo) ensureTicker()
  }

  const prevKey = typeof material.customProgramCacheKey === 'function'
    ? material.customProgramCacheKey.bind(material)
    : null
  material.customProgramCacheKey = () => (prevKey ? prevKey() : '') + (conBloque() ? '|skinShader' : '|skinBase')

  material.needsUpdate = true
  if (!material.userData) material.userData = {}
  material.userData.__skinShaded = true
  if (ligera && !modoFijo) ligeros.add(new WeakRef(material))
  return material
}

// Compila la variante de skins que no se está usando sin cambiar la que se ve:
// marca los materiales ligeros con esa variante, corre `compilar` (que debe
// llamar a `gl.compile`, síncrono) y los regresa a la suya. three guarda en cada
// material los programas de las dos variantes, así que al cambiar de skin después
// el programa ya existe y no se compila nada. Devuelve lo que regrese `compilar`.
export function conVarianteDeSkin(lleno, compilar) {
  const cambiados = []
  cadaLigero((m) => {
    if ((currentMode > 0) === lleno) return
    m.userData.__skinVariante = lleno ? 'lleno' : 'base'
    m.needsUpdate = true
    cambiados.push(m)
  })
  try {
    return compilar()
  } finally {
    for (const m of cambiados) {
      delete m.userData.__skinVariante
      m.needsUpdate = true
    }
  }
}

// Nombres de material del GLB que reciben skin (esqueleto/cuerpo + pelo), más el
// metal de las piezas de la skin Cyborg (accesorios.js, ponerCyborg: solo se ven
// con ella) y el plástico de la propuesta del torso Mecha (ponerMecha). Excluye Eyes/Pupils/Emisive para conservar el brillo de ojos y el negro plano.
export function materialTakesSkin(material) {
  return !!(material && material.name && /^(Head|Hair|Cyborg_Metal|Mecha_Base|Mecha_Sec)$/i.test(material.name))
}
