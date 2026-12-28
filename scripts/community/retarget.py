"""Fit native world-space rotations to the repository's fixed-length rest pose."""
import numpy as np
from rig import align, blend, rotate, transpose, unit

SIDES = [('left', 'l', 1), ('right', 'r', -1)]
DIGITS = ['Thumb', 'Index', 'Middle', 'Ring', 'Little']


def limb_axis(direction, hinge):
    """-Y follows the long bone. +X is the axis of elbow/knee flexion."""
    y = -unit(direction)
    z = unit(np.cross(hinge, y))
    return np.stack([np.cross(y, z), y, z], axis=-1)


def spread_chain(pose, names, start, end, fractions):
    for bone, weight in zip(names, fractions):
        pose[bone] = blend(start, end, weight)


def pitch(angle):
    """Absolute X rotation in radians, one per frame."""
    s, c = np.sin(angle), np.cos(angle)
    zero = np.zeros_like(angle)
    return np.stack([zero+1, zero, zero, zero, c, -s, zero, s, c], axis=-1).reshape(-1, 3, 3)


def fixed_arm(rot, side, sign, origin, wrist, offsets):
    """Fixed-length arm with the elbow opening outward and behind the wrist."""
    a = -offsets[side+'LowerArm'][1]
    b = -offsets[side+'Hand'][1]
    ray = wrist-origin
    axis = unit(ray)
    length = np.clip(np.linalg.norm(ray, axis=1, keepdims=True), abs(a-b)+.001, a+b-.001)
    along = (a*a - b*b + length*length) / (2*length)
    pole = np.array([sign*.66, 0., -1.])
    bend = unit(pole-axis*np.sum(axis*pole, axis=1, keepdims=True))
    upper = axis*along + bend*np.sqrt(np.maximum(0., a*a - along*along))
    lower = axis*length - upper
    hinge = -unit(np.cross(upper, lower))
    rot[side+'UpperArm'] = limb_axis(upper, hinge)
    rot[side+'LowerArm'] = limb_axis(lower, hinge)


def weight_bearing(take, rot, offsets, position):
    """Match the source timing while replacing the short mascot's support contacts."""
    n = len(take.t)
    zero = np.zeros(n)
    palms = {}
    pushing = take.name == 'Push_Ups'
    if pushing:
        y = take.p['chest'][:, 1]
        level = (y-y.min()) / np.ptp(y)
        # Rotate the body around the feet. Keep both toe pivots and wrists fixed.
        leg = -sum(offsets['left'+k][1] for k in ('UpperLeg', 'LowerLeg', 'Foot'))
        shoulder = sum(offsets[k][1] for k in ('spine', 'chest', 'upperChest', 'leftClavicle', 'leftUpperArm'))
        ankle_pitch = np.deg2rad(73.)
        ankle_y = .08*np.cos(ankle_pitch) + .189*np.sin(ankle_pitch)
        angle = np.arccos((.215+.305*level-ankle_y)/(leg+shoulder))
        hip_y = ankle_y + leg*np.cos(angle)
        position[:, 0] = 0.
        position[:, 1] = leg*(np.sin(angle)-1)
        for key in ('hips', 'spine', 'chest', 'upperChest'):
            rot[key] = pitch(angle)
        for side, short, sign in SIDES:
            rot[side+'UpperLeg'] = rot[side+'LowerLeg'] = pitch(angle)
            rot[side+'Foot'] = rot[side+'Toes'] = pitch(zero+ankle_pitch)
            palms[side] = (sign*.267+zero, zero, .284-position[:, 1])
        head_angle = angle-.43
    else:
        # On a crawl the supporting diagonal changes every half cycle.
        # The opposite arm drives knee stride and lift, the native hip keeps
        # its sway. Avoid the implausible splay of the source's very short legs.
        rot['hips'] = pitch(zero+np.deg2rad(89.))
        knees = []
        for side, short, sign in SIDES:
            hand = take.p['hand.'+short]
            other = take.p['hand.'+('r' if short == 'l' else 'l')]
            lift = np.clip((other[:, 1]-.126)/.186, 0., 1.)
            reach = .73*(other[:, 2]-.795)-.02
            spread = sign*(.046+.085*lift)
            down = np.sqrt(offsets[side+'LowerLeg'][1]**2-reach**2-spread**2)
            thigh = np.column_stack([spread, -down, reach])
            rot[side+'UpperLeg'] = limb_axis(thigh, [1., 0., 0.])
            knees.append(-down+rotate(rot['hips'], offsets[side+'UpperLeg'])[:, 1])
            rot[side+'LowerLeg'] = pitch(np.deg2rad(93.+lift*7))
            rot[side+'Foot'] = rot[side+'Toes'] = pitch(np.deg2rad(146.+lift*6))
            height = np.clip((hand[:, 1]-.125)*.56, 0., .12)
            palms[side] = (sign*.228-position[:, 0], height, .398+.89*(hand[:, 2]-.795))
        hip_y = .061 - np.minimum(*knees)
        angle = np.arccos((.413-hip_y)/.39)
        for key in ('spine', 'chest', 'upperChest'):
            rot[key] = pitch(angle)
        head_angle = angle-.76
    spread_chain(rot, ['neck', 'upperNeck', 'head'], rot['upperChest'], pitch(head_angle), [.45, .69, 1.])
    chest = sum(rotate(rot[a], offsets[b]) for a, b in
                [('hips', 'spine'), ('spine', 'chest'), ('chest', 'upperChest')])
    for side, short, sign in SIDES:
        x, lift, z = palms[side]
        rot[side+'Clavicle'] = rot['upperChest']
        origin = chest + rotate(rot['upperChest'], offsets[side+'Clavicle']+offsets[side+'UpperArm'])
        wrist = np.column_stack([x, .023-hip_y+lift, z])
        fixed_arm(rot, side, sign, origin, wrist, offsets)
        rot[side+'Hand'] = pitch(-np.pi*.5 + lift*1.7)


def orientations(take, joints, position):
    a, d = take.armature, take.delta
    rot = {'hips': d(a.root)}
    if a.kay:
        rot['spine'], rot['upperChest'], rot['head'] = d('spine'), d('chest'), d('head')
        rot['chest'] = blend(rot['spine'], rot['upperChest'], .5)
        spread_chain(rot, ['neck', 'upperNeck'], rot['upperChest'], rot['head'], [.34, .56])
    else:
        rot.update(spine=d('spine_01'), chest=d('spine_02'), upperChest=d('spine_03'),
                   neck=d('neck_01'), head=d('Head'))
        rot['upperNeck'] = blend(rot['neck'], rot['head'], .36)
    for prefix, short, sign in SIDES:
        suffix = ('.' if a.kay else '_') + short
        hand, arm = 'hand'+suffix, 'upperarm'+suffix
        # KayKit has no clavicles and moves the upper-arm origin directly.
        # Transfer the shoulder excursion to a rotation, never a bone stretch.
        parent = 'chest' if a.kay else 'spine_03'
        delta = rotate(transpose(rot['upperChest']), take.p[arm] - take.p[parent])
        change = delta - (a.rest[arm][:3, 3] - a.rest[parent][:3, 3])
        reach = abs(a.rest[arm][0, 3]) * .75
        offset = [sign*reach, 0., 0.]
        change[:, 0] = sign*np.maximum(-reach*.25, change[:, 0]*sign)
        rot[prefix+'Clavicle'] = rot['upperChest'] @ align(offset, offset + change)
        joint_names = [('UpperArm', 'upperarm'), ('LowerArm', 'lowerarm'),
                       ('UpperLeg', 'upperleg' if a.kay else 'thigh'),
                       ('LowerLeg', 'lowerleg' if a.kay else 'calf')]
        for slot, native in joint_names:
            bone = native+suffix
            # The released +Y axes point down the limb on all four rigs.
            hinge = [0., sign, 0.] if slot.endswith('Arm') else [1., 0., 0.]
            rot[prefix+slot] = d(bone) @ limb_axis(a.rest[bone][:3, 1], hinge)
        rot[prefix+'Foot'] = d('foot'+suffix)
        rot[prefix+'Toes'] = d(('toes' if a.kay else 'ball')+suffix)
        # Palm normal is -Z in the target bind, -Y in the T-pose.
        palm = np.array([[0., -sign, 0.], [0., 0., 1.], [-sign, 0., 0.]])
        rot[prefix+'Hand'] = d(hand) @ palm
        if a.kay:
            continue
        for digit in DIGITS:
            for j in range(1, 4):
                bone = ('pinky' if digit == 'Little' else digit.lower()) + '_0' + str(j) + suffix
                axis = a.rest[bone][:3, 1]
                finger = align(-palm[:, 1], axis) @ palm
                rot[prefix+digit+str(j)] = d(bone) @ finger
    if a.kay and take.name in ('Push_Ups', 'Crawling'):
        offsets = {j['name']: np.asarray(j['rest']) for j in joints}
        weight_bearing(take, rot, offsets, position)
    return rot


def ground_clearance(take, flags):
    """Retain flight without placing a crouching or supine character at standing height."""
    name = take.name
    f = take.source_floor()
    if 'water' in flags:
        # Preserve hip motion relative to the water surface. Use a 1.45 m
        # preview water line. No vertical foot constraint is applied.
        return 1.45 + take.p[take.armature.root][:, 1]
    if 'ledge' in flags:
        return np.maximum(0., f-f[0]) / (f[-1]-f[0])
    if 'air' in flags:
        return .32 + (f - f[0]) * .5
    if name.startswith('Jump_Full'):
        # The long source holds the aerial pose once in the middle of the
        # jump. Its feet skim zero there because world gravity is external.
        # Give the preview one continuous arc, keeping the exact source clock.
        airborne = np.flatnonzero(f > .01)
        start, end = airborne[0]-1, airborne[-1]+1
        u = np.clip((np.arange(len(f))-start)/(end-start), 0., 1.)
        peak = .36 if 'Long' in name else .19
        return peak*4*u*(1-u)
    if name in ('Jump_Start', 'Jump_Land'):
        gap = np.maximum(0., f)
        if name == 'Jump_Start':
            u = np.clip((np.arange(len(f)) - np.argmax(f)) / max(1, take.steps-np.argmax(f)), 0., 1.)
            return gap*(1-u) + .32*u
        u = np.clip(1 - np.arange(len(f))/max(1, len(f)*.22), 0., 1.)
        return gap*(1-u) + .32*u
    if name.startswith(('Running', 'Sprint', 'Jog_', 'Dodge_', 'Skeletons_Taunt', 'Skeletons_Awaken_',
                        'Melee_1H_Attack_Jump', 'Melee_Unarmed_Smash')):
        return np.maximum(0., f-.003) * (1.6 if take.armature.key == 'kaykit-medium' else 1.)
    if name == 'Roll':
        # A roll transfers support from feet to hands, shoulder and back.
        h = take.p['pelvis'][:, 1]
        return np.minimum(np.maximum(0., f), np.maximum(0., h-.86))
    return np.zeros_like(f)


def path(take, flags):
    a = take.armature
    source = take.p[a.root][:, [0, 2]]
    scale = .47 if a.large else 1.
    position = scale * (source - a.rest[a.root][[0, 2], 3])
    travel = np.zeros_like(source)
    name = take.name
    kind = None
    if name+'_RM' in a.animations:
        other = a.sample(name+'_RM')
        travel = other.p['root'][:, [0, 2]] - take.p['root'][:, [0, 2]]
        kind = 'native-root'
    elif name.startswith(('Walk_', 'Move_climb', 'Hit_knockback', 'Dodge_')) and a.key != 'quaternius':
        # KinemIQ and KayKit put displacement on the pelvis, including a
        # slight side drift on the two straight-ahead walking takes.
        displacement = position[-1] - position[0]
        u = (take.t / take.t[-1])[:, None]
        if 'loop' not in flags:
            u = u*u*(3-2*u)
        travel = u * displacement
        position -= travel
        kind = 'hip-displacement'
    if 'loop' in flags:
        position[-1] = position[0]
    return position, travel, kind
