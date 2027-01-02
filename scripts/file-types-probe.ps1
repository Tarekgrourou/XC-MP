# Temporary, see file-types-probe.yml. Installs XC-MP for real: GitHub Actions only.
param([string]$Part)
if ($env:GITHUB_ACTIONS -ne 'true') { throw 'Only for GitHub Actions.' }
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
using System; using System.Runtime.InteropServices; using System.Text;
public static class A {
  [DllImport("shlwapi.dll", CharSet = CharSet.Unicode)] static extern int AssocQueryStringW(int f, int s, string a, string e, StringBuilder o, ref int n);
  [DllImport("shell32.dll")] public static extern void SHChangeNotify(int e, int f, IntPtr a, IntPtr b);
  public static string Q(string a, int s) { int n = 1024; var b = new StringBuilder(n); return AssocQueryStringW(0, s, a, null, b, ref n) == 0 ? b.ToString() : "(none)"; }
}
'@
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes, System.Windows.Forms, System.Drawing
$old = (Get-Item installers/installer-old/*.exe).FullName; $new = (Get-Item installers/installer-new/*.exe).FullName
$classes = 'HKCU:\Software\Classes'
New-Item shots -ItemType Directory -Force | Out-Null
function Setup($exe) { Start-Process $exe '/S' -Wait; Start-Sleep 2 }
function Default-Class($ext, $value) { if (-not (Test-Path "$classes\.$ext")) { New-Item "$classes\.$ext" | Out-Null }; Set-Item "$classes\.$ext" -Value $value }
function Listed($ext) { $k = "$classes\.$ext\OpenWithProgids"; if (Test-Path $k) { (Get-Item $k).GetValueNames() -join ',' } }
function Choice($ext) { $k = "HKCU:\Software\Microsoft\Windows\CurrentVersion\Explorer\FileExts\.$ext\UserChoice"; if (Test-Path $k) { (Get-ItemProperty $k).ProgId } else { '-' } }
function Say($what, $ext) {
  [A]::SHChangeNotify(0x08000000, 0, [IntPtr]::Zero, [IntPtr]::Zero); Start-Sleep -Milliseconds 700
  Write-Host ("{0,-46} .{1,-5} choice={2,-22} listed={3,-24} -> {4}" -f $what, $ext, (Choice $ext), (Listed $ext), [A]::Q(".$ext", 1))
}
function Shot($name) {
  $b = [Windows.Forms.SystemInformation]::VirtualScreen; $i = New-Object Drawing.Bitmap $b.Width, $b.Height
  $g = [Drawing.Graphics]::FromImage($i); $g.CopyFromScreen($b.Location, [Drawing.Point]::Empty, $b.Size); $i.Save("$PWD\shots\$name.png"); $g.Dispose(); $i.Dispose()
}

if ($Part -eq 'registry') {
  Setup $old
  Default-Class ogg 'XCMP.Audio'; Say '1.4.0, own class Audio' ogg
  $k = "$classes\.ogg\OpenWithProgids"
  New-ItemProperty $k 'XCMP.ogg' -Value '' -Force | Out-Null; Say 'listed both, XCMP.ogg not registered' ogg
  Remove-ItemProperty $k 'XCMP.ogg'; Say 'back to Audio only' ogg
  Remove-ItemProperty $k 'XCMP.Audio'; Say 'nothing listed' ogg
  New-ItemProperty $k 'XCMP.Audio' -Value '' -Force | Out-Null; Say 'Audio listed again' ogg
  Setup $new; Say 'updated: ogg only' ogg
  New-ItemProperty $k 'XCMP.Audio' -Value '' -Force | Out-Null; Say 'updated: both' ogg
  Remove-ItemProperty $k 'XCMP.ogg'; Say 'updated: Audio only' ogg
  New-ItemProperty $k 'XCMP.ogg' -Value '' -Force | Out-Null; Remove-ItemProperty $k 'XCMP.Audio'; Default-Class ogg 'XCMP.ogg'; Say 'updated: ogg only, own class ogg' ogg
  exit 0
}

Add-Type -TypeDefinition @"
using System; using System.Runtime.InteropServices;
public static class M { [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y); [DllImport("user32.dll")] public static extern void mouse_event(int f, int x, int y, int d, IntPtr e); }
"@
$auto = [Windows.Automation.AutomationElement]; $all = [Windows.Automation.Condition]::TrueCondition
function Windows-Now { $auto::RootElement.FindAll('Children', $all) | Where-Object { $_.Current.ClassName -notmatch 'Shell_TrayWnd|Progman|CASCADIA' -and $_.Current.Name -ne 'System Properties' } }
function Dump($w) { foreach ($e in $w.FindAll('Descendants', $all)) { $d = $e.Current; Write-Host "   $($d.ControlType.ProgrammaticName) '$($d.Name)' id=$($d.AutomationId) enabled=$($d.IsEnabled) $($d.BoundingRectangle)" } }
function Click($e) { $r = $e.Current.BoundingRectangle; [M]::SetCursorPos([int]($r.X + $r.Width / 2), [int]($r.Y + $r.Height / 2)) | Out-Null; Start-Sleep -Milliseconds 300; [M]::mouse_event(2, 0, 0, 0, [IntPtr]::Zero); [M]::mouse_event(4, 0, 0, 0, [IntPtr]::Zero); Start-Sleep 1 }
function Find($w, $name) { foreach ($e in $w.FindAll('Descendants', $all)) { if ($e.Current.Name -match $name -and -not $e.Current.BoundingRectangle.IsEmpty) { return $e } } }
# as a person: Open with, XC-MP, Always
function Choose($ext, $tag) {
  $f = "$env:RUNNER_TEMP\song.$ext"; Set-Content $f 'not music'
  Start-Process rundll32.exe "shell32.dll,OpenAs_RunDLL $f"
  $w = $null; foreach ($i in 1..20) { Start-Sleep -Milliseconds 500; $w = Windows-Now | Select-Object -First 1; if ($w) { break } }
  Start-Sleep 2; Shot "$tag-$ext-1"
  if (-not $w) { Write-Host "ok    (no window for .$ext)"; return }
  Write-Host "WINDOW '$($w.Current.Name)' $($w.Current.ClassName) $((Get-Process -Id $w.Current.ProcessId).Name)"; Dump $w
  $x = Find $w '^XC-MP'; if ($x) { Click $x }; Shot "$tag-$ext-2"
  $b = Find $w '^(Always|Set default)'; if ($b) { Click $b } else { Write-Host 'FAIL  no Always button' }
  Start-Sleep 2; Shot "$tag-$ext-3"
  Get-Process xcmp, OpenWith -ErrorAction Ignore | Stop-Process -Force; Start-Sleep 1
}
function Opens($ext) {
  $f = "$env:RUNNER_TEMP\song.$ext"; Start-Process explorer.exe "`"$f`""; $l = $null
  foreach ($i in 1..24) { $l = (Get-CimInstance Win32_Process -Filter "Name='xcmp.exe'").CommandLine; if ($l) { break }; Start-Sleep -Milliseconds 250 }
  Write-Host "ok    double click .$ext : $(if ($l) { $l } else { 'NOT XC-MP: ' + ((Windows-Now | ForEach-Object { $_.Current.Name + ' / ' + (Get-Process -Id $_.Current.ProcessId).Name }) -join '; ') })"
  Shot "opens-$ext-$((Get-ChildItem shots).Count)"
  Get-Process xcmp, OpenWith, wmplayer, setup_wm -ErrorAction Ignore | Stop-Process -Force; Start-Sleep 1
}
Setup $old
foreach ($e in 'flac', 'ogg') { Choose $e 'old'; Say '1.4.0, chosen in the window' $e; Opens $e }
Setup $new
foreach ($e in 'flac', 'ogg') { Say 'updated' $e; Write-Host "ok    icon .$e $([A]::Q(".$e", 15))"; Opens $e }
foreach ($e in 'flac', 'ogg') { Choose $e 'new'; Say 'updated, chosen again' $e; Write-Host "ok    icon .$e $([A]::Q(".$e", 15))"; Opens $e }
