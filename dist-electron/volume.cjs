"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.startVolumeService = startVolumeService;
exports.getVolume = getVolume;
exports.setVolume = setVolume;
exports.setVolumeMuted = setVolumeMuted;
exports.stopVolumeService = stopVolumeService;
const powershell_cjs_1 = require("./powershell.cjs");
let workerProcess = null;
let stopped = false;
let nextRequestId = 1;
const pendingRequests = new Map();
let lastKnownState = {
    supported: false,
    loading: false,
    value: 50,
    muted: false,
    reason: 'Controle de volume disponível apenas no Windows.',
};
let activeSetPromise = null;
let queuedSetValue = null;
function parseWorkerResponse(raw, fallback) {
    const val = typeof raw.value === 'number' && Number.isFinite(raw.value)
        ? Math.max(0, Math.min(100, Math.round(raw.value)))
        : fallback.value;
    return {
        supported: Boolean(raw.supported),
        loading: false,
        value: val,
        muted: typeof raw.muted === 'boolean' ? raw.muted : fallback.muted,
        reason: typeof raw.reason === 'string' ? raw.reason : undefined,
    };
}
function ensureWorker() {
    if (stopped || !(0, powershell_cjs_1.isWindows)())
        return null;
    if (workerProcess && !workerProcess.killed)
        return workerProcess;
    const child = (0, powershell_cjs_1.spawnPowershellLongRunning)('volume.ps1', ['-Worker']);
    if (!child)
        return null;
    workerProcess = child;
    let buffer = '';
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
                const parsedState = parseWorkerResponse(parsed, lastKnownState);
                lastKnownState = parsedState;
                if (typeof parsed.id === 'number') {
                    const resolver = pendingRequests.get(parsed.id);
                    if (resolver) {
                        pendingRequests.delete(parsed.id);
                        resolver(parsedState);
                    }
                }
            }
            catch {
                // ignora linha parcial
            }
        }
    });
    const rejectAllPending = () => {
        if (workerProcess === child) {
            workerProcess = null;
        }
        for (const [id, resolver] of pendingRequests.entries()) {
            pendingRequests.delete(id);
            resolver({
                ...lastKnownState,
                loading: false,
            });
        }
    };
    child.on('exit', rejectAllPending);
    child.on('error', rejectAllPending);
    return child;
}
function sendWorkerCommand(action, opts, timeoutMs = 5000) {
    if (!(0, powershell_cjs_1.isWindows)()) {
        return Promise.resolve({ ...lastKnownState });
    }
    const child = ensureWorker();
    if (!child || !child.stdin || child.stdin.destroyed) {
        return Promise.resolve({
            supported: false,
            loading: false,
            value: opts?.value ?? lastKnownState.value,
            muted: opts?.muted ?? lastKnownState.muted,
            reason: 'Não foi possível iniciar o controle de volume.',
        });
    }
    const id = nextRequestId++;
    return new Promise((resolve) => {
        const timer = setTimeout(() => {
            if (pendingRequests.has(id)) {
                pendingRequests.delete(id);
                resolve({ ...lastKnownState, loading: false });
            }
        }, timeoutMs);
        pendingRequests.set(id, (state) => {
            clearTimeout(timer);
            resolve(state);
        });
        try {
            const payload = {
                id,
                action,
                ...(typeof opts?.value === 'number' ? { value: opts.value } : {}),
                ...(typeof opts?.muted === 'boolean' ? { muted: opts.muted } : {}),
            };
            child.stdin.write(`${JSON.stringify(payload)}\n`);
        }
        catch {
            clearTimeout(timer);
            pendingRequests.delete(id);
            resolve({ ...lastKnownState, loading: false });
        }
    });
}
function startVolumeService() {
    stopped = false;
    if ((0, powershell_cjs_1.isWindows)()) {
        ensureWorker();
    }
}
async function getVolume() {
    if (!(0, powershell_cjs_1.isWindows)()) {
        return { ...lastKnownState };
    }
    return sendWorkerCommand('get', undefined, 5000);
}
async function setVolume(value) {
    const clamped = Math.max(0, Math.min(100, Math.round(value)));
    if (!(0, powershell_cjs_1.isWindows)()) {
        return { ...lastKnownState, value: clamped };
    }
    queuedSetValue = clamped;
    if (activeSetPromise) {
        return activeSetPromise;
    }
    activeSetPromise = (async () => {
        let result = lastKnownState;
        try {
            while (queuedSetValue !== null && !stopped) {
                const nextVal = queuedSetValue;
                queuedSetValue = null;
                result = await sendWorkerCommand('set', { value: nextVal }, 4000);
            }
        }
        finally {
            activeSetPromise = null;
        }
        return result;
    })();
    return activeSetPromise;
}
async function setVolumeMuted(muted) {
    if (!(0, powershell_cjs_1.isWindows)()) {
        return { ...lastKnownState, muted };
    }
    return sendWorkerCommand('mute', { muted }, 4000);
}
function stopVolumeService() {
    stopped = true;
    queuedSetValue = null;
    if (workerProcess) {
        try {
            if (workerProcess.stdin && !workerProcess.stdin.destroyed) {
                workerProcess.stdin.write('{"action":"quit"}\n');
                workerProcess.stdin.end();
            }
        }
        catch {
            // ignora
        }
        try {
            workerProcess.kill();
        }
        catch {
            // ignora
        }
        workerProcess = null;
    }
}
