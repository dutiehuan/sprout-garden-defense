$ErrorActionPreference='Stop'
$root=Split-Path -Parent $PSScriptRoot
$cache=Join-Path $root '.build'
$portable=Join-Path $root 'dist\萌芽保卫战'
$setup=Join-Path $root 'dist\萌芽保卫战-安装版-x64.exe'
$version=(Get-Content -LiteralPath "$root\desktop\package.json" -Raw | ConvertFrom-Json).version
if((Get-Item -LiteralPath $setup).VersionInfo.FileVersion -ne $version){throw "安装包版本不一致 $version"}
$verifyPath=Join-Path $cache ('verify-'+[guid]::NewGuid().ToString('N'))
New-Item -Path $verifyPath -ItemType Directory | Out-Null
$process=Start-Process -FilePath $setup -ArgumentList ('/EXTRACT="'+$verifyPath+'"') -WindowStyle Hidden -PassThru
if(!$process.WaitForExit(90000)){throw '安装包解包超时'}
if($process.ExitCode -ne 0){throw "安装包解包失败 $($process.ExitCode)"}
$expected=Get-ChildItem -LiteralPath $portable -Recurse -File | Where-Object Extension -ne '.log'
$actual=Get-ChildItem -LiteralPath $verifyPath -Recurse -File
if($actual.Count -ne $expected.Count){throw "安装包文件数量不符，解包目录 $verifyPath"}
foreach($file in $expected){
 $relative=[IO.Path]::GetRelativePath($portable,$file.FullName)
 $unpacked=Join-Path $verifyPath $relative
 if((Get-FileHash -LiteralPath $file.FullName).Hash -ne (Get-FileHash -LiteralPath $unpacked).Hash){throw "解包文件不一致 $relative"}
}
foreach($file in @('萌芽保卫战.html','desktop\main.cjs','desktop\package.json','assets\icon.ico')){
 $name=Split-Path -Leaf $file
 if((Get-FileHash -LiteralPath "$root\$file").Hash -ne (Get-FileHash -LiteralPath "$verifyPath\resources\app\$name").Hash){throw "打包内容过期 $name"}
}
Write-Output "PASS $version 安装包解包，$($actual.Count) 个文件 SHA-256 一致，游戏与源构建一致"
$verified=(Resolve-Path -LiteralPath $verifyPath).Path
if(($verified -eq $verifyPath) -and ((Split-Path -Parent $verified) -eq $cache) -and ((Split-Path -Leaf $verified) -match '^verify-[a-f0-9]{32}$')){
 Remove-Item -LiteralPath $verified -Recurse -Force
}
