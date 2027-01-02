# 1.5 N25: what installing, updating and uninstalling do to the file types. It installs and removes XC-MP for real, so it
# runs in GitHub Actions only (.github/workflows/file-types-check.yml), never on a PC that has XC-MP.
param([Parameter(Mandatory)][string]$Old, [Parameter(Mandatory)][string]$New)
if ($env:GITHUB_ACTIONS -ne 'true') { throw 'Only for GitHub Actions: this replaces the installed XC-MP.' }
$ErrorActionPreference = 'Stop'

Add-Type -TypeDefinition @'
using System; using System.Collections.Generic; using System.Runtime.InteropServices; using System.Text;
public static class Assoc {
  [DllImport("shlwapi.dll", CharSet = CharSet.Unicode)]
  static extern int AssocQueryStringW(int flags, int str, string assoc, string extra, StringBuilder o, ref int n);
  [ComImport, Guid("F04061AC-1659-4a3f-A954-775AA57FC083"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IAssocHandler {
    [PreserveSig] int GetName([MarshalAs(UnmanagedType.LPWStr)] out string s);
    [PreserveSig] int GetUIName([MarshalAs(UnmanagedType.LPWStr)] out string s);
  }
  [ComImport, Guid("973810ae-9599-4b88-9e4d-6ee98c9552da"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IEnumAssocHandlers { [PreserveSig] int Next(int n, out IAssocHandler h, out int got); }
  [DllImport("shell32.dll", CharSet = CharSet.Unicode, PreserveSig = false)]
  static extern void SHAssocEnumHandlers(string ext, int filter, out IEnumAssocHandlers e);
  // str: 1 command, 2 executable, 3 friendly type name, 15 default icon
  public static string Query(string assoc, int str) {
    int n = 1024; var b = new StringBuilder(n);
    return AssocQueryStringW(0, str, assoc, null, b, ref n) == 0 ? b.ToString() : "";
  }
  // what Windows lists under "Open with"
  public static string[] Handlers(string ext) {
    var l = new List<string>(); IEnumAssocHandlers e; SHAssocEnumHandlers(ext, 0, out e);
    IAssocHandler h; int got;
    while (e.Next(1, out h, out got) == 0 && got == 1) { string s; if (h.GetName(out s) == 0) l.Add(s); }
    return l.ToArray();
  }
}
'@

New-Item shots -ItemType Directory -Force | Out-Null
function Shot($name) {
  $b = [Windows.Forms.SystemInformation]::VirtualScreen; $i = New-Object Drawing.Bitmap $b.Width, $b.Height
  $g = [Drawing.Graphics]::FromImage($i); $g.CopyFromScreen($b.Location, [Drawing.Point]::Empty, $b.Size); $i.Save("$PWD\shots\$name.png"); $g.Dispose(); $i.Dispose()
}

Add-Type -AssemblyName WindowsBase, UIAutomationClient, UIAutomationTypes, System.Windows.Forms, System.Drawing
Add-Type -TypeDefinition @"
using System; using System.Runtime.InteropServices;
public static class M { [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y); [DllImport("user32.dll")] public static extern void mouse_event(int f, int x, int y, int d, IntPtr e); }
"@
$auto = [Windows.Automation.AutomationElement]; $all = [Windows.Automation.Condition]::TrueCondition
function Windows-Now { $auto::RootElement.FindAll('Children', $all) | Where-Object { $_.Current.ClassName -notmatch 'Shell_TrayWnd|Progman|CASCADIA' -and $_.Current.Name -ne 'System Properties' } }
function Click($e) { $r = $e.Current.BoundingRectangle; [M]::SetCursorPos([int]($r.X + $r.Width / 2), [int]($r.Y + $r.Height / 2)) | Out-Null; Start-Sleep -Milliseconds 300; [M]::mouse_event(2, 0, 0, 0, [IntPtr]::Zero); [M]::mouse_event(4, 0, 0, 0, [IntPtr]::Zero); Start-Sleep 1 }
function Find($w, $name) { foreach ($e in $w.FindAll('Descendants', $all)) { if ($e.Current.Name -match $name -and -not $e.Current.BoundingRectangle.IsEmpty) { return $e } } }
Add-Type -TypeDefinition @"
using System; using System.Runtime.InteropServices; using System.Threading;
public static class O {
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct X { public int cb; public int mask; public IntPtr h; public string verb; public string file; public string pars; public string dir; public int show; public IntPtr inst; public IntPtr idl; public string cls; public IntPtr key; public int hot; public IntPtr icon; public IntPtr proc; }
  [DllImport("shell32.dll", CharSet = CharSet.Unicode)] static extern bool ShellExecuteExW(ref X x);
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
    # below 600 is the blue link "Choose an app on your PC"
    if (-not $new -and $y -lt 600) { $n = 0; for ($x = 357; $x -lt 386; $x++) { if (Blue $i.GetPixel($x, $y)) { $n++ } }; if ($n -ge 3 -and $n -lt 20) { $new = $y } }
    if ((Blue $i.GetPixel(530, $y)) -and (Blue $i.GetPixel(700, $y)) -and (Blue $i.GetPixel(560, $y))) { $button = $y + 14; break }
  }
  $i.Dispose(); if ($button -or $new) { @{ Button = $button; New = $new } }
}
function Click-At($x, $y) { [M]::SetCursorPos($x, $y) | Out-Null; Start-Sleep -Milliseconds 300; [M]::mouse_event(2, 0, 0, 0, [IntPtr]::Zero); [M]::mouse_event(4, 0, 0, 0, [IntPtr]::Zero); Start-Sleep 1 }
# as a person: Properties, Change, an app, Set default. Windows seals the choice itself. An app Windows has not offered
# before is found by the word New; otherwise it is the second one in the window.
function Choose([string]$ext, [string]$tag) {
  $f = "$env:RUNNER_TEMP\a song.$ext"; Set-Content -LiteralPath $f 'not music'
  [O]::Props($f); Start-Sleep 3
  Click (Find (Windows-Now | Where-Object { $_.Current.Name -match 'Properties' } | Select-Object -First 1) '^Change')
  $p = $null; foreach ($i in 1..16) { Start-Sleep -Milliseconds 500; $p = Picker; if ($p) { break } }
  Start-Sleep 1; $p = Picker; Shot "$tag-$ext-1"
  if ($p.New) { Click-At 420 ($p.New - 8) } else { Click-At 420 298 }
  Shot "$tag-$ext-2"; $p = Picker
  if ($p.Button) { Click-At 615 $p.Button }
  Start-Sleep 2; Shot "$tag-$ext-3"
  Windows-Now | Where-Object { $_.Current.Name -match 'Properties' } | ForEach-Object { $ok = Find $_ '^OK$'; if ($ok) { Click $ok } }
  Get-Process OpenWith -ErrorAction Ignore | Stop-Process -Force; Start-Sleep 1
}

$types = [ordered]@{ flac = 'FLAC audio'; wav = 'WAV audio'; aiff = 'AIFF audio'; mp3 = 'MP3 audio'; m4a = 'M4A audio'; aac = 'AAC audio'; ogg = 'OGG audio'; m3u = 'M3U playlist'; m3u8 = 'M3U8 playlist' }
$exts = @($types.Keys) + 'aif'
$classes = 'HKCU:\Software\Classes'
$dir = Join-Path $env:LOCALAPPDATA 'XC-MP'
$exe = Join-Path $dir 'xcmp.exe'
$script:failed = 0

function Test-That([string]$what, [bool]$ok, $detail = '') {
  if ($ok) { Write-Host "ok    $what" } else { $script:failed++; Write-Host "FAIL  $what  $($detail | Out-String)" }
}
function Get-Default([string]$path) { if (Test-Path -LiteralPath $path) { (Get-Item -LiteralPath $path).GetValue('') } }
function Get-Listed([string]$ext) { $k = "$classes\.$ext\OpenWithProgids"; if (Test-Path -LiteralPath $k) { @((Get-Item -LiteralPath $k).GetValueNames()) } else { @() } }
function Install-Silently([string]$setup, [string]$version) {
  $p = Start-Process $setup -ArgumentList '/S' -PassThru -Wait
  $v = (Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\XC-MP').DisplayVersion
  Test-That "install ${version}: exit 0, this version, the exe is there" ($p.ExitCode -eq 0 -and $v -eq $version -and (Test-Path $exe)) "exit $($p.ExitCode), version $v"
}
# every place that says which app opens a type
function Get-Choices {
  $o = [ordered]@{}
  foreach ($e in $exts) {
    $o["$e user"] = "$(Get-Default "$classes\.$e")"
    $o["$e machine"] = "$(Get-Default "HKLM:\Software\Classes\.$e")"
    $u = "HKCU:\Software\Microsoft\Windows\CurrentVersion\Explorer\FileExts\.$e\UserChoice"
    $o["$e choice"] = if (Test-Path -LiteralPath $u) { [string](Get-ItemProperty -LiteralPath $u).ProgId } else { '' }
  }
  $o | ConvertTo-Json
}
function Test-Registered([string]$when, [string[]]$keeps = @()) {
  foreach ($t in $types.Keys) {
    $icon = Join-Path $dir "file-icons\$t.ico"
    $same = (Test-Path $icon) -and (Get-FileHash $icon).Hash -eq (Get-FileHash "docs/design/v1.5/brand/file-icons/$t.ico").Hash
    $got = [Assoc]::Query("XCMP.$t", 3), [Assoc]::Query("XCMP.$t", 15), [Assoc]::Query("XCMP.$t", 1)
    Test-That "${when}: XCMP.$t has its name, its own icon and opens XC-MP" ($same -and $got[0] -eq $types[$t] -and $got[1] -eq $icon -and $got[2] -eq "`"$exe`" `"%1`"") $got
  }
  foreach ($e in $exts) {
    $want = if ($e -eq 'aif') { 'XCMP.aiff' } else { "XCMP.$e" }
    $ours = @(Get-Listed $e | Where-Object { $_ -like 'XCMP.*' })
    $shown = @([Assoc]::Handlers(".$e") | Where-Object { $_ -eq $exe })
    $all = if ($keeps -contains $e) { "XCMP.Audio $want" } else { $want }
    Test-That "${when}: .$e lists $all, and Windows shows XC-MP once in Open with" ((($ours | Sort-Object) -join ' ') -eq $all -and $shown.Count -eq 1) "listed: $ours; shown: $([Assoc]::Handlers(".$e"))"
  }
}
function Get-Choice([string]$ext) { (Get-Choices | ConvertFrom-Json)."$ext choice" }
# a double click, and who starts
function Test-Opens([string]$when, [string]$ext) {
  $file = Join-Path $env:RUNNER_TEMP "a song.$ext"
  Set-Content -LiteralPath $file 'not music: only who opens it counts'
  Start-Process explorer.exe "`"$file`""
  $line = $null
  foreach ($i in 1..32) { $line = (Get-CimInstance Win32_Process -Filter "Name='xcmp.exe'").CommandLine; if ($line) { break }; Start-Sleep -Milliseconds 250 }
  Shot "opens-$ext-$((Get-ChildItem shots).Count)"
  Test-That "${when}: a double click on a .$ext file starts XC-MP with that file" ("$line" -like "*a song.$ext*") "$line; choice $(Get-Choice $ext)"
  Get-Process xcmp, OpenWith, wmplayer, setup_wm -ErrorAction Ignore | Stop-Process -Force
  Start-Sleep 2
}
function Uninstall-Silently([string]$when) {
  Start-Process (Join-Path $dir 'uninstall.exe') -ArgumentList '/S' -Wait
  # the uninstaller goes on from a copy of itself
  foreach ($i in 1..60) { if (-not (Test-Path $dir) -and -not (Test-Path "$classes\Applications\xcmp.exe")) { break }; Start-Sleep -Milliseconds 500 }
  Start-Sleep 1
  $left = @(Get-ChildItem $classes | Where-Object { $_.PSChildName -like 'XCMP.*' } | ForEach-Object PSChildName)
  $left += @($exts | ForEach-Object { $e = $_; Get-Listed $e | Where-Object { $_ -like 'XCMP.*' } | ForEach-Object { ".$e lists $_" } })
  if (Test-Path "$classes\Applications\xcmp.exe") { $left += 'Applications\xcmp.exe' }
  if (Test-Path $dir) { $left += @(Get-ChildItem $dir -Recurse -Name) + $dir }
  Test-That "${when}: uninstall leaves no class, no Open with entry, no icon file, no folder" ($left.Count -eq 0) $left
}

$oldVersion = '1.4.0'
$newVersion = (Get-Content package.json -Raw | ConvertFrom-Json).version

# GitHub's machine: Media Player is chosen for .flac and .mp3, nothing for .ogg
$clean = Get-Choices

Install-Silently $Old $oldVersion
Test-That '1.4.0 changed no choice' ((Get-Choices) -eq $clean) (Get-Choices)
Choose 'flac' '1-old'
Test-That '1.4.0, chosen for .flac in Windows: the stored choice is XCMP.Audio' ((Get-Choice 'flac') -eq 'XCMP.Audio') (Get-Choice 'flac')
Test-Opens '1.4.0, chosen' 'flac'
Test-Opens '1.4.0, nothing chosen' 'ogg'
$chosen = Get-Choices

Install-Silently $New $newVersion
Test-That 'the update changed no choice' ((Get-Choices) -eq $chosen) (Get-Choices)
Test-Registered 'updated' 'flac'
Test-Opens 'updated, chosen in 1.4' 'flac'
Test-Opens 'updated, nothing chosen' 'ogg'
Test-That 'updated: .ogg has the OGG icon' ([Assoc]::Query('.ogg', 15) -eq (Join-Path $dir 'file-icons\ogg.ico')) ([Assoc]::Query('.ogg', 15))
Install-Silently $New $newVersion
Test-Opens 'installed once more' 'flac'

# the known limit of CR-54: the app icon stays until XC-MP is chosen again
Choose 'flac' '2-other'
Test-That '.flac: another app chosen' ((Get-Choice 'flac') -like 'WMP*') (Get-Choice 'flac')
# straight back, with both classes still listed: which one Windows takes is its own business, XC-MP must open either way
Choose 'flac' '2-back'
Write-Host "info  .flac: straight back to XC-MP stores $(Get-Choice 'flac'), icon $([Assoc]::Query('.flac', 15))"
Test-Opens 'straight back to XC-MP' 'flac'
Choose 'flac' '2-other-again'
Test-That '.flac: another app chosen again' ((Get-Choice 'flac') -like 'WMP*') (Get-Choice 'flac')
Install-Silently $New $newVersion
Choose 'flac' '3-again'
Test-That '.flac: XC-MP chosen again gives the FLAC icon' ((Get-Choice 'flac') -eq 'XCMP.flac' -and [Assoc]::Query('.flac', 15) -eq (Join-Path $dir 'file-icons\flac.ico')) "$(Get-Choice 'flac') $([Assoc]::Query('.flac', 15))"
Test-Opens 'chosen again' 'flac'
Uninstall-Silently 'after the update'

$before = Get-Choices
Install-Silently $New $newVersion
Test-Registered 'first install'
Test-That 'a first install changed no choice' ((Get-Choices) -eq $before) (Get-Choices)
$wav = [Assoc]::Query('.wav', 15)
Choose 'mp3' '4-first'
Test-That '.mp3 chosen: the MP3 icon, and .wav stays as it was' ((Get-Choice 'mp3') -eq 'XCMP.mp3' -and [Assoc]::Query('.mp3', 15) -eq (Join-Path $dir 'file-icons\mp3.ico') -and [Assoc]::Query('.wav', 15) -eq $wav) "$(Get-Choice 'mp3') $([Assoc]::Query('.mp3', 15))"
Test-Opens 'chosen' 'mp3'
Uninstall-Silently 'after a first install'

if ($script:failed) { Write-Host "`n$($script:failed) failed"; exit 1 }
Write-Host "`nall passed"
