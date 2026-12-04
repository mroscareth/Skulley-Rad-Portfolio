import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { OrbitControls } from '@react-three/drei'
import { EffectComposer, Bloom } from '@react-three/postprocessing'
import * as THREE from 'three'
import CharacterNormalPass from '../fx/CharacterNormalPass.jsx'
import EdgeInkEffect from '../fx/EdgeInkEffect.jsx'
import IconoTinta from '../ui/IconoTinta.jsx'
import { PERSONAJES, FPS } from './personajes.jsx'
import { SKINS, getSkin, localizeSkin } from '../../lib/skinRegistry.js'
import { estiloCyborg, CYBORG_ESTILO_EVENT, COLORES_MECHA } from '../../lib/paletaCyborg.js'
import { cambiarEstiloCyborg } from '../../lib/characterSkin.js'
import './visor.css'

// Visor de animaciones (idles.html, solo en desarrollo; Oscar, 2026-12-01: "que en ese
// previsualizador pueda ver las animaciones de todos los personajes"). Skulley, Argus,
// M.A.D.R.E. y el alien con el toon, el contorno y la tinta del sitio; todos sus clips, una
// línea de tiempo con el cuadro de Blender (30 fps) y cámaras que siguen el cuerpo, la cara o
// cada mano. El clip y el cuadro van grandes arriba para que salgan en las capturas, y la URL
// guarda dónde estás (?p=argus&clip=IdleComer&cuadro=124&toma=frente).
// Teclas: espacio reproduce o pausa, ← → un cuadro (con Shift, diez), Inicio / Fin, ↑ ↓ el
// clip, 1 a 4 el personaje, C la siguiente cámara, S la siguiente skin (Skulley; Oscar, 2026-12-02:
// "que nos sirva para ver las skins": el shader y las piezas de cada una, como en el sitio, ?skin=cyborg).

const tinta = { current: null, scale: 1 }
const VELOCIDADES = [[0.25, '¼×'], [0.5, '½×'], [1, '1×']]
const porId = (id) => PERSONAJES.find((p) => p.id === id) || PERSONAJES[0]
const suave = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2)

function leerUrl() {
  const q = new URLSearchParams(window.location.search)
  const cuadro = q.get('cuadro')
  return {
    p: q.get('p'), clip: q.get('clip'), cuadro: cuadro == null ? null : Number(cuadro), toma: q.get('toma'), vel: Number(q.get('vel')) || 1,
    skin: getSkin(q.get('skin')).id,
  }
}

// El reloj corre antes que los modelos (prioridad -1): lo que se ve es el cuadro del rótulo.
function Reloj({ reloj, datosRef }) {
  useFrame((_, dt) => {
    const R = reloj.current
    const clip = datosRef.current?.porId[R.clip]
    if (!clip) return
    R.dur = clip.dur
    if (R.reproduce) {
      R.libre += Math.min(dt, 0.1) * R.vel
      if (R.libre >= R.dur) R.libre = clip.bucle || R.repite ? R.libre % R.dur : R.dur
    }
    // el último cuadro sin llegar a la duración (ahí un clip de una vez se da por terminado)
    R.t = Math.min(R.dur - 1e-4, Math.max(0, R.libre))
  }, -1)
  return null
}

// La cámara sigue lo que la toma pide sin perder el ángulo que le des con el mouse; al cambiar
// de toma viaja en arco alrededor de lo que sigue (en línea recta atravesaba al personaje).
function Camara({ datosRef, tomaRef, personaje }) {
  const { camera, controls } = useThree()
  const v = useMemo(() => ({
    meta: new THREE.Vector3(), off: new THREE.Vector3(), t0: new THREE.Vector3(),
    a: new THREE.Spherical(), b: new THREE.Spherical(), s: new THREE.Spherical(),
  }), [])
  useFrame((_, dt) => {
    const D = datosRef.current
    const T = tomaRef.current
    if (!D || !controls) return
    const toma = personaje.tomas[T.toma] || personaje.tomas.tresCuartos
    const hueso = D.hueso(toma.sigue || 'cuerpo')
    if (!hueso) return
    hueso.getWorldPosition(v.meta)
    if (!toma.sigue) v.meta.y += D.alto * personaje.centroY
    if (T.nueva) {
      T.nueva = false
      v.b.setFromVector3(v.off.set(...toma.dir).normalize().multiplyScalar(toma.dist * D.alto))
      if (T.inmediata) {
        T.anim = 1
        controls.target.copy(v.meta)
        camera.position.copy(v.meta).add(v.off)
        controls.update()
        return
      }
      v.a.setFromVector3(v.off.copy(camera.position).sub(controls.target))
      v.t0.copy(controls.target)
      T.anim = 0
    }
    if (T.anim < 1) {
      T.anim = Math.min(1, T.anim + dt / 0.75)
      const e = suave(T.anim)
      let giro = v.b.theta - v.a.theta
      giro = ((giro + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI
      v.s.set(THREE.MathUtils.lerp(v.a.radius, v.b.radius, e), THREE.MathUtils.lerp(v.a.phi, v.b.phi, e), v.a.theta + giro * e)
      controls.target.lerpVectors(v.t0, v.meta, e)
      camera.position.setFromSpherical(v.s).add(controls.target)
      controls.update()
      return
    }
    v.off.copy(v.meta).sub(controls.target)
    controls.target.add(v.off)
    camera.position.add(v.off)
    controls.update()
  })
  return null
}

function Personaje({ personaje, reloj, alListo, skin }) {
  const grupoRef = useRef(null)
  const Modelo = personaje.Modelo
  return (
    <>
      <group ref={grupoRef}>
        <Suspense fallback={null}>
          <Modelo reloj={reloj} alListo={alListo} skin={skin} />
        </Suspense>
      </group>
      <CharacterNormalPass playerRef={grupoRef} target={tinta} fixedScale allMeshes={personaje.tinta === 'todo'} />
    </>
  )
}

// La línea de tiempo: se pica o se arrastra; marcas cada tanto y el número del segundo.
function Linea({ cuadro, primer, cuadros, alBuscar, alSoltar }) {
  const pistaRef = useRef(null)
  const arrastra = useRef(false)
  const total = Math.max(1, cuadros - primer)
  const cada = cuadros <= 40 ? 1 : cuadros <= 150 ? 5 : 10
  const rotulo = cuadros <= 40 ? 10 : FPS
  const marcas = []
  for (let f = Math.ceil(primer / cada) * cada; f <= cuadros; f += cada) marcas.push(f)
  const pct = ((cuadro - primer) / total) * 100
  const buscar = (e) => {
    const r = pistaRef.current.getBoundingClientRect()
    const x = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width))
    alBuscar(Math.round(primer + x * total))
  }
  return (
    <div
      className="visor-linea"
      role="slider"
      tabIndex={-1}
      aria-label="Cuadro"
      aria-valuemin={primer}
      aria-valuemax={cuadros}
      aria-valuenow={cuadro}
      onPointerDown={(e) => { arrastra.current = true; e.currentTarget.setPointerCapture(e.pointerId); buscar(e) }}
      onPointerMove={(e) => { if (arrastra.current) buscar(e) }}
      onPointerUp={(e) => { arrastra.current = false; e.currentTarget.releasePointerCapture(e.pointerId); alSoltar() }}
    >
      <div className="visor-linea__pista" ref={pistaRef}>
        <div className="visor-linea__hecho" style={{ width: `${pct}%` }} />
        {marcas.map((f) => (
          <span key={f} className={`visor-linea__marca${f % rotulo === 0 ? ' es-rotulo' : ''}`} style={{ left: `${((f - primer) / total) * 100}%` }}>
            {f % rotulo === 0 && <i>{f}</i>}
          </span>
        ))}
        <div className="visor-linea__cabeza" style={{ left: `${pct}%` }} />
      </div>
    </div>
  )
}

export default function VisorAnimaciones() {
  const inicio = useMemo(leerUrl, [])
  const [pid, setPid] = useState(porId(inicio.p).id)
  const personaje = porId(pid)
  const personajeRef = useRef(personaje)
  personajeRef.current = personaje
  const [clips, setClips] = useState(null)
  const [clip, setClip] = useState(inicio.clip)
  const [toma, setToma] = useState(inicio.toma || 'tresCuartos')
  const [reproduce, setReproduce] = useState(inicio.cuadro == null)
  const [vel, setVel] = useState(inicio.vel)
  const [repite, setRepite] = useState(true)
  const [skin, setSkin] = useState(inicio.skin)
  const [info, setInfo] = useState({ cuadro: 0, cuadros: 1 })
  const reloj = useRef({
    clip: inicio.clip, t: 0, libre: inicio.cuadro == null ? 0 : inicio.cuadro / FPS, vel: inicio.vel,
    reproduce: inicio.cuadro == null, repite: true, dur: 1,
  })
  const datosRef = useRef(null)
  const tomaRef = useRef({ toma: inicio.toma || 'tresCuartos', nueva: false, inmediata: true })
  // el último clip que viste de cada personaje (al regresar con él, sigue ahí)
  const recuerdo = useRef({})
  const sueltaRef = useRef(false)

  const alListo = useCallback((datos) => {
    const p = personajeRef.current
    const mapa = Object.fromEntries(datos.clips.map((c) => [c.id, c]))
    datosRef.current = { ...datos, porId: mapa }
    const R = reloj.current
    if (!mapa[R.clip]) { R.clip = datos.clips[0]?.id; R.libre = 0 }
    R.dur = mapa[R.clip]?.dur || 1
    setClip(R.clip)
    setClips(datos.clips)
    const T = tomaRef.current
    const t = p.tomas[T.toma] ? T.toma : 'tresCuartos'
    tomaRef.current = { toma: t, nueva: true, inmediata: T.inmediata }
    setToma(t)
  }, [])

  // el cuadro en pantalla, sin rerenderizar en cada cuadro de la escena
  useEffect(() => {
    let id = 0
    const leer = () => {
      const R = reloj.current
      if (datosRef.current?.porId[R.clip]) {
        const primer = personajeRef.current.primerCuadro
        const cuadros = Math.round(R.dur * FPS)
        const cuadro = Math.min(cuadros, Math.max(primer, Math.round(R.t * FPS)))
        setInfo((v) => (v.cuadro === cuadro && v.cuadros === cuadros ? v : { cuadro, cuadros }))
      }
      id = requestAnimationFrame(leer)
    }
    id = requestAnimationFrame(leer)
    return () => cancelAnimationFrame(id)
  }, [])

  // la URL dice dónde estás: una recarga o una captura te regresan al mismo cuadro
  useEffect(() => {
    if (!clips) return
    const q = new URLSearchParams()
    q.set('p', pid)
    if (clip) q.set('clip', clip)
    if (!reproduce) q.set('cuadro', String(info.cuadro))
    q.set('toma', toma)
    if (vel !== 1) q.set('vel', String(vel))
    if (pid === 'skulley' && skin !== 'base') q.set('skin', skin)
    window.history.replaceState(null, '', `${window.location.pathname}?${q}`)
  }, [pid, clip, toma, vel, reproduce, info.cuadro, clips, skin])

  // los clips de una skin (`skin` en personajes.jsx) solo salen con ella escogida
  const visibles = useMemo(() => clips?.filter((c) => !c.skin || c.skin === skin) || null, [clips, skin])
  useEffect(() => {
    if (visibles?.length && !visibles.some((c) => c.id === reloj.current.clip)) elegirClip(visibles[0].id)
  }, [visibles]) // eslint-disable-line react-hooks/exhaustive-deps
  const elegirSkin = (id) => setSkin(getSkin(id).id)
  // la variante de la Cyborg (Rusted o Mecha), la misma que se escoge en Customize
  const [variante, setVariante] = useState(() => estiloCyborg().variante)
  useEffect(() => {
    const alCambiar = () => setVariante(estiloCyborg().variante)
    window.addEventListener(CYBORG_ESTILO_EVENT, alCambiar)
    const v = new URLSearchParams(location.search).get('variante')
    if (v === 'mecha' || v === 'oxido') cambiarEstiloCyborg({ variante: v })
    return () => window.removeEventListener(CYBORG_ESTILO_EVENT, alCambiar)
  }, [])

  const elegirPersonaje = (id) => {
    if (id === pid) return
    recuerdo.current[pid] = reloj.current.clip
    datosRef.current = null
    tomaRef.current = { ...tomaRef.current, inmediata: false }
    reloj.current.clip = recuerdo.current[id] || null
    reloj.current.libre = 0
    setClips(null)
    setPid(id)
  }
  const elegirClip = (id) => {
    const R = reloj.current
    R.clip = id
    R.libre = 0
    if (!R.reproduce) { R.reproduce = true; setReproduce(true) }
    setClip(id)
  }
  const elegirToma = (id) => { tomaRef.current = { toma: id, nueva: true, inmediata: false }; setToma(id) }
  const alternar = () => {
    const R = reloj.current
    if (!R.reproduce && R.libre >= R.dur - 1e-3) R.libre = 0
    R.reproduce = !R.reproduce
    setReproduce(R.reproduce)
  }
  const irA = (cuadro) => {
    const R = reloj.current
    const primer = personajeRef.current.primerCuadro
    const cuadros = Math.round(R.dur * FPS)
    R.reproduce = false
    setReproduce(false)
    R.libre = Math.min(cuadros, Math.max(primer, cuadro)) / FPS
  }
  const paso = (d) => irA(info.cuadro + d)
  const ponerVel = (v) => { reloj.current.vel = v; setVel(v) }
  const alternarRepite = () => { reloj.current.repite = !reloj.current.repite; setRepite(reloj.current.repite) }

  useEffect(() => {
    const tecla = (e) => {
      if (e.target?.tagName === 'INPUT' || e.ctrlKey || e.metaKey || e.altKey) return
      if (e.code === 'Space') { e.preventDefault(); alternar() }
      else if (e.key === 'ArrowRight') { e.preventDefault(); paso(e.shiftKey ? 10 : 1) }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); paso(e.shiftKey ? -10 : -1) }
      else if (e.key === 'Home') { e.preventDefault(); irA(0) }
      else if (e.key === 'End') { e.preventDefault(); irA(Infinity) }
      else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && visibles?.length) {
        e.preventDefault()
        const i = visibles.findIndex((c) => c.id === reloj.current.clip) + (e.key === 'ArrowDown' ? 1 : -1)
        elegirClip(visibles[(i + visibles.length) % visibles.length].id)
      } else if (/^[1-9]$/.test(e.key) && PERSONAJES[Number(e.key) - 1]) elegirPersonaje(PERSONAJES[Number(e.key) - 1].id)
      else if ((e.key === 's' || e.key === 'S') && pid === 'skulley') {
        const i = SKINS.findIndex((x) => x.id === skin) + (e.shiftKey ? -1 : 1)
        elegirSkin(SKINS[(i + SKINS.length) % SKINS.length].id)
      }
      else if (e.key === 'c' || e.key === 'C') {
        const ids = Object.keys(personaje.tomas)
        elegirToma(ids[(ids.indexOf(tomaRef.current.toma) + (e.shiftKey ? -1 : 1) + ids.length) % ids.length])
      }
    }
    window.addEventListener('keydown', tecla)
    return () => window.removeEventListener('keydown', tecla)
  }) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    window.__visor = { reloj: reloj.current, irA, elegirClip, elegirToma, elegirPersonaje, elegirSkin, datos: () => datosRef.current }
  })

  const actual = clips?.find((c) => c.id === clip)
  const bucle = Boolean(actual?.bucle)
  const nombreToma = personaje.tomas[toma]?.nombre || ''
  const velTexto = VELOCIDADES.find(([v]) => v === vel)?.[1] || `${vel}×`
  return (
    <div className="visor">
      <Canvas className="visor-lienzo" dpr={[1, 2]} camera={{ fov: 30, position: [3, 2.5, 7], near: 0.02, far: 200 }} gl={{ antialias: true }}>
        <color attach="background" args={['#011d8a']} />
        <ambientLight intensity={0.55} />
        <directionalLight intensity={1.6} position={[3, 6, 4]} />
        <directionalLight intensity={0.5} position={[-4, 3, -3]} />
        <mesh rotation-x={-Math.PI / 2} position={[0, -0.002, 0]}>
          <planeGeometry args={[40, 40]} />
          <meshStandardMaterial color="#1b2fa8" roughness={1} />
        </mesh>
        <gridHelper args={[40, 80, '#3d52c8', '#2a3db8']} />
        <Reloj reloj={reloj} datosRef={datosRef} />
        <Personaje key={pid} personaje={personaje} reloj={reloj} alListo={alListo} skin={skin} />
        <Camara datosRef={datosRef} tomaRef={tomaRef} personaje={personaje} />
        <OrbitControls makeDefault enablePan={false} minDistance={0.1} maxDistance={60} />
        <EffectComposer multisampling={0}>
          <Bloom mipmapBlur intensity={0.55} luminanceThreshold={0.72} luminanceSmoothing={0.18} />
          <EdgeInkEffect bufferRef={tinta} thickness={1.1} strength={0.9} threshold={0.3} soft={0.16} />
        </EffectComposer>
      </Canvas>

      {/* lo que sale en la captura: qué clip, qué cuadro y desde dónde */}
      <header className="visor-rotulo">
        <h1>
          <span>{actual?.nombre || 'Cargando'}</span>
          {actual && <span className="visor-rotulo__cuadro">cuadro {info.cuadro}</span>}
        </h1>
        {actual && (
          <p>
            {personaje.nombre}{pid === 'skulley' && skin !== 'base' ? ` · skin ${localizeSkin(getSkin(skin), 'es').label}` : ''} · acción <b>{actual.accion}</b> · {info.cuadros} cuadros · {bucle ? 'en bucle' : 'una vez'} · {nombreToma} · {velTexto}
          </p>
        )}
      </header>

      <nav className="visor-personajes" aria-label="Personaje">
        <div className="nav-tinta__placa">
          {PERSONAJES.map((p, i) => (
            <button
              key={p.id}
              type="button"
              className={`nav-tinta__item font-marquee${p.id === pid ? ' es-activa' : ''}`}
              aria-pressed={p.id === pid}
              data-tip={`Tecla ${i + 1}`}
              data-tip-side="bottom"
              onClick={() => elegirPersonaje(p.id)}
            >
              {p.nombre}
            </button>
          ))}
        </div>
      </nav>

      {pid === 'skulley' && (
        <nav className="visor-skins" aria-label="Skin">
          <div className="nav-tinta__placa">
            {SKINS.map((s) => {
              const nombre = localizeSkin(s, 'es').label
              return (
                <button
                  key={s.id}
                  type="button"
                  className={`visor-skin${s.id === skin ? ' es-activa' : ''}`}
                  aria-pressed={s.id === skin}
                  aria-label={nombre}
                  data-tip={`${nombre} (S)`}
                  data-tip-side="bottom"
                  style={{ '--muestra': s.swatch }}
                  onClick={() => elegirSkin(s.id)}
                />
              )
            })}
          </div>
          {skin === 'cyborg' && (
            <div className="nav-tinta__placa visor-variantes">
              {[['oxido', 'Rusted', '#8a6a52'], ['mecha', 'Mecha', `linear-gradient(135deg, ${COLORES_MECHA.base} 50%, ${COLORES_MECHA.sec} 50%)`]].map(([id, nombre, muestra]) => (
                <button
                  key={id}
                  type="button"
                  className={`visor-variante${variante === id ? ' es-activa' : ''}`}
                  aria-pressed={variante === id}
                  style={{ '--muestra': muestra }}
                  onClick={() => cambiarEstiloCyborg({ variante: id })}
                >
                  {nombre}
                </button>
              ))}
            </div>
          )}
        </nav>
      )}

      <aside className="visor-panel visor-panel--clips" aria-label="Clips">
        <div className="nav-tinta__placa visor-lista" key={pid}>
          {visibles ? visibles.map((c, i) => (
            <button
              key={c.id}
              type="button"
              className={`nav-tinta__item font-marquee visor-item${c.id === clip ? ' es-activa' : ''}`}
              aria-pressed={c.id === clip}
              style={{ '--i': i }}
              onClick={() => elegirClip(c.id)}
            >
              <span className="visor-item__nombre">{c.nombre}</span>
              <span className="visor-item__dato">
                {Math.round(c.dur * FPS)}
                {c.bucle && <IconoTinta nombre="reiniciar" tam={18} className="visor-item__bucle" />}
              </span>
            </button>
          )) : (
            <div className="visor-espera">
              <img src={`${import.meta.env.BASE_URL}preloader.gif`} alt="" draggable={false} />
              <span className="font-marquee">Cargando a {personaje.nombre}</span>
            </div>
          )}
        </div>
      </aside>

      <aside className="visor-panel visor-panel--tomas" aria-label="Cámara">
        <div className="nav-tinta__placa visor-lista" key={pid}>
          {Object.entries(personaje.tomas).map(([id, t], i) => (
            <button
              key={id}
              type="button"
              className={`nav-tinta__item font-marquee visor-item visor-item--toma${id === toma ? ' es-activa' : ''}`}
              aria-pressed={id === toma}
              style={{ '--i': i }}
              onClick={() => elegirToma(id)}
            >
              <IconoTinta nombre={t.sigue === 'manoL' || t.sigue === 'manoR' || t.sigue === 'pua' ? 'mano' : t.sigue ? 'lupa' : 'camara'} tam={22} />
              <span className="visor-item__nombre">{t.nombre}</span>
            </button>
          ))}
        </div>
      </aside>

      <footer className="visor-barra">
        <div className="visor-transporte">
          <button type="button" className="burbuja-vidrio visor-tecla" onClick={() => paso(-1)} aria-label="Cuadro anterior" data-tip="Cuadro anterior (←)">
            <IconoTinta nombre="chevronIzq" tam={30} />
          </button>
          <button type="button" className="burbuja-vidrio tecla-amarilla visor-tecla visor-tecla--grande" onClick={alternar} aria-label={reproduce ? 'Pausa' : 'Reproducir'} data-tip={reproduce ? 'Pausa (espacio)' : 'Reproducir (espacio)'}>
            <IconoTinta nombre={reproduce ? 'pausa' : 'play'} tam={36} />
          </button>
          <button type="button" className="burbuja-vidrio visor-tecla" onClick={() => paso(1)} aria-label="Cuadro siguiente" data-tip="Cuadro siguiente (→)">
            <IconoTinta nombre="chevronDer" tam={30} />
          </button>
        </div>
        <Linea
          cuadro={info.cuadro}
          primer={personaje.primerCuadro}
          cuadros={info.cuadros}
          alBuscar={(f) => {
            const R = reloj.current
            if (R.reproduce) { sueltaRef.current = true; R.reproduce = false; setReproduce(false) }
            R.libre = f / FPS
          }}
          alSoltar={() => {
            if (sueltaRef.current) { sueltaRef.current = false; reloj.current.reproduce = true; setReproduce(true) }
          }}
        />
        <div className="visor-cuenta font-marquee" aria-live="off">
          <b>{info.cuadro}</b>
          <span>/ {info.cuadros}</span>
        </div>
        <div className="nav-tinta__placa nav-tinta__placa--tecla nav-tinta__placa--switch visor-vel" role="group" aria-label="Velocidad">
          {VELOCIDADES.map(([v, t]) => (
            <button key={v} type="button" className={`nav-tinta__item font-marquee${vel === v ? ' es-activa' : ''}`} aria-pressed={vel === v} onClick={() => ponerVel(v)}>{t}</button>
          ))}
        </div>
        <button
          type="button"
          className={`burbuja-vidrio visor-tecla${repite || bucle ? ' tecla-amarilla' : ''}`}
          onClick={alternarRepite}
          disabled={bucle}
          aria-pressed={repite || bucle}
          aria-label="Repetir"
          data-tip={bucle ? 'Este clip va en bucle' : repite ? 'Repite al terminar' : 'Se detiene al terminar'}
        >
          <IconoTinta nombre="reiniciar" tam={28} />
        </button>
      </footer>
      <p className="visor-atajos">Espacio reproduce · ← → cuadro (Shift: diez) · ↑ ↓ clip · 1–4 personaje · C cámara{pid === 'skulley' ? ' · S skin' : ''}</p>
    </div>
  )
}
