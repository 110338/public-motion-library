# 动作包目录

合入的动作包位于 `packs/<pack-id>/<version>/`。每个动作包必须包含且仅依赖这 6 个规范文件：

- `pack.json` — `motion-pack/1` 清单
- `motion.json` — `humanoid.v1` 标准动作
- `compatibility.json` — 槽位映射、兼容角色与复用协议（`worldRules: null`）
- `source.bvh` — 原始动捕
- `preview.png` — 4 帧 × 双角色预览
- `CHECKSUMS.sha256` — 以上 5 个文件的 SHA-256

不要手工修改已合入版本；修订时新增版本号。投稿流程见仓库根目录 `CONTRIBUTING.md`。
