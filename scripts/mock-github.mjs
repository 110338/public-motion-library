#!/usr/bin/env node
/**
 * 仅用于本机测试/界面预演的 GitHub API 模拟器。
 * 它不是 GitHub：生成的 PR 链接只存在于内存，不对外发送网络请求。
 * 启动：node scripts/mock-github.mjs [port]
 */
import http from 'node:http';
import crypto from 'node:crypto';
import { pathToFileURL } from 'node:url';

function sha1(text) {
  return crypto.createHash('sha1').update(text).digest('hex');
}

function json(res, status, body) {
  const text = JSON.stringify(body);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': Buffer.byteLength(text) });
  res.end(text);
}

async function readBody(req) {
  let raw = '';
  for await (const chunk of req) raw += chunk;
  if (!raw) return {};
  try { return JSON.parse(raw); } catch { return {}; }
}

export async function startMockGitHub(options = {}) {
  const state = {
    repo: options.repo || 'motion-lab/public-motion-library',
    private: Boolean(options.private),
    defaultBranch: 'main',
    token: options.token || 'test-token',
    permissions: options.permissions || { admin: true, push: true, pull: true },
    blobs: new Map(),
    trees: new Map(),
    commits: new Map(),
    refs: new Map(),
    filesByBranch: new Map(),
    pulls: [],
    requests: [],
    nextPull: 1,
  };
  const mainTreeSha = sha1('initial-tree');
  const mainCommitSha = sha1('initial-commit');
  state.trees.set(mainTreeSha, []);
  state.commits.set(mainCommitSha, { sha: mainCommitSha, tree: { sha: mainTreeSha }, parents: [], message: 'initial' });
  state.refs.set('refs/heads/main', mainCommitSha);
  state.filesByBranch.set('main', new Map());

  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://mock.local');
      const pathname = decodeURIComponent(url.pathname);
      const body = req.method === 'GET' ? {} : await readBody(req);
      state.requests.push({ method: req.method, path: pathname, query: url.search, body, authorization: Boolean(req.headers.authorization) });

      if (options.requireToken !== false && req.headers.authorization !== `Bearer ${state.token}`) {
        return json(res, 401, { message: 'Bad credentials' });
      }
      const repoPrefix = `/repos/${state.repo}`;
      if (pathname === repoPrefix && req.method === 'GET') {
        if (state.private && options.hidePrivateFromUnauth) return json(res, 404, { message: 'Not Found' });
        return json(res, 200, {
          full_name: state.repo, private: state.private, default_branch: state.defaultBranch,
          permissions: state.permissions, html_url: `https://github.com/${state.repo}`,
        });
      }
      if (!pathname.startsWith(`${repoPrefix}/`)) return json(res, 404, { message: 'Not Found' });
      const rest = pathname.slice(repoPrefix.length + 1);

      if (req.method === 'GET' && rest.startsWith('git/ref/heads/')) {
        const branch = rest.slice('git/ref/heads/'.length);
        const sha = state.refs.get(`refs/heads/${branch}`);
        if (!sha) return json(res, 404, { message: 'Not Found' });
        return json(res, 200, { ref: `refs/heads/${branch}`, object: { sha, type: 'commit' } });
      }
      if (req.method === 'GET' && rest.startsWith('git/commits/')) {
        const sha = rest.slice('git/commits/'.length);
        const commit = state.commits.get(sha);
        if (!commit) return json(res, 404, { message: 'Not Found' });
        return json(res, 200, commit);
      }
      if (req.method === 'GET' && rest.startsWith('contents/')) {
        const filePath = rest.slice('contents/'.length);
        const ref = url.searchParams.get('ref') || state.defaultBranch;
        const files = state.filesByBranch.get(ref) || new Map();
        const blobSha = files.get(filePath);
        if (!blobSha) return json(res, 404, { message: 'Not Found' });
        return json(res, 200, { path: filePath, sha: blobSha, type: 'file' });
      }
      if (req.method === 'POST' && rest === 'git/blobs') {
        const content = String(body.content || '');
        const blobSha = sha1(`blob\0${content}`);
        state.blobs.set(blobSha, { sha: blobSha, content: content.replace(/\n/g, ''), encoding: body.encoding || 'utf-8' });
        return json(res, 201, { sha: blobSha, url: `https://api.github.com/repos/${state.repo}/git/blobs/${blobSha}` });
      }
      if (req.method === 'POST' && rest === 'git/trees') {
        const baseEntries = body.base_tree ? (state.trees.get(body.base_tree) || []) : [];
        const merged = new Map(baseEntries.map((entry) => [entry.path, entry]));
        for (const entry of body.tree || []) merged.set(entry.path, entry);
        const entries = [...merged.values()].sort((a, b) => a.path.localeCompare(b.path));
        const treeSha = sha1(`tree:${JSON.stringify(entries)}:${state.trees.size}`);
        state.trees.set(treeSha, entries);
        return json(res, 201, { sha: treeSha, tree: entries, truncated: false });
      }
      if (req.method === 'POST' && rest === 'git/commits') {
        const sha = sha1(`commit:${body.tree}:${(body.parents || []).join(',')}:${body.message}:${state.commits.size}:${Date.now()}`);
        const commit = {
          sha, tree: { sha: body.tree }, parents: (body.parents || []).map((parent) => ({ sha: parent })),
          message: body.message, author: { name: 'Mock Submitter', date: new Date().toISOString() },
          committer: { name: 'Mock Submitter', date: new Date().toISOString() },
          html_url: `https://github.com/${state.repo}/commit/${sha}`,
        };
        state.commits.set(sha, commit);
        return json(res, 201, commit);
      }
      if (req.method === 'POST' && rest === 'git/refs') {
        const ref = body.ref;
        if (state.refs.has(ref)) return json(res, 422, { message: 'Reference already exists' });
        if (!state.commits.has(body.sha)) return json(res, 422, { message: 'Object does not exist' });
        state.refs.set(ref, body.sha);
        const branch = ref.replace(/^refs\/heads\//, '');
        const commit = state.commits.get(body.sha);
        const entries = state.trees.get(commit.tree.sha) || [];
        state.filesByBranch.set(branch, new Map(entries.map((entry) => [entry.path, entry.sha])));
        return json(res, 201, { ref, object: { sha: body.sha, type: 'commit' } });
      }
      if (req.method === 'GET' && rest === 'pulls') {
        const wantedState = url.searchParams.get('state') || 'open';
        const pulls = wantedState === 'all' ? state.pulls : state.pulls.filter((pull) => pull.state === wantedState);
        return json(res, 200, pulls);
      }
      if (req.method === 'POST' && rest === 'pulls') {
        const { title, head, base, body: pullBody } = body;
        if (!state.refs.has(`refs/heads/${head}`)) return json(res, 422, { message: 'head branch does not exist' });
        if (!state.refs.has(`refs/heads/${base}`)) return json(res, 422, { message: 'base branch does not exist' });
        const number = state.nextPull;
        state.nextPull += 1;
        const pull = {
          number, title, head: { ref: head }, base: { ref: base }, body: pullBody,
          html_url: `https://github.com/${state.repo}/pull/${number}`,
          state: 'open', created_at: new Date().toISOString(),
        };
        state.pulls.push(pull);
        return json(res, 201, pull);
      }
      return json(res, 404, { message: `Mock GitHub 未实现：${req.method} ${pathname}` });
    } catch (error) {
      console.error('[mock-github]', error);
      return json(res, 500, { message: error.message });
    }
  });

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(options.port ?? 0, '127.0.0.1', resolve);
  });
  const address = server.address();
  const url = `http://127.0.0.1:${address.port}`;
  return {
    state,
    url,
    port: address.port,
    async close() {
      server.closeAllConnections?.();
      await new Promise((resolve) => server.close(resolve));
    },
  };
}

const isMain = (() => {
  try { return process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url; } catch { return false; }
})();
if (isMain) {
  const mock = await startMockGitHub({ port: Number(process.argv[2] || 0) });
  console.log(`[mock-github] 注意：这是本机 GitHub API 模拟器，不会真的提交到 GitHub。\n${mock.url}`);
  console.log(`用于预演：MOTION_LIBRARY_REPO=${mock.state.repo} GITHUB_TOKEN=${mock.state.token} GITHUB_API_BASE=${mock.url} node server.mjs`);
}
