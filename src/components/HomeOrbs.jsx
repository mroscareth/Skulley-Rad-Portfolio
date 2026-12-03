import React, { useMemo, useRef, forwardRef, useImperativeHandle, useEffect } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import scoreStore from '../lib/scoreStore'
import { recordCapture, gameElapsedMs, gameSchedule } from '../lib/gameSession.js'
import {
  PUNTOS, tamanoDe, BANDERA, DORADA, FIEBRE, OLEADA, juego, enFiebre, portalEnLlamas,
  avanzarJuego, capturar, ponerCalendario, armarCalendario, avisoJuego,
} from '../lib/juegoEsferas.js'
import {
  playSubeRacha, playRompeRacha, playFiebre, playDoradaAparece, playDoradaAtrapada,
  playDoradaEscapa, playDoradaNo, playCarambola, playDoblete, playFuegoPortal, playOleada,
} from '../lib/juegoSonidos.js'
import { makeHullTinta } from '../lib/makeHullOutline'
import { crearUniformTinta, medirTinta } from '../lib/contornoPantalla.js'
import { applyToonBanding } from '../lib/toonBanding'
import { applyNeonOrb } from '../lib/applyNeonOrb'
import AntimatterOrbAura from './AntimatterOrbAura'
import RuneBurstParticles from './fx/RuneBurstParticles.jsx'
import DomeShield from './fx/DomeShield.jsx'
import PortalBurst from './fx/PortalBurst.jsx'
import { playSfx } from '../lib/sfx.js'
import { playOrbBounce, playOrbDrop, playOrbGrab, playOrbHit, playOrbPortal, ubicarSonido } from '../lib/homeSounds.js'
import { claroBounce } from '../lib/obstaculosHome.js'
import { cine } from '../lib/cinematicaOfrenda.js'
import { ORB_PHYS, kickContact, simulateOrbPath, resolveOrbHit, sweptContactT, orbsApartInHeight, domeBounce, obstaculoBounce } from '../lib/orbPhysics.js'

// Qué tan rápido tiene que pegar una esfera en el domo para que se vea el escudo:
// recargada en la pared (Skulley empujándola) no lo enciende a cada cuadro.
const DOME_HIT_MIN = 0.6
const DOME_HIT_GAP = 0.12
// Donde el relámpago pega en el piso estalla como los portales, en el azul
// eléctrico del halo del rayo (LightningBolt).
const BOLT_BURST_COLOR = '#9fdcff'

/**
 * HomeOrbs — OPTIMIZED
 * Glowing spheres with simple physics (gravity, floor bounce, and push on player collision).
 * 
 * Optimizations applied:
 * 1. Object Pooling — Pre-create Vector3/Color and recycle them (avoid GC spikes)
 * 2. Ring Buffer — Circular indices for particles (avoid splice O(n))
 * 3. Native 3D Sprite — Replace drei Html for popups (less DOM overhead)
 * 4. Pre-allocated arrays — Pre-sized buffers
 */

// ============= GLOBAL CONSTANTS =============
// Particle caps — overridden per instance via isMobile prop
const PART_CAP_DESKTOP = 1200
const PART_CAP_MOBILE = 300
const POPUP_CAP = 8   // Max simultaneous popups
const PARTICLES_PER_EXPLOSION_DESKTOP = 24
const PARTICLES_PER_EXPLOSION_MOBILE = 8

// Color de la esfera PURIFICADA — la antimatter después de ser entregada a
// section6. Persiste eternamente con este color para seguir invocando rayos.
// Púrpura arcano, distinto del magenta (#e600ff) de quests y del rojo
// (#ff2200) original de antimatter.
const PURIFIED_COLOR = '#a855f7'
const ORB_LIGHT_INTENSITY = 2.8

// Las luces de las esferas viven fuera de HomeOrbs, montadas desde el warm-up
// y para siempre. three recompila todos los materiales iluminados cada vez que
// cambia cuántas luces hay en la escena: con la luz dentro de cada esfera eso
// pasaba al salir del home (HomeOrbs se desmonta), en cada parpadeo de una
// esfera que reaparece y al arrancar el juego. Medido el 2026-11-10: 1.1 s
// congelado a media transición a WORK en una primera visita. HomeOrbs las
// mueve y las apaga con la intensidad; sin HomeOrbs se quedan en 0.
export function OrbLightRig({ count, rigRef }) {
  return (
    <group ref={rigRef}>
      {Array.from({ length: count }, (_, i) => (
        <pointLight key={i} intensity={0} distance={6} decay={1.6} />
      ))}
    </group>
  )
}

// Ventana "user-active" sobre la cursed: cuando el user la arrastra o la
// empuja con su cuerpo, este timestamp se refresca. Mientras estemos dentro
// de esta ventana, CUALQUIER contacto cursed→otra orb taint a la otra.
// Después de la ventana, los toques son "puramente autónomos" (movimiento
// natural sin intervención reciente) y no taintean.
const CURSED_USER_ACTIVE_WINDOW_S = 5.0

// A partir de qué velocidad de impacto suenan: abajo son los toquecitos de cuando ya
// se van asentando, y sonarían todo el tiempo.
const SUENA_CHOQUE = 0.8
const SUENA_REBOTE = 1.3
const _derechaCamara = new THREE.Vector3()

// Ventana de "tainted by cursed": cuánto persiste la marca sobre una orb
// después de que la cursed la tocó. Si entra a un portal durante este
// tiempo → cheat penalty. Después se olvida.
const TAINT_WINDOW_S = 4.0

// ── Juego de esferas (reglas en lib/juegoEsferas.js) ──
// Cada esfera recuerda quién la movió por última vez en `_toque`
// ({ tipo, kick, at } con at = reloj de la escena): 'patada' (el pie de Skulley;
// `kick` es el Set de golpes de esa patada, uno por patada), 'carambola' (la
// golpeó otra que venía de una patada, con el mismo `kick`), 'empuje' (el cuerpo
// o la bola de fuego). Al entrar a un portal, si la movió una carambola hace
// menos de TOQUE_S, vale doble; dos capturas de la misma patada son doblete.
const TOQUE_S = 8
// Velocidad de choque mínima para que cuente como carambola: un roce de dos
// esferas casi quietas no es una jugada.
const CARAMBOLA_CHOQUE = 1.2
// La dorada solo entra si el jugador la tocó hace poco; si llega sola al
// portal, el portal la escupe.
const DORADA_TOQUE_S = 2.5
// Cada cuánto el portal en llamas escupe un "×2" encima.
const FUEGO_POPUP_S = 1.3

// ===== THUNDER EASTER EGG (comer cursed orb → invocar rayo) =====
// Cooldown desde el CAST (no desde comer): mientras corre, el cursed orb
// permanece oculto y reaparece al expirar. Persistente en localStorage para
// que un refresh no resetee el abuso-guard.
const THUNDER_COOLDOWN_MS = 5 * 60 * 1000
const THUNDER_CD_KEY = 'skulley_thunder_cd_until'
// Guard anti-doble-disparo: el mismo click que confirma "Sí" no debe castear.
const THUNDER_ARM_GUARD_MS = 320

// ============= OBJECT POOL =============
// Pre-create reusable objects to avoid runtime allocations
const _tempVec3 = new THREE.Vector3()
const _tempVec3_2 = new THREE.Vector3()
const _tempColor = new THREE.Color()
const GROUND_Y = 0.0


// Pre-allocated particle pool (Ring Buffer)
function createParticlePool(capacity) {
  const pool = {
    positions: new Float32Array(capacity * 3),
    velocities: new Float32Array(capacity * 3),
    colors: new Float32Array(capacity * 3),
    lifetimes: new Float32Array(capacity),
    head: 0,      // Index for next particle write
    count: 0,     // Active count
    capacity,
  }
  return pool
}

// Pre-allocated popup pool
function createPopupPool(capacity) {
  const pool = []
  for (let i = 0; i < capacity; i++) {
    pool.push({
      active: false,
      x: 0, y: 0, z: 0,
      text: '',
      color: '#ffffff',
      ttl: 0,
      vida: 1.2,
      escala: 1,
      opacity: 1,
    })
  }
  return pool
}

// ============= MAIN COMPONENT =============
function HomeOrbsImpl({ playerRef, lightRigRef, active = true, sinRayo = false, num = 10, portals = [], portalRadius = 2, onCheatCapture, onBlockedDragAttempt, onOfferingDelivered, section6Unlocked = false, dragEnabled = true, gameActive = false, isMobile = false }, ref) {
  // Resolve mobile-aware caps once
  const PART_CAP = isMobile ? PART_CAP_MOBILE : PART_CAP_DESKTOP
  const PARTICLES_PER_EXPLOSION = isMobile ? PARTICLES_PER_EXPLOSION_MOBILE : PARTICLES_PER_EXPLOSION_DESKTOP
  const groupRef = useRef(null)
  const orbsRef = useRef([])
  const orbGroupsRef = useRef([]) // Three.js group refs for imperative visual updates
  const orbAurasRef = useRef([]) // Refs al AntimatterOrbAura por orb — setVisible/setRadius/setColor
  const prevPlayerPosRef = useRef(new THREE.Vector3())
  const playerVelRef = useRef(new THREE.Vector3())

  // Access renderer for shader precompilation
  const gl = useThree((state) => state.gl)
  const scene = useThree((state) => state.scene)
  const camera = useThree((state) => state.camera)

  // Particle system with Ring Buffer (pre-allocated)
  const particlePoolRef = useRef(null)
  const partGeoRef = useRef()

  // Popup system (pre-allocated pool)
  const popupPoolRef = useRef(null)
  const popupMeshesRef = useRef([])

  // Refs for materials needing precompilation
  const particleMaterialRef = useRef(null)
  const spriteMaterialsRef = useRef([])

  // Refs for imperative popup updates (avoids React re-renders)
  const popupSpritesRef = useRef([])
  const popupMaterialsRef = useRef([])

  // Drag state (for cheat easter egg)
  const dragStateRef = useRef({ active: false, sphereIdx: -1 })
  const dragNDCRef = useRef(new THREE.Vector2())
  const _dragRaycaster = useMemo(() => new THREE.Raycaster(), [])
  const _dragPlane = useMemo(() => new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), [])
  const _dragTarget = useMemo(() => new THREE.Vector3(), [])

  // Throw physics: ring buffer of recent drag positions for velocity calculation
  const DRAG_HISTORY_SIZE = 6
  const dragHistoryRef = useRef([]) // Array of { x, z, t } samples

  // ===== Thunder easter egg state (refs → sin re-renders) =====
  const thunderArmedRef = useRef(false)     // esperando el click de cast
  const thunderEatenRef = useRef(false)     // orb comido, oculto hasta castear
  const thunderCdUntilRef = useRef(0)       // Date.now() ms fin del cooldown
  // Espejo de gameActive siempre fresco (evita closures stale en castThunder /
  // listeners). En MODO LIBRE (!gameActive) la esfera corrupta no tiene cooldown
  // → reaparece de inmediato para reintentar el unlock de Oil rápido.
  const gameActiveRef = useRef(gameActive)
  gameActiveRef.current = gameActive
  const thunderArmedAtRef = useRef(0)       // performance.now() al armar (guard)
  const pendingEatIdxRef = useRef(-1)       // idx del orb ofrecido para comer
  const reticleRef = useRef(null)           // grupo 3D del target en el piso
  const reticleNDCRef = useRef(new THREE.Vector2())
  const runeBurstRef = useRef(null)         // trigger imperativo de runas
  const shieldRef = useRef(null)            // escudo del domo: se enciende donde pegan
  const portalBurstRef = useRef(null)       // estallido toon al entrar a un portal
  // Juego de esferas: si ya se puso el calendario de la partida, cuándo salió el
  // último "×2" del portal en llamas y cuántas capturas lleva cada patada.
  const calendarioPuestoRef = useRef(false)
  const ultimoFuegoPopupRef = useRef(0)
  const capturasPorPatadaRef = useRef(new WeakMap())
  const _groundPlane = useMemo(() => new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), [])

  // Circular texture for particles
  const circleTexRef = useRef(null)

  // Pre-rendered popup textures (cache)
  const popupTexturesRef = useRef(new Map())

  // Initialize pools once
  useMemo(() => {
    particlePoolRef.current = createParticlePool(PART_CAP)
    popupPoolRef.current = createPopupPool(POPUP_CAP)
  }, [])

  // Flag for prewarm
  const prewarmDoneRef = useRef(false)

  // Pre-create textures immediately on mount (before first render)
  // Avoids lag from creating textures on first explosion
  useEffect(() => {
    // Use requestIdleCallback to avoid blocking the main thread
    const doPrewarmTextures = () => {
      // Pre-create circular texture
      ensureCircleTexture()

      // Pre-create all possible popup textures
      const popupValues = ['+100', '-100', '+30', '-30', '+5', '-5']
      const popupColors = ['#f5ff00', '#ef4444']
      for (const val of popupValues) {
        for (const col of popupColors) {
          getPopupTexture(val, col)
        }
      }
    }

    // requestIdleCallback with setTimeout fallback
    if ('requestIdleCallback' in window) {
      requestIdleCallback(doPrewarmTextures, { timeout: 100 })
    } else {
      setTimeout(doPrewarmTextures, 0)
    }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const ensureCircleTexture = () => {
    if (circleTexRef.current) return circleTexRef.current
    const size = 64
    const canvas = document.createElement('canvas')
    canvas.width = size; canvas.height = size
    const ctx = canvas.getContext('2d')
    const grd = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
    grd.addColorStop(0, 'rgba(255,255,255,1)')
    grd.addColorStop(0.6, 'rgba(255,255,255,0.6)')
    grd.addColorStop(1, 'rgba(255,255,255,0)')
    ctx.fillStyle = grd
    ctx.fillRect(0, 0, size, size)
    const tex = new THREE.CanvasTexture(canvas)
    tex.needsUpdate = true
    tex.minFilter = THREE.LinearFilter
    tex.magFilter = THREE.LinearFilter
    circleTexRef.current = tex
    return tex
  }

  // Create popup texture with canvas (cached by text+color)
  const getPopupTexture = (text, color) => {
    const key = `${text}_${color}`
    if (popupTexturesRef.current.has(key)) {
      return popupTexturesRef.current.get(key)
    }

    const canvas = document.createElement('canvas')
    const size = 256
    canvas.width = size
    canvas.height = size / 2
    const ctx = canvas.getContext('2d')

    // Clear
    ctx.clearRect(0, 0, canvas.width, canvas.height)

    // Glow effect
    ctx.shadowColor = color
    ctx.shadowBlur = 20
    ctx.shadowOffsetX = 0
    ctx.shadowOffsetY = 0

    // Text: 72 px, o menos si no cabe ("¡CARAMBOLA!" no cabe a 72 en 256).
    ctx.font = 'bold 72px Arial, sans-serif'
    const ancho = ctx.measureText(text).width
    if (ancho > size - 36) ctx.font = `bold ${Math.floor(72 * (size - 36) / ancho)}px Arial, sans-serif`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillStyle = color

    // Draw multiple times for stronger glow
    for (let i = 0; i < 3; i++) {
      ctx.fillText(text, canvas.width / 2, canvas.height / 2)
    }

    const tex = new THREE.CanvasTexture(canvas)
    tex.needsUpdate = true
    tex.minFilter = THREE.LinearFilter
    tex.magFilter = THREE.LinearFilter

    // Limit cache to 20 textures
    if (popupTexturesRef.current.size > 20) {
      const firstKey = popupTexturesRef.current.keys().next().value
      const oldTex = popupTexturesRef.current.get(firstKey)
      oldTex.dispose()
      popupTexturesRef.current.delete(firstKey)
    }

    popupTexturesRef.current.set(key, tex)
    return tex
  }

  // ============= PREWARM — Avoids lag on first explosion =============
  // Pre-creates all textures, uploads buffers to GPU, and compiles shaders before first use
  const prewarm = () => {
    if (prewarmDoneRef.current) return
    prewarmDoneRef.current = true

    // 1. Pre-create circular particle texture
    ensureCircleTexture()

    // 2. Pre-create all possible popup textures
    const popupValues = ['+100', '-100', '+30', '-30', '+5', '-5']
    const popupColors = ['#f5ff00', '#ef4444']
    for (const val of popupValues) {
      for (const col of popupColors) {
        getPopupTexture(val, col)
      }
    }

    // 3. Generate dummy particles off-screen to warm up code
    // This runs addParticles so JIT compiles the code before real use
    addParticles(0, -1000, 0, '#ffffff', 10)

    // 4. Briefly activate dummy popup to warm up sprite system
    const popupPool = popupPoolRef.current
    if (popupPool && popupPool.length > 0) {
      const dummyPopup = popupPool[0]
      dummyPopup.active = true
      dummyPopup.x = 0
      dummyPopup.y = -1000 // Off-screen
      dummyPopup.z = 0
      dummyPopup.text = '+100'
      dummyPopup.color = '#f5ff00'
      dummyPopup.ttl = 0.01 // Dies almost immediately
      dummyPopup.opacity = 0 // Invisible
    }

    // 4. Precompile material shaders
    // Forces Three.js to compile WebGL programs before first real use
    try {
      if (gl && camera) {
        // Create temp objects for compilation
        const tempScene = new THREE.Scene()

        // Compile particle material
        if (particleMaterialRef.current) {
          const tempPoints = new THREE.Points(
            new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([0, -100, 0], 3)),
            particleMaterialRef.current
          )
          tempScene.add(tempPoints)
        }

        // Compile sprite materials
        if (spriteMaterialsRef.current.length > 0) {
          for (const mat of spriteMaterialsRef.current) {
            if (mat) {
              const tempSprite = new THREE.Sprite(mat)
              tempSprite.position.set(0, -100, 0)
              tempScene.add(tempSprite)
            }
          }
        }

        // Force compilation by rendering temp scene (nothing visible)
        gl.compile(tempScene, camera)

        // Cleanup
        tempScene.clear()
      }
    } catch (e) {
      // Silence precompilation errors — not critical
    }

    // Clear prewarm particles — they served their purpose (JIT warm-up +
    // shader compilation). Resetting gives a clean initial state so the
    // first real explosion behaves identically to every subsequent one.
    const ppPool = particlePoolRef.current
    if (ppPool) {
      for (let i = 0; i < ppPool.capacity; i++) ppPool.lifetimes[i] = 0
      ppPool.head = 0
      ppPool.count = 0
    }
  }

  // Imperative API
  useImperativeHandle(ref, () => ({
    radialImpulse(center, strength = 6, radius = 4) {
      const arr = orbsRef.current || []
      for (const s of arr) {
        if (s._inactiva) continue
        const dx = s.pos.x - center.x
        const dz = s.pos.z - center.z
        const d2 = dx * dx + dz * dz
        const r = radius + s.radius
        if (d2 <= r * r) {
          const d = Math.max(1e-4, Math.sqrt(d2))
          const nx = dx / d
          const nz = dz / d
          const falloff = 1 - d / r
          const sizeBoost = (s.radius <= 0.30) ? 2.0 : 1.0
          const impulse = strength * falloff * sizeBoost
          s.vel.x += nx * impulse
          s.vel.z += nz * impulse
          s.vel.y += impulse * 0.4
          // La bola de fuego la movió el jugador, pero no es carambola.
          s._toque = { tipo: 'empuje', kick: null, at: performance.now() / 1000 }
        }
      }
    },
    // Patada del personaje: impulso DIRECCIONAL (no radial) dentro de un cono
    // al frente del pie. Devuelve las esferas conectadas (con su posición y
    // fuerza) para que Player dispare chispas y SFX en el punto de contacto.
    //
    // `skip` es el Set de esferas ya golpeadas en esta misma patada: el golpe
    // se evalúa durante una VENTANA de varios frames siguiendo al pie, no en
    // un único instante, así que hay que evitar pegarle dos veces a la misma.
    kickImpulse(center, dir, strength = 11, radius = 1.5, skip = null, base = null, halfAngle = 1.31) {
      const arr = orbsRef.current || []
      const hits = []
      for (const s of arr) {
        if (skip && skip.has(s)) continue
        const k = kickContact(s, center, dir, strength, radius, base, halfAngle)
        if (!k) continue
        s.vel.x += k.vx
        s.vel.z += k.vz
        s.vel.y += k.vy
        // Marca de "golpeada por el jugador": el mismo sello que usa el
        // shockwave del rayo, así el unlock de Oil cuenta las pateadas.
        if (!s._isCursed) s._boltKnockedAt = performance.now()
        // `skip` es uno por patada: sirve de id para las carambolas y el doblete.
        s._toque = { tipo: 'patada', kick: skip || {}, at: performance.now() / 1000 }
        if (skip) skip.add(s)
        hits.push({ x: s.pos.x, y: s.pos.y, z: s.pos.z, power: k.imp / Math.max(1e-4, strength), color: s.color || '' })
      }
      return hits
    },
    // Trayectoria que tendría la patada si se soltara AHORA con esta fuerza:
    // las esferas que golpearía (las más fuertes primero, hasta `maxOrbs`),
    // su recorrido con rebotes, la primera esfera contra la que chocan y
    // hacia dónde saldría esa otra. Misma física que el juego (ORB_PHYS,
    // kickContact): la línea que ves es lo que va a pasar, salvo lo que se
    // mueva mientras tanto. No toca el estado de ninguna esfera.
    // La esfera corrupta (o la purificada) si está a la vista: su posición y radio.
    // La lee el drone de M.A.D.R.E. para ir a verla.
    corrupta() {
      for (const s of orbsRef.current || []) {
        if (s._isCursed && !s._thunderHidden && !s._inactiva && !s._isDragging) return { pos: s.pos, radius: s.radius }
      }
      return null
    },
    predictKick(base, dir, strength, radius, halfAngle, centerY, maxOrbs = 3) {
      const arr = orbsRef.current || []
      const center = { x: base.x, y: centerY, z: base.z }
      const picked = []
      for (const s of arr) {
        const k = kickContact(s, center, dir, strength, radius, base, halfAngle)
        if (k) picked.push({ s, k })
      }
      picked.sort((a, b) => b.k.imp - a.k.imp)
      return picked.slice(0, maxOrbs).map(({ s, k }) => {
        const v0 = { x: s.vel.x + k.vx, y: s.vel.y + k.vy, z: s.vel.z + k.vz }
        // 6 s: lo que tarda en detenerse un tiro fuerte rodando (la línea
        // termina en su zona de llegada).
        const main = simulateOrbPath(s.pos, v0, s.radius, arr, s, 6.0, true, null)
        let next = null
        if (main.contact) {
          const o = main.contact.other
          const sim = simulateOrbPath(o.pos, main.contact.otherVel, o.radius, arr, o, 6.0, false, s)
          next = { points: sim.points, end: sim.end, out: sim.out, color: o.color || '', radius: o.radius }
        }
        return {
          color: s.color || '',
          radius: s.radius,
          points: main.points,
          end: main.end,
          out: main.out,
          landings: main.landings,
          contact: main.contact ? { x: main.contact.x, y: main.contact.y, z: main.contact.z, radius: s.radius } : null,
          next,
        }
      })
    },
  }))

  // ============= DRAG HANDLING (cheat easter egg) =============
  const handleSpherePointerDown = (e, idx) => {
    // Oculta esperando su oleada: el raycast de three no se salta lo invisible.
    if (orbsRef.current[idx]?._inactiva) return
    if (gameActiveRef.current && juego.conteo) return
    // La dorada con el cursor es trampa grave: castigo inmediato (Oscar). Ni se
    // levanta.
    if (gameActiveRef.current && orbsRef.current[idx]?._dorada) {
      e.stopPropagation()
      try { if (onCheatCapture) onCheatCapture({ grave: true }) } catch { }
      return
    }
    if (!dragEnabled) {
      // Drag disabled after cheat penalty — notify parent
      e.stopPropagation()
      try { if (onBlockedDragAttempt) onBlockedDragAttempt() } catch { }
      return
    }
    if (dragStateRef.current.active) return
    e.stopPropagation()
    const s = orbsRef.current[idx]
    if (!s || s._isDragging || s._thunderHidden) return

    dragStateRef.current.active = true
    dragStateRef.current.sphereIdx = idx
    s._isDragging = true
    playOrbGrab(s.radius)
    // Arrastrar descalifica al orbe del unlock de Oil: ese logro SOLO cuenta
    // esferas empujadas por el shockwave del rayo, no las que metes a mano.
    s._boltKnockedAt = 0
    s.vel.set(0, 0, 0)
    // Bandera global: CameraController la usa para saber que la escena ya está
    // capturando este drag (orb grab) → NO girar la cámara top-down.
    try { window.__r3fSceneDragActive = true } catch { }

    // Clear throw history for fresh tracking
    dragHistoryRef.current.length = 0

    // Drag plane FIJADO al y ACTUAL del orb (no al suelo) — evita el
    // teleport-a-suelo que se sentía como "pelea" al agarrar un orb que iba
    // rebotando. Constant = -y porque el plano es horizontal con normal +Y.
    _dragPlane.constant = -s.pos.y

    // Initialize NDC from the event
    try {
      const rect = gl.domElement.getBoundingClientRect()
      const cx = e.clientX ?? e.nativeEvent?.clientX ?? 0
      const cy = e.clientY ?? e.nativeEvent?.clientY ?? 0
      dragNDCRef.current.x = ((cx - rect.left) / rect.width) * 2 - 1
      dragNDCRef.current.y = -((cy - rect.top) / rect.height) * 2 + 1
    } catch { }
    try { gl.domElement.style.cursor = 'grabbing' } catch { }
  }

  // ============= THUNDER EASTER EGG =============
  // Click derecho sobre el cursed/purified orb → ofrece comerlo. Para orbs
  // normales NO hacemos preventDefault (deja el menú nativo del browser).
  const handleSphereContextMenu = (e, idx) => {
    const s = orbsRef.current[idx]
    if (!s || !s._isCursed || s._thunderHidden) return
    try { e.nativeEvent?.preventDefault?.() } catch { }
    try { e.stopPropagation?.() } catch { }
    if (thunderArmedRef.current) return
    // En cooldown (no debería estar visible, pero por seguridad): avisar y salir.
    if (Date.now() < thunderCdUntilRef.current) {
      try {
        window.dispatchEvent(new CustomEvent('thunder:cooldown', {
          detail: { remMs: thunderCdUntilRef.current - Date.now() },
        }))
      } catch { }
      return
    }
    pendingEatIdxRef.current = idx
    let sx = 0, sy = 0
    try {
      sx = e.clientX ?? e.nativeEvent?.clientX ?? 0
      sy = e.clientY ?? e.nativeEvent?.clientY ?? 0
    } catch { }
    try {
      window.dispatchEvent(new CustomEvent('thunder:offer', {
        detail: { screenX: sx, screenY: sy, color: s.color },
      }))
    } catch { }
  }

  // Lanza 1-3 rayos: el primero al target del cursor, el resto random alrededor.
  const castThunder = () => {
    if (!thunderArmedRef.current) return
    // Proyecta el cursor al plano del suelo (y=0).
    _dragRaycaster.setFromCamera(reticleNDCRef.current, camera)
    if (!_dragRaycaster.ray.intersectPlane(_groundPlane, _dragTarget)) return
    const tx = _dragTarget.x, tz = _dragTarget.z
    const n = 1 + Math.floor(Math.random() * 3) // 1..3
    const points = [{ x: tx, z: tz }]
    for (let k = 1; k < n; k++) {
      const ang = Math.random() * Math.PI * 2
      const rad = 1.5 + Math.random() * 3.0
      points.push({ x: tx + Math.cos(ang) * rad, z: tz + Math.sin(ang) * rad })
    }
    // HomeScene renderiza el pool de LightningBolt en estos puntos.
    try { window.dispatchEvent(new CustomEvent('thunder-strike', { detail: { points } })) } catch { }
    for (const p of points) portalBurstRef.current?.burst([p.x, GROUND_Y, p.z], BOLT_BURST_COLOR, 0.7, 2.6)
    try { playSfx('thunder.mp3', { volume: 1.0 }) } catch { }
    // Flash blanco + camera shake (reusa el pipe del easter egg del bolt).
    try { window.dispatchEvent(new CustomEvent('bolt-strike', { detail: { at: performance.now() } })) } catch { }
    // Impulso físico: revienta orbs cercanos a cada impacto.
    for (const p of points) {
      for (const s of orbsRef.current) {
        if (s._isDragging || s._thunderHidden) continue
        const dx = s.pos.x - p.x
        const dz = s.pos.z - p.z
        const d2 = dx * dx + dz * dz
        const R = 4.0
        if (d2 > R * R || d2 < 1e-4) continue
        const d = Math.sqrt(d2)
        const falloff = 1 - d / R
        s.vel.x += (dx / d) * 7.5 * falloff
        s.vel.z += (dz / d) * 7.5 * falloff
        s.vel.y += 4.0 * falloff
        // Marca: este orbe fue empujado por el rayo. SOLO estos cuentan para el
        // unlock de Oil (esferas que el shockwave mete al portal, no las que
        // arrastras/empujas a mano).
        if (!s._isCursed) s._boltKnockedAt = performance.now()
      }
    }
    // Cooldown desde el cast (persistente). El orb sigue oculto hasta expirar.
    // En modo libre NO hay cooldown → la corrupta reaparece de inmediato.
    if (gameActiveRef.current) {
      const until = Date.now() + THUNDER_COOLDOWN_MS
      thunderCdUntilRef.current = until
      try { localStorage.setItem(THUNDER_CD_KEY, String(until)) } catch { }
    } else {
      thunderCdUntilRef.current = 0
      try { localStorage.removeItem(THUNDER_CD_KEY) } catch { }
    }
    thunderArmedRef.current = false
    thunderEatenRef.current = false // ahora el cooldown gobierna el ocultado
    try { gl.domElement.style.cursor = '' } catch { }
    try { window.dispatchEvent(new CustomEvent('thunder:cast')) } catch { }
  }

  // El rayo del easter egg que despedaza a Skulley avisa dónde pegó (Player).
  useEffect(() => {
    const onImpact = (e) => {
      const d = e?.detail || {}
      if (!Number.isFinite(d.x) || !Number.isFinite(d.z)) return
      portalBurstRef.current?.burst([d.x, GROUND_Y, d.z], BOLT_BURST_COLOR, 0.8, 3)
    }
    window.addEventListener('bolt-ground-impact', onImpact)
    return () => window.removeEventListener('bolt-ground-impact', onImpact)
  }, [])
  // Un estallido en el piso que pide alguien más con este mismo PortalBurst (ya compilado): la ofrenda
  // que cae en su lugar (home/ObjetosOfrenda.jsx). detail: { x, z, color, orb, radio }.
  useEffect(() => {
    const onEstallido = (e) => {
      const d = e?.detail || {}
      if (!Number.isFinite(d.x) || !Number.isFinite(d.z)) return
      portalBurstRef.current?.burst([d.x, GROUND_Y, d.z], d.color || '#ff7a1a', d.orb ?? 0.6, d.radio ?? 2)
    }
    window.addEventListener('estallido-piso', onEstallido)
    return () => window.removeEventListener('estallido-piso', onEstallido)
  }, [])

  // Restaura cooldown persistido al montar.
  useEffect(() => {
    try {
      const v = parseInt(localStorage.getItem(THUNDER_CD_KEY) || '0', 10)
      if (Number.isFinite(v) && v > Date.now()) thunderCdUntilRef.current = v
    } catch { }
  }, [])

  // Burst de runas a pedido (ej. botón Randomize del customizer de color):
  // brota del personaje como un "casteo" de repintado. Reusa el mismo pool.
  useEffect(() => {
    const onBurst = (e) => {
      try {
        runeBurstRef.current?.fire({
          mode: 'spiral',      // vórtice ascendente tipo portal (no explosión)
          count: 34,           // densidad de columna
          scaleBase: 0.16,     // runas chiquitas
          scaleGrow: 0.10,
          spin: 2.2,           // giro suave del glyph
          radius: 0.5,         // anillo cercano al cuerpo
          radiusGrow: 0.55,    // se abre un poco al subir
          swirl: 1.7,          // giro orbital suave
          rise: 1.9,           // velocidad de ascenso
          riseStart: -1.45,    // empieza cerca de los pies
          spread: e?.detail?.spread ?? 0.75, // aparición escalonada → flujo continuo
          wobble: 0.14,        // wander lateral orgánico
          life: e?.detail?.life ?? 2.0, // flotan más tiempo
        })
      } catch { }
    }
    window.addEventListener('character-color-burst', onBurst)
    return () => window.removeEventListener('character-color-burst', onBurst)
  }, [])

  // Decisión del menú HTML (comer / cancelar / desarmar con ESC).
  useEffect(() => {
    const onEat = () => {
      const s = orbsRef.current[pendingEatIdxRef.current]
      if (!s || !s._isCursed) return
      thunderEatenRef.current = true   // oculta el orb hasta castear
      thunderArmedRef.current = true   // entra a modo apuntado
      thunderArmedAtRef.current = performance.now()
      try { gl.domElement.style.cursor = 'crosshair' } catch { }
      try { if (runeBurstRef.current) runeBurstRef.current.fire() } catch { }
      try { playSfx('magiaInicia', { volume: 0.9 }) } catch { }
      try { window.dispatchEvent(new CustomEvent('thunder:armed')) } catch { }
    }
    const onCancel = () => { pendingEatIdxRef.current = -1 }
    // ESC cancela el cast SIN gastar el rayo → no cooldown, el orb reaparece.
    const onDisarm = () => {
      thunderArmedRef.current = false
      thunderEatenRef.current = false
      try { gl.domElement.style.cursor = '' } catch { }
      try { window.dispatchEvent(new CustomEvent('thunder:cast')) } catch { }
    }
    window.addEventListener('thunder:eat', onEat)
    window.addEventListener('thunder:cancel', onCancel)
    window.addEventListener('thunder:disarm', onDisarm)
    return () => {
      window.removeEventListener('thunder:eat', onEat)
      window.removeEventListener('thunder:cancel', onCancel)
      window.removeEventListener('thunder:disarm', onDisarm)
    }
  }, [gl]) // eslint-disable-line react-hooks/exhaustive-deps

  // Tracking del cursor + click de cast + ESC, sólo activo mientras armado.
  useEffect(() => {
    const onMove = (e) => {
      if (!thunderArmedRef.current) return
      try {
        const rect = gl.domElement.getBoundingClientRect()
        reticleNDCRef.current.x = ((e.clientX - rect.left) / rect.width) * 2 - 1
        reticleNDCRef.current.y = -((e.clientY - rect.top) / rect.height) * 2 + 1
      } catch { }
    }
    const onClick = (e) => {
      if (!thunderArmedRef.current) return
      // Sólo castea si el click cae en el canvas (no en UI HTML).
      if (e.target !== gl.domElement) return
      // Guard: ignora el mismo click que confirmó "Sí".
      if (performance.now() - thunderArmedAtRef.current < THUNDER_ARM_GUARD_MS) return
      castThunder()
    }
    const onKey = (e) => {
      if (e.key === 'Escape' && thunderArmedRef.current) {
        try { window.dispatchEvent(new CustomEvent('thunder:disarm')) } catch { }
      }
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('click', onClick)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('click', onClick)
      window.removeEventListener('keydown', onKey)
    }
  }, [gl, camera]) // eslint-disable-line react-hooks/exhaustive-deps

  // Window listeners for drag tracking
  useEffect(() => {
    const onMove = (e) => {
      if (!dragStateRef.current.active) return
      try {
        const rect = gl.domElement.getBoundingClientRect()
        dragNDCRef.current.x = ((e.clientX - rect.left) / rect.width) * 2 - 1
        dragNDCRef.current.y = -((e.clientY - rect.top) / rect.height) * 2 + 1
      } catch { }
    }
    const onUp = () => {
      if (!dragStateRef.current.active) return
      const idx = dragStateRef.current.sphereIdx
      const s = orbsRef.current[idx]
      if (s) {
        s._isDragging = false
        s._wasDragged = true

        // Calculate throw velocity from drag position history
        const hist = dragHistoryRef.current
        if (hist.length >= 2) {
          // Use the oldest and newest samples in the buffer for a smooth average
          const oldest = hist[0]
          const newest = hist[hist.length - 1]
          const dtSec = (newest.t - oldest.t) / 1000
          if (dtSec > 0.005) { // Avoid division by near-zero
            const vx = (newest.x - oldest.x) / dtSec
            const vz = (newest.z - oldest.z) / dtSec
            // Scale factor: controls how "strong" the throw feels
            const THROW_SCALE = 0.55
            const MAX_THROW_SPEED = 8.0
            let tvx = vx * THROW_SCALE
            let tvz = vz * THROW_SCALE
            // Clamp magnitude
            const speed = Math.hypot(tvx, tvz)
            if (speed > MAX_THROW_SPEED) {
              const k = MAX_THROW_SPEED / speed
              tvx *= k
              tvz *= k
            }
            // Only apply if there's meaningful velocity (avoids micro-drift)
            if (speed > 0.3) {
              s.vel.set(tvx, 0, tvz)
            } else {
              s.vel.set(0, 0, 0)
            }
          } else {
            s.vel.set(0, 0, 0)
          }
        } else {
          s.vel.set(0, 0, 0)
        }
        playOrbDrop(s.radius, Math.min(1, Math.hypot(s.vel.x, s.vel.z) / 8))
        dragHistoryRef.current.length = 0
      }
      dragStateRef.current.active = false
      dragStateRef.current.sphereIdx = -1
      try { gl.domElement.style.cursor = '' } catch { }
      try { window.__r3fSceneDragActive = false } catch { }
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onUp)
    return () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onUp)
    }
  }, [gl]) // eslint-disable-line react-hooks/exhaustive-deps

  // Force-release drag if dragEnabled becomes false
  useEffect(() => {
    if (!dragEnabled && dragStateRef.current.active) {
      const idx = dragStateRef.current.sphereIdx
      const s = orbsRef.current[idx]
      if (s) {
        s._isDragging = false
        s._wasDragged = false
        s.vel.set(0, 0, 0)
      }
      dragStateRef.current.active = false
      dragStateRef.current.sphereIdx = -1
      try { gl.domElement.style.cursor = '' } catch { }
      try { window.__r3fSceneDragActive = false } catch { }
    }
  }, [dragEnabled]) // eslint-disable-line react-hooks/exhaustive-deps

  // Ref to section6Unlocked — leído desde closures estables (respawnAtCenter)
  // sin re-crear el componente entero cuando cambia el flag.
  const section6UnlockedRef = useRef(section6Unlocked)
  useEffect(() => { section6UnlockedRef.current = section6Unlocked }, [section6Unlocked])

  // Initialize orbs once
  useMemo(() => {
    const rng = (min, max) => Math.random() * (max - min) + min
    // Pool de colores de orbs = colores de todos los portales. EXCEPTO: si el
    // portal antimateria ya fue desbloqueado en esta sesión, excluimos su
    // color del pool random — pero a UNA esfera le asignamos el PURIFIED_COLOR
    // y _isPurified=true (es la esfera maldita-purificada que persiste para
    // seguir invocando rayos en sesiones futuras).
    let initColors = portals && portals.length ? portals.map((p) => p.color) : ['#8ec5ff', '#ff9bf4', '#ffe48a', '#9bffb2']
    const sec6P0 = portals && portals.find ? portals.find((pp) => pp.id === 'section6') : null
    const sec6Col0 = sec6P0 ? (sec6P0.color || '').toLowerCase() : ''
    if (section6Unlocked && sec6Col0) {
      initColors = initColors.filter((c) => (c || '').toLowerCase() !== sec6Col0)
    }
    const colors = initColors.length ? initColors : ['#8ec5ff']
    // Índice de la esfera que será cursed (antimatter pre-unlock o purified
    // post-unlock). Se asigna SIEMPRE de forma explícita, en los dos casos.
    //
    // Antes solo se forzaba post-unlock y pre-unlock se confiaba en que el
    // round-robin `colors[i % colors.length]` cayera sobre el color de
    // section6. Eso funciona con num=10 (índices 0,1,2,3,4,5,… → el 5 sí sale)
    // pero NO con num=5 (solo llega al 4), así que en cualquier equipo marcado
    // como `isMobilePerf` —incluidos falsos positivos de la heurística de
    // index.html— la esfera corrupta simplemente NO EXISTÍA, y con ella se caía
    // el rayo y el acceso al portal de antimateria.
    // Con num=10 esto es un no-op (el slot 5 ya era ese color); con num=5
    // recupera la esfera.
    const CURSED_SLOT = Math.min(5, num - 1)
    const antimatterColor = sec6P0 ? sec6P0.color : null
    const arr = []
    for (let i = 0; i < num; i++) {
      const radius = rng(0.18, 0.55)
      const x = rng(-6, 6)
      const z = rng(-6, 6)
      const y = rng(1.2, 2.8)
      let color = colors[i % colors.length]
      // Con 14 esferas el reparto por turnos le daría el color de la antimateria
      // a otra más (la 11): solo la corrupta lo lleva.
      if (i !== CURSED_SLOT && sec6Col0 && (color || '').toLowerCase() === sec6Col0) {
        color = colors[(i + 1) % colors.length]
      }
      let isPurifiedInit = false
      // El slot designado es SIEMPRE la esfera maldita: purificada (púrpura)
      // post-unlock, antimatter (color del portal section6) pre-unlock.
      if (i === CURSED_SLOT) {
        if (section6Unlocked) {
          color = PURIFIED_COLOR
          isPurifiedInit = true
        } else if (antimatterColor) {
          color = antimatterColor
        }
      }
      arr.push({
        pos: new THREE.Vector3(x, y, z),
        vel: new THREE.Vector3(rng(-0.2, 0.2), 0, rng(-0.2, 0.2)),
        radius,
        color,
        spawnCooldown: 0.6,
        blinkT: 0.6,
        _blinkPhase: 0,
        _visible: true,
        portalDwellTime: 0, // time spent inside a portal capture zone (seconds)
        _isPurified: isPurifiedInit,
        _isDragging: false, // currently being dragged by user
        _wasDragged: false, // was dragged into a portal (cheat detection)
        // Oleadas: las que pasan de OLEADA.libre esperan ocultas a su oleada.
        _inactiva: i >= OLEADA.libre,
      })
    }
    orbsRef.current = arr
  }, [num, portals])

  // ============= OPTIMIZED FUNCTIONS =============

  // Add particles to ring buffer (without creating new objects)
  const addParticles = (centerX, centerY, centerZ, colorHex, count) => {
    const pool = particlePoolRef.current
    if (!pool) return

    _tempColor.set(colorHex)
    const r = _tempColor.r
    const g = _tempColor.g
    const b = _tempColor.b

    for (let k = 0; k < count; k++) {
      const idx = pool.head
      const i3 = idx * 3

      // Uniform spherical direction (inline calculation, no Vector3 creation)
      const u = Math.random() * 2 - 1
      const phi = Math.random() * Math.PI * 2
      const sqrt1u2 = Math.sqrt(Math.max(0, 1 - u * u))
      const dirX = sqrt1u2 * Math.cos(phi)
      const dirY = Math.abs(u)
      const dirZ = sqrt1u2 * Math.sin(phi)

      const speed = 1.2 + Math.random() * 2.2

      // Write directly to buffers
      pool.positions[i3] = centerX
      pool.positions[i3 + 1] = centerY
      pool.positions[i3 + 2] = centerZ

      pool.velocities[i3] = dirX * speed
      pool.velocities[i3 + 1] = dirY * speed
      pool.velocities[i3 + 2] = dirZ * speed

      pool.colors[i3] = r
      pool.colors[i3 + 1] = g
      pool.colors[i3 + 2] = b

      pool.lifetimes[idx] = 0.5 + Math.random() * 0.5

      // Advance head (ring buffer)
      pool.head = (pool.head + 1) % pool.capacity
      pool.count = Math.min(pool.count + 1, pool.capacity)
    }
  }

  // Add popup to pool (without creating new objects). `escala` agranda el letrero
  // (los puntos crecen con el multiplicador) y `vida` lo deja más tiempo.
  const addPopup = (x, y, z, text, color, escala = 1, vida = 1.2) => {
    const pool = popupPoolRef.current
    if (!pool) return

    // Find inactive slot or oldest
    let slot = null
    let oldestIdx = 0
    let minTtl = Infinity

    for (let i = 0; i < pool.length; i++) {
      if (!pool[i].active) {
        slot = pool[i]
        break
      }
      if (pool[i].ttl < minTtl) {
        minTtl = pool[i].ttl
        oldestIdx = i
      }
    }

    if (!slot) slot = pool[oldestIdx]

    slot.active = true
    slot.x = x
    slot.y = y
    slot.z = z
    slot.text = text
    slot.color = color
    slot.ttl = vida
    slot.vida = vida
    slot.escala = escala
    slot.opacity = 1
  }

  useFrame((state, delta) => {
    medirTinta(tintaOrbes, state.size, state.viewport?.dpr || state.gl.getPixelRatio())
    // Prewarm on first frame to avoid lag on first explosion
    if (!prewarmDoneRef.current) prewarm()

    try { if (groupRef.current) groupRef.current.userData.orbs = orbsRef.current } catch { }
    if (!active) return
    const dt = THREE.MathUtils.clamp(delta, 1 / 120, 1 / 30)
    _derechaCamara.setFromMatrixColumn(state.camera.matrixWorld, 0)
    const dondeSuena = (s) => {
      const p = playerRef?.current?.position
      return ubicarSonido(s.pos.x - (p?.x || 0), s.pos.z - (p?.z || 0), _derechaCamara)
    }

    // Estimate player velocity
    const player = playerRef?.current
    if (player) {
      const ppos = player.position
      const prev = prevPlayerPosRef.current
      playerVelRef.current.set(ppos.x - prev.x, ppos.y - prev.y, ppos.z - prev.z).divideScalar(dt)
      prev.copy(ppos)
    } else {
      playerVelRef.current.set(0, 0, 0)
    }

    // Cache antimatter color UNA vez por frame y tagueamos cada orb. Lo usan
    // el bloque de comportamiento cursed (jitter+kick) y el sync visual.
    // - _isAntimatter: tiene el color literal de section6 (rojo, pre-unlock)
    // - _isPurified: flag persistente que se activa cuando la antimatter es
    //   entregada al portal section6 (post-unlock). Mantiene comportamiento
    //   cursed pero con color púrpura arcano.
    // - _isCursed: union — ambos disparan el aura, jitter, kicks, etc.
    const _sec6Portal = portals && portals.find ? portals.find((pp) => pp.id === 'section6') : null
    const sec6ColLower = _sec6Portal ? (_sec6Portal.color || '').toLowerCase() : ''
    for (const s of orbsRef.current) {
      s._isAntimatter = !!sec6ColLower && (s.color || '').toLowerCase() === sec6ColLower
      s._isCursed = s._isAntimatter || !!s._isPurified
    }

    // DEDUP: solo puede existir UNA esfera maldita en total (antimatter o
    // purified, no ambas; no múltiples del mismo tipo). Si hay duplicados
    // (estado pre-fix, etc.), convertimos las extras a un color random
    // non-section6. Preferimos mantener la PURIFIED si existe (es la
    // canónica post-unlock); si no, la primera antimatter.
    if (sec6ColLower) {
      const _portalCols = portals ? portals.map((p) => p.color) : []
      const nonSpecialPool = _portalCols.filter((c) => (c || '').toLowerCase() !== sec6ColLower)
      if (nonSpecialPool.length) {
        // Identificar la "canónica": primera purified, o primera antimatter.
        let canonical = orbsRef.current.find((s) => s._isPurified) ||
                        orbsRef.current.find((s) => s._isAntimatter) || null
        for (const s of orbsRef.current) {
          if (s === canonical) continue
          if (!s._isCursed) continue
          // Duplicada → reasignar a color non-special y limpiar flags cursed.
          s.color = nonSpecialPool[Math.floor(Math.random() * nonSpecialPool.length)]
          s._isAntimatter = false
          s._isPurified = false
          s._isCursed = false
          // Reset estado cursed para que no quede con timers viejos.
          s._curseState = 'calm'
          s._curseStateT = 0
          s._curseJX = 0; s._curseJY = 0; s._curseJZ = 0
          s._curseFlash = 0
        }
      }
    }

    const GRAVITY = ORB_PHYS.GRAVITY
    const RESTITUTION = ORB_PHYS.RESTITUTION
    const FRICTION = ORB_PHYS.FRICTION
    const AIR_DRAG = ORB_PHYS.AIR_DRAG
    const ROLLING_DRAG = ORB_PHYS.ROLLING_DRAG
    const PLAYER_RADIUS = 0.45
    const IMPULSE_BASE = 1.2
    const PLAYER_PUSH_K = 0.25
    const TANGENTIAL_PUSH_K = 0.6
    const MAX_CENTER_DIST = ORB_PHYS.MAX_CENTER_DIST
    // Fricción y arrastre están calibrados por frame a 60 Hz. Aplicarlos tal
    // cual por frame hacía que en un monitor de 144 Hz las esferas rodaran
    // ~2.4 veces menos que a 60: el mismo tiro entraba o no según la pantalla.
    // Escalados por dt, a 60 Hz quedan idénticos y en cualquier otro igual.
    const frameK = dt * 60
    const frictionF = Math.pow(FRICTION, frameK)
    const rollingF = Math.pow(ROLLING_DRAG, frameK)
    const airF = Math.pow(AIR_DRAG, frameK)
    const rng = (min, max) => Math.random() * (max - min) + min
    const colors = (portals && portals.length ? portals.map((p) => p.color) : ['#8ec5ff', '#ff9bf4', '#ffe48a', '#9bffb2'])

    // Color del portal antimateria — lo filtramos del pool cuando está unlocked.
    const sec6Portal0 = portals && portals.find ? portals.find((pp) => pp.id === 'section6') : null
    const sec6ColorCanonical = sec6Portal0 ? (sec6Portal0.color || '').toLowerCase() : ''

    const respawnAtCenter = (s, opts = {}) => {
      const j = 0.35
      const y = rng(1.6, 3.2)
      s.pos.set(rng(-j, j), y, rng(-j, j))
      s.vel.set(rng(-0.25, 0.25), 0, rng(-0.25, 0.25))
      s.radius = rng(0.18, 0.55)
      // Color selection:
      // - Si opts.keepColor (ej. orb rojo rebotando por portal equivocado) →
      //   fuerza ese color para que la "ofrenda" no se pierda en el caos.
      // - El color de section6 (antimateria) SIEMPRE se excluye del pool
      //   random. La esfera maldita es ÚNICA: nace con ese color en el init
      //   round-robin, lo retiene vía keepColor cuando rebota, y al ser
      //   entregada se respawnea como cualquier otro color. Si dejáramos
      //   section6 en el pool random, cada captura tendría 1/6 de probabilidad
      //   de generar otra esfera roja → con el tiempo proliferaban duplicados.
      if (opts.keepColor) {
        s.color = opts.keepColor
      } else {
        let pool = colors
        if (sec6ColorCanonical) {
          pool = colors.filter((c) => (c || '').toLowerCase() !== sec6ColorCanonical)
          if (!pool.length) pool = colors
        }
        s.color = pool[Math.floor(Math.random() * pool.length)]
      }
      s.spawnCooldown = 0.6
      s.blinkT = 0.6
      s._blinkPhase = 0
      s._visible = true
      s.portalDwellTime = 0
      s._isDragging = false
      s._wasDragged = false
      s._toque = null
    }

    // ── Juego de esferas: reloj, calendario, dorada y portal en llamas ──
    const jugando = gameActive && juego.activo
    // El conteo de la partida (lib/conteoPartida.js): ya son las de la primera
    // oleada, quietas hasta el ¡YA! (sin choques, capturas ni arrastre).
    const congeladas = gameActive && juego.conteo
    const ahoraS = performance.now() / 1000
    const soltarDorada = (ms) => {
      const candidatas = orbsRef.current.filter((o) => !o._isCursed && !o._isDragging && !o._dorada && !o._thunderHidden && !o._inactiva)
      if (!candidatas.length) return
      const s = candidatas[Math.floor(Math.random() * candidatas.length)]
      const ang = Math.random() * Math.PI * 2
      const rr = 5 + Math.random() * 3
      s.pos.set(Math.cos(ang) * rr, 3.2, Math.sin(ang) * rr)
      s.vel.set(0, 0, 0)
      s._px = s.pos.x
      s._pz = s.pos.z
      s._dorada = { hastaMs: ms + DORADA.vida * 1000 }
      s.color = DORADA.color
      s.radius = DORADA.radio
      s.spawnCooldown = 0.6
      s.blinkT = 0.6
      s._blinkPhase = 0
      s._toque = null
      s._doradaSalto = 0.5
      s._doradaHuye = 0
      s.portalDwellTime = 0
      portalBurstRef.current?.burst([s.pos.x, GROUND_Y, s.pos.z], DORADA.color, 0.5, 2)
      playDoradaAparece()
      avisoJuego('dorada', {})
    }
    // La dorada se va (atrapada o no) y vuelve a ser una esfera normal.
    const quitarDorada = (s, escapo) => {
      if (escapo) {
        portalBurstRef.current?.burst([s.pos.x, GROUND_Y, s.pos.z], DORADA.color, 0.5, 2)
        playDoradaEscapa()
        avisoJuego('dorada-fin', {})
      }
      s._dorada = null
      respawnAtCenter(s)
      s._px = s.pos.x
      s._pz = s.pos.z
    }
    // ── Oleadas: cuántas esferas hay en juego (OLEADA en juegoEsferas.js) ──
    // Jugando, las que tocan según los aciertos; fuera, OLEADA.libre. Las que
    // faltan caen del cielo con su estallido en el piso (en el juego) o
    // reaparecen en el centro; las que sobran se van con un estallido chico,
    // nunca la corrupta, la que arrastras ni la dorada.
    {
      const deseadas = jugando || congeladas ? juego.esferas : OLEADA.libre
      let activas = 0
      for (const s of orbsRef.current) if (!s._inactiva) activas += 1
      if (activas < deseadas) {
        let cayeron = 0
        for (const s of orbsRef.current) {
          if (activas >= deseadas) break
          if (!s._inactiva) continue
          s._inactiva = false
          activas += 1
          respawnAtCenter(s)
          if (jugando) {
            const ang = Math.random() * Math.PI * 2
            const rr = 3 + Math.random() * 7
            s.pos.set(Math.cos(ang) * rr, 9 + Math.random() * 2, Math.sin(ang) * rr)
            portalBurstRef.current?.burst([s.pos.x, GROUND_Y, s.pos.z], s.color, s.radius, 1.4)
            cayeron += 1
          }
          s._px = s.pos.x
          s._pz = s.pos.z
        }
        if (cayeron) playOleada()
      } else if (activas > deseadas) {
        for (let i = orbsRef.current.length - 1; i >= 0 && activas > deseadas; i -= 1) {
          const s = orbsRef.current[i]
          if (s._inactiva || s._isCursed || s._isDragging || s._dorada) continue
          portalBurstRef.current?.burst([s.pos.x, GROUND_Y, s.pos.z], s.color, s.radius * 0.6, 0.9)
          s._inactiva = true
          s._visible = false
          s.vel.set(0, 0, 0)
          activas -= 1
        }
      }
    }

    if (jugando) {
      const ms = gameElapsedMs()
      // El calendario del servidor llega con el boleto; si en 8 s no llegó (sin
      // red), uno propio: el primer evento nunca sale antes de los 20 s.
      if (!calendarioPuestoRef.current) {
        const cal = gameSchedule()
        if (cal) { ponerCalendario(cal); calendarioPuestoRef.current = true }
        else if (ms > 8000) { ponerCalendario(armarCalendario()); calendarioPuestoRef.current = true }
      }
      const tocan = avanzarJuego(dt, ms)
      for (const ev of tocan) {
        if (ev.k === 'oro') soltarDorada(ms)
        if (ev.k === 'fuego') {
          const pf = portals?.find?.((pp) => pp.id === ev.p)
          if (pf) portalBurstRef.current?.burst([pf.position[0], GROUND_Y, pf.position[2]], '#ff7a1a', 0.6, portalRadius)
          playFuegoPortal()
          ultimoFuegoPopupRef.current = 0
        }
      }
      for (const s of orbsRef.current) {
        if (s._dorada && ms >= s._dorada.hastaMs) quitarDorada(s, true)
      }
      const enLlamas = portalEnLlamas()
      if (enLlamas && ahoraS - ultimoFuegoPopupRef.current > FUEGO_POPUP_S) {
        ultimoFuegoPopupRef.current = ahoraS
        const pf = portals?.find?.((pp) => pp.id === enLlamas)
        if (pf) addPopup(pf.position[0], GROUND_Y + 3.2, pf.position[2], '×2', '#ff7a1a', 1.3, 1.2)
      }
    } else {
      calendarioPuestoRef.current = false
      for (const s of orbsRef.current) if (s._dorada) quitarDorada(s, false)
    }

    // Drag position update (before physics)
    if (dragStateRef.current.active) {
      const dIdx = dragStateRef.current.sphereIdx
      const ds = orbsRef.current[dIdx]
      if (ds) {
        _dragRaycaster.setFromCamera(dragNDCRef.current, camera)
        const hit = _dragRaycaster.ray.intersectPlane(_dragPlane, _dragTarget)
        if (hit) {
          ds.pos.x = _dragTarget.x
          ds.pos.z = _dragTarget.z
          // Y respeta el plano (fijado en pickup al y actual del orb), pero
          // clamp para no atravesar el piso si el plano por alguna razón está
          // por debajo del ground+radius.
          ds.pos.y = Math.max(_dragTarget.y, GROUND_Y + ds.radius)
          ds.vel.set(0, 0, 0)
          // Arrastrada tampoco sale del domo: se queda en la pared y el escudo avisa.
          obstaculoBounce(ds.pos, ds.vel, ds.radius)
          claroBounce(ds.pos, ds.vel, ds.radius)
          if (!ds._isCursed && domeBounce(ds.pos, ds.vel, ds.radius) > 0) {
            const t = state.clock.elapsedTime
            if (t - (ds._domeHitAt || -9) > DOME_HIT_GAP * 2) {
              ds._domeHitAt = t
              shieldRef.current?.hit(ds.pos, 0.5)
            }
          }

          // Si la orb arrastrada es CURSED: refrescar el timestamp de
          // interacción del user. Esto habilita el tainting de otras orbs
          // por contacto durante (y hasta CURSED_USER_ACTIVE_WINDOW_S
          // después de) la sesión de drag.
          if (ds._isCursed) ds._userInteractedAt = state.clock.elapsedTime

          // Record position sample for throw velocity calculation
          const now = typeof performance !== 'undefined' ? performance.now() : Date.now()
          const hist = dragHistoryRef.current
          hist.push({ x: _dragTarget.x, z: _dragTarget.z, t: now })
          // Keep only the most recent samples
          if (hist.length > DRAG_HISTORY_SIZE) hist.shift()
        }
      }
    }

    // Per-orb integration
    const _thunderNow = Date.now()
    for (const s of orbsRef.current) {
      // Dónde estaba al empezar el frame: el choque entre esferas lo usa para
      // no dejar que dos rápidas se crucen sin tocarse (anti-túnel).
      s._px = s.pos.x
      s._pz = s.pos.z
      // Esperando su oleada: oculta y quieta.
      if (s._inactiva) {
        s._visible = false
        s.vel.set(0, 0, 0)
        continue
      }
      // Thunder: el cursed orb desaparece tras comerlo y durante el cooldown.
      // Lo congelamos y ocultamos; lo saltamos en colisión/captura vía _thunderHidden.
      // En modo libre el cooldown no aplica (solo el ocultado mientras está comido).
      // Además la ANTIMATERIA pre-unlock NUNCA se oculta por cooldown: es la
      // esfera del tributo a SKULLEYGLYPH y debe estar siempre disponible.
      const onCooldown = !s._isAntimatter && gameActiveRef.current && _thunderNow < thunderCdUntilRef.current
      if (s._isCursed && (thunderEatenRef.current || onCooldown)) {
        s._thunderHidden = true
        s._visible = false
        s.vel.set(0, 0, 0)
        continue
      }
      s._thunderHidden = false
      if (s._isDragging) continue // Skip physics for sphere being dragged
      if (congeladas) {
        // La que venía en el aire termina de caer, derecho y sin rebote.
        const piso = GROUND_Y + s.radius
        s.vel.set(0, Math.min(0, s.vel.y) - GRAVITY * dt, 0)
        s.pos.y = Math.max(piso, s.pos.y + s.vel.y * dt)
        if (s.pos.y <= piso) s.vel.y = 0
        s._visible = true
        continue
      }
      s.vel.y -= GRAVITY * dt
      s.pos.addScaledVector(s.vel, dt)
      if (s.spawnCooldown && s.spawnCooldown > 0) s.spawnCooldown = Math.max(0, s.spawnCooldown - dt)

      if (s.blinkT && s.blinkT > 0) {
        s.blinkT = Math.max(0, s.blinkT - dt)
        s._blinkPhase = (s._blinkPhase || 0) + dt
        const period = 0.12
        s._visible = Math.floor((s._blinkPhase / period)) % 2 === 0
      } else {
        s._visible = true
      }

      const floorY = GROUND_Y + s.radius
      if (s.pos.y < floorY) {
        // Si ya venía tocando el piso, va rodando: fricción por tiempo. Si
        // viene del aire (un bote o un brinquito), es un toque: fricción una
        // vez por toque, como en la predicción de la patada. Antes todo iba
        // por frame y a 144 Hz cada toque frenaba menos: la esfera llegaba
        // más lejos de lo que marcaba la línea.
        const bounceF = s._onFloor ? frictionF : FRICTION
        if (!s._onFloor && -s.vel.y > SUENA_REBOTE) {
          playOrbBounce(Math.min(1, (-s.vel.y - SUENA_REBOTE) / 8), s.radius, dondeSuena(s))
        }
        s.pos.y = floorY
        s.vel.y = Math.abs(s.vel.y) * RESTITUTION
        s.vel.x *= bounceF
        s.vel.z *= bounceF
      }

      if (s.pos.y <= floorY + 1e-3) {
        s.vel.x *= rollingF
        s.vel.z *= rollingF
      } else {
        s.vel.x *= airF
        s.vel.z *= airF
      }
      s._onFloor = s.pos.y <= floorY + 1e-3

      // Domo: rebotan contra el escudo invisible y se enciende donde pegan. La
      // corrupta lo atraviesa (tiene que llegar al portal escondido) y solo deja
      // un destello al cruzarlo.
      if (!s._isCursed) {
        const hitSpeed = domeBounce(s.pos, s.vel, s.radius)
        const t = state.clock.elapsedTime
        if (hitSpeed > DOME_HIT_MIN && t - (s._domeHitAt || -9) > DOME_HIT_GAP) {
          s._domeHitAt = t
          shieldRef.current?.hit(s.pos, Math.min(1, 0.35 + hitSpeed / 8))
        }
      } else {
        const dy = s.pos.y - GROUND_Y
        const inside = s.pos.x * s.pos.x + dy * dy + s.pos.z * s.pos.z < ORB_PHYS.DOME_RADIUS * ORB_PHYS.DOME_RADIUS
        if (s._domeInside !== undefined && s._domeInside !== inside) shieldRef.current?.hit(s.pos, 0.55)
        s._domeInside = inside
      }
      // Los menhires del bosque (obstaculosHome): rebotan como en una banda de
      // billar, con su golpe de choque.
      // La orilla del bosque detiene también a la corrupta: al glifo solo llega
      // por el camino del norte.
      {
        const pego = Math.max(obstaculoBounce(s.pos, s.vel, s.radius), claroBounce(s.pos, s.vel, s.radius))
        if (pego > SUENA_CHOQUE) playOrbHit(Math.min(1, (pego - SUENA_CHOQUE) / 12), s.radius, dondeSuena(s))
      }

      // ── ORB CURSED (antimatter O purified) ────────────────────────────
      // Ciclo en 2 estados: CALMA (mayoría del tiempo, quieto) → TWITCH
      // (~0.5s, vibración intensa creciente) → kick + flash → CALMA. La
      // tensión se "carga" durante el twitch antes de descargar → telegraph
      // claro del poder maldito sin saturar visualmente. El twitch NO toca
      // física (solo offset visual en sync), evita romper colisiones.
      // Aplica a antimatter (pre-unlock, color rojo) y purified (post-unlock,
      // color púrpura) — ambos son "cursed" funcionalmente.
      if (s._isCursed && !s._isDragging) {
        const seed = (s._curseSeed = s._curseSeed || (Math.random() * 100))
        s._curseState = s._curseState || 'calm'
        s._curseStateT = (s._curseStateT || 0) + dt
        // Duraciones inicializadas la primera vez que se entra a cada estado.
        s._curseCalmDur = s._curseCalmDur ?? (2.0 + Math.random() * 1.8) // 2-3.8s quieto
        s._curseTwitchDur = s._curseTwitchDur ?? (0.4 + Math.random() * 0.25) // 0.4-0.65s

        if (s._curseState === 'calm') {
          // Quieto. Sin jitter visual. Espera el siguiente brote.
          s._curseJX = 0; s._curseJY = 0; s._curseJZ = 0
          if (s._curseStateT >= s._curseCalmDur) {
            s._curseState = 'twitch'
            s._curseStateT = 0
            s._curseCalmDur = 4.5 + Math.random() * 4.0
          }
        } else { // 'twitch'
          // Intensidad crece linealmente 0→1 a lo largo del twitch — la
          // vibración acumula tensión, culmina en el kick al final.
          const k = Math.min(1, s._curseStateT / s._curseTwitchDur)
          const jt = state.clock.elapsedTime
          s._curseJX = Math.sin(jt * 47.3 + seed * 1.7) * 0.05 * k
          s._curseJY = Math.sin(jt * 53.1 + seed * 2.3) * 0.035 * k
          s._curseJZ = Math.sin(jt * 61.7 + seed * 3.1) * 0.05 * k
          if (s._curseStateT >= s._curseTwitchDur) {
            // DESCARGA: kick + flash. Forces más bajos que antes (1.0-1.8)
            // Mid-range entre la versión hiperactiva y la quieta.
            const ang = Math.random() * Math.PI * 2
            const force = 1.4 + Math.random() * 1.0
            s.vel.x += Math.cos(ang) * force
            s.vel.z += Math.sin(ang) * force
            s.vel.y += 0.7 + Math.random() * 0.7
            const sp = Math.hypot(s.vel.x, s.vel.z)
            const MAX_CURSE_SPEED = 4.0
            if (sp > MAX_CURSE_SPEED) {
              const kk = MAX_CURSE_SPEED / sp
              s.vel.x *= kk
              s.vel.z *= kk
            }
            s._curseFlash = 0.18
            // Reset — re-roll TANTO calmDur como twitchDur (si no, queda con
            // los valores del primer ciclo y deja de variar entre brotes).
            s._curseState = 'calm'
            s._curseStateT = 0
            s._curseCalmDur = 2.0 + Math.random() * 1.8
            s._curseTwitchDur = 0.4 + Math.random() * 0.25
          }
        }
        if (s._curseFlash && s._curseFlash > 0) s._curseFlash = Math.max(0, s._curseFlash - dt)

        // LEASH: si el orb se aleja >18u del centro, le aplicamos drag
        // tangencial hacia adentro para "recogerlo" suavemente. Mucho menor
        // que un respawn — el player aún lo siente físico. Solo afecta a la
        // velocidad outward, no a la inward (no se atora si quieres llevarlo).
        const LEASH_R = 18
        const distXZ = Math.hypot(s.pos.x, s.pos.z)
        if (distXZ > LEASH_R) {
          const nx = -s.pos.x / distXZ
          const nz = -s.pos.z / distXZ
          // Dot del velocity con el vector hacia centro (positivo = ya va hacia centro).
          const vDotIn = s.vel.x * nx + s.vel.z * nz
          if (vDotIn < 0.5) {
            // Push suave hacia centro proporcional a cuánto se pasó del límite.
            const pull = Math.min(1.5, (distXZ - LEASH_R) * 0.4)
            s.vel.x += nx * pull * dt * 6
            s.vel.z += nz * pull * dt * 6
          }
        }
      }

      // ── ESFERA DORADA: inestable, se escapa (Oscar) ──
      // De vez en cuando da un saltito a un lado y, si Skulley ya está encima,
      // se hace a un lado. Primero brincaba cada medio segundo y huía desde
      // lejos: Oscar no la pudo alcanzar ("es inalcanzable"), así que los
      // movimientos son esporádicos y cortos. Después de un toque del jugador
      // se deja llevar un rato, para que una buena patada la lleve a donde
      // apuntaste. Si se aleja del centro sin que nadie la toque, regresa.
      if (s._dorada && !s._isDragging) {
        const tocada = s._toque && ahoraS - s._toque.at < 1.2
        s._doradaSalto = (s._doradaSalto || 0) - dt
        s._doradaHuye = (s._doradaHuye || 0) - dt
        if (!tocada && s._onFloor) {
          if (s._doradaSalto <= 0) {
            const ang = Math.random() * Math.PI * 2
            const fuerza = 1.2 + Math.random() * 1
            s.vel.x += Math.cos(ang) * fuerza
            s.vel.z += Math.sin(ang) * fuerza
            s.vel.y += 0.5 + Math.random() * 0.4
            s._doradaSalto = 1.6 + Math.random() * 1.4
          }
          const p = player?.position
          if (p && s._doradaHuye <= 0) {
            const hx = s.pos.x - p.x
            const hz = s.pos.z - p.z
            const hd = Math.hypot(hx, hz)
            if (hd < 1.8 && hd > 1e-3) {
              const fuerza = 1.6 + Math.random() * 0.8
              s.vel.x += (hx / hd) * fuerza
              s.vel.z += (hz / hd) * fuerza
              s.vel.y += 0.6
              s._doradaHuye = 1.8
            }
          }
          const dxz = Math.hypot(s.pos.x, s.pos.z)
          if (dxz > 12) {
            s.vel.x -= (s.pos.x / dxz) * dt * 3
            s.vel.z -= (s.pos.z / dxz) * dt * 3
          }
          const sp = Math.hypot(s.vel.x, s.vel.z)
          if (sp > 3.5) {
            s.vel.x *= 3.5 / sp
            s.vel.z *= 3.5 / sp
          }
        }
        // Los últimos segundos parpadea: se va a ir.
        if (s._dorada.hastaMs - gameElapsedMs() < DORADA.aviso * 1000) {
          s._visible = Math.floor(performance.now() / 140) % 2 === 0
        }
      }

      // Out-of-bounds: los orbs normales respawnean a 55u del centro. Los
      // ORBS CURSED (antimatter o purified) NO tienen límite — pueden ir a
      // cualquier parte del escenario. Solo respawnean cuando entran a un
      // portal.
      if (!s._isCursed) {
        const dCenter2 = s.pos.x * s.pos.x + s.pos.z * s.pos.z
        if (dCenter2 > MAX_CENTER_DIST * MAX_CENTER_DIST) {
          respawnAtCenter(s)
          // Reaparece en el centro: que el barrido no lo tome como un viaje.
          s._px = s.pos.x
          s._pz = s.pos.z
          continue
        }
      }

      if (player) {
        const p = player.position
        const dx = s.pos.x - p.x
        const dz = s.pos.z - p.z
        const dist2 = dx * dx + dz * dz
        const minDist = s.radius + PLAYER_RADIUS
        if (dist2 < minDist * minDist) {
          const dist = Math.max(1e-4, Math.sqrt(dist2))
          const nx = dx / dist
          const nz = dz / dist
          const pen = minDist - dist
          s.pos.x += nx * pen
          s.pos.z += nz * pen
          // Si la orb golpeada es CURSED: refrescar timestamp de interacción.
          // El user usó su personaje para empujarla → cualquier contacto con
          // otras orbs dentro de los próximos CURSED_USER_ACTIVE_WINDOW_S
          // taintea a esas orbs (cubre el caso "preparo la cursed con el
          // cuerpo y dejo que sus kicks la lleven al target").
          if (s._isCursed) s._userInteractedAt = state.clock.elapsedTime
          // Empujada con el cuerpo: una esfera que va así no hace carambolas. Una
          // recién pateada que sigue pegada al cuerpo conserva su patada.
          const ahoraT = performance.now() / 1000
          if (!(s._toque && s._toque.tipo === 'patada' && ahoraT - s._toque.at < 0.4)) {
            s._toque = { tipo: 'empuje', kick: null, at: ahoraT }
          }
          const playerSpeed = Math.min(playerVelRef.current.length(), 8)
          const playerPush = THREE.MathUtils.clamp(playerSpeed * PLAYER_PUSH_K, 0, 2.0)
          const impulseBase = (IMPULSE_BASE + playerPush) * THREE.MathUtils.clamp(0.6 + (0.5 / Math.max(0.18, s.radius)), 0.6, 3.0)
          const sizeBoost = (s.radius <= 0.30) ? 2.0 : 1.0
          const impulse = impulseBase * sizeBoost
          s.vel.x += nx * impulse
          s.vel.z += nz * impulse
          const vpx = playerVelRef.current.x
          const vpz = playerVelRef.current.z
          const vDotN = vpx * nx + vpz * nz
          let tx = vpx - vDotN * nx
          let tz = vpz - vDotN * nz
          const tLen = Math.hypot(tx, tz)
          if (tLen > 1e-3) {
            tx /= tLen; tz /= tLen
            const tangImpulse = playerSpeed * TANGENTIAL_PUSH_K * sizeBoost
            s.vel.x += tx * tangImpulse
            s.vel.z += tz * tangImpulse
          }
          const maxXZ = 6.5
          const xzSpeed = Math.hypot(s.vel.x, s.vel.z)
          if (xzSpeed > maxXZ) {
            const k = maxXZ / xzSpeed
            s.vel.x *= k
            s.vel.z *= k
          }
        }
      }
    }

    // Sphere-to-sphere collisions
    const arr = orbsRef.current
    const tNowFrame = state.clock.elapsedTime
    for (let i = 0; i < arr.length && !congeladas; i++) {
      for (let j = i + 1; j < arr.length; j++) {
        const a = arr[i]
        const b = arr[j]
        // Orb comido/cooldown o esperando su oleada: inerte e invisible → ni colisión ni taint.
        if (a._thunderHidden || b._thunderHidden || a._inactiva || b._inactiva) continue
        let dx = a.pos.x - b.pos.x
        let dz = a.pos.z - b.pos.z
        const rSum = a.radius + b.radius
        let dist2 = dx * dx + dz * dz
        if (dist2 > rSum * rSum) {
          // Anti-túnel: si en este frame se cruzaron sin quedar encimadas,
          // se regresan las dos al instante en que se tocaron.
          if (a._px === undefined || b._px === undefined) continue
          const rx0 = a._px - b._px
          const rz0 = a._pz - b._pz
          const tc = sweptContactT(rx0, rz0, dx - rx0, dz - rz0, rSum)
          if (tc < 0) continue
          a.pos.x = a._px + (a.pos.x - a._px) * tc
          a.pos.z = a._pz + (a.pos.z - a._pz) * tc
          b.pos.x = b._px + (b.pos.x - b._px) * tc
          b.pos.z = b._pz + (b.pos.z - b._pz) * tc
          dx = a.pos.x - b.pos.x
          dz = a.pos.z - b.pos.z
          dist2 = dx * dx + dz * dz
        }

        // === TAINT por contacto con cursed ===
        // Evalúa SIEMPRE en overlap, ANTES del skip de impulse para drag.
        // Esto asegura que aunque el cursed esté siendo arrastrado (skip
        // físico), el contacto con otras orbs se registra como cheat.
        //
        // Regla: si la cursed está "user-active" (currently dragging O
        // dentro de CURSED_USER_ACTIVE_WINDOW_S desde la última interacción
        // del user con ella: drag o body push), CUALQUIER contacto con
        // otras orbs taintea a la otra. Sin threshold de velocidad — basta
        // con tocarse mientras el user la usa o acaba de usarla.
        //
        // Fuera de la ventana user-active (movimiento puramente autónomo
        // sin intervención reciente), los toques NO taintean → la cursed
        // puede vagar libremente sin generar falsos positivos.
        const aCursed = !!a._isCursed
        const bCursed = !!b._isCursed
        if (aCursed && !bCursed) {
          const active = a._isDragging || ((tNowFrame - (a._userInteractedAt || -999)) < CURSED_USER_ACTIVE_WINDOW_S)
          if (active) b._taintedByCursedAt = tNowFrame
        } else if (bCursed && !aCursed) {
          const active = b._isDragging || ((tNowFrame - (b._userInteractedAt || -999)) < CURSED_USER_ACTIVE_WINDOW_S)
          if (active) a._taintedByCursedAt = tNowFrame
        }

        // Skip impulse para orbs arrastrados — preserva la UX del drag
        // (la dragged sigue tracking el pointer sin recibir collision push).
        if (a._isDragging || b._isDragging) continue
        // Una pasa volando por encima de la otra: no se empujan.
        if (orbsApartInHeight(a.pos.y, b.pos.y, rSum)) continue

        {
          const dist = Math.max(1e-5, Math.sqrt(dist2))
          let nx = dx / dist
          let nz = dz / dist
          const overlap = rSum - dist
          const half = overlap * 0.5
          a.pos.x += nx * half
          a.pos.z += nz * half
          b.pos.x -= nx * half
          b.pos.z -= nz * half
          // Mismo choque que la predicción de la patada (orbPhysics):
          // tipo billar, la golpeada se lleva casi toda la energía.
          const contra = (b.vel.x - a.vel.x) * nx + (b.vel.z - a.vel.z) * nz
          if (resolveOrbHit(a, b, nx, nz) && contra > SUENA_CHOQUE) {
            playOrbHit(Math.min(1, (contra - SUENA_CHOQUE) / 12), Math.min(a.radius, b.radius), dondeSuena(a))
          }
          // Carambola: la que venía de una patada (o de otra carambola) le pasa la
          // jugada a la que golpea, si su toque es más viejo.
          if (contra > CARAMBOLA_CHOQUE) {
            const ahora = performance.now() / 1000
            const deJugada = (tq) => tq && (tq.tipo === 'patada' || tq.tipo === 'carambola') && ahora - tq.at < TOQUE_S
            // Se decide con los toques de antes del choque: si no, la golpeada
            // le devolvería la carambola a la que la golpeó.
            const ta = a._toque
            const tb = b._toque
            const pasa = (deToque, a2, suToque) => {
              if (!deJugada(deToque) || a2._isCursed) return
              if (suToque && suToque.at >= deToque.at) return
              a2._toque = { tipo: 'carambola', kick: deToque.kick, at: ahora }
            }
            pasa(ta, b, tb)
            pasa(tb, a, ta)
          }
        }
      }
    }

    // Portal capture (optimized — no object creation)
    // Uses a dwell timer so sphere-to-sphere micro-bounces inside a portal
    // don't prevent capture indefinitely.
    if (portals && portals.length && !congeladas) {
      const SPEED_STOP = 0.06
      const DWELL_CAPTURE_TIME = 0.3 // seconds inside portal zone before force-capture
      const portalRad = portalRadius
      for (let i = orbsRef.current.length - 1; i >= 0; i--) {
        const s = orbsRef.current[i]
        if (s._isDragging) continue // Skip capture while being dragged
        if (s._thunderHidden) continue // orb comido/cooldown: no captura ni rayo
        if (s._inactiva) continue // esperando su oleada
        if (s.spawnCooldown && s.spawnCooldown > 0) continue

        let nearest = null
        let bestD2 = Infinity
        for (const p of portals) {
          const dx = s.pos.x - (p.position?.[0] || 0)
          const dz = s.pos.z - (p.position?.[2] || 0)
          const d2 = dx * dx + dz * dz
          if (d2 < bestD2) { bestD2 = d2; nearest = p }
        }
        if (!nearest) continue
        const d = Math.sqrt(bestD2)
        // La dorada cuenta aunque vaya brincando bajito: no se queda quieta nunca.
        const alturaZona = s._dorada ? 0.6 : 0.02
        const inZone = d <= Math.max(0.1, portalRad - s.radius * 0.5) && s.pos.y <= (GROUND_Y + s.radius + alturaZona)

        if (inZone) {
          s.portalDwellTime = (s.portalDwellTime || 0) + dt
        } else {
          s.portalDwellTime = 0
          continue
        }

        // La dorada entra en cuanto toca el portal, pero solo si la llevó el
        // jugador; si llegó sola, el portal la escupe.
        if (s._dorada) {
          if (!jugando) continue
          const tocadaPorJugador = s._toque && ahoraS - s._toque.at < DORADA_TOQUE_S
          if (!tocadaPorJugador) {
            const ex = s.pos.x - nearest.position[0]
            const ez = s.pos.z - nearest.position[2]
            const ed = Math.max(1e-3, Math.hypot(ex, ez))
            s.vel.x = (ex / ed) * 5
            s.vel.z = (ez / ed) * 5
            s.vel.y = 3
            s.portalDwellTime = 0
            playDoradaNo()
            continue
          }
        }

        const speed = s.vel.length()
        const isCursed = s._isCursed
        // La OFRENDA SAGRADA: mientras section6 siga BLOQUEADO, CUALQUIER esfera
        // corrupta (antimateria roja O purificada morada) entregada al portal
        // SKULLEYGLYPH cuenta como tributo. Cubre el caso borde donde una ofrenda
        // previa convirtió la esfera a purified pero el unlock no se guardó (sin
        // esto el usuario quedaba atorado sin esfera roja). Post-unlock, la
        // purified ya NO ofrenda → invoca rayos como siempre.
        // El portal de SKULLEYGLYPH ya no se abre con la esfera corrupta: solo con la cinemática del final de la
        // ofrenda (Oscar, 2026-11-26). Ahí la corrupta suelta su rayo como en cualquier portal.
        const isOffering = false
        // en la cinemática del final tampoco: su trueno se oía encima del soliloquio (Oscar, 2026-11-26)
        if ((sinRayo || cine.activo) && isCursed && !isOffering) continue
        // La ofrenda se captura AL INSTANTE — sin exigir que vaya lenta ni que
        // repose: si la avientas con fuerza igual cuenta el tributo.
        if (!isOffering && !s._dorada && speed > SPEED_STOP && s.portalDwellTime < DWELL_CAPTURE_TIME) continue

        // === DETERMINAR CASO ===
        // Rayo: cursed (antimatter o purified) hitting cualquier portal EXCEPTO
        // la ofrenda sagrada. La purified invoca rayos en TODOS los portales.
        const triggerLightning = isCursed && !isOffering
        // Acierto: su color, o cualquiera durante la fiebre. La dorada siempre.
        const mismoColor = (nearest.color || '').toLowerCase() === (s.color || '').toLowerCase()
        const acierto = !!s._dorada || mismoColor || (jugando && !isCursed && enFiebre())
        const px0 = nearest.position[0]
        const pz0 = nearest.position[2]

        // === SCORING + DETECCIÓN DE CHEAT ===
        if (jugando && s._dorada) {
          const r = capturar({ base: DORADA.puntos, tamano: 'chica' })
          scoreStore.add(r.puntos)
          recordCapture(DORADA.puntos, 0)
          addPopup(px0, GROUND_Y + 2.6, pz0, `+${r.puntos}`, DORADA.color, 1.9, 1.8)
          playDoradaAtrapada()
          if (r.subioMult) playSubeRacha(r.mult)
          if (r.fiebre) playFiebre()
          s._wasDragged = false
          s._taintedByCursedAt = 0
        } else if (jugando) {
          if (!isCursed) {
            // Lo que vale por tamaño (100 / 30 / 5) y, si entró bien, si fue
            // carambola o si el portal está en llamas (lib/juegoEsferas.js).
            const tam = tamanoDe(s.radius)
            const base = acierto ? PUNTOS[tam] : -PUNTOS[tam]
            const tq = s._toque && ahoraS - s._toque.at < TOQUE_S ? s._toque : null
            let banderas = 0
            if (acierto && tq?.tipo === 'carambola') banderas |= BANDERA.carambola
            if (acierto && portalEnLlamas() === nearest.id) banderas |= BANDERA.fuego
            const r = capturar({ base, banderas, tamano: tam })
            scoreStore.add(r.puntos)
            recordCapture(base, banderas)

            const popupText = `${r.puntos > 0 ? '+' : ''}${r.puntos}`
            const popupColor = r.puntos > 0 ? '#f5ff00' : '#ef4444'
            const escala = r.puntos > 0 ? 1 + (r.mult - 1) * 0.18 + (banderas ? 0.25 : 0) : 1
            addPopup(px0, GROUND_Y + 2.6, pz0, popupText, popupColor, escala, 1.2 + (escala - 1))
            if (banderas & BANDERA.carambola) {
              addPopup(px0, GROUND_Y + 3.5, pz0, '¡CARAMBOLA!', '#22e3ff', 1.5, 1.6)
              playCarambola()
            }
            // Dos (o tres) esferas de la misma patada: doblete.
            if (acierto && tq?.kick && (tq.tipo === 'patada' || tq.tipo === 'carambola')) {
              const mapa = capturasPorPatadaRef.current
              const n = (mapa.get(tq.kick) || 0) + 1
              mapa.set(tq.kick, n)
              if (n >= 2) {
                addPopup(px0, GROUND_Y + 4.4, pz0, n >= 3 ? '¡TRIPLETE!' : '¡DOBLETE!', '#ff4fd8', 1.6, 1.8)
                playDoblete()
                avisoJuego('doblete', { n })
              }
            }
            if (r.subioMult) playSubeRacha(r.mult)
            if (r.rompioRacha) playRompeRacha()
            if (r.fiebre) playFiebre()

            // Cheat detection: (1) la esfera fue arrastrada por el user, o
            // (2) fue TAINTED por contacto con la cursed (player usó la
            // cursed como herramienta para empujarla). La ventana TAINT_WINDOW_S
            // perdona contactos viejos para evitar penalties por accidente.
            const tNow = state.clock.elapsedTime
            const tainted = s._taintedByCursedAt && (tNow - s._taintedByCursedAt) < TAINT_WINDOW_S
            if (s._wasDragged || tainted) {
              s._wasDragged = false
              s._taintedByCursedAt = 0
              try { if (onCheatCapture) onCheatCapture() } catch { }
            }
          } else {
            // CURSED: NO da puntos, NO penaliza el drag. Es la única esfera
            // que el user puede mover con la mano libremente — su propósito
            // es invocar al rayo, no scorear.
            s._wasDragged = false
            s._taintedByCursedAt = 0
          }
        } else {
          s._wasDragged = false
          s._taintedByCursedAt = 0
        }

        // La corrupta ya tiene su rayo.
        if (!isCursed) {
          playOrbPortal(acierto, s.radius, dondeSuena(s))
        }

        // === EXPLOSIÓN DE PARTÍCULAS ===
        let explosionColor
        if (isCursed) {
          // Cursed: explota en su propio color (rojo o púrpura) — lectura
          // mística, no scoring.
          explosionColor = s.color || '#10b981'
        } else if (jugando) {
          const enColor = s._dorada ? DORADA.color : (enFiebre() ? FIEBRE.color : s.color)
          explosionColor = acierto ? (enColor || '#10b981') : '#ef4444'
        } else {
          explosionColor = s.color || '#10b981'
        }
        // Las esferas normales estallan como cómic, en el idioma de la explosión del
        // láser (pedido de Oscar: el humo de puntitos se veía austero). La corrupta se
        // queda con sus partículas: lo suyo es el rayo.
        if (isCursed) {
          addParticles(
            nearest.position[0],
            GROUND_Y + s.radius * 0.8,
            nearest.position[2],
            explosionColor,
            PARTICLES_PER_EXPLOSION
          )
        } else {
          portalBurstRef.current?.burst(
            [nearest.position[0], GROUND_Y, nearest.position[2]],
            explosionColor,
            s.radius,
            portalRadius,
          )
        }

        // === OFRENDA / NOTIFICACIÓN AL PADRE ===
        if (isOffering) {
          // OFRENDA SAGRADA: antimatter → section6. Marcamos _isPurified=true
          // ANTES del respawn → el orb persiste con color púrpura por siempre.
          s._isPurified = true
          try {
            if (typeof onOfferingDelivered === 'function' && nearest.id) {
              onOfferingDelivered(nearest.id, s.color)
            }
          } catch {}
        } else if (!isCursed) {
          // Orbs normales matching su portal: notifica al padre (puede ser
          // usado por otras secciones para sus propios unlocks futuros).
          const matchColor = (nearest.color || '').toLowerCase() === (s.color || '').toLowerCase()
          try {
            if (matchColor && typeof onOfferingDelivered === 'function' && nearest.id) {
              onOfferingDelivered(nearest.id, s.color)
            }
          } catch {}
        }

        // Captura de orbe NORMAL (cualquier color) → evento para el unlock de
        // Oil (2 colores distintos al mismo portal). `boltKnocked` indica si la
        // esfera fue empujada por el shockwave del rayo recientemente — Oil SOLO
        // cuenta esas (no las que arrastras/empujas a mano). Corre también en
        // modo libre (no gated por gameActive).
        if (!isCursed && !s._dorada && nearest.id) {
          const boltKnocked = !!s._boltKnockedAt && (performance.now() - s._boltKnockedAt) < 6000
          try {
            window.dispatchEvent(new CustomEvent('orb-captured', {
              detail: { portalId: nearest.id, color: s.color || '', boltKnocked },
            }))
          } catch { }
        }

        // === RESPAWN ===
        if (isOffering) {
          // Conversión a purified: respawn con PURIFIED_COLOR fijo.
          respawnAtCenter(s, { keepColor: PURIFIED_COLOR })
        } else if (triggerLightning) {
          // Cursed hitting portal (no-ofrenda): mantiene su color actual
          // (rojo si antimatter, púrpura si purified).
          respawnAtCenter(s, { keepColor: s.color })
        } else if (s._dorada) {
          quitarDorada(s, false)
        } else {
          respawnAtCenter(s)
        }

        if (triggerLightning) {
          const strikeX = s.pos.x
          const strikeY = s.pos.y
          const strikeZ = s.pos.z
          // Donde el rayo pega en el piso estalla como cómic, igual que los
          // portales pero más grande y en el azul del rayo (pedido de Oscar).
          portalBurstRef.current?.burst([strikeX, GROUND_Y, strikeZ], BOLT_BURST_COLOR, 0.8, 3.2)

          // Shockwave: empuja a TODOS los otros orbs cercanos hacia afuera.
          // El orb antimatter no se toca (skip `other === s`).
          const blastR = 5.5
          const blastStrength = 15.0
          for (const other of orbsRef.current) {
            if (other === s) continue
            const dx = other.pos.x - strikeX
            const dz = other.pos.z - strikeZ
            const d2 = dx * dx + dz * dz
            if (d2 > blastR * blastR || d2 < 0.0001) continue
            const d = Math.sqrt(d2)
            const nx = dx / d, nz = dz / d
            const falloff = 1.0 - d / blastR
            other.vel.x += nx * blastStrength * falloff
            other.vel.z += nz * blastStrength * falloff
            other.vel.y += 3.5 * falloff
          }

          // Evento global para que la escena renderice el LightningBolt y
          // reproduzca el thunder. Adicionalmente, el `bolt-strike` dispara
          // el flash overlay que ya usa el easter egg → ambos bolts duran
          // exactamente lo mismo visualmente.
          try {
            window.dispatchEvent(new CustomEvent('antimatter-orb-strike', {
              detail: { x: strikeX, y: strikeY, z: strikeZ },
            }))
            window.dispatchEvent(new CustomEvent('bolt-strike', {
              detail: { at: performance.now() },
            }))
          } catch {}
        }
      }
    }

    // ============= IMPERATIVE VISUAL SYNC =============
    // Update every orb's Three.js objects directly each frame so the visual
    // always matches the physics data (position, scale, color, visibility).
    // This prevents the desync where a respawned sphere keeps its old visual
    // size while scoring uses the new radius.
    // En la fiebre todas las esferas se ven del color de la fiebre (su color de
    // verdad sigue ahí para cuando acabe); la dorada siempre se ve dorada.
    const fiebreVisual = jugando && enFiebre()
    const colorVisto = (s) => (s._dorada ? DORADA.color : (fiebreVisual && !s._isCursed ? FIEBRE.color : s.color))
    for (let i = 0; i < orbsRef.current.length; i++) {
      const s = orbsRef.current[i]
      const grp = orbGroupsRef.current[i]
      if (!grp) continue
      // Cursed: jitter visual (no toca la física para no romper colisiones)
      // y flash de escala al kick. Solo si NO se está arrastrando.
      const cursed = s._isCursed && !s._isDragging
      const jx = cursed ? (s._curseJX || 0) : 0
      const jy = cursed ? (s._curseJY || 0) : 0
      const jz = cursed ? (s._curseJZ || 0) : 0
      grp.position.set(s.pos.x + jx, s.pos.y + jy, s.pos.z + jz)
      grp.visible = !!s._visible
      // children[0] = mesh, children[1] = hitbox. La luz está en OrbLightRig.
      const mesh = grp.children[0]
      if (mesh) {
        // Flash de escala — easeOut sobre 0.18s. Boost máx ~1.35x.
        const flashT = cursed && s._curseFlash ? Math.max(0, s._curseFlash) / 0.18 : 0
        const flashBoost = 1.0 + flashT * 0.35
        // La dorada late: inestable también a la vista.
        const late = s._dorada ? 1 + Math.sin(performance.now() * 0.012) * 0.14 : 1
        mesh.scale.setScalar(Math.max(0.01, s.radius * flashBoost * late))
        if (mesh.material && mesh.material.emissive) {
          // NEÓN: color (diffuse) se mantiene NEGRO permanente — ver material
          // del orb. Solo el emissive cambia al color del orb. Si esto se
          // sincronizara al color de la esfera, el IBL volvería a blanquear.
          _tempColor.set(colorVisto(s))
          if (!mesh.material.emissive.equals(_tempColor)) {
            mesh.material.emissive.copy(_tempColor)
          }
        }
      }
      const light = lightRigRef?.current?.children[i]
      if (light) {
        _tempColor.set(colorVisto(s))
        if (!light.color.equals(_tempColor)) light.color.copy(_tempColor)
        light.position.copy(grp.position)
        light.intensity = s._visible ? ORB_LIGHT_INTENSITY : 0
      }
      // Hitbox (children[1]): scale separado del orb visual.
      // Radio efectivo en mundo = max(s.radius * 1.5, 0.42) → orbs chicos
      // (0.18 radio) reciben hitbox de 0.42 (>2x área para drag fácil).
      // Orbs grandes (0.55) reciben 0.825 (1.5x).
      const hitbox = grp.children[1]
      if (hitbox) hitbox.scale.setScalar(Math.max(s.radius * 1.5, 0.42))

      // Aura antimateria/purified — visible para CUALQUIER orb cursed
      // (antimatter rojo o purified púrpura). El color del aura sigue al
      // color del orb → aura roja pre-unlock, aura púrpura post-unlock.
      const aura = orbAurasRef.current[i]
      if (aura) {
        // La dorada lleva el aura de la corrupta en dorado: el mismo programa, ya
        // compilado, así que no recompila nada al aparecer.
        aura.setVisible((!!s._isCursed || !!s._dorada) && !!s._visible)
        aura.setRadius(s.radius)
        aura.setColor(s._dorada ? DORADA.color : s.color)
      }
    }

    // Thunder reticle: sigue el cursor proyectado al suelo mientras armado.
    const reticle = reticleRef.current
    if (reticle) {
      if (thunderArmedRef.current) {
        _dragRaycaster.setFromCamera(reticleNDCRef.current, camera)
        if (_dragRaycaster.ray.intersectPlane(_groundPlane, _tempVec3)) {
          reticle.position.set(_tempVec3.x, 0.02, _tempVec3.z)
          reticle.rotation.x = -Math.PI / 2
          reticle.rotation.z += dt * 1.3
          reticle.scale.setScalar(1 + Math.sin(performance.now() * 0.006) * 0.1)
          if (!reticle.visible) reticle.visible = true
        }
      } else if (reticle.visible) {
        reticle.visible = false
      }
    }

    // Update popups (pre-allocated pool — imperative update, no re-renders)
    const popupPool = popupPoolRef.current
    if (popupPool) {
      for (let i = 0; i < popupPool.length; i++) {
        const p = popupPool[i]
        const sprite = popupSpritesRef.current?.[i]
        const mat = popupMaterialsRef.current?.[i]

        if (p.active) {
          p.ttl -= dt
          p.y += dt * 0.8 // Float up gently
          p.opacity = Math.max(0, Math.min(1, (p.ttl / (p.vida || 1.2)) * 1.6))

          // Imperative update (no React props)
          if (sprite) {
            sprite.position.set(p.x, p.y, p.z)
            sprite.scale.set(2.5 * (p.escala || 1), 1.25 * (p.escala || 1), 1)
            sprite.visible = true
          }
          if (mat) {
            mat.opacity = p.opacity
            // Update texture if changed
            const tex = getPopupTexture(p.text, p.color)
            if (mat.map !== tex) mat.map = tex
          }

          if (p.ttl <= 0) {
            p.active = false
            if (sprite) sprite.visible = false
            if (mat) mat.opacity = 0
          }
        } else {
          // Ensure inactive sprites are hidden
          if (sprite && sprite.visible) sprite.visible = false
        }
      }
    }

    // Update particles (ring buffer — full scan)
    // Always scan the entire capacity to guarantee no particle is ever missed,
    // even after the ring buffer head wraps around. 1200 float comparisons per
    // frame is negligible (~0.01ms).
    const pool = particlePoolRef.current
    if (pool && pool.count > 0) {
      const gravity = 9.8 * 0.8
      const drag = 0.996
      const cap = pool.capacity

      let activeCount = 0
      for (let i = 0; i < cap; i++) {
        if (pool.lifetimes[i] <= 0) continue

        const i3 = i * 3

        // Update physics
        pool.velocities[i3 + 1] -= gravity * dt
        pool.velocities[i3] *= drag
        pool.velocities[i3 + 2] *= drag

        pool.positions[i3] += pool.velocities[i3] * dt
        pool.positions[i3 + 1] += pool.velocities[i3 + 1] * dt
        pool.positions[i3 + 2] += pool.velocities[i3 + 2] * dt

        pool.lifetimes[i] -= dt

        if (pool.lifetimes[i] > 0) activeCount++
      }
      pool.count = activeCount
    }

    // Update particle geometry (only if particles are active)
    if (partGeoRef.current && pool && pool.count > 0) {
      const geo = partGeoRef.current
      const posArr = geo.attributes.position.array
      const colArr = geo.attributes.color.array
      const cap = pool.capacity

      // Compact live particles to first slots of render buffer
      let writeIdx = 0
      for (let i = 0; i < cap && writeIdx < PART_CAP; i++) {
        if (pool.lifetimes[i] <= 0) continue

        const i3 = i * 3
        const w3 = writeIdx * 3

        posArr[w3] = pool.positions[i3]
        posArr[w3 + 1] = pool.positions[i3 + 1]
        posArr[w3 + 2] = pool.positions[i3 + 2]

        colArr[w3] = pool.colors[i3]
        colArr[w3 + 1] = pool.colors[i3 + 1]
        colArr[w3 + 2] = pool.colors[i3 + 2]

        writeIdx++
      }

      geo.setDrawRange(0, writeIdx)
      geo.attributes.position.needsUpdate = true
      geo.attributes.color.needsUpdate = true
    } else if (partGeoRef.current) {
      // No particles — hide all
      partGeoRef.current.setDrawRange(0, 0)
    }
  })

  // Particle geometry with pre-allocated buffers
  // Init with 1 off-screen dummy point to force initial GPU upload
  // El contorno de las esferas con el estilo de la tinta de los personajes (TINTA en contornoPantalla.js): grosor fijo
  // en pantalla, temblor y desvanecido a lo lejos. Uno para todas; se mide cada cuadro.
  const tintaOrbes = useMemo(() => crearUniformTinta(), [])
  const orbOutlineMat = useMemo(() => makeHullTinta(tintaOrbes), [tintaOrbes])
  useEffect(() => () => { try { orbOutlineMat.dispose() } catch { } }, [orbOutlineMat])
  // Sin esferas, sus luces se apagan pero se quedan en la escena (OrbLightRig).
  useEffect(() => () => {
    try { lightRigRef?.current?.children.forEach((l) => { l.intensity = 0 }) } catch { }
  }, [lightRigRef])

  const particleGeometry = useMemo(() => {
    const geo = new THREE.BufferGeometry()
    const positions = new Float32Array(PART_CAP * 3)
    const colors = new Float32Array(PART_CAP * 3)
    // Off-screen dummy point for prewarm
    positions[0] = 0
    positions[1] = -1000
    positions[2] = 0
    colors[0] = 1
    colors[1] = 1
    colors[2] = 1
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    geo.setDrawRange(0, 1) // Render 1 dummy point to compile shader
    return geo
  }, [])

  return (
    <group ref={(n) => { groupRef.current = n; if (typeof ref === 'function') ref(n); else if (ref) ref.current = n }}>
      {/* Spheres — visuals updated imperatively in useFrame (see IMPERATIVE VISUAL SYNC) */}
      {orbsRef.current.map((s, i) => (
        <group key={i} ref={(g) => { if (g) orbGroupsRef.current[i] = g }}>
          <mesh
            castShadow={false}
            receiveShadow={false}
          >
            <sphereGeometry args={[1, 24, 24]} />
            {/* Look NEÓN ESFÉRICO (WoW Legion / toxic green):
                - color={'#000000'}: diffuse negro → el IBL no contamina con
                  luz blanca. Sin esto los orbs se iban a cream pastel.
                - emissive={s.color} con emissiveIntensity 1.0: vive en zona
                  donde ACES preserva chroma. El multiplicador de neonOrb
                  amplifica esto al centro (1.0 * 1.8 = 1.8 hot) y lo reduce
                  al rim (1.0 * 0.45 = 0.45 oscuro).
                - roughness=1.0: mata el specular highlight blanco del IBL.
                - applyNeonOrb: cuantiza el emissive por NdotV en 3 bandas
                  cell-shaded → centro caliente, rim oscuro → LECTURA ESFÉRICA
                  en vez de disco plano 2D. */}
            <meshStandardMaterial ref={(m) => { try { if (m) applyNeonOrb(m, { steps: 3, rimMul: 0.45, coreMul: 1.8, power: 1.4 }) } catch { } }} transparent opacity={1} color={'#000000'} emissive={s.color} emissiveIntensity={1.0} roughness={1.0} metalness={0.0} />
            {/* Black outline (inverted hull). Nested so it inherits the orb's
                radius scale; view-space expansion keeps the rim a constant width. */}
            <mesh material={orbOutlineMat} raycast={() => null} renderOrder={-1}>
              <sphereGeometry args={[1, 24, 24]} />
            </mesh>
          </mesh>
          {/* DRAG HITBOX invisible — sphere más grande para que orbs pequeños
              (radius 0.18) sean fáciles de agarrar. Scale se sincroniza en el
              imperative sync loop a max(s.radius * 1.5, 0.42). Tiene los
              handlers de pointer; el mesh visible queda libre de eventos
              (un solo punto de drag, sin doble-fire). */}
          <mesh
            visible={false}
            onPointerDown={(e) => handleSpherePointerDown(e, i)}
            onContextMenu={(e) => handleSphereContextMenu(e, i)}
            onPointerOver={dragEnabled ? () => { try { gl.domElement.style.cursor = 'grab' } catch { } } : undefined}
            onPointerOut={dragEnabled ? () => { try { if (!dragStateRef.current.active) gl.domElement.style.cursor = '' } catch { } } : undefined}
          >
            <sphereGeometry args={[1, 12, 12]} />
            <meshBasicMaterial transparent opacity={0} depthWrite={false} />
          </mesh>
          {/* AURA antimateria (particulas + runas SDF). Mounted siempre pero
              su visibilidad se controla en el sync loop según s._isAntimatter
              — solo el orb cuyo color matchea section6 muestra el aura. El
              radius/color se actualizan vía ref imperativo (sin re-renders)
              cada vez que respawnea con valores nuevos. */}
          <AntimatterOrbAura
            ref={(r) => { if (r) orbAurasRef.current[i] = r }}
            color={s.color}
            radius={s.radius}
            visible={false}
          />
        </group>
      ))}

      {/* Score popups — native 3D sprites (always mounted, controlled imperatively) */}
      {/* Fixed-size array of POPUP_CAP elements to avoid re-renders */}
      {Array.from({ length: POPUP_CAP }).map((_, idx) => (
        <sprite
          key={`popup-${idx}`}
          ref={(sprite) => {
            if (sprite) {
              if (!popupSpritesRef.current) popupSpritesRef.current = []
              popupSpritesRef.current[idx] = sprite
            }
          }}
          position={[0, -1000, 0]}
          scale={[2.5, 1.25, 1]}
          visible={false}
          renderOrder={100}
        >
          <spriteMaterial
            ref={(mat) => {
              if (mat) {
                if (!popupMaterialsRef.current) popupMaterialsRef.current = []
                popupMaterialsRef.current[idx] = mat
                // Pre-assign default texture to compile shader
                if (!mat.map) mat.map = getPopupTexture('+100', '#f5ff00')
              }
            }}
            transparent
            opacity={0}
            depthTest={false}
            depthWrite={false}
          />
        </sprite>
      ))}

      {/* Disintegration particles */}
      <points frustumCulled={false} renderOrder={40}>
        <primitive object={particleGeometry} ref={partGeoRef} />
        <pointsMaterial
          ref={(mat) => { particleMaterialRef.current = mat }}
          size={5}
          sizeAttenuation
          color={'#e6f0ff'}
          vertexColors
          transparent
          opacity={0.22}
          depthWrite={false}
          depthTest={true}
          blending={THREE.NormalBlending}
          map={ensureCircleTexture()}
          alphaMap={ensureCircleTexture()}
        />
      </points>

      {/* Thunder target reticle — plano sobre el piso (rotación se fija en el
          frame loop). Additive púrpura, pulsa y gira mientras está armado. */}
      <group ref={reticleRef} visible={false}>
        <mesh>
          <ringGeometry args={[0.85, 1.02, 56]} />
          <meshBasicMaterial color={'#c77dff'} transparent opacity={0.85} side={THREE.DoubleSide} blending={THREE.AdditiveBlending} depthWrite={false} />
        </mesh>
        <mesh>
          <ringGeometry args={[0.34, 0.42, 40]} />
          <meshBasicMaterial color={'#ffffff'} transparent opacity={0.8} side={THREE.DoubleSide} blending={THREE.AdditiveBlending} depthWrite={false} />
        </mesh>
        <mesh>
          <circleGeometry args={[0.08, 16]} />
          <meshBasicMaterial color={'#ffffff'} transparent opacity={0.95} side={THREE.DoubleSide} blending={THREE.AdditiveBlending} depthWrite={false} />
        </mesh>
        {[0, Math.PI / 2, Math.PI, -Math.PI / 2].map((a, k) => (
          <mesh key={k} position={[Math.cos(a) * 1.18, Math.sin(a) * 1.18, 0]} rotation={[0, 0, a]}>
            <planeGeometry args={[0.28, 0.06]} />
            <meshBasicMaterial color={'#c77dff'} transparent opacity={0.9} side={THREE.DoubleSide} blending={THREE.AdditiveBlending} depthWrite={false} />
          </mesh>
        ))}
      </group>
      {/* Runas "POWER OF GOD" que brotan del personaje al comer el orbe. */}
      <RuneBurstParticles ref={runeBurstRef} playerRef={playerRef} />
      <DomeShield ref={shieldRef} radius={ORB_PHYS.DOME_RADIUS} groundY={GROUND_Y} />
      <PortalBurst ref={portalBurstRef} />
    </group>
  )
}

export default forwardRef(HomeOrbsImpl)
