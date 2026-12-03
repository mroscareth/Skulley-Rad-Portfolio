import { useContext, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { Effect, BlendFunction, BloomEffect, EffectAttribute } from 'postprocessing'
import { EffectComposerContext } from '@react-three/postprocessing'

// Toon ink lines (estilo planetono / Hi-Fi Rush). Detección de bordes por
// LAPLACIANO sobre un buffer de normales geométricas EXCLUSIVO del personaje
// (lo rinde CharacterNormalPass). El Laplaciano (centro vs promedio de vecinos)
// solo se dispara en creases/pliegues reales — NO en superficies curvas suaves
// (manos/dedos no se llenan de negro). Como usa normales geométricas y no la
// imagen iluminada, NO toca el banding de sombras ni el ruido del normal-map.
//
// `bufferRef`: holder { current: THREE.Texture|null, scale: number } compartido
// con su CharacterNormalPass. `scale` (tamaño del personaje en pantalla) sube el
// threshold al alejar → menos líneas (no más finas) → limpio sin amontonar.
// Reutilizable en cualquier EffectComposer (escena principal y retrato).
export default function EdgeInkEffect({
  bufferRef,
  enabled = true,
  thickness = 1.3,
  strength = 0.9,
  threshold = 0.3,
  soft = 0.16,
  color = [0, 0, 0],
  scaleFloor = 0.4,
  maskSilhouette = false,
  singleLine = false,
  // Contorno de silueta por BORDE INTERNO. Se entinta el último anillo de
  // píxeles del personaje (donde un vecino cae en el fondo). Es CONTINUO por
  // construcción (cada pixel del borde se entinta → sin huecos al alejar) y
  // BARATO: solo corre sobre la geometría (región chica), no sobre el fondo.
  // Es un borde INTERNO → nunca agranda la silueta hacia afuera, así que no se
  // percibe que "crece". Es la silueta de lo que no lleva hull (el retrato y el
  // rig del preloader y del teléfono); la escena ya no lo usa: su hull mide en
  // pantalla y con este encima engordaba al doble.
  silhouette = false,
  silhouetteWidth = 2.0,     // grosor del borde interno en px (≈ constante en pantalla)
  silhouetteStrength = 1.0,
  // El bloom va antes que la tinta y se le suma encima al hull (que está en la
  // escena): con una skin brillante el contorno salía verde, "transparente". El
  // hull marca su anillo en el buffer de normales (rgb 0 con alfa) y aquí, donde
  // el color es justo el del hull más lo que sumó el bloom, se le quita ese
  // bloom. Si algo quedó encima del contorno (una esfera, un brillo), el color no
  // empata y se respeta. El bloom se busca en el mismo composer (al envoltorio
  // de <Bloom> no se le puede pasar ref: hace JSON.stringify de sus props).
  protegerDelBloom = false,
  // Con varios personajes en el buffer (la escena, Oscar 2026-12-02, sobre el post de pushmatrix: "the ink fades out
  // in the distance so faraway details don't turn into noise") cada pixel mide su propia distancia con la profundidad
  // del buffer (`bufferRef.depth`): (1) no entinta lo que tapa la escena (un pino, un letrero, una esfera opaca
  // enfrente del personaje); (2) el umbral sube con lo chico que se ve ese personaje, como `scale`, pero por pixel;
  // (3) la tinta se apaga cuando el personaje mide menos de `lejos` px de alto (de `lejos[1]` a `lejos[0]`).
  // Se decide al montar (pide la profundidad de la escena: otro programa).
  oclusion = false,
  lejos = [40, 90],
  // "a subtle uneven wobble": el grosor de la línea varía con un ruido de la normal (no de la pantalla: así no se
  // arrastra cuando la cámara se mueve). 0 = parejo; 0.35 = ±35 %.
  temblor = 0,
}) {
  const composerCtx = useContext(EffectComposerContext)
  const effectRef = useRef()
  const uniformsRef = useRef({
    uEdgeThickness: new THREE.Uniform(thickness),
    uEdgeStrength: new THREE.Uniform(strength),
    uEdgeThreshold: new THREE.Uniform(threshold),
    uEdgeSoft: new THREE.Uniform(soft),
    uEdgeColor: new THREE.Uniform(new THREE.Color(color[0], color[1], color[2])),
    uResolution: new THREE.Uniform(new THREE.Vector2(1, 1)),
    uNormalBuffer: new THREE.Uniform(null),
    uMaskSilhouette: new THREE.Uniform(maskSilhouette ? 1.0 : 0.0),
    uSingleLine: new THREE.Uniform(singleLine ? 1.0 : 0.0),
    uSilhouette: new THREE.Uniform(silhouette ? 1.0 : 0.0),
    uOutlineWidth: new THREE.Uniform(silhouetteWidth),
    uOutlineStrength: new THREE.Uniform(silhouetteStrength),
    uBloomMap: new THREE.Uniform(null),
    uBloomK: new THREE.Uniform(0),
    uProtege: new THREE.Uniform(0),
    uNormalDepth: new THREE.Uniform(null),
    uProj11: new THREE.Uniform(1),
    uUmbralBase: new THREE.Uniform(threshold),
    uScaleFloor: new THREE.Uniform(scaleFloor),
    uLejos: new THREE.Uniform(new THREE.Vector2(lejos[0], lejos[1])),
    uTemblor: new THREE.Uniform(temblor),
  })
  useFrame(({ size, camera }) => {
    const u = uniformsRef.current
    u.uNormalDepth.value = bufferRef?.depth || null
    u.uProj11.value = camera.projectionMatrix.elements[5]
    u.uUmbralBase.value = threshold
    u.uScaleFloor.value = scaleFloor
    u.uLejos.value.set(lejos[0], lejos[1])
    u.uTemblor.value = temblor
    const sc = bufferRef?.scale ?? 1
    // El grosor va en px de pantalla. Una captura (el wallpaper del teléfono)
    // dibuja más grande que el canvas: trae el tamaño "de pantalla" contra el
    // que se mide, para que las líneas guarden la proporción. Con `vista` es
    // al revés: la pantalla enseña esa imagen más chica (el marco del
    // wallpaper) y las líneas se adelgazan igual, para que el marco y el
    // archivo coincidan.
    const cap = bufferRef?.captura
    const vista = bufferRef?.vista || 1
    u.uResolution.value.set(cap ? cap.css[0] : size.width * vista, cap ? cap.css[1] : size.height * vista)
    u.uEdgeThickness.value = thickness
    u.uEdgeStrength.value = strength
    // Al alejar (sc<1): sube el threshold → solo creases fuertes (líneas crisp,
    // menos cantidad). NO se tocan grosor ni opacidad (eso da borrón/desvanecido).
    u.uEdgeThreshold.value = threshold / Math.max(sc, scaleFloor)
    u.uEdgeSoft.value = soft
    u.uEdgeColor.value.setRGB(color[0], color[1], color[2])
    u.uNormalBuffer.value = bufferRef?.current || null
    u.uMaskSilhouette.value = maskSilhouette ? 1.0 : 0.0
    u.uSingleLine.value = singleLine ? 1.0 : 0.0
    u.uSilhouette.value = silhouette ? 1.0 : 0.0
    // Ancho PROPORCIONAL al tamaño del personaje en pantalla (scale 0.2–1) →
    // mismo % del personaje a cualquier zoom → el contorno NUNCA "crece" relativo
    // al char (regla dura). De lejos queda fino (proporcional); el 8-tap + el
    // LinearFilter del normal-buffer lo mantienen CONTINUO en vez de mordido.
    u.uOutlineWidth.value = silhouetteWidth * THREE.MathUtils.clamp(sc, 0.25, 1)
    u.uOutlineStrength.value = silhouetteStrength
    // el composer rearma sus pases cuando cambian los efectos: se busca cada cuadro
    // (son unos cuantos)
    let bloom = null
    const pases = protegerDelBloom ? composerCtx?.composer?.passes : null
    if (pases) for (const p of pases) for (const e of (p.effects || [])) if (e instanceof BloomEffect) bloom = e
    const mapa = bloom?.texture || null
    u.uBloomMap.value = mapa
    // el bloom se suma (ADD) como textura × intensidad × opacidad de su mezcla
    u.uBloomK.value = mapa ? (bloom.intensity ?? 1) * (bloom.blendMode?.opacity?.value ?? 1) : 0
    u.uProtege.value = mapa ? 1 : 0
  })
  useMemo(() => {
    const frag = `
      uniform float uEdgeThickness;
      uniform float uEdgeStrength;
      uniform float uEdgeThreshold;
      uniform float uEdgeSoft;
      uniform vec3 uEdgeColor;
      uniform vec2 uResolution;
      uniform sampler2D uNormalBuffer;
      uniform float uMaskSilhouette;
      uniform float uSingleLine;
      uniform float uSilhouette;
      uniform float uOutlineWidth;
      uniform float uOutlineStrength;
      uniform sampler2D uBloomMap;
      uniform float uBloomK;
      uniform float uProtege;
      uniform sampler2D uNormalDepth;
      uniform float uProj11;
      uniform float uUmbralBase;
      uniform float uScaleFloor;
      uniform vec2 uLejos;
      uniform float uTemblor;
      // ruido de valor suave en 3D (para el temblor del grosor)
      float edgeHash(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
      float edgeRuido(vec3 p) {
        vec3 i = floor(p); vec3 f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(mix(edgeHash(i), edgeHash(i + vec3(1, 0, 0)), f.x), mix(edgeHash(i + vec3(0, 1, 0)), edgeHash(i + vec3(1, 1, 0)), f.x), f.y),
                   mix(mix(edgeHash(i + vec3(0, 0, 1)), edgeHash(i + vec3(1, 0, 1)), f.x), mix(edgeHash(i + vec3(0, 1, 1)), edgeHash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
      }
      // "Fondo" (0 geometría, 1 fondo) en un uv. El normal-pass deja el fondo en
      // (0,0,0) → dot≈0; la geometría tiene normales codificadas → dot≈0.75. El
      // smoothstep + LinearFilter del buffer dan valor parcial en el borde → AA.
      float edgeInkBg(vec2 uv) {
        vec3 n = texture2D(uNormalBuffer, uv).rgb;
        return 1.0 - smoothstep(0.001, 0.05, dot(n, n));
      }
      void mainImage(const in vec4 inputColor, const in vec2 uv, ${oclusion ? 'const in float depth, ' : ''}out vec4 outColor) {
        vec4 bufC = texture2D(uNormalBuffer, uv);
        float edgeUmbral = uEdgeThreshold;
        float edgeLejos = 1.0;
        #ifdef EDGE_OCLUSION
          if (dot(bufC.rgb, bufC.rgb) >= 0.001) {
            float zPer = getViewZ(texture2D(uNormalDepth, uv).r);
            float zEsc = getViewZ(depth);
            // la escena está más cerca que el personaje en este pixel: algo lo tapa
            if (zEsc > zPer + max(0.06, -zPer * 0.015)) { outColor = inputColor; return; }
            // lo alto que se ve un personaje (3 de alto) a esta distancia, en px CSS
            float altoPx = 3.0 * uProj11 * uResolution.y / (2.0 * max(-zPer, 1e-3));
            edgeUmbral = uUmbralBase / max(clamp(altoPx / 480.0, 0.2, 1.0), uScaleFloor);
            edgeLejos = smoothstep(uLejos.x, uLejos.y, altoPx);
            if (edgeLejos <= 0.0) { outColor = inputColor; return; }
          }
        #endif
        float edgeGrosor = uEdgeThickness * (1.0 + uTemblor * (edgeRuido(bufC.rgb * 9.0) * 2.0 - 1.0));
        vec2 t = vec2(edgeGrosor) / uResolution;
        vec3 nC = bufC.rgb;
        // Solo donde hay geometría (el normal-pass deja ~0 en el fondo). EARLY-OUT:
        // el fondo (la mayor parte de la pantalla) no hace NADA más → barato.
        if (dot(nC, nC) < 0.001) {
          outColor = inputColor;
          // el anillo del hull (rgb 0 con alfa): si lo que se ve es el hull más el
          // bloom que se le sumó, vuelve a ser tinta
          if (uProtege > 0.5 && bufC.a > 0.2) {
            vec3 conBloom = clamp(uEdgeColor + texture2D(uBloomMap, uv).rgb * uBloomK, 0.0, 1.0);
            float esHull = 1.0 - smoothstep(0.03, 0.1, distance(inputColor.rgb, conBloom));
            outColor.rgb = mix(inputColor.rgb, uEdgeColor, esHull);
          }
          return;
        }
        vec3 nL = texture2D(uNormalBuffer, uv - vec2(t.x, 0.0)).rgb;
        vec3 nR = texture2D(uNormalBuffer, uv + vec2(t.x, 0.0)).rgb;
        vec3 nU = texture2D(uNormalBuffer, uv + vec2(0.0, t.y)).rgb;
        vec3 nD = texture2D(uNormalBuffer, uv - vec2(0.0, t.y)).rgb;
        float maskOk = 1.0;
        if (uMaskSilhouette > 0.5) {
          float bg = step(dot(nL, nL), 0.001) + step(dot(nR, nR), 0.001)
                   + step(dot(nU, nU), 0.001) + step(dot(nD, nD), 0.001);
          if (bg > 0.5) maskOk = 0.0;
        }
        float d;
        if (uSingleLine > 0.5) {
          // GRADIENTE (1ra derivada): pico único en el doblez (una sola línea).
          float dL = distance(nC, nL);
          float dR = distance(nC, nR);
          float dU = distance(nC, nU);
          float dD = distance(nC, nD);
          d = max(max(dL, dR), max(dU, dD)) * 2.0;
        } else {
          // LAPLACIANO: desviación del centro vs el promedio de vecinos (2da
          // derivada). ~0 en superficies curvas suaves; SOLO se dispara en creases.
          vec3 navg = (nL + nR + nU + nD) * 0.25;
          d = distance(nC, navg) * 4.0;
        }
        float e = smoothstep(edgeUmbral, edgeUmbral + uEdgeSoft, d) * maskOk * edgeLejos;
        vec3 col = mix(inputColor.rgb, uEdgeColor, e * uEdgeStrength);

        // ── Contorno de silueta por BORDE INTERNO ──────────────────────────────
        // Solo corre aquí (sobre geometría = región chica) → costo despreciable.
        // Si un vecino a uOutlineWidth cae en el fondo, este pixel es del borde →
        // se entinta con cobertura SUAVE. Continuo por construcción (cada pixel del
        // contorno se entinta → sin huecos al alejar). Borde INTERNO → no agranda
        // la silueta hacia afuera. 8 taps (cardinales + diagonales) → contorno
        // parejo en cualquier orientación.
        if (uSilhouette > 0.5) {
          vec2 ow = vec2(uOutlineWidth) / uResolution;
          vec2 owd = ow * 0.70710678;
          float rim = 0.0;
          rim = max(rim, edgeInkBg(uv + vec2( ow.x, 0.0)));
          rim = max(rim, edgeInkBg(uv + vec2(-ow.x, 0.0)));
          rim = max(rim, edgeInkBg(uv + vec2(0.0,  ow.y)));
          rim = max(rim, edgeInkBg(uv + vec2(0.0, -ow.y)));
          rim = max(rim, edgeInkBg(uv + vec2( owd.x,  owd.y)));
          rim = max(rim, edgeInkBg(uv + vec2(-owd.x,  owd.y)));
          rim = max(rim, edgeInkBg(uv + vec2( owd.x, -owd.y)));
          rim = max(rim, edgeInkBg(uv + vec2(-owd.x, -owd.y)));
          col = mix(col, uEdgeColor, rim * uOutlineStrength);
        }

        outColor = vec4(col, inputColor.a);
      }
    `
    const e = new Effect('EdgeInk', frag, {
      blendFunction: BlendFunction.NORMAL,
      uniforms: new Map(Object.entries(uniformsRef.current)),
      ...(oclusion ? { attributes: EffectAttribute.DEPTH, defines: new Map([['EDGE_OCLUSION', '1']]) } : {}),
    })
    effectRef.current = e
    return e
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  if (!enabled) return null
  return <primitive object={effectRef.current} />
}
