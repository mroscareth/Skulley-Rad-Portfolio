import { useMemo, useRef, useEffect } from 'react'
import { useThree, useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { characterNormalTexture } from '../../lib/toonInkBuffer.js'
import { compileAsyncSafe } from '../../lib/compileAsyncSafe.js'

// Grupos que no entran al buffer de normales (three no dibuja un material invisible).
export const SIN_TINTA = new THREE.MeshBasicMaterial({ visible: false })
// Lo que tapa al personaje y cuelga de él (`userData.ocluyeTinta`: la cobija de la siesta) entra
// solo en profundidad y antes que él: donde lo tapa queda el fondo y ahí no hay tinta.
export const SOLO_PROFUNDIDAD = new THREE.MeshBasicMaterial({ colorWrite: false })

// Renderiza SOLO los meshes del personaje a un render target con normales
// geométricas (MeshNormalMaterial, respeta skinning). EdgeInk (PostFX) lee esta
// textura para entintar los creases del personaje sin tocar el resto de la
// escena. Corre con priority 0 → antes que el EffectComposer (priority 1).
// `target`: holder donde publicar la textura/escala (characterNormalTexture por
// defecto; el retrato pasa portraitNormalTexture).
// `fixedScale`: si true, scale=1 siempre (framing constante, ej. retrato ortho)
// → sin declutter por distancia.
// `allMeshes`: si true, mete TODOS los meshes (no solo skinned/piezas) al
// normal-pass — para modelos estáticos como los housebirds.
// `resolutionScale`: factor sobre la resolución del canvas para el FBO de
// normales (1 = full canvas*dpr). En mobile el EffectComposer ya compone a 0.5
// (ver PostFX), así que renderizar este pass a full res es trabajo desperdiciado
// — bajarlo a ~0.6 recorta el fillrate del pass extra del personaje sin que se
// note en las ink lines (el threshold del Laplaciano es dinámico y el resultado
// se re-muestrea al escalar del composer de todos modos).
// `otros`: función que da las raíces de los demás personajes (Argus, el drone, el alien) para que entren al mismo
// buffer (Oscar, 2026-12-02: sin casco, como Skulley; su silueta y sus pliegues son la tinta). De ellos entran sus
// mallas con esqueleto que no son casco (`_outline`, `_contorno`). `profundidad`: el buffer guarda su profundidad
// (`target.depth`), con la que EdgeInk no entinta lo que tapa la escena y apaga la tinta a lo lejos.
const esCasco = (o) => Boolean(o.name) && (o.name.endsWith('_outline') || o.name.endsWith('_contorno'))
const seVe = (o) => { for (let p = o; p; p = p.parent) if (!p.visible) return false; return true }

export default function CharacterNormalPass({ playerRef, enabled = true, target = characterNormalTexture, fixedScale = false, allMeshes = false, nearest = false, prewarm = false, resolutionScale = 1, otros = null, profundidad = false }) {
  const { gl, camera, size, scene } = useThree()

  const fbo = useMemo(() => {
    // NearestFilter: el fondo queda en 0 limpio (sin blend bilineal con la
    // geometría en la silueta) → el EdgeInk detecta bien el borde de silueta y
    // su maskSilhouette puede excluirla sin dibujar la doble línea.
    const filter = nearest ? THREE.NearestFilter : THREE.LinearFilter
    const rt = new THREE.WebGLRenderTarget(1, 1, {
      minFilter: filter,
      magFilter: filter,
      type: THREE.UnsignedByteType,
      depthBuffer: true,
    })
    if (profundidad) rt.depthTexture = new THREE.DepthTexture(1, 1)
    return rt
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nearest, profundidad])
  // `target.captura` ({ w, h }): una captura (el wallpaper del teléfono) dibuja
  // un cuadro más grande que el canvas y el buffer la sigue ese cuadro.
  const tamRef = useRef([2, 2])
  useEffect(() => {
    const dpr = gl.getPixelRatio()
    const rs = THREE.MathUtils.clamp(resolutionScale, 0.25, 1)
    tamRef.current = [Math.max(2, Math.floor(size.width * dpr * rs)), Math.max(2, Math.floor(size.height * dpr * rs))]
    fbo.setSize(tamRef.current[0], tamRef.current[1])
  }, [fbo, gl, size, resolutionScale])
  useEffect(() => () => { try { fbo.dispose() } catch { } }, [fbo])

  // Materiales normales por-mesh (cada SkinnedMesh compila su skinning). Una
  // malla con `userData.sinTinta` (nombres de material) deja fuera esos grupos:
  // las agujetas de los tenis se llenaban de líneas y no se veía el detalle
  // (Oscar); sin ellas en el buffer, debajo queda la lengüeta, lisa.
  const normalMats = useRef(new Map())
  const normalDe = (o) => {
    let nm = normalMats.current.get(o)
    if (nm) return nm
    nm = new THREE.MeshNormalMaterial()
    const sin = o.userData?.sinTinta
    if (sin && Array.isArray(o.material)) {
      const una = nm
      nm = o.material.map((m) => (sin.includes(m?.name) ? SIN_TINTA : una))
    }
    normalMats.current.set(o, nm)
    return nm
  }
  useEffect(() => () => {
    try { normalMats.current.forEach((m) => { for (const x of [].concat(m)) if (x !== SIN_TINTA) x.dispose() }) } catch { }
    normalMats.current.clear()
  }, [])

  const _clearColor = useRef(new THREE.Color())
  const vacioRef = useRef(false)
  const _footPos = useRef(new THREE.Vector3())
  const _headPos = useRef(new THREE.Vector3())

  // PREWARM: compila los materiales del pase (las normales con skinning, la marca del casco, lo que solo va en
  // profundidad) del personaje y de los `otros` DURANTE el preloader, antes de que entren al pase por primera vez.
  // Sin esto se compilaban en el cuadro del aterrizaje → freeze brutal al tocar el piso. El frameloop de R3F está
  // pausado en el preloader, por eso usamos rAF del browser (no useFrame). Se compila contra el buffer del pase:
  // la llave del programa cambia entre la pantalla y un render target (tone mapping y salida, ver
  // compileAsyncSafe), y compilado contra la pantalla daba programas que nadie usaba y el pre-pase de la home los
  // volvía a compilar de golpe (~418 ms en un cuadro, medido el 2026-12-03). En paralelo (compileAsyncSafe); la
  // promesa queda en `target.precalentado` para quien quiera esperarla (los visores de la tienda).
  const didPrewarmRef = useRef(false)
  useEffect(() => {
    if (!prewarm || didPrewarmRef.current) return
    let raf = 0
    let tries = 0
    let vivo = true
    const run = () => {
      if (!vivo) return
      const root = playerRef?.current
      let hasBody = false
      if (root) {
        root.traverse((o) => {
          if (o.isSkinnedMesh || o.userData?.__disassembleOwned || (allMeshes && o.isMesh)) hasBody = true
        })
      }
      if (!hasBody) {
        if (tries++ < 900) raf = requestAnimationFrame(run)
        return
      }
      didPrewarmRef.current = true
      const restore = []
      const cambiar = (o, m) => { restore.push([o, o.material]); o.material = m }
      root.traverse((o) => {
        if (!(o.isMesh || o.isSkinnedMesh || o.isInstancedMesh)) return
        if (o.userData?.ocluyeTinta) return cambiar(o, SOLO_PROFUNDIDAD)
        const casco = esCasco(o)
        if (casco && o.userData?.marcaContorno) return cambiar(o, o.userData.marcaContorno)
        if (!casco && (allMeshes || o.isSkinnedMesh)) cambiar(o, normalDe(o))
      })
      const demas = otros ? otros().filter((r) => r && r !== root) : []
      for (const r of demas) {
        r.traverse((o) => { if (o.isSkinnedMesh && !esCasco(o)) cambiar(o, normalDe(o)) })
      }
      // Cada raíz con sus propias luces (targetScene = ella misma): el pase la dibuja sola (`gl.render(root)`) y la
      // llave de un programa lleva cuántas luces hay aunque el material no use luz. Con las de toda la escena (como
      // hasta el 2026-12-03) salían otros programas, que nadie usaba. gl.compile corre en la llamada; lo demás espera
      // su link en paralelo.
      const promesas = []
      for (const r of [root, ...demas]) {
        try { promesas.push(compileAsyncSafe(gl, r, camera, 10000, fbo)) } catch { }
      }
      for (let i = restore.length - 1; i >= 0; i -= 1) restore[i][0].material = restore[i][1]
      target.precalentado = Promise.all(promesas)
    }
    raf = requestAnimationFrame(run)
    return () => { vivo = false; try { cancelAnimationFrame(raf) } catch { } }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prewarm, playerRef, gl, camera, scene, fbo])

  // Altura aprox del personaje en mundo (para medir su tamaño en pantalla).
  const CHAR_WORLD_HEIGHT = 3.5
  // Altura en píxeles a la que el ink va a grosor/detalle base (≈ close-up).
  // KNOB: súbelo para que el ink solo se vea muy de cerca; bájalo para verlo
  // a más distancia.
  const REF_PX = 480

  // Priority 0.5: corre DESPUÉS de movimiento/cámara (priority 0) y ANTES del
  // EffectComposer (priority 1) → el normal-buffer usa la misma pose/cámara que
  // el render final (evita el "fantasma" duplicado al caminar).
  useFrame(() => {
    const root = playerRef?.current
    if (!enabled || !root) return
    const demas = otros ? otros().filter((r) => r && r !== root && seVe(r)) : []
    // oculto (el Inventario, la transformación del final): el buffer queda vacío; si no, la tinta seguía
    // dibujando el contorno del último cuadro en que se vio (Oscar, 2026-11-26)
    if (!root.visible && !demas.length) {
      if (!vacioRef.current) {
        const prev = gl.getRenderTarget()
        const prevAlpha = gl.getClearAlpha()
        _clearColor.current.copy(gl.getClearColor(new THREE.Color()))
        gl.setRenderTarget(fbo)
        gl.setClearColor(0x000000, 0)
        gl.clear(true, true, true)
        gl.setRenderTarget(prev)
        gl.setClearColor(_clearColor.current, prevAlpha)
        vacioRef.current = true
      }
      return
    }
    vacioRef.current = false

    // Escala por TAMAÑO EN PANTALLA del personaje (robusto, sin adivinar
    // distancia/FOV). Chico en pantalla → escala baja → limpieza agresiva.
    if (fixedScale) {
      target.scale = 1
    } else {
      try {
        root.getWorldPosition(_footPos.current)
        _headPos.current.copy(_footPos.current); _headPos.current.y += CHAR_WORLD_HEIGHT
        _footPos.current.project(camera)
        _headPos.current.project(camera)
        const pxHeight = Math.abs(_headPos.current.y - _footPos.current.y) * 0.5 * size.height
        target.scale = THREE.MathUtils.clamp(pxHeight / REF_PX, 0.2, 1.0)
      } catch { }
    }

    // Swap a normal material en los meshes del CUERPO (skinned, no-outline);
    // oculta todo lo demás (outline, orb, voxel, bolt) para aislar al personaje.
    const restore = []
    root.traverse((o) => {
      if (!o) return
      const renderable = o.isMesh || o.isSkinnedMesh || o.isInstancedMesh
      if (!renderable) return
      const isOutline = o.name && o.name.endsWith('_outline')
      // ¿es pieza del disassemble? (el flag puede estar en el mesh o en un grupo
      // ancestro, ej. headGroup/eyeGroup). Caminamos hacia arriba unos niveles.
      let isPiece = false
      for (let p = o, hops = 0; p && hops < 6; p = p.parent, hops += 1) {
        if (p.userData?.__disassembleOwned === true) { isPiece = true; break }
      }
      // Cuerpo skinned (personaje armado) O piezas rígidas → al normal-pass.
      // PERO si el mesh está casi transparente (orb mode usa applyModelOpacity(0)
      // → opacity ~0 con visible=true), lo OCULTAMOS: así en modo esfera no se
      // entinta el personaje oculto. Las piezas del disassemble tienen opacity 1.
      const mat0 = Array.isArray(o.material) ? o.material[0] : o.material
      const effOpacity = mat0 && typeof mat0.opacity === 'number' ? mat0.opacity : 1
      const isBody = !isOutline && effOpacity > 0.1 && (allMeshes || o.isSkinnedMesh || isPiece)
      // El hull de color trae su marca (negro, alfa 1, sin profundidad: el cuerpo
      // la tapa adentro de la silueta, igual que en la escena). En el buffer queda
      // como un anillo de rgb 0 con alfa, que EdgeInk distingue del fondo (alfa 0).
      const marca = isOutline && o.userData?.marcaContorno
      if (o.userData?.ocluyeTinta) {
        restore.push([o, 'mat', o.material])
        restore.push([o, 'orden', o.renderOrder])
        o.material = SOLO_PROFUNDIDAD
        o.renderOrder = -100
      } else if (marca) {
        restore.push([o, 'mat', o.material])
        o.material = marca
      } else if (isBody) {
        restore.push([o, 'mat', o.material])
        o.material = normalDe(o)
      } else {
        restore.push([o, 'vis', o.visible])
        o.visible = false
      }
    })

    const cap = target.captura
    const [fw, fh] = cap ? [cap.w, cap.h] : tamRef.current
    if (fbo.width !== fw || fbo.height !== fh) fbo.setSize(fw, fh)

    // los demás personajes: sus mallas con esqueleto que no son casco, con normales; lo demás (el "!", el fuego de
    // la turbina, el escudo) oculto
    for (const r of demas) {
      r.traverse((o) => {
        if (!(o.isMesh || o.isSkinnedMesh || o.isInstancedMesh || o.isPoints || o.isLine || o.isSprite)) return
        const mat0 = Array.isArray(o.material) ? o.material[0] : o.material
        const op = mat0 && typeof mat0.opacity === 'number' ? mat0.opacity : 1
        if (o.isSkinnedMesh && !esCasco(o) && op > 0.1) {
          restore.push([o, 'mat', o.material])
          o.material = normalDe(o)
        } else {
          restore.push([o, 'vis', o.visible])
          o.visible = false
        }
      })
    }

    const prevTarget = gl.getRenderTarget()
    const prevAutoClear = gl.autoClear
    _clearColor.current.copy(gl.getClearColor(new THREE.Color()))
    const prevAlpha = gl.getClearAlpha()
    gl.setRenderTarget(fbo)
    gl.autoClear = false
    gl.setClearColor(0x000000, 0)
    gl.clear(true, true, true)
    if (root.visible) { try { gl.render(root, camera) } catch { } }
    for (const r of demas) { try { gl.render(r, camera) } catch { } }
    gl.setRenderTarget(prevTarget)
    gl.setClearColor(_clearColor.current, prevAlpha)
    gl.autoClear = prevAutoClear

    // Restaurar materiales/visibilidad.
    for (let i = 0; i < restore.length; i += 1) {
      const [o, type, val] = restore[i]
      if (type === 'mat') o.material = val
      else if (type === 'orden') o.renderOrder = val
      else o.visible = val
    }

    target.current = fbo.texture
    target.depth = fbo.depthTexture || null
  }, 0.5)

  return null
}
