param(
    [switch]$Worker,
    [ValidateSet("get", "set", "mute")]
    [string]$Mode = "get",
    [int]$Value = 50,
    [bool]$Muted = $false
)

$ErrorActionPreference = 'Stop'
[Console]::InputEncoding = [System.Text.Encoding]::UTF8
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$OutputEncoding = [System.Text.Encoding]::UTF8

$audioCode = @"
using System;
using System.Runtime.InteropServices;

public static class CoreAudioVolume {
    [ComImport]
    [Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")]
    private class MMDeviceEnumeratorComObject { }

    [Guid("A95664D2-9614-4F35-A746-DE8DB63617E6")]
    [InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface IMMDeviceEnumerator {
        int EnumAudioEndpoints(int dataFlow, int dwStateMask, out IntPtr ppDevices);
        int GetDefaultAudioEndpoint(int dataFlow, int role, out IMMDevice ppEndpoint);
        int GetDevice([MarshalAs(UnmanagedType.LPWStr)] string pwstrId, out IMMDevice ppDevice);
        int RegisterEndpointNotificationCallback(IntPtr pClient);
        int UnregisterEndpointNotificationCallback(IntPtr pClient);
    }

    [Guid("D666063F-1587-4E43-81F1-B948E807363F")]
    [InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface IMMDevice {
        int Activate(ref Guid iid, int dwClsCtx, IntPtr pActivationParams, [MarshalAs(UnmanagedType.IUnknown)] out object ppInterface);
    }

    [Guid("5CDF2C82-841E-4546-9722-0CF74078229A")]
    [InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface IAudioEndpointVolume {
        int RegisterControlChangeNotify(IntPtr pNotify);
        int UnregisterControlChangeNotify(IntPtr pNotify);
        int GetChannelCount(out uint pnChannelCount);
        int SetMasterVolumeLevel(float fLevelDB, ref Guid pguidEventContext);
        int SetMasterVolumeLevelScalar(float fLevel, ref Guid pguidEventContext);
        int GetMasterVolumeLevel(out float pfLevelDB);
        int GetMasterVolumeLevelScalar(out float pfLevel);
        int SetChannelVolumeLevel(uint nChannel, float fLevelDB, ref Guid pguidEventContext);
        int SetChannelVolumeLevelScalar(uint nChannel, float fLevel, ref Guid pguidEventContext);
        int GetChannelVolumeLevel(uint nChannel, out float pfLevelDB);
        int GetChannelVolumeLevelScalar(uint nChannel, out float pfLevel);
        int SetMute([MarshalAs(UnmanagedType.Bool)] bool bMute, ref Guid pguidEventContext);
        int GetMute([MarshalAs(UnmanagedType.Bool)] out bool pbMute);
    }

    private static IAudioEndpointVolume GetEndpointVolume() {
        var enumerator = (IMMDeviceEnumerator)(new MMDeviceEnumeratorComObject());
        IMMDevice device = null;
        try {
            int hr = enumerator.GetDefaultAudioEndpoint(0, 1, out device);
            if (hr != 0 || device == null) {
                hr = enumerator.GetDefaultAudioEndpoint(0, 0, out device);
            }
            if (hr != 0 || device == null) {
                return null;
            }
            Guid iid = typeof(IAudioEndpointVolume).GUID;
            object obj;
            hr = device.Activate(ref iid, 23, IntPtr.Zero, out obj);
            if (hr != 0 || obj == null) {
                return null;
            }
            return obj as IAudioEndpointVolume;
        } finally {
            if (device != null && Marshal.IsComObject(device)) {
                Marshal.ReleaseComObject(device);
            }
            if (enumerator != null && Marshal.IsComObject(enumerator)) {
                Marshal.ReleaseComObject(enumerator);
            }
        }
    }

    public static bool ReadState(out int percent, out bool muted) {
        percent = 50;
        muted = false;
        IAudioEndpointVolume ep = null;
        try {
            ep = GetEndpointVolume();
            if (ep == null) return false;
            float scalar = 0f;
            bool isMuted = false;
            if (ep.GetMasterVolumeLevelScalar(out scalar) != 0) return false;
            ep.GetMute(out isMuted);
            percent = Math.Max(0, Math.Min(100, (int)Math.Round(scalar * 100f)));
            muted = isMuted;
            return true;
        } catch {
            return false;
        } finally {
            if (ep != null && Marshal.IsComObject(ep)) {
                Marshal.ReleaseComObject(ep);
            }
        }
    }

    public static bool SetPercent(int targetPercent, out int percent, out bool muted) {
        percent = Math.Max(0, Math.Min(100, targetPercent));
        muted = false;
        IAudioEndpointVolume ep = null;
        try {
            ep = GetEndpointVolume();
            if (ep == null) return false;
            Guid ctx = Guid.Empty;
            float scalar = (float)percent / 100f;
            if (ep.SetMasterVolumeLevelScalar(scalar, ref ctx) != 0) return false;
            if (percent > 0) {
                ep.SetMute(false, ref ctx);
            }
            bool isMuted = false;
            ep.GetMute(out isMuted);
            muted = isMuted;
            return true;
        } catch {
            return false;
        } finally {
            if (ep != null && Marshal.IsComObject(ep)) {
                Marshal.ReleaseComObject(ep);
            }
        }
    }

    public static bool SetMuted(bool targetMuted, out int percent, out bool muted) {
        percent = 50;
        muted = targetMuted;
        IAudioEndpointVolume ep = null;
        try {
            ep = GetEndpointVolume();
            if (ep == null) return false;
            Guid ctx = Guid.Empty;
            if (ep.SetMute(targetMuted, ref ctx) != 0) return false;
            float scalar = 0f;
            if (ep.GetMasterVolumeLevelScalar(out scalar) == 0) {
                percent = Math.Max(0, Math.Min(100, (int)Math.Round(scalar * 100f)));
            }
            bool isMuted = targetMuted;
            ep.GetMute(out isMuted);
            muted = isMuted;
            return true;
        } catch {
            return false;
        } finally {
            if (ep != null && Marshal.IsComObject(ep)) {
                Marshal.ReleaseComObject(ep);
            }
        }
    }
}
"@

$audioReady = $false
function Ensure-AudioType {
    if ($script:audioReady) { return $true }
    try {
        if (-not ("CoreAudioVolume" -as [type])) {
            Add-Type -TypeDefinition $audioCode -ErrorAction Stop
        }
        $script:audioReady = $true
        return $true
    } catch {
        return $false
    }
}

function Invoke-VolumeOp {
    param(
        [string]$OpMode,
        [int]$OpValue,
        [bool]$OpMuted,
        [Nullable[int]]$RequestId = $null
    )

    $clamped = [Math]::Max(0, [Math]::Min(100, $OpValue))
    $res = @{
        supported = $false
        value = $clamped
        muted = $OpMuted
    }
    if ($null -ne $RequestId) {
        $res.id = [int]$RequestId
    }

    if (Ensure-AudioType) {
        $outPct = $clamped
        $outMuted = $OpMuted
        $ok = $false

        if ($OpMode -eq "set") {
            $ok = [CoreAudioVolume]::SetPercent($clamped, [ref]$outPct, [ref]$outMuted)
        } elseif ($OpMode -eq "mute") {
            $ok = [CoreAudioVolume]::SetMuted($OpMuted, [ref]$outPct, [ref]$outMuted)
        } else {
            $ok = [CoreAudioVolume]::ReadState([ref]$outPct, [ref]$outMuted)
        }

        if ($ok) {
            $res.supported = $true
            $res.value = $outPct
            $res.muted = $outMuted
            return $res
        }
    }

    $res.supported = $false
    $res.reason = "Dispositivo de audio padrao do Windows indisponivel."
    return $res
}

if ($Worker) {
    $null = Ensure-AudioType
    $stdinStream = [Console]::OpenStandardInput()
    $stdinReader = [System.IO.StreamReader]::new($stdinStream, [System.Text.Encoding]::UTF8)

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
            $opMode = if ($cmd.action -eq "set") { "set" } elseif ($cmd.action -eq "mute") { "mute" } else { "get" }
            $opVal = if ($null -ne $cmd.value) { [int]$cmd.value } else { 50 }
            $opMuted = if ($null -ne $cmd.muted) { [bool]$cmd.muted } else { $false }

            $result = Invoke-VolumeOp -OpMode $opMode -OpValue $opVal -OpMuted $opMuted -RequestId $reqId
            [Console]::Out.WriteLine(($result | ConvertTo-Json -Compress))
            [Console]::Out.Flush()
        } catch {
            $errObj = @{
                supported = $false
                value = 50
                muted = $false
                reason = "Erro ao ajustar volume do Windows."
            }
            [Console]::Out.WriteLine(($errObj | ConvertTo-Json -Compress))
            [Console]::Out.Flush()
        }
    }
    exit 0
}

$singleResult = Invoke-VolumeOp -OpMode $Mode -OpValue $Value -OpMuted $Muted
Write-Output ($singleResult | ConvertTo-Json -Compress)
exit 0
