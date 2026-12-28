# 使用分层动作

## 先选谁来控制前进

| 使用场景 | 水平位移 | 如何播放 |
| --- | --- | --- |
| 角色控制器驱动的游戏 | `in-place`，默认 | 游戏按动画时间施加水平位移。走跑循环时，每步速度和动画速度要同步 |
| 视频、动作预览或直接按动画轨迹移动 | `travel` | 前进已经写入 `hips`。单段直接播放，连续循环只补上先前各周期累计的距离 |
| 转身和原地跳 | 两种版本相同 | 髋骨始终包含转向和竖直运动，避免再叠加一遍旋转或跳跃高度 |

工作台里的“原地”预览会滚动地面，方便检查落脚。导出的 GLB 只含角色。带位移的动画按原始髋骨轨道保存，没有额外的根运动节点。工具若自动提取或移除根运动，需要复核髋骨的位移与最终朝向。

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

每个角色使用独立播放器，事件与采样共用从 0 开始的单调时钟，单位为秒。游戏在事件发生时触发一次，未知事件返回 `false`。未指定映射时可以直接使用以下名字。

| 要做的事 | 事件名 | 对应动作 |
| --- | --- | --- |
| 行走、跑步、走着招手 | `walk` 或 `move`、`run`、`pass` | `walk`、`run`、`walk-wave` |
| 原地跳、向前跳 | `jump`、`jumpForward` | `jump`、`jump-forward` |
| 左右转 90° | `turnLeft`、`turnRight` | `turn-left-90`、`turn-right-90` |
| 经左侧或右侧掉头 | `turnBack`、`turnBackRight` | `turn-left-180`、`turn-right-180` |
| 停步回待机 | `rest` | `idle` |

```js
import { createRig } from './src/performer/rig.js';
import { createPlayer, CUES } from './examples/events.js';

const actor = createPlayer(createRig('heng', 'full'), CUES, 0.22, 'travel');
actor.trigger('jumpForward', 0);
actor.trigger('turnLeft', 0.82);    // 腾空时排队
const air = actor.sample(0.88);
actor.trigger('walk', 2.1);         // 转身后继续前进
const walking = actor.sample(3.6);
console.log(air.motion.queuedId, walking.motion.heading, walking.motion.position);
```

- 动作切换先混合控制量，再求解双腿。普通动作默认过渡 0.22 秒。步行和跑步的起步、停步与变速使用[换步规则](../examples/steps.js)，根据落脚时机另算过渡长度，`motion.transition` 在换步中为真。传入 0 可关闭换步和姿势混合，切换会立即改变姿势。
- 跳跃和转身播完后才接下一步。跑步蹬地和腾空时可等到下一次落脚再切换。每人只保留一个待接事件，后输入的覆盖前一次。未排队时单次动作回到待机，循环动作持续播放。
- `motion.position` 是累计水平位置，`motion.heading` 是已完成转向的角度，`motion.facingDegrees` 是当前髋骨角度，含步行摆动和转身进度。播放器保持最后位置和朝向。原地模式可将累计位置施加在父节点上，带位移模式已将它计入骨架，两者均已处理转身。
- 回看单段某个时刻可直接用 `sampleMotion`。第五个参数选 `'in-place'` 或 `'travel'`。

```js
import { sampleMotion } from './src/library/compose.js';

const frame = sampleMotion(rig, 'walk', 0.45, {
  head: 'glance', rightArm: 'wave', rightFingers: 'wave', face: 'smile'
});
```

可替换部分为 `head`、`leftArm`、`rightArm`、`face`、`leftFingers` 和 `rightFingers`。来源按基础片段的相对进度采样。位移和脚步由主片段控制。预制组合写在 [RECIPES](../src/library/compose.js)。组合规则按身体区域拆分，尚不自动判断任意视频或动捕中的动作含义。

- 右手坐标系，Y 向上，人物面朝 +Z，人物左手在 +X 一侧。距离用米，局部欧拉角用度。按每个关节的 `channels` 顺序应用旋转。
- `points` 和 `rotations` 是全局位置与旋转矩阵。`values` 是关节局部通道。`shapes` 是 0 到 1 的形态键权重。不要把全局矩阵重复当作局部旋转。
- `walk` 每 1.16 秒前进 1.02 米，`run` 每 0.72 秒前进 1.90 米，`walk-wave` 每 2.32 秒前进 2.04 米。未缩放时分别约为 0.88、2.64 和 0.88 米每秒。
- 左转朝 +X，右转朝 −X。导入 Unity 时会转换坐标系，示例角色左转后朝 Unity 的 −X。外部地形、碰撞、跳台高度和其他人物的重定向由目标引擎处理。

## 落脚、腾空与转向标记

```js
import { MOTIONS, markersBetween } from './src/library/compose.js';
import { travelAt } from './src/performer/locomotion.js';

const steps = markersBetween('run', -1, 0.76);
const contacts = steps.filter(event => event.type === 'contact');
const meters = travelAt(MOTIONS['jump-forward'], 0.82); // 0.42
```

`markersBetween(id, previous, current)` 接受单段的累计时间，返回上次采样之后、当前采样及之前的标记。首帧用 −1 取得第 0 秒的落脚。跨周期时不要先对时间取余，连续两次查询按前一次的结束时刻衔接。该函数用于查询单段时间轴。游戏切换时使用播放器的实际支撑脚，避免在换步阶段把预定标记当成实际碰撞。

- `contact`、`lift` 标注左脚或右脚的接触与离地。步行有双脚着地的交接，跑步每周期有两次双脚腾空。脚掌从脚跟滚到脚尖时，固定的是接触点，脚踝可以移动。
- `load`、`takeoff`、`apex`、`land`、`absorb` 分别在 0.35、0.60、0.82、1.04、1.25 秒。跳跃共 1.60 秒，向前跳的水平速度先增加、空中保持、落地后降低。用 `travelAt` 计算实际进度，避免把整段当成匀速运动。
- `settled` 标记转身完成。90° 分两步，180° 分四步。要让多段单独导出的 GLB 首尾相接，应在切换时将上一段的最终朝向交接给下一段。
- 在 GLB 中读取 `animations[i].extras.movement`，在 JSON 中读取 `body.movement`。有些导入器会忽略扩展信息，建议保留同时导出的 JSON。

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
- 工作台的 JSON 按接近 60 Hz 的均匀时钟采样，`fps` 为实际采样率。循环不重复末帧。新导出的单次动作有 `lastFrameAtEnd: true`，最后一帧精确落在 `durationSec`。旧文件继续按原有时钟读取。
- 只读 JSON 时，可从 `src/library/tracks.js` 导入 `externalTravel(body, elapsedSeconds)`，获得本版导出数据应额外施加的前向位移。带位移的循环在每次回到第 0 帧时增加一个周期距离。旧包没有 `movement` 时按其自身约定处理。
- 所有附加层与身体共用一个帧时钟。基础播放器忽略可选层，完整播放器只加载存在的层。补层按输入的帧数重采样一段细节，保留已有层。肘和膝的修形从原身体关节夹角推算，手指采用示例的手腕局部坐标。外部骨架的静止朝向、指长和表情名称可能需要重定向。
- 动作包校验只检查数据。查重以相同采样为准，不做语义相似度判断。来源、许可、穿模和动作表现需要人工看。

## 批量导出与验证

在仓库根目录使用 Node.js 22 或以上版本，无 npm 依赖。

```sh
node --test tests/*.test.mjs
node scripts/library.mjs catalog
node scripts/studio.mjs
node scripts/library.mjs models tmp/actors in-place
node scripts/library.mjs models tmp/video travel
node scripts/library.mjs movement tmp/moves in-place basic
node scripts/library.mjs movement tmp/detailed travel full
```

模型输出目录中会生成 `heng-basic.glb`、`heng-full.glb`、`xiu-basic.glb` 和 `xiu-full.glb`。脚本拒绝覆盖同名文件。要重复导出，请另选目录。工作台和命令行共用网格、动画和导出程序。每个模型都有 26 段动画。GLB 使用线性蒙皮与稀疏形态键。以每秒 60 帧为基础，在落脚、蹬地和冲击附近加密关键帧，每段的最后一个关键帧给出准确时长。

`movement` 命令在新的子目录中生成 `index.json` 以及两种身材各 8 个独立的基础移动 JSON。每条索引都包含文件名、人物、层级、时长、位移和阶段。`basic` 只含身体，`full` 可用 `splitMotion` 分离细节。

可用 Blender 4.5 后台模式生成带相机、灯光和时间线标记的两个完整工程。输出目录必须是新目录。

```sh
blender -b --factory-startup --python-exit-code 1 -P scripts/blender.py -- tmp/video tmp/shots
```

脚本会检查四个模型的骨架、权重和动画轨道，再把完整人物的骨骼与形态键排到同一条时间线上。两个工程都是动作试片，片段之间按顺序切换。要剪辑单段，在 Blender 时间线上找到对应的英文动作标记，设置所需帧范围。两种角色在此工程的前 355 帧都覆盖了 8 种基础移动。原地模型也可作为脚本输入。

## 验证范围

- `node --test tests/*.test.mjs` 检查两种比例、脚底接触、关节范围、腾空曲线、单次动作末帧、排队与方向、跨循环事件和导出回读。[GLB 检查](../tests/export-motion.test.mjs)从二进制解出骨骼、蒙皮与鞋底顶点，并采样关键帧之间的插值位置。
- 本次在 macOS 上用 Blender 4.5.18 导入两种身材、两种层级、两种位移共 8 个 GLB。逐帧检查两个带位移试片的取景。导出时使用的 [Khronos 校验器](https://github.com/KhronosGroup/glTF-Validator)版本为 `2.0.0-dev.3.10`。
- Unity 6000.7.1f1 配合 [Unity glTFast 6.12.1](https://docs.unity3d.com/Packages/com.unity.cloud.gltfast@6.12/manual/index.html) 导入上述 8 个 GLB。测试用 `Animator` 与 `AnimationClipPlayable` 逐段播放，关闭额外根位移，验证单段采样、位移和方向。这不覆盖 Unity 控制器的自动过渡、材质显示、外部地形、其他人物骨架或 Windows 构建。
