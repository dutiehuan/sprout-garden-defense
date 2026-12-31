# 萌芽保卫战 3.8.0（30800）逐株可见性排查

冒险模式按永久 ID 核完 58 株。普攻有 36 株修复贴身命中反馈，14 株按设计无弹道并补了可见特效，另 8 株原有效果正常。58 个专属技能均通过 8 种组合，共 464 组。多人席位另测，不计入本表。

## 月霜菇为什么看不到子弹

ID 12 的普攻即时命中本行及相邻行、前方四格内的目标。3.5.5 只在敌人身上画 0.53 秒的浅色霜圈，植物到目标之间没有轨迹。3.8.0 在施放点画月牙，首帧显示三行范围，霜环持续 0.86 秒，冰晶沿霜环推进，每名被命中的敌人同时显示 0.72 秒冰花。边行只画有效行，减少动态时保留静态提示。无目标不触发。伤害仍即时结算，每 2 秒 28 点，减速至少 2.6 秒，飞行子弹数保持为零。专属「月蚀」另有三行散射弹道。

同一竖屏第 1 关第 10 帧，施法者和敌人之间三行的显著变化面积（CSS 像素²），两端旧版均为 0 / 0 / 0，新版 Edge 为 506.75 / 511.5 / 515.25，桌面 WebKit 为 506.25 / 513.75 / 516.5。参看 [3.5.5](../.build/integration380/visibility-chromium/previous-390-1-2-2-10.png) 和 [3.8.0](../.build/integration380/visibility-chromium/current-390-1-2-2-10.png)。

## 如何读表

- [逐株看图](../.build/integration380/plants/index.html)可切换引擎和植物。E、W 分别打开 Edge 和桌面 WebKit 的四格图。依次是普攻动作、命中或生效、专属施放、专属生效。图像来自包内网页的测试副本，不能替代手机实机观感和人工签核。
- 远程普攻原有弹道正常。贴身碰撞可能在首次绘制前就移除子弹，沿用 3.6.0 为所有远程命中增加的 420 ms 星闪。反馈时长按主标记的设定寿命统计。散射另验分行后的三枚弹体。产光按收集、治疗按伤员恢复、防御及反击按受咬核验。附加效果按战斗规则列出，表中像素门槛针对主动作与反馈，未为每种附加状态单独测色。
- 专属技能原先在同屏已绘制三次施法后会跳过后续自动技能。现保留弹芯或范围提示，只省略额外拖尾、装饰星。未分配大光环的施法保留 420 ms 施法圈，攻击技能另在命中行留星标。常规命中按行合并。末列为 8 组中最少可见帧数。
- 另将每株放在第四个自动施法位，前三株只对自身施法。分别对照弹芯或范围、结算当帧和 200 ms 后的施法圈及命中星标。两端各测常规与减少动态，共 232 组。另有五排同时自动施法的共用路径测试。可查 [Edge 同屏记录](../.build/integration380/crowded-chromium/crowded.json)和[桌面 WebKit 同屏记录](../.build/integration380/crowded-webkit/crowded.json)。

| ID、植物、图 | 普攻弹道或作用范围 | 普攻命中或生效 | 普攻结论 | 专属技能及施放效果 | 专属命中或生效 | 专属结论、最少帧 |
|---|---|---|---|---|---|---|
| 0 向日葵 [E](../.build/integration380/visibility-chromium/plant-0.png) [W](../.build/integration380/visibility-webkit/plant-0.png) | 产出 1 颗阳光 | 拾取飞入计数区 · 430 ms | 正常 | 朝阳礼 · 自身脚下光环和升星 | 金星环，产光 | 已修复同屏漏绘 · 14 帧 |
| 1 豌豆弓手 [E](../.build/integration380/visibility-chromium/plant-1.png) [W](../.build/integration380/visibility-webkit/plant-1.png) | 豌豆直射 | 星闪 · 420 ms | 已修复 | 连珠破 · 同排最靠近家园的敌人三连弹 | 星芒环、命中星闪，伤害 | 已修复同屏漏绘 · 19 帧 |
| 2 寒冰弓手 [E](../.build/integration380/visibility-chromium/plant-2.png) [W](../.build/integration380/visibility-webkit/plant-2.png) | 冰豆直射 | 星闪、减速 · 420 ms | 已修复 | 冰封箭 · 同排双向穿透 | 冰晶环、命中星闪，伤害、冻结 | 已修复同屏漏绘 · 15 帧 |
| 3 坚果盾卫 [E](../.build/integration380/visibility-chromium/plant-3.png) [W](../.build/integration380/visibility-webkit/plant-3.png) | 同排挡敌 | 受咬亮盾 · 500 ms | 设计无弹道，已补特效 | 硬壳术 · 自身脚下光环和升星 | 护盾环，治疗、免伤 | 已修复同屏漏绘 · 14 帧 |
| 4 樱桃炸弹 [E](../.build/integration380/visibility-chromium/plant-4.png) [W](../.build/integration380/visibility-webkit/plant-4.png) | 原地引爆周围九格 | 火团扩散、中心星爆 · 530 ms | 正常 | 绯红焰 · 九格范围圈和引爆弹 | 烈焰环、命中星闪，伤害、灼烧 | 已修复同屏漏绘 · 20 帧 |
| 5 星芒兰 [E](../.build/integration380/visibility-chromium/plant-5.png) [W](../.build/integration380/visibility-webkit/plant-5.png) | 星芒穿透，最多 3 体 | 星闪 · 420 ms | 已修复 | 星轨 · 同排双向穿透 | 星芒环、命中星闪，伤害 | 已修复同屏漏绘 · 15 帧 |
| 6 铃露草 [E](../.build/integration380/visibility-chromium/plant-6.png) [W](../.build/integration380/visibility-webkit/plant-6.png) | 九格治疗，施法十字和光圈 | 伤员绿环、十字、回血 · 720 ms | 设计无弹道，已补特效 | 甘露泉 · 全场植物脚下光环和升星 | 十字环，治疗 | 已修复同屏漏绘 · 14 帧 |
| 7 火绒椒 [E](../.build/integration380/visibility-chromium/plant-7.png) [W](../.build/integration380/visibility-webkit/plant-7.png) | 火球直射 | 星闪、火焰溅射 · 420 ms | 已修复 | 火龙卷 · 同排双向穿透 | 烈焰环、命中星闪，伤害、灼烧 | 已修复同屏漏绘 · 15 帧 |
| 8 刺栗卫 [E](../.build/integration380/visibility-chromium/plant-8.png) [W](../.build/integration380/visibility-webkit/plant-8.png) | 受咬反击 28 | 近身刺尖、敌侧星闪 · 500 ms | 设计无弹道，已补特效 | 刺雨 · 九格扩张范围圈 | 星芒环、命中星闪，伤害、击退 | 已修复同屏漏绘 · 13 帧 |
| 9 双穗麦 [E](../.build/integration380/visibility-chromium/plant-9.png) [W](../.build/integration380/visibility-webkit/plant-9.png) | 产出 2 颗阳光 | 拾取飞入计数区 · 430 ms | 正常 | 麦浪 · 自身脚下光环和升星 | 金星环，产光、减冷却 | 已修复同屏漏绘 · 14 帧 |
| 10 风铃蕨 [E](../.build/integration380/visibility-chromium/plant-10.png) [W](../.build/integration380/visibility-webkit/plant-10.png) | 三行风刃分射 | 星闪 · 420 ms | 已修复 | 长风 · 三行双向散射 | 星芒环、命中星闪，击退、伤害 | 已修复同屏漏绘 · 17 帧 |
| 11 雷光莲 [E](../.build/integration380/visibility-chromium/plant-11.png) [W](../.build/integration380/visibility-webkit/plant-11.png) | 雷球直射 | 星闪、有邻敌时跳电 · 420 ms | 已修复 | 雷网 · 全场敌格落星和落点圈 | 冰晶环、命中星闪，伤害、冻结 | 已修复同屏漏绘 · 19 帧 |
| 12 月霜菇 [E](../.build/integration380/visibility-chromium/plant-12.png) [W](../.build/integration380/visibility-webkit/plant-12.png) | 三行四格霜环、冰晶推进 | 逐敌冰花、减速 · 720 ms | 设计无弹道，已补特效 | 月蚀 · 三行双向散射 | 冰晶环、命中星闪，减速、伤害 | 已修复同屏漏绘 · 17 帧 |
| 13 蜜柚炮 [E](../.build/integration380/visibility-chromium/plant-13.png) [W](../.build/integration380/visibility-webkit/plant-13.png) | 抛射、预判落点圈 | 星闪、同排溅射圈 · 420 ms | 已修复 | 橘光弹 · 同排最靠近家园的敌人抛射和落点圈 | 星芒环、命中星闪，伤害、击退 | 已修复同屏漏绘 · 20 帧 |
| 14 青竹镖 [E](../.build/integration380/visibility-chromium/plant-14.png) [W](../.build/integration380/visibility-webkit/plant-14.png) | 尖镖穿透，最多 2 体 | 星闪 · 420 ms | 已修复 | 竹影阵 · 同排双向穿透 | 闪电环、命中星闪，伤害、易伤 | 已修复同屏漏绘 · 15 帧 |
| 15 雪绒花 [E](../.build/integration380/visibility-chromium/plant-15.png) [W](../.build/integration380/visibility-webkit/plant-15.png) | 同排直射 | 星闪、减速 · 420 ms | 已修复 | 雪幕 · 全场敌格落星和落点圈 | 冰晶环、命中星闪，减速、伤害 | 已修复同屏漏绘 · 19 帧 |
| 16 南瓜堡 [E](../.build/integration380/visibility-chromium/plant-16.png) [W](../.build/integration380/visibility-webkit/plant-16.png) | 同排挡敌，每口减伤 14 | 受咬亮盾 · 500 ms | 设计无弹道，已补特效 | 橙壁 · 九格脚下光环和升星 | 护盾环，免伤 | 已修复同屏漏绘 · 14 帧 |
| 17 薄荷芽 [E](../.build/integration380/visibility-chromium/plant-17.png) [W](../.build/integration380/visibility-webkit/plant-17.png) | 九格治疗，施法十字和光圈 | 伤员绿环、十字、回血 · 720 ms | 设计无弹道，已补特效 | 清心 · 九格脚下光环和升星 | 十字环，治疗、减冷却 | 已修复同屏漏绘 · 14 帧 |
| 18 蓝莓星 [E](../.build/integration380/visibility-chromium/plant-18.png) [W](../.build/integration380/visibility-webkit/plant-18.png) | 尖镖穿透，最多 2 体 | 星闪 · 420 ms | 已修复 | 蓝星坠 · 全场最高血量敌人追踪弹 | 星芒环、命中星闪，伤害 | 已修复同屏漏绘 · 18 帧 |
| 19 金盏菊 [E](../.build/integration380/visibility-chromium/plant-19.png) [W](../.build/integration380/visibility-webkit/plant-19.png) | 产出 1 颗阳光 | 拾取飞入计数区 · 430 ms | 正常 | 金露 · 同排脚下光环和升星 | 十字环，产光、治疗 | 已修复同屏漏绘 · 14 帧 |
| 20 龙鳞果 [E](../.build/integration380/visibility-chromium/plant-20.png) [W](../.build/integration380/visibility-webkit/plant-20.png) | 同排直射 | 星闪、灼烧 · 420 ms | 已修复 | 龙息 · 同排最靠近家园的敌人直射 | 烈焰环、命中星闪，伤害、灼烧 | 已修复同屏漏绘 · 12 帧 |
| 21 白玉葱 [E](../.build/integration380/visibility-chromium/plant-21.png) [W](../.build/integration380/visibility-webkit/plant-21.png) | 同排直射 | 星闪、击退 · 420 ms | 已修复 | 玉风 · 同排双向穿透 | 星芒环、命中星闪，击退 | 已修复同屏漏绘 · 15 帧 |
| 22 熔岩菇 [E](../.build/integration380/visibility-chromium/plant-22.png) [W](../.build/integration380/visibility-webkit/plant-22.png) | 抛射、落地亮星，延迟 0.24 秒爆破 | 星闪、同排溅射圈 · 420 ms | 已修复 | 熔岩潮 · 三行范围圈和引爆弹 | 烈焰环、命中星闪，灼烧 | 已修复同屏漏绘 · 20 帧 |
| 23 棉花糖 [E](../.build/integration380/visibility-chromium/plant-23.png) [W](../.build/integration380/visibility-webkit/plant-23.png) | 同排挡敌，每口减伤 22 | 受咬亮盾 · 500 ms | 设计无弹道，已补特效 | 云朵墙 · 同排脚下光环和升星 | 护盾环，免伤 | 已修复同屏漏绘 · 14 帧 |
| 24 水晶梨 [E](../.build/integration380/visibility-chromium/plant-24.png) [W](../.build/integration380/visibility-webkit/plant-24.png) | 星弹追踪，可转邻行 | 星闪、减速 · 420 ms | 已修复 | 水镜 · 同排最靠近家园的敌人追踪弹 | 冰晶环、命中星闪，伤害、冻结 | 已修复同屏漏绘 · 18 帧 |
| 25 琥珀松 [E](../.build/integration380/visibility-chromium/plant-25.png) [W](../.build/integration380/visibility-webkit/plant-25.png) | 三行叶片分射 | 星闪 · 420 ms | 已修复 | 松脂雨 · 三行双向散射 | 冰晶环、命中星闪，减速、易伤 | 已修复同屏漏绘 · 17 帧 |
| 26 夜香藤 [E](../.build/integration380/visibility-chromium/plant-26.png) [W](../.build/integration380/visibility-webkit/plant-26.png) | 星弹追踪，可转邻行 | 星闪、灼烧 · 420 ms | 已修复 | 幽香 · 全场最高血量敌人追踪弹 | 闪电环、命中星闪，易伤、伤害 | 已修复同屏漏绘 · 18 帧 |
| 27 赤焰葱 [E](../.build/integration380/visibility-chromium/plant-27.png) [W](../.build/integration380/visibility-webkit/plant-27.png) | 尖镖穿透，最多 2 体 | 星闪 · 420 ms | 已修复 | 赤练 · 同排双向穿透 | 烈焰环、命中星闪，灼烧、伤害 | 已修复同屏漏绘 · 15 帧 |
| 28 芦苇笛 [E](../.build/integration380/visibility-chromium/plant-28.png) [W](../.build/integration380/visibility-webkit/plant-28.png) | 同排直射 | 星闪、击退 · 420 ms | 已修复 | 回旋曲 · 三行双向散射 | 冰晶环、命中星闪，击退、减速 | 已修复同屏漏绘 · 17 帧 |
| 29 蜂蜜瓜 [E](../.build/integration380/visibility-chromium/plant-29.png) [W](../.build/integration380/visibility-webkit/plant-29.png) | 产出 2 颗阳光 | 拾取飞入计数区 · 430 ms | 正常 | 蜜汁 · 九格脚下光环和升星 | 十字环，产光、治疗 | 已修复同屏漏绘 · 14 帧 |
| 30 彩虹菇 [E](../.build/integration380/visibility-chromium/plant-30.png) [W](../.build/integration380/visibility-webkit/plant-30.png) | 三行叶片分射 | 星闪 · 420 ms | 已修复 | 虹桥 · 全场植物脚下光环和升星 | 护盾环，免伤、减冷却 | 已修复同屏漏绘 · 14 帧 |
| 31 海棠绒 [E](../.build/integration380/visibility-chromium/plant-31.png) [W](../.build/integration380/visibility-webkit/plant-31.png) | 九格治疗，施法十字和光圈 | 伤员绿环、十字、回血 · 720 ms | 设计无弹道，已补特效 | 春信 · 同排脚下光环和升星 | 护盾环，治疗、免伤 | 已修复同屏漏绘 · 14 帧 |
| 32 松针塔 [E](../.build/integration380/visibility-chromium/plant-32.png) [W](../.build/integration380/visibility-webkit/plant-32.png) | 双发连射，间隔 0.1 秒 | 星闪、灼烧 · 420 ms | 已修复 | 飞针 · 全场敌格落星和落点圈 | 闪电环、命中星闪，伤害、易伤 | 已修复同屏漏绘 · 19 帧 |
| 33 紫蒜头 [E](../.build/integration380/visibility-chromium/plant-33.png) [W](../.build/integration380/visibility-webkit/plant-33.png) | 受咬反击 42 | 近身刺尖、敌侧星闪 · 500 ms | 设计无弹道，已补特效 | 蒜雾 · 九格扩张范围圈 | 冰晶环、命中星闪，减速、易伤、伤害 | 已修复同屏漏绘 · 13 帧 |
| 34 霹雳豆 [E](../.build/integration380/visibility-chromium/plant-34.png) [W](../.build/integration380/visibility-webkit/plant-34.png) | 同排直射 | 星闪、同排溅射圈 · 420 ms | 已修复 | 霹雳链 · 三行双向散射 | 冰晶环、命中星闪，伤害、冻结 | 已修复同屏漏绘 · 17 帧 |
| 35 翡翠瓜 [E](../.build/integration380/visibility-chromium/plant-35.png) [W](../.build/integration380/visibility-webkit/plant-35.png) | 抛射、预判落点圈 | 星闪、击退 · 420 ms | 已修复 | 滚石 · 同排双向穿透 | 星芒环、命中星闪，伤害、击退 | 已修复同屏漏绘 · 15 帧 |
| 36 雾凇松 [E](../.build/integration380/visibility-chromium/plant-36.png) [W](../.build/integration380/visibility-webkit/plant-36.png) | 星弹追踪，可转邻行 | 星闪、减速 · 420 ms | 已修复 | 凝冬 · 全场最高血量敌人追踪弹 | 冰晶环、命中星闪，冻结、伤害 | 已修复同屏漏绘 · 18 帧 |
| 37 铃铛果 [E](../.build/integration380/visibility-chromium/plant-37.png) [W](../.build/integration380/visibility-webkit/plant-37.png) | 尖镖穿透，最多 4 体 | 星闪 · 420 ms | 已修复 | 震铃 · 同排双向穿透 | 冰晶环、命中星闪，冻结、易伤 | 已修复同屏漏绘 · 15 帧 |
| 38 蒲公英 [E](../.build/integration380/visibility-chromium/plant-38.png) [W](../.build/integration380/visibility-webkit/plant-38.png) | 三行叶片分射 | 星闪 · 420 ms | 已修复 | 飞絮 · 全场敌格落星和落点圈 | 冰晶环、命中星闪，击退、减速 | 已修复同屏漏绘 · 19 帧 |
| 39 月桂叶 [E](../.build/integration380/visibility-chromium/plant-39.png) [W](../.build/integration380/visibility-webkit/plant-39.png) | 九格治疗，施法十字和光圈 | 伤员绿环、十字、回血 · 720 ms | 设计无弹道，已补特效 | 月华 · 全场植物脚下光环和升星 | 十字环，治疗、产光 | 已修复同屏漏绘 · 14 帧 |
| 40 山药棍 [E](../.build/integration380/visibility-chromium/plant-40.png) [W](../.build/integration380/visibility-webkit/plant-40.png) | 受咬反击 18 | 近身刺尖、敌侧星闪 · 500 ms | 设计无弹道，已补特效 | 地裂 · 九格扩张范围圈 | 冰晶环、命中星闪，冻结、伤害 | 已修复同屏漏绘 · 13 帧 |
| 41 碧波菇 [E](../.build/integration380/visibility-chromium/plant-41.png) [W](../.build/integration380/visibility-webkit/plant-41.png) | 同排直射 | 星闪、击退 · 420 ms | 已修复 | 涌潮 · 三行双向散射 | 冰晶环、命中星闪，击退、冻结 | 已修复同屏漏绘 · 17 帧 |
| 42 雷鸣竹 [E](../.build/integration380/visibility-chromium/plant-42.png) [W](../.build/integration380/visibility-webkit/plant-42.png) | 尖镖穿透，最多 4 体 | 星闪 · 420 ms | 已修复 | 惊雷 · 全场最高血量敌人追踪弹 | 星芒环、命中星闪，伤害、击退 | 已修复同屏漏绘 · 18 帧 |
| 43 红珊果 [E](../.build/integration380/visibility-chromium/plant-43.png) [W](../.build/integration380/visibility-webkit/plant-43.png) | 抛射、预判落点圈 | 星闪、同排溅射圈 · 420 ms | 已修复 | 珊瑚焰 · 全场敌格落星和落点圈 | 烈焰环、命中星闪，灼烧 | 已修复同屏漏绘 · 19 帧 |
| 44 朝露葱 [E](../.build/integration380/visibility-chromium/plant-44.png) [W](../.build/integration380/visibility-webkit/plant-44.png) | 产出 1 颗阳光 | 拾取飞入计数区 · 430 ms | 正常 | 露珠 · 自身脚下光环和升星 | 金星环，减冷却、产光 | 已修复同屏漏绘 · 14 帧 |
| 45 风暴梨 [E](../.build/integration380/visibility-chromium/plant-45.png) [W](../.build/integration380/visibility-webkit/plant-45.png) | 三行叶片分射 | 星闪 · 420 ms | 已修复 | 风眼 · 全场敌格落星和落点圈 | 星芒环、命中星闪，击退、伤害 | 已修复同屏漏绘 · 19 帧 |
| 46 太阳松 [E](../.build/integration380/visibility-chromium/plant-46.png) [W](../.build/integration380/visibility-webkit/plant-46.png) | 产出 2 颗阳光 | 拾取飞入计数区 · 430 ms | 正常 | 日轮 · 全场植物脚下光环和升星 | 护盾环，产光、免伤 | 已修复同屏漏绘 · 14 帧 |
| 47 铁皮瓜 [E](../.build/integration380/visibility-chromium/plant-47.png) [W](../.build/integration380/visibility-webkit/plant-47.png) | 同排挡敌，每口减伤 18 | 受咬亮盾 · 500 ms | 设计无弹道，已补特效 | 钢甲 · 自身脚下光环和升星 | 护盾环，免伤、治疗、产光 | 已修复同屏漏绘 · 14 帧 |
| 48 极光蕨 [E](../.build/integration380/visibility-chromium/plant-48.png) [W](../.build/integration380/visibility-webkit/plant-48.png) | 星弹追踪，可转邻行 | 星闪、减速 · 420 ms | 已修复 | 极昼 · 全场敌格落星和落点圈 | 冰晶环、命中星闪，冻结、易伤 | 已修复同屏漏绘 · 19 帧 |
| 49 凤凰花 [E](../.build/integration380/visibility-chromium/plant-49.png) [W](../.build/integration380/visibility-webkit/plant-49.png) | 双发连射，间隔 0.1 秒 | 星闪、灼烧 · 420 ms | 已修复 | 凤舞 · 全场敌格落星和落点圈 | 烈焰环、命中星闪，伤害、灼烧 | 已修复同屏漏绘 · 19 帧 |
| 50 潮音贝 [E](../.build/integration380/visibility-chromium/plant-50.png) [W](../.build/integration380/visibility-webkit/plant-50.png) | 同排直射 | 星闪、击退 · 420 ms | 已修复 | 潮汐回响 · 三行双向散射 | 冰晶环、命中星闪，击退、伤害、减速 | 已修复同屏漏绘 · 17 帧 |
| 51 沙漠星 [E](../.build/integration380/visibility-chromium/plant-51.png) [W](../.build/integration380/visibility-webkit/plant-51.png) | 受咬反击 50 | 近身刺尖、敌侧星闪 · 500 ms | 设计无弹道，已补特效 | 金沙壁垒 · 九格扩张范围圈 | 星芒环、命中星闪，治疗、免伤、伤害 | 已修复同屏漏绘 · 13 帧 |
| 52 樱羽姬 [E](../.build/integration380/visibility-chromium/plant-52.png) [W](../.build/integration380/visibility-webkit/plant-52.png) | 九格治疗，施法十字和光圈 | 伤员绿环、十字、回血 · 720 ms | 设计无弹道，已补特效 | 落樱回春 · 全场植物脚下光环和升星 | 十字环，治疗、减冷却 | 已修复同屏漏绘 · 14 帧 |
| 53 霜鲸兰 [E](../.build/integration380/visibility-chromium/plant-53.png) [W](../.build/integration380/visibility-webkit/plant-53.png) | 星弹追踪，可转邻行 | 星闪、减速 · 420 ms | 已修复 | 冰海长歌 · 全场敌格落星和落点圈 | 冰晶环、命中星闪，冻结、伤害 | 已修复同屏漏绘 · 19 帧 |
| 54 幻晶竹 [E](../.build/integration380/visibility-chromium/plant-54.png) [W](../.build/integration380/visibility-webkit/plant-54.png) | 尖镖穿透，最多 5 体 | 星闪 · 420 ms | 已修复 | 棱镜折光 · 同排双向穿透 | 闪电环、命中星闪，伤害、易伤 | 已修复同屏漏绘 · 15 帧 |
| 55 熔金果 [E](../.build/integration380/visibility-chromium/plant-55.png) [W](../.build/integration380/visibility-webkit/plant-55.png) | 抛射、落地亮星，延迟 0.24 秒爆破 | 星闪、同排溅射圈 · 420 ms | 已修复 | 火山喷涌 · 三行范围圈和引爆弹 | 烈焰环、命中星闪，伤害、灼烧 | 已修复同屏漏绘 · 20 帧 |
| 56 长生木 [E](../.build/integration380/visibility-chromium/plant-56.png) [W](../.build/integration380/visibility-webkit/plant-56.png) | 产出 2 颗阳光 | 拾取飞入计数区 · 430 ms | 正常 | 万木复苏 · 全场植物脚下光环和升星 | 护盾环，治疗、免伤、产光 | 已修复同屏漏绘 · 14 帧 |
| 57 银河葵 [E](../.build/integration380/visibility-chromium/plant-57.png) [W](../.build/integration380/visibility-webkit/plant-57.png) | 三行叶片分射 | 星闪 · 420 ms | 已修复 | 星河倾泻 · 全场敌格落星和落点圈 | 冰晶环、命中星闪，伤害、减速 | 已修复同屏漏绘 · 19 帧 |

## 回归口径与原始数据

- 两端各测 Pixi 竖屏常规、Pixi 横屏减少动态、原生 Canvas 竖屏减少动态。共 348 次逐株场景，另加 216 次贴身检查。普攻验证发出数量及 10 帧后存活，命中主标记寿命至少 400 ms，9 帧后仍在。贴身只要求命中反馈。专属技能按手动或自动、1× 或 2×、常规或减少动态交叉检查，每组至少 10 帧。
- 共 2556 个绘制样本。排除文字后，至少 90 个像素的 alpha 达 160/255，峰值至少 200/255，包围框至少 12 × 10。实测各项最小值为 440 个像素、249/255、宽 24、高 22。同一草坪开关动作后任一 RGB 通道差值至少 48 的面积须达 9 CSS 像素²，最小实测 19。各项最小值可能来自不同样本。
- 网页 SHA-256 为 `f3be50b3d0a4ce4b59248cd5b2a532dd026d5a75245786aaf73a283ddc146e8b`。保留 [Edge](../.build/integration380/visibility-chromium/measurements.json)、[桌面 WebKit](../.build/integration380/visibility-webkit/measurements.json)、[专属组合](../.build/integration380/signatures.json)、[逐株最小值](../.build/integration380/plants/summary.json)。复核现有证据并生成本表可运行 `node qa/rc380_plants.cjs`。
