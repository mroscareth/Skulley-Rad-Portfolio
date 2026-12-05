"""
El ZIP que se descarga con los archivos de Mecha-Skulley (Oscar, 2026-12-04: "un Zip file bien organizado, con carpetas
bien nombradas", con un readme de agradecimiento que aclara que la marca y los personajes están registrados y que el
donativo da licencia de uso personal y comercial con mención explícita a la marca y al creador).

Toma el .blend y el STL que dejan mecha_entrega.py / cyborg_entrega.py y arma:
    LEEME.txt                      (español)
    README.txt                     (inglés)
    Blender/<Prefijo>.blend
    Impresion 3D - 3D print/<Prefijo>_idle_1-10_mm.stl
La tienda le agrega en la raíz LICENCIA.txt o LICENSE.txt con los datos de quien la descarga (shop-watermark.php):
por eso los textos de aquí no se llaman así. Nombres sin acentos: los descompresores de Windows los rompen.

Uso (Python normal, sin Blender):
    python scripts/skulley-anim/empacar_entrega.py <carpeta> [mecha|rusted]
"""
import os, sys, zipfile, time

VARIANTES = {
    # apoyo: cómo se llevó los archivos quien los abre (el producto 5 es un donativo; el 4 se compra)
    "mecha": dict(prefijo="SkulleyMecha", nombre="Mecha-Skulley", apoyo_es="Tu donativo", apoyo_en="Your donation",
                  version_es="la versión Mecha (plástico de dos colores)", version_en="the Mecha version (two-tone plastic)"),
    "rusted": dict(prefijo="SkulleyCyborg", nombre="Mecha-Skulley Rusted", apoyo_es="Tu compra", apoyo_en="Your purchase",
                   version_es="la versión Rusted (acero con óxido)", version_en="the Rusted version (rusty steel)"),
}
CARPETA_BLEND = "Blender"
CARPETA_STL = "Impresion 3D - 3D print"
CREDITO = "Skulley Rad® by Oscar Moctezuma · skulleyrad.com"


def leeme(v, blend, stl):
    return f"""MECHA-SKULLEY · ARCHIVOS
{"=" * 24}

¡Gracias!

Gracias por apoyar mi trabajo. {v['apoyo_es']} me ayuda a seguir haciendo personajes, juguetes y todo lo que
vive en skulleyrad.com. Espero que les saques mucho provecho a estos archivos.


QUÉ TRAE
--------

{CARPETA_BLEND}/{blend}
    Skulley en {v['version_es']}, listo para animar en Blender 5.3 o más nuevo.
    - El esqueleto con su rig de control (piernas y brazos IK/FK, interruptores en el hueso ctl_ajustes).
    - Las animaciones del juego: Idle, Idle funky, Idle funky 2, Caminar, Caminar funky, Correr y Correr funky
      (a 30 cuadros por segundo), y Plantilla_rig para empezar una animación tuya.
    - Materiales listos y todo empacado: no necesita archivos extra.
    - Escala real: Skulley mide 1.8 m.

{CARPETA_STL}/{stl}
    Skulley en la pose del idle del juego, para imprimir en 3D.
    - En milímetros, a escala 1:10 (unos 18 cm de alto con todo y base).
    - Todas las piezas en un solo archivo, sobre una base redonda. Se enciman en las uniones a propósito:
      el laminador las junta en una sola pieza.

LICENCIA.txt
    La agrega la tienda con tus datos y tu pedido. Cada copia de este ZIP es personal.


LA MARCA Y TU LICENCIA
----------------------

Skulley Rad® y sus personajes son marcas registradas de Oscar Moctezuma Rodríguez, y los diseños y estos
archivos son obra suya. {v['apoyo_es']} te da una licencia para usarlos en proyectos personales y comerciales,
con estas condiciones:

Puedes:
  - Usarlos en renders, ilustraciones, animaciones, videos, juegos y proyectos para clientes.
  - Modificarlos, animarlos y adaptarlos a lo que necesites.
  - Imprimirlos en 3D y vender lo que hagas con ellos.

Siempre con mención explícita a la marca y al creador, visible en el proyecto (en los créditos, la descripción
o el empaque):

    {CREDITO}

No puedes:
  - Compartir, revender ni publicar los archivos (el .blend, el STL o versiones modificadas) para que otros
    los descarguen.
  - Presentar a Skulley Rad o a sus personajes como tuyos, ni registrarlos como marca, logotipo o personaje
    propio.
  - Usarlos de forma que parezca que Skulley Rad o Oscar Moctezuma respaldan tu proyecto, más allá del crédito.

La licencia es para ti y no se transfiere. Para cualquier otro uso, escríbeme y lo platicamos.


CONTACTO
--------

hola@skulleyrad.com
skulleyrad.com

Saludos,
Oscar
"""


def readme(v, blend, stl):
    return f"""MECHA-SKULLEY · FILES
{"=" * 21}

Thank you!

Thanks for supporting my work. {v['apoyo_en']} helps me keep making characters, toys and everything else that
lives on skulleyrad.com. I hope you get a lot out of these files.


WHAT'S INSIDE
-------------

{CARPETA_BLEND}/{blend}
    Skulley in {v['version_en']}, ready to animate in Blender 5.3 or newer.
    - The skeleton with its control rig (IK/FK legs and arms, switches on the ctl_ajustes bone).
    - The game's animations: Idle, Idle funky, Idle funky 2, Caminar (walk), Caminar funky, Correr (run) and
      Correr funky (at 30 frames per second), plus Plantilla_rig to start an animation of your own.
    - Ready-made materials and everything packed: no extra files needed.
    - Real-world scale: Skulley is 1.8 m tall.

{CARPETA_STL}/{stl}
    Skulley in the game's idle pose, for 3D printing.
    - In millimeters, at 1:10 scale (about 18 cm tall including the base).
    - Every piece in a single file, on a round base. They overlap at the joints on purpose: the slicer merges
      them into one solid.

LICENSE.txt
    Added by the shop with your details and your order. Every copy of this ZIP is personal.


THE BRAND AND YOUR LICENSE
--------------------------

Skulley Rad® and its characters are registered trademarks of Oscar Moctezuma Rodríguez, and the designs and
these files are his work. {v['apoyo_en']} grants you a license to use them in personal and commercial projects,
under these terms:

You may:
  - Use them in renders, illustrations, animations, videos, games and client projects.
  - Modify, animate and adapt them to whatever you need.
  - 3D print them and sell what you make with them.

Always with explicit credit to the brand and the creator, visible in the project (in the credits, the
description or the packaging):

    {CREDITO}

You may not:
  - Share, resell or publish the files (the .blend, the STL or modified versions) for others to download.
  - Present Skulley Rad or its characters as your own, or register them as your own trademark, logo or
    character.
  - Use them in a way that suggests Skulley Rad or Oscar Moctezuma endorses your project, beyond the credit.

The license is for you and can't be transferred. For any other use, write to me and we'll talk.


CONTACT
-------

hola@skulleyrad.com
skulleyrad.com

Cheers,
Oscar
"""


def crlf(t):
    return t.replace("\r\n", "\n").replace("\n", "\r\n").encode("utf-8")


def empacar(carpeta, variante="mecha"):
    v = VARIANTES[variante]
    blend = v["prefijo"] + ".blend"
    stl = v["prefijo"] + "_idle_1-10_mm.stl"
    for f in (blend, stl):
        if not os.path.isfile(os.path.join(carpeta, f)):
            raise SystemExit(f"falta {f} en {carpeta}")
    ruta = os.path.join(carpeta, v["prefijo"] + ".zip")
    fecha = time.localtime()[:6]

    def texto(z, nombre, contenido):
        info = zipfile.ZipInfo(nombre, fecha)
        info.compress_type = zipfile.ZIP_DEFLATED
        z.writestr(info, crlf(contenido))

    tmp = ruta + ".tmp"
    with zipfile.ZipFile(tmp, "w", zipfile.ZIP_DEFLATED) as z:
        texto(z, "LEEME.txt", leeme(v, blend, stl))
        texto(z, "README.txt", readme(v, blend, stl))
        z.write(os.path.join(carpeta, blend), f"{CARPETA_BLEND}/{blend}")
        z.write(os.path.join(carpeta, stl), f"{CARPETA_STL}/{stl}")
    os.replace(tmp, ruta)
    return ruta


if __name__ == "__main__":
    args = sys.argv[1:]
    if not args:
        raise SystemExit(__doc__)
    r = empacar(args[0], args[1] if len(args) > 1 else "mecha")
    with zipfile.ZipFile(r) as z:
        for i in z.infolist():
            print(f"{i.file_size:>12}  {i.filename}")
    print("ZIP", r, os.path.getsize(r))
