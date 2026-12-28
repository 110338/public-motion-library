/**
 * 纯 JavaScript 正向运动学。
 * 只处理骨架、通道、旋转和根位移，不包含任何对象、场景或世界规则。
 */

export const DEG2RAD = Math.PI / 180;

// glTF XYZW. Compose the local Euler channels in the rig's declared order.
export function jointQuaternion(joint,values) {
  let x=0,y=0,z=0,w=1;
  joint.channels.forEach((c,i)=>{
    if (!c.endsWith('rotation')) return;
    const t=values[joint.start+i]*DEG2RAD/2, a=Math.sin(t), b=Math.cos(t);
    if (c[0]==='X') [x,y,z,w]=[x*b+w*a,y*b+z*a,z*b-y*a,w*b-x*a];
    if (c[0]==='Y') [x,y,z,w]=[x*b-z*a,y*b+w*a,z*b+x*a,w*b-y*a];
    if (c[0]==='Z') [x,y,z,w]=[x*b+y*a,y*b-x*a,z*b+w*a,w*b-z*a];
  });
  return [x,y,z,w];
}

export function identity3() {
  return [1, 0, 0, 0, 1, 0, 0, 0, 1];
}

export function multiply3(a, b) {
  return [
    a[0] * b[0] + a[1] * b[3] + a[2] * b[6],
    a[0] * b[1] + a[1] * b[4] + a[2] * b[7],
    a[0] * b[2] + a[1] * b[5] + a[2] * b[8],
    a[3] * b[0] + a[4] * b[3] + a[5] * b[6],
    a[3] * b[1] + a[4] * b[4] + a[5] * b[7],
    a[3] * b[2] + a[4] * b[5] + a[5] * b[8],
    a[6] * b[0] + a[7] * b[3] + a[8] * b[6],
    a[6] * b[1] + a[7] * b[4] + a[8] * b[7],
    a[6] * b[2] + a[7] * b[5] + a[8] * b[8],
  ];
}

export function multiplyVec3(m, v) {
  return [
    m[0] * v[0] + m[1] * v[1] + m[2] * v[2],
    m[3] * v[0] + m[4] * v[1] + m[5] * v[2],
    m[6] * v[0] + m[7] * v[1] + m[8] * v[2],
  ];
}

export function transpose3(m) {
  return [m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]];
}

export function axisRotation(axis, radians) {
  const c = Math.cos(radians);
  const s = Math.sin(radians);
  if (axis === 'X') return [1, 0, 0, 0, c, -s, 0, s, c];
  if (axis === 'Y') return [c, 0, s, 0, 1, 0, -s, 0, c];
  if (axis === 'Z') return [c, -s, 0, s, c, 0, 0, 0, 1];
  throw new Error(`未知旋转轴：${axis}`);
}

/**
 * BVH 的通道顺序即矩阵相乘顺序：
 * 通道 [Zrotation, Yrotation, Xrotation] → Rz · Ry · Rx。
 */
export function eulerMatrix(channels, values, start = 0) {
  let matrix = identity3();
  for (let k = 0; k < channels.length; k += 1) {
    const channel = channels[k];
    if (!channel.endsWith('rotation')) continue;
    const axis = channel[0].toUpperCase();
    const angle = Number(values[start + k]);
    if (!Number.isFinite(angle)) {
      throw new Error(`通道 ${channel} 出现非有限数值`);
    }
    matrix = multiply3(matrix, axisRotation(axis, angle * DEG2RAD));
  }
  return matrix;
}

/**
 * 把 {name,parent,offset,channels} 的关节列表编译成可逐帧求解的结构。
 * 关节必须按父节点先于子节点的顺序排列。
 */
export function compileRig(joints, frameStride) {
  const nameToIndex = new Map();
  let stride = 0;
  const compiled = joints.map((joint, index) => {
    if (!joint || typeof joint.name !== 'string' || joint.name.length === 0) {
      throw new Error(`第 ${index} 个关节缺少名称`);
    }
    if (nameToIndex.has(joint.name)) {
      throw new Error(`关节名称重复：${joint.name}`);
    }
    let parentIndex = -1;
    if (joint.parent !== null && joint.parent !== undefined) {
      if (!nameToIndex.has(joint.parent)) {
        throw new Error(`关节 ${joint.name} 的父节点 ${joint.parent} 未先出现`);
      }
      parentIndex = nameToIndex.get(joint.parent);
    } else if (index !== 0) {
      throw new Error(`只有根关节可以没有父节点：${joint.name}`);
    }
    const offset = Array.isArray(joint.offset) ? joint.offset : joint.rest;
    if (!Array.isArray(offset) || offset.length !== 3 || offset.some((v) => !Number.isFinite(Number(v)))) {
      throw new Error(`关节 ${joint.name} 的 rest/offset 无效`);
    }
    const channels = joint.channels;
    if (!Array.isArray(channels) || channels.length === 0) {
      throw new Error(`关节 ${joint.name} 缺少通道`);
    }
    const start = stride;
    stride += channels.length;
    nameToIndex.set(joint.name, index);
    return {
      name: joint.name,
      parentIndex,
      parent: joint.parent ?? null,
      rest: offset.map(Number),
      channels,
      start,
      rotationStart: joint.rotationStart,
    };
  });
  const finalStride = frameStride ?? stride;
  if (finalStride !== stride) {
    throw new Error(`帧长度不匹配：关节通道共 ${stride} 个，声明 ${finalStride} 个`);
  }
  return {
    joints: compiled,
    nameToIndex,
    rootIndex: 0,
    frameStride: stride,
  };
}

export function compileBvh(bvh) {
  // BVH 解析器按先序展开，天然保证父先于子；偶发非拓扑顺序时在这里稳定整理。
  const byName = new Map(bvh.joints.map((joint) => [joint.name, joint]));
  const ordered = [];
  const visited = new Set();
  function visit(joint) {
    if (visited.has(joint.name)) return;
    if (joint.parent && !visited.has(joint.parent)) {
      const parent = byName.get(joint.parent);
      if (!parent) throw new Error(`找不到父关节 ${joint.parent}`);
      visit(parent);
    }
    visited.add(joint.name);
    ordered.push(joint);
  }
  for (const joint of bvh.joints) visit(joint);
  return compileRig(ordered, bvh.channelCount);
}

export function compileMotion(motion) {
  const skeleton = motion?.skeleton;
  if (!skeleton || !Array.isArray(skeleton.joints)) {
    throw new Error('motion.json 缺少 skeleton.joints');
  }
  const stride = skeleton.joints.reduce((sum, joint) => sum + joint.channels.length, 0);
  return compileRig(skeleton.joints, stride);
}

/**
 * 求解一帧。
 * @param {ReturnType<typeof compileRig>} rig
 * @param {ArrayLike<number>} values 单帧扁平通道值
 * @param {{jointScale?: Record<string, number>, translationScale?: number, groundAlign?: boolean, footNames?: string[]}} options
 */
export function solveFrame(rig, values, options = {}) {
  const jointScale = options.jointScale || {};
  const translationScale = options.translationScale ?? 1;
  const count = rig.joints.length;
  const positions = new Array(count);
  const rotations = new Array(count);
  for (let i = 0; i < count; i += 1) {
    const joint = rig.joints[i];
    const base = joint.start;
    for (let k = 0; k < joint.channels.length; k += 1) {
      const value = Number(values[base + k]);
      if (!Number.isFinite(value)) {
        throw new Error(`关节 ${joint.name} 第 ${k} 个通道不是有限数值`);
      }
    }
    const localRotation = eulerMatrix(joint.channels, values, base);
    const scale = jointScale[joint.name] ?? 1;
    const local = [joint.rest[0] * scale, joint.rest[1] * scale, joint.rest[2] * scale];
    for (let k = 0; k < joint.channels.length; k += 1) {
      const channel = joint.channels[k];
      if (channel.endsWith('position')) {
        const axis = 'XYZ'.indexOf(channel[0].toUpperCase());
        if (axis >= 0) {
          local[axis] += Number(values[base + k]) * translationScale;
        }
      }
    }
    if (joint.parentIndex < 0) {
      positions[i] = local;
      rotations[i] = localRotation;
    } else {
      const parentPosition = positions[joint.parentIndex];
      const parentRotation = rotations[joint.parentIndex];
      const moved = multiplyVec3(parentRotation, local);
      positions[i] = [
        parentPosition[0] + moved[0],
        parentPosition[1] + moved[1],
        parentPosition[2] + moved[2],
      ];
      rotations[i] = multiply3(parentRotation, localRotation);
    }
  }

  if (options.groundAlign) {
    const names = options.footNames || ['leftFoot', 'rightFoot', 'leftToes', 'rightToes'];
    let minY = Infinity;
    for (let i = 0; i < count; i += 1) {
      if (names.includes(rig.joints[i].name)) minY = Math.min(minY, positions[i][1]);
    }
    if (Number.isFinite(minY)) {
      for (let i = 0; i < count; i += 1) positions[i] = [positions[i][0], positions[i][1] - minY, positions[i][2]];
    }
  }
  return { positions, rotations };
}

/**
 * 测量一组姿势的身高范围与活动幅度。只读动作数值。
 */
export function measurePoses(rig, positionsList) {
  let minY = Infinity;
  let maxY = -Infinity;
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  let finite = true;
  let totalMotion = 0;
  let previous = null;
  let maxDelta = 0;
  let heightSeen = 0;
  const hipsIndex = rig.nameToIndex.get('hips') ?? 0;
  for (const positions of positionsList) {
    let frameMinY = Infinity;
    let frameMaxY = -Infinity;
    for (let i = 0; i < positions.length; i += 1) {
      const p = positions[i];
      if (!Number.isFinite(p[0]) || !Number.isFinite(p[1]) || !Number.isFinite(p[2])) finite = false;
      minX = Math.min(minX, p[0]); maxX = Math.max(maxX, p[0]);
      minY = Math.min(minY, p[1]); maxY = Math.max(maxY, p[1]);
      minZ = Math.min(minZ, p[2]); maxZ = Math.max(maxZ, p[2]);
      frameMinY = Math.min(frameMinY, p[1]); frameMaxY = Math.max(frameMaxY, p[1]);
    }
    heightSeen = Math.max(heightSeen, frameMaxY - frameMinY);
    if (previous) {
      let delta = 0;
      for (let i = 0; i < positions.length; i += 1) {
        const dx = positions[i][0] - previous[i][0];
        const dy = positions[i][1] - previous[i][1];
        const dz = positions[i][2] - previous[i][2];
        delta += Math.sqrt(dx * dx + dy * dy + dz * dz);
      }
      totalMotion += delta;
      maxDelta = Math.max(maxDelta, delta);
    }
    previous = positions;
  }
  return {
    finite,
    minY, maxY, minX, maxX, minZ, maxZ,
    heightSeen,
    totalMotion,
    maxFrameDelta: maxDelta,
    hips: positionsList.length ? positionsList[0][hipsIndex] : null,
  };
}

export function distance3(a, b) {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

export function roundNumber(value, digits = 6) {
  if (!Number.isFinite(value)) return value;
  const factor = 10 ** digits;
  const rounded = Math.round(value * factor) / factor;
  return Object.is(rounded, -0) ? 0 : rounded;
}
