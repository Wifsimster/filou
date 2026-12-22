"""Sculpte les personnages et les exporte en glTF.

    blender --background --python outils/personnages.py -- [dossier d'aperçu]

Chaque partie mobile est un objet dont l'origine est l'articulation : le jeu
anime ces parties directement, sans squelette. Les matières portent un nom que
le jeu reconnaît pour choisir la couleur (peau, cheveux, écharpe…).

Repère Blender : Z vers le haut, le personnage regarde vers -Y.
"""

import math
import sys
from pathlib import Path

import bpy
from mathutils import Vector

RACINE = Path(__file__).resolve().parent.parent
SORTIE = RACINE / "client" / "public" / "modeles"
APERCU = Path(sys.argv[sys.argv.index("--") + 1]) if "--" in sys.argv else None

TEINTES = {
    "peau": "#f2c6a0", "cheveux": "#5b3a29", "tunique": "#3f8f8a", "pantalon": "#5a5470",
    "bottes": "#8a5a3c", "echarpe": "#e8643c", "oeil": "#2b2530", "blanc": "#ffffff",
    "joue": "#f09a86", "bouche": "#a8483f", "sac": "#c98d4e", "roux": "#ee7f35",
    "creme": "#fff1dc", "brun": "#5a3428", "nez": "#33262b", "chut": "#a9b8f0",
    "langue": "#ef7f7f", "or": "#f4c44e",
}


def matiere(nom):
    m = bpy.data.materials.get(nom)
    if m:
        return m
    m = bpy.data.materials.new(nom)
    h = TEINTES[nom].lstrip("#")
    srgb = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    rgb = [c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in srgb]
    m.diffuse_color = (*rgb, 1)
    m.use_nodes = True
    p = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    p.inputs["Base Color"].default_value = (*rgb, 1)
    p.inputs["Roughness"].default_value = 1
    return m


def activer(o):
    bpy.ops.object.select_all(action="DESELECT")
    o.select_set(True)
    bpy.context.view_layer.objects.active = o


def boule(x, y, z, r, e=(1, 1, 1), rot=(0, 0, 0), seg=24):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=seg, ring_count=seg // 2, radius=r, location=(x, y, z), rotation=rot)
    o = bpy.context.object
    o.scale = e
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    return o


def tube(points, rayons, cotes=16):
    """Une forme allongée qui suit des points, arrondie aux deux bouts."""
    objets = []
    for i in range(len(points) - 1):
        a, b = Vector(points[i]), Vector(points[i + 1])
        n = max(2, int((b - a).length / (min(rayons) * 0.35)))
        for k in range(n + 1):
            t = k / n
            p = a.lerp(b, t)
            r = rayons[i] * (1 - t) + rayons[i + 1] * t
            objets.append(boule(p.x, p.y, p.z, r, seg=cotes))
    return objets


def joindre(objets):
    activer(objets[0])
    for o in objets:
        o.select_set(True)
    bpy.ops.object.join()
    o = bpy.context.object
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    return o


def fondre(objets, voxel=0.022, lissage=6, triangles=900):
    """Fond des volumes en une seule peau continue, comme de la pâte à modeler."""
    o = joindre(objets)
    r = o.modifiers.new("r", "REMESH")
    r.mode = "VOXEL"
    r.voxel_size = voxel
    s = o.modifiers.new("s", "SMOOTH")
    s.factor = 0.6
    s.iterations = lissage
    bpy.ops.object.modifier_apply(modifier="r")
    bpy.ops.object.modifier_apply(modifier="s")
    compte = sum(len(p.vertices) - 2 for p in o.data.polygons)
    if compte > triangles:
        d = o.modifiers.new("d", "DECIMATE")
        d.ratio = triangles / compte
        bpy.ops.object.modifier_apply(modifier="d")
    return o


def finir(o, nom, pivot, matieres):
    """Nomme la partie, pose son articulation, colorie ses faces.

    `matieres` est un nom, ou une fonction (centre, normale) -> nom."""
    o.name = o.data.name = nom
    o.data.materials.clear()
    if isinstance(matieres, str):
        o.data.materials.append(matiere(matieres))
        for p in o.data.polygons:
            p.material_index = 0
    else:
        rangs = {}
        for p in o.data.polygons:
            m = matieres(p.center, p.normal)
            if m not in rangs:
                rangs[m] = len(rangs)
                o.data.materials.append(matiere(m))
            p.material_index = rangs[m]
    for p in o.data.polygons:
        p.use_smooth = True
    bpy.context.scene.cursor.location = pivot
    activer(o)
    bpy.ops.object.origin_set(type="ORIGIN_CURSOR")
    return o


def oeil(nom, x, y, z, r, h=1.35, tourne=0.0):
    """Un œil ovale, avec deux reflets."""
    fond = finir(boule(x, y, z, r, (0.85, 0.42, h), (0, 0, tourne), 16), nom, (x, y, z), "oeil")
    avant = Vector((math.sin(tourne), -math.cos(tourne), 0))
    p = Vector((x, y, z)) + avant * r * 0.36
    eclat = joindre([
        boule(p.x - r * 0.24, p.y, p.z + r * h * 0.42, r * 0.3, (1, 0.5, 1.1), (0, 0, tourne), 10),
        boule(p.x + r * 0.26, p.y, p.z - r * h * 0.36, r * 0.15, (1, 0.5, 1), (0, 0, tourne), 8),
    ])
    finir(eclat, nom + "_eclat", (x, y, z), "blanc")
    parenter(eclat, fond)
    return fond


def sourire(nom, x, y, z, largeur, epaisseur, mat, tourne=0.0):
    points = []
    for i in range(9):
        a = math.pi * (1.18 + 0.64 * i / 8)
        points.append((x + math.cos(a) * largeur, y + abs(math.cos(a)) * largeur * 0.25, z + math.sin(a) * largeur + largeur))
    return finir(joindre(tube(points, [epaisseur] * 9, 8)), nom, (x, y, z), mat)


def parenter(enfant, parent):
    monde = enfant.matrix_world.copy()
    enfant.parent = parent
    enfant.matrix_parent_inverse = parent.matrix_world.inverted()
    enfant.matrix_world = monde


def vider():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def exporter(nom):
    SORTIE.mkdir(parents=True, exist_ok=True)
    chemin = SORTIE / f"{nom}.glb"
    bpy.ops.export_scene.gltf(
        filepath=str(chemin), export_format="GLB", export_apply=True, export_yup=True,
        export_texcoords=False, export_animations=False, export_materials="EXPORT",
    )
    total = sum(len(p.vertices) - 2 for o in bpy.data.objects if o.type == "MESH" for p in o.data.polygons)
    print(f"{nom} : {total} triangles, {chemin.stat().st_size // 1024} Ko")
    if APERCU:
        apercu(nom)


def apercu(nom):
    s = bpy.context.scene
    s.render.engine = "BLENDER_WORKBENCH"
    s.display.shading.light = "STUDIO"
    s.display.shading.color_type = "MATERIAL"
    s.display.shading.show_cavity = True
    s.render.resolution_x = s.render.resolution_y = 640
    s.world = s.world or bpy.data.worlds.new("w")
    boites = [o.matrix_world @ Vector(c) for o in bpy.data.objects if o.type == "MESH" for c in o.bound_box]
    centre = sum(boites, Vector()) / len(boites)
    taille = max((b - centre).length for b in boites)
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    s.collection.objects.link(cam)
    s.camera = cam
    for vue, angle in (("face", 0.45), ("dos", 2.7)):
        cam.location = centre + Vector((math.sin(angle), -math.cos(angle), 0.3)) * taille * 3.4
        cam.rotation_euler = (centre - cam.location).to_track_quat("-Z", "Y").to_euler()
        s.render.filepath = str(APERCU / f"{nom}-{vue}.png")
        bpy.ops.render.render(write_still=True)


# ───────────────────────── L'enfant ─────────────────────────

def enfant():
    vider()
    # Tunique évasée, serrée à la taille.
    corps = fondre(
        tube([(0, 0, 0.66), (0, 0, 0.52), (0, 0, 0.36)], [0.115, 0.15, 0.2])
        + [boule(0, 0, 0.33, 0.215, (1, 0.92, 0.55))],
        triangles=700,
    )
    finir(corps, "corps", (0, 0, 0.36), lambda c, n: "pantalon" if c.z < 0.255 else "tunique")

    tete = fondre([
        boule(0, 0, 0.98, 0.262, (1.04, 0.96, 0.96)),
        boule(0, -0.05, 0.9, 0.2, (1.1, 0.95, 0.8)),
        boule(0.262, 0.01, 0.95, 0.058, (0.6, 1, 1.15)),
        boule(-0.262, 0.01, 0.95, 0.058, (0.6, 1, 1.15)),
        boule(0, -0.268, 0.935, 0.03),
    ], voxel=0.018, lissage=4, triangles=1500)
    finir(tete, "tete", (0, 0, 0.74), "peau")

    for s, cote in ((1, "g"), (-1, "d")):
        parenter(oeil(f"oeil_{cote}", s * 0.1, -0.243, 0.975, 0.04, 1.4, s * 0.36), tete)
        joue = finir(boule(s * 0.165, -0.2, 0.888, 0.044, (1, 0.35, 0.72), (0, 0, s * 0.68), 12), f"joue_{cote}", (0, 0, 0.74), "joue")
        parenter(joue, tete)
        bras = fondre(
            tube([(s * 0.13, 0, 0.62), (s * 0.235, -0.005, 0.5), (s * 0.27, -0.03, 0.4)], [0.056, 0.06, 0.068], 12)
            + [boule(s * 0.278, -0.036, 0.352, 0.058)],
            triangles=420,
        )
        finir(bras, f"bras_{cote}", (s * 0.13, 0, 0.61), lambda c, n: "peau" if c.z < 0.372 else "tunique")
        jambe = fondre(
            tube([(s * 0.085, 0, 0.28), (s * 0.088, 0, 0.1)], [0.076, 0.07], 12)
            + [boule(s * 0.09, -0.035, 0.06, 0.082, (0.95, 1.4, 0.74))],
            triangles=420,
        )
        finir(jambe, f"jambe_{cote}", (s * 0.085, 0, 0.29), lambda c, n: "bottes" if c.z < 0.15 else "pantalon")
    parenter(sourire("bouche", 0, -0.252, 0.858, 0.05, 0.0085, "bouche"), tete)

    # Écharpe nouée, dont le pan flotte derrière.
    tour = [(math.cos(a) * 0.145, math.sin(a) * 0.135, 0.715 + math.sin(a) * 0.012) for a in [i * math.pi / 8 for i in range(17)]]
    echarpe = fondre(tube(tour, [0.056] * 17, 10), triangles=600)
    finir(echarpe, "echarpe", (0, 0, 0.7), "echarpe")
    pan = fondre(tube([(0.07, 0.13, 0.72), (0.1, 0.21, 0.6), (0.11, 0.25, 0.44)], [0.04, 0.052, 0.062], 10), triangles=300)
    pan.scale = (1, 0.55, 1)
    finir(pan, "pan", (0.07, 0.12, 0.72), "echarpe")

    # Sacoche : elle garde le livre des sons.
    sac = fondre([boule(0.19, 0.03, 0.34, 0.09, (0.55, 1.05, 0.95))], triangles=260)
    finir(sac, "sac", (0, 0, 0.36), "sac")

    # Trois coiffures ; le jeu n'en montre qu'une.
    calotte = lambda: [boule(0, 0.03, 1.03, 0.272, (1.05, 1.0, 0.92))]
    meches = [(-0.17, -0.19, 1.11), (-0.06, -0.225, 1.15), (0.07, -0.222, 1.15), (0.18, -0.175, 1.1)]
    courts = calotte() + [boule(x, y, z, 0.082, (1, 0.7, 0.8), (0.5, 0, x * 2)) for x, y, z in meches]
    courts += [boule(0.03, 0.02, 1.29, 0.075, (0.6, 1, 1), (0.5, 0.3, 0)), boule(-0.1, 0.06, 1.27, 0.07), boule(0.15, 0.08, 1.24, 0.07)]
    courts += [boule(s * 0.24, 0.07, 0.98, 0.085, (0.5, 1, 1.3)) for s in (1, -1)] + [boule(0, 0.2, 0.93, 0.13, (1.5, 0.7, 1.2))]
    longs = calotte() + [boule(x, y, z, 0.085, (1.1, 0.6, 0.8)) for x, y, z in meches]
    for s in (1, -1):
        longs += tube([(s * 0.23, 0.05, 1.0), (s * 0.265, 0.06, 0.84), (s * 0.22, 0.04, 0.72)], [0.09, 0.085, 0.055], 12)
    longs += [boule(0, 0.2, 0.9, 0.18, (1.35, 0.65, 1.3))]
    boucles = calotte()
    for i in range(46):
        y = 1 - 2 * (i + 0.5) / 46
        r = math.sqrt(1 - y * y)
        a = i * 2.39996
        p = Vector((math.cos(a) * r, math.sin(a) * r, y))
        # Le visage reste dégagé.
        if p.y < -0.42 and p.z < 0.42 or p.z < -0.5:
            continue
        boucles.append(boule(p.x * 0.29, 0.03 + p.y * 0.275, 1.05 + p.z * 0.27, 0.078, seg=12))
    for i, formes in enumerate((courts, longs, boucles), 1):
        c = fondre(formes, voxel=0.02, lissage=3, triangles=1300)
        finir(c, f"cheveux_{i}", (0, 0, 0.74), "cheveux")
        parenter(c, tete)
    exporter("enfant")


# ───────────────────────── Filou ─────────────────────────

def filou():
    vider()
    corps = fondre(
        tube([(0, -0.17, 0.34), (0, 0.05, 0.32), (0, 0.2, 0.33)], [0.135, 0.145, 0.145])
        + [boule(0, -0.2, 0.42, 0.115), boule(0, -0.245, 0.35, 0.1)],
        triangles=1000,
    )
    finir(corps, "corps", (0, 0, 0.32), lambda c, n: "creme" if (c.y < -0.2 and n.y < -0.25) or n.z < -0.72 else "roux")

    tete = fondre([
        boule(0, -0.26, 0.62, 0.2, (1.12, 0.95, 0.92)),
        boule(0.13, -0.28, 0.57, 0.105), boule(-0.13, -0.28, 0.57, 0.105),
        boule(0, -0.42, 0.555, 0.085, (0.95, 1.2, 0.82)),
        boule(0, -0.49, 0.553, 0.05),
    ], voxel=0.016, lissage=5, triangles=1900)

    def pelage(c, n):
        # Joues et museau crème, front et dessus du nez roux.
        museau = c.y < -0.33 and c.z < 0.568 + max(0, abs(c.x) - 0.03) * 0.16
        joue = abs(c.x) > 0.1 and c.z < 0.6 - (abs(c.x) - 0.1) * 0.12 and c.y < -0.25
        return "creme" if museau or joue or (c.z < 0.5 and c.y < -0.26) else "roux"
    finir(tete, "tete", (0, -0.2, 0.5), pelage)
    truffe = finir(boule(0, -0.538, 0.578, 0.03, (1.25, 0.8, 0.85), seg=14), "truffe", (0, -0.2, 0.5), "nez")
    parenter(truffe, tete)
    bouche = sourire("bouche", 0, -0.505, 0.507, 0.03, 0.006, "nez")
    parenter(bouche, tete)

    for s, cote in ((1, "g"), (-1, "d")):
        parenter(oeil(f"oeil_{cote}", s * 0.094, -0.423, 0.645, 0.036, 1.4, s * 0.42), tete)
        o = fondre(
            tube([(s * 0.125, -0.22, 0.73), (s * 0.165, -0.21, 0.85), (s * 0.185, -0.2, 0.95)], [0.084, 0.056, 0.018], 12),
            voxel=0.014, lissage=3, triangles=360,
        )
        finir(o, f"oreille_{cote}", (s * 0.12, -0.22, 0.74), lambda c, n: "brun" if c.z > 0.885 else ("creme" if n.y < -0.62 and c.z > 0.76 else "roux"))
        parenter(o, tete)
        for nom, y in (("av", -0.17), ("ar", 0.17)):
            p = fondre(
                tube([(s * 0.085, y, 0.26), (s * 0.088, y, 0.07)], [0.054, 0.044], 12) + [boule(s * 0.088, y - 0.02, 0.042, 0.05, (0.95, 1.25, 0.8))],
                triangles=300,
            )
            finir(p, f"patte_{nom}_{cote}", (s * 0.085, y, 0.28), lambda c, n: "brun" if c.z < 0.15 else "roux")

    queue = fondre(
        tube([(0, 0.28, 0.38), (0, 0.42, 0.46), (0, 0.54, 0.6), (0, 0.57, 0.78), (0, 0.51, 0.93)], [0.055, 0.1, 0.135, 0.115, 0.03], 14),
        triangles=900,
    )
    finir(queue, "queue", (0, 0.27, 0.37), lambda c, n: "creme" if c.z > 0.77 + math.sin(math.atan2(c.x, c.y - 0.55) * 5) * 0.025 else "roux")

    # Foulard : la même couleur que l'écharpe de l'enfant.
    tour = [(math.cos(a) * 0.125, -0.2 + math.sin(a) * 0.12, 0.475 + math.sin(a) * 0.03) for a in [i * math.pi / 8 for i in range(17)]]
    foulard = fondre(tube(tour, [0.034] * 17, 10) + tube([(0, -0.31, 0.45), (0, -0.335, 0.36)], [0.06, 0.02], 10), triangles=600)
    finir(foulard, "foulard", (0, -0.2, 0.47), "echarpe")
    exporter("filou")


# ───────────────────────── Un Chut ─────────────────────────

def chut():
    vider()
    corps = fondre([
        boule(0, 0, 0.27, 0.25, (1, 0.94, 0.92)),
        boule(0, 0, 0.14, 0.24, (1.06, 1, 0.55)),
        *tube([(0, 0, 0.47), (0.02, 0.02, 0.56), (0.075, 0.03, 0.62)], [0.12, 0.062, 0.032], 12),
        boule(0.24, -0.04, 0.24, 0.062, (1, 0.8, 0.8)), boule(-0.24, -0.04, 0.24, 0.062, (1, 0.8, 0.8)),
        boule(0.1, -0.05, 0.03, 0.07, (1, 1.2, 0.6)), boule(-0.1, -0.05, 0.03, 0.07, (1, 1.2, 0.6)),
    ], voxel=0.018, lissage=5, triangles=1300)
    finir(corps, "corps", (0, 0, 0), "chut")
    for s, cote in ((1, "g"), (-1, "d")):
        parenter(oeil(f"oeil_{cote}", s * 0.085, -0.222, 0.31, 0.044, 1.35, s * 0.32), corps)
        joue = finir(boule(s * 0.152, -0.192, 0.238, 0.034, (1, 0.4, 0.65), (0, 0, s * 0.62), 12), f"joue_{cote}", (0, 0, 0), "joue")
        parenter(joue, corps)
    # La bouche n'apparaît que lorsque le Chut a retrouvé sa voix.
    ouverte = boule(0, -0.231, 0.228, 0.05, (1.2, 0.4, 1.05), seg=20)
    # Couper le haut donne un sourire, et non un cri.
    activer(ouverte)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.mesh.bisect(plane_co=(0, 0, 0.232), plane_no=(0, 0, 1), clear_outer=True, use_fill=True)
    bpy.ops.object.mode_set(mode="OBJECT")
    finir(ouverte, "bouche", (0, -0.231, 0.228), "bouche")
    parenter(ouverte, corps)
    langue = finir(boule(0, -0.243, 0.196, 0.027, (1.1, 0.4, 0.55), seg=12), "langue", (0, -0.231, 0.228), "langue")
    parenter(langue, ouverte)
    exporter("chut")


enfant()
filou()
chut()
