# 验证记录

验收日期：2026-12-18（Asia/Shanghai）  
环境：macOS · Node v24.22.3（DSH 自带运行时，`ELECTRON_RUN_AS_NODE=1`）· 本机 Google Chrome（headless=new）  
机器可读结果：

- **真实投稿**：[docs/real-submission.json](real-submission.json)（目标公开仓库 `110338/public-motion-library` 的 PR #1）
- **本机模拟器自动化回归**：[docs/e2e-report.json](e2e-report.json)（每次 `npm run e2e` 会刷新，`mock: true`，用于负例/幂等/离线复验，不代表真实投稿）

> 两套记录请分开看：第 1.1 节是**真实 GitHub API 写入**的验证；第 3 节的 42 项 E2E 是本机内存模拟器 `scripts/mock-github.mjs` 的完整客户端回归（包含真实仓库未覆盖的私有仓库拒绝、重复版本冲突、未连接阻断、移动端等）。

## 1. 仓库连接预检（真实状态）

```text
$ npm run preflight
公共动作库 · 仓库连接预检
──────────────────────────────────────────────
目标仓库　　　　　　　　　　 110338/public-motion-library
可见性　　　　　　　　　　　 public
基准分支　　　　　　　　　　 main
本地 origin　　　　　 https://github.com/110338/public-motion-library.git
origin 与目标一致　　 是
GitHub 凭据　　　　　 已提供 · gh auth login
连接结果　　　　　　　　　　 已连接 · 可以只向投稿分支开 PR
──────────────────────────────────────────────
已连接公开仓库 110338/public-motion-library · 基准分支 main · 只向投稿分支开 PR

确认目标：110338/public-motion-library（公开）· 基准分支 main · 只创建独立投稿分支与 PR。
```

- `.env.local`（gitignored）：`MOTION_LIBRARY_REPO=110338/public-motion-library`、`MOTION_LIBRARY_BASE_BRANCH=main`、`GH_BIN=.tools/gh`；没有写入 token。
- 凭据由 `.tools/gh auth token` 在运行时读取，留于内存；**未读取 Chrome 钥匙串/Cookie**，未使用 `GITHUB_TOKEN` 明文。
- 账号原本没有公共动作库仓库，故创建了 [`110338/public-motion-library`](https://github.com/110338/public-motion-library)：`visibility: PUBLIC`、默认分支 `main`。

### 1.1 真实 GitHub 投稿：PR #1 已创建

通过原型界面（无头 Chrome 驱动真实本机服务，`startServer` 读取 `.env.local`）走完示例动捕上传 → 8/8 → 点击「提交到 GitHub 等待审核」→ 服务端真实调用 GitHub API：

| 项目 | 真实结果 |
| --- | --- |
| PR | [#1 · [动作投稿] 自然步行 · CMU 07_01 · walk-natural-cmu-07-01@0.1.0](https://github.com/110338/public-motion-library/pull/1) |
| 状态 | `OPEN`，`changedFiles: 6`，`mergeable: MERGEABLE`（`gh pr view 1` 复核） |
| 投稿分支 | `submission/walk-natural-cmu-07-01-0.1.0-a8f1efef39c642c7a063` → `main` |
| 提交 SHA | `b5a2d80121c9f2e7e97d619cc7a7f812dfe7bf88` |
| PR 文件 | 全部 6 个：`packs/walk-natural-cmu-07-01/0.1.0/{CHECKSUMS.sha256,compatibility.json,motion.json,pack.json,preview.png,source.bvh}` |
| `main` | 提交后 `packs/` 仍只有 `README.md`，没有被写入动作包 |
| 投稿人 | `110338`（真实账号） |
| PR 正文 | 含来源、许可、实验状态、8/8 校验表、0 次模型调用、motion SHA-256、世界规则 null、不自动删除 |

截图：`docs/screenshots/09-real-workbench-ready.png`（真实连接 · 8/8 就绪 · 并排预览），`09-real-submitted-panel.png`（真实 PR #1 成功面板），`01-landing-real.png`（真实连接首屏），`06-repo-preflight-real.png`（真实预检弹窗），`09-real-submission.png`（提交后整页；sticky 顶栏在整页截图中会出现重复，以局部/工作台截图为主）。核验记录在 [real-submission.json](real-submission.json)。

**未启用 GitHub Actions**：当前 gh token scopes 为 `read:org`、`repo`；`gh auth refresh -s workflow` 的设备授权要求邮箱验证码，本次没有继续。因此 `.github/workflows` 未推送到公开仓库，`main` 的 README 已如实写明「当前仓库尚未启用 GitHub Actions」。真实 PR 的校验结果来自投稿服务端复验（与浏览器同一套普通程序）。本地原型分支保留工作流草案。

## 2. 单元 / 集成测试：20 / 20 通过

```bash
ELECTRON_RUN_AS_NODE=1 "$DSH_NODE_EXECUTABLE" --test tests/*.test.mjs
# tests 20 · pass 20 · fail 0
```

| 文件 | 主要覆盖 | 通过 |
| --- | --- | --- |
| `tests/bvh-pack.test.mjs` | CMU 07_01 解析（31 关节、317 帧、96 通道）；humanoid.v1 映射；自动打包输出 23 槽位/72 通道/1.72 m/4.548 m；授权写入；损坏 BVH；缺必需槽位 `CompatibilityError`；ZIP 导出→读回逐字节一致 | 7 |
| `tests/validate.test.mjs` | 8 项全过；0 次模型调用；衡/岫共用 motion 指纹且身高不同；未确认授权只停在 metadata；缺许可/来源链接；改一个字节被 integrity 拦截；样本 NaN 被 motion/playback 拦截；`worldRules` 非空被 rig 拦截；缺必需槽位；坏预览与全空输入不抛异常 | 8 |
| `tests/github.test.mjs` | 连接预检（公开/无配置/缺 token/origin 不一致/坏 token）；私有仓库拒绝；独立投稿分支与 PR、main 不变、PR 分支内容与 ZIP 字节一致、重复版本 409；校验不过不建分支；本地服务 `/api/status` `/api/submit` 全链路；幂等重试不重复 PR；服务端复验失败 422；未连接仓库 409 且不发 PR | 5 |
| 合计 | | **20** |

## 3. 本机端到端验收（无头 Chrome + GitHub 模拟器）：42 / 42 通过

```bash
npm run e2e
# 本机 E2E · 应用 http://127.0.0.1:<port> · 模拟 GitHub http://127.0.0.1:<port>
```

> 注意：本节所有“PR #1”“已连接 `motion-lab/public-motion-library`”均来自本机内存模拟器，与第 1.1 节的真实仓库 PR 不同。

脚本启动本机服务（`MOTION_LIBRARY_REPO` 指向模拟器、`GITHUB_API_BASE` 指向模拟器）与无头 Chrome，依次验证：

### A. 入口与自动打包

- 首屏 1440px 无横向溢出；顶层标签显示已连接 `motion-lab/public-motion-library`；`/api/status` 返回公开仓库。
- 视频入口可展开路线说明，文字明确「打包之后完全不变」；按钮文案是「第一版暂未开放」，不出现已可用的假象。
- 用示例动捕后自动生成 6 个规范文件；未确认授权前自动校验为 **7/8**，唯一失败项是 `metadata`（等待确认来源与授权）。
- 自动生成的 `preview.png` 是真实 PNG，1200×900；标准动作 317 帧 / 23 槽位；校验报告 `modelCalls: 0`、`scope: motion-only`。
- 实时画布正在播放，约 350 ms 内时间轴推进；Canvas 采样到真实像素。

### B. 预览与复用

- 点「岫」后画布像素签名变化；点「并排」后再次变化；标签显示「并排 · 同一 motion.json」。
- 预览图 PNG 在页面中已解码到 1200×900。
- 填作者、勾选授权后自动变为 **8/8**；衡与岫可播放（抽样身高 1.72 m / 1.708 m，各抽查 33 帧）；`reuseProof` 与 `fingerprint.motionSha256` 一致。
- 界面包内查看器可以只读打开 `motion.json`（确认 `motion-pack.motion/1`）与 `preview.png`（确认 naturalWidth 1200）。
- 导出的 ZIP 6 个文件被 Node 端 `parseStoredZip` 读回，再次跑 8 项校验通过。

### C. 模拟 GitHub 投稿

- 用一个 `submissionId` 提交，恰好创建 1 个 PR；链接为 `https://github.com/motion-lab/public-motion-library/pull/1`（模拟器，仅内存存在）。
- 分支 `submission/walk-natural-cmu-07-01-0.1.0-<id>` 指向 `main`；`main` 的提交未改变；PR 分支只有 `packs/walk-natural-cmu-07-01/0.1.0/` 下 6 个文件。
- PR 正文含来源 `CMU Motion Capture Database #07_01`、实验状态、`0 次大模型调用`、`世界规则：null`、不自动删除等政策说明。
- 成功后表单锁定、按钮显示「已提交，等待审核」、成功面板显示 PR 编号与链接、流程条四步全部完成。

### D. 真正的文件上传入口

- 点「换一个文件」回到入口，用 Chrome 文件输入框选择 `public/fixtures/07_01.bvh`，应用自动打包成 `motion-07-01`（6 个文件）并提示等待确认来源与授权。
- 这一路没有示例来源元数据，所以不会自动填许可、不会伪装成已授权；`metadata` 检查按预期未通过。

### E. 未连接仓库的阻断

- 另起一个没有 `MOTION_LIBRARY_REPO` 的本机服务；顶层标签为「GitHub · 未连接」。
- 即使把示例的 8 项校验做到全过，按钮仍是禁用状态「目标仓库未连接」，标题变为「校验通过，等待连接仓库。」
- 点击按钮不会创建任何 PR（模拟器总 PR 数保持 1）。
- 打开连接弹窗可见「连接真正的公共动作库」「不会在未连接时伪造 PR」及三步配置；截图见 `docs/screenshots/08-repo-disconnected.png`。

### F. 适配

- 390×844 手机宽度首屏 `scrollWidth - innerWidth = 0`，无横向溢出。
- 浏览器内没有任何未捕获异常或 `console.error`。

## 4. 示例动作包复验

```bash
npm run validate -- examples/walk-natural-cmu-07-01/0.1.0
```

```text
自动校验 通过 · 8/8 · 普通程序 · 0 次模型调用
  ✓ 包结构与清单 — 6 个规范文件与各清单字段齐全
  ✓ 标准动作可导入 — 可导入：317 帧 / 23 个标准槽位 / 72 个通道
  ✓ humanoid.v1 骨架兼容 — 23 个槽位映射完成 · 必需槽位无缺失 · worldRules = null
  ✓ 预览图可读取 — PNG 1200×900 · 1156 KB
  ✓ 标准角色可播放 — 衡（1.72 m 基准体）可播放；抽查 33 帧 · 身高 1.72 m · 累计位移 110.98 m
  ✓ 兼容角色可复用 — 同一份 motion.json 在「岫」可播放；抽查 33 帧 · 身高 1.71 m · 累计位移 109.15 m
  ✓ 来源与授权齐全 — 公共动作库演示 · CMU Motion Capture Database #07_01 · CMU-MOCAP → CC-BY-4.0
  ✓ 校验和一致 — SHA-256 覆盖全部 5 个内容文件
  motion SHA-256 22633a7741e1c980f4f59dbe839e27454c65986fe425e4bd03944fa41e141d0f
```

- `unzip -t examples/walk-natural-cmu-07-01-0.1.0.zip`：6 个条目全部 `OK`，无压缩错误（stored ZIP）。
- ZIP 约 1.68 MB；`motion.json` 321 KB；`preview.png` 1.13 MB；`source.bvh` 235 KB。
- 当前示例包指纹（同 `docs/e2e-report.json`）：

| 文件 | SHA-256 |
| --- | --- |
| `motion.json` | `22633a7741e1c980f4f59dbe839e27454c65986fe425e4bd03944fa41e141d0f` |
| `source.bvh` | `cdfa9eb68a9e5a684a401fd8776be6a477272f9174cb80dd14e5dad6b736d82b` |
| `preview.png` | `ca01c5148a1017ea33d6f0af85f05b192c7a1d6fc2b51c18ee0b216b985b6ace` |
| `compatibility.json` | `d09a10ad5d11b18c92b24ad5f94dc3735d55a3415f4d9ca46331b2ecbc5a68e2` |

`pack.json` 的哈希会随 `createdAt`/`confirmedAt` 时间戳变化，以 `examples/.../CHECKSUMS.sha256` 与 `docs/e2e-report.json` 为准。

## 5. 尚未验证 / 已知边界

1. **GitHub Actions 自动触发**：公开仓库 `main` 暂未包含工作流文件（gh token 缺 `workflow` scope，授权需邮箱验证码）；`.github/workflows/validate-motion-pack.yml` 只在本地原型分支中备好，核心 `scripts/validate-pack.mjs` 已本机验证，未在 GitHub 上自动跑过。
2. **GitHub 上的分支保护/限流/组织 SSO 等边界**：本次真实写入只验证了普通公开仓库、当前 token 下的成功路径与 `gh pr view` 的结果；更严格的保护策略未测试。
3. **视频转动作**：未实现、未验证，只验证了入口的说明与「暂未开放」状态。
4. **社区评分 / 复核后端**：未实现；政策是文档、清单与界面承诺。
5. **游戏引擎对接**：没有修改或接入 `Desktop/PROJECT WORLD`。衡与岫的复用验证在本原型自己的 FK 播放器里完成。
6. **其它骨架格式与指骨**：只对 CMU 07_01 做了完整端到端，以及 20 项测试中的合成/负例；Mixamo 别名表存在但没有拿真实 Mixamo BVH 跑 E2E。手指/表情不进入标准骨架。
7. **大规模/极端文件性能**：解析上限为 8 MB / 100000 帧，本轮只测了 235 KB / 317 帧；浏览器 ZIP 为不压缩 stored 写法，大文件会更大，正式版应换压缩与流式处理。

## 6. 截图索引

| 文件 | 内容 |
| --- | --- |
| `docs/screenshots/01-landing-real.png` | 首屏（**真实**已连接 `110338/public-motion-library`），1440 宽全页 |
| `docs/screenshots/01-landing.png` | 首屏（mock 已连接状态），自动化回归用 |
| `docs/screenshots/02-preview-reuse.png` | 并排预览：衡与岫共用同一 motion |
| `docs/screenshots/03-workbench-ready.png` | 8/8 通过、已确认授权、已连接 mock 仓库的工作台 |
| `docs/screenshots/04-preview-sheet.png` | 自动生成并写入动作包的 1200×900 预览图 |
| `docs/screenshots/05-submitted.png` | 模拟 PR 创建后的工作台（表单锁定） |
| `docs/screenshots/05-submit-panel.png` | 提交成功面板局部 |
| `docs/screenshots/06-repo-preflight.png` | 已连接 mock 公开仓库的预检弹窗 |
| `docs/screenshots/07-landing-mobile.png` | 390px 宽手机首屏 |
| `docs/screenshots/08-repo-disconnected.png` | 未连接仓库时的预检/连接步骤弹窗 |
| `docs/screenshots/08-disconnected-workbench.png` | 未连接时 8/8 通过但提交按钮禁用 |
| `docs/screenshots/06-repo-preflight-real.png` | 真实目标仓库的预检弹窗 |
| `docs/screenshots/09-real-workbench-ready.png` | **真实连接 110338/public-motion-library、8/8 就绪的工作台** |
| `docs/screenshots/09-real-submission.png` | 真实 GitHub PR #1 创建后的整页截图（sticky 顶栏重复是整页截图伪影） |
| `docs/screenshots/09-real-submitted-panel.png` | 真实 PR 成功面板局部 |

> `01-landing-real.png`、`06-repo-preflight-real.png`、`09-real-*` 是真实 `110338/public-motion-library` 与真实 PR #1 的截图。其余自动化截图里的 `motion-lab/public-motion-library`、`motion-demo` 及对应 PR 链接为模拟器与演示数据，不是真实仓库与真实 PR。
