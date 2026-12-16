"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.showWindowsNotification = showWindowsNotification;
const path_1 = __importDefault(require("path"));
const electron_1 = require("electron");
const powershell_cjs_1 = require("./powershell.cjs");
const media_cjs_1 = require("./media.cjs");
const brightness_cjs_1 = require("./brightness.cjs");
const storage_cjs_1 = require("./storage.cjs");
const WIN_WIDTH = 440;
const WIN_HEIGHT = 440;
let mainWindow = null;
let tray = null;
let isQuitting = false;
let isExpanded = false;
let hiddenByFullscreen = false;
let fullscreenTimer = null;
let cursorWatchTimer = null;
let schedulerTimer = null;
let fullscreenCheckBusy = false;
let pendingFocusStartupAlert = false;
let persisted = {
    settings: {
        autoExpandOnHover: true,
        hideInFullscreen: true,
        focusDefaultMinutes: 25,
        soundEnabled: true,
    },
    focus: {
        status: 'idle',
        durationSeconds: 25 * 60,
        remainingSeconds: 25 * 60,
        endTimeMs: null,
        completedAtMs: null,
    },
    reminders: [],
};
let firingReminderId = null;
let focusJustFinished = false;
function getSnapshot() {
    return {
        settings: { ...persisted.settings },
        focus: { ...persisted.focus },
        reminders: persisted.reminders.map((r) => ({ ...r })),
        firingReminderId,
        focusJustFinished,
    };
}
function broadcastState() {
    if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('app:state-changed', getSnapshot());
    }
}
function sendIslandCommand(cmd) {
    if (mainWindow && !mainWindow.isDestroyed()) {
        if (hiddenByFullscreen && (cmd.type === 'expand' || cmd.type === 'open-tab')) {
            hiddenByFullscreen = false;
            mainWindow.showInactive();
        }
        mainWindow.webContents.send('island:command', cmd);
    }
}
function positionWindowAtTopCenter() {
    if (!mainWindow || mainWindow.isDestroyed())
        return;
    const display = electron_1.screen.getPrimaryDisplay();
    const { x, y, width } = display.bounds;
    const targetX = Math.round(x + (width - WIN_WIDTH) / 2);
    const targetY = Math.round(y + 6);
    mainWindow.setBounds({
        x: targetX,
        y: targetY,
        width: WIN_WIDTH,
        height: WIN_HEIGHT,
    });
}
function createWindow() {
    const display = electron_1.screen.getPrimaryDisplay();
    const { x, y, width } = display.bounds;
    const initialX = Math.round(x + (width - WIN_WIDTH) / 2);
    const initialY = Math.round(y + 6);
    mainWindow = new electron_1.BrowserWindow({
        width: WIN_WIDTH,
        height: WIN_HEIGHT,
        x: initialX,
        y: initialY,
        frame: false,
        transparent: true,
        backgroundColor: '#00000000',
        resizable: false,
        maximizable: false,
        minimizable: false,
        fullscreenable: false,
        skipTaskbar: true,
        alwaysOnTop: true,
        hasShadow: false,
        show: false,
        webPreferences: {
            preload: path_1.default.join(__dirname, 'preload.cjs'),
            contextIsolation: true,
            nodeIntegration: false,
            sandbox: true,
        },
    });
    mainWindow.setAlwaysOnTop(true, 'screen-saver');
    mainWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: false });
    mainWindow.setIgnoreMouseEvents(true, { forward: true });
    mainWindow.once('ready-to-show', () => {
        if (!mainWindow || mainWindow.isDestroyed())
            return;
        positionWindowAtTopCenter();
        mainWindow.showInactive();
        if (pendingFocusStartupAlert) {
            pendingFocusStartupAlert = false;
            triggerFocusCompletionAlerts();
        }
    });
    mainWindow.on('close', (event) => {
        if (!isQuitting) {
            event.preventDefault();
            mainWindow?.hide();
        }
    });
    if (!electron_1.app.isPackaged && process.env.VITE_DEV_SERVER_URL !== 'false') {
        const devUrl = process.env.VITE_DEV_SERVER_URL || 'http://127.0.0.1:3000';
        mainWindow.loadURL(devUrl).catch(() => {
            mainWindow?.loadFile(path_1.default.join(electron_1.app.getAppPath(), 'dist', 'index.html'));
        });
    }
    else {
        mainWindow.loadFile(path_1.default.join(electron_1.app.getAppPath(), 'dist', 'index.html'));
    }
}
function createTray() {
    const iconPath = (0, powershell_cjs_1.resolveResourceAsset)('icon.png');
    let image = electron_1.nativeImage.createFromPath(iconPath);
    if (image.isEmpty()) {
        image = electron_1.nativeImage.createEmpty();
    }
    else {
        image = image.resize({ width: 16, height: 16 });
    }
    tray = new electron_1.Tray(image);
    tray.setToolTip('Ilhinha');
    const contextMenu = electron_1.Menu.buildFromTemplate([
        {
            label: 'Abrir',
            click: () => {
                if (mainWindow && !mainWindow.isDestroyed()) {
                    hiddenByFullscreen = false;
                    mainWindow.show();
                    mainWindow.focus();
                    sendIslandCommand({ type: 'expand' });
                }
            },
        },
        {
            label: 'Configurações',
            click: () => {
                if (mainWindow && !mainWindow.isDestroyed()) {
                    hiddenByFullscreen = false;
                    mainWindow.show();
                    mainWindow.focus();
                    sendIslandCommand({ type: 'open-tab', tab: 'settings' });
                }
            },
        },
        { type: 'separator' },
        {
            label: 'Sair',
            click: () => {
                isQuitting = true;
                electron_1.app.quit();
            },
        },
    ]);
    tray.setContextMenu(contextMenu);
    tray.on('click', () => {
        if (mainWindow && !mainWindow.isDestroyed()) {
            hiddenByFullscreen = false;
            mainWindow.show();
            sendIslandCommand({ type: 'expand' });
        }
    });
}
function startFullscreenMonitor() {
    if (fullscreenTimer)
        clearInterval(fullscreenTimer);
    fullscreenTimer = setInterval(async () => {
        if (!mainWindow || mainWindow.isDestroyed() || isQuitting)
            return;
        if (!persisted.settings.hideInFullscreen) {
            if (hiddenByFullscreen) {
                hiddenByFullscreen = false;
                mainWindow.showInactive();
            }
            return;
        }
        if (!(0, powershell_cjs_1.isWindows)() || fullscreenCheckBusy)
            return;
        fullscreenCheckBusy = true;
        try {
            const res = await (0, powershell_cjs_1.runPowershellOnce)('fullscreen-check.ps1', ['-ExcludePid', String(process.pid)], 2500);
            if (!mainWindow || mainWindow.isDestroyed())
                return;
            const isFull = res.ok && res.stdout.trim().toLowerCase() === 'true';
            if (isFull && !hiddenByFullscreen) {
                hiddenByFullscreen = true;
                mainWindow.hide();
            }
            else if (!isFull && hiddenByFullscreen) {
                hiddenByFullscreen = false;
                mainWindow.showInactive();
                mainWindow.setAlwaysOnTop(true, 'screen-saver');
            }
        }
        catch {
            // ignora erro transitório da verificação de tela cheia
        }
        finally {
            fullscreenCheckBusy = false;
        }
    }, 1500);
}
function startCursorHoverFallback() {
    if (cursorWatchTimer)
        clearInterval(cursorWatchTimer);
    cursorWatchTimer = setInterval(() => {
        if (!mainWindow || mainWindow.isDestroyed() || isQuitting)
            return;
        if (hiddenByFullscreen || isExpanded || !persisted.settings.autoExpandOnHover)
            return;
        try {
            const cursor = electron_1.screen.getCursorScreenPoint();
            const bounds = mainWindow.getBounds();
            // Área aproximada da pílula fechada no topo central da janela transparente
            const pillLeft = bounds.x + Math.round((WIN_WIDTH - 240) / 2);
            const pillRight = pillLeft + 240;
            const pillTop = bounds.y;
            const pillBottom = bounds.y + 44;
            if (cursor.x >= pillLeft &&
                cursor.x <= pillRight &&
                cursor.y >= pillTop &&
                cursor.y <= pillBottom) {
                mainWindow.setIgnoreMouseEvents(false);
            }
        }
        catch {
            // ignora erros ao consultar posição do cursor
        }
    }, 100);
}
function triggerFocusCompletionAlerts() {
    if (mainWindow && !mainWindow.isDestroyed()) {
        hiddenByFullscreen = false;
        mainWindow.showInactive();
        sendIslandCommand({ type: 'open-tab', tab: 'focus' });
        if (persisted.settings.soundEnabled) {
            sendIslandCommand({ type: 'play-sound', soundKind: 'focus' });
        }
    }
    showWindowsNotification('Foco concluído', 'Seu ciclo de foco terminou.');
}
function parseLocalScheduleMs(dateISO, timeHHMM) {
    const [yStr, mStr, dStr] = dateISO.split('-');
    const [hhStr, mmStr] = timeHHMM.split(':');
    const y = Number(yStr) || new Date().getFullYear();
    const m = (Number(mStr) || 1) - 1;
    const d = Number(dStr) || 1;
    const hh = Number(hhStr) || 0;
    const mm = Number(mmStr) || 0;
    return new Date(y, m, d, hh, mm, 0, 0).getTime();
}
function formatLocalDateISO(date) {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}
function nextOccurrenceDateISO(baseDateISO, timeHHMM, repeat) {
    const now = Date.now();
    const [hhStr, mmStr] = timeHHMM.split(':');
    const hh = Number(hhStr) || 0;
    const mm = Number(mmStr) || 0;
    let cursor = new Date(parseLocalScheduleMs(baseDateISO, timeHHMM));
    if (Number.isNaN(cursor.getTime())) {
        cursor = new Date();
        cursor.setHours(hh, mm, 0, 0);
    }
    for (let i = 0; i < 366; i++) {
        cursor.setDate(cursor.getDate() + 1);
        cursor.setHours(hh, mm, 0, 0);
        const day = cursor.getDay();
        const validDay = repeat === 'daily' || (day >= 1 && day <= 5);
        if (validDay && cursor.getTime() > now) {
            return formatLocalDateISO(cursor);
        }
    }
    const tomorrow = new Date(now + 24 * 60 * 60 * 1000);
    return formatLocalDateISO(tomorrow);
}
function triggerReminderAlerts(reminder) {
    if (mainWindow && !mainWindow.isDestroyed()) {
        hiddenByFullscreen = false;
        mainWindow.showInactive();
        sendIslandCommand({ type: 'open-tab', tab: 'reminders' });
        if (persisted.settings.soundEnabled) {
            sendIslandCommand({ type: 'play-sound', soundKind: 'reminder' });
        }
    }
    showWindowsNotification('Lembrete — Ilhinha', reminder.text);
}
function reconcileOnStartup() {
    const now = Date.now();
    if (persisted.focus.status === 'running' && persisted.focus.endTimeMs !== null) {
        const remaining = Math.ceil((persisted.focus.endTimeMs - now) / 1000);
        if (remaining > 0) {
            persisted.focus.remainingSeconds = remaining;
        }
        else {
            const defSec = persisted.settings.focusDefaultMinutes * 60;
            persisted.focus = {
                status: 'idle',
                durationSeconds: defSec,
                remainingSeconds: defSec,
                endTimeMs: null,
                completedAtMs: now,
            };
            focusJustFinished = true;
            pendingFocusStartupAlert = true;
        }
    }
    for (const r of persisted.reminders) {
        if (r.completedAtMs !== null)
            continue;
        const targetMs = r.snoozedUntilMs ?? parseLocalScheduleMs(r.dateISO, r.timeHHMM);
        if (targetMs < now - 59_000) {
            r.overdue = true;
        }
    }
    (0, storage_cjs_1.savePersistedData)(persisted);
}
function startScheduler() {
    if (schedulerTimer)
        clearInterval(schedulerTimer);
    schedulerTimer = setInterval(() => {
        if (isQuitting)
            return;
        const now = Date.now();
        let changed = false;
        if (persisted.focus.status === 'running' && persisted.focus.endTimeMs !== null) {
            const remaining = Math.max(0, Math.ceil((persisted.focus.endTimeMs - now) / 1000));
            if (remaining <= 0) {
                const defSec = persisted.settings.focusDefaultMinutes * 60;
                persisted.focus = {
                    status: 'idle',
                    durationSeconds: defSec,
                    remainingSeconds: defSec,
                    endTimeMs: null,
                    completedAtMs: now,
                };
                focusJustFinished = true;
                (0, storage_cjs_1.savePersistedData)(persisted);
                broadcastState();
                triggerFocusCompletionAlerts();
            }
            else if (remaining !== persisted.focus.remainingSeconds) {
                persisted.focus.remainingSeconds = remaining;
                changed = true;
            }
        }
        if (!firingReminderId) {
            const due = persisted.reminders.find((r) => {
                if (r.completedAtMs !== null || r.overdue)
                    return false;
                const targetMs = r.snoozedUntilMs ?? parseLocalScheduleMs(r.dateISO, r.timeHHMM);
                return now >= targetMs;
            });
            if (due) {
                firingReminderId = due.id;
                due.snoozedUntilMs = null;
                (0, storage_cjs_1.savePersistedData)(persisted);
                broadcastState();
                triggerReminderAlerts(due);
                return;
            }
        }
        if (changed) {
            broadcastState();
        }
    }, 1000);
}
function showWindowsNotification(title, body) {
    try {
        if (electron_1.Notification.isSupported()) {
            const n = new electron_1.Notification({
                title,
                body,
                silent: true,
            });
            n.on('click', () => {
                if (mainWindow && !mainWindow.isDestroyed()) {
                    hiddenByFullscreen = false;
                    mainWindow.show();
                    sendIslandCommand({ type: 'expand' });
                }
            });
            n.show();
        }
    }
    catch {
        // falha silenciosa caso notificações estejam desativadas no SO
    }
}
function registerBaseIpc() {
    electron_1.ipcMain.on('island:set-mouse-ignore', (_event, ignore) => {
        if (!mainWindow || mainWindow.isDestroyed())
            return;
        if (ignore) {
            mainWindow.setIgnoreMouseEvents(true, { forward: true });
        }
        else {
            mainWindow.setIgnoreMouseEvents(false);
        }
    });
    electron_1.ipcMain.on('island:expanded-state', (_event, expanded) => {
        isExpanded = Boolean(expanded);
    });
    electron_1.ipcMain.on('app:quit', () => {
        isQuitting = true;
        electron_1.app.quit();
    });
    electron_1.ipcMain.handle('app:get-state', () => getSnapshot());
    electron_1.ipcMain.handle('settings:update', (_event, partial) => {
        const nextFocusMin = typeof partial.focusDefaultMinutes === 'number'
            ? Math.min(180, Math.max(1, Math.round(partial.focusDefaultMinutes)))
            : persisted.settings.focusDefaultMinutes;
        persisted.settings = {
            autoExpandOnHover: typeof partial.autoExpandOnHover === 'boolean'
                ? partial.autoExpandOnHover
                : persisted.settings.autoExpandOnHover,
            hideInFullscreen: typeof partial.hideInFullscreen === 'boolean'
                ? partial.hideInFullscreen
                : persisted.settings.hideInFullscreen,
            focusDefaultMinutes: nextFocusMin,
            soundEnabled: typeof partial.soundEnabled === 'boolean'
                ? partial.soundEnabled
                : persisted.settings.soundEnabled,
        };
        if (persisted.focus.status === 'idle') {
            persisted.focus.durationSeconds = nextFocusMin * 60;
            persisted.focus.remainingSeconds = nextFocusMin * 60;
        }
        (0, storage_cjs_1.savePersistedData)(persisted);
        broadcastState();
        return getSnapshot();
    });
    electron_1.ipcMain.handle('media:get', () => (0, media_cjs_1.getCurrentMediaState)());
    electron_1.ipcMain.handle('media:action', async (_event, action) => {
        if (action === 'playpause' || action === 'next' || action === 'previous') {
            (0, media_cjs_1.sendMediaAction)(action);
        }
    });
    electron_1.ipcMain.handle('brightness:get', async () => (0, brightness_cjs_1.getBrightness)());
    electron_1.ipcMain.handle('brightness:set', async (_event, value) => (0, brightness_cjs_1.setBrightness)(value));
    electron_1.ipcMain.handle('focus:start', (_event, minutes) => {
        const mins = typeof minutes === 'number' && Number.isFinite(minutes) && minutes >= 1 && minutes <= 180
            ? Math.round(minutes)
            : persisted.settings.focusDefaultMinutes;
        const totalSeconds = mins * 60;
        persisted.focus = {
            status: 'running',
            durationSeconds: totalSeconds,
            remainingSeconds: totalSeconds,
            endTimeMs: Date.now() + totalSeconds * 1000,
            completedAtMs: null,
        };
        focusJustFinished = false;
        (0, storage_cjs_1.savePersistedData)(persisted);
        broadcastState();
        return getSnapshot();
    });
    electron_1.ipcMain.handle('focus:pause', () => {
        if (persisted.focus.status === 'running' && persisted.focus.endTimeMs !== null) {
            const rem = Math.max(1, Math.ceil((persisted.focus.endTimeMs - Date.now()) / 1000));
            persisted.focus = {
                ...persisted.focus,
                status: 'paused',
                remainingSeconds: rem,
                endTimeMs: null,
            };
            (0, storage_cjs_1.savePersistedData)(persisted);
            broadcastState();
        }
        return getSnapshot();
    });
    electron_1.ipcMain.handle('focus:resume', () => {
        if (persisted.focus.status === 'paused' && persisted.focus.remainingSeconds > 0) {
            persisted.focus = {
                ...persisted.focus,
                status: 'running',
                endTimeMs: Date.now() + persisted.focus.remainingSeconds * 1000,
            };
            (0, storage_cjs_1.savePersistedData)(persisted);
            broadcastState();
        }
        return getSnapshot();
    });
    electron_1.ipcMain.handle('focus:reset', () => {
        const totalSeconds = persisted.settings.focusDefaultMinutes * 60;
        persisted.focus = {
            status: 'idle',
            durationSeconds: totalSeconds,
            remainingSeconds: totalSeconds,
            endTimeMs: null,
            completedAtMs: null,
        };
        focusJustFinished = false;
        (0, storage_cjs_1.savePersistedData)(persisted);
        broadcastState();
        return getSnapshot();
    });
    electron_1.ipcMain.handle('focus:dismiss-finished', () => {
        focusJustFinished = false;
        broadcastState();
        return getSnapshot();
    });
    electron_1.ipcMain.handle('reminders:save', (_event, input) => {
        const text = typeof input.text === 'string' ? input.text.trim() : '';
        if (!text)
            return getSnapshot();
        const dateISO = typeof input.dateISO === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(input.dateISO)
            ? input.dateISO
            : formatLocalDateISO(new Date());
        const timeHHMM = typeof input.timeHHMM === 'string' && /^\d{2}:\d{2}$/.test(input.timeHHMM)
            ? input.timeHHMM
            : '09:00';
        const repeat = input.repeat === 'daily' || input.repeat === 'weekdays' ? input.repeat : 'none';
        const targetMs = parseLocalScheduleMs(dateISO, timeHHMM);
        const isPast = targetMs < Date.now() - 59_000;
        if (input.id) {
            const idx = persisted.reminders.findIndex((r) => r.id === input.id);
            if (idx >= 0) {
                persisted.reminders[idx] = {
                    ...persisted.reminders[idx],
                    text,
                    dateISO,
                    timeHHMM,
                    repeat,
                    completedAtMs: null,
                    snoozedUntilMs: null,
                    overdue: isPast,
                };
                if (firingReminderId === input.id) {
                    firingReminderId = null;
                }
                (0, storage_cjs_1.savePersistedData)(persisted);
                broadcastState();
                return getSnapshot();
            }
        }
        const newItem = {
            id: `rem_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
            text,
            dateISO,
            timeHHMM,
            repeat,
            completedAtMs: null,
            snoozedUntilMs: null,
            overdue: isPast,
            createdAtMs: Date.now(),
        };
        persisted.reminders.push(newItem);
        (0, storage_cjs_1.savePersistedData)(persisted);
        broadcastState();
        return getSnapshot();
    });
    electron_1.ipcMain.handle('reminders:delete', (_event, id) => {
        persisted.reminders = persisted.reminders.filter((r) => r.id !== id);
        if (firingReminderId === id) {
            firingReminderId = null;
        }
        (0, storage_cjs_1.savePersistedData)(persisted);
        broadcastState();
        return getSnapshot();
    });
    electron_1.ipcMain.handle('reminders:complete', (_event, id) => {
        const idx = persisted.reminders.findIndex((r) => r.id === id);
        if (idx >= 0) {
            const item = persisted.reminders[idx];
            if (item.repeat === 'daily' || item.repeat === 'weekdays') {
                persisted.reminders[idx] = {
                    ...item,
                    dateISO: nextOccurrenceDateISO(item.dateISO, item.timeHHMM, item.repeat),
                    completedAtMs: null,
                    snoozedUntilMs: null,
                    overdue: false,
                };
            }
            else {
                persisted.reminders[idx] = {
                    ...item,
                    completedAtMs: Date.now(),
                    snoozedUntilMs: null,
                    overdue: false,
                };
            }
        }
        if (firingReminderId === id) {
            firingReminderId = null;
        }
        (0, storage_cjs_1.savePersistedData)(persisted);
        broadcastState();
        return getSnapshot();
    });
    electron_1.ipcMain.handle('reminders:snooze', (_event, id, minutes = 10) => {
        const mins = typeof minutes === 'number' && minutes > 0 ? minutes : 10;
        const idx = persisted.reminders.findIndex((r) => r.id === id);
        if (idx >= 0) {
            persisted.reminders[idx] = {
                ...persisted.reminders[idx],
                snoozedUntilMs: Date.now() + mins * 60 * 1000,
                overdue: false,
            };
        }
        if (firingReminderId === id) {
            firingReminderId = null;
        }
        (0, storage_cjs_1.savePersistedData)(persisted);
        broadcastState();
        return getSnapshot();
    });
}
const gotSingleLock = electron_1.app.requestSingleInstanceLock();
if (!gotSingleLock) {
    electron_1.app.quit();
}
else {
    electron_1.app.on('second-instance', () => {
        if (mainWindow && !mainWindow.isDestroyed()) {
            hiddenByFullscreen = false;
            mainWindow.show();
            sendIslandCommand({ type: 'expand' });
        }
    });
    electron_1.app.whenReady().then(() => {
        if ((0, powershell_cjs_1.isWindows)()) {
            electron_1.app.setAppUserModelId('com.ilhinha.app');
        }
        persisted = (0, storage_cjs_1.loadPersistedData)();
        reconcileOnStartup();
        registerBaseIpc();
        createWindow();
        createTray();
        (0, media_cjs_1.startMediaService)((mediaState) => {
            if (mainWindow && !mainWindow.isDestroyed()) {
                mainWindow.webContents.send('media:updated', mediaState);
            }
        });
        (0, brightness_cjs_1.startBrightnessService)();
        startScheduler();
        startFullscreenMonitor();
        startCursorHoverFallback();
        electron_1.screen.on('display-metrics-changed', positionWindowAtTopCenter);
        electron_1.screen.on('display-added', positionWindowAtTopCenter);
        electron_1.screen.on('display-removed', positionWindowAtTopCenter);
    });
    electron_1.app.on('before-quit', () => {
        isQuitting = true;
        if (fullscreenTimer)
            clearInterval(fullscreenTimer);
        if (cursorWatchTimer)
            clearInterval(cursorWatchTimer);
        if (schedulerTimer)
            clearInterval(schedulerTimer);
        (0, media_cjs_1.stopMediaService)();
        (0, brightness_cjs_1.stopBrightnessService)();
        (0, powershell_cjs_1.terminateAllChildProcesses)();
    });
    electron_1.app.on('window-all-closed', () => {
        if (!isQuitting)
            return;
        electron_1.app.quit();
    });
}
