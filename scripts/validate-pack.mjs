#!/usr/bin/env node
/**
 * 普通程序校验一个已落盘的动作包目录。不会调用大模型。
 * 用法：node scripts/validate-pack.mjs <packs/id/version> [--json]
 *       node scripts/validate-pack.mjs --all
 */
import fs from 'node:fs';
import path from 'node:path';
import { validatePackFiles } from '../src/core/validate.js';
import { SIGNED_FILES } from '../src/core/files.js';

const args = process.argv.slice(2);
const asJson = args.includes('--json');
const all = args.includes('--all');
const target = args.find((arg) => !arg.startsWith('--'));

function readPackDir(dir) {
  const files = {};
  for (const name of [...SIGNED_FILES, 'CHECKSUMS.sha256']) {
    const full = path.join(dir, name);
    if (fs.existsSync(full)) files[name] = new Uint8Array(fs.readFileSync(full));
  }
  return files;
}

async function validateDir(dir) {
  const files = readPackDir(dir);
  const report = await validatePackFiles(files);
  if (asJson) {
    console.log(JSON.stringify({ dir, ...report }, null, 2));
  } else {
    console.log(`\n${dir}`);
    console.log(`自动校验 ${report.passed ? '通过' : '未通过'} · ${report.summary.passed}/${report.summary.total} · 普通程序 · 0 次模型调用`);
    for (const check of report.checks) console.log(`  ${check.pass ? '✓' : '✗'} ${check.label} — ${check.message}`);
    if (report.fingerprint) console.log(`  motion SHA-256 ${report.fingerprint.motionSha256}`);
  }
  return report.passed;
}

function discoverPackDirs(root) {
  const packsDir = path.join(root, 'packs');
  const dirs = [];
  if (!fs.existsSync(packsDir)) return dirs;
  for (const id of fs.readdirSync(packsDir, { withFileTypes: true })) {
    if (!id.isDirectory()) continue;
    for (const version of fs.readdirSync(path.join(packsDir, id.name), { withFileTypes: true })) {
      if (!version.isDirectory()) continue;
      const dir = path.join(packsDir, id.name, version.name);
      if (fs.existsSync(path.join(dir, 'pack.json'))) dirs.push(dir);
    }
  }
  return dirs.sort();
}

const root = process.cwd();
let dirs = [];
if (all) {
  dirs = discoverPackDirs(root);
  if (dirs.length === 0) {
    console.error('没有找到动作包：packs/<id>/<version>/pack.json');
    process.exit(2);
  }
} else if (target) {
  dirs = [path.resolve(root, target)];
} else {
  console.error('用法：node scripts/validate-pack.mjs <pack目录> [--json] | --all');
  process.exit(2);
}

let allPassed = true;
for (const dir of dirs) {
  let passed = false;
  try {
    passed = await validateDir(dir);
  } catch (error) {
    console.error(`校验异常 ${dir}: ${error.message}`);
  }
  if (!passed) allPassed = false;
}
if (!asJson) console.log(`\n共 ${dirs.length} 个动作包：${allPassed ? '全部通过' : '存在未通过项'}`);
process.exitCode = allPassed ? 0 : 1;
