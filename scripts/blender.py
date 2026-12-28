"""Build a 30 fps Blender 4.5 audition timeline from an exported all-clips GLB.

Run with blender -b --factory-startup --python-exit-code 1 -P scripts/blender.py
-- <models directory or bundle GLB> <new output directory>.
"""
import json
import math
import struct
import sys
from pathlib import Path

import bpy
from mathutils import Vector

ORDER = ['walk', 'run', 'jump', 'jump-forward', 'turn-left-90', 'turn-right-90',
         'turn-left-180', 'turn-right-180', 'walk-wave', 'idle', 'squat', 'bow',
         'wave', 'nod', 'shake', 'glance', 'startle', 'smile', 'point', 'stop',
         'offer', 'grip', 'fist', 'count', 'nod-smile', 'look-stop']


def metadata(path):
    with path.open('rb') as file:
        magic, version, _, size, kind = struct.unpack('<4sIII4s', file.read(20))
        assert magic == b'glTF' and version == 2 and kind == b'JSON'
        doc = json.loads(file.read(size))
    return {clip['name']: clip['extras']['movement'] for clip in doc['animations']}, doc['extras']['layers']


def frame_at(scene, frame):
    whole = math.floor(frame)
    scene.frame_set(whole, subframe=frame - whole)


def check_movement(scene, arm, name, info):
    strip = arm.animation_data.nla_tracks[name].strips[0]
    distance = info['distanceMeters'] if info['mode'] == 'travel' else 0

    def point(bone):
        return arm.matrix_world @ arm.pose.bones[bone].head

    frame_at(scene, strip.frame_start)
    start = point('hips')
    frame_at(scene, strip.frame_end - .001)
    end = point('hips')
    assert abs(start.y - end.y - distance) < .001, (name, start, end, distance)
    if info['yawDegrees']:
        angle = math.radians(info['yawDegrees'])
        axis = (point('leftUpperLeg') - point('rightUpperLeg')).normalized()
        assert (axis - Vector((math.cos(angle), math.sin(angle), 0))).length < .001
    if 'flight' in info:
        takeoff, land = [info['flight'][event] for event in ('takeoff', 'land')]
        frame_at(scene, strip.frame_start + takeoff * scene.render.fps)
        launch = point('hips').z
        frame_at(scene, strip.frame_start + (takeoff + land) * scene.render.fps / 2)
        assert abs(point('hips').z - launch - 9.81 * (land - takeoff) ** 2 / 8) < .001
        assert min(point(side + 'Foot').z for side in ('left', 'right')) > .35
        frame_at(scene, strip.frame_start + land * scene.render.fps)
        assert abs(point('hips').z - launch) < .001


def frame_bundle(scene, arm, model, order, aim):
    """Fit each take to the deformed surface, including hair and fingers."""
    import numpy as np
    graph = bpy.context.evaluated_depsgraph_get()
    coords = np.empty(len(model.data.vertices)*3, dtype=np.float32)
    camera = scene.camera
    for name in order:
        strip = arm.animation_data.nla_tracks[name].strips[0]
        direction = (-2.6, -5.4, .74)
        if name.startswith(('walk', 'jump', 'run', 'm-running', 'q-jog', 'q-walk', 'q-sprint')):
            direction = (-5., -3.4, .76)
        if name.startswith('m-lie-'):
            direction = (5.6, -1.6, 1.32)
        if name in ('m-push-ups', 'm-crawling', 'q-roll', 'm-sit-ups', 'm-death-a', 'm-death-b'):
            direction = (-5.4, -2.6, 1.35)
        aim(camera, direction, (0, 0, 0))
        rotation = camera.rotation_euler.copy()
        axes = np.array(rotation.to_matrix())
        low, high = np.full(3, np.inf), np.full(3, -np.inf)
        for f in range(round(strip.frame_start), math.floor(strip.frame_end)+1):
            scene.frame_set(f)
            evaluated = model.evaluated_get(graph)
            evaluated.data.vertices.foreach_get('co', coords)
            transform = np.array(evaluated.matrix_world)
            local = coords.reshape(-1, 3)
            points = local @ (transform[:3, :3].T @ axes) + transform[:3, 3] @ axes
            low = np.minimum(low, points.min(axis=0))
            high = np.maximum(high, points.max(axis=0))
        assert np.isfinite(low).all() and np.isfinite(high).all(), name
        extent = high-low
        optical_center = axes @ ((low+high)/2)
        # Evaluating frames also evaluates previously authored camera keys.
        # Restore the same orientation that was used for the projected bounds.
        camera.rotation_euler = rotation
        camera.location = Vector(optical_center) + Vector(direction)
        camera.data.ortho_scale = max(1.72, extent[0]*1.19/.8, extent[1]*1.19)
        for data, field in [(camera, 'location'), (camera, 'rotation_euler'), (camera.data, 'ortho_scale')]:
            data.keyframe_insert(field, frame=strip.frame_start)
    hold_camera(camera)


def hold_camera(camera):
    # In 4.5 the camera object and its lens can occupy separate slots in
    # one action. Legacy action.fcurves only exposes its first slot.
    for owner in (camera, camera.data):
        animation = owner.animation_data
        for layer in animation.action.layers:
            for strip in layer.strips:
                bag = strip.channelbag(animation.action_slot)
                if bag is None:
                    continue
                for curve in bag.fcurves:
                    for key in curve.keyframe_points:
                        key.interpolation = 'CONSTANT'
                    curve.update()


def camera_rig(scene, arm, movements, model, order):
    def aim(obj, xyz, point=(0, 0, 1)):
        obj.location = xyz
        obj.rotation_euler = (Vector(point) - obj.location).to_track_quat('-Z', 'Y').to_euler()

    def light(name, xyz, power, color):
        source = bpy.data.lights.new(name, 'AREA')
        source.energy = power
        source.color = color
        source.shape = 'DISK'
        source.size = 3
        lamp = bpy.data.objects.new(name, source)
        scene.collection.objects.link(lamp)
        aim(lamp, xyz)

    light('Key', (-2.5, -3.8, 4.5), 420, (1, .88, .73))
    light('Fill', (2.6, -2.5, 2.7), 270, (.74, .86, 1))
    light('Rim', (1, 1.8, 3.2), 450, (1, .82, .6))
    scene.world = bpy.data.worlds.new('Studio')
    scene.world.color = (.26, .3, .29)
    bpy.ops.mesh.primitive_plane_add(size=100)
    floor = bpy.context.object
    floor.name = 'Studio floor'
    floor.location.z = -.003
    material = bpy.data.materials.new('Clay')
    figure = any(slot.material and slot.material.name.startswith('Porcelain') for slot in model.material_slots)
    material.diffuse_color = (.095, .14, .20, 1) if figure else (.51, .57, .52, 1)
    floor.data.materials.append(material)
    camera = bpy.data.cameras.new('Portrait')
    camera.type = 'ORTHO'
    camera.ortho_scale = 2.37
    scene.camera = bpy.data.objects.new('Camera', camera)
    scene.collection.objects.link(scene.camera)
    # Track strides in full. Keep most of the horizontal jump in frame while
    # easing the side margins for the longer arms during load and landing.
    if len(order) > len(ORDER):
        frame_bundle(scene, arm, model, order, aim)
    else:
        frame_local(scene, arm, movements, aim)
    configure_render(scene)


def frame_local(scene, arm, movements, aim):
    for name, info in movements.items():
        strip = arm.animation_data.nla_tracks[name].strips[0]
        span = info['distanceMeters'] if info['mode'] == 'travel' else 0
        stride = name in ('walk', 'run', 'walk-wave')
        jump = 'flight' in info
        z = .99 if jump else .875
        direction = (-5.3, -2.5, 1.57) if stride or jump else (-1.4, -5.8, 1.62)
        if info['yawDegrees']:
            direction = (-1, -5.8, 2.24)
        for frame in (strip.frame_start, math.floor(strip.frame_end)):
            phase = (frame - strip.frame_start) / (strip.frame_end - strip.frame_start)
            shift = -span * (phase if stride else .30 + .40 * phase)
            aim(scene.camera, (direction[0], direction[1] + shift, direction[2]), (0, shift, z))
            scene.camera.keyframe_insert('location', frame=frame)
            scene.camera.keyframe_insert('rotation_euler', frame=frame)
    for curve in scene.camera.animation_data.action.fcurves:
        for key in curve.keyframe_points:
            key.interpolation = 'LINEAR'


def configure_render(scene):
    scene.render.engine = 'CYCLES'
    scene.cycles.samples = 16
    scene.cycles.use_denoising = True
    scene.render.resolution_x = 1080
    scene.render.resolution_y = 1350
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = 'PNG'
    scene.render.filepath = '//frames/'
    for area in bpy.context.screen.areas:
        if area.type == 'VIEW_3D':
            area.spaces.active.region_3d.view_perspective = 'CAMERA'
            area.spaces.active.overlay.show_overlays = False
            area.spaces.active.shading.color_type = 'VERTEX'
            area.spaces.active.shading.light = 'STUDIO'


def prepare(source, destination, save_scene):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.fps = 30
    movements, options = metadata(source)
    bpy.ops.import_scene.gltf(filepath=str(source))
    arm = next(o for o in scene.objects if o.type == 'ARMATURE')
    obj = next(o for o in scene.objects if o.type == 'MESH' and o.find_armature() == arm)
    keys = obj.data.shape_keys
    assert len(arm.data.bones) == (53 if options['hands'] else 23)
    shape_count = 11 * options['face'] + 5 * options['muscles']
    assert (len(keys.key_blocks) - 1 if keys else 0) == shape_count
    assert all(abs(sum(g.weight for g in v.groups) - 1) < 1e-5 for v in obj.data.vertices)
    order = ORDER + [name for name in movements if name not in ORDER]
    assert set(bpy.data.actions.keys()) == set(order)
    layers = [arm.animation_data] + ([keys.animation_data] if keys else [])
    # The importer keeps the first action active and the rest muted. Move both
    # the armature and matching shape-key strip to the same timeline interval.
    for layer in layers:
        layer.action = None
        assert set(layer.nla_tracks.keys()) == set(order)
    frame = 1
    for name in order:
        scene.timeline_markers.new(name, frame=frame)
        for layer in layers:
            track = layer.nla_tracks[name]
            strip = track.strips[0]
            assert strip.action.name == name and strip.action_slot is not None
            strip.frame_start = frame
            strip.frame_end = frame + (strip.action_frame_end - strip.action_frame_start)
            strip.extrapolation = 'NOTHING'
            strip.blend_type = 'REPLACE'
            track.mute = False
        frame = math.floor(strip.frame_end) + 1
    scene.frame_start, scene.frame_end = 1, frame - 1
    wave = scene.timeline_markers['wave'].frame
    scene.frame_set(wave)
    start = arm.pose.bones['rightHand'].head.copy()
    scene.frame_set(wave + 39)
    assert (arm.pose.bones['rightHand'].head - start).length > .42
    if options['face']:
        assert keys.key_blocks['smile'].value > .65
    if options['muscles']:
        assert keys.key_blocks['rightBiceps'].value > .65
    if options['hands']:
        assert abs(arm.pose.bones['rightIndex2'].rotation_quaternion.angle) > .005
    for name in ORDER:
        at = scene.timeline_markers[name].frame
        scene.frame_set(at + 2)
        assert arm.pose.bones['head'].head.z > .75
        check_movement(scene, arm, name, movements[name])
    print('Verified', source.name, len(arm.data.bones), 'bones,', len(order), 'actions')
    if save_scene:
        camera_rig(scene, arm, movements, obj, order)
        scene.frame_set(1)
        bpy.ops.wm.save_as_mainfile(filepath=str(destination), compress=True)


if __name__ == '__main__':
    if not bpy.app.background:
        raise RuntimeError('Background mode only')
    model_dir, output_dir = [Path(p).resolve() for p in sys.argv[sys.argv.index('--')+1:]]
    output_dir.mkdir(parents=True, exist_ok=False)
    if model_dir.is_file():
        # Read the enabled layers from the file so a renamed bundle still works.
        prepare(model_dir, output_dir / f'{model_dir.stem}.blend', True)
    else:
        for person in ('xian', 'che', 'studio', 'heng', 'xiu'):
            if person in ('xian', 'che', 'studio') and not (model_dir/f'{person}-full.glb').exists():
                continue
            for quality in ('basic', 'full'):
                prepare(model_dir / f'{person}-{quality}.glb', output_dir / f'{person}.blend', quality == 'full')
