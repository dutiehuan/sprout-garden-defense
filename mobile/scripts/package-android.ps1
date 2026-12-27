$ErrorActionPreference = 'Stop'

$mobileRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$projectRoot = (Resolve-Path (Join-Path $mobileRoot '..')).Path
$cachedJdk = Join-Path $projectRoot '.build\mobile\jdk'
$cachedSdk = Join-Path $projectRoot '.build\mobile\sdk'
$cachedGradle = Join-Path $projectRoot '.build\mobile\gradle-8.14.3\bin\gradle.bat'
$jdkRoot = if (Test-Path $cachedJdk) { $cachedJdk } elseif ($env:JAVA_HOME) { $env:JAVA_HOME } else { $null }
$sdkRoot = if (Test-Path $cachedSdk) { $cachedSdk } elseif ($env:ANDROID_SDK_ROOT) { $env:ANDROID_SDK_ROOT } elseif ($env:ANDROID_HOME) { $env:ANDROID_HOME } else { $null }
$gradle = if (Test-Path $cachedGradle) { $cachedGradle } else { Join-Path $mobileRoot 'android\gradlew.bat' }
$outputRoot = Join-Path $projectRoot 'dist\mobile'

foreach ($required in @($jdkRoot, $sdkRoot, $gradle)) {
    if (-not (Test-Path $required)) { throw "Missing Android build dependency: $required" }
}

$env:JAVA_HOME = $jdkRoot
$env:ANDROID_SDK_ROOT = $sdkRoot
$env:ANDROID_HOME = $sdkRoot
$env:GRADLE_USER_HOME = Join-Path $projectRoot '.build\mobile\gradle-home'
$env:Path = "$jdkRoot\bin;$sdkRoot\platform-tools;$sdkRoot\build-tools\36.0.0;$env:Path"

Set-Location $mobileRoot
node scripts\prepare.cjs

$localProperties = Join-Path $mobileRoot 'android\local.properties'
"sdk.dir=$($sdkRoot.Replace('\', '\\'))" | Set-Content -Encoding ASCII $localProperties

Push-Location (Join-Path $mobileRoot 'android')
try {
    & $gradle --no-daemon --stacktrace assembleDebug
    if ($LASTEXITCODE -ne 0) { throw "Gradle assembleDebug failed with exit code $LASTEXITCODE" }
} finally {
    Pop-Location
}

$apk = Join-Path $mobileRoot 'android\app\build\outputs\apk\debug\app-debug.apk'
if (-not (Test-Path $apk)) { throw "APK was not produced: $apk" }

New-Item -ItemType Directory -Force $outputRoot | Out-Null
$target = Join-Path $outputRoot '萌芽保卫战-安卓-3.1.0-debug-sideload.apk'
Copy-Item $apk $target -Force
$hash = (Get-FileHash $target -Algorithm SHA256).Hash
@{
    file = (Split-Path $target -Leaf)
    sha256 = $hash
    applicationId = 'com.sproutgarden.defense'
    versionName = '3.1.0'
    versionCode = 30100
    buildType = 'debug'
} | ConvertTo-Json | Set-Content -Encoding UTF8 (Join-Path $outputRoot 'android-build.json')

Write-Output "APK: $target"
Write-Output "SHA-256: $hash"
