#!/usr/bin/env node
/**
 * 端到端验收（本机）：真实 Chrome + 本机服务 + 本地 GitHub API 模拟器。
 *
 * 重要：这里的 GitHub 是本机内存模拟器，用于跑通并验收投稿流程；
 * 它不是真的 GitHub 网络请求，也不会创建真实 PR。只有按 README 配置
 * MOTION_LIBRARY_REPO / GITHUB_TOKEN 后，提交才会发往真实 GitHub。
 */
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { startMockGitHub } from './mock-github.mjs';
import { startServer } from '../server.mjs';
import { launchChrome } from './chrome-cdp.mjs';
import { parseStoredZip } from '../src/core/files.js';
import { validatePackFiles } from '../src/core/validate.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SHOTS = path.join(ROOT, 'docs', 'screenshots');
const EXAMPLE_DIR = path.join(ROOT, 'examples', 'walk-natural-cmu-07-01', '0.1.0');
const EXAMPLE_ZIP = path.join(ROOT, 'examples', 'walk-natural-cmu-07-01-0.1.0.zip');
const REPORT_PATH = path.join(ROOT, 'docs', 'e2e-report.json');

const checks = [];
function check(condition, label, detail = '') {
  checks.push({ label, ok: Boolean(condition), detail });
  if (!condition) throw new Error(`验收失败：${label}${detail ? `（${detail}）` : ''}`);
  console.log(`✓ ${label}${detail ? ` — ${detail}` : ''}`);
}

async function closeHttpServer(server) {
  server.closeAllConnections?.();
  await new Promise((resolve) => server.close(resolve));
}

async function main() {
  await fsp.mkdir(SHOTS, { recursive: true });
  await fsp.mkdir(EXAMPLE_DIR, { recursive: true });
  const tempDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'motion-e2e-'));
  const mock = await startMockGitHub({ token: 'e2e-token', repo: 'motion-lab/public-motion-library' });
  const app = await startServer({
    port: 0,
    rootDir: ROOT,
    env: {
      MOTION_LIBRARY_REPO: mock.state.repo,
      GITHUB_TOKEN: mock.state.token,
      GITHUB_API_BASE: mock.url,
      MOTION_LIBRARY_BASE_BRANCH: 'main',
    },
    localRemote: null,
    submissionsDir: path.join(tempDir, 'submissions'),
  });
  const chrome = await launchChrome({ viewport: { width: 1440, height: 1100 } });
  const page = chrome.page;
  const errors = [];
  page.on('Runtime.exceptionThrown', (params) => errors.push(params.exceptionDetails.exception?.description || params.exceptionDetails.text));
  page.on('Runtime.consoleAPICalled', (params) => {
    if (params.type === 'error') errors.push(params.args.map((arg) => arg.value || arg.description).join(' '));
  });

  let report = null;
  let disconnectedApp = null;
  try {
    console.log(`\n本机 E2E · 应用 ${app.url} · 模拟 GitHub ${mock.url}\n`);
    await page.navigate(app.url);
    await page.waitFor('document.documentElement.dataset.appReady === "true"', { timeout: 15000, message: 'app ready' });
    const landingOverflow = await page.evaluate('document.documentElement.scrollWidth - window.innerWidth');
    check(landingOverflow <= 1, '首屏无横向溢出', `overflow=${landingOverflow}`);
    const chipText = await page.evaluate('document.querySelector("#repoChip").innerText');
    check(chipText.includes(mock.state.repo), '顶层状态显示已连接目标仓库', chipText);
    const status = await (await fetch(`${app.url}/api/status`)).json();
    check(status.connected === true && status.visibility === 'public', '/api/status 确认公开仓库', `${status.repo} · ${status.state}`);

    // 视频入口存在、暂不可用，但能查看如何复用同一打包器
    await page.click('#videoExplainBtn');
    const videoExplain = await page.evaluate('({hidden: document.querySelector("#videoExplain").hidden, text: document.querySelector("#videoExplain").innerText})');
    check(!videoExplain.hidden && videoExplain.text.includes('打包之后完全不变'),
      '视频入口只展示后续路线，不冒充已开放', '');
    await page.click('#videoExplainBtn');
    await page.screenshot({ path: path.join(SHOTS, '01-landing.png'), fullPage: true });
    await page.screenshot({ path: path.join(SHOTS, '01-landing-fold.png') });

    // 1) 用示例动捕走完整流程
    await page.click('#sampleBtn');
    await page.waitFor('window.__motionApp && window.__motionApp.getState().built === true && !window.__motionApp.getState().dirty && window.__motionApp.getState().report !== null', { timeout: 20000, message: '样例打包完成' });
    let state = await page.evaluate('window.__motionApp.getState()');
    check(state.files.length === 6, '自动生成 6 个规范文件', state.files.join(', '));
    check(state.report.passed === false && state.report.failed.length === 1 && state.report.failed[0] === 'metadata', '未确认来源与授权前只停在 metadata', JSON.stringify(state.report.summary));
    check(state.report.modelCalls === 0 && state.report.scope === 'motion-only', '校验为普通程序、作用域仅动作', `modelCalls=${state.report.modelCalls}`);
    check(state.motionSummary.frameCount === 317 && state.motionSummary.jointCount === 23, '标准动作 317 帧 / 23 个标准槽位', '');
    check(state.previewBytes > 50000, '自动生成真实 PNG 预览图', `${Math.round(state.previewBytes / 1024)} KB`);
    const previewInfo = await page.evaluate(`(async () => { const img = new Image(); const loaded = new Promise((resolve) => { img.onload = () => resolve({w: img.naturalWidth, h: img.naturalHeight}); img.onerror = () => resolve({error: true}); }); img.src = window.__motionApp.getPreviewDataUrl(); return loaded; })()`);
    check(previewInfo.w === 1200 && previewInfo.h === 900, '预览图输出 1200×900 双角色四帧标本', JSON.stringify(previewInfo));
    const beforeFrame = Number(await page.evaluate('document.querySelector("#timeline").value'));
    await new Promise((resolve) => setTimeout(resolve, 350));
    const afterFrame = Number(await page.evaluate('document.querySelector("#timeline").value'));
    check(afterFrame !== beforeFrame, '预览在真实播放并推进时间轴', `${beforeFrame} → ${afterFrame}`);

    // 画布确实有内容，且切换角色后画面不同
    const pixelSig = () => page.evaluate(`(() => { const c = document.querySelector('#stageCanvas'); const x = c.getContext('2d'); const d = x.getImageData(0, 0, c.width, c.height).data; let sum = 0; let bright = 0; for (let i = 0; i < d.length; i += 4096) { const v = d[i] + d[i+1] + d[i+2]; sum += v * ((i / 4096) % 13 + 1); if (v > 180) bright += 1; } return { sum, bright }; })()`);
    const sigHeng = await pixelSig();
    check(sigHeng.bright > 5, 'Canvas 渲染出真实像素而非空白', `bright=${sigHeng.bright}`);
    await page.click('.char-tab[data-char="xiu"]');
    await new Promise((resolve) => setTimeout(resolve, 250));
    const sigXiu = await pixelSig();
    check(sigXiu.sum !== sigHeng.sum, '切到兼容角色「岫」后同一动作画面改变', '');
    await page.click('.char-tab[data-char="duo"]');
    await new Promise((resolve) => setTimeout(resolve, 250));
    const sigDuo = await pixelSig();
    check(sigDuo.sum !== sigXiu.sum, '并排模式同时显示衡与岫', '');
    check((await page.evaluate('document.querySelector("#stageProfile").innerText')).includes('并排'), '预览角色标签同步更新', '');
    await page.screenshot({ path: path.join(SHOTS, '02-preview-reuse.png'), selector: '#stageWrap' });

    // 2) 确认来源与授权 → 自动校验 8/8
    await page.setValue('#authorName', '公共动作库演示');
    await page.setValue('#authorGithub', 'motion-demo');
    await page.click('#authConfirm');
    await page.waitFor('(() => { const s = window.__motionApp.getState(); return !s.dirty && s.report && s.report.passed === true; })()', { timeout: 12000, message: '授权后通过校验' });
    state = await page.evaluate('window.__motionApp.getState()');
    check(state.report.passed === true && state.report.summary.passed === 8 && state.report.summary.total === 8, '确认授权后 8/8 全部通过', JSON.stringify(state.report.summary));
    check(state.report.failed.length === 0 && state.report.modelCalls === 0, '通过时仍为 0 次大模型调用', '');
    check(state.report.playback.heng.ok && state.report.playback.xiu.ok, '衡与岫均可播放同一动作', `衡 ${state.report.playback.heng.heightSeen} m / 岫 ${state.report.playback.xiu.heightSeen} m`);
    check(state.report.reuseProof.motionSha256 === state.report.fingerprint.motionSha256 && state.report.reuseProof.sameMotionSignatureForBothCharacters, '复用证明共用同一个 motion 指纹', state.report.fingerprint.motionSha256.slice(0, 16) + '…');
    check(await page.evaluate('document.querySelector("#validationScore").textContent') === '8/8', '界面显示 8/8', '');
    check(await page.evaluate('document.querySelector("#submitBtn").disabled') === false, '校验通过且仓库已连接时提交按钮可用', await page.evaluate('document.querySelector("#submitBtn").innerText'));
    await new Promise((resolve) => setTimeout(resolve, 350));
    await page.screenshot({ path: path.join(SHOTS, '03-workbench-ready.png'), selector: '#workbench', padding: 20 });
    await page.screenshot({ path: path.join(SHOTS, '03-preview-sheet.png'), selector: '#stageWrap' });

    // 包内文件可在界面里只读查看（动作 JSON 与预览 PNG）
    await page.click('[data-file="motion.json"]');
    await page.waitFor('document.querySelector("#fileDialog").open === true', { timeout: 3000 });
    const jsonViewer = await page.evaluate('({title: document.querySelector("#fileDialogTitle").innerText, text: document.querySelector("#fileDialogBody pre")?.innerText.slice(0, 200) || ""})');
    check(jsonViewer.title === 'motion.json' && jsonViewer.text.includes('motion-pack.motion/1'), '包内 motion.json 可在界面只读查看', '');
    await page.click('#fileDialogClose');
    await page.click('[data-file="preview.png"]');
    await page.waitFor('document.querySelector("#fileDialog").open === true && document.querySelector("#fileDialogBody img")?.complete && document.querySelector("#fileDialogBody img").naturalWidth === 1200', { timeout: 5000 });
    check((await page.evaluate('document.querySelector("#fileDialogBody img").naturalWidth')) === 1200, '包内 preview.png 可在界面查看', '');
    await page.click('#fileDialogClose');

    // 3) 导出 ZIP → 在 Node 里重新读回并校验
    const zipBase64 = await page.evaluate('window.__motionApp.getZipBase64()');
    const zipBytes = Buffer.from(zipBase64, 'base64');
    const zipEntries = parseStoredZip(zipBytes);
    check(zipEntries.size === 6, 'ZIP 导出含 6 个文件', [...zipEntries.keys()].join(', '));
    const extracted = {};
    for (const [name, bytes] of zipEntries) extracted[name] = new Uint8Array(bytes);
    const recheck = await validatePackFiles(extracted);
    check(recheck.passed === true, '导出的 ZIP 读回后再次 8/8 通过', JSON.stringify(recheck.summary));

    // 保存示例动作包（来自浏览器实际生成的文件）
    const filesBase64 = await page.evaluate('window.__motionApp.getFilesBase64()');
    for (const [name, b64] of Object.entries(filesBase64)) {
      await fsp.writeFile(path.join(EXAMPLE_DIR, name), Buffer.from(b64, 'base64'));
    }
    await fsp.writeFile(EXAMPLE_ZIP, zipBytes);
    const previewDataUrl = await page.evaluate('window.__motionApp.getPreviewDataUrl()');
    await fsp.writeFile(path.join(SHOTS, '04-preview-sheet.png'), Buffer.from(previewDataUrl.split(',')[1], 'base64'));

    // 4) 提交到（模拟的）GitHub：只建独立分支与 PR
    const mainBefore = mock.state.refs.get('refs/heads/main');
    await page.click('#submitBtn');
    await page.waitFor('window.__motionApp.getState().submitted !== null', { timeout: 18000, message: 'PR 创建完成' });
    state = await page.evaluate('window.__motionApp.getState()');
    check(state.submitted.prNumber === 1 && mock.state.pulls.length === 1, '创建恰好 1 个 Pull Request', state.submitted.prUrl);
    const pr = mock.state.pulls[0];
    check(pr.head.ref.startsWith('submission/') && pr.base.ref === 'main', 'PR 从独立投稿分支指向 main', `${pr.head.ref} → main`);
    check(mock.state.refs.get('refs/heads/main') === mainBefore, '默认分支 main 的提交未被修改', '');
    const branchFiles = mock.state.filesByBranch.get(state.submitted.branch);
    check(branchFiles && [...branchFiles.keys()].length === 6 && [...branchFiles.keys()].every((name) => name.startsWith('packs/walk-natural-cmu-07-01/0.1.0/')), 'PR 分支只包含 0.1.0 动作包的 6 个文件', [...(branchFiles?.keys() || [])].map((n) => n.split('/').pop()).join(', '));
    check(/CMU Motion Capture Database #07_01/.test(pr.body) && /实验/.test(pr.body) && /0 次大模型调用/.test(pr.body) && /世界规则：`null`/.test(pr.body) && /不自动删除/.test(pr.body), 'PR 正文带来源、许可、实验状态与复核原则', '');
    const submittedUi = await page.evaluate('({text: document.querySelector("#submitBtn").innerText, disabled: document.querySelector("#submitBtn").disabled, tick: document.querySelector("#authTick").innerText, flow: [...document.querySelectorAll("#flowRail li")].map(l => l.className), result: document.querySelector("#submitResult").innerText, link: document.querySelector("#submitResult a")?.href, locked: document.querySelector("#authorName").disabled})');
    check(submittedUi.disabled && submittedUi.text.includes('已提交') && submittedUi.locked, '提交成功后表单锁定、界面显示已提交', submittedUi.text);
    check(submittedUi.result.includes(`#${state.submitted.prNumber}`) && submittedUi.link === state.submitted.prUrl, '成功面板显示 PR 编号与链接', submittedUi.link);
    check(submittedUi.flow.filter((c) => c.includes('is-done')).length === 4, '流程条四步全部点亮', submittedUi.flow.join(' | '));
    await new Promise((resolve) => setTimeout(resolve, 300));
    await page.screenshot({ path: path.join(SHOTS, '05-submitted.png'), selector: '#workbench', padding: 20 });
    await page.screenshot({ path: path.join(SHOTS, '05-submit-panel.png'), selector: '#submitPanel', padding: 16 });
    const savedSubmission = { ...state.submitted };

    // 5) 换一个文件：真实文件输入上传（验证「现成动捕直接上传」入口）
    await page.click('#resetEntryBtn');
    await page.waitFor('window.__motionApp.getState().built === false && document.querySelector("#workbench").hidden === true', { timeout: 5000 });
    await page.setFile('#fileInput', [path.join(ROOT, 'public/fixtures/07_01.bvh')]);
    await page.waitFor('window.__motionApp.getState().built === true && !window.__motionApp.getState().dirty && document.querySelector("#previewTitle").textContent === "07_01"', { timeout: 20000, message: '真实文件输入打包完成' });
    state = await page.evaluate('window.__motionApp.getState()');
    check(state.files.length === 6 && state.manifest.source.originalFilename === '07_01.bvh', '文件选择器上传 BVH 自动打包为同一流程', `pack=${state.manifest.id}`);
    check(state.report.failed.includes('metadata'), '普通上传不会伪造许可；等待投稿人补来源与授权', state.report.checks.find((c) => c.id === 'metadata').message);
    await page.click('#resetEntryBtn');

    // 6) 仓库预检弹窗 & 未连接时的视觉状态（同服务）
    await page.click('#repoChip');
    await page.waitFor('document.querySelector("#repoDialog").open === true', { timeout: 3000 });
    const dialogText = await page.evaluate('document.querySelector("#repoDialogBody").innerText');
    check(dialogText.includes('已确认是公共仓库') && dialogText.includes('不直接写默认分支'), '仓库预检弹窗展示为公开仓库与 PR 规则', '');
    await page.screenshot({ path: path.join(SHOTS, '06-repo-preflight.png') });
    await page.click('#repoDialogClose');

    // 7) 390px 手机宽度的入口页
    await page.setViewport(390, 844);
    await page.navigate(app.url);
    await page.waitFor('document.documentElement.dataset.appReady === "true"', { timeout: 12000 });
    const mobileOverflow = await page.evaluate('document.documentElement.scrollWidth - window.innerWidth');
    check(mobileOverflow <= 1, '390px 宽度首屏无横向溢出', `overflow=${mobileOverflow}`);
    await page.screenshot({ path: path.join(SHOTS, '07-landing-mobile.png'), fullPage: true });

    // 8) 未连接仓库的服务：UI 必须明确阻止，不伪造 PR
    await page.setViewport(1440, 1100);
    disconnectedApp = await startServer({
      port: 0, rootDir: ROOT, env: { MOTION_LIBRARY_REPO: '', GITHUB_TOKEN: '' },
      localRemote: null, submissionsDir: path.join(tempDir, 'disconnected-submissions'),
    });
    await page.navigate(disconnectedApp.url);
    await page.waitFor('document.documentElement.dataset.appReady === "true"', { timeout: 12000 });
    check((await page.evaluate('document.querySelector("#repoChip").innerText')).includes('未连接'), '未连接状态的顶层标签明确显示未连接', '');
    await page.click('#sampleBtn');
    await page.waitFor('window.__motionApp && window.__motionApp.getState().built === true && !window.__motionApp.getState().dirty && window.__motionApp.getState().report !== null', { timeout: 20000, message: '未连接样例加载' });
    await page.setValue('#authorName', '未连接测试');
    await page.click('#authConfirm');
    await page.waitFor('(() => { const s = window.__motionApp.getState(); return !s.dirty && s.report && s.report.passed === true; })()', { timeout: 12000, message: '未连接样例通过自检' });
    const disconnectedUi = await page.evaluate('({ disabled: document.querySelector("#submitBtn").disabled, text: document.querySelector("#submitBtn").innerText, heading: document.querySelector("#submitHeading").innerText, hint: document.querySelector("#submitHint").innerText, link: [...document.querySelectorAll("#submitMeta button")].map(b => b.innerText).join(",") })');
    check(disconnectedUi.disabled && disconnectedUi.text === '目标仓库未连接' && disconnectedUi.heading.includes('等待连接仓库'), '未连接仓库时校验可做，但提交按钮禁用', disconnectedUi.text);
    await page.click('#submitBtn');
    await new Promise((resolve) => setTimeout(resolve, 250));
    check(mock.state.pulls.length === 1, '未连接仓库时点击不产生任何 PR', `pulls=${mock.state.pulls.length}`);
    await page.click('#submitMeta button');
    await page.waitFor('document.querySelector("#repoDialog").open === true', { timeout: 3000 });
    const repoHelp = await page.evaluate('document.querySelector("#repoDialogBody").innerText');
    check(repoHelp.includes('连接真正的公共动作库') && repoHelp.includes('不会在未连接时伪造 PR'), '未连接弹窗给出真实仓库连接步骤与不伪造声明', '');
    await page.screenshot({ path: path.join(SHOTS, '08-repo-disconnected.png') });
    await page.click('#repoDialogClose');
    await page.screenshot({ path: path.join(SHOTS, '08-disconnected-workbench.png'), selector: '#workbench', padding: 20 });

    check(errors.length === 0, '浏览器无未捕获异常或 console.error', errors.slice(0, 3).join(' | '));

    const summary = {
      mode: 'local-e2e-with-mock-github',
      note: 'GitHub API 为本地内存模拟器（scripts/mock-github.mjs），此报告不表示已在真实 GitHub 上创建 PR。',
      generatedAt: new Date().toISOString(),
      app: { repo: 'public-motion-library', branch: 'prototype/submission-v1' },
      target: { repo: mock.state.repo, baseBranch: 'main', mock: true },
      realGitHubSubmitted: false,
      disconnectedSubmitBlocked: true,
      checks,
      actionPack: {
        id: state.report.fingerprint ? 'walk-natural-cmu-07-01' : null,
        version: '0.1.0',
        files: Object.fromEntries(Object.entries(filesBase64).map(([name, b64]) => [name, Buffer.from(b64, 'base64').length])),
        zipBytes: zipBytes.length,
        validation: { passed: recheck.passed, summary: recheck.summary, modelCalls: recheck.modelCalls },
        playback: {
          heng: { heightSeen: recheck.playback.heng.heightSeen, totalMotion: recheck.playback.heng.totalMotion, sampledFrames: recheck.playback.heng.sampledFrames },
          xiu: { heightSeen: recheck.playback.xiu.heightSeen, totalMotion: recheck.playback.xiu.totalMotion, sampledFrames: recheck.playback.xiu.sampledFrames },
        },
        fingerprint: recheck.fingerprint,
      },
      mockGitHub: {
        prNumber: savedSubmission.prNumber,
        prUrl: savedSubmission.prUrl,
        branch: savedSubmission.branch,
        commitSha: savedSubmission.commitSha,
        mainUnchanged: true,
        pullBodyLength: pr.body.length,
      },
    };
    await fsp.writeFile(REPORT_PATH, `${JSON.stringify(summary, null, 2)}\n`);
    console.log(`\nE2E 全部通过（${checks.length} 项）。输出：docs/e2e-report.json、docs/screenshots/、examples/`);
  } finally {
    await chrome.close().catch(() => {});
    if (disconnectedApp) await closeHttpServer(disconnectedApp.server).catch(() => {});
    await closeHttpServer(app.server).catch(() => {});
    await mock.close().catch(() => {});
    await fsp.rm(tempDir, { recursive: true, force: true }).catch(() => {});
  }
}

main().then(() => process.exit(0)).catch((error) => {
  console.error(`\n✗ ${error.stack || error.message}`);
  process.exit(1);
});
