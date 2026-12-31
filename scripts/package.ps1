param([switch]$AppOnly,[switch]$SkipTests,[switch]$ReuseRuntime)
$ErrorActionPreference="Stop"
Set-Location -LiteralPath (Split-Path -Parent $PSScriptRoot)
$root = (Get-Location).Path
$cache = Join-Path $root '.build'
$out = Join-Path $root 'dist\萌芽保卫战'
$resources = Join-Path $out 'resources\app'
$runtime = Join-Path $cache 'electron'
$desktop = Get-Content -LiteralPath 'desktop\package.json' -Raw | ConvertFrom-Json
$project = Get-Content -LiteralPath 'package.json' -Raw | ConvertFrom-Json
$appVersion = $desktop.version
if($appVersion -ne $project.version -or $desktop.productName -cne $project.productName){throw '桌面版和工程名称或版本不一致'}
New-Item -ItemType Directory -Path $cache,$out,$resources,"$out\locales" -Force | Out-Null
function Get-VerifiedArtifact([string]$Name,[string]$Url,[string]$Digest) {
  $target = Join-Path $cache $Name
  if (!(Test-Path -LiteralPath $target)) {
    curl.exe -fsSL --retry 2 --max-time 300 $Url -o $target
    if ($LASTEXITCODE) {throw "下载失败 $Name"}
  }
  if ((Get-FileHash -LiteralPath $target).Hash -ne $Digest) {throw "校验失败 $Name"}
}
function Expand-BuildTool([string]$Name,[string]$Dir) {
  $to=Join-Path $cache $Dir
  New-Item -ItemType Directory -Path $to -Force | Out-Null
  tar.exe -xf (Join-Path $cache $Name) -C $to
  if($LASTEXITCODE){throw "解压失败 $Name"}
}
node scripts/build.cjs
if($LASTEXITCODE){throw "编译未通过"}
Get-VerifiedArtifact 'electron.zip' 'https://github.com/electron/electron/releases/download/v45.8.2/electron-v45.8.2-win32-x64.zip' '995589212D0DACEB6E37E828DCC565765C343ABA9BF2B7ACBC4F912C8B1BE3B3'
Get-VerifiedArtifact 'rcedit.exe' 'https://github.com/electron/rcedit/releases/download/v2.0.0/rcedit-x64.exe' '3E7801DB1A5EDBEC91B49A24A094AAD776CB4515488EA5A4CA2289C400EADE2A'
# A running UI test holds the executable and its DLLs open on Windows.
# Select a separate extraction directory before tar can partially update it.
if (Get-Process -Name electron -ErrorAction SilentlyContinue | Where-Object { $_.Path -eq "$runtime\electron.exe" }) {
  $runtime = Join-Path $cache 'electron-packaging'
  Write-Output '已有测试正在使用 Electron，打包改用独立目录'
}
Expand-BuildTool 'electron.zip' (Split-Path -Leaf $runtime)
if(!$SkipTests){
  # Let Node write TAP as UTF-8 without PowerShell decoding the native streams.
  node --test --test-concurrency=1 --test-reporter=tap "--test-reporter-destination=$cache\unit.log" 'tests/*.test.cjs' > "$cache\unit.stdout.log" 2> "$cache\unit.err"
  if($LASTEXITCODE){throw '单元测试失败，请查看 .build/unit.log 和 .build/unit.err'}
  $test=Start-Process -FilePath "$runtime\electron.exe" -ArgumentList 'tests/ui.cjs' -WindowStyle Hidden -RedirectStandardOutput "$cache\ui.stdout.log" -RedirectStandardError "$cache\ui.err" -PassThru
  if(!$test.WaitForExit(180000)){throw 'Electron 测试超时，请查看 .build/ui.log 和 .build/ui.err'}
  if($test.ExitCode -ne 0){throw 'Electron 集成测试未通过，请查看 .build/ui.log 和 .build/ui.err'}
}
$exe=Join-Path $out '萌芽保卫战.exe'
if($ReuseRuntime -and (Test-Path -LiteralPath $exe)){
  $info = (Get-Item -LiteralPath $exe).VersionInfo
  if($info.ProductName -cne $desktop.productName -or $info.FileDescription -cne $desktop.productName){
    Write-Output '桌面程序的名称已变化，重新写入版本信息'
    $ReuseRuntime = $false
  }
}
if(!$ReuseRuntime) {
Get-ChildItem -LiteralPath $runtime -File | Where-Object { $_.Name -ne 'electron.exe' -and $_.Extension -ne '.log' } | Copy-Item -Destination $out -Force
Copy-Item -LiteralPath "$runtime\electron.exe" -Destination $exe -Force
foreach ($lang in @('en-US','zh-CN','zh-TW')){
 Copy-Item -LiteralPath "$runtime\locales\$lang.pak" -Destination "$out\locales" -Force
}
& "$cache\rcedit.exe" $exe --set-icon assets\icon.ico --set-version-string ProductName $desktop.productName --set-version-string FileDescription $desktop.productName --set-version-string OriginalFilename '萌芽保卫战.exe' --set-version-string InternalName SproutGarden --set-version-string CompanyName $desktop.productName --set-file-version $appVersion --set-product-version $appVersion
if($LASTEXITCODE){throw '写入 exe 图标及版本失败'}
} elseif(!(Test-Path -LiteralPath $exe) -or (Get-Content "$out\version" -Raw).Trim() -ne '45.8.2') {
  throw '需要已构建的 45.8.2 桌面环境'
}
if((Get-Item -LiteralPath $exe).VersionInfo.ProductVersion -notin @($appVersion,"$appVersion.0")){throw 'exe 版本不一致，请重新构建桌面环境'}
Copy-Item -LiteralPath '萌芽保卫战.html','desktop\main.cjs','desktop\package.json','assets\icon.ico' -Destination $resources -Force
if($AppOnly){return}
Get-VerifiedArtifact 'nsis.7z' 'https://github.com/electron-userland/electron-builder-binaries/releases/download/nsis-3.0.4.1/nsis-3.0.4.1.7z' '9877DF902530F96357D13A7A31AE2B9DF67F48B11FFC9A1700A7C961574EC5FA'
Expand-BuildTool 'nsis.7z' 'nsis'
# Only uninstall files included in this version. Leave saved study data in AppData.
$manifest=Get-ChildItem -LiteralPath $out -File -Recurse | Where-Object Extension -ne '.log' | ForEach-Object { 'Delete "$INSTDIR\' + [IO.Path]::GetRelativePath($out,$_.FullName) + '"' }
$manifest+=Get-ChildItem -LiteralPath $out -Directory -Recurse | Sort-Object FullName -Descending | ForEach-Object { 'RMDir "$INSTDIR\' + [IO.Path]::GetRelativePath($out,$_.FullName) + '"' }
$manifest | Set-Content -LiteralPath "$cache\uninstall-files.nsh" -Encoding utf8BOM
& "$cache\nsis\Bin\makensis.exe" /INPUTCHARSET UTF8 /V2 "/DAPP_VERSION=$appVersion" desktop\setup.nsi
if($LASTEXITCODE){throw '安装版构建失败'}
if(!$SkipTests){& "$root\tests\verify-package.ps1" > "$cache\verify-package.log"}
Get-FileHash -LiteralPath 'dist\萌芽保卫战-安装版-x64.exe',$exe
