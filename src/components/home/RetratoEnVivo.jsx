import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { retrato, COLOR_PERSONAJE } from '../../lib/retratoDialogo.js'
import { medirContorno } from '../../lib/contornoPantalla.js'
import { toonPisoGlobal } from '../../lib/toonBanding.js'

// El retrato en vivo de quien habla en los diálogos de cine (lib/retratoDialogo.js; Oscar, 2026-12-01).
// Antes del composer, una segunda cámara graba de frente y de tres cuartos al personaje que habla, solo a él
// (una capa propia: CAPA), en un render target del mismo tipo que los del composer, así sus materiales usan
// los programas que ya existen y no compila nada. Luego se pinta, con la trama del sitio en su color de
// fondo, en una esquina del canvas y se copia al <canvas> del marco del diálogo (drone/RetratoDialogo.jsx),
// que va encima de la caja de texto; el composer pinta la escena encima de esa esquina en el mismo cuadro,
// así nunca se ve. (Pintado directo en el canvas de la escena quedaría detrás de la caja: el DOM va arriba.)
// Mientras graba, la luz principal se pone de frente al retrato (como con Skulley aislado en Customize) y
// el grosor de los contornos se mide para esta cámara; después todo regresa.
//
// Va montado desde el warm-up y no se desmonta; sin diálogo no hace nada.

const CAPA = 7
const FOV = 24
// por personaje: `encuadre`, lo alto que se ve en el mundo alrededor de su cara; `baja`, cuánto baja el punto
// al que ve la cámara (fracción del encuadre, para que entren los hombros); `sube`, cuánto más arriba va la
// cámara; `alza`, cuánto sube el centro de su cara (en el mundo); `giro`, los grados de tres cuartos (todos
// ven hacia la derecha, hacia su texto)
const ENCUADRE = {
  skulley: { encuadre: 1.6, baja: 0.1, sube: 0.05, alza: 0.3, giro: 24 },
  argus: { encuadre: 2.05, baja: 0.12, sube: 0.05, alza: 0.12, giro: 22 },
  madre: { encuadre: 1.75, baja: 0, sube: 0.12, alza: 0, giro: 20 },
  alien: { encuadre: 1.55, baja: 0.12, sube: 0.05, alza: 0, giro: 24 },
}
const PUNTO_CSS = 7        // el paso de la trama del fondo
const PISO_RETRATO = 0.35  // lo más oscuro de la sombra mientras se graba (el de Skulley aislado)
const TOPE = 640           // el lado más grande del retrato, en pixeles

const BLIT_VERT = /* glsl */`
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`
const BLIT_FRAG = /* glsl */`
uniform sampler2D tRetrato;
uniform vec2 uTam;        // el lienzo del marco (px CSS)
uniform vec3 uColor;      // sRGB
uniform float uPunto;
varying vec2 vUv;

vec3 aSrgb(vec3 c) {
  return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
}
void main() {
  // la trama del sitio en el color del personaje: puntos más oscuros a 45°, más grandes abajo
  vec2 l = vec2(vUv.x - 0.5, 0.5 - vUv.y) * uTam;
  vec2 g = mat2(0.7071, -0.7071, 0.7071, 0.7071) * l / uPunto;
  vec2 f = fract(g) - 0.5;
  float abajo = 1.0 - vUv.y;
  float radio = mix(0.12, 0.4, abajo * abajo);
  float punto = 1.0 - smoothstep(radio - 0.06, radio + 0.06, length(f));
  vec3 fondo = mix(uColor, uColor * 0.72, punto);
  // el retrato (lineal, premultiplicado sobre transparente): el tone mapping LINEAR del composer recorta
  vec4 r = texture2D(tRetrato, vUv);
  vec3 rc = clamp(r.rgb, 0.0, 1.0);
  vec3 col = r.a > 0.001 ? aSrgb(rc / r.a) * r.a : vec3(0.0);
  gl_FragColor = vec4(col + fondo * (1.0 - r.a), 1.0);
}
`

const _cabeza = new THREE.Vector3()
const _frente = new THREE.Vector3()
const _centro = new THREE.Vector3()
const _pos = new THREE.Vector3()
const _mira = new THREE.Vector3()
const _dir = new THREE.Vector3()
const _der = new THREE.Vector3()
const _arriba = new THREE.Vector3(0, 1, 0)
const _luzPos = new THREE.Vector3()
const _luzObj = new THREE.Vector3()
const _clear = new THREE.Color()
// el color del personaje en sRGB, como lo escribe el CSS (THREE.Color lo pasaría a lineal)
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)

export default function RetratoEnVivo() {
  const gl = useThree((s) => s.gl)
  const scene = useThree((s) => s.scene)
  const size = useThree((s) => s.size)

  const recursos = useMemo(() => {
    const rt = new THREE.WebGLRenderTarget(64, 64, { type: THREE.HalfFloatType, depthBuffer: true, samples: 4 })
    const camara = new THREE.PerspectiveCamera(FOV, 1, 0.1, 60)
    camara.layers.set(CAPA)
    const material = new THREE.ShaderMaterial({
      vertexShader: BLIT_VERT,
      fragmentShader: BLIT_FRAG,
      uniforms: {
        tRetrato: { value: rt.texture },
        uTam: { value: new THREE.Vector2(1, 1) },
        uColor: { value: new THREE.Vector3(1, 1, 1) },
        uPunto: { value: PUNTO_CSS },
      },
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    })
    const blit = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material)
    blit.frustumCulled = false
    const escenaBlit = new THREE.Scene()
    escenaBlit.add(blit)
    const camBlit = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)
    return { rt, camara, material, escenaBlit, camBlit }
  }, [])

  // el programa de la esquina se compila ya, contra la pantalla (es donde se pinta)
  useEffect(() => {
    const antes = gl.getRenderTarget()
    try {
      gl.setRenderTarget(null)
      gl.compile(recursos.escenaBlit, recursos.camBlit)
    } catch { }
    gl.setRenderTarget(antes)
    return () => {
      recursos.rt.dispose()
      recursos.material.dispose()
      recursos.escenaBlit.children[0].geometry.dispose()
    }
  }, [gl, recursos])

  const st = useRef({ q: null, cuadros: 0, ms: 0 })

  // prioridad 0.9: después de lo que posa a los personajes y antes del composer (1), que pinta la escena
  // encima de la esquina donde se arma el retrato
  useFrame(() => {
    const e = st.current
    const lienzo = retrato.lienzo
    const q = retrato.mostrado
    if (!lienzo || !lienzo.isConnected || !q) { e.q = null; return }
    const p = retrato.personajes[q]
    if (!p?.raiz) return
    if (e.q !== q) { e.q = q; e.cuadros = 0 }
    // se graba un cuadro sí y otro no: dibujar al personaje es lo que cuesta, y en un marco chico 30 cuadros
    // por segundo se leen igual de vivos
    const grabar = e.cuadros % 2 === 0
    if (e.cuadros % 30 === 0) {
      // solo él (los demás salen de la capa: si no, el que se grabó antes se cuela cuando pasa enfrente), con
      // todas las luces de la escena, también las que van dentro de un personaje (si cambia cuántas luces ve,
      // three recompila)
      for (const [quien, d] of Object.entries(retrato.personajes)) {
        const raiz = d.raiz
        if (!raiz) continue
        const es = quien === q
        raiz.traverse((o) => { if (o.isLight) return; if (es) o.layers.enable(CAPA); else o.layers.disable(CAPA) })
      }
      scene.traverse((o) => { if (o.isLight) o.layers.enable(CAPA) })
    }
    e.cuadros += 1
    if (!grabar) return
    const wCss = lienzo.clientWidth
    const hCss = lienzo.clientHeight
    if (wCss < 4 || hCss < 4) return
    const t0 = import.meta.env.DEV ? performance.now() : 0

    const { rt, camara, material } = recursos
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    const k = Math.min(1, TOPE / (Math.max(wCss, hCss) * dpr))
    const rw = Math.max(16, Math.round(wCss * dpr * k))
    const rh = Math.max(16, Math.round(hCss * dpr * k))
    if (lienzo.width !== rw || lienzo.height !== rh) { lienzo.width = rw; lienzo.height = rh }
    if (rt.width !== rw || rt.height !== rh) rt.setSize(rw, rh)

    // la cámara: de frente a su cara, de tres cuartos hacia su texto
    const enc = ENCUADRE[q] || ENCUADRE.skulley
    p.cabeza(_cabeza)
    _cabeza.y += enc.alza || 0
    p.frente(_frente)
    _frente.y = 0
    if (_frente.lengthSq() < 1e-6) _frente.set(0, 0, 1)
    _frente.normalize().applyAxisAngle(_arriba, (-enc.giro * Math.PI) / 180)
    const dist = enc.encuadre / (2 * Math.tan((FOV * Math.PI) / 360))
    _pos.copy(_cabeza).addScaledVector(_frente, dist)
    _pos.y += enc.sube * enc.encuadre
    _mira.copy(_cabeza)
    _mira.y -= enc.baja * enc.encuadre
    camara.aspect = rw / rh
    camara.position.copy(_pos)
    camara.lookAt(_mira)
    camara.updateProjectionMatrix()
    camara.updateMatrixWorld()

    // guardar lo que se toca
    const fondo = scene.background
    const autoClear = gl.autoClear
    const antesRT = gl.getRenderTarget()
    gl.getClearColor(_clear)
    const clearAlfa = gl.getClearAlpha()
    const piso = toonPisoGlobal.value
    const luz = retrato.luz
    if (luz?.luz) { _luzPos.copy(luz.luz.position); _luzObj.copy(luz.objetivo.position) }
    const contornos = p.contornos || []
    const grosores = contornos.map((u) => u.value)

    try {
      // la luz de frente al retrato (la de Skulley aislado, relativa a esta cámara)
      if (luz?.luz) {
        camara.getWorldDirection(_dir)
        _der.crossVectors(_dir, _arriba).normalize()
        luz.luz.position.copy(_cabeza).addScaledVector(_dir, -7).addScaledVector(_der, 1.4).addScaledVector(_arriba, 5)
        luz.objetivo.position.copy(_cabeza)
        luz.luz.updateMatrixWorld()
        luz.objetivo.updateMatrixWorld()
      }
      toonPisoGlobal.value = PISO_RETRATO
      if (contornos.length && p.centro) {
        p.centro(_centro)
        for (const u of contornos) medirContorno(u, camara, { width: wCss, height: hCss }, dpr * k, _centro, p.alto)
      }
      scene.background = null
      gl.autoClear = false
      gl.setRenderTarget(rt)
      gl.setClearColor(0x000000, 0)
      gl.clear(true, true, false)
      gl.render(scene, camara)

      // la esquina de abajo a la izquierda del canvas: el fondo con su trama y el retrato encima, y de ahí al
      // lienzo del marco (en este mismo cuadro: el canvas no guarda su imagen)
      const u = material.uniforms
      u.uTam.value.set(wCss, hCss)
      u.uColor.value.fromArray(rgb(COLOR_PERSONAJE[q] || '#ffffff'))
      u.uPunto.value = PUNTO_CSS
      const pr = gl.getPixelRatio()
      gl.setRenderTarget(null)
      gl.setViewport(0, 0, rw / pr, rh / pr)
      gl.setScissor(0, 0, rw / pr, rh / pr)
      gl.setScissorTest(true)
      gl.render(recursos.escenaBlit, recursos.camBlit)
      const lado = gl.domElement
      lienzo.getContext('2d').drawImage(lado, 0, lado.height - rh, rw, rh, 0, 0, rw, rh)
    } finally {
      gl.setScissorTest(false)
      gl.setViewport(0, 0, size.width, size.height)
      scene.background = fondo
      toonPisoGlobal.value = piso
      contornos.forEach((u, i) => { u.value = grosores[i] })
      if (luz?.luz) {
        luz.luz.position.copy(_luzPos)
        luz.objetivo.position.copy(_luzObj)
        luz.luz.updateMatrixWorld()
        luz.objetivo.updateMatrixWorld()
      }
      gl.setClearColor(_clear, clearAlfa)
      gl.autoClear = autoClear
      gl.setRenderTarget(antesRT)
    }
    if (import.meta.env.DEV) e.ms = performance.now() - t0
  }, 0.9)

  useEffect(() => {
    if (!import.meta.env.DEV) return undefined
    window.__retratoEnVivo = { st: st.current, recursos, ENCUADRE }
    return () => { delete window.__retratoEnVivo }
  }, [recursos])

  return null
}
