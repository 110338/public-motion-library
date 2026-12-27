# 使用分层动作

## 游戏事件

事件名称由游戏定义，映射示例放在 [examples/events.js](../examples/events.js)。只需要基本姿势时，`createRig('heng')` 只分配 23 个关节。传 `'full'` 开启全部细节，或传对象逐个指定。

```js
import { createRig } from './src/performer/rig.js';
import { createPlayer } from './examples/events.js';

const rig = createRig('xiu', { hands: true, face: true });
const player = createPlayer(rig, { meet: 'wave', confirm: 'nod-smile', move: 'walk' });
player.trigger('meet', 0);
const first = player.sample(0.8);
player.trigger('confirm', 0.8);
const next = player.sample(1.05);
```

每个角色使用独立播放器。时间为单调递增的秒数。切换时从当前姿势过渡，默认 0.22 秒，先混合控制量再求解脚底约束。单次动作结束后回到待机，循环动作持续到下一次触发。未知事件返回 false。游戏应在事件发生时触发一次。回看某一时刻可直接用 `sampleMotion`，无需播放器。

```js
import { sampleMotion } from './src/library/compose.js';

const frame = sampleMotion(rig, 'walk', 0.45, {
  head: 'glance', rightArm: 'wave', rightFingers: 'wave', face: 'smile'
});
```

可替换部分为 `head`、`leftArm`、`rightArm`、`face`、`leftFingers` 和 `rightFingers`。来源按基础片段的相对进度采样。位移和脚步由主片段控制。预制组合写在 [RECIPES](../src/library/compose.js)。组合规则按身体区域拆分，尚不自动判断任意视频或动捕中的动作含义。

- 右手坐标系，Y 向上，人物面朝 +Z，人物左手在 +X 一侧。距离用米，局部欧拉角用度。按每个关节的 `channels` 顺序应用旋转。
- `points` 和 `rotations` 是全局位置与旋转矩阵。`values` 是关节局部通道。`shapes` 是 0 到 1 的形态键权重。不要把全局矩阵重复当作局部旋转。
- `walk` 每 1.16 秒沿 +Z 前进 1.02 米。`walk-wave` 每 2.32 秒走两个周期。模型导出为原地动作，游戏按 `strideMeters` 和播放进度施加水平位移。脚底接触与中心位置估算只适用于本库平地示例，外部地形、碰撞和切换时的根位移由引擎处理。

## 拆分、补层与校验

```js
import { splitMotion, openMotion, joinMotion } from './src/library/tracks.js';
import { enrichMotion } from './src/library/enrich.js';

const parts = splitMotion(data);
const simple = parts.body;
const plusFace = enrichMotion(simple, 'smile', { face: true });
const playable = openMotion(plusFace, 'full');
const firstFrame = playable.frame(0);
const roundTrip = joinMotion(splitMotion(plusFace));
```

- 基础文件沿用 `motion-pack.motion/1`。它含一棵 `humanoid.v1` 骨架、根位移和 `samples` 数组。肩带、上胸、上颈与脚趾为可选关节，允许 17 到 23 个身体关节。旧的六文件包保持原校验流程。
- 分层文件 `motion.layers/1` 含 `scope`、`worldRules`、`body` 和 `layers`。身体本身可独立使用。手部 `layers.hands` 含 `joints` 和扁平的逐帧 `samples`，手指从对应手腕派生。表情和肌肉分别用 `layers.face`、`layers.muscles` 保存有序 `names` 和逐帧权重。层名、关节、父子关系、数值和帧数不合规时拒绝导入。
- 所有附加层与身体共用一个帧时钟。基础播放器忽略可选层，完整播放器只加载存在的层。补层按输入的帧数重采样一段细节，保留已有层。肘和膝的修形从原身体关节夹角推算，手指采用示例的手腕局部坐标。外部骨架的静止朝向、指长和表情名称可能需要重定向。
- 动作包校验只检查数据。查重以相同采样为准，不做语义相似度判断。来源、许可、穿模和动作表现需要人工看。

## 批量导出与验证

在仓库根目录使用 Node.js 22 或以上版本，无 npm 依赖。

```sh
node --test tests/*.test.mjs
node scripts/library.mjs catalog
node scripts/studio.mjs
node scripts/library.mjs models tmp/actors
```

模型输出目录中会生成 `heng-basic.glb`、`heng-full.glb`、`xiu-basic.glb` 和 `xiu-full.glb`。脚本拒绝覆盖同名文件。要重复导出，请另选目录。工作台和命令行共用网格、动画和导出程序。GLB 使用线性蒙皮与稀疏形态键，约 30 帧每秒，每段有独立名称，时长由最后一个关键帧确定。

可用 Blender 4.5 后台模式生成带相机、灯光和时间线标记的两个完整工程。输出目录必须是新目录。

```sh
blender -b --factory-startup --python-exit-code 1 -P scripts/blender.py -- tmp/actors tmp/shots
```

脚本会检查四个模型的骨架、权重和动画轨道，再把完整人物的骨骼与形态键排到同一条时间线上。两个工程都是动作试片，片段之间按顺序切换。要剪辑单段，在 Blender 时间线上找到对应的英文动作标记，设置所需帧范围。游戏引擎的导入器、绑定和实际播放需要另行验证。
