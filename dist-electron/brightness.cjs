"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.getBrightness = getBrightness;
exports.setBrightness = setBrightness;
const powershell_cjs_1 = require("./powershell.cjs");
let lastKnownState = {
    supported: false,
    loading: false,
    method: 'none',
    value: 50,
    reason: 'Controle de brilho disponível apenas no Windows.',
};
function parseBrightnessOutput(stdout, fallbackValue = 50) {
    try {
        const parsed = JSON.parse(stdout);
        const val = typeof parsed.value === 'number' && Number.isFinite(parsed.value)
            ? Math.max(0, Math.min(100, Math.round(parsed.value)))
            : fallbackValue;
        const method = parsed.method === 'wmi' || parsed.method === 'ddcci' ? parsed.method : 'none';
        return {
            supported: Boolean(parsed.supported),
            loading: false,
            method,
            value: val,
            reason: typeof parsed.reason === 'string' ? parsed.reason : undefined,
        };
    }
    catch {
        return {
            supported: false,
            loading: false,
            method: 'none',
            value: fallbackValue,
            reason: 'Não foi possível ler o brilho do monitor atual.',
        };
    }
}
async function getBrightness() {
    if (!(0, powershell_cjs_1.isWindows)()) {
        return lastKnownState;
    }
    const res = await (0, powershell_cjs_1.runPowershellOnce)('brightness.ps1', ['-Mode', 'get'], 6000);
    if (!res.ok || !res.stdout) {
        lastKnownState = {
            supported: false,
            loading: false,
            method: 'none',
            value: lastKnownState.value,
            reason: 'Seu monitor não aceita controle de brilho por software.',
        };
        return lastKnownState;
    }
    lastKnownState = parseBrightnessOutput(res.stdout, lastKnownState.value);
    return lastKnownState;
}
async function setBrightness(value) {
    const clamped = Math.max(0, Math.min(100, Math.round(value)));
    if (!(0, powershell_cjs_1.isWindows)()) {
        return lastKnownState;
    }
    const res = await (0, powershell_cjs_1.runPowershellOnce)('brightness.ps1', ['-Mode', 'set', '-Value', String(clamped)], 6000);
    if (!res.ok || !res.stdout) {
        return {
            supported: false,
            loading: false,
            method: 'none',
            value: clamped,
            reason: 'Não foi possível aplicar o brilho neste monitor.',
        };
    }
    lastKnownState = parseBrightnessOutput(res.stdout, clamped);
    return lastKnownState;
}
