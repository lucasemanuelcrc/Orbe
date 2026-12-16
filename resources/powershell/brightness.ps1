param(
    [ValidateSet("get", "set")]
    [string]$Mode = "get",
    [int]$Value = 50
)

$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$OutputEncoding = [System.Text.Encoding]::UTF8

$clamped = [Math]::Max(0, [Math]::Min(100, $Value))

function Write-Result {
    param(
        [bool]$Supported,
        [string]$Method,
        [int]$BrightnessValue,
        [string]$Reason = ""
    )
    $obj = @{
        supported = $Supported
        method = $Method
        value = $BrightnessValue
    }
    if (-not [string]::IsNullOrWhiteSpace($Reason)) {
        $obj.reason = $Reason
    }
    Write-Output ($obj | ConvertTo-Json -Compress)
}

# 1. Tenta primeiro WMI (notebooks e telas internas)
try {
    $wmiMonitors = @(Get-CimInstance -Namespace root/WMI -ClassName WmiMonitorBrightness -ErrorAction Stop)
    if ($wmiMonitors.Count -gt 0) {
        if ($Mode -eq "get") {
            $current = [int]$wmiMonitors[0].CurrentBrightness
            Write-Result -Supported $true -Method "wmi" -BrightnessValue $current
            exit 0
        } else {
            $methods = @(Get-CimInstance -Namespace root/WMI -ClassName WmiMonitorBrightnessMethods -ErrorAction Stop)
            if ($methods.Count -gt 0) {
                foreach ($m in $methods) {
                    $null = Invoke-CimMethod -InputObject $m -MethodName WmiSetBrightness -Arguments @{ Timeout = 1; Brightness = [byte]$clamped } -ErrorAction Stop
                }
                Write-Result -Supported $true -Method "wmi" -BrightnessValue $clamped
                exit 0
            }
        }
    }
} catch {
    # Continua para o fallback DDC/CI
}

# 2. Fallback DDC/CI para monitores externos via dxva2.dll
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

    private static List<IntPtr> GetAllMonitorHandles() {
        var handles = new List<IntPtr>();
        EnumDisplayMonitors(IntPtr.Zero, IntPtr.Zero, (IntPtr hMon, IntPtr hdc, IntPtr rect, IntPtr data) => {
            handles.Add(hMon);
            return true;
        }, IntPtr.Zero);
        return handles;
    }

    public static int GetBrightnessPercent() {
        var monitors = GetAllMonitorHandles();
        foreach (var hMon in monitors) {
            uint count = 0;
            if (!GetNumberOfPhysicalMonitorsFromHMONITOR(hMon, out count) || count == 0) continue;
            var physicals = new PHYSICAL_MONITOR[count];
            if (!GetPhysicalMonitorsFromHMONITOR(hMon, count, physicals)) continue;
            try {
                for (int i = 0; i < count; i++) {
                    uint min = 0, cur = 0, max = 0;
                    if (GetMonitorBrightness(physicals[i].hPhysicalMonitor, out min, out cur, out max)) {
                        if (max > min) {
                            double pct = ((double)(cur - min) / (double)(max - min)) * 100.0;
                            return (int)Math.Round(pct);
                        }
                    }
                }
            } finally {
                DestroyPhysicalMonitors(count, physicals);
            }
        }
        return -1;
    }

    public static bool SetBrightnessPercent(int percent) {
        bool anySuccess = false;
        var monitors = GetAllMonitorHandles();
        foreach (var hMon in monitors) {
            uint count = 0;
            if (!GetNumberOfPhysicalMonitorsFromHMONITOR(hMon, out count) || count == 0) continue;
            var physicals = new PHYSICAL_MONITOR[count];
            if (!GetPhysicalMonitorsFromHMONITOR(hMon, count, physicals)) continue;
            try {
                for (int i = 0; i < count; i++) {
                    uint min = 0, cur = 0, max = 0;
                    if (GetMonitorBrightness(physicals[i].hPhysicalMonitor, out min, out cur, out max)) {
                        if (max > min) {
                            uint target = min + (uint)Math.Round(((double)percent / 100.0) * (double)(max - min));
                            if (SetMonitorBrightness(physicals[i].hPhysicalMonitor, target)) {
                                anySuccess = true;
                            }
                        }
                    }
                }
            } finally {
                DestroyPhysicalMonitors(count, physicals);
            }
        }
        return anySuccess;
    }
}
"@

try {
    if (-not ("DdcCiBrightness" -as [type])) {
        Add-Type -TypeDefinition $ddcciCode -ErrorAction Stop
    }

    if ($Mode -eq "get") {
        $pct = [DdcCiBrightness]::GetBrightnessPercent()
        if ($pct -ge 0) {
            Write-Result -Supported $true -Method "ddcci" -BrightnessValue $pct
            exit 0
        }
    } else {
        $ok = [DdcCiBrightness]::SetBrightnessPercent($clamped)
        if ($ok) {
            Write-Result -Supported $true -Method "ddcci" -BrightnessValue $clamped
            exit 0
        }
    }
} catch {
    # Falhou também no DDC/CI
}

Write-Result -Supported $false -Method "none" -BrightnessValue 50 -Reason "Seu monitor não aceita controle de brilho por software (WMI e DDC/CI indisponíveis)."
exit 0
