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
    $o["$e user"] = Get-Default "$classes\.$e"
    $o["$e machine"] = Get-Default "HKLM:\Software\Classes\.$e"
    $u = "HKCU:\Software\Microsoft\Windows\CurrentVersion\Explorer\FileExts\.$e\UserChoice"
    $o["$e choice"] = if (Test-Path -LiteralPath $u) { (Get-ItemProperty -LiteralPath $u).ProgId }
  }
  $o | ConvertTo-Json
}
function Test-Registered([string]$when) {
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
    Test-That "${when}: .$e lists $want only, and Windows shows XC-MP once in Open with" ($ours.Count -eq 1 -and $ours[0] -eq $want -and $shown.Count -eq 1) "listed: $ours; shown: $([Assoc]::Handlers(".$e"))"
  }
}
function Set-Class([string]$ext, [string]$class) {
  if (-not (Test-Path -LiteralPath "$classes\.$ext")) { New-Item "$classes\.$ext" | Out-Null }
  Set-Item -LiteralPath "$classes\.$ext" -Value $class
}
function Clear-Class([string]$ext) {
  $k = [Microsoft.Win32.Registry]::CurrentUser.OpenSubKey("Software\Classes\.$ext", $true)
  if ($k) { $k.DeleteValue('', $false); $k.Close() }
}
function Test-Opens([string]$when, [string]$ext) {
  $command = [Assoc]::Query(".$ext", 1)
  Test-That "${when}: Windows opens .$ext with XC-MP" ($command -eq "`"$exe`" `"%1`"") $command
  $file = Join-Path $env:RUNNER_TEMP "a song.$ext"
  Set-Content -LiteralPath $file 'not music: only who opens it counts'
  Start-Process $file
  $line = $null
  foreach ($i in 1..40) { $line = (Get-CimInstance Win32_Process -Filter "Name='xcmp.exe'").CommandLine; if ($line) { break }; Start-Sleep -Milliseconds 250 }
  Test-That "${when}: opening a .$ext file starts XC-MP with that file" ("$line" -like "*a song.$ext*") $line
  Get-Process xcmp -ErrorAction Ignore | Stop-Process -Force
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

# GitHub's machine comes with Media Player chosen for .flac. Windows seals that choice (UserChoice) with a hash, so a script
# can't put XC-MP there: it is removed, and the choice is made one level below, as the ending's own class. .ogg comes
# without a choice, so there nothing has to be removed.
foreach ($n in 'UserChoice', 'UserChoiceLatest') {
  $k = "HKCU\Software\Microsoft\Windows\CurrentVersion\Explorer\FileExts\.flac\$n"
  if (Test-Path -LiteralPath "Registry::$($k -replace '^HKCU', 'HKEY_CURRENT_USER')") { reg delete $k /f | Out-Null }
}
$clean = Get-Choices
Test-That 'no choice is stored for .flac and .ogg before the test' (-not ($clean | ConvertFrom-Json).'flac choice' -and -not ($clean | ConvertFrom-Json).'ogg choice') $clean

Install-Silently $Old $oldVersion
Test-That '1.4.0 lists XCMP.Audio for .flac' ((Get-Listed 'flac') -contains 'XCMP.Audio')
Test-That '1.4.0 changed no default' ((Get-Choices) -eq $clean) (Get-Choices)
Set-Class 'flac' 'XCMP.Audio'
Set-Class 'ogg' 'XCMP.Audio'
Test-Opens '1.4.0, chosen' 'flac'
Test-Opens '1.4.0, chosen' 'ogg'
$chosen = Get-Choices

Install-Silently $New $newVersion
Test-Opens "updated to $newVersion" 'flac'
Test-Opens "updated to $newVersion" 'ogg'
Test-Registered 'updated'
Test-That 'the update changed no default' ((Get-Choices) -eq $chosen) (Get-Choices)
Uninstall-Silently 'after the update'

# the choices made above were this script's
Clear-Class 'flac'
Clear-Class 'ogg'
Install-Silently $New $newVersion
Test-Registered 'first install'
Test-That 'a first install changed no default' ((Get-Choices) -eq $clean) (Get-Choices)
$wav = [Assoc]::Query('.wav', 15)
Set-Class 'flac' 'XCMP.flac'
$icon = [Assoc]::Query('.flac', 15)
Test-That 'chosen again for .flac: it gets the FLAC icon and opens XC-MP, .wav stays as it was' ($icon -eq (Join-Path $dir 'file-icons\flac.ico') -and [Assoc]::Query('.flac', 1) -eq "`"$exe`" `"%1`"" -and [Assoc]::Query('.wav', 15) -eq $wav) "$icon; $wav"
Clear-Class 'flac'
Uninstall-Silently 'after a first install'

if ($script:failed) { Write-Host "`n$($script:failed) failed"; exit 1 }
Write-Host "`nall passed"
