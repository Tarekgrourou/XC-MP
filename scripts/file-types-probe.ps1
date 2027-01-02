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

$auto = [Windows.Automation.AutomationElement]
function Dump($name) {
  Shot $name
  foreach ($w in $auto::RootElement.FindAll('Children', [Windows.Automation.Condition]::TrueCondition)) {
    $c = $w.Current; Write-Host "WINDOW '$($c.Name)' $($c.ClassName) pid $($c.ProcessId) $((Get-Process -Id $c.ProcessId -ErrorAction Ignore).Name)"
    if ((Get-Process -Id $c.ProcessId -ErrorAction Ignore).Name -match 'OpenWith|PickerHost|ApplicationFrame') {
      foreach ($e in $w.FindAll('Descendants', [Windows.Automation.Condition]::TrueCondition)) { $d = $e.Current; Write-Host "   $($d.ControlType.ProgrammaticName) '$($d.Name)' id=$($d.AutomationId) enabled=$($d.IsEnabled) $($d.BoundingRectangle)" }
    }
  }
}
Setup $old
foreach ($ext in 'ogg', 'flac') {
  Say '1.4.0 installed' $ext
  $f = "$env:RUNNER_TEMP\song.$ext"; Set-Content $f 'not music'
  Start-Process "$env:windir\System32\OpenWith.exe" "`"$f`""; Start-Sleep 6
  Dump "openwith-$ext"
  Get-Process OpenWith -ErrorAction Ignore | Stop-Process -Force; Start-Sleep 1
}
