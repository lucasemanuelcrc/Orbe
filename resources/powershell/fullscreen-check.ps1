param(
  [int]$ExcludePid = 0
)

$ErrorActionPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$OutputEncoding = [System.Text.Encoding]::UTF8

Add-Type @"
using System;
using System.Runtime.InteropServices;
using System.Text;

public static class WinFullscreenHelper {
    [StructLayout(LayoutKind.Sequential)]
    public struct RECT {
        public int Left;
        public int Top;
        public int Right;
        public int Bottom;
    }

    [DllImport("user32.dll")]
    public static extern IntPtr GetForegroundWindow();

    [DllImport("user32.dll")]
    public static extern bool GetWindowRect(IntPtr hWnd, out RECT lpRect);

    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    public static extern int GetClassName(IntPtr hWnd, StringBuilder lpClassName, int nMaxCount);

    [DllImport("user32.dll")]
    public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint lpdwProcessId);

    [DllImport("user32.dll")]
    public static extern bool IsWindowVisible(IntPtr hWnd);
}
"@

Add-Type -AssemblyName System.Windows.Forms

$hwnd = [WinFullscreenHelper]::GetForegroundWindow()
if ($hwnd -eq [IntPtr]::Zero) {
    Write-Output "false"
    exit 0
}

if (-not [WinFullscreenHelper]::IsWindowVisible($hwnd)) {
    Write-Output "false"
    exit 0
}

[uint32]$fgPid = 0
[void][WinFullscreenHelper]::GetWindowThreadProcessId($hwnd, [ref]$fgPid)
if ($ExcludePid -gt 0 -and $fgPid -eq $ExcludePid) {
    Write-Output "false"
    exit 0
}

$sb = New-Object System.Text.StringBuilder 256
[void][WinFullscreenHelper]::GetClassName($hwnd, $sb, $sb.Capacity)
$className = $sb.ToString()
if ($className -in @('Progman', 'WorkerW', 'Shell_TrayWnd', 'Shell_SecondaryTrayWnd', 'Windows.UI.Core.CoreWindow')) {
    Write-Output "false"
    exit 0
}

$rect = New-Object WinFullscreenHelper+RECT
if (-not [WinFullscreenHelper]::GetWindowRect($hwnd, [ref]$rect)) {
    Write-Output "false"
    exit 0
}

$screen = [System.Windows.Forms.Screen]::FromHandle($hwnd)
$primary = [System.Windows.Forms.Screen]::PrimaryScreen
if ($null -eq $screen -or $null -eq $primary) {
    Write-Output "false"
    exit 0
}

# Só oculta se o app em tela cheia estiver no monitor principal onde a Ilhinha fica
if ($screen.DeviceName -ne $primary.DeviceName) {
    Write-Output "false"
    exit 0
}

$bounds = $screen.Bounds
$isFull = ($rect.Left -le $bounds.Left) -and ($rect.Top -le $bounds.Top) -and ($rect.Right -ge $bounds.Right) -and ($rect.Bottom -ge $bounds.Bottom)

if ($isFull) {
    Write-Output "true"
} else {
    Write-Output "false"
}
