"""Build a 30 fps Blender 4.5 audition timeline from an exported all-clips GLB.

Run with blender -b --factory-startup --python-exit-code 1 -P scripts/blender.py
-- <models directory> <new output directory>. Uses only the 4 generated GLBs.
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
    return {clip['name']: clip['extras']['movement'] for clip in doc['animations']}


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


def camera_rig(scene, arm, movements):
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
    material.diffuse_color = (.51, .57, .52, 1)
    floor.data.materials.append(material)
    camera = bpy.data.cameras.new('Portrait')
    camera.type = 'ORTHO'
    camera.ortho_scale = 2.37
    scene.camera = bpy.data.objects.new('Camera', camera)
    scene.collection.objects.link(scene.camera)
    # Track strides in full. Keep most of the horizontal jump in frame while
    # easing the side margins for the longer arms during load and landing.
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


def prepare(source, destination, full):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.fps = 30
    movements = metadata(source)
    bpy.ops.import_scene.gltf(filepath=str(source))
    arm = next(o for o in scene.objects if o.type == 'ARMATURE')
    obj = next(o for o in scene.objects if o.type == 'MESH' and o.find_armature() == arm)
    keys = obj.data.shape_keys
    assert len(arm.data.bones) == (53 if full else 23)
    assert len(keys.key_blocks) == 17 if full else keys is None
    assert all(abs(sum(g.weight for g in v.groups) - 1) < 1e-5 for v in obj.data.vertices)
    assert set(bpy.data.actions.keys()) == set(ORDER)
    layers = [arm.animation_data] + ([keys.animation_data] if keys else [])
    # The importer keeps the first action active and the rest muted. Move both
    # the armature and matching shape-key strip to the same timeline interval.
    for layer in layers:
        layer.action = None
        assert set(layer.nla_tracks.keys()) == set(ORDER)
    frame = 1
    for name in ORDER:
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
        frame = round(strip.frame_end + .501)
    scene.frame_start, scene.frame_end = 1, frame - 1
    wave = scene.timeline_markers['wave'].frame
    scene.frame_set(wave)
    start = arm.pose.bones['rightHand'].head.copy()
    scene.frame_set(wave + 39)
    assert (arm.pose.bones['rightHand'].head - start).length > .42
    if full:
        assert keys.key_blocks['smile'].value > .65
        assert keys.key_blocks['rightBiceps'].value > .65
        assert abs(arm.pose.bones['rightIndex2'].rotation_quaternion.angle) > .005
    for name in ORDER:
        at = scene.timeline_markers[name].frame
        scene.frame_set(at + 2)
        assert arm.pose.bones['head'].head.z > .75
        check_movement(scene, arm, name, movements[name])
    print('Verified', source.name, len(arm.data.bones), 'bones,', len(ORDER), 'actions')
    if full:
        camera_rig(scene, arm, movements)
        scene.frame_set(1)
        bpy.ops.wm.save_as_mainfile(filepath=str(destination), compress=True)


if __name__ == '__main__':
    if not bpy.app.background:
        raise RuntimeError('Background mode only')
    model_dir, output_dir = [Path(p).resolve() for p in sys.argv[sys.argv.index('--')+1:]]
    output_dir.mkdir(parents=True, exist_ok=False)
    for person in ('heng', 'xiu'):
        for quality in ('basic', 'full'):
            prepare(model_dir / f'{person}-{quality}.glb', output_dir / f'{person}.blend', quality == 'full')
