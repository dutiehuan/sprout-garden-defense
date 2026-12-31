$ErrorActionPreference='Stop'
$root=Split-Path -Parent $PSScriptRoot
$cache=Join-Path $root '.build'
$portable=Join-Path $root 'dist\萌芽保卫战'
$setup=Join-Path $root 'dist\萌芽保卫战-安装版-x64.exe'
$project=Get-Content -LiteralPath "$root\package.json" -Raw | ConvertFrom-Json
$version=$project.version
$product=$project.productName
$exe=Join-Path $portable "$product.exe"
foreach($path in @($setup,$exe)){
 $info=(Get-Item -LiteralPath $path).VersionInfo
 $description=if($path -eq $setup){"$product 安装程序"}else{$product}
 if($info.FileVersion -ne $version){throw "版本不一致 $path"}
 if($info.ProductName -cne $product -or $info.FileDescription -cne $description -or
    $info.OriginalFilename -cne (Split-Path -Leaf $path)){throw "程序名称或文件说明不一致 $path"}
}
Write-Output "PASS $product 安装包和便携版产品名称、说明、原始文件名和版本一致"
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
