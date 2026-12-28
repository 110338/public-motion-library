# 社区动作与人物素材

从[工作台](../studio.html)点「社区 171」，可直接在弦、澈、林、衡、岫身上试播，也能按类别导出。需要作者原骨架时，用下表中的 GLB。查找引擎里的英文名称请看[动作速查表](../docs/actions.md)。

## 原骨架下载

| 来源 | 本库整理的文件 | 轨道数 | 独立适配条目 |
| --- | --- | ---: | ---: |
| [Quaternius · Universal Animation Library Standard](https://quaternius.itch.io/universal-animation-library) | [quaternius.glb](native/quaternius.glb) | 53 | 39 |
| [Quaternius / KinemIQ · Free Game Animations v1.0](https://github.com/Kinemiq/free-game-animations/releases/tag/v1.0) | [kinemiq.glb](native/kinemiq.glb) | 35 | 10 |
| [Kay Lousberg · KayKit Character Animations Free 1.1](https://kaylousberg.itch.io/kaykit-character-animations) | [中型骨架](native/kaykit-medium.glb) | 132 | 118 |
| [Kay Lousberg · KayKit Character Animations Free 1.1](https://kaylousberg.itch.io/kaykit-character-animations) | [大型骨架](native/kaykit-large.glb) | 29 | 4 |

这些文件把同一骨架的动作整理到同一个 GLB，保留原始浮点关键帧和来源人物。按骨骼名称重连轨道，合并重复的校准姿势，不依赖外部贴图文件。原下载包的版本、SHA-256 和许可文件位置在 [sources.json](sources.json)。选用版本使用 [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)。若要保留原工程、FBX 或原始目录，请从作者链接下载对应版本。

## 数量怎样计算

4 个文件共 249 条命名轨道，经分类后在工作台显示 171 段。加上 [26 段内置动作](../README.md#内置动作目录)，共 197 段。人物、细节层和位移选项不重复计数。

| 处理方式 | 条数 | 说明 |
| --- | ---: | --- |
| 适配 | 171 | 在统一骨长与轴向下播放，含 70 段循环 |
| 合并为已有条目的变体 | 57 | 10 个带根位移的版本、25 个同源重定向版本、22 个大型骨架版本。可用原片名检索，仍保留原文件 |
| 只保留原骨架数据 | 21 | 3 个校准姿势、9 个静态姿势、4 个依赖骨骼缩放、5 个依赖分离肢体的特效动作 |

这些决定按来源和动作含义整理，数值查重另行执行。[index.json](index.json) 中的 `native.*.tracks` 保留每条原轨道的文件名、原名和去向，`clips` 记录每段适配动作的编号、类别、采样、位移和骨架。原版动作的手指若有单独关节，会映射到新骨架。49 段来自带手指轨道的骨架，另 122 段由本库补配手型。面部与肌肉是程序生成的辅助层。

## 适配与边界

- 动作按每秒 30 帧整理，包含循环接缝或单次末帧，共 8,825 个时刻。使用四元数插值。工作台与 GLB 可以按更密的时钟重放。均匀采样不会增加原动作的真实细节。
- 原始坐标转换为米、Y 向上、+Z 向前。18 段有独立 X/Z 路径，其中 10 段来自原始根位移，8 段根据髋部首尾位移分离。其余动作保留片段本身的身体移动，不推测缺失的移动速度。
- 16 段地面动作按五个人物的蒙皮表面校正髋部高度。俯卧撑、爬行、席地坐、仰卧起坐、侧卧、跪地和部分倒地动作按需要重算关节角度，保留骨长和原时间节奏。编译时从[实际网格采样](../scripts/community/anchors.mjs)，只在需要不同角度的角色上保存附加曲线。手指、表情或肌肉开关不改变身体轨道。详见[接地估算与限制](../docs/figure.md)。
- 座椅、工具、武器、水面和平台由场景提供。手指替换、不同体型或很大幅度的姿态切换可能需要接触修正。水中与空中动作不锁脚。台阶适配、碰撞、抓握道具及音频口型需要在目标工程中复核。
- 原始包与适配版均有用途。原骨架版用于保留作者手感或重新绑定，工作台版用于选择统一人物和可拆分的细节层。社区动作不会套用内置移动的限幅结果或伪造落脚事件。

## 人物部件

[Quaternius · Universal Base Characters Standard](https://quaternius.itch.io/universal-base-characters) 免费包中的头部、眉眼、头发和双手按 [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) 使用。源包为 `Universal Base Characters[Standard].zip`，许可文件为包内的 `License_Standard.txt`，SHA-256 为 `fdbf1804c90dfc1ea03e992bff7da2dfd1a79318e13270a660180f9308455f40`。

「林」使用头部、眉眼、头发和双手。「弦」「澈」使用双手，打开面部层时分别使用经过适配的女、男面部和眉眼。[素体、分区线与素面头部](../src/performer/figure.js)由本库生成。[导入脚本](../scripts/community/character.py) 只提取上述来源部件，重新计算手指权重，烘焙顶点颜色。[运动服和鞋](../src/performer/standard.js)、[面部与手部适配](../src/performer/standard-head.js)、骨架与修形由本库实现。CC0 标记仅描述来源素材，本库自制部分的许可说明见[仓库首页](../README.md#来源与许可)。

## 重建

使用已提交的文件只需要 Node.js 22 或更新版本。修改动作映射需要 Python 3、NumPy，重建头部和双手还需要 Pillow。下列命令从仓库根目录运行。请使用对应版本的免费包，原动作压缩包可保持原名或按顺序命名为 `quaternius.zip`、`kinemiq.zip`、`kaykit.zip`，人物压缩包命名为 `base.zip`，放到 `tmp/imports/archives/`。导入前会检查下载包的 SHA-256 和许可，脚本不联网。

```sh
python3 -B scripts/community/native.py tmp/imports/archives
python3 -B scripts/community/character.py tmp/imports/archives/base.zip
python3 -B scripts/community/compile.py
node scripts/community/list.mjs
node --test tests/*.test.mjs
node scripts/studio.mjs
```

只调整适配时从第三条开始。选择和命名规则在 [selections.txt](../scripts/community/selections.txt)，[编译器](../scripts/community/compile.py) 会核对路由、角度、重复曲线并调用[接触计算](../scripts/community/support.mjs)。`poses.bin` 使用小端有符号 16 位数，平移每米 4,096 单位，四元数按 XYZW 与 32,767 缩放。静止关节只保存一份。Node 加载器会核对动作流校验和。
