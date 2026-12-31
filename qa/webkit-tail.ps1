# Additional WebKit measurements only. Never write to a release group.
param([string]$Archive = '.build/sprout-1727')
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path $PSScriptRoot -Parent)
$dir = (Resolve-Path -LiteralPath $Archive).Path
$entry = '萌芽保卫战.html'
$pair = Get-Content -Raw -LiteralPath "$dir/pair.json" | ConvertFrom-Json
$base = "$dir/baseline/$entry"
$candidate = "$dir/ipa.html"
$out = "$dir/webkit-tail"
$env:NODE_PATH = (Resolve-Path .build/webkit-check/node_modules).Path
$env:PLAYWRIGHT_BROWSERS_PATH = (Resolve-Path .build/webkit-check/browsers).Path
function Assert-SampleInputs {
    if ((Get-FileHash -LiteralPath $base).Hash -ne $pair.previous -or
        (Get-FileHash -LiteralPath $entry).Hash -ne $pair.current -or
        (Get-FileHash -LiteralPath $candidate).Hash -ne $pair.current -or
        $pair.previous -eq $pair.current) { throw 'Wrong HTML pair' }
    foreach ($group in 'unit','windows','mobile','gallery-chromium','gallery-webkit','dense-chromium','dense-webkit','arena','input','sound','map','electron','perf') {
        if ((Get-Content -Raw -LiteralPath "$dir/$group.done").Trim() -ne $pair.current) {
            throw "Wrong build for $group"
        }
    }
    $busy = Get-CimInstance Win32_Process -Filter "Name='node.exe' OR Name='pwsh.exe' OR Name='powershell.exe'" |
        Where-Object { $_.ProcessId -ne $PID -and $_.CommandLine -match '(?:[\\/\s"])(?:run\.ps1|extra\.ps1|measure\.ps1|battle-render\.cjs|accept\.cjs)(?:[\s"]|$)' }
    if ($busy) { throw 'Another sampler or suite is active' }
}
Assert-SampleInputs
$source = Get-Content -Raw -LiteralPath "$dir/release-webkit/battle.json" | ConvertFrom-Json -Depth 30
if ($source.builds[0].sha256 -ne $pair.previous -or $source.builds[1].sha256 -ne $pair.current -or
    $source.scenario -ne 'crossing' -or $source.errors.Count) { throw 'Original record mismatch' }
if (!(Test-Path -LiteralPath $out)) { New-Item -ItemType Directory -Path $out | Out-Null }
foreach ($order in 'previous-first','current-first') {
    $path = "$out/$order"
    if (Test-Path -LiteralPath $path) {
        if (!(Test-Path -LiteralPath "$path/battle.json")) { throw "Preserve partial sample $path for inspection" }
        Write-Output "Retaining $order for offline verification"
        continue
    }
    Assert-SampleInputs
    New-Item -ItemType Directory -Path $path | Out-Null
    $start = Get-Date
    "$order start $($start.ToString('o'))" | Tee-Object -FilePath "$out/jobs.log" -Append
    node tests/battle-render.cjs webkit $path $base $candidate 6 total crossing $order *> "$path/sampler.log"
    $code = $LASTEXITCODE
    "$order exit $code $((Get-Date).ToString('o'))" | Tee-Object -FilePath "$out/jobs.log" -Append
    if ($code) { throw "Sampling failed for $order" }
    Assert-SampleInputs
}
python -B -X utf8 qa/webkit_tail.py $dir
if ($LASTEXITCODE) { throw 'Offline audit failed' }
