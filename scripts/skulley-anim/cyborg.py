"""
Arma las piezas de la skin Cyborg de Skulley (prop "Cyborg") en Character/SkulleyRad.blend.

Pedido de Oscar (2026-12-02): "un skin de Skulley tipo robot, inspirado en Terminator: plateado, un poco
oxidado de algunas partes, un ojo normal y otro robot (lo quitas y que se vea un ojo con un foco rojo), un
brazo normal y otro robótico tipo pinza, el pelo picos metálicos tipo los que pusimos en la chamarra de cuero".

El plateado y el óxido los pinta el shader de la skin en el sitio (lib/skinShaders.js, modo 9), en el cuerpo y
en las piezas de metal de este prop (material Cyborg_Metal). Aquí va lo que cambia de forma, y el sitio esconde
lo que reemplaza mientras la skin está puesta (accesorios.js, ponerCyborg):
- los picos (en lugar del mohawk): siete picos de tornillo como los de los hombros de la chamarra (el mismo
  perfil: arandela, cuellito, hombro redondeado y cono), sobre la línea del cráneo de la frente a la nuca, más
  altos al centro, cada uno parado sobre la normal del cráneo y echado tantito hacia atrás. Rígidos en head.x.
- el ojo robot (el izquierdo de Skulley, +x, como el del cyborg de la película): una esfera oscura del tamaño
  del ojo, un bisel cromado al frente y un foco rojo que el sitio hace brillar (Cyborg_Foco). Con los pesos del
  ojo (un tercio en head.x, c_eye_offset.l y c_eye.l), así se mueve igual que el ojo que reemplaza.
- el brazo robótico (el derecho: la flama va en la mano izquierda): del codo a la muñeca un antebrazo mecánico
  (collarín, carcasa octagonal, dos pistones a los lados, banda de la muñeca), rígido en forearm_stretch.r; en
  la muñeca una rótula y la pinza, rígidas en hand.r (giran con la mano): palma blindada, bisagra y dos
  quijadas curvas con dientes, entreabiertas. Todo dentro del grueso del antebrazo de hueso (de 4.2 a 6 cm del
  eje, medido): las mangas de la chamarra, el hoodie y la inflada siguen cerrando, y el aro de la muñequera
  (6.9 cm de hueco) le queda.
- dos tubos de líquido verde fluorescente (Oscar, 2026-12-02: "unos tubos con líquido verde fluorescente que
  vayan de una vértebra de Skulley a la parte trasera del cráneo"): de la base del cuello a la nuca, uno de cada
  lado, en arco hacia atrás, con un tapón de metal en cada punta. Los pesos pasan del cuello (neck.x) a la cabeza
  (head.x) a lo largo del tubo, así se doblan cuando la cabeza se mueve; el sitio los parte en dos mitades para
  el despiece (cada una cae con su hueso). El líquido (Cyborg_Liquido) lo anima el sitio, con la UV a lo largo
  del tubo (u de 0 en el cuello a 1 en el cráneo).

En Blender (o en segundo plano):
    blender -b Character/SkulleyRad.blend --python-expr "ns={}; exec(open(r'<esta ruta>', encoding='utf-8').read(), ns); print(ns['todo']())"
o con argumentos: blender -b Character/SkulleyRad.blend --python <esta ruta> -- todo exportar fotos <carpeta> guardar

Todo en las coordenadas del armature (cm, z arriba, -y al frente, +x = el lado izquierdo de Skulley), en la pose
de reposo.
"""
import bpy, bmesh, math, os, sys
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree

ARM = bpy.data.objects["root"]
NOMBRE = "Cyborg"
TMP = "Cyborg_tmp"
B = ARM.data.bones
AQUI = os.path.dirname(os.path.abspath(__file__)) if "__file__" in globals() else None

MATERIALES = (
    ("Cyborg_Metal", (0.55, 0.57, 0.61), 0.35),
    ("Cyborg_Oscuro", (0.045, 0.048, 0.055), 0.5),
    ("Cyborg_Cromo", (0.80, 0.82, 0.86), 0.2),
    ("Cyborg_Foco", (1.0, 0.04, 0.02), 0.3),
    ("Cyborg_Liquido", (0.12, 0.9, 0.3), 0.15),
)
M_METAL, M_OSCURO, M_CROMO, M_FOCO, M_LIQUIDO = range(5)
GRUPOS = ("head.x", "c_eye.l", "c_eye_offset.l", "forearm_stretch.r", "hand.r", "neck.x")
G_CABEZA, G_OJO, G_OJO_OFF, G_ANTEBRAZO, G_MANO, G_CUELLO = range(6)
PESO_CABEZA = ((G_CABEZA, 1.0),)
PESO_OJO = ((G_CABEZA, 1 / 3), (G_OJO, 1 / 3), (G_OJO_OFF, 1 / 3))
PESO_ANTEBRAZO = ((G_ANTEBRAZO, 1.0),)
PESO_MANO = ((G_MANO, 1.0),)

# --- Picos -------------------------------------------------------------------
# perfil (radio, altura) del pico de tornillo de la chamarra (chamarra.py, PERFIL_PICO), para R = 1, hasta el
# hombro: el cono va aparte para poder alargarlo
PERFIL_BASE = [
    (0.0, 0.0), (1.03, 0.0), (1.08, 0.10), (1.06, 0.23), (0.95, 0.32), (0.58, 0.34),
    (0.53, 0.42), (0.50, 0.58), (0.56, 0.69), (0.80, 0.79), (0.97, 0.90), (1.01, 1.03),
    (0.94, 1.19),
]
R_PICO = 3.4
# (y en el cráneo, largo del cono): de donde arranca el mohawk (-y, la frente) a la nuca (el cráneo acaba en
# y = 21); el mohawk llega a 23 cm sobre el cráneo
PICOS = ((-19.0, 8.0), (-10.5, 11.5), (-2.0, 13.0), (6.5, 12.5), (14.5, 10.5), (20.5, 7.5))
ATRAS = 0.18        # lo que se echan hacia atrás (+y) sobre la normal del cráneo
HUNDE = 0.35        # la arandela se mete en el cráneo (es curvo y ella plana)

# --- Ojo ---------------------------------------------------------------------
# la esfera del ojo izquierdo (material Eyes de Egg_Eye_L): x de 1.58 a 15.29, z de 139.16 a 152.87, atrás en
# y = -10.70 (el iris sale a -25.28)
OJO_C = Vector((8.43, -17.56, 146.01))
OJO_R = 6.86

# --- Brazo -------------------------------------------------------------------
CODO = B["forearm_stretch.r"].head_local.copy()
MUNECA = B["hand.r"].head_local.copy()


def col_tmp():
    c = bpy.data.collections.get(TMP)
    if not c:
        c = bpy.data.collections.new(TMP)
        bpy.context.scene.collection.children.link(c)
    return c


def borrar(nombre):
    o = bpy.data.objects.get(nombre)
    if o:
        me = o.data if o.type == 'MESH' else None
        bpy.data.objects.remove(o, do_unlink=True)
        if me and me.users == 0:
            bpy.data.meshes.remove(me)


def activo(o):
    vl = bpy.context.view_layer
    if bpy.context.mode != 'OBJECT':
        bpy.ops.object.mode_set(mode='OBJECT')
    for x in vl.objects:
        x.select_set(False)
    o.select_set(True); vl.objects.active = o


def reposo():
    for pb in ARM.pose.bones:
        pb.location = (0, 0, 0); pb.rotation_quaternion = (1, 0, 0, 0); pb.rotation_euler = (0, 0, 0)
        pb.scale = (1, 1, 1)
    aj = ARM.pose.bones.get("ctl_ajustes")
    if aj:
        for k in ("rig", "ik_pierna_l", "ik_pierna_r", "ik_brazo_l", "ik_brazo_r"):
            if k in aj:
                aj[k] = 1
    bpy.context.view_layer.update()


def quitar_accion():
    if ARM.animation_data:
        ARM.animation_data.action = None
    reposo()


def materiales():
    out = []
    for nombre, color, rough in MATERIALES:
        m = bpy.data.materials.get(nombre) or bpy.data.materials.new(nombre)
        m.use_nodes = True
        bsdf = m.node_tree.nodes.get("Principled BSDF")
        bsdf.inputs["Base Color"].default_value = (*color, 1)
        bsdf.inputs["Roughness"].default_value = rough
        bsdf.inputs["Metallic"].default_value = 0.0
        if nombre == "Cyborg_Foco":
            bsdf.inputs["Emission Color"].default_value = (1.0, 0.06, 0.02, 1)
            bsdf.inputs["Emission Strength"].default_value = 6.0
        if nombre == "Cyborg_Liquido":
            bsdf.inputs["Emission Color"].default_value = (0.2, 1.0, 0.4, 1)
            bsdf.inputs["Emission Strength"].default_value = 3.0
        m.diffuse_color = (*color, 1); m.roughness = rough; m.metallic = 0.0
        out.append(m)
    return out


# ---------------------------------------------------------------- piezas
def marco(z, x_guia):
    """Rotación con el eje z dado y el x lo más cerca de x_guia (columnas x, y, z)."""
    z = z.normalized()
    x = (x_guia - z * x_guia.dot(z)).normalized()
    y = z.cross(x)
    return Matrix((x, y, z)).transposed()


def pesar(bm, verts, pesos):
    dl = bm.verts.layers.deform.verify()
    for v in verts:
        for g, w in pesos:
            v[dl][g] = w


def duras(bm, filas, seg, perfil, cerrado, grados=40):
    """Aristas duras en los anillos donde el perfil dobla más de `grados`."""
    n = len(perfil)
    for k in range(n):
        if not cerrado and (k == 0 or k == n - 1):
            continue
        (r0, z0), (r1, z1), (r2, z2) = perfil[k - 1], perfil[k], perfil[(k + 1) % n]
        d0 = Vector((r1 - r0, z1 - z0)); d1 = Vector((r2 - r1, z2 - z1))
        if d0.length < 1e-6 or d1.length < 1e-6 or len(filas[k]) < 2:
            continue
        if math.degrees(d0.angle(d1)) > grados:
            fila = filas[k]
            for i in range(seg):
                e = bm.edges.get((fila[i], fila[(i + 1) % seg]))
                if e:
                    e.smooth = False


def torno(bm, perfil, origen, rot, seg, mat, pesos, sx=1.0, sy=1.0, cerrado=False):
    """Sólido de revolución: el perfil [(r, z)] girado alrededor del eje z de `rot`, con la sección aplastada
    por sx, sy. Abierto, el perfil empieza y acaba en el eje (r = 0); cerrado, es un lazo (una dona)."""
    filas = []
    for (r, z) in perfil:
        if r <= 1e-6:
            filas.append([bm.verts.new(origen + rot @ Vector((0, 0, z)))])
            continue
        fila = []
        for i in range(seg):
            a = 2 * math.pi * i / seg
            fila.append(bm.verts.new(origen + rot @ Vector((r * sx * math.cos(a), r * sy * math.sin(a), z))))
        filas.append(fila)
    pares = list(zip(filas, filas[1:])) + ([(filas[-1], filas[0])] if cerrado else [])
    caras = []
    for a0, a1 in pares:
        for i in range(seg):
            j = (i + 1) % seg
            if len(a0) == 1 and len(a1) == 1:
                continue
            if len(a0) == 1:
                caras.append(bm.faces.new((a0[0], a1[j], a1[i])))
            elif len(a1) == 1:
                caras.append(bm.faces.new((a0[i], a0[j], a1[0])))
            else:
                caras.append(bm.faces.new((a0[i], a0[j], a1[j], a1[i])))
    for f in caras:
        f.material_index = mat; f.smooth = True
    duras(bm, filas, seg, perfil, cerrado)
    bmesh.ops.recalc_face_normals(bm, faces=caras)
    verts = [v for fila in filas for v in fila]
    pesar(bm, verts, pesos)
    return verts


def esfera(bm, centro, radio, rot, mat, pesos, seg=20, anillos=10, sx=1.0, sy=1.0, sz=1.0):
    perfil = [(radio * math.sin(math.pi * k / anillos), -radio * math.cos(math.pi * k / anillos) * sz) for k in range(anillos + 1)]
    perfil[0] = (0.0, perfil[0][1]); perfil[-1] = (0.0, perfil[-1][1])
    v = torno(bm, perfil, centro, rot, seg, mat, pesos, sx=sx, sy=sy)
    for f in {f for x in v for f in x.link_faces}:
        for e in f.edges:
            e.smooth = True
    return v


def octagono(c, u, v, a, b, ch=0.32):
    """Las 8 esquinas de un rectángulo de medios lados a (en u) y b (en v) con chaflanes de ch·min(a, b)."""
    k = ch * min(a, b)
    pts = [(a, b - k), (a - k, b), (-a + k, b), (-a, b - k), (-a, -b + k), (-a + k, -b), (a - k, -b), (a, -b + k)]
    return [c + u * x + v * y for (x, y) in pts]


def barrido(bm, secciones, mat, pesos, duro=True):
    """Une secciones (listas de puntos con el mismo número) con caras y las tapa en las puntas."""
    filas = [[bm.verts.new(p) for p in s] for s in secciones]
    n = len(filas[0])
    caras = []
    for a0, a1 in zip(filas, filas[1:]):
        for i in range(n):
            j = (i + 1) % n
            caras.append(bm.faces.new((a0[i], a0[j], a1[j], a1[i])))
    caras.append(bm.faces.new(list(reversed(filas[0]))))
    caras.append(bm.faces.new(filas[-1]))
    for f in caras:
        f.material_index = mat; f.smooth = True
    if duro:
        # las aristas a lo largo (las esquinas del octágono) y las de las tapas, duras
        for f in caras:
            for e in f.edges:
                if len(e.link_faces) == 2 and e.calc_face_angle(0.0) > math.radians(30):
                    e.smooth = False
    bmesh.ops.recalc_face_normals(bm, faces=caras)
    verts = [v for f in filas for v in f]
    pesar(bm, verts, pesos)
    return verts


def bvh_craneo():
    """BVH del cráneo (Egg_Head sin el pelo) en las coordenadas del armature."""
    o = bpy.data.objects["Egg_Head"]
    inv = ARM.matrix_world.inverted() @ o.matrix_world
    me = o.data
    pelo = {i for i, m in enumerate(me.materials) if m and "air" in m.name}
    pts = [inv @ v.co for v in me.vertices]
    caras = [list(p.vertices) for p in me.polygons if p.material_index not in pelo]
    return BVHTree.FromPolygons(pts, caras)


def picos(bm):
    bvh = bvh_craneo()
    hechos = []
    for (y, largo) in PICOS:
        hit = bvh.ray_cast(Vector((0.0, y, 260.0)), Vector((0, 0, -1)))
        if hit[0] is None:
            continue
        p, n = hit[0], hit[1]
        n = Vector((0.0, n.y, n.z)).normalized()
        d = (n + Vector((0.0, ATRAS, 0.0))).normalized()
        R = R_PICO
        punta = 1.19 * R + largo
        perfil = [(r * R, z * R) for (r, z) in PERFIL_BASE] + [(0.07 * R, punta - 0.07 * R), (0.0, punta)]
        rot = marco(d, Vector((1, 0, 0)))
        torno(bm, perfil, p - d * HUNDE, rot, 20, M_METAL, PESO_CABEZA)
        hechos.append(dict(y=y, base=[round(c, 1) for c in p], alto=round(punta, 1)))
    return hechos


def ojo(bm):
    R = OJO_R
    rot = marco(Vector((0, -1, 0)), Vector((1, 0, 0)))   # z al frente
    # la carcasa: una esfera oscura un poco más chica que el ojo
    esfera(bm, OJO_C, 0.97 * R, rot, M_OSCURO, PESO_OJO, seg=24, anillos=12)
    # el bisel cromado: una dona plana al frente, con chaflanes
    bisel = [(0.44, 0.80), (0.48, 0.93), (0.72, 0.93), (0.86, 0.78), (0.88, 0.56), (0.70, 0.52), (0.46, 0.66)]
    torno(bm, [(r * R, z * R) for (r, z) in bisel], OJO_C, rot, 28, M_CROMO, PESO_OJO, cerrado=True)
    # tres tornillitos en el bisel
    for k in range(3):
        a = math.radians(90 + 120 * k)
        c = OJO_C + rot @ Vector((0.62 * R * math.cos(a), 0.62 * R * math.sin(a), 0.92 * R))
        esfera(bm, c, 0.075 * R, rot, M_OSCURO, PESO_OJO, seg=8, anillos=4, sz=0.6)
    # el foco: una bola roja que asoma del bisel (el iris del ojo de hueso sale 1.4 cm, este casi lo mismo)
    esfera(bm, OJO_C + rot @ Vector((0, 0, 0.74 * R)), 0.42 * R, rot, M_FOCO, PESO_OJO, seg=20, anillos=10)


# El brazo robótico, con el estilo de las referencias de Oscar (2026-12-02: "no es solo agrandar la pinza, es cambiar
# el estilo", con tres brazos de caricatura de ejemplo): formas gruesas y redondeadas. El antebrazo, un cilindro con
# bandas oscuras; en la muñeca una rótula redonda, centrada en la articulación (así gira sobre sí misma y no se
# despega), con un foco rojo en cada cara como el del ojo; y dos quijadas gruesas, curvas en C y por tramos, que casi
# se tocan en la punta, del tamaño de la mano que reemplazan (27 cm de la muñeca a la punta del dedo medio). Abren a
# lo ancho de la mano (de adelante hacia atrás): hacia el lado del pulgar se le metían al muslo.
ANTEBRAZO_R = (4.6, 4.2)        # radio en el codo y en la muñeca (el antebrazo de hueso mide de 4.2 a 6 del eje)
BANDAS = (9.0, 12.5, 16.0)      # dónde van las bandas oscuras, desde el codo
# El antebrazo no llega a la rótula con todo su grueso: se angosta en un cuello más delgado que ella, que entra solo
# por su canto (Oscar: "el brazo se empalma con el cilindro con el foco rojo": con 8.4 cm de grueso atravesaba sus
# caras de 6.8). Gira dentro del canto al doblar la muñeca y nunca llega al foco.
CUELLO_R = 2.4
CUELLO_ENTRA = 1.4              # lo que el cuello se mete en el canto de la rótula
ROTULA_R = 6.4                  # la rótula de la muñeca
ROTULA_G = 3.4                  # su medio grueso
FOCO_R = 2.8
# por dónde pasa el centro de cada quijada (a lo largo de la mano, hacia su lado) y el radio del tubo ahí
QUIJADA = ((3.5, 2.6), (7.5, 6.4), (12.0, 8.6), (17.0, 8.8), (21.5, 6.8), (24.8, 3.6), (26.2, 1.4))
QUIJADA_R = (3.1, 3.0, 2.85, 2.65, 2.3, 1.8, 0.7)
CUELLOS = (0.35, 0.64)          # dónde se angosta el tubo entre tramo y tramo (fracción del largo)


def antebrazo(bm):
    a = (MUNECA - CODO)
    L = a.length
    a.normalize()
    rot = marco(a, Vector((0, 0, 1)))
    # collarín del codo
    torno(bm, [(0.0, 2.6), (4.6, 2.6), (4.95, 3.0), (4.95, 4.9), (4.6, 5.3), (0.0, 5.3)], CODO, rot, 20, M_OSCURO, PESO_ANTEBRAZO)
    # el cilindro, de punta redonda en el codo, que se angosta en el cuello que entra al canto de la rótula
    r0, r1 = ANTEBRAZO_R
    canto = L - ROTULA_R                    # donde empieza la rótula, medido desde el codo
    t0, t1 = 4.4, canto - 2.2
    perfil = [(0.0, t0), (r0 - 0.9, t0), (r0 - 0.2, t0 + 0.35), (r0, t0 + 1.0)]
    for t in (8.0, 12.0, 15.5):
        perfil.append((r0 + (r1 - r0) * (t - t0) / (t1 - t0), t))
    perfil += [(r1, t1), (r1 - 0.3, t1 + 0.4), (CUELLO_R + 0.3, canto - 0.8), (CUELLO_R, canto - 0.6),
               (CUELLO_R, canto + CUELLO_ENTRA), (0.0, canto + CUELLO_ENTRA)]
    torno(bm, perfil, CODO, rot, 24, M_METAL, PESO_ANTEBRAZO)
    # aro oscuro donde empieza el cuello
    torno(bm, [(CUELLO_R - 0.2, canto - 0.9), (CUELLO_R + 0.65, canto - 0.9), (CUELLO_R + 0.65, canto - 0.2), (CUELLO_R - 0.2, canto - 0.2)],
          CODO, rot, 20, M_OSCURO, PESO_ANTEBRAZO, cerrado=True)
    # bandas oscuras, apenas salidas
    for t in BANDAS:
        r = r0 + (r1 - r0) * (t - t0) / (t1 - t0)
        torno(bm, [(r - 0.5, t - 0.42), (r + 0.12, t - 0.42), (r + 0.12, t + 0.42), (r - 0.5, t + 0.42)], CODO, rot, 24, M_OSCURO, PESO_ANTEBRAZO, cerrado=True)
    return dict(largo=round(L, 2))


def ejes_mano():
    """F hacia los nudillos, S del índice al meñique, N hacia el pulgar (cm del armature)."""
    nud = [B[n].head_local for n in ("index1.r", "middle1.r", "pinky1.r")]
    K = sum(nud, Vector()) / len(nud)
    F = (K - MUNECA).normalized()
    S = B["pinky1.r"].head_local - B["index1.r"].head_local
    S = (S - F * S.dot(F)).normalized()
    N = F.cross(S)
    pulgar = B["thumb3.r"].tail_local - MUNECA
    if pulgar.dot(N) < 0:
        N = -N
    return F, S, N, (K - MUNECA).length


def catmull(pts, n):
    """n puntos sobre la curva Catmull-Rom que pasa por pts (tuplas 2D), con su parámetro de 0 a 1."""
    P = [Vector(p) for p in pts]
    P = [P[0] * 2 - P[1]] + P + [P[-1] * 2 - P[-2]]
    out = []
    tramos = len(pts) - 1
    for k in range(n):
        u = k / (n - 1) * tramos
        i = min(int(u), tramos - 1)
        t = u - i
        p0, p1, p2, p3 = P[i], P[i + 1], P[i + 2], P[i + 3]
        out.append((0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (-p0 + 3 * p1 - 3 * p2 + p3) * t * t * t), u / tramos))
    return out


def tubo(bm, centros, radios, plano_n, mat, pesos, lados=14, aplasta=0.9):
    """Tubo por los centros (Vector 3D) con su radio en cada uno; la sección, aplastada `aplasta` en plano_n."""
    secs = []
    for i, c in enumerate(centros):
        t = (centros[min(i + 1, len(centros) - 1)] - centros[max(i - 1, 0)]).normalized()
        u = t.cross(plano_n).normalized()
        r = radios[i]
        secs.append([c + u * (r * math.cos(2 * math.pi * k / lados)) + plano_n * (r * aplasta * math.sin(2 * math.pi * k / lados)) for k in range(lados)])
    return barrido(bm, secs, mat, pesos, duro=False)


def pinza(bm):
    F, S, N, nudillos = ejes_mano()
    W = MUNECA
    # la rótula: un disco grueso de canto redondo con el eje en N (sus caras miran a los lados de la mano)
    rot_n = marco(N, F)
    R, G, fr = ROTULA_R, ROTULA_G, FOCO_R
    torno(bm, [(0.0, -(G - 0.45)), (fr + 0.45, -(G - 0.45)), (fr + 0.85, -G), (R - 1.0, -G), (R - 0.3, -G + 0.35), (R, -G + 1.0),
               (R, G - 1.0), (R - 0.3, G - 0.35), (R - 1.0, G), (fr + 0.85, G), (fr + 0.45, G - 0.45), (0.0, G - 0.45)],
          W, rot_n, 28, M_METAL, PESO_MANO)
    for lado in (1, -1):
        z0 = lado * (G - 0.5)
        # aro oscuro alrededor del foco
        torno(bm, [(fr - 0.05, z0), (fr + 0.6, z0), (fr + 0.6, z0 + lado * 0.55), (fr - 0.05, z0 + lado * 0.55)], W, rot_n, 24, M_OSCURO, PESO_MANO, cerrado=True)
        # el foco: una bola roja que asoma de la cara
        esfera(bm, W + N * (lado * (G - 0.45 - fr * 0.55)), fr, rot_n, M_FOCO, PESO_MANO, seg=20, anillos=10)
    # las quijadas: tubos curvos en C, por tramos (el tubo se angosta entre uno y otro)
    curva = catmull(QUIJADA, 36)
    radios = []
    for (pt, u) in curva:
        k = min(int(u * (len(QUIJADA_R) - 1)), len(QUIJADA_R) - 2)
        t = u * (len(QUIJADA_R) - 1) - k
        r = QUIJADA_R[k] + (QUIJADA_R[k + 1] - QUIJADA_R[k]) * t
        for c in CUELLOS:
            r *= 1.0 - 0.2 * math.exp(-((u - c) / 0.022) ** 2)
        radios.append(r)
    for lado in (1, -1):
        centros = [W + F * pt.x + S * (lado * pt.y) for (pt, u) in curva]
        tubo(bm, centros, radios, N, M_METAL, PESO_MANO)
    return dict(nudillos=round(nudillos, 2))


# --- Tubos ------------------------------------------------------------------
# de la base del cuello (las vértebras de neck.x, que van de z 112.6 a 133.2) a la nuca (la parte de atrás y abajo
# del cráneo, en z 136–140 y +y 16–20): uno de cada lado
# de qué tan de lado salen de la vértebra y entran al cráneo: abajo, pegados a la columna (más afuera, con el grosor
# nuevo, rozaban el cuello de la chamarra, que a los lados sube y envuelve el cuello: 0.25 cm en x ±7.5, z 126)
TUBO_X = (2.4, 4.2)
# a qué altura: de la vértebra por encima del cuello de la chamarra (desde 116.5 rozaba su orilla, 0.27 cm, en
# z 119–120; medido con revisar_tubos) a la nuca
TUBO_Z = (125.0, 138.5)       # (con la C, la parte baja llega horizontal: a 123.5 rozaba otra vez la chamarra)
TUBO_R = 1.25                # el radio del tubo (Oscar: "¿pueden ser más gruesos?"; era 0.8)
# cuánto sale hacia atrás desde cada punta (controles de la curva) y cuánto se abre hacia su lado: flojos, como
# manguera (Oscar: "que no queden tan tensos, que sean como curvos"; con 4 y sin abrirse iban casi rectos)
TUBO_ARCO = (10.0, 9.0)
TUBO_LADO = (0.0, 0.5)       # abajo no se abren (la chamarra); cerca de la nuca, sí
TUBO_SALE_Z = 0.1            # de la vértebra sale hacia atrás casi horizontal
TUBO_ENTRA_Y = 0.3           # en la nuca, un poco más hacia atrás que su normal
TAPON_R, TAPON_L = 1.85, 1.6 # los tapones de metal de las puntas


def bvh_de(nombre, sin_pelo=False):
    o = bpy.data.objects[nombre]
    inv = ARM.matrix_world.inverted() @ o.matrix_world
    me = o.data
    pelo = {i for i, m in enumerate(me.materials) if m and "air" in m.name} if sin_pelo else set()
    return BVHTree.FromPolygons([inv @ v.co for v in me.vertices], [list(p.vertices) for p in me.polygons if p.material_index not in pelo])


def tubos(bm, uv):
    torax, craneo = bvh_de("Egg_Torax"), bvh_de("Egg_Head", sin_pelo=True)
    info = []
    for lado in (1, -1):
        # dónde tocan: un rayo desde atrás (+y) a la vértebra y otro a la nuca
        a, na, *_ = torax.ray_cast(Vector((lado * TUBO_X[0], 60, TUBO_Z[0])), Vector((0, -1, 0)))
        b, nb, *_ = craneo.ray_cast(Vector((lado * TUBO_X[1], 60, TUBO_Z[1])), Vector((0, -1, 0)))
        na, nb = na.normalized(), nb.normalized()
        # los tapones, un poco metidos en el hueso, y la curva que sale de uno y entra al otro
        p0 = a + na * (TAPON_L - 0.4)
        p3 = b + nb * (TAPON_L - 0.4)
        # hacia dónde sale de cada punta: de la vértebra, hacia atrás (+y) casi horizontal; de la nuca, a lo largo de
        # su normal (atrás y abajo) y un poco más hacia atrás. Con tirones largos la curva hace una C que se abomba
        # lejos de la nuca (Oscar: "que los tubos quedaran más curvos, así como la línea roja")
        d0 = Vector((lado * TUBO_LADO[0], 1.0, TUBO_SALE_Z)).normalized()
        d3 = (nb + Vector((lado * TUBO_LADO[1], TUBO_ENTRA_Y, 0))).normalized()
        p1 = p0 + d0 * TUBO_ARCO[0]
        p2 = p3 + d3 * TUBO_ARCO[1]
        n = 34
        centros = []
        for k in range(n):
            t = k / (n - 1)
            centros.append(p0 * (1 - t) ** 3 + p1 * 3 * t * (1 - t) ** 2 + p2 * 3 * t * t * (1 - t) + p3 * t ** 3)
        # el tubo: 12 lados, la UV a lo largo (u) y alrededor (v), los pesos del cuello a la cabeza
        lados = 12
        filas = []
        for i, c in enumerate(centros):
            tg = (centros[min(i + 1, n - 1)] - centros[max(i - 1, 0)]).normalized()
            u = tg.cross(Vector((1, 0, 0))).normalized()
            w = tg.cross(u).normalized()
            fila = [bm.verts.new(c + u * (TUBO_R * math.cos(2 * math.pi * k / lados)) + w * (TUBO_R * math.sin(2 * math.pi * k / lados))) for k in range(lados)]
            th = i / (n - 1)
            wc = max(0.0, min(1.0, (th - 0.3) / 0.5)); wc = wc * wc * (3 - 2 * wc)
            pesar(bm, fila, ((G_CUELLO, 1 - wc), (G_CABEZA, wc)) if 0 < wc < 1 else (((G_CABEZA, 1.0),) if wc >= 1 else ((G_CUELLO, 1.0),)))
            filas.append(fila)
        for i in range(n - 1):
            for k in range(lados):
                j = (k + 1) % lados
                f = bm.faces.new((filas[i][k], filas[i][j], filas[i + 1][j], filas[i + 1][k]))
                f.material_index = M_LIQUIDO; f.smooth = True
                for loop, (uu, vv) in zip(f.loops, ((i / (n - 1), k / lados), (i / (n - 1), (k + 1) / lados), ((i + 1) / (n - 1), (k + 1) / lados), ((i + 1) / (n - 1), k / lados))):
                    loop[uv].uv = (uu, vv)
        # los tapones: un cilindro de canto redondo en cada punta, a lo largo de la normal del hueso
        for base, nrm, peso in ((a, na, ((G_CUELLO, 1.0),)), (b, nb, ((G_CABEZA, 1.0),))):
            perfil = [(0.0, -0.4), (TAPON_R, -0.4), (TAPON_R, TAPON_L - 0.3), (TAPON_R - 0.25, TAPON_L), (TUBO_R + 0.05, TAPON_L), (TUBO_R + 0.05, TAPON_L - 0.1)]
            torno(bm, perfil, base, marco(nrm, Vector((1, 0, 0))), 16, M_METAL, peso)
        info.append(dict(lado=lado, vertebra=[round(x, 2) for x in a], nuca=[round(x, 2) for x in b]))
    return dict(tubos=info)


def marcar_bisel(bm):
    capa = bm.edges.layers.float.get("bevel_weight_edge") or bm.edges.layers.float.new("bevel_weight_edge")
    for e in bm.edges:
        if len(e.link_faces) == 2 and not e.smooth and e.calc_face_angle(0.0) > math.radians(40):
            e[capa] = 1.0


def armar():
    bm = bmesh.new()
    # las capas se crean antes de la geometría: crear una después invalida los vértices que ya hay
    bm.verts.layers.deform.verify()
    bm.edges.layers.float.get("bevel_weight_edge") or bm.edges.layers.float.new("bevel_weight_edge")
    uv = bm.loops.layers.uv.verify()
    info = dict(picos=picos(bm))
    ojo(bm)
    info.update(antebrazo(bm))
    info.update(pinza(bm))
    info.update(tubos(bm, uv))
    marcar_bisel(bm)
    borrar(NOMBRE)
    me = bpy.data.meshes.new(NOMBRE)
    o = bpy.data.objects.new(NOMBRE, me)
    for g in GRUPOS:
        o.vertex_groups.new(name=g)
    bm.to_mesh(me); bm.free()
    for m in materiales():
        me.materials.append(m)
    return o, info


def montar(o):
    destino = bpy.data.objects["Boxers"].users_collection[0]
    destino.objects.link(o)
    o.parent = ARM
    o.matrix_parent_inverse = Matrix.Identity(4)
    o.matrix_basis = Matrix.Identity(4)
    me = o.data
    try:
        me.set_sharp_from_angle(angle=math.radians(40))
    except Exception:
        pass
    b = o.modifiers.new("Bisel_cy", 'BEVEL')
    b.width = 0.12; b.segments = 2; b.limit_method = 'WEIGHT'
    try:
        b.edge_weight = "bevel_weight_edge"
    except Exception:
        pass
    b.harden_normals = False
    a = o.modifiers.new("Armature", 'ARMATURE'); a.object = ARM; a.use_vertex_groups = True
    return o


def todo():
    quitar_accion()
    o, info = armar()
    montar(o)
    dg = bpy.context.evaluated_depsgraph_get()
    oe = o.evaluated_get(dg); me = oe.to_mesh()
    me.calc_loop_triangles()
    info.update(triangulos=len(me.loop_triangles), vertices=len(me.vertices))
    oe.to_mesh_clear()
    return info


def exportar():
    ruta = os.path.join(AQUI or os.path.dirname(bpy.data.filepath), "exportar_animaciones.py")
    if not os.path.exists(ruta):
        ruta = os.path.join(os.path.dirname(os.path.dirname(bpy.data.filepath)), "scripts", "skulley-anim", "exportar_animaciones.py")
    ns = {}
    exec(open(ruta, encoding="utf-8").read(), ns)
    return ns["exportar_prop"](NOMBRE)


# ---------------------------------------------------------------- fotos
def render(ruta, objetivo, desde, lente=85.0, ancho=900, alto=900, accion=None, cuadro=None, con_skin=True):
    """Foto con Eevee: el cuerpo sin lo que la skin reemplaza (el ojo izquierdo, el antebrazo y la mano
    derechos y el pelo) y el prop. Lo demás (otros props) se esconde y todo se regresa como estaba."""
    sc = bpy.context.scene; r = sc.render
    mw = ARM.matrix_world
    antes = dict(cam=sc.camera, rx=r.resolution_x, ry=r.resolution_y, pct=r.resolution_percentage, fp=r.filepath,
                 motor=r.engine, frame=sc.frame_current, fmt=r.image_settings.file_format)
    quitar = {"Egg_Eye_L", "Egg_Arm1_R"} if con_skin else set()
    esc = []
    for o in sc.objects:
        if o.type != 'MESH' or o.hide_render:
            continue
        if (o.name.startswith("Egg_") and o.name != "Egg_EnergyBall" and o.name not in quitar) or (con_skin and o.name == NOMBRE):
            continue
        o.hide_render = True; esc.append(o)
    cy = bpy.data.objects.get(NOMBRE)
    cy_oculto = cy.hide_render if cy else None
    if cy and con_skin:
        cy.hide_render = False
    pelo = bpy.data.materials.get("Hair")
    pelo_antes = None
    if pelo and con_skin and pelo.use_nodes:
        bsdf = pelo.node_tree.nodes.get("Principled BSDF")
        if bsdf:
            pelo_antes = (bsdf.inputs["Alpha"].default_value, getattr(pelo, "surface_render_method", None))
            bsdf.inputs["Alpha"].default_value = 0.0
            try:
                pelo.surface_render_method = 'BLENDED'
            except Exception:
                pass
    cd = bpy.data.cameras.new("cy_cam"); cd.lens = lente; cd.clip_start = 0.01; cd.clip_end = 100
    cam = bpy.data.objects.new("cy_cam", cd)
    sc.collection.objects.link(cam)
    tgt = mw @ Vector(objetivo); pos = mw @ Vector(desde)
    cam.location = pos
    cam.rotation_euler = (tgt - pos).to_track_quat('-Z', 'Y').to_euler()
    ad = ARM.animation_data
    try:
        if accion:
            act = bpy.data.actions[accion]
            if not ad:
                ad = ARM.animation_data_create()
            ad.action = act
            if len(act.slots):
                ad.action_slot = act.slots[0]
            sc.frame_set(cuadro or 1)
        else:
            quitar_accion()
        sc.camera = cam
        r.engine = "BLENDER_EEVEE"
        r.resolution_x = ancho; r.resolution_y = alto; r.resolution_percentage = 100
        r.filepath = ruta; r.image_settings.file_format = 'PNG'
        bpy.ops.render.render(write_still=True)
    finally:
        for o in esc:
            o.hide_render = False
        if cy is not None:
            cy.hide_render = cy_oculto
        if pelo_antes is not None:
            bsdf = pelo.node_tree.nodes.get("Principled BSDF")
            bsdf.inputs["Alpha"].default_value = pelo_antes[0]
            if pelo_antes[1] is not None:
                pelo.surface_render_method = pelo_antes[1]
        sc.camera = antes["cam"]
        r.resolution_x, r.resolution_y, r.resolution_percentage = antes["rx"], antes["ry"], antes["pct"]
        r.filepath = antes["fp"]; r.engine = antes["motor"]; r.image_settings.file_format = antes["fmt"]
        if accion:
            quitar_accion()
        sc.frame_set(antes["frame"])
        bpy.data.objects.remove(cam, do_unlink=True)
        bpy.data.cameras.remove(cd)
    return ruta


def fotos(carpeta):
    os.makedirs(carpeta, exist_ok=True)
    tomas = {
        "frente": ((0, 0, 110), (40, -330, 140), 50),
        "cabeza_34": ((0, -5, 165), (75, -120, 185), 70),
        "cabeza_lado": ((0, 0, 170), (-150, 0, 175), 70),
        "ojo": ((8, -18, 146), (35, -70, 150), 85),
        "pinza": ((-68, -14, 82), (-90, -75, 100), 70),
        "brazo_atras": ((-56, -4, 90), (-110, 60, 120), 70),
    }
    # la pinza de frente: desde afuera de la mano (-N), viendo el plano en que abren las quijadas
    F, S, N, _ = ejes_mano()
    c = MUNECA + F * 12.0
    tomas["pinza_plano"] = (tuple(c), tuple(c - N * 95.0 + Vector((0, 0, 8))), 70)
    out = []
    for nombre, (obj, desde, lente) in tomas.items():
        out.append(render(os.path.join(carpeta, nombre + ".png"), obj, desde, lente=lente))
    return out


def guardar():
    bpy.ops.wm.save_mainfile()


# ---------------------------------------------------------------- traspasos
# Las animaciones que usan el juego (Player: idle funky, caminata borracha, carrera funky) y el retrato, el
# preloader y el teléfono (los clips de Oscar), más el solo y la siesta.
ACCIONES = ("Propuesta_IdleFunky", "Propuesta_CaminarBorracho", "Propuesta_Correr", "root|root|Iddle", "root|root|Walking",
            "Correr", "Guitarra", "Dormir_entra", "Dormir", "Dormir_sale")
CUERPO = ("Egg_Torax", "Egg_Pelvis", "Egg_Leg2_R", "Egg_Leg1_R", "Egg_Leg2_L", "Egg_Leg1_L", "Egg_Head", "Egg_Jaw", "Egg_Foot_R", "Egg_Foot_L")


def revisar(acciones=ACCIONES, paso=2):
    """Cuadro por cuadro, cuánto se mete el brazo robótico (antebrazo y pinza) en el cuerpo: cada vértice contra la
    cara más cercana de las piezas del cuerpo ya posadas (adentro = del lado de atrás de la normal). Sin el bisel,
    así los vértices son los del prop. Regresa por acción lo más hondo (cm), en qué cuadro y contra qué pieza."""
    from mathutils.bvhtree import BVHTree
    o = bpy.data.objects[NOMBRE]
    bis = o.modifiers.get("Bisel_cy")
    antes_bis = bis.show_viewport if bis else None
    if bis:
        bis.show_viewport = False
    gi = {g.name: g.index for g in o.vertex_groups}
    brazo = [v.index for v in o.data.vertices if any(g.group in (gi["forearm_stretch.r"], gi["hand.r"]) and g.weight > 0.5 for g in v.groups)]
    inv = ARM.matrix_world.inverted()
    sc = bpy.context.scene
    ad = ARM.animation_data or ARM.animation_data_create()
    out = {}
    try:
        for nombre in acciones:
            act = bpy.data.actions.get(nombre)
            if not act:
                continue
            ad.action = act
            if len(act.slots):
                ad.action_slot = act.slots[0]
            f0, f1 = int(act.frame_range[0]), int(act.frame_range[1])
            peor = (0.0, None, None)
            for f in range(f0, f1 + 1, paso):
                sc.frame_set(f)
                dg = bpy.context.evaluated_depsgraph_get()
                bvhs = []
                for n in CUERPO:
                    b = bpy.data.objects.get(n)
                    if not b:
                        continue
                    be = b.evaluated_get(dg)
                    me = be.to_mesh()
                    M = inv @ be.matrix_world
                    pts = [M @ v.co for v in me.vertices]
                    bvhs.append((n, BVHTree.FromPolygons(pts, [list(p.vertices) for p in me.polygons])))
                    be.to_mesh_clear()
                oe = o.evaluated_get(dg)
                me = oe.to_mesh()
                M = inv @ oe.matrix_world
                for i in brazo:
                    p = M @ me.vertices[i].co
                    for n, bvh in bvhs:
                        loc, nrm, idx, d = bvh.find_nearest(p, 6.0)
                        if loc is None:
                            continue
                        hondo = -(p - loc).dot(nrm)
                        if hondo > peor[0] and hondo < 6.0:
                            peor = (hondo, f, n)
                oe.to_mesh_clear()
            out[nombre] = dict(hondo=round(peor[0], 2), cuadro=peor[1], contra=peor[2])
    finally:
        ad.action = None
        quitar_accion()
        if bis:
            bis.show_viewport = antes_bis
    return out


def revisar_tubos(acciones=ACCIONES, paso=2, contra=None):
    """Como revisar(), para los tubos: cuánto se mete el tubo (las caras del líquido; los tapones van metidos 0.4 cm
    en el hueso a propósito) en el cuerpo o, con `contra`, en otras piezas (las prendas). Regresa por acción lo más
    hondo (cm), en qué cuadro y contra qué; y lo más cerca que pasa (cm), para ver cuánto aire le queda."""
    o = bpy.data.objects[NOMBRE]
    bis = o.modifiers.get("Bisel_cy")
    antes_bis = bis.show_viewport if bis else None
    if bis:
        bis.show_viewport = False
    tubo = sorted({v for p in o.data.polygons if p.material_index == M_LIQUIDO for v in p.vertices})
    piezas = contra or CUERPO
    inv = ARM.matrix_world.inverted()
    sc = bpy.context.scene
    ad = ARM.animation_data or ARM.animation_data_create()
    out = {}
    try:
        for nombre in acciones:
            act = bpy.data.actions.get(nombre) if nombre else None
            if nombre and not act:
                continue
            ad.action = act
            if act and len(act.slots):
                ad.action_slot = act.slots[0]
            cuadros = range(int(act.frame_range[0]), int(act.frame_range[1]) + 1, paso) if act else [0]
            peor, cerca = (0.0, None, None), (99.0, None, None)
            for f in cuadros:
                sc.frame_set(f)
                dg = bpy.context.evaluated_depsgraph_get()
                bvhs = []
                for n in piezas:
                    b = bpy.data.objects.get(n)
                    if not b:
                        continue
                    be = b.evaluated_get(dg)
                    me = be.to_mesh()
                    M = inv @ be.matrix_world
                    bvhs.append((n, BVHTree.FromPolygons([M @ v.co for v in me.vertices], [list(p.vertices) for p in me.polygons])))
                    be.to_mesh_clear()
                oe = o.evaluated_get(dg)
                me = oe.to_mesh()
                M = inv @ oe.matrix_world
                for i in tubo:
                    p = M @ me.vertices[i].co
                    for n, bvh in bvhs:
                        loc, nrm, idx, d = bvh.find_nearest(p, 8.0)
                        if loc is None:
                            continue
                        hondo = -(p - loc).dot(nrm)
                        if 0 < hondo < 8.0 and hondo > peor[0]:
                            peor = (hondo, f, n)
                        if d < cerca[0]:
                            cerca = (d, f, n)
                oe.to_mesh_clear()
            out[nombre or "reposo"] = dict(hondo=round(peor[0], 2), cuadro=peor[1], contra=peor[2], cerca=round(cerca[0], 2), cerca_en=cerca[1], cerca_de=cerca[2])
    finally:
        ad.action = None
        quitar_accion()
        if bis:
            bis.show_viewport = antes_bis
    return out


if __name__ == "__main__":
    args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    i = 0
    while i < len(args):
        a = args[i]
        if a == "todo":
            print("CYBORG", todo())
        elif a == "exportar":
            print("CYBORG exportado", exportar())
        elif a == "fotos":
            i += 1
            print("CYBORG fotos", fotos(args[i]))
        elif a == "revisar":
            print("CYBORG revisar", revisar())
        elif a == "tubos":
            print("CYBORG tubos", revisar_tubos())
        elif a == "tubos_ropa":
            print("CYBORG tubos_ropa", revisar_tubos((None, "Propuesta_IdleFunky"), 4, ("Hoodie", "Chamarra", "Inflada", "Beanie")))
        elif a == "guardar":
            guardar(); print("CYBORG guardado")
        i += 1
