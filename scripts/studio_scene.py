"""Builds the Studio scene and renders it to PNG frames. Runs inside Blender, headless:

  blender -b -P scripts/studio_scene.py -- <cast.json> <background or -> <out_dir> <frames> <fps> <style> [scale]

- cast.json lists up to three characters: [{"file": ..., "emote": ...}, ...].
- Each character is scaled to a 1.8 m person (times scale), stood on the ground, and placed side by side.
- If an emote is given and the character has an action with that name, that action plays.
  Otherwise an animated skeleton plays its own animation. A character with no animation sways and bobs.
- The background is an image (shown as a backdrop) or a .glb/.gltf scene.
- The camera moves in the chosen style ("orbit" or "push"), and the scene gets glow and sparkles.
"""
import json, math, os, random, sys

import bpy
from mathutils import Vector

argv = sys.argv[sys.argv.index("--") + 1:]
cast_path, background, out_dir = argv[0], argv[1], argv[2]
frames, fps, style = int(argv[3]), int(argv[4]), argv[5]
# Optional 7th argument: the user's size multiplier (1.0 = 1.8 m person).
user_scale = float(argv[6]) if len(argv) > 6 else 1.0
# Optional 8th argument: a JSON file with the director's shot list ("-" when there is none).
shots = []
if len(argv) > 7 and argv[7] != "-" and os.path.exists(argv[7]):
    with open(argv[7], encoding="utf-8") as f:
        shots = json.load(f) or []
W, H = 540, 960
random.seed(7)

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.resolution_x, scene.render.resolution_y = W, H
scene.render.fps = fps
scene.frame_start, scene.frame_end = 1, frames
scene.render.engine = "CYCLES"
scene.cycles.device = "CPU"
scene.cycles.samples = 16
scene.cycles.use_denoising = True
scene.render.image_settings.file_format = "PNG"
scene.render.filepath = os.path.join(out_dir, "frame_")

world = bpy.data.worlds.new("World")
world.use_nodes = True
world.node_tree.nodes["Background"].inputs[0].default_value = (0.02, 0.025, 0.05, 1)
scene.world = world


def import_model(path):
    before = set(bpy.data.objects)
    ext = os.path.splitext(path)[1].lower()
    if ext in (".glb", ".gltf"):
        bpy.ops.import_scene.gltf(filepath=path)
    elif ext == ".fbx":
        bpy.ops.import_scene.fbx(filepath=path)
    elif ext == ".obj":
        bpy.ops.wm.obj_import(filepath=path)
    else:
        raise SystemExit(f"Unsupported model type: {ext}")
    return [o for o in bpy.data.objects if o not in before]


def bounds(objs):
    pts = []
    for o in objs:
        if o.type == "MESH":
            pts += [o.matrix_world @ Vector(c) for c in o.bound_box]
    if not pts:
        return Vector((-0.5, -0.5, 0)), Vector((0.5, 0.5, 1))
    lo = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
    hi = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
    return lo, hi


# ---- anime look helpers
ANIME = os.environ.get("STUDIO_ANIME", "1") == "1"
# The inked outline is off by default: its dark copy can cover the whole character on a dark background.
OUTLINE = os.environ.get("STUDIO_OUTLINE", "0") == "1"
OUTLINE_RGBA = (0.12, 0.08, 0.14, 1)


def toon_material(mat):
    """Swap a Principled surface for a stepped toon shader, keeping its base colour or texture."""
    if not mat or not mat.use_nodes:
        return
    nt = mat.node_tree
    pb = next((nd for nd in nt.nodes if nd.type == "BSDF_PRINCIPLED"), None)
    out = next((nd for nd in nt.nodes if nd.type == "OUTPUT_MATERIAL"), None)
    if pb is None or out is None:
        return
    toon = nt.nodes.new("ShaderNodeBsdfToon")
    toon.inputs["Size"].default_value = 0.5
    toon.inputs["Smooth"].default_value = 0.03
    base = pb.inputs["Base Color"]
    if base.is_linked:
        nt.links.new(base.links[0].from_socket, toon.inputs["Color"])
    else:
        toon.inputs["Color"].default_value = base.default_value
    nt.links.new(toon.outputs["BSDF"], out.inputs["Surface"])


def add_outline(o):
    """An inverted-hull outline: a flipped, slightly inflated copy in dark ink, seen only at the edges."""
    dup = o.copy()
    dup.data = o.data.copy()
    dup.data.materials.clear()
    ink = bpy.data.materials.new("Outline")
    ink.use_nodes = True
    ink.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = OUTLINE_RGBA
    dup.data.materials.append(ink)
    for c in o.users_collection:
        c.objects.link(dup)
    mod = dup.modifiers.new("Outline", "SOLIDIFY")
    mod.thickness = 0.012
    mod.offset = 1.0
    mod.use_flip_normals = True
    dup.visible_shadow = False
    return dup


# ---- characters: each scaled to 1.8 m, stood on the ground, placed side by side (up to three)
SPACING = 1.0


def find_action(name):
    want = name.strip().lower()
    acts = list(bpy.data.actions)
    for a in acts:
        if a.name.lower() == want:
            return a
    for a in acts:
        if want in a.name.lower():
            return a
    return None


with open(cast_path, encoding="utf-8") as f:
    cast = json.load(f)
n = len(cast)
for i, entry in enumerate(cast):
    objs = import_model(entry["file"])
    root = bpy.data.objects.new(f"CharacterRoot{i}", None)
    scene.collection.objects.link(root)
    for o in objs:
        if o.parent is None:
            o.parent = root
    bpy.context.view_layer.update()
    lo, hi = bounds(objs)
    height = max(hi.z - lo.z, 1e-6)
    s = 1.8 / height * user_scale
    root.scale = (s, s, s)
    bpy.context.view_layer.update()
    lo, hi = bounds(objs)
    x = (i - (n - 1) / 2) * SPACING
    root.location = Vector((x - (lo.x + hi.x) / 2, -(lo.y + hi.y) / 2, -lo.z))
    bpy.context.view_layer.update()
    # Diagnostics: where each character really is, so a render that shows no characters can be explained.
    print("PLACED", i, "bounds lo", tuple(round(v, 2) for v in lo), "hi", tuple(round(v, 2) for v in hi),
          "root", tuple(round(v, 2) for v in root.location), "scale", round(s, 3))
    for o in objs:
        print("  OBJ", o.name, o.type, "parent", o.parent.name if o.parent else None,
              "hidden", o.hide_render, "loc", tuple(round(v, 2) for v in o.matrix_world.translation))

    armature = next((o for o in objs if o.type == "ARMATURE"), None)
    has_animation = any(o.type == "ARMATURE" and o.animation_data and o.animation_data.action for o in objs)
    emote = str(entry.get("emote") or "")
    if armature and emote:
        act = find_action(emote)
        if act:
            if armature.animation_data is None:
                armature.animation_data_create()
            armature.animation_data.action = act
            has_animation = True
            print("EMOTE", i, ":", act.name)
        else:
            print("EMOTE NOT FOUND", i, ":", emote)
    print("SKELETON", i, ":", "animated" if has_animation else "no animation")

    # Anime look: stepped toon shading and an inked outline. Each step falls back to the plain look on error.
    if ANIME:
        for o in [x for x in objs if x.type == "MESH"]:
            try:
                for slot in o.material_slots:
                    toon_material(slot.material)
            except Exception as e:
                print("TOON FAILED", i, e)
            if OUTLINE:
                try:
                    add_outline(o)
                except Exception as e:
                    print("OUTLINE FAILED", i, e)

    # Plain figures (a fallback when the figures do not show): bright emissive pink, no toon shading.
    if os.environ.get("STUDIO_PLAIN_FIGURES") == "1":
        for o in [x for x in objs if x.type == "MESH"]:
            for slot in o.material_slots:
                if slot.material:
                    slot.material.use_nodes = True
                    nt = slot.material.node_tree
                    nt.nodes.clear()
                    out = nt.nodes.new("ShaderNodeOutputMaterial")
                    em = nt.nodes.new("ShaderNodeEmission")
                    em.inputs["Color"].default_value = (1.0, 0.45, 0.78, 1)
                    em.inputs["Strength"].default_value = 1.2
                    nt.links.new(em.outputs["Emission"], out.inputs["Surface"])
        print("PLAIN FIGURES", i)

    # Life for every character, rigged or not:
    #  - a glide in from the side over the first second,
    #  - a breathing pulse in scale,
    #  - blinks and mouth movement through any blink or jaw shape keys the model has,
    #  - and, without an emote, a sway, a slow turn and a hop.
    turn_dir = 1 if i % 2 == 0 else -1
    enter_x = -0.8 if i % 2 == 0 else 0.8
    # Each character's movement style (from the director's profile), with the defaults if none was given.
    prof = entry.get("profile") or {}
    # When this character speaks: [start, end] seconds from the dialogue track.
    speech = [(float(a), float(b)) for a, b in (entry.get("speech") or [])]
    blink_sec = float(prof.get("blink_sec", 4.0))
    sway_amt = float(prof.get("sway", 0.25))
    hop_amt = float(prof.get("hop", 0.10))
    turn_amt = math.radians(float(prof.get("turn_deg", 25.0)))
    print("PROFILE", i, ":", prof or "defaults")
    blink_keys, mouth_keys = [], []
    for o in objs:
        if o.type == "MESH" and o.data.shape_keys:
            for kb in o.data.shape_keys.key_blocks:
                nm = kb.name.lower()
                if "blink" in nm or nm in ("eyeclosed", "eyesclosed"):
                    blink_keys.append(kb)
                elif "jaw" in nm or ("mouth" in nm and "open" in nm):
                    mouth_keys.append(kb)
    print("SHAPE KEYS", i, ": blink", len(blink_keys), "mouth", len(mouth_keys))
    scale_val = s
    for f in range(1, frames + 1):
        # Characters animate on twos (12 fps) for the anime look; the camera and effects stay at full rate.
        fq = ((f - 1) // 2) * 2 + 1 if ANIME else f
        t = (fq - 1) / max(frames - 1, 1)
        tsec = (fq - 1) / fps
        talking = any(a <= tsec < b for a, b in speech)
        ease = 1 - (1 - min(tsec / 1.0, 1.0)) ** 3
        glide = enter_x * (1 - ease)
        hop = 0.0
        if not has_animation:
            root.rotation_euler = (0, 0, math.sin(t * 2 * math.pi + i) * sway_amt + turn_dir * turn_amt * t)
            root.keyframe_insert("rotation_euler", frame=f)
            hop = abs(math.sin(t * 6 * math.pi)) * hop_amt
        root.delta_location = (glide, 0, hop)
        root.keyframe_insert("delta_location", frame=f)
        breath = scale_val * 0.012 * math.sin(tsec / 3.5 * 2 * math.pi)
        if talking and not mouth_keys:
            # No mouth shape in this model: a quick head-bob on each syllable stands in for lip movement.
            breath += scale_val * 0.02 * abs(math.sin(tsec * 2 * math.pi * 4))
        root.delta_scale = (breath, breath, breath)
        root.keyframe_insert("delta_scale", frame=f)
        for kb in blink_keys:
            kb.value = 1.0 if (tsec % blink_sec) < 0.12 else 0.0
            kb.keyframe_insert("value", frame=f)
        for kb in mouth_keys:
            # Mouth follows the speech: open and close while the character talks, closed otherwise.
            kb.value = (0.3 + 0.7 * abs(math.sin(tsec * 2 * math.pi * 6 + i))) if talking else 0.0
            kb.keyframe_insert("value", frame=f)

# A wider group needs the camera further back, so every character stays in the 9:16 frame.
span = SPACING * max(n - 1, 0) + 1.2
zoom = max(1.0, (span / 0.27) / 4.6)
print("CAST:", n, "zoom:", round(zoom, 2))

# ---- background
def add_plane(size_x, size_y, location, rotation):
    bpy.ops.mesh.primitive_plane_add(size=1, location=location, rotation=rotation)
    plane = bpy.context.active_object
    plane.scale = (size_x, size_y, 1)
    return plane


CAM_DIST = 6.0
VFOV = 2 * math.atan(12.0 / 50.0)  # 50 mm lens, 24 mm sensor height
frame_h_far = None

if background != "-":
    ext = os.path.splitext(background)[1].lower()
    if ext in (".png", ".jpg", ".jpeg", ".webp"):
        img = bpy.data.images.load(background)
        aspect = img.size[0] / max(img.size[1], 1)
        far = CAM_DIST + 6.0
        frame_h = 2 * far * math.tan(VFOV / 2)
        frame_w = frame_h * (W / H)
        if aspect >= W / H:
            plane_h, plane_w = frame_h, frame_h * aspect
        else:
            plane_w, plane_h = frame_w, frame_w / aspect
        plane = add_plane(plane_w, plane_h, (0, far, frame_h / 2), (math.radians(90), 0, 0))
        mat = bpy.data.materials.new("Backdrop")
        mat.use_nodes = True
        nt = mat.node_tree
        nt.nodes.clear()
        out = nt.nodes.new("ShaderNodeOutputMaterial")
        em = nt.nodes.new("ShaderNodeEmission")
        tex = nt.nodes.new("ShaderNodeTexImage")
        tex.image = img
        nt.links.new(tex.outputs["Color"], em.inputs["Color"])
        nt.links.new(em.outputs["Emission"], out.inputs["Surface"])
        plane.data.materials.append(mat)
    else:
        bg_objs = import_model(background)
        print("BACKGROUND objects:", len(bg_objs))

# ---- lights
def light(name, kind, location, energy, color=(1, 1, 1)):
    data = bpy.data.lights.new(name, kind)
    data.energy = energy
    data.color = color
    ob = bpy.data.objects.new(name, data)
    scene.collection.objects.link(ob)
    ob.location = location
    return ob


key = light("Key", "AREA", (2.5, -3.5, 3.0), 900, (1.0, 0.9, 0.78))
key.data.size = 3
rim = light("Rim", "AREA", (-2.5, 3.0, 2.5), 1400, (0.5, 0.85, 1.0))
rim.data.size = 2
# A second, back-right rim light separates the characters' silhouettes from the background.
rim_back = light("RimBack", "AREA", (2.8, 3.2, 2.2), 900, (0.45, 0.9, 1.0))
rim_back.data.size = 1.5

# ---- camera: a target at chest height, with the camera tracking it
target = bpy.data.objects.new("Target", None)
scene.collection.objects.link(target)
target.location = (0, 0, 0.95)

SHOT_RADIUS = {"WS": 6.0, "OTS": 3.6, "MS": 4.2, "CU": 2.8, "ECU": 1.9}


def shot_plan():
    """One (radius, angle, focus x, height) per frame, read from the director's shot list."""
    starts, acc = [], 0.0
    for s in shots:
        starts.append(acc)
        acc += float(s["seconds"])
    rows = []
    for f in range(1, frames + 1):
        tsec = (f - 1) / fps
        idx = max(k for k, st in enumerate(starts) if tsec >= st)
        s = shots[idx]
        local = min(max((tsec - starts[idx]) / max(float(s["seconds"]), 0.1), 0.0), 1.0)
        r = SHOT_RADIUS.get(s["shot"], 4.2) * zoom
        angle, move = 0.0, s["move"]
        if move == "orbit":
            angle = math.radians(-30 + 60 * local)
        elif move == "push":
            r *= 1 - 0.2 * local
        elif move == "dolly":
            r *= 1 + 0.15 * (1 - local)
        elif move == "handheld":
            angle = math.radians(3 * math.sin(local * 12))
        # Clamp the focus to a real character: an index past the cast would aim the camera at empty floor.
        focus = min(max(int(s["focus"]), 0), max(n - 1, 0))
        fx = (focus - (n - 1) / 2) * SPACING
        height = 1.3 + 0.1 * math.sin(local * math.pi)
        rows.append((r, angle, fx, height))
    return rows


if shots:
    plan = shot_plan()
    print("SHOTS:", len(shots))
else:
    plan = None

cam_data = bpy.data.cameras.new("Camera")
cam_data.lens = 50
cam_data.sensor_fit = "VERTICAL"
cam_data.sensor_height = 24
cam = bpy.data.objects.new("Camera", cam_data)
scene.collection.objects.link(cam)
scene.camera = cam
track = cam.constraints.new("TRACK_TO")
track.target = target
track.track_axis = "TRACK_NEGATIVE_Z"
track.up_axis = "UP_Y"

for f in range(1, frames + 1):
    t = (f - 1) / max(frames - 1, 1)
    if plan:
        radius, angle, fx, height = plan[f - 1]
    else:
        fx = 0.0
        if style == "push":
            radius = (6.0 + (3.6 - 6.0) * t) * zoom
            angle = math.radians(8 * math.sin(t * math.pi))
        else:  # orbit
            radius = 4.6 * zoom
            angle = math.radians(-32 + 64 * t)
        # A gentle rise and fall of the camera plus a slight handheld drift keeps the shot alive.
        height = 1.3 + 0.15 * math.sin(t * 2 * math.pi) + 0.03 * math.sin(t * 17 * math.pi)
    cam.location = (fx + radius * math.sin(angle), -radius * math.cos(angle), height)
    cam.keyframe_insert("location", frame=f)
    target.location = (fx, 0, 0.95)
    target.keyframe_insert("location", frame=f)

# ---- effects: sparkles around the character, a soft glow on bright areas
spark = None
bpy.ops.mesh.primitive_uv_sphere_add(radius=0.035, location=(0, 0, 0))
spark = bpy.context.active_object
spark.name = "Spark"
spark_mat = bpy.data.materials.new("Sparkle")
spark_mat.use_nodes = True
sn = spark_mat.node_tree.nodes
sn["Principled BSDF"].inputs["Base Color"].default_value = (1.0, 0.85, 0.4, 1)
sn["Principled BSDF"].inputs["Emission Color"].default_value = (1.0, 0.85, 0.4, 1)
sn["Principled BSDF"].inputs["Emission Strength"].default_value = 25
spark.data.materials.append(spark_mat)

# Sparks drift up around the whole character, not just one spot, so they read on a phone screen.
bpy.ops.mesh.primitive_plane_add(size=1.6, location=(0, 0, 0.9))
emitter = bpy.context.active_object
emitter.name = "SparkEmitter"
emitter.hide_render = True
psys_mod = emitter.modifiers.new("Sparks", "PARTICLE_SYSTEM")
pset = bpy.data.particles.new("Sparks")
pset.count = 160
pset.lifetime = 60
pset.frame_start = 1
pset.frame_end = frames
pset.render_type = "OBJECT"
pset.instance_object = spark
pset.normal_factor = 0.2
pset.factor_random = 0.8
pset.use_dynamic_rotation = True
psys_mod.particle_system.settings = pset

# Rain: thin falling streaks over the whole scene, when the director sets the weather to rain.
if os.environ.get("STUDIO_WEATHER", "clear") == "rain":
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0, -10))
    drop = bpy.context.active_object
    drop.name = "RainDrop"
    drop.scale = (0.004, 0.004, 0.22)
    drop_mat = bpy.data.materials.new("Rain")
    drop_mat.use_nodes = True
    dn = drop_mat.node_tree.nodes
    dn["Principled BSDF"].inputs["Base Color"].default_value = (0.6, 0.75, 1.0, 1)
    dn["Principled BSDF"].inputs["Emission Color"].default_value = (0.6, 0.75, 1.0, 1)
    dn["Principled BSDF"].inputs["Emission Strength"].default_value = 3
    drop.data.materials.append(drop_mat)
    bpy.ops.mesh.primitive_plane_add(size=10, location=(0, 0, 6))
    rain_em = bpy.context.active_object
    rain_em.name = "RainEmitter"
    rain_em.hide_render = True
    rain_em.rotation_euler = (math.pi, 0, 0)  # normal points down, so the drops fall
    rmod = rain_em.modifiers.new("Rain", "PARTICLE_SYSTEM")
    rset = bpy.data.particles.new("Rain")
    rset.count = 600
    rset.lifetime = 60
    rset.frame_start = 1
    rset.frame_end = frames
    rset.render_type = "OBJECT"
    rset.instance_object = drop
    rset.normal_factor = 0.6
    rset.factor_random = 0.3
    rmod.particle_system.settings = rset
    print("RAIN ON")

# A cyan glow light that pulses, so the scene itself has a visible effect.
pulse = light("Pulse", "POINT", (0, -1.2, 1.0), 150, (0.4, 0.8, 1.0))
# Diagnostics: where the camera is and where each figure lands in its view (0 to 1 is on screen).
scene.frame_set(1)
bpy.context.view_layer.update()
from bpy_extras.object_utils import world_to_camera_view
print("CAMERA", tuple(round(v, 2) for v in cam.matrix_world.translation), "TARGET", tuple(round(v, 2) for v in target.location))
# Diagnostics: the figures' skinned meshes as they really draw at frame 1 (after the emote's pose).
dg = bpy.context.evaluated_depsgraph_get()
for o in scene.objects:
    if o.type == "MESH" and o.name.startswith("Sculpted"):
        ev = o.evaluated_get(dg)
        me = ev.to_mesh()
        coords = [tuple(ev.matrix_world @ v.co) for v in me.vertices]
        act = o.parent.animation_data.action.name if (o.parent and o.parent.animation_data and o.parent.animation_data.action) else None
        if coords:
            mins = tuple(round(min(c[k] for c in coords), 2) for k in range(3))
            maxs = tuple(round(max(c[k] for c in coords), 2) for k in range(3))
            print("EVAL", o.name, "verts", len(coords), "min", mins, "max", maxs, "action", act)
        else:
            print("EVAL", o.name, "verts 0 action", act)
        ev.to_mesh_clear()
for o in scene.objects:
    if o.type == "MESH":
        ndc = world_to_camera_view(scene, cam, o.matrix_world.translation)
        print("VIEW", o.name, "x", round(ndc.x, 2), "y", round(ndc.y, 2), "depth", round(ndc.z, 2))

for f in range(1, frames + 1):
    t = (f - 1) / max(frames - 1, 1)
    pulse.data.energy = 150 + 110 * math.sin(t * 8 * math.pi) ** 2
    pulse.data.keyframe_insert("energy", frame=f)

try:
    scene.use_nodes = True
    nt = scene.node_tree
    nt.nodes.clear()
    rl = nt.nodes.new("CompositorNodeRLayers")
    glare = nt.nodes.new("CompositorNodeGlare")
    glare.glare_type = "FOG_GLOW"
    glare.threshold = 0.8
    glare.mix = -0.5
    comp = nt.nodes.new("CompositorNodeComposite")
    nt.links.new(rl.outputs["Image"], glare.inputs["Image"])
    nt.links.new(glare.outputs["Image"], comp.inputs["Image"])
except Exception as e:
    print("EFFECTS SKIPPED (glow):", e)

print("RENDERING", frames, "frames at", W, "x", H)
bpy.ops.render.render(animation=True)
print("RENDER DONE")
