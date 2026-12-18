# Agent 约定 · 公共动作库投稿原型

- 这个仓库只处理「怎么动」：动作数据、预览、骨架兼容、来源授权与投稿。不要把剧情、场景物件、NPC 动机、任务条件或世界结果写进动作包、校验规则或测试。
- 自动校验必须是普通程序、确定性、0 次大模型调用；不要给投稿引入逐份 LLM 评审。
- 社区低分只触发人工复核，不自动删除；自动校验通过先标 `experimental`（实验）。
- 永远不在未确认目标仓库时伪造 GitHub 提交。真实投稿前先 `npm run preflight`；目标仓库必须公开，只创建独立投稿分支与 PR，不直接写默认分支。
- 当前真实目标：`110338/public-motion-library`（public）。凭据由 `GH_BIN=.tools/gh` 调用 `gh auth token` 在内存中取得，不读取 Chrome 钥匙串/Cookie，也不把 token 写入磁盘。真实示例 PR #1 已创建，见 `docs/real-submission.json`。
- gh token 当前缺少 `workflow` scope，公开仓库暂未启用 GitHub Actions；不要把 `.github/workflows` 推送到公开仓库，除非先补齐授权。本机自动化回归的 `mock-github` 结果不要写成真实投稿。
- 本仓库是独立试作仓库，不属于、也不要修改 `Desktop/PROJECT WORLD` 的游戏主项目。
- 改动后至少运行 `npm test`；涉及界面或提交流程再运行 `npm run e2e`（本机 GitHub 模拟器 + 无头 Chrome）。
- 文档/样例里的「公共动作库演示」「motion-demo」及模拟 PR 链接只是验收占位，不代表真实投稿或真实账号。
- 注意部分运行环境没有全局 `node`，可用 DSH 自带运行时：`ELECTRON_RUN_AS_NODE=1 "$DSH_NODE_EXECUTABLE" ...`。`npm` 脚本在标准 Node 22+ 环境可直接运行。
