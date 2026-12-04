"""
Propuestas de animación de Skulley (Oscar, 2026-12-01): "un idle distinto al que tenemos (el que tenemos me
gusta porque yo lo animé), igual con respiración, contemplando que debe traer la flama, pero que se vea como
cansado. Una de caminar también, otra de correr, y todas en estilo rubber hose".

No reemplazan a las de Oscar: son acciones nuevas del .blend (Propuesta_IdleCansado, Propuesta_Caminar,
Propuesta_Correr) que salen a public/animaciones/propuestas/ y que solo enseña el visor (idles.html). La
caminata y la carrera tienen el largo de ciclo y la zancada de las suyas (40 cuadros y ~68 cm por paso; 20
cuadros y ~85 cm), así que si alguna se queda entra en el sitio sin tocar velocidades.

Rubber hose: rebote al ritmo, arcos, y todo con retraso (cadera → columna → cuello → cabeza → pelo; hombro →
mano → dedos). Se anima en el rig de control (idles.py: piernas y brazos en IK) con una llave por cuadro,
sacada de curvas con claves de animador (tangente plana en los extremos, como auto-clamped) que cierran el
ciclo. El pie apoyado no patina: retrocede parejo a la velocidad del ciclo y gira sobre el talón al pegar y
sobre la bola al despegar, con los dedos doblados para quedarse en el piso.

La flama va en la mano izquierda, flotando frente a la palma (el centro de Egg_EnergyBall, `LLAMA`, a 16.5 cm
de ella). La caminata de hoy la mete en el muslo al pasar junto a la cadera; aquí la mano izquierda la carga
al frente con la palma arriba, como el idle de Oscar, y `revisar` mide que no toque el cuerpo.

Uso, en segundo plano (memoria blender-en-segundo-plano), con los pasos en orden:
  blender.exe -b Character/SkulleyRad.blend --python scripts/skulley-anim/propuestas.py -- todo revisar
  ... -- todo fotos <carpeta> exportar guardar
  (pasos: idle | caminar | correr | todo | revisar | fotos <carpeta> | exportar | guardar)
"""
import bpy
import json
import math
import os
import sys
from mathutils import Vector, Matrix, Quaternion, Euler
from mathutils.bvhtree import BVHTree

_RUTAS = ([os.path.dirname(os.path.abspath(__file__))] if "__file__" in globals() else []) + [
    os.path.join(r, "scripts", "skulley-anim") for r in
    (r"D:\Work\mroscar\Website\new\Skulley-Rad-Portfolio", r"D:\Work\mroscar\Website\new\SkulleyRadPortfolio")]
_AQUI = next(r for r in _RUTAS if os.path.exists(os.path.join(r, "idles.py")))
_idles = os.path.join(_AQUI, "idles.py")
exec(compile(open(_idles, encoding="utf-8").read(), _idles, "exec"), globals())

REPO_P = os.path.dirname(os.path.dirname(_AQUI))
SALIDA_PROPUESTAS = os.path.join(REPO_P, "public", "animaciones", "propuestas")
SALIDA_SIESTA = os.path.join(REPO_P, "public", "animaciones")
CARPETA = {"Propuesta_DormirEntra": SALIDA_SIESTA, "Propuesta_DormirSale": SALIDA_SIESTA,
           **{f"Propuesta_Solo{n}": os.path.join(SALIDA_SIESTA, "solos") for n in range(1, 6)}}
# las que van en el juego (2026-12-02): el idle funky 2, la caminata borracha y la carrera funky en
# public/animaciones/propuestas/, y se duerme y despierta en public/animaciones/ (los archivos de antes de la
# siesta, CLIP_IDLE en lib/siestaSkulley.js). Las descartadas (idle cansado, pavoneo funky, el idle funky 1) ya no
# se exportan ni salen en el visor; sus funciones se quedan aquí.
ACCIONES = {**{f"Propuesta_Solo{n}": f"solo_{n}" for n in range(1, 6)}, "Propuesta_IdleFunky2": "idle_funky2", "Propuesta_DormirEntra": "dormir_entra", "Propuesta_DormirSale": "dormir_sale",
            "Propuesta_CaminarBorracho": "caminar_borracho", "Propuesta_Correr": "correr"}
MTIME = os.path.getmtime(bpy.data.filepath)

# medidas del rig (cm, espacio del armature; medidas en la pose relajada)
PIERNA = 61.5                          # muslo 25.7 + espinilla 35.8
TALON = Vector((0.0, -0.64, -5.86))    # el talón en el piso, en el espacio del control del pie
# la junta de los dedos (toes_01): al despegar el pie gira sobre ella y los dedos se doblan lo mismo al revés,
# así se quedan planos en el piso (girando sobre el piso bajo la bola, los dedos bajaban 0.6 a 1.7 cm)
BOLA = Vector((0.0, 16.4, 0.0))
LLAMA = Vector((7.07, 6.58, -16.52))   # centro de la flama en el espacio de hand.l
LLAMA_R = 6.74
LARGO_BRAZO, LARGO_ANTEBRAZO = 27.2, 26.8


def rad(a):
    return math.radians(a)


def norm(v):
    v = Vector(v)
    return v.normalized() if v.length > 1e-9 else v


# ---------------------------------------------------------------- curvas
def _herm(p0, p1, m0, m1, h, s):
    s2, s3 = s * s, s * s * s
    return (2 * s3 - 3 * s2 + 1) * p0 + (s3 - 2 * s2 + s) * h * m0 + (-2 * s3 + 3 * s2) * p1 + (s3 - s2) * h * m1


def curva(claves, n=None, fluida=False):
    """Curva por claves [(t, valor)] (número o tupla): Hermite con la tangente de los vecinos y plana donde la
    clave es un extremo (como auto-clamped). Con `n` es cíclica de periodo n; sin él, abierta. Con `fluida` la
    tangente de los vecinos va también en los extremos: no se frena en ellos, pasa con velocidad y se pasa tantito."""
    ks = sorted(claves, key=lambda k: k[0])
    escalar = not isinstance(ks[0][1], (tuple, list, Vector))
    ts = [float(k[0]) for k in ks]
    vs = [(float(k[1]),) if escalar else tuple(float(x) for x in k[1]) for k in ks]
    m, dim = len(ks), len(vs[0])
    if n:
        T = [ts[-1] - n] + ts + [ts[0] + n]
        V = [vs[-1]] + vs + [vs[0]]
    else:
        T = [ts[0] - 1] + ts + [ts[-1] + 1]
        V = [vs[0]] + vs + [vs[-1]]
    M = []
    for i in range(1, m + 1):
        fila = []
        for d in range(dim):
            a, b, c = V[i - 1][d], V[i][d], V[i + 1][d]
            fila.append((c - a) / (T[i + 1] - T[i - 1]) if fluida or (b - a) * (c - b) > 0 else 0.0)
        M.append(fila)

    def ev(t):
        if m == 1:
            return vs[0][0] if escalar else vs[0]
        t = (t - ts[0]) % n + ts[0] if n else min(max(t, ts[0]), ts[-1])
        i = 0
        while i < m - 1 and t > T[i + 2]:
            i += 1
        if not n:
            i = min(i, m - 2)
        t0, t1 = T[i + 1], T[i + 2]
        h = t1 - t0
        s = 0.0 if h <= 0 else (t - t0) / h
        m0, m1 = M[i], M[(i + 1) % m]
        out = tuple(_herm(V[i + 1][d], V[i + 2][d], m0[d], m1[d], h, s) for d in range(dim))
        return out[0] if escalar else out
    return ev


# ---------------------------------------------------------------- pies
class Pie:
    """El control del pie: plano con la punta `abre` grados afuera y el tobillo a la altura del relajado."""

    def __init__(self, R, lado, abre=9.0, x=None):
        M0 = R[f"pie_{lado}"]["mat"]
        s = 1 if lado == "l" else -1
        y = M0.to_3x3().col[1]
        actual = math.degrees(math.atan2(s * y.x, -y.y))
        self.rot = Matrix.Rotation(rad(-(actual - abre) * s), 3, "Z") @ M0.to_3x3()
        self.z0 = M0.translation.z
        self.x = M0.translation.x if x is None else s * x
        self.s = s
        self.lado = lado

    def apoyo(self, y, theta):
        """Apoyado con el tobillo plano en y, girado theta (punta arriba +) sobre el talón (+) o la bola (−):
        regresa el tobillo; el pivote se queda en su lugar del piso."""
        P = TALON if theta > 0 else BOLA
        F = self.rot.to_4x4()
        F.translation = Vector((self.x, y, self.z0))
        M = F @ Matrix.Translation(P) @ Matrix.Rotation(rad(theta), 4, "X") @ Matrix.Translation(-P)
        return M.translation.copy()

    def mat(self, A, theta):
        M = (self.rot @ Matrix.Rotation(rad(theta), 3, "X")).to_4x4()
        M.translation = Vector(A)
        return M


def ciclo_pie(pie, n, V, Y0, PLANO, HO, TO, TH_HS, TH_TO, aire, dedos_aire):
    """El pie en cada cuadro del ciclo (pega en 0): {t: (tobillo, theta, dedos del pie)}.
    aire: claves del vuelo [(t, (dx, y, dz, theta))] con y absoluta, dx desde su carril y dz sobre el tobillo plano;
    dedos_aire: [(t, grados)] de los dedos del pie en el vuelo."""
    def apoyado(t):
        if t <= PLANO:
            th = TH_HS * (1 - t / PLANO) ** 2
        elif t <= HO:
            th = 0.0
        else:
            th = TH_TO * ((t - HO) / (TO - HO)) ** 1.7
        return pie.apoyo(Y0 + V * t, th), th

    def dedo_apoyado(th):
        # un poco más que el pie al despegar: la piel de la junta mete la punta medio centímetro
        return -1.1 * th if th < 0 else 0.6 * th

    A_to1, th_to1 = apoyado(TO - 1)
    A_to, th_to = apoyado(TO)
    A_hs, th_hs = apoyado(0)
    A_1, th_1 = apoyado(1)
    claves = [(TO - 1, (*A_to1, th_to1)), (TO, (*A_to, th_to))]
    for t, (dx, y, dz, th) in aire:
        claves.append((t, (pie.x + pie.s * dx, y, pie.z0 + dz, th)))
    claves += [(n, (*A_hs, th_hs)), (n + 1, (*A_1, th_1))]
    vuelo = curva(claves)
    dedos = curva([(TO - 1, dedo_apoyado(th_to1)), (TO, dedo_apoyado(th_to))] + list(dedos_aire)
                  + [(n, dedo_apoyado(th_hs)), (n + 1, dedo_apoyado(th_1))])
    out = {}
    for t in range(n):
        if t <= TO:
            A, th = apoyado(t)
            out[t] = (A, th, dedo_apoyado(th))
        else:
            x, y, z, th = vuelo(t)
            out[t] = (Vector((x, y, z)), th, dedos(t))
    return out


# toes_01 sube la punta con su X negativa
SIGNO_DEDOS_PIE = -1.0


def con_dedos_pie(pose, gl, gr):
    """Los dedos del pie doblados gl / gr grados (+ = punta arriba, respecto al pie)."""
    p = dict(pose)
    lib = dict(p.get("libres") or {})
    for n, g in (("toes_01.l", gl), ("toes_01.r", gr)):
        if n in lib:
            loc, _ = lib[n]
            lib[n] = (loc, Euler((rad(SIGNO_DEDOS_PIE * g), 0, 0), "XYZ").to_quaternion())
    p["libres"] = lib
    return p


# ---------------------------------------------------------------- cuerpo y brazos
def cadera_en(R, mueve, gira):
    """La cadera de R movida `mueve` cm y girada `gira` (cabeceo x, ladeo y, giro z; grados en el mundo)."""
    M = R["cadera_mat"].copy()
    h = M.to_translation()
    G = Matrix.Rotation(rad(gira[2]), 4, "Z") @ Matrix.Rotation(rad(gira[1]), 4, "Y") @ Matrix.Rotation(rad(gira[0]), 4, "X")
    return Matrix.Translation(h + Vector(mueve)) @ G @ Matrix.Translation(-h) @ M


def codo_ik(S, H, P):
    """Dónde queda el codo (IK de dos huesos) del hombro S a la muñeca H con el polo P."""
    S, H, P = Vector(S), Vector(H), Vector(P)
    d = H - S
    L = min(d.length, LARGO_BRAZO + LARGO_ANTEBRAZO - 1e-3)
    d = norm(d)
    q = P - S
    q = norm(q - q.dot(d) * d)
    ca = (LARGO_BRAZO ** 2 + L ** 2 - LARGO_ANTEBRAZO ** 2) / (2 * LARGO_BRAZO * L)
    ca = max(-1.0, min(1.0, ca))
    return S + LARGO_BRAZO * (ca * d + math.sqrt(1 - ca * ca) * q)


def orientar_mano(lado, H, antebrazo, spec):
    """La matriz del control de la mano en H siguiendo al antebrazo de verdad (del codo a la muñeca, ya resuelto
    el IK), así la muñeca no se dobla ni se tuerce más de lo que se pide:
      ("suelta", arrastre, prona): palma hacia el cuerpo; `arrastre` (vector) dobla los dedos hacia donde se
        quedan atrás y `prona` gira la palma con el antebrazo (grados, + = la palma hacia atrás);
      ("arriba", grados, sube): la palma volteada hacia arriba (supinada) esos grados desde verse con el cuerpo,
        los dedos siguiendo al antebrazo más `sube` (la que carga la flama)."""
    s = 1 if lado == "l" else -1
    if spec[0] == "suelta":
        _, arrastre, prona = spec
        Y = norm(antebrazo + Vector(arrastre))
        Z = Vector((s * math.cos(rad(prona)), -math.sin(rad(prona)), 0.0))
        return mano_mat(H, Y, Z)
    _, grados, sube = spec
    Y = norm(antebrazo + Vector((0, 0, sube)))
    Z0 = Vector((s, 0, 0))
    Z0 = norm(Z0 - Z0.dot(Y) * Y)
    # supinar es girar sobre el antebrazo hacia el mismo lado siempre (−s): escoger "el dorso más abajo" brincaba
    # de un lado al otro con el antebrazo vertical
    return mano_mat(H, Y, Matrix.Rotation(rad(-s * grados), 3, Y) @ Z0)


# ---------------------------------------------------------------- brazos en cadena
# Los brazos se arman como cadena, hombro → codo → muñeca, cada uno con su retraso (el codo sigue al hombro
# y la mano al codo: arcos y arrastre, lo que hace rubber hose a un brazo), en el marco del pecho ya posado;
# el resultado va al IK como meta de la mano y polo del codo.
_rp = BN["spine_03.x"].matrix_local.to_3x3()
_SIGNO_FRENTE = 1.0 if _rp.col[0].cross(_rp.col[1]).y < 0 else -1.0


def marco_pecho():
    """(arriba, adelante, izquierda) del pecho (spine_03) en el espacio del armature, ya posado."""
    M = PB["spine_03.x"].matrix.to_3x3()
    arriba = norm(M.col[1])
    frente = norm(M.col[0].cross(arriba) * _SIGNO_FRENTE)
    return arriba, frente, norm(arriba.cross(frente))


def brazo_fk(lado, S, marco, alfa, codo, muneca=0.0, abre=10.0, palma=("suelta", 40.0), codo_fuera=0.0):
    """La meta de la mano y el polo del codo de un brazo en cadena: el brazo `alfa` grados del abajo hacia el
    frente del pecho (abierto `abre` grados hacia afuera), el antebrazo `codo` grados más y la mano `muneca` más.
    El antebrazo dobla hacia el frente; con `codo_fuera` (grados) dobla además hacia el centro, así el codo
    apunta hacia afuera y atrás (Oscar, 2026-12-01: el codo "muy metido hacia el cuerpo" se veía tieso).
    palma: ("suelta", prona) hacia el cuerpo y girada `prona` grados hacia atrás, o ("arriba", grados) volteada
    hacia arriba (la que carga la flama)."""
    arriba, frente, izq = marco
    afuera = izq * (1 if lado == "l" else -1)
    b = rad(abre)
    abajo = math.cos(b) * -arriba + math.sin(b) * afuera
    a = rad(alfa)
    u = norm(math.cos(a) * abajo + math.sin(a) * frente)
    # hacia dónde dobla el antebrazo: al frente del brazo, girado sobre el brazo hacia el centro `codo_fuera`
    dobla = norm(-math.sin(a) * abajo + math.cos(a) * frente)
    if codo_fuera:
        adentro = norm(u.cross(dobla))
        if adentro.dot(afuera) > 0:
            adentro = -adentro
        cf = rad(codo_fuera)
        dobla = norm(math.cos(cf) * dobla + math.sin(cf) * adentro)

    def hacia(g):
        g = rad(g)
        return norm(math.cos(g) * u + math.sin(g) * dobla)
    fa, mano = hacia(codo), hacia(codo + muneca)
    S = Vector(S)
    E = S + LARGO_BRAZO * u
    H = E + LARGO_ANTEBRAZO * fa
    pv = E - (S + H) / 2
    P = E + 40.0 * (norm(pv) if pv.length > 0.8 else -frente)
    if palma[0] == "arriba":
        return orientar_mano(lado, H, mano, ("arriba", palma[1], 0.0)), P
    p = rad(palma[1])
    return mano_mat(H, mano, norm(math.cos(p) * afuera + math.sin(p) * frente)), P


def ola_dedos(Id, izq, der, t, n, amp_l, amp_r, retraso=4.0, extra_l=(0, 0, 0), extra_r=(0, 0, 0)):
    """Los dedos con una ola que corre del índice al meñique, con retraso (los dedos siguen a la mano)."""
    w = 2 * math.pi / n
    aj = {}
    for lado, amp, fase, extra in (("l", amp_l, n / 2, extra_l), ("r", amp_r, 0, extra_r)):
        for i, d in enumerate(("index", "middle", "pinky", "thumb")):
            a = amp * (0.5 if d == "thumb" else 1.0) * math.sin(w * (t - retraso - i - fase))
            aj[(lado, d)] = (a + extra[0], a * 1.1 + extra[1], a * 0.7 + extra[2])
    return dedos(Id, izq, der, aj)


def dedos_chasquido(Id, t, n, prepara, truena, amp_l=3.0, amp_r=8.0):
    """La izquierda suelta (carga la flama) y la derecha con su ola y un chasquido: `prepara` (0..1) junta el
    pulgar y el medio, `truena` (0..1) el medio resbala a la palma, el pulgar se abre y los otros se cierran."""
    w = 2 * math.pi / n
    aj = {}
    for i, d in enumerate(("index", "middle", "pinky", "thumb")):
        a = amp_l * (0.5 if d == "thumb" else 1.0) * math.sin(w * (t - 4 - i - n / 2))
        aj[("l", d)] = (a - 4, a * 1.1 - 4, a * 0.7 - 2)
        a = amp_r * (0.5 if d == "thumb" else 1.0) * math.sin(w * (t - 4 - i))
        aj[("r", d)] = (a, a * 1.1, a * 0.7)
    junta = {"middle": (30, 20, 10), "thumb": (28, 18, 4), "index": (6, 6, 4), "pinky": (6, 6, 4)}
    pega = {"middle": (60, 65, 45), "thumb": (-18, -8, 0), "index": (30, 35, 22), "pinky": (40, 45, 30)}
    for d in ("index", "middle", "pinky", "thumb"):
        base = aj[("r", d)]
        aj[("r", d)] = tuple(b + prepara * j + truena * k for b, j, k in zip(base, junta[d], pega[d]))
    return dedos(Id, "apoyada", "relajada", aj)


def poner_ciclo(nombre, n, pose_en, cada=1):
    """Una llave por cuadro (o cada `cada`) de pose_en(t), t de 0 a n; el último cuadro es el primero. Si la pose
    trae "_brazos" ({lado: argumentos de brazo_fk}), se arman sobre el pecho ya posado."""
    act = nueva_accion(nombre, n + 1)
    ad = ARM.animation_data
    viejo = dict(RETRASO)
    for k in RETRASO:
        RETRASO[k] = 0
    try:
        for t in list(range(0, n, cada)) + [n]:
            p = pose_en(t % n)
            brazos = p.pop("_brazos", None)
            if brazos:
                # sin la acción: al actualizar la escena regresaría los huesos a sus llaves
                ad.action = None
                aplicar(p)
                bpy.context.view_layer.update()
                marco = marco_pecho()
                for lado, spec in brazos.items():
                    M, P = brazo_fk(lado, PB[f"arm_stretch.{lado}"].head.copy(), marco, **spec)
                    p[f"mano_{lado}"] = {"mat": M}
                    p[f"codo_{lado}"] = tuple(P)
                ad.action = act
                if len(act.slots):
                    ad.action_slot = act.slots[0]
            aplicar(p)
            llave_grupos(t + 1)
    finally:
        RETRASO.update(viejo)
    act.use_frame_range = True
    act.frame_start, act.frame_end = 1, n + 1
    act.use_cyclic = True
    return act


def entre(v, a, b):
    return max(a, min(b, v))


def pies_y_polos(pies, t, n, zc, rodilla_y=42.0, rodilla_z=4.0):
    pies_m, rod, dp = {}, {}, {}
    for lado in ("l", "r"):
        ciclo, pie = pies[lado]
        A, th, dd = ciclo[(t + (0 if lado == "l" else n // 2)) % n]
        pies_m[lado] = {"mat": pie.mat(A, th)}
        rod[lado] = (pie.s * 15.0, (-2.7 + A.y) / 2 - rodilla_y, (zc + A.z) / 2 + rodilla_z)
        dp[lado] = dd
    return pies_m, rod, dp


# ================================================================ caminar
def caminar_borracho(n=40):
    """La primera caminata funky, que Oscar vio de borracho y pidió guardar (2026-12-01): el meneo de lado a lado
    (cadera 6 cm y 11° de ladeo, la cabeza meciéndose) es lo que la hace ver así.
    Caminata funky, con ritmo y un rebote coquetón (Oscar, 2026-12-01: "casi como si caminara con ritmo y
    rebotara"). Cada paso es un tiempo: al pegar el talón baja de golpe (en 2 cuadros) y sube despacio, con un
    rebote chico a medio paso (el "y"); arriba va en puntas, con el pecho afuera y la barbilla arriba. La
    cadera se menea y se ladea (sube la del pie apoyado), los hombros al revés, el pecho contrarresta el giro,
    la cabeza da un picotazo en cada tiempo y se va de lado a lado, y el pelo latiguea con retraso. El brazo
    derecho se columpia doblado y cruzando poquito al frente, con la muñeca suelta (los dedos se quedan atrás
    y truenan al llegar); el izquierdo carga la flama al frente con la palma arriba y baila con el rebote."""
    I = capturar(IDLE, 1)
    Id = I["dedos"]
    R = relajado(I)
    h0 = R["cadera_mat"].to_translation()
    w = 2 * math.pi / n
    V, Y0, PLANO, HO, TO = 3.4, -32.0, 2.0, 10.0, 21.0
    pies = {}
    for lado in ("l", "r"):
        pie = Pie(R, lado, abre=12.0, x=10.5)
        # el pie de atrás sube y pasa abriéndose en arco (pavoneo), y al final patea al frente con la punta arriba
        aire = [(TO + 4, (0.5, 33.0, 22.0, -64.0)), (TO + 9, (2.0, 2.0, 30.0, -22.0)),
                (TO + 14, (1.0, -31.0, 19.0, 20.0)), (n - 2, (0.3, -37.0, 7.0, 30.0))]
        dedos_aire = [(TO + 3, 14.0), (TO + 7, -20.0), (TO + 12, 0.0), (n - 3, 24.0)]
        pies[lado] = ciclo_pie(pie, n, V, Y0, PLANO, HO, TO, 26.0, -50.0, aire, dedos_aire), pie
    # rebote por tiempo (cada paso): golpe abajo, sube, rebote chico, arriba en puntas
    zc = curva([(0, 56.0), (2.5, 50.5), (6, 57.0), (9, 54.5), (14, 62.0), (18, 60.5)], n / 2)
    cab_c = curva([(0, 3.0), (3, 7.0), (9, 4.0), (14, -1.0)], n / 2)
    curl = curva([(0, 1.0), (3, 5.0), (12, -3.0), (16, -5.0)], n / 2)
    pica = curva([(1, 0.0), (3, 10.0), (7, -4.0), (10, 5.0), (14, -7.0), (18, -3.0)], n / 2)
    sway = curva([(0, 0.0), (8, 6.0), (20, 0.0), (28, -6.0)], n)
    roll = curva([(0, 0.0), (12, -11.0), (20, 0.0), (32, 11.0)], n)
    # el brazo libre (Oscar, 2026-12-01: "el codo muy metido hacia el cuerpo, el brazo se ve muy tieso, y visto
    # desde atrás parece que camina sin estilo"): separado del cuerpo con el codo hacia afuera, el antebrazo que
    # bombea en cada tiempo, la mano en óvalo, latigazo de muñeca, la palma que gira, el hombro que rueda y el
    # chasquido al frente
    alfa_r = curva([(2, 46.0), (8, 36.0), (13, 14.0), (22, -36.0), (28, -28.0), (34, 4.0)], n)
    codo_r = curva([(3, 55.0), (23, 22.0)], n)
    bombea = curva([(1, 0.0), (3, 16.0), (7, -4.0), (10, 8.0), (13, -2.0), (17, 0.0)], n / 2)
    latigo = curva([(0, 0.0), (3, -26.0), (6, 22.0), (10, 0.0), (20, 0.0), (23, 24.0), (26, -18.0), (30, 0.0)], n)
    palma_r = curva([(2, 5.0), (22, 55.0)], n)
    prepara = curva([(0, 0.0), (2, 1.0), (4, 1.0), (5, 0.0), (14, 0.0), (38, 0.0)], n)
    truena = curva([(4, 0.0), (5.5, 1.0), (9, 0.3), (14, 0.0), (36, 0.0)], n)
    sube = {"r": curva([(0, 0.0), (3, 14.0), (8, 3.0), (11, 7.0), (16, 1.0), (20, 0.0), (30, 0.0), (37, 0.0)], n)}
    sube["l"] = lambda t: sube["r"](t - n / 2)

    def pose(t):
        col = [(curl(t - i - 1), 28.0 * fr * math.cos(w * (t - i - 1)), 1.8 * roll(t - i - 1) / 3)
               for i, fr in enumerate((0.3, 0.33, 0.37))]
        lean = cab_c(t - 2) + 3 * curl(t - 2)
        pecho = 14.0 * math.cos(w * (t - 2))
        cuello = (-0.4 * lean + 0.4 * pica(t - 2), -0.5 * pecho, 0.0)
        cabeza = (-0.35 * lean - 6.0 + pica(t - 3), -0.5 * pecho, 8.0 * math.sin(w * (t - 5)) - 0.3 * roll(t - 4))
        quijada = 2.0 + 0.7 * max(0.0, pica(t - 1))
        pelo = [(1.0 + 1.5 * (58 - zc(t - 3 - 0.7 * k)) + 0.7 * pica(t - 3 - 0.7 * k), 0.0, -1.8 * sway(t - 4 - 0.7 * k))
                for k in range(8)]
        a = alfa_r(t)
        brazos = {
            "r": dict(alfa=a, codo=codo_r(t) + bombea(t - 1), muneca=entre(0.8 * (alfa_r(t - 3) - a) + latigo(t), -40, 40),
                      # el codo afuera solo con el brazo al frente: abajo, el antebrazo doblado hacia el centro
                      # metía la mano en el muslo
                      abre=20.0 + 6.0 * math.sin(w * (t - 6)), codo_fuera=6.0 + 26.0 * entre(a / 46.0, 0.0, 1.0),
                      palma=("suelta", palma_r(t))),
            "l": dict(alfa=16.0 + 10.0 * math.cos(w * (t - 22)), codo=62.0 - 2.2 * (57 - zc(t - 3)),
                      muneca=entre(-1.0 * (57 - zc(t - 5)), -22, 22), abre=19.0, palma=("arriba", 80.0)),
        }
        pies_m, rod, dp = pies_y_polos(pies, t, n, zc(t))
        p = variar(R, columna=col, cuello=cuello, cabeza=cabeza, quijada=quijada, pies=pies_m, rodillas=rod,
                   dedos_=dedos_chasquido(Id, t, n, prepara(t), truena(t), amp_l=4.0, amp_r=10.0), pelo=pelo)
        p["cadera_mat"] = cadera_en(R, (sway(t), 0.0, zc(t) - h0.z), (cab_c(t), roll(t), -14.0 * math.cos(w * t)))
        p["_brazos"] = brazos
        rueda = 5.0 * math.sin(2 * w * (t - 4))
        p = con_hombros(p, (sube["l"](t), 6.0 * math.cos(w * (t - 2))),
                        (sube["r"](t) + 3.0 * math.cos(2 * w * (t - 4)), -6.0 * math.cos(w * (t - 2)) + rueda))
        return con_dedos_pie(p, dp["l"], dp["r"])

    return poner_ciclo("Propuesta_CaminarBorracho", n, pose)


# ================================================================ caminar (pavoneo funky)
def con_hombros(pose, gl, gr):
    """Los hombros (shoulder.l/.r, libres) girados desde los del idle: (sube, atrás) en grados. Los dos suben con
    su X positiva; hacia atrás el izquierdo va con Z positiva y el derecho con negativa (medido)."""
    p = dict(pose)
    lib = dict(p.get("libres") or {})
    for n, (sube, atras), sz in (("shoulder.l", gl, 1.0), ("shoulder.r", gr, -1.0)):
        if n in lib:
            loc, q = lib[n]
            lib[n] = (loc, q @ Euler((rad(sube), 0, rad(sz * atras)), "XYZ").to_quaternion())
    p["libres"] = lib
    return p


def caminar(n=40):
    """Pavoneo funky (Oscar, 2026-12-01: la funky de antes "parece borracho" y la alegre que la reemplazó "muy
    tiesa, cero funky"). El groove va arriba del cuerpo y a tiempo, no en un meneo de lado a lado: cada paso es un
    tiempo con un rebote doble y seco (baja de golpe al pegar y rebota, otro rebote chico en el "y", arriba en
    puntas), echado tantito para atrás con el pecho afuera, que se infla en cada tiempo; la cadera da un golpe
    corto hacia el pie que pega y gira con la pierna, y los hombros giran al revés, con el hombro del brazo que va
    al frente subiendo en el tiempo. La cabeza cabecea al frente en cada tiempo (y poquito en el "y") con la
    barbilla arriba y ladeada con actitud; el pelo latiguea con retraso. El brazo derecho se columpia doblado y
    cruzando al frente, con la muñeca suelta; el izquierdo carga la flama al frente y baila con el rebote."""
    I = capturar(IDLE, 1)
    Id = I["dedos"]
    R = relajado(I)
    h0 = R["cadera_mat"].to_translation()
    w = 2 * math.pi / n
    V, Y0, PLANO, HO, TO = 3.4, -30.0, 2.0, 9.0, 21.0
    pies = {}
    for lado in ("l", "r"):
        pie = Pie(R, lado, abre=14.0, x=10.5)
        # el pie de atrás pasa abriéndose tantito (pavoneo) y patea al frente con la punta arriba
        aire = [(TO + 4, (0.5, 33.0, 22.0, -64.0)), (TO + 9, (1.5, 2.0, 30.0, -22.0)),
                (TO + 14, (0.8, -29.0, 18.0, 16.0)), (n - 2, (0.2, -34.0, 6.0, 22.0))]
        dedos_aire = [(TO + 3, 14.0), (TO + 7, -18.0), (TO + 12, 0.0), (n - 3, 18.0)]
        pies[lado] = ciclo_pie(pie, n, V, Y0, PLANO, HO, TO, 20.0, -55.0, aire, dedos_aire), pie
    # por paso (un tiempo): golpe abajo, rebote, rebote chico en el "y", arriba en puntas
    zc = curva([(0, 56.5), (2, 52.5), (5, 58.5), (8, 56.0), (12, 61.5), (16, 61.0)], n / 2)
    cab_c = curva([(0, 0.0), (2, 3.0), (6, -2.0), (12, -3.0), (16, -2.0)], n / 2)
    pecho_afuera = curva([(0, -1.0), (2, -5.0), (6, -2.0), (9, -4.0), (13, -1.0), (17, -2.0)], n / 2)
    pica = curva([(1, 0.0), (3, 10.0), (6, 2.0), (9, 6.0), (12, -5.0), (16, -3.0)], n / 2)
    # por ciclo: la cadera da un golpe corto hacia el pie que pega y se queda; gira con la pierna
    sway = curva([(0, 0.0), (3, 2.6), (10, 2.2), (17, 0.8), (20, 0.0), (23, -2.6), (30, -2.2), (37, -0.8)], n)
    roll = curva([(0, 0.0), (3, -5.0), (12, -6.0), (20, 0.0), (23, 5.0), (32, 6.0)], n)
    giro = curva([(0, -12.0), (5, -9.0), (20, 12.0), (25, 9.0)], n)
    torsion = curva([(2, 1.0), (7, 0.75), (22, -1.0), (27, -0.75)], n)
    sube = {"r": curva([(0, 0.0), (3, 16.0), (8, 3.0), (11, 8.0), (16, 1.0), (20, 0.0), (30, 0.0), (37, 0.0)], n)}
    sube["l"] = lambda t: sube["r"](t - n / 2)
    # el brazo libre: columpio con el antebrazo que bombea en cada tiempo, la mano dibujando un óvalo, la muñeca
    # que se dobla atrás al llegar y suelta un latigazo, la palma que gira con el columpio y un chasquido de dedos
    # cuando la mano llega al frente (Oscar, 2026-12-01: el brazo se veía "muy tieso")
    alfa_r = curva([(2, 42.0), (8, 30.0), (13, 10.0), (22, -32.0), (28, -24.0), (34, 5.0)], n)
    # al frente con el bombeo el codo no pasa de ~74°: más, la mano llega a la quijada
    codo_r = curva([(3, 58.0), (23, 22.0)], n)
    bombea = curva([(1, 0.0), (3, 16.0), (7, -4.0), (10, 8.0), (13, -2.0), (17, 0.0)], n / 2)
    latigo = curva([(0, 0.0), (3, -28.0), (6, 22.0), (10, 0.0), (20, 0.0), (23, 24.0), (26, -18.0), (30, 0.0)], n)
    palma_r = curva([(2, 5.0), (22, 55.0)], n)
    prepara = curva([(0, 0.0), (2, 1.0), (4, 1.0), (5, 0.0), (14, 0.0), (38, 0.0)], n)
    truena = curva([(4, 0.0), (5.5, 1.0), (9, 0.3), (14, 0.0), (36, 0.0)], n)

    def pose(t):
        col = [(pecho_afuera(t - i - 1), 28.0 * fr * torsion(t - i - 1), 0.8 * roll(t - i - 1) / 3)
               for i, fr in enumerate((0.3, 0.33, 0.37))]
        lean = cab_c(t - 2) + sum(c[0] for c in col)
        pecho = 16.0 * torsion(t - 2)
        cuello = (-0.4 * lean + 0.5 * pica(t - 1), -0.6 * pecho, 0.0)
        cabeza = (-0.35 * lean - 6.0 + 0.8 * pica(t - 2), -0.4 * pecho, 5.0 + 2.0 * math.sin(w * (t - 6)))
        quijada = 2.0 + 0.4 * max(0.0, pica(t - 1))
        pelo = [(1.0 + 1.6 * (59 - zc(t - 3 - 0.7 * k)) + 0.6 * pica(t - 3 - 0.7 * k), 0.0, -1.2 * sway(t - 4 - 0.7 * k))
                for k in range(8)]
        a = alfa_r(t)
        brazos = {
            "r": dict(alfa=a, codo=codo_r(t) + bombea(t - 1), muneca=entre(0.8 * (alfa_r(t - 3) - a) + latigo(t), -40, 40),
                      abre=12.0 + 6.0 * math.sin(w * (t - 6)), palma=("suelta", palma_r(t))),
            "l": dict(alfa=22.0 + 8.0 * math.cos(w * (t - 22)), codo=72.0 - 1.6 * (59 - zc(t - 3)),
                      muneca=entre(-0.9 * (59 - zc(t - 5)), -20, 20), abre=14.0, palma=("arriba", 80.0)),
        }
        pies_m, rod, dp = pies_y_polos(pies, t, n, zc(t))
        p = variar(R, columna=col, cuello=cuello, cabeza=cabeza, quijada=quijada, pies=pies_m, rodillas=rod,
                   dedos_=dedos_chasquido(Id, t, n, prepara(t), truena(t)),
                   pelo=pelo)
        p["cadera_mat"] = cadera_en(R, (sway(t), 0.0, zc(t) - h0.z), (cab_c(t), roll(t), giro(t)))
        p["_brazos"] = brazos
        # el hombro del brazo que va al frente sube en el tiempo y se adelanta con él
        # el hombro libre además rueda en cada tiempo
        rueda = 5.0 * math.sin(2 * w * (t - 4))
        p = con_hombros(p, (sube["l"](t), 6.0 * math.cos(w * (t - 2))),
                        (sube["r"](t) + 3.0 * math.cos(2 * w * (t - 4)), -6.0 * math.cos(w * (t - 2)) + rueda))
        return con_dedos_pie(p, dp["l"], dp["r"])

    return poner_ciclo("Propuesta_Caminar", n, pose)


# ================================================================ correr (funky)
def correr(n=20):
    """Carrera funky en el estilo del idle funky y la caminata borracha (Oscar, 2026-12-01: la carrera de antes
    descartada; "que el pelo se mueva más"). Las piernas son las de la rueda de caricatura (pega casi plano, se
    aplasta, empuja con la junta de los dedos, el talón sube detrás y la rodilla sale al frente) y cada brazo va
    al frente cuando sube la rodilla del otro lado. Encima, el meneo de la borracha: la cadera se va de lado y se
    ladea con cada paso (sube la del pie que pisa), los hombros se ladean al revés y el del brazo que va al frente
    sube, el pecho contrarresta el giro y la cabeza cabecea en cada pisada y se mece de lado a lado. El brazo
    libre va suelto y abierto, con el codo afuera al frente, la muñeca floja y la palma que gira; el de la flama
    bombea con la palma arriba. El pelo rebota fuerte con cada pisada y latiguea de lado con el meneo, con una ola
    que corre despacio por la cresta."""
    I = capturar(IDLE, 1)
    Id = I["dedos"]
    R = relajado(I)
    h0 = R["cadera_mat"].to_translation()
    w = 2 * math.pi / n
    V, Y0, PLANO, HO, TO = 8.5, -16.0, 1.0, 2.0, 5.0
    pies = {}
    for lado in ("l", "r"):
        pie = Pie(R, lado, abre=8.0, x=10.0)
        aire = [(8, (0.0, 34.0, 30.0, -85.0)), (11, (0.5, 16.0, 28.0, -58.0)), (14, (0.5, -16.0, 18.0, -8.0)),
                (17, (0.0, -27.0, 12.0, 10.0))]
        dedos_aire = [(8, -16.0), (11, -8.0), (14, 4.0), (17, 10.0)]
        pies[lado] = ciclo_pie(pie, n, V, Y0, PLANO, HO, TO, 8.0, -52.0, aire, dedos_aire), pie
    zc = curva([(0, 55.5), (2, 51.5), (5, 56.0), (7.5, 62.0)], n / 2)
    pica = curva([(1, 0.0), (2.5, 8.0), (6, -4.0), (8.5, -2.0)], n / 2)
    # el meneo de la borracha, un vaivén por zancada: la cadera hacia el pie que pisa y se ladea
    sway = curva([(0, 0.0), (3, 4.0), (10, 0.0), (13, -4.0)], n)
    roll = curva([(0, 0.0), (3, -9.0), (10, 0.0), (13, 9.0)], n)

    def cab_c(t): return 12.0 + 0.4 * (58 - zc(t - 1))
    # el pie izquierdo pega en 0 y su rodilla sube al frente de 13 a 19: ahí va al frente el brazo derecho
    alfa = {"r": curva([(17, 55.0), (7, -45.0)], n), "l": curva([(7, 32.0), (17, -32.0)], n)}
    codo = {"r": curva([(18, 100.0), (8, 60.0)], n), "l": curva([(8, 75.0), (18, 60.0)], n)}
    palma_r = curva([(17, 5.0), (7, 50.0)], n)
    sube = {"r": curva([(5, 0.0), (15, 0.0), (17, 14.0), (20, 4.0)], n)}
    sube["l"] = lambda t: sube["r"](t - n / 2)

    def pose(t):
        col = [(4.0 + 0.35 * (57 - zc(t - i - 1)), 26.0 * fr * math.cos(w * (t - i - 1)), 1.6 * roll(t - i - 1) / 3)
               for i, fr in enumerate((0.3, 0.33, 0.37))]
        lean = cab_c(t - 2) + sum(c[0] for c in col)
        pecho = 14.0 * math.cos(w * (t - 2))
        cuello = (-0.45 * lean + 0.4 * pica(t - 1), -0.5 * pecho, 0.0)
        cabeza = (-0.45 * lean + 0.6 * pica(t - 2), -0.5 * pecho, 8.0 * math.sin(w * (t - 5)) - 0.3 * roll(t - 4))
        quijada = entre(10.0 + 0.8 * (57 - zc(t - 2)), 4.0, 22.0)
        # el pelo se mueve más: rebota con cada pisada, latiguea de lado con el meneo y la ola corre por la cresta
        pelo = [(-14.0 - 2.6 * (zc(t - 2 - 0.8 * k) - 57) + 1.2 * pica(t - 2 - 0.8 * k), 0.0, -3.0 * sway(t - 3 - 0.8 * k))
                for k in range(8)]
        brazos = {}
        for lado in ("l", "r"):
            a = alfa[lado](t)
            if lado == "r":
                brazos[lado] = dict(alfa=a, codo=codo[lado](t), muneca=entre(0.6 * (alfa[lado](t - 2) - a), -35, 35),
                                    # atrás se abre más: el muslo que sube al frente le pegaba al antebrazo
                                    abre=25.0 + 3.0 * math.sin(w * (t - 3)) + 5.0 * entre(-a / 45.0, 0.0, 1.0),
                                    codo_fuera=28.0 * entre(a / 55.0, 0.0, 1.0), palma=("suelta", palma_r(t)))
            else:
                brazos[lado] = dict(alfa=a, codo=codo[lado](t), muneca=entre(0.4 * (alfa[lado](t - 3) - a), -25, 25),
                                    abre=24.0 + 4.0 * entre(-a / 32.0, 0.0, 1.0), palma=("arriba", 70.0))
        pies_m, rod, dp = pies_y_polos(pies, t, n, zc(t), rodilla_y=44.0, rodilla_z=8.0)
        p = variar(R, columna=col, cuello=cuello, cabeza=cabeza, quijada=quijada, pies=pies_m, rodillas=rod,
                   dedos_=ola_dedos(Id, "apoyada", "relajada", t, n, 3.0, 12.0, retraso=2.0, extra_l=(-4, -4, -2)),
                   pelo=pelo)
        p["cadera_mat"] = cadera_en(R, (sway(t), 0.0, zc(t) - h0.z), (cab_c(t), roll(t), -12.0 * math.cos(w * t)))
        p["_brazos"] = brazos
        p = con_hombros(p, (sube["l"](t), 7.0 * math.cos(w * (t - 17))), (sube["r"](t), -7.0 * math.cos(w * (t - 17))))
        return con_dedos_pie(p, dp["l"], dp["r"])

    return poner_ciclo("Propuesta_Correr", n, pose)


# ================================================================ idle cansado
def idle_cansado(n=200):
    """Cansado de pie: jorobado, la cadera adelante y cargado en la pierna derecha, la cabeza colgando y la
    quijada suelta; el brazo derecho cuelga flojo (va detrás del torso, como péndulo) y la flama la sostiene
    al frente con la palma arriba, bajita. Respira hondo por la boca: al inhalar el pecho, la cabeza y los
    hombros suben y la boca se abre; al exhalar todo se derrumba. A la tercera se va quedando dormido de pie
    (se hunde, la cabeza cae al pecho, la flama se le va cayendo), despierta de golpe (todo se pasa para arriba,
    el brazo suelto sale disparado y el pelo latiguea), bosteza con la cabeza hacia atrás y regresa."""
    I = capturar(IDLE, 1)
    Id = I["dedos"]
    R = relajado(I)
    resp = curva([(0, -0.2), (16, 1.0), (36, -0.6), (52, -0.2), (70, 1.3), (94, -0.8), (108, -0.3), (124, 0.3),
                  (146, -0.3), (160, 0.0), (163, 0.6), (176, 1.0), (188, 0.6), (196, -0.5)], n)
    doze = curva([(0, 0.0), (108, 0.0), (130, 0.35), (150, 0.8), (159, 1.0), (163, -0.35), (168, 0.12), (174, -0.05),
                  (182, 0.0)], n)
    bost = curva([(0, 0.0), (166, 0.0), (176, 1.0), (186, 1.0), (196, 0.0)], n)

    def pose(t):
        def r(k): return resp(t - k)
        def d(k): return doze(t - k)
        def b(k): return bost(t - k)
        mueve = (-2.0 + 1.0 * math.sin(2 * math.pi * t / 100 + 0.5), -4.0 - 2.5 * d(2), 5.0 + 1.2 * r(2) - 4.0 * d(1) + 1.0 * b(2))
        gira = (-11.0 + 3.0 * d(2) - 2.0 * b(3), 5.0, -4.0)
        col = [(2 - 1.5 * r(1) + 3 * d(2) - 1.5 * b(1), 0.0, 2.0), (10 - 3 * r(2) + 5 * d(3) - 3 * b(2), 1.0, 2.0),
               (12 - 4 * r(3) + 5 * d(4) - 4 * b(3), 1.0, 1.0)]
        cuello = (10 - 4 * r(3) + 11 * d(4) - 6 * b(3), 0.0, -2.0)
        cabeza = (5 - 6 * r(4) + 13 * d(5) - 14 * b(4), -4.0, 6 + 6 * d(5) - 2 * b(4))
        # con la barbilla en el pecho la boca no se abre (la quijada se metía en el pecho al despertar)
        quijada = entre(6 + 14 * max(0.0, r(2)) * (1 - 0.85 * entre(d(5), 0.0, 1.0)) + 4 * max(0.0, d(5)) + 26 * b(2), 0.0, 34.0)
        pelo = [(12 + 10 * d(5 + 0.7 * k) - 4 * r(4 + 0.5 * k) - 6 * b(5 + 0.5 * k), 0.0,
                 -2.0 * math.sin(2 * math.pi * (t - 8 - k) / 100)) for k in range(8)]

        def inclina(k):   # cuánto va echado el pecho hacia el frente (cadera más columna)
            return (-11 + 3 * d(2 + k) - 2 * b(3 + k)) + (24 - 8.5 * r(2 + k) + 13 * d(3 + k) - 8.5 * b(2 + k))
        sacude = max(0.0, -d(2))
        brazos = {
            "r": dict(alfa=inclina(3) + 3 + 70 * sacude, codo=20 + 30 * max(0.0, -d(3)), muneca=-15.0, abre=13.0,
                      palma=("suelta", 45.0)),
            "l": dict(alfa=0.7 * inclina(3) + 8 - 6 * d(3), codo=max(10.0, 58 + 6 * r(4) - 40 * d(4)), muneca=-4.0,
                      abre=12.0, palma=("arriba", 72.0)),
        }
        dd = ola_dedos(Id, "apoyada", "relajada", t, 100, 2.0, 4.0, retraso=6.0,
                       extra_l=(6 * d(6), 6 * d(6), 4 * d(6)), extra_r=(10 + 6 * d(6), 10 + 6 * d(6), 6))
        p = variar(R, columna=col, cuello=cuello, cabeza=cabeza, quijada=quijada,
                   pies={"l": {"mueve": (3.0, -7.0, 0.0), "gira": (0, 0, 8)}, "r": {"mueve": (-1.0, 1.5, 0.0)}},
                   rodillas={"l": (9.0, -45.0, 38.0), "r": (-16.0, -45.0, 40.0)}, dedos_=dd, pelo=pelo)
        p["cadera_mat"] = cadera_en(R, mueve, gira)
        p["_brazos"] = brazos
        return p

    return poner_ciclo("Propuesta_IdleCansado", n, pose, cada=2)


# ================================================================ idle funky
def idle_funky(n=160):
    """Idle funky en el estilo de la caminata borracha (Oscar, 2026-12-01: el cansado "no me gusta, dame otra
    opción más funky en el estilo del caminar borracho"): agarra el ritmo en su lugar. Cada tiempo son 20 cuadros
    (los de un paso de la caminata) y el ciclo, ocho tiempos. Carga el peso de un pie al otro cada dos tiempos con
    un golpe de cadera que se queda (se mueve y se ladea como en la caminata), las rodillas rebotan en cada tiempo,
    el pie que queda libre golpea el talón, el pecho se infla, los hombros se ladean al revés y suben por turnos,
    la cabeza cabecea en cada tiempo y se mece de lado detrás de la cadera, y el pelo latiguea. El brazo libre
    cuelga suelto, se mece con la cadera y en los tiempos 2, 4, 6 y 8 sube tantito y truena los dedos; la mano de
    la flama la sostiene al frente y baila con el rebote. En el séptimo tiempo, un shimmy de hombros."""
    I = capturar(IDLE, 1)
    Id = I["dedos"]
    R = relajado(I)
    h0 = R["cadera_mat"].to_translation()
    T = 20
    w2 = 2 * math.pi / (2 * T)
    pies = {lado: Pie(R, lado, abre=14.0, x=13.0) for lado in ("l", "r")}
    y_pie = {lado: R[f"pie_{lado}"]["mat"].translation.y for lado in ("l", "r")}
    # cada dos tiempos el peso cambia de pie de un golpe y se queda (+x = su izquierda)
    sway = curva([(2, 3.4), (18, 3.0), (36, 2.4), (42, -3.4), (58, -3.0), (76, -2.4)], 4 * T)
    roll = curva([(2, -8.0), (18, -7.0), (36, -5.0), (42, 8.0), (58, 7.0), (76, 5.0)], 4 * T)
    giro = curva([(2, -5.0), (42, 5.0)], 4 * T)
    # por tiempo: las rodillas se doblan de golpe en el tiempo y rebotan, con otro chico en el "y"
    zc = curva([(0, 51.0), (2, 48.8), (8, 51.5), (12, 50.4), (16, 51.4)], T)
    pecho_afuera = curva([(0, -1.0), (2, -4.0), (6, -1.0), (10, -2.5), (14, -0.5)], T)
    pica = curva([(1, 0.0), (3, 9.0), (7, 1.0), (10, 4.0), (14, -4.0), (17, -2.0)], T)
    golpe = curva([(0, 0.0), (2, -12.0), (6, 0.0), (19, 0.0)], T)     # el talón del pie libre
    sube = curva([(2, 12.0), (8, 2.0), (22, 0.0), (38, 0.0)], 2 * T)    # el hombro izquierdo sube en los tiempos pares
    # el chasquido en los tiempos 2, 4, 6 y 8 (cuadros 20, 60, 100, 140)
    trona = curva([(10, 0.0), (17, 1.0), (24, 1.0), (32, 0.0)], 2 * T)
    prepara = curva([(14, 0.0), (18, 1.0), (19.5, 1.0), (20.5, 0.0), (30, 0.0)], 2 * T)
    truena = curva([(19.5, 0.0), (21, 1.0), (25, 0.3), (30, 0.0)], 2 * T)
    shimmy = curva([(0, 0.0), (119, 0.0), (122, 1.0), (137, 1.0), (140, 0.0)], n)

    def pose(t):
        col = [(pecho_afuera(t - i - 1), -2.6 * giro(t - i - 2) * fr, 1.5 * roll(t - i - 1) / 3)
               for i, fr in enumerate((0.3, 0.33, 0.37))]
        lean = sum(c[0] for c in col)
        cuello = (-0.4 * lean + 0.5 * pica(t - 1), 0.0, 0.0)
        cabeza = (-0.35 * lean - 4.0 + 0.8 * pica(t - 2), 0.0, 0.9 * roll(t - 6) + 2.0 * math.sin(w2 * (t - 4)))
        quijada = 2.0 + 0.6 * max(0.0, pica(t - 1))
        pelo = [(3.0 + 1.6 * (51 - zc(t - 3 - 0.7 * k)) + 0.5 * pica(t - 3 - 0.7 * k), 0.0, -1.4 * sway(t - 5 - 0.7 * k))
                for k in range(8)]
        e = trona(t)
        brazos = {
            "r": dict(alfa=6.0 + 6.0 * math.sin(2 * math.pi * (t - 8) / (4 * T)) + 12.0 * e,
                      codo=26.0 + 44.0 * e + 6.0 * (51 - zc(t - 2)) / 2.2,
                      muneca=entre(-10.0 + 14.0 * e - 2.0 * (51 - zc(t - 4)), -30, 30),
                      # con el peso en la pierna derecha la cadera se le viene encima a la mano: se abre
                      abre=13.0 + 6.0 * entre(-sway(t - 2) / 3.4, 0.0, 1.0), palma=("suelta", 30.0)),
            "l": dict(alfa=18.0 + 3.0 * math.sin(2 * math.pi * (t - 10) / (4 * T)), codo=62.0 - 2.0 * (51 - zc(t - 3)),
                      muneca=entre(-1.2 * (51 - zc(t - 5)), -18, 18), abre=13.0, palma=("arriba", 78.0)),
        }
        # el pie que no carga el peso golpea el talón en el tiempo
        pies_m, dp, rod = {}, {}, {}
        for lado in ("l", "r"):
            libre = entre((sway(t) if lado == "r" else -sway(t)) / 3.0, 0.0, 1.0)
            th = golpe(t) * libre
            A = pies[lado].apoyo(y_pie[lado], th)
            pies_m[lado] = {"mat": pies[lado].mat(A, th)}
            dp[lado] = -1.1 * th
            rod[lado] = (pies[lado].s * 17.0, -45.0, 40.0)
        dd = dedos_chasquido(Id, t, n, prepara(t), truena(t), amp_l=2.0, amp_r=4.0)
        p = variar(R, columna=col, cuello=cuello, cabeza=cabeza, quijada=quijada, pies=pies_m, rodillas=rod,
                   dedos_=dd, pelo=pelo)
        p["cadera_mat"] = cadera_en(R, (sway(t), 0.0, zc(t) - h0.z), (0.0, roll(t), giro(t)))
        p["_brazos"] = brazos
        sh = 10.0 * shimmy(t) * math.sin(2 * math.pi * (t - 120) / 5)
        p = con_hombros(p, (sube(t) + sh, 0.0), (sube(t - T) - sh, 0.0))
        return con_dedos_pie(p, dp["l"], dp["r"])

    return poner_ciclo("Propuesta_IdleFunky", n, pose)


def idle_funky2(n=160):
    """El idle funky menos robot (Oscar, 2026-12-02: "me gusta mucho, pero siento que se ve robotizado"; escogió
    tres de mis ideas). Es el mismo baile que idle_funky, con:
      1. acentos y swing: el 1 y el 3 de cada cuatro tiempos pesan más que el 2 y el 4 (rebote, pecho, cabeceo y
         talón; `ACENTO`) y el contratiempo cae tarde (cuadro 12-13 de 20, no 10)
      2. nada se frena en los extremos: las curvas van fluidas (`curva(..., fluida=True)`): baja de golpe en el
         tiempo y sube fluyendo, pasándose tantito; la cadera además dibuja un ocho lento que nunca para
      4. la cabeza sin metrónomo: cabecea más tarde que el cuerpo y cada vez de distinto tamaño, y en los tiempos 5
         y 6 deja de seguir el ritmo y voltea a su izquierda, como si viera algo, y regresa al groove en el 7
    La mano de la flama, el chasquido y el shimmy, como en el otro."""
    I = capturar(IDLE, 1)
    Id = I["dedos"]
    R = relajado(I)
    h0 = R["cadera_mat"].to_translation()
    T = 20
    w2 = 2 * math.pi / (2 * T)
    pies = {lado: Pie(R, lado, abre=14.0, x=13.0) for lado in ("l", "r")}
    y_pie = {lado: R[f"pie_{lado}"]["mat"].translation.y for lado in ("l", "r")}
    F = dict(fluida=True)
    sway = curva([(2, 3.6), (18, 3.0), (36, 2.2), (42, -3.6), (58, -3.0), (76, -2.2)], 4 * T, **F)
    roll = curva([(2, -8.5), (18, -7.0), (36, -4.5), (42, 8.5), (58, 7.0), (76, 4.5)], 4 * T, **F)
    giro = curva([(2, -5.0), (42, 5.0)], 4 * T, **F)
    # swing: el rebote chico del contratiempo cae tarde (13) y más chico
    zc = curva([(0, 51.0), (2, 48.6), (8, 51.7), (13, 50.6), (17, 51.3)], T, **F)
    pecho_afuera = curva([(0, -1.0), (2, -4.2), (7, -0.8), (12, -2.4), (16, -0.6)], T, **F)
    pica = curva([(1, 0.0), (4, 9.0), (8, 1.0), (13, 4.0), (16, -3.5), (18, -1.5)], T, **F)
    golpe = curva([(0, 0.0), (2, -12.0), (6, 0.0), (19, 0.0)], T)
    sube = curva([(2, 12.0), (8, 2.0), (22, 0.0), (38, 0.0)], 2 * T, **F)
    trona = curva([(10, 0.0), (17, 1.0), (24, 1.0), (32, 0.0)], 2 * T)
    prepara = curva([(14, 0.0), (18, 1.0), (19.5, 1.0), (20.5, 0.0), (30, 0.0)], 2 * T)
    truena = curva([(19.5, 0.0), (21, 1.0), (25, 0.3), (30, 0.0)], 2 * T)
    shimmy = curva([(0, 0.0), (119, 0.0), (122, 1.0), (137, 1.0), (140, 0.0)], n)
    # acentos por tiempo (de cuatro en cuatro: fuerte, débil, medio, débil) y de cuánto cabecea cada uno
    ACENTO = (1.2, 0.6, 0.95, 0.55, 1.2, 0.65, 1.0, 0.7)
    CABECEO = (1.0, 0.35, 0.8, 0.25, 0.3, 0.15, 1.1, 0.5)
    # en los tiempos 5 y 6 voltea a su izquierda (+y, medido como en la caminata) y regresa en el 7
    mira = curva([(0, 0.0), (78, 0.0), (90, 1.0), (112, 0.9), (124, 0.0)], n)

    def por_tiempo(tabla, t):
        u = t % n
        b = int(u // T) % 8
        s = (u % T) / T
        k = max(0.0, min(1.0, (s - 0.8) / 0.2))      # cambia al final del tiempo, cuando todo está en reposo
        k = k * k * (3 - 2 * k)
        return tabla[b] + (tabla[(b + 1) % 8] - tabla[b]) * k

    def zc_a(t):
        return 51.0 + (zc(t) - 51.0) * por_tiempo(ACENTO, t)

    def pecho_a(t):
        return -1.0 + (pecho_afuera(t) + 1.0) * por_tiempo(ACENTO, t)

    def pica_a(t):
        return pica(t) * por_tiempo(CABECEO, t)

    def pose(t):
        col = [(pecho_a(t - i - 1), -2.6 * giro(t - i - 2) * fr, 1.5 * roll(t - i - 1) / 3)
               for i, fr in enumerate((0.3, 0.33, 0.37))]
        lean = sum(c[0] for c in col)
        m = mira(t - 3)
        cuello = (-0.4 * lean + 0.4 * pica_a(t - 3), 7.0 * m, 0.0)
        cabeza = (-0.35 * lean - 4.0 + 0.8 * pica_a(t - 5) - 3.0 * m, 18.0 * m,
                  0.9 * roll(t - 8) * (1 - 0.6 * m) + 2.0 * math.sin(w2 * (t - 6)) + 5.0 * m)
        quijada = 2.0 + 0.6 * max(0.0, pica_a(t - 3))
        pelo = [(3.0 + 1.6 * (51 - zc_a(t - 3 - 0.7 * k)) + 0.5 * pica_a(t - 5 - 0.7 * k), 0.0,
                 -1.4 * sway(t - 5 - 0.7 * k) - 3.0 * m) for k in range(8)]
        e = trona(t)
        brazos = {
            "r": dict(alfa=6.0 + 6.0 * math.sin(2 * math.pi * (t - 8) / (4 * T)) + 12.0 * e,
                      codo=26.0 + 44.0 * e + 6.0 * (51 - zc_a(t - 2)) / 2.2,
                      muneca=entre(-10.0 + 14.0 * e - 2.0 * (51 - zc_a(t - 4)), -30, 30),
                      abre=13.0 + 6.0 * entre(-sway(t - 2) / 3.6, 0.0, 1.0), palma=("suelta", 30.0)),
            "l": dict(alfa=18.0 + 3.0 * math.sin(2 * math.pi * (t - 10) / (4 * T)), codo=62.0 - 2.0 * (51 - zc_a(t - 3)),
                      muneca=entre(-1.2 * (51 - zc_a(t - 5)), -18, 18), abre=13.0, palma=("arriba", 78.0)),
        }
        pies_m, dp, rod = {}, {}, {}
        for lado in ("l", "r"):
            libre = entre((sway(t) if lado == "r" else -sway(t)) / 3.0, 0.0, 1.0)
            th = golpe(t) * libre * por_tiempo(ACENTO, t)
            A = pies[lado].apoyo(y_pie[lado], th)
            pies_m[lado] = {"mat": pies[lado].mat(A, th)}
            dp[lado] = -1.1 * th
            rod[lado] = (pies[lado].s * 17.0, -45.0, 40.0)
        dd = dedos_chasquido(Id, t, n, prepara(t), truena(t), amp_l=2.0, amp_r=4.0)
        p = variar(R, columna=col, cuello=cuello, cabeza=cabeza, quijada=quijada, pies=pies_m, rodillas=rod,
                   dedos_=dd, pelo=pelo)
        # la cadera dibuja un ocho lento encima del baile: nunca se queda quieta
        ocho_x = 0.5 * math.sin(2 * math.pi * t / (2 * T))
        ocho_y = 0.4 * math.sin(4 * math.pi * t / (2 * T))
        p["cadera_mat"] = cadera_en(R, (sway(t) + ocho_x, ocho_y, zc_a(t) - h0.z), (0.0, roll(t), giro(t)))
        p["_brazos"] = brazos
        sh = 10.0 * shimmy(t) * math.sin(2 * math.pi * (t - 120) / 5)
        p = con_hombros(p, (sube(t) * por_tiempo(ACENTO, t) + sh, 0.0), (sube(t - T) * por_tiempo(ACENTO, t - T) - sh, 0.0))
        return con_dedos_pie(p, dp["l"], dp["r"])

    return poner_ciclo("Propuesta_IdleFunky2", n, pose)


# ================================================================ se duerme / despierta (rubber hose)
def pelo_(rx, rz=0.0):
    """El pelo doblado rx (+ = las puntas al frente) y rz (+ = hacia su derecha), más en los picos de atrás."""
    return [(rx * (0.6 + 0.08 * k), 0.0, rz * (0.6 + 0.08 * k)) for k in range(8)]


def _con_retrasos(fn):
    """Corre fn con retrasos de caricatura: la cabeza 3 cuadros detrás del cuerpo, la mano derecha 2 y la de la
    flama 4 (los brazos no se mueven en espejo), los dedos y los hombros 4 y el pelo, aparte de la cabeza, 5."""
    viejo_r, viejo_g = dict(RETRASO), {k: list(v) for k, v in GRUPOS.items()}
    try:
        RETRASO.update({"cabeza": 3, "manos": 2, "mano_l": 4, "dedos": 4, "pelo": 5})
        GRUPOS["cabeza"] = [n for n in GRUPOS["cabeza"] if n not in PELO]
        GRUPOS["pelo"] = list(PELO)
        # el polo de cada codo va con su mano: adelantado, entre llaves el brazo rodaba solo y la muñeca se torcía
        # contra el antebrazo (hasta 58° en la subida de se duerme, donde las llaves piden 10–20)
        GRUPOS["manos"] = ["ctl_mano_ik.r", "ctl_codo.r"]
        GRUPOS["mano_l"] = ["ctl_mano_ik.l", "ctl_codo.l"]
        for g, nombres in GRUPOS.items():
            if g not in ("manos", "mano_l"):
                GRUPOS[g] = [n for n in nombres if n not in ("ctl_codo.r", "ctl_codo.l")]
        return fn()
    finally:
        RETRASO.clear()
        RETRASO.update(viejo_r)
        GRUPOS.clear()
        GRUPOS.update(viejo_g)


def poner_toon(poses, fin):
    """Como poner_animado, pero el retraso de cada grupo nunca pasa de la mitad del tramo a la pose siguiente: con
    retraso, la llave de una mano podía caer después de la llave exacta que seguía y la mano cruzaba el cuerpo (la
    de despertar de ayer, cuadros 19 a 30); recortado a un cuadro antes, el grupo atrasado brincaba en un cuadro.
    Cada giro se guarda con el signo del cuaternión de su llave anterior: Blender interpola cada componente y, con
    el signo volteado, la mano daba media vuelta de más entre dos llaves (cuadros 80 a 82 de se duerme)."""
    previo = {}
    for i, item in enumerate(poses):
        f, pose = item[0], item[1]
        aplicar(pose)
        for nombres in GRUPOS.values():
            for n in nombres:
                pb = PB[n]
                if pb.rotation_mode != "QUATERNION":
                    continue
                q = pb.rotation_quaternion.copy()
                if n in previo and previo[n].dot(q) < 0:
                    q.negate()
                    pb.rotation_quaternion = q
                previo[n] = q
        exacto = i == 0 or f >= fin or (len(item) > 2 and item[2])
        viejo = dict(RETRASO)
        if exacto:
            for k in RETRASO:
                RETRASO[k] = 0
        elif i + 1 < len(poses):
            sig = poses[i + 1][0]
            for k in RETRASO:
                RETRASO[k] = max(0, min(RETRASO[k], (sig - f) // 2))
        llave_grupos(f, fin=fin)
        RETRASO.update(viejo)


def caja_de(pose, pieza):
    """(mínimo, máximo) en cm de la pieza con la pose puesta."""
    ad = ARM.animation_data
    antes, antes_slot = ad.action, ad.action_slot
    ad.action = None
    aplicar(pose)
    bpy.context.view_layer.update()
    dg = bpy.context.evaluated_depsgraph_get()
    vs, _ = _malla(bpy.data.objects[pieza], dg)
    ad.action = antes
    if antes is not None:
        ad.action_slot = antes_slot
    lo = Vector([min(v[i] for v in vs) * 100 for i in range(3)])
    hi = Vector([max(v[i] for v in vs) * 100 for i in range(3)])
    return lo, hi


def cabeza_de(pose, hueso):
    """La cabeza del hueso (cm, armature) con la pose puesta."""
    ad = ARM.animation_data
    antes, antes_slot = ad.action, ad.action_slot
    ad.action = None
    aplicar(pose)
    bpy.context.view_layer.update()
    h = PB[hueso].head.copy()
    ad.action = antes
    if antes is not None:
        ad.action_slot = antes_slot
    return h


def palma_flama_al_frente(R):
    """La pose de pie con la palma izquierda volteada al frente: con la del relajado (hacia el muslo) la flama, que
    flota 16.5 cm frente a la palma, quedaba metida en la pierna."""
    p = dict(R)
    p["mano_l"] = {"mat": mano_mat(R["mano_l"]["mat"].translation, (0.08, -0.2, -1.0), (0.55, 0.83, 0.0))}
    return p


PIERNAS = ("Egg_Leg1_L", "Egg_Leg2_L", "Egg_Leg1_R", "Egg_Leg2_R", "Egg_Pelvis")


def brazos_en_v(pose, largo=45.0):
    """Los brazos arriba en V para estirarse, como la referencia de Oscar (2026-12-02): el derecho casi derecho hacia
    arriba con la muñeca doblada y la palma al cielo, el de la flama más abierto con la palma al frente (la flama
    queda delante de la mano, lejos de la cabeza). Se miden desde los hombros de esa pose: con la cabeza tan grande y
    los brazos de 54 cm, las manos quedan a los lados de la cabeza, no encima. Estirarse es con los brazos rectos
    (Oscar, 2026-12-02: "¡que estire los brazos!"): la mano va más lejos de lo que alcanza el brazo (`largo` > 54) y
    el codo queda derecho."""
    hl, hr = cabeza_de(pose, "arm_stretch.l"), cabeza_de(pose, "arm_stretch.r")
    dr = Vector((-0.44, 0.16, 0.88)).normalized()
    dl = Vector((0.66, 0.16, 0.73)).normalized()
    manos = {"r": {"mat": mano_mat(hr + dr * largo, (dr + Vector((0, 0.45, 0))).normalized(), (-1, 0, 0.4))},
             "l": {"mat": mano_mat(hl + dl * (largo - 3), (dl + Vector((0, 0.35, 0))).normalized(), (0, 1, -0.2))}}
    p = variar(pose, manos=manos)
    for lado, afuera in (("r", Vector((-1, 0, 0.2))), ("l", Vector((1, 0, 0.2)))):
        for _ in range(8):
            piezas = ("Egg_Arm1_L", "Egg_Arm2_L") if lado == "l" else ("Egg_Arm1_R", "Egg_Arm2_R")
            if max(_hondura(p, pz, ("Egg_Head", "Egg_Jaw")) for pz in piezas) < -1.0:
                break
            M = p[f"mano_{lado}"]["mat"]
            p = variar(p, manos={lado: {"mat": Matrix.Translation(afuera.normalized() * 2.0) @ M}})
    return {"r": p["mano_r"], "l": p["mano_l"]}


def _medir_brazo(pose, lado):
    """(giro, doblez) de la muñeca contra el antebrazo y el ángulo del codo, con la pose puesta (sin la acción)."""
    ad = ARM.animation_data
    antes, antes_slot = ad.action, ad.action_slot
    ad.action = None
    aplicar(pose)
    bpy.context.view_layer.update()
    tw, sw = _giro_relativo(PB, f"forearm_stretch.{lado}", f"hand.{lado}")
    a, c, m = (PB[f"{b}.{lado}"].head.copy() for b in ("arm_stretch", "forearm_stretch", "hand"))
    ad.action = antes
    if antes is not None:
        ad.action_slot = antes_slot
    return tw, sw, math.degrees((a - c).angle(m - c))


def _dif_giro(a, b):
    return abs((a - b + 180) % 360 - 180)


def polo_para_giro(pose, lado, meta, radio=40.0, pasos=36):
    """Con el brazo derecho, el polo del codo solo decide hacia dónde rueda el brazo y la mano se queda igual: el polo,
    en una vuelta alrededor de la línea hombro–mano, con que la muñeca gira lo más cerca de `meta` grados contra el
    antebrazo."""
    h = cabeza_de(pose, f"arm_stretch.{lado}")
    m = pose[f"mano_{lado}"]["mat"].translation
    eje = (m - h).normalized()
    u = Vector((0, 1, 0))
    u = (u - u.dot(eje) * eje).normalized()
    v = eje.cross(u)
    mid = (h + m) / 2
    mejor = None
    for k in range(pasos):
        ang = 2 * math.pi * k / pasos
        polo = tuple(mid + (u * math.cos(ang) + v * math.sin(ang)) * radio)
        d = _dif_giro(_medir_brazo(variar(pose, codos={lado: polo}), lado)[0], meta)
        if mejor is None or d < mejor[0]:
            mejor = (d, polo)
    return mejor[1]


def mano_para_giro(pose, lado, pos, dedos_hacia, meta, pasos=36):
    """La matriz de la mano en `pos` con los dedos hacia `dedos_hacia`, rodada alrededor de ellos hasta que la muñeca
    gire lo más cerca de `meta` grados contra el antebrazo (con el polo que ya trae la pose)."""
    Y = Vector(dedos_hacia).normalized()
    u = Vector((0, 0, 1)) if abs(Y.z) < 0.9 else Vector((1, 0, 0))
    u = (u - u.dot(Y) * Y).normalized()
    v = Y.cross(u)
    mejor = None
    for k in range(pasos):
        ang = 2 * math.pi * k / pasos
        M = mano_mat(pos, Y, u * math.cos(ang) + v * math.sin(ang))
        d = _dif_giro(_medir_brazo(variar(pose, manos={lado: {"mat": M}}), lado)[0], meta)
        if mejor is None or d < mejor[0]:
            mejor = (d, M)
    return mejor[1]


def _marco_brazo(h, m):
    """Los ejes alrededor de la línea hombro–mano (u: hacia atrás, v = eje × u), los mismos de polo_para_giro."""
    eje = (m - h).normalized()
    u = Vector((0, 1, 0))
    u = (u - u.dot(eje) * eje).normalized()
    return u, eje.cross(u)


def fase_polo(pose, lado):
    """En qué ángulo (grados) alrededor de la línea hombro–mano está el polo del codo (0: hacia atrás)."""
    h = cabeza_de(pose, f"arm_stretch.{lado}")
    m = pose[f"mano_{lado}"]["mat"].translation
    u, v = _marco_brazo(h, m)
    q = Vector(pose[f"codo_{lado}"]) - (h + m) / 2
    return math.degrees(math.atan2(q.dot(v), q.dot(u)))


def mezcla_ang(a, b, t):
    return a + ((b - a + 180) % 360 - 180) * t


def brazos_cayendo(pose, elev, largo, metas, fases):
    """Los brazos soltándose del estirón en arco por los lados (Oscar, 2026-12-02, cuadro 86 de se duerme: "se tuerce
    mal y de una forma anti natural"; bajando derecho hacia la pose de pie la mano pasaba junto al hombro, el codo se
    doblaba a 58° y la muñeca derecha se desenrollaba 160° en seis cuadros). Cada mano en el plano del frente, a
    `elev[lado]` grados sobre la horizontal y `largo` cm del hombro (54 es el brazo derecho), con los dedos siguiendo
    al brazo y un poco caídos; el polo del codo a `fases[lado]` grados alrededor del brazo (entre el del estirón y el
    de pie: saltando de un lado al otro, el polo cruzaba la línea del brazo y el brazo daba la vuelta entera) y la
    muñeca girada `metas[lado]` contra el antebrazo."""
    dirs = {}
    for lado, s in (("l", 1), ("r", -1)):
        e = math.radians(elev[lado])
        dirs[lado] = Vector((s * math.cos(e), 0.08, math.sin(e)))
    return brazos_en_arco(pose, dirs, largo, metas, fases)


def brazos_en_arco(pose, dirs, largo, metas, fases):
    """Cada mano a `largo` cm del hombro hacia `dirs[lado]` (una llave del arco que dibuja el brazo: entre llaves la
    mano va en línea recta y, si están lejos, pasa junto al hombro y el codo se dobla de golpe), con los dedos
    siguiendo al brazo y un poco caídos, el polo del codo a `fases[lado]` grados alrededor del brazo y la muñeca girada
    `metas[lado]` contra el antebrazo. `largo` puede ser un número o uno por lado."""
    p = pose
    for lado in ("l", "r"):
        h = cabeza_de(p, f"arm_stretch.{lado}")
        d = Vector(dirs[lado]).normalized()
        pos = h + d * (largo[lado] if isinstance(largo, dict) else largo)
        u, v = _marco_brazo(h, pos)
        f = math.radians(fases[lado])
        p = variar(p, codos={lado: tuple((h + pos) / 2 + (u * math.cos(f) + v * math.sin(f)) * 40)})
        M = mano_para_giro(p, lado, pos, (d + Vector((0, 0, -0.35))).normalized(), metas[lado])
        p = variar(p, manos={lado: {"mat": M}})
    return p


def mano_natural(pose, lado, giro=0.0, dobla=0.0):
    """La matriz de la mano en línea con su antebrazo, como en el reposo del esqueleto, girada `giro` grados sobre su
    eje y doblada `dobla` grados hacia el dorso, en el lugar donde la pose ya la tiene. Con la muñeca girada contra el
    antebrazo, los huesos de giro reparten la torsión y adelgazan la malla (Oscar, 2026-12-04: "esa rotación
    equivocada hace que los huesos se hagan flacos"). El antebrazo sale del IK de la pose, que no depende de cómo va
    girada la mano."""
    ad = ARM.animation_data
    antes, antes_slot = ad.action, ad.action_slot
    ad.action = None
    aplicar(pose)
    bpy.context.view_layer.update()
    A = PB[f"forearm_stretch.{lado}"].matrix.copy()
    ad.action = antes
    if antes is not None:
        ad.action_slot = antes_slot
    reposo = BN[f"forearm_stretch.{lado}"].matrix_local.inverted() @ BN[f"hand.{lado}"].matrix_local
    q = A.to_quaternion() @ reposo.to_quaternion() @ Quaternion((1, 0, 0), math.radians(dobla)) @ Quaternion((0, 1, 0), math.radians(giro))
    M = q.to_matrix().to_4x4()
    M.translation = pose[f"mano_{lado}"]["mat"].translation
    return M


# El estirón: la mano derecha en línea con su antebrazo (giro casi cero) y la muñeca doblada hacia el dorso para que
# la palma vea al cielo, con el polo natural del codo (atrás y afuera). Antes giraba 172° contra el antebrazo y luego,
# rodando el brazo con el polo, 86°: el brazo rotaba hacia atrás y los huesos se adelgazaban.
GIRO_ESTIRON_R = 10.0
DOBLA_ESTIRON_R = 25.0


def dormir_entra_toon(fin=218):
    """Se duerme (Oscar, 2026-12-02: la anterior "se ve speed up": demasiadas acciones y movimientos grandes en 3 a 5
    cuadros). Pocas acciones a velocidad natural, los movimientos grandes en 10 a 16 cuadros:
      1-40    le pesa el cuerpo: caen los hombros y se le va la cabeza
      40-106  el bostezo: toma aire encogiéndose, se estira con los brazos en V (como la referencia de Oscar), se
              queda estirado, suelta los brazos y se le columpian
      106-146 mira el piso, las rodillas se le doblan, busca el piso con las manos y cae sentado con un rebote
      146-179 se recarga en los codos y se tira de espaldas con un rebotito
      179-218 sube las manos a la panza, cruza los pies y suspira
    Acaba en la pose de dormido de las del sitio (la cobija se calculó sobre ella)."""
    I = capturar(IDLE, 1)
    Id = I["dedos"]
    R = relajado(I)
    S = pose_dormido(I)
    Sm = a_matrices(S)
    Rf = palma_flama_al_frente(R)
    H = con_hombros
    rel = lambda ajuste=None: dedos(Id, "relajada", "relajada", ajuste)
    poses = [(1, Rf)]
    # le pesa el cuerpo: caen los hombros y se le va la cabeza
    poses.append((16, H(variar(Rf, cadera_mueve=(0, 0, -2), columna=[(4, 0, 1), (5, 0, 1), (4, 0, 1)], cuello=(4, 0, 0),
                               cabeza=(12, 0, 5), quijada=4, manos={"l": {"mueve": (1, -1, -2)}, "r": {"mueve": (-1, -2, -3)}},
                               dedos_=rel({("l", "index"): (6, 4, 0), ("r", "pinky"): (4, 0, 0)}), pelo=pelo_(5, 2)),
                        (-8, 0), (-10, 0))))
    poses.append((30, H(variar(Rf, cadera_mueve=(0, 0, -3), columna=[(6, 0, 1)] * 3, cuello=(8, 0, 0), cabeza=(22, 0, 7),
                               quijada=8, manos={"l": {"mueve": (1, -2, -3)}, "r": {"mueve": (-1, -3, -4)}}, dedos_=rel(),
                               pelo=pelo_(9, 3)), (-11, 0), (-12, 0))))
    # toma aire encogiéndose (la cabeza sube con el aire)...
    poses.append((40, H(variar(Rf, cadera_mueve=(0, 1, -5), columna=[(9, 0, 0), (9, 0, 0), (7, 0, 0)], cuello=(2, 0, 0),
                               cabeza=(6, 0, 0), quijada=6, manos={"l": {"mueve": (0, 5, -1)}, "r": {"mueve": (0, 6, -1)}},
                               dedos_=dedos(Id, "puno", "puno"), pelo=pelo_(8)), (8, -4), (8, -4))))
    # ...y se estira con los brazos en V: el pecho abierto, la cabeza ladeada y la boca abierta
    def estiron(f, k):
        base = H(variar(Rf, cadera_mueve=(0, 0, 2.5 + 1.0 * k), columna=[(-6 - k, 0, -1), (-7 - k, 0, -1), (-5 - k, 0, -1)],
                        cuello=(-6, 0, -4), cabeza=(-10 - 2 * k, 0, -12 - 2 * k), quijada=30 + 3 * k, pelo=pelo_(-10, -4)),
                 (20 + k, 2), (20 + k, 2))
        p = variar(base, manos=brazos_en_v(base, 58 + k), codos={"l": (70, 30, 110), "r": (-60, 30, 130)},
                   dedos_=dedos(Id, "relajada", "relajada", {("r", "index"): (-8, -6, 0), ("l", "pinky"): (6, 4, 0)}))
        # la mano derecha en línea con su antebrazo y doblada hacia el dorso (la palma al cielo)
        return (f, variar(p, manos={"r": {"mat": mano_natural(p, "r", GIRO_ESTIRON_R, DOBLA_ESTIRON_R)}}))
    e56 = estiron(56, 0)
    # los brazos suben por enfrente en arco hasta la V (derecho desde la cadera, la mano pasaba junto al hombro, los codos
    # se doblaban a 45° y el antebrazo derecho brincaba 71° en un cuadro); el polo y el giro de la muñeca, parejos
    p40 = poses[-1][1]

    def subiendo(t):
        L = lambda a, b: tuple(x + (y - x) * t for x, y in zip(a, b))
        col = [L(a, b) for a, b in zip([(9, 0, 0), (9, 0, 0), (7, 0, 0)], [(-6, 0, -1), (-7, 0, -1), (-5, 0, -1)])]
        return H(variar(Rf, cadera_mueve=L((0, 1, -5), (0, 0, 2.5)), columna=col, cuello=L((2, 0, 0), (-6, 0, -4)),
                        cabeza=L((6, 0, 0), (-10, 0, -12)), quijada=6 + 24 * t, dedos_=rel(), pelo=pelo_(8 - 18 * t, -4 * t)),
                 L((8, -4), (20, 2)), L((8, -4), (20, 2)))
    fase = {l: (fase_polo(p40, l), fase_polo(e56[1], l)) for l in "lr"}
    giro = {l: (_medir_brazo(p40, l)[0], _medir_brazo(e56[1], l)[0]) for l in "lr"}
    for f, t, d, largo in ((45, 0.25, lambda s: (0.3 * s, -0.8, -0.5), 49.0), (49, 0.5, lambda s: (0.38 * s, -0.9, 0.1), 51.0),
                           (53, 0.75, lambda s: (0.45 * s, -0.5, 0.75), 54.5)):
        poses.append((f, brazos_en_arco(subiendo(t), {"l": d(1), "r": d(-1)}, largo,
                                        {l: mezcla_ang(*giro[l], t) for l in "lr"}, {l: mezcla_ang(*fase[l], t) for l in "lr"})))
    poses.append(e56)
    poses.append(estiron(68, 1.5))
    poses.append(estiron(78, 1))

    # suelta los brazos: caen en arco por los lados, casi derechos, y se columpian una vez; el cuerpo se suelta con ellos
    def soltando(t):
        L = lambda a, b: tuple(x + (y - x) * t for x, y in zip(a, b))
        col = [L(a, b) for a, b in zip([(-7, 0, -1), (-8, 0, -1), (-6, 0, -1)], [(8, 0, 0), (9, 0, 0), (8, 0, 0)])]
        return H(variar(Rf, cadera_mueve=L((0, 0, 3.5), (0, 0, -3)), columna=col, cuello=L((-6, 0, -4), (6, 0, 0)),
                        cabeza=L((-12, 0, -14), (12, 0, 0)), quijada=33 + (8 - 33) * t, dedos_=rel(),
                        pelo=pelo_(-10 + 22 * t, -4 + 4 * t)), L((21, 2), (-12, 0)), L((21, 2), (-12, 0)))
    p88 = H(variar(Rf, cadera_mueve=(0, 0, -3), columna=[(8, 0, 0), (9, 0, 0), (8, 0, 0)], cuello=(6, 0, 0),
                   cabeza=(12, 0, 0), quijada=8, manos={"l": {"mueve": (4, 5, 2)}, "r": {"mueve": (-4, 6, 2)}},
                   dedos_=rel(), pelo=pelo_(12)), (-12, 0), (-12, 0))
    p78 = poses[-1][1]
    fase = {l: (fase_polo(p78, l), fase_polo(p88, l)) for l in "lr"}
    giro = {l: (_medir_brazo(p78, l)[0], _medir_brazo(p88, l)[0]) for l in "lr"}
    # caen cada vez más rápido (como con la gravedad); una llave cada ~30° de arco y la mano más lejos que el brazo hasta
    # pasar la horizontal: entre dos llaves la mano va en línea recta, la cuerda pasa más cerca del hombro que el arco y,
    # con llaves espaciadas, el codo se doblaba de golpe (de 180° a 142° en un cuadro)
    for f, tc, t, elev, largo in ((81, 0.2, 0.25, {"l": 38, "r": 45}, 57.5), (83, 0.45, 0.5, {"l": 10, "r": 15}, 56.5),
                                  (85, 0.75, 0.75, {"l": -30, "r": -30}, 53.6)):
        poses.append((f, brazos_cayendo(soltando(tc), elev, largo, {l: mezcla_ang(*giro[l], t) for l in "lr"},
                                        {l: mezcla_ang(*fase[l], t) for l in "lr"})))
    poses.append((88, p88))
    poses.append((96, H(variar(Rf, cadera_mueve=(0, 0, -2), columna=[(7, 0, 0)] * 3, cuello=(4, 0, 0), cabeza=(12, 0, 0), quijada=4,
                               manos={"l": {"mueve": (0, -6, 2)}, "r": {"mueve": (0, -7, 2)}}, dedos_=rel(), pelo=pelo_(8)),
                        (-10, 0), (-10, 0))))
    # mira el piso
    poses.append((106, H(variar(Rf, cadera_mueve=(0, 0, -2.5), columna=[(9, 2, 0)] * 3, cuello=(8, 0, 0), cabeza=(22, 6, 6),
                                quijada=2, dedos_=rel(), pelo=pelo_(8, 3)), (-8, 0), (-8, 0)), True))
    # las rodillas se le doblan y busca el piso con las manos un poco arriba de donde se apoyan sentado
    sentado = cuerpo(R, (0, 18, 11), (-15, 0, 0), columna=[(4, 0, 0)] * 3, cuello=(6, 0, 0), cabeza=(4, 0, 0), quijada=4,
                     manos={"l": M_piso_atras("l"), "r": M_piso_atras("r")},
                     pies={"l": ((12, -42, 5), (10, 8, 0)), "r": ((-12, -42, 5), (10, -8, 0))},
                     codos={"l": (45, 50, 30), "r": (-45, 50, 30)}, rodillas={"l": (16, -20, 70), "r": (-16, -20, 70)},
                     dedos_=dedos(Id, "apoyada", "apoyada"))
    sentado = mover_pies(apoyar_partes(sentado), 0.6)
    sm = a_matrices(sentado)
    arriba = lambda lado: Matrix.Translation((0, 4, 5)) @ sm[f"mano_{lado}"]["mat"]
    bajando = cuerpo(R, (0, 16, 24), (-12, 0, 0), columna=[(4, 0, 0)] * 3, cuello=(8, 0, 0), cabeza=(4, 0, 0), quijada=8,
                     manos={"l": arriba("l"), "r": arriba("r")},
                     pies={"l": ((16, -22, 5), (0, 8, 0)), "r": ((-16, -22, 5), (0, -8, 0))},
                     codos={"l": (45, 50, 40), "r": (-45, 50, 40)}, rodillas={"l": (50, -40, 50), "r": (-50, -40, 50)},
                     dedos_=dedos(Id, "abierta", "abierta"), pelo=pelo_(-6))
    poses.append((113, H(variar(Rf, cadera_mueve=(0, 4, -9), columna=[(7, 0, 0)] * 3, cuello=(6, 0, 0), cabeza=(14, 3, 3),
                                quijada=6, manos={"l": {"mueve": (8, 12, 4)}, "r": {"mueve": (-8, 12, 4)}},
                                rodillas={"l": (40, -50, 36), "r": (-40, -50, 36)}, dedos_=dedos(Id, "abierta", "abierta"),
                                pelo=pelo_(4)), (-4, 0), (-4, 0)), True))
    poses.append((121, mover_pies(apoyar_partes(bajando, partes=("pie_l", "pie_r")), 0.8)))
    # cae sentado: el tronco se sigue de largo, regresa y se queda ladeado
    poses.append((126, sentado, True))
    poses.append((131, variar(sm, columna=[(10, 0, 0)] * 3, cabeza=(12, 0, 0), quijada=8, pelo=pelo_(14)), True))
    poses.append((138, variar(sm, columna=[(-4, 0, 0)] * 3, cabeza=(-5, 0, 0), quijada=4, pelo=pelo_(-6)), True))
    poses.append((146, variar(sm, columna=[(2, 0, 0)] * 3, cabeza=(7, 0, 8), quijada=6, pelo=pelo_(4, 4)), True))
    # se recarga en los codos y se tira de espaldas con un rebotito
    codos = cuerpo(R, (0, 14, 11), (-45, 0, 0), cuello=(14, 0, 0), cabeza=(10, 0, 0), quijada=10,
                   manos={"l": M_piso_atras("l", 46, 26), "r": M_piso_atras("r", 46, 26)},
                   pies={"l": ((12, -49, 5), (25, 8, 0)), "r": ((-12, -49, 5), (25, -8, 0))},
                   codos={"l": (50, 75, 45), "r": (-50, 75, 45)}, rodillas={"l": (16, -30, 60), "r": (-16, -30, 60)},
                   dedos_=dedos(Id, "apoyada", "apoyada"))
    codos = mover_pies(apoyar_partes(codos, holgura_manos=2.4), 1.0)
    poses.append((160, codos, True))
    acost = cuerpo(R, (0, -6, 11), (-80, 0, 0), cuello=(10, 0, 0), cabeza=(10, 0, 0), quijada=10,
                   manos={"l": M_piso_lado("l", 2, 30), "r": M_piso_lado("r", 2, 30)},
                   pies={"l": ((12, -64, 5), (30, 10, 0)), "r": ((-12, -64, 5), (30, -10, 0))},
                   codos={"l": (55, 25, 35), "r": (-55, 25, 35)}, rodillas={"l": (16, -40, 50), "r": (-16, -40, 50)},
                   dedos_=dedos(Id, "relajada", "relajada"))
    acost = mover_pies(apoyar_partes(acost, holgura_manos=2.4), 2.0)
    acostm = a_matrices(acost)
    poses.append((169, acost, True))
    poses.append((174, variar(acostm, cadera_mueve=(0, 0, 1.5), cabeza=(3, 0, 0),
                              manos={"l": {"mueve": (1, 0, 4)}, "r": {"mueve": (-1, 0, 4)}},
                              pies={"l": {"mueve": (0, 0, 5)}, "r": {"mueve": (0, 0, 4)}})))
    poses.append((179, acost, True))
    # sube las manos a la panza, cruza los pies y suspira
    poses.append((189, variar(acostm, manos={"l": {"mueve": (4, 0, 18)}, "r": {"mueve": (-4, 0, 20)}}, dedos_=rel())))
    poses.append((197, variar(Sm, quijada=12, manos={"l": {"mueve": (7, 0, 9)}, "r": {"mueve": (-7, 0, 12)}},
                              pies={"r": {"mueve": (-6, 0, 12)}}, dedos_=dedos(Id, "panza", "panza"))))
    poses.append((204, variar(Sm, quijada=12), True))
    poses.append((212, variar(respira(Sm, Id), quijada=18), True))
    poses.append((fin, S))
    globals()["POSES_ENTRA"] = poses

    def hacer():
        act = nueva_accion("Propuesta_DormirEntra", fin)
        poner_toon(poses, fin)
        return act
    return _con_retrasos(hacer)


def dormir_sale_toon(fin=212):
    """Despierta (Oscar, 2026-12-02: "cuando se estira más bien parece que está haciendo otra cosa", con su
    referencia de alguien sentado en la cama con los brazos arriba en V; y "se ve speed up"). Pocas acciones a
    velocidad natural, los movimientos grandes en 10 a 16 cuadros:
      1-40    mueve los dedos, voltea, respira hondo y baja las manos a los lados
      40-72   se sienta: se recarga en los codos y sube hasta quedar sentado con las manos en las piernas
      72-138  se estira sentado como la referencia: toma aire, sube los brazos en V con el pecho abierto, la cabeza
              ladeada y un bostezo, se queda estirado y los suelta a las piernas con un suspiro
      138-212 recoge los pies, se impulsa al frente, sube en cuclillas, se para y da dos pasitos
    Sale de la pose de dormido y acaba de pie y suelto."""
    I = capturar(IDLE, 1)
    Id = I["dedos"]
    R = relajado(I)
    S = pose_dormido(I)
    Sm = a_matrices(S)
    Rf = palma_flama_al_frente(R)
    H = con_hombros
    rel = lambda ajuste=None: dedos(Id, "relajada", "relajada", ajuste)
    poses = [(1, Sm)]
    # mueve los dedos y voltea, respira hondo
    poses.append((12, variar(Sm, cabeza=(2, 10, 0), quijada=8,
                             dedos_=dedos(Id, "panza", "panza", {("r", "index"): (-12, -6, 0), ("l", "pinky"): (-10, 0, 0)})), True))
    poses.append((26, variar(respira(Sm, Id), cuello=(5, 0, 0), cabeza=(-6, -4, 0), quijada=18), True))
    # las manos bajan a los lados por fuera y descruza los pies
    Mpr = Sm["pie_r"]["mat"]
    pies_d = {"l": {"mueve": (3, -3, 0)},
              "r": {"mat": Matrix.Translation((-15 - Mpr.translation.x, -3, 5 - Mpr.translation.z)) @ Mpr}}
    poses.append((30, variar(Sm, quijada=10, manos={"l": {"mueve": (2, 0, 9)}, "r": {"mueve": (-2, 0, 10)}}, pies=pies_d,
                             dedos_=rel()), True))
    poses.append((35, variar(Sm, quijada=6, manos={"l": {"mat": mano_mat((36, 16, 46), (0.6, -0.3, -0.7), (0, 0, 1))},
                                                    "r": {"mat": mano_mat((-36, 18, 48), (-0.6, -0.3, -0.7), (0, 0, 1))}},
                             codos={"l": (60, 30, 30), "r": (-60, 30, 30)}, pies=pies_d, dedos_=rel())))
    tendido = variar(Sm, quijada=4, manos={"l": {"mat": M_piso_lado("l", 22, 36)}, "r": {"mat": M_piso_lado("r", 22, 36)}},
                     codos={"l": (55, 70, 40), "r": (-55, 70, 40)}, pies=pies_d, dedos_=rel())
    tendido = apoyar_partes(tendido, partes=("mano_l", "mano_r"), holgura_manos=2.4)
    poses.append((41, tendido, True))
    # se recarga en los codos...
    codos = cuerpo(R, (0, 14, 11), (-45, 0, 0), cuello=(14, 0, 0), cabeza=(10, 0, 0), quijada=4,
                   manos={"l": M_piso_atras("l", 46, 26), "r": M_piso_atras("r", 46, 26)},
                   pies={"l": ((12, -49, 5), (25, 8, 0)), "r": ((-12, -49, 5), (25, -8, 0))},
                   codos={"l": (50, 75, 45), "r": (-50, 75, 45)}, rodillas={"l": (16, -30, 60), "r": (-16, -30, 60)},
                   dedos_=dedos(Id, "apoyada", "apoyada"))
    codos = mover_pies(apoyar_partes(codos, holgura_manos=2.4), 0.6)
    cm = a_matrices(codos)
    tdm = a_matrices(tendido)
    medio_mano = lambda lado: Matrix.Translation(((tdm[f"mano_{lado}"]["mat"].translation + cm[f"mano_{lado}"]["mat"].translation) / 2
                                                   - cm[f"mano_{lado}"]["mat"].translation + Vector((0, 0, 9)))) @ cm[f"mano_{lado}"]["mat"]
    poses.append((48, variar(cm, cadera_mueve=(0, -3, 1), columna=[(-6, 0, 0)] * 3,
                             manos={"l": {"mat": medio_mano("l")}, "r": {"mat": medio_mano("r")}}, dedos_=rel()), True))
    poses.append((55, codos, True))
    # ...y sube hasta quedar sentado, las manos por fuera a las piernas (la de la flama sobre la rodilla, la palma
    # hacia abajo y afuera: la flama queda al lado de la pierna)
    sl = cuerpo(R, (0, 12, 11), (-6, 0, 0), columna=[(3, 0, 0)] * 3, cuello=(4, 0, 0), cabeza=(2, 0, 0), quijada=2,
                manos={"l": mano_mat((19, -24, 30), (0.15, -1, -0.2), (-0.7, 0, 0.7)),
                       "r": mano_mat((-17, -16, 30), (-0.15, -1, -0.35), (0, -0.3, 1))},
                pies={"l": ((12, -46, 5), (10, 8, 0)), "r": ((-12, -46, 5), (10, -8, 0))},
                codos={"l": (42, 20, 40), "r": (-42, 20, 40)}, rodillas={"l": (16, -20, 70), "r": (-16, -20, 70)},
                dedos_=rel())
    sl = mover_pies(apoyar_partes(sl, partes=("cadera", "pie_l", "pie_r")), 0.6)
    for lado in ("l", "r"):
        sl = tocar(sl, lado, PIERNAS, (0, 0, -1), lejos=16, holgura=0.6)
    slm = a_matrices(sl)
    poses.append((62, variar(slm, columna=[(-2, 0, 0)] * 3, manos={"l": {"mat": mano_mat((34, 4, 34), (0.5, -0.6, -0.5), (-0.7, 0, 0.7))},
                                                                   "r": {"mat": mano_mat((-34, 4, 34), (-0.5, -0.6, -0.5), (0, 0, 1))}},
                             dedos_=dedos(Id, "abierta", "abierta"))))
    poses.append((68, variar(slm, columna=[(5, 0, 0)] * 3, cabeza=(5, 0, 0), pelo=pelo_(8)), True))
    poses.append((74, slm, True))
    # se estira como la referencia: toma aire...
    p82 = H(variar(slm, columna=[(5, 0, 0)] * 3, cabeza=(6, 0, 0), quijada=4, pelo=pelo_(6)), (6, -4), (6, -4))
    poses.append((82, p82))
    # ...sube los brazos en V con el pecho abierto, la cabeza ladeada y un bostezo, y se queda estirado; la mano derecha
    # en línea con su antebrazo y doblada hacia el dorso (la palma al cielo)
    def estiron(f, k):
        base = H(variar(slm, cadera_mueve=(0, 0, 0.5 * k), columna=[(-6 - k, 0, -1), (-7 - k, 0, -1), (-5 - k, 0, -1)],
                        cuello=(-6, 0, -4), cabeza=(-10 - 2 * k, 0, -12 - 2 * k), quijada=28 + 3 * k, pelo=pelo_(-10, -4)),
                 (20 + k, 2), (20 + k, 2))
        p = variar(base, manos=brazos_en_v(base, 58 + k), codos={"l": (70, 30, 70), "r": (-60, 30, 90)},
                   dedos_=dedos(Id, "relajada", "relajada", {("r", "index"): (-8, -6, 0), ("l", "pinky"): (6, 4, 0)}))
        return (f, variar(p, manos={"r": {"mat": mano_natural(p, "r", GIRO_ESTIRON_R, DOBLA_ESTIRON_R)}}))
    e98, e110, e120 = estiron(98, 0), estiron(110, 1.5), estiron(120, 1)
    L = lambda a, b, t: tuple(x + (y - x) * t for x, y in zip(a, b))

    # los brazos suben por enfrente en arco hasta la V (Oscar, 2026-12-04: el mismo arreglo de se duerme; derecho
    # desde las piernas, la mano pasaba junto al hombro, los codos se doblaban a 24° y la muñeca derecha daba media
    # vuelta en seis cuadros). El polo y el giro de la muñeca van parejos de las piernas al estirón.
    def subiendo(t):
        col = [L(a, b, t) for a, b in zip([(5, 0, 0)] * 3, [(-6, 0, -1), (-7, 0, -1), (-5, 0, -1)])]
        return H(variar(slm, columna=col, cuello=L((0, 0, 0), (-6, 0, -4), t), cabeza=L((6, 0, 0), (-10, 0, -12), t),
                        quijada=4 + 24 * t, dedos_=rel(), pelo=pelo_(6 - 16 * t, -4 * t)), L((6, -4), (20, 2), t), L((6, -4), (20, 2), t))
    fase = {l: (fase_polo(p82, l), fase_polo(e98[1], l)) for l in "lr"}
    giro = {l: (_medir_brazo(p82, l)[0], _medir_brazo(e98[1], l)[0]) for l in "lr"}
    for f, t, d, largo in ((85, 0.2, lambda s: (0.3 * s, -0.75, -0.6), 49.0), (89, 0.45, lambda s: (0.38 * s, -0.9, 0.05), 51.0),
                           (93, 0.72, lambda s: (0.45 * s, -0.5, 0.75), 54.5)):
        poses.append((f, brazos_en_arco(subiendo(t), {"l": d(1), "r": d(-1)}, largo,
                                        {l: mezcla_ang(*giro[l], t) for l in "lr"}, {l: mezcla_ang(*fase[l], t) for l in "lr"})))
    poses += [e98, e110, e120]
    # los suelta: caen en arco por los lados, casi derechos y cada vez más rápido, y quedan a las piernas con un suspiro
    p129 = variar(slm, columna=[(1, 0, 0)] * 3, cabeza=(2, 0, 4), quijada=8,
                  manos={"l": {"mat": mano_mat((40, 0, 40), (0.5, -0.5, -0.7), (-0.6, 0, 0.8))},
                         "r": {"mat": mano_mat((-40, 0, 42), (-0.5, -0.5, -0.7), (0, 0, 1))}},
                  codos={"l": (60, 40, 50), "r": (-60, 40, 50)}, dedos_=rel(), pelo=pelo_(4, 2))

    def soltando(t):
        col = [L(a, b, t) for a, b in zip([(-7, 0, -1), (-8, 0, -1), (-6, 0, -1)], [(1, 0, 0)] * 3)]
        return H(variar(slm, cadera_mueve=L((0, 0, 0.5), (0, 0, 0), t), columna=col, cuello=L((-6, 0, -4), (0, 0, 0), t),
                        cabeza=L((-12, 0, -14), (2, 0, 4), t), quijada=31 + (8 - 31) * t, dedos_=rel(),
                        pelo=pelo_(-10 + 14 * t, -4 + 6 * t)), L((21, 2), (0, 0), t), L((21, 2), (0, 0), t))
    fase = {l: (fase_polo(e120[1], l), fase_polo(p129, l)) for l in "lr"}
    giro = {l: (_medir_brazo(e120[1], l)[0], _medir_brazo(p129, l)[0]) for l in "lr"}
    for f, tc, t, elev, largo in ((123, 0.2, 0.25, {"l": 38, "r": 45}, 57.5), (125, 0.45, 0.5, {"l": 10, "r": 15}, 56.5),
                                  (127, 0.75, 0.75, {"l": -30, "r": -30}, 53.6)):
        poses.append((f, brazos_cayendo(soltando(tc), elev, largo, {l: mezcla_ang(*giro[l], t) for l in "lr"},
                                        {l: mezcla_ang(*fase[l], t) for l in "lr"})))
    poses.append((129, p129))
    p138 = H(variar(slm, columna=[(6, 0, 0)] * 3, cabeza=(9, 0, 2), quijada=3, pelo=pelo_(8)), (-8, 0), (-8, 0))
    poses.append((138, p138, True))
    recoge = cuerpo(R, (0, 10, 11), (-18, 0, 0), columna=[(2, 0, 0), (2, 0, 0), (0, 0, 0)], cuello=(10, 0, 0), cabeza=(6, 0, 0),
                    manos={"l": M_piso_atras("l", 32, 24), "r": M_piso_atras("r", 32, 24)},
                    pies={"l": ((18, -26, 5), (0, 10, 0)), "r": ((-18, -26, 5), (0, -10, 0))},
                    codos={"l": (50, 55, 40), "r": (-50, 55, 40)}, rodillas={"l": (54, -40, 60), "r": (-54, -40, 60)},
                    dedos_=dedos(Id, "apoyada", "apoyada"))
    recoge = apoyar_partes(recoge, holgura_manos=2.4)
    rm = a_matrices(recoge)
    # recoge los pies: las manos se abren por fuera y se apoyan atrás. La izquierda va girada a medio camino entre la
    # pierna y el piso (Oscar, 2026-12-04: con la palma al frente pedía 190° entre llaves y la muñeca giraba hasta 58°
    # por cuadro)
    p146 = variar(slm, cadera_gira=(-8, 0, 0), rodillas={"l": (40, -30, 60), "r": (-40, -30, 60)},
                  manos={"l": {"mat": mano_mat((36, 8, 30), (0.85, 0.2, -0.3), (0, 1, 0))},
                         "r": {"mat": mano_mat((-36, 8, 30), (-0.85, 0.2, -0.3), (0, 0, 1))}},
                  pies={"l": {"mueve": (2, 8, 2)}, "r": {"mueve": (-2, 8, 2)}}, dedos_=dedos(Id, "abierta", "abierta"))
    Ml = p146["mano_l"]["mat"]
    medio = mezcla_ang(_medir_brazo(p138, "l")[0], _medir_brazo(recoge, "l")[0], 0.5)
    p146 = variar(p146, manos={"l": {"mat": mano_para_giro(p146, "l", Ml.translation, Ml.to_3x3().col[1], medio)}})
    poses.append((146, p146, True))
    poses.append((156, recoge, True))
    pies_recoge = {"l": {"mat": rm["pie_l"]["mat"]}, "r": {"mat": rm["pie_r"]["mat"]}}
    # se impulsa al frente con los brazos...
    poses.append((166, variar(rm, cadera_mueve=(0, -4, 2), columna=[(6, 0, 0)] * 3, cabeza=(6, 0, 0),
                              manos={"l": {"mat": mano_mat((40, -6, 44), (0.5, -0.4, -0.75), (-1, 0, 0))},
                                     "r": {"mat": mano_mat((-40, -6, 44), (-0.5, -0.4, -0.75), (-1, 0, 0.2))}},
                              dedos_=dedos(Id, "abierta", "abierta"), pelo=pelo_(6)), True))
    # ...sube en cuclillas sobre los pies, con los brazos al frente para no irse de espaldas...
    al_frente = lambda lado: {"mat": mano_mat(((20 if lado == "l" else -20), -40, 64), ((0.15 if lado == "l" else -0.15), -1, 0.05), (0, 0, 1))}
    poses.append((177, variar(Rf, cadera_mueve=(0, -16, -14), columna=[(4, 0, 0), (2, 0, 0), (0, 0, 0)], cabeza=(2, 0, 0),
                              manos={"l": al_frente("l"), "r": al_frente("r")}, pies=pies_recoge,
                              rodillas={"l": (62, -50, 40), "r": (-62, -50, 40)}, dedos_=dedos(Id, "abierta", "abierta"),
                              pelo=pelo_(4)), True))
    # ...se para sobre los pies, los brazos bajando...
    parado = mover_todo(Rf, (0, -18, 0))
    poses.append((190, variar(parado, cadera_mueve=(0, 0, 1), columna=[(-2, 0, 0)] * 3, cabeza=(-3, 0, 0), pies=pies_recoge,
                              manos={"l": {"mueve": (4, -3, 3)}, "r": {"mueve": (-4, -3, 3)}}, dedos_=rel(), pelo=pelo_(-4))))
    # ...y da dos pasitos para quedar donde pisa de pie
    poses.append((198, variar(mover_todo(Rf, (0, -10, 0)), pies={"l": {"mat": paso_a(rm, Rf, "l", alto=5, t=0.6)}, "r": pies_recoge["r"]},
                              dedos_=rel())))
    poses.append((205, variar(mover_todo(Rf, (0, -3, 0)), pies={"l": {"mat": Rf["pie_l"]["mat"]}, "r": {"mat": paso_a(rm, Rf, "r", alto=4, t=0.6)}},
                              dedos_=rel())))
    poses.append((fin, Rf))
    globals()["POSES_SALE"] = poses

    def hacer():
        act = nueva_accion("Propuesta_DormirSale", fin)
        poner_toon(poses, fin)
        return act
    return _con_retrasos(hacer)


# ================================================================ los cinco solos de guitarra
# Oscar, 2026-12-02: el solo "más al estilo rubber hose, pero considerando el trabajo que ya hicimos con la posición de
# las manos", y luego que emule tocar cinco pistas suyas (riffs de guitarra eléctrica, public/fx/solo/solo-N.mp3): una
# versión por pista y el juego toca una al azar con su pista. Los golpes de cada pista se midieron del audio (flujo
# espectral; cuadros a 30 fps desde que empieza el archivo): cuatro son un acorde fuerte que suena y se apaga, la 3 un
# riff de chugs con un acorde al final.
# Por pista, en cuadros de su audio: el primer golpe, hasta dónde suena fuerte el acorde, cuándo ya casi se apagó (ahí
# suelta la guitarra), y lo propio de cada una (los chugs de la 3, los cambios de la 4 y la 5).
SOLOS = {
    1: {"golpe": 3.4, "sostiene": 62, "apaga": 85},
    2: {"golpe": 3.5, "sostiene": 75, "apaga": 101},
    3: {"golpe": 2.3, "chugs": [2.3, 9.1, 11.3, 17.4, 19.7, 23.9, 27.9], "acorde": 45.5, "sostiene": 57, "apaga": 76},
    4: {"golpe": 3.4, "repiques": [13.0, 25.0], "sube": 30, "arriba_hasta": 54, "bajan": [57.6, 62.6], "corta": 66, "sostiene": 66,
        "apaga": 88},
    5: {"golpe": 2.8, "sostiene": 110, "apaga": 145, "cambio": 110},
}


def solos_guitarra(cuales=(1, 2, 3, 4, 5)):
    """Las acciones Propuesta_Solo1 a Propuesta_Solo5. Todas empiezan igual (voltea, algo silba, se estira y cacha la
    guitarra que cae en el cuadro 36, como en el sitio) y acaban igual (la suelta, se quema, se le deshace y ve la
    ceniza); en medio, cada una toca su pista con el golpe de púa en el golpe del audio. Las manos son las de siempre:
    la de la púa (MANO_PUA, CORRE_PUA y sus alturas medidas) y la de los acordes (MANO_TRASTE) se calculan en los ejes
    de la guitarra en cada llave, así siguen pegadas a ella aunque el cuerpo rebote o se eche atrás. El cuerpo, en
    rubber hose y a velocidad natural (memoria timing-animaciones-natural): anticipación, golpe que lo aplasta, la
    cabeza latiguea después, y mientras suena el acorde una pose de rockstar que se mueve despacio.
    Regresa {n: (acción, cuadro del audio, cuadro de soltar)}."""
    I = capturar(IDLE, 1)
    Id = I["dedos"]
    R = relajado(I)
    g = _g()
    pies_abiertos = {"l": {"mueve": (6, -2, 0)}, "r": {"mueve": (-6, 2, 0)}}
    rod = {"l": (30, -60, 40), "r": (-30, -60, 40)}
    # agachado va con la espalda casi derecha y las rodillas normales: encorvado al frente el muslo derecho entraba en el
    # ala de abajo de la guitarra, y con las rodillas abiertas, más (medido con piernas_test: limpio hasta 11 cm abajo)
    rod_ancho = rod
    codos_tocar = {"l": (45, 10, 50), "r": (-50, -55, 72)}

    def cuerpo_tocar(cad=0.0, bang=0.0, quij=6, tap=0.0, columna=((4, 0, 4), (2, 0, 2), (0, 0, 0)), rodillas=None, pies=None,
                     sway=0.0, roll=0.0, giro=0.0, hombros=(0.0, 0.0), cuello=None, pelo=None, gira_cabeza=0.0):
        pp = pies or dict(pies_abiertos)
        if tap:
            pp = {"l": pp["l"], "r": {"mueve": (-6, 2, 0), "gira": (tap, 0, 0)}}
        c = variar(R, cadera_mueve=(sway, 0, -6 + cad), cadera_gira=(0, roll, giro) if (roll or giro) else None,
                   columna=[tuple(x) for x in columna], cuello=cuello or (bang * 0.4, 0, 0), cabeza=(bang, gira_cabeza, 0),
                   quijada=quij, pies=pp, rodillas=rodillas or rod, codos=codos_tocar, pelo=pelo)
        return con_hombros(c, (hombros[0], 0.0), (hombros[1], 0.0)) if any(hombros) else c

    base = cuerpo_tocar()
    g["modelar"]()
    g["pua_modelar"]()
    colgar_guitarra(base)
    Gb = marco_en(base)
    MANO_T = Matrix(MANO_TRASTE["mano"])
    X5 = g["traste_x"](5)
    CODO_TRASTE = Vector(MANO_TRASTE["codo"])
    codos_tocar["l"] = tuple(Gb @ CODO_TRASTE)

    def M_traste(G, n):
        return G @ (Matrix.Translation((g["traste_x"](n) - X5, 0, 0)) @ MANO_T)

    CORRE_PUA = {"arriba": 0.0, "abajo": -9.2, "bajo": -10.5}
    CODO_MAS = {"bajo": Vector((0, 4, 2))}
    MANO_P = Matrix(MANO_PUA["mano"])
    CODO_PUA = Vector(MANO_PUA["codo"])

    def M_pua0(G, muneca, gira=0.0):
        M = (Matrix.Rotation(math.radians(gira), 3, "X") @ MANO_P.to_3x3()).to_4x4()
        M.translation = muneca
        return G @ M

    def con_pose(pose, que):
        ad = ARM.animation_data
        antes = ad.action
        ad.action = None
        aplicar(pose)
        bpy.context.view_layer.update()
        dg = bpy.context.evaluated_depsgraph_get()
        r = que(ARM.evaluated_get(dg).pose.bones, dg)
        ad.action = antes
        if antes is not None and len(antes.slots):
            ad.action_slot = antes.slots[0]
        return r

    pose_pua = lambda w: variar(base, codos={"l": codos_tocar["l"], "r": Gb @ CODO_PUA}, manos={"r": {"mat": M_pua0(Gb, w)}},
                                dedos_=dedos(Id, "relajada", "pua"))
    PUA_EN_PULGAR = Matrix(MANO_PUA["pua_en_pulgar"])
    aleja = {}
    for donde in CORRE_PUA:
        w = MANO_P.translation + Vector((0, CORRE_PUA[donde], 0))
        z_oscar = w.z

        def mete_en(z):
            v = w.copy()
            v.z = z
            return mete_mano(pose_pua(v), "r", Gb, True)
        lo, hi = z_oscar - 6.0, z_oscar + 14.0
        if mete_en(lo) <= 0:
            z0 = lo
        else:
            for _ in range(11):
                m = (lo + hi) / 2
                if mete_en(m) > 0:
                    lo = m
                else:
                    hi = m
            z0 = hi
        w.z = max(z_oscar, z0 + HOLGURA_PUA)
        aleja[("r", donde)] = w.copy()

    def M_pua(G, donde, gira=0.0, mas=(0, 0, 0)):
        return M_pua0(G, aleja[("r", donde)] + Vector(mas), gira)

    def M_pua_entre(G, d1, d2, t):
        return M_pua0(G, aleja[("r", d1)].lerp(aleja[("r", d2)], t))

    DEF = dict(cad=0.0, bang=0.0, quij=6, tap=0.0, columna=((4, 0, 4), (2, 0, 2), (0, 0, 0)), rodillas=rod, pies=pies_abiertos,
               sway=0.0, roll=0.0, giro=0.0, hombros=(0.0, 0.0), cuello=None, pelo=None, gira_cabeza=0.0)

    def completo(k):
        c = dict(DEF)
        c.update(k)
        if c["cuello"] is None:
            c["cuello"] = (c["bang"] * 0.4, 0, 0)
        if c["pelo"] is None:
            c["pelo"] = pelo_(0)
        return c

    def toca_m(f, mano_r, acorde, traste, donde=None, dedos_r="pua", codo_r=None, **cuerpo_k):
        c = cuerpo_tocar(**cuerpo_k)
        G = marco_en(c)
        cr = codo_r if codo_r is not None else G @ (CODO_PUA + CODO_MAS.get(donde, Vector()))
        datos = dict(mano=mano_r, acorde=acorde, traste=traste, donde=donde, dedos_r=dedos_r, codo_r=codo_r, cuerpo=completo(cuerpo_k))
        return (f, variar(c, codos={"l": tuple(G @ CODO_TRASTE), "r": cr},
                          manos={"l": {"mat": M_traste(G, traste)}, "r": {"mat": mano_r(G)}},
                          dedos_=dedos(Id, acorde, dedos_r)), True, datos)

    def mezcla_(a, b, t):
        if isinstance(a, dict):
            return {k: mezcla_(a[k], b[k], t) for k in a}
        if isinstance(a, (tuple, list)):
            return tuple(mezcla_(x, y, t) for x, y in zip(a, b))
        return a + (b - a) * t

    def entre_llaves(f, A, B, t):
        c = cuerpo_tocar(**mezcla_(A["cuerpo"], B["cuerpo"], t))
        G = marco_en(c)
        codo = lambda D: Vector(D["codo_r"]) if D["codo_r"] is not None else G @ (CODO_PUA + CODO_MAS.get(D["donde"], Vector()))
        D = B if t >= 0.5 else A
        return (f, variar(c, codos={"l": tuple(G @ CODO_TRASTE), "r": tuple(codo(A).lerp(codo(B), t))},
                          manos={"l": {"mat": M_traste(G, A["traste"] + (B["traste"] - A["traste"]) * t)},
                                 "r": {"mat": A["mano"](G).lerp(B["mano"](G), t)}},
                          dedos_=dedos(Id, D["acorde"], D["dedos_r"])), True)

    def toca(f, donde, acorde="acorde_a", traste=5, gira=0.0, mas=(0, 0, 0), **cuerpo_k):
        return toca_m(f, lambda G: M_pua(G, donde, gira, mas), acorde, traste, donde=donde, **cuerpo_k)

    con_pose(pose_pua(aleja[("r", "arriba")]), lambda ev, dg: g["pua_colocar"](ARM, ev[g["PUA_HUESO"]].matrix @ PUA_EN_PULGAR))

    # ---------------------------------------------------------------- las poses de tocar
    # la mano derecha arriba y atrás, lejos del cráneo (la del ¡zas! de idles.py, medida contra la guitarra)
    MANO_ARRIBA = mano_mat((-62, -44, 116), (-0.5, -0.2, 1), (-0.1, 1, 0.1))
    CODO_ARRIBA = (-62, -60, 100)

    def despega(f, **k):
        """Se despega de las cuerdas para tomar vuelo."""
        return toca(f, "abajo", mas=(0, 2, 14), codo_r=(-62, -80, 82), cad=1, bang=-4, quij=10, **k)

    def vuelo(f, k=1.0, acorde="acorde_a", traste=5):
        """Echado atrás con la mano arriba: lo que toma de vuelo antes del golpe."""
        return toca_m(f, lambda G: MANO_ARRIBA, acorde, traste, dedos_r="abierta", codo_r=CODO_ARRIBA,
                      cad=4 * k, bang=-14 * k, quij=24, columna=((-7 * k, 0, 6), (-6 * k, 0, 4), (-3 * k, 0, 0)),
                      hombros=(4, 12), pelo=pelo_(8), cuello=(-3.6 * k - 8, 0, 0))

    def golpe(f, acorde="acorde_a", traste=5, hondo=1.0):
        """¡El golpe!: la púa hasta abajo de las cuerdas y el cuerpo aplastado; la cabeza todavía arriba."""
        return toca(f, "bajo", acorde, traste, quij=30, cad=-10 * hondo, bang=0, columna=((2, 0, 4), (1, 0, 2), (0, 0, 0)),
                    rodillas=rod_ancho, hombros=(-4, -6), pelo=pelo_(-14))

    def latigo(f, acorde="acorde_a", traste=5):
        """La cabeza llega después del golpe y el cuerpo rebota."""
        return toca(f, "bajo", acorde, traste, quij=22, cad=-3, bang=20, columna=((2, 0, 2), (1, 0, 1), (0, 0, 0)), pelo=pelo_(18))

    def rockstar(f, k=1.0, vib=0.0, acorde="acorde_a", traste=5, cuernos=True, gira_cabeza=0.0, lado=0.0):
        """Mientras suena el acorde: echado atrás, la mano arriba (con los cuernos), la boca abierta; `vib` corre la
        mano de los acordes a lo largo del mástil (vibrato) y `lado` menea la cadera."""
        return toca_m(f, lambda G: Matrix.Translation((2 * lado, 0, 2 * k - 2)) @ MANO_ARRIBA, acorde, traste + vib,
                      dedos_r="cuernos" if cuernos else "abierta", codo_r=CODO_ARRIBA,
                      cad=2.5 * k, bang=-10 * k, quij=20 + 12 * k, columna=((-6 * k, 0, 5), (-5 * k, 0, 3), (-3 * k, 0, 0)),
                      hombros=(3, 10), pelo=pelo_(4 + 4 * k, -3 * lado), cuello=(-6 * k, 0, 0), sway=2 * lado,
                      roll=-4 * lado, gira_cabeza=gira_cabeza)

    def mutea(f, bang=6.0, cad=-1.5):
        """El acorde se apaga: la mano de la púa regresa a las cuerdas (las mutea) y asiente."""
        return toca(f, "abajo", quij=6, cad=cad, bang=bang, pelo=pelo_(4 + 0.5 * bang))

    def chug(f, w):
        """Un chug muteado: la púa baja poquito junto al puente y el cuerpo rebota (la cabeza llega después)."""
        return toca_m(f, lambda G: M_pua_entre(G, "arriba", "abajo", 0.7), "acorde_a", 5, quij=8 + 6 * w, cad=-3.5 * w, bang=-2,
                      columna=((2 + 2 * w, 0, 4), (1 + w, 0, 2), (0, 0, 0)),
                      pelo=pelo_(-6 * w))

    def repique(f, w):
        return toca(f, "abajo", quij=10 + 8 * w, cad=-4 * w, bang=-2, columna=((2 + 2 * w, 0, 4), (1 + w, 0, 2), (0, 0, 0)), pelo=pelo_(-6 * w))

    def suelta_chug(f, w):
        return toca(f, "arriba", quij=6, cad=0.8, bang=14 * w, columna=((3, 0, 4), (1, 0, 2), (0, 0, 0)), pelo=pelo_(12 * w))

    # ---------------------------------------------------------------- el principio, igual en las cinco
    def principio():
        ps = [(1, R)]
        ps.append((10, variar(R, cadera_mueve=(1.5, 0, -1), cabeza=(0, 24, 0), cuello=(0, 8, 0))))
        ps.append((16, variar(R, cadera_mueve=(-1, 0, -1.5), cabeza=(2, -18, 0), cuello=(0, -6, 0))))
        ps.append((21, variar(R, cadera_mueve=(0, 0, -3), columna=[(3, 0, 0)] * 3, cuello=(-12, -2, 0), cabeza=(-24, -4, 0),
                              quijada=16, dedos_=dedos(Id, "relajada", "relajada"),
                              manos={"l": {"mueve": (3, -5, 1)}, "r": {"mueve": (-3, -5, 1)}})))
        cachar = lambda lado: {"mat": mano_mat(((26 if lado == "l" else -26), -30, 92), ((0.3 if lado == "l" else -0.3), -0.85, 0.4), (0, 0.3, -1))}
        ps.append((30, variar(R, cadera_mueve=(0, 0, 0.5), columna=[(-3, 0, 0)] * 3, cuello=(-8, 0, 0), cabeza=(-14, 0, 0), quijada=20,
                              manos={"l": cachar("l"), "r": cachar("r")}, codos={"l": (45, 10, 70), "r": (-45, 10, 70)},
                              dedos_=dedos(Id, "abierta", "abierta"))))
        ps.append(toca(36, "arriba", quij=18, cad=-4, bang=-6))
        ps.append(toca(40, "arriba", quij=10, cad=-9, bang=4, columna=((2, 0, 4), (1, 0, 2), (0, 0, 0)), pelo=pelo_(-8)))
        ps.append(toca(42, "arriba", quij=6, cad=-1, bang=12, pelo=pelo_(16)))
        return ps

    # ---------------------------------------------------------------- el final, igual en las cinco desde Q (suelta)
    def final(Q):
        ps = [mutea(Q - 2, bang=4, cad=0.5)]
        c = cuerpo_tocar(cad=1, bang=0, quij=18, columna=((0, 0, 2), (-2, 0, 1), (-2, 0, 0)))
        G = marco_en(c)
        izq = M_traste(G, 5)
        izq.translation = izq.translation + G.to_3x3() @ Vector((0, -11, 1))
        ps.append((Q, variar(c, codos={"l": tuple(G @ CODO_TRASTE), "r": (-62, -80, 82)},
                             manos={"l": {"mat": izq}, "r": {"mat": M_pua(G, "abajo", mas=(0, 2, 10))}},
                             dedos_=dedos(Id, "abierta", "abierta")), True))
        suelta = lambda lado, y=-40, z=126: {"mat": mano_mat(((38 if lado == "l" else -38), y, z), ((0.35 if lado == "l" else -0.35), -0.2, 0.92), ((0.1 if lado == "l" else -0.1), 1, 0.15))}
        codo_alto = {"l": (62, -40, 108), "r": (-62, -40, 108)}
        atras = dict(cadera_mueve=(0, 3, -2), columna=[(-3, 0, 0)] * 3, cuello=(-6, 0, 0), cabeza=(-8, 0, 0))
        abajo_izq = lambda z=54: {"mat": mano_mat((34, -26, z), (0.15, -0.3, -0.95), (0.95, 0.1, 0.1))}
        ps.append((Q + 2, variar(R, **atras, quijada=28, manos={"l": abajo_izq(), "r": suelta("r")}, codos={"l": (45, 10, 40), "r": codo_alto["r"]},
                                 dedos_=dedos(Id, "estirada", "estirada"))))
        abanico = lambda dz, gira: {"mat": Matrix.Translation((0, 0, dz)) @ mano_mat((-40, -40, 122), (-0.35, -0.25, 0.9), (-0.1, 1, 0.1)) @ Matrix.Rotation(math.radians(gira), 4, "Y")}
        for d, dz, gira, quij in ((6, 4, 30, 20), (9, -3, -30, 16), (12, 3, 25, 18)):
            ps.append((Q + d, variar(R, cabeza=(6, -10, 0), quijada=quij, manos={"l": abajo_izq(56), "r": abanico(dz, gira)},
                                     codos={"l": (45, 10, 40), "r": codo_alto["r"]}, dedos_=dedos(Id, "abierta", "abierta"))))
        ps.append((Q + 16, variar(R, columna=[(4, 0, 0)] * 3, cuello=(8, 0, 0), cabeza=(14, 0, 0), quijada=8,
                                  manos={"l": {"mueve": (6, -14, 22)}, "r": {"mueve": (-6, -14, 22)}})))
        ps.append((Q + 19, R))
        return ps

    def sostiene(desde, hasta, cada=12, lado0=1.0, extra=None):
        """El acorde sonando de `desde` a `hasta`: la pose de rockstar que se mueve despacio (se echa más atrás, menea la
        cadera de un lado al otro y hace vibrato), una llave cada `cada` cuadros."""
        ps = []
        f, i = desde, 0
        while f <= hasta:
            k = 0.75 + 0.3 * min(1.0, i / 2)
            lado = lado0 if i % 2 == 0 else -lado0
            vib = 0.06 if i % 2 else -0.06
            gc = (extra or {}).get(f, 0.0)
            ps.append(rockstar(f, k=k, vib=vib, lado=lado * 0.8, gira_cabeza=gc))
            f += cada
            i += 1
        return ps

    def rnd(x):
        return int(round(x))

    hechas = {}
    for n in cuales:
        S = SOLOS[n]
        ps = principio()
        if n == 3:
            # el riff de chugs: el audio empieza para que su primer chug caiga en el 48
            audio = 48 - S["golpe"]
            chugs = [rnd(audio + c) for c in S["chugs"]]
            pesos = [1.0, 0.7, 0.9, 0.7, 0.9, 0.8, 1.0]
            for j, (f, w) in enumerate(zip(chugs, pesos)):
                ps.append(chug(f, w))
                sig = chugs[j + 1] if j + 1 < len(chugs) else f + 6
                if sig - f >= 3:
                    ps.append(suelta_chug(f + max(1, (sig - f) // 2), w))
            H = rnd(audio + S["acorde"])
            ps.append(toca(chugs[-1] + 6, "arriba", quij=8, cad=0, bang=8, pelo=pelo_(8)))
            ps.append(despega(H - 11))
            ps.append(vuelo(H - 5))
        else:
            # un acorde fuerte: toma vuelo y lo pega en H (con el salto, la 2 aterriza en el golpe)
            H = 58 if n == 2 else 54
            audio = H - S["golpe"]
            if n == 2:
                # se agacha, salta con la mano arriba y aterriza pegando el acorde
                ps.append(toca(48, "arriba", quij=10, cad=-8, bang=10, columna=((3, 0, 0), (1, 0, 0), (0, 0, 0)),
                               mas=(0, 2, 8), pelo=pelo_(8)))
                aire = dict(cad=24, bang=-14, quij=32, columna=((-8, 0, 0), (-6, 0, 0), (-4, 0, 0)),
                            pies={"l": {"mueve": (8, 8, 16)}, "r": {"mueve": (-8, 10, 16)}},
                            rodillas={"l": (30, -60, 70), "r": (-30, -60, 70)}, pelo=pelo_(-14))
                ps.append(toca(50, "abajo", mas=(0, 2, 18), codo_r=(-62, -80, 82), quij=14, cad=-3, bang=4,
                               columna=((2, 0, 0), (1, 0, 0), (0, 0, 0)), pelo=pelo_(2)))
                ps.append(toca_m(53, lambda G: MANO_ARRIBA, "acorde_a", 6, dedos_r="puno", codo_r=CODO_ARRIBA, **aire))
                ps.append(toca(56, "abajo", mas=(0, 2, 18), codo_r=(-62, -80, 82), quij=26, cad=5, bang=-8,
                               columna=((-2, 0, 0), (-1, 0, 0), (0, 0, 0)), pies={"l": {"mueve": (7, 3, 4)}, "r": {"mueve": (-7, 4, 4)}},
                               pelo=pelo_(-6)))
            elif n == 4:
                # se encoge sobre la guitarra para tomar vuelo
                ps.append(despega(46))
                ps.append(toca(50, "abajo", mas=(0, 2, 16), codo_r=(-62, -80, 82), quij=4, cad=-6, bang=16,
                               columna=((4, 0, 2), (2, 0, 1), (0, 0, 0)), pelo=pelo_(12)))
            else:
                ps.append(despega(46))
                ps.append(vuelo(H - 5))
        # el golpe y la cabeza que llega después
        ps.append(golpe(H))
        ps.append(latigo(H + 4))
        fin_suena = rnd(audio + S["sostiene"])
        Q = rnd(audio + S["apaga"])
        if n == 5:
            # el acorde largo: headbang lento con el puño arriba, luego echado atrás con vibrato; en el cambio del
            # audio se deja caer de rodillas tantito y regresa
            f = H + 10
            k = 0
            while f <= H + 64:
                abajo = k % 2 == 0
                ps.append(toca_m(f, lambda G: MANO_ARRIBA, "acorde_a", 5, dedos_r="puno", codo_r=CODO_ARRIBA,
                                 cad=-4 if abajo else 1.5, bang=16 if abajo else -6, quij=20 if abajo else 10,
                                 columna=((3, 0, 4), (1, 0, 2), (0, 0, 0)) if abajo else ((-2, 0, 4), (-2, 0, 2), (-1, 0, 0)),
                                 pelo=pelo_(-6 if abajo else 14), hombros=(2, 8)))
                f += 9
                k += 1
            ps += sostiene(H + 76, fin_suena - 10, cada=12)
            cambio = rnd(audio + S["cambio"])
            ps.append(rockstar(cambio - 4, k=1.15, lado=0.0))
            ps.append(toca(cambio + 3, "bajo", quij=24, cad=-9, bang=9, columna=((2, 0, 3), (1, 0, 2), (0, 0, 0)), pelo=pelo_(-10)))
            ps.append(toca(cambio + 10, "abajo", quij=14, cad=-2, bang=4, pelo=pelo_(10)))
        elif n == 4:
            for r in [rnd(audio + x) for x in S["repiques"]]:
                ps.append(toca(r - 3, "arriba", quij=8, cad=0.5, bang=10, pelo=pelo_(10)))
                ps.append(repique(r, 0.8))
                ps.append(toca(r + 3, "abajo", quij=10, cad=-2, bang=14, pelo=pelo_(12)))
            sube, hasta = rnd(audio + S["sube"]), rnd(audio + S["arriba_hasta"])
            ps.append(rockstar(sube, k=1.25, lado=0.0, cuernos=False))
            f, i = sube + 6, 0
            while f <= hasta - 3:
                ps.append(rockstar(f, k=1.3 + 0.05 * (i % 2), vib=0.08 if i % 2 else -0.08, lado=0.3 if i % 2 else -0.3, cuernos=False))
                f += 6
                i += 1
            b1, b2 = [rnd(audio + x) for x in S["bajan"]]
            ps.append(despega(b1 - 4))
            ps.append(repique(b1, 0.9))
            ps.append(toca(b1 + max(1, (b2 - b1) // 2), "arriba", quij=8, cad=0, bang=10, pelo=pelo_(10)))
            ps.append(repique(b2, 1.0))
            corta = rnd(audio + S["corta"])
            ps.append(toca(corta, "abajo", quij=4, cad=-5, bang=16, pelo=pelo_(16)))
            fin_suena = corta
        else:
            ps += sostiene(H + 10, fin_suena - 4, cada=12 if n != 3 else 10)
        # el acorde se apaga: regresa a las cuerdas y asiente hasta soltarla (en la 5, después de su cambio)
        m0 = fin_suena + 6 if n != 5 else rnd(audio + S["cambio"]) + 18
        if n in (1, 2):
            ps.append(toca(m0 - 5, "abajo", mas=(0, 2, 20), codo_r=(-62, -80, 82), cad=1, bang=-4, quij=10))
        ps.append(mutea(m0))
        if Q - 2 - m0 >= 14:
            ps.append(mutea(m0 + (Q - 2 - m0) // 2, bang=12, cad=-2.5))
        ps += final(Q)
        ps.sort(key=lambda x: x[0])
        # dos llaves en el mismo cuadro: se queda la última
        limpio = []
        for item in ps:
            if limpio and limpio[-1][0] == item[0]:
                limpio[-1] = item
            else:
                limpio.append(item)
        # entre dos llaves de tocar a 5 cuadros o más, una o dos a la mitad, calculadas sobre la guitarra
        con_medias = []
        for a, b in zip(limpio, limpio[1:] + [None]):
            con_medias.append(a)
            if b is None or len(a) < 4 or len(b) < 4 or not a[3] or not b[3]:
                continue
            gap = b[0] - a[0]
            partes = 3 if gap >= 10 else 2 if gap >= 5 else 1
            for j in range(1, partes):
                con_medias.append(entre_llaves(a[0] + round(gap * j / partes), a[3], b[3], j / partes))
        limpio = con_medias
        fin = Q + 19
        nombre = f"Propuesta_Solo{n}"

        def hacer(nombre=nombre, limpio=limpio, fin=fin):
            act = nueva_accion(nombre, fin)
            poner_toon(limpio, fin)
            return act
        _con_retrasos(hacer)
        hechas[n] = (nombre, round(audio, 2), Q, fin)
        print("SOLO", n, nombre, "audio en el cuadro", round(audio, 2), "golpe", H, "suelta", Q, "fin", fin, "llaves", len(limpio))
    return hechas


def guitarra_contra_piernas(cuadros):
    """Cuadro por cuadro de la acción activa: lo más que se mete un vértice de las piernas y la pelvis en la guitarra
    (cm; negativo, afuera). Con el rebote y el salto las rodillas suben hacia el ala de abajo."""
    sc = bpy.context.scene
    out = []
    for f in cuadros:
        sc.frame_set(f)
        dg = bpy.context.evaluated_depsgraph_get()
        k = escala_guitarra(f)
        if k < 0.05:
            out.append((f, -9.0))
            continue
        G = _g()["marco"](ARM)
        Gi = G.inverted() @ ARM.matrix_world.inverted()
        peor = -9.0
        for pieza in ("Egg_Leg1_L", "Egg_Leg2_L", "Egg_Leg1_R", "Egg_Leg2_R", "Egg_Pelvis"):
            vs, _ = _malla(bpy.data.objects[pieza], dg)
            peor = max(peor, max(mete_guitarra(Gi @ v) for v in vs[::3]))
        out.append((f, round(peor, 2)))
    return out


def todo():
    return [idle_funky2(), dormir_entra_toon(), dormir_sale_toon(), caminar_borracho(), correr()]


# ================================================================ revisar
OBSTACULOS = ("Egg_Leg1_L", "Egg_Leg2_L", "Egg_Leg1_R", "Egg_Leg2_R", "Egg_Pelvis", "Egg_Torax", "Egg_Head", "Egg_Jaw",
              "Egg_Arm1_R", "Egg_Arm2_R", "Egg_Arm2_L", "Egg_Foot_L", "Egg_Foot_R")
VELOCIDAD = {"Propuesta_IdleFunky": 0.0, "Propuesta_IdleFunky2": 0.0, "Propuesta_Caminar": 3.4, "Propuesta_CaminarBorracho": 3.4, "Propuesta_Correr": 8.5, "Propuesta_IdleCansado": 0.0,
             "root|root|Walking": None, "Correr": None, "root|root|Iddle": 0.0}


def _activar(nombre):
    act = bpy.data.actions[nombre]
    ad = ARM.animation_data
    ad.use_nla = False
    ad.action = act
    if len(act.slots):
        ad.action_slot = act.slots[0]
    f0, f1 = int(act.frame_range[0]), int(act.frame_range[1])
    sc = bpy.context.scene
    sc.frame_start, sc.frame_end = f0, f1
    return f0, f1


def _giro_relativo(P, padre, hijo):
    rel = P[padre].matrix.inverted() @ P[hijo].matrix
    rest_rel = BN[padre].matrix_local.inverted() @ BN[hijo].matrix_local
    q = (rest_rel.inverted() @ rel).to_quaternion()
    tw = math.degrees(2 * math.atan2(q.y, q.w))
    tw = (tw + 180) % 360 - 180
    qt = Quaternion((q.w, 0, q.y, 0)).normalized()
    qs = q @ qt.inverted()
    sw = math.degrees(2 * math.acos(min(1.0, abs(qs.w))))
    return tw, sw


def _correlacion(a, b):
    n = len(a)
    ma, mb = sum(a) / n, sum(b) / n
    va = sum((x - ma) ** 2 for x in a) ** 0.5
    vb = sum((y - mb) ** 2 for y in b) ** 0.5
    if va < 1e-6 or vb < 1e-6:
        return 0.0
    return sum((x - ma) * (y - mb) for x, y in zip(a, b)) / (va * vb)


def revisar(nombre, cada=1):
    """Cuadro por cuadro: piso y traspasos (medir de idles.py), qué tan cerca pasa la flama del cuerpo, si el IK
    alcanza a los controles, la torsión y el doblez de cada muñeca, el codo contra el hombro y si el pie
    apoyado patina."""
    f0, f1 = _activar(nombre)
    sc = bpy.context.scene
    cuadros = list(range(f0, f1 + 1, cada))
    base = medir(cuadros)
    _activar(nombre)
    V = VELOCIDAD.get(nombre)
    filas = []
    previo = {}
    vaiven = {"l": ([], []), "r": ([], [])}
    for f, b in zip(cuadros, base):
        sc.frame_set(f)
        dg = bpy.context.evaluated_depsgraph_get()
        P = ARM.evaluated_get(dg).pose.bones
        W = ARM.matrix_world
        c = W @ (P["hand.l"].matrix @ LLAMA)
        flama, cerca, cara = 9e9, "", 9e9
        for n in OBSTACULOS:
            vs, tr = _malla(bpy.data.objects[n], dg)
            loc, nor, i, d = BVHTree.FromPolygons(vs, tr).find_nearest(c)
            if d is not None and d * 100 - LLAMA_R < flama:
                flama, cerca = d * 100 - LLAMA_R, n
            if d is not None and n in ("Egg_Head", "Egg_Jaw"):
                cara = min(cara, d * 100 - LLAMA_R)
        y0 = P["root.x"].head.y
        for l in ("l", "r"):
            vaiven[l][0].append(P[f"hand.{l}"].head.y - y0)
            vaiven[l][1].append(P[f"leg_stretch.{l}"].head.y - y0)
        alc = max((P[f"{h}.{l}"].head - P[f"{ctl}.{l}"].head).length
                  for l in ("l", "r") for h, ctl in (("foot", "ctl_pie_ik"), ("hand", "ctl_mano_ik")))
        mu = {}
        Mp = P["spine_03.x"].matrix.to_3x3()
        izq_pecho = norm(Mp.col[1].cross(norm(Mp.col[0].cross(Mp.col[1]) * _SIGNO_FRENTE)))
        for l in ("l", "r"):
            tw, sw = _giro_relativo(P, f"forearm_stretch.{l}", f"hand.{l}")
            s = 1 if l == "l" else -1
            fuera = s * (P[f"forearm_stretch.{l}"].head - P[f"arm_stretch.{l}"].head).dot(izq_pecho)
            mu[l] = (round(tw, 1), round(sw, 1), round(fuera, 1))
        pat = {}
        for l, pieza in (("l", "Egg_Foot_L"), ("r", "Egg_Foot_R")):
            vs, _ = _malla(bpy.data.objects[pieza], dg)
            toca = {i: v * 100 for i, v in enumerate(vs) if v.z * 100 < PISO + 0.9}
            if V is not None and pieza in previo and toca:
                comun = [i for i in toca if i in previo[pieza]]
                if len(comun) >= 3:
                    dy = sum(toca[i].y - previo[pieza][i].y for i in comun) / len(comun) / cada
                    dx = sum(toca[i].x - previo[pieza][i].x for i in comun) / len(comun) / cada
                    pat[l] = round(math.hypot(dy - V, dx), 2)
            previo[pieza] = toca
        filas.append(dict(f=f, bajo=b["bajo"], pieza=b["bajo_pieza"], traspaso=b["traspaso_cm"], par=b["par"], flama=round(flama, 1),
                          flama_cara=round(cara, 1),
                          flama_con=cerca, alcance=round(alc, 2), muneca=mu, patina=pat))
    peor = dict(
        bajo=min(r["bajo"] for r in filas),
        traspaso=max((r["traspaso"], r["par"], r["f"]) for r in filas),
        flama=min((r["flama"], r["flama_con"], r["f"]) for r in filas),
        alcance=max((r["alcance"], r["f"]) for r in filas),
        torsion=max((abs(r["muneca"][l][0]), l, r["f"]) for r in filas for l in "lr"),
        doblez=max((r["muneca"][l][1], l, r["f"]) for r in filas for l in "lr"),
        codo_adentro=min((r["muneca"][l][2], l, r["f"]) for r in filas for l in "lr"),
        patina=max(((v, l, r["f"]) for r in filas for l, v in r["patina"].items()), default=None),
        flama_cara=min((r["flama_cara"], r["f"]) for r in filas),
        # mano contra la rodilla del mismo lado, de adelante hacia atrás: en la caminata y la carrera tiene que
        # salir negativa (cada brazo contrario a su pierna)
        brazo_pierna={l: round(_correlacion(*vaiven[l]), 2) for l in "lr"},
    )
    return peor, filas


TOMAS_CERCA = {
    "cerca_frente": ((0.0, -3.4, 0.9), (0.0, 0.0, 0.78)),
    "cerca_lado": ((3.4, -0.25, 0.9), (0.0, 0.0, 0.78)),
    "cerca_34": ((2.4, -2.5, 1.15), (0.0, 0.0, 0.78)),
    "cerca_atras": ((0.0, 3.4, 0.9), (0.0, 0.0, 0.78)),
}


def fotos(carpeta, nombre, cuadros, vistas=("cerca_frente", "cerca_lado", "cerca_34")):
    """Fotos de cerca, solo Skulley y la esfera de la flama (sin guitarra, mochila ni ropa)."""
    for o in bpy.data.objects:
        if o.type == "MESH" and not o.name.startswith(("Egg_", "Skull", "piso_fotos")):
            o.hide_render = True
    _activar(nombre)
    return render(os.path.join(carpeta, nombre), cuadros, vistas=vistas, tomas_extra=TOMAS_CERCA)


def exportar_propuestas():
    ns_exp = {"__name__": "exportar_propuestas"}
    p = os.path.join(_AQUI, "exportar_animaciones.py")
    exec(compile(open(p, encoding="utf-8").read(), p, "exec"), ns_exp)
    rutas = []
    for accion, archivo in ACCIONES.items():
        r = ns_exp["exportar"](accion, archivo, carpeta=CARPETA.get(accion, SALIDA_PROPUESTAS))
        rutas.append(ns_exp["comprimir"](ns_exp["aligerar"](r)))
    return rutas


if __name__ == "__main__":
    args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    i = 0
    while i < len(args):
        paso = args[i]
        if paso == "todo":
            print("ACCIONES", [a.name for a in todo()])
        elif paso in ("idle", "funky", "caminar", "borracho", "correr"):
            a = {"idle": idle_cansado, "funky": idle_funky, "caminar": caminar, "borracho": caminar_borracho,
                 "correr": correr}[paso]()
            print("ACCION", a.name)
        elif paso == "revisar":
            for nombre in ACCIONES:
                if nombre in bpy.data.actions:
                    peor, filas = revisar(nombre)
                    print("REVISAR", nombre, json.dumps(peor))
                    print("FILAS", nombre, json.dumps(filas))
        elif paso == "fotos":
            i += 1
            carpeta = args[i]
            for nombre, cuadros in (("Propuesta_IdleCansado", [1, 19, 41, 71, 121, 151, 167, 171, 175, 179]),
                                    ("Propuesta_Caminar", [1, 4, 8, 11, 15, 18, 21, 24, 28, 31, 35, 38]),
                                    ("Propuesta_Correr", [1, 3, 5, 7, 9, 11, 13, 15, 17, 19])):
                if nombre in bpy.data.actions:
                    print("FOTOS", nombre, len(fotos(carpeta, nombre, cuadros)))
        elif paso == "exportar":
            print("EXPORTADO", exportar_propuestas())
        elif paso == "guardar":
            _activar("Propuesta_Caminar")
            guardar(bpy.data.filepath, MTIME)
            print("GUARDADO", bpy.data.filepath)
        i += 1
