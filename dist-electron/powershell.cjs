"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.isWindows = isWindows;
exports.resolvePowershellScript = resolvePowershellScript;
exports.resolveResourceAsset = resolveResourceAsset;
exports.trackChildProcess = trackChildProcess;
exports.runPowershellOnce = runPowershellOnce;
exports.spawnPowershellLongRunning = spawnPowershellLongRunning;
exports.terminateAllChildProcesses = terminateAllChildProcesses;
const child_process_1 = require("child_process");
const fs_1 = __importDefault(require("fs"));
const path_1 = __importDefault(require("path"));
const electron_1 = require("electron");
const activeChildren = new Set();
function isWindows() {
    return process.platform === 'win32';
}
function resolvePowershellScript(scriptName) {
    const basePath = electron_1.app.isPackaged
        ? path_1.default.join(process.resourcesPath, 'powershell')
        : path_1.default.join(electron_1.app.getAppPath(), 'resources', 'powershell');
    return path_1.default.join(basePath, scriptName);
}
function resolveResourceAsset(fileName) {
    if (electron_1.app.isPackaged) {
        const inResources = path_1.default.join(process.resourcesPath, fileName);
        if (fs_1.default.existsSync(inResources))
            return inResources;
        return path_1.default.join(electron_1.app.getAppPath(), 'resources', fileName);
    }
    return path_1.default.join(electron_1.app.getAppPath(), 'resources', fileName);
}
function trackChildProcess(child) {
    activeChildren.add(child);
    const cleanup = () => {
        activeChildren.delete(child);
    };
    child.once('exit', cleanup);
    child.once('error', cleanup);
}
function runPowershellOnce(scriptName, args = [], timeoutMs = 5000) {
    return new Promise((resolve) => {
        if (!isWindows()) {
            resolve({ ok: false, stdout: '', stderr: 'Recurso disponível apenas no Windows.' });
            return;
        }
        const scriptPath = resolvePowershellScript(scriptName);
        if (!fs_1.default.existsSync(scriptPath)) {
            resolve({ ok: false, stdout: '', stderr: `Script não encontrado: ${scriptName}` });
            return;
        }
        const psArgs = [
            '-NoProfile',
            '-NonInteractive',
            '-ExecutionPolicy',
            'Bypass',
            '-File',
            scriptPath,
            ...args,
        ];
        const child = (0, child_process_1.execFile)('powershell.exe', psArgs, {
            encoding: 'utf8',
            timeout: timeoutMs,
            windowsHide: true,
            maxBuffer: 2 * 1024 * 1024,
        }, (error, stdout, stderr) => {
            if (error) {
                resolve({
                    ok: false,
                    stdout: (stdout || '').trim(),
                    stderr: (stderr || error.message || '').trim(),
                });
                return;
            }
            resolve({
                ok: true,
                stdout: (stdout || '').trim(),
                stderr: (stderr || '').trim(),
            });
        });
        trackChildProcess(child);
    });
}
function spawnPowershellLongRunning(scriptName, args = [], extraFlags = []) {
    if (!isWindows()) {
        return null;
    }
    const scriptPath = resolvePowershellScript(scriptName);
    if (!fs_1.default.existsSync(scriptPath)) {
        return null;
    }
    const psArgs = [
        ...extraFlags,
        '-NoProfile',
        '-NonInteractive',
        '-ExecutionPolicy',
        'Bypass',
        '-File',
        scriptPath,
        ...args,
    ];
    const child = (0, child_process_1.spawn)('powershell.exe', psArgs, {
        stdio: ['pipe', 'pipe', 'pipe'],
        windowsHide: true,
    });
    trackChildProcess(child);
    return child;
}
function terminateAllChildProcesses() {
    for (const child of Array.from(activeChildren)) {
        try {
            if (child.stdin && !child.stdin.destroyed) {
                child.stdin.write('{"action":"quit"}\n');
                child.stdin.end();
            }
        }
        catch {
            // ignora erro ao escrever no stdin encerrado
        }
        try {
            if (child.pid && !child.killed) {
                child.kill('SIGTERM');
            }
        }
        catch {
            // ignora erro ao matar processo
        }
        if (isWindows() && child.pid) {
            try {
                (0, child_process_1.spawn)('taskkill', ['/PID', String(child.pid), '/T', '/F'], {
                    windowsHide: true,
                    stdio: 'ignore',
                    detached: false,
                });
            }
            catch {
                // fallback silencioso
            }
        }
    }
    activeChildren.clear();
}
