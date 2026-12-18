import test from 'node:test';
import assert from 'node:assert/strict';
import { parseBvh, BvhParseError } from '../src/core/bvh.js';
import { mapBvhToHumanoid, REQUIRED_SLOTS } from '../src/core/humanoid.js';
import { buildPackFromBvh, CompatibilityError, applyAuthorization, PACK_FORMAT, MOTION_FORMAT, PACK_LICENSE } from '../src/core/pack.js';
import { createZip } from '../src/core/zip.js';
import { parseStoredZip, renderPackFiles, readPngInfo } from '../src/core/files.js';
import { fixtureText, fixtureMetadata, previewPngHeader, FIXED_TIME } from './helpers.mjs';

test('解析 CMU 07_01 BVH：31 个来源关节、317 帧、96 个通道', () => {
  const bvh = parseBvh(fixtureText);
  assert.equal(bvh.root, 'Hips');
  assert.equal(bvh.jointCount, 31);
  assert.equal(bvh.frameCount, 317);
  assert.equal(bvh.channelCount, 96);
  assert.equal(bvh.frames.length, 317);
  assert.equal(bvh.frames[0].length, 96);
  assert.ok(Math.abs(bvh.fps - 120.00048) < 0.001);
  assert.ok(bvh.frames.flat().every(Number.isFinite));
});

test('映射 humanoid.v1：必需槽位齐全，手指与零旋转辅助关节被如实记录', () => {
  const bvh = parseBvh(fixtureText);
  const mapping = mapBvhToHumanoid(bvh);
  assert.equal(mapping.supported, true, mapping.issues.join('；'));
  assert.equal(mapping.style, 'cmu');
  assert.equal(mapping.mapping.hips, 'Hips');
  assert.equal(mapping.mapping.spine, 'LowerBack');
  assert.equal(mapping.mapping.chest, 'Spine');
  assert.equal(mapping.mapping.upperChest, 'Spine1');
  assert.equal(mapping.mapping.leftUpperArm, 'LeftArm');
  for (const slot of REQUIRED_SLOTS) assert.ok(mapping.mapping[slot], `缺少映射 ${slot}`);
  assert.equal(mapping.missingRequired.length, 0);
  assert.ok(mapping.ignoredSourceJoints.includes('LeftHandIndex1'));
  assert.deepEqual(Object.values(mapping.bridgeBySlot).flat().sort(), ['LHipJoint', 'RHipJoint']);
});

test('自动打包：生成标准动作、预览之外的清单、兼容信息与指标', () => {
  const built = buildPackFromBvh({
    filename: '07_01.bvh', text: fixtureText,
    metadata: fixtureMetadata(), now: FIXED_TIME,
  });
  assert.equal(built.motion.format, MOTION_FORMAT);
  assert.equal(built.motion.frameCount, 317);
  assert.equal(built.motion.skeleton.jointCount, 23);
  assert.equal(built.motion.samples.length, 317);
  assert.equal(built.motion.samples[0].length, 72);
  assert.equal(built.motion.units, 'm');
  assert.equal(built.motion.normalizedHeightMeters, 1.72);
  assert.equal(built.motion.skeleton.joints[0].name, 'hips');
  assert.equal(built.compatibility.scope, 'motion-only');
  assert.equal(built.compatibility.worldRules, null);
  assert.equal(built.compatibility.missingRequired.length, 0);
  assert.equal(built.compatibility.profiles.length, 2);
  assert.equal(built.compatibility.profiles[1].id, 'xiu');
  assert.ok(built.metrics.hipTravelMeters > 3 && built.metrics.hipTravelMeters < 6);
  assert.equal(built.manifest.format, PACK_FORMAT);
  assert.equal(built.manifest.id, 'walk-natural-cmu-07-01');
  assert.equal(built.manifest.lifecycle, 'experimental');
  assert.equal(built.manifest.license.id, PACK_LICENSE.id);
  assert.equal(built.manifest.authorization.confirmed, false);
  assert.equal(built.manifest.review.label, '实验');
  assert.equal(built.manifest.tools.modelCalls, 0);
  // 不把剧情/世界条件写进测试或动作包核心数据
  const coreText = JSON.stringify({ motion: built.motion, compatibility: built.compatibility, manifest: built.manifest });
  assert.ok(!/"(door|window|npc|quest|plot|story)"\s*:/.test(coreText));
  assert.ok(!("world" in built.motion));
});

test('授权确认写入清单；版本、来源、许可齐全', () => {
  const built = buildPackFromBvh({ filename: '07_01.bvh', text: fixtureText, metadata: fixtureMetadata(), now: FIXED_TIME });
  const manifest = applyAuthorization(built.manifest, { authorName: '林测试', authorGithub: '@lin-test', confirmed: true, now: FIXED_TIME });
  assert.equal(manifest.author.name, '林测试');
  assert.equal(manifest.author.github, 'lin-test');
  assert.equal(manifest.authorization.confirmed, true);
  assert.equal(manifest.authorization.confirmedBy, '林测试');
  assert.equal(manifest.authorization.confirmedAt, FIXED_TIME.toISOString());
  assert.equal(manifest.authorization.packLicense, PACK_LICENSE.id);
});

test('损坏的 BVH 会给出明确错误，不会生成半个动作包', () => {
  assert.throws(() => parseBvh(''), BvhParseError);
  assert.throws(() => parseBvh('{"not":"bvh"}'), BvhParseError);
  assert.throws(() => parseBvh('HIERARCHY\nROOT Hips\n{\nOFFSET 0 0 0\nCHANNELS 6 Xposition Yposition Zposition Zrotation Yrotation Xrotation\n}\nMOTION\nFrames: 2\nFrame Time: 0.0333\n'), BvhParseError);
  const badNumber = fixtureText.replace(/\n8\.8721 15\.7511/, '\n8.8721 nope');
  assert.throws(() => parseBvh(badNumber), BvhParseError);
});

test('缺少必需槽位的骨架不会伪装成 humanoid.v1', () => {
  const mini = `HIERARCHY
ROOT Hips
{
OFFSET 0 0 0
CHANNELS 6 Xposition Yposition Zposition Zrotation Yrotation Xrotation
JOINT Spine
{
OFFSET 0 1 0
CHANNELS 3 Zrotation Yrotation Xrotation
End Site
{
OFFSET 0 1 0
}
}
}
MOTION
Frames: 2
Frame Time: 0.033333
0 0 0 0 0 0 0 0 0
0 0 0 0 0 0 0 0 0
`;
  assert.throws(
    () => buildPackFromBvh({ filename: 'mini.bvh', text: mini, metadata: {}, now: FIXED_TIME }),
    (error) => error instanceof CompatibilityError && /缺少必需槽位/.test(error.message),
  );
});

test('ZIP 导出为 UTF-8 stored 包，可无损读回并再次校验', async () => {
  const preview = previewPngHeader();
  const built = buildPackFromBvh({ filename: '07_01.bvh', text: fixtureText, metadata: fixtureMetadata(), now: FIXED_TIME });
  const manifest = applyAuthorization(built.manifest, { authorName: '原型演示', confirmed: true, now: FIXED_TIME });
  const files = await renderPackFiles({ manifest, motion: built.motion, compatibility: built.compatibility, sourceText: built.sourceText, previewBytes: preview });
  const zip = createZip(Object.entries(files).map(([name, data]) => ({ name, data })), FIXED_TIME);
  const unzipped = parseStoredZip(zip);
  assert.deepEqual([...unzipped.keys()].sort(), Object.keys(files).sort());
  for (const [name, data] of Object.entries(files)) {
    assert.deepEqual(unzipped.get(name), data, `${name} 读回不一致`);
  }
  assert.equal(readPngInfo(unzipped.get('preview.png')).ok, true);
});
