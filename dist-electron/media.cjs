"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.startMediaService = startMediaService;
exports.getCurrentMediaState = getCurrentMediaState;
exports.sendMediaAction = sendMediaAction;
exports.stopMediaService = stopMediaService;
const powershell_cjs_1 = require("./powershell.cjs");
const DEFAULT_MEDIA = {
    available: (0, powershell_cjs_1.isWindows)(),
    playing: false,
    status: 'None',
    title: '',
    artist: '',
    album: '',
    coverDataUrl: null,
    sourceApp: '',
};
let mediaProcess = null;
let currentMedia = { ...DEFAULT_MEDIA };
let stopped = false;
let restartTimer = null;
let onUpdateCb = null;
function notifyUpdate() {
    if (onUpdateCb) {
        onUpdateCb({ ...currentMedia });
    }
}
function launchListener() {
    if (stopped || !(0, powershell_cjs_1.isWindows)())
        return;
    if (mediaProcess && !mediaProcess.killed)
        return;
    const child = (0, powershell_cjs_1.spawnPowershellLongRunning)('smtc-listener.ps1', [], ['-MTA']);
    if (!child)
        return;
    mediaProcess = child;
    let buffer = '';
    let stderrBuffer = '';
    child.stderr?.setEncoding('utf8');
    child.stderr?.on('data', (chunk) => {
        stderrBuffer = (stderrBuffer + chunk).slice(-500);
    });
    child.stdout?.setEncoding('utf8');
    child.stdout?.on('data', (chunk) => {
        buffer += chunk;
        const lines = buffer.split(/\r?\n/);
        buffer = lines.pop() ?? '';
        for (const rawLine of lines) {
            const line = rawLine.trim();
            if (!line)
                continue;
            try {
                const parsed = JSON.parse(line);
                currentMedia = {
                    available: parsed.available !== false,
                    playing: Boolean(parsed.playing),
                    status: parsed.status === 'Playing' ||
                        parsed.status === 'Paused' ||
                        parsed.status === 'Stopped'
                        ? parsed.status
                        : 'None',
                    title: typeof parsed.title === 'string' ? parsed.title : '',
                    artist: typeof parsed.artist === 'string' ? parsed.artist : '',
                    album: typeof parsed.album === 'string' ? parsed.album : '',
                    coverDataUrl: typeof parsed.coverDataUrl === 'string' && parsed.coverDataUrl.startsWith('data:image/')
                        ? parsed.coverDataUrl
                        : null,
                    sourceApp: typeof parsed.sourceApp === 'string' ? parsed.sourceApp : '',
                    error: typeof parsed.error === 'string' ? parsed.error : undefined,
                };
                notifyUpdate();
            }
            catch {
                // ignora linha inválida parcial
            }
        }
    });
    child.on('exit', (code) => {
        if (mediaProcess === child) {
            mediaProcess = null;
        }
        if (!stopped && code && code !== 0 && !currentMedia.error && stderrBuffer.trim()) {
            currentMedia = {
                ...currentMedia,
                available: false,
                error: `Falha no serviço de mídia: ${stderrBuffer.trim().split(/\r?\n/)[0]}`,
            };
            notifyUpdate();
        }
        if (!stopped && (0, powershell_cjs_1.isWindows)()) {
            if (restartTimer)
                clearTimeout(restartTimer);
            restartTimer = setTimeout(() => {
                launchListener();
            }, 2500);
        }
    });
    child.on('error', () => {
        if (mediaProcess === child) {
            mediaProcess = null;
        }
    });
}
function startMediaService(onUpdate) {
    onUpdateCb = onUpdate;
    stopped = false;
    if ((0, powershell_cjs_1.isWindows)()) {
        launchListener();
    }
}
function getCurrentMediaState() {
    return { ...currentMedia };
}
function sendMediaAction(action) {
    (0, powershell_cjs_1.safeWriteStdin)(mediaProcess, `${JSON.stringify({ action })}\n`);
}
function stopMediaService() {
    stopped = true;
    if (restartTimer) {
        clearTimeout(restartTimer);
        restartTimer = null;
    }
    if (mediaProcess) {
        (0, powershell_cjs_1.safeEndStdin)(mediaProcess, '{"action":"quit"}\n');
        try {
            mediaProcess.kill();
        }
        catch {
            // ignora
        }
        mediaProcess = null;
    }
}
