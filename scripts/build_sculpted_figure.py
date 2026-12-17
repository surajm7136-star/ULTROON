"""Builds the sculpted figure: a smooth, rounded human figure in the style of the Stick Man reference pack.

It is a single skinned mesh (round head, rounded torso, tapered limbs with round hands and feet) on a
17-bone rig, with one glTF animation per emote:
  idle, walk, run, cheer, dab, leap, sit, lie, punch, guard.

Run from the repo root:  python3 scripts/build_sculpted_figure.py
Output: public/studio-assets/character/sculpted_pink.glb and sculpted_blue.glb
Each animation is named after its emote, so the Studio's emote lookup finds it.
"""
import json
import math
import os
import struct

import numpy as np
from PIL import Image, ImageDraw

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.normpath(os.path.join(HERE, "..", "public", "studio-assets", "character"))
FPS = 24

# ---------- rig -----------------------------------------------------------------------------------
# name: (parent, rest position, tail position used for skin weights). Metres, standing, facing +z.
JOINTS = [
    ("root", None, (0, 0.74, 0), (0, 0.90, 0)),
    ("spine", "root", (0, 0.90, 0), (0, 1.12, 0)),
    ("chest", "spine", (0, 1.12, 0), (0, 1.36, 0)),
    ("neck", "chest", (0, 1.36, 0), (0, 1.50, 0)),
    ("head", "neck", (0, 1.50, 0), (0, 1.80, 0)),
    ("ua_l", "chest", (-0.27, 1.28, 0), (-0.30, 0.95, 0)),
    ("fa_l", "ua_l", (-0.30, 0.95, 0), (-0.31, 0.63, 0)),
    ("ha_l", "fa_l", (-0.31, 0.63, 0), (-0.31, 0.55, 0)),
    ("ua_r", "chest", (0.27, 1.28, 0), (0.30, 0.95, 0)),
    ("fa_r", "ua_r", (0.30, 0.95, 0), (0.31, 0.63, 0)),
    ("ha_r", "fa_r", (0.31, 0.63, 0), (0.31, 0.55, 0)),
    ("th_l", "root", (-0.12, 0.70, 0), (-0.12, 0.36, 0)),
    ("sh_l", "th_l", (-0.12, 0.36, 0), (-0.12, 0.10, 0)),
    ("ft_l", "sh_l", (-0.12, 0.10, 0), (-0.12, 0.08, 0.10)),
    ("th_r", "root", (0.12, 0.70, 0), (0.12, 0.36, 0)),
    ("sh_r", "th_r", (0.12, 0.36, 0), (0.12, 0.10, 0)),
    ("ft_r", "sh_r", (0.12, 0.10, 0), (0.12, 0.08, 0.10)),
]
JIDX = {j[0]: i for i, j in enumerate(JOINTS)}
PARENT = [JIDX[j[1]] if j[1] else -1 for j in JOINTS]
REST = np.array([j[2] for j in JOINTS], dtype=np.float64)
TAIL = np.array([j[3] for j in JOINTS], dtype=np.float64)


# ---------- geometry: smooth capsules and spheres --------------------------------------------------

def _capsule(p0, r0, p1, r1, segs=18, caps=8):
    """Tapered capsule from p0 (radius r0) to p1 (radius r1), with round ends. Returns (P, N) triangles."""
    p0, p1 = np.asarray(p0, float), np.asarray(p1, float)
    d = p1 - p0
    L = float(np.linalg.norm(d))
    ax = d / L if L > 1e-9 else np.array([0.0, 1.0, 0.0])
    u = np.cross(ax, [1.0, 0.0, 0.0])
    if np.linalg.norm(u) < 1e-6:
        u = np.cross(ax, [0.0, 0.0, 1.0])
    u /= np.linalg.norm(u)
    v = np.cross(ax, u)
    prof = []  # (axial distance, radius, centre or None)
    for a in np.linspace(-math.pi / 2, 0, caps):
        prof.append((r0 * math.sin(a), r0 * math.cos(a), "p0"))
    for s in (0.0, 1.0):
        prof.append((s * L, r0 + (r1 - r0) * s, None))
    for a in np.linspace(0, math.pi / 2, caps):
        prof.append((L + r1 * math.sin(a), r1 * math.cos(a), "p1"))
    rings_pos, rings_nrm = [], []
    for axial, rad, cen in prof:
        pos_r, nrm_r = [], []
        for j in range(segs):
            th = 2 * math.pi * j / segs
            ring = math.cos(th) * u + math.sin(th) * v
            pos = p0 + ax * axial + ring * rad
            if cen == "p0":
                n = (pos - p0) / max(r0, 1e-9)
            elif cen == "p1":
                n = (pos - p1) / max(r1, 1e-9)
            else:
                n = ring
            pos_r.append(pos)
            nrm_r.append(n / (np.linalg.norm(n) + 1e-12))
        rings_pos.append(pos_r)
        rings_nrm.append(nrm_r)
    P, N = [], []
    for i in range(len(prof) - 1):
        for j in range(segs):
            j2 = (j + 1) % segs
            a, b = (rings_pos[i][j], rings_nrm[i][j]), (rings_pos[i][j2], rings_nrm[i][j2])
            c, dd = (rings_pos[i + 1][j2], rings_nrm[i + 1][j2]), (rings_pos[i + 1][j], rings_nrm[i + 1][j])
            for tri in ((a, b, c), (a, c, dd)):
                P.append([t[0] for t in tri])
                N.append([t[1] for t in tri])
    return np.array(P), np.array(N)


def _sphere(c, r):
    return _capsule(c, r, c, r, segs=18, caps=8)


def _fix_winding(P, N):
    fn = np.cross(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0])
    flip = (fn * N.sum(axis=1)).sum(axis=1) < 0
    P[flip] = P[flip][:, [0, 2, 1]]
    N[flip] = N[flip][:, [0, 2, 1]]
    return P, N


def body_parts():
    """Every smooth part of the figure in rest pose, each following one bone (rigid per part, so limbs
    never stretch the torso). Returns (P, N, bone index per vertex)."""
    parts = [
        (_sphere((0, 1.59, 0), 0.20), "head"),
        (_capsule((0, 1.34, 0), 0.10, (0, 1.46, 0), 0.10), "neck"),
        (_capsule((0, 1.18, 0), 0.26, (0, 0.86, 0), 0.21), "chest"),
        (_capsule((0, 0.84, 0), 0.21, (0, 0.70, 0), 0.20), "root"),
    ]
    for sgn, side in ((-1, "l"), (1, "r")):
        parts += [
            (_sphere((0.25 * sgn, 1.26, 0), 0.13), "chest"),
            (_capsule((0.27 * sgn, 1.28, 0), 0.10, (0.30 * sgn, 0.95, 0), 0.085), "ua_" + side),
            (_capsule((0.30 * sgn, 0.95, 0), 0.085, (0.31 * sgn, 0.63, 0), 0.075), "fa_" + side),
            (_sphere((0.31 * sgn, 0.57, 0), 0.085), "ha_" + side),
            (_capsule((0.12 * sgn, 0.70, 0), 0.12, (0.12 * sgn, 0.37, 0), 0.09), "th_" + side),
            (_capsule((0.12 * sgn, 0.37, 0), 0.09, (0.12 * sgn, 0.12, 0), 0.07), "sh_" + side),
            (_sphere((0.12 * sgn, 0.085, 0.03), 0.085), "ft_" + side),
        ]
    P, N, B = [], [], []
    for (pp, nn), bone in parts:
        pp, nn = _fix_winding(pp.copy(), nn.copy())
        P.append(pp)
        N.append(nn)
        B.append(np.full(len(pp) * 3, JIDX[bone], dtype=np.uint16))
    return np.concatenate(P), np.concatenate(N), np.concatenate(B)


def skin_weights(verts):
    """Each vertex follows its two nearest bones, blended by distance, so joints bend smoothly."""
    V = verts.reshape(-1, 3)
    d = np.zeros((len(V), len(JOINTS)))
    for j, (a, b) in enumerate(zip(REST, TAIL)):
        ab = b - a
        t = np.clip(((V - a) @ ab) / max(float(ab @ ab), 1e-9), 0, 1)
        closest = a + t[:, None] * ab
        d[:, j] = np.linalg.norm(V - closest, axis=1)
    order = np.argsort(d, axis=1)[:, :2]
    rows = np.arange(len(V))[:, None]
    dn = d[rows, order]
    w = 1.0 / (dn + 0.02) ** 3
    w /= w.sum(axis=1, keepdims=True)
    joints = np.zeros((len(V), 4), dtype=np.uint16)
    weights = np.zeros((len(V), 4), dtype=np.float32)
    joints[:, :2] = order
    weights[:, :2] = w
    return joints, weights


# ---------- poses and animation --------------------------------------------------------------------

def _pose(**kw):
    """Joint rotations in degrees as (x, y, z), plus root_t for the root's offset in metres."""
    out = {}
    for k, v in kw.items():
        out[k] = v
    return out


def arms(lf=0, la=0, le=0, rf=0, ra=0, re=0, l_el=0, r_el=0):
    """Arms: flex is swing forward, abd is raise outward, el is elbow bend (positive = forearm forward)."""
    return {
        "ua_l": (-lf, 0, -la), "fa_l": (-le, 0, 0),
        "ua_r": (-rf, 0, ra), "fa_r": (-re, 0, 0),
    }


def legs(lt=0, lk=0, rt=0, rk=0):
    """Legs: thigh swing forward, knee bend (positive bends the shin backwards)."""
    return {"th_l": (-lt, 0, 0), "sh_l": (lk, 0, 0), "th_r": (-rt, 0, 0), "sh_r": (rk, 0, 0)}


def merge(*ds):
    out = {}
    for d in ds:
        out.update(d)
    return out


def emote_definitions():
    """Each emote: (loop, [(time seconds, pose dict)]). A pose dict maps joint -> (x, y, z) degrees,
    and may include 'root_t' (x, y, z metres) for the body's up and down movement."""
    E = {}
    # Standing, arms slightly out, a slow breath and a small head nod.
    E["idle"] = (True, [
        (0.0, merge(arms(ra=12, la=12), {"chest": (0, 0, 0), "head": (0, 0, 0)})),
        (1.5, merge(arms(ra=14, la=14), {"chest": (2, 0, 0), "head": (-2, 0, 0)})),
        (3.0, merge(arms(ra=12, la=12), {"chest": (0, 0, 0), "head": (0, 0, 0)})),
    ])
    # Walk cycle: legs and opposite arms swing; one full stride every 1.0 s.
    def walk_pose(phase):
        s = math.sin(phase)
        return merge(legs(lt=25 * s, rt=-25 * s, lk=max(0, -s) * 15, rk=max(0, s) * 15),
                     arms(lf=-18 * s, rf=18 * s, le=12, re=12),
                     {"root_t": (0, 0.02 * abs(math.cos(phase)), 0)})
    E["walk"] = (True, [(i * 0.25, walk_pose(i * math.pi / 2)) for i in range(4)])
    # Run: faster, bent arms, deeper stride and a bounce on each step.
    def run_pose(phase):
        s = math.sin(phase)
        return merge(legs(lt=45 * s, rt=-45 * s, lk=max(0, -s) * 95, rk=max(0, s) * 95),
                     arms(lf=-50 * s, rf=50 * s, le=95, re=95),
                     {"chest": (12, 0, 0), "root_t": (0, 0.04 * abs(math.cos(phase)), 0)})
    E["run"] = (True, [(i * 0.15, run_pose(i * math.pi / 2)) for i in range(4)])
    # Cheer: both arms up, a bounce, leaning back a little.
    up = merge(arms(la=165, ra=165), {"chest": (-6, 0, 0), "head": (-8, 0, 0)})
    E["cheer"] = (True, [
        (0.0, merge(up, {"root_t": (0, 0, 0)})),
        (0.2, merge(up, {"root_t": (0, 0.035, 0)})),
        (0.4, merge(up, {"root_t": (0, 0, 0)})),
    ])
    # Dab: one arm up and out, the other tucked across the face, head tilted toward the raised arm.
    dab_a = merge(arms(lf=70, le=125, ra=125), {"head": (0, 0, -18), "chest": (0, 0, -6)})
    dab_b = merge(arms(lf=72, le=130, ra=130), {"head": (0, 0, -20), "chest": (0, 0, -6)})
    E["dab"] = (True, [(0.0, dab_a), (0.5, dab_b), (1.0, dab_a)])
    # Leap: crouch, spring up with one knee drawn high, land.
    air = merge(legs(lt=-25, lk=10, rt=70, rk=100), arms(la=45, ra=45, lf=-30, rf=-30),
                {"chest": (8, 0, 0)})
    E["leap"] = (False, [
        (0.0, merge(legs(lt=20, lk=40, rt=20, rk=40), {"root_t": (0, -0.12, 0)})),
        (0.35, merge(air, {"root_t": (0, 0.30, 0)})),
        (0.75, merge(legs(lt=10, lk=25, rt=10, rk=25), {"root_t": (0, -0.10, 0)})),
        (1.1, merge(arms(), {"root_t": (0, 0, 0)})),
    ])
    # Sit: lowered, legs forward and knees up, arms resting on the knees.
    seat = merge(legs(lt=75, lk=75, rt=75, rk=75), arms(lf=35, rf=35, le=30, re=30),
                 {"root_t": (0, -0.30, 0.02)})
    E["sit"] = (False, [(0.0, merge(arms(ra=12, la=12), {})), (0.8, seat), (2.4, seat)])
    # Lie: on the back, arms out, legs straight.
    lie = merge(arms(la=70, ra=70), {"root": (-90, 0, 0), "root_t": (0, 0.20, 0)})
    E["lie"] = (False, [(0.0, merge(arms(ra=12, la=12), {})), (0.9, lie), (2.4, lie)])
    # Punch: guard, jab with the right fist, return to guard.
    guard = merge(legs(lt=15, rt=-15), arms(lf=60, rf=60, le=120, re=120), {"chest": (4, 0, 0)})
    jab = merge(legs(lt=15, rt=-15), arms(lf=60, rf=95, le=120, re=8), {"chest": (12, 0, 0)})
    E["punch"] = (True, [(0.0, guard), (0.25, jab), (0.6, guard), (1.0, guard)])
    # Guard: fighting stance, fists up, weight on the back foot.
    E["guard"] = (True, [
        (0.0, merge(legs(lt=15, rt=-15), arms(lf=55, rf=55, le=115, re=115), {"chest": (4, 0, 0)})),
        (0.8, merge(legs(lt=15, rt=-15), arms(lf=58, rf=58, le=118, re=118), {"chest": (6, 0, 0)})),
        (1.6, merge(legs(lt=15, rt=-15), arms(lf=55, rf=55, le=115, re=115), {"chest": (4, 0, 0)})),
    ])
    return E


def _euler_to_quat(x, y, z):
    """glTF quaternion (x, y, z, w) for rotations about x, then y, then z: q = qx * qy * qz."""
    def q_axis(angle, axis):
        s = math.sin(angle / 2)
        q = [0.0, 0.0, 0.0, math.cos(angle / 2)]
        q[axis] = s
        return q

    def mul(a, b):
        ax, ay, az, aw = a
        bx, by, bz, bw = b
        return [aw * bx + ax * bw + ay * bz - az * by,
                aw * by - ax * bz + ay * bw + az * bx,
                aw * bz + ax * by - ay * bx + az * bw,
                aw * bw - ax * bx - ay * by - az * bz]

    qx = q_axis(math.radians(x), 0)
    qy = q_axis(math.radians(y), 1)
    qz = q_axis(math.radians(z), 2)
    return mul(mul(qx, qy), qz)


def _rot_matrix(x, y, z):
    x, y, z = math.radians(x), math.radians(y), math.radians(z)
    cx, sx, cy, sy, cz, sz = math.cos(x), math.sin(x), math.cos(y), math.sin(y), math.cos(z), math.sin(z)
    Rx = np.array([[1, 0, 0], [0, cx, -sx], [0, sx, cx]])
    Ry = np.array([[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]])
    Rz = np.array([[cz, -sz, 0], [sz, cz, 0], [0, 0, 1]])
    return Rx @ Ry @ Rz


def sample_pose(pose_dict):
    """Per-joint local rotation (x, y, z) and the root's offset for one moment of an emote."""
    rot = {}
    for j in JOINTS:
        rot[j[0]] = pose_dict.get(j[0], (0, 0, 0))
    if "root" in pose_dict:
        rot["root"] = pose_dict["root"]
    root_t = np.array(pose_dict.get("root_t", (0, 0, 0)), dtype=np.float64)
    return rot, root_t


def interp_pose(keys, t):
    """Linear blend of joint angles between the two keys around time t."""
    times = [k[0] for k in keys]
    if t <= times[0]:
        return keys[0][1]
    if t >= times[-1]:
        return keys[-1][1]
    for i in range(len(keys) - 1):
        t0, p0 = keys[i]
        t1, p1 = keys[i + 1]
        if t0 <= t <= t1:
            a = (t - t0) / max(t1 - t0, 1e-9)
            out = {}
            for name in set(p0) | set(p1):
                v0 = np.array(p0.get(name, (0, 0, 0)), float)
                v1 = np.array(p1.get(name, (0, 0, 0)), float)
                out[name] = tuple(v0 + (v1 - v0) * a)
            return out
    return keys[-1][1]


def emote_frames(name):
    """Sample an emote at FPS. Looping clips end on a key equal to their first key, so they wrap cleanly,
    and their last frame is left out. Other clips include their final key and hold it."""
    loop, keys = emote_definitions()[name]
    duration = keys[-1][0]
    if loop:
        times = np.arange(int(round(duration * FPS))) / FPS
    else:
        times = np.arange(int(round(duration * FPS)) + 1) / FPS
    poses = [interp_pose(keys, float(t)) for t in times]
    return times, poses


def world_transforms(pose, root_t):
    """World transform (4x4) per joint, from the rest pose and this frame's joint rotations."""
    W = [None] * len(JOINTS)
    for i, (name, parent, rest, _) in enumerate(JOINTS):
        r = pose.get(name, (0, 0, 0))
        R = np.eye(4)
        R[:3, :3] = _rot_matrix(*r)
        if parent is None:
            T = np.eye(4)
            T[:3, 3] = np.array(rest) + root_t
            W[i] = T @ R
        else:
            T = np.eye(4)
            T[:3, 3] = np.array(rest) - REST[PARENT[i]]
            W[i] = W[PARENT[i]] @ T @ R
    return W


def skin_vertices(verts, norms, joints, weights, pose, root_t):
    W = world_transforms(pose, root_t)
    out_v = np.zeros_like(verts)
    out_n = np.zeros_like(norms)
    for k in range(4):
        jk = joints[:, k].astype(int)
        wk = weights[:, k].astype(float)
        mats = np.stack([W[j] for j in range(len(JOINTS))])  # (J,4,4)
        inv_bind = np.stack([_translate(-REST[j]) for j in range(len(JOINTS))])
        S = mats @ inv_bind  # (J,4,4)
        M = S[jk]  # (V,4,4)
        hv = np.concatenate([verts, np.ones((len(verts), 1))], axis=1)
        pv = np.einsum("vij,vj->vi", M, hv)[:, :3]
        nv = np.einsum("vij,vj->vi", M[:, :3, :3], norms)
        out_v += pv * wk[:, None]
        out_n += nv * wk[:, None]
    out_n /= np.linalg.norm(out_n, axis=1, keepdims=True) + 1e-9
    return out_v, out_n


def _translate(t):
    M = np.eye(4)
    M[:3, 3] = t
    return M


# ---------- GLB writer (skinned, animated) ---------------------------------------------------------

def write_glb(path, name, verts, norms, joints, weights, indices, color, animations):
    buf = bytearray()
    views, accessors = [], []

    def add_view(data, target=None):
        buf.extend(b"\0" * ((-len(buf)) % 4))
        off = len(buf)
        buf.extend(data)
        bv = {"buffer": 0, "byteOffset": off, "byteLength": len(data)}
        if target:
            bv["target"] = target
        views.append(bv)
        return len(views) - 1

    def add_acc(view, comp, count, typ, mn=None, mx=None):
        a = {"bufferView": view, "componentType": comp, "count": count, "type": typ}
        if mn is not None:
            a["min"] = mn
            a["max"] = mx
        accessors.append(a)
        return len(accessors) - 1

    v = verts.astype(np.float32)
    n = norms.astype(np.float32)
    acc_pos = add_acc(add_view(v.tobytes(), 34962), 5126, len(v), "VEC3", v.min(0).tolist(), v.max(0).tolist())
    acc_nrm = add_acc(add_view(n.tobytes(), 34962), 5126, len(n), "VEC3")
    acc_jnt = add_acc(add_view(joints.astype(np.uint16).tobytes(), 34962), 5123, len(joints), "VEC4")
    acc_wgt = add_acc(add_view(weights.astype(np.float32).tobytes(), 34962), 5126, len(weights), "VEC4")
    idx = indices.astype(np.uint32)
    acc_idx = add_acc(add_view(idx.tobytes(), 34963), 5125, len(idx), "SCALAR")
    ibm = np.stack([_translate(-REST[j]).T.reshape(16) for j in range(len(JOINTS))]).astype(np.float32)
    acc_ibm = add_acc(add_view(ibm.tobytes()), 5126, len(JOINTS), "MAT4")

    nodes = [{"name": name}]
    # Joint nodes 1..J, each parented as in the rig. Translation is the offset from the parent.
    children = {i: [] for i in range(len(JOINTS))}
    for i, p in enumerate(PARENT):
        if p >= 0:
            children[p].append(i)
    for i, (jname, parent, rest, _) in enumerate(JOINTS):
        off = list(rest) if parent is None else (np.array(rest) - REST[PARENT[i]]).tolist()
        node = {"name": jname, "translation": [float(x) for x in off]}
        if children[i]:
            node["children"] = [1 + c for c in children[i]]
        nodes.append(node)
    mesh_node = len(nodes)
    nodes.append({"name": name + "_mesh", "mesh": 0, "skin": 0})
    nodes[0]["children"] = [1, mesh_node]  # the rig's root joint and the skinned mesh

    anims = []
    for aname, times, poses, root_pose_t in animations:
        samplers, channels = [], []
        t_acc = add_acc(add_view(np.asarray(times, np.float32).tobytes()), 5126, len(times), "SCALAR",
                        [float(min(times))], [float(max(times))])
        for i, (jname, parent, rest, _) in enumerate(JOINTS):
            rots = []
            for pose in poses:
                rx, ry, rz = pose.get(jname, (0, 0, 0))
                rots.append(_euler_to_quat(rx, ry, rz))
            r_acc = add_acc(add_view(np.asarray(rots, np.float32).tobytes()), 5126, len(rots), "VEC4")
            samplers.append({"input": t_acc, "output": r_acc, "interpolation": "LINEAR"})
            channels.append({"sampler": len(samplers) - 1, "target": {"node": 1 + i, "path": "rotation"}})
        if any(np.any(np.asarray(t) != 0) for t in root_pose_t):
            trans = []
            for t in root_pose_t:
                trans.append((np.array(JOINTS[0][2]) + np.asarray(t)).tolist())
            tr_acc = add_acc(add_view(np.asarray(trans, np.float32).tobytes()), 5126, len(trans), "VEC3")
            samplers.append({"input": t_acc, "output": tr_acc, "interpolation": "LINEAR"})
            channels.append({"sampler": len(samplers) - 1, "target": {"node": 1, "path": "translation"}})
        anims.append({"name": aname, "samplers": samplers, "channels": channels})

    gltf = {
        "asset": {"version": "2.0", "generator": "ultron-studio-figure"},
        "scene": 0, "scenes": [{"nodes": [0]}],
        "nodes": nodes,
        "skins": [{"joints": list(range(1, len(JOINTS) + 1)), "skeleton": 1, "inverseBindMatrices": acc_ibm}],
        "meshes": [{"name": name, "primitives": [{
            "attributes": {"POSITION": acc_pos, "NORMAL": acc_nrm, "JOINTS_0": acc_jnt, "WEIGHTS_0": acc_wgt},
            "indices": acc_idx, "material": 0}]}],
        "materials": [{"name": name + "_skin", "pbrMetallicRoughness": {
            "baseColorFactor": [*color, 1.0], "metallicFactor": 0.0, "roughnessFactor": 0.3}}],
        "animations": anims,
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


def build_character(path, name, color):
    P, N, bones = body_parts()
    verts = P.reshape(-1, 3)
    norms = N.reshape(-1, 3)
    joints = np.zeros((len(verts), 4), dtype=np.uint16)
    weights = np.zeros((len(verts), 4), dtype=np.float32)
    joints[:, 0] = bones
    weights[:, 0] = 1.0
    indices = np.arange(len(verts))
    anims = []
    for aname in EMOTE_ORDER:
        times, poses = emote_frames(aname)
        root_t = [pose.get("root_t", (0, 0, 0)) for pose in poses]
        clean = [{k: v for k, v in pose.items() if k != "root_t"} for pose in poses]
        anims.append((aname, times, clean, root_t))
    write_glb(path, name, verts, norms, joints, weights, indices, color, anims)
    return P, N, joints, weights


EMOTE_ORDER = ["idle", "walk", "run", "cheer", "dab", "leap", "sit", "lie", "punch", "guard"]
EMOTE_NOTES = {
    "idle": "Standing, arms slightly out, a slow breath and a small head nod.",
    "walk": "Walking cycle: legs and opposite arms swing, one stride every second.",
    "run": "Running: deeper stride, bent arms, bounce on each step, leaning forward.",
    "cheer": "Both arms up in a victory cheer, with a bounce.",
    "dab": "The dab: one arm up and out, the other tucked across the face, head tilted.",
    "leap": "Crouch, leap with one knee drawn high, land.",
    "sit": "Sitting with knees up and arms resting on the knees.",
    "lie": "Lying on the back, arms out, legs straight.",
    "punch": "Guard, then a right jab, then back to guard.",
    "guard": "Fighting stance: fists up, weight on the back foot.",
}


# ---------- preview ---------------------------------------------------------------------------------

def render_frame(P, N, size=(270, 480), color=(250, 130, 210), ground=None):
    """Simple shaded preview of a posed figure. ground=None means the figure is shifted to stand on y=0."""
    W, H = size
    img = Image.new("RGB", (W, H), (120, 200, 255))
    draw = ImageDraw.Draw(img)
    lowest = P[..., 1].min() if ground is None else ground
    ppm = H * 0.84 / 1.9
    light = np.array([-0.4, 0.6, 0.7])
    light /= np.linalg.norm(light)
    tris = []
    for tri, nrm in zip(P, N):
        fn = nrm.mean(axis=0)
        fn = fn / (np.linalg.norm(fn) + 1e-9)
        shade = max(0.0, float(fn @ light)) * 0.7 + 0.35
        col = tuple(int(c) for c in np.clip(np.array(color) * shade, 0, 255))
        pts = [(W / 2 + x * ppm, H * 0.94 - (y - lowest) * ppm) for x, y, _ in tri]
        tris.append((float(tri[:, 2].mean()), pts, col))
    tris.sort(key=lambda t: t[0])
    for _, pts, col in tris:
        draw.polygon(pts, fill=col)
    return img


def contact_sheet(path, P0, N0, joints, weights, emotes, frames_each=3):
    cell_w, cell_h = 200, 360
    sheet = Image.new("RGB", (cell_w * frames_each, cell_h * len(emotes)), (40, 40, 52))
    for r, e in enumerate(emotes):
        times, poses = emote_frames(e)
        picks = np.linspace(0, len(times) - 1, frames_each).astype(int)
        for c, pi in enumerate(picks):
            pose = {k: v for k, v in poses[pi].items() if k != "root_t"}
            root_t = np.asarray(poses[pi].get("root_t", (0, 0, 0)))
            V, Nn = skin_vertices(P0.reshape(-1, 3), N0.reshape(-1, 3), joints, weights, pose, root_t)
            tri_p = V.reshape(-1, 3, 3)
            tri_n = Nn.reshape(-1, 3, 3)
            panel = render_frame(tri_p, tri_n, size=(cell_w, cell_h - 20))
            ImageDraw.Draw(sheet).text((c * cell_w + 4, r * cell_h + 2), f"{e} {times[pi]:.2f}s", fill=(255, 255, 255))
            sheet.paste(panel, (c * cell_w, r * cell_h + 20))
    sheet.save(path)


def main():
    os.makedirs(OUT, exist_ok=True)
    preview_dir = os.environ.get("FIGURE_PREVIEW_DIR", "")
    pink = (0.98, 0.52, 0.82)
    blue = (0.36, 0.66, 1.0)
    P, N, joints, weights = build_character(os.path.join(OUT, "sculpted_pink.glb"), "Sculpted Pink", pink)
    build_character(os.path.join(OUT, "sculpted_blue.glb"), "Sculpted Blue", blue)
    if preview_dir:
        os.makedirs(preview_dir, exist_ok=True)
        contact_sheet(os.path.join(preview_dir, "emotes.png"), P, N, joints, weights, EMOTE_ORDER)
    print("Built sculpted figures in", OUT)


if __name__ == "__main__":
    main()
