import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
// Glitch/ChromaticAberration NO se importan de acá a propósito: usamos las
// clases crudas de `postprocessing` (abajo) porque los wrappers recrean el
// efecto en cada render. Ver la nota dentro del componente.
import { EffectComposer, Bloom, SMAA, Vignette, Noise, ToneMapping, DotScreen, GodRays, DepthOfField, BrightnessContrast, HueSaturation, Outline } from '@react-three/postprocessing'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { BlendFunction, ToneMappingMode, GlitchMode, Effect, EffectAttribute, ChromaticAberrationEffect, GlitchEffect } from 'postprocessing'
import { characterNormalTexture } from '../lib/toonInkBuffer.js'
import { TINTA } from '../lib/contornoPantalla.js'
import { skinLineColor } from '../lib/skinShaders.js'
import EdgeInkEffect from './fx/EdgeInkEffect.jsx'
import { useTrama } from './fx/TramaEffect.jsx'
import { wallpaperEstado } from '../lib/wallpaperEscritorio.js'
import { hardenContextAttributes, dprNormal } from '../lib/canvasSetup.js'

// La burbuja nítida de la profundidad de campo (ver PostFX): el círculo de confusión
// por la distancia en 3D al foco, con una zona sin desenfoque. Lo que trae profundidad 0
// (las viñetas: SpeechBubble3D, profundidadCero) nunca se desenfoca. Una sola vez por material.
function parcharBurbuja(m) {
  if (!m || m.userData.burbuja) return
  m.userData.burbuja = true
  const antes = m.fragmentShader
  m.uniforms.focoVista = new THREE.Uniform(new THREE.Vector3())
  m.uniforms.zonaNitida = new THREE.Uniform(18)
  m.fragmentShader = antes
    .replace('uniform float focusRange;', 'uniform float focusRange;uniform vec3 focoVista;uniform float zonaNitida;')
    .replace('float magnitude=smoothstep(0.0,focusRange,abs(signedDistance));', 'float magnitude=smoothstep(zonaNitida,zonaNitida+focusRange,length(viewPosition-focoVista));if(depth<1e-6)magnitude=0.0;')
  if (import.meta.env.DEV && !m.fragmentShader.includes('zonaNitida+focusRange')) console.warn('[PostFX] la burbuja de la profundidad de campo no se aplicó: cambió el shader de postprocessing')
  m.needsUpdate = true
}

export default function PostFX({
  lowPerf = false,
  isMobile = false,
  // Toon ink lines (firma visual del personaje). Default ON en TODOS los
  // dispositivos — incl. mobile/iPad/Tesla — porque su CharacterNormalPass ya
  // corre en esos dispositivos y el pase laplaciano se fusiona con el composer
  // (costo ~0). NO atar a degradedMode (arranca en true = estado normal, no
  // emergencia). Prop expuesto solo como knob manual a futuro.
  edgeInkEnabled = true,
  eggActiveGlobal = false,
  // Short (~420ms) boost while the easter-egg lightning flash overlay is up.
  boltFlashActive = false,
  // ~1.6s "VHS rewind" boost during character reassembly.
  vhsRewindActive = false,
  psychoEnabled = false,
  chromaOffsetX = 0,
  chromaOffsetY = 0,
  glitchActive = false,
  glitchStrengthMin = 0.2,
  glitchStrengthMax = 0.6,
  brightness = 0.0,
  contrast = 0.0,
  saturation = 0.0,
  hue = 0.0,
  // Warp (liquid) — gated by psychoEnabled, masked/legacy
  liquidStrength = 0.0,
  liquidScale = 3.0,
  liquidSpeed = 1.2,
  maskCenterX = 0.5,
  maskCenterY = 0.5,
  maskRadius = 0.6,
  maskFeather = 0.35,
  edgeBoost = 0.0,
  // Transition warp — isolated dreamy shader wipe for section transitions.
  // Independent of psychoEnabled. Fullscreen, mask-less. Strength 0 = passthrough.
  transitionWarpStrength = 0.0,
  transitionWarpScale = 4.0,
  transitionWarpSpeed = 1.4,
  transitionWarpTint = [0.85, 0.3, 1.0],
  // Transition mix (prev -> next) — uses noise mask shader
  noiseMixEnabled = false,
  noiseMixProgress = 0.0,
  noisePrevTexture = null,
  bloom = 0.25,
  vignette = 0.7,
  noise = 0.08,
  dotEnabled = true,
  dotScale = 1.0,
  dotAngle = Math.PI / 4,
  dotCenterX = 0.5,
  dotCenterY = 0.5,
  dotOpacity = 1.0,
  dotBlend = 'normal',
  // When moving (player/camera), DotScreen can shimmer on high-contrast edges (shadows).
  // Instead of disabling it entirely, we attenuate it to preserve the look.
  motionDampenDots = false,
  godEnabled = false,
  godSun = null,
  godDensity = 0.9,
  godDecay = 0.95,
  godWeight = 0.6,
  godExposure = 0.3,
  godClampMax = 1.0,
  godSamples = 60,
  dofEnabled = false,
  dofNitida = 23,
  dofRango = 30,
  dofBokehScale = 6,
  dofTargetRef = null,
  // Outline for character
  outlineEnabled = true,
  outlineMeshes = [],
  outlineColor = 0xffcc00,
  outlineEdgeStrength = 3.0,
  outlineBlur = false,
  outlineXRay = false,
}) {
  const gl = useThree((s) => s.gl)
  const [ctxOk, setCtxOk] = useState(true)

  // ── Glitch + ChromaticAberration: instanciados A MANO y montados SIEMPRE ──
  //
  // Antes montaban solo al dispararse el efecto (rayo / psycho / VHS). Meter un
  // efecto al EffectComposer lo obliga a rearmar el EffectPass y RECOMPILAR el
  // fragment fusionado de TODA la cadena (Bloom + EdgeInk + ToneMapping +
  // Vignette + DotScreen + Noise + estos dos) de forma síncrona. Ese era el
  // congelón de la primera vez que cae el rayo.
  //
  // Y NO se pueden usar los wrappers <Glitch>/<ChromaticAberration> de
  // @react-three/postprocessing para dejarlos montados: su useMemo lleva
  // `props` en las dependencias, y `props` es un objeto nuevo en cada render →
  // recrean el efecto en CADA render, o sea recompilación permanente. Por eso
  // creamos las instancias nosotros, con deps vacías, y las manejamos por
  // uniforms. Disparar el rayo ya solo escribe valores: cero recompilación.
  const chromaEffect = useMemo(() => new ChromaticAberrationEffect({ offset: new THREE.Vector2(0, 0) }), [])
  const glitchEffect = useMemo(() => {
    const e = new GlitchEffect({
      delay: new THREE.Vector2(0.01, 0.04),
      duration: new THREE.Vector2(0.25, 0.6),
      strength: new THREE.Vector2(0.2, 0.6),
      columns: 0.006,
    })
    e.mode = GlitchMode.DISABLED // inerte hasta que algo lo encienda
    return e
  }, [])
  const tramaEffect = useTrama()
  useEffect(() => () => { try { chromaEffect.dispose?.() } catch { } }, [chromaEffect])
  useEffect(() => () => { try { glitchEffect.dispose?.() } catch { } }, [glitchEffect])

  // Mismas condiciones que tenía el montaje condicional, ahora como intensidad.
  const fxOn = (eggActiveGlobal && !lowPerf) || psychoEnabled || vhsRewindActive
  const glitchOn = fxOn && (glitchActive || vhsRewindActive)

  useEffect(() => {
    // Offset 0 = el mismo pixel → passthrough exacto cuando está apagado.
    chromaEffect.offset.set(
      fxOn ? chromaOffsetX + (vhsRewindActive ? 0.014 : 0) : 0,
      fxOn ? chromaOffsetY + (vhsRewindActive ? 0.006 : 0) : 0,
    )
  }, [chromaEffect, fxOn, chromaOffsetX, chromaOffsetY, vhsRewindActive])

  useEffect(() => {
    glitchEffect.delay.set(...(vhsRewindActive ? [0.02, 0.08] : [0.01, 0.04]))
    glitchEffect.duration.set(...(vhsRewindActive ? [0.08, 0.22] : [0.25, 0.6]))
    glitchEffect.strength.set(...(vhsRewindActive ? [0.25, 0.55] : [glitchStrengthMin, glitchStrengthMax]))
    // OJO: el código viejo pasaba `mode={GlitchMode.CONSTANT}`, que NO existe
    // en el enum (DISABLED/SPORADIC/CONSTANT_MILD/CONSTANT_WILD) → llegaba
    // `undefined` y el wrapper caía en su default `|| GlitchMode.SPORADIC`.
    // Usamos SPORADIC explícito para conservar EXACTAMENTE el look actual.
    glitchEffect.mode = glitchOn ? GlitchMode.SPORADIC : GlitchMode.DISABLED
  }, [glitchEffect, glitchOn, vhsRewindActive, glitchStrengthMin, glitchStrengthMax])


  // Capture initial lowPerf to avoid recreating EffectComposer render targets when lowPerf changes
  const initialLowPerfRef = useRef(lowPerf)
  // On Context Lost the EffectComposer may crash (alpha null); disable it.
  useEffect(() => {
    // Robust fallback: prevent getContextAttributes() === null (alpha null in postprocessing)
    try {
      const orig = gl?.getContextAttributes?.bind(gl)
      const cached = (typeof orig === 'function') ? orig() : null
      const safe = cached || {
        alpha: true,
        antialias: false,
        depth: true,
        stencil: false,
        premultipliedAlpha: true,
        preserveDrawingBuffer: false,
        powerPreference: 'high-performance',
        failIfMajorPerformanceCaveat: false,
        desynchronized: false,
      }
      if (gl && typeof orig === 'function') {
        // @ts-ignore
        gl.__cachedContextAttributes = safe
        // @ts-ignore
        gl.getContextAttributes = () => {
          try {
            const cur = orig()
            return cur || safe
          } catch {
            return safe
          }
        }
      }
      // El parche de arriba es sobre el wrapper THREE (inofensivo, nadie lo
      // lee); `postprocessing` llama getContextAttributes() sobre el CONTEXTO
      // NATIVO (renderer.getContext()), así que ese es el que hay que parchar
      // para evitar el TypeError fatal en cada rAF con contexto perdido.
      hardenContextAttributes(gl)
    } catch {}
    const el = gl?.domElement
    if (!el) return undefined
    const onLost = () => { try { setCtxOk(false) } catch {} }
    const onRestored = () => { try { setCtxOk(true) } catch {} }
    try {
      el.addEventListener('webglcontextlost', onLost)
      el.addEventListener('webglcontextrestored', onRestored)
    } catch {}
    return () => {
      try { el.removeEventListener('webglcontextlost', onLost) } catch {}
      try { el.removeEventListener('webglcontextrestored', onRestored) } catch {}
    }
  }, [gl])

  const canRenderComposer = useMemo(() => {
    if (!ctxOk) return false
    try {
      // WebGLRenderer.getContextAttributes() may return null when the context is lost.
      return !!gl?.getContextAttributes?.()
    } catch {
      return false
    }
  }, [ctxOk, gl])
  // La trama de puntos mide en pixeles del buffer: con la resolución adaptable abajo se veía más grande.
  // Se compensa contra el DPR del home sin bajar de escalón (dprNormal), así mide lo mismo en pantalla en
  // cualquier escalón. Antes la base era el primer DPR que veía, que podía ser ya uno bajo (el escalón se
  // guarda en la pestaña) y entonces no compensaba nada (Oscar, 2026-11-26).
  const currentDpr = useThree((s) => (s?.viewport?.dpr ?? 1))
  const dotDprFactor = useMemo(() => {
    const cur = (typeof currentDpr === 'number' && currentDpr > 0) ? currentDpr : 1
    return dprNormal() / cur
  }, [currentDpr])

  const blendMap = useMemo(
    () => ({
      normal: BlendFunction.NORMAL,
      multiply: BlendFunction.MULTIPLY,
      screen: BlendFunction.SCREEN,
      overlay: BlendFunction.OVERLAY,
      softlight: BlendFunction.SOFT_LIGHT,
      add: BlendFunction.ADD,
      darken: BlendFunction.DARKEN,
      lighten: BlendFunction.LIGHTEN,
    }),
    [],
  )
  const dotBlendFn = blendMap[(dotBlend || 'normal').toLowerCase()] ?? BlendFunction.NORMAL
  const effectiveDotOpacity = motionDampenDots ? Math.min(dotOpacity, 0.012) : dotOpacity

  // Isolated transition warp effect — dreamy noise-driven pixel displacement for
  // section transitions. Gates on its own (`enabled` prop), independent of the
  // legacy `psychoEnabled` pipeline and its mask-invariant semantics. Fullscreen.
  function TransitionWarp({ enabled, strength = 0, scale = 4.0, speed = 1.4, tint = [0.85, 0.3, 1.0] }) {
    const effectRef = useRef()
    const uniformsRef = useRef({
      uTime: new THREE.Uniform(0),
      uStrength: new THREE.Uniform(strength),
      uScale: new THREE.Uniform(scale),
      uSpeed: new THREE.Uniform(speed),
      uTint: new THREE.Uniform(new THREE.Vector3().fromArray(tint)),
    })
    useFrame((_, dt) => {
      const u = uniformsRef.current
      u.uTime.value += dt
      u.uStrength.value = strength
      u.uScale.value = scale
      u.uSpeed.value = speed
      u.uTint.value.set(tint[0], tint[1], tint[2])
    })
    const effect = useMemo(() => {
      const frag = `
        uniform float uTime, uStrength, uScale, uSpeed;
        uniform vec3 uTint;
        float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
        float noise(vec2 p){
          vec2 i = floor(p); vec2 f = fract(p);
          float a = hash(i);
          float b = hash(i + vec2(1.0, 0.0));
          float c = hash(i + vec2(0.0, 1.0));
          float d = hash(i + vec2(1.0, 1.0));
          vec2 u = f*f*(3.0-2.0*f);
          return mix(a, b, u.x) + (c - a)* u.y * (1.0 - u.x) + (d - b) * u.x * u.y;
        }
        void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outColor) {
          // Fast path: pure passthrough when idle. Avoids re-sampling inputBuffer
          // and any math that could produce NaN/0 at zero strength.
          if (uStrength <= 0.0005) {
            outColor = inputColor;
            return;
          }
          float t = uTime * uSpeed;
          vec2 nUv = uv * uScale;
          float n = noise(nUv + vec2(0.0, t)) * 0.6 + noise(nUv * 2.0 + vec2(t, 0.0)) * 0.3;
          vec2 warp = vec2(
            sin((uv.y * 6.28318 + n * 3.0) + t * 1.2),
            cos((uv.x * 6.28318 + n * 3.0) - t * 1.4)
          ) * 0.045 * uStrength;
          vec2 suv = clamp(uv + warp, vec2(0.001), vec2(0.999));
          vec4 col = texture2D(inputBuffer, suv);
          vec3 dream = mix(col.rgb, uTint, 0.28 * uStrength);
          dream += vec3(0.04, 0.02, 0.06) * uStrength;
          outColor = vec4(dream, col.a);
        }
      `
      const e = new Effect('TransitionWarp', frag, {
        blendFunction: BlendFunction.NORMAL,
        attributes: EffectAttribute.CONVOLUTION,
        uniforms: new Map(Object.entries(uniformsRef.current)),
      })
      effectRef.current = e
      return e
    }, [])
    if (!enabled) return null
    return <primitive object={effectRef.current} />
  }

  // Custom "liquid" distortion effect (warp + lift/tint/edge in mask)
  function LiquidDistortion({
    enabled,
    strength = 0.9,
    scale = 3.6,
    speed = 1.3,
    tint = [1.0, 0.25, 0.95],
    lift = 0.2,
    maskCenter = [0.5, 0.5],
    maskRadius = 0.6,
    maskFeather = 0.35,
    edgeBoost = 0.0,
  }) {
    const effectRef = useRef()
    const uniformsRef = useRef({
      uTime: new THREE.Uniform(0),
      uStrength: new THREE.Uniform(strength),
      uScale: new THREE.Uniform(scale),
      uSpeed: new THREE.Uniform(speed),
      uTint: new THREE.Uniform(new THREE.Vector3().fromArray(tint)),
      uLift: new THREE.Uniform(lift),
      uMaskCenter: new THREE.Uniform(new THREE.Vector2().fromArray(maskCenter)),
      uMaskRadius: new THREE.Uniform(maskRadius),
      uMaskFeather: new THREE.Uniform(maskFeather),
      uEdgeBoost: new THREE.Uniform(edgeBoost),
    })
    useFrame((_, dt) => {
      const u = uniformsRef.current
      u.uTime.value += dt
      u.uStrength.value = strength
      u.uScale.value = scale
      u.uSpeed.value = speed
      u.uTint.value.set(tint[0], tint[1], tint[2])
      u.uLift.value = lift
      u.uMaskCenter.value.set(maskCenter[0], maskCenter[1])
      u.uMaskRadius.value = maskRadius
      u.uMaskFeather.value = maskFeather
      u.uEdgeBoost.value = edgeBoost
    })
    const effect = useMemo(() => {
      const frag = `
        uniform float uTime, uStrength, uScale, uSpeed, uLift, uMaskRadius, uMaskFeather, uEdgeBoost;
        uniform vec2 uMaskCenter;
        uniform vec3 uTint;

        float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
        float noise(vec2 p){
          vec2 i = floor(p);
          vec2 f = fract(p);
          float a = hash(i);
          float b = hash(i + vec2(1.0, 0.0));
          float c = hash(i + vec2(0.0, 1.0));
          float d = hash(i + vec2(1.0, 1.0));
          vec2 u = f*f*(3.0-2.0*f);
          return mix(a, b, u.x) + (c - a)* u.y * (1.0 - u.x) + (d - b) * u.x * u.y;
        }
        float edge(vec2 uv){
          float px = 1.0 / 1024.0;
          vec3 tl = texture2D(inputBuffer, uv + vec2(-px, -px)).rgb;
          vec3 tr = texture2D(inputBuffer, uv + vec2(px, -px)).rgb;
          vec3 bl = texture2D(inputBuffer, uv + vec2(-px, px)).rgb;
          vec3 br = texture2D(inputBuffer, uv + vec2(px, px)).rgb;
          vec3 t = texture2D(inputBuffer, uv + vec2(0.0, -px)).rgb;
          vec3 b = texture2D(inputBuffer, uv + vec2(0.0,  px)).rgb;
          vec3 l = texture2D(inputBuffer, uv + vec2(-px, 0.0)).rgb;
          vec3 r = texture2D(inputBuffer, uv + vec2( px, 0.0)).rgb;
          vec3 gx = -tl - 2.0*l - bl + tr + 2.0*r + br;
          vec3 gy = -tl - 2.0*t - tr + bl + 2.0*b + br;
          return length(gx+gy);
        }
        void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outColor) {
          float d = distance(uv, uMaskCenter);
          float k = smoothstep(uMaskRadius, uMaskRadius - uMaskFeather, d);
          float t = uTime * uSpeed;
          vec2 nUv = uv * uScale;
          float n = noise(nUv + vec2(0.0, t)) * 0.5 + noise(nUv * 2.0 + vec2(t, 0.0)) * 0.25;
          vec2 warp = vec2(
            sin((uv.y * 6.28318 + n*2.0) + t*1.2),
            cos((uv.x * 6.28318 + n*2.0) - t*1.4)
          ) * (0.004 + 0.03 * uStrength * (1.0 - k));
          vec2 suv = uv + warp;
          vec4 col = texture2D(inputBuffer, suv);
          float e = edge(uv) * uEdgeBoost * (1.0 - k);
          col.rgb += e * vec3(0.9, 0.2, 1.0);
          vec3 tintCol = mix(col.rgb, uTint, 0.35 * (1.0 - k));
          tintCol += uLift * (1.0 - k);
          outColor = vec4(tintCol, col.a);
        }
      `
      // @ts-ignore
      const e = new Effect('Liquid', frag, {
        blendFunction: BlendFunction.NORMAL,
        attributes: EffectAttribute.CONVOLUTION,
        uniforms: new Map(Object.entries(uniformsRef.current)),
      })
      effectRef.current = e
      return e
    }, [])
    if (!enabled) return null
    return <primitive object={effectRef.current} />
  }

  // Noise-mask A/B mix (prevTexture -> la escena nueva) using shadertoy-like noise.
  // Ojo con los efectos propios: postprocessing ya declara `inputBuffer` y `vUv` en
  // el shader del pase; redeclararlos no compila y tumba el pase entero (así se
  // rompían el ripple del atrás, el modo psicodélico y TransitionWarp, 2026-11-23).
  // Lo que lea `inputBuffer` desplazado lleva EffectAttribute.CONVOLUTION.
  function NoiseMaskMix({
    enabled,
    prevTex = null,
    progress = 0.0,
    edge = 0.35,     // maximum half-width for the smoothstep window
    speed = 1.5,     // time multiplier for scrolling noise
    noiseTex = null, // tileable noise texture (sampler2D)
  }) {
    const effectRef = useRef()
    const uniformsRef = useRef({
      uPrev: new THREE.Uniform(prevTex),
      uProgress: new THREE.Uniform(progress),
      uEdge: new THREE.Uniform(edge),
      uSpeed: new THREE.Uniform(speed),
      uNoise: new THREE.Uniform(noiseTex),
      uTime: new THREE.Uniform(0),
      uResolution: new THREE.Uniform(new THREE.Vector2(1, 1)),
    })
    const { size, clock } = useThree()
    useFrame(() => {
      const u = uniformsRef.current
      u.uPrev.value = prevTex
      u.uProgress.value = progress
      u.uEdge.value = edge
      u.uSpeed.value = speed
      u.uNoise.value = noiseTex
      u.uTime.value = clock.getElapsedTime()
      u.uResolution.value.set(size.width, size.height)
    })
    const effect = useMemo(() => {
      const frag = `
        uniform sampler2D uPrev;       // captured previous frame (A)
        uniform sampler2D uNoise;      // noise texture (iChannel0)
        uniform float uProgress, uEdge, uTime, uSpeed;
        uniform vec2 uResolution;
        // ---- Noise mask from shadertoy sketch ----
        mat2 R(float a){ float c = cos(a), s = sin(a); return mat2(c, s, -s, c); }
        float B(vec2 u){ return 1.0 - abs( 2.0 * texture2D(uNoise, u/1000.0).r - 1.0 ); }
        float N(in vec2 u, float T){
          const int L = 20;
          mat2 M = R(1.7);
          float v = 0.0, t = 0.0;
          for (int i=0; i<L; i++) {
            float k = mod(float(i) - T, float(L));
            float a = 1.0 - cos(6.28318530718 * k / float(L));
            float s = exp2(k);
            v += a / s * B((M * u) * s);
            t += a / s;
            M = M * M;
          }
          return v / t;
        }
        void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outColor) {
          vec2 R = uResolution;
          vec2 U = (vec2(uv.x * R.x, uv.y * R.y) - 0.5 * R) / R.y;
          float T = 1.5 * uTime * uSpeed;
          vec3 nextCol = inputColor.rgb;
          vec3 prevCol = texture2D(uPrev, uv).rgb;
          float e = clamp(0.03 + uEdge * uProgress, 0.0, 0.5); // add base width to avoid hard pop at t=0
          float mask = sqrt( smoothstep(0.7 - e, 0.7 + e, N(U, T)) );
          vec3 col = mix(prevCol, nextCol, mask);
          outColor = vec4(col, 1.0);
        }
      `
      // @ts-ignore
      const e = new Effect('NoiseMaskMix', frag, {
        blendFunction: BlendFunction.NORMAL,
        uniforms: new Map(Object.entries(uniformsRef.current)),
      })
      effectRef.current = e
      return e
    }, [])
    if (!enabled || !prevTex || !noiseTex) return null
    return <primitive object={effectRef.current} />
  }

  // Noise alpha-mask reveal (no prev texture): reveals next scene with noise mask alpha
  function NoiseAlphaMask({
    enabled,
    progress = 0.0,
    edge = 0.35,
    speed = 1.5,
    noiseTex = null,
  }) {
    const effectRef = useRef()
    const uniformsRef = useRef({
      uProgress: new THREE.Uniform(progress),
      uEdge: new THREE.Uniform(edge),
      uSpeed: new THREE.Uniform(speed),
      uNoise: new THREE.Uniform(noiseTex),
      uTime: new THREE.Uniform(0),
      uResolution: new THREE.Uniform(new THREE.Vector2(1, 1)),
    })
    const { size, clock } = useThree()
    useFrame(() => {
      const u = uniformsRef.current
      u.uProgress.value = progress
      u.uEdge.value = edge
      u.uSpeed.value = speed
      u.uNoise.value = noiseTex
      u.uTime.value = clock.getElapsedTime()
      u.uResolution.value.set(size.width, size.height)
    })
    const effect = useMemo(() => {
      const frag = `
        uniform sampler2D uNoise;      // noise texture (iChannel0)
        uniform float uProgress, uEdge, uTime, uSpeed;
        uniform vec2 uResolution;
        mat2 R(float a){ float c = cos(a), s = sin(a); return mat2(c, s, -s, c); }
        float B(vec2 u){ return 1.0 - abs( 2.0 * texture2D(uNoise, u/1000.0).r - 1.0 ); }
        float N(in vec2 u, float T){
          const int L = 20;
          mat2 M = R(1.7);
          float v = 0.0, t = 0.0;
          for (int i=0; i<L; i++) {
            float k = mod(float(i) - T, float(L));
            float a = 1.0 - cos(6.28318530718 * k / float(L));
            float s = exp2(k);
            v += a / s * B((M * u) * s);
            t += a / s;
            M = M * M;
          }
          return v / t;
        }
        void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outColor) {
          vec2 R = uResolution;
          vec2 U = (vec2(uv.x * R.x, uv.y * R.y) - 0.5 * R) / R.y;
          float T = 1.5 * uTime * uSpeed;
          vec4 nextC = inputColor;
          float e = clamp(0.03 + uEdge * uProgress, 0.0, 0.5); // base width for initial visibility
          float mask = sqrt( smoothstep(0.7 - e, 0.7 + e, N(U, T)) );
          outTEX = vec4(nextC.rgb, mask);
        }
      `.replace('outTEX','outColor'); // keep GLSL block readable
      // @ts-ignore
      const e = new Effect('NoiseAlphaMask', frag, {
        blendFunction: BlendFunction.NORMAL,
        uniforms: new Map(Object.entries(uniformsRef.current)),
      })
      effectRef.current = e
      return e
    }, [])
    if (!enabled || !noiseTex) return null
    return <primitive object={effectRef.current} />
  }

  // Tiny tileable noise texture for noise mask
  const noiseTex = useMemo(() => {
    const size = 256
    const data = new Uint8Array(size * size)
    for (let i = 0; i < data.length; i++) {
      data[i] = Math.floor(Math.random() * 255)
    }
    // r182: LuminanceFormat was removed — use RedFormat (single channel)
    const tex = new THREE.DataTexture(data, size, size, THREE.RedFormat)
    tex.wrapS = THREE.RepeatWrapping
    tex.wrapT = THREE.RepeatWrapping
    tex.needsUpdate = true
    return tex
  }, [])
  // Profundidad de campo (el look de miniatura, Oscar 2026-11-23): una burbuja nítida
  // alrededor de Skulley y desenfoque más allá. La de postprocessing 6.38 desenfoca
  // según la distancia a la cámara y sube desde el punto de foco mismo: los portales
  // del fondo y los pinos de los lados quedaban igual de lejos y no se podían separar
  // (Oscar: parado en medio, todos los portales y los personajes nítidos y los pinos
  // empezando a desenfocarse). `parcharBurbuja` cambia su círculo de confusión por la
  // distancia en 3D al pecho de Skulley: nada hasta `dofNitida` y el desenfoque completo
  // `dofRango` más allá. El lado (cerca o lejos de la cámara) sigue siendo el suyo.
  // Todo va por uniforms: ajustarlo no rearma el efecto (montarlo o quitarlo compila
  // de 7 a 10 programas). El efecto guarda su propio `target` (R3F copia el nuestro una
  // sola vez), así que se le copia cada cuadro. En Customize la cámara se aplana a
  // ortográfica y la profundidad se leería mal: ahí el desenfoque va en 0.
  const dofPunto = useMemo(() => new THREE.Vector3(), [])
  const dofRef = useRef(null)
  useLayoutEffect(() => { if (dofRef.current) parcharBurbuja(dofRef.current.cocMaterial) })
  useFrame((state) => {
    const efecto = dofRef.current
    if (!dofEnabled || !efecto) return
    const m = efecto.cocMaterial
    parcharBurbuja(m)
    if (dofTargetRef?.current) {
      dofTargetRef.current.getWorldPosition(dofPunto)
      dofPunto.y += 1.4
      efecto.target?.copy(dofPunto)
    }
    if (m?.uniforms?.focoVista) {
      state.camera.updateMatrixWorld()
      m.uniforms.focoVista.value.copy(dofPunto).applyMatrix4(state.camera.matrixWorldInverse)
      m.uniforms.zonaNitida.value = dofNitida
      if (m.focusRange !== dofRango) m.focusRange = dofRango
    }
    const escala = wallpaperEstado.fase === 'off' ? dofBokehScale : 0
    if (efecto.bokehScale !== escala) efecto.bokehScale = escala
  })

  const godKey = useMemo(
    () => `gr:${godEnabled ? 1 : 0}:${godDensity.toFixed(3)}:${godDecay.toFixed(3)}:${godWeight.toFixed(3)}:${godExposure.toFixed(3)}:${godClampMax.toFixed(3)}:${godSamples}`,
    [godEnabled, godDensity, godDecay, godWeight, godExposure, godClampMax, godSamples],
  )

  // Mobile resolution scale. Bajar (ej. 0.7) si el sitio se siente pesado en
  // teléfono — recorta el fillrate de todo el pipeline de post a cambio de líneas
  // un poco menos nítidas cuando el personaje es grande en pantalla.
  const composerScale = isMobile ? 0.9 : (initialLowPerfRef.current ? 0.65 : 0.8)

  return (
    <>
      {canRenderComposer ? (
      <EffectComposer ref={(c) => { wallpaperEstado.composer = c }} multisampling={0} resolutionScale={composerScale}>
        {/* SMAA disabled in lowPerf and mobile (very expensive) */}
        {!lowPerf && !isMobile && <SMAA />}
        {/* Bloom: disabled on mobile (most expensive multi-pass effect), reduced in lowPerf.
            `boltFlashActive` spikes intensity briefly to sell the lightning flash. */}
        {!isMobile && <Bloom mipmapBlur intensity={(lowPerf ? bloom * 0.6 : bloom) + (boltFlashActive ? 1.2 : 0)} luminanceThreshold={lowPerf ? 0.92 : 0.86} luminanceSmoothing={0.18} />}
        {/* LINEAR (no ACES) — igual que el retrato: colores más saturados/punchy.
            Experimento: el ACES comprimía/desaturaba los skins en la escena. */}
        <ToneMapping mode={ToneMappingMode.LINEAR} />
        {/* Toon ink lines: bordes de crease sobre el buffer de normales (pliegues
            internos parciales tipo planetono/Hi-Fi Rush). Complementa al outline
            de hull (silueta) — se usan AMBOS. Firma visual del personaje: activo en
            TODOS los dispositivos (incl. mobile/iPad/Tesla) vía `edgeInkEnabled`
            (default true). La silueta la da solo el hull, con su grosor medido en
            pantalla (contornoPantalla.js): el borde interno que se le sumaba aquí
            lo engordaba al doble de cerca. */}
        {edgeInkEnabled && (
          <EdgeInkEffect bufferRef={characterNormalTexture} protegerDelBloom oclusion temblor={TINTA.temblor} lejos={TINTA.lejos} thickness={TINTA.px} strength={0.9} threshold={0.3} soft={0.16} color={skinLineColor} />
        )}
        {/* TransitionWarp apagado. La pantalla negra que daba era su shader:
            redeclaraba inputBuffer y vUv, que el pase ya trae, y no compilaba
            (corregido el 2026-11-23; no se ha vuelto a probar montado). */}
        {/* Liquid distortion before color pipeline */}
        {psychoEnabled && (
          <LiquidDistortion
            enabled
            strength={liquidStrength}
            scale={liquidScale}
            speed={liquidSpeed}
            tint={[1.0, 0.25, 0.95]}
            lift={brightness}
            maskCenter={[maskCenterX, maskCenterY]}
            maskRadius={maskRadius}
            maskFeather={maskFeather}
            edgeBoost={edgeBoost}
          />
        )}
        {/* DOF: no en teléfono ni con internet lenta (isMobile = isMobilePerf). No depende de
            lowPerf: la home de escritorio va siempre en degradedMode. */}
        {!isMobile && dofEnabled && (
          <DepthOfField
            ref={dofRef}
            target={dofPunto}
            focusRange={10}
            bokehScale={2}
          />
        )}
        {/* Noise-mask transition (prev->next) with automatic fallback to alpha-mask when no prev texture */}
        {noisePrevTexture ? (
          <NoiseMaskMix
            enabled={noiseMixEnabled}
            prevTex={noisePrevTexture}
            progress={noiseMixProgress}
            edge={0.35}
            speed={1.5}
            noiseTex={noiseTex}
          />
        ) : (
          <NoiseAlphaMask
            enabled={noiseMixEnabled}
            progress={noiseMixProgress}
            edge={0.35}
            speed={1.5}
            noiseTex={noiseTex}
          />
        )}
        {psychoEnabled && (
          <>
            <HueSaturation hue={hue} saturation={saturation} />
            <BrightnessContrast brightness={brightness} contrast={contrast} />
          </>
        )}
        {/* Vignette: kept even in lowPerf (cheap and defines the look) */}
        {!eggActiveGlobal && <Vignette eskil={false} offset={0.15} darkness={vignette} />}
        {/* GodRays: disabled on mobile (expensive raycasting) */}
        {!lowPerf && !isMobile && godEnabled && godSun?.current && (
          <GodRays
            key={godKey}
            sun={godSun.current}
            density={godDensity}
            decay={godDecay}
            weight={godWeight}
            exposure={godExposure}
            clampMax={godClampMax}
            samples={Math.min(godSamples, 40)}
            blendFunction={BlendFunction.SCREEN}
          />
        )}
        {/* DotScreen: kept even in lowPerf (relatively cheap and defines the visual look) */}
        {dotEnabled && (
          <DotScreen
            blendFunction={dotBlendFn}
            angle={dotAngle}
            scale={dotScale * dotDprFactor}
            center={[dotCenterX, dotCenterY]}
            opacity={effectiveDotOpacity}
          />
        )}
        {/* Noise: disabled in lowPerf and mobile (subtle effect, saves a pass).
            VHS rewind pushes it hard regardless (~1.6s) to sell tape grain. */}
        {!lowPerf && !isMobile && <Noise premultiply blendFunction={BlendFunction.SOFT_LIGHT} opacity={noise + (vhsRewindActive ? 0.32 : 0)} />}
        {/* Montados SIEMPRE, inertes hasta que algo los encienda. Ver la nota
            larga arriba: montarlos/desmontarlos es lo que congelaba el rayo. */}
        <primitive object={chromaEffect} dispose={null} />
        <primitive object={glitchEffect} dispose={null} />
        {/* Al final de todo: lo que deja es el color exacto del fondo. */}
        <primitive object={tramaEffect} dispose={null} />
      </EffectComposer>
      ) : null}

      {/* External UI controlled from App.jsx */}
    </>
  )
}


