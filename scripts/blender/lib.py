"""Small modelling toolbox: everything in the game's models is built by code, so it can be rebuilt any time.

Models face +x with z up in Blender; the glTF export turns that into the game's axes (+x forward, y up).
"""
import math
import bpy
import bmesh
from mathutils import Vector, Matrix

MATERIALS = {}


def reset():
    """Works in its own scene: the scenes already open in Blender are left alone."""
    name = 'Crazy Strikerz'
    old = bpy.data.scenes.get(name)
    scene = bpy.data.scenes.new(name + '_new')
    if old:
        for o in list(old.objects):
            bpy.data.objects.remove(o, do_unlink=True)
        bpy.data.scenes.remove(old)
    scene.name = name
    if bpy.context.window:
        bpy.context.window.scene = scene
    MATERIALS.clear()
    return scene


def scene():
    return bpy.data.scenes['Crazy Strikerz']


def mat(name, color='#ffffff', rough=0.7, metal=0.0, emit=0.0):
    if name in MATERIALS:
        return MATERIALS[name]
    m = bpy.data.materials.get('ES_' + name) or bpy.data.materials.new('ES_' + name)
    m.use_nodes = True
    b = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    c = [int(color[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    lin = [x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c]
    b.inputs['Base Color'].default_value = (*lin, 1)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    if emit:
        b.inputs['Emission Color'].default_value = (*lin, 1)
        b.inputs['Emission Strength'].default_value = emit
    m.diffuse_color = (*lin, 1)
    MATERIALS[name] = m
    return m


def obj(name, verts, faces, material, smooth=True):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(v) for v in verts], [], faces)
    me.materials.append(material)
    o = bpy.data.objects.new(name, me)
    scene().collection.objects.link(o)
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    for f in bm.faces:
        f.smooth = smooth
    bm.to_mesh(me)
    bm.free()
    return o


def apply(o):
    """Bakes the modifiers and the transform into the mesh."""
    bpy.context.view_layer.update()
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(o.evaluated_get(dg))
    me.transform(o.matrix_world)
    old = o.data
    o.modifiers.clear()
    o.data = me
    o.matrix_world = Matrix.Identity(4)
    if old.users == 0:
        bpy.data.meshes.remove(old)
    return o


def ring(center, rx, ry, n, power=2.0, normal='z', twist=0.0):
    """A superellipse: power 2 is an ellipse, higher is boxier."""
    pts = []
    for i in range(n):
        a = i / n * math.tau + twist
        c, s = math.cos(a), math.sin(a)
        x = math.copysign(abs(c) ** (2 / power), c) * rx
        y = math.copysign(abs(s) ** (2 / power), s) * ry
        if normal == 'z':
            p = Vector((x, y, 0))
        elif normal == 'x':
            p = Vector((0, x, y))
        else:
            p = Vector((x, 0, y))
        pts.append(Vector(center) + p)
    return pts


def loft(name, rings, material, cap=(True, True), smooth=True, subsurf=0):
    n = len(rings[0])
    verts = [p for r in rings for p in r]
    faces = []
    for j in range(len(rings) - 1):
        for i in range(n):
            k = (i + 1) % n
            faces.append((j * n + i, j * n + k, (j + 1) * n + k, (j + 1) * n + i))
    if cap[0]:
        verts.append(sum(rings[0], Vector()) / n)
        c = len(verts) - 1
        faces += [(c, (i + 1) % n, i) for i in range(n)]
    if cap[1]:
        verts.append(sum(rings[-1], Vector()) / n)
        c = len(verts) - 1
        b = (len(rings) - 1) * n
        faces += [(c, b + i, b + (i + 1) % n) for i in range(n)]
    o = obj(name, verts, faces, material, smooth)
    if subsurf:
        o.modifiers.new('s', 'SUBSURF').levels = subsurf
        apply(o)
    return o


def tube(name, path, radii, material, n=8, flat=1.0, smooth=True):
    """A tapered tube along a path (locks of hair, trunks, ropes)."""
    rings = []
    up = Vector((0, 0, 1))
    for i, p in enumerate(path):
        p = Vector(p)
        a = Vector(path[max(0, i - 1)])
        b = Vector(path[min(len(path) - 1, i + 1)])
        d = (b - a).normalized()
        side = d.cross(up)
        if side.length < 1e-3:
            side = Vector((0, 1, 0))
        side.normalize()
        nrm = side.cross(d).normalized()
        r = radii[i]
        rings.append([p + side * math.cos(t) * r + nrm * math.sin(t) * r * flat
                      for t in (k / n * math.tau for k in range(n))])
    return loft(name, rings, material, smooth=smooth)


def ball(name, center, radius, material, seg=16, rings_=10, rot=None):
    r = radius if hasattr(radius, '__len__') else (radius,) * 3
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=rings_, radius=1)
    me = bpy.data.meshes.new(name)
    m = Matrix.Translation(center) @ (rot or Matrix.Identity(4)) @ Matrix.Diagonal((*r, 1))
    bmesh.ops.transform(bm, matrix=m, verts=bm.verts)
    for f in bm.faces:
        f.smooth = True
    bm.to_mesh(me)
    bm.free()
    me.materials.append(material)
    o = bpy.data.objects.new(name, me)
    scene().collection.objects.link(o)
    return o


def box(name, center, size, material, bevel=0.0, segments=2, rot=None):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    bmesh.ops.transform(bm, matrix=Matrix.Diagonal((*size, 1)), verts=bm.verts)
    if bevel:
        bmesh.ops.bevel(bm, geom=bm.edges[:], offset=bevel, segments=segments, affect='EDGES', profile=0.5)
    m = Matrix.Translation(center) @ (rot or Matrix.Identity(4))
    bmesh.ops.transform(bm, matrix=m, verts=bm.verts)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    me.materials.append(material)
    o = bpy.data.objects.new(name, me)
    scene().collection.objects.link(o)
    return o


def fuse(name, objects, material, voxel=0.015, smooth=6, ratio=0.3):
    """Melts several shapes into one smooth skin (hands, heads)."""
    o = join(name, objects)
    o.data.materials.clear()
    o.data.materials.append(material)
    r = o.modifiers.new('r', 'REMESH')
    r.mode = 'VOXEL'
    r.voxel_size = voxel
    r.use_smooth_shade = True
    s = o.modifiers.new('s', 'SMOOTH')
    s.iterations = smooth
    s.factor = 0.5
    d = o.modifiers.new('d', 'DECIMATE')
    d.ratio = ratio
    return apply(o)


def join(name, objects):
    """Joins without operators (they need a window)."""
    bm = bmesh.new()
    mats = []
    for o in objects:
        me = o.data
        index = {}
        for i, m in enumerate(me.materials):
            if m not in mats:
                mats.append(m)
            index[i] = mats.index(m)
        start = len(bm.faces)
        bm.from_mesh(me)
        bm.faces.ensure_lookup_table()
        for f in bm.faces[start:]:
            f.material_index = index.get(f.material_index, 0)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    for m in mats:
        me.materials.append(m)
    for o in objects:
        old = o.data
        bpy.data.objects.remove(o, do_unlink=True)
        if old.users == 0:
            bpy.data.meshes.remove(old)
    out = bpy.data.objects.new(name, me)
    scene().collection.objects.link(out)
    return out


def move(o, offset):
    o.data.transform(Matrix.Translation(offset))
    return o


def export(path):
    """Every object of the scene to one .glb, each one keeping its name."""
    for o in scene().objects:
        o.name = o.name.split('.')[0]
    bpy.ops.export_scene.gltf(
        filepath=path, export_format='GLB', use_active_scene=True, export_apply=True,
        export_animations=False, export_texcoords=False, export_cameras=False, export_lights=False)
