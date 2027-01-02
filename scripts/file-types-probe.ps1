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
Add-Type -AssemblyName WindowsBase, UIAutomationClient, UIAutomationTypes, System.Windows.Forms, System.Drawing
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
function Opens($ext) {
  $f = "$env:RUNNER_TEMP\song.$ext"; Start-Process explorer.exe "`"$f`""; $l = $null
  foreach ($i in 1..24) { $l = (Get-CimInstance Win32_Process -Filter "Name='xcmp.exe'").CommandLine; if ($l) { break }; Start-Sleep -Milliseconds 250 }
  Write-Host "ok    double click .$ext : $(if ($l) { $l } else { 'NOT XC-MP: ' + ((Windows-Now | ForEach-Object { $_.Current.Name + ' / ' + (Get-Process -Id $_.Current.ProcessId).Name }) -join '; ') })"
  Shot "opens-$ext-$((Get-ChildItem shots).Count)"
  Get-Process xcmp, OpenWith, wmplayer, setup_wm -ErrorAction Ignore | Stop-Process -Force; Start-Sleep 1
}
Add-Type -TypeDefinition @"
using System; using System.Runtime.InteropServices; using System.Threading;
public static class O {
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] public struct I { public string file; public string cls; public int flags; }
  [DllImport("shell32.dll", CharSet = CharSet.Unicode)] static extern int SHOpenWithDialog(IntPtr h, ref I i);
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct X { public int cb; public int mask; public IntPtr h; public string verb; public string file; public string pars; public string dir; public int show; public IntPtr inst; public IntPtr idl; public string cls; public IntPtr key; public int hot; public IntPtr icon; public IntPtr proc; }
  [DllImport("shell32.dll", CharSet = CharSet.Unicode)] static extern bool ShellExecuteExW(ref X x);
  public static int Result = -1;
  public static void Dialog(string f) { var t = new Thread(() => { var i = new I { file = f, flags = 1 | 2 | 4 }; Result = SHOpenWithDialog(IntPtr.Zero, ref i); }); t.SetApartmentState(ApartmentState.STA); t.IsBackground = true; t.Start(); }
  public static void Props(string f) { var t = new Thread(() => { var x = new X(); x.cb = Marshal.SizeOf(x); x.mask = 0xC; x.verb = "properties"; x.file = f; x.show = 1; ShellExecuteExW(ref x); System.Windows.Forms.Application.Run(); }); t.SetApartmentState(ApartmentState.STA); t.IsBackground = true; t.Start(); }
}
"@ -ReferencedAssemblies System.Windows.Forms
# Windows hides this window from automation, so its parts are found in a picture of the screen: the wide blue button, and
# the blue word New under an app Windows has not offered before (XC-MP)
function Blue($c) { $c.B -gt 150 -and $c.R -lt 60 -and $c.G -gt 70 -and $c.G -lt 130 }
function Picker {
  $b = [Windows.Forms.Screen]::PrimaryScreen.Bounds; $i = New-Object Drawing.Bitmap $b.Width, $b.Height
  $g = [Drawing.Graphics]::FromImage($i); $g.CopyFromScreen($b.Location, [Drawing.Point]::Empty, $b.Size); $g.Dispose()
  $button = $null; $new = $null
  for ($y = 60; $y -lt 690; $y += 2) {
    if (-not $new) { $n = 0; for ($x = 357; $x -lt 386; $x++) { if (Blue $i.GetPixel($x, $y)) { $n++ } }; if ($n -ge 3 -and $n -lt 20) { $new = $y } }
    if ((Blue $i.GetPixel(530, $y)) -and (Blue $i.GetPixel(700, $y)) -and (Blue $i.GetPixel(560, $y))) { $button = $y + 14; break }
  }
  $i.Dispose(); if ($button -or $new) { @{ Button = $button; New = $new } }
}
function Click-At($x, $y) { [M]::SetCursorPos($x, $y) | Out-Null; Start-Sleep -Milliseconds 300; [M]::mouse_event(2, 0, 0, 0, [IntPtr]::Zero); [M]::mouse_event(4, 0, 0, 0, [IntPtr]::Zero); Start-Sleep 1 }
# as a person: Properties, Change, XC-MP, Set default
function Choose($ext, $tag) {
  $f = "$env:RUNNER_TEMP\song.$ext"; Set-Content $f 'not music'
  [O]::Props($f); Start-Sleep 3
  $w = Windows-Now | Where-Object { $_.Current.Name -match 'Properties' } | Select-Object -First 1
  Click (Find $w '^Change')
  $p = $null; foreach ($i in 1..16) { Start-Sleep -Milliseconds 500; $p = Picker; if ($p) { break } }
  Start-Sleep 1; Shot "$tag-$ext-1"
  if (-not $p) { Write-Host 'FAIL  no window' } else {
    Write-Host "ok    window: button at $($p.Button), New at $($p.New)"
    if ($p.New) { Click-At 420 ($p.New - 8) }; Shot "$tag-$ext-2"
    $p = Picker; if ($p.Button) { Click-At 615 $p.Button } else { Write-Host 'FAIL  no button' }
  }
  Start-Sleep 2; Shot "$tag-$ext-3"
  $w = Windows-Now | Where-Object { $_.Current.Name -match 'Properties' } | Select-Object -First 1
  if ($w) { $ok = Find $w '^OK$'; if ($ok) { Click $ok } }
  Get-Process OpenWith -ErrorAction Ignore | Stop-Process -Force; Start-Sleep 1
}
# what an update would write, straight into the registry: one notification at the end, as the installer does
$e = 'flac'; $k = "$classes\.$e\OpenWithProgids"
Setup $old
Choose $e 'old'; Say '1.4.0, chosen in the window' $e; Opens $e
$exe = "$env:LOCALAPPDATA\XC-MP\xcmp.exe"
New-Item "$classes\XCMP.$e\shell\open\command" -Force | Out-Null; New-Item "$classes\XCMP.$e\DefaultIcon" -Force | Out-Null
Set-Item "$classes\XCMP.$e" 'FLAC audio'; Set-Item "$classes\XCMP.$e\shell\open\command" "`"$exe`" `"%1`""; Set-Item "$classes\XCMP.$e\DefaultIcon" "$env:windir\System32\shell32.dll,5"
if ($Part -ne 'keep') { New-ItemProperty $k "XCMP.$e" -Value '' -Force | Out-Null }
if ($Part -eq 'replace') { Remove-ItemProperty $k 'XCMP.Audio' }
Say "after: $Part" $e; Opens $e; Opens $e
Choose $e 'new'; Say "after: $Part, chosen again" $e; Write-Host "ok    icon .$e $([A]::Q(".$e", 15))"; Opens $e
