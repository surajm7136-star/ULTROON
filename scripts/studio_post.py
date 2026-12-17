"""Frame post-processing for the Studio render. Runs after Blender has written the PNG frames.

What it does, driven by the shot list the director wrote:
  - hitstop: a shot marked "hit" freezes its first frame for three frames,
  - a monochrome impact frame on that freeze, and radial shock lines for the next few frames,
  - smear: a shot marked "smear" blends each frame with the two before it, a motion-blur look,
  - lightning: a shot marked "lightning" flashes its first two frames,
  - bloom on bright areas, and light chromatic aberration on every frame (the glow pass in Blender
    does not run on Blender 5, so this stands in for it).
"""
import os
import random

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

SHOCK_FRAMES = 6
HITSTOP_FRAMES = 3


def _load(path):
    return np.asarray(Image.open(path).convert("RGB"), dtype=np.float32) / 255.0


def _save(arr, path):
    Image.fromarray((np.clip(arr, 0.0, 1.0) * 255 + 0.5).astype(np.uint8)).save(path)


def _bloom(arr):
    h, w, _ = arr.shape
    bright = np.clip(arr - 0.7, 0.0, None)
    small = Image.fromarray((np.clip(bright, 0, 1) * 255).astype(np.uint8)).resize((max(1, w // 4), max(1, h // 4)))
    glow = small.filter(ImageFilter.GaussianBlur(4)).resize((w, h), Image.BILINEAR)
    return arr + 0.6 * np.asarray(glow, dtype=np.float32) / 255.0


def _aberration(arr, px=2):
    out = arr.copy()
    out[..., 0] = np.roll(arr[..., 0], px, axis=1)
    out[..., 2] = np.roll(arr[..., 2], -px, axis=1)
    return out


def _mono(arr):
    grey = arr @ np.array([0.2126, 0.7152, 0.0722], dtype=np.float32)
    grey = np.clip((grey - 0.5) * 1.6 + 0.5, 0.0, 1.0)
    return np.repeat(grey[..., None], 3, axis=2)


def _flash(arr, amount=0.5):
    return arr + amount * np.array([0.8, 0.9, 1.0], dtype=np.float32)


def _smear(cur, prev1, prev2):
    return 0.5 * cur + 0.3 * prev1 + 0.2 * prev2


def _shock_lines(arr, seed, strength=0.9):
    h, w, _ = arr.shape
    layer = Image.new("L", (w, h), 0)
    draw = ImageDraw.Draw(layer)
    rnd = random.Random(seed)
    cx, cy = w * 0.5, h * 0.42
    r0, r1 = min(w, h) * 0.22, min(w, h) * 0.6
    for _ in range(36):
        a = rnd.uniform(0, 2 * np.pi)
        j = rnd.uniform(0.85, 1.15)
        draw.line([(cx + r0 * np.cos(a), cy + r0 * np.sin(a)),
                   (cx + r1 * j * np.cos(a), cy + r1 * j * np.sin(a))],
                  fill=int(255 * strength), width=max(2, w // 200))
    mask = np.asarray(layer, dtype=np.float32)[..., None] / 255.0
    return arr * (1.0 - mask) + mask


def plan_sequence(shots, frames, fps):
    """Return the output sequence as (source frame, tags). Hitstop repeats a frame, so the list can run
    a few frames long; the caller trims it back to the requested length."""
    starts, acc = [], 0.0
    for s in shots:
        starts.append(round(acc * fps) + 1)  # 1-based frame where each shot begins
        acc += float(s["seconds"])
    tags = {}

    def add(frame, tag):
        if 1 <= frame <= frames:
            tags.setdefault(frame, set()).add(tag)

    for shot, st in zip(shots, starts):
        if shot.get("lightning"):
            add(st, "flash")
            add(st + 1, "flash")
        if shot.get("smear"):
            for f in range(st, st + 6):
                add(f, "smear")
        if shot.get("hit"):
            add(st, "hit")

    seq, shock_left = [], 0
    for src in range(1, frames + 1):
        t = tags.get(src, set())
        if "hit" in t:
            # Hitstop: the impact frame holds for a few frames, in monochrome, with shock lines.
            for _ in range(HITSTOP_FRAMES):
                seq.append((src, {"mono", "shock"}))
            shock_left = SHOCK_FRAMES
            continue
        out_tags = set(t)
        if shock_left > 0:
            out_tags.add("shock")
            shock_left -= 1
        seq.append((src, out_tags))
    return seq[:frames]


def postprocess(src_dir, dst_dir, frames, shots, fps):
    """Write the processed frames to dst_dir as frame_0001.png onward. Returns the number written."""
    os.makedirs(dst_dir, exist_ok=True)
    seq = plan_sequence(shots or [], frames, fps)

    def read(src):
        return _load(os.path.join(src_dir, f"frame_{src:04d}.png"))

    for i, (src, tg) in enumerate(seq, start=1):
        img = read(src)
        if "smear" in tg and i >= 3:
            img = _smear(img, read(seq[i - 2][0]), read(seq[i - 3][0]))
        img = _aberration(_bloom(img))
        if "mono" in tg:
            img = _mono(img)
        if "flash" in tg:
            img = _flash(img)
        if "shock" in tg:
            img = _shock_lines(img, seed=src)
        _save(img, os.path.join(dst_dir, f"frame_{i:04d}.png"))
    print(f"POST: {len(seq)} frames written (hitstop and effects applied)")
    return len(seq)
