# 使用分层动作

[工作台](../studio.html)默认打开「弦」(`xian`) 的造型。切换至「澈」(`che`) 查看男体，也可选运动装「林」(`studio`)、短衫「衡」(`heng`) 和长臂体「岫」(`xiu`)。为兼容已有项目，不带人物参数的 `createRig()` 仍返回衡的基础骨架。完整的 197 个动作编号、原名和时长见[速查表](actions.md)。

## 检查模型与关节

- 「弦」和「澈」提供「造型」「比例」「动作」三种视图。点击「蓝色线稿」切换纸面效果。素面保留头部方向线，打开面部神态层后显示五官。
- 蓝色「关节点」和「骨骼线」分别开关。点选关节后显示 XYZ 世界坐标，单位为米。按空格暂停后可逐帧检查。
- 红色「重心线」连接估算重心和地面投影。绿色「支撑区」显示当前接地范围，右下角显示地面俯视图。两个开关彼此独立，不计算压力。参见[素体、重心与支撑](figure.md)。
- 全身与半身查看 23 个身体关节。开启双手层后，切换至左手或右手近景显示该手的 15 个指节。点「正面」「侧面」「背面」或「复位」回到全身。
- 「T 姿势」用于查看绑定，返回时恢复原时间和视角。「T 姿势 GLB」总是输出当前分层的 T 形绑定，不含动画。动作 GLB 沿用手臂下垂的内部绑定姿势，导入时按文件自身的逆绑定矩阵使用，不要把两个文件的逆绑定矩阵混用。
- 「下载当前动作」保留选中的面部和右手替换。「下载内置」或「下载类别」使用原始搭配，保留当前人物与启用的层。关节点、骨骼辅助线、重心线、接地阴影、网格、坐标和镜头均不烘进模型。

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

## 社区动作与事件

工作台已内嵌 171 段适配曲线。只用 26 段内置动作的代码无需加载社区数据。在 Node.js 中按需注册一次，之后 `sampleMotion`、`bakeMotion` 和 GLB 导出共用动作 ID。下面的时间单位为秒。

```js
import { readCommunity } from './scripts/community/read.mjs';
import { createRig } from './src/performer/rig.js';
import { sampleMotion } from './src/library/compose.js';
import { createActionPlayer } from './examples/community-events.js';
import { bakeMotion, externalDisplacement } from './src/library/tracks.js';

const clips = readCommunity();
const rig = createRig('studio', 'full');
const actor = createActionPlayer(rig);
actor.trigger('sit', 0);
const seated = actor.sample(2); // 落座后自动接坐姿待机
actor.trigger('chat', 2);
const talking = actor.sample(2.6);
actor.trigger('stand', 4);
const standing = actor.sample(6);

const id = 'm-dodge-left';
const pose = sampleMotion(rig, id, 0.24, { face: 'smile' }, 'travel');
const exported = bakeMotion(rig, id, 60);
const [x, z] = externalDisplacement(exported.body, 0.24);
console.log(clips[id].original, pose.points.leftHand, x, z);
```

在浏览器项目中，将 [index.json](../community/index.json) 和 [poses.bin](../community/poses.bin) 放到同一可访问目录。用 `installCommunity(index, new Uint8Array(arrayBuffer))` 注册同一版本的两个文件。离线使用可直接下载工作台。

- [社区事件示例](../examples/community-events.js)使用单调递增的时钟。事件可对应多段，最后一段可以循环。可以替换映射表，保留初始事件 `rest`。过渡使用局部旋转四元数和形态权重。示例仅针对相邻的原地动作，避免直接从侧卧切换到奔跑。内置移动、转身和脚步交接继续使用 [createPlayer](../examples/events.js)。
- 社区适配动作可替换 `face`、`leftFingers` 和 `rightFingers`。原始数据没有表情和肌肉层，手指轨道的来源保存在 `source`。自行替换手型后需要复核握持和承重。
- 有独立水平位移的社区动作在 `movement.pathXZ` 保留带正负号的路径。用 `externalDisplacement(body, seconds)` 读取需由游戏额外补上的 [X, Z]。带位移循环只补已完成周期。只有前向运动时也可使用 `externalTravel`。请勿把 `distanceMeters` 直接加到 Z 轴，横移与后退会走错方向。
- 没有独立路径时，「水平位移」会停在原地模式并禁用。动作仍可包含髋部的自然偏移。79 段标注道具的动作仅提供表演。来源、分类和例外见[社区导入说明](../community/README.md)。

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
node scripts/library.mjs figures tmp/figures
node scripts/library.mjs bundle tmp/all xian mask in-place
node scripts/library.mjs reference tmp/reference
node scripts/library.mjs bundle tmp/all studio basic in-place
node scripts/library.mjs bundle tmp/all studio full in-place
node scripts/community/list.mjs tmp/all/actions.csv
node scripts/library.mjs models tmp/actors in-place
node scripts/library.mjs models tmp/video travel
node scripts/library.mjs movement tmp/moves in-place basic
node scripts/library.mjs movement tmp/detailed travel full
```

- `figures` 生成弦、澈各三种分层（`basic`、`mask`、`full`）与三个静态姿势（`T`、`measure`、`balance`）的组合，共 18 份。
- `reference` 生成五个人物的基础版、完整版 T 姿势 GLB，共十份，文件名以 `-T.glb` 结尾。
- `bundle` 把 26 段内置和 171 段社区动作一起写入一个 GLB，并生成同名 JSON 目录。三个参数依次选人物（`xian`、`che`、`studio`、`heng`、`xiu`）、分层（`basic`、`full`，两款素体还可选 `mask`）、方式（`in-place`、`travel`）。使用 `list.mjs` 可另存中英文速查表。
- `models` 为五个人物各生成基础和完整版本，命名如 `studio-basic.glb`、`studio-full.glb`。每个文件只包含 26 段内置动作。

导出脚本拒绝覆盖同名文件。要重复导出，请另选目录。工作台和命令行共用网格、动画和导出程序。GLB 使用线性蒙皮与稀疏形态键。以每秒 60 帧为基础，在落脚、蹬地和冲击附近加密关键帧，每段的最后一个关键帧给出准确时长。

`movement` 命令在新的子目录中生成 `index.json` 以及五个人物各 8 个独立的基础移动 JSON。每条索引都包含文件名、人物、层级、时长、位移和阶段。`basic` 只含身体，`full` 可用 `splitMotion` 分离细节。

用 Blender 4.5 后台模式生成带相机、灯光和时间线标记的试片工程。输出目录必须是新目录。两种输入方式可任选。

```sh
blender -b --factory-startup --python-exit-code 1 -P scripts/blender.py -- tmp/video tmp/shots
blender -b --factory-startup --python-exit-code 1 -P scripts/blender.py -- tmp/all/studio-full-in-place-197.glb tmp/collection
```

第一条检查十个模型并为五个完整人物分别建立内置动作试片。第二条读取一份完整合集（也可指定 `xian-mask-in-place-197.glb`），按每秒 30 帧排好 197 段，用蒙皮后的人物范围为每段设置固定取景。打开工程后，按英文动作标记选择帧范围即可剪辑。时间轴用于选片，片段之间直接切换。连续表演仍需根据镜头连接和调整道具。

## 验证范围

- `node --test tests/*.test.mjs` 包含[社区与人物检查](../tests/community.test.mjs)，覆盖来源文件校验、重定向、骨长、手掌支撑、动作切换、位移和 GLB 导出。[基础移动检查](../tests/export-motion.test.mjs)解码实际蒙皮、鞋底与帧间插值。可选浏览器测试 `node tests/studio.browser.cjs` 要求另装 Playwright 和 Chromium，也可用环境变量 `CHROME_PATH` 指定本机 Chrome。
- [素体专项测试](../tests/figure.test.mjs)覆盖头身比例、静态造型导出、手脚和膝部接触、重心偏移及时间轴回退。浏览器测试在禁用网络请求的情况下验证三色开关、读数、下载、查重和窄屏布局。
- 本次在 macOS 上用 [Khronos 校验器](https://github.com/KhronosGroup/glTF-Validator)检查弦和澈的 18 个静态模型、6 套原地动作合集。Blender 4.5.18 导入两份素面合集，按每帧的蒙皮轮廓构图。重新打开后对每段抽查四帧的相机边界，另渲染行走、跳跃、俯卧撑。
- 在 Unity 6000.7.1f1 和 [glTFast 6.12.1](https://docs.unity3d.com/Packages/com.unity.cloud.gltfast@6.12/manual/index.html) 中导入上述 24 份 GLB。在 Play 模式通过动画图播放六套合集，关闭额外根位移，为每段选七个时间点，比对位置和部分形态键。没有验证所有帧、任意控制器的自动过渡、外部地形、其他骨架或 Windows 构建。
