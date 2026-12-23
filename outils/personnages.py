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

import bmesh
import bpy
from mathutils import Vector

RACINE = Path(__file__).resolve().parent.parent
SORTIE = RACINE / "client" / "public" / "modeles"
APERCU = Path(sys.argv[sys.argv.index("--") + 1]).resolve() if "--" in sys.argv else None

TEINTES = {
    "peau": "#f2c6a0", "cheveux": "#5b3a29", "tunique": "#3f8f8a", "pantalon": "#5a5470",
    "bottes": "#8a5a3c", "echarpe": "#e8643c", "sourcil": "#4a2f22", "oeil": "#2b2530", "blanc": "#ffffff",
    "joue": "#f09a86", "bouche": "#a8483f", "sac": "#c98d4e", "roux": "#ee7f35",
    "creme": "#fff1dc", "brun": "#5a3428", "nez": "#33262b", "chut": "#a9b8f0",
    "langue": "#ef7f7f", "ourlet": "#2f6f6b", "semelle": "#4a3329", "bouton": "#fff1dc",
    "lien": "#7a5136", "ventre": "#d3dcfa",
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


def cordon(points, rayons):
    """Un trait en volume, arrondi aux deux bouts : bouche, sourcil, bandoulière."""
    c = bpy.data.curves.new("cordon", "CURVE")
    c.dimensions = "3D"
    c.bevel_depth = 1
    c.bevel_resolution = 1
    ligne = c.splines.new("POLY")
    ligne.points.add(len(points) - 1)
    for p, (x, y, z), r in zip(ligne.points, points, rayons):
        p.co = (x, y, z, 1)
        p.radius = r
    o = bpy.data.objects.new("cordon", c)
    bpy.context.scene.collection.objects.link(o)
    activer(o)
    bpy.ops.object.convert(target="MESH")
    return joindre([bpy.context.object] + [boule(*points[i], rayons[i], seg=8) for i in (0, -1)])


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


def decouper(maille, f):
    """Coupe les faces le long de la ligne où `f` change de signe.

    Colorier des faces entières laisserait un bord en dents de scie : ici la
    frontière passe exactement là où on l'a dessinée."""
    b = bmesh.new()
    b.from_mesh(maille)
    bmesh.ops.triangulate(b, faces=b.faces)
    valeur = {v: f(v.co) for v in b.verts}
    # Un sommet tout près de la ligne est posé dessus : pas d'éclat minuscule.
    for a in b.edges:
        p, q = a.verts
        if valeur[p] * valeur[q] < 0:
            t = valeur[p] / (valeur[p] - valeur[q])
            if t < 0.08:
                valeur[p] = 0
            elif t > 0.92:
                valeur[q] = 0
    neufs = {v for v in b.verts if valeur[v] == 0}
    for a in list(b.edges):
        p, q = a.verts
        if valeur[p] * valeur[q] < 0:
            neufs.add(bmesh.utils.edge_split(a, p, valeur[p] / (valeur[p] - valeur[q]))[1])
    for face in list(b.faces):
        bord = [v for v in face.verts if v in neufs]
        if len(bord) == 2 and not any(set(a.verts) == set(bord) for a in face.edges):
            bmesh.utils.face_split(face, bord[0], bord[1])
    b.to_mesh(maille)
    b.free()


def finir(o, nom, pivot, matieres, *zones):
    """Nomme la partie, pose son articulation, colorie ses faces.

    `matieres` est la matière de fond ; chaque zone (matière, f) recouvre les
    points où `f` est positive. La dernière l'emporte. Une zone plus fine que
    les faces donne en plus la fonction de chacun de ses bords."""
    o.name = o.data.name = nom
    for _, f, *bords in zones:
        for bord in bords or [f]:
            decouper(o.data, bord)
    o.data.materials.clear()
    noms = [matieres]
    for m, *_ in zones:
        if m not in noms:
            noms.append(m)
    for m in noms:
        o.data.materials.append(matiere(m))
    for p in o.data.polygons:
        p.use_smooth = True
        p.material_index = 0
        for m, f, *_ in zones:
            if f(p.center) > 0:
                p.material_index = noms.index(m)
    bpy.context.scene.cursor.location = pivot
    activer(o)
    bpy.ops.object.origin_set(type="ORIGIN_CURSOR")
    return o


def souder(principal, *autres):
    """Ajoute des détails à une partie, sans bouger son articulation."""
    activer(principal)
    for o in autres:
        o.select_set(True)
    bpy.ops.object.join()
    return principal


def detail(o, mat):
    return finir(o, "detail", (0, 0, 0), mat)


def anneau(x, y, z, r, epaisseur, aplati=1.0, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_torus_add(location=(x, y, z), rotation=rot, major_radius=r, minor_radius=epaisseur, major_segments=24, minor_segments=8)
    o = bpy.context.object
    o.scale = (1, 1, aplati)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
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
    return finir(cordon(points, [epaisseur] * 9), nom, (x, y, z), mat)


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
    profil = [(0.66, 0.115), (0.52, 0.15), (0.36, 0.2)]
    corps = fondre(
        tube([(0, 0, z) for z, _ in profil], [r for _, r in profil])
        + [boule(0, 0, 0.33, 0.215, (1, 0.92, 0.55))],
        triangles=800,
    )
    finir(corps, "corps", (0, 0, 0.36), "tunique", ("ourlet", lambda p: 0.292 - p.z), ("pantalon", lambda p: 0.252 - p.z))

    def rayon(z):
        for (za, ra), (zb, rb) in zip(profil, profil[1:]):
            if z >= zb:
                return ra + (rb - ra) * (za - z) / (za - zb)
        return profil[-1][1]

    # La bandoulière de la sacoche fait le tour du buste.
    def lien(face):
        points = []
        for i in range(9):
            t = i / 8
            z = 0.665 - 0.27 * t
            a = -1.05 + 2.25 * t
            r = rayon(z) + 0.004
            points.append((math.sin(a) * r, face * math.cos(a) * r * 0.97, z))
        return cordon(points, [0.015] * 9)

    boutons = [detail(boule(0.0, -rayon(z) - 0.002, z, 0.017, (1, 0.5, 1), seg=12), "bouton") for z in (0.585, 0.5)]
    sac = fondre([boule(0.205, 0.02, 0.35, 0.092, (0.5, 1.02, 0.95))], triangles=260)
    rabat = lambda p: p.z - 0.355 - abs(p.y - 0.02) * 0.35
    souder(corps, detail(joindre([lien(-1), lien(1)]), "lien"), *boutons,
           finir(sac, "sac", (0, 0, 0), "sac", ("lien", rabat)), detail(boule(0.253, 0.02, 0.352, 0.014, seg=10), "bouton"))
    corps.name = corps.data.name = "corps"

    tete = fondre([
        boule(0, 0, 0.98, 0.262, (1.04, 0.96, 0.96)),
        boule(0, -0.05, 0.9, 0.2, (1.1, 0.95, 0.8)),
        boule(0.262, 0.01, 0.94, 0.06, (0.6, 1, 1.15)),
        boule(-0.262, 0.01, 0.94, 0.06, (0.6, 1, 1.15)),
        boule(0, -0.266, 0.918, 0.03),
    ], voxel=0.018, lissage=4, triangles=1500)
    finir(tete, "tete", (0, 0, 0.74), "peau")

    for s, cote in ((1, "g"), (-1, "d")):
        parenter(oeil(f"oeil_{cote}", s * 0.1, -0.243, 0.958, 0.041, 1.4, s * 0.36), tete)
        joue = finir(boule(s * 0.165, -0.204, 0.872, 0.044, (1, 0.3, 0.72), (0, 0, s * 0.68), 16), f"joue_{cote}", (0, 0, 0.74), "joue")
        parenter(joue, tete)
        # Le sourcil est posé sur le front, un peu relevé vers l'extérieur.
        arc = [(s * x, y, z) for x, y, z in ((0.06, -0.262, 1.055), (0.098, -0.252, 1.066), (0.14, -0.232, 1.049))]
        parenter(finir(cordon(arc, [0.0095, 0.0115, 0.0075]), f"sourcil_{cote}", (0, 0, 0.74), "sourcil"), tete)

        bras = fondre(
            tube([(s * 0.13, 0, 0.62), (s * 0.235, -0.005, 0.5), (s * 0.27, -0.03, 0.4)], [0.056, 0.06, 0.068], 12)
            + [boule(s * 0.281, -0.038, 0.345, 0.055, (0.9, 1, 1.08)), boule(s * 0.262, -0.088, 0.357, 0.024, (0.9, 1, 1.35))],
            voxel=0.016, lissage=4, triangles=520,
        )
        finir(bras, f"bras_{cote}", (s * 0.13, 0, 0.61), "tunique", ("ourlet", lambda p: 0.412 - p.z), ("peau", lambda p: 0.386 - p.z))
        jambe = fondre(
            tube([(s * 0.085, 0, 0.28), (s * 0.088, 0, 0.1)], [0.076, 0.07], 12)
            + [boule(s * 0.09, -0.035, 0.062, 0.082, (0.95, 1.4, 0.74))],
            triangles=460,
        )
        finir(jambe, f"jambe_{cote}", (s * 0.085, 0, 0.29), "pantalon", ("bottes", lambda p: 0.148 - p.z), ("semelle", lambda p: 0.026 - p.z))
        souder(jambe, detail(anneau(s * 0.088, 0, 0.15, 0.068, 0.014, 1.2), "sac"))
        jambe.name = jambe.data.name = f"jambe_{cote}"
    parenter(sourire("bouche", 0, -0.252, 0.842, 0.05, 0.0085, "bouche"), tete)

    # Écharpe nouée, dont le pan flotte derrière.
    tour = [(math.cos(a) * 0.145, math.sin(a) * 0.135, 0.715 + math.sin(a) * 0.012) for a in [i * math.pi / 8 for i in range(17)]]
    echarpe = fondre(tube(tour, [0.056] * 17, 10), triangles=600)
    finir(echarpe, "echarpe", (0, 0, 0.7), "echarpe")
    pan = fondre(tube([(0.07, 0.13, 0.72), (0.1, 0.21, 0.6), (0.11, 0.25, 0.42)], [0.04, 0.052, 0.062], 10), triangles=360)
    pan.scale = (1, 0.55, 1)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    rayure = lambda bas, haut: ("bouton", lambda p: min(p.z - bas, haut - p.z), lambda p: p.z - bas, lambda p: p.z - haut)
    finir(pan, "pan", (0.07, 0.07, 0.72), "echarpe", rayure(0.415, 0.445), rayure(0.475, 0.495))

    # Trois coiffures ; le jeu n'en montre qu'une.
    calotte = lambda: [boule(0, 0.035, 1.04, 0.272, (1.05, 1.0, 0.92))]
    meches = [(-0.17, -0.185, 1.135), (-0.06, -0.218, 1.172), (0.07, -0.215, 1.172), (0.18, -0.17, 1.125)]
    courts = calotte() + [boule(x, y, z, 0.08, (1, 0.7, 0.8), (0.5, 0, x * 2)) for x, y, z in meches]
    courts += [boule(0.03, 0.02, 1.3, 0.075, (0.6, 1, 1), (0.5, 0.3, 0)), boule(-0.1, 0.06, 1.28, 0.07), boule(0.15, 0.08, 1.25, 0.07)]
    courts += [boule(s * 0.24, 0.08, 0.99, 0.085, (0.5, 1, 1.3)) for s in (1, -1)] + [boule(0, 0.2, 0.93, 0.13, (1.5, 0.7, 1.2))]
    longs = calotte() + [boule(x, y, z, 0.083, (1.1, 0.6, 0.8)) for x, y, z in meches]
    for s in (1, -1):
        longs += tube([(s * 0.24, 0.05, 1.0), (s * 0.275, 0.06, 0.84), (s * 0.23, 0.03, 0.7)], [0.09, 0.085, 0.045], 12)
    longs += [boule(0, 0.2, 0.9, 0.18, (1.35, 0.65, 1.3))]
    boucles = calotte()
    for i in range(46):
        y = 1 - 2 * (i + 0.5) / 46
        r = math.sqrt(1 - y * y)
        a = i * 2.39996
        p = Vector((math.cos(a) * r, math.sin(a) * r, y))
        # Le visage reste dégagé.
        if p.y < -0.42 and p.z < 0.46 or p.z < -0.5:
            continue
        boucles.append(boule(p.x * 0.29, 0.035 + p.y * 0.275, 1.06 + p.z * 0.27, 0.078, seg=12))
    for i, formes in enumerate((courts, longs, boucles), 1):
        c = fondre(formes, voxel=0.018, lissage=3, triangles=1500)
        finir(c, f"cheveux_{i}", (0, 0, 0.74), "cheveux")
        parenter(c, tete)
    exporter("enfant")


# ───────────────────────── Filou ─────────────────────────

def filou():
    vider()
    # Le cou et la naissance de la queue font partie du corps : aucun joint ne
    # se voit quand la tête ou la queue bougent.
    corps = fondre(
        tube([(0, -0.17, 0.34), (0, 0.05, 0.325), (0, 0.2, 0.335)], [0.135, 0.14, 0.145])
        + tube([(0, -0.19, 0.4), (0, -0.215, 0.54)], [0.12, 0.1])
        + tube([(0, 0.22, 0.35), (0, 0.33, 0.405)], [0.11, 0.066])
        + [boule(0, -0.245, 0.35, 0.102)]
        # Un plastron de poils en pointe.
        + tube([(0, -0.3, 0.36), (0, -0.325, 0.27)], [0.07, 0.018], 10),
        voxel=0.018, triangles=1500,
    )
    plastron = lambda p: 0.115 - abs(p.x) - max(0, p.y + 0.235) * 1.6 - max(0, 0.27 - p.z) * 0.6
    ventre = lambda p: 0.215 - p.z - abs(p.x) * 0.2
    finir(corps, "corps", (0, 0, 0.32), "roux", ("creme", plastron), ("creme", ventre))

    tete = fondre([
        boule(0, -0.26, 0.62, 0.2, (1.12, 0.95, 0.92)),
        boule(0.13, -0.28, 0.57, 0.105), boule(-0.13, -0.28, 0.57, 0.105),
        boule(0, -0.42, 0.555, 0.085, (0.95, 1.2, 0.82)),
        boule(0, -0.49, 0.553, 0.05),
        # Les poils des joues finissent en pointe.
        *tube([(0.17, -0.25, 0.56), (0.262, -0.215, 0.5)], [0.075, 0.016], 12),
        *tube([(-0.17, -0.25, 0.56), (-0.262, -0.215, 0.5)], [0.075, 0.016], 12),
    ], voxel=0.0155, lissage=4, triangles=2200)

    def masque(p):
        # Une ligne qui part de la truffe, passe sous l'œil et file vers la joue.
        x = abs(p.x)
        ligne = 0.572 + 0.055 * math.sin(min(1, x / 0.17) * math.pi) * (0.55 if p.y > -0.4 else 0.2) - max(0, x - 0.15) * 0.25
        return min(ligne - p.z, (-0.165 - p.y) * 1.2 + max(0, 0.6 - p.z) * 0.4)
    finir(tete, "tete", (0, -0.2, 0.5), "roux", ("creme", masque))
    truffe = finir(boule(0, -0.538, 0.578, 0.03, (1.25, 0.8, 0.85), seg=16), "truffe", (0, -0.2, 0.5), "nez")
    parenter(truffe, tete)
    bouche = sourire("bouche", 0, -0.505, 0.507, 0.03, 0.006, "nez")
    parenter(bouche, tete)

    for s, cote in ((1, "g"), (-1, "d")):
        parenter(oeil(f"oeil_{cote}", s * 0.094, -0.423, 0.645, 0.037, 1.4, s * 0.42), tete)
        tache = finir(boule(s * 0.082, -0.402, 0.735, 0.021, (1.25, 0.5, 0.75), (0.5, s * 0.35, s * 0.3), 12), f"sourcil_{cote}", (0, -0.2, 0.5), "creme")
        parenter(tache, tete)
        o = fondre(
            tube([(s * 0.12, -0.22, 0.7), (s * 0.165, -0.21, 0.85), (s * 0.188, -0.2, 0.965)], [0.088, 0.06, 0.014], 12),
            voxel=0.014, lissage=3, triangles=420,
        )
        axe = lambda z, s=s: s * (0.125 + (z - 0.72) * 0.27)
        pavillon = lambda p, s=s, axe=axe: min(0.05 * (0.9 - p.z) / 0.14 - abs(p.x - axe(p.z)), -0.232 - p.y + (p.z - 0.75) * 0.12, p.z - 0.74)
        finir(o, f"oreille_{cote}", (s * 0.12, -0.22, 0.74), "roux", ("creme", pavillon), ("brun", lambda p: p.z - 0.892))
        parenter(o, tete)
        for nom, y in (("av", -0.17), ("ar", 0.17)):
            p = fondre(
                tube([(s * 0.078, y, 0.235), (s * 0.088, y, 0.07)], [0.05, 0.043], 12) + [boule(s * 0.088, y - 0.02, 0.042, 0.05, (0.95, 1.25, 0.8))],
                triangles=320,
            )
            finir(p, f"patte_{nom}_{cote}", (s * 0.085, y, 0.28), "roux", ("brun", lambda p: 0.135 - p.z + math.sin(p.x * 90) * 0.006))

    queue = fondre(
        tube([(0, 0.27, 0.375), (0, 0.42, 0.46), (0, 0.54, 0.6), (0, 0.575, 0.78), (0, 0.52, 0.95)], [0.05, 0.1, 0.138, 0.118, 0.022], 14),
        voxel=0.02, triangles=1000,
    )
    # Des mèches régulières entre le roux et le blanc.
    meches = lambda p: p.z - 0.775 - 0.032 * abs(math.sin(math.atan2(p.x, p.y - 0.55) * 3))
    finir(queue, "queue", (0, 0.27, 0.37), "roux", ("creme", meches))

    # Foulard : la même couleur que l'écharpe de l'enfant.
    tour = [(math.cos(a) * 0.125, -0.2 + math.sin(a) * 0.12, 0.475 + math.sin(a) * 0.03) for a in [i * math.pi / 8 for i in range(17)]]
    foulard = fondre(tube(tour, [0.034] * 17, 10) + tube([(0, -0.325, 0.46), (0, -0.362, 0.35)], [0.062, 0.016], 12), voxel=0.016, triangles=700)
    finir(foulard, "foulard", (0, -0.2, 0.47), "echarpe")
    exporter("filou")


# ───────────────────────── Un Chut ─────────────────────────

def chut():
    vider()
    corps = fondre([
        boule(0, 0, 0.27, 0.25, (1, 0.94, 0.92)),
        boule(0, 0, 0.14, 0.24, (1.06, 1, 0.55)),
        *tube([(0, 0, 0.47), (0.02, 0.02, 0.56), (0.075, 0.03, 0.63)], [0.12, 0.062, 0.026], 12),
        boule(0.245, -0.05, 0.24, 0.058, (1, 0.8, 0.9)), boule(-0.245, -0.05, 0.24, 0.058, (1, 0.8, 0.9)),
        boule(0.1, -0.06, 0.03, 0.07, (1, 1.2, 0.6)), boule(-0.1, -0.06, 0.03, 0.07, (1, 1.2, 0.6)),
    ], voxel=0.0165, lissage=5, triangles=1000)
    bedaine = lambda p: 1 - (p.x / 0.15) ** 2 - ((p.z - 0.092) / 0.076) ** 2 if p.y < 0 else -1
    finir(corps, "corps", (0, 0, 0), "chut", ("ventre", bedaine))
    for s, cote in ((1, "g"), (-1, "d")):
        parenter(oeil(f"oeil_{cote}", s * 0.085, -0.222, 0.31, 0.044, 1.35, s * 0.32), corps)
        joue = finir(boule(s * 0.152, -0.195, 0.238, 0.034, (1, 0.35, 0.65), (0, 0, s * 0.62), 14), f"joue_{cote}", (0, 0, 0), "joue")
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
