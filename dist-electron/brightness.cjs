"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.startBrightnessService = startBrightnessService;
exports.getBrightness = getBrightness;
exports.setBrightness = setBrightness;
exports.stopBrightnessService = stopBrightnessService;
const powershell_cjs_1 = require("./powershell.cjs");
let workerProcess = null;
let stopped = false;
let nextRequestId = 1;
const pendingRequests = new Map();
let lastKnownState = {
    supported: false,
    loading: false,
    method: 'none',
    value: 50,
    reason: 'Controle de brilho disponível apenas no Windows.',
};
// Fila latest-wins para evitar acúmulo de comandos DDC/CI durante arraste contínuo
let activeSetPromise = null;
let queuedSetValue = null;
function parseWorkerResponse(raw, fallbackValue) {
    const val = typeof raw.value === 'number' && Number.isFinite(raw.value)
        ? Math.max(0, Math.min(100, Math.round(raw.value)))
        : fallbackValue;
    const method = raw.method === 'wmi' || raw.method === 'ddcci' ? raw.method : 'none';
    return {
        supported: Boolean(raw.supported),
        loading: false,
        method,
        value: val,
        reason: typeof raw.reason === 'string' ? raw.reason : undefined,
    };
}
function ensureWorker() {
    if (stopped || !(0, powershell_cjs_1.isWindows)())
        return null;
    if (workerProcess && !workerProcess.killed)
        return workerProcess;
    const child = (0, powershell_cjs_1.spawnPowershellLongRunning)('brightness.ps1', ['-Worker']);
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
                const parsedState = parseWorkerResponse(parsed, lastKnownState.value);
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
function sendWorkerCommand(action, value, timeoutMs = 7000) {
    if (!(0, powershell_cjs_1.isWindows)()) {
        return Promise.resolve({ ...lastKnownState });
    }
    const child = ensureWorker();
    if (!child || !child.stdin || child.stdin.destroyed) {
        return Promise.resolve({
            supported: false,
            loading: false,
            method: 'none',
            value: value ?? lastKnownState.value,
            reason: 'Não foi possível iniciar o controle de brilho.',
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
            const payload = action === 'set' ? { id, action, value } : { id, action };
            child.stdin.write(`${JSON.stringify(payload)}\n`);
        }
        catch {
            clearTimeout(timer);
            pendingRequests.delete(id);
            resolve({ ...lastKnownState, loading: false });
        }
    });
}
function startBrightnessService() {
    stopped = false;
    if ((0, powershell_cjs_1.isWindows)()) {
        ensureWorker();
    }
}
async function getBrightness() {
    if (!(0, powershell_cjs_1.isWindows)()) {
        return { ...lastKnownState };
    }
    return sendWorkerCommand('get', undefined, 8000);
}
async function setBrightness(value) {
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
                result = await sendWorkerCommand('set', nextVal, 5000);
            }
        }
        finally {
            activeSetPromise = null;
        }
        return result;
    })();
    return activeSetPromise;
}
function stopBrightnessService() {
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
