# 萌芽保卫战

移动端使用 Capacitor 构建 Android 和 iOS 应用。当前版本为 3.9.0（30900），两端的应用标识均为 `com.sproutgarden.defense`。

## 更新游戏和测试

在项目根目录先运行 `node scripts/build.cjs`，再按[项目说明](../README.md#构建和测试)运行单元测试。首次同步或打包前用 `npm ci --prefix mobile` 安装锁定的依赖。两个打包脚本都使用根目录生成的 HTML。

### 3.9.0 专项回归

双人擂台战保留轮流守关，新增同屏双线和攻防互换。多人防御战支持 2 至 4 人按席位选植物，可选简单、普通、困难。首领血量可选 85%、100%、120%。主菜单与冒险暂停页的「设置 → 冒险难度与答题」支持三档难度，技能自动弹题可选仅手动或 15、30、60 秒。技能、必杀、解锁下一关各需答对 1–5 题，默认分别为 1、3、1 题。本版内置 1,812 题，答对后降低该题权重，答错后优先复习。

运行 `python -B -X utf8 qa/rc390_mobile.py` 可核对网页版、APK、未签名 IPA、移动工程入口、中文应用名、题库和 24 张内嵌图。检查报告由 PowerShell 与 Python 通过 UTF-8 管道传递。本次打包记录在 [.build/integration390](../.build/integration390/)，真机单见 [qa/rc390_device_checklist.md](../qa/rc390_device_checklist.md)。

本地完整证据齐全时，使用 `node qa/rc390_plants.cjs --check` 对照两端像素数据和技能组合校验[逐株排查表](../qa/rc390_plants.md)。运行 `node qa/rc390_review.cjs` 检查双端四格图切换和排版，最后运行 `python -B -X utf8 qa/rc390_acceptance.py` 汇总本次发布检查。下方单独复测使用独立输出目录。需要重现月霜菇旧版对照时，给 `plant-visibility.cjs` 追加 3.5.5 备份网页路径。

使用项目中的 Playwright 缓存和已安装的 Microsoft Edge，在项目根目录运行以下命令。每次使用新的输出目录。最后一条命令需要 Python 3 和本版未签名 IPA。

```powershell
$env:NODE_PATH = (Resolve-Path .build/webkit-check/node_modules).Path
$env:PLAYWRIGHT_BROWSERS_PATH = (Resolve-Path .build/webkit-check/browsers).Path
$entry = '萌芽保卫战.html'
$out = ".build/recheck-$(Get-Date -Format yyyyMMdd-HHmmss)"
foreach ($engine in 'chromium','webkit') {
  node tests/plant-visibility.cjs $engine $entry "$out/visibility-$engine"
  node tests/plant-crowded.cjs $engine $entry "$out/crowded-$engine"
  node tests/renderer.cjs $engine $entry "$out/renderer-$engine"
  node tests/people-reference.cjs $engine $entry "$out/ref-$engine"
  node tests/people-questions.cjs $engine $entry "$out/q-$engine"
  $env:SKILL_ENGINE = $engine
  $env:SKILL_TEST_DIR = "$out/skill-$engine"
  node tests/skill-layout.cjs $entry
  node tests/gait-render.cjs $engine $entry "$out/gait-$engine"
  node tests/skill-impact-render.cjs $engine "$out/impact-$engine" $entry
  node tests/quiz-landscape.cjs $engine $entry "$out/quiz-$engine"
  node tests/boss-picker.cjs $engine $entry "$out/boss-$engine"
}
node tests/ios-audio-bridge.cjs dist/mobile/萌芽保卫战-iOS-3.9.0-unsigned.ipa "$out/ipa-bridge"
```

步态检查包括 50 种僵灵、两种破甲状态和 20 位首领的往返朝向、落脚与受击晶核。技能检查覆盖 58 株植物的主动和自动施法。横屏检查在 568×320 下遍历全部内置题，并对其他尺寸抽取长题。首领页用五种进度比对图鉴解锁、锁定状态和重新载入后的选择。

iOS 桥接检查从给定的 IPA 读取网页与 Capacitor 桥脚本，在桌面浏览器模拟原生消息端点和 App 插件导出，覆盖只收到应用状态通知、应用先于网页回到前台两种情况。战斗保持暂停，音乐自动恢复。没有 Web Audio 的浏览器只验证暂停与回调。真机还需检查外放、耳机、来电、静音开关和多指旋屏。

### 通用界面与战场回归

手机布局测试共用 `tests/mobile-ui.cjs`。有本项目的 Electron 缓存时运行 `.build\electron\electron.exe tests/mobile-ui.cjs`。已安装 Playwright 及其 WebKit 浏览器时，可另用 `node tests/mobile-ui.cjs` 验证触屏交互。两者使用独立测试存档，检查 27 组视口与安全区组合，模拟布阵、答题和战斗时切后台，并验证第五关双奖励、雷光莲资料旋屏返回、答错重试、解锁第六关和自动弹题发奖后的重载续玩。报告默认写入 `.build/mobile-ui.log` 和 `.build/mobile-webkit.log`，截图保存在 `.build/screens/mobile-*.png`。可用 `MOBILE_TEST_ENTRY` 指定从包中提取的网页，用 `MOBILE_TEST_DIR` 与 `SKILL_TEST_DIR` 分别指定移动界面与技能截图在 `.build` 下的新目录。

还可单独验证多人对局和植物技能。下面的 PowerShell 命令使用项目现有的 Playwright 缓存。使用其他本地安装时，按实际位置设置这两个路径。Chromium 测试调用本机 Microsoft Edge。

```powershell
$env:NODE_PATH = (Resolve-Path .build/webkit-check/node_modules).Path
$env:PLAYWRIGHT_BROWSERS_PATH = (Resolve-Path .build/webkit-check/browsers).Path
node tests/people-ui.cjs webkit > .build/people-webkit.log 2> .build/people-webkit.err
node tests/people-ui.cjs chromium > .build/people-chromium.log 2> .build/people-chromium.err
node tests/skill-layout.cjs > .build/skill.log 2> .build/skill.err
```

多人测试在原样网页检查全屏、拒绝全屏和分区点按。在测试副本中控制战斗时钟，检查双人、三人、四人各 41 组视口及安全区组合，覆盖暂停和旋屏、键盘焦点与长按回车、连对、胜败排名、再战和返回。可在引擎参数后追加从安装包提取的 HTML 路径。设置 `ARENA_TEST_DIR` 可将测试副本和截图写入指定目录。

`people-reference.cjs` 会截取双人、三人、四人的横屏与竖屏待战和命中画面，校验首领、弹道、飘字、选项及命中时刻。`people-questions.cjs` 检查实际文字边界、遮挡、滚动和触控中心。568×320、320×568、394×298 分别遍历内置题库，其他尺寸抽取长题。

首领移动时，检查蓄力光圈、发射位置和命中反馈与晶核对齐。测试还会连续完成五轮全员齐射，在飞行途中旋屏，核对命中前最后一毫秒、命中后的总伤害、第三次星爆和第五次雷击。最后一轮让双人在首领蓄力时取胜，四人在敌方飞弹落下前取胜，检查结算时只保留已命中的爆发和数字。Chromium 一次派发全部触点，WebKit 在同一战斗时刻逐个点按，真机多点触控需另验。

技能测试在 21 组布局中检查先点技能再点植物、取消、无目标、暂停、续玩、自动蓄力切换到主动、速度变化和扣次。另检查 58 株植物的 7 类施法效果与减少动态设置。

多人测试还会在首领显示“暗影弹”时暂停，转到两种刘海竖屏再转回横屏，核对预警和返回键没有重叠、按钮中心可点、战斗时间冻结。两名玩家一人答错、一人答对时，先换题的一侧不会拿到另一侧仍在高亮答案的题目。

多人验收还会把战斗时钟停在蓄力阶段，完成竖屏、横屏和暂停恢复后，核对晶核中心与特效像素仍然对齐。第三次和第五次连对分别检查星爆与雷光命中，结算后不保留未命中的飞弹。WebKit 用同一战斗时间内的顺序点按验证多人输入，同时落指还需要在真机复测。

## 绘制性能

用上面的 Playwright 环境运行 `node tests/garden-performance.cjs chromium .build/perf-edge` 或 `node tests/garden-performance.cjs webkit .build/perf-webkit`。在输出目录后追加旧版网页路径即可交替测量两个版本。两版需要有相同的启动标记和绘图函数。每版横竖屏共加载 8 次，其中 4 次采集第 50 关的 60 帧绘图耗时。脚本检查首页与暂停页的战斗帧回调、首次打开设置的背景、静止推车复用和连续暂停后的恢复。时间受设备负载影响，首页数字是脚本完成时间，不能换算成真机帧率。

若已保留改动前的网页，将其路径放入 `$before`，在空闲机器上单独运行以下两组对照。可把 `chromium` 换成 `webkit` 并改用新目录。

```powershell
node tests/battle-render.cjs chromium .build/fixed-edge $before 萌芽保卫战.html 6
node tests/battle-render.cjs chromium .build/total-edge $before 萌芽保卫战.html 6 total
node tests/foe-render.cjs chromium .build/foes-edge $before 萌芽保卫战.html
```

`battle.json` 按 844×390 和 390×844 分开统计。每对先后顺序轮换，DPR 为 2。每次用同一种子重建第 50 关，固定每帧推进 1/60 秒，预热 12 帧，再采样 60 帧。第一组分开计时背景、输入、推车、植物、敌人、特效、操作栏和波次栏。第二组仅计量整个绘制函数。结果反映主线程提交绘制指令的耗时，无法测出 GPU 完成绘制的时间或真机帧率。

中后段复测使用同一个改动前网页 `$before`。在项目根目录依次执行，每次另选空的输出目录。计时期间暂停其他截图、构建或测试任务。

```powershell
node tests/battle-render.cjs chromium .build/late-total $before 萌芽保卫战.html 6 total late
node tests/battle-render.cjs chromium .build/late-layers $before 萌芽保卫战.html 4 layers late
node tests/hud-render.cjs chromium .build/late-hud 萌芽保卫战.html
node tests/effects-render.cjs chromium .build/late-effects 萌芽保卫战.html
node tests/wave-clearance.cjs chromium 萌芽保卫战.html .build/wave-clearance-edge
```

`late` 从第 50 关开局按固定策略收取阳光和种植，关闭弹题和音频。第三波从第 7171 帧、第四波从第 9131 帧开始，各预热 24 帧后记录连续 60 帧。脚本逐帧核对时钟、波次、敌人、弹丸、特效、生命总量等状态。每帧都有首领级敌人，至少 5 名敌人、18 发弹丸和 30 个特效。`total late` 连续测量更新和绘制，`layers late` 只分段测量绘制。请按引擎、网页哈希、视口、波次和测量方式分别看结果。

`battle.json` 中的 `paired` 按视口和起始帧列出两版各自所有样本的 P95（`pooledP95`），同时保留每对的 P95 差值（新版减旧版）及其中位数。另看 `summary` 中的帧回调间隔和超过 25 毫秒的次数。像素对照在计时结束后单独执行，分别检查火花、爆炸、普通弹和冰弹的混合齐射，以及首末行的首领轮廓与操作栏、波次栏是否重叠。首行阳光升至高点时，在每一列距中心向上 40 个游戏单位的位置点取，必须命中阳光。

报告中的 `cardPaints` 统计 60 帧里重新绘制卡面插画的次数。每个卡位只保留一张静态底图，布局变化或更换植物后更新。名称、价格、冷却遮罩和选卡状态实时绘制。下方的 `card-render.cjs` 使用同一份网页，在横屏、竖屏、近方屏和小数安全区逐卡比较缓存与直接绘制的像素，覆盖 58 株植物、余额不足、冷却、选中、悬停和恢复。

`hud-render.cjs` 在横屏、方屏和竖屏切换时，把操作栏缓存与直接绘制逐像素对照。阳光数字、选中和悬停状态实时更新，卡槽底板、阳光图案与铲子底板随屏幕尺寸重建。

`plant-render.cjs` 逐格对照满场、原位补种、入场和受击画面。根部叶片和影子按当前布局的像素位置复用，身体、攻击和状态仍逐帧绘制。测试会复核旋屏后的像素、渐变创建次数和缓存上限。

`foe-render.cjs` 用旧网页的 `foeArt` 作绘图参考，逐像素对照 50 种敌人的行走、眨眼、啃咬、冻结和预览。普通僵灵复用手脚与眼部轮廓，行走时只为两层影子重新绘制椭圆。像素读取单独进行，不计入上面两组战斗耗时。Electron 主界面回归可设置 `GARDEN_UI_DIR`，将测试副本、截图、日志和临时用户目录写到 `.build` 下指定的新目录。

## 地图、选卡和错题本回归

先设置上文的 Playwright 环境变量。以下脚本用独立页面和测试数据运行。若保留了改动前的网页，可在 `map-render.cjs` 命令末尾追加旧网页路径，逐像素比较 11 种地图进度。

```powershell
$entry = '萌芽保卫战.html'
$out = '.build/panel-review'
foreach ($engine in 'chromium','webkit') {
  node tests/map-render.cjs $engine "$out/map-$engine" $entry
  node tests/lineup-ui.cjs $engine "$out/lineup-$engine" $entry
  node tests/panel-interaction.cjs $engine "$out/panel-$engine" $entry
}
```

拖动地图后打开图鉴再返回，或在全图中取消重新布阵，原位置、缩放和键盘焦点应保留。返回时若已旋屏，应能看见当前关卡。新解锁第六关后，应立即更新迷雾和可选关卡。选卡测试核对阵容、焦点、滚动位置和插画重绘次数。面板测试还会筛选数学错题，在仅余两题的第二页批量复习，再从存档核对归档结果和原始答题记录。

在错题本展开解析后选择重做，未作答就返回时应保留原位置和解析，焦点回到原按钮。旋屏后该按钮应可见。提交答案后持续按住回车，反馈应保留到下一次按键。回到错题本时，已掌握的题目和页码应按答题结果更新。

## 旋屏截图和音频测试

先按上文设置 Playwright 的两个环境变量。下列命令共用根目录的网页，也可将 `$entry` 改为从 APK 或 IPA 提取的网页。最后一步需要 Python 和 Pillow。

```powershell
$entry = '萌芽保卫战.html'
$out = '.build/release-review'
python -B tests/verify-art.py
node tests/art-integration.cjs chromium $entry "$out/art-chromium"
node tests/art-integration.cjs webkit $entry "$out/art-webkit"
node tests/audio-ui.cjs $entry "$out/audio"
node tests/audio-mix.cjs "$out/mix-check-chromium" $entry chromium
node tests/audio-mix.cjs "$out/mix-check-webkit" $entry webkit
node tests/rotation-input.cjs chromium $entry "$out/input-chromium"
node tests/rotation-input.cjs webkit $entry "$out/input-webkit"
foreach ($engine in 'chromium','webkit') {
  node tests/rotation-paint.cjs $engine $entry "$out/paint-$engine"
  node tests/rotation-grid.cjs $engine $entry "$out/grid-$engine"
  node tests/card-render.cjs $engine $entry "$out/card-test-$engine"
  node tests/plant-render.cjs $engine "$out/plant-test-$engine" $entry
}
node tests/viewport-gallery.cjs chromium $entry "$out/gallery-chromium"
node tests/viewport-gallery.cjs webkit $entry "$out/gallery-webkit"
python -B -X utf8 tests/verify-gallery.py --mask-test "$out/gallery-chromium" "$out/gallery-webkit"
```

两个图库的 `index.html` 按界面分组，长列表另有滚动拼图。每个状态依次检查 13 种视口或安全区组合，再回到初始尺寸复核。测试在同一局里切换方向，检查按钮位置、实际触点、菜单画布、击退与波次文字。另在刘海换边的同一帧内点击倍速两次，确认第一下即命中。复核脚本校验网页哈希、PNG 完整性、每个界面的横竖屏截图集合和战斗栏文字像素。

`rotation-input.cjs` 检查主手指拖动、第二指干扰、取消触摸、转向后高亮和实际种植位置。随后在同一帧改变可用区域并点下草坪四角，逐项检查横屏、竖屏、近方屏的首触坐标。每个引擎生成带网页 SHA-256 的 `input.json`。截图复核覆盖常规倒计时、来袭、末波预警和最后一波。加 `--mask-test` 后，脚本在内存中遮住整列文字、左端、右端或中段来检验漏报，保留原图。

可将 `$env:GALLERY_DPR` 设为 `'3'` 模拟高密度屏幕。只检查布局时可设 `$env:GALLERY_CHECK_ONLY='1'`，这时请使用不同的输出目录并跳过 PNG 复核。恢复截图时移除该变量。桌面端另用 `.build\electron\electron.exe tests/orientation-acceptance.cjs` 检查 1.5 倍缩放，可用 `ORIENTATION_TEST_DIR` 指定 `.build` 下的输出目录。

`rotation-grid.cjs` 在 1 倍和 1.25 倍密度下，覆盖宽高比 0.69、1.08 附近的 6 组安全区。先从实际绘图矩阵取得位置，再在暂停期间切换布局，恢复时同帧切回，在全部 45 格中心种植、靠近格边高亮并铲除。随后在提示同时出现时测量两栏实际文字边界。脚本使用合成的主指针事件，仍需实体设备验证系统旋屏与首次触摸。

`rotation-paint.cjs` 在旋屏首帧和安全区延迟变化后核对画面中心、比例和布局。它还会比较弹窗前后的底栏像素，检查刘海换边是否重置画布。答题必杀答错和答对后分别连续旋屏，测试在滚动前检查解析标题、按钮焦点和实际触点，直接点按重试或释放，再核对剩余次数和底栏恢复情况。

音频测试使用 Edge 的 Web Audio 分析器，检查手势启动、两条音乐循环的切换、旋屏、进入后台、恢复、音量读数和存档、冒险与多人命中、首领冲击、星爆和半血烈焰。信号数据写入 `audio/audio-ui.json`。其中 `earlyRecovery` 模拟设备先恢复、手势回调晚到，检查首触音效及时播放，音乐仍是同一条循环。另跟踪实际音源，确认淡入淡出完成后只有一条音乐循环，读档续玩和暂停查地图不重播，重新选卡、结算后选关及胜负重试恢复菜单曲，返回结算和退出后循环数为零。

`audio-mix.cjs` 先核对两首曲子的合成波形和循环接缝。在支持离线 Web Audio 的引擎中，再检查循环重放、各次打击的起音和满音量密集音效的峰值。输出目录中有 `mix.json` 和三段 WAV 试听文件。缺少该接口的 WebKit 会标注 `score-only`，仅检查曲谱合成，并在没有实时音频接口时检查静音降级。实体手机的外放和耳机音量仍需在设备上试听。

音频中断还要单独验收。首页首次创建音频设备失败后，下一次有效手势应能启动菜单音乐。保持战斗页面可见，在打击或预警期间中断音频，恢复时检查背景音乐延续、旧打击和延迟预警没有补播，新命中仍可发声。浏览器中暂停音频时钟只能模拟其中一部分，实际来电和音频输出设备切换需在手机上复核。

进入多人局时，若点击音节点或战斗曲缓冲区首次创建失败，玩家仍应可以答题。下一次手势应能恢复战斗音乐，且只有一条循环。在双人、三人和四人之间切换时，旧局预警应停止，战斗音乐继续播放。

## 复核已有手机包

使用 Python 3 和 Node.js，在项目根目录执行以下命令。无需同步或重新打包。

```powershell
New-Item -ItemType Directory -Force .build | Out-Null
python -X utf8 tests/verify-mobile.py > .build/verify-mobile.log 2> .build/verify-mobile.err
python -B -X utf8 tests/test_ios_package.py -v > .build/ios-tests.log 2> .build/ios-tests.err
```

脚本在临时目录从源码构建网页，逐字节比对根目录、`mobile/www`、已生成的原生工程入口、APK 和 IPA 内的网页。它还核查 ZIP 完整性、Android 构建记录及包哈希、iOS 未签名状态、iPhone 横竖屏声明、执行权限和 arm64 真机程序的最低系统版本。第一条 Python 命令在重定向符号前加 `--original .build/mobile/ios-unsigned-run3.zip`，可额外核对第 3 次构建的原生文件与权限。第二条用内存样本测试 iOS 校验逻辑。

Windows 上另用 PowerShell 7、JDK 和 Android SDK 复核已交付 APK。脚本优先使用 `.build/mobile` 缓存，也可读取 `JAVA_HOME` 和 `ANDROID_SDK_ROOT` 或 `ANDROID_HOME`。它会调用 `apksigner` 和 `aapt2` 检查 v2 签名、清单、调试标志、启动页和 SDK 版本，无需连接手机。

```powershell
pwsh -NoProfile -File tests/verify-android.ps1 > .build/verify-android.log 2> .build/verify-android.err
```

## 本地 Android 构建

在项目根目录运行：

```powershell
pwsh -NoProfile -File mobile/scripts/package-android.ps1
```

脚本会先把根目录的 `萌芽保卫战.html` 同步到 Android 和 iOS 工程，再用本机缓存或环境变量中的 JDK、Android SDK 与 Gradle 构建 Android debug APK。输出在 `dist/mobile/萌芽保卫战-安卓-3.9.0-debug-sideload.apk`，debug APK 已带调试签名，适合测试设备侧载。

## iOS 无签名 IPA

Windows 不能运行 Xcode，也不能创建 Apple provisioning profile。macOS 上可运行：

```bash
bash mobile/ios/build-unsigned-ipa.sh
```

该脚本会生成 `dist/mobile/萌芽保卫战-iOS-3.9.0-unsigned.ipa`。它是无签名包，需要在 AltStore、Sideloadly 或 Xcode 中使用有效的 Apple 账号签名后才能安装到真机。仓库里的 `.github/workflows/build-mobile.yml` 提供 macOS runner 的同样构建入口。

只有网页及版本号更新时，可用 Python 3 本地重打包。此方式需要原始 Git 历史和本项目 Actions 第 3 次构建的 `ios-unsigned-ipa` 压缩包。

```powershell
python mobile/scripts/repack-ios.py .build/mobile/ios-unsigned-run3.zip
```

脚本校验原始 ZIP 的 SHA-256，逐项对照 `d9830b2`，仅接受 iOS 工程、包名脚本、工程清单和锁文件中的指定版本号差异。包内替换 `Payload/App.app/public/index.html`，更新 App 的 Info.plist 中的 `CFBundleShortVersionString` 和 `CFBundleVersion`。脚本复核所有文件权限及其他原生文件内容。原生可执行文件仍为第 3 次构建的 arm64 版本。如修改原生逻辑，请通过 Xcode 重新编译。

## 系统音频焦点

Android 的 `SproutAudio` 在前台收到网页请求后申请游戏音频焦点。切后台、静音和退出会释放焦点。暂失焦点或系统要求降低音量时暂停，永久失去焦点后等待下一次用户操作。宿主单元测试 `AudioFocusStateTest` 用模拟服务检查晚到回调、拒绝、服务异常和恢复。iOS 通过 WKWebView 可用的 Audio Session、AudioContext 及页面可见性事件感知中断。真机还需复核电话、通知、耳机切换、静音开关和前后台切换，记录恢复时有无补播旧音效或出现双重音乐。

## 签名约束

项目不保存 Apple 证书、provisioning profile、Android 发布 keystore 或任何访问令牌。正式发布签名应通过本机安全存储或 GitHub Actions Secrets 注入。

## 真机验收

只用已获授权的专用测试机。保留已有安装和存档，发现旧进度或系统还原的备份时停止测试并换用干净设备。日志和截图去掉设备标识、账号等个人信息。

- **Android**　先复核 APK，确认只有所选 USB 测试机连接并已授权。用 `adb -d shell getprop ro.build.version.sdk` 确认 API 至少为 24，再用 `adb -d shell pm list packages -u com.sproutgarden.defense` 检查已安装和保留数据的包。查询异常、设备不明确或发现同名包时停止。确认空白后才用 `adb -d install -R "dist/mobile/萌芽保卫战-安卓-3.9.0-debug-sideload.apk"` 拒绝替换已有应用。禁止清数据、卸载或套用模拟器脚本。用 `adb -d shell pm path com.sproutgarden.defense` 取得安装路径，再在设备上核对 `base.apk` 的 SHA-256 与交付包一致。
- **iPhone**　在有签名权限的 Mac 上准备依赖并构建网页，运行 `node mobile/scripts/prepare.cjs` 生成两端资源。用 Xcode 打开 `mobile/ios/App/App.xcodeproj`，在 App 目标的 Signing & Capabilities 选择获授权的 Team，选择 iOS 15.0 或以上的测试机并运行。确认签名、安装和首次启动均成功。无签名构建脚本不会完成这些步骤。
- **两端交互**　布阵后回到系统主屏，结束测试应用并重新打开，从「继续」核对植物位置。战斗中等技能题弹出，答错一次后切后台并重启，确认从暂停页继续，下一次答对只发一次机会，结算应包含答错的那次。第五关首次通关时，横屏检查战绩、雷光莲、双穗麦、图鉴提示与六个操作均在一屏。点开雷光莲，横竖屏分别点击底部返回，再答题进入第六关选卡页。
- **多人和技能**　在横屏、竖屏分别从零次点技能答题，再点「选择植物」和植物，核对蓄力、冷却、取消、落空和随机题补充。通关第 1 关后进多人防御战，选择已点亮的首领。各席选满自己的卡组，检查难度、首领血量预览、开局生命和重赛记忆。双人、三人、四人各测横竖屏，逐席点 A/B/C，再多指同时作答。检查瞄准、治疗队友、命中飘字和换题互不影响。持按旋屏应保留原题，切后台返回应停在暂停页。核对首领攻击、连对、排名与再战，回到主菜单确认仍能继续冒险。
- **双人擂台战**　依次进入轮流守关、同屏双线、攻防互换。检查两端触点、换边清场、计分、返回模式页以及冒险存档隔离。
- **图鉴和题库**　核对寒冰弓手在列表、详情、战场和卡槽的雪冠。试用单年级抽题、错题重做和重载后的学习报告。
