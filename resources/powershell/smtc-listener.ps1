$ErrorActionPreference = 'Continue'
[Console]::InputEncoding = [System.Text.Encoding]::UTF8
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$OutputEncoding = [System.Text.Encoding]::UTF8

Add-Type -AssemblyName System.Runtime.WindowsRuntime

$asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
    $_.Name -eq 'AsTask' -and
    $_.IsGenericMethodDefinition -and
    $_.GetGenericArguments().Count -eq 1 -and
    $_.GetParameters().Count -eq 1 -and
    $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
}) | Select-Object -First 1

function Emit-JsonLine {
    param([hashtable]$Payload)
    $json = $Payload | ConvertTo-Json -Compress -Depth 4
    [Console]::Out.WriteLine($json)
    [Console]::Out.Flush()
}

if ($null -eq $asTaskGeneric) {
    Emit-JsonLine @{
        available = $false
        playing = $false
        status = "None"
        title = ""
        artist = ""
        album = ""
        coverDataUrl = $null
        sourceApp = ""
        error = "WinRT AsTask indisponivel neste PowerShell."
    }
    exit 1
}

function Await-WinRtOp {
    param(
        $WinRtTask,
        [Type]$ResultType,
        [int]$TimeoutMs = 2500
    )
    if ($null -eq $WinRtTask) { return $null }
    try {
        $asTask = $asTaskGeneric.MakeGenericMethod($ResultType)
        $netTask = $asTask.Invoke($null, @($WinRtTask))
        if ($netTask.Wait($TimeoutMs)) {
            return $netTask.Result
        }
        return $null
    } catch {
        return $null
    }
}

try {
    $null = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager, Windows.Media.Control, ContentType = WindowsRuntime]
    $null = [Windows.Media.Control.GlobalSystemMediaTransportControlsSession, Windows.Media.Control, ContentType = WindowsRuntime]
    $null = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties, Windows.Media.Control, ContentType = WindowsRuntime]
    $null = [Windows.Storage.Streams.IRandomAccessStreamWithContentType, Windows.Storage.Streams, ContentType = WindowsRuntime]
    $null = [Windows.Storage.Streams.DataReader, Windows.Storage.Streams, ContentType = WindowsRuntime]
} catch {
    Emit-JsonLine @{
        available = $false
        playing = $false
        status = "None"
        title = ""
        artist = ""
        album = ""
        coverDataUrl = $null
        sourceApp = ""
        error = "Tipos SMTC do Windows nao puderam ser carregados."
    }
    exit 1
}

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
        $stream = Await-WinRtOp -WinRtTask ($ThumbRef.OpenReadAsync()) -ResultType ([Windows.Storage.Streams.IRandomAccessStreamWithContentType]) -TimeoutMs 1500
        if ($null -eq $stream) { return $null }
        $size = [uint32]$stream.Size
        if ($size -eq 0 -or $size -gt 2097152) {
            $stream.Dispose()
            return $null
        }
        $reader = [Windows.Storage.Streams.DataReader]::new($stream.GetInputStreamAt(0))
        $bytesLoaded = Await-WinRtOp -WinRtTask ($reader.LoadAsync($size)) -ResultType ([uint32]) -TimeoutMs 1500
        if ($null -eq $bytesLoaded -or $bytesLoaded -le 0) {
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
    $sessionManager = Await-WinRtOp -WinRtTask ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]::RequestAsync()) -ResultType ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]) -TimeoutMs 5000
} catch {
    $sessionManager = $null
}

if ($null -eq $sessionManager) {
    Emit-JsonLine @{
        available = $false
        playing = $false
        status = "None"
        title = ""
        artist = ""
        album = ""
        coverDataUrl = $null
        sourceApp = ""
        error = "SMTC indisponivel ao iniciar o gerenciador de sessoes."
    }
    exit 1
}

$lastSignature = ""
$cachedTrackKey = ""
$cachedCover = $null
$lastSelectedAppId = ""

$stdinStream = [Console]::OpenStandardInput()
$stdinReader = [System.IO.StreamReader]::new($stdinStream, [System.Text.Encoding]::UTF8)
$readTask = $stdinReader.ReadLineAsync()

function Select-BestSessionInfo {
    param($Manager)

    $candidates = New-Object System.Collections.Generic.List[object]
    $seenAppIds = New-Object System.Collections.Generic.HashSet[string]

    $currentSession = $null
    try {
        $currentSession = $Manager.GetCurrentSession()
    } catch {
        $currentSession = $null
    }

    $allSessions = @()
    try {
        $rawList = $Manager.GetSessions()
        if ($null -ne $rawList) {
            $allSessions = @($rawList)
        }
    } catch {
        $allSessions = @()
    }

    $orderedSessions = New-Object System.Collections.Generic.List[object]
    if ($null -ne $currentSession) {
        $orderedSessions.Add($currentSession)
    }
    foreach ($s in $allSessions) {
        if ($null -ne $s) {
            $orderedSessions.Add($s)
        }
    }

    foreach ($session in $orderedSessions) {
        $appId = ""
        try { $appId = [string]$session.SourceAppUserModelId } catch { $appId = "" }
        $isCurrent = ($null -ne $currentSession -and $session -eq $currentSession)
        $dedupKey = "$appId|$isCurrent"
        if (-not $seenAppIds.Add($dedupKey)) { continue }

        $rawStatus = "Stopped"
        try {
            $playbackInfo = $session.GetPlaybackInfo()
            if ($null -ne $playbackInfo) {
                $rawStatus = $playbackInfo.PlaybackStatus.ToString()
            }
        } catch {
            $rawStatus = "Stopped"
        }

        $mappedStatus = switch ($rawStatus) {
            "Playing" { "Playing" }
            "Paused"  { "Paused" }
            "Stopped" { "Stopped" }
            default   { "Paused" }
        }

        $props = $null
        try {
            $props = Await-WinRtOp -WinRtTask ($session.TryGetMediaPropertiesAsync()) -ResultType ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties]) -TimeoutMs 1500
        } catch {
            $props = $null
        }

        $title = if ($null -ne $props -and $null -ne $props.Title) { ([string]$props.Title).Trim() } else { "" }
        $artist = if ($null -ne $props -and $null -ne $props.Artist) { ([string]$props.Artist).Trim() } else { "" }
        $album = if ($null -ne $props -and $null -ne $props.AlbumTitle) { ([string]$props.AlbumTitle).Trim() } else { "" }

        if ([string]::IsNullOrWhiteSpace($title) -and $mappedStatus -ne "Playing") {
            continue
        }

        $score = 0
        if ($mappedStatus -eq "Playing") { $score += 100 }
        elseif ($mappedStatus -eq "Paused") { $score += 40 }
        if (-not [string]::IsNullOrWhiteSpace($title)) { $score += 20 }
        if ($isCurrent) { $score += 5 }

        $candidates.Add([PSCustomObject]@{
            Score = $score
            Session = $session
            Props = $props
            Status = $mappedStatus
            Title = $title
            Artist = $artist
            Album = $album
            AppId = $appId
            SourceApp = (Format-SourceApp -AppId $appId)
        })
    }

    if ($candidates.Count -eq 0) {
        return $null
    }

    return ($candidates | Sort-Object -Property Score -Descending | Select-Object -First 1)
}

function Get-CurrentMediaObject {
    param($Manager)

    $best = Select-BestSessionInfo -Manager $Manager
    if ($null -eq $best) {
        $script:lastSelectedAppId = ""
        $script:cachedTrackKey = ""
        $script:cachedCover = $null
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

    $script:lastSelectedAppId = $best.AppId
    $trackKey = "$($best.Title)|$($best.Artist)|$($best.Album)|$($best.SourceApp)"
    if ([string]::IsNullOrWhiteSpace($best.Title)) {
        $script:cachedTrackKey = ""
        $script:cachedCover = $null
    } elseif ($trackKey -ne $script:cachedTrackKey) {
        $script:cachedTrackKey = $trackKey
        $script:cachedCover = if ($null -ne $best.Props) { Read-ThumbnailDataUrl -ThumbRef $best.Props.Thumbnail } else { $null }
    }

    return @{
        available = $true
        playing = ($best.Status -eq "Playing")
        status = $best.Status
        title = $best.Title
        artist = $best.Artist
        album = $best.Album
        coverDataUrl = $script:cachedCover
        sourceApp = $best.SourceApp
    }
}

function Invoke-MediaCommand {
    param(
        $Manager,
        [string]$Action
    )
    try {
        $best = Select-BestSessionInfo -Manager $Manager
        $session = if ($null -ne $best) { $best.Session } else { $Manager.GetCurrentSession() }
        if ($null -eq $session) { return }
        switch ($Action) {
            "playpause" {
                $null = Await-WinRtOp -WinRtTask ($session.TryTogglePlayPauseAsync()) -ResultType ([bool]) -TimeoutMs 1500
            }
            "next" {
                $null = Await-WinRtOp -WinRtTask ($session.TrySkipNextAsync()) -ResultType ([bool]) -TimeoutMs 1500
            }
            "previous" {
                $null = Await-WinRtOp -WinRtTask ($session.TrySkipPreviousAsync()) -ResultType ([bool]) -TimeoutMs 1500
            }
        }
    } catch {
        # ignora erro de sessao encerrada
    }
}

while ($true) {
    $forceEmit = $false

    if ($null -ne $readTask -and $readTask.IsCompleted) {
        $line = $null
        try {
            $line = $readTask.Result
        } catch {
            $line = $null
        }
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
        $readTask = $stdinReader.ReadLineAsync()
    }

    try {
        $state = Get-CurrentMediaObject -Manager $sessionManager
        $sig = "$($state.status)|$($state.title)|$($state.artist)|$($state.album)|$($state.sourceApp)|$($null -ne $state.coverDataUrl)"
        if ($forceEmit -or $sig -ne $lastSignature) {
            $lastSignature = $sig
            Emit-JsonLine $state
        }
    } catch {
        # mantem loop ativo mesmo apos falhas pontuais do SMTC
    }

    Start-Sleep -Milliseconds 350
}
