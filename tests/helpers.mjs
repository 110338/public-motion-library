import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildPackFromBvh, applyAuthorization } from '../src/core/pack.js';
import { renderPackFiles } from '../src/core/files.js';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const FIXED_TIME = new Date('2026-12-18T02:50:00.000Z');

export const fixtureText = fs.readFileSync(path.join(ROOT, 'public/fixtures/07_01.bvh'), 'utf8');
export const provenance = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/fixtures/provenance.json'), 'utf8'));

export function previewPngHeader(width = 1200, height = 600) {
  const bytes = new Uint8Array(33);
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const view = new DataView(bytes.buffer);
  view.setUint32(8, 13);
  bytes.set([0x49, 0x48, 0x44, 0x52], 12);
  view.setUint32(16, width);
  view.setUint32(20, height);
  bytes[24] = 8; bytes[25] = 6; bytes[26] = 0; bytes[27] = 0; bytes[28] = 0;
  // 其余字节填充为 0，仅用于读取 PNG IHDR 的单元测试。
  return bytes;
}

export function fixtureMetadata(overrides = {}) {
  return {
    packId: provenance.suggestedPackId,
    title: provenance.suggestedTitle,
    actionId: provenance.actionId,
    tags: provenance.tags,
    sourceTitle: provenance.sourceTitle,
    sourceUrl: provenance.sourceUrl,
    sourceAuthor: provenance.sourceAuthor,
    sourceLicenseId: provenance.licenseId,
    sourceLicenseName: provenance.licenseName,
    sourceLicenseUrl: provenance.licenseUrl,
    sourceNote: provenance.licenseNote,
    ...overrides,
  };
}

export async function makeValidArtifact({ confirmed = true, authorName = '原型演示', now = FIXED_TIME, preview = previewPngHeader() } = {}) {
  const built = buildPackFromBvh({
    filename: '07_01.bvh', text: fixtureText, metadata: fixtureMetadata(), now,
  });
  const manifest = applyAuthorization(built.manifest, {
    authorName, authorGithub: 'motion-demo', confirmed, now,
  });
  return {
    built,
    artifact: {
      manifest,
      motion: built.motion,
      compatibility: built.compatibility,
      sourceText: built.sourceText,
      previewBytes: preview,
    },
    preview,
  };
}

export async function makeValidFiles(options = {}) {
  const { built, artifact, preview } = await makeValidArtifact(options);
  let files = await renderPackFiles({
    manifest: artifact.manifest, motion: artifact.motion, compatibility: artifact.compatibility,
    sourceText: artifact.sourceText, previewBytes: preview,
  });
  return { built, artifact, preview, files };
}
