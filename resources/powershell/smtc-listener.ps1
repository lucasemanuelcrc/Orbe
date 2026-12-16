$ErrorActionPreference = 'SilentlyContinue'
[Console]::InputEncoding = [System.Text.Encoding]::UTF8
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$OutputEncoding = [System.Text.Encoding]::UTF8

Add-Type -AssemblyName System.Runtime.WindowsRuntime

$asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
    $_.Name -eq 'AsTask' -and
    $_.GetParameters().Count -eq 1 -and
    $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
})[0]

function Await-WinRtOp {
    param(
        $WinRtTask,
        [Type]$ResultType
    )
    if ($null -eq $WinRtTask) { return $null }
    $asTask = $asTaskGeneric.MakeGenericMethod($ResultType)
    $netTask = $asTask.Invoke($null, @($WinRtTask))
    $netTask.Wait(-1) | Out-Null
    return $netTask.Result
}

$null = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager, Windows.Media.Control, ContentType = WindowsRuntime]
$null = [Windows.Media.Control.GlobalSystemMediaTransportControlsSession, Windows.Media.Control, ContentType = WindowsRuntime]
$null = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties, Windows.Media.Control, ContentType = WindowsRuntime]
$null = [Windows.Storage.Streams.IRandomAccessStreamWithContentType, Windows.Storage.Streams, ContentType = WindowsRuntime]
$null = [Windows.Storage.Streams.DataReader, Windows.Storage.Streams, ContentType = WindowsRuntime]

function Format-SourceApp {
    param([string]$AppId)
    if ([string]::IsNullOrWhiteSpace($AppId)) { return "" }
    $lower = $AppId.ToLowerInvariant()
    if ($lower -like "*spotify*") { return "Spotify" }
    if ($lower -like "*chrome*") { return "Google Chrome" }
    if ($lower -like "*msedge*") { return "Microsoft Edge" }
    if ($lower -like "*firefox*") { return "Firefox" }
    if ($lower -like "*brave*") { return "Brave" }
    if ($lower -like "*opera*") { return "Opera" }
    if ($lower -like "*vlc*") { return "VLC" }
    if ($lower -like "*music*" -or $lower -like "*zunemusic*") { return "Media Player" }
    $clean = ($AppId -split '!')[-1] -replace '\.exe$', ''
    return $clean
}

function Read-ThumbnailDataUrl {
    param($ThumbRef)
    if ($null -eq $ThumbRef) { return $null }
    try {
        $stream = Await-WinRtOp -WinRtTask ($ThumbRef.OpenReadAsync()) -ResultType ([Windows.Storage.Streams.IRandomAccessStreamWithContentType])
        if ($null -eq $stream) { return $null }
        $size = [uint32]$stream.Size
        if ($size -eq 0 -or $size -gt 2097152) {
            $stream.Dispose()
            return $null
        }
        $reader = [Windows.Storage.Streams.DataReader]::new($stream.GetInputStreamAt(0))
        $bytesLoaded = Await-WinRtOp -WinRtTask ($reader.LoadAsync($size)) -ResultType ([uint32])
        if ($bytesLoaded -le 0) {
            $reader.Dispose()
            $stream.Dispose()
            return $null
        }
        $buffer = New-Object byte[] $bytesLoaded
        $reader.ReadBytes($buffer)
        $contentType = $stream.ContentType
        if ([string]::IsNullOrWhiteSpace($contentType)) {
            $contentType = "image/jpeg"
        }
        $reader.Dispose()
        $stream.Dispose()
        $b64 = [Convert]::ToBase64String($buffer)
        return "data:$contentType;base64,$b64"
    } catch {
        return $null
    }
}

$sessionManager = $null
try {
    $sessionManager = Await-WinRtOp -WinRtTask ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]::RequestAsync()) -ResultType ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager])
} catch {
    $errPayload = @{
        available = $false
        playing = $false
        status = "None"
        title = ""
        artist = ""
        album = ""
        coverDataUrl = $null
        sourceApp = ""
        error = "SMTC indisponivel neste sistema."
    } | ConvertTo-Json -Compress
    [Console]::Out.WriteLine($errPayload)
    [Console]::Out.Flush()
    exit 0
}

$lastSignature = ""
$cachedTrackKey = ""
$cachedCover = $null
$readTask = [Console]::In.ReadLineAsync()

function Get-CurrentMediaObject {
    param($Manager)
    $session = $null
    try {
        $session = $Manager.GetCurrentSession()
    } catch {
        $session = $null
    }

    if ($null -eq $session) {
        return @{
            available = $true
            playing = $false
            status = "None"
            title = ""
            artist = ""
            album = ""
            coverDataUrl = $null
            sourceApp = ""
        }
    }

    $playbackInfo = $session.GetPlaybackInfo()
    $rawStatus = if ($null -ne $playbackInfo) { $playbackInfo.PlaybackStatus.ToString() } else { "Stopped" }
    $mappedStatus = switch ($rawStatus) {
        "Playing" { "Playing" }
        "Paused"  { "Paused" }
        "Stopped" { "Stopped" }
        default   { "Paused" }
    }

    $props = $null
    try {
        $props = Await-WinRtOp -WinRtTask ($session.TryGetMediaPropertiesAsync()) -ResultType ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties])
    } catch {
        $props = $null
    }

    $title = if ($null -ne $props -and $null -ne $props.Title) { [string]$props.Title } else { "" }
    $artist = if ($null -ne $props -and $null -ne $props.Artist) { [string]$props.Artist } else { "" }
    $album = if ($null -ne $props -and $null -ne $props.AlbumTitle) { [string]$props.AlbumTitle } else { "" }
    $sourceApp = Format-SourceApp -AppId ([string]$session.SourceAppUserModelId)

    $trackKey = "$title|$artist|$album|$sourceApp"
    if ([string]::IsNullOrWhiteSpace($title)) {
        $script:cachedTrackKey = ""
        $script:cachedCover = $null
    } elseif ($trackKey -ne $script:cachedTrackKey) {
        $script:cachedTrackKey = $trackKey
        $script:cachedCover = if ($null -ne $props) { Read-ThumbnailDataUrl -ThumbRef $props.Thumbnail } else { $null }
    }

    return @{
        available = $true
        playing = ($mappedStatus -eq "Playing")
        status = $mappedStatus
        title = $title.Trim()
        artist = $artist.Trim()
        album = $album.Trim()
        coverDataUrl = $script:cachedCover
        sourceApp = $sourceApp
    }
}

function Invoke-MediaCommand {
    param(
        $Manager,
        [string]$Action
    )
    try {
        $session = $Manager.GetCurrentSession()
        if ($null -eq $session) { return }
        switch ($Action) {
            "playpause" {
                $null = Await-WinRtOp -WinRtTask ($session.TryTogglePlayPauseAsync()) -ResultType ([bool])
            }
            "next" {
                $null = Await-WinRtOp -WinRtTask ($session.TrySkipNextAsync()) -ResultType ([bool])
            }
            "previous" {
                $null = Await-WinRtOp -WinRtTask ($session.TrySkipPreviousAsync()) -ResultType ([bool])
            }
        }
    } catch {
        # ignora erro de sessão encerrada
    }
}

while ($true) {
    $forceEmit = $false

    if ($null -ne $readTask -and $readTask.IsCompleted) {
        $line = $readTask.Result
        if ($null -eq $line) {
            break
        }
        $trimmed = $line.Trim()
        if ($trimmed.Length -gt 0) {
            try {
                $cmd = $trimmed | ConvertFrom-Json
                if ($cmd.action -eq "quit") {
                    break
                }
                if ($cmd.action -in @("playpause", "next", "previous")) {
                    Invoke-MediaCommand -Manager $sessionManager -Action ([string]$cmd.action)
                    $forceEmit = $true
                }
            } catch {
                # ignora comando malformado
            }
        }
        $readTask = [Console]::In.ReadLineAsync()
    }

    try {
        $state = Get-CurrentMediaObject -Manager $sessionManager
        $sig = "$($state.status)|$($state.title)|$($state.artist)|$($state.album)|$($state.sourceApp)|$($null -ne $state.coverDataUrl)"
        if ($forceEmit -or $sig -ne $lastSignature) {
            $lastSignature = $sig
            $json = $state | ConvertTo-Json -Compress
            [Console]::Out.WriteLine($json)
            [Console]::Out.Flush()
        }
    } catch {
        # mantém loop ativo mesmo após falhas pontuais do SMTC
    }

    Start-Sleep -Milliseconds 350
}
