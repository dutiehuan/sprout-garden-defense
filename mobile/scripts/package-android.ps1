param([switch]$Offline)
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
$version = (Get-Content -LiteralPath "$mobileRoot/package.json" -Raw -Encoding UTF8 | ConvertFrom-Json).version
$page = Get-Content -LiteralPath "$projectRoot/萌芽保卫战.html" -Raw -Encoding UTF8
$versions = [regex]::Matches($page, '<meta name="application-version" content="([^"]*)">')
if ($versions.Count -ne 1 -or $versions[0].Groups[1].Value -cne $version) {
    throw "Expected web version $version. Run node scripts/build.cjs first."
}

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
if ($LASTEXITCODE -ne 0) { throw "Capacitor sync failed with exit code $LASTEXITCODE" }

$localProperties = Join-Path $mobileRoot 'android\local.properties'
"sdk.dir=$($sdkRoot.Replace('\', '\\'))" | Set-Content -Encoding ASCII $localProperties

Push-Location (Join-Path $mobileRoot 'android')
try {
    $options = @('--no-daemon', '--stacktrace')
    if ($Offline) { $options += '--offline' }
    & $gradle @options assembleDebug
    if ($LASTEXITCODE -ne 0) { throw "Gradle assembleDebug failed with exit code $LASTEXITCODE" }
} finally {
    Pop-Location
}

$apk = Join-Path $mobileRoot 'android\app\build\outputs\apk\debug\app-debug.apk'
if (-not (Test-Path $apk)) { throw "APK was not produced: $apk" }

New-Item -ItemType Directory -Force $outputRoot | Out-Null
$app = Get-Content -LiteralPath "$mobileRoot/capacitor.config.json" -Raw -Encoding UTF8 | ConvertFrom-Json
$meta = Get-Content -LiteralPath (Join-Path (Split-Path -Parent $apk) 'output-metadata.json') -Raw | ConvertFrom-Json
if ($meta.applicationId -cne $app.appId -or $meta.variantName -cne 'debug' -or
    $meta.elements.Count -ne 1 -or $meta.elements[0].versionName -cne $version -or
    $meta.elements[0].outputFile -cne (Split-Path -Leaf $apk)) { throw 'Gradle output metadata mismatch' }
$target = Join-Path $outputRoot "$($app.appName)-安卓-$version-debug-sideload.apk"
Copy-Item $apk $target -Force
$hash = (Get-FileHash $target -Algorithm SHA256).Hash
@{
    file = (Split-Path $target -Leaf)
    sha256 = $hash
    applicationId = $meta.applicationId
    versionName = $version
    versionCode = $meta.elements[0].versionCode
    buildType = 'debug'
} | ConvertTo-Json | Set-Content -Encoding UTF8 (Join-Path $outputRoot 'android-build.json')

Write-Output "APK: $target"
Write-Output "SHA-256: $hash"
