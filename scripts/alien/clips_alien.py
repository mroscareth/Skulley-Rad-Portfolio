"""
Clips del Unemployed Alien, animados sobre el rig de control (rig_alien.py) con claves
de animador: pocas claves en los extremos de cada canal, curvas Bézier con
auto-clamped (se frenan solas en los extremos) y retraso entre huesos para el
seguimiento. Se pueden retocar a mano en Blender.

Estilo rubber hose (Oscar): juguetón, con rebote al ritmo, squash & stretch,
arcos, y nada tieso: cada parte que en un movimiento natural se mueve, se mueve
(cadera, columna, pecho, cuello, cabeza, hombros, brazos, manos, dedos, mochila,
quijada, lengua y ojos).

Reglas que se cumplen y se miden (medir_caminar):
  - cada brazo va contrario a su pierna: la mano izquierda al frente cuando el pie
    izquierdo está atrás (correlación mano/pie del mismo lado <= -0.9);
  - la muñeca nunca se tuerce sobre su eje: el giro de la palma va en el antebrazo
    (guantelete rígido); la mano solo se dobla (flexión) y se ladea (desviación)
    dentro de lo que deja una muñeca;
  - la palma de un brazo colgando ve hacia el muslo (pulgar al frente);
  - el pie plantado no patina (en su lugar retrocede parejo a la velocidad de la
    caminata) y nada baja del piso.

Uso (Blender abierto por MCP, o en segundo plano con -- caminar):
  import clips_alien as C; C.caminar(); C.mostrar("Caminar")
"""
import math
import sys

import bpy
import numpy as np
from mathutils import Matrix, Quaternion, Vector

FPS = 30
ARM = "Alien"
LADOS = ("L", "R")
DEDOS = ("thumb", "index", "middle", "ring")
IZQ = Vector((1, 0, 0))
ATRAS = Vector((0, 1, 0))
ARRIBA = Vector((0, 0, 1))
FRENTE = -ATRAS


def rad(g):
    return math.radians(g)


def rot(eje, g):
    return Matrix.Rotation(rad(g), 3, Vector(eje))


def tronco(adelante=0.0, voltea=0.0, ladea=0.0):
    """Giro en ejes del mundo: adelante = se dobla al frente, voltea = gira a su
    izquierda (su lado izquierdo va atrás), ladea = sube su lado izquierdo."""
    return rot(ARRIBA, voltea) @ rot(FRENTE, ladea) @ rot(IZQ, adelante)


def espejo_q(q):
    return Quaternion((q.w, q.x, -q.y, -q.z))


def espejo_v(v):
    return Vector((-v[0], v[1], v[2]))


def espejo_e(e):
    return (e[0], -e[1], -e[2])


def otro(nombre):
    return nombre[:-2] + ("_R" if nombre.endswith("_L") else "_L")


# ---------------------------------------------------------------- el rig en reposo

class Rig:
    def __init__(self, arm):
        B = arm.data.bones
        self.R = {b.name: b.matrix_local.to_3x3().normalized() for b in B}
        self.cabeza = {b.name: b.head_local.copy() for b in B}

    def de_mundo(self, n, G):
        """Giro G (mundo) aplicado al hueso en su reposo → giro local (cuaternión)."""
        R = self.R[n]
        return (R.inverted() @ G @ R).to_quaternion()

    def de_marco(self, n, Rdes):
        """Orientación deseada en el mundo (con el padre en reposo) → giro local."""
        return (self.R[n].inverted() @ Rdes).to_quaternion()

    def loc(self, n, d):
        """Desplazamiento en el mundo → posición local del hueso."""
        return self.R[n].inverted() @ Vector(d)


# ---------------------------------------------------------------- claves

class Clip:
    def __init__(self, nombre, n, ciclo, base=None):
        """n: cuadros del clip. En un ciclo, `base` es el periodo de los canales que se
        repiten dentro de él (p. ej. la caminata se repite cada 30 y el clip dura 120
        para que los parpadeos no caigan siempre en el mismo paso); los canales en
        `largos` (los párpados) duran el clip entero."""
        self.nombre, self.n, self.ciclo = nombre, n, ciclo
        self.base = base or n
        self.largos = set()
        self.k = {}

    def poner(self, hueso, ruta, f, valores, interp="BEZIER"):
        self.k.setdefault((hueso, ruta), {})[float(f)] = (tuple(float(x) for x in valores), interp)

    def q(self, hueso, f, q, interp="BEZIER"):
        self.poner(hueso, "rotation_quaternion", f, tuple(q), interp)

    def e(self, hueso, f, grados, interp="BEZIER"):
        self.poner(hueso, "rotation_euler", f, [rad(g) for g in grados], interp)

    def loc(self, hueso, f, v, interp="BEZIER"):
        self.poner(hueso, "location", f, tuple(v), interp)

    def esc(self, hueso, f, v, interp="BEZIER"):
        self.poner(hueso, "scale", f, tuple(v), interp)

    def prop(self, hueso, nombre, f, valor, interp="CONSTANT"):
        self.poner(hueso, f'["{nombre}"]', f, (valor,), interp)

    def q_lr(self, base, f, q_izq, interp="BEZIER"):
        """Mismo gesto en espejo: q_izq en el lado izquierdo en f, en el derecho medio
        ciclo después."""
        self.q(base + "_L", f, q_izq, interp)
        self.q(base + "_R", f + self.base / 2, espejo_q(q_izq), interp)

    def parpadeo(self, f, cierra=2, sostiene=1, abre=4, cuanto=1.0):
        """Parpadeo de los dos ojos: cierra rápido, se queda un instante y abre más
        despacio. cuanto < 1 deja los párpados a medio camino."""
        for L in LADOS:
            for cual, signo in (("sup", -1), ("inf", 1)):
                h = f"ctl_parpado_{cual}_{L}"
                self.largos.add((h, "location"))
                z = signo * PARPADO * cuanto
                self.loc(h, f, (0, 0, 0))
                self.loc(h, f + cierra, (0, 0, z))
                self.loc(h, f + cierra + sostiene, (0, 0, z))
                self.loc(h, f + cierra + sostiene + abre, (0, 0, 0))

    def hornear(self, arm):
        for a in [a for a in bpy.data.actions if a.name == self.nombre]:
            bpy.data.actions.remove(a)
        acc = bpy.data.actions.new(self.nombre)
        ad = arm.animation_data or arm.animation_data_create()
        ad.action = acc
        for (hueso, ruta), claves in self.k.items():
            fs = sorted(claves)
            lista = [(f, *claves[f]) for f in fs]
            if self.ciclo:
                f0 = fs[0]
                per = self.n if (hueso, ruta) in self.largos else self.base
                if fs[-1] > f0 + per + 1e-6:
                    raise ValueError(f"{hueso}.{ruta}: claves fuera de un ciclo ({fs})")
                if abs(fs[-1] - (f0 + per)) > 1e-6:
                    lista.append((f0 + per, lista[0][1], lista[0][2]))
            if ruta == "rotation_quaternion":
                prev = None
                fixed = []
                for f, v, it in lista:
                    qv = Quaternion(v)
                    if prev is not None and prev.dot(qv) < 0:
                        qv = -qv
                    prev = qv
                    fixed.append((f, tuple(qv), it))
                lista = fixed
            dp = f'pose.bones["{hueso}"]' + (ruta if ruta.startswith("[") else "." + ruta)
            for i in range(len(lista[0][1])):
                fc = acc.fcurve_ensure_for_datablock(arm, dp, index=i, group_name=hueso)
                for f, v, it in lista:
                    kp = fc.keyframe_points.insert(f, v[i], options={"FAST"})
                    kp.interpolation = it
                    kp.handle_left_type = kp.handle_right_type = "AUTO_CLAMPED"
                if self.ciclo:
                    fc.modifiers.new("CYCLES")
                fc.update()
        acc.use_frame_range = True
        acc.frame_start, acc.frame_end = 0, self.n
        acc.use_cyclic = self.ciclo
        acc["ciclo"] = self.ciclo
        acc["clip_v2"] = True
        acc.use_fake_user = True
        if acc.slots:
            ad.action_slot = acc.slots[0]
        return acc


# ---------------------------------------------------------------- brazos

def marco_brazo(swing, abre, giro, lado="L"):
    """Orientación (mundo) del brazo superior izquierdo: colgando, abierto `abre`
    grados hacia afuera y llevado `swing` al frente (negativo atrás). El codo dobla
    hacia Z (al frente); `giro` lleva hacia dónde dobla hacia afuera del cuerpo
    (negativo: el antebrazo dobla hacia adentro y el codo apunta atrás y afuera)."""
    G = rot(IZQ, -swing) @ rot(ATRAS, -abre)
    d = (G @ Vector((0, 0, -1))).normalized()
    z = G @ Vector((0, -1, 0))
    z = (z - z.dot(d) * d).normalized()
    fuera = Vector((1, 0, 0))
    fuera = fuera - fuera.dot(d) * d - fuera.dot(z) * z
    if fuera.length < 1e-6:
        fuera = z.cross(d)
    fuera.normalize()
    z = (z * math.cos(rad(giro)) + fuera * math.sin(rad(giro))).normalized()
    x = d.cross(z)
    return Matrix((x, d, z)).transposed()


def brazo(rig, swing, abre, giro, codo, prona, desvia, flexiona):
    """Giros locales (lado izquierdo) de upper_arm, lower_arm y hand.
    codo: dobla el codo (+ = el antebrazo al frente). prona: gira el antebrazo
    (guantelete) sobre su eje, + = la palma va hacia atrás. desvia: la mano de lado
    en el plano de la palma, + = los dedos al frente (hacia el pulgar, radial; una
    muñeca deja ~20°), - = hacia atrás (cubital, ~35°). flexiona: + cierra la mano
    hacia la palma. La mano nunca gira sobre su eje."""
    qs = rig.de_marco("upper_arm_L", marco_brazo(swing, abre, giro))
    qc = Quaternion((1, 0, 0), rad(codo)) @ Quaternion((0, 1, 0), rad(prona))
    return qs, qc, mano_q(desvia, flexiona)


def mano_q(desvia, flexiona):
    """La mano a donde la llevan la flexión y la desviación, con el giro más corto (sin
    nada de giro sobre su eje: una muñeca no se tuerce)."""
    d = Quaternion((0, 0, 1), rad(desvia)) @ Quaternion((1, 0, 0), rad(flexiona)) @ Vector((0, 1, 0))
    return Vector((0, 1, 0)).rotation_difference(d)


SUELTA = {"thumb": (8, 6, 4), "index": (14, 16, 10), "middle": (18, 20, 12), "ring": (22, 24, 14)}

# ---- cara
PARPADO = 0.03        # carrera de los controles de párpado (ver rig_alien.PARPADO_CARRERA)
# boca cerrada (el modelo trae la boca abierta con la lengua de fuera): la quijada
# cierra, el labio de abajo sube y se adelanta hasta el alero, el de arriba baja tantito
# y la lengua se guarda; sellada también vista desde abajo
BOCA_CERRADA = dict(quijada=-16.0, lengua_1=-45.0, lengua_2=-35.0,
                    labio_sup=(0, -0.002, -0.004), labio_sup_lado=(0, -0.002, -0.004),
                    labio_inf=(0, 0.008, 0.008), labio_inf_lado=(0, 0.006, 0.006))


def _suma(a, b):
    return tuple(x + y for x, y in zip(a, b))


# ---------------------------------------------------------------- pies

class Pie:
    """Cinemática de los controles del pie (lado izquierdo; el derecho en espejo).
    ctl_pie gira sobre el talón (+X sube la punta), ctl_bola sobre la bola (+X sube
    el talón), ctl_dedos dobla los dedos (+X arriba)."""

    def __init__(self, rig):
        self.talon = rig.cabeza["ctl_pie_L"].copy()
        self.bola = rig.cabeza["ctl_bola_L"].copy()
        self.tob = rig.cabeza["mch_tobillo_L"].copy()
        o = bpy.data.objects["Alien_malla"]
        gi = {g.index: g.name for g in o.vertex_groups}
        pie, dedos = [], []
        for v in o.data.vertices:
            gs = [g for g in v.groups if not gi[g.group].startswith("orig_")]
            if not gs:
                continue
            d = gi[max(gs, key=lambda g: g.weight).group]
            if d == "foot_L":
                pie.append(tuple(v.co))
            elif d == "toes_L":
                dedos.append(tuple(v.co))
        self.v_pie, self.v_dedos = np.array(pie), np.array(dedos)

    def bajo_apoyado(self, pie_x, dedos):
        """Lo más bajo de la bota (m, respecto al piso) con el talón en su lugar, la
        punta `pie_x` arriba y los dedos `dedos` más (sin bola)."""
        R1 = np.array(self.R(pie_x))
        R2 = np.array(self.R(pie_x + dedos))
        t, b = np.array(self.talon), np.array(self.bola)
        bw = t + R1 @ (b - t)
        z1 = ((self.v_pie - t) @ R1.T + t)[:, 2].min()
        z2 = ((self.v_dedos - b) @ R2.T + bw)[:, 2].min()
        return float(min(z1, z2))

    @staticmethod
    def R(punta_arriba):
        return Matrix.Rotation(-rad(punta_arriba), 3, "X")

    def tobillo(self, H, pie_x, bola):
        theta = pie_x - bola
        return H + self.R(pie_x) @ (self.bola - self.talon) + self.R(theta) @ (self.tob - self.bola)

    def controles(self, A, theta, bola, dobla):
        """Tobillo en A (mundo), el pie con la punta `theta` grados arriba, `bola`
        de talón levantado sobre la bola y los dedos doblados `dobla` respecto al pie
        → (posición local de ctl_pie, pie_x, bola, dedos)."""
        pie_x = theta + bola
        H = A - self.R(pie_x) @ (self.bola - self.talon) - self.R(theta) @ (self.tob - self.bola)
        d = H - self.talon
        return Vector((-d.x, -d.y, d.z)), pie_x, bola, dobla - bola


def suave(t):
    t = min(1.0, max(0.0, t))
    return t * t * (3 - 2 * t)


def hermite(p0, p1, m0, m1, s):
    s2, s3 = s * s, s * s * s
    return (2 * s3 - 3 * s2 + 1) * p0 + (s3 - 2 * s2 + s) * m0 + (-2 * s3 + 3 * s2) * p1 + (s3 - s2) * m1


# ---------------------------------------------------------------- caminar

CAMINAR = dict(
    n=30,                 # dos pasos (0.5 s por paso, 120 por minuto)
    paso=0.30,            # m entre talón y talón
    contacto=0.165,       # el talón pega así de adelante del reposo (m)
    despegue=18,          # cuadro en que la punta deja el piso (apoyo 60 %)
    talon=22,             # grados de punta arriba al pegar el talón
    plano=3,              # cuadro en que el pie queda plano
    bola_desde=10, bola_max=46,
    alza=0.115,           # cuánto sube el tobillo a media zancada (m)
    hacia_adentro=0.012,  # el pie en el aire pasa un poco hacia el centro
    abre_pie=4,           # grados de punta afuera
    cadera=(-0.050, -0.074, -0.022),   # altura de la cadera al pegar, abajo y arriba
    cuadros_cadera=(0, 2, 8),
    meneo=0.022,          # la cadera se carga sobre el pie de apoyo
    giro_cadera=7, ladeo_cadera=5, giro_pecho=10,
    brazo_atras=(-34, 23, -10, 15, 14), brazo_frente=(22, 19, -8, 31, 6),  # swing, abre, giro, codo, prona
    desvia=(-24, 15),     # la mano arrastrada: cubital al ir al frente, radial al ir atrás
    arco=27,              # grados que se abre el brazo al pasar junto a la cadera (axila abierta)
    vueltas=4,            # el clip dura 4 ciclos para que los parpadeos caigan a destiempo
    parpadeos=((26, 2, 1, 4), (78, 2, 0, 3), (84, 2, 1, 5)),   # (cuadro, cierra, sostiene, abre); 78 y 84: doble
)


VOLTEAR = dict(CAMINAR)
VOLTEAR.update(
    # pasitos en su lugar: el sitio gira al alien mientras suena (así no patina al voltear)
    paso=0.0, contacto=0.0, talon=8, bola_max=20, alza=0.055, hacia_adentro=0.0, k_pie=0.4,
    cadera=(-0.032, -0.046, -0.024), meneo=0.012, giro_cadera=3, ladeo_cadera=3, giro_pecho=4,
    brazo_atras=(-12, 18, -10, 18, 12), brazo_frente=(8, 16, -8, 24, 10), desvia=(-10, 7), arco=20,
    parpadeos=((40, 2, 1, 4), (96, 2, 1, 4)),
    fase_brazos=-8,
)


def caminar(arm=None, P=None, nombre="Caminar"):
    """La caminata (y, con VOLTEAR, los pasitos en su lugar para voltear)."""
    P = P or CAMINAR
    arm = arm or bpy.data.objects[ARM]
    rig = Rig(arm)
    pie = Pie(rig)
    n = P["n"]
    kp = P.get("k_pie", 1.0)          # qué tanto gira el pie (1 = caminar)
    c = Clip(nombre, n * P["vueltas"], True, base=n)
    v = P["paso"] / (n / 2)
    TO = P["despegue"]

    # ---- pies: el izquierdo pega en 0, el derecho en n/2 (sus claves van de n/2 a 3n/2)
    def H_apoyo(f):
        return pie.talon + Vector((0, -(P["contacto"] - v * f), 0))

    A0 = pie.tobillo(H_apoyo(TO), 0.0, P["bola_max"])
    A1 = pie.tobillo(H_apoyo(0) + Vector((0, 0, -pie.bajo_apoyado(P["talon"], 12.0 * kp))), P["talon"], 0.0)
    claves_pie = {}
    # apoyo: el talón pega con la punta arriba y baja a plano (con lo más bajo de la
    # bota justo en el piso en cada cuadro: el talón es redondo)
    baja = P["plano"]
    for f in range(0, baja):
        w = f / baja
        px = P["talon"] * (1 - w) ** 2 * (1 + 0.6 * w)
        dd = 12.0 * kp * (1 - w) ** 1.5
        z = -pie.bajo_apoyado(px, dd)
        claves_pie[f] = (Vector((0, P["contacto"] - v * f, z)), px, 0.0, dd, "LINEAR")
    claves_pie[P["plano"]] = (Vector((0, P["contacto"] - v * P["plano"], 0)), 0.0, 0.0, 0.0, "LINEAR")
    claves_pie[P["bola_desde"]] = (Vector((0, P["contacto"] - v * P["bola_desde"], 0)), 0.0, 0.0, 0.0, "LINEAR")
    f15 = n / 2
    claves_pie[f15] = (Vector((0, P["contacto"] - v * f15, 0)), 0.0, P["bola_max"] * 0.36, 0.0, "LINEAR")
    claves_pie[TO] = (Vector((0, P["contacto"] - v * TO, 0)), 0.0, P["bola_max"], 0.0, "BEZIER")
    # en el aire: (cuadro, punta arriba, bola, dedos respecto al pie)
    aire = [(TO + 1, -52, 38, 30), (TO + 3, -44, 14, 6), (TO + 5, -24, 0, -6), (TO + 7, -4, 0, 0),
            (TO + 9, 10, 0, 8), (n - 1, 19, 0, 14)]
    aire = [(f, th * kp, b * kp, tb * kp) for f, th, b, tb in aire]
    sw = n - TO
    for f, theta, b, tb in aire:
        s = (f - TO) / sw
        y = hermite(A0.y, A1.y, v * sw, v * sw, s)
        z = A0.z + (A1.z - A0.z) * s + P["alza"] * math.sin(math.pi * min(1.0, s ** 0.8)) ** 1.2
        x = A0.x - P["hacia_adentro"] * math.sin(math.pi * s)
        L, px, bb, dd = pie.controles(Vector((x, y, z)), theta, b, tb)
        claves_pie[f] = (L, px, bb, dd, "BEZIER")
    for f, (L, px, bb, dd, it) in sorted(claves_pie.items()):
        for lado, df in (("L", 0), ("R", n / 2)):
            Lw = L if lado == "L" else espejo_v(L)
            c.loc(f"ctl_pie_{lado}", f + df, Lw, it)
            giro_pie = P["abre_pie"] if lado == "L" else -P["abre_pie"]
            c.e(f"ctl_pie_{lado}", f + df, (px, 0, giro_pie), "BEZIER")
            c.e(f"ctl_bola_{lado}", f + df, (bb, 0, 0))
            c.e(f"ctl_dedos_{lado}", f + df, (dd, 0, 0))

    # ---- cadera: rebote en cada paso, se carga sobre el pie de apoyo y gira con la pierna
    # el meneo de lado y el rebote van en la misma curva de posición: claves en los
    # extremos de cada uno (el meneo cruza por cero en los contactos)
    for f in (0, 2, 7, 8, 15, 17, 22, 23):
        g = f % (n / 2)
        z = np.interp(g, [0, 2, 8, 15], [P["cadera"][0], P["cadera"][1], P["cadera"][2], P["cadera"][0]])
        x = P["meneo"] * math.sin(2 * math.pi * (f - 0.5) / n)
        c.loc("hips", f, rig.loc("hips", (x, 0.004 * math.cos(4 * math.pi * f / n), z)))
    gc, lc = P["giro_cadera"], P["ladeo_cadera"]
    for f, (ad, vo, la) in {0: (1.5, -gc, 1.5), 4: (2.5, -gc * 0.5, lc), 8: (0.5, 0, lc * 0.6),
                            15: (1.5, gc, -1.5), 19: (2.5, gc * 0.5, -lc), 23: (0.5, 0, -lc * 0.6)}.items():
        c.q("hips", f, rig.de_mundo("hips", tronco(ad, vo, la)))

    # ---- columna, pecho, cuello, cabeza: contrarrotan y siguen el rebote con retraso;
    # en lo alto del rebote el pecho sale y la barbilla sube (pavoneo)
    gp = P["giro_pecho"]
    # en su lugar el brazo va atrás cuando la rodilla de su lado está arriba (a media
    # zancada), no cuando pega el talón: brazos, hombros, dedos y pecho se recorren
    fb = P.get("fase_brazos", 0)
    for paso, s in ((0, 1), (n / 2, -1)):
        c.q("spine", 1 + paso, rig.de_mundo("spine", tronco(1.0, 4 * s, -2 * s)))
        c.q("spine", 9 + paso, rig.de_mundo("spine", tronco(-1.0, 0, -1 * s)))
        c.q("chest", 1 + paso + fb, rig.de_mundo("chest", tronco(0.0, gp * s, -2.5 * s)))
        c.q("chest", 4 + paso + fb, rig.de_mundo("chest", tronco(2.0, gp * 0.7 * s, -3 * s)))
        c.q("chest", 10 + paso + fb, rig.de_mundo("chest", tronco(-4.0, 0, -1.5 * s)))
        c.q("neck", 2 + paso, rig.de_mundo("neck", tronco(-1.5, -3 * s, 1 * s)))
        c.q("neck", 5 + paso, rig.de_mundo("neck", tronco(1.5, -2 * s, 1.5 * s)))
        c.q("neck", 11 + paso, rig.de_mundo("neck", tronco(-2.5, 0, 0.5 * s)))
        c.q("head", 3 + paso, rig.de_mundo("head", tronco(-3.0, -6 * s, 1 * s)))
        c.q("head", 6 + paso, rig.de_mundo("head", tronco(3.0, -4 * s, 4 * s)))
        c.q("head", 12 + paso, rig.de_mundo("head", tronco(-4.5, 0, 2 * s)))
    for f, sq in ((2, 0.955), (8, 1.035), (17, 0.955), (23, 1.035)):
        c.esc("spine", f, (1 / math.sqrt(sq), sq, 1 / math.sqrt(sq)))

    # ---- brazos: el izquierdo atrás cuando pega el pie izquierdo (cuadro 0) y al
    # frente cuando pega el derecho (n/2); codo y mano con retraso
    ba, bf = P["brazo_atras"], P["brazo_frente"]
    dc, dr = P["desvia"]
    poses = {}
    for f, (sw_, ab, gi, co, pr) in ((0, ba), (n / 2, bf)):
        poses[f] = (sw_, ab, gi, co, pr)
    # al pasar junto a la cadera el brazo se abre en arco (la mano no roza el muslo)
    medio = tuple((a + b) / 2 for a, b in zip(ba, bf))
    for f, adelanta in ((n / 4, 1), (3 * n / 4, -1)):
        poses[f] = (medio[0] + 2 * adelanta, P["arco"], medio[2], medio[3] + 3 * adelanta, medio[4])
    for f, (sw_, ab, gi, co, pr) in poses.items():
        qs, _, _ = brazo(rig, sw_, ab, gi, co, pr, 0, 0)
        c.q_lr("upper_arm", f + fb, qs)
        _, qc, _ = brazo(rig, sw_, ab, gi, co, pr, 0, 0)
        c.q_lr("lower_arm", f + 1.5 + fb, qc)
    # la mano: se arrastra (cubital) cuando el brazo va al frente y latiguea al llegar
    for f, de, fl in ((10.5, dc, 16), (18.5, 0.3 * dr, 9), (25.5, dr, 6), (3.5, 0.3 * dc, 11)):
        _, _, qm = brazo(rig, 0, 0, 0, 0, 0, de, fl)
        c.q_lr("hand", f + fb, qm)
    # hombros: bajan con el golpe y suben en lo alto; se van al frente con su brazo
    for f, x_, z_ in ((3, -3.5, 2.5), (9, 3.0, 0.5), (15, 0.0, -3.5), (18, -3.5, -2.5), (24, 3.0, -0.5),
                      (29.9, 0.0, 3.4)):
        c.q_lr("shoulder", f + fb, Quaternion((0, 0, 1), rad(z_)) @ Quaternion((1, 0, 0), rad(x_)))
    # dedos: sueltos, con una ola que corre del índice al anular y sigue a la mano
    for i, d in enumerate(DEDOS):
        for k in range(3):
            base = SUELTA[d][k]
            amp = (5, 6, 7)[k] * (0.6 if d == "thumb" else 1.0)
            retraso = 1.0 * i + 1.2 * k
            for f, s in ((12 + retraso, 1), (27 + retraso, -1)):
                c.q_lr(f"{d}_0{k + 1}", f + fb, Quaternion((1, 0, 0), rad(base + s * amp)))

    # ---- mochila, boca (cerrada), lengua y ojos: rebotan con retraso; la boca rebota
    # poquito para no abrirse
    B = BOCA_CERRADA
    for paso in (0, n / 2):
        c.q("mochila", 5 + paso, rig.de_mundo("mochila", tronco(3.0, 0, 0)))
        c.q("mochila", 11 + paso, rig.de_mundo("mochila", tronco(-2.0, 0, 0)))
        c.q("quijada", 4 + paso, Quaternion((1, 0, 0), rad(B["quijada"] + 1.0)))
        c.q("quijada", 10 + paso, Quaternion((1, 0, 0), rad(B["quijada"] - 0.8)))
        c.q("lengua_1", 5 + paso, Quaternion((1, 0, 0), rad(B["lengua_1"] + 3.0)))
        c.q("lengua_1", 11 + paso, Quaternion((1, 0, 0), rad(B["lengua_1"] - 2.0)))
        c.q("lengua_2", 6 + paso, Quaternion((1, 0, 0), rad(B["lengua_2"] + 4.0)))
        c.q("lengua_2", 12 + paso, Quaternion((1, 0, 0), rad(B["lengua_2"] - 3.0)))
        for L in LADOS:
            c.esc(f"ojo_{L}", 3 + paso, (1.025, 1.0, 0.955))
            c.esc(f"ojo_{L}", 9 + paso, (0.985, 1.0, 1.03))
        for h, base, d1, d2 in (("labio_sup", B["labio_sup"], -0.0012, 0.0008), ("labio_inf", B["labio_inf"], 0.0008, -0.0006)):
            c.loc(h, 4 + paso if h == "labio_sup" else 5 + paso, _suma(base, (0, 0, d1)))
            c.loc(h, 10 + paso if h == "labio_sup" else 11 + paso, _suma(base, (0, 0, d2)))
        for L in LADOS:
            c.loc(f"labio_sup_{L}", 4 + paso, _suma(B["labio_sup_lado"], (0, 0, -0.001)))
            c.loc(f"labio_sup_{L}", 10 + paso, _suma(B["labio_sup_lado"], (0, 0, 0.0006)))
            c.loc(f"labio_inf_{L}", 5 + paso, _suma(B["labio_inf_lado"], (0, 0, 0.0006)))
            c.loc(f"labio_inf_{L}", 11 + paso, _suma(B["labio_inf_lado"], (0, 0, -0.0005)))
            # las comisuras suben tantito en lo alto del rebote (cara contenta)
            s = 1 if L == "L" else -1
            c.loc(f"comisura_{L}", 4 + paso, (0, 0, -0.0008))
            c.loc(f"comisura_{L}", 10 + paso, (-0.001 * s, 0, 0.0015))
    for f, cierra, sostiene, abre in P["parpadeos"]:
        c.parpadeo(f, cierra, sostiene, abre)
    # interruptores: piernas en IK, brazos en FK
    for k, val in (("rig", 1.0), ("ik_pierna_L", 1.0), ("ik_pierna_R", 1.0), ("ik_brazo_L", 0.0), ("ik_brazo_R", 0.0)):
        c.prop("ctl_ajustes", k, 0, val)
    poner_reposo(arm)
    return c.hornear(arm)


# ---------------------------------------------------------------- detenerse

DETENERSE = dict(
    n=30,                 # 1 s: de la caminata (cuadro 0) al Idle (cuadro 0)
    frena=16.5,           # el sitio frena el avance parejo en estos cuadros (de la velocidad
                          # de la caminata a 0: avanza v·frena/2 = 16.5 cm); los pies no patinan
    pisa=13,              # cuadro en que pega el pie derecho junto al izquierdo
    alza=0.10,            # altura del último paso
    talon_pisa=8,         # punta arriba al pegar el último paso (pega casi plano: ¡pum!)
    tap=(17, 19, 20, 21), # el pie izquierdo se acomoda: talón arriba, en el aire, punta, plano
)


def _muestra(acc, f):
    """Valores de cada canal de huesos de una acción en el cuadro f: {(hueso, ruta): tupla}."""
    import re
    out = {}
    for fc in _fcurves(acc):
        m = re.match(r'pose\.bones\["([^"]+)"\]\.(location|rotation_quaternion|rotation_euler|scale)$', fc.data_path)
        if not m:
            continue
        clave = (m.group(1), m.group(2))
        v = list(out.get(clave, _defecto(m.group(2))))
        v[fc.array_index] = fc.evaluate(f)
        out[clave] = tuple(v)
    return out


def _defecto(ruta):
    return {"rotation_quaternion": (1.0, 0, 0, 0), "scale": (1.0, 1.0, 1.0)}.get(ruta, (0.0, 0.0, 0.0))


def detenerse(arm=None, P=None, W=None):
    """Va caminando y se detiene: el pie izquierdo (que acaba de pegar) se queda plantado
    mientras el sitio frena, el derecho da un último paso, más alto, y pega junto a él
    (¡pum!: la cadera se aplasta y rebota), el cuerpo se va de largo al frente por la
    inercia y regresa, los brazos se columpian al frente y atrás, la mochila, la cabeza y
    los dedos siguen con retraso, parpadea con el golpe y el pie izquierdo se acomoda con
    un pasito de punta. Empieza en el cuadro 0 de Caminar y acaba en el cuadro 0 del
    Idle. No es ciclo. Contrato con el sitio: el avance se frena parejo en `frena`
    cuadros (de la velocidad de la caminata a 0)."""
    P = P or DETENERSE
    W = W or CAMINAR
    arm = arm or bpy.data.objects[ARM]
    rig = Rig(arm)
    pie = Pie(rig)
    E = P["n"]
    c = Clip("Detenerse", E, False)
    nw = W["n"]
    v = W["paso"] / (nw / 2)
    T = P["frena"]
    cw = W["contacto"]

    def desliz(t):
        """Lo que retrocede un pie plantado (respecto al alien) hasta el cuadro t."""
        t = min(t, T)
        return v * (t - t * t / (2 * T))

    def vel(t):
        return v * max(0.0, 1 - t / T)

    # ---- de dónde sale y a dónde llega: Caminar en 0 (y en 2, para que siga su impulso)
    # e Idle en 0; lo que no se anima abajo va de una a otra
    caminar_acc, idle_acc = bpy.data.actions["Caminar"], bpy.data.actions["Idle"]
    w0, w2, i0 = _muestra(caminar_acc, 0), _muestra(caminar_acc, 2), _muestra(idle_acc, 0)
    pies = ("ctl_pie_", "ctl_bola_", "ctl_dedos_", "hips")
    for clave in set(w0) | set(i0):
        h, ruta = clave
        if h.startswith(pies) or h.startswith("ctl_parpado"):
            continue
        d = _defecto(ruta)
        c.poner(h, ruta, 0, w0.get(clave, d))
        c.poner(h, ruta, 2, w2.get(clave, d))
        c.poner(h, ruta, E, i0.get(clave, d))

    def ini(h, r):
        return w0.get((h, r), _defecto(r))

    def fin(h, r):
        return i0.get((h, r), _defecto(r))

    def grados(t):
        return [math.degrees(a) for a in t]

    # ---- pie izquierdo: pegó con el talón en 0, baja a plano y se queda plantado mientras
    # el sitio frena (retrocede parejo con el freno: no patina)
    abre = W["abre_pie"]
    for f in range(0, int(math.ceil(T)) + 1):
        y = cw - desliz(f)
        if f < W["plano"]:
            w = f / W["plano"]
            px = W["talon"] * (1 - w) ** 2 * (1 + 0.6 * w)
            dd = 12.0 * (1 - w) ** 1.5
        else:
            px = dd = 0.0
        z = -pie.bajo_apoyado(px, dd) if (px or dd) else 0.0
        c.loc("ctl_pie_L", f, (0, y, z), "LINEAR")
        c.e("ctl_pie_L", f, (px, 0, abre), "LINEAR")
        c.e("ctl_bola_L", f, (0, 0, 0), "LINEAR")
        c.e("ctl_dedos_L", f, (dd, 0, 0), "LINEAR")
    # el pasito para acomodarse: el talón sube, el pie se despega tantito, cierra la punta
    # (de 4° afuera a derecho, en el aire) y pega de punta y luego plano
    t0, t1, t2, t3 = P["tap"]
    c.e("ctl_bola_L", t0, (12, 0, 0))
    c.loc("ctl_pie_L", t0, (0, 0, 0), "BEZIER")
    c.e("ctl_pie_L", t0, (0, 0, abre), "BEZIER")
    c.loc("ctl_pie_L", t1, (0, -0.004, 0.030))
    c.e("ctl_pie_L", t1, (-6, 0, abre * 0.4))
    c.e("ctl_bola_L", t1, (0, 0, 0))
    c.e("ctl_dedos_L", t1, (5, 0, 0))
    pz = -pie.bajo_apoyado(-4, 0)
    c.loc("ctl_pie_L", t2, (0, -0.002, pz), "LINEAR")
    c.e("ctl_pie_L", t2, (-4, 0, 0), "LINEAR")
    c.e("ctl_dedos_L", t2, (0, 0, 0), "LINEAR")
    c.loc("ctl_pie_L", t3, (0, 0, 0), "LINEAR")
    c.e("ctl_pie_L", t3, (0, 0, 0), "LINEAR")
    c.loc("ctl_pie_L", E, fin("ctl_pie_L", "location"))
    for h, r in (("ctl_pie_L", "rotation_euler"), ("ctl_bola_L", "rotation_euler"), ("ctl_dedos_L", "rotation_euler")):
        c.e(h, E, grados(fin(h, r)))

    # ---- pie derecho (se calcula como izquierdo y se pasa en espejo): venía atrás con el
    # talón levantado (cuadro 15 de su paso), despega en 3 y da el último paso, que pega
    # en `pisa` junto al izquierdo con la punta casi plana y acaba de frenar plantado
    claves = {}
    yR0 = cw - v * (nw / 2)
    bmax = W["bola_max"]
    for f, b in ((0, bmax * 0.36), (1, bmax * 0.55), (2, bmax * 0.78), (3, bmax * 0.95)):
        claves[f] = (Vector((0, yR0 - desliz(f), 0)), 0.0, b, 0.0, "LINEAR" if f < 3 else "BEZIER", abre)
    TO, PI = 3, P["pisa"]
    sw = PI - TO
    y_pisa = desliz(T) - desliz(PI)            # pega un poquito adelante y el freno lo acaba de traer
    tl = P["talon_pisa"]
    A0 = pie.tobillo(pie.talon + Vector((0, -(yR0 - desliz(TO)), 0)), 0.0, bmax * 0.95)
    A1 = pie.tobillo(pie.talon + Vector((0, -y_pisa, -pie.bajo_apoyado(tl, 5.0))), tl, 0.0)
    aire = [(1 / 12, -40, 34, 22), (3 / 12, -36, 12, 6), (5 / 12, -22, 0, -4), (7 / 12, -6, 0, 0),
            (9 / 12, 4, 0, 4), (11 / 12, tl, 0, 5)]
    for s, th, b, tb in aire:
        f = TO + s * sw
        y = hermite(A0.y, A1.y, vel(TO) * sw, vel(PI) * sw, s)
        z = A0.z + (A1.z - A0.z) * s + P["alza"] * math.sin(math.pi * min(1.0, s ** 0.8)) ** 1.2
        x = A0.x - W["hacia_adentro"] * math.sin(math.pi * s)
        L, px, bb, dd = pie.controles(Vector((x, y, z)), th, b, tb)
        claves[f] = (L, px, bb, dd, "BEZIER", abre * (1 - suave(s / 0.7)))
    for f, (px, dd) in ((PI, (tl, 5.0)), (PI + 1, (tl * 0.35, 1.5)), (PI + 2, (0.0, 0.0))):
        z = -pie.bajo_apoyado(px, dd) if (px or dd) else 0.0
        claves[f] = (Vector((0, desliz(T) - desliz(f), z)), px, 0.0, dd, "LINEAR", 0.0)
    for f in range(PI + 3, int(math.ceil(T)) + 1):
        claves[f] = (Vector((0, desliz(T) - desliz(f), 0)), 0.0, 0.0, 0.0, "LINEAR", 0.0)
    for f, (L, px, bb, dd, it, gz) in sorted(claves.items()):
        c.loc("ctl_pie_R", f, espejo_v(L), it)
        c.e("ctl_pie_R", f, (px, 0, -gz), "BEZIER")
        c.e("ctl_bola_R", f, (bb, 0, 0))
        c.e("ctl_dedos_R", f, (dd, 0, 0))
    c.loc("ctl_pie_R", E, fin("ctl_pie_R", "location"))
    for h in ("ctl_pie_R", "ctl_bola_R", "ctl_dedos_R"):
        c.e(h, E, grados(fin(h, "rotation_euler")))

    # ---- cadera: baja como en la caminata, se carga sobre el pie izquierdo, se aplasta al
    # pegar el último paso, rebota, se va al pie derecho mientras se acomoda el izquierdo y
    # queda en la del Idle; la inercia la lleva tantito al frente y regresa
    for f, d in ((2, (0.004, 0.002, -0.074)), (7, (0.022, -0.002, -0.031)), (11, (0.016, -0.006, -0.040)),
                 (PI + 2, (0.004, -0.016, -0.082)), (18, (-0.008, -0.004, -0.019)),
                 (t3 + 1, (-0.006, 0.006, -0.030)), (25, (0.004, 0.002, -0.012))):
        c.loc("hips", f, rig.loc("hips", d))
    c.loc("hips", 0, ini("hips", "location"))
    c.loc("hips", E, fin("hips", "location"))
    gc, lc = W["giro_cadera"], W["ladeo_cadera"]
    c.q("hips", 0, Quaternion(ini("hips", "rotation_quaternion")))
    for f, (ad, vo, la) in {4: (2.5, -gc * 0.5, lc), 9: (1.5, 0, lc * 0.8), PI + 2: (6.0, 2.0, 0.0),
                            19: (-2.5, 0, -2.5), t3 + 2: (1.5, -1.0, 1.0), 26: (0.5, 0, -0.5)}.items():
        c.q("hips", f, rig.de_mundo("hips", tronco(ad, vo, la)))
    c.q("hips", E, Quaternion(fin("hips", "rotation_quaternion")))

    # ---- columna, pecho, cuello, cabeza y mochila: se van de largo al frente con el
    # frenón y regresan con resorte, cada uno un poco después del anterior
    for h, claves_t in (
            ("spine", ((9, (2.0, 2.0, -1.0)), (16, (6.0, 0.0, 0.0)), (21, (-3.0, 0.0, 0.5)), (26, (1.0, 0.0, 0.0)))),
            ("chest", ((10, (3.0, 3.0, -2.0)), (17, (9.0, 0.0, 0.0)), (22, (-4.5, 0.0, 1.0)), (27, (1.2, 0.0, 0.0)))),
            ("neck", ((11, (-2.0, -1.0, 0.5)), (18, (5.0, 0.0, 0.0)), (23, (-4.0, 0.0, -0.5)), (27, (1.0, 0.0, 0.0)))),
            ("head", ((12, (-5.0, -2.0, 1.0)), (19, (7.0, 0.0, -1.5)), (24, (-6.0, 0.0, 2.0)), (28, (1.5, 0.0, 0.0)))),
            ("mochila", ((11, (-2.0, 0.0, 0.0)), (18, (8.0, 0.0, 0.0)), (23, (-5.0, 0.0, 0.0)), (27, (1.5, 0.0, 0.0))))):
        for f, g in claves_t:
            c.q(h, f, rig.de_mundo(h, tronco(*g)))
    for f, sq in ((PI + 2, 0.925), (19, 1.045), (t3 + 2, 0.975), (26, 1.008)):
        c.esc("spine", f, (1 / math.sqrt(sq), sq, 1 / math.sqrt(sq)))
    for f, x_, z_ in ((PI + 2, -4.5, 0.0), (19, 4.0, 0.0), (24, -1.5, 0.0)):
        q = Quaternion((0, 0, 1), rad(z_)) @ Quaternion((1, 0, 0), rad(x_))
        c.q("shoulder_L", f, q)
        c.q("shoulder_R", f + 0.6, espejo_q(q))

    # ---- brazos: el izquierdo venía atrás y el derecho al frente; con el frenón los dos
    # se van al frente (inercia), regresan atrás pasándose y quedan colgando. El codo y
    # la mano siguen con retraso; al pasar junto a la cadera el brazo se abre (axila
    # abierta, la mano no roza el muslo). (swing, abre, giro, codo, prona)
    poses = {
        "L": ((6, (-8, 26, -9, 20, 12)), (11, (12, 22, -8, 30, 8)), (16, (19, 21, -8, 34, 6)),
              (21, (-9, 22, -9, 15, 12)), (25, (1, 19, -9, 22, 10))),
        "R": ((5, (12, 21, -8, 29, 7)), (9, (-12, 25, -9, 17, 12)), (17, (15, 22, -8, 32, 7)),
              (22, (-8, 21, -9, 16, 12)), (26, (0, 18, -9, 21, 10))),
    }
    # la mano (desvía, flexiona): se arrastra al ir al frente y latiguea al frenar
    manos = {
        "L": ((8, (-20, 15)), (13, (-10, 8)), (18, (11, 18)), (23, (-7, 5)), (27, (3, 12))),
        "R": ((7, (10, 7)), (11, (-14, 14)), (19, (10, 17)), (24, (-6, 5)), (28, (2, 12))),
    }
    for L in LADOS:
        for f, (s_, ab, gi, co, pr) in poses[L]:
            qs, qc, _ = brazo(rig, s_, ab, gi, co, pr, 0, 0)
            if L == "R":
                qs, qc = espejo_q(qs), espejo_q(qc)
            c.q(f"upper_arm_{L}", f, qs)
            c.q(f"lower_arm_{L}", f + 1.5, qc)
        for f, (de, fl) in manos[L]:
            qm = mano_q(de, fl)
            c.q(f"hand_{L}", f, qm if L == "L" else espejo_q(qm))
    # dedos: se abren con el frenón y latiguean al cerrar, en ola del índice al anular
    for i, d in enumerate(DEDOS):
        for k in range(3):
            base = SUELTA[d][k]
            amp = (1.0, 1.2, 1.4)[k] * (0.6 if d == "thumb" else 1.0)
            for L in LADOS:
                r = 0.7 * i + 0.8 * k + (0.6 if L == "R" else 0.0)
                for f, dv in ((9, 4), (16, -9), (20, 11), (25, -3)):
                    c.q(f"{d}_0{k + 1}_{L}", f + r, Quaternion((1, 0, 0), rad(base + dv * amp)))

    # ---- cara: con el ¡pum! los ojos se aplastan y parpadea; la boca cerrada (la quijada
    # rebota apenas, sin abrir) y una sonrisita al quedar parado
    B = BOCA_CERRADA
    for f, dq, dl1, dl2 in ((PI + 2, 1.6, 4.0, 5.0), (19, -1.0, -3.0, -4.0), (24, 0.4, 1.0, 1.5)):
        c.q("quijada", f, Quaternion((1, 0, 0), rad(B["quijada"] + dq)))
        c.q("lengua_1", f + 1, Quaternion((1, 0, 0), rad(B["lengua_1"] + dl1)))
        c.q("lengua_2", f + 2, Quaternion((1, 0, 0), rad(B["lengua_2"] + dl2)))
    for L in LADOS:
        for f, e in ((PI + 2, (1.05, 1.0, 0.93)), (19, (0.97, 1.0, 1.05)), (24, (1.01, 1.0, 0.99))):
            c.esc(f"ojo_{L}", f, e)
        sg = 1 if L == "L" else -1
        c.loc(f"comisura_{L}", PI + 2, (0, 0, -0.0015))
        c.loc(f"comisura_{L}", 22, (-0.0025 * sg, 0, 0.0045))
        c.loc(f"labio_inf_{L}", PI + 3, _suma(B["labio_inf_lado"], (0, 0, 0.0008)))
        c.loc(f"labio_inf_{L}", 20, _suma(B["labio_inf_lado"], (0, 0, -0.0005)))
    c.loc("labio_inf", PI + 3, _suma(B["labio_inf"], (0, 0, 0.0008)))
    c.loc("labio_inf", 20, _suma(B["labio_inf"], (0, 0.0015, -0.0005)))
    c.loc("labio_sup", 22, _suma(B["labio_sup"], (0, 0.0012, 0)))
    c.parpadeo(PI + 1, 2, 1, 4)
    for k, val in (("rig", 1.0), ("ik_pierna_L", 1.0), ("ik_pierna_R", 1.0), ("ik_brazo_L", 0.0), ("ik_brazo_R", 0.0)):
        c.prop("ctl_ajustes", k, 0, val)
    poner_reposo(arm)
    return c.hornear(arm)


# ---------------------------------------------------------------- idle

IDLE = dict(
    n=240,                # 8 s en bucle
    beat=24,              # el rebote al ritmo (75 por minuto, relajado)
    parpadeos=((30, 2, 1, 4), (72, 2, 0, 3), (78, 2, 1, 4), (200, 2, 1, 5)),
    # la rascada: (empieza, llega, se va, acaba) de la envolvente del cuerpo
    rasca=(102, 118, 154, 180),
    gusto=(124, 132, 148, 155),     # ojos entrecerrados y sonrisita
    # dónde rascan las uñas (en reposo: atrás de la nalga derecha) y hacia dónde ve la piel
    trasero=(-0.090, 0.070, 0.570),
    trasero_normal=(-0.3, 0.95, 0.0),
    rasguno=(0.016, -0.010),         # cuánto suben y bajan las uñas en cada rasguño (m)
    despega=0.010,                   # las uñas a esta distancia de la piel
    # el brazo de la rascada va en FK con ángulos de articulación naturales: se va atrás,
    # el codo dobla ~90°, la palma hacia la pompa con el pulgar afuera (el antebrazo gira
    # ~60-75°, dentro de lo que gira uno de verdad) y las uñas encogidas. En IK el antebrazo
    # giraba hasta 176° (Oscar: "la torciste mal"); con la palma de lado el pulgar se metía
    # en la cadera. El rasguño sale de la muñeca y los dedos: el giro del antebrazo es el
    # mismo con las uñas arriba y abajo (si no, la mano parecía girar en cada rasguño).
    rasca_desde=dict(sw=-60, ab=12, gi=0, co=88, pr=-65, fl=15, de=-20),
)

# puños a medio cerrar para rascar con las uñas
RASCA_DEDOS = {"thumb": (8, 12, 12), "index": (35, 45, 30), "middle": (38, 48, 32), "ring": (40, 50, 34)}
RANGO_BRAZO = dict(sw=(-72, 10), ab=(5, 45), gi=(-40, 30), co=(0, 115), pr=(-78, 25), fl=(-20, 50), de=(-30, 20))


def _env(t, a, b, c, d):
    return suave((t - a) / max(1e-6, b - a)) * (1 - suave((t - c) / max(1e-6, d - c)))


def _bump(t, c, w):
    return math.exp(-((t - c) / w) ** 2)


def _beat(t, beat, retraso=0.0):
    """Golpe de rebote en cada tiempo: baja rápido y sube suave (0..1)."""
    p = ((t - retraso) % beat) / beat
    return math.exp(-((p - 0.16) / 0.11) ** 2) + math.exp(-((p - 1.16) / 0.11) ** 2)


def _rasguno(t):
    """0 = uñas arriba, 1 = uñas abajo; rasguños de 6 cuadros del 120 al 150."""
    if t < 120 or t > 150:
        return 0.0
    return 0.5 - 0.5 * math.cos(2 * math.pi * (t - 120) / 6)


def idle(arm=None, P=None, rasca=None):
    """Idle de 8 s: rebote al ritmo, el peso de un pie al otro, respira, mira alrededor,
    parpadea, juega con los dedos; a la mitad le da comezón y se rasca la pompa derecha
    con las uñas: el brazo se va atrás como al bracear (el antebrazo casi sin girar),
    saca tantito la pompa, levanta el talón, rasca con gusto con los ojos entrecerrados y
    una sonrisita, y luego voltea a los dos lados por si alguien lo vio. `rasca`: los
    ángulos del brazo derecho con las uñas arriba y abajo (los calcula idle_completo
    sobre la pose de la cadera en esos cuadros)."""
    P = P or IDLE
    arm = arm or bpy.data.objects[ARM]
    rig = Rig(arm)
    n, bt = P["n"], P["beat"]
    c = Clip("Idle", n, True)
    S = lambda t: _env(t, *P["rasca"])
    G = lambda t: _env(t, *P["gusto"])
    # después de rascarse: se le abren los ojos y voltea a un lado y al otro
    pop = lambda t: _bump(t, 159, 5)
    mira = lambda t: (16 * _bump(t, 52, 16) - 12 * _bump(t, 214, 13) + 26 * _bump(t, 165, 4.5)
                      - 24 * _bump(t, 174, 4.5) - 7 * _bump(t, 98, 6))
    peso = lambda t: math.sin(2 * math.pi * t / 120)             # + = cargado al pie izquierdo
    respira = lambda t: math.sin(2 * math.pi * (t - 6) / 48)
    B = lambda t, r=0.0: _beat(t, bt, r)

    def denso(a, b, paso):
        return list(np.arange(a, b, paso))
    a0, a1, a2, a3 = P["rasca"]
    cuerpo_f = sorted(set(denso(0, a0, 4) + denso(a0, 118, 2) + denso(118, 154, 1) + denso(154, a3, 2) +
                          denso(a3, n, 4)))

    def brazo_idle(f, sg):
        return dict(sw=-3 + 2.5 * peso(f - 10) * sg, ab=17 + 1.5 * B(f, 4), gi=-9, co=20 + 5 * B(f, 7), pr=10,
                    de=4 * math.sin(2 * math.pi * (f - 16) / 120) * sg, fl=10 + 5 * B(f, 9))
    for f in cuerpo_f:
        s, g, pp = S(f), G(f), pop(f)
        x = 0.013 * peso(f) * (1 - s) + 0.022 * s
        z = (-0.014 - 0.008 * B(f, 2)) * (1 - 0.7 * s) - 0.03 * s
        c.loc("hips", f, rig.loc("hips", (x, 0.012 * s, z)))
        c.q("hips", f, rig.de_mundo("hips", tronco(1.0 + 1.5 * B(f, 2) + 7 * s,
                                                     3 * math.sin(2 * math.pi * f / 240 + 0.5) * (1 - s) - 6 * s,
                                                     2.5 * peso(f) * (1 - s) + 3 * s)))
        c.q("spine", f, rig.de_mundo("spine", tronco(0.8 * B(f, 4) - 2 * s, -1.5 * math.sin(2 * math.pi * f / 240 + 0.5) * (1 - s) - 3 * s,
                                                       -1.2 * peso(f - 6) * (1 - s))))
        c.q("chest", f, rig.de_mundo("chest", tronco(0.8 * respira(f) + 1.0 * B(f, 5) - 4 * s,
                                                       -2 * math.sin(2 * math.pi * f / 240 + 0.5) * (1 - s) - 7 * s,
                                                       -1.5 * peso(f - 10) * (1 - s) - 2 * s)))
        sq = 1 - 0.018 * B(f, 3) + 0.008 * respira(f)
        c.esc("spine", f, (1 / math.sqrt(sq), sq, 1 / math.sqrt(sq)))
        mr = mira(f)
        c.q("neck", f, rig.de_mundo("neck", tronco(1.2 * B(f, 7) - 2 * g, 0.4 * mr, -1.0 * peso(f - 14) + 2 * g)))
        c.q("head", f, rig.de_mundo("head", tronco(-2 + 2.5 * B(f, 9) - 8 * g + 3 * pp, 0.6 * mr,
                                                     3 * math.sin(2 * math.pi * (f - 20) / 120) + 7 * g)))
        c.q("mochila", f, rig.de_mundo("mochila", tronco(2.2 * B(f, 6) + 1.5 * s, 0, 0)))
        # brazos colgando: se mecen con el peso y el rebote (codo y mano con retraso); el
        # derecho se va a la pompa: sus ángulos pasan de colgando a los de la rascada
        for L, sg in (("L", 1), ("R", -1)):
            pa = brazo_idle(f, sg)
            if L == "R" and rasca is not None and s > 0:
                w = _rasguno(f)
                pr_ = {k: rasca["arriba"][k] * (1 - w) + rasca["abajo"][k] * w for k in pa}
                pa = {k: pa[k] * (1 - s) + pr_[k] * s for k in pa}
            qs, qc, qm = brazo(rig, pa["sw"], pa["ab"], pa["gi"], pa["co"], pa["pr"], pa["de"], pa["fl"])
            if L == "R":
                qs, qc, qm = espejo_q(qs), espejo_q(qc), espejo_q(qm)
            c.q(f"upper_arm_{L}", f, qs)
            c.q(f"lower_arm_{L}", f, qc)
            c.q(f"hand_{L}", f, qm)
            sube = 1.5 * respira(f) - 2.0 * B(f, 3) + (4 * s if L == "R" else 1.5 * s)
            atras = (5 * s) if L == "R" else 0.0
            qh = Quaternion((0, 0, 1), rad(atras)) @ Quaternion((1, 0, 0), rad(sube))
            c.q(f"shoulder_{L}", f, qh if L == "L" else espejo_q(qh))
        # pies: el talón derecho se levanta cuando el peso va a la izquierda; al rascarse, más
        c.e("ctl_bola_R", f, (7 * max(0.0, peso(f)) * (1 - s) + 22 * s, 0, 0))
        c.e("ctl_dedos_R", f, (6 * s * (0.5 + 0.5 * math.sin(2 * math.pi * f / 6)), 0, 0))
        # cara: ojos un poco más grandes al darse cuenta; boca cerrada con sonrisita al rascarse
        for L in LADOS:
            esc = 1 + 0.07 * pp
            c.esc(f"ojo_{L}", f, (esc * (1 + 0.01 * B(f, 4)), 1.0, esc * (1 - 0.015 * B(f, 4))))
            sgn = 1 if L == "L" else -1
            c.loc(f"comisura_{L}", f, (-0.003 * g * sgn, 0.0, 0.006 * g - 0.003 * pp))
            c.loc(f"labio_sup_{L}", f, _suma(BOCA_CERRADA["labio_sup_lado"], (0, 0, -0.0008 * B(f, 6))))
            c.loc(f"labio_inf_{L}", f, _suma(BOCA_CERRADA["labio_inf_lado"], (0, 0.002 * pp, 0.0006 * B(f, 7))))
        c.loc("labio_sup", f, _suma(BOCA_CERRADA["labio_sup"], (0, 0.0015 * g, -0.0008 * B(f, 6))))
        c.loc("labio_inf", f, _suma(BOCA_CERRADA["labio_inf"], (0, 0.002 * g + 0.003 * pp, 0.0006 * B(f, 7))))
        c.q("quijada", f, Quaternion((1, 0, 0), rad(BOCA_CERRADA["quijada"] + 0.6 * B(f, 6))))
        c.q("lengua_1", f, Quaternion((1, 0, 0), rad(BOCA_CERRADA["lengua_1"] + 2 * B(f, 7))))
        c.q("lengua_2", f, Quaternion((1, 0, 0), rad(BOCA_CERRADA["lengua_2"] + 3 * B(f, 8))))
    # dedos: juguetean al ritmo (ola del índice al anular); la derecha se cierra a medio puño
    # para rascar con las uñas y en cada rasguño se encoge un poco más
    dedos_f = sorted(set(denso(0, 118, 3) + denso(118, 154, 1) + denso(154, n, 3)))
    for i, d in enumerate(DEDOS):
        for k in range(3):
            base = SUELTA[d][k]
            for f in dedos_f:
                ola = 5 * B(f, 8 + i * 1.5 + k)
                for L in LADOS:
                    cur = base + ola
                    if L == "R":
                        s = S(f)
                        extra = (12 * _rasguno(f) * (1 - 0.3 * k)) if d != "thumb" else 0.0
                        cur = cur * (1 - s) + (RASCA_DEDOS[d][k] + extra) * s
                    c.q(f"{d}_0{k + 1}_{L}", f, Quaternion((1, 0, 0), rad(cur)))
    # párpados: parpadeos, ojos entrecerrados de gusto, y abiertos de golpe al darse cuenta
    for f, cierra, sostiene, abre in P["parpadeos"]:
        c.parpadeo(f, cierra, sostiene, abre)
    for f, sup, inf in ((118, 0.0, 0.0), (128, -0.017, 0.006), (148, -0.019, 0.007), (155, -0.012, 0.004),
                        (158, 0.004, -0.004), (168, 0.002, -0.002), (178, 0.0, 0.0)):
        for L in LADOS:
            c.loc(f"ctl_parpado_sup_{L}", f, (0, 0, sup))
            c.loc(f"ctl_parpado_inf_{L}", f, (0, 0, inf))
    for k_, val in (("rig", 1.0), ("ik_pierna_L", 1.0), ("ik_pierna_R", 1.0), ("ik_brazo_L", 0.0), ("ik_brazo_R", 0.0)):
        c.prop("ctl_ajustes", k_, 0, val)
    poner_reposo(arm)
    return c.hornear(arm)


def _resolver_rasca(arm, rig, meta, normal, desde, rango, med):
    """Ángulos del brazo derecho (FK) que dejan las uñas de índice, medio y anular en
    `meta`, con el codo fuera de la mochila y lo menos torcido posible: castiga girar el
    antebrazo y ladear o doblar la muñeca (descenso por coordenadas sobre la pose quieta
    de ese cuadro)."""
    PB = arm.pose.bones
    for d in DEDOS:
        for k in range(3):
            PB[f"{d}_0{k + 1}_R"].rotation_quaternion = Quaternion((1, 0, 0), rad(RASCA_DEDOS[d][k]))

    # el cuerpo quieto en este cuadro y una muestra de la mano y los dedos, que se mueven
    # rígidos con su hueso (para castigar lo que se meta sin evaluar la malla cada vez)
    from mathutils.bvhtree import BVHTree
    co = med.coords()
    bvh = BVHTree.FromPolygons([Vector(q) for q in co], med.cuerpo)
    muestra = [i for i in med.muestra["R"] if not str(med.dom[i]).startswith("lower_arm")]
    huesos_m = [str(med.dom[i]) for i in muestra]
    B_ = arm.data.bones
    rel0 = {}
    for i, h in zip(muestra, huesos_m):
        rel0[i] = (PB[h].matrix.inverted() @ Vector(co[i]))

    def costo(x):
        qs, qc, qm = brazo(rig, x["sw"], x["ab"], x["gi"], x["co"], x["pr"], x["de"], x["fl"])
        for h, q in zip(("upper_arm_R", "lower_arm_R", "hand_R"), (qs, qc, qm)):
            PB[h].rotation_quaternion = espejo_q(q)
        bpy.context.view_layer.update()
        tips = [PB[f"{dd}_03_R"].tail for dd in ("index", "middle", "ring")]
        cen = sum(tips, Vector()) / 3
        codo = PB["lower_arm_R"].head
        moch = PB["mochila"].matrix.inverted() @ codo
        en_moch = abs(moch.x) < 0.18 and -0.02 < moch.z < 0.17 and -0.18 < moch.y < 0.18
        mete = 0.0
        for i, h in zip(muestra, huesos_m):
            v = PB[h].matrix @ rel0[i]
            hh = bvh.find_nearest(v, 0.05)
            if hh[0] is not None:
                d = (v - hh[0]).dot(hh[1])
                if d < -0.002:
                    mete = max(mete, -d - 0.002)
        return ((cen - meta).length * 100 + (25 if en_moch else 0) + mete * 400
                + 0.04 * abs(x["pr"] - 8) + 0.03 * abs(x["fl"] - 10) + 0.05 * abs(x["de"]) + 0.03 * abs(x["gi"] + 5))
    x = dict(desde)
    cb = costo(x)
    paso = dict(sw=10, ab=8, gi=10, co=15, pr=10, fl=12, de=8)
    for _ in range(18):
        mejoro = False
        for k in x:
            for sg in (1, -1):
                y = dict(x)
                y[k] = min(max(x[k] + sg * paso[k], rango[k][0]), rango[k][1])
                cy = costo(y)
                if cy < cb:
                    x, cb = y, cy
                    mejoro = True
        if not mejoro:
            paso = {k: v * 0.5 for k, v in paso.items()}
    costo(x)
    tips = [PB[f"{dd}_03_R"].tail for dd in ("index", "middle", "ring")]
    return x, ((sum(tips, Vector()) / 3) - meta).length


def idle_completo(arm=None, P=None, cuadro=136):
    """Hornea el Idle dos veces: la primera sin la rascada para tener la pose del cuerpo
    en plena rascada; sobre ella se buscan los ángulos del brazo con las uñas arriba y
    abajo en la pompa (que se mueve con la cadera), y la segunda los usa."""
    P = P or IDLE
    arm = arm or bpy.data.objects[ARM]
    rig = Rig(arm)
    idle(arm, P)
    mostrar("Idle")
    PB = arm.pose.bones
    bpy.context.scene.frame_set(cuadro)
    pose = {pb.name: pb.matrix_basis.copy() for pb in PB}
    Mh = PB["hips"].matrix @ arm.data.bones["hips"].matrix_local.inverted()
    ad = arm.animation_data
    acc = ad.action
    ad.action = None
    for nombre, M in pose.items():
        PB[nombre].matrix_basis = M
    PB["ctl_ajustes"]["ik_brazo_R"] = 0.0
    arm.update_tag()
    bpy.context.view_layer.update()
    normal = (Mh.to_3x3() @ Vector(P["trasero_normal"])).normalized()
    med = Medidor(arm)
    out = {}
    desde = P["rasca_desde"]
    rango = dict(RANGO_BRAZO)
    for nombre, dz in (("arriba", P["rasguno"][0]), ("abajo", P["rasguno"][1])):
        meta = Mh @ (Vector(P["trasero"]) + Vector((0, 0, dz))) + normal * P["despega"]
        x, err = _resolver_rasca(arm, rig, meta, normal, desde, rango, med)
        out[nombre] = x
        out[nombre + "_err_cm"] = round(err * 100, 2)
        desde = x
        rango["pr"] = (x["pr"] - 0.01, x["pr"] + 0.01)     # el mismo giro del antebrazo en los dos
    ad.action = acc
    poner_reposo(arm)
    idle(arm, P, rasca=out)
    return out


# ---------------------------------------------------------------- hablar

FORMAS = {
    "suelta": {"thumb": (8, 6, 4), "index": (14, 16, 10), "middle": (18, 20, 12), "ring": (22, 24, 14)},
    "abierta": {"thumb": (-6, -4, 0), "index": (-6, -4, -2), "middle": (-4, -4, -2), "ring": (-2, -2, 0)},
    "estirada": {"thumb": (-14, -8, -4), "index": (-14, -10, -6), "middle": (-12, -10, -6), "ring": (-10, -8, -4)},
    "puno": {"thumb": (15, 25, 30), "index": (70, 85, 55), "middle": (72, 88, 56), "ring": (74, 90, 58)},
    "medio": {"thumb": (10, 14, 12), "index": (30, 36, 24), "middle": (34, 40, 26), "ring": (38, 44, 28)},
    "uno": {"thumb": (18, 28, 30), "index": (-4, -2, 0), "middle": (68, 82, 52), "ring": (70, 84, 54)},
    "dos": {"thumb": (18, 28, 30), "index": (-4, -2, 0), "middle": (-4, -2, 0), "ring": (70, 84, 54)},
    "tres": {"thumb": (18, 28, 30), "index": (-4, -2, 0), "middle": (-4, -2, 0), "ring": (-2, -2, 0)},
}

# poses de brazo (del lado izquierdo; el derecho en espejo): swing, abre, giro, codo,
# prona (+ palma atrás / abajo, - palma al frente / arriba), desvia, flexiona.
# Todas dentro de lo que dobla y gira un brazo: el antebrazo gira hasta ~80°, la muñeca
# no se tuerce sobre su eje.
POSES = {
    "colgando": dict(sw=-3, ab=17, gi=-9, co=20, pr=10, de=0, fl=10),
    "explica": dict(sw=32, ab=22, gi=-18, co=78, pr=-60, de=4, fl=-12),
    "explica_baja": dict(sw=18, ab=20, gi=-12, co=58, pr=-48, de=2, fl=-6),
    "golpe": dict(sw=26, ab=20, gi=-12, co=66, pr=-5, de=-6, fl=14),
    "presenta": dict(sw=18, ab=40, gi=12, co=48, pr=-66, de=6, fl=-18),
    "arriba": dict(sw=55, ab=42, gi=5, co=42, pr=-62, de=4, fl=-14),
    "encoge": dict(sw=14, ab=36, gi=22, co=84, pr=-70, de=8, fl=-22),
    "pecho": dict(sw=40, ab=12, gi=-45, co=108, pr=-58, de=2, fl=16),    # la palma frente al pecho (encorvado se acerca)
    "cuenta_palma": dict(sw=22, ab=22, gi=-24, co=82, pr=-66, de=2, fl=-10),
    "cuenta_dedo": dict(sw=30, ab=22, gi=-30, co=92, pr=-28, de=-4, fl=6),
    "caido": dict(sw=-1, ab=20, gi=-6, co=16, pr=8, de=0, fl=16),
}


# poses junto al cuerpo: sin pasón al llegar (el rebote metía la mano en el pecho)
SIN_PASON = {"pecho"}


def _pose_brazo(p):
    return dict(POSES[p]) if isinstance(p, str) else dict(p)


def _forma(f):
    return FORMAS[f] if isinstance(f, str) else f


def _silabas(semilla, frases, minimo=4, maximo=7):
    """Sílabas de habla de mentira dentro de cada frase: (cuadro, vocal). Se escogen
    con una semilla fija (siempre igual) y la frase acaba en m (boca cerrada)."""
    rng = np.random.default_rng(semilla)
    vocales = ["a", "e", "o", "i", "u", "m"]
    pesos = np.array([0.34, 0.24, 0.18, 0.08, 0.06, 0.10])
    out = []
    for a, b in frases:
        f = float(a)
        while f < b - minimo:
            out.append((f, str(rng.choice(vocales, p=pesos))))
            f += float(rng.integers(minimo, maximo + 1))
        out.append((min(f, b), "m"))
    return out


# cómo se ve cada vocal: quijada (grados sobre la boca cerrada), labio de arriba (z),
# labios hacia el frente (y), comisuras (afuera, arriba) y cuánto se suelta el sello del
# labio de abajo (0 = sellado, 1 = suelto)
VOCALES = {
    "a": dict(q=24.0, sup=0.0055, frente=0.000, com=(0.002, 0.001), suelta=1.0),
    "e": dict(q=14.0, sup=0.0040, frente=-0.001, com=(0.005, 0.0025), suelta=0.9),
    "i": dict(q=9.0, sup=0.0030, frente=-0.001, com=(0.006, 0.003), suelta=0.8),
    "o": dict(q=19.0, sup=0.0030, frente=0.005, com=(-0.006, 0.000), suelta=1.0),
    "u": dict(q=8.0, sup=0.0015, frente=0.007, com=(-0.008, 0.000), suelta=0.7),
    "m": dict(q=0.0, sup=-0.0015, frente=0.000, com=(0.000, 0.000), suelta=0.0),
}


def hablar(nombre, G, arm=None):
    """Un clip de hablar en bucle a partir de su guion G (ver GUIONES): poses de los
    brazos (el codo llega 1.5 cuadros después, la mano 3 y los dedos 4, con un pasón
    al llegar), acentos (cabeceo, rebote y pecho), mirada, ánimo (encorvado, párpados,
    comisuras), boca por sílabas con los dos labios, parpadeos y hombros."""
    arm = arm or bpy.data.objects[ARM]
    rig = Rig(arm)
    n = G["n"]
    c = Clip(nombre, n, True)
    animo = G.get("animo", {})
    encorvado = animo.get("encorvado", 0.0)
    energia = animo.get("energia", 0.5)
    acentos = G.get("acentos", [])

    def acento(t, retraso=0.0, ancho=3.5):
        tot = 0.0
        for a in acentos:
            for k in (-n, 0, n):
                d = t - (a + k + retraso)
                if -2 < d < 14:
                    tot += math.exp(-((d - 2.5) / ancho) ** 2)
        return min(1.0, tot)
    peso = lambda t: math.sin(2 * math.pi * t / n + G.get("fase_peso", 0.0))
    # ---- brazos: por poses, con retraso por hueso y un pasón al llegar
    for lado in LADOS:
        lista = G[f"brazo_{lado}"]
        poses = [(f, _pose_brazo(p), forma) for f, p, forma in lista]
        junto = [isinstance(p, str) and p in SIN_PASON for _, p, _ in lista] + [False]
        if poses[0][0] != 0:
            raise ValueError("el guion de brazos empieza en 0")
        poses.append((n, poses[0][1], poses[0][2]))
        claves = []
        for i, (f, pa, forma) in enumerate(poses[:-1]):
            claves.append((f, pa))
            prev = poses[i - 1][1] if i > 0 else poses[-2][1]
            siguiente = poses[i + 1][0]
            if siguiente - f >= 9 and not junto[i]:
                # el pasón solo en lo que no acerca la mano al cuerpo ni gira el antebrazo
                pas = {k: pa[k] + (0.14 * (pa[k] - prev[k]) if k in ("sw", "co", "fl") else 0.0) for k in pa}
                claves.append((f + 3, pas))
                claves.append((f + 7, pa))
        for retraso, hueso in ((0.0, "upper_arm"), (1.5, "lower_arm"), (3.0, "hand")):
            for f, pa in claves:
                qs, qc, qm = brazo(rig, pa["sw"], pa["ab"], pa["gi"], pa["co"], pa["pr"], pa["de"], pa["fl"])
                q = {"upper_arm": qs, "lower_arm": qc, "hand": qm}[hueso]
                if lado == "R":
                    q = espejo_q(q)
                ff = (f + retraso) % n
                c.q(f"{hueso}_{lado}", ff, q)
        # dedos: la forma de cada pose, que llega 4 cuadros después, con una ola chica
        for f, pa, forma in poses[:-1]:
            F = _forma(forma)
            for i, d in enumerate(DEDOS):
                for k in range(3):
                    ff = (f + 4 + 0.8 * i + 0.6 * k) % n
                    c.q(f"{d}_0{k + 1}_{lado}", ff, Quaternion((1, 0, 0), rad(F[d][k])))
    # ---- cuerpo
    cuerpo_f = list(np.arange(0, n, 2))
    mira = G.get("mira", [(0, 0, 0)])

    def mirada(t):
        m_ = sorted(mira)
        xs = [f for f, _, _ in m_] + [m_[0][0] + n]
        vs = [(v, l_) for _, v, l_ in m_] + [(m_[0][1], m_[0][2])]
        t0 = t % n
        if t0 < xs[0]:
            t0 += n
        for i in range(len(xs) - 1):
            if xs[i] <= t0 <= xs[i + 1]:
                w = suave((t0 - xs[i]) / max(1e-6, xs[i + 1] - xs[i]))
                return tuple(vs[i][j] * (1 - w) + vs[i + 1][j] * w for j in range(2))
        return vs[0]
    hombros = G.get("hombros", [])

    def encoge(t):
        tot = 0.0
        for a, b, cuanto in hombros:
            tot += cuanto * _env(t, a, a + 6, b - 6, b)
        return tot
    suspiro = G.get("suspiro")
    for f in cuerpo_f:
        ac, ac2, ac4 = acento(f), acento(f, 2), acento(f, 4)
        sus = _env(f, *suspiro) if suspiro else 0.0
        en = encoge(f)
        x = 0.010 * peso(f)
        z = -0.014 - 0.010 * energia * ac - 0.012 * encorvado + 0.006 * sus + 0.004 * en
        c.loc("hips", f, rig.loc("hips", (x, 0.0, z)))
        c.q("hips", f, rig.de_mundo("hips", tronco(1.0 + 2.0 * energia * ac, 3 * math.sin(2 * math.pi * f / n),
                                                     2.0 * peso(f))))
        c.q("spine", f, rig.de_mundo("spine", tronco(1.0 + 3 * encorvado + 1.2 * ac2 - 2 * sus, -2 * math.sin(2 * math.pi * f / n),
                                                       -1.0 * peso(f - 6))))
        c.q("chest", f, rig.de_mundo("chest", tronco(-1.0 + 6 * encorvado + 2.0 * energia * ac2 - 4 * sus,
                                                       -3 * math.sin(2 * math.pi * f / n), -1.2 * peso(f - 10))))
        sq = 1 - 0.02 * energia * ac + 0.02 * sus
        c.esc("spine", f, (1 / math.sqrt(sq), sq, 1 / math.sqrt(sq)))
        vo, la = mirada(f)
        c.q("neck", f, rig.de_mundo("neck", tronco(2 * encorvado + 1.5 * ac2, 0.4 * vo, 0.4 * la)))
        # en los acentos la barbilla sube (enfatiza y deja ver la boca bajo el labio de arriba)
        c.q("head", f, rig.de_mundo("head", tronco(-3 + 5 * encorvado - 4.5 * ac4 - 3 * sus, 0.6 * vo,
                                                     0.6 * la + 2 * math.sin(2 * math.pi * (f - 12) / n))))
        c.q("mochila", f, rig.de_mundo("mochila", tronco(2.0 * energia * acento(f, 5), 0, 0)))
        for L in LADOS:
            sube = 7 * en - 3 * encorvado + 1.5 * ac2
            qh = Quaternion((1, 0, 0), rad(sube))
            c.q(f"shoulder_{L}", f, qh if L == "L" else espejo_q(qh))
            esc = 1 + 0.04 * energia * ac2 + animo.get("ojos_grandes", 0.0)
            c.esc(f"ojo_{L}", f, (esc, 1.0, esc * (1 - 0.02 * ac)))
    # ---- boca: sílabas de mentira dentro de las frases
    B = BOCA_CERRADA
    sil = _silabas(G.get("semilla", 1), G.get("frases", []))
    triste = animo.get("comisuras", 0.0)
    boca_f = {}
    abiertas = [(f, v) for f, v in sil]
    # claves: en cada sílaba la vocal a 45 % de su duración y casi cerrada al empezar
    for i, (f, v) in enumerate(abiertas):
        dur = (abiertas[i + 1][0] - f) if i + 1 < len(abiertas) else 5
        boca_f[f] = ("cons", None)
        boca_f[f + max(1.5, 0.45 * dur)] = ("voc", v)
    # boca cerrada entre frases
    for a, b in G.get("frases", []):
        boca_f.setdefault(a - 2, ("cerrada", None))
        boca_f.setdefault(b + 3, ("cerrada", None))
    for f in sorted(boca_f):
        tipo, v = boca_f[f]
        if tipo == "voc":
            V = VOCALES[v]
        elif tipo == "cons":
            V = dict(q=4.0, sup=0.001, frente=0.0, com=(0.0, 0.0), suelta=0.5)
        else:
            V = VOCALES["m"] | dict(sup=0.0)
        ff = f % n
        c.q("quijada", ff, Quaternion((1, 0, 0), rad(B["quijada"] + V["q"])))
        c.q("lengua_1", ff, Quaternion((1, 0, 0), rad(B["lengua_1"] + 0.9 * V["q"])))
        c.q("lengua_2", ff, Quaternion((1, 0, 0), rad(B["lengua_2"] + 0.6 * V["q"])))
        s_ = V["suelta"]
        inf = tuple(b0 * (1 - s_) for b0 in B["labio_inf"])
        inf_l = tuple(b0 * (1 - s_) for b0 in B["labio_inf_lado"])
        c.loc("labio_sup", ff, _suma(B["labio_sup"], (0, V["frente"], V["sup"])))
        c.loc("labio_inf", ff, _suma(inf, (0, V["frente"], 0)))
        for L in LADOS:
            sgn = 1 if L == "L" else -1
            c.loc(f"labio_sup_{L}", ff, _suma(B["labio_sup_lado"], (0, 0.7 * V["frente"], 0.8 * V["sup"])))
            c.loc(f"labio_inf_{L}", ff, _suma(inf_l, (0, 0.7 * V["frente"], 0)))
            cx, cz = V["com"]
            c.loc(f"comisura_{L}", ff, (-cx * sgn, 0.5 * V["frente"], cz + triste))
    # ---- párpados: parpadeos y, si el ánimo lo pide, caídos
    caidos = animo.get("parpados", 0.0)
    for f, cierra, sostiene, abre in G.get("parpadeos", []):
        c.parpadeo(f, cierra, sostiene, abre)
    if caidos:
        for L in LADOS:
            h = f"ctl_parpado_sup_{L}"
            k = c.k.get((h, "location"), {})
            for f in list(k):
                vals, it = k[f]
                k[f] = ((vals[0], vals[1], min(vals[2], -PARPADO * caidos) if vals[2] > -PARPADO * caidos else vals[2]), it)
            if not k:
                c.loc(h, 0, (0, 0, -PARPADO * caidos))
                c.largos.add((h, "location"))
    for k_, val in (("rig", 1.0), ("ik_pierna_L", 1.0), ("ik_pierna_R", 1.0), ("ik_brazo_L", 0.0), ("ik_brazo_R", 0.0)):
        c.prop("ctl_ajustes", k_, 0, val)
    poner_reposo(arm)
    return c.hornear(arm)


GUIONES = {
    # explica tranquilo: la derecha presenta con la palma arriba y marca el ritmo
    "Hablar": dict(
        n=150, semilla=11, frases=[(6, 64), (74, 132)],
        acentos=[12, 30, 44, 62, 82, 100, 118],
        brazo_R=[(0, "colgando", "suelta"), (10, "explica", "abierta"), (28, "golpe", "medio"), (40, "explica", "abierta"),
                 (58, "presenta", "estirada"), (78, "explica", "abierta"), (98, "golpe", "medio"),
                 (112, "explica_baja", "abierta"), (128, "colgando", "suelta")],
        brazo_L=[(0, "colgando", "suelta"), (46, "explica_baja", "abierta"), (72, "colgando", "suelta"),
                 (88, "explica_baja", "abierta"), (110, "colgando", "suelta")],
        mira=[(0, 0, 0), (40, 8, 3), (90, -6, -3), (130, 0, 0)],
        parpadeos=[(50, 2, 1, 4), (118, 2, 1, 4)],
        animo=dict(energia=0.5),
    ),
    # emocionado: las dos manos, gestos grandes, rebote y ojos abiertos
    "Hablar_Animado": dict(
        n=120, semilla=23, frases=[(4, 54), (62, 112)],
        acentos=[10, 22, 34, 48, 62, 74, 88, 100],
        brazo_R=[(0, "colgando", "suelta"), (8, "presenta", "estirada"), (24, "explica", "abierta"), (40, "arriba", "estirada"),
                 (58, "golpe", "medio"), (72, "presenta", "estirada"), (90, "explica", "abierta"), (104, "colgando", "suelta")],
        brazo_L=[(0, "colgando", "suelta"), (12, "presenta", "estirada"), (28, "explica", "abierta"), (42, "arriba", "estirada"),
                 (60, "golpe", "medio"), (76, "presenta", "estirada"), (94, "explica_baja", "abierta"), (106, "colgando", "suelta")],
        mira=[(0, 0, 0), (30, -5, 4), (60, 6, -3), (95, 0, 2)],
        parpadeos=[(36, 2, 0, 3), (96, 2, 1, 3)],
        animo=dict(energia=1.0, ojos_grandes=0.04),
        fase_peso=1.0,
    ),
    # la queja del desempleado: encorvado, se encoge de hombros, suspira, la mano al pecho
    "Hablar_Queja": dict(
        n=150, semilla=37, frases=[(8, 48), (78, 128)],
        acentos=[14, 30, 44, 84, 102, 120],
        brazo_R=[(0, "caido", "suelta"), (16, "encoge", "abierta"), (40, "caido", "suelta"), (68, "explica_baja", "suelta"),
                 (80, "pecho", "abierta"), (100, "encoge", "abierta"), (124, "caido", "suelta")],
        brazo_L=[(0, "caido", "suelta"), (18, "encoge", "abierta"), (42, "caido", "suelta"), (104, "encoge", "abierta"),
                 (126, "caido", "suelta")],
        hombros=[(14, 40, 1.0), (98, 124, 0.9)],
        suspiro=(52, 60, 66, 78),
        mira=[(0, 0, -3), (50, 6, -6), (90, -4, -2), (130, 0, -3)],
        parpadeos=[(62, 3, 2, 6), (132, 2, 1, 5)],
        animo=dict(energia=0.35, encorvado=1.0, parpados=0.28, comisuras=-0.004),
    ),
    # cuenta con los dedos: la izquierda con la palma arriba, la derecha va sacando dedos
    "Hablar_Cuenta": dict(
        n=150, semilla=53, frases=[(6, 40), (46, 78), (84, 132)],
        acentos=[14, 32, 54, 72, 90, 108],
        brazo_R=[(0, "colgando", "suelta"), (12, "cuenta_dedo", "uno"), (30, "cuenta_dedo", "uno"), (46, "cuenta_dedo", "dos"),
                 (64, "cuenta_dedo", "dos"), (80, "cuenta_dedo", "tres"), (100, "presenta", "estirada"),
                 (124, "colgando", "suelta")],
        brazo_L=[(0, "colgando", "suelta"), (10, "cuenta_palma", "abierta"), (96, "cuenta_palma", "abierta"),
                 (104, "presenta", "estirada"), (126, "colgando", "suelta")],
        mira=[(0, 0, 0), (20, -4, 5), (50, -4, -4), (82, -4, 5), (104, 6, 0), (130, 0, 0)],
        parpadeos=[(42, 2, 1, 4), (112, 2, 1, 4)],
        animo=dict(energia=0.6),
    ),
}


def hablar_todos(arm=None):
    return [hablar(nombre, G, arm).name for nombre, G in GUIONES.items()]


# ---------------------------------------------------------------- rayo

RAYO = dict(
    n=110,
    golpe=(0, 3),          # se pone tieso en estrella
    zap=(3, 32),           # vibra electrocutado
    cae=(32, 44),          # se apaga y cae sobre los pies
    mareo=(44, 76),        # se balancea mareado
    sacude=(76, 92),       # sacude la cabeza como perro
    tos=(92, 99),          # ¡cof!
    regresa=(99, 110),     # vuelve a pararse normal
    semilla=7,
)


def rayo(arm=None, P=None):
    """Le cae un rayo (de Skulley): se pone tieso en estrella y despega del piso, vibra
    electrocutado (todo tiembla a saltos de un cuadro a otro, los dedos tiesos y abiertos,
    los ojos saltones y parpadeando, la boca gritando), se apaga y cae sobre los pies con
    las rodillas dobladas, se marea en círculos con un párpado más caído que el otro,
    sacude la cabeza como perro, tose y regresa a pararse normal con cara de fastidio.
    No es ciclo: empieza y acaba en la postura relajada del Idle."""
    P = P or RAYO
    arm = arm or bpy.data.objects[ARM]
    rig = Rig(arm)
    n = P["n"]
    c = Clip("Rayo", n, False)
    rng = np.random.default_rng(P["semilla"])
    ruido = rng.uniform(0.55, 1.0, size=(n + 1, 16))

    def env(t, ab, entra=1.5, sale=3.0):
        a, b = ab
        return _env(t, a - entra, a, b - sale, b)
    # tieso: del reposo (cuadro 0) a la estrella en 2 cuadros, hasta que acaba el zap
    E = lambda t: _env(t, P["golpe"][0], P["golpe"][0] + 2, P["zap"][1] - 4, P["zap"][1])
    Z = lambda t: env(t, P["zap"], 1.0, 3.0)                              # vibración
    Ca = lambda t: env(t, (P["cae"][0] + 2, P["mareo"][1]), 6, 10)       # rodillas dobladas, flojo
    Ma = lambda t: env(t, P["mareo"], 6, 8)
    Sa = lambda t: env(t, P["sacude"], 3, 4)
    To = lambda t: _bump(t, (P["tos"][0] + P["tos"][1]) / 2, 2.2)
    Fa = lambda t: env(t, (P["sacude"][1], n + 20), 4, 1)                # fastidio al final

    def zig(t, k, amp):
        """Salto de un cuadro al otro (alterna signo), con amplitud un poco al azar."""
        i = int(round(t))
        return amp * (1 if i % 2 == 0 else -1) * ruido[min(i, n), k % 16]
    cuadros = list(range(0, P["cae"][1] + 1)) + list(range(P["cae"][1] + 2, n + 1, 2))
    if cuadros[-1] != n:
        cuadros.append(n)
    reposo = dict(sw=-3, ab=17, gi=-9, co=20, pr=10, de=0, fl=10)
    estrella = dict(sw=18, ab=102, gi=0, co=12, pr=-25, de=0, fl=-28)
    flojo = dict(sw=-4, ab=28, gi=-6, co=26, pr=8, de=0, fl=18)    # agachado, las manos cuelgan afuera de las rodillas
    for f in cuadros:
        e, z, ca, ma, sa, to, fa = E(f), Z(f), Ca(f), Ma(f), Sa(f), To(f), Fa(f)
        tz = f - P["zap"][0]
        # ---- cadera: despega en el golpe y vibra; cae agachado; círculos del mareo
        # en el aire las rodillas van un poco dobladas: la cadera sube 2 cm menos que los
        # pies (con la pierna estirada y los pies abiertos, el IK no alcanzaba)
        sube = 0.042 * e * (1 - 0.3 * suave((f - 20) / 12))
        x = zig(f, 0, 0.007) * z + 0.022 * ma * math.sin(2 * math.pi * (f - 44) / 22)
        y = zig(f, 1, 0.006) * z + 0.016 * ma * math.cos(2 * math.pi * (f - 44) / 22)
        zc = -0.014 + sube - 0.075 * ca - 0.018 * to + 0.003 * zig(f, 2, 1.0) * z
        c.loc("hips", f, rig.loc("hips", (x, y, zc)))
        c.q("hips", f, rig.de_mundo("hips", tronco(-6 * e + 6 * ca + zig(f, 3, 3) * z, zig(f, 4, 3) * z - 4 * ma * math.sin(2 * math.pi * (f - 44) / 22),
                                                     zig(f, 5, 3) * z + 5 * ma * math.sin(2 * math.pi * (f - 47) / 22))))
        c.q("spine", f, rig.de_mundo("spine", tronco(-7 * e + 6 * ca + 4 * to + zig(f, 6, 4) * z, zig(f, 7, 4) * z,
                                                       -3 * ma * math.sin(2 * math.pi * (f - 50) / 22))))
        c.q("chest", f, rig.de_mundo("chest", tronco(-8 * e + 9 * ca * (1 - 0.35 * ma) + 6 * to + zig(f, 8, 4) * z, zig(f, 9, 5) * z,
                                                       zig(f, 10, 4) * z - 4 * ma * math.sin(2 * math.pi * (f - 53) / 22))))
        sq = 1 + 0.06 * e - 0.07 * ca * (1 - ma * 0.5) + zig(f, 11, 0.025) * z - 0.05 * to
        c.esc("spine", f, (1 / math.sqrt(sq), sq, 1 / math.sqrt(sq)))
        # ---- cabeza: atrás en el golpe, tiembla, cae de lado, rueda en el mareo, sacude
        sacudida = 26 * sa * math.sin(2 * math.pi * (f - P["sacude"][0]) / 5) * (1 - 0.6 * suave((f - P["sacude"][0]) / 16))
        c.q("neck", f, rig.de_mundo("neck", tronco(-8 * e + 8 * ca * (1 - 0.5 * ma) + 4 * to + zig(f, 12, 4) * z, 0.4 * sacudida,
                                                     6 * ca * (1 - ma) + 5 * ma * math.sin(2 * math.pi * (f - 56) / 22))))
        # mareado la cabeza cuelga menos que al caer: que se le vea la cara (un párpado más caído)
        c.q("head", f, rig.de_mundo("head", tronco(-14 * e + 14 * ca * (1 - 0.75 * ma) + 8 * to - 4 * fa + zig(f, 13, 6) * z,
                                                     0.6 * sacudida + 6 * ma * math.cos(2 * math.pi * (f - 58) / 22),
                                                     zig(f, 14, 6) * z + 10 * ca * (1 - ma) + 9 * ma * math.sin(2 * math.pi * (f - 58) / 22) + 3 * fa)))
        c.q("mochila", f, rig.de_mundo("mochila", tronco(zig(f, 15, 7) * z + 6 * ca * (1 - ma), 0, zig(f, 3, 4) * z)))
        # ---- brazos: estrella tiesa que vibra, luego flojos, aletean al sacudirse
        for L, sg in (("L", 1), ("R", -1)):
            base = {k: reposo[k] * (1 - e - ca * (1 - e)) + estrella[k] * e + flojo[k] * ca * (1 - e) for k in reposo}
            # al sacudirse aletean solo hacia afuera (hacia adentro el pulgar pegaba en el muslo)
            base["ab"] += zig(f, 1 + (L == "R"), 7) * z + 8 * sa * (0.5 + 0.5 * math.sin(2 * math.pi * (f - P["sacude"][0] - 1) / 5))
            base["sw"] += zig(f, 3 + (L == "R"), 6) * z + 4 * ma * math.sin(2 * math.pi * (f - 44 + (6 if L == "R" else 0)) / 22)
            base["co"] += 8 * to
            qs, qc, qm = brazo(rig, base["sw"], base["ab"], base["gi"], base["co"], base["pr"], base["de"], base["fl"])
            if L == "R":
                qs, qc, qm = espejo_q(qs), espejo_q(qc), espejo_q(qm)
            c.q(f"upper_arm_{L}", f, qs)
            c.q(f"lower_arm_{L}", f, qc)
            c.q(f"hand_{L}", f, qm)
            qh = Quaternion((1, 0, 0), rad(10 * e - 6 * ca + zig(f, 6 + (L == "R"), 5) * z + 4 * to))
            c.q(f"shoulder_{L}", f, qh if L == "L" else espejo_q(qh))
            # dedos tiesos y abiertos en abanico (con el control del puño) mientras vibra
            c.e(f"ctl_puno_{L}", f, (-38 * e + 25 * ca * (1 - e) + zig(f, 8 + (L == "R"), 10) * z, 0, 26 * e))
        # ---- pies: despegan y tiemblan en el aire; caen y se quedan plantados
        for L, sg in (("L", 1), ("R", -1)):
            aire = max(0.0, 0.062 * e * (1 - 0.3 * suave((f - 20) / 12)) + 0.006 * zig(f, 9 + (L == "R"), 1.0) * z)
            abre = 0.035 * e
            # la punta baja en proporción a lo que el pie está en el aire (nunca toca el piso)
            punta = -8.0 * min(1.0, aire / 0.062)
            c.loc(f"ctl_pie_{L}", f, (-sg * abre, zig(f, 11 + (L == "R"), 0.01) * z, aire))
            c.e(f"ctl_pie_{L}", f, (punta, 0, sg * 10 * e))
            c.e(f"ctl_dedos_{L}", f, (0.75 * punta, 0, 0))
        # ---- cara: ojos saltones que tiemblan; boca gritando; floja en el mareo; tos; fastidio
        B = BOCA_CERRADA
        abre_boca = 34 * e + zig(f, 0, 5) * z + 10 * ca * (1 - 0.6 * fa) + 20 * to
        c.q("quijada", f, Quaternion((1, 0, 0), rad(B["quijada"] + max(0.0, abre_boca))))
        c.q("lengua_1", f, Quaternion((1, 0, 0), rad(B["lengua_1"] + 30 * e + zig(f, 2, 8) * z + 8 * ca)))
        c.q("lengua_2", f, Quaternion((1, 0, 0), rad(B["lengua_2"] + 25 * e + zig(f, 4, 10) * z)))
        suelta = min(1.0, e + 0.7 * ca + to)
        c.loc("labio_sup", f, _suma(B["labio_sup"], (0, 0, 0.008 * e + 0.004 * to)))
        c.loc("labio_inf", f, tuple(b0 * (1 - suelta) for b0 in B["labio_inf"]))
        for L in LADOS:
            sgn = 1 if L == "L" else -1
            c.loc(f"labio_sup_{L}", f, _suma(B["labio_sup_lado"], (0, 0, 0.007 * e)))
            c.loc(f"labio_inf_{L}", f, tuple(b0 * (1 - suelta) for b0 in B["labio_inf_lado"]))
            c.loc(f"comisura_{L}", f, (-0.007 * e * sgn, 0, -0.004 * e - 0.003 * ca * (1 - ma) - 0.004 * fa + zig(f, 5, 0.002) * z))
            ojo = 1 + 0.24 * e + zig(f, 7 + (L == "R"), 0.06) * z - 0.04 * ca
            c.esc(f"ojo_{L}", f, (ojo, 1.0, ojo * (1 + 0.05 * e)))
    # ---- párpados: parpadeo eléctrico en el zap, caídos y disparejos en el mareo,
    # parpadeos al sacudirse, entrecerrados de fastidio al final
    for L in LADOS:
        claves = {}
        for f in range(P["zap"][0], P["zap"][1], 2):
            cerrado = ruido[f, 6 + (L == "R")] > 0.82
            claves[f] = (-0.026 if cerrado else 0.004, 0.024 if cerrado else -0.004)
        caida = 0.62 if L == "L" else 0.38
        for f, sup, inf in ((P["cae"][0], -0.012, 0.004), (P["mareo"][0], -PARPADO * caida, 0.01 * caida),
                            (P["mareo"][1] - 4, -PARPADO * caida, 0.01 * caida), (P["sacude"][0] + 2, 0.0, 0.0),
                            (P["sacude"][0] + 6, -0.028, 0.026), (P["sacude"][0] + 8, 0.0, 0.0),
                            (P["sacude"][1] - 2, -0.028, 0.026), (P["sacude"][1], 0.0, 0.0),
                            (P["tos"][0] + 2, -0.026, 0.02), (P["tos"][1] + 1, -0.008, 0.003), (n, -0.009, 0.004)):
            claves[f] = (sup, inf)
        claves[0] = (0.0, 0.0)
        for f, (sup, inf) in sorted(claves.items()):
            c.loc(f"ctl_parpado_sup_{L}", f, (0, 0, sup))
            c.loc(f"ctl_parpado_inf_{L}", f, (0, 0, inf))
    # dedos en FK: sueltos (el puño los abre y los cierra)
    for i, d in enumerate(DEDOS):
        for k in range(3):
            for f in (0, n):
                c.q(f"{d}_0{k + 1}_L", f, Quaternion((1, 0, 0), rad(SUELTA[d][k])))
                c.q(f"{d}_0{k + 1}_R", f, Quaternion((1, 0, 0), rad(SUELTA[d][k])))
    for k_, val in (("rig", 1.0), ("ik_pierna_L", 1.0), ("ik_pierna_R", 1.0), ("ik_brazo_L", 0.0), ("ik_brazo_R", 0.0)):
        c.prop("ctl_ajustes", k_, 0, val)
    poner_reposo(arm)
    acc = c.hornear(arm)
    # las vibraciones van cuadro por cuadro: sin curva entre claves (si no, la Bézier las
    # suaviza y se pasa de largo entre un cuadro y el siguiente)
    zap = (P["golpe"][0], P["cae"][0])
    for fc in _fcurves(acc):
        for kp in fc.keyframe_points:
            if zap[0] <= kp.co.x <= zap[1]:
                kp.interpolation = "LINEAR"
        fc.update()
    return acc


# ---------------------------------------------------------------- gestos (Saludo, Encogerse, Risa, Sorpresa, Pensar)
#
# Clips sueltos (no ciclo) que salen del cuadro 0 del Idle y regresan a él. Se animan por
# claves de animador sobre los ángulos de cada articulación (brazo(): swing, abre, giro,
# codo, prona, desvía, flexiona; del lado izquierdo y en espejo para el derecho), con el
# codo 1.5 cuadros después del hombro, la mano 3 y los dedos 4 (seguimiento).

BOCAS = {
    "cerrada": dict(q=0.0, sup=0.0, frente=0.0, com=(0.0, 0.0), suelta=0.0),
    "sonrisa": dict(q=0.0, sup=0.0005, frente=-0.0005, com=(0.004, 0.006), suelta=0.0),
    "sonrisa_abierta": dict(q=11.0, sup=0.0045, frente=-0.001, com=(0.006, 0.0065), suelta=1.0),
    "risa": dict(q=27.0, sup=0.0065, frente=-0.001, com=(0.007, 0.0075), suelta=1.0),
    "risa_media": dict(q=13.0, sup=0.005, frente=-0.001, com=(0.0065, 0.007), suelta=1.0),
    "oo": dict(q=26.0, sup=0.0045, frente=0.006, com=(-0.008, 0.0), suelta=1.0),
    "puchero": dict(q=0.0, sup=-0.001, frente=0.004, com=(-0.001, -0.0065), suelta=0.0, inf_sube=0.003),
    "hmm": dict(q=0.0, sup=-0.0012, frente=0.006, com=(-0.006, 0.0), suelta=0.0, inf_sube=0.0015,
                com_L=(-0.002, 0.0055), com_R=(-0.007, -0.002)),
}


def _boca(c, f, forma, mezcla=None):
    """La boca en el cuadro f con una forma de BOCAS o VOCALES (o un dict)."""
    B = BOCA_CERRADA
    V = dict(forma) if isinstance(forma, dict) else dict(BOCAS.get(forma) or VOCALES[forma])
    c.q("quijada", f, Quaternion((1, 0, 0), rad(B["quijada"] + V["q"])))
    c.q("lengua_1", f + 0.5, Quaternion((1, 0, 0), rad(B["lengua_1"] + 0.9 * V["q"])))
    c.q("lengua_2", f + 1, Quaternion((1, 0, 0), rad(B["lengua_2"] + 0.6 * V["q"])))
    s_ = V["suelta"]
    sube = V.get("inf_sube", 0.0)
    inf = tuple(b0 * (1 - s_) for b0 in B["labio_inf"])
    inf_l = tuple(b0 * (1 - s_) for b0 in B["labio_inf_lado"])
    c.loc("labio_sup", f, _suma(B["labio_sup"], (0, V["frente"], V["sup"])))
    c.loc("labio_inf", f, _suma(inf, (0, V["frente"], sube)))
    for L in LADOS:
        sgn = 1 if L == "L" else -1
        c.loc(f"labio_sup_{L}", f, _suma(B["labio_sup_lado"], (0, 0.7 * V["frente"], 0.8 * V["sup"])))
        c.loc(f"labio_inf_{L}", f, _suma(inf_l, (0, 0.7 * V["frente"], 0.8 * sube)))
        cx, cz = V.get(f"com_{L}", V["com"])
        c.loc(f"comisura_{L}", f, (-cx * sgn, 0.5 * V["frente"], cz))


def _parpados(c, f, sup, inf=0.0, lados=LADOS):
    """Párpados: sup e inf de 0 (abiertos) a 1 (cierran del todo)."""
    for L in lados:
        c.loc(f"ctl_parpado_sup_{L}", f, (0, 0, -PARPADO * sup))
        c.loc(f"ctl_parpado_inf_{L}", f, (0, 0, PARPADO * inf))


def _ojos(c, f, esc, aplasta=0.0):
    for L in LADOS:
        c.esc(f"ojo_{L}", f, (esc * (1 + aplasta), 1.0, esc * (1 - aplasta)))


def _tr(c, rig, hueso, f, ad=0.0, vo=0.0, la=0.0):
    c.q(hueso, f, rig.de_mundo(hueso, tronco(ad, vo, la)))


def _cad(c, rig, f, x=0.0, y=0.0, z=-0.014):
    """La cadera desplazada en el mundo (el Idle la trae en z = -0.014)."""
    c.loc("hips", f, rig.loc("hips", (x, y, z)))


def _hombro(c, f, lado, sube=0.0, atras=0.0):
    q = Quaternion((0, 0, 1), rad(atras)) @ Quaternion((1, 0, 0), rad(sube))
    c.q(f"shoulder_{lado}", f, q if lado == "L" else espejo_q(q))


def _aplasta(c, f, sq):
    c.esc("spine", f, (1 / math.sqrt(sq), sq, 1 / math.sqrt(sq)))


def _brazo_claves(c, rig, lado, claves, n, lag=(0.0, 1.5, 3.0)):
    """claves: [(f, pose)] con pose = nombre de POSES o dict de ángulos; un dict puede
    traer `solo` (qué huesos) y `lag` propios."""
    for f, p in claves:
        pa = _pose_brazo(p)
        qs, qc, qm = brazo(rig, pa["sw"], pa["ab"], pa["gi"], pa["co"], pa["pr"], pa.get("de", 0.0), pa.get("fl", 0.0))
        if lado == "R":
            qs, qc, qm = espejo_q(qs), espejo_q(qc), espejo_q(qm)
        lg = pa.get("lag", lag)
        for hueso, q, r in (("upper_arm", qs, lg[0]), ("lower_arm", qc, lg[1]), ("hand", qm, lg[2])):
            if "solo" in pa and hueso not in pa["solo"]:
                continue
            c.q(f"{hueso}_{lado}", min(f + r, n - 1), q)


def _dedos_claves(c, lado, claves, n, retraso=4.0):
    for f, forma in claves:
        F = _forma(forma)
        for i, d in enumerate(DEDOS):
            for k in range(3):
                c.q(f"{d}_0{k + 1}_{lado}", min(f + retraso + 0.8 * i + 0.6 * k, n - 1),
                    Quaternion((1, 0, 0), rad(F[d][k])))


def _gesto_base(nombre, n, arm):
    """Clip suelto que sale del cuadro 0 del Idle y regresa a él."""
    rig = Rig(arm)
    c = Clip(nombre, n, False)
    i0 = _muestra(bpy.data.actions["Idle"], 0)
    for (h, r), v in i0.items():
        if h.startswith("ctl_parpado"):
            continue
        c.poner(h, r, 0, v)
        c.poner(h, r, n, v)
    _parpados(c, 0, 0, 0)
    _parpados(c, n, 0, 0)
    return rig, c


def _cierra_gesto(c, arm):
    for k, val in (("rig", 1.0), ("ik_pierna_L", 1.0), ("ik_pierna_R", 1.0), ("ik_brazo_L", 0.0), ("ik_brazo_R", 0.0)):
        c.prop("ctl_ajustes", k, 0, val)
    poner_reposo(arm)
    return c.hornear(arm)


def _mezcla(a, b, w):
    return {k: a[k] * (1 - w) + b[k] * w for k in a if k in b and isinstance(a[k], (int, float))}


# ---- saludo

# la mano a un lado de la cabeza con la palma al frente: el brazo casi horizontal y un
# poco al frente, el antebrazo para arriba (giro 65) sin girar sobre su eje (prona 0).
# La cabeza mide 66 cm de ancho y los brazos son cortos: la ola va siempre por fuera
# (el antebrazo inclinado hacia afuera, codo de 52 a 72°) y la mano la sigue con
# retraso, hacia afuera (el pulgar, que ve hacia la cabeza, se le metía).
OLA = dict(sw=35, ab=85, gi=65, co=72, pr=0, de=0, fl=-8)


def saludo(arm=None):
    """Ve a alguien: se asoma con los ojos grandes y un "¡ah!", toma impulso, sube la
    mano derecha en arco hasta junto a la cabeza y saluda cuatro veces (el antebrazo va y
    viene desde el codo, la mano latiguea detrás, el hombro sube y ayuda), con el cuerpo
    cargado a la izquierda, el talón derecho arriba, la cabeza ladeada hacia la mano, los
    ojos contentos y "¡ho-la!" dos veces. Baja el brazo, que se columpia atrás y adelante
    antes de quedar colgando."""
    arm = arm or bpy.data.objects[ARM]
    n = 84
    rig, c = _gesto_base("Saludo", n, arm)
    W = OLA
    # ---- brazo derecho
    claves = [(5, dict(sw=-8, ab=14, gi=-10, co=30, pr=12, de=-4, fl=16)),
              (10, dict(sw=35, ab=58, gi=30, co=70, pr=-4, de=-12, fl=-2)),
              (14, dict(W, sw=38, ab=90, co=62, de=-8, fl=-12))]
    extremos = [(17, "M"), (22.5, "A"), (28, "M"), (33.5, "A"), (39, "M"), (44.5, "A"), (50, "M"), (55.5, "A")]
    for t, cual in extremos:
        m = cual == "M"                                   # M: hacia la cabeza; A: hacia afuera
        claves.append((t - 1, dict(W, ab=84 if m else 88, solo=("upper_arm",), lag=(0, 0, 0))))
        claves.append((t, dict(W, co=72 if m else 52, pr=-5 if m else 5, solo=("lower_arm",), lag=(0, 0, 0))))
        claves.append((t + 2, dict(W, de=-1 if m else -24, fl=-10 if m else -5, solo=("hand",), lag=(0, 0, 0))))
    claves += [(59, dict(W, ab=84, co=72, de=0, fl=-6)),
               (63, dict(sw=30, ab=55, gi=30, co=66, pr=0, de=10, fl=12)),
               (68, dict(sw=-11, ab=21, gi=-10, co=18, pr=12, de=6, fl=18)),
               (73, dict(sw=3, ab=18, gi=-9, co=25, pr=10, de=-4, fl=8)),
               (78, dict(sw=-4, ab=17, gi=-9, co=21, pr=10, de=1, fl=11))]
    _brazo_claves(c, rig, "R", claves, n)
    dedos = [(4, "medio"), (10, "estirada")]
    for t, cual in extremos:
        dedos.append((t - 2, "estirada" if cual == "A" else "abierta"))
    dedos += [(58, "abierta"), (63, "suelta"), (67, "medio"), (74, "suelta")]
    _dedos_claves(c, "R", dedos, n, retraso=3.0)
    for t, cual in extremos:                              # el hombro sube y baja con cada ola
        _hombro(c, t, "R", sube=13 if cual == "M" else 10)
    _hombro(c, 14, "R", sube=12)
    _hombro(c, 62, "R", sube=4)
    _hombro(c, 67, "R", sube=-4)
    _hombro(c, 74, "R", sube=1.5)
    # ---- brazo izquierdo: suelto, se abre tantito para equilibrar y se mece con el cuerpo
    _brazo_claves(c, rig, "L", [(6, dict(sw=-6, ab=19, gi=-9, co=25, pr=10, de=0, fl=12)),
                                (14, dict(sw=-2, ab=26, gi=-9, co=31, pr=8, de=-7, fl=16)),
                                (30, dict(sw=-5, ab=23, gi=-9, co=27, pr=9, de=-2, fl=12)),
                                (46, dict(sw=-1, ab=25, gi=-9, co=30, pr=8, de=-5, fl=15)),
                                (61, dict(sw=-4, ab=22, gi=-9, co=26, pr=9, de=-1, fl=12)),
                                (70, dict(sw=0, ab=17, gi=-9, co=22, pr=10, de=2, fl=10))], n)
    _dedos_claves(c, "L", [(14, "medio"), (26, "suelta"), (38, "medio"), (50, "suelta"), (64, "medio"), (72, "suelta")], n)
    _hombro(c, 14, "L", sube=-3)
    _hombro(c, 62, "L", sube=-1)
    # ---- cuerpo: se asoma, toma impulso, se carga a la izquierda y rebota con cada ola
    _cad(c, rig, 6, 0.0, 0.0, -0.031)
    _cad(c, rig, 13, 0.014, 0.0, -0.016)
    for t, cual in extremos:
        _cad(c, rig, t + 1, 0.013, 0.0, -0.017 if cual == "A" else -0.023)
    _cad(c, rig, 61, 0.010, 0.0, -0.020)
    _cad(c, rig, 67, 0.0, 0.0, -0.027)
    _cad(c, rig, 74, 0.003, 0.0, -0.011)
    _tr(c, rig, "hips", 6, 3, 0, 0)
    _tr(c, rig, "hips", 14, -1, -3, 4)
    _tr(c, rig, "hips", 36, 0, -2, 4.5)
    _tr(c, rig, "hips", 56, 0, -3, 3.5)
    _tr(c, rig, "hips", 63, 1, 0, 1)
    _tr(c, rig, "hips", 69, 2, 0, -1)
    _tr(c, rig, "spine", 6, 3, 0, 0)
    _tr(c, rig, "spine", 15, -2, 3, -3)
    _tr(c, rig, "chest", 7, 2, 0, 0)
    _tr(c, rig, "chest", 16, -3, 4, -4)
    for t, cual in extremos:
        s = 1 if cual == "M" else -1
        _tr(c, rig, "spine", t + 1, -2, 3 + 1.0 * s, -3)
        _tr(c, rig, "chest", t + 1.5, -3, 4 + 1.5 * s, -4 - 0.8 * s)
        _tr(c, rig, "neck", t + 2, -1.5 + 1.0 * s, 1.5 * s, 3)
        _tr(c, rig, "head", t + 2.5, -5 + 2.0 * s, 2.0 * s, 8 + 2.5 * s)
        _tr(c, rig, "mochila", t + 3, 1.5 * s, 0, 0)
    _tr(c, rig, "spine", 62, 1, 0, 0)
    _tr(c, rig, "spine", 69, 2, 0, 0.5)
    _tr(c, rig, "chest", 63, 1, 0, 0)
    _tr(c, rig, "chest", 70, 2.5, 0, 0.5)
    _tr(c, rig, "neck", 3, -2, 0, 0)
    _tr(c, rig, "neck", 12, -1, 0, 3)
    _tr(c, rig, "neck", 64, 1.5, 0, 1)
    _tr(c, rig, "neck", 71, -1, 0, 0)
    _tr(c, rig, "head", 4, -7, 0, 0)
    _tr(c, rig, "head", 12, -4, 0, 7)
    _tr(c, rig, "head", 65, 2.5, 0, 2)
    _tr(c, rig, "head", 72, -2.5, 0, -1)
    _tr(c, rig, "mochila", 8, -3, 0, 0)
    _tr(c, rig, "mochila", 16, 4, 0, 0)
    _tr(c, rig, "mochila", 67, 3, 0, 0)
    _tr(c, rig, "mochila", 74, -2, 0, 0)
    for f, sq in ((6, 0.958), (14, 1.04), (20, 1.0), (67, 0.975), (74, 1.006)):
        _aplasta(c, f, sq)
    # el talón derecho sube mientras saluda (cargado en el izquierdo) y da golpecitos
    for f, b in ((8, 0), (14, 15), (25, 11), (36, 15), (47, 11), (57, 14), (63, 0), (66, 2), (69, 0)):
        c.e("ctl_bola_R", f, (b, 0, 0))
    c.e("ctl_dedos_R", 14, (4, 0, 0))
    c.e("ctl_dedos_R", 63, (0, 0, 0))
    # ---- cara: ojos grandes al verlo, "¡ho-la!" dos veces, ojos contentos, parpadeo
    _ojos(c, 3, 1.0)
    _ojos(c, 6, 1.09, -0.02)
    _ojos(c, 13, 1.0)
    _ojos(c, 20, 1.03)
    _ojos(c, 60, 1.0)
    _boca(c, 3, "cerrada")
    _boca(c, 6, "o")
    _boca(c, 10, "sonrisa")
    _boca(c, 14, "o")
    _boca(c, 18, "a")
    _boca(c, 22, "sonrisa_abierta")
    for t, cual in extremos[1:5]:
        _boca(c, t + 1, dict(BOCAS["sonrisa_abierta"], q=13 if cual == "A" else 9))
    _boca(c, 42, "o")
    _boca(c, 46, "a")
    _boca(c, 50, "sonrisa_abierta")
    _boca(c, 56, dict(BOCAS["sonrisa_abierta"], q=8))
    _boca(c, 61, "sonrisa")
    _boca(c, 76, dict(BOCAS["sonrisa"], com=(0.002, 0.003)))
    _parpados(c, 3, 0, 0)
    _parpados(c, 5, -0.12, -0.05)            # se abren de más al verlo
    _parpados(c, 12, 0, 0)
    _parpados(c, 19, 0.30, 0.20)             # contentos
    _parpados(c, 33, 0.30, 0.20)
    _parpados(c, 35, 1.0, 0.30)              # parpadeo
    _parpados(c, 36, 1.0, 0.30)
    _parpados(c, 40, 0.30, 0.20)
    _parpados(c, 56, 0.30, 0.20)
    _parpados(c, 64, 0.05, 0.0)
    return _cierra_gesto(c, arm)


# ---- manos que tocan el cuerpo: se buscan los ángulos sobre la pose de ese cuadro

def _resolver_mano(nombre, cuadro, lado, meta_fn, puntas, dedos, desde, rango, natural, holgura=0.010, normal=None,
                   azar=True, devuelve=None, cerca=None, peso_dist=100.0):
    """Ángulos del brazo `lado` (FK, en espejo si es el derecho) que llevan cada punta de
    `puntas` ([(hueso, "head"|"tail")]) a su meta (meta_fn(arm, med, coords) da una lista)
    sobre la pose del clip en `cuadro`, sin meter la mano en el cuerpo (castigo por lo que
    se meta más de `holgura`) y lo menos torcido posible (`natural`: {ángulo: (valor,
    peso)}). La punta ("palma", None) es el centro de la palma; `normal` (mundo), hacia
    dónde debe ver la palma."""
    arm = bpy.data.objects[ARM]
    rig = Rig(arm)
    mostrar(nombre)
    sc = bpy.context.scene
    sc.frame_set(cuadro)
    PB = arm.pose.bones
    pose = {pb.name: pb.matrix_basis.copy() for pb in PB}
    props = {k: PB["ctl_ajustes"][k] for k in ("rig", "ik_pierna_L", "ik_pierna_R", "ik_brazo_L", "ik_brazo_R")}
    ad = arm.animation_data
    acc = ad.action
    ad.action = None
    for nm, M in pose.items():
        PB[nm].matrix_basis = M
    for k, v in props.items():
        PB["ctl_ajustes"][k] = v
    F = _forma(dedos)
    for d in DEDOS:
        for k in range(3):
            q = Quaternion((1, 0, 0), rad(F[d][k]))
            PB[f"{d}_0{k + 1}_{lado}"].rotation_quaternion = q
    arm.update_tag()
    bpy.context.view_layer.update()
    med = Medidor(arm)
    co = med.coords()
    metas = meta_fn(arm, med, co)
    from mathutils.bvhtree import BVHTree
    bvh = BVHTree.FromPolygons([Vector(q) for q in co], med.cuerpo)
    muestra = list(med.muestra[lado])
    huesos_m = [str(med.dom[i]) for i in muestra]
    rel0 = {i: PB[h].matrix.inverted() @ Vector(co[i]) for i, h in zip(muestra, huesos_m)}

    def punto(hp, cual):
        if hp == "palma":
            h = PB[f"hand_{lado}"]
            return h.head + (PB[f"middle_01_{lado}"].head - h.head) * 0.75
        return getattr(PB[hp], cual)

    def lejos():
        return sum((punto(hp, cual) - m).length for (hp, cual), m in zip(puntas, metas)) / len(puntas)

    def tuerce():
        if normal is None:
            return 0.0
        return (Vector(PB[f"hand_{lado}"].matrix.col[2][:3]).normalized() - normal).length

    def poner(x):
        qs, qc, qm = brazo(rig, x["sw"], x["ab"], x["gi"], x["co"], x["pr"], x["de"], x["fl"])
        if lado == "R":
            qs, qc, qm = espejo_q(qs), espejo_q(qc), espejo_q(qm)
        for h, q in (("upper_arm", qs), ("lower_arm", qc), ("hand", qm)):
            PB[f"{h}_{lado}"].rotation_quaternion = q
        bpy.context.view_layer.update()

    def mete_de(x):
        poner(x)
        mete = 0.0
        for i, h in zip(muestra, huesos_m):
            v = PB[h].matrix @ rel0[i]
            hh = bvh.find_nearest(v, 0.06)
            if hh[0] is not None:
                d = (v - hh[0]).dot(hh[1])
                if d < -holgura:
                    mete = max(mete, -d - holgura)
        return mete

    def costo(x):
        mete = mete_de(x)
        c_ = lejos() * peso_dist + mete * 10 * max(500.0, peso_dist) + tuerce() * 4
        if cerca is not None:          # que no brinque de postura entre un cuadro y otro
            c_ += 0.04 * sum(abs(x[k] - cerca[k]) for k in x)
        for k, (v0, w) in natural.items():
            c_ += w * abs(x[k] - v0)
        return c_
    x = dict(desde)
    cb = costo(x)
    rng = np.random.default_rng(5)
    for _ in range(250 if azar else 0):        # arranques al azar (de una pose cercana no salía)
        y = {k: rango[k][0] + rng.random() * (rango[k][1] - rango[k][0]) for k in x}
        cy = costo(y)
        if cy < cb:
            x, cb = y, cy
    paso = dict(sw=10, ab=8, gi=10, co=15, pr=10, fl=12, de=8)
    for _ in range(22):
        mejoro = False
        for k in x:
            for sg in (1, -1):
                y = dict(x)
                y[k] = min(max(x[k] + sg * paso[k], rango[k][0]), rango[k][1])
                cy = costo(y)
                if cy < cb:
                    x, cb = y, cy
                    mejoro = True
        if not mejoro:
            paso = {k: v * 0.5 for k, v in paso.items()}
    mete = mete_de(x)
    err = lejos()
    # devuelve = (hueso, [puntas]): dónde quedaron esas puntas en el espacio de ese hueso
    locales = None
    if devuelve:
        M = PB[devuelve[0]].matrix.inverted()
        locales = [M @ punto(hp, cual) for hp, cual in devuelve[1]]
    ad.action = acc
    if acc.slots:
        ad.action_slot = acc.slots[0]
    poner_reposo(arm)
    sal = ({k: round(v, 2) for k, v in x.items()}, round(err * 100, 2), round(mete * 100, 2))
    return sal + (locales,) if devuelve else sal


def _punto_cabeza(arm, med, co, como):
    """Un punto de la cara en la pose actual: 'barbilla' = lo más bajo del frente de la
    cara (la quijada)."""
    dom = med.dom
    cab = np.array([d in ("head", "quijada") for d in dom])
    P = co[cab]
    if como == "barbilla":
        fr = P[P[:, 1] < np.percentile(P[:, 1], 12)]
        i = int(np.argmin(fr[:, 2]))
        return Vector(fr[i])
    raise ValueError(como)


def _punto_panza(arm, med, co, lado, x=0.05, afuera=0.015):
    """Un punto del frente de la panza (x hacia el lado de la mano), `afuera` de la piel."""
    hips = arm.pose.bones["hips"]
    sp = arm.pose.bones["spine"]
    centro = (hips.head + sp.tail) * 0.5
    sgn = 1 if lado == "L" else -1
    from mathutils.bvhtree import BVHTree
    bvh = BVHTree.FromPolygons([Vector(q) for q in co], med.cuerpo)
    o = centro + Vector((x * sgn, -0.4, 0.0))
    h = bvh.ray_cast(o, Vector((0, 1, 0)))
    return h[0] + Vector((0, -afuera, 0)) if h[0] is not None else centro + Vector((x * sgn, -0.12, 0))


def _punto_muslo(arm, med, co, lado, afuera=0.02, hacia_fuera=0.0):
    """El frente del muslo, a media pierna (corrido `hacia_fuera` a su lado), `afuera`
    de la piel."""
    pb = arm.pose.bones[f"upper_leg_{lado}"]
    m = pb.head + (pb.tail - pb.head) * 0.55 + Vector((hacia_fuera if lado == "L" else -hacia_fuera, 0, 0))
    from mathutils.bvhtree import BVHTree
    bvh = BVHTree.FromPolygons([Vector(q) for q in co], med.cuerpo)
    h = bvh.ray_cast(m + Vector((0, -0.4, 0)), Vector((0, 1, 0)))
    return h[0] + Vector((0, -afuera, 0)) if h[0] is not None else m + Vector((0, -0.08, 0))


# ---- encogerse

def encogerse(arm=None):
    """"¿Qué le vamos a hacer?": toma aire, sube los hombros hasta las orejas, abre los
    brazos con las palmas arriba y los dedos estirados, ladea la cabeza con cara de
    "meh" (puchero, ojos a medio cerrar, un parpadeo lento), se queda así meciéndose y
    suelta todo con un "pff": los hombros caen, el pecho se desinfla, la cabeza se va
    abajo y los brazos caen y se columpian antes de quedar colgando."""
    arm = arm or bpy.data.objects[ARM]
    n = 72
    rig, c = _gesto_base("Encogerse", n, arm)
    # las palmas arriba con los dedos hacia afuera y al frente: los codos pegados, los
    # antebrazos abiertos y girados casi todo lo que gira uno (con el antebrazo más arriba
    # la palma veía hacia adentro y parecía "¡alto!")
    sube = dict(sw=38, ab=18, gi=55, co=72, pr=-75, de=0, fl=-20)
    for L in LADOS:
        r = 0.0 if L == "R" else 0.8
        _brazo_claves(c, rig, L, [(5 + r, dict(sw=-3, ab=17, gi=-9, co=30, pr=12, de=0, fl=7)),
                                  (12 + r, dict(sube, ab=21, co=78, fl=-26)),
                                  (16 + r, dict(sube, ab=16, co=68)),
                                  (21 + r, sube),
                                  (30 + r, dict(sube, ab=20, co=75, de=5)),
                                  (37 + r, dict(sw=10, ab=30, gi=10, co=55, pr=-30, de=-6, fl=6)),
                                  (42 + r, dict(sw=-6, ab=24, gi=-9, co=16, pr=12, de=6, fl=20)),
                                  (48 + r, dict(sw=5, ab=16, gi=-9, co=24, pr=10, de=-5, fl=8)),
                                  (54 + r, dict(sw=-5, ab=18, gi=-9, co=20, pr=10, de=2, fl=13)),
                                  (61 + r, dict(sw=-2, ab=17, gi=-9, co=21, pr=10, de=0, fl=10))], n)
        _dedos_claves(c, L, [(5 + r, "medio"), (11 + r, "estirada"), (28 + r, "abierta"), (37 + r, "suelta"),
                             (43 + r, "medio"), (50 + r, "suelta")], n)
        _hombro(c, 6, L, sube=-3)
        _hombro(c, 13, L, sube=18)
        _hombro(c, 17, L, sube=14)
        _hombro(c, 22, L, sube=16)
        _hombro(c, 32, L, sube=15)
        _hombro(c, 39, L, sube=-6)
        _hombro(c, 45, L, sube=1.5)
        _hombro(c, 51, L, sube=-1)
    # cuerpo
    _cad(c, rig, 6, 0.0, 0.0, -0.026)
    _cad(c, rig, 13, -0.004, 0.0, -0.014)
    _cad(c, rig, 22, -0.005, 0.0, -0.017)
    _cad(c, rig, 32, -0.004, 0.0, -0.016)
    _cad(c, rig, 41, 0.004, 0.0, -0.030)
    _cad(c, rig, 49, 0.002, 0.0, -0.016)
    _cad(c, rig, 56, 0.0, 0.0, -0.019)
    _tr(c, rig, "hips", 6, 3, 0, 0)
    _tr(c, rig, "hips", 14, -2, 2, -2)
    _tr(c, rig, "hips", 32, -1, 1, -2.5)
    _tr(c, rig, "hips", 42, 4, 0, 0)
    _tr(c, rig, "hips", 52, 0.5, 0, 0)
    _tr(c, rig, "spine", 6, 3, 0, 0)
    _tr(c, rig, "spine", 14, -3, -2, 2)
    _tr(c, rig, "spine", 33, -2, -1.5, 2.5)
    _tr(c, rig, "spine", 43, 6, 0, 0)
    _tr(c, rig, "spine", 52, -1.5, 0, 0)
    _tr(c, rig, "chest", 7, 2, 0, 0)
    _tr(c, rig, "chest", 15, -5, -3, 3)
    _tr(c, rig, "chest", 34, -3, -2, 3)
    _tr(c, rig, "chest", 44, 9, 0, 0)
    _tr(c, rig, "chest", 53, -2, 0, 0)
    _tr(c, rig, "neck", 8, 2, 0, 0)
    _tr(c, rig, "neck", 16, 3, 0, 4)
    _tr(c, rig, "neck", 26, 2, 0, 6)
    _tr(c, rig, "neck", 35, 3, 0, 4)
    _tr(c, rig, "neck", 45, 6, 0, 0)
    _tr(c, rig, "neck", 55, -2, 0, 0)
    _tr(c, rig, "head", 8, 4, 0, 0)
    _tr(c, rig, "head", 17, 2, -4, 12)
    _tr(c, rig, "head", 24, 3, -2, 7)
    _tr(c, rig, "head", 30, 2, -3, 11)
    _tr(c, rig, "head", 36, 1, 0, 6)
    _tr(c, rig, "head", 46, 10, 0, 0)
    _tr(c, rig, "head", 57, -3, 0, 0)
    _tr(c, rig, "mochila", 9, 2, 0, 0)
    _tr(c, rig, "mochila", 17, -3, 0, 0)
    _tr(c, rig, "mochila", 45, 5, 0, 0)
    _tr(c, rig, "mochila", 52, -3, 0, 0)
    _tr(c, rig, "mochila", 58, 1, 0, 0)
    for f, sq in ((6, 0.965), (13, 1.035), (22, 1.02), (32, 1.02), (42, 0.95), (49, 1.01), (55, 0.995)):
        _aplasta(c, f, sq)
    # cara: "meh", parpadeo lento, "pff" al soltar
    _boca(c, 6, "cerrada")
    _boca(c, 14, "puchero")
    _boca(c, 30, dict(BOCAS["puchero"], com=(-0.002, -0.007)))
    _boca(c, 36, "puchero")
    _boca(c, 39, dict(VOCALES["u"], q=4.0, frente=0.009))
    _boca(c, 43, "cerrada")
    _boca(c, 56, dict(BOCAS["sonrisa"], com=(0.001, 0.002)))
    _parpados(c, 5, 0, 0)
    _parpados(c, 8, 0.5, 0.15)
    _parpados(c, 15, 0.38, 0.1)
    _parpados(c, 24, 0.38, 0.1)
    _parpados(c, 27, 1.0, 0.3)
    _parpados(c, 29, 1.0, 0.3)
    _parpados(c, 33, 0.40, 0.1)
    _parpados(c, 40, 0.55, 0.15)
    _parpados(c, 48, 0.2, 0.05)
    _parpados(c, 58, 0.0, 0.0)
    _ojos(c, 14, 0.98)
    _ojos(c, 42, 1.0, 0.03)
    _ojos(c, 50, 1.0)
    return _cierra_gesto(c, arm)


# ---- sorpresa

def sorpresa(arm=None):
    """¡Ah!: se agacha de golpe y parpadea, salta hacia atrás dando un paso con la pierna
    derecha (el peso se va con ella y la izquierda se arrastra), con los brazos arriba y
    las manos abiertas, ojos enormes y la boca en "o"; se queda tieso temblando (los ojos
    y las manos), parpadea dos veces, suelta el aire, sacude la cabeza, regresa el pie y se
    acomoda."""
    arm = arm or bpy.data.objects[ARM]
    n = 66
    rig, c = _gesto_base("Sorpresa", n, arm)
    pie = Pie(rig)
    arriba = dict(sw=30, ab=78, gi=55, co=48, pr=-15, de=-10, fl=-22)
    tieso = dict(sw=28, ab=70, gi=50, co=58, pr=-18, de=-6, fl=-24)
    for L in LADOS:
        r = 0.0 if L == "L" else 0.6
        claves = [(4 + r, dict(sw=-4, ab=18, gi=-9, co=30, pr=12, de=0, fl=10)),
                  (8 + r, dict(arriba, ab=86, co=40, fl=-28)),
                  (12 + r, arriba),
                  (15 + r, dict(tieso, ab=64, co=66)),
                  (19 + r, tieso)]
        # tiembla: a saltos de un cuadro a otro, cada vez menos
        for i, f in enumerate(range(21, 33, 2)):
            a = 3.0 * (1 - i / 6)
            claves.append((f + r, dict(tieso, ab=tieso["ab"] + a, co=tieso["co"] - a, lag=(0, 0.5, 1.0))))
            claves.append((f + 1 + r, dict(tieso, ab=tieso["ab"] - a, co=tieso["co"] + a, lag=(0, 0.5, 1.0))))
        claves += [(36 + r, dict(tieso, ab=60, co=60)),
                   (42 + r, dict(sw=8, ab=30, gi=10, co=40, pr=0, de=8, fl=14)),
                   (47 + r, dict(sw=-7, ab=19, gi=-9, co=18, pr=12, de=4, fl=16)),
                   (53 + r, dict(sw=3, ab=17, gi=-9, co=24, pr=10, de=-3, fl=9))]
        _brazo_claves(c, rig, L, claves, n)
        _dedos_claves(c, L, [(3 + r, "medio"), (7 + r, "estirada"), (36 + r, "abierta"), (42 + r, "suelta"),
                             (47 + r, "medio"), (54 + r, "suelta")], n, retraso=2.0)
        _hombro(c, 5, L, sube=-4)
        _hombro(c, 9, L, sube=14)
        _hombro(c, 14, L, sube=8)
        _hombro(c, 19, L, sube=11)
        _hombro(c, 36, L, sube=9)
        _hombro(c, 42, L, sube=-4)
        _hombro(c, 49, L, sube=1)
    # las piernas: del susto da un paso atrás con la derecha y el peso se va con ella, la
    # izquierda se arrastra tantito; pasado el susto regresa el pie y se acomoda (Oscar,
    # 2026-11-28: el brinco con los dos pies se veía tieso)
    PR = [(0, (0, 0, 0), 0, 0, 0), (5, (0, 0, 0), 0, 0, 0), (6.5, (0, 0, 0), 0, 18, 0),
          (8.5, (0.014, -0.09, 0.085), -14, 0, 10), (11, (0.022, -0.175, None), -8, 0, 0), (12, (0.022, -0.175, 0), 0, 0, 0),
          (38, (0.022, -0.175, 0), 0, 0, 0), (40, (0.022, -0.175, 0), 0, 14, 0), (43, (0.012, -0.085, 0.05), -8, 0, 5),
          (46, (0, 0, None), -4, 0, 0), (47, (0, 0, 0), 0, 0, 0), (n, (0, 0, 0), 0, 0, 0)]
    PL = [(0, (0, 0, 0), 0, 0, 0), (8, (0, 0, 0), 0, 0, 0), (9.5, (0, 0, 0), 0, 12, 0), (11.5, (-0.004, -0.03, 0.03), -6, 0, 4),
          (13.5, (-0.006, -0.05, None), -3, 0, 0), (14.5, (-0.006, -0.05, 0), 0, 0, 0),
          (47, (-0.006, -0.05, 0), 0, 0, 0), (49, (-0.006, -0.05, 0), 0, 12, 0), (51.5, (-0.002, -0.02, 0.03), -5, 0, 3),
          (54, (0, 0, None), -2, 0, 0), (55, (0, 0, 0), 0, 0, 0), (n, (0, 0, 0), 0, 0, 0)]
    agacha = lambda t: _bump(t, 5, 1.6)
    estira = lambda t: _bump(t, 9, 1.8)
    cae = lambda t: _bump(t, 14, 2.4)
    tiembla = lambda t: _env(t, 19, 21, 30, 33)
    for f in range(1, n):
        locR, pxR, bolaR, ddR = _interp_pierna(PR, f, pie)
        locL, pxL, bolaL, ddL = _interp_pierna(PL, f, pie)
        atras = -min(0.0, locR[1]) / 0.175                   # qué tan atrás va el pie derecho
        x = -0.014 * atras
        y = 0.07 * atras - 0.3 * min(0.0, locL[1]) * 0.1
        z = (-0.014 - 0.03 * agacha(f) + 0.016 * estira(f) - 0.032 * cae(f) - 0.022 * atras
             + 0.0035 * math.sin(f * 2.9) * tiembla(f) - 0.014 * _bump(f, 42, 3) - 0.008 * _bump(f, 50, 3))
        _cad(c, rig, f, x, y, z)
        _tr(c, rig, "hips", f, 6 * agacha(f) - 4 * estira(f) + 5 * cae(f) - 3 * atras, -9 * atras, 3 * atras)
        c.loc("ctl_pie_R", f, espejo_v(Vector(locR)), "LINEAR")
        c.e("ctl_pie_R", f, (pxR, 0, 0), "LINEAR")
        c.e("ctl_bola_R", f, (bolaR, 0, 0), "LINEAR")
        c.e("ctl_dedos_R", f, (ddR, 0, 0), "LINEAR")
        c.loc("ctl_pie_L", f, Vector(locL), "LINEAR")
        c.e("ctl_pie_L", f, (pxL, 0, 0), "LINEAR")
        c.e("ctl_bola_L", f, (bolaL, 0, 0), "LINEAR")
        c.e("ctl_dedos_L", f, (ddL, 0, 0), "LINEAR")
    for L in LADOS:
        c.loc(f"ctl_pie_{L}", n, (0, 0, 0))
        for h in ("ctl_pie_", "ctl_bola_", "ctl_dedos_"):
            c.e(f"{h}{L}", n, (0, 0, 0))
    for h, ks in (("spine", ((5, 5), (10, -5), (15, 4), (20, -3), (42, 4), (50, -1))),
                  ("chest", ((6, 6), (10, -7), (16, 5), (21, -4), (43, 6), (51, -1.5))),
                  ("neck", ((6, 5), (11, -5), (16, 4), (22, -3), (44, 5), (52, -1))),
                  ("head", ((7, 8), (11, -10), (17, 6), (22, -7), (45, 6), (53, -2))),
                  ("mochila", ((8, -5), (12, 6), (17, -6), (23, 3), (46, 4), (54, -2)))):
        for f, a in ks:
            _tr(c, rig, h, f, a, 0, 0)
    # la sacudida de cabeza al reaccionar
    for f, vo in ((44, 0), (46, 10), (48.5, -9), (51, 6), (53.5, -3), (56, 0)):
        _tr(c, rig, "head", f, 4 if f < 50 else 0, vo, 0)
    # el temblor de la cabeza
    for i, f in enumerate(range(21, 33, 2)):
        a = 2.0 * (1 - i / 6)
        _tr(c, rig, "head", f + 0.5, -7 + a, a, 0)
        _tr(c, rig, "head", f + 1.5, -7 - a, -a, 0)
    for f, sq in ((5, 0.93), (10, 1.09), (12, 1.04), (15, 0.92), (19, 1.04), (24, 1.0), (41, 0.96), (48, 1.01)):
        _aplasta(c, f, sq)
    # cara
    _boca(c, 3, "cerrada")
    _boca(c, 6, dict(BOCAS["cerrada"], com=(-0.002, -0.002)))
    _boca(c, 9, "oo")
    _boca(c, 15, dict(BOCAS["oo"], q=20))
    _boca(c, 19, "oo")
    _boca(c, 34, dict(BOCAS["oo"], q=18))
    _boca(c, 40, dict(VOCALES["u"], q=5, frente=0.008))
    _boca(c, 45, "cerrada")
    _boca(c, 56, dict(BOCAS["sonrisa"], com=(0.001, 0.002)))
    _parpados(c, 2, 0, 0)
    _parpados(c, 4, 0.9, 0.3)
    _parpados(c, 6, 0.2, 0.05)
    _parpados(c, 9, -0.2, -0.08)
    _parpados(c, 28, -0.2, -0.08)
    _parpados(c, 29.5, 1.0, 0.3)
    _parpados(c, 31, -0.15, -0.05)
    _parpados(c, 32.5, 1.0, 0.3)
    _parpados(c, 34, -0.1, -0.04)
    _parpados(c, 42, 0.15, 0.05)
    _parpados(c, 52, 0.0, 0.0)
    _ojos(c, 4, 0.95, 0.04)
    _ojos(c, 9, 1.2, -0.03)
    _ojos(c, 15, 1.12, 0.05)
    _ojos(c, 19, 1.18)
    for i, f in enumerate(range(21, 33, 2)):
        a = 0.03 * (1 - i / 6)
        _ojos(c, f, 1.18 + a)
        _ojos(c, f + 1, 1.18 - a)
    _ojos(c, 36, 1.15)
    _ojos(c, 46, 1.0)
    return _cierra_gesto(c, arm)


# ---- risa

RISA = dict(
    n=150,                          # 5 s
    capta=(4, 12, 18, 26),          # le cae el veinte: inhala, sonrisita, los hombros suben
    atras=(22, 30, 50, 58),         # primera ráfaga echando la cabeza y el pecho atrás
    doblado=(56, 66, 106, 122),     # segunda ráfaga, doblado de risa
    vaiven=(30, 40, 110, 126),      # se mece de lado a lado mientras se ríe
    # cada "ja": (cuadro, fuerza). Ráfagas de ritmo irregular, como una risa de verdad: se
    # acelera, para a tomar aire y vuelve más fuerte
    jas=((30, 0.8), (35, 1.0), (40, 0.95), (46, 0.85), (52, 0.6),
         (64, 1.0), (69, 1.0), (74, 0.9), (79, 1.0), (85, 1.0), (91, 0.9), (98, 0.8), (105, 0.6),
         (121, 0.4), (128, 0.3)),
    aire=(55, 61),                  # toma aire entre ráfagas
    palmadas=(69, 79, 91),          # la mano derecha se palmea la rodilla
    pisoton=85,
    suspiro=138,
)


def _golpe_ja(u):
    """Forma de un "ja" (u = cuadros desde el golpe): empuja en 1.5 cuadros, regresa con
    un rebote (pasa al otro lado y se asienta)."""
    if u < -0.5:
        return 0.0
    if u < 1.5:
        return suave((u + 0.5) / 2.0)
    v = u - 1.5
    return math.exp(-v / 2.4) * math.cos(v * 0.62)


# ---- piernas de la risa (cada pie: (cuadro, (afuera, adelante, arriba), punta, talón, dedos);
# "afuera" hacia su lado; se interpolan suave entre claves). Oscar, 2026-11-28: "dale intención
# a las piernas": trastabilla hacia atrás al echarse para atrás, regresa el pie, y doblado
# levanta la rodilla para palmeársela y pisa fuerte, con el peso en la otra pierna.

def _pierna_risa(P):
    tr = (31, 34, 37.5, 39)                   # trastabilla: talón, en el aire, punta, plano
    R = [(0, (0, 0, 0), 0, 0, 0), (tr[0] - 2, (0, 0, 0), 0, 0, 0), (tr[0], (0, 0, 0), 0, 18, 0),
         (tr[1], (0.012, -0.055, 0.06), -14, 0, 10), (tr[2], (0.016, -0.105, None), -8, 0, 0),
         (tr[3], (0.016, -0.105, 0), 0, 0, 0),
         (53, (0.016, -0.105, 0), 0, 0, 0), (55, (0.016, -0.105, 0), 0, 16, 0),
         (57.5, (0.01, -0.05, 0.05), -10, 0, 6), (60, (0, 0, None), -5, 0, 0), (61, (0, 0, 0), 0, 0, 0)]
    for ts in P["palmadas"]:
        # la rodilla sube a encontrar la mano y el pie baja de un pisotón
        R += [(ts - 4.5, (0, 0.01, 0), 0, 0, 0), (ts - 3, (0, 0.01, 0), 0, 18, 0),
              (ts - 1, (0.02, 0.08, 0.19), -16, 0, 10), (ts + 0.5, (0.022, 0.09, 0.215), -18, 0, 12),
              (ts + 3, (0.012, 0.045, 0.08), -10, 0, 6), (ts + 4.5, (0.004, 0.012, None), -4, 0, 0),
              (ts + 5.5, (0, 0.01, 0), 0, 0, 0)]
    R += [(110, (0, 0.01, 0), 0, 0, 0), (112, (0, 0.01, 0), 0, 14, 0), (114.5, (0.006, 0.006, 0.035), -6, 0, 4),
          (117, (0, 0, None), -3, 0, 0), (118, (0, 0, 0), 0, 0, 0), (P["n"], (0, 0, 0), 0, 0, 0)]
    # el izquierdo: se acomoda al trastabillar y al enderezarse
    L = [(0, (0, 0, 0), 0, 0, 0), (35, (0, 0, 0), 0, 0, 0), (37, (0, 0, 0), 0, 12, 0),
         (39.5, (-0.004, -0.03, 0.03), -6, 0, 4), (42, (-0.006, -0.05, None), -4, 0, 0), (43, (-0.006, -0.05, 0), 0, 0, 0),
         (58, (-0.006, -0.05, 0), 0, 0, 0), (60, (-0.006, -0.05, 0), 0, 12, 0), (62.5, (0.0, -0.02, 0.035), -6, 0, 4),
         (65, (0.006, 0.0, None), -3, 0, 0), (66, (0.006, 0.0, 0), 0, 0, 0),
         (103, (0.006, 0.0, 0), 0, 0, 0), (105, (0.006, 0.0, 0), 0, 13, 0), (107.5, (0.004, 0.015, 0.04), -6, 0, 4),
         (110, (0, 0.005, None), -3, 0, 0), (111, (0, 0.005, 0), 0, 0, 0), (P["n"], (0, 0, 0), 0, 0, 0)]
    return R, L


def _interp_pierna(claves, t, pie):
    """Pose del pie en t (suave entre claves). z None = la punta toca el piso."""
    for i in range(len(claves) - 1):
        a, b = claves[i], claves[i + 1]
        if a[0] <= t <= b[0]:
            w = suave((t - a[0]) / max(1e-6, b[0] - a[0]))
            break
    else:
        a = b = claves[-1]
        w = 0.0

    def z_de(k):
        if k[1][2] is not None:
            return k[1][2]
        return -pie.bajo_apoyado(k[2], k[4])
    loc = [a[1][j] * (1 - w) + b[1][j] * w for j in range(2)] + [z_de(a) * (1 - w) + z_de(b) * w]
    px, bola, dd = (a[2] * (1 - w) + b[2] * w, a[3] * (1 - w) + b[3] * w, a[4] * (1 - w) + b[4] * w)
    # que nada baje del piso entre claves
    bajo = loc[2] + pie.bajo_apoyado(px, dd) if bola < 1 else loc[2]
    if bajo < 0:
        loc[2] -= bajo
    return loc, px, bola, dd


def risa(arm=None, P=None):
    """Le da risa de verdad: le cae el veinte (inhala, sonrisita, los hombros suben), una
    primera ráfaga echando la cabeza atrás, toma aire, y una segunda doblado hacia adelante
    con las rodillas dobladas, palmeándose la rodilla y pateando el piso. Cada "ja" es un
    golpe grande que recorre el cuerpo en cadena (cadera, columna, pecho, cuello, cabeza),
    con los hombros sacudiéndose, la cabeza cabeceando y rebotando (doblado, la barbilla
    sube y se le ve la cara), la boca abriéndose y las rodillas cediendo; el ritmo es
    irregular, y todo el rato se mece de lado a lado. Se endereza con dos risitas, suspira
    y regresa al Idle. (Oscar, 2026-11-28: la anterior se quedaba quieta doblada con
    brinquitos y se veía tiesa.)"""
    P = P or RISA
    arm = arm or bpy.data.objects[ARM]
    n = P["n"]
    rig, c = _gesto_base("Risa", n, arm)
    pie = Pie(rig)
    Ca = lambda t: _env(t, *P["capta"])
    At = lambda t: _env(t, *P["atras"])
    Do = lambda t: _env(t, *P["doblado"])
    Va = lambda t: _env(t, *P["vaiven"])
    Ai = lambda t: _env(t, P["aire"][0], P["aire"][0] + 3, P["aire"][1] - 2, P["aire"][1] + 2)
    Su = lambda t: _bump(t, P["suspiro"], 5.0)

    def ja(t, r=0.0):
        return sum(I * _golpe_ja(t - r - f0) for f0, I in P["jas"])

    def lado(t):
        return math.sin(2 * math.pi * (t - 30) / 44) * Va(t)

    def palmada(t):
        # 1 en el golpe en la rodilla; baja en 2 cuadros y sube en 5
        s = 0.0
        for f0 in P["palmadas"]:
            u = t - f0
            if -2.5 <= u <= 0:
                s = max(s, suave((u + 2.5) / 2.5))
            elif 0 < u <= 5:
                s = max(s, 1 - suave(u / 5))
        return s
    PR, PL = _pierna_risa(P)
    for f in range(1, n):
        ca, at, do, va, ai = Ca(f), At(f), Do(f), Va(f), Ai(f)
        lx = lado(f)
        locR, pxR, bolaR, ddR = _interp_pierna(PR, f, pie)
        locL, pxL, bolaL, ddL = _interp_pierna(PL, f, pie)
        wR = min(1.0, max(0.0, locR[2] / 0.12))      # qué tanto va levantado cada pie
        wL = min(1.0, max(0.0, locL[2] / 0.05))
        # ---- cadera: se mece, cede en cada "ja" (rodillas), baja y se va atrás doblado;
        # con un pie arriba el peso se va al otro (y esa rodilla carga); al trastabillar se
        # va atrás con el pie
        x = 0.012 * lx + 0.03 * wR - 0.012 * wL
        z = (-0.014 + 0.004 * ca + 0.003 * at - 0.04 * do + 0.006 * ai - 0.016 * ja(f) - 0.006 * Su(f)
             - 0.012 * wR - 0.006 * wL + 0.13 * min(0.0, locR[1]) + 0.08 * min(0.0, locL[1]))
        y = 0.004 * at + 0.034 * do + 0.006 * ja(f) - 0.2 * min(0.0, locR[1]) - 0.1 * min(0.0, locL[1])
        _cad(c, rig, f, x, y, z)
        _tr(c, rig, "hips", f, 1 - 4 * at + 14 * do + 3 * ja(f) - 4 * wR, 6 * lado(f - 3) + 5 * wR, 4 * lx - 6 * wR + 4 * wL)
        # ---- pies (con el talón del lado contrario al vaivén levantado cuando no hacen otra cosa)
        planta_L = 0.0 if (locL[2] > 1e-4 or bolaL > 0.5) else max(0.0, -lx) * 9
        planta_R = 0.0 if (locR[2] > 1e-4 or bolaR > 0.5 or wL > 0) else max(0.0, lx) * 9
        c.loc("ctl_pie_R", f, espejo_v(Vector(locR)), "LINEAR")
        c.e("ctl_pie_R", f, (pxR, 0, 0), "LINEAR")
        c.e("ctl_bola_R", f, (bolaR + planta_R, 0, 0), "LINEAR")
        c.e("ctl_dedos_R", f, (ddR, 0, 0), "LINEAR")
        c.loc("ctl_pie_L", f, Vector(locL), "LINEAR")
        c.e("ctl_pie_L", f, (pxL, 0, 0), "LINEAR")
        c.e("ctl_bola_L", f, (bolaL + planta_L, 0, 0), "LINEAR")
        c.e("ctl_dedos_L", f, (ddL, 0, 0), "LINEAR")
        # ---- la cadena: cada uno empuja un poco después y rebota con su propio retraso
        _tr(c, rig, "spine", f, 2 * ca - 6 * at + 12 * do + 5 * ja(f, 1) - 2 * ai, -3 * lado(f - 6), -2 * lado(f - 4))
        _tr(c, rig, "chest", f, -3 * ca - 11 * at + 14 * do + 9 * ja(f, 2) - 5 * ai - 3 * Su(f), -5 * lado(f - 9), -3 * lado(f - 7))
        _aplasta(c, f, 1 + 0.02 * ca + 0.02 * ai - 0.05 * ja(f, 1) + 0.02 * Su(f))
        _tr(c, rig, "neck", f, -2 * ca - 6 * at - 6 * do + 5 * ja(f, 3), 3 * lado(f - 11), 2 * lado(f - 10))
        # la cabeza cabecea en cada "ja" y rebota; doblado, la barbilla sube (se le ve la cara)
        _tr(c, rig, "head", f, -3 * ca - 16 * at - 30 * do - 4 * ai + 12 * ja(f, 4) + 4 * Su(f),
            5 * lado(f - 13), 7 * lado(f - 12) + 3 * ca)
        _tr(c, rig, "mochila", f, 6 * ja(f, 5) - 3 * at + 4 * Do(f - 6), 0, -3 * lado(f - 8))
        for L in LADOS:
            _hombro(c, f, L, sube=8 * ca + 13 * ja(f, 1 + 0.6 * (L == "R")) + 4 * ai - 3 * do - 4 * Su(f), atras=-4 * do)
        # ---- brazos (la mano va 3 cuadros detrás del hombro, el codo 1.5)
        for L in LADOS:
            d = 0.7 if L == "R" else 0.0
            for hueso, r in (("upper_arm", 0.0), ("lower_arm", 1.5), ("hand", 3.0)):
                t = f - r - d
                ca_, at_, do_, ai_ = Ca(t), At(t), Do(t), Ai(t)
                j = ja(t)
                # atrás: los brazos se abren y van atrás, la mano abierta
                sw = -3 + 8 * ca_ - 12 * at_ + 10 * ai_
                ab = 17 + 3 * ca_ + 16 * at_ + 4 * ai_ + 6 * j * (at_ + 0.3) + 5 * Su(t)
                co = 20 + 18 * ca_ + 14 * at_ + 14 * j + 10 * ai_
                pr, de, fl = 10 - 16 * at_, -6 * j, 10 + 6 * ca_ - 20 * at_ + 10 * ja(t, 2)
                if L == "R":
                    # doblado: se palmea la rodilla (arriba y abajo en arco)
                    pa = palmada(t)
                    sw += do_ * (30 + 22 * (1 - pa))
                    ab += do_ * (8 + 16 * (1 - pa))
                    co += do_ * (-4 + 46 * (1 - pa))
                    fl += do_ * (-12 * (1 - pa) + 6 * pa)
                    de += do_ * (-10 * (1 - pa))
                else:
                    # doblado: cuelga al frente y se columpia con cada "ja"
                    sw += do_ * (34 + 10 * j)
                    ab += do_ * 10
                    co += do_ * (-4 + 8 * j)
                qs, qc, qm = brazo(rig, sw, ab, -9 + 12 * at_, co, pr, de, fl)
                q = {"upper_arm": qs, "lower_arm": qc, "hand": qm}[hueso]
                c.q(f"{hueso}_{L}", f, q if L == "L" else espejo_q(q))
        # ---- cara
        j0 = max(0.0, ja(f, -0.3))
        abre = min(1.0, 0.3 * max(at, do) * (1 - ai) + 0.7 * j0)
        if ai > 0.3:
            V = dict(BOCAS["oo"], q=10 + 6 * ai)          # toma aire con la boca en "o"
        else:
            V = dict(BOCAS["risa"])
            V["q"] = 3 + 25 * abre
            V["sup"] = 0.002 + 0.0045 * abre
            V["suelta"] = min(1.0, 0.25 + abre)
            g = max(ca, At(f), Do(f))
            V["com"] = (0.004 + 0.003 * g, 0.005 + 0.003 * g)
        _boca(c, f, V)
        cerrados = max(0.5 * ca, 0.85 * max(At(f), Do(f)) * (1 - 0.6 * ai), 0.7 * _bump(f, 124, 7), 0.6 * Su(f))
        _parpados(c, f, cerrados, 0.5 * cerrados)
        _ojos(c, f, 1.0 + 0.05 * ca + 0.04 * ai, 0.06 * ja(f, 1))
    for L in LADOS:
        for h in ("ctl_pie_", "ctl_bola_", "ctl_dedos_"):
            c.e(f"{h}{L}", n, (0, 0, 0))
        c.loc(f"ctl_pie_{L}", n, (0, 0, 0))
    for L in LADOS:
        r = 0.7 if L == "R" else 0.0
        _dedos_claves(c, L, [(12 + r, "medio"), (24 + r, "estirada"), (54 + r, "suelta"), (62 + r, "abierta"), (100 + r, "medio"),
                             (124 + r, "suelta")], n)
    return _cierra_gesto(c, arm)


# ---- pensar

PENSAR_DEDOS = {"thumb": (14, 20, 16), "index": (42, 55, 34), "middle": (55, 72, 44), "ring": (60, 78, 48)}
PENSAR_MANO = dict(sw=68, ab=28, gi=-41, co=113, pr=-30, de=-7, fl=-2)
CUADROS_BARBILLA = tuple(range(18, 65, 2))     # cada 2: la cabeza voltea y la mano la sigue pareja
IDEA = dict(sw=62, ab=26, gi=-10, co=78, pr=-30, de=4, fl=-6)


def pensar(arm=None, barbilla=None):
    """Se queda pensando: se carga en el pie izquierdo, ve arriba de lado, se lleva la
    mano derecha a la barbilla (los nudillos bajo la quijada, y la mano la sigue cuando voltea), la izquierda
    tamborilea los dedos, hace "mmm" con la boca de lado, golpea el piso con la punta del
    pie derecho (con la mano en la cara la cabeza casi no se mueve: si voltea, la mano se
    resbala por la cara)... y ¡se le ocurre!: ojos grandes, el índice arriba,
    sonrisa, y regresa."""
    arm = arm or bpy.data.objects[ARM]
    n = 120
    rig, c = _gesto_base("Pensar", n, arm)
    # la mano sigue a la barbilla mientras la cabeza voltea: {cuadro: ángulos}
    B_ = barbilla if (barbilla and isinstance(next(iter(barbilla)), (int, float))) else         {f: (barbilla or PENSAR_MANO) for f in CUADROS_BARBILLA}
    fs = sorted(B_)
    M = B_[fs[-1]]

    def cerca(f):
        return B_[min(fs, key=lambda g: abs(g - f))]
    # ---- brazo derecho: a la barbilla, la soba, la idea
    claves = [(5, dict(sw=-2, ab=17, gi=-9, co=30, pr=10, de=0, fl=12)),
              (12, dict(sw=30, ab=22, gi=-25, co=96, pr=-25, de=0, fl=12))]
    # en la barbilla todo el brazo va junto, sin retraso (con retraso la mano se quedaba
    # atrás de la cabeza que voltea y se le metía)
    claves += [(f, dict(B_[f], lag=(0, 0, 0))) for f in fs]
    # (sobarse la barbilla con la muñeca metía los nudillos en la quijada entre cuadros)
    claves += [
               (69, dict(M, sw=M["sw"] - 8, ab=M["ab"] + 8, co=M["co"] - 25)),
               (75, dict(IDEA, sw=70, co=70, fl=-10)),
               (79, IDEA),
               (83, dict(IDEA, sw=60, co=82)),
               (86, IDEA),
               (95, dict(IDEA, sw=58, co=80)),
               (101, dict(sw=18, ab=22, gi=-9, co=40, pr=0, de=8, fl=14)),
               (106, dict(sw=-6, ab=18, gi=-9, co=18, pr=12, de=3, fl=14)),
               (112, dict(sw=1, ab=17, gi=-9, co=23, pr=10, de=-2, fl=9))]
    _brazo_claves(c, rig, "R", claves, n)
    _dedos_claves(c, "R", [(5, "suelta"), (12, PENSAR_DEDOS)], n)
    _dedos_claves(c, "R", [(64, PENSAR_DEDOS), (70, "uno"), (97, "suelta"), (104, "medio"), (110, "suelta")], n, retraso=1.5)
    # ---- brazo izquierdo colgando, tamborilea los dedos sobre el muslo
    _brazo_claves(c, rig, "L", [(8, dict(sw=-4, ab=19, gi=-9, co=24, pr=10, de=0, fl=12)),
                                (60, dict(sw=-2, ab=18, gi=-9, co=26, pr=10, de=2, fl=14)),
                                (76, dict(sw=6, ab=24, gi=0, co=34, pr=0, de=-6, fl=4)),
                                (90, dict(sw=0, ab=20, gi=-9, co=28, pr=8, de=0, fl=10))], n)
    for j, f0 in enumerate(range(22, 66, 11)):
        for i, d in enumerate(("ring", "middle", "index")):
            f = f0 + 1.3 * i
            base = SUELTA[d]
            for k in range(3):
                c.q(f"{d}_0{k + 1}_L", f, Quaternion((1, 0, 0), rad(base[k] - 8)))
                c.q(f"{d}_0{k + 1}_L", f + 1.2, Quaternion((1, 0, 0), rad(base[k] + 18)))
                c.q(f"{d}_0{k + 1}_L", f + 2.6, Quaternion((1, 0, 0), rad(base[k])))
    # ---- cuerpo: cargado a la izquierda, ve arriba de un lado y luego del otro
    _cad(c, rig, 8, 0.013, 0.0, -0.023)
    _cad(c, rig, 40, 0.015, 0.0, -0.025)
    _cad(c, rig, 66, 0.012, 0.0, -0.024)
    _cad(c, rig, 72, 0.0, 0.0, -0.030)
    _cad(c, rig, 76, 0.0, 0.0, -0.010)
    _cad(c, rig, 82, 0.0, 0.0, -0.014)
    _cad(c, rig, 102, 0.0, 0.0, -0.022)
    _cad(c, rig, 110, 0.0, 0.0, -0.013)
    _tr(c, rig, "hips", 8, 1, -4, 4)
    _tr(c, rig, "hips", 40, 1, -3, 4.5)
    _tr(c, rig, "hips", 66, 1, -4, 4)
    _tr(c, rig, "hips", 73, 3, 0, 0)
    _tr(c, rig, "hips", 78, -2, 0, 0)
    _tr(c, rig, "hips", 104, 1.5, 0, 0)
    for h, ks in (("spine", ((9, (2, 3, -2)), (45, (2, -1, -2.5)), (66, (2, 2, -2)), (73, (4, 0, 0)), (78, (-3, 0, 0)), (105, (1, 0, 0)))),
                  ("chest", ((10, (3, 4, -3)), (46, (3, -2, -3)), (67, (3, 3, -3)), (74, (5, 0, 0)), (79, (-5, 2, 0)), (106, (1.5, 0, 0)))),
                  ("neck", ((11, (-2, 4, 2)), (30, (-3, 5, 2)), (46, (-3, 4, 2)), (60, (-2, 3, 1)), (68, (0, 0, 0)),
                            (75, (-4, 0, 0)), (80, (-2, 3, 2)), (107, (1, 0, 0)))),
                  ("head", ((12, (-6, 6, 5)), (31, (-8, 7, 6)), (38, (-7, 6, 5)), (47, (-8, 5, 4)), (61, (-7, 4, 4)),
                            (69, (-2, 0, 0)), (76, (-8, 0, 0)), (81, (-4, 5, 5)), (88, (-5, 3, 4)), (108, (2, 0, 0)))),
                  ("mochila", ((12, (-2, 0, 0)), (75, (-4, 0, 0)), (80, (4, 0, 0)), (106, (2, 0, 0)), (112, (-1.5, 0, 0))))):
        for f, g in ks:
            _tr(c, rig, h, f, *g)
    _hombro(c, 18, "R", sube=6)
    _hombro(c, 70, "R", sube=5)
    _hombro(c, 77, "R", sube=12)
    _hombro(c, 98, "R", sube=4)
    _hombro(c, 104, "R", sube=-3)
    _hombro(c, 110, "R", sube=0.5)
    _hombro(c, 18, "L", sube=-2)
    _hombro(c, 77, "L", sube=3)
    for f, sq in ((72, 0.96), (76, 1.05), (82, 1.0), (102, 0.975), (109, 1.004)):
        _aplasta(c, f, sq)
    # la punta del pie derecho golpea el piso (el talón se queda)
    for f in (24, 30, 36, 42, 48, 54):
        c.e("ctl_pie_R", f, (0, 0, 0), "BEZIER")
        c.e("ctl_pie_R", f + 2, (13, 0, 0))
        c.e("ctl_pie_R", f + 4, (0, 0, 0), "LINEAR")
    c.e("ctl_pie_R", n, (0, 0, 0))
    # ---- cara: "mmm" de lado, ojos entrecerrados, la idea con los ojos grandes
    _boca(c, 6, "cerrada")
    _boca(c, 14, "hmm")
    _boca(c, 44, dict(BOCAS["hmm"], com_L=(-0.007, -0.002), com_R=(-0.002, 0.0055)))
    _boca(c, 66, "hmm")
    _boca(c, 73, "cerrada")
    _boca(c, 76, "o")
    _boca(c, 80, "sonrisa_abierta")
    _boca(c, 94, "sonrisa_abierta")
    _boca(c, 100, "sonrisa")
    _boca(c, 114, dict(BOCAS["sonrisa"], com=(0.001, 0.002)))
    _parpados(c, 6, 0, 0)
    _parpados(c, 14, 0.32, 0.12)
    _parpados(c, 40, 0.32, 0.12)
    _parpados(c, 42, 1.0, 0.3)
    _parpados(c, 44, 1.0, 0.3)
    _parpados(c, 47, 0.35, 0.12)
    _parpados(c, 70, 0.4, 0.15)
    _parpados(c, 74, -0.15, -0.06)
    _parpados(c, 84, -0.05, 0.0)
    _parpados(c, 96, 0.25, 0.15)
    _parpados(c, 104, 0.0, 0.0)
    _ojos(c, 70, 0.97)
    _ojos(c, 75, 1.14, -0.03)
    _ojos(c, 84, 1.05)
    _ojos(c, 100, 1.0)
    return _cierra_gesto(c, arm)


def pensar_completo(arm=None):
    """Hornea Pensar y busca la mano en la barbilla: en el primer cuadro, los nudillos bajo
    la quijada; de ahí, la mano se queda amarrada a ese lugar de la cara (en el espacio de
    la cabeza: la sigue cuando voltea) y solo se soba un poco, pegada a ella. Cada 2
    cuadros, partiendo del anterior. (Antes buscaba la barbilla en cada cuadro y la mano
    brincaba de un lugar a otro de la cara; Oscar, 2026-11-28.)"""
    pensar(arm)
    rango = dict(sw=(10, 95), ab=(0, 65), gi=(-80, 20), co=(80, 135), pr=(-78, 20), fl=(-15, 40), de=(-34, 20))
    nat = dict(pr=(-40, 0.03), fl=(10, 0.03), de=(0, 0.05), ab=(30, 0.02))
    puntas = [("index_02_R", "head"), ("hand_R", "head")]
    f0 = CUADROS_BARBILLA[0]

    def meta0(a, m, co):
        return [_punto_cabeza(a, m, co, "barbilla") + Vector((0, 0.0, -0.016))]
    # tocar la cara manda sobre la comodidad (con el peso de siempre la dejaba 3 cm abajo)
    x, err, mete, anclas = _resolver_mano("Pensar", f0, "R", meta0, puntas[:1], PENSAR_DEDOS, PENSAR_MANO, rango, nat,
                                          holgura=0.001, devuelve=("head", puntas), peso_dist=500.0)
    B_, info = {f0: x}, {f0: (err, mete)}
    desde = x
    for f in CUADROS_BARBILLA[1:]:
        # se soba: un vaivén chiquito de lado a lado, pegado a la cara (en el eje del hueso
        # de la cabeza, hacia arriba, metía los nudillos en la barbilla)
        w = 2 * math.pi * (f - f0) / 26
        roce = Vector((0.006 * math.sin(w), 0.0, 0.0))

        def meta(a, m, co, roce=roce):
            M = a.pose.bones["head"].matrix
            return [M @ (anclas[0] + roce), M @ (anclas[1] + roce)]
        x, err, mete = _resolver_mano("Pensar", f, "R", meta, puntas, PENSAR_DEDOS, desde, rango, nat,
                                      holgura=0.001, cerca=desde, peso_dist=500.0)
        B_[f] = x
        info[f] = (err, mete)
        desde = x
    # entre un cuadro y otro la mano rozaba la quijada: el codo se abre tantito
    B_ = {f: dict(x, co=x["co"] - 3) for f, x in B_.items()}
    pensar(arm, barbilla=B_)
    return B_, info


def _fcurves(acc):
    try:
        return list(acc.layers[0].strips[0].channelbag(acc.slots[0]).fcurves)
    except Exception:
        return list(acc.fcurves)


# ---------------------------------------------------------------- medir

def _lib_armar():
    import importlib.util
    import os
    ruta = os.path.join(os.path.dirname(os.path.abspath(__file__)), "armar_alien.py")
    spec = importlib.util.spec_from_file_location("armar_alien_lib", ruta)
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m


def _giro_eje(q):
    """Swing-twist: cuánto gira q sobre el eje Y (grados) y el resto (swing)."""
    tw = Quaternion((q.w, 0, q.y, 0))
    if tw.magnitude < 1e-9:
        return 0.0, q
    tw.normalize()
    g = math.degrees(2 * math.atan2(tw.y, tw.w))
    g = (g + 180) % 360 - 180
    return g, q @ tw.inverted()


def _islas_visibles(P0, isla, caras, bvh, muestras=90, umbral=0.06):
    """{isla: True si se ve desde fuera}: de cada pieza, puntos al azar vistos desde 26
    direcciones; si el primer choque de un rayo que viene de lejos cae en ese punto, se
    ve. Los cascarones de adentro y la piel tapada por el traje no se ven nunca."""
    dirs = []
    for x in (-1, 0, 1):
        for y in (-1, 0, 1):
            for z in (-1, 0, 1):
                if x or y or z:
                    dirs.append(Vector((x, y, z)).normalized())
    caras_isla = np.array([isla[c[0]] for c in caras])
    rng = np.random.default_rng(1)
    out = {}
    for k in range(isla.max() + 1):
        ids = np.where(isla == k)[0]
        sel = rng.choice(ids, min(muestras, len(ids)), replace=False)
        vistos = 0
        for i in sel:
            p = Vector(P0[i])
            for d in dirs:
                h = bvh.ray_cast(p + d * 3.0, -d, 3.5)
                if h[0] is not None and caras_isla[h[2]] == k and (h[0] - p).length < 0.004:
                    vistos += 1
                    break
        out[k] = vistos / len(sel) > umbral
    return out


class Medidor:
    """Mide un clip cuadro por cuadro sobre la pose evaluada (con el rig y sus IK)."""

    BRAZO = ("upper_arm_", "lower_arm_", "hand_", "thumb_", "index_", "middle_", "ring_", "shoulder_",
             "brazo_base_", "brazo_giro", "hombro_mitad_")
    MANO = ("lower_arm_", "hand_", "thumb_", "index_", "middle_", "ring_")

    def __init__(self, arm=None):
        from mathutils.bvhtree import BVHTree
        self.BVHTree = BVHTree
        self.arm = arm or bpy.data.objects[ARM]
        self.malla = bpy.data.objects["Alien_malla"]
        me = self.malla.data
        A = _lib_armar()
        self.A = A
        P0 = A._coords(me)
        gi = {g.index: g.name for g in self.malla.vertex_groups}
        dom = []
        for v in me.vertices:
            gs = [g for g in v.groups if not gi[g.group].startswith("orig_")]
            dom.append(gi[max(gs, key=lambda g: g.weight).group] if gs else "")
        self.dom = np.array(dom)
        es_brazo = np.array([d.startswith(self.BRAZO) for d in dom])
        isla = A._islas(me)
        caras = [list(p.vertices) for p in me.polygons]
        bvh0 = BVHTree.FromPolygons([Vector(q) for q in P0], caras)
        # qué piezas son de afuera: las que se ven desde fuera. (Por sus normales no
        # sirve: el traje del torso y de las piernas trae las normales hacia adentro y
        # quedaba fuera de la prueba; una mano metida en la panza no se veía.)
        visible = _islas_visibles(P0, isla, caras, bvh0)
        afuera = np.array([visible[isla[c[0]]] for c in caras])
        self.cuerpo = [c for c, a in zip(caras, afuera) if a and not any(es_brazo[j] for j in c)]
        self.brazo_caras = {l: [c for c, a in zip(caras, afuera) if a and all(dom[j].endswith("_" + l) and es_brazo[j]
                                                                                for j in c)] for l in LADOS}
        self.muestra = {l: np.array([i for i in range(len(P0)) if dom[i].startswith(self.MANO) and dom[i].endswith("_" + l)])[::2]
                        for l in LADOS}
        self.pie = {l: np.array([i for i in range(len(P0)) if dom[i] in (f"foot_{l}", f"toes_{l}")]) for l in LADOS}
        B = self.arm.data.bones
        self.rest_rel = {}
        for l in LADOS:
            for padre, hijo in ((f"lower_arm_{l}", f"hand_{l}"), (f"upper_arm_{l}", f"lower_arm_{l}")):
                self.rest_rel[hijo] = (B[padre].matrix_local.inverted() @ B[hijo].matrix_local).to_quaternion()

    def coords(self):
        dg = bpy.context.evaluated_depsgraph_get()
        ev = self.malla.evaluated_get(dg)
        co = self.A._coords(ev.to_mesh())
        ev.to_mesh_clear()
        return co

    def rel(self, padre, hijo):
        P = self.arm.pose.bones
        q = (P[padre].matrix.inverted() @ P[hijo].matrix).to_quaternion()
        return self.rest_rel[hijo].inverted() @ q

    def clip(self, nombre, traspasos=True, umbral=0.003, cuadros=None):
        arm = self.arm
        acc = mostrar(nombre)
        f0, f1 = int(acc.frame_range[0]), int(acc.frame_range[1])
        cuadros = cuadros or list(range(f0, f1 if acc.get("ciclo") else f1 + 1))
        P = arm.pose.bones
        R = {"ik_err_mm": 0.0, "alcance_max": 0.0, "piso_cm": 0.0, "muneca_giro": 0.0, "antebrazo_giro": [0, 0],
             "flex": [0, 0], "desvia": [0, 0], "traspaso_cuerpo_cm": (0.0, None, None),
             "traspaso_brazo_cm": (0.0, None, None)}
        mano_y = {l: [] for l in LADOS}
        pie_y = {l: [] for l in LADOS}
        mano_rel = {l: [] for l in LADOS}
        palma = {l: [] for l in LADOS}
        bajo = {l: [] for l in LADOS}
        prev = None
        for f in cuadros:
            bpy.context.scene.frame_set(f)
            co = self.coords()
            R["piso_cm"] = min(R["piso_cm"], float(co[:, 2].min()) * 100)
            for l in LADOS:
                t = P[f"mch_tobillo_{l}"].head
                a = P[f"lower_leg_{l}"].tail
                R["ik_err_mm"] = max(R["ik_err_mm"], (t - a).length * 1000)
                cad = P[f"upper_leg_{l}"].head
                largo = P[f"upper_leg_{l}"].length + P[f"lower_leg_{l}"].length
                R["alcance_max"] = max(R["alcance_max"], (t - cad).length / largo)
                bajo[l].append(float(co[self.pie[l], 2].min()))
                mano = P[f"hand_{l}"]
                mano_y[l].append(mano.head.y)
                pie_y[l].append(P[f"lower_leg_{l}"].tail.y)
                mano_rel[l].append(mano.head.y - P[f"shoulder_{l}"].head.y)
                palma[l].append(tuple(mano.matrix.col[2][:3]))
                tw, sw = _giro_eje(self.rel(f"lower_arm_{l}", f"hand_{l}"))
                R["muneca_giro"] = max(R["muneca_giro"], abs(tw))
                e = sw.to_euler("XZY")
                fl, de = math.degrees(e.x), math.degrees(e.z)
                R["flex"] = [min(R["flex"][0], fl), max(R["flex"][1], fl)]
                R["desvia"] = [min(R["desvia"][0], de), max(R["desvia"][1], de)]
                tw2, _ = _giro_eje(self.rel(f"upper_arm_{l}", f"lower_arm_{l}"))
                R["antebrazo_giro"] = [min(R["antebrazo_giro"][0], tw2), max(R["antebrazo_giro"][1], tw2)]
            if traspasos:
                V = [Vector(q) for q in co]
                b_c = self.BVHTree.FromPolygons(V, self.cuerpo)
                for l, o_ in (("L", "R"), ("R", "L")):
                    b_o = self.BVHTree.FromPolygons(V, self.brazo_caras[o_])
                    for i in self.muestra[l]:
                        for clave, b in (("traspaso_cuerpo_cm", b_c), ("traspaso_brazo_cm", b_o)):
                            h = b.find_nearest(V[i], 0.08)
                            if h[0] is None:
                                continue
                            d = (V[i] - h[0]).dot(h[1])
                            if d < -umbral and -d * 100 > R[clave][0]:
                                R[clave] = (round(-d * 100, 2), f, str(self.dom[i]))
            prev = co
        corr = {}
        for l in LADOS:
            a, b = np.array(mano_y[l]), np.array(pie_y[l])
            corr[l] = round(float(np.corrcoef(a, b)[0, 1]), 3)
        R["corr_mano_pie"] = corr
        R["mano_vs_hombro_cm"] = {l: (round(min(mano_rel[l]) * 100, 1), round(max(mano_rel[l]) * 100, 1)) for l in LADOS}
        pl = np.array(palma["L"])
        R["palma_L_x"] = (round(float(pl[:, 0].min()), 2), round(float(pl[:, 0].max()), 2))
        R["palma_L_y"] = (round(float(pl[:, 1].min()), 2), round(float(pl[:, 1].max()), 2))
        R["pie_bajo_cm"] = {l: [round(x * 100, 2) for x in bajo[l]] for l in LADOS}
        for k in ("flex", "desvia", "antebrazo_giro"):
            R[k] = [round(x, 1) for x in R[k]]
        R["muneca_giro"] = round(R["muneca_giro"], 2)
        R["ik_err_mm"] = round(R["ik_err_mm"], 3)
        R["alcance_max"] = round(R["alcance_max"], 4)
        R["piso_cm"] = round(R["piso_cm"], 3)
        return R


def resbalon(nombre="Caminar", v=None):
    """El pie plantado debe retroceder parejo: por cuadro, cuánto se mueve en y la
    suela que toca el piso (z < 3 mm) contra la velocidad de la caminata."""
    m = Medidor()
    acc = mostrar(nombre)
    n = int(acc.frame_range[1])
    v = v or CAMINAR["paso"] / (CAMINAR["n"] / 2)
    out = {l: [] for l in LADOS}
    prev = None
    for f in range(0, n + 1):
        bpy.context.scene.frame_set(f % n)
        co = m.coords()
        if prev is not None:
            for l in LADOS:
                ids = m.pie[l]
                toca = ids[(prev[ids, 2] < 0.003) & (co[ids, 2] < 0.003)]
                if len(toca) > 5:
                    dy = co[toca, 1] - prev[toca, 1]
                    out[l].append((f, round(float(np.median(dy) - v) * 1000, 2), round(float(np.abs(dy - v).max()) * 1000, 2)))
        prev = co
    return out


# ---------------------------------------------------------------- utilidades

def poner_reposo(arm):
    for pb in arm.pose.bones:
        pb.location = (0, 0, 0)
        pb.rotation_quaternion = (1, 0, 0, 0)
        pb.rotation_euler = (0, 0, 0)
        pb.scale = (1, 1, 1)


def mostrar(nombre):
    arm = bpy.data.objects[ARM]
    acc = bpy.data.actions[nombre]
    poner_reposo(arm)
    ad = arm.animation_data or arm.animation_data_create()
    ad.action = acc
    if acc.slots:
        ad.action_slot = acc.slots[0]
    sc = bpy.context.scene
    sc.render.fps, sc.render.fps_base = FPS, 1
    sc.frame_start = int(acc.frame_range[0])
    sc.frame_end = int(acc.frame_range[1]) - (1 if acc.get("ciclo") else 0)
    sc.frame_set(sc.frame_start)
    return acc


def archivar_v1():
    """Los clips de la otra sesión quedan como v1_* (sin exportarse), con rig = 0 para
    que se sigan viendo como eran (FK horneado)."""
    arm = bpy.data.objects[ARM]
    ad = arm.animation_data or arm.animation_data_create()
    antes = ad.action
    hechos = []
    for a in list(bpy.data.actions):
        if a.get("clip_v2"):
            continue
        if not (a.name.startswith("v1_") or "ciclo" in a):
            continue
        if not a.name.startswith("v1_"):
            a.name = "v1_" + a.name
        if "ciclo" in a:
            del a["ciclo"]
        a["v1"] = True
        ad.action = a
        if a.slots:
            ad.action_slot = a.slots[0]
        fc = a.fcurve_ensure_for_datablock(arm, 'pose.bones["ctl_ajustes"]["rig"]', index=0, group_name="ctl_ajustes")
        if not len(fc.keyframe_points):
            fc.keyframe_points.insert(0, 0.0)
        hechos.append(a.name)
    ad.action = antes
    return hechos



# ---------------------------------------------------------------- exportar

SALIDA_GLB = "public/3dmodels/unemployedAlien_rig.glb"


def exportar(ruta=None, comprimir=True):
    """El GLB del sitio: la malla con solo los huesos que deforman (sin controles) y los
    clips v2, cada uno con su nombre (se ponen en pistas NLA solo para exportar y se
    quitan; los v1 no salen). 30 cuadros por segundo; luego gltf-transform resample y
    Draco."""
    import os
    import subprocess
    repo = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".."))
    ruta = ruta or os.path.join(repo, SALIDA_GLB)
    arm = bpy.data.objects[ARM]
    for o in bpy.data.objects:
        o.select_set(o.name in (ARM, "Alien_malla", "Alien_ojos", "Alien_parpados"))
    bpy.context.view_layer.objects.active = arm
    ad = arm.animation_data or arm.animation_data_create()
    antes = ad.action
    clips = sorted((a for a in bpy.data.actions if a.get("clip_v2")), key=lambda a: a.name)
    sc = bpy.context.scene
    sc.render.fps, sc.render.fps_base = FPS, 1
    pistas = []
    try:
        ad.action = None
        poner_reposo(arm)
        for a in clips:
            t = ad.nla_tracks.new()
            t.name = a.name
            st = t.strips.new(a.name, int(a.frame_range[0]), a)
            if a.slots:
                try:
                    st.action_slot = a.slots[0]
                except Exception:
                    pass
            st.action_frame_start, st.action_frame_end = a.frame_range
            pistas.append(t)
        bpy.ops.export_scene.gltf(
            filepath=ruta, export_format="GLB", use_selection=True,
            export_animations=True, export_animation_mode="NLA_TRACKS",
            export_force_sampling=True, export_frame_step=1,
            export_anim_slide_to_zero=True, export_optimize_animation_size=False,
            export_reset_pose_bones=True, export_rest_position_armature=True,
            export_skins=True, export_def_bones=True, export_leaf_bone=False,
            export_morph=False, export_materials="EXPORT", export_image_format="AUTO",
            export_cameras=False, export_lights=False, export_extras=False,
            export_yup=True, export_apply=False, export_texcoords=True, export_normals=True,
            export_tangents=True,
        )
    finally:
        for t in pistas:
            ad.nla_tracks.remove(t)
        ad.action = antes
        if antes is not None and antes.slots:
            ad.action_slot = antes.slots[0]
    if comprimir:
        npx = "npx.cmd" if os.name == "nt" else "npx"
        # texturas a 1024 en WebP (de 5.4 MB a 130 KB; el toon no necesita más) y Draco al
        # final (resize y webp lo deshacen)
        for paso in (["resample", "--tolerance", "0.0004"], ["resize", "--width", "1024", "--height", "1024"], ["webp"],
                     ["draco"]):
            subprocess.run([npx, "gltf-transform", paso[0], ruta, ruta, *paso[1:]], cwd=repo, check=True)
    return ruta, [a.name for a in clips], os.path.getsize(ruta)

if __name__ == "__main__" and "--" in sys.argv:
    cmd = sys.argv[sys.argv.index("--") + 1:]
    if cmd and cmd[0] == "caminar":
        print("CLIP", caminar().name)
