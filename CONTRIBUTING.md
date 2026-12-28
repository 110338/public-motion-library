# 如何投稿

只会做基础动作也能投。可以提交一份新的身体动作，或给已有身体动作增加表情、肌肉修形或手指。保留来源、许可和原有版本，新的内容通过独立分支与 Pull Request 交给维护者审核。

仓库维护者负责最终审核。投稿人提交 PR，工具协助查重、拆层和检查格式。只有维护者复核并合并后才会进入目标分支。第三方原素材的许可单独保留，批量整理的 [CC0 动作](community/README.md) 与个人投稿分开管理。

## 第一步　先看库里有没有

下载并打开 [studio.html](studio.html)，点“整理投稿”，选本地文件。也可在仓库根目录运行下列命令。

```sh
node scripts/library.mjs check path/to/motion.json
node scripts/library.mjs check path/to/source.bvh
```

| 结果 | 接下来怎么做 |
| --- | --- |
| `new` | 没找到相同身体采样。检查目录和待审核 PR 中有没有相似版本 |
| `extension` | 相同身体已有记录。说明新增或修改了哪一层，附原动作和来源链接 |
| `duplicate` | 相同身体和提交的细节均已有记录，命令退出码为 2。无需重复提交 |

查重按骨架、采样率、循环、周期位移和逐帧数值计算 SHA-256，忽略文件名、标题和作者。换名不会变成新动作。内置动作和社区适配动作将常用的 30 和 60 两种目标采样率、原地与带位移导出一起登记，动作数量只计一次。其他帧率、不同关节排列或重新录制的相似动作仍需人看。离线版只知道构建时收录的内容，不会联网查询待审核 PR。

提交移动动作时请写明由谁控制水平位移。注明是否循环、每周期距离、前进方向和转身角度。若提供落脚、起跳、最高点或落地时间，维护者可按标记逐帧检查。旧格式或简单动作仍可只交身体层。

## 第二步　准备文件

### 基础或分层 JSON

在 `motions/<id>/<版本>/` 放入 `motion.json` 与 `entry.json`。前者可以直接使用工作台导出的基础 JSON 或分层 JSON。后者可参考下面的未确认模板。填写自己的信息和真实时间，只有获得发布权并同意 CC BY 4.0 后才能把确认字段改为 true。

```json
{
  "id": "example-motion",
  "version": "0.1.0",
  "title": "动作名称",
  "author": "作者",
  "source": "原创说明或可核实的来源链接，以及改编说明",
  "sourceLicense": "素材实际许可",
  "license": "CC-BY-4.0",
  "confirmed": false,
  "confirmedBy": "",
  "confirmedAt": "",
  "scope": "motion-only",
  "worldRules": null,
  "lifecycle": "experimental"
}
```

补层时保留原身体数据，另建版本。工作台可从完整文件单独取出身体。命令行可以拆成 `body.json` 与可选的 `face.json`、`hands.json`、`muscles.json`，再用所需文件组合。

```sh
node scripts/library.mjs split path/to/motion.json tmp-parts
node scripts/library.mjs join tmp-parts combined.json
```

拆分要求目标目录尚不存在，组合要求输出文件尚不存在。只保留 `body.json` 就能得到基础动作。切勿在未校对的情况下拼接不同帧率、身体比例或手腕坐标的轨道。[数据结构](docs/usage.md)列出了通道和时钟约定。

### 原始 BVH 动捕

原来的 [packs](packs) 六文件格式继续有效。可通过[投稿原型](https://github.com/110338/public-motion-library/tree/prototype/submission-v1)准备动作包并确认来源授权。每一版独占一个目录，包含 `pack.json`、`motion.json`、`compatibility.json`、`source.bvh`、`preview.png`、`CHECKSUMS.sha256`。运行 `node scripts/validate-pack.mjs packs/<id>/<版本>` 复核八项检查。工作台读取 BVH 时只提取身体，并列出省略的关节，保存好原始文件。

## 第三步　检查并申请收录

1. 只描述怎么动。对象、剧情、对话、NPC 动机和事件结果留在使用方。新 JSON 的清单和分层封装、旧包的兼容声明都使用 `scope: "motion-only"` 和 `worldRules: null`。
2. 在仓库根目录运行 `node scripts/library.mjs catalog`、`node --test tests/*.test.mjs` 和 `node scripts/studio.mjs`。目录检查读取内置动作、社区适配动作、已落盘的六文件包和 JSON 投稿。对新增 JSON 拒绝完全重复的动作。维护者可以代为更新离线工作台中的索引。
3. 每个版本一个 PR，说明动作、适用骨架、来源、素材许可、投稿许可和实际测试，补层时注明依赖。只向独立分支提交，保护已收录版本。
4. 维护者复核重复项、授权、预览和数据质量后决定是否合并。自动检查不证明许可有效，也不代表动作自然。低分只触发复核，禁止自动删除。投稿工具不直接写主分支。
