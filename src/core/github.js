/**
 * GitHub 投稿适配器（仅服务端使用）。
 * 目标仓库必须是公开仓库；只创建独立投稿分支和 Pull Request，不直接写默认分支。
 * 在提交前由调用方完成自动校验；本模块不调用任何大模型。
 */
import { PACK_FORMAT, PACK_LICENSE } from './pack.js';
import { bytesFrom, sha256Hex, textFrom } from './hash.js';
import { renderPackFiles, readPngInfo, SIGNED_FILES } from './files.js';

export class GitHubError extends Error {
  constructor(message, status = 0, details = null) {
    super(message);
    this.name = 'GitHubError';
    this.status = status;
    this.details = details;
  }
}

export function normalizeGitHubRepo(value) {
  const raw = String(value || '').trim();
  const match = /^(?:https?:\/\/github\.com\/)?([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+?)(?:\.git)?(?:\/)?$/.exec(raw);
  if (!match) return null;
  return `${match[1]}/${match[2]}`;
}

export function normalizeRemoteRepo(url) {
  const raw = String(url || '').trim();
  if (!raw) return null;
  const ssh = /^git@github\.com:([^/]+)\/([^.]+?)(?:\.git)?$/.exec(raw);
  if (ssh) return `${ssh[1]}/${ssh[2]}`;
  return normalizeGitHubRepo(raw);
}

export class GitHubClient {
  constructor({ token, apiBase = 'https://api.github.com', userAgent = 'public-motion-library-prototype' } = {}) {
    this.token = token || '';
    this.apiBase = String(apiBase || 'https://api.github.com').replace(/\/+$/, '');
    this.userAgent = userAgent;
  }

  async request(method, path, body, { allowNotFound = false } = {}) {
    const headers = {
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': this.userAgent,
    };
    if (this.token) headers.Authorization = `Bearer ${this.token}`;
    let response;
    try {
      response = await fetch(`${this.apiBase}${path}`, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch (error) {
      throw new GitHubError(`无法连接 GitHub API：${error.message}`, 0);
    }
    const rawText = await response.text();
    let data = null;
    if (rawText) { try { data = JSON.parse(rawText); } catch { data = rawText; } }
    if (response.status === 404 && allowNotFound) return null;
    if (!response.ok) {
      const message = typeof data === 'object' && data ? (data.message || JSON.stringify(data)) : String(data || response.statusText);
      throw new GitHubError(`GitHub API ${method} ${path} 失败（${response.status}）：${message}`, response.status, data);
    }
    return data;
  }

  getRepo(repo) { return this.request('GET', `/repos/${repo}`); }
  getRef(repo, branch) { return this.request('GET', `/repos/${repo}/git/ref/heads/${encodePath(branch)}`, undefined, { allowNotFound: true }); }
  getCommit(repo, sha) { return this.request('GET', `/repos/${repo}/git/commits/${sha}`); }
  getContent(repo, filePath, ref) {
    return this.request('GET', `/repos/${repo}/contents/${encodePath(filePath)}?ref=${encodeURIComponent(ref)}`, undefined, { allowNotFound: true });
  }
  createBlob(repo, contentBase64) {
    return this.request('POST', `/repos/${repo}/git/blobs`, { content: contentBase64, encoding: 'base64' });
  }
  createTree(repo, baseTree, tree) {
    return this.request('POST', `/repos/${repo}/git/trees`, { base_tree: baseTree, tree });
  }
  createCommit(repo, message, tree, parents) {
    return this.request('POST', `/repos/${repo}/git/commits`, { message, tree, parents });
  }
  createRef(repo, ref, sha) {
    return this.request('POST', `/repos/${repo}/git/refs`, { ref, sha });
  }
  createPull(repo, { title, head, base, body }) {
    return this.request('POST', `/repos/${repo}/pulls`, { title, head, base, body });
  }
  listPulls(repo, { state = 'open' } = {}) {
    return this.request('GET', `/repos/${repo}/pulls?state=${encodeURIComponent(state)}&per_page=100`);
  }
  getUser() { return this.request('GET', '/user'); }
}

function encodePath(value) {
  return String(value).split('/').map(encodeURIComponent).join('/');
}

function toBase64(bytes) {
  if (typeof Buffer !== 'undefined') return Buffer.from(bytes).toString('base64');
  let binary = '';
  const data = bytesFrom(bytes);
  for (let i = 0; i < data.length; i += 0x8000) binary += String.fromCharCode(...data.subarray(i, i + 0x8000));
  return btoa(binary);
}

/**
 * 检查目标是否确为公开的 GitHub 仓库，且当前凭据可读、可写。
 * 返回对象不含 token，可直接给前端。
 */
export async function inspectConnection({ env = {}, localRemote = null, client, token: suppliedToken = null } = {}) {
  const repoRaw = env.MOTION_LIBRARY_REPO || '';
  const repo = normalizeGitHubRepo(repoRaw);
  // 允许调用方传入从 `gh auth token` 解析出的 token，无需把 token 写进环境变量或磁盘。
  const token = suppliedToken || env.GITHUB_TOKEN || env.GH_TOKEN || '';
  const base = {
    repo: repo || null,
    configured: Boolean(repoRaw),
    visibility: null,
    baseBranch: env.MOTION_LIBRARY_BASE_BRANCH || null,
    defaultBranch: null,
    localRemote: localRemote || null,
    remoteMatches: null,
    authenticated: Boolean(token),
    connected: false,
    state: 'no_repo',
    message: '',
    checkedAt: new Date().toISOString(),
  };
  if (!repoRaw) {
    return { ...base, message: '尚未配置目标仓库。请设置 MOTION_LIBRARY_REPO（owner/repo），并确认它是公共动作库仓库。' };
  }
  if (!repo) {
    return { ...base, state: 'bad_repo', message: 'MOTION_LIBRARY_REPO 格式应为 owner/repo。' };
  }
  const remoteRepo = normalizeRemoteRepo(localRemote);
  if (localRemote && remoteRepo !== repo) {
    return {
      ...base, state: 'remote_mismatch', message: `本地 origin（${remoteRepo || localRemote}）与 MOTION_LIBRARY_REPO（${repo}）不一致；先确认目标仓库。`,
    };
  }
  if (remoteRepo === repo) base.remoteMatches = true;
  if (!token) {
    return { ...base, state: 'missing_token', message: '已指定目标仓库，但缺少 GITHUB_TOKEN，无法创建投稿分支和 PR。' };
  }
  const api = client || new GitHubClient({ token, apiBase: env.GITHUB_API_BASE || 'https://api.github.com' });
  let info;
  try {
    info = await api.getRepo(repo);
  } catch (error) {
    if (error.status === 404) {
      return { ...base, state: 'not_found', message: `GitHub 找不到 ${repo}，或当前凭据无权读取。私有仓库不符合“公共动作库”的要求。` };
    }
    if (error.status === 401) {
      return { ...base, state: 'bad_token', message: 'GITHUB_TOKEN 无效或已过期（GitHub 返回 401）。' };
    }
    return { ...base, state: 'api_error', message: error.message };
  }
  const fullName = info.full_name || repo;
  const visibility = info.private ? 'private' : 'public';
  const out = {
    ...base,
    repo: fullName,
    visibility,
    defaultBranch: info.default_branch || 'main',
    baseBranch: base.baseBranch || info.default_branch || 'main',
    permissions: info.permissions || null,
  };
  if (info.private) {
    return { ...out, state: 'private', message: `${fullName} 是私有仓库；公共动作库必须使用公开仓库。` };
  }
  if (info.permissions && info.permissions.push === false) {
    return { ...out, state: 'no_write', message: `当前凭据对 ${fullName} 没有写入权限，无法创建投稿分支。` };
  }
  const ref = await api.getRef(fullName, out.baseBranch).catch((error) => {
    throw new GitHubError(error.message, error.status);
  });
  if (!ref) {
    return { ...out, state: 'branch_missing', message: `${fullName} 不存在基准分支 ${out.baseBranch}。` };
  }
  return {
    ...out,
    baseBranch: out.baseBranch,
    baseCommitSha: ref.object?.sha || null,
    connected: true,
    state: 'connected',
    message: `已连接公开仓库 ${fullName} · 基准分支 ${out.baseBranch} · 只向投稿分支开 PR`,
  };
}

export function buildPullRequestBody({ manifest, report, files }) {
  const checks = report.checks.map((check) => `| ${check.pass ? '✅' : '❌'} | ${check.label} | ${String(check.message).replace(/\|/g, '\\|')} |`).join('\n');
  const source = manifest.source;
  const sizes = SIGNED_FILES.concat(['CHECKSUMS.sha256'])
    .map((name) => `- \`${name}\` — ${files[name] ? bytesFrom(files[name]).length : 0} bytes`).join('\n');
  const validationStamp = report.validatedAt || '';
  return [
    `## 动作投稿 · ${manifest.title}`,
    '',
    `\`${manifest.id}@${manifest.version}\` · **${manifest.lifecycle === 'experimental' ? '实验' : manifest.lifecycle}** · 待维护者审核`,
    '',
    '### 动作是什么',
    manifest.summary || '',
    '',
    `- 动作标识：\`${manifest.action?.id || manifest.id}\``,
    `- 标准：\`${manifest.rig}\`，${manifest.motion.jointCount} 个槽位，${manifest.motion.frameCount} 帧，${manifest.motion.durationSec} 秒，${manifest.motion.fps} fps`,
    `- 根位移：${manifest.motion.hipTravelMeters} m（${manifest.motion.rootMotion}）`,
    `- 标签：${(manifest.action?.tags || []).join('、') || '无'}`,
    '',
    '### 素材来源与授权',
    `- 来源：${manifest.source.title}${source.url ? `（${source.url}）` : ''}`,
    `- 原始文件：\`${manifest.source.originalFilename}\``,
    `- 素材许可：${manifest.source.licenseName || manifest.source.licenseId}`,
    `- 动作包许可：${manifest.license.name}（${manifest.license.url}）`,
    `- 投稿人：${manifest.author.name}${manifest.author.github ? `（@${manifest.author.github}）` : ''}`,
    `- 授权确认：${manifest.authorization.confirmed ? `已确认 · ${manifest.authorization.confirmedAt}` : '未确认'}`,
    '',
    '### 自动校验报告（普通程序，0 次大模型调用）',
    '| 结果 | 检查 | 说明 |',
    '| --- | --- | --- |',
    checks,
    '',
    `- 校验通过：**${report.passed ? '是' : '否'}**（${report.summary.passed}/${report.summary.total}）`,
    `- 动作指纹 SHA-256：\`${report.fingerprint?.motionSha256 || '—'}\``,
    `- 复用验证：同一份 motion.json 同时在 ${report.reuseProof?.characters?.map((c) => c.name).join('、') || '兼容角色'} 上播放通过`,
    `- 校验时间：${validationStamp}`,
    '',
    '### 这个 PR 只描述“怎么动”',
    '动作库不包含对象、剧情、场景或世界规则。NPC 何时选用、是在开门还是推窗、结果如何，由各自的世界决定。',
    '- 世界规则：`null`',
    '- 范围：运动数据、骨架兼容、预览与来源信息',
    '- 社区低分只触发人工复核，不自动删除。',
    '',
    '### 提交文件',
    sizes,
    '',
    '> 本 PR 由投稿原型创建于独立投稿分支；未直接修改默认分支。合并前请维护者审核来源与授权。',
    '',
  ].join('\n');
}

/**
 * 在目标公开仓库中创建独立投稿分支、提交动作包并开 PR。
 * 不直接写 baseBranch。调用前必须先完成 validateArtifact。
 */
export async function publishMotionPack({
  client, repo, baseBranch, manifest, report, files, submissionId,
  prBodyExtra = '',
} = {}) {
  if (!repo) throw new GitHubError('缺少目标仓库', 400);
  if (!baseBranch) throw new GitHubError('缺少基准分支', 400);
  if (!files || !files['motion.json']) throw new GitHubError('缺少已渲染的动作包文件', 400);
  if (!report?.passed) throw new GitHubError('自动校验未通过，不能提交', 422);
  const info = await client.getRepo(repo);
  if (info.private) throw new GitHubError(`${repo} 是私有仓库；公共动作库要求公开仓库`, 422);

  const baseRef = await client.getRef(repo, baseBranch);
  if (!baseRef) throw new GitHubError(`基准分支 ${baseBranch} 不存在`, 409);
  const baseCommitSha = baseRef.object.sha;
  const baseCommit = await client.getCommit(repo, baseCommitSha);

  const packPath = `packs/${manifest.id}/${manifest.version}`;
  const openPulls = await client.listPulls(repo, { state: 'open' });
  const pending = (openPulls || []).find((pull) => pull?.head?.ref?.startsWith(`submission/${manifest.id}-${manifest.version}-`));
  if (pending) {
    throw new GitHubError(`动作包 ${manifest.id}@${manifest.version} 已有待审核投稿（PR #${pending.number}）；请等待审核，或升级版本号后再投稿`, 409);
  }
  const existing = await client.getContent(repo, packPath, baseBranch);
  if (existing) throw new GitHubError(`动作包 ${manifest.id}@${manifest.version} 已存在，请升级版本号，不覆盖已有动作`, 409);

  const unique = (submissionId || crypto.randomUUID()).replace(/[^a-z0-9]/gi, '').toLowerCase().slice(0, 20) || '00000000';
  const branch = `submission/${manifest.id}-${manifest.version}-${unique}`;
  const orderedNames = [...SIGNED_FILES, 'CHECKSUMS.sha256'];
  const tree = [];
  for (const name of orderedNames) {
    const data = bytesFrom(files[name]);
    const blob = await client.createBlob(repo, toBase64(data));
    tree.push({ path: `${packPath}/${name}`, mode: '100644', type: 'blob', sha: blob.sha });
  }
  const newTree = await client.createTree(repo, baseCommit.tree.sha, tree);
  const commit = await client.createCommit(
    repo,
    `feat(motion): 投稿 ${manifest.id}@${manifest.version} — ${manifest.title}\n\n自动校验 ${report.summary.passed}/${report.summary.total} 通过；普通程序校验，0 次大模型调用。\n只含动作数据，不含世界规则。`,
    newTree.sha,
    [baseCommitSha],
  );
  await client.createRef(repo, `refs/heads/${branch}`, commit.sha);
  const pullBody = buildPullRequestBody({ manifest, report, files });
  const pr = await client.createPull(repo, {
    title: `[动作投稿] ${manifest.title} · ${manifest.id}@${manifest.version}`,
    head: branch,
    base: baseBranch,
    body: prBodyExtra ? `${pullBody}\n${prBodyExtra}\n` : pullBody,
  });
  return {
    repo,
    prNumber: pr.number,
    prUrl: pr.html_url,
    branch,
    commitSha: commit.sha,
    treeSha: newTree.sha,
    baseBranch,
    packPath,
    submittedAt: new Date().toISOString(),
  };
}

export async function validateAndPublish({ client, repo, baseBranch, artifact, files, submissionId, now = new Date() } = {}) {
  // 延迟导入避免 core 初始化顺序问题。
  const { validateArtifact } = await import('./validate.js');
  const report = await validateArtifact({ ...artifact, files, checksumsText: textFrom(files['CHECKSUMS.sha256']) }, { now });
  if (!report.passed) return { report, submission: null };
  const submission = await publishMotionPack({ client, repo, baseBranch, manifest: artifact.manifest, report, files, submissionId });
  return { report, submission };
}

export { renderPackFiles, readPngInfo, sha256Hex, textFrom };
