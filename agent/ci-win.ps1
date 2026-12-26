# CI: haqiqiy Windows'da o'rnatish, oyna, kirish va o'zi ulanish (soxta server bilan).
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path $PSScriptRoot)
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
function Shot($n) {
  $b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
  $i = New-Object System.Drawing.Bitmap $b.Width, $b.Height
  $g = [System.Drawing.Graphics]::FromImage($i); $g.CopyFromScreen(0, 0, 0, 0, $i.Size); $i.Save("$PWD\$n.png"); $g.Dispose(); $i.Dispose()
}
function Check($ok, $what) { if ($ok) { "OK  $what" } else { Shot 'fail'; throw "XATO: $what" } }
New-Item -ItemType Directory -Force site | Out-Null
Copy-Item *.html, *.js, *.css, *.json site; Copy-Item -Recurse icons, fonts, vendor site
New-Item -ItemType Directory -Force site/downloads | Out-Null; Copy-Item downloads/ads.txt site/downloads
(Get-Content site/app.js -Raw).Replace('https://fhfffabubxoqfwerawom.supabase.co', 'http://127.0.0.1:8123') | Set-Content site/app.js -Encoding utf8
$srv = Start-Process python -ArgumentList 'tests/desk_mock.py', 'site', '8123' -PassThru -NoNewWindow
Push-Location agent
$env:CGO_ENABLED = '0'
go build -trimpath -ldflags "-H=windowsgui -X main.AppURL=http://127.0.0.1:8123/ -X main.FunctionURL=http://127.0.0.1:8123/functions/v1/focusgate" -o ..\FocusGate-Setup.exe .
Pop-Location
$env:FOCUSGATE_DEV = '1'
$exe = "$env:LOCALAPPDATA\Programs\FocusGate\FocusGate.exe"; $dir = "$env:APPDATA\FocusGate"
Start-Process .\FocusGate-Setup.exe
Start-Sleep 14
Shot 'win1'
Check (Test-Path $exe) "o'rnatildi"
for ($i = 0; $i -lt 45 -and -not (Test-Path "$dir\desk.log"); $i++) { Start-Sleep 1 } # sekin mashinada oyna kechroq ochiladi
$log = Get-Content "$dir\desk.log" -Raw
Check ($log -match 'hello') 'oyna sahifa bilan gaplashdi'
$lnk = "$env:APPDATA\Microsoft\Windows\Start Menu\Programs\Timelatch.lnk"
for ($i = 0; $i -lt 20 -and -not (Test-Path $lnk); $i++) { Start-Sleep 1 }
Check (Test-Path "$env:APPDATA\Microsoft\Windows\Start Menu\Programs\Timelatch.lnk") 'Start menyusida yorliq'
$p = (Get-Content "$dir\local.json" | ConvertFrom-Json).port
# Google'dan qaytish: soxta kod oynaga boradi (PKCE kaliti tugma bosilganda yaratiladi — Enter bilan bosamiz)
Add-Type -MemberDefinition '[DllImport("user32.dll")] public static extern bool SetCursorPos(int x,int y); [DllImport("user32.dll")] public static extern void mouse_event(uint f,uint x,uint y,uint d,int e); [DllImport("user32.dll")] public static extern IntPtr FindWindow(string c,string t); [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h,int[] r); [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr h,uint m,IntPtr w,IntPtr l);' -Name U -Namespace W
$h = [W.U]::FindWindow('FocusGateWindow', [NullString]::Value); $r = New-Object int[] 4; [void][W.U]::GetWindowRect($h, $r); "oyna: $r"
Check ($h -ne [IntPtr]::Zero) 'oyna bor'
$env:PY = '1'
# Google tugmasi oynaning o'rtasidan ~65 px pastda
$x = [int](($r[0] + $r[2]) / 2); $y = [int](($r[1] + $r[3]) / 2 + 65)
[void][W.U]::SetCursorPos($x, $y); Start-Sleep 1; [W.U]::mouse_event(2, 0, 0, 0, 0); [W.U]::mouse_event(4, 0, 0, 0, 0)
Start-Sleep 4
Shot 'win2'
Check ((Get-Content "$dir\desk.log" -Raw) -match 'open') 'Google brauzerda ochildi'
Invoke-WebRequest "http://127.0.0.1:$p/focusgate/login?code=sinov-kod-12345" -UseBasicParsing | Out-Null
Start-Sleep 9
Check ((Get-Content "$dir\state.json" -Raw) -match '"token": *"a{64}"') "kompyuter o'zi ulandi"
$h = [W.U]::FindWindow('FocusGateWindow', [NullString]::Value)
[void][W.U]::PostMessage($h, 0x10, [IntPtr]::Zero, [IntPtr]::Zero); Start-Sleep 3
Check ([W.U]::FindWindow('FocusGateWindow', [NullString]::Value) -eq [IntPtr]::Zero) 'oyna yopildi'
Check (@(Get-Process FocusGate).Count -eq 1) 'dastur fonda qoldi'
Start-Process $exe -ArgumentList '--app'; Start-Sleep 7
Shot 'win3'
Check ([W.U]::FindWindow('FocusGateWindow', [NullString]::Value) -ne [IntPtr]::Zero) 'yorliq bosilganda oyna qaytdi'
Check (@(Get-Process FocusGate).Count -eq 2) 'ikkinchi nusxa ochilmadi'
# Reklama bloki: tizim proksi skripti (PAC) qo'yiladi, o'chirilganda olib tashlanadi
$reg = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Internet Settings'
function Pac { (Get-ItemProperty $reg).AutoConfigURL }
function Via($u) { pwsh -NoProfile -Command "`$x = [Net.Http.HttpClient]::DefaultProxy.GetProxy('$u'); if (`$x) { `$x.AbsoluteUri } else { 'DIRECT' }" }
Invoke-RestMethod http://127.0.0.1:8123/_cfg -Method Post -Body '{"ads":{"pc":true,"allow":["mgid.com"]}}' | Out-Null
for ($i = 0; $i -lt 100 -and -not (Pac); $i++) { Start-Sleep 1 }
"PAC: $(Pac)"; Check ((Pac) -match '^http://127\.0\.0\.1:\d+/focusgate/ads\.pac') 'reklama bloki yoqildi'
$a = Via 'https://an.yandex.ru/x'; $b = Via 'https://example.org/'; $c = Via 'https://www.mgid.com/'; "$a | $b | $c"
Check ($a -match '127\.0\.0\.1') 'reklama domeni to''sildi'; Check ("$b$c" -notmatch '127\.0\.0\.1') 'oddiy va istisno saytlar ochiq'
Invoke-RestMethod http://127.0.0.1:8123/_cfg -Method Post -Body '{"ads":{"pc":false}}' | Out-Null
for ($i = 0; $i -lt 100 -and (Pac); $i++) { Start-Sleep 1 }
Check (-not (Pac)) "o'chirilganda proksi tozalandi"
Stop-Process -Name FocusGate -Force; Stop-Process $srv
Stop-Process -Name msedge -Force -ErrorAction SilentlyContinue # Google tugmasi ochgan brauzer
