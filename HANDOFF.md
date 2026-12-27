# 萌芽保卫战 3.1.0 · 2026-12-27

## 1. 当前总目标与验收标准

在 3.0.0 基础上单线扩充。二维世界地图应有连续地形、河流、山脉、道路、关卡节点和遮住未开放区域的云雾。植物逐关获得，隐藏植物共 10 株，未解锁的植物和僵灵图鉴只显示剪影、问号及条件。铲除时小铲子跟随鼠标。保留旧存档、题库、技能和续玩。源码开发、回归、桌面打包、iOS unsigned IPA 和 Android workflow 重跑均已完成。

## 2. 已完成改动清单

- `src/world.js` 的 Cartography.paint 和 mapPanel 负责 2600 × 1120 世界坐标、十个区域、五十节点、道路、河流、山脉、树林、城堡、迷雾、拖动和定位。图层与按钮使用同一组坐标。样式在 `src/world.css`。`src/panels.js`、`src/adventure.css` 删除旧岛屿排列，更新玩法指南。`scripts/build.cjs` 纳入新脚本和样式。
- `src/roster.js` 和 `src/sprites.js` 保留前 50 个编号，新增潮音贝、沙漠星、樱羽姬、霜鲸兰、幻晶竹、熔金果、长生木、银河葵及各自技能和造型。现有 58 株，其中 10 株隐藏。僵灵仍为 50 种。
- `src/profile.js` 的 Profile.rewards、seedStage、foeStage、settleVictory 和 discovered 按首次胜利解锁植物及初遇的僵灵图鉴，重玩仅更新星级。3.0 存档保留已有卡，按通关进度补发缺少的固定奖励，将对局冷却数组补到 58 项。
- `src/collection.js` 的 lineup 只显示已拥有的植物，packet 和 unitInfo 处理剪影和详情拦截，prizeBlock 展示首通多项奖励。`src/game.js`、`src/hud.js`、`src/units.js`、`src/quiz.js` 移除答题直接开卡路径。铲子由 game.js 的 render 切换样式，adventure.css 的 #game.digging 使用内嵌 SVG 光标，铲尖为点击位置。
- `tests/profile.test.cjs`、`tests/units.test.cjs`、`tests/ui.cjs`、`README.md`、根目录及 desktop 的 package.json 已更新。3.0 源码和安装版在 `backup`。此前菜单、学习和题库模块继续沿用。
- 成品为 `萌芽保卫战.html`、`dist/萌芽保卫战/萌芽保卫战.exe` 和 `dist/萌芽保卫战-安装版-x64.exe`。
- `.github/workflows/build-mobile.yml` 的 Android job 改为在 Windows runner 上直接查找并调用预装的 `sdkmanager.bat`，接受许可证后安装 `platform-tools`、`platforms;android-36` 和 `build-tools;36.0.0`，再写入 `ANDROID_SDK_ROOT`。移除了会请求不存在 `tools` 包的 `android-actions/setup-android@v3`。

## 3. 已运行验证与真实结果

- `node --test tests/profile.test.cjs tests/units.test.cjs` 共 20 项通过，含 58 项专属技能、首通、重玩及旧存档迁移。曾将通关 49 关后非初始卡数量误算为 51，已根据 43 普通加 9 隐藏修正为 52。
- `node scripts/build.cjs` 构建单文件 HTML 成功，225268 字节。
- `pwsh -NoProfile -File scripts/package.ps1` 退出码 0。全部 31 项测试通过，含固定随机种子的 50 关模拟。独立 Electron 测试通过剪影、图鉴、技能、铲除、地图全图及拖动定位、逐关驱雾、题库、复活、存档、多个屏幕尺寸。铲子测试原先固定等 100 毫秒偶发失败，现按实际刷新帧同步。曾在单独界面测试退出时出现 GPU 日志，最终完整打包复跑无此报错。
- 安装版解包 24 个文件与免安装版 SHA-256 逐个一致。未在用户正式目录执行安装或卸载。完整记录见 `.build/package-31.log`。截图在 `.build/screens`，包括 world1200.png、world-open.png、world-sakura.png、sealed.png 等。
- GitHub Actions Run #3（ID `52066311805`，提交 `d9830b2`）已于 2026-12-27 成功完成。Android job 运行在 Windows Server 2025，Gradle 输出 `BUILD SUCCESSFUL in 3m 54s`，生成 `萌芽保卫战-安卓-3.1.0-debug-sideload.apk`，日志 SHA-256 为 `0B6083366CBD74EA08C7C8FA4809238C17F7895761AE356C869AB5C2FC9AAEFE`，并成功上传 `android-apk` artifact（3,882,771 字节）。iOS job 同一 Run 也成功。
- 失败的 Run #2 已定位为 `android-actions/setup-android@v3` 请求不存在的 `tools` 包，日志为 `Warning: Failed to find package 'tools'`，退出码 1。该问题已由上述 workflow 改动解决。

## 4. 未完成事项与下一步第一条指令

本轮要求均完成，无待处理的测试失败。下次如需继续，请先读本文件及新需求所涉及的关键源文件。可执行 `pwsh -NoProfile -File tests/verify-package.ps1` 复核现有成品，或在 GitHub Actions 页面核对 Run #3 的 artifact。如有源码变动，再构建并运行完整打包验证。

## 5. 关键约束与已排雷结论

- 保持单线，不开子代理。不要接触用户真实存档或凭据。保存键仍是 sprout.garden.v2，存档结构 edition 为 4。HTML 由源码生成，不直接修改成品。
- 新档起始 5 株，每关首通都有奖励。第 5、10、15 关有普通和隐藏双奖励，后续首领关各奖励一株隐藏植物。全通后共 5 + 43 + 10 = 58 株。旧档保留已拥有的额外植物，不因新进度规则收回。
- 答题仍用于开下一关、主动技能、必杀、复活、练习和错题复习。内置题及本地家长题库继续兼容。桌面和浏览器存档互相独立。
- 选中铲子时优先处理草坪格，鼠标右键、Esc、再次点铲除或成功铲除都会取消。跨地图需要守住前图并答题，锁定区域上方不创建可越级点击的关卡节点。
- Android workflow 不能恢复 `android-actions/setup-android@v3` 的 `tools` 参数。Windows runner 自带 SDK 时，直接调用其 `cmdline-tools` 下的 `sdkmanager.bat` 已在 Run #3 验证成功。Run #3 还出现了 `setup-java@v4` 和 Node 20 兼容性 warning，但不影响构建或产物上传，未在本轮扩大修改范围。
