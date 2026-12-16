"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.MAX_NOTES_ITEMS = exports.MAX_CLIPBOARD_ITEMS = void 0;
exports.createDefaultSettings = createDefaultSettings;
exports.createDefaultData = createDefaultData;
exports.sanitizeFeatures = sanitizeFeatures;
exports.loadPersistedData = loadPersistedData;
exports.savePersistedData = savePersistedData;
const fs_1 = __importDefault(require("fs"));
const path_1 = __importDefault(require("path"));
const electron_1 = require("electron");
const VALID_PRESETS = [
    'top-left',
    'top-center',
    'top-right',
    'bottom-left',
    'bottom-center',
    'bottom-right',
];
const VALID_TONES = ['chime', 'bell', 'soft'];
const VALID_AMBIENT = ['none', 'rain', 'brown', 'binaural'];
const DEFAULT_POSITION = {
    mode: 'preset',
    preset: 'top-center',
    anchorX: 'center',
    x: 0,
    y: 0,
};
const DEFAULT_FEATURES = {
    media: { visible: true, enabled: true },
    focus: { visible: true, enabled: true },
    reminders: { visible: true, enabled: true },
    clipboard: { visible: true, enabled: true },
    notes: { visible: true },
};
const DEFAULT_SETTINGS = {
    autoExpandOnHover: false,
    autoMinimizeIdle: true,
    hideInFullscreen: true,
    focusDefaultMinutes: 25,
    focusBreakMinutes: 5,
    focusAutoCycle: false,
    soundEnabled: true,
    focusAlertTone: 'chime',
    reminderAlertTone: 'bell',
    ambientSound: 'none',
    ambientVolume: 35,
    globalShortcut: 'Alt+Space',
    launchAtStartup: false,
    showPcMonitor: false,
    straightAxisLock: true,
    features: {
        media: { ...DEFAULT_FEATURES.media },
        focus: { ...DEFAULT_FEATURES.focus },
        reminders: { ...DEFAULT_FEATURES.reminders },
        clipboard: { ...DEFAULT_FEATURES.clipboard },
        notes: { ...DEFAULT_FEATURES.notes },
    },
    position: { ...DEFAULT_POSITION },
};
const DEFAULT_FOCUS = {
    status: 'idle',
    phase: 'focus',
    completedCycles: 0,
    durationSeconds: 25 * 60,
    remainingSeconds: 25 * 60,
    endTimeMs: null,
    completedAtMs: null,
};
function getDataFilePath() {
    return path_1.default.join(electron_1.app.getPath('userData'), 'orbe-data.json');
}
function getLegacyDataFilePath() {
    return path_1.default.join(electron_1.app.getPath('userData'), 'ilhinha-data.json');
}
function createDefaultSettings() {
    return {
        ...DEFAULT_SETTINGS,
        features: {
            media: { ...DEFAULT_FEATURES.media },
            focus: { ...DEFAULT_FEATURES.focus },
            reminders: { ...DEFAULT_FEATURES.reminders },
            clipboard: { ...DEFAULT_FEATURES.clipboard },
            notes: { ...DEFAULT_FEATURES.notes },
        },
        position: { ...DEFAULT_POSITION },
    };
}
function createDefaultData() {
    return {
        settings: createDefaultSettings(),
        focus: { ...DEFAULT_FOCUS },
        reminders: [],
        clipboard: [],
        notes: [],
    };
}
function sanitizeFeatures(raw) {
    if (!raw || typeof raw !== 'object') {
        return createDefaultSettings().features;
    }
    const f = raw;
    const media = (f.media && typeof f.media === 'object' ? f.media : {});
    const focus = (f.focus && typeof f.focus === 'object' ? f.focus : {});
    const reminders = (f.reminders && typeof f.reminders === 'object'
        ? f.reminders
        : {});
    const clipboard = (f.clipboard && typeof f.clipboard === 'object'
        ? f.clipboard
        : {});
    const notes = (f.notes && typeof f.notes === 'object' ? f.notes : {});
    return {
        media: {
            visible: typeof media.visible === 'boolean' ? media.visible : DEFAULT_FEATURES.media.visible,
            enabled: typeof media.enabled === 'boolean' ? media.enabled : DEFAULT_FEATURES.media.enabled,
        },
        focus: {
            visible: typeof focus.visible === 'boolean' ? focus.visible : DEFAULT_FEATURES.focus.visible,
            enabled: typeof focus.enabled === 'boolean' ? focus.enabled : DEFAULT_FEATURES.focus.enabled,
        },
        reminders: {
            visible: typeof reminders.visible === 'boolean'
                ? reminders.visible
                : DEFAULT_FEATURES.reminders.visible,
            enabled: typeof reminders.enabled === 'boolean'
                ? reminders.enabled
                : DEFAULT_FEATURES.reminders.enabled,
        },
        clipboard: {
            visible: typeof clipboard.visible === 'boolean'
                ? clipboard.visible
                : DEFAULT_FEATURES.clipboard.visible,
            enabled: typeof clipboard.enabled === 'boolean'
                ? clipboard.enabled
                : DEFAULT_FEATURES.clipboard.enabled,
        },
        notes: {
            visible: typeof notes.visible === 'boolean' ? notes.visible : DEFAULT_FEATURES.notes.visible,
        },
    };
}
function anchorFromPreset(preset) {
    if (preset.endsWith('-left'))
        return 'left';
    if (preset.endsWith('-right'))
        return 'right';
    return 'center';
}
function sanitizePosition(raw) {
    if (!raw || typeof raw !== 'object') {
        return { ...DEFAULT_POSITION };
    }
    const p = raw;
    const mode = p.mode === 'manual' ? 'manual' : 'preset';
    const preset = typeof p.preset === 'string' && VALID_PRESETS.includes(p.preset)
        ? p.preset
        : 'top-center';
    const validAnchors = ['left', 'center', 'right', 'custom'];
    const anchorX = typeof p.anchorX === 'string' && validAnchors.includes(p.anchorX)
        ? p.anchorX
        : mode === 'preset'
            ? anchorFromPreset(preset)
            : 'custom';
    const x = typeof p.x === 'number' && Number.isFinite(p.x) ? Math.max(0, Math.round(p.x)) : 0;
    const y = typeof p.y === 'number' && Number.isFinite(p.y) ? Math.max(0, Math.round(p.y)) : 0;
    const anchorPillWidth = typeof p.anchorPillWidth === 'number' && Number.isFinite(p.anchorPillWidth)
        ? Math.min(240, Math.max(72, Math.round(p.anchorPillWidth)))
        : undefined;
    return anchorPillWidth !== undefined
        ? { mode, preset, anchorX, anchorPillWidth, x, y }
        : { mode, preset, anchorX, x, y };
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
exports.MAX_CLIPBOARD_ITEMS = 25;
exports.MAX_NOTES_ITEMS = 50;
function sanitizeClipboardItem(raw) {
    if (!raw || typeof raw !== 'object')
        return null;
    const c = raw;
    if (typeof c.id !== 'string' || typeof c.text !== 'string')
        return null;
    const text = c.text.slice(0, 12_000);
    if (!text.trim())
        return null;
    const now = Date.now();
    return {
        id: c.id,
        text,
        pinned: Boolean(c.pinned),
        createdAtMs: typeof c.createdAtMs === 'number' ? c.createdAtMs : now,
        updatedAtMs: typeof c.updatedAtMs === 'number' ? c.updatedAtMs : now,
    };
}
function sanitizeNoteItem(raw) {
    if (!raw || typeof raw !== 'object')
        return null;
    const n = raw;
    if (typeof n.id !== 'string' || typeof n.content !== 'string')
        return null;
    const now = Date.now();
    return {
        id: n.id,
        title: typeof n.title === 'string' ? n.title.slice(0, 80) : '',
        content: n.content.slice(0, 20_000),
        createdAtMs: typeof n.createdAtMs === 'number' ? n.createdAtMs : now,
        updatedAtMs: typeof n.updatedAtMs === 'number' ? n.updatedAtMs : now,
    };
}
function loadPersistedData() {
    const filePath = getDataFilePath();
    const legacyPath = getLegacyDataFilePath();
    try {
        let sourcePath = filePath;
        if (!fs_1.default.existsSync(filePath)) {
            if (fs_1.default.existsSync(legacyPath)) {
                sourcePath = legacyPath;
            }
            else {
                const defaults = createDefaultData();
                savePersistedData(defaults);
                return defaults;
            }
        }
        const rawText = fs_1.default.readFileSync(sourcePath, 'utf-8');
        const parsed = JSON.parse(rawText);
        const focusMinutes = typeof parsed.settings?.focusDefaultMinutes === 'number' &&
            parsed.settings.focusDefaultMinutes >= 1 &&
            parsed.settings.focusDefaultMinutes <= 180
            ? Math.round(parsed.settings.focusDefaultMinutes)
            : DEFAULT_SETTINGS.focusDefaultMinutes;
        const focusBreakMinutes = typeof parsed.settings?.focusBreakMinutes === 'number' &&
            parsed.settings.focusBreakMinutes >= 1 &&
            parsed.settings.focusBreakMinutes <= 60
            ? Math.round(parsed.settings.focusBreakMinutes)
            : DEFAULT_SETTINGS.focusBreakMinutes;
        const focusAlertTone = typeof parsed.settings?.focusAlertTone === 'string' &&
            VALID_TONES.includes(parsed.settings.focusAlertTone)
            ? parsed.settings.focusAlertTone
            : DEFAULT_SETTINGS.focusAlertTone;
        const reminderAlertTone = typeof parsed.settings?.reminderAlertTone === 'string' &&
            VALID_TONES.includes(parsed.settings.reminderAlertTone)
            ? parsed.settings.reminderAlertTone
            : DEFAULT_SETTINGS.reminderAlertTone;
        const ambientSound = typeof parsed.settings?.ambientSound === 'string' &&
            VALID_AMBIENT.includes(parsed.settings.ambientSound)
            ? parsed.settings.ambientSound
            : DEFAULT_SETTINGS.ambientSound;
        const ambientVolume = typeof parsed.settings?.ambientVolume === 'number' &&
            Number.isFinite(parsed.settings.ambientVolume)
            ? Math.max(0, Math.min(100, Math.round(parsed.settings.ambientVolume)))
            : DEFAULT_SETTINGS.ambientVolume;
        const globalShortcut = typeof parsed.settings?.globalShortcut === 'string'
            ? parsed.settings.globalShortcut.trim()
            : DEFAULT_SETTINGS.globalShortcut;
        const settings = {
            autoExpandOnHover: typeof parsed.settings?.autoExpandOnHover === 'boolean'
                ? parsed.settings.autoExpandOnHover
                : DEFAULT_SETTINGS.autoExpandOnHover,
            autoMinimizeIdle: typeof parsed.settings?.autoMinimizeIdle === 'boolean'
                ? parsed.settings.autoMinimizeIdle
                : DEFAULT_SETTINGS.autoMinimizeIdle,
            hideInFullscreen: typeof parsed.settings?.hideInFullscreen === 'boolean'
                ? parsed.settings.hideInFullscreen
                : DEFAULT_SETTINGS.hideInFullscreen,
            focusDefaultMinutes: focusMinutes,
            focusBreakMinutes,
            focusAutoCycle: typeof parsed.settings?.focusAutoCycle === 'boolean'
                ? parsed.settings.focusAutoCycle
                : DEFAULT_SETTINGS.focusAutoCycle,
            soundEnabled: typeof parsed.settings?.soundEnabled === 'boolean'
                ? parsed.settings.soundEnabled
                : DEFAULT_SETTINGS.soundEnabled,
            focusAlertTone,
            reminderAlertTone,
            ambientSound,
            ambientVolume,
            globalShortcut,
            launchAtStartup: typeof parsed.settings?.launchAtStartup === 'boolean'
                ? parsed.settings.launchAtStartup
                : DEFAULT_SETTINGS.launchAtStartup,
            showPcMonitor: typeof parsed.settings?.showPcMonitor === 'boolean'
                ? parsed.settings.showPcMonitor
                : DEFAULT_SETTINGS.showPcMonitor,
            straightAxisLock: typeof parsed.settings?.straightAxisLock === 'boolean'
                ? parsed.settings.straightAxisLock
                : DEFAULT_SETTINGS.straightAxisLock,
            features: sanitizeFeatures(parsed.settings?.features),
            position: sanitizePosition(parsed.settings?.position),
        };
        const rawFocus = parsed.focus;
        const focusStatus = rawFocus?.status === 'running' || rawFocus?.status === 'paused' || rawFocus?.status === 'idle'
            ? rawFocus.status
            : 'idle';
        const focusPhase = rawFocus?.phase === 'break' ? 'break' : 'focus';
        const completedCycles = typeof rawFocus?.completedCycles === 'number' &&
            Number.isFinite(rawFocus.completedCycles) &&
            rawFocus.completedCycles >= 0
            ? Math.floor(rawFocus.completedCycles)
            : 0;
        const phaseDefaultSec = (focusPhase === 'break' ? settings.focusBreakMinutes : settings.focusDefaultMinutes) * 60;
        const durationSeconds = typeof rawFocus?.durationSeconds === 'number' && rawFocus.durationSeconds >= 60
            ? rawFocus.durationSeconds
            : phaseDefaultSec;
        const remainingSeconds = typeof rawFocus?.remainingSeconds === 'number' && rawFocus.remainingSeconds >= 0
            ? rawFocus.remainingSeconds
            : durationSeconds;
        const focus = {
            status: focusStatus,
            phase: focusPhase,
            completedCycles,
            durationSeconds,
            remainingSeconds,
            endTimeMs: typeof rawFocus?.endTimeMs === 'number' ? rawFocus.endTimeMs : null,
            completedAtMs: typeof rawFocus?.completedAtMs === 'number' ? rawFocus.completedAtMs : null,
        };
        const reminders = Array.isArray(parsed.reminders)
            ? parsed.reminders.map(sanitizeReminder).filter((x) => x !== null)
            : [];
        const clipboard = Array.isArray(parsed.clipboard)
            ? parsed.clipboard
                .map(sanitizeClipboardItem)
                .filter((x) => x !== null)
                .slice(0, exports.MAX_CLIPBOARD_ITEMS)
            : [];
        const notes = Array.isArray(parsed.notes)
            ? parsed.notes
                .map(sanitizeNoteItem)
                .filter((x) => x !== null)
                .slice(0, exports.MAX_NOTES_ITEMS)
            : [];
        const result = { settings, focus, reminders, clipboard, notes };
        if (sourcePath === legacyPath) {
            savePersistedData(result);
        }
        return result;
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
