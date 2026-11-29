"""
Rig de control del Unemployed Alien. Los controles (ctl_*) y ayudantes (mch_*) no se
exportan: el exportador solo saca los huesos que deforman, con lo que hacen las
restricciones horneado.

Se corre dentro del Blender abierto (MCP) o en segundo plano:
  "C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" -b Character/UnemployedAlien.blend --python scripts/alien/rig_alien.py -- armar

Es idempotente: `armar()` borra lo que hizo antes (controles, ayudantes, widgets,
restricciones y los huesos y pesos de los labios) y lo vuelve a hacer.

Colores: azul = izquierda del alien (_L, +X), rojo = derecha (_R), amarillo = centro.

Cuerpo
  ctl_raiz           en el piso; de él cuelgan raiz (y todo el esqueleto) y los controles.
  ctl_ajustes        interruptores (propiedades del hueso, se pueden animar):
                       rig            1 = manda el rig, 0 = solo las claves de los huesos
                                      (así se ven los clips viejos, horneados en FK)
                       ik_pierna_L/R  1 = la pierna sigue a su ctl_pie
                       ik_brazo_L/R   1 = el brazo sigue a ctl_mano_ik (IK), 0 = FK
  hips               centro de gravedad (posición y giro); spine, chest, neck, head en FK.
  ctl_pie_L/R        el pie entero; su cabeza está en el talón, en el piso: +X sube la
                     punta sobre el talón (el talón pega). Y al frente, Z arriba.
  ctl_bola_L/R       hijo de ctl_pie, en la bola: +X sube el talón sobre la bola
                     (despegue); los dedos se quedan planos en el piso.
  ctl_dedos_L/R      hijo de ctl_pie: los dedos de la bota (+X sube la punta).
  ctl_rodilla_L/R    hacia dónde apunta la rodilla (polo del IK).
  Brazos en FK: shoulder, upper_arm, lower_arm, hand. En IK (ik_brazo = 1):
  ctl_mano_ik_L/R    la muñeca (mismos ejes que hand_*): moverla lleva el brazo, girarla
                     gira la mano; el antebrazo (guantelete rígido) toma el giro sobre su
                     eje, nunca la muñeca.
  ctl_codo_L/R       hacia dónde apunta el codo en IK (polo).
  ctl_puno_L/R       sobre el dorso de la mano: girarlo en +X cierra todos los dedos
                     hasta el puño (90°), en -X los estira (-45°); en Z los abre en abanico.
                     Se suma a lo que traigan los dedos en FK.
Cara
  ctl_parpado_sup_L/R  bajarlo 3 cm cierra el párpado de arriba (sus tres huesos, cada
                       uno con su ángulo de cierre); ctl_parpado_inf_L/R: subirlo cierra el
                       de abajo. Los dos cerrados se juntan.
  ojo_L/R            escala (el ojo es un elipsoide: girado se saldría de la cuenca).
  quijada            abre (+X) y cierra (-X; la boca cerrada es -16°); de lado en Z.
  labio_sup, labio_sup_L/R   la orilla del labio de arriba (el alero verde): se mueven
                             (posición; Y al frente, Z arriba).
  labio_inf, labio_inf_L/R   el labio de abajo; cuelgan de la quijada.
  comisura_L/R       las esquinas de la boca; siguen la mitad de la quijada.
  lengua_1, lengua_2 FK.
"""
import json
import math
import sys

import bpy
import numpy as np
from mathutils import Matrix, Vector

ARM = "Alien"
MALLA = "Alien_malla"
WGT_COL = "WGT_alien"
LADOS = ("L", "R")
DEDOS = ("thumb", "index", "middle", "ring")

COLORES = {
    "C": ((1.0, 0.82, 0.0), (1.0, 1.0, 0.45), (1.0, 1.0, 0.9)),
    "L": ((0.05, 0.38, 1.0), (0.45, 0.78, 1.0), (0.85, 0.95, 1.0)),
    "R": ((1.0, 0.07, 0.07), (1.0, 0.5, 0.45), (1.0, 0.88, 0.85)),
}
COLECCIONES = {
    "Controles": True, "Brazos FK": True, "Brazos IK": True, "Dedos": True, "Cara": True,
    "Párpados (huesos)": False, "Piernas (deforman)": False, "MCH": False,
}

# ---- boca: orillas de los labios (lado izquierdo, +X; el derecho en espejo), medidas en
# la malla. El de arriba es la orilla del alero verde que cuelga sobre la boca.
LABIO_SUP = [(0.0, -0.272, 1.140), (0.040, -0.262, 1.145), (0.066, -0.226, 1.137)]
LABIO_INF = [(0.0, -0.208, 1.106), (0.040, -0.203, 1.115), (0.066, -0.222, 1.130)]
COMISURA = (0.066, -0.224, 1.134)
QUIJADA_SIGUE = 0.5          # cuánto de la quijada siguen las comisuras
LADO_SIGUE = 0.4             # cuánto de su comisura siguen los lados de los labios
ALCANCE_SUP = (0.006, 0.045)  # pesos de los labios: 1 hasta la primera distancia, 0 en la segunda
ALCANCE_INF = (0.006, 0.040)
ALCANCE_COMISURA = (0.008, 0.060)
REPARTO = (0.042, 0.070)      # en x: centro → lado → comisura
SUAVIZADO = 14               # pasadas de suavizado de los pesos sobre la piel
LABIOS = ["labio_sup", "labio_sup_L", "labio_sup_R", "labio_inf", "labio_inf_L", "labio_inf_R",
          "comisura_L", "comisura_R"]

# ---- dedos: ángulos (grados, +X cierra) de cada falange en el puño y estirados
PUNO = {"thumb": (15, 25, 30), "index": (70, 85, 55), "middle": (72, 88, 56), "ring": (74, 90, 58)}
ESTIRADA = {"thumb": (-14, -8, -4), "index": (-14, -10, -6), "middle": (-12, -10, -6), "ring": (-10, -8, -4)}
ABANICO = {"thumb": 12, "index": 10, "middle": 0, "ring": -12}
PARPADO_CARRERA = 0.03


def _lado(nombre):
    return "L" if nombre.endswith("_L") else "R" if nombre.endswith("_R") else "C"


def _sx(lado, x):
    return x if lado == "L" else -x


def _espejo(p, lado):
    return Vector((_sx(lado, p[0]), p[1], p[2]))


def ss(x, a, b):
    t = np.clip((x - a) / (b - a), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


# ---------------------------------------------------------------- widgets

def _wgt(nombre, verts, edges):
    nombre = "WGT_alien_" + nombre
    old = bpy.data.objects.get(nombre)
    if old:
        me_old = old.data
        bpy.data.objects.remove(old)
        if me_old and me_old.users == 0:
            bpy.data.meshes.remove(me_old)
    me = bpy.data.meshes.new(nombre)
    me.from_pydata([tuple(v) for v in verts], edges, [])
    o = bpy.data.objects.new(nombre, me)
    col = bpy.data.collections.get(WGT_COL)
    if col is None:
        col = bpy.data.collections.new(WGT_COL)
        bpy.context.scene.collection.children.link(col)
    col.objects.link(o)
    return o


def _circulo(n=32, plano="XZ"):
    vs = []
    for i in range(n):
        a = 2 * math.pi * i / n
        c, s = math.cos(a), math.sin(a)
        vs.append({"XZ": (c, 0, s), "XY": (c, s, 0), "YZ": (0, c, s)}[plano])
    return vs, [(i, (i + 1) % n) for i in range(n)]


def widgets():
    W = {}
    W["circulo"] = _wgt("circulo", *_circulo())
    W["circulo_yz"] = _wgt("circulo_yz", *_circulo(plano="YZ"))
    v, e = _circulo(48, "XY")
    k = len(v)
    v += [(0, 1.0, 0), (0, 1.35, 0), (-0.12, 1.2, 0), (0.12, 1.2, 0)]
    e += [(k, k + 1), (k + 1, k + 2), (k + 1, k + 3)]
    W["raiz"] = _wgt("raiz", v, e)
    c = [(x, y, z) for x in (-1, 1) for y in (-1, 1) for z in (-1, 1)]
    ce = [(a, b) for a in range(8) for b in range(a + 1, 8) if sum(c[a][i] != c[b][i] for i in range(3)) == 1]
    W["cubo"] = _wgt("cubo", c, ce)
    d = [(1, 0, 0), (-1, 0, 0), (0, 1, 0), (0, -1, 0), (0, 0, 1), (0, 0, -1)]
    de = [(a, b) for a in range(6) for b in range(a + 1, 6) if a // 2 != b // 2]
    W["diamante"] = _wgt("diamante", d, de)
    suela = [(-0.045, -0.01), (-0.06, 0.06), (-0.068, 0.14), (-0.062, 0.21), (-0.04, 0.255), (0.0, 0.265),
             (0.04, 0.255), (0.062, 0.21), (0.068, 0.14), (0.06, 0.06), (0.045, -0.01), (0.0, -0.022)]
    W["pie"] = _wgt("pie", [(x, y, 0) for x, y in suela], [(i, (i + 1) % len(suela)) for i in range(len(suela))])
    vs = []
    n = 16
    for i in range(n):
        a = 2 * math.pi * i / n
        r = 1.0 if i % 2 == 0 else 0.7
        vs.append((r * math.cos(a), 0, r * math.sin(a)))
    W["engrane"] = _wgt("engrane", vs, [(i, (i + 1) % n) for i in range(n)])
    # barra con flechas arriba y abajo (párpados: se arrastra de arriba a abajo)
    W["barra"] = _wgt("barra", [(-1, 0, 0), (1, 0, 0), (0, 0, 0), (0, 0, 0.9), (-0.25, 0, 0.6), (0.25, 0, 0.6),
                                (0, 0, -0.9), (-0.25, 0, -0.6), (0.25, 0, -0.6)],
                      [(0, 1), (2, 3), (3, 4), (3, 5), (2, 6), (6, 7), (6, 8)])
    col = bpy.data.collections[WGT_COL]
    for lc in bpy.context.view_layer.layer_collection.children:
        if lc.collection == col:
            lc.exclude = True
    return W


# ---------------------------------------------------------------- pesos de la boca

def _grupo_a_arreglo(o, nombre):
    out = np.zeros(len(o.data.vertices))
    g = o.vertex_groups.get(nombre)
    if g is None:
        return out
    idx = g.index
    for v in o.data.vertices:
        for gg in v.groups:
            if gg.group == idx:
                out[v.index] = gg.weight
                break
    return out


def _arreglo_a_grupo(o, nombre, w):
    g = o.vertex_groups.get(nombre) or o.vertex_groups.new(name=nombre)
    todos = list(range(len(w)))
    g.remove(todos)
    for i in np.where(w > 1e-5)[0]:
        g.add([int(i)], float(w[i]), "REPLACE")


def restaurar_pesos_boca():
    """Regresa a head y quijada lo que tomaron los labios (de los grupos orig_*)."""
    o = bpy.data.objects[MALLA]
    if o.vertex_groups.get("orig_head") is None:
        return False
    for n in ("head", "quijada"):
        _arreglo_a_grupo(o, n, _grupo_a_arreglo(o, f"orig_{n}"))
    for n in LABIOS:
        g = o.vertex_groups.get(n)
        if g:
            o.vertex_groups.remove(g)
    return True


def _dist_polilinea(P, pts):
    d = np.full(len(P), 1e9)
    for a, b in zip(pts, pts[1:]):
        a, b = np.asarray(a), np.asarray(b)
        ab = b - a
        t = np.clip(((P - a) @ ab) / (ab @ ab), 0.0, 1.0)
        q = a + t[:, None] * ab
        d = np.minimum(d, np.linalg.norm(P - q, axis=1))
    return d


def pesos_boca():
    o = bpy.data.objects[MALLA]
    me = o.data
    if o.vertex_groups.get("orig_head") is None:
        for n in ("head", "quijada"):
            _arreglo_a_grupo(o, f"orig_{n}", _grupo_a_arreglo(o, n))
    else:
        restaurar_pesos_boca()
    P = np.array([tuple(v.co) for v in me.vertices])
    wh0 = _grupo_a_arreglo(o, "head")
    wq0 = _grupo_a_arreglo(o, "quijada")
    # por punto soldado (la malla está partida en algunos lados): mismo peso en los duplicados
    llave = np.round(P / 1e-5).astype(np.int64)
    _, grupo = np.unique(llave, axis=0, return_inverse=True)
    grupo = grupo.ravel()
    ng = grupo.max() + 1
    Pg = np.zeros((ng, 3))
    Pg[grupo] = P
    cuenta = np.bincount(grupo, minlength=ng)
    wh = np.bincount(grupo, weights=wh0, minlength=ng) / cuenta
    wq = np.bincount(grupo, weights=wq0, minlength=ng) / cuenta
    ax = np.abs(Pg[:, 0])
    espejo = lambda pts: [(-p[0], p[1], p[2]) for p in pts[::-1]] + list(pts[1:])
    m_sup = 1 - ss(_dist_polilinea(Pg, espejo(LABIO_SUP)), *ALCANCE_SUP)
    m_inf = 1 - ss(_dist_polilinea(Pg, espejo(LABIO_INF)), *ALCANCE_INF)
    com = np.array(COMISURA)
    m_com = {L: 1 - ss(np.linalg.norm(Pg - (com if L == "L" else com * [-1, 1, 1]), axis=1), *ALCANCE_COMISURA)
             for L in LADOS}
    pc = 1 - ss(ax, 0.0, REPARTO[0])
    pcom = ss(ax, *REPARTO)
    plado = 1 - pc - pcom
    izq = Pg[:, 0] > 0
    W = {"labio_sup": m_sup * pc, "labio_inf": m_inf * pc}
    for L, s in (("L", izq), ("R", ~izq)):
        W[f"labio_sup_{L}"] = m_sup * plado * s
        W[f"labio_inf_{L}"] = m_inf * plado * s
        W[f"comisura_{L}"] = np.maximum(pcom * np.maximum(m_sup, m_inf), m_com[L] * (0.35 + 0.65 * pcom)) * s
    # suavizado sobre la piel (por puntos soldados), solo en la zona de la boca; los
    # labios de arriba se quedan en la piel de la cabeza y los de abajo en la de la quijada
    ev = np.empty(len(me.edges) * 2, dtype=np.int64)
    me.edges.foreach_get("vertices", ev)
    ev = grupo[ev.reshape(-1, 2)]
    ev = ev[ev[:, 0] != ev[:, 1]]
    a_, b_ = ev[:, 0], ev[:, 1]
    grado = np.bincount(a_, minlength=ng) + np.bincount(b_, minlength=ng)
    zona = (Pg[:, 2] > 1.05) & (Pg[:, 1] < -0.09) & (ax < 0.16) & ((wh + wq) > 0.5)
    for _ in range(SUAVIZADO):
        for nombre, w in W.items():
            suma = np.bincount(a_, weights=w[b_], minlength=ng) + np.bincount(b_, weights=w[a_], minlength=ng)
            prom = np.where(grado > 0, suma / np.maximum(1, grado), w)
            W[nombre] = np.where(zona, 0.5 * w + 0.5 * prom, w)
    for nombre in W:
        if nombre.startswith("labio_sup"):
            W[nombre] = W[nombre] * wh
        elif nombre.startswith("labio_inf"):
            W[nombre] = W[nombre] * wq
        else:
            W[nombre] = W[nombre] * (wh + wq)
    # lo que toman sale de head (arriba), de quijada (abajo) y de los dos (comisuras)
    sup = sum(W[n] for n in W if n.startswith("labio_sup"))
    inf = sum(W[n] for n in W if n.startswith("labio_inf"))
    cm = W["comisura_L"] + W["comisura_R"]
    total = wh + wq
    frac_h = np.where(total > 0, wh / np.maximum(1e-9, total), 0.0)
    h_new = wh - sup - cm * frac_h
    q_new = wq - inf - cm * (1 - frac_h)
    # si algo se pasó (el suavizado lo extiende), se escala para no pasar del total
    exceso = np.minimum(h_new, 0) + np.minimum(q_new, 0)
    h_new, q_new = np.maximum(h_new, 0), np.maximum(q_new, 0)
    labios = sup + inf + cm
    k = np.where(labios > 0, (labios + exceso) / np.maximum(1e-9, labios), 1.0)
    for nombre in W:
        W[nombre] = W[nombre] * k
    _arreglo_a_grupo(o, "head", h_new[grupo])
    _arreglo_a_grupo(o, "quijada", q_new[grupo])
    for nombre, w in W.items():
        _arreglo_a_grupo(o, nombre, w[grupo])
    return {n: int((w > 0.05).sum()) for n, w in W.items()}


# ---------------------------------------------------------------- tirantes de la mochila

def _islas_tirantes(o):
    """Los dos aros morados que pasan sobre los hombros (de la mochila al pecho y bajo
    la axila): piezas sueltas de ~200 vértices alrededor de cada hombro."""
    me = o.data
    n = len(me.vertices)
    ev = np.empty(len(me.edges) * 2, dtype=np.int64)
    me.edges.foreach_get("vertices", ev)
    par = np.arange(n)

    def find(x):
        while par[x] != x:
            par[x] = par[par[x]]
            x = par[x]
        return x
    for a, b in ev.reshape(-1, 2):
        ra, rb = find(int(a)), find(int(b))
        if ra != rb:
            par[ra] = rb
    raiz = np.array([find(i) for i in range(n)])
    P = np.array([tuple(v.co) for v in me.vertices])
    at = me.attributes.get(ATTR_TIRANTE)
    if at is not None:          # se reconocen por su forma original (la acomodada se mueve)
        tmp = np.empty(n * 3)
        at.data.foreach_get("vector", tmp)
        P = tmp.reshape(-1, 3)
    out = {}
    for r in np.unique(raiz):
        ids = np.where(raiz == r)[0]
        c = P[ids].mean(0)
        if 120 < len(ids) < 400 and 0.92 < c[2] < 1.0 and 0.12 < abs(c[0]) < 0.19 and -0.01 < c[1] < 0.08:
            out["L" if c[0] > 0 else "R"] = ids
    return out, P


# la forma original de la malla (los retoques de geometría parten siempre de ella)
ATTR_TIRANTE = "tirante_forma_original"


def pesos_tirantes(pasadas=60):
    """El aro del tirante rodea la raíz del brazo: cada punto toma los pesos de la piel
    del traje que tiene debajo (así va pegado a ella y el brazo no lo atraviesa),
    suavizados a lo largo del aro para que no se arrugue; la punta que entra detrás de
    la mochila va con ella (si no, al rebotar la mochila asoma con un escalón). Va
    después de pesos_hombros: sin la transición ancha del hombro, seguir a la piel lo
    aplastaba (pedido de Oscar, 2026-11-28). Lo que tomaría del brazo va a hombro_mitad
    (gira la mitad, sin giro sobre su eje) y el suavizado es largo: con el brazo arriba
    (saludo, sorpresa) la parte de la axila se iba con él y el tirante se rompía en
    una aleta (Oscar, 2026-11-28; el estiramiento bajó de 15 a 7 mm)."""
    from mathutils.bvhtree import BVHTree
    o = bpy.data.objects[MALLA]
    me = o.data
    arm = bpy.data.objects[ARM]
    islas, P = _islas_tirantes(o)
    piezas, et = _piezas_traje(o)
    gi = {g.index: g.name for g in o.vertex_groups}
    deforman = {b.name for b in arm.data.bones if b.use_deform}
    Wv = {}
    caras = [list(p.vertices) for p in me.polygons if et[p.vertices[0]] in piezas]
    for c in caras:
        for j in c:
            if j not in Wv:
                Wv[j] = {gi[g.group]: g.weight for g in me.vertices[j].groups if gi[g.group] in deforman and g.weight > 0}
    bvh = BVHTree.FromPolygons([Vector(q) for q in P], caras)
    ev = np.empty(len(me.edges) * 2, dtype=np.int64)
    me.edges.foreach_get("vertices", ev)
    ev = ev.reshape(-1, 2)
    out = {}
    for L, ids in islas.items():
        T = []
        for i in ids:
            p = Vector(P[i])
            c = caras[bvh.find_nearest(p)[2]]
            d = np.array([(p - Vector(P[j])).length for j in c]) + 1e-6
            w = (1 / d) / (1 / d).sum()
            acc = {}
            for wj, j in zip(w, c):
                for n, x in Wv[j].items():
                    acc[n] = acc.get(n, 0) + wj * x
            T.append(acc)
        for t in T:
            w_b = sum(t.pop(n, 0.0) for n in (f"upper_arm_{L}", f"brazo_base_{L}", f"brazo_giro1_{L}", f"brazo_giro2_{L}"))
            t[f"hombro_mitad_{L}"] = t.get(f"hombro_mitad_{L}", 0.0) + w_b
        nombres = sorted(set().union(*T) | {"mochila"})
        M = np.array([[t.get(n, 0.0) for n in nombres] for t in T])
        moch = ss(P[ids, 1], 0.085, 0.112)
        M = M * (1 - moch)[:, None]
        M[:, nombres.index("mochila")] += moch
        pos = {int(i): k for k, i in enumerate(ids)}
        nb = [[] for _ in ids]
        for a, b in ev:
            if a in pos and b in pos:
                nb[pos[a]].append(pos[b])
                nb[pos[b]].append(pos[a])
        for _ in range(pasadas):
            M = 0.5 * M + 0.5 * np.array([M[n_].mean(0) if n_ else M[k] for k, n_ in enumerate(nb)])
        # las copias de un mismo punto (costuras de la textura) no comparten aristas: sin
        # esto el suavizado les daba pesos distintos y el tirante se abría en una grieta
        _, gr = np.unique(np.round(P[ids] / 1e-5).astype(np.int64), axis=0, return_inverse=True)
        gr = gr.ravel()
        prom = np.zeros((gr.max() + 1, M.shape[1]))
        np.add.at(prom, gr, M)
        M = prom[gr] / np.bincount(gr)[:, None][gr]
        M = M / M.sum(1, keepdims=True)
        for g in list(o.vertex_groups):
            if not g.name.startswith("orig_"):
                g.remove([int(i) for i in ids])
        for j, nombre in enumerate(nombres):
            g = o.vertex_groups.get(nombre) or o.vertex_groups.new(name=nombre)
            for k, i in enumerate(ids):
                if M[k, j] > 1e-4:
                    g.add([int(i)], float(M[k, j]), "REPLACE")
        out[L] = len(ids)
    return out


def _etiquetas_islas(me):
    n = len(me.vertices)
    ev = np.empty(len(me.edges) * 2, dtype=np.int64)
    me.edges.foreach_get("vertices", ev)
    par = np.arange(n)

    def find(x):
        while par[x] != x:
            par[x] = par[par[x]]
            x = par[x]
        return x
    for a, b in ev.reshape(-1, 2):
        ra, rb = find(int(a)), find(int(b))
        if ra != rb:
            par[ra] = rb
    return np.array([find(i) for i in range(n)])


def _coords_evaluadas(o):
    dg = bpy.context.evaluated_depsgraph_get()
    ev = o.evaluated_get(dg)
    me = ev.to_mesh()
    co = np.empty(len(me.vertices) * 3)
    me.vertices.foreach_get("co", co)
    ev.to_mesh_clear()
    return co.reshape(-1, 3)


HOMBRO_GRUPOS = ("chest", "shoulder_L", "shoulder_R", "upper_arm_L", "upper_arm_R")
# el tubo del brazo: transición a lo largo del eje desde la articulación (m), en la axila
# y arriba del hombro, y radio a partir del cual (abajo) ya es el costado del torso
TUBO_AXILA = (0.0, 0.025)
TUBO_ARRIBA = (-0.07, 0.05)
TUBO_RADIO = (0.055, 0.08)
# de dónde a dónde (fracción del brazo desde el hombro) entra el giro del brazo
GIRO_MANGA = (0.05, 0.95)


def _piezas_traje(o):
    """Las dos capas grandes del traje (torso y mangas)."""
    me = o.data
    et = _etiquetas_islas(me)
    gi = {g.index: g.name for g in o.vertex_groups}
    raices = set()
    for v in me.vertices:
        if any(gi[g.group].startswith("upper_arm_") and g.weight > 0.5 for g in v.groups):
            raices.add(et[v.index])
    return [r for r in raices if (et == r).sum() > 800], et


def pesos_hombros():
    """El brazo baja ~55° desde la pose A del modelo y la piel de arriba del hombro, a
    medias entre pecho y brazo, se juntaba en una arista (Oscar: "muy picudo"). Con
    hombro_mitad_L/R (en la articulación, gira la mitad que el brazo) la mezcla de dos
    huesos se vuelve de tres: pecho → mitad → brazo, y el doblez se reparte."""
    o = bpy.data.objects[MALLA]
    for n in HOMBRO_GRUPOS:
        if o.vertex_groups.get("orig_" + n) is None:
            _arreglo_a_grupo(o, "orig_" + n, _grupo_a_arreglo(o, n))
        else:
            _arreglo_a_grupo(o, n, _grupo_a_arreglo(o, "orig_" + n))
    for L in LADOS:
        for n in (f"hombro_mitad_{L}", f"brazo_base_{L}", f"brazo_giro1_{L}", f"brazo_giro2_{L}"):
            g = o.vertex_groups.get(n)
            if g:
                o.vertex_groups.remove(g)
    piezas, et = _piezas_traje(o)
    en_traje = np.isin(et, piezas)
    P = np.array([tuple(v.co) for v in o.data.vertices])
    orig = o.data.attributes.get(ATTR_TIRANTE)
    if orig is not None:
        tmp = np.empty(len(P) * 3)
        orig.data.foreach_get("vector", tmp)
        P = tmp.reshape(-1, 3)
    out = {}
    for L in LADOS:
        brazo = _grupo_a_arreglo(o, f"upper_arm_{L}")
        hombro = _grupo_a_arreglo(o, f"shoulder_{L}")
        pecho = _grupo_a_arreglo(o, "chest")
        torso = hombro + pecho
        base = brazo + torso
        s = 1 if L == "L" else -1
        lado = P[:, 0] * s > 0
        # el brazo es un tubo (rubber hose, Oscar): todo lo que rodea su eje desde la
        # articulación va completo con él; la transición es ancha solo arriba del hombro
        # (la tapa redonda) y corta en la axila, donde el tubo se encuentra con el costado
        # en un pliegue limpio (con un corte inclinado, la cara de adentro de la manga se
        # quedaba con el torso y el tubo se mordía por dentro)
        hb = bpy.data.objects[ARM].data.bones[f"upper_arm_{L}"]
        junta = np.array(hb.head_local)
        eje = np.array(hb.tail_local) - junta
        eje /= np.linalg.norm(eje)
        up = np.array([0.0, 0.0, 1.0])
        up -= up.dot(eje) * eje
        up /= np.linalg.norm(up)
        v_ = P - junta
        t = v_ @ eje
        w_ = v_ - np.outer(t, eje)
        rad = np.linalg.norm(w_, axis=1)
        u = ((w_ @ up) / np.maximum(rad, 1e-9) + 1) / 2          # 0 = axila, 1 = arriba
        lo = TUBO_AXILA[0] + (TUBO_ARRIBA[0] - TUBO_AXILA[0]) * u
        hi = TUBO_AXILA[1] + (TUBO_ARRIBA[1] - TUBO_AXILA[1]) * u
        # abajo, lo que queda lejos del eje es el costado del torso (no el tubo)
        lejos = (1 - ss(rad, TUBO_RADIO[0], TUBO_RADIO[1])) * (1 - u) + u
        zona = en_traje & lado & (np.linalg.norm(P - junta, axis=1) < 0.17) & (base > 0.5)
        a_nueva = ss(t, lo, hi) * lejos
        a = np.where(base > 0, brazo / np.maximum(base, 1e-9), 0)
        a = np.where(zona, a_nueva, a)
        sel = zona | (en_traje & lado & (brazo > 1e-4) & (torso > 1e-4))
        brazo_n = np.where(sel, base * np.maximum(0, 2 * a - 1), brazo)
        mitad = np.where(sel, base * (1 - np.abs(2 * a - 1)), 0.0)
        torso_n = np.where(sel, base * np.maximum(0, 1 - 2 * a), torso)
        # lo del torso se reparte entre pecho y hombro como venía (sin torso: al pecho)
        frac_h = np.where(torso > 0, hombro / np.maximum(torso, 1e-9), 0.0)
        hombro_n = np.where(sel, torso_n * frac_h, hombro)
        pecho_n = np.where(sel, torso_n * (1 - frac_h), pecho)
        # el giro del brazo sobre su eje (saludando gira 100° desde la pose A) se reparte
        # por la manga: en la raíz la base (solo se inclina) y completo en el codo; todo
        # en la raíz torcía la textura del hombro y la axila (Oscar, 2026-11-28)
        # en tres tramos (base, 1/3, 2/3, brazo): con uno solo la manga se adelgazaba a la
        # mitad, como envoltura de dulce
        largo = hb.length
        g = np.clip((t / largo - GIRO_MANGA[0]) / (GIRO_MANGA[1] - GIRO_MANGA[0]), 0.0, 1.0) * 3
        lado_brazo = lado & (brazo_n > 0)
        tramos = [np.maximum(0, 1 - np.abs(g - k)) for k in range(4)]
        tramos[0] = np.where(g <= 0, 1.0, tramos[0])
        tramos[3] = np.where(g >= 3, 1.0, tramos[3])
        for nombre_t, w_t in zip((f"brazo_base_{L}", f"brazo_giro1_{L}", f"brazo_giro2_{L}"), tramos[:3]):
            _arreglo_a_grupo(o, nombre_t, np.where(lado_brazo, brazo_n * w_t, 0.0))
        brazo_n = np.where(lado_brazo, brazo_n * tramos[3], brazo_n)
        _arreglo_a_grupo(o, f"upper_arm_{L}", brazo_n)
        _arreglo_a_grupo(o, f"shoulder_{L}", hombro_n)
        _arreglo_a_grupo(o, "chest", pecho_n)
        _arreglo_a_grupo(o, f"hombro_mitad_{L}", mitad)
        out[L] = int(sel.sum())
    return out


def limitar_influencias(maximo=4):
    """El navegador mezcla cuatro huesos por vértice: los de la boca traían hasta diez (los
    pesos suavizados de labios y comisuras) y en el sitio se perdía hasta 16 % del peso,
    así que se deformaba distinto que en Blender. Se quedan los cuatro mayores y se
    normaliza, aquí mismo, para que los dos se vean igual."""
    arm = bpy.data.objects[ARM]
    deform = {b.name for b in arm.data.bones if b.use_deform}
    out = {}
    for on in (MALLA, "Alien_ojos", "Alien_parpados"):
        o = bpy.data.objects.get(on)
        if o is None:
            continue
        gi = {g.index: g for g in o.vertex_groups}
        n = 0
        for v in o.data.vertices:
            ws = sorted([(g.weight, g.group) for g in v.groups if gi[g.group].name in deform and g.weight > 0],
                        reverse=True)
            if len(ws) <= maximo:
                continue
            n += 1
            quedan = ws[:maximo]
            tot = sum(w for w, _ in quedan)
            for w, gidx in ws[maximo:]:
                gi[gidx].remove([v.index])
            for w, gidx in quedan:
                gi[gidx].add([v.index], w / tot, "REPLACE")
        out[on] = n
    return out


def ajustar_cuello(holgura=0.003, banda=0.012):
    """La piel del cuello se salía del cuello del traje por atrás (hasta 2 mm), así que
    el traje se veía hundido y con la orilla dentada. Donde el cuello del traje la tapa,
    la piel se mete hasta `holgura` adentro de su orilla interior, y se suelta en `banda`
    hacia arriba. Parte siempre de la forma original (ATTR_TIRANTE)."""
    o = bpy.data.objects[MALLA]
    me = o.data
    nv = len(me.vertices)
    co = np.empty(nv * 3)
    me.vertices.foreach_get("co", co)
    co = co.reshape(-1, 3)
    orig = np.empty(nv * 3)
    me.attributes[ATTR_TIRANTE].data.foreach_get("vector", orig)
    orig = orig.reshape(-1, 3)
    et = _etiquetas_islas(me)
    cab = et == et[int(np.argmax(orig[:, 2]))]
    gi = {g.index: g.name for g in o.vertex_groups}
    moch = np.zeros(nv, bool)
    for v in me.vertices:
        if any(gi[g.group] == "mochila" and g.weight > 0.5 for g in v.groups):
            moch[v.index] = True
    ax = np.array([0.0, 0.043])
    def polar(P):
        return np.hypot(P[:, 0] - ax[0], P[:, 1] - ax[1]), np.arctan2(P[:, 1] - ax[1], P[:, 0] - ax[0])
    r, a = polar(orig)
    islas_t, _ = _islas_tirantes(o)
    es_tirante = np.zeros(nv, bool)
    for ids in islas_t.values():
        es_tirante[ids] = True
    cerca = (r < 0.075) & (orig[:, 2] > 0.99) & (orig[:, 2] < 1.12)
    piel = cerca & cab
    traje = cerca & ~cab & ~moch & ~es_tirante
    co[piel] = orig[piel]
    NA = 72
    ia = ((a + math.pi) / (2 * math.pi) * NA).astype(int) % NA
    ztop = np.full(NA, np.nan)
    for k in range(NA):
        s_ = traje & (ia == k)
        if s_.any():
            ztop[k] = orig[s_, 2].max()
    # la orilla: lo de arriba del cuello del traje (4 mm), su radio de adentro
    rin = np.full(NA, np.nan)
    for k in range(NA):
        s_ = traje & (ia == k) & (orig[:, 2] > ztop[k] - 0.004) if not np.isnan(ztop[k]) else None
        if s_ is not None and s_.any():
            rin[k] = r[s_].min()
    idx = np.arange(NA)
    for arr in (ztop, rin):
        ok = ~np.isnan(arr)
        arr[~ok] = np.interp(idx[~ok], np.r_[idx[ok] - NA, idx[ok], idx[ok] + NA], np.r_[arr[ok], arr[ok], arr[ok]])
    zt, ri = ztop[ia], rin[ia]
    f = np.clip(1 - (orig[:, 2] - (zt + 0.002)) / banda, 0, 1)
    f = f * f * (3 - 2 * f)
    meta = ri - holgura
    sobra = np.minimum(np.maximum(0, r - meta), 0.004)
    nuevo_r = r - f * sobra
    sel = piel & (sobra > 0) & (f > 0) & (orig[:, 2] > zt - 0.01)
    escala = np.where(r > 1e-9, nuevo_r / np.maximum(r, 1e-9), 1)
    co[sel, 0] = ax[0] + (orig[sel, 0] - ax[0]) * escala[sel]
    co[sel, 1] = ax[1] + (orig[sel, 1] - ax[1]) * escala[sel]
    me.vertices.foreach_set("co", co.ravel())
    me.update()
    return {"piel_movida": int(sel.sum()), "max_mm": round(float((f * sobra)[sel].max()) * 1000, 2) if sel.any() else 0}


# La orilla de la mochila rehecha: perfil (u, y, material) de la base hacia afuera, donde
# u es el radio relativo al contorno de la mochila y y la profundidad (m). "lila" es el
# material del traje con el color del marco; "luz" la franja durazno.
PERFIL_MOCHILA = [
    (0.982, 0.1385, "lila"), (0.986, 0.1425, "lila"), (0.978, 0.1450, "lila"),
    (0.962, 0.1462, "luz"), (0.952, 0.1520, "luz"), (0.950, 0.1590, "luz"), (0.952, 0.1660, "luz"),
    (0.962, 0.1718, "luz"), (0.978, 0.1730, "lila"), (1.004, 0.1748, "lila"), (1.022, 0.1772, "lila"),
    (1.025, 0.1800, "lila"), (1.012, 0.1838, "lila"), (0.985, 0.1858, "lila"), (0.955, 0.1862, "lila"),
]
SEGMENTOS_MOCHILA = 128


def rehacer_mochila(armonicos=7):
    """El marco lila y la franja de luz de la mochila eran piezas diezmadas de ~21
    segmentos: la orilla de la franja seguía los triángulos (zigzag) y los anillos se
    cruzaban en escalones (Oscar). Se quitan (la banda y los dos anillos del labio) y se
    hace una sola cinta lisa alrededor del contorno de la mochila con PERFIL_MOCHILA.
    El contorno sale de un ajuste suave (serie de Fourier) sobre el labio original. Una
    sola vez (me["mochila_rehecha"]); el contorno queda en me["mochila_contorno"]."""
    import bmesh
    o = bpy.data.objects[MALLA]
    me = o.data
    if me.get("mochila_rehecha"):
        return "ya estaba"
    wm = _grupo_a_arreglo(o, "mochila")
    et = _etiquetas_islas(me)
    P = np.array([tuple(v.co) for v in me.vertices])
    piezas = {int(k): np.where(et == k)[0] for k in np.unique(et[wm > 0.99]) if (wm[et == k] > 0.99).all()}
    todas = np.concatenate(list(piezas.values()))
    cz = float((P[todas, 2].max() + P[todas, 2].min()) / 2)

    def rango(ids):
        return round(float(P[ids, 1].min()), 3), round(float(P[ids, 1].max()), 3)
    quitar = [k for k, ids in piezas.items() if rango(ids) in ((0.139, 0.173), (0.172, 0.18), (0.18, 0.185))]
    labio = [k for k in quitar if rango(piezas[k]) == (0.18, 0.185)][0]
    Q = P[piezas[labio]]
    th = np.arctan2(Q[:, 2] - cz, Q[:, 0])
    r = np.hypot(Q[:, 0], Q[:, 2] - cz)
    # el labio tiene dos lazos (u 1.02 y 0.98): se ajusta su promedio
    K = armonicos

    def base(t):
        t = np.atleast_1d(t)
        return np.column_stack([np.ones_like(t)] + [f(k * t) for k in range(1, K + 1) for f in (np.cos, np.sin)])
    coef, *_ = np.linalg.lstsq(base(th), r, rcond=None)
    # simétrico en x (el modelo lo es): se quitan los términos impares en seno/coseno que lo rompen
    # (con theta medido desde +x, la simetría x → -x es theta → pi - theta)
    for k in range(1, K + 1):
        ic, is_ = 1 + 2 * (k - 1), 2 + 2 * (k - 1)
        if k % 2 == 1:
            coef[ic] = 0.0       # cos(k(pi - t)) = -cos(kt) para k impar
        else:
            coef[is_] = 0.0      # sin(k(pi - t)) = -sin(kt) para k par
    R = lambda t: base(t) @ coef
    # colores del material del traje (UV) para el lila; la luz usa su propio material
    uv = me.uv_layers.active.data
    mats = [mm.name for mm in me.materials]
    i_luz, i_traje = mats.index("Alien_MochilaLuz"), mats.index("Alien")
    uv_lila = uv_luz = None
    for p in me.polygons:
        if et[p.vertices[0]] == labio and p.material_index == i_traje and uv_lila is None:
            uv_lila = tuple(uv[p.loop_start].uv)
        if p.material_index == i_luz and uv_luz is None:
            uv_luz = tuple(uv[p.loop_start].uv)
    # quitar las piezas viejas y armar la cinta
    bm = bmesh.new()
    bm.from_mesh(me)
    bm.verts.ensure_lookup_table()
    fuera = set(np.concatenate([piezas[k] for k in quitar]).tolist())
    bmesh.ops.delete(bm, geom=[bm.verts[i] for i in fuera], context="VERTS")
    dl = bm.verts.layers.deform.verify()
    uvl = bm.loops.layers.uv.active
    g_moch = o.vertex_groups["mochila"].index
    N = SEGMENTOS_MOCHILA
    ts = np.linspace(0, 2 * np.pi, N, endpoint=False)
    Rs = R(ts)
    filas = []
    for u, y, _ in PERFIL_MOCHILA:
        fila = []
        for t, rr in zip(ts, Rs):
            v = bm.verts.new((u * rr * math.cos(t), y, cz + u * rr * math.sin(t)))
            v[dl][g_moch] = 1.0
            fila.append(v)
        filas.append(fila)
    nuevas = []
    for a in range(len(PERFIL_MOCHILA) - 1):
        luz = PERFIL_MOCHILA[a][2] == "luz" and PERFIL_MOCHILA[a + 1][2] == "luz"
        for i in range(N):
            j = (i + 1) % N
            # caras hacia afuera (el contorno va contra reloj visto desde +y)
            f = bm.faces.new((filas[a][i], filas[a][j], filas[a + 1][j], filas[a + 1][i]))
            f.material_index = i_luz if luz else i_traje
            f.smooth = True
            for lo in f.loops:
                lo[uvl].uv = uv_luz if luz else uv_lila
            nuevas.append(f)
    # que las normales vean hacia afuera del eje de la mochila
    bm.normal_update()
    centro = np.array([0.0, 0.16, cz])
    afuera = sum(1 for f in nuevas if np.dot(np.array(f.normal), np.array(f.calc_center_median()) - centro) > 0)
    if afuera < len(nuevas) / 2:
        bmesh.ops.reverse_faces(bm, faces=nuevas)
    n_viejo = len(bm.verts) - N * len(PERFIL_MOCHILA)
    bm.to_mesh(me)
    bm.free()
    me.update()
    # forma original de lo nuevo = la que tiene; normales: lisas dentro de cada material
    nv = len(me.vertices)
    co = np.empty(nv * 3)
    me.vertices.foreach_get("co", co)
    at = me.attributes[ATTR_TIRANTE]
    cur = np.empty(nv * 3)
    at.data.foreach_get("vector", cur)
    cur[n_viejo * 3:] = co[n_viejo * 3:]
    at.data.foreach_set("vector", cur)
    nl = len(me.loops)
    cn = np.empty(nl * 3)
    me.corner_normals.foreach_get("vector", cn)
    cn = cn.reshape(-1, 3)
    acum = {}
    for p in me.polygons:
        if p.vertices[0] < n_viejo:
            continue
        for v in p.vertices:
            k = (v, p.material_index)
            acum[k] = acum.get(k, np.zeros(3)) + np.array(p.normal) * p.area
    for p in me.polygons:
        if p.vertices[0] < n_viejo:
            continue
        for li in range(p.loop_start, p.loop_start + p.loop_total):
            v = me.loops[li].vertex_index
            n_ = acum[(v, p.material_index)]
            cn[li] = n_ / max(1e-12, np.linalg.norm(n_))
    me.normals_split_custom_set(cn.tolist())
    me["mochila_rehecha"] = 1
    me["mochila_contorno"] = [float(x) for x in coef] + [float(K), cz]
    me.update()
    return {"quitadas": len(quitar), "vertices_nuevos": nv - n_viejo, "ajuste_mm": round(float(np.abs(base(th) @ coef - r).max()) * 1000, 2)}


# La base (contra la espalda) y la caja morada de la mochila, del centro a la orilla
# (base) y de la orilla al centro (caja, con su forma de cojín y la tapa abombada);
# (u, y) como en PERFIL_MOCHILA, sacados de las piezas originales.
PERFIL_BASE = [(0.00, 0.0990), (0.30, 0.0992), (0.45, 0.1005), (0.60, 0.1030), (0.70, 0.1055), (0.78, 0.1090),
               (0.84, 0.1140), (0.90, 0.1210), (0.945, 0.1290), (0.970, 0.1345), (0.982, 0.1385)]
PERFIL_CAJA = [(0.900, 0.1845), (0.922, 0.1868), (0.935, 0.1905), (0.932, 0.1950), (0.915, 0.2010), (0.885, 0.2075),
               (0.862, 0.2125), (0.845, 0.2165), (0.815, 0.2210), (0.775, 0.2250), (0.720, 0.2290), (0.640, 0.2330),
               (0.560, 0.2352), (0.450, 0.2368), (0.320, 0.2380), (0.180, 0.2387), (0.000, 0.2390)]


def _contorno_mochila(me):
    c = list(me["mochila_contorno"])
    K, cz, coef = int(c[-2]), c[-1], np.array(c[:-2])

    def R(t):
        t = np.atleast_1d(t)
        A = np.column_stack([np.ones_like(t)] + [f(k * t) for k in range(1, K + 1) for f in (np.cos, np.sin)])
        return A @ coef
    return R, cz


def _barrer(bm, perfil, R, cz, N, dl, g, uvl, uv_, mat):
    """Gira un perfil (u, y) alrededor del contorno; un punto con u = 0 es el centro."""
    ts = np.linspace(0, 2 * np.pi, N, endpoint=False)
    Rs = R(ts)
    filas = []
    for u, y in perfil:
        if u <= 1e-6:
            v = bm.verts.new((0.0, y, cz))
            v[dl][g] = 1.0
            filas.append([v] * N)
            continue
        fila = []
        for t, rr in zip(ts, Rs):
            v = bm.verts.new((u * rr * math.cos(t), y, cz + u * rr * math.sin(t)))
            v[dl][g] = 1.0
            fila.append(v)
        filas.append(fila)
    caras = []
    for a in range(len(perfil) - 1):
        for i in range(N):
            j = (i + 1) % N
            vs = [filas[a][i], filas[a][j], filas[a + 1][j], filas[a + 1][i]]
            unicos = []
            for v in vs:
                if v not in unicos:
                    unicos.append(v)
            if len(unicos) < 3:
                continue
            f = bm.faces.new(unicos)
            f.material_index = mat
            f.smooth = True
            for lo in f.loops:
                lo[uvl].uv = uv_
            caras.append(f)
    return caras


def rehacer_caja():
    """La caja morada y la base lila de la mochila también eran de pocas caras y, junto
    a la orilla lisa (rehacer_mochila), se veían "horriblemente poligonales" (Oscar). Se
    quitan la pared, la orilla y la tapa de la caja, su disco escondido y la base, y se
    hacen lisas girando PERFIL_CAJA y PERFIL_BASE sobre el mismo contorno. Una sola vez
    (me["caja_rehecha"]); va después de rehacer_mochila."""
    import bmesh
    o = bpy.data.objects[MALLA]
    me = o.data
    if me.get("caja_rehecha"):
        return "ya estaba"
    R, cz = _contorno_mochila(me)
    wm = _grupo_a_arreglo(o, "mochila")
    et = _etiquetas_islas(me)
    P = np.array([tuple(v.co) for v in me.vertices])
    piezas = {int(k): np.where(et == k)[0] for k in np.unique(et[wm > 0.99]) if (wm[et == k] > 0.99).all()}

    def rango(ids):
        return round(float(P[ids, 1].min()), 3), round(float(P[ids, 1].max()), 3)
    por_rango = {rango(ids): k for k, ids in piezas.items()}
    quitar = {n: por_rango[r_] for n, r_ in (("base", (0.099, 0.141)), ("disco", (0.184, 0.184)), ("pared", (0.184, 0.216)),
                                              ("orilla", (0.211, 0.229)), ("tapa", (0.226, 0.239)))}
    uv = me.uv_layers.active.data
    uv_de = {}
    for n, k in quitar.items():
        for p in me.polygons:
            if et[p.vertices[0]] == k:
                uv_de[n] = tuple(uv[p.loop_start].uv)
                break
    mat = me.polygons[next(p.index for p in me.polygons if et[p.vertices[0]] == quitar["tapa"])].material_index
    bm = bmesh.new()
    bm.from_mesh(me)
    bm.verts.ensure_lookup_table()
    fuera = set(np.concatenate([piezas[k] for k in quitar.values()]).tolist())
    bmesh.ops.delete(bm, geom=[bm.verts[i] for i in fuera], context="VERTS")
    n_viejo = len(bm.verts)
    dl = bm.verts.layers.deform.verify()
    uvl = bm.loops.layers.uv.active
    g = o.vertex_groups["mochila"].index
    N = SEGMENTOS_MOCHILA
    centro = np.array([0.0, 0.16, cz])
    for perfil, uv_ in ((PERFIL_BASE, uv_de["base"]), (PERFIL_CAJA, uv_de["tapa"])):
        caras = _barrer(bm, perfil, R, cz, N, dl, g, uvl, uv_, mat)
        bm.normal_update()
        afuera = sum(1 for f in caras if np.dot(np.array(f.normal), np.array(f.calc_center_median()) - centro) > 0)
        if afuera < len(caras) / 2:
            bmesh.ops.reverse_faces(bm, faces=caras)
    bm.to_mesh(me)
    bm.free()
    me.update()
    nv = len(me.vertices)
    co = np.empty(nv * 3)
    me.vertices.foreach_get("co", co)
    at = me.attributes[ATTR_TIRANTE]
    cur = np.empty(nv * 3)
    at.data.foreach_get("vector", cur)
    cur[n_viejo * 3:] = co[n_viejo * 3:]
    at.data.foreach_set("vector", cur)
    # normales lisas en lo nuevo (soldando los puntos que comparten lugar, como el centro)
    nl = len(me.loops)
    cn = np.empty(nl * 3)
    me.corner_normals.foreach_get("vector", cn)
    cn = cn.reshape(-1, 3)
    acum = {}
    for p in me.polygons:
        if p.vertices[0] < n_viejo:
            continue
        for v in p.vertices:
            acum[v] = acum.get(v, np.zeros(3)) + np.array(p.normal) * p.area
    for p in me.polygons:
        if p.vertices[0] < n_viejo:
            continue
        for li in range(p.loop_start, p.loop_start + p.loop_total):
            n_ = acum[me.loops[li].vertex_index]
            cn[li] = n_ / max(1e-12, np.linalg.norm(n_))
    me.normals_split_custom_set(cn.tolist())
    me["caja_rehecha"] = 1
    me.update()
    return {"quitadas": list(quitar), "vertices_nuevos": nv - n_viejo}


def subdividir_mochila(niveles=1):
    """Las piezas de la mochila (las que van 100 % con su hueso: cuerpo, marco y franja
    de luz) eran de pocas caras y sus orillas y el cruce entre franja y marco salían en
    escalones (Oscar). Se subdividen con superficie de subdivisión y regresan a la
    malla. Cambia la topología: se hace una vez (me["mochila_subdividida"])."""
    o = bpy.data.objects[MALLA]
    me = o.data
    if me.get("mochila_subdividida"):
        return "ya estaba"
    wm = _grupo_a_arreglo(o, "mochila")
    et = _etiquetas_islas(me)
    piezas = [k for k in np.unique(et[wm > 0.99]) if (wm[et == k] > 0.99).all()]
    sel = np.isin(et, piezas)
    vl = bpy.context.view_layer
    if bpy.context.mode != "OBJECT":
        bpy.ops.object.mode_set(mode="OBJECT")
    for ob in bpy.data.objects:
        ob.select_set(False)
    o.select_set(True)
    vl.objects.active = o
    me.vertices.foreach_set("select", sel)
    me.edges.foreach_set("select", [bool(sel[e.vertices[0]] and sel[e.vertices[1]]) for e in me.edges])
    me.polygons.foreach_set("select", [bool(all(sel[v] for v in p.vertices)) for p in me.polygons])
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.separate(type="SELECTED")
    bpy.ops.object.mode_set(mode="OBJECT")
    nueva = [ob for ob in bpy.context.selected_objects if ob != o][0]
    mod = nueva.modifiers.new("Subdivision", "SUBSURF")
    mod.levels = mod.render_levels = niveles
    mod.uv_smooth = "PRESERVE_BOUNDARIES"
    for md in list(nueva.modifiers):
        if md.type == "ARMATURE":
            nueva.modifiers.remove(md)
    for ob in bpy.data.objects:
        ob.select_set(False)
    nueva.select_set(True)
    vl.objects.active = nueva
    bpy.ops.object.modifier_apply(modifier=mod.name)
    # la forma original de lo subdividido es la que quedó
    n2 = len(nueva.data.vertices)
    co = np.empty(n2 * 3)
    nueva.data.vertices.foreach_get("co", co)
    at = nueva.data.attributes.get(ATTR_TIRANTE)
    if at is not None:
        at.data.foreach_set("vector", co)
    o.select_set(True)
    vl.objects.active = o
    bpy.ops.object.join()
    me = o.data
    me["mochila_subdividida"] = 1
    return {"piezas": len(piezas), "vertices": int(sel.sum()), "ahora": n2}


# ---------------------------------------------------------------- limpiar

def limpiar(arm):
    if arm.animation_data:
        for d in list(arm.animation_data.drivers):
            if d.data_path.startswith("pose.bones") and ".constraints[" in d.data_path:
                arm.animation_data.drivers.remove(d)
    for pb in arm.pose.bones:
        for c in list(pb.constraints):
            pb.constraints.remove(c)
        pb.custom_shape = None
    restaurar_pesos_boca()
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode="EDIT")
    eb = arm.data.edit_bones
    eb["raiz"].parent = None
    for b in list(eb):
        if b.name.startswith(("ctl_", "mch_", "tirante_", "hombro_mitad_", "brazo_base_", "brazo_giro")) or b.name in LABIOS:
            eb.remove(b)
    bpy.ops.object.mode_set(mode="OBJECT")
    for c in list(arm.data.collections_all):
        arm.data.collections.remove(c)


# ---------------------------------------------------------------- huesos

def _nuevo(eb, nombre, cabeza, cola, padre=None, roll_hacia=None, copia=None, deforma=False):
    b = eb.new(nombre)
    if copia is not None:
        s = eb[copia]
        b.head, b.tail, b.roll = s.head.copy(), s.tail.copy(), s.roll
        if cabeza is not None:
            d = b.tail - b.head
            b.head = Vector(cabeza)
            b.tail = b.head + d
    else:
        b.head, b.tail = Vector(cabeza), Vector(cola)
        if roll_hacia is not None:
            b.align_roll(Vector(roll_hacia))
    b.parent = eb[padre] if padre else None
    b.use_deform = deforma
    b.use_connect = False
    return b


def _ojo_caja(lado):
    """Caja del ojo (malla Alien_ojos) de un lado."""
    o = bpy.data.objects.get("Alien_ojos")
    P = np.array([tuple(o.matrix_world @ v.co) for v in o.data.vertices])
    P = P[P[:, 0] > 0] if lado == "L" else P[P[:, 0] < 0]
    return P.min(0), P.max(0)


def huesos(arm):
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode="EDIT")
    eb = arm.data.edit_bones
    _nuevo(eb, "ctl_raiz", (0, 0, 0), (0, -0.35, 0), roll_hacia=(0, 0, 1))
    eb["raiz"].parent = eb["ctl_raiz"]
    eb["raiz"].use_deform = True          # sin pesos; así sale en el GLB (se exportan solo los que deforman)
    _nuevo(eb, "ctl_ajustes", (0, 0.05, 1.72), (0, 0.05, 1.80), "ctl_raiz", roll_hacia=(0, -1, 0))
    for L in LADOS:
        x = _sx(L, 0.0815)
        _nuevo(eb, f"ctl_pie_{L}", (x, 0.055, 0.0), (x, -0.20, 0.0), "ctl_raiz", roll_hacia=(0, 0, 1))
        _nuevo(eb, f"ctl_bola_{L}", (x, -0.10, 0.035), (x, -0.10, 0.11), f"ctl_pie_{L}", roll_hacia=(0, -1, 0))
        _nuevo(eb, f"mch_tobillo_{L}", None, None, f"ctl_bola_{L}", copia=f"foot_{L}")
        _nuevo(eb, f"ctl_dedos_{L}", None, None, f"ctl_pie_{L}", copia=f"toes_{L}")
        _nuevo(eb, f"ctl_rodilla_{L}", (x, -0.45, 0.42), (x, -0.50, 0.42), "ctl_raiz", roll_hacia=(0, 0, 1))
        _nuevo(eb, f"ctl_mano_ik_{L}", None, None, "ctl_raiz", copia=f"hand_{L}")
        # cadena IK aparte: el IK de Blender pisa lo que venga después en su propia
        # cadena, así que los huesos del brazo copian esta y luego el antebrazo gira
        _nuevo(eb, f"mch_brazo_ik_{L}", None, None, f"shoulder_{L}", copia=f"upper_arm_{L}")
        b = _nuevo(eb, f"mch_antebrazo_ik_{L}", None, None, f"mch_brazo_ik_{L}", copia=f"lower_arm_{L}")
        b.use_connect = True
        h = eb[f"hand_{L}"].head
        g = h + eb[f"lower_arm_{L}"].z_axis * 0.12
        _nuevo(eb, f"mch_giro_{L}", g, g + Vector((0, 0, 0.03)), f"ctl_mano_ik_{L}", roll_hacia=(0, -1, 0))
        codo = eb[f"lower_arm_{L}"].head
        _nuevo(eb, f"ctl_codo_{L}", (codo.x, 0.42, codo.z), (codo.x, 0.47, codo.z), "ctl_raiz", roll_hacia=(0, 0, 1))
        # hombro y axila: un hueso en la articulación que gira la mitad que el brazo
        b = _nuevo(eb, f"hombro_mitad_{L}", None, None, f"shoulder_{L}", copia=f"upper_arm_{L}", deforma=True)
        b.tail = b.head + (b.tail - b.head) * 0.4
        # la base del brazo: se inclina con él pero no gira sobre su eje; el giro del brazo
        # se reparte por la manga hasta el codo (ver pesos_hombros)
        _nuevo(eb, f"brazo_base_{L}", None, None, f"shoulder_{L}", copia=f"upper_arm_{L}", deforma=True)
        for k in (1, 2):              # tramos intermedios: un tercio y dos tercios del giro
            _nuevo(eb, f"brazo_giro{k}_{L}", None, None, f"brazo_base_{L}", copia=f"upper_arm_{L}", deforma=True)
        mano = eb[f"hand_{L}"]
        c = mano.head + mano.y_axis * 0.085 - mano.z_axis * 0.075
        b = _nuevo(eb, f"ctl_puno_{L}", c, c + mano.y_axis * 0.05, f"hand_{L}")
        b.align_roll(mano.z_axis)
        # párpados: un control arriba y otro abajo de cada ojo, al frente
        mn, mx = _ojo_caja(L)
        cx = (mn[0] + mx[0]) / 2
        _nuevo(eb, f"ctl_parpado_sup_{L}", (cx, mn[1] - 0.04, mx[2] + 0.015), (cx, mn[1] - 0.07, mx[2] + 0.015), "head",
               roll_hacia=(0, 0, 1))
        _nuevo(eb, f"ctl_parpado_inf_{L}", (cx, mn[1] - 0.04, mn[2] - 0.015), (cx, mn[1] - 0.07, mn[2] - 0.015), "head",
               roll_hacia=(0, 0, 1))
    # boca
    adelante = Vector((0, -0.015, 0))
    for nombre, p, padre in (("labio_sup", LABIO_SUP[0], "head"), ("labio_inf", LABIO_INF[0], "quijada")):
        _nuevo(eb, nombre, p, Vector(p) + adelante, padre, roll_hacia=(0, 0, 1), deforma=True)
    for L in LADOS:
        # los lados de los labios cuelgan de un ayudante que sigue parte de la comisura
        for nombre, p, padre in ((f"labio_sup_{L}", LABIO_SUP[1], "head"), (f"labio_inf_{L}", LABIO_INF[1], "quijada")):
            q = _espejo(p, L)
            _nuevo(eb, "mch_" + nombre, q, q + adelante, padre, roll_hacia=(0, 0, 1))
            _nuevo(eb, nombre, q, q + adelante, "mch_" + nombre, roll_hacia=(0, 0, 1), deforma=True)
        _nuevo(eb, f"mch_comisura_{L}", None, None, "head", copia="quijada")
        q = _espejo(COMISURA, L)
        _nuevo(eb, f"comisura_{L}", q, q + adelante, f"mch_comisura_{L}", roll_hacia=(0, 0, 1), deforma=True)
    bpy.ops.object.mode_set(mode="POSE")


# ---------------------------------------------------------------- restricciones

def _driver(arm, con, expr, props):
    fc = con.driver_add("influence")
    d = fc.driver
    d.type = "SCRIPTED"
    for v in list(d.variables):
        d.variables.remove(v)
    for nombre, prop in props.items():
        v = d.variables.new()
        v.name = nombre
        v.type = "SINGLE_PROP"
        v.targets[0].id_type = "OBJECT"
        v.targets[0].id = arm
        v.targets[0].data_path = f'pose.bones["ctl_ajustes"]["{prop}"]'
    d.expression = expr
    for m in list(fc.modifiers):
        fc.modifiers.remove(m)


def _transforma(arm, hueso, control, nombre, de, rango_de, a, rangos_a):
    """Transformation: el rango `rango_de` (eje, min, max) del control (local) da en el
    hueso (local) los giros `rangos_a` {eje: (min, max)} en grados; se suma a su pose."""
    pb = arm.pose.bones[hueso]
    c = pb.constraints.new("TRANSFORM")
    c.name = nombre
    c.target, c.subtarget = arm, control
    c.owner_space = c.target_space = "LOCAL"
    c.use_motion_extrapolate = False
    c.map_from = de
    eje, mn, mx = rango_de
    if de == "ROTATION":
        setattr(c, f"from_min_{eje.lower()}_rot", math.radians(mn))
        setattr(c, f"from_max_{eje.lower()}_rot", math.radians(mx))
    else:
        setattr(c, f"from_min_{eje.lower()}", mn)
        setattr(c, f"from_max_{eje.lower()}", mx)
    c.map_to = a
    for e in "XYZ":
        setattr(c, f"map_to_{e.lower()}_from", eje)
        r = rangos_a.get(e, (0.0, 0.0))
        setattr(c, f"to_min_{e.lower()}_rot", math.radians(r[0]))
        setattr(c, f"to_max_{e.lower()}_rot", math.radians(r[1]))
    c.mix_mode_rot = "AFTER"
    return c


def restricciones(arm):
    P = arm.pose.bones
    aj = P["ctl_ajustes"]
    for k, v in (("rig", 1.0), ("ik_pierna_L", 1.0), ("ik_pierna_R", 1.0), ("ik_brazo_L", 0.0), ("ik_brazo_R", 0.0)):
        aj[k] = v
        aj.id_properties_ui(k).update(min=0.0, max=1.0, soft_min=0.0, soft_max=1.0, default=v)
    for L in LADOS:
        ik = P[f"lower_leg_{L}"].constraints.new("IK")
        ik.name = "IK pierna"
        ik.target, ik.subtarget = arm, f"mch_tobillo_{L}"
        ik.pole_target, ik.pole_subtarget = arm, f"ctl_rodilla_{L}"
        ik.chain_count = 2
        ik.use_stretch = False
        _driver(arm, ik, "rig*ik", {"rig": "rig", "ik": f"ik_pierna_{L}"})
        for hueso, fuente in ((f"foot_{L}", f"mch_tobillo_{L}"), (f"toes_{L}", f"ctl_dedos_{L}")):
            c = P[hueso].constraints.new("COPY_ROTATION")
            c.name = "Sigue al control"
            c.target, c.subtarget = arm, fuente
            c.target_space = c.owner_space = "WORLD"
            _driver(arm, c, "rig*ik", {"rig": "rig", "ik": f"ik_pierna_{L}"})
        ik = P[f"mch_antebrazo_ik_{L}"].constraints.new("IK")
        ik.name = "IK brazo"
        ik.target, ik.subtarget = arm, f"ctl_mano_ik_{L}"
        ik.pole_target, ik.pole_subtarget = arm, f"ctl_codo_{L}"
        ik.chain_count = 2
        ik.use_stretch = False
        for hueso, fuente in ((f"upper_arm_{L}", f"mch_brazo_ik_{L}"), (f"lower_arm_{L}", f"mch_antebrazo_ik_{L}")):
            c = P[hueso].constraints.new("COPY_ROTATION")
            c.name = "Sigue al IK"
            c.target, c.subtarget = arm, fuente
            c.target_space = c.owner_space = "WORLD"
            _driver(arm, c, "rig*ik", {"rig": "rig", "ik": f"ik_brazo_{L}"})
        lt = P[f"lower_arm_{L}"].constraints.new("LOCKED_TRACK")
        lt.name = "Giro del guantelete"
        lt.target, lt.subtarget = arm, f"mch_giro_{L}"
        lt.track_axis, lt.lock_axis = "TRACK_Z", "LOCK_Y"
        _driver(arm, lt, "rig*ik", {"rig": "rig", "ik": f"ik_brazo_{L}"})
        c = P[f"hand_{L}"].constraints.new("COPY_ROTATION")
        c.name = "Sigue al control"
        c.target, c.subtarget = arm, f"ctl_mano_ik_{L}"
        c.target_space = c.owner_space = "WORLD"
        _driver(arm, c, "rig*ik", {"rig": "rig", "ik": f"ik_brazo_{L}"})
        for n in (f"upper_leg_{L}", f"lower_leg_{L}"):
            P[n].ik_stretch = 0.0
        P[f"mch_antebrazo_ik_{L}"].lock_ik_y = True
        P[f"mch_antebrazo_ik_{L}"].lock_ik_z = True
        P[f"lower_leg_{L}"].lock_ik_y = True
        P[f"lower_leg_{L}"].lock_ik_z = True
        # puño, estirar y abanico
        for d in DEDOS:
            for k in range(3):
                h = f"{d}_0{k + 1}_{L}"
                _transforma(arm, h, f"ctl_puno_{L}", "Puño", "ROTATION", ("X", 0, 90), "ROTATION",
                            {"X": (0.0, PUNO[d][k])})
                _transforma(arm, h, f"ctl_puno_{L}", "Estira", "ROTATION", ("X", -45, 0), "ROTATION",
                            {"X": (ESTIRADA[d][k], 0.0)})
            a = ABANICO[d]
            if a:
                _transforma(arm, f"{d}_01_{L}", f"ctl_puno_{L}", "Abanico", "ROTATION", ("Z", -30, 30), "ROTATION",
                            {"Z": (-a, a)})
        # párpados
        cara = arm.get("cara")
        cara = cara.to_dict() if hasattr(cara, "to_dict") else json.loads(cara) if isinstance(cara, str) else cara
        for cual, rango in (("sup", (-PARPADO_CARRERA, 0.0)), ("inf", (0.0, PARPADO_CARRERA))):
            for k in range(3):
                cierre = cara["parpados"][L][cual][k]
                rx = (cierre, 0.0) if cual == "sup" else (0.0, cierre)
                _transforma(arm, f"parpado_{cual}_{L}_{k}", f"ctl_parpado_{cual}_{L}", "Cierra", "LOCATION",
                            ("Z", *rango), "ROTATION", {"X": rx})
        c = P[f"mch_comisura_{L}"].constraints.new("COPY_TRANSFORMS")
        c.name = "Sigue a la quijada"
        c.target, c.subtarget = arm, "quijada"
        c.target_space = c.owner_space = "LOCAL"
        c.influence = QUIJADA_SIGUE
        c = P[f"brazo_base_{L}"].constraints.new("DAMPED_TRACK")
        c.name = "Apunta como el brazo (sin girar)"
        c.target, c.subtarget = arm, f"upper_arm_{L}"
        c.head_tail = 1.0
        for k in (1, 2):
            c = P[f"brazo_giro{k}_{L}"].constraints.new("COPY_ROTATION")
            c.name = f"{k}/3 del giro"
            c.target, c.subtarget = arm, f"upper_arm_{L}"
            c.target_space = c.owner_space = "WORLD"
            c.influence = k / 3
        c = P[f"hombro_mitad_{L}"].constraints.new("COPY_ROTATION")
        c.name = "Mitad del brazo"
        c.target, c.subtarget = arm, f"brazo_base_{L}"
        c.target_space = c.owner_space = "LOCAL"
        c.influence = 0.5
        for cual in ("sup", "inf"):
            c = P[f"mch_labio_{cual}_{L}"].constraints.new("COPY_LOCATION")
            c.name = "Sigue a la comisura"
            c.target, c.subtarget = arm, f"comisura_{L}"
            c.target_space = c.owner_space = "LOCAL"
            c.influence = LADO_SIGUE
        lim = P[f"ctl_parpado_sup_{L}"].constraints.new("LIMIT_LOCATION")
        lim.use_min_z = lim.use_max_z = True
        lim.min_z, lim.max_z = -PARPADO_CARRERA, 0.004
        lim.owner_space = "LOCAL"
        lim.use_transform_limit = True
        lim = P[f"ctl_parpado_inf_{L}"].constraints.new("LIMIT_LOCATION")
        lim.use_min_z = lim.use_max_z = True
        lim.min_z, lim.max_z = -0.004, PARPADO_CARRERA
        lim.owner_space = "LOCAL"
        lim.use_transform_limit = True


def _error_reposo(arm, nombres):
    bpy.context.view_layer.update()
    e = 0.0
    for n in nombres:
        pb = arm.pose.bones[n]
        R = pb.matrix.to_3x3().normalized()
        R0 = pb.bone.matrix_local.to_3x3().normalized()
        e += (R.to_quaternion().rotation_difference(R0.to_quaternion())).angle
    return e


def poner_reposo(arm):
    for pb in arm.pose.bones:
        pb.location = (0, 0, 0)
        pb.rotation_quaternion = (1, 0, 0, 0)
        pb.rotation_euler = (0, 0, 0)
        pb.scale = (1, 1, 1)


def angulos_polo(arm):
    """Busca el pole_angle de cada IK para que el reposo no se mueva."""
    P = arm.pose.bones
    ad = arm.animation_data
    accion = ad.action if ad else None
    if ad:
        ad.action = None
    poner_reposo(arm)
    out = {}
    for L in LADOS:
        for cad, nombre in ((("upper_leg_", "lower_leg_"), "IK pierna"), (("mch_brazo_ik_", "mch_antebrazo_ik_"), "IK brazo")):
            con = P[f"{cad[1]}{L}"].constraints[nombre]
            hs = [f"{cad[0]}{L}", f"{cad[1]}{L}"]
            mejor = (1e9, 0.0)
            for g in range(-180, 181, 5):
                con.pole_angle = math.radians(g)
                e = _error_reposo(arm, hs)
                if e < mejor[0]:
                    mejor = (e, g)
            paso = 2.5
            g0 = mejor[1]
            while paso > 0.005:
                for g in (g0 - paso, g0 + paso):
                    con.pole_angle = math.radians(g)
                    e = _error_reposo(arm, hs)
                    if e < mejor[0]:
                        mejor = (e, g)
                g0 = mejor[1]
                paso /= 2
            con.pole_angle = math.radians(mejor[1])
            out[f"{nombre} {L}"] = (round(mejor[1], 3), round(math.degrees(mejor[0]), 4))
    if ad:
        ad.action = accion
    bpy.context.view_layer.update()
    return out


# ---------------------------------------------------------------- vista

def _grupo_de(n):
    if n.startswith(("mch_", "tirante_", "hombro_mitad_", "brazo_base_", "brazo_giro")) or n == "raiz":
        return "MCH"
    if n.startswith("parpado_"):
        return "Párpados (huesos)"
    if n.startswith(("ctl_mano_ik_", "ctl_codo_")):
        return "Brazos IK"
    if n.startswith(("ctl_parpado_", "ojo_", "quijada", "lengua_")) or n in LABIOS:
        return "Cara"
    if n.startswith("ctl_puno_") or n.startswith(DEDOS):
        return "Dedos"
    if n.startswith("ctl_") or n in ("hips", "spine", "chest", "neck", "head", "mochila") or n.startswith("shoulder_"):
        return "Controles"
    if n.startswith(("upper_arm_", "lower_arm_", "hand_")):
        return "Brazos FK"
    return "Piernas (deforman)"


def _color(c, lado):
    c.palette = "CUSTOM"
    n, s, a = COLORES[lado]
    c.custom.normal, c.custom.select, c.custom.active = n, s, a


def vista(arm, W):
    A = arm.data
    for nombre, visible in COLECCIONES.items():
        A.collections.new(nombre).is_visible = visible
    for b in A.bones:
        A.collections[_grupo_de(b.name)].assign(b)
        _color(b.color, _lado(b.name))
        _color(arm.pose.bones[b.name].color, _lado(b.name))

    def forma(n, w, escala, mover=(0, 0, 0), girar=(0, 0, 0), grueso=3.0):
        pb = arm.pose.bones[n]
        pb.custom_shape = W[w]
        pb.use_custom_shape_bone_size = False
        pb.custom_shape_scale_xyz = escala if isinstance(escala, (tuple, list)) else (escala,) * 3
        pb.custom_shape_translation = mover
        pb.custom_shape_rotation_euler = [math.radians(a) for a in girar]
        pb.custom_shape_wire_width = grueso

    forma("ctl_raiz", "raiz", 0.38, grueso=4.0)
    forma("ctl_ajustes", "engrane", 0.05)
    forma("hips", "circulo", (0.22, 0.22, 0.2), mover=(0, 0.06, 0), grueso=4.0)
    forma("spine", "circulo", (0.18, 0.18, 0.16), mover=(0, 0.03, 0))
    forma("chest", "circulo", (0.21, 0.21, 0.16), mover=(0, 0.13, 0))
    forma("neck", "circulo", (0.1, 0.1, 0.1), mover=(0, 0.01, 0))
    forma("head", "circulo", (0.32, 0.32, 0.29), mover=(0, 0.2, 0), grueso=3.5)
    forma("mochila", "cubo", (0.09, 0.08, 0.05), mover=(0, 0.075, 0.05))
    forma("quijada", "circulo", (0.055, 0.04, 0.04), mover=(0, 0.13, 0))
    forma("lengua_1", "circulo", 0.022, mover=(0, 0.02, 0), grueso=2.0)
    forma("lengua_2", "circulo", 0.018, mover=(0, 0.02, 0), grueso=2.0)
    for n in LABIOS:
        forma(n, "diamante", 0.011, grueso=3.0)
    for L in LADOS:
        forma(f"ojo_{L}", "circulo", (0.12, 1, 0.08), mover=(0, 0.075, 0))
        forma(f"ctl_parpado_sup_{L}", "barra", (0.045, 1, 0.022))
        forma(f"ctl_parpado_inf_{L}", "barra", (0.045, 1, 0.022))
        forma(f"shoulder_{L}", "circulo", 0.05, mover=(0, 0.1, 0))
        forma(f"upper_arm_{L}", "circulo", 0.068, mover=(0, 0.12, 0))
        forma(f"lower_arm_{L}", "circulo", 0.078, mover=(0, 0.09, 0))
        forma(f"hand_{L}", "circulo", 0.088, mover=(0, 0.05, 0))
        forma(f"ctl_mano_ik_{L}", "cubo", 0.065, mover=(0, 0.05, 0), grueso=3.5)
        forma(f"ctl_codo_{L}", "diamante", 0.035)
        forma(f"ctl_rodilla_{L}", "diamante", 0.035)
        forma(f"ctl_pie_{L}", "pie", 1.08, grueso=4.0)
        forma(f"ctl_bola_{L}", "circulo_yz", 0.06)
        forma(f"ctl_dedos_{L}", "circulo", (0.075, 0.075, 0.055), mover=(0, 0.04, 0))
        forma(f"ctl_puno_{L}", "circulo_yz", 0.035, grueso=3.5)
        for d in DEDOS:
            for k in (1, 2, 3):
                forma(f"{d}_0{k}_{L}", "circulo", 0.017, mover=(0, 0.012, 0), grueso=2.0)
    for pb in arm.pose.bones:
        if pb.name.startswith(("ctl_pie_", "ctl_bola_", "ctl_dedos_", "ctl_raiz", "ctl_ajustes", "ctl_puno_",
                               "ctl_parpado_")):
            pb.rotation_mode = "XYZ"
    for n in [f"ctl_{k}_{L}" for k in ("rodilla", "codo", "parpado_sup", "parpado_inf") for L in LADOS] + ["ctl_ajustes"]:
        pb = arm.pose.bones[n]
        pb.lock_rotation = (True, True, True)
        pb.lock_rotation_w = True
        pb.lock_scale = (True, True, True)
    arm.pose.bones["ctl_ajustes"].lock_location = (True, True, True)
    for L in LADOS:
        for cual in ("sup", "inf"):
            arm.pose.bones[f"ctl_parpado_{cual}_{L}"].lock_location = (True, True, False)
        arm.pose.bones[f"ctl_puno_{L}"].lock_location = (True, True, True)
        arm.pose.bones[f"ctl_puno_{L}"].lock_rotation = (False, True, False)
        arm.pose.bones[f"ojo_{L}"].lock_rotation = (True, True, True)
        arm.pose.bones[f"ojo_{L}"].lock_rotation_w = True
    A.display_type = "OCTAHEDRAL"
    arm.show_in_front = True


def armar():
    arm = bpy.data.objects[ARM]
    if bpy.context.mode != "OBJECT":
        bpy.ops.object.mode_set(mode="OBJECT")
    limpiar(arm)
    W = widgets()
    huesos(arm)
    bpy.ops.object.mode_set(mode="OBJECT")
    pesos = pesos_boca()
    pesos["hombros"] = pesos_hombros()      # antes que los tirantes: restaura grupos que ellos reescriben
    pesos["tirantes"] = pesos_tirantes()
    malla = bpy.data.objects[MALLA]
    for g in [g for g in malla.vertex_groups if g.name.startswith(("tirante_", "mch_"))]:
        malla.vertex_groups.remove(g)
    pesos["cuello"] = ajustar_cuello()
    pesos["influencias"] = limitar_influencias()
    bpy.ops.object.mode_set(mode="POSE")
    restricciones(arm)
    vista(arm, W)
    polos = angulos_polo(arm)
    bpy.ops.object.mode_set(mode="OBJECT")
    return {"polos": polos, "pesos_boca": pesos}


if __name__ == "__main__" and "--" in sys.argv:
    cmd = sys.argv[sys.argv.index("--") + 1:]
    if cmd and cmd[0] == "armar":
        print("RIG", armar())
