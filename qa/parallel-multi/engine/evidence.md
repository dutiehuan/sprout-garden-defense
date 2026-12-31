# 多人路 · PixiJS 实绘与降级证据

2026-12-30，Windows 桌面离线。基线为 14:39 的 3.5.1 根网页及[同字节归档](../../../.build/rc351/close/candidate.html)，SHA-256 `6afe83ab797dd9b7d4227ec1e2816544b38897c75ac8b29427b230229bd82b04`。嵌入的 PixiJS 8.24.0 来自本地已固定哈希的库，移除了 source map 注释。[本次记录](rc351-trace.json)中 `shared` 记录了采样时的源文件比对。14:53 并行改动加入 `projectedTexture` 后，完整 engine.js 已与该网页不同，初始化、建场、特效、绘制路径及引擎绑定仍一致。不能用本次实测代替后续集成页的结果。

## 结论与画面分工

**正常启动真走 PixiJS 8.24.0 的 CanvasRenderer。** 已验证场景提交、节点执行和目标画布像素变化。当前采用 2D 后端，游戏保留自己的时钟、输入、原生绘图和 DOM，未启用 WebGL。看到 `getContext('2d')` 不能单独证明降级。

| 场景 | 实际路径 | 可见输出 |
|---|---|---|
| 首页 `home` | [game.js](../../../src/game.js) 的 `engine.define('home',paintTitle)`，一个自定义 RenderContainer | [menu.js](../../../src/menu.js) 通过 Canvas 2D 把封面和标题画入 `.cover`、`.menu-art`，按需重绘。按钮是 DOM。 |
| 冒险 `garden` | 真实 Sprite 和 CanvasSource 贴草坪，10 个 RenderContainer 调用角色、技能、HUD 等原有绘制。ParticleContainer 和 AnimatedSprite 位于世界和 HUD 之间 | `#game`。草坪每次提交一次。两端横竖屏各 1,832 个像素采样全部一致。 |
| 多人 `arena` | [people-screen.js](../../../src/people-screen.js) 的 `engine.define('arena',poseBoss,fx.paint)` 和 `engine.effects('arena',root.querySelector('.pa-lights'),fx.lights)` | Pixi 将微光、聚能粒子与命中动画画入透明 `.pa-lights`。第 1 个回调驱动首领姿态和 `.pa-avatar`，第 2 个调原生 `.pd-effects` 绘弹道与飘字。背景 `.pa-meadow` 在布局时原生绘制，首领还有 SVG、CSS。姓名、血条、植物按钮和答题区为 DOM。 |
| 地图、图鉴、设置、题库、布阵、冒险暂停、选首领、多人暂停 | 各等 2 个动画回调稳定后，再观察 5 个回调 | 两端期间均未增加 Pixi 提交。面板由 DOM 和局部画布处理，改尺寸时仍可能重画背景。多人结算按源码释放场景，未单独采样。 |

[本次探针](trace.cjs)在页面加载前包裹真实渲染方法，未改动入口字节。Edge 159.0.4402.78 和 WebKit 27.2 各用独立离线页跑四种状态，视口 844×390，DPR 2。双人第一席点技能再点植物，以实际飘字为取样时机。计数不代表帧率或精确画面复现阈值。

| 状态 | Edge | WebKit | 判断 |
|---|---|---|---|
| 普通 | 首页 / 冒险 / 多人提交 14 / 6 / 57，光层 58,114 个非透明像素 | 14 / 5 / 23，58,249 个非透明像素 | 无页面异常或网络请求，技能后首领 1,650 / 1,800。 |
| 减少动态 | 多人 52 帧，光层 0 | 多人 17 帧，光层 0 | 每帧仍走两个回调，头像复用首次绘制，技能正常结算。 |
| 扩展设置故障 | 0 次 Pixi 提交 | 0 次 Pixi 提交 | 仅测试实例故意令 `extensions.remove` 抛错。各一次降级警告，首领、背景与弹道飘字仍由 Canvas 绘制，技能正常结算。 |
| 运行中故障 | 多人成功提交 3 帧 | 同左 | 仅测试实例在第 4 次 `render` 抛出 `test/arena-frame`。各 1 条预期页面异常，未发降级警告。之后 2+5 个回调内未继续提交。光层有前帧残留，不能据此判断仍在运行。 |

[已复核的归档摘要](archive.json)来自 7 份带原始哈希的 JSON。[Edge](../../../.build/rc351/close/check/engine-chromium/renderer.json) / [WebKit](../../../.build/rc351/close/check/engine-webkit/renderer.json) 使用同一网页的三人技能与四人重开实测，直接读回 Pixi 适配器执行前后变化的像素。冒险粒子和动画首个有效批次分别改变 74 / 17,175 与 81 / 17,265 个像素，多人分别为 583 / 23,493 与 595 / 23,489。两端分别释放 2 个多人场景，独立 Pixi 系统时钟未启动。另两种初始化故障为立即拒绝与已取得画布后延迟一帧再拒绝，各一次警告且无 Pixi 提交。

## 降级边界与选择建议

[index.html](../../../src/index.html) 等待 [engine.js](../../../src/engine.js) 的 `loadGardenRenderer(canvas)`。只在其 try 内的扩展设置、Ticker 设置、构造或异步初始化抛错、拒绝时捕获并返回 null。此时 `createGardenEngine(null)` 不建场景树，`effects` 返回 false，`paint(name,state)` 依次调用原始图层，丢失 Pixi 专用光效。单独无 WebGL、减少动态、切面板和贴图缓存失效都不表示触发了该分支。库脚本在 load 前就执行失败、初始化一直不返回、随后建场或运行中绘制抛错均不受该 catch 保护。运行中只有清除 pass.state 的 finally，不能承诺自动恢复。

**推荐当前保留 PixiJS 8.24.0 CanvasRenderer 真接入，优先补运行中故障恢复。** 以现有跨端像素证据、连续触控、阅读性和帧间隔为依据，包大小不纳入选择。原生 Canvas 保留作故障路径。没有数据支持直接全量切换后端。

- [先前 36 组候选实测](../../../.build/rc340/engines/final/results.json) 是 3.3.0 上额外 50 张角色图和 192 粒子的实验，每种后端各 3 轮 × 72 帧。Pixi 2D、Phaser 4.3.0 2D、Pixi GL、Phaser GL 的回调间隔 P95 在 Edge 同为 17.2 ms，在 WebKit 依次为 87、80、104、112 ms。Phaser 2D 在该 WebKit 实验占优，Edge 四者接近。Pixi GL 在 Edge 单层 P95 从 Pixi 2D 的 0.9 降至 0.4 ms，WebKit 无此优势。该实验未搬迁当前输入、场景和特效，无法得出所有设备的赢家。
- [3.5.1 密集帧耗复核](../../../.build/rc351/perf/README.md) 取第 50 关第 3、4 波横竖屏，每版每端 240 次绘制、236 个间隔。3.4.0 到 3.5.1 的 Edge 回调间隔 P95 从 21.4 到 18.6 ms，错峰 WebKit 从 95 到 113 ms，WebKit 回调频率 14.18 到 12.26 Hz。两版均用 Pixi，特效峰值也从 103 变为 136，无法单独归因给渲染器。该项为桌面压力信号，待 boss 真机验。
- **仅供集成会话拍板。** 在 `createGardenEngine(renderer)` 的 `define(name,...layers)`、`effects(name,canvas,prepare)` 与 `paint(name,state)` 统一维护后端状态。初始化后失败时停用对应渲染场景，释放纹理和光层、恢复原生绘图状态，下一帧从未改变的模拟状态重绘。同步把 `src/game.js` 的静态 `gardenLights` 判断与 `src/units.js` 的 `drawSparks` 改成动态查询，避免原生路径漏掉火花。不能在不完整的世界变换上重放已执行图层，不能吞掉业务逻辑异常或二次推进 tick。保留现有 `engine.next(name,fn)` 唯一时钟和多人 DOM 输入。
- 如需更高光效负载，先在独立候选中让 Pixi WebGLRenderer 仅接管 `.pa-lights` 或另建专用透明覆盖层，使用独立画布和纯 Pixi 显示树。现有 `#game` 的 2D 上下文与 `CanvasSource` 目标依赖无法靠替换构造函数解决。比较同一批战斗、动效强度和输入下的帧间隔 P95、超过 50 ms 次数、从触控到首个可见反馈的延迟、粒子光色与遮挡、旋屏与上下文恢复。Android 和 iOS 真机均验后再定默认后端。此路未改共享引擎、发射逻辑或打包文件，24 项美术签核归 boss。

## 对两份 3.5.2 试页的补测

15:08–15:13 另对两个现存试页执行相同离线探针，未加载多人布局补丁。两端每页各四种状态，均符合以上路径。每个普通场景都执行过 Pixi 提交和对应的自定义回调。表中数字按首页、冒险、多人排列，最后一列是多人光层非透明像素。不同场次以实际伤害文字作为终点，帧数不能用来比较速度。

| 原始试页与记录 | Edge 提交 | WebKit 提交 | Edge / WebKit 光层 |
|---|---|---|---|
| [pilot.html 探针](pilot352-trace.json) · 布局自查所用底页 | 14 / 7 / 55 | 14 / 5 / 22 | 58,112 / 58,235 |
| [filtered.html 探针](filtered352-trace.json) · 含 projectedTexture | 14 / 7 / 51 | 14 / 5 / 22 | 58,117 / 58,240 |

两份试页的 `shared.routingMatches`、`bindingMatches` 为真，`fullEngineMatches` 为假。均不能代表最终集成版。减少动态时仍有多人提交且光层透明。故意在启动时设置扩展失败，原生路径正常，Pixi 提交为零。故意中断第 4 次多人 render，均只提交 3 帧，随后检测不到新提交。除这次预期异常外，无页面报错，全程无外网请求。

## 在项目根目录重查

```powershell
node qa/parallel-multi/engine/trace.cjs
node qa/parallel-multi/engine/archive-check.cjs
node qa/parallel-multi/engine/trace.cjs .build/rc352/close/pre/pilot.html pilot352-recheck
node qa/parallel-multi/engine/trace.cjs .build/rc352/close/pre/filtered.html filtered352-recheck
```

第一条重测 3.5.1 归档，第二条按哈希复核既有测量。若集成后有新页，另传网页路径和新标签，例如 `node qa/parallel-multi/engine/trace.cjs 萌芽保卫战.html integrated`，输出 `integrated-trace.json`。若集成已修运行中故障，请将故障注入的预期结果同步改成验证降级后继续有原生绘制与技能输入。
