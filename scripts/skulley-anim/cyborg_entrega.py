"""
Los archivos que se venden con la skin Cyborg (Oscar, 2026-12-02): "el personaje con el skin en archivo de blender,
riggeado, con texturas, y un archivo STL en pose idle para imprimir en 3D". Los compra quien paga los 9,999 USD o
dona desde 100 USD ya teniendo la skin (la tienda: producto con `requires` skin_cyborg); con el ticket oxidado no van.

Se arma desde Character/SkulleyRad.blend en segundo plano y NO lo guarda:
    blender -b Character/SkulleyRad.blend --python scripts/skulley-anim/cyborg_entrega.py -- <carpeta de salida>

Deja en la carpeta:
- SkulleyCyborg.blend: Skulley con el rig de control (ctl_*), las piezas del cuerpo sin el ojo izquierdo, el
  antebrazo y la mano derechos ni el mohawk, y las piezas de la skin (cyborg.py). El plateado con óxido es un material
  de Blender (metal con las texturas de rayones del personaje y óxido de un ruido en la posición de reposo, así no
  resbala al animarlo, como en el sitio); todo empacado. Con las animaciones del sitio: idle, caminar y correr, y las
  funky.
- SkulleyCyborg_idle.stl: la pose idle, en milímetros a escala 1:10 (186 mm de alto) sobre una base redonda, con todas
  las piezas en un solo archivo (se enciman en las uniones: el laminador las junta).
- fotos para la tienda (frente y cabeza).
Nada de esto va en public/: se suben como archivos digitales del producto (fuera del document root).
"""
import bpy, bmesh, math, os, sys
from mathutils import Vector, Matrix

AQUI = os.path.dirname(os.path.abspath(__file__))
SALIDA = sys.argv[sys.argv.index("--") + 1] if "--" in sys.argv else os.path.join(AQUI, "entrega")
os.makedirs(SALIDA, exist_ok=True)

ns = {"__file__": os.path.join(AQUI, "cyborg.py")}
exec(open(os.path.join(AQUI, "cyborg.py"), encoding="utf-8").read(), ns)
info = ns["todo"]()
ARM = bpy.data.objects["root"]

# --- lo que no va ---------------------------------------------------------------------------------------------------
PROPS = ("Beanie", "Botas", "Boxers", "Chamarra", "Hoodie", "Inflada", "Lentes", "Lentes3D", "Mochila", "Munequeras",
         "Pantalones", "Tenis", "Guitarra", "Pua", "Egg_Eye_L", "Egg_Arm1_R")
for n in PROPS:
    o = bpy.data.objects.get(n)
    if o:
        bpy.data.objects.remove(o, do_unlink=True)
for o in list(bpy.data.objects):
    if o.type == 'MESH' and o.name.startswith(("cy_", "mq_", "tmp")):
        bpy.data.objects.remove(o, do_unlink=True)
QUEDAN = {"root|root|Iddle", "root|root|Walking", "Correr", "Propuesta_IdleFunky", "Propuesta_CaminarBorracho",
          "Propuesta_Correr", "Plantilla_rig"}
for a in list(bpy.data.actions):
    if a.name not in QUEDAN:
        bpy.data.actions.remove(a)
for nombre_nuevo, viejo in (("Idle", "root|root|Iddle"), ("Caminar", "root|root|Walking"), ("Correr", "Correr"),
                            ("Idle funky", "Propuesta_IdleFunky"), ("Caminar funky", "Propuesta_CaminarBorracho"),
                            ("Correr funky", "Propuesta_Correr")):
    a = bpy.data.actions.get(viejo)
    if a:
        a.name = nombre_nuevo
        a.use_fake_user = True

# el mohawk: las caras con el material Hair de Egg_Head
cabeza = bpy.data.objects["Egg_Head"]
me = cabeza.data
pelo = {i for i, m in enumerate(me.materials) if m and m.name == "Hair"}
bm = bmesh.new(); bm.from_mesh(me)
bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.material_index in pelo], context='FACES')
bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
bm.to_mesh(me); bm.free(); me.update()

# --- materiales -----------------------------------------------------------------------------------------------------
def nodo(nt, tipo, x, y, **kw):
    n = nt.nodes.new(tipo); n.location = (x, y)
    for k, v in kw.items():
        setattr(n, k, v)
    return n


def material_metal(m):
    """Acero con rayones (las texturas del personaje) y óxido de un ruido en la posición de reposo (rest_position)."""
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    L = nt.links.new
    out = nodo(nt, "ShaderNodeOutputMaterial", 1400, 0)
    bsdf = nodo(nt, "ShaderNodeBsdfPrincipled", 1100, 0)
    attr = nodo(nt, "ShaderNodeAttribute", -1200, 0, attribute_name="rest_position", attribute_type='GEOMETRY')
    # las manchas: cm del armature, como en el sitio (skinShaders.js modo 9)
    mancha = nodo(nt, "ShaderNodeTexNoise", -900, 200)
    mancha.inputs["Scale"].default_value = 0.11
    mancha.inputs["Detail"].default_value = 6.0
    mancha.inputs["Roughness"].default_value = 0.55
    L(attr.outputs["Vector"], mancha.inputs["Vector"])
    corte = nodo(nt, "ShaderNodeValToRGB", -600, 200)
    corte.color_ramp.interpolation = 'CONSTANT'
    e = corte.color_ramp.elements
    e[0].position = 0.0; e[0].color = (0, 0, 0, 1)
    e[1].position = 0.62; e[1].color = (0.5, 0.5, 0.5, 1)
    x = e.new(0.645); x.color = (1, 1, 1, 1)
    L(mancha.outputs["Fac"], corte.inputs["Fac"])
    # tonos del óxido con grano
    grano = nodo(nt, "ShaderNodeTexNoise", -900, -150)
    grano.inputs["Scale"].default_value = 0.9
    grano.inputs["Detail"].default_value = 8.0
    L(attr.outputs["Vector"], grano.inputs["Vector"])
    tonos = nodo(nt, "ShaderNodeValToRGB", -600, -150)
    tonos.color_ramp.interpolation = 'CONSTANT'
    t = tonos.color_ramp.elements
    t[0].position = 0.0; t[0].color = (0.17, 0.06, 0.022, 1)
    t[1].position = 0.45; t[1].color = (0.33, 0.12, 0.035, 1)
    t.new(0.55).color = (0.55, 0.23, 0.06, 1)
    t.new(0.64).color = (0.70, 0.40, 0.13, 1)
    L(grano.outputs["Fac"], tonos.inputs["Fac"])
    # máscaras: orilla naranja (gris) y óxido (blanco)
    sep = nodo(nt, "ShaderNodeSeparateColor", -350, 200)
    L(corte.outputs["Color"], sep.inputs["Color"])
    oxido = nodo(nt, "ShaderNodeMath", -150, 260, operation='GREATER_THAN'); oxido.inputs[1].default_value = 0.75
    orilla = nodo(nt, "ShaderNodeMath", -150, 120, operation='GREATER_THAN'); orilla.inputs[1].default_value = 0.25
    L(sep.outputs[0], oxido.inputs[0]); L(sep.outputs[0], orilla.inputs[0])
    # color: acero → naranja en la orilla → óxido
    c1 = nodo(nt, "ShaderNodeMix", 150, 80, data_type='RGBA')
    c1.inputs["A"].default_value = (0.72, 0.74, 0.78, 1)
    c1.inputs["B"].default_value = (0.62, 0.26, 0.065, 1)
    L(orilla.outputs[0], c1.inputs["Factor"])
    c2 = nodo(nt, "ShaderNodeMix", 400, 80, data_type='RGBA')
    L(c1.outputs["Result"], c2.inputs["A"]); L(tonos.outputs["Color"], c2.inputs["B"]); L(oxido.outputs[0], c2.inputs["Factor"])
    L(c2.outputs["Result"], bsdf.inputs["Base Color"])
    # metal donde no hay óxido
    metal = nodo(nt, "ShaderNodeMath", 400, -120, operation='SUBTRACT'); metal.inputs[0].default_value = 1.0
    L(orilla.outputs[0], metal.inputs[1])
    L(metal.outputs[0], bsdf.inputs["Metallic"])
    # rugosidad: los rayones del personaje en el metal, mate en el óxido
    img = bpy.data.images.get("Fingerprint_Scratches.png")
    rug = nodo(nt, "ShaderNodeMapRange", 650, -250)
    rug.inputs["To Min"].default_value = 0.22; rug.inputs["To Max"].default_value = 0.42
    if img:
        tex = nodo(nt, "ShaderNodeTexImage", 300, -350); tex.image = img
        uv = nodo(nt, "ShaderNodeUVMap", 100, -350)
        L(uv.outputs["UV"], tex.inputs["Vector"])
        L(tex.outputs["Color"], rug.inputs["Value"])
    r2 = nodo(nt, "ShaderNodeMix", 850, -250, data_type='FLOAT')
    r2.inputs["B"].default_value = 0.92
    L(rug.outputs["Result"], r2.inputs["A"]); L(orilla.outputs[0], r2.inputs["Factor"])
    L(r2.outputs["Result"], bsdf.inputs["Roughness"])
    # el óxido levanta: bump del grano
    bump = nodo(nt, "ShaderNodeBump", 850, -450); bump.inputs["Strength"].default_value = 0.25
    hondo = nodo(nt, "ShaderNodeMath", 650, -450, operation='MULTIPLY')
    L(grano.outputs["Fac"], hondo.inputs[0]); L(orilla.outputs[0], hondo.inputs[1])
    L(hondo.outputs[0], bump.inputs["Height"]); L(bump.outputs["Normal"], bsdf.inputs["Normal"])
    L(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return m


def material_simple(m, color, metal, rough, emision=None):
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
    return m


acero = material_metal(bpy.data.materials["Head"])
acero.name = "Cyborg_Acero"
cy = bpy.data.objects["Cyborg"]
for s in cy.material_slots:
    if s.material and s.material.name == "Cyborg_Metal":
        s.material = acero
material_simple(bpy.data.materials["Cyborg_Oscuro"], (0.06, 0.065, 0.075), 1.0, 0.45)
material_simple(bpy.data.materials["Cyborg_Cromo"], (0.9, 0.91, 0.93), 1.0, 0.12)
# rojo, no naranja: con más emisión la vista de Blender lo lleva a amarillo
material_simple(bpy.data.materials["Cyborg_Foco"], (0.6, 0.0, 0.0), 0.0, 0.25, ((1.0, 0.0, 0.0), 3.5))
# el posición de reposo para el óxido, en todas las piezas
for o in bpy.data.objects:
    if o.type == 'MESH' and o.parent == ARM:
        try:
            o.add_rest_position_attribute = True
        except Exception:
            pass
cy.hide_set(False); cy.hide_render = False

# --- la pose idle ---------------------------------------------------------------------------------------------------
sc = bpy.context.scene
ad = ARM.animation_data or ARM.animation_data_create()
idle = bpy.data.actions["Idle"]
ad.action = idle
if len(idle.slots):
    ad.action_slot = idle.slots[0]
sc.frame_set(1)

# --- STL ------------------------------------------------------------------------------------------------------------
dg = bpy.context.evaluated_depsgraph_get()
bm = bmesh.new()
for o in bpy.data.objects:
    if o.type != 'MESH' or o.parent != ARM or o.name == "Egg_EnergyBall" or o.hide_render:
        continue
    oe = o.evaluated_get(dg)
    m = oe.to_mesh()
    m.transform(oe.matrix_world)
    bm.from_mesh(m)
    oe.to_mesh_clear()
zmin = min(v.co.z for v in bm.verts)
# lo más bajo de cada pie: los dos tienen que tocar la base, si no el que queda en el aire no se imprime
pies = {}
for n in ("Egg_Foot_L", "Egg_Foot_R"):
    o = bpy.data.objects.get(n)
    if o:
        oe = o.evaluated_get(dg); m = oe.to_mesh()
        pies[n] = round(min((oe.matrix_world @ v.co).z for v in m.vertices) - zmin, 4)
        oe.to_mesh_clear()
hunde = max(pies.values(), default=0.0) + 0.01   # la base sube hasta meterse 1 mm (a escala) en el pie más alto
xs = [v.co.x for v in bm.verts if v.co.z < zmin + 0.06]; ys = [v.co.y for v in bm.verts if v.co.z < zmin + 0.06]
cx, cy_ = (min(xs) + max(xs)) / 2, (min(ys) + max(ys)) / 2
radio = max(max(xs) - min(xs), max(ys) - min(ys)) * 0.5 + 0.12
# la base: un disco de 4 mm (a escala) con chaflán, metido 1 mm en los pies
alto = 0.04
alto = max(alto, hunde + 0.03)
bmesh.ops.create_cone(bm, cap_ends=True, segments=64, radius1=radio, radius2=radio - 0.01, depth=alto,
                      matrix=Matrix.Translation((cx, cy_, zmin + hunde - alto / 2)))
stl_mesh = bpy.data.meshes.new("SkulleyCyborg_idle")
bm.to_mesh(stl_mesh); bm.free()
stl = bpy.data.objects.new("SkulleyCyborg_idle", stl_mesh)
sc.collection.objects.link(stl)
for o in bpy.context.view_layer.objects:
    o.select_set(False)
stl.select_set(True); bpy.context.view_layer.objects.active = stl
ruta_stl = os.path.join(SALIDA, "SkulleyCyborg_idle.stl")
# metros del mundo → mm a escala 1:10 (Skulley mide 1.86 m: 186 mm)
bpy.ops.wm.stl_export(filepath=ruta_stl, export_selected_objects=True, global_scale=100.0, apply_modifiers=False)
dims = [round(d * 100, 1) for d in stl.dimensions]
bpy.data.objects.remove(stl, do_unlink=True); bpy.data.meshes.remove(stl_mesh)

# --- fotos para la tienda ---------------------------------------------------------------------------------------------
def foto(ruta, objetivo, desde, lente, ancho=1600, alto=1600):
    r = sc.render
    cd = bpy.data.cameras.new("cy_foto"); cd.lens = lente
    cam = bpy.data.objects.new("cy_foto", cd); sc.collection.objects.link(cam)
    mw = ARM.matrix_world
    tgt = mw @ Vector(objetivo); pos = mw @ Vector(desde)
    cam.location = pos; cam.rotation_euler = (tgt - pos).to_track_quat('-Z', 'Y').to_euler()
    antes = (sc.camera, r.resolution_x, r.resolution_y, r.filepath, r.engine)
    sc.camera = cam; r.engine = "BLENDER_EEVEE"; r.resolution_x = ancho; r.resolution_y = alto
    r.resolution_percentage = 100; r.filepath = ruta; r.image_settings.file_format = 'PNG'
    bpy.ops.render.render(write_still=True)
    sc.camera, r.resolution_x, r.resolution_y, r.filepath, r.engine = antes
    bpy.data.objects.remove(cam, do_unlink=True); bpy.data.cameras.remove(cd)

# un fondo neutro que refleja (el acero sin reflejos sale negro)
mundo = sc.world or bpy.data.worlds.new("Mundo"); sc.world = mundo
mundo.use_nodes = True
fondo = mundo.node_tree.nodes.get("Background")
if fondo:
    fondo.inputs["Color"].default_value = (0.32, 0.34, 0.4, 1)
    fondo.inputs["Strength"].default_value = 0.9
# las de cerca apuntan a los huesos ya posados (en el idle la cabeza y la mano no están donde en reposo)
pb = ARM.pose.bones
cab = (pb["head.x"].matrix @ Vector((0, 0, 0))) + Vector((0, -10, 16))
mano = pb["hand.r"].matrix @ Vector((0, 10, 0))
fotos = [
    foto(os.path.join(SALIDA, "foto_frente.png"), (0, 0, 100), (70, -300, 130), 50),
    foto(os.path.join(SALIDA, "foto_cabeza.png"), tuple(cab), tuple(cab + Vector((40, -95, 12))), 55),
    foto(os.path.join(SALIDA, "foto_pinza.png"), tuple(mano), tuple(mano + Vector((-55, -75, 25))), 60),
]

# --- el .blend ------------------------------------------------------------------------------------------------------
for o in list(bpy.data.objects):
    if o.name.startswith("cy_"):
        bpy.data.objects.remove(o, do_unlink=True)
bpy.ops.outliner.orphans_purge(do_recursive=True) if bpy.context.area else None
try:
    bpy.data.orphans_purge(do_recursive=True)
except Exception:
    pass
bpy.ops.file.pack_all()
ruta_blend = os.path.join(SALIDA, "SkulleyCyborg.blend")
bpy.ops.wm.save_as_mainfile(filepath=ruta_blend, copy=True, compress=True)
print("ENTREGA", dict(blend=ruta_blend, stl=ruta_stl, stl_mm=dims, pies_sobre_el_piso_m=pies, cyborg=info.get("triangulos")))
