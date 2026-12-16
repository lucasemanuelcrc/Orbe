param(
    [switch]$Worker,
    [ValidateSet("get", "set")]
    [string]$Mode = "get",
    [int]$Value = 50
)

$ErrorActionPreference = 'Stop'
[Console]::InputEncoding = [System.Text.Encoding]::UTF8
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$OutputEncoding = [System.Text.Encoding]::UTF8

$ddcciCode = @"
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;

public static class DdcCiBrightness {
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    public struct PHYSICAL_MONITOR {
        public IntPtr hPhysicalMonitor;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)]
        public string szPhysicalMonitorDescription;
    }

    private sealed class CachedMonitor {
        public IntPtr Handle;
        public uint Min;
        public uint Max;
    }

    public delegate bool MonitorEnumProc(IntPtr hMonitor, IntPtr hdcMonitor, IntPtr lprcMonitor, IntPtr dwData);

    [DllImport("user32.dll")]
    public static extern bool EnumDisplayMonitors(IntPtr hdc, IntPtr lprcClip, MonitorEnumProc lpfnEnum, IntPtr dwData);

    [DllImport("dxva2.dll", SetLastError = true)]
    public static extern bool GetNumberOfPhysicalMonitorsFromHMONITOR(IntPtr hMonitor, out uint pdwNumberOfPhysicalMonitors);

    [DllImport("dxva2.dll", SetLastError = true)]
    public static extern bool GetPhysicalMonitorsFromHMONITOR(IntPtr hMonitor, uint dwPhysicalMonitorArraySize, [Out] PHYSICAL_MONITOR[] pPhysicalMonitorArray);

    [DllImport("dxva2.dll", SetLastError = true)]
    public static extern bool DestroyPhysicalMonitors(uint dwPhysicalMonitorArraySize, [In] PHYSICAL_MONITOR[] pPhysicalMonitorArray);

    [DllImport("dxva2.dll", SetLastError = true)]
    public static extern bool GetMonitorBrightness(IntPtr hMonitor, out uint pdwMinimumBrightness, out uint pdwCurrentBrightness, out uint pdwMaximumBrightness);

    [DllImport("dxva2.dll", SetLastError = true)]
    public static extern bool SetMonitorBrightness(IntPtr hMonitor, uint dwNewBrightness);

    private static readonly List<CachedMonitor> _cached = new List<CachedMonitor>();
    private static readonly List<PHYSICAL_MONITOR[]> _handleBatches = new List<PHYSICAL_MONITOR[]>();

    public static void DisposeCache() {
        foreach (var batch in _handleBatches) {
            try {
                if (batch != null && batch.Length > 0) {
                    DestroyPhysicalMonitors((uint)batch.Length, batch);
                }
            } catch { }
        }
        _handleBatches.Clear();
        _cached.Clear();
    }

    private static int RefreshAndReadFirst() {
        DisposeCache();
        int firstPct = -1;
        var monitors = new List<IntPtr>();
        EnumDisplayMonitors(IntPtr.Zero, IntPtr.Zero, (IntPtr hMon, IntPtr hdc, IntPtr rect, IntPtr data) => {
            monitors.Add(hMon);
            return true;
        }, IntPtr.Zero);

        foreach (var hMon in monitors) {
            uint count = 0;
            if (!GetNumberOfPhysicalMonitorsFromHMONITOR(hMon, out count) || count == 0) continue;
            var physicals = new PHYSICAL_MONITOR[count];
            if (!GetPhysicalMonitorsFromHMONITOR(hMon, count, physicals)) continue;

            bool keepBatch = false;
            for (int i = 0; i < count; i++) {
                uint min = 0, cur = 0, max = 0;
                if (GetMonitorBrightness(physicals[i].hPhysicalMonitor, out min, out cur, out max) && max > min) {
                    keepBatch = true;
                    _cached.Add(new CachedMonitor {
                        Handle = physicals[i].hPhysicalMonitor,
                        Min = min,
                        Max = max
                    });
                    if (firstPct < 0) {
                        double pct = ((double)(cur - min) / (double)(max - min)) * 100.0;
                        firstPct = (int)Math.Round(pct);
                    }
                }
            }

            if (keepBatch) {
                _handleBatches.Add(physicals);
            } else {
                DestroyPhysicalMonitors(count, physicals);
            }
        }
        return firstPct;
    }

    public static int GetBrightnessPercent() {
        return RefreshAndReadFirst();
    }

    public static bool SetBrightnessPercent(int percent) {
        if (_cached.Count == 0) {
            RefreshAndReadFirst();
        }
        if (_cached.Count == 0) {
            return false;
        }

        bool anySuccess = ApplyToCached(percent);
        if (!anySuccess) {
            RefreshAndReadFirst();
            if (_cached.Count > 0) {
                anySuccess = ApplyToCached(percent);
            }
        }
        return anySuccess;
    }

    private static bool ApplyToCached(int percent) {
        bool anySuccess = false;
        foreach (var mon in _cached) {
            uint target = mon.Min + (uint)Math.Round(((double)percent / 100.0) * (double)(mon.Max - mon.Min));
            if (SetMonitorBrightness(mon.Handle, target)) {
                anySuccess = true;
            }
        }
        return anySuccess;
    }
}
"@

$ddcciReady = $false
function Ensure-DdcCiType {
    if ($script:ddcciReady) { return $true }
    try {
        if (-not ("DdcCiBrightness" -as [type])) {
            Add-Type -TypeDefinition $ddcciCode -ErrorAction Stop
        }
        $script:ddcciReady = $true
        return $true
    } catch {
        return $false
    }
}

$wmiChecked = $false
$wmiAvailable = $false

function Invoke-BrightnessOp {
    param(
        [string]$OpMode,
        [int]$OpValue,
        [Nullable[int]]$RequestId = $null
    )

    $clamped = [Math]::Max(0, [Math]::Min(100, $OpValue))
    $res = @{
        supported = $false
        method = "none"
        value = $clamped
    }
    if ($null -ne $RequestId) {
        $res.id = [int]$RequestId
    }

    # 1. Tenta WMI apenas se ainda nao sabemos que nao ha tela WMI (notebooks)
    if (-not $script:wmiChecked -or $script:wmiAvailable) {
        try {
            if ($OpMode -eq "get") {
                $wmiMonitors = @(Get-CimInstance -Namespace root/WMI -ClassName WmiMonitorBrightness -ErrorAction Stop)
                $script:wmiChecked = $true
                if ($wmiMonitors.Count -gt 0) {
                    $script:wmiAvailable = $true
                    $res.supported = $true
                    $res.method = "wmi"
                    $res.value = [int]$wmiMonitors[0].CurrentBrightness
                    return $res
                }
                $script:wmiAvailable = $false
            } else {
                $methods = @(Get-CimInstance -Namespace root/WMI -ClassName WmiMonitorBrightnessMethods -ErrorAction Stop)
                $script:wmiChecked = $true
                if ($methods.Count -gt 0) {
                    $script:wmiAvailable = $true
                    foreach ($m in $methods) {
                        $null = Invoke-CimMethod -InputObject $m -MethodName WmiSetBrightness -Arguments @{ Timeout = 1; Brightness = [byte]$clamped } -ErrorAction Stop
                    }
                    $res.supported = $true
                    $res.method = "wmi"
                    $res.value = $clamped
                    return $res
                }
                $script:wmiAvailable = $false
            }
        } catch {
            $script:wmiChecked = $true
            $script:wmiAvailable = $false
        }
    }

    # 2. Fallback DDC/CI para monitores externos via dxva2.dll
    if (Ensure-DdcCiType) {
        try {
            if ($OpMode -eq "get") {
                $pct = [DdcCiBrightness]::GetBrightnessPercent()
                if ($pct -ge 0) {
                    $res.supported = $true
                    $res.method = "ddcci"
                    $res.value = $pct
                    return $res
                }
            } else {
                $ok = [DdcCiBrightness]::SetBrightnessPercent($clamped)
                if ($ok) {
                    $res.supported = $true
                    $res.method = "ddcci"
                    $res.value = $clamped
                    return $res
                }
            }
        } catch {
            # continua para retorno de erro amigavel
        }
    }

    $res.supported = $false
    $res.method = "none"
    $res.value = 50
    $res.reason = "Seu monitor nao aceita controle de brilho por software (WMI e DDC/CI indisponiveis)."
    return $res
}

if ($Worker) {
    $null = Ensure-DdcCiType
    $stdinStream = [Console]::OpenStandardInput()
    $stdinReader = [System.IO.StreamReader]::new($stdinStream, [System.Text.Encoding]::UTF8)

    try {
        while ($true) {
            $line = $stdinReader.ReadLine()
            if ($null -eq $line) { break }
            $trimmed = $line.Trim()
            if ($trimmed.Length -eq 0) { continue }

            try {
                $cmd = $trimmed | ConvertFrom-Json
                if ($cmd.action -eq "quit") {
                    break
                }
                $reqId = if ($null -ne $cmd.id) { [int]$cmd.id } else { $null }
                $opMode = if ($cmd.action -eq "set") { "set" } else { "get" }
                $opVal = if ($null -ne $cmd.value) { [int]$cmd.value } else { 50 }

                $result = Invoke-BrightnessOp -OpMode $opMode -OpValue $opVal -RequestId $reqId
                $json = $result | ConvertTo-Json -Compress
                [Console]::Out.WriteLine($json)
                [Console]::Out.Flush()
            } catch {
                $errObj = @{
                    supported = $false
                    method = "none"
                    value = 50
                    reason = "Erro ao processar comando de brilho."
                }
                [Console]::Out.WriteLine(($errObj | ConvertTo-Json -Compress))
                [Console]::Out.Flush()
            }
        }
    } finally {
        if ($script:ddcciReady) {
            try { [DdcCiBrightness]::DisposeCache() } catch { }
        }
    }
    exit 0
}

$singleResult = Invoke-BrightnessOp -OpMode $Mode -OpValue $Value
Write-Output ($singleResult | ConvertTo-Json -Compress)
if ($script:ddcciReady) {
    try { [DdcCiBrightness]::DisposeCache() } catch { }
}
exit 0
