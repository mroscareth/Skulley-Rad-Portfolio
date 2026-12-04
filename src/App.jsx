import { isPhoneExperience, usePhoneExperience } from './lib/mobileExperience.js'
import { abrirTrasTurno, pausarTurnos } from './lib/turnoGlobos.js'
import { VERSION_RAPIDA, PUERTA_DE_LLEGADA, RUTA_COMPLETA, puertaDeRuta, salirDeRapida, entrarARapida } from './lib/versionRapida.js'
import { cambiarDeVersion, cortinaDeLlegada, volverAlInicio } from './lib/cambioDeVersion.js'
import { PALETAS_HOME, useMomentoHome } from './lib/momentoHome.js'
import { lazyListo } from './lib/lazyListo.js'
import React, { useRef, useState, useMemo, useCallback, Suspense, lazy, useEffect } from 'react'
// three / @react-three/* live inside HomeCanvas (lazy-loaded below).
// `three` itself is dynamic-imported via src/lib/sceneCapture.js at transition time.
// @react-three/drei is dynamic-imported where needed (preloadGlb helper below).
// html2canvas se dynamic-importa bajo demanda en el punto de uso (~500KB).
import ScoreHUD from './components/ScoreHUD.jsx'
import CharacterCustomizer from './components/CharacterCustomizer.jsx'
import { precalentarMuestras } from './components/SkinSwatch.jsx'
import DesktopWallpaper from './components/DesktopWallpaper.jsx'
import { entrarAislado, salirAislado, leerFondo, wallpaperEstado, FONDO_KEY } from './lib/wallpaperEscritorio.js'
import { transformarSkulley } from './lib/transformaSkulley.js'
// CharacterPortrait y PostFX cargan @react-three/postprocessing.
// Los lazy-cargamos para sacar esa librería del bundle inicial — Suspense
// con fallback null no causa flicker porque ambos usos ya están condicionados
// a un estado posterior al first paint (fxWarm / !bootLoading).
const CharacterPortrait = lazy(() => import('./components/CharacterPortrait.jsx'))
// PostFX is lazy-imported inside HomeScene.jsx (scene-only).
// HomeCanvas bundles <Canvas> + HomeScene + canvasSetup; lazy so the full
// 3D stack (three / @react-three/* / postprocessing) loads in parallel with
// the HTML boot preloader instead of blocking first paint.
//
// Warm-up import fires at module load (not waiting for App to render), so
// the chunk downloads in parallel with the boot terminal — otherwise shader
// compilation happens mid-fall and the character's first seconds feel laggy.
//
// En un TELÉFONO ese warm-up no debe dispararse: ahí el árbol que se monta es
// el cartel, y este import arrastraría la escena entera (HomeScene, Player,
// HomeOrbs, zoidian.glb, el HDRI) a un aparato que nunca los va a usar. Como
// corre al cargar el módulo, ningún early return llega a tiempo de evitarlo:
// el gate tiene que estar acá.
const homeCanvasImport = isPhoneExperience() || VERSION_RAPIDA ? null : import('./components/home/HomeCanvas.jsx')
const HomeCanvas = lazy(() => homeCanvasImport || import('./components/home/HomeCanvas.jsx'))
// La versión rápida de escritorio (lib/versionRapida.js): QuickHome en lugar de
// la escena 3D, que en ese modo no se descarga. La home se pide desde aquí para
// que el regreso a home (beginSectionTransition) no espere a su chunk.
const quickHomeImport = VERSION_RAPIDA && !isPhoneExperience() ? import('./components/quick/QuickHome.jsx') : null
// Llegar a /world (desde "Lanzar experiencia completa", un enlace o recargando)
// carga la experiencia completa sin pintar el preloader, pero con su entrada de
// siempre: arranca con el iris cerrado, la escena se prepara detrás y, ya lista,
// Skulley cae a la home y el iris se abre, lo mismo que al dar Entrar. El
// regreso del login (privy_ / skip_preloader) ya trae a Skulley en la escena.
const ENTRAR_DIRECTO = typeof window !== 'undefined' && !VERSION_RAPIDA && PUERTA_DE_LLEGADA === 'completa' && (() => {
  try {
    return !window.location.search.includes('privy_') && sessionStorage.getItem('skip_preloader') !== '1'
  } catch { return true }
})()
// Llegando a una de las dos versiones (no a una sección), la música arranca
// sola, como al entrar desde el preloader.
const MUSICA_AL_LLEGAR = PUERTA_DE_LLEGADA === 'simple' || ENTRAR_DIRECTO
// El color del iris del Entrar de siempre (DesktopScrollPreloader).
const IRIS_ENTRAR = [1, 29, 138]
// El azul de la home rápida: el color con el que se tapa para ir a ella.
const AZUL_RAPIDA = [2, 45, 214]
// Si esta página llegó de un cambio de versión (lib/cambioDeVersion.js), el
// color con el que la otra la tapó: arranca tapada igual y abre el iris cuando
// está lista.
const CORTINA_LLEGADA = typeof window !== 'undefined' ? cortinaDeLlegada() : null
// Lo más que espera la home rápida (Skulley y las fuentes) antes de abrirse.
const RAPIDA_LLEGADA_TOPE_MS = 6000
// Lo más que espera a que termine el warm-up de la escena antes de entrar.
const ENTRAR_TOPE_MS = 12000
const QuickHome = lazy(() => quickHomeImport || import('./components/quick/QuickHome.jsx'))
const QuickMenu = lazy(() => import('./components/quick/QuickMenu.jsx'))
const QuickProject = lazy(() => import('./components/quick/QuickProject.jsx'))
// Los ojos de M.A.D.R.E. cuando se hace trampa en el juego de esferas. Se pide
// al abrir las reglas del juego, para que el castigo no espere la descarga.
const importOjosMadre = () => import('./components/fx/OjosMadreJuego.jsx')
const OjosMadreJuego = lazy(importOjosMadre)
// Del castigo: cuánto se ven los ojos rojos antes de que caiga el rayo (los de
// la furia terminan de prenderse a los ~900 ms).
const CASTIGO_RAYO_MS = 1900
// Con el drone en la escena el rayo cae cuando ella azota (castigarConDron); si
// algo la atora, a lo más a este tiempo.
const CASTIGO_DRON_TOPE_MS = 3800
import SectionSwitch from './components/SectionSwitch.jsx'
// El árbol de teléfonos va lazy a propósito: arrastra el Canvas del cartel (y
// con él three), y el presupuesto del chunk de entrada no lo aguanta
// (scripts/check-entry-budget.mjs).
//
// En un teléfono los tres chunks hasta Skulley (MobileApp, su home y el rig, con
// three) se piden juntos desde que corre este módulo, como el warm-up de
// HomeCanvas. Cada lazy() esperaba a que el anterior se descargara y se
// montara: una cascada de tres viajes que en un teléfono medio con 4G retrasaba
// el rig ~0.9 s (rendimiento.md, 2026-11-15). La home y el rig solo si se llega
// a la home: entrando directo a una sección no se usan todavía. /admin, /help y
// ?pose=1 son de cualquier aparato y no montan MobileApp (ver SiteApp).
const rutaAparte = typeof window !== 'undefined' && (/^\/(admin|help\/?$|ayuda\/?$)/.test(window.location.pathname)
  || new URLSearchParams(window.location.search).get('pose') === '1')
const MobileApp = lazyListo(() => import('./components/mobile/MobileApp.jsx'))
if (isPhoneExperience() && !rutaAparte) {
  MobileApp.precargar()
  if ((() => { try { return pathToSection(window.location.pathname) === 'home' } catch { return false } })()) {
    import('./components/mobile/MobileScrollHome.jsx').catch(() => { })
    import('./components/mobile/SkulleyFallRig.jsx').catch(() => { })
  }
}
// El preloader de escritorio (Oscar lo aprobó el 2026-11-11). Lazy: trae el
// rig del teléfono.
const DesktopScrollPreloader = lazy(() => import('./components/DesktopScrollPreloader.jsx'))
// Pose Studio: herramienta de autor aislada (?pose=1). Lazy y fuera de todo
// el árbol del sitio — monta su propio canvas y su propio personaje, así que
// no puede tocar la escena de HOME.
const PoseStudio = lazy(() => import('./components/dev/PoseStudio.jsx'))
// La escena del trato de Argus: lazy, se baja al picarlo — si se
// importara eager arrastraría three al bundle inicial.
const ZoidianDialog = lazy(() => import('./components/ZoidianDialog.jsx'))
const DialogoAlien = lazy(() => import('./components/alien/DialogoAlien.jsx'))
// El diálogo con el drone de M.A.D.R.E. (DroneNPC en la home).
const importDialogoMadre = () => import('./components/drone/DialogoMadre.jsx')
const DialogoMadre = lazy(importDialogoMadre)
const ToastOfrenda = lazy(() => import('./components/ToastOfrenda.jsx'))
// la terminal de la Cintiq junto a la Renderbox: la contraseña da el ticket oxidado (la skin Cyborg)
const TerminalCintiq = lazy(() => import('./components/TerminalCintiq.jsx'))
// La cinemática del final de la ofrenda (lib/cinematicaOfrenda.js)
const CinematicaOfrenda = lazy(() => import('./components/CinematicaOfrenda.jsx'))
// Los avisos de las trampas, con la cara del diálogo de M.A.D.R.E.
const importAvisoMadre = () => import('./components/drone/AvisoMadre.jsx')
const AvisoMadre = lazy(importAvisoMadre)
import IconoTinta from './components/ui/IconoTinta.jsx'
import { playSfx, preloadSfx, unlockSfx } from './lib/sfx.js'
import { silenciarSitio, useSilencioSitio } from './lib/silencioSitio.js'
import useGlobalSfx from './hooks/useGlobalSfx.js'
import scoreStore from './lib/scoreStore.js'
// Trae three (shader de la máscara). Lazy + montado solo mientras la
// transición corre: el componente ya devolvía null con active=false.
const NoiseTransitionOverlay = lazy(() => import('./components/NoiseTransitionOverlay.jsx'))
import { useLanguage } from './i18n/LanguageContext.jsx'
import GlobalCursor from './components/GlobalCursor.jsx'
import RegionChip from './components/shop/RegionChip.jsx'
const GlobalShopCart = lazy(() => import('./components/shop/ShopCart.jsx'))
const OrderStatusModal = lazy(() => import('./components/shop/OrderStatusModal.jsx'))
const AccountModal = lazy(() => import('./components/account/AccountModal.jsx'))
import TutorialModal, { useTutorialShown } from './components/TutorialModal.jsx'
import GameOverModal, { getRewardTier } from './components/GameOverModal.jsx'
import SectionPreloader from './components/SectionPreloader.jsx'
import { GameToastProvider, useGameToast } from './components/GameToast.jsx'
// ktx2Setup trae el KTX2Loader de three/examples. Se dynamic-importa en los
// dos efectos que precargan GLB — nunca se necesita en el primer render.
import { useAuth } from './auth/authContext.js'
import useUserProfile from './hooks/useUserProfile.js'
import useAchievements from './hooks/useAchievements.js'
import { useMarqueeGlitch } from './hooks/useMarqueeGlitch.js'
import { textoGlitch } from './hooks/useGlitchRunas.js'

// Secciones largas donde el marquee se va con el scroll (DESIGN.md §3.5).
const MARQUEE_SCROLLS_AWAY = new Set(['section3', 'section5'])

// Admin Dashboard (lazy loaded)
const AdminApp = lazy(() => import('./admin/AdminApp.jsx'))
// Ayuda de la tienda (/help, /ayuda): página aparte, sin escena 3D.
const HelpCenter = lazy(() => import('./components/help/HelpCenter.jsx'))

// Vive dentro del mismo Suspense boundary que las secciones lazy: su effect
// solo corre cuando el chunk de la sección resolvió y React commiteó. Es la
// señal "sección lista" que cierra la barra honesta del SectionPreloader
// (markSectionReady en useTransitionSystem).
// PIXEL_SKIN_SCORE_THRESHOLD (skin Pixel Art, achievement 'skin_pixel') vive en
// achievementsCatalog.js. Bajo a propósito vs el Golden y la skin dorada (6,000)
// → recompensa temprana.

import {
  sectionColors,
  sectionBgOverrides,
  getWorkImageUrls,
} from './lib/appHelpers.js'
import IrisOverlay from './components/IrisOverlay.jsx'
import { irisSoltar, irisClose, irisCubrir, irisOpen, irisTapar, irisWaiting } from './lib/irisTransition.js'
import { cabezaEnPantalla } from './lib/cabezaEnPantalla.js'
import PortalCTA from './components/PortalCTA.jsx'
import { RUNE_FONT_FAMILY, RUNE_FONT_FAMILY_BOLD } from './lib/installRuneFont.js'

// Los marquees van en la fuente de runas (Bold) desde el 2026-11-10 (Oscar). Un
// clic los glitchea a Luckiest Guy, la de antes (useMarqueeGlitch). En false
// regresan a Luckiest Guy de fijo.
const MARQUEE_EN_RUNAS = true
const MARQUEE_LETRAS = { fontFamily: "'Luckiest Guy', Archivo Black, system-ui, -apple-system, 'Segoe UI', Roboto, Arial, sans-serif", WebkitTextStroke: '1px rgba(255,255,255,0.08)' }
const MARQUEE_RUNAS = { fontFamily: RUNE_FONT_FAMILY_BOLD }
const MARQUEE_STYLE = MARQUEE_EN_RUNAS ? MARQUEE_RUNAS : MARQUEE_LETRAS
const estiloMarquee = (fase) => (fase?.letras ? MARQUEE_LETRAS : MARQUEE_STYLE)
const textoMarquee = textoGlitch
const claseMarquee = (fase) => `overflow-hidden w-full${fase?.tiembla ? ' glitch-runas' : ''}`
import NavOverlay from './components/NavOverlay.jsx'
import ThunderEatMenu from './components/ThunderEatMenu.jsx'
import MobileJoystickPower from './components/hud/MobileJoystickPower.jsx'
// Arrastra three vía SlimeSlugDOM→SlimeSlug3D. Lazy + montado tras el boot:
// el deck no es alcanzable antes y así su chunk no compite con el preloader.
const MusicModal = lazy(() => import('./components/MusicModal.jsx'))
import DesktopNav from './components/hud/DesktopNav.jsx'
import KickChargeHud from './components/hud/KickChargeHud.jsx'
import useTransitionSystem, { SECTION_PRELOADER_MIN_MS, SECTION_PRELOADER_MAX_EXTRA_MS, rgbDe, fondoDe } from './transitions/useTransitionSystem.js'
// canvasSetup helpers now live inside HomeCanvas (lazy).
import useSkinSystem from './game/useSkinSystem.js'
import useTicketDiscount from './hooks/useTicketDiscount.js'
import { useShopCartCtx } from './lib/shopCartContext.jsx'
import { startGameSession, endGameSession } from './lib/gameSession.js'
import { iniciarJuego, detenerJuego, escuchar as escucharJuego, juego } from './lib/juegoEsferas.js'
import { empezarConteo } from './lib/conteoPartida.js'
import { castigarConDron, avisarDron } from './lib/droneNpc.js'
import { EVENTO_GANADA, EVENTO_QUEST, comentarProyecto, intentarEntrega, misionesAbiertas, llavesQuest, fusionarQuest } from './lib/misionesOfrenda.js'
import { EVENTO_OFRENDAS, TOTAL_OFRENDAS, nivelOfrenda } from './lib/ofrendas.js'
import { finalVisto, EVENTO_REPETIR } from './lib/cinematicaOfrenda.js'
import { objetosPorAvisar, yaAvisado } from './lib/ticketMochila.js'
import { setLogrosTienda } from './lib/logrosTienda.js'
import { argus } from './lib/argusNpc.js'
import { alien } from './lib/alienNpc.js'
import JuegoHUD from './components/JuegoHUD.jsx'
import useDwellTimeTracking from './hooks/useDwellTimeTracking.js'
import useSectionVisitTracking from './hooks/useSectionVisitTracking.js'
import { ACHIEVEMENTS, localizeAchievement, PIXEL_SKIN_SCORE_THRESHOLD } from './lib/achievementsCatalog.js'
import { setLogrosDeProps } from './lib/accesoriosEstado.js'
import { LOBBY_LENTO_EVENT } from './lib/musicaLobby.js'
import { getCount as getSlugCount, SLUG_TOTAL, SLIME_SLUGS_EVENT } from './lib/slimeSlugs.js'
import useOutsideClickClose from './hooks/useOutsideClickClose.js'
import useMenuAnimation from './hooks/useMenuAnimation.js'
import usePowerBarSafeInsets from './hooks/usePowerBarSafeInsets.js'
import useMemoryWatchdog from './hooks/useMemoryWatchdog.js'
import useMemoryProbe from './hooks/useMemoryProbe.js'
import { baseUrl, sectionSlug, sectionToPath, pathToSection, rutaHome, extractBlogSlug, extractWorkSlug, extractShopSlug } from './lib/sectionRouting.js'

// El árbol se decide en vivo: al cruzar los 640 px de ancho (resize) se monta
// el otro, teléfono o escritorio. La `key` hace que SiteApp nazca de nuevo:
// adentro hay hooks después del early return de teléfono, y cambiar de rama
// en la misma instancia rompería el orden de los hooks.
export default function App() {
  const phone = usePhoneExperience()
  return <SiteApp key={phone ? 'phone' : 'full'} />
}

function SiteApp() {
  const { login, logout, authenticated, user, ready: authReady, mountAuth } = useAuth()
  const userProfile = useUserProfile()
  const shopCart = useShopCartCtx() // para el badge del carrito (movido al top-right-group)
  const { t } = useLanguage()
  // Detect /admin route to render the admin dashboard
  const isAdminRoute = useMemo(() => {
    if (typeof window === 'undefined') return false
    return window.location.pathname.startsWith('/admin')
  }, [])
  const isPoseStudio = useMemo(() => {
    if (typeof window === 'undefined') return false
    return new URLSearchParams(window.location.search).get('pose') === '1'
  }, [])
  const isHelpRoute = useMemo(() => {
    if (typeof window === 'undefined') return false
    return /^\/(help|ayuda)\/?$/.test(window.location.pathname)
  }, [])
  // Teléfono (puntero grueso + lado corto <= 640px) o ventana de 640px o
  // menos. Fijo durante la vida de esta instancia: si cambia, App la monta de
  // nuevo con otra key. Ver lib/mobileExperience.js.
  const isPhone = useMemo(() => isPhoneExperience(), [])

  // Global hover/click SFX for all interactive elements
  useGlobalSfx()

  // ?pose=1 → SOLO el Pose Studio. Va antes que nada: es una herramienta de
  // autor y no debe montar ni un gramo del sitio.
  if (isPoseStudio) {
    return (
      <Suspense fallback={<div className="min-h-screen bg-[#0b0b16]" />}>
        <PoseStudio />
      </Suspense>
    )
  }

  // /help o /ayuda: solo la página de ayuda de la tienda (enlazable desde
  // correos, Stripe y el carrito; carga sin la escena 3D).
  if (isHelpRoute) {
    return (
      <Suspense fallback={<div className="h-full bg-[#0a0510]" />}>
        <HelpCenter />
      </Suspense>
    )
  }

  // If on /admin, render only the AdminApp
  if (isAdminRoute) {
    return (
      <Suspense fallback={
        // Mismo fondo y acento que el CMS (admin.css aún no cargó: va inline).
        <div className="min-h-screen bg-[#0a0510] flex items-center justify-center">
          <div className="w-10 h-10 border-[3px] border-white/12 border-t-[#e600ff] rounded-full animate-spin" role="status" aria-label="Loading" />
        </div>
      }>
        <AdminApp />
      </Suspense>
    )
  }

  // Teléfonos: el cartel y los capítulos, sin nada de la escena 3D. Va
  // DESPUÉS de /admin, /help y ?pose=1 (esas rutas son las mismas en cualquier
  // aparato) y antes de todo el estado del sitio, para que en un teléfono
  // HomeCanvas, el retrato, Argus y su GLB no se descarguen nunca.
  // Ver src/lib/mobileExperience.js: ?full=1 fuerza esta experiencia completa.
  if (isPhone) {
    return (
      <Suspense fallback={<div className="h-full bg-[#0a0510]" />}>
        <MobileApp />
      </Suspense>
    )
  }

  const { lang, setLang } = useLanguage()
  const gameToast = useGameToast()
  // Enhanced mobile/low-perf detection (includes integrated GPUs)
  const isMobilePerf = useMemo(() => {
    if (typeof window === 'undefined' || typeof navigator === 'undefined') return false
    // El boot script inline de index.html ya corrió este mismo heurístico
    // (y decidió qué HDR precargar). Reusarlo garantiza que nunca diverjan.
    if (typeof window.__isMobilePerf === 'boolean') return window.__isMobilePerf
    const ua = navigator.userAgent || ''
    const isMobileUA = /Mobi|Android|iPhone|iPad|iPod/i.test(ua)
    const coarse = typeof window.matchMedia === 'function' && window.matchMedia('(pointer:coarse)').matches
    const saveData = navigator.connection && (navigator.connection.saveData || (navigator.connection.effectiveType && /2g/.test(navigator.connection.effectiveType)))
    // Solo si son de verdad mínimos: Brave altera memoria y núcleos (ver index.html).
    const lowMemory = navigator.deviceMemory && navigator.deviceMemory <= 2
    const lowThreads = navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 2
    const highDPR = window.devicePixelRatio && window.devicePixelRatio > 2

    // Detect integrated GPU via WebGL debug info
    let isIntegratedGPU = false
    try {
      const canvas = document.createElement('canvas')
      const gl = canvas.getContext('webgl') || canvas.getContext('webgl2')
      if (gl) {
        const dbgInfo = gl.getExtension('WEBGL_debug_renderer_info')
        if (dbgInfo) {
          const renderer = (gl.getParameter(dbgInfo.UNMASKED_RENDERER_WEBGL) || '').toLowerCase()
          // Known integrated GPUs with typically low WebGL performance
          isIntegratedGPU = (
            renderer.includes('intel') ||
            renderer.includes('mali') ||
            renderer.includes('adreno') ||
            renderer.includes('powervr') ||
            renderer.includes('apple gpu') ||
            renderer.includes('mesa') ||
            renderer.includes('swiftshader') ||
            renderer.includes('llvmpipe')
          )
          if (import.meta.env?.DEV) {
            console.log('[Perf] GPU detected:', renderer, '| Integrated:', isIntegratedGPU)
          }
        }
      }
    } catch { }

    return Boolean(isMobileUA || coarse || saveData || lowMemory || lowThreads || highDPR || isIntegratedGPU)
  }, [])
  // Post-processing FX state (UI outside Canvas)
  const [fx, setFx] = useState(() => ({
    bloom: 0.5,
    vignette: 0.7,
    noise: 0,
    dotEnabled: true,
    dotScale: 1,
    dotAngle: 0.06,
    dotCenterX: 0.38,
    dotCenterY: 0.44,
    dotOpacity: 0.02,
    dotBlend: 'screen',
    psychoEnabled: false,
    chromaOffsetX: 0.0,
    chromaOffsetY: 0.0,
    glitchActive: false,
    glitchStrengthMin: 0.2,
    glitchStrengthMax: 0.6,
    brightness: 0.0,
    contrast: 0.0,
    saturation: 0.0,
    hue: 0.0,
    // Liquid warp (legacy, gated by psychoEnabled)
    liquidStrength: 0.0,
    liquidScale: 3.0,
    liquidSpeed: 1.2,
    // Transition warp — isolated dreamy shader wipe for section transitions.
    transitionWarpStrength: 0.0,
    maskCenterX: 0.5,
    maskCenterY: 0.5,
    maskRadius: 0.6,
    maskFeather: 0.35,
    edgeBoost: 0.0,
    godEnabled: false,
    godDensity: 0.35,
    godDecay: 0.62,
    godWeight: 0.5,
    godExposure: 0.22,
    godClampMax: 0.56,
    godSamples: 28,
    dofEnabled: true,
    dofNitida: 23,
    dofRango: 30,
    dofBokehScale: 6,
  }))
  const [portraitGlowV, setPortraitGlowV] = useState(0)
  const [navTarget, setNavTarget] = useState(null)
  // When set, the character auto-enters the section on arrival (no CTA tap needed).
  // Populated by menu clicks; consumed/cleared by onReachedPortal.
  const autoEnterOnArrivalRef = useRef(null)
  const [orbActiveUi, setOrbActiveUi] = useState(false)
  const [playerMoving, setPlayerMoving] = useState(false)
  // Character meshes for outline postprocessing
  const [playerMeshes, setPlayerMeshes] = useState([])
  const glRef = useRef(null)
  // Start in degraded (lowPerf) mode by default — this was the previously-working
  // default. Full-quality ground (MeshReflectorMaterial) + Environment frames + DPR
  // at startup drops FPS enough that the character walk *feels* slow until the GPU
  // catches up. The gold-skin metallic boost is applied directly on the character
  // materials (Player.jsx:203), so it survives lowPerf.
  const [degradedMode, setDegradedMode] = useState(true)
  // En desarrollo, `window.__fx({ dofEnabled: true })` cambia los efectos en vivo (para medirlos).
  useEffect(() => {
    if (import.meta.env.DEV) window.__fx = (cambios) => setFx((v) => ({ ...v, ...cambios }))
  }, [])
  // Post FX warm-up: start with lowPerf profile, scale to full after preloader
  // disappears (avoids Context Lost without losing FX).
  const [fxWarm, setFxWarm] = useState(false)
  const [showMusic, setShowMusic] = useState(false)
  // La bocina de la barra (lib/silencioSitio.js). Al callar no suena el clic:
  // el silencio es la respuesta; al regresar el sonido, el clic lo confirma.
  const [sitioCallado] = useSilencioSitio()
  const alternarSilencio = useCallback(() => {
    if (sitioCallado) {
      silenciarSitio(false)
      try { playSfx('click', { volume: 1.0 }) } catch { }
    } else {
      silenciarSitio(true)
    }
  }, [sitioCallado])
  // Camera mode: 'third-person' (OrbitControls) or 'top-down' (fixed overhead view, default)
  const initialCameraMode = useMemo(() => {
    try { return localStorage.getItem('cameraMode') || 'top-down' } catch { return 'top-down' }
  }, [])
  const [cameraMode, setCameraMode] = useState(initialCameraMode)
  // Character customizer (color menu): poses a front camera + DOF, freezes the
  // player, and shows the color panel on the right. Only meaningful in HOME.
  const [customizeOpen, setCustomizeOpen] = useState(false)
  // Al entrar a Customize la trama se come al mundo (ver wallpaperEscritorio.js); el
  // marco del wallpaper se abre adentro, sobre Skulley ya aislado.
  const [marcoOpen, setMarcoOpen] = useState(false)
  const [wallFondo, setWallFondo] = useState(() => leerFondo())
  const abrirMarco = useCallback((si) => {
    wallpaperEstado.enMarco = si
    setMarcoOpen(si)
  }, [])
  const elegirFondo = useCallback((hex) => {
    setWallFondo(hex)
    wallpaperEstado.color = hex
    try { localStorage.setItem(FONDO_KEY, hex) } catch { }
  }, [])
  // Persist camera mode preference
  useEffect(() => {
    try { localStorage.setItem('cameraMode', cameraMode) } catch { }
  }, [cameraMode])

  // Posicionamiento del botón de cámara, columna de 3 botones (pincel/bolt/
  // cámara) sobre el BORDE RECTO DERECHO de la píldora del retrato (mismo
  // x que ShopCart.jsx y CharacterPortrait.jsx). Esta cámara es la TERCERA
  // (más abajo) de la columna: centro fijo en x = r.left + W,
  // y = r.top + W*(12.25/12). El pincel va en y=5.75rem y el bolt en y=9rem.
  // Polling vía RAF: se actualiza si el retrato cambia tamaño/posición.
  const [cameraBtnPos, setCameraBtnPos] = useState(null)
  const [cameraPortraitOpacity, setCameraPortraitOpacity] = useState(1)
  const cameraBtnRafRef = useRef(null)
  useEffect(() => {
    const BTN = 48 // w-12 h-12
    // Este rAF vive para siempre, y cada lectura (getBoundingClientRect +
    // getComputedStyle) fuerza layout. En reposo el retrato no se mueve, así
    // que leemos cada 8 frames; en cuanto un valor cambia (animación de
    // entrada/salida, resize, cambio de sección) pasamos a leer cada frame
    // durante 1.5s. El arranque de una animación se detecta con ≤8 frames de
    // retraso — invisible porque el retrato arranca esas animaciones en
    // opacity≈0 (y el botón se desvanece con él).
    let frameCount = 0
    let hotUntil = 0
    const tick = () => {
      frameCount += 1
      const now = performance.now()
      if (now >= hotUntil && frameCount % 8 !== 0) {
        cameraBtnRafRef.current = requestAnimationFrame(tick)
        return
      }
      try {
        const outer = document.querySelector('[data-portrait-root]')
        const inner = outer?.querySelector(':scope > div')
        if (outer && inner) {
          const r = inner.getBoundingClientRect()
          if (r.width > 0 && r.height > 0) {
            const centerX = r.left + r.width
            const centerY = r.top + r.width * 1.0208 // y=12.25rem: tercera posición de la columna del borde derecho
            const next = {
              top: Math.round(centerY - BTN / 2),
              left: Math.round(centerX - BTN / 2),
            }
            setCameraBtnPos((prev) => {
              if (prev && prev.top === next.top && prev.left === next.left) return prev
              hotUntil = now + 1500
              return next
            })
            const op = parseFloat(window.getComputedStyle(outer).opacity)
            const nextOp = Number.isFinite(op) ? op : 1
            // CRÍTICO: este rAF corre cada frame. Sin guard, setear el float del
            // DOM cada frame re-renderiza App ETERNAMENTE → eso impide el bail-out
            // de React en TODOS los demás setState (portalMix/tint/nearPortal) →
            // cola de updates crece → OOM. Solo seteamos en cambio perceptible.
            setCameraPortraitOpacity((prev) => {
              if (Math.abs(prev - nextOp) < 0.01) return prev
              hotUntil = now + 1500
              return nextOp
            })
          }
        }
      } catch { }
      cameraBtnRafRef.current = requestAnimationFrame(tick)
    }
    cameraBtnRafRef.current = requestAnimationFrame(tick)
    return () => { if (cameraBtnRafRef.current) cancelAnimationFrame(cameraBtnRafRef.current) }
  }, [])
  const initialForceCompactUi = useMemo(() => {
    try { return localStorage.getItem('forceCompactUi') === '1' } catch { return false }
  }, [])
  const [forceCompactUi, setForceCompactUi] = useState(initialForceCompactUi)
  const [socialsOpen, setSocialsOpen] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [tutorialOpen, setTutorialOpen] = useState(false)
  // Las ofrendas que se van ganando (lib/misionesOfrenda.js): una tarjeta por cada una, en orden.
  const [ofrendasGanadas, setOfrendasGanadas] = useState([])
  const [toastOfrendaAbierto, setToastOfrendaAbierto] = useState(false)
  // la cinemática del final: arranca al quedar la ofrenda completa (la almohada va al último)
  const [finalOfrenda, setFinalOfrenda] = useState(false)
  // Con un panel abierto (el reproductor, Customize con su wallpaper, la cuenta…) la entrega de una
  // ofrenda y su tarjeta esperan a que lo cierres, más un respiro (Oscar, 2026-11-26: la del teclado
  // salía encima del SR-90 mientras rayabas el disco). Lo pone `panelAbierto`, más abajo.
  const [panelesLibres, setPanelesLibres] = useState(true)
  useEffect(() => {
    const alGanar = (e) => {
      const id = e?.detail?.id
      if (id) setOfrendasGanadas((l) => (l.includes(id) ? l : [...l, id]))
    }
    window.addEventListener(EVENTO_GANADA, alGanar)
    return () => window.removeEventListener(EVENTO_GANADA, alGanar)
  }, [])
  // { modo: 'madre' | 'furia', id }: cuándo se asoman los ojos de M.A.D.R.E.
  const [ojosMadre, setOjosMadre] = useState(null)
  // La escena del trato de Argus (ZoidianDialog): la UI se va, Skulley camina
  // hasta él y la cámara se pone sobre su hombro; de ahí arranca la partida.
  const [zoidianDialogOpen, setZoidianDialogOpen] = useState(false)
  // la charla con The Unemployed Alien (DialogoAlien)
  const [alienDialogOpen, setAlienDialogOpen] = useState(false)
  useEffect(() => {
    if (!zoidianDialogOpen) return
    // lo que la partida va a necesitar, mientras Argus habla
    importOjosMadre().catch(() => {})
    importAvisoMadre().catch(() => {})
  }, [zoidianDialogOpen])
  // Hablando con el drone de M.A.D.R.E.: la UI se va y la cámara se pone sobre el hombro.
  // 'charla' al picarla; 'bienvenida' la primera vez en la experiencia (luego los controles).
  const [dialogoDron, setDialogoDron] = useState(false)
  // La ficha de un proyecto encima de la home de la completa (QuickProject): desde
  // que se pide hasta que se cierra, la UI de la home se queda escondida.
  const [proyectoTapa, setProyectoTapa] = useState(false)
  // La escena se pausa unos cuadros después de que la ficha la tapó: en esos
  // cuadros la cámara termina de regresar del diálogo (cortaBarrido).
  const [proyectoPausa, setProyectoPausa] = useState(false)
  const [dialogoModo, setDialogoModo] = useState('charla')
  // la ofrenda que te dan en cinemática (lib/misionesOfrenda.js): la de M.A.D.R.E. va con
  // dialogoModo 'entrega'; la de Argus abre su trato en modo entrega
  const [entregaMadre, setEntregaMadre] = useState(null)
  const [comentaMadre, setComentaMadre] = useState(null)
  const [entregaArgus, setEntregaArgus] = useState(null)
  const [sphereGameActive, setSphereGameActive] = useState(false)
  // Guarda de secciones durante la partida (se define junto a sectionLabel).
  // Devuelve true si bloqueó la entrada.
  const gameBlockRef = useRef(() => false)
  // Antimatter portal (section6): bloqueado hasta que el player arroje un
  // orb rojo dentro. Guests → sessionStorage; auth → persistente en DB
  // (ver src/hooks/useAchievements.js).
  const { has: hasAchievement, unlock: unlockAchievement, isLoaded: achievementsLoaded, achievements: achievementSet, unlockedAt: achievementDates } = useAchievements()
  // La quest de la ofrenda en la cuenta (lib/misionesOfrenda.js): con los logros cargados, lo de la cuenta se
  // suma a lo de este navegador y lo de aquí que falte se sube (cada paso es una llave de logro).
  const [questN, setQuestN] = useState(0)
  useEffect(() => {
    const alCambiar = () => setQuestN((n) => n + 1)
    window.addEventListener(EVENTO_QUEST, alCambiar)
    return () => window.removeEventListener(EVENTO_QUEST, alCambiar)
  }, [])
  useEffect(() => {
    if (!achievementsLoaded) return
    fusionarQuest(achievementSet)
    for (const k of llavesQuest()) if (!achievementSet.has(k)) unlockAchievement(k)
  }, [achievementsLoaded, achievementSet, questN, unlockAchievement])
  // Los props que se ganan con un logro (los lentes 3D) leen de aquí si ya se ganaron (accesoriosEstado.js)
  useEffect(() => { setLogrosDeProps(achievementSet, achievementsLoaded) }, [achievementSet, achievementsLoaded])
  // y la tienda (lib/logrosTienda.js): la skin Cyborg ya tuya y los archivos que solo salen con ella
  useEffect(() => { setLogrosTienda(achievementSet) }, [achievementSet])
  // Lo que se gana en la tienda (la mochila de Argus, gratis con su ticket): el canje recarga la página y su toast
  // sale cuando los logros ya traen el objeto, que lo otorga el servidor al cumplir el pedido (lib/ticketMochila.js)
  useEffect(() => {
    for (const logro of objetosPorAvisar()) {
      if (!achievementSet.has(logro)) continue
      yaAvisado(logro)
      const meta = ACHIEVEMENTS.find((x) => x.key === logro)
      const titulo = meta ? localizeAchievement(meta, lang).title : ''
      // una skin (la Cyborg, con el ticket oxidado) se pone en Skins; un objeto, en Props
      const esSkin = logro.startsWith('skin_')
      gameToast({
        message: lang === 'es'
          ? `¡Has obtenido ${esSkin ? 'la ' : ''}${titulo}! Póntela en Inventario → ${esSkin ? 'Skins' : 'Props'}.`
          : `You got ${esSkin ? 'the ' : ''}${titulo}! Wear it from Inventory → ${esSkin ? 'Skins' : 'Props'}.`,
        type: 'success',
        icon: <IconoTinta nombre={esSkin ? 'playera' : 'mochila'} tam={24} />,
        duration: 6500,
      })
    }
  }, [achievementSet, gameToast, lang])
  const section6Unlocked = hasAchievement('section6_unlocked')
  const [gameOverOpen, setGameOverOpen] = useState(false)
  const [gameOverScore, setGameOverScore] = useState(0)
  // Fin de partida: con END GAME o cuando el reloj llega a cero (lib/juegoEsferas.js).
  // Sella el final en el servidor y, sin sesión, aparta el score para reclamarlo.
  const terminarPartidaRef = useRef(null)
  terminarPartidaRef.current = () => {
    // Ya terminó (END GAME mientras corría el aviso del tiempo).
    if (!sphereGameActive) return
    // END GAME en el conteo: todavía no se jugaba nada, se cancela sin fin de partida.
    if (juego.conteo) { setSphereGameActive(false); return }
    const finalScore = scoreStore.get()
    detenerJuego()
    try { endGameSession(finalScore, getRewardTier(finalScore)?.tier, { authenticated }) } catch { }
    setGameOverScore(finalScore)
    setGameOverOpen(true)
    setSphereGameActive(false)
  }
  // Se acabó el tiempo: un respiro para que se vea el aviso y suene la chicharra.
  useEffect(() => escucharJuego((tipo) => {
    if (tipo === 'tiempo') setTimeout(() => terminarPartidaRef.current?.(), 1600)
  }), [])
  useEffect(() => { if (!sphereGameActive) detenerJuego() }, [sphereGameActive])

  // Sistema de skins (base / dorada / animadas por shader). Ownership: base
  // siempre, dorada por flag de perfil, shader por achievements. Ver
  // src/game/useSkinSystem.js + src/lib/skinRegistry.js + skinShaders.js.
  const {
    skins,
    activeSkinId,
    setActiveSkin,
    goldSkinUnlocked,
    goldSkinModelActive,
    goldSkinTransformActive,
    triggerGoldSkinUnlock,
  } = useSkinSystem({
    userProfile,
    achievements: achievementSet,
    // Logros cargados y, con sesión, el perfil (la dorada) también.
    ownershipKnown: achievementsLoaded && (!userProfile?.privyId || !!userProfile?.profile),
    sphereGameActive,
    gameToast,
    unlockAchievement,
  })
  const setActiveSkinRef = useRef(setActiveSkin)
  setActiveSkinRef.current = setActiveSkin

  // Modal "Mi Cuenta" (perfil / score / logros / pedidos). Se abre al hacer
  // click en el avatar cuando el user está autenticado.
  const [accountOpen, setAccountOpen] = useState(false)
  // Feedback de "conectando…" para el caso borde: el user hace click en login
  // antes de que el warm-up de Privy termine. Se limpia al quedar ready/auth.
  const [loginPending, setLoginPending] = useState(false)
  useEffect(() => {
    if (loginPending && (authReady || authenticated)) setLoginPending(false)
  }, [loginPending, authReady, authenticated])

  // Pestaña con la que abre Mi cuenta. Descargas llega por el correo del
  // pedido (?cuenta=descargas), la página del pedido o el carrito: los
  // archivos digitales solo se bajan desde la cuenta que compró. Si no hay
  // sesión, se pide y al entrar se abre la pestaña que se pidió.
  const [accountTab, setAccountTab] = useState(null)
  const accountWantedRef = useRef(null)
  const requestLogin = useCallback(() => {
    sessionStorage.setItem('skip_preloader', '1')
    if (!authReady) setLoginPending(true)
    login()
  }, [authReady, login])
  useEffect(() => {
    const onAccount = (e) => {
      const wanted = e?.detail?.tab || null
      if (authenticated) { setAccountTab(wanted); setAccountOpen(true) }
      else { accountWantedRef.current = wanted || 'achievements'; requestLogin() }
    }
    const onLogin = () => { if (!authenticated) requestLogin() }
    window.addEventListener('account-open-request', onAccount)
    window.addEventListener('auth-login-request', onLogin)
    return () => {
      window.removeEventListener('account-open-request', onAccount)
      window.removeEventListener('auth-login-request', onLogin)
    }
  }, [authenticated, requestLogin])
  useEffect(() => {
    if (!authenticated || !accountWantedRef.current) return
    setAccountTab(accountWantedRef.current)
    setAccountOpen(true)
    accountWantedRef.current = null
  }, [authenticated])
  // Enlace del correo: ?cuenta=descargas. Se monta el auth para saber si ya
  // hay sesión antes de decidir entre abrir la pestaña o pedir que entre.
  const accountParamRef = useRef(null)
  useEffect(() => {
    try {
      const url = new URL(window.location.href)
      if (url.searchParams.get('cuenta') !== 'descargas') return
      accountParamRef.current = 'downloads'
      url.searchParams.delete('cuenta')
      window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash)
      mountAuth?.()
    } catch { }
  }, [mountAuth])
  useEffect(() => {
    if (!accountParamRef.current || !(authReady || authenticated)) return
    const wanted = accountParamRef.current
    accountParamRef.current = null
    window.dispatchEvent(new CustomEvent('account-open-request', { detail: { tab: wanted } }))
  }, [authReady, authenticated])

  // (El warm-up de Privy vive más abajo, atado a homeLanded — ver el efecto
  // junto a la cascada de background loads.)
  // Exit button mode: 'close' (X) por default o 'back' (arrow) cuando una
  // sub-vista tipo project detail está activa. Sections dispatch el event.
  const [sectionCloseMode, setSectionCloseMode] = useState('close')
  useEffect(() => {
    const onMode = (e) => {
      try {
        if (e?.detail && (e.detail.mode === 'back' || e.detail.mode === 'close')) {
          setSectionCloseMode(e.detail.mode)
        }
      } catch {}
    }
    window.addEventListener('portrait-exit-mode', onMode)
    return () => window.removeEventListener('portrait-exit-mode', onMode)
  }, [])
  // El gate /skulleyglyph vive más abajo — después de que `section` esté
  // declarado en el useState correspondiente. Moverlo aquí arriba causaba
  // TDZ en producción (minified bundle evalúa deps array en render inicial).

  // Ticket del minigame en el carrito (Silver o Golden): ver useTicketDiscount.
  const { goldenTicketAvailable, ticketTier, ticketPct } = useTicketDiscount(userProfile)


  const { shown: tutorialShown, markAsShown: markTutorialShown } = useTutorialShown()
  const [tracks, setTracks] = useState([])
  const mobileMenuIds = ['section1', 'section2', 'section3', 'section4', 'section5'] // Work, About, Store, Contact, Blog
  // Menu overlay animation — see src/hooks/useMenuAnimation.js
  const MENU_ITEM_IN_MS = 260
  const MENU_ITEM_OUT_MS = 200
  const MENU_ITEM_STEP_MS = 100 // delay between each button start
  const {
    menuOpen,
    menuVisible,
    open: openMenuAnimated,
    close: closeMenuAnimated,
  } = useMenuAnimation(mobileMenuIds.length, {
    overlayMs: 260,
    itemOutMs: MENU_ITEM_OUT_MS,
    itemStepMs: MENU_ITEM_STEP_MS,
  })

  // Socials fan: close on outside click or Escape
  const socialsWrapMobileRef = useRef(null)
  const socialsWrapDesktopRef = useRef(null)
  // Settings fan (mobile/compact & desktop): close on outside click or Escape
  const settingsWrapMobileRef = useRef(null)
  const settingsWrapDesktopRef = useRef(null)
  // Right-side compact controls column: used to compute power bar safe area
  const compactControlsRef = useRef(null)
  useOutsideClickClose(socialsOpen, setSocialsOpen, [socialsWrapMobileRef, socialsWrapDesktopRef])
  useOutsideClickClose(settingsOpen, setSettingsOpen, [settingsWrapMobileRef, settingsWrapDesktopRef])
  // Forward-ref for UI animation setters that the transition system reads on
  // transition-start (they're declared later in the component). Written each
  // render so the hook's begin* callbacks always see current values.
  const uiAnimApi = useRef({})

  // URL sync helper — standalone (only needs sectionToPath from ./lib/sectionRouting.js).
  // Pulled above the hook call so beginSectionTransition can use it at transition time.
  const syncUrl = (s) => {
    if (typeof window === 'undefined') return
    const next = sectionToPath(s)
    if (window.location.pathname !== next) {
      window.history.pushState({ section: s }, '', next)
    }
  }

  // Stop psychedelic effects (defensive cleanup)
  const stopPsycho = React.useCallback(() => {
    setFx((v) => ({
      ...v,
      psychoEnabled: false,
      glitchActive: false,
      chromaOffsetX: 0,
      chromaOffsetY: 0,
      liquidStrength: 0.0,
      edgeBoost: 0.0,
    }))
  }, [setFx])
  const [isMobile, setIsMobile] = useState(false)
  // Compact UI breakpoint (same as hamburger menu threshold)
  const [isHamburgerViewport, setIsHamburgerViewport] = useState(false)
  // iPad: show joystick even if viewport > 1100 (e.g. landscape 1024px)
  const [isIpadDevice, setIsIpadDevice] = useState(false)
  // Tesla in-car browser: treat as iPad-like for joystick/power UI
  const [isTeslaBrowser, setIsTeslaBrowser] = useState(false)
  // Mobile/compact UI: small portrait + joystick + horizontal power bar
  const isMobileUi = Boolean(forceCompactUi || isHamburgerViewport || isIpadDevice || isTeslaBrowser)
  // Alias used throughout layout
  const isCompactUi = isMobileUi
  // El iPad (y cualquier pantalla táctil con la UI compacta) juega con el
  // joystick: los controles enseñan ese mando y no el teclado.
  const controlesTactiles = useMemo(() => {
    if (!isMobileUi) return false
    if (isIpadDevice || isTeslaBrowser) return true
    try { return window.matchMedia('(pointer: coarse)').matches } catch { return false }
  }, [isMobileUi, isIpadDevice, isTeslaBrowser])
  useEffect(() => {
    try { localStorage.setItem('forceCompactUi', forceCompactUi ? '1' : '0') } catch { }
  }, [forceCompactUi])
  // Dynamic safe insets for horizontal power bar (avoids overlapping portrait and buttons)
  // Power-bar safe insets (avoid overlapping portrait-left and controls-right on mobile)
  // see src/hooks/usePowerBarSafeInsets.js
  // Scrollable section UI
  // Scrollable section UI — start visible if landing on a section URL
  const [showSectionUi, setShowSectionUi] = useState(() => {
    if (typeof window === 'undefined') return false
    return pathToSection(window.location.pathname) !== 'home'
  })
  const [sectionUiAnimatingOut, setSectionUiAnimatingOut] = useState(false)
  const [sectionUiFadeIn, setSectionUiFadeIn] = useState(false)
  const sectionScrollRef = useRef(null)
  // Lenis smooth scroll instance ref
  const lenisRef = useRef(null)
  // Scroll velocity ref passed to Section1 for shader deformation
  const scrollVelocityRef = useRef(0)
  // Temporary hint to reactivate CTA/marquee when returning to HOME
  const [uiHintPortalId, setUiHintPortalId] = useState(null)
  const uiHintTimerRef = useRef(null)
  // Track which section is currently active — initialize from URL to avoid flash-of-home
  const [section, setSection] = useState(() => {
    if (typeof window === 'undefined') return 'home'
    return pathToSection(window.location.pathname)
  })
  // Auto-close the character customizer when leaving HOME (the posed camera +
  // player freeze only make sense in the 3D world).
  useEffect(() => { if (section !== 'home' && customizeOpen) setCustomizeOpen(false) }, [section, customizeOpen])
  useEffect(() => {
    if (customizeOpen && section === 'home') { entrarAislado(playerRef.current, wallFondo); return }
    setMarcoOpen(false)
    salirAislado()
    // Solo al abrir y cerrar: el color lo escribe elegirFondo.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [customizeOpen, section])

  // Jugando en escritorio la pantalla es del juego (Oscar, 2026-11-15): se van las
  // puertas de arriba a la izquierda (tapaban el puntaje), la barra de secciones y
  // el corazón de redes; se quedan el engrane, el retrato y la cuenta y el carrito.
  // 'oculta' mientras dura la partida, 'volviendo' lo que tarda en entrar de nuevo.
  const enJuego = section === 'home' && sphereGameActive && !isCompactUi
  const [uiJuego, setUiJuego] = useState(null)
  useEffect(() => {
    if (enJuego) {
      setUiJuego('oculta')
      setSocialsOpen(false)
      return undefined
    }
    setUiJuego((v) => (v === 'oculta' ? 'volviendo' : v))
    const id = setTimeout(() => setUiJuego(null), 600)
    return () => clearTimeout(id)
  }, [enJuego])
  // La clase de animación de cada pieza: la del juego manda sobre la de siempre.
  // Oculta además va `inert` (sin clics ni foco), en el JSX de cada pieza.
  const animJuego = (salida, entrada, normal) => (
    uiJuego === 'oculta' ? salida : uiJuego === 'volviendo' ? entrada : normal
  )
  const uiJuegoOculta = uiJuego === 'oculta'

  // Section dwell-time tracking + analytics flushing (see src/hooks/useDwellTimeTracking.js)
  useDwellTimeTracking(section)

  // Gate /skulleyglyph: si el user cargó la URL directa pero no tiene el
  // achievement (una vez hidratado el hook), rebotarlo a home y reescribir
  // la URL. Espera `achievementsLoaded` para no kickear a auth users que
  // aún están sincronizando. Vive aquí (no más arriba) para que `section`
  // ya esté declarado — referenciarlo en el deps array antes de declararlo
  // causaba TDZ en el bundle minificado.
  useEffect(() => {
    if (!achievementsLoaded) return
    if (section !== 'section6') return
    if (section6Unlocked) return
    try { window.history.replaceState({}, '', rutaHome()) } catch {}
    setSection('home')
  }, [achievementsLoaded, section, section6Unlocked])

  // Listen for `navigate-section` events dispatched from the M.A.D.R.E. terminal
  // (when she says "Open archive" / "Go to work", the terminal dispatches this
  // event after closing). Uses pushState + synthetic popstate so the existing
  // transition system handles the visual handoff.
  useEffect(() => {
    const handler = (e) => {
      const target = e?.detail?.section
      if (!target) return
      if (!['section1', 'section2', 'section3', 'section4', 'section5', 'section6'].includes(target)) return
      try {
        window.history.pushState({}, '', `/${sectionSlug[target] || target}`)
        window.dispatchEvent(new PopStateEvent('popstate'))
      } catch {}
    }
    window.addEventListener('navigate-section', handler)
    return () => window.removeEventListener('navigate-section', handler)
  }, [])

  // Unified transition system — owns transitionState + grid/noise/blackout overlay
  // state + the 3 begin* callbacks (grid reveal, simple fade, ripple).
  // See src/transitions/useTransitionSystem.js.
  const {
    transitionState,
    setTransitionState,
    tramaViaje,
    beginSectionTransition,
    beginSimpleFade: beginSimpleFadeTransition,
    beginRipple: beginRippleTransition,
    beginLiquidWipe,
    preloaderTargetSection, setPreloaderTargetSection,
    // section preloader (<SectionPreloader />)
    showSectionPreloader, setShowSectionPreloader,
    sectionPreloaderFading, setSectionPreloaderFading,
    sectionPreloaderReady, markSectionReady,
    // ripple / noise-mix (consumed by PostFX inside HomeScene)
    prevSceneTex, setPrevSceneTex,
    noiseMixEnabled, setNoiseMixEnabled,
    noiseMixProgress, setNoiseMixProgress,
    rippleMixRef,
    // A/B noise overlay (currently not triggered)
    noiseOverlayActive, setNoiseOverlayActive,
    noisePrevTex, setNoisePrevTex,
    noiseNextTex, setNoiseNextTex,
    noiseProgress, setNoiseProgress,
    // blackout overlay
    blackoutVisible, setBlackoutVisible,
    blackoutImmediate, setBlackoutImmediate,
  } = useTransitionSystem({
    section, setSection,
    setShowSectionUi, setSectionUiAnimatingOut, setSectionUiFadeIn,
    sectionScrollRef,
    uiAnimApi,
    glRef,
    syncUrl,
    setFx,
  })

  // (Unified + simple transition systems removed — they were built but never triggered;
  //  active transitions are beginSectionTransition + beginSimpleFadeTransition + beginRippleTransition.)

  // Unified exit-to-HOME for both the section exit button and the preloader "ENTER" button
  const exitToHomeLikeExitButton = React.useCallback((source = 'section') => {
    if (transitionState.active) return
    const shouldExit = (section !== 'home') || (source === 'preloader')
    if (!shouldExit) return

    // Preloader source: unique flow (skip overlay, show landing animation).
    // Keeps the current behavior where the boot preloader dissolves and the
    // character drops into HOME — not a section transition.
    if (source === 'preloader') {
      if (preloaderStartedRef.current) return
      preloaderStartedRef.current = true
      try { setPreloaderFadingOut(true) } catch { }
      try { setShowPreloaderOverlay(false) } catch { }
      try { setBootLoading(false) } catch { }
      try { setNavTarget('home') } catch { }
      try { setSection('home') } catch { }
      try { syncUrl('home') } catch { }
      preloaderHideTimerRef.current = window.setTimeout(() => {
        setPreloaderFadingOut(false)
        preloaderHideTimerRef.current = null
      }, 5000)
      return
    }

    // Section → HOME: shader image wipe (honeycomb glass reveal).
    try { lastExitedSectionRef.current = section } catch { }
    // UI exit animation (portrait etc. slide out while snapshot covers)
    setUiAnimPhase('exiting')
    if (uiExitTimerRef.current) clearTimeout(uiExitTimerRef.current)
    uiExitTimerRef.current = setTimeout(() => setUiAnimPhase('hidden'), 400)
    // Pre-cleanup state that should be hidden when the user arrives at HOME.
    try { setShowSectionPreloader(false); setSectionPreloaderFading(false) } catch { }
    setShowMarquee(false)
    setMarqueeAnimatingOut(false)
    setMarqueeForceHidden(true)
    try { if (ctaHideTimerRef.current) { clearTimeout(ctaHideTimerRef.current); ctaHideTimerRef.current = null } } catch { }
    try { if (ctaProgTimerRef.current) { clearInterval(ctaProgTimerRef.current); ctaProgTimerRef.current = null } } catch { }
    setShowCta(false)
    setCtaAnimatingOut(false)
    setCtaLoading(false)
    setCtaProgress(0)
    setNearPortalId(null)
    setUiHintPortalId(null)
    setCtaForceHidden(true)
    try { if (ctaForceTimerRef.current) clearTimeout(ctaForceTimerRef.current) } catch { }
    ctaForceTimerRef.current = window.setTimeout(() => { setCtaForceHidden(false); ctaForceTimerRef.current = null }, 800)
    try { setHomeLanded(false) } catch { }
    try { setNavTarget('home') } catch { }

    // Hand off the actual section swap + reveal to the grid transition system.
    beginSectionTransition('home')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [section, transitionState.active])

  const handleExitSection = React.useCallback(() => {
    exitToHomeLikeExitButton('section')
  }, [exitToHomeLikeExitButton])

  // Listen for close-button click emitted by the portrait
  useEffect(() => {
    const onExit = () => handleExitSection()
    window.addEventListener('exit-section', onExit)
    return () => window.removeEventListener('exit-section', onExit)
  }, [handleExitSection])
  const [eggActive, setEggActive] = useState(false)
  useEffect(() => { try { window.__eggActiveGlobal = eggActive } catch { } }, [eggActive])
  // Toggle glitch font globally when eggActive
  useEffect(() => {
    try {
      const cls = 'glitch-font'
      const root = document.documentElement
      const body = document.body
      if (eggActive) { root.classList.add(cls); body.classList.add(cls) }
      else { root.classList.remove(cls); body.classList.remove(cls) }
    } catch { }
  }, [eggActive])

  // Lightning bolt → white flash overlay + brief postfx boost.
  // Rewind (egg end) → VHS OSD + glitch/chromatic/noise boost for ~1.6s.
  const [boltFlashActive, setBoltFlashActive] = useState(false)
  const [vhsRewindActive, setVhsRewindActive] = useState(false)
  const boltFlashTimerRef = useRef(null)
  const vhsRewindTimerRef = useRef(null)
  const VHS_REWIND_MS = 1600
  useEffect(() => {
    const onBolt = () => {
      setBoltFlashActive(true)
      if (boltFlashTimerRef.current) clearTimeout(boltFlashTimerRef.current)
      // Flash DURATION matches LightningBolt total lifetime (~260ms) — así
      // el flash desaparece exactamente cuando el bolt termina; ni antes ni
      // después. Mismo timing para easter egg y para el strike del antimatter.
      boltFlashTimerRef.current = setTimeout(() => {
        setBoltFlashActive(false)
        boltFlashTimerRef.current = null
      }, 260)
    }
    const onRewind = () => {
      setVhsRewindActive(true)
      if (vhsRewindTimerRef.current) clearTimeout(vhsRewindTimerRef.current)
      vhsRewindTimerRef.current = setTimeout(() => {
        setVhsRewindActive(false)
        vhsRewindTimerRef.current = null
      }, VHS_REWIND_MS)
    }
    window.addEventListener('bolt-strike', onBolt)
    window.addEventListener('egg-rewind-start', onRewind)
    return () => {
      window.removeEventListener('bolt-strike', onBolt)
      window.removeEventListener('egg-rewind-start', onRewind)
      if (boltFlashTimerRef.current) clearTimeout(boltFlashTimerRef.current)
      if (vhsRewindTimerRef.current) clearTimeout(vhsRewindTimerRef.current)
    }
  }, [])

  // Helper único de desbloqueo de skin con toast (idempotente): si ya la tenías,
  // no hace nada; si es nueva, la desbloquea y muestra un toast con el nombre
  // localizado. Lo usan todos los triggers (lava / oil / slime / hologram).
  // Al despertar del final de la ofrenda Skulley se vuelve Poltergeist (Oscar, 2026-11-26): se gana ahí y, en el
  // punto más alto del remolino de runas, se la pone
  const transformarEnPoltergeist = useCallback(() => {
    unlockSkinRef.current?.('skin_poltergeist')
    try { playSfx('magiaInicia', { volume: 0.9 }) } catch { }
    // se deshace en puntos y se rearma ya con ella, sin quitar el mundo (lib/transformaSkulley.js)
    const poner = () => { try { setActiveSkinRef.current?.('poltergeist') } catch { } }
    let quieto = false
    try { quieto = window.matchMedia('(prefers-reduced-motion: reduce)').matches } catch { }
    if (quieto) { poner(); return Promise.resolve() }
    return transformarSkulley(poner)
  }, [])
  const unlockSkin = useCallback((key) => {
    try { if (hasAchievement(key)) return } catch { }
    try { unlockAchievement(key) } catch { }
    try {
      const meta = ACHIEVEMENTS.find((a) => a.key === key)
      const loc = meta ? localizeAchievement(meta, lang) : null
      gameToast({
        message: `${meta?.icon || '🎉'} ${loc?.title || (lang === 'es' ? 'Skin desbloqueada' : 'Skin unlocked')} ${lang === 'es' ? 'desbloqueada' : 'unlocked'}!`,
        type: 'success',
        duration: 4500,
      })
    } catch { }
  }, [hasAchievement, unlockAchievement, gameToast, lang])
  const unlockSkinRef = useRef(unlockSkin)
  unlockSkinRef.current = unlockSkin

  // LAVA: el rayo de la esfera corrupta debe DESARMAR/despiezar al personaje
  // (Player.jsx solo dispara el despiece si estabas dentro del radio y emite
  // 'character-disassembled-by-bolt' en ese momento exacto).
  useEffect(() => {
    const onDisassembled = () => unlockSkin('skin_lava')
    window.addEventListener('character-disassembled-by-bolt', onDisassembled)
    return () => window.removeEventListener('character-disassembled-by-bolt', onDisassembled)
  }, [unlockSkin])

  // LENTES 3D: el rayo de la esfera corrupta le pega al drone de M.A.D.R.E.
  // (DroneNPC la quema y avisa con 'madre-quemada'). Desbloquea el prop en Customize.
  useEffect(() => {
    const onQuemada = () => {
      const key = 'prop_lentes3d'
      try { if (hasAchievement(key)) return } catch { }
      try { unlockAchievement(key) } catch { }
      try {
        const meta = ACHIEVEMENTS.find((a) => a.key === key)
        const loc = meta ? localizeAchievement(meta, lang) : null
        gameToast({ message: `${meta?.icon || '🎉'} ${loc?.title || ''} ${lang === 'es' ? 'desbloqueados' : 'unlocked'}!`, type: 'success', duration: 4500 })
      } catch { }
    }
    window.addEventListener('madre-quemada', onQuemada)
    return () => window.removeEventListener('madre-quemada', onQuemada)
  }, [hasAchievement, unlockAchievement, gameToast, lang])

  // POLTERGEIST: escuchar completa la canción del lobby a media velocidad con
  // el ½× del reproductor. MusicPlayer avisa cuando la oyó entera así.
  useEffect(() => {
    const onLento = () => unlockSkin('skin_poltergeist')
    window.addEventListener(LOBBY_LENTO_EVENT, onLento)
    return () => window.removeEventListener(LOBBY_LENTO_EVENT, onLento)
  }, [unlockSkin])

  // PIXEL ART: alcanzar PIXEL_SKIN_SCORE_THRESHOLD (500) puntos en el sphere
  // game. Suscripción viva mientras el juego corre; unlockSkin ya es idempotente
  // (guard por hasAchievement) y muestra el toast localizado.
  useEffect(() => {
    if (!sphereGameActive) return undefined
    if (hasAchievement('skin_pixel')) return undefined
    const unsub = scoreStore.subscribe((score) => {
      if (score >= PIXEL_SKIN_SCORE_THRESHOLD) unlockSkin('skin_pixel')
    })
    return unsub
  }, [sphereGameActive, hasAchievement, unlockSkin])

  // OIL: tras lanzar el rayo (thunder:cast), abrir una ventana corta y contar
  // capturas de orbe por portal ('orb-captured'); si un MISMO portal recibe >=2
  // colores distintos, se gana. Reinicia la ventana en cada cast.
  useEffect(() => {
    let windowUntil = 0
    const byPortal = new Map() // portalId -> Set<color>
    const onCast = () => {
      windowUntil = performance.now() + 5000
      byPortal.clear()
    }
    const onCapture = (e) => {
      if (performance.now() > windowUntil) return
      // SOLO cuentan esferas empujadas por el shockwave del rayo — no las que
      // arrastras/empujas a mano.
      if (!e?.detail?.boltKnocked) return
      const portalId = e?.detail?.portalId
      const color = (e?.detail?.color || '').toLowerCase()
      if (!portalId || !color) return
      let set = byPortal.get(portalId)
      if (!set) { set = new Set(); byPortal.set(portalId, set) }
      set.add(color)
      if (set.size >= 2) {
        unlockSkin('skin_oilslick')
        windowUntil = 0
        byPortal.clear()
      }
    }
    window.addEventListener('thunder:cast', onCast)
    window.addEventListener('orb-captured', onCapture)
    return () => {
      window.removeEventListener('thunder:cast', onCast)
      window.removeEventListener('orb-captured', onCapture)
    }
  }, [unlockSkin])

  // SLIME: juntar las 5 babosas escondidas (progreso en localStorage). Cada
  // babosa nueva → toast de progreso; al completar las 5 → unlock de skin.
  useEffect(() => {
    let prev = getSlugCount()
    if (prev >= SLUG_TOTAL) unlockSkin('skin_slime') // por si ya estaban (recarga)
    const onSlugs = () => {
      const c = getSlugCount()
      if (c <= prev) { prev = c; return }
      prev = c
      if (c >= SLUG_TOTAL) {
        unlockSkin('skin_slime')
      } else {
        try {
          gameToast({
            message: `🐌 ${lang === 'es' ? 'Babosa de slime' : 'Slime slug'} ${c}/${SLUG_TOTAL}`,
            type: 'success',
            duration: 2600,
          })
        } catch { }
      }
    }
    window.addEventListener(SLIME_SLUGS_EVENT, onSlugs)
    return () => window.removeEventListener(SLIME_SLUGS_EVENT, onSlugs)
  }, [unlockSkin, gameToast, lang])

  // HOLOGRAM: visitar las 5 secciones de contenido >=15s c/u.
  useSectionVisitTracking(section, useCallback(() => unlockSkin('skin_hologram'), [unlockSkin]))

  // VOID backfill: cualquiera con acceso a SKULLEYGLYPH (section6_unlocked) debe
  // tener la skin Void. Cubre usuarios de intentos viejos donde el void se perdió
  // (ej. el bug de doble-unlock que se pisaba, o el guard que salía temprano).
  // Silencioso (sin toast) para no confundir al cargar.
  useEffect(() => {
    if (!achievementsLoaded) return
    if (hasAchievement('section6_unlocked') && !hasAchievement('skin_void')) {
      try { unlockAchievement('skin_void') } catch { }
    }
  }, [achievementsLoaded, hasAchievement, unlockAchievement])

  // ============= CHEAT DRAG EASTER EGG =============
  const cheatCountRef = useRef(0)
  const [cheatAlertVisible, setCheatAlertVisible] = useState(false)
  const [cheatAlertText, setCheatAlertText] = useState('')
  const cheatAlertIdRef = useRef(0)
  const [cheatDragEnabled, setCheatDragEnabled] = useState(true)
  const cheatScoreAnimRef = useRef(null)
  const cheatBlockedShownRef = useRef(false)

  // Alert queue system — guarantees each alert is visible for its full duration
  const cheatAlertQueueRef = useRef([]) // Array of { text, durationMs }
  const cheatAlertDismissTimerRef = useRef(null)
  const cheatAlertProcessingRef = useRef(false) // Prevents re-entrant processing

  // Process the next alert in the queue (or hide if empty)
  const processCheatAlertQueue = useCallback(() => {
    const queue = cheatAlertQueueRef.current
    if (queue.length === 0) {
      // Queue empty — dismiss current alert
      cheatAlertProcessingRef.current = false
      setCheatAlertVisible(false)
      return
    }
    cheatAlertProcessingRef.current = true
    const next = queue.shift()
    cheatAlertIdRef.current += 1
    setCheatAlertText(next.text)
    setCheatAlertVisible(true)
    // Schedule dismissal / next-in-queue after this alert's guaranteed duration
    if (cheatAlertDismissTimerRef.current) clearTimeout(cheatAlertDismissTimerRef.current)
    cheatAlertDismissTimerRef.current = setTimeout(() => {
      processCheatAlertQueue()
    }, next.durationMs)
  }, [])

  // Enqueue a cheat alert with guaranteed minimum display time
  const enqueueCheatAlert = useCallback((text, durationMs) => {
    cheatAlertQueueRef.current.push({ text, durationMs })
    // If no alert is currently being processed, start immediately
    if (!cheatAlertProcessingRef.current) {
      processCheatAlertQueue()
    }
    // If an alert IS showing, the new one waits in the queue
    // and will be shown after the current one's timer expires.
  }, [processCheatAlertQueue])
  // desarrollo: window.__avisoMadre('texto', ms) encola un aviso para verlo
  useEffect(() => {
    if (!import.meta.env.DEV) return undefined
    window.__avisoMadre = (texto, ms = 6000) => enqueueCheatAlert(texto, ms)
    return () => { delete window.__avisoMadre }
  }, [enqueueCheatAlert])

  // User tries to drag a sphere after being penalized
  const handleBlockedDragAttempt = () => {
    if (cheatBlockedShownRef.current) return // Show only once
    cheatBlockedShownRef.current = true
    enqueueCheatAlert(t('cheat.alertBlocked'), 6000)
  }

  // Thunder: cuando el orb rojo cae en un portal equivocado, HomeOrbs dispara
  // el evento `antimatter-orb-strike`. Acá reproducimos el trueno.
  useEffect(() => {
    // (los destellos de más del rayo que le cae a Argus, `repite`, no vuelven a tronar)
    const onStrike = (e) => { if (e?.detail?.repite) return; try { playSfx('thunder.mp3', { volume: 1.0 }) } catch {} }
    window.addEventListener('antimatter-orb-strike', onStrike)
    window.addEventListener('madre-castigo-strike', onStrike)
    return () => {
      window.removeEventListener('antimatter-orb-strike', onStrike)
      window.removeEventListener('madre-castigo-strike', onStrike)
    }
  }, [])

  // Handler del "ofrenda" system — se dispara cuando un orb del color del
  // portal entra y se captura. Para section6 (antimatter) esto desbloquea
  // el acceso; para los demás portales es un no-op (por ahora).
  const handleOfferingDelivered = (portalId /* , sphereColor */) => {
    if (portalId !== 'section6') return
    // Entregar la ofrenda a SKULLEYGLYPH desbloquea la skin Void. Va ANTES del
    // guard de section6Unlocked para que se desbloquee aunque el acceso ya
    // estuviera ganado (intentos previos donde el void se perdió).
    try { unlockAchievement('skin_void') } catch { }
    if (section6Unlocked) return
    unlockAchievement('section6_unlocked')
    try {
      gameToast({
        message: t('cta.offeringAccepted'),
        type: 'portal',
        borderColor: sectionColors['section6'],
        duration: 3200,
      })
    } catch {}
    try { playSfx('magiaInicia', { volume: 0.9 }) } catch {}
  }

  // Trampas en el juego de esferas (arrastrar una esfera con el cursor hasta un
  // portal). La primera, M.A.D.R.E. se asoma: sus ojos blancos unos segundos
  // (OjosMadreJuego, Oscar 2026-11-15) y Skulley se hace el que no fue. La
  // segunda, un aviso. La tercera es el castigo: los ojos rojos de su furia y,
  // al rato, su rayo parte a Skulley ('madre-castigo-strike': el mismo rayo del
  // juego, sin desbloquear la skin de lava); con el golpe llega todo lo demás
  // (escena roja, -9999, sin arrastre). `grave`: tocar la esfera dorada con el
  // cursor, que se castiga de inmediato (Oscar).
  const handleCheatCapture = (opts) => {
    if (cheatCountRef.current >= 3) return
    cheatCountRef.current = opts?.grave ? 3 : cheatCountRef.current + 1
    const count = cheatCountRef.current

    if (count === 1) {
      setOjosMadre({ modo: 'madre', id: Date.now() })
      // 1st cheat: character speech bubble
      try {
        window.dispatchEvent(new CustomEvent('speech-bubble-override', {
          detail: { phrasesKey: 'cheat.phrases', idx: 0, durationMs: 5000 }
        }))
      } catch { }
    } else if (count === 2) {
      // 2nd cheat: system alert (queued)
      enqueueCheatAlert(t('cheat.alert2'), 6000)
    } else if (count === 3) {
      // Sin arrastre desde ya; los ojos rojos y, cuando ya se ven todos, el rayo.
      setCheatDragEnabled(false)
      setOjosMadre({ modo: 'furia', id: Date.now() })
      // El rayo: con el drone en la escena, cuando ella azota al invocarlo
      // (vuela hacia Skulley y lo ve, Oscar 2026-11-19); si no, a su tiempo.
      let hecho = false
      let tope = 0
      const golpe = () => {
        if (hecho) return
        hecho = true
        clearTimeout(tope)
        const p = playerRef.current?.position
        try {
          window.dispatchEvent(new CustomEvent('madre-castigo-strike', { detail: { x: p?.x || 0, y: 0, z: p?.z || 0 } }))
          window.dispatchEvent(new CustomEvent('bolt-strike', { detail: { at: performance.now() } }))
        } catch { }
        castigoGolpe()
      }
      tope = setTimeout(golpe, castigarConDron(golpe) ? CASTIGO_DRON_TOPE_MS : CASTIGO_RAYO_MS)
    }
  }

  // El golpe del castigo: escena roja, el puntaje cae a -9999 y el aviso.
  const castigoGolpe = () => {
    {
      try { window.__cheatEggExtendedDrift = true } catch { }
      setEggActive(true)

      // Animate score to -9999 after a brief pause
      cheatScoreAnimRef.current = setTimeout(() => {
        const start = scoreStore.get()
        const target = -9999
        const duration = 2500
        const startTime = performance.now()
        const step = () => {
          const elapsed = performance.now() - startTime
          const progress = Math.min(1, elapsed / duration)
          const eased = 1 - Math.pow(1 - progress, 3) // ease-out cubic
          scoreStore.set(Math.round(start + (target - start) * eased))
          if (progress < 1) {
            requestAnimationFrame(step)
          }
        }
        requestAnimationFrame(step)
      }, 1500)

      // Enqueue the critical alert (9s — longer to let the user absorb the penalty)
      enqueueCheatAlert(t('cheat.alert3'), 9000)
      // Deactivate easter egg scene 12s after triggering
      setTimeout(() => setEggActive(false), 12000)
    }
  }

  // Hide/show marquee when a project detail opens/closes (Work).
  // projectDetailOpen además esconde el retrato en pantallas compactas: ahí
  // flota encima del texto de la ficha.
  const [projectDetailOpen, setProjectDetailOpen] = useState(false)
  useEffect(() => {
    const onOpen = () => { try { setMarqueeForceHidden(true); setProjectDetailOpen(true) } catch { } }
    const onClose = () => { try { setMarqueeForceHidden(false); setProjectDetailOpen(false) } catch { } }
    window.addEventListener('detail-open', onOpen)
    window.addEventListener('detail-close', onClose)
    return () => {
      window.removeEventListener('detail-open', onOpen)
      window.removeEventListener('detail-close', onClose)
    }
  }, [])
  const mainControlsRef = useRef(null)
  const [nearPortalId, setNearPortalId] = useState(null)
  // Portal 3D bajo el cursor: el marquee muestra su nombre en HOME. Mismo
  // evento que arma el cristal, pero el hover de la main nav se ignora (ahí el
  // nombre ya está escrito; el cristal sí lo escucha). Solo cambia al entrar o
  // salir de un portal, así que el re-render de App es puntual.
  const [portalHoverId, setPortalHoverId] = useState(null)
  // true cuando el marquee del home puede mostrarse al hover (se escribe en
  // cada render, junto al efecto de control del marquee).
  const homeMarqueeHoverOkRef = useRef(false)
  useEffect(() => {
    // Soltar el hover espera un respiro: entre un botón de la nav y el
    // siguiente (o de un portal a otro) hay un instante sin hover, y sin esta
    // gracia el marquee arrancaba su salida y volvía a entrar — parpadeo.
    let releaseTimer = null
    const onHover = (e) => {
      if (e?.detail?.source === 'nav') return
      const id = e?.detail?.id || null
      if (releaseTimer) { clearTimeout(releaseTimer); releaseTimer = null }
      if (id) {
        setPortalHoverId(id)
        // Atajo: el marquee se prende en el MISMO lote que el hover. Si se
        // dejara solo al efecto de control eran dos renders de App seguidos
        // (hover → efecto → marquee) y se sentía el retraso. El efecto corre
        // después con los mismos valores y React no vuelve a renderizar.
        if (homeMarqueeHoverOkRef.current) {
          if (marqueeHideTimerRef.current) { clearTimeout(marqueeHideTimerRef.current); marqueeHideTimerRef.current = null }
          setShowMarquee(true)
          setMarqueeAnimatingOut(false)
          setMarqueeLabelSection(id)
        }
      } else {
        releaseTimer = setTimeout(() => { releaseTimer = null; setPortalHoverId(null) }, 180)
      }
    }
    window.addEventListener('portal-hover', onHover)
    return () => {
      window.removeEventListener('portal-hover', onHover)
      if (releaseTimer) clearTimeout(releaseTimer)
    }
  }, [])
  const [showSectionBanner, setShowSectionBanner] = useState(false)
  const bannerTimerRef = useRef(null)
  // CTA and Marquee with exit animation
  const [showCta, setShowCta] = useState(false)
  const [ctaAnimatingOut, setCtaAnimatingOut] = useState(false)
  const ctaHideTimerRef = useRef(null)
  // CTA preloader state
  const [ctaLoading, setCtaLoading] = useState(false)
  const [ctaProgress, setCtaProgress] = useState(0)
  const [ctaColor, setCtaColor] = useState('#ffffff')
  const ctaProgTimerRef = useRef(null)
  // Force-hide CTA temporarily when exiting a section to prevent flash
  const [ctaForceHidden, setCtaForceHidden] = useState(false)

  // Nav overlay → section select. Behaves differently in-section vs HOME (auto-enter queue).
  const handleMenuSectionSelect = useCallback((id) => {
    closeMenuAnimated()
    if (gameBlockRef.current(id)) return
    if (showSectionUi) {
      if (!transitionState.active && id !== section) {
        beginSectionTransition(id)
        setPortraitGlowV((v) => v + 1)
      }
    } else {
      if (!orbActiveUi) {
        // Signal that arriving at this portal should auto-enter the section (consumed by onReachedPortal)
        if (id !== 'home') autoEnterOnArrivalRef.current = id
        setNavTarget(id)
        setPortraitGlowV((v) => v + 1)
      }
    }
    // beginSectionTransition is a stable useCallback; omitted from deps.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [closeMenuAnimated, showSectionUi, transitionState.active, section, orbActiveUi])

  // CTA onClick: preload target section + assets, animate progress bar, then fire grid transition.
  // (Extracted from inline handler when PortalCTA became its own component.)
  const handleCTAEnter = useCallback(async () => {
    try { playSfx('click', { volume: 1.0 }) } catch { }
    const target = nearPortalId || uiHintPortalId
    if (!target) return
    if (gameBlockRef.current(target)) return
    if (transitionState.active) return
    if (target === section) return
    if (ctaLoading) return
    try { setCtaColor(sectionColors[target] || '#ffffff') } catch { }
    setCtaLoading(true)
    setCtaProgress(0)
    if (ctaProgTimerRef.current) clearInterval(ctaProgTimerRef.current)
    ctaProgTimerRef.current = setInterval(() => {
      setCtaProgress((p) => Math.min(100, p + 4))
    }, 60)
    // Preload target section chunk (best-effort)
    try {
      const preloadMap = {
        section1: () => import('./components/Section1.jsx'),
        section2: () => import('./components/Section2.jsx'),
        section3: () => import('./components/Section3.jsx'),
        section4: () => import('./components/Section4.jsx'),
        section5: () => import('./components/Section5.jsx'),
        section6: () => import('./components/Section6.jsx'),
      }
      const f = preloadMap[target]
      if (typeof f === 'function') { try { await f() } catch { } }
    } catch { }
    // Preload critical Work images (subset with timeout)
    try {
      if (target === 'section1') {
        const urls = (typeof getWorkImageUrls === 'function') ? getWorkImageUrls() : []
        const subset = urls.slice(0, 6)
        const loadWithTimeout = (u, ms = 2000) => new Promise((resolve) => {
          const img = new Image()
          let done = false
          const finish = (ok) => { if (!done) { done = true; resolve(ok) } }
          const to = setTimeout(() => finish(false), ms)
          img.onload = () => { clearTimeout(to); finish(true) }
          img.onerror = () => { clearTimeout(to); finish(false) }
          img.src = u
        })
        await Promise.all(subset.map((u) => loadWithTimeout(u)))
      }
    } catch { }
    setCtaProgress(100)
    try { if (ctaProgTimerRef.current) { clearInterval(ctaProgTimerRef.current); ctaProgTimerRef.current = null } } catch { }
    window.setTimeout(() => setCtaLoading(false), 180)
    try { if (playerRef.current) prevPlayerPosRef.current?.copy(playerRef.current.position) } catch { }
    try { lastPortalIdRef.current = target } catch { }
    beginSectionTransition(target)
    setPortraitGlowV((v) => v + 1)
    // beginSectionTransition is a stable useCallback; omitted from deps to avoid thrashing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nearPortalId, uiHintPortalId, transitionState.active, section, ctaLoading])
  const ctaForceTimerRef = useRef(null)
  const [showMarquee, setShowMarquee] = useState(false)
  const [marqueeAnimatingOut, setMarqueeAnimatingOut] = useState(false)
  const marqueeHideTimerRef = useRef(null)
  const [marqueeLabelSection, setMarqueeLabelSection] = useState(null)
  const lastExitedSectionRef = useRef(null)
  const [marqueePinned, setMarqueePinned] = useState({ active: false, label: null })
  const [marqueeForceHidden, setMarqueeForceHidden] = useState(false)
  const [landingBannerActive, setLandingBannerActive] = useState(false)
  const [scrollbarW, setScrollbarW] = useState(0)
  const [sectionScrollProgress, setSectionScrollProgress] = useState(0)
  // Fade-to-black overlay state lives in useTransitionSystem now (blackoutVisible,
  // setBlackoutVisible, blackoutImmediate, setBlackoutImmediate are destructured above).
  const blackoutTimerRef = useRef(null)

  // Failsafe: never allow a stuck blackout overlay.
  useEffect(() => {
    if (!blackoutVisible) return undefined
    const id = window.setTimeout(() => {
      try { setBlackoutImmediate(false); setBlackoutVisible(false) } catch { }
    }, 1500)
    return () => { try { window.clearTimeout(id) } catch { } }
  }, [blackoutVisible])
  // Global boot preloader
  // En la versión rápida no hay preloader: el retrato y el carrito montan desde el inicio.
  const [bootLoading, setBootLoading] = useState(!VERSION_RAPIDA)
  // Main scene warm-up after "Enter": avoids hitch from mounting everything in a single frame
  const [mainWarmStage, setMainWarmStage] = useState(0) // 0=min, 1=env/lights, 2=particles/orbs/post/shadows
  const [bootAllDone, setBootAllDone] = useState(false)
  const [characterReady, setCharacterReady] = useState(false)
  // La música arranca con "Experiencia completa" del preloader (el gesto que
  // deja sonar el audio). /simple y /world llegan recargando desde otra página
  // (sus botones o "Lanzar experiencia completa"), así que arrancan ya puestas:
  // suena en cuanto el navegador lo permita (ver el efecto de abajo).
  const [audioReady, setAudioReady] = useState(MUSICA_AL_LLEGAR)
  const [preloaderFadingOut, setPreloaderFadingOut] = useState(false)
  const [showPreloaderOverlay, setShowPreloaderOverlay] = useState(() => {
    if (typeof window === 'undefined') return true
    // La versión rápida llega desde la puerta del preloader de scroll.
    if (VERSION_RAPIDA) return false
    // /world entra sin pintarlo, pero lo deja puesto (ENTRAR_DIRECTO).
    if (ENTRAR_DIRECTO) return true
    try {
      if (window.location.search.includes('privy_') || sessionStorage.getItem('skip_preloader') === '1') {
        return false
      }
      // Solo en la pantalla principal (/).
      return PUERTA_DE_LLEGADA === 'principal'
    } catch { return true }
  })
  // Whether the character has landed (show UI afterwards)
  // If preloader was skipped (OAuth return), character is already in scene
  const [homeLanded, setHomeLanded] = useState(!showPreloaderOverlay)
  // UI animation system: controls menu and portrait enter/exit
  // 'hidden' | 'entering' | 'visible' | 'exiting'
  const [uiAnimPhase, setUiAnimPhase] = useState(!showPreloaderOverlay ? 'visible' : 'hidden')
  const uiEnterTimerRef = useRef(null)  // Timer for entering -> visible
  const uiExitTimerRef = useRef(null)   // Timer for exiting -> hidden (do NOT clear in useEffect)

  // Fill the forward-ref used by useTransitionSystem (declared earlier in render).
  // Written on every render so begin* callbacks always read current setters.
  uiAnimApi.current.setUiAnimPhase = setUiAnimPhase
  uiAnimApi.current.uiExitTimerRef = uiExitTimerRef
  uiAnimApi.current.setHomeLanded = setHomeLanded

  // La primera vez en la experiencia la UI espera a la bienvenida del drone y a
  // los controles (tutorial_shown); hasta entonces se queda escondida.
  const bienvenidaPendiente = !VERSION_RAPIDA && !tutorialShown && section === 'home'
  // UI animation logic
  useEffect(() => {
    const inHome = section === 'home'

    if (inHome) {
      // In HOME: UI enters when homeLanded is true
      if (dialogoDron || zoidianDialogOpen || alienDialogOpen || bienvenidaPendiente || proyectoTapa || finalOfrenda) {
        // hablando con el drone o con Argus (o esperando la bienvenida, o con la ficha de un proyecto): la UI sale animada y se queda escondida
        if (uiAnimPhase === 'visible' || uiAnimPhase === 'entering') {
          setUiAnimPhase('exiting')
          if (uiExitTimerRef.current) clearTimeout(uiExitTimerRef.current)
          uiExitTimerRef.current = setTimeout(() => setUiAnimPhase('hidden'), 400)
        }
      } else if (homeLanded && uiAnimPhase !== 'visible' && uiAnimPhase !== 'entering' && uiAnimPhase !== 'exiting') {
        setUiAnimPhase('entering')
      } else if (!homeLanded && uiAnimPhase !== 'hidden' && uiAnimPhase !== 'exiting') {
        // Character hasn't landed, hide UI (but don't interrupt exiting)
        setUiAnimPhase('hidden')
      }
    } else {
      // In sections: UI enters animated after the iris finishes
      // Small delay (150ms) to ensure it has visually completed
      if (!transitionState.active && uiAnimPhase === 'hidden') {
        if (uiEnterTimerRef.current) clearTimeout(uiEnterTimerRef.current)
        uiEnterTimerRef.current = setTimeout(() => setUiAnimPhase('entering'), 150)
      }
    }

    // Only clear the enter timer in cleanup (exit timer must always complete)
    return () => {
      if (uiEnterTimerRef.current) {
        clearTimeout(uiEnterTimerRef.current)
      }
    }
  }, [section, homeLanded, transitionState.active, uiAnimPhase, dialogoDron, zoidianDialogOpen, alienDialogOpen, bienvenidaPendiente, proyectoTapa, finalOfrenda])

  // El deck de música se monta UNA vez (al primer aterrizaje, o al entrar
  // directo a una sección) y ya no se desmonta. Antes colgaba de `homeLanded`
  // tal cual, pero el sistema de transiciones lo pone en false al entrar a una
  // sección: el deck se desmontaba y la música se cortaba.
  const [musicDeckMounted, setMusicDeckMounted] = useState(false)
  useEffect(() => {
    if (musicDeckMounted) return
    if (homeLanded || (section !== 'home' && !showPreloaderOverlay && !bootLoading)) setMusicDeckMounted(true)
  }, [musicDeckMounted, homeLanded, section, showPreloaderOverlay, bootLoading])

  // entering → visible al terminar la animación de entrada. Vive en su propio
  // efecto a propósito: cuando estaba dentro del de arriba, setUiAnimPhase
  // ('entering') re-disparaba ese efecto, su cleanup cancelaba este timer y la
  // UI se quedaba en 'entering' para siempre — y como esa fase tiene
  // prioridad en las clases, el marquee nunca recibía su animación de salida.
  useEffect(() => {
    if (uiAnimPhase !== 'entering') return undefined
    const id = setTimeout(() => setUiAnimPhase((p) => (p === 'entering' ? 'visible' : p)), 500)
    return () => clearTimeout(id)
  }, [uiAnimPhase])

  // Warm-up de Privy: el chunk de auth (@privy-io + Solana connectors) se parte
  // en un lazy chunk que normalmente se baja apenas el user hace click en login
  // → 2-4s de espera percibida. Lo pre-montamos para que `privy.ready` ya sea
  // true al hacer click → login instantáneo. mountAuth() solo monta el shell,
  // NO dispara el modal.
  //
  // Atado a homeLanded, no a idle: son 1.87MB crudos de JS, y con el hilo
  // teniendo huecos durante el preloader el requestIdleCallback disparaba ahí
  // mismo (medido: el chunk entraba a los 1.3s, en plena ventana del
  // preloader). El `timeout: 4000` era un techo, no un piso.
  useEffect(() => {
    if (authenticated || !homeLanded) return undefined
    // Sin un app ID válido (ej. local sin VITE_PRIVY_APP_ID) Privy revienta al
    // inicializar. No warm-up en ese caso — el login on-click sigue protegido
    // por el error boundary del AuthProvider.
    if (!import.meta.env.VITE_PRIVY_APP_ID) return undefined
    let id = null
    const warm = () => { try { mountAuth?.() } catch {} }
    if (typeof window !== 'undefined' && 'requestIdleCallback' in window) {
      id = window.requestIdleCallback(warm, { timeout: 4000 })
      return () => { try { window.cancelIdleCallback?.(id) } catch {} }
    }
    id = setTimeout(warm, 2500)
    return () => clearTimeout(id)
  }, [mountAuth, authenticated, homeLanded])

  // Si el navegador no deja sonar sin un gesto en esta página, el primer clic,
  // toque o tecla despierta la música y los efectos (MusicPlayer reanuda su
  // audio con `audio-unlock` dentro del mismo gesto).
  useEffect(() => {
    if (!MUSICA_AL_LLEGAR) return undefined
    const despertar = () => {
      try { unlockSfx() } catch { }
      try { window.dispatchEvent(new CustomEvent('audio-unlock')) } catch { }
      quitar()
    }
    const quitar = () => {
      window.removeEventListener('pointerdown', despertar, true)
      window.removeEventListener('keydown', despertar, true)
    }
    window.addEventListener('pointerdown', despertar, true)
    window.addEventListener('keydown', despertar, true)
    return quitar
  }, [])

  // Ya en la home, en un rato libre, el contexto de las muestras de skins compila su programa en paralelo: si no,
  // lo compilaba al abrir el Inventario (SkinSwatch.jsx)
  useEffect(() => {
    if (VERSION_RAPIDA || !homeLanded) return undefined
    const libre = window.requestIdleCallback || ((f) => setTimeout(f, 1))
    const id = setTimeout(() => libre(() => precalentarMuestras()), 2500)
    return () => clearTimeout(id)
  }, [homeLanded])

  // La primera vez que Skulley aterriza: el drone de M.A.D.R.E. da la bienvenida
  // en su diálogo y, al cerrarlo, se abren los controles (Oscar, 2026-11-19;
  // antes salían solos los controles).
  const tutorialTriggeredRef = useRef(false)
  useEffect(() => {
    if (VERSION_RAPIDA) return undefined
    if (homeLanded && !tutorialShown && !tutorialTriggeredRef.current) {
      tutorialTriggeredRef.current = true
      const timer = setTimeout(() => {
        setDialogoModo('bienvenida')
        setDialogoDron(true)
      }, 450)
      return () => clearTimeout(timer)
    }
  }, [homeLanded, tutorialShown])

  const preloaderStartedRef = useRef(false)
  const preloaderHideTimerRef = useRef(null)
  // Timer to disable bootLoading + unmount overlay (prevents full-screen preloader flash)
  const preloaderBootSwapTimerRef = useRef(null)
  // Expose global controls (no 3D preloader camera anymore)
  useEffect(() => {
    try {
      // eslint-disable-next-line no-underscore-dangle
      window.pausePreloaderCamera = () => { }
      // eslint-disable-next-line no-underscore-dangle
      window.resumePreloaderCamera = () => { }
    } catch { }
  }, [])

  // Close menu overlay with Escape
  useEffect(() => {
    if (!menuOpen) return undefined
    // Marca la tecla como usada para que el Escape de la sección (en window) no
    // te saque de ella al cerrar el menú. Llamaba a un setMenuOpen que aquí no
    // existe y el try/catch se tragaba el error: Escape nunca cerró este menú.
    const onKeyDown = (e) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return
      e.preventDefault()
      closeMenuAnimated()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [menuOpen, closeMenuAnimated])

  // Minimal preload: only the main character for fast entry.
  // bootAllDone es una señal REAL: DefaultLoadingManager.onLoad dispara cuando
  // el GLB terminó de descargar Y parsear (incluye draco/ktx2). El preloader
  // usa esto para habilitar ENTER y para cerrar la barra post-ENTER.
  useEffect(() => {
    let cancelled = false
    let restoreManager = null
    let fallbackTimer = null
    const markDone = () => {
      if (cancelled) return
      if (fallbackTimer) { window.clearTimeout(fallbackTimer); fallbackTimer = null }
      try { restoreManager?.() } catch { }
      restoreManager = null
      setBootAllDone(true)
    }
      ; (async () => {
        try {
          const [{ useGLTF }, three, { extendGLTFLoaderKTX2 }, { URL_LENTES, URL_LENTES3D, URL_BOXERS, URL_CHAMARRA, URL_HOODIE, URL_TENIS, URL_INFLADA, URL_PANTALONES, URL_MUNEQUERAS, URL_BEANIE, URL_CORRER, URL_IDLE }] = await Promise.all([
            import('@react-three/drei'),
            import('three'),
            import('./lib/ktx2Setup.js'),
            import('./lib/accesoriosEstado.js'),
          ])
          if (cancelled) return
          // Durante el boot nadie más carga por el DefaultLoadingManager
          // (los background loads esperan a !showPreloaderOverlay), así que
          // onLoad == personaje listo. Handlers se restauran al terminar.
          const mgr = three.DefaultLoadingManager
          const prevOnLoad = mgr.onLoad
          restoreManager = () => { mgr.onLoad = prevOnLoad }
          mgr.onLoad = () => {
            try { prevOnLoad?.() } catch { }
            markDone()
          }
          // Si el modelo ya estaba en caché, preload no descarga nada y onLoad
          // nunca llega: pasaba al regresar de la versión de teléfono (usa el
          // mismo character.glb) al agrandar la ventana, y el ENTER tardaba los
          // 12 s del respaldo (Oscar, 2026-10-30). La descarga arranca dentro
          // de la misma llamada (loader.load → itemStart), así que basta ver si
          // hubo alguna.
          let descargo = false
          const prevItemStart = mgr.itemStart
          mgr.itemStart = function (url) {
            descargo = true
            return prevItemStart.call(this, url)
          }
          try {
            useGLTF.preload(`${import.meta.env.BASE_URL}character.glb`, true, true, extendGLTFLoaderKTX2)
            // Los lentes y el correr los pide el Player al montarse: que bajen con el personaje
            useGLTF.preload(URL_LENTES, true)
            useGLTF.preload(URL_BOXERS, true)
            useGLTF.preload(URL_CHAMARRA, true)
            useGLTF.preload(URL_HOODIE, true)
            useGLTF.preload(URL_TENIS, true)
            useGLTF.preload(URL_INFLADA, true)
            useGLTF.preload(URL_PANTALONES, true)
            useGLTF.preload(URL_MUNEQUERAS, true)
            useGLTF.preload(URL_BEANIE, true)
            useGLTF.preload(URL_LENTES3D, true)
            useGLTF.preload(URL_CORRER, true)
            useGLTF.preload(URL_IDLE, true)
          } finally {
            mgr.itemStart = prevItemStart
          }
          if (!descargo) { markDone(); return }
          // Red de seguridad: si el manager nunca dispara (error de red,
          // asset bloqueado) no dejamos al usuario atorado en el terminal.
          fallbackTimer = window.setTimeout(markDone, 12000)
        } catch {
          markDone()
        }
      })()
    return () => {
      cancelled = true
      if (fallbackTimer) window.clearTimeout(fallbackTimer)
      try { restoreManager?.() } catch { }
    }
  }, [])

  useEffect(() => {
    if (sessionStorage.getItem('skip_preloader') === '1') {
      sessionStorage.removeItem('skip_preloader')
    }
  }, [])

  // Load secondary assets in background AFTER landing (non-blocking).
  // Gate en homeLanded (no en !showPreloaderOverlay): antes esta cascada —
  // 5 GLBs con draco/KTX2, chunks de sección y 10 decodeAudioData — caía a
  // +500ms del ENTER, exactamente encima de la caída del personaje. El nav
  // no existe hasta el aterrizaje, así que nada de esto se necesita antes.
  const backgroundLoadedRef = useRef(false)
  useEffect(() => {
    // homeLanded se apaga/prende en cada transición — correr solo una vez.
    if (!homeLanded || backgroundLoadedRef.current) return undefined
    const loadInBackground = async () => {
      backgroundLoadedRef.current = true
      try {
        // Secondary GLBs. housebird.glb y housebirdPink.glb salieron de la
        // lista: nadie los referencia (FloatingHousebirds usa housebirdWhite
        // + skullkid). skullkid.glb (1.18MB) SÍ se usa y no estaba.
        const glbList = [
          `${import.meta.env.BASE_URL}characterStone.glb`,
          // characterGold.glb ya no se usa — gold es shader (modo 6).
          `${import.meta.env.BASE_URL}grave_lowpoly.glb`,
          `${import.meta.env.BASE_URL}3dmodels/housebirdWhite.glb`,
          `${import.meta.env.BASE_URL}3dmodels/skullkid.glb`,
        ]
        // La versión rápida no tiene escena 3D: ni sus GLB ni su HDR.
        if (!VERSION_RAPIDA) {
          try {
            const [{ useGLTF }, { extendGLTFLoaderKTX2 }] = await Promise.all([
              import('@react-three/drei'),
              import('./lib/ktx2Setup.js'),
            ])
            glbList.forEach((url) => { try { useGLTF.preload(url, true, true, extendGLTFLoaderKTX2) } catch { } })
          } catch { }
          // HDR
          fetch(`${import.meta.env.BASE_URL}light.hdr`, { cache: 'force-cache' }).catch(() => { })
        }
        // HDR del Environment de FloatingHousebirds (Section2), 128 KB.
        fetch(`${import.meta.env.BASE_URL}light-about.hdr`, { cache: 'force-cache' }).catch(() => { })
        // GIF del SectionPreloader — antes se descargaba en la PRIMERA transición.
        try { const img = new Image(); img.src = `${import.meta.env.BASE_URL}preloader.gif` } catch { }
        // Lazy-loaded sections + hijos lazy que la precarga del padre no arrastra
        import('./components/Section1.jsx').catch(() => { })
        import('./components/Section2.jsx').catch(() => { })
        import('./components/Section3.jsx').catch(() => { })
        import('./components/Section4.jsx').catch(() => { })
        import('./components/Section5.jsx').catch(() => { })
        import('./components/Section6.jsx').catch(() => { })
        import('./components/FloatingHousebirds.jsx').catch(() => { })
        // SFX
        const fxList = ['hover', 'click', 'magiaInicia', 'sparkleBom', 'sparkleFall', 'stepSoft', 'thunder.mp3', 'rewind.mp3']
        try { preloadSfx(fxList) } catch { }
      } catch { }
    }
    // Deja respirar el aterrizaje (sparks + HUD entrando) y espera un idle.
    let idleId = null
    const timer = setTimeout(() => {
      if ('requestIdleCallback' in window) {
        idleId = window.requestIdleCallback(loadInBackground, { timeout: 4000 })
      } else {
        loadInBackground()
      }
    }, 1200)
    return () => {
      clearTimeout(timer)
      try { if (idleId != null) window.cancelIdleCallback(idleId) } catch { }
    }
  }, [homeLanded])

  // Pre-mount the scene when the character is loaded
  const [scenePreMounted, setScenePreMounted] = React.useState(false)
  useEffect(() => {
    if (!bootAllDone) return
    // Scene ready immediately - no unnecessary delays
    setBootLoading(false)
    setScenePreMounted(true)
  }, [bootAllDone])

  // Activate full FX DETRÁS del preloader, en cuanto la escena pre-montó.
  // Antes esperaba a +800ms después del ENTER, lo que ponía tres costos en
  // plena caída del personaje: el mount+compile del composer de PostFX, el
  // swap lowPerf→full de Environment (material del piso) y el de FakeGrass.
  // Ahora los tres ocurren tapados por el overlay, y PreloaderWarmRender
  // (HomeScene) los compila ahí mismo con el frameloop aún pausado. El delay
  // de 900ms deja pasar el mainWarmStage 2 (a +600ms) antes de sumar carga.
  useEffect(() => {
    if (!scenePreMounted) { setFxWarm(false); return undefined }
    const id = window.setTimeout(() => { try { setFxWarm(true) } catch { } }, 900)
    return () => window.clearTimeout(id)
  }, [scenePreMounted])

  // Si la primera pantalla es una sección (/about, /work… directo), el home se
  // monta detrás pero su warm-up solo corría con el preloader encima: regresar
  // al home compilaba 47 programas en un cuadro (1.4 s congelado en visita
  // repetida, medido el 2026-11-11, rendimiento.md). Aquí se enciende ese mismo
  // warm-up en segundo plano, ya con la sección asentada y en un rato libre, una
  // sola vez y solo si el home todavía no se ha mostrado. Mientras dura, HomeScene
  // arma la escena como en home (`comoHome`) para compilar lo que verá al
  // regresar; se apaga al llegar al home o al irse a otra sección.
  const [sectionHomeWarm, setSectionHomeWarm] = useState(false)
  const sectionWarmUsedRef = useRef(false)
  // El warm-up del home terminó: la palabra del preloader ya puede irse.
  const [homeWarmDone, setHomeWarmDone] = useState(false)
  const onHomeWarmDone = useCallback(() => setHomeWarmDone(true), [])
  useEffect(() => {
    if (section === 'home') { sectionWarmUsedRef.current = true; return undefined }
    if (sectionWarmUsedRef.current || showPreloaderOverlay || !fxWarm || mainWarmStage < 2) return undefined
    let idleId = null
    const timer = window.setTimeout(() => {
      const go = () => { sectionWarmUsedRef.current = true; setSectionHomeWarm(true) }
      if ('requestIdleCallback' in window) idleId = window.requestIdleCallback(go, { timeout: 3000 })
      else go()
    }, 3000)
    return () => {
      window.clearTimeout(timer)
      try { if (idleId != null) window.cancelIdleCallback(idleId) } catch { }
    }
  }, [section, showPreloaderOverlay, fxWarm, mainWarmStage])
  useEffect(() => {
    if (sectionHomeWarm && (section === 'home' || (transitionState?.active && transitionState.to !== 'home'))) setSectionHomeWarm(false)
  }, [sectionHomeWarm, section, transitionState])

  // ── Entrada directa desde la versión rápida (ENTRAR_DIRECTO) ─────────────
  // El preloader no se pinta pero sigue "puesto" (showPreloaderOverlay), así la
  // escena hace su warm-up igual que detrás de él. El iris tapa desde el inicio;
  // cuando la escena está lista (o vence el tope) sale como Entrar.
  const [entrarTope, setEntrarTope] = useState(false)
  const entradaHechaRef = useRef(false)
  useEffect(() => {
    if (!ENTRAR_DIRECTO) return undefined
    irisTapar({ color: CORTINA_LLEGADA || IRIS_ENTRAR })
    const mascota = window.setTimeout(() => { if (!entradaHechaRef.current) irisWaiting(true) }, CORTINA_LLEGADA ? 0 : 600)
    const tope = window.setTimeout(() => setEntrarTope(true), ENTRAR_TOPE_MS)
    return () => { window.clearTimeout(mascota); window.clearTimeout(tope) }
  }, [])
  useEffect(() => {
    if (!ENTRAR_DIRECTO || entradaHechaRef.current) return undefined
    if (!(bootAllDone && scenePreMounted && (homeWarmDone || entrarTope))) return undefined
    entradaHechaRef.current = true
    try { exitToHomeLikeExitButton('preloader') } catch { }
    const id = window.setTimeout(() => irisOpen({ x: window.innerWidth / 2, y: window.innerHeight * 0.55 }), 260)
    return () => window.clearTimeout(id)
  }, [bootAllDone, scenePreMounted, homeWarmDone, entrarTope, exitToHomeLikeExitButton])

  // ── Llegada a la pantalla principal desde una versión (CORTINA_LLEGADA) ──
  // Tapada desde el primer render, para que no se vea el hueco mientras baja el
  // chunk del preloader; DesktopScrollPreloader abre el iris con Skulley listo.
  const CORTINA_PRINCIPAL = CORTINA_LLEGADA && PUERTA_DE_LLEGADA === 'principal' && showPreloaderOverlay ? CORTINA_LLEGADA : null
  const cortinaPrincipalRef = useRef(CORTINA_PRINCIPAL)
  useEffect(() => {
    if (!cortinaPrincipalRef.current) return
    irisTapar({ color: cortinaPrincipalRef.current })
    irisWaiting(true)
  }, [])

  // ── Llegada a la versión rápida desde la completa (CORTINA_LLEGADA) ──────
  // Tapada en el azul con el que la completa se fue y con la mascota; el iris
  // se abre cuando QuickHome avisa que Skulley y las fuentes ya están (o al
  // tope), como al regresar de una sección.
  const [quickLista, setQuickLista] = useState(false)
  const [quickTope, setQuickTope] = useState(false)
  const quickAbiertaRef = useRef(false)
  useEffect(() => {
    if (!VERSION_RAPIDA || !CORTINA_LLEGADA) return undefined
    irisTapar({ color: CORTINA_LLEGADA })
    irisWaiting(true)
    const tope = window.setTimeout(() => setQuickTope(true), RAPIDA_LLEGADA_TOPE_MS)
    return () => window.clearTimeout(tope)
  }, [])
  useEffect(() => {
    if (!VERSION_RAPIDA || !CORTINA_LLEGADA || quickAbiertaRef.current) return
    if (!quickLista && !quickTope) return
    quickAbiertaRef.current = true
    irisOpen({ x: window.innerWidth / 2, y: window.innerHeight * 0.55 })
  }, [quickLista, quickTope])

  // Stage warm-up to reduce stutter on "Enter" - delays optimized for shader compilation
  useEffect(() => {
    if (bootLoading) { setMainWarmStage(0); return undefined }
    // Stage 1: Environment and lights (immediate) - lets shaders start compiling
    setMainWarmStage(1)
    // Stage 2: particles, orbs, post-processing - extended delay for GPU
    // 600ms allows most shaders to finish compiling before adding more work
    const t2 = window.setTimeout(() => { try { setMainWarmStage(2) } catch { } }, 600)
    return () => { try { window.clearTimeout(t2) } catch { } }
  }, [bootLoading])

  // (Acá vivía un bloque titulado "Shader pre-compilation: force compile the
  // scene before the user sees it" que NO compilaba nada: hacía
  // `gl.setRenderTarget(null)` —que solo desvincula un framebuffer— y después
  // un `console.debug`. Ni un `gl.render()` ni un `gl.compile()`. El comentario
  // describía una intención que el código nunca ejecutó, y mientras tanto
  // `PauseFrameloop` tenía la escena congelada durante todo el preloader.
  //
  // El calentamiento real ahora ocurre solo: la escena renderiza detrás del
  // overlay (ver PauseFrameloop en HomeScene.jsx) y el composer monta antes
  // del ENTER (ver el efecto de `fxWarm` arriba). Renderizar de verdad compila
  // con el set de defines definitivo — que es justo lo que un `compile()`
  // prematuro NO consigue.)
  // Custom scrollbar (Work sections): dynamic thumb + drag support + snap buttons
  const scrollTrackRef = useRef(null)
  const [scrollThumb, setScrollThumb] = useState({ height: 12, top: 0 })
  const isDraggingThumbRef = useRef(false)
  const navHeightRef = useRef(0) // Ref for callbacks before navHeight state is declared

  const updateScrollbarFromScroll = React.useCallback(() => {
    try {
      const scroller = sectionScrollRef.current
      const track = scrollTrackRef.current
      if (!scroller || !track) return
      const trackRect = track.getBoundingClientRect()
      const trackH = Math.max(0, Math.round(trackRect.height))
      const sh = Math.max(1, scroller.scrollHeight || 1)
      const ch = Math.max(1, scroller.clientHeight || 1)
      const maxScroll = Math.max(1, sh - ch)
      const ratioVisible = Math.max(0, Math.min(1, ch / sh))
      const thumbH = Math.max(12, Math.round(trackH * ratioVisible))
      const ratioTop = Math.max(0, Math.min(1, (scroller.scrollTop || 0) / maxScroll))
      const top = Math.round((trackH - thumbH) * ratioTop)
      setScrollThumb((t) => (t.height !== thumbH || t.top !== top ? { height: thumbH, top } : t))
    } catch { }
  }, [])

  // Detect mobile viewport to avoid positioning offsets that break centering
  useEffect(() => {
    const mql = window.matchMedia('(max-width: 640px)')
    const update = () => setIsMobile(Boolean(mql.matches))
    update()
    try { mql.addEventListener('change', update) } catch { window.addEventListener('resize', update) }
    return () => { try { mql.removeEventListener('change', update) } catch { window.removeEventListener('resize', update) } }
  }, [])

  // Detect hamburger breakpoint (<=1100px) for UI alignment (music + language)
  useEffect(() => {
    const mql = window.matchMedia('(max-width: 1100px)')
    const update = () => setIsHamburgerViewport(Boolean(mql.matches))
    update()
    try { mql.addEventListener('change', update) } catch { window.addEventListener('resize', update) }
    return () => { try { mql.removeEventListener('change', update) } catch { window.removeEventListener('resize', update) } }
  }, [])

  // Detect iPad (includes iPadOS reporting MacIntel + touch)
  useEffect(() => {
    try {
      const ua = (navigator.userAgent || '')
      const isIpadUa = /iPad/i.test(ua)
      const isIpadOs = (navigator.platform === 'MacIntel' && (navigator.maxTouchPoints || 0) > 1)
      setIsIpadDevice(Boolean(isIpadUa || isIpadOs))
    } catch {
      setIsIpadDevice(false)
    }
  }, [])

  // Detect Tesla browser (UA typically includes "Tesla/..." or "QtCarBrowser")
  useEffect(() => {
    try {
      const ua = (navigator.userAgent || '')
      const isTeslaUa = /Tesla\/\S+/i.test(ua) || /QtCarBrowser/i.test(ua)
      setIsTeslaBrowser(Boolean(isTeslaUa))
    } catch {
      setIsTeslaBrowser(false)
    }
  }, [])

  // Hidden by default on mobile; visible only when the user opens it
  useEffect(() => {
    if (isMobile) setShowMusic(false)
  }, [isMobile])

  useEffect(() => {
    // Recompute on layout/resize and when section UI toggles
    const onResize = () => updateScrollbarFromScroll()
    window.addEventListener('resize', onResize)
    const t = setTimeout(updateScrollbarFromScroll, 80)
    return () => { window.removeEventListener('resize', onResize); clearTimeout(t) }
  }, [updateScrollbarFromScroll, showSectionUi])

  // Horizontal power bar: keep it within the gap between portrait (left) and controls (right)
  const powerSafeInsets = usePowerBarSafeInsets({ isCompactUi, compactControlsRef, section })

  // On entering WORK, just show the UI (no more centering/snapping needed)
  useEffect(() => {
    if (section === 'section1') {
      try { setSectionUiFadeIn(true) } catch { }
    }
  }, [section])

  // Initialize/destroy Lenis smooth scroll when section UI is active.
  // Lenis is dynamic-imported so it stays out of the eager vendor chunk —
  // it's only needed once the user lands inside a section.
  useEffect(() => {
    const wrapper = sectionScrollRef.current
    if (!wrapper || !showSectionUi) {
      if (lenisRef.current) {
        try { lenisRef.current.destroy() } catch { }
        lenisRef.current = null
      }
      return
    }
    let cancelled = false
    let lenis = null
    let raf = 0
    ;(async () => {
      const { default: Lenis } = await import('lenis')
      if (cancelled || !sectionScrollRef.current) return
      lenis = new Lenis({
        wrapper,
        content: wrapper.firstElementChild || wrapper,
        lerp: 0.18,
        smoothWheel: true,
        syncTouch: true,
      })
      lenisRef.current = lenis
      const tick = (time) => {
        try {
          lenis.raf(time)
          scrollVelocityRef.current = lenis.velocity || 0
        } catch { }
        raf = requestAnimationFrame(tick)
      }
      raf = requestAnimationFrame(tick)
    })()
    return () => {
      cancelled = true
      if (raf) cancelAnimationFrame(raf)
      if (lenis) { try { lenis.destroy() } catch { } }
      lenisRef.current = null
      scrollVelocityRef.current = 0
    }
  }, [showSectionUi, section])

  // Dragging the thumb
  useEffect(() => {
    const onMove = (e) => {
      if (!isDraggingThumbRef.current) return
      try {
        const scroller = sectionScrollRef.current
        const track = scrollTrackRef.current
        if (!scroller || !track) return
        const rect = track.getBoundingClientRect()
        const trackH = Math.max(1, rect.height)
        const clientY = (e.touches && e.touches[0] ? e.touches[0].clientY : (e.changedTouches && e.changedTouches[0] ? e.changedTouches[0].clientY : (e.clientY || 0)))
        const pos = Math.max(0, Math.min(trackH, clientY - rect.top))
        const sh = Math.max(1, scroller.scrollHeight || 1)
        const ch = Math.max(1, scroller.clientHeight || 1)
        const maxScroll = Math.max(1, sh - ch)
        const thumbH = Math.max(12, Math.round(trackH * Math.max(0, Math.min(1, ch / sh))))
        const ratio = Math.max(0, Math.min(1, (pos - thumbH / 2) / Math.max(1, trackH - thumbH)))
        const nextTop = Math.round((trackH - thumbH) * ratio)
        setScrollThumb((t) => (t.height !== thumbH || t.top !== nextTop ? { height: thumbH, top: nextTop } : t))
        scroller.scrollTop = Math.round(maxScroll * ratio)
        if (e.cancelable) e.preventDefault()
      } catch { }
    }
    const onUp = () => { isDraggingThumbRef.current = false }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
    window.addEventListener('mouseleave', onUp)
    window.addEventListener('touchmove', onMove, { passive: false })
    window.addEventListener('touchend', onUp)
    window.addEventListener('touchcancel', onUp)
    return () => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
      window.removeEventListener('mouseleave', onUp)
      window.removeEventListener('touchmove', onMove)
      window.removeEventListener('touchend', onUp)
      window.removeEventListener('touchcancel', onUp)
    }
  }, [])
  const sectionLabel = useMemo(() => ({
    home: t('nav.home'),
    section1: t('nav.section1'),
    section2: t('nav.section2'),
    section3: t('nav.section3'),
    section4: t('nav.section4'),
    section5: t('nav.section5'),
    section6: 'SKULLEYGLYPH',
  }), [t, lang])

  // Durante la partida las secciones están cerradas: los portales son metas,
  // no puertas. Cualquier intento de entrar (nav, CTA, entrar caminando)
  // avisa qué hacer en vez de no hacer nada (H01, H09), sin repetir el aviso
  // a cada paso que da el personaje sobre el portal.
  const gameBlockToastAtRef = useRef(0)
  gameBlockRef.current = (id) => {
    if (!sphereGameActive || !id || id === 'home') return false
    const now = performance.now()
    if (now - gameBlockToastAtRef.current > 3500) {
      gameBlockToastAtRef.current = now
      try { gameToast({ message: t('game.sectionsLocked', { section: sectionLabel[id] || id }), type: 'warn', duration: 3200 }) } catch { }
    }
    return true
  }

  // Label específico del marquee — puede ser más largo/expresivo que el nav.
  // Fallback a sectionLabel cuando no hay override.
  const marqueeLabel = useMemo(() => ({
    ...sectionLabel,
    section3: 'LOST AND FOUND ITEMS SHOP',
    section6: 'SKULLEYGLYPH — A LANGUAGE OF THE PORTALS',
    customize: (t('customizer.inventory') || 'INVENTORY').toUpperCase(),
  }), [sectionLabel, t])

  // Measure bottom nav height to position CTA with +40px spacing
  const navRef = useRef(null)
  const [navHeight, setNavHeight] = useState(0)
  const [navBottomOffset, setNavBottomOffset] = useState(0)
  const musicBtnRef = useRef(null)
  const [musicPos, setMusicPos] = useState({ left: 0, bottom: 0 })
  const navInnerRef = useRef(null)
  const navBtnRefs = useRef({})
  const [navHover, setNavHover] = useState({ left: 0, width: 0, visible: false })
  const [pageHidden, setPageHidden] = useState(false)
  // Measure marquee height to push section content and position exit button
  const marqueeRef = useRef(null)
  // parado en un portal, el marquee entra en runas y luego se glitchea solo a letras y regresa
  const faseMarquee = useMarqueeGlitch({
    activo: MARQUEE_EN_RUNAS, marqueeRef, zonaRef: sectionScrollRef,
    autoClave: section === 'home' && !sphereGameActive && !customizeOpen ? nearPortalId : null,
  })
  const [marqueeHeight, setMarqueeHeight] = useState(0)
  useEffect(() => {
    const measure = () => {
      try {
        const rect = navRef.current ? navRef.current.getBoundingClientRect() : null
        const isHidden = !rect || !isFinite(rect.height) || rect.height <= 0 || !isFinite(rect.bottom)
        if (isHidden) {
          setNavHeight(0)
          navHeightRef.current = 0
          setNavBottomOffset(0)
          return
        }
        const h = Math.round(rect.height)
        setNavHeight(h || 0)
        navHeightRef.current = h || 0
        const off = Math.round((window.innerHeight || rect.bottom) - rect.bottom)
        setNavBottomOffset(Math.max(0, off) || 0)
      } catch { }
    }
    measure()
    const ro = (typeof ResizeObserver !== 'undefined') ? new ResizeObserver(measure) : null
    if (ro && navRef.current) ro.observe(navRef.current)
    window.addEventListener('resize', measure)
    const t = setTimeout(measure, 60)
    return () => {
      window.removeEventListener('resize', measure)
      if (ro && navRef.current) ro.unobserve(navRef.current)
      clearTimeout(t)
    }
  }, [])

  // (Re-centering on WORK entry removed — using natural scroll)

  // Pause animations when page is in background
  useEffect(() => {
    const onVis = () => {
      try { setPageHidden(document.visibilityState === 'hidden') } catch { setPageHidden(false) }
    }
    onVis()
    document.addEventListener('visibilitychange', onVis)
    return () => document.removeEventListener('visibilitychange', onVis)
  }, [])

  // Memory/VRAM watchdog: graceful degradation without pausing audio
  // Memory/resource watchdog — see src/hooks/useMemoryWatchdog.js
  useMemoryWatchdog({ glRef, setDegradedMode })
  // Diagnóstico de leak (apagado por default; ?debug=mem o localStorage.debug_mem=1).
  useMemoryProbe({ glRef })

  const marqueeObserverRef = useRef(null)
  useEffect(() => {
    const measureMarquee = () => {
      try {
        // Only update when we can actually measure — never reset to 0
        // so the padding stays correct during transitions when the marquee
        // is temporarily unmounted
        if (!marqueeRef.current) return
        const h = Math.round(marqueeRef.current.getBoundingClientRect().height)
        if (h > 0) setMarqueeHeight(h)
      } catch { }
    }
    measureMarquee()
    if (typeof ResizeObserver !== 'undefined') {
      if (marqueeObserverRef.current) {
        try { marqueeObserverRef.current.disconnect() } catch { }
      }
      marqueeObserverRef.current = new ResizeObserver(measureMarquee)
      if (marqueeRef.current) marqueeObserverRef.current.observe(marqueeRef.current)
    }
    window.addEventListener('resize', measureMarquee)
    const t2 = setTimeout(measureMarquee, 60)
    return () => {
      window.removeEventListener('resize', measureMarquee)
      if (marqueeObserverRef.current) {
        try { marqueeObserverRef.current.disconnect() } catch { }
      }
      clearTimeout(t2)
    }
    // customizeOpen: el marquee de CUSTOMIZE comparte marqueeRef → re-medir al
    // abrir/cerrar para que los botones (EXIT, carrito/cuenta) se empujen abajo.
  }, [showMarquee, showSectionUi, customizeOpen])

  // En la tienda y en Memorias (lista y detalle) el marquee no acompaña el
  // scroll: sube con el contenido y los botones de arriba suben con él hasta
  // quedar pegados al borde. El onScroll del section-scroll escribe
  // --section-marquee-off (cuánto se ha ido, topado a la altura del marquee);
  // aquí solo se aplica. `translate` y no `transform`: este último ya lo usan
  // la entrada/salida y el empuje.
  const marqueeScrollsAway = MARQUEE_SCROLLS_AWAY.has(section)
  const marqueeScrollTranslate = marqueeScrollsAway
    ? '0 calc(var(--section-marquee-off, 0px) * -1)'
    : undefined
  useEffect(() => {
    // Cada entrada a una sección arranca con su scroll en 0.
    try { document.documentElement.style.setProperty('--section-marquee-off', '0px') } catch { }
  }, [section])

  // Measure section container scrollbar width and reserve space for overlays (marquee/parallax).
  // Se re-mide cuando cambia el tamaño del contenedor o de su contenido: medir
  // solo al abrir la sección daba 0 (el contenido aún no cargaba, sin barra) y
  // el marquee acababa tapando la barra.
  useEffect(() => {
    const measureSb = () => {
      try {
        const el = sectionScrollRef.current
        if (!el) { setScrollbarW(0); return }
        const w = Math.max(0, (el.offsetWidth || 0) - (el.clientWidth || 0))
        setScrollbarW((prev) => (prev === w ? prev : w))
      } catch { setScrollbarW(0) }
    }
    measureSb()
    window.addEventListener('resize', measureSb)
    let ro = null
    const el = sectionScrollRef.current
    if (el && typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(measureSb)
      ro.observe(el)
      if (el.firstElementChild) ro.observe(el.firstElementChild)
    }
    return () => {
      window.removeEventListener('resize', measureSb)
      if (ro) ro.disconnect()
    }
  }, [showSectionUi])

  // (Infinite scroll removed — using natural scroll with Lenis inertia)

  // Position music panel just above its nav button
  useEffect(() => {
    const measureMusicPos = () => {
      try {
        if (!musicBtnRef.current) return
        const r = musicBtnRef.current.getBoundingClientRect()
        const left = Math.round(r.left + r.width / 2)
        const gap = 12 // spacing above the button
        const bottom = Math.max(0, Math.round(window.innerHeight - (r.top - gap)))
        setMusicPos({ left, bottom })
      } catch { }
    }
    measureMusicPos()
    const ro = (typeof ResizeObserver !== 'undefined') ? new ResizeObserver(measureMusicPos) : null
    if (ro && musicBtnRef.current) ro.observe(musicBtnRef.current)
    window.addEventListener('resize', measureMusicPos)
    const t = setTimeout(measureMusicPos, 60)
    return () => {
      window.removeEventListener('resize', measureMusicPos)
      if (ro && musicBtnRef.current) ro.unobserve(musicBtnRef.current)
      clearTimeout(t)
    }
  }, [showMusic])

  // Measure liquid highlight in nav
  const updateNavHighlightForEl = (el) => {
    try {
      if (!el || !navInnerRef.current) return
      const PAD = 10 // desired inner padding
      const c = navInnerRef.current.getBoundingClientRect()
      const r = el.getBoundingClientRect()
      // Measure actual container padding for exact alignment
      const styles = window.getComputedStyle(navInnerRef.current)
      const padL = parseFloat(styles.paddingLeft) || PAD
      const padR = parseFloat(styles.paddingRight) || PAD
      // Target exactly 10px between highlight and container edge, and 10px between buttons
      let left = Math.round(r.left - c.left) - (PAD - padL)
      let width = Math.round(r.width) + (PAD - padL) + (PAD - padR)
      if (left < 0) { width += left; left = 0 }
      const maxW = Math.round(c.width)
      if (left + width > maxW) width = Math.max(0, maxW - left)
      // Round to integers to avoid subpixel jitter and ensure symmetry
      left = Math.round(left)
      width = Math.round(width)
      setNavHover({ left, width, visible: true })
    } catch { }
  }

  // History API routing helpers extracted to src/lib/sectionRouting.js
  // (baseUrl, sectionSlug, slugToSection, sectionToPath, pathToSection, extractBlogSlug, extractWorkSlug)

  // Blog post slug state (for deep linking to individual posts)
  const [blogPostSlug, setBlogPostSlug] = useState(() => {
    if (typeof window === 'undefined') return null
    return extractBlogSlug(window.location.pathname)
  })

  // Callback for Section5 to update URL when a post is selected/deselected
  const handleBlogPostSlugChange = useCallback((slug) => {
    setBlogPostSlug(slug)
    if (typeof window === 'undefined') return
    const next = slug ? `${baseUrl}blog/${slug}` : `${baseUrl}blog`
    if (window.location.pathname !== next) {
      window.history.pushState({ section: 'section5', blogSlug: slug || null }, '', next)
    }
  }, [baseUrl])

  // Work project slug state (for deep linking to individual projects)
  const [workProjectSlug, setWorkProjectSlug] = useState(() => {
    if (typeof window === 'undefined') return null
    return extractWorkSlug(window.location.pathname)
  })

  // Callback for Section1 to update URL when a project detail is opened/closed
  const handleWorkSlugChange = useCallback((slug) => {
    setWorkProjectSlug(slug)
    if (typeof window === 'undefined') return
    const next = slug ? `${baseUrl}work/${slug}` : `${baseUrl}work`
    if (window.location.pathname !== next) {
      window.history.pushState({ section: 'section1', workSlug: slug || null }, '', next)
    }
  }, [baseUrl])

  // Pieza de la tienda abierta: cada una tiene URL propia para que Google la
  // indexe como producto (api/shop-prerender.php) y se pueda compartir.
  const [shopProductSlug, setShopProductSlug] = useState(() => {
    if (typeof window === 'undefined') return null
    return extractShopSlug(window.location.pathname)
  })

  const handleShopSlugChange = useCallback((slug) => {
    setShopProductSlug(slug)
    if (typeof window === 'undefined') return
    const next = slug ? `${baseUrl}lost-and-found-shop/${slug}` : `${baseUrl}lost-and-found-shop`
    if (window.location.pathname !== next) {
      window.history.pushState({ section: 'section3', shopSlug: slug || null }, '', `${next}${window.location.search}`)
    }
  }, [baseUrl])

  // ── Versión rápida (lib/versionRapida.js) ────────────────────────────────
  // QuickHome en lugar de la escena 3D; todo lo demás (secciones, su preloader,
  // las transiciones, el retrato y la navegación) es el de siempre. En la home
  // la UI del sitio se esconde: QuickHome trae su footer y QuickMenu.
  const rapidaEnHome = VERSION_RAPIDA && section === 'home'
  // Un proyecto se abre aparte, encima de la home (QuickProject): en la rápida
  // desde sus tarjetas y en la completa cuando M.A.D.R.E. te lo enseña (su escena
  // se pausa debajo, `proyectoCubre`, y la UI de la home se esconde y la patada
  // se apaga, `proyectoTapa`). Con los pasos de beginSectionTransition: hacia él, los puntos tapan en el color de
  // Work y se abre desde el centro; de regreso, se deshace en puntos de su color
  // y se abre a 55 % del alto, como una sección que regresa a la home.
  // Tapado, espera a que el proyecto se pueda ver (sus datos y la primera
  // pieza: QuickProject avisa con onLista) con el loading del sitio encima si
  // tarda (Oscar: nada de un "Cargando…" suelto), y entonces se abre.
  const [proyectoRapido, setProyectoRapido] = useState(null)
  const proyectoRapidoRef = useRef(null)
  // El que abrió M.A.D.R.E. (verProyectoDeMadre): al cerrarlo, lo comenta.
  const proyectoDeMadreRef = useRef(null)
  // Lo comenta en cinemática (DialogoMadre en modo 'comenta', Oscar 2026-11-30: antes en su viñeta): se pide
  // aquí y se abre con la home libre, ya de regreso en esta pestaña (los de enlace se abren en otra).
  const comentaMadreRef = useRef(null)
  const pedirComentarioMadre = useCallback((slug) => { comentaMadreRef.current = { slug, desde: performance.now() } }, [])
  proyectoRapidoRef.current = proyectoRapido
  const viajeRapidoRef = useRef(false)
  const proyectoListoRef = useRef(null)
  const alListoProyecto = useCallback((slug) => {
    if (proyectoListoRef.current?.slug === slug) proyectoListoRef.current.listo()
  }, [])
  const abrirProyectoRapido = useCallback(async (slug, { desdeHistorial = false } = {}) => {
    if (viajeRapidoRef.current || transitionState.active) return
    viajeRapidoRef.current = true
    if (!VERSION_RAPIDA) setProyectoTapa(true)
    // Si en 150 ms no está, sale la mascota, y una vez fuera se queda al menos
    // 700 ms para no parpadear. La ficha ya no espera la foto más de 6 s; los
    // 20 s son por si la red se cae del todo (abre sobre su mismo loading).
    let mascotaDesde = 0
    let mascota = 0
    try {
      await irisCubrir({ color: rgbDe(sectionColors.section1) })
      const listo = new Promise((r) => { proyectoListoRef.current = { slug, listo: r } })
      mascota = setTimeout(() => { mascotaDesde = performance.now(); irisWaiting(true) }, 150)
      setProyectoRapido(slug)
      if (!VERSION_RAPIDA) {
        requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(() => {
          if (proyectoRapidoRef.current === slug) setProyectoPausa(true)
        })))
      }
      if (!desdeHistorial) {
        try { window.history.pushState({ proyectoRapido: slug }, '', `${baseUrl}work/${slug}`) } catch { }
      }
      await Promise.race([listo, new Promise((r) => setTimeout(r, 20000))])
      clearTimeout(mascota)
      if (mascotaDesde) {
        const falta = 700 - (performance.now() - mascotaDesde)
        if (falta > 0) await new Promise((r) => setTimeout(r, falta))
      }
      await new Promise((listo) => requestAnimationFrame(() => requestAnimationFrame(listo)))
      await irisOpen({ x: window.innerWidth / 2, y: window.innerHeight / 2 })
    } finally {
      clearTimeout(mascota)
      proyectoListoRef.current = null
      viajeRapidoRef.current = false
      if (!proyectoRapidoRef.current) setProyectoTapa(false)
    }
  }, [transitionState.active, baseUrl])
  const cerrarProyectoRapido = useCallback(async ({ desdeHistorial = false } = {}) => {
    if (viajeRapidoRef.current || !proyectoRapidoRef.current) return
    viajeRapidoRef.current = true
    const cerrado = proyectoRapidoRef.current
    try {
      await irisCubrir({ color: fondoDe(document.querySelector('.qp-raiz')) })
      setProyectoRapido(null)
      setProyectoTapa(false)
      setProyectoPausa(false)
      if (!desdeHistorial) {
        try { window.history.pushState({ section: 'home' }, '', rutaHome()) } catch { }
      }
      // En la completa la escena estaba en pausa: que vuelva a dibujar antes de abrir.
      await new Promise((listo) => requestAnimationFrame(() => requestAnimationFrame(VERSION_RAPIDA ? listo : () => requestAnimationFrame(listo))))
      await irisOpen({ x: window.innerWidth / 2, y: window.innerHeight * 0.55 })
      // si te lo enseñó M.A.D.R.E., lo comenta en su diálogo
      // (y cuenta para la misión del iPad: lib/misionesOfrenda.js)
      if (proyectoDeMadreRef.current === cerrado && comentarProyecto(cerrado)) pedirComentarioMadre(cerrado)
    } finally {
      viajeRapidoRef.current = false
      proyectoDeMadreRef.current = null
    }
  }, [baseUrl])
  const proyectoRapidoFnsRef = useRef(null)
  proyectoRapidoFnsRef.current = { abrir: abrirProyectoRapido, cerrar: cerrarProyectoRapido }
  // M.A.D.R.E. te recomendó un proyecto y le pediste que te lo enseñe
  // (DialogoMadre): su ficha se abre encima de la home, sin pasar por Trabajo. Los
  // de enlace ya los abrió ella en otra pestaña.
  const verProyectoDeMadre = useCallback((slug) => {
    if (!slug) return
    proyectoDeMadreRef.current = slug
    abrirProyectoRapido(slug)
  }, [abrirProyectoRapido])
  // Desde QuickHome (tarjetas) y QuickMenu. En la home la navegación del sitio
  // manda a Skulley al portal (handleMenuSectionSelect); aquí no hay portal, así
  // que se llama la transición directo.
  const irRapida = useCallback((id, slug) => {
    if (id === 'section1' && slug) { abrirProyectoRapido(slug); return }
    if (id === 'home') { cerrarProyectoRapido(); return }
    if (id === 'section3' && slug) setShopProductSlug(slug)
    beginSectionTransition(id)
  }, [abrirProyectoRapido, cerrarProyectoRapido, beginSectionTransition])
  // Sin escena 3D nadie avisa que Skulley aterrizó (HomeScene onHomeSplash):
  // la home está lista en cuanto la transición termina. Lo mismo para el
  // marquee de sección, que solo regresaba con el aterrizaje.
  useEffect(() => {
    if (!VERSION_RAPIDA || section !== 'home' || transitionState.active) return
    setHomeLanded(true)
    setMarqueeForceHidden(false)
    setNavTarget(null)
  }, [section, transitionState.active])
  // Una sección elegida con el proyecto abierto lo cierra ya tapada.
  useEffect(() => {
    if (section !== 'home' && proyectoRapido) { setProyectoRapido(null); setProyectoTapa(false); setProyectoPausa(false); proyectoDeMadreRef.current = null }
  }, [section, proyectoRapido])
  // El menú de la versión rápida (NavOverlay a pantalla completa): las cinco
  // secciones, con el mismo nombre que en la nav del sitio.
  const quickSecciones = useMemo(() => ['section1', 'section2', 'section3', 'section4', 'section5'], [])
  const quickLabels = useMemo(() => Object.fromEntries(quickSecciones.map((id) => [id, t(`nav.${id}`)])), [quickSecciones, t, lang])
  // A /world: la experiencia completa sin el preloader (ya lo vieron) pero con
  // la entrada de Skulley cayendo (ENTRAR_DIRECTO). Se va con los puntos en el
  // azul del Entrar (cambiarDeVersion).
  const salirAExperienciaCompleta = useCallback(() => {
    cambiarDeVersion(IRIS_ENTRAR, () => {
      salirDeRapida()
      window.location.assign(RUTA_COMPLETA)
    })
  }, [])

  // El drone de M.A.D.R.E. contesta preguntas solo en la home quieta: sin
  // partida, sin Customize, sin otro diálogo ni transición. Si algo de eso
  // empieza a medias, el diálogo se cierra.
  const puedeHablarDron = section === 'home' && homeLanded && !sphereGameActive && !customizeOpen
    && !transitionState.active && !zoidianDialogOpen && !alienDialogOpen && !tutorialOpen
  // La terminal de la Cintiq (Oscar, 2026-12-02): picar su pantalla (RenderboxClaro, evento terminal-cintiq) la abre con
  // la home quieta, como las charlas; si algo de eso empieza a medias, se cierra.
  const [terminalOpen, setTerminalOpen] = useState(false)
  const puedeTerminal = puedeHablarDron && !dialogoDron && !proyectoRapido && !finalOfrenda
  const puedeTerminalRef = useRef(false)
  puedeTerminalRef.current = puedeTerminal
  useEffect(() => {
    const abrir = () => { if (puedeTerminalRef.current) setTerminalOpen(true) }
    window.addEventListener('terminal-cintiq', abrir)
    return () => window.removeEventListener('terminal-cintiq', abrir)
  }, [])
  useEffect(() => {
    if (terminalOpen && (section !== 'home' || sphereGameActive || customizeOpen || transitionState.active)) setTerminalOpen(false)
  }, [terminalOpen, section, sphereGameActive, customizeOpen, transitionState.active])
  const abrirDialogoDron = useCallback(() => {
    try { playSfx('click', { volume: 0.8 }) } catch { }
    // si alguien está a media frase en su globo, se completa y la charla abre tras un respiro
    abrirTrasTurno(() => setDialogoDron(true))
  }, [])
  useEffect(() => {
    if (!dialogoDron || !(section !== 'home' || sphereGameActive || customizeOpen || transitionState.active)) return
    setDialogoDron(false)
    // si se corta la bienvenida, que la UI no se quede esperándola
    if (dialogoModo === 'bienvenida') { setDialogoModo('charla'); markTutorialShown() }
    if (dialogoModo === 'entrega') { setDialogoModo('charla'); setEntregaMadre(null) }
    if (dialogoModo === 'comenta') { setDialogoModo('charla'); setComentaMadre(null) }
  }, [dialogoDron, dialogoModo, section, sphereGameActive, customizeOpen, transitionState.active, markTutorialShown])

  // Argus: su escena del trato con Skulley a media distancia o más cerca (argus.alcance; el diálogo lo hace
  // caminar hasta él, Oscar 2026-12-01: antes solo dentro de su radio de saludo) y en la home quieta. Si algo de
  // eso empieza a medias, se cierra.
  const abrirTratoArgus = useCallback(() => {
    if (section !== 'home' || !homeLanded || sphereGameActive || customizeOpen || transitionState.active
      || dialogoDron || alienDialogOpen || tutorialOpen || !argus.alcance) return
    try { playSfx('click', { volume: 0.8 }) } catch { }
    abrirTrasTurno(() => setZoidianDialogOpen(true))
  }, [section, homeLanded, sphereGameActive, customizeOpen, transitionState.active, dialogoDron, alienDialogOpen, tutorialOpen])
  // The Unemployed Alien: su charla, igual que Argus (con Skulley a media distancia o más cerca y la home quieta)
  const abrirCharlaAlien = useCallback(() => {
    if (section !== 'home' || !homeLanded || sphereGameActive || customizeOpen || transitionState.active
      || dialogoDron || zoidianDialogOpen || tutorialOpen || !alien.alcance) return
    try { playSfx('click', { volume: 0.8 }) } catch { }
    abrirTrasTurno(() => setAlienDialogOpen(true))
  }, [section, homeLanded, sphereGameActive, customizeOpen, transitionState.active, dialogoDron, zoidianDialogOpen, tutorialOpen])
  useEffect(() => {
    if (!alienDialogOpen || !(section !== 'home' || sphereGameActive || customizeOpen || transitionState.active)) return
    setAlienDialogOpen(false)
  }, [alienDialogOpen, section, sphereGameActive, customizeOpen, transitionState.active])
  // con una charla abierta (las barras de cine) los globos no hablan; al cerrarla, siguen
  useEffect(() => { pausarTurnos(dialogoDron || zoidianDialogOpen || alienDialogOpen || toastOfrendaAbierto || finalOfrenda) }, [dialogoDron, zoidianDialogOpen, alienDialogOpen, toastOfrendaAbierto, finalOfrenda])
  // La ofrenda quedó completa (la almohada va al último): cuando cae, la cinemática del final, una vez.
  const seccionRef = useRef(section)
  seccionRef.current = section
  useEffect(() => {
    let id = 0
    let ultimo = 0
    const alCambiar = (e) => {
      if (e?.detail?.fusion || (e?.detail?.nivel ?? 0) < TOTAL_OFRENDAS || finalVisto() || !misionesAbiertas()) return
      ultimo = performance.now()
      clearTimeout(id)
      // espera a que caiga la almohada y se entierren las piedras (HUNDE en HitosOfrenda)
      id = setTimeout(() => { if (seccionRef.current === 'home') setFinalOfrenda(true) }, 5400)
    }
    // ya vista: picar la almohada la repite (con la home libre, como una entrega)
    const repetir = () => { if (puedeEntregarRef.current) setFinalOfrenda(true) }
    // La ofrenda completa sin el final visto (la recarga a media espera, la cuenta que trae las seis de otra
    // computadora, o la home ocupada cuando se puso la última): en cuanto la home esté libre, arranca. Espera
    // a que se entierren las piedras de un cambio reciente.
    const vigila = setInterval(() => {
      if (performance.now() - ultimo < 7000 || !puedeEntregarRef.current) return
      if (nivelOfrenda() < TOTAL_OFRENDAS || finalVisto() || !misionesAbiertas()) return
      setFinalOfrenda(true)
    }, 1000)
    window.addEventListener(EVENTO_OFRENDAS, alCambiar)
    window.addEventListener(EVENTO_REPETIR, repetir)
    if (import.meta.env.DEV) window.__finalOfrenda = () => setFinalOfrenda(true)
    return () => {
      clearTimeout(id)
      clearInterval(vigila)
      window.removeEventListener(EVENTO_OFRENDAS, alCambiar)
      window.removeEventListener(EVENTO_REPETIR, repetir)
    }
  }, [])
  // Las ofrendas que alguien ya te debe (lib/misionesOfrenda.js): se piden con la home libre, como el toast.
  const puedeEntregarRef = useRef(false)
  puedeEntregarRef.current = section === 'home' && homeLanded && !dialogoDron && !zoidianDialogOpen && !alienDialogOpen && !customizeOpen
    && !sphereGameActive && !gameOverOpen && !tutorialOpen && !transitionState.active && !proyectoRapido && !toastOfrendaAbierto
    && !finalOfrenda && panelesLibres
  useEffect(() => {
    const abrir = (quien, id) => {
      if (quien === 'madre') {
        setEntregaMadre(id)
        setDialogoModo('entrega')
        setDialogoDron(true)
      } else if (argus.cerca) {
        setEntregaArgus(id)
        setZoidianDialogOpen(true)
      }
    }
    const id = setInterval(() => intentarEntrega(puedeEntregarRef.current, abrir), 1500)
    return () => clearInterval(id)
  }, [])
  // El comentario del proyecto que te enseñó M.A.D.R.E.: `COMENTA_MS` después de pedirlo o de regresar a esta
  // pestaña, con la home libre; pasado `vence`, ya no.
  useEffect(() => {
    const COMENTA_MS = 800
    const vence = 10 * 60 * 1000
    let visibleDesde = document.visibilityState === 'visible' ? 0 : Infinity
    const vis = () => { visibleDesde = document.visibilityState === 'visible' ? performance.now() : Infinity }
    document.addEventListener('visibilitychange', vis)
    if (import.meta.env.DEV) window.__madreComenta = (slug) => { comentaMadreRef.current = { slug, desde: performance.now() } }
    const id = setInterval(() => {
      const p = comentaMadreRef.current
      if (!p) return
      const ahora = performance.now()
      if (ahora - p.desde > vence) { comentaMadreRef.current = null; return }
      if (!puedeEntregarRef.current || ahora - Math.max(p.desde, visibleDesde) < COMENTA_MS) return
      comentaMadreRef.current = null
      setComentaMadre(p.slug)
      setDialogoModo('comenta')
      setDialogoDron(true)
    }, 250)
    return () => { clearInterval(id); document.removeEventListener('visibilitychange', vis) }
  }, [])
  useEffect(() => {
    if (!zoidianDialogOpen || !(section !== 'home' || sphereGameActive || customizeOpen || transitionState.active)) return
    setZoidianDialogOpen(false)
    setEntregaArgus(null)
  }, [zoidianDialogOpen, section, sphereGameActive, customizeOpen, transitionState.active])
  // La partida y su boleto arrancan en el ¡YA! del conteo (lib/conteoPartida.js).
  const empezarPartida = useCallback(() => {
    setSphereGameActive(true)
    scoreStore.reset()
    empezarConteo(() => {
      startGameSession()
      iniciarJuego([])
    })
  }, [])

  // Volver al inicio: la pantalla principal (/), con la cortinilla.
  const irAlInicio = useCallback(() => {
    try { playSfx('click', { volume: 1.0 }) } catch { }
    volverAlInicio()
  }, [])

  // "Conocer la historia" desde una experiencia (Oscar, 13 nov): el iris se
  // cierra sobre la cabeza del Skulley que se ve (lib/cabezaEnPantalla.js), la
  // música del sitio se va, y debajo monta el escenario de la historia del
  // preloader (DesktopScrollPreloader en `soloHistoria`), que abre el iris
  // sobre su cara cuando está listo. Al terminar, la historia cierra el iris
  // sobre esa cara y aquí se abre otra vez sobre el Skulley de la experiencia,
  // con la escena despausada y la música de regreso.
  // La cortinilla de ida y de vuelta es negra (Oscar): la historia es de noche.
  // En la completa, antes del iris la cámara rodea a Skulley hasta un primer
  // plano de su cara (Oscar; `primerPlano` en CameraController, la misma órbita
  // de Customize) y el iris se cierra ahí; de regreso abre en ese primer plano
  // y la cámara vuelve a la del juego. `HISTORIA_CARA_MS`: lo que tarda en llegar.
  const HISTORIA_CARA_MS = 1100
  const [historiaAbierta, setHistoriaAbierta] = useState(false)
  const [historiaCara, setHistoriaCara] = useState(false)
  const historiaViajeRef = useRef(false)
  // el respiro deja terminar la salida del panel (el barrido de Customize, el SR-90 que se va)
  const panelAbierto = showMusic || customizeOpen || marcoOpen || accountOpen || settingsOpen || socialsOpen
    || menuOpen || historiaAbierta
  useEffect(() => {
    if (panelAbierto) { setPanelesLibres(false); return undefined }
    const id = setTimeout(() => setPanelesLibres(true), 1500)
    return () => clearTimeout(id)
  }, [panelAbierto])
  const abrirHistoria = useCallback(async () => {
    if (historiaViajeRef.current || historiaAbierta || transitionState.active) return
    historiaViajeRef.current = true
    try { playSfx('click', { volume: 1.0 }) } catch { }
    try { window.dispatchEvent(new CustomEvent('musica-silencio', { detail: { on: true, segundos: 0.9 } })) } catch { }
    if (!VERSION_RAPIDA) {
      setHistoriaCara(true)
      await new Promise((listo) => setTimeout(listo, HISTORIA_CARA_MS))
    }
    const c = cabezaEnPantalla() || { x: window.innerWidth / 2, y: window.innerHeight * 0.4, r: 100 }
    await irisClose({ color: [0, 0, 0], x: c.x, y: c.y, r: c.r * (VERSION_RAPIDA ? 1.7 : 1.25), follow: () => cabezaEnPantalla() })
    irisWaiting(true)
    setHistoriaAbierta(true)
    historiaViajeRef.current = false
  }, [historiaAbierta, transitionState.active])
  const cerrarHistoria = useCallback(async () => {
    setHistoriaAbierta(false)
    // La escena se despausa y dibuja antes de abrir.
    await new Promise((listo) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(listo))))
    try { window.dispatchEvent(new CustomEvent('musica-silencio', { detail: { on: false, segundos: 1.5 } })) } catch { }
    const c = cabezaEnPantalla()
    await irisOpen(c ? { x: c.x, y: c.y } : { x: window.innerWidth / 2, y: window.innerHeight * 0.45 })
    setHistoriaCara(false)
  }, [])

  // Pre-load section modules to avoid download/parse on first click.
  // Gate en bootAllDone: antes corría con idle timeout 2000 DURANTE el boot,
  // compitiendo por red con character.glb. Ahora arranca cuando el GLB ya
  // terminó — el tiempo muerto mientras el usuario lee el preloader.
  React.useEffect(() => {
    if (typeof window === 'undefined' || !bootAllDone) return undefined
    const preload = () => {
      try { import('./components/Section1.jsx') } catch { }
      try { import('./components/Section2.jsx') } catch { }
      try { import('./components/Section3.jsx') } catch { }
      try { import('./components/Section4.jsx') } catch { }
      try { import('./components/Section5.jsx') } catch { }
      try { import('./components/Section6.jsx') } catch { }
    }
    let idleId = null
    if ('requestIdleCallback' in window) {
      // @ts-ignore
      idleId = window.requestIdleCallback(preload, { timeout: 2000 })
    } else {
      idleId = null
      setTimeout(preload, 0)
    }
    return () => { try { if (idleId != null) window.cancelIdleCallback(idleId) } catch { } }
  }, [bootAllDone])

  // Preload basic SFX for Nav
  React.useEffect(() => {
    try { preloadSfx(['hover', 'click']) } catch { }
  }, [])

  // Load songs manifest
  React.useEffect(() => {
    let canceled = false
      ; (async () => {
        try {
          const res = await fetch(`${import.meta.env.BASE_URL}songs/manifest.json`, { cache: 'no-cache' })
          const json = await res.json()
          // Manifest order is managed by the CMS Music Editor (set first / drag reorder).
          // Las que se apagan en el CMS (enabled: false) siguen en el manifest pero no suenan.
          const arr = Array.isArray(json) ? json.filter((t) => t && t.enabled !== false) : []
          if (!canceled) setTracks(arr)
        } catch {
          if (!canceled) setTracks([])
        }
      })()
    return () => { canceled = true }
  }, [])

  // Section container visibility and smooth transition control
  // NOTE: This effect must NOT run during active transitions
  useEffect(() => {
    // Skip during any active transition
    if (transitionState.active) return

    if (section !== 'home') {
      setShowSectionUi(true)
      setSectionUiAnimatingOut(false)
      setSectionUiFadeIn(false)
      // Reset scroll on enter (all sections including WORK — first project on top)
      requestAnimationFrame(() => {
        try {
          if (sectionScrollRef.current) {
            sectionScrollRef.current.scrollTop = 0
          }
        } catch { }
        // trigger fade in after mount (slight delay for layout stability)
        setTimeout(() => setSectionUiFadeIn(true), 10)
      })
    } else if (showSectionUi) {
      // Reset scroll instantly before hiding to avoid visible scroll animation
      try { if (sectionScrollRef.current) sectionScrollRef.current.scrollTop = 0 } catch { }
      setSectionUiAnimatingOut(true)
      setSectionUiFadeIn(false)
      const t = setTimeout(() => {
        setShowSectionUi(false)
        setSectionUiAnimatingOut(false)
      }, 300)
      return () => clearTimeout(t)
    }
  }, [section, transitionState.active, showSectionUi])

  // Lock body scroll when section UI is visible
  useEffect(() => {
    const lock = showSectionUi || sectionUiAnimatingOut
    const prev = document.body.style.overflow
    if (lock) document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = prev }
  }, [showSectionUi, sectionUiAnimatingOut])

  // Exit with Escape
  useEffect(() => {
    const onKey = (e) => {
      // defaultPrevented = un modal dentro de la sección ya usó este Escape.
      if (e.key === 'Escape' && !e.defaultPrevented && showSectionUi && !transitionState.active) {
        handleExitSection()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [showSectionUi, transitionState.active, handleExitSection])

  // syncUrl was moved above the transition-system hook call (same function, same behavior).

  // Handle user navigation (back/forward)
  React.useEffect(() => {
    if (typeof window === 'undefined') return
    const onPop = (e) => {
      // Atrás hasta / (la pantalla principal) o hasta la home de la otra
      // versión: esa página es otro árbol, así que se recarga con la cortinilla.
      const puerta = puertaDeRuta(window.location.pathname)
      if (puerta === 'principal' || (puerta === 'simple' && !VERSION_RAPIDA) || (puerta === 'completa' && VERSION_RAPIDA)) {
        volverAlInicio({ recargar: true })
        return
      }
      // El proyecto abierto aparte (estado proyectoRapido en el historial) se
      // abre y se cierra con sus puntos.
      {
        const proyecto = e?.state?.proyectoRapido || null
        if (proyecto && section === 'home') { proyectoRapidoFnsRef.current?.abrir(proyecto, { desdeHistorial: true }); return }
        if (!proyecto && proyectoRapidoRef.current) { proyectoRapidoFnsRef.current?.cerrar({ desdeHistorial: true }); return }
      }
      let target = pathToSection(window.location.pathname)
      if (!target) return

      // Gate /skulleyglyph — si no lo desbloquearon, rebotar a home y
      // reescribir la URL para que no quede el path en el historial.
      if (target === 'section6' && !section6Unlocked) {
        target = 'home'
        try { window.history.replaceState({}, '', rutaHome()) } catch {}
      }

      // Update blog post slug from URL
      const blogSlug = extractBlogSlug(window.location.pathname)
      setBlogPostSlug(blogSlug)

      // Update work project slug from URL
      const workSlug = extractWorkSlug(window.location.pathname)
      setWorkProjectSlug(workSlug)

      setShopProductSlug(extractShopSlug(window.location.pathname))

      if (target === 'home') {
        // Se regresa como con la X (Cerrar sección), en las dos versiones: el iris
        // y la caída de Skulley, que es lo que marca `homeLanded` y trae la UI de
        // la home. Con el ripple (la mezcla de ruido) Skulley se quedaba parado en
        // el portal sin aterrizar: la home sin UI y los NPC apagados (2026-11-23).
        if (!transitionState.active && section !== 'home') exitToHomeLikeExitButton('section')
        return
      }
      // Como con la barra de secciones: los puntos en el color de destino (desde la
      // home, la entrada por la trama). El ripple mezclaba una captura del canvas,
      // pero la sección de antes es HTML y no salía en ella: se asomaban manchas del
      // mundo 3D sobre negro (2026-11-23).
      if (target !== section && !transitionState.active) beginSectionTransition(target)
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [section, transitionState.active, section6Unlocked])

  // Keep a ref to the player so the camera controller can follow it
  const playerRef = useRef()
  const homeOrbsRef = useRef()
  const [actionCooldown, setActionCooldown] = useState(0)
  const [homeFalling, setHomeFalling] = useState(false)
  const sunRef = useRef()
  const dofTargetRef = playerRef // focus on the player
  // Lazy-init: Vector3 is created on first use (keeps `three` off the eager bundle).
  // Callers must guard with `?.copy(...)` since this starts as null.
  const prevPlayerPosRef = useRef(null)
  const lastPortalIdRef = useRef(null)
  // Avoid creating an extra WebGLRenderer here for detectSupport (unnecessary GPU cost).
  // KTX2 support detection is done in components that already have access to the real renderer.

  // Define portal locations once.  Each portal leads to a specific section.
  // Portals evenly distributed in a circle (5 portals, 72° apart, radius 16)
  const portals = useMemo(
    () => [
      { id: 'section1', position: [0, 0, -16], color: sectionColors['section1'], name: sectionLabel.section1 },                               // 0° (north)
      { id: 'section2', position: [Math.round(16 * Math.sin(2 * Math.PI / 5) * 100) / 100, 0, Math.round(-16 * Math.cos(2 * Math.PI / 5) * 100) / 100], color: sectionColors['section2'], name: sectionLabel.section2 },  // 72°
      { id: 'section3', position: [Math.round(16 * Math.sin(4 * Math.PI / 5) * 100) / 100, 0, Math.round(-16 * Math.cos(4 * Math.PI / 5) * 100) / 100], color: sectionColors['section3'], name: sectionLabel.section3 },  // 144°
      { id: 'section4', position: [Math.round(16 * Math.sin(6 * Math.PI / 5) * 100) / 100, 0, Math.round(-16 * Math.cos(6 * Math.PI / 5) * 100) / 100], color: sectionColors['section4'], name: sectionLabel.section4 },  // 216°
      { id: 'section5', position: [Math.round(16 * Math.sin(8 * Math.PI / 5) * 100) / 100, 0, Math.round(-16 * Math.cos(8 * Math.PI / 5) * 100) / 100], color: sectionColors['section5'], name: sectionLabel.section5 },  // 288°
      // Hidden rune codex portal — lejísimos al NORTE (lado opuesto del sur
      // donde estaba antes). El player tiene que pasar el portal de Work y
      // seguir caminando muchísimo más — un reto real llegar hasta acá.
      // Flag antimatter=true → el shader apaga el plasma base, el anillo se
      // ve casi negro con solo las runas/sweep en rojo intenso tipo lava.
      { id: 'section6', position: [0, 0, -120], color: sectionColors['section6'], name: sectionLabel.section6, antimatter: true },
    ],
    [sectionLabel],
  )

  // Handler called when the player collides with a portal.  We initiate a transition
  // to the target section if we are not already transitioning.
  const handlePortalEnter = (target) => {
    if (gameBlockRef.current(target)) return
    // Guardia del portal antimateria: sin ofrenda el portal rechaza al player.
    if (target === 'section6' && !section6Unlocked) {
      try {
        gameToast({
          message: t('cta.rejection'),
          type: 'warn',
          borderColor: sectionColors['section6'],
          duration: 4000,
        })
        window.dispatchEvent(new CustomEvent('speech-bubble-override', {
          detail: { phrases: [t('cta.rejection')], idx: 0, durationMs: 4000 }
        }))
        playSfx('thunder.mp3', { volume: 0.8 })
      } catch {}
      return
    }
    if (!transitionState.active && target !== section) {
      beginSimpleFadeTransition(target, { mode: 'noise', durationMs: 700 })
    }
  }

  // Called by the TransitionOverlay after the shader animation finishes.  We then
  // update the current section and reset the transition state.
  const handleTransitionComplete = () => {
    // Stop psychedelic effects
    try {
      if (typeof stopPsycho === 'function') stopPsycho()
    } catch { }
    setSection(transitionState.to)
    setTransitionState({ active: false, from: transitionState.to || section, to: null })
    if (transitionState.to) syncUrl(transitionState.to)
    // Stop CTA preloader when transition completes
    try { if (ctaProgTimerRef.current) { clearInterval(ctaProgTimerRef.current); ctaProgTimerRef.current = null } } catch { }
    setCtaLoading(false)
    setCtaProgress(0)
    // On return to HOME, reset player/camera to default and hide section UI
    if (transitionState.to === 'home') {
      try {
        if (playerRef.current) {
          // Reposition to scene center on return to HOME
          playerRef.current.position.set(0, 0, 0)
          playerRef.current.rotation.set(0, 0, 0)
        }
      } catch { }
      // Restore UI/controls to HOME defaults
      setShowSectionUi(false)
      setSectionUiAnimatingOut(false)
      setUiHintPortalId(null)
      setNearPortalId(null)
      // Hide CTA without animation and clear timers on return to HOME
      try { if (ctaHideTimerRef.current) { clearTimeout(ctaHideTimerRef.current); ctaHideTimerRef.current = null } } catch { }
      setShowCta(false)
      setCtaAnimatingOut(false)
      setCtaLoading(false)
      setCtaProgress(0)
      // Debounce: hide CTA briefly after landing in HOME to prevent flash
      setCtaForceHidden(true)
      try { if (ctaForceTimerRef.current) clearTimeout(ctaForceTimerRef.current) } catch { }
      ctaForceTimerRef.current = window.setTimeout(() => { setCtaForceHidden(false); ctaForceTimerRef.current = null }, 600)
      setTintFactor(0)
      try { if (mainControlsRef.current) mainControlsRef.current.enabled = true } catch { }
      // Reveal shortly after so the character's landing animation is visible
      setTimeout(() => setBlackoutVisible(false), 80)
    }
    // Show active section banner for 1.8s
    if (bannerTimerRef.current) {
      clearTimeout(bannerTimerRef.current)
      bannerTimerRef.current = null
    }
    setShowSectionBanner(true)
    bannerTimerRef.current = setTimeout(() => {
      setShowSectionBanner(false)
      bannerTimerRef.current = null
    }, 1800)
  }

  // ── Game Toasts: feedback for user actions ──
  const prevMusicRef = useRef(showMusic)
  const prevLangRef = useRef(lang)
  const prevCameraRef = useRef(cameraMode)
  const prevSectionRef = useRef(section)
  const toastInitRef = useRef(false)
  useEffect(() => {
    // Skip first render to avoid toasts on mount
    if (!toastInitRef.current) { toastInitRef.current = true; return }
    if (showMusic !== prevMusicRef.current) {
      prevMusicRef.current = showMusic
      gameToast({ key: 'dj-mode', message: showMusic ? (lang === 'es' ? 'Modo DJ encendido' : 'DJ Mode on') : (lang === 'es' ? 'Modo DJ apagado' : 'DJ Mode off'), type: 'info', icon: <IconoTinta nombre="nota" tam={24} />, duration: 2000 })
    }
  }, [showMusic]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!toastInitRef.current) return
    if (lang !== prevLangRef.current) {
      prevLangRef.current = lang
      gameToast({ message: lang === 'es' ? 'Idioma: Espanol' : 'Language: English', type: 'info', duration: 2000 })
    }
  }, [lang]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!toastInitRef.current) return
    if (cameraMode !== prevCameraRef.current) {
      prevCameraRef.current = cameraMode
      gameToast({ message: cameraMode === 'third-person' ? (lang === 'es' ? 'Camara: tercera persona' : 'Camera: third person') : (lang === 'es' ? 'Camara: vista superior' : 'Camera: top-down'), type: 'info', icon: <IconoTinta nombre="video" tam={24} />, duration: 2000 })
    }
  }, [cameraMode]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!toastInitRef.current) return
    if (section !== prevSectionRef.current && section !== 'home' && showSectionUi) {
      prevSectionRef.current = section
      gameToast({ message: sectionLabel[section] || section, type: 'portal', borderColor: sectionColors[section], duration: 2500 })
    } else {
      prevSectionRef.current = section
    }
  }, [section, showSectionUi]) // eslint-disable-line react-hooks/exhaustive-deps

  // CTA control with exit animation. Durante la partida no hay CTA de entrar:
  // las secciones están cerradas (gameBlockRef).
  React.useEffect(() => {
    if (transitionState.active || blackoutVisible || sphereGameActive) {
      if (showCta) { setShowCta(false); setCtaAnimatingOut(false) }
      return
    }
    const activeId = nearPortalId || uiHintPortalId
    if (activeId && !ctaForceHidden && !blackoutVisible) {
      setShowCta(true)
      setCtaAnimatingOut(false)
      if (ctaHideTimerRef.current) {
        clearTimeout(ctaHideTimerRef.current)
        ctaHideTimerRef.current = null
      }
    } else {
      if (showCta) {
        setCtaAnimatingOut(true)
        if (ctaHideTimerRef.current) clearTimeout(ctaHideTimerRef.current)
        ctaHideTimerRef.current = window.setTimeout(() => {
          setShowCta(false)
          setCtaAnimatingOut(false)
          ctaHideTimerRef.current = null
        }, 220)
      }
    }
  }, [nearPortalId, uiHintPortalId, transitionState.active, showCta, ctaForceHidden, blackoutVisible, sphereGameActive])

  // If blackout is active (exit to HOME or transitions), immediately hide CTA without animation
  React.useEffect(() => {
    if (blackoutVisible) {
      setShowCta(false)
      setCtaAnimatingOut(false)
    }
  }, [blackoutVisible])

  homeMarqueeHoverOkRef.current = section === 'home' && !showSectionUi && !marqueeForceHidden
    && !landingBannerActive && !ctaLoading && !transitionState.active && !sphereGameActive

  // Marquee control (persistent during section transitions)
  React.useEffect(() => {
    if (marqueeForceHidden) {
      setShowMarquee(false)
      setMarqueeAnimatingOut(false)
      return
    }
    if (landingBannerActive) {
      setShowMarquee(true)
      // Block exit animation while landing banner is active
      setMarqueeAnimatingOut(false)
      return
    }
    // During active transition to a section, keep marquee visible with target label
    if (((transitionState.active && transitionState.to && transitionState.to !== 'home')
      || (ctaLoading && transitionState.to && transitionState.to !== 'home'))) {
      setShowMarquee(true)
      setMarqueeAnimatingOut(false)
      setMarqueeLabelSection(transitionState.to)
      return
    }
    // Bridge between transition end and section UI mount: if already in a section, keep visible
    if (section !== 'home') {
      setShowMarquee(true)
      setMarqueeAnimatingOut(false)
      setMarqueeLabelSection(section)
      return
    }
    // In sections (UI visible), fixed marquee with section label
    if (showSectionUi) {
      setShowMarquee(true)
      setMarqueeAnimatingOut(false)
      setMarqueeLabelSection(section)
      return
    }
    // In HOME: con el cursor sobre un portal (nav o 3D), durante el viaje en
    // orbe hacia uno, o parado en uno (near/uiHint). El hover manda: es lo que
    // el usuario está señalando en este momento.
    // Nota: section6 locked SÍ muestra marquee, pero el render reemplaza el
    // texto por rune glyphs (ver el bloque del marquee render).
    // Durante la partida, nada de eso: los portales son metas y el cursor
    // está apuntando patadas, así que el marquee no sale al pararse ni al
    // pasar sobre un portal.
    const homeMarqueeId = sphereGameActive ? null : (portalHoverId
      || (navTarget && navTarget !== 'home' ? navTarget : null)
      || nearPortalId || uiHintPortalId)
    if (section === 'home' && homeMarqueeId) {
      // Si vuelve el hover a media salida, basta con apagar animatingOut: la
      // transición se revierte desde donde va, sin brincos.
      setShowMarquee(true)
      setMarqueeAnimatingOut(false)
      setMarqueeLabelSection(homeMarqueeId)
      if (marqueeHideTimerRef.current) { clearTimeout(marqueeHideTimerRef.current); marqueeHideTimerRef.current = null }
      return
    }
    // If none of the above, hide. animatingOut arranca la transición de salida
    // (marqueeTiming, 450ms) y showMarquee se apaga cuando ya terminó.
    if (showMarquee && !marqueeAnimatingOut) {
      setMarqueeAnimatingOut(true)
      if (marqueeHideTimerRef.current) clearTimeout(marqueeHideTimerRef.current)
      marqueeHideTimerRef.current = window.setTimeout(() => {
        // If a landing banner starts, don't trigger exit
        if (!landingBannerActive) {
          setShowMarquee(false)
          setMarqueeAnimatingOut(false)
        }
        marqueeHideTimerRef.current = null
      }, 460)
    }
  }, [marqueeForceHidden, landingBannerActive, ctaLoading, transitionState.to, showSectionUi, section, nearPortalId, uiHintPortalId, portalHoverId, navTarget, showMarquee, section6Unlocked, sphereGameActive])

  // Marquee e íconos de arriba (usuario, carrito, salir) se mueven con UNA
  // sola transición: misma duración y curva, disparada por el mismo estado en
  // el mismo render. El marquee va de -100% a 0 y los íconos de 0 a su altura,
  // así que el borde de arriba de los íconos sigue al de abajo del marquee
  // pixel por pixel. Entrar = expo-out (llega y se asienta); salir = acelerado
  // (se mueve desde el primer frame, sin quedarse quieto y luego latiguear).
  const marqueePushing = showMarquee && !marqueeAnimatingOut
  const marqueeTiming = marqueePushing
    ? '450ms cubic-bezier(0.16, 1, 0.3, 1)'
    : '450ms cubic-bezier(0.4, 0, 1, 1)'
  const marqueePushTransition = `transform ${marqueeTiming}`
  // Fases globales de la UI (entrar/salir de una sección, grid) mandan sobre
  // la transición del marquee, pero las de entrar/salir solo si está a la
  // vista: escondido en HOME no debe asomarse con la entrada general de la UI.
  const marqueeUiClass = uiAnimPhase === 'exiting' && marqueePushing
    ? 'animate-ui-exit-up'
    : uiAnimPhase === 'entering' && marqueePushing
      ? 'animate-ui-enter-down'
      : (uiAnimPhase === 'hidden' || transitionState.active)
        ? 'opacity-0 -translate-y-full transition-all duration-300 ease-out'
        : ''

  // Force quick fade-to-black when exiting a section to hide flickers
  useEffect(() => {
    if (!transitionState.active) return
    if (transitionState.from !== 'home' && transitionState.to === 'home') {
      // Temporarily change 'to' color to black for 200ms
      // using forceOnceKey to recreate the overlay if needed
    }
  }, [transitionState])

  const [tintFactor, setTintFactor] = useState(0)
  // Día (morado) o noche (azul) del home: lib/momentoHome.js.
  const momentoHome = useMomentoHome()
  // Throttle scene color recomputation, damping abrupt changes
  const sceneColor = useMemo(() => {
    // De noche, el azul de estar parado en un portal, siempre (Oscar, 2026-11-19):
    // con el de antes (#022dd6) el piso salía al tope, no se veía su pintura y la
    // llama y los portales resaltaban menos. Por eso ya no cambia al acercarse a un portal.
    const baseBg = PALETAS_HOME[momentoHome].escena
    const nearColor = baseBg
    return lerpColor(baseBg, nearColor, tintFactor)
  }, [tintFactor, momentoHome])
  const [portalMixMap, setPortalMixMap] = useState({})
  function lerpColor(hex1, hex2, t) {
    const c1 = parseInt(hex1.slice(1), 16)
    const c2 = parseInt(hex2.slice(1), 16)
    const r = Math.round(((c1 >> 16) & 255) * (1 - t) + ((c2 >> 16) & 255) * t)
    const g = Math.round(((c1 >> 8) & 255) * (1 - t) + ((c2 >> 8) & 255) * t)
    const b = Math.round((c1 & 255) * (1 - t) + (c2 & 255) * t)
    return `#${((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1)}`
  }
  const redEgg = '#7a0b0b'
  // Color helpers
  function lightenHexColor(hex, amount = 0.4) {
    try {
      const c = parseInt(hex.slice(1), 16)
      const r = (c >> 16) & 255, g = (c >> 8) & 255, b = c & 255
      const lr = Math.round(r + (255 - r) * amount)
      const lg = Math.round(g + (255 - g) * amount)
      const lb = Math.round(b + (255 - b) * amount)
      return `#${((1 << 24) + (lr << 16) + (lg << 8) + lb).toString(16).slice(1)}`
    } catch { return hex }
  }
  // Prioritize egg color, otherwise apply dampened color
  const effectiveSceneColor = eggActive ? redEgg : sceneColor
  // During psychedelic effect, lighten background to avoid swallowing the warp
  const psychoSceneColor = fx.psychoEnabled ? lightenHexColor(effectiveSceneColor, 0.45) : effectiveSceneColor

  // IMPORTANT: prevent invisible overlays from blocking canvas drag.
  // Section UI may be mounted with opacity=0.
  // In that case, it must have pointer-events: none.
  const sectionUiCanInteract = (showSectionUi && !sectionUiAnimatingOut)

  // DEV: "panic reset" to escape stuck states (gray screen/overlays).
  const devPanicReset = React.useCallback(() => {
    try { setTransitionState({ active: false, from: section, to: null }) } catch { }
    try { setNoiseMixEnabled(false); setPrevSceneTex(null); setNoiseMixProgress(0); rippleMixRef.current.v = 0 } catch { }
    try { setNoiseOverlayActive(false); setNoisePrevTex(null); setNoiseNextTex(null); setNoiseProgress(0) } catch { }
    irisSoltar()
    try { setShowSectionPreloader(false); setSectionPreloaderFading(false) } catch { }
    try { setBlackoutImmediate(false); setBlackoutVisible(false) } catch { }
    try { setShowSectionUi(false); setSectionUiAnimatingOut(false); setSectionUiFadeIn(false) } catch { }
    try { setShowCta(false); setCtaAnimatingOut(false); setCtaLoading(false); setCtaProgress(0); setCtaForceHidden(false) } catch { }
    try { setShowMarquee(false); setMarqueeAnimatingOut(false); setMarqueeForceHidden(false) } catch { }
    try { setNearPortalId(null); setUiHintPortalId(null) } catch { }
    // Force ready state
    try { setBootLoading(false); setShowPreloaderOverlay(false); setPreloaderFadingOut(false) } catch { }
    try { setNavTarget('home'); setSection('home'); syncUrl('home') } catch { }
  }, [section])

  useEffect(() => {
    if (!import.meta.env.DEV) return undefined
    try { window.__panicReset = devPanicReset } catch { }
    const onKeyDown = (e) => {
      try {
        if (e.key === 'F9') devPanicReset()
      } catch { }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => { try { window.removeEventListener('keydown', onKeyDown) } catch { } }
  }, [devPanicReset])



  return (
    <div className={`w-full h-full relative overflow-hidden ${(isCompactUi && section === 'home') ? 'home-touch-no-select' : ''}`}>
      {/* The main WebGL canvas */}
      {/* Lazy — keeps three/@react-three/drei/postfx out of the eager bundle.
          The HTML boot preloader (z-20000 overlay) shows while this chunk loads. */}
      {VERSION_RAPIDA && (
        <Suspense fallback={<div className="fixed inset-0" style={{ backgroundColor: '#022dd6' }} />}>
          <QuickHome
            lang={lang}
            onAbrirPieza={irRapida}
            onIdioma={() => setLang(lang === 'es' ? 'en' : 'es')}
            onCarrito={() => { try { window.dispatchEvent(new CustomEvent('shop-cart-open-request')) } catch { } }}
            onCuenta={() => { if (authenticated) { setAccountOpen(true) } else { sessionStorage.setItem('skip_preloader', '1'); if (!authReady) setLoginPending(true); login() } }}
            onMusica={() => setShowMusic((v) => !v)}
            totalCarrito={shopCart?.totalItems || 0}
            autenticado={authenticated}
            cargandoCuenta={loginPending}
            pausado={Boolean(proyectoRapido) || section !== 'home' || historiaAbierta}
            inerte={section !== 'home' || historiaAbierta}
            onCompleta={salirAExperienciaCompleta}
            onInicio={irAlInicio}
            onHistoria={abrirHistoria}
            onLista={() => setQuickLista(true)}
          />
        </Suspense>
      )}
      {proyectoRapido && (
        <Suspense fallback={<div className="qp-raiz" />}>
          <QuickProject slug={proyectoRapido} lang={lang} onCerrar={cerrarProyectoRapido} onLista={alListoProyecto} />
        </Suspense>
      )}
      {rapidaEnHome && (
        <Suspense fallback={null}>
          <QuickMenu
            sections={quickSecciones}
            labels={quickLabels}
            onIr={(id) => irRapida(id)}
            lang={lang}
            t={t}
            authenticated={authenticated}
            onLogin={() => { sessionStorage.setItem('skip_preloader', '1'); if (!authReady) setLoginPending(true); login() }}
            onInicio={irAlInicio}
          />
        </Suspense>
      )}
      {!VERSION_RAPIDA && (
      <Suspense fallback={null}>
        <HomeCanvas
          glRef={glRef}
          setDegradedMode={setDegradedMode}
          pageHidden={pageHidden}
          showPreloaderOverlay={showPreloaderOverlay}
          showSectionUi={showSectionUi}
          sectionUiAnimatingOut={sectionUiAnimatingOut}
          sectionCovered={showSectionPreloader || sectionPreloaderFading}
          historiaCubre={historiaAbierta}
          proyectoCubre={proyectoPausa}
          proyectoAbierto={Boolean(proyectoRapido)}
          proyectoTapa={proyectoTapa}
          primerPlano={historiaCara}
          dialogoDron={dialogoDron}
          puedeHablarDron={puedeHablarDron}
          onHablarDron={abrirDialogoDron}
          transitionState={transitionState}
          noiseMixEnabled={noiseMixEnabled}
          mainWarmStage={mainWarmStage}
          sectionHomeWarm={sectionHomeWarm}
          onHomeWarmDone={onHomeWarmDone}
          psychoSceneColor={psychoSceneColor}
          effectiveSceneColor={effectiveSceneColor}
          isMobilePerf={isMobilePerf}
          degradedMode={degradedMode}
          fxWarm={fxWarm}
          prevSceneTex={prevSceneTex}
          eggActive={eggActive}
          boltFlashActive={boltFlashActive}
          vhsRewindActive={vhsRewindActive}
          section={section}
          homeLanded={homeLanded}
          dialogoArgus={zoidianDialogOpen}
          onHablarArgus={abrirTratoArgus}
          dialogoAlien={alienDialogOpen}
          onHablarAlien={abrirCharlaAlien}
          sphereGameActive={sphereGameActive}
          cheatDragEnabled={cheatDragEnabled}
          bootLoading={bootLoading}
          goldSkinModelActive={goldSkinModelActive}
          goldSkinTransformActive={goldSkinTransformActive}
          navTarget={navTarget}
          tramaViaje={tramaViaje}
          preloaderFadingOut={preloaderFadingOut}
          blackoutVisible={blackoutVisible}
          orbActiveUi={orbActiveUi}
          playerMoving={playerMoving}
          nearPortalId={nearPortalId}
          actionCooldown={actionCooldown}
          cameraMode={cameraMode}
          playerMeshes={playerMeshes}
          portalMixMap={portalMixMap}
          portals={portals}
          noiseMixProgress={noiseMixProgress}
          fx={fx}
          customizeActive={customizeOpen}
          playerRef={playerRef}
          homeOrbsRef={homeOrbsRef}
          sunRef={sunRef}
          mainControlsRef={mainControlsRef}
          dofTargetRef={dofTargetRef}
          bannerTimerRef={bannerTimerRef}
          ctaForceTimerRef={ctaForceTimerRef}
          lastPortalIdRef={lastPortalIdRef}
          autoEnterOnArrivalRef={autoEnterOnArrivalRef}
          onPortalClick={handleMenuSectionSelect}
          prevPlayerPosRef={prevPlayerPosRef}
          preloaderHideTimerRef={preloaderHideTimerRef}
          lastExitedSectionRef={lastExitedSectionRef}
          setTintFactor={setTintFactor}
          setPortalMixMap={setPortalMixMap}
          setNearPortalId={setNearPortalId}
          setBlackoutImmediate={setBlackoutImmediate}
          setBlackoutVisible={setBlackoutVisible}
          setMarqueeAnimatingOut={setMarqueeAnimatingOut}
          setMarqueeForceHidden={setMarqueeForceHidden}
          setMarqueeLabelSection={setMarqueeLabelSection}
          setShowMarquee={setShowMarquee}
          setLandingBannerActive={setLandingBannerActive}
          setCtaForceHidden={setCtaForceHidden}
          setShowCta={setShowCta}
          setCtaAnimatingOut={setCtaAnimatingOut}
          setUiHintPortalId={setUiHintPortalId}
          setCharacterReady={setCharacterReady}
          setNavTarget={setNavTarget}
          setPortraitGlowV={setPortraitGlowV}
          setOrbActiveUi={setOrbActiveUi}
          setPlayerMoving={setPlayerMoving}
          setActionCooldown={setActionCooldown}
          setPreloaderFadingOut={setPreloaderFadingOut}
          setHomeLanded={setHomeLanded}
          setPlayerMeshes={setPlayerMeshes}
          handlePortalEnter={handlePortalEnter}
          handleCheatCapture={handleCheatCapture}
          handleBlockedDragAttempt={handleBlockedDragAttempt}
          onOfferingDelivered={undefined}
          section6Unlocked={section6Unlocked}
          beginSectionTransition={beginSectionTransition}
          beginLiquidWipe={beginLiquidWipe}
          playSfx={playSfx}
        />
      </Suspense>
      )}

      {/* Preloader overlay - HTML only (no 3D scene) */}
      {showPreloaderOverlay && !ENTRAR_DIRECTO && (
        <Suspense fallback={<div className="fixed inset-0 z-[20000]" style={{ backgroundColor: '#022dd6' }} />}>
          <DesktopScrollPreloader
            lang={lang}
            setLang={setLang}
            bootAllDone={bootAllDone}
            scenePreMounted={scenePreMounted}
            preloaderFadingOut={preloaderFadingOut}
            setAudioReady={setAudioReady}
            exitToHomeLikeExitButton={exitToHomeLikeExitButton}
            cortinaLlegada={cortinaPrincipalRef.current}
          />
        </Suspense>
      )}
      {/* "Conocer la historia" desde una experiencia (abrirHistoria): el
          escenario de la historia del preloader, encima de todo menos del iris. */}
      {historiaAbierta && (
        <Suspense fallback={null}>
          <DesktopScrollPreloader soloHistoria lang={lang} setLang={setLang} alTerminar={cerrarHistoria} />
        </Suspense>
      )}
      {/* Iris de caricatura: transición de escena (src/lib/irisTransition.js).
          Fuera del preloader porque sigue cubriendo cuando este se desmonta. */}
      <IrisOverlay />
      {/* Scrollable sections with smooth transition and section background */}
      {(!showPreloaderOverlay && (showSectionUi || sectionUiAnimatingOut)) && (
        <div
          ref={sectionScrollRef}
          className={`fixed inset-0 z-[10] overflow-y-auto section-scroll ${sectionUiCanInteract ? 'pointer-events-auto' : 'pointer-events-none'}`}
          data-section={section}
          style={{
            backgroundColor: sectionBgOverrides[section] || sectionColors[section] || '#000000',
            overflowAnchor: 'none',
            overflowY: 'auto',
            opacity: (noiseMixEnabled && !prevSceneTex)
              ? 1
              : ((sectionUiFadeIn && showSectionUi && !sectionUiAnimatingOut) ? 1 : 0),
            transition: (noiseMixEnabled && !prevSceneTex) ? 'opacity 0ms' : 'opacity 500ms ease',
            overflowX: 'hidden',
            WebkitOverflowScrolling: 'touch',
            overscrollBehaviorY: 'contain',
            touchAction: 'pan-y',
          }}
          onScroll={(e) => {
            try {
              const el = e.currentTarget
              const max = Math.max(1, el.scrollHeight - el.clientHeight)
              setSectionScrollProgress(el.scrollTop / max)
              updateScrollbarFromScroll()
              // Tienda y Memorias: el marquee se va con el scroll y los botones
              // de arriba suben con él hasta quedar pegados al borde (DESIGN.md
              // §3.5). Variable CSS + mutación directa: nada de setState por frame.
              if (marqueeScrollsAway) {
                document.documentElement.style.setProperty(
                  '--section-marquee-off',
                  `${Math.min(el.scrollTop, marqueeHeight)}px`,
                )
              }
            } catch { }
          }}
          data-section-scroll
        >
          <div className="min-h-screen w-full" style={{ paddingTop: `${marqueeHeight}px`, overscrollBehavior: 'contain' }}>
            <SectionSwitch
              section={section}
              scrollerRef={sectionScrollRef}
              scrollbarOffsetRight={scrollbarW}
              scrollVelocityRef={scrollVelocityRef}
              lenisRef={lenisRef}
              workProjectSlug={workProjectSlug}
              onWorkSlugChange={handleWorkSlugChange}
              shopProductSlug={shopProductSlug}
              onShopSlugChange={handleShopSlugChange}
              blogPostSlug={blogPostSlug}
              onBlogPostSlugChange={handleBlogPostSlugChange}
              onSectionReady={markSectionReady}
            />
          </div>
          {/* Minimal nav overlay removed in section view */}
        </div>
      )}

      {/* CTA: Cross the portal (appears when player is near a portal) */}
      <PortalCTA
        show={(showCta || ctaAnimatingOut || ctaLoading)
          && (!transitionState.active || ctaLoading)
          && !ctaForceHidden
          && !blackoutVisible
          && (((section === 'home') && !showSectionUi && !sectionUiAnimatingOut) || ctaLoading)}
        compact={isCompactUi}
        nearPortalId={nearPortalId}
        uiHintPortalId={uiHintPortalId}
        ctaLoading={ctaLoading}
        ctaProgress={ctaProgress}
        ctaColor={ctaColor}
        t={t}
        onEnter={handleCTAEnter}
        locked={(nearPortalId || uiHintPortalId) === 'section6' && !section6Unlocked}
        onRejected={() => {
          // Castigo del portal antimateria: toast con el rechazo + el
          // personaje "habla" la frase, sin transitar a la sección.
          try {
            gameToast({
              message: t('cta.rejection'),
              type: 'warn',
              borderColor: sectionColors['section6'],
              duration: 4000,
            })
          } catch {}
          try {
            // Reusa el speech-bubble-override con una clave customizada.
            window.dispatchEvent(new CustomEvent('speech-bubble-override', {
              detail: { phrases: [t('cta.rejection')], idx: 0, durationMs: 4000 }
            }))
          } catch {}
          try { playSfx('thunder.mp3', { volume: 0.8 }) } catch {}
        }}
      />

      {/* Marquee dedicado del modo CUSTOMIZE — independiente del state machine de
          secciones (reemplaza el título que vivía dentro del panel). */}
      {customizeOpen && section === 'home' && !showPreloaderOverlay && !preloaderFadingOut && (
        <div
          ref={marqueeRef}
          className="fixed top-0 left-0 right-0 z-[20] pointer-events-none pt-0 pb-2 animate-ui-enter-down"
          style={{ right: `${scrollbarW}px` }}
        >
          <div
            className={claseMarquee(faseMarquee)}
            style={{ transform: marcoOpen ? 'translateY(-130%)' : 'none', transition: `transform ${marcoOpen ? 420 : 560}ms var(--ease-expo-in)` }}
          >
            <div
              className="inline-flex flex-nowrap opacity-95 will-change-transform"
              style={{ animation: 'marquee-seamless 90s linear infinite' }}
            >
              {[0, 1].map((half) => (
                <div key={half} className="flex flex-nowrap flex-shrink-0" aria-hidden={half === 1 ? true : undefined}>
                  {Array.from({ length: 8 }).map((_, i) => (
                    <span
                      key={i}
                      className="title-banner"
                      style={estiloMarquee(faseMarquee)}
                    >
                      {textoMarquee((t('customizer.inventory') || 'INVENTORY').toUpperCase(), faseMarquee)}
                    </span>
                  ))}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Marquee del título de sección. En HOME se queda montado (escondido
          arriba del viewport) en vez de montarse al aparecer: montarlo pintaba
          un frame completo antes de que la animación lo subiera, y ese
          destello era el brinco de la entrada. Aparece y sale con transición
          de transform/opacity — la misma (marqueeTiming) que empuja los íconos
          de arriba, en el mismo render, así que van en sincronía exacta. */}
      {!rapidaEnHome && (showMarquee || marqueeAnimatingOut || (section === 'home' && homeLanded)) && !showPreloaderOverlay && !preloaderFadingOut && !customizeOpen && (
        <div
          ref={marqueeRef}
          aria-hidden={marqueePushing ? undefined : true}
          className={`fixed top-0 left-0 right-0 z-[20] pointer-events-none pt-0 pb-2 ${marqueeUiClass}`}
          style={marqueeUiClass
            ? { right: `${scrollbarW}px`, translate: marqueeScrollTranslate }
            : {
              right: `${scrollbarW}px`,
              transform: `translateY(${marqueePushing ? '0%' : '-100%'})`,
              translate: marqueeScrollTranslate,
              opacity: marqueePushing ? 1 : 0,
              transition: `transform ${marqueeTiming}, opacity ${marqueeTiming}`,
            }}
        >
          {(() => {
            // Seamless marquee: dos mitades idénticas como flex-children en un
            // inline-flex. Translate -50% lleva la mitad B exactamente a la
            // posición de la mitad A → loop sin brinco.
            const labelTargetId = marqueeLabelSection || nearPortalId || uiHintPortalId || section
            const label = marqueeLabel[labelTargetId]
              || ((labelTargetId || '').toUpperCase())
            const tilesPerHalf = 8
            const halfTiles = Array.from({ length: tilesPerHalf })
            const showAsRunes = labelTargetId === 'section6' && !section6Unlocked
            // Sin letter-spacing en las runas: rompe el shaping y se pierde la doble L.
            // En Contacto el fondo es amarillo: el marquee va en negro (pedido de Oscar).
            const bannerStyle = { ...(showAsRunes ? { fontFamily: RUNE_FONT_FAMILY } : estiloMarquee(faseMarquee)), ...(section === 'section4' ? { color: '#000' } : null) }

            // Render del label: con runas es SOLO texto con el font custom —
            // el browser hace todo el rendering nativo, cero SVGs inline.
            const renderLabel = () => (showAsRunes ? label : textoMarquee(label, faseMarquee))

            return (
              <div className={claseMarquee(faseMarquee)} data-sin-glitch={showAsRunes ? '' : undefined}>
                {/* La key NO incluye el label: al pasar el cursor de una
                    sección a otra el texto cambia en su lugar y la cinta sigue
                    corriendo, en vez de remontarse y brincar al inicio. */}
                <div
                  key={showAsRunes ? 'r' : 't'}
                  className="inline-flex flex-nowrap opacity-95 will-change-transform"
                  style={{
                    animation: 'marquee-seamless 90s linear infinite',
                    // Escondido no hay nada que desplazar: pausa la cinta.
                    animationPlayState: (marqueePushing || marqueeAnimatingOut) ? 'running' : 'paused',
                  }}
                >
                  {[0, 1].map((half) => (
                    <div key={half} className="flex flex-nowrap flex-shrink-0" aria-hidden={half === 1 ? true : undefined}>
                      {halfTiles.map((_, i) => (
                        <span key={i} className="title-banner" style={bannerStyle}>
                          {renderLabel()}
                        </span>
                      ))}
                    </div>
                  ))}
                </div>
              </div>
            )
          })()}
        </div>
      )}

      {/* --- Camera toggle: en DESKTOP anclado al borde BOTTOM-LEFT del retrato
           (mirror del cart top-right). En MOBILE va al top-left fijo del
           viewport — el retrato en mobile está pegado al edge izquierdo y
           anclarlo ahí lo dejaría medio-cortado. --- */}
      {!VERSION_RAPIDA && !isCompactUi && section === 'home' && !showPreloaderOverlay && !preloaderFadingOut && (uiAnimPhase === 'visible' || uiAnimPhase === 'entering' || uiAnimPhase === 'exiting') && !customizeOpen && cameraBtnPos && (
        <button
          type="button"
          onClick={() => { try { playSfx('click', { volume: 1.0 }) } catch { }; setCameraMode((m) => m === 'third-person' ? 'top-down' : 'third-person') }}
          onMouseEnter={() => { try { playSfx('hover', { volume: 0.9 }) } catch { } }}
          className={`fixed h-12 w-12 grid place-items-center burbuja-vidrio ${cameraMode === 'third-person' ? 'tecla-amarilla' : ''}`}
          style={{
            top: `${cameraBtnPos.top}px`,
            left: `${cameraBtnPos.left}px`,
            zIndex: 999995, // mismo z-index que el cart (ShopCart.jsx)
            opacity: showMusic ? 0 : cameraPortraitOpacity,
            pointerEvents: (showMusic || cameraPortraitOpacity < 0.1) ? 'none' : 'auto',
            transition: 'opacity 200ms ease-out',
          }}
          aria-label={t('tutorial.camera.switch')}
          data-tip={t('tutorial.camera.switch')}
        >
          <IconoTinta nombre="camara" tam={34} />
        </button>
      )}

      {/* Mobile: botón fijo top-left del viewport (su ubicación original). */}
      {!VERSION_RAPIDA && isCompactUi && section === 'home' && !showPreloaderOverlay && !preloaderFadingOut && (uiAnimPhase === 'visible' || uiAnimPhase === 'entering' || uiAnimPhase === 'exiting') && !customizeOpen && (
        <div className={`pointer-events-none fixed top-4 left-4 z-[999993] transition-opacity duration-200 ${showMusic ? 'opacity-0 pointer-events-none' : 'opacity-100'} ${uiAnimPhase === 'entering' ? 'animate-ui-enter-left' : uiAnimPhase === 'exiting' ? 'animate-ui-exit-left' : ''}`}>
          <button
            type="button"
            onClick={() => { try { playSfx('click', { volume: 1.0 }) } catch { }; setCameraMode((m) => m === 'third-person' ? 'top-down' : 'third-person') }}
            onMouseEnter={() => { try { playSfx('hover', { volume: 0.9 }) } catch { } }}
            className={`pointer-events-auto h-12 w-12 grid place-items-center burbuja-vidrio ${cameraMode === 'third-person' ? 'tecla-amarilla' : ''}`}
            aria-label={t('tutorial.camera.switch')}
            data-tip={t('tutorial.camera.switch')}
          >
            <IconoTinta nombre="camara" tam={34} />
          </button>
        </div>
      )}

      {/* --- TOP LEFT CONTROL (en secciones): Close / Back button.
           Mirror del top-right-group, mismo marquee-push wrapper para que
           el yellow ticker lo empuje hacia abajo igual que al login. --- */}
      {!showPreloaderOverlay && !preloaderFadingOut && section !== 'home' && (uiAnimPhase === 'visible' || uiAnimPhase === 'entering' || uiAnimPhase === 'exiting') && (
        <div
          className="fixed top-0 left-0 right-0 z-[999993] pointer-events-none"
          style={{
            transform: `translateY(${marqueePushing ? marqueeHeight : 0}px)`,
            translate: marqueeScrollTranslate,
            transition: marqueePushTransition,
          }}
        >
          <div
            key="top-left-close"
            className={`pointer-events-auto absolute top-4 left-4 md:top-10 md:left-10 flex items-center gap-3 transition-opacity duration-200 ${showMusic ? 'opacity-0 pointer-events-none' : 'opacity-100'} ${uiAnimPhase === 'entering' ? 'animate-ui-enter-left' : uiAnimPhase === 'exiting' ? 'animate-ui-exit-left' : ''}`}
          >
            <button
              type="button"
              onMouseEnter={() => { try { playSfx('hover', { volume: 0.9 }) } catch { } }}
              onClick={() => {
                try { playSfx('click', { volume: 1.0 }) } catch { }
                try {
                  if (sectionCloseMode === 'back') window.dispatchEvent(new CustomEvent('detail-close'))
                  else window.dispatchEvent(new CustomEvent('exit-section'))
                } catch { }
              }}
              className="h-11 w-11 md:h-12 md:w-12 grid place-items-center burbuja-vidrio"
              aria-label={sectionCloseMode === 'back' ? t('common.back') : t('portrait.closeSection')}
              data-tip={sectionCloseMode === 'back' ? t('common.back') : t('portrait.closeSection')}
            >
              <IconoTinta nombre={sectionCloseMode === 'back' ? 'atras' : 'cerrar'} tam={34} />
            </button>
          </div>
        </div>
      )}

      {/* La puerta a la versión rápida (Oscar): en la home completa, arriba a la
          izquierda, donde la rápida tiene la de la experiencia completa. Mismo
          botón amarillo que se abre al pasar el mouse; baja con el marquee como
          los controles de la derecha. En la UI compacta esa esquina es de la
          cámara. */}
      {!VERSION_RAPIDA && !isCompactUi && section === 'home' && !showPreloaderOverlay && !preloaderFadingOut && (uiAnimPhase === 'visible' || uiAnimPhase === 'entering' || uiAnimPhase === 'exiting') && !customizeOpen && (
        <div
          className="fixed top-0 left-0 right-0 z-[999993] pointer-events-none"
          style={{
            transform: `translateY(${marqueePushing ? marqueeHeight : 0}px)`,
            translate: marqueeScrollTranslate,
            transition: marqueePushTransition,
          }}
        >
          <div
            className={`puertas pointer-events-auto absolute top-10 left-10 ${animJuego('animate-ui-exit-left', 'animate-ui-enter-left', uiAnimPhase === 'entering' ? 'animate-ui-enter-left' : uiAnimPhase === 'exiting' ? 'animate-ui-exit-left' : '')}`}
            inert={uiJuegoOculta}
          >
            {/* Volver al inicio (/), antes de la puerta de color. */}
            <button
              type="button"
              className="puerta-modo puerta-inicio burbuja-vidrio"
              onClick={irAlInicio}
              aria-label={lang === 'es' ? 'Volver al inicio' : 'Back to start'}
            >
              <IconoTinta nombre="casa" tam={32} className="puerta-modo-icono" />
              <span className="puerta-modo-texto" aria-hidden="true">{lang === 'es' ? 'Volver al inicio' : 'Back to start'}</span>
            </button>
            {/* La historia de M.A.D.R.E., con el Skulley que se ve (abrirHistoria). */}
            <button
              type="button"
              className="puerta-modo puerta-inicio burbuja-vidrio"
              onClick={abrirHistoria}
              aria-label={lang === 'es' ? 'Conocer la historia' : 'Watch the story'}
            >
              <IconoTinta nombre="play" tam={32} className="puerta-modo-icono" />
              <span className="puerta-modo-texto" aria-hidden="true">{lang === 'es' ? 'Conocer la historia' : 'Watch the story'}</span>
            </button>
            <button
              type="button"
              className="puerta-modo"
              onClick={() => { try { playSfx('click', { volume: 1.0 }) } catch { } cambiarDeVersion(AZUL_RAPIDA, entrarARapida) }}
              aria-label={lang === 'es' ? 'Cambiar a versión simple' : 'Switch to simple version'}
            >
              {/* Una cuadrícula de tarjetas: el portafolio sin el juego (Oscar pidió algo
                  que dijera versión simplificada; la otra puerta es el control). */}
              <IconoTinta nombre="cuadricula" tam={32} className="puerta-modo-icono" />
              <span className="puerta-modo-texto" aria-hidden="true">{lang === 'es' ? 'Cambiar a versión simple' : 'Switch to simple version'}</span>
            </button>
          </div>
        </div>
      )}

      {/* --- TOP RIGHT CONTROLS (Both Desktop & Mobile): Cheat Terminal + Auth --- */}
      {!rapidaEnHome && !showPreloaderOverlay && !preloaderFadingOut && (uiAnimPhase === 'visible' || uiAnimPhase === 'entering' || uiAnimPhase === 'exiting') && (
        <div
          // Wrapper de push por marquee. Vive como fixed bar arriba y
          // aplica transform → los `animate-ui-enter-right` / `-exit-right`
          // del inner usan transform en su propio elemento y no se pisan.
          className="fixed top-0 left-0 right-0 z-[999993] pointer-events-none"
          style={{
            // El marquee empuja la UI top hacia abajo (DESIGN.md §3.5). Incluye
            // el marquee de modo CUSTOMIZE (no usa showMarquee, es su propio elemento).
            transform: `translateY(${(marqueePushing || (customizeOpen && section === 'home')) ? marqueeHeight : 0}px)`,
            translate: marqueeScrollTranslate,
            transition: marqueePushTransition,
          }}
        >
        <div
          key="top-right-group"
          className={`pointer-events-auto absolute top-4 right-4 md:top-10 md:right-10 flex items-center gap-3 transition-opacity duration-200 ${showMusic || marcoOpen ? 'opacity-0 pointer-events-none' : 'opacity-100'} ${uiAnimPhase === 'entering' ? 'animate-ui-enter-right' : uiAnimPhase === 'exiting' ? 'animate-ui-exit-right' : ''}`}
          style={{ paddingRight: `${(scrollbarW || 0)}px` }}
        >
          {/* Moneda / destino de envío. Solo en la tienda: fuera de ahí no hay
              precios que cambiar, y el panel del carrito trae su propio
              selector para el resto del sitio. Pegado al carrito porque es
              donde el usuario mira cuando le importa el precio, y fixed para
              que siga alcanzable después de scrollear el grid completo. */}
          {section === 'section3' && <RegionChip lang={lang} />}
          {/* Carrito — movido aquí desde el retrato. Global (todas las secciones).
              Abre el ShopCart vía evento. */}
          <button
            type="button"
            onClick={() => { try { playSfx('click', { volume: 1.0 }) } catch { }; try { window.dispatchEvent(new CustomEvent('shop-cart-open-request')) } catch { } }}
            onMouseEnter={() => { try { playSfx('hover', { volume: 0.9 }) } catch { } }}
            className="relative h-11 w-11 md:h-12 md:w-12 grid place-items-center burbuja-vidrio"
            aria-label={lang === 'es' ? 'Abrir carrito' : 'Open cart'}
            data-tip={lang === 'es' ? 'Abrir carrito' : 'Open cart'}
          >
            <IconoTinta nombre="carrito" tam={34} />
            {shopCart?.totalItems > 0 && (
              <span className="absolute -top-2 -right-2 min-w-[20px] h-[20px] px-1 grid place-items-center rounded-full bg-amarillo text-[#0a0510] text-[11px] font-black border-2 border-[#0a0510]">
                {shopCart.totalItems}
              </span>
            )}
          </button>
          {/* Auth Button */}
          <div className="relative">
            <button
              type="button"
              onClick={() => { try { playSfx('click', { volume: 1.0 }) } catch { }; if (authenticated) { setAccountOpen(true); } else { sessionStorage.setItem('skip_preloader', '1'); if (!authReady) setLoginPending(true); login(); } }}
              onMouseEnter={() => { try { playSfx('hover', { volume: 0.9 }) } catch { } }}
              className="h-11 w-11 md:h-12 md:w-12 grid place-items-center burbuja-vidrio"
              aria-label={authenticated ? t('account.open') : "Login"}
              data-tip={authenticated ? t('account.open') : "Login"}
            >
              {loginPending && !authenticated
                ? <span className="w-5 h-5 border-2 border-[#0a0510]/70 border-t-transparent rounded-full animate-spin" aria-hidden />
                : <IconoTinta nombre="usuario" tam={34} />}
            </button>
            {/* Online indicator — outside the button, bottom-right */}
            {authenticated && (
              <div className="absolute -bottom-0.5 -right-0.5 w-[9px] h-[9px] rounded-full bg-green-500 ring-2 ring-[#0a0510] pointer-events-none" />
            )}
          </div>
        </div>
        </div>
      )}

      {/* Character customizer panel (color menu) — slides in from the right while
          the world camera poses the character on the left (see HomeScene
          customizeActive). HOME only. */}
      <CharacterCustomizer
        open={customizeOpen && section === 'home' && !marcoOpen}
        onClose={() => setCustomizeOpen(false)}
        skins={skins}
        activeSkinId={activeSkinId}
        onSelectSkin={setActiveSkin}
        marqueeHeight={marqueeHeight}
        compact={isCompactUi}
        onWallpaper={() => abrirMarco(true)}
        fondo={wallFondo}
        onFondo={elegirFondo}
      />
      {customizeOpen && section === 'home' && !isCompactUi && (
        <DesktopWallpaper
          lista={marcoOpen}
          onSalir={() => abrirMarco(false)}
          fondo={wallFondo}
          onFondo={elegirFondo}
        />
      )}

      {/* HUD compacto: música + menú. Estado activo = relleno blanco plano,
          sin glow (DESIGN.md §14.2). */}
      {!rapidaEnHome && isCompactUi && !historiaAbierta && !showPreloaderOverlay && !preloaderFadingOut && (uiAnimPhase === 'visible' || uiAnimPhase === 'entering' || uiAnimPhase === 'exiting') && !customizeOpen && (
        <div
          key="mobile-controls"
          ref={compactControlsRef}
          // z por encima del NavOverlay (999996) → la hamburguesa sigue clickeable
          // sobre el menú abierto (es el switch). La música se oculta con menuOpen.
          className={`pointer-events-none fixed right-4 bottom-4 z-[999998] transition-opacity duration-200 ${showMusic ? 'opacity-0 pointer-events-none' : 'opacity-100'} ${uiAnimPhase === 'entering' ? 'animate-ui-enter-right' : uiAnimPhase === 'exiting' ? 'animate-ui-exit-right' : ''}`}
          style={{ marginRight: `${(scrollbarW || 0)}px` }}
        >
          {/* Synthesized mobile cluster — just 2 floating buttons: Music (always visible) + Menu.
              Heart/Settings actions live inside the nav overlay to reduce on-screen clutter. */}
          <div className="pointer-events-auto relative flex flex-col items-center gap-3">
            {/* Music — visible salvo cuando el menú está abierto (solo la hamburguesa
                queda encima del menú). opacity para no mover la hamburguesa de lugar. */}
            <button
              type="button"
              onClick={() => { try { playSfx('click', { volume: 1.0 }) } catch { }; setShowMusic((v) => !v) }}
              onMouseEnter={() => { try { playSfx('hover', { volume: 0.9 }) } catch { } }}
              className={`h-12 w-12 grid place-items-center burbuja-vidrio ${menuOpen ? 'opacity-0 pointer-events-none' : 'opacity-100'} ${showMusic ? 'tecla-amarilla' : ''}`}
              aria-label={t('nav.music')}
              data-tip={t('nav.music')}
            >
              <IconoTinta nombre="nota" tam={34} />
            </button>

            {/* Menu — entry point to sections + settings + socials */}
            <button
              type="button"
              onClick={() => {
                try { playSfx('click', { volume: 1.0 }) } catch { }
                if (menuOpen) closeMenuAnimated()
                else openMenuAnimated()
              }}
              onMouseEnter={() => { try { playSfx('hover', { volume: 0.9 }) } catch { } }}
              className={`h-12 w-12 grid place-items-center burbuja-vidrio ${menuOpen ? 'tecla-amarilla' : ''}`}
              aria-expanded={menuOpen ? 'true' : 'false'}
              aria-controls="nav-overlay"
              aria-label={t('a11y.openNavigationMenu')}
            >
              <IconoTinta nombre={menuOpen ? 'cerrar' : 'menu'} tam={34} />
            </button>
          </div>
        </div>
      )}
      {/* Desktop settings: Socials + Gear, los dos con abanico hacia arriba (dark glass circles) */}
      {!rapidaEnHome && !isCompactUi && !showPreloaderOverlay && !preloaderFadingOut && (uiAnimPhase === 'visible' || uiAnimPhase === 'entering' || uiAnimPhase === 'exiting') && !customizeOpen && (
        <div key="desktop-socials-settings" className={`pointer-events-auto fixed right-10 bottom-10 z-[999993] flex gap-3 transition-opacity duration-200 ${showMusic ? 'opacity-0 pointer-events-none' : 'opacity-100'} ${uiAnimPhase === 'entering' ? 'animate-ui-enter-right' : uiAnimPhase === 'exiting' ? 'animate-ui-exit-right' : ''}`}>
          
          <div
            ref={socialsWrapDesktopRef}
            className={`pointer-events-auto relative ${animJuego('animate-ui-exit-right', 'animate-ui-enter-right', '')}`}
            style={{ width: '44px', height: '44px' }}
            inert={uiJuegoOculta}
          >
            {[
              { key: 'x', href: 'https://x.com/mroscareth', tooltip: 'X', tinta: 'x', dx: 0, dy: -56 },
              { key: 'ig', href: 'https://www.instagram.com/skulleyrad', tooltip: 'Instagram', tinta: 'instagram', dx: 0, dy: -112 },
              { key: 'be', href: 'https://www.behance.net/mroscar', tooltip: 'Behance', tinta: 'behance', dx: 0, dy: -168 },
              { key: 'li', href: 'https://www.linkedin.com/in/omoctezuma/', tooltip: 'LinkedIn', tinta: 'linkedin', dx: 0, dy: -224 },
            ].map((s) => (
              <a
                key={s.key}
                href={s.href}
                target="_blank"
                rel="noopener noreferrer"
                data-tooltip={s.tooltip}
                onMouseEnter={() => { try { playSfx('hover', { volume: 0.9 }) } catch { } }}
                onClick={() => { try { playSfx('click', { volume: 1.0 }) } catch { }; setSocialsOpen(false) }}
                className="tooltip-black absolute right-0 bottom-0 h-11 w-11 grid place-items-center burbuja-vidrio tecla-abanico"
                style={{
                  transform: socialsOpen ? `translate(${s.dx}px, calc(${s.dy}px - var(--alto, 5px))) scale(1)` : 'translate(0px, calc(0px - var(--alto, 5px))) scale(0.9)',
                  opacity: socialsOpen ? 1 : 0,
                  pointerEvents: socialsOpen ? 'auto' : 'none',
                }}
                aria-label={s.tooltip}
              >
                <IconoTinta nombre={s.tinta} tam={32} />
              </a>
            ))}
            <button
              type="button"
              onClick={() => { try { playSfx('click', { volume: 1.0 }) } catch { } setSocialsOpen((v) => !v) }}
              onMouseEnter={() => { try { playSfx('hover', { volume: 0.9 }) } catch { } }}
              onFocus={() => { try { playSfx('hover', { volume: 0.9 }) } catch { } }}
              className={`absolute right-0 top-0 h-11 w-11 grid place-items-center burbuja-vidrio ${socialsOpen ? 'tecla-amarilla' : ''}`}
              aria-expanded={socialsOpen ? 'true' : 'false'}
              aria-label="Redes sociales"
              data-tip="Redes sociales"
            >
              <IconoTinta nombre="corazon" tam={32} />
            </button>
          </div>

          {/* Gear fan: Info + Game UI + Camera stacked upward. En la versión
              rápida no hay juego que ajustar (Oscar): solo las redes. */}
          {!VERSION_RAPIDA && (
          <div ref={settingsWrapDesktopRef} className="pointer-events-auto relative" style={{ width: '44px', height: '44px' }}>
            {[
              {
                key: 'info',
                tooltip: t('tutorial.showTutorial'),
                active: false,
                onClick: () => setTutorialOpen(true),
                render: () => <IconoTinta nombre="info" tam={32} />,
                dx: 0, dy: -56,
              },
              {
                key: 'mobile-ui',
                tooltip: 'Game UI',
                active: forceCompactUi,
                onClick: () => setForceCompactUi((v) => !v),
                render: () => <IconoTinta nombre="control" tam={32} />,
                dx: 0, dy: -112,
              },
              // Camera toggle vive ahora en el borde BOTTOM-LEFT del retrato
              // (mirror del cart de top-right). Removido de este popup para
              // evitar duplicado — ver bloque "Camera toggle anclado al borde".
            ].map((it) => (
              <button
                key={it.key}
                type="button"
                data-tooltip={it.tooltip}
                onMouseEnter={() => { try { playSfx('hover', { volume: 0.9 }) } catch { } }}
                onClick={() => {
                  try { playSfx('click', { volume: 1.0 }) } catch { }
                  try { it.onClick?.() } catch { }
                  setSettingsOpen(false)
                }}
                className={`tooltip-black absolute right-0 bottom-0 h-11 w-11 grid place-items-center burbuja-vidrio tecla-abanico ${it.active ? 'tecla-amarilla' : ''}`}
                style={{
                  transform: settingsOpen ? `translate(${it.dx}px, calc(${it.dy}px - var(--alto, 5px))) scale(1)` : 'translate(0px, calc(0px - var(--alto, 5px))) scale(0.9)',
                  opacity: settingsOpen ? 1 : 0,
                  pointerEvents: settingsOpen ? 'auto' : 'none',
                }}
                aria-label={it.tooltip}
              >
                {it.render()}
              </button>
            ))}
            {/* Gear button */}
            <button
              type="button"
              onClick={() => { try { playSfx('click', { volume: 1.0 }) } catch { } setSettingsOpen((v) => !v) }}
              onMouseEnter={() => { try { playSfx('hover', { volume: 0.9 }) } catch { } }}
              onFocus={() => { try { playSfx('hover', { volume: 0.9 }) } catch { } }}
              className={`absolute right-0 bottom-0 h-11 w-11 grid place-items-center burbuja-vidrio ${settingsOpen ? 'tecla-amarilla' : ''}`}
              aria-expanded={settingsOpen ? 'true' : 'false'}
              aria-label={t('a11y.toggleSettings')}
              data-tip={t('common.settings')}
            >
              <IconoTinta nombre="engrane" tam={32} />
            </button>
          </div>
          )}
        </div>
      )}

      {/* Desktop nav - Dark Glass HUD */}
      {!rapidaEnHome && !isCompactUi && !showPreloaderOverlay && !preloaderFadingOut && (uiAnimPhase === 'visible' || uiAnimPhase === 'entering' || uiAnimPhase === 'exiting') && !customizeOpen && (
        <DesktopNav
          uiAnimPhase={uiAnimPhase}
          juego={uiJuego}
          showSectionUi={showSectionUi}
          section={section}
          sectionLabel={sectionLabel}
          sections={['section1', 'section2', 'section3', 'section4', 'section5']}
          silencio={sitioCallado}
          onSelectSection={handleMenuSectionSelect}
          onToggleSilencio={alternarSilencio}
          onToggleLang={() => setLang(lang === 'es' ? 'en' : 'es')}
          lang={lang}
          t={t}
          navRef={navRef}
          navInnerRef={navInnerRef}
          navBtnRefs={navBtnRefs}
          navHover={navHover}
          setNavHover={setNavHover}
          updateNavHighlightForEl={updateNavHighlightForEl}
        />
      )}
      {!VERSION_RAPIDA && !isCompactUi && section === 'home' && !showPreloaderOverlay && !preloaderFadingOut && !customizeOpen && (
        <KickChargeHud label={t('tutorial.kick.title')} />
      )}

      {/* Overlay menu */}
      {menuOpen && (
        <NavOverlay
          visible={menuVisible}
          onClose={closeMenuAnimated}
          onSelectSection={handleMenuSectionSelect}
          sections={mobileMenuIds}
          sectionLabel={sectionLabel}
          t={t}
          openTutorial={() => { closeMenuAnimated(); setTutorialOpen(true) }}
          forceCompactUi={forceCompactUi}
          onToggleForceCompactUi={() => setForceCompactUi((v) => !v)}
          authenticated={authenticated}
          onLogin={() => { closeMenuAnimated(); sessionStorage.setItem('skip_preloader', '1'); if (!authReady) setLoginPending(true); login() }}
          onLogout={() => { closeMenuAnimated(); logout() }}
          onAccount={() => { closeMenuAnimated(); setAccountOpen(true) }}
          onInicio={() => { closeMenuAnimated(); irAlInicio() }}
          inicioLabel={lang === 'es' ? 'Volver al inicio' : 'Back to start'}
          itemAnim={{ inMs: MENU_ITEM_IN_MS, outMs: MENU_ITEM_OUT_MS, stepMs: MENU_ITEM_STEP_MS }}
        />
      )}
      {/* DJ deck modal — mounted always so audio state persists; hidden via CSS when closed.
          Gate en homeLanded y no en !bootLoading: al montar, el deck baja el
          primer track (1.2MB) por tres caminos distintos — el <audio>, el
          buffer del worklet de scratch y jsmediatags para la portada. Medido,
          eso eran 4 descargas del mismo mp3 dentro de la ventana del
          preloader. Después del aterrizaje no le compite a nada. */}
      {musicDeckMounted && (
        <Suspense fallback={null}>
          <MusicModal
            open={showMusic}
            onClose={() => setShowMusic(false)}
            tracks={tracks}
            audioReady={audioReady}
            pageHidden={pageHidden}
          />
        </Suspense>
      )}
      {/* Character portrait: controlled by uiAnimPhase */}
      {/* IMPORTANT: Keep mounted to avoid re-creating the 3D canvas (causes flash/reload) */}
      {/* Use CSS opacity/pointer-events instead of unmounting when hidden */}
      {/* Monta DETRÁS del preloader (queda opacity-0 por uiAnimPhase='hidden'):
          su mount clona el personaje + materiales y crea el segundo contexto
          WebGL. Antes montaba en el ENTER, y como `paused` no se suelta hasta
          `homeLanded`, TODO su set de shaders (toon + composer + normal pass)
          compilaba en el frame exacto del aterrizaje — el tirón al tocar piso. */}
      {!bootLoading && !rapidaEnHome && (
        <Suspense fallback={null}>
        <CharacterPortrait
          key="character-portrait"
          className={
            (customizeOpen && section === 'home')
              ? 'opacity-0 pointer-events-none transition-opacity duration-300'
              : (projectDetailOpen && section === 'section1' && isCompactUi)
              ? 'opacity-0 pointer-events-none transition-opacity duration-200'
              : showMusic
              ? 'opacity-0 pointer-events-none transition-opacity duration-200'
              : uiAnimPhase === 'hidden'
                ? 'opacity-0 pointer-events-none'
                : uiAnimPhase === 'entering'
                  ? 'animate-ui-enter-left'
                  : uiAnimPhase === 'exiting'
                    ? 'animate-ui-exit-left'
                    : 'transition-opacity duration-200'
          }
          paused={uiAnimPhase === 'hidden'}
          inactivo={(customizeOpen && section === 'home') || (projectDetailOpen && section === 'section1' && isCompactUi) || showMusic || uiAnimPhase === 'hidden'}
          showUI={false}
          dotEnabled={fx.dotEnabled}
          dotScale={fx.dotScale}
          dotAngle={fx.dotAngle}
          dotCenterX={fx.dotCenterX}
          dotCenterY={fx.dotCenterY}
          dotOpacity={fx.dotOpacity}
          dotBlend={fx.dotBlend}
          glowVersion={portraitGlowV}
          onEggActiveChange={setEggActive}
          zIndex={999990}
          showExit={section !== 'home'}
          mode={'overlay'}
          onToggleMusic={() => { try { playSfx('click', { volume: 1.0 }) } catch { }; setShowMusic((v) => !v) }}
          eggEnabled={true}
          eggClicksRequired={5}
          forceCompact={forceCompactUi ? true : undefined}
          goldSkinActive={goldSkinModelActive}
          // En las secciones el retrato encoge para no comerse el contenido
          // (nació en la Store, donde tapaba la retícula full-bleed); en HOME
          // conserva su tamaño. El gate de "es desktop" lo resuelve
          // CharacterPortrait con SU propio isCompactViewport: `isCompactUi`
          // de acá también es true en iPad y Tesla, donde el retrato igual se
          // renderiza en tamaño grande.
          scale={section !== 'home' ? 0.62 : 1}
        />
        </Suspense>
      )}

      {/* Shop cart GLOBAL — acompaña al retrato en todas las secciones.
          Lee estado del ShopCartProvider (main.jsx). */}
      {!bootLoading && !showPreloaderOverlay && (
        <Suspense fallback={null}>
          {/* El botón anclado al retrato ahora es el de CUSTOMIZE (swap con el
              carrito, que se movió al top-right). HOME only. */}
          <GlobalShopCart
            customizeOpen={customizeOpen}
            customizeOnHome={section === 'home' && !VERSION_RAPIDA}
            onCustomizeToggle={() => setCustomizeOpen((v) => !v)}
            goldenTicketAvailable={goldenTicketAvailable}
            ticketTier={ticketTier}
            ticketPct={ticketPct}
          />
          {/* Regreso de Stripe (?pedido=TOKEN) o link del correo de confirmación. */}
          <OrderStatusModal />
        </Suspense>
      )}
      {/* El control de skin dorada y el estado del golden ticket viven ahora
          dentro del customizador (botón "Skin Dorada") y del modal Mi Cuenta. */}

      {/* Modal Mi Cuenta — perfil / ranking / logros / pedidos. */}
      {accountOpen && (
        <Suspense fallback={null}>
          <AccountModal
            open={accountOpen}
            initialTab={accountTab}
            onClose={() => { setAccountOpen(false); setAccountTab(null) }}
            userProfile={userProfile}
            achievements={achievementSet}
            unlockedAt={achievementDates}
            onLogout={() => { setAccountOpen(false); logout() }}
            lang={lang}
            t={t}
          />
        </Suspense>
      )}
      {/* Score HUD - only show when game is active and character has landed */}
      {section === 'home' && !bootLoading && homeLanded && sphereGameActive && (
        <>
          <ScoreHUD t={t} isCompactUi={isCompactUi} />
          <JuegoHUD isCompactUi={isCompactUi} lang={lang} sectionLabel={sectionLabel} />
          <Suspense fallback={null}>
            <OjosMadreJuego aviso={ojosMadre} />
          </Suspense>
        </>
      )}
      {/* END GAME: en escritorio toma el lugar de la barra de secciones, que se va
          mientras dura la partida (uiJuego), y entra cuando ella ya salió. */}
      {section === 'home' && !bootLoading && homeLanded && sphereGameActive && !gameOverOpen && (
        <div
          className={`pointer-events-auto fixed z-[999992] flex justify-center left-1/2 -translate-x-1/2 ${isCompactUi ? 'bottom-24' : 'bottom-10'}`}
        >
          <button
            type="button"
            onClick={() => {
              try { playSfx('click', { volume: 1.0 }) } catch { }
              terminarPartidaRef.current?.()
            }}
            onMouseEnter={() => { try { playSfx('hover', { volume: 0.9 }) } catch { } }}
            className={`h-11 px-5 burbuja-vidrio tecla-roja text-sm font-marquee uppercase tracking-widest ${isCompactUi ? 'animate-ui-enter-up' : ''}`}
            style={isCompactUi ? undefined : { animation: 'ui-enter-up 0.5s var(--ease-expo-out) 0.25s both' }}
          >
            {t('game.endGame')}
          </button>
        </div>
      )}

      {/* Lightning bolt flash overlay (easter egg). z just under the cheat alert. */}
      <div
        aria-hidden
        className="fixed inset-0 pointer-events-none"
        style={{
          zIndex: 99999990,
          background: 'white',
          opacity: boltFlashActive ? 0.92 : 0,
          transition: boltFlashActive
            ? 'opacity 40ms linear'
            : 'opacity 380ms cubic-bezier(0.22, 0.61, 0.36, 1)',
          mixBlendMode: 'screen',
        }}
      />

      {/* Thunder easter egg: menú "comer orbe maldito" + hint de apuntado.
          Self-contained, se comunica con HomeOrbs vía window events. */}
      <ThunderEatMenu />

      {/* Rebobinado mientras el personaje se rearma (easter egg). Píldora
          toon con el ícono empujando hacia atrás; sin scanlines ni OSD de VCR. */}
      {vhsRewindActive && (
        <div aria-hidden className="fixed inset-0 pointer-events-none" style={{ zIndex: 99999991 }}>
          <div className="rewind-badge">
            <IconoTinta nombre="retroceder" tam={34} className="rewind-badge__icon" />
            <span className="display-title rewind-badge__label">REW</span>
          </div>
        </div>
      )}

      {/* Los avisos de las trampas: M.A.D.R.E. con la cara de su diálogo. Se
          queda montado desde el primero para entrar y salir con su animación. */}
      {cheatAlertText && (
        <Suspense fallback={null}>
          <AvisoMadre visible={cheatAlertVisible} texto={cheatAlertText} id={cheatAlertIdRef.current} enojo={cheatCountRef.current >= 3} />
        </Suspense>
      )}


      {/* Tutorial modal */}
      <TutorialModal
        t={t}
        open={tutorialOpen}
        tactil={controlesTactiles}
        onClose={() => {
          setTutorialOpen(false)
          markTutorialShown()
        }}
      />
      {/* Ofrenda ganada: el objeto girando y qué hacer con él (sale con la home libre y nadie hablando). */}
      {terminalOpen && (
        <Suspense fallback={null}>
          <TerminalCintiq
            open={terminalOpen}
            onClose={() => setTerminalOpen(false)}
            lang={lang}
            autenticado={!!userProfile?.isAuthenticated}
            claim={userProfile?.claimTerminal}
            ticket={userProfile?.profile?.cyborg_ticket ?? null}
            skinPropia={achievementSet.has('skin_cyborg')}
            onTienda={() => window.dispatchEvent(new CustomEvent('navigate-section', { detail: { section: 'section3' } }))}
          />
        </Suspense>
      )}
      {ofrendasGanadas.length > 0 && (
        <Suspense fallback={null}>
          <ToastOfrenda
            key={ofrendasGanadas[0]}
            id={ofrendasGanadas[0]}
            lang={lang}
            puede={section === 'home' && homeLanded && !dialogoDron && !zoidianDialogOpen && !alienDialogOpen && !customizeOpen
              && !sphereGameActive && !gameOverOpen && !tutorialOpen && !transitionState.active && !proyectoRapido && !finalOfrenda
              && panelesLibres}
            onAbierto={setToastOfrendaAbierto}
            onClose={() => setOfrendasGanadas((l) => l.slice(1))}
          />
        </Suspense>
      )}
      {/* La cinemática del final de la ofrenda: el rayo de M.A.D.R.E. prende el portal y abre la sección 6 */}
      {finalOfrenda && section === 'home' && (
        <Suspense fallback={null}>
          <CinematicaOfrenda
            lang={lang}
            onPortal={() => handleOfferingDelivered('section6')}
            yaAbierto={section6Unlocked}
            onTransforma={transformarEnPoltergeist}
            onFin={() => setFinalOfrenda(false)}
          />
        </Suspense>
      )}
      {/* El diálogo con el drone de M.A.D.R.E. */}
      {dialogoDron && (
        <Suspense fallback={null}>
          <DialogoMadre
            playerRef={playerRef}
            modo={dialogoModo}
            entrega={entregaMadre}
            comenta={comentaMadre}
            onVerProyecto={verProyectoDeMadre}
            onComentar={pedirComentarioMadre}
            onClose={() => {
              setDialogoDron(false)
              if (dialogoModo === 'entrega') { setDialogoModo('charla'); setEntregaMadre(null) }
              if (dialogoModo === 'comenta') { setDialogoModo('charla'); setComentaMadre(null) }
              if (dialogoModo === 'bienvenida') {
                setDialogoModo('charla')
                setTimeout(() => setTutorialOpen(true), 250)
              }
            }}
          />
        </Suspense>
      )}
      {/* La charla con The Unemployed Alien: habla en runas y Skulley remata */}
      {alienDialogOpen && (
        <Suspense fallback={null}>
          <DialogoAlien playerRef={playerRef} onClose={() => setAlienDialogOpen(false)} />
        </Suspense>
      )}
      {/* La escena del trato de Argus: el trato, cómo se juega, los premios y de ahí a la partida */}
      {zoidianDialogOpen && (
        <Suspense fallback={null}>
          <ZoidianDialog
            playerRef={playerRef}
            portals={portals}
            tactil={controlesTactiles}
            entrega={entregaArgus}
            onClose={() => { setZoidianDialogOpen(false); setEntregaArgus(null) }}
            onPlay={() => {
              setZoidianDialogOpen(false)
              setEntregaArgus(null)
              empezarPartida()
            }}
          />
        </Suspense>
      )}
      {/* Game Over modal */}
      <GameOverModal
        t={t}
        open={gameOverOpen}
        finalScore={gameOverScore}
        authenticated={authenticated}
        userProfile={userProfile}
        onLogin={() => {
          try { playSfx('click', { volume: 1.0 }) } catch { }
          sessionStorage.setItem('skip_preloader', '1')
          if (!authReady) setLoginPending(true)
          login()
        }}
        onExit={() => {
          setGameOverOpen(false)
          // Full reset of game + cheat state
          scoreStore.reset()
          cheatCountRef.current = 0
          setCheatDragEnabled(true)
          cheatBlockedShownRef.current = false
          // Flush alert queue and dismiss
          cheatAlertQueueRef.current.length = 0
          cheatAlertProcessingRef.current = false
          if (cheatAlertDismissTimerRef.current) clearTimeout(cheatAlertDismissTimerRef.current)
          setCheatAlertVisible(false)
        }}
        onPlayAgain={() => {
          setGameOverOpen(false)
          // Reset everything and restart game immediately
          scoreStore.reset()
          cheatCountRef.current = 0
          setCheatDragEnabled(true)
          cheatBlockedShownRef.current = false
          // Flush alert queue and dismiss
          cheatAlertQueueRef.current.length = 0
          cheatAlertProcessingRef.current = false
          if (cheatAlertDismissTimerRef.current) clearTimeout(cheatAlertDismissTimerRef.current)
          setCheatAlertVisible(false)
          empezarPartida()
        }}
      />
      {/* Mobile HUD: joystick + horizontal power bar (hamburger breakpoint, HOME, orb off).
          Oculto en modo customize (estorba con los controles del customizer). */}
      {(!VERSION_RAPIDA && isMobileUi && section === 'home' && !orbActiveUi && !customizeOpen) && (
        <MobileJoystickPower
          powerSafeInsets={powerSafeInsets}
          actionCooldown={actionCooldown}
        />
      )}
      {/* Blackout overlay for smooth/instant fade to black */}
      <div
        className="fixed inset-0 z-[50000] pointer-events-none"
        style={{
          background: '#000',
          opacity: (blackoutVisible && !noiseMixEnabled && !transitionState.active && !noiseOverlayActive && !gridOverlayActive) ? 1 : 0,
          transition: blackoutImmediate ? 'none' : 'opacity 300ms ease',
        }}
      />
      {/* Noise mask A/B overlay */}
      {noiseOverlayActive && (
        <Suspense fallback={null}>
          <NoiseTransitionOverlay
            active={noiseOverlayActive}
            prevTex={noisePrevTex}
            nextTex={noiseNextTex}
            progress={noiseProgress}
            edge={0.35}
            speed={1.5}
          />
        </Suspense>
      )}
      {/* Section transition preloader with progressive loading bar */}
      <SectionPreloader
        visible={showSectionPreloader}
        fading={sectionPreloaderFading}
        targetSection={preloaderTargetSection}
        durationMs={SECTION_PRELOADER_MIN_MS}
        ready={sectionPreloaderReady}
        maxWaitMs={SECTION_PRELOADER_MIN_MS + SECTION_PRELOADER_MAX_EXTRA_MS}
      />


      {/* Debug HUD disabled - use F9 for panic reset if needed */}
    </div>
  )
}

// BlobShadow vive en su propio archivo (ver los imports de arriba).

