# 基础与分层动作

每份新投稿使用 `motions/<id>/<版本>/entry.json` 和同目录的 `motion.json`。可以只提交身体动作。扩展层包括 `muscles`、`face`、`hands`。详见[投稿说明](../CONTRIBUTING.md)。

工作台内置动作由[程序](../src/performer/clips.js)和[组合规则](../src/library/compose.js)实时生成，不占用投稿名额。原有的 BVH 六文件动作包仍位于 [packs](../packs)。
