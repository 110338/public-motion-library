# 动作速查表

中文名与工作台一致。动作 ID 可直接在 GLB、Blender 时间轴或代码里查找。横向位移以人物自身为准，左为 +X，前为 +Z。短横线表示没有单独提供水平路径。转身角度见[移动说明](usage.md)。

[使用工作台](../README.md)　·　[社区来源和适配说明](../community/README.md)

## 内置动作

### 全身

| 中文名 | 动作 ID | 单段秒数 | 播放 | 位移 X / Z（米） | 来源 | 原片名 | 使用提示 |
| --- | --- | ---: | --- | --- | --- | --- | --- |
| 呼吸待机 | `idle` | 4.20 | 循环 | — | 内置 | — |  |
| 屈膝下蹲 | `squat` | 2.60 | 单次 | — | 内置 | — |  |
| 俯身致意 | `bow` | 2.20 | 单次 | — | 内置 | — |  |

### 走与跑

| 中文名 | 动作 ID | 单段秒数 | 播放 | 位移 X / Z（米） | 来源 | 原片名 | 使用提示 |
| --- | --- | ---: | --- | --- | --- | --- | --- |
| 自然行走 | `walk` | 1.16 | 循环 | 0.00 / 1.02 | 内置 | — |  |
| 跑步 | `run` | 0.72 | 循环 | 0.00 / 1.90 | 内置 | — |  |

### 跳跃

| 中文名 | 动作 ID | 单段秒数 | 播放 | 位移 X / Z（米） | 来源 | 原片名 | 使用提示 |
| --- | --- | ---: | --- | --- | --- | --- | --- |
| 原地跳 | `jump` | 1.60 | 单次 | — | 内置 | — |  |
| 向前跳 | `jump-forward` | 1.60 | 单次 | 0.00 / 0.84 | 内置 | — |  |

### 转身

| 中文名 | 动作 ID | 单段秒数 | 播放 | 位移 X / Z（米） | 来源 | 原片名 | 使用提示 |
| --- | --- | ---: | --- | --- | --- | --- | --- |
| 左转90° | `turn-left-90` | 1.24 | 单次 | — | 内置 | — |  |
| 右转90° | `turn-right-90` | 1.24 | 单次 | — | 内置 | — |  |
| 左转180° | `turn-left-180` | 2.04 | 单次 | — | 内置 | — |  |
| 右转180° | `turn-right-180` | 2.04 | 单次 | — | 内置 | — |  |

### 神态

| 中文名 | 动作 ID | 单段秒数 | 播放 | 位移 X / Z（米） | 来源 | 原片名 | 使用提示 |
| --- | --- | ---: | --- | --- | --- | --- | --- |
| 点头回应 | `nod` | 1.55 | 单次 | — | 内置 | — |  |
| 摇头婉拒 | `shake` | 1.90 | 单次 | — | 内置 | — |  |
| 侧目回看 | `glance` | 2.40 | 单次 | — | 内置 | — |  |
| 惊讶后仰 | `startle` | 1.95 | 单次 | — | 内置 | — |  |
| 抬眼微笑 | `smile` | 2.65 | 单次 | — | 内置 | — |  |

### 手势

| 中文名 | 动作 ID | 单段秒数 | 播放 | 位移 X / Z（米） | 来源 | 原片名 | 使用提示 |
| --- | --- | ---: | --- | --- | --- | --- | --- |
| 抬手招呼 | `wave` | 2.65 | 单次 | — | 内置 | — |  |
| 伸手指向 | `point` | 2.35 | 单次 | — | 内置 | — |  |
| 举掌示停 | `stop` | 2.15 | 单次 | — | 内置 | — |  |
| 双手递出 | `offer` | 2.70 | 单次 | — | 内置 | — |  |

### 手指

| 中文名 | 动作 ID | 单段秒数 | 播放 | 位移 X / Z（米） | 来源 | 原片名 | 使用提示 |
| --- | --- | ---: | --- | --- | --- | --- | --- |
| 伸手抓握 | `grip` | 2.60 | 单次 | — | 内置 | — |  |
| 握拳松开 | `fist` | 2.45 | 单次 | — | 内置 | — |  |
| 依次展指 | `count` | 3.60 | 单次 | — | 内置 | — |  |

### 组合

| 中文名 | 动作 ID | 单段秒数 | 播放 | 位移 X / Z（米） | 来源 | 原片名 | 使用提示 |
| --- | --- | ---: | --- | --- | --- | --- | --- |
| 边走边招手 | `walk-wave` | 2.32 | 循环 | 0.00 / 2.04 | 内置 | — |  |
| 微笑点头 | `nod-smile` | 2.10 | 单次 | — | 内置 | — |  |
| 转头举掌 | `look-stop` | 2.25 | 单次 | — | 内置 | — |  |

## 社区适配动作

### 日常互动

| 中文名 | 动作 ID | 单段秒数 | 播放 | 位移 X / Z（米） | 来源 | 原片名 | 使用提示 |
| --- | --- | ---: | --- | --- | --- | --- | --- |
| 站着交谈 | `q-idle-talking-loop` | 2.93 | 循环 | — | Quaternius | Idle_Talking_Loop |  |
| 落座 | `q-sitting-enter` | 1.30 | 单次 | — | Quaternius | Sitting_Enter | 需座椅 |
| 坐着休息 | `q-sitting-idle-loop` | 1.67 | 循环 | — | Quaternius | Sitting_Idle_Loop | 需座椅 |
| 坐着交谈 | `q-sitting-talking-loop` | 2.93 | 循环 | — | Quaternius | Sitting_Talking_Loop | 需座椅 |
| 离座起身 | `q-sitting-exit` | 1.03 | 单次 | — | Quaternius | Sitting_Exit | 需座椅 |
| 伸手互动 | `q-interact` | 2.00 | 单次 | — | Quaternius | Interact |  |
| 拿起桌上物件 | `q-pickup-table` | 0.83 | 单次 | — | Quaternius | PickUp_Table | 另配道具 |
| 律动舞步 | `q-dance-loop` | 1.00 | 循环 | — | Quaternius | Dance_Loop |  |
| 挥手致意 | `m-waving` | 2.13 | 单次 | — | KayKit M | Waving |  |
| 举手欢呼 | `m-cheering` | 1.67 | 单次 | — | KayKit M | Cheering |  |
| 展示臂力 | `l-flexing` | 4.30 | 单次 | — | KayKit L | Flexing |  |
| 俯身拾取 | `m-pickup` | 1.30 | 单次 | — | KayKit M | PickUp | 另配道具 |
| 挥臂投掷 | `m-throw` | 1.37 | 单次 | — | KayKit M | Throw | 另配道具 |
| 使用物品 | `m-use-item` | 1.60 | 单次 | — | KayKit M | Use_Item | 另配道具 |
| 向前探手 | `m-interact` | 1.30 | 单次 | — | KayKit M | Interact |  |
| 驾驶 | `q-driving-loop` | 1.67 | 循环 | — | Quaternius | Driving_Loop | 另配道具、需座椅 |

### 休息与训练

| 中文名 | 动作 ID | 单段秒数 | 播放 | 位移 X / Z（米） | 来源 | 原片名 | 使用提示 |
| --- | --- | ---: | --- | --- | --- | --- | --- |
| 向后坐上椅子 | `m-sit-chair-down` | 0.80 | 单次 | — | KayKit M | Sit_Chair_Down | 需座椅 |
| 椅上闲坐 | `m-sit-chair-idle` | 3.60 | 循环 | — | KayKit M | Sit_Chair_Idle | 需座椅 |
| 从椅上下来 | `m-sit-chair-standup` | 0.80 | 单次 | — | KayKit M | Sit_Chair_StandUp | 需座椅 |
| 席地坐下 | `m-sit-floor-down` | 1.00 | 单次 | — | KayKit M | Sit_Floor_Down | 手掌撑地 |
| 席地休息 | `m-sit-floor-idle` | 4.00 | 循环 | — | KayKit M | Sit_Floor_Idle | 手掌撑地 |
| 从地上站起 | `m-sit-floor-standup` | 1.13 | 单次 | — | KayKit M | Sit_Floor_StandUp | 手掌撑地 |
| 躺下 | `m-lie-down` | 3.00 | 单次 | — | KayKit M | Lie_Down | 手掌撑地 |
| 侧卧休息 | `m-lie-idle` | 2.67 | 循环 | — | KayKit M | Lie_Idle |  |
| 躺卧后起身 | `m-lie-standup` | 2.33 | 单次 | — | KayKit M | Lie_StandUp | 手掌撑地 |
| 俯卧撑 | `m-push-ups` | 1.03 | 循环 | — | KayKit M | Push_Ups | 手掌支撑 |
| 仰卧起坐 | `m-sit-ups` | 1.73 | 循环 | — | KayKit M | Sit_Ups |  |
| 倒地爬起 | `k-move-get-up-from-the-ground` | 1.50 | 单次 | — | KinemIQ | Move_get_up_from_the_ground |  |

### 待机与姿态

| 中文名 | 动作 ID | 单段秒数 | 播放 | 位移 X / Z（米） | 来源 | 原片名 | 使用提示 |
| --- | --- | ---: | --- | --- | --- | --- | --- |
| 放松站立 | `q-idle-loop` | 2.50 | 循环 | — | Quaternius | Idle_Loop |  |
| 抱臂等待 | `k-idle-arms-folded-waiting` | 2.50 | 循环 | — | KinemIQ | Idle_arms_folded_waiting |  |
| 低蹲警戒 | `q-crouch-idle-loop` | 2.93 | 循环 | — | Quaternius | Crouch_Idle_Loop |  |
| 举火把待机 | `q-idle-torch-loop` | 1.27 | 循环 | — | Quaternius | Idle_Torch_Loop | 另配道具 |
| 轻摆待机 | `m-idle-a` | 1.07 | 循环 | — | KayKit M | Idle_A |  |
| 环顾待机 | `m-idle-b` | 2.13 | 循环 | — | KayKit M | Idle_B |  |
| 弓步下蹲 | `m-crouching` | 1.07 | 循环 | — | KayKit M | Crouching |  |
| 持物姿势甲 | `m-holding-a` | 1.00 | 循环 | — | KayKit M | Holding_A | 另配道具 |
| 持物姿势乙 | `m-holding-b` | 1.00 | 循环 | — | KayKit M | Holding_B | 另配道具 |
| 持物姿势丙 | `m-holding-c` | 1.00 | 循环 | — | KayKit M | Holding_C | 另配道具 |

### 步行与潜行

| 中文名 | 动作 ID | 单段秒数 | 播放 | 位移 X / Z（米） | 来源 | 原片名 | 使用提示 |
| --- | --- | ---: | --- | --- | --- | --- | --- |
| 放松步行 | `q-walk-loop` | 1.33 | 循环 | 0.00 / 1.30 | Quaternius | Walk_Loop |  |
| 正步行走 | `q-walk-formal-loop` | 1.33 | 循环 | 0.00 / 1.30 | Quaternius | Walk_Formal_Loop |  |
| 搬物行走 | `k-walk-carrying` | 2.00 | 循环 | -0.02 / 1.36 | KinemIQ | Walk_carrying | 另配道具 |
| 蹲身前行 | `q-crouch-fwd-loop` | 2.00 | 循环 | 0.00 / 1.50 | Quaternius | Crouch_Fwd_Loop |  |
| 大步行走 | `m-walking-a` | 1.07 | 循环 | — | KayKit M | Walking_A |  |
| 轻快行走 | `m-walking-b` | 1.07 | 循环 | — | KayKit M | Walking_B |  |
| 慢步行走 | `m-walking-c` | 1.60 | 循环 | — | KayKit M | Walking_C |  |
| 后退行走 | `m-walking-backwards` | 1.07 | 循环 | — | KayKit M | Walking_Backwards |  |
| 蹑手前行 | `m-sneaking` | 2.13 | 循环 | — | KayKit M | Sneaking |  |
| 低姿爬行 | `m-crawling` | 1.07 | 循环 | — | KayKit M | Crawling | 手掌支撑 |

### 跑动与闪避

| 中文名 | 动作 ID | 单段秒数 | 播放 | 位移 X / Z（米） | 来源 | 原片名 | 使用提示 |
| --- | --- | ---: | --- | --- | --- | --- | --- |
| 慢跑前进 | `q-jog-fwd-loop` | 0.93 | 循环 | 0.00 / 5.00 | Quaternius | Jog_Fwd_Loop |  |
| 全速冲刺 | `q-sprint-loop` | 0.67 | 循环 | 0.00 / 5.50 | Quaternius | Sprint_Loop |  |
| 迈步奔跑 | `m-running-a` | 0.80 | 循环 | — | KayKit M | Running_A |  |
| 前倾奔跑 | `m-running-b` | 0.80 | 循环 | — | KayKit M | Running_B |  |
| 向左横跑 | `m-running-strafe-left` | 0.80 | 循环 | — | KayKit M | Running_Strafe_Left |  |
| 向右横跑 | `m-running-strafe-right` | 0.80 | 循环 | — | KayKit M | Running_Strafe_Right |  |
| 持弓奔跑 | `m-running-holdingbow` | 0.80 | 循环 | — | KayKit M | Running_HoldingBow | 另配道具 |
| 持长枪奔跑 | `m-running-holdingrifle` | 0.80 | 循环 | — | KayKit M | Running_HoldingRifle | 另配道具 |
| 向前闪避 | `m-dodge-forward` | 0.40 | 单次 | 0.00 / 0.33 | KayKit M | Dodge_Forward |  |
| 向后闪避 | `m-dodge-backward` | 0.40 | 单次 | 0.00 / -0.82 | KayKit M | Dodge_Backward |  |
| 向左闪避 | `m-dodge-left` | 0.40 | 单次 | 0.69 / 0.00 | KayKit M | Dodge_Left |  |
| 向右闪避 | `m-dodge-right` | 0.40 | 单次 | -0.69 / 0.00 | KayKit M | Dodge_Right |  |
| 前滚翻 | `q-roll` | 1.47 | 单次 | 0.00 / 4.99 | Quaternius | Roll |  |

### 跳跃与攀爬

| 中文名 | 动作 ID | 单段秒数 | 播放 | 位移 X / Z（米） | 来源 | 原片名 | 使用提示 |
| --- | --- | ---: | --- | --- | --- | --- | --- |
| 短跳 | `m-jump-full-short` | 1.17 | 单次 | — | KayKit M | Jump_Full_Short |  |
| 长跳 | `m-jump-full-long` | 2.33 | 单次 | — | KayKit M | Jump_Full_Long |  |
| 屈膝起跳 | `m-jump-start` | 0.60 | 单次 | — | KayKit M | Jump_Start |  |
| 空中收腿 | `m-jump-idle` | 1.07 | 循环 | — | KayKit M | Jump_Idle | 空中片段 |
| 弯膝着地 | `m-jump-land` | 0.67 | 单次 | — | KayKit M | Jump_Land |  |
| 前跃起跳 | `q-jump-start` | 1.33 | 单次 | — | Quaternius | Jump_Start |  |
| 空中保持 | `q-jump-loop` | 2.50 | 循环 | — | Quaternius | Jump_Loop | 空中片段 |
| 落地缓冲 | `q-jump-land` | 1.27 | 单次 | — | Quaternius | Jump_Land |  |
| 攀上平台 | `k-move-climb-up-1-m` | 0.63 | 单次 | 0.01 / 0.70 | KinemIQ | Move_climb_up_1_m | 1 米平台 |

### 游泳

| 中文名 | 动作 ID | 单段秒数 | 播放 | 位移 X / Z（米） | 来源 | 原片名 | 使用提示 |
| --- | --- | ---: | --- | --- | --- | --- | --- |
| 向前游泳 | `q-swim-fwd-loop` | 1.33 | 循环 | 0.00 / 2.90 | Quaternius | Swim_Fwd_Loop | 水中 |
| 原地踩水 | `q-swim-idle-loop` | 3.33 | 循环 | — | Quaternius | Swim_Idle_Loop | 水中 |

### 劳动与工具

| 中文名 | 动作 ID | 单段秒数 | 播放 | 位移 X / Z（米） | 来源 | 原片名 | 使用提示 |
| --- | --- | ---: | --- | --- | --- | --- | --- |
| 推重物 | `q-push-loop` | 2.67 | 循环 | 0.00 / 0.80 | Quaternius | Push_Loop | 另配道具 |
| 跪地修理 | `q-fixing-kneeling` | 5.20 | 单次 | — | Quaternius | Fixing_Kneeling | 另配道具 |
| 挥斧砍伐 | `m-chop` | 4.33 | 单次 | — | KayKit M | Chop | 另配道具 |
| 连续伐木 | `m-chopping` | 1.33 | 循环 | — | KayKit M | Chopping | 另配道具 |
| 铲土 | `m-dig` | 4.67 | 单次 | — | KayKit M | Dig | 另配道具 |
| 连续挖土 | `m-digging` | 1.40 | 循环 | — | KayKit M | Digging | 另配道具 |
| 挥锤敲打 | `m-hammer` | 4.33 | 单次 | — | KayKit M | Hammer | 另配道具 |
| 连续锤打 | `m-hammering` | 2.67 | 循环 | — | KayKit M | Hammering | 另配道具 |
| 举镐开采 | `m-pickaxe` | 6.03 | 单次 | — | KayKit M | Pickaxe | 另配道具 |
| 连续采掘 | `m-pickaxing` | 3.73 | 循环 | — | KayKit M | Pickaxing | 另配道具 |
| 拉锯 | `m-saw` | 2.40 | 单次 | — | KayKit M | Saw | 另配道具 |
| 连续锯切 | `m-sawing` | 0.67 | 循环 | — | KayKit M | Sawing | 另配道具 |
| 俯身开锁 | `m-lockpick` | 3.00 | 单次 | — | KayKit M | Lockpick | 另配道具 |
| 持续开锁 | `m-lockpicking` | 2.33 | 循环 | — | KayKit M | Lockpicking | 另配道具 |
| 手工作业甲 | `m-work-a` | 2.53 | 单次 | — | KayKit M | Work_A | 另配道具 |
| 手工作业乙 | `m-work-b` | 3.10 | 单次 | — | KayKit M | Work_B | 另配道具 |
| 手工作业丙 | `m-work-c` | 3.67 | 单次 | — | KayKit M | Work_C | 另配道具 |
| 连续作业甲 | `m-working-a` | 1.50 | 循环 | — | KayKit M | Working_A | 另配道具 |
| 连续作业乙 | `m-working-b` | 2.53 | 循环 | — | KayKit M | Working_B | 另配道具 |
| 连续作业丙 | `m-working-c` | 2.00 | 循环 | — | KayKit M | Working_C | 另配道具 |

### 钓鱼

| 中文名 | 动作 ID | 单段秒数 | 播放 | 位移 X / Z（米） | 来源 | 原片名 | 使用提示 |
| --- | --- | ---: | --- | --- | --- | --- | --- |
| 抛竿 | `m-fishing-cast` | 1.93 | 单次 | — | KayKit M | Fishing_Cast | 另配道具 |
| 持竿等待 | `m-fishing-idle` | 2.33 | 循环 | — | KayKit M | Fishing_Idle | 另配道具 |
| 鱼儿咬钩 | `m-fishing-bite` | 2.23 | 单次 | — | KayKit M | Fishing_Bite | 另配道具 |
| 提竿 | `m-fishing-tug` | 1.90 | 单次 | — | KayKit M | Fishing_Tug | 另配道具 |
| 持竿拉扯 | `m-fishing-struggling` | 3.43 | 单次 | — | KayKit M | Fishing_Struggling | 另配道具 |
| 摇轮收线 | `m-fishing-reeling` | 1.60 | 循环 | — | KayKit M | Fishing_Reeling | 另配道具 |
| 收竿起鱼 | `m-fishing-catch` | 3.23 | 单次 | — | KayKit M | Fishing_Catch | 另配道具 |

### 受击与倒地

| 中文名 | 动作 ID | 单段秒数 | 播放 | 位移 X / Z（米） | 来源 | 原片名 | 使用提示 |
| --- | --- | ---: | --- | --- | --- | --- | --- |
| 头部受击 | `q-hit-head` | 0.43 | 单次 | — | Quaternius | Hit_Head |  |
| 胸部受击 | `q-hit-chest` | 0.33 | 单次 | — | Quaternius | Hit_Chest |  |
| 受击后退 | `k-hit-knockback` | 0.83 | 单次 | -0.26 / -1.26 | KinemIQ | Hit_knockback |  |
| 受击反应甲 | `m-hit-a` | 0.67 | 单次 | — | KayKit M | Hit_A |  |
| 受击反应乙 | `m-hit-b` | 0.87 | 单次 | — | KayKit M | Hit_B |  |
| 仰面倒地 | `q-death01` | 2.40 | 单次 | 0.00 / -0.65 | Quaternius | Death01 |  |
| 倒地甲 | `m-death-a` | 0.80 | 单次 | — | KayKit M | Death_A |  |
| 倒地乙 | `m-death-b` | 2.63 | 单次 | — | KayKit M | Death_B |  |

### 徒手

| 中文名 | 动作 ID | 单段秒数 | 播放 | 位移 X / Z（米） | 来源 | 原片名 | 使用提示 |
| --- | --- | ---: | --- | --- | --- | --- | --- |
| 前手刺拳 | `q-punch-jab` | 0.87 | 单次 | — | Quaternius | Punch_Jab |  |
| 后手直拳 | `q-punch-cross` | 1.00 | 单次 | — | Quaternius | Punch_Cross |  |
| 右勾拳 | `k-punch-hook-right-2` | 0.43 | 单次 | — | KinemIQ | Punch_hook_right_2 |  |
| 徒手戒备 | `m-melee-unarmed-idle` | 1.07 | 循环 | — | KayKit M | Melee_Unarmed_Idle |  |
| 抬腿踢击 | `m-melee-unarmed-attack-kick` | 0.93 | 单次 | — | KayKit M | Melee_Unarmed_Attack_Kick |  |
| 出拳直击 | `m-melee-unarmed-attack-punch-a` | 1.17 | 单次 | — | KayKit M | Melee_Unarmed_Attack_Punch_A |  |
| 双手重砸 | `l-melee-unarmed-smash` | 3.47 | 单次 | — | KayKit L | Melee_Unarmed_Smash |  |

### 近战与格挡

| 中文名 | 动作 ID | 单段秒数 | 播放 | 位移 X / Z（米） | 来源 | 原片名 | 使用提示 |
| --- | --- | ---: | --- | --- | --- | --- | --- |
| 持剑待机 | `q-sword-idle` | 1.67 | 循环 | — | Quaternius | Sword_Idle | 另配道具 |
| 向前挥剑 | `q-sword-attack` | 1.53 | 单次 | 0.00 / 1.50 | Quaternius | Sword_Attack | 另配道具 |
| 举剑格挡 | `k-block-with-the-sword` | 1.20 | 单次 | — | KinemIQ | Block_with_the_sword | 另配道具 |
| 单手下劈 | `m-melee-1h-attack-chop` | 1.07 | 单次 | — | KayKit M | Melee_1H_Attack_Chop | 另配道具 |
| 跃起下劈 | `m-melee-1h-attack-jump-chop` | 1.33 | 单次 | — | KayKit M | Melee_1H_Attack_Jump_Chop | 另配道具 |
| 单手斜斩 | `m-melee-1h-attack-slice-diagonal` | 1.00 | 单次 | — | KayKit M | Melee_1H_Attack_Slice_Diagonal | 另配道具 |
| 单手横斩 | `m-melee-1h-attack-slice-horizontal` | 1.37 | 单次 | — | KayKit M | Melee_1H_Attack_Slice_Horizontal | 另配道具 |
| 单手突刺 | `m-melee-1h-attack-stab` | 1.60 | 单次 | — | KayKit M | Melee_1H_Attack_Stab | 另配道具 |
| 双手持械 | `m-melee-2h-idle` | 1.07 | 循环 | — | KayKit M | Melee_2H_Idle | 另配道具 |
| 双手下劈 | `m-melee-2h-attack-chop` | 1.63 | 单次 | — | KayKit M | Melee_2H_Attack_Chop | 另配道具 |
| 双手横斩 | `m-melee-2h-attack-slice` | 1.10 | 单次 | — | KayKit M | Melee_2H_Attack_Slice | 另配道具 |
| 回旋斩 | `m-melee-2h-attack-spin` | 2.40 | 单次 | — | KayKit M | Melee_2H_Attack_Spin | 另配道具 |
| 持续旋斩 | `m-melee-2h-attack-spinning` | 0.67 | 循环 | — | KayKit M | Melee_2H_Attack_Spinning | 另配道具 |
| 双手突刺 | `m-melee-2h-attack-stab` | 1.60 | 单次 | — | KayKit M | Melee_2H_Attack_Stab | 另配道具 |
| 蓄力重击 | `l-melee-2h-slam` | 2.83 | 单次 | — | KayKit L | Melee_2H_Slam | 另配道具 |
| 举盾防御 | `m-melee-block` | 1.07 | 单次 | — | KayKit M | Melee_Block | 另配道具 |
| 持盾戒备 | `m-melee-blocking` | 1.07 | 循环 | — | KayKit M | Melee_Blocking | 另配道具 |
| 盾击 | `m-melee-block-attack` | 1.07 | 单次 | — | KayKit M | Melee_Block_Attack | 另配道具 |
| 格挡受力 | `m-melee-block-hit` | 1.07 | 单次 | — | KayKit M | Melee_Block_Hit | 另配道具 |
| 双持劈砍 | `m-melee-dualwield-attack-chop` | 1.27 | 单次 | — | KayKit M | Melee_Dualwield_Attack_Chop | 另配道具 |
| 双持挥斩 | `m-melee-dualwield-attack-slice` | 1.17 | 单次 | — | KayKit M | Melee_Dualwield_Attack_Slice | 另配道具 |
| 双持突刺 | `m-melee-dualwield-attack-stab` | 1.60 | 单次 | — | KayKit M | Melee_Dualwield_Attack_Stab | 另配道具 |
| 双持连斩 | `l-melee-dualwield-slashcombo` | 1.60 | 单次 | — | KayKit L | Melee_Dualwield_SlashCombo | 另配道具 |

### 远程

| 中文名 | 动作 ID | 单段秒数 | 播放 | 位移 X / Z（米） | 来源 | 原片名 | 使用提示 |
| --- | --- | ---: | --- | --- | --- | --- | --- |
| 短枪待机 | `q-pistol-idle-loop` | 1.67 | 循环 | — | Quaternius | Pistol_Idle_Loop | 另配道具 |
| 短枪换弹 | `q-pistol-reload` | 1.67 | 单次 | — | Quaternius | Pistol_Reload | 另配道具 |
| 短枪射击 | `q-pistol-shoot` | 0.63 | 单次 | — | Quaternius | Pistol_Shoot | 另配道具 |
| 单手举枪 | `m-ranged-1h-aiming` | 1.07 | 单次 | — | KayKit M | Ranged_1H_Aiming | 另配道具 |
| 单手换弹 | `m-ranged-1h-reload` | 1.17 | 单次 | — | KayKit M | Ranged_1H_Reload | 另配道具 |
| 单手射击 | `m-ranged-1h-shoot` | 1.07 | 单次 | — | KayKit M | Ranged_1H_Shoot | 另配道具 |
| 单手连射 | `m-ranged-1h-shooting` | 1.60 | 循环 | — | KayKit M | Ranged_1H_Shooting | 另配道具 |
| 双手举枪 | `m-ranged-2h-aiming` | 1.60 | 单次 | — | KayKit M | Ranged_2H_Aiming | 另配道具 |
| 双手换弹 | `m-ranged-2h-reload` | 1.60 | 单次 | — | KayKit M | Ranged_2H_Reload | 另配道具 |
| 双手射击 | `m-ranged-2h-shoot` | 1.07 | 单次 | — | KayKit M | Ranged_2H_Shoot | 另配道具 |
| 双手连射 | `m-ranged-2h-shooting` | 1.07 | 循环 | — | KayKit M | Ranged_2H_Shooting | 另配道具 |

### 弓箭

| 中文名 | 动作 ID | 单段秒数 | 播放 | 位移 X / Z（米） | 来源 | 原片名 | 使用提示 |
| --- | --- | ---: | --- | --- | --- | --- | --- |
| 持弓待机 | `m-ranged-bow-idle` | 1.57 | 循环 | — | KayKit M | Ranged_Bow_Idle | 另配道具 |
| 张弓瞄准 | `m-ranged-bow-aiming-idle` | 1.83 | 循环 | — | KayKit M | Ranged_Bow_Aiming_Idle | 另配道具 |
| 平举拉弓 | `m-ranged-bow-draw` | 1.33 | 单次 | — | KayKit M | Ranged_Bow_Draw | 另配道具 |
| 平射放箭 | `m-ranged-bow-release` | 1.33 | 单次 | — | KayKit M | Ranged_Bow_Release | 另配道具 |
| 仰角拉弓 | `m-ranged-bow-draw-up` | 1.33 | 单次 | — | KayKit M | Ranged_Bow_Draw_Up | 另配道具 |
| 仰射放箭 | `m-ranged-bow-release-up` | 1.37 | 单次 | — | KayKit M | Ranged_Bow_Release_Up | 另配道具 |

### 施法

| 中文名 | 动作 ID | 单段秒数 | 播放 | 位移 X / Z（米） | 来源 | 原片名 | 使用提示 |
| --- | --- | ---: | --- | --- | --- | --- | --- |
| 施法准备 | `q-spell-simple-enter` | 0.53 | 单次 | — | Quaternius | Spell_Simple_Enter |  |
| 蓄力待发 | `q-spell-simple-idle-loop` | 2.10 | 循环 | — | Quaternius | Spell_Simple_Idle_Loop |  |
| 施法释放 | `q-spell-simple-shoot` | 0.50 | 单次 | — | Quaternius | Spell_Simple_Shoot |  |
| 施法收势 | `q-spell-simple-exit` | 0.43 | 单次 | — | Quaternius | Spell_Simple_Exit |  |
| 抬手唤起 | `m-ranged-magic-raise` | 2.10 | 单次 | — | KayKit M | Ranged_Magic_Raise |  |
| 挥手释放 | `m-ranged-magic-shoot` | 0.93 | 单次 | — | KayKit M | Ranged_Magic_Shoot |  |
| 持续施法 | `m-ranged-magic-spellcasting` | 0.67 | 循环 | — | KayKit M | Ranged_Magic_Spellcasting |  |
| 长吟施法 | `m-ranged-magic-spellcasting-long` | 2.53 | 单次 | — | KayKit M | Ranged_Magic_Spellcasting_Long |  |
| 举臂召唤 | `m-ranged-magic-summon` | 4.30 | 单次 | — | KayKit M | Ranged_Magic_Summon |  |

### 特殊角色

| 中文名 | 动作 ID | 单段秒数 | 播放 | 位移 X / Z（米） | 来源 | 原片名 | 使用提示 |
| --- | --- | ---: | --- | --- | --- | --- | --- |
| 僵直待机 | `k-idle-zombie` | 1.33 | 循环 | — | KinemIQ | Idle_zombie |  |
| 蹒跚前行 | `k-walk-zombie-forwards` | 1.27 | 循环 | 0.03 / 1.46 | KinemIQ | Walk_zombie_forwards |  |
| 探身抓挠 | `k-strike-zombie-scratch` | 1.80 | 单次 | — | KinemIQ | Strike_zombie_scratch |  |
| 骷髅待机 | `m-skeletons-idle` | 4.27 | 循环 | — | KayKit M | Skeletons_Idle |  |
| 骷髅步态 | `m-skeletons-walking` | 1.60 | 循环 | — | KayKit M | Skeletons_Walking |  |
| 站立苏醒 | `m-skeletons-awaken-standing` | 1.00 | 单次 | — | KayKit M | Skeletons_Awaken_Standing |  |
| 挑衅 | `m-skeletons-taunt` | 1.03 | 单次 | — | KayKit M | Skeletons_Taunt |  |
| 持续挑衅 | `m-skeletons-taunt-longer` | 3.00 | 单次 | — | KayKit M | Skeletons_Taunt_Longer |  |
