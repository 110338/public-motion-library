import { compileMotion, solveFrame, measurePoses } from './fk.js';

/**
 * humanoid.v1 兼容角色。角色只提供外观与比例，
 * 不携带任何动作、剧情或者世界规则。
 */
// The two drawing figures share the original channels. The shoulder pivot
// belongs inside the deltoid, so a smaller shoulder girdle also moves the bind.
export const FIGURES=['xian','che'];
export const STANDARD_CHARACTERS = [
  {
    id: 'heng',
    name: '衡',
    role: '标准角色',
    title: '标准体 · 基准比例',
    spec: '1.72 m 基准体',
    description: '标准 humanoid.v1 角色，作为可播放性的基准。',
    jointScale: {},
    translationScale: 1,
    palette: {
      base: '#e8e1d0',
      shade: '#a9a18f',
      accent: '#4867ff',
      accentSoft: '#a8b4ff',
      face: '#101113',
      outline: 'rgba(5, 6, 8, 0.78)',
    },
  },
  {
    id: 'xiu',
    name: '岫',
    role: '兼容角色',
    title: '长臂体 · 比例变体',
    spec: '臂 +10% · 腿 −5% · 躯干 +3%',
    description: '与衡共用 humanoid.v1 槽位，只改变肢体长度和外观；套用同一动作包，不复制逐角色动画。',
    jointScale: {
      leftUpperArm: 1.10,
      leftLowerArm: 1.08,
      rightUpperArm: 1.10,
      rightLowerArm: 1.08,
      leftUpperLeg: 0.95,
      leftLowerLeg: 0.95,
      rightUpperLeg: 0.95,
      rightLowerLeg: 0.95,
      leftFoot: 1.02,
      rightFoot: 1.02,
      spine: 1.04,
      chest: 1.04,
      upperChest: 1.02,
    },
    translationScale: 0.98,
    palette: {
      base: '#f2b56b',
      shade: '#c17c3d',
      accent: '#39d5c8',
      accentSoft: '#bdf5ef',
      face: '#111316',
      outline: 'rgba(7, 8, 10, 0.8)',
    },
  },
  {
    id: 'studio',
    name: '林',
    role: '动作检查与重定向参考',
    title: '标准体 · 运动装',
    spec: '标准体 · 固定骨长',
    description: '自然比例的运动装参考人物，骨架与衡兼容。',
    jointScale: {},
    translationScale: 1,
    palette: { base:'#3268c9', shade:'#29364b', accent:'#42cfbb', accentSoft:'#c8e0ee', face:'#1f2530', outline:'#141e29' },
  },
  ...FIGURES.map((id,i)=>({
    id,name:i?'澈':'弦',role:'人体造型参考',title:i?'男体 · 造型参考':'女体 · 造型参考',
    spec:'标准腿长 · 独立塑形',
    description:'用头、胸廓和骨盆的体块关系检查动作。关闭面部后使用带方向线的素面。',
    jointScale:i?{}:{leftUpperArm:116/139,rightUpperArm:116/139},
    translationScale:1,
    palette:{base:'#eff3f7',shade:'#bac9db',accent:'#6985a8',accentSoft:'#a6c9eb',face:'#e9eff6',outline:'#284260'},
  })),
];

export const CHARACTER_BY_ID = new Map(STANDARD_CHARACTERS.map((character) => [character.id, character]));

export function getCharacter(id) {
  return CHARACTER_BY_ID.get(id) || STANDARD_CHARACTERS[0];
}

const rigCache = new WeakMap();
export function getCompiledMotion(motion) {
  if (!rigCache.has(motion)) rigCache.set(motion, compileMotion(motion));
  return rigCache.get(motion);
}

export function computeCharacterPose(motion, characterOrId, frameIndex, options = {}) {
  const character = typeof characterOrId === 'string' ? getCharacter(characterOrId) : characterOrId;
  const rig = options.rig || getCompiledMotion(motion);
  const frame = ((Math.floor(frameIndex) % motion.frameCount) + motion.frameCount) % motion.frameCount;
  const values = motion.samples[frame];
  const solved = solveFrame(rig, values, {
    jointScale: character.jointScale,
    translationScale: character.translationScale ?? 1,
    groundAlign: options.groundAlign !== false,
  });
  const byName = {};
  for (let i = 0; i < rig.joints.length; i += 1) byName[rig.joints[i].name] = solved.positions[i];
  return {
    frame,
    positions: solved.positions,
    rotations: solved.rotations,
    byName,
    rig,
  };
}

/**
 * 只读、确定性的播放检查。对整段动作等距抽查最多 33 帧。
 */
export function evaluateCharacterPlayback(motion, characterOrId) {
  const character = typeof characterOrId === 'string' ? getCharacter(characterOrId) : characterOrId;
  const rig = getCompiledMotion(motion);
  const frameCount = motion.frameCount;
  const stride = Math.max(1, Math.ceil(frameCount / 32));
  const indices = [];
  for (let i = 0; i < frameCount; i += stride) indices.push(i);
  if (indices[indices.length - 1] !== frameCount - 1) indices.push(frameCount - 1);
  const poses = [];
  let finite = true;
  let heightSeen = 0;
  let totalMotion = 0;
  let maxFrameDelta = 0;
  let previous = null;
  for (const index of indices) {
    let pose;
    try {
      pose = computeCharacterPose(motion, character, index, { rig });
    } catch (error) {
      return {
        characterId: character.id,
        characterName: character.name,
        ok: false,
        reason: error.message,
        sampledFrames: indices.length,
        heightSeen: 0,
        totalMotion: 0,
        maxFrameDelta: 0,
        finite: false,
      };
    }
    poses.push(pose.positions);
    if (!pose.positions.every((p) => p.every(Number.isFinite))) finite = false;
    let frameMinY = Infinity;
    let frameMaxY = -Infinity;
    for (const p of pose.positions) {
      frameMinY = Math.min(frameMinY, p[1]);
      frameMaxY = Math.max(frameMaxY, p[1]);
    }
    heightSeen = Math.max(heightSeen, frameMaxY - frameMinY);
    if (previous) {
      let delta = 0;
      for (let i = 0; i < pose.positions.length; i += 1) {
        delta += Math.hypot(
          pose.positions[i][0] - previous[i][0],
          pose.positions[i][1] - previous[i][1],
          pose.positions[i][2] - previous[i][2],
        );
      }
      totalMotion += delta;
      maxFrameDelta = Math.max(maxFrameDelta, delta);
    }
    previous = pose.positions;
  }
  const measured = measurePoses(rig, poses);
  const reasons = [];
  if (!finite) reasons.push('存在非有限坐标');
  if (heightSeen < 1.25 || heightSeen > 2.35) reasons.push(`角色身高范围 ${heightSeen.toFixed(2)} m 超出 1.25–2.35 m`);
  if (totalMotion < 0.05) reasons.push('采样帧之间几乎没有动作变化');
  if (indices.length < 2) reasons.push('采样帧不足');
  return {
    characterId: character.id,
    characterName: character.name,
    role: character.role,
    ok: reasons.length === 0,
    reasons,
    sampledFrames: indices.length,
    frameCount,
    jointCount: rig.joints.length,
    heightSeen: Number(heightSeen.toFixed(3)),
    totalMotion: Number(totalMotion.toFixed(3)),
    maxFrameDelta: Number(maxFrameDelta.toFixed(3)),
    bounds: {
      minX: measured.minX, maxX: measured.maxX,
      minY: measured.minY, maxY: measured.maxY,
      minZ: measured.minZ, maxZ: measured.maxZ,
    },
    finite,
  };
}
