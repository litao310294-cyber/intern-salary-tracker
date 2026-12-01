$ErrorActionPreference = "Stop"
$appDir = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
Set-Location $appDir

Write-Host "[1/2] Generating app.ico..." -ForegroundColor Cyan
node "launcher\make-icon.js"

Write-Host "[2/2] Compiling native Windows launcher and floating capsule..." -ForegroundColor Cyan
$fw = "C:\Windows\Microsoft.NET\Framework64\v4.0.30319"
$csc = Join-Path $fw "csc.exe"

& $csc /nologo /target:winexe `
  /r:"$fw\WPF\PresentationFramework.dll" `
  /r:"$fw\WPF\PresentationCore.dll" `
  /r:"$fw\WPF\WindowsBase.dll" `
  /r:"$fw\System.Xaml.dll" `
  /r:"$fw\System.Web.Extensions.dll" `
  /win32icon:"launcher\app.ico" `
  /out:"考勤算薪助手.exe" `
  "launcher\Program.cs"

if ($LASTEXITCODE -ne 0) {
    throw "csc.exe compilation failed with exit code $LASTEXITCODE"
}

Write-Host "Build completed successfully: $(Join-Path $appDir '考勤算薪助手.exe')" -ForegroundColor Green
