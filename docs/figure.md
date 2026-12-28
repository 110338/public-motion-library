# 素体、重心与支撑

[打开离线工作台](../studio.html?raw=true)　·　[观看演示](preview.mp4)　·　[导出与接入](usage.md)

本地打开时，在 `studio.html` 的地址末尾加 `#support`，可直接播放带三色辅助的自然行走。普通打开默认保留干净的造型画面。

「弦」和「澈」共用一套关节命名和动作。选择「比例」，用正面、侧面、背面观察体块。切到「造型」可看重心偏向一侧时，骨盆和胸廓怎样反向倾斜。需要判断肩线、腰线和轮廓时，可切到「蓝色线稿」。这些视图不增加动作条数。

![素面女体、男体的正侧背视图](figures.jpg)

## 选合适的层

| 选择 | 身体 | 可动手指 | 修形 | 适合的任务 |
| --- | ---: | ---: | ---: | --- |
| 只用基础 `basic` | 23 骨 | 无 | 0 | 核对躯干、四肢与落脚 |
| 素面 `mask` | 23 骨 | 30 骨 | 5 | 分析动作和手势，保留脸部朝向线 |
| 全部开启 `full` | 23 骨 | 30 骨 | 16 | 带五官、神态和手指的完整表演 |

素面是工作台里两款素体的默认设置。也可以分别开关肌肉、面部和手指。基础层保留相同的身体网格精度，节省的是骨骼和修形通道。比例尺按直立模型从足底到头顶的距离除以头顶至下颌的高度计算。素面下弦约 7.95 头身，澈约 7.96 头身。换成带五官的头型后按当前网格重新测量。

## 怎样看支撑转移

1. 选 **自然行走**，打开 **支撑区**。暂停后用左右方向键走一帧。先看脚跟的小块接触，再看整脚掌，最后看前掌离地。双脚之间的空地不会整片涂绿。
2. 打开 **重心线**。红点是估算重心，红圈是垂直投影，淡红短线显示最近约 0.64 秒的运动。白点是双踝在地面的中点。两者的水平距离用厘米显示，桌面端把指针停在读数上可以看 X、Z 偏移。
3. 选 **跑步** 或 **向前跳**。腾空时没有绿色接地区，红圈仍跟随身体。动态动作里重心投影可以落在支撑区外。
4. 在 **社区 171** 中搜索 **俯卧撑** 或 **低姿爬行**。俯视图的方向跟随观察角度，手掌和前掌、手掌和膝盖可以同时出现。打开蓝色关节点与骨骼线，检查手肘和膝盖的方向。

![俯卧撑的双手和前掌接地，俯视图对照重心与双踝中点](ground.jpg)

## 计算依据与边界

- [重心计算](../src/performer/balance.js)参考 [P. de Leva 的分段参数研究](https://pubmed.ncbi.nlm.nih.gov/8872282/)和[参数对照表](https://kdm.p.lodz.pl/sites/k13/files/manual/articles/2017/3/21_3_4.pdf#page=4)。按头部、上中下躯干和左右两侧的上臂、前臂、手、大腿、小腿、脚共 16 段计算。每段用端点间的相对位置估算分段重心，再按质量占比加权，最后除以权重总和。
- 头顶、颈部、胸骨、脐部、髋中心、掌骨与足底等标志用相邻关节或随关节旋转的偏移近似。弦和澈分别使用论文中的女性和男性参考组，旧人物使用两组平均参数。结果不包含衣物、持物或外载荷，不代替个体测量。
- [支撑检测](../src/performer/contact.js)直接读取当前帧蒙皮和修形后的顶点。先检查各部位到水平地面 `Y = 0` 的最短距离。内置动作使用 0.1 毫米容差，社区动作按类型使用 2、4 或 6 毫米。达到条件后，只取最低点向上 1 厘米内的局部表面，投影到地面并求凸包。颜色、光晕和小点大小均为可读性服务。
- 手掌接触、脚跟滚动或侧卧时，有些部位可能只轻触地面。绿色表示可能支撑身体的几何接触，无法给出压力分布、左右脚承重比例、肌力或地面反力。俯视图按动作范围缩放，不能用图上像素量距离。
- 水中和单独的空中片段关闭地面估算。座椅、武器、墙面、外部地形和其他道具没有碰撞模型。社区翻滚、倒地爬起的个别帧会因手型或头型改变而短暂没有满足阈值的顶点。手指、神态、肌肉开关保持身体采样一致。
- 绿色、红色和蓝色辅助均在预览层绘制。导出的 GLB 和动作 JSON 只保留选择的模型或动作数据。素面头部的朝向线和体块分界属于模型外观。

## 在自己的项目中读取

下例无需浏览器、网络或图形设备。重复采样时复用模型和缓冲区。

```js
import { createRig } from './src/performer/rig.js';
import { buildModel } from './src/performer/model.js';
import { sampleMotion } from './src/library/compose.js';
import { estimateBalance } from './src/performer/balance.js';
import { supportPatches } from './src/performer/contact.js';
import { deform } from './viewer/stage.js';

const rig = createRig('xian', { hands: true, muscles: true });
const mesh = buildModel(rig);
const vertices = new Float32Array(mesh.vertices.length);
const normals = new Float32Array(vertices.length);
const pose = sampleMotion(rig, 'walk', 0.29);
const { center, projection, offset } = estimateBalance(rig, pose);
deform(rig, mesh, pose, vertices, normals);
const patches = supportPatches(rig, mesh, vertices, pose);
console.log(center, projection, offset, patches.map(p => p.id));
```

坐标单位为米，Y 向上，默认面朝 +Z。`offset` 是地面投影相对双踝中点的 X、Z 差值。每个接触块有部位编号 `id`、类别 `region` 和位于地面的轮廓点 `points`。要使用社区片段，先按[社区动作与事件](usage.md#社区动作与事件)加载目录，并把 `['community', ...clip.tags]` 作为 `supportPatches` 的第五个参数传入。
