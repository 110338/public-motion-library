# GitHub 仓库连接与投稿

## 1. 连接状态（2026-12-18 已真实验证）

- **目标仓库**：[`110338/public-motion-library`](https://github.com/110338/public-motion-library) — `visibility: public`、默认分支 `main`。本原型的 `origin` 已指向它。
- **`.env.local`（gitignored）**：
  ```env
  MOTION_LIBRARY_REPO=110338/public-motion-library
  MOTION_LIBRARY_BASE_BRANCH=main
  GH_BIN=.tools/gh
  ```
  没有把 token 写进文件。
- **凭据来源**：`gh auth login` 已登录账号 `110338`。服务端与 `preflight` 通过仓库内置的官方 CLI（`.tools/gh`，gitignored）调用 `gh auth token`，token 只保留在内存。**没有读取 Chrome 钥匙串或 Cookie**；也没有使用 `GITHUB_TOKEN` 明文。
- **`npm run preflight` 实测**：`已连接 · public · 基准 main · origin 一致 · gh auth login`。
- **真实投稿已成功**：通过投稿原型 UI 实际调用 GitHub API，创建了 [Pull Request #1](https://github.com/110338/public-motion-library/pull/1)：
  - 分支：`submission/walk-natural-cmu-07-01-0.1.0-a8f1efef39c642c7a063` → `main`
  - 提交：`b5a2d80121c9f2e7e97d619cc7a7f812dfe7bf88`
  - 6 个文件全部在 `packs/walk-natural-cmu-07-01/0.1.0/`；`main` 未变；`gh pr view 1` 返回 `state: OPEN`、`changedFiles: 6`、`mergeable: MERGEABLE`
  - 记录见 [real-submission.json](real-submission.json)
- **尚未启用 GitHub Actions**：当前 gh token scopes 为 `read:org`、`repo`，缺 `workflow` scope。`gh auth refresh -s workflow` 的 OAuth 设备流程需要邮箱验证码，本次未继续，因此工作流文件没有推送到公开仓库；公开 `main` 的 README 已如实说明。本地原型分支保留了 `.github/workflows/validate-motion-pack.yml` 草案。
- **自动化回归仍使用本机模拟器**：`scripts/mock-github.mjs` 只用于测试私有仓库拒绝、幂等重试、未连接阻断、重复版本 409 等负例；其报告 [e2e-report.json](e2e-report.json) 带 `mock: true`。真实投稿请看 [real-submission.json](real-submission.json)。

核对当前状态（GitHub API 经系统代理时，若命令行直连超时，可给 `gh` 前缀 `HTTPS_PROXY=http://127.0.0.1:7890`）：

```bash
npm run preflight
gh pr view 1 --repo 110338/public-motion-library --json state,changedFiles,mergeable,headRefName,url
```

## 2. 连接真正的公开仓库

先取得 GitHub 写权限，二选一：

**方式 A · GitHub CLI 登录态（当前使用）**

```bash
gh auth login                      # 浏览器设备码登录；本机账号 110338 已登录
gh auth status                     # 确认账号与 scopes（当前 read:org, repo）
# 没有全局 gh 时：在 .env.local 设 GH_BIN=.tools/gh（相对仓库路径）或绝对路径
```

`.env.local` 不需要写 `GITHUB_TOKEN`；服务端会执行 `gh auth token --hostname github.com` 在内存中取得 token。若没有安装 gh，可将官方 CLI 放到 gitignored 的 `.tools/gh`。

**方式 B · 细粒度 GitHub Token**

在 GitHub 设置里创建 **fine-grained personal access token**，仅授权目标仓库，至少勾选：
- `Contents: Read and write`（创建 blob、tree、commit、ref）
- `Pull requests: Read and write`（列出与创建 PR）
- `Metadata: Read-only`（GitHub 自动附带）
- 如果组织启用了 SSO / 审批，需要先完成授权。

1. 复制模板并编辑（`.env.local` 已被 git 忽略）：

   ```bash
   cp .env.example .env.local
   ```

   ```env
   MOTION_LIBRARY_REPO=你的组织/公共动作库
   GITHUB_TOKEN=github_pat_xxxxxxxxx
   MOTION_LIBRARY_BASE_BRANCH=main
   ```


3. 运行连接预检：

   ```bash
   npm run preflight
   ```

   预检会依次确认：

   - `MOTION_LIBRARY_REPO` 是合法 `owner/repo`；
   - 若本地 `origin` 存在，必须指向同一个 GitHub 仓库（否则 `remote_mismatch`）；
   - `GITHUB_TOKEN` 存在且有效（401 → `bad_token`）；
   - 仓库可读且 **`private: false`**（私有 → `private`，此原型拒绝以私有库冒充公共动作库）；
   - token 对仓库有 `push` 权限（`no_write` 会拒绝）；
   - 基准分支（环境值或仓库 `default_branch`）存在；不存在 → `branch_missing`。

   只有以上全部通过才返回 `connected: true`，界面才允许提交。`GET /api/status` 返回同样的对象，但**不包含 token**。

4. 启动服务并刷新界面：

   ```bash
   npm start
   ```

   右上角标签变为 `GitHub · owner/repo`，提交面板显示「目标：owner/repo · 基准分支：main」。

## 3. 一次投稿在 GitHub 上发生什么

`POST /api/submit` 依次执行：

1. **服务端复验**：根据提交的 `manifest / motion / compatibility / sourceText / previewPngBase64` 重新渲染 6 个规范文件（不信任浏览器的 `files` 或校验和），对重新计算的字节运行同一套 `validateArtifact`。不通过返回 `422 validation_failed` + 校验报告，不开分支。
2. **再次核对仓库连接**：必须 `connected` 且仓库为公开；否则 `409 repo_not_connected`。
3. **防止重复投稿**：
   - `GET /repos/{repo}/pulls?state=open`，若已有 `submission/<id>-<version>-*` 的待审核 PR → `409`；
   - `GET /repos/{repo}/contents/packs/<id>/<version>?ref=<base>`，若基准分支已有同版本目录 → `409`（提示升级版本号，不覆盖已有动作）。
4. **读取基准**：`GET git/ref/heads/<base>` → commit sha → `GET git/commits/<sha>` → base tree sha。
5. **逐文件创建 blob**（base64，`POST git/blobs`），文件路径全部在 `packs/<id>/<version>/` 下：6 个规范文件，不包含原型代码或世界规则。
6. **`POST git/trees`**（带 `base_tree`）→ **`POST git/commits`**（parent 只有基准 commit）→ **`POST git/refs`** 创建独立分支 `submission/<id>-<version>-<submissionId 前 20 位>`。
7. **`POST pulls`**：标题 `[动作投稿] <title> · <id>@<version>`，head 为独立投稿分支，base 为基准分支。PR 正文包含：
   - 动作摘要、标准槽位/帧数/时长/fps/根位移/标签；
   - 来源、原始文件、来源许可、动作包许可、投稿人、授权确认时间；
   - 8 项自动校验结果表、0 次模型调用、motion SHA-256；
   - 复用验证（衡、岫共用同一 motion）；
   - 「只描述怎么动」「世界规则：null」「实验」「低分只触发复核，不自动删除」；
   - 6 个文件及字节数。
8. **不写默认分支**：整个过程从不向 `baseBranch` 创建 commit / ref / 文件更新。即使 PR 合并由维护者在 GitHub 上完成，自动校验工作流（`.github/workflows/validate-motion-pack.yml`）也只运行普通程序。
9. **幂等**：同一 `submissionId` 在本地 `.submissions/<submissionId>.json` 记录成功后，重试直接返回原结果（HTTP 200，`idempotent: true`），不会重复建分支或开 PR。表单修改会生成新的 `submissionId`。

失败时的返回：

| HTTP | `error` | 含义 |
| --- | --- | --- |
| 400 | `bad_request` / `render_failed` | 请求缺字段、preview 不是合法 base64 等 |
| 409 | `repo_not_connected` | 服务端当前连接状态不允许提交；带 `connection` 说明 |
| 409 | `github_conflict` | 版本已在待审 PR / 基准分支中存在，或分支名碰撞 |
| 422 | `validation_failed` | 服务端重新校验未通过，带完整校验报告 |
| 4xx/5xx | `github_failed` | GitHub API 返回错误（权限、限流、分支保护等）；消息原样转给界面，不自动降级为写 main |

## 4. 本机模拟器（不是 GitHub）

`scripts/mock-github.mjs` 是一个仅用于测试的内存 GitHub API 模拟器，实现了上述流程用到的最小端点：

- `GET /repos/:repo`（可模拟私有仓库）
- `GET /repos/:repo/git/ref/heads/:branch`
- `GET /repos/:repo/git/commits/:sha`
- `GET /repos/:repo/contents/:path?ref=...`
- `POST /repos/:repo/git/blobs` / `git/trees` / `git/commits` / `git/refs`
- `GET /repos/:repo/pulls?state=open`、`POST /repos/:repo/pulls`

它不做网络请求；PR 链接形如 `https://github.com/<repo>/pull/1`，虽然长得像真实链接，但只存在于内存中。**不要把模拟器的结果当成真实投稿成果。**

手动预演：

```bash
# 终端 A
node scripts/mock-github.mjs 4319

# 终端 B
MOTION_LIBRARY_REPO=motion-lab/public-motion-library \
GITHUB_TOKEN=test-token \
GITHUB_API_BASE=http://127.0.0.1:4319 \
npm start
```

自动化验收：

```bash
npm run e2e
```

该命令同时验证：公开仓库预检、私有仓库拒绝、未连接仓库时界面与 API 都拒绝、创建分支/PR 不改 `main`、重复版本冲突、幂等重试、PR 正文内容、导出 ZIP 与提交分支字节一致。

## 5. 当前仍待处理 / 后续确认

1. **合并真实 PR #1**：当前 PR 处于 OPEN，等待维护者审核。审核通过后在 GitHub 网页合并即可让动作包进入 `main`；`main` 的 `packs/` 在那之前保持为空。
2. **GitHub Actions**：补 `workflow` scope（`gh auth refresh -h github.com -s workflow`，需邮箱验证码）或在 GitHub 网页直接添加 `.github/workflows/validate-motion-pack.yml`（内容见本地原型分支）。当前 PR 的校验报告来自投稿服务端复验，Actions 不会自动重跑。
3. **真实仓库的分支保护策略**：本次证明 `110338/public-motion-library` 允许 token 创建分支与 PR。若以后开启保护规则或更换组织仓库，请重新跑 `npm run preflight` 并观察 GitHub 返回的权限错误。
4. **`origin` 与原型分支**：`origin` 已指向目标仓库；本地原型 `prototype/submission-v1` 已推送（远端副本不含 workflow 文件，原因同上）。`main` 只保留公共库骨架，不包含原型 UI 代码。
5. **示例素材审核**：CMU 07_01 的 BVH 来自公开镜像并附来源说明；正式公开收录前按维护者政策复核即可。真实 PR 投稿人为 `110338`，本地演示填充的 `motion-demo` 不是真实账号。
