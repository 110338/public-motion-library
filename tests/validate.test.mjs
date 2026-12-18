import test from 'node:test';
import assert from 'node:assert/strict';
import { validateArtifact, CHECK_META } from '../src/core/validate.js';
import { renderPackFiles, parsePackJsonFiles } from '../src/core/files.js';
import { makeValidArtifact, makeValidFiles, FIXED_TIME, previewPngHeader } from './helpers.mjs';
import { buildPackFromBvh } from '../src/core/pack.js';

test('完整投稿：8 项普通程序检查全部通过，0 次大模型调用', async () => {
  const { artifact, preview } = await makeValidArtifact();
  const files = await renderPackFiles({ ...artifact, previewBytes: preview });
  const report = await validateArtifact({ ...artifact, files, checksumsText: Buffer.from(files['CHECKSUMS.sha256']).toString('utf8') }, { now: FIXED_TIME });
  assert.equal(report.passed, true, report.checks.filter((c) => !c.pass).map((c) => `${c.id}: ${c.message}`).join('\n'));
  assert.deepEqual(report.checks.map((c) => c.id), CHECK_META.map((c) => c.id));
  assert.equal(report.summary.passed, 8);
  assert.equal(report.summary.failed, 0);
  assert.equal(report.modelCalls, 0);
  assert.equal(report.scope, 'motion-only');
  assert.equal(report.lifecycle, 'experimental');
  assert.match(report.fingerprint.motionSha256, /^[a-f0-9]{64}$/);
  assert.equal(report.checks.find((c) => c.id === 'standard').message.includes('衡'), true);
  assert.equal(report.checks.find((c) => c.id === 'reuse').message.includes('岫'), true);
  // 只验证动作本身：没有剧情/世界规则检查项
  const all = report.checks.map((c) => `${c.label}${c.message}`).join(' ');
  assert.ok(!/开门|推窗|门|窗|剧情|NPC|quest|door|window/i.test(all));
});

test('同一个动作包、同一份 motion 指纹在衡与岫两个角色上复用通过', async () => {
  const { artifact, preview } = await makeValidArtifact();
  const files = await renderPackFiles({ ...artifact, previewBytes: preview });
  const report = await validateArtifact({ ...artifact, files }, { now: FIXED_TIME });
  assert.equal(report.reuseProof.oneMotionFile, 'motion.json');
  assert.equal(report.reuseProof.motionSha256, report.fingerprint.motionSha256);
  assert.deepEqual(report.reuseProof.characters.map((c) => c.id), ['heng', 'xiu']);
  assert.ok(report.reuseProof.characters.every((c) => c.playable));
  assert.equal(report.reuseProof.sameMotionSignatureForBothCharacters, true);
  assert.notEqual(report.playback.heng.heightSeen, report.playback.xiu.heightSeen, '换了比例后身高应体现角色差异');
  assert.equal(report.playback.xiu.frameCount, report.playback.heng.frameCount);
  assert.equal(report.playback.xiu.jointCount, report.playback.heng.jointCount);
  // 复用不产生第二份逐角色动画：标准动作样本中只有 23 个槽位、317 帧
  assert.equal(Object.keys(report.playback).length, 2);
});

test('未确认来源与授权：校验停在 metadata，不可提交', async () => {
  const { artifact, preview } = await makeValidArtifact({ confirmed: false });
  const files = await renderPackFiles({ ...artifact, previewBytes: preview });
  const report = await validateArtifact({ ...artifact, files }, { now: FIXED_TIME });
  assert.equal(report.passed, false);
  const metadata = report.checks.find((c) => c.id === 'metadata');
  assert.equal(metadata.pass, false);
  assert.match(metadata.message, /确认素材来源与授权/);
  assert.equal(report.failed.includes('metadata'), true);
  assert.equal(report.checks.filter((c) => c.id !== 'metadata').every((c) => c.pass), true);
});

test('缺少来源许可或来源链接会被 metadata 检查拦截', async () => {
  const { artifact, preview } = await makeValidArtifact();
  const noLicense = { ...artifact, manifest: structuredClone(artifact.manifest) };
  noLicense.manifest.source.licenseId = '';
  let files = await renderPackFiles({ ...noLicense, previewBytes: preview });
  let report = await validateArtifact({ ...noLicense, files }, { now: FIXED_TIME });
  assert.equal(report.checks.find((c) => c.id === 'metadata').pass, false);

  const noUrl = { ...artifact, manifest: structuredClone(artifact.manifest) };
  noUrl.manifest.source.url = '';
  files = await renderPackFiles({ ...noUrl, previewBytes: preview });
  report = await validateArtifact({ ...noUrl, files }, { now: FIXED_TIME });
  assert.equal(report.checks.find((c) => c.id === 'metadata').pass, false);
  assert.match(report.checks.find((c) => c.id === 'metadata').message, /来源链接/);
});

test('文件被改一个字节：integrity 校验和检查失败', async () => {
  const { artifact, preview } = await makeValidArtifact();
  const files = await renderPackFiles({ ...artifact, previewBytes: preview });
  const tampered = { ...files, 'pack.json': new TextEncoder().encode(Buffer.from(files['pack.json']).toString('utf8').replace('原型演示', '冒名作者')) };
  const report = await validateArtifact({ ...artifact, files: tampered, checksumsText: Buffer.from(files['CHECKSUMS.sha256']).toString('utf8') }, { now: FIXED_TIME });
  assert.equal(report.passed, false);
  const integrity = report.checks.find((c) => c.id === 'integrity');
  assert.equal(integrity.pass, false);
  assert.match(integrity.message, /pack\.json 的 SHA-256 不一致/);
});

test('动作样本损坏：motion 与 playback 检查都不会通过', async () => {
  const { artifact, preview } = await makeValidArtifact();
  const broken = structuredClone(artifact);
  broken.motion.samples[10][3] = null;
  const files = await renderPackFiles({ ...broken, previewBytes: preview });
  const report = await validateArtifact({ ...broken, files }, { now: FIXED_TIME });
  assert.equal(report.passed, false);
  assert.equal(report.checks.find((c) => c.id === 'motion').pass, false);
  assert.equal(report.checks.find((c) => c.id === 'standard').pass, false);
  assert.equal(report.checks.find((c) => c.id === 'reuse').pass, false);
});

test('兼容信息不能偷偷夹带世界规则，缺失必需槽位会被拦截', async () => {
  const { artifact, preview } = await makeValidArtifact();
  const world = { ...artifact, compatibility: structuredClone(artifact.compatibility) };
  world.compatibility.worldRules = { openDoor: 'if NPC near door' };
  let files = await renderPackFiles({ ...world, previewBytes: preview });
  let report = await validateArtifact({ ...world, files }, { now: FIXED_TIME });
  assert.equal(report.checks.find((c) => c.id === 'rig').pass, false);
  assert.match(report.checks.find((c) => c.id === 'rig').message, /世界规则/);

  const missing = { ...artifact, compatibility: structuredClone(artifact.compatibility) };
  missing.compatibility.missingRequired = ['leftHand'];
  files = await renderPackFiles({ ...missing, previewBytes: preview });
  report = await validateArtifact({ ...missing, files }, { now: FIXED_TIME });
  assert.equal(report.checks.find((c) => c.id === 'rig').pass, false);
});

test('预览图不是 PNG 或太小会失败；损坏的输入不抛异常', async () => {
  const { artifact } = await makeValidArtifact();
  const bad = { ...artifact, previewBytes: new TextEncoder().encode('not a png') };
  const files = await renderPackFiles({ ...bad, previewBytes: bad.previewBytes });
  const report = await validateArtifact({ ...bad, files }, { now: FIXED_TIME });
  assert.equal(report.checks.find((c) => c.id === 'preview').pass, false);
  const tiny = { ...artifact, previewBytes: previewPngHeader(120, 80) };
  const tinyReport = await validateArtifact({ ...tiny }, { now: FIXED_TIME });
  assert.equal(tinyReport.checks.find((c) => c.id === 'preview').pass, false);
  const garbage = await validateArtifact({ manifest: {}, motion: null, compatibility: null, sourceText: '' }, { now: FIXED_TIME });
  assert.equal(garbage.passed, false);
  assert.equal(garbage.checks.length, 8);
  assert.equal(garbage.checks.every((c) => typeof c.message === 'string' && c.message.length > 0), true);
});
