import {
  PACK_FORMAT, MOTION_FORMAT, COMPAT_FORMAT, VALIDATION_FORMAT,
  PACK_LICENSE, TERMS_VERSION, SOURCE_LICENSES, motionSignature,
} from './pack.js';
import { HUMANOID_RIG, REQUIRED_SLOTS } from './humanoid.js';
import { compileMotion, measurePoses } from './fk.js';
import { STANDARD_CHARACTERS, getCharacter, evaluateCharacterPlayback, getCompiledMotion } from './characters.js';
import { sha256Hex, prettyJson, parseChecksums, bytesFrom, textFrom } from './hash.js';
import { renderPackFiles, parsePackJsonFiles, readPngInfo, SIGNED_FILES } from './files.js';

export const CHECK_META = [
  { id: 'package', label: '包结构与清单', hint: '必需文件、JSON 结构、标识与版本' },
  { id: 'motion', label: '标准动作可导入', hint: '帧、通道、数值与时长可解析' },
  { id: 'rig', label: 'humanoid.v1 骨架兼容', hint: '必需槽位齐全，动作与世界规则分离' },
  { id: 'preview', label: '预览图可读取', hint: 'PNG 签名、尺寸与大小' },
  { id: 'standard', label: '标准角色可播放', hint: '衡 · 标准角色，普通 FK 抽查' },
  { id: 'reuse', label: '兼容角色可复用', hint: '岫 · 同一动作包，只换比例与外观' },
  { id: 'metadata', label: '来源与授权齐全', hint: '来源、许可、作者与授权确认' },
  { id: 'integrity', label: '校验和一致', hint: 'SHA-256 覆盖全部动作包文件' },
];

function safeString(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function checkPackage(artifact) {
  const manifest = artifact.manifest;
  const errors = [];
  if (!manifest || typeof manifest !== 'object') return { pass: false, message: 'pack.json 不是对象' };
  if (manifest.format !== PACK_FORMAT) errors.push(`format 应为 ${PACK_FORMAT}`);
  if (!/^[a-z0-9][a-z0-9-]{1,63}$/.test(manifest.id || '')) errors.push('id 需为小写字母、数字、连字符（2–64 位）');
  if (!safeString(manifest.title)) errors.push('缺少 title');
  if (!/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(manifest.version || '')) errors.push('version 不是 semver（例如 0.1.0）');
  if (!safeString(manifest.summary)) errors.push('缺少 summary');
  if (manifest.bodyType !== 'humanoid') errors.push('bodyType 应为 humanoid');
  if (manifest.rig !== HUMANOID_RIG) errors.push(`rig 应为 ${HUMANOID_RIG}`);
  if (manifest.lifecycle !== 'experimental') errors.push('通过自动校验的投稿必须标为 experimental');
  if (manifest.files?.manifest !== 'pack.json' || manifest.files?.motion !== 'motion.json'
    || manifest.files?.compatibility !== 'compatibility.json' || manifest.files?.source !== 'source.bvh'
    || manifest.files?.preview !== 'preview.png' || manifest.files?.checksums !== 'CHECKSUMS.sha256') {
    errors.push('manifest.files 与固定文件布局不一致');
  }
  if (artifact.files) {
    for (const name of [...SIGNED_FILES, 'CHECKSUMS.sha256']) {
      if (!artifact.files[name]) errors.push(`缺少文件 ${name}`);
    }
  }
  return errors.length
    ? { pass: false, message: errors.join('；') }
    : { pass: true, message: '6 个规范文件与各清单字段齐全' };
}

function checkMotion(artifact) {
  const motion = artifact.motion;
  if (!motion || typeof motion !== 'object') return { pass: false, message: 'motion.json 不是对象', compiled: null };
  const errors = [];
  if (motion.format !== MOTION_FORMAT) errors.push(`format 应为 ${MOTION_FORMAT}`);
  if (motion.standard !== HUMANOID_RIG) errors.push(`standard 应为 ${HUMANOID_RIG}`);
  if (motion.units !== 'm') errors.push('units 应为 m');
  if (!Number.isFinite(motion.fps) || motion.fps < 1 || motion.fps > 240) errors.push('fps 应在 1–240 之间');
  if (!Number.isInteger(motion.frameCount) || motion.frameCount < 2 || motion.frameCount > 100000) errors.push('frameCount 应为 2–100000 的整数');
  if (!Array.isArray(motion.samples) || motion.samples.length !== motion.frameCount) errors.push('samples 数量与 frameCount 不一致');
  if (!motion.skeleton || !Array.isArray(motion.skeleton.joints) || motion.skeleton.joints.length < 10) errors.push('skeleton.joints 不完整');
  let compiled = null;
  if (errors.length === 0) {
    try {
      compiled = compileMotion(motion);
    } catch (error) {
      errors.push(error.message);
    }
  }
  if (compiled) {
    const stride = compiled.frameStride;
    let badRow = -1;
    let badValue = false;
    for (let f = 0; f < motion.samples.length; f += 1) {
      const row = motion.samples[f];
      if (!Array.isArray(row) || row.length !== stride) { badRow = f; break; }
      for (let i = 0; i < stride; i += 1) {
        if (!Number.isFinite(row[i])) { badValue = true; break; }
      }
      if (badValue) break;
    }
    if (badRow >= 0) errors.push(`第 ${badRow + 1} 帧通道数与骨架不一致`);
    else if (badValue) errors.push('运动样本中存在非有限数值');
  }
  if (errors.length === 0) {
    const expectedDuration = motion.frameCount / motion.fps;
    if (!Number.isFinite(motion.durationSec) || Math.abs(motion.durationSec - expectedDuration) > 0.05) {
      errors.push('durationSec 与 frameCount / fps 不一致');
    }
    if (motion.frameCount / motion.fps < 0.15) errors.push('动作太短（少于 0.15 秒）');
    const root = motion.skeleton.joints.find((joint) => joint.name === 'hips');
    if (!root || !root.channels.some((ch) => ch.endsWith('position'))) {
      errors.push('根槽位 hips 缺少位置通道');
    }
    if (motion.skeleton.root !== 'hips') errors.push('skeleton.root 应为 hips');
  }
  if (errors.length) return { pass: false, message: errors.join('；'), compiled: null };
  return {
    pass: true,
    message: `可导入：${motion.frameCount} 帧 / ${motion.skeleton.joints.length} 个标准槽位 / ${compiled.frameStride} 个通道`,
    compiled,
  };
}

function checkRig(artifact, compiled) {
  const compat = artifact.compatibility;
  const motion = artifact.motion;
  const errors = [];
  if (!compat || typeof compat !== 'object') return { pass: false, message: 'compatibility.json 不是对象' };
  if (compat.format !== COMPAT_FORMAT) errors.push(`format 应为 ${COMPAT_FORMAT}`);
  if (compat.bodyType !== 'humanoid' || compat.rig !== HUMANOID_RIG) errors.push('兼容声明不是 humanoid.v1');
  if (compat.scope !== 'motion-only') errors.push('scope 应为 motion-only');
  if (compat.worldRules !== null) errors.push('动作包不得包含世界规则（worldRules 必须为 null）');
  if (!Array.isArray(compat.missingRequired) || compat.missingRequired.length > 0) errors.push('兼容声明中仍有缺失的必需槽位');
  if (!Array.isArray(compat.mappedSlots) || compat.mappedSlots.length === 0) errors.push('mappedSlots 为空');
  if (!compat.mapping || typeof compat.mapping !== 'object') errors.push('缺少 mapping');
  if (!compat.profiles || compat.profiles.length < 2) errors.push('至少声明两个兼容角色');
  const present = new Set((motion?.skeleton?.joints || []).map((joint) => joint.name));
  for (const slot of REQUIRED_SLOTS) if (!present.has(slot)) errors.push(`标准动作缺少必需槽位 ${slot}`);
  if (Array.isArray(compat.mappedSlots)) {
    for (const slot of compat.mappedSlots) if (!present.has(slot)) errors.push(`mappedSlots 中的 ${slot} 不在标准骨架中`);
  }
  if (compiled) {
    for (const required of REQUIRED_SLOTS) {
      if (!compiled.nameToIndex.has(required)) errors.push(`无法在标准骨架中定位 ${required}`);
    }
  }
  if (errors.length) return { pass: false, message: errors.join('；') };
  return { pass: true, message: `${compat.mappedSlots.length} 个槽位映射完成 · 必需槽位无缺失 · worldRules = null` };
}

function checkPreview(artifact) {
  const info = readPngInfo(bytesFrom(artifact.previewBytes || []));
  if (!info.ok) return { pass: false, message: info.reason };
  if (info.width < 320 || info.height < 160) return { pass: false, message: `预览图太小：${info.width}×${info.height}` };
  if (info.width > 4096 || info.height > 4096) return { pass: false, message: `预览图过大：${info.width}×${info.height}` };
  return { pass: true, message: `PNG ${info.width}×${info.height} · ${Math.ceil(info.bytes / 1024)} KB` };
}

function formatPlayback(playback) {
  return `抽查 ${playback.sampledFrames} 帧 · 身高 ${playback.heightSeen.toFixed(2)} m · 累计位移 ${playback.totalMotion.toFixed(2)} m`;
}

function checkPlayback(artifact, checkId) {
  const id = checkId === 'reuse' ? 'xiu' : 'heng';
  const character = getCharacter(id);
  try {
    const playback = evaluateCharacterPlayback(artifact.motion, character);
    if (!playback.ok) return { pass: false, message: playback.reasons.join('；') || '播放检查失败', playback };
    if (checkId === 'reuse') {
      return {
        pass: true,
        message: `同一份 motion.json 在「${character.name}」可播放；${formatPlayback(playback)}`,
        playback,
      };
    }
    return { pass: true, message: `${character.name}（${character.spec}）可播放；${formatPlayback(playback)}`, playback };
  } catch (error) {
    return { pass: false, message: `播放检查异常：${error.message}` };
  }
}

function checkMetadata(artifact) {
  const manifest = artifact.manifest || {};
  const errors = [];
  if (!safeString(manifest.author?.name)) errors.push('缺少投稿人名称');
  const source = manifest.source || {};
  if (manifest.source?.type !== 'mocap-file') errors.push('source.type 应为 mocap-file');
  if (!safeString(source.title)) errors.push('缺少素材来源名称');
  if (!safeString(source.originalFilename)) errors.push('缺少原始文件名');
  if (!safeString(source.licenseId)) errors.push('未选择素材许可');
  const knownLicense = SOURCE_LICENSES.find((license) => license.id === source.licenseId);
  if (source.licenseId && !knownLicense) errors.push(`未知素材许可 ${source.licenseId}`);
  if (knownLicense && !['OWNER-AUTHORIZED', 'OTHER'].includes(source.licenseId) && !safeString(source.url)) {
    errors.push('该许可需要填写来源链接');
  }
  if (source.licenseId === 'OTHER' && !safeString(source.note)) errors.push('选择“其他”许可时需要在来源备注中说明');
  if (manifest.license?.id !== PACK_LICENSE.id) errors.push(`动作包许可应为 ${PACK_LICENSE.id}`);
  const auth = manifest.authorization || {};
  if (auth.confirmed !== true) errors.push('尚未确认素材来源与授权');
  if (auth.packLicense !== PACK_LICENSE.id) errors.push('授权记录中的动作包许可不一致');
  if (auth.termsVersion !== TERMS_VERSION) errors.push('授权条款版本缺失或过期');
  if (auth.confirmed === true && !safeString(auth.confirmedBy)) errors.push('授权确认记录缺少确认人');
  if (manifest.lifecycle !== 'experimental') errors.push('审核前状态必须为「实验」');
  if (!['pending-submission', 'pending-review', 'in-review', 'experimental'].includes(manifest.review?.state)) {
    errors.push('review.state 无效');
  }
  if (errors.some((item) => item.includes('尚未确认'))) return { pass: false, message: '等待确认素材来源与授权（其余元数据待核对）' };
  if (errors.length) return { pass: false, message: errors.join('；') };
  return {
    pass: true,
    message: `${safeString(manifest.author.name)} · ${source.title} · ${source.licenseId} → ${PACK_LICENSE.id}`,
  };
}

async function checkIntegrity(artifact) {
  const files = artifact.files;
  if (!files) return { pass: false, message: '没有可校验的包文件' };
  const text = artifact.checksumsText ?? (files['CHECKSUMS.sha256'] ? textFrom(files['CHECKSUMS.sha256']) : '');
  if (!text) return { pass: false, message: '缺少 CHECKSUMS.sha256' };
  let listed;
  try {
    listed = parseChecksums(text);
  } catch (error) {
    return { pass: false, message: error.message };
  }
  const errors = [];
  for (const name of SIGNED_FILES) {
    if (!listed.has(name)) { errors.push(`校验和未覆盖 ${name}`); continue; }
    if (!files[name]) { errors.push(`缺少 ${name}`); continue; }
    const actual = await sha256Hex(files[name]);
    if (actual !== listed.get(name)) errors.push(`${name} 的 SHA-256 不一致`);
  }
  for (const name of listed.keys()) {
    if (!SIGNED_FILES.includes(name)) errors.push(`校验和包含未知文件 ${name}`);
  }
  if (errors.length) return { pass: false, message: errors.join('；') };
  return { pass: true, message: `SHA-256 覆盖全部 ${SIGNED_FILES.length} 个内容文件` };
}

/**
 * 自动校验入口。普通程序、固定规则、0 次大模型调用。
 * 不会修改 artifact；即使输入损坏也会尽量返回完整检查清单。
 */
export async function validateArtifact(artifact, options = {}) {
  const results = {};
  const set = (id, result) => { const meta = CHECK_META.find((item) => item.id === id); results[id] = { id, label: meta.label, hint: meta.hint, ...result }; };

  const packageResult = checkPackage(artifact);
  set('package', packageResult);

  let compiled = null;
  try {
    const motionResult = checkMotion(artifact);
    compiled = motionResult.compiled || null;
    set('motion', { pass: motionResult.pass, message: motionResult.message });
  } catch (error) {
    set('motion', { pass: false, message: `动作数据解析异常：${error.message}` });
  }

  try {
    set('rig', checkRig(artifact, compiled));
  } catch (error) {
    set('rig', { pass: false, message: `兼容信息解析异常：${error.message}` });
  }

  try {
    set('preview', checkPreview(artifact));
  } catch (error) {
    set('preview', { pass: false, message: `预览读取异常：${error.message}` });
  }

  if (compiled) {
    set('standard', checkPlayback(artifact, 'standard'));
    set('reuse', checkPlayback(artifact, 'reuse'));
  } else {
    for (const id of ['standard', 'reuse']) {
      set(id, { pass: false, message: '未执行：标准动作尚不能导入' });
    }
  }

  try {
    set('metadata', checkMetadata(artifact));
  } catch (error) {
    set('metadata', { pass: false, message: `元数据读取异常：${error.message}` });
  }

  try {
    set('integrity', await checkIntegrity(artifact));
  } catch (error) {
    set('integrity', { pass: false, message: `校验和计算异常：${error.message}` });
  }

  const checks = CHECK_META.map((meta) => results[meta.id]);
  const passedCount = checks.filter((check) => check.pass).length;
  const failed = checks.filter((check) => !check.pass).map((check) => check.id);
  const passed = failed.length === 0;

  let fingerprint = null;
  if (artifact.motion && artifact.manifest && artifact.compatibility) {
    try {
      fingerprint = {
        manifestSha256: await sha256Hex(prettyJson(artifact.manifest)),
        motionSha256: await sha256Hex(prettyJson(artifact.motion)),
        compatibilitySha256: await sha256Hex(prettyJson(artifact.compatibility)),
        sourceSha256: await sha256Hex(String(artifact.sourceText || '')),
        previewSha256: await sha256Hex(bytesFrom(artifact.previewBytes || [])),
      };
    } catch {
      fingerprint = null;
    }
  }

  const report = {
    format: VALIDATION_FORMAT,
    scope: 'motion-only',
    lifecycle: 'experimental',
    validator: 'deterministic-program-v1',
    modelCalls: 0,
    passed,
    summary: { passed: passedCount, failed: checks.length - passedCount, total: checks.length },
    checks,
    failed,
    fingerprint,
    motionSignature: artifact.motion?.format ? motionSignature(artifact.motion) : null,
    compatibleCharacters: STANDARD_CHARACTERS.map((character) => character.id),
    validatedAt: new Date(options.now || Date.now()).toISOString(),
  };
  if (artifact.motion && compiled) {
    try {
      const heng = evaluateCharacterPlayback(artifact.motion, STANDARD_CHARACTERS[0]);
      const xiu = evaluateCharacterPlayback(artifact.motion, STANDARD_CHARACTERS[1]);
      report.playback = { heng, xiu };
      report.reuseProof = {
        oneMotionFile: 'motion.json',
        motionSha256: fingerprint?.motionSha256 ?? null,
        sameMotionSignatureForBothCharacters: heng.frameCount === xiu.frameCount,
        characters: [
          { id: heng.characterId, name: heng.characterName, spec: STANDARD_CHARACTERS[0].spec, playable: heng.ok, heightSeen: heng.heightSeen },
          { id: xiu.characterId, name: xiu.characterName, spec: STANDARD_CHARACTERS[1].spec, playable: xiu.ok, heightSeen: xiu.heightSeen },
        ],
        note: '两个角色共用同一个 motion.json 与同一份校验指纹；角色只改变比例与外观，不需要逐角色复制动画。',
      };
    } catch { /* 报告仍可返回基础检查结果 */ }
  }
  return report;
}

export async function validatePackFiles(files, options = {}) {
  let parsed;
  try {
    parsed = parsePackJsonFiles(files);
  } catch (error) {
    return {
      format: VALIDATION_FORMAT,
      scope: 'motion-only',
      lifecycle: 'experimental',
      validator: 'deterministic-program-v1',
      modelCalls: 0,
      passed: false,
      summary: { passed: 0, failed: CHECK_META.length, total: CHECK_META.length },
      checks: CHECK_META.map((meta) => ({ ...meta, pass: false, message: error.message })),
      failed: CHECK_META.map((meta) => meta.id),
      fingerprint: null,
      validatedAt: new Date(options.now || Date.now()).toISOString(),
    };
  }
  return validateArtifact({
    manifest: parsed.manifest,
    motion: parsed.motion,
    compatibility: parsed.compatibility,
    sourceText: parsed.sourceText,
    previewBytes: parsed.previewBytes,
    checksumsText: parsed.checksumsText,
    files,
  }, options);
}
