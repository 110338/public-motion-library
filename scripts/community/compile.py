"""Compile the selected motion curves into a small offline sampler and provenance index."""
from hashlib import sha256
from pathlib import Path
import json
import re
import subprocess
import sys

import numpy as np
from native import ROOT, SOURCES, require
from rig import Armature, quats, transpose, matrix
from retarget import orientations, path, ground_clearance, GROUND_FITS

FILES = {'Q': 'quaternius', 'K': 'kinemiq', 'M': 'kaykit-medium', 'L': 'kaykit-large'}
# Source-level alternatives, not assertions that different exports are bit-identical.
KINEMIQ = dict(line.split() for line in """
Action_dance Dance_Loop
Action_interact Interact
Action_pick_up_from_a_table PickUp_Table
Action_sit_down Sitting_Enter
Action_stand_up_from_sitting Sitting_Exit
Death_fall_backwards Death01
Dodge_roll Roll
Hit_to_the_chest Hit_Chest
Hit_to_the_head Hit_Head
Idle_crouching Crouch_Idle_Loop
Idle_relaxed Idle_Loop
Idle_sitting Sitting_Idle_Loop
Idle_talking Idle_Talking_Loop
Idle_with_a_sword Sword_Idle
Jump_in_the_air Jump_Loop
Jump_landing Jump_Land
Jump_take_off Jump_Start
Punch_cross_right_2 Punch_Cross
Punch_jab_left_2 Punch_Jab
Run_jog_forwards Jog_Fwd_Loop
Run_sprint Sprint_Loop
Sword_slash Sword_Attack
Walk_crouched_forwards Crouch_Fwd_Loop
Walk_formal Walk_Formal_Loop
Walk_forwards Walk_Loop
""".strip().splitlines())
LARGE = dict(line.split() for line in """
Melee_1H_Slash Melee_1H_Attack_Slice_Horizontal
Melee_1H_Stab Melee_1H_Attack_Stab
Melee_2H_Attack Melee_2H_Attack_Chop
Melee_Dualwield_Slash Melee_Dualwield_Attack_Slice
Melee_Unarmed_Kick Melee_Unarmed_Attack_Kick
Melee_Unarmed_Punch Melee_Unarmed_Attack_Punch_A
Dodge_Backwards Dodge_Backward
""".strip().splitlines())


def selections():
    group = None
    for line in Path(__file__).with_name('selections.txt').read_text(encoding='utf-8').splitlines():
        if not line or line.startswith('#'):
            continue
        if line.startswith('['):
            group = line[1:-1]
            continue
        k, name, title, *flags = line.split()
        yield k, name, title, group, flags


def rig_definition(person):
    # Rely on the real rest skeleton, including its parent order.
    script = Path(__file__).with_name('anchors.mjs')
    info = json.loads(subprocess.check_output(['node', script, person], cwd=ROOT.parent))
    return person, info['joints'], {key: np.asarray(v)*1e-5 for key, v in info['samples'].items()}


def encode_take(take, flags, profile):
    person, joints, samples = profile
    require(take.steps > 0 and not take.transforms, take.name + ' needs native rig')
    position, travel, kind = path(take, flags)
    rotations = orientations(take, joints, position, person, samples)
    floor = ground_clearance(take, flags)
    if 'loop' in flags:
        floor[-1] = floor[0]
    # 1/4096 m for horizontal translations, clearance and travel. Joint
    # quaternions use signed normalized int16 XYZW with hemisphere continuity.
    xyz = np.column_stack([position[:, 0], floor, position[:, 1], travel])
    require(np.max(np.abs(xyz)) < 7.99, 'translation overflow')
    root = np.rint(xyz*4096).astype('<i2')
    local = []
    for joint in joints[:len(rotations)]:
        m = rotations[joint['name']]
        if joint['parent']:
            m = transpose(rotations[joint['parent']]) @ m
        local.append(m)
    matrices = np.stack(local, axis=1)
    qs = quats(matrices)
    require(np.max(abs(matrix(qs)-matrices)) < 2e-5, take.name + ' invalid basis')
    if 'loop' in flags:
        # Match rotations, not quaternion signs (the character may spin).
        qs[-1] = qs[0]
    flips = np.where(np.sum(qs[:-1]*qs[1:], axis=2) < 0, -1, 1)
    qs[1:] *= flips.cumprod(axis=0)[..., None]
    packed = np.rint(qs*32767).astype('<i2')
    dynamic = np.any(packed[1:] != packed[:1], axis=(0, 2))
    blob = packed[0, ~dynamic].tobytes() + np.concatenate(
        [root, packed[:, dynamic].reshape(len(root), -1)], axis=1).tobytes()
    info = dict(frames=len(qs), joints=len(local), dynamic=np.flatnonzero(dynamic).tolist())
    if kind:
        info['travel'] = kind
    return info, blob


def excluded(name):
    if name in ('A_TPose', 'T-Pose'):
        return 'calibration'
    if name.endswith('_Pose') or name.startswith('Pistol_Aim_'):
        return 'static'
    if name.startswith(('EXPERIMENTAL_', 'Spawn_')):
        return 'scale'
    if name.startswith(('Skeletons_Death', 'Skeletons_Awaken_Floor', 'Skeletons_Spawn_')):
        return 'detached'
    return None


def build(out):
    default = rig_definition('heng')
    alternatives = {name: rig_definition(name) for name in ('xiu', 'xian', 'che', 'studio')}
    rigs = {k: Armature(key) for k, key in FILES.items()}
    native = {}
    clips, seen, routes = [], {}, {}
    data = bytearray()
    for k, name, title, group, flags in selections():
        stem = re.sub('[^a-z0-9]+', '-', name.lower())
        clip_id = k.lower() + '-' + stem
        take = rigs[k].sample(name)
        properties, block = encode_take(take, flags, default)
        key = sha256(block).hexdigest()
        require(key not in seen, f'{clip_id} duplicates {seen.get(key)}')
        seen[key] = clip_id
        require((k, name) not in routes, 'duplicate id')
        routes[k, name] = clip_id
        clip = dict(id=clip_id, title=title, group=group, rig=FILES[k], original=name,
                    loop='loop' in flags, tags=[flag for flag in flags if flag != 'loop'],
                    offset=len(data), **properties)
        clips.append(clip)
        data.extend(block)
        if 'plant' in flags or name in GROUND_FITS:
            # Keep the same clock. Only store a different curve if this
            # character's arm span, leg length or contact profile needs it.
            for person, skeleton in alternatives.items():
                other, alt = encode_take(take, flags, skeleton)
                if alt == block:
                    continue
                require(other['frames'] == clip['frames'], 'IK clock')
                clip.setdefault('corrections', {})[person] = dict(offset=len(data), **other)
                data.extend(alt)
    for k, arm in rigs.items():
        file = ROOT/'native'/(arm.key+'.glb')
        records = []
        for name, anim in arm.animations.items():
            row = dict(name=name, file=anim['extras']['sourceFile'])
            if (k, name) in routes:
                row['id'] = routes[k, name]
            elif name.endswith('_RM'):
                row.update(id=routes[k, name[:-3]], variant='root-motion')
            elif excluded(name):
                row['nativeOnly'] = excluded(name)
            elif k == 'K':
                row.update(id=routes['Q', KINEMIQ[name]], variant='retarget')
            elif k == 'L':
                row.update(id=routes['M', LARGE.get(name, name)], variant='large')
            else:
                raise ValueError('missing decision for '+name)
            records.append(row)
        native[arm.key] = dict(file='native/'+file.name, source=arm.key.split('-')[0],
                               sha256=sha256(file.read_bytes()).hexdigest(), tracks=records)
    out.mkdir(parents=True, exist_ok=True)
    index = dict(format='motion.community/1', fps=30, sources=SOURCES,
                 order=[j['name'] for j in default[1]], native=native,
                 data='poses.bin', sha256=sha256(data).hexdigest(), clips=clips)
    (out / 'index.json').write_text(json.dumps(index, indent=2, ensure_ascii=False)+'\n', encoding='utf-8')
    (out / 'poses.bin').write_bytes(data)
    subprocess.run(['node', Path(__file__).with_name('support.mjs'), out.resolve()], check=True, cwd=ROOT.parent)
    print(len(clips), 'motions in', len({c['group'] for c in clips}), 'groups,',
          sum(c['frames'] for c in clips), 'keys,', len(data), 'bytes')


if __name__ == '__main__':
    build(Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT)
