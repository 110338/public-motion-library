/**
 * humanoid.v1 标准骨架槽位与来源骨架映射。
 * 动作库只认“身体槽位”；某个世界拿它开门还是推窗，不属于这里。
 */

export const HUMANOID_RIG = 'humanoid.v1';

export const HUMANOID_SLOTS = [
  { name: 'hips', parent: null, required: true, label: '骨盆 / 根', aliases: ['hips', 'hip', 'pelvis', 'bip01pelvis', 'root'] },
  { name: 'spine', parent: 'hips', required: true, label: '下脊椎', aliases: ['lowerback', 'spine', 'spine0', 'spine01', 'lower_spine'] },
  { name: 'chest', parent: 'spine', required: true, label: '胸椎', aliases: ['chest', 'spine1', 'spine02', 'abdomen', 'upperback'] },
  { name: 'upperChest', parent: 'chest', required: false, label: '上胸椎', aliases: ['upperchest', 'spine2', 'spine3', 'spine03'] },
  { name: 'neck', parent: 'upperChest', required: true, label: '颈部', aliases: ['neck', 'neck01', 'neck_01'] },
  { name: 'upperNeck', parent: 'neck', required: false, label: '上颈', aliases: ['neck1', 'neck2', 'neck_02', 'upperneck', 'neck02'] },
  { name: 'head', parent: 'upperNeck', required: true, label: '头部', aliases: ['head', 'head_end'] },
  { name: 'leftClavicle', parent: 'upperChest', required: false, label: '左锁骨', aliases: ['leftshoulder', 'leftclavicle', 'lclavicle', 'clavicle_l', 'shoulder_l', 'left_shoulder'] },
  { name: 'leftUpperArm', parent: 'leftClavicle', required: true, label: '左上臂', aliases: ['leftarm', 'leftupperarm', 'lupperarm', 'upperarm_l', 'upper_arm_l', 'arm_l'] },
  { name: 'leftLowerArm', parent: 'leftUpperArm', required: true, label: '左前臂', aliases: ['leftforearm', 'leftlowerarm', 'lforearm', 'forearm_l', 'left_forearm', 'lowerarm_l'] },
  { name: 'leftHand', parent: 'leftLowerArm', required: true, label: '左手', aliases: ['lefthand', 'lhand', 'hand_l', 'left_hand', 'wrist_l'] },
  { name: 'rightClavicle', parent: 'upperChest', required: false, label: '右锁骨', aliases: ['rightshoulder', 'rightclavicle', 'rclavicle', 'clavicle_r', 'shoulder_r', 'right_shoulder'] },
  { name: 'rightUpperArm', parent: 'rightClavicle', required: true, label: '右上臂', aliases: ['rightarm', 'rightupperarm', 'rupperarm', 'upperarm_r', 'upper_arm_r', 'arm_r'] },
  { name: 'rightLowerArm', parent: 'rightUpperArm', required: true, label: '右前臂', aliases: ['rightforearm', 'rightlowerarm', 'rforearm', 'forearm_r', 'right_forearm', 'lowerarm_r'] },
  { name: 'rightHand', parent: 'rightLowerArm', required: true, label: '右手', aliases: ['righthand', 'rhand', 'hand_r', 'right_hand', 'wrist_r'] },
  { name: 'leftUpperLeg', parent: 'hips', required: true, label: '左大腿', aliases: ['leftupleg', 'leftupperleg', 'lupleg', 'upperleg_l', 'upper_leg_l', 'left_thigh', 'thigh_l'] },
  { name: 'leftLowerLeg', parent: 'leftUpperLeg', required: true, label: '左小腿', aliases: ['leftleg', 'leftlowerleg', 'lleg', 'lowerleg_l', 'lower_leg_l', 'left_calf', 'calf_l'] },
  { name: 'leftFoot', parent: 'leftLowerLeg', required: true, label: '左脚', aliases: ['leftfoot', 'lfoot', 'foot_l', 'left_ankle'] },
  { name: 'leftToes', parent: 'leftFoot', required: false, label: '左脚趾', aliases: ['lefttoebase', 'lefttoes', 'lefttoe', 'ltoe', 'toe_l', 'left_toe'] },
  { name: 'rightUpperLeg', parent: 'hips', required: true, label: '右大腿', aliases: ['rightupleg', 'rightupperleg', 'rupleg', 'upperleg_r', 'upper_leg_r', 'right_thigh', 'thigh_r'] },
  { name: 'rightLowerLeg', parent: 'rightUpperLeg', required: true, label: '右小腿', aliases: ['rightleg', 'rightlowerleg', 'rleg', 'lowerleg_r', 'lower_leg_r', 'right_calf', 'calf_r'] },
  { name: 'rightFoot', parent: 'rightLowerLeg', required: true, label: '右脚', aliases: ['rightfoot', 'rfoot', 'foot_r', 'right_ankle'] },
  { name: 'rightToes', parent: 'rightFoot', required: false, label: '右脚趾', aliases: ['righttoebase', 'righttoes', 'righttoe', 'rtoe', 'toe_r', 'right_toe'] },
];

export const SLOT_BY_NAME = new Map(HUMANOID_SLOTS.map((slot) => [slot.name, slot]));
export const REQUIRED_SLOTS = HUMANOID_SLOTS.filter((slot) => slot.required).map((slot) => slot.name);
export const OPTIONAL_SLOTS = HUMANOID_SLOTS.filter((slot) => !slot.required).map((slot) => slot.name);

export function normalizeJointName(name) {
  return String(name)
    .replace(/^mixamorig[:_]?/i, '')
    .replace(/^bip0?1[:_]?/i, 'bip01')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

function detectStyle(bvh) {
  const normalized = new Set(bvh.joints.map((joint) => normalizeJointName(joint.name)));
  if (normalized.has('lowerback') && normalized.has('spine1') && !normalized.has('spine2')) return 'cmu';
  if (normalized.has('spine2')) return 'mixamo';
  return 'generic';
}

function nearestMappedAncestor(slotName, mappedSlots) {
  let current = SLOT_BY_NAME.get(slotName)?.parent ?? null;
  while (current && !mappedSlots.has(current)) current = SLOT_BY_NAME.get(current)?.parent ?? null;
  return current;
}

/**
 * 把一份已解析的 BVH 映射到 humanoid.v1。
 * 会检查被跳过的辅助关节是否在所有帧中保持零旋转，避免静默改写动作。
 */
export function mapBvhToHumanoid(bvh) {
  const style = detectStyle(bvh);
  const bySourceName = new Map(bvh.joints.map((joint) => [joint.name, joint]));
  const byNorm = new Map();
  for (const joint of bvh.joints) {
    const norm = normalizeJointName(joint.name);
    if (!byNorm.has(norm)) byNorm.set(norm, joint);
  }
  const used = new Set();
  const mapping = {};
  const sourceToSlot = {};
  const issues = [];

  for (const slot of HUMANOID_SLOTS) {
    let candidate = null;
    if (style === 'cmu') {
      if (slot.name === 'chest') candidate = byNorm.get('spine') || null;
      else if (slot.name === 'upperChest') candidate = byNorm.get('spine1') || null;
      else if (slot.name === 'spine') candidate = byNorm.get('lowerback') || null;
      else if (slot.name === 'upperNeck') candidate = byNorm.get('neck1') || null;
    }
    if (!candidate) {
      for (const alias of slot.aliases) {
        const found = byNorm.get(alias);
        if (found && !used.has(found.name)) { candidate = found; break; }
      }
    }
    if (candidate && used.has(candidate.name)) candidate = null;
    if (candidate) {
      mapping[slot.name] = candidate.name;
      sourceToSlot[candidate.name] = slot.name;
      used.add(candidate.name);
    }
  }

  if (!mapping.hips) {
    issues.push('根关节未匹配到 hips；请确认这是人形 BVH，且根关节名为 Hips / pelvis 等常见名称。');
  }

  const mappedSlots = new Set(Object.keys(mapping));
  const canonicalParent = {};
  const sourceParent = new Map(bvh.joints.map((joint) => [joint.name, joint.parent]));
  const sourceByNorm = new Map(bvh.joints.map((joint) => [normalizeJointName(joint.name), joint]));
  const bridgeBySlot = {};
  const bridgeNames = new Set();

  function ancestorPath(nodeName) {
    const path = [];
    let current = sourceParent.get(nodeName) ?? null;
    while (current) {
      path.push(current);
      current = sourceParent.get(current) ?? null;
    }
    return path;
  }

  const restWorld = new Map();
  for (const joint of bvh.joints) { // bvh.joints 已按先序排列
    const parentRest = joint.parent ? restWorld.get(joint.parent) || [0, 0, 0] : [0, 0, 0];
    restWorld.set(joint.name, [
      parentRest[0] + joint.offset[0],
      parentRest[1] + joint.offset[1],
      parentRest[2] + joint.offset[2],
    ]);
  }

  for (const slot of HUMANOID_SLOTS) {
    if (!mappedSlots.has(slot.name)) continue;
    const canonicalParentName = nearestMappedAncestor(slot.name, mappedSlots);
    canonicalParent[slot.name] = canonicalParentName;
    if (!canonicalParentName) continue;
    const parentSource = mapping[canonicalParentName];
    const nodeSource = mapping[slot.name];
    const path = ancestorPath(nodeSource);
    if (!path.includes(parentSource)) {
      issues.push(`${slot.name}（${nodeSource}）不是 ${canonicalParentName}（${parentSource}）的后代，骨架层级不兼容。`);
      delete canonicalParent[slot.name];
      continue;
    }
    const bridges = [];
    for (const name of path) {
      if (name === parentSource) break;
      bridges.push(name);
    }
    bridgeBySlot[slot.name] = bridges;
    for (const name of bridges) bridgeNames.add(name);
  }

  // 被跳过的辅助关节若带动画（非零旋转），说明简化会丢失动作，不能直接标准化。
  const unsafeBridges = [];
  for (const [slotName, bridges] of Object.entries(bridgeBySlot)) {
    if (bridges.length === 0) continue;
    for (const name of bridges) {
      const joint = bySourceName.get(name);
      if (!joint || sourceToSlot[name]) continue; // 本身就是标准槽位的祖先不算“跳过”
      let maxRotation = 0;
      let maxPosition = 0;
      for (const frame of bvh.frames) {
        for (let k = 0; k < joint.channels.length; k += 1) {
          const channel = joint.channels[k];
          const value = Math.abs(frame[joint.channelStart + k]);
          if (channel.endsWith('rotation')) maxRotation = Math.max(maxRotation, value);
          else if (channel.endsWith('position')) maxPosition = Math.max(maxPosition, value);
        }
      }
      if (maxRotation > 1e-4 || (maxPosition > 1e-6 && joint.parent !== null)) {
        unsafeBridges.push({ slot: slotName, joint: name, maxRotation, maxPosition });
      }
    }
  }
  for (const bridge of unsafeBridges) {
    issues.push(`标准槽位 ${bridge.slot} 与父槽位之间跳过了带旋转动画的辅助关节 ${bridge.joint}（最大旋转 ${bridge.maxRotation.toFixed(2)}°），需要先烘焙到标准槽位。`);
  }

  const missingRequired = REQUIRED_SLOTS.filter((slot) => !mappedSlots.has(slot));
  const missingOptional = OPTIONAL_SLOTS.filter((slot) => !mappedSlots.has(slot));
  const ignoredSourceJoints = bvh.joints
    .filter((joint) => !sourceToSlot[joint.name] && !bridgeNames.has(joint.name))
    .map((joint) => joint.name);

  const restOffset = {};
  for (const slot of HUMANOID_SLOTS) {
    if (!mappedSlots.has(slot.name)) continue;
    const sourceName = mapping[slot.name];
    const ownRest = restWorld.get(sourceName);
    const parentSlot = canonicalParent[slot.name];
    const parentRest = parentSlot ? restWorld.get(mapping[parentSlot]) : [0, 0, 0];
    restOffset[slot.name] = parentSlot
      ? [ownRest[0] - parentRest[0], ownRest[1] - parentRest[1], ownRest[2] - parentRest[2]]
      : [...restWorld.get(sourceName)];
  }

  // 防止某条声明链在映射后出现父子同体或循环。
  for (const slot of Object.keys(canonicalParent)) {
    if (canonicalParent[slot] === slot) {
      issues.push(`${slot} 的父槽位解析到了自己。`);
    }
  }

  const supported = missingRequired.length === 0 && issues.length === 0;
  return {
    rig: HUMANOID_RIG,
    bodyType: 'humanoid',
    style,
    supported,
    mapping,
    canonicalParent,
    bridgeBySlot,
    restOffset,
    missingRequired,
    missingOptional,
    ignoredSourceJoints,
    issues,
    sourceToSlot,
    _sourceNormLookup: sourceByNorm,
  };
}

/**
 * 从来源 BVH 抽取所有标准槽位的通道切片，便于 pack 构建时复用。
 */
export function collectSlotChannels(bvh, mapping) {
  const bySource = new Map(bvh.joints.map((joint) => [joint.name, joint]));
  return HUMANOID_SLOTS.filter((slot) => mapping.mapping[slot.name]).map((slot) => {
    const source = bySource.get(mapping.mapping[slot.name]);
    return {
      name: slot.name,
      label: slot.label,
      parent: mapping.canonicalParent[slot.name] ?? null,
      restOffset: mapping.restOffset[slot.name],
      channels: [...source.channels],
      sourceName: source.name,
      sourceChannelStart: source.channelStart,
    };
  });
}
