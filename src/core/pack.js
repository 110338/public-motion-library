import { parseBvh } from './bvh.js';
import {
  HUMANOID_RIG, HUMANOID_SLOTS, REQUIRED_SLOTS, OPTIONAL_SLOTS,
  mapBvhToHumanoid, collectSlotChannels,
} from './humanoid.js';
import { compileRig, compileMotion, solveFrame, measurePoses, roundNumber } from './fk.js';
import { STANDARD_CHARACTERS } from './characters.js';

export const PACK_FORMAT = 'motion-pack/1';
export const MOTION_FORMAT = 'motion-pack.motion/1';
export const COMPAT_FORMAT = 'motion-pack.compatibility/1';
export const VALIDATION_FORMAT = 'motion-pack.validation/1';
export const PACK_VERSION = '0.1.0';
export const PACK_LICENSE = {
  id: 'CC-BY-4.0',
  name: 'Creative Commons Attribution 4.0 International',
  short: 'CC BY 4.0',
  url: 'https://creativecommons.org/licenses/by/4.0/',
};
export const TERMS_VERSION = '2026-12-18';
export const STANDARD_HEIGHT_M = 1.72;

export const SOURCE_LICENSES = [
  {
    id: 'CMU-MOCAP',
    name: 'CMU Mocap Database（镜像页注明无使用限制）',
    short: 'CMU 公开动捕',
    url: 'http://mocap.cs.cmu.edu/',
    note: '来源页与镜像说明：CMU 未对原始数据的使用设置限制，BVH 转换者亦未追加限制。',
  },
  { id: 'CC0-1.0', name: 'CC0 1.0（公共领域贡献）', short: 'CC0', url: 'https://creativecommons.org/publicdomain/zero/1.0/' },
  { id: 'CC-BY-4.0', name: 'CC BY 4.0（署名）', short: 'CC BY 4.0', url: 'https://creativecommons.org/licenses/by/4.0/' },
  { id: 'CC-BY-SA-4.0', name: 'CC BY-SA 4.0（署名—相同方式共享）', short: 'CC BY-SA 4.0', url: 'https://creativecommons.org/licenses/by-sa/4.0/' },
  { id: 'OWNER-AUTHORIZED', name: '原创 / 已获得权利人授权', short: '已获授权', url: '' },
  { id: 'OTHER', name: '其他（请在来源备注中说明）', short: '其他', url: '' },
];

export class CompatibilityError extends Error {
  constructor(message, mapping) {
    super(message);
    this.name = 'CompatibilityError';
    this.mapping = mapping;
  }
}

export function makePackId(filename = 'motion', title = '') {
  const raw = String(filename).replace(/\.[^.]+$/, '');
  let slug = raw.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  if (!slug) slug = 'motion';
  if (!/^[a-z]/.test(slug)) slug = `motion-${slug}`;
  return slug.slice(0, 56);
}

export function suggestPackId(filename, title, metadata = {}) {
  if (metadata.packId) return metadata.packId;
  return makePackId(filename, title);
}

export function buildCompatibility(mapping, metrics) {
  const bridges = [...new Set(Object.values(mapping.bridgeBySlot).flat())];
  return {
    format: COMPAT_FORMAT,
    bodyType: 'humanoid',
    rig: HUMANOID_RIG,
    scope: 'motion-only',
    worldRules: null,
    sourceStyle: mapping.style,
    requiredSlots: [...REQUIRED_SLOTS],
    optionalSlots: [...OPTIONAL_SLOTS],
    mappedSlots: Object.keys(mapping.mapping),
    missingRequired: [...mapping.missingRequired],
    missingOptional: [...mapping.missingOptional],
    mapping: { ...mapping.mapping },
    canonicalParents: { ...mapping.canonicalParent },
    flattenedHelperJoints: bridges,
    ignoredSourceJoints: [...mapping.ignoredSourceJoints],
    checked: {
      requiredSlotsPresent: mapping.missingRequired.length === 0,
      helperJointsStatic: mapping.issues.every((issue) => !issue.includes('辅助关节')),
    },
    profiles: STANDARD_CHARACTERS.map((character) => ({
      id: character.id,
      name: character.name,
      role: character.role,
      spec: character.spec,
      rig: HUMANOID_RIG,
      compatible: true,
      retarget: {
        mode: 'copy-rotations-and-scale-bone-lengths',
        jointScale: { ...character.jointScale },
        translationScale: character.translationScale ?? 1,
        groundAlign: true,
      },
    })),
    retargetProtocol: {
      rotation: '逐关节复制来源旋转通道',
      translation: '根位移按角色 translationScale 缩放',
      boneLength: '按角色 jointScale 缩放标准槽位骨长',
      ground: '以最低脚部关节对齐 y=0',
      deterministic: true,
      generativeCalls: 0,
    },
    metrics: {
      standardHeightMeters: STANDARD_HEIGHT_M,
      normalizedHeightMeters: metrics.normalizedHeightMeters,
      hipTravelMeters: metrics.hipTravelMeters,
      rootMotion: metrics.rootMotion,
      loopCandidate: metrics.loopCandidate,
    },
  };
}

/**
 * 从 BVH 自动生成标准动作包（不含 preview.png；由浏览器或调用方补上）。
 * @param {{filename: string, text: string, metadata?: object, now?: Date}} input
 */
export function buildPackFromBvh({ filename, text, metadata = {}, now = new Date() }) {
  if (typeof text !== 'string') throw new Error('BVH 内容必须是文本');
  const sourceText = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const bvh = parseBvh(sourceText);
  const mapping = mapBvhToHumanoid(bvh);
  if (!mapping.supported) {
    const missing = mapping.missingRequired.length ? `缺少必需槽位：${mapping.missingRequired.join('、')}。` : '';
    const detail = mapping.issues.join(' ');
    throw new CompatibilityError(`无法生成 humanoid.v1 标准动作。${missing}${detail ? ` ${detail}` : ''}`.trim(), mapping);
  }

  const slots = collectSlotChannels(bvh, mapping);
  const rawJoints = slots.map((slot) => ({
    name: slot.name,
    parent: slot.parent,
    rest: slot.restOffset,
    channels: slot.channels,
  }));
  const rawRig = compileRig(rawJoints);
  const channelPlans = slots.map((slot) => ({
    sourceName: slot.sourceName,
    sourceStart: slot.sourceChannelStart,
    channels: slot.channels,
  }));
  const rawFrames = bvh.frames.map((frame) => {
    const row = [];
    for (const plan of channelPlans) {
      row.push(...frame.slice(plan.sourceStart, plan.sourceStart + plan.channels.length));
    }
    return row;
  });
  const rawPoses = rawFrames.map((frame) => solveFrame(rawRig, frame).positions);
  const rawMeasure = measurePoses(rawRig, rawPoses);
  if (!Number.isFinite(rawMeasure.heightSeen) || rawMeasure.heightSeen <= 1e-6) {
    throw new CompatibilityError('动作的骨架高度接近 0，无法做尺度标准化。', mapping);
  }
  const scale = STANDARD_HEIGHT_M / rawMeasure.heightSeen;

  const joints = slots.map((slot) => ({
    name: slot.name,
    parent: slot.parent,
    rest: slot.restOffset.map((value) => roundNumber(value * scale, 6)),
    channels: [...slot.channels],
  }));
  const samples = rawFrames.map((rawFrame) => {
    const row = new Array(rawFrame.length);
    let cursor = 0;
    for (const plan of channelPlans) {
      for (const channel of plan.channels) {
        const value = rawFrame[cursor];
        if (channel.endsWith('position')) row[cursor] = roundNumber(value * scale, 6);
        else row[cursor] = roundNumber(value, 5);
        cursor += 1;
      }
    }
    return row;
  });

  const fps = roundNumber(1 / bvh.frameTime, 4);
  const durationSec = roundNumber(bvh.frameCount / fps, 4);
  const motion = {
    format: MOTION_FORMAT,
    standard: HUMANOID_RIG,
    bodyType: 'humanoid',
    units: 'm',
    upAxis: 'Y',
    rotationUnits: 'degrees',
    eulerConvention: '按每关节 channels 顺序自左向右相乘；与 BVH 一致',
    normalizedHeightMeters: STANDARD_HEIGHT_M,
    fps,
    frameCount: bvh.frameCount,
    durationSec,
    loop: false,
    skeleton: {
      root: 'hips',
      jointCount: joints.length,
      joints,
    },
    samples,
  };

  const compiled = compileMotion(motion);
  const firstPose = solveFrame(compiled, samples[0]);
  const lastPose = solveFrame(compiled, samples[samples.length - 1]);
  const firstHips = firstPose.positions[compiled.nameToIndex.get('hips')];
  const lastHips = lastPose.positions[compiled.nameToIndex.get('hips')];
  const hipTravelMeters = Math.hypot(lastHips[0] - firstHips[0], lastHips[2] - firstHips[2]);
  let loopGap = 0;
  for (let i = 0; i < firstPose.positions.length; i += 1) {
    const a = firstPose.positions[i];
    const b = lastPose.positions[i];
    loopGap += Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  }
  loopGap = loopGap / firstPose.positions.length;
  const loopCandidate = hipTravelMeters < 0.2 && loopGap < 0.08;
  motion.loop = loopCandidate;
  motion.loopGapMeters = roundNumber(loopGap, 4);

  const metrics = {
    normalizedHeightMeters: STANDARD_HEIGHT_M,
    hipTravelMeters: roundNumber(hipTravelMeters, 3),
    loopGapMeters: roundNumber(loopGap, 4),
    loopCandidate,
    rootMotion: hipTravelMeters >= 0.2 ? 'traveling' : 'in-place',
    scaleApplied: roundNumber(scale, 6),
    rawHeight: roundNumber(rawMeasure.heightSeen, 4),
  };

  const title = metadata.title || filename.replace(/\.[^.]+$/, '') || '未命名动作';
  const packId = suggestPackId(filename, title, metadata);
  const summary = metadata.summary
    || `由 ${filename} 自动打包的 humanoid.v1 标准动作。只描述关节旋转、根位移与骨架要求，不含对象、场景或世界规则。`;
  const tags = Array.isArray(metadata.tags) && metadata.tags.length ? [...metadata.tags] : ['humanoid', 'mocap'];
  const actionId = metadata.actionId || packId;

  const manifest = {
    format: PACK_FORMAT,
    id: packId,
    title,
    version: PACK_VERSION,
    summary,
    action: {
      id: actionId,
      title,
      tags,
    },
    bodyType: 'humanoid',
    rig: HUMANOID_RIG,
    entry: 'mocap-upload',
    lifecycle: 'experimental',
    files: {
      manifest: 'pack.json',
      motion: 'motion.json',
      compatibility: 'compatibility.json',
      source: 'source.bvh',
      preview: 'preview.png',
      checksums: 'CHECKSUMS.sha256',
    },
    motion: {
      fps,
      frameCount: bvh.frameCount,
      durationSec,
      jointCount: joints.length,
      rootMotion: metrics.rootMotion,
      hipTravelMeters: metrics.hipTravelMeters,
      loop: loopCandidate,
    },
    source: {
      type: 'mocap-file',
      originalFilename: filename,
      title: metadata.sourceTitle || filename,
      url: metadata.sourceUrl || '',
      author: metadata.sourceAuthor || '',
      licenseId: metadata.sourceLicenseId || '',
      licenseName: metadata.sourceLicenseName || '',
      licenseUrl: metadata.sourceLicenseUrl || '',
      note: metadata.sourceNote || '',
    },
    license: { ...PACK_LICENSE },
    author: {
      name: metadata.authorName || '',
      github: metadata.authorGithub || '',
    },
    authorization: {
      packLicense: PACK_LICENSE.id,
      termsVersion: TERMS_VERSION,
      confirmed: false,
      confirmedBy: '',
      confirmedAt: null,
    },
    review: {
      state: 'pending-submission',
      label: '实验',
      note: '自动校验通过后以「实验」状态进入投稿审核；社区低分只触发复核，不自动删除。',
    },
    tools: {
      packer: 'public-motion-library/prototype@0.1.0',
      validator: 'deterministic-program-v1',
      modelCalls: 0,
    },
    createdAt: now.toISOString(),
  };
  if (metadata.authorName) manifest.author.name = metadata.authorName;
  if (metadata.authorGithub) manifest.author.github = metadata.authorGithub;
  if (metadata.sourceTitle) manifest.source.title = metadata.sourceTitle;
  if (metadata.sourceUrl) manifest.source.url = metadata.sourceUrl;

  const compatibility = buildCompatibility(mapping, metrics);

  const warnings = [];
  if (mapping.ignoredSourceJoints.length) {
    warnings.push(`未纳入标准骨架的来源关节：${mapping.ignoredSourceJoints.join('、')}`);
  }
  if (Object.values(mapping.bridgeBySlot).flat().length) {
    warnings.push(`已安全折叠的零旋转辅助关节：${[...new Set(Object.values(mapping.bridgeBySlot).flat())].join('、')}`);
  }

  return {
    bvh,
    mapping,
    slots,
    motion,
    compatibility,
    manifest,
    sourceText,
    metrics,
    warnings,
    created: {
      sourceBytes: new TextEncoder().encode(sourceText).length,
      standardBytes: new TextEncoder().encode(JSON.stringify(motion)).length,
    },
  };
}

export function applyAuthorization(manifest, { authorName, authorGithub, confirmed, now = new Date() }) {
  const next = JSON.parse(JSON.stringify(manifest));
  next.author.name = String(authorName || '').trim();
  next.author.github = String(authorGithub || '').trim().replace(/^@/, '');
  next.authorization = {
    ...next.authorization,
    packLicense: PACK_LICENSE.id,
    termsVersion: TERMS_VERSION,
    confirmed: Boolean(confirmed),
    confirmedBy: confirmed ? (next.author.name || next.author.github || '投稿人') : '',
    confirmedAt: confirmed ? now.toISOString() : null,
  };
  return next;
}

export function motionSignature(motion) {
  // 只依赖标准动作数据；两个角色共用这一份签名。
  return `${motion.format}:${motion.frameCount}:${motion.fps}:${motion.skeleton.joints.length}:${motion.samples.flat().length}`;
}
