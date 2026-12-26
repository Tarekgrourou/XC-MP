# How long a window's own thread keeps a message waiting, and the CPU time of the app with its WebView2 processes.
#   powershell -NoProfile -File scripts/ui-probe.ps1 -AppId <pid> -Seconds 20
# Sends WM_NULL to the main window every 5 ms: the reply takes as long as the thread is busy. Prints one line of JSON.
# -CpuOnly leaves the window alone: the messages wake the app and cost it about 4 % of a core.
param([int]$AppId, [double]$Seconds = 20, [switch]$CpuOnly)
Add-Type -TypeDefinition @'
using System; using System.Collections.Generic; using System.Diagnostics; using System.Runtime.InteropServices; using System.Text; using System.Threading;
public static class UiProbe {
  delegate bool Each(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumWindows(Each f, IntPtr l);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowTextLengthW(IntPtr h);
  [DllImport("user32.dll")] static extern IntPtr SendMessageTimeoutW(IntPtr h, uint m, IntPtr w, IntPtr l, uint flags, uint ms, out IntPtr r);
  [DllImport("winmm.dll")] static extern uint timeBeginPeriod(uint ms);
  public static IntPtr Find(uint pid) {
    IntPtr found = IntPtr.Zero;
    EnumWindows((h, l) => { uint p; GetWindowThreadProcessId(h, out p); if (p == pid && IsWindowVisible(h) && GetWindowTextLengthW(h) > 0) { found = h; return false; } return true; }, IntPtr.Zero);
    return found;
  }
  public static List<double> Run(IntPtr h, double seconds) {
    timeBeginPeriod(1);
    var all = new List<double>(); var clock = Stopwatch.StartNew(); IntPtr r;
    while (clock.Elapsed.TotalSeconds < seconds) {
      double t = clock.Elapsed.TotalMilliseconds;
      SendMessageTimeoutW(h, 0, IntPtr.Zero, IntPtr.Zero, 0, 60000, out r);
      all.Add(clock.Elapsed.TotalMilliseconds - t);
      Thread.Sleep(5);
    }
    return all;
  }
}
'@
function Get-Tree([int]$root) {
  $all = Get-CimInstance Win32_Process -Property ProcessId, ParentProcessId
  $ids = @($root); $more = $true
  while ($more) { $add = @($all | Where-Object { $ids -contains $_.ParentProcessId -and $ids -notcontains $_.ProcessId } | ForEach-Object { [int]$_.ProcessId }); $ids += $add; $more = $add.Count -gt 0 }
  $ids
}
function Get-Cpu($ids) { $s = 0.0; foreach ($i in $ids) { try { $s += (Get-Process -Id $i -ErrorAction Stop).TotalProcessorTime.TotalMilliseconds } catch {} }; $s }
$tree = Get-Tree $AppId
$h = [UiProbe]::Find([uint32]$AppId)
$c0 = Get-Cpu $tree; $a0 = Get-Cpu @($AppId); $t0 = [Diagnostics.Stopwatch]::StartNew()
if ($CpuOnly) { Start-Sleep -Milliseconds ($Seconds * 1000); $v = @(0.0) } else { $v = [UiProbe]::Run($h, $Seconds) }
$ms = $t0.Elapsed.TotalMilliseconds
$c1 = Get-Cpu $tree; $a1 = Get-Cpu @($AppId)
$s = @($v | Sort-Object)
$inv = [Globalization.CultureInfo]::InvariantCulture
@{ window = ($h -ne [IntPtr]::Zero); samples = $s.Count; max = [Math]::Round($s[-1], 1); p99 = [Math]::Round($s[[Math]::Max(0, [int]($s.Count * 0.99) - 1)], 1); over50 = @($s | Where-Object { $_ -gt 50 }).Count; over100 = @($s | Where-Object { $_ -gt 100 }).Count; blockedMs = [Math]::Round((@($s | Where-Object { $_ -gt 16 }) | Measure-Object -Sum).Sum, 0); top = @($s | Select-Object -Last 5 | ForEach-Object { [Math]::Round($_, 0) }); cpuAll = [Math]::Round(($c1 - $c0) / $ms * 100, 2); cpuApp = [Math]::Round(($a1 - $a0) / $ms * 100, 2) } | ConvertTo-Json -Compress
