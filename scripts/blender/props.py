"""The scenery, the crowd and the Fiesta items: client/public/models/props.glb (same way as character.py)."""
import math
import os
import random
import sys

HERE = os.path.dirname(os.path.abspath(__file__)) if '__file__' in globals() else os.getcwd()
sys.path.insert(0, HERE)
from lib import *  # noqa: E402,F403

RZ90 = Matrix.Rotation(math.pi / 2, 4, 'Z')


def rot(x=0, y=0, z=0):
    return Matrix.Rotation(z, 4, 'Z') @ Matrix.Rotation(y, 4, 'Y') @ Matrix.Rotation(x, 4, 'X')


def cyl(name, z0, z1, r0, r1, m, n=12, at=(0, 0)):
    return loft(name, [ring((at[0], at[1], z0), r0, r0, n), ring((at[0], at[1], z1), r1, r1, n)], m, smooth=n > 8)


def rock_mesh(name, center, r, m, seed, squash=0.7):
    rnd = random.Random(seed)
    o = ball(name, (0, 0, 0), 1, m, 9, 6)
    for v in o.data.vertices:
        k = r * (0.8 + rnd.random() * 0.4)
        v.co = Vector((v.co.x * k, v.co.y * k, v.co.z * k * squash)) + Vector(center)
    for f in o.data.polygons:
        f.use_smooth = False
    return o


def fan():
    """
    A supporter, as light as possible (there are hundreds): shirt, skin, hair and face, coloured one by one by the game.
    """
    shirt, skin = mat('shirt', '#ffffff', 0.8), mat('fanskin', '#ffffff', 0.7)
    parts = [loft('b', [ring((0, 0, z), rx, ry, 8, 2.3) for z, rx, ry in ((0, .19, .22), (0.18, .21, .25), (0.44, .15, .22), (0.55, .07, .08))], shirt, (False, False))]
    for s in (-1, 1):
        parts.append(tube('a', [(0, s * .22, .44), (.05, s * .36, .78)], [.075, .05], shirt, 5))
    join('FanShirt', parts)
    parts = [ball('h', (0.01, 0, .74), (.17, .175, .19), skin, 9, 6)]
    for s in (-1, 1):
        parts.append(ball('hand', (.05, s * .365, .83), .065, skin, 5, 3))
    join('FanSkin', parts)
    dark = mat('black', '#17141f', 0.3)
    parts = [ball('e', (.16, s * .062, .785), (.02, .026, .034), dark, 5, 3) for s in (-1, 1)]
    parts.append(tube('m', [(.165, -.06, .665), (.178, 0, .645), (.165, .06, .665)], [.008, .016, .008], dark, 4))
    join('FanFace', parts)
    hair = mat('fanhair', '#ffffff', 0.8)
    hc = [ring((-0.015, 0, .74 + math.sin(t) * .21), math.cos(t) * .19, math.cos(t) * .195, 9) for t in (.3, .75, 1.2)]
    loft('FanHair', hc, hair, cap=(False, True))


def sky_life():
    """Things that move far away: a hot-air balloon, an airship, a gull."""
    red, white, yellow = mat('red'), mat('white'), mat('duck')
    o = ball('balloon', (0, 0, 4.4), (2.0, 2.0, 2.3), red, 16, 12)
    o.data.materials.append(yellow)
    for f in o.data.polygons:
        if int((math.atan2(f.center.y, f.center.x) + math.pi) / math.tau * 8) % 2:
            f.material_index = 1
    parts = [o, loft('neck', [ring((0, 0, z), r, r, 12) for z, r in ((1.75, .45), (2.6, 1.2))], yellow, (False, False)), box('basket', (0, 0, .5), (.9, .9, .7), mat('wood'), .06, 1)]
    for x in (-.38, .38):
        for y in (-.38, .38):
            parts.append(tube('r', [(x, y, .8), (x * .9, y * .9, 1.8)], [.025, .025], mat('wood'), 4))
    join('Balloon', parts)
    parts = [ball('body', (0, 0, 0), (5.2, 1.7, 1.7), white, 18, 12), box('cabin', (.6, 0, -1.85), (2.0, .8, .6), red, .15, 2)]
    band = loft('band', [ring((x, 0, 0), r, r, 18, 2, 'x') for x, r in ((-.75, 1.7), (.75, 1.7))], yellow, (False, False))
    parts.append(band)
    for a in range(4):
        t = a * math.pi / 2 + math.pi / 4
        parts.append(box('fin', (-4.6, math.cos(t) * 1.2, math.sin(t) * 1.2), (1.5, .12, 1.4), red, .04, 1, rot(x=t - math.pi / 2)))
    join('Airship', parts)
    verts = [(.3, 0, 0), (-.3, 0, 0), (.05, .55, .18), (-.2, .55, .18), (-.12, 1.15, .05), (.05, -.55, .18), (-.2, -.55, .18), (-.12, -1.15, .05)]
    obj('Gull', verts, [(0, 2, 3, 1), (2, 4, 3), (0, 1, 6, 5), (5, 6, 7)], white, False)
    # A bench under its shelter, for the substitutes.
    blue, glass = mat('door'), mat('window')
    parts = [box('b', (0, 0, .42), (.5, 5.2, .1), white, .03, 1), box('bk', (-.28, 0, .85), (.08, 5.2, .75), blue, .03, 1),
             box('wall', (-.75, 0, 1.1), (.08, 5.8, 2.2), glass, .02, 1), box('roof', (-.15, 0, 2.25), (1.4, 5.9, .12), blue, .04, 1, rot(y=.14))]
    for y in (-2.85, 2.85):
        parts.append(box('side', (-.35, y, 1.1), (.8, .08, 2.2), glass, .02, 1))
    join('Bench', parts)


def trees():
    bark = mat('bark', '#7a4e33', 0.95)
    leaf, leaf2 = mat('leaf', '#3fa34d', 0.85), mat('leaf2', '#5cc05a', 0.85)
    parts = [tube('t', [(0, 0, 0), (.05, 0, .8), (0, .05, 1.7), (.05, 0, 2.6)], [.34, .24, .2, .12], bark, 9)]
    for i, (x, y, z, r) in enumerate([(0, 0, 3.3, 1.25), (.9, .2, 2.7, .85), (-.8, .4, 2.8, .9), (.1, -.9, 2.75, .85), (-.1, .95, 2.9, .8), (.15, .1, 4.2, .85)]):
        parts.append(rock_mesh('l', (x, y, z), r, leaf2 if i in (0, 5) else leaf, i, .85))
    join('Tree', parts)
    for name, snow in (('Pine', False), ('PineSnow', True)):
        green = mat('pine', '#2f7d4f', 0.9)
        white = mat('snow', '#f4faff', 0.85)
        parts = [cyl('t', 0, 1.2, .3, .24, bark, 8)]
        for k in range(4):
            z = 0.8 + k * 1.05
            r = 1.75 - k * .38
            n = 14
            low = []
            for i in range(n):
                a = i / n * math.tau
                rr = r * (1.0 if i % 2 else .78)
                low.append(Vector((math.cos(a) * rr, math.sin(a) * rr, z - (.18 if i % 2 else 0))))
            mid = [p * .55 + Vector((0, 0, z * .45 + .62)) for p in low]
            top = [Vector((p.x * .06, p.y * .06, z + 1.55)) for p in low]
            under = [Vector((p.x * .4, p.y * .4, z + .1)) for p in low]
            parts.append(loft('c', [under, low, mid, top], green, smooth=False))
            if snow:
                s0 = [Vector((p.x * .84, p.y * .84, p.z + .2)) for p in low]
                s1 = [Vector((p.x * 1.1, p.y * 1.1, p.z + .1)) for p in mid]
                s2 = [Vector((p.x * 1.6, p.y * 1.6, p.z + .06)) for p in top]
                parts.append(loft('s', [s0, s1, s2], white, cap=(True, True), smooth=False))
        join(name, parts)
    # A palm: a bent ringed trunk, feathered leaves, coconuts.
    trunk = mat('palmbark', '#a9794f', 0.95)
    path = [(math.sin(t * 1.1) * 1.4 * t, 0, t * 6.2) for t in [i / 12 for i in range(13)]]
    parts = []
    for i in range(12):
        a, b = Vector(path[i]), Vector(path[i + 1])
        r = .3 - i * .012
        parts.append(loft('r', [ring(a, r * .86, r * .86, 10), ring(a.lerp(b, .8), r * 1.1, r * 1.1, 10), ring(b, r * .8, r * .8, 10)], trunk, smooth=False))
    top = Vector(path[-1])
    for i in range(11):
        a = i / 11 * math.tau + (.2 if i % 2 else 0)
        lift = .9 if i % 2 else .35
        m = mat('palm', '#3fae5a', 0.8) if i % 2 else mat('palm2', '#2c8f4c', 0.8)
        verts, faces = [], []
        steps = 9
        for k in range(steps + 1):
            t = k / steps
            c = top + Vector((math.cos(a) * 3.1 * t, math.sin(a) * 3.1 * t, lift * 2.4 * t - 3.3 * t * t))
            w = .62 * math.sin(min(1, t * 1.15 + .12) * math.pi) ** .7 * (1 if k % 2 else .62) + .02
            side = Vector((-math.sin(a), math.cos(a), 0))
            verts += [c - side * w - Vector((0, 0, w * .55)), c, c + side * w - Vector((0, 0, w * .55))]
        for k in range(steps):
            b = k * 3
            faces += [(b, b + 1, b + 4, b + 3), (b + 1, b + 2, b + 5, b + 4)]
        o = obj('leaf', verts, faces, m, False)
        o.modifiers.new('t', 'SOLIDIFY').thickness = .05
        parts.append(apply(o))
    for i in range(4):
        a = i * 1.7
        parts.append(ball('coco', top + Vector((math.cos(a) * .3, math.sin(a) * .3, -.25)), .2, mat('coco', '#6b4226', 0.8), 9, 6))
    join('Palm', parts)


def beach():
    wood = mat('wood', '#c08a55', 0.85)
    a, b = mat('red', '#ff5a5f', 0.8), mat('white', '#ffffff', 0.7)
    n = 16
    parts = [cyl('pole', 0, 2.6, .05, .05, b, 8)]
    for i in range(8):
        verts, faces = [], []
        for r, z in ((0.02, 2.75), (.8, 2.55), (1.55, 2.1), (1.55, 1.98)):
            for s in range(3):
                t = (i + s / 2) / 8 * math.tau
                verts.append((math.cos(t) * r, math.sin(t) * r, z))
        for j in range(3):
            for s in range(2):
                q = j * 3 + s
                faces.append((q, q + 1, q + 4, q + 3))
        o = obj('p', verts, faces, a if i % 2 else b)
        o.modifiers.new('t', 'SOLIDIFY').thickness = .03
        parts.append(apply(o))
    parts.append(ball('k', (0, 0, 2.8), .07, a, 8, 6))
    join('Parasol', parts)

    cloth = mat('cloth', '#2ec4b6', 0.8)
    parts = [box('seat', (0.1, 0, .38), (1.25, .62, .07), cloth, .03, 2), box('back', (-.72, 0, .66), (.8, .62, .07), cloth, .03, 2, rot(y=.8)),
             box('pil', (-.92, 0, .92), (.24, .46, .11), b, .05, 3, rot(y=.8))]
    for s in (-1, 1):
        parts.append(box('rail', (.05, s * .34, .34), (1.5, .06, .08), wood, .015, 1))
        for x in (-.55, .6):
            parts.append(box('leg', (x, s * .34, .16), (.07, .06, .33), wood, .01, 1))
    join('DeckChair', parts)

    sand = mat('sand', '#e9c987', 0.98)
    parts = [box('base', (0, 0, .22), (1.5, 1.5, .44), sand, .08, 2)]
    for x in (-1, 1):
        for y in (-1, 1):
            parts += [cyl('t', 0, .95, .32, .27, sand, 12, (x * .7, y * .7)), cyl('c', .95, 1.4, .33, .01, sand, 12, (x * .7, y * .7))]
    parts += [cyl('t', .4, 1.4, .36, .3, sand, 12), cyl('c', 1.4, 2.0, .38, .01, sand, 12), cyl('f', 1.9, 2.5, .015, .015, wood, 6),
              box('flag', (.2, 0, 2.38), (.38, .02, .22), a)]
    join('SandCastle', parts)

    # A lifeguard hut on stilts.
    y = mat('hutyellow', '#ffd166', 0.8)
    parts = [box('floor', (0, 0, 1.9), (3.4, 3.2, .15), wood, .02, 1), box('room', (-.3, 0, 3.0), (2.2, 2.6, 2.1), y, .05, 2),
             box('stripe', (-.3, 0, 2.35), (2.24, 2.64, .5), a, .04, 1), box('win', (.82, 0, 3.3), (.06, 1.5, .8), mat('window', '#5fb8d9', 0.15), .02, 1),
             box('roof1', (-.2, .85, 4.35), (3.0, 1.95, .12), b, .02, 1, rot(x=-.35)), box('roof2', (-.2, -.85, 4.35), (3.0, 1.95, .12), b, .02, 1, rot(x=.35))]
    for px in (-1.4, 1.4):
        for py in (-1.4, 1.4):
            parts.append(box('leg', (px, py, .95), (.18, .18, 1.9), wood, .02, 1))
    for i in range(7):
        parts.append(box('step', (1.85 + i * .22, 0, 1.75 - i * .26), (.26, 1.1, .07), wood, .01, 1))
    for py in (-1.5, 1.5):
        parts.append(box('rail', (.0, py, 2.55), (3.2, .07, .07), wood, .01, 1))
    join('Lifeguard', parts)

    # A sailing boat.
    parts = [loft('hull', [ring((x, 0, .1 + .12 * (x / 2) ** 2), w, .42, 14, 2.6, 'x') for x, w in
                           ((-1.9, .35), (-1.6, .62), (0, .78), (1.3, .5), (2.2, .05))], b),
             box('deck', (-.1, 0, .5), (2.9, 1.0, .06), wood, .02, 1), cyl('mast', .4, 5.2, .06, .05, wood, 8, (.2, 0))]
    o = obj('sail', [(.1, 0, 1.0), (.1, 0, 5.0), (-1.9, .25, 1.0)], [(0, 1, 2)], a, False)
    o.modifiers.new('t', 'SOLIDIFY').thickness = .04
    parts.append(apply(o))
    o = obj('jib', [(.35, 0, 1.0), (.3, 0, 4.4), (1.9, .15, .9)], [(0, 1, 2)], b, False)
    o.modifiers.new('t', 'SOLIDIFY').thickness = .04
    parts.append(apply(o))
    join('Boat', parts)
    # An inflatable duck.
    yellow = mat('duck', '#ffd23f', 0.3)
    rings = []
    for k in range(11):
        t = k / 10 * math.tau
        rings.append(ring((0, 0, .32 + math.sin(t) * .32), .8 + math.cos(t) * .32, .8 + math.cos(t) * .32, 20))
    parts = [loft('ring', rings, yellow, cap=(False, False)), tube('neck', [(.8, 0, .5), (.98, 0, .9), (.95, 0, 1.25)], [.24, .2, .2], yellow, 10),
             ball('head', (1.0, 0, 1.42), .32, yellow, 14, 10), ball('beak', (1.34, 0, 1.36), (.18, .14, .07), mat('orange', '#ff8c32', 0.4), 10, 6)]
    for s in (-1, 1):
        parts.append(ball('eye', (1.2, s * .17, 1.52), .055, mat('black'), 8, 6))
    join('Duck', parts)


def rooftop():
    metal, dark = mat('metal', '#aab4c4', 0.45, 0.5), mat('metaldark', '#4a5266', 0.6, 0.3)
    parts = [box('b', (0, 0, .7), (2.2, 1.6, 1.3), metal, .06, 2), cyl('fan', 1.34, 1.46, .58, .58, dark, 18), box('base', (0, 0, .06), (2.3, 1.7, .12), dark)]
    for i in range(6):
        parts.append(box('slat', (0, -.82, .3 + i * .15), (1.8, .05, .06), dark))
    for i in range(4):
        parts.append(box('blade', (0, 0, 1.49), (1.05, .13, .03), metal, 0, 1, rot(z=i * math.pi / 4)))
    join('AirCon', parts)
    wood, dk = mat('tank', '#a5683f', 0.9), mat('metaldark')
    parts = [cyl('tank', 3.2, 6.4, 1.75, 1.65, wood, 20), cyl('roof', 6.4, 7.6, 1.95, .05, dk, 20), cyl('plate', 3.05, 3.2, 1.95, 1.95, dk, 20)]
    for z in (3.6, 4.6, 5.6):
        r = 1.77 - (z - 3.2) * .03
        parts.append(cyl('hoop', z, z + .1, r, r, dk, 20))
    for x in (-1.2, 1.2):
        for y in (-1.2, 1.2):
            parts.append(box('leg', (x, y, 1.55), (.16, .16, 3.1), dk))
        parts.append(box('br', (x, 0, 1.5), (.08, 3.3, .08), dk, 0, 1, rot(x=.85)))
        parts.append(box('br', (0, x, 1.5), (3.3, .08, .08), dk, 0, 1, rot(y=.85)))
    join('WaterTower', parts)
    parts = [box('b', (0, 0, 1.4), (3.4, 2.8, 2.8), mat('brick', '#b5654a', 0.95), .04, 1), box('r', (0, 0, 2.88), (3.7, 3.1, .18), dk, .03, 1),
             box('d', (1.72, 0, 1.05), (.08, 1.1, 2.0), mat('door', '#3f6fd8', 0.6), .02, 1), ball('l', (1.85, 0, 2.35), .13, mat('lamp', '#ffe0a0', 0.4, 0, 4), 8, 6)]
    join('RoofHut', parts)


def winter():
    snow, coal = mat('snow'), mat('black')
    parts = [ball('a', (0, 0, .62), (.78, .78, .7), snow, 16, 10), ball('b', (0, 0, 1.55), (.55, .55, .5), snow, 14, 10), ball('c', (0, 0, 2.2), .38, snow, 14, 10)]
    c = tube('n', [(.34, 0, 2.2), (.6, 0, 2.18), (.85, 0, 2.15)], [.085, .055, .01], mat('orange'), 8)
    parts += [c, cyl('brim', 2.48, 2.53, .5, .5, coal, 16), cyl('hat', 2.53, 3.0, .32, .34, coal, 16), cyl('band', 2.53, 2.63, .335, .335, mat('red'), 16)]
    for s in (-1, 1):
        parts.append(ball('e', (.33, s * .14, 2.3), .05, coal, 8, 6))
        parts.append(tube('arm', [(0, s * .5, 1.6), (0, s * 1.0, 1.9), (.1, s * 1.35, 2.1)], [.045, .035, .02], mat('bark'), 6))
        parts.append(tube('tw', [(0, s * 1.0, 1.9), (-.05, s * 1.15, 2.15)], [.025, .015], mat('bark'), 5))
    for z in (1.35, 1.6, 1.8):
        parts.append(ball('bt', (.53 - abs(z - 1.55) * .25, 0, z), .05, coal, 7, 5))
    scarf = [ring((0, 0, 1.95 + math.sin(t) * .1), .39 + math.cos(t) * .09, .39 + math.cos(t) * .09, 16) for t in [k / 6 * math.tau for k in range(7)]]
    parts += [loft('scarf', scarf, mat('red'), cap=(False, False)), box('tail', (.4, .22, 1.65), (.1, .2, .6), mat('red'), .03, 1, rot(y=-.12))]
    join('Snowman', parts)

    log, dark = mat('log', '#8b5a36', 0.95), mat('logdark', '#5d3a22', 0.95)
    parts = [box('w', (0, 0, 1.5), (4.8, 5.8, 3.0), log, .03, 1), box('b', (0, 0, .25), (5.0, 6.0, .5), mat('stone', '#8b90a0', 0.95), .06, 1)]
    for i in range(6):
        for s in (-1, 1):
            parts.append(box('lg', (s * 2.45, 0, .75 + i * .42), (.12, 6.0, .3), dark if i % 2 else log, .05, 2))
    o = obj('gable', [(-2.4, y, z) for y, z in ((-2.9, 3), (2.9, 3), (0, 5.4))] + [(2.4, y, z) for y, z in ((-2.9, 3), (2.9, 3), (0, 5.4))],
            [(0, 1, 2), (3, 4, 5), (0, 1, 4, 3), (1, 2, 5, 4), (2, 0, 3, 5)], log, False)
    parts.append(o)
    ang = math.atan2(2.4, 2.9)
    for s in (-1, 1):
        parts.append(box('roof', (0, s * 1.65, 4.25), (6.0, 4.5, .16), dark, .02, 1, rot(x=-s * ang)))
        parts.append(box('sn', (0, s * 1.68, 4.5), (6.2, 4.5, .34), snow, .14, 3, rot(x=-s * ang)))
    parts.append(ball('ridge', (0, 0, 5.75), (3.05, .5, .3), snow, 12, 8))
    glow = mat('glowwindow', '#ffc766', 0.5, 0, 2.5)
    parts.append(box('door', (2.5, 0, 1.4), (.12, 1.1, 2.1), dark, .03, 1))
    for y in (-1.75, 1.75):
        parts += [box('fr', (2.5, y, 1.9), (.14, 1.3, 1.2), dark, .02, 1), box('wi', (2.56, y, 1.9), (.1, 1.05, .95), glow, .01, 1),
                  box('cr', (2.6, y, 1.9), (.1, .07, 1.0), dark), box('cr', (2.6, y, 1.9), (.1, 1.1, .07), dark)]
    parts += [box('wi2', (2.45, 0, 4.0), (.1, .9, .8), glow, .01, 1), box('ch', (-1.2, 1.5, 5.6), (.8, .8, 2.2), mat('stone'), .05, 1), box('chs', (-1.2, 1.5, 6.78), (1.0, 1.0, .22), snow, .09, 2)]
    join('Chalet', parts)
    # A mountain with its snow line.
    rnd = random.Random(4)
    rockm = mat('rock', '#7486a6', 0.95)
    n = 22
    rows = []
    levels = [(0, 1.0), (.18, .8), (.36, .6), (.55, .4), (.75, .22), (.9, .09)]
    for z, r in levels:
        rows.append([Vector((math.cos(a) * r * k, math.sin(a) * r * k, z + (rnd.random() - .5) * .06)) for a, k in
                     ((i / n * math.tau, .84 + rnd.random() * .32) for i in range(n))])
    o = loft('Mountain', rows + [[Vector((0, 0, 1.0))] * n], rockm, cap=(False, False), smooth=False)
    o.data.materials.append(snow)
    for f in o.data.polygons:
        if f.center.z > .42 + .13 * math.sin(math.atan2(f.center.y, f.center.x) * 5):
            f.material_index = 1


def stadium():
    metal, dark, lamp = mat('metal'), mat('metaldark'), mat('floodlamp', '#fff6dc', 0.4, 0, 6)
    parts = [cyl('p', 0, 13, .32, .2, dark, 10), box('f', (.2, 0, 14.2), (.35, 4.4, 2.6), dark, .06, 1, rot(y=.35))]
    for y in range(4):
        for z in range(2):
            parts.append(box('l', (.52 - z * .32 + .02, -1.6 + y * 1.07, 13.65 + z * 1.05), (.14, .8, .8), lamp, .08, 2, rot(y=.35)))
    parts.append(box('b', (0, 0, .3), (1.2, 1.2, .6), metal, .06, 1))
    join('Floodlight', parts)
    parts = [box('s', (0, 0, .22), (.42, .46, .09), mat('seat', '#ffffff', 0.6), .035, 2), box('bk', (-.2, 0, .48), (.08, .46, .5), mat('seat'), .035, 2, rot(y=-.12))]
    join('Seat', parts)
    rnd = random.Random(9)
    white = mat('cloud', '#ffffff', 1.0, 0, 0.32)
    for k in range(2):
        parts = []
        for i in range(8):
            x = (i - 3.5) * .95
            r = 1.5 * (1 - (abs(i - 3.5) / 5.4) ** 1.6) + rnd.random() * .35
            parts.append(ball('c', (x, (rnd.random() - .5) * 1.4, r * .45 + rnd.random() * .3), (r * 1.1, r, r * .82), white, 12, 8))
        join(f'Cloud{k}', parts)


def items():
    """The five Fiesta items, about one metre tall, readable from far away."""
    # Bolt: lightning.
    prof = [(.12, .55), (-.28, -.06), (-.03, -.06), (-.14, -.55), (.3, .1), (.04, .1), (.3, .55)]
    pts = [Vector((0, y, z)) for y, z in prof]
    c = Vector((0, .02, .03))
    rows = [[c + (p - c) * k + Vector((x, 0, 0)) for p in pts] for x, k in ((-.13, .8), (-.08, 1), (.08, 1), (.13, .8))]
    loft('ItemBolt', rows, mat('itembolt', '#ffe14a', 0.3, 0, .5), smooth=False)
    # Ice rink: a snowflake.
    ice = mat('itemice', '#8fe6ff', 0.15, 0, .3)
    parts = [ball('c', (0, 0, 0), .12, ice, 8, 6)]
    for i in range(6):
        a = i / 6 * math.tau
        d = Vector((0, math.sin(a), math.cos(a)))
        parts.append(tube('r', [d * .05, d * .52], [.06, .045], ice, 6, smooth=False))
        for k in (.28, .42):
            for s in (-1, 1):
                b = a + s * .95
                e = d * k + Vector((0, math.sin(b), math.cos(b))) * (.2 if k < .3 else .13)
                parts.append(tube('b', [d * k, e], [.045, .03], ice, 6, smooth=False))
    join('ItemIce', parts)
    # Banana peel.
    peel, inner = mat('itembanana', '#ffd93b', 0.45), mat('bananain', '#fff3b8', 0.7)
    parts = [tube('top', [(0, 0, .12), (.02, 0, .34), (.07, 0, .52)], [.13, .1, .05], peel, 8), cyl('tip', .5, .6, .05, .035, mat('bark'), 8, (.075, 0))]
    for i in range(4):
        a = i / 4 * math.tau + .4
        d = Vector((math.cos(a), math.sin(a), 0))
        s = Vector((-math.sin(a), math.cos(a), 0))
        for m, off in ((peel, .02), (inner, -.012)):
            verts, faces = [], []
            for k in range(7):
                t = k / 6
                p = d * (.09 + .5 * t) + Vector((0, 0, .2 + .16 * math.sin(t * 2.6) - .3 * t * t + off))
                w = .13 * (1 - t ** 2.2) + .015
                verts += [p - s * w - Vector((0, 0, .03)), p, p + s * w - Vector((0, 0, .03))]
            for k in range(6):
                q = k * 3
                faces += [(q, q + 1, q + 4, q + 3), (q + 1, q + 2, q + 5, q + 4)]
            o = obj('p', verts, faces, m)
            o.modifiers.new('t', 'SOLIDIFY').thickness = .025
            parts.append(apply(o))
    join('ItemBanana', parts)
    # Magnet.
    red, tip = mat('itemred', '#ff3b4e', 0.35, 0, .12), mat('itemtip', '#eef2ff', 0.25, 0.3)
    arc = [Vector((0, math.cos(t) * .28, -.05 - math.sin(t) * .3)) for t in [k / 12 * math.pi for k in range(13)]]
    path = [Vector((0, .28, .18))] + arc + [Vector((0, -.28, .18))]
    parts = [tube('u', path, [.125] * len(path), red, 10)]
    for s in (-1, 1):
        parts.append(tube('t', [(0, s * .28, .16), (0, s * .28, .42)], [.13, .13], tip, 10))
    join('ItemMagnet', parts)
    # Turbo: a rocket.
    parts = [loft('r', [ring((0, 0, z), r, r, 14) for z, r in ((-.32, .13), (-.2, .2), (.1, .21), (.3, .15), (.44, .06), (.5, .01))], tip),
             loft('nose', [ring((0, 0, z), r, r, 14) for z, r in ((.27, .172), (.31, .155), (.45, .062), (.52, .01))], red),
             loft('port', [ring((x, 0, .1), r, r, 12, 2, 'x') for x, r in ((.18, .1), (.225, .1), (.228, .07))], mat('window'))]
    for i in range(3):
        a = i / 3 * math.tau + .5
        parts.append(box('fin', (math.cos(a) * .24, math.sin(a) * .24, -.26), (.24, .05, .3), red, .02, 1, rot(z=a) @ rot(y=.45)))
    parts.append(loft('fl', [ring((0, 0, z), r, r, 10) for z, r in ((-.32, .09), (-.42, .12), (-.6, .01))], mat('flame', '#ff9f1c', 0.5, 0, 2)))
    join('ItemTurbo', parts)


def props(path):
    reset()
    fan()
    trees()
    beach()
    rooftop()
    winter()
    stadium()
    sky_life()
    items()
    export(path)


if __name__ == '__main__':
    out = os.environ.get('ES_MODELS', os.path.join(HERE, '..', '..', 'client', 'public', 'models'))
    props(os.path.join(out, 'props.glb'))
