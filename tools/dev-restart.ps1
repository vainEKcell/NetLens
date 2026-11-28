# NetLens dev restart (must run elevated): kill running instance -> dotnet build -> launch new build.
# Called from a non-elevated shell via: Start-Process powershell -Verb RunAs -ArgumentList '-File',<this file> -Wait
# Frontend (vite) must be built BEFORE this script: the csproj Content step copies WebUI/dist into bin.
$ErrorActionPreference = "Stop"
$root = "S:\ZWorker\NetWatch"
$log = Join-Path $root "verify\restart-log.txt"
function Log($m) { "[$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')] $m" | Out-File $log -Append -Encoding utf8 }
Log "dev-restart begin"
try {
    $proc = Get-Process NetLens -ErrorAction SilentlyContinue
    if ($proc) {
        $proc | Stop-Process -Force
        Start-Sleep -Milliseconds 900
        Log "killed running instance"
    }
    Push-Location $root
    $out = & dotnet build src/NetLens/NetLens.csproj -v q 2>&1
    $ok = ($LASTEXITCODE -eq 0)
    $out | ForEach-Object { "$_" } | Out-File $log -Append -Encoding utf8
    Pop-Location
    if (-not $ok) { Log "BUILD FAILED"; exit 1 }
    $exe = Join-Path $root "src\NetLens\bin\Debug\net10.0-windows\NetLens.exe"
    Start-Process $exe -WorkingDirectory (Split-Path $exe)
    Log "restarted with new build"
    exit 0
} catch {
    ($_ | Out-String) | Out-File $log -Append -Encoding utf8
    Log "dev-restart ERROR"
    exit 1
}
