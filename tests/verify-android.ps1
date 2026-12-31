# Check the shipping debug APK without installing it or changing any device.
#Requires -Version 7.0
$ErrorActionPreference = 'Stop'
# The release checker reads a UTF-8 pipe, even on a GBK Windows console.
# Set this before aapt2 runs so its saved encoding also restores UTF-8.
if ([Console]::IsOutputRedirected) {
    [Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
}
$root = Split-Path -Parent $PSScriptRoot
$cache = Join-Path $root '.build/mobile'
$dist = Join-Path $root 'dist/mobile'

function Read-ProjectJson($path) {
    Get-Content -LiteralPath (Join-Path $root $path) -Raw -Encoding UTF8 | ConvertFrom-Json
}

function Get-GradleValue($source, $name) {
    $values = [regex]::Matches($source, '(?m)^\s*' + $name + '\s+(?:=\s*)?"?([\w.]+)"?\s*$')
    if ($values.Count -ne 1) { throw "Expected one Gradle value for $name" }
    $values[0].Groups[1].Value
}

$app = Read-ProjectJson 'mobile/capacitor.config.json'
$project = Read-ProjectJson 'package.json'
$version = $project.version
if ($app.appName -cne $project.productName) { throw 'Android display name mismatch' }
$gradle = Get-Content -LiteralPath "$root/mobile/android/app/build.gradle" -Raw -Encoding UTF8
$variables = Get-Content -LiteralPath "$root/mobile/android/variables.gradle" -Raw -Encoding UTF8
$id = Get-GradleValue $gradle 'applicationId'
$code = Get-GradleValue $gradle 'versionCode'
$min = Get-GradleValue $variables 'minSdkVersion'
$target = Get-GradleValue $variables 'targetSdkVersion'
$compile = Get-GradleValue $variables 'compileSdkVersion'
$tools = Get-GradleValue $gradle 'buildToolsVersion'
if ($app.appId -cne $id -or (Get-GradleValue $gradle 'versionName') -cne $version -or
    (Read-ProjectJson 'mobile/package.json').version -cne $version) {
    throw 'Android project ID or version mismatch'
}
$name = "$($app.appName)-安卓-$version-debug-sideload.apk"
$apk = Join-Path $dist $name
$meta = Read-ProjectJson 'dist/mobile/android-build.json'
if ($meta.file -cne $name -or $meta.applicationId -cne $id -or $meta.versionName -cne $version -or
    $meta.versionCode -ne [int]$code -or $meta.buildType -cne 'debug') {
    throw 'Android build metadata mismatch'
}
$hash = (Get-FileHash -LiteralPath $apk -Algorithm SHA256).Hash
if ($hash -ne $meta.sha256) { throw 'APK SHA-256 mismatch' }

$jdk = if (Test-Path "$cache/jdk") { "$cache/jdk" } else { $env:JAVA_HOME }
$sdk = if (Test-Path "$cache/sdk") { "$cache/sdk" } else { $env:ANDROID_SDK_ROOT ?? $env:ANDROID_HOME }
$java = "$jdk/bin/java.exe"
$signer = "$sdk/build-tools/$tools/lib/apksigner.jar"
$aapt = "$sdk/build-tools/$tools/aapt2.exe"
foreach ($file in @($java, $signer, $aapt)) {
    if (-not (Test-Path -LiteralPath $file -PathType Leaf)) { throw "Missing $(Split-Path -Leaf $file). Check JDK and Android build-tools $tools." }
}

# Pass only a relative ASCII name to SDK tools that mishandle non-ASCII paths.
$temp = Join-Path $root ('.build/verify-android-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $temp | Out-Null
Push-Location -LiteralPath $temp
try {
    Copy-Item -LiteralPath $apk -Destination 'check.apk'
    if ((Get-FileHash -LiteralPath 'check.apk' -Algorithm SHA256).Hash -ne $hash) { throw 'APK copy mismatch' }
    $signature = @(& $java -jar $signer verify --verbose check.apk 2>&1)
    if ($LASTEXITCODE -ne 0 -or !($signature -cmatch '^Verified using v2 scheme .*: true$')) {
        throw 'APK v2 signature verification failed'
    }
    $previousEncoding = [Console]::OutputEncoding
    try {
        [Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
        $manifest = @(& $aapt dump badging check.apk 2>&1)
    } finally {
        [Console]::OutputEncoding = $previousEncoding
    }
    if ($LASTEXITCODE -ne 0) { throw 'aapt2 could not read the APK manifest' }
    $package = $manifest -cmatch '^package: '
    if ($package.Count -ne 1 -or !$package[0].Contains("name='$id' versionCode='$code' versionName='$version'") -or
        !$package[0].Contains("compileSdkVersion='$compile'")) { throw 'APK package, version or compile SDK mismatch' }
    if (!($manifest -cmatch "^(?:minSdkVersion|sdkVersion):'$min'$") -or
        !($manifest -ccontains "targetSdkVersion:'$target'")) { throw 'APK minimum or target SDK mismatch' }
    if (!($manifest -ccontains 'application-debuggable')) { throw 'APK is not debuggable' }
    $labels = @($manifest -cmatch '^application-label[^:]*:')
    $label = [regex]::Escape($app.appName)
    if (!($labels -ccontains "application-label:'$($app.appName)'") -or
        ($labels -cnotmatch "^application-label[^:]*:'$label'$")) {
        throw 'APK application label mismatch'
    }
    $launcher = @($manifest -cmatch '^launchable-activity:')
    if ($launcher.Count -ne 1 -or $launcher[0] -cnotmatch "^launchable-activity: name='$([regex]::Escape($id))\.MainActivity'\s+label='$label'") {
        throw 'APK launcher or launcher label mismatch'
    }
    Write-Output "PASS $($labels.Count) application labels and launcher label: $($app.appName)"
    Write-Output "PASS $id $version ($code) debug, SDK min $min target $target compile $compile, MainActivity, v2 signature, SHA-256 $hash"
} finally {
    Pop-Location
    $copy = Join-Path $temp 'check.apk'
    if (Test-Path -LiteralPath $copy) { Remove-Item -LiteralPath $copy -Force }
    [IO.Directory]::Delete($temp)
}
