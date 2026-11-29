import React, { Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { OrbitControls } from '@react-three/drei'
import { EffectComposer } from '@react-three/postprocessing'
import * as THREE from 'three'
import CharacterNormalPass from '../fx/CharacterNormalPass.jsx'
import EdgeInkEffect from '../fx/EdgeInkEffect.jsx'
import AlienModel, { CLIPS_ALIEN, CLIPS_BUCLE } from './AlienModel.jsx'

// Visor del Unemployed Alien (alien.html, solo en desarrollo; Oscar, 2026-11-28: "primero crea un
// visualizador para poder ver las animaciones"). El alien con el toon, el contorno y la tinta del
// sitio, sus 14 clips, una línea de tiempo con el número de cuadro de Blender (30 fps, desde 0:
// el cuadro 28 aquí es el 28 de la acción en Character/UnemployedAlien.blend) y cámaras que
// siguen el cuerpo, la cara o cada mano. El número de cuadro va grande arriba para las capturas.
// Teclas: espacio reproduce o pausa, ← → un cuadro, ↑ ↓ cambian de clip.

const FPS = 30
const tinta = { current: null, scale: 1 }
const NOMBRES = {
  Idle: 'Idle', Caminar: 'Caminar', Voltear: 'Voltear', Detenerse: 'Detenerse', Saludo: 'Saludo', Hablar: 'Hablar',
  Hablar_Animado: 'Hablar animado', Hablar_Queja: 'Hablar queja', Hablar_Cuenta: 'Hablar cuenta', Encogerse: 'Encogerse',
  Risa: 'Risa', Sorpresa: 'Sorpresa', Pensar: 'Pensar', Rayo: 'Rayo',
}
// dirección de la cámara (desde lo que sigue) y distancia en altos del alien
const TOMAS = {
  frente: { dir: [0, 0.2, 1], dist: 2.4 },
  tresCuartos: { dir: [0.75, 0.25, 1], dist: 2.4 },
  atras: { dir: [0, 0.25, -1], dist: 2.4 },
  izq: { dir: [1, 0.15, 0.1], dist: 2.4 },
  der: { dir: [-1, 0.15, 0.1], dist: 2.4 },
  arriba: { dir: [0.02, 1, 0.15], dist: 2.6 },
  cara: { dir: [0, 0.05, 1], dist: 0.75, sigue: 'head' },
  manoL: { dir: [0.6, 0.3, 1], dist: 0.55, sigue: 'hand_L' },
  manoR: { dir: [-0.6, 0.3, 1], dist: 0.55, sigue: 'hand_R' },
}
const NOMBRE_TOMA = {
  frente: 'Frente', tresCuartos: 'Tres cuartos', atras: 'Atrás', izq: 'Su izquierda', der: 'Su derecha', arriba: 'Arriba',
  cara: 'Cara', manoL: 'Mano izquierda', manoR: 'Mano derecha',
}

// El tiempo del clip lo lleva el visor (cuadro exacto, pausa, velocidad); el modelo no corre su mixer.
function Reloj({ ctrlRef, estado }) {
  useFrame((_, dt) => {
    const C = ctrlRef.current
    const E = estado.current
    if (!C) return
    const a = C.acciones[E.clip]
    if (!a) return
    if (E.activa !== a) {
      C.mixer.stopAllAction()
      a.reset().play()
      a.paused = false
      E.activa = a
      E.dur = a.getClip().duration
      E.t = Math.min(E.t, E.dur)
    }
    if (E.reproduce) {
      E.t += dt * E.vel
      if (E.t > E.dur) E.t = CLIPS_BUCLE.has(E.clip) || E.repite ? E.t % E.dur : E.dur
    }
    a.time = Math.min(E.dur - 1e-4, Math.max(0, E.t))
    C.mixer.update(0)
    E.cuadro = Math.round(a.time * FPS)
    E.cuadros = Math.round(E.dur * FPS)
  })
  return null
}

// La cámara: va tras lo que sigue sin perder el ángulo que le des con el mouse.
function Camara({ ctrlRef, tomaRef }) {
  const { camera, controls } = useThree()
  const meta = useMemo(() => new THREE.Vector3(), [])
  const tmp = useMemo(() => new THREE.Vector3(), [])
  useFrame(() => {
    const C = ctrlRef.current
    const T = tomaRef.current
    if (!C || !controls) return
    const sigue = TOMAS[T.toma].sigue
    const hueso = C.escena.getObjectByName(sigue || 'hips')
    if (!hueso) return
    hueso.getWorldPosition(meta)
    if (!sigue) meta.y += C.alto * 0.08
    if (T.nueva) {
      T.nueva = false
      const t = TOMAS[T.toma]
      tmp.set(...t.dir).normalize().multiplyScalar(t.dist * C.alto)
      controls.target.copy(meta)
      camera.position.copy(meta).add(tmp)
      controls.update()
      return
    }
    tmp.copy(meta).sub(controls.target)
    controls.target.add(tmp)
    camera.position.add(tmp)
    controls.update()
  })
  return null
}

export default function VisorAlien() {
  const estado = useRef({ clip: 'Idle', t: 0, vel: 1, reproduce: true, repite: true, cuadro: 0, cuadros: 1, dur: 1, activa: null })
  const ctrlRef = useRef(null)
  const grupoRef = useRef(null)
  const tomaRef = useRef({ toma: 'tresCuartos', nueva: true })
  const [clip, setClip] = useState('Idle')
  const [toma, setToma] = useState('tresCuartos')
  const [reproduce, setReproduce] = useState(true)
  const [repite, setRepite] = useState(true)
  const [vel, setVel] = useState(1)
  const [info, setInfo] = useState({ cuadro: 0, cuadros: 1 })
  const sueltaRef = useRef(false)

  // el número de cuadro en pantalla (sin rerenderizar en cada cuadro de la escena)
  useEffect(() => {
    let id = 0
    const leer = () => {
      const E = estado.current
      setInfo((v) => (v.cuadro === E.cuadro && v.cuadros === E.cuadros ? v : { cuadro: E.cuadro, cuadros: E.cuadros }))
      id = requestAnimationFrame(leer)
    }
    id = requestAnimationFrame(leer)
    return () => cancelAnimationFrame(id)
  }, [])

  const elegirClip = (id) => { estado.current.clip = id; estado.current.t = 0; setClip(id) }
  const elegirToma = (id) => { tomaRef.current = { toma: id, nueva: true }; setToma(id) }
  const alternar = () => {
    const E = estado.current
    if (!E.reproduce && E.t >= E.dur - 1e-3) E.t = 0
    E.reproduce = !E.reproduce
    setReproduce(E.reproduce)
  }
  const irA = (cuadro) => {
    const E = estado.current
    E.reproduce = false
    setReproduce(false)
    E.t = Math.min(E.dur, Math.max(0, cuadro) / FPS)
  }
  const paso = (d) => irA(estado.current.cuadro + d)
  const ponerVel = (v) => { estado.current.vel = v; setVel(v) }
  const alternarRepite = () => { estado.current.repite = !estado.current.repite; setRepite(estado.current.repite) }

  useEffect(() => {
    const tecla = (e) => {
      if (e.target?.tagName === 'INPUT' && e.target.type !== 'range') return
      if (e.code === 'Space') { e.preventDefault(); alternar() }
      else if (e.key === 'ArrowRight') { e.preventDefault(); paso(1) }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); paso(-1) }
      else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault()
        const i = CLIPS_ALIEN.indexOf(estado.current.clip) + (e.key === 'ArrowDown' ? 1 : -1)
        elegirClip(CLIPS_ALIEN[(i + CLIPS_ALIEN.length) % CLIPS_ALIEN.length])
      }
    }
    window.addEventListener('keydown', tecla)
    return () => window.removeEventListener('keydown', tecla)
  }) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { window.__visorAlien = { estado: estado.current, irA, elegirClip, elegirToma, ctrl: ctrlRef } })

  const bucle = CLIPS_BUCLE.has(clip)
  return (
    <div style={{ position: 'fixed', inset: 0, background: '#011d8a', fontFamily: 'system-ui, sans-serif' }}>
      <Canvas dpr={[1, 2]} camera={{ fov: 30, position: [0, 1.2, 4], near: 0.02, far: 100 }} gl={{ antialias: true }}>
        <color attach="background" args={['#011d8a']} />
        <ambientLight intensity={0.55} />
        <directionalLight intensity={1.6} position={[2, 4, 3]} />
        <directionalLight intensity={0.5} position={[-3, 2, -2]} />
        <mesh rotation-x={-Math.PI / 2} position={[0, -0.001, 0]}>
          <planeGeometry args={[20, 20]} />
          <meshStandardMaterial color="#1b2fa8" roughness={1} />
        </mesh>
        <gridHelper args={[20, 80, '#3d52c8', '#2a3db8']} />
        <Suspense fallback={null}>
          <group ref={grupoRef}>
            <AlienModel ctrlRef={ctrlRef} manual />
          </group>
          <Reloj ctrlRef={ctrlRef} estado={estado} />
          <CharacterNormalPass playerRef={grupoRef} target={tinta} fixedScale />
          <EffectComposer multisampling={0}>
            <EdgeInkEffect bufferRef={tinta} thickness={1.1} strength={0.9} threshold={0.3} soft={0.16} />
          </EffectComposer>
          <Camara ctrlRef={ctrlRef} tomaRef={tomaRef} />
          <OrbitControls makeDefault enablePan={false} minDistance={0.2} maxDistance={20} />
        </Suspense>
      </Canvas>

      {/* lo que sale en la captura: qué clip, qué cuadro y desde dónde */}
      <div style={{ position: 'fixed', left: 16, top: 12, color: '#fff', textShadow: '0 2px 0 #000', pointerEvents: 'none' }}>
        <div style={{ fontSize: 40, fontWeight: 800, lineHeight: 1 }}>{NOMBRES[clip]} · cuadro {info.cuadro}</div>
        <div style={{ fontSize: 16, opacity: 0.85, marginTop: 4 }}>
          de {info.cuadros} · {bucle ? 'en bucle' : 'una vez'} · cámara: {NOMBRE_TOMA[toma]} · {vel}×
        </div>
      </div>

      <div style={{ position: 'fixed', left: 16, right: 16, bottom: 16, display: 'flex', flexDirection: 'column', gap: 10, alignItems: 'center' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, justifyContent: 'center', maxWidth: 1100 }}>
          {CLIPS_ALIEN.map((c) => (
            <button key={c} type="button" className="shop-chip" aria-pressed={clip === c} onClick={() => elegirClip(c)}>{NOMBRES[c]}</button>
          ))}
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', width: 'min(960px, 100%)' }}>
          <button type="button" className="shop-chip" onClick={() => paso(-1)} aria-label="Cuadro anterior">◀</button>
          <button type="button" className="shop-chip" aria-pressed={reproduce} onClick={alternar}>{reproduce ? 'Pausa' : 'Reproducir'}</button>
          <button type="button" className="shop-chip" onClick={() => paso(1)} aria-label="Cuadro siguiente">▶</button>
          <input
            type="range" min={0} max={info.cuadros} step={1} value={info.cuadro}
            onPointerDown={() => { sueltaRef.current = estado.current.reproduce; estado.current.reproduce = false }}
            onPointerUp={() => { if (sueltaRef.current) { estado.current.reproduce = true; setReproduce(true) } }}
            onChange={(e) => { estado.current.t = Number(e.target.value) / FPS }}
            style={{ flex: 1 }}
            aria-label="Cuadro"
          />
          {!bucle && (
            <button type="button" className="shop-chip" aria-pressed={repite} onClick={alternarRepite}>Repetir</button>
          )}
          {[0.25, 0.5, 1].map((v) => (
            <button key={v} type="button" className="shop-chip" aria-pressed={vel === v} onClick={() => ponerVel(v)}>{v === 1 ? '1×' : v === 0.5 ? '½×' : '¼×'}</button>
          ))}
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, justifyContent: 'center' }}>
          {Object.keys(TOMAS).map((t) => (
            <button key={t} type="button" className="shop-chip" aria-pressed={toma === t} onClick={() => elegirToma(t)}>{NOMBRE_TOMA[t]}</button>
          ))}
        </div>
      </div>
    </div>
  )
}
