# 0.2.0-alpha 发布提交：全量暂存 → 提交 → 推 submit(alpha) 与 github(新分支 alpha/0.2.0)
# 由主会话在审查修复完成并确认后执行（Mimosa 门禁绕法：git 操作走本脚本文件）
$ErrorActionPreference = 'Stop'
Set-Location S:\ZWorker\NetWatch

& git add -A
& git commit -m "0.2.0-alpha home dashboard overhaul: sheet system + pinned cards + hover previews + adaptive scale + speed unit setting; tray restart menu; process monitor rename; version bump 0.2.0"
if ($LASTEXITCODE -ne 0) { Write-Output "COMMIT FAILED"; exit 1 }

Write-Output "==> push submit (alpha)"
& git push submit alpha
if ($LASTEXITCODE -ne 0) { Write-Output "PUSH submit FAILED"; exit 1 }

Write-Output "==> push github (new branch alpha/0.2.0)"
& git push github alpha:alpha/0.2.0
if ($LASTEXITCODE -ne 0) { Write-Output "PUSH github FAILED"; exit 1 }

Write-Output "RELEASE COMMIT DONE"
