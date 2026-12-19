"""Build the offline preview from a local 16.24 mesh in Blender background mode.

Run Blender with --background --factory-startup --python-exit-code 1
--python tools/build_blitzcrank.py -- <output-directory>. No network access.
"""

from collections import defaultdict
from hashlib import sha256
import json
from math import cos, exp, radians, sin, tau
from pathlib import Path
import sys

import bpy
from mathutils import Quaternion, Vector

ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / "assets-cache/cdragon/16.24"
SCALE = 0.02
FRAMES = 240


def source():
    manifest = json.loads((CACHE / "manifest.json").read_text(encoding="utf-8"))
    champion = next(c for c in manifest["characters"] if c["id"] == 53)
    base = next(s for s in champion["skins"] if s["skin"] == 0)
    part, = [p for p in base["submeshes"] if not p["hiddenByDefault"]]
    paths = [(CACHE / part[key]).resolve() for key in ("file", "texture")]
    if not all(p.is_relative_to(CACHE.resolve()) for p in paths):
        raise ValueError("Model references must be local to the cache")
    # The rigid joint assignments below depend on the exact order of the OBJ vertices.
    if sha256(paths[0].read_bytes()).hexdigest() != "0ebd04e624547d61dae18eb2713af6059f754aa8486bc67612a43131409154db":
        raise ValueError("Unexpected mesh revision. Recheck part membership before rigging.")
    return paths


def xyz(v):
    x, y, z = v
    return Vector((x, -z, y)) * SCALE


def parse(obj):
    positions, normals, uv, faces = [], [], [], []
    for line in obj.read_text(encoding="utf-8").splitlines():
        kind, *values = line.split()
        if kind == "v":
            positions.append(tuple(map(float, values)))
        elif kind == "vn":
            normals.append(xyz(map(float, values)).normalized())
        elif kind == "vt":
            u, v = map(float, values)
            # These OBJ files carry the game's top-left texture convention.
            uv.append((u, 1 - v))
        elif kind == "f":
            face = []
            for token in values:
                a, b, c = map(int, token.rstrip("/").split("/"))
                if a != b or a != c:
                    raise ValueError("Expected aligned position, UV and normal indices")
                face.append(a - 1)
            faces.append(face)
    return positions, normals, uv, faces


def islands(vertices, faces):
    # Join shared positions for part identification only. Keep the actual UV seams.
    parent = list(range(len(vertices)))

    def find(i):
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i

    seen = {}
    for i, point in enumerate(vertices):
        key = tuple(round(n, 3) for n in point)
        parent[i] = seen.setdefault(key, i)
    for face in faces:
        for index in face[1:]:
            parent[find(index)] = find(face[0])
    result = defaultdict(list)
    for i in range(len(vertices)):
        result[find(i)].append(i)
    parts = list(result.values())
    if len(parts) != 77:
        raise ValueError("Unexpected number of mechanical parts")
    return parts


# Each entry gives the parent joint, pivot, tip and rigid mesh islands.
# Positions are in source coordinates, with Y up and Z towards the viewer.
JOINTS = {
    "Base": (None, (0, 0, 0), (0, 44, -3), (32, 41, 45, 55, 56, 65, 73, 74, 75, 76)),
    "Boiler": ("Base", (0, 44, -3), (0, 99, 14), (16, 40, 51, 52, 53, 58, 59, 70, 71, 72)),
    "Head": ("Boiler", (0, 100, 14), (0, 121, 17), (60,)),
    "Shoulder.L": ("Boiler", (38, 97, 10), (61, 65, 25), (9, 10, 42, 43, 44, 46, 47, 48, 49, 57)),
    "Elbow.L": ("Shoulder.L", (61, 65, 25), (67, 66, 81), (12, 13, 31, 54)),
    "Hand.L": ("Elbow.L", (67, 66, 81), (66, 68, 105), (0, 1, 4, 5, 6, 7, 8, 11, 24, 33, 50)),
    "Shoulder.R": ("Boiler", (-38, 97, 10), (-61, 65, 25), (2, 3, 61, 62, 63, 64, 66, 67, 68, 69)),
    "Elbow.R": ("Shoulder.R", (-61, 65, 25), (-67, 61, 81), (27, 28, 29, 30)),
    "Hand.R": ("Elbow.R", (-67, 61, 81), (-66, 61, 105), (14, 15, 17, 18, 19, 20, 21, 22, 23, 25, 26)),
    "Vent.L": ("Boiler", (21, 103, 10), (21, 114, 10), (34, 35, 36)),
    "Vent.R": ("Boiler", (-21, 103, 10), (-21, 114, 10), (37, 38, 39)),
}


def build_mesh(obj, png):
    vertices, normals, uv, faces = parse(obj)
    parts = islands(vertices, faces)
    if sorted(i for _, _, _, indices in JOINTS.values() for i in indices) != list(range(len(parts))):
        raise ValueError("Every part must be bound exactly once")
    geo = bpy.data.meshes.new("Steam golem")
    geo.from_pydata([xyz(v) for v in vertices], [], faces)
    geo.update()
    layer = geo.uv_layers.new(name="Skin")
    for loop in geo.loops:
        layer.data[loop.index].uv = uv[loop.vertex_index]
    for poly in geo.polygons:
        poly.use_smooth = True
    geo.normals_split_custom_set_from_vertices(normals)
    body = bpy.data.objects.new("Blitzcrank", geo)
    bpy.context.collection.objects.link(body)
    material = bpy.data.materials.new("Hammered brass")
    if material.node_tree is None:
        material.use_nodes = True
    tree = material.node_tree
    shader = tree.nodes.get("Principled BSDF")
    shader.inputs["Metallic"].default_value = .36
    shader.inputs["Roughness"].default_value = .42
    texture = tree.nodes.new("ShaderNodeTexImage")
    texture.location = (-610, 270)
    texture.image = bpy.data.images.load(str(png))
    texture.image.pack()
    texture.image.filepath_raw = "//steamgolem.png"
    tree.links.new(texture.outputs["Color"], shader.inputs["Base Color"])
    geo.materials.append(material)
    for name, (_, _, _, indices) in JOINTS.items():
        group = body.vertex_groups.new(name=name)
        group.add([v for part in indices for v in parts[part]], 1.0, "REPLACE")
    return body


def build_rig(body):
    skeleton = bpy.data.armatures.new("Pneumatics")
    rig = bpy.data.objects.new("Steam engine", skeleton)
    bpy.context.collection.objects.link(rig)
    bpy.context.view_layer.objects.active = rig
    rig.select_set(True)
    bpy.ops.object.mode_set(mode="EDIT")
    for name, (parent, start, end, _) in JOINTS.items():
        bone = skeleton.edit_bones.new(name)
        bone.head, bone.tail = xyz(start), xyz(end)
        if parent:
            bone.parent = skeleton.edit_bones[parent]
    bpy.ops.object.mode_set(mode="OBJECT")
    body.parent = rig
    body.modifiers.new("Rigid assembly", "ARMATURE").object = rig
    return rig


def animate(rig):
    # Rotate in model space at each pivot, then express the motion in its rest basis.
    bases = {b.name: b.matrix_local.to_quaternion() for b in rig.data.bones}
    for frame in range(0, FRAMES + 1, 2):
        t = tau * frame / FRAMES
        pump = sin(3 * t)
        glance = exp(6 * (cos(t - 1.7) - 1))
        lift = exp(7 * (cos(t - 4.12) - 1))
        settle = exp(14 * (cos(t - 4.64) - 1))

        def key(name, pitch=0, yaw=0, roll=0, rise=0):
            bone = rig.pose.bones[name]
            basis = bases[name]
            rotation = (Quaternion((0, 0, 1), radians(yaw)) @
                        Quaternion((1, 0, 0), radians(pitch)) @
                        Quaternion((0, -1, 0), radians(roll)))
            bone.rotation_quaternion = basis.inverted() @ rotation @ basis
            bone.keyframe_insert("rotation_quaternion", frame=frame)
            if name in ("Boiler", "Head", "Vent.L", "Vent.R"):
                bone.location = basis.inverted() @ xyz((0, rise, 0))
                bone.keyframe_insert("location", frame=frame)

        key("Boiler", -2 + 1.7 * pump, 3.6 * sin(t) - 4 * lift, 1.6 * sin(2 * t), 1.4 * cos(3 * t))
        key("Head", 4 + 3 * sin(3 * t - .8) - 6 * glance + 6 * lift,
            11 - 25 * glance + 16 * lift, 5 * glance - 5 * lift, 1.2 * sin(3 * t - .4))
        for side, sign in (("L", 1), ("R", -1)):
            phase = 3 * t + sign * .66
            push = lift if sign > 0 else .4 * glance
            key("Shoulder." + side, 1.8 * cos(phase) - 4 * push,
                sign * (4 + 2.7 * sin(phase) - 7 * push), sign * (3 * pump + 7 * push))
            key("Elbow." + side, 8 - sign * 6 + 4.6 * sin(phase - 1) - 19 * push + 4 * settle,
                sign * (3 + 2 * cos(phase) - 6 * push), sign * (4 * cos(phase) + 10 * push))
            key("Hand." + side, -6 + 3.8 * sin(phase - 1.8), -sign * (4 + 3 * sin(phase)),
                sign * (8 * sin(phase - 1.2) + 16 * push))
            key("Vent." + side, rise=sign * .85 * sin(6 * t))
    rig.animation_data.action.name = "Boiler idle"


def arrange_scene(scene):
    for name, pos, color, energy in (
        ("Warm key", (-4, -5, 6), (1, .84, .64), 950),
        ("Cool rim", (4, 2, 4), (.43, .78, 1), 1100),
        ("Fill", (2, -4, 2), (.78, .91, 1), 460),
    ):
        light = bpy.data.lights.new(name, "AREA")
        light.energy, light.color, light.size = energy, color, 3.2
        item = bpy.data.objects.new(name, light)
        bpy.context.collection.objects.link(item)
        item.location = pos
        item.rotation_euler = (Vector((0, -.5, 1.3)) - item.location).to_track_quat("-Z", "Y").to_euler()
    camera = bpy.data.objects.new("Report preview", bpy.data.cameras.new("Portrait"))
    bpy.context.collection.objects.link(camera)
    camera.location = (-4.2, -9, 4.45)
    camera.rotation_euler = (Vector((0, -.8, 1.36)) - camera.location).to_track_quat("-Z", "Y").to_euler()
    scene.camera = camera
    scene.render.resolution_x = 1440
    scene.render.resolution_y = 1080
    scene.world = bpy.data.worlds.new("Midnight")
    scene.world.color = (.015, .03, .058)
    for area in bpy.context.screen.areas:
        if area.type == "VIEW_3D":
            space = area.spaces.active
            space.region_3d.view_perspective = "CAMERA"
            space.overlay.show_overlays = False
            space.shading.color_type = "TEXTURE"


def main():
    save = Path(sys.argv[sys.argv.index("--") + 1]).resolve()
    save.mkdir(parents=True, exist_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.preferences.filepaths.save_version = 0
    scene = bpy.context.scene
    scene.render.fps = 24
    scene.frame_start, scene.frame_end = 0, FRAMES
    rig = build_rig(build_mesh(*source()))
    animate(rig)
    scene.frame_set(0)
    arrange_scene(scene)
    bpy.ops.wm.save_as_mainfile(filepath=str(save / "Blitzcrank.blend"))
    bpy.ops.export_scene.gltf(
        filepath=str(save / "Blitzcrank.glb"), export_format="GLB",
        export_animation_mode="ACTIVE_ACTIONS", export_frame_step=2,
        export_nla_strips_merged_animation_name="Boiler idle",
        export_cameras=False, export_lights=False, export_image_format="AUTO",
        export_extras=False, export_yup=True,
    )


if __name__ == "__main__":
    main()
