"""The footballer and the ball: client/public/models/player.glb and ball.glb.

The body is made of rigid pieces, each one built around its joint, that the game swings in code (no skeleton):
torso and head on the rig, thigh > shin at the hip and the knee, arm > forearm at the shoulder and the elbow.
Run: python3 scripts/blender/character.py (with the bpy module), or from Blender's text editor.
"""
import math
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__)) if '__file__' in globals() else os.getcwd()
sys.path.insert(0, HERE)
from lib import *  # noqa: E402,F403

# ── Head ───────────────────────────────────────────────────────────────────
# Origin: the neck. An egg with big cheeks; `face()` gives the surface, to lay the features on it.
HC = Vector((0.0, 0.0, 0.30))
RX, RY, RZ = 0.315, 0.325, 0.345


def width(z):
    """Wider at the cheeks than at the forehead."""
    return 1.0 + 0.13 * math.exp(-((z + 0.13) / 0.14) ** 2) - 0.05 * max(0, z / RZ)


def face(y, z, out=0.0):
    w = width(z)
    k = 1 - (y / (RY * w)) ** 2 - (z / RZ) ** 2
    return Vector((math.sqrt(max(k, 0)) * RX * (1 + 0.05 * (w - 1)) + out, y, z)) + HC


def patch(name, f, nu, nv, material):
    verts = [f(u / nu, v / nv) for v in range(nv + 1) for u in range(nu + 1)]
    faces = [(v * (nu + 1) + u, v * (nu + 1) + u + 1, (v + 1) * (nu + 1) + u + 1, (v + 1) * (nu + 1) + u)
             for v in range(nv) for u in range(nu)]
    o = obj(name, verts, faces, material)
    # Facing out.
    if sum(p.normal.x for p in o.data.polygons) < 0:
        o.data.flip_normals()
    return o


def head():
    skin = mat('skin', '#f2b98a', 0.62)
    rings = []
    n = 28
    for j in range(1, 17):
        t = -math.pi / 2 + j / 17 * math.pi
        z = math.sin(t) * RZ
        c = math.cos(t)
        w = width(z)
        rings.append(ring(HC + Vector((0, 0, z)), c * RX * (1 + 0.05 * (w - 1)), c * RY * w, n, 2.15))
    skull = loft('skull', rings, skin)
    neck = loft('neck', [ring((0, 0, z), r, r, 16) for z, r in ((-0.06, 0.13), (0.0, 0.115), (0.06, 0.12))], skin)
    parts = [skull, neck]
    # Ears: a rim around a hollow.
    for s in (-1, 1):
        parts.append(ball('ear', HC + Vector((-0.02, s * 0.335, -0.03)), (0.055, 0.035, 0.085), skin, 12, 8))
        parts.append(ball('earin', HC + Vector((-0.002, s * 0.36, -0.03)), (0.03, 0.018, 0.052),
                          mat('blush', '#e58f6d', 0.7), 10, 6))
        # Rosy cheeks.
        parts.append(patch('cheek', lambda u, v, s=s: face(
            s * 0.205 + math.cos(u * math.tau) * 0.052 * v, -0.105 + math.sin(u * math.tau) * 0.036 * v, 0.003),
            16, 2, mat('blush')))
    # The big goofy nose.
    parts.append(ball('nose', face(0, -0.025, 0.045), (0.085, 0.082, 0.075), mat('nose', '#ec8f6c', 0.5), 16, 10))

    return join('Head', parts)


def mouths():
    """Every expression is a mouth laid on the face; the game shows one at a time."""
    dark, white, tongue = mat('mouth', '#5a1426', 0.6), mat('white', '#ffffff', 0.35), mat('tongue', '#ff6f7d', 0.5)
    lip = mat('lip', '#b5523f', 0.6)

    def build(name, top, bottom, w, teeth=0.0, low_teeth=0.0, tongue_at=None, inside=dark):
        """`top` and `bottom` give the height of the lips from the left (-1) to the right (1) corner."""
        def f(lo, hi, out, k=1.0):
            return lambda u, v: face((u * 2 - 1) * w * k, (lambda a: top(a) + (bottom(a) - top(a)) * (lo + (hi - lo) * v))((u * 2 - 1) * k), out)
        parts = [patch('m', f(-0.07, 1.07, 0.004), 20, 5, inside)]
        if teeth:
            parts.append(patch('t', f(0.0, teeth, 0.011, 0.93), 18, 2, white))
        if low_teeth:
            parts.append(patch('t2', f(1 - low_teeth, 1.0, 0.011, 0.9), 18, 2, white))
        if tongue_at:
            parts.append(patch('g', lambda u, v: f(tongue_at, 0.97, 0.009, 0.52)(u, v), 10, 3, tongue))
        # A thin lip line under the mouth gives it volume.
        path = [face(a * w * 0.8, bottom(a * 0.8) - 0.006, 0.006) for a in (-1, -.5, 0, .5, 1)]
        parts.append(tube('l', path, [.004, .009, .011, .009, .004], lip, 6))
        return join(name, parts)

    arc = lambda a: math.sqrt(max(0, 1 - a * a))  # noqa: E731
    build('MouthSmile', lambda a: -0.122 + 0.045 * a * a, lambda a: -0.122 + 0.045 * a * a - 0.075 * arc(a), 0.14, 0.42)
    build('MouthOpen', lambda a: -0.112 + 0.05 * a * a, lambda a: -0.112 + 0.05 * a * a - 0.135 * arc(a), 0.165, 0.32, 0, 0.6)
    build('MouthEffort', lambda a: -0.115 + 0.01 * a * a - 0.012 * abs(a) ** 6, lambda a: -0.115 - 0.062 * (1 - a ** 6), 0.125, 0.5, 0.42)
    build('MouthOh', lambda a: -0.115 + 0.0 * a, lambda a: -0.115 - 0.105 * arc(a), 0.062, 0, 0, 0.62)
    build('MouthSad', lambda a: -0.13 - 0.045 * a * a, lambda a: -0.13 - 0.045 * a * a - 0.024 * arc(a), 0.1)
    # The small closed smile of a calm face.
    path = [face(a * 0.1, -0.135 + 0.03 * a * a, 0.008) for a in (-1, -.6, -.2, .2, .6, 1)]
    tube('MouthCalm', path, [.004, .011, .013, .013, .011, .004], dark, 7)


def eyes():
    """One eye (used twice), its iris and pupil, its lid and an eyebrow, each around the eye's centre."""
    ball('Eye', (0, 0, 0), (0.092, 0.108, 0.125), mat('white'), 18, 12)
    pupil = [ball('i', (-0.004, 0, 0), (0.024, 0.066, 0.076), mat('iris', '#6b4a2b', 0.2), 18, 8),
             ball('p', (0.006, 0, 0), (0.0235, 0.042, 0.05), mat('black', '#17141f', 0.18), 14, 8),
             ball('g', (0.027, 0.02, 0.028), (0.008, 0.0165, 0.019), mat('glint', '#ffffff', 0.2, 0, 0.7), 8, 6),
             ball('g2', (0.026, -0.018, -0.022), (0.006, 0.008, 0.009), mat('glint'), 7, 5)]
    join('Pupil', pupil)
    # The upper lid: the top of a slightly bigger eye, with a dark lash line.
    skin = mat('lid', '#e2a87c', 0.62)
    lid = [ring((0, 0, math.sin(a) * 0.133), math.cos(a) * 0.1, math.cos(a) * 0.116, 18)
           for a in (0.5, 0.75, 1.0, 1.25, 1.5)]
    lash = loft('lash', [ring((0, 0, 0.0635 + d), .0895 + r, .1035 + r, 18) for d, r in ((-.006, -.002), (-.005, .005), (.004, .005), (.005, -.002))],
                mat('black'), cap=(False, False))
    join('Lid', [loft('l', lid, skin, cap=(False, True)), lash])
    tube('Brow', [(-0.012, -0.1, -0.014), (0.012, -0.05, 0.014), (0.018, 0.01, 0.022), (0.006, 0.065, 0.012),
                  (-0.016, 0.105, -0.012)], [0.012, 0.028, 0.033, 0.027, 0.009], mat('hair', '#5b3420', 0.75), 8, 0.75)


def extras():
    """What makes a face its own: glasses, a beard, freckles."""
    frame = mat('frame', '#22264a', 0.3)
    parts = []
    for s in (-1, 1):
        c = Vector((0.375, s * 0.13, 0.385))
        pts = [c + Vector((-0.012 - 0.035 * math.cos(t) * s * 0, math.cos(t) * 0.112, math.sin(t) * 0.115)) for t in (k / 18 * math.tau for k in range(19))]
        parts.append(tube('r', pts, [.013] * 19, frame, 7))
        parts.append(tube('a', [c + Vector((-.01, s * .112, .03)), Vector((0.2, s * 0.325, 0.42)), Vector((-0.04, s * 0.35, 0.40))], [.012, .012, .01], frame, 6))
    parts.append(tube('b', [(0.372, -.022, .405), (0.392, 0, .414), (0.372, .022, .405)], [.012] * 3, frame, 6))
    join('Glasses', parts)

    hair = mat('hairshort', '#4a2c1c', 0.9)
    # The beard hugs the jaw, thicker at the chin, open around the mouth.
    rows = []
    n = 26
    for j in range(8):
        t = j / 7
        row = []
        for i in range(n + 1):
            a = (i / n * 2 - 1) * 1.62
            hi = -0.10 - 0.10 * math.exp(-(a / 0.62) ** 2) + 0.05 * abs(a) ** 2 * 0.6
            lo = -0.325 + 0.03 * abs(a)
            z = hi + (lo - hi) * t
            c = math.sqrt(max(0.0, 1 - (z / RZ) ** 2))
            k = 1 + 0.05 * math.sin(math.pi * min(1, t * 1.15 + 0.08)) * (1.25 - abs(a) * 0.45) + 0.012 * math.sin(a * 26 + j * 1.7)
            w = width(z)
            row.append(HC + Vector((math.cos(a) * c * RX * k, math.sin(a) * c * RY * w * k, z * (1 + 0.03 * t))))
        rows.append(row)
    verts = [p for r in rows for p in r]
    faces = [(j * (n + 1) + i, j * (n + 1) + i + 1, (j + 1) * (n + 1) + i + 1, (j + 1) * (n + 1) + i) for j in range(7) for i in range(n)]
    o = obj('Beard', verts, faces, hair)
    if sum(p.normal.dot(p.center - HC) for p in o.data.polygons) < 0:
        o.data.flip_normals()

    dots = []
    for s in (-1, 1):
        for y, z in ((.13, -.035), (.165, -.055), (.2, -.03), (.15, -.075), (.185, -.085), (.225, -.06)):
            dots.append(patch('f', lambda u, v, y=y, z=z, s=s: face(s * y + math.cos(u * math.tau) * .009 * v, z + math.sin(u * math.tau) * .008 * v, .004), 7, 1,
                              mat('freckle', '#c0714c', 0.8)))
    join('Freckles', dots)


# ── Hair ───────────────────────────────────────────────────────────────────
def strands(name, material, front=0.17, side=0.02, back=-0.12, volume=lambda a, t: 0.0, comb=0.0, lines=17, depth=0.022, n=68, rows=11):
    """
    Hair sculpted like clay: a thick layer over the skull, combed in strands.
    front/side/back: where the hairline is; volume(angle, height 0..1): how much it stands off the head;
    comb: how much the strands turn around the head from the hairline to the top.
    """
    rings = []
    for j in range(rows + 2):
        pts = []
        for i in range(n):
            a = i / n * math.tau
            c = math.cos(a)
            low = side + (front - side) * max(0, c) ** 1.4 + (back - side) * max(0, -c) ** 0.8
            t0 = math.asin(max(-0.95, min(0.95, low / RZ)))
            k = max(0, (j - 1)) / rows
            t = t0 + (math.pi / 2 - t0) * min(0.985, k)
            z = math.sin(t) * RZ
            groove = depth * abs(math.sin((a + comb * k) * lines / 2)) * (1 - k ** 3)
            # The first ring closes the layer against the skin.
            thick = 0.985 if j == 0 else 1.045 + groove + volume(a, k)
            w = width(z)
            pts.append(HC + Vector((math.cos(t) * c * RX * thick, math.cos(t) * math.sin(a) * RY * w * thick, z * (1 + (thick - 1) * (0.25 + 0.95 * k)))))
        rings.append(pts)
    return loft(name, rings, material, cap=(False, True))


def lock(at, direction, length, r, material, bend=(0, 0, 0), flat=0.6, n=8, twist=0.0):
    """A strand with a soft tip."""
    p, d, b = Vector(at), Vector(direction).normalized(), Vector(bend)
    ts = (-0.2, 0.08, 0.32, 0.55, 0.76, 0.92, 1.0)
    path = [p + d * length * t + b * t * abs(t) for t in ts]
    return tube('lock', path, [r * k for k in (0.7, 0.95, 1.0, 0.86, 0.6, 0.3, 0.05)], material, n, flat)


def on_head(az, el, k=1.03):
    z = math.sin(el) * RZ
    return HC + Vector((math.cos(el) * math.cos(az) * RX, math.cos(el) * math.sin(az) * RY * width(z), z)) * k


def fade(material=None):
    """Very short sides, under a longer top."""
    return strands('fade', material or mat('hairshort', '#4a2c1c', 0.9), 0.16, 0.0, -0.13, lambda a, t: -0.004, 0, 1, 0.0, 40, 8)


def hairs():
    hair = mat('hair')
    bump = lambda x, c, w: math.exp(-((x - c) / w) ** 2)  # noqa: E731

    # 0: textured crop: short sides, a thick messy top falling a little on the forehead.
    parts = [fade()]
    rnd = __import__('random').Random(3)
    parts.append(strands('top', hair, 0.2, 0.165, 0.12, lambda a, t: 0.05 + 0.10 * math.sin(math.pi * min(1, t + .25)), 0.5, 15, .035, 60, 8))
    for i in range(20):
        a = i * 2.4
        r = math.sqrt((i + .5) / 20)
        at = HC + Vector((r * math.cos(a) * .2 + .03, r * math.sin(a) * .22, .335 + .07 * (1 - r * r)))
        d = Vector((.75 + .25 * rnd.random(), .35 * math.sin(a) + .3 * (rnd.random() - .5), .42 - .5 * r * max(0, math.cos(a))))
        parts.append(lock(at, d, .17 + .05 * rnd.random(), .062, hair, (.02, 0, -.055), .62))
    join('Hair0', parts)

    # 1: a head of soft curls.
    parts = [strands('c', hair, 0.2, 0.0, -0.13, lambda a, t: 0.02, 0, 1, 0, 30, 7)]
    n = 96
    for i in range(n):
        z = 1 - (i + .5) / n * 1.32
        a = i * 2.39996
        r = math.sqrt(max(0, 1 - z * z))
        d = Vector((r * math.cos(a), r * math.sin(a), z))
        if (d.x > .42 and d.z < .55) or (d.z < .0 and d.x > -.25):
            continue
        size = .066 + .02 * rnd.random()
        c = HC + Vector((d.x * .335 - .015, d.y * .355, d.z * .375 + .02)) * (1 + .03 * rnd.random())
        parts.append(ball('curl', c, (size, size, size * .92), hair, 7, 5))
    join('Hair1', parts)

    # 2: short locs, all around, that dance (the hanging ones are HairTail2).
    parts = [strands('c', hair, 0.19, 0.02, -0.1, lambda a, t: 0.03, 0, 23, .05, 70, 9)]
    for i in range(16):
        a = i * 2.4
        r = math.sqrt((i + .5) / 16)
        parts.append(lock(HC + Vector((r * math.cos(a) * .19 - .02, r * math.sin(a) * .21, .36 + .05 * (1 - r * r))),
                          (math.cos(a) * r + .12, math.sin(a) * r, 1.1 - r * .6), .14 + .03 * rnd.random(), .034, hair,
                          (math.cos(a) * .05, math.sin(a) * .05, -.05), 1.0, 6))
    join('Hair2', parts)
    parts = []
    for i in range(13):
        a = math.pi - 1.75 + i / 12 * 3.5
        p = on_head(a, .28) - HC - Vector((0, 0, .1))
        parts.append(lock(p + HC, (math.cos(a) * .28, math.sin(a) * .28, -1), .25 + .03 * math.sin(i * 2), .036, hair, (math.cos(a) * .03, math.sin(a) * .03, 0), 1.0, 6))
    join('HairTail2', [move(o, -TAIL[2]) for o in parts])

    # 3: combed back and tied: the ponytail swings (HairTail3).
    parts = [strands('c', hair, 0.2, 0.05, -0.1, lambda a, t: .015 + .03 * t, 0, 21, .026)]
    parts.append(ball('knot', HC + Vector((-.235, 0, .235)), (.075, .085, .08), hair, 12, 8))
    parts.append(ball('tie', HC + Vector((-.29, 0, .26)), (.04, .062, .062), mat('trim', '#ffffff', 0.6), 12, 8))
    for s in (-1, 1):
        parts.append(lock(on_head(s * .75, .5), (.12, s * .3, -1), .26, .034, hair, (.03, s * .035, 0), .6, 6))
    join('Hair3', parts)
    parts = []
    for y, l, r in ((0, .42, .088), (.045, .36, .06), (-.045, .37, .06), (.0, .30, .07)):
        parts.append(lock(HC + Vector((-.29, y * .5, .26)), (-.75, y * 3, .42), l, r, hair, (-.02, y * .6, -.42), .8, 9))
    join('HairTail3', [move(o, -TAIL[3]) for o in parts])

    # 4: a long sweeping wave, parted on the side.
    vol = lambda a, t: .03 + .13 * bump(t, .62, .4) * (.62 + .38 * math.cos(a - .9)) + .05 * max(0, -math.cos(a))  # noqa: E731
    parts = [strands('c', hair, .215, -.03, -.22, vol, 1.3, 17, .034)]
    for i in range(7):
        t = i / 6
        at = HC + Vector((.2 - .06 * t, -.2 + .33 * t, .29 + .08 * math.sin(math.pi * t)))
        parts.append(lock(at, (.75 - .25 * t, .55 + .35 * t, .28), .27, .075, hair, (.0, .1, -.2), .5, 9))
    for i in range(8):
        a = math.pi - 1.15 + i / 7 * 2.3
        parts.append(lock(on_head(a, -.18, 1.0), (math.cos(a) * .35, math.sin(a) * .35, -1), .17, .062, hair, (math.cos(a) * .08, math.sin(a) * .08, .03), .55, 7))
    join('Hair4', parts)

    # 5: a high rounded afro over a fade, with a fine grain.
    parts = [fade()]
    rings = []
    for j, (z, r) in enumerate(((.14, .8), (.17, .985), (.25, 1.06), (.34, 1.05), (.42, .95), (.48, .74), (.51, .42), (.515, .12))):
        rings.append([HC + Vector((math.cos(a) * RX * r * (1 + .022 * math.sin(a * 11 + j * 2.1) + .016 * math.sin(a * 19 - j * 1.3)) - .015,
                                   math.sin(a) * RY * r * (1 + .022 * math.sin(a * 11 + j * 2.1) + .016 * math.sin(a * 19 - j * 1.3)),
                                   z + .012 * math.sin(a * 7 + j) + (.05 * math.cos(a) if j < 2 else 0))) for a in (i / 52 * math.tau for i in range(52))])
    parts.append(loft('top', rings, hair))
    join('Hair5', parts)

    # 6: a soft mohawk, waves rising one after the other.
    parts = [fade()]
    for i in range(10):
        el = .55 + i * .25
        az = 0.0
        if el > math.pi / 2:
            el, az = math.pi - el, math.pi
        p = on_head(az, el, 1.0)
        size = .19 + .10 * math.sin(i / 9 * math.pi)
        for y in (-.055, 0, .055):
            parts.append(lock(p + Vector((0, y, -.01)), (p - HC) + Vector((-.02, y * .9, .12)), size - abs(y) * .9, .062, hair, (-.10, 0, .0), .75, 7))
    join('Hair6', parts)


# Where the parts that swing are tied, from the neck.
TAIL = {2: HC + Vector((0, 0, .1)), 3: HC + Vector((-.29, 0, .26))}


# ── Body ───────────────────────────────────────────────────────────────────
def torso():
    """Origin: the feet (the rig). A pear-shaped shirt with folds, a collar, side panels, a hem over the shorts."""
    jersey = mat('jersey', '#3d7bff', 0.72)
    trim = mat('trim')
    n = 40
    rows = [(0.50, .255, .285), (0.515, .285, .315), (0.56, .292, .322), (0.66, .288, .318), (0.78, .268, .305),
            (0.9, .247, .303), (1.0, .225, .305), (1.07, .19, .285), (1.12, .15, .22), (1.155, .125, .15)]
    rings = []
    for j, (z, rx, ry) in enumerate(rows):
        pts = ring((0.0, 0, z), rx, ry, n, 2.35)
        for i, p in enumerate(pts):
            a = i / n * math.tau
            # A belly in front, soft folds at the waist.
            p.x += 0.03 * max(0, math.cos(a)) * math.exp(-((z - 0.68) / 0.16) ** 2)
            p += Vector((math.cos(a), math.sin(a), 0)) * 0.007 * math.sin(a * 6 + j) * math.exp(-((z - 0.58) / 0.09) ** 2)
        rings.append(pts)
    body = loft('body', rings, jersey)
    # Side panels and hem in the second colour.
    body.data.materials.append(trim)
    for f in body.data.polygons:
        c = f.center
        a = math.atan2(c.y, c.x)
        if 0.535 < c.z < 1.0 and abs(abs(a) - math.pi / 2) < 0.2 or c.z < 0.535:
            f.material_index = 1
    collar = []
    for k in range(5):
        a = k / 4 * math.pi
        collar.append(ring((0.0, 0, 1.135 + math.sin(a) * 0.045 * 1), 0.135 + 0.02 * math.cos(a), 0.158 + 0.02 * math.cos(a), n))
    parts = [body, loft('collar', collar, trim, cap=(False, False))]
    # A round club badge on the heart, laid on the chest.
    def chest(y, z, out):
        t = (z - 0.9) / 0.1
        rx, ry = .247 + (.225 - .247) * t, .304
        return Vector((rx * (1 - abs(y / ry) ** 2.35) ** (1 / 2.35) + out, y, z))
    for r, out, m in ((0.052, 0.006, trim), (0.038, 0.010, mat('badge', '#ffc93c', 0.4, 0.3))):
        o = patch('badge', lambda u, v, r=r, out=out: chest(
            0.13 + math.cos(u * math.tau) * r * v, 0.965 + math.sin(u * math.tau) * r * v, out), 16, 2, m)
        parts.append(o)
    join('Torso', parts)
    # The seat of the shorts stays with the legs.
    parts = []
    shorts = mat('shorts', '#2b2d42', 0.8)
    rows = [(0.40, .12, .16), (0.415, .2, .235), (0.46, .245, .275), (0.55, .25, .285), (0.6, .2, .23)]
    parts.append(loft('seat', [ring((0, 0, z), rx, ry, 24, 2.4) for z, rx, ry in rows], shorts))
    join('Hips', parts)


def legs():
    """Origins: the hip for the thigh, the knee (0.23 lower) for the shin."""
    shorts, skin, trim = mat('shorts'), mat('skin'), mat('trim')
    n = 18
    leg = loft('short', [ring((0, 0, z), r, r * 1.02, n, 2.2) for z, r in
                         ((-0.205, .118), (-0.2, .146), (-0.17, .15), (-0.08, .142), (0.02, .13), (0.08, .09))], shorts)
    band = loft('sband', [ring((0, 0, z), r, r * 1.02, n, 2.2) for z, r in
                          ((-0.198, .14), (-0.2, .154), (-0.178, .156), (-0.176, .14))], trim, cap=(False, False))
    thigh = loft('thigh', [ring((0, 0, z), r, r, 14) for z, r in ((-0.27, .06), (-0.235, .088), (-0.19, .092), (-0.1, .09))], skin)
    join('Thigh', [leg, band, thigh])

    sock = mat('sock', '#3d7bff', 0.85)
    parts = [loft('knee', [ring((0, 0, z), r, r, 14) for z, r in ((-0.07, .08), (-0.02, .087), (0.03, .08), (0.055, .04))], skin)]
    # A thick sock: rolled top, two hoops, a calf.
    prof = [(-0.215, .075, 0), (-0.17, .083, 0), (-0.12, .1, 0), (-0.075, .104, 0), (-0.05, .1, 0)]
    parts.append(loft('sock', [ring((-0.006, 0, z), r, r, n) for z, r, _ in prof], sock))
    parts.append(loft('roll', [ring((-0.004, 0, -0.05 + math.sin(a) * 0.022), .098 + math.cos(a) * .018, .098 + math.cos(a) * .018, n)
                               for a in (-1.6, -0.8, 0, 0.8, 1.6)], trim, cap=(False, False)))
    parts.append(loft('hoop', [ring((-0.006, 0, z), r, r, n) for z, r in
                               ((-0.125, .097), (-0.122, .105), (-0.102, .108), (-0.099, .1))], trim, cap=(False, False)))
    # The boot: lofted from heel to toe, with a sole, studs, a stripe and laces.
    boot = mat('boot', '#ffd23f', 0.35)
    prof = [(-0.115, .03, .035, -.215), (-0.1, .075, .062, -.2), (-0.05, .092, .08, -.195), (0.01, .094, .082, -.195),
            (0.07, .1, .064, -.212), (0.13, .108, .054, -.222), (0.18, .1, .046, -.23), (0.215, .07, .034, -.238), (0.228, .03, .014, -.244)]
    parts.append(loft('boot', [ring((x, 0, z), ry, rz, 18, 2.4, 'x') for x, ry, rz, z in prof], boot))
    sole = mat('sole', '#1d1a33', 0.6)
    pts = [(-0.118, .045), (-0.1, .078), (-0.04, .09), (0.03, .088), (0.1, .106), (0.16, .108), (0.205, .082), (0.232, .035)]
    outline = [Vector((x, w, 0)) for x, w in pts] + [Vector((x, -w, 0)) for x, w in reversed(pts)]
    parts.append(loft('sole', [[p * s + Vector((0, 0, z)) for p in outline] for z, s in
                               ((-0.288, .97), (-0.284, 1.0), (-0.262, 1.01), (-0.256, .97))], sole))
    for x, y in ((-0.075, .045), (-0.075, -.045), (0.08, .062), (0.08, -.062), (0.165, .05), (0.165, -.05)):
        parts.append(loft('stud', [ring((x, y, z), r, r, 8) for z, r in ((-0.305, .014), (-0.282, .02))], mat('trim')))
    for i in range(3):
        x = 0.045 + i * 0.036
        z = -0.126 - i * 0.022
        parts.append(tube('lace', [(x, -.05, z - .018), (x + .006, 0, z), (x, .05, z - .018)], [.0085] * 3, mat('white'), 6))
    for s in (-1, 1):
        parts.append(tube('stripe', [(-0.03, s * .088, -.225), (0.02, s * .096, -.185), (0.05, s * .082, -.15)],
                          [.012, .014, .01], mat('trim'), 6))
    join('Shin', parts)


def arms():
    """Origins: the shoulder for the arm, the elbow (0.21 lower) for the forearm."""
    jersey, skin, trim = mat('jersey'), mat('skin'), mat('trim')
    n = 16
    sleeve = loft('sleeve', [ring((0, 0, z), r, r, n) for z, r in
                             ((-0.165, .075), (-0.17, .104), (-0.14, .108), (-0.06, .104), (0.0, .098), (0.05, .078), (0.078, .035))], jersey)
    cuff = loft('cuff', [ring((0, 0, z), r, r, n) for z, r in
                         ((-0.166, .1), (-0.172, .112), (-0.146, .116), (-0.142, .1))], trim, cap=(False, False))
    upper = loft('upper', [ring((0, 0, z), r, r, 12) for z, r in ((-0.245, .04), (-0.21, .06), (-0.12, .064))], skin)
    join('Arm', [sleeve, cuff, upper])

    fore = loft('fore', [ring((0, 0, z), r, r, 12) for z, r in ((-0.17, .046), (-0.1, .056), (-0.02, .061), (0.03, .04))], skin)
    band = loft('wrist', [ring((0, 0, z), r, r, 14) for z, r in
                          ((-0.165, .05), (-0.163, .063), (-0.128, .065), (-0.126, .052))], trim, cap=(False, False))
    # A cartoon hand: a palm, three fingers and a thumb, melted together.
    bits = [ball('palm', (0.005, 0, -0.225), (0.062, 0.048, 0.066), skin, 14, 10)]
    for x, a in ((0.042, 0.28), (0.004, 0.02), (-0.034, -0.26)):
        d = Vector((math.sin(a), 0, -math.cos(a)))
        p = Vector((x, 0, -0.262))
        bits.append(tube('finger', [p - d * .02, p + d * .02, p + d * .05, p + d * .068, p + d * .078], [.024, .025, .025, .02, .008], skin, 10))
    p = Vector((0.045, 0.012, -0.205))
    d = Vector((0.85, 0.15, -0.5)).normalized()
    bits.append(tube('thumb', [p - d * .02, p + d * .02, p + d * .045, p + d * .06], [.025, .026, .022, .008], skin, 10))
    hand = fuse('hand', bits, skin, 0.009, 5, 0.22)
    join('Forearm', [fore, band, hand])


def character(path):
    reset()
    head()
    mouths()
    eyes()
    extras()
    hairs()
    torso()
    legs()
    arms()
    export(path)


# ── Ball ───────────────────────────────────────────────────────────────────
def football(path, radius=0.35):
    """A real football: 12 pentagons and 20 hexagons, puffy, with seams between them."""
    reset()
    g = (1 + 5 ** 0.5) / 2
    ico = [Vector(v).normalized() for a in (-1, 1) for b in (-g, g) for v in ((0, a, b), (a, b, 0), (b, 0, a))]
    edge = min((ico[0] - v).length for v in ico[1:])
    near = lambda a, b: a is not b and (a - b).length < edge * 1.05  # noqa: E731
    panels = []
    for v in ico:
        panels.append(([v.lerp(w, 1 / 3) for w in ico if near(v, w)], 'panel'))
    tri = [(a, b, c) for i, a in enumerate(ico) for j, b in enumerate(ico) for k, c in enumerate(ico)
           if i < j < k and near(a, b) and near(b, c) and near(a, c)]
    for t in tri:
        panels.append(([a.lerp(b, 1 / 3) for a in t for b in t if a is not b], 'white'))
    dark, white = mat('panel', '#20233a', 0.4), mat('white', '#ffffff', 0.35)
    parts = []
    for corners, kind in panels:
        c = sum(corners, Vector()) / len(corners)
        axis = c.normalized()
        u = (corners[0] - c).normalized()
        w = axis.cross(u)
        corners.sort(key=lambda p: math.atan2((p - c).dot(w), (p - c).dot(u)))
        rim = []
        for i, p in enumerate(corners):
            q = corners[(i + 1) % len(corners)]
            rim += [p.lerp(q, s / 4) for s in range(4)]
        rings = [[(c.lerp(p, t)).normalized() * radius * k for p in rim]
                 for t, k in ((1.0, 0.952), (0.975, 0.978), (0.93, 0.995), (0.8, 1.004), (0.5, 1.008), (0.2, 1.01))]
        o = loft('panel', rings, dark if kind == 'panel' else white, cap=(False, False))
        parts.append(o)
        # The middle.
        parts.append(loft('mid', [rings[-1], [axis * radius * 1.01] * len(rim)], dark if kind == 'panel' else white, cap=(False, False)))
    o = join('Ball', parts)
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    for f in bm.faces:
        if f.normal.dot(f.calc_center_median()) < 0:
            f.normal_flip()
    bm.to_mesh(o.data)
    bm.free()
    export(path)


if __name__ == '__main__':
    out = os.environ.get('ES_MODELS', os.path.join(HERE, '..', '..', 'client', 'public', 'models'))
    character(os.path.join(out, 'player.glb'))
    football(os.path.join(out, 'ball.glb'))
