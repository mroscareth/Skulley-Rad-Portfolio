// Dónde se pone la cámara en los diálogos de cine y quién se tapa con quién en ese cuadro. La regla de la
// cámara la usa CameraController; DroneNPC la usa para saber de antemano cómo se va a ver una charla y que
// M.A.D.R.E. no se ponga encima de nadie (Oscar, 2026-12-01: "hay veces que madre se mueve a una posición en
// donde se empalma con algún personaje"). Sin three: trabaja con { x, y, z } y una función que proyecta.

// Sobre el hombro de Skulley, mirando a quien le habla: tanto atrás de él, a su derecha y a esta altura; mira a
// un punto a la izquierda del otro (`miraLado`) y a esta altura de sus pies (`miraY`).
// - dron: unos 66° de giro desde su espalda; la cabeza de Skulley queda en la esquina de abajo a la izquierda,
//   arriba del globo del texto, y el drone a la derecha del centro (Oscar, 2026-11-19: con 24° de giro se veía
//   amontonado).
// - argus (mide 3.2, parado a ~3.6 de Skulley): más atrás y más abierto para que quepa entero.
// - alien (mide 2.7): más cerca que con Argus.
export const ENCUADRE_DIALOGO = {
  dron: { atras: 1.26, lado: 2.83, alto: 3.1, miraLado: 1.2, miraY: -0.6 },
  argus: { atras: 2.7, lado: 3.3, alto: 3.7, miraLado: 1.5, miraY: 1.45 },
  alien: { atras: 2.3, lado: 2.9, alto: 3.2, miraLado: 1.3, miraY: 1.25 },
}

/** La cámara de la charla de Skulley (en `base`) con quien está en `otro`: { pos, mira }. */
export function camaraDeDialogo(base, otro, con = 'dron', out = { pos: { x: 0, y: 0, z: 0 }, mira: { x: 0, y: 0, z: 0 } }) {
  const E = ENCUADRE_DIALOGO[con] || ENCUADRE_DIALOGO.dron
  const dx = otro.x - base.x
  const dz = otro.z - base.z
  const d = Math.hypot(dx, dz) || 1
  const fx = dx / d, fz = dz / d
  const rx = -fz, rz = fx
  out.pos.x = base.x - fx * E.atras + rx * E.lado
  out.pos.y = base.y + E.alto
  out.pos.z = base.z - fz * E.atras + rz * E.lado
  out.mira.x = otro.x - rx * E.miraLado
  out.mira.y = otro.y + E.miraY
  out.mira.z = otro.z - rz * E.miraLado
  return out
}

// Lo que mide cada personaje para saber si se tapan en pantalla: un cilindro parado (`alto`, `radio`) desde
// sus pies, o una esfera (`esfera`) alrededor de su centro (el drone).
export const CUERPO_ENCUADRE = {
  skulley: { alto: 2.85, radio: 0.75 },
  argus: { alto: 3.3, radio: 1.15 },
  alien: { alto: 2.75, radio: 0.75 },
  madre: { esfera: 1.15 }, // con las alas abiertas
}

/**
 * La caja en pantalla (de -1 a 1) de un cuerpo. `proyecta(x, y, z)` regresa { x, y, z } de la cámara
 * (z > 1 = detrás). `derecha` es el eje derecho de la cámara en el mundo. Regresa null si queda detrás.
 */
export function cajaEnPantalla(proyecta, derecha, base, cuerpo) {
  const puntos = []
  if (cuerpo.esfera) {
    const r = cuerpo.esfera
    for (const [ox, oy] of [[-r, 0], [r, 0], [0, -r], [0, r]]) {
      puntos.push([base.x + derecha.x * ox, base.y + oy, base.z + derecha.z * ox])
    }
  } else {
    for (const y of [base.y, base.y + cuerpo.alto]) {
      for (const s of [-1, 1]) {
        puntos.push([base.x + derecha.x * cuerpo.radio * s, y, base.z + derecha.z * cuerpo.radio * s])
      }
    }
  }
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity
  for (const [x, y, z] of puntos) {
    const p = proyecta(x, y, z)
    if (!(p.z < 1)) return null
    x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x)
    y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y)
  }
  return { x0, x1, y0, y1 }
}

/** Cuánto se enciman dos cajas (área, en unidades de pantalla), con un margen alrededor. */
export function encimado(a, b, margen = 0.04) {
  if (!a || !b) return 0
  const w = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) + margen
  const h = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) + margen
  return w > 0 && h > 0 ? w * h : 0
}

/** Si la caja queda dentro del cuadro (con un margen), sin la franja del globo de abajo. */
export function enCuadro(c, margen = 0.04) {
  return Boolean(c) && c.x0 > -1 + margen && c.x1 < 1 - margen && c.y1 < 1 - margen && c.y0 > -0.35
}
