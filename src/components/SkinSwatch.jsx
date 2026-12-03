import { useRef, useEffect } from 'react'
import { paletaInferno, srgbDeHex } from '../lib/paletaFuego.js'

// Preview ANIMADO del shader de cada skin en el selector (mini-canvas con
// un puerto 2D del look: oil/hologram/void/inferno/slime/gold/pixel/poltergeist).
//
// Arquitectura (post-incidente "Too many active WebGL contexts", que tumbaba
// el canvas principal en prod): UN SOLO contexto WebGL compartido a nivel de
// módulo (singleton, 72x72, nunca se destruye) renderiza el shader; cada
// swatch activo es un <canvas> 2D normal que en su draw(t) del ticker
// compartido pide al singleton que dibuje su modo y luego blitea
// (drawImage) el resultado. N swatches montados = 1 contexto WebGL total,
// no N — los canvas 2D no cuentan contra el límite del navegador.
// Para base/gold-sin-shader o cuando el customizer está cerrado, cae al
// gradiente CSS (`skin.swatch`) y no toca el singleton para nada.

// Ticker compartido: un solo rAF dibuja todos los swatches vivos.
const liveDraws = new Set()
let rafId = null
let startMs = 0
function now() { try { return performance.now() } catch { return 0 } }
function tick() {
  rafId = null
  if (liveDraws.size === 0) return
  const t = (now() - startMs) / 1000
  liveDraws.forEach((fn) => { try { fn(t) } catch { } })
  rafId = requestAnimationFrame(tick)
}
function ensureTicker() {
  if (rafId == null && liveDraws.size > 0) {
    if (!startMs) startMs = now()
    rafId = requestAnimationFrame(tick)
  }
}

const VERT = `
attribute vec2 aPos;
varying vec2 vUv;
void main(){ vUv = aPos * 0.5 + 0.5; gl_Position = vec4(aPos, 0.0, 1.0); }
`

const FRAG = `
precision highp float;
varying vec2 vUv;
uniform float uTime;
uniform int uMode;
uniform vec3 uPal[4]; // las bandas de Inferno, de la variante escogida
vec3 iriPal(float t){ return 0.5 + 0.5*cos(6.28318*(t + vec3(0.0,0.33,0.67))); }
float hash31(vec3 p){ p = fract(p*0.3183099 + vec3(0.1,0.2,0.3)); p *= 17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float vnoise(vec3 p){ vec3 i=floor(p); vec3 f=fract(p); f=f*f*(3.0-2.0*f);
  float a=hash31(i+vec3(0.,0.,0.)),b=hash31(i+vec3(1.,0.,0.)),c=hash31(i+vec3(0.,1.,0.)),d=hash31(i+vec3(1.,1.,0.));
  float e=hash31(i+vec3(0.,0.,1.)),g=hash31(i+vec3(1.,0.,1.)),h=hash31(i+vec3(0.,1.,1.)),k=hash31(i+vec3(1.,1.,1.));
  return mix(mix(mix(a,b,f.x),mix(c,d,f.x),f.y),mix(mix(e,g,f.x),mix(h,k,f.x),f.y),f.z); }
void main(){
  vec2 uv = vUv * 2.0 - 1.0;
  float r = length(uv);
  float fres = clamp(r, 0.0, 1.0);            // fake fresnel (borde del disco)
  float t = uTime;
  vec3 p = vec3(uv*1.4, t*0.12);
  vec3 col = vec3(0.1);
  if (uMode == 1) {
    float flow = sin(uv.y*7.0 + t*1.1)*0.5 + sin(uv.x*5.0 - t*0.8)*0.3;
    col = iriPal(fres*0.7 + flow*0.22 + t*0.03);
  } else if (uMode == 2) {
    float scan = 0.55 + 0.45*sin(uv.y*42.0 - t*7.0);
    col = iriPal(fres*0.4 + 0.55 + t*0.04) * (0.55 + 0.45*scan) + fres*0.3;
  } else if (uMode == 3) {
    vec3 cell = floor(p*14.0);
    float star = step(0.985, hash31(cell));
    float tw = 0.6 + 0.4*sin(t*3.0 + hash31(cell)*30.0);
    col = vec3(0.015,0.0,0.04) + star*tw*vec3(0.7,0.85,1.0);
    col += iriPal(fres*1.2 + t*0.02)*0.12*fres;
  } else if (uMode == 4) {
    // INFERNO — las bandas del fuego (mismo lenguaje que skinShaders modo 4): el
    // centro del disco arde más y un ruido que sube las vuelve lenguas.
    float n = vnoise(vec3(uv.x*2.4, uv.y*1.8 - t*1.4, t*0.35))*0.6
            + vnoise(vec3(uv.x*5.0 + 4.1, uv.y*4.0 - t*2.9, 1.3))*0.3
            + vnoise(vec3(uv*10.0 - vec2(0.0, t*5.5), 2.7))*0.1;
    float k = (1.0 - fres)*1.1 + (n - 0.5)*1.4;
    col = k > 1.32 ? uPal[3] : (k > 1.0 ? uPal[2] : (k > 0.58 ? uPal[1] : uPal[0]));
  } else if (uMode == 5) {
    float mott = vnoise(vec3(uv*4.0, t*0.4));
    vec3 green = vec3(0.05,0.82,0.03);
    vec3 hi = vec3(0.55,1.0,0.28);
    float lz = clamp(mott*0.65 + (1.0-fres)*0.35, 0.0, 1.0);
    col = mix(green, hi, lz*0.6);
    float blob = vnoise(vec3(uv*3.0, t*0.22 + 5.0));
    col = mix(col, green*0.28, smoothstep(0.58,0.16,blob)*0.7);
    col += vec3(0.30,1.0,0.15) * pow(fres,2.5) * 0.9;
  } else if (uMode == 6) {
    // GOLD — oro rico oscuro + sparkles de 4 picos (mismo lenguaje que skinShaders modo 6).
    float shine = pow(0.5 + 0.5*sin(uv.y*7.0 - t*1.8 + fres*5.0), 10.0);
    vec3 gd = vec3(0.24,0.12,0.015), gb = vec3(0.74,0.48,0.045), gh = vec3(1.0,0.79,0.26);
    col = mix(gd, gb, smoothstep(0.0, 0.7, 1.0 - fres));
    col = mix(col, gh, clamp(shine*0.85, 0.0, 1.0));
    vec2 sc = floor(uv*5.0);
    float sr1 = hash31(vec3(sc,0.0)), sr2 = hash31(vec3(sc,7.0)), sr3 = hash31(vec3(sc,3.0));
    vec2 sctr = vec2(0.5) + (vec2(sr1,sr2)-0.5)*0.5;
    vec2 sd = abs(fract(uv*5.0) - sctr) / 0.34;
    float stw = pow(0.5 + 0.5*sin(t*3.0 + sr3*6.2832), 3.0);
    float shas = step(0.74, sr3);
    float star = max(0.0,1.0-(sd.x+sd.y*7.0)) + max(0.0,1.0-(sd.y+sd.x*7.0));
    col += vec3(1.0,0.96,0.78) * star * stw * shas * 1.1;
  } else if (uMode == 7) {
    // PIXEL ART — checker posterizado con glint (mismo lenguaje que skinShaders modo 7).
    float px = 6.0;
    vec2 tex = floor(vUv * px);
    vec2 tc = (tex + 0.5) / px;
    float dith = mod(tex.x + tex.y, 2.0);
    vec3 base = mix(vec3(0.90, 0.23, 0.27), vec3(1.0, 0.72, 0.30), 1.0 - fres);
    float val = max(max(base.r, base.g), base.b);
    vec3 hue = base / max(val, 1e-3);
    float band = pow(0.5 + 0.5*sin((tc.x + tc.y)*5.0 - t*1.6), 18.0);
    val += 0.28 * step(0.60 - dith * 0.25, band);
    val = floor(clamp(val, 0.0, 1.0)*4.0 + dith * 0.5) / 4.0;
    col = clamp(hue * val, 0.0, 1.0);
  } else if (uMode == 8) {
    // POLTERGEIST — verde que se apaga hacia abajo, fresnel verde claro y el
    // pulso del contorno al centro (mismo lenguaje que skinShaders modo 8).
    float h = (uv.y*0.5 + 0.5) * 186.0;
    float alto = smoothstep(0.0, 130.0, h);
    float cyc = fract(t / 4.5);
    float aro = 1.0 - smoothstep(0.06, 0.08, abs(fres - mix(1.1, -0.1, cyc)));
    float pulso = aro * smoothstep(0.0, 0.1, cyc) * (1.0 - smoothstep(0.85, 1.0, cyc));
    vec3 hondo = vec3(0.009, 0.085, 0.05), base = vec3(0.018, 0.16, 0.095), rimC = vec3(0.45, 1.0, 0.60);
    float rimF = smoothstep(0.86, 0.90, fres);
    float grad = smoothstep(0.15, 1.0, fres);
    col = mix(hondo, base, alto);
    col = mix(col, rimC*0.5, grad*0.45);
    col = mix(col, rimC*0.55, rimF*0.6);
    col = mix(col, rimC*0.5, pulso*0.5);
    col += rimC * grad * 0.22 + rimC * rimF * 0.55 + rimC * pulso * 0.3;
    col = pow(col, vec3(1.0/2.2));
  } else if (uMode == 9) {
    // CYBORG — el cromo de caricatura en bandas, con un reflejo que pasea, y manchas
    // de óxido (mismo lenguaje que skinShaders modo 9).
    float ry = uv.y + 0.22*sin(uv.x*2.2 + t*0.6);
    // azul grisáceo, con su línea de brillo en el horizonte
    vec3 met = ry > 0.35 ? vec3(0.70,0.78,0.88) : (ry > 0.03 ? vec3(0.40,0.47,0.57) : (ry > -0.03 ? vec3(0.86,0.91,0.97) : (ry > -0.26 ? vec3(0.11,0.14,0.21) : vec3(0.27,0.32,0.40))));
    float n = vnoise(vec3(uv*2.2, 1.0))*0.55 + vnoise(vec3(uv*5.0 + 3.7, 2.0))*0.3 + vnoise(vec3(uv*12.0 + 9.1, 3.0))*0.15;
    float ox = step(0.62, n), ori = step(0.59, n) - ox;
    vec3 cafe = mix(vec3(0.24,0.085,0.03), vec3(0.42,0.16,0.045), step(0.62, vnoise(vec3(uv*9.0 + 17.0, 4.0))));
    cafe = mix(cafe, vec3(0.70,0.40,0.13), step(0.8, vnoise(vec3(uv*24.0 + 5.0, 5.0))));
    col = mix(mix(met, vec3(0.66,0.27,0.06), ori), cafe, ox);
    col = pow(col, vec3(1.0/2.2));
  }
  gl_FragColor = vec4(col, 1.0);
}
`

const GL_SIZE = 72

// Singleton de módulo: un único contexto WebGL oculto + programa compilado,
// compartido por todos los swatches. Se crea lazy en el primer uso y NUNCA
// se destruye — es 1 contexto permanente para toda la vida de la página,
// sin importar cuántos swatches monten/desmonten.
let shared = null // { canvas, gl, prog, uTime, uMode }
// -Infinity: el primer intento nunca debe quedar bloqueado por el throttle
// (performance.now() arranca en 0 al cargar la página).
let lastCreateAttemptMs = -Infinity
const RECREATE_THROTTLE_MS = 2000

// El programa se linkea en paralelo (KHR_parallel_shader_compile) y se termina de armar hasta que está listo:
// preguntar LINK_STATUS en seguida esperaba la compilación de las nueve skins en el hilo principal (~125 ms en
// el cuadro en que se abría el Inventario, medido el 2026-12-03). Mientras no esté listo, el swatch no se dibuja.
function createShared() {
  const canvas = document.createElement('canvas')
  canvas.width = GL_SIZE
  canvas.height = GL_SIZE
  const gl = canvas.getContext('webgl', {
    preserveDrawingBuffer: true,
    antialias: true,
    alpha: false,
    premultipliedAlpha: false,
  })
  if (!gl) return null
  const parallel = gl.getExtension('KHR_parallel_shader_compile')
  const vs = gl.createShader(gl.VERTEX_SHADER); gl.shaderSource(vs, VERT); gl.compileShader(vs)
  const fs = gl.createShader(gl.FRAGMENT_SHADER); gl.shaderSource(fs, FRAG); gl.compileShader(fs)
  const prog = gl.createProgram(); gl.attachShader(prog, vs); gl.attachShader(prog, fs); gl.linkProgram(prog)
  return { canvas, gl, prog, parallel, pendiente: true }
}

// Termina de armar el programa cuando ya linkeó; si no linkeó, se descarta (se vuelve a intentar con el throttle).
function terminarShared(s) {
  const { gl, prog, parallel } = s
  if (parallel && !gl.getProgramParameter(prog, parallel.COMPLETION_STATUS_KHR)) return false
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { shared = null; return false }
  gl.useProgram(prog)
  const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf)
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
  const aPos = gl.getAttribLocation(prog, 'aPos')
  gl.enableVertexAttribArray(aPos); gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0)
  const uTime = gl.getUniformLocation(prog, 'uTime')
  const uMode = gl.getUniformLocation(prog, 'uMode')
  const uPal = gl.getUniformLocation(prog, 'uPal')
  gl.viewport(0, 0, GL_SIZE, GL_SIZE)
  Object.assign(s, { uTime, uMode, uPal, pendiente: false })
  return true
}

// Devuelve el singleton, recreándolo (con throttle) si el contexto se perdió.
function ensureSharedGL() {
  if (shared && !shared.gl.isContextLost()) return shared
  const t = now()
  // Throttle SIEMPRE (aunque shared sea null): si createShared falla (WebGL
  // no disponible), sin esto reintentaríamos crear un canvas cada frame.
  if (t - lastCreateAttemptMs < RECREATE_THROTTLE_MS) return null
  lastCreateAttemptMs = t
  try {
    shared = createShared()
  } catch {
    shared = null
  }
  return shared
}

// Dibuja `mode` en el instante `t` sobre el contexto GL compartido y lo
// bitea al canvas 2D del swatch. GL draw + drawImage ocurren en la misma
// tarea (mismo tick del ticker) → el buffer del frame recién dibujado está
// garantizado ahí (y preserveDrawingBuffer:true es cinturón extra).
function drawSharedInto(ctx2d, w, h, mode, t) {
  const s = ensureSharedGL()
  if (!s) return
  if (s.pendiente && !terminarShared(s)) return
  try {
    s.gl.viewport(0, 0, GL_SIZE, GL_SIZE)
    s.gl.useProgram(s.prog)
    s.gl.uniform1f(s.uTime, t)
    s.gl.uniform1i(s.uMode, mode)
    if (mode === 4 && s.uPal) s.gl.uniform3fv(s.uPal, paletaInferno().flatMap(srgbDeHex))
    s.gl.drawArrays(s.gl.TRIANGLES, 0, 3)
    ctx2d.clearRect(0, 0, w, h)
    ctx2d.drawImage(s.canvas, 0, 0, w, h)
  } catch { }
}

/** Crea el contexto y manda a compilar su programa antes de que se abra el Inventario (App, ya en la home). */
export function precalentarMuestras() {
  try { ensureSharedGL() } catch { }
}

export default function SkinSwatch({ skin, active = false }) {
  const mode = skin?.type === 'shader' ? (skin.shaderMode || 0) : 0
  const useGL = active && mode > 0
  const canvasRef = useRef(null)

  useEffect(() => {
    if (!useGL) return
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx2d = canvas.getContext('2d')
    if (!ctx2d) return
    const draw = (t) => { drawSharedInto(ctx2d, canvas.width, canvas.height, mode, t) }
    liveDraws.add(draw)
    ensureTicker()
    return () => { liveDraws.delete(draw) }
  }, [useGL, mode])

  if (!useGL) {
    return <span className="absolute inset-0 rounded-full" style={{ background: skin?.swatch }} aria-hidden />
  }
  return <canvas ref={canvasRef} width={72} height={72} className="absolute inset-0 w-full h-full rounded-full" aria-hidden />
}
