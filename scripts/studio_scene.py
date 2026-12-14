"""Builds the Studio scene and renders it to PNG frames. Runs inside Blender, headless:

  blender -b -P scripts/studio_scene.py -- <character> <background or -> <out_dir> <frames> <fps> <style>

- The character is scaled to a 1.8 m person and stood on the ground at the origin.
- If it has an animated skeleton (armature with an action), that animation plays as is.
  If it has no animation, the whole character sways and bobs so it isn't still.
- The background is an image (shown as a backdrop) or a .glb/.gltf scene.
- The camera moves in the chosen style ("orbit" or "push"), and the scene gets glow and sparkles.
"""
import json, math, os, random, sys

import bpy
from mathutils import Vector

argv = sys.argv[sys.argv.index("--") + 1:]
character, background, out_dir = argv[0], argv[1], argv[2]
frames, fps, style = int(argv[3]), int(argv[4]), argv[5]
# Optional 7th argument: a JSON file with one camera per shot, from the storyboard.
schedule = None
if len(argv) > 6 and os.path.exists(argv[6]):
    with open(argv[6]) as fh:
        schedule = json.load(fh)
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


# ---- character: scale to 1.8 m, stand on the ground, centred at the origin
char_objs = import_model(character)
root = bpy.data.objects.new("CharacterRoot", None)
scene.collection.objects.link(root)
for o in char_objs:
    if o.parent is None:
        o.parent = root
bpy.context.view_layer.update()
lo, hi = bounds(char_objs)
height = max(hi.z - lo.z, 1e-6)
s = 1.8 / height
root.scale = (s, s, s)
bpy.context.view_layer.update()
lo, hi = bounds(char_objs)
root.location = Vector((-(lo.x + hi.x) / 2, -(lo.y + hi.y) / 2, -lo.z))
bpy.context.view_layer.update()

has_animation = any(
    o.type == "ARMATURE" and o.animation_data and o.animation_data.action for o in char_objs
)
print("SKELETON:", "animated" if has_animation else "no animation")

# Without an animation, sway and bob the whole character so it moves.
if not has_animation:
    for f in range(1, frames + 1):
        t = (f - 1) / max(frames - 1, 1)
        root.rotation_euler = (0, 0, math.sin(t * 2 * math.pi) * 0.12)
        root.keyframe_insert("rotation_euler", frame=f)
        root.delta_location = (0, 0, abs(math.sin(t * 4 * math.pi)) * 0.03)
        root.keyframe_insert("delta_location", frame=f)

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


key = light("Key", "AREA", (2.5, -3.5, 3.0), 900)
key.data.size = 3
rim = light("Rim", "AREA", (-2.5, 3.0, 2.5), 600, (0.5, 0.8, 1.0))
rim.data.size = 2

# ---- camera: a target at chest height, with the camera tracking it
target = bpy.data.objects.new("Target", None)
scene.collection.objects.link(target)
target.location = (0, 0, 0.95)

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

def camera_at(f):
    """Camera style and progress (0 to 1) for frame f. With a storyboard, each shot has its own camera."""
    if not schedule:
        return style, (f - 1) / max(frames - 1, 1)
    start = 1
    for shot in schedule:
        n = max(int(shot["frames"]), 1)
        if f < start + n:
            return shot["camera"], (f - start) / max(n - 1, 1)
        start += n
    return schedule[-1]["camera"], 1.0

for f in range(1, frames + 1):
    cam_style, t = camera_at(f)
    if cam_style == "push":
        radius = 6.0 + (3.6 - 6.0) * t
        angle = 0.0
    elif cam_style == "static":
        radius = 4.6
        angle = 0.0
    else:  # orbit
        radius = 4.6
        angle = math.radians(-18 + 36 * t)
    cam.location = (radius * math.sin(angle), -radius * math.cos(angle), 1.3)
    cam.keyframe_insert("location", frame=f)

# ---- effects: sparkles around the character, a soft glow on bright areas
spark = None
bpy.ops.mesh.primitive_uv_sphere_add(radius=0.012, location=(0, 0, 0))
spark = bpy.context.active_object
spark.name = "Spark"
spark_mat = bpy.data.materials.new("Sparkle")
spark_mat.use_nodes = True
sn = spark_mat.node_tree.nodes
sn["Principled BSDF"].inputs["Base Color"].default_value = (1.0, 0.85, 0.4, 1)
sn["Principled BSDF"].inputs["Emission Color"].default_value = (1.0, 0.85, 0.4, 1)
sn["Principled BSDF"].inputs["Emission Strength"].default_value = 12
spark.data.materials.append(spark_mat)

bpy.ops.mesh.primitive_plane_add(size=0.6, location=(0, 0, 1.0))
emitter = bpy.context.active_object
emitter.name = "SparkEmitter"
emitter.hide_render = True
psys_mod = emitter.modifiers.new("Sparks", "PARTICLE_SYSTEM")
pset = bpy.data.particles.new("Sparks")
pset.count = 80
pset.lifetime = 40
pset.frame_start = 1
pset.frame_end = frames
pset.render_type = "OBJECT"
pset.instance_object = spark
pset.normal_factor = 0.4
pset.factor_random = 0.6
psys_mod.particle_system.settings = pset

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
