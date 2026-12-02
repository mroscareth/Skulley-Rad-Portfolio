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
ACCIONES = {"Propuesta_IdleCansado": "idle_cansado", "Propuesta_IdleFunky": "idle_funky",
            "Propuesta_DormirEntra": "dormir_entra", "Propuesta_DormirSale": "dormir_sale", "Propuesta_Caminar": "caminar",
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


def curva(claves, n=None):
    """Curva por claves [(t, valor)] (número o tupla): Hermite con la tangente de los vecinos y plana donde la
    clave es un extremo (como auto-clamped). Con `n` es cíclica de periodo n; sin él, abierta."""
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
            fila.append(0.0 if (b - a) * (c - b) <= 0 else (c - a) / (T[i + 1] - T[i - 1]))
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


# ================================================================ se duerme / despierta (rubber hose)
def pelo_(rx, rz=0.0):
    """El pelo doblado rx (+ = las puntas al frente) y rz (+ = hacia su derecha), más en los picos de atrás."""
    return [(rx * (0.6 + 0.08 * k), 0.0, rz * (0.6 + 0.08 * k)) for k in range(8)]


def reescalar(poses, fin, escala):
    """Las mismas poses en `escala` del tiempo (el cuadro 1 se queda): regresa (poses, fin)."""
    a = lambda f: max(1, int(round(1 + (f - 1) * escala)))
    out, usados = [], set()
    for item in poses:
        f = a(item[0])
        while f in usados:
            f += 1
        usados.add(f)
        out.append((f,) + tuple(item[1:]))
    return out, max(a(fin), out[-1][0])


def _con_retrasos(fn, lento=False):
    """Corre fn con retrasos: la cabeza y las manos detrás del cuerpo, los dedos más y el pelo, aparte de la
    cabeza, todavía más (así sigue al movimiento). Con `lento` (una animación con sueño) los retrasos son más
    largos y suaves."""
    viejo_r, viejo_g = dict(RETRASO), {k: list(v) for k, v in GRUPOS.items()}
    try:
        if lento:
            RETRASO.update({"cabeza": 4, "manos": 3, "dedos": 5, "pelo": 6})
        else:
            RETRASO.update({"cabeza": 3, "manos": 3, "dedos": 4, "pelo": 5})
        GRUPOS["cabeza"] = [n for n in GRUPOS["cabeza"] if n not in PELO]
        GRUPOS["pelo"] = list(PELO)
        return fn()
    finally:
        RETRASO.clear()
        RETRASO.update(viejo_r)
        GRUPOS.clear()
        GRUPOS.update(viejo_g)


def palma_flama_al_frente(R):
    """La pose de pie con la palma izquierda volteada al frente: con la del relajado (hacia el muslo) la flama, que
    flota 16.5 cm frente a la palma, quedaba metida en la pierna."""
    p = dict(R)
    p["mano_l"] = {"mat": mano_mat(R["mano_l"]["mat"].translation, (0.08, -0.2, -1.0), (0.55, 0.83, 0.0))}
    return p


def dormir_entra_rh(fin=300, escala=0.5):
    """Se duerme, con sueño (Oscar, 2026-12-01: la versión rápida "no me gusta nada… se duerme debe ser lento, el
    personaje tiene sueño y se va a dormir", parecía drogado; a 300 cuadros "se percibe lenta"). Las poses van
    contadas sobre 300 cuadros y `escala` las aprieta al rango de las demás (0.5: 150 cuadros, 5 s; la suya, 142): se le va cayendo la cabeza, bosteza
    estirándose y suelta los brazos; mira el piso, baja con calma hasta sentarse, se recarga en los codos y se
    acuesta; sube las manos a la panza, cruza los pies y se acomoda.
    Acaba en la pose de dormido de las del sitio (la cobija se calculó sobre ella)."""
    I = capturar(IDLE, 1)
    Id = I["dedos"]
    R = relajado(I)
    S = pose_dormido(I)
    Sm = a_matrices(S)
    Rf = palma_flama_al_frente(R)
    rel = lambda **k: dedos(Id, "relajada", "relajada", **k)
    poses = [(1, Rf)]
    # se le va cayendo la cabeza
    poses.append((22, variar(Rf, cadera_mueve=(0, 0, -1.5), columna=[(4, 0, 0)] * 3, cuello=(3, 0, 0), cabeza=(8, 0, 0),
                             quijada=3, dedos_=rel(), pelo=pelo_(3))))
    poses.append((46, variar(Rf, cadera_mueve=(0.8, 0, -2.5), columna=[(6, 0, 1)] * 3, cuello=(7, 0, 0), cabeza=(16, 0, 5),
                             quijada=5, manos={"l": {"mueve": (0, -1, -1)}, "r": {"mueve": (0, -1, -1)}}, dedos_=rel(),
                             pelo=pelo_(6, 3))))
    # bosteza estirándose despacio
    estira = lambda x, y, z, sube: {"l": {"mat": M_estira("l", x, y, z, sube)}, "r": {"mat": M_estira("r", x, y, z, sube)}}
    poses.append((98, variar(Rf, cadera_mueve=(0, 0, 1.5), columna=[(-4, 0, 0), (-5, 0, 0), (-4, 0, 0)], cuello=(-10, 0, 0),
                             cabeza=(-12, 0, 0), quijada=30, manos=estira(56, 6, 100, 0.5),
                             codos={"l": (42, 40, 88), "r": (-42, 40, 88)}, dedos_=dedos(Id, "estirada", "estirada"),
                             pelo=pelo_(-6))))
    poses.append((122, variar(Rf, cadera_mueve=(0, 0, 2), columna=[(-5, 0, 0), (-6, 0, 0), (-5, 0, 0)], cuello=(-12, 0, 0),
                              cabeza=(-15, 0, 0), quijada=34, manos=estira(60, 9, 104, 0.55),
                              codos={"l": (42, 44, 90), "r": (-42, 44, 90)}, dedos_=dedos(Id, "estirada", "estirada"),
                              pelo=pelo_(-8))))
    # suelta los brazos con un "mmm"
    poses.append((144, variar(Rf, cadera_mueve=(0, 0, -1.5), columna=[(6, 0, 0)] * 3, cabeza=(8, 0, 0), quijada=5,
                              dedos_=rel(), pelo=pelo_(6))))
    poses.append((158, variar(Rf, cadera_mueve=(0, 0, -2), columna=[(7, 0, 0)] * 3, cabeza=(10, 0, -4), quijada=3,
                              dedos_=rel(), pelo=pelo_(5, -2))))
    # mira el piso y baja con calma hasta sentarse
    poses.append((172, variar(Rf, cadera_mueve=(0, 0, -3), columna=[(9, 0, 0)] * 3, cuello=(8, 0, 0), cabeza=(16, 0, 0),
                              quijada=2, manos={"l": {"mueve": (4, -2, 2)}, "r": {"mueve": (-4, -2, 2)}}, dedos_=rel(),
                              pelo=pelo_(6))))
    baja = lambda lado: {"mat": mano_mat(((32 if lado == "l" else -32), 30, 30), ((0.2 if lado == "l" else -0.2), 0.4, -1),
                                         ((0.3 if lado == "l" else -0.3), 1, 0.2))}
    poses.append((194, variar(Rf, cadera_mueve=(0, 14, -24), columna=[(4, 0, 0), (2, 0, 0), (1, 0, 0)],
                              cuello=(8, 0, 0), cabeza=(8, 0, 0), manos={"l": baja("l"), "r": baja("r")},
                              codos={"l": (45, 40, 50), "r": (-45, 40, 50)},
                              rodillas={"l": (46, -50, 40), "r": (-46, -50, 40)}, dedos_=dedos(Id, "abierta", "abierta"))))
    bajando = cuerpo(R, (0, 16, 24), (-12, 0, 0), columna=[(4, 0, 0)] * 3, cuello=(8, 0, 0), cabeza=(4, 0, 0), quijada=3,
                     manos={"l": M_piso_atras("l", 32), "r": M_piso_atras("r", 32)},
                     pies={"l": ((16, -22, 5), (0, 8, 0)), "r": ((-16, -22, 5), (0, -8, 0))},
                     codos={"l": (45, 50, 40), "r": (-45, 50, 40)}, rodillas={"l": (50, -40, 50), "r": (-50, -40, 50)},
                     dedos_=dedos(Id, "abierta", "abierta"))
    poses.append((212, mover_pies(apoyar_partes(bajando, partes=("pie_l", "pie_r")), 0.8)))
    sentado = cuerpo(R, (0, 18, 11), (-15, 0, 0), columna=[(4, 0, 0)] * 3, cuello=(6, 0, 0), cabeza=(4, 0, 0), quijada=4,
                     manos={"l": M_piso_atras("l"), "r": M_piso_atras("r")},
                     pies={"l": ((12, -42, 5), (10, 8, 0)), "r": ((-12, -42, 5), (10, -8, 0))},
                     codos={"l": (45, 50, 30), "r": (-45, 50, 30)}, rodillas={"l": (16, -20, 70), "r": (-16, -20, 70)},
                     dedos_=dedos(Id, "apoyada", "apoyada"))
    sentado = mover_pies(apoyar_partes(sentado), 0.6)
    sm = a_matrices(sentado)
    poses.append((228, sentado, True))
    # se recarga en los codos y se acuesta
    codos = cuerpo(R, (0, 14, 11), (-45, 0, 0), cuello=(14, 0, 0), cabeza=(10, 0, 0), quijada=8,
                   manos={"l": M_piso_atras("l", 46, 26), "r": M_piso_atras("r", 46, 26)},
                   pies={"l": ((12, -55, 5), (25, 8, 0)), "r": ((-12, -55, 5), (25, -8, 0))},
                   codos={"l": (50, 75, 45), "r": (-50, 75, 45)}, rodillas={"l": (16, -30, 60), "r": (-16, -30, 60)},
                   dedos_=dedos(Id, "apoyada", "apoyada"))
    poses.append((262, mover_pies(apoyar_partes(codos, holgura_manos=2.4), 1.5), True))
    acost = cuerpo(R, (0, -6, 11), (-80, 0, 0), cuello=(10, 0, 0), cabeza=(10, 0, 0), quijada=10,
                   manos={"l": M_piso_lado("l", 2, 30), "r": M_piso_lado("r", 2, 30)},
                   pies={"l": ((12, -64, 5), (30, 10, 0)), "r": ((-12, -64, 5), (30, -10, 0))},
                   codos={"l": (55, 25, 35), "r": (-55, 25, 35)}, rodillas={"l": (16, -40, 50), "r": (-16, -40, 50)},
                   dedos_=dedos(Id, "relajada", "relajada"))
    acost = apoyar_partes(acost, holgura_manos=2.4)
    acostm = a_matrices(acost)
    poses.append((280, acost, True))
    # las manos a la panza, cruza los pies y se acomoda con un suspiro
    panza = dedos(Id, "panza", "panza")
    poses.append((288, variar(acostm, manos={"l": {"mueve": (4, 0, 14)}, "r": {"mueve": (-4, 0, 16)}}, dedos_=panza)))
    poses.append((292, variar(Sm, quijada=12, manos={"l": {"mueve": (6, -2, 6)}, "r": {"mueve": (-6, 2, 8)}},
                              pies={"r": {"mueve": (-5, 0, 8)}}, dedos_=panza)))
    poses.append((297, variar(respira(Sm, Id), quijada=16), True))
    poses.append((fin, S))

    poses, fin = reescalar(poses, fin, escala)

    def hacer():
        act = nueva_accion("Propuesta_DormirEntra", fin)
        poner_animado(poses, fin)
        return act
    return _con_retrasos(hacer)


def dormir_sale_rh(fin=260, escala=0.4):
    """Despierta, lento (Oscar, 2026-12-01: "cuando se despierta también debe ser lento, que se despierte, se
    estire un poco"). Contada sobre 260 cuadros y apretada con `escala` al rango de la suya (0.4: 105 cuadros; la
    suya, 82, y el sitio la pasa a 1.3×): se mueve tantito y voltea, baja las manos de la panza a los lados, se sienta (primero a
    los codos), se estira sentado con los brazos arriba y un bostezo, recoge los pies y se para con calma. Sale de la pose de dormido y acaba de pie
    y suelto. (Un estirón acostado con los brazos arriba de la cabeza metía la cabeza y los brazos en el piso.)"""
    I = capturar(IDLE, 1)
    Id = I["dedos"]
    R = relajado(I)
    S = pose_dormido(I)
    Sm = a_matrices(S)
    Rf = palma_flama_al_frente(R)
    poses = [(1, Sm)]
    # se mueve tantito: los dedos, la cabeza de un lado y del otro, respira hondo
    poses.append((20, variar(Sm, cabeza=(2, 8, 0), quijada=8,
                             dedos_=dedos(Id, "panza", "panza", {("r", "index"): (-10, -6, 0), ("l", "pinky"): (-8, 0, 0)})), True))
    poses.append((40, variar(respira(Sm, Id), cabeza=(2, -8, 0), quijada=10), True))
    # las manos bajan de la panza a los lados
    poses.append((60, variar(Sm, quijada=4, manos={"l": {"mat": M_piso_lado("l", 4, 30)}, "r": {"mat": M_piso_lado("r", 4, 30)}},
                             codos={"l": (55, 25, 35), "r": (-55, 25, 35)}, dedos_=dedos(Id, "relajada", "relajada"))))
    # se sienta despacio: primero a los codos
    codos = cuerpo(R, (0, 14, 11), (-45, 0, 0), cuello=(14, 0, 0), cabeza=(10, 0, 0), quijada=4,
                   manos={"l": M_piso_atras("l", 46, 26), "r": M_piso_atras("r", 46, 26)},
                   pies={"l": ((12, -55, 5), (25, 8, 0)), "r": ((-12, -55, 5), (25, -8, 0))},
                   codos={"l": (50, 75, 45), "r": (-50, 75, 45)}, rodillas={"l": (16, -30, 60), "r": (-16, -30, 60)},
                   dedos_=dedos(Id, "apoyada", "apoyada"))
    poses.append((82, mover_pies(apoyar_partes(codos, holgura_manos=2.4), 1.5), True))
    sentado = cuerpo(R, (0, 18, 11), (-15, 0, 0), columna=[(4, 0, 0)] * 3, cuello=(6, 0, 0), cabeza=(4, 0, 0), quijada=2,
                     manos={"l": M_piso_atras("l"), "r": M_piso_atras("r")},
                     pies={"l": ((12, -42, 5), (10, 8, 0)), "r": ((-12, -42, 5), (10, -8, 0))},
                     codos={"l": (45, 50, 30), "r": (-45, 50, 30)}, rodillas={"l": (16, -20, 70), "r": (-16, -20, 70)},
                     dedos_=dedos(Id, "apoyada", "apoyada"))
    sentado = mover_pies(apoyar_partes(sentado), 0.6)
    sm = a_matrices(sentado)
    poses.append((104, sentado, True))
    # se estira sentado: los brazos arriba y un bostezo
    estira = lambda x, y, z, sube: {"l": {"mat": M_estira("l", x, y, z, sube)}, "r": {"mat": M_estira("r", x, y, z, sube)}}
    poses.append((126, variar(sm, columna=[(-3, 0, 0)] * 3, cuello=(-8, 0, 0), cabeza=(-10, 0, 0), quijada=28,
                              manos=estira(48, 22, 88, 0.6), codos={"l": (46, 50, 70), "r": (-46, 50, 70)},
                              dedos_=dedos(Id, "estirada", "estirada"), pelo=pelo_(-6))))
    poses.append((146, variar(sm, columna=[(-4, 0, 0)] * 3, cuello=(-10, 0, 0), cabeza=(-13, 0, 0), quijada=32,
                              manos=estira(52, 24, 92, 0.65), codos={"l": (46, 52, 72), "r": (-46, 52, 72)},
                              dedos_=dedos(Id, "estirada", "estirada"), pelo=pelo_(-8))))
    poses.append((166, sentado, True))
    # recoge los pies, abre las manos por fuera de las rodillas, se pone en cuclillas y se para con calma
    recoge = cuerpo(R, (0, 10, 11), (-18, 0, 0), columna=[(2, 0, 0), (2, 0, 0), (0, 0, 0)], cuello=(10, 0, 0), cabeza=(6, 0, 0),
                    manos={"l": M_piso_atras("l", 32, 24), "r": M_piso_atras("r", 32, 24)},
                    pies={"l": ((18, -26, 5), (0, 10, 0)), "r": ((-18, -26, 5), (0, -10, 0))},
                    codos={"l": (50, 55, 40), "r": (-50, 55, 40)}, rodillas={"l": (54, -40, 60), "r": (-54, -40, 60)},
                    dedos_=dedos(Id, "apoyada", "apoyada"))
    recoge = apoyar_partes(recoge, holgura_manos=2.4)
    rm = a_matrices(recoge)
    poses.append((212, recoge, True))
    pies_recoge = {"l": {"mat": rm["pie_l"]["mat"]}, "r": {"mat": rm["pie_r"]["mat"]}}
    poses.append((218, variar(rm, cadera_mueve=(0, -4, 2),
                              manos={"l": {"mat": mano_mat((40, -6, 44), (0.5, -0.4, -0.75), (1, 0, 0.2))},
                                     "r": {"mat": mano_mat((-40, -6, 44), (-0.5, -0.4, -0.75), (-1, 0, 0.2))}},
                              dedos_=dedos(Id, "abierta", "abierta")), True))
    al_frente = lambda lado: {"mat": mano_mat(((20 if lado == "l" else -20), -40, 64), ((0.15 if lado == "l" else -0.15), -1, 0.05), (0, 0, 1))}
    poses.append((226, variar(Rf, cadera_mueve=(0, -16, -14), columna=[(2, 0, 0), (0, 0, 0), (0, 0, 0)], cabeza=(-2, 0, 0),
                              manos={"l": al_frente("l"), "r": al_frente("r")}, pies=pies_recoge,
                              rodillas={"l": (62, -50, 40), "r": (-62, -50, 40)}, dedos_=dedos(Id, "abierta", "abierta")), True))
    poses.append((234, variar(Rf, cadera_mueve=(0, -8, -6), columna=[(4, 0, 0)] * 3, cabeza=(-2, 0, 0),
                              pies={"l": {"mat": paso_a(rm, Rf, "l", alto=5, t=0.6)}, "r": pies_recoge["r"]},
                              dedos_=dedos(Id, "relajada", "abierta"))))
    poses.append((240, variar(Rf, cadera_mueve=(0, -3, -2), columna=[(1, 0, 0)] * 3, cabeza=(-2, 0, 0),
                              pies={"r": {"mat": paso_a(rm, Rf, "r", alto=4, t=0.6)}}, dedos_=dedos(Id, "relajada", "relajada"))))
    poses.append((fin, Rf))

    poses, fin = reescalar(poses, fin, escala)

    def hacer():
        act = nueva_accion("Propuesta_DormirSale", fin)
        poner_animado(poses, fin)
        return act
    return _con_retrasos(hacer)


def todo():
    return [idle_cansado(), idle_funky(), dormir_entra_rh(), dormir_sale_rh(), caminar(), caminar_borracho(), correr()]


# ================================================================ revisar
OBSTACULOS = ("Egg_Leg1_L", "Egg_Leg2_L", "Egg_Leg1_R", "Egg_Leg2_R", "Egg_Pelvis", "Egg_Torax", "Egg_Head", "Egg_Jaw",
              "Egg_Arm1_R", "Egg_Arm2_R", "Egg_Arm2_L", "Egg_Foot_L", "Egg_Foot_R")
VELOCIDAD = {"Propuesta_IdleFunky": 0.0, "Propuesta_Caminar": 3.4, "Propuesta_CaminarBorracho": 3.4, "Propuesta_Correr": 8.5, "Propuesta_IdleCansado": 0.0,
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
        r = ns_exp["exportar"](accion, archivo, carpeta=SALIDA_PROPUESTAS)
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
