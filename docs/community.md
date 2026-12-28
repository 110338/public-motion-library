# 社区里的公开人物动作库

本库已按原骨架收录三个来源的免费版本，并适配了 171 段。详见[导入清单与原始文件](../community/README.md)。

如果只想找能直接套进人物的动作，先看 Quaternius 和 KayKit。想把一次跳跃接到游戏事件里，可以对照 KinemIQ 的分段方式。下面列出作者的发布页与仓库，方便核对来源、格式和使用条件。

| 项目 | 能拿到什么 | 对本库的启发 |
| --- | --- | --- |
| [Quaternius · Universal Animation Library](https://quaternius.itch.io/universal-animation-library) | 系列介绍列出 120 多段动作，含八方向移动、慢跑、冲刺等，提供开启和关闭根运动的版本。免费包和完整包的内容以[作者页面](https://quaternius.com/packs/universalanimationlibrary.html)为准 | 把水平位移的归属交给使用者选择。游戏控制方向时导出原地版，视频中需要直接前进时选带位移版 |
| [KayKit · Character Animations](https://kaylousberg.itch.io/kaykit-character-animations) | 发布页列出 161 段人形动画，按用途和中型、大型两种骨架分组，提供 FBX 和 glTF。作者标注 CC0，大型骨架覆盖的动作较少 | 分类与身材单独选择。这里用同一段动作驱动两种比例，再按需启用面部、肌肉修形与手指 |
| [KinemIQ · Free Game Animations](https://github.com/Kinemiq/free-game-animations) | 35 段 CC0 动画，提供 FBX 和 GLB，跳跃拆成起跳、空中和落地。作者说明动作源自 Quaternius，并做了重定向和整理 | 同一个来源的不同导出需要保留出处。本库把一次跳跃放在同一条时间线上，用阶段标记支持游戏调用和视频定位 |
| [Ubisoft La Forge · LaFAN1](https://github.com/ubisoft/ubisoft-laforge-animation-dataset) | 5 人、77 条 BVH 序列，提供动作过渡研究和评测材料，标注 CC BY-NC-ND 4.0 | 可参考如何评估不同长度的过渡。未将其数据并入本库或作为投稿样本 |

## 怎样取舍

- 做游戏原型时，如果已有适配的骨架，直接选成套动作通常更快。换到另一副骨架，先用左右脚接触、抬臂和转身测试关节轴向与比例。
- 本库侧重让同一段表演按需拆层。跑步既可单独用 23 根身体骨骼，也能保留手指与神态。补层后仍能取回原身体数据，查重按实际采样判断。
- 需要跳到不同高度的平台时，游戏应决定落地时机。本库内置跳跃是平地、固定时长的完整片段。五个标记可定位阶段，不能直接延长空中停留时间。
- 社区目录已有后退行走、横跑和分段跳跃。部分原片只有原地动作，需要调用方同步移动角色。内置动作的足部事件不直接套用到外部动作。

实际导入只使用核对过来源与许可的免费包。投稿请按[来源与授权说明](../CONTRIBUTING.md)逐项核实，避免把同一来源的不同封装重复登记。
