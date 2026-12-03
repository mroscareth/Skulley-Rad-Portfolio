import * as THREE from 'three'

// Contorno de silueta (hull invertido) con el grosor medido en PANTALLA.
//
// Antes cada hull se inflaba una cantidad fija en unidades del mundo: de lejos
// quedaba de menos de un pixel (se rompía y se veía transparente) y de cerca
// engordaba hasta 5 o 6 px (Skulley en Customize, Argus y el drone en los
// diálogos). Ahora el vértice se empuja en el espacio de la vista lo justo para
// que en pantalla mida `grosorContorno(alto)` px de CSS, donde `alto` es lo que
// mide el personaje en pantalla: crece poco con él (raíz 0.4) y queda entre
// `min` y `max`. Así se lee igual en el juego, en un diálogo o en Customize, y
// nunca baja de `minDev` pixeles reales (con la resolución adaptable el canvas
// puede ir a 0.6 del DPR).
export const CONTORNO = { px: 2.8, ref: 400, exp: 0.4, min: 1.8, max: 3.6, minDev: 1.5 }

// Los personajes sin casco (Oscar, 2026-12-02: "más delgadito… en el visor de idles se ven limpios incluso de lejos";
// al alejar la cámara el casco no bajaba de su mínimo y la orilla pesaba como ruido; primero Skulley y el mismo día
// "quiero el mismo efecto para los demás personajes"): su silueta la marca la tinta de EdgeInk, una línea de grosor
// fijo en pantalla, como el Skulley del visor (idles.html), que no lleva casco. Las mallas del casco se quedan (el
// orden de pintado y los fundidos cuentan con ellas); este factor multiplica su grosor.
export const CASCO_PERSONAJES = 0

export function grosorContorno(altoCss) {
  const g = CONTORNO.px * Math.pow(Math.max(altoCss, 1) / CONTORNO.ref, CONTORNO.exp)
  return Math.min(CONTORNO.max, Math.max(CONTORNO.min, g))
}

export function crearUniformContorno() {
  return { value: 0.004 }
}

const _v = new THREE.Vector3()

// `uniform.value` = desplazamiento en coordenadas normalizadas de pantalla por
// unidad de w, el que el shader convierte a la distancia de cada vértice. Sirve
// para perspectiva, ortográfica y la mezcla de las dos de Customize: todo sale
// de la matriz de proyección. Regresa lo alto que se ve el personaje (px CSS). `factor` multiplica el grosor
// (CASCO_PERSONAJES).
export function medirContorno(uniform, camera, size, dpr, centro, altoMundo, factor = 1) {
  _v.copy(centro).applyMatrix4(camera.matrixWorldInverse)
  const e = camera.projectionMatrix.elements
  const w = Math.max(1e-4, e[11] * _v.z + e[15])
  const altoCss = altoMundo * e[5] * size.height / (2 * w)
  const px = Math.max(grosorContorno(altoCss) * dpr, CONTORNO.minDev) * factor
  uniform.value = 2 * px / Math.max(1, size.height * dpr)
  return altoCss
}

// Va en lugar de `#include <project_vertex>`. `normalPiel` es la normal ya con la
// piel (la de three, o la promediada que ponen Argus y el drone en
// beginnormal_vertex); `normalSinPiel`, la de una malla sin esqueleto (las
// piezas del despiece). `factor`: grosor extra por vértice (Argus adelgaza los
// dientes y quita el de la boca por dentro).
export function glslContorno({ normalPiel = 'objectNormal', normalSinPiel = 'normal', factor = '1.0' } = {}) {
  return `#include <project_vertex>
  {
    #ifdef USE_SKINNING
      vec3 nContorno = ${normalPiel};
    #else
      vec3 nContorno = ${normalSinPiel};
    #endif
    vec3 nVista = normalize( normalMatrix * nContorno );
    float wContorno = projectionMatrix[2][3] * mvPosition.z + projectionMatrix[3][3];
    mvPosition.xyz += nVista * ( uContorno * ( ${factor} ) * wContorno / projectionMatrix[1][1] );
    gl_Position = projectionMatrix * mvPosition;
  }`
}

// La línea de los objetos con el estilo de la tinta de los personajes (Oscar, 2026-12-02: "hay objetos que usan la
// línea también, como esferas, portales, señaléticas… que tenga el mismo estilo"): las esferas, la del viaje, los props
// pintados (Renderbox, Cintiq, letreros, hitos, fosas), las ofrendas y la cobija. Es su casco, pero con lo de EdgeInk
// en la escena: `px` CSS fijos en pantalla, el temblor disparejo del grosor (un ruido de la posición del vértice, así no
// se arrastra con la cámara) y, por vértice, el desvanecido a lo lejos (lo alto que se vería algo de 3 de alto a esa
// distancia, de `lejos[1]` a `lejos[0]` px). PostFX y el retrato toman de aquí el grosor, el temblor y la distancia.
export const TINTA = { px: 1.3, minDev: 1, lejos: [40, 90], temblor: 0.35 }

// `value`: (desplazamiento en coordenadas normalizadas por unidad de w, alto del lienzo en px CSS)
export function crearUniformTinta() {
  return { value: new THREE.Vector2(0.004, 1000) }
}

export function medirTinta(uniform, size, dpr) {
  const h = Math.max(1, size.height)
  const px = Math.max(TINTA.px * dpr, TINTA.minDev)
  uniform.value.set(2 * px / (h * dpr), h)
}

// Va en `#include <common>` (antes de usar glslTinta).
export const GLSL_TINTA = `
uniform vec2 uTinta;
float tintaHash(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float tintaRuido(vec3 p) {
  vec3 i = floor(p); vec3 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(tintaHash(i), tintaHash(i + vec3(1, 0, 0)), f.x), mix(tintaHash(i + vec3(0, 1, 0)), tintaHash(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(tintaHash(i + vec3(0, 0, 1)), tintaHash(i + vec3(1, 0, 1)), f.x), mix(tintaHash(i + vec3(0, 1, 1)), tintaHash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}`

// Va en lugar de `#include <project_vertex>`, como glslContorno. `ruido`: la escala del ruido del temblor (en las
// unidades de la malla).
export function glslTinta({ normalPiel = 'objectNormal', normalSinPiel = 'normal', factor = '1.0', ruido = '7.0' } = {}) {
  const f = (x) => Number(x).toFixed(3)
  return `#include <project_vertex>
  {
    #ifdef USE_SKINNING
      vec3 nTinta = ${normalPiel};
    #else
      vec3 nTinta = ${normalSinPiel};
    #endif
    vec3 nVistaT = normalize( normalMatrix * nTinta );
    float wTinta = projectionMatrix[2][3] * mvPosition.z + projectionMatrix[3][3];
    float altoRef = 3.0 * projectionMatrix[1][1] * uTinta.y / ( 2.0 * max( wTinta, 1e-4 ) );
    float lejosT = smoothstep( ${f(TINTA.lejos[0])}, ${f(TINTA.lejos[1])}, altoRef );
    float tiembla = 1.0 + ${f(TINTA.temblor)} * ( tintaRuido( position * ${ruido} ) * 2.0 - 1.0 );
    mvPosition.xyz += nVistaT * ( uTinta.x * ( ${factor} ) * lejosT * tiembla * wTinta / projectionMatrix[1][1] );
    gl_Position = projectionMatrix * mvPosition;
  }`
}
