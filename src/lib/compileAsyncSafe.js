// Reemplazo de `gl.compileAsync(scene, camera)` para los warm-ups.
//
// El de three (r182) revisa cada material en un setTimeout propio con
// `properties.get(material).currentProgram.isReady()`. Si el material se
// desecha mientras espera (React desmonta, el desarme o la skin cambian
// materiales), `currentProgram` queda undefined y truena DENTRO de ese
// setTimeout: el try/catch de quien llama no lo ve, sale como "Uncaught
// TypeError ... reading 'isReady'" y la promesa nunca resuelve. Todo lo que
// venía después del await (el pre-pase del warm-up) se perdía sin aviso.
//
// Mismo ciclo que three, pero un material sin programa cuenta como listo y hay
// un tope de tiempo para que el warm-up siga aunque algo se atore.
//
// `target`: compilar con un render target puesto. La llave del programa de
// three depende de a dónde se dibuja: contra la pantalla lleva el tone mapping
// del renderer y salida sRGB; dentro de un render target, sin tone mapping y
// lineal. Una escena que pasa por un EffectComposer siempre se dibuja en su
// buffer, así que compilar contra la pantalla daba programas que nadie usaba y
// el primer cuadro real compilaba los buenos de golpe (medido el 2026-11-10).
// Cualquier render target que no sea de XR da la misma llave.
//
// `targetScene`: la escena donde se va a dibujar `scene` (que entonces puede ser
// algo suelto, fuera de ella). Sus luces entran a la llave del programa, también
// en materiales sin luz.
// gl.compile de golpe arma todos los programas en un solo cuadro: el JS de three que escribe cada shader (con los
// onBeforeCompile del sitio) costaba ~16 ms por programa, y 82 programas eran 1.3 s congelados detrás de la tienda
// en una entrada directa (medido el 2026-12-03 en el Brave de Oscar, en un estado lento de la laptop).
// `compilarPorPartes` compila objeto por objeto lo que todavía no tiene programa y cede el cuadro cada
// `presupuestoMs`; después, compileAsyncSafe de la escena entera ya solo encuentra programas hechos. Cada objeto se
// compila con su escena como `targetScene`, así entran las mismas luces y la llave es la misma; se salta lo que
// lleva una luz adentro (three la contaría dos veces y la llave cambiaría): eso lo agarra el compileAsyncSafe.
const conLuz = (o) => { let l = false; o.traverse((c) => { if (c.isLight) l = true }); return l }
export const sinPrograma = (gl, m) => { try { return !gl.properties.get(m).programs } catch { return false } }
const dibujable = (o) => (o.isMesh || o.isPoints || o.isLine || o.isSprite) && o.material

export function compilarObjeto(gl, objeto, camera, escena, target = null) {
  const prev = gl.getRenderTarget()
  if (target) gl.setRenderTarget(target)
  try { gl.compile(objeto, camera, escena) } catch { } finally { if (target) gl.setRenderTarget(prev) }
}

/** ¿Hay en `scene` algo que nunca se ha compilado? Recorre sin compilar nada. */
export function hayPendientes(gl, scene) {
  let hay = false
  scene.traverse((o) => { if (!hay && dibujable(o) && [].concat(o.material).some((m) => m && sinPrograma(gl, m))) hay = true })
  return hay
}

// `escena`: dónde se va a dibujar (sus luces entran a la llave); por omisión, `scene` misma.
export async function compilarPorPartes(gl, scene, camera, target, siguiente, cancelado = () => false, presupuestoMs = 8, escena = scene) {
  const objetos = []
  scene.traverse((o) => { if (dibujable(o) && !conLuz(o)) objetos.push(o) })
  let desde = performance.now()
  for (const o of objetos) {
    if (cancelado()) return false
    if (![].concat(o.material).some((m) => m && sinPrograma(gl, m))) continue
    compilarObjeto(gl, o, camera, escena, target)
    if (performance.now() - desde > presupuestoMs) {
      await siguiente()
      desde = performance.now()
    }
  }
  return !cancelado()
}

export function compileAsyncSafe(gl, scene, camera, timeoutMs = 10000, target = null, targetScene = null) {
  const prevTarget = gl.getRenderTarget()
  if (target) gl.setRenderTarget(target)
  let materials
  try { materials = gl.compile(scene, camera, targetScene) } finally { if (target) gl.setRenderTarget(prevTarget) }
  const deadline = performance.now() + timeoutMs
  return new Promise((resolve) => {
    const check = () => {
      materials.forEach((material) => {
        try {
          const program = gl.properties.get(material).currentProgram
          if (!program || program.isReady()) materials.delete(material)
        } catch {
          materials.delete(material)
        }
      })
      if (materials.size === 0 || performance.now() > deadline) {
        resolve(scene)
        return
      }
      setTimeout(check, 10)
    }
    if (gl.extensions.get('KHR_parallel_shader_compile') !== null) check()
    else setTimeout(check, 10)
  })
}
