"""
Los archivos que se venden con la skin Mecha-Skulley (Oscar, 2026-12-04: "un archivo de blender con este personaje
únicamente, sin nada más, para los descargables al desbloquear este skin, y el STL de un cuadro de la posición de idle
del juego"). Como cyborg_entrega.py, pero con la variante Mecha: el torso, la quijada, los hombros y la pierna
izquierda en plástico duro (mecha.py) sobre las piezas de la Cyborg (cyborg.py).

Se arma desde Character/SkulleyRad.blend en segundo plano y NO lo guarda (lo trabajan otras sesiones):
    blender -b Character/SkulleyRad.blend --python scripts/skulley-anim/mecha_entrega.py -- <carpeta de salida> [rusted]

Con `rusted`, los de la variante Rusted (Oscar, 2026-12-04: "es igual que el mecha, pero oxidado y deteriorado"; en el
sitio la Rusted usa las mismas piezas mecha y el shader de la skin las oxida): las mismas piezas y el mismo STL, con
el acero con óxido de cyborg_entrega.py en lo que en la Mecha va de base y de secundario, y los archivos con el nombre
de la Cyborg (SkulleyCyborg.blend, SkulleyCyborg_idle_1-10_mm.stl, SkulleyCyborg.zip).

Deja en la carpeta:
- SkulleyMecha.blend: solo Skulley: el armature con su rig de control (ctl_* y sus formas WGT_*), las piezas del
  cuerpo que se ven con la Mecha (sin el tórax, la quijada ni la pierna izquierda de hueso, que reemplaza la Mecha, ni
  el ojo izquierdo, el antebrazo y la mano derechos ni el mohawk, que reemplaza la Cyborg), las piezas de la Cyborg y
  las de la Mecha, con los colores de fábrica de la Mecha (amarillo y rosa por hueso, como en el sitio). Con las
  animaciones del sitio. Todo empacado. Sin luces, cámaras, prendas ni props de la escena de trabajo.
- SkulleyMecha_idle_1-10_mm.stl: un cuadro del idle del juego (Idle funky 2) en milímetros a escala 1:10 sobre una
  base redonda, con todas las piezas en un solo archivo (se enciman en las uniones: el laminador las junta).
- SkulleyMecha.zip con los dos en carpetas, más el LEEME y el README de agradecimiento y licencia (empacar_entrega.py).
Nada de esto va en public/: se suben como archivos digitales del producto (fuera del document root).
Las runas que la Mecha pinta en el cráneo son del shader del sitio: aquí no van.
"""
import bpy, bmesh, math, os, sys, json, re, zipfile
from mathutils import Vector, Matrix

AQUI = os.path.dirname(os.path.abspath(__file__))
ARGS = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
SALIDA = ARGS[0] if ARGS else os.path.join(AQUI, "entrega")
RUSTED = "rusted" in ARGS[1:]
PREFIJO = "SkulleyCyborg" if RUSTED else "SkulleyMecha"
os.makedirs(SALIDA, exist_ok=True)

ns = {"__file__": os.path.join(AQUI, "cyborg.py")}
exec(open(os.path.join(AQUI, "cyborg.py"), encoding="utf-8").read(), ns)
if not bpy.data.objects.get("Cyborg"):
    ns["todo"]()
me_ns = {"__file__": os.path.join(AQUI, "mecha.py")}
exec(open(os.path.join(AQUI, "mecha.py"), encoding="utf-8").read(), me_ns)
info = me_ns["todo"]()
ARM = bpy.data.objects["root"]
MECHA = bpy.data.objects[me_ns["NOMBRE"]]
CYBORG = bpy.data.objects["Cyborg"]
SECUNDARIO = me_ns["SECUNDARIO"]

# --- lo que se queda: el armature, sus formas de control y las piezas que se ven con la Mecha -------------------------
HUESO = ("Egg_Head", "Egg_Eye_R", "Egg_Arm1_L", "Egg_Arm2_L", "Egg_Arm2_R", "Egg_Pelvis", "Egg_Leg1_R", "Egg_Leg2_R",
         "Egg_Foot_R")
formas = {pb.custom_shape.name for pb in ARM.pose.bones if pb.custom_shape}
QUEDA = {ARM.name, CYBORG.name, MECHA.name, *HUESO, *formas}
for o in list(bpy.data.objects):
    if o.name not in QUEDA:
        bpy.data.objects.remove(o, do_unlink=True)
for c in list(bpy.data.collections):
    if not c.all_objects:
        bpy.data.collections.remove(c)

# las animaciones del sitio, con nombre claro (el idle del juego es el funky 2)
NOMBRES = (("Idle", "root|root|Iddle"), ("Caminar", "root|root|Walking"), ("Correr", "Correr"),
           ("Idle funky", "Propuesta_IdleFunky"), ("Idle funky 2", "Propuesta_IdleFunky2"),
           ("Caminar funky", "Propuesta_CaminarBorracho"), ("Correr funky", "Propuesta_Correr"))
quedan = {v for _, v in NOMBRES} | {"Plantilla_rig"}
for a in list(bpy.data.actions):
    if a.name not in quedan:
        bpy.data.actions.remove(a)
for nuevo, viejo in NOMBRES:
    a = bpy.data.actions.get(viejo)
    if a:
        a.name = nuevo
        a.use_fake_user = True


# --- materiales: los colores de fábrica de la Mecha ------------------------------------------------------------------
def nodo(nt, tipo, x, y):
    n = nt.nodes.new(tipo); n.location = (x, y)
    return n


def material(nombre, color, metal=0.0, rough=0.3, emision=None):
    m = bpy.data.materials.get(nombre) or bpy.data.materials.new(nombre)
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    out = nodo(nt, "ShaderNodeOutputMaterial", 300, 0)
    b = nodo(nt, "ShaderNodeBsdfPrincipled", 0, 0)
    b.inputs["Base Color"].default_value = (*color, 1)
    b.inputs["Metallic"].default_value = metal
    b.inputs["Roughness"].default_value = rough
    if emision:
        b.inputs["Emission Color"].default_value = (*emision[0], 1)
        b.inputs["Emission Strength"].default_value = emision[1]
    nt.links.new(b.outputs["BSDF"], out.inputs["Surface"])
    m.diffuse_color = (*color, 1)
    m.roughness = rough
    m.metallic = metal
    return m


# base #f6b42c y secundario #ff4f93 en lineal (los de COLORES_MECHA del sitio, paletaCyborg.js)
PRE = "Cyborg" if RUSTED else "Mecha"
MAT = dict(
    base=material(PRE + "_Base", (0.922, 0.456, 0.025)),
    sec=material(PRE + "_Sec", (1.0, 0.078, 0.292)),
    osc=material(PRE + "_Oscuro", (0.03, 0.032, 0.04), rough=0.45),
    cromo=material(PRE + "_Cromo", (0.9, 0.91, 0.93), metal=1.0, rough=0.12),
    # rojo, no naranja: con más emisión la vista de Blender lo lleva a amarillo (como el foco de la Cyborg)
    foco=material(PRE + "_Foco", (0.6, 0.0, 0.0), rough=0.25, emision=((1.0, 0.0, 0.0), 3.5)),
    liquido=material(PRE + "_Liquido", (0.05, 0.6, 0.15), rough=0.15, emision=((0.2, 1.0, 0.4), 3.0)),
    ojo=material(PRE + "_Ojo", (1.0, 0.85, 0.05), rough=0.3),
    pupila=material(PRE + "_Pupila", (0.0, 0.0, 0.0), rough=0.5),
)
if RUSTED:
    # el acero con óxido de cyborg_entrega.py, tal cual: se toman sus funciones de material sin correr ese script
    # (al cargarse arma la Cyborg y guarda su entrega). Va en lo que en la Mecha es base y secundario.
    import ast
    arbol = ast.parse(open(os.path.join(AQUI, "cyborg_entrega.py"), encoding="utf-8").read())
    defs = ast.Module(body=[n for n in arbol.body if isinstance(n, ast.FunctionDef) and n.name in ("nodo", "material_metal")],
                      type_ignores=[])
    ce = {"bpy": bpy}
    exec(compile(defs, "cyborg_entrega.py", "exec"), ce)
    acero = ce["material_metal"](bpy.data.materials.new("Cyborg_Acero"))
    bpy.data.materials.remove(MAT["base"]); bpy.data.materials.remove(MAT["sec"])
    MAT["base"] = MAT["sec"] = acero
# la Mecha y la Cyborg: cada material a su nuevo (en la variante Mecha todas las piezas robot van del secundario)
DE = {"Mecha_Base": "base", "Mecha_Sec": "sec", "Mecha_Oscuro": "osc", "Mecha_Cromo": "cromo", "Mecha_Foco": "foco",
      "Mecha_Liquido": "liquido", "Cyborg_Metal": "sec", "Cyborg_Oscuro": "osc", "Cyborg_Cromo": "cromo",
      "Cyborg_Foco": "foco", "Cyborg_Liquido": "liquido"}
for o in (MECHA, CYBORG):
    for i, mt in enumerate(o.data.materials):
        o.data.materials[i] = MAT[DE.get(mt.name if mt else "", "sec")]

# las piezas de hueso: el ojo y la pupila con lo suyo, el cráneo amarillo y lo demás por zona (secundario donde pesan
# más los huesos del secundario: la regla del shader del sitio, la misma de preparar_escena en mecha.py); sin el mohawk
for n in HUESO:
    o = bpy.data.objects[n]
    me = o.data
    nombres = [g.name for g in o.vertex_groups]
    zona = []
    for v in me.vertices:
        s = sum(g.weight for g in v.groups) or 1.0
        zona.append(sum(g.weight for g in v.groups if SECUNDARIO.match(nombres[g.group])) / s)
    viejos = [mt.name if mt else "" for mt in me.materials]
    bm = bmesh.new(); bm.from_mesh(me)
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if "air" in viejos[f.material_index]], context='FACES')
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
    me.materials.clear()
    for k in ("base", "sec", "ojo", "pupila"):
        me.materials.append(MAT[k])
    for f in bm.faces:
        vn = viejos[f.material_index] if f.material_index < len(viejos) else ""
        if vn == "Eyes":
            f.material_index = 2
        elif vn == "Pupils":
            f.material_index = 3
        elif n == "Egg_Head":
            f.material_index = 0
        else:
            f.material_index = 1 if sum(zona[v.index] for v in f.verts) / len(f.verts) >= 0.5 else 0
    bm.to_mesh(me); bm.free(); me.update()
for o in bpy.data.objects:
    if o.type == 'MESH' and o.parent == ARM:
        o.hide_set(False); o.hide_render = False
        # el óxido se lee en la posición de reposo (rest_position), también en las piezas mecha: así no resbala al animar
        if RUSTED:
            o.add_rest_position_attribute = True

# --- el cuadro del STL: el del idle del juego en que los dos pies quedan más parejos en el piso -------------------------
sc = bpy.context.scene
ad = ARM.animation_data or ARM.animation_data_create()
idle = bpy.data.actions["Idle funky 2"]
ad.action = idle
if len(idle.slots):
    ad.action_slot = idle.slots[0]
# el pie izquierdo es de la Mecha (sus piezas pie y puntera), el derecho de hueso
piezas = json.loads(MECHA["piezas"])
pie_izq = [i for n, a, b in piezas if n in ("pie", "puntera") for i in range(a, b)]
pie_der = bpy.data.objects["Egg_Foot_R"]


def piso_de_pies():
    dg = bpy.context.evaluated_depsgraph_get()
    oe = MECHA.evaluated_get(dg); m = oe.to_mesh()
    iz = min((oe.matrix_world @ m.vertices[i].co).z for i in pie_izq)
    oe.to_mesh_clear()
    oe = pie_der.evaluated_get(dg); m = oe.to_mesh()
    de = min((oe.matrix_world @ v.co).z for v in m.vertices)
    oe.to_mesh_clear()
    return iz, de


f0, f1 = int(idle.frame_range[0]), int(idle.frame_range[1])
mejor = None
for f in range(f0, f1 + 1, 2):
    sc.frame_set(f)
    iz, de = piso_de_pies()
    dif = abs(iz - de)
    if mejor is None or dif < mejor[0]:
        mejor = (dif, f)
CUADRO = mejor[1]
sc.frame_set(CUADRO)

# --- STL ------------------------------------------------------------------------------------------------------------
dg = bpy.context.evaluated_depsgraph_get()
bm = bmesh.new()
for o in bpy.data.objects:
    if o.type != 'MESH' or o.parent != ARM or o.hide_render:
        continue
    oe = o.evaluated_get(dg)
    m = oe.to_mesh()
    m.transform(oe.matrix_world)
    bm.from_mesh(m)
    oe.to_mesh_clear()
zmin = min(v.co.z for v in bm.verts)
iz, de = piso_de_pies()
pies = {"izquierdo": round(iz - zmin, 4), "derecho": round(de - zmin, 4)}
# la base sube hasta meterse 1 mm (a escala) en el pie más alto: si uno queda en el aire no se imprime
hunde = max(pies.values()) + 0.01
bajos = [v.co for v in bm.verts if v.co.z < zmin + 0.06]
xs = [p.x for p in bajos]; ys = [p.y for p in bajos]
cx, cy_ = (min(xs) + max(xs)) / 2, (min(ys) + max(ys)) / 2
radio = max(max(xs) - min(xs), max(ys) - min(ys)) * 0.5 + 0.12
# la base: un disco de 4 mm (a escala) con chaflán
alto = max(0.04, hunde + 0.03)
bmesh.ops.create_cone(bm, cap_ends=True, segments=64, radius1=radio, radius2=radio - 0.01, depth=alto,
                      matrix=Matrix.Translation((cx, cy_, zmin + hunde - alto / 2)))
stl_mesh = bpy.data.meshes.new(PREFIJO + "_idle")
bm.to_mesh(stl_mesh); bm.free()
stl = bpy.data.objects.new(PREFIJO + "_idle", stl_mesh)
sc.collection.objects.link(stl)
for o in bpy.context.view_layer.objects:
    o.select_set(False)
stl.select_set(True); bpy.context.view_layer.objects.active = stl
ruta_stl = os.path.join(SALIDA, PREFIJO + "_idle_1-10_mm.stl")
# metros del mundo → mm a escala 1:10 (como el de la Cyborg)
bpy.ops.wm.stl_export(filepath=ruta_stl, export_selected_objects=True, global_scale=100.0, apply_modifiers=False, ascii_format=False)
dims = [round(d * 100, 1) for d in stl.dimensions]
stl_mesh.calc_loop_triangles()
tris = len(stl_mesh.loop_triangles)
bpy.data.objects.remove(stl, do_unlink=True); bpy.data.meshes.remove(stl_mesh)

# --- el .blend ------------------------------------------------------------------------------------------------------
# un fondo neutro para verlo en Blender (el cromo sin nada que reflejar sale negro)
mundo = sc.world or bpy.data.worlds.new("Mundo"); sc.world = mundo
mundo.use_nodes = True
fondo = mundo.node_tree.nodes.get("Background")
if fondo:
    fondo.inputs["Color"].default_value = (0.32, 0.34, 0.4, 1)
    fondo.inputs["Strength"].default_value = 1.0
sc.frame_set(CUADRO)
try:
    bpy.data.orphans_purge(do_recursive=True)
except Exception:
    pass
# lo que la purga no suelta (con usuario falso o de la escena de trabajo): los materiales de las prendas y sus
# texturas de 4096 (empacadas eran ~30 MB), y los textos de los scripts; se quedan las imágenes que usan los nuestros
# (los rayones del acero de la Rusted)
nuestros = set(MAT.values())
for m in list(bpy.data.materials):
    if m not in nuestros:
        bpy.data.materials.remove(m)
usadas = {n.image for m in nuestros if m.node_tree for n in m.node_tree.nodes if n.type == 'TEX_IMAGE' and n.image}
for img in list(bpy.data.images):
    if img.name != "Render Result" and img not in usadas:
        bpy.data.images.remove(img)
for t in list(bpy.data.texts):
    bpy.data.texts.remove(t)
bpy.ops.file.pack_all()
ruta_blend = os.path.join(SALIDA, PREFIJO + ".blend")
bpy.ops.wm.save_as_mainfile(filepath=ruta_blend, copy=True, compress=True)

# el ZIP con sus carpetas y el LEEME / README de agradecimiento y licencia (empacar_entrega.py)
emp_ns = {"__name__": "empacar_entrega"}
exec(open(os.path.join(AQUI, "empacar_entrega.py"), encoding="utf-8").read(), emp_ns)
ruta_zip = emp_ns["empacar"](SALIDA, "rusted" if RUSTED else "mecha")
print("ENTREGA", json.dumps(dict(blend=ruta_blend, stl=ruta_stl, zip=ruta_zip, cuadro=CUADRO, stl_mm=dims, stl_triangulos=tris,
                                 pies_sobre_el_piso_m=pies, mecha_triangulos=info.get("triangulos"))))
