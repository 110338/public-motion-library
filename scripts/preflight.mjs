#!/usr/bin/env node
/**
 * 连接预检：确认目标确为公开的公共动作库仓库、凭据有效、基准分支存在。
 * 用法：node scripts/preflight.mjs
 * 不打印任何 token。
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveEnv, getLocalRemote, resolveGitHubAuth } from '../server.mjs';
import { inspectConnection, GitHubClient } from '../src/core/github.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const env = resolveEnv(ROOT);
const localRemote = getLocalRemote(ROOT);
const auth = resolveGitHubAuth(env, ROOT);
let status;
try {
  const client = new GitHubClient({
    token: auth.token,
    apiBase: env.GITHUB_API_BASE || 'https://api.github.com',
  });
  status = await inspectConnection({ env, localRemote, client, token: auth.token });
} catch (error) {
  status = { connected: false, state: 'api_error', message: error.message, repo: env.MOTION_LIBRARY_REPO || null };
}

const rows = [
  ['目标仓库', status.repo || env.MOTION_LIBRARY_REPO || '（未配置 MOTION_LIBRARY_REPO）'],
  ['可见性', status.visibility || '未确认'],
  ['基准分支', status.baseBranch || '—'],
  ['本地 origin', localRemote || '（未设置）'],
  ['origin 与目标一致', status.remoteMatches === null || status.remoteMatches === undefined ? '不适用' : (status.remoteMatches ? '是' : '否')],
  ['GitHub 凭据', auth.token ? `已提供 · ${auth.source === 'env' ? 'GITHUB_TOKEN' : 'gh auth login'}` : '未提供'],
  ['连接结果', status.connected ? '已连接 · 可以只向投稿分支开 PR' : `未连接 · ${status.state}`],
];
console.log('\n公共动作库 · 仓库连接预检');
console.log('─'.repeat(46));
for (const [label, value] of rows) console.log(`${label.padEnd(14, '　')} ${value}`);
console.log('─'.repeat(46));
console.log(status.message || '');
if (!status.connected) {
  console.log('\n尚未连接真实仓库：不会伪造 PR，也不会向未知地址发送任何内容。');
  console.log('请复制 .env.example 为 .env.local，填入公开仓库 owner/repo 与最小权限 token 后重试。');
  process.exitCode = 1;
} else {
  console.log(`\n确认目标：${status.repo}（公开）· 基准分支 ${status.baseBranch} · 只创建独立投稿分支与 PR。`);
}
