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


def weight_bearing(take, rot, offsets, position, person):
    """Match the source timing while replacing the short mascot's support contacts."""
    n = len(take.t)
    zero = np.zeros(n)
    palms = {}
    pushing = take.name == 'Push_Ups'
    palm = .027 if person in ('xian', 'che', 'studio') else .023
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
        radius = {'xian': .046, 'che': .050, 'studio': .060}.get(person, .061)
        hip_y = radius - np.minimum(*knees)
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
        wrist = np.column_stack([x, palm-hip_y+lift, z])
        fixed_arm(rot, side, sign, origin, wrist, offsets)
        rot[side+'Hand'] = pitch(-np.pi*.5 + lift*1.7)


def orientations(take, joints, position, person, samples):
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
        weight_bearing(take, rot, offsets, position, person)
    if take.name in GROUND_FITS:
        fit_floor(take, rot, {j['name']: np.asarray(j['rest']) for j in joints}, samples, person)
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

# These source takes were authored on a character with much shorter legs.
# Preserve duration and source upper-body motion, but restore distal contacts
# after changing the length of the thighs, shins and forearms.
GROUND_FITS = {'Sit_Floor_Down', 'Sit_Floor_Idle', 'Sit_Floor_StandUp', 'Sit_Ups',
               'Lie_Down', 'Lie_Idle', 'Lie_StandUp', 'Fixing_Kneeling', 'Death_A', 'Death_B'}


def ramp(x, start, end):
    u = np.clip((x-start)/(end-start), 0., 1.)
    return u*u*(3-2*u)


def fixed_leg(ray, pole, offsets, side):
    """Two-link IK in the plane of the ankle and knee pole."""
    a, b = (-offsets[side+key][1] for key in ('LowerLeg', 'Foot'))
    length = np.clip(np.linalg.norm(ray, axis=1, keepdims=True), abs(a-b)+.001, a+b-.001)
    axis = unit(ray)
    along = (a*a-b*b+length*length)/(2*length)
    bend = unit(pole-axis*np.sum(pole*axis, axis=1, keepdims=True))
    thigh = axis*along + bend*np.sqrt(np.maximum(0., a*a-along*along))
    shin = axis*length - thigh
    hinge = unit(np.cross(thigh, shin))
    return limb_axis(thigh, hinge), limb_axis(shin, hinge)


def depth(samples, name, rotation):
    return -np.min(rotation[:, 1] @ samples[name].T, axis=1)


def seated(rot, offsets, samples, weight, exercise, palm):
    # Iterate against the actual pelvic and thigh contours. One fixed seat
    # height causes the heels to slide as the pelvis rolls in a sit-up.
    h = depth(samples, 'hips', rot['hips'])
    zero = np.zeros_like(h)
    desired = {}
    for _ in range(4):
        updated = depth(samples, 'hips', rot['hips'])
        for side, short, sign in SIDES:
            femur = side+'UpperLeg'
            hip = rotate(rot['hips'], offsets[femur])
            x, z = (.134, .565) if exercise else ((.266, .385) if sign == 1 else (.237, .676))
            target = np.column_stack([sign*x+zero, .08-h, z+zero])
            pole = [0., 1., 0.] if exercise else [sign*.28, 1., 0.]
            thigh, shin = fixed_leg(target-hip, pole, offsets, side)
            updated = np.maximum(updated, depth(samples, femur, thigh)-hip[:, 1])
            desired[femur], desired[side+'LowerLeg'] = thigh, shin
            # Align the sole with the direction of the knee.
            yaw = np.arctan2(x-abs(hip[:, 0]), z-hip[:, 2])
            heading = np.column_stack([sign*np.sin(yaw), zero, np.cos(yaw)])
            desired[side+'Foot'] = desired[side+'Toes'] = align([0., 0., 1.], heading)
        h = updated
    if not exercise:
        # Brace behind the pelvis, palms facing down and fingers turned out.
        chest = sum(rotate(rot[a], offsets[b]) for a, b in
                    [('hips', 'spine'), ('spine', 'chest'), ('chest', 'upperChest')])
        for side, short, sign in SIDES:
            shoulder = chest + rotate(rot['upperChest'], offsets[side+'Clavicle'])
            shoulder += rotate(rot[side+'Clavicle'], offsets[side+'UpperArm'])
            wrist = np.column_stack([sign*.288+zero, palm-h, (-.288 if sign == 1 else -.175)+zero])
            fixed_arm(desired, side, sign, shoulder, wrist, offsets)
            swivel = np.deg2rad(57.)
            level = align([0., 0., 1.], [sign*np.sin(swivel), 0., np.cos(swivel)])
            desired[side+'Hand'] = level @ pitch(zero-np.pi*.5)
    for key, new in desired.items():
        rot[key] = blend(rot[key], new, weight[:, None])


def fit_floor(take, rot, offsets, samples, person):
    name = take.name
    h = take.p[take.armature.root][:, 1]
    f = np.arange(len(h))
    if name == 'Fixing_Kneeling':
        # The right knee bears weight, the opposite sole stays flat.
        knee = rotate(rot['hips'], offsets['rightUpperLeg']) + rotate(rot['rightUpperLeg'], offsets['rightLowerLeg'])
        height = depth(samples, 'rightLowerLeg', rot['rightLowerLeg'])-knee[:, 1]
        hip = rotate(rot['hips'], offsets['leftUpperLeg'])
        ankle = hip + rotate(rot['leftUpperLeg'], offsets['leftLowerLeg']) + rotate(rot['leftLowerLeg'], offsets['leftFoot'])
        ankle[:, 1] = .08-height
        thigh, shin = fixed_leg(ankle-hip, [1., .1, 1.], offsets, 'left')
        w = ramp(h, .68, .434)[:, None]
        rot['leftUpperLeg'] = blend(rot['leftUpperLeg'], thigh, w)
        rot['leftLowerLeg'] = blend(rot['leftLowerLeg'], shin, w)
        return
    if name.startswith('Sit_') or name.startswith('Lie_'):
        active = np.ones_like(h) if name == 'Sit_Ups' else ramp(h, .32, .082)
        if np.any(active):
            palm = .027 if person in ('xian', 'che', 'studio') else .023
            seated(rot, offsets, samples, active, name == 'Sit_Ups', palm)
        if name.startswith('Lie_'):
            phase = ramp(f, 30, 59) if name == 'Lie_Down' else ramp(f, 29, 0) if name == 'Lie_StandUp' else np.ones_like(h)
            lying(rot, offsets, samples, phase, side=True)
        return
    supine = name == 'Death_A'
    weight = ramp(f, 10, 17) if supine else ramp(f, 41, 56)
    lying(rot, offsets, samples, weight, side=False, supine=supine)


def swing_to_height(rotation, segment, rise):
    """Swing without twisting or changing the length of a bone."""
    vector = rotate(rotation, segment)
    lateral = vector.copy()
    lateral[:, 1] = 0.
    direction = unit(lateral)
    slope = np.broadcast_to(np.clip(rise/np.linalg.norm(segment), -.97, .97), vector.shape[:1])
    target = direction*np.sqrt(1.-slope*slope)[:, None]
    target[:, 1] = slope
    return align(vector, target) @ rotation


def lying(rot, offsets, samples, weight, side, supine=False):
    """Restore the contacts lost when substituting the long-limb skeleton."""
    # Work in world rotations. Once the pelvis and ribs are on the ground
    # solve the supports from there. No translation is written to a joint.
    q = dict(rot)
    legs = ['left'] if side else ['left', 'right']
    def offset(key, child):
        return rotate(q[key], offsets[child])[:, 1]

    if not side:
        tip = -np.pi*.5 if supine else np.pi*.5
        for key in ('hips', 'spine', 'chest', 'upperChest', 'neck', 'upperNeck', 'head'):
            correction = tip-np.arctan2(q[key][:, 2, 1], q[key][:, 1, 1])
            q[key] = pitch(correction) @ q[key]
        if not supine:
            # Let the face turn away from the floor.
            face = rotate(q['head'], [0., 0., 1.])
            q['head'] = align(face, [.98, -.18, 0.]) @ q['head']
    if side:
        # Hold the shoulder and the forearm in the same plane as the hip.
        q['leftUpperArm'] = swing_to_height(q['leftUpperArm'], offsets['leftLowerArm'], -.01)
    for _ in range(3):
        height = depth(samples, 'hips', q['hips'])
        if not side:
            height = np.maximum(height, depth(samples, 'chest', q['chest'])-
                                offset('hips', 'spine')-offset('spine', 'chest'))
        for leg in legs:
            key = leg+'UpperLeg'
            height = np.maximum(height, depth(samples, key, q[key])-offset('hips', key))
        for leg in legs:
            knee, ankle, thigh = (leg+t for t in ('LowerLeg', 'Foot', 'UpperLeg'))
            hip_y = height+offset('hips', thigh)
            knee_y = depth(samples, knee, q[knee]) if side else hip_y+.024
            q[thigh] = swing_to_height(q[thigh], offsets[knee], knee_y-hip_y)
            sole = depth(samples, ankle, q[ankle])
            q[knee] = swing_to_height(q[knee], offsets[ankle], sole-knee_y)
    y = height + offset('hips', 'spine') + offset('spine', 'chest')
    if not side:
        # Curve the upper back slightly toward its resting plane.
        target = depth(samples, 'chest', q['chest']) if supine else y
        q['chest'] = swing_to_height(q['chest'], offsets['upperChest'], target-y)
    y += offset('chest', 'upperChest')
    if side:
        q['upperChest'] = pitch(np.full_like(weight, -.17)) @ q['upperChest']
        origin = y + offset('upperChest', 'leftClavicle')
        target = depth(samples, 'leftUpperArm', q['leftUpperArm'])
        q['leftClavicle'] = swing_to_height(q['leftClavicle'], offsets['leftUpperArm'], target-origin)
        elbow = target+offset('leftUpperArm', 'leftLowerArm')
        q['leftLowerArm'] = swing_to_height(q['leftLowerArm'], offsets['leftHand'], .045-elbow)
    else:
        for arm in ('left', 'right'):
            clavicle, humerus, forearm, hand = (arm+t for t in ('Clavicle', 'UpperArm', 'LowerArm', 'Hand'))
            q[clavicle] = q['upperChest']
            shoulder = y+offset('upperChest', clavicle)+offset(clavicle, humerus)
            q[humerus] = swing_to_height(q[humerus], offsets[forearm], .057-shoulder)
            q[forearm] = swing_to_height(q[forearm], offsets[hand], .023)
    # The small head would otherwise be suspended where the mascot's
    # oversize head used to meet the floor.
    reach = sum(np.linalg.norm(offsets[k]) for k in ('upperNeck', 'head'))
    slope = (depth(samples, 'head', q['head'])+.011-y-offset('upperChest', 'neck'))/reach
    for key, child in [('neck', 'upperNeck'), ('upperNeck', 'head')]:
        q[key] = swing_to_height(q[key], offsets[child], slope*np.linalg.norm(offsets[child]))
    for key in q:
        if q[key] is not rot[key]:
            rot[key] = blend(rot[key], q[key], weight[:, None])
