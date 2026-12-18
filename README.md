# 公共动作库

> **只描述「怎么动」。** NPC 什么时候选它、是在开门还是推窗、结果怎样，由各自的世界决定。

这里是公共动作库的主仓库。`main` 保存动作包与确定性校验器；每份投稿以 **Pull Request** 的形式接受审核，校验通过先标 **「实验」**，再由社区试用反馈；低分只触发人工复核，**不自动删除**。

- 投稿原型（网页界面 + 打包 + 预览 + GitHub 提交客户端）的源码在同仓库的 [`prototype/submission-v1`](https://github.com/110338/public-motion-library/tree/prototype/submission-v1) 分支中独立试作，不随动作包合入。
- 校验器只做普通程序检查：**0 次大模型调用**，不检查剧情、对话或世界观。
- 第一个示例投稿：`walk-natural-cmu-07-01@0.1.0`（CMU 07_01 · 317 帧自然步行）— [Pull Request #1](https://github.com/110338/public-motion-library/pull/1)，等待审核。

## 动作包

每个通过审核的动作包位于：

```text
packs/<pack-id>/<version>/
├── pack.json            # 清单、指标、来源、许可、作者、授权确认、lifecycle=experimental
├── motion.json          # 标准动作：humanoid.v1 槽位、旋转通道、根位移（米/度）
├── compatibility.json   # 槽位映射、两个兼容角色，worldRules 必须为 null
├── source.bvh           # 原始动捕，原样归档
├── preview.png          # 1200×900 自动预览：4 帧 × 衡 / 岫
└── CHECKSUMS.sha256     # 以上 5 个内容文件的 SHA-256
```

- 动作包只描述关节怎么动、兼容哪些 `humanoid.v1` 角色。
- 动作包不包含对象、场景、任务、台词或 NPC 动机；`compatibility.json` 里 `worldRules` 非空会被直接判失败。
- 来源许可（`source.licenseId`）与动作包发布许可（CC BY 4.0）分开记录。
- 格式与 8 项校验规则的完整说明见 [原型分支的 docs/FORMAT.md](https://github.com/110338/public-motion-library/blob/prototype/submission-v1/docs/FORMAT.md) 与 [CONTRIBUTING.md](CONTRIBUTING.md)。

## 自动校验（普通程序）

校验器已包含在本仓库：`scripts/validate-pack.mjs` 与 `src/core/`。对 PR 中新增 / 修改的每个 `packs/*/*/pack.json`，可在本地或 CI 中运行：

```bash
node scripts/validate-pack.mjs packs/<pack-id>/<version>
```

> 当前仓库尚未启用 GitHub Actions：推送 `.github/workflows` 文件需要 GitHub token 具备额外的 `workflow` scope。工作流草案保存在原型分支中，补齐权限或在 GitHub 网页添加后即可在 PR 上自动运行；目前投稿原型会在提交前于本地和投稿服务端各跑一遍同一校验器，并把结果写进 PR 正文。

共 8 项，全部由本仓库 `src/core/` 的确定性代码完成：

| 检查 | 回答的问题 |
| --- | --- |
| 包结构与清单 | 6 个文件与 `pack.json` 必填字段是否齐全、版本是否合法 |
| 标准动作可导入 | 帧数、通道、数值、时长是否合法，能否解析 |
| `humanoid.v1` 骨架兼容 | 17 个必需槽位是否齐全，`scope`/`worldRules` 是否正确 |
| 预览图可读取 | PNG 签名与尺寸是否正常 |
| 标准角色可播放 | 衡（1.72 m 基准体）抽查最多 33 帧，坐标有限且有真实运动 |
| 兼容角色可复用 | 同一份 `motion.json` 在岫（长臂体比例变体）上通过同样检查 |
| 来源与授权齐全 | 作者、来源链接、素材许可、CC BY 4.0 确认、确认人/时间 |
| 校验和一致 | `CHECKSUMS.sha256` 覆盖 5 个文件并逐一吻合 |

校验通过 = 动作数据完整、可播放、来源信息已确认。它**不代表**动作好看、好玩或适合某个世界。

## 审核与生命周期

```text
自动校验通过 → 标为「实验」（experimental） → PR 人工审核合并
             → 社区试用与反馈 → 低分 / 失败只进入人工复核，不自动删除
```

- **只验动作，不验剧情**：审核不评判剧情、世界规则或 NPC 决策。
- **先标实验**：通过校验的动作是“可试用”，不是“精品”或“官方认证”。
- **低分不自动删除**：评分只是信号，复核与下架必须有人工决定和理由。
- **不直接写 main**：投稿原型在独立 `submission/...` 分支提交 `packs/<id>/<version>/` 下的 6 个文件并开 PR；维护者审核后合并。

## 投稿

推荐使用投稿原型（`prototype/submission-v1` 分支）：上传现成 BVH → 自动生成标准动作、预览和兼容信息 → 确认来源与授权 → 8 项自动校验 → 提交 GitHub（独立投稿分支 + PR）。也可以按 [CONTRIBUTING.md](CONTRIBUTING.md) 手工准备相同的 6 个文件与 PR。

## 许可

- 动作包自身以 **CC BY 4.0** 发布（见各 `pack.json`）。
- 每个动作包的原始素材许可以 `source.licenseId` 与 `source.note` 为准；未核实来源与授权的投稿不应合并。
- 本仓库代码暂未有单独的开源许可声明，由维护者后续决定。

## 原型

投稿原型（网页界面、自动打包、双角色预览、普通程序校验与 GitHub 投稿客户端）位于 [`prototype/submission-v1`](https://github.com/110338/public-motion-library/tree/prototype/submission-v1) 分支，属于独立试作，不属于游戏主项目，也不会出现在动作包 PR 中。
