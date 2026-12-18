# 动作包格式与校验规则

版本：`motion-pack/1` · 规范化实现位于 `src/core/pack.js`、`src/core/files.js`、`src/core/validate.js`。

## 1. 动作包目录

```text
packs/<pack-id>/<version>/
├── pack.json
├── motion.json
├── compatibility.json
├── source.bvh
├── preview.png
└── CHECKSUMS.sha256
```

- `<pack-id>` 必须匹配 `^[a-z0-9][a-z0-9-]{1,63}$`。
- `<version>` 为 semver（第一版固定生成 `0.1.0`，重复投稿同版本会被服务端以 409 拒绝）。
- `CHECKSUMS.sha256` 覆盖前 5 个内容文件，不包含它自身；格式与 `sha256sum` 一致：`<64 位小写 hex><两个空格><文件名>`。

## 2. `pack.json` 清单

关键字段（示例值来自 `examples/walk-natural-cmu-07-01/0.1.0/pack.json`）：

```json
{
  "format": "motion-pack/1",
  "id": "walk-natural-cmu-07-01",
  "title": "自然步行 · CMU 07_01",
  "version": "0.1.0",
  "summary": "由 07_01.bvh 自动打包的 humanoid.v1 标准动作。只描述关节旋转、根位移与骨架要求，不含对象、场景或世界规则。",
  "action": { "id": "walk-natural", "title": "自然步行 · CMU 07_01", "tags": ["移动", "步行", "自然步速"] },
  "bodyType": "humanoid",
  "rig": "humanoid.v1",
  "entry": "mocap-upload",
  "lifecycle": "experimental",
  "files": {
    "manifest": "pack.json", "motion": "motion.json", "compatibility": "compatibility.json",
    "source": "source.bvh", "preview": "preview.png", "checksums": "CHECKSUMS.sha256"
  },
  "motion": { "fps": 120.0005, "frameCount": 317, "durationSec": 2.6417, "jointCount": 23, "rootMotion": "traveling", "hipTravelMeters": 4.548, "loop": false },
  "source": {
    "type": "mocap-file",
    "originalFilename": "07_01.bvh",
    "title": "CMU Motion Capture Database #07_01",
    "url": "http://mocap.cs.cmu.edu/",
    "author": "Carnegie Mellon University Graphics Lab",
    "licenseId": "CMU-MOCAP",
    "licenseName": "CMU Mocap Database（镜像页注明无使用限制）",
    "licenseUrl": "http://mocap.cs.cmu.edu/",
    "note": "……镜像页许可说明……"
  },
  "license": { "id": "CC-BY-4.0", "name": "Creative Commons Attribution 4.0 International", "url": "https://creativecommons.org/licenses/by/4.0/" },
  "author": { "name": "公共动作库演示", "github": "motion-demo" },
  "authorization": {
    "packLicense": "CC-BY-4.0", "termsVersion": "2026-12-18",
    "confirmed": true, "confirmedBy": "公共动作库演示", "confirmedAt": "2026-12-18T03:21:40.431Z"
  },
  "review": { "state": "pending-submission", "label": "实验", "note": "自动校验通过后以「实验」状态进入投稿审核；社区低分只触发复核，不自动删除。" },
  "tools": { "packer": "public-motion-library/prototype@0.1.0", "validator": "deterministic-program-v1", "modelCalls": 0 },
  "createdAt": "2026-12-18T03:21:38.276Z"
}
```

- `lifecycle` 在自动校验通过后必须为 `experimental`；`review.state` 可取 `pending-submission`、`pending-review`、`in-review`、`experimental`。
- `license` 是**动作包自身**的发布许可，固定 CC BY 4.0；`source.licenseId` 是**原始素材**的许可，两者分开记录。
- `source.licenseId` 必须来自内置列表：`CMU-MOCAP`、`CC0-1.0`、`CC-BY-4.0`、`CC-BY-SA-4.0`、`OWNER-AUTHORIZED`、`OTHER`。除 `OWNER-AUTHORIZED` / `OTHER` 外必填来源链接；`OTHER` 必须填来源备注。
- 没有「门 / 窗 / 对象 / 世界规则 / NPC」字段的位置；这些不属于动作包。

## 3. `motion.json` 标准动作

```json
{
  "format": "motion-pack.motion/1",
  "standard": "humanoid.v1",
  "bodyType": "humanoid",
  "units": "m",
  "upAxis": "Y",
  "rotationUnits": "degrees",
  "eulerConvention": "按每关节 channels 顺序自左向右相乘；与 BVH 一致",
  "normalizedHeightMeters": 1.72,
  "fps": 120.0005,
  "frameCount": 317,
  "durationSec": 2.6417,
  "loop": false,
  "skeleton": {
    "root": "hips",
    "jointCount": 23,
    "joints": [
      { "name": "hips", "parent": null, "rest": [0, 0, 0], "channels": ["Xposition", "Yposition", "Zposition", "Zrotation", "Yrotation", "Xrotation"] },
      { "name": "spine", "parent": "hips", "rest": [0, 0, 0], "channels": ["Zrotation", "Yrotation", "Xrotation"] }
    ]
  },
  "samples": [[0.635833, 1.128827, -2.27241, 0, 0, 0, 0, 0, 0]]
}
```

- `skeleton.joints` 按父先于子的顺序排列，每个关节带 `rest`（相对父槽位的静止偏移，单位米）与 `channels`。
- `samples[f]` 是一帧扁平数组，按 `skeleton.joints` 顺序拼接各关节的通道值。总长度必须等于所有通道数（示例 72）。
- 旋转为角度，顺序与 BVH 通道逐项一致（示例 `Zrotation Yrotation Xrotation`，矩阵 `Rz·Ry·Rx`）；根关节包含 `X/Y/Zposition`。
- 打包时把原始骨架统一归一化到 1.72 m 标准身高（示例缩放系数见兼容信息/构建计时；不承诺是源数据的真实物理标定），根位移同步缩放；这便于跨比例角色复用与预览，不是对来源动捕的测量重建。
- `durationSec = frameCount / fps`；预览以整帧循环播放。`loop` 只是自动推断的属性：首尾髋部位移 < 0.2 m 且平均关节差 < 0.08 m 才标为 `true`；示例位移 4.548 m，因此是 `false`。
- 规范化文件都把对象键按生成顺序写入、JSON 2 空格缩进并带换行；`CHECKSUMS.sha256` 由实际文件字节算出。

## 4. `compatibility.json` 兼容信息

字段：

- `bodyType: humanoid`、`rig: humanoid.v1`、`scope: "motion-only"`、`worldRules: null`
- `mappedSlots`：本次动作包实际存在的标准槽位
- `mapping`：标准槽位 → 来源 BVH 关节名（示例 `hips → Hips`、`spine → LowerBack`、`chest → Spine`、`upperChest → Spine1`、`leftUpperArm → LeftArm`……）
- `canonicalParents`：标准化后的槽位父子关系（跳过缺失的可选槽位时指向最近的存在祖先）
- `flattenedHelperJoints`：被折叠进标准骨架的辅助关节（示例 `LHipJoint`、`RHipJoint`）
- `ignoredSourceJoints`：不进入标准骨架的来源关节（示例 6 个手指关节）
- `profiles`：两个兼容角色 `heng`（衡，标准体）与 `xiu`（岫，长臂体）；每个声明 `jointScale`、`translationScale`、`groundAlign`
- `retargetProtocol`：逐关节复制旋转、根位移缩放、按槽位缩放骨长、用最低脚部关节对齐 `y=0`、确定性、`generativeCalls: 0`
- `metrics`：标准化身高、模型髋部位移、`loopCandidate` 等

### 标准槽位（humanoid.v1）

必需（17）：
`hips`、`spine`、`chest`、`neck`、`head`、
`leftUpperArm`、`leftLowerArm`、`leftHand`、`rightUpperArm`、`rightLowerArm`、`rightHand`、
`leftUpperLeg`、`leftLowerLeg`、`leftFoot`、`rightUpperLeg`、`rightLowerLeg`、`rightFoot`

可选（6）：
`upperChest`、`upperNeck`、`leftClavicle`、`rightClavicle`、`leftToes`、`rightToes`

示例 23 个槽位全部存在。别名表匹配大小写/分隔符不敏感，并识别 CMU 与 Mixamo 风格（如 `LeftUpLeg` ↔ `leftUpperLeg`、`LeftLeg` ↔ `leftLowerLeg`）。

### 映射与安全规则

- 如果标准槽位之间夹着来源的辅助关节，只有当这些关节的所有旋转通道在所有帧里都近似为零时，才允许折叠；否则打包抛 `CompatibilityError`，提示先烘焙到标准槽位。
- 缺失任何必需槽位 → 不生成动作包，明确列出缺少的槽位；不会假装角色兼容。
- 不支持的通道、非有限数值、过短动作、帧数/通道不匹配、骨架高度近 0 等都会在解析/打包阶段被拒绝。

### 两个兼容角色

| 角色 | 规格 | `jointScale`（相对衡） | 根位移缩放 | 对齐 |
| --- | --- | --- | --- | --- |
| 衡 `heng` | 标准体 · 基准比例 · 1.72 m | 全部 1.00 | 1.00 | 最低脚部关节贴 `y=0` |
| 岫 `xiu` | 长臂体 · 比例变体 | 上臂 +10%、前臂 +8%、大小腿 −5%、脚 +2%、躯干 +2~4% | 0.98 | 同上 |

两者使用同一 `humanoid.v1` 槽位集合与同一份 `motion.json`；岫没有自己的动作数据。外观/比例只在 `public/preview.js` 与 `src/core/characters.js` 中提供，不写入动作包。

## 5. 8 项自动校验

`validateArtifact` 不抛异常给调用方（坏输入也尽量给出 8 项报告）；服务端与浏览器共用同一实现。每项状态只有通过 / 不通过。

| 顺序 | id | 名称 | 检查内容 | 典型失败原因 |
| --- | --- | --- | --- | --- |
| 1 | `package` | 包结构与清单 | 6 个文件齐全；清单 format/id/title/version/summary/bodyType/rig/lifecycle/files 合法 | 缺 `preview.png`、id 非法、version 不是 semver、未标实验 |
| 2 | `motion` | 标准动作可导入 | format/standard/units 正确；帧数 2–100000；fps 1–240；samples 形状与通道一致；所有值有限；时长与帧数/fps 一致；根含位置通道 | NaN、null、通道数错、时长对不上、动作过短 |
| 3 | `rig` | 骨架兼容 | `humanoid.v1`；必须有 17 个必需槽位；mappedSlots 均在骨架中；至少 2 个兼容角色；`scope: motion-only` 且 `worldRules: null` | 缺槽位、夹带世界规则 |
| 4 | `preview` | 预览图可读取 | PNG 签名、尺寸 320–4096、≤ 12 MB | 不是 PNG、太小 |
| 5 | `standard` | 标准角色可播放 | 衡上等距抽查 ≤33 帧：坐标有限、身高 1.25–2.35 m、累计运动 > 0.05 m | 坏通道、冻结动作、异常缩放 |
| 6 | `reuse` | 兼容角色可复用 | 同一份 motion 在岫上同样抽查；记录两者抽样指标与共同指纹 | 同上 |
| 7 | `metadata` | 来源与授权齐全 | 作者；来源标题/原始文件名；许可已从列表选择；非原创类有来源链接；OTHER 有备注；CC BY 4.0 包许可；授权已确认且有确认人/时间；terms 版本一致；lifecycle=experimental；review.state 合法 | 未勾选确认、缺作者、缺来源链接、缺许可 |
| 8 | `integrity` | 校验和一致 | `CHECKSUMS.sha256` 格式合法、正好覆盖 5 个内容文件、逐一重算 SHA-256 一致 | 内容被改、缺文件、多出/少列文件 |

报告结构（`pack.json` 之外的运行时产物）：

```json
{
  "format": "motion-pack.validation/1",
  "scope": "motion-only",
  "lifecycle": "experimental",
  "validator": "deterministic-program-v1",
  "modelCalls": 0,
  "passed": true,
  "summary": { "passed": 8, "failed": 0, "total": 8 },
  "checks": [{ "id": "package", "label": "包结构与清单", "hint": "…", "pass": true, "message": "…" }],
  "failed": [],
  "fingerprint": {
    "manifestSha256": "…", "motionSha256": "…", "compatibilitySha256": "…", "sourceSha256": "…", "previewSha256": "…"
  },
  "reuseProof": {
    "oneMotionFile": "motion.json",
    "motionSha256": "…",
    "sameMotionSignatureForBothCharacters": true,
    "characters": [
      { "id": "heng", "name": "衡", "spec": "1.72 m 基准体", "playable": true, "heightSeen": 1.72 },
      { "id": "xiu", "name": "岫", "spec": "臂 +10% · 腿 −5% · 躯干 +3%", "playable": true, "heightSeen": 1.708 }
    ]
  },
  "validatedAt": "…"
}
```

**什么不在这里**：没有语义/剧情理解检查、没有 LLM 评审、没有画质或风格评分、没有「开门/推窗」行为测试。通过 = 可作为实验动作数据使用；不等于好玩或合适。

## 6. 生命周期

```text
自动校验通过
   ↓  清单标 experimental，界面显示「实验」
提交 GitHub 投稿分支 + PR
   ↓  waiting：pending-submission / pending-review
维护者审核合并
   ↓
动作库中以「实验」提供给社区试用
   ↓
低分 / 失败反馈  → 进入人工复核队列（只复核，不自动删除）
```

第一版把 `lifecycle` / `review` 字段与政策写进每个包和 PR；评分收集、复核队列与审核后台属于后续产品面。详见 [POLICY.md](POLICY.md)。
