"""
Las acciones de Argus (las escribe el Autor de acciones_argus.py).

Giros en ejes del mundo en reposo: +IZQ = agacharse hacia el frente, -IZQ =
echarse para atrás; +ARRIBA = voltear a su izquierda; +FRENTE = ladearse a su
derecha. Hombro izquierdo arriba = +FRENTE, el derecho = -FRENTE.
La quijada abre con giro de +IZQ (quijada()).
La cara (párpados, cejas, ojos) y las antenas no van en los clips: las pone el sitio.
"""
import bpy
import math
from mathutils import Vector, Matrix, Quaternion
from acciones_argus import (Autor, IZQ, ATRAS, ARRIBA, FRENTE, BRAZO, PIERNA, DEDOS, FPS, q, _suave, forma_cuerpo)

ACCIONES = {
    "Idle": dict(cuadros=240, ciclo=True),
    "IdleMirar": dict(cuadros=165, ciclo=False),
    "IdleImpaciente": dict(cuadros=180, ciclo=False),
    "IdleComer": dict(cuadros=300, ciclo=False),
    "Saludo": dict(cuadros=80, ciclo=False),
    "Risa": dict(cuadros=96, ciclo=False),
    "Impresionado": dict(cuadros=78, ciclo=False),
    "Hablar": dict(cuadros=120, ciclo=True),
    "Empujon": dict(cuadros=26, ciclo=False),
    "Trato": dict(cuadros=84, ciclo=False),
    "Senalar": dict(cuadros=66, ciclo=False),
    "Presumir": dict(cuadros=72, ciclo=False),
    "Encogerse": dict(cuadros=54, ciclo=False),
    "Celebrar": dict(cuadros=54, ciclo=False),
}

# Del idle de comer (lo usa ZoidianNPC: la cara de cada momento)
COMER = dict(aparece=38, juega=(78, 96), lanza=124, muerde=138, mastica=(140, 176), trago=184, palmadas=(200, 214), eructo=248)
ESFERA_R = 0.09
BOCA = Vector((0.02, -0.53, 1.70))
I = Quaternion()


def onda(f0, f1, paso, fn):
    return [(f, fn(f)) for f in range(f0, f1 + 1, paso)]


def mano_q(y, palma):
    """Giro de una mano en el mundo: su +Y (hacia los dedos) en y y la palma (su -Z)
    viendo hacia `palma`."""
    y = Vector(y).normalized()
    z = -Vector(palma)
    z = (z - z.dot(y) * y).normalized()
    x = y.cross(z)
    return Matrix((x, y, z)).transposed().to_quaternion()


def dedo_local(a, lado, dedo):
    """Hacia dónde apunta un dedo en el espacio de su mano (de la base a la punta)."""
    B = a.arm.data.bones
    h = DEDOS[lado][dedo]
    m = B[BRAZO[lado][3]].matrix_local.to_3x3().inverted()
    return (m @ (B[h[2]].head_local - B[h[0]].head_local)).normalized()


def mano_q_local(a, lado, loc_a, mundo_a, loc_b, mundo_b):
    """Giro de la mano que lleva su vector local loc_a a mundo_a (y loc_b lo más cerca
    posible de mundo_b)."""
    def base(u, v):
        u = Vector(u).normalized()
        v = Vector(v)
        v = (v - v.dot(u) * u).normalized()
        return Matrix((u, v, u.cross(v))).transposed()
    return (base(mundo_a, mundo_b) @ base(loc_a, loc_b).transposed()).to_quaternion()


def en_cabeza(arm, p):
    """Punto p (reposo) pegado a la cabeza: f(ev) da su lugar posado."""
    loc = arm.data.bones["head_05"].matrix_local.inverted() @ p
    return lambda ev: ev["head_05"] @ loc


def piernas(a, f0=None, f1=None):
    for lado in ("L", "R"):
        a.ik_pierna(lado, 0 if f0 is None else f0, a.cuadros if f1 is None else f1)


def quijada(a, claves):
    """claves: [(cuadro, grados de abierta, ...interp)]."""
    # la quijada apunta a la barbilla con su X a la izquierda de Argus: +IZQ abre
    a.rot("quijada", [(c[0], [(IZQ, c[1])], *c[2:]) for c in claves])


def accion_idle(a, sup):
    L = 240
    piernas(a)
    tau = 2 * math.pi
    sway = lambda f: math.sin(tau * f / L)
    resp = lambda f: math.sin(tau * f / 80)
    a.loc("hips_01", onda(0, L, 12, lambda f: (0.028 * sway(f), 0.006 * math.sin(tau * f / L * 2), -0.006 * (0.5 + 0.5 * resp(f)))))
    a.rot("hips_01", onda(0, L, 12, lambda f: [(FRENTE, 1.6 * sway(f)), (ARRIBA, 1.2 * math.sin(tau * f / L + 0.6))]))
    a.rot("spine_02", onda(0, L, 12, lambda f: [(FRENTE, -0.8 * sway(f)), (IZQ, -0.8 * resp(f))]))
    a.rot("chest_03", onda(0, L, 12, lambda f: [(FRENTE, -1.0 * math.sin(tau * f / L - 0.4)), (IZQ, -1.7 * resp(f)),
                                                  (ARRIBA, -1.5 * math.sin(tau * f / L + 0.6))]))
    a.rot("shoulder.L_08", onda(0, L, 10, lambda f: [(FRENTE, 2.0 * resp(f - 4))]))
    a.rot("shoulder.R_024", onda(0, L, 10, lambda f: [(FRENTE, -2.0 * resp(f - 4))]))
    a.rot("neck_04", onda(0, L, 12, lambda f: [(FRENTE, 0.9 * math.sin(tau * f / L - 0.4)), (IZQ, 0.8 * resp(f - 6))]))
    a.rot("head_05", onda(0, L, 12, lambda f: [(ARRIBA, 4.5 * math.sin(tau * f / L * 2 + 1.1)),
                                                 (IZQ, 1.4 * math.sin(tau * f / 120 + 0.3) + 0.6 * resp(f - 10)),
                                                 (FRENTE, 2.0 * math.sin(tau * f / L + 2.0))]))
    for lado, s in (("L", 1), ("R", -1)):
        sh, up, lo, ha = BRAZO[lado]
        a.rot(up, onda(0, L, 12, lambda f, s=s: [(FRENTE, s * 1.5 - 2.2 * sway(f - 16)), (IZQ, 1.8 * math.sin(tau * f / L * 2 + s))]))
        a.rot(lo, onda(0, L, 12, lambda f, s=s: [(IZQ, -2.5 * (0.5 + 0.5 * resp(f - 10)) - 1.0 * math.sin(tau * f / L * 2 + s + 0.8))]))
        a.rot(ha, onda(0, L, 12, lambda f, s=s: [(FRENTE, 2.5 * s * math.sin(tau * f / L * 2 + s + 1.4))]))
        a.mano(lado, [(f, ("suelta", {"index": 6 * math.sin(tau * f / L * 3 + s), "ring": 5 * math.sin(tau * f / L * 3 + s + 1.5),
                                      "middle": 4 * math.sin(tau * f / L * 3 + s + 0.7)})) for f in range(0, L + 1, 20)])
    quijada(a, [(0, 0), (L, 0)])


def reposo(a, lado, f):
    return (f, a.reposo_mano[lado], 0, None, True)


def accion_mirar(a, sup):
    """Voltea a su derecha, luego a su izquierda de golpe, se rasca el cachete pensando y
    regresa con un encogimiento de hombros. Rubber hose: cada volteada con anticipación y
    pasón, el cuerpo rebota con squash & stretch en los golpes y los brazos van en FK con
    los codos por fuera (rascándose la barbilla al centro, el codo se le metía al pecho)."""
    L = 165
    piernas(a)
    BK = ("BACK", "EASE_OUT")
    cab = lambda giros: [(0, I)] + giros + [(L, I)]
    a.loc("hips_01", [(0, (0, 0, 0)), (8, (0, 0.006, -0.012)), (16, (-0.014, 0, 0.006), *BK, 1.5), (24, (-0.014, 0, -0.008)),
                      (40, (-0.016, 0, -0.004)), (56, (-0.018, 0, -0.006)), (66, (0.004, 0.006, -0.016)), (76, (0.022, 0, 0.006), *BK, 1.6),
                      (84, (0.02, 0, -0.01)), (100, (0.018, 0, -0.004)), (120, (0.016, 0, -0.008)), (138, (0.004, 0, -0.014)),
                      (146, (0, 0, 0.012), *BK, 1.6), (152, (0, 0, -0.012)), (158, (0, 0, 0.002)), (L, (0, 0, 0))])
    aplasta(a, [(0, 1.0), (8, 0.975), (16, 1.03, *BK, 1.5), (24, 1.0), (66, 0.97), (76, 1.035, *BK, 1.6), (86, 1.0),
                (104, 0.99), (126, 1.0), (140, 0.965), (146, 1.04, *BK, 1.6), (153, 0.975), (160, 1.0), (L, 1.0)])
    a.rot("chest_03", cab([(8, [(IZQ, 3)]), (16, [(ARRIBA, -9), (IZQ, -2)], *BK, 1.4), (26, [(ARRIBA, -11), (IZQ, -1)]),
                           (56, [(ARRIBA, -9), (IZQ, -1)]), (66, [(ARRIBA, -12), (IZQ, 3)]), (78, [(ARRIBA, 13), (FRENTE, -2)], *BK, 1.5),
                           (118, [(ARRIBA, 9), (FRENTE, -3), (IZQ, 3)]), (140, [(IZQ, 3)]), (146, [(IZQ, -4)], *BK, 1.5), (154, [(IZQ, 2)])]))
    a.rot("spine_02", cab([(16, [(ARRIBA, -3)]), (28, [(ARRIBA, -4)]), (56, [(ARRIBA, -3)]), (78, [(ARRIBA, 5)], *BK, 1.4),
                           (118, [(ARRIBA, 4)]), (146, [(IZQ, -2)])]))
    a.rot("neck_04", cab([(9, [(IZQ, 3)]), (19, [(ARRIBA, -10)], *BK, 1.4), (56, [(ARRIBA, -8), (FRENTE, 3)]), (67, [(ARRIBA, -9), (IZQ, 3)]),
                          (77, [(ARRIBA, 12)], *BK, 1.6), (118, [(ARRIBA, 6), (FRENTE, -4)]), (141, [(IZQ, 3)]), (147, [(IZQ, -3)])]))
    a.rot("head_05", cab([(8, [(IZQ, 4)]), (18, [(ARRIBA, -16), (IZQ, -2)], *BK, 1.5), (40, [(ARRIBA, -14), (FRENTE, 6), (IZQ, -3)]),
                          (56, [(ARRIBA, -15), (FRENTE, 4)]), (64, [(ARRIBA, -13), (IZQ, 5)]),
                          (74, [(ARRIBA, 20), (IZQ, -2)], *BK, 1.6), (96, [(ARRIBA, 12), (FRENTE, -8), (IZQ, -6)]),
                          (118, [(ARRIBA, 10), (FRENTE, -9), (IZQ, -7)]), (134, [(ARRIBA, -2), (IZQ, 2)]),
                          (146, [(FRENTE, 9), (IZQ, -3)], *BK, 1.5), (154, [(FRENTE, -2), (IZQ, 2)])]))
    rapido = (-0.5, 0.0, 0.8, 1.6)
    R0, L0 = a.reposo_mano["R"], a.reposo_mano["L"]
    # la derecha al cachete de su lado: los dedos arriba hacia la quijada y la palma hacia
    # la cara; se rasca con la muñeca y los dedos
    rasca = Vector((-0.40, -0.78, 1.44))

    def cachete(df=(0, 0, 0), **k):
        return dict(muneca=rasca + Vector(df), palma=(0.55, 0.8, -0.1), dedos=(0.45, 0.15, 0.88), **k)
    claves_r = [(0, "reposo"), (10, dict(muneca=R0 + Vector((0, 0.02, 0.01)))), (18, dict(muneca=R0 + Vector((0.01, -0.01, 0.02)))),
                (66, dict(muneca=R0 + Vector((0, 0.03, -0.01)))), (76, dict(muneca=R0 + Vector((-0.02, -0.03, 0.03)), flex=-8)),
                (86, dict(muneca=R0 + Vector((0, 0.01, 0)))), (93, dict(muneca=Vector((-0.70, -0.62, 1.14)), flex=-10)),
                (100, cachete((-0.02, -0.02, -0.04))), (104, cachete())]
    for k in range(5):
        s_ = 1 if k % 2 else -1
        claves_r.append((106 + 4 * k, cachete((0.012 * s_, 0, 0.01 * s_), flex=6 * s_, lag=rapido)))
    claves_r += [(128, cachete()), (136, dict(muneca=Vector((-0.72, -0.52, 1.04)))),
                 (141, dict(muneca=R0 + Vector((0.0, 0.03, -0.02)), flex=8)),
                 (146, dict(muneca=R0 + Vector((-0.08, -0.06, 0.08)), flex=-16, hombro=[(FRENTE, -10)], interp="BACK", easing="EASE_OUT", back=1.5)),
                 (152, dict(muneca=R0 + Vector((-0.02, 0.0, 0.01)), hombro=[(FRENTE, 2)])), (158, "reposo"), (L, "reposo")]
    a.brazo_fk("R", claves_r)
    a.brazo_fk("L", [(0, "reposo"), (10, dict(muneca=L0 + Vector((0, 0.02, 0.01)))), (18, dict(muneca=L0 + Vector((0.01, 0.0, 0.02)))),
                     (40, dict(muneca=L0 + Vector((0, -0.01, 0)))), (66, dict(muneca=L0 + Vector((0, 0.03, -0.01)))),
                     (76, dict(muneca=L0 + Vector((0.03, -0.03, 0.03)), flex=-8)), (86, dict(muneca=L0)),
                     (110, dict(muneca=L0 + Vector((0.01, -0.02, 0.02)))), (138, dict(muneca=L0 + Vector((0, 0.02, -0.01)), flex=8)),
                     (146, dict(muneca=L0 + Vector((0.08, -0.06, 0.08)), flex=-16, hombro=[(FRENTE, 10)], interp="BACK", easing="EASE_OUT", back=1.5)),
                     (152, dict(muneca=L0 + Vector((0.02, 0, 0.01)), hombro=[(FRENTE, -2)])), (158, "reposo"), (L, "reposo")])
    a.mano("R", [(0, "suelta"), (90, "suelta"), (100, ("garra", {"index": -20})), (106, ("garra", {"index": 10})), (110, ("garra", {"index": -20})),
                 (114, ("garra", {"index": 10})), (118, ("garra", {"index": -15})), (126, "garra"), (136, "suelta"), (146, "abierta"),
                 (156, "suelta"), (L, "suelta")])
    a.mano("L", [(0, "suelta"), (80, ("suelta", {"index": 10})), (146, "abierta"), (156, "suelta"), (L, "suelta")])
    quijada(a, [(0, 0), (L, 0)])


def accion_impaciente(a, sup):
    """Alza la muñequera y la ve como si fuera reloj, suspira, golpetea el pie,
    tamborilea los dedos y menea la cabeza (los ojos en blanco los pone el sitio)."""
    L = 180
    taps = [22, 32, 42, 52, 104, 114, 124, 134]
    B = a.arm.data.bones
    tob = B["foot.R_046"].head_local.copy()
    qp = a.qr["foot.R_046"]

    def golpe(f):
        g = 0.0
        for t in taps:
            d = f - t
            if -4 <= d < 0:
                g = max(g, _suave((d + 4) / 4))
            elif 0 <= d <= 3:
                g = max(g, 1 - d / 3)
        return g
    talon = tob + Vector((0, 0.05, -0.08))
    a.ik_pierna("L", 0, L)
    a.ik_pierna("R", 0, L, objetivo=lambda f, ev: talon + q(IZQ, -16 * golpe(f)) @ (tob - talon),
                orient=lambda f, ev: q(IZQ, -16 * golpe(f)) @ qp)
    a.loc("hips_01", [(0, (0, 0, 0)), (14, (0.02, 0, -0.008)), (66, (0.02, 0, -0.006)), (78, (0.02, 0, 0.012)), (94, (0.018, 0, -0.018), "BACK", "EASE_OUT", 1.5),
                      (150, (0.02, 0, -0.008)), (L, (0, 0, 0))])
    a.rot("hips_01", [(0, I), (14, [(FRENTE, 1.5)]), (150, [(FRENTE, 1.5)]), (L, I)])
    # el "reloj": la muñeca izquierda frente al pecho, abajo de la barbilla, con el
    # antebrazo cruzado y el dorso (la muñequera) hacia sus ojos; el codo dobla ~70°
    # (más doblado, sus brazos gruesos se aplastan en el codo)
    # lo ve (18-32), lo sacude como si no sirviera (34-46: la muñeca sube y baja desde
    # el codo y la mano va floja detrás), lo vuelve a ver de cerca (48-58) y deja caer
    # el brazo con un columpio (60-84)
    reloj = Vector((0.26, -0.79, 1.34))
    qr_ = mano_q((-0.9, -0.3, 0.15), (0.2, -0.36, -0.91))
    lado_mano = qr_ @ Vector((1, 0, 0))
    cerca = reloj + Vector((-0.03, 0.05, 0.05))
    claves = [reposo(a, "L", 0), (9, Vector((0.62, -0.5, 1.12)), None, None, False), (16, reloj + Vector((0.01, 0, 0.02)), None, qr_, False),
              (20, reloj, None, qr_, True), (32, reloj + Vector((0, 0, 0.012)), None, qr_, True)]
    for k, f in enumerate(range(35, 47, 3)):
        s_ = 1 if k % 2 == 0 else -1
        claves.append((f, reloj + Vector((0.01 * s_, 0, 0.04 * s_)), None, Quaternion(lado_mano, math.radians(-16 * s_)) @ qr_, False))
    claves += [(49, cerca + Vector((0, 0, -0.01)), None, qr_, False), (52, cerca, None, qr_, True), (58, cerca + Vector((0, 0, 0.006)), None, qr_, True),
               (66, Vector((0.62, -0.5, 1.08)), None, None, False), (74, a.reposo_mano["L"] + Vector((0, -0.04, -0.02)), None, None, False),
               (80, a.reposo_mano["L"] + Vector((0, 0.03, 0.01)), None, None, False), reposo(a, "L", 88), reposo(a, "L", L)]
    a.brazo("L", claves)
    a.mano("L", [(0, "suelta"), (14, ("suelta", {"index": 6, "middle": 8, "ring": 10})), (34, ("suelta", {"index": 6, "middle": 8, "ring": 10})),
                 (38, ("suelta", {"index": -4, "middle": -2, "ring": 0})), (41, ("suelta", {"index": 14, "middle": 16, "ring": 18})),
                 (44, ("suelta", {"index": -2, "middle": 0, "ring": 2})), (48, ("suelta", {"index": 6, "middle": 8, "ring": 10})),
                 (60, ("suelta", {"index": 6, "middle": 8, "ring": 10})), (72, "suelta"), (L, "suelta")])
    a.rot("chest_03", [(0, I), (16, [(IZQ, 5), (ARRIBA, 4)]), (58, [(IZQ, 5), (ARRIBA, 3)]), (70, I), (80, [(IZQ, -6)]),
                       (96, [(IZQ, 4)], "BACK", "EASE_OUT", 1.3), (150, [(IZQ, 2)]), (L, I)])
    for lado, s_ in (("L", 1), ("R", -1)):
        a.rot(BRAZO[lado][0], [(0, I), (66, I), (80, [(FRENTE, 8 * s_)]), (96, [(FRENTE, -3 * s_)], "BACK", "EASE_OUT", 1.3), (110, I), (L, I)])
    a.rot("neck_04", [(0, I), (16, [(IZQ, 6), (ARRIBA, 4)]), (58, [(IZQ, 6), (ARRIBA, 3)]), (70, I), (82, [(IZQ, -8)]), (98, [(IZQ, 6)]), (150, [(IZQ, 3)]), (L, I)])
    a.rot("head_05", [(0, I), (16, [(IZQ, 12), (ARRIBA, 7), (FRENTE, -4)]), (32, [(IZQ, 13), (ARRIBA, 6), (FRENTE, -6)]), (40, [(IZQ, 9), (ARRIBA, 4), (FRENTE, 4)]),
                      (52, [(IZQ, 17), (ARRIBA, 6), (FRENTE, -3)], "BACK", "EASE_OUT", 1.3), (58, [(IZQ, 16), (ARRIBA, 7)]),
                      (70, [(IZQ, -2)]), (82, [(IZQ, -12)]), (98, [(IZQ, 8)], "BACK", "EASE_OUT", 1.4),
                      (140, [(IZQ, 5), (ARRIBA, 9)]), (148, [(IZQ, 5), (ARRIBA, -9)]), (156, [(IZQ, 5), (ARRIBA, 7)]), (164, [(IZQ, 3), (ARRIBA, -3)]), (L, I)])
    # la derecha cuelga y tamborilea
    dedos = []
    for f in range(0, L + 1, 3):
        ph = f * 0.9
        if 18 <= f <= 150:
            dedos.append((f, ("suelta", {"index": 26 * max(0, math.sin(ph)), "middle": 26 * max(0, math.sin(ph - 0.8)), "ring": 26 * max(0, math.sin(ph - 1.6))}), "LINEAR"))
        else:
            dedos.append((f, "suelta"))
    a.mano("R", dedos)
    a.rot("lower_arm.R_026", [(0, I), (16, [(IZQ, -8)]), (150, [(IZQ, -8)]), (L, I)])
    a.rot("upper_arm.R_025", [(0, I), (16, [(FRENTE, 3)]), (150, [(FRENTE, 3)]), (L, I)])
    a.rot("hand.R_027", [(0, I), (16, [(IZQ, -6)]), (150, [(IZQ, -6)]), (L, I)])
    quijada(a, [(0, 0), (L, 0)])


def _apoyo(sup, x, z, dedos, afuera=0.1, atras=0.1):
    """La palma apoyada en el frente del cuerpo en (x, z) del reposo: (muñeca, palma, dedos,
    normal, tangente en x, tangente en z). Los dedos van a lo largo de la superficie y la
    muñeca queda afuera de ella (`afuera`) y antes de la palma (`atras`)."""
    p0, px, pz = sup(x, z), sup(x + 0.04, z), sup(x, z + 0.04)
    n = (px - p0).cross(pz - p0).normalized()
    if n.y > 0:
        n = -n
    d = Vector(dedos)
    d = (d - d.dot(n) * n).normalized()
    tx = (px - p0).normalized()
    tz = (pz - p0).normalized()
    return p0 + n * afuera - d * atras, -n, d, n, tx, tz


def aplasta(a, claves):
    """Squash & stretch del torso (spine_02 lleva pecho, brazos y cabeza): s < 1 aplasta y
    ensancha, s > 1 estira y adelgaza (el volumen se conserva). claves: [(cuadro, s, ...curva)]."""
    a.esc("spine_02", [(c[0], Vector((1 / math.sqrt(c[1]), c[1], 1 / math.sqrt(c[1]))), *c[2:]) for c in claves])


def accion_comer(a, sup):
    """Ve una esfera luminosa que baja flotando del cielo, estira el brazo y la atrapa, la
    admira mientras se soba la panza, la avienta y la cacha, toma vuelo y se la avienta a
    la boca, la mastica a ritmo, la traga, se da palmadas en la panza y eructa.
    Rubber hose, como el alien: todo en arcos, con anticipación, pasón y rebote, squash &
    stretch del torso, y cada hueso llega tras el anterior (brazos en FK, brazo_fk). La
    palma nunca se tuerce: lo que pide de más lo resuelve el codo."""
    L = 300
    c = COMER
    j0, j1, lanza, muerde = c["juega"][0], c["juega"][1], c["lanza"], c["muerde"]
    ap = c["aparece"]
    piernas(a)
    BK = ("BACK", "EASE_OUT")
    mordidas = [c["mastica"][0] + 9 * k for k in range(4)]          # cada una abre en +4 y cierra en +9
    palmadas = [198, 206, 214]                                      # la mano pega en la panza

    # ---- la cadera rebota: las rodillas la cargan y los pies no se mueven
    cad = [(0, (0, 0, 0)), (6, (0, 0.004, -0.006)), (10, (0, 0.012, -0.026)),
           (16, (-0.012, 0, 0.014), *BK, 1.6), (26, (-0.03, -0.004, 0.016)), (34, (-0.036, -0.006, 0.022)),
           (40, (-0.02, 0.006, -0.032), *BK, 1.4), (46, (-0.012, 0, 0.004)), (52, (-0.008, 0, -0.008)),
           (58, (-0.006, 0, -0.014)), (63, (-0.006, 0, -0.004)), (68, (-0.006, 0, -0.014)),
           (74, (-0.004, 0.006, -0.026)), (78, (-0.004, -0.004, 0.010), *BK, 1.5), (88, (-0.004, 0, -0.004)),
           (96, (-0.004, 0.006, -0.024), *BK, 1.3), (102, (-0.004, 0, 0.002)), (108, (0.004, 0, -0.008)),
           (116, (0.014, 0.022, -0.028)), (121, (0.016, 0.026, -0.03)), (124, (-0.006, -0.01, 0.014), *BK, 1.6),
           (132, (0, 0, 0.004)), (muerde, (0, -0.008, -0.03), *BK, 1.5), (146, (0, 0, 0.002))]
    for f in mordidas[1:]:
        cad += [(f, (0, 0, -0.014)), (f + 4, (0, 0, -0.002))]
    cad += [(176, (0, 0, -0.012)), (180, (0, 0.004, 0.012)), (184, (0, 0, -0.024), *BK, 1.4), (190, (0, 0, 0))]
    for f in palmadas:
        cad += [(f - 3, (0, 0, -0.004)), (f, (0, 0, -0.014))]
    cad += [(222, (0.01, 0, -0.006)), (230, (-0.006, 0, -0.004)), (238, (0, 0.01, -0.008)), (245, (0, 0.016, 0.014)),
            (248, (0, -0.006, -0.004), *BK, 1.6), (252, (0, 0.004, -0.024)), (258, (0, 0, 0.004)),
            (266, (0, 0, -0.008)), (276, (0, 0, 0.002)), (286, (0, 0, -0.002)), (L, (0, 0, 0))]
    a.loc("hips_01", cad)
    a.rot("hips_01", [(0, I), (10, [(IZQ, 2)]), (16, [(IZQ, -2), (FRENTE, 2)]), (34, [(FRENTE, 3), (ARRIBA, -4)]),
                      (40, [(IZQ, 3), (FRENTE, 2)]), (52, [(ARRIBA, -2)]), (74, [(IZQ, 3)]), (78, [(IZQ, -2)]), (96, [(IZQ, 3)]),
                      (104, [(ARRIBA, -1)]), (118, [(ARRIBA, -6), (IZQ, -2)]), (124, [(ARRIBA, 3), (IZQ, 1)], *BK, 1.5),
                      (muerde, [(IZQ, 3)]), (146, I), (184, [(IZQ, 2)]), (190, I), (224, [(FRENTE, -2)]), (234, [(FRENTE, 2)]),
                      (245, [(IZQ, -3)]), (252, [(IZQ, 3)]), (264, I), (L, I)])
    # ---- squash & stretch del torso
    sq = [(0, 1.0), (10, 0.972), (16, 1.03, *BK, 1.5), (34, 1.045), (40, 0.955, *BK, 1.3), (46, 1.018), (52, 1.0),
          (74, 0.97), (78, 1.03, *BK, 1.5), (88, 1.0), (96, 0.965, *BK, 1.3), (102, 1.012), (108, 1.0),
          (121, 0.975), (124, 1.04, *BK, 1.6), (132, 1.0), (muerde + 1, 0.955, *BK, 1.3), (147, 1.012)]
    for f in mordidas[1:]:
        sq += [(f, 0.985), (f + 4, 1.005)]
    sq += [(176, 0.99), (180, 1.03), (185, 0.962, *BK, 1.3), (191, 1.0)]
    for f in palmadas:
        sq += [(f - 3, 1.004), (f, 0.982)]
    sq += [(220, 1.0), (238, 0.99), (246, 1.045), (249, 1.02), (253, 0.96, *BK, 1.3), (259, 1.012), (268, 1.0), (L, 1.0)]
    aplasta(a, sq)

    # ---- columna, pecho, cuello y cabeza: se tuercen hacia la esfera (a su derecha, -ARRIBA)
    ch = [(0, I), (6, [(IZQ, 1.5)]), (10, [(IZQ, 5)]), (16, [(IZQ, -7), (ARRIBA, -8), (FRENTE, 3)], *BK, 1.5),
          (24, [(IZQ, -9), (ARRIBA, -11), (FRENTE, 7)]), (34, [(IZQ, -10), (ARRIBA, -9), (FRENTE, 8)]),
          (40, [(IZQ, 7), (ARRIBA, -6), (FRENTE, 3)], *BK, 1.4), (48, [(IZQ, 1), (ARRIBA, -4)]), (56, [(IZQ, 3), (ARRIBA, -3)]),
          (62, [(IZQ, 2), (ARRIBA, -5), (FRENTE, -2)]), (68, [(IZQ, 3), (ARRIBA, -2), (FRENTE, 2)]), (74, [(IZQ, 6), (ARRIBA, -3)]),
          (78, [(IZQ, -6), (ARRIBA, -4)], *BK, 1.5), (87, [(IZQ, -8), (ARRIBA, -4)]), (96, [(IZQ, 6), (ARRIBA, -3)], *BK, 1.3),
          (102, [(IZQ, 1)]), (106, [(ARRIBA, 4), (IZQ, 2)]), (111, [(ARRIBA, -3), (IZQ, 2)]), (116, [(IZQ, -8), (ARRIBA, -12)]),
          (121, [(IZQ, -10), (ARRIBA, -14)]), (124, [(IZQ, -5), (ARRIBA, 7)], *BK, 1.6), (130, [(IZQ, -7), (ARRIBA, 3)]),
          (muerde, [(IZQ, 8)], *BK, 1.5), (146, [(IZQ, 2)])]
    for k, f in enumerate(mordidas):
        s = 1 if k % 2 == 0 else -1
        ch += [(f + 4, [(IZQ, 0), (ARRIBA, 3 * s)]), (f + 9, [(IZQ, 3), (ARRIBA, 1 * s)])]
    ch += [(180, [(IZQ, -5)]), (184, [(IZQ, 6)], *BK, 1.4), (190, [(IZQ, 1)])]
    for f in palmadas:
        ch += [(f - 3, [(IZQ, 1)]), (f, [(IZQ, 4)])]
    ch += [(222, [(FRENTE, 3), (IZQ, 2)]), (232, [(FRENTE, -2), (IZQ, 1)]), (238, [(IZQ, -3)]), (246, [(IZQ, -11)]),
           (248, [(IZQ, -5)], *BK, 1.8), (252, [(IZQ, 5)]), (258, [(IZQ, -1)]), (266, [(FRENTE, 2)]), (276, [(FRENTE, -1)]), (L, I)]
    a.rot("chest_03", ch)
    a.rot("spine_02", [(0, I), (10, [(IZQ, 3)]), (16, [(IZQ, -3), (FRENTE, 2)], *BK, 1.5), (30, [(IZQ, -4), (FRENTE, 4), (ARRIBA, -3)]),
                       (40, [(IZQ, 4), (FRENTE, 2)]), (48, [(IZQ, -1)]), (56, [(IZQ, 1), (ARRIBA, -2)]), (74, [(IZQ, 3)]),
                       (78, [(IZQ, -3)], *BK, 1.5), (96, [(IZQ, 3)]), (104, I), (118, [(IZQ, -4), (ARRIBA, -5)]),
                       (124, [(IZQ, -2), (ARRIBA, 4)], *BK, 1.6), (muerde, [(IZQ, 4)]), (148, I), (180, [(IZQ, -2)]),
                       (184, [(IZQ, 3)]), (192, I), (244, [(IZQ, -5)]), (248, [(IZQ, -2)]), (252, [(IZQ, 4)]), (262, I), (L, I)])
    nk = [(0, I), (9, [(IZQ, 3)]), (17, [(IZQ, -7), (ARRIBA, -6)], *BK, 1.4), (27, [(IZQ, -9), (ARRIBA, -5)]),
          (38, [(IZQ, -7), (ARRIBA, -5)]), (45, [(IZQ, -2), (ARRIBA, -5)]), (57, [(IZQ, 5), (ARRIBA, -5)]),
          (75, [(IZQ, 6), (ARRIBA, -4)]), (81, [(IZQ, -4), (ARRIBA, -4)]), (88, [(IZQ, -8), (ARRIBA, -3)]),
          (97, [(IZQ, 6), (ARRIBA, -4)], *BK, 1.3), (110, [(IZQ, 4), (ARRIBA, -4)]), (119, [(IZQ, -6), (ARRIBA, -3)]),
          (127, [(IZQ, -10)]), (muerde + 1, [(IZQ, 8)], *BK, 1.5), (147, [(IZQ, 2)])]
    for f in mordidas:
        nk += [(f + 5, [(IZQ, -2)]), (f + 9.5, [(IZQ, 3)])]
    nk += [(180, [(IZQ, -7)]), (184, [(IZQ, 8)], *BK, 1.5), (191, [(IZQ, 0)]), (197, [(IZQ, 4)]), (230, [(IZQ, 2)]),
           (241, [(IZQ, -3)]), (247, [(IZQ, -8)]), (249, [(IZQ, -12)], *BK, 1.6), (255, [(IZQ, 4)]), (263, [(IZQ, -1)]), (L, I)]
    a.rot("neck_04", nk)
    hd = [(0, I), (9, [(IZQ, 4)]), (16, [(IZQ, -14), (ARRIBA, -12), (FRENTE, 6)], *BK, 1.5),
          (26, [(IZQ, -18), (ARRIBA, -10), (FRENTE, 4)]), (38, [(IZQ, -16), (ARRIBA, -9), (FRENTE, 2)]),
          (44, [(IZQ, -6), (ARRIBA, -9), (FRENTE, 5)]), (56, [(IZQ, 10), (ARRIBA, -10), (FRENTE, 8)]),
          (62, [(IZQ, 11), (ARRIBA, -8), (FRENTE, -4)]), (68, [(IZQ, 9), (ARRIBA, -10), (FRENTE, 8)]), (74, [(IZQ, 12), (ARRIBA, -9)]),
          (80, [(IZQ, -6), (ARRIBA, -8)]), (87, [(IZQ, -16), (ARRIBA, -7)]), (94, [(IZQ, 4), (ARRIBA, -9)]),
          (j1, [(IZQ, 10), (ARRIBA, -9)], *BK, 1.4), (104, [(IZQ, 9), (ARRIBA, -6), (FRENTE, 6)]),
          (110, [(IZQ, 9), (ARRIBA, -9), (FRENTE, -3)]), (118, [(IZQ, -10), (ARRIBA, -6)]), (122, [(IZQ, -16), (ARRIBA, -3)]),
          (126, [(IZQ, -20)]), (134, [(IZQ, -18), (FRENTE, 2)]), (muerde, [(IZQ, 12)], *BK, 1.6), (146, [(IZQ, 3)])]
    for k, f in enumerate(mordidas):
        s = 1 if k % 2 == 0 else -1
        hd += [(f + 4, [(IZQ, -4), (FRENTE, 6 * s)]), (f + 9, [(IZQ, 5), (FRENTE, 1 * s)])]
    hd += [(180, [(IZQ, -10)]), (184, [(IZQ, 12)], *BK, 1.5), (190, [(IZQ, -2)]), (195, [(IZQ, 6), (FRENTE, 4)])]
    for f in palmadas:
        hd += [(f - 3, [(IZQ, 5), (FRENTE, 4)]), (f, [(IZQ, 9), (FRENTE, 4)])]
    hd += [(224, [(IZQ, 3), (FRENTE, -4)]), (234, [(IZQ, 2), (FRENTE, 3)]), (240, [(IZQ, -4)]), (246, [(IZQ, -16)]),
           (248, [(IZQ, -24)], *BK, 1.8), (254, [(IZQ, 6)]), (262, [(IZQ, -2)]), (272, [(IZQ, -3), (FRENTE, 4)]),
           (284, [(FRENTE, -2)]), (L, I)]
    a.rot("head_05", hd)
    qj = [(0, 0), (9, 7), (15, 2), (44, 5), (52, 0), (80, 9), (90, 2), (98, 0), (118, 0), (126, 27), (134, 29),
          (muerde, -2, "BACK", "EASE_OUT", 1.2)]
    for f in mordidas:
        qj += [(f + 4, 12), (f + 9, -1)]
    qj += [(178, 0), (184, -1), (186, 5), (190, 0), (244, 0), (248, 24, "BACK", "EASE_OUT", 1.4), (258, 18), (264, 0), (L, 0)]
    quijada(a, qj)

    # ---- la mano derecha: sube por un lado y atrapa la esfera arriba, la baja en arco y la
    # sostiene al frente, a su derecha, con la palma hacia arriba para verla (más cerca de la
    # cara la mano le tapaba la boca y la esfera quedaba escondida), la avienta y la cacha, toma vuelo y la lanza a la boca de un latigazo de la
    # muñeca; luego se apoya en la panza, da tres palmadas y baja con su columpio. La palma
    # gira siempre hacia el mismo lado (prona_rango 0 a 75): de una pose a otra no da la vuelta.
    R0 = a.reposo_mano["R"]
    alto = Vector((-0.52, -0.46, 2.04))
    sost = Vector((-0.48, -0.80, 1.30))
    palma_sost, dedos_sost = (0.25, 0.05, 0.97), (0.3, -0.95, 0.1)
    pos = (0.0, 75.0)

    # la palma arriba con el antebrazo al frente pide supinarlo casi completo (como un
    # antebrazo de verdad, ~85°)
    arriba = (0.0, 85.0)

    def sosten(df=(0, 0, 0), **k):
        return dict(muneca=sost + Vector(df), palma=palma_sost, dedos=dedos_sost, prona_rango=arriba, **k)
    # la muñeca más afuera que la de la izquierda: su guante es gordo y la panza sale más de
    # ese lado (medido con medir_traspasos)
    mR, nR, dR, normR, _, _ = _apoyo(sup, -0.14, 1.02, (0.85, 0, -0.5), afuera=0.205)

    def panza(afuera=0.0, corre=0.0, **k):
        return dict(muneca=mR + normR * afuera + dR * corre, palma=nR, dedos=dR, contacto=True, ref="spine_02", prona_rango=pos, **k)
    rapido = (-0.5, 0.0, 0.8, 1.6)
    claves_r = [
        (0, "reposo"),
        (8, dict(muneca=R0 + Vector((0.005, 0.02, 0.01)))),
        (13, dict(muneca=R0 + Vector((0.02, 0.06, -0.015)), flex=12)),
        (21, dict(muneca=Vector((-0.86, -0.24, 1.2)), flex=-18, hombro=[(FRENTE, -8)])),
        (29, dict(muneca=Vector((-0.68, -0.38, 1.9)), palma=(0.15, -0.55, 0.82), flex=-10, hombro=[(FRENTE, -16)], prona_rango=pos)),
        (34, dict(muneca=Vector((-0.56, -0.44, 2.1)), palma=(0.1, -0.45, 0.89), hombro=[(FRENTE, -18)], prona_rango=pos)),
        (ap, dict(muneca=alto, palma=(0.1, -0.45, 0.89), flex=8, hombro=[(FRENTE, -16)], prona_rango=pos)),
        (ap + 4, dict(muneca=alto + Vector((-0.03, -0.05, -0.08)), flex=14, hombro=[(FRENTE, -10)], prona_rango=pos)),
        (49, dict(muneca=Vector((-0.54, -0.70, 1.56)), palma=(0.3, -0.1, 0.95), hombro=[(FRENTE, -6)], prona_rango=arriba)),
        (56, sosten((0, 0, 0.03))), (61, sosten()), (66, sosten((0, -0.01, 0.025), desvia=6)), (71, sosten((0, 0, -0.01), desvia=-4)),
        (j0 - 4, sosten((0, 0.03, -0.06), flex=14)),
        (j0, sosten((0, -0.03, 0.1), flex=-25, interp="BACK", easing="EASE_OUT", back=1.4, lag=rapido)),
        (j0 + 5, sosten((0, -0.01, 0.05))), (j1 - 5, sosten((0, 0, 0.01))), (j1 - 1, sosten((0, 0, 0.035))),
        (j1, sosten((0, 0, 0.03))), (j1 + 4, sosten((0, 0.01, -0.06), flex=10)), (j1 + 10, sosten()),
        (112, sosten((-0.02, 0.06, -0.08), flex=16, hombro=[(FRENTE, 4)])),
        (lanza - 4, sosten((-0.03, 0.08, -0.12), flex=24, hombro=[(FRENTE, 6)])),
        (lanza, sosten((0.04, -0.04, 0.12), flex=-24, hombro=[(FRENTE, -8)])),
        (lanza + 5, sosten((0.06, -0.02, 0.2), flex=-45, hombro=[(FRENTE, -10)])),
        (lanza + 11, dict(muneca=Vector((-0.40, -0.74, 1.40)), flex=-8, prona_rango=pos)),
        (144, dict(muneca=Vector((-0.42, -0.70, 1.12)), prona_rango=pos)),
        (152, panza(0.03)), (156, panza()), (176, panza()), (184, panza(0.01)), (190, panza()),
    ]
    for f in palmadas:
        claves_r += [(f - 3, panza(0.07, flex=-15, lag=rapido)), (f, panza(lag=rapido))]
    claves_r += [
        (222, panza(corre=0.03)), (228, panza(corre=-0.01)),
        (236, dict(muneca=R0 + Vector((0.04, -0.12, 0.10)))),
        (243, dict(muneca=R0 + Vector((-0.03, 0.03, 0.03)), hombro=[(FRENTE, -6)])),
        (248, dict(muneca=R0 + Vector((-0.06, 0.02, 0.06)), hombro=[(FRENTE, -10)])),
        (254, dict(muneca=R0 + Vector((0.0, -0.03, -0.02)), hombro=[(FRENTE, 3)])),
        (262, dict(muneca=R0 + Vector((0.0, 0.015, 0.005)))),
        (272, "reposo"), (L, "reposo")]
    a.brazo_fk("R", claves_r)
    plana = ("suelta", {"index": -6, "middle": -6, "ring": -4})
    # la esfera descansa en la palma: los dedos sueltos, apenas en cuna (en garra la tapaban)
    cuna = ("suelta", {"index": -2, "middle": 4, "ring": 8, "thumb": -6})
    dedos_r = [(0, "suelta"), (14, ("suelta", {"index": 8, "middle": 8, "ring": 8})), (22, "abierta"),
               (33, ("abierta", {"index": -6, "middle": -6, "ring": -6})), (ap, "garra", "BACK", "EASE_OUT", 1.5),
               (ap + 10, "garra"), (54, cuna), (j0 - 6, cuna), (j0 - 3, ("garra", {"index": 6, "middle": 6, "ring": 6})),
               (j0, "abierta"), (j1 - 6, "abierta"), (j1, "garra", "BACK", "EASE_OUT", 1.5), (j1 + 8, "garra"), (108, cuna),
               (lanza - 4, ("garra", {"index": 12, "middle": 12, "ring": 12})), (lanza, "abierta"),
               (lanza + 7, ("abierta", {"index": -6})), (140, "suelta"), (152, plana)]
    for f in palmadas:
        dedos_r += [(f - 3, ("suelta", {"index": 4, "middle": 4, "ring": 6})), (f, plana)]
    dedos_r += [(228, plana), (238, "suelta"), (246, "abierta"), (256, "suelta"), (L, "suelta")]
    a.mano("R", dedos_r)

    # ---- la izquierda: se abre para equilibrar cuando sube la derecha, se soba la panza en
    # círculos mientras admira la esfera, se mece al masticar y se esponja con el eructo
    L0 = a.reposo_mano["L"]
    mL, nL, dL, normL, txL, tzL = _apoyo(sup, 0.14, 1.06, (-0.85, 0, -0.47), afuera=0.155)

    def panzaL(afuera=0.0, mueve=(0, 0, 0), **k):
        return dict(muneca=mL + normL * afuera + Vector(mueve), palma=nL, dedos=dL, contacto=True, ref="spine_02", **k)
    S0, S1, PER = 64, 114, 22.0
    sobada = []
    f = float(S0)
    while f <= S1 + 1e-6:
        e = _suave((f - S0) / 6) * _suave((S1 - f) / 6)
        th = 2 * math.pi * (f - S0) / PER
        co, si = math.cos(th), math.sin(th)
        mueve = (txL * ((0.03 if co > 0 else 0.016) * co) + tzL * (0.024 * si) + normL * (0.012 * max(0.0, -co))) * e
        sobada.append((round(f, 2), panzaL(mueve=mueve, desvia=10 * math.sin(th - 0.8) * e, lag=(0.0, 0.0, 0.8, 1.6))))
        f += PER / 6
    claves_l = [
        (0, "reposo"),
        (10, dict(muneca=L0 + Vector((0.0, 0.03, -0.01)), flex=6)),
        (17, dict(muneca=L0 + Vector((0.03, -0.02, 0.03)))),
        (26, dict(muneca=L0 + Vector((0.07, 0.03, 0.07)), flex=-8, hombro=[(FRENTE, 4)])),
        (35, dict(muneca=L0 + Vector((0.09, 0.02, 0.10)), flex=-12, hombro=[(FRENTE, 5)])),
        (41, dict(muneca=L0 + Vector((0.03, -0.02, 0.0)), flex=8)),
        (47, dict(muneca=L0 + Vector((0.0, 0.01, 0.02)))),
        (53, dict(muneca=Vector((0.66, -0.66, 0.98)))),
        (59, panzaL(0.04)),
    ] + sobada + [
        (119, panzaL(0.06)),
        (126, dict(muneca=L0 + Vector((0.03, -0.10, 0.08)))),
        (133, dict(muneca=L0 + Vector((-0.01, 0.04, -0.01)))),
        (140, "reposo"),
        (150, dict(muneca=L0 + Vector((0.01, -0.01, 0.015)), hombro=[(FRENTE, 2)])),
        (159, dict(muneca=L0 + Vector((0.0, 0.01, 0.0)))),
        (168, dict(muneca=L0 + Vector((0.01, -0.01, 0.015)), hombro=[(FRENTE, 2)])),
        (177, dict(muneca=L0 + Vector((0.0, 0.005, 0.0)))),
        (184, dict(muneca=L0 + Vector((0.0, 0.0, 0.02)), flex=10)),
        (190, dict(muneca=L0)),
        (198, dict(muneca=L0 + Vector((0.025, -0.02, 0.03)))), (204, dict(muneca=L0 + Vector((0.005, 0.0, 0.0)))),
        (210, dict(muneca=L0 + Vector((0.025, -0.02, 0.03)))), (218, dict(muneca=L0)),
        (238, dict(muneca=L0 + Vector((0.0, 0.02, -0.01)))),
        (246, dict(muneca=L0 + Vector((0.05, 0.01, 0.07)), hombro=[(FRENTE, 8)])),
        (248, dict(muneca=L0 + Vector((0.07, 0.0, 0.08)), hombro=[(FRENTE, 10)])),
        (254, dict(muneca=L0 + Vector((0.0, -0.03, -0.02)), hombro=[(FRENTE, -3)])),
        (262, dict(muneca=L0 + Vector((0.0, 0.015, 0.005)))),
        (272, "reposo"), (L, "reposo")]
    a.brazo_fk("L", claves_l)
    plana_L = ("suelta", {"index": -6, "middle": -6, "ring": -4, "thumb": -22})
    dedos_l = [(0, "suelta"), (24, ("abierta", {"index": 4, "middle": 4, "ring": 4})), (36, "abierta"), (46, "suelta"), (58, plana_L)]
    f = float(S0)
    while f <= S1 + 1e-6:
        e = _suave((f - S0) / 6) * _suave((S1 - f) / 6)
        th = 2 * math.pi * (f - S0) / PER
        dedos_l.append((round(f, 2), ("suelta", {"index": -6 + 7 * math.sin(th - 1.2) * e, "middle": -6 + 7 * math.sin(th - 1.5) * e,
                                                 "ring": -4 + 7 * math.sin(th - 1.8) * e, "thumb": -22})))
        f += PER / 6
    dedos_l += [(118, plana_L), (127, "suelta"), (182, "garra"), (190, "suelta"), (244, "abierta"), (256, "suelta"), (L, "suelta")]
    a.mano("L", dedos_l)

    # ---- la esfera: baja flotando del cielo meciéndose, cae en la mano, la avienta y la
    # cacha, luego vuela en arco a la boca abierta y se encoge al entrar
    off = a.esfera_off
    cielo = alto + Vector((0.06, -0.08, 1.1))
    sale = 8

    def cae(f, ev):
        p1 = (a.ev_en(ap - 1)["hand.R_027"] @ off).to_translation()
        t = (f - sale) / (ap - 1 - sale)
        e = 0.35 * _suave(t) + 0.65 * t * t
        meneo = Vector((0.05 * math.sin(2 * math.pi * 1.5 * t), 0.02 * math.cos(2 * math.pi * t), 0)) * (1 - t)
        return Matrix.Translation(cielo.lerp(p1, e) + meneo)
    a.pegar("esfera", 0, sale - 1, "hand.R_027", off)
    a.seguir("esfera", sale, ap - 2, cae)
    a.pegar("esfera", ap - 1, j0, "hand.R_027", off)

    def juega(f, ev):
        p0 = (a.ev_en(j0)["hand.R_027"] @ off).to_translation()
        p1 = (a.ev_en(j1)["hand.R_027"] @ off).to_translation()
        t = (f - j0) / (j1 - j0)
        return Matrix.Translation(p0.lerp(p1, t) + Vector((0, 0, 0.42 * 4 * t * (1 - t))))
    a.seguir("esfera", j0 + 1, j1 - 1, juega)
    a.pegar("esfera", j1, lanza, "hand.R_027", off)
    entra_boca = muerde - 3
    boca_dentro = BOCA + Vector((0, 0.04, 0))

    def vuelo(f, ev):
        p0 = (a.ev_en(lanza)["hand.R_027"] @ off).to_translation()
        p1 = en_cabeza(a.arm, boca_dentro)(a.ev_en(entra_boca))
        t = min(1.0, (f - lanza) / (entra_boca - lanza))
        p = p0.lerp(p1, t) + Vector((0, 0, 0.16 * 4 * t * (1 - t)))
        if f > entra_boca:
            p = en_cabeza(a.arm, boca_dentro)(ev)
        return Matrix.Translation(p)
    a.seguir("esfera", lanza + 1, muerde + 2, vuelo)
    a.esc("esfera", [(0, 0.0, "CONSTANT"), (sale, 0.0, "LINEAR"), (sale + 4, 1.3, "SINE", "EASE_OUT"), (sale + 8, 0.9), (sale + 12, 1.0),
                     (ap - 1, 1.0), (ap + 1, 1.18), (ap + 5, 0.95), (ap + 9, 1.0), (j1, 1.0), (j1 + 2, 1.14), (j1 + 6, 1.0),
                     (entra_boca, 1.0), (entra_boca + 2, 0.55), (muerde, 0.0, "CONSTANT"), (L, 0.0, "CONSTANT")])


def accion_saludo(a, sup):
    L = 80
    piernas(a)
    a.loc("hips_01", [(0, (0, 0, 0)), (8, (0.01, 0, -0.014)), (18, (0.016, 0, 0.006), "BACK", "EASE_OUT", 1.6), (58, (0.012, 0, 0.0)), (L, (0, 0, 0))])
    a.rot("chest_03", [(0, I), (8, [(IZQ, 3)]), (18, [(IZQ, -5), (FRENTE, 4), (ARRIBA, -5)], "BACK", "EASE_OUT", 1.5), (58, [(IZQ, -3), (FRENTE, 3), (ARRIBA, -4)]), (L, I)])
    a.rot("head_05", [(0, I), (8, [(IZQ, 4)]), (18, [(IZQ, -6), (FRENTE, 8)], "BACK", "EASE_OUT", 1.6), (32, [(IZQ, -4), (FRENTE, 4)]), (44, [(IZQ, -6), (FRENTE, 8)]),
                      (58, [(IZQ, -4), (FRENTE, 4)]), (L, I)])
    # el saludo sale de la muñeca: el antebrazo queda casi derecho hacia arriba y se
    # mece poquito desde el codo; la mano se abanica de lado sobre la muñeca, en el
    # plano de la palma, siguiéndolo con retraso (latigazo), y los dedos van sueltos
    # y llegan todavía después
    rep = a.reposo_mano["R"]
    ante = Vector((0.1, -0.15, 0.98)).normalized()
    alto = Vector((-0.83, -0.32, 1.77))
    qw = mano_q(ante, (0.0, -1.0, 0.15))
    T, F0, F1 = 13.0, 20, 56

    def env(f):
        return _suave((f - F0 + 2) / 6) * _suave((F1 + 2 - f) / 6)

    def fase(f, atraso=0.0):
        return math.sin(2 * math.pi * (f - F0 - atraso) / T)
    claves = [reposo(a, "R", 0), (7, rep + Vector((0, 0.02, -0.04)), 0, None, True),
              (14, alto + Vector((0.02, -0.02, 0.06)), None, q(FRENTE, 10) @ qw, False), (17, alto, None, q(FRENTE, -4) @ qw, False)]
    for f in range(F0 - 2, F1 + 3):
        e = env(f)
        ph = fase(f, -2.5)
        claves.append((f, alto + Vector((0.055 * ph * e, 0, -0.018 * ph * ph * e)), None, q(FRENTE, -30 * fase(f) * e) @ qw, False))
    claves += [(F1 + 6, alto + Vector((0.01, 0, -0.01)), None, q(FRENTE, 6) @ qw, False),
               (F1 + 12, rep + Vector((-0.08, -0.12, 0.3)), None, None, False), reposo(a, "R", 74), reposo(a, "R", L)]
    a.brazo("R", claves)
    dedos = [(0, "suelta"), (10, "abierta")]
    for f in range(F0 - 2, F1 + 3, 2):
        flojo = 9 * fase(f, 3.5) * env(f)
        dedos.append((f, ("abierta", {"index": 4 + flojo, "middle": 5 + flojo, "ring": 6 + flojo}), "LINEAR"))
    dedos += [(F1 + 6, "abierta"), (L - 4, "suelta"), (L, "suelta")]
    a.mano("R", dedos)
    a.rot("upper_arm.L_09", [(0, I), (18, [(FRENTE, 4)]), (30, [(FRENTE, 2)]), (58, [(FRENTE, 3)]), (L, I)])
    quijada(a, [(0, 0), (12, 0), (20, 9), (54, 7), (66, 0), (L, 0)])


def accion_risa(a, sup):
    """Se ríe a carcajadas: se agarra la panza con la izquierda y señala con la derecha.
    Cada "¡ja!" es un rebote con squash & stretch; el brazo que señala da piquetes al ritmo
    con la muñeca suelta, y la mano de la panza rebota con ella. Brazos en FK (brazo_fk):
    los codos por fuera y sin torcer la palma."""
    L = 96
    piernas(a)
    alt = lambda f: (f // 6) % 2 == 1
    ja = list(range(24, 72, 6))
    BK = ("BACK", "EASE_OUT")
    a.loc("hips_01", [(0, (0, 0, 0)), (8, (0, -0.012, -0.012)), (18, (0, 0.03, 0.008), *BK, 1.5)] +
          [(f, (0, 0.03, 0.008 if alt(f) else -0.006), "SINE") for f in ja] + [(80, (0, 0.015, -0.004)), (L, (0, 0, 0))])
    a.rot("chest_03", [(0, I), (8, [(IZQ, 6)]), (18, [(IZQ, -8)], *BK, 1.4)] +
          [(f, [(IZQ, -7 + (3 if alt(f) else -2))], "SINE") for f in ja] + [(80, [(IZQ, -3)]), (L, I)])
    a.rot("spine_02", [(0, I), (8, [(IZQ, 3)]), (18, [(IZQ, -3)]), (70, [(IZQ, -3)]), (L, I)])
    a.rot("neck_04", [(0, I), (8, [(IZQ, 6)]), (18, [(IZQ, -5)]), (70, [(IZQ, -4)]), (84, I), (L, I)])
    a.rot("head_05", [(0, I), (8, [(IZQ, 10)]), (18, [(IZQ, -10), (FRENTE, -5)], *BK, 1.6)] +
          [(f, [(IZQ, -9 + (4 if alt(f) else -3)), (FRENTE, -5)], "SINE") for f in ja] + [(84, [(IZQ, 3)]), (L, I)])
    aplasta(a, [(0, 1.0), (8, 0.965), (18, 1.04, *BK, 1.4)] + [(f, 1.025 if alt(f) else 0.975, "SINE") for f in ja] +
            [(80, 1.0), (L, 1.0)])
    quijada(a, [(0, 0), (8, 6), (18, 26)] + [(f, 24 if alt(f) else 13, "SINE") for f in ja] + [(80, 8), (88, 0), (L, 0)])
    rapido = (-0.5, 0.0, 0.8, 1.6)
    # ---- la izquierda se agarra la panza (abajo, de su lado) y rebota con cada carcajada
    L0 = a.reposo_mano["L"]
    mL, nL, dL, normL, _, _ = _apoyo(sup, 0.16, 0.96, (-0.8, 0, -0.55), afuera=0.2)

    def panzaL(dz=0.0, afuera=0.0, **k):
        return dict(muneca=mL + normL * afuera + Vector((0, 0, dz)), palma=nL, dedos=dL, contacto=True, ref="spine_02",
                    prona_rango=(-75.0, 0.0), **k)
    a.brazo_fk("L", [(0, "reposo"), (6, dict(muneca=L0 + Vector((0.02, 0.03, -0.01)), flex=8, hombro=[(FRENTE, 4)])),
                     (11, dict(muneca=Vector((0.72, -0.56, 0.96)), hombro=[(FRENTE, 6)])), (16, panzaL(0.0, 0.04, hombro=[(FRENTE, 6)])),
                     (19, panzaL(hombro=[(FRENTE, 4)]))] +
               [(f, panzaL(0.016 if alt(f) else -0.012, hombro=[(FRENTE, 6 if alt(f) else 1)], lag=rapido)) for f in ja] +
               [(76, panzaL()), (81, dict(muneca=L0 + Vector((0.03, -0.08, 0.08)))), (87, dict(muneca=L0 + Vector((-0.01, 0.03, -0.01)))),
                (92, "reposo"), (L, "reposo")])
    a.mano("L", [(0, "suelta"), (14, "abierta"), (80, "abierta"), (L, "suelta")])
    # ---- la derecha señala al frente, un poco hacia su lado (si apunta hacia adentro, el codo
    # se le mete al pecho): toma vuelo, pica y da piquetes con cada "¡ja!" con la muñeca suelta
    R0 = a.reposo_mano["R"]
    apunta = Vector((-0.56, -0.86, 1.34))

    def senala(df=(0, 0, 0), **k):
        return dict(muneca=apunta + Vector(df), dedos=(0.08, -1.0, 0.04), **k)
    a.brazo_fk("R", [(0, "reposo"), (6, dict(muneca=R0 + Vector((0.0, 0.04, -0.02)), flex=10, hombro=[(FRENTE, -4)])),
                     (12, senala((0.03, 0.12, 0.06), flex=18, hombro=[(FRENTE, -6)])),
                     (17, senala(flex=-6, hombro=[(FRENTE, -6)], interp="BACK", easing="EASE_OUT", back=1.4, lag=rapido))] +
               [(f, senala((0.0, 0.05, 0.03) if alt(f) else (0.0, -0.03, -0.01), flex=10 if alt(f) else -8,
                           hombro=[(FRENTE, -6 if alt(f) else -1)], lag=rapido)) for f in ja] +
               [(78, senala(hombro=[(FRENTE, -2)])), (84, dict(muneca=R0 + Vector((0.03, -0.12, 0.10)))),
                (89, dict(muneca=R0 + Vector((-0.01, 0.03, -0.01)))), (93, "reposo"), (L, "reposo")])
    a.mano("R", [(0, "suelta"), (12, ("senala", {"index": 10})), (16, "senala"), (80, "senala"), (L, "suelta")])


def accion_impresionado(a, sup):
    """¡Eso!: se sorprende, sube el puño y lo jala dos veces, rebotando."""
    L = 78
    piernas(a)
    a.loc("hips_01", [(0, (0, 0, 0)), (8, (0, 0.012, 0.012)), (14, (0, 0, 0.004)), (20, (0, 0, -0.022), "BACK", "EASE_OUT", 1.6), (26, (0, 0, -0.004)),
                      (32, (0, 0, -0.024), "BACK", "EASE_OUT", 1.6), (42, (0, 0, -0.006)), (60, (0, 0, -0.004)), (L, (0, 0, 0))])
    a.rot("chest_03", [(0, I), (8, [(IZQ, -6)], "BACK", "EASE_OUT", 1.6), (14, [(IZQ, -4), (ARRIBA, -6)]), (20, [(IZQ, 5), (ARRIBA, -8)], "BACK", "EASE_OUT", 1.5),
                       (26, [(IZQ, -1), (ARRIBA, -7)]), (32, [(IZQ, 6), (ARRIBA, -8)], "BACK", "EASE_OUT", 1.5), (44, [(IZQ, 1), (ARRIBA, -5)]), (60, [(ARRIBA, -4)]), (L, I)])
    a.rot("head_05", [(0, I), (8, [(IZQ, -9)], "BACK", "EASE_OUT", 1.6), (14, [(IZQ, -5)]), (20, [(IZQ, 8)], "BACK", "EASE_OUT", 1.5), (26, [(IZQ, -2)]),
                      (32, [(IZQ, 8)], "BACK", "EASE_OUT", 1.5), (44, [(IZQ, -3), (FRENTE, 5)]), (60, [(FRENTE, 6)]), (L, I)])
    rep = a.reposo_mano["R"]
    arriba_p = Vector((-0.6, -0.5, 1.72))
    abajo_p = Vector((-0.5, -0.6, 1.24))
    a.brazo("R", [reposo(a, "R", 0), (6, rep + Vector((0, 0, -0.03)), 0, None, True), (12, arriba_p, None, None, True),
                  (16, arriba_p + Vector((0, 0, 0.03)), None, None, False), (20, abajo_p, None, None, True),
                  (25, arriba_p + Vector((0, 0, -0.1)), None, None, False), (31, abajo_p, None, None, True),
                  (44, abajo_p + Vector((0, 0, 0.02)), None, None, False), (56, abajo_p + Vector((0, 0, 0.03)), None, None, True),
                  reposo(a, "R", 67), reposo(a, "R", L)])
    a.mano("R", [(0, "suelta"), (10, "puno", "BACK", "EASE_OUT", 1.6), (60, "puno"), (L, "suelta")])
    a.mano("L", [(0, "suelta"), (20, "puno"), (60, "puno"), (L, "suelta")])
    a.rot("lower_arm.L_010", [(0, I), (20, [(IZQ, -18)]), (32, [(IZQ, -22)]), (60, [(IZQ, -14)]), (L, I)])
    quijada(a, [(0, 0), (6, 8), (14, 4), (20, 14), (26, 6), (32, 16), (44, 6), (60, 3), (L, 0)])


def accion_hablar(a, sup):
    """Gesticula mientras habla, sin repetir el mismo trazo: la derecha lleva el ritmo
    (golpes cortos hacia abajo en los acentos, la palma que voltea al explicar), la
    izquierda acompaña a destiempo y al final las dos se abren encogiendo los hombros.
    Rubber hose: cada acento rebota en la cadera con squash, la cabeza asiente con pasón y
    la mano llega después del codo. Brazos en FK con los codos por fuera y la palma sin
    torcer. La quijada la mueve el sitio con las letras."""
    L = 120
    piernas(a)
    BK = ("BACK", "EASE_OUT")
    rapido = (-0.5, 0.0, 0.8, 1.6)
    a.loc("hips_01", [(0, (0, 0, 0)), (6, (0, 0.004, -0.006)), (12, (-0.01, 0, 0.004)), (16, (-0.012, 0, -0.014), *BK, 1.3), (21, (-0.01, 0, 0.002)),
                      (28, (-0.004, 0, -0.004)), (33, (0.004, 0, -0.014), *BK, 1.3), (38, (0.01, 0, 0.002)), (48, (0.012, 0, -0.002)),
                      (54, (0.012, 0, -0.014), *BK, 1.3), (60, (0.01, 0, 0.0)), (71, (-0.006, 0, -0.004)), (76, (-0.01, 0, -0.014), *BK, 1.3),
                      (82, (-0.008, 0, 0.002)), (92, (0, 0, -0.012)), (101, (0, 0, 0.012), *BK, 1.6), (108, (0, 0, -0.006)), (114, (0, 0, 0.0)), (L, (0, 0, 0))])
    aplasta(a, [(0, 1.0), (12, 1.015), (16, 0.975, *BK, 1.3), (21, 1.01), (28, 1.0), (33, 0.975, *BK, 1.3), (38, 1.01), (48, 1.0),
                (54, 0.978, *BK, 1.3), (60, 1.008), (71, 1.0), (76, 0.975, *BK, 1.3), (82, 1.01), (92, 0.985), (101, 1.035, *BK, 1.5),
                (108, 0.99), (114, 1.0), (L, 1.0)])
    a.rot("chest_03", [(0, I), (12, [(ARRIBA, -5), (IZQ, 1)]), (16, [(ARRIBA, -5), (IZQ, 5)], *BK, 1.3), (22, [(ARRIBA, -4), (IZQ, 1)]),
                       (30, [(ARRIBA, -2)]), (33, [(ARRIBA, -1), (IZQ, 4)], *BK, 1.3), (40, [(ARRIBA, 4), (IZQ, 1)]), (54, [(ARRIBA, 5), (IZQ, 4)], *BK, 1.3),
                       (60, [(ARRIBA, 5)]), (71, [(ARRIBA, -4), (IZQ, 1)]), (76, [(ARRIBA, -4), (IZQ, 5)], *BK, 1.3), (82, [(ARRIBA, -3)]),
                       (92, [(IZQ, 3)]), (101, [(IZQ, -5)], *BK, 1.5), (110, [(IZQ, 1)]), (L, I)])
    a.rot("spine_02", [(0, I), (16, [(IZQ, 2)]), (36, [(IZQ, 2)]), (54, [(IZQ, 2)]), (76, [(IZQ, 2)]), (101, [(IZQ, -2)]), (L, I)])
    a.rot("neck_04", [(0, I), (17, [(IZQ, 3)]), (24, [(IZQ, -1)]), (34, [(IZQ, 3), (ARRIBA, 2)]), (44, [(ARRIBA, 2)]), (55, [(IZQ, 3), (ARRIBA, 3)]),
                      (66, [(ARRIBA, 1)]), (77, [(IZQ, 3)]), (86, [(IZQ, -1)]), (102, [(IZQ, -4)], *BK, 1.4), (112, I), (L, I)])
    a.rot("head_05", [(0, I), (10, [(IZQ, -3), (ARRIBA, -4)]), (16, [(IZQ, 7), (ARRIBA, -5)], *BK, 1.5), (24, [(IZQ, 0), (ARRIBA, -3), (FRENTE, 3)]),
                      (33, [(IZQ, 7), (ARRIBA, -4)], *BK, 1.5), (44, [(IZQ, -2), (ARRIBA, 4), (FRENTE, -3)]), (54, [(IZQ, 6), (ARRIBA, 5)], *BK, 1.4),
                      (62, [(IZQ, 1), (ARRIBA, 5), (FRENTE, 2)]), (76, [(IZQ, 8), (ARRIBA, -3)], *BK, 1.5), (86, [(IZQ, -2), (FRENTE, 4)]),
                      (92, [(IZQ, 5)]), (101, [(IZQ, -7), (FRENTE, -6)], *BK, 1.5), (112, [(IZQ, 1)]), (L, I)])
    quijada(a, [(0, 0), (L, 0)])
    R0, L0 = a.reposo_mano["R"], a.reposo_mano["L"]
    # la palma arriba o abierta al frente pide supinar el antebrazo: siempre hacia el mismo
    # lado (para la derecha positivo, para la izquierda negativo), nunca da la vuelta
    pR, pL = (-25.0, 85.0), (-85.0, 25.0)
    arribaR, fueraR = (0.1, 0.1, 1.0), (-0.5, -0.45, 0.75)
    arribaL, fueraL = (-0.1, 0.1, 1.0), (0.5, -0.45, 0.75)
    A, B_, C = Vector((-0.56, -0.80, 1.18)), Vector((-0.70, -0.66, 1.30)), Vector((-0.74, -0.44, 1.02))
    D, E = Vector((-0.56, -0.84, 1.26)), Vector((-0.62, -0.78, 1.24))

    def r(p, df=(0, 0, 0), palma=None, **k):
        d = dict(muneca=p + Vector(df), **k)
        if palma is not None:
            d.update(palma=palma, prona_rango=pR)
        return d
    a.brazo_fk("R", [(0, "reposo"), (6, r(R0, (0, -0.03, 0.04), flex=-8)), (12, r(A, palma=arribaR)),
                     (16, r(A, (0, 0, -0.05), palma=arribaR, flex=10, lag=rapido)), (21, r(A, (-0.02, -0.02, 0.03), palma=fueraR)),
                     (28, r(B_, palma=fueraR)), (33, r(B_, (0, 0, -0.05), palma=fueraR, flex=8, lag=rapido)), (40, r(B_, (-0.03, 0.02, 0), palma=fueraR)),
                     (50, r(C)), (62, r(C, (0.01, 0, 0.01))), (71, r(D, flex=-6)), (76, r(D, (0, 0, -0.05), flex=12, lag=rapido)),
                     (80, r(D, (0, 0.01, 0.01))), (87, r(E, palma=arribaR)), (92, r(E, (-0.03, 0, -0.035), palma=arribaR)),
                     (101, r(E, (-0.10, 0.02, 0.06), palma=fueraR, hombro=[(FRENTE, -8)], interp="BACK", easing="EASE_OUT", back=1.5)),
                     (106, r(E, (-0.08, 0.02, 0.02), palma=fueraR, hombro=[(FRENTE, -2)])), (112, "reposo"), (L, "reposo")])
    F, G_, H = Vector((0.60, -0.74, 1.14)), Vector((0.72, -0.62, 1.28)), Vector((0.62, -0.78, 1.24))

    def l(p, df=(0, 0, 0), palma=None, **k):
        d = dict(muneca=p + Vector(df), **k)
        if palma is not None:
            d.update(palma=palma, prona_rango=pL)
        return d
    a.brazo_fk("L", [(0, "reposo"), (18, "reposo"), (24, l(L0, (0, -0.03, 0.04), flex=-8)), (30, l(F, palma=arribaL)),
                     (36, l(F, (0, 0, -0.045), palma=arribaL, flex=8, lag=rapido)), (44, l(F, (0.03, -0.01, 0.03), palma=fueraL)),
                     (54, l(G_, palma=fueraL)), (60, l(G_, (0, 0, -0.04), palma=fueraL, flex=8, lag=rapido)), (69, l(Vector((0.74, -0.46, 1.02)))),
                     (80, l(L0, (0.02, -0.04, 0.05))), (87, l(H, palma=arribaL)), (93, l(H, (0.03, 0, -0.03), palma=arribaL)),
                     (101, l(H, (0.10, 0.02, 0.06), palma=fueraL, hombro=[(FRENTE, 8)], interp="BACK", easing="EASE_OUT", back=1.5)),
                     (106, l(H, (0.08, 0.02, 0.02), palma=fueraL, hombro=[(FRENTE, 2)])), (113, "reposo"), (L, "reposo")])
    a.mano("R", [(0, "suelta"), (10, "abierta"), (16, ("abierta", {"index": 12, "middle": 10})), (22, "abierta"), (33, ("abierta", {"index": 10})),
                 (44, "abierta"), (52, "suelta"), (70, ("suelta", {"index": -8})), (76, ("suelta", {"index": 8})), (86, "abierta"), (101, "abierta"),
                 (112, "suelta"), (L, "suelta")])
    a.mano("L", [(0, "suelta"), (26, "abierta"), (36, ("abierta", {"middle": 10, "ring": 10})), (50, "abierta"), (66, "suelta"),
                 (86, "abierta"), (101, "abierta"), (113, "suelta"), (L, "suelta")])


def accion_empujon(a, sup):
    """El empujón: se hace para atrás juntando fuerza y avienta los brazos rectos al
    frente, cada uno desde su hombro, con las palmas al frente. Va con el tiempo del
    empujón de ZoidianNPC (el golpe cae a los 0.13 s)."""
    L = 26
    piernas(a)
    a.loc("hips_01", [(0, (0, 0, 0)), (3, (0, 0.03, -0.012)), (6, (0, -0.05, -0.02), "BACK", "EASE_OUT", 1.6), (12, (0, -0.03, -0.012)), (L, (0, 0, 0))])
    a.rot("chest_03", [(0, I), (3, [(IZQ, -6)]), (6, [(IZQ, 10)], "BACK", "EASE_OUT", 1.5), (12, [(IZQ, 7)]), (L, I)])
    a.rot("spine_02", [(0, I), (3, [(IZQ, -3)]), (6, [(IZQ, 4)]), (12, [(IZQ, 3)]), (L, I)])
    a.rot("head_05", [(0, I), (3, [(IZQ, -5)]), (6, [(IZQ, 7)], "BACK", "EASE_OUT", 1.5), (12, [(IZQ, 4)]), (L, I)])
    palma = mano_q((0.0, -0.15, 1.0), (0.0, -1.0, 0.0))
    for lado, s_ in (("L", 1), ("R", -1)):
        a.brazo(lado, [reposo(a, lado, 0), (3, Vector((0.6 * s_, -0.3, 1.2)), None, None, True),
                       (6, Vector((0.5 * s_, -1.2, 1.45)), None, palma, True), (11, Vector((0.5 * s_, -1.18, 1.43)), None, palma, True),
                       (17, Vector((0.62 * s_, -0.7, 1.15)), None, None, False), reposo(a, lado, L)])
        a.mano(lado, [(0, "suelta"), (3, ("suelta", {"index": 20, "middle": 20, "ring": 20})), (6, "abierta", "BACK", "EASE_OUT", 1.6),
                      (12, "abierta"), (L, "suelta")])
    quijada(a, [(0, 0), (3, -3), (6, 12), (12, 8), (L, 0)])


def _gira(eje, grados):
    return Quaternion(Vector(eje).normalized(), math.radians(grados))


def accion_trato(a, sup):
    """Propone el trato: se frota las manos, maquinando, y luego se inclina y ofrece la
    palma hacia arriba, "¿qué dices?", con dos empujoncitos de "¿eh? ¿eh?". Antes
    extendía la mano para cerrarlo de mano, pero nadie se la daba (Skulley no tiene
    con qué, y M.A.D.R.E., a quien también le hace el trato, no tiene manos). Las manos
    se frotan solas (cada una se mueve y gira poquito sobre la palma, a destiempo de la
    otra) y los dedos van sueltos detrás. Brazos en FK (brazo_fk): para juntar las manos
    los codos se abren a los lados (metidos al pecho se veía deforme)."""
    L = 84
    piernas(a)
    BK = ("BACK", "EASE_OUT")
    a.loc("hips_01", [(0, (0, 0, 0)), (8, (0, 0.01, -0.012)), (40, (0, 0.01, -0.014)), (45, (0, 0.016, -0.018)),
                      (51, (0, -0.014, 0.0), *BK, 1.4), (60, (0, -0.016, -0.008)), (64, (0, -0.014, -0.002)), (68, (0, -0.016, -0.008)),
                      (74, (0, -0.008, -0.002)), (L, (0, 0, 0))])
    # se echa tantito atrás y se inclina hacia quien le habla; cada "¿eh?" es un empujoncito
    # del pecho y la cabeza ladeada
    a.rot("chest_03", [(0, I), (8, [(IZQ, 6), (ARRIBA, 3)]), (40, [(IZQ, 7), (ARRIBA, 2)]), (45, [(IZQ, -2), (ARRIBA, 4)]),
                       (51, [(IZQ, 6), (ARRIBA, -6)], *BK, 1.4), (60, [(IZQ, 8), (ARRIBA, -6)]), (64, [(IZQ, 5), (ARRIBA, -5)]),
                       (68, [(IZQ, 8), (ARRIBA, -6)]), (74, [(IZQ, 3), (ARRIBA, -4)]), (L, I)])
    a.rot("neck_04", [(0, I), (9, [(IZQ, 3)]), (41, [(IZQ, 3)]), (46, [(IZQ, -2)]), (52, [(IZQ, 3)], *BK, 1.4), (61, [(IZQ, 4)]),
                      (65, [(IZQ, 2)]), (69, [(IZQ, 4)]), (75, [(IZQ, 1)]), (L, I)])
    a.rot("head_05", [(0, I), (8, [(IZQ, 6), (FRENTE, 7)]), (24, [(IZQ, 5), (FRENTE, 9)]), (40, [(IZQ, 6), (FRENTE, 7)]),
                      (45, [(IZQ, -5), (FRENTE, 2)]), (51, [(IZQ, 2), (FRENTE, -8)], *BK, 1.5), (60, [(IZQ, 5), (FRENTE, -12)]),
                      (64, [(IZQ, 1), (FRENTE, -8)]), (68, [(IZQ, 5), (FRENTE, -12)], *BK, 1.3), (74, [(IZQ, 0), (FRENTE, -4)]), (L, I)])
    aplasta(a, [(0, 1.0), (8, 0.98), (40, 0.975), (45, 0.97), (51, 1.035, *BK, 1.4), (58, 1.0), (60, 0.985), (64, 1.005),
                (68, 0.985), (72, 1.0), (L, 1.0)])
    # las manos juntas frente al pecho, palma con palma, los dedos al frente y arriba
    dL, dR = Vector((-0.25, -0.75, 0.6)), Vector((0.25, -0.75, 0.6))
    pL, pR = Vector((-1.0, 0.0, 0.0)), Vector((1.0, 0.0, 0.0))
    # arriba de la panza y adelante (más abajo los antebrazos se metían en ella), las manos en
    # V con las muñecas separadas; sus brazos son cortos para lo ancho del pecho: para
    # juntarlas sin meter los codos adelanta los hombros (protracción), como un cuerpo de verdad
    cL, cR = Vector((0.17, -0.82, 1.30)), Vector((-0.17, -0.82, 1.30))
    adelantaL, adelantaR = [(ARRIBA, -22), (FRENTE, 6)], [(ARRIBA, 22), (FRENTE, -6)]
    F0, F1, T = 12, 40, 9.0

    def env(f):
        return _suave((f - F0 + 2) / 5) * _suave((F1 + 2 - f) / 5)
    frota = (0.0, 0.0, 0.6, 1.2)
    clL = [(0, "reposo"), (8, dict(muneca=cL + Vector((0.02, 0.02, -0.02)), palma=pL, dedos=dL, hombro=adelantaL))]
    clR = [(0, "reposo"), (8, dict(muneca=cR + Vector((-0.02, 0.02, -0.02)), palma=pR, dedos=dR, hombro=adelantaR))]
    for f in range(F0 - 2, F1 + 3, 2):
        e = env(f)
        ph = 2 * math.pi * (f - F0) / T
        gL = _gira((-1, 0, 0), 9 * math.sin(ph - 0.9) * e)
        gR = _gira((1, 0, 0), 9 * math.sin(ph - 0.9) * e)
        clL.append((f, dict(muneca=cL + Vector((0, 0.035 * math.sin(ph), 0.014 * math.cos(ph))) * e, palma=gL @ pL, dedos=gL @ dL,
                            hombro=[(ARRIBA, -22), (FRENTE, 6 + 1.5 * math.sin(ph) * e)], lag=frota)))
        clR.append((f, dict(muneca=cR + Vector((0, -0.035 * math.sin(ph), -0.014 * math.cos(ph))) * e, palma=gR @ pR, dedos=gR @ dR,
                            hombro=[(ARRIBA, 22), (FRENTE, -6 + 1.5 * math.sin(ph) * e)], lag=frota)))
    # la derecha toma vuelo abajo y sale a ofrecer la palma hacia arriba, al frente y a su
    # lado ("¿qué dices?"); en cada "¿eh?" la palma sube tantito con la muñeca. La izquierda
    # baja con su columpio
    ofrece = Vector((-0.62, -0.84, 1.26))
    palma = dict(palma=(0.15, 0.1, 1.0), dedos=(0.2, -1.0, 0.1), prona_rango=(-25.0, 85.0))
    R0, L0 = a.reposo_mano["R"], a.reposo_mano["L"]
    clR += [(46, dict(muneca=ofrece + Vector((0.03, 0.10, -0.06)), flex=12)),
            (51, dict(muneca=ofrece + Vector((-0.01, -0.03, 0.025)), **palma)),
            (55, dict(muneca=ofrece, **palma)),
            (60, dict(muneca=ofrece + Vector((0, -0.025, 0.03)), flex=-10, **palma, lag=(-0.5, 0.0, 0.8, 1.6))),
            (64, dict(muneca=ofrece, flex=2, **palma)),
            (68, dict(muneca=ofrece + Vector((0, -0.025, 0.03)), flex=-10, **palma, lag=(-0.5, 0.0, 0.8, 1.6))),
            (72, dict(muneca=ofrece, **palma)), (78, dict(muneca=R0 + Vector((0.04, -0.12, 0.10)))), (L, "reposo")]
    clL += [(46, dict(muneca=L0 + Vector((-0.06, -0.06, 0.08)))), (52, dict(muneca=L0 + Vector((0.0, 0.03, -0.01)))),
            (58, dict(muneca=L0 + Vector((0.01, -0.01, 0.01)))), (64, "reposo"), (L, "reposo")]
    a.brazo_fk("L", clL)
    a.brazo_fk("R", clR)
    for lado in ("L", "R"):
        dd = [(0, "suelta"), (8, ("suelta", {"index": -4, "middle": -4, "ring": -2}))]
        for f in range(F0, F1 + 1, 2):
            e = env(f)
            fl = [7 * math.sin(2 * math.pi * (f - F0 - at) / T) * e for at in (2.5, 3.2, 3.9)]
            dd.append((f, ("suelta", {"index": -4 + fl[0], "middle": -4 + fl[1], "ring": -2 + fl[2]}), "LINEAR"))
        if lado == "R":
            dd += [(46, "suelta"), (51, "abierta"), (60, ("abierta", {"index": -4, "middle": -2})), (64, "abierta"),
                   (68, ("abierta", {"index": -4, "middle": -2})), (72, "abierta"), (80, "suelta"), (L, "suelta")]
        else:
            dd += [(52, "suelta"), (L, "suelta")]
        a.mano(lado, dd)
    quijada(a, [(0, 0), (10, 3), (40, 3), (48, 9), (56, 4), (L, 0)])


def accion_senalar(a, sup):
    """Señala allá (arriba a su derecha): se echa tantito para atrás, avienta el
    brazo con el índice, se pasa y se asienta, y da dos piquetes de énfasis. La
    cabeza la voltea el sitio hacia el portal que toque."""
    L = 66
    piernas(a)
    d = Vector((-0.62, -0.6, 0.3)).normalized()
    punta = Vector((-0.92, -0.66, 1.56))
    q_p = mano_q(d, (0.15, 0.1, -1.0))
    eje_flick = q_p @ Vector((1, 0, 0))
    rep = a.reposo_mano["R"]
    a.brazo("R", [reposo(a, "R", 0), (6, rep + Vector((0.04, 0.05, 0.02)), 0, None, True),
                  (12, punta + d * 0.06, None, _gira(eje_flick, -12) @ q_p, False), (17, punta - d * 0.015, None, _gira(eje_flick, 5) @ q_p, False),
                  (21, punta, None, q_p, True),
                  (25, punta + d * 0.045, None, _gira(eje_flick, -10) @ q_p, False), (29, punta, None, _gira(eje_flick, 4) @ q_p, False),
                  (33, punta + d * 0.045, None, _gira(eje_flick, -10) @ q_p, False), (37, punta, None, _gira(eje_flick, 4) @ q_p, False),
                  (41, punta, None, q_p, True), (48, punta + Vector((0, 0, -0.02)), None, q_p, True),
                  (56, rep + Vector((-0.06, -0.08, 0.1)), None, None, False), reposo(a, "R", 63), reposo(a, "R", L)])
    a.mano("R", [(0, "suelta"), (9, "senala", "BACK", "EASE_OUT", 1.5), (50, "senala"), (58, "suelta"), (L, "suelta")])
    a.loc("hips_01", [(0, (0, 0, 0)), (6, (0, 0.012, -0.006)), (14, (-0.01, -0.012, 0.006), "BACK", "EASE_OUT", 1.5), (48, (-0.008, -0.008, 0.002)), (L, (0, 0, 0))])
    a.rot("chest_03", [(0, I), (6, [(IZQ, -4), (ARRIBA, 4)]), (14, [(IZQ, 4), (ARRIBA, -10)], "BACK", "EASE_OUT", 1.5), (25, [(IZQ, 5), (ARRIBA, -10)]),
                       (33, [(IZQ, 5), (ARRIBA, -10)]), (48, [(IZQ, 3), (ARRIBA, -8)]), (L, I)])
    a.rot("head_05", [(0, I), (6, [(IZQ, -4)]), (14, [(IZQ, 3), (ARRIBA, -8)], "BACK", "EASE_OUT", 1.4), (25, [(IZQ, 5), (ARRIBA, -8)]),
                      (29, [(IZQ, 2), (ARRIBA, -8)]), (33, [(IZQ, 5), (ARRIBA, -8)]), (48, [(ARRIBA, -6)]), (L, I)])
    a.rot(BRAZO["R"][0], [(0, I), (14, [(FRENTE, -6)]), (48, [(FRENTE, -5)]), (58, I), (L, I)])
    quijada(a, [(0, 0), (12, 8), (20, 4), (25, 7), (29, 3), (33, 7), (37, 3), (48, 0), (L, 0)])


def accion_presumir(a, sup):
    """Presume: se agacha tomando vuelo, sale con el pecho inflado, presenta con la derecha
    en un barrido que se pasa y regresa (palma arriba, como quien enseña el premio) y se da
    dos palmadas en el pecho con la izquierda: "yo"; con cada una el pecho se infla más.
    Rubber hose; brazos en FK con los codos por fuera y la palma sin torcer."""
    L = 72
    piernas(a)
    BK = ("BACK", "EASE_OUT")
    rapido = (-0.5, 0.0, 0.8, 1.6)
    a.loc("hips_01", [(0, (0, 0, 0)), (6, (0, 0.01, -0.022)), (14, (0, 0.02, 0.016), *BK, 1.6), (22, (0, 0.016, 0.006)),
                      (28, (0, 0.016, -0.004)), (32, (0, 0.016, 0.006)), (36, (0, 0.016, -0.004)), (42, (0, 0.016, 0.009)),
                      (50, (0, 0.016, 0.008)), (58, (0, 0.004, -0.012)), (64, (0, 0, 0.003)), (L, (0, 0, 0))])
    aplasta(a, [(0, 1.0), (6, 0.962), (14, 1.05, *BK, 1.5), (22, 1.03), (28, 1.005), (32, 1.035), (36, 1.005), (42, 1.04),
                (50, 1.032), (58, 0.972), (64, 1.008), (L, 1.0)])
    a.rot("chest_03", [(0, I), (6, [(IZQ, 6), (ARRIBA, 4)]), (14, [(IZQ, -10), (ARRIBA, -6)], *BK, 1.5), (24, [(IZQ, -8), (ARRIBA, -5)]),
                       (28, [(IZQ, -5), (ARRIBA, -4)]), (32, [(IZQ, -9), (ARRIBA, -5)]), (36, [(IZQ, -5), (ARRIBA, -4)]),
                       (42, [(IZQ, -11), (ARRIBA, -5)]), (50, [(IZQ, -8), (ARRIBA, -4)]), (58, [(IZQ, 3)]), (64, [(IZQ, -1)]), (L, I)])
    a.rot("spine_02", [(0, I), (6, [(IZQ, 3)]), (14, [(IZQ, -4)], *BK, 1.5), (50, [(IZQ, -3)]), (58, [(IZQ, 1)]), (L, I)])
    a.rot("neck_04", [(0, I), (7, [(IZQ, 4)]), (15, [(IZQ, -6)], *BK, 1.5), (29, [(IZQ, -3)]), (33, [(IZQ, -5)]), (37, [(IZQ, -3)]),
                      (43, [(IZQ, -6)]), (50, [(IZQ, -5)]), (59, [(IZQ, 2)]), (L, I)])
    a.rot("head_05", [(0, I), (6, [(IZQ, 6)]), (14, [(IZQ, -11), (FRENTE, -4)], *BK, 1.5), (24, [(IZQ, -8), (FRENTE, -7)]),
                      (28, [(IZQ, -4), (FRENTE, -5)]), (32, [(IZQ, -9), (FRENTE, -6)]), (36, [(IZQ, -4), (FRENTE, -5)]),
                      (42, [(IZQ, -10), (FRENTE, -6)], *BK, 1.4), (50, [(IZQ, -8), (FRENTE, -5)]), (58, [(IZQ, 4)]), (64, [(IZQ, -2)]), (L, I)])
    quijada(a, [(0, 0), (14, 3), (50, 3), (58, 0), (L, 0)])
    R0, L0 = a.reposo_mano["R"], a.reposo_mano["L"]
    # la derecha: toma vuelo enfrente, abajo, y barre hacia su lado con la palma arriba
    presenta = Vector((-0.92, -0.55, 1.28))
    pres = dict(palma=(0.05, 0.1, 1.0), dedos=(-0.75, -0.55, 0.15), prona_rango=(-25.0, 85.0))
    claves_r = [(0, "reposo"), (6, dict(muneca=Vector((-0.66, -0.66, 1.0)), flex=12, hombro=[(FRENTE, 3)])),
                (11, dict(muneca=presenta + Vector((0.06, -0.12, -0.06)), flex=-10, **pres)),
                (15, dict(muneca=presenta + Vector((-0.04, -0.03, 0.05)), **pres, hombro=[(FRENTE, -6)], interp="BACK", easing="EASE_OUT", back=1.4)),
                (20, dict(muneca=presenta, **pres, hombro=[(FRENTE, -4)]))]
    for k, f in enumerate(range(24, 50, 4)):
        claves_r.append((f, dict(muneca=presenta + Vector((0, 0, 0.012 * math.sin(k * 1.6))), desvia=7 * math.sin(k * 1.6 - 0.8), **pres,
                                 hombro=[(FRENTE, -4)])))
    claves_r += [(50, dict(muneca=presenta, **pres)), (56, dict(muneca=R0 + Vector((-0.06, -0.08, 0.1)))),
                 (62, dict(muneca=R0 + Vector((0.0, 0.03, -0.01)))), (67, "reposo"), (L, "reposo")]
    a.brazo_fk("R", claves_r)
    a.mano("R", [(0, "suelta"), (12, ("abierta", {"index": 4, "middle": 6, "ring": 8})), (20, "abierta")] +
           [(f, ("abierta", {"index": 5 * math.sin(k * 1.6 - 2.0), "middle": 5 * math.sin(k * 1.6 - 2.4), "ring": 5 * math.sin(k * 1.6 - 2.8)}), "LINEAR")
            for k, f in enumerate(range(24, 50, 4))] + [(54, "abierta"), (62, "suelta"), (L, "suelta")])
    # la izquierda: dos palmadas en el pecho (plana, los dedos hacia su derecha y arriba)
    mP, nP, dP, normP, _, _ = _apoyo(sup, 0.17, 1.30, (-0.9, 0, 0.3), afuera=0.24)

    def pecho(afuera=0.0, **k):
        return dict(muneca=mP + normP * afuera, palma=nP, dedos=dP, contacto=True, prona_rango=(-75.0, 0.0), **k)
    a.brazo_fk("L", [(0, "reposo"), (14, dict(muneca=L0 + Vector((0.02, -0.02, 0.03)))), (20, pecho(0.12)), (24, pecho(0.08)),
                     (28, pecho(lag=rapido)), (32, pecho(0.08, lag=rapido)), (36, pecho(lag=rapido)), (42, pecho(0.11)),
                     (50, dict(muneca=L0 + Vector((0.04, -0.06, 0.08)))), (56, dict(muneca=L0 + Vector((0, 0.03, -0.01)))), (61, "reposo"), (L, "reposo")])
    plana = ("suelta", {"index": -6, "middle": -6, "ring": -4, "thumb": -18})
    a.mano("L", [(0, "suelta"), (18, plana), (42, plana), (50, "suelta"), (L, "suelta")])


def accion_encogerse(a, sup):
    """Se encoge de hombros, "ni modo": los hombros saltan con pasón y el torso se aplasta,
    las palmas se abren hacia arriba a los lados, la cabeza se ladea y tiembla tantito
    sosteniéndolo; al soltarlo todo cae con su columpio y se estira de regreso.
    Rubber hose; brazos en FK con los codos por fuera y la palma sin torcer."""
    L = 54
    piernas(a)
    BK = ("BACK", "EASE_OUT")
    a.loc("hips_01", [(0, (0, 0, 0)), (4, (0, 0, -0.016)), (10, (0, 0.006, 0.014), *BK, 1.6), (18, (0, 0.006, 0.006)), (24, (0, 0.006, 0.012)),
                      (30, (0, 0.006, 0.008)), (37, (0, 0, -0.018), *BK, 1.3), (43, (0, 0, 0.004)), (48, (0, 0, -0.003)), (L, (0, 0, 0))])
    aplasta(a, [(0, 1.0), (4, 1.015), (10, 0.955, *BK, 1.5), (18, 0.968), (24, 0.955), (30, 0.962), (37, 1.03, *BK, 1.4), (44, 0.99), (50, 1.0), (L, 1.0)])
    a.rot("chest_03", [(0, I), (4, [(IZQ, 2)]), (10, [(IZQ, -4)], *BK, 1.5), (30, [(IZQ, -3)]), (38, [(IZQ, 3)]), (46, [(IZQ, -1)]), (L, I)])
    a.rot("neck_04", [(0, I), (11, [(IZQ, 4)], *BK, 1.4), (30, [(IZQ, 3)]), (39, [(IZQ, -2)]), (L, I)])
    a.rot("head_05", [(0, I), (10, [(IZQ, -3), (FRENTE, 11)], *BK, 1.5), (18, [(IZQ, -2), (FRENTE, 8)]), (24, [(IZQ, -3), (FRENTE, 11)]),
                      (30, [(IZQ, -3), (FRENTE, 10)]), (40, [(IZQ, 3), (FRENTE, -3)], *BK, 1.4), (47, [(IZQ, -1), (FRENTE, 1)]), (L, I)])
    quijada(a, [(0, 0), (10, 5), (30, 4), (40, 0), (L, 0)])
    for lado, s_ in (("L", 1), ("R", -1)):
        rep = a.reposo_mano[lado]
        w = Vector((0.80 * s_, -0.60, 1.0))
        ab = dict(palma=(0.2 * s_, 0.0, 1.0), dedos=(0.35 * s_, -0.92, 0.12), prona_rango=(-25.0, 85.0) if s_ < 0 else (-85.0, 25.0))
        a.brazo_fk(lado, [(0, "reposo"), (4, dict(muneca=rep + Vector((0, 0.03, -0.01)), hombro=[(FRENTE, -2 * s_)])),
                          (10, dict(muneca=w + Vector((0.02 * s_, -0.02, 0.04)), **ab, hombro=[(FRENTE, 13 * s_)], interp="BACK", easing="EASE_OUT", back=1.6)),
                          (14, dict(muneca=w, **ab, hombro=[(FRENTE, 12 * s_)])), (20, dict(muneca=w + Vector((0, 0, 0.015)), **ab, hombro=[(FRENTE, 13 * s_)])),
                          (24, dict(muneca=w + Vector((0, 0, -0.005)), **ab, hombro=[(FRENTE, 11 * s_)])), (30, dict(muneca=w, **ab, hombro=[(FRENTE, 12 * s_)])),
                          (37, dict(muneca=rep + Vector((0.02 * s_, -0.05, 0.04)), hombro=[(FRENTE, -3 * s_)], interp="BACK", easing="EASE_OUT", back=1.3)),
                          (43, dict(muneca=rep + Vector((0, 0.025, -0.01)))), (49, "reposo"), (L, "reposo")])
        a.mano(lado, [(0, "suelta"), (9, ("abierta", {"index": 6, "middle": 8, "ring": 10})), (13, "abierta"), (30, "abierta"),
                      (36, ("suelta", {"index": -6, "middle": -4, "ring": -2})), (42, ("suelta", {"index": 8, "middle": 10, "ring": 12})), (L, "suelta")])


def accion_celebrar(a, sup):
    """Trato hecho: se agacha, brinca con los puños arriba en V y los jala dos
    veces, riéndose."""
    L = 54
    piernas(a)
    a.loc("hips_01", [(0, (0, 0, 0)), (5, (0, 0.01, -0.035)), (11, (0, -0.005, 0.06), "SINE", "EASE_OUT"), (16, (0, 0, -0.03)), (20, (0, 0, 0.0)),
                      (24, (0, 0, -0.018), "BACK", "EASE_OUT", 1.6), (30, (0, 0, -0.004)), (34, (0, 0, -0.02), "BACK", "EASE_OUT", 1.6), (44, (0, 0, 0)), (L, (0, 0, 0))])
    a.rot("chest_03", [(0, I), (5, [(IZQ, 7)]), (11, [(IZQ, -9)], "BACK", "EASE_OUT", 1.4), (16, [(IZQ, -2)]), (24, [(IZQ, 5)]), (30, [(IZQ, -4)]), (34, [(IZQ, 5)]),
                       (44, I), (L, I)])
    a.rot("head_05", [(0, I), (5, [(IZQ, 6)]), (11, [(IZQ, -13)], "BACK", "EASE_OUT", 1.5), (18, [(IZQ, -9)]), (24, [(IZQ, 4)]), (30, [(IZQ, -6)]), (34, [(IZQ, 5)]),
                      (44, [(IZQ, -2)]), (L, I)])
    for lado, s_ in (("L", 1), ("R", -1)):
        arriba = Vector((0.8 * s_, -0.32, 1.98))
        abajo = Vector((0.62 * s_, -0.58, 1.5))
        a.brazo(lado, [reposo(a, lado, 0), (5, a.reposo_mano[lado] + Vector((0, 0.03, -0.02)), None, None, False), (11, arriba + Vector((0.02 * s_, 0, 0.04)), None, None, False),
                       (15, arriba, None, None, True), (21, abajo, None, None, False), (26, arriba + Vector((0, -0.02, -0.03)), None, None, False),
                       (31, abajo, None, None, False), (36, arriba + Vector((0, -0.04, -0.08)), None, None, False),
                       (44, a.reposo_mano[lado] + Vector((0.03 * s_, -0.05, 0.08)), None, None, False), reposo(a, lado, 50), reposo(a, lado, L)])
        a.mano(lado, [(0, "suelta"), (8, "puno", "BACK", "EASE_OUT", 1.6), (38, "puno"), (46, "suelta"), (L, "suelta")])
    quijada(a, [(0, 0), (5, 4), (11, 26), (16, 20), (21, 26), (26, 16), (31, 26), (38, 14), (46, 0), (L, 0)])


ESCRIBIR = {
    "Idle": accion_idle,
    "IdleMirar": accion_mirar,
    "IdleImpaciente": accion_impaciente,
    "IdleComer": accion_comer,
    "Saludo": accion_saludo,
    "Risa": accion_risa,
    "Impresionado": accion_impresionado,
    "Hablar": accion_hablar,
    "Empujon": accion_empujon,
    "Trato": accion_trato,
    "Senalar": accion_senalar,
    "Presumir": accion_presumir,
    "Encogerse": accion_encogerse,
    "Celebrar": accion_celebrar,
}


def superficie(malla):
    """sup(x, z): el punto de enfrente del cuerpo (en reposo) a esa altura."""
    from mathutils.bvhtree import BVHTree
    me = malla.data
    bvh = BVHTree.FromPolygons([v.co for v in me.vertices], [list(p.vertices) for p in me.polygons], all_triangles=False)

    def sup(x, z):
        hit = bvh.ray_cast(Vector((x, -3.0, z)), Vector((0, 1, 0)), 6.0)
        return hit[0].copy() if hit[0] is not None else Vector((x, -0.45, z))
    return sup


def esfera_en_mano(arm):
    """Dónde va la esfera en el espacio de la mano derecha: en la palma (-Z), cerca de
    los nudillos."""
    B = arm.data.bones
    mano = B["hand.R_027"]
    nud = sum((B[d[0]].head_local for k, d in DEDOS["R"].items() if k != "thumb"), Vector()) / 3
    loc_nud = mano.matrix_local.inverted() @ nud
    return Matrix.Translation(Vector((loc_nud.x * 0.5, loc_nud.y * 0.72, -ESFERA_R * 1.2)))


def animar(arm, malla, solo=None):
    sc = bpy.context.scene
    sc.render.fps = FPS
    sup = superficie(malla)
    cuerpo_forma = forma_cuerpo(arm, malla)
    B = arm.data.bones
    hechas = []
    for nombre, cfg in ACCIONES.items():
        if solo and nombre not in solo:
            continue
        a = Autor(arm, nombre, cfg["cuadros"], cfg["ciclo"])
        a.reposo_mano = {l: B[BRAZO[l][3]].head_local.copy() for l in ("L", "R")}
        a.esfera_off = esfera_en_mano(arm)
        a.cuerpo_forma = cuerpo_forma
        a.qmano_reposo = lambda lado, ev: ev[BRAZO[lado][3]].to_quaternion()
        ESCRIBIR[nombre](a, sup)
        hechas.append(a.terminar())
        if a.reporte_fk:
            import json
            print("FK", nombre, json.dumps(a.reporte_fk))
    arm.animation_data.action = bpy.data.actions["Idle"]
    return hechas
