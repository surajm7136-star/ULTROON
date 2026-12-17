"""Builds Ultron Studio's built-in assets: two stylised characters (GLB) and a rain-soaked neon background,
plus the manifest that describes each one. Run from the repo root:

    python3 scripts/build_studio_assets.py

Output goes to public/studio-assets/ and is served to every studio user as builtin/... paths.
Characters are built from primitives (boxes, spheres, cylinders), so they have no rig or shape keys:
the Studio animates them with its generic motion (sway, hop, breathing, head-bob while speaking).
"""
import json
import math
import os
import random
import struct

import numpy as np
from PIL import Image, ImageChops, ImageDraw, ImageFilter

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.normpath(os.path.join(HERE, "..", "public", "studio-assets"))


# ---------- geometry -------------------------------------------------------------------------------

def _mat(t=(0, 0, 0), s=(1, 1, 1), rz=0.0, rx=0.0):
    S = np.diag([s[0], s[1], s[2], 1.0])
    cz, sz = math.cos(rz), math.sin(rz)
    Rz = np.array([[cz, -sz, 0, 0], [sz, cz, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1]])
    cx, sx = math.cos(rx), math.sin(rx)
    Rx = np.array([[1, 0, 0, 0], [0, cx, -sx, 0], [0, sx, cx, 0], [0, 0, 0, 1]])
    Tm = np.eye(4)
    Tm[:3, 3] = t
    return Tm @ Rz @ Rx @ S


def _fix_winding(P, N):
    """Make each triangle's front face agree with its vertex normals (so Blender shows the outside)."""
    fn = np.cross(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0])
    avg = N.sum(axis=1)
    flip = (fn * avg).sum(axis=1) < 0
    P[flip] = P[flip][:, [0, 2, 1]]
    N[flip] = N[flip][:, [0, 2, 1]]
    return P, N


def _box_tris():
    faces = [
        ((0.5, -0.5, -0.5), (0.5, 0.5, -0.5), (0.5, 0.5, 0.5), (0.5, -0.5, 0.5), (1, 0, 0)),
        ((-0.5, -0.5, 0.5), (-0.5, 0.5, 0.5), (-0.5, 0.5, -0.5), (-0.5, -0.5, -0.5), (-1, 0, 0)),
        ((-0.5, 0.5, -0.5), (-0.5, 0.5, 0.5), (0.5, 0.5, 0.5), (0.5, 0.5, -0.5), (0, 1, 0)),
        ((-0.5, -0.5, 0.5), (-0.5, -0.5, -0.5), (0.5, -0.5, -0.5), (0.5, -0.5, 0.5), (0, -1, 0)),
        ((-0.5, -0.5, 0.5), (0.5, -0.5, 0.5), (0.5, 0.5, 0.5), (-0.5, 0.5, 0.5), (0, 0, 1)),
        ((0.5, -0.5, -0.5), (-0.5, -0.5, -0.5), (-0.5, 0.5, -0.5), (0.5, 0.5, -0.5), (0, 0, -1)),
    ]
    P, N = [], []
    for a, b, c, d, n in faces:
        for tri in ((a, b, c), (a, c, d)):
            P.append(tri)
            N.append([n, n, n])
    return np.array(P, dtype=np.float64), np.array(N, dtype=np.float64)


def _sphere_tris(rings=10, segs=16):
    P, N = [], []

    def pt(i, j):
        th = math.pi * i / rings
        ph = 2 * math.pi * j / segs
        v = np.array([math.sin(th) * math.cos(ph), math.cos(th), math.sin(th) * math.sin(ph)])
        return v

    for i in range(rings):
        for j in range(segs):
            a, b = pt(i, j), pt(i + 1, j)
            c, d = pt(i + 1, j + 1), pt(i, j + 1)
            for tri in ((a, b, c), (a, c, d)):
                P.append(tri)
                N.append(tri)
    return np.array(P, dtype=np.float64), np.array(N, dtype=np.float64)


def _cylinder_tris(segs=14):
    """Unit cylinder along Y: radius 1, height 1 (y from -0.5 to 0.5), with flat caps."""
    P, N = [], []
    for j in range(segs):
        a0, a1 = 2 * math.pi * j / segs, 2 * math.pi * (j + 1) / segs
        n0 = np.array([math.cos(a0), 0, math.sin(a0)])
        n1 = np.array([math.cos(a1), 0, math.sin(a1)])
        p00, p01 = n0 + [0, -0.5, 0], n0 + [0, 0.5, 0]
        p10, p11 = n1 + [0, -0.5, 0], n1 + [0, 0.5, 0]
        for tri, ns in (((p00, p10, p11), (n0, n1, n1)), ((p00, p11, p01), (n0, n1, n0))):
            P.append(tri)
            N.append(ns)
        up, down = np.array([0, 1.0, 0]), np.array([0, -1.0, 0])
        P.append((np.array([0, 0.5, 0]), p01, p11))
        N.append((up, up, up))
        P.append((np.array([0, -0.5, 0]), p10, p00))
        N.append((down, down, down))
    return np.array(P, dtype=np.float64), np.array(N, dtype=np.float64)


_BASE = {"box": _box_tris(), "sphere": _sphere_tris(), "cylinder": _cylinder_tris()}


class Model:
    """Collects coloured parts. Each part keeps its own material (colour and optional glow)."""

    def __init__(self):
        self.parts = []

    def add(self, kind, color, pos=(0, 0, 0), size=(1, 1, 1), rz=0.0, rx=0.0, emissive=(0, 0, 0), name=None):
        P, N = _BASE[kind]
        P, N = P.copy(), N.copy()
        M = _mat(pos, size, rz, rx)
        ones = np.ones(P.shape[:2] + (1,))
        Pw = (np.concatenate([P, ones], axis=2) @ M.T)[..., :3]
        Ninv = np.linalg.inv(M[:3, :3]).T
        Nw = N @ Ninv.T
        Nw /= np.linalg.norm(Nw, axis=2, keepdims=True) + 1e-9
        Pw, Nw = _fix_winding(Pw, Nw)
        self.parts.append({"name": name or kind, "color": color, "emissive": emissive, "P": Pw, "N": Nw})
        return self


def _hex(c):
    c = c.lstrip("#")
    return tuple(int(c[i:i + 2], 16) / 255.0 for i in (0, 2, 4))


# ---------- GLB writer -----------------------------------------------------------------------------

def write_glb(path, model, name):
    buf = bytearray()
    views, accessors, materials, prims = [], [], [], []

    def add_view(data, target):
        buf.extend(b"\0" * ((-len(buf)) % 4))
        off = len(buf)
        buf.extend(data)
        views.append({"buffer": 0, "byteOffset": off, "byteLength": len(data), "target": target})
        return len(views) - 1

    for part in model.parts:
        pos = part["P"].reshape(-1, 3).astype(np.float32)
        nor = part["N"].reshape(-1, 3).astype(np.float32)
        if len(pos) == 0:
            continue
        idx = np.arange(len(pos), dtype=np.uint32)
        vp = add_view(pos.tobytes(), 34962)
        vn = add_view(nor.tobytes(), 34962)
        vi = add_view(idx.tobytes(), 34963)
        accessors.append({"bufferView": vp, "componentType": 5126, "count": len(pos), "type": "VEC3",
                          "min": pos.min(axis=0).tolist(), "max": pos.max(axis=0).tolist()})
        ap = len(accessors) - 1
        accessors.append({"bufferView": vn, "componentType": 5126, "count": len(nor), "type": "VEC3"})
        an = len(accessors) - 1
        accessors.append({"bufferView": vi, "componentType": 5125, "count": len(idx), "type": "SCALAR"})
        ai = len(accessors) - 1
        materials.append({
            "name": part["name"],
            "pbrMetallicRoughness": {"baseColorFactor": [*part["color"], 1.0], "metallicFactor": 0.0,
                                     "roughnessFactor": 0.65},
            "emissiveFactor": list(part["emissive"]),
        })
        prims.append({"attributes": {"POSITION": ap, "NORMAL": an}, "indices": ai, "material": len(materials) - 1})

    gltf = {
        "asset": {"version": "2.0", "generator": "ultron-studio-assets"},
        "scene": 0, "scenes": [{"nodes": [0]}],
        "nodes": [{"mesh": 0, "name": name}],
        "meshes": [{"name": name, "primitives": prims}],
        "materials": materials,
        "buffers": [{"byteLength": len(buf)}],
        "bufferViews": views,
        "accessors": accessors,
    }
    jb = json.dumps(gltf, separators=(",", ":")).encode()
    jb += b" " * ((-len(jb)) % 4)
    buf.extend(b"\0" * ((-len(buf)) % 4))
    total = 12 + 8 + len(jb) + 8 + len(buf)
    with open(path, "wb") as f:
        f.write(b"glTF" + struct.pack("<II", 2, total))
        f.write(struct.pack("<I", len(jb)) + b"JSON" + jb)
        f.write(struct.pack("<I", len(buf)) + b"BIN\0" + bytes(buf))


# ---------- characters -----------------------------------------------------------------------------

def build_ren():
    """Ren Kurosawa: slim katana duelist. Navy jacket, white scarf, cyan eyes, katana in hand."""
    m = Model()
    navy, dark, skin = _hex("#1d2a44"), _hex("#101827"), _hex("#f2c9a0")
    white, steel, grip = _hex("#f2f2f2"), _hex("#d9dee8"), _hex("#2b3a8c")
    cyan = _hex("#7ff3ff")
    m.add("box", _hex("#15161c"), (-0.11, 0.07, 0.02), (0.16, 0.12, 0.22), name="boot_l")
    m.add("box", _hex("#15161c"), (0.11, 0.07, 0.02), (0.16, 0.12, 0.22), name="boot_r")
    m.add("box", _hex("#202438"), (-0.11, 0.46, 0), (0.14, 0.78, 0.16), name="leg_l")
    m.add("box", _hex("#202438"), (0.11, 0.46, 0), (0.14, 0.78, 0.16), name="leg_r")
    m.add("box", navy, (0, 0.88, 0), (0.36, 0.16, 0.22), name="hips")
    m.add("box", navy, (0, 1.22, 0), (0.34, 0.44, 0.22), name="torso")
    m.add("box", navy, (0.00, 1.03, 0.005), (0.36, 0.08, 0.23), name="belt")
    m.add("cylinder", skin, (0, 1.52, 0), (0.09, 0.10, 0.09), name="neck")
    m.add("box", white, (0, 1.43, 0.02), (0.30, 0.07, 0.25), name="scarf_wrap")
    m.add("box", white, (0.12, 1.22, 0.14), (0.07, 0.34, 0.05), rz=-0.12, name="scarf_tail")
    m.add("sphere", skin, (0, 1.66, 0), (0.14, 0.15, 0.14), name="head")
    m.add("sphere", dark, (0, 1.72, -0.01), (0.165, 0.11, 0.17), name="hair_cap")
    m.add("box", dark, (0, 1.76, 0.12), (0.22, 0.04, 0.07), rx=0.3, name="fringe")
    m.add("sphere", dark, (-0.055, 1.65, 0.125), (0.024, 0.030, 0.012), emissive=cyan, name="eye_l")
    m.add("sphere", dark, (0.055, 1.65, 0.125), (0.024, 0.030, 0.012), emissive=cyan, name="eye_r")
    m.add("box", navy, (-0.25, 1.20, 0), (0.10, 0.46, 0.10), rz=0.08, name="arm_l")
    m.add("box", navy, (0.25, 1.20, 0), (0.10, 0.46, 0.10), rz=-0.12, name="arm_r")
    m.add("sphere", skin, (-0.27, 0.93, 0), (0.055, 0.06, 0.055), name="hand_l")
    m.add("sphere", skin, (0.33, 0.80, 0.05), (0.055, 0.06, 0.055), name="hand_r")
    # Katana: blade and grip in the right hand, angled forward.
    m.add("box", grip, (0.33, 0.78, 0.06), (0.045, 0.24, 0.045), rz=-0.4, name="katana_grip")
    m.add("box", steel, (0.55, 1.30, 0.06), (0.03, 0.88, 0.012), rz=-0.4, emissive=_hex("#1c2a40"), name="katana_blade")
    return m


def build_gorgon():
    """Gorgon Vance: broad armoured brawler. Shaved head, orange trim, glowing shock gauntlet."""
    m = Model()
    plate, plate_dark, trim = _hex("#5a5f6b"), _hex("#3a3f4a"), _hex("#ff7a1a")
    skin, dark = _hex("#c58c64"), _hex("#1d1f24")
    steel = _hex("#7a808e")
    glow = _hex("#4fe3ff")
    m.add("box", _hex("#1b1d22"), (-0.15, 0.07, 0.02), (0.26, 0.14, 0.30), name="boot_l")
    m.add("box", _hex("#1b1d22"), (0.15, 0.07, 0.02), (0.26, 0.14, 0.30), name="boot_r")
    m.add("box", plate_dark, (-0.15, 0.42, 0), (0.24, 0.80, 0.26), name="leg_l")
    m.add("box", plate_dark, (0.15, 0.42, 0), (0.24, 0.80, 0.26), name="leg_r")
    m.add("box", plate_dark, (0, 0.92, 0), (0.50, 0.20, 0.30), name="hips")
    m.add("box", plate, (0, 1.33, 0), (0.62, 0.60, 0.36), name="torso")
    m.add("box", steel, (0, 1.38, 0.20), (0.40, 0.34, 0.06), name="chest_plate")
    m.add("box", trim, (0, 1.07, 0), (0.64, 0.05, 0.38), emissive=(0.25, 0.1, 0.0), name="waist_trim")
    m.add("sphere", steel, (-0.38, 1.56, 0), (0.17, 0.14, 0.17), name="pauldron_l")
    m.add("sphere", steel, (0.38, 1.56, 0), (0.17, 0.14, 0.17), name="pauldron_r")
    m.add("cylinder", skin, (0, 1.66, 0), (0.10, 0.12, 0.10), name="neck")
    m.add("sphere", skin, (0, 1.80, 0), (0.17, 0.18, 0.17), name="head")
    m.add("sphere", dark, (0, 1.90, -0.01), (0.175, 0.07, 0.18), name="scalp")
    m.add("box", dark, (0, 1.85, 0.155), (0.24, 0.05, 0.05), rx=-0.2, name="brow")
    m.add("sphere", dark, (-0.07, 1.77, 0.158), (0.03, 0.028, 0.012), emissive=(1.0, 0.54, 0.16), name="eye_l")
    m.add("sphere", dark, (0.07, 1.77, 0.158), (0.03, 0.028, 0.012), emissive=(1.0, 0.54, 0.16), name="eye_r")
    m.add("box", plate, (-0.42, 1.20, 0), (0.22, 0.46, 0.22), name="arm_l")
    m.add("box", plate_dark, (-0.44, 0.84, 0), (0.20, 0.40, 0.20), name="forearm_l")
    m.add("sphere", skin, (-0.45, 0.61, 0), (0.10, 0.10, 0.10), name="hand_l")
    m.add("box", plate, (0.42, 1.20, 0), (0.22, 0.46, 0.22), name="arm_r")
    m.add("box", plate_dark, (0.44, 0.84, 0), (0.20, 0.40, 0.20), name="forearm_r")
    # Shock gauntlet on the right hand: a heavy shell with a glowing core.
    m.add("box", _hex("#2a2f3a"), (0.46, 0.64, 0.02), (0.30, 0.36, 0.30), name="gauntlet")
    m.add("sphere", glow, (0.46, 0.64, 0.20), (0.09, 0.09, 0.05), emissive=glow, name="gauntlet_core")
    m.add("box", glow, (0.46, 0.46, 0.0), (0.05, 0.12, 0.05), emissive=glow, name="gauntlet_spike")
    return m


# ---------- preview (checks the geometry visually, no Blender needed) ------------------------------

def preview(model, path, size=(540, 960)):
    W, H = size
    img = Image.new("RGB", (W, H), (24, 26, 36))
    draw = ImageDraw.Draw(img)
    ppm = H * 0.84 / 1.9
    light = np.array([-0.4, 0.6, 0.7]) / np.linalg.norm([-0.4, 0.6, 0.7])
    tris = []
    for part in model.parts:
        base = np.array(part["color"]) * 255
        glow = np.array(part["emissive"]) * 255
        for tri, nrm in zip(part["P"], part["N"]):
            fn = nrm.mean(axis=0)
            fn /= np.linalg.norm(fn) + 1e-9
            shade = max(0.0, float(fn @ light)) * 0.75 + 0.35
            col = np.clip(base * shade + glow, 0, 255).astype(int)
            pts = [(W / 2 + x * ppm, H * 0.92 - y * ppm) for x, y, _ in tri]
            tris.append((float(tri[:, 2].mean()), pts, tuple(col)))
    tris.sort(key=lambda t: t[0])  # back to front (front faces point to +z)
    for _, pts, col in tris:
        draw.polygon(pts, fill=col)
    draw.line([(0, H * 0.92), (W, H * 0.92)], fill=(60, 60, 80), width=2)
    img.save(path)


# ---------- background -----------------------------------------------------------------------------

def _lerp_stops(yy, stops, colors):
    return np.stack([np.interp(yy, stops, colors[:, c]) for c in range(3)], axis=1)


def build_background(path, W=1080, H=1920, seed=7):
    rng = random.Random(seed)
    nrng = np.random.default_rng(seed)
    yy = np.linspace(0, 1, H)
    stops = [0.0, 0.32, 0.56, 1.0]
    cols = np.array([[11, 13, 36], [44, 24, 74], [236, 150, 70], [236, 150, 70]], dtype=np.float32)
    sky_rows = _lerp_stops(yy, stops, cols)
    sky = np.broadcast_to(sky_rows[:, None, :], (H, W, 3)).copy()

    # Storm clouds: layered noise, stronger in the upper sky.
    noise = np.zeros((H, W), dtype=np.float32)
    for scale, weight in ((8, 0.5), (24, 0.3), (64, 0.2)):
        small = nrng.random((H // scale + 2, W // scale + 2)).astype(np.float32)
        big = Image.fromarray(small, mode="F").resize((W, H), Image.BICUBIC)
        noise += weight * np.asarray(big, dtype=np.float32)
    weight_top = np.clip(1.0 - yy / 0.6, 0, 1)[:, None]
    sky += ((noise - 0.5) * 70 * weight_top)[..., None]
    base = Image.fromarray(np.clip(sky, 0, 255).astype(np.uint8))

    glow = Image.new("RGB", (W, H), (0, 0, 0))
    gd = ImageDraw.Draw(glow)
    draw = ImageDraw.Draw(base)

    # City skyline behind the overpass, with lit windows and neon signs.
    x = -20
    while x < W + 20:
        bw = rng.randint(44, 120)
        top = int(H * rng.uniform(0.36, 0.52))
        draw.rectangle([x, top, x + bw, int(H * 0.72)], fill=(18, 14, 34))
        for wy in range(top + 14, int(H * 0.64), 26):
            for wx in range(x + 8, x + bw - 10, 18):
                if rng.random() < 0.28:
                    c = rng.choice([(255, 200, 110), (90, 240, 255), (255, 80, 170)])
                    draw.rectangle([wx, wy, wx + 7, wy + 10], fill=c)
        x += bw + rng.randint(4, 16)
    neon = [((120, 0.44), (90, 240, 255)), ((760, 0.40), (255, 62, 165)), ((440, 0.48), (255, 170, 60)),
            ((930, 0.50), (120, 255, 200))]
    for (nx, ny), c in neon:
        gd.rectangle([nx, int(H * ny), nx + 150, int(H * ny) + 34], fill=c)
        draw.rectangle([nx, int(H * ny), nx + 150, int(H * ny) + 34], fill=c)

    # Overpass deck and railings across the middle.
    deck_top, deck_bot = int(H * 0.64), int(H * 0.675)
    draw.rectangle([0, deck_top, W, deck_bot], fill=(28, 28, 40))
    draw.line([(0, deck_top), (W, deck_top)], fill=(90, 90, 116), width=3)
    for px in range(0, W, 46):
        draw.line([(px, deck_top - 46), (px, deck_top)], fill=(60, 62, 80), width=2)
    draw.line([(0, deck_top - 46), (W, deck_top - 46)], fill=(60, 62, 80), width=3)
    for px in range(0, W, 180):
        draw.rectangle([px, deck_bot, px + 14, int(H * 0.95)], fill=(20, 20, 30))

    # Midnight express: a long train passing beneath the overpass.
    t_top, t_bot = int(H * 0.72), int(H * 0.80)
    draw.rounded_rectangle([-60, t_top, W + 60, t_bot], radius=26, fill=(34, 40, 64))
    draw.rectangle([-60, t_top + 4, W + 60, t_top + 9], fill=(70, 80, 120))
    for wx in range(-20, W + 40, 78):
        draw.rounded_rectangle([wx, t_top + 16, wx + 54, t_top + 42], radius=6, fill=(255, 196, 96))
        gd.rounded_rectangle([wx, t_top + 16, wx + 54, t_top + 42], radius=6, fill=(255, 176, 70))
    gd.rectangle([0, t_top + 40, W, t_top + 56], fill=(255, 150, 60))

    # Wet street with reflected neon.
    draw.rectangle([0, t_bot, W, H], fill=(9, 9, 18))
    refl = glow.transpose(Image.FLIP_TOP_BOTTOM).filter(ImageFilter.GaussianBlur(12))
    base = ImageChops.add(base, refl.point(lambda v: int(v * 0.35)))

    # Lightning bolt in the clouds, with a soft blue glow.
    bolt = [(830, 60), (790, 230), (840, 260), (770, 470), (820, 480), (720, 700)]
    bl = Image.new("RGB", (W, H), (0, 0, 0))
    ImageDraw.Draw(bl).line(bolt, fill=(160, 200, 255), width=5, joint="curve")
    base = ImageChops.add(base, bl.filter(ImageFilter.GaussianBlur(10)).point(lambda v: int(v * 0.9)))
    ImageDraw.Draw(base).line(bolt, fill=(230, 240, 255), width=3, joint="curve")

    # Neon glow, added over everything.
    base = ImageChops.add(base, glow.filter(ImageFilter.GaussianBlur(18)).point(lambda v: int(v * 0.9)))
    base = ImageChops.add(base, glow.point(lambda v: int(v * 0.6)))

    # Rain.
    rain = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    rd = ImageDraw.Draw(rain)
    for _ in range(950):
        x0, y0 = rng.uniform(0, W), rng.uniform(0, H)
        ln = rng.uniform(40, 90)
        a = rng.randint(60, 150)
        rd.line([(x0, y0), (x0 - 0.18 * ln, y0 + ln)], fill=(170, 190, 235, a), width=1)
    base = Image.alpha_composite(base.convert("RGBA"), rain).convert("RGB")

    # Vignette: darker corners.
    xx = np.linspace(-1, 1, W)[None, :]
    yv = np.linspace(-1, 1, H)[:, None]
    vig = np.clip(1.0 - 0.35 * (xx ** 2 + yv ** 2), 0.55, 1.0)
    arr = np.asarray(base, dtype=np.float32) * vig[..., None]
    Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8)).save(path, optimize=True)


# ---------- manifest and main ----------------------------------------------------------------------

MANIFEST = {
    "characters": [
        {
            "path": "builtin/character/ren_kurosawa.glb",
            "name": "Ren Kurosawa",
            "role": "Agile katana duelist",
            "personality": "Calm, precise and quietly confident. Speaks in short tactical lines and never wastes a move.",
            "look": "Slim build, dark navy hair, navy jacket with a white scarf, cyan-glowing eyes, katana in the right hand.",
            "voice": "en-US-GuyNeural",
            "voice_notes": "Crisp and mid-low. A quick, clipped delivery suits short lines.",
            "emote": "",
            "scale": 1.0,
            "movement_notes": "Light, quick dash gait. Snaps into a guard and adjusts the scarf between exchanges.",
            "palette": ["#1d2a44", "#f2f2f2", "#2b3a8c", "#7ff3ff"],
        },
        {
            "path": "builtin/character/gorgon_vance.glb",
            "name": "Gorgon Vance",
            "role": "Heavy shock-gauntlet brawler",
            "personality": "Loud, boastful and heavy-handed. Talks in punchy fragments and enjoys the noise of a fight.",
            "look": "Broad, armoured torso in gunmetal with orange trim, shaved head, glowing cyan shock gauntlet on the right hand.",
            "voice": "en-GB-RyanNeural",
            "voice_notes": "Deep and rough. Loud, drawn-out words, with short bursts between them.",
            "emote": "",
            "scale": 1.0,
            "movement_notes": "Heavy, wide stomp. Slams the gauntlet and cracks the neck between blows.",
            "palette": ["#5a5f6b", "#3a3f4a", "#ff7a1a", "#4fe3ff"],
        },
        {
            "path": "builtin/character/sculpted_pink.glb",
            "name": "Pinky",
            "role": "Sculpted pink fighter",
            "personality": "Bouncy and stubborn. Says little, and moves like it is always ready to fight.",
            "look": "Smooth, glossy pink figure: big round head, rounded torso, tapered limbs with round hands and feet.",
            "voice": "en-US-AndrewNeural",
            "voice_notes": "Steady and upbeat, with short bursts.",
            "emote": "guard",
            "emotes": ["idle", "walk", "run", "cheer", "dab", "leap", "sit", "lie", "punch", "guard"],
            "scale": 1.0,
            "movement_notes": "Fight stance with fists up; jabs with the right fist.",
            "palette": ["#fa82d2"],
        },
        {
            "path": "builtin/character/sculpted_blue.glb",
            "name": "Bluey",
            "role": "Sculpted blue rival",
            "personality": "Cool and taunting. Lets the other one make the first move.",
            "look": "The same sculpted figure in glossy blue, with the same proportions.",
            "voice": "en-US-JennyNeural",
            "voice_notes": "Calm and a little sharp.",
            "emote": "idle",
            "emotes": ["idle", "walk", "run", "cheer", "dab", "leap", "sit", "lie", "punch", "guard"],
            "scale": 1.0,
            "movement_notes": "Relaxed stance that tenses before each move.",
            "palette": ["#5ba8ff"],
        },
    ],
    "backgrounds": [
        {
            "path": "builtin/background/rainblade_overpass.png",
            "name": "Rainblade Overpass",
            "mood": "Storm, neon and night",
            "weather": "rain",
            "time": "Midnight",
            "description": "A rain-soaked neon city behind an overpass. A long midnight train passes beneath, and "
                           "lightning cuts through a deep indigo sky with an amber glow at the horizon.",
            "palette": ["#0b0d24", "#2c184a", "#f09646", "#5ff0ff", "#ff3ea5"],
            "size": [1080, 1920],
        },
    ],
}


def main():
    os.makedirs(os.path.join(OUT, "character"), exist_ok=True)
    os.makedirs(os.path.join(OUT, "background"), exist_ok=True)
    ren, gorgon = build_ren(), build_gorgon()
    write_glb(os.path.join(OUT, "character", "ren_kurosawa.glb"), ren, "Ren Kurosawa")
    write_glb(os.path.join(OUT, "character", "gorgon_vance.glb"), gorgon, "Gorgon Vance")
    build_background(os.path.join(OUT, "background", "rainblade_overpass.png"))
    with open(os.path.join(OUT, "manifest.json"), "w", encoding="utf-8") as f:
        json.dump(MANIFEST, f, indent=2, ensure_ascii=False)
        f.write("\n")
    print("Built", OUT)


if __name__ == "__main__":
    main()
