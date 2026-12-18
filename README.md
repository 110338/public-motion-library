# 公共动作库 · 投稿原型

> **只描述「怎么动」。** NPC 什么时候选它、是在开门还是推窗、结果怎样，由各自的世界决定。

一个零第三方依赖的投稿原型：上传现成 BVH 动捕 → 自动打包、预览与兼容信息 → 普通程序自动校验 → 通过后以「实验」状态提交 GitHub 等待审核。视频转动作在第一版只保留入口与路线说明，不假装已经接通。

- **已连接并确认的公共动作库仓库**：[110338/public-motion-library](https://github.com/110338/public-motion-library)（**public**，默认分支 `main`）
- **真实示例投稿 PR**：[Pull Request #1](https://github.com/110338/public-motion-library/pull/1) — 6 个文件，独立投稿分支，状态「实验 · 待审核」；`main` 未被修改
- **真实投稿核验记录**：[docs/real-submission.json](docs/real-submission.json)，截图 [09-real-submission.png](docs/screenshots/09-real-submission.png)
- **独立试作分支**：`prototype/submission-v1`（同一公开仓库，不碰游戏主项目）
- **没有改动游戏主项目** `Desktop/PROJECT WORLD/1` 或任何已有游戏文件
- **在线界面**：本机服务已启动 <http://127.0.0.1:4318>；重启用 `npm start` 或双击 [start.command](start.command)

![首屏：只验动作，不验剧情](docs/screenshots/01-landing-real.png)

---

## 仓库连接：已真实确认（2026-12-18）

1. 最初工作区里没有现成的公共动作库仓库。按你的要求改用 **GitHub CLI 登录态**后（`gh auth login`，账号 `110338`），先确认该账号下没有可用的动作库仓库，于是创建了公开仓库 [`110338/public-motion-library`](https://github.com/110338/public-motion-library)，其 `main` 保存公共动作库骨架、校验器与投稿规则。
2. 把本原型的 `origin` 指向该仓库，并在 `.env.local` 配置：
   ```env
   MOTION_LIBRARY_REPO=110338/public-motion-library
   MOTION_LIBRARY_BASE_BRANCH=main
   GH_BIN=.tools/gh
   ```
   `.env.local`、`.tools/` 都在 `.gitignore` 中。
3. `npm run preflight` 实际输出：**已连接 · 公开仓库 · 基准 main · origin 一致 · gh auth login**。
4. 通过投稿原型界面（无头 Chrome 驱动真实本机服务）上传示例动捕、确认来源授权、自动校验 8/8，然后**真实调用 GitHub API**：
   - 当前公开仓库：<https://github.com/110338/public-motion-library>（public）
   - 真实 PR：[#1 · 自然步行 · CMU 07_01](https://github.com/110338/public-motion-library/pull/1)
   - 独立分支：`submission/walk-natural-cmu-07-01-0.1.0-a8f1efef39c642c7a063` → `main`
   - 提交 SHA：`b5a2d80121c9f2e7e97d619cc7a7f812dfe7bf88`；仅 6 个文件，全部在 `packs/walk-natural-cmu-07-01/0.1.0/`；`main` 的 `packs/` 在合并前仍为空
   - 用 `gh pr view 1` 复核：`state: OPEN`、`changedFiles: 6`、`mergeable: MERGEABLE`；正文含来源、许可、实验状态、8/8 校验表与 `世界规则：null`

### 登录与秘密处理方式

- **没有读取 Chrome 钥匙串或 Chrome Cookie。** 服务端与 `preflight` 在运行时调用 `gh auth token`（本机缓存官方 CLI 在 gitignored 的 `.tools/gh`，`GH_BIN=.tools/gh`），token 只在内存中使用，不落盘、不写进动作包、不出现在日志或接口响应里。
- 也支持 `GITHUB_TOKEN` 环境变量（推荐细粒度 token）；二者取其一。
- 当前 gh token 权限：`read:org`、`repo`。**缺少 `workflow` scope**：推送 `.github/workflows/` 会被 GitHub 拒绝，而 `gh auth refresh -s workflow` 的授权流程要求邮箱验证码，未继续。因此 GitHub 端暂未启用 Actions；本地原型仓库保留了工作流草案，`main` 的 README 已说明当前状态。现有真实 PR 的校验结果是投稿服务端复验后写入 PR 正文的（同一套普通程序，0 次模型调用）。

### 重新连接 / 换一台机器

```bash
# 方式 A（当前使用）：GitHub CLI 登录态
gh auth login                       # 只做一次
# .env.local 中 MOTION_LIBRARY_REPO / GH_BIN 指向目标仓库与 gh

# 方式 B：细粒度 GitHub Token
cp .env.example .env.local
#   MOTION_LIBRARY_REPO=owner/公共动作库仓库
#   GITHUB_TOKEN=github_pat_...      # Contents: RW; Pull requests: RW; Metadata: R
#   MOTION_LIBRARY_BASE_BRANCH=main

npm run preflight                   # 必须确认公开仓库、凭据、基准分支与 origin 都通过
npm start                           # 打开 http://127.0.0.1:4318
```

- 目标仓库**必须是公开仓库**；私有仓库会被拒绝。若设置了本地 `origin`，它必须与 `MOTION_LIBRARY_REPO` 一致，否则预检返回 `remote_mismatch`。
- 本原型使用 GitHub REST 直接在目标仓库创建独立投稿分支与 PR，不会把原型代码推到动作库，也不会改写默认分支。
- 未连接时界面会禁用提交并展示连接步骤（截图 `08-repo-disconnected.png`），不会伪造 PR。
- 更多连接细节见 [docs/GITHUB_CONNECTION.md](docs/GITHUB_CONNECTION.md)。

> **两套验收记录分开看**：`docs/real-submission.json` 是上面的真实公开 PR；`docs/e2e-report.json` 是自动化回归用的本机内存 GitHub 模拟器（明确 `mock: true`，包含私有仓库拒绝、幂等重试、未连接阻止、移动端等真实仓库验收没覆盖的负例）。截图 01-08 来自模拟器/自动化回归，`*-real.png` 与 `09-real-*` 来自真实连接。

---

## 第一版做了什么

| 要求 | 原型里的实现 |
| --- | --- |
| 两个入口，同一套流程 | 入口 01「有现成动捕」可用；入口 02「只有视频」展示未来链路并明确标为**暂未开放**。后续 AI 转动作只要产出同一份 BVH / 标准动作数据，就复用同一个打包器。 |
| 自动生成动作包 | 上传 `.bvh` 后自动解析、映射 `humanoid.v1` 槽位、标准化尺度与单位，生成 `motion.json`、`compatibility.json`、`pack.json`、四帧双角色 `preview.png`、原样归档的 `source.bvh` 与 `CHECKSUMS.sha256`，并打成 ZIP。 |
| 自动预览 | 浏览器 Canvas 实时三维骨架播放（播放/暂停、时间轴、三档速度、拖拽旋转），可在**衡（标准角色）**、**岫（兼容角色）**或**并排**之间切换。 |
| 自动校验 | 8 项固定规则、普通程序检查：文件/清单、动作导入、骨架兼容、预览可读、衡可播放、岫可复用、来源/授权齐全、校验和一致。**0 次大模型调用**。 |
| 只需确认来源和授权 | 投稿人只填作者、来源、许可并勾选确认；不需要写规则，也不需要为每份投稿写测试。演示素材自带来源预填，普通上传必须自己选择许可。 |
| 提交 GitHub 等待审核 | 通过后按钮变为「提交到 GitHub 等待审核」；服务端再次复验后创建独立 `submission/...` 分支、提交 `packs/<id>/<version>/` 下的 6 个文件，并开 PR 指向基准分支。默认分支不动。 |
| 通过先标「实验」 | 清单 `lifecycle: "experimental"`、界面徽标「实验」、PR 正文都写明；这不是「精品」或官方认证。 |
| 低分只触发复核，不自动删除 | 写在界面、PR 正文、清单与 CI 注释中；社区评分系统本身不在第一版范围。 |
| 动作和世界规则分开 | 校验只读动作与提交信息；`compatibility.json` 强制 `worldRules: null`，没有对象、场景、NPC 动机或「开门成功」类检查。 |

### 明确没做的

- **视频 → AI 转动作**：只有入口与路线说明，不能上传视频开始转换。
- **GitHub Actions 自动触发**：gh token 缺少 `workflow` scope，公开仓库 `main` 暂未包含 `.github/workflows`；本地原型保留了工作流草案。真实 PR #1 的校验由投稿服务端复验并在正文给出，启用 Actions 后可实现同一校验的自动复核。
- **社区评分、复核队列、动作库浏览站、审核后台**：只定义了生命周期与政策文案，没有做评分后端。
- **游戏引擎接入与蒙皮网格**：预览是原型内的风格化角色，不是游戏里的正式角色；复用验证使用同一套确定性正向运动学（FK）与比例变体，不等于已在游戏引擎中跑过。
- **手指与表情**：`humanoid.v1` 第一版标准化 23 个身体槽位；示例里 CMU 的 6 个手指关节会被忽略并记录在 `ignoredSourceJoints` 中，不会静默丢失。

---

## 直接试玩

需要 Node.js 22+（实际验收使用 Node v24.22.3）。无 npm 依赖，不需要联网安装包。

```bash
npm start
# 浏览器打开 http://127.0.0.1:4318
```

**这台 Mac 当前没有全局 `node` / `npm`**：可以直接双击 [start.command](start.command)，或在终端运行 `./start.command`。它会优先使用系统的 Node.js 22+，找不到时自动回退到本机 DeepSeek Harness 自带运行时，并打开浏览器到 `http://127.0.0.1:4318`（设置 `MOTION_NO_OPEN=1` 可不自动打开）。下面的 `npm ...` 命令适用于已安装 Node.js 22+ 的终端。

1. 点「用示例动捕 `07_01` 试跑」，或把任意受支持的 `.bvh` 拖进上传框 / 点「选择 BVH 文件」。
2. 看自动预览：按空格或 `Ⅱ` 播放/暂停；拖时间轴；点角色卡在「衡 / 岫 / 并排」间切换；拖拽舞台旋转镜头。
3. 在右侧确认来源与授权（演示素材已预填来源；普通上传需要选择许可）。
4. 自动校验变为 **8/8** 后，按钮可用；在已连接真实仓库时点「提交到 GitHub 等待审核」。
5. 「查看」每个包内文件；「下载动作包」得到 ZIP；「← 换一个文件」回入口重新开始。

不想连接真实仓库，但想看完整提交流程？在终端跑本机模拟器（**它不是 GitHub**）：

```bash
node scripts/mock-github.mjs 4319
# 另开终端：
MOTION_LIBRARY_REPO=motion-lab/public-motion-library \
GITHUB_TOKEN=test-token GITHUB_API_BASE=http://127.0.0.1:4319 \
npm start
```

或者直接跑自动验收（会启动临时模拟器 + 无头 Chrome）：

```bash
npm run e2e
```

### 界面速览

真实公开仓库（`110338/public-motion-library`）的界面：8/8 就绪时已指向真实仓库，提交后成功面板显示真实 PR #1（投稿人 `110338`）：

| 真实连接 · 校验 8/8 就绪 | 真实 PR #1 提交成功面板 |
| --- | --- |
| ![真实工作台：110338/public-motion-library](docs/screenshots/09-real-workbench-ready.png) | ![真实 PR #1 提交成功](docs/screenshots/09-real-submitted-panel.png) |

以下为自动化回归（本机 GitHub 模拟器）界面，用来覆盖负例与移动端：

| 自动校验 8/8，可提交 | 通过后提交，等待审核（模拟 PR） |
| --- | --- |
| ![工作台：8/8 通过](docs/screenshots/03-workbench-ready.png) | ![提交成功（本机模拟 PR）](docs/screenshots/05-submitted.png) |

| 双角色并排看复用 | 自动生成的包内预览图 |
| --- | --- |
| ![并排预览](docs/screenshots/02-preview-reuse.png) | ![四帧双角色标本](docs/screenshots/04-preview-sheet.png) |

未连接真实仓库时，提交按钮会禁用、按钮下方说明目标未连接，点击「查看连接方法」或右上角状态标签会打开连接步骤：

![未连接时的仓库预检](docs/screenshots/08-repo-disconnected.png)

---

## 拿一个动作跑通全流程

示例使用 **CMU Motion Capture Database #07_01（Walk / 317 帧）**，经 [Shriinivas/cmubvh](https://github.com/Shriinivas/cmubvh/tree/main/Sequence-001-009/07) 的公开 BVH 镜像下载，原始文件保存于 `public/fixtures/07_01.bvh`，来源与许可说明见 `public/fixtures/provenance.json` 与 [docs/VERIFICATION.md](docs/VERIFICATION.md)。

| 环节 | 结果 |
| --- | --- |
| 原始动捕 | 31 个来源关节、96 个通道、317 帧、`Frame Time 0.0083333`（120.0005 fps） |
| 自动标准化 | 映射到 23 个 `humanoid.v1` 槽位、72 个通道；原文件 96 → 标准 72 通道；动作时长 2.6417 s；髋部水平位移 4.548 m；归一化身高 1.72 m；未推断为循环（`loop: false`） |
| 被折叠 / 忽略 | `LHipJoint`、`RHipJoint` 是全程零旋转的辅助关节，折叠进标准骨架并记录；6 个手指关节被忽略并记录；如辅助关节在其它文件里带动画，打包会明确报错而不是悄悄丢动作 |
| 自动预览 | 1200×900 PNG，2 行 × 4 帧：上行衡、下行岫，共用同一组帧号与同一份 `motion.json` |
| 自动校验 | **8/8 通过，0 次大模型调用**；`motionSha256 = 22633a7741e1c980f4f59dbe839e27454c65986fe425e4bd03944fa41e141d0f` |
| 复用：衡（标准角色） | 33 个抽查帧均可播放；抽样身高 1.720 m；帧间累计位移 110.983 m |
| 复用：岫（兼容角色） | 同一份 `motion.json`、同一指纹；33 个抽查帧均可播放；抽样身高 1.708 m；帧间累计位移 109.153 m；只改比例与外观，不写第二份逐角色动画 |
| ZIP | 6 个文件，约 1.68 MB（`examples/walk-natural-cmu-07-01-0.1.0.zip`） |
| GitHub 提交（**真实公开仓库**） | [PR #1](https://github.com/110338/public-motion-library/pull/1) 由原型真实调用 GitHub API 创建：分支 `submission/walk-natural-cmu-07-01-0.1.0-a8f1efef39c642c7a063` → `main`；6 个变更文件全在 `packs/walk-natural-cmu-07-01/0.1.0/`；`main` 不变；`gh pr view` 复核 OPEN / 6 files / MERGEABLE；投稿人 `110338` |
| GitHub 提交（自动化回归 · 本机模拟器） | 同一套客户端逻辑在模拟器中创建 PR #1；覆盖重复版本 409、幂等重试、未连接阻断、私有仓库拒绝、main 不变等断言；**不是真实投稿** |

可以直接查看已产出的动作包：

- [示例动作包目录](examples/walk-natural-cmu-07-01/0.1.0/pack.json)（6 个文件均在）
- [示例 ZIP](examples/walk-natural-cmu-07-01-0.1.0.zip)
- [自动生成的预览图](examples/walk-natural-cmu-07-01/0.1.0/preview.png)
- [真实投稿核验记录（公开 PR #1）](docs/real-submission.json)
- [端到端验收报告（本机模拟器，含 42 项检查与实际输出）](docs/e2e-report.json)
- [完整验证记录与限制](docs/VERIFICATION.md)

自己复验这份示例（普通程序，无需 Chrome）：

```bash
npm run validate -- examples/walk-natural-cmu-07-01/0.1.0
# 8/8 通过 · 普通程序 · 0 次模型调用
```

---

## 自动校验只回答四个问题

1. **这份动作包能不能导入？** —— 文件齐全、JSON 合法、清单标识/版本正确、帧/通道/数值/时长可解析。
2. **能不能在标准角色上播放？** —— 用正运动学在 `衡` 上抽查最多 33 帧，检查坐标有限、身高范围合理且有实际运动。
3. **同一个包能不能换个兼容角色再用？** —— 用同一份 `motion.json` 在 `岫`（长臂体变体）上再跑一遍；两份结果引用同一个动作指纹，不需要第二份逐角色动画。
4. **必要信息是否齐全？** —— 投稿人、来源标题、原始文件名、来源链接、素材许可、CC BY 4.0 发布确认、确认人/时间、`worldRules: null`、校验和。

**以下事情校验不管，也不会调用大模型来管**：剧情、对话、NPC 动机、对象是门还是窗、动作是否优雅、是否好玩、世界结果。详见 [docs/FORMAT.md](docs/FORMAT.md) 的检查表。

校验通过后，清单固定为：

```json
{
  "lifecycle": "experimental",
  "review": {
    "state": "pending-submission",
    "label": "实验",
    "note": "自动校验通过后以「实验」状态进入投稿审核；社区低分只触发复核，不自动删除。"
  },
  "tools": { "validator": "deterministic-program-v1", "modelCalls": 0 }
}
```

---

## 一次投稿会经过哪些文件

```text
packs/<pack-id>/<version>/
├── pack.json            # 清单：id、标题、版本、动作指标、来源、许可、授权确认、生命周期
├── motion.json          # 标准动作：23 个 humanoid.v1 槽位 × 旋转通道 × 根位移，米与度
├── compatibility.json   # 来源 BVH 槽位映射、折叠/忽略记录、两个兼容角色与复用协议；worldRules=null
├── source.bvh           # 原始上传文件，原样归档，便于追溯
├── preview.png          # 1200×900 自动生成预览：4 帧 × 衡/岫
└── CHECKSUMS.sha256     # 以上 5 个内容文件的 SHA-256
```

- 格式细节与字段示例见 [docs/FORMAT.md](docs/FORMAT.md)。
- PR 只会出现在 `packs/<id>/<version>/` 下，不写默认分支、不修改游戏主项目；同一版本若已有待审核 PR 或已合入，服务会以 `409` 拒绝重复投稿，提示等待审核或升级版本号。
- 自动校验在浏览器与服务端各跑一次（服务端不信任浏览器结果）；同一 `submissionId` 重试是幂等的，不会重复开 PR。

---

## 动作与世界：边界写进数据，不只写在口号里

| 动作库负责 | 世界各自决定 |
| --- | --- |
| 关节旋转、根位移、骨架槽位、尺度归一化 | NPC 为什么现在要动、选哪个动作 |
| 能套在哪些兼容身体上 | 面前是门还是窗、能不能碰到、有没有被堵住 |
| 来源、许可、预览、校验和 | 动作播完后世界状态怎么变 |
| 给角色的播放数据 | 任务、对话、剧情、失败与成功条件 |

示例中的「自然步行」只包含 317 帧关节旋转与根位移。它不携带门、窗、阿川、雾河镇或任何任务状态。`compatibility.json` 中若出现非 `null` 的 `worldRules`，`rig` 检查会直接失败。详见 [docs/POLICY.md](docs/POLICY.md)。

---

## 仓库结构与常用命令

```text
public-motion-library/
├── public/                 # 无框架单页界面：index.html / app.js / preview.js / styles.css
│   └── fixtures/           # CMU 07_01.bvh + provenance.json（来源与许可）
├── src/core/               # 浏览器与 Node 共用、零依赖：
│   ├── bvh.js              # BVH 解析
│   ├── humanoid.js         # humanoid.v1 槽位与映射
│   ├── fk.js               # 正向运动学与播放测量
│   ├── characters.js       # 衡 / 岫 角色比例、单帧求解、播放检查
│   ├── pack.js             # 自动打包
│   ├── files.js            # 规范文件渲染、校验和、PNG 头读取、stored ZIP 读回
│   ├── zip.js              # 零依赖 UTF-8 ZIP 导出
│   ├── validate.js         # 8 项普通程序自动校验
│   ├── github.js           # 公开仓库连接预检、独立分支 + PR 投稿
│   └── hash.js
├── server.mjs              # 静态服务 + /api/status + /api/submit（零依赖）
├── scripts/                # preflight / validate-pack / mock-github / e2e / chrome-cdp
├── tests/                  # node:test：解析、打包、校验、复用、GitHub 提交、服务集成
├── examples/               # 由浏览器实际生成并验证的 07_01 动作包与 ZIP
├── docs/                   # 格式、政策、连接、验证记录、截图、E2E 报告
└── .github/workflows/      # PR / main 上按变更动作包跑普通程序校验（无 LLM）
```

| 命令 | 作用 |
| --- | --- |
| `npm start` | 启动界面与投稿 API（默认 `127.0.0.1:4318`） |
| `npm test` | 20 项单元/集成测试：BVH、自动打包、8 项校验、负例、ZIP 读回、公开仓库预检、私有仓库拒绝、独立分支 PR、幂等重试、未连接拒绝 |
| `npm run e2e` | 无头 Chrome 端到端：上传示例 → 预览播放/换角色/并排 → 确认授权 → 8/8 → ZIP 读回 → 提交本机 GitHub 模拟器 → 重新上传文件 → 移动端 → 未连接阻断；生成本目录的截图与示例包 |
| `npm run validate -- examples/walk-natural-cmu-07-01/0.1.0` | 用普通程序校验一个已落盘的动作包目录；`-- --all` 校验 `packs/` 下全部动作包 |
| `npm run preflight` | 确认真实仓库连接：公开、凭据、基准分支、origin 一致性 |

---

## 已知边界与下一步

- **真实仓库已确认并已开出 PR #1**：`110338/public-motion-library` 为公开仓库；未合并前 `main` 的 `packs/` 为空，等待审核。重复提交同一版本会在真实仓库上命中「待审核 PR / 已有版本」的 409 分支；如果要再测真实写操作，请升级版本号或先关闭旧 PR。
- **GitHub Actions 还没启用**：当前 `gh` token 只有 `read:org`、`repo`。推送工作流文件需要的 `workflow` scope 可通过 `gh auth refresh -s workflow` 或在 GitHub 网页添加工作流获得；该授权流程要求邮箱验证码，本次未继续。公开库 `main` 暂无 `.github/workflows`；本地分支里的草案在补齐权限后可直接启用。
- **视频转动作**：等待平台 AI 链路跑通。后续只需让它输出与 `buildPackFromBvh` 相同的 BVH / 标准动作数据，然后复用 `renderPackFiles → validateArtifact → publishMotionPack`；界面入口 02 已预留说明。
- **标准骨架范围**：第一版只对常见人形 BVH 的 23 个身体槽位做自动映射，支持 CMU 命名与 Mixamo 风格命名；缺必需槽位、或者需要烘焙带动画的辅助关节时会明确报错。手指、表情、道具交互不在第一版。
- **重用验证的范围**：是原型内两个 `humanoid.v1` 角色间的确定性 FK 播放与比例变体测试，不是 Blender / Unity / Godot 的正式导入材质验证，也不代表游戏主项目已经接入。
- **社区反馈**：政策是「先标实验、低分只触发人工复核、不自动删除」；评分收集、复核队列与审核台属于后续产品面。
- **示例素材**：`07_01.bvh` 为 CMU Motion Capture Database 的公开数据，经 `Shriinivas/cmubvh` 镜像获取。镜像 README 引用 cgspeed 说明：CMU 未限制原始数据使用，BVH 转换者亦未追加限制。本原型再分发时保留了来源与说明；正式公开收录前请维护者按动作库政策复核该许可。真实 PR #1 的投稿人为 `110338`；本地示例包与自动化回归里的「公共动作库演示」「motion-demo」是验收占位，不代表真实投稿人。
