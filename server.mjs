#!/usr/bin/env node
/**
 * 公共动作库投稿原型 —— 本地服务。
 * 提供静态界面、仓库连接状态与 GitHub 投稿 API。无任何第三方依赖。
 */
import http from 'node:http';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import { validateArtifact } from './src/core/validate.js';
import { renderPackFiles } from './src/core/files.js';
import { inspectConnection, GitHubClient, publishMotionPack, GitHubError } from './src/core/github.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_PORT = 4318;
const MAX_BODY_BYTES = 24 * 1024 * 1024;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.bvh': 'text/plain; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

export function parseEnvFile(filePath) {
  const out = {};
  let text;
  try { text = fs.readFileSync(filePath, 'utf8'); } catch { return out; }
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    out[key] = value;
  }
  return out;
}

export function resolveEnv(rootDir = __dirname) {
  const fileEnv = parseEnvFile(path.join(rootDir, '.env.local'));
  // 进程环境优先于本地文件，方便临时预演不同仓库。
  return { ...fileEnv, ...process.env };
}

/**
 * 取得 GitHub 凭据：优先环境变量 GITHUB_TOKEN / GH_TOKEN；
 * 否则回退到 `gh auth token`（用户已通过 gh auth login 登录），
 * 这样无需读取浏览器钥匙串，也无需把 token 写入磁盘。
 */
export function resolveGitHubAuth(env = {}, rootDir = __dirname) {
  const direct = String(env.GITHUB_TOKEN || env.GH_TOKEN || '').trim();
  if (direct) return { token: direct, source: 'env' };
  const candidates = [];
  if (env.GH_BIN) {
    const configured = String(env.GH_BIN);
    candidates.push(path.isAbsolute(configured) ? configured : path.resolve(rootDir, configured));
  }
  candidates.push('gh', '/opt/homebrew/bin/gh', '/usr/local/bin/gh',
    path.join(process.env.HOME || '', '.local', 'bin', 'gh'));
  for (const candidate of candidates) {
    try {
      const token = execFileSync(candidate, ['auth', 'token', '--hostname', 'github.com'], {
        encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 8000,
      }).trim();
      if (token) return { token, source: candidate === 'gh' ? 'gh auth token' : `gh auth token (${candidate})` };
    } catch { /* 尝试下一个候选；没有 gh 时继续用匿名能力（仅能读公开仓库） */ }
  }
  return { token: '', source: 'none' };
}

export function getLocalRemote(rootDir) {
  try {
    const out = execFileSync('git', ['remote', 'get-url', 'origin'], { cwd: rootDir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    return out || null;
  } catch {
    return null;
  }
}

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Length': Buffer.byteLength(body),
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(body);
}

function sendText(res, status, text, contentType = 'text/plain; charset=utf-8') {
  res.writeHead(status, { 'Content-Type': contentType, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  res.end(text);
}

async function readJsonBody(req) {
  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    total += chunk.length;
    if (total > MAX_BODY_BYTES) {
      const error = new Error('请求体超过 24 MB 上限');
      error.statusCode = 413;
      throw error;
    }
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString('utf8');
  if (!raw) return {};
  try {
    return JSON.parse(raw);
  } catch {
    const error = new Error('请求体不是有效 JSON');
    error.statusCode = 400;
    throw error;
  }
}

function decodePreview(bytes) {
  if (typeof bytes !== 'string' || bytes.length === 0) throw new Error('缺少 previewPngBase64');
  const clean = bytes.replace(/^data:image\/png;base64,/, '');
  if (!/^[A-Za-z0-9+/=\s]+$/.test(clean)) throw new Error('previewPngBase64 不是 base64');
  return new Uint8Array(Buffer.from(clean, 'base64'));
}

async function resolveStatic(rootDir, pathname) {
  const publicDir = path.resolve(rootDir, 'public');
  const srcDir = path.resolve(rootDir, 'src');
  let decoded;
  try { decoded = decodeURIComponent(pathname); } catch { return null; }
  if (decoded.includes('\0')) return null;
  let baseDir = publicDir;
  let relative = decoded;
  if (decoded === '/' || decoded === '') relative = '/index.html';
  if (decoded.startsWith('/src/')) { baseDir = srcDir; relative = decoded.slice(4); }
  else if (decoded.startsWith('/fixtures/')) { baseDir = path.join(publicDir, 'fixtures'); relative = decoded.slice('/fixtures'.length); }
  else if (decoded.startsWith('/assets/')) { baseDir = path.join(publicDir, 'assets'); relative = decoded.slice('/assets'.length); }
  const resolved = path.resolve(baseDir, `.${relative.startsWith('/') ? relative : `/${relative}`}`);
  const rootWithSep = baseDir.endsWith(path.sep) ? baseDir : `${baseDir}${path.sep}`;
  if (resolved !== baseDir && !resolved.startsWith(rootWithSep)) return null;
  if (resolved.split(path.sep).some((part) => part.startsWith('.') && part !== '..')) return null;
  try {
    const stat = await fsp.stat(resolved);
    if (!stat.isFile()) return null;
    return { resolved, stat };
  } catch { return null; }
}

export function createMotionLibraryServer(options = {}) {
  const rootDir = options.rootDir || __dirname;
  const env = options.env || resolveEnv(rootDir);
  const localRemote = options.localRemote !== undefined ? options.localRemote : getLocalRemote(rootDir);
  const submissionsDir = options.submissionsDir || path.join(rootDir, '.submissions');
  const staticRoot = options.staticRoot || rootDir;
  const inflight = new Map();
  const auth = options.auth || resolveGitHubAuth(env, rootDir);
  let apiClientFactory = options.clientFactory || (() => new GitHubClient({
    token: auth.token,
    apiBase: env.GITHUB_API_BASE || 'https://api.github.com',
  }));

  async function connectionStatus() {
    try {
      return await inspectConnection({ env, localRemote, client: apiClientFactory(), token: auth.token });
    } catch (error) {
      return {
        repo: env.MOTION_LIBRARY_REPO || null,
        configured: Boolean(env.MOTION_LIBRARY_REPO),
        connected: false,
        state: 'api_error',
        message: `仓库连接检查失败：${error.message}`,
        checkedAt: new Date().toISOString(),
      };
    }
  }

  async function recordSubmission(id, record) {
    try {
      await fsp.mkdir(submissionsDir, { recursive: true });
      await fsp.writeFile(path.join(submissionsDir, `${id}.json`), `${JSON.stringify(record, null, 2)}\n`);
    } catch { /* 本地审计记录写失败不阻断已成功的 GitHub 投稿，结果仍返回给前端 */ }
  }

  async function readRecord(id) {
    try {
      const raw = await fsp.readFile(path.join(submissionsDir, `${id}.json`), 'utf8');
      return JSON.parse(raw);
    } catch { return null; }
  }

  async function handleSubmit(req, res) {
    const payload = await readJsonBody(req);
    const submissionId = typeof payload.submissionId === 'string' && /^[a-zA-Z0-9-]{8,64}$/.test(payload.submissionId)
      ? payload.submissionId
      : crypto.randomUUID();
    if (inflight.has(submissionId)) {
      const previous = await inflight.get(submissionId);
      return sendJson(res, previous.httpStatus || 200, previous.body);
    }
    const run = (async () => {
      const connection = await connectionStatus();
      if (!connection.connected) {
        return { httpStatus: 409, body: { ok: false, error: 'repo_not_connected', message: connection.message, connection } };
      }
      const existing = await readRecord(submissionId);
      if (existing?.submission?.prUrl) {
        return { httpStatus: 200, body: { ok: true, idempotent: true, submission: existing.submission, validation: existing.validation || null, files: existing.files || null } };
      }
      let previewBytes;
      try {
        previewBytes = decodePreview(payload.previewPngBase64);
      } catch (error) {
        return { httpStatus: 400, body: { ok: false, error: 'bad_request', message: error.message } };
      }
      const { manifest, motion, compatibility, sourceText } = payload;
      if (!manifest || !motion || !compatibility || typeof sourceText !== 'string') {
        return { httpStatus: 400, body: { ok: false, error: 'bad_request', message: '缺少 manifest、motion、compatibility 或 sourceText' } };
      }
      let files;
      try {
        files = await renderPackFiles({ manifest, motion, compatibility, sourceText, previewPngBytes: previewBytes });
      } catch (error) {
        return { httpStatus: 400, body: { ok: false, error: 'render_failed', message: `无法渲染动作包：${error.message}` } };
      }
      const report = await validateArtifact({
        manifest, motion, compatibility, sourceText, previewBytes,
        files, checksumsText: Buffer.from(files['CHECKSUMS.sha256']).toString('utf8'),
      });
      if (!report.passed) {
        return {
          httpStatus: 422,
          body: { ok: false, error: 'validation_failed', message: '服务端复验未通过，未提交 GitHub。', validation: report },
        };
      }
      try {
        const client = apiClientFactory();
        const submission = await publishMotionPack({
          client,
          repo: connection.repo,
          baseBranch: connection.baseBranch,
          manifest,
          report,
          files,
          submissionId,
        });
        const filesMeta = Object.fromEntries(Object.entries(files).map(([name, bytes]) => [name, bytes.length]));
        const record = {
          submissionId,
          createdAt: new Date().toISOString(),
          target: { repo: connection.repo, baseBranch: connection.baseBranch, visibility: connection.visibility },
          submission,
          validation: { passed: report.passed, summary: report.summary, fingerprint: report.fingerprint, validatedAt: report.validatedAt },
          files: filesMeta,
        };
        await recordSubmission(submissionId, record);
        return {
          httpStatus: 201,
          body: {
            ok: true,
            submission,
            validation: report,
            files: filesMeta,
            message: '已创建独立投稿分支与 Pull Request，等待维护者审核。',
          },
        };
      } catch (error) {
        const status = error instanceof GitHubError ? (error.status === 401 ? 502 : error.status || 502) : 502;
        return {
          httpStatus: status >= 400 && status < 600 ? status : 502,
          body: {
            ok: false,
            error: error.status === 409 ? 'github_conflict' : 'github_failed',
            message: error instanceof GitHubError ? error.message : `GitHub 投稿失败：${error.message}`,
          },
        };
      }
    })();
    inflight.set(submissionId, run);
    try {
      const result = await run;
      return sendJson(res, result.httpStatus, result.body);
    } finally {
      inflight.delete(submissionId);
    }
  }

  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://localhost');
      if (req.method === 'GET' && url.pathname === '/api/status') {
        return sendJson(res, 200, await connectionStatus());
      }
      if (req.method === 'GET' && url.pathname === '/api/health') {
        return sendJson(res, 200, { ok: true, service: 'public-motion-library-prototype', time: new Date().toISOString() });
      }
      if (req.method === 'POST' && url.pathname === '/api/submit') {
        return await handleSubmit(req, res);
      }
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        return sendJson(res, 405, { ok: false, error: 'method_not_allowed' });
      }
      const found = await resolveStatic(staticRoot, url.pathname);
      if (!found) return sendText(res, 404, 'Not found');
      const ext = path.extname(found.resolved).toLowerCase();
      res.writeHead(200, {
        'Content-Type': MIME[ext] || 'application/octet-stream',
        'Content-Length': found.stat.size,
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
      });
      if (req.method === 'HEAD') return res.end();
      fs.createReadStream(found.resolved).pipe(res);
    } catch (error) {
      if (error.statusCode) {
        return sendJson(res, error.statusCode, { ok: false, error: 'bad_request', message: error.message });
      }
      console.error('[server] 未处理异常：', error);
      return sendJson(res, 500, { ok: false, error: 'internal_error', message: '服务内部错误' });
    }
  });
  return { server, env, rootDir, connectionStatus };
}

export async function startServer(options = {}) {
  const app = createMotionLibraryServer(options);
  const port = options.port ?? Number(process.env.PORT || DEFAULT_PORT);
  const host = options.host || '127.0.0.1';
  await new Promise((resolve, reject) => {
    app.server.once('error', reject);
    app.server.listen(port, host, resolve);
  });
  const address = app.server.address();
  const actualPort = typeof address === 'object' && address ? address.port : port;
  return { ...app, port: actualPort, host, url: `http://${host}:${actualPort}` };
}

const isMain = (() => {
  try { return process.argv[1] && path.resolve(process.argv[1]) === __filename; } catch { return false; }
})();

if (isMain) {
  const app = await startServer();
  const status = await app.connectionStatus();
  console.log(`\n公共动作库 · 投稿原型`);
  console.log(`本地地址: ${app.url}`);
  console.log(`仓库连接: ${status.connected ? `已连接 ${status.repo}` : `未连接（${status.state}）— ${status.message}`}`);
  console.log(status.connected ? `基准分支: ${status.baseBranch}\n` : '');
}
