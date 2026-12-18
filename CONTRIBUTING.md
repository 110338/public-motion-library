# 投稿说明

## 推荐方式：通过投稿原型

1. 使用 `prototype/submission-v1` 分支中的投稿原型（网页界面）。
2. 上传一份受支持的 BVH 动捕；系统自动生成标准动作、四帧双角色预览、兼容信息和 6 个规范文件。
3. 确认来源与授权；自动校验 8/8 后点「提交到 GitHub 等待审核」。
4. 投稿会落在一个独立分支 `submission/<pack-id>-<version>-<id>`，只向 `main` 创建一个 PR。PR 正文包含来源、许可、8 项校验结果和 `motion.json` 指纹。不会直接写 `main`。

## 手工方式

1. 准备一个符合 `motion-pack/1` 的动作包目录（6 个文件）：`pack.json`、`motion.json`、`compatibility.json`、`source.bvh`、`preview.png`、`CHECKSUMS.sha256`。
2. 放入 `packs/<pack-id>/<version>/`，不得覆盖已有版本；修订请升级版本号。
3. 在 PR 描述中写清：动作摘要、素材来源与许可、投稿人、是否原创/已获授权。
4. 自动校验只做普通程序检查，不调用大模型。

## 必须遵守

- 只描述“怎么动”。不要提交剧情、对话、任务、场景对象或世界规则；`compatibility.json` 的 `worldRules` 必须为 `null`，`scope` 必须为 `motion-only`。
- 来源必须真实；素材许可与动作包 CC BY 4.0 发布许可分开标注；确认自己有权发布。
- 一个版本一个 PR。同一版本已存在时请等待审核或升级版本号。
- 通过自动校验的动作先标「实验」；社区低分只触发人工复核，不自动删除。
- 不为每份投稿编写或运行大模型评审；不为投稿添加世界规则测试。

## 本地校验

```bash
node scripts/validate-pack.mjs packs/<pack-id>/<version>
node scripts/validate-pack.mjs --all
```

校验器为确定性程序，要求 Node.js 22+，无第三方依赖。详细格式见原型分支 `docs/FORMAT.md`。
