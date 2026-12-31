$ErrorActionPreference="Stop"
Set-Location $PSScriptRoot
$sdk="$env:LOCALAPPDATA\ledger-sdk"
if(!(Test-Path "$sdk\android-35\android.jar")){
 $alt="$env:LOCALAPPDATA\Packages\OpenAI.Codex_2p2nqsd0c76g0\LocalCache\Local\ledger-sdk"
 if(Test-Path "$alt\android-35\android.jar"){ $sdk=$alt }
}
$bt="$sdk\android-15"
$jar="$sdk\android-35\android.jar"
$env:JAVA_HOME=Split-Path (Split-Path (Get-Command javac.exe).Source)
function Invoke-BuildStage($exe) {
 & $exe @args
 if($LASTEXITCODE -ne 0){throw "$exe failed"}
}
$dir=Join-Path $env:TEMP ("ledger-"+[guid]::NewGuid())
New-Item -Type Directory "$dir\classes","$dir\test" | Out-Null
Invoke-BuildStage javac -encoding UTF-8 -d "$dir\test" Rules.java test/Checks.java
Invoke-BuildStage java -ea -cp "$dir\test" cn.crestkit.ledger.Checks
Invoke-BuildStage javac -encoding UTF-8 --release 8 -cp $jar -d "$dir\classes" Rules.java Main.java Listener.java
Invoke-BuildStage jar cf "$dir\app.jar" -C "$dir\classes" .
Invoke-BuildStage "$bt\d8.bat" --min-api 27 --lib $jar --output $dir "$dir\app.jar"
Invoke-BuildStage "$bt\aapt2.exe" compile --dir res -o "$dir\res.zip"
Invoke-BuildStage "$bt\aapt2.exe" link -I $jar --manifest AndroidManifest.xml -o "$dir\app.apk" "$dir\res.zip"
Invoke-BuildStage jar uf "$dir\app.apk" -C $dir classes.dex
Invoke-BuildStage "$bt\zipalign.exe" -f 4 "$dir\app.apk" "$dir\aligned.apk"
$key="$sdk\ledger-debug.jks"
if(!(Test-Path $key)){
 Invoke-BuildStage keytool -genkeypair -keystore $key -storepass android -keypass android -alias androiddebugkey -keyalg RSA -keysize 2048 -validity 3650 -dname "CN=Ledger Local Test"
}
Invoke-BuildStage "$bt\apksigner.bat" sign --ks $key --ks-pass pass:android --out "$dir\test.apk" "$dir\aligned.apk"
Invoke-BuildStage "$bt\apksigner.bat" verify --verbose "$dir\test.apk"
Copy-Item "$dir\test.apk" ledger-test.apk -Force
Copy-Item "$dir\test.apk" "..\public\ledger-android.apk" -Force
Remove-Item $dir -Recurse -Force -ErrorAction SilentlyContinue
