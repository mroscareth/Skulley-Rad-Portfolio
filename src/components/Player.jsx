import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { useGLTF, useAnimations } from '@react-three/drei'
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js'
import * as THREE from 'three'
import useKeyboard from './useKeyboard.js'
import { playSfx, preloadSfx } from '../lib/sfx.js'
import { wallpaperEstado } from '../lib/wallpaperEscritorio.js'
import SpeechBubble3D from './SpeechBubble3D.jsx'
import ChargeBar3D from './ChargeBar3D.jsx'
import KickSwoosh from './fx/KickSwoosh.jsx'
import KickAimIndicator, { KICK_HALF_ANGLE, kickReachFor } from './fx/KickAimIndicator.jsx'
import KickTrajectory from './fx/KickTrajectory.jsx'
import LaserTarget from './fx/LaserTarget.jsx'
import LaserBeam from './fx/LaserBeam.jsx'
import LaserInhale from './fx/LaserInhale.jsx'
import { kickChargeLive, setKickCharging } from '../lib/kickChargeLive.js'
import { startKickChargeSound, updateKickChargeSound, stopKickChargeSound } from '../lib/kickChargeSound.js'
import useSpeechBubbles from './useSpeechBubbles.js'
import { extendGLTFLoaderKTX2, detectKTX2Support } from '../lib/ktx2Setup.js'
import LightningBolt from './fx/LightningBolt.jsx'
import { playFootstep, playOrbKick, playLaserBlast, playFireballShot, startLaserCharge, updateLaserCharge, stopLaserCharge } from '../lib/homeSounds.js'
import { makeHullTinta } from '../lib/makeHullOutline.js'
import { crearUniformContorno, medirContorno, glslContorno, CASCO_PERSONAJES, crearUniformTinta, medirTinta } from '../lib/contornoPantalla.js'
import { applyToonBanding } from '../lib/toonBanding.js'
import { KICK_BONES, KICK_A, KICK_B, KICK_ROOT_A, KICK_ROOT_B } from '../lib/kickPose.js'
import {
  LASER_BONES, LASER_CERCA, LASER_LEJOS, LASER_RETROCESO,
  LASER_ROOT_CERCA, LASER_ROOT_LEJOS, LASER_ROOT_RETROCESO,
  LASER_ARM_YAW, laserReachFor,
} from '../lib/laserPose.js'
import { applyCharacterColorsToScene, getCharacterColors, CHARACTER_COLOR_EVENT, EYES_ORB_ONLY } from '../lib/characterColors.js'
import { URL_LENTES, URL_LENTES3D, URL_MOCHILA, URL_BOXERS, URL_CHAMARRA, URL_HOODIE, URL_TENIS, URL_INFLADA, URL_BOTAS, URL_PANTALONES, URL_MUNEQUERAS, URL_BEANIE, URL_CYBORG, URL_MECHA, URL_CORRER, URL_IDLE, CAMINAR_DEL_JUEGO, comoCaminata, IDLE_DEL_JUEGO, comoIdle, CORRER_DEL_JUEGO, comoCorrer, conClipsDelBlend, ponerLentes, ponerLentes3D, ponerMochila, ponerBoxers, ponerChamarra, ponerHoodie, ponerTenis, ponerInflada, ponerBotas, ponerPantalones, ponerMunequeras, ponerBeanie, ponerCyborg, ponerMecha, ponerReposoSkin, opcionesTelaChamarra, opcionesTelaHoodie, opcionesTelaInflada, opcionesTelaPantalones, opcionesTelaBeanie, pasoCordones, getAccesorios, tapadoPorProp, ACCESORIOS_EVENT } from '../lib/accesorios.js'
import { telaDe } from '../lib/telaProp.js'
import { crearApartaManos } from '../lib/apartaManos.js'
import { crearConstructorTela, colocarTela, pasoTela as pasoTelaSuelta, escribirTela, normalesDeMalla, bajoDe } from '../lib/telaSuelta.js'
import { describirPieza, crearPieza, crearBuscadorApoyos, ponerApoyos, ponerCeldas, colocarPieza, pasoPieza, origenDePieza, despertar, asentar, fueraDelApoyo, masBajo, bajoEnPose } from '../lib/caidaPiezas.js'

// Clip de correr: ciclo de 20 cuadros en su lugar. Se mezcla con el walk
// mientras se corre con Shift.
const CLIP_CORRER = 'Correr'
// Velocidad del clip: el walk va a ~2× y patina igual (el juego avanza ~3× lo
// que dan los pies); a 1.25× el correr guarda esa misma proporción.
const RUN_TIMESCALE = 1.25
// Fase del pie izquierdo al pisar: walk (cuadro 11 de 41) y correr (cuadro 1 de 21),
// para que al cambiar de uno a otro las piernas sigan en el mismo paso.
const FASE_PISA_WALK = CAMINAR_DEL_JUEGO?.fasePisa ?? 10 / 40
const FASE_PISA_CORRER = 0
import { applyCharacterSkinShader, materialTakesSkin, skinLineColor, SKIN_LINE_COLOR_EVENT, getSkinForcedColors, getCurrentSkinMode } from '../lib/skinShaders.js'
import LlamaMano from './fx/LlamaMano.jsx'
import EstelaEsfera from './fx/EstelaEsfera.jsx'
import { EstelaTubo } from './fx/EsferaViaje.jsx'
import { applyNeonOrb } from '../lib/applyNeonOrb.js'
import { rayoTocaDron, bolaAlEscudo, golpeEscudo } from '../lib/droneNpc.js'
import { pasoCaminata } from '../lib/caminataAuto.js'
import { cine } from '../lib/cinematicaOfrenda.js'
import { tickPantallaMochila } from '../lib/mochilaTraductor.js'
import { sacarDeObstaculos, sacarAlClaro } from '../lib/obstaculosHome.js'
import { avisarExplosion } from '../lib/explosionesHome.js'
import { caidaRetenida } from '../lib/caidaHome.js'
import { juego, enPartida } from '../lib/juegoEsferas.js'
import { SIESTA, URL_IDLES, URL_COBIJA, URL_GUITARRA, URL_PUA, GUITARRA, CLIP_IDLE, SOLOS_GUITARRA, tiemposSolo, siesta, ponerEstado, respiracion } from '../lib/siestaSkulley.js'
import CobijaSkulley from './home/CobijaSkulley.jsx'
import { sonarRonquido, sonarSilbido, sonarPuf, sonarCaeGuitarra, sonarCachaGuitarra, tocarSolo, precargarSolo } from '../lib/siestaSonidos.js'
import { sonarPrenden } from '../lib/petalosSonidos.js'
import { crearGuitarraSolo } from '../lib/guitarraSolo.js'
import HumoDron from './drone/HumoDron.jsx'
import { ponerGuitarra } from '../lib/accesorios.js'
import { registrarPersonaje, COLOR_PERSONAJE } from '../lib/retratoDialogo.js'
import { compileAsyncSafe, compilarPorPartes } from '../lib/compileAsyncSafe.js'

// Identidad fija para un componente definido dentro de otro: `render` cambia en cada
// render del padre, pero React ve siempre el mismo tipo y no lo vuelve a montar.
const ComponenteEstable = ({ render }) => render()

// El fuego de la guitarra del solo: bolitas toon chicas y rápidas que nacen naranjas y se van rojas; la ceniza, el
// humo gris de siempre más abierto
const FUEGO_GUITARRA = { n: 70, porSegundo: 45, vida: [0.45, 0.8], tam: [0.07, 0.13], sube: [1.4, 2.4], abre: 0.12, tonos: ['#ffa53a', '#ff5a14', '#c2240f'] }
const CENIZA_GUITARRA = { n: 40, porSegundo: 20, vida: [1.0, 1.6], tam: [0.12, 0.22], abre: 0.55 }
// la mochila de Argus se va y regresa con un puf en el solo y la siesta (actualizarProps): segundos que tarda en
// encogerse, en crecer con rebote y en humear; el humo es el de la cobija en ráfaga, abierto para que se asome por
// los lados cuando él ve a la cámara (la mochila queda detrás de su cuerpo). En desarrollo, window.__pufMochila
const PUF_MOCHILA = { sale: 0.28, entra: 0.45, humo: 0.2 }
const HUMO_MOCHILA = { n: 30, porSegundo: 120, vida: [0.5, 0.85], tam: [0.12, 0.2], sube: [0.4, 0.9], abre: 0.45 }
if (import.meta.env.DEV && typeof window !== 'undefined') window.__pufMochila = PUF_MOCHILA
const reboteMochila = (u) => { const c1 = 2.2, c3 = c1 + 1, x = u - 1; return 1 + c3 * x * x * x + c1 * x * x }
const _mTmp = new THREE.Matrix4()
const _mTmp2 = new THREE.Matrix4()

// Los clips de los idles (lib/siestaSkulley.js): se piden ya en la home, en su propio
// Suspense, para no alargar la carga ni suspender a Player.
const IDLES_URLS = [URL_IDLES.entra, URL_IDLES.dormido, URL_IDLES.sale, ...SOLOS_GUITARRA.map((s) => s.url)]
function ClipsIdles({ alCargar }) {
  const gltfs = useGLTF(IDLES_URLS, true)
  useEffect(() => { alCargar(gltfs.flatMap((g) => g.animations || [])) }, [gltfs, alCargar])
  return null
}

// Stable refs for the lightning bolt endpoints — module-level so they don't
// allocate a new array each render (the bolt geometry keys off these values).
const LIGHTNING_TOP = [0, 22, 0]
const LIGHTNING_BOTTOM = [0, 0.05, 0]

// Viñetas: cuántos clics seguidos sobre Skulley y cuánto puede pasar entre uno y otro.
const CLICS_PARA_HABLAR = 3
const CLIC_VENTANA_MS = 1200
// Lo que la viñeta no debe tapar, desde su ancla (a 1.85 del piso): medido con
// los vértices, Skulley llega a 2.81 con la cresta y la cabeza abre 0.70.
const VINETA_EVITA = { abajo: 1.85, arriba: 1.05, radio: 0.75 }
// Para el grosor del contorno: de los pies a la punta de la cresta.
const ALTO_SKULLEY = 2.85
// Radio de sus pies contra lo sólido del bosque (obstaculosHome).
const SKULLEY_RADIO_PISO = 0.45

// Expose a module-level global helper so it runs even if the component never mounts.
// This avoids the case where a render/Canvas error prevents useEffect from running.
try {
  if (typeof window !== 'undefined') {
    // @ts-ignore
    window.__playerDisassemble = window.__playerDisassemble || {
      trigger: () => { try { window.dispatchEvent(new Event('player-disassemble')) } catch { } },
      snapshot: () => {
        // @ts-ignore
        return window.__playerDisassembleLastStart || null
      },
      stats: () => {
        // @ts-ignore
        return window.__playerDisassembleMeshStats || null
      },
    }
  }
} catch { }

// Angle interpolation with wrapping (avoids jumps when crossing ±π)
function lerpAngleWrapped(current, target, t) {
  const TAU = Math.PI * 2
  let delta = ((target - current + Math.PI) % TAU) - Math.PI
  return current + delta * t
}

// Frame-rate independent angle interpolation using damp()
// lambda: higher = faster convergence (typical 5-30)
function dampAngleWrapped(current, target, lambda, dt) {
  const TAU = Math.PI * 2
  let delta = ((target - current + Math.PI) % TAU) - Math.PI
  // damp formula: current + (target - current) * (1 - exp(-lambda * dt))
  // here target-current = delta (already normalized)
  return current + delta * (1 - Math.exp(-lambda * dt))
}

// Los bóxers que cayeron como tela regresan a su forma al rearmarse: el centro
// viaja como las demás piezas y la forma se infla desde el montón arrugado,
// pasándose un poco antes de quedar (Oscar: "se inflan o toman la forma que
// deben"). Al final queda idéntica a la malla de antes del despiece.
// Las mismas normales de computeVertexNormals, sin su costo: la tela suelta las
// recalcula en cada cuadro que se mueve (con hoodie y pantalones juntos eran
// 12 ms por cuadro) y cada pieza del despiece al hornearse.
// El material de una pieza que se desprende tal cual (sin piel: la esfera de la mano). Material.copy copia el
// userData con JSON.stringify, y una textura ahí adentro se volvía un PNG (toDataURL) en el cuadro del golpe:
// se clona con el userData quitado un instante y se le pone una copia superficial. El precalentado del despiece
// arma el mismo (misma llave de programa).
function clonarPiezaSuelta(m, malla) {
  const ud = m.userData
  let mm
  try { m.userData = {}; mm = m.clone() } finally { m.userData = ud }
  mm.userData = { ...ud }
  if (malla?.isSkinnedMesh && 'skinning' in mm) mm.skinning = true
  mm.transparent = false
  mm.opacity = 1
  mm.depthWrite = true
  mm.depthTest = true
  mm.side = THREE.DoubleSide
  mm.needsUpdate = true
  return mm
}

// Las posiciones de reposo y la piel de una geometría en arreglos planos. El horneado del despiece las leía con
// getX / getY, y con la cuantización del GLB cada lectura desnormaliza: ~55 ms del cuadro del golpe (medido el
// 2026-12-03). Se guardan por geometría (el precalentado del despiece las llena antes del primer rayo) y se rehacen
// si cambia una de sus versiones (las mangas ceñidas de las muñequeras cambian las posiciones en su lugar).
const CRUDO = new WeakMap()
function crudoDe(geo) {
  const pos = geo?.attributes?.position, idx = geo?.attributes?.skinIndex, w = geo?.attributes?.skinWeight
  if (!pos || !idx || !w) return null
  const c0 = CRUDO.get(geo)
  if (c0 && c0.v === pos.version && c0.vi === idx.version && c0.vw === w.version && c0.n === pos.count) return c0
  const n = pos.count
  // Float64: los mismos valores que daban getX / getY (sin redondear a float32), así el horneado sale idéntico
  const p = new Float64Array(n * 3), ii = new Uint16Array(n * 4), ww = new Float64Array(n * 4)
  for (let i = 0; i < n; i += 1) {
    p[i * 3] = pos.getX(i); p[i * 3 + 1] = pos.getY(i); p[i * 3 + 2] = pos.getZ(i)
    ii[i * 4] = idx.getX(i); ii[i * 4 + 1] = idx.getY(i); ii[i * 4 + 2] = idx.getZ(i); ii[i * 4 + 3] = idx.getW(i)
    ww[i * 4] = w.getX(i); ww[i * 4 + 1] = w.getY(i); ww[i * 4 + 2] = w.getZ(i); ww[i * 4 + 3] = w.getW(i)
  }
  const c = { v: pos.version, vi: idx.version, vw: w.version, n, p, ii, ww }
  CRUDO.set(geo, c)
  return c
}

function normalesRapidas(g) {
  const pa = g.attributes.position, na = g.attributes.normal
  if (g.index && pa && !pa.isInterleavedBufferAttribute && pa.array instanceof Float32Array
    && na && !na.isInterleavedBufferAttribute && na.array instanceof Float32Array && na.array.length === pa.array.length) {
    normalesDeMalla(pa.array, g.index.array, na.array)
    na.needsUpdate = true
  } else g.computeVertexNormals()
}

function rearmarTela(it, tEase, a, piso, alPiso) {
  const g = it.mallaTela.geometry
  const arr = g.attributes.position.array
  const n = arr.length / 3
  if (!it.telaInicio) {
    it.telaInicio = arr.slice()
    const meta = new Float32Array(arr.length)
    const hp = it.homePos, hq = it.homeQuat
    const qx = hq.x, qy = hq.y, qz = hq.z, qw = hq.w
    const r = it.vertices
    let sx = 0, sy = 0, sz = 0, tx = 0, ty = 0, tz = 0
    for (let i = 0; i < n * 3; i += 3) {
      // q · v (con el giro de reposo de la pieza) + su posición
      const vx = r[i], vy = r[i + 1], vz = r[i + 2]
      const ix = qw * vx + qy * vz - qz * vy, iy = qw * vy + qz * vx - qx * vz
      const iz = qw * vz + qx * vy - qy * vx, iw = -qx * vx - qy * vy - qz * vz
      meta[i] = ix * qw + iw * -qx + iy * -qz - iz * -qy + hp.x
      meta[i + 1] = iy * qw + iw * -qy + iz * -qx - ix * -qz + hp.y
      meta[i + 2] = iz * qw + iw * -qz + ix * -qy - iy * -qx + hp.z
      sx += arr[i]; sy += arr[i + 1]; sz += arr[i + 2]
      tx += meta[i]; ty += meta[i + 1]; tz += meta[i + 2]
    }
    it.telaMeta = meta
    it.telaCentros = [sx / n, sy / n, sz / n, tx / n, ty / n, tz / n]
  }
  const ini = it.telaInicio, meta = it.telaMeta, c = it.telaCentros
  const u = Math.min(1, Math.max(0, (a - 0.12) / 0.72))
  const inflar = u >= 1 ? 1 : 1 + 2.70158 * (u - 1) ** 3 + 1.70158 * (u - 1) ** 2
  const cx = c[0] + (c[3] - c[0]) * tEase, cy = c[1] + (c[4] - c[1]) * tEase, cz = c[2] + (c[5] - c[2]) * tEase
  for (let i = 0; i < n * 3; i += 3) {
    const sx = ini[i] - c[0], sy = ini[i + 1] - c[1], sz = ini[i + 2] - c[2]
    const mx = meta[i] - c[3], my = meta[i + 1] - c[4], mz = meta[i + 2] - c[5]
    arr[i] = cx + sx + (mx - sx) * inflar
    let y = cy + sy + (my - sy) * inflar
    if (y < piso) y += (piso - y) * alPiso
    arr[i + 1] = y
    arr[i + 2] = cz + sz + (mz - sz) * inflar
  }
  g.attributes.position.needsUpdate = true
  normalesRapidas(g)
}

/**
 * Player
 *
 * Loads and animates a 3D character model.  Movement is controlled via the
 * WASD or arrow keys.  The player rotates to face the direction of
 * movement and transitions between idle and walking animations.
 * When the player comes within a small radius of a portal, the
 * onPortalEnter callback is invoked.  A ref to the player group is
 * forwarded so the camera controller can follow it.
 */
export default function Player({
  playerRef,
  portals = [],
  onPortalEnter,
  onProximityChange,
  onPortalsProximityChange,
  onNearPortalChange,
  navigateToPortalId = null,
  onReachedPortal,
  onOrbStateChange,
  onHomeSplash,
  onHomeFallStart,
  onCharacterReady,
  sceneColor,
  onMoveStateChange,
  onPulse,
  // Patada: (posMundoDelPie, dirNormalizada, fuerza, radio) → nº de esferas
  // conectadas. Lo cablea HomeScene contra HomeOrbs.kickImpulse.
  onKick,
  // Predicción de la patada para la línea de trayectoria (HomeOrbs.predictKick).
  onPredictKick,
  onActionCooldown,
  eggActive = false,
  // Prewarm: mount Player during preloader (warm up CPU/JS) without rendering or running per-frame logic
  prewarm = false,
  visible = true,
  // Callback to expose meshes (used for outline postprocessing)
  onMeshesReady,
  // Geometric outline (can be disabled for better performance)
  outlineEnabled = true,
  // When true, applies gold material tint to the existing character model
  goldSkinActive = false,
  // When true, triggers a voxel shatter→rebuild animation with gold particles for the skin swap
  goldSkinTransformActive = false,
  // When true, the character customizer is open: freeze locomotion (idle keeps
  // playing) so the posed front camera can frame the character.
  customizeActive = false,
  // Player sigue corriendo detrás de las secciones. Sin esto la E y la barra
  // espaciadora cargan, disparan y suenan mientras alguien lee un proyecto.
  powerEnabled = true,
  // True cuando el usuario ya entró a la escena (pasó el boot terminal). Player se
  // monta en prewarm detrás del preloader; sin esto el reloj de viñetas correría oculto.
  homeLanded = true,
}) {
  // Synced ref so the per-frame loop reads the latest value without re-subscribing.
  const customizeActiveRef = useRef(false)
  useEffect(() => { customizeActiveRef.current = !!customizeActive }, [customizeActive])
  const powerEnabledRef = useRef(powerEnabled)
  powerEnabledRef.current = powerEnabled
  // Los idles (lib/siestaSkulley.js): cuánto lleva quieto, la fase y el peso de cada clip.
  // `bloquea`: acostado o levantándose no camina; `despierta`: algo pidió despertarlo.
  const idleRef = useRef({ fase: 'nada', quieto: 0, toco: false, acciones: null, w: {}, fundido: 0.3, bloquea: false, despierta: false, total: 0 })
  // Disassembly (easter egg) DISABLED: caused intermittent material/visibility states.
  // New workaround: instanced fragment FX + brief character hide (no reparenting, no material mutation).
  const DISASSEMBLE_ENABLED = false
  // Load the GLB character; preloading ensures the asset is cached when
  // imported elsewhere.  The model contains two animations: idle and walk.
  const { gl } = useThree()
  // ALWAYS load the base model for its animations (gold GLB may not embed clips)
  // Los tres GLB se piden antes de cualquier efecto: si uno suspende después de
  // un useEffect, React (19, desarrollo) avisa "Expected static flag was missing".
  const baseGltf = useGLTF(
    `${import.meta.env.BASE_URL}character.glb`,
    true, true, extendGLTFLoaderKTX2,
  )
  // Lentes y carrera, hechos en Character/SkulleyRad.blend (mismo esqueleto).
  const lentesGltf = useGLTF(URL_LENTES, true)
  const boxersGltf = useGLTF(URL_BOXERS, true)
  const chamarraGltf = useGLTF(URL_CHAMARRA, true)
  const hoodieGltf = useGLTF(URL_HOODIE, true)
  const tenisGltf = useGLTF(URL_TENIS, true)
  const infladaGltf = useGLTF(URL_INFLADA, true)
  const botasGltf = useGLTF(URL_BOTAS, true)
  const pantalonesGltf = useGLTF(URL_PANTALONES, true)
  const munequerasGltf = useGLTF(URL_MUNEQUERAS, true)
  const beanieGltf = useGLTF(URL_BEANIE, true)
  const lentes3dGltf = useGLTF(URL_LENTES3D, true)
  const mochilaGltf = useGLTF(URL_MOCHILA, true)
  // las piezas de la skin Cyborg (picos, ojo robot, brazo con pinza): se ven con la skin, como un prop
  const cyborgGltf = useGLTF(URL_CYBORG, true)
  const mechaGltf = useGLTF(URL_MECHA, true)
  // la carita de la mochila de Argus parpadea y pasea la mirada (lib/mochilaTraductor.js; una vez por cuadro)
  useFrame(() => tickPantallaMochila())
  const correrGltf = useGLTF(URL_CORRER, true)
  const idleGltf = useGLTF(URL_IDLE, true)
  // la caminata de prueba (CAMINAR_DEL_JUEGO en accesoriosEstado.js); sin prueba, pide el correr otra vez (ya en caché)
  const caminarGltf = useGLTF(CAMINAR_DEL_JUEGO?.url || URL_CORRER, true)
  // el idle de prueba (IDLE_DEL_JUEGO), igual
  const idlePruebaGltf = useGLTF(IDLE_DEL_JUEGO?.url || URL_CORRER, true)
  // y la carrera de prueba (CORRER_DEL_JUEGO)
  const correrPruebaGltf = useGLTF(CORRER_DEL_JUEGO?.url || URL_CORRER, true)
  // la cobijita de la siesta (lib/siestaSkulley.js): con lo demás, para que el warm-up compile su material
  const cobijaGltf = useGLTF(URL_COBIJA, true)
  // y la guitarra del solo: con lo demás, para que se le ponga el toon, el contorno y la tinta al clonar
  const guitarraGltf = useGLTF(URL_GUITARRA, true)
  const puaGltf = useGLTF(URL_PUA, true)
  // Detect GPU compressed-texture support once per renderer
  useEffect(() => { detectKTX2Support(gl) }, [gl])

  // Gold ya NO es un GLB aparte — es un shader (modo 6 en skinShaders.js) sobre
  // el modelo base. Siempre usamos la escena base; el shader dorado se activa por
  // uniform (uSkinMode) → el rig/huesos no cambian (la viñeta sigue la cabeza).
  const originalScene = baseGltf.scene
  const baseAnimations = baseGltf.animations

  // CRITICAL: Clone the scene so we don't pollute the cached GLB with outline meshes.
  // Los lentes entran aquí, antes del primer render y del warm-up, para que sus
  // materiales, hulls y tinta se compilen con el resto del personaje.
  const scene = useMemo(() => {
    const s = SkeletonUtils.clone(originalScene)
    // el reposo de cada vértice, para el óxido de la skin Cyborg (en reposo: antes de que nada lo anime)
    try { ponerReposoSkin(s) } catch (e) { if (import.meta.env.DEV) console.warn('[reposo]', e) }
    try { ponerLentes(s, lentesGltf) } catch { }
    try { ponerLentes3D(s, lentes3dGltf) } catch (e) { if (import.meta.env.DEV) console.warn('[lentes3d]', e) }
    try {
      ponerBoxers(s, boxersGltf)
      // la tela se arma aquí, en reposo y con la carga, y no al prenderla a media partida
      const b = s.userData.__boxers?.[0]
      if (b) telaDe(b)
    } catch (e) { if (import.meta.env.DEV) console.warn('[boxers]', e) }
    try { ponerChamarra(s, chamarraGltf) } catch (e) { if (import.meta.env.DEV) console.warn('[chamarra]', e) }
    try { ponerHoodie(s, hoodieGltf) } catch (e) { if (import.meta.env.DEV) console.warn('[hoodie]', e) }
    try { ponerTenis(s, tenisGltf) } catch (e) { if (import.meta.env.DEV) console.warn('[tenis]', e) }
    try { ponerInflada(s, infladaGltf) } catch (e) { if (import.meta.env.DEV) console.warn('[inflada]', e) }
    try { ponerBotas(s, botasGltf) } catch (e) { if (import.meta.env.DEV) console.warn('[botas]', e) }
    try { ponerPantalones(s, pantalonesGltf) } catch (e) { if (import.meta.env.DEV) console.warn('[pantalones]', e) }
    try { ponerMunequeras(s, munequerasGltf) } catch (e) { if (import.meta.env.DEV) console.warn('[munequeras]', e) }
    try { ponerBeanie(s, beanieGltf) } catch (e) { if (import.meta.env.DEV) console.warn('[beanie]', e) }
    try { ponerMochila(s, mochilaGltf) } catch (e) { if (import.meta.env.DEV) console.warn('[mochila]', e) }
    try { ponerCyborg(s, cyborgGltf) } catch (e) { if (import.meta.env.DEV) console.warn('[cyborg]', e) }
    try { ponerMecha(s, mechaGltf) } catch (e) { if (import.meta.env.DEV) console.warn('[mecha]', e) }
    try { ponerGuitarra(s, guitarraGltf, puaGltf) } catch (e) { if (import.meta.env.DEV) console.warn('[guitarra]', e) }
    // Con los bóxers (o los pantalones), las manos se abren para no atravesarlos; con la chamarra, el
    // hoodie o la inflada, los brazos, para que las mangas no se metan al costado (se mide en reposo).
    try {
      s.updateMatrixWorld(true)
      const raizInv = new THREE.Matrix4().copy(s.matrixWorld).invert()
      s.userData.apartaManos = crearApartaManos(s, (b) => new THREE.Matrix4().multiplyMatrices(raizInv, b.matrixWorld))
    } catch { }
    return s
  }, [originalScene, lentesGltf, boxersGltf, chamarraGltf, hoodieGltf, tenisGltf, infladaGltf, botasGltf, pantalonesGltf, munequerasGltf, beanieGltf, lentes3dGltf, mochilaGltf, cyborgGltf, mechaGltf, guitarraGltf, puaGltf])

  // CRITICAL: Clone animation clips per scene swap. Three.js AnimationClips cache
  // PropertyBinding objects that reference specific skeleton nodes. When the scene
  // changes, stale bindings prevent animations from playing → T-pose.
  const animations = useMemo(
    () => conClipsDelBlend(baseAnimations, idleGltf, correrGltf, comoCaminata(caminarGltf), comoIdle(idlePruebaGltf),
      comoCorrer(correrPruebaGltf)).map((clip) => clip.clone()),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [baseAnimations, idleGltf, correrGltf, caminarGltf, idlePruebaGltf, correrPruebaGltf, originalScene],
  )

  const { actions, mixer } = useAnimations(animations, scene)
  const walkDurationRef = useRef(1)
  const idleDurationRef = useRef(1)
  const { camera } = useThree()
  const emissiveBaseRef = useRef(new WeakMap())
  // IMPORTANT: Do NOT boost emissive globally. The GLB is cached by useGLTF and materials
  // may be shared between Player and CharacterPortrait; mutating them here makes all characters glow.
  // We only capture the base for possible local effects (without altering the default look).
  const seedEmissiveBase = useCallback((m) => {
    try {
      if (!m || !m.emissive) return
      const map = emissiveBaseRef.current
      if (map.get(m)) return
      map.set(m, {
        color: m.emissive?.clone?.() || new THREE.Color(0, 0, 0),
        intensity: typeof m.emissiveIntensity === 'number' ? m.emissiveIntensity : 1,
      })
    } catch { }
  }, [])

  // Clone materials per Player instance to avoid cross-bleed with other uses of the same cached GLB.
  const clonedMaterialsOnceRef = useRef(false)
  // Track previous scene identity to re-clone materials on model swap
  const prevSceneIdRef = useRef(null)

  const meshesCollectedRef = useRef(false)
  useEffect(() => {
    if (!scene) return
    // Reset flags when the scene identity changes (model swap)
    const sceneId = originalScene?.uuid || null
    if (prevSceneIdRef.current !== null && prevSceneIdRef.current !== sceneId) {
      clonedMaterialsOnceRef.current = false
      meshesCollectedRef.current = false
      // Reset opacity cache so applyModelOpacity(1) always runs after swap
      lastAppliedOpacityRef.current = -1
      // Reset outline refs so the outline effect re-runs for the new scene
      try { outlineAddedRef.current = false } catch { }
      try {
        // Remove old outline meshes that belong to the previous scene
        outlineMeshesRef.current.forEach((m) => { try { if (m?.parent) m.parent.remove(m) } catch { } })
        outlineMeshesRef.current = []
      } catch { }
    }
    prevSceneIdRef.current = sceneId
    if (clonedMaterialsOnceRef.current) return
    clonedMaterialsOnceRef.current = true
    const collectedMeshes = []
    try {
      scene.traverse((obj) => {
        // @ts-ignore
        if (!obj || (!obj.isMesh && !obj.isSkinnedMesh) || !obj.material) return

        collectedMeshes.push(obj)
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material]
        // Se detecta dentro del map de materiales pero el flag se guarda en el
        // MESH (obj), no en el material — applyModelOpacity necesita decidir
        // por mesh (obj.visible), no por material.
        let isPupilMesh = false
        const cloned = mats.map((m) => {
          // la pantalla de la mochila de Argus y el líquido de los tubos de la Cyborg llevan su shader (accesorios.js): tal cual
          if (m?.userData?.pantallaMochila || m?.userData?.materialPropio) return m
          try {
            const mm = (m && m.isMaterial && typeof m.clone === 'function') ? m.clone() : m
            // preserve skinning if applicable
            // @ts-ignore
            if (obj.isSkinnedMesh && mm && mm.isMaterial && 'skinning' in mm) mm.skinning = true

            try { seedEmissiveBase(mm) } catch { }
            // Pupilas full toon: negro plano sin brillo (el material "Pupils" del
            // GLB tiene roughness 0 → reflejo especular). MeshBasic = unlit, negro
            // puro, cero highlight. Skinning se aplica solo en SkinnedMesh.
            if (mm && mm.name && /pupil/i.test(mm.name)) {
              isPupilMesh = true
              const pupilMat = new THREE.MeshBasicMaterial({ color: 0x000000, toneMapped: false })
              // Preserva el nombre "Pupils" en el material reemplazado — el
              // clasificador de despiece (Eye_cluster) lo usa como señal
              // primaria, independiente del color negro (que sí se reusa
              // como fallback pero no debe ser la única señal).
              pupilMat.name = mm.name
              return pupilMat
            }
            // Cel-shading: para que el corte luz/sombra se note, la luz
            // direccional (key light) debe DOMINAR sobre el IBL. Bajamos el
            // envMapIntensity (el IBL queda como relleno tenue) y bandeamos el
            // difuso total → el gradiente N·L de la key light se cuantiza en
            // bandas nítidas. minBand evita que la sombra caiga a negro.
            try {
              if (mm && mm.isMaterial && 'metalness' in mm) {
                // Personaje DESACOPLADO del HDRI: el IBL omnidireccional lavaba
                // las sombras del toon (la cara en sombra caía en la banda media
                // en vez de la negra). Casi sin IBL, la iluminación la define la
                // key+fill cámara-relativas (ToonKeyLight) → bandas profundas y
                // consistentes como el retrato. El HDRI se conserva para el
                // ESCENARIO (orbes/portales/ambiente), solo el personaje lo ignora.
                if ('envMapIntensity' in mm) mm.envMapIntensity = 0.08
                // Skins animadas por shader (oil/hologram/void/lava/slime/gold)
                // sobre el modelo base — solo Head/Hair. ANTES del banding para
                // que module el albedo aguas arriba (skinShaders.js). Gold ahora
                // también es shader (modo 6) → se aplica igual.
                if (materialTakesSkin(mm)) {
                  try { applyCharacterSkinShader(mm) } catch { }
                }
                // Look toon: banding plano + ink lines internas por derivada de
                // la normal GEOMÉTRICA (vNormal, sin el normal-map de grunge) →
                // capta pliegues de la malla (costillas/nariz) sin ruido.
                // Normalizado por distancia → invariante al zoom.
                // Ink runtime por fwidth desactivado (revelaba los triángulos de
                // la malla low-poly). Las líneas estilo planetono/Hi-Fi Rush son
                // inverted-hull (geometría) por silueta + bordes de pieza.
                applyToonBanding(mm, { steps: 2, minBand: 0.04, bandIndirect: true, especularDuro: true })
              }
            } catch { }
            return mm
          } catch {
            return m
          }
        })
        // @ts-ignore
        obj.material = Array.isArray(obj.material) ? cloned : cloned[0]
        // Marca el mesh dueño de las pupilas: applyModelOpacity lo trata igual
        // que los `_outline` (visible=opacity>0.01) para que un material de
        // pupilas revivido/recreado fuera del useFrame (ej. con el frameloop
        // pausado al aterrizar en una sección) no quede visible para siempre —
        // el mesh.visible manda sin depender de un traverse por frame.
        if (isPupilMesh) obj.userData.__isPupilMesh = true
      })
    } catch { }
    // Notify meshes for outline (only once)
    if (!meshesCollectedRef.current && collectedMeshes.length > 0 && onMeshesReady) {
      meshesCollectedRef.current = true
      try { onMeshesReady(collectedMeshes) } catch { }
    }

  }, [scene, seedEmissiveBase, onMeshesReady])

  // Personalización de color (ojos / esqueleto / pelo). Se aplica al montar y
  // en cada cambio del menú. Cambiar .color/.emissive es un uniform → no
  // recompila el shader (el banding reescala por luminancia, conserva el look
  // toon). La skin dorada NO se recolorea (tiene su propia lógica de metalness).
  useEffect(() => {
    if (!scene) return
    const apply = () => {
      try {
        const forced = getSkinForcedColors() // ej. void → ojos/orb blancos; slime → ojos morados
        const stored = getCharacterColors()
        const colors = forced ? { ...stored, ...forced } : stored
        // gold / skins shader → solo ojos+orb (el cuerpo lo define la skin). Si la
        // skin fuerza keys (void/slime), forced sobreescribe esas; el resto de
        // ojos/orb queda editable (ej. slime: ojos morados forzados + orb del user).
        const allow = (forced || goldSkinActive) ? EYES_ORB_ONLY : null
        applyCharacterColorsToScene(scene, colors, allow)
      } catch { }
    }
    apply() // estado inicial (cubre re-clone tras swap de modelo)
    window.addEventListener(CHARACTER_COLOR_EVENT, apply)
    window.addEventListener(SKIN_LINE_COLOR_EVENT, apply) // re-aplica al cambiar skin
    return () => {
      window.removeEventListener(CHARACTER_COLOR_EVENT, apply)
      window.removeEventListener(SKIN_LINE_COLOR_EVENT, apply)
    }
  }, [scene, goldSkinActive])

  // ── Precompilación de shaders del personaje (anti-hitch del "ENTER") ──
  //
  // El grupo del jugador se monta con `visible={visible && !prewarm}`, o sea
  // INVISIBLE durante todo el preloader. three salta los objetos invisibles al
  // renderizar (projectObject hace `if (object.visible === false) return`), así
  // que los programas GPU reales del personaje —PBR + toon banding + skin
  // shader + los hulls de outline— no se compilaban NUNCA hasta el primer
  // frame en que aparece, que es exactamente el momento del ENTER. De ahí el
  // tirón al entrar.
  //
  // Los `gl.compile()` que ya existían (CharacterNormalPass, SilhouetteShadow)
  // no cubren esto: cambian el material por uno descartable (MeshNormalMaterial
  // / MeshBasicMaterial) ANTES de compilar, así que calientan otros programas.
  //
  // `compile()` recorre con `scene.traverse`, NO con `traverseVisible`, así que
  // compila aunque el grupo esté oculto. `compileAsync` usa la extensión
  // KHR_parallel_shader_compile cuando existe → no bloquea el hilo principal.
  // DESACTIVADO: compilar el grupo entero acá rompe el material de outline.
  // Ver nota abajo antes de reintentar.
  // const r3fScene = useThree((s) => s.scene)
  // const prewarmCompiledRef = useRef(false)
  // useEffect(() => { ... gl.compileAsync(root, camera, r3fScene) ... }, [...])

  // (Gold ya no es un GLB con metalness forzado: ahora es un shader procedural
  // —modo 6 en skinShaders.js— sobre el modelo base. El look dorado lo define el
  // fragment; no hace falta lock de metalness/env por material.)

  // ----------------------------
  // Workaround: Voxel Shatter + Rebuild (game-style, without touching rig/model)
  // ----------------------------
  const EGG_VOXEL_MAX = 620
  const EGG_VOXEL_SCALE_BASE = 0.06
  const EGG_VOXEL_SCALE_RAND = 0.07
  // Randomness for the burst (so it never looks the same twice)
  const EGG_VOXEL_EXPLODE_RAND_DIR = 0.88 // 0..1 blend toward random direction
  const EGG_VOXEL_EXPLODE_UP_BIAS = 0.55  // 0..1 upward bias (spray cone)
  // FX timings (single source-of-truth so fallback does not cut the animation)
  // Faster timings (feeling of "never finishes" is usually due to perceived excessive duration)
  const EGG_VOXEL_EXPLODE_S = 0.65
  const EGG_VOXEL_DRIFT_S = 0.45
  const EGG_VOXEL_REBUILD_S = 1.15
  // Cinematic after-snap: hold (fully assembled) first, then dissolve + reveal the model
  const EGG_VOXEL_DONE_HOLD_S = 0.22
  const EGG_VOXEL_DONE_S = 0.78
  const EGG_VOXEL_DONE_REVEAL_DELAY_S = 0.05
  const EGG_VOXEL_DONE_REVEAL_S = 0.45
  const EGG_VOXEL_FALLBACK_MS = Math.ceil(
    (EGG_VOXEL_EXPLODE_S + EGG_VOXEL_DRIFT_S + EGG_VOXEL_REBUILD_S + EGG_VOXEL_DONE_S + 0.8) * 1000,
  )
  const eggVoxelRef = useRef(null)
  const eggVoxelMatRef = useRef(null)
  const eggVoxelInitRef = useRef(false)
  const eggVoxelActiveRef = useRef(false)
  const eggVoxelPhaseRef = useRef('idle') // 'idle' | 'explode' | 'drift' | 'rebuild' | 'done'
  const eggVoxelTRef = useRef(0)
  // IMPORTANT: avoid a setTimeout fallback that could cut the animation when the tab is paused.
  // To guarantee it ALWAYS finishes, we rely solely on the useFrame timeline.
  const eggVoxelHideTimerRef = useRef(null)

  const eggVoxelPiecesRef = useRef([])
  // Freeze movement while the body is not reassembled
  const eggFreezeActiveRef = useRef(false)
  const eggFreezePosRef = useRef(new THREE.Vector3())
  // Hard visibility lock: while active, the model must NOT appear (even if other flows call applyModelOpacity(1))
  const eggHideLockRef = useRef(false)
  // Force-hide the character until the reveal starts (prevents appearing before reassembly)
  const eggHideForceRef = useRef(false)
  // If the easter egg ends while the FX is running, do NOT interrupt: let it finish, then restore.
  const eggEndRequestedRef = useRef(false)

  const eggVoxelGeo = useMemo(() => new THREE.BoxGeometry(1, 1, 1), [])
  const eggVoxelMat = useMemo(() => {
    const m = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#ffffff'),
      emissive: new THREE.Color('#ffffff'),
      emissiveIntensity: 2.2,
      roughness: 0.55,
      metalness: 0,
      transparent: true,
      opacity: 0,
    })
    m.toneMapped = false
    try { m.depthWrite = false } catch { }
    return m
  }, [])

  const buildVoxelTargetsProcedural = useCallback((N) => {
    // Fallback: procedural humanoid (in player local space)
    const out = []
    const pushBox = (cx, cy, cz, sx, sy, sz, count) => {
      for (let i = 0; i < count; i += 1) {
        out.push(new THREE.Vector3(
          cx + (Math.random() - 0.5) * sx,
          cy + (Math.random() - 0.5) * sy,
          cz + (Math.random() - 0.5) * sz,
        ))
      }
    }
    const pushSphere = (cx, cy, cz, r, count) => {
      for (let i = 0; i < count; i += 1) {
        const u = Math.random()
        const v = Math.random()
        const th = 2 * Math.PI * u
        const ph = Math.acos(2 * v - 1)
        const rr = r * Math.cbrt(Math.random())
        out.push(new THREE.Vector3(
          cx + rr * Math.sin(ph) * Math.cos(th),
          cy + rr * Math.cos(ph),
          cz + rr * Math.sin(ph) * Math.sin(th),
        ))
      }
    }
    const headC = Math.floor(N * 0.16)
    const torsoC = Math.floor(N * 0.30)
    const armC = Math.floor(N * 0.18)
    const legC = Math.floor(N * 0.26)
    const extra = Math.max(0, N - (headC + torsoC + armC + legC))
    pushBox(0, 1.05, 0, 0.55, 0.75, 0.35, torsoC)
    pushSphere(0, 1.72, 0, 0.26, headC)
    pushBox(-0.42, 1.15, 0, 0.32, 0.55, 0.30, Math.floor(armC * 0.5))
    pushBox(0.42, 1.15, 0, 0.32, 0.55, 0.30, Math.floor(armC * 0.5))
    pushBox(-0.18, 0.42, 0, 0.26, 0.85, 0.30, Math.floor(legC * 0.5))
    pushBox(0.18, 0.42, 0, 0.26, 0.85, 0.30, Math.floor(legC * 0.5))
    pushBox(0, 1.05, 0, 0.95, 0.95, 0.95, extra)
    return out.slice(0, N)
  }, [])

  const buildVoxelTargetsFromBones = useCallback((N) => {
    // Preferred: targets based on real rig bones (in player local space).
    // This makes the reconstruction match the actual avatar size.
    const out = []
    const p = playerRef?.current
    if (!scene || !p) return null
    try {
      p.updateMatrixWorld?.(true)
      scene.updateMatrixWorld?.(true)
    } catch { }
    const bones = []
    const wp = new THREE.Vector3()
    try {
      scene.traverse((o) => {
        if (!o || !o.isBone) return
        bones.push(o)
      })
    } catch { }
    if (bones.length < 6) return null

    // Cache bone positions in player local space
    const boneLocal = []
    for (let i = 0; i < bones.length; i += 1) {
      try {
        bones[i].getWorldPosition(wp)
        const lp = wp.clone()
        p.worldToLocal(lp)

        if (Number.isFinite(lp.x) && Number.isFinite(lp.y) && Number.isFinite(lp.z)) boneLocal.push(lp)
      } catch { }
    }
    if (boneLocal.length < 6) return null

    // Per-voxel jitter around the bone (for volume)
    const jitterR = 0.09
    const randSphere = () => {
      const u = Math.random()
      const v = Math.random()
      const th = 2 * Math.PI * u
      const ph = Math.acos(2 * v - 1)
      const rr = jitterR * Math.cbrt(Math.random())
      return new THREE.Vector3(
        rr * Math.sin(ph) * Math.cos(th),
        rr * Math.cos(ph),
        rr * Math.sin(ph) * Math.sin(th),
      )
    }
    for (let i = 0; i < N; i += 1) {
      const b = boneLocal[Math.floor(Math.random() * boneLocal.length)]
      out.push(b.clone().add(randSphere()))
    }
    return out
  }, [scene, playerRef])

  // Init once: material ref + offscreen matrices + DynamicDrawUsage
  useEffect(() => {
    try { eggVoxelMatRef.current = eggVoxelMat } catch { }
    const mesh = eggVoxelRef.current
    if (!mesh || eggVoxelInitRef.current) return
    eggVoxelInitRef.current = true
    try { mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage) } catch { }
    try {
      const dummy = new THREE.Object3D()
      for (let i = 0; i < EGG_VOXEL_MAX; i += 1) {
        dummy.position.set(0, -9999, 0)
        dummy.rotation.set(0, 0, 0)
        dummy.scale.setScalar(0.0001)
        dummy.updateMatrix()
        mesh.setMatrixAt(i, dummy.matrix)
      }
      mesh.instanceMatrix.needsUpdate = true
    } catch { }
  }, [eggVoxelMat])

  const startEggVoxelFx = useCallback(() => {
    const mesh = eggVoxelRef.current
    if (!mesh) return
    // Freeze the player in place (no walking during dis/reassembly)
    try {
      if (playerRef?.current?.position) eggFreezePosRef.current.copy(playerRef.current.position)
      eggFreezeActiveRef.current = true
      eggHideLockRef.current = true
      eggHideForceRef.current = true
    } catch { }
    const N = EGG_VOXEL_MAX
    const targets = buildVoxelTargetsFromBones(N) || buildVoxelTargetsProcedural(N)
    const pieces = []
    // Global random burst per activation so the pattern never repeats identically
    const burstQ = new THREE.Quaternion()
    try {
      const yaw = Math.random() * Math.PI * 2
      const tilt = (Math.random() - 0.5) * 0.7
      burstQ.setFromEuler(new THREE.Euler(tilt, yaw, 0))
    } catch { burstQ.identity() }
    const tmpV = new THREE.Vector3()
    const tmpAxis = new THREE.Vector3()
    // Spawn already assembled, then explode
    for (let i = 0; i < N; i += 1) {
      const target = targets[i] || new THREE.Vector3(0, 1, 0)
      const pos = target.clone()
      // radial impulse from torso center
      const center = new THREE.Vector3(0, 1.05, 0)
      const radial = pos.clone().sub(center).applyQuaternion(burstQ)
      if (radial.lengthSq() < 1e-6) radial.set(0, 0.5, 1)
      radial.normalize()
      // random direction (with upward bias for explosion look)
      const r = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.2, Math.random() - 0.5)
      if (r.lengthSq() < 1e-6) r.set(0, 1, 0)
      r.normalize()
      r.y = THREE.MathUtils.lerp(r.y, Math.abs(r.y), EGG_VOXEL_EXPLODE_UP_BIAS)
      r.applyQuaternion(burstQ).normalize()
      // blend radial + random so it is not always symmetric
      const mixK = THREE.MathUtils.clamp(EGG_VOXEL_EXPLODE_RAND_DIR + (Math.random() - 0.5) * 0.25, 0, 1)
      const dir = radial.clone().lerp(r, mixK).normalize()
      // extra per-voxel jitter (small) to break banding at the same angle
      try {
        tmpAxis.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5)
        if (tmpAxis.lengthSq() > 1e-6) {
          tmpAxis.normalize()
          const ang = (Math.random() - 0.5) * 0.55
          tmpV.copy(dir).applyAxisAngle(tmpAxis, ang).normalize()
          dir.copy(tmpV)
        }
      } catch { }
      // variable speed (with some spread)
      // bias toward medium/high speeds, with a few slow bits
      const u = Math.random()
      const speed = 2.6 + Math.pow(u, 0.55) * 5.2
      const vel = dir.multiplyScalar(speed)
      vel.y += 1.6 + Math.random() * 1.8

      const rot = new THREE.Euler(Math.random() * Math.PI, Math.random() * Math.PI, Math.random() * Math.PI)
      const ang = new THREE.Vector3((Math.random() - 0.5) * 10, (Math.random() - 0.5) * 10, (Math.random() - 0.5) * 10)
      const scale = EGG_VOXEL_SCALE_BASE + Math.random() * EGG_VOXEL_SCALE_RAND
      pieces.push({ pos, vel, rot, ang, scale, target })
    }
    eggVoxelPiecesRef.current = pieces
    eggVoxelActiveRef.current = true
    eggVoxelPhaseRef.current = 'explode'
    eggVoxelTRef.current = 0
    try {
      if (eggVoxelMatRef.current) {
        eggVoxelMatRef.current.opacity = 0.95
        eggVoxelMatRef.current.needsUpdate = true
      }
    } catch { }
  }, [
    EGG_VOXEL_SCALE_BASE,
    EGG_VOXEL_SCALE_RAND,
    buildVoxelTargetsFromBones,
    buildVoxelTargetsProcedural,
    playerRef,
    EGG_VOXEL_EXPLODE_RAND_DIR,
    EGG_VOXEL_EXPLODE_UP_BIAS,
  ])

  const stopEggVoxelFx = useCallback(() => {
    eggVoxelActiveRef.current = false
    eggVoxelPhaseRef.current = 'idle'
    eggVoxelTRef.current = 0
    eggVoxelPiecesRef.current = []
    eggFreezeActiveRef.current = false
    eggHideLockRef.current = false
    eggHideForceRef.current = false
    eggEndRequestedRef.current = false
    // Reset opacity cache so the next applyModelOpacity(1) is never skipped
    lastAppliedOpacityRef.current = -1
    try {
      if (eggVoxelMatRef.current) {
        eggVoxelMatRef.current.opacity = 0
        eggVoxelMatRef.current.needsUpdate = true
      }
    } catch { }
  }, [])
  // Orb navigation state (transform into luminous sphere and move to target portal)
  const orbActiveRef = useRef(false)
  const [orbActive, setOrbActive] = useState(false)
  const orbTargetPosRef = useRef(new THREE.Vector3())
  const lastPosRef = useRef(new THREE.Vector3())
  const sparksRef = useRef([]) // [{pos:Vector3, vel:Vector3, life:number}]
  const explosionBoostRef = useRef(0)
  const explosionQueueRef = useRef({ sphere: 0, ring: 0, splash: 0, pos: new THREE.Vector3() })
  // Aggressive optimization: reduce max sparks for better performance
  const MAX_SPARKS = 1000
  // Smoothed delta time to avoid visible oscillations in interpolation/blending
  const dtSmoothRef = useRef(1 / 60)
  // Raw movement delta to preserve real-time distance even under FPS drops
  const dtMoveRef = useRef(1 / 60)
  // Fixed timestep for movement + animation (deterministic, no speed wobble in dev)
  const FIXED_DT = 1 / 60
  const simAccRef = useRef(0)
  const simInitRef = useRef(false)
  const simPosRef = useRef(new THREE.Vector3())
  const simPrevPosRef = useRef(new THREE.Vector3())
  const simYawRef = useRef(0)
  const simPrevYawRef = useRef(0)
  // desarrollo: window.__llevarA(x, z) pone a Skulley ahí (el simulador manda la posición: cambiarla en el grupo no dura)
  useEffect(() => {
    if (!import.meta.env.DEV) return undefined
    window.__llevarA = (x, z) => {
      if (!playerRef.current) return false
      playerRef.current.position.set(x, 0, z)
      simInitRef.current = false
      return true
    }
    return () => { delete window.__llevarA }
  }, [playerRef])
  // la cinemática del final lo pone junto a la cama en el corte de su primera toma (`cine.salta`): así empieza
  // ahí venga de donde venga, y no camina cerca del portal de SKULLEYGLYPH
  useFrame(() => {
    const s = cine.salta
    if (!s || !playerRef.current) return
    cine.salta = null
    playerRef.current.position.set(s.x, 0, s.z)
    simInitRef.current = false
  }, -1)
  const simWasOrbRef = useRef(false)
  // Adaptive speed when FPS is very low
  const avgStepsRef = useRef(0)
  const adaptiveSpeedMultRef = useRef(1.0)
  // Joystick smoothing (mobile): avoids abrupt direction changes
  const joyMoveRef = useRef(new THREE.Vector3(0, 0, 0))
  // When the user rotates the camera while holding the joystick, lock the movement basis
  // to avoid sudden jumps/direction changes.
  const joyBasisLockedRef = useRef(false)
  const joyBasisForwardRef = useRef(new THREE.Vector3())
  const joyBasisRightRef = useRef(new THREE.Vector3())
  // Reuse temporaries to avoid GC spikes (intermittent laggy walking)
  // Massively expanded to eliminate allocations in useFrame
  const tmpRef = useRef({
    up: new THREE.Vector3(0, 1, 0),
    camForward: new THREE.Vector3(),
    camRight: new THREE.Vector3(),
    desiredDir: new THREE.Vector3(),
    velocity: new THREE.Vector3(),
    portalPos: new THREE.Vector3(),
    renderPos: new THREE.Vector3(),
    deltaPos: new THREE.Vector3(),
    joyTarget: new THREE.Vector3(),

    orbDir: new THREE.Vector3(),
    orbSteerDir: new THREE.Vector3(),
    orbUp: new THREE.Vector3(),
    orbSide1: new THREE.Vector3(),
    orbSide2: new THREE.Vector3(),
    orbWobble: new THREE.Vector3(),
    orbWorldPos: new THREE.Vector3(),
    orbMoveVec: new THREE.Vector3(),
    orbForward: new THREE.Vector3(),
    orbBackDir: new THREE.Vector3(),
    orbT1: new THREE.Vector3(),
    orbT2: new THREE.Vector3(),
    orbOffset: new THREE.Vector3(),
    orbBasePos: new THREE.Vector3(),
    orbVel: new THREE.Vector3(),
    orbExplodePos: new THREE.Vector3(),
    orbDirExp: new THREE.Vector3(),
    orbDirRing: new THREE.Vector3(),
    orbDirXZ: new THREE.Vector3(),
    orbVelRing: new THREE.Vector3(),
    orbSparkPos: new THREE.Vector3(),
    orbHeightOffset: new THREE.Vector3(0, 1.0, 0), // ORB_HEIGHT = 1.0
    impact: new THREE.Vector3(),

    orbTempColor: new THREE.Color(),
    orbTempColor2: new THREE.Color(),

    disQuat: new THREE.Quaternion(),
    disEuler: new THREE.Euler(),

    dummy: new THREE.Object3D(),
  })

  // CRITICAL: useAnimations (drei) advances the mixer with raw `delta`.
  // To eliminate speed-ups/variations from spikes, we freeze it before drei's frame
  // and advance it manually with our stable dt inside the main loop.
  useFrame(() => {
    try { if (mixer) mixer.timeScale = 0 } catch { }
  }, -1000)
  // Floor glitter effect will be rendered as a separate instanced mesh
  const ORB_SPEED = 22
  const PORTAL_STOP_DIST = 0.9
  const ORB_HEIGHT = 1.0 // visual height of the orb above the player origin
  const ORB_RADIUS = 0.6 // must match the orb sphere (see sphereGeometry args)
  const FALL_STOP_Y = ORB_RADIUS - ORB_HEIGHT // stop fall when the sphere touches the ground
  const HOME_FALL_HEIGHT = 22 // initial height when returning to HOME (moderate fall)
  const WOBBLE_BASE = 1.5
  const WOBBLE_FREQ1 = 2.1
  const WOBBLE_FREQ2 = 1.7
  const ARRIVAL_NEAR_DIST = 1.4
  const orbOriginOffsetRef = useRef(new THREE.Vector3(0, 0.8, 0))
  const orbMatRef = useRef(null)
  const orbGroupRef = useRef(null)
  const orbLightRef = useRef(null)
  const orbBaseColorRef = useRef(new THREE.Color('#aee2ff'))
  const orbTargetColorRef = useRef(new THREE.Color('#9ec6ff'))
  const orbStartDistRef = useRef(1)
  const fallFromAboveRef = useRef(false)
  const wobblePhaseRef = useRef(Math.random() * Math.PI * 2)
  const wobblePhase2Ref = useRef(Math.random() * Math.PI * 2)
  const nearTimerRef = useRef(0)
  const lastDistRef = useRef(Infinity)
  const hasExplodedRef = useRef(false)
  // Footstep detection based on walk animation time
  const prevWalkNormRef = useRef(0)
  const nextIsRightRef = useRef(true)
  const footCooldownSRef = useRef(0)
  // Movement state (input) to expose externally
  const hadInputPrevRef = useRef(false)

  // Speech bubble scheduler: uses existing i18n phrases (portrait.phrases)
  // Paused in orb mode to avoid a floating bubble with no character.
  const bubble = useSpeechBubbles({
    enabled: homeLanded && !orbActive && !customizeActive, // pausa también en orb mode y customize
    phrasesKey: 'portrait.phrases',
    typingCps: 14,
    // Ya no salen solas (Oscar, 2026-11-19: "salen en el peor momento"): una
    // frase por cada CLICS_PARA_HABLAR clics seguidos sobre Skulley.
    automatico: false,
  })
  const puedeHablar = homeLanded && !orbActive && !customizeActive && powerEnabled && !prewarm
  const clicsRef = useRef({ n: 0, t: 0 })
  // La cápsula es generosa para que sea fácil picarlo, pero detrás puede haber otra
  // cosa que se pica (Argus: con Skulley enfrente, un clic en sus piernas se lo
  // quedaba la cápsula). Si el rayo sigue hacia otro objetivo, la cápsula solo se
  // queda el clic cuando de veras cae en el cuerpo visible de Skulley (raycast
  // contra su malla, solo en ese clic); si no, el clic sigue de largo.
  const rayoSkulley = useMemo(() => new THREE.Raycaster(), [])
  const tocaCuerpoSkulley = (ray) => {
    const raiz = modelRootRef.current
    if (!raiz) return true
    rayoSkulley.ray.copy(ray)
    return rayoSkulley.intersectObject(raiz, true).some(({ object }) => {
      for (let o = object; o; o = o.parent) if (!o.visible) return false
      const m = Array.isArray(object.material) ? object.material[0] : object.material
      return !m || m.opacity > 0.1
    })
  }
  const clicSkulley = (ev) => {
    const otroDetras = ev.intersections?.some((i) => i.eventObject !== ev.eventObject)
    if (otroDetras && !tocaCuerpoSkulley(ev.ray)) return
    ev.stopPropagation()
    if (!puedeHablar || disassembleActiveRef.current) return
    // dormido (o acostándose), picarlo lo despierta
    if (idleRef.current.bloquea || idleRef.current.fase === 'dormido') { idleRef.current.despierta = true; return }
    const c = clicsRef.current
    // Con una frase en pantalla (o recién ida) los clics no cuentan: la que
    // sigue pide otros 3 después (Oscar: que no salgan una tras otra).
    if (bubble.ocupada()) { c.n = 0; return }
    const ahora = performance.now()
    if (ahora - c.t > CLIC_VENTANA_MS) c.n = 0
    c.t = ahora
    c.n += 1
    if (c.n < CLICS_PARA_HABLAR) return
    c.n = 0
    bubble.decir()
  }

  // Robust anchor for the speech bubble: prefer bones (Head/Neck), NOT the mesh (which is usually at (0,0,0)).
  const bubbleAnchorRef = useRef(null)
  const bubbleFallbackObjRef = useRef(new THREE.Object3D())
  useEffect(() => {
    // Fallback: an empty attached to the player, above the torso.
    const p = playerRef?.current
    const fallback = bubbleFallbackObjRef.current
    if (!p || !fallback) return
    try {
      if (!fallback.parent) p.add(fallback)
      fallback.position.set(0, 1.85, 0)
      fallback.updateMatrixWorld(true)
      if (!bubbleAnchorRef.current) bubbleAnchorRef.current = fallback
    } catch { }
  }, [playerRef])

  // Anchor de la barra de carga 3D: mismo patrón que bubbleFallbackObjRef pero
  // más arriba (encima de la cabeza, por encima de la viñeta en 1.85).
  const chargeBarAnchorObjRef = useRef(new THREE.Object3D())
  useEffect(() => {
    const p = playerRef?.current
    const anchor = chargeBarAnchorObjRef.current
    if (!p || !anchor) return
    try {
      if (!anchor.parent) p.add(anchor)
      // 2.9: libra el mohawk/pelo — a 2.35 la barra cruzaba la cabeza.
      anchor.position.set(0, 2.9, 0)
      anchor.updateMatrixWorld(true)
    } catch { }
  }, [playerRef])

  useEffect(() => {
    if (!scene) return
    // Anchor to the STABLE empty (root-attached at a fixed height), NOT to the
    // head/neck bone. The bone bobs/sways with the walk cycle, and that periodic
    // motion leaks through the smoothing and makes the bubble vibrate while the
    // character moves — unreadable. The empty follows the player's translation
    // but not the per-bone animation, and sits on the rotation axis (x=z=0) so it
    // doesn't swing when the character turns.
    bubbleAnchorRef.current = bubbleFallbackObjRef.current || null
  }, [scene])

  // Preload basic sfx once
  useEffect(() => {
    preloadSfx(['magiaInicia', 'sparkleBom', 'sparkleFall'])
  }, [])

  // Simple crossfade: fadeOut when starting orb, fadeIn when finishing
  const fadeOutTRef = useRef(0)
  const fadeInTRef = useRef(1) // Starts at 1 so the character is opaque from the beginning
  const showOrbRef = useRef(false)
  const FADE_OUT = 0.06
  const FADE_IN = 0.06
  // Preserve/restore original material flags during fades.
  // Problem: some "glow" meshes (hand) depend on transparent/blending/depthWrite=false.
  // If we force transparent=false and depthWrite=true when returning to opacity=1, they can disappear.
  const materialBaseRef = useRef(new WeakMap()) // material -> { transparent, opacity, depthWrite }

  const rememberMaterialBase = useCallback((m) => {
    try {
      if (!m || !m.isMaterial) return null
      const map = materialBaseRef.current
      let base = map.get(m)
      if (!base) {
        base = {
          transparent: !!m.transparent,
          opacity: (typeof m.opacity === 'number' ? m.opacity : 1),
          depthWrite: (typeof m.depthWrite === 'boolean' ? m.depthWrite : true),
        }
        map.set(m, base)
      }
      return base
    } catch {
      return null
    }
  }, [])

  // Seed materialBaseRef: capture the actual model state on load, before any fade.
  // Prevents the intermittent bug where the first snapshot is taken at opacity=0 and never recovers.
  useEffect(() => {
    if (!scene) return
    // El warm-up del preloader (HomeScene, precompilarFundido) busca esta marca
    // para compilar las variantes transparentes que applyModelOpacity usa.
    scene.userData.fundidoWarm = true
    try {
      scene.traverse((obj) => {
        // @ts-ignore
        if (!obj || !obj.material) return
        // @ts-ignore
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material]
        mats.forEach((m) => { try { rememberMaterialBase(m) } catch { } })
      })
    } catch { }
  }, [scene, rememberMaterialBase])

  // Cache the last applied opacity to avoid unnecessary traversals
  const lastAppliedOpacityRef = useRef(-1)
  const applyModelOpacity = (opacity) => {
    // ALWAYS run the full traversal when opacity >= 1 so material flags
    // (transparent, depthWrite) are unconditionally restored to their base
    // values. Without this, a near-1 value (e.g. 0.997) from the previous
    // frame causes the diff check to skip the restore, leaving materials in
    // a semi-transparent state with depthWrite=false.
    const isFullRestore = opacity >= 1
    if (!isFullRestore) {
      const diff = Math.abs(opacity - lastAppliedOpacityRef.current)
      if (diff < 0.01) return // No significant change for intermediate values
    }
    lastAppliedOpacityRef.current = opacity

    try {
      scene.traverse((obj) => {
        // @ts-ignore
        if (obj.material) {
          // Hide/show outline meshes based on opacity
          if (obj.name && obj.name.endsWith('_outline')) {
            // Los contornos de los props los prende actualizarProps (Customize decide),
            // y también los de lo que un prop tapa mientras va puesto (los pies con los tenis)
            if (!obj.userData?.accesorio && !tapadoPorProp(obj, accesoriosRef.current)) {
              obj.visible = opacity > 0.01
            }
            return
          }
          // Mismo trato para el mesh de pupilas (ver flag en el clonado de
          // materiales, ~línea 205): mesh.visible es la fuente de verdad, no
          // el opacity del material. Si algo revive/recrea el material de
          // pupilas fuera de este traverse (ej. con el frameloop pausado tras
          // aterrizar en una sección), sigue oculto porque visible=false gana
          // sobre cualquier opacity=1 que ese material traiga por default.
          if (obj.userData && obj.userData.__isPupilMesh) {
            // la del ojo que reemplaza la skin Cyborg se queda oculta (actualizarProps)
            obj.visible = opacity > 0.01 && !tapadoPorProp(obj, accesoriosRef.current)
            return
          }
          const m = obj.material
          if (Array.isArray(m)) {
            m.forEach((mm) => {
              const base = rememberMaterialBase(mm)
              if (!base) return
              if (isFullRestore) {
                // Restore original flags (critical for emissive/transparent materials)
                mm.transparent = base.transparent
                mm.opacity = base.opacity
                mm.depthWrite = base.depthWrite
              } else {
                mm.transparent = true
                mm.opacity = base.opacity * opacity
                // avoid clipping/artifacts during fade, but respect materials that already skip depth write (glows)
                mm.depthWrite = false
              }
            })
          } else {
            const base = rememberMaterialBase(m)
            if (base) {
              if (isFullRestore) {
                m.transparent = base.transparent
                m.opacity = base.opacity
                m.depthWrite = base.depthWrite
              } else {
                m.transparent = true
                m.opacity = base.opacity * opacity
                m.depthWrite = false
              }
            }
          }
        }
      })
    } catch { }
  }

  // Props (los lentes): se ven solo si están prendidos en Customize y Skulley
  // no anda de esfera ni despiezado. Va en cada cuadro y no por opacidad: el
  // vuelo de esfera y los fundidos tocan la opacidad desde muchos lados. En el
  // warm-up (prewarm) no corre, así que se compilan aunque estén apagados.
  const accesoriosRef = useRef(getAccesorios())
  useEffect(() => {
    const on = (e) => { accesoriosRef.current = e?.detail || getAccesorios() }
    window.addEventListener(ACCESORIOS_EVENT, on)
    return () => window.removeEventListener(ACCESORIOS_EVENT, on)
  }, [])
  const propsRef = useRef({ escena: null, mallas: [], ocultos: [], cuadros: 0 })
  const humoMochilaRef = useRef({ pos: new THREE.Vector3(), nivel: 0 })
  // La mochila de Argus se quita para el solo y la siesta (el brazo del rasgueo cruzaría un tirante y, acostado, el
  // disco se metería en el piso) y se la vuelve a poner al acabar, cada vez con un puf: se encoge o crece con rebote
  // desde su centro, con humo y su sonido (Oscar, 2026-12-02: "que se la quite"; antes, con ella puesta no había solo
  // ni siesta). En la cinemática del final se va sin puf: entra con un corte. Encoger es escalar la inversa de su
  // hueso (cuelga de spine_03 en modo 'attached', así que la matriz de la malla no cuenta; el contorno comparte el
  // esqueleto): solo mientras dura el puf, quieta se regresa como estaba. Devuelve si se ve.
  const pasoMochila = (pr, dt, puesta) => {
    const mo = pr.mo || (pr.mo = { k: 1, u: 1, dir: 0, desde: 0, raiz: null, sk: null, inv: null, c: null, humo: 0, escalada: false })
    if (mo.raiz !== pr.escena) {
      mo.raiz = pr.escena
      mo.sk = null
      for (const m of pr.mallas) {
        if (m.userData.accesorio !== 'mochila' || !m.isSkinnedMesh || !m.skeleton) continue
        if (!m.geometry.boundingSphere) m.geometry.computeBoundingSphere()
        mo.sk = m.skeleton
        mo.inv = m.skeleton.boneInverses[0].clone()
        mo.c = m.geometry.boundingSphere.center.clone()
        break
      }
    }
    const fuera = cine.activo || siesta.estado !== 'nada'
    const H = humoMochilaRef.current
    if (!puesta || cine.activo || !mo.sk) {
      // sin animación: no se ve (la esfera, el despiece, la cinemática) o no la trae
      mo.k = fuera ? 0 : 1
      mo.u = 1
      mo.dir = 0
      mo.humo = 0
    } else if (fuera && mo.k > 0) {
      if (mo.dir !== -1) {
        if (mo.k >= 1) { sonarPuf(); mo.humo = PUF_MOCHILA.humo }
        mo.dir = -1
        mo.k = Math.min(1, mo.k)
      }
      mo.k = Math.max(0, mo.k - dt / PUF_MOCHILA.sale)
      if (mo.k <= 0) mo.dir = 0
    } else if (!fuera && (mo.k < 1 || mo.u < 1)) {
      // crece con rebote desde donde iba (de cero si ya no estaba)
      if (mo.dir !== 1) {
        if (mo.k <= 0) { sonarPuf(); mo.humo = PUF_MOCHILA.humo }
        mo.dir = 1
        mo.u = 0
        mo.desde = mo.k
      }
      mo.u = Math.min(1, mo.u + dt / PUF_MOCHILA.entra)
      mo.k = mo.u >= 1 ? 1 : Math.max(1e-3, mo.desde + (1 - mo.desde) * reboteMochila(mo.u))
      if (mo.u >= 1) mo.dir = 0
    }
    mo.humo = Math.max(0, mo.humo - dt)
    H.nivel = mo.humo > 0 ? 1 : 0
    if (mo.sk) {
      const bone = mo.sk.bones[0]
      // (HumoDron las suelta un poco arriba de `pos`: así quedan alrededor del disco)
      if (H.nivel > 0 && bone) { H.pos.copy(mo.c).applyMatrix4(mo.inv).applyMatrix4(bone.matrixWorld); H.pos.y -= 0.2 }
      const animando = mo.k > 0 && (mo.k < 1 || mo.u < 1)
      if (animando) {
        const s = Math.max(1e-3, mo.k), c = mo.c
        mo.sk.boneInverses[0].copy(mo.inv)
          .multiply(_mTmp.makeTranslation(c.x, c.y, c.z))
          .multiply(_mTmp2.makeScale(s, s, s))
          .multiply(_mTmp.makeTranslation(-c.x, -c.y, -c.z))
        mo.escalada = true
      } else if (mo.escalada) {
        mo.sk.boneInverses[0].copy(mo.inv)
        mo.escalada = false
      }
    }
    return mo.k > 0
  }
  const actualizarProps = (dt = 0) => {
    const pr = propsRef.current
    if (pr.escena !== scene || pr.cuadros++ % 30 === 0) {
      pr.escena = scene
      pr.mallas = []
      pr.ocultos = []
      try {
        scene?.traverse((o) => {
          if (o.userData?.accesorio) pr.mallas.push(o)
          else if (o.userData?.ocultaCon) pr.ocultos.push(o)
        })
      } catch { }
    }
    const op = lastAppliedOpacityRef.current
    const estado = accesoriosRef.current
    // Lo que un prop tapa (los pies con los tenis) se oculta mientras va puesto.
    // Solo se regresa lo que se ocultó aquí: lo demás lo manejan sus dueños.
    for (let i = 0; i < pr.ocultos.length; i++) {
      const o = pr.ocultos[i]
      if (tapadoPorProp(o, estado)) {
        if (o.visible) { o.visible = false; o.userData.__ocultoPorProp = true }
      } else if (o.userData.__ocultoPorProp) {
        o.userData.__ocultoPorProp = false
        o.visible = o.name.endsWith('_outline') ? (op < 0 || op > 0.01) : true
      }
    }
    if (!pr.mallas.length) return
    // con las muñequeras, las mangas del hoodie y la inflada van ceñidas (solo escribe cuando cambia)
    scene?.userData.cenirMangas?.(estado)
    const libre = !orbActiveRef.current && !showOrbRef.current && !disassembleActiveRef.current && (op < 0 || op > 0.01)
    // la mochila de Argus se va con un puf en el solo y la siesta, y sin él en la cinemática del final (pasoMochila)
    const conMochila = pasoMochila(pr, dt, libre && !!estado.mochila)
    for (let i = 0; i < pr.mallas.length; i++) {
      const m = pr.mallas[i]
      if (m.userData.deIdle) continue // la guitarra del solo: la muestra pasoIdles
      if (m.userData.accesorio === 'mochila') { m.visible = libre && !!estado.mochila && conMochila; continue }
      // los tubos de la nuca de la Cyborg: acostado (la siesta, la cinemática) se meterían en el piso
      if (m.userData.accesorio === 'cyborgTubos') { m.visible = libre && !!estado.cyborgTubos && !cine.activo && siesta.estado === 'nada'; continue }
      // los tubos de la columna y las hombreras de la Mecha, igual: acostado se meterían en el piso y en la quijada
      if (m.userData.escondeAcostado) { m.visible = libre && !!estado[m.userData.accesorio] && !cine.activo && siesta.estado === 'nada'; continue }
      m.visible = libre && !!estado[m.userData.accesorio]
    }
  }
  // La tela de los props (los bóxers) corre después del mixer y de las poses
  // (patada, láser), cuando los huesos ya están donde se van a dibujar.
  const pasoTela = (dt) => {
    const mallas = propsRef.current.mallas
    let conBoxers = false, conChamarra = false, conHoodie = false, conInflada = false, conPantalones = false, conMunequeras = false
    for (let i = 0; i < mallas.length; i++) {
      if (!mallas[i].visible) continue
      if (mallas[i].userData.accesorio === 'boxers') conBoxers = true
      else if (mallas[i].userData.accesorio === 'chamarra') conChamarra = true
      else if (mallas[i].userData.accesorio === 'hoodie') conHoodie = true
      else if (mallas[i].userData.accesorio === 'inflada') conInflada = true
      else if (mallas[i].userData.accesorio === 'pantalones') conPantalones = true
      else if (mallas[i].userData.accesorio === 'munequeras') conMunequeras = true
    }
    try {
      if (idleRef.current.total > 0.01) scene?.userData.apartaManos?.soltar()
      else scene?.userData.apartaManos?.aplicar(dt, { boxers: conBoxers, pantalones: conPantalones, chamarra: conChamarra, hoodie: conHoodie, inflada: conInflada, munequeras: conMunequeras })
    } catch (e) { if (import.meta.env.DEV) console.warn('[manos]', e) }
    // los cordones del hoodie se mecen (con los brazos ya donde van)
    for (let i = 0; i < mallas.length; i++) {
      if (mallas[i].userData.cordones) try { pasoCordones(mallas[i], dt) } catch (e) { if (import.meta.env.DEV) console.warn('[cordones]', e) }
    }
    for (let i = 0; i < mallas.length; i++) {
      const m = mallas[i]
      if (!m.userData.tela) continue
      const tela = telaDe(m)
      if (!tela) continue
      try {
        if (m.visible) tela.paso(dt)
        else tela.desactivar()
      } catch (e) { if (import.meta.env.DEV) console.warn('[tela]', e) }
    }
  }

  // ----------------------------
  // Easter egg: character disassembly (WITHOUT a second model)
  // Approach: bake SkinnedMesh to rigid meshes at runtime.
  // ----------------------------
  const modelRootRef = useRef(null) // wrapper (same scale as the model)
  const piecesRootRef = useRef(null) // where we mount rigid meshes
  const disassembleActiveRef = useRef(false)
  const eggActiveRef = useRef(false)
  const disassembleRef = useRef({
    phase: 'idle', // 'idle' | 'fall' | 'assemble'
    t: 0,
    floorDelayS: 0.6,
    floorLocalY: 0,
    fallS: 2.2,
    assembleS: 1.4, // reassemble duration — pieces float back to body smoothly
    holdExternal: false, // used by easter egg (keep on the ground until finished)
    maxDelayS: 0, // to sync end of fall when there is stagger
    pieces: [],
    detached: [], // [{ obj, parent }]
    hiddenSkinned: [], // SkinnedMesh originals hidden-in-place when replaced by a rigid bake
  })
  const disassembleDebugRef = useRef({
    enabled: false,
    hold: false, // do not proceed to assemble/cleanup
    normalMaterial: false, // force MeshNormalMaterial for visibility
    noDepthTest: false, // render on top
    axes: false, // show axes on the pieces root
    proxy: false, // replace each piece with a box (geometry debug)
    wire: false, // wireframe unlit to confirm tris
  })

  const readDisassembleDebugFlags = useCallback(() => {
    // Flags via localStorage (can be toggled without redeploy):
    // - player_disassemble_debug=1
    // - player_disassemble_hold=1
    // - player_disassemble_normal=1
    // - player_disassemble_nodepth=1
    // - player_disassemble_axes=1
    // - player_disassemble_proxy=1
    // - player_disassemble_wire=1
    const get = (k) => {
      try { return (typeof window !== 'undefined' && window.localStorage) ? window.localStorage.getItem(k) : null } catch { return null }
    }
    const enabled = get('player_disassemble_debug') === '1'
    disassembleDebugRef.current.enabled = enabled
    // These flags do NOT depend on enabled (we want them to work even without logging)
    disassembleDebugRef.current.hold = get('player_disassemble_hold') === '1'
    disassembleDebugRef.current.normalMaterial = get('player_disassemble_normal') === '1'
    disassembleDebugRef.current.noDepthTest = get('player_disassemble_nodepth') === '1'
    disassembleDebugRef.current.axes = get('player_disassemble_axes') === '1'
    disassembleDebugRef.current.proxy = get('player_disassemble_proxy') === '1'
    disassembleDebugRef.current.wire = get('player_disassemble_wire') === '1'
    return { ...disassembleDebugRef.current }
  }, [])

  const snapshotDisassemble = useCallback(() => {
    try {
      const dis = disassembleRef.current
      const pieces = dis.pieces || []
      const root = modelRootRef.current
      const out = {
        active: !!disassembleActiveRef.current,
        phase: dis.phase,
        t: dis.t,
        pieces: pieces.length,
        floorLocalY: dis.floorLocalY,
        playerWorld: null,
        cameraWorld: null,
        piecesChildren: 0,
        sampleLocal: null,
        sampleScale: null,
        uniquePos: 0,
        min: { x: Infinity, y: Infinity, z: Infinity },
        max: { x: -Infinity, y: -Infinity, z: -Infinity },
        sampleWorld: null,
      }
      try {
        if (playerRef?.current) {
          const pw = new THREE.Vector3()
          playerRef.current.getWorldPosition(pw)
          out.playerWorld = { x: pw.x, y: pw.y, z: pw.z }
        }
      } catch { }
      try {
        if (camera) {
          const cw = new THREE.Vector3()
          camera.getWorldPosition(cw)
          out.cameraWorld = { x: cw.x, y: cw.y, z: cw.z }
        }
      } catch { }
      if (!root) return out
      try { out.piecesChildren = piecesRootRef.current?.children?.length || 0 } catch { }
      const wp = new THREE.Vector3()
      const min = new THREE.Vector3(Infinity, Infinity, Infinity)
      const max = new THREE.Vector3(-Infinity, -Infinity, -Infinity)
      const rootMW = root.matrixWorld
      const uniq = new Set()
      for (let i = 0; i < pieces.length; i += 1) {
        const m = pieces[i]?.mesh
        if (!m) continue
        if (!out.sampleLocal) out.sampleLocal = { x: m.position.x, y: m.position.y, z: m.position.z }
        if (!out.sampleScale) out.sampleScale = { x: m.scale.x, y: m.scale.y, z: m.scale.z }
        wp.copy(m.position).applyMatrix4(rootMW)
        min.min(wp)
        max.max(wp)
        if (!out.sampleWorld) out.sampleWorld = { x: wp.x, y: wp.y, z: wp.z }
        // quantize a 2cm to detect overlap
        const qx = Math.round(wp.x * 50)
        const qy = Math.round(wp.y * 50)
        const qz = Math.round(wp.z * 50)
        uniq.add(`${qx},${qy},${qz}`)
      }
      out.uniquePos = uniq.size
      out.min = { x: min.x, y: min.y, z: min.z }
      out.max = { x: max.x, y: max.y, z: max.z }
      return out
    } catch {
      return { active: false, phase: 'idle', t: 0, pieces: 0 }
    }
  }, [])

  // Expose debug helpers for console (cannot reference startDisassemble here; TDZ).
  // The direct trigger is hooked below, after startDisassemble is declared.
  useEffect(() => {
    try {
      // @ts-ignore
      window.__playerDisassemble = {
        snapshot: () => snapshotDisassemble(),
        flags: () => readDisassembleDebugFlags(),

        trigger: () => { try { window.dispatchEvent(new Event('player-disassemble')) } catch { } },
        stats: () => {
          try {
            // @ts-ignore
            return window.__playerDisassembleMeshStats || null
          } catch {
            return null
          }
        },
        lastFail: () => {
          try {
            // @ts-ignore
            return window.__playerDisassembleLastFailReason || null
          } catch {
            return null
          }
        },
      }
    } catch { }
  }, [readDisassembleDebugFlags, snapshotDisassemble])

  const createRigidMaterial = useCallback((src) => {
    try {
      if (!src) return new THREE.MeshStandardMaterial({ color: new THREE.Color('#ffffff') })
      if (Array.isArray(src)) return src.map((m) => createRigidMaterial(m))
      const m = src
      // Prefer cloning the original material to preserve the look (toon, etc.)
      if (m && m.isMaterial && typeof m.clone === 'function') {
        // Material.copy copia el userData con JSON.stringify: una textura ahí adentro se volvía un PNG
        // (toDataURL) en cada golpe, 200–300 ms medidos el 2026-12-03, y el userData del clon se vacía abajo
        // de todos modos. Se clona con el userData del original quitado un instante.
        const userDataOriginal = m.userData
        let out
        try { m.userData = {}; out = m.clone() } finally { m.userData = userDataOriginal }

        try { if ('skinning' in out) out.skinning = false } catch { }
        try { if ('morphTargets' in out) out.morphTargets = false } catch { }
        try { if ('morphNormals' in out) out.morphNormals = false } catch { }

        // CRITICAL: scrub any residual shader injections from the gold-reveal
        // wipe, the outline hull, etc. The clone inherits onBeforeCompile
        // and userData by reference; if a stale uRevealY uniform is at the
        // start-of-wipe value (-0.5), the fragment shader `discard`s every
        // vertex above that Y → rigids render as invisible / black patches.
        try { out.onBeforeCompile = () => {} } catch { }
        try { out.customProgramCacheKey = () => 'rigid_piece' } catch { }
        try { out.userData = {} } catch { }

        try { out.transparent = false } catch { }
        try { out.opacity = 1 } catch { }
        try { out.depthWrite = true } catch { }
        try { out.depthTest = true } catch { }
        try { out.colorWrite = true } catch { }
        // FrontSide with backface reveal leaves black "inside tube" patches on
        // hollow pieces (humerus, femur, etc.). Force DoubleSide so the
        // interior walls are lit from both directions.
        try { out.side = THREE.DoubleSide } catch { }
        // Preserve the gold skin's emissive pop; no tone mapping on rigids.
        try { out.toneMapped = false } catch { }
        // Lock metalness/roughness to values that keep the gold look on rigid
        // fragments (the gold-skin enforcement loop targets the original
        // materials by reference; rigids use clones that bypass it).
        try { if ('metalness' in out) out.metalness = Math.max(out.metalness || 0, 0.4) } catch { }
        try { if ('roughness' in out) out.roughness = Math.min(out.roughness != null ? out.roughness : 1, 0.65) } catch { }
        // envMap bajo + banding → las piezas conservan el look toon (el scrub de
        // onBeforeCompile arriba quitó el banding; lo re-inyectamos limpio aquí).
        // Mismo valor reducido que el cuerpo (0.08) — personaje desacoplado del HDRI.
        try { if ('envMapIntensity' in out) out.envMapIntensity = 0.08 } catch { }
        // Skin shader (oil/hologram/void/lava): el scrub de onBeforeCompile + el
        // userData={} arriba lo borraron → lo re-inyectamos a las piezas Head/Hair
        // para que el desarme conserve la skin. Solo si hay una skin SHADER activa
        // (mode>0); base/gold = mode 0 → sin shader (las piezas usan su look propio).
        // ANTES del banding para que module el albedo aguas arriba.
        try {
          if ('metalness' in out && getCurrentSkinMode() > 0 && materialTakesSkin(out)) {
            applyCharacterSkinShader(out)
          }
        } catch { }
        try { if ('metalness' in out) applyToonBanding(out, { steps: 2, minBand: 0.04, bandIndirect: true, especularDuro: true }) } catch { }
        try { out.needsUpdate = true } catch { }
        return out
      }

      const out = new THREE.MeshStandardMaterial({ color: new THREE.Color('#ffffff') })
      out.transparent = false
      out.opacity = 1
      out.depthWrite = true
      out.depthTest = true
      out.colorWrite = true
      out.side = THREE.DoubleSide
      return out
    } catch {
      return new THREE.MeshStandardMaterial({ color: new THREE.Color('#ffffff') })
    }
  }, [])

  // `opciones.marco`: matriz que se aplica al final (la misma pasada, en vez
  // de un applyMatrix4 aparte); `opciones.normales: false` deja las normales
  // en cero para quien las recalcula; `opciones.cajas: false` no calcula las
  // cajas (quien llama las saca ya en su lugar).
  const bakeSkinnedGeometry = useCallback((skinnedMesh, opciones = {}) => {
    const srcGeo = skinnedMesh.geometry
    const srcPos = srcGeo.attributes?.position
    if (!srcPos) return srcGeo.clone()
    // CRITICAL: clone the geometry but REPLACE the position attribute with a
    // fresh Float32Array. The source is stored as normalized Int16 (KHR_mesh_
    // quantization). Writing skinned float values back into an Int16 typed
    // array truncates them to 0/±1 integers → every vertex collapses to the
    // origin and pieces render as an overlapping blob at (0,0,0).
    const geo = srcGeo.clone()
    try { geo.deleteAttribute('skinIndex') } catch { }
    try { geo.deleteAttribute('skinWeight') } catch { }
    const count = srcPos.count
    const floatArr = new Float32Array(count * 3)
    const floatAttr = new THREE.BufferAttribute(floatArr, 3, false)
    geo.setAttribute('position', floatAttr)

    const applyBone = typeof skinnedMesh.applyBoneTransform === 'function'
      ? skinnedMesh.applyBoneTransform.bind(skinnedMesh)
      : (typeof skinnedMesh.boneTransform === 'function'
          ? skinnedMesh.boneTransform.bind(skinnedMesh)
          : null)
    try { skinnedMesh.skeleton?.update?.() } catch { }
    try { skinnedMesh.updateMatrixWorld(true) } catch { }
    const mw = opciones.marco ? new THREE.Matrix4().multiplyMatrices(opciones.marco, skinnedMesh.matrixWorld) : skinnedMesh.matrixWorld
    const tmpV = new THREE.Vector3()
    const sk = skinnedMesh.skeleton
    const sIdx = srcGeo.attributes.skinIndex, sW = srcGeo.attributes.skinWeight
    if (skinnedMesh.isSkinnedMesh && sk && sIdx && sW) {
      // Lo mismo que applyBoneTransform de three seguido de matrixWorld, pero
      // con la matriz de cada hueso armada una vez y no en cada peso de cada
      // vértice: hornear las piezas era casi todo el cuadro del golpe.
      const huesos = sk.bones, inv = sk.boneInverses
      const C = new Float64Array(huesos.length * 12)
      const m = new THREE.Matrix4()
      for (let b = 0; b < huesos.length; b += 1) {
        if (!huesos[b] || !inv[b]) continue
        const e = m.multiplyMatrices(huesos[b].matrixWorld, inv[b]).multiply(skinnedMesh.bindMatrix).elements
        const o = b * 12
        C[o] = e[0]; C[o + 1] = e[4]; C[o + 2] = e[8]; C[o + 3] = e[12]
        C[o + 4] = e[1]; C[o + 5] = e[5]; C[o + 6] = e[9]; C[o + 7] = e[13]
        C[o + 8] = e[2]; C[o + 9] = e[6]; C[o + 10] = e[10]; C[o + 11] = e[14]
      }
      const f = m.multiplyMatrices(mw, skinnedMesh.bindMatrixInverse).elements
      const suma = (i, w, b, x, y, z, s) => {
        const o = b * 12
        s[0] += w * (C[o] * x + C[o + 1] * y + C[o + 2] * z + C[o + 3])
        s[1] += w * (C[o + 4] * x + C[o + 5] * y + C[o + 6] * z + C[o + 7])
        s[2] += w * (C[o + 8] * x + C[o + 9] * y + C[o + 10] * z + C[o + 11])
      }
      const s = [0, 0, 0]
      const cr = crudoDe(srcGeo)
      const P = cr.p, II = cr.ii, WW = cr.ww
      for (let i = 0; i < count; i += 1) {
        const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2]
        s[0] = 0; s[1] = 0; s[2] = 0
        const k = i * 4
        let w = WW[k]
        if (w !== 0) suma(i, w, II[k], x, y, z, s)
        w = WW[k + 1]
        if (w !== 0) suma(i, w, II[k + 1], x, y, z, s)
        w = WW[k + 2]
        if (w !== 0) suma(i, w, II[k + 2], x, y, z, s)
        w = WW[k + 3]
        if (w !== 0) suma(i, w, II[k + 3], x, y, z, s)
        const sx = s[0], sy = s[1], sz = s[2]
        const d = 1 / (f[3] * sx + f[7] * sy + f[11] * sz + f[15])
        floatArr[i * 3 + 0] = (f[0] * sx + f[4] * sy + f[8] * sz + f[12]) * d
        floatArr[i * 3 + 1] = (f[1] * sx + f[5] * sy + f[9] * sz + f[13]) * d
        floatArr[i * 3 + 2] = (f[2] * sx + f[6] * sy + f[10] * sz + f[14]) * d
      }
    } else if (applyBone) {
      for (let i = 0; i < count; i += 1) {
        // fromBufferAttribute on a normalized Int16 attribute returns the
        // denormalized [-1, 1] float value — correct input for skinning math.
        tmpV.fromBufferAttribute(srcPos, i)
        applyBone(i, tmpV)     // mesh-local deformed
        tmpV.applyMatrix4(mw)  // → world space
        floatArr[i * 3 + 0] = tmpV.x
        floatArr[i * 3 + 1] = tmpV.y
        floatArr[i * 3 + 2] = tmpV.z
      }
    } else {
      for (let i = 0; i < count; i += 1) {
        tmpV.fromBufferAttribute(srcPos, i).applyMatrix4(mw)
        floatArr[i * 3 + 0] = tmpV.x
        floatArr[i * 3 + 1] = tmpV.y
        floatArr[i * 3 + 2] = tmpV.z
      }
    }
    floatAttr.needsUpdate = true

    // Bake NORMALS too — preserve the original smooth shading the GLB had.
    // computeVertexNormals produces facet normals that give metallic materials
    // dark patches; transforming the source normals by the same matrixWorld
    // rotation (no scale/translation) keeps the smooth look.
    const srcNormal = srcGeo.attributes?.normal
    if (opciones.normales === false) {
      geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(count * 3), 3, false))
    } else if (srcNormal) {
      const normalArr = new Float32Array(count * 3)
      const normalAttr = new THREE.BufferAttribute(normalArr, 3, false)
      // Rotation-only matrix from mw (discards translation + scale).
      const normalMat = new THREE.Matrix3().getNormalMatrix(mw)
      const tmpN = new THREE.Vector3()
      for (let i = 0; i < count; i += 1) {
        tmpN.fromBufferAttribute(srcNormal, i)
        tmpN.applyMatrix3(normalMat).normalize()
        normalArr[i * 3 + 0] = tmpN.x
        normalArr[i * 3 + 1] = tmpN.y
        normalArr[i * 3 + 2] = tmpN.z
      }
      geo.setAttribute('normal', normalAttr)
    } else {
      try { geo.computeVertexNormals() } catch { }
    }

    if (opciones.cajas !== false) {
      try { geo.computeBoundingSphere() } catch { }
      try { geo.computeBoundingBox() } catch { }
    }
    return geo
  }, [])

  const getEggTagFromAncestors = useCallback((obj) => {
    try {
      let p = obj
      let hops = 0
      // Note: in complex rigs the mesh can be 10+ levels deep from the Egg_ group.
      while (p && hops < 30) {
        const pn = (p?.name || '').toString()
        if (pn && (pn.startsWith('Egg_') || pn.includes('Egg_'))) return pn
        p = p.parent
        hops += 1
      }
    } catch { }
    return ''
  }, [])

  const collectAuthoredRigidPieces = useCallback((root) => {
    // Support for a more robust approach: rigid pieces already baked in Blender,
    // exported INSIDE the same character.glb.
    const out = []
    try {
      root?.traverse?.((o) => {
        // @ts-ignore
        if (!o || !o.isMesh) return
        // @ts-ignore
        if (o.isSkinnedMesh) return
        const n = (o.name || '').toString()
        const pn = (o.parent?.name || '').toString()
        const isTagged =
          n.startsWith('Rigid_') ||
          n.includes('Rigid_') ||
          pn.includes('RigidPieces') ||
          pn.includes('Rigid_Pieces') ||
          pn.includes('RigidPieces_')
        if (!isTagged) return
        // @ts-ignore
        if (!o.geometry || !o.material) return
        out.push(o)
      })
    } catch { }
    return out
  }, [])

  const splitGeometryByGroupsOrIslands = useCallback((geo, material) => {
    // Returns: [{ geo, materialIndex }]
    // - If groups exist, materialIndex is respected (multi-material)
    // - Otherwise, attempts to separate by islands (disconnected components)
    try {
      const out = []
      const groups = Array.isArray(geo?.groups) ? geo.groups : []
      const hasIndex = !!geo?.index?.array

      const pushSubset = (subsetGeo, materialIndex = 0) => {
        out.push({ geo: subsetGeo, materialIndex })
      }

      // Helper: extract subset by indices (remapping used vertices)
      const buildSubsetFromIndexArray = (srcGeo, subsetIndexArray) => {
        const srcIndex = subsetIndexArray
        const attrs = srcGeo.attributes || {}
        const map = new Map() // oldIdx -> newIdx
        const newIndices = new (srcIndex.constructor)(srcIndex.length)
        let newCount = 0

        for (let i = 0; i < srcIndex.length; i += 1) {
          const oldV = srcIndex[i]
          let nv = map.get(oldV)
          if (nv === undefined) {
            nv = newCount
            map.set(oldV, newCount)
            newCount += 1
          }
          newIndices[i] = nv
        }

        const dst = new THREE.BufferGeometry()

        Object.keys(attrs).forEach((k) => {
          const a = attrs[k]
          if (!a || !a.array || typeof a.itemSize !== 'number') return
          const itemSize = a.itemSize
          const ArrayCtor = a.array.constructor
          const newArr = new ArrayCtor(newCount * itemSize)
          const tmp = []
          for (let i = 0; i < itemSize; i += 1) tmp.push(0)
          for (const [oldIdx, newIdx] of map.entries()) {
            const srcOff = oldIdx * itemSize
            const dstOff = newIdx * itemSize
            for (let j = 0; j < itemSize; j += 1) newArr[dstOff + j] = a.array[srcOff + j]
          }
          const na = new THREE.BufferAttribute(newArr, itemSize, a.normalized)
          dst.setAttribute(k, na)
        })
        dst.setIndex(new THREE.BufferAttribute(newIndices, 1))
        try { dst.computeBoundingSphere() } catch { }
        try { dst.computeBoundingBox() } catch { }
        // Normals: keep if present, otherwise recompute
        if (!dst.getAttribute('normal')) {
          try { dst.computeVertexNormals() } catch { }
        }
        return dst
      }

      // Helper: partition triangles into chunks by centroid (avoids single-triangle pieces from seams)
      const chunkByCentroid = (srcGeo, chunkCount = 14) => {
        try {
          if (!srcGeo?.index?.array) return [{ geo: srcGeo, materialIndex: 0 }]
          const idx = srcGeo.index.array
          const pos = srcGeo.getAttribute('position')
          if (!pos || pos.count < 3) return [{ geo: srcGeo, materialIndex: 0 }]
          const triCount = Math.floor(idx.length / 3)
          if (triCount < 120) return [{ geo: srcGeo, materialIndex: 0 }]

          // Choose primary axis by bbox extent
          let axis = 0 // 0=x,1=y,2=z
          try {
            srcGeo.computeBoundingBox()
            const bb = srcGeo.boundingBox
            if (bb) {
              const sx = bb.max.x - bb.min.x
              const sy = bb.max.y - bb.min.y
              const sz = bb.max.z - bb.min.z
              axis = sy > sx && sy > sz ? 1 : (sz > sx && sz > sy ? 2 : 0)
            }
          } catch { }

          const v0 = new THREE.Vector3()
          const v1 = new THREE.Vector3()
          const v2 = new THREE.Vector3()
          const tris = new Array(triCount)
          for (let t = 0; t < triCount; t += 1) {
            const a = idx[t * 3 + 0]
            const b = idx[t * 3 + 1]
            const c = idx[t * 3 + 2]
            v0.fromBufferAttribute(pos, a)
            v1.fromBufferAttribute(pos, b)
            v2.fromBufferAttribute(pos, c)
            const cx = (v0.x + v1.x + v2.x) / 3
            const cy = (v0.y + v1.y + v2.y) / 3
            const cz = (v0.z + v1.z + v2.z) / 3
            const key = axis === 0 ? cx : (axis === 1 ? cy : cz)
            tris[t] = { t, key }
          }
          tris.sort((p, q) => p.key - q.key)

          const chunks = Math.max(2, Math.min(chunkCount, Math.floor(triCount / 220)))
          const per = Math.ceil(triCount / chunks)
          const res = []
          for (let ci = 0; ci < chunks; ci += 1) {
            const start = ci * per
            const end = Math.min(triCount, start + per)
            if (end - start < 1) continue
            const sub = new (idx.constructor)((end - start) * 3)
            for (let i = start; i < end; i += 1) {
              const tt = tris[i].t
              sub[(i - start) * 3 + 0] = idx[tt * 3 + 0]
              sub[(i - start) * 3 + 1] = idx[tt * 3 + 1]
              sub[(i - start) * 3 + 2] = idx[tt * 3 + 2]
            }
            const subset = buildSubsetFromIndexArray(srcGeo, sub)
            res.push({ geo: subset, materialIndex: 0 })
          }
          return res.length ? res : [{ geo: srcGeo, materialIndex: 0 }]
        } catch {
          return [{ geo: srcGeo, materialIndex: 0 }]
        }
      }

      // 1) Prefer groups (multi-material or natural export pieces)
      if (groups.length > 1 && hasIndex) {
        for (let gi = 0; gi < groups.length; gi += 1) {
          const g = groups[gi]
          const start = Math.max(0, g.start | 0)
          const count = Math.max(0, g.count | 0)
          if (count < 3) continue
          const sub = geo.index.array.slice(start, start + count)
          const subset = buildSubsetFromIndexArray(geo, sub)
          pushSubset(subset, typeof g.materialIndex === 'number' ? g.materialIndex : 0)
        }
        if (out.length) return out
      }

      // 2) If no groups, prefer chunks by centroid (visible large pieces)
      // This prevents seams/vertex duplication from turning the mesh into hundreds of tiny islands.
      if (hasIndex) {
        const centroidChunks = chunkByCentroid(geo, 14)
        if (centroidChunks.length > 1) return centroidChunks
      }

      // 3) If no groups, separate by islands (only if indexed)
      if (!hasIndex) {
        pushSubset(geo, 0)
        return out
      }

      const idx = geo.index.array
      const triCount = Math.floor(idx.length / 3)
      if (triCount < 2) {
        pushSubset(geo, 0)
        return out
      }

      // Union-Find over vertices (islands = disconnected components)
      const pos = geo.getAttribute('position')
      const vCount = pos?.count || 0
      if (!vCount) {
        pushSubset(geo, 0)
        return out
      }

      const parent = new Int32Array(vCount)
      for (let i = 0; i < vCount; i += 1) parent[i] = i
      const find = (x) => {
        let r = x
        while (parent[r] !== r) r = parent[r]
        // path compression
        while (parent[x] !== x) {
          const p = parent[x]
          parent[x] = r
          x = p
        }
        return r
      }
      const unite = (a, b) => {
        const ra = find(a)
        const rb = find(b)
        if (ra !== rb) parent[rb] = ra
      }

      for (let t = 0; t < triCount; t += 1) {
        const a = idx[t * 3 + 0]
        const b = idx[t * 3 + 1]
        const c = idx[t * 3 + 2]
        unite(a, b); unite(b, c); unite(c, a)
      }

      const compToTris = new Map()
      for (let t = 0; t < triCount; t += 1) {
        const a = idx[t * 3 + 0]
        const root = find(a)
        let arr = compToTris.get(root)
        if (!arr) {
          arr = []
          compToTris.set(root, arr)
        }
        arr.push(t)
      }

      // Sort by size and limit pieces to avoid drawcall explosion
      const comps = Array.from(compToTris.entries())
        .map(([root, tris]) => ({ root, tris, n: tris.length }))
        .sort((x, y) => y.n - x.n)

      const MAX_PIECES = 28
      const MIN_TRIS = 120
      const kept = []
      const spill = []
      for (let i = 0; i < comps.length; i += 1) {
        const c = comps[i]
        if (kept.length < MAX_PIECES && c.n >= MIN_TRIS) kept.push(c)
        else spill.push(c)
      }

      // If all were small, at least keep some large islands
      if (!kept.length) {
        for (let i = 0; i < Math.min(MAX_PIECES, comps.length); i += 1) kept.push(comps[i])
      }

      // Build geometries per component (and merge spill into the last one)
      const buildComp = (tris) => {
        const sub = new (idx.constructor)(tris.length * 3)
        for (let i = 0; i < tris.length; i += 1) {
          const t = tris[i]
          sub[i * 3 + 0] = idx[t * 3 + 0]
          sub[i * 3 + 1] = idx[t * 3 + 1]
          sub[i * 3 + 2] = idx[t * 3 + 2]
        }
        return buildSubsetFromIndexArray(geo, sub)
      }

      for (let i = 0; i < kept.length; i += 1) {
        pushSubset(buildComp(kept[i].tris), 0)
      }

      if (spill.length && out.length) {
        // Merge spill into the last piece to avoid losing too much volume
        const all = []
        spill.forEach((c) => all.push(...c.tris))
        const merged = buildComp(all)
        out.push({ geo: merged, materialIndex: 0 })
      }

      if (!out.length) pushSubset(geo, 0)
      return out
    } catch {
      return [{ geo, materialIndex: 0 }]
    }
  }, [])

  // Bone-group disassembly split — produces one rigid piece per limb group
  // (head, torso, arms, forearms, hands, thighs, shins, feet). Uses skin weights
  // to partition triangles by their dominant bone, so pieces match natural body
  // parts rather than spatial chunks. Returns [{ geo, materialIndex, groupId }]
  // or null if the mesh lacks skin attributes or produced <2 groups.
  const splitGeometryByBoneGroups = useCallback((skinnedMesh, bakedGeo) => {
    try {
      if (!skinnedMesh || !bakedGeo) return null
      const srcSkinGeo = skinnedMesh.geometry
      const siAttr = srcSkinGeo?.getAttribute('skinIndex')
      const swAttr = srcSkinGeo?.getAttribute('skinWeight')
      const idxAttr = bakedGeo.getIndex()
      const posAttr = bakedGeo.getAttribute('position')
      const bones = skinnedMesh.skeleton?.bones
      if (!siAttr || !swAttr || !idxAttr || !posAttr || !bones || !bones.length) return null
      // Vertex counts must match (bakeSkinnedGeometry preserves vertex order).
      if (siAttr.count !== posAttr.count) return null

      // Grouping: head + hair + eyes stay together as a single piece. Every
      // other bone becomes its own individual piece (granular split, like the
      // golden character version). This prevents the torso from coming apart
      // as a single large chunk.
      const limbOf = (name) => {
        const n = (name || '').toLowerCase()
        if (!n) return 'bone:__unnamed__'
        // Head cluster: skull, face features, eyes, hair — everything visually
        // attached to the head should fly together.
        if (
          n === 'headx' ||
          n.startsWith('c_') ||
          /^(head|skull|jaw|teeth|tongue|eye|brow|lip|lash|nose|ear|chin|hair|mohawk|crest|horn|mask|helmet|hat)/.test(n)
        ) return 'head'
        // Everything else: one piece per bone.
        return `bone:${n}`
      }

      // Precompute group for each bone index — cheap lookup during the vertex pass.
      const boneGroup = new Array(bones.length)
      for (let i = 0; i < bones.length; i += 1) boneGroup[i] = limbOf(bones[i]?.name)

      // For each vertex, pick the group of the bone with the highest skin weight.
      const vCount = posAttr.count
      const groupPerVertex = new Array(vCount)
      for (let v = 0; v < vCount; v += 1) {
        let bestBone = -1
        let bestW = -1
        for (let k = 0; k < 4; k += 1) {
          const w = swAttr.getComponent(v, k)
          if (w > bestW) { bestW = w; bestBone = siAttr.getComponent(v, k) }
        }
        groupPerVertex[v] = (bestBone >= 0 && bestBone < boneGroup.length) ? boneGroup[bestBone] : 'torso'
      }

      // Bucket triangles by majority group (2 of 3 vertices wins; ties → first).
      const idxArr = idxAttr.array
      const triCount = Math.floor(idxArr.length / 3)
      const buckets = new Map()
      for (let t = 0; t < triCount; t += 1) {
        const a = idxArr[t * 3 + 0]
        const b = idxArr[t * 3 + 1]
        const c = idxArr[t * 3 + 2]
        const ga = groupPerVertex[a]
        const gb = groupPerVertex[b]
        const gc = groupPerVertex[c]
        const group = (ga === gb || ga === gc) ? ga : (gb === gc ? gb : ga)
        let arr = buckets.get(group)
        if (!arr) { arr = []; buckets.set(group, arr) }
        arr.push(a, b, c)
      }
      if (buckets.size < 2) return null

      // Build a subset BufferGeometry per bucket, remapping vertex indices.
      const IdxCtor = idxArr.constructor
      const attrs = bakedGeo.attributes || {}
      const out = []
      buckets.forEach((triIdx, groupId) => {
        if (triIdx.length < 3) return
        const oldToNew = new Map()
        const newIdx = new IdxCtor(triIdx.length)
        let newCount = 0
        for (let i = 0; i < triIdx.length; i += 1) {
          const old = triIdx[i]
          let nv = oldToNew.get(old)
          if (nv === undefined) { nv = newCount; oldToNew.set(old, newCount); newCount += 1 }
          newIdx[i] = nv
        }
        const dst = new THREE.BufferGeometry()
        Object.keys(attrs).forEach((k) => {
          // Skin attributes are meaningless on a rigid piece — skip them.
          if (k === 'skinIndex' || k === 'skinWeight') return
          const a = attrs[k]
          if (!a || !a.array || typeof a.itemSize !== 'number') return
          const itemSize = a.itemSize
          const Ctor = a.array.constructor
          const na = new Ctor(newCount * itemSize)
          for (const [oldIdx2, newIdx2] of oldToNew.entries()) {
            const so = oldIdx2 * itemSize
            const doff = newIdx2 * itemSize
            for (let j = 0; j < itemSize; j += 1) na[doff + j] = a.array[so + j]
          }
          dst.setAttribute(k, new THREE.BufferAttribute(na, itemSize, a.normalized))
        })
        dst.setIndex(new THREE.BufferAttribute(newIdx, 1))
        try { dst.computeBoundingSphere() } catch { }
        try { dst.computeBoundingBox() } catch { }
        if (!dst.getAttribute('normal')) {
          try { dst.computeVertexNormals() } catch { }
        }
        out.push({ geo: dst, materialIndex: 0, groupId })
      })

      // Post-process: any non-head piece that is significantly larger than
      // the average gets subdivided along its longest axis by centroid. This
      // prevents the torso/spine from exploding as one huge chunk when the
      // rig only uses a couple of spine bones.
      try {
        const subdivideGeoByCentroid = (srcGeo, nChunks) => {
          try {
            const idx2 = srcGeo.index?.array
            const pos2 = srcGeo.getAttribute('position')
            if (!idx2 || !pos2) return [srcGeo]
            const triC = Math.floor(idx2.length / 3)
            if (triC < 60 || nChunks < 2) return [srcGeo]
            let ax = 0
            try {
              srcGeo.computeBoundingBox()
              const bb = srcGeo.boundingBox
              if (bb) {
                const sx = bb.max.x - bb.min.x
                const sy = bb.max.y - bb.min.y
                const sz = bb.max.z - bb.min.z
                ax = sy > sx && sy > sz ? 1 : (sz > sx && sz > sy ? 2 : 0)
              }
            } catch { }
            const v0 = new THREE.Vector3(); const v1 = new THREE.Vector3(); const v2 = new THREE.Vector3()
            const tris = new Array(triC)
            for (let t = 0; t < triC; t += 1) {
              const a = idx2[t * 3 + 0]; const b = idx2[t * 3 + 1]; const c = idx2[t * 3 + 2]
              v0.fromBufferAttribute(pos2, a); v1.fromBufferAttribute(pos2, b); v2.fromBufferAttribute(pos2, c)
              const cx = (v0.x + v1.x + v2.x) / 3; const cy = (v0.y + v1.y + v2.y) / 3; const cz = (v0.z + v1.z + v2.z) / 3
              tris[t] = { t, key: ax === 0 ? cx : (ax === 1 ? cy : cz) }
            }
            tris.sort((p, q) => p.key - q.key)
            const per = Math.ceil(triC / nChunks)
            const res = []
            for (let ci = 0; ci < nChunks; ci += 1) {
              const start = ci * per; const end = Math.min(triC, start + per)
              if (end - start < 1) continue
              const sub = new (idx2.constructor)((end - start) * 3)
              for (let i = start; i < end; i += 1) {
                const tt = tris[i].t
                sub[(i - start) * 3 + 0] = idx2[tt * 3 + 0]
                sub[(i - start) * 3 + 1] = idx2[tt * 3 + 1]
                sub[(i - start) * 3 + 2] = idx2[tt * 3 + 2]
              }
              const oldToNew2 = new Map()
              const newIdx2 = new (idx2.constructor)(sub.length)
              let newCount2 = 0
              for (let i = 0; i < sub.length; i += 1) {
                const o = sub[i]
                let nv = oldToNew2.get(o)
                if (nv === undefined) { nv = newCount2; oldToNew2.set(o, newCount2); newCount2 += 1 }
                newIdx2[i] = nv
              }
              const subGeo = new THREE.BufferGeometry()
              Object.keys(srcGeo.attributes || {}).forEach((k) => {
                const a = srcGeo.attributes[k]
                if (!a || !a.array || typeof a.itemSize !== 'number') return
                const itemSize = a.itemSize
                const Ctor = a.array.constructor
                const na = new Ctor(newCount2 * itemSize)
                for (const [oldI, newI] of oldToNew2.entries()) {
                  const so = oldI * itemSize; const doff = newI * itemSize
                  for (let j = 0; j < itemSize; j += 1) na[doff + j] = a.array[so + j]
                }
                subGeo.setAttribute(k, new THREE.BufferAttribute(na, itemSize, a.normalized))
              })
              subGeo.setIndex(new THREE.BufferAttribute(newIdx2, 1))
              try { subGeo.computeBoundingSphere() } catch { }
              try { subGeo.computeBoundingBox() } catch { }
              if (!subGeo.getAttribute('normal')) { try { subGeo.computeVertexNormals() } catch { } }
              res.push(subGeo)
            }
            return res.length ? res : [srcGeo]
          } catch {
            return [srcGeo]
          }
        }

        let totalTris = 0
        const triCounts = out.map((o) => {
          const c = o.geo.index ? Math.floor(o.geo.index.count / 3) : 0
          totalTris += c
          return c
        })
        const avgTri = totalTris / Math.max(1, out.length)
        const final = []
        for (let i = 0; i < out.length; i += 1) {
          const p = out[i]
          const tc = triCounts[i]
          // Head stays whole. Anything else that is significantly above
          // average gets subdivided spatially.
          if (p.groupId === 'head' || tc <= Math.max(220, avgTri * 1.4)) {
            final.push(p)
            continue
          }
          const nChunks = THREE.MathUtils.clamp(Math.round(tc / Math.max(180, avgTri * 0.9)), 2, 6)
          const subs = subdivideGeoByCentroid(p.geo, nChunks)
          if (subs.length <= 1) { final.push(p); continue }
          for (let j = 0; j < subs.length; j += 1) {
            final.push({ geo: subs[j], materialIndex: 0, groupId: `${p.groupId}_${j}` })
          }
        }
        return final.length >= 2 ? final : (out.length >= 2 ? out : null)
      } catch { }

      return out.length >= 2 ? out : null
    } catch {
      return null
    }
  }, [])

  const clearDisassemblePieces = useCallback(() => {
    const root = piecesRootRef.current
    if (!root) return
    try {
      const disposed = new WeakSet()
      for (let i = root.children.length - 1; i >= 0; i -= 1) {
        const c = root.children[i]
        root.remove(c)
        // Only dispose if the geometry/material were created by the effect (not if they are original detached meshes)
        const owned = !!c?.userData?.__disassembleOwned
        if (owned) {
          try { c.geometry?.dispose?.() } catch { }
        }
        try {
          const mat = c.material
          if (Array.isArray(mat)) {
            mat.forEach((mm) => {
              if (!mm || disposed.has(mm)) return
              disposed.add(mm)
              if (owned) {
                try { mm.dispose?.() } catch { }
              }
            })
          } else if (mat && !disposed.has(mat)) {
            disposed.add(mat)
            if (owned) {
              try { mat.dispose?.() } catch { }
            }
          }
        } catch { }
      }
    } catch { }
  }, [])

  const hardResetDisassemble = useCallback(() => {
    // Re-show any skinned originals that were hidden-in-place for rigid replacement.
    try {
      const hidden = disassembleRef.current.hiddenSkinned
      if (Array.isArray(hidden) && hidden.length) {
        for (let i = 0; i < hidden.length; i += 1) {
          const n = hidden[i]
          try { if (n) n.visible = true } catch { }
          try { if (n?.userData) delete n.userData.__disassembleRestoreVisibleOnly } catch { }
        }
        disassembleRef.current.hiddenSkinned = []
      }
    } catch { }
    // Restore any detached meshes (if that mode was enabled)
    try {
      const root = piecesRootRef.current
      if (root) {
        for (let i = root.children.length - 1; i >= 0; i -= 1) {
          const obj = root.children[i]
          const restore = obj?.userData?.__disassembleRestore
          if (!restore?.parent) continue
          try { root.remove(obj) } catch { }
          try { restore.parent.add(obj) } catch { }
          // Restore ORIGINAL local transform (relative to origParent), not
          // the physics-sim transform that was left in piecesRoot space.
          try {
            if (restore.localPos) obj.position.copy(restore.localPos)
            if (restore.localQuat) obj.quaternion.copy(restore.localQuat)
            if (restore.localScale) obj.scale.copy(restore.localScale)
            obj.updateMatrix?.()
          } catch { }
          // Restore original materials (per mesh) if we cloned them for the disassembly
          try {
            obj.traverse?.((n) => {
              const m0 = n?.userData?.__disassembleRestoreMaterial
              if (m0) {
                try { n.material = m0 } catch { }
                try { delete n.userData.__disassembleRestoreMaterial } catch { }
              }
            })
          } catch { }
          try { if (restore.material) obj.material = restore.material } catch { }
          try { obj.visible = true } catch { }
          try { delete obj.userData.__disassembleRestore } catch { }
        }
      }
    } catch { }
    // Stop disassemble state and clear owned meshes
    try {
      disassembleActiveRef.current = false
      disassembleRef.current.phase = 'idle'
      disassembleRef.current.t = 0
      disassembleRef.current.holdExternal = false
      disassembleRef.current.maxDelayS = 0
      disassembleRef.current.pieces = []
      disassembleRef.current.detached = []
    } catch { }
    try { clearDisassemblePieces() } catch { }
    // Ensure orb is OFF and character visible
    try { orbActiveRef.current = false } catch { }
    try { showOrbRef.current = false } catch { }
    try { setOrbActive(false) } catch { }
    try { if (typeof onOrbStateChange === 'function') onOrbStateChange(false) } catch { }
    try { applyModelOpacity(1) } catch { }
    try { setCharacterShadowEnabled(true) } catch { }
  }, [applyModelOpacity, clearDisassemblePieces, onOrbStateChange])

  // Cada pieza del despiece como cuerpo rígido (lib/caidaPiezas.js): sus
  // vértices en el marco de su malla (posición y giro; su escala va adentro) y
  // de ellos su centro de masa, su inercia y los puntos de su casco, que son
  // los que tocan el piso. Los contornos comparten la geometría de su pieza.
  const prepararFisicaPiezas = useCallback((pieces) => {
    const root = piecesRootRef.current
    if (!root) return
    const t0 = performance.now()
    try { root.updateMatrixWorld(true) } catch { }
    const rootInv = new THREE.Matrix4().copy(root.matrixWorld).invert()
    const marcoInv = new THREE.Matrix4()
    const m = new THREE.Matrix4()
    const unos = new THREE.Vector3(1, 1, 1)
    let vertices = 0
    let tJ = 0
    for (let p = 0; p < pieces.length; p += 1) {
      const it = pieces[p]
      const mesh = it?.mesh
      if (!mesh) continue
      it.cuerpo = null
      marcoInv.compose(mesh.position, mesh.quaternion, unos).invert()
      const mallas = []
      let n = 0
      mesh.traverse((o) => {
        if (!o?.isMesh || !o.geometry?.attributes?.position) return
        if ((o.name || '').endsWith('_outline')) return
        mallas.push(o)
        n += o.geometry.attributes.position.count
      })
      if (!n) continue
      const tA = performance.now()
      const pos = new Float32Array(n * 3)
      let k = 0
      for (let j = 0; j < mallas.length; j += 1) {
        const o = mallas[j]
        const e = m.multiplyMatrices(rootInv, o.matrixWorld).premultiply(marcoInv).elements
        const a = o.geometry.attributes.position
        const arr = a.array
        const directo = !a.isInterleavedBufferAttribute && !a.normalized && a.itemSize === 3 && arr instanceof Float32Array
        for (let i = 0; i < a.count; i += 1) {
          let x, y, z
          if (directo) { x = arr[i * 3]; y = arr[i * 3 + 1]; z = arr[i * 3 + 2] } else { x = a.getX(i); y = a.getY(i); z = a.getZ(i) }
          pos[k++] = e[0] * x + e[4] * y + e[8] * z + e[12]
          pos[k++] = e[1] * x + e[5] * y + e[9] * z + e[13]
          pos[k++] = e[2] * x + e[6] * y + e[10] * z + e[14]
        }
      }
      vertices += n
      tJ += performance.now() - tA
      // Empieza tocando con su caja; los puntos del casco se buscan por partes
      // en los cuadros siguientes, mientras vuela (ver buscarApoyos).
      const cuerpo = crearPieza(describirPieza(pos, { apoyos: 'caja' }))
      it.buscador = crearBuscadorApoyos(pos)
      colocarPieza(cuerpo, [mesh.position.x, mesh.position.y, mesh.position.z], [mesh.quaternion.x, mesh.quaternion.y, mesh.quaternion.z, mesh.quaternion.w])
      it.cuerpo = cuerpo
      it.vertices = pos
      it.asentada = false
      it.tela = null
      it.telaInicio = null
      it.mallaTela = it.esTela && mallas.length === 1 && mallas[0].geometry.index ? mallas[0] : null
      // la chamarra, el hoodie, la inflada y los pantalones son prendas: simulan su tela de afuera y lo demás la sigue como piel
      const opcionesPrenda = it.esTela === 'chamarra' ? opcionesTelaChamarra : it.esTela === 'hoodie' ? opcionesTelaHoodie
        : it.esTela === 'inflada' ? opcionesTelaInflada : it.esTela === 'pantalones' ? opcionesTelaPantalones
          : it.esTela === 'beanie' ? opcionesTelaBeanie : null
      it.telaConstructor = it.mallaTela
        ? crearConstructorTela(pos, it.mallaTela.geometry.index.array, opcionesPrenda ? opcionesPrenda(it.mallaTela) : undefined)
        : null
      // la de los bóxers se usa a los 80 ms: se arma ya (unos ms dentro del
      // golpe); la de una prenda son ~65 ms: se arma por partes mientras
      // vuela (4 ms por cuadro) y se vuelve tela cuando está lista
      if (it.telaConstructor) {
        if (opcionesPrenda) { it.telaConstructor.presupuesto = 4; it.telaConstructor.avanza(1) }
        else it.telaConstructor.avanza()
      }
    }
    disassembleRef.current.fisicaMs = performance.now() - t0
    disassembleRef.current.fisicaJuntar = tJ
    disassembleRef.current.asentado = 0
    disassembleRef.current.fisicaVertices = vertices
  }, [])

  const startDisassemble = useCallback((opts = {}) => {
    // (desarrollo) window.__despieceGolpe: lo que tarda el cuadro del golpe, por
    // partes; window.__despieceMs: los cuadros de la caída (total y el peor)
    const medGolpe = import.meta.env.DEV ? { t0: performance.now(), hornear: {} } : null
    // Reset reason
    try {
      // @ts-ignore
      window.__playerDisassembleLastFailReason = null
    } catch { }
    if (disassembleActiveRef.current) {
      try { window.__playerDisassembleLastFailReason = 'already_active' } catch { }
      return false
    }
    if (!scene) {
      try { window.__playerDisassembleLastFailReason = 'no_scene' } catch { }
      return false
    }
    if (!playerRef?.current) {
      try { window.__playerDisassembleLastFailReason = 'no_playerRef_current' } catch { }
      return false
    }
    if (!modelRootRef.current) {
      try { window.__playerDisassembleLastFailReason = 'no_modelRootRef_current' } catch { }
      return false
    }
    if (!piecesRootRef.current) {
      try { window.__playerDisassembleLastFailReason = 'no_piecesRootRef_current' } catch { }
      return false
    }
    // If the orb is visible/active, turn it off so it does not obstruct the viewport.
    try {
      if (orbActiveRef.current || showOrbRef.current) {
        orbActiveRef.current = false
        showOrbRef.current = false
        setOrbActive(false)
        try { if (typeof onOrbStateChange === 'function') onOrbStateChange(false) } catch { }
        // Make the human the focus again (even though we hide it during disassembly)
        fadeInTRef.current = 1
        fadeOutTRef.current = 0
      }
    } catch { }

    const dbg = readDisassembleDebugFlags()
    // Force visibility in easter egg (without depending on lights/textures).

    if (opts?.forceVisible) {
      try { dbg.noDepthTest = true } catch { }
    }
    // In easter egg we keep the character disassembled until it finishes.
    disassembleRef.current.holdExternal = !!opts?.hold

    // Prepare updated matrices (current pose) — order matters (parents first)
    try { playerRef.current.updateMatrixWorld?.(true) } catch { }
    try { playerRef.current.updateWorldMatrix?.(true, true) } catch { }
    try { modelRootRef.current.updateMatrixWorld?.(true) } catch { }
    try { modelRootRef.current.updateWorldMatrix?.(true, true) } catch { }
    try { scene.updateMatrixWorld(true) } catch { }

    // Floor: use the same ground as the player (world Y) so pieces fall from their real position.
    // (Auto-calibration by minimum Y looked fine sometimes, but here it ends up floating for large radii.)
    try {
      const rootWP = new THREE.Vector3()
      const rootWS = new THREE.Vector3(1, 1, 1)
      modelRootRef.current.getWorldPosition(rootWP)
      modelRootRef.current.getWorldScale(rootWS)
      const sy = Math.max(1e-6, Math.abs(rootWS.y) || 1)
      const floorWorldY = (() => {
        try {
          const pw = new THREE.Vector3()
          playerRef.current.getWorldPosition(pw)
          return pw.y
        } catch {
          return 0
        }
      })()
      disassembleRef.current.floorLocalY = (floorWorldY - rootWP.y) / sy
    } catch {
      disassembleRef.current.floorLocalY = 0
    }

    clearDisassemblePieces()
    disassembleRef.current.pieces = []
    disassembleRef.current.detached = []
    disassembleRef.current.hiddenSkinned = []
    const pieces = []
    const candidates = []

    // 0) Ultra-robust mode: if Egg_* nodes exist in the scene,
    // do NOT bake (avoids Context Lost). Detach Egg_* meshes in their current pose.
    // This preserves materials/textures and exact proportions (no file duplication).
    // Egg pieces: 1 piece per Egg_* node (group), NOT per individual mesh.

    const eggDetachList = [] // root Egg_* nodes to detach (Object3D)
    let eggNodesSeen = 0
    let eggMeshesFound = 0
    try {
      const eggNodes = []
      scene.traverse((o) => {
        if (!o) return
        const n = (o?.name || '').toString()
        if (!n) return
        // Skip outline meshes — they're visual effects tied to the original
        // skinned meshes, not body pieces. Letting them into the detach list
        // creates ghost "stretched yellow tubes" alongside the real body.
        if (n.endsWith('_outline')) return
        // Un prop apagado en Customize no cae (Egg_Lentes prendido sí: cae solo)
        if (o.userData?.accesorio && !accesoriosRef.current[o.userData.accesorio]) return
        // ni lo que un prop puesto tapa (con los tenis, los pies no caen: caen los tenis)
        if (tapadoPorProp(o, accesoriosRef.current)) return
        // Include Egg_* body pieces AND Skull_* cranium/face pieces — the head
        // (skull, hair, facial bones) is authored as separate Skull_* meshes,
        // not under any Egg_* tag. Without this the head vanishes.
        if (n.startsWith('Egg_') || n.includes('Egg_') || /^Skull\d/i.test(n)) eggNodes.push(o)
      })
      eggNodesSeen = eggNodes.length

      // keep only top-level Egg_ nodes (if an Egg_ is inside another Egg_, skip it)
      const isUnderEgg = (o) => {
        try {
          let p = o?.parent
          let hops = 0
          while (p && hops < 40) {
            const pn = (p?.name || '').toString()
            if (pn && (pn.startsWith('Egg_') || pn.includes('Egg_'))) return true
            p = p.parent
            hops += 1
          }
        } catch { }
        return false
      }
      const topEggNodes = eggNodes.filter((n) => !isUnderEgg(n))

      // Only accept Egg_ nodes that contain at least 1 renderable mesh.
      for (let i = 0; i < topEggNodes.length; i += 1) {
        const node = topEggNodes[i]
        let hasMesh = false
        try {
          node.traverse?.((c) => {
            if (hasMesh) return
            // @ts-ignore
            if (!c || (!c.isMesh && !c.isSkinnedMesh)) return
            // @ts-ignore
            if (!c.geometry || !c.material) return
            hasMesh = true
          })
        } catch { }
        if (hasMesh) eggDetachList.push(node)
      }

      // Count total meshes inside Egg_ pieces (console diagnostics only)
      for (let i = 0; i < eggDetachList.length; i += 1) {
        const node = eggDetachList[i]
        try {
          node.traverse?.((c) => {
            // @ts-ignore
            if (!c || (!c.isMesh && !c.isSkinnedMesh)) return
            // @ts-ignore
            if (!c.geometry || !c.material) return
            eggMeshesFound += 1
          })
        } catch { }
      }
    } catch { }

    // If real Egg_ pieces exist, this is the MOST robust path:
    // - does not bake geometry for non-skinned pieces
    // - DOES bake skinned Egg_* pieces into rigid meshes (SkinnedMesh renders
    //   pinned to its skeleton, ignoring its own transform; baking is required)
    // - avoids Context Lost
    const MIN_EGG_DETACH = 6
    if (eggDetachList.length >= MIN_EGG_DETACH) {
      const parentInv = new THREE.Matrix4()
      const rel = new THREE.Matrix4()
      const p = new THREE.Vector3()
      const q = new THREE.Quaternion()
      const s = new THREE.Vector3()
      try { parentInv.copy(modelRootRef.current.matrixWorld).invert() } catch { parentInv.identity() }

      // Debug opt-in: localStorage 'player_disassemble_bright'='1' paints each
      // rigid with a unique vibrant HSL color so broken pieces are impossible
      // to miss even if their original material is dark.
      const FORCE_BRIGHT = (() => {
        try { return window?.localStorage?.getItem('player_disassemble_bright') === '1' } catch { return false }
      })()
      // Diagnostic buffer for the current run — exposed via
      // window.__playerDisassembleDebugLastRun so you can inspect which nodes
      // actually became physics pieces and where they landed in world.
      const dbgRunBuf = []

      // Head grouping: all Skull_* meshes belong to the cranium/face/hair and
      // should fall as a single unit (not as disconnected fragments). We
      // collect their rigid children into a shared `headGroup` and push only
      // that group as a single piece at the end of the loop.
      const headGroup = new THREE.Group()
      headGroup.name = 'Head_rigid_group'
      headGroup.matrixAutoUpdate = true
      headGroup.userData.__disassembleOwned = true
      const headChildren = [] // rigids that should end up inside the group
      // Head-group classification: Skull_N siblings + any face features
      // (eyes, pupils, iris, hair, horns, mohawk, etc.) regardless of whether
      // they were named Egg_* or Skull_*. This guarantees the pupil stays
      // attached to its eye and the hair stays on the skull.
      // Face features ONLY — do NOT include generic 'skull'/'head' here,
      // because the rig names the whole upper body Skull_N and that would
      // send the ribcage back into the head group.
      const isHeadFeatureName = (name) => {
        const s = String(name || '').toLowerCase()
        if (!s) return false
        return /(eye|pupil|iris|lens|eyeball|cornea|lash|brow|hair|mohawk|horn|crest|mask|helmet|hat|feather|tooth|teeth|tongue|scalp|jaw_|spike|plume|crown|antler|antenna|fringe|tuft|bang|beard|comb|ridge|fin|cap|earring|fur|cowlick|ponytail|quiff)/.test(s)
      }
      const isSkullName = (name) => {
        const s = String(name || '')
        if (/^Skull\d/i.test(s)) return true
        return isHeadFeatureName(s)
      }

      // Detach + prepare pieces
      for (let i = 0; i < eggDetachList.length; i += 1) {
        const obj = eggDetachList[i]
        const origParent = obj.parent
        if (!origParent) { try { dbgRunBuf.push({ name: obj?.name, skip: 'no_parent' }) } catch { } ; continue }
        try { obj.updateMatrixWorld(true) } catch { }
        try { modelRootRef.current.updateMatrixWorld(true) } catch { }

        // Detect skinned mesh (the node itself or a descendant). SkinnedMesh
        // renders pinned to its skeleton, ignoring its own position/quaternion,
        // so for physics we need a BAKED rigid replacement instead of moving
        // the original.
        let skinnedTarget = null
        try {
          if (obj.isSkinnedMesh) skinnedTarget = obj
          else obj.traverse?.((c) => { if (!skinnedTarget && c?.isSkinnedMesh) skinnedTarget = c })
        } catch { }

        // `physicsObj` is what receives transforms in the fall/assemble phases.
        // For skinned nodes it's a new baked rigid mesh; for non-skinned it's
        // the original moved under piecesRoot.
        let physicsObj = obj

        if (skinnedTarget) {
          // Build a rigid replacement at the skinned mesh's current world pose.
          // This GLB uses KHR_mesh_quantization + KHR_draco_mesh_compression +
          // Auto-Rig Pro stretch-IK — vertices are stored in a normalized
          // int16 space whose dequantization scale lives in the skinning
          // shader, not the geometry. We use `applyBoneTransform` (CPU
          // skinning path) to resolve vertices into a space that, combined
          // with `parentInv`, renders at world-like size. Known trade-off:
          // stretch-IK bones can produce one-off asymmetric pieces
          // (e.g. one arm longer than the other). Acceptable for a shatter.
          try {
            try { skinnedTarget.skeleton?.update?.() } catch { }
            try { skinnedTarget.updateMatrixWorld(true) } catch { }
            const tHorno = medGolpe ? performance.now() : 0
            // en el marco de parentInv desde la misma pasada; las normales y
            // las cajas, una sola vez al final (antes se recorría cada malla
            // unas diez veces: applyMatrix4, translate y cinco cajas)
            const baked = bakeSkinnedGeometry(skinnedTarget, { marco: parentInv, normales: false, cajas: false })
            try { baked.computeBoundingBox() } catch { }
            // Shift geometry so the mesh's position represents its center —
            // important for natural rotation under angular velocity.
            const pieceCenter = new THREE.Vector3()
            try { baked.boundingBox?.getCenter?.(pieceCenter) } catch { }
            if (!Number.isFinite(pieceCenter.x)) pieceCenter.set(0, 0, 0)
            try {
              const pa = baked.attributes.position.array
              const cx = pieceCenter.x, cy = pieceCenter.y, cz = pieceCenter.z
              for (let k = 0; k < pa.length; k += 3) { pa[k] -= cx; pa[k + 1] -= cy; pa[k + 2] -= cz }
              baked.attributes.position.needsUpdate = true
              baked.boundingBox.min.sub(pieceCenter)
              baked.boundingBox.max.sub(pieceCenter)
              baked.computeBoundingSphere()
              normalesRapidas(baked)
            } catch { }
            if (medGolpe) medGolpe.hornear[obj.name] = +(performance.now() - tHorno).toFixed(1)

            const srcMat = Array.isArray(skinnedTarget.material) ? skinnedTarget.material[0] : skinnedTarget.material
            let rigidMat
            if (FORCE_BRIGHT) {
              const h = ((i * 0.61803398875) % 1 + 1) % 1
              rigidMat = new THREE.MeshBasicMaterial({
                color: new THREE.Color().setHSL(h, 0.95, 0.55),
                side: THREE.DoubleSide,
                toneMapped: false,
              })
              // Preserva el nombre del material original aunque el color se
              // pinte HSL aleatorio — sin esto, en modo debug bright el
              // clasificador Eye_cluster pierde AMBAS señales (nombre Y color)
              // y las pupilas siempre caen al fallback standalone.
              rigidMat.name = srcMat?.name || ''
            } else if (Array.isArray(skinnedTarget.material)) {
              // Malla con varios materiales (los lentes: armazón, micas, remaches):
              // la pieza conserva los tres, uno por grupo de la geometría.
              rigidMat = skinnedTarget.material.map((m) => createRigidMaterial(m))
            } else {
              rigidMat = createRigidMaterial(srcMat)
            }
            const rigid = new THREE.Mesh(baked, rigidMat)
            rigid.castShadow = true
            rigid.receiveShadow = true
            rigid.frustumCulled = false
            rigid.matrixAutoUpdate = true
            rigid.position.copy(pieceCenter)
            rigid.quaternion.identity()
            rigid.scale.set(1, 1, 1)
            rigid.userData.__disassembleOwned = true
            rigid.name = (obj.name || 'egg') + '_rigid'

            // Yellow outline hull: second mesh sharing the baked geometry,
            // rendered with the scene's outline material (BackSide + shader
            // expansion along normals). It's added as a CHILD of the rigid
            // so it inherits position/rotation automatically — no extra
            // physics bookkeeping needed.
            if (!FORCE_BRIGHT && outlineEnabled && outlineMaterial) {
              try {
                const outlineMesh = new THREE.Mesh(baked, outlineMaterial)
                outlineMesh.castShadow = false
                outlineMesh.receiveShadow = false
                outlineMesh.frustumCulled = false
                outlineMesh.name = rigid.name + '_outline'
                outlineMesh.renderOrder = -1
                outlineMesh.userData.__disassembleOwned = false // shared material
                // sin marca para la tinta: en el normal-pass sería otra variante del
                // programa (three la llavea con las luces) y compilaría en el rayo
                rigid.add(outlineMesh)
              } catch { }
            }

            // Head merge: Skull_* rigids go into headGroup (a single piece);
            // every other body part stays as its own piece.
            const goesToHead = isSkullName(obj.name)
            if (goesToHead) {
              headChildren.push({ rigid, centerPieceLocal: pieceCenter.clone() })
            } else {
              try { piecesRootRef.current.add(rigid) } catch { }
            }
            // Hide the original skinned node in place so it stops contributing
            // visually. On restore we'll set it back to visible.
            try { obj.visible = false } catch { }
            try { obj.userData.__disassembleRestoreVisibleOnly = true } catch { }
            try { disassembleRef.current.hiddenSkinned.push(obj) } catch { }
            physicsObj = rigid
            // Skip the per-piece data push for skull rigids — head aggregated below.
            if (goesToHead) { continue }
            try {
              const bb = baked.boundingBox
              const sz = bb ? new THREE.Vector3().subVectors(bb.max, bb.min) : null
              const triC = baked.index ? Math.floor(baked.index.count / 3) : 0
              // Sample vertex 0 raw value (BEFORE bake — from the source geo)
              const srcPosAttr = skinnedTarget.geometry.getAttribute('position')
              let v0 = null
              let v0norm = null
              try {
                if (srcPosAttr) {
                  v0 = [srcPosAttr.array[0], srcPosAttr.array[1], srcPosAttr.array[2]]
                  v0norm = !!srcPosAttr.normalized
                }
              } catch { }
              // Compute WORLD-SPACE bbox of the ORIGINAL skinned mesh (before hiding)
              let skinnedWorldBox = null
              try {
                const box = new THREE.Box3().setFromObject(skinnedTarget)
                const sz2 = new THREE.Vector3().subVectors(box.max, box.min)
                skinnedWorldBox = [+sz2.x.toFixed(3), +sz2.y.toFixed(3), +sz2.z.toFixed(3)]
              } catch { }
              dbgRunBuf.push({
                name: obj?.name || '(no-name)',
                path: 'rigid_bake',
                tri: triC,
                bakedSize: sz ? [+sz.x.toFixed(3), +sz.y.toFixed(3), +sz.z.toFixed(3)] : null,
                skinnedWorldBox,
                v0Raw: v0,
                v0normalized: v0norm,
                posAttrType: srcPosAttr?.array?.constructor?.name,
                center: [+pieceCenter.x.toFixed(3), +pieceCenter.y.toFixed(3), +pieceCenter.z.toFixed(3)],
              })
            } catch (err) {
              dbgRunBuf.push({ name: obj?.name, path: 'dbg_err', err: String(err) })
            }
          } catch (err) {
            try { dbgRunBuf.push({ name: obj?.name, path: 'bake_error', err: err?.message || String(err) }) } catch { }
            skinnedTarget = null // fall back to the non-skinned path below
          }
        }

        if (!skinnedTarget) {
          // Non-skinned path (e.g. Egg_EnergyBall): detach and move into piecesRoot.
          // Save the ORIGINAL local transform (relative to origParent) so we can
          // restore it on reassemble — otherwise the piece ends up at a wrong
          // offset when reparented (the animated hand bone has a very different
          // transform than modelRoot).
          const origLocalPos = obj.position.clone()
          const origLocalQuat = obj.quaternion.clone()
          const origLocalScale = obj.scale.clone()
          try {
            rel.multiplyMatrices(parentInv, obj.matrixWorld)
            rel.decompose(p, q, s)
          } catch {
            p.set(0, 0, 0); q.identity(); s.set(1, 1, 1)
          }
          try { origParent.remove(obj) } catch { }
          try { piecesRootRef.current.add(obj) } catch { }
          try {
            obj.traverse?.((n) => { try { n.matrixAutoUpdate = true } catch { } })
            obj.position.copy(p)
            obj.quaternion.copy(q)
            obj.scale.copy(s)
            obj.traverse?.((n) => {
              try { n.frustumCulled = false } catch { }
              try {
                if (n && (n.isMesh || n.isSkinnedMesh) && n.material) {
                  if (!n.userData.__disassembleRestoreMaterial) n.userData.__disassembleRestoreMaterial = n.material
                  const mats = Array.isArray(n.material) ? n.material : [n.material]
                  const cloned = mats.map((m) => {
                    try {
                      const mm = (m && m.isMaterial && typeof m.clone === 'function') ? clonarPiezaSuelta(m, n) : m
                      return mm
                    } catch { return m }
                  })
                  n.material = Array.isArray(n.material) ? cloned : cloned[0]
                }
              } catch { }
            })
            try { obj.updateMatrix?.() } catch { }
            try { obj.updateMatrixWorld?.(true) } catch { }
          } catch { }
          try {
            obj.userData.__disassembleRestore = {
              parent: origParent,
              localPos: origLocalPos,
              localQuat: origLocalQuat,
              localScale: origLocalScale,
            }
          } catch { }
          physicsObj = obj
        }

        // Physics data (bbox collision) — computed on physicsObj (rigid or original).
        let bottom = 0.12
        let radius = 0.12
        try {
          const wBox = new THREE.Box3().setFromObject(physicsObj)
          const pts = [
            new THREE.Vector3(wBox.min.x, wBox.min.y, wBox.min.z),
            new THREE.Vector3(wBox.min.x, wBox.min.y, wBox.max.z),
            new THREE.Vector3(wBox.min.x, wBox.max.y, wBox.min.z),
            new THREE.Vector3(wBox.min.x, wBox.max.y, wBox.max.z),
            new THREE.Vector3(wBox.max.x, wBox.min.y, wBox.min.z),
            new THREE.Vector3(wBox.max.x, wBox.min.y, wBox.max.z),
            new THREE.Vector3(wBox.max.x, wBox.max.y, wBox.min.z),
            new THREE.Vector3(wBox.max.x, wBox.max.y, wBox.max.z),
          ]
          const localBox = new THREE.Box3()
          for (let pi = 0; pi < pts.length; pi += 1) {
            pts[pi].applyMatrix4(parentInv)
            localBox.expandByPoint(pts[pi])
          }
          const localMinY = localBox.min.y
          const localMaxY = localBox.max.y
          // bottom offset: distance from node pivot (physicsObj.position.y) to actual minY
          const b = physicsObj.position.y - localMinY
          if (Number.isFinite(b) && b > 1e-6) bottom = b
          const sz = new THREE.Vector3()
          localBox.getSize(sz)
          const maxDim = Math.max(Math.abs(sz.x), Math.abs(sz.y), Math.abs(sz.z))
          if (Number.isFinite(maxDim) && maxDim > 1e-6) radius = Math.max(0.12, maxDim * 0.5)

          radius = THREE.MathUtils.clamp(radius, 0.12, 2.2)
          // if the box is empty, fallback
          if (!(Number.isFinite(localMaxY) && Number.isFinite(localMinY))) {
            bottom = 0.12; radius = 0.35
          }
        } catch { }

        const homePos = physicsObj.position.clone()
        const homeQuat = physicsObj.quaternion.clone()
        const data = {
          mesh: physicsObj,
          v: new THREE.Vector3(),
          w: new THREE.Vector3(),
          homePos,
          homeQuat,
          assembleStartPos: homePos.clone(),
          assembleStartQuat: homeQuat.clone(),
          centerLocal: homePos.clone(),
          bottom,
          radius,
          delayS: 0,
          started: false,
          releasePos: null,
          impulseV: null,
          impulseW: null,
          // los bóxers, la chamarra, el hoodie, la inflada, los pantalones y el beanie caen como tela (telaSuelta.js)
          esTela: ['boxers', 'chamarra', 'hoodie', 'inflada', 'pantalones', 'beanie'].includes(obj.userData?.accesorio) ? obj.userData.accesorio : false,
        }
        pieces.push(data)
      }

      // Consolidate TOP Skull_* rigids into a single head piece so the
      // cranium + eyes + hair fall as one object instead of scattered shards.
      // This rig names the whole upper body (ribcage, spine, arms...) as
      // Skull_N meshes, not just the head — so we filter by Y position and
      // only merge the top cluster into the head. The rest become individual
      // pieces so the torso actually breaks apart.
      if (headChildren.length > 0) {
        // Compute Y range of all skull children to find the real head cluster.
        let minY = Infinity
        let maxY = -Infinity
        for (let i = 0; i < headChildren.length; i += 1) {
          const y = headChildren[i].centerPieceLocal.y
          if (Number.isFinite(y)) {
            if (y < minY) minY = y
            if (y > maxY) maxY = y
          }
        }
        // Head = pieces within the top ~40% of the Y range. The rest go to
        // piecesRoot as their own individual rigid pieces. A larger cutoff
        // keeps the eyes/pupils/hair safely attached to the head even when
        // their baked center sits a bit below the skull crown.
        const rangeY = (Number.isFinite(minY) && Number.isFinite(maxY)) ? (maxY - minY) : 0
        const headCutoff = rangeY > 1e-4 ? (maxY - rangeY * 0.40) : -Infinity
        const realHeadChildren = []
        const bodyShards = []
        const eyeballShards = [] // yellow emissive — one per eyeball
        const pupilShards = []   // near-black — pupils (attach to nearest eyeball)
        const isEyeName = (name) => /(eye|eyeball|cornea|lens|iris)/i.test(String(name || ''))
        const isPupilName = (name) => /(pupil)/i.test(String(name || ''))
        // Classify by the ORIGINAL MATERIAL NAME (glTF materials "Eyes" /
        // "Pupils" — stable, independent of user color customization and of
        // skin shaders). This is the primary signal: characterColors.js lets
        // the user recolor "Eyes" to ANY hex (default #ffc500 amarillo, void
        // skin lo fuerza a #ffffff), lo que rompe cualquier heurística de
        // color ("emissive amarillo"). El nombre del material NUNCA cambia.
        const isEyeMaterialName = (name) => /^eyes?$/i.test(String(name || '').trim())
        const isPupilMaterialName = (name) => /^pupils?$/i.test(String(name || '').trim())
        const classifyByMaterialName = (rigid) => {
          try {
            const mat = Array.isArray(rigid?.material) ? rigid.material[0] : rigid?.material
            const n = mat?.name
            if (isPupilMaterialName(n)) return 'pupil'
            if (isEyeMaterialName(n)) return 'eye'
          } catch { }
          return null
        }
        // Classify a rigid's material: 'eye' (yellow emissive), 'pupil'
        // (near-black) or null. Using material instead of names because the
        // rig names every face shard generically (Skull_N). FALLBACK ONLY —
        // se rompe si el color de "Eyes" no es amarillo (custom / skin void).
        const classifyByMaterial = (rigid) => {
          try {
            const mat = Array.isArray(rigid?.material) ? rigid.material[0] : rigid?.material
            if (!mat) return null
            const col = mat.color
            const em = mat.emissive
            const emI = typeof mat.emissiveIntensity === 'number' ? mat.emissiveIntensity : 1
            if (em && emI > 0.05) {
              const er = em.r || 0; const eg = em.g || 0; const eb = em.b || 0
              const emSum = er + eg + eb
              if (emSum > 0.25) {
                const yellowish = (er > 0.35 && eg > 0.28 && eb < Math.max(er, eg) * 0.55)
                if (yellowish) return 'eye'
              }
            }
            if (col) {
              const cr = col.r || 0; const cg = col.g || 0; const cb = col.b || 0
              const lum = 0.299 * cr + 0.587 * cg + 0.114 * cb
              if (lum < 0.08) return 'pupil'
            }
          } catch { }
          return null
        }
        for (let i = 0; i < headChildren.length; i += 1) {
          const hc = headChildren[i]
          const rname = hc.rigid?.name || ''
          // Prioridad: (1) nombre del material original (Eyes/Pupils, estable
          // ante color custom/skins), (2) nombre del nodo/mesh (legacy, casi
          // nunca dispara en este GLB porque los shards se llaman Skull_N),
          // (3) heurística de color (fallback si el material perdió el name).
          let kind = classifyByMaterialName(hc.rigid)
          if (!kind) {
            if (isEyeName(rname)) kind = 'eye'
            else if (isPupilName(rname)) kind = 'pupil'
          }
          if (!kind) kind = classifyByMaterial(hc.rigid)
          if (kind === 'eye') { eyeballShards.push(hc); continue }
          if (kind === 'pupil') { pupilShards.push(hc); continue }
          // Face features stuck to the bone (hair/mohawk/teeth/jaw/etc.)
          // ALWAYS stay in head, regardless of Y position.
          const isFace = isHeadFeatureName(rname)
          if (isFace || hc.centerPieceLocal.y >= headCutoff) realHeadChildren.push(hc)
          else bodyShards.push(hc)
        }

        // Collapse old eyeShards concept into a proximity grouping: for each
        // pupil, attach it to the closest eyeball. Each eyeball (with its
        // attached pupils) becomes one Eye_cluster piece.
        const eyeShards = [] // legacy — kept for compatibility with stats below
        const eyeClusterMap = new Map() // eyeballIndex -> array of shards
        for (let i = 0; i < eyeballShards.length; i += 1) {
          eyeClusterMap.set(i, [eyeballShards[i]])
          eyeShards.push(eyeballShards[i])
        }
        if (eyeballShards.length > 0 && pupilShards.length > 0) {
          for (let pi = 0; pi < pupilShards.length; pi += 1) {
            const pShard = pupilShards[pi]
            let bestI = 0
            let bestD = Infinity
            for (let ei = 0; ei < eyeballShards.length; ei += 1) {
              const d2 = pShard.centerPieceLocal.distanceToSquared(eyeballShards[ei].centerPieceLocal)
              if (d2 < bestD) { bestD = d2; bestI = ei }
            }
            eyeClusterMap.get(bestI).push(pShard)
            eyeShards.push(pShard)
          }
        } else if (pupilShards.length > 0) {
          // No eyeballs detected — emit pupils standalone (rare).
          for (let pi = 0; pi < pupilShards.length; pi += 1) {
            eyeClusterMap.set(`p${pi}`, [pupilShards[pi]])
            eyeShards.push(pupilShards[pi])
          }
        }

        // Build eye pieces: each eyeball (with its nearest pupils) becomes one
        // Eye_cluster. Grouping by 3D proximity instead of X sign guarantees
        // the pupil stays with the correct eye even if the character is
        // rotated at disassemble time.
        if (eyeShards.length > 0) {
          const eyeClusters = Array.from(eyeClusterMap.values()).filter((a) => a.length > 0)
          for (let c = 0; c < eyeClusters.length; c += 1) {
            const cluster = eyeClusters[c]
            const eyeGroup = new THREE.Group()
            eyeGroup.name = `Eye_cluster_${c}`
            eyeGroup.userData.__disassembleOwned = true
            eyeGroup.matrixAutoUpdate = true
            const eCenter = new THREE.Vector3()
            for (let j = 0; j < cluster.length; j += 1) eCenter.add(cluster[j].centerPieceLocal)
            eCenter.multiplyScalar(1 / cluster.length)
            for (let j = 0; j < cluster.length; j += 1) {
              const { rigid, centerPieceLocal } = cluster[j]
              rigid.position.copy(centerPieceLocal).sub(eCenter)
              rigid.quaternion.identity()
              rigid.scale.set(1, 1, 1)
              eyeGroup.add(rigid)
            }
            eyeGroup.position.copy(eCenter)
            eyeGroup.quaternion.identity()
            eyeGroup.scale.set(1, 1, 1)
            try { piecesRootRef.current.add(eyeGroup) } catch { }

            let eBottom = 0.08; let eRadius = 0.12
            try {
              const wBox = new THREE.Box3().setFromObject(eyeGroup)
              const pts2 = [
                new THREE.Vector3(wBox.min.x, wBox.min.y, wBox.min.z),
                new THREE.Vector3(wBox.max.x, wBox.max.y, wBox.max.z),
              ]
              const lb = new THREE.Box3()
              for (let pi = 0; pi < pts2.length; pi += 1) {
                pts2[pi].applyMatrix4(parentInv)
                lb.expandByPoint(pts2[pi])
              }
              const b = eyeGroup.position.y - lb.min.y
              if (Number.isFinite(b) && b > 1e-6) eBottom = b
              const sz = new THREE.Vector3(); lb.getSize(sz)
              const maxDim = Math.max(Math.abs(sz.x), Math.abs(sz.y), Math.abs(sz.z))
              if (Number.isFinite(maxDim) && maxDim > 1e-6) eRadius = THREE.MathUtils.clamp(maxDim * 0.5, 0.08, 0.4)
            } catch { }

            const ehp = eyeGroup.position.clone()
            const ehq = eyeGroup.quaternion.clone()
            pieces.push({
              mesh: eyeGroup,
              v: new THREE.Vector3(),
              w: new THREE.Vector3(),
              homePos: ehp,
              homeQuat: ehq,
              assembleStartPos: ehp.clone(),
              assembleStartQuat: ehq.clone(),
              centerLocal: ehp.clone(),
              bottom: eBottom,
              radius: eRadius,
              delayS: 0,
              started: false,
              releasePos: null,
              impulseV: null,
              impulseW: null,
            })
          }
          try { dbgRunBuf.push({ name: 'eye_clusters', count: eyeClusters.length, eyeballs: eyeballShards.length, pupils: pupilShards.length }) } catch { }
        }

        // Cluster body shards (ribcage/spine tagged as Skull_*) into a small
        // number of Y-bands so the torso breaks apart into a handful of
        // chunks instead of ~20 tiny shards.
        const BODY_BAND_COUNT = 4
        if (bodyShards.length > 0) {
          let bMinY = Infinity
          let bMaxY = -Infinity
          for (let i = 0; i < bodyShards.length; i += 1) {
            const y = bodyShards[i].centerPieceLocal.y
            if (Number.isFinite(y)) { if (y < bMinY) bMinY = y; if (y > bMaxY) bMaxY = y }
          }
          const bRange = Math.max(1e-5, bMaxY - bMinY)
          const bands = []
          for (let i = 0; i < BODY_BAND_COUNT; i += 1) bands.push([])
          for (let i = 0; i < bodyShards.length; i += 1) {
            const hc = bodyShards[i]
            const t = THREE.MathUtils.clamp((hc.centerPieceLocal.y - bMinY) / bRange, 0, 0.99999)
            const b = Math.min(BODY_BAND_COUNT - 1, Math.floor(t * BODY_BAND_COUNT))
            bands[b].push(hc)
          }
          // Drop empty bands, merge tiny bands into neighbours.
          const filledBands = bands.filter((b) => b.length > 0)
          for (let i = 0; i < filledBands.length; i += 1) {
            const band = filledBands[i]
            // Build a Group holding all shards of this band so they fly as one chunk.
            const bandGroup = new THREE.Group()
            bandGroup.name = `Body_band_${i}`
            bandGroup.userData.__disassembleOwned = true
            bandGroup.matrixAutoUpdate = true
            const bandCenter = new THREE.Vector3()
            for (let j = 0; j < band.length; j += 1) bandCenter.add(band[j].centerPieceLocal)
            bandCenter.multiplyScalar(1 / band.length)
            for (let j = 0; j < band.length; j += 1) {
              const { rigid, centerPieceLocal } = band[j]
              rigid.position.copy(centerPieceLocal).sub(bandCenter)
              rigid.quaternion.identity()
              rigid.scale.set(1, 1, 1)
              bandGroup.add(rigid)
            }
            bandGroup.position.copy(bandCenter)
            bandGroup.quaternion.identity()
            bandGroup.scale.set(1, 1, 1)
            try { piecesRootRef.current.add(bandGroup) } catch { }

            // Physics data for this band.
            let bBottom = 0.12; let bRadius = 0.25
            try {
              const wBox = new THREE.Box3().setFromObject(bandGroup)
              const pts = [
                new THREE.Vector3(wBox.min.x, wBox.min.y, wBox.min.z),
                new THREE.Vector3(wBox.max.x, wBox.max.y, wBox.max.z),
              ]
              const localBox = new THREE.Box3()
              for (let pi = 0; pi < pts.length; pi += 1) {
                pts[pi].applyMatrix4(parentInv)
                localBox.expandByPoint(pts[pi])
              }
              const localMinY = localBox.min.y
              const bb = bandGroup.position.y - localMinY
              if (Number.isFinite(bb) && bb > 1e-6) bBottom = bb
              const sz = new THREE.Vector3()
              localBox.getSize(sz)
              const maxDim = Math.max(Math.abs(sz.x), Math.abs(sz.y), Math.abs(sz.z))
              if (Number.isFinite(maxDim) && maxDim > 1e-6) bRadius = THREE.MathUtils.clamp(maxDim * 0.5, 0.12, 2.2)
            } catch { }

            const bHomePos = bandGroup.position.clone()
            const bHomeQuat = bandGroup.quaternion.clone()
            pieces.push({
              mesh: bandGroup,
              v: new THREE.Vector3(),
              w: new THREE.Vector3(),
              homePos: bHomePos,
              homeQuat: bHomeQuat,
              assembleStartPos: bHomePos.clone(),
              assembleStartQuat: bHomeQuat.clone(),
              centerLocal: bHomePos.clone(),
              bottom: bBottom,
              radius: bRadius,
              delayS: 0,
              started: false,
              releasePos: null,
              impulseV: null,
              impulseW: null,
            })
          }
          try { dbgRunBuf.push({ name: 'body_bands', bands: filledBands.length, shards: bodyShards.length, headCutoffY: headCutoff, maxY, minY }) } catch { }
        }

        // Build the head group from the TOP-cluster skull rigids only.
        if (realHeadChildren.length === 0) {
          // Unexpected: nothing qualified as head; fall back to original behavior.
          for (let i = 0; i < headChildren.length; i += 1) realHeadChildren.push(headChildren[i])
        }
        const headCenter = new THREE.Vector3()
        for (let i = 0; i < realHeadChildren.length; i += 1) {
          headCenter.add(realHeadChildren[i].centerPieceLocal)
        }
        headCenter.multiplyScalar(1 / realHeadChildren.length)
        for (let i = 0; i < realHeadChildren.length; i += 1) {
          const { rigid, centerPieceLocal } = realHeadChildren[i]
          rigid.position.copy(centerPieceLocal).sub(headCenter)
          headGroup.add(rigid)
        }
        headGroup.position.copy(headCenter)
        headGroup.quaternion.identity()
        headGroup.scale.set(1, 1, 1)
        try { piecesRootRef.current.add(headGroup) } catch { }

        // Physics data for the head as a single piece.
        let hBottom = 0.12
        let hRadius = 0.35
        try {
          const wBox = new THREE.Box3().setFromObject(headGroup)
          const pts = [
            new THREE.Vector3(wBox.min.x, wBox.min.y, wBox.min.z),
            new THREE.Vector3(wBox.min.x, wBox.min.y, wBox.max.z),
            new THREE.Vector3(wBox.min.x, wBox.max.y, wBox.min.z),
            new THREE.Vector3(wBox.min.x, wBox.max.y, wBox.max.z),
            new THREE.Vector3(wBox.max.x, wBox.min.y, wBox.min.z),
            new THREE.Vector3(wBox.max.x, wBox.min.y, wBox.max.z),
            new THREE.Vector3(wBox.max.x, wBox.max.y, wBox.min.z),
            new THREE.Vector3(wBox.max.x, wBox.max.y, wBox.max.z),
          ]
          const localBox = new THREE.Box3()
          for (let pi = 0; pi < pts.length; pi += 1) {
            pts[pi].applyMatrix4(parentInv)
            localBox.expandByPoint(pts[pi])
          }
          const b = headGroup.position.y - localBox.min.y
          if (Number.isFinite(b) && b > 1e-6) hBottom = b
          const sz = new THREE.Vector3()
          localBox.getSize(sz)
          const maxDim = Math.max(Math.abs(sz.x), Math.abs(sz.y), Math.abs(sz.z))
          if (Number.isFinite(maxDim) && maxDim > 1e-6) hRadius = THREE.MathUtils.clamp(maxDim * 0.5, 0.12, 2.2)
        } catch { }

        const hHomePos = headGroup.position.clone()
        const hHomeQuat = headGroup.quaternion.clone()
        pieces.push({
          mesh: headGroup,
          v: new THREE.Vector3(),
          w: new THREE.Vector3(),
          homePos: hHomePos,
          homeQuat: hHomeQuat,
          assembleStartPos: hHomePos.clone(),
          assembleStartQuat: hHomeQuat.clone(),
          centerLocal: hHomePos.clone(),
          bottom: hBottom,
          radius: hRadius,
          delayS: 0,
          started: false,
          releasePos: null,
          impulseV: null,
          impulseW: null,
        })
        try { dbgRunBuf.push({ name: 'Head_merged', path: 'head_group', childCount: headChildren.length }) } catch { }
      }

      try {
        window.__playerDisassembleDebugLastRun = { eggNodesSeen, eggDetachList: eggDetachList.length, piecesMade: pieces.length, entries: dbgRunBuf }
        // Also print a readable table to the console for easy copy/paste.
        try { console.table(dbgRunBuf) } catch { }
        try { console.log('[disassemble] dbgRunBuf JSON:', JSON.stringify(dbgRunBuf, null, 2)) } catch { }
      } catch { }

      if (!pieces.length) {
        try { window.__playerDisassembleLastFailReason = 'egg_detach_empty' } catch { }
        return false
      }

      // Post-process: subdivide oversized rigid pieces (torso/ribcage) so they
      // break apart as multiple chunks instead of flying as one large block.
      // Head group is identified by name and always kept intact.
      // Disabled — the Skull_* Y-band clustering already gives the right
      // number of torso chunks, further subdivision produces too much debris.
      if (false) try {
        const sliceGeometry = (srcGeo, nChunks) => {
          try {
            const idx2 = srcGeo.index?.array
            const pos2 = srcGeo.getAttribute('position')
            if (!idx2 || !pos2) return null
            const triC = Math.floor(idx2.length / 3)
            if (triC < 60 || nChunks < 2) return null
            let ax = 0
            try {
              srcGeo.computeBoundingBox()
              const bb = srcGeo.boundingBox
              if (bb) {
                const sx = bb.max.x - bb.min.x
                const sy = bb.max.y - bb.min.y
                const sz = bb.max.z - bb.min.z
                ax = sy > sx && sy > sz ? 1 : (sz > sx && sz > sy ? 2 : 0)
              }
            } catch { }
            const v0 = new THREE.Vector3(); const v1 = new THREE.Vector3(); const v2 = new THREE.Vector3()
            const tris = new Array(triC)
            for (let t = 0; t < triC; t += 1) {
              const a = idx2[t * 3 + 0]; const b = idx2[t * 3 + 1]; const c = idx2[t * 3 + 2]
              v0.fromBufferAttribute(pos2, a); v1.fromBufferAttribute(pos2, b); v2.fromBufferAttribute(pos2, c)
              const cx = (v0.x + v1.x + v2.x) / 3; const cy = (v0.y + v1.y + v2.y) / 3; const cz = (v0.z + v1.z + v2.z) / 3
              tris[t] = { t, key: ax === 0 ? cx : (ax === 1 ? cy : cz) }
            }
            tris.sort((p0, q0) => p0.key - q0.key)
            const per = Math.ceil(triC / nChunks)
            const attrs = srcGeo.attributes || {}
            const res = []
            for (let ci = 0; ci < nChunks; ci += 1) {
              const start = ci * per; const end = Math.min(triC, start + per)
              if (end - start < 1) continue
              const oldToNew2 = new Map()
              const newIdx2 = new (idx2.constructor)((end - start) * 3)
              let newCount2 = 0
              for (let i = start; i < end; i += 1) {
                const tt = tris[i].t
                for (let k = 0; k < 3; k += 1) {
                  const o = idx2[tt * 3 + k]
                  let nv = oldToNew2.get(o)
                  if (nv === undefined) { nv = newCount2; oldToNew2.set(o, newCount2); newCount2 += 1 }
                  newIdx2[(i - start) * 3 + k] = nv
                }
              }
              const subGeo = new THREE.BufferGeometry()
              Object.keys(attrs).forEach((k) => {
                const a = attrs[k]
                if (!a || !a.array || typeof a.itemSize !== 'number') return
                const itemSize = a.itemSize
                const Ctor = a.array.constructor
                const na = new Ctor(newCount2 * itemSize)
                for (const [oldI, newI] of oldToNew2.entries()) {
                  const so = oldI * itemSize; const doff = newI * itemSize
                  for (let j = 0; j < itemSize; j += 1) na[doff + j] = a.array[so + j]
                }
                subGeo.setAttribute(k, new THREE.BufferAttribute(na, itemSize, a.normalized))
              })
              subGeo.setIndex(new THREE.BufferAttribute(newIdx2, 1))
              try { subGeo.computeBoundingBox() } catch { }
              try { subGeo.computeBoundingSphere() } catch { }
              if (!subGeo.getAttribute('normal')) { try { subGeo.computeVertexNormals() } catch { } }
              res.push(subGeo)
            }
            return res.length ? res : null
          } catch { return null }
        }

        // Compute threshold based on average triangle count across pieces.
        let total = 0
        const triCounts = pieces.map((pp) => {
          try {
            const g = pp?.mesh?.geometry
            const c = g?.index ? Math.floor(g.index.count / 3) : 0
            total += c
            return c
          } catch { return 0 }
        })
        const avg = total / Math.max(1, pieces.length)
        const thresh = Math.max(400, avg * 1.6)
        const newPieces = []
        for (let i = 0; i < pieces.length; i += 1) {
          const p = pieces[i]
          const m = p?.mesh
          const tc = triCounts[i]
          const isHead = !!(m && (m.name === 'Head_rigid_group' || /head/i.test(m.name || '')))
          if (isHead || tc <= thresh || !m?.geometry) {
            newPieces.push(p)
            continue
          }
          const nChunks = THREE.MathUtils.clamp(Math.round(tc / Math.max(300, avg)), 2, 6)
          const subs = sliceGeometry(m.geometry, nChunks)
          if (!subs || subs.length < 2) { newPieces.push(p); continue }
          // Build a rigid mesh per sub-geometry, reusing the original material.
          const srcMat = Array.isArray(m.material) ? m.material[0] : m.material
          const parent = m.parent || piecesRootRef.current
          const worldPos = m.position.clone()
          const worldQuat = m.quaternion.clone()
          try { parent.remove(m) } catch { }
          for (let sj = 0; sj < subs.length; sj += 1) {
            const subGeo = subs[sj]
            // Recenter geometry so rotation is natural.
            let subCenter = new THREE.Vector3()
            try { subGeo.boundingBox?.getCenter?.(subCenter) } catch { }
            if (!Number.isFinite(subCenter.x)) subCenter.set(0, 0, 0)
            try {
              subGeo.translate(-subCenter.x, -subCenter.y, -subCenter.z)
              subGeo.computeBoundingBox()
              subGeo.computeBoundingSphere()
            } catch { }
            const subMesh = new THREE.Mesh(subGeo, srcMat)
            subMesh.castShadow = true
            subMesh.receiveShadow = true
            subMesh.frustumCulled = false
            subMesh.matrixAutoUpdate = true
            subMesh.userData.__disassembleOwned = true
            subMesh.name = (m.name || 'piece') + '_s' + sj
            // Apply original mesh world offset + local sub-center offset rotated by original quat.
            const offset = subCenter.clone().applyQuaternion(worldQuat)
            subMesh.position.copy(worldPos).add(offset)
            subMesh.quaternion.copy(worldQuat)
            try { parent.add(subMesh) } catch { }

            // Radius/bottom from sub geometry.
            let sBottom = 0.12; let sRadius = 0.12
            try {
              const bb = subGeo.boundingBox
              if (bb) {
                const b = -bb.min.y
                if (Number.isFinite(b) && b > 1e-6) sBottom = b
              }
              const bs = subGeo.boundingSphere
              if (bs && Number.isFinite(bs.radius) && bs.radius > 1e-6) sRadius = bs.radius
            } catch { }

            const homePos = subMesh.position.clone()
            const homeQuat = subMesh.quaternion.clone()
            newPieces.push({
              mesh: subMesh,
              v: new THREE.Vector3(),
              w: new THREE.Vector3(),
              homePos,
              homeQuat,
              assembleStartPos: homePos.clone(),
              assembleStartQuat: homeQuat.clone(),
              centerLocal: homePos.clone(),
              bottom: sBottom,
              radius: sRadius,
              delayS: 0,
              started: false,
              releasePos: null,
              impulseV: null,
              impulseW: null,
            })
          }
        }
        if (newPieces.length > pieces.length) {
          try { console.log('[disassemble] subdivided', pieces.length, '->', newPieces.length, 'pieces') } catch { }
          pieces.length = 0
          for (let i = 0; i < newPieces.length; i += 1) pieces.push(newPieces[i])
        }
      } catch { }

      const tFisica = medGolpe ? performance.now() : 0
      prepararFisicaPiezas(pieces)
      if (medGolpe) {
        medGolpe.antesDeFisica = +(tFisica - medGolpe.t0).toFixed(1)
        medGolpe.fisica = +(performance.now() - tFisica).toFixed(1)
        medGolpe.total = +(performance.now() - medGolpe.t0).toFixed(1)
        window.__despieceGolpe = medGolpe
        window.__despieceMs = { cuadros: 0, peor: 0 }
      }
      // con los tubos de la nuca de la Cyborg puestos, al tronarse salpica el líquido (HomeScene, SalpicaTubos)
      try {
        if (propsRef.current.mallas?.some((m) => m.userData.accesorio === 'cyborgTubos' && m.visible)) {
          const cuello = scene.getObjectByName('neckx')
          if (cuello) {
            const p = cuello.getWorldPosition(new THREE.Vector3())
            window.dispatchEvent(new CustomEvent('cyborg-salpica', { detail: { x: p.x, y: p.y, z: p.z } }))
          }
        }
      } catch { }
      disassembleActiveRef.current = true
      disassembleRef.current.phase = 'fall'
      disassembleRef.current.t = 0
      disassembleRef.current.pieces = pieces

      const center = new THREE.Vector3()
      for (let i = 0; i < pieces.length; i += 1) center.add(pieces[i].homePos)
      center.multiplyScalar(1 / Math.max(1, pieces.length))

      // Instant simultaneous release: every piece drops from its rest pose at
      // the same moment and gravity takes over. Small random angular and
      // lateral kicks prevent pieces from falling in a perfectly aligned
      // stack, but NO upward impulse — the effect is "character suddenly
      // comes apart", not "pieces launched into the air".
      try {
        for (let i = 0; i < pieces.length; i += 1) {
          const it = pieces[i]
          it.delayS = 0
          it.started = false
          try { it.mesh.visible = true } catch { }
          try { it.mesh.position.copy(it.homePos) } catch { }
          try { it.mesh.quaternion.copy(it.homeQuat) } catch { }
          it.v.set(0, 0, 0)
          it.w.set(0, 0, 0)

          // Release at the rest pose — no upward push, no outward offset.
          const releasePos = it.homePos.clone()

          // Explosive radial burst — pieces fly outward and upward before gravity pulls them down.
          const dir = it.homePos.clone().sub(center)
          dir.y = 0
          if (dir.lengthSq() < 1e-6) {
            const a = i * 2.399963229728653
            dir.set(Math.cos(a), 0, Math.sin(a))
          }
          dir.normalize()
          const lateralKick = 1.4 + Math.random() * 0.8
          const impulseV = new THREE.Vector3().addScaledVector(dir, lateralKick)
          impulseV.y = 2.5 + Math.random() * 1.8
          const impulseW = new THREE.Vector3(
            (Math.random() - 0.5) * 6.0,
            (Math.random() - 0.5) * 6.0,
            (Math.random() - 0.5) * 6.0,
          )

          it.releasePos = releasePos
          it.impulseV = impulseV
          it.impulseW = impulseW
        }
        disassembleRef.current.maxDelayS = 0
      } catch {
        disassembleRef.current.maxDelayS = 0
      }

      applyModelOpacity(0)

      // Save stats/snapshot for console (same as the bake path)
      try {
        // @ts-ignore
        window.__playerDisassembleLastStart = snapshotDisassemble()
        // @ts-ignore
        window.__playerDisassembleMeshStats = {
          path: 'egg_detach',
          eggDetach: pieces.length,
          eggSeen: eggDetachList.length,
          eggNodesSeen,
          eggMeshesFound,
          nameSamples: eggDetachList.slice(0, 24).map((o) => o?.name || '(no-name)'),
        }
      } catch { }
      return true
    }
    // If we did not reach the minimum, save diagnostics for console.
    try {
      // @ts-ignore
      window.__playerDisassembleMeshStats = {
        path: 'egg_detach_missing',
        eggSeen: eggDetachList.length,
        eggNodesSeen,
        eggMeshesFound,
        nameSamples: eggDetachList.slice(0, 24).map((o) => o?.name || '(no-name)'),
      }
      // @ts-ignore
      window.__playerDisassembleLastFailReason = 'egg_detach_missing'
    } catch { }

    // 0) Prefer pre-baked rigid pieces (if they exist in the GLB).
    // This avoids ALL Skinning/Armature and micro-mesh problems.
    // BUT: if the asset has only 1-2 meshes tagged Rigid_ (e.g. a sphere),
    // using it would make the character disappear leaving only that piece.
    const authoredRigid = collectAuthoredRigidPieces(scene)
    const allowAuthoredRigid = (() => {
      try { return window?.localStorage?.getItem('player_disassemble_use_rigid') !== '0' } catch { return true }
    })()
    const MIN_RIGID_PIECES = 6
    if (allowAuthoredRigid && authoredRigid && authoredRigid.length >= MIN_RIGID_PIECES) {
      const parentInv = new THREE.Matrix4()
      try { parentInv.copy(modelRootRef.current.matrixWorld).invert() } catch { parentInv.identity() }
      const rel = new THREE.Matrix4()
      const center = new THREE.Vector3()
      let centerCount = 0

      for (let i = 0; i < authoredRigid.length; i += 1) {
        const src = authoredRigid[i]

        let geo
        try { geo = src.geometry.clone() } catch { continue }
        let mat
        try { mat = createRigidMaterial(src.material) } catch { mat = new THREE.MeshStandardMaterial({ color: new THREE.Color('#ffffff') }) }

        // Bake mesh transform into geometry (root local space)
        try {
          rel.multiplyMatrices(parentInv, src.matrixWorld)
          geo.applyMatrix4(rel)
        } catch { }
        try { geo.computeBoundingBox() } catch { }
        try { geo.computeBoundingSphere() } catch { }

        const pieceCenter = new THREE.Vector3()
        try { geo.boundingBox?.getCenter?.(pieceCenter) } catch { }
        try {
          geo.translate(-pieceCenter.x, -pieceCenter.y, -pieceCenter.z)
          try { geo.computeVertexNormals() } catch { }
          geo.computeBoundingBox()
          geo.computeBoundingSphere()
        } catch { }

        const rigid = new THREE.Mesh(geo, mat)
        rigid.castShadow = true
        rigid.receiveShadow = true
        rigid.frustumCulled = false
        rigid.position.copy(pieceCenter)
        rigid.quaternion.identity()
        rigid.scale.set(1, 1, 1)

        // bottom/radius
        let bottom = 0.12
        try {
          const bb = geo.boundingBox
          if (bb) {
            const b = -bb.min.y
            if (Number.isFinite(b) && b > 1e-6) bottom = b
          }
        } catch { }
        let radius = 0.12
        try {
          const bs = geo.boundingSphere
          if (bs && Number.isFinite(bs.radius) && bs.radius > 1e-6) radius = bs.radius
        } catch { }

        const homePos = rigid.position.clone()
        const homeQuat = rigid.quaternion.clone()
        const data = {
          mesh: rigid,
          v: new THREE.Vector3(),
          w: new THREE.Vector3(),
          homePos,
          homeQuat,
          assembleStartPos: homePos.clone(),
          assembleStartQuat: homeQuat.clone(),
          centerLocal: pieceCenter.clone(),
          bottom,
          radius,
        }
        pieces.push(data)
        center.add(homePos); centerCount += 1
        try { piecesRootRef.current.add(rigid) } catch { }
      }

      if (pieces.length) {
        if (centerCount > 0) center.multiplyScalar(1 / centerCount)
        // Reuse the same spawn/impulse logic

      }

      try {
        // @ts-ignore
        window.__playerDisassembleMeshStats = { ...(window.__playerDisassembleMeshStats || {}), path: 'authoredRigid', authoredRigid: authoredRigid.length }
      } catch { }
    }

    // Debug: axes to visualize the pieces root (if invisible, the problem is render/canvas)
    if (dbg.axes) {
      try {
        const axes = new THREE.AxesHelper(2.0)
        axes.renderOrder = 1000
        axes.frustumCulled = false
        piecesRootRef.current.add(axes)
      } catch { }
    }

    // If no authored baked pieces exist, use the runtime bake pipeline
    const parentInv = new THREE.Matrix4()
    try { parentInv.copy(modelRootRef.current.matrixWorld).invert() } catch { parentInv.identity() }
    const rel = new THREE.Matrix4()
    const tmpCenter = new THREE.Vector3()
    const tmpSize = new THREE.Vector3()

    // Approximate center for radial push (in root space)
    const center = new THREE.Vector3()
    let centerCount = 0
    let meshSeen = 0
    let meshBuilt = 0
    let meshKept = 0
    let meshSkippedTiny = 0
    let meshSkippedTris = 0
    let meshSkippedName = 0
    let meshDroppedCap = 0
    const dbgList = []
    let hasEggPrefix = false
    let eggSeen = 0
    const nameSamples = []

    // Prepass: count renderable meshes + detect the primary SkinnedMesh.
    // Many rigs pack the entire body in a single SkinnedMesh even if it looks like separate pieces.
    let renderableMeshCount = 0
    let bestSkinned = null
    let bestSkinnedTri = 0
    try {
      scene.traverse((o) => {
        // @ts-ignore
        if (!o || (!o.isMesh && !o.isSkinnedMesh)) return
        // @ts-ignore
        if (!o.geometry || !o.material) return
        renderableMeshCount += 1
        // @ts-ignore
        if (o.isSkinnedMesh) {
          let tri = 0
          try {
            const g = o.geometry
            if (g?.index?.array) tri = Math.floor(g.index.array.length / 3)
            else if (g?.attributes?.position?.count) tri = Math.floor(g.attributes.position.count / 3)
          } catch { }
          if (tri > bestSkinnedTri) { bestSkinnedTri = tri; bestSkinned = o }
        }
      })
    } catch { }

    // Cheap prepass (no bake): if the GLB has Egg_ pieces, use ONLY those.
    // This avoids baking 100+ meshes (main cause of Context Lost).
    const eggMeshes = []
    if (!pieces.length) {
      try {
        scene.traverse((o) => {
          // @ts-ignore
          if (!o || (!o.isMesh && !o.isSkinnedMesh)) return
          // @ts-ignore
          if (!o.geometry || !o.material) return
          const tag = getEggTagFromAncestors(o)
          if (tag) eggMeshes.push({ o, tag })
        })
      } catch { }
      // Important: some GLBs have only 1-2 Egg_* nodes (e.g. an accessory).
      // If we activate Egg_ mode with too few pieces, the character disappears
      // and only those piece(s) remain. That is why we require a minimum.
      eggSeen = eggMeshes.length
      const MIN_EGG_MESHES = 6
      hasEggPrefix = eggMeshes.length >= MIN_EGG_MESHES
    }

    // Build candidates:
    // - If Egg_ exists: iterate only over eggMeshes.
    // - If no Egg_: full traverse.
    const buildCandidateFrom = (o, eggTag = '') => {

      // @ts-ignore
      if (!o || (!o.isMesh && !o.isSkinnedMesh)) return
      // @ts-ignore
      if (!o.geometry || !o.material) return
      // @ts-ignore
      const isSkinned = !!o.isSkinnedMesh
      const srcMesh = o
      meshSeen += 1
      const nameRaw = (srcMesh?.name || '').toString()
      if (nameSamples.length < 24) nameSamples.push({ name: nameRaw || '(no-name)', eggTag: eggTag || null })

      // For SkinnedMesh: ensure bone matrices are updated before baking
      if (isSkinned) {
        try { srcMesh.visible = true } catch { }
        try { srcMesh.updateMatrixWorld(true) } catch { }
        try { srcMesh.skeleton?.update?.() } catch { }
      }

      // Bake geometry if skinned; otherwise clone
      let geo
      try {
        geo = isSkinned ? bakeSkinnedGeometry(srcMesh) : srcMesh.geometry.clone()
        try { geo.computeBoundingSphere() } catch { }
      } catch {
        return
      }

      // If the character is a single (or few) skinned mesh(es), we need to split it into pieces.
      // Many rigs export the entire body as a single SkinnedMesh even if it looks like parts.
      const forceSplit = (() => {
        try { return window?.localStorage?.getItem('player_disassemble_force_split') === '1' } catch { return false }
      })()
      const isPrimarySkinned = !!(isSkinned && bestSkinned && (bestSkinned === srcMesh) && bestSkinnedTri >= 800)
      // Split the primary skinned mesh almost always (cap at 18) to guarantee multiple pieces.
      const shouldSplitThisMesh = !!(isPrimarySkinned && (forceSplit || true))

      const emitCandidateFromGeo = (geoIn, srcMatIn, suffix = '') => {
        // We want real pieces from the model:
        // - if no split: 1 piece per mesh
        // - if split: multiple pieces by islands/chunks
        const mat = createRigidMaterial(srcMatIn)

        // Robust transform: bake mesh matrixWorld into geometry (root local space)
        let pieceGeo = geoIn
        try {
          rel.multiplyMatrices(parentInv, srcMesh.matrixWorld)
          pieceGeo.applyMatrix4(rel)
        } catch { }
        // Robust bounds: some skinned meshes may produce invalid bbox (NaN/Inf).
        try { pieceGeo.computeBoundingSphere() } catch { }
        try { pieceGeo.computeBoundingBox() } catch { }
        // Recenter geometry to mesh center so the pivot is correct.
        let pieceCenter = new THREE.Vector3(0, 0, 0)
        let centerOk = false
        try {
          const bb = pieceGeo.boundingBox
          if (bb) {
            bb.getCenter(pieceCenter)
            centerOk = [pieceCenter.x, pieceCenter.y, pieceCenter.z].every((v) => Number.isFinite(v))
          }
        } catch { }
        if (!centerOk) {
          try {
            const bs = pieceGeo.boundingSphere
            if (bs?.center) {
              pieceCenter.copy(bs.center)
              centerOk = [pieceCenter.x, pieceCenter.y, pieceCenter.z].every((v) => Number.isFinite(v))
            }
          } catch { }
        }
        try {
          pieceGeo.translate(-pieceCenter.x, -pieceCenter.y, -pieceCenter.z)
          if (!dbg.proxy) {
            // applyMatrix4 already bakes the full scale/rot/pos
            try { pieceGeo.computeVertexNormals() } catch { }
          }
          pieceGeo.computeBoundingSphere()
          pieceGeo.computeBoundingBox()
        } catch { }

        // Triangle metric (for discarding micro meshes)
        let triCount = 0
        try {
          if (pieceGeo.index?.array) triCount = Math.floor(pieceGeo.index.array.length / 3)
          else if (pieceGeo.attributes?.position?.count) triCount = Math.floor(pieceGeo.attributes.position.count / 3)
        } catch { }

        let finalMat = mat
        // Auto-proxy: if geometry ended up with invalid/ultra-small bounds, use a cube.
        let autoProxy = false
        let sizeHintAuto = 0.45
        try {
          const bb = pieceGeo.boundingBox
          if (bb) {
            const sz = new THREE.Vector3()
            bb.getSize(sz)
            const m = Math.max(Math.abs(sz.x), Math.abs(sz.y), Math.abs(sz.z))
            if (Number.isFinite(m) && m > 1e-6) sizeHintAuto = m
            if (!Number.isFinite(m) || m < 0.02) autoProxy = true
          } else {
            autoProxy = true
          }
        } catch {
          autoProxy = true
        }
        if (!autoProxy) {
          if (!centerOk) autoProxy = true
        }
        if (autoProxy && !dbg.proxy) {
          const s = THREE.MathUtils.clamp(sizeHintAuto || 0.45, 0.12, 1.6)
          try { pieceGeo = new THREE.BoxGeometry(s, s, s) } catch { }
          try {
            const id = (pieces.length + 1) * 0.61803398875
            const hue = id - Math.floor(id)
            finalMat = new THREE.MeshBasicMaterial({ color: new THREE.Color().setHSL(hue, 0.95, 0.6), transparent: false, opacity: 1, side: THREE.DoubleSide })
            finalMat.toneMapped = false
            try { finalMat.depthTest = false; finalMat.depthWrite = false } catch { }
          } catch { }
        }

        if (dbg.normalMaterial) {
          finalMat = new THREE.MeshNormalMaterial({ transparent: false, opacity: 1, side: THREE.DoubleSide })
          finalMat.toneMapped = false
        } else if (dbg.wire) {
          finalMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#00ff88'), wireframe: true, transparent: false, opacity: 1, side: THREE.DoubleSide })
          finalMat.toneMapped = false
        } else if (dbg.noDepthTest) {
          finalMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffffff'), transparent: false, opacity: 1, side: THREE.DoubleSide })
          finalMat.toneMapped = false
          try { finalMat.depthTest = false; finalMat.depthWrite = false } catch { }
        } else if (dbg.proxy) {
          const id = (pieces.length + 1) * 0.61803398875
          const hue = id - Math.floor(id)
          finalMat = new THREE.MeshBasicMaterial({ color: new THREE.Color().setHSL(hue, 0.95, 0.6), transparent: false, opacity: 1, side: THREE.DoubleSide })
          finalMat.toneMapped = false
          try { finalMat.depthTest = false; finalMat.depthWrite = false } catch { }
        }

        const rigid = new THREE.Mesh(pieceGeo, finalMat)
        rigid.userData.__disassembleOwned = true
        rigid.castShadow = true
        rigid.receiveShadow = true
        rigid.frustumCulled = false
        rigid.renderOrder = (dbg.noDepthTest || dbg.proxy) ? 999 : 0
        try { rigid.name = `${nameRaw || '(no-name)'}${suffix}` } catch { }

        rigid.position.copy(pieceCenter)
        rigid.quaternion.identity()
        rigid.scale.set(1, 1, 1)

        const homePos = rigid.position.clone()
        const homeQuat = rigid.quaternion.clone()

        let bottom = 0.12
        try {
          const bb = pieceGeo.boundingBox
          if (bb) {
            const b = -bb.min.y
            if (Number.isFinite(b) && b > 1e-6) bottom = b
          }
        } catch { }
        let radius = 0.12
        try {
          const bs = pieceGeo.boundingSphere
          if (bs && Number.isFinite(bs.radius) && bs.radius > 1e-6) radius = bs.radius
        } catch { }

        const data = {
          mesh: rigid,
          v: new THREE.Vector3(),
          w: new THREE.Vector3(),
          homePos,
          homeQuat,
          assembleStartPos: homePos.clone(),
          assembleStartQuat: homeQuat.clone(),
          centerLocal: pieceCenter.clone(),
          bottom,
          radius,
        }

        meshBuilt += 1
        let maxDim = 0
        let vol = 0
        try {
          pieceGeo.computeBoundingBox()
          if (pieceGeo.boundingBox) {
            pieceGeo.boundingBox.getSize(tmpSize)
            maxDim = Math.max(Math.abs(tmpSize.x), Math.abs(tmpSize.y), Math.abs(tmpSize.z))
            vol = Math.abs(tmpSize.x * tmpSize.y * tmpSize.z)
          }
        } catch { }
        const name = `${nameRaw}${suffix}`
        candidates.push({ data, maxDim, vol, triCount, name, eggTag, skinned: !!isSkinned })

        if (dbg.enabled) {
          try { dbgList.push({ name: name || '(no-name)', skinned: !!isSkinned, maxDim, vol, triCount }) } catch { }
        }
      }

      if (shouldSplitThisMesh) {
        // Prefer bone-group split (one piece per limb) — yields clean ragdoll
        // chunks instead of spatial slices. Falls back to islands/chunks if
        // the mesh lacks skin attributes or the split produced <2 groups.
        let parts = []
        try {
          if (isSkinned) {
            const bonePartsTry = splitGeometryByBoneGroups(srcMesh, geo)
            if (bonePartsTry && bonePartsTry.length >= 2) parts = bonePartsTry
          }
        } catch {
          parts = []
        }
        if (!parts || parts.length < 2) {
          try {
            parts = splitGeometryByGroupsOrIslands(geo, srcMesh.material) || []
          } catch {
            parts = []
          }
        }
        if (parts && parts.length > 1) {
          // Cap to avoid cost explosion
          const CAP = 18
          const used = parts.slice(0, CAP)
          for (let i = 0; i < used.length; i += 1) {
            const p = used[i]
            const mi = typeof p.materialIndex === 'number' ? p.materialIndex : 0
            const srcMatIn = Array.isArray(srcMesh.material) ? (srcMesh.material[mi] || srcMesh.material[0]) : srcMesh.material
            emitCandidateFromGeo(p.geo, srcMatIn, `#${i}`)
          }
          return
        }
        // If split failed, fall through to the normal path
      }

      // Normal path: 1 piece per mesh
      const srcMatIn = Array.isArray(srcMesh.material) ? (srcMesh.material[0] || srcMesh.material) : srcMesh.material
      emitCandidateFromGeo(geo, srcMatIn, '')
      return

    }

    if (!pieces.length) {
      if (hasEggPrefix) {
        for (let i = 0; i < eggMeshes.length; i += 1) {
          buildCandidateFrom(eggMeshes[i].o, eggMeshes[i].tag)
        }
      } else {
        try { scene.traverse((o) => buildCandidateFrom(o, '')) } catch { }
      }
    }

    if (!pieces.length && !candidates.length) return false

    // If Egg_-prefixed pieces already exist, use ONLY those.
    // This makes the effect deterministic and prevents micro-meshes or volume filters
    // from leaving only 1 visible piece.
    const eggCandidates = hasEggPrefix ? candidates.filter((c) => !!c.eggTag) : []
    if (!pieces.length && eggCandidates.length) {
      // Keep the name order for stability.
      eggCandidates.sort((a, b) => (a.eggTag || '').localeCompare(b.eggTag || ''))
      const MAX_EGG_PIECES = 64
      const keptEgg = eggCandidates.slice(0, MAX_EGG_PIECES)
      for (let i = 0; i < keptEgg.length; i += 1) {
        const it = keptEgg[i].data
        pieces.push(it)
        meshKept += 1
        center.add(it.homePos)
        centerCount += 1
        try { piecesRootRef.current.add(it.mesh) } catch { }
      }
      if (!pieces.length) return false
      if (centerCount > 0) center.multiplyScalar(1 / centerCount)
    } else if (!pieces.length) {
      // Robust selection: prioritize important pieces even if bbox/vol fails.
      // Reason: if bbox/maxDim is NaN/0 (common in skinned), the previous filter left only 1 piece.
      const TARGET_PIECES = 14
      const MAX_PIECES = 22
      const MIN_KEEP = 10

      meshSkippedTiny = 0
      meshSkippedTris = 0
      meshSkippedName = 0
      meshDroppedCap = 0

      const scoreOf = (c) => {
        const vol = Number.isFinite(c.vol) ? c.vol : 0
        const maxDim = Number.isFinite(c.maxDim) ? c.maxDim : 0
        const tri = Number.isFinite(c.triCount) ? c.triCount : 0
        // score: volume (if available) > triCount > size
        return vol * 1e6 + tri * 10 + maxDim
      }

      const sorted = [...candidates].sort((a, b) => scoreOf(b) - scoreOf(a))
      let kept = sorted.slice(0, MAX_PIECES)
      if (kept.length < MIN_KEEP) kept = sorted.slice(0, Math.min(sorted.length, MIN_KEEP))
      if (kept.length > TARGET_PIECES) kept = kept.slice(0, TARGET_PIECES)

      for (let i = 0; i < kept.length; i += 1) {
        const it = kept[i].data
        pieces.push(it)
        meshKept += 1
        center.add(it.homePos)
        centerCount += 1
        try { piecesRootRef.current.add(it.mesh) } catch { }
      }
      if (!pieces.length) return false
      if (centerCount > 0) center.multiplyScalar(1 / centerCount)
    }

    // Instant simultaneous release — see matching block above for rationale.
    try {
      for (let i = 0; i < pieces.length; i += 1) {
        const it = pieces[i]
        it.delayS = 0
        it.started = false
        try { it.mesh.visible = true } catch { }
        try { it.mesh.position.copy(it.homePos) } catch { }
        try { it.mesh.quaternion.copy(it.homeQuat) } catch { }
        try { it.mesh.scale.set(1, 1, 1) } catch { }
        it.v.set(0, 0, 0)
        it.w.set(0, 0, 0)

        const releasePos = it.homePos.clone()

        const dir = it.homePos.clone().sub(center)
        dir.y = 0
        if (dir.lengthSq() < 1e-6) {
          const a = i * 2.399963229728653
          dir.set(Math.cos(a), 0, Math.sin(a))
        }
        dir.normalize()
        const lateralKick = 1.4 + Math.random() * 0.8
        const impulseV = new THREE.Vector3().addScaledVector(dir, lateralKick)
        impulseV.y = 2.5 + Math.random() * 1.8
        const impulseW = new THREE.Vector3(
          (Math.random() - 0.5) * 6.0,
          (Math.random() - 0.5) * 6.0,
          (Math.random() - 0.5) * 6.0,
        )

        it.releasePos = releasePos
        it.impulseV = impulseV
        it.impulseW = impulseW
      }
      disassembleRef.current.maxDelayS = 0
    } catch {
      disassembleRef.current.maxDelayS = 0
    }

    prepararFisicaPiezas(pieces)
    disassembleActiveRef.current = true
    disassembleRef.current.phase = 'fall'
    disassembleRef.current.t = 0
    disassembleRef.current.pieces = pieces
    // Always save stats (so stats() does not depend on debug).
    try {
      // @ts-ignore
      window.__playerDisassembleLastStart = snapshotDisassemble()
      // @ts-ignore
      window.__playerDisassembleMeshStats = {
        meshSeen,
        eggSeen,
        hasEggPrefix,
        eggCandidates: eggCandidates.length,
        nameSamples,
        meshBuilt,
        meshKept,
        meshSkippedTiny,
        meshSkippedTris,
        meshSkippedName,
        meshDroppedCap,
        thresholds: { minMaxDim: MIN_MAXDIM, volRatio: VOL_RATIO, minKeep: MIN_KEEP, target: TARGET_PIECES, cap: MAX_PIECES },
        list: dbgList.slice(0, 60),
      }
      if (dbg.enabled) {
        // eslint-disable-next-line no-console
        console.log('[player-disassemble] start snapshot:', window.__playerDisassembleLastStart)
        // eslint-disable-next-line no-console
        console.log('[player-disassemble] mesh stats:', window.__playerDisassembleMeshStats)
      }
    } catch { }

    // Hide the skinned character using the existing mechanism
    applyModelOpacity(0)
    return true
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [applyModelOpacity, bakeSkinnedGeometry, clearDisassemblePieces, createRigidMaterial, playerRef, prepararFisicaPiezas, readDisassembleDebugFlags, scene, splitGeometryByGroupsOrIslands, splitGeometryByBoneGroups])

  const requestAssemble = useCallback(() => {
    if (!disassembleActiveRef.current) return
    const dis = disassembleRef.current
    // release easter egg hold
    dis.holdExternal = false
    const pieces = dis.pieces || []
    // if pieces have not started falling yet, force a full fall before assembling
    try { dis.phase = 'assemble' } catch { }
    dis.t = 0
    for (let i = 0; i < pieces.length; i += 1) {
      const it = pieces[i]
      try { it.mesh.visible = true } catch { }
      it.assembleStartPos.copy(it.mesh.position)
      it.assembleStartQuat.copy(it.mesh.quaternion)
      it.v.set(0, 0, 0)
      it.w.set(0, 0, 0)
    }
  }, [])

  // Global listener (triggered by the easter egg from UI)
  useEffect(() => {
    if (!DISASSEMBLE_ENABLED) return undefined
    const onDis = () => startDisassemble({ forceVisible: true })
    try { window.addEventListener('player-disassemble', onDis) } catch { }
    return () => {
      try { window.removeEventListener('player-disassemble', onDis) } catch { }
    }
  }, [startDisassemble])

  // Now that startDisassemble exists (no TDZ), update trigger to be direct.
  useEffect(() => {
    try {
      // @ts-ignore
      if (!window.__playerDisassemble) return
      // @ts-ignore
      window.__playerDisassemble.trigger = () => { try { startDisassemble() } catch { } }
    } catch { }
  }, [startDisassemble])

  // En desarrollo: cómo va la caída (`__caidaPiezas.estado()`: lo más bajo de
  // cada pieza contra el piso, medido con todos sus vértices como se dibujan) y
  // las piezas tal cual, para probar la física en Node (`exportar(url)`).
  useEffect(() => {
    if (!import.meta.env.DEV) return undefined
    const q = new THREE.Quaternion()
    const v = new THREE.Vector3()
    window.__caidaPiezas = {
      estado: () => {
        const dis = disassembleRef.current
        const piso = dis.floorLocalY || 0
        return {
          fase: dis.phase,
          t: dis.t,
          ms: dis.fisicaMs,
          juntar: dis.fisicaJuntar,
          asentado: dis.asentado || 0,
          vertices: dis.fisicaVertices,
          piezas: (dis.pieces || []).map((it) => {
            const c = it.cuerpo
            if (!c) return { nombre: it.mesh?.name, sinFisica: true }
            if (it.tela) return { nombre: it.mesh?.name, tela: true, dormido: it.tela.dormida, nodos: it.tela.N, t: it.tela.t, mueve: it.tela.mueve, nodoY: it.tela.x[1], visible: it.mesh.visible, padre: it.mesh.parent?.name, bajo: bajoDe(it.mallaTela.geometry.attributes.position.array) - piso }
            q.copy(it.mesh.quaternion)
            let bajo = Infinity
            const pos = it.vertices
            for (let i = 0; i < pos.length; i += 3) {
              v.set(pos[i], pos[i + 1], pos[i + 2]).applyQuaternion(q)
              bajo = Math.min(bajo, v.y)
            }
            return {
              nombre: it.mesh?.name,
              dormido: c.dormido,
              tocando: c.tocando,
              apoyos: c.desc.nAp,
              vertices: pos.length / 3,
              tam: c.desc.tam,
              bajo: it.mesh.position.y + bajo - piso,
              fuera: fueraDelApoyo(c, piso) / c.desc.tam,
              golpes: c.golpes,
              // las prendas: si van a ser tela y cómo va su armado
              ...(it.esTela ? { esTela: it.esTela, mallaTela: !!it.mallaTela, telaLista: it.telaConstructor ? it.telaConstructor.listo : null } : {}),
            }
          }),
        }
      },
      exportar: async (url) => {
        const dis = disassembleRef.current
        const b64 = (f32) => {
          const u8 = new Uint8Array(f32.buffer, f32.byteOffset, f32.byteLength)
          let s = ''
          for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000))
          return btoa(s)
        }
        const datos = {
          piso: dis.floorLocalY || 0,
          g: 22,
          piezas: (dis.pieces || []).filter((it) => it.vertices).map((it) => ({
            nombre: it.mesh?.name,
            origen: it.homePos.toArray(),
            q: it.homeQuat.toArray(),
            pos: b64(it.vertices),
            indice: it.mallaTela ? Array.from(it.mallaTela.geometry.index.array) : undefined,
          })),
        }
        if (!url) return datos
        const r = await fetch(url, { method: 'POST', body: JSON.stringify(datos) })
        return r.status
      },
      masBajo,
      escena: () => scene,
      piezas: () => disassembleRef.current.pieces,
      hornear: (m, o) => bakeSkinnedGeometry(m, o),
    }
    return () => { try { delete window.__caidaPiezas } catch { } }
  }, [scene])

  // Integration with the global easter egg state:
  // - if activated before the model is ready, we retry on load.
  // - lightning bolt plays ~240ms before the disassemble fires.
  const eggPrevActiveRef = useRef(false)
  const eggPendingStartRef = useRef(false)
  const boltTimerRef = useRef(null)
  const [boltVisible, setBoltVisible] = useState(false)
  const [boltSeed, setBoltSeed] = useState(0)
  // Delay between bolt spawn and impact/disassemble. Bolt itself animates ~220ms,
  // we fire the shatter at ~230ms so the voxel burst coincides with the flash peak.
  const BOLT_STRIKE_DELAY_MS = 230
  useEffect(() => {
    const prev = eggPrevActiveRef.current
    const next = !!eggActive
    eggPrevActiveRef.current = next
    eggActiveRef.current = next
    if (next && !prev) {
      eggEndRequestedRef.current = false
      eggPendingStartRef.current = false
      try { console.log('[easter-egg] ACTIVATE — bolt → startDisassemble') } catch { }
      // NOTE: no usamos eggFreezeActiveRef — es del sistema voxel viejo y su
      // branch en useFrame hace `return` antes de correr la física rigid-piece.
      // El startDisassemble (rigid-piece) trae su propio hold vía holdExternal.
      // Spawn the bolt (unique seed triggers remount to re-roll geometry)
      setBoltSeed((s) => s + 1)
      setBoltVisible(true)
      try { playSfx('thunder.mp3', { volume: 0.9 }) } catch { }
      // Notify UI (flash overlay + postfx boost)
      try { window.dispatchEvent(new CustomEvent('bolt-strike', { detail: { at: performance.now() } })) } catch { }
      // Fire the disassemble at flash peak.
      if (boltTimerRef.current) clearTimeout(boltTimerRef.current)
      boltTimerRef.current = setTimeout(() => {
        boltTimerRef.current = null
        // Con su aviso de despiece, como los demás rayos: Argus se burla (ZoidianNPC).
        try { if (startDisassemble({ hold: true, forceVisible: true })) window.dispatchEvent(new CustomEvent('character-disassembled-by-egg')) } catch { }
        // Radial impulse from ground impact — sells the force of the strike.
        // Run on the next frame so pieces have been created by startDisassemble.
        try {
          requestAnimationFrame(() => {
            try {
              const dis = disassembleRef.current
              if (!dis || !Array.isArray(dis.pieces)) return
              const playerPos = new THREE.Vector3()
              try { playerRef?.current?.getWorldPosition(playerPos) } catch { }
              // Impact point ~at character's feet — impulse radiates up-and-out.
              const impact = playerPos.clone()
              impact.y += 0.2
              // HomeOrbs pinta el estallido toon del rayo en el piso.
              try {
                window.dispatchEvent(new CustomEvent('bolt-ground-impact', { detail: { x: impact.x, z: impact.z } }))
              } catch { }
              // Push nearby spheres (orbs) outward from the impact.
              try {
                if (typeof onPulse === 'function') {
                  onPulse(impact.clone(), 12, 6)
                }
              } catch { }
              const tmp = new THREE.Vector3()
              // Las velocidades de las piezas van en el marco de piecesRoot, que
              // gira con Skulley: la dirección del mundo se pasa a ese marco.
              const aLocal = new THREE.Quaternion()
              try { piecesRootRef.current?.getWorldQuaternion(aLocal); aLocal.invert() } catch { }
              for (let i = 0; i < dis.pieces.length; i += 1) {
                const it = dis.pieces[i]
                if (!it || !it.mesh) continue
                // World position of the piece (detached pieces live under piecesRootRef).
                try { it.mesh.getWorldPosition(tmp) } catch { continue }
                // Radial direction from impact to piece, with guaranteed upward bias.
                const dir = tmp.clone().sub(impact)
                if (dir.lengthSq() < 1e-4) dir.set((Math.random() - 0.5), 0.5, (Math.random() - 0.5))
                dir.normalize().applyQuaternion(aLocal)
                // Force more outward (horizontal) + strong upward kick.
                const horiz = 6.5 + Math.random() * 4.0
                const vert = 4.5 + Math.random() * 3.5
                // Prefer the existing impulse direction when available, else apply ours.
                if (it.impulseV) {
                  it.impulseV.x += dir.x * horiz
                  it.impulseV.z += dir.z * horiz
                  it.impulseV.y += vert
                }
                // Also stamp current v so pieces already in motion get kicked.
                if (it.v) {
                  it.v.x += dir.x * horiz
                  it.v.z += dir.z * horiz
                  it.v.y += vert
                }
                // Extra spin from the blast.
                if (it.w) {
                  it.w.x += (Math.random() - 0.5) * 14
                  it.w.y += (Math.random() - 0.5) * 14
                  it.w.z += (Math.random() - 0.5) * 14
                }
                if (it.impulseW) {
                  it.impulseW.x += (Math.random() - 0.5) * 14
                  it.impulseW.y += (Math.random() - 0.5) * 14
                  it.impulseW.z += (Math.random() - 0.5) * 14
                }
              }
            } catch { }
          })
        } catch { }
      }, BOLT_STRIKE_DELAY_MS)
    } else if (!next && prev) {
      eggPendingStartRef.current = false
      try { window.__cheatEggExtendedDrift = false } catch { }
      try { console.log('[easter-egg] DEACTIVATE — disassembleActive=', disassembleActiveRef.current) } catch { }
      // Cancel any pending bolt→disassemble timer (edge case: egg toggled fast)
      if (boltTimerRef.current) { clearTimeout(boltTimerRef.current); boltTimerRef.current = null }
      setBoltVisible(false)
      // Rewind effect: notify UI for VHS overlay + postfx boost + whirr sfx
      try { window.dispatchEvent(new CustomEvent('egg-rewind-start', { detail: { at: performance.now() } })) } catch { }
      try { playSfx('rewind.mp3', { volume: 0.75 }) } catch { }
      if (disassembleActiveRef.current) {
        try { requestAssemble() } catch { }
      } else {
        try { applyModelOpacity(1) } catch { }
      }
    }
  }, [eggActive, startDisassemble, requestAssemble, applyModelOpacity, playerRef])

  // Antimatter strike → si el rayo del portal equivocado cae encima o muy cerca
  // del personaje, lo desarmamos con el mismo sistema de piezas rígidas del
  // easter egg y lo re-armamos solo tras un beat. El shockwave a las esferas ya
  // lo aplica HomeOrbs; acá solo empujamos las piezas del personaje.
  const ANTIMATTER_DISASSEMBLE_RADIUS = 4.0
  const REARME_MIN_MS = 1700
  const REARME_RESPIRO_MS = 450
  const REARME_MAX_MS = 3600
  const antimatterStrikeTimerRef = useRef(null)
  const antimatterReassembleTimerRef = useRef(null)
  // Refs a las funciones para que el listener se monte UNA sola vez (`[]`). Si
  // el effect dependiera de startDisassemble/requestAssemble, un re-render
  // durante el strike re-ejecutaría el effect y su cleanup CANCELARÍA el
  // setTimeout pendiente (230ms) → el desarme nunca dispara.
  const startDisassembleRef = useRef(startDisassemble)
  startDisassembleRef.current = startDisassemble
  const requestAssembleRef = useRef(requestAssemble)
  requestAssembleRef.current = requestAssemble
  useEffect(() => {
    // NOTE: no gateamos con DISASSEMBLE_ENABLED — ese flag solo desactiva el
    // listener legacy `player-disassemble`. El easter egg y este strike llaman
    // a startDisassemble directo, igual que el effect de eggActive.
    // Compartido entre el rayo antimateria y el EMPUJÓN de Argus: mismo
    // despiece + impulso radial desde el punto de impacto + auto-reensamble.
    // `emitEvent` distingue el aviso (skin Inferno vs burla de Argus) y
    // `delayMs` sincroniza con el flash del rayo (el empujón va inmediato:
    // Argus ya cronometra su dispatch al momento del thrust del brazo).
    // `force` escala el impulso: 1 = rayo (explosión total), ~0.42 = empujón
    // de Argus (un empujón desarma, no detona: las piezas salen rodando).
    const shatterFrom = (sx, sz, emitEvent, delayMs, force = 1) => {
      try {
        const playerPos = new THREE.Vector3()
        try { playerRef?.current?.getWorldPosition(playerPos) } catch { return }
        const dist = Math.hypot(playerPos.x - sx, playerPos.z - sz)
        if (dist > ANTIMATTER_DISASSEMBLE_RADIUS) return
        if (disassembleActiveRef.current) return
        // Shatter at the bolt's flash peak (same delay the easter egg uses).
        if (antimatterStrikeTimerRef.current) clearTimeout(antimatterStrikeTimerRef.current)
        antimatterStrikeTimerRef.current = setTimeout(() => {
          antimatterStrikeTimerRef.current = null
          const ok = startDisassembleRef.current?.({ hold: true, forceVisible: true })
          if (!ok) return
          try { window.dispatchEvent(new CustomEvent(emitEvent)) } catch { }
          // Radial impulse from the strike point — pieces blast up-and-out.
          requestAnimationFrame(() => {
            try {
              const dis = disassembleRef.current
              if (!dis || !Array.isArray(dis.pieces)) return
              const impact = new THREE.Vector3(sx, 0.2, sz)
              const tmp = new THREE.Vector3()
              const aLocal = new THREE.Quaternion()
              try { piecesRootRef.current?.getWorldQuaternion(aLocal); aLocal.invert() } catch { }
              for (let i = 0; i < dis.pieces.length; i += 1) {
                const it = dis.pieces[i]
                if (!it || !it.mesh) continue
                try { it.mesh.getWorldPosition(tmp) } catch { continue }
                const dir = tmp.clone().sub(impact)
                if (dir.lengthSq() < 1e-4) dir.set((Math.random() - 0.5), 0.5, (Math.random() - 0.5))
                dir.normalize().applyQuaternion(aLocal)
                const horiz = (6.5 + Math.random() * 4.0) * force
                // La vertical baja MÁS que la horizontal en el empujón: las
                // piezas se desparraman por el piso en vez de volar al cielo.
                const vert = (4.5 + Math.random() * 3.5) * force * (force < 1 ? 0.72 : 1)
                const spin = 14 * force
                if (it.impulseV) { it.impulseV.x += dir.x * horiz; it.impulseV.z += dir.z * horiz; it.impulseV.y += vert }
                if (it.v) { it.v.x += dir.x * horiz; it.v.z += dir.z * horiz; it.v.y += vert }
                if (it.w) { it.w.x += (Math.random() - 0.5) * spin; it.w.y += (Math.random() - 0.5) * spin; it.w.z += (Math.random() - 0.5) * spin }
                if (it.impulseW) { it.impulseW.x += (Math.random() - 0.5) * spin; it.impulseW.y += (Math.random() - 0.5) * spin; it.impulseW.z += (Math.random() - 0.5) * spin }
              }
            } catch { }
          })
          // Se rearma solo (es castigo, no muerte) cuando las piezas ya se
          // quedaron quietas en el piso, con un respiro para que se vean así;
          // nunca antes de REARME_MIN_MS ni después de REARME_MAX_MS. Antes era
          // a los 1.7 s fijos y casi siempre las agarraba en el aire.
          if (antimatterReassembleTimerRef.current) clearTimeout(antimatterReassembleTimerRef.current)
          const desde = performance.now()
          let quietasDesde = 0
          const revisar = () => {
            const t = performance.now() - desde
            const piezas = disassembleRef.current.pieces || []
            const quietas = piezas.every((it) => (it.tela ? it.tela.dormida : (!it.cuerpo || it.cuerpo.dormido)))
            if (!quietas) quietasDesde = 0
            else if (!quietasDesde) quietasDesde = t
            const listo = t >= REARME_MIN_MS && ((quietasDesde && t - quietasDesde >= REARME_RESPIRO_MS) || t >= REARME_MAX_MS)
            if (!listo) { antimatterReassembleTimerRef.current = setTimeout(revisar, 100); return }
            antimatterReassembleTimerRef.current = null
            // Mismo "rewind" que la desactivación del easter egg: overlay VHS +
            // boost de postfx + whirr, sincronizado con el requestAssemble.
            try { window.dispatchEvent(new CustomEvent('egg-rewind-start', { detail: { at: performance.now() } })) } catch { }
            try { playSfx('rewind.mp3', { volume: 0.75 }) } catch { }
            try { if (disassembleActiveRef.current) requestAssembleRef.current?.() } catch { }
          }
          antimatterReassembleTimerRef.current = setTimeout(revisar, 100)
        }, delayMs)
      } catch { }
    }
    const onStrike = (e) => {
      const d = e?.detail || {}
      const sx = Number.isFinite(d.x) ? d.x : 0
      const sz = Number.isFinite(d.z) ? d.z : 0
      // La skin Inferno se desbloquea SOLO con el rayo real (App.jsx).
      shatterFrom(sx, sz, 'character-disassembled-by-bolt', BOLT_STRIKE_DELAY_MS)
    }
    const onArgusPush = (e) => {
      const d = e?.detail || {}
      const sx = Number.isFinite(d.x) ? d.x : 0
      const sz = Number.isFinite(d.z) ? d.z : 0
      shatterFrom(sx, sz, 'character-disassembled-by-argus', 0, 0.42)
    }
    // El castigo de M.A.D.R.E. por trampa en el juego de esferas (App.jsx): el
    // mismo rayo, con su propio aviso para no desbloquear la skin de lava.
    const onMadreCastigo = (e) => {
      const d = e?.detail || {}
      // el que le cae a Argus en sus escenas con ella, y el que se deja caer ella en el portal al final
      // de la ofrenda (CinematicaOfrenda), no son para Skulley
      if (d.blanco === 'argus' || d.blanco === 'madre') return
      const sx = Number.isFinite(d.x) ? d.x : 0
      const sz = Number.isFinite(d.z) ? d.z : 0
      shatterFrom(sx, sz, 'character-disassembled-by-madre', BOLT_STRIKE_DELAY_MS)
    }
    window.addEventListener('antimatter-orb-strike', onStrike)
    window.addEventListener('argus-push-strike', onArgusPush)
    window.addEventListener('madre-castigo-strike', onMadreCastigo)
    return () => {
      window.removeEventListener('antimatter-orb-strike', onStrike)
      window.removeEventListener('argus-push-strike', onArgusPush)
      window.removeEventListener('madre-castigo-strike', onMadreCastigo)
      if (antimatterStrikeTimerRef.current) { clearTimeout(antimatterStrikeTimerRef.current); antimatterStrikeTimerRef.current = null }
      if (antimatterReassembleTimerRef.current) { clearTimeout(antimatterReassembleTimerRef.current); antimatterReassembleTimerRef.current = null }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    // Disassembly disabled: do not retry startDisassemble.
    if (!eggActive) return
  }, [eggActive, scene, startDisassemble])

  // ---- GOLD SKIN TRANSFORM FX (Shader-based, no voxel explode) ----
  // Activation: flash + dissolve particles (handled by App.jsx components)
  // Here we manage: hide model on start, reveal wipe on end, freeze player.
  const goldTransformPrevRef = useRef(false)
  const goldRevealActiveRef = useRef(false)
  const goldRevealTRef = useRef(0)
  const goldRevealMaterialsRef = useRef([])
  const GOLD_REVEAL_DURATION = 1.7 // seconds for the wipe
  const GOLD_REVEAL_START_Y = -0.5 // below feet
  const GOLD_REVEAL_END_Y = 2.5   // above head

  useEffect(() => {
    const prev = goldTransformPrevRef.current
    const next = !!goldSkinTransformActive
    goldTransformPrevRef.current = next
    if (next && !prev) {
      // Activation: hide model, freeze player
      try {
        if (playerRef?.current?.position) eggFreezePosRef.current.copy(playerRef.current.position)
        eggFreezeActiveRef.current = true
      } catch { }
      try { applyModelOpacity(0) } catch { }
    } else if (!next && prev) {
      // Deactivation: start the reveal wipe animation
      try { eggFreezeActiveRef.current = false } catch { }
      goldRevealActiveRef.current = true
      goldRevealTRef.current = 0
      // Ensure model is fully visible for the wipe to work on
      lastAppliedOpacityRef.current = -1
      try { applyModelOpacity(1) } catch { }
      // Inject reveal wipe shader into all model materials
      try {
        const mats = []
        scene.traverse((obj) => {
          if (!obj || (!obj.isMesh && !obj.isSkinnedMesh) || !obj.material) return
          if (obj.name && obj.name.endsWith('_outline')) return
          const matList = Array.isArray(obj.material) ? obj.material : [obj.material]
          matList.forEach((m) => {
            if (!m || !m.isMaterial || mats.includes(m)) return
            // Store original onBeforeCompile so we can restore it
            m.userData.__origOnBeforeCompile = m.onBeforeCompile || null
            m.userData.__goldRevealY = { value: GOLD_REVEAL_START_Y }
            m.onBeforeCompile = (shader) => {
              // Call original if exists
              if (m.userData.__origOnBeforeCompile) {
                m.userData.__origOnBeforeCompile(shader)
              }
              // Inject reveal uniform
              shader.uniforms.uRevealY = m.userData.__goldRevealY
              // Inject into vertex shader: pass world Y to fragment.
              // La posición de mundo se calcula aquí y no se lee de
              // `worldPosition`: ese chunk solo la declara si el material trae
              // envmap, sombras, transmisión o spots, y las Pupils
              // (MeshBasicMaterial unlit) no traen nada → el shader no compilaba.
              shader.vertexShader = shader.vertexShader.replace(
                '#include <common>',
                `#include <common>
                varying float vWorldY;`
              )
              shader.vertexShader = shader.vertexShader.replace(
                '#include <worldpos_vertex>',
                `#include <worldpos_vertex>
                vWorldY = ( modelMatrix * vec4( transformed, 1.0 ) ).y;`
              )
              // Inject into fragment shader: discard above wipe line + gold rim
              shader.fragmentShader = shader.fragmentShader.replace(
                '#include <common>',
                `#include <common>
                uniform float uRevealY;
                varying float vWorldY;`
              )
              shader.fragmentShader = shader.fragmentShader.replace(
                '#include <dithering_fragment>',
                `#include <dithering_fragment>
                if (vWorldY > uRevealY) discard;
                float rimDist = uRevealY - vWorldY;
                if (rimDist < 0.15) {
                  float rimT = 1.0 - rimDist / 0.15;
                  vec3 rimGold = vec3(1.0, 0.75, 0.2);
                  gl_FragColor.rgb += rimGold * rimT * 2.0;
                  gl_FragColor.a = max(gl_FragColor.a, rimT * 0.8);
                }`
              )
            }
            m.needsUpdate = true
            mats.push(m)
          })
        })
        goldRevealMaterialsRef.current = mats
      } catch (e) {
        console.error('[GoldReveal] Shader injection error:', e)
      }
    }
  }, [goldSkinTransformActive, scene])

  // Reveal wipe animation loop (runs only during the wipe)
  useFrame((_, dtRaw) => {
    if (!goldRevealActiveRef.current) return
    const dt = Math.min(0.05, dtRaw || 0.016)
    goldRevealTRef.current += dt
    const t = Math.min(goldRevealTRef.current / GOLD_REVEAL_DURATION, 1)
    // easeOutCubic for smooth deceleration
    const ease = 1 - Math.pow(1 - t, 3)
    const revealY = THREE.MathUtils.lerp(GOLD_REVEAL_START_Y, GOLD_REVEAL_END_Y, ease)

    // Update all injected materials
    const mats = goldRevealMaterialsRef.current
    for (let i = 0; i < mats.length; i++) {
      try {
        if (mats[i].userData.__goldRevealY) {
          mats[i].userData.__goldRevealY.value = revealY
        }
      } catch { }
    }

    // Finished: clean up shader injection
    if (t >= 1) {
      goldRevealActiveRef.current = false
      for (let i = 0; i < mats.length; i++) {
        try {
          const m = mats[i]
          m.onBeforeCompile = m.userData.__origOnBeforeCompile || null
          delete m.userData.__origOnBeforeCompile
          delete m.userData.__goldRevealY
          m.needsUpdate = true
        } catch { }
      }
      goldRevealMaterialsRef.current = []
    }
  })

  // Voxel FX animation: explode -> drift -> rebuild (snap) + sync with character reveal.
  useFrame((state, dtRaw) => {
    if (!eggVoxelActiveRef.current) return
    const mesh = eggVoxelRef.current
    if (!mesh) return
    // Separate wall-clock dt (for timings) from simulation dt (for physics) so the FX
    // ALWAYS finishes, even with low FPS/hitches (clamp only for physics stability).
    // To guarantee completion after returning from a hidden tab, allow larger timeline catch-up.
    const dtWall = Math.min(2.0, Math.max(0, dtRaw || 0))
    const dt = Math.min(0.05, dtWall)
    eggVoxelTRef.current += dtWall
    const t = eggVoxelTRef.current
    const phase = eggVoxelPhaseRef.current
    const pieces = eggVoxelPiecesRef.current
    const dummy = tmpRef.current.dummy // reuse instead of new Object3D()

    // timings (source-of-truth)
    // Extended drift for cheat easter egg (voxels float longer before reassembling)
    const EXPLODE_S = EGG_VOXEL_EXPLODE_S
    const DRIFT_S = (typeof window !== 'undefined' && window.__cheatEggExtendedDrift) ? 3.0 : EGG_VOXEL_DRIFT_S
    const REBUILD_S = EGG_VOXEL_REBUILD_S
    const DONE_S = EGG_VOXEL_DONE_S
    const DONE_HOLD_S = EGG_VOXEL_DONE_HOLD_S
    const DONE_REVEAL_DELAY = EGG_VOXEL_DONE_REVEAL_DELAY_S
    const DONE_REVEAL_S = EGG_VOXEL_DONE_REVEAL_S

    // forces (more fall / more weight)
    const GRAV = -18.0
    const LIN_DAMP = Math.pow(0.22, dt)
    const ANG_DAMP = Math.pow(0.35, dt)

    if (phase === 'explode' && t >= EXPLODE_S) {
      eggVoxelPhaseRef.current = 'drift'
      eggVoxelTRef.current = 0
    } else if (phase === 'drift' && t >= DRIFT_S) {
      eggVoxelPhaseRef.current = 'rebuild'
      eggVoxelTRef.current = 0
      // initial pull toward targets: brake slightly to avoid hard overshoot
      for (let i = 0; i < pieces.length; i += 1) {
        pieces[i].vel.multiplyScalar(0.35)
        pieces[i].ang.multiplyScalar(0.5)
      }
    } else if (phase === 'rebuild' && t >= REBUILD_S) {
      eggVoxelPhaseRef.current = 'done'
      eggVoxelTRef.current = 0
      // snap to targets (hold a few frames so the final assembly is visible)
      for (let i = 0; i < pieces.length; i += 1) {
        const p = pieces[i]
        p.pos.copy(p.target)
        p.vel.set(0, 0, 0)
      }
      // NOW allow revealing the character (post-snap), but with fade-in within DONE_S.
      // Keep freeze active during DONE so it does not move while finishing assembly.
      try { eggHideLockRef.current = false } catch { }
    }

    const nextPhase = eggVoxelPhaseRef.current
    const tt = eggVoxelTRef.current

    // Centralized hide control: keep hidden until the exact instant the reveal starts.
    try {
      if (nextPhase !== 'done') eggHideForceRef.current = true
      else {
        const revealStart = DONE_HOLD_S + DONE_REVEAL_DELAY
        eggHideForceRef.current = tt < revealStart
      }
    } catch { }

    // global opacity: ramps up quickly, drops at end of rebuild (to reveal the model)
    try {
      const mat = eggVoxelMatRef.current
      if (mat) {
        let op = 0.95
        if (nextPhase === 'rebuild') {
          const a = THREE.MathUtils.clamp(tt / REBUILD_S, 0, 1)
          // easeInOutCubic (more cinematic)
          const ease = a < 0.5 ? 4 * a * a * a : 1 - Math.pow(-2 * a + 2, 3) / 2
          // during rebuild, do NOT show the character (only lower voxel opacity)
          op = THREE.MathUtils.lerp(0.95, 0.12, ease)
        } else if (nextPhase === 'done') {
          // after-snap:
          // 1) HOLD: voxels fully assembled (no character reveal)
          // 2) DISSOLVE + REVEAL: dissolve cubes and smoothly reveal character
          const doneA = (tt <= DONE_HOLD_S)
            ? 0
            : THREE.MathUtils.clamp((tt - DONE_HOLD_S) / Math.max(1e-4, (DONE_S - DONE_HOLD_S)), 0, 1)
          const doneEase = 1 - Math.pow(1 - doneA, 3) // easeOutCubic
          // keep a bit of presence at the start so the assembly reads visually
          op = (tt <= DONE_HOLD_S) ? 0.24 : THREE.MathUtils.lerp(0.24, 0.0, doneEase)

          // Reveal the model ONLY after the snap is visible (post-hold)
          try {
            if (!orbActiveRef.current) {
              const tStart = DONE_HOLD_S + DONE_REVEAL_DELAY
              const tIn = THREE.MathUtils.clamp((tt - tStart) / Math.max(1e-4, DONE_REVEAL_S), 0, 1)
              const inEase = 1 - Math.pow(1 - tIn, 3) // easeOutCubic
              // If still in hold, keep at 0
              applyModelOpacity((tt <= DONE_HOLD_S) ? 0 : inEase)
            }
          } catch { }

          // Deterministic end (does not depend on local variables or FPS)
          if (tt >= DONE_S) {
            try { if (!orbActiveRef.current) applyModelOpacity(1) } catch { }
            try { stopEggVoxelFx() } catch { }
            return
          }
        }
        mat.opacity = op
        mat.needsUpdate = true
      }
    } catch { }

    for (let i = 0; i < pieces.length; i += 1) {
      const p = pieces[i]
      if (nextPhase === 'explode' || nextPhase === 'drift') {
        p.vel.y += GRAV * dt
        p.vel.multiplyScalar(LIN_DAMP)
        p.ang.multiplyScalar(ANG_DAMP)
        p.pos.addScaledVector(p.vel, dt)
        p.rot.x += p.ang.x * dt
        p.rot.y += p.ang.y * dt
        p.rot.z += p.ang.z * dt

        if (p.pos.y < 0.03) {
          p.pos.y = 0.03
          // Much less bounce and more friction so it settles quickly
          p.vel.y = Math.abs(p.vel.y) * 0.05
          p.vel.x *= 0.5
          p.vel.z *= 0.5
          p.ang.multiplyScalar(0.6)
        }
      } else if (nextPhase === 'rebuild') {
        const a = THREE.MathUtils.clamp(tt / REBUILD_S, 0, 1)
        const ease = a * a * (3 - 2 * a)
        // spring-type attraction + swirl for a game-like look
        const toT = p.target.clone().sub(p.pos)
        const dist = Math.max(1e-4, toT.length())
        toT.multiplyScalar(1 / dist)
        // perpendicular XZ swirl
        const swirl = new THREE.Vector3(-toT.z, 0, toT.x).multiplyScalar(1.2 * (1 - ease))
        const kPull = 22 + 38 * ease
        const accel = toT.multiplyScalar(kPull * dist).add(swirl.multiplyScalar(6.5))

        p.vel.addScaledVector(accel, dt)
        p.vel.multiplyScalar(Math.pow(0.08, dt))
        p.pos.addScaledVector(p.vel, dt)
        // orient toward rest
        p.ang.multiplyScalar(Math.pow(0.15, dt))
        p.rot.x *= Math.pow(0.08, dt)
        p.rot.y *= Math.pow(0.08, dt)
        p.rot.z *= Math.pow(0.08, dt)
        // soft snap at the end to avoid vibration
        if (ease > 0.96) {
          p.pos.lerp(p.target, 0.35)
        }
        // Progressive snap so the full assembly is ALWAYS visible before moving to done
        if (ease > 0.84) {
          const k = THREE.MathUtils.clamp((ease - 0.84) / 0.16, 0, 1)
          const snap = 0.10 + 0.70 * k
          p.pos.lerp(p.target, snap)
          // kill residual velocity to prevent trembling that looks incomplete
          p.vel.multiplyScalar(0.35)
        }
      } else if (nextPhase === 'done') {
        // keep assembled voxel during after-snap + dissolve (shrink)
        const a = (tt <= DONE_HOLD_S)
          ? 0
          : THREE.MathUtils.clamp((tt - DONE_HOLD_S) / Math.max(1e-4, (DONE_S - DONE_HOLD_S)), 0, 1)
        const ease = 1 - Math.pow(1 - a, 3) // easeOutCubic
        p.pos.copy(p.target)
        // progressively shrink for a more polished ending
        p._doneScale = Math.max(0.0001, p.scale * (1 - 0.92 * ease))
      }
      dummy.position.copy(p.pos)
      dummy.rotation.copy(p.rot)
      // Apply normal scale or the done-dissolve scale
      // @ts-ignore
      const s = (nextPhase === 'done' && typeof p._doneScale === 'number') ? p._doneScale : p.scale
      dummy.scale.setScalar(s)
      dummy.updateMatrix()
      mesh.setMatrixAt(i, dummy.matrix)
    }
    mesh.instanceMatrix.needsUpdate = true
  }, 20)

  // Seed emissive base (without changing look)
  useEffect(() => {
    if (!scene) return
    try {
      scene.traverse((obj) => {
        if (!obj || !obj.isMesh || !obj.material) return
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material]
        mats.forEach((m) => seedEmissiveBase(m))
      })
    } catch { }
  }, [scene, seedEmissiveBase])

  // Notify the container that the character is ready (only once)
  const readyOnceRef = useRef(false)
  useEffect(() => {
    if (!scene) return
    if (readyOnceRef.current) return
    readyOnceRef.current = true
    if (typeof onCharacterReady === 'function') {
      try { onCharacterReady() } catch { }
    }
  }, [scene, onCharacterReady])

  // When navigateToPortalId changes, arm orb mode (supports synthetic 'home' center)
  const lastHandledNavRef = useRef(null)
  const sfxCaidaPendienteRef = useRef(false)
  // Guard: el effect re-corre cuando `portals`/`onHomeFallStart` cambian de
  // identidad. Sin esto, si eso pasa tras aterrizar (orbActive=false) pero antes
  // de que navTarget vuelva a null, la caída se dispara DOS VECES (la 2da deja el
  // modelo en transición orb = casi negro). lastHandledNavRef asegura un solo
  // disparo por target; se resetea al volver a null.
  useEffect(() => {
    if (!navigateToPortalId) { lastHandledNavRef.current = null; return }
    if (!playerRef.current) return
    if (orbActiveRef.current) return
    if (lastHandledNavRef.current === navigateToPortalId) return
    lastHandledNavRef.current = navigateToPortalId
    let portal = portals.find((p) => p.id === navigateToPortalId)
    if (!portal && navigateToPortalId === 'home') {
      // synthetic target at center with a high fall
      orbTargetPosRef.current.set(0, 0, 0)
      try { playerRef.current.position.set(0, HOME_FALL_HEIGHT, 0) } catch { }
      fallFromAboveRef.current = true
      if (typeof onHomeFallStart === 'function') { try { onHomeFallStart() } catch { } }
    } else if (portal) {
      orbTargetPosRef.current.fromArray(portal.position)
      fallFromAboveRef.current = false
    } else {
      return
    }
    // keep flight at ground height (the sphere is drawn with a visual offset)
    orbTargetPosRef.current.y = playerRef.current.position.y
    // start orb now, and begin fading out model
    fadeOutTRef.current = 0
    fadeInTRef.current = 0
    showOrbRef.current = true
    // hide human immediately while the orb is visible
    try { applyModelOpacity(0) } catch { }
    orbActiveRef.current = true
    setOrbActive(true)
    if (typeof onOrbStateChange === 'function') onOrbStateChange(true)
    // SFX: orb start
    sfxCaidaPendienteRef.current = false
    if (fallFromAboveRef.current) {
      // home mode: fall. Si el iris todavía tapa, suena al soltarla (lib/caidaHome.js).
      if (caidaRetenida()) sfxCaidaPendienteRef.current = true
      else playSfx('sparkleFall', { volume: 0.9 })
    } else {
      playSfx('magiaInicia', { volume: 0.9 })
    }
    // No splash on orb-mode enter — explosion fires only on arrival.
    // Discard any residual queued particles from a prior arrival: otherwise
    // the tail of a previous explosion would drain mid-trip, and in
    // fall-from-above mode (home) it would rain down from sky height.
    explosionQueueRef.current.sphere = 0
    explosionQueueRef.current.ring = 0
    explosionQueueRef.current.splash = 0
    // Boost trail size/opacity so the orb leaves a visible wake during travel
    // (without this, trail sparks render at base uSize=0.28 / uOpacity=0.2 and
    // are practically invisible). Decays naturally in TrailSparks.
    explosionBoostRef.current = Math.max(explosionBoostRef.current, 1.25)
    // new random phase for wobble variation per trip
    wobblePhaseRef.current = Math.random() * Math.PI * 2
    wobblePhase2Ref.current = Math.random() * Math.PI * 2
    nearTimerRef.current = 0
    lastDistRef.current = Infinity
    hasExplodedRef.current = false
    // Disable character shadow during orb mode
    setCharacterShadowEnabled(false)
    // Nuke ALL residual sparks from any prior arrival — otherwise their tail
    // (lifespan up to ~5s) stays alive invisibly and becomes visible again when
    // the next explosion boosts opacity, making it look like leftover debris.
    try { sparksRef.current.length = 0 } catch { }
    lastPosRef.current.copy(playerRef.current.position)
    // set target color if provided by portal
    try {
      if (portal?.color) orbTargetColorRef.current = new THREE.Color(portal.color)
      else orbTargetColorRef.current = new THREE.Color('#9ec6ff')
    } catch { }
    // capture start distance to target for progressive tint
    const startPos = playerRef.current.position.clone()
    const groundTarget = orbTargetPosRef.current.clone()
    orbStartDistRef.current = Math.max(1e-3, groundTarget.distanceTo(startPos))
  }, [navigateToPortalId, portals, playerRef, onHomeFallStart])

  // Disable shadow.autoUpdate by default on the orb light
  useEffect(() => {
    try {
      if (orbLightRef.current && orbLightRef.current.shadow) {
        orbLightRef.current.shadow.autoUpdate = false
      }
    } catch { }
  }, [])

  // Compute model center once to place the initial glow at character center. Con los huesos y no con
  // setFromObject: en una SkinnedMesh esa caja pasa cada vértice por el skinning en la CPU, y con el cuerpo y
  // todas las prendas eran ~100 ms en un cuadro del preloader (medido el 2026-12-03).
  useEffect(() => {
    try {
      scene.updateMatrixWorld(true)
      const box = new THREE.Box3()
      const p = new THREE.Vector3()
      scene.traverse((o) => { if (o.isBone) box.expandByPoint(o.getWorldPosition(p)) })
      if (box.isEmpty()) box.setFromObject(scene)
      const center = new THREE.Vector3()
      box.getCenter(center)
      orbOriginOffsetRef.current.copy(center)
    } catch { }
  }, [scene])

  // ── PATADA ──────────────────────────────────────────────────────────────
  // Tecla E (o el CustomEvent 'player-kick', para un botón táctil). El input
  // NO pasa por useKeyboard a propósito: ese hook usa setState y re-renderiza
  // Player (5700 líneas) en cada tecla. Una acción de gameplay que vive en el
  // useFrame se dispara con un ref → respuesta inmediata y cero re-renders.
  // Tiempo que tarda la recogida y cuánto hay que mantener para carga máxima.
  const KICK_ANTIC = 0.16
  const KICK_CHARGE_MS = 1.15
  // Al llegar al tope la carga se sostiene un instante y vuelve a 0: la barra
  // cicla mientras mantienes, así que una patada suave se elige soltando en
  // el punto justo y no hace falta un tap de milisegundos. Sin la pausa en el
  // tope, la carga máxima duraría un solo frame y sería imposible de atinar.
  const KICK_FULL_HOLD = 0.22
  // Tiempos de la pose del láser (segundos): entrar a la carga, salto al
  // retroceso, cuánto se sostiene, regreso a la animación y volver a cargar
  // si aprietas E otra vez durante el retroceso.
  const LASER_IN = 0.2
  const LASER_KICK = 0.07
  const LASER_KICK_HOLD = 0.07
  const LASER_OUT = 0.6
  const LASER_SETTLE = 0.14
  // Alcance de la mira, medido desde Skulley en unidades de mundo. Debajo del
  // mínimo el brazo ya no puede apuntar más abajo. El máximo le deja toda la
  // pantalla al cursor (la orilla de arriba cae a unas 43 unidades) y solo evita
  // que se vaya al infinito cerca del horizonte. El joystick lleva el suyo: a él
  // no lo topa la pantalla. Sin mouse, la mira arranca a START frente al brazo.
  const LASER_MIN_DIST = 2.2
  const LASER_MAX_DIST = 60
  const LASER_JOY_DIST = 16
  const LASER_START_DIST = 9
  // Lo que dura el retroceso del brazo sin carga y con la carga llena.
  const LASER_BEAM_MIN = 0.3
  const LASER_BEAM_MAX = 0.7
  // La bola de fuego de la E (desde 2026-11-15 en todas las skins, en lugar del
  // rayo; Oscar): unidades por segundo y el viaje mínimo y máximo. Recta y rápida,
  // como era el rayo.
  const BOLA_VELOCIDAD = 45
  const BOLA_VIAJE = [0.08, 0.32]
  // La esfera a carga llena: veces que crece y veces que brilla de más.
  const LASER_ORB_GROW = 0.9
  const LASER_ORB_GLOW = 3.5
  // Fuerza de la patada: carga 0 → MIN, carga 1 → MAX, con curva (>1) para
  // que la mitad baja de la barra dé toques finos y el tope sea peligroso.
  // Calibrado simulando la física de HomeOrbs: a 10-14 u de un portal, el
  // rango de la barra que mete la esfera es ~11-14% (chica), ~14-18%
  // (mediana) y ~18-21% (grande). De cerca es más permisivo, de lejos más
  // exigente. Más fuerza estrecha esas ventanas; menos las ensancha. Subir
  // MIN castiga sobre todo a las chicas cerca de un portal: con MIN 6 un
  // toque ya las pasa de largo.
  const KICK_STRENGTH_MIN = 5
  const KICK_STRENGTH_MAX = 38
  const KICK_STRENGTH_CURVE = 1.3
  const kickRef = useRef({ t: -1, hit: false, charging: false, charge: 0, power: 0.35 })
  // Espejo de la carga para la barra 3D: ChargeBar3D lee `.current` cada
  // frame, así que basta mantenerlo al día desde el useFrame (cero estados,
  // cero re-renders).
  // Puntería con MOUSE mientras se carga: se guarda la última posición del
  // cursor en píxeles y se convierte a un punto del suelo en el frame. `active`
  // arranca en false en cada carga para que el personaje no pegue un volantazo
  // hacia donde el cursor quedó olvidado — hay que moverlo para tomar el mando.
  const aimRef = useRef({ active: false, seen: false, cx: 0, cy: 0, keyX: 0, keyZ: 0 })
  const aimTools = useMemo(() => ({
    ray: new THREE.Raycaster(),
    ndc: new THREE.Vector2(),
    plane: new THREE.Plane(new THREE.Vector3(0, 1, 0), 0),
    point: new THREE.Vector3(),
  }), [])
  // Brillo extra que la patada le presta al shader de chispas (0..1). Sin esto
  // las chispas del pie salen con la opacidad base del trail (0.2) y no se ven.
  // Potencia del swing mientras dura (0 fuera): la lee KickSwoosh para dibujar
  // las líneas de movimiento del arco.
  const kickSwooshRef = useRef(0)
  const kickSparkBoostRef = useRef(0)
  const kickChargeUiRef = useRef(0)
  // Alcance actual de la patada (crece con la carga) — lo lee el indicador de
  // piso para dibujar el área real de golpe, no una estimación.
  const kickReachUiRef = useRef(kickReachFor(0))
  const kickBonesRef = useRef(null)
  const applyKickPoseRef = useRef(null)
  // Pose del láser (E). `phase`: off, hold (cargando) o recoil (ya disparó).
  // `w` = cuánto manda sobre la animación, `p` = cuánto retroceso.
  const laserRef = useRef({ phase: 'off', w: 0, p: 0, t: 0, dur: 0, power: 0, reach: 0.7, glow: 0, fire: false })
  const applyLaserPoseRef = useRef(null)
  // Mira en el piso: `tx,tz` = adonde quiere ir, `x,z` = donde está (suavizada),
  // `ex,ez` = la esfera, de donde sale la bola de fuego. La lee LaserTarget.
  const laserAimRef = useRef({ on: false, fresh: false, joy: false, x: 0, y: 0, z: 0, tx: 0, tz: 0, ex: 0, ey: 0, ez: 0, dist: 9 })
  // El disparo en curso. `t` lo avanza LaserBeam, `x,y,z` es el punto de impacto
  // congelado al soltar y `color` el de la esfera en ese momento.
  const laserShotRef = useRef({ on: false, id: 0, t: 0, dur: 0, power: 0, radius: 4, pending: false, x: 0, y: 0, z: 0, color: new THREE.Color('#39ff14') })
  // Impactos por llegar, uno por disparo: con disparos seguidos (la bola de fuego
  // tarda en llegar) uno nuevo no le borra el empujón al anterior.
  const impactosRef = useRef([])
  // Las chispas del impacto salen del color de la esfera, no del de la escena. `hold` lo
  // mantiene puesto mientras LaserInhale tenga chispas en camino.
  const sparkTintRef = useRef({ on: false, hold: false, color: new THREE.Color() })
  const onKickRef = useRef(onKick)
  onKickRef.current = onKick
  const onPredictKickRef = useRef(onPredictKick)
  onPredictKickRef.current = onPredictKick
  // Misma curva que la patada real (ver `charged` en la ventana de golpe).
  const kickStrengthFor = useCallback(
    (c) => KICK_STRENGTH_MIN + (KICK_STRENGTH_MAX - KICK_STRENGTH_MIN) * Math.pow(c, KICK_STRENGTH_CURVE),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  )
  useEffect(() => {
    if (prewarm) return undefined
    const _aimPos = new THREE.Vector3()
    // Cargando o disparando no se patea. En el regreso a la animación sí: ahí la pose
    // del láser ya va de salida y esperarla se siente como si la tecla no respondiera.
    const laserBusy = () => {
      const l = laserRef.current
      return l.phase === 'hold' || (l.phase === 'recoil' && l.t < l.dur)
    }
    // Mantener ESPACIO = CARGAR (el personaje se queda en la pose de recogida y la
    // fuerza sube); soltar = disparar. Un tap rápido da una patada suave.
    // La pose "inicial" que se posó en el estudio ES la recogida, así que
    // sirve tal cual como pose de carga sostenida.
    const startCharge = () => {
      const k = kickRef.current
      if (k.t >= 0 || k.charging) return // ya hay una patada en curso
      if (laserBusy()) return // las dos poses usan las piernas
      k.charging = true
      // La puntería busca el cursor desde que aprietas, sin tener que moverlo (pedido
      // de Oscar). `seen`: en touch no hay cursor y manda el joystick.
      aimRef.current.active = aimRef.current.seen
      k.t = 0
      k.charge = 0
      k.hit = false
      k.hitSet = null
      k.connected = 0
      setKickCharging(true)
      // Sonido de tensión que sigue a la carga (ver kickChargeSound.js).
      startKickChargeSound()
    }
    const releaseKick = () => {
      const k = kickRef.current
      if (!k.charging) return
      k.charging = false
      kickChargeUiRef.current = 0
      setKickCharging(false)
      stopKickChargeSound()
      // La carga decide la potencia; el gesto arranca en el swing (la
      // recogida ya la hizo mientras cargabas).
      k.power = k.charge
      // Se CONGELA la puntería con la que se soltó: posición, dirección y
      // fuerza son exactamente las que usó la línea de trayectoria. Antes el
      // golpe leía el cuerpo ~0.1 s después (al llegar el pie), con el
      // personaje ya movido o girado por las teclas y adelantado por la
      // animación: la esfera salía distinto de lo que marcaba la línea.
      const pr = playerRef?.current
      if (pr) {
        pr.getWorldPosition(_aimPos)
        const yaw = typeof simYawRef.current === 'number' ? simYawRef.current : 0
        k.aim = { x: _aimPos.x, y: _aimPos.y, z: _aimPos.z, dx: Math.sin(yaw), dz: Math.cos(yaw) }
      } else {
        k.aim = null
      }
      // Las chispas de la carga se apagan al soltar: si sobreviven al swing
      // quedan flotando ALREDEDOR del swoosh y lo encierran en una nube de
      // puntitos, que compite con el trazo en vez de acompañarlo.
      try {
        const arr = sparksRef.current
        for (let i = 0; i < arr.length; i += 1) {
          const sp = arr[i]
          if (sp && sp.t === 'kickSpark') sp.life = Math.min(sp.life, 0.05)
        }
      } catch { }
      k.t = KICK_ANTIC
      k.hit = false
      k.hitSet = null
      k.connected = 0
    }
    // Patada instantánea sin carga (evento: botón táctil / debug).
    const startKick = () => {
      const k = kickRef.current
      if (k.t >= 0 || k.charging) return
      if (laserBusy()) return
      k.charging = false
      k.charge = 0
      k.power = 0.35
      k.aim = null
      k.t = 0
      k.hit = false
      k.hitSet = null
      k.connected = 0
    }
    // `e.code === 'Space'` en vez de e.key: el key de la barra es ' ', que es
    // fácil de romper con layouts raros.
    const isSpace = (e) => e && (e.code === 'Space' || e.key === ' ' || e.key === 'Spacebar')
    const onKeyDown = (e) => {
      if (!e || e.repeat || !isSpace(e) || !powerEnabledRef.current || juego.conteo) return
      if (idleRef.current.bloquea) { idleRef.current.despierta = true; return }
      const tag = (e.target?.tagName || '').toLowerCase()
      if (tag === 'input' || tag === 'textarea' || e.target?.isContentEditable) return
      // Sin esto la barra hace scroll de la página y/o "clickea" el botón que
      // tenga el foco.
      e.preventDefault()
      startCharge()
    }
    const onKeyUp = (e) => {
      if (!isSpace(e)) return
      const tag = (e.target?.tagName || '').toLowerCase()
      if (tag === 'input' || tag === 'textarea' || e.target?.isContentEditable) return
      releaseKick()
    }
    // Si la ventana pierde el foco con ESPACIO apretado, soltamos igual (si no, la
    // carga se quedaría colgada para siempre).
    const onBlur = () => releaseKick()
    // Touch no apunta con cursor (no hay hover): ahí manda el joystick.
    const onPointerMove = (e) => {
      if (e && e.pointerType === 'touch') return
      const a = aimRef.current
      a.cx = e.clientX
      a.cy = e.clientY
      a.active = true
      a.seen = true
    }
    window.addEventListener('pointermove', onPointerMove, { passive: true })
    window.addEventListener('keyup', onKeyUp)
    window.addEventListener('blur', onBlur)
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('player-kick', startKick)
    // Helper de tuning (mismo patrón que __argusPush).
    try { window.__kick = startKick; window.__kickDbg = () => ({ ...kickRef.current, swoosh: kickSwooshRef.current, bones: !!kickBonesRef.current }) } catch { }
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
      window.removeEventListener('pointermove', onPointerMove)
      window.removeEventListener('blur', onBlur)
      window.removeEventListener('player-kick', startKick)
      stopKickChargeSound(true)
      try { delete window.__kick } catch { }
      // Si Player se desmonta a media carga (cambio de sección), el HUD no
      // debe quedarse mostrando una barra huérfana.
      setKickCharging(false)
    }
  }, [prewarm])

  // Pose de la patada. Se llama DESPUÉS del mixer (ver el useFrame) y es
  // puramente aditiva sobre el blend idle/walk, así que el gesto funciona
  // parado y caminando.
  //
  // Las poses NO están calculadas aquí: se posaron a mano en el Pose Studio
  // (`?pose=1`) y viven en src/lib/kickPose.js como quaternions. Antes esto
  // era un muro de ángulos calibrados a ciegas —con problemas de signo, de
  // eje y de twist en cada intento—; ahora la animación reproduce
  // exactamente lo que se posó en pantalla.
  useEffect(() => {
    const savedQ = new Map()
    const savedP = new Map()
    const _qTmp = new THREE.Quaternion()
    const _fwd = new THREE.Vector3()
    const _qw = new THREE.Quaternion()
    const _footPos = new THREE.Vector3()
    const _rootOff = new THREE.Vector3()
    const _kickBase = new THREE.Vector3()
    const _footEmit = new THREE.Vector3()
    // Acumulador de emisión: las chispas se emiten por SEGUNDO, no por frame,
    // si no el efecto cambia de densidad con los fps.
    const emitAcc = { v: 0 }

    // Chispas de tensión en el pie durante la CARGA: brotan en el sitio, sin
    // dirección. El barrido del gesto lo dibuja el swoosh, más abajo.
    const emitFootSparks = (bones, root, dt, { rate, spread, up, life }) => {
      const foot = bones.footl || bones.leg_stretchl || bones.thigh_stretchl
      if (!foot) return
      emitAcc.v += rate * Math.min(dt, 0.05)
      let n = Math.floor(emitAcc.v)
      if (n <= 0) return
      emitAcc.v -= n
      if (n > 12) n = 12 // techo por frame: un hitch no debe vaciar el pool
      foot.getWorldPosition(_footEmit)
      const arr = sparksRef.current
      for (let i = 0; i < n; i += 1) {
        if (arr.length >= MAX_SPARKS) break
        arr.push({
          pos: new THREE.Vector3(
            _footEmit.x + (Math.random() - 0.5) * 0.14,
            _footEmit.y + (Math.random() - 0.5) * 0.12,
            _footEmit.z + (Math.random() - 0.5) * 0.14,
          ),
          vel: new THREE.Vector3(
            (Math.random() - 0.5) * spread,
            up * (0.5 + Math.random()),
            (Math.random() - 0.5) * spread,
          ),
          life: life * (0.7 + Math.random() * 0.6),
          t: 'kickSpark',
        })
      }
    }

    // ANTIC: sale del idle hacia la pose inicial (anticipación).
    // SWING: inicial → final, rapidísimo (el latigazo).
    // HOLD: aguanta la pose final.
    // Resto hasta DUR: vuelve al idle, más lento que el golpe (peso).
    const KICK = { ANTIC: KICK_ANTIC, SWING: 0.075, HOLD: 0.1, DUR: 0.78 }

    applyKickPoseRef.current = {
      // Devuelve los huesos a la pose que escribió el mixer. Corre ANTES de
      // mixer.update(): el mixer de este personaje NO corre todos los frames
      // (solo cuando el acumulador junta un FIXED_DT), y sin esto el offset
      // se aplicaría sobre sí mismo y la pierna se congelaba deformada.
      restore: () => {
        if (savedQ.size) savedQ.forEach((q, bone) => { bone.quaternion.copy(q) })
        if (savedP.size) savedP.forEach((v, bone) => { bone.position.copy(v) })
      },
      apply: (dt) => {
        const k = kickRef.current
        if (k.t < 0) {
          if (savedQ.size) savedQ.clear()
          if (savedP.size) savedP.clear()
          kickSwooshRef.current = 0
          if (kickSparkBoostRef.current > 0) {
            kickSparkBoostRef.current = Math.max(0, kickSparkBoostRef.current - dt * 3.2)
          }
          return
        }
        const root = playerRef?.current
        if (!root) return
        // La caché de huesos se invalida si el modelo cambió (skin nueva, o
        // la recarga en caliente al editar): el SkeletonUtils.clone deja los
        // huesos viejos fuera de la escena y las chispas de carga salían
        // donde se quedó el pie viejo, en medio del escenario.
        const cachedThigh = kickBonesRef.current?.thigh_stretchl
        if (cachedThigh) {
          let o = cachedThigh
          while (o && o !== root) o = o.parent
          if (!o) {
            kickBonesRef.current = null
            savedQ.clear()
            savedP.clear()
          }
        }
        if (!kickBonesRef.current) {
          const map = {}
          for (const name of KICK_BONES) {
            const b = root.getObjectByName(name)
            if (b) map[name] = b
          }
          if (!map.thigh_stretchl) { k.t = -1; return }
          kickBonesRef.current = map
        }
        const bones = kickBonesRef.current
        const cfg = (typeof window !== 'undefined' && window.__kickCfg) || null
        // `window.__kickCfg.speed` ralentiza el gesto para poder mirarlo con
        // calma (dura 175ms: a velocidad normal no se alcanza a inspeccionar).
        if (!cfg?.hold) k.t += Math.min(dt, 0.05) * (cfg?.speed ?? 1)

        // W = cuánto manda la patada sobre el idle. P = avance entre las dos
        // poses. Separarlos permite entrar y salir del gesto sin cortes.
        const { ANTIC, SWING, HOLD, DUR } = KICK
        let W = 0
        let P = 0
        // ── CARGA ──
        // Mientras mantienes, el gesto se CONGELA en la pose de recogida y la
        // fuerza sube. La pose "inicial" del estudio ya es esa recogida, así
        // que la carga no necesita animación propia: es la misma pose
        // sostenida, con un temblor que crece para que se vea la tensión.
        if (k.charging) {
          k.charge = Math.min(1, (k.t % (KICK_CHARGE_MS + KICK_FULL_HOLD)) / KICK_CHARGE_MS)
          kickChargeUiRef.current = k.charge
          kickChargeLive.charge = k.charge
          updateKickChargeSound(k.charge)
          kickReachUiRef.current = kickReachFor(k.charge)
          W = Math.min(1, k.t / ANTIC)
          P = 0
          savedQ.clear()
          savedP.clear()
          for (const name of KICK_BONES) {
            const bone = bones[name]
            if (bone) savedQ.set(bone, bone.quaternion.clone())
          }
          const rootBoneC = bones.rootx
          if (rootBoneC) savedP.set(rootBoneC, rootBoneC.position.clone())
          for (const name of KICK_BONES) {
            const bone = bones[name]
            if (bone) bone.quaternion.slerp(KICK_A[name], W)
          }
          if (rootBoneC) {
            _rootOff.copy(KICK_ROOT_A).multiplyScalar(W)
            // Temblor de tensión: crece con la carga, imperceptible al inicio.
            const tremor = k.charge * k.charge * 0.55
            _rootOff.x += (Math.random() - 0.5) * tremor
            _rootOff.y += (Math.random() - 0.5) * tremor * 0.6
            rootBoneC.position.add(_rootOff)
          }
          root.updateMatrixWorld(true)
          // Semilla del swoosh: mientras cargas, el pie está ATRÁS en la pose
          // de recogida. Memorizar esa posición (sin dibujar nada todavía) es
          // lo que hace que el trazo salga desde el principio del recorrido.
          kickSwooshRef.current = -1
          // Chispas de tensión: la carga se ve antes de que pase nada. El rate
          // va al cuadrado para que el arranque sea un goteo y el tope una
          // fuente — lineal se sentía "encendido" desde el primer frame.
          const c = k.charge
          kickSparkBoostRef.current = c
          emitFootSparks(bones, root, dt, {
            rate: 6 + 90 * c * c,
            // Velocidades cortas a propósito: las chispas deben quedarse
            // PEGADAS al pie. Con más spread la nube se abre y parece que el
            // personaje entero brilla, no el pie que carga.
            spread: 0.3 + 0.7 * c,
            up: 0.6 + 1.3 * c,
            life: 0.2 + 0.16 * c,
          })
          return
        }
        if (cfg?.hold) {
          W = 1
          P = typeof cfg.holdP === 'number' ? cfg.holdP : 1
        } else if (k.t < ANTIC) {
          const r = k.t / ANTIC
          W = r < 0.5 ? 2 * r * r : 1 - Math.pow(-2 * r + 2, 2) / 2
          P = 0
        } else if (k.t < ANTIC + SWING) {
          const r = (k.t - ANTIC) / SWING
          W = 1
          P = 1 - Math.pow(1 - r, 3) // ease-out fuerte = latigazo
        } else if (k.t < ANTIC + SWING + HOLD) {
          W = 1
          P = 1
        } else if (k.t < DUR) {
          const r = (k.t - ANTIC - SWING - HOLD) / (DUR - ANTIC - SWING - HOLD)
          W = 1 - r * r * (3 - 2 * r)
          P = 1
        } else {
          k.t = -1
          k.hitSet = null
          k.connected = 0
          k.charge = 0
          kickChargeUiRef.current = 0
          savedQ.clear()
          savedP.clear()
          return
        }

        // Guarda la pose LIMPIA de este frame antes de tocar nada.
        savedQ.clear()
        savedP.clear()
        for (const name of KICK_BONES) {
          const bone = bones[name]
          if (bone) savedQ.set(bone, bone.quaternion.clone())
        }
        const rootBone = bones.rootx
        if (rootBone) savedP.set(rootBone, rootBone.position.clone())

        // Pose objetivo = inicial→final según P; luego blend con el idle
        // según W. Con W=1 el hueso queda EXACTAMENTE en la pose posada.
        for (const name of KICK_BONES) {
          const bone = bones[name]
          if (!bone) continue
          _qTmp.copy(KICK_A[name]).slerp(KICK_B[name], P)
          bone.quaternion.slerp(_qTmp, W)
        }

        // Peso del cuerpo: el desplazamiento de cadera que se posó en el
        // estudio. Sin esto la pose pierde el hundimiento sobre el apoyo.
        if (rootBone) {
          _rootOff.copy(KICK_ROOT_A).lerp(KICK_ROOT_B, P).multiplyScalar(W)
          rootBone.position.add(_rootOff)
        }
        root.updateMatrixWorld(true)

        // ── LÍNEAS DE MOVIMIENTO ──
        // El barrido de la pierna lo dibuja KickSwoosh (una cinta sobre las
        // últimas posiciones del pie), no partículas: por muchas chispas que
        // se emitan sobre el arco, leen como chispas sueltas y nunca como
        // trazo. Aquí solo se le pasa la potencia mientras dura el swing.
        const pw = k.power ?? 0.35
        if (k.t >= ANTIC && k.t <= ANTIC + SWING + HOLD) {
          kickSwooshRef.current = pw
          kickSparkBoostRef.current = Math.max(kickSparkBoostRef.current, 0.45 + 0.55 * pw)
        } else if (k.t < ANTIC) {
          // Anticipación: el pie va hacia atrás. Se siembra igual que en la
          // carga para que el trazo arranque desde el fondo del recorrido y no
          // desde donde el latigazo ya lo dejó (el ease-out es tan fuerte que
          // en el primer frame la pose ya va por la mitad).
          kickSwooshRef.current = -1
        } else {
          kickSwooshRef.current = 0
          // Fuera del gesto el brillo extra se apaga rápido: es un destello,
          // no un estado.
          kickSparkBoostRef.current = Math.max(0, kickSparkBoostRef.current - dt * 3.2)
        }

        // ── VENTANA DE GOLPE ──
        // El contacto NO se evalúa en un único frame: la ventana se abre al
        // final del swing y sigue al pie mientras la pierna barre el arco.
        // Con un solo test instantáneo, una esfera que pasaba rozando o que
        // venía rodando simplemente no se registraba.
        const HIT_OPEN = ANTIC + SWING * 0.62
        const HIT_CLOSE = ANTIC + SWING + HOLD * 0.9
        if (k.t >= HIT_OPEN && k.t <= HIT_CLOSE && typeof onKickRef.current === 'function') {
          try {
            if (!k.hitSet) k.hitSet = new Set()
            if (k.aim) {
              // Patada cargada: la puntería congelada al soltar (ver releaseKick).
              _fwd.set(k.aim.dx, 0, k.aim.dz)
            } else {
              root.getWorldQuaternion(_qw)
              _fwd.set(0, 0, 1).applyQuaternion(_qw)
              _fwd.y = 0
            }
            if (_fwd.lengthSq() < 1e-6) _fwd.set(0, 0, 1)
            _fwd.normalize()
            const footBone = bones.footl || bones.thigh_stretchl
            footBone.getWorldPosition(_footPos)
            // El golpe sale un poco por delante del pie, no del tobillo.
            _footPos.addScaledVector(_fwd, 0.32)
            // La CARGA manda (curva arriba). Antes iba lineal de 8 a 24: un
            // toque ya mandaba una chica a ~56 u y no había carga que la
            // dejara dentro de un portal. El alcance también crece un poco
            // (la pierna llega más lejos).
            const charged = KICK_STRENGTH_MIN + (KICK_STRENGTH_MAX - KICK_STRENGTH_MIN) * Math.pow(k.power ?? 0.35, KICK_STRENGTH_CURVE)
            // La fuerza es la de la carga, sin más. Antes caía hasta un 45 %
            // según en qué parte de la ventana tocara el pie: en la práctica
            // dependía del frame en que caía el contacto (hasta ~6 % al azar)
            // y la línea de trayectoria no podía saberlo.
            const power = charged
            const reach = kickReachFor(k.power ?? 0.35)
            // Base de la cápsula: el cuerpo a la altura de las caderas,
            // ligeramente adelantado. El golpe cubre cuerpo→pie.
            // Centro del sector = el personaje, EXACTAMENTE donde se dibuja
            // la retícula (que se ancla a playerRef).
            if (k.aim) _kickBase.set(k.aim.x, k.aim.y, k.aim.z)
            else root.getWorldPosition(_kickBase)
            // El semiángulo viene del INDICADOR: la retícula que ves y el
            // área que golpea son la misma geometría, por construcción.
            const hits = onKickRef.current(_footPos, _fwd, power, reach, k.hitSet, _kickBase, KICK_HALF_ANGLE) || []
            const n = Array.isArray(hits) ? hits.length : 0
            if (n > 0) {
              k.connected = (k.connected || 0) + n
              // Chispas en el punto de contacto de CADA esfera: es lo que
              // hace que el golpe se sienta y no solo se vea.
              for (let i = 0; i < hits.length; i += 1) {
                const h = hits[i]
                const burst = 10 + Math.round(14 * (h.power || 0.5))
                for (let j = 0; j < burst; j += 1) {
                  if (sparksRef.current.length >= MAX_SPARKS) break
                  const sp = 2.2 + Math.random() * 3.4
                  sparksRef.current.push({
                    pos: new THREE.Vector3(h.x, h.y, h.z),
                    vel: new THREE.Vector3(
                      _fwd.x * sp * (0.5 + Math.random()) + (Math.random() - 0.5) * 2.4,
                      1.2 + Math.random() * 2.6,
                      _fwd.z * sp * (0.5 + Math.random()) + (Math.random() - 0.5) * 2.4,
                    ),
                    life: 0.35 + Math.random() * 0.5,
                    t: 'trail',
                  })
                }
              }
              // Volumen según lo fuerte del contacto.
              const best = hits.reduce((m, h) => Math.max(m, h.power || 0), 0)
              playSfx('sparkleBom', { volume: 0.4 + 0.35 * best })
              playOrbKick(best)
            }
          } catch { }
        }
        // Whoosh de patada al aire: solo si al cerrar la ventana no conectó
        // nada (antes sonaba SIEMPRE, incluso cuando sí le pegabas).
        if (!k.hit && k.t > HIT_CLOSE) {
          k.hit = true
          if (!k.connected) { try { playSfx('stepSoft', { volume: 0.32 }) } catch { } }
        }
      },
    }
    return () => { applyKickPoseRef.current = null }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playerRef])

  // Keyboard state
  const keyboard = useKeyboard()
  const actionPrevRef = useRef(false)
  // Power charge (0..1)
  const chargeRef = useRef(0)
  // UI charge throttle (avoids 60fps re-renders on mobile)
  const lastChargeUiRef = useRef(-1)
  const lastChargeUiTsRef = useRef(0)

  // Hasta dónde empuja a las esferas. LaserBeam dibuja su aro justo hasta aquí.
  const pulseRadius = (k) => 4 + 4 * k
  // Sin `at` explota alrededor de Skulley; el láser pasa el punto de impacto.
  const triggerManualExplosion = React.useCallback((power = 1, at = null) => {
    if (!playerRef.current) return
    const k = Math.max(0.0, Math.min(1.0, power))
    try { playSfx('sparkleBom', { volume: 0.8 }) } catch { }
    const explodePos = explosionQueueRef.current.pos
    if (at) {
      explodePos.copy(at)
    } else {
      try { playerRef.current.getWorldPosition(explodePos) } catch { }
      explodePos.add(new THREE.Vector3(0, ORB_HEIGHT, 0))
    }
    // Particle queue (capped to avoid prolonged saturation)
    const MAX_QUEUE_SPHERE = 360
    const MAX_QUEUE_RING = 220
    const MAX_QUEUE_SPLASH = 260
    const mult = 0.3 + 1.2 * k
    explosionQueueRef.current.sphere = Math.min(MAX_QUEUE_SPHERE, explosionQueueRef.current.sphere + Math.round(80 * mult))
    explosionQueueRef.current.ring = Math.min(MAX_QUEUE_RING, explosionQueueRef.current.ring + Math.round(40 * mult))
    explosionQueueRef.current.splash = Math.min(MAX_QUEUE_SPLASH, explosionQueueRef.current.splash + Math.round(60 * mult))
    // Partial immediate burst for instant feedback
    const immediateSphere = Math.round(40 * mult)
    const immediateRing = Math.round(22 * mult)
    const immediateSplash = Math.round(30 * mult)
    for (let i = 0; i < immediateSphere; i++) {
      const u = Math.random() * 2 - 1
      const phi = Math.random() * Math.PI * 2
      const sqrt1u2 = Math.sqrt(1 - u * u)
      const dirExp = new THREE.Vector3(sqrt1u2 * Math.cos(phi), u, sqrt1u2 * Math.sin(phi))
      const speedExp = 8 + Math.random() * 14
      const velExp = dirExp.multiplyScalar(speedExp)
      if (sparksRef.current.length < MAX_SPARKS) sparksRef.current.push({ pos: explodePos.clone(), vel: velExp, life: 2.0 + Math.random() * 2.4, _life0: 2.0 })
    }
    for (let i = 0; i < immediateRing; i++) {
      const a = Math.random() * Math.PI * 2
      const dirRing = new THREE.Vector3(Math.cos(a), 0, Math.sin(a))
      const velRing = dirRing.multiplyScalar(12 + Math.random() * 10).add(new THREE.Vector3(0, (Math.random() - 0.5) * 2, 0))
      if (sparksRef.current.length < MAX_SPARKS) sparksRef.current.push({ pos: explodePos.clone(), vel: velRing, life: 2.0 + Math.random() * 2.0, _life0: 2.0 })
    }
    for (let i = 0; i < immediateSplash; i++) {
      const a = Math.random() * Math.PI * 2
      const r = Math.random() * 0.22
      const dirXZ = new THREE.Vector3(Math.cos(a), 0, Math.sin(a))
      const speedXZ = 7 + Math.random() * 9
      const velXZ = dirXZ.multiplyScalar(speedXZ)
      const p = explodePos.clone()
      p.x += Math.cos(a) * r
      p.z += Math.sin(a) * r
      p.y = (playerRef.current ? playerRef.current.position.y : 0.0) + 0.06
      const s = { pos: p, vel: velXZ, life: 1.6 + Math.random() * 2.0, _life0: 1.6, _grounded: true, _groundT: 0 }
      s.vel.x += (Math.random() - 0.5) * 1.2
      s.vel.z += (Math.random() - 0.5) * 1.2
      if (sparksRef.current.length < MAX_SPARKS) sparksRef.current.push(s)
    }
    // shorter visual impulse
    explosionBoostRef.current = Math.min(1.6, Math.max(explosionBoostRef.current, 0.8 + 1.2 * k))
    // Radial push to nearby orbs (HOME)
    try {
      if (typeof onPulse === 'function') {
        const strength = 6 + 10 * k
        onPulse(explodePos.clone(), strength, pulseRadius(k))
      }
    } catch { }
    // Lo del piso que reacciona (los pétalos del camino vuelan y se queman).
    avisarExplosion({ x: explodePos.x, y: explodePos.y, z: explodePos.z, radio: pulseRadius(k), fuerza: k })
  }, [onPulse, playerRef])

  // Pose del láser: capa encima de la animación, igual que la patada, con las
  // poses de src/lib/laserPose.js. Al cargar, el cuerpo entra a la mezcla entre
  // `cerca` y `lejos`; al soltar, salta al retroceso y regresa a la animación.
  // `window.__laserCfg` sirve para revisarla sin teclado: {hold, reach, p};
  // `window.__laserDbg()` dice dónde está la esfera y hacia dónde ve la palma.
  useEffect(() => {
    const saved = LASER_BONES.map(() => new THREE.Quaternion())
    const savedRoot = new THREE.Vector3()
    const _q = new THREE.Quaternion()
    const _root = new THREE.Vector3()
    const _orb = new THREE.Vector3()
    const orbScale = new THREE.Vector3()
    let bones = null
    let hip = null
    let orb = null
    let orbGlow = 1
    let applied = false

    // La esfera no es un hueso: el mixer no la toca, así que hay que regresarla
    // a mano. Cambiar emissiveIntensity es un uniform: no recompila nada.
    const paintOrb = (glow) => {
      if (!orb) return
      orb.scale.copy(orbScale).multiplyScalar(1 + LASER_ORB_GROW * glow)
      if (orb.material) orb.material.emissiveIntensity = orbGlow * (1 + LASER_ORB_GLOW * glow)
    }

    // La caché se invalida si el modelo cambió (skin nueva): los huesos del
    // clon anterior ya no están en la escena.
    const bind = (root) => {
      let o = hip
      while (o && o !== root) o = o.parent
      if (o && bones) return true
      bones = LASER_BONES.map((name) => root.getObjectByName(name) || null)
      hip = bones[LASER_BONES.indexOf('rootx')]
      orb = root.getObjectByName('Egg_EnergyBall') || null
      if (orb) {
        orbScale.copy(orb.scale)
        orbGlow = orb.material?.emissiveIntensity ?? 1
      }
      applied = false
      return !!hip
    }

    applyLaserPoseRef.current = {
      // Corre ANTES del mixer, por lo mismo que la patada: el mixer no escribe
      // todos los frames y la pose se aplicaría sobre sí misma.
      restore: () => {
        if (!applied) return
        for (let i = 0; i < saved.length; i += 1) bones[i]?.quaternion.copy(saved[i])
        hip?.position.copy(savedRoot)
        applied = false
      },
      apply: (dt, pressed) => {
        const l = laserRef.current
        const cfg = (typeof window !== 'undefined' && window.__laserCfg) || null
        const down = !!(pressed || cfg?.hold)
        const free = !orbActiveRef.current && !showOrbRef.current
          && !customizeActiveRef.current && !eggActiveRef.current
        const step = Math.min(dt, 0.05)

        const aim = laserAimRef.current
        if (down && free && (l.phase !== 'off' || kickRef.current.t < 0)) {
          if (l.phase !== 'hold') {
            // Igual que la patada: la mira busca el cursor desde que aprietas.
            aimRef.current.active = aimRef.current.seen
            aim.fresh = true
            aim.dist = LASER_START_DIST
            aim.joy = false
            aim.on = true
            startLaserCharge()
          }
          l.phase = 'hold'
        } else if (l.phase === 'hold') {
          // Este frame todavía no se consume la carga: se dispara más abajo.
          l.phase = 'recoil'
          l.t = 0
          l.dur = LASER_KICK + LASER_KICK_HOLD
          l.fire = true
          l.power = THREE.MathUtils.clamp(chargeRef.current, 0, 1)
          aim.on = false
          stopLaserCharge()
        }

        const charge = THREE.MathUtils.clamp(chargeRef.current, 0, 1)
        // Después del disparo la esfera se va vaciando.
        const firing = l.phase === 'recoil' && l.t < l.dur
        const glowTo = l.phase === 'hold' ? charge : firing ? l.power * (1 - l.t / l.dur) : 0
        l.glow += (glowTo - l.glow) * (1 - Math.exp(-(l.phase === 'hold' || firing ? 14 : 18) * step))
        if (l.phase === 'hold') {
          updateLaserCharge(charge)
          l.w = Math.min(1, l.w + step / LASER_IN)
          l.p = Math.max(0, l.p - step / LASER_SETTLE)
          const reach = laserReachFor(aim.dist)
          l.reach = aim.fresh ? reach : l.reach + (reach - l.reach) * (1 - Math.exp(-12 * step))
        } else if (l.phase === 'recoil') {
          l.t += step
          const top = 0.55 + 0.45 * l.power // un toque apenas empuja
          if (l.t < LASER_KICK) {
            const r = l.t / LASER_KICK
            l.p = Math.max(l.p, top * (1 - Math.pow(1 - r, 3)))
            l.w = Math.min(1, l.w + step / LASER_KICK)
          } else if (l.t < l.dur) {
            // Tras el jalón el brazo regresa a la línea de tiro.
            l.p = top * (1 - 0.75 * (l.t - LASER_KICK) / Math.max(1e-3, l.dur - LASER_KICK))
          } else {
            l.w = Math.max(0, l.w - step / LASER_OUT)
            if (l.w <= 0) { l.phase = 'off'; l.p = 0; l.glow = 0; paintOrb(0) }
          }
        }
        if (l.w <= 0) return

        const root = playerRef?.current
        if (!root || !bind(root)) return
        const W = l.w * l.w * (3 - 2 * l.w)
        const reach = cfg?.reach ?? l.reach
        const P = cfg?.p ?? l.p
        for (let i = 0; i < LASER_BONES.length; i += 1) {
          const bone = bones[i]
          if (!bone) continue
          const name = LASER_BONES[i]
          saved[i].copy(bone.quaternion)
          _q.copy(LASER_CERCA[name]).slerp(LASER_LEJOS[name], reach)
          if (P > 0) _q.slerp(LASER_RETROCESO[name], P)
          bone.quaternion.slerp(_q, W)
        }
        savedRoot.copy(hip.position)
        _root.copy(LASER_ROOT_CERCA).lerp(LASER_ROOT_LEJOS, reach)
        if (P > 0) _root.lerp(LASER_ROOT_RETROCESO, P)
        hip.position.lerp(_root, W)
        if (l.phase === 'hold') {
          // Temblor de tensión: imperceptible al inicio, igual que la patada.
          const c = THREE.MathUtils.clamp(chargeRef.current, 0, 1)
          const tremor = c * c * 0.55
          hip.position.x += (Math.random() - 0.5) * tremor
          hip.position.y += (Math.random() - 0.5) * tremor * 0.6
        }
        applied = true
        paintOrb(l.glow)
        root.updateMatrixWorld(true)
        if (orb) {
          orb.getWorldPosition(_orb)
          aim.ex = _orb.x
          aim.ey = _orb.y
          aim.ez = _orb.z
        }
      },
      // Corta la carga sin disparar. La pose regresa sola a la animación.
      cancel: () => {
        const l = laserRef.current
        if (l.phase !== 'hold') return
        l.phase = 'recoil'
        l.t = 0
        l.dur = 0
        l.power = 0
        l.fire = false
        laserAimRef.current.on = false
        chargeRef.current = 0
        try { window.__powerFillLive = 0 } catch { }
        stopLaserCharge(true)
      },
      // El color del disparo se lee de la esfera en cada disparo, así sigue a lo que
      // traiga puesto el material. Se lleva a brillo pleno: las bandas ponen lo demás.
      orbColor: (out) => {
        const m = orb?.material
        const e = m?.emissive
        const c = e && e.r + e.g + e.b > 0.05 ? e : m?.color
        if (!c) return
        out.copy(c)
        const top = Math.max(out.r, out.g, out.b)
        if (top > 0) out.multiplyScalar(1 / top)
      },
    }
    try {
      window.__laserDbg = () => {
        const hand = bones?.[LASER_BONES.indexOf('handl')]
        const palm = hand ? new THREE.Vector3(0, 0, -1).applyQuaternion(hand.getWorldQuaternion(new THREE.Quaternion())) : null
        return {
          ...laserRef.current,
          aim: { ...laserAimRef.current },
          orb: orb ? orb.getWorldPosition(new THREE.Vector3()).toArray() : null,
          orbRadius: orb ? orb.scale.x : null,
          orbGlow: orb?.material?.emissiveIntensity,
          orbColor: orb?.material?.emissive?.getHexString?.(),
          shot: { ...laserShotRef.current, color: laserShotRef.current.color.getHexString() },
          palm: palm ? palm.toArray() : null,
          player: playerRef?.current?.position.toArray(),
          yaw: simYawRef.current,
        }
      }
    } catch { }
    return () => {
      applyLaserPoseRef.current = null
      stopLaserCharge(true)
      try { delete window.__laserDbg } catch { }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playerRef])

  // Dispara: la llama de la mano sale como bola de fuego (LlamaMano la dibuja con
  // este mismo disparo) y el impacto espera a que llegue, tanto como mida el camino.
  // Cada disparo guarda su punto de impacto: la mira ya no lo mueve.
  const fireLaser = (power) => {
    const shot = laserShotRef.current
    const aim = laserAimRef.current
    applyLaserPoseRef.current?.orbColor?.(shot.color)
    const pose = LASER_BEAM_MIN + (LASER_BEAM_MAX - LASER_BEAM_MIN) * power
    shot.on = true
    shot.id += 1
    shot.t = 0
    shot.power = power
    shot.radius = pulseRadius(power)
    shot.pending = true
    // Si va hacia el drone de M.A.D.R.E., pega en su escudo: ahí acaba el viaje y
    // ahí explota, en el aire (LaserBeam no pinta lo del piso con `escudo`).
    const esc = bolaAlEscudo(aim.ex, aim.ey, aim.ez, aim.x, aim.y + 0.4, aim.z, aim.alDron)
    shot.escudo = Boolean(esc)
    shot.x = esc ? esc.x : aim.x
    shot.y = esc ? esc.y - 0.4 : aim.y
    shot.z = esc ? esc.z : aim.z
    const camino = Math.hypot(shot.x - aim.ex, shot.y + 0.4 - aim.ey, shot.z - aim.ez)
    shot.travel = THREE.MathUtils.clamp(camino / BOLA_VELOCIDAD, BOLA_VIAJE[0], BOLA_VIAJE[1])
    shot.dur = Math.max(pose, shot.travel + 0.2)
    playFireballShot(power)
    laserRef.current.dur = pose
    impactosRef.current.push({
      cuando: performance.now() / 1000 + shot.travel,
      x: shot.x,
      y: shot.y,
      z: shot.z,
      escudo: shot.escudo,
      power,
      color: shot.color.clone(),
    })
  }

  // Utility to enable/disable the full character shadow
  const setCharacterShadowEnabled = React.useCallback((enabled) => {
    if (!scene) return
    try {
      scene.traverse((o) => {
        if (o.isMesh) {
          o.castShadow = !!enabled
          // avoid self-shadowing on the character itself
          o.receiveShadow = false
        }
      })
    } catch { }
  }, [scene])

  // Real shadows disabled (we prefer an abstract/stable shadow in App.jsx).
  useEffect(() => { setCharacterShadowEnabled(false) }, [setCharacterShadowEnabled])

  // Derive animation names once. Prefer explicit names if present.
  const [idleName, walkName] = useMemo(() => {
    const names = actions ? Object.keys(actions) : []
    const explicitIdle = 'root|root|Iddle'
    const explicitWalk = 'root|root|Walking'
    const idle = names.includes(explicitIdle)
      ? explicitIdle
      : names.find((n) => n.toLowerCase().includes('idle')) || names[0]
    const walk = names.includes(explicitWalk)
      ? explicitWalk
      : names.find((n) => n.toLowerCase().includes('walk')) || names[1]
    return [idle, walk]
  }, [actions])

  // Smooth blending between idle and walk using effective weights
  const walkWeightRef = useRef(0)
  // Dentro de la locomoción, cuánto es correr (0 = walk, 1 = correr)
  const runWeightRef = useRef(0)
  const corriendoPrevRef = useRef(false)
  const prevRunNormRef = useRef(0)

  // ============================================================
  // MOVEMENT AND ANIMATION CONSTANTS (CENTRALIZED)
  // ============================================================
  // --- SPEEDS ---
  // Low BASE_SPEED + high SPEED = faster animation
  // The original clip is slow, so we need to speed it up
  const BASE_SPEED = 5.5  // baseline tuned to sync animation with movement
  const SPEED = 9.0       // actual character speed (reduced from 11.5)

  // --- ANIMATION CONSTANTS ---
  const IDLE_TIMESCALE = 1.6
  // Fixed multiplier to speed up the animation clip
  const WALK_TIMESCALE_MULT = 1.0
  // Fixed range to avoid variations - timeScale will be ~2x constant
  const WALK_SCALE_MIN = 1.95
  const WALK_SCALE_MAX = 2.0

  // --- BLEND WITH damp() (frame-rate independent) ---
  // Lambda for damp(): higher = faster convergence (5-30 typical)
  // 8 = very smooth transition ~0.4s (avoids jitter)
  const BLEND_LAMBDA = 8.0

  // --- PORTALS AND PROXIMITY ---
  const threshold = 3 // distance threshold for portal "inside" (for CTA)
  const EXIT_THRESHOLD = 4 // must leave this distance to rearm
  const REENTER_COOLDOWN_S = 1.2 // minimum time before re-entry
  const PROXIMITY_RADIUS = 12 // radius within which we start tinting the scene
  // ============================================================

  useEffect(() => {
    if (!actions) return
    const idleAction = idleName && actions[idleName]
    const walkAction = walkName && actions[walkName]
    if (idleAction) {
      idleAction.reset().setEffectiveWeight(1).setEffectiveTimeScale(IDLE_TIMESCALE).play()
      idleAction.setLoop(THREE.LoopRepeat, Infinity)
      idleAction.clampWhenFinished = false
      try { idleDurationRef.current = idleAction.getClip()?.duration || idleDurationRef.current } catch { }
    }
    if (walkAction) {
      // Initial timeScale synced with speed
      const baseWalkScale = THREE.MathUtils.clamp((SPEED / BASE_SPEED) * WALK_TIMESCALE_MULT, WALK_SCALE_MIN, WALK_SCALE_MAX)
      walkAction.reset().setEffectiveWeight(0).setEffectiveTimeScale(baseWalkScale).play()
      walkAction.setLoop(THREE.LoopRepeat, Infinity)
      walkAction.clampWhenFinished = false
      try { walkDurationRef.current = walkAction.getClip()?.duration || walkDurationRef.current } catch { }
    }
    const runAction = actions[CLIP_CORRER]
    if (runAction) {
      runAction.reset().setEffectiveWeight(0).setEffectiveTimeScale(RUN_TIMESCALE).play()
      runAction.setLoop(THREE.LoopRepeat, Infinity)
      runAction.clampWhenFinished = false
    }
  }, [actions, idleName, walkName])

  // ── IDLES (lib/siestaSkulley.js) ──────────────────────────────────────────
  // Quieto SIESTA.guitarraTras segundos toca un solo de guitarra de aire; si sigue
  // quieto hasta SIESTA.dormirTras se tira a dormir en el piso (y M.A.D.R.E. le trae
  // una cobija). Moverlo, la E, la barra espaciadora o picarlo lo despiertan. Los
  // clips van encima de la locomoción: su peso total le quita lo mismo a idle/walk.
  const alCargarIdles = useCallback((clips) => {
    if (!mixer || !scene) return
    const I = idleRef.current
    if (I.acciones) for (const a of Object.values(I.acciones)) a.stop()
    const acc = {}
    for (const [k, nombre] of Object.entries(CLIP_IDLE)) {
      const clip = clips.find((c) => c.name === nombre)
      if (!clip) continue
      const a = mixer.clipAction(clip.clone(), scene)
      if (k === 'dormido') a.setLoop(THREE.LoopRepeat, Infinity)
      else { a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true }
      a.setEffectiveWeight(0)
      acc[k] = a
      I.w[k] = 0
    }
    // los cinco solos (SOLOS_GUITARRA): el lugar 'guitarra' toma el que toque cada vez (idleEmpezar)
    I.solos = SOLOS_GUITARRA.map((S) => {
      const clip = clips.find((c) => c.name === S.clip)
      if (!clip) return null
      const a = mixer.clipAction(clip.clone(), scene)
      a.setLoop(THREE.LoopOnce, 1)
      a.clampWhenFinished = true
      a.setEffectiveWeight(0)
      return { a, S }
    }).filter(Boolean)
    if (I.solos.length) { acc.guitarra = I.solos[0].a; I.solo = I.solos[0].S; I.w.guitarra = 0 }
    I.acciones = Object.keys(acc).length === 4 ? acc : null
    I.fase = 'nada'
    I.total = 0
  }, [mixer, scene])

  const idleEmpezar = (fase, fundido) => {
    const I = idleRef.current
    // el solo: uno de los cinco al azar, sin repetir el de la vez pasada (en desarrollo, __idles.soloForzado = n)
    if (fase === 'guitarra' && I.solos?.length) {
      const n = I.solos.length
      let k = I.solos.findIndex((x) => x.S.n === I.soloForzado)
      if (k < 0) {
        k = Math.floor(Math.random() * n)
        if (n > 1 && k === I.ultimoSolo) k = (k + 1 + Math.floor(Math.random() * (n - 1))) % n
      }
      I.ultimoSolo = k
      const nueva = I.solos[k].a
      if (I.acciones.guitarra !== nueva) {
        I.acciones.guitarra.stop()
        I.acciones.guitarra.setEffectiveWeight(0)
        I.acciones.guitarra = nueva
      }
      I.solo = I.solos[k].S
      I.soloT = tiemposSolo(I.solo.suelta)
      precargarSolo(I.solo.audio)
    }
    const a = I.acciones[fase]
    // el solo y la siesta son para quien ve: voltea hacia la cámara (en el juego le da la espalda)
    if (fase === 'guitarra' || fase === 'entra') {
      const p = playerRef.current?.position
      if (p) I.giro = Math.atan2(camera.position.x - p.x, camera.position.z - p.z)
    }
    a.reset()
    a.setEffectiveTimeScale(fase === 'sale' ? SIESTA.despiertaVel : 1)
    a.play()
    I.fase = fase
    I.fundido = fundido
    ponerEstado(fase)
  }
  const idleCortar = (fundido) => {
    const I = idleRef.current
    // si cortan el solo, su pista se apaga con él
    if (I.soloSonido) { I.soloSonido.parar(Math.max(0.15, fundido)); I.soloSonido = null }
    I.fase = 'nada'
    I.fundido = fundido
    ponerEstado('nada')
    // la cobija, si había, se va (Customize, una sección, la esfera…)
    if (siesta.cobija.fase !== 'nada') { siesta.cobija.fase = 'sevaya'; siesta.cobija.t0 = performance.now() / 1000 }
  }
  const idleDespertar = () => {
    idleEmpezar('sale', 0.3)
    const c = siesta.cobija
    if (c.fase === 'aparece' || c.fase === 'cae' || c.fase === 'puesta') { c.fase = 'tirada'; c.t0 = performance.now() / 1000 }
  }
  // los ojos de Skulley (material Eyes) a `k` de su brillo; con 1 los regresa como estaban y los suelta.
  // Si algo más los cambia mientras tanto (los colores de Customize, una skin), eso es lo que se regresa.
  const pintarOjos = (k) => {
    const I = idleRef.current
    if (!I.ojos || I.ojos.raiz !== scene) {
      const mats = new Set()
      scene.traverse((o) => {
        if (!o.isMesh || o.name.endsWith('_outline')) return
        for (const m of [].concat(o.material)) if (m && /^Eyes$/i.test(m.name || '')) mats.add(m)
      })
      I.ojos = { raiz: scene, mats: [...mats].map((m) => ({ m, c: m.color.clone(), e: m.emissive ? m.emissive.clone() : null, escrito: null })) }
    }
    for (const o of I.ojos.mats) {
      const { m } = o
      if (!o.escrito || !m.color.equals(o.escrito)) {
        // nadie lo controla, o alguien lo cambió: ese es su color prendido
        if (k >= 1 && !o.escrito) { o.c.copy(m.color); if (o.e) o.e.copy(m.emissive); continue }
        if (o.escrito) { o.c.copy(m.color); if (o.e) o.e.copy(m.emissive) }
      }
      if (k >= 1) {
        m.color.copy(o.c)
        if (o.e) m.emissive.copy(o.e)
        o.escrito = null
        continue
      }
      m.color.copy(o.c).multiplyScalar(k)
      if (o.e) m.emissive.copy(o.e).multiplyScalar(k)
      o.escrito = (o.escrito || new THREE.Color()).copy(m.color)
    }
  }
  // La guitarra del solo (Egg_Guitarra, ponerGuitarra; lib/guitarraSolo.js): cae del cielo dando vueltas, él la
  // cacha, toca, se quema y se deshace en ceniza (GUITARRA en lib/siestaSkulley.js). Si cortan el solo se encoge
  // con la mezcla. El fuego y la ceniza son dos HumoDron (mismos programas que el humo del drone).
  const fuegoGuitarraRef = useRef({ pos: new THREE.Vector3(), nivel: 0 })
  const cenizaGuitarraRef = useRef({ pos: new THREE.Vector3(), nivel: 0 })
  const ejeGuitarraRef = useRef(new THREE.Vector3())
  const pasoGuitarra = (I, A) => {
    if (!I.guit || I.guit.raiz !== scene) I.guit = { raiz: scene, solo: crearGuitarraSolo(scene), fAnt: null }
    const G = I.guit
    if (!G.solo) return
    const peso = A ? I.w.guitarra || 0 : 0
    const f = A && peso > 0 ? A.guitarra.time * 30 : null
    camera.getWorldDirection(ejeGuitarraRef.current)
    // los tiempos del solo que toca (cae igual en los cinco; se quema donde lo suelta) y sin púa
    const T = I.soloT || (I.solo ? (I.soloT = tiemposSolo(I.solo.suelta)) : GUITARRA)
    const e = G.solo.aplicar(f, peso, ejeGuitarraRef.current, T)
    const F = fuegoGuitarraRef.current
    const C = cenizaGuitarraRef.current
    F.nivel = e ? e.fuego : 0
    C.nivel = e ? e.ceniza : 0
    if (e && e.fuego > 0) G.solo.puntoAlAzar(F.pos)
    if (e && e.ceniza > 0) C.pos.copy(e.centro)
    // sus sonidos, cuando pasa cada cuadro (solo viéndose el solo, no en la mezcla de salida)
    if (f != null && I.fase === 'guitarra') {
      const antes = G.fAnt ?? f
      const pasa = (x) => antes < x && f >= x
      if (pasa(T.cae[0])) sonarCaeGuitarra()
      if (pasa(T.cae[1])) sonarCachaGuitarra()
      // la pista del solo, desde el cuadro en que empieza (si el cuadro brincó, desde donde va)
      if (I.solo && pasa(I.solo.en)) {
        I.soloSonido?.parar(0.1)
        I.soloSonido = tocarSolo(I.solo.audio, Math.max(0, (f - I.solo.en) / 30))
      }
      if (pasa(T.quema[0])) sonarPrenden(60)
      if (pasa(T.deshace[0] + 2)) sonarPuf()
      G.fAnt = f
    } else G.fAnt = null
  }
  const pasoIdles = (dt, quiereMover) => {
    const I = idleRef.current
    const A = I.acciones
    pasoGuitarra(I, A)
    const k = kickRef.current
    const l = laserRef.current
    const permitido = homeLanded && powerEnabledRef.current && !customizeActiveRef.current
      && !orbActiveRef.current && !showOrbRef.current && !disassembleActiveRef.current
      && !eggActiveRef.current && !enPartida()
    const ocupado = quiereMover || I.despierta || k.charging || k.t >= 0 || (l.phase && l.phase !== 'off')
    I.despierta = false
    if (!A) {
      I.quieto = permitido && !ocupado ? I.quieto + dt : 0
      I.total = 0
      I.bloquea = false
      return
    }
    const frac = (a) => a.time / Math.max(1e-3, a.getClip().duration)
    // la cinemática del final de la ofrenda (lib/cinematicaOfrenda.js): se acuesta ya, viendo hacia la
    // cama y no a la cámara, y se acomoda en su lugar (la cabeza en la almohada) mientras se acuesta
    if (cine.dormir && I.fase === 'nada' && permitido) {
      idleEmpezar('entra', SIESTA.entraFundido)
      I.giro = cine.dormir.yaw
      I.acomoda = { x: cine.dormir.x, z: cine.dormir.z }
      I.quieto = SIESTA.dormirTras
      cine.dormir = null
    }
    if (I.acomoda && (I.fase === 'entra' || I.fase === 'dormido')) {
      const sp = simPosRef.current, pp = simPrevPosRef.current
      const k = 1 - Math.exp(-dt * 3)
      const ax = (I.acomoda.x - sp.x) * k, az = (I.acomoda.z - sp.z) * k
      sp.x += ax; sp.z += az; pp.x += ax; pp.z += az
    } else if (I.acomoda && I.fase !== 'entra' && I.fase !== 'dormido') I.acomoda = null
    if (cine.despertar) {
      cine.despertar = false
      I.acomoda = null
      // que no se vuelva a dormir ni toque el solo en cuanto se levante
      I.quieto = 0
      I.toco = true
      if (I.fase === 'dormido' || I.fase === 'entra') idleDespertar()
    }
    // en la cinemática del final no hay idles propios: el solo que ya venía tocando se corta (se le metía la
    // guitarra al empezar; Oscar, 2026-11-26) y no arranca otro; la siesta la pide ella con `cine.dormir`
    if (cine.activo && I.fase === 'guitarra') idleCortar(SIESTA.cortaFundido)
    if (!permitido) {
      I.quieto = 0
      I.toco = false
      if (I.fase !== 'nada') idleCortar(SIESTA.cortaFundido)
    } else if (ocupado) {
      I.quieto = 0
      I.toco = false
      if (I.fase === 'guitarra') idleCortar(SIESTA.cortaFundido)
      else if (I.fase === 'entra') {
        if (frac(A.entra) < SIESTA.entraDePie) idleCortar(SIESTA.cortaFundido)
        else idleDespertar()
      } else if (I.fase === 'dormido') idleDespertar()
      else if (I.fase === 'sale' && frac(A.sale) >= SIESTA.saleLibre) idleCortar(SIESTA.saleFundido)
    } else {
      I.quieto += dt
      // con la mochila de Argus también: se la quita con un puf mientras dura (pasoMochila)
      if (I.fase === 'nada' && I.total < 0.01 && !cine.activo) {
        if (I.quieto >= SIESTA.dormirTras) idleEmpezar('entra', SIESTA.entraFundido)
        else if (I.quieto >= SIESTA.guitarraTras && !I.toco) {
          I.toco = true
          idleEmpezar('guitarra', SIESTA.entraFundido)
        }
      }
    }
    // el final de cada clip
    if (I.fase === 'guitarra' && frac(A.guitarra) >= 0.999) { I.fase = 'nada'; I.fundido = SIESTA.saleFundido; ponerEstado('nada') }
    if (I.fase === 'entra' && frac(A.entra) >= 0.999) {
      // el último cuadro de Dormir_entra es el primero de Dormir: el relevo es exacto
      A.dormido.reset().setEffectiveTimeScale(1).play()
      I.w.dormido = I.w.entra
      I.w.entra = 0
      A.entra.stop()
      I.fase = 'dormido'
      scene.updateWorldMatrix(true, false)
      siesta.matriz.set(scene.matrixWorld.elements)
      ponerEstado('dormido')
    }
    if (I.fase === 'sale' && frac(A.sale) >= 0.999) { I.fase = 'nada'; I.fundido = SIESTA.saleFundido; ponerEstado('nada') }
    // los pesos: el clip de la fase sube y los demás bajan al mismo ritmo (suman 1 en los relevos)
    const paso = dt / Math.max(0.05, I.fundido)
    let total = 0
    for (const n in A) {
      const w = I.w[n]
      const meta = I.fase === n ? 1 : 0
      const nw = w < meta ? Math.min(meta, w + paso) : Math.max(meta, w - paso)
      I.w[n] = nw
      if (nw <= 0 && w > 0) A[n].stop()
      else if (nw > 0) A[n].setEffectiveWeight(nw)
      total += nw
    }
    I.total = Math.min(1, total)
    if (I.fase === 'nada') I.giro = null
    I.bloquea = I.fase === 'dormido'
      || (I.fase === 'entra' && frac(A.entra) >= SIESTA.entraDePie)
      || (I.fase === 'sale' && frac(A.sale) < SIESTA.saleLibre)
    siesta.respira = I.fase === 'dormido' ? respiracion(A.dormido.time) : 0
    // La llama de la mano se apaga mientras duerme (Oscar): se encoge la esfera de la mano, que es
    // la que manda el tamaño del fuego (LlamaMano mide en sus radios), como en la historia; casi a
    // cero y no oculta, para no recompilar. Se prende otra vez cuando se sienta al despertar.
    const apagar = (I.fase === 'entra' && frac(A.entra) >= SIESTA.llamaApaga) || I.fase === 'dormido'
      || (I.fase === 'sale' && frac(A.sale) < SIESTA.llamaPrende)
    const metaLlama = apagar ? 0 : 1
    if (I.llama == null) I.llama = 1
    if (I.llama !== metaLlama || (I.orbe && I.orbe.m !== metaLlama)) {
      if (!I.orbe || I.orbe.raiz !== scene) {
        const o = scene.getObjectByName('Egg_EnergyBall')
        I.orbe = o ? { o, raiz: scene, base: o.scale.clone(), m: 1 } : null
      }
      I.llama += (metaLlama - I.llama) * (1 - Math.exp(-SIESTA.llamaVel * Math.min(0.05, dt)))
      if (Math.abs(metaLlama - I.llama) < 0.003) I.llama = metaLlama
      if (I.orbe) {
        I.orbe.m = I.llama
        I.orbe.o.scale.copy(I.orbe.base).multiplyScalar(Math.max(1e-4, I.llama))
      }
    }
    // Los ojos se apagan del todo mientras duerme y al despertar se prenden parpadeando (Oscar):
    // el color y el emisivo del material Eyes (uniforms: no compila nada) bajan a negro.
    const ojosOscuros = (I.fase === 'entra' && frac(A.entra) >= SIESTA.ojosApaga) || I.fase === 'dormido'
    if (I.ojosK == null) I.ojosK = 1
    let luz = I.ojosK
    if (ojosOscuros) {
      I.parpadeo = null
      luz = Math.max(0, luz - dt / SIESTA.ojosFundido)
    } else if (luz < 1 || I.parpadeo) {
      // de apagados a prendidos: el parpadeo y luego prendidos
      if (!I.parpadeo) I.parpadeo = { t: 0 }
      I.parpadeo.t += dt
      let t = I.parpadeo.t
      luz = 1
      for (const [dura, brillo] of SIESTA.ojosParpadeo) {
        if (t < dura) { luz = brillo; break }
        t -= dura
      }
      if (luz === 1 && I.parpadeo.t > SIESTA.ojosParpadeo.reduce((a, [d]) => a + d, 0)) I.parpadeo = null
    }
    I.ojosK = luz
    pintarOjos(luz)
    // ronca al inhalar y silba al soltar el aire (cuadros de Dormir a 30 fps; desde la segunda vuelta)
    if (I.fase === 'dormido') {
      const f = (A.dormido.time * 30) % (SIESTA.respira.largo - 1) + 1
      const antes = I.fRespira ?? f
      const cruza = (x) => (antes <= f ? antes < x && f >= x : antes < x || f >= x)
      if (A.dormido.time > 2.5) {
        if (cruza(4)) sonarRonquido()
        if (cruza(SIESTA.respira.sube + 2)) sonarSilbido()
      }
      I.fRespira = f
    } else I.fRespira = null
  }
  if (import.meta.env.DEV && typeof window !== 'undefined') {
    // desarrollo: window.__idles.quieto = 47 lo deja a un segundo de dormirse
    window.__idles = idleRef.current
  }

  // Rising-edge detector per portal + cooldown to avoid instant re-entries
  const insideMapRef = useRef({})
  const cooldownRef = useRef({ portalId: null, untilS: 0 })
  const NEAR_INNER = 1.6 // very close to portal
  const NEAR_OUTER = 9.0 // start blending color near this distance
  const smoothstep = (edge0, edge1, x) => {
    const t = THREE.MathUtils.clamp((x - edge0) / (edge1 - edge0), 0, 1)
    return t * t * (3 - 2 * t)
  }

  // Per‑frame update: handle movement, rotation, animation blending and portal
  // proximity detection.
  useFrame((state, delta) => {
    if (prewarm) return
    if (!playerRef.current) return
    actualizarProps(Math.min(Math.max(delta || 0, 0), 0.1))
    const tmp = tmpRef.current
    const dtRaw = Math.min(Math.max(delta || 0, 0), 0.1) // 100ms cap anti-freeze/alt-tab/GC
    // Power charge system (spacebar): hold to charge, release to fire
    // Escribir una "e" en un campo de texto no es apretar E (useKeyboard no lo filtra),
    // y en Customize el personaje está en pose para la foto.
    const typing = (() => {
      const el = typeof document !== 'undefined' ? document.activeElement : null
      const tag = (el?.tagName || '').toLowerCase()
      return tag === 'input' || tag === 'textarea' || !!el?.isContentEditable
    })()
    const powerBlocked = typing || customizeActiveRef.current || !powerEnabledRef.current || idleRef.current.bloquea || juego.conteo
    const pressed = !!keyboard?.action && !powerBlocked
    // --- IMPROVED DELTA SMOOTHING ---
    // Wider limits: 1/144 (high refresh) to 1/10 (100ms, very low FPS)
    // Raised from 1/20 to 1/10 for better catch-up on slow GPUs
    const dtBlend = THREE.MathUtils.clamp(dtRaw, 1 / 144, 1 / 10)
    // Faster smoothing factor (~0.45) for immediate response
    // but still filters occasional GC/hitch spikes
    const DT_SMOOTH_FACTOR = 0.45
    dtSmoothRef.current = THREE.MathUtils.lerp(dtSmoothRef.current, dtBlend, DT_SMOOTH_FACTOR)
    dtMoveRef.current = dtRaw
    const dt = dtSmoothRef.current
    // Footstep cooldown
    footCooldownSRef.current = Math.max(0, footCooldownSRef.current - dt)

    // During easter egg, the orb must NOT activate or hide the character.
    if (eggActiveRef.current) {
      try { orbActiveRef.current = false } catch { }
      try { showOrbRef.current = false } catch { }
      // Functional bail: en egg mode esto corre cada frame; sin el `p ? false : p`
      // React re-renderiza por frame. Devolver el mismo valor cuando ya es false
      // hace que React haga bail (no re-render).
      try { setOrbActive((p) => (p ? false : p)) } catch { }
    }

    // El desarme y el voxel FX cortan el frame antes de llegar a la pose: sin esto el
    // zumbido y la mira se quedarían encendidos mientras Skulley está en pedazos.
    // Lo bloqueado se corta igual: si contara como soltar, disparar al salir de home
    // mandaría el rayo contra una escena que ya se va.
    if (eggFreezeActiveRef.current || disassembleActiveRef.current || powerBlocked) {
      applyLaserPoseRef.current?.cancel?.()
    }

    // Freeze the character while the voxel FX is active (until reconstruction).
    // Keeps the avatar still and prevents inputs/portal logic during the animation.
    if (eggFreezeActiveRef.current) {
      try {
        const p = playerRef.current.position
        p.copy(eggFreezePosRef.current)
        // Keep internal simulator coherent to avoid a jump when returning
        simPosRef.current.copy(p)
        simPrevPosRef.current.copy(p)
      } catch { }
      // Ensure the model stays hidden until the reveal starts (post-hold).
      if (eggHideForceRef.current || eggHideLockRef.current) {
        try { applyModelOpacity(0) } catch { }
      }
      return
    }

    // If disassembling, run only physics/assembly and freeze the rest of the loop.
    if (disassembleActiveRef.current) {
      const dis = disassembleRef.current
      dis.t += dtMoveRef.current || dt
      const pieces = dis.pieces || []
      // u/s² en el marco de las piezas (el del modelo, escala 1.5). Era 14.5:
      // con la física de verdad tardaban 4 s en quedarse quietas; así pesan
      // más, caen antes y se asientan en ~3 s.
      const GRAV = 22
      const dbg = disassembleDebugRef.current
      const hold = !!(dbg.hold || dis.holdExternal)
      const piso = (typeof dis.floorLocalY === 'number' ? dis.floorLocalY : 0)
      const dtF = dtMoveRef.current || dt
      const origen = tmpRef.current.disOrigen || (tmpRef.current.disOrigen = [0, 0, 0])

      if (dis.phase === 'fall') {
        const medCaida = import.meta.env.DEV ? window.__despieceMs : null
        const tCaida = medCaida ? performance.now() : 0
        // Los apoyos de verdad, unos 2 ms por cuadro (todos juntos eran 25 ms
        // en el cuadro del golpe); primero la que va a llegar antes al piso.
        let pendientes = null
        let telaPendiente = null
        for (let i = 0; i < pieces.length; i += 1) {
          if (pieces[i].buscador && pieces[i].cuerpo) (pendientes || (pendientes = [])).push(pieces[i])
          if (pieces[i].telaConstructor && !pieces[i].telaConstructor.listo) telaPendiente = pieces[i].telaConstructor
        }
        const limite = performance.now() + 2
        if (pendientes) {
          const llega = (it) => {
            const c = it.cuerpo
            const hueco = c.p[1] - c.desc.tam - piso
            return (c.v[1] + Math.sqrt(Math.max(0, c.v[1] * c.v[1] + 2 * GRAV * Math.max(0, hueco)))) / GRAV
          }
          pendientes.sort((a, b) => llega(a) - llega(b))
          for (let i = 0; i < pendientes.length && performance.now() < limite; i += 1) {
            const it = pendientes[i]
            while (!it.buscador.avanza(20) && performance.now() < limite) { /* por partes */ }
            // con las celdas ya puede buscar su vértice más bajo de verdad
            if (it.buscador.celdas && !it.cuerpo.celdas) ponerCeldas(it.cuerpo, it.buscador.celdas)
            if (it.buscador.listo) {
              ponerApoyos(it.cuerpo, it.vertices, it.buscador.indices())
              it.buscador = null
              // si ya se había dormido sobre su caja, que caiga a su casco
              despertar(it.cuerpo)
              it.asentada = false
            }
          }
        }
        // y con lo que sobre, la tela de los bóxers (la de la chamarra trae su presupuesto)
        if (telaPendiente && (performance.now() < limite || telaPendiente.presupuesto)) {
          telaPendiente.avanza(Math.max(limite - performance.now(), telaPendiente.presupuesto || 0))
        }
        for (let i = 0; i < pieces.length; i += 1) {
          const it = pieces[i]
          const c = it.cuerpo
          const delayS = (typeof it.delayS === 'number' && Number.isFinite(it.delayS)) ? it.delayS : 0
          // Staggered release: stays assembled until its turn arrives.
          if (!it.started) {
            if (dis.t < delayS) continue
            it.started = true
            try { it.mesh.visible = true } catch { }
            // Apply release position and initial impulse
            try {
              if (it.releasePos) it.mesh.position.copy(it.releasePos)
            } catch { }
            try {
              if (it.impulseV) it.v.copy(it.impulseV)
            } catch { }
            try {
              if (it.impulseW) it.w.copy(it.impulseW)
            } catch { }
            if (c) {
              const mp = it.mesh.position, mq = it.mesh.quaternion
              colocarPieza(c, [mp.x, mp.y, mp.z], [mq.x, mq.y, mq.z, mq.w])
            }
          }
          if (!c) continue
          if (it.tela) {
            // ya es tela: su geometría va en el marco de piecesRoot
            if (!it.tela.dormida) {
              // (pasoTela a secas es la tela de los bóxers puestos, más arriba)
              pasoTelaSuelta(it.tela, dtF, GRAV, piso)
              const g = it.mallaTela.geometry
              escribirTela(it.tela, g.attributes.position.array, piso)
              g.attributes.position.needsUpdate = true
              normalesRapidas(g)
            }
            continue
          }
          // Los empujones de fuera (el rayo, Argus) llegan a it.v / it.w.
          if (c.dormido && (it.v.lengthSq() > 1e-12 || it.w.lengthSq() > 1e-12)) { despertar(c); it.asentada = false }
          c.v[0] = it.v.x; c.v[1] = it.v.y; c.v[2] = it.v.z
          c.w[0] = it.w.x; c.w[1] = it.w.y; c.w[2] = it.w.z
          pasoPieza(c, dtF, GRAV, piso)
          if (c.dormido && !it.asentada) {
            it.asentada = true
            dis.asentado = Math.max(dis.asentado || 0, asentar(c, it.vertices, piso))
          }
          it.v.set(c.v[0], c.v[1], c.v[2])
          it.w.set(c.w[0], c.w[1], c.w[2])
          origenDePieza(c, origen)
          // Los bóxers son tela desde que el rayo se los lleva (ya pasado el
          // empujón, que llega a it.v / it.w en el cuadro siguiente al golpe):
          // sin la cadera adentro no tienen por qué guardar su forma.
          if (it.telaConstructor && (c.tocando || dis.t > 0.08) && (it.telaConstructor.listo || !it.telaConstructor.presupuesto)) {
            it.telaConstructor.avanza()
            const tela = it.telaConstructor.tela
            colocarTela(tela, c.R, c.q, origen, c.v, c.w, c.p)
            it.tela = tela
            it.mesh.position.set(0, 0, 0)
            it.mesh.quaternion.identity()
            const g = it.mallaTela.geometry
            escribirTela(tela, g.attributes.position.array, piso)
            g.attributes.position.needsUpdate = true
            normalesRapidas(g)
            continue
          }
          it.mesh.position.set(origen[0], origen[1], origen[2])
          it.mesh.quaternion.set(c.q[0], c.q[1], c.q[2], c.q[3])
        }

        const maxDelay = (typeof dis.maxDelayS === 'number' && Number.isFinite(dis.maxDelayS)) ? dis.maxDelayS : 0
        if (!hold && dis.t >= (dis.fallS + maxDelay)) {
          dis.phase = 'assemble'
          dis.t = 0
          for (let i = 0; i < pieces.length; i += 1) {
            const it = pieces[i]
            try { it.mesh.visible = true } catch { }
            it.assembleStartPos.copy(it.mesh.position)
            it.assembleStartQuat.copy(it.mesh.quaternion)
            it.v.set(0, 0, 0)
            it.w.set(0, 0, 0)
          }
        }
        if (medCaida) {
          const ms = performance.now() - tCaida
          medCaida.cuadros++; medCaida.total = (medCaida.total || 0) + ms; medCaida.peor = Math.max(medCaida.peor, ms)
        }
      } else if (dis.phase === 'assemble') {
        const a = THREE.MathUtils.clamp(dis.t / Math.max(1e-3, dis.assembleS), 0, 1)
        // easeInOut
        const tEase = a * a * (3 - 2 * a)
        // De regreso tampoco se mete nada en el piso; al final se suelta,
        // porque manda la pose del modelo que regresa.
        const alPiso = 1 - THREE.MathUtils.smoothstep(a, 0.85, 1)
        for (let i = 0; i < pieces.length; i += 1) {
          const it = pieces[i]
          try { it.mesh.visible = true } catch { }
          if (it.tela) {
            rearmarTela(it, tEase, a, piso, alPiso)
            continue
          }
          it.mesh.position.lerpVectors(it.assembleStartPos, it.homePos, tEase)
          it.mesh.quaternion.slerpQuaternions(it.assembleStartQuat, it.homeQuat, tEase)
          if (it.cuerpo && alPiso > 0) {
            const mq = it.mesh.quaternion
            const bajo = bajoEnPose(it.cuerpo.desc, [mq.x, mq.y, mq.z, mq.w], it.mesh.position.y)
            if (bajo < piso) it.mesh.position.y += (piso - bajo) * alPiso
          }
        }

        if (!hold && a >= 1) {
          try { console.log('[disassemble] REASSEMBLE complete — running full cleanup') } catch { }
          // End: clean up and re-show the animated model
          disassembleActiveRef.current = false
          dis.phase = 'idle'
          dis.t = 0
          // Restore detached meshes (if applicable) before cleanup.
          try {
            const root = piecesRootRef.current
            if (root) {
              // Only reparent those with restore info
              for (let i = root.children.length - 1; i >= 0; i -= 1) {
                const obj = root.children[i]
                const restore = obj?.userData?.__disassembleRestore
                if (!restore?.parent) continue
                try { root.remove(obj) } catch { }
                try { restore.parent.add(obj) } catch { }
                // Restore ORIGINAL local transform (relative to origParent), not
                // the last piecesRoot-space transform from the physics sim.
                try {
                  if (restore.localPos) obj.position.copy(restore.localPos)
                  if (restore.localQuat) obj.quaternion.copy(restore.localQuat)
                  if (restore.localScale) obj.scale.copy(restore.localScale)
                  obj.updateMatrix?.()
                } catch { }
                // Restore original materials (per mesh) if we cloned them for the disassembly
                try {
                  obj.traverse?.((n) => {
                    const m0 = n?.userData?.__disassembleRestoreMaterial
                    if (m0) {
                      try { n.material = m0 } catch { }
                      try { delete n.userData.__disassembleRestoreMaterial } catch { }
                    }
                  })
                } catch { }
                try { obj.visible = true } catch { }
                try { delete obj.userData.__disassembleRestore } catch { }
              }
            }
          } catch { }
          // Re-show skinned originals that were hidden for rigid-bake replacement.
          try {
            const hidden = dis.hiddenSkinned
            if (Array.isArray(hidden) && hidden.length) {
              for (let i = 0; i < hidden.length; i += 1) {
                const n = hidden[i]
                try { if (n) n.visible = true } catch { }
                try { if (n?.userData) delete n.userData.__disassembleRestoreVisibleOnly } catch { }
              }
              dis.hiddenSkinned = []
            }
          } catch { }
          dis.pieces = []
          clearDisassemblePieces()
          applyModelOpacity(1)
          // Full restoration after a reassemble so the character can move
          // and render correctly again.
          try {
            // Re-enable character shadow (disabled elsewhere during FX paths).
            setCharacterShadowEnabled(true)
          } catch { }
          try {
            // Force outlines visible: applyModelOpacity(1) should already do
            // this via the traverse, but an explicit pass guarantees it even
            // if the scene was mutated during the disassemble.
            scene?.traverse?.((obj) => {
              if (obj?.name && obj.name.endsWith?.('_outline')) {
                try { obj.visible = true } catch { }
              }
            })
          } catch { }
          // Re-sync the movement simulator so input resumes cleanly from the
          // character's current position (no jump from a stale cached pose).
          try {
            if (playerRef?.current) {
              simPosRef.current.copy(playerRef.current.position)
              simPrevPosRef.current.copy(playerRef.current.position)
              simYawRef.current = playerRef.current.rotation.y
              simPrevYawRef.current = playerRef.current.rotation.y
              simInitRef.current = true
              simAccRef.current = 0
            }
          } catch { }
        }
      }

      return
    }

    // Ensure the orb light only updates the shadow map when active
    try {
      if (orbLightRef.current && orbLightRef.current.shadow) {
        orbLightRef.current.shadow.autoUpdate = !!orbActiveRef.current
      }
    } catch { }

    // If orb is active, character must be fully hidden
    if (orbActiveRef.current) {
      applyModelOpacity(0)
    }
    // Crossfade in when finishing orb
    if (!orbActiveRef.current && showOrbRef.current) {
      // While the orb is visible, the human must stay hidden
      applyModelOpacity(0)
    } else if (!orbActiveRef.current && !showOrbRef.current && fadeInTRef.current < 1) {
      // Only begin the fade-in when the orb is no longer visible
      fadeInTRef.current = Math.min(1, fadeInTRef.current + dt / FADE_IN)
      applyModelOpacity(fadeInTRef.current)
      if (fadeInTRef.current >= 1) {
        if (typeof onOrbStateChange === 'function') onOrbStateChange(false)
        // Re-enable character shadow when returning to human form
        setCharacterShadowEnabled(true)
      }
    }

    // Move only while orb is active
    if (orbActiveRef.current) {
      // Mark that we came from orb mode to re-sync on exit
      simWasOrbRef.current = true
      const pos = playerRef.current.position
      const dir = tmpRef.current.orbDir.subVectors(orbTargetPosRef.current, pos)
      let dist = dir.length()
      let crossedIn = false
      if (fallFromAboveRef.current) {
        // De una sección, espera arriba mientras el iris tapa (lib/caidaHome.js).
        if (!caidaRetenida()) {
          if (sfxCaidaPendienteRef.current) {
            sfxCaidaPendienteRef.current = false
            playSfx('sparkleFall', { volume: 0.9 })
          }
          const fallSpeed = 16
          pos.y = pos.y - fallSpeed * (dtMoveRef.current || dt)
          // smooth XZ re-centering toward origin
          const k = 1 - Math.pow(0.001, (dtMoveRef.current || dt))
          pos.x = THREE.MathUtils.lerp(pos.x, 0, k)
          pos.z = THREE.MathUtils.lerp(pos.z, 0, k)
        }
      } else {
        // Subtle wobble: adds lateral oscillation - reuse vectors
        const steerDir = tmpRef.current.orbSteerDir.copy(dir)
        if (dist > 1e-6) {
          const tNow = state.clock.getElapsedTime()
          const progress = THREE.MathUtils.clamp(1 - dist / Math.max(1e-3, orbStartDistRef.current), 0, 1)
          const farFactor = THREE.MathUtils.smoothstep(dist, 0, PORTAL_STOP_DIST * 2.5)
          const amplitude = WOBBLE_BASE * 0.6 * Math.pow(1 - progress, 1.2) * farFactor

          const up = tmpRef.current.orbUp.set(Math.abs(dir.y) > 0.9 ? 1 : 0, Math.abs(dir.y) > 0.9 ? 0 : 1, 0)
          const side1 = tmpRef.current.orbSide1.crossVectors(dir, up).normalize()
          const side2 = tmpRef.current.orbSide2.crossVectors(dir, side1).normalize()

          const wobbleX = side1.x * Math.sin(tNow * WOBBLE_FREQ1 + wobblePhaseRef.current) * amplitude + side2.x * Math.cos(tNow * WOBBLE_FREQ2 + wobblePhase2Ref.current) * amplitude * 0.85
          const wobbleY = side1.y * Math.sin(tNow * WOBBLE_FREQ1 + wobblePhaseRef.current) * amplitude + side2.y * Math.cos(tNow * WOBBLE_FREQ2 + wobblePhase2Ref.current) * amplitude * 0.85
          const wobbleZ = side1.z * Math.sin(tNow * WOBBLE_FREQ1 + wobblePhaseRef.current) * amplitude + side2.z * Math.cos(tNow * WOBBLE_FREQ2 + wobblePhase2Ref.current) * amplitude * 0.85
          steerDir.x += wobbleX
          steerDir.y += wobbleY
          steerDir.z += wobbleZ
          steerDir.normalize()
        } else {
          steerDir.set(0, 0, 0)
        }
        const step = Math.min(dist, ORB_SPEED * (dtMoveRef.current || dt))
        pos.addScaledVector(steerDir, step)
        // Recalculate distance after moving for robust arrival criteria
        const distAfter = orbTargetPosRef.current.distanceTo(pos)
        // Detect threshold crossing (from >stop to <=stop) so we do not rely only on time/position
        crossedIn = lastDistRef.current > PORTAL_STOP_DIST && distAfter <= PORTAL_STOP_DIST
        lastDistRef.current = distAfter
        // Soft hysteresis on the proximity timer to avoid losing the splash due to wobble
        if (distAfter < ARRIVAL_NEAR_DIST) nearTimerRef.current += (dtMoveRef.current || dt)
        else nearTimerRef.current = Math.max(0, nearTimerRef.current - (dtMoveRef.current || dt) * 0.5)
        // Update dir so the rotation faces the oscillating direction
        dir.copy(steerDir)
        // Soft snap if extremely close to avoid infinite loop
        if (distAfter <= 0.02) {
          pos.copy(orbTargetPosRef.current)
        }
        // Override dist for the arrival check
        // Note: the arrival condition uses 'dist' below, we update it here
        // (will not affect the fall branch)
        // eslint-disable-next-line no-param-reassign
        // @ts-ignore
        dist = distAfter
      }
      // Progressive tint of orb material based on approach
      if (orbMatRef.current) {
        const distNow = orbTargetPosRef.current.distanceTo(pos)
        const k = THREE.MathUtils.clamp(1 - distNow / orbStartDistRef.current, 0, 1)

        const col = tmpRef.current.orbTempColor.copy(orbBaseColorRef.current).lerp(orbTargetColorRef.current, k)
        // Solo el brillo: el neón (applyNeonOrb) da las bandas; con 5–7 se quemaba a blanco.
        orbMatRef.current.emissive.copy(col)
        orbMatRef.current.emissiveIntensity = 1.2 + 0.5 * k
        if (orbLightRef.current) {
          orbLightRef.current.color.copy(col)
          // Pre-mounted light: ramp intensity only when active
          orbLightRef.current.intensity = 6 + 6 * k
          // covers more ground
          orbLightRef.current.distance = 12
          orbLightRef.current.decay = 1.6
          // update shadow only while active to avoid extra passes
          if (orbLightRef.current.shadow) {
            orbLightRef.current.shadow.autoUpdate = true
          }
        }
      }
      // spawn sparks in a wide cone/disk behind the orb
      const worldPos = tmpRef.current.orbWorldPos
      playerRef.current.getWorldPosition(worldPos)
      worldPos.y += ORB_HEIGHT // avoid allocating a new Vector3
      // Skip trail spawn when falling from sky and still high above ground —
      // otherwise sparks spawn at sky height and look like "particles raining down".
      // Below ~6 units we resume trail so the landing impact still has flair.
      const suppressTrail = fallFromAboveRef.current && (pos.y - FALL_STOP_Y) > 6
      const moveVec = tmpRef.current.orbMoveVec.subVectors(worldPos, lastPosRef.current)
      const speed = moveVec.length() / Math.max((dtMoveRef.current || dt), 1e-4)

      const forward = tmpRef.current.orbForward
      if (moveVec.lengthSq() > 1e-8) {
        forward.copy(moveVec).normalize()
      } else {
        forward.copy(dir).normalize()
      }
      const backDir = tmpRef.current.orbBackDir.copy(forward).multiplyScalar(-1)
      // Build an orthonormal basis (backDir, t1, t2)
      const upSparks = tmpRef.current.orbUp.set(Math.abs(backDir.y) > 0.9 ? 1 : 0, Math.abs(backDir.y) > 0.9 ? 0 : 1, 0)
      const t1 = tmpRef.current.orbT1.crossVectors(backDir, upSparks).normalize()
      const t2 = tmpRef.current.orbT2.crossVectors(backDir, t1).normalize()
      const diskRadius = 0.5
      const backOffset = 0.28
      const count = suppressTrail ? 0 : 8
      const kOverride = THREE.MathUtils.clamp(1 - orbTargetPosRef.current.distanceTo(pos) / orbStartDistRef.current, 0, 1)
      for (let i = 0; i < count; i++) {
        const r = diskRadius * Math.sqrt(Math.random())
        const a = Math.random() * Math.PI * 2
        const cosA = Math.cos(a)
        const sinA = Math.sin(a)

        const offX = t1.x * r * cosA + t2.x * r * sinA
        const offY = t1.y * r * cosA + t2.y * r * sinA
        const offZ = t1.z * r * cosA + t2.z * r * sinA
        // basePos = worldPos + backDir*backOffset + offset
        const bpX = worldPos.x + backDir.x * backOffset + offX
        const bpY = worldPos.y + backDir.y * backOffset + offY
        const bpZ = worldPos.z + backDir.z * backOffset + offZ
        // velocity mainly backwards with wide cone spread
        const spread = 1.6
        const velMag = Math.min(5, 0.22 * speed) + Math.random() * 0.6
        const spreadX = (Math.random() - 0.5) * spread
        const spreadY = (Math.random() - 0.5) * spread
        const velX = backDir.x * velMag + t1.x * spreadX + t2.x * spreadY
        const velY = backDir.y * velMag + t1.y * spreadX + t2.y * spreadY + Math.random() * 0.6
        const velZ = backDir.z * velMag + t1.z * spreadX + t2.z * spreadY
        // Only create new objects for sparks that persist (necessary)
        sparksRef.current.push({
          pos: new THREE.Vector3(bpX, bpY, bpZ),
          vel: new THREE.Vector3(velX, velY, velZ),
          life: 0.4 + Math.random() * 0.6,
          kOverride,
          t: 'trail'
        })
      }
      lastPosRef.current.copy(worldPos)
      // Smoothly face direction
      if (!fallFromAboveRef.current) {
        const targetAngle = Math.atan2(dir.x, dir.z)
        const smoothing = 1 - Math.pow(0.0001, dt)
        playerRef.current.rotation.y = lerpAngleWrapped(playerRef.current.rotation.y, targetAngle, smoothing)
      }
      // reached?
      const arrivedPortal = (!fallFromAboveRef.current && (dist <= PORTAL_STOP_DIST || nearTimerRef.current > 0.06 || crossedIn))
      const arrivedFall = (fallFromAboveRef.current && pos.y <= FALL_STOP_Y)
      if (arrivedPortal || arrivedFall) {
        if (hasExplodedRef.current) return
        hasExplodedRef.current = true
        // Defer explosion spawning across frames to avoid stutter
        const explodePos = explosionQueueRef.current.pos
        playerRef.current.getWorldPosition(explodePos)
        explodePos.add(new THREE.Vector3(0, ORB_HEIGHT, 0))
        // Assign queues
        explosionQueueRef.current.sphere = 200
        explosionQueueRef.current.ring = 100
        explosionQueueRef.current.splash = 120
        // Partial immediate burst to ensure visibility even if the Canvas pauses soon
        try {
          const immediateSphere = 140
          const immediateRing = 70
          const immediateSplash = 90

          for (let i = 0; i < immediateSphere; i++) {
            const u = Math.random() * 2 - 1
            const phi = Math.random() * Math.PI * 2
            const sqrt1u2 = Math.sqrt(1 - u * u)
            const dirExp = new THREE.Vector3(sqrt1u2 * Math.cos(phi), u, sqrt1u2 * Math.sin(phi))
            const speedExp = 8 + Math.random() * 14
            const velExp = dirExp.multiplyScalar(speedExp)
            if (sparksRef.current.length < MAX_SPARKS) sparksRef.current.push({ pos: explodePos.clone(), vel: velExp, life: 2.2 + Math.random() * 2.4, _life0: 2.2 })
          }
          explosionQueueRef.current.sphere = Math.max(0, explosionQueueRef.current.sphere - immediateSphere)

          for (let i = 0; i < immediateRing; i++) {
            const a = Math.random() * Math.PI * 2
            const dirRing = new THREE.Vector3(Math.cos(a), 0, Math.sin(a))
            const velRing = dirRing.multiplyScalar(12 + Math.random() * 10).add(new THREE.Vector3(0, (Math.random() - 0.5) * 2, 0))
            if (sparksRef.current.length < MAX_SPARKS) sparksRef.current.push({ pos: explodePos.clone(), vel: velRing, life: 2.0 + Math.random() * 2.0, _life0: 2.0 })
          }
          explosionQueueRef.current.ring = Math.max(0, explosionQueueRef.current.ring - immediateRing)

          const GROUND_Y = 0.0
          for (let i = 0; i < immediateSplash; i++) {
            const a = Math.random() * Math.PI * 2
            const r = Math.random() * 0.25
            const dirXZ = new THREE.Vector3(Math.cos(a), 0, Math.sin(a))
            const speedXZ = 8 + Math.random() * 10
            const velXZ = dirXZ.multiplyScalar(speedXZ)
            const p = explodePos.clone()
            p.y = GROUND_Y + 0.06
            p.x += Math.cos(a) * r
            p.z += Math.sin(a) * r
            const s = { pos: p, vel: velXZ, life: 2.2 + Math.random() * 2.8, _life0: 2.2, _grounded: true, _groundT: 0 }
            s.vel.x += (Math.random() - 0.5) * 2
            s.vel.z += (Math.random() - 0.5) * 2
            if (sparksRef.current.length < MAX_SPARKS) sparksRef.current.push(s)
          }
          explosionQueueRef.current.splash = Math.max(0, explosionQueueRef.current.splash - immediateSplash)
        } catch { }
        // Boost spark size/opacity briefly (stronger, single assignment)
        explosionBoostRef.current = 1.6
        // SFX: arrival (portal or floor with splash)
        playSfx('sparkleBom', { volume: 1.0 })
        // Radial push to nearby orbs (HOME, landing splash)
        try {
          if (typeof onPulse === 'function') {
            // Moderate push similar to the base pulse
            onPulse(explodePos.clone(), 6, 4)
          }
        } catch { }
        // Clear trailing sparks to avoid pile-up on ground
        try {
          const arr = sparksRef.current
          for (let i = arr.length - 1; i >= 0; i--) {
            if (arr[i] && arr[i].t === 'trail') arr.splice(i, 1)
          }
        } catch { }
        // Transform back: snap to ground level
        playerRef.current.position.y = 0
        fallFromAboveRef.current = false
        // hide orb, then start fade‑in to human
        showOrbRef.current = false
        fadeInTRef.current = 0
        if (typeof onReachedPortal === 'function') onReachedPortal(navigateToPortalId)
        // Explicit callback for HOME splash
        if (arrivedFall && typeof onHomeSplash === 'function') {
          try { onHomeSplash() } catch { }
        }
        // stop orb movement but keep orb visible while fading in
        orbActiveRef.current = false
        setOrbActive(false)
      }
      return // skip normal movement
    }
    // If we just exited orb mode, the simulator must snap to the real position,
    // otherwise the fixed-step render overwrites and moves back to the previous point.
    if (simWasOrbRef.current) {
      simWasOrbRef.current = false
      try {
        simInitRef.current = true
        simAccRef.current = 0
        simPosRef.current.copy(playerRef.current.position)
        simPrevPosRef.current.copy(playerRef.current.position)
        simYawRef.current = playerRef.current.rotation.y
        simPrevYawRef.current = playerRef.current.rotation.y
      } catch { }
    }

    // (animation-based footstep detection is done after input calculation)

    // Build input vector (camera-relative).
    // Mobile: ARCADE-style joystick (near-instant direction change).
    const joy = (typeof window !== 'undefined' && window.__joystick) ? window.__joystick : null
    const isCoarse = (() => {
      try { return typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(pointer: coarse)').matches } catch { return false }
    })()
    const joyMag = joy && joy.active ? Math.max(0, Math.min(1, joy.mag || Math.hypot(joy.x || 0, joy.y || 0))) : 0
    // Small deadzone for responsiveness
    const JOY_DEAD = 0.05
    // Sensitivity curve ( >1 = more gradual; <1 = more sensitive at the start )
    const JOY_SPEED_CURVE = 1.2
    // Only use joystick on touch/coarse-pointer devices (mobile/tablet)
    const hasJoy = isCoarse && joy && joy.active && (joyMag > JOY_DEAD)
    // Axes: joystick x right+, y down+ -> zInput uses -y (screen-up = forward)
    const joyX = hasJoy ? (joy.x || 0) : 0
    const joyZ = hasJoy ? (-(joy.y || 0)) : 0

    const xKey = (keyboard.left ? -1 : 0) + (keyboard.right ? 1 : 0)
    const zKey = (keyboard.forward ? 1 : 0) + (keyboard.backward ? -1 : 0)

    // Joystick: direct analog input for maximum responsiveness
    let xInputRaw = xKey
    let zInputRaw = zKey
    let inputMag = Math.min(1, Math.abs(xKey) + Math.abs(zKey))
    if (hasJoy) {
      const rawMag = Math.min(1, Math.hypot(joyX, joyZ))
      const dz = JOY_DEAD
      const norm = rawMag > dz ? ((rawMag - dz) / (1 - dz)) : 0
      if (norm > 0) {
        // Direct analog input - no smoothing for instant response
        // Use raw values directly (already normalized by joystick)
        xInputRaw = joyX
        zInputRaw = joyZ
        // Analog speed based on distance from center
        inputMag = Math.max(0, Math.min(1, Math.pow(norm, JOY_SPEED_CURVE)))
      } else {
        xInputRaw = 0
        zInputRaw = 0
        inputMag = 0
      }
    }

    // Camera basis (no smoothing) to avoid extra latency
    const cameraInteracting = (() => { try { return Boolean(window.__cameraInteracting) } catch { return false } })()
    const camForward = tmp.camForward
    const camRight = tmp.camRight
    if (hasJoy && cameraInteracting) {
      if (!joyBasisLockedRef.current) {
        joyBasisLockedRef.current = true
        camera.getWorldDirection(joyBasisForwardRef.current)
        joyBasisForwardRef.current.y = 0
        if (joyBasisForwardRef.current.lengthSq() > 0) joyBasisForwardRef.current.normalize()
        joyBasisRightRef.current.crossVectors(joyBasisForwardRef.current, tmp.up).normalize()
      }
      camForward.copy(joyBasisForwardRef.current)
      camRight.copy(joyBasisRightRef.current)
    } else {
      joyBasisLockedRef.current = false
      camera.getWorldDirection(camForward)
      camForward.y = 0
      if (camForward.lengthSq() > 0) camForward.normalize()
      camRight.crossVectors(camForward, tmp.up).normalize()
    }

    // Customizer abierto: congela la locomoción (sin early-return → idle y el
    // simulador siguen vivos; solo se anula el input para que no camine).
    if (customizeActiveRef.current) { xInputRaw = 0; zInputRaw = 0; inputMag = 0 }
    // El conteo de la partida (lib/conteoPartida.js): quieto hasta el ¡YA!.
    if (juego.conteo) { xInputRaw = 0; zInputRaw = 0; inputMag = 0 }
    // Los idles: acostado (o levantándose) no camina; lo que quisiera moverlo lo despierta.
    pasoIdles(dtRaw, inputMag > 0 || !!keyboard.action)
    if (idleRef.current.bloquea) { xInputRaw = 0; zInputRaw = 0; inputMag = 0 }
    // Caminata sola (lib/caminataAuto.js, la escena del trato de Argus): la
    // dirección del mundo pasa a la base de la cámara, como si fuera una tecla.
    const auto = pasoCaminata(simPosRef.current)
    if (auto) {
      xInputRaw = auto.x * camRight.x + auto.z * camRight.z
      zInputRaw = auto.x * camForward.x + auto.z * camForward.z
    }
    const giroAuto = auto ? auto.mirar : null

    // Desired move direction relative to direct camera
    const xInput = xInputRaw
    const zInput = zInputRaw
    const desiredDir = tmp.desiredDir
    desiredDir.set(0, 0, 0)
    desiredDir.addScaledVector(camForward, zInput)
    desiredDir.addScaledVector(camRight, xInput)
    const dirLen = Math.sqrt(desiredDir.x * desiredDir.x + desiredDir.z * desiredDir.z)
    const moveMag = Math.min(1, dirLen)
    if (dirLen > 1e-6) desiredDir.multiplyScalar(1 / dirLen) // unit direction
    const direction = desiredDir // unit
    // clear memory to avoid interfering with previous behaviors
    try {

      // @ts-ignore
      if (!playerRef.current._lastDir) playerRef.current._lastDir = new THREE.Vector3()
      // @ts-ignore
      playerRef.current._lastDir.copy(desiredDir)
    } catch { }

    const hasInput = moveMag > 0.02
    // Notify movement state change
    if (hadInputPrevRef.current !== hasInput) {
      hadInputPrevRef.current = hasInput
      try { if (typeof onMoveStateChange === 'function') onMoveStateChange(hasInput) } catch { }
    }
    // =========================
    // Deterministic movement + animation (fixed timestep + interpolation)
    // =========================
    try {
      if (!simInitRef.current) {
        simInitRef.current = true
        simPosRef.current.copy(playerRef.current.position)
        simPrevPosRef.current.copy(playerRef.current.position)
        simYawRef.current = playerRef.current.rotation.y
        simPrevYawRef.current = playerRef.current.rotation.y
      }
    } catch { }

    // Frozen inputs for this frame (applied to all substeps)
    const speedMultiplier = keyboard.shift ? 1.5 : 1.0
    // Apply adaptive multiplier when FPS is low
    // (calculated at the end of the previous frame based on average steps)
    const effectiveSpeed = SPEED * speedMultiplier * adaptiveSpeedMultRef.current
    // Analog joystick: speed proportional to magnitude
    const effectiveMoveSpeed = effectiveSpeed * Math.max(0, Math.min(1, moveMag))
    // TimeScale with limited range so the animation does not look unnatural
    // With SPEED = BASE_SPEED, this value will be ~1.0 under normal conditions
    const baseWalkScale = THREE.MathUtils.clamp((Math.max(1e-4, effectiveMoveSpeed) / BASE_SPEED) * WALK_TIMESCALE_MULT, WALK_SCALE_MIN, WALK_SCALE_MAX)
    const targetAngle = hasInput && direction.lengthSq() > 1e-8 ? Math.atan2(direction.x, direction.z) : simYawRef.current

    // Puntería con el mouse mientras cargas la patada: se lanza un rayo desde
    // la cámara al plano del suelo y el personaje encara ese punto. Si tocas una
    // tecla el cursor suelta el mando hasta que lo vuelvas a mover, así el último
    // control usado es el que manda. Las que ya venías apretando no cuentan: si
    // no, cargar caminando dejaría la puntería sin cursor.
    const a = aimRef.current
    const newKeys = hasInput && (xInput !== a.keyX || zInput !== a.keyZ)
    a.keyX = xInput
    a.keyZ = zInput
    let aimAngle = null
    if (kickRef.current.charging) {
      if (newKeys) a.active = false
      if (a.active) {
        const canvas = state.gl?.domElement
        const rect = canvas ? canvas.getBoundingClientRect() : null
        if (rect && rect.width > 0 && rect.height > 0) {
          aimTools.ndc.set(
            ((a.cx - rect.left) / rect.width) * 2 - 1,
            -((a.cy - rect.top) / rect.height) * 2 + 1,
          )
          aimTools.ray.setFromCamera(aimTools.ndc, state.camera)
          // Plano horizontal a la altura de los pies (constant = -y).
          aimTools.plane.constant = -simPosRef.current.y
          if (aimTools.ray.ray.intersectPlane(aimTools.plane, aimTools.point)) {
            const adx = aimTools.point.x - simPosRef.current.x
            const adz = aimTools.point.z - simPosRef.current.z
            // Zona muerta: con el cursor encima del personaje el ángulo se
            // vuelve ruido puro y la puntería tiembla.
            if (adx * adx + adz * adz > 0.09) aimAngle = Math.atan2(adx, adz)
          }
        }
      }
    }

    // Mira del láser: lleva el cursor al piso, topado entre el mínimo y el máximo.
    // Con el cursor sobre el horizonte el rayo no toca el piso, así que se usa su
    // dirección y la mira se queda en el tope. El giro se calcula desde la ESFERA y
    // no desde el cuerpo: la esfera va al lado y el brazo apunta de lado, y con la
    // cuenta desde el cuerpo el rayo caería junto a la mira.
    const laser = laserRef.current
    if (laser.phase === 'hold') {
      const la = laserAimRef.current
      const px = simPosRef.current.x
      const pz = simPosRef.current.z
      if (newKeys) a.active = false
      let toCursor = false
      la.alDron = false
      if (hasJoy && hasInput) {
        // Sin cursor apunta el joystick: hacia dónde lo empujas es la dirección y qué
        // tanto lo empujas es qué tan lejos cae. Al soltarlo la mira se queda ahí, para
        // poder disparar con el otro pulgar sin que se regrese.
        la.joy = true
        la.dist = LASER_MIN_DIST + (LASER_JOY_DIST - LASER_MIN_DIST) * inputMag
        la.tx = px + direction.x * la.dist
        la.tz = pz + direction.z * la.dist
      } else if (la.joy) {
        // La mira se queda donde la dejó el joystick.
      } else if (a.active) {
        const canvas = state.gl?.domElement
        const rect = canvas ? canvas.getBoundingClientRect() : null
        if (rect && rect.width > 0 && rect.height > 0) {
          aimTools.ndc.set(
            ((a.cx - rect.left) / rect.width) * 2 - 1,
            -((a.cy - rect.top) / rect.height) * 2 + 1,
          )
          aimTools.ray.setFromCamera(aimTools.ndc, state.camera)
          aimTools.plane.constant = -simPosRef.current.y
          const dir = aimTools.ray.ray.direction
          // con el cursor sobre el drone de M.A.D.R.E. la bola va hacia ella (y la para su escudo)
          la.alDron = rayoTocaDron(aimTools.ray.ray.origin, dir)
          let rx = dir.x * LASER_MAX_DIST * 2
          let rz = dir.z * LASER_MAX_DIST * 2
          if (dir.y < -1e-3 && aimTools.ray.ray.intersectPlane(aimTools.plane, aimTools.point)) {
            rx = aimTools.point.x - px
            rz = aimTools.point.z - pz
          }
          // Zona muerta: con el cursor encima del personaje la dirección es ruido.
          const d = Math.hypot(rx, rz)
          if (d > 0.3) {
            la.dist = THREE.MathUtils.clamp(d, LASER_MIN_DIST, LASER_MAX_DIST)
            la.tx = px + (rx / d) * la.dist
            la.tz = pz + (rz / d) * la.dist
            toCursor = true
          }
        }
      }
      if (!la.joy && !toCursor && (!a.active || la.fresh)) {
        // Sin cursor la mira va donde ve la palma: sale de la esfera, que anda un
        // metro por delante del cuerpo, para que de cerca no quede de lado. También al
        // arrancar con el cursor encima de Skulley, que no da dirección.
        const heading = simYawRef.current + LASER_ARM_YAW
        const ahead = la.fresh ? la.dist : la.dist - 1
        la.tx = (la.fresh ? px : la.ex) + Math.sin(heading) * ahead
        la.tz = (la.fresh ? pz : la.ez) + Math.cos(heading) * ahead
      }
      if (la.fresh) {
        la.x = la.tx
        la.z = la.tz
        la.ex = px
        la.ez = pz
        la.fresh = false
      } else {
        const follow = 1 - Math.exp(-20 * dtRaw)
        la.x += (la.tx - la.x) * follow
        la.z += (la.tz - la.z) * follow
      }
      la.y = simPosRef.current.y
      if (a.active || la.joy) aimAngle = Math.atan2(la.x - la.ex, la.z - la.ez) - LASER_ARM_YAW
    }

    // Cargando (patada o láser) el personaje queda plantado: solo puede girar.
    const planted = kickRef.current.charging || laser.phase === 'hold'
      || (laser.phase === 'recoil' && laser.t < laser.dur)

    // Simulation accumulator (classic fixed timestep)
    // - Keeps movement/animation stable at 60Hz
    // - Allows moderate catch-up when render runs at 45-55fps
    // - Avoids giant catch-up after extreme hitches (GC/tab out)
    const MAX_ACCUM = 12 * FIXED_DT // ~200ms max accumulation (was 6)
    const dtForAcc = Math.min(dtRaw, MAX_ACCUM)
    simAccRef.current = Math.min(simAccRef.current + dtForAcc, MAX_ACCUM)

    const idleAction = actions && idleName ? actions[idleName] : null
    const walkAction = actions && walkName ? actions[walkName] : null
    const runAction = actions ? actions[CLIP_CORRER] : null
    // Correr: con Shift y moviéndose (cargando la patada no hay locomoción).
    const quiereCorrer = !!runAction && !!keyboard.shift && hasInput && !planted
    if (runAction && walkAction && quiereCorrer !== corriendoPrevRef.current) {
      // Al cambiar entre walk y correr, el que entra arranca en el mismo paso que
      // lleva el otro: si no, la mezcla cruza una pierna adelante con la otra.
      try {
        const dW = walkAction.getClip().duration
        const dR = runAction.getClip().duration
        const fr = (x) => ((x % 1) + 1) % 1
        if (quiereCorrer && runWeightRef.current < 0.05) {
          runAction.time = fr(fr(walkAction.time / dW - FASE_PISA_WALK) + FASE_PISA_CORRER) * dR
        } else if (!quiereCorrer && runWeightRef.current > 0.95) {
          walkAction.time = fr(fr(runAction.time / dR - FASE_PISA_CORRER) + FASE_PISA_WALK) * dW
        }
      } catch { }
      corriendoPrevRef.current = quiereCorrer
    }

    let steps = 0
    let animAccum = 0 // accumulate time to update mixer once per frame
    const MAX_STEPS = 12 // was 6, allows recovering up to 200ms of lag on slow GPUs
    while (simAccRef.current >= FIXED_DT && steps < MAX_STEPS) {
      const stepDt = FIXED_DT

      // Save prev EXACTLY before the step (key for smooth interpolation)
      simPrevPosRef.current.copy(simPosRef.current)
      simPrevYawRef.current = simYawRef.current

      // Rotation with damp() frame-rate independent
      // Lambda ~20 = smooth turn, ~30 = more immediate, ~50+ = very snappy
      // Cargando la patada se APUNTA más despacio: es puntería, no volantazo.
      // Con el mouse se sube un poco el lambda porque el gesto ya es directo.
      if (!hasInput && aimAngle === null && giroAuto !== null) {
        // ya llegó: voltea despacio hacia quien le habla
        simYawRef.current = dampAngleWrapped(simYawRef.current, giroAuto, 7.0, stepDt)
      } else if (!hasInput && aimAngle === null && idleRef.current.giro != null && idleRef.current.fase !== 'nada') {
        // los idles: hacia la cámara, mientras entra el clip
        simYawRef.current = dampAngleWrapped(simYawRef.current, idleRef.current.giro, 5.0, stepDt)
      } else if (hasInput || aimAngle !== null) {
        const ROT_LAMBDA = planted ? (aimAngle !== null ? 22.0 : 14.0) : 50.0
        simYawRef.current = dampAngleWrapped(
          simYawRef.current,
          aimAngle !== null ? aimAngle : targetAngle - (laser.phase === 'hold' ? LASER_ARM_YAW : 0),
          ROT_LAMBDA,
          stepDt,
        )
      }

      if (hasInput) {
        // Cargando la patada el personaje queda CLAVADO: solo puede girar para
        // apuntar. Plantar los pies es lo que convierte la carga en puntería
        // (y evita el absurdo de cargar un patadón mientras corres).
        if (!planted) {
          // Desktop-style movement: no analog acceleration
          simPosRef.current.addScaledVector(direction, effectiveMoveSpeed * stepDt)
        }
        // Collider sólido de Argus (círculo en XZ, registrado por ZoidianNPC en
        // window.__argusCollider). Proyección al borde → el personaje RESBALA
        // por la circunferencia en vez de frenar en seco. Atravesarlo, jamás:
        // tocarlo dispara el empujón (ver 'argus-push-strike').
        const argusCol = (typeof window !== 'undefined') ? window.__argusCollider : null
        if (argusCol) {
          const dxc = simPosRef.current.x - argusCol.x
          const dzc = simPosRef.current.z - argusCol.z
          const d2c = dxc * dxc + dzc * dzc
          if (d2c < argusCol.r * argusCol.r) {
            const dc = Math.sqrt(d2c) || 1e-4
            simPosRef.current.x = argusCol.x + (dxc / dc) * argusCol.r
            simPosRef.current.z = argusCol.z + (dzc / dc) * argusCol.r
          }
        }
        // Copas, menhires y peñascos del bosque (BosquePintado): resbala por su orilla,
        // y el bosque es la orilla: se camina el claro, el camino y la plaza del glifo.
        sacarDeObstaculos(simPosRef.current, SKULLEY_RADIO_PISO)
        sacarAlClaro(simPosRef.current, SKULLEY_RADIO_PISO)
      }

      // Blend animation with substeps (stable) using damp() frame-rate independent
      if (idleAction && walkAction) {
        // Guard: ensure infinite loop
        if (idleAction.loop !== THREE.LoopRepeat) idleAction.setLoop(THREE.LoopRepeat, Infinity)
        if (walkAction.loop !== THREE.LoopRepeat) walkAction.setLoop(THREE.LoopRepeat, Infinity)
        idleAction.clampWhenFinished = false
        walkAction.clampWhenFinished = false
        idleAction.enabled = true
        walkAction.enabled = true

        // Target weight: 1 when there is input, 0 when idle
        // Cargando no hay locomoción → peso de walk a 0 (si no, el personaje
        // "camina en el sitio" mientras apunta).
        const targetWeight = (hasInput && !planted) ? Math.max(0, Math.min(1, moveMag)) : 0
        // damp() is frame-rate independent by design
        // BLEND_LAMBDA ~10 = smooth transition (~0.3s), ~15 = faster (~0.2s)
        walkWeightRef.current = THREE.MathUtils.damp(
          walkWeightRef.current,
          targetWeight,
          BLEND_LAMBDA,
          stepDt,
        )
        // Clamp to prevent out-of-range values from numerical errors
        walkWeightRef.current = THREE.MathUtils.clamp(walkWeightRef.current, 0, 1)

        const walkW = walkWeightRef.current
        const idleW = 1 - walkW
        // La locomoción (walkW) se reparte entre walk y correr
        runWeightRef.current = THREE.MathUtils.clamp(
          THREE.MathUtils.damp(runWeightRef.current, quiereCorrer ? 1 : 0, BLEND_LAMBDA, stepDt), 0, 1)
        const runW = runAction ? runWeightRef.current : 0
        // lo que pesen los idles (guitarra, dormir) se le quita a la locomoción
        const loco = 1 - idleRef.current.total
        walkAction.setEffectiveWeight(walkW * (1 - runW) * loco)
        if (runAction) {
          runAction.enabled = true
          runAction.setEffectiveWeight(walkW * runW * loco)
          runAction.setEffectiveTimeScale(RUN_TIMESCALE)
        }
        idleAction.setEffectiveWeight(idleW * loco)

        // Walk timeScale proportional to weight for smooth transition
        const animScale = THREE.MathUtils.lerp(1, baseWalkScale, walkW)
        walkAction.setEffectiveTimeScale(animScale)
        idleAction.setEffectiveTimeScale(IDLE_TIMESCALE)

        // Accumulate animation time instead of updating per substep
        animAccum += stepDt
      }

      simAccRef.current -= stepDt
      steps += 1
    }

    // Update mixer once per frame (not per substep)
    // This significantly reduces CPU cost when there are many substeps
    // Deshace el offset de la patada del frame anterior ANTES de que el mixer
    // escriba: si el mixer no corre este frame (animAccum 0), esto es lo único
    // que evita que el offset se acumule y congele la pierna en una pose rara.
    // Al revés de como se aplicaron: las manos van encima del láser y la patada.
    scene?.userData.apartaManos?.restaurar()
    applyLaserPoseRef.current?.restore?.()
    applyKickPoseRef.current?.restore?.()
    // el brazo de la pinza Cyborg (lib/giroPinza.js) también regresa a lo que dejó la animación
    scene?.userData.giroPinza?.restaurar()

    if (animAccum > 0 && mixer && !wallpaperEstado.quieto) {
      try {
        mixer.timeScale = 1
        mixer.update(animAccum)
        mixer.timeScale = 0
      } catch { }
    }

    // ── PATADA (rig procedural aditivo, DESPUÉS del mixer) ──
    // Va justo aquí a propósito: el mixer acaba de escribir el blend
    // idle/walk, así que estos offsets se suman ENCIMA y la patada convive
    // con la caminata (equivale a una máscara de capa: solo tocamos la pierna
    // derecha + un contrabalance). Como los dos clips animan los 152 huesos,
    // el mixer los reescribe cada frame y los offsets NUNCA acumulan.
    applyKickPoseRef.current?.apply?.(dtRaw)
    applyLaserPoseRef.current?.apply?.(dtRaw, pressed)
    // la pinza de la skin Cyborg gira de vez en cuando, con Skulley quieto; en el idle funky la vuelta aterriza en uno de
    // los tiempos en que la derecha truena los dedos (cuadros 20, 60, 100 y 140 de 160). Mueve el antebrazo y la mano
    // de verdad (así los siguen las mangas), antes de la tela y de apartar las manos
    scene?.userData.giroPinza?.paso(dtRaw, {
      activo: walkWeightRef.current < 0.05 && idleRef.current.total < 0.01 && !cine.activo,
      ritmo: idleAction && IDLE_DEL_JUEGO ? { t: idleAction.time, fase: 20 / 30, periodo: 40 / 30, escala: IDLE_TIMESCALE } : null,
    })
    // los tubos de la nuca de la Cyborg: la C entre el cuello y la nuca, con la pose ya puesta (lib/tubosCyborg.js)
    scene?.userData.tubosCyborg?.paso()
    pasoTela(dtRaw)

    // Calculate adaptive speed multiplier for the NEXT frame
    // If we consistently use many steps, it means FPS is low
    // and we compensate by increasing base speed so the character does not feel slow
    avgStepsRef.current = avgStepsRef.current * 0.92 + steps * 0.08 // EMA suavizado
    if (avgStepsRef.current > 4) {
      // Medium-low FPS (~45 or less), compensate with extra speed (up to 1.6x)
      const boost = Math.min(1.6, 1 + (avgStepsRef.current - 4) * 0.1)
      adaptiveSpeedMultRef.current = THREE.MathUtils.lerp(adaptiveSpeedMultRef.current, boost, 0.25)
    } else {
      // High FPS, return VERY gradually to normal speed (avoids sudden drops)
      adaptiveSpeedMultRef.current = THREE.MathUtils.lerp(adaptiveSpeedMultRef.current, 1.0, 0.04)
    }

    // Debug dev-only: expose metrics in overlay (GpuStats)
    try {
      if (import.meta.env && import.meta.env.DEV && typeof window !== 'undefined') {
        // @ts-ignore
        window.__playerDebug = {
          dtRaw,
          dtUsed: dtForAcc,
          steps,
          acc: simAccRef.current,
          alpha: THREE.MathUtils.clamp(simAccRef.current / FIXED_DT, 0, 1),
          hasInput,
          walkW: walkWeightRef.current,
          runW: runWeightRef.current,
          runT: actions?.[CLIP_CORRER]?.time,

          avgSteps: avgStepsRef.current,
          adaptiveSpeedMult: adaptiveSpeedMultRef.current,
        }
      }
    } catch { }

    // Render: canonical interpolation (as in games)
    // alpha = how far we have advanced from the last step toward the next one.
    const alpha = THREE.MathUtils.clamp(simAccRef.current / FIXED_DT, 0, 1)
    tmp.renderPos.lerpVectors(simPrevPosRef.current, simPosRef.current, alpha)
    playerRef.current.position.copy(tmp.renderPos)
    playerRef.current.rotation.y = lerpAngleWrapped(simPrevYawRef.current, simYawRef.current, alpha)

    // Post-sim adjustments (seam + footsteps) with final frame state
    if (idleAction && walkAction) {
      try {
        const d = Math.max(1e-3, walkDurationRef.current)
        const t = walkAction.time % d
        const eps = 1e-3
        if (t < eps) walkAction.time = eps
        else if (d - t < eps) walkAction.time = d - eps
      } catch { }

      // Footstep detection: only when there is input and walk weight is high
      try {
        const walkWeight = walkWeightRef.current
        const crossed = (a, b, p) => (a <= b ? (a < p && b >= p) : (a < p || b >= p))
        // Corriendo, los pasos salen del clip de correr (pisa en los cuadros 1 y 11 de 21)
        if (runAction && hasInput && walkWeight > 0.5 && runWeightRef.current > 0.5) {
          const dR = Math.max(1e-3, runAction.getClip().duration)
          const tNorm = (runAction.time % dR) / dR
          const hit = [0.01, 0.485].some((p) => crossed(prevRunNormRef.current, tNorm, p))
          if (hit && footCooldownSRef.current <= 0) {
            playFootstep(nextIsRightRef.current)
            nextIsRightRef.current = !nextIsRightRef.current
            footCooldownSRef.current = 0.1
          }
          prevRunNormRef.current = tNorm
          const d = Math.max(1e-3, walkDurationRef.current)
          prevWalkNormRef.current = ((walkAction?.time || 0) % d) / d
        } else if (hasInput && walkWeight > 0.5) {
          if (runAction) {
            const dR = Math.max(1e-3, runAction.getClip().duration)
            prevRunNormRef.current = (runAction.time % dR) / dR
          }
          const d = Math.max(1e-3, walkDurationRef.current)
          const t = (walkAction?.time || 0) % d
          const tNorm = t / d
          const prev = prevWalkNormRef.current
          const beats = CAMINAR_DEL_JUEGO?.pasos || [0.18, 0.68]
          const hit = beats.some((p) => crossed(prev, tNorm, p))
          if (hit && footCooldownSRef.current <= 0) {
            playFootstep(nextIsRightRef.current)
            nextIsRightRef.current = !nextIsRightRef.current
            footCooldownSRef.current = 0.12
          }
          prevWalkNormRef.current = tNorm
        } else {
          const d = Math.max(1e-3, walkDurationRef.current)
          const t = (walkAction?.time || 0) % d
          prevWalkNormRef.current = t / d
        }
      } catch { }
    }

    // Check proximity to each portal. Trigger enter callback within
    // a small threshold, and compute a proximity factor for scene tinting.
    let minDistance = Infinity
    const perPortal = {}
    const nowS = state.clock.getElapsedTime()
    let nearestId = null
    let nearestDist = Infinity
    portals.forEach((portal) => {
      const portalPos = tmp.portalPos
      portalPos.fromArray(portal.position)
      const distance = portalPos.distanceTo(playerRef.current.position)
      if (distance < minDistance) minDistance = distance
      if (distance < nearestDist) { nearestDist = distance; nearestId = portal.id }
      const wasInside = !!insideMapRef.current[portal.id]
      const isInside = distance < threshold
      const isOutside = distance > EXIT_THRESHOLD
      if (isOutside) insideMapRef.current[portal.id] = false
      // "enter" is no longer triggered automatically; we only mark inside for CTA and exit control
      if (!wasInside && isInside) {
        const blocked = cooldownRef.current.portalId === portal.id && nowS < cooldownRef.current.untilS
        if (!blocked) {
          insideMapRef.current[portal.id] = true
          // We do not invoke onPortalEnter here; the CTA button does
        }
      }
      // Near proximity for progressive color change of portal/particles
      const nearFactor = smoothstep(NEAR_OUTER, NEAR_INNER, distance)
      perPortal[portal.id] = THREE.MathUtils.clamp(nearFactor, 0, 1)
    })
    // (optional) persist distance if used in other UX; not required for movement
    if (onProximityChange && isFinite(minDistance)) {
      const factor = THREE.MathUtils.clamp(1 - minDistance / PROXIMITY_RADIUS, 0, 1)
      onProximityChange(factor)
    }
    if (onPortalsProximityChange) {
      onPortalsProximityChange(perPortal)
    }
    // Power charge: hold space to raise charge (0..1); release to fire
    try {
      const nearK = smoothstep(NEAR_OUTER, NEAR_INNER, minDistance) // 0 = far, 1 = very close
      const rate = (0.65 + 1.8 * nearK) // base + boost by proximity
      if (pressed) {
        chargeRef.current = Math.min(1, chargeRef.current + (dtMoveRef.current || dt) * rate)
      } else if (actionPrevRef.current && chargeRef.current > 0.02) {
        // Fire on release. Sin pose de láser (patada a medias, modo orbe) no hay palma
        // de donde salga la bola de fuego: queda la explosión alrededor de Skulley.
        const power = chargeRef.current
        if (laserRef.current.fire) {
          fireLaser(power)
        } else {
          sparkTintRef.current.on = false
          triggerManualExplosion(power)
        }
        chargeRef.current = 0
      }
      laserRef.current.fire = false
      const impactos = impactosRef.current
      if (impactos.length) {
        const ahora = performance.now() / 1000
        for (let i = impactos.length - 1; i >= 0; i -= 1) {
          const imp = impactos[i]
          if (ahora < imp.cuando) continue
          impactos.splice(i, 1)
          sparkTintRef.current.color.copy(imp.color)
          sparkTintRef.current.on = true
          triggerManualExplosion(imp.power, tmp.impact.set(imp.x, imp.y + 0.4, imp.z))
          if (imp.escudo) golpeEscudo(imp.x, imp.y + 0.4, imp.z, imp.power)
          playLaserBlast(imp.power)
          try { window.dispatchEvent(new CustomEvent('camera-temblor', { detail: { fuerza: 0.8 + 1.6 * imp.power } })) } catch { }
        }
        laserShotRef.current.pending = impactos.length > 0
      }
      // Real-time channel (non-React): for fluid UI on mobile without App re-render
      try { window.__powerFillLive = THREE.MathUtils.clamp(chargeRef.current, 0, 1) } catch { }
      if (typeof onActionCooldown === 'function') {
        // Reuse channel for UI: send (1 - charge) so the fill shows charge
        // IMPORTANT: throttle to avoid App re-rendering 60 times/sec (sluggish on mobile).
        const v = 1 - THREE.MathUtils.clamp(chargeRef.current, 0, 1)
        const now = state.clock.getElapsedTime()
        const lastV = lastChargeUiRef.current
        const lastT = lastChargeUiTsRef.current
        const minHz = 30 // 30Hz is enough for fluid feel
        const minDt = 1 / minHz
        const minStep = 0.015 // minimum change threshold
        if (lastV < 0 || Math.abs(v - lastV) >= minStep || (now - lastT) >= minDt) {
          lastChargeUiRef.current = v
          lastChargeUiTsRef.current = now
          onActionCooldown(v)
        }
      }
    } catch { }
    // Update edge detector for next frame
    actionPrevRef.current = pressed
    // Emit nearest portal to show CTA
    if (onNearPortalChange) {
      const showId = nearestDist < threshold ? nearestId : null
      onNearPortalChange(showId, nearestDist)
    }
  })

  // Trail as a luminous tube following the path (continuous trail)
  // Sparks trail (small residual sparks fading quickly)
  // Se monta con <ComponenteEstable>: va definido aquí adentro porque lee los refs de
  // Player, y como componente directo React lo destruía y lo volvía a crear en cada
  // render, o sea en cada tecla, recompilando su shader a media partida.
  const TrailSparks = () => {
    const geoRef = useRef()
    // Reduced particle capacity for performance
    const CAP = 1500
    const positionsRef = useRef(new Float32Array(CAP * 3))
    const uniformsRef = useRef({
      uBaseColor: { value: orbBaseColorRef.current.clone() },
      uTargetColor: { value: orbTargetColorRef.current.clone() },
      uMix: { value: 0 },
      uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
      uSize: { value: 0.28 },
      uOpacity: { value: 0.2 },
    })
    // Reuse temporary objects to avoid GC
    const sparkTmpRef = useRef({
      sceneCol: new THREE.Color(),
      baseCol: new THREE.Color(),
      dirExp: new THREE.Vector3(),
      dirRing: new THREE.Vector3(),
      dirXZ: new THREE.Vector3(),
      velUp: new THREE.Vector3(),
    })
    // Init geometry once with max capacity
    useEffect(() => {
      if (!geoRef.current) return
      const geo = geoRef.current
      if (!geo.getAttribute('position')) {
        geo.setAttribute('position', new THREE.BufferAttribute(positionsRef.current, 3))
      }
      geo.setDrawRange(0, 0)
    }, [])
    useFrame((state, delta) => {
      if (prewarm) return
      // Spawn queued explosion particles BEFORE the empty-array check,
      // otherwise queued particles would never be emitted when the array
      // starts empty (e.g. right after a departure splash wipe).
      const BATCH = 30
      if (explosionQueueRef.current.sphere > 0) {
        const n = Math.min(BATCH, explosionQueueRef.current.sphere)
        for (let i = 0; i < n; i++) {
          const u = Math.random() * 2 - 1
          const phi = Math.random() * Math.PI * 2
          const sqrt1u2 = Math.sqrt(1 - u * u)
          // Create objects only when needed for the array
          const speedExp = 8 + Math.random() * 14
          const vel = new THREE.Vector3(sqrt1u2 * Math.cos(phi) * speedExp, u * speedExp, sqrt1u2 * Math.sin(phi) * speedExp)
          if (sparksRef.current.length < MAX_SPARKS) sparksRef.current.push({ pos: explosionQueueRef.current.pos.clone(), vel, life: 2.2 + Math.random() * 2.4, _life0: 2.2 })
        }
        explosionQueueRef.current.sphere -= n
      }
      if (explosionQueueRef.current.ring > 0) {
        const n = Math.min(BATCH, explosionQueueRef.current.ring)
        for (let i = 0; i < n; i++) {
          const a = Math.random() * Math.PI * 2
          const speedRing = 12 + Math.random() * 10
          const vel = new THREE.Vector3(Math.cos(a) * speedRing, (Math.random() - 0.5) * 2, Math.sin(a) * speedRing)
          if (sparksRef.current.length < MAX_SPARKS) sparksRef.current.push({ pos: explosionQueueRef.current.pos.clone(), vel, life: 2.0 + Math.random() * 2.0, _life0: 2.0 })
        }
        explosionQueueRef.current.ring -= n
      }
      if (explosionQueueRef.current.splash > 0) {
        const n = Math.min(BATCH, explosionQueueRef.current.splash)
        const GROUND_Y = 0.0
        for (let i = 0; i < n; i++) {
          const a = Math.random() * Math.PI * 2
          const r = Math.random() * 0.25
          const speedXZ = 8 + Math.random() * 10
          const vel = new THREE.Vector3(Math.cos(a) * speedXZ + (Math.random() - 0.5) * 2, 0, Math.sin(a) * speedXZ + (Math.random() - 0.5) * 2)
          const pos = new THREE.Vector3(explosionQueueRef.current.pos.x + Math.cos(a) * r, GROUND_Y + 0.06, explosionQueueRef.current.pos.z + Math.sin(a) * r)
          if (sparksRef.current.length < MAX_SPARKS) sparksRef.current.push({ pos, vel, life: 2.2 + Math.random() * 2.8, _life0: 2.2, _grounded: true, _groundT: 0 })
        }
        explosionQueueRef.current.splash -= n
      }
      // Now check if there are any sparks to process (after queue processing)
      const arr = sparksRef.current
      if (!arr.length) {
        if (geoRef.current) {
          geoRef.current.setDrawRange(0, 0)
        }
        // reset uniforms
        uniformsRef.current.uMix.value = 0
        uniformsRef.current.uBaseColor.value.copy(orbBaseColorRef.current)
        uniformsRef.current.uTargetColor.value.copy(orbTargetColorRef.current)
        return
      }
      // physics parameters (compute ground at player's feet)
      const GRAVITY = 9.8 * 1.0
      const GROUND_Y = (playerRef.current ? playerRef.current.position.y : 0.0)
      const RESTITUTION = 0.38
      const FRICTION = 0.94
      // use smoothed dt from outer scope if available
      const dt = dtSmoothRef.current ?? Math.min(delta, 1 / 60)
      for (let i = arr.length - 1; i >= 0; i--) {
        const s = arr[i]
        // Las de la carga del láser las mueve LaserInhale: aquí solo se pintan.
        if (s.t === 'laserSpark') {
          if (s.life <= 0) arr.splice(i, 1)
          continue
        }
        // gravity
        s.vel.y -= GRAVITY * dt
        // integrate
        s.pos.addScaledVector(s.vel, dt)
        // ground collision (simple plane)
        if (s.pos.y <= GROUND_Y) {
          s.pos.y = GROUND_Y
          // bounce and then slide with friction
          s.vel.y = Math.abs(s.vel.y) * RESTITUTION
          s._grounded = true
          s._groundT = (s._groundT || 0) + dt
          s.vel.x *= FRICTION
          s.vel.z *= FRICTION
          // progressive death: after a few bounces/slides, start reducing life slower
          if (s._groundT > 1.2) s.life -= dt * 0.18
          // Las de la patada se apagan al tocar el piso: son chispas, no
          // brasas. Con el decay normal se acumulaban como nube en los pies.
          if (s.t === 'kickSpark') s.life -= dt * 1.6
        }
        // air drag
        if (!s._grounded) {
          s.vel.x *= 0.9985
          s.vel.z *= 0.9985
          s.life -= dt * 0.04
        } else {
          s.life -= dt * 0.03
        }
        if (s.life <= 0) arr.splice(i, 1)
      }
      // Hard cap to avoid runaway particle counts
      if (arr.length > MAX_SPARKS) {
        arr.splice(0, arr.length - MAX_SPARKS)
      }
      const len = Math.min(arr.length, CAP)
      const buf = positionsRef.current
      for (let i = 0; i < len; i++) {
        buf[i * 3 + 0] = arr[i].pos.x
        buf[i * 3 + 1] = arr[i].pos.y
        buf[i * 3 + 2] = arr[i].pos.z
      }
      if (geoRef.current) {
        const geo = geoRef.current
        if (!geo.getAttribute('position')) {
          geo.setAttribute('position', new THREE.BufferAttribute(positionsRef.current, 3))
        }
        geo.setDrawRange(0, len)
        const attr = geo.attributes?.position
        if (attr) attr.needsUpdate = true
      }
      // tint sparks to match current orb color progression (portal/scene aware)
      // Reuse temporary objects
      const tmp = sparkTmpRef.current
      const pos = playerRef.current?.position
      if (!pos) return
      const distNow = orbTargetPosRef.current.distanceTo(pos)
      const kDist = THREE.MathUtils.clamp(1 - distNow / Math.max(1e-3, orbStartDistRef.current), 0, 1)
      tmp.sceneCol.set(sceneColor || '#ffffff')
      tmp.baseCol.copy(orbBaseColorRef.current).lerp(tmp.sceneCol, 0.3)
      uniformsRef.current.uBaseColor.value.copy(tmp.baseCol)
      uniformsRef.current.uTargetColor.value.copy(orbTargetColorRef.current)
      uniformsRef.current.uMix.value = kDist
      const tint = sparkTintRef.current
      if (tint.on) {
        if (explosionBoostRef.current <= 0 && !tint.hold) {
          tint.on = false
        } else {
          uniformsRef.current.uBaseColor.value.copy(tint.color)
          uniformsRef.current.uTargetColor.value.copy(tint.color)
        }
      }
      // Apply explosion boost to size/opacity decay
      if (explosionBoostRef.current > 0) {
        // keep the boost visible ~1.2-1.6s
        explosionBoostRef.current = Math.max(0, explosionBoostRef.current - dt * 0.6)
      }
      const boost = explosionBoostRef.current
      // La patada presta su propio brillo: sin esto sus chispas heredarían la
      // opacidad base del trail (0.2) y la carga no se vería crecer.
      const kickBoost = kickSparkBoostRef.current || 0
      // Larger, brighter right after the explosion, then decay (keep a higher base)
      uniformsRef.current.uSize.value = 0.28 + 0.9 * boost + 0.5 * kickBoost
      // Explosion boost makes sparks clearly visible; base is subtle trail glow
      uniformsRef.current.uOpacity.value = 0.2 + 0.35 * boost + 0.5 * kickBoost
    })
    return (
      <points frustumCulled={false}>
        <bufferGeometry ref={geoRef} />
        <shaderMaterial
          transparent
          depthWrite={false}
          depthTest={true}
          blending={THREE.AdditiveBlending}
          uniforms={uniformsRef.current}
          vertexShader={`
            uniform float uPixelRatio;
            uniform float uSize;
            void main() {
              vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
              gl_Position = projectionMatrix * mvPosition;
              gl_PointSize = uSize * (180.0 / max(1.0, -mvPosition.z)) * uPixelRatio;
            }
          `}
          fragmentShader={`
            precision highp float;
            uniform vec3 uBaseColor;
            uniform vec3 uTargetColor;
            uniform float uMix;
            uniform float uOpacity;
            void main() {
              vec2 uv = gl_PointCoord * 2.0 - 1.0;
              float d = length(uv);
              if (d > 1.0) discard;
              float core = pow(1.0 - d, 5.0);
              float halo = pow(1.0 - d, 2.0) * 0.2;
              float alpha = clamp(core + halo, 0.0, 1.0) * uOpacity;
              vec3 col = mix(uBaseColor, uTargetColor, clamp(uMix, 0.0, 1.0)) * 0.6;
              gl_FragColor = vec4(col, alpha);
            }
          `}
        />
      </points>
    )
  }

  // Outline material (inverted hull). Se infla DESPUÉS de la piel, a lo largo de
  // la normal ya posada, y en el espacio de la vista lo justo para medir en
  // pantalla lo de `contornoPantalla.js` (antes era una cantidad fija del mundo:
  // de lejos se rompía y de cerca engordaba). `uContorno` lo pone cada cuadro el
  // useFrame de abajo con lo alto que se ve Skulley.
  const contornoUniform = useMemo(() => crearUniformContorno(), [])
  const outlineMaterial = useMemo(() => {
    const mat = new THREE.MeshBasicMaterial({
      color: 0x000000,
      side: THREE.BackSide,
      // depthWrite:false es intencional — el modelo tiene múltiples skinned
      // meshes (body exterior + esqueleto interno) y cada uno recibe outline;
      // si el outline escribiera depth, los outlines internos (costillas,
      // articulaciones) atraviesan el body exterior porque su material usa
      // transparencia (halftone/dots) y no bloquea. Que lo de atrás no lo traspase
      // lo resuelve el orden de pintado: ver el efecto que crea estos meshes.
      depthWrite: false,
      depthTest: true,
      fog: false,
      toneMapped: false,
    })
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uContorno = contornoUniform
      shader.vertexShader = shader.vertexShader.replace(
        '#include <common>',
        `#include <common>
        uniform float uContorno;`
      )
      // OJO: en MeshBasicMaterial `objectNormal` solo se declara con
      // USE_SKINNING. Este material se comparte, y compilar su variante
      // no-skinned (las piezas del despiece, el compileAsync del warm-up)
      // tronaba con "objectNormal: undeclared identifier" — ahí el atributo
      // crudo `normal` es la misma normal en object-space.
      shader.vertexShader = shader.vertexShader.replace('#include <project_vertex>', glslContorno())
    }
    return mat
  }, [contornoUniform])

  // Lo mismo, negro y sin profundidad, para marcar en el buffer de normales de la
  // tinta dónde cae el contorno: EdgeInk le quita ahí el bloom que se le sumó
  // encima (el brillo de la skin lo lavaba a verde, "se ve transparente"). Mismo
  // programa que el del color: no compila nada nuevo.
  const outlineMarcaMaterial = useMemo(() => {
    const mat = new THREE.MeshBasicMaterial({
      color: 0x000000,
      side: THREE.BackSide,
      depthWrite: false,
      depthTest: true,
      fog: false,
      toneMapped: false,
    })
    mat.onBeforeCompile = outlineMaterial.onBeforeCompile
    return mat
  }, [outlineMaterial])

  // Lo alto que mide Skulley de los pies a la punta del mohawk (medido con sus
  // vértices: 2.83–2.91 según la pose). El centro va a la mitad.
  const _contornoCentro = useMemo(() => new THREE.Vector3(), [])
  // el contorno de la esfera de la caída, con el estilo de la tinta (TINTA en contornoPantalla.js)
  const tintaOrbe = useMemo(() => crearUniformTinta(), [])
  useFrame(({ camera: cam, size, gl: renderer }) => {
    medirTinta(tintaOrbe, size, renderer.getPixelRatio())
    const p = playerRef.current
    if (!p) return
    p.getWorldPosition(_contornoCentro)
    _contornoCentro.y += ALTO_SKULLEY * 0.5
    medirContorno(contornoUniform, cam, size, renderer.getPixelRatio(), _contornoCentro, ALTO_SKULLEY, CASCO_PERSONAJES)
  })
  // su retrato en vivo cuando habla en un diálogo de cine (lib/retratoDialogo.js); la cara a 2.1 (CARA_Y)
  useEffect(() => registrarPersonaje('skulley', {
    get raiz() { return playerRef.current },
    alto: ALTO_SKULLEY,
    contornos: [contornoUniform],
    casco: CASCO_PERSONAJES,
    cabeza: (v) => { playerRef.current.getWorldPosition(v); v.y += 2.1; return v },
    centro: (v) => { playerRef.current.getWorldPosition(v); v.y += ALTO_SKULLEY * 0.5; return v },
    frente: (v) => playerRef.current.getWorldDirection(v),
  }), [contornoUniform, playerRef])

  // El mismo contorno, sin color y escribiendo profundidad.
  const outlineDepthMaterial = useMemo(() => {
    const mat = new THREE.MeshBasicMaterial({
      side: THREE.BackSide,
      colorWrite: false,
      depthWrite: true,
      depthTest: true,
      fog: false,
      toneMapped: false,
    })
    mat.onBeforeCompile = outlineMaterial.onBeforeCompile
    return mat
  }, [outlineMaterial])

  // Color del stroke según la skin: void usa BLANCO (la superficie es casi
  // negra), el resto negro. Escucha el evento de skinShaders y actualiza el
  // material singleton del outline (.color es uniform → no recompila).
  useEffect(() => {
    const apply = (rgb) => { try { outlineMaterial.color.setRGB(rgb[0], rgb[1], rgb[2]) } catch { } }
    apply(skinLineColor)
    const onColor = (e) => apply(e?.detail?.color || skinLineColor)
    window.addEventListener(SKIN_LINE_COLOR_EVENT, onColor)
    return () => window.removeEventListener(SKIN_LINE_COLOR_EVENT, onColor)
  }, [outlineMaterial])

  // ── Precalentado de los shaders del DESARME (anti-congelón del rayo) ──
  //
  // Las piezas del despiece son mallas sin piel con materiales nuevos (`createRigidMaterial`: un clon con el banding
  // y, con skin, su shader), y además entran sin piel al pase de normales de la tinta (MeshNormalMaterial) y a la
  // sombra de silueta (MeshBasic blanco), y llevan su casco (el contorno sin piel). Cada una de esas variantes es otro
  // programa. Medido el 2026-12-03 (build de producción, en un estado lento de la laptop): el primer rayo compilaba
  // 6–7 programas en el cuadro del golpe (~0.9 s esperando su link de los 2.1 s del cuadro), y el segundo uno más
  // (el de los lentes: al rearmarse, el material de la pieza se tiraba con su programa).
  //
  // Aquí se compilan todas en paralelo, contra un render target (la escena se dibuja en el buffer del composer y los
  // pases en los suyos) y cada una con las luces de lo que la dibuja: la escena entera para la pieza y su casco, el
  // grupo de Skulley para la tinta y la sombra (la llave de un programa lleva cuántas luces hay, aunque el material
  // no use luz). Por partes (compilarPorPartes), una muestra por material (la llave es la misma para todas las
  // piezas que lo comparten), y los materiales se quedan vivos: así el programa nunca se tira. Se repite si cambian
  // los props o la skin (solo lo que falte). Va después de entrar: antes los materiales no tienen sus defines finales.
  const r3fEscena = useThree((s) => s.scene)
  const despieceWarm = useRef({ hechos: new Set(), vivos: [], pases: false })
  useEffect(() => {
    if (prewarm || !scene || !outlineMaterial || !gl || !camera || !r3fEscena || typeof createRigidMaterial !== 'function') return undefined
    const est = despieceWarm.current
    let cancelado = false
    let corriendo = false
    let otraVez = false
    let modoVisto = null
    const rt = new THREE.WebGLRenderTarget(4, 4)
    const siguiente = () => new Promise((r) => requestAnimationFrame(() => r()))
    const fueCancelado = () => cancelado
    const correr = async () => {
      if (cancelado) return
      if (corriendo) { otraVez = true; return }
      corriendo = true
      try {
        const modo = getCurrentSkinMode() > 0 ? 's' : 'b'
        modoVisto = modo
        const enEscena = new THREE.Group()
        const enRaiz = new THREE.Group()
        let muestraGeo = null
        scene.traverse((o) => {
          if (!(o.isMesh || o.isSkinnedMesh) || !o.material || !o.geometry) return
          if (o.name && o.name.endsWith('_outline')) return
          if (o.userData?.__disassembleOwned) return
          if (!muestraGeo && o.isSkinnedMesh) muestraGeo = o.geometry
          // la geometría también entra a la llave (morphs, colores, más UVs): una muestra por cada combinación
          const g = o.geometry
          const firmaGeo = Object.keys(g.morphAttributes || {}).map((k) => k + g.morphAttributes[k].length).join(',')
            + '|' + ['color', 'uv1', 'uv2', 'uv3', 'tangent'].filter((k) => g.attributes[k]).join(',')
          const mats = [].concat(o.material)
          const llave = (m) => m.uuid + modo + firmaGeo
          if (!mats.some((m) => m?.isMaterial && !est.hechos.has(llave(m)))) return
          for (const m of mats) if (m?.isMaterial) est.hechos.add(llave(m))
          let rigido
          try { rigido = createRigidMaterial(o.material) } catch { return }
          const pieza = new THREE.Mesh(o.geometry, rigido)
          pieza.frustumCulled = false
          enEscena.add(pieza)
          // las que no tienen piel (la esfera de la mano) caen tal cual, con su material clonado (clonarPiezaSuelta)
          if (!o.isSkinnedMesh) {
            try { enEscena.add(new THREE.Mesh(o.geometry, Array.isArray(o.material) ? o.material.map((m) => clonarPiezaSuelta(m, o)) : clonarPiezaSuelta(o.material, o))) } catch { }
          }
        })
        if (!est.pases && muestraGeo) {
          est.pases = true
          // el casco de las piezas: su propio material con el mismo shader del contorno (con el compartido, si el
          // fundido de Skulley corría a la vez, el contorno se quedaba en opacity 0 toda la visita)
          const contorno = new THREE.MeshBasicMaterial({ color: 0x000000, side: THREE.BackSide, depthWrite: false, fog: false, toneMapped: false })
          contorno.onBeforeCompile = outlineMaterial.onBeforeCompile
          enEscena.add(new THREE.Mesh(muestraGeo, contorno))
          // la tinta (CharacterNormalPass) y la sombra de silueta (SilhouetteShadow), con sus mismos materiales
          enRaiz.add(new THREE.Mesh(muestraGeo, new THREE.MeshNormalMaterial()))
          enRaiz.add(new THREE.Mesh(muestraGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false })))
        }
        // las posiciones de reposo y la piel en arreglos planos (crudoDe), malla por malla
        const conPiel = []
        scene.traverse((o) => { if (o.isSkinnedMesh && o.geometry && !(o.name && o.name.endsWith('_outline'))) conPiel.push(o.geometry) })
        let desdeCrudo = performance.now()
        for (const g of conPiel) {
          if (cancelado) break
          try { crudoDe(g) } catch { }
          if (performance.now() - desdeCrudo > 8) { await siguiente(); desdeCrudo = performance.now() }
        }
        const raiz = playerRef?.current
        const tandas = [[enEscena, r3fEscena], [enRaiz, raiz]]
        for (const [grupo, escena] of tandas) {
          if (cancelado || !grupo.children.length || !escena) continue
          grupo.traverse((o) => { if (o.material) est.vivos.push(o.material) })
          try { await compilarPorPartes(gl, grupo, camera, rt, siguiente, fueCancelado, 8, escena) } catch { }
          if (cancelado) break
          try { await compileAsyncSafe(gl, grupo, camera, 10000, rt, escena) } catch { }
          // El primer dibujo de un programa todavía le pide a la GPU sus uniforms uno por uno (onFirstUse): ~120 ms
          // del cuadro del golpe con todo ya compilado. Se piden aquí; three los guarda en el programa.
          let desde = performance.now()
          for (const o of grupo.children) {
            if (cancelado) break
            for (const m of [].concat(o.material)) {
              let p = null
              try { p = gl.properties.get(m).currentProgram } catch { }
              if (!p || (typeof p.isReady === 'function' && !p.isReady())) continue
              try { p.getUniforms(); p.getAttributes() } catch { }
            }
            if (performance.now() - desde > 8) { await siguiente(); desde = performance.now() }
          }
        }
      } catch { }
      corriendo = false
      if (otraVez && !cancelado) { otraVez = false; correr() }
    }
    // Damos aire tras el ENTER para no competir con la entrada del personaje.
    const arranque = window.setTimeout(correr, 2500)
    const alCambiar = () => { window.setTimeout(correr, 600) }
    window.addEventListener(ACCESORIOS_EVENT, alCambiar)
    const vigilaSkin = window.setInterval(() => {
      if (modoVisto != null && (getCurrentSkinMode() > 0 ? 's' : 'b') !== modoVisto) correr()
    }, 3000)
    return () => {
      cancelado = true
      window.clearTimeout(arranque)
      window.clearInterval(vigilaSkin)
      window.removeEventListener(ACCESORIOS_EVENT, alCambiar)
      try { rt.dispose() } catch { }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prewarm, scene, outlineMaterial, createRigidMaterial, gl, camera, r3fEscena])

  // Black inverted-hull outline for the transformation orb (convex sphere, so
  // the hull works cleanly all around). Matched to the character thickness.
  // con el estilo de la tinta de los personajes (TINTA en contornoPantalla.js); se mide junto con el contorno de Skulley
  const orbOutlineMat = useMemo(() => makeHullTinta(tintaOrbe), [tintaOrbe])
  useEffect(() => () => { try { orbOutlineMat.dispose() } catch { } }, [orbOutlineMat])

  // Outline: add outline meshes directly as siblings of the originals
  // This avoids any manual sync - they inherit transformations automatically
  //
  // Orden de pintado (Oscar: el outline se fundía con los portales y las esferas):
  //   1. el mundo opaco; 2. el color del contorno; 3. el cuerpo, que lo tapa adentro
  //      de la silueta; 4. el contorno otra vez, solo en profundidad.
  // Sin depthWrite, antes el mundo le pintaba encima. El pase 4 va después del cuerpo
  // para que no se metan líneas gruesas entre las piezas, y protege el contorno de lo
  // transparente, que se pinta al final (las esferas, los brillos de los portales).
  const outlineAddedRef = useRef(false)
  const outlineMeshesRef = useRef([])
  useEffect(() => {
    if (!outlineEnabled || !scene || outlineAddedRef.current) return
    outlineAddedRef.current = true

    try {

      const skinnedMeshes = []
      scene.traverse((obj) => {
        if (obj.isSkinnedMesh && obj.geometry && obj.skeleton) {
          skinnedMeshes.push(obj)
        }
      })

      skinnedMeshes.forEach((original) => {
        // Create outline mesh that SHARES geometry and skeleton
        const outlineMesh = new THREE.SkinnedMesh(original.geometry, outlineMaterial)
        outlineMesh.name = `${original.name}_outline`
        outlineMesh.skeleton = original.skeleton
        outlineMesh.bindMatrix.copy(original.bindMatrix)
        outlineMesh.bindMatrixInverse.copy(original.bindMatrixInverse)

        outlineMesh.frustumCulled = false
        outlineMesh.castShadow = false
        outlineMesh.receiveShadow = false
        outlineMesh.renderOrder = 1
        outlineMesh.userData.marcaContorno = outlineMarcaMaterial
        original.renderOrder = 2
        // Su esfera envolvente se calcula una vez, con Skulley parado: acostado (la siesta, la cinemática del
        // final) el pelo quedaba fuera de ella y, si la esfera vieja caía fuera de la toma, three dejaba de
        // dibujar la pieza y solo se veía su contorno negro (Oscar, 2026-11-26: "el pelo negro"). Como el
        // contorno, nunca se recorta.
        original.frustumCulled = false

        const depthMesh = new THREE.SkinnedMesh(original.geometry, outlineDepthMaterial)
        depthMesh.name = `${original.name}_depth_outline`
        depthMesh.skeleton = original.skeleton
        depthMesh.bindMatrix.copy(original.bindMatrix)
        depthMesh.bindMatrixInverse.copy(original.bindMatrixInverse)
        depthMesh.frustumCulled = false
        depthMesh.castShadow = false
        depthMesh.receiveShadow = false
        depthMesh.renderOrder = 3
        depthMesh.userData.cuerpo = original
        if (original.userData?.accesorio) {
          outlineMesh.userData.accesorio = original.userData.accesorio
          depthMesh.userData.accesorio = original.userData.accesorio
        }
        if (original.userData?.deIdle) outlineMesh.userData.deIdle = depthMesh.userData.deIdle = true
        // los tubos de la columna y las hombreras de la Mecha se esconden acostados: su contorno con ellos (si no, en la
        // siesta quedaba el contorno solo, un tubo negro)
        if (original.userData?.escondeAcostado) outlineMesh.userData.escondeAcostado = depthMesh.userData.escondeAcostado = true
        // el pie se oculta con los tenis, y su contorno con él
        if (original.userData?.ocultaCon) {
          outlineMesh.userData.ocultaCon = original.userData.ocultaCon
          depthMesh.userData.ocultaCon = original.userData.ocultaCon
        }

        // Add as sibling of the original (inherits transformations automatically)
        if (original.parent) {
          original.parent.add(outlineMesh)
          original.parent.add(depthMesh)
          outlineMeshesRef.current.push(outlineMesh, depthMesh)
        }
      })
    } catch (e) {
      console.error('[Outline] Error:', e)
    }

    // CLEANUP: Remove outline meshes when scene changes or on unmount.
    // Do NOT dispose the shared outlineMaterial here — it's a useMemo singleton
    // that gets reused when the scene swaps (gold skin toggle). Disposing it would
    // make the re-created outlines invisible.
    return () => {
      try {
        const meshes = outlineMeshesRef.current
        meshes.forEach((m) => {
          if (m && m.parent) {
            m.parent.remove(m)
          }
          // Note: We don't dispose geometry (shared with original) or material
          // (shared outlineMaterial reused across scene swaps)
        })
        outlineMeshesRef.current = []
        outlineAddedRef.current = false
      } catch { }
    }
  }, [outlineEnabled, scene, outlineMaterial, outlineDepthMaterial, outlineMarcaMaterial])

  // Un cuerpo transparente (fundidos, modo orbe) se pinta después de este pase y sus
  // propios contornos lo taparían.
  useFrame(() => {
    for (const m of outlineMeshesRef.current) {
      const cuerpo = m.userData.cuerpo
      if (cuerpo) m.visible = cuerpo.visible && !cuerpo.material?.transparent
    }
  })

  // Hide/show outlines based on orb mode (no traverse, just iterate array)
  useEffect(() => {
    const meshes = outlineMeshesRef.current
    if (!meshes.length) return
    const shouldShow = !orbActive
    meshes.forEach((m) => { m.visible = shouldShow })
  }, [orbActive])

  // ═══════════════════════════════════════════════════════════════════
  // CLEANUP: Dispose all cloned materials, geometries, and GPU resources
  // on unmount.  The SkeletonUtils.clone() creates deep copies of the
  // scene and materials (line 102), and the outline/voxel effects create
  // additional GPU-side objects.  Without this, every section transition
  // that re-mounts Player leaks VRAM.
  // ═══════════════════════════════════════════════════════════════════
  useEffect(() => {
    return () => {
      // 1. Dispose all cloned materials and geometries from the scene clone
      try {
        if (scene) {
          scene.traverse((child) => {
            // Dispose geometries (cloned by SkeletonUtils.clone)
            if (child.geometry) {
              child.geometry.dispose()
            }
            // Dispose materials (cloned per-instance in lines 140-154)
            if (child.material) {
              const mats = Array.isArray(child.material) ? child.material : [child.material]
              mats.forEach((m) => {
                if (!m || !m.isMaterial) return
                // Dispose any associated textures
                try {
                  if (m.map) m.map.dispose()
                  if (m.normalMap) m.normalMap.dispose()
                  if (m.roughnessMap) m.roughnessMap.dispose()
                  if (m.metalnessMap) m.metalnessMap.dispose()
                  if (m.emissiveMap) m.emissiveMap.dispose()
                  if (m.aoMap) m.aoMap.dispose()
                } catch { }
                try { m.dispose() } catch { }
              })
            }
          })
        }
      } catch { }

      // 2. Dispose egg voxel instanced mesh resources
      try { eggVoxelGeo.dispose() } catch { }
      try { eggVoxelMat.dispose() } catch { }

      // 3. Dispose outline material
      try { outlineMaterial.dispose() } catch { }

      // 4. Clean up bubble fallback object
      try {
        const fb = bubbleFallbackObjRef.current
        if (fb && fb.parent) fb.parent.remove(fb)
      } catch { }

      // 4b. Clean up charge bar anchor object
      try {
        const cb = chargeBarAnchorObjRef.current
        if (cb && cb.parent) cb.parent.remove(cb)
      } catch { }

      // 5. Clear refs to help GC
      sparksRef.current = []
      eggVoxelPiecesRef.current = []
    }
  }, [scene, eggVoxelGeo, eggVoxelMat, outlineMaterial])

  return (
    <>
      <group ref={playerRef} position={[0, 0, 0]} visible={Boolean(visible && !prewarm)}>
        {/* Character model is always mounted; opacity is controlled via applyModelOpacity */}
        <group ref={modelRootRef} scale={1.5}>
          <primitive object={scene} />
          {/* Geometric outline is now part of the scene (siblings of the original meshes) */}
          {/* Rigid pieces for the easter egg (dynamically mounted) */}
          <group ref={piecesRootRef} />
        </group>
        {/* Para picarlo (viñetas): invisible, nunca se dibuja ni compila, y una
            cápsula es barata de raycastear (la malla con piel no). */}
        <mesh
          visible={false}
          position={[0, 1.35, 0]}
          onClick={clicSkulley}
          raycast={puedeHablar ? THREE.Mesh.prototype.raycast : () => null}
        >
          <capsuleGeometry args={[0.6, 1.5, 4, 8]} />
        </mesh>
        {/* Workaround: voxel shatter + rebuild (simulates disassembly) */}
        <instancedMesh
          ref={eggVoxelRef}
          args={[eggVoxelGeo, eggVoxelMat, EGG_VOXEL_MAX]}
          frustumCulled={false}
          renderOrder={50}
          position={[0, 0, 0]}
        />
        {/* Easter egg: lightning bolt that disassembles the character.
            Mounted as a child of playerRef so it follows world position.
            SIEMPRE montado (sin `key`) para que materiales + luz se compilen
            una vez al load y no provoquen recompilación de escena en el strike.
            `seed` re-rolea la geometría; `playing` dispara la animación. */}
        <LightningBolt
          top={LIGHTNING_TOP}
          bottom={LIGHTNING_BOTTOM}
          seed={boltSeed}
          playing={boltVisible}
          onDone={() => setBoltVisible(false)}
        />
        {/* La llama de la mano (todas las skins): aquí adentro para que el
            modo wallpaper la cuente con el cuerpo. */}
        <LlamaMano raiz={scene} disparoRef={laserShotRef} alumbraPiso />
        {/* El mohawk en llamas de la skin Inferno. */}
        <LlamaMano raiz={scene} fuente="pelo" />
        {/* Orb sphere + inner sparkles to convey "ser de luz" */}
        <group ref={orbGroupRef} position={[0, ORB_HEIGHT, 0]}>
          {/* Point light: always mounted to warm up the pipeline; intensity 0 when inactive */}
          {/* NOTE: this light is glow/accent; if it casts shadows, it produces a duplicate shadow */}
          <pointLight ref={orbLightRef} intensity={showOrbRef.current ? 6 : 0} distance={12} decay={1.6} />
          {/* Montada siempre y oculta: si solo se montaba al viajar, su material
              compilaba en el primer cuadro de la caída del Enter (~0.5 s
              congelado en una primera visita). Oculta, el warm-up la compila. */}
          <group visible={showOrbRef.current}>
            <mesh>
              <sphereGeometry args={[0.6, 24, 24]} />
              {/* El neón toon de las esferas del juego (mismos parámetros: mismo programa),
                  en el color del viaje; antes era una bola blanca quemada (Oscar: "bien feo"). */}
              <meshStandardMaterial ref={(m) => { orbMatRef.current = m; if (m) applyNeonOrb(m, { steps: 3, rimMul: 0.45, coreMul: 1.8, power: 1.4 }) }} color={'#000000'} emissive={new THREE.Color('#aee2ff')} emissiveIntensity={1.2} roughness={1} metalness={0} transparent opacity={1} />
              <mesh material={orbOutlineMat} raycast={() => null} renderOrder={-1}>
                <sphereGeometry args={[0.6, 24, 24]} />
              </mesh>
            </mesh>
          </group>
        </group>
      </group>
      <SpeechBubble3D
        anchorRef={bubbleAnchorRef}
        visible={prewarm ? false : bubble.visible}
        displayText={bubble.text}
        layoutText={bubble.fullText}
        theme={bubble.theme}
        // Camera-relative offset: x=right, y=up, z=toward camera
        // Pushed further right and higher so it does not overlap the character
        offset={[1.95, 1.20, 0]}
        evitar={VINETA_EVITA}
        color={COLOR_PERSONAJE.skulley}
      />
      {/* Barra de carga 3D sobre la cabeza: visibilidad la controla su propio
          useFrame vía chargeRef (0 = oculta), no montar en prewarm. */}
      {!prewarm && (
        <>
          <ChargeBar3D anchorRef={chargeBarAnchorObjRef} chargeRef={chargeRef} />
          {/* Barra de la PATADA — cian, encima de la del poder para que se
              distingan de un vistazo cuando ambas puedan estar activas. */}
          <ChargeBar3D
            anchorRef={chargeBarAnchorObjRef}
            chargeRef={kickChargeUiRef}
            colorNormal="#22d3ee"
            colorFull="#d8fbff"
            yOffset={0.17}
          />
          {/* Retícula de puntería en el piso: aparece al cargar y muestra el
              área real de golpe (mismo cono y mismo alcance que kickImpulse). */}
          <KickAimIndicator
            anchorRef={playerRef}
            chargeRef={kickChargeUiRef}
            yawRef={simYawRef}
            reachRef={kickReachUiRef}
          />
          {/* Trayectoria tipo billar: a dónde saldría cada esfera si soltaras
              ahora, dónde chocaría y hacia dónde saldría la otra. La simula
              HomeOrbs con su propia física (predictKick). */}
          <KickTrajectory
            anchorRef={playerRef}
            chargeRef={kickChargeUiRef}
            yawRef={simYawRef}
            reachRef={kickReachUiRef}
            predictRef={onPredictKickRef}
            strengthFor={kickStrengthFor}
            halfAngle={KICK_HALF_ANGLE}
          />
          {/* Mira del láser en el piso: la mueve el useFrame vía laserAimRef. */}
          <LaserTarget aimRef={laserAimRef} chargeRef={chargeRef} reachFor={pulseRadius} />
          {/* La explosión de la bola de fuego y su marca en el piso: siempre montadas. */}
          <LaserBeam shotRef={laserShotRef} />
          {/* Lo que la esfera absorbe del frente mientras carga. */}
          <LaserInhale
            aimRef={laserAimRef}
            chargeRef={chargeRef}
            poseRef={applyLaserPoseRef}
            sparksRef={sparksRef}
            boostRef={kickSparkBoostRef}
            tintRef={sparkTintRef}
          />
          {/* Líneas de movimiento del arco de la patada. Va en espacio MUNDO
              (fuera del grupo del personaje) porque muestrea la posición
              mundial del pie. */}
          <KickSwoosh activeRef={kickSwooshRef} bonesRef={kickBonesRef} originRef={playerRef} />
        </>
      )}
      {/* Los idles: sus clips se piden ya en la home (sin alargar la carga) */}
      {homeLanded && !prewarm && (
        <Suspense fallback={null}>
          <ClipsIdles alCargar={alCargarIdles} />
        </Suspense>
      )}
      {/* El fuego y la ceniza de la guitarra del solo y el puf de la mochila: montados siempre (en cero), mismos
          programas del humo del drone */}
      <HumoDron fuenteRef={fuegoGuitarraRef} config={FUEGO_GUITARRA} />
      <HumoDron fuenteRef={cenizaGuitarraRef} config={CENIZA_GUITARRA} />
      <HumoDron fuenteRef={humoMochilaRef} config={HUMO_MOCHILA} />
      {/* La cobijita de la siesta: montada siempre (bajo el piso hasta que la traen) para que el
          warm-up compile su material; va en el mundo, en el espacio del modelo de cuando se durmió. */}
      <CobijaSkulley gltf={cobijaGltf} playerRef={playerRef} />
      {/* World-space sparks trail (not parented to player) */}
      {/* Mount spark shader always (drawRange 0 when idle) to avoid first-use jank */}
      <ComponenteEstable render={TrailSparks} />
      {/* Las lenguas de fuego detrás de la esfera al viajar a un portal o caer. */}
      <EstelaEsfera orbeRef={orbGroupRef} activaRef={orbActiveRef} colorRef={orbMatRef} apagada={prewarm} />
      {/* El tubo 3D que sigue a la esfera y sus chispas (fx/EsferaViaje.jsx). */}
      <EstelaTubo orbeRef={orbGroupRef} mostrarRef={showOrbRef} colorRef={orbMatRef} apagada={prewarm} />
    </>
  )
}

// Preload the model for faster subsequent loading (with KTX2 support)
useGLTF.preload(`${import.meta.env.BASE_URL}character.glb`, true, true, extendGLTFLoaderKTX2)