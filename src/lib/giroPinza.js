import * as THREE from 'three'

// La pinza de la skin Cyborg gira y pellizca de vez en cuando (Oscar, 2026-12-02: "¿podemos hacer que el skin de cyborg
// gire la pinza de vez en cuando?"; "quiero que rote por completo y que abra y cierre las pinzas… movimiento robótico";
// la primera versión "se ve rota": el codo se abría de lado y a las quijadas se les salía la raíz; "cuando pellizque
// la pinza, que lo haga varias veces y rápido"). Con Skulley quieto, cada tanto sube el antebrazo al frente con la
// muñeca derecha, gira la pinza una vuelta completa (a veces dos) por pasos de 90° como un servo (se mueve, se pasa
// tantito, se asienta y espera), pellizca cuatro veces seguidas y rápido, y baja.
//
// Nunca toca los huesos que mueve la animación: ponerCyborg (accesorios.js) separa las dos quijadas de la pinza
// (`islasQuijadas`: cada una es un tubo en C, una isla de la malla) y aquí se cuelgan huesos propios: `cyborg_muneca`
// de la mano (el giro) y un perno por quijada, hijo de la muñeca, donde su tubo sale del canto de la rótula; la rótula
// y las quijadas van rígidas al 100 % con ellos. El brazo sí se mueve con sus huesos de verdad (el antebrazo y la mano,
// después de la animación, y `restaurar` los regresa antes de la siguiente), así la manga de la chamarra, el hoodie o
// la inflada y las muñequeras lo siguen. El codo no suma un ángulo: apunta el antebrazo a una dirección del cuerpo
// (`apunta`), porque el idle funky ya dobla el codo al tronar los dedos y con un ángulo fijo encima la pinza acababa
// junto al hombro. La pinza gira sobre el eje Y de la mano, que
// va a lo largo de ella y pasa a menos de medio cm de su centro; las quijadas abren en su plano.
//
// Medido en el idle funky (la pinza y el cuerpo con su piel real, en muchos momentos del idle): arriba, girando en
// cualquier ángulo y con las quijadas abiertas, ni la rótula ni las quijadas pasan cerca del cuerpo; lo más cerca es la
// base del antebrazo con el codo de hueso, a 0.6 cm (en reposo, 1.3), y en la subida 1.2 cm o más.
//
// Tiempos en cuadros de 30.
const F = 1 / 30
const GRADO = Math.PI / 180
export const GIRO_PINZA = {
  // Hacia dónde apunta el antebrazo en el gesto, en el espacio del personaje (+z al frente, -x su derecha): al frente,
  // un poco hacia afuera y abajo. Apunta a una dirección y no suma un ángulo al codo porque el idle funky ya dobla el
  // codo al tronar los dedos: con 95° encima, la pinza acababa junto al hombro (medido). La muñeca se endereza en
  // línea con él (brazo de robot).
  apunta: [-0.35, -0.12, 1],
  paso: 90 * GRADO, // cada paso del servo
  pasa: 7 * GRADO, // lo que se pasa al llegar y regresa
  quijada: 30 * GRADO, // lo que abre cada quijada
  sube: 15 * F, // el antebrazo sube del costado al frente
  mueve: 7 * F, // un paso de 90°
  asienta: 4 * F,
  espera: 5 * F, // quieto entre paso y paso
  // los pellizcos: varios y rápido (Oscar: "cuando pellizque la pinza, que lo haga varias veces y rápido")
  abreQ: 4 * F, // la primera vez abre
  pellizcos: [1, 0.8, 1, 0.65], // cuánto abre cada pellizco (de `quijada`)
  pellizcoCierra: 3 * F,
  pellizcoAbre: 3 * F,
  clack: 6 * F, // al final, cerrada
  baja: 15 * F,
  cadaS: [8, 15], // entre un gesto y otro, quieto
  primeraS: [3, 6],
  dosVueltas: 0.3, // probabilidad
  suelta: 0.18, // s para soltar si deja de estar quieto a medio gesto
}

// De scripts/skulley-anim/cyborg.py (QUIJADA, ROTULA_R), en cm de la mano: el centro del tubo de cada quijada a lo
// largo de la mano (F) a 17 está a 8.8 de lado (S); y cruza el canto de la rótula (radio 6.4) en F 5.0, S 4.0
const QUIJADA_MEDIO = { f: 17 }
const PERNO = { f: 5.0, s: 4.0 }

const suave = (u) => (u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2)
const sale = (u) => 1 - (1 - u) * (1 - u)
const entra = (u) => u * u
const al = (a, b) => a + Math.random() * (b - a)
const Y = new THREE.Vector3(0, 1, 0)

/**
 * Las dos quijadas de la pinza, para separarlas: cada una es un tubo en C (una isla de la malla; los vértices que
 * comparten lugar se unen, por si una costura la parte) que llega lejos a lo largo de la mano y va a un lado de ella.
 * `aMano`: de la malla al espacio de la mano. Regresa por vértice 0 (rótula), 1 o -1 (la quijada de cada lado, por el
 * signo de x) y, de cada quijada, su bisagra en el espacio de la mano: el pie del tubo, el eje (la normal del plano de
 * la C) y el signo con que abre hacia afuera.
 */
export function islasQuijadas(geo, aMano) {
  const pos = geo.attributes.position
  const idx = geo.index
  const n = pos.count
  const v = new THREE.Vector3()
  const P = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) { v.fromBufferAttribute(pos, i).applyMatrix4(aMano); P[i * 3] = v.x; P[i * 3 + 1] = v.y; P[i * 3 + 2] = v.z }
  const padre = new Int32Array(n)
  for (let i = 0; i < n; i++) padre[i] = i
  const raiz = (i) => { while (padre[i] !== i) { padre[i] = padre[padre[i]]; i = padre[i] } return i }
  const une = (a, b) => { a = raiz(a); b = raiz(b); if (a !== b) padre[b] = a }
  for (let k = 0; k < idx.count; k += 3) { une(idx.getX(k), idx.getX(k + 1)); une(idx.getX(k), idx.getX(k + 2)) }
  const lugar = new Map()
  for (let i = 0; i < n; i++) {
    const clave = `${Math.round(P[i * 3] * 100)},${Math.round(P[i * 3 + 1] * 100)},${Math.round(P[i * 3 + 2] * 100)}`
    const j = lugar.get(clave)
    if (j == null) lugar.set(clave, i); else une(i, j)
  }
  const islas = new Map()
  for (let i = 0; i < n; i++) {
    const r = raiz(i)
    let s = islas.get(r)
    if (!s) { s = { n: 0, x: 0, maxY: -Infinity }; islas.set(r, s) }
    s.n++
    s.x += P[i * 3]
    s.maxY = Math.max(s.maxY, P[i * 3 + 1])
  }
  const lado = new Int8Array(n)
  for (let i = 0; i < n; i++) {
    const s = islas.get(raiz(i))
    const cx = s.x / s.n
    if (s.maxY > 12 && Math.abs(cx) > 1) lado[i] = cx > 0 ? 1 : -1
  }
  // Los ejes de la mano salen de la pinza misma (cyborg.py la arma en ellos: F a lo largo, S a lo ancho, N la normal
  // de la palma, con el origen en la muñeca): F, por el medio de las dos quijadas; S, de una a la otra.
  const prom = (l, prueba) => {
    const c = new THREE.Vector3()
    let k = 0
    for (let i = 0; i < n; i++) if (lado[i] === l && prueba(i)) { c.x += P[i * 3]; c.y += P[i * 3 + 1]; c.z += P[i * 3 + 2]; k++ }
    return k ? c.divideScalar(k) : null
  }
  const medioA = prom(1, (i) => Math.abs(P[i * 3 + 1] - QUIJADA_MEDIO.f) < 1.5)
  const medioB = prom(-1, (i) => Math.abs(P[i * 3 + 1] - QUIJADA_MEDIO.f) < 1.5)
  if (!medioA || !medioB) return { lado, bisagras: {} }
  const ejeS = new THREE.Vector3().subVectors(medioA, medioB).normalize()
  const ejeF = new THREE.Vector3().addVectors(medioA, medioB).multiplyScalar(0.5)
  ejeF.addScaledVector(ejeS, -ejeF.dot(ejeS)).normalize()
  const ejeN = new THREE.Vector3().crossVectors(ejeF, ejeS).normalize()
  // El perno de cada quijada: donde su tubo sale del canto de la rótula (con la bisagra adentro, al abrir se le salía
  // la raíz: Oscar, "se ve rota")
  const bisagra = (l) => {
    const pie = new THREE.Vector3().addScaledVector(ejeF, PERNO.f).addScaledVector(ejeS, l * PERNO.s)
    const punta = new THREE.Vector3().addScaledVector(ejeF, 26).addScaledVector(ejeS, l * 1.4)
    const prueba = new THREE.Vector3().subVectors(punta, pie).applyAxisAngle(ejeN, 0.1).add(pie)
    // abre hacia afuera: la punta se aleja del eje de la pinza
    const signo = prueba.dot(ejeS) * l > punta.dot(ejeS) * l ? 1 : -1
    return { pie, eje: ejeN.clone(), signo }
  }
  return { lado, bisagras: { 1: bisagra(1), [-1]: bisagra(-1) } }
}

/**
 * Cuelga los huesos del gesto y pasa a ellos las piezas: el antebrazo de metal, la rótula y las dos quijadas (con
 * `bisagras` de islasQuijadas). Llamar desde ponerCyborg, antes de que se armen los contornos (comparten esqueleto).
 */
export function prepararGiroPinza(escena, { brazo, pinza, quijadas = [], bisagras = {} }) {
  // (con la escena recién clonada: el esqueleto todavía en reposo)
  if (!brazo?.skeleton || !pinza?.skeleton) return null
  const antebrazo = brazo.skeleton.bones.find((b) => b.name === 'forearm_stretchr')
  const mano = pinza.skeleton.bones.find((b) => b.name === 'handr')
  if (!antebrazo || !mano) return null
  const iMano = pinza.skeleton.bones.indexOf(mano)
  const manoInv = pinza.skeleton.boneInverses[iMano].clone()
  const muneca = new THREE.Bone()
  muneca.name = 'cyborg_muneca'
  mano.add(muneca)
  // en el lugar de `de` va `a`, con el inverso de su reposo (los dos primeros, el mismo de su padre)
  const cambia = (malla, de, a, inv = null) => {
    const i = malla.skeleton.bones.indexOf(de)
    const huesos = malla.skeleton.bones.map((b) => (b === de ? a : b))
    const invs = malla.skeleton.boneInverses.map((m, k) => (k === i && inv ? inv.clone() : m.clone()))
    malla.bind(new THREE.Skeleton(huesos, invs), malla.bindMatrix.clone())
  }
  cambia(pinza, mano, muneca)
  const bis = []
  for (const q of quijadas) {
    const b = bisagras[q.userData.ladoQuijada]
    if (!b) continue
    const hueso = new THREE.Bone()
    hueso.name = `cyborg_quijada_${q.userData.ladoQuijada > 0 ? 'a' : 'b'}`
    hueso.position.copy(b.pie)
    muneca.add(hueso)
    // su reposo: la mano movida al pie del tubo
    cambia(q, mano, hueso, new THREE.Matrix4().makeTranslation(-b.pie.x, -b.pie.y, -b.pie.z).multiply(manoInv))
    bis.push({ hueso, eje: b.eje, signo: b.signo })
  }
  const giro = crearGiroPinza({ escena, antebrazo, muneca, mano, pinza, bis, manoReposo: { p: mano.position.clone(), q: mano.quaternion.clone() } })
  escena.userData.giroPinza = giro
  // en desarrollo: window.__giroPinza.at(-1).ya() hace el gesto en cuanto pueda
  if (import.meta.env.DEV && typeof window !== 'undefined') (window.__giroPinza ||= []).push(giro)
  return giro
}

// La coreografía: tramos seguidos, cada uno con lo que mueve (abre: el codo; giro: la pinza; q: las quijadas)
function coreografia(vueltas, sentido) {
  const G = GIRO_PINZA
  const tramos = []
  let t = 0, abre = 0, giro = 0, q = 0
  const tramo = (dur, meta, curva = suave) => {
    const de = { abre, giro, q }
    abre = meta.abre ?? abre; giro = meta.giro ?? giro; q = meta.q ?? q
    tramos.push({ t0: t, t1: t + dur, de, a: { abre, giro, q }, curva })
    t += dur
  }
  tramo(G.sube, { abre: 1 })
  let aterriza = 0
  for (let k = 1; k <= 4 * vueltas; k++) {
    const meta = k * G.paso * sentido
    tramo(G.mueve, { giro: meta + G.pasa * sentido })
    if (k === 1) aterriza = t
    tramo(G.asienta, { giro: meta }, sale)
    tramo(G.espera, {})
  }
  G.pellizcos.forEach((abre, i) => {
    tramo(i === 0 ? G.abreQ : G.pellizcoAbre, { q: G.quijada * abre }, sale)
    tramo(G.pellizcoCierra, { q: 0 }, entra)
  })
  tramo(G.clack, {})
  tramo(G.baja, { abre: 0 })
  return { tramos, fin: t, aterriza, vuelta: 4 * vueltas * G.paso * sentido }
}

function crearGiroPinza({ escena, antebrazo, muneca, mano, pinza, bis, manoReposo }) {
  const G = GIRO_PINZA
  const st = { espera: al(...G.primeraS), g: null, abre: 0, giro: 0, q: 0, retraso: 0, pendiente: null }
  const qL = new THREE.Quaternion(), qS = new THREE.Quaternion(), qA = new THREE.Quaternion(), qF = new THREE.Quaternion()
  const dir = new THREE.Vector3(), apunta = new THREE.Vector3(...GIRO_PINZA.apunta).normalize()
  const I = new THREE.Quaternion()
  const uno = new THREE.Vector3(1, 1, 1)

  const nuevo = () => ({ t: 0, ...coreografia(Math.random() < G.dosVueltas ? 2 : 1, Math.random() < 0.5 ? 1 : -1) })

  const pose = (g) => {
    const tr = g.tramos.find((x) => g.t < x.t1) || g.tramos[g.tramos.length - 1]
    const u = tr.curva(Math.min(1, Math.max(0, (g.t - tr.t0) / (tr.t1 - tr.t0))))
    st.abre = tr.de.abre + (tr.a.abre - tr.de.abre) * u
    st.giro = tr.de.giro + (tr.a.giro - tr.de.giro) * u
    st.q = tr.de.q + (tr.a.q - tr.de.q) * u
  }

  // st.abre va de 0 a 1: cuánto apunta el antebrazo a `apunta` y se endereza la muñeca (en desarrollo,
  // __giroPinzaPose = { w, giro, q } lo fija, con los ángulos en grados)
  // Lo que la animación dejó en el antebrazo y la mano, para regresarlo antes de que vuelva a correr (`restaurar`):
  // el gesto los mueve de verdad, así la manga de la chamarra, el hoodie o la inflada y las muñequeras los siguen
  // (Oscar: "no toma en cuenta los props"; con un hueso propio solo se movía el antebrazo de metal). Igual que la
  // patada y el láser en Player: si un cuadro el mixer no corre, no se acumula.
  const guarda = { puesta: false, qA: new THREE.Quaternion(), qM: new THREE.Quaternion(), pM: new THREE.Vector3() }
  const restaurar = () => {
    if (!guarda.puesta) return
    antebrazo.quaternion.copy(guarda.qA)
    mano.quaternion.copy(guarda.qM)
    mano.position.copy(guarda.pM)
    guarda.puesta = false
  }
  const aplicar = () => {
    const fija = import.meta.env.DEV && typeof window !== 'undefined' ? window.__giroPinzaPose : null
    if (fija) { st.giro = (fija.giro || 0) * GRADO; st.q = (fija.q || 0) * GRADO }
    const w = fija ? (fija.w || 0) : st.abre
    qS.setFromAxisAngle(Y, st.giro)
    for (const b of bis) b.hueso.quaternion.setFromAxisAngle(b.eje, b.signo * st.q)
    // la pinza solo gira (el brazo lo lleva la mano)
    muneca.position.set(0, 0, 0)
    muneca.quaternion.copy(qS)
    muneca.scale.copy(uno)
    if (w <= 0) return
    restaurar()
    guarda.qA.copy(antebrazo.quaternion)
    guarda.qM.copy(mano.quaternion)
    guarda.pM.copy(mano.position)
    guarda.puesta = true
    // el antebrazo (su eje Y) hacia `apunta`, en su propio espacio, con la pose de este cuadro (la animación ya corrió)
    antebrazo.updateWorldMatrix(true, false)
    escena.updateWorldMatrix(false, false)
    dir.copy(apunta).transformDirection(escena.matrixWorld)
    antebrazo.getWorldQuaternion(qF)
    dir.applyQuaternion(qF.invert())
    qA.setFromUnitVectors(Y, dir.normalize())
    qL.slerpQuaternions(I, qA, w)
    antebrazo.quaternion.multiply(qL)
    // y la muñeca se endereza, en línea con el antebrazo
    mano.quaternion.slerp(manoReposo.q, w)
    mano.position.lerp(manoReposo.p, w)
  }

  return {
    estado: st,
    ya() { st.espera = 0 },
    /** Antes de que corra la animación de cada cuadro: regresa el antebrazo y la mano a como los dejó ella. */
    restaurar,
    /**
     * Una vez por cuadro, después de la animación y antes de dibujar (prioridad 0 o menos). `activo`: Skulley quieto.
     * `ritmo` ({ t, fase, periodo, escala }): el idle y sus tiempos fuertes (el idle funky truena los dedos de la
     * derecha en los cuadros 20, 60, 100 y 140); el primer paso del servo cae en uno.
     */
    paso(dt, { activo = true, ritmo = null } = {}) {
      const d = Math.min(Math.max(dt || 0, 0), 0.1)
      // en desarrollo: window.__giroPinzaT = 2.1 congela el gesto en ese segundo (una vuelta, a la derecha)
      if (import.meta.env.DEV && typeof window !== 'undefined' && window.__giroPinzaPose) { aplicar(); return }
      if (import.meta.env.DEV && typeof window !== 'undefined' && window.__giroPinzaT != null) {
        if (!st.g?.fijo) st.g = { t: 0, fijo: true, ...coreografia(1, 1) }
        st.g.t = Math.min(window.__giroPinzaT, st.g.fin - 1e-3)
        pose(st.g)
        aplicar()
        return
      }
      const visible = pinza.visible !== false
      if (!activo || !visible) {
        // a medio gesto: suelta hacia la vuelta completa más cercana, cierra las quijadas y el codo
        st.g = null
        st.pendiente = null
        st.retraso = 0
        if (st.espera < 2) st.espera = al(2, 4)
        if (st.abre !== 0 || st.giro !== 0 || st.q !== 0) {
          const k = 1 - Math.exp(-d / G.suelta)
          const meta = Math.round(st.giro / (Math.PI * 2)) * Math.PI * 2
          st.abre += (0 - st.abre) * k
          st.giro += (meta - st.giro) * k
          st.q += (0 - st.q) * k
          if (Math.abs(st.abre) < 1e-3 && Math.abs(st.giro - meta) < 1e-3 && Math.abs(st.q) < 1e-3) { st.abre = 0; st.giro = 0; st.q = 0 }
          aplicar()
        }
        return
      }
      if (!st.g) {
        if (st.pendiente) {
          st.retraso -= d
          if (st.retraso > 0) return
          st.g = st.pendiente
          st.pendiente = null
        } else {
          st.espera -= d
          if (st.espera > 0) return
          const g = nuevo()
          // con ritmo: arranca para que el primer paso del servo caiga en el siguiente tiempo fuerte
          if (ritmo && ritmo.periodo > 0) {
            const esc = ritmo.escala || 1
            const llega = ritmo.t + g.aterriza * esc
            const k = Math.ceil((llega - ritmo.fase) / ritmo.periodo)
            const espera = (ritmo.fase + k * ritmo.periodo - llega) / esc
            if (espera > 0.02) { st.retraso = espera; st.pendiente = g; return }
          }
          st.g = g
        }
      }
      const g = st.g
      g.t += d
      if (g.t >= g.fin) {
        st.g = null
        st.abre = 0
        st.giro = 0
        st.q = 0
        st.espera = al(...G.cadaS)
        aplicar()
        return
      }
      pose(g)
      aplicar()
    },
  }
}
