"""
Arma la mochila de Argus para Skulley (prop "Mochila") en Character/SkulleyRad.blend.

Pedido de Oscar (2026-11-29): un prop para que Skulley entienda al Unemployed Alien; "el dispositivo es la
mochila que tiene Argus, pero que la pueda usar Skulley". Es el disco con pantalla de la espalda de Argus
(sus piezas sueltas en Argus_malla más Argus_pantalla, de Character/Argus.blend), a la medida de Skulley, con
dos tirantes nuevos.

En Blender (o en segundo plano):
    blender -b Character/SkulleyRad.blend --python-expr "ns={}; exec(open(r'<esta ruta>', encoding='utf-8').read(), ns); print(ns['todo']())"
Reemplaza el objeto Mochila (colección Collection, hijo del hueso spine_03.x sin piel, como la guitarra: el
sitio lo pega al pecho con ponerEnCabeza). No guarda el .blend: eso lo hace guardar().

Todo en las coordenadas del armature (cm, z arriba, -y al frente, +x = el lado izquierdo de Skulley), en
la pose de reposo (la A: los brazos abiertos), que es donde vive un prop rígido.

Forma:
- El disco: las piezas de Argus tal cual, escaladas a DIAMETRO y con su plato de enfrente a HOLGURA_ESPALDA
  de lo más atrás de la espalda (la columna y los omóplatos) en lo que tapa. Materiales por pieza según el
  color de la textura de Argus (cuerpo oscuro y aro gris); la pantalla lleva UV de 0 a 1 para el shader del
  sitio (la carita y sus caras).
- Los tirantes, como los de una mochila: del borde de arriba del disco por encima del hombro, bajan por el
  frente de las costillas y regresan por debajo de la axila al borde de abajo. Van tensos: el camino se
  empuja hacia afuera del casco convexo del tórax (una correa tensa no se mete entre las costillas) a
  HOLGURA_TIRANTE, y donde va por el aire (junto al disco) se queda en su curva.
"""
import bpy, bmesh, math, os
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree

ARM = bpy.data.objects["root"]
NOMBRE = "Mochila"
HUESO = "spine_03.x"
_REPOS = [r"D:\Work\mroscar\Website\new\SkulleyRadPortfolio"]
REPO = next((r for r in _REPOS if os.path.isdir(r)), os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(bpy.data.filepath)))))
ARGUS = os.path.join(REPO, "Character", "Argus.blend")

DIAMETRO = 36.0       # Oscar, 2026-11-29: "más grande" (era de 28)
RADIO_ANCLAS = 10.9   # dónde se pegan los tirantes en la cara del disco: fijo, así crecer el disco no los mueve
Z_CENTRO = 101.0
HOLGURA_ESPALDA = 0.8
TIRANTE_ANCHO = 3.2
TIRANTE_GRUESO = 0.8
HOLGURA_TIRANTE = 0.35
MUESTRAS = 90          # por tirante
CASCO_TOPE = 118.5     # el cuello (arriba de la línea de los hombros) no entra al casco de los tirantes
SUAVIZA = 3            # pasadas de suavizado del camino (con su empujón hacia afuera en cada una)

CUERPO, ARO, PANTALLA, TIRANTE = range(4)
# lo último que se armó (para medir con volúmenes exactos: tirantes como cajas por tramo y el disco como cilindro)
ULTIMO = {}
MATERIALES = (
    ("Mochila_Cuerpo", (0.035, 0.035, 0.04), 0.55),
    ("Mochila_Aro", (0.22, 0.22, 0.24), 0.45),
    ("Mochila_Pantalla", (0.0, 0.0, 0.0), 0.3),
    ("Mochila_Tirante", (0.03, 0.03, 0.035), 0.8),
)


# ---------------------------------------------------------------- utilidades
def malla_arm(o, dg):
    """Los vértices evaluados de `o` en el espacio del armature."""
    inv = ARM.matrix_world.inverted()
    e = o.evaluated_get(dg)
    m = e.to_mesh()
    pts = [inv @ (o.matrix_world @ v.co) for v in m.vertices]
    e.to_mesh_clear()
    return pts


def casco(puntos):
    """BVH del casco convexo de unos puntos (y la malla, para medir)."""
    bm = bmesh.new()
    for p in puntos:
        bm.verts.new(p)
    bm.verts.ensure_lookup_table()
    r = bmesh.ops.convex_hull(bm, input=bm.verts[:])
    sobran = [v for v in r.get("geom_interior", []) if isinstance(v, bmesh.types.BMVert)]
    if sobran:
        bmesh.ops.delete(bm, geom=sobran, context="VERTS")
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    return BVHTree.FromBMesh(bm), bm


def catmull(pts, n):
    """Curva por los puntos (Catmull-Rom centrípeta no hace falta: los puntos van parejos), `n` muestras."""
    out = []
    P = [pts[0]] + pts + [pts[-1]]
    tramos = len(pts) - 1
    for i in range(n):
        u = i / (n - 1) * tramos
        k = min(int(u), tramos - 1)
        t = u - k
        p0, p1, p2, p3 = P[k], P[k + 1], P[k + 2], P[k + 3]
        t2, t3 = t * t, t * t * t
        out.append(0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3))
    return out


# ---------------------------------------------------------------- el disco de Argus
def traer_argus():
    """Copia Argus_malla y Argus_pantalla de Argus.blend (se borran al terminar)."""
    with bpy.data.libraries.load(ARGUS, link=False) as (src, dst):
        dst.objects = [n for n in src.objects if n in ("Argus_malla", "Argus_pantalla")]
    return {o.name.split(".")[0]: o for o in dst.objects}


def islas_disco(o):
    """Las piezas sueltas de la malla de Argus que forman el disco de su espalda (en su espacio)."""
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bm.verts.ensure_lookup_table()
    visto, islas = set(), []
    for v in bm.verts:
        if v.index in visto:
            continue
        pila, grupo = [v], []
        visto.add(v.index)
        while pila:
            a = pila.pop()
            grupo.append(a.index)
            for e in a.link_edges:
                b = e.other_vert(a)
                if b.index not in visto:
                    visto.add(b.index)
                    pila.append(b)
        cos = [bm.verts[i].co for i in grupo]
        if min(c.y for c in cos) > 0.28 and max(abs(c.x) for c in cos) < 0.36 and min(c.z for c in cos) > 0.9 and max(c.z for c in cos) < 1.7:
            islas.append(set(grupo))
    bm.free()
    return islas


def color_isla(o, isla):
    """El color promedio de la textura de Argus en las caras de una pieza."""
    img = None
    for m in o.data.materials:
        if m and m.node_tree:
            for n in m.node_tree.nodes:
                if n.type == "BSDF_PRINCIPLED" and n.inputs["Base Color"].links:
                    fuente = n.inputs["Base Color"].links[0].from_node
                    if fuente.type == "TEX_IMAGE" and fuente.image:
                        img = fuente.image
    if not img or not img.size[0]:
        return None
    w, h = img.size
    px = img.pixels[:]
    uv = o.data.uv_layers.active.data
    suma, n = Vector((0, 0, 0)), 0
    for p in o.data.polygons:
        if p.vertices[0] not in isla:
            continue
        for li in p.loop_indices:
            u, v = uv[li].uv
            x = min(w - 1, max(0, int(u % 1.0 * w)))
            y = min(h - 1, max(0, int(v % 1.0 * h)))
            k = (y * w + x) * 4
            suma += Vector(px[k:k + 3])
            n += 1
    return suma / max(n, 1)


def disco(espalda_y):
    """bmesh del disco y la pantalla, ya en el espacio del armature, con material por cara; regresa (bm, info)."""
    objs = traer_argus()
    malla, pantalla = objs["Argus_malla"], objs["Argus_pantalla"]
    islas = islas_disco(malla)
    colores = [color_isla(malla, i) for i in islas]
    todos = set().union(*islas)
    cos = [malla.data.vertices[i].co for i in todos] + [v.co for v in pantalla.data.vertices]
    mn = Vector((min(c.x for c in cos), min(c.y for c in cos), min(c.z for c in cos)))
    mx = Vector((max(c.x for c in cos), max(c.y for c in cos), max(c.z for c in cos)))
    cen = (mn + mx) / 2
    diam = max(mx.x - mn.x, mx.z - mn.z)
    s = DIAMETRO / diam
    y_frente = espalda_y + HOLGURA_ESPALDA

    def a_skulley(c):
        return Vector(((c.x - cen.x) * s, (c.y - mn.y) * s + y_frente, (c.z - cen.z) * s + Z_CENTRO))

    bm = bmesh.new()
    uvl = bm.loops.layers.uv.new("UVMap")
    lum = [((c.x + c.y + c.z) / 3 if c is not None else 0.0) for c in colores]
    corte = (max(lum) + min(lum)) / 2 if lum else 0
    for isla, l in zip(islas, lum):
        mapa = {}
        for i in isla:
            mapa[i] = bm.verts.new(a_skulley(malla.data.vertices[i].co))
        mat = ARO if l > corte else CUERPO
        for p in malla.data.polygons:
            if p.vertices[0] in isla:
                try:
                    f = bm.faces.new([mapa[i] for i in p.vertices])
                    f.material_index = mat
                    f.smooth = True
                except ValueError:
                    pass
    # la pantalla, con UV de 0 a 1 de frente (x de izquierda a derecha vista desde atrás, z de abajo arriba)
    pv = pantalla.data.vertices
    pxs = [v.co.x for v in pv]
    pzs = [v.co.z for v in pv]
    x0, x1, z0, z1 = min(pxs), max(pxs), min(pzs), max(pzs)
    mapa = {v.index: bm.verts.new(a_skulley(v.co)) for v in pv}
    for p in pantalla.data.polygons:
        try:
            f = bm.faces.new([mapa[i] for i in p.vertices])
        except ValueError:
            continue
        f.material_index = PANTALLA
        f.smooth = True
        # que mire hacia atrás (+y): la de Argus llega volteada y el sitio no la dibujaba
        f.normal_update()
        if f.normal.y < 0:
            f.normal_flip()
        for lo in f.loops:
            c = pv[[k for k, b in mapa.items() if b == lo.vert][0]].co
            # vista desde atrás, +x de Argus queda a la izquierda de quien mira: u corre al revés
            lo[uvl].uv = ((x1 - c.x) / (x1 - x0), (c.z - z0) / (z1 - z0))
    info = dict(escala=round(s, 3), y_frente=round(y_frente, 2), islas=len(islas),
                colores=[[round(x, 3) for x in c] if c is not None else None for c in colores], corte=round(corte, 3),
                fondo=round((mx.y - mn.y) * s, 2))
    # fuera lo que se trajo de Argus
    for o in objs.values():
        me = o.data
        bpy.data.objects.remove(o)
        if me and me.users == 0:
            bpy.data.meshes.remove(me)
    return bm, info


# ---------------------------------------------------------------- los tirantes
# Como los de una mochila (Oscar, 2026-11-29: "lo menos torcidos posible"; "no necesita hebillas, hazlo simple"):
# de cada lado un solo tirante del borde de arriba del disco por encima del hombro, baja casi derecho por el frente
# y se abre suave hacia la axila, como un paréntesis, y sigue la misma curva por debajo de ella al borde de abajo.
# Va en marcos de giro mínimo (de doble reflexión) y solo gira lo que pide el cuerpo para ir plano sobre él,
# repartido suave a lo largo (mínimos cuadrados con la segunda diferencia del giro).
SUAVE_GIRO = 4000.0     # peso de la curvatura del giro contra seguir al cuerpo
SUAVE_RITMO = 30.0      # peso del ritmo de giro


def caminos(r_disco, y_frente):
    """Los puntos de control del tirante izquierdo (+x); el derecho es su espejo."""
    a_arriba = math.radians(36)
    a_abajo = math.radians(128)
    rr = min(RADIO_ANCLAS, r_disco * 0.78)
    arriba = Vector((rr * math.sin(a_arriba), y_frente + 0.3, Z_CENTRO + rr * math.cos(a_arriba)))
    abajo = Vector((rr * math.sin(a_abajo), y_frente + 0.3, Z_CENTRO + rr * math.cos(a_abajo)))
    # De frente baja casi derecho y se abre suave hacia la axila (Oscar: en ángulo hacia el centro y luego de lado
    # se veía "nada natural"). Los del cuerpo van un poco adentro del casco: el empujón los deja en su superficie.
    # El regreso bajo la axila va arriba de la cabeza de spine_03 (z 95.9): más abajo, las costillas siguen a
    # spine_02 y al correr se doblaban contra el tirante rígido (medido: 1.6 cm a z 89).
    return [
        arriba,
        Vector((9.5, 14.0, 112.0)),
        Vector((11.2, 5.0, 113.5)),
        Vector((11.6, -6.0, 110.5)),
        Vector((14.6, -11.0, 103.0)),
        Vector((17.4, -4.5, 99.0)),
        Vector((17.8, 4.0, 98.0)),
        Vector((14.0, 11.5, 97.5)),
        abajo,
    ]


def camino_tenso(ctrl, arbol, holgura, fija_primero=True, fija_ultimo=True):
    """Los puntos de control a la superficie del casco, la curva por ellos y, donde la curva se mete, afuera
    a `holgura`. Poco suavizado: suavizar y empujar muchas veces la vuelve cuerda tensa y la desliza al
    costado del tórax (el camino más corto), y una correa la sostienen el hombro y el pecho. Los extremos
    `fija_*` (los del disco) se quedan donde están; los demás también van a la superficie."""

    def empuja(ps):
        # casi sin mover la x: de frente la correa queda en la línea que se dibuja (empujar por la normal del casco
        # la sacaba hacia la clavícula y de frente entraba en diagonal)
        out, nor = [], []
        for p in ps:
            h = arbol.find_nearest(p, 100.0)
            if h[0] is None:
                out.append(p); nor.append(None); continue
            q, n = h[0], h[1].normalized()
            d = (p - q).dot(n)
            if d >= holgura:
                out.append(p); nor.append(n if d < holgura * 6 else None)
                continue
            # sin cambiar la altura: empujar también hacia arriba o abajo ondulaba la correa vista de frente
            # (sobre el hombro, donde la normal ve hacia arriba, sí sube)
            dyz = Vector((n.x * 0.35, n.y, 0.0))
            if dyz.length < 0.3:
                dyz = Vector((0.0, 0.0, 1.0 if n.z > 0 else -1.0))
            dyz.normalize()
            golpe = arbol.ray_cast(p + dyz * 60.0, -dyz, 120.0)
            if golpe[0] is None:
                out.append(q + n * holgura); nor.append(n)
                continue
            ng = golpe[1].normalized()
            out.append(golpe[0] + dyz * (holgura / max(0.35, dyz.dot(ng))))
            nor.append(ng)
        return out, nor

    ctrl_p, _ = empuja(ctrl)
    if fija_primero:
        ctrl_p[0] = ctrl[0]
    if fija_ultimo:
        ctrl_p[-1] = ctrl[-1]
    n = max(12, int(MUESTRAS * sum((ctrl_p[i + 1] - ctrl_p[i]).length for i in range(len(ctrl_p) - 1)) / 100))
    pts, nor = empuja(catmull(ctrl_p, n))
    if fija_primero:
        pts = tensa_desde_disco(pts, arbol, holgura)
    if fija_ultimo:
        pts = tensa_desde_disco(pts[::-1], arbol, holgura)[::-1]
    for _ in range(SUAVIZA):
        lisos = [pts[0]] + [(pts[i - 1] + pts[i] * 2 + pts[i + 1]) / 4 for i in range(1, len(pts) - 1)] + [pts[-1]]
        pts, nor = empuja(lisos)
    if fija_primero:
        pts[0] = ctrl[0]
    if fija_ultimo:
        pts[-1] = ctrl[-1]
    return pts, nor


def tensa_desde_disco(pts, arbol, holgura):
    """Del disco al cuerpo la correa va recta hasta que lo toca, como cuerda tensa: la curva por los puntos
    de control se colgaba entre los dos y, vista desde arriba, ondulaba al subir al hombro. Busca la muestra
    más lejana a la que llega una recta desde el disco sin meterse al casco y reparte ahí las de en medio."""
    p0 = pts[0]

    def libre(a, b):
        for j in range(1, 9):
            q = a.lerp(b, j / 9)
            h = arbol.find_nearest(q, 100.0)
            if h[0] is not None and (q - h[0]).dot(h[1].normalized()) < holgura * 0.98:
                return False
        return True

    hasta = 1
    for k in range(2, len(pts) // 3):
        if libre(p0, pts[k]):
            hasta = k
    if hasta < 2:
        return pts
    largos = [0.0]
    for i in range(1, hasta + 1):
        largos.append(largos[-1] + (pts[i] - pts[i - 1]).length)
    return [p0.lerp(pts[hasta], largos[i] / largos[hasta]) for i in range(hasta)] + pts[hasta:]


def _gira(v, eje, ang):
    return Matrix.Rotation(ang, 3, eje) @ v


def marcos_minimos(pts, nor, cuerpo_cen):
    """Tangente y normal de cada muestra con el menor giro posible: marcos de doble reflexión (sin giro propio)
    y, encima, el giro que pide el cuerpo donde la correa lo toca, suavizado a lo largo."""
    import numpy as np
    n = len(pts)
    tan = [(pts[min(n - 1, i + 1)] - pts[max(0, i - 1)]).normalized() for i in range(n)]

    def deseada(i):
        if nor[i] is not None:
            return nor[i]
        v = pts[i] - Vector((cuerpo_cen.x, cuerpo_cen.y, pts[i].z))
        return v.normalized()

    # marco de doble reflexión (Wang et al. 2008) desde la normal deseada del primero
    r = [(deseada(0) - tan[0] * deseada(0).dot(tan[0])).normalized()]
    for i in range(n - 1):
        v1 = pts[i + 1] - pts[i]
        c1 = v1.dot(v1)
        if c1 < 1e-12:
            r.append(r[-1].copy()); continue
        rL = r[i] - (2 / c1) * v1.dot(r[i]) * v1
        tL = tan[i] - (2 / c1) * v1.dot(tan[i]) * v1
        v2 = tan[i + 1] - tL
        c2 = v2.dot(v2)
        r.append((rL - (2 / c2) * v2.dot(rL) * v2).normalized() if c2 > 1e-12 else rL.normalized())
    # el ángulo que pide el cuerpo en cada muestra (solo donde lo toca), sin saltos de vuelta completa
    theta = np.zeros(n)
    peso = np.zeros(n)
    previo = 0.0
    for i in range(n):
        d = deseada(i)
        d = d - tan[i] * d.dot(tan[i])
        if d.length < 1e-6:
            continue
        d.normalize()
        a = math.atan2(r[i].cross(d).dot(tan[i]), r[i].dot(d))
        while a - previo > math.pi:
            a -= 2 * math.pi
        while a - previo < -math.pi:
            a += 2 * math.pi
        previo = a
        theta[i] = a
        peso[i] = 1.0 if nor[i] is not None else 0.04
    A = np.diag(peso)
    D1 = np.diff(np.eye(n), 1, axis=0)
    D2 = np.diff(np.eye(n), 2, axis=0)
    A = A + SUAVE_RITMO * D1.T @ D1 + SUAVE_GIRO * D2.T @ D2
    phi = np.linalg.solve(A + np.eye(n) * 1e-9, peso * theta)
    normales = [_gira(r[i], tan[i], float(phi[i])).normalized() for i in range(n)]
    return tan, normales


def banda(bm, pts, nor, ancho, grueso, mat, cuerpo_cen, arbol=None, holgura=0.12):
    """Una correa (sección rectangular) por `pts`, con su cara ancha sobre el cuerpo y el menor giro posible.
    Si una orilla de abajo se mete al casco (`arbol`), la muestra sale lo que haga falta."""
    n = len(pts)
    tan, normales = marcos_minimos(pts, nor, cuerpo_cen)
    pts = [p.copy() for p in pts]
    if arbol is not None:
        sale = [0.0] * n
        for i in range(n):
            b = tan[i].cross(normales[i]).normalized()
            for s in (-1, 1):
                q = pts[i] + b * s * ancho / 2 - normales[i] * grueso / 2
                h = arbol.find_nearest(q, 20.0)
                if h[0] is None:
                    continue
                d = (q - h[0]).dot(h[1])
                if d < holgura:
                    sale[i] = max(sale[i], holgura - d)
        for _ in range(4):
            sale = [sale[0]] + [max(sale[i], (sale[i - 1] + sale[i] + sale[i + 1]) / 3) for i in range(1, n - 1)] + [sale[-1]]
        pts = [pts[i] + normales[i] * sale[i] for i in range(n)]
    anillos = []
    marcos = []
    for i in range(n):
        t = tan[i]
        nn = (normales[i] - t * normales[i].dot(t)).normalized()
        b = t.cross(nn).normalized()
        c = pts[i]
        marcos.append((c.copy(), t.copy(), b.copy(), nn.copy()))
        anillos.append([bm.verts.new(c + b * s * ancho / 2 + nn * k * grueso / 2) for s, k in ((-1, -1), (1, -1), (1, 1), (-1, 1))])
    for i in range(n - 1):
        for j in range(4):
            f = bm.faces.new([anillos[i][j], anillos[i][(j + 1) % 4], anillos[i + 1][(j + 1) % 4], anillos[i + 1][j]])
            f.material_index = mat
            f.smooth = True
    for anillo in (anillos[0], anillos[-1][::-1]):
        f = bm.faces.new(anillo[::-1])
        f.material_index = mat
    return marcos


def tirantes(bm, arbol, info, cen):
    """Los dos tirantes. Regresa (marcos, ancho, grueso) de cada uno, para medir."""
    ctrl = caminos(DIAMETRO / 2, info["y_frente"])
    pts, nor = camino_tenso(ctrl, arbol, HOLGURA_TIRANTE + TIRANTE_GRUESO / 2)
    out = []
    for lado in (1, -1):
        if lado == 1:
            a, na = pts, nor
        else:
            a = [Vector((-p.x, p.y, p.z)) for p in pts][::-1]
            na = [Vector((-v.x, v.y, v.z)) if v is not None else None for v in nor][::-1]
        out.append((banda(bm, a, na, TIRANTE_ANCHO, TIRANTE_GRUESO, TIRANTE, cen, arbol), TIRANTE_ANCHO, TIRANTE_GRUESO))
    return out


# ---------------------------------------------------------------- armar
def materiales(o):
    for nombre, color, rough in MATERIALES:
        m = bpy.data.materials.get(nombre) or bpy.data.materials.new(nombre)
        m.use_nodes = True
        bsdf = m.node_tree.nodes.get("Principled BSDF")
        bsdf.inputs["Base Color"].default_value = (*color, 1)
        bsdf.inputs["Roughness"].default_value = rough
        bsdf.inputs["Metallic"].default_value = 0.0
        m.diffuse_color = (*color, 1)
        m.roughness = rough
        m.metallic = 0.0
        o.data.materials.append(m)


def montar(me):
    """El objeto colgado de spine_03.x (sin piel), con la malla en el espacio del armature."""
    vieja = bpy.data.objects.get(NOMBRE)
    col = bpy.data.collections.get("Collection") or bpy.context.scene.collection
    if vieja:
        col = vieja.users_collection[0]
        viejo_me = vieja.data
        bpy.data.objects.remove(vieja)
        if viejo_me.users == 0:
            bpy.data.meshes.remove(viejo_me)
    o = bpy.data.objects.new(NOMBRE, me)
    col.objects.link(o)
    o.parent = ARM
    o.parent_type = "BONE"
    o.parent_bone = HUESO
    o.matrix_parent_inverse = Matrix.Identity(4)
    bpy.context.view_layer.update()
    pb = ARM.pose.bones[HUESO]
    # en reposo: la matriz del hueso con su cola (el padre BONE cuelga de la cola del hueso)
    padre = ARM.matrix_world @ pb.bone.matrix_local @ Matrix.Translation((0, pb.bone.length, 0))
    o.matrix_basis = padre.inverted() @ ARM.matrix_world
    return o


def cuerpo_reposo():
    pose_antes = ARM.data.pose_position
    ARM.data.pose_position = "REST"
    bpy.context.view_layer.update()
    dg = bpy.context.evaluated_depsgraph_get()
    torax = malla_arm(bpy.data.objects["Egg_Torax"], dg)
    ARM.data.pose_position = pose_antes
    return torax


def armar():
    torax = cuerpo_reposo()
    r = DIAMETRO / 2
    huella = [p for p in torax if abs(p.x) < r and abs(p.z - Z_CENTRO) < r]
    espalda_y = max(p.y for p in huella)
    bm, info = disco(espalda_y)
    # el casco sin el cuello: con sus vértebras subía en rampa hacia él y el tirante pasaba sobre el hombro casi a
    # la altura de la quijada
    arbol, bm_casco = casco([p for p in torax if p.z < CASCO_TOPE or abs(p.x) > 9.0])
    cen = Vector((0, sum(p.y for p in torax) / len(torax), 0))
    correas = tirantes(bm, arbol, info, cen)
    ULTIMO.clear()
    # tirantes: (marcos, ancho, grueso) de cada correa
    ULTIMO.update(tirantes=correas, disco=(Vector((0, info["y_frente"] + info["fondo"] / 2, Z_CENTRO)), DIAMETRO / 2, info["fondo"] / 2))
    bm_casco.free()
    me = bpy.data.meshes.new(NOMBRE)
    bm.normal_update()
    bm.to_mesh(me)
    bm.free()
    try:
        me.set_sharp_from_angle(angle=math.radians(40))
    except Exception:
        pass
    info["espalda_y"] = round(espalda_y, 2)
    return me, info


def todo():
    me, info = armar()
    o = montar(me)
    materiales(o)
    info.update(verts=len(o.data.vertices), caras=len(o.data.polygons))
    return info


def guardar():
    bpy.ops.wm.save_mainfile()
