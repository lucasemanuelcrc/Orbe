"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.createDefaultData = createDefaultData;
exports.loadPersistedData = loadPersistedData;
exports.savePersistedData = savePersistedData;
const fs_1 = __importDefault(require("fs"));
const path_1 = __importDefault(require("path"));
const electron_1 = require("electron");
const DEFAULT_SETTINGS = {
    autoExpandOnHover: true,
    hideInFullscreen: true,
    focusDefaultMinutes: 25,
    soundEnabled: true,
};
const DEFAULT_FOCUS = {
    status: 'idle',
    durationSeconds: 25 * 60,
    remainingSeconds: 25 * 60,
    endTimeMs: null,
    completedAtMs: null,
};
function getDataFilePath() {
    return path_1.default.join(electron_1.app.getPath('userData'), 'ilhinha-data.json');
}
function createDefaultData() {
    return {
        settings: { ...DEFAULT_SETTINGS },
        focus: { ...DEFAULT_FOCUS },
        reminders: [],
    };
}
function sanitizeReminder(raw) {
    if (!raw || typeof raw !== 'object')
        return null;
    const r = raw;
    if (typeof r.id !== 'string' || typeof r.text !== 'string')
        return null;
    const repeat = r.repeat === 'daily' || r.repeat === 'weekdays' || r.repeat === 'none'
        ? r.repeat
        : 'none';
    return {
        id: r.id,
        text: r.text.trim(),
        dateISO: typeof r.dateISO === 'string' ? r.dateISO : new Date().toISOString().slice(0, 10),
        timeHHMM: typeof r.timeHHMM === 'string' ? r.timeHHMM : '09:00',
        repeat,
        completedAtMs: typeof r.completedAtMs === 'number' ? r.completedAtMs : null,
        snoozedUntilMs: typeof r.snoozedUntilMs === 'number' ? r.snoozedUntilMs : null,
        overdue: Boolean(r.overdue),
        createdAtMs: typeof r.createdAtMs === 'number' ? r.createdAtMs : Date.now(),
    };
}
function loadPersistedData() {
    const filePath = getDataFilePath();
    try {
        if (!fs_1.default.existsSync(filePath)) {
            const defaults = createDefaultData();
            savePersistedData(defaults);
            return defaults;
        }
        const rawText = fs_1.default.readFileSync(filePath, 'utf-8');
        const parsed = JSON.parse(rawText);
        const focusMinutes = typeof parsed.settings?.focusDefaultMinutes === 'number' &&
            parsed.settings.focusDefaultMinutes >= 1 &&
            parsed.settings.focusDefaultMinutes <= 180
            ? Math.round(parsed.settings.focusDefaultMinutes)
            : DEFAULT_SETTINGS.focusDefaultMinutes;
        const settings = {
            autoExpandOnHover: typeof parsed.settings?.autoExpandOnHover === 'boolean'
                ? parsed.settings.autoExpandOnHover
                : DEFAULT_SETTINGS.autoExpandOnHover,
            hideInFullscreen: typeof parsed.settings?.hideInFullscreen === 'boolean'
                ? parsed.settings.hideInFullscreen
                : DEFAULT_SETTINGS.hideInFullscreen,
            focusDefaultMinutes: focusMinutes,
            soundEnabled: typeof parsed.settings?.soundEnabled === 'boolean'
                ? parsed.settings.soundEnabled
                : DEFAULT_SETTINGS.soundEnabled,
        };
        const rawFocus = parsed.focus;
        const focusStatus = rawFocus?.status === 'running' || rawFocus?.status === 'paused' || rawFocus?.status === 'idle'
            ? rawFocus.status
            : 'idle';
        const durationSeconds = typeof rawFocus?.durationSeconds === 'number' && rawFocus.durationSeconds >= 60
            ? rawFocus.durationSeconds
            : settings.focusDefaultMinutes * 60;
        const remainingSeconds = typeof rawFocus?.remainingSeconds === 'number' && rawFocus.remainingSeconds >= 0
            ? rawFocus.remainingSeconds
            : durationSeconds;
        const focus = {
            status: focusStatus,
            durationSeconds,
            remainingSeconds,
            endTimeMs: typeof rawFocus?.endTimeMs === 'number' ? rawFocus.endTimeMs : null,
            completedAtMs: typeof rawFocus?.completedAtMs === 'number' ? rawFocus.completedAtMs : null,
        };
        const reminders = Array.isArray(parsed.reminders)
            ? parsed.reminders.map(sanitizeReminder).filter((x) => x !== null)
            : [];
        return { settings, focus, reminders };
    }
    catch {
        return createDefaultData();
    }
}
function savePersistedData(data) {
    const filePath = getDataFilePath();
    try {
        const dir = path_1.default.dirname(filePath);
        if (!fs_1.default.existsSync(dir)) {
            fs_1.default.mkdirSync(dir, { recursive: true });
        }
        const tmpPath = `${filePath}.tmp`;
        fs_1.default.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf-8');
        fs_1.default.renameSync(tmpPath, filePath);
    }
    catch {
        // Evita derrubar o app se houver falha pontual de escrita no disco
    }
}
