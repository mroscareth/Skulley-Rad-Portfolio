"""
Propuesta: el torso y la quijada de Mecha-Skulley en hard surface (prop "Mecha") en Character/SkulleyRad.blend.

Pedido de Oscar (2026-12-03): "una propuesta haciendo que la mandíbula y las costillas del skin de Mecha-Skulley se
vean más mecha. Puedes reemplazar el torso completo y usar técnica de hard surface, solo que siga manteniendo la idea
de que es un esqueleto". El mismo día: "las costillas individuales no se ven chiditas" (la caja torácica, de una sola
pieza, con dos referencias: un esqueleto robot y un torso de mecha), "la clavícula necesita más personalidad" y, al
verlo en el visor: "pareciera que está rota de algunas partes... podemos hacer un mejor modelo, con biseles, que no
haya filos, sin piezas amontonadas que atraviesan a otras, hay que hacerlo bien".

Reemplaza las dos piezas del cuerpo (Egg_Torax y Egg_Jaw) en el mismo lugar y del mismo tamaño que las de hueso (así
los brazos, la ropa y la mochila siguen cabiendo). Reglas de construcción (lo que falló en la primera versión):
- formas redondeadas con sombreado suave, como el brazo de la Cyborg: cilindros de verdad y cajas con filete. Con el
  toon del sitio cada cara plana de un prisma toma una banda distinta y se ve parchada ("rota").
- todas las orillas redondas; nada de placas delgadas ni chaflanes de un solo lado (quedan como filo). Las placas
  se engruesan con `inflar`: el canto sale de medio círculo. El bisel de Blender no sirve para esto (se recorta solo
  al tamaño de la celda más chica).
- malla limpia: el casco es una rejilla de cuadros con las ranuras hechas en la propia rejilla (sin booleano), con
  grosor y canto redondo (`inflar`).
- nada encimado: lo que se toca es porque una pieza entra en otra a propósito (una barra en su bloque, un diente en
  su quijada, un vástago en su cuerpo); lo que se mueve aparte lleva su hueco. `revisar_propio` lo mide.

Piezas:
- casco (la caja torácica de una pieza): envuelve los tres anillos de hueso, de un lado de la columna, por el frente,
  al otro; oscuro por dentro. Arriba, dos pectorales en relieve (y atrás, dos omóplatos) y el esternón rosa al centro, con tres huecos oscuros;
  a los costados, dos cortes por lado entre las tres costillas de hueso (quedan tres costillas gruesas); al frente,
  abajo, un arco abierto que deja ver la columna. Los pesos se mezclan por altura entre los de los tres anillos.
- columna: un tambor redondo por vértebra, con una ranura alrededor, y fuelles oscuros entre tambor y tambor. En el
  del cuello, dos collarines donde entran los tubos de la nuca.
- hombro (uno por lado, una sola pieza rígida con los pesos de la clavícula de hueso): la clavícula, una barra
  redondeada que entra en el bloque del hombro; encima, un pistón entre dos soportes. Del bloque sale hacia atrás una
  viga, por encima del hombro, a un bloque de atrás del que cuelga con bisagra el omóplato: una placa gruesa con bisel.
- quijada: la misma U, redondeada, con una ranura a los lados, dientes de bloque al frente que se asoman debajo del
  cráneo y un botón de bisagra a cada lado.

En segundo plano (no guarda el .blend):
    blender -b Character/SkulleyRad.blend --python <esta ruta> -- todo fotos <carpeta>

Todo en las coordenadas del armature (cm, z arriba, -y al frente, +x = el lado izquierdo de Skulley), en reposo.
"""
import bpy, bmesh, math, os, sys, json, re
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree

ARM = bpy.data.objects["root"]
NOMBRE = "Mecha"
AQUI = os.path.dirname(os.path.abspath(__file__)) if "__file__" in globals() else None

MATERIALES = (
    ("Mecha_Base", (0.92, 0.45, 0.025), 0.3),
    ("Mecha_Sec", (1.0, 0.08, 0.29), 0.3),
    ("Mecha_Oscuro", (0.03, 0.032, 0.04), 0.45),
    # el líquido verde del tubo del esternón: el sitio lo anima como el de los tubos de la nuca (con su UV a lo largo)
    ("Mecha_Liquido", (0.12, 0.9, 0.3), 0.15),
    # el bisel y el foco de las hombreras, los mismos del ojo robot (Cyborg_Cromo, Cyborg_Foco)
    ("Mecha_Cromo", (0.80, 0.82, 0.86), 0.2),
    ("Mecha_Foco", (1.0, 0.04, 0.02), 0.3),
)
M_BASE, M_SEC, M_OSC, M_LIQ, M_CROMO, M_FOCO = range(6)
M_DE = {"Mecha_Base": M_BASE, "Mecha_Sec": M_SEC, "Mecha_Oscuro": M_OSC, "Mecha_Liquido": M_LIQ, "Mecha_Cromo": M_CROMO, "Mecha_Foco": M_FOCO}

COST_ALTO = 0.95        # medio alto de la banda de cada costilla / radio del tubo de hueso
COST_MARGEN = 0.15      # la cara de afuera, un poco adentro de la del hueso
# --- el casco ----------------------------------------------------------------
# grueso, bisel de las orillas y de los relieves y radio de las esquinas del contorno (cm); dónde acaba atrás (|x| del centro del anillo: adentro de los tambores de la columna, que miden 5.4 de radio. Oscar, 2026-12-04: "necesito que
# el ribcage esté pegado a la columna, que no quede flotando... esto después se va a imprimir en 3D, entonces si las
# piezas quedan pegadas, mejor"); la orilla de arriba (× el
# medio alto de la primera banda: un poco más baja que el hueso, para la clavícula); el arco de enfrente (cuánto sube,
# en fracción del alto, y qué tan ancho, en radianes); las ranuras (dónde en t, de arriba 0 abajo 1; medio alto en cm,
# cuánto se angosta en la punta de enfrente, y de qué ángulo a qué ángulo van, desde el frente y desde el costado
# hacia atrás); el esternón (medio ancho y relieve), sus huecos (dónde en t, medio ancho, medio alto y hondo) y los
# pectorales (de dónde a dónde en t, hasta qué ángulo desde el frente, la separación con el esternón y el relieve);
# `rampa` es el ancho de la pared de cada relieve.
CASCO = dict(
    # todo el casco va rígido con el pecho (Oscar, 2026-12-04: "que el tórax no se deforme como si fuera plástico, se
    # supone que es un metal rígido"): con los pesos mezclados de las tres costillas de hueso se doblaba con la
    # columna; así la columna se mueve por dentro y el casco va de una pieza, como la clavícula y la pierna
    hueso={"spine_03.x": 0.5, "spine_02.x": 0.5},
    # cuánto se mete la orilla de abajo hacia el eje (cm): rígido, el casco ya no se cierra con la chamarra hacia la
    # cintura al caminar y sus esquinas de abajo se salían 1.3 cm
    abajo_mete=1.7, abajo_largo=5.0, abajo_suelta=6.0,
    grueso=3.0, esquina=2.4, atras_x=4.3, arriba=0.8, arco=0.28, arco_ancho=0.85, celda=(0.8, 0.5),
    # dos cortes por lado, entre las tres costillas de hueso (Oscar, 2026-12-04: "que se vea grueso... solo 2 cortes
    # para que las costillas se vean gruesas también")
    ranuras=(0.31, 0.69), ranura_alto=1.15, ranura_punta=1.0, ranura_frente=29, ranura_atras=50,
    # el medio ancho del esternón (de ahí se apartan los pectorales; ya no lleva relieve propio)
    esternon=(2.4, 0.0),
    # la muesca de la orilla de arriba al centro, como la del esternón de hueso: hondo, hasta dónde va completa y
    # dónde se acaba (cm a cada lado del centro). Las puntas de las barras de la clavícula pasan a 1.3 cm de la orilla
    # y al caminar bajaban hasta 0.7 dentro de ella.
    muesca=(1.4, 2.0, 3.5),
    # el tubo de líquido verde del esternón (Oscar, 2026-12-04: "una especie de tubo con líquido verde fosfo como
    # el de los tubos de la nuca, incrustado, en lugar de los rectángulos"): cuánto casco deja la canaleta abajo de
    # la muesca y arriba del arco (cm), su radio, cuánto sube su centro sobre el casco, la holgura de la canaleta
    # redonda donde va metido (oscura, con la orilla redondeada con `filo`) y los collarines de las puntas (radio,
    # medio largo y cuánto se corren hacia afuera de la canaleta: tapan sus puntas redondas, donde el cambio de color
    # saldría escalonado)
    tubo=dict(margen=1.0, r=1.25, sube=0.15, holgura=0.2, filo=0.45, collarin=(2.0, 0.85, 0.6)),
    pecho=dict(t=(0.075, 0.19), hasta=74, separa=1.3, sale=0.4), rampa=0.8,
    # los omóplatos: dos placas en relieve en la espalda, de qué ángulo a qué ángulo desde el costado hacia atrás
    espalda=dict(t=(0.075, 0.19), de=18, a=50, sale=0.4),
)
# cuántos armónicos lleva la forma de cada anillo de hueso (anillo_costilla)
ARMONICOS = 5
# Las celdas del casco junto a las orillas (cm desde la orilla): el canto redondo de inflar mide 1.5 de radio y
# necesita filas cerca de la orilla para salir redondo; las ranuras, los anillos que les dan la vuelta (qué parte del
# camino de la ranura a la rejilla) y cuánto casco dejan alrededor antes de la rejilla (a lo largo y a lo alto)
BORDE = (0.1, 0.25, 0.45, 0.7, 1.0, 1.4)
ANILLOS_RANURA = (0.0, 0.06, 0.15, 0.28, 0.45, 0.7, 1.0)
MARGEN_RANURA = (1.3, 1.3)
# --- la columna --------------------------------------------------------------
VERT = dict(r=5.4, largo=3.7, filete=0.85, ranura=(0.4, 0.4), fuelle=(3.9, 0.45, 3), seg=28)
TUBO = dict(x=2.4, z=125.0, r=1.25, collarin=(1.36, 2.2, 0.35, 0.5))    # el collarín: radio de adentro, de afuera, lo que se mete y lo que sale
# los tubos de la espalda (Oscar, 2026-12-04: "dos tubos más en la columna, como los de la cabeza, para unir las
# vértebras"; desde la de abajo de la que ya tiene los de la nuca): en C por detrás, cada uno de un tambor al siguiente
# (por su lugar desde abajo), su radio, cuánto sale hacia atrás y el collarín de cada punta (radio, medio largo y dónde
# va su centro desde la cara del tambor)
# Cada punta sale derecha `recto` cm (hasta pasar el collarín: Oscar, 2026-12-04, "que la C sea más pronunciada para que
# la punta del tubo no se meta a los conectores") y de ahí un medio círculo ("la C más redonda").
TUBOS_COLUMNA = dict(pares=((0, 1), (2, 3)), r=1.1, recto=1.95, collarin=(1.6, 0.9, 0.55))
# --- el hombro ---------------------------------------------------------------
# la barra de la clavícula (medio alto y medio hondo junto al esternón y en el hombro), el bloque del hombro (dónde,
# en |x|; sus medios a lo largo, de adelante hacia atrás y alto; el filete), el pistón (dónde van los soportes, en
# fracción de la barra; radios del cuerpo y del vástago)
HOMBRO = dict(
    alto=(1.45, 2.05), hondo=(1.55, 2.25), bloque_x=18.4, bloque=(2.6, 2.8, 2.6), bloque_r=1.0,
    soportes=(0.2, 0.74), soporte=(0.85, 0.7, 1.0), piston_r=(0.62, 0.36),
    # el omóplato, una escápula mecha (Oscar, 2026-12-04: "darle intención, que se vea una pieza chingona mecha";
    # escogió la escápula con espina): la placa (grueso, cuánto de la curva del hueso conserva, su contorno en la
    # espalda, |x| y z: triangular, con el borde junto a la columna, la orilla de arriba y la punta abajo, y cuánto se
    # mete: su parte de abajo entra en la espalda del casco, para imprimirse de una pieza con él); la espina, una cresta
    # en diagonal hasta el bloque de atrás, que hace de acromion (su camino, medio ancho en cada punta y medio alto);
    # la rejilla de ventilación (centro, medios lados y cuántas aletas); el perno que la ancla al casco; y la viga que
    # viene del bloque del hombro (medio ancho y medio alto)
    placa_g=2.6, placa_curva=0.2, placa=((7.2, 111.3), (18.6, 111.6), (19.6, 109.0), (13.6, 98.0), (10.0, 94.8), (6.9, 98.5)), placa_apoyo=1.0,
    placa_mete=1.6, espina=((7.6, 106.6), (13.0, 108.7), (17.6, 110.4)), espina_ancho=(0.55, 1.0), espina_alto=0.75,
    rejilla=((12.7, 104.9), (2.2, 1.2), 4), perno=(10.6, 99.3), viga=(1.6, 1.35),
    # el hombro que une la clavícula con el brazo: la rótula (radio), una bola oscura en la articulación, rígida con
    # la clavícula y metida en su bloque; y la hombrera (radio de afuera, grueso, cuánto abre en grados y filete de
    # su orilla), un casquete sobre la rótula rígido con el brazo (gira con él: el brazo sale de ella por abajo)
    # más grandes y gruesas para que no queden frágiles al imprimir (Oscar, 2026-12-04: "rediseñar los hombros, piezas
    # más grandes... unas rótulas con un centro de luz y picos"): la rótula, el eje que la une al bloque (radio) y la
    # hombrera; en la punta de la hombrera un foco como el ojo robot (radio del lente, radio de afuera del bisel y
    # cuántos tornillos) y alrededor picos como los del mohawk (cuántos, alto, radio de la base, a cuántos grados del
    # foco y qué tanto se abren entre ellos)
    rotula=4.6, eje_rotula=2.8, hombrera=(7.0, 1.8, 64, 0.7),
    # la hombrera va corrida hacia afuera de la articulación, montada en un poste sobre la cabeza del brazo (radio):
    # centrada en ella, su orilla de abajo cortaba el brazo (Oscar, 2026-12-04: "que no se meta al mesh del brazo")
    hombrera_corre=3.0, poste=1.7,
    foco=dict(lente=1.8, bisel=3.1, tornillos=4), picos=dict(n=3, alto=4.0, base=1.15, desde_foco=38, abren=60),
)
# --- la pierna ---------------------------------------------------------------
# La pierna mecha completa (Oscar, 2026-12-04: "hacer una pierna mecha completa... la del lado contrario al brazo
# mecha": la izquierda, +x). Cada tramo: un bastidor rosa (un cilindro de articulación a articulación) y una coraza
# amarilla gruesa de canto redondo que lo envuelve, abierta por detrás. `radio` es el del hueso a lo largo del tramo
# (s de 0 a 1), para que la coraza quede donde la pierna de hueso (los pantalones y las botas siguen cabiendo).
PIERNA = dict(
    cadera=4.9,
    muslo=dict(bastidor=2.4, coraza=(152, 0.17, 0.85), grueso=1.7,
               radio=((0.04, 5.65), (0.11, 5.65), (0.18, 5.25), (0.25, 4.85), (0.32, 4.5), (0.39, 4.2), (0.46, 3.95), (0.54, 4.05),
                      (0.61, 4.25), (0.68, 4.65), (0.75, 5.15), (0.82, 5.45), (0.89, 5.55), (0.96, 5.35))),
    rodilla=(3.7, 4.3), tobillo=(3.3, 0.4),
    espinilla=dict(bastidor=2.0, coraza=(146, 0.105, 0.66), grueso=1.7,
                   radio=((0.04, 4.85), (0.11, 5.35), (0.18, 5.65), (0.25, 4.85), (0.32, 4.45), (0.39, 4.05), (0.46, 4.05), (0.54, 4.45),
                          (0.61, 5.3), (0.68, 5.9)), adelante=((0.1, 0.5), (0.66, 1.3))),
    # el pie (Oscar, 2026-12-04: el de bloque "se ve mordido, necesitamos dejar de hacer chunky shit"): un bastidor
    # delgado de talón a dedos (y, medio ancho, medio alto, altura del centro), una coraza arqueada sobre el empeine
    # (de qué y a qué y, su radio a lo ancho y cuánto más baja que ancha), el tambor del tobillo (radio, medio largo),
    # la bisagra de los dedos y tres dedos (separación, largo del de en medio y de los lados, radio en la base y en
    # la punta)
    pie=((6.0, 2.6, 1.6, 2.5), (4.0, 3.9, 2.0, 2.3), (1.0, 4.8, 2.1, 2.3), (-4.0, 5.4, 1.9, 2.1), (-9.0, 5.9, 1.8, 2.0), (-12.6, 6.1, 1.75, 1.95)),
    empeine=dict(de=-0.6, a=-11.8, radio=6.4, ovalo=0.72, grueso=1.4, bisel=0.5, abre=84),
    tambor_tobillo=(2.7, 5.2), bisagra=(1.9, 6.6),
    dedos=dict(separa=4.5, largo=(9.0, 7.8), radio=(2.0, 1.5), cuello=1.35, abre=0.1),
)
# --- la quijada --------------------------------------------------------------
QUIJADA = dict(dientes=6, ranura=2.6, boton=(2.0, 0.75))


def materiales():
    out = []
    for nombre, color, rough in MATERIALES:
        m = bpy.data.materials.get(nombre) or bpy.data.materials.new(nombre)
        m.use_nodes = True
        bsdf = m.node_tree.nodes.get("Principled BSDF")
        bsdf.inputs["Base Color"].default_value = (*color, 1)
        bsdf.inputs["Roughness"].default_value = rough
        bsdf.inputs["Metallic"].default_value = 0.0
        if nombre == "Mecha_Liquido":
            bsdf.inputs["Emission Color"].default_value = (0.2, 1.0, 0.4, 1)
            bsdf.inputs["Emission Strength"].default_value = 3.0
        if nombre == "Mecha_Foco":
            bsdf.inputs["Emission Color"].default_value = (1.0, 0.06, 0.02, 1)
            bsdf.inputs["Emission Strength"].default_value = 6.0
        m.diffuse_color = (*color, 1)
        out.append(m)
    return out


# ---------------------------------------------------------------- lo que se lee del hueso
def islas(nombre):
    """Las piezas sueltas de un objeto: puntos (armature), pesos promedio normalizados y caja."""
    o = bpy.data.objects[nombre]
    M = ARM.matrix_world.inverted() @ o.matrix_world
    me = o.data
    par = list(range(len(me.vertices)))

    def raiz(i):
        while par[i] != i:
            par[i] = par[par[i]]; i = par[i]
        return i
    for e in me.edges:
        a, b = raiz(e.vertices[0]), raiz(e.vertices[1])
        if a != b:
            par[a] = b
    grupos = {}
    for v in me.vertices:
        grupos.setdefault(raiz(v.index), []).append(v.index)
    nombres = [g.name for g in o.vertex_groups]
    out = []
    for idx in grupos.values():
        pts = [M @ me.vertices[i].co for i in idx]
        pesos = {}
        for i in idx:
            v = me.vertices[i]
            s = sum(g.weight for g in v.groups) or 1.0
            for g in v.groups:
                pesos[nombres[g.group]] = pesos.get(nombres[g.group], 0.0) + g.weight / s
        pesos = {k: w / len(idx) for k, w in pesos.items() if w / len(idx) > 0.01}
        tot = sum(pesos.values())
        pesos = {k: w / tot for k, w in pesos.items()}
        mn = Vector([min(p[k] for p in pts) for k in range(3)])
        mx = Vector([max(p[k] for p in pts) for k in range(3)])
        c = sum(pts, Vector()) / len(pts)
        ancho = mx.x - mn.x
        tipo = "costilla" if ancho > 25 else ("hombro_r" if mx.x < 1 else ("hombro_l" if mn.x > -1 else "vertebra"))
        out.append(dict(pts=pts, pesos=pesos, mn=mn, mx=mx, c=c, tipo=tipo))
    return out


def bvh_isla(isla, nombre):
    """BVH de una pieza suelta (por sus puntos: se rearma con las caras del objeto que caen en ella)."""
    o = bpy.data.objects[nombre]
    M = ARM.matrix_world.inverted() @ o.matrix_world
    me = o.data
    pts = [M @ v.co for v in me.vertices]
    caja_mn, caja_mx = isla["mn"] - Vector((0.01,) * 3), isla["mx"] + Vector((0.01,) * 3)
    dentro = [all(caja_mn[k] <= p[k] <= caja_mx[k] for k in range(3)) for p in pts]
    caras = [list(p.vertices) for p in me.polygons if all(dentro[i] for i in p.vertices)]
    return BVHTree.FromPolygons(pts, caras)


# ---------------------------------------------------------------- utilidades de malla
class Final:
    """Junta las piezas ya horneadas (con sus modificadores aplicados): posiciones, caras, material y pesos por
    vértice, y de qué vértice a qué vértice va cada pieza (para medir traspasos entre ellas)."""

    def __init__(self):
        self.cos, self.caras, self.mats, self.pesos, self.piezas, self.uvs = [], [], [], [], [], []
        self._mats = None

    def agregar(self, bm, pesos, nombre, mods=(), uv=None):
        """`pesos`: un dict hueso -> peso para toda la pieza o una función de la posición. `mods`: funciones que le
        ponen modificadores al objeto temporal (se aplican al evaluarlo). `uv`: función de la posición a (u, v), con
        v alrededor (de 0 a 1: la costura se arregla por cara)."""
        me = bpy.data.meshes.new("mc_tmp")
        bm.to_mesh(me); bm.free()
        for mt in mats_tmp():
            me.materials.append(mt)
        o = bpy.data.objects.new("mc_tmp", me)
        bpy.context.scene.collection.objects.link(o)
        for f in mods:
            f(o)
        dg = bpy.context.evaluated_depsgraph_get()
        oe = o.evaluated_get(dg)
        ev = oe.to_mesh()
        i0 = len(self.cos)
        nombres = [mt.name for mt in ev.materials]
        for v in ev.vertices:
            self.cos.append(v.co.copy())
            self.pesos.append(pesos(v.co) if callable(pesos) else pesos)
        for p in ev.polygons:
            self.caras.append([i0 + i for i in p.vertices])
            self.mats.append(M_DE[nombres[p.material_index]] if p.material_index < len(nombres) else M_BASE)
            if uv:
                q = [uv(self.cos[i0 + i]) for i in p.vertices]
                if max(x[1] for x in q) - min(x[1] for x in q) > 0.5:
                    q = [(a_, b_ + 1.0 if b_ < 0.5 else b_) for a_, b_ in q]
                self.uvs.append(q)
            else:
                self.uvs.append(None)
        self.piezas.append((nombre, i0, len(self.cos)))
        oe.to_mesh_clear()
        bpy.data.objects.remove(o, do_unlink=True)
        bpy.data.meshes.remove(me)


def mats_tmp():
    """los materiales de un objeto temporal, en su orden"""
    return materiales()


def inflar(bm, grueso, radio=None, mat_adentro=None, punta=0.5, suave=0, real=False):
    """Le da grosor (hacia adentro) a una superficie abierta con las normales hacia afuera, con el canto redondo en
    todas sus orillas: cada vértice se engruesa según su distancia a la orilla (un cuarto de círculo de radio
    `radio`, por defecto medio grueso), y el canto se cierra con una banda entre la orilla de afuera y la de adentro
    (`punta`: qué parte del grueso mide esa banda; el resto son los dos hombros redondos). Oscar, 2026-12-04: "no me
    gusta que el rib cage termina en filos... las orillas en ángulo duro, ahí es donde espero un bisel o que esté
    suavizado redondeado". Con el bisel de Blender no salía: se recorta solo al tamaño de la celda más chica de toda
    la malla, así que el bisel "de 0.9" quedaba de unos milímetros. La cara de adentro entera va de `mat_adentro`: el
    cambio de color cae en la orilla de adentro, que es una curva limpia (por distancia salía escalonado).
    El grosor va por la normal suavizada `suave` vueltas: por la normal de cada vértice, donde la cara se curva más
    cerrado que el grueso (arriba del casco, sobre la primera costilla) la de adentro se doblaba sobre sí misma
    (medido: 2,858 pares de triángulos cruzados). Si el bmesh trae las capas "bx", "by", "bz" (dónde estaría cada
    vértice sin relieves), la cara de adentro sigue esa base y no copia los relieves (la canaleta y los pectorales)."""
    import heapq
    r = radio or grueso / 2
    bm.normal_update()
    bm.verts.ensure_lookup_table()
    bm.verts.index_update()
    d = [math.inf] * len(bm.verts)
    cola = []
    for v in bm.verts:
        if v.is_boundary:
            d[v.index] = 0.0
            heapq.heappush(cola, (0.0, v.index))
    while cola:
        dist, i = heapq.heappop(cola)
        if dist > d[i] or dist > r * 1.3:
            continue
        for e in bm.verts[i].link_edges:
            w = e.other_vert(bm.verts[i])
            nd = dist + e.calc_length()
            if nd < d[w.index]:
                d[w.index] = nd
                heapq.heappush(cola, (nd, w.index))
    if real:
        # la distancia de verdad a la orilla (a puntos cada 0.03 de sus aristas), no por el camino de las aristas: por
        # el camino salía de más donde la rejilla no va paralela a la orilla y el canto redondo quedaba ondulado
        from mathutils.kdtree import KDTree
        pts = []
        for e in bm.edges:
            if e.is_boundary:
                a_, b_ = e.verts[0].co, e.verts[1].co
                n_ = max(1, int((b_ - a_).length / 0.03))
                pts += [a_.lerp(b_, k / n_) for k in range(n_)]
        kd = KDTree(len(pts))
        for k, q in enumerate(pts):
            kd.insert(q, k)
        kd.balance()
        for v in bm.verts:
            if d[v.index] < r * 1.3 or not v.is_boundary:
                d[v.index] = 0.0 if v.is_boundary else kd.find(v.co)[2]
    normales = [v.normal.copy() for v in bm.verts]
    vecinos = [[e.other_vert(v).index for e in v.link_edges] for v in bm.verts]
    for _ in range(suave):
        normales = [(normales[i] + sum((normales[j] for j in vecinos[i]), Vector()) / max(1, len(vecinos[i]))).normalized()
                    for i in range(len(normales))]
    medio = grueso / 2
    alto = lambda dist: medio * (punta + (1 - punta) * (math.sqrt(max(0.0, 1 - (1 - dist / r) ** 2)) if dist < r else 1.0))
    caras = [(list(f.verts), f.material_index) for f in bm.faces]
    orillas = [(e.verts[0], e.verts[1], e.link_faces[0].material_index) for e in bm.edges if e.is_boundary]
    adentro = {}
    capas = [bm.verts.layers.float.get(k) for k in ("bx", "by", "bz")]
    con_base = all(c is not None for c in capas)
    for v in list(bm.verts):
        n = normales[v.index]
        h = alto(d[v.index])
        p_ = v.co.copy()
        base = Vector([v[c] for c in capas]) if con_base else p_
        v.co = p_ - n * (medio - h)
        adentro[v] = bm.verts.new(base - n * (medio + h))
    for vs, mat in caras:
        try:
            f = bm.faces.new([adentro[v] for v in reversed(vs)])
        except ValueError:
            continue
        f.material_index = mat if mat_adentro is None else mat_adentro
    if suave:
        # unas pasadas de suavizado a la cara de adentro, lejos de la orilla (quedaban pliegues de décimas de
        # milímetro donde la rejilla de afuera se apretaba)
        orig = list(adentro.keys())
        for _ in range(6):
            nuevos = {}
            for v in orig:
                if d[v.index] < r * 1.2:
                    continue
                vec = [adentro[e.other_vert(v)] for e in v.link_edges if e.other_vert(v) in adentro]
                if vec:
                    c = sum((w.co for w in vec), Vector()) / len(vec)
                    nuevos[v] = adentro[v].co * 0.5 + c * 0.5
            for v, co in nuevos.items():
                adentro[v].co = co
    for v1, v2, mat in orillas:
        try:
            f = bm.faces.new((v1, v2, adentro[v2], adentro[v1]))
        except ValueError:
            continue
        f.material_index = mat
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    hacia_afuera(bm)
    for f in bm.faces:
        f.smooth = True
    return bm


def suavizar(vals, vueltas=2, cerrado=True):
    n = len(vals)
    for _ in range(vueltas):
        nuevo = []
        for i in range(n):
            if cerrado:
                a, b = vals[i - 1], vals[(i + 1) % n]
            else:
                a, b = vals[max(i - 1, 0)], vals[min(i + 1, n - 1)]
            nuevo.append(a * 0.25 + vals[i] * 0.5 + b * 0.25)
        vals = nuevo
    return vals


def catmull(pts, n):
    """n puntos parejos (por largo) sobre la curva de Catmull-Rom que pasa por pts (vectores o números)."""
    ext = [pts[0] * 2 - pts[1]] + list(pts) + [pts[-1] * 2 - pts[-2]]
    densos = []
    for i in range(1, len(ext) - 2):
        p0, p1, p2, p3 = ext[i - 1], ext[i], ext[i + 1], ext[i + 2]
        for j in range(16):
            t = j / 16
            densos.append(0.5 * ((p1 * 2) + (p2 - p0) * t + (p0 * 2 - p1 * 5 + p2 * 4 - p3) * t * t + (p1 * 3 - p0 - p2 * 3 + p3) * t ** 3))
    densos.append(pts[-1])
    largos = [0.0]
    for a, b in zip(densos, densos[1:]):
        largos.append(largos[-1] + ((b - a).length if hasattr(a, "length") else abs(b - a)))
    out = []
    k = 1
    for i in range(n):
        L = largos[-1] * i / (n - 1)
        while k < len(largos) - 1 and largos[k] < L:
            k += 1
        f = (L - largos[k - 1]) / max(largos[k] - largos[k - 1], 1e-9)
        out.append(densos[k - 1] + (densos[k] - densos[k - 1]) * f)
    return out


def interp(vals, n):
    """n valores parejos (por índice) sobre la curva de Catmull-Rom que pasa por vals"""
    m = len(vals)
    out = []
    for i in range(n):
        x = i * (m - 1) / (n - 1)
        k = min(int(x), m - 2)
        t = x - k
        p0, p1, p2, p3 = vals[max(k - 1, 0)], vals[k], vals[k + 1], vals[min(k + 2, m - 1)]
        out.append(0.5 * ((p1 * 2) + (p2 - p0) * t + (p0 * 2 - p1 * 5 + p2 * 4 - p3) * t * t + (p1 * 3 - p0 - p2 * 3 + p3) * t ** 3))
    return out


def por_claves(claves, s):
    """interpola una lista de (s, valor) con una curva suave que pasa por cada clave con la pendiente de sus vecinas
    (Hermite, como Catmull-Rom). Con un suavizado por tramo la pendiente se hacía cero en cada clave y la pieza
    salía abollada (Oscar, 2026-12-04: la pierna "se ve mordida o abollada")."""
    if s <= claves[0][0]:
        return claves[0][1]
    if s >= claves[-1][0]:
        return claves[-1][1]
    n = len(claves)
    i = max(k for k in range(n - 1) if claves[k][0] <= s)

    def pend(k):
        a, b = max(0, k - 1), min(n - 1, k + 1)
        return (claves[b][1] - claves[a][1]) / max(claves[b][0] - claves[a][0], 1e-9)
    (x1, y1), (x2, y2) = claves[i], claves[i + 1]
    h = max(x2 - x1, 1e-9)
    t = (s - x1) / h
    m1, m2 = pend(i) * h, pend(i + 1) * h
    return ((2 * t ** 3 - 3 * t ** 2 + 1) * y1 + (t ** 3 - 2 * t ** 2 + t) * m1 + (-2 * t ** 3 + 3 * t ** 2) * y2
            + (t ** 3 - t ** 2) * m2)


def filetear(pts, radios, n=3):
    """Un perfil [(r, z)] con cada esquina de en medio redondeada con su radio (0: se queda viva)."""
    out = [tuple(pts[0])]
    for i in range(1, len(pts) - 1):
        p0, p1, p2 = Vector(pts[i - 1]), Vector(pts[i]), Vector(pts[i + 1])
        r = radios[i - 1]
        d0, d2 = p0 - p1, p2 - p1
        l0, l2 = d0.length, d2.length
        if r <= 0 or l0 < 1e-6 or l2 < 1e-6:
            out.append(tuple(p1)); continue
        d0 /= l0; d2 /= l2
        ang = d0.angle(d2)
        if ang > math.pi - 1e-3:
            out.append(tuple(p1)); continue
        td = min(r / math.tan(ang / 2), l0 * 0.48, l2 * 0.48)
        rr = td * math.tan(ang / 2)
        a, b = p1 + d0 * td, p1 + d2 * td
        c = p1 + (d0 + d2).normalized() * (rr / math.sin(ang / 2))
        a0 = math.atan2(a.y - c.y, a.x - c.x); a1 = math.atan2(b.y - c.y, b.x - c.x)
        da = (a1 - a0 + math.pi) % (2 * math.pi) - math.pi
        for k in range(n + 1):
            q = a0 + da * k / n
            out.append((c.x + rr * math.cos(q), c.y + rr * math.sin(q)))
    out.append(tuple(pts[-1]))
    return out


def torno(bm, perfil, origen, eje, seg, mat, guia=None, cerrado=False):
    """Sólido de revolución: el perfil [(r, z)] girado alrededor de `eje` desde `origen`. Abierto, empieza y acaba en
    el eje (r = 0); `cerrado`, el perfil es un lazo (un anillo)."""
    eje = eje.normalized()
    u = (guia - eje * guia.dot(eje)).normalized() if guia is not None else eje.orthogonal().normalized()
    v = eje.cross(u)
    filas = []
    for r, z in perfil:
        if r <= 1e-6:
            filas.append([bm.verts.new(origen + eje * z)])
        else:
            filas.append([bm.verts.new(origen + eje * z + (u * math.cos(2 * math.pi * i / seg) + v * math.sin(2 * math.pi * i / seg)) * r) for i in range(seg)])
    pares = list(zip(filas, filas[1:])) + ([(filas[-1], filas[0])] if cerrado else [])
    caras = []
    for a0, a1 in pares:
        if len(a0) == 1 and len(a1) == 1:
            continue
        for i in range(seg):
            j = (i + 1) % seg
            if len(a0) == 1:
                caras.append(bm.faces.new((a0[0], a1[j], a1[i])))
            elif len(a1) == 1:
                caras.append(bm.faces.new((a0[i], a0[j], a1[0])))
            else:
                caras.append(bm.faces.new((a0[i], a0[j], a1[j], a1[i])))
    for f in caras:
        f.material_index = mat; f.smooth = True
    bmesh.ops.recalc_face_normals(bm, faces=caras)
    return caras


def redondeado(a, b, r, n=3):
    """Rectángulo de medios lados a, b con las esquinas de radio r: 4(n+1) puntos, de la esquina de arriba a la
    derecha en contra del reloj (acaba abajo a la derecha: el lado que cierra es el derecho, x = a)."""
    r = max(0.02, min(r, a - 0.01, b - 0.01))
    pts = []
    for cx, cy, a0 in ((a - r, b - r, 0), (-a + r, b - r, 90), (-a + r, -b + r, 180), (a - r, -b + r, 270)):
        for k in range(n + 1):
            q = math.radians(a0 + 90 * k / n)
            pts.append((cx + r * math.cos(q), cy + r * math.sin(q)))
    return pts


def elipse(a, b, n=24, exp=2.5):
    """Una superelipse de medios ejes a, b (con exp 2 es una elipse; más, se acerca al rectángulo): sin caras planas,
    así el brillo del toon no se quiebra sobre ella."""
    pts = []
    for k in range(n):
        q = 2 * math.pi * k / n
        c, s_ = math.cos(q), math.sin(q)
        pts.append((a * math.copysign(abs(c) ** (2 / exp), c), b * math.copysign(abs(s_) ** (2 / exp), s_)))
    return pts


def barrido(bm, marcos, seccion, mat, punta_ini=0.0, punta_fin=0.0, mat_cara=None):
    """Barre una sección por una lista de marcos (centro, tangente, X, Y). `seccion(i, encoge)` da los puntos (x, y)
    del marco i, encogidos lo que se pida; con `punta_*` esa punta se redondea con ese radio (la pieza crece eso) y
    acaba en una tapa plana. `mat_cara(i)`: material de la cara que sale del punto i de la sección."""
    secs = []
    n = len(marcos)

    def puntos(i, enc, corre):
        c, t, X, Y = marcos[i]
        return [c + t * corre + X * x + Y * y for x, y in seccion(i, enc)]
    if punta_ini > 0:
        for k in (3, 2, 1):
            q = math.radians(30 * k)
            secs.append(puntos(0, punta_ini * (1 - math.cos(q)), -punta_ini * math.sin(q)))
    for i in range(n):
        secs.append(puntos(i, 0.0, 0.0))
    if punta_fin > 0:
        for k in (1, 2, 3):
            q = math.radians(30 * k)
            secs.append(puntos(n - 1, punta_fin * (1 - math.cos(q)), punta_fin * math.sin(q)))
    filas = [[bm.verts.new(p) for p in s] for s in secs]
    m = len(filas[0])
    caras = []
    for a0, a1 in zip(filas, filas[1:]):
        for i in range(m):
            j = (i + 1) % m
            f = bm.faces.new((a0[i], a0[j], a1[j], a1[i]))
            f.material_index = mat_cara(i) if mat_cara else mat
            caras.append(f)
    for fila, inv in ((filas[0], True), (filas[-1], False)):
        f = bm.faces.new(list(reversed(fila)) if inv else fila)
        f.material_index = mat
        caras.append(f)
    for f in caras:
        f.smooth = True
    bmesh.ops.recalc_face_normals(bm, faces=caras)
    return caras


def caja_redonda(centro, ejes, medios, radio, mat, seg=3):
    """Una caja con todas las aristas fileteadas, en su propio bmesh (pegar() la junta a otro)."""
    bm = bmesh.new()
    r = bmesh.ops.create_cube(bm, size=2.0)
    u, v, w = ejes
    for vt in r["verts"]:
        x, y, z = vt.co
        vt.co = centro + u * (x * medios[0]) + v * (y * medios[1]) + w * (z * medios[2])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    bmesh.ops.bevel(bm, geom=bm.edges[:], offset=min(radio, min(medios) * 0.9), offset_type='OFFSET', segments=seg, profile=0.5, affect='EDGES')
    for f in bm.faces:
        f.material_index = mat; f.smooth = True
    hacia_afuera(bm)
    return bm


def hacia_afuera(bm):
    """Voltea las caras de un sólido cerrado si quedaron viendo hacia adentro (volumen con signo negativo): con ejes
    zurdos el cubo sale en espejo."""
    vol = 0.0
    for f in bm.faces:
        vs = [l.vert.co for l in f.loops]
        for k in range(1, len(vs) - 1):
            vol += vs[0].dot(vs[k].cross(vs[k + 1]))
    if vol < 0:
        bmesh.ops.reverse_faces(bm, faces=bm.faces[:])


def pegar(destino, origen):
    """Junta el bmesh `origen` dentro de `destino` (y lo libera)."""
    me = bpy.data.meshes.new("mc_pegar")
    origen.to_mesh(me); origen.free()
    destino.from_mesh(me)
    bpy.data.meshes.remove(me)


def espejo(bm):
    """Copia del bmesh del otro lado (x → -x), con las caras volteadas."""
    otro = bm.copy()
    for v in otro.verts:
        v.co.x = -v.co.x
    bmesh.ops.reverse_faces(otro, faces=otro.faces[:])
    return otro


def domo(bm, base, eje, r, alto, mat, seg=12):
    """Un remache: media lenteja sobre `base`, con una faldita que se mete 0.2 en lo que lo carga."""
    perfil = [(0.0, alto)] + [(r * math.sin(math.radians(q)), alto * math.cos(math.radians(q))) for q in (30, 60, 90)] + [(r, -0.2), (0.0, -0.2)]
    return torno(bm, list(reversed(perfil)), base, eje, seg, mat)


def pca_normal(pts):
    c = sum(pts, Vector()) / len(pts)
    m = [[0.0] * 3 for _ in range(3)]
    for p in pts:
        d = p - c
        for i in range(3):
            for j in range(3):
                m[i][j] += d[i] * d[j]
    M = Matrix(m)
    v = Vector((0.0, 0.0, 1.0))
    Mi = (M + Matrix.Identity(3) * 1e-6).inverted()
    for _ in range(40):
        v = (Mi @ v).normalized()
    return c, v


def anillo_costilla(isla):
    """Del anillo de hueso, por ángulo en su plano: centro, radios de adentro y afuera y alto."""
    C, N = pca_normal(isla["pts"])
    if N.z < 0:
        N = -N
    e1 = (Vector((1, 0, 0)) - N * N.x).normalized()
    e2 = N.cross(e1)    # ≈ +y: el ángulo -90° es el frente (-y) y 0° el lado +x
    cuñas = 72
    datos = [[] for _ in range(cuñas)]
    for p in isla["pts"]:
        q = p - C
        a, b, h = q.dot(e1), q.dot(e2), q.dot(N)
        th = math.atan2(b, a)
        k = int((th + math.pi) / (2 * math.pi) * cuñas) % cuñas
        datos[k].append((math.hypot(a, b), h))
    # una cuña sin puntos toma lo de la vecina más cercana que sí tiene
    llenas = [k for k in range(cuñas) if datos[k]]
    datos = [datos[k] if datos[k] else datos[min(llenas, key=lambda j: min(abs(j - k), cuñas - abs(j - k)))] for k in range(cuñas)]
    r_out, r_in, hc, hr = [], [], [], []
    for d in datos:
        r_out.append(max(x[0] for x in d)); r_in.append(min(x[0] for x in d))
        hs = [x[1] for x in d]
        hc.append((max(hs) + min(hs)) / 2); hr.append((max(hs) - min(hs)) / 2)
    radio = [(o - i) / 2 for o, i in zip(r_out, r_in)]
    # Cada medida por ángulo es una serie de Fourier corta y no las cuñas unidas en línea recta (Oscar, 2026-12-04:
    # "se ve mordida o de mala calidad"): el máximo de cada cuña de 5° brinca con la malla del hueso, y unido por
    # tramos rectos dejaba el casco con lomitas y un quiebre cada 5°. Con pocos armónicos es suave y sigue la forma.
    angs = [-math.pi + (k + 0.5) * 2 * math.pi / cuñas for k in range(cuñas)]

    def serie(vals):
        a0 = sum(vals) / cuñas
        co = [(2 / cuñas * sum(v * math.cos(k * a) for v, a in zip(vals, angs)),
               2 / cuñas * sum(v * math.sin(k * a) for v, a in zip(vals, angs))) for k in range(1, ARMONICOS + 1)]
        return lambda th: a0 + sum(ca * math.cos(k * th) + sb * math.sin(k * th) for k, (ca, sb) in enumerate(co, 1))
    f_out, f_radio, f_hc = serie(r_out), serie(radio), serie(hc)

    def en(th):
        """las medidas del anillo en el ángulo th"""
        return dict(r_out=f_out(th), radio=f_radio(th), hc=f_hc(th))

    def punto(th, radial, h):
        return C + (e1 * math.cos(th) + e2 * math.sin(th)) * radial + N * h

    return dict(C=C, N=N, e1=e1, e2=e2, en=en, punto=punto)


# ---------------------------------------------------------------- el casco
def casco(F, islas_cost):
    """La caja torácica de una pieza: una rejilla de cuadros sobre la superficie que envuelve los tres anillos de
    hueso (θ alrededor, t de arriba abajo), con los relieves (esternón, pectorales, huecos) como altura sobre ella y
    las ranuras y el arco como celdas que no se hacen, con la orilla llevada a su contorno. Grosor y bisel, con
    modificadores. Regresa las funciones de la superficie (para lo que se monta encima)."""
    C = CASCO
    anillos = [anillo_costilla(i) for i in islas_cost]       # de arriba abajo
    frente = -math.pi / 2
    rad = math.radians

    def corte(A, th0, th1, x_obj):
        cx = lambda th: abs(A["punto"](th, A["en"](th)["r_out"] - A["en"](th)["radio"], A["en"](th)["hc"]).x)
        for _ in range(40):
            tm = (th0 + th1) / 2
            if (cx(tm) - x_obj) * (cx(th0) - x_obj) <= 0:
                th1 = tm
            else:
                th0 = tm
        return (th0 + th1) / 2
    th_der = sum(corte(A, 0.0, math.pi / 2, C["atras_x"]) for A in anillos) / len(anillos)
    th_izq = sum(corte(A, math.pi, math.pi / 2, C["atras_x"]) for A in anillos) / len(anillos) - 2 * math.pi

    cache = {}

    def perfil(th):
        """La cara de afuera de arriba (t = 0) abajo (t = 1): la curva por la orilla de arriba de la primera banda,
        el centro de cada banda y la orilla de abajo de la última, remuestreada pareja por largo."""
        clave = round(th, 5)
        if clave in cache:
            return cache[clave]
        cps = []
        for k, A in enumerate(anillos):
            d = A["en"](th)
            a = d["radio"] * COST_ALTO
            ro = d["r_out"] - COST_MARGEN
            if k == 0:
                cps.append(A["punto"](th, ro - 0.5, d["hc"] + a * C["arriba"]))
            cps.append(A["punto"](th, ro, d["hc"]))
            if k == len(anillos) - 1:
                # sin meterse: la orilla de abajo se mete hacia el eje en S, siguiendo la orilla de verdad
                cps.append(A["punto"](th, ro, d["hc"] - a))
        ext = [cps[0] * 2 - cps[1]] + cps + [cps[-1] * 2 - cps[-2]]
        densos = []
        for i in range(1, len(ext) - 2):
            p0, p1, p2, p3 = ext[i - 1], ext[i], ext[i + 1], ext[i + 2]
            # puntos finos: entre uno y otro la superficie va en línea recta, y cada 0.6 cm se notaba como una banda
            for j in range(48):
                t = j / 48
                densos.append(0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (-p0 + 3 * p1 - 3 * p2 + p3) * t ** 3))
        densos.append(cps[-1])
        largos = [0.0]
        for a, b in zip(densos, densos[1:]):
            largos.append(largos[-1] + (b - a).length)
        cache[clave] = (densos, largos)
        return cache[clave]

    def S0(th, t):
        densos, largos = perfil(th)
        L = max(0.0, min(1.0, t)) * largos[-1]
        lo, hi = 0, len(largos) - 1
        while hi - lo > 1:
            m = (lo + hi) // 2
            if largos[m] < L:
                lo = m
            else:
                hi = m
        f = (L - largos[lo]) / max(largos[hi] - largos[lo], 1e-9)
        return densos[lo].lerp(densos[hi], f)

    def largo(th):
        return perfil(th)[1][-1]

    def S(th, t):
        """la cara de afuera, con la orilla de abajo metida hacia el eje (`abajo_mete`) en los últimos `abajo_largo` cm
        antes de la orilla de verdad (la de t_abajo: con el arco y las esquinas). Fija en t, la esquina redonda la
        cortaba a medias y quedaba una mancha; al frente, donde el arco ya quitó esa parte, no se mete. El doblez va
        en 5 cm: en 3, su curva era más cerrada que el grueso del casco y la cara de adentro se plegaba."""
        p = S0(th, t)
        u = (t_abajo(th) - t) * largo(th)
        if u >= C["abajo_largo"]:
            return p
        A = anillos[-1]
        g = (1 - max(0.0, u) / C["abajo_largo"]) ** 2
        # y se apaga antes de las esquinas redondas de atrás: siguiendo la esquina, el doblez daba la vuelta en dos
        # centímetros y la malla se plegaba
        du = min(abs(th - th_izq) * R_fin[th_izq], abs(th - th_der) * R_fin[th_der]) - RHO
        x = max(0.0, min(1.0, du / C["abajo_suelta"]))
        return p - (A["e1"] * math.cos(th) + A["e2"] * math.sin(th)) * C["abajo_mete"] * (1 - f_arco(th)) * g * x * x * (3 - 2 * x)

    def normal(th, t):
        e = 0.006
        a = S(th + e, t) - S(th - e, t)
        b = S(th, min(1.0, t + e)) - S(th, max(0.0, t - e))
        n = a.cross(b).normalized()
        A = anillos[0]
        radial = A["e1"] * math.cos(th) + A["e2"] * math.sin(th)
        return n if n.dot(radial) > 0 else -n

    cache_r = {}

    def radio(th, t):
        clave = (round(th, 3), round(t, 1))
        if clave not in cache_r:
            e = 0.01
            cache_r[clave] = (S0(th + e, t) - S0(th - e, t)).length / (2 * e)
        return cache_r[clave]

    def f_arco(th):
        f = max(0.0, 1.0 - abs(th - frente) / C["arco_ancho"])
        return f * f * (3 - 2 * f)

    def t_fin(th):
        return 1.0 - C["arco"] * f_arco(th)

    assert all(h in ARM.data.bones for h in C["hueso"]), C["hueso"]
    rigido = dict(C["hueso"])

    def peso_en(p):
        """rígido con el pecho (ver CASCO["hueso"])"""
        return rigido

    # --- los relieves: esternón, pectorales y huecos
    W = C["rampa"]
    Lref = largo(0.0)
    Lf = largo(frente)
    Rf = radio(frente, 0.3)
    d_est = C["esternon"][0] / Rf
    tb = C["tubo"]
    # la canaleta: un medio cilindro alrededor del tubo (radio rc, su centro `sube` sobre el casco) con la orilla
    # redondeada por un círculo de radio rf tangente a la canaleta y a la cara del casco; alto según la distancia d
    # (cm sobre la superficie) al segmento del tubo
    rc, cc, rf = tb["r"] + tb["holgura"], tb["sube"], tb["filo"]
    d_labio = math.sqrt((rc + rf) ** 2 - (cc + rf) ** 2)
    d_tang = d_labio * rc / (rc + rf)
    d_can = d_labio / Rf
    # de dónde a dónde va derecho el tubo (en t), con `margen` de casco abajo de la muesca y arriba del arco
    tt = ((C["muesca"][0] + tb["margen"] + d_labio) / Lf, t_fin(frente) - (tb["margen"] + d_labio) / Lf)

    def hondo_canal(d):
        if d >= d_labio:
            return 0.0
        if d >= d_tang:
            return -rf + math.sqrt(max(0.0, rf * rf - (d - d_labio) ** 2))
        return cc - math.sqrt(max(0.0, rc * rc - d * d))

    def d_canal(th, t):
        du = (th - frente) * Rf
        a = t * Lf
        dv = max(0.0, tt[0] * Lf - a, a - tt[1] * Lf)
        return math.hypot(du, dv)
    pe = C["pecho"]
    d_sep = pe["separa"] / Rf
    pechos = [(frente + d_est + d_sep, frente + rad(pe["hasta"])), (frente - rad(pe["hasta"]), frente - d_est - d_sep)]
    es = C["espalda"]
    espaldas = [(rad(es["de"]), rad(es["a"])), (-math.pi - rad(es["a"]), -math.pi - rad(es["de"]))]

    def rampa1(x):
        # suave en las dos puntas (en rampa recta, sus quiebres se marcaban como líneas)
        x = max(0.0, min(1.0, x + 0.5))
        return x * x * (3 - 2 * x)

    def meseta(th, t, th0, th1, t0, t1):
        R, L = radio(th, max(0.05, min(0.95, t))), largo(th)
        # el producto y no el mínimo: la esquina sale redonda (con el mínimo hacía esquina viva y ahí la malla se doblaba)
        return rampa1((th - th0) * R / W) * rampa1((th1 - th) * R / W) * rampa1((t - t0) * L / W) * rampa1((t1 - t) * L / W)

    def relieve(th, t):
        o = 0.0
        if abs(th - frente) < d_can + 0.05:
            o += hondo_canal(d_canal(th, t))
        for a, b in pechos:
            if a - 0.1 < th < b + 0.1:
                o += pe["sale"] * meseta(th, t, a, b, pe["t"][0], pe["t"][1])
        for a, b in espaldas:
            if a - 0.1 < th < b + 0.1:
                o += es["sale"] * meseta(th, t, a, b, es["t"][0], es["t"][1])
        return o

    def material(th, t):
        if abs(th - frente) < d_can and d_canal(th, t) < d_tang + 0.1:
            return M_OSC
        return M_BASE

    # --- las ranuras
    HH, punta = C["ranura_alto"], C["ranura_punta"]
    dt = (HH / 2) / Lref
    ranuras = []
    for lado in (1, -1):
        th_f = frente + lado * rad(C["ranura_frente"])
        th_b = rad(C["ranura_atras"]) if lado == 1 else rad(180 - C["ranura_atras"]) - 2 * math.pi
        for tc in C["ranuras"]:
            R = radio((th_f + th_b) / 2, tc)
            ranuras.append(dict(tc=tc, th_f=th_f, th_b=th_b, arco=R * abs(th_b - th_f)))

    def medio_alto(rn, th):
        """el medio alto de la ranura en ese ángulo (cm): se angosta hacia enfrente y las puntas son redondas,
        truncadas a 0.15 de su radio; y si el ángulo cae dentro de la ranura"""
        s = (th - rn["th_f"]) / (rn["th_b"] - rn["th_f"])
        s_a = 0.15 * HH * punta / rn["arco"]
        s_b = 1 - 0.15 * HH / rn["arco"]
        dentro = s_a < s < s_b
        s = max(s_a, min(s_b, s))
        hh = HH * (punta + (1 - punta) * s)
        d = min(s, 1 - s) * rn["arco"]
        if d < hh:
            hh *= math.sqrt(max(0.0, 1 - (1 - d / hh) ** 2))
        return hh, dentro

    # --- las esquinas del contorno (donde el casco acaba atrás), redondas
    RHO = C["esquina"]
    R_fin = {th_izq: radio(th_izq, 0.5), th_der: radio(th_der, 0.5)}

    def muesca(th):
        """cuánto baja la orilla de arriba al centro (la muesca del esternón), en t"""
        D, w0, w1 = C["muesca"]
        du = abs(th - frente) * Rf
        if du >= w1:
            return 0.0
        f = max(0.0, (du - w0) / (w1 - w0))
        return D * (1 - f * f * (3 - 2 * f)) / largo(th)

    def t_esquina(th):
        """cuánto baja (o sube) la orilla en ese ángulo por la esquina redonda, en t; 0 lejos de las puntas"""
        fin = th_izq if abs(th - th_izq) < abs(th - th_der) else th_der
        du = abs(th - fin) * R_fin[fin]
        if du >= RHO:
            return 0.0
        return (RHO - math.sqrt(max(0.0, RHO * RHO - (RHO - du) ** 2))) / largo(th)

    # --- la rejilla. Cada columna (un ángulo) va de su orilla de arriba (la muesca, las esquinas) a la de abajo (el
    # arco, las esquinas) repartida igual, así la orilla sale de la rejilla misma; y cada ranura es un hueco con
    # anillos de cuadros que le dan la vuelta, de su contorno a un rectángulo de la rejilla (Oscar, 2026-12-04: la malla
    # "se ve mordida o de mala calidad... necesitamos que este archivo sea TOP en topología"). Antes la orilla se
    # pegaba celda por celda a los contornos y las astillas se colapsaban: quedaban triángulos, polos y caras
    # torcidas en las puntas de las ranuras, la muesca y las esquinas.
    def t_arriba(th):
        return max(muesca(th), t_esquina(th))

    def t_abajo(th):
        return min(t_fin(th), 1.0 - t_esquina(th))

    def T(th, s):
        a = t_arriba(th)
        return a + (t_abajo(th) - a) * s

    def mezclar(base, extra, minimo):
        # las líneas extra que caen casi juntas se funden en su promedio: dos casi encimadas dejaban una fila de
        # celdas delgadísimas que el grosor doblaba, y quedarse con una sola corría la orilla de un relieve
        grupos = []
        for x in sorted(extra):
            if grupos and x - grupos[-1][-1] < minimo * 0.5:
                grupos[-1].append(x)
            else:
                grupos.append([x])
        limpio = [sum(g) / len(g) for g in grupos]
        out = list(limpio)
        for b in base:
            if all(abs(b - f) > minimo for f in limpio):
                out.append(b)
        return sorted(out)
    NC = round(abs(th_der - th_izq) * radio(0.0, 0.5) / C["celda"][0])
    NR = round(Lref / C["celda"][1])
    extra_th = [frente]
    # la canaleta: líneas cada 0.25 cm a lo ancho, y una justo donde cambia de color
    for sg in (1, -1):
        extra_th += [frente + sg * k * 0.25 / Rf for k in range(1, 9)] + [frente + sg * (d_tang + 0.1) / Rf]
    for a, b in pechos + espaldas:
        for x in (a, b):
            w = W / radio(x, 0.17)
            extra_th += [x - w / 2, x + w / 2]
    # las esquinas: columnas parejas por el cuarto de círculo (cada 15°), que también quedan pegadas a la orilla de atrás
    for fin, sg in ((th_izq, 1), (th_der, -1)):
        for k in range(1, 7):
            extra_th.append(fin + sg * RHO * (1 - math.cos(k * math.pi / 12)) / R_fin[fin])
    ths = mezclar([th_izq + (th_der - th_izq) * i / NC for i in range(NC + 1)], extra_th, 0.3 / 14.0)
    ths = [x for x in ths if th_izq - 1e-9 <= x <= th_der + 1e-9]
    ths[0], ths[-1] = th_izq, th_der
    a_f, b_f = t_arriba(frente), t_abajo(frente)
    extra_s = [d / Lref for d in BORDE] + [1 - d / Lref for d in BORDE]
    w_t = W / Lref
    for q in (pe["t"][0], pe["t"][1], es["t"][0], es["t"][1]):
        extra_s += [q - w_t / 2, q + w_t / 2]
    for q, sg in ((tt[0], -1), (tt[1], 1)):
        extra_s += [(q + sg * k * 0.25 / Lf - a_f) / (b_f - a_f) for k in range(0, 9)]
    ss = mezclar([j / NR for j in range(NR + 1)], [x for x in extra_s if 0 < x < 1], 0.25 / Lref)
    ss[0], ss[-1] = 0.0, 1.0
    ni, nj = len(ths), len(ss)

    # --- las ranuras: su caja en la rejilla y su contorno
    cajas = []
    for rn in ranuras:
        lo, hi = min(rn["th_f"], rn["th_b"]), max(rn["th_f"], rn["th_b"])
        Rc = radio((lo + hi) / 2, rn["tc"])
        i0 = max(i for i in range(ni) if ths[i] <= lo - MARGEN_RANURA[0] / Rc)
        i1 = min(i for i in range(ni) if ths[i] >= hi + MARGEN_RANURA[0] / Rc)
        assert 0 < i0 and i1 < ni - 1, ("la caja de la ranura toca la orilla", i0, i1, ni)
        arriba = rn["tc"] - (HH + MARGEN_RANURA[1]) / Lref
        abajo = rn["tc"] + (HH + MARGEN_RANURA[1]) / Lref
        j0 = min(max(j for j in range(nj) if T(ths[i], ss[j]) <= arriba) for i in range(i0, i1 + 1))
        j1 = max(min(j for j in range(nj) if T(ths[i], ss[j]) >= abajo) for i in range(i0, i1 + 1))
        assert 2 <= j0 and j1 <= nj - 3, ("la caja de la ranura toca la orilla", j0, j1, nj)
        assert all(T(ths[i], ss[j0]) < rn["tc"] - HH / largo(ths[i]) and T(ths[i], ss[j1]) > rn["tc"] + HH / largo(ths[i]) for i in range(i0, i1 + 1)), "la caja no cabe"
        # el contorno: dos tramos derechos (arriba y abajo) y dos puntas de medio círculo exacto, en cm sobre el
        # casco. Las esquinas de la caja van a donde empieza cada punta.
        Rr, Lr = radio((lo + hi) / 2, rn["tc"]), largo((lo + hi) / 2)
        h_lo = HH * (punta if rn["th_f"] < rn["th_b"] else 1.0)
        h_hi = HH * (1.0 if rn["th_f"] < rn["th_b"] else punta)
        ka, kb = lo + h_lo / Rr, hi - h_hi / Rr
        hh_en = lambda th: h_lo + (h_hi - h_lo) * (th - ka) / (kb - ka)
        nd = 120
        arriba_c = [(ka + (kb - ka) * k / nd, rn["tc"] - hh_en(ka + (kb - ka) * k / nd) / Lr) for k in range(nd + 1)]
        abajo_c = [(th, rn["tc"] + hh_en(th) / Lr) for th, _ in reversed(arriba_c)]
        semi = lambda cx, h, a0, a1: [(cx + h * math.cos(a0 + (a1 - a0) * k / 60) / Rr, rn["tc"] + h * math.sin(a0 + (a1 - a0) * k / 60) / Lr) for k in range(61)]
        punta_b = semi(kb, h_hi, -math.pi / 2, math.pi / 2)
        punta_a = semi(ka, h_lo, math.pi / 2, 3 * math.pi / 2)
        cajas.append(dict(rn=rn, i0=i0, i1=i1, j0=j0, j1=j1, tramos=(arriba_c, punta_b, abajo_c, punta_a)))
    for a in range(len(cajas)):
        for b in range(a + 1, len(cajas)):
            A, B = cajas[a], cajas[b]
            assert A["i1"] <= B["i0"] or B["i1"] <= A["i0"] or A["j1"] <= B["j0"] or B["j1"] <= A["j0"], "dos cajas se enciman"

    def en_caja(i, j):
        """el vértice (i, j) queda adentro de una caja (no su orilla)"""
        return any(c["i0"] < i < c["i1"] and c["j0"] < j < c["j1"] for c in cajas)

    def celda_en_caja(i, j):
        return any(c["i0"] <= i < c["i1"] and c["j0"] <= j < c["j1"] for c in cajas)

    # --- los vértices
    bm = bmesh.new()
    capas = [bm.verts.layers.float.new(k) for k in ("bx", "by", "bz")]
    param = {}

    def vert(th, t):
        base = S(th, t)
        v = bm.verts.new(base + normal(th, t) * relieve(th, t))
        for c, x in zip(capas, base):
            v[c] = x
        param[v] = (th, t)
        return v
    V = [[None] * nj for _ in range(ni)]
    for i in range(ni):
        for j in range(nj):
            if not en_caja(i, j):
                V[i][j] = vert(ths[i], T(ths[i], ss[j]))
    for i in range(ni - 1):
        for j in range(nj - 1):
            if not celda_en_caja(i, j):
                bm.faces.new((V[i][j], V[i + 1][j], V[i + 1][j + 1], V[i][j + 1]))

    def metrico(p, q, Rm, Lm):
        return math.hypot((p[0] - q[0]) * Rm, (p[1] - q[1]) * Lm)

    def repartir(pol, n, Rm, Lm):
        """n + 1 puntos sobre la polilínea, parejos por largo (incluye las dos puntas)"""
        acc = [0.0]
        for p, q in zip(pol, pol[1:]):
            acc.append(acc[-1] + metrico(p, q, Rm, Lm))
        out = []
        for k in range(n + 1):
            L = acc[-1] * k / n
            m = max(0, min(len(acc) - 2, next((x for x in range(len(acc) - 1) if acc[x + 1] >= L), len(acc) - 2)))
            f = (L - acc[m]) / max(acc[m + 1] - acc[m], 1e-12)
            out.append((pol[m][0] + (pol[m + 1][0] - pol[m][0]) * f, pol[m][1] + (pol[m + 1][1] - pol[m][1]) * f))
        return out
    for c in cajas:
        i0, i1, j0, j1 = c["i0"], c["i1"], c["j0"], c["j1"]
        # la orilla de la caja en el mismo sentido que el contorno: arriba (j0) en θ creciente, el lado de θ alto
        # bajando, abajo de regreso y el lado de θ bajo subiendo
        lados = ([(i, j0) for i in range(i0, i1 + 1)], [(i1, j) for j in range(j0, j1 + 1)],
                 [(i, j1) for i in range(i1, i0 - 1, -1)], [(i0, j) for j in range(j1, j0 - 1, -1)])
        Rm, Lm = radio((ths[i0] + ths[i1]) / 2, c["rn"]["tc"]), largo((ths[i0] + ths[i1]) / 2)
        afuera, contorno = [], []
        for lado, tramo in zip(lados, c["tramos"]):
            # cada nodo de la caja va al punto del tramo que le toca por su lugar a lo largo del lado
            pl = [(ths[i], T(ths[i], ss[j])) for i, j in lado]
            acc = [0.0]
            for p, q in zip(pl, pl[1:]):
                acc.append(acc[-1] + metrico(p, q, Rm, Lm))
            fino = repartir(tramo, 400, Rm, Lm)
            for k, (i, j) in enumerate(lado[:-1]):
                afuera.append(V[i][j])
                contorno.append(fino[round(400 * acc[k] / acc[-1])])
        n = len(afuera)
        # los anillos, en (θ, t): del contorno a la caja en línea recta y luego relajados (cada punto hacia el
        # promedio de sus cuatro vecinos, medido en cm), con el contorno y la caja quietos: en las esquinas de la caja
        # las líneas rectas se abanicaban y dejaban un pliegue. Los dos primeros anillos, pegados al contorno, no se
        # relajan: jalados por sus vecinos de al lado se metían al hueco en las puntas
        P = []
        for f in ANILLOS_RANURA:
            P.append([(contorno[k][0] + (param[afuera[k]][0] - contorno[k][0]) * f,
                       contorno[k][1] + (param[afuera[k]][1] - contorno[k][1]) * f) for k in range(n)])
        for _ in range(40):
            for a in range(3, len(P) - 1):
                fila = P[a]
                nueva = []
                for k in range(n):
                    vec = (P[a - 1][k], P[a + 1][k], fila[(k - 1) % n], fila[(k + 1) % n])
                    # los de arriba y abajo pesan más: así los anillos no se juntan ni se separan de su lugar
                    w = (2.0, 2.0, 1.0, 1.0)
                    nueva.append((sum(x[0] * wi for x, wi in zip(vec, w)) / 6, sum(x[1] * wi for x, wi in zip(vec, w)) / 6))
                P[a] = [(o[0] * 0.5 + q[0] * 0.5, o[1] * 0.5 + q[1] * 0.5) for o, q in zip(fila, nueva)]
        anillos_v = [[vert(*p) for p in fila] for fila in P[:-1]] + [afuera]
        for a in range(len(anillos_v) - 1):
            I, O = anillos_v[a], anillos_v[a + 1]
            for k in range(n):
                bm.faces.new((O[k], O[(k + 1) % n], I[(k + 1) % n], I[k]))
    for f in bm.faces:
        ps = [param[v] for v in f.verts]
        f.material_index = material(sum(p[0] for p in ps) / len(ps), sum(p[1] for p in ps) / len(ps))
        f.smooth = True
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    # que las normales salgan (el grosor va hacia adentro)
    bm.faces.ensure_lookup_table()
    f0 = min(bm.faces, key=lambda f: abs(f.calc_center_median().y - anillos[1]["C"].y) - abs(f.calc_center_median().x))
    c0 = f0.calc_center_median()
    if f0.normal.dot(Vector((c0.x, 0, 0))) < 0:
        bmesh.ops.reverse_faces(bm, faces=bm.faces[:])
    bm.normal_update()
    malas = [f for f in bm.faces if any(f.normal.dot(g.normal) < 0.3 for e in f.edges for g in e.link_faces if g is not f)]
    assert not malas, f"{len(malas)} caras del casco volteadas contra su vecina: " + str([(tuple(round(x, 1) for x in f.calc_center_median()), tuple(round(x, 3) for x in param[f.verts[0]])) for f in malas])
    n_caras = len(bm.faces)

    # la cara de adentro del color del casco (Oscar, 2026-12-04: oscura, por la muesca y el arco se veía negra la de
    # atrás: "unas partes negras en el esternón, arriba y abajo, que no deberían de ir")
    inflar(bm, C["grueso"], mat_adentro=M_BASE, suave=140, real=True)
    F.agregar(bm, peso_en, "casco")

    # el tubo de líquido verde, metido en su canal del esternón, con un collarín oscuro en cada punta
    NT = 30
    cr, cl, corre = tb["collarin"]
    t_ini, t_fin_t = tt[0] - corre / Lf, tt[1] + corre / Lf
    cen = []
    for i in range(NT):
        t = t_ini + (t_fin_t - t_ini) * i / (NT - 1)
        cen.append(S(frente, t) + normal(frente, t) * tb["sube"])
    largos_t = [0.0]
    for a_, b_ in zip(cen, cen[1:]):
        largos_t.append(largos_t[-1] + (b_ - a_).length)
    marcos_t = []
    for i, c in enumerate(cen):
        tg = (cen[min(i + 1, NT - 1)] - cen[max(i - 1, 0)]).normalized()
        t = t_ini + (t_fin_t - t_ini) * i / (NT - 1)
        nr = normal(frente, t)
        nr = (nr - tg * nr.dot(tg)).normalized()
        marcos_t.append((c, tg, tg.cross(nr).normalized(), nr))
    rt = tb["r"]
    bm = bmesh.new()
    barrido(bm, marcos_t, lambda i, enc: [(rt * math.cos(2 * math.pi * k / 16), rt * math.sin(2 * math.pi * k / 16)) for k in range(16)], M_LIQ)

    def uv_tubo(co):
        i = min(range(NT), key=lambda j: (cen[j] - co).length_squared)
        c, tg, lx, ny = marcos_t[i]
        dq = co - c
        u = (largos_t[i] + dq.dot(tg)) / largos_t[-1]
        return (max(0.0, min(1.0, u)), (math.atan2(dq.dot(ny), dq.dot(lx)) / (2 * math.pi)) % 1.0)
    F.agregar(bm, peso_en, "tubo_pecho", uv=uv_tubo)
    bm = bmesh.new()
    for i in (0, NT - 1):
        c, tg, lx, ny = marcos_t[i]
        # un collarín con una ranura oscura alrededor, para que se lea como pieza y no como tapa
        torno(bm, filetear([(0, -cl), (cr, -cl), (cr, -0.18), (cr - 0.2, -0.12), (cr - 0.2, 0.12), (cr, 0.18), (cr, cl), (0, cl)],
                           [0.45, 0.06, 0.04, 0.04, 0.06, 0.45]), c, tg, 28, M_SEC)
    F.agregar(bm, peso_en, "collarines_pecho")

    # dos remaches oscuros en cada pectoral y en cada omóplato
    bm = bmesh.new()
    for a, b in espaldas:
        for th in (a + 1.2 / radio(a, 0.15), b - 1.2 / radio(b, 0.15)):
            t = es["t"][0] + 1.0 / Lref
            n = normal(th, t)
            domo(bm, S(th, t) + n * relieve(th, t), n, 0.5, 0.3, M_OSC)
    for a, b in pechos:
        adentro, afuera = (a, b) if abs(a - frente) < abs(b - frente) else (b, a)
        sg = 1 if afuera > adentro else -1
        for th, t in ((adentro + sg * 1.1 / Rf, pe["t"][0] + 1.0 / Lf), (afuera - sg * 1.3 / radio(afuera, 0.15), pe["t"][0] + 1.0 / Lref)):
            n = normal(th, t)
            domo(bm, S(th, t) + n * relieve(th, t), n, 0.5, 0.3, M_OSC)
    F.agregar(bm, peso_en, "remaches")
    # al frente, en cm desde la orilla de arriba: el fondo de la muesca, la canaleta (de punta a punta) y el arco
    al_frente = dict(muesca=C["muesca"][0], canaleta=(round(tt[0] * Lf - d_labio, 2), round(tt[1] * Lf + d_labio, 2)),
                     arco=round(t_fin(frente) * Lf, 2))
    return dict(S=S, normal=normal, peso_en=peso_en, th=(th_izq, th_der), rejilla=(ni, nj), caras=n_caras, al_frente=al_frente)


# ---------------------------------------------------------------- la columna
def columna(F, vertebras):
    """Un tambor redondo por vértebra (filetes en los cantos y una ranura alrededor) y fuelles oscuros entre uno y
    otro; el de abajo baja a la pelvis. En el del cuello, los collarines de los tubos de la nuca."""
    D = VERT
    vs = sorted(vertebras, key=lambda v: v["c"].z)
    centros = [Vector((0.0, (v["mn"].y + v["mx"].y) / 2, (v["mn"].z + v["mx"].z) / 2)) for v in vs]
    ejes = [(centros[min(i + 1, len(vs) - 1)] - centros[max(i - 1, 0)]).normalized() for i in range(len(vs))]
    R, L, fl = D["r"], D["largo"], D["filete"]
    g, gd = D["ranura"]
    crudo = [(0, -L), (R, -L), (R, -g), (R - gd, -g), (R - gd, g), (R, g), (R, L), (0, L)]
    perfil = filetear(crudo, [fl, 0.12, 0, 0, 0.12, fl])
    guia = Vector((1, 0, 0))
    for v, c, e in zip(vs, centros, ejes):
        bm = bmesh.new()
        torno(bm, perfil, c, e, D["seg"], M_SEC, guia)
        F.agregar(bm, v["pesos"], "vertebra")
    # los fuelles: tres pliegues entre tambor y tambor, metidos medio centímetro en cada uno
    fr, fa, fn = D["fuelle"]

    def fuelle(a, b, pesos_a, pesos_b):
        """de a (con los pesos de su tambor) a b (con los del suyo): se dobla entre los dos"""
        eje = b - a
        Lg = eje.length
        n = 6 * fn
        perfil = [(0.0, 0.0)] + [(fr + fa * math.cos(2 * math.pi * fn * k / n), Lg * k / n) for k in range(n + 1)] + [(0.0, Lg)]
        bm = bmesh.new()
        torno(bm, perfil, a, eje, 20, M_OSC, guia)
        u_eje = eje / Lg

        def peso(co):
            t = max(0.0, min(1.0, (co - a).dot(u_eje) / Lg))
            t = t * t * (3 - 2 * t)
            out = {}
            for h, w in pesos_a.items():
                out[h] = out.get(h, 0.0) + w * (1 - t)
            for h, w in pesos_b.items():
                out[h] = out.get(h, 0.0) + w * t
            return out
        F.agregar(bm, peso, "fuelle")
    for i in range(len(vs) - 1):
        fuelle(centros[i] + ejes[i] * (L - 0.5), centros[i + 1] - ejes[i + 1] * (L - 0.5), vs[i]["pesos"], vs[i + 1]["pesos"])
    fuelle(centros[0] - ejes[0] * (L - 0.5) - ejes[0] * 3.6, centros[0] - ejes[0] * (L - 0.5), {"root.x": 1.0}, vs[0]["pesos"])
    # los collarines de los tubos: un anillo oscuro donde cada tubo entra al tambor del cuello (donde tocaban la
    # vértebra de hueso: un rayo desde atrás en x ±2.4, z 125)
    torax = bpy.data.objects["Egg_Torax"]
    M = ARM.matrix_world.inverted() @ torax.matrix_world
    me = torax.data
    bvh = BVHTree.FromPolygons([M @ v.co for v in me.vertices], [list(p.vertices) for p in me.polygons])
    i = min(range(len(vs)), key=lambda j: abs(centros[j].z - TUBO["z"]))
    c, e = centros[i], ejes[i]
    r_in, r_out, mete, sale = TUBO["collarin"]
    aro = filetear([(r_in, -mete), (r_out, -mete), (r_out, sale), (r_in, sale), (r_in, -mete)], [0.0, 0.2, 0.2])[:-1]
    info = []
    bm = bmesh.new()
    for lado in (1, -1):
        golpe, *_ = bvh.ray_cast(Vector((lado * TUBO["x"], 60, TUBO["z"])), Vector((0, -1, 0)))
        d0 = Vector((0.0, 1.0, 0.1)).normalized()
        # dónde sale el tubo de mi tambor: de afuera hacia adentro por su eje hasta entrar al cilindro
        p = golpe + d0 * 8.0
        s = 0.0
        while s < 12.0:
            q = p - d0 * s - c
            if (q - e * q.dot(e)).length <= R and abs(q.dot(e)) <= L:
                break
            s += 0.02
        sup = p - d0 * s
        torno(bm, aro, sup, d0, 20, M_OSC, guia, cerrado=True)
        info.append(dict(lado=lado, hueso=[round(x, 2) for x in golpe], tambor=[round(x, 2) for x in sup]))
    F.agregar(bm, vs[i]["pesos"], "collarines")
    # los tubos de la espalda: una C por detrás de un tambor al siguiente, con el líquido verde de los de la nuca y un
    # collarín del color secundario en cada punta; cada punta va con su tambor y en medio se reparte (como el fuelle)
    TC = TUBOS_COLUMNA
    Y = Vector((0, 1, 0))
    for ia, ib in TC["pares"]:
        if ib >= len(vs):
            continue
        atras = [(Y - ejes[j] * Y.dot(ejes[j])).normalized() for j in (ia, ib)]
        A = centros[ia] + atras[0] * (R - 0.4)
        B = centros[ib] + atras[1] * (R - 0.4)
        A2, B2 = A + atras[0] * TC["recto"], B + atras[1] * TC["recto"]
        Mc = (A2 + B2) / 2
        rc = (A2 - Mc).length
        u_c = (A2 - Mc) / rc
        w_c = (atras[0] + atras[1])
        w_c = (w_c - u_c * w_c.dot(u_c)).normalized()
        curva = [Mc + u_c * (rc * math.cos(math.pi * k / 29)) + w_c * (rc * math.sin(math.pi * k / 29)) for k in range(30)]
        cen = [A.lerp(A2, k / 4) for k in range(4)] + curva + [B2.lerp(B, k / 4) for k in range(1, 5)]
        NT = len(cen)
        largos_c = [0.0]
        for a_, b_ in zip(cen, cen[1:]):
            largos_c.append(largos_c[-1] + (b_ - a_).length)
        marcos_c = []
        for k, c_ in enumerate(cen):
            tg = (cen[min(k + 1, NT - 1)] - cen[max(k - 1, 0)]).normalized()
            lx = (guia - tg * guia.dot(tg)).normalized()
            marcos_c.append((c_, tg, lx, tg.cross(lx).normalized()))
        rt = TC["r"]
        bm = bmesh.new()
        barrido(bm, marcos_c, lambda i, enc: [(rt * math.cos(2 * math.pi * k / 16), rt * math.sin(2 * math.pi * k / 16)) for k in range(16)], M_LIQ)
        pa, pb = vs[ia]["pesos"], vs[ib]["pesos"]

        def cerca(co):
            return min(range(NT), key=lambda j: (cen[j] - co).length_squared)

        def peso_tubo(co, pa=pa, pb=pb):
            t = largos_c[cerca(co)] / largos_c[-1]
            t = t * t * (3 - 2 * t)
            out = {}
            for h, w in pa.items():
                out[h] = out.get(h, 0.0) + w * (1 - t)
            for h, w in pb.items():
                out[h] = out.get(h, 0.0) + w * t
            return out

        def uv_c(co):
            j = cerca(co)
            c_, tg, lx, ny = marcos_c[j]
            dq = co - c_
            u = (largos_c[j] + dq.dot(tg)) / largos_c[-1]
            return (max(0.0, min(1.0, u)), (math.atan2(dq.dot(ny), dq.dot(lx)) / (2 * math.pi)) % 1.0)
        F.agregar(bm, peso_tubo, "tubo_columna", uv=uv_c)
        cr, cl, cc = TC["collarin"]
        for j, punta, d in ((ia, A, atras[0]), (ib, B, atras[1])):
            bm = bmesh.new()
            torno(bm, filetear([(0, -cl), (cr, -cl), (cr, -0.15), (cr - 0.18, -0.08), (cr - 0.18, 0.08), (cr, 0.15), (cr, cl), (0, cl)],
                               [0.35, 0.05, 0.03, 0.03, 0.05, 0.35]), punta + d * (0.4 + cc), d, 24, M_SEC)
            F.agregar(bm, vs[j]["pesos"], "collarines_columna")
    return dict(centros=[[round(x, 1) for x in c] for c in centros], tubos=info)


# ---------------------------------------------------------------- el hombro
def hombro(F, isla, pesos_otro, casco_bvh=None):
    """La clavícula, el bloque del hombro, el pistón y el omóplato del lado +x, como una pieza rígida con los
    pesos de la clavícula de hueso; el otro lado es su espejo."""
    H = HOMBRO
    pts = isla["pts"]
    Z = Vector((0, 0, 1))
    # la línea de la clavícula de hueso: la parte de enfrente, por tiras en x
    linea = []
    for i in range(9):
        xa = 1.0 + 20.0 * i / 8
        s = [p for p in pts if p.y < 0 and abs(p.x - xa) < 1.4]
        if len(s) >= 5:
            linea.append(sum(s, Vector()) / len(s))
    linea = suavizar(linea, 2, cerrado=False)
    linea = catmull(linea, 40)
    # hasta el bloque del hombro
    barra = [p for p in linea if p.x <= H["bloque_x"]]
    n = len(barra)
    marcos = []
    for i, c in enumerate(barra):
        t = (barra[min(i + 1, n - 1)] - barra[max(i - 1, 0)]).normalized()
        arriba = (Z - t * t.z).normalized()
        frente = t.cross(arriba).normalized()
        if frente.y > 0:
            frente = -frente
        marcos.append((c, t, frente, arriba))
    medios = lambda u: (H["hondo"][0] + (H["hondo"][1] - H["hondo"][0]) * u, H["alto"][0] + (H["alto"][1] - H["alto"][0]) * u)

    def seccion(i, enc):
        a, b = medios(i / (n - 1))
        return redondeado(a - enc, b - enc, 0.48 * min(a, b) - enc, 3)
    bm = bmesh.new()
    barrido(bm, marcos, seccion, M_SEC, punta_ini=0.9)
    # el bloque del hombro: la barra entra por el centro de su cara
    cN, tN, frN, arN = marcos[-1]
    cb = cN + tN * 0.5
    pegar(bm, caja_redonda(cb, (tN, frN, arN), H["bloque"], H["bloque_r"], M_BASE))
    domo(bm, cb + arN * H["bloque"][2], arN, 0.75, 0.35, M_OSC)
    # el pistón, encima de la barra: dos soportes y entre ellos el cuerpo oscuro y el vástago amarillo
    puntas = []
    for u in H["soportes"]:
        c, t, fr, ar = marcos[round(u * (n - 1))]
        alto = medios(u)[1]
        sa, sf, sz = H["soporte"]
        pegar(bm, caja_redonda(c + ar * (alto + sz - 0.45), (t, fr, ar), (sa, sf, sz), 0.36, M_SEC))
        puntas.append(c + ar * (alto + sz * 2 - 0.45 - 0.75))
    a, b = puntas
    eje = b - a
    Lp = eje.length
    r1, r2 = H["piston_r"]
    torno(bm, filetear([(0, 0), (r1, 0), (r1, Lp * 0.56), (0, Lp * 0.56)], [0.15, 0.15]), a, eje, 16, M_OSC)
    torno(bm, filetear([(0, Lp * 0.5), (r2, Lp * 0.5), (r2, Lp), (0, Lp)], [0.1, 0.1]), a, eje, 12, M_BASE)
    # el omóplato (Oscar, 2026-12-04: "le faltan las piezas de atrás de la clavícula"): del bloque del hombro sale
    # hacia atrás una viga, por encima del hombro, hasta un bloque de atrás; de él cuelga con una bisagra la placa,
    # gruesa y con bisel, sobre la espalda. La placa va en una superficie lisa ajustada al omóplato de hueso (un
    # polinomio de segundo grado: sobre el hueso tal cual salía con bultos), con la cara de afuera donde la del hueso.
    import numpy as np
    bvh = bvh_isla(isla, "Egg_Torax")
    muestras = []
    x = 7.5
    while x <= 19.5:
        z = 101.0
        while z <= 114.0:
            h, nrm, *_ = bvh.ray_cast(Vector((x, 60, z)), Vector((0, -1, 0)))
            if h is not None and nrm.y > 0.35:
                muestras.append((x, z, h.y))
            z += 1.0
        x += 1.0
    A = np.array([[1, x, z, x * x, x * z, z * z] for x, z, _ in muestras])
    Y = np.array([y for _, _, y in muestras])
    coef, *_ = np.linalg.lstsq(A, Y, rcond=None)
    # ajustado tal cual sale casi una cúpula (~3 cm de radio de curvatura): la placa parecía cojín y su cara de adentro
    # se doblaba en la punta. Se deja `placa_curva` de esa curva y lo plano se vuelve a ajustar al hueso.
    kxx, kxz, kzz = [float(c) * H["placa_curva"] for c in coef[3:]]
    resto = Y - np.array([kxx * x * x + kxz * x * z + kzz * z * z for x, z, _ in muestras])
    lin, *_ = np.linalg.lstsq(A[:, :3], resto, rcond=None)
    k0, kx, kz = [float(c) for c in lin]
    fy = lambda x, z: k0 + kx * x + kz * z + kxx * x * x + kxz * x * z + kzz * z * z
    fn = lambda x, z: Vector((-(kx + 2 * kxx * x + kxz * z), 1.0, -(kz + kxz * x + 2 * kzz * z))).normalized()
    G = H["placa_g"]
    # la cara de afuera, `placa_mete` adentro de la superficie ajustada: con 0.9 la placa ya no se salía de la
    # chamarra; con 2.2 y bajada 3.5 su parte de abajo queda metida en la espalda del casco (para imprimirse de una
    # pieza: medido, hasta 1.6 cm adentro)
    fn_hueso = fn
    sup_hueso = lambda x, z: Vector((x, fy(x, z), z)) - fn_hueso(x, z) * H["placa_mete"]

    # la espalda del casco como una superficie lisa (ajustada a lo que miden rayos desde atrás): rayo por rayo, en su
    # orilla de arriba había un escalón y la cara de adentro de la placa se plegaba ahí
    espalda = None
    if casco_bvh is not None:
        mu = []
        for xs in range(6, 22):
            for zs in range(91, 104):
                h = casco_bvh.ray_cast(Vector((xs, 60.0, zs)), Vector((0, -1, 0)))
                if h[0] is not None and h[0].y > 0:
                    mu.append((xs, zs, h[0].y))
        A2 = np.array([[1, x, z, x * x, x * z, z * z] for x, z, _ in mu])
        ce, *_ = np.linalg.lstsq(A2, np.array([y for *_, y in mu]), rcond=None)
        espalda = lambda x, z: float(ce[0] + ce[1] * x + ce[2] * z + ce[3] * x * x + ce[4] * x * z + ce[5] * z * z)

    def sup(x, z):
        """la cara de afuera: la del hueso y, donde la espalda del casco sale más (abajo, Oscar, 2026-12-04: "que los
        omóplatos lleguen más abajo, a la altura del primer corte"), `placa_apoyo` por fuera del casco, con una
        transición suave (así la cara de adentro queda metida en él: la placa misma lo toca para imprimirse)"""
        p_ = sup_hueso(x, z)
        if espalda is None:
            return p_
        falta = espalda(x, z) + H["placa_apoyo"] - p_.y
        k = 1.8
        sube = k * math.log1p(math.exp(falta / k)) if falta / k < 30 else falta
        return p_ + Vector((0, sube, 0))

    def fn(x, z):
        e = 0.25
        a = sup(x + e, z) - sup(x - e, z)
        b = sup(x, z + e) - sup(x, z - e)
        n_ = b.cross(a).normalized()
        return n_ if n_.dot(fn_hueso(x, z)) > 0 else -n_
    cont = [Vector(q) for q in H["placa"]]
    for _ in range(4):
        nuevo = []
        for i in range(len(cont)):
            p_, q_ = cont[i], cont[(i + 1) % len(cont)]
            nuevo += [p_ * 0.75 + q_ * 0.25, p_ * 0.25 + q_ * 0.75]
        cont = nuevo
    cen = sum(cont, Vector((0, 0))) / len(cont)
    nc = len(cont)
    # una losa: la cara de afuera (alto 0, sobre `sup`), un canto de medio círculo alrededor del contorno y la cara de
    # adentro (alto -G), con los mismos anillos de los dos lados y un abanico al centro de cada cara. Antes eran
    # anillos encogidos hacia el centro con el grosor de inflar() encima, y en la orilla de abajo el canto se
    # pellizcaba y se doblaba sobre sí mismo (Oscar, 2026-12-04, con captura).
    R = G / 2

    def metido(d):
        """el contorno metido d cm hacia el centro, en (x, z): por la normal del contorno, en las esquinas cerradas de
        la escápula (la punta de abajo) los puntos se pasaban unos sobre otros; hacia el centro, en una figura
        convexa no se cruzan"""
        return [q + (cen - q).normalized() * d for q in cont]
    # metido más que el canto, el contorno se cruzaba en sus esquinas; adentro se escala hacia el centro, y los anillos
    # pierden puntos hacia el centro (cada uno toma uno de cada `paso`): con los 96 hasta el centro el abanico eran
    # astillas larguísimas
    borde = metido(R)
    cara = [(0.2, 8), (0.42, 4), (0.64, 2), (0.82, 1), (0.93, 1), (1.0, 1)]
    arco = [(R - R * math.sin(q), -R + R * math.cos(q)) for q in (math.pi * k / 10 for k in range(1, 10))]
    anillos2 = [([q for q in borde[::pa]], s_, 0.0) for s_, pa in cara]
    anillos2 += [(metido(d), 1.0, h) for d, h in arco]
    anillos2 += [([q for q in borde[::pa]], s_, -G) for s_, pa in reversed(cara)]
    pt3 = lambda q, h: sup(q.x, q.y) + fn(q.x, q.y) * h
    placa = bmesh.new()
    filas = [[placa.verts.new(pt3(cen + (q - cen) * s_, h)) for q in pts] for pts, s_, h in anillos2]
    for r0, r1 in zip(filas, filas[1:]):
        if len(r0) == len(r1):
            for i in range(len(r0)):
                j = (i + 1) % len(r0)
                placa.faces.new((r0[i], r0[j], r1[j], r1[i]))
            continue
        g_, f_ = (r0, r1) if len(r0) < len(r1) else (r1, r0)
        m = len(f_)
        for i in range(len(g_)):
            j = (i + 1) % len(g_)
            placa.faces.new((g_[i], f_[2 * i], f_[(2 * i + 1) % m]))
            placa.faces.new((g_[i], f_[(2 * i + 1) % m], f_[(2 * i + 2) % m], g_[j]))
    for fila, h in ((filas[0], 0.0), (filas[-1], -G)):
        c = placa.verts.new(pt3(cen, h))
        for i in range(len(fila)):
            placa.faces.new((c, fila[i], fila[(i + 1) % len(fila)]))
    bmesh.ops.recalc_face_normals(placa, faces=placa.faces[:])
    hacia_afuera(placa)
    for f in placa.faces:
        f.material_index = M_BASE
        f.smooth = True
    # la espina: una cresta del color secundario sobre la cara de afuera, del borde junto a la columna hasta el bloque
    # de atrás, más ancha hacia el hombro; su base va metida en la placa
    en = lambda q: Vector(q)
    camino = catmull([en(q) for q in H["espina"]], 24)
    ea, eb = H["espina_ancho"]
    hb = H["espina_alto"]
    marcos_e = []
    for i, q in enumerate(camino):
        q0, q1 = camino[max(i - 1, 0)], camino[min(i + 1, len(camino) - 1)]
        n_ = fn(q.x, q.y)
        t = sup(q1.x, q1.y) - sup(q0.x, q0.y)
        t = (t - n_ * t.dot(n_)).normalized()
        marcos_e.append((sup(q.x, q.y) + n_ * (hb * 0.55), t, t.cross(n_).normalized(), n_))
    ne = len(marcos_e)
    barrido(bm, marcos_e, lambda i, enc: redondeado(ea + (eb - ea) * i / (ne - 1) - enc, hb - enc, 0.45 * hb - enc, 3), M_SEC, punta_ini=0.5)
    domo(bm, marcos_e[2][0] + marcos_e[2][3] * (hb * 0.45), marcos_e[2][3], 0.4, 0.25, M_OSC)
    # el bloque de atrás, el acromion: en la punta de la espina, y de él sale la viga sobre el hombro
    cA, tA, xA, nA = marcos_e[-1]
    pr = cA + tA * 0.8 + nA * 0.5
    pegar(bm, caja_redonda(pr, (tA, xA, nA), (2.3, 1.6, 1.4), 0.7, M_BASE))
    domo(bm, pr + nA * 1.4, nA, 0.6, 0.3, M_OSC)
    nh = nA
    # la rejilla de ventilación: un fondo oscuro con aletas inclinadas, a lo largo de la espina, abajo de ella
    (rx, rz), (ru, rv), naletas = H["rejilla"]
    c2 = Vector((rx, rz))
    u2 = (en(H["espina"][1]) - en(H["espina"][0])).normalized()
    v2 = Vector((-u2.y, u2.x))
    if v2.y < 0:
        v2 = -v2
    cR, nR = sup(c2.x, c2.y), fn(c2.x, c2.y)
    U3 = sup(*(c2 + u2 * 0.5)) - sup(*(c2 - u2 * 0.5))
    U3 = (U3 - nR * U3.dot(nR)).normalized()
    V3 = nR.cross(U3).normalized()
    if V3.dot(sup(*(c2 + v2)) - cR) < 0:
        V3 = -V3
    pegar(bm, caja_redonda(cR + nR * 0.0, (U3, V3, nR), (ru, rv, 0.35), 0.3, M_OSC))
    inc = math.radians(35)
    for k in range(naletas):
        off = -rv + 0.35 + (2 * rv - 0.7) * k / max(1, naletas - 1)
        a2 = V3 * math.cos(inc) + nR * math.sin(inc)
        b2 = -V3 * math.sin(inc) + nR * math.cos(inc)
        pegar(bm, caja_redonda(cR + V3 * off + nR * 0.32, (U3, a2, b2), (ru - 0.3, 0.3, 0.07), 0.06, M_BASE, seg=2))
    # el perno que ancla la placa al casco: una arandela del color secundario y la cabeza oscura; el cuerpo baja hasta
    # adentro del casco (la unión para imprimir, a la vista como pieza)
    px, pz = H["perno"]
    cP, nP = sup(px, pz), fn(px, pz)
    perno = bmesh.new()
    torno(perno, filetear([(0, -4.6), (0.75, -4.6), (0.75, 0.0), (1.45, 0.0), (1.45, 0.3), (0, 0.3)], [0.1, 0.1, 0.1, 0.12]), cP, nP, 24, M_SEC)
    torno(perno, filetear([(0, 0.1), (0.95, 0.1), (0.95, 0.45), (0, 0.85)], [0.08, 0.3]), cP, nP, 18, M_OSC)
    # la viga: del centro del bloque del hombro al centro del bloque de atrás, arqueada sobre el hombro
    ruta = [cb, cb - frN * 5.0 + arN * 1.0, pr - nh * 5.0 + Z * 0.8, pr]
    NB = 26
    pv = catmull(ruta, NB)
    marcos_v = []
    for i, c in enumerate(pv):
        t = (pv[min(i + 1, NB - 1)] - pv[max(i - 1, 0)]).normalized()
        y = (Z - t * Z.dot(t)).normalized()
        marcos_v.append((c, t, t.cross(y).normalized(), y))
    va, vb = H["viga"]
    barrido(bm, marcos_v, lambda i, enc: redondeado(va - enc, vb - enc, 0.6 - enc, 3), M_SEC)
    # la rótula del hombro: una bola oscura en la articulación del brazo, metida en el bloque y en la viga
    Bh = ARM.data.bones
    J = Bh["arm_stretch.l"].head_local.copy()
    bola = bmesh.new()
    bmesh.ops.create_uvsphere(bola, u_segments=24, v_segments=14, radius=H["rotula"])
    for v_ in bola.verts:
        v_.co += J
    for f in bola.faces:
        f.material_index = M_OSC; f.smooth = True
    hacia_afuera(bola)
    # y un eje oscuro del centro del bloque al centro de la rótula: sin él la bola no alcanzaba a tocar el bloque
    # (medido: ningún vértice adentro), y para imprimirlo tienen que ir unidos
    eje_r = J - cb
    re_ = H["eje_rotula"]
    torno(bm, filetear([(0, 0), (re_, 0), (re_, eje_r.length), (0, eje_r.length)], [0.4, 0.4]), cb, eje_r, 24, M_OSC)
    otra_bola = espejo(bola)
    otro = espejo(bm)
    otra_placa = espejo(placa)
    otro_perno = espejo(perno)
    F.agregar(bm, isla["pesos"], "hombro_l")
    F.agregar(otro, pesos_otro, "hombro_r")
    # la placa va aparte (la misma clavícula): metida en el casco para imprimirse de una pieza con él (UNIONES)
    F.agregar(placa, isla["pesos"], "omoplato_l")
    F.agregar(otra_placa, pesos_otro, "omoplato_r")
    F.agregar(perno, isla["pesos"], "perno_l")
    F.agregar(otro_perno, pesos_otro, "perno_r")
    F.agregar(bola, isla["pesos"], "rotula_l")
    F.agregar(otra_bola, pesos_otro, "rotula_r")
    # la hombrera: un casquete esférico grueso con la orilla fileteada, centrado en la articulación, del lado de
    # arriba y afuera del brazo (perpendicular a él); rígida con el hueso del brazo que no se tuerce (arm_twist)
    dbr = (Bh["arm_stretch.l"].tail_local - J).normalized()
    eje_h = (Vector((1, 0, 0)) - dbr * dbr.x)
    eje_h = (eje_h + Z * 0.9).normalized()
    eje_h = (eje_h - dbr * eje_h.dot(dbr)).normalized()
    Ro, gr, abre, fil = H["hombrera"]
    Ri = Ro - gr
    al = math.radians(abre)
    n_ = 10
    perfil = [(0.0, Ro)] + [(Ro * math.sin(al * k / n_), Ro * math.cos(al * k / n_)) for k in range(1, n_ + 1)]
    perfil += [(Ri * math.sin(al * k / n_), Ri * math.cos(al * k / n_)) for k in range(n_, 0, -1)] + [(0.0, Ri)]
    radios = [0.0] * (len(perfil) - 2)
    radios[n_ - 1] = fil; radios[n_] = fil
    Ch = J + eje_h * H["hombrera_corre"]
    hb = bmesh.new()
    torno(hb, filetear(perfil, radios), Ch, eje_h, 36, M_SEC)
    hacia_afuera(hb)
    # el poste: de la cabeza del brazo, ya fuera de la rótula (adentro pasaba también el eje de la clavícula), hasta
    # adentro de la hombrera
    p0 = H["rotula"] - 0.8
    lp = H["hombrera_corre"] + Ri + 0.4 - p0
    torno(hb, filetear([(0, 0), (H["poste"], 0), (H["poste"], lp), (0, lp)], [0.3, 0.3]), J + eje_h * p0, eje_h, 24, M_OSC)
    # el foco en la punta: un bisel cromado con tornillos y el lente rojo que brilla, como el ojo robot
    fo = H["foco"]
    punta = Ch + eje_h * Ro
    rl, rb = fo["lente"], fo["bisel"]
    foco = bmesh.new()
    torno(foco, [(rl * 0.92, -0.9), (rl * 0.92, 0.35), (rl + 0.08, 0.62), (rb - 0.3, 0.62), (rb, 0.32), (rb, -0.9)], punta, eje_h, 36, M_CROMO, cerrado=True)
    refe = (Z - eje_h * Z.dot(eje_h)).normalized()
    lado_h = eje_h.cross(refe).normalized()
    for k in range(fo["tornillos"]):
        a = math.radians(45 + 360 * k / fo["tornillos"])
        c = punta + eje_h * 0.62 + (refe * math.cos(a) + lado_h * math.sin(a)) * ((rl + rb) / 2 + 0.05)
        domo(foco, c, eje_h, 0.24, 0.16, M_OSC)
    torno(foco, [(0, -0.6)] + [(rl * math.sin(math.radians(q)), 0.15 + rl * 0.75 * math.cos(math.radians(q))) for q in (90, 70, 50, 30, 12)] + [(0, 0.15 + rl * 0.75)], punta, eje_h, 28, M_FOCO)
    pegar(hb, foco)
    # los picos: conos del color secundario con su anillo oscuro, saliendo de la hombrera alrededor del foco, del lado
    # de arriba
    pc = H["picos"]
    for k in range(pc["n"]):
        az = math.radians(pc["abren"] * (k - (pc["n"] - 1) / 2))
        pol = math.radians(pc["desde_foco"])
        d = (eje_h * math.cos(pol) + (refe * math.cos(az) + lado_h * math.sin(az)) * math.sin(pol)).normalized()
        base = Ch + d * (Ro - 0.35)
        rp, al_ = pc["base"], pc["alto"]
        torno(hb, filetear([(0, -0.5), (rp + 0.25, -0.5), (rp + 0.25, 0.45), (0, 0.45)], [0.12, 0.12]), base, d, 20, M_OSC)
        torno(hb, filetear([(0, 0.2), (rp, 0.2), (rp * 0.85, 0.9), (0.06, al_ - 0.06), (0, al_)], [0.15, 0.3, 0.05]), base, d, 20, M_SEC)
    otro_h = espejo(hb)
    F.agregar(hb, {"arm_twist.l": 1.0}, "hombrera_l")
    F.agregar(otro_h, {"arm_twist.r": 1.0}, "hombrera_r")
    return dict(barra=[[round(x, 1) for x in barra[0]], [round(x, 1) for x in barra[-1]]], bloque=[round(x, 1) for x in cb],
                acromion=[round(x, 1) for x in pr])


# ---------------------------------------------------------------- la pierna
def coraza(a, b, frente, radio, phi, s0, s1, grueso, bisel, mat, corre=None, esquina=1.8, cols=22, filas=16, ovalo=1.0):
    """Una placa gruesa con bisel envolviendo un tramo de pierna: del eje a→b, por el ángulo ±phi alrededor de
    `frente`, de s0 a s1 a lo largo, a la distancia radio(s) del eje (más corre(s) hacia el frente; con `ovalo` el
    arco es más bajo que ancho); con las cuatro esquinas redondas. Regresa su bmesh, ya con grosor (hacia el eje).
    La placa extendida es un rectángulo de esquinas redondas (en cm: a lo ancho por el arco, a lo largo por el eje)
    y la rejilla sale de sus cuatro lados con un parche de Coons: cada lado lleva media esquina de cada punta, así
    las esquinas quedan redondas sin cuadros apachurrados (antes la rejilla se pegaba a la esquina y se fundían)."""
    eje = b - a
    L = eje.length
    eje = eje / L
    f = (frente - eje * frente.dot(eje)).normalized()
    lado = eje.cross(f)
    al = math.radians(phi)
    medio_arco = al * radio((s0 + s1) / 2)
    W, H = medio_arco, (s1 - s0) * L / 2
    rc = min(esquina, W * 0.9, H * 0.9)

    def arco(c, q0, q1, n=12):
        return [(c[0] + rc * math.cos(q0 + (q1 - q0) * k / n), c[1] + rc * math.sin(q0 + (q1 - q0) * k / n)) for k in range(n + 1)]
    cs = {(-1, -1): (-W + rc, -H + rc), (1, -1): (W - rc, -H + rc), (1, 1): (W - rc, H - rc), (-1, 1): (-W + rc, H - rc)}
    q45 = math.pi / 4
    # abajo (y = -H) de izquierda a derecha, arriba igual, izquierda y derecha de abajo hacia arriba
    abajo = arco(cs[(-1, -1)], 5 * q45, 6 * q45) + arco(cs[(1, -1)], 6 * q45, 7 * q45)
    arriba = arco(cs[(-1, 1)], 3 * q45, 2 * q45) + arco(cs[(1, 1)], 2 * q45, q45)
    izq = arco(cs[(-1, -1)], 5 * q45, 4 * q45) + arco(cs[(-1, 1)], 4 * q45, 3 * q45)
    der = arco(cs[(1, -1)], 7 * q45, 8 * q45) + arco(cs[(1, 1)], 0.0, q45)

    def repartir(pol, us):
        acc = [0.0]
        for p, q in zip(pol, pol[1:]):
            acc.append(acc[-1] + math.hypot(q[0] - p[0], q[1] - p[1]))
        out = []
        for u in us:
            Lu = acc[-1] * u
            m = min(len(acc) - 2, max(0, next((x for x in range(len(acc) - 1) if acc[x + 1] >= Lu), len(acc) - 2)))
            t = (Lu - acc[m]) / max(acc[m + 1] - acc[m], 1e-12)
            out.append((pol[m][0] + (pol[m + 1][0] - pol[m][0]) * t, pol[m][1] + (pol[m + 1][1] - pol[m][1]) * t))
        return out

    def params(largo_cm):
        """líneas de cerca de 0.6 cm, más tres pegadas a cada orilla para el canto redondo (inflar)"""
        n = max(8, round(largo_cm / 0.6))
        us = {i / n for i in range(n + 1)}
        for d in (0.12, 0.3, 0.5):
            us |= {d / largo_cm, 1 - d / largo_cm}
        us = sorted(us)
        limpio = [us[0]]
        for u in us[1:]:
            if u - limpio[-1] > 0.08 / largo_cm:
                limpio.append(u)
        limpio[-1] = 1.0
        return limpio
    us, vs = params(2 * W), params(2 * H)
    B, T = repartir(abajo, us), repartir(arriba, us)
    Lf, R = repartir(izq, vs), repartir(der, vs)
    P00, P10, P01, P11 = B[0], B[-1], T[0], T[-1]
    bm = bmesh.new()
    V = []
    for i, u in enumerate(us):
        fila = []
        for j, v in enumerate(vs):
            x = (1 - v) * B[i][0] + v * T[i][0] + (1 - u) * Lf[j][0] + u * R[j][0] - ((1 - u) * (1 - v) * P00[0] + u * (1 - v) * P10[0] + (1 - u) * v * P01[0] + u * v * P11[0])
            y = (1 - v) * B[i][1] + v * T[i][1] + (1 - u) * Lf[j][1] + u * R[j][1] - ((1 - u) * (1 - v) * P00[1] + u * (1 - v) * P10[1] + (1 - u) * v * P01[1] + u * v * P11[1])
            sx = s0 + (s1 - s0) * (y + H) / (2 * H)
            q = (x / W) * al
            r_q = radio(sx) / math.sqrt((math.cos(q) / ovalo) ** 2 + math.sin(q) ** 2) if ovalo != 1.0 else radio(sx)
            pt = a + eje * (sx * L) + (f * math.cos(q) + lado * math.sin(q)) * r_q
            if corre:
                pt += f * corre(sx)
            fila.append(bm.verts.new(pt))
        V.append(fila)
    for i in range(len(us) - 1):
        for j in range(len(vs) - 1):
            fc = bm.faces.new((V[i][j], V[i + 1][j], V[i + 1][j + 1], V[i][j + 1]))
            fc.material_index = mat
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    bm.faces.ensure_lookup_table()
    centro = a + eje * ((s0 + s1) / 2 * L)
    fc = min(bm.faces, key=lambda x: (x.calc_center_median() - (centro + f * radio((s0 + s1) / 2))).length)
    if fc.normal.dot(f) < 0:
        bmesh.ops.reverse_faces(bm, faces=bm.faces[:])
    inflar(bm, grueso, real=True)
    return bm


def piston(bm, a, b, r_cuerpo, r_vastago, parte=0.56):
    """Un pistón de a a b: el cuerpo oscuro y el vástago amarillo que sale de él."""
    eje = b - a
    L = eje.length
    torno(bm, filetear([(0, 0), (r_cuerpo, 0), (r_cuerpo, L * parte), (0, L * parte)], [0.15, 0.15]), a, eje, 16, M_OSC)
    torno(bm, filetear([(0, L * (parte - 0.06)), (r_vastago, L * (parte - 0.06)), (r_vastago, L), (0, L)], [0.1, 0.1]), a, eje, 12, M_BASE)


def pierna(F):
    """La pierna izquierda completa, en cinco piezas rígidas: la rótula de la cadera (con la pelvis), el muslo con la
    rodilla, la espinilla, el pie y los dedos. Lo que une una con otra entra en la siguiente (el bastidor en la
    rótula y en el tambor de la rodilla, la espinilla en el pie): se imprime de una pieza."""
    P = PIERNA
    Bn = ARM.data.bones
    Hc = Bn["thigh_stretch.l"].head_local.copy()
    K = Bn["leg_stretch.l"].head_local.copy()
    A = Bn["foot.l"].head_local.copy()
    Tp = Bn["toes_01.l"].head_local.copy()
    X = Vector((1, 0, 0)); Z = Vector((0, 0, 1)); FR = Vector((0, -1, 0))
    info = {}
    # la rótula de la cadera
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=28, v_segments=16, radius=P["cadera"])
    for v in bm.verts:
        v.co += Hc
    for f in bm.faces:
        f.material_index = M_OSC; f.smooth = True
    hacia_afuera(bm)
    F.agregar(bm, {"root.x": 1.0}, "cadera")

    def tramo(a, b, cfg, s_bastidor, puentes):
        """bastidor, coraza y los puentes que unen la coraza con el bastidor (sin pistones: Oscar los quitó el
        2026-12-04)"""
        eje = (b - a)
        L = eje.length
        e = eje / L
        f = (FR - e * FR.dot(e)).normalized()
        rad = lambda sx: por_claves(cfg["radio"], sx)
        corre = (lambda sx: por_claves(cfg["adelante"], sx)) if "adelante" in cfg else None
        bm = bmesh.new()
        rb = cfg["bastidor"]
        z0, z1 = s_bastidor[0] * L, s_bastidor[1] * L
        torno(bm, filetear([(0, z0), (rb, z0), (rb, z1), (0, z1)], [0.5, 0.5]), a, e, 20, M_SEC, X)
        phi, s0, s1 = cfg["coraza"]
        pegar(bm, coraza(a, b, FR, rad, phi, s0, s1, cfg["grueso"], 0, M_BASE, corre))
        for sx in puentes:
            r_in = rad(sx) + (corre(sx) if corre else 0.0) - cfg["grueso"]
            medio = (rb + r_in) / 2
            pegar(bm, caja_redonda(a + e * (sx * L) + f * medio, (X, f, e), (1.1, max(0.5, (r_in - rb) / 2 + 0.5), 1.3), 0.35, M_SEC))
        # dos remaches en la coraza
        for sx in (s0 + 0.09, s1 - 0.09):
            q = math.radians(phi * 0.62)
            n = (f * math.cos(q) + e.cross(f) * math.sin(q))
            domo(bm, a + e * (sx * L) + n * rad(sx) + (f * corre(sx) if corre else Vector()), n, 0.5, 0.3, M_OSC)
            n2 = (f * math.cos(q) - e.cross(f) * math.sin(q))
            domo(bm, a + e * (sx * L) + n2 * rad(sx) + (f * corre(sx) if corre else Vector()), n2, 0.5, 0.3, M_OSC)
        return bm
    # el muslo, con el tambor de la rodilla
    m_ = P["muslo"]
    bm = tramo(Hc, K, m_, (0.0, 1.0), (0.3, 0.7))
    rr, rl = P["rodilla"]
    torno(bm, filetear([(0, -rl), (rr, -rl), (rr, rl), (0, rl)], [0.6, 0.6]), K, X, 28, M_OSC, Z)
    for sg in (1, -1):
        torno(bm, filetear([(0, 0), (rr - 0.8, 0), (rr - 0.8, 0.75), (0, 0.75)], [0.0, 0.35]), K + X * (sg * (rl - 0.05)), X * sg, 24, M_SEC, Z)
        domo(bm, K + X * (sg * (rl + 0.7)), X * sg, 0.8, 0.3, M_OSC)
    F.agregar(bm, {"thigh_stretch.l": 1.0}, "muslo")
    # la espinilla
    e_ = P["espinilla"]
    bm = tramo(K, A, e_, (0.0, 0.96), (0.25, 0.55))
    F.agregar(bm, {"leg_stretch.l": 1.0}, "espinilla")
    # el fuelle del tobillo: alrededor del bastidor, de la espinilla al pie
    eje = A - K
    L = eje.length
    e = eje / L
    tr, ta = P["tobillo"]
    z0, z1 = 0.70 * L, 0.955 * L
    # 12 puntos por pliegue y 40 alrededor (con 6 y 20 se veía facetado y abollado)
    n = 36
    perfil = [(0.0, z0)] + [(tr + ta * math.cos(2 * math.pi * 3 * k / n), z0 + (z1 - z0) * k / n) for k in range(n + 1)] + [(0.0, z1)]
    bm = bmesh.new()
    torno(bm, perfil, K, e, 40, M_OSC, X)

    def peso_fuelle(co):
        # arriba sigue a la espinilla (abraza el bastidor) y abajo al pie: todo a medias, al girar el pie el
        # bastidor rosa se le salía por un lado (Oscar, 2026-12-04)
        t = max(0.0, min(1.0, ((co - K).dot(e) - z0) / (z1 - z0)))
        t = t * t * (3 - 2 * t)
        return {"leg_stretch.l": 1.0 - t, "foot.l": t}
    F.agregar(bm, peso_fuelle, "tobillo")
    # el pie: bastidor delgado, tambor del tobillo, coraza del empeine y bisagra de los dedos (con foot.l)
    cx = Tp.x
    tabla = P["pie"]
    N = 30
    y0, y1 = tabla[0][0], tabla[-1][0]
    marcos, dims = [], []
    for i in range(N):
        y = y0 + (y1 - y0) * i / (N - 1)
        w, h, zc = [por_claves([(-t[0], t[k]) for t in tabla], -y) for k in (1, 2, 3)]
        marcos.append((Vector((cx, y, zc)), Vector((0, -1, 0)), X, Z))
        dims.append((w, h))
    bm = bmesh.new()
    barrido(bm, marcos, lambda i, enc: elipse(dims[i][0] - enc, dims[i][1] - enc * 0.6), M_SEC, punta_ini=1.2)
    tr_, tl_ = P["tambor_tobillo"]
    torno(bm, filetear([(0, -tl_), (tr_, -tl_), (tr_, tl_), (0, tl_)], [0.6, 0.6]), A, X, 24, M_OSC, Z)
    for sg in (1, -1):
        torno(bm, filetear([(0, 0), (tr_ - 0.7, 0), (tr_ - 0.7, 0.7), (0, 0.7)], [0.0, 0.3]), A + X * (sg * (tl_ - 0.05)), X * sg, 20, M_SEC, Z)
    em = P["empeine"]
    pa, pb = Vector((cx, em["de"], 2.2)), Vector((cx, em["a"], 2.0))
    pegar(bm, coraza(pa, pb, Z, lambda sx: em["radio"] - 0.5 * sx, em["abre"], 0.0, 1.0, em["grueso"], em["bisel"], M_BASE, esquina=1.6, ovalo=em["ovalo"]))
    for sg in (1, -1):
        q = math.radians(48) * sg
        n_ = (Z * math.cos(q) + X * math.sin(q))
        r_q = (em["radio"] - 0.1) / math.sqrt((math.cos(q) / em["ovalo"]) ** 2 + math.sin(q) ** 2)
        domo(bm, pa.lerp(pb, 0.2) + n_ * r_q, n_, 0.45, 0.28, M_OSC)
    br, bl = P["bisagra"]
    pb_ = Vector((cx, Tp.y + 0.1, 2.0))
    torno(bm, filetear([(0, -bl), (br, -bl), (br, bl), (0, bl)], [0.5, 0.5]), pb_, X, 20, M_OSC, Z)
    F.agregar(bm, {"foot.l": 1.0}, "pie")
    # los dedos: tres cápsulas que salen de la bisagra por un cuello (con toes_01.l)
    d_ = P["dedos"]
    bm = bmesh.new()
    for k in (-1, 0, 1):
        Ld = d_["largo"][0] if k == 0 else d_["largo"][1]
        r0, r1 = d_["radio"]
        dire = Vector((k * d_["abre"], -1.0, -0.03)).normalized()
        base = pb_ + X * (k * d_["separa"])
        # un cuello delgado sale de la bisagra y abre al dedo: con el dedo ancho desde la base se encimaba con la
        # bisagra y entre dedo y dedo quedaban picos negros
        cu = d_["cuello"]
        crudo = [(0.0, 0.5), (cu, 0.5), (cu, 2.3), (r0, 3.3), (r0 + (r1 - r0) * 0.5, 3.3 + (Ld - r1 - 3.3) * 0.5), (r1, Ld - r1)]
        perfil = filetear(crudo, [0.0, 0.5, 0.7, 0.0])
        perfil += [(r1 * math.cos(math.radians(q)), Ld - r1 + r1 * math.sin(math.radians(q))) for q in (22.5, 45, 67.5)] + [(0.0, Ld)]
        torno(bm, perfil, base, dire, 20, M_BASE, Z)
    F.agregar(bm, {"toes_01.l": 1.0}, "puntera")
    info.update(cadera=[round(x, 1) for x in Hc], rodilla=[round(x, 1) for x in K], tobillo=[round(x, 1) for x in A], dedos=[round(x, 1) for x in Tp])
    return info


# ---------------------------------------------------------------- la quijada
def quijada(F, isla):
    """La U de la quijada de hueso (por ángulo alrededor de (0, -3) en planta: su banda, con su alto y su grueso),
    barrida con una sección redondeada, con una ranura a los lados a la altura de lo que se ve; dientes de bloque al
    frente y un botón de bisagra a cada lado."""
    Q = QUIJADA
    pts = isla["pts"]
    pesos = isla["pesos"]
    cy = -3.0
    th0, th1, cuñas = -math.pi - 0.2, 0.2, 26
    datos = [[] for _ in range(cuñas)]
    for p in pts:
        th = math.atan2(p.y - cy, p.x)
        if th > math.pi / 2:
            th -= 2 * math.pi
        k = int((th - th0) / (th1 - th0) * cuñas)
        if 0 <= k < cuñas:
            datos[k].append(p)
    filas = []
    for k in range(cuñas):
        th = th0 + (k + 0.5) * (th1 - th0) / cuñas
        d = datos[k]
        if len(d) < 10:
            continue
        nrm = Vector((math.cos(th), math.sin(th), 0))
        rr = [Vector((p.x, p.y - cy, 0)).dot(nrm) for p in d]
        zs = [p.z for p in d]
        filas.append((th, min(rr), max(rr), min(zs), max(zs)))
    cols = [suavizar([f[k] for f in filas], 2, False) for k in range(5)]
    N = 56
    th, r0, r1, z0, z1 = [interp(c, N) for c in cols]
    centros = [Vector((0, cy, 0)) + Vector((math.cos(th[i]), math.sin(th[i]), 0)) * ((r0[i] + r1[i]) / 2) + Vector((0, 0, (z0[i] + z1[i]) / 2)) for i in range(N)]
    marcos = []
    for i, c in enumerate(centros):
        t = (centros[min(i + 1, N - 1)] - centros[max(i - 1, 0)]).normalized()
        afuera = Vector((math.cos(th[i]), math.sin(th[i]), 0))
        afuera = (afuera - t * afuera.dot(t)).normalized()
        arriba = t.cross(afuera)
        if arriba.z < 0:
            arriba = -arriba
        marcos.append((c, t, afuera, arriba))
    gg, gdp = 0.3, 0.3

    def medios(i):
        return (r1[i] - r0[i]) / 2 - 0.1, (z1[i] - z0[i]) / 2 - 0.1

    def seccion(i, enc):
        a, b = medios(i)
        a -= enc; b -= enc
        r = 0.42 * min(a, b)
        base = redondeado(a, b, r, 3)
        # la ranura en la cara de afuera (x = a), a la altura de lo que se ve; donde no cabe, se cierra
        y0 = -b + Q["ranura"]
        cabe = max(0.0, min(1.0, (b - r - gg - abs(y0)) / 0.4)) if enc == 0 else 0.0
        hondo = gdp * cabe + 0.002
        y0 = max(-b + r + gg + 0.02, min(b - r - gg - 0.02, y0))
        return base + [(a, y0 - gg), (a - hondo, y0 - gg * 0.5), (a - hondo, y0 + gg * 0.5), (a, y0 + gg)]
    bm = bmesh.new()
    barrido(bm, marcos, seccion, M_SEC, punta_ini=0.7, punta_fin=0.7, mat_cara=lambda i: M_OSC if i == 17 else M_SEC)
    # los dientes: bloques redondeados al frente, plantados en la orilla de arriba, parejos vistos de frente (Oscar,
    # 2026-12-04: "que tengan el mismo espacio entre ellos, los del centro están muy juntos": iban a ángulos iguales,
    # la U es más plana al frente y cada uno se pegaba al marco más cercano; parejos sobre la curva, de frente los del
    # centro se veían más separados). Se reparten por x, que crece a lo largo de la U.
    punto = lambda i: marcos[i][0] + marcos[i][2] * (medios(i)[0] - 0.27)
    largo_q = [punto(i).x for i in range(N)]

    def largo_en(q):
        for i in range(1, N):
            if (th[i - 1] - q) * (th[i] - q) <= 0:
                f = (q - th[i - 1]) / (th[i] - th[i - 1]) if th[i] != th[i - 1] else 0.0
                return largo_q[i - 1] + (largo_q[i] - largo_q[i - 1]) * f
        return largo_q[0] if abs(q - th[0]) < abs(q - th[-1]) else largo_q[-1]
    La, Lb = largo_en(-math.pi / 2 - 0.72), largo_en(-math.pi / 2 + 0.72)
    for k in range(Q["dientes"]):
        L = La + (Lb - La) * (k + 0.5) / Q["dientes"]
        i = max(1, min(N - 1, next((j for j in range(1, N) if (largo_q[j] - L) * (largo_q[j - 1] - L) <= 0), N - 1)))
        f = (L - largo_q[i - 1]) / max(1e-9, largo_q[i] - largo_q[i - 1])
        c = marcos[i - 1][0].lerp(marcos[i][0], f)
        t = marcos[i - 1][1].lerp(marcos[i][1], f).normalized()
        afuera = marcos[i - 1][2].lerp(marcos[i][2], f).normalized()
        a = medios(i - 1)[0] * (1 - f) + medios(i)[0] * f
        b = medios(i - 1)[1] * (1 - f) + medios(i)[1] * f
        pegar(bm, caja_redonda(c + afuera * (a - 0.27) + Vector((0, 0, b - 0.9)), (t, afuera, Vector((0, 0, 1))), (1.02, 0.72, 2.0), 0.32, M_BASE))
    # los botones de bisagra: un disco oscuro con su remache en la cara de afuera de cada rama
    br, bg = Q["boton"]
    info = []
    for i in (3, N - 4):
        c, t, afuera, arriba = marcos[i]
        a, b = medios(i)
        base = c + afuera * (a - 0.5) + arriba * (-b + 2.3)
        torno(bm, filetear([(0, 0), (br, 0), (br, 0.5 + bg), (0, 0.5 + bg)], [0.0, 0.3]), base, afuera, 20, M_OSC)
        domo(bm, base + afuera * (0.5 + bg), afuera, 0.7, 0.3, M_BASE)
        info.append([round(x, 1) for x in base])
    F.agregar(bm, pesos, "quijada")
    return dict(botones=info, marcos=N)


# ---------------------------------------------------------------- armar
def armar():
    F = Final()
    T = islas("Egg_Torax")
    info = {}
    costillas = sorted([i for i in T if i["tipo"] == "costilla"], key=lambda i: -i["c"].z)
    c = casco(F, costillas)
    info["casco"] = dict(th=[round(math.degrees(x)) for x in c["th"]], rejilla=c["rejilla"], caras=c["caras"], al_frente=c["al_frente"])
    info["columna"] = columna(F, [i for i in T if i["tipo"] == "vertebra"])
    izq = next(i for i in T if i["tipo"] == "hombro_l")
    der = next(i for i in T if i["tipo"] == "hombro_r")
    # la espalda del casco, para que el omóplato se apoye en ella
    pz = next(p for p in F.piezas if p[0] == "casco")
    casco_bvh = BVHTree.FromPolygons(F.cos, [c for c in F.caras if pz[1] <= c[0] < pz[2]])
    info["hombro"] = hombro(F, izq, der["pesos"], casco_bvh)
    info["quijada"] = quijada(F, islas("Egg_Jaw")[0])
    info["pierna"] = pierna(F)
    viejo = bpy.data.objects.get(NOMBRE)
    if viejo:
        me_v = viejo.data
        bpy.data.objects.remove(viejo, do_unlink=True)
        if me_v.users == 0:
            bpy.data.meshes.remove(me_v)
    me = bpy.data.meshes.new(NOMBRE)
    me.from_pydata([tuple(c) for c in F.cos], [], F.caras)
    me.update()
    for mat in materiales():
        me.materials.append(mat)
    me.polygons.foreach_set("material_index", F.mats)
    me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
    capa = me.uv_layers.new(name="UVMap")
    for pol, uvs in zip(me.polygons, F.uvs):
        if uvs:
            for k, li in enumerate(pol.loop_indices):
                capa.data[li].uv = uvs[k]
    me.validate()
    o = bpy.data.objects.new(NOMBRE, me)
    grupos = {}
    for i, pesos in enumerate(F.pesos):
        for h, w in pesos.items():
            if w <= 1e-4:
                continue
            g = grupos.get(h)
            if g is None:
                g = grupos[h] = o.vertex_groups.new(name=h)
            g.add([i], w, 'REPLACE')
    try:
        me.set_sharp_from_angle(angle=math.radians(46))
    except Exception:
        pass
    destino = bpy.data.objects["Egg_Torax"].users_collection[0]
    destino.objects.link(o)
    o.parent = ARM
    o.matrix_parent_inverse = Matrix.Identity(4)
    o.matrix_basis = Matrix.Identity(4)
    a = o.modifiers.new("Armature", 'ARMATURE'); a.object = ARM; a.use_vertex_groups = True
    o["piezas"] = json.dumps(F.piezas)
    info["grupos"] = sorted(grupos)
    info["piezas"] = {n: b - a_ for n, a_, b in F.piezas}
    return o, info


def todo():
    if ARM.animation_data:
        ARM.animation_data.action = None
    for pb in ARM.pose.bones:
        pb.location = (0, 0, 0); pb.rotation_quaternion = (1, 0, 0, 0); pb.rotation_euler = (0, 0, 0); pb.scale = (1, 1, 1)
    bpy.context.view_layer.update()
    o, info = armar()
    me = o.data
    me.calc_loop_triangles()
    info.update(triangulos=len(me.loop_triangles), vertices=len(me.vertices))
    return info


def exportar():
    """public/props/mecha.glb, con exportar_prop de exportar_animaciones.py (piel, Draco; el bisel a 3 segmentos)."""
    ruta = os.path.join(AQUI or os.path.dirname(bpy.data.filepath), "exportar_animaciones.py")
    if not os.path.exists(ruta):
        ruta = os.path.join(os.path.dirname(os.path.dirname(bpy.data.filepath)), "scripts", "skulley-anim", "exportar_animaciones.py")
    ns = {"__name__": "exportar"}
    exec(open(ruta, encoding="utf-8").read(), ns)
    ns["PROPS"].setdefault(NOMBRE, dict(archivo="mecha", piel=True, imagenes=False))
    return ns["exportar_prop"](NOMBRE)


# ---------------------------------------------------------------- fotos (toon aproximado, en los colores de Mecha)
SECUNDARIO = re.compile(r"^(c_lips|neck\.x|spine_0[12]\.x|shoulder|forearm_|hand|thumb|index|middle|ring|pinky|leg_|foot|toes)")
COLOR = dict(base=(0.92, 0.45, 0.025), sec=(1.0, 0.08, 0.29), osc=(0.03, 0.032, 0.04), cromo=(0.6, 0.62, 0.66))


def toon(nombre, color, brillo=True):
    m = bpy.data.materials.new(nombre)
    m.use_nodes = True
    nt = m.node_tree; nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    dif = nt.nodes.new("ShaderNodeBsdfDiffuse")
    s2r = nt.nodes.new("ShaderNodeShaderToRGB")
    rampa = nt.nodes.new("ShaderNodeValToRGB")
    rampa.color_ramp.interpolation = 'CONSTANT'
    e = rampa.color_ramp.elements
    e[0].position = 0.0; e[0].color = (0.40, 0.40, 0.46, 1)
    e[1].position = 0.12; e[1].color = (0.70, 0.70, 0.74, 1)
    e.new(0.38).color = (1.0, 1.0, 1.0, 1)
    mul = nt.nodes.new("ShaderNodeMix"); mul.data_type = 'RGBA'; mul.blend_type = 'MULTIPLY'
    mul.inputs[0].default_value = 1.0
    mul.inputs[7].default_value = (*color, 1)
    nt.links.new(dif.outputs[0], s2r.inputs[0])
    nt.links.new(s2r.outputs[0], rampa.inputs[0])
    nt.links.new(rampa.outputs[0], mul.inputs[6])
    final = mul.outputs[2]
    if brillo:
        gl = nt.nodes.new("ShaderNodeBsdfGlossy"); gl.inputs["Roughness"].default_value = 0.22
        s2 = nt.nodes.new("ShaderNodeShaderToRGB")
        r2 = nt.nodes.new("ShaderNodeValToRGB"); r2.color_ramp.interpolation = 'CONSTANT'
        r2.color_ramp.elements[0].color = (0, 0, 0, 1)
        r2.color_ramp.elements[1].position = 0.5; r2.color_ramp.elements[1].color = (0.55, 0.55, 0.55, 1)
        add = nt.nodes.new("ShaderNodeMix"); add.data_type = 'RGBA'; add.blend_type = 'ADD'; add.inputs[0].default_value = 1.0
        nt.links.new(gl.outputs[0], s2.inputs[0]); nt.links.new(s2.outputs[0], r2.inputs[0])
        nt.links.new(final, add.inputs[6]); nt.links.new(r2.outputs[0], add.inputs[7])
        final = add.outputs[2]
    em = nt.nodes.new("ShaderNodeEmission")
    nt.links.new(final, em.inputs[0])
    nt.links.new(em.outputs[0], out.inputs[0])
    return m


def emisivo(nombre, color, fuerza=2.0):
    m = bpy.data.materials.new(nombre)
    m.use_nodes = True
    nt = m.node_tree; nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial"); em = nt.nodes.new("ShaderNodeEmission")
    em.inputs[0].default_value = (*color, 1); em.inputs[1].default_value = fuerza
    nt.links.new(em.outputs[0], out.inputs[0])
    return m


def preparar_escena(con_mecha):
    """Materiales toon por zona (la regla del shader de Mecha: secundario si pesan más los huesos del secundario),
    sin el pelo, con el Cyborg (picos, ojo, brazo, tubos) y, con `con_mecha`, el torso y la quijada nuevos."""
    sc = bpy.context.scene
    mats = dict(base=toon("t_base", COLOR["base"]), sec=toon("t_sec", COLOR["sec"]), osc=toon("t_osc", COLOR["osc"]),
                cromo=toon("t_cromo", COLOR["cromo"]), foco=emisivo("t_foco", (1.0, 0.05, 0.02), 4.0),
                liquido=toon("t_liq", (0.25, 1.0, 0.45)), ojo=toon("t_ojo", (1.0, 0.85, 0.05)), pupila=toon("t_pup", (0.0, 0.0, 0.0), False))
    quitar = {"Egg_Eye_L", "Egg_Arm1_R", "Egg_EnergyBall"}
    if con_mecha:
        quitar |= {"Egg_Torax", "Egg_Jaw", "Egg_Leg1_L", "Egg_Leg2_L", "Egg_Foot_L"}
    for o in list(sc.objects):
        if o.type == 'LIGHT':
            o.hide_render = True
        if o.type != 'MESH':
            continue
        if o.name in quitar or not (o.name.startswith("Egg_") or o.name in ("Cyborg", NOMBRE)):
            o.hide_render = True
            continue
        if o.name == NOMBRE and not con_mecha:
            o.hide_render = True
            continue
        o.hide_render = False
        me = o.data
        if o.name == "Cyborg":
            nuevo = {"Cyborg_Metal": mats["sec"], "Cyborg_Oscuro": mats["osc"], "Cyborg_Cromo": mats["cromo"],
                     "Cyborg_Foco": mats["foco"], "Cyborg_Liquido": mats["liquido"]}
            for i, mt in enumerate(me.materials):
                me.materials[i] = nuevo.get(mt.name, mats["sec"]) if mt else mats["sec"]
            continue
        if o.name == NOMBRE:
            for i, mt in enumerate(me.materials):
                me.materials[i] = {"Mecha_Base": mats["base"], "Mecha_Sec": mats["sec"], "Mecha_Oscuro": mats["osc"], "Mecha_Liquido": mats["liquido"],
                                   "Mecha_Cromo": mats["cromo"], "Mecha_Foco": mats["foco"]}[mt.name]
            continue
        # cuerpo: sin el pelo, y cada cara de su zona
        nombres = [g.name for g in o.vertex_groups]
        zona = []
        for v in me.vertices:
            s = sum(g.weight for g in v.groups) or 1.0
            zona.append(sum(g.weight for g in v.groups if SECUNDARIO.match(nombres[g.group])) / s)
        viejos = [mt.name if mt else "" for mt in me.materials]
        bm = bmesh.new(); bm.from_mesh(me)
        pelo = [f for f in bm.faces if "air" in viejos[f.material_index]]
        bmesh.ops.delete(bm, geom=pelo, context='FACES')
        me.materials.clear()
        for k in ("base", "sec", "ojo", "pupila"):
            me.materials.append(mats[k])
        dl = bm.verts.layers.deform.active
        for f in bm.faces:
            vn = viejos[f.material_index] if f.material_index < len(viejos) else ""
            if vn == "Eyes":
                f.material_index = 2
            elif vn == "Pupils":
                f.material_index = 3
            elif o.name == "Egg_Head":
                f.material_index = 0
            else:
                z = sum(zona[v.index] for v in f.verts) / len(f.verts)
                f.material_index = 1 if z >= 0.5 else 0
        bm.to_mesh(me); bm.free()
    w = sc.world or bpy.data.worlds.new("w")
    sc.world = w
    w.use_nodes = True
    bg = w.node_tree.nodes.get("Background")
    bg.inputs[0].default_value = (0.0012, 0.022, 0.62, 1); bg.inputs[1].default_value = 1.0
    sol = bpy.data.lights.new("t_sol", 'SUN'); sol.energy = 3.5; sol.angle = 0.05
    so = bpy.data.objects.new("t_sol", sol); sc.collection.objects.link(so)
    so.rotation_euler = (math.radians(50), math.radians(-28), math.radians(-35))
    r = sc.render
    r.engine = "BLENDER_EEVEE"
    try:
        r.use_freestyle = True
        r.line_thickness_mode = 'ABSOLUTE'; r.line_thickness = 1.4
        vl = bpy.context.view_layer
        vl.use_freestyle = True
        fs = vl.freestyle_settings
        fs.crease_angle = math.radians(128)
        ls = fs.linesets[0] if fs.linesets else fs.linesets.new("ls")
        ls.select_by_visibility = True; ls.select_by_edge_types = True
        ls.select_silhouette = True; ls.select_border = True; ls.select_crease = True
        ls.linestyle.color = (0.01, 0.01, 0.02); ls.linestyle.thickness = 1.6
    except Exception as e:
        print("sin freestyle", e)
    try:
        sc.view_settings.view_transform = 'Standard'
    except Exception:
        pass


def foto(ruta, objetivo, desde, lente=60.0, ancho=800, alto=800, accion=None, cuadro=None):
    sc = bpy.context.scene; r = sc.render
    mw = ARM.matrix_world
    cd = bpy.data.cameras.new("t_cam"); cd.lens = lente; cd.clip_start = 0.01; cd.clip_end = 100
    cam = bpy.data.objects.new("t_cam", cd); sc.collection.objects.link(cam)
    tgt = mw @ Vector(objetivo); pos = mw @ Vector(desde)
    cam.location = pos
    cam.rotation_euler = (tgt - pos).to_track_quat('-Z', 'Y').to_euler()
    ad = ARM.animation_data or ARM.animation_data_create()
    if accion:
        act = bpy.data.actions[accion]
        ad.action = act
        if len(act.slots):
            ad.action_slot = act.slots[0]
        sc.frame_set(cuadro or 1)
    else:
        ad.action = None
        sc.frame_set(1)
    sc.camera = cam
    r.resolution_x = ancho; r.resolution_y = alto; r.resolution_percentage = 100
    r.filepath = ruta; r.image_settings.file_format = 'PNG'
    bpy.ops.render.render(write_still=True)
    bpy.data.objects.remove(cam, do_unlink=True)
    return ruta


TOMAS = {
    "frente": ((0, 0, 112), (0, -250, 118), 55),
    "tres_cuartos": ((0, 0, 112), (150, -195, 135), 55),
    "lado": ((0, 0, 112), (-250, 10, 118), 55),
    "espalda": ((0, 0, 110), (-130, 220, 132), 55),
    "pecho": ((0, -2, 96), (85, -120, 112), 60),
    "hombro_atras": ((15, 8, 109), (62, 82, 132), 75),
    "hombro_frente": ((14, -5, 110), (58, -72, 96), 75),
    "hombro_arriba": ((12, 2, 112), (38, -40, 175), 75),
    "costado": ((14, 0, 92), (95, -30, 100), 70),
    "espalda_cerca": ((0, 6, 98), (-85, 115, 115), 60),
    "pierna": ((11, -4, 34), (95, -150, 48), 60),
    "pierna_lado": ((11, -4, 34), (190, -10, 40), 60),
    "pierna_atras": ((11, -2, 34), (70, 160, 52), 60),
    "pie": ((11, -8, 6), (62, -62, 30), 75),
    "cuerpo": ((0, 0, 92), (120, -290, 110), 50),
    "quijada": ((0, -10, 128), (75, -105, 118), 85),
    "quijada_frente": ((0, -10, 128), (0, -150, 120), 85),
}


def fotos(carpeta, con_mecha=True, tomas=None):
    os.makedirs(carpeta, exist_ok=True)
    preparar_escena(con_mecha)
    out = []
    for nombre, (obj, desde, lente) in (tomas or TOMAS).items():
        out.append(foto(os.path.join(carpeta, nombre + ".png"), obj, desde, lente))
    return out


# ---------------------------------------------------------------- traspasos
ACCIONES = ("Propuesta_IdleFunky2", "Propuesta_IdleFunky", "Propuesta_CaminarBorracho", "Propuesta_Correr", "root|root|Iddle",
            "root|root|Walking", "Correr", "Propuesta_DormirEntra", "Dormir", "Propuesta_DormirSale")
BRAZOS = ("Egg_Arm2_L", "Egg_Arm2_R", "Egg_Arm1_L")


def _bvh_eval(o, dg, inv, sin_bisel=True):
    be = o.evaluated_get(dg)
    me = be.to_mesh()
    M = inv @ be.matrix_world
    pts = [M @ v.co for v in me.vertices]
    bvh = BVHTree.FromPolygons(pts, [list(p.vertices) for p in me.polygons])
    be.to_mesh_clear()
    return bvh, pts


def _adentro(p, bvh):
    """Si p queda dentro de un sólido cerrado: dos rayos, y con los dos cruza un número impar de caras. (Ver de qué
    lado queda de la cara más cercana da falsos positivos junto a las aristas biseladas.)"""
    for d in (Vector((0.31, 0.52, 0.79)).normalized(), Vector((-0.64, 0.27, -0.72)).normalized()):
        n = 0
        q = p.copy()
        for _ in range(60):
            hit, nrm, idx, dist = bvh.ray_cast(q, d)
            if hit is None:
                break
            n += 1
            q = hit + d * 1e-4
        if n % 2 == 0:
            return False
    return True


def _hondo(pts, bvh, tope=6.0):
    """Lo más hondo (cm) que un punto de pts queda dentro del sólido de ese BVH: la distancia a su superficie de los
    que de verdad están adentro."""
    peor = 0.0
    for p in pts:
        loc, nrm, idx, d = bvh.find_nearest(p, tope)
        if loc is None or d <= peor:
            continue
        if _adentro(p, bvh):
            peor = d
    return peor


def _poner_accion(nombre):
    """Pone la acción (o, sin nombre, la pose de reposo: quitar la acción deja la última pose) y regresa sus cuadros."""
    ad = ARM.animation_data or ARM.animation_data_create()
    act = bpy.data.actions.get(nombre) if nombre else None
    ad.action = act
    if act is None:
        for pb in ARM.pose.bones:
            pb.location = (0, 0, 0); pb.rotation_quaternion = (1, 0, 0, 0); pb.rotation_euler = (0, 0, 0); pb.scale = (1, 1, 1)
        bpy.context.view_layer.update()
        return None, [1]
    if len(act.slots):
        ad.action_slot = act.slots[0]
    return act, None


def revisar(acciones=ACCIONES, paso=3, salto=3):
    """Cuadro por cuadro, cuánto se meten los brazos (húmeros, el antebrazo y la mano izquierdos, el brazo robot del
    Cyborg) y el cráneo en el torso y la quijada: los de hueso y los mecha. Regresa por acción lo más hondo (cm) de
    cada uno y en qué cuadro, para comparar: lo mecha no debe meterse más que lo de hueso."""
    o = bpy.data.objects[NOMBRE]
    bis = o.modifiers.get("Bisel")
    if bis:
        bis.show_viewport = False
    cy = bpy.data.objects.get("Cyborg")
    if cy and cy.modifiers.get("Bisel_cy"):
        cy.modifiers["Bisel_cy"].show_viewport = False
    inv = ARM.matrix_world.inverted()
    sc = bpy.context.scene
    ad = ARM.animation_data or ARM.animation_data_create()
    out = {}
    hueso = [bpy.data.objects["Egg_Torax"], bpy.data.objects["Egg_Jaw"]]
    de_vert = {}
    for nombre_p, a_, b_ in json.loads(o["piezas"]):
        for i in range(a_, b_):
            de_vert[i] = GRUPO_DE[nombre_p]
    try:
        for nombre in acciones:
            act = bpy.data.actions.get(nombre)
            if not act:
                continue
            ad.action = act
            if len(act.slots):
                ad.action_slot = act.slots[0]
            f0, f1 = int(act.frame_range[0]), int(act.frame_range[1])
            peor = dict(hueso=(0.0, None, None), mecha=(0.0, None, None))
            for f in range(f0, f1 + 1, paso):
                sc.frame_set(f)
                dg = bpy.context.evaluated_depsgraph_get()
                oe = o.evaluated_get(dg)
                me_ = oe.to_mesh()
                Mm = inv @ oe.matrix_world
                pm = [Mm @ v.co for v in me_.vertices]
                cm = [list(p.vertices) for p in me_.polygons if de_vert[p.vertices[0]] not in SIN_BRAZOS]
                oe.to_mesh_clear()
                blancos = dict(mecha=[BVHTree.FromPolygons(pm, cm)], hueso=[_bvh_eval(h, dg, inv)[0] for h in hueso])
                brazos = []
                for n in BRAZOS:
                    b = bpy.data.objects.get(n)
                    if b:
                        _, pts = _bvh_eval(b, dg, inv)
                        brazos.append((n, pts[::salto]))
                if cy:
                    _, pts = _bvh_eval(cy, dg, inv)
                    brazos.append(("Cyborg", pts[::salto]))
                for clave, bvhs in blancos.items():
                    for n, pts in brazos:
                        for bvh in bvhs:
                            h = _hondo(pts, bvh)
                            if h > peor[clave][0]:
                                peor[clave] = (round(h, 2), f, n)
            out[nombre] = peor
    finally:
        ad.action = None
        if bis:
            bis.show_viewport = True
    return out


GRUPO_DE = dict(casco="casco", remaches="casco", tubo_pecho="casco", collarines_pecho="casco", vertebra="columna", fuelle="columna", collarines="columna", tubo_columna="columna", collarines_columna="columna",
                hombro_l="hombro_l", hombro_r="hombro_r", omoplato_l="omoplato_l", omoplato_r="omoplato_r", perno_l="perno_l", perno_r="perno_r", rotula_l="rotula_l", rotula_r="rotula_r",
                hombrera_l="hombrera_l", hombrera_r="hombrera_r", quijada="quijada",
                cadera="cadera", muslo="muslo", espinilla="espinilla", tobillo="espinilla", pie="pie", puntera="puntera")
# lo que no debe tocarse (el casco y la columna sí: las puntas del casco entran en los tambores)
PARES = (("hombro_l", "casco"), ("hombro_r", "casco"), ("omoplato_l", "columna"), ("omoplato_r", "columna"), ("hombro_l", "columna"), ("hombro_r", "columna"),
         ("quijada", "columna"), ("casco", "hombro_l"), ("casco", "hombro_r"),
         ("hombrera_l", "hombro_l"), ("hombrera_r", "hombro_r"), ("hombrera_l", "casco"), ("hombrera_r", "casco"),
         ("muslo", "casco"), ("muslo", "columna"), ("puntera", "espinilla"))
# lo que debe seguir tocándose (para imprimirlo de una pieza): cuántos vértices de uno quedan dentro del otro
UNIONES = (("casco", "columna"), ("perno_l", "casco"), ("perno_r", "casco"), ("omoplato_l", "casco"), ("omoplato_r", "casco"), ("hombro_l", "rotula_l"), ("muslo", "cadera"), ("espinilla", "muslo"), ("espinilla", "pie"), ("puntera", "pie"))
# en lo que los brazos entran a propósito (la rótula y la hombrera del hombro)
SIN_BRAZOS = ("rotula_l", "rotula_r", "hombrera_l", "hombrera_r")


def revisar_propio(acciones=(None, "Propuesta_IdleFunky2", "Propuesta_CaminarBorracho", "Propuesta_Correr", "root|root|Iddle", "root|root|Walking"), paso=4):
    """Cuánto se mete una pieza mecha en otra con la que no debe tocarse (el hombro en el casco o en la columna, la
    columna en el casco, la quijada en la columna), en reposo y cuadro por cuadro: los vértices de una contra la malla
    posada de la otra. Regresa por acción lo más hondo (cm), en qué cuadro y entre qué par."""
    o = bpy.data.objects[NOMBRE]
    piezas = json.loads(o["piezas"])
    de_vert = {}
    for nombre, a, b in piezas:
        for i in range(a, b):
            de_vert[i] = GRUPO_DE[nombre]
    inv = ARM.matrix_world.inverted()
    sc = bpy.context.scene
    ad = ARM.animation_data or ARM.animation_data_create()
    out = {}
    try:
        for nombre in acciones:
            if nombre and not bpy.data.actions.get(nombre):
                continue
            act, cuadros = _poner_accion(nombre)
            if act:
                cuadros = range(int(act.frame_range[0]), int(act.frame_range[1]) + 1, paso)
            peor = (0.0, None, None)
            unidas = {}
            for f in cuadros:
                sc.frame_set(f)
                dg = bpy.context.evaluated_depsgraph_get()
                oe = o.evaluated_get(dg)
                me = oe.to_mesh()
                M = inv @ oe.matrix_world
                pts = [M @ v.co for v in me.vertices]
                caras = {}
                for p in me.polygons:
                    caras.setdefault(de_vert[p.vertices[0]], []).append(list(p.vertices))
                bvh = {g: BVHTree.FromPolygons(pts, c) for g, c in caras.items()}
                verts = {}
                for i, g in de_vert.items():
                    verts.setdefault(g, []).append(i)
                oe.to_mesh_clear()
                for a, b in PARES:
                    if a not in verts or b not in bvh:
                        continue
                    h = _hondo([pts[i] for i in verts[a][::2]], bvh[b], 3.0)
                    if h > peor[0]:
                        peor = (round(h, 2), f, f"{a} en {b}")
                for a, b in UNIONES:
                    if a not in verts or b not in bvh:
                        continue
                    n = sum(1 for i in verts[a][::3] if bvh[b].find_nearest(pts[i], 4.0)[0] is not None and _adentro(pts[i], bvh[b]))
                    clave = f"{a} en {b}"
                    unidas[clave] = min(unidas.get(clave, 10 ** 9), n)
            out[nombre or "reposo"] = dict(roce=peor, unidas=dict(unidas))
    finally:
        ad.action = None
    return out


PIERNA_GRUPOS = ("cadera", "muslo", "espinilla", "pie", "puntera")


def revisar_ropa(prendas=("Chamarra", "Hoodie", "Inflada", "Mochila", "Pantalones", "Boxers", "Botas", "Tenis"),
                 acciones=(None, "Propuesta_IdleFunky2", "Propuesta_CaminarBorracho", "Propuesta_Correr"), paso=6):
    """Si lo mecha (y lo de hueso que reemplaza) se sale de cada prenda: un rayo del eje del cuerpo a cada vértice
    (el del pecho para el torso, el de los huesos de la pierna para la pierna); si cruza la prenda antes de llegar,
    ese vértice quedó afuera. El pie no cuenta con las botas ni los tenis (se esconde, como el de hueso). Regresa
    por prenda cuántos vértices salen y lo más que salen (cm), de lo mecha y de lo de hueso. La rótula y la hombrera
    del hombro no entran: se esconden con la chamarra, el hoodie y la inflada; con la mochila se cuenta cuántas
    caras suyas tocan las de ella."""
    o = bpy.data.objects[NOMBRE]
    inv = ARM.matrix_world.inverted()
    sc = bpy.context.scene
    out = {}
    de_vert = {}
    for nombre_p, a_, b_ in json.loads(o["piezas"]):
        for i in range(a_, b_):
            de_vert[i] = GRUPO_DE[nombre_p]
    torso_h = [bpy.data.objects["Egg_Torax"]]
    pierna_h = [bpy.data.objects[n] for n in ("Egg_Leg2_L", "Egg_Leg1_L")]
    pie_h = [bpy.data.objects["Egg_Foot_L"]]
    hb = ARM.pose.bones
    de_torso = ("Chamarra", "Hoodie", "Inflada", "Mochila")
    con_pie = ("Pantalones", "Boxers")

    def ejes_torso():
        out_ = []
        for n in ("spine_01.x", "spine_02.x", "spine_03.x", "neck.x"):
            b = hb[n]
            for t in (0.0, 0.25, 0.5, 0.75, 1.0):
                out_.append(b.head + (b.tail - b.head) * t + Vector((0, -9.0 if n != "neck.x" else -3.0, 0)))
        return out_

    def ejes_pierna():
        out_ = []
        for n in ("thigh_stretch.l", "leg_stretch.l", "foot.l", "toes_01.l"):
            b = hb[n]
            fin = hb["leg_stretch.l"].head if n == "thigh_stretch.l" else (hb["foot.l"].head if n == "leg_stretch.l" else b.tail)
            for t in (0.0, 0.2, 0.4, 0.6, 0.8, 1.0):
                out_.append(b.head + (fin - b.head) * t)
        return out_

    def salen(pts, bvh, ejes, por_z):
        n, peor = 0, 0.0
        for p in pts:
            c = min(ejes, key=(lambda e: abs(e.z - p.z)) if por_z else (lambda e: (e - p).length_squared))
            d = p - c
            L = d.length
            if L < 1e-3:
                continue
            hit, nrm, idx, dist = bvh.ray_cast(c, d / L, L)
            if hit is not None:
                n += 1
                peor = max(peor, L - dist)
        return n, round(peor, 2)
    try:
        for nombre in acciones:
            act, cuadros = _poner_accion(nombre)
            if act:
                cuadros = range(int(act.frame_range[0]), int(act.frame_range[1]) + 1, paso)
            res = {}
            for f in cuadros:
                sc.frame_set(f)
                dg = bpy.context.evaluated_depsgraph_get()
                et, ep = ejes_torso(), ejes_pierna()
                be = o.evaluated_get(dg); me = be.to_mesh(); M = inv @ be.matrix_world
                todos = [M @ v.co for v in me.vertices]
                be.to_mesh_clear()
                grupos = {}
                for i in range(0, len(todos), 2):
                    grupos.setdefault(de_vert[i], []).append(todos[i])
                m_torso = [p for g, l in grupos.items() if g not in PIERNA_GRUPOS and g != "quijada" and g not in SIN_BRAZOS for p in l]
                caras_h = [list(pl.vertices) for pl in o.data.polygons if de_vert[pl.vertices[0]] in SIN_BRAZOS]
                bvh_hombros = BVHTree.FromPolygons(todos, caras_h)
                m_pierna = [p for g in ("muslo", "espinilla") for p in grupos.get(g, [])]
                m_pie = [p for g in ("pie", "puntera") for p in grupos.get(g, [])]
                h_torso = [p for h in torso_h for p in _bvh_eval(h, dg, inv)[1][::4]]
                h_pierna = [p for h in pierna_h for p in _bvh_eval(h, dg, inv)[1][::3]]
                h_pie = [p for h in pie_h for p in _bvh_eval(h, dg, inv)[1][::3]]
                for pr in prendas:
                    b = bpy.data.objects.get(pr)
                    if not b:
                        continue
                    bvh, _ = _bvh_eval(b, dg, inv)
                    if pr in de_torso:
                        nm, pmx = salen(m_torso, bvh, et, True)
                        nh, phx = salen(h_torso, bvh, et, True)
                    else:
                        mp, hp = (m_pierna + m_pie, h_pierna + h_pie) if pr in con_pie else (m_pierna, h_pierna)
                        nm, pmx = salen(mp, bvh, ep, False)
                        nh, phx = salen(hp, bvh, ep, False)
                    a = res.get(pr, dict(mecha=(0, 0.0), hueso=(0, 0.0)))
                    res[pr] = dict(mecha=(max(a["mecha"][0], nm), max(a["mecha"][1], pmx)), hueso=(max(a["hueso"][0], nh), max(a["hueso"][1], phx)))
                    if pr == "Mochila":
                        res["Mochila_toca_hombros"] = max(res.get("Mochila_toca_hombros", 0), len(bvh.overlap(bvh_hombros)))
            out[nombre or "reposo"] = res
    finally:
        _poner_accion(None)
    return out

if __name__ == "__main__":
    args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    i = 0
    while i < len(args):
        a = args[i]
        if a == "todo":
            print("MECHA", json.dumps(todo()))
        elif a == "fotos":
            i += 1
            print("MECHA fotos", fotos(args[i]))
        elif a == "exportar":
            print("MECHA exportado", exportar())
        elif a == "revisar":
            print("MECHA revisar", json.dumps(revisar()))
        elif a == "propio":
            print("MECHA propio", json.dumps(revisar_propio()))
        elif a == "ropa":
            print("MECHA ropa", json.dumps(revisar_ropa()))
        elif a == "antes":
            i += 1
            print("MECHA antes", fotos(args[i], con_mecha=False))
        i += 1
