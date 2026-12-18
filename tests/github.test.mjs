import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { startMockGitHub } from '../scripts/mock-github.mjs';
import { GitHubClient, GitHubError, inspectConnection, publishMotionPack, validateAndPublish } from '../src/core/github.js';
import { validateArtifact } from '../src/core/validate.js';
import { makeValidArtifact, FIXED_TIME, ROOT } from './helpers.mjs';
import { startServer } from '../server.mjs';

function envFor(mock, overrides = {}) {
  return {
    MOTION_LIBRARY_REPO: mock.state.repo,
    GITHUB_TOKEN: mock.state.token,
    GITHUB_API_BASE: mock.url,
    ...overrides,
  };
}

async function closeHttpServer(server) {
  server.closeAllConnections?.();
  await new Promise((resolve) => server.close(resolve));
}

test('连接预检：必须是公开仓库、凭据有效、本地 origin 与目标一致', async () => {
  const mock = await startMockGitHub();
  try {
    const client = new GitHubClient({ token: mock.state.token, apiBase: mock.url });
    const ok = await inspectConnection({
      env: envFor(mock), localRemote: `https://github.com/${mock.state.repo}.git`, client,
    });
    assert.equal(ok.connected, true);
    assert.equal(ok.state, 'connected');
    assert.equal(ok.visibility, 'public');
    assert.equal(ok.remoteMatches, true);
    assert.equal(ok.baseBranch, 'main');
    assert.equal(JSON.stringify(ok).includes(mock.state.token), false, '状态对象不能泄露 token');

    const noRepo = await inspectConnection({ env: {}, client });
    assert.equal(noRepo.connected, false);
    assert.equal(noRepo.state, 'no_repo');

    const noToken = await inspectConnection({ env: envFor(mock, { GITHUB_TOKEN: '' }), client });
    assert.equal(noToken.connected, false);
    assert.equal(noToken.state, 'missing_token');

    const mismatch = await inspectConnection({
      env: envFor(mock), localRemote: 'https://github.com/some-other/game-project.git', client,
    });
    assert.equal(mismatch.connected, false);
    assert.equal(mismatch.state, 'remote_mismatch');

    const badTokenClient = new GitHubClient({ token: 'bad-token', apiBase: mock.url });
    const badToken = await inspectConnection({ env: envFor(mock), client: badTokenClient });
    assert.equal(badToken.connected, false);
    assert.equal(badToken.state, 'bad_token');
  } finally { await mock.close(); }
});

test('私有仓库不能充当公共动作库', async () => {
  const mock = await startMockGitHub({ private: true });
  try {
    const client = new GitHubClient({ token: mock.state.token, apiBase: mock.url });
    const status = await inspectConnection({ env: envFor(mock), client });
    assert.equal(status.connected, false);
    assert.equal(status.state, 'private');
    assert.match(status.message, /私有仓库/);
  } finally { await mock.close(); }
});

test('提交 GitHub：只创建独立投稿分支和 PR，不改 main，不覆盖已有动作', async () => {
  const mock = await startMockGitHub();
  try {
    const { artifact, preview } = await makeValidArtifact();
    const { renderPackFiles } = await import('../src/core/files.js');
    const files = await renderPackFiles({ ...artifact, previewBytes: preview });
    const report = await validateArtifact({ ...artifact, files, checksumsText: Buffer.from(files['CHECKSUMS.sha256']).toString('utf8') }, { now: FIXED_TIME });
    const client = new GitHubClient({ token: mock.state.token, apiBase: mock.url });
    const mainBefore = mock.state.refs.get('refs/heads/main');
    const result = await publishMotionPack({
      client, repo: mock.state.repo, baseBranch: 'main', manifest: artifact.manifest, report, files, submissionId: 'unit-test-001',
    });
    assert.equal(mock.state.pulls.length, 1);
    assert.equal(result.prNumber, 1);
    assert.equal(result.prUrl, `https://github.com/${mock.state.repo}/pull/1`);
    assert.match(result.branch, /^submission\/walk-natural-cmu-07-01-0\.1\.0-/);
    assert.equal(mock.state.refs.get('refs/heads/main'), mainBefore, 'main 不应被修改');
    assert.notEqual(mock.state.refs.get(`refs/heads/${result.branch}`), undefined);
    const pull = mock.state.pulls[0];
    assert.equal(pull.head.ref, result.branch);
    assert.equal(pull.base.ref, 'main');
    assert.match(pull.title, /^\[动作投稿\]/);
    assert.match(pull.body, /CMU Motion Capture Database #07_01/);
    assert.match(pull.body, /0 次大模型调用/);
    assert.match(pull.body, /世界规则：`null`/);
    assert.match(pull.body, /社区低分只触发人工复核，不自动删除/);
    assert.match(pull.body, /待维护者审核/);
    const branchFiles = mock.state.filesByBranch.get(result.branch);
    for (const name of ['pack.json', 'motion.json', 'compatibility.json', 'source.bvh', 'preview.png', 'CHECKSUMS.sha256']) {
      assert.ok(branchFiles.has(`packs/walk-natural-cmu-07-01/0.1.0/${name}`), `PR 分支缺少 ${name}`);
    }
    assert.equal(branchFiles.has('motion.json'), false, '不应写到包目录之外');
    // 确认分支中的文件内容与导出 ZIP 的字节完全一致
    const { createZip } = await import('../src/core/zip.js');
    const { parseStoredZip } = await import('../src/core/files.js');
    const zip = createZip(Object.entries(files).map(([name, data]) => ({ name, data })));
    const unzipped = parseStoredZip(zip);
    for (const [name, bytes] of Object.entries(files)) {
      const blobSha = branchFiles.get(`packs/walk-natural-cmu-07-01/0.1.0/${name}`);
      const blob = mock.state.blobs.get(blobSha);
      assert.equal(blob.content, Buffer.from(bytes).toString('base64'), `${name} 在 PR 分支里内容不一致`);
      assert.deepEqual(unzipped.get(name), bytes);
    }

    // 同一版本再次投稿必须 409，不覆盖已有动作
    await assert.rejects(
      () => publishMotionPack({ client, repo: mock.state.repo, baseBranch: 'main', manifest: artifact.manifest, report, files, submissionId: 'unit-test-002' }),
      (error) => error instanceof GitHubError && error.status === 409 && /已存在|已有待审核/.test(error.message),
    );
    assert.equal(mock.state.pulls.length, 1);
  } finally { await mock.close(); }
});

test('校验不通过时 validateAndPublish 不创建分支或 PR', async () => {
  const mock = await startMockGitHub();
  try {
    const { artifact, preview } = await makeValidArtifact({ confirmed: false });
    const { renderPackFiles } = await import('../src/core/files.js');
    const files = await renderPackFiles({ ...artifact, previewBytes: preview });
    const client = new GitHubClient({ token: mock.state.token, apiBase: mock.url });
    const before = JSON.stringify([...mock.state.refs.keys()]);
    const { report, submission } = await validateAndPublish({
      client, repo: mock.state.repo, baseBranch: 'main', artifact: { ...artifact, files }, files, submissionId: 'invalid-submit-1',
    });
    assert.equal(report.passed, false);
    assert.equal(submission, null);
    assert.equal(mock.state.pulls.length, 0);
    assert.equal(JSON.stringify([...mock.state.refs.keys()]), before);
  } finally { await mock.close(); }
});

test('本地服务：/api/status + /api/submit 全链路；幂等重试不重复开 PR；未连接仓库时拒绝提交', async () => {
  const mock = await startMockGitHub();
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'motion-lib-test-'));
  let app;
  let disconnected;
  try {
    app = await startServer({
      port: 0, rootDir: ROOT, staticRoot: ROOT,
      env: envFor(mock), localRemote: null,
      submissionsDir: path.join(temp, 'submissions'),
    });
    const statusRes = await fetch(`${app.url}/api/status`);
    const status = await statusRes.json();
    assert.equal(status.connected, true);
    assert.equal(status.repo, mock.state.repo);

    const { artifact, preview } = await makeValidArtifact();
    const payload = {
      submissionId: 'server-test-0001',
      manifest: artifact.manifest, motion: artifact.motion, compatibility: artifact.compatibility,
      sourceText: artifact.sourceText, previewPngBase64: Buffer.from(preview).toString('base64'),
    };
    const first = await fetch(`${app.url}/api/submit`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
    const firstBody = await first.json();
    assert.equal(first.status, 201, JSON.stringify(firstBody));
    assert.equal(firstBody.ok, true);
    assert.equal(firstBody.submission.prNumber, 1);
    assert.equal(firstBody.validation.summary.passed, 8);
    assert.equal(mock.state.pulls.length, 1);

    const retry = await fetch(`${app.url}/api/submit`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
    const retryBody = await retry.json();
    assert.equal(retry.status, 200);
    assert.equal(retryBody.idempotent, true);
    assert.equal(retryBody.submission.prNumber, 1);
    assert.equal(mock.state.pulls.length, 1, '幂等重试不应再开第二个 PR');

    const recordFile = path.join(temp, 'submissions', 'server-test-0001.json');
    assert.equal(fs.existsSync(recordFile), true);
    const record = JSON.parse(fs.readFileSync(recordFile, 'utf8'));
    assert.equal(record.submission.prUrl, firstBody.submission.prUrl);
    assert.equal(record.target.visibility, 'public');

    const badPayload = structuredClone(payload);
    badPayload.submissionId = 'server-test-0002';
    badPayload.manifest.authorization.confirmed = false;
    const bad = await fetch(`${app.url}/api/submit`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(badPayload) });
    const badBody = await bad.json();
    assert.equal(bad.status, 422);
    assert.equal(badBody.error, 'validation_failed');
    assert.equal(mock.state.pulls.length, 1);

    // 换一个未配置仓库的服务实例：状态和提交都应明确拒绝
    disconnected = await startServer({
      port: 0, rootDir: ROOT, env: { MOTION_LIBRARY_REPO: '', GITHUB_TOKEN: '' },
      localRemote: null, submissionsDir: path.join(temp, 'submissions2'),
    });
    const noRepo = await (await fetch(`${disconnected.url}/api/status`)).json();
    assert.equal(noRepo.connected, false);
    assert.equal(noRepo.state, 'no_repo');
    const denied = await fetch(`${disconnected.url}/api/submit`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
    const deniedBody = await denied.json();
    assert.equal(denied.status, 409);
    assert.equal(deniedBody.error, 'repo_not_connected');
    assert.equal((await fetch(`${disconnected.url}/`)).status, 200);
  } finally {
    if (disconnected) await closeHttpServer(disconnected.server);
    if (app) await closeHttpServer(app.server);
    await mock.close();
    fs.rmSync(temp, { recursive: true, force: true });
  }
});
