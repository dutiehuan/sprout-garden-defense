# 萌芽保卫战移动端

这是 3.1.0 的 Capacitor 双端工程，应用包名为 `com.sproutgarden.defense`。

## 本地 Android 构建

在项目根目录运行：

```powershell
pwsh -NoProfile -File mobile/scripts/package-android.ps1
```

脚本会先把根目录的 `萌芽保卫战.html` 同步到 Android 和 iOS 工程，再用本机缓存或环境变量中的 JDK、Android SDK 与 Gradle 构建 Android debug APK。输出在 `dist/mobile/萌芽保卫战-安卓-3.1.0-debug-sideload.apk`，debug APK 已带调试签名，适合测试设备侧载。

## iOS 无签名 IPA

Windows 不能运行 Xcode，也不能创建 Apple provisioning profile。macOS 上可运行：

```bash
bash mobile/ios/build-unsigned-ipa.sh
```

该脚本会生成 `dist/mobile/萌芽保卫战-iOS-3.1.0-unsigned.ipa`。它是无签名包，需要在 AltStore、Sideloadly 或 Xcode 中使用有效的 Apple 账号签名后才能安装到真机。仓库里的 `.github/workflows/build-mobile.yml` 提供 macOS runner 的同样构建入口。

## 签名约束

项目不保存 Apple 证书、provisioning profile、Android 发布 keystore 或任何访问令牌。正式发布签名应通过本机安全存储或 GitHub Actions Secrets 注入。
