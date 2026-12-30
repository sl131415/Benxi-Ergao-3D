import math
import os
import bpy
from mathutils import Vector

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
OUT_DIR = os.path.normpath(os.path.join(SCRIPT_DIR, "..", "web", "public", "models", "landmarks"))
os.makedirs(OUT_DIR, exist_ok=True)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_mat(name, rgba, metallic=0.0, roughness=0.5, emission=None, emission_strength=0.0):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = rgba
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness
    if emission is not None and "Emission Color" in bsdf.inputs:
        bsdf.inputs["Emission Color"].default_value = emission
        bsdf.inputs["Emission Strength"].default_value = emission_strength
    return mat


def add_bevel_smooth(obj, width=0.06, segments=2):
    mod = obj.modifiers.new(name="Bevel", type="BEVEL")
    mod.width = width
    mod.segments = segments
    mod.limit_method = "ANGLE"
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.shade_smooth()


def export_glb(filename):
    path = os.path.join(OUT_DIR, filename)
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format="GLB",
        export_apply=True,
        export_yup=True,
        export_materials="EXPORT",
    )
    sz = os.path.getsize(path) / 1024.0
    print(f"[Blender] Exported {filename} ({sz:.1f} KB)")


def build_maple_monument():
    clear_scene()
    marble = make_mat("Marble", (0.94, 0.92, 0.88, 1.0), metallic=0.05, roughness=0.35)
    granite = make_mat("Granite", (0.48, 0.45, 0.44, 1.0), metallic=0.08, roughness=0.45)
    gold = make_mat("Gold", (0.92, 0.72, 0.24, 1.0), metallic=0.88, roughness=0.22)
    maple_red = make_mat("MapleRed", (0.86, 0.14, 0.10, 1.0), metallic=0.25, roughness=0.32,
                         emission=(0.85, 0.18, 0.08, 1.0), emission_strength=0.18)
    maple_orange = make_mat("MapleOrange", (0.94, 0.36, 0.10, 1.0), metallic=0.22, roughness=0.34,
                            emission=(0.95, 0.40, 0.12, 1.0), emission_strength=0.16)

    # Tiered octagonal marble plinth
    bpy.ops.mesh.primitive_cylinder_add(vertices=8, radius=3.0, depth=0.55, location=(0, 0, 0.275))
    b1 = bpy.context.active_object
    b1.data.materials.append(granite)
    add_bevel_smooth(b1, 0.08, 2)

    bpy.ops.mesh.primitive_cylinder_add(vertices=8, radius=2.15, depth=0.85, location=(0, 0, 0.95))
    b2 = bpy.context.active_object
    b2.data.materials.append(marble)
    add_bevel_smooth(b2, 0.07, 2)

    # Tapered pedestal column
    bpy.ops.mesh.primitive_cone_add(vertices=8, radius1=1.25, radius2=0.85, depth=2.1, location=(0, 0, 2.35))
    ped = bpy.context.active_object
    ped.data.materials.append(marble)
    add_bevel_smooth(ped, 0.05, 2)

    # Brass collar ring
    bpy.ops.mesh.primitive_torus_add(major_radius=0.95, minor_radius=0.11, location=(0, 0, 3.38))
    ring = bpy.context.active_object
    ring.data.materials.append(gold)
    bpy.ops.object.shade_smooth()

    # Sweeping twin golden ribbon arcs supporting the maple leaves
    for side in (-1, 1):
        bpy.ops.mesh.primitive_torus_add(
            major_radius=1.85, minor_radius=0.12, location=(side * 0.45, 0, 4.7),
            rotation=(math.radians(82), math.radians(side * 22), 0)
        )
        arc = bpy.context.active_object
        arc.scale = (0.78, 1.15, 0.78)
        arc.data.materials.append(gold)
        bpy.ops.object.shade_smooth()

    # Stylized sculptural Benxi crimson maple leaf blades (5-lobed radial fan)
    lobe_specs = [
        (0.0, 0.0, 0.0, 2.2, 0.72, 0.22, 6.05, maple_red),
        (-36.0, 12.0, -0.85, 1.85, 0.60, 0.20, 5.55, maple_orange),
        (36.0, -12.0, 0.85, 1.85, 0.60, 0.20, 5.55, maple_red),
        (-68.0, 18.0, -1.25, 1.35, 0.46, 0.18, 4.85, maple_red),
        (68.0, -18.0, 1.25, 1.35, 0.46, 0.18, 4.85, maple_orange),
    ]
    for ry, rx, ox, length, width, thick, zpos, mat in lobe_specs:
        bpy.ops.mesh.primitive_cone_add(vertices=4, radius1=width, radius2=0.06, depth=length, location=(ox, 0, zpos))
        leaf = bpy.context.active_object
        leaf.scale = (1.0, thick / width, 1.0)
        leaf.rotation_euler = (math.radians(rx), math.radians(ry), 0)
        leaf.data.materials.append(mat)
        add_bevel_smooth(leaf, 0.04, 2)

    # Golden finial core sphere
    bpy.ops.mesh.primitive_uv_sphere_add(radius=0.42, location=(0, 0, 4.72))
    core = bpy.context.active_object
    core.data.materials.append(gold)
    bpy.ops.object.shade_smooth()

    # Memorial brass plaque on front face
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0, -1.32, 1.65))
    plaque = bpy.context.active_object
    plaque.scale = (1.25, 0.12, 0.62)
    plaque.rotation_euler = (math.radians(14), 0, 0)
    plaque.data.materials.append(gold)
    add_bevel_smooth(plaque, 0.02, 2)

    export_glb("benxi_maple_monument.glb")


def build_ergao_emblem_arch():
    clear_scene()
    granite = make_mat("GateGranite", (0.86, 0.83, 0.77, 1.0), metallic=0.04, roughness=0.48)
    brick = make_mat("GateBrick", (0.42, 0.21, 0.17, 1.0), metallic=0.02, roughness=0.68)
    tile_red = make_mat("GateTile", (0.76, 0.34, 0.22, 1.0), metallic=0.05, roughness=0.46)
    bronze = make_mat("GateBronze", (0.86, 0.64, 0.22, 1.0), metallic=0.85, roughness=0.25)
    emblem_red = make_mat("EmblemRed", (0.72, 0.10, 0.10, 1.0), metallic=0.15, roughness=0.35)

    # Twin carved European gate pillar capitals flanking a 15.6m CLEAR span!
    for sx in (-1, 1):
        px = sx * 7.8
        bpy.ops.mesh.primitive_cube_add(size=1.0, location=(px, 0, 2.85))
        cap = bpy.context.active_object
        cap.scale = (2.15, 2.15, 5.7)
        cap.data.materials.append(brick)
        add_bevel_smooth(cap, 0.08, 2)

        # Stepped stone capital crown
        bpy.ops.mesh.primitive_cube_add(size=1.0, location=(px, 0, 5.95))
        crown = bpy.context.active_object
        crown.scale = (2.55, 2.55, 0.55)
        crown.data.materials.append(granite)
        add_bevel_smooth(crown, 0.06, 2)

        # Decorative hipped tile finial cap
        bpy.ops.mesh.primitive_cone_add(vertices=4, radius1=1.75, radius2=0.18, depth=1.35, location=(px, 0, 6.85))
        hat = bpy.context.active_object
        hat.rotation_euler = (0, 0, math.radians(45))
        hat.data.materials.append(tile_red)
        add_bevel_smooth(hat, 0.04, 2)

        # Brass finial orb
        bpy.ops.mesh.primitive_uv_sphere_add(radius=0.26, location=(px, 0, 7.62))
        orb = bpy.context.active_object
        orb.data.materials.append(bronze)
        bpy.ops.object.shade_smooth()

    # Overarching cornice beam with pitched tile roof eaves (starts at y=4.6m -> zero walk blocking!)
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0, 0, 6.65))
    cornice = bpy.context.active_object
    cornice.scale = (18.8, 2.35, 0.48)
    cornice.data.materials.append(granite)
    add_bevel_smooth(cornice, 0.06, 2)

    bpy.ops.mesh.primitive_cone_add(vertices=4, radius1=1.8, radius2=0.15, depth=1.05, location=(0, 0, 7.38))
    roof = bpy.context.active_object
    roof.scale = (10.5, 1.55, 1.0)
    roof.rotation_euler = (0, 0, math.radians(45))
    roof.data.materials.append(tile_red)
    add_bevel_smooth(roof, 0.04, 2)

    # Central elevated emblem shield (front & back facing)
    for sy in (-1, 1):
        bpy.ops.mesh.primitive_cylinder_add(
            vertices=24, radius=1.05, depth=0.24, location=(0, sy * 0.92, 6.95),
            rotation=(math.radians(90), 0, 0)
        )
        shield = bpy.context.active_object
        shield.data.materials.append(bronze)
        bpy.ops.object.shade_smooth()

        bpy.ops.mesh.primitive_cylinder_add(
            vertices=24, radius=0.80, depth=0.28, location=(0, sy * 0.95, 6.95),
            rotation=(math.radians(90), 0, 0)
        )
        inner = bpy.context.active_object
        inner.data.materials.append(emblem_red)
        bpy.ops.object.shade_smooth()

    export_glb("benxi_ergao_emblem_arch.glb")


def build_taizi_river_cable_bridge():
    clear_scene()
    deck_mat = make_mat("BridgeDeck", (0.28, 0.31, 0.35, 1.0), metallic=0.10, roughness=0.72)
    concrete = make_mat("BridgeConcrete", (0.82, 0.80, 0.76, 1.0), metallic=0.05, roughness=0.55)
    pylon_red = make_mat("PylonRed", (0.78, 0.16, 0.14, 1.0), metallic=0.35, roughness=0.35)
    cable_mat = make_mat("CableSteel", (0.88, 0.91, 0.95, 1.0), metallic=0.90, roughness=0.25)
    lamp_glow = make_mat("LampGlow", (1.0, 0.92, 0.72, 1.0), metallic=0.0, roughness=0.2,
                         emission=(1.0, 0.88, 0.60, 1.0), emission_strength=3.0)

    # 180m long dual-lane bridge deck (X axis = bridge span, Z up in Blender -> Y up in glTF)
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0, 0, 8.2))
    deck = bpy.context.active_object
    deck.scale = (186.0, 18.0, 1.8)
    deck.data.materials.append(deck_mat)
    add_bevel_smooth(deck, 0.18, 2)

    # Side concrete parapets
    for sy in (-1, 1):
        bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0, sy * 9.0, 9.45))
        rail = bpy.context.active_object
        rail.scale = (186.0, 0.7, 1.2)
        rail.data.materials.append(concrete)

    # Supporting concrete river piers
    for px in (-62.0, 0.0, 62.0):
        bpy.ops.mesh.primitive_cube_add(size=1.0, location=(px, 0, 3.6))
        pier = bpy.context.active_object
        pier.scale = (4.2, 16.5, 8.4)
        pier.data.materials.append(concrete)
        add_bevel_smooth(pier, 0.25, 2)

    # Twin 46m tall crimson A-frame cable-stayed pylons!
    pylon_xs = (-46.0, 46.0)
    for px in pylon_xs:
        for sy in (-1, 1):
            bpy.ops.mesh.primitive_cube_add(size=1.0, location=(px, sy * 5.2, 27.5))
            leg = bpy.context.active_object
            leg.scale = (3.4, 2.2, 46.0)
            leg.rotation_euler = (math.radians(-sy * 11.5), 0, 0)
            leg.data.materials.append(pylon_red)
            add_bevel_smooth(leg, 0.16, 2)

        # Cross-beams connecting A-frame legs
        for bz, span in ((22.0, 12.2), (38.0, 6.2), (48.0, 3.2)):
            bpy.ops.mesh.primitive_cube_add(size=1.0, location=(px, 0, bz))
            cb = bpy.context.active_object
            cb.scale = (2.8, span, 2.0)
            cb.data.materials.append(pylon_red)
            add_bevel_smooth(cb, 0.12, 2)

        # Stay cables fanning out from upper tower to bridge deck
        for ci in range(1, 7):
            dist = ci * 6.4
            top_pt = Vector((px, 0.0, 34.0 + ci * 2.1))
            for dir_x in (-1, 1):
                for sy in (-1, 1):
                    end_pt = Vector((px + dir_x * dist, sy * 8.4, 9.1))
                    mid = (top_pt + end_pt) / 2.0
                    vec = end_pt - top_pt
                    length = vec.length
                    bpy.ops.mesh.primitive_cylinder_add(vertices=6, radius=0.14, depth=length, location=mid)
                    cable = bpy.context.active_object
                    cable.rotation_mode = "QUATERNION"
                    cable.rotation_quaternion = vec.to_track_quat("Z", "Y")
                    cable.data.materials.append(cable_mat)

    # Warm bridge streetlamps
    for lx in range(-78, 84, 18):
        for sy in (-1, 1):
            bpy.ops.mesh.primitive_uv_sphere_add(radius=0.55, location=(lx, sy * 8.7, 13.8))
            bulb = bpy.context.active_object
            bulb.data.materials.append(lamp_glow)

    export_glb("taizi_river_cable_bridge.glb")


if __name__ == "__main__":
    build_maple_monument()
    build_ergao_emblem_arch()
    build_taizi_river_cable_bridge()
    print("[Blender] All 3 Benxi landmarks built & exported successfully!")
