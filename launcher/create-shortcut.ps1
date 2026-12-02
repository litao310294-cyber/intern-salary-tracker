$appDir = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
$exePath = Join-Path $appDir "薪动打卡.exe"
$icoPath = Join-Path $appDir "launcher\app.ico"
$desktopPath = [Environment]::GetFolderPath("Desktop")
$oldShortcut = Join-Path $desktopPath "考勤算薪助手.lnk"
if (Test-Path $oldShortcut) { Remove-Item -Force $oldShortcut -ErrorAction SilentlyContinue }
$shortcutPath = Join-Path $desktopPath "薪动打卡.lnk"

$wsh = New-Object -ComObject WScript.Shell
$shortcut = $wsh.CreateShortcut($shortcutPath)
$shortcut.TargetPath = $exePath
$shortcut.WorkingDirectory = $appDir
$shortcut.IconLocation = $icoPath
$shortcut.Description = "薪动打卡 — AI 桌宠考勤算薪助手"
$shortcut.Save()

Write-Host "已在桌面成功创建快捷方式：$shortcutPath" -ForegroundColor Green
