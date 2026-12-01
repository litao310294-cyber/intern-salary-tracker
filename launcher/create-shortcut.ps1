$appDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$exePath = Join-Path $appDir "考勤算薪助手.exe"
$icoPath = Join-Path $appDir "launcher\app.ico"
$desktopPath = [Environment]::GetFolderPath("Desktop")
$shortcutPath = Join-Path $desktopPath "考勤算薪助手.lnk"

$wsh = New-Object -ComObject WScript.Shell
$shortcut = $wsh.CreateShortcut($shortcutPath)
$shortcut.TargetPath = $exePath
$shortcut.WorkingDirectory = $appDir
$shortcut.IconLocation = $icoPath
$shortcut.Description = "本地考勤打卡与工资花销计算助手"
$shortcut.Save()

Write-Host "已在桌面成功创建快捷方式：$shortcutPath" -ForegroundColor Green
