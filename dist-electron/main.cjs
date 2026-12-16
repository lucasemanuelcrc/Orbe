"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.showWindowsNotification = showWindowsNotification;
const crypto_1 = __importDefault(require("crypto"));
const fs_1 = __importDefault(require("fs"));
const http_1 = __importDefault(require("http"));
const os_1 = __importDefault(require("os"));
const path_1 = __importDefault(require("path"));
const electron_1 = require("electron");
const powershell_cjs_1 = require("./powershell.cjs");
const media_cjs_1 = require("./media.cjs");
const brightness_cjs_1 = require("./brightness.cjs");
const volume_cjs_1 = require("./volume.cjs");
const storage_cjs_1 = require("./storage.cjs");
const WIN_WIDTH = 500;
const WIN_HEIGHT = 540;
const EXPANDED_W = 424;
const PILL_H = 34;
const PAD_X = 24;
const PAD_Y = 20;
const SCREEN_MARGIN = 8;
const VALID_PRESETS = [
    'top-left',
    'top-center',
    'top-right',
    'bottom-left',
    'bottom-center',
    'bottom-right',
];
let mainWindow = null;
let settingsWindow = null;
let loginWindow = null;
let tray = null;
let isQuitting = false;
let isAuthenticated = false;
let mainWindowReady = false;
let pendingInteractiveLogin = false;
let isExpanded = false;
let isDraggingWindow = false;
let dragAnchorLock = null;
let currentPillWidth = 82;
let hiddenByFullscreen = false;
let fullscreenTimer = null;
let cursorWatchTimer = null;
let schedulerTimer = null;
let clipboardTimer = null;
let lastObservedClipboardText = '';
let prevCpuTotals = null;
let fullscreenCheckBusy = false;
let pendingFocusStartupAlert = false;
let suppressBlurUntil = 0;
let lastPillScreenRect = {
    left: 0,
    right: 120,
    top: 0,
    bottom: 46,
};
let persisted = {
    settings: {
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
            media: { visible: true, enabled: true },
            focus: { visible: true, enabled: true },
            reminders: { visible: true, enabled: true },
            clipboard: { visible: true, enabled: true },
            notes: { visible: true },
        },
        position: {
            mode: 'preset',
            preset: 'top-center',
            anchorX: 'center',
            x: 0,
            y: 0,
        },
    },
    focus: {
        status: 'idle',
        phase: 'focus',
        completedCycles: 0,
        durationSeconds: 25 * 60,
        remainingSeconds: 25 * 60,
        endTimeMs: null,
        completedAtMs: null,
    },
    reminders: [],
    clipboard: [],
    notes: [],
};
let firingReminderId = null;
let focusJustFinished = false;
let shortcutError = null;
let pendingFocusCompletionNotice = null;
function createEmptyAccountState() {
    return {
        authenticated: false,
        uid: null,
        displayName: null,
        email: null,
        photoURL: null,
        lastSyncedAtMs: null,
        syncStatus: 'idle',
        syncError: null,
    };
}
let accountState = createEmptyAccountState();
let activeLoopbackCancel = null;
const VALID_TONES = ['chime', 'bell', 'soft'];
const VALID_AMBIENT = ['none', 'rain', 'brown', 'binaural'];
function anchorFromPreset(preset) {
    if (preset.endsWith('-left'))
        return 'left';
    if (preset.endsWith('-right'))
        return 'right';
    return 'center';
}
function sanitizeAnchorX(raw, fallback = 'custom') {
    if (raw === 'left' || raw === 'center' || raw === 'right' || raw === 'custom') {
        return raw;
    }
    return fallback;
}
function computeLayoutGeometry(overridePos, useDragLock = false) {
    const display = electron_1.screen.getPrimaryDisplay();
    const workArea = display.workArea;
    const pillW = Math.min(196, Math.max(72, Math.round(currentPillWidth)));
    const usableMinX = workArea.x + SCREEN_MARGIN;
    const usableMinY = workArea.y + SCREEN_MARGIN;
    const maxX = Math.max(0, Math.round(workArea.width - pillW - SCREEN_MARGIN * 2));
    const maxY = Math.max(0, Math.round(workArea.height - PILL_H - SCREEN_MARGIN * 2));
    const pos = overridePos ?? persisted.settings.position;
    let relX = 0;
    let relY = 0;
    if (pos.mode === 'preset') {
        if (pos.preset.endsWith('-left')) {
            relX = 0;
        }
        else if (pos.preset.endsWith('-right')) {
            relX = maxX;
        }
        else {
            relX = Math.round(maxX / 2);
        }
        if (pos.preset.startsWith('bottom-')) {
            relY = maxY;
        }
        else {
            relY = 0;
        }
    }
    else {
        if (pos.anchorX === 'left') {
            relX = 0;
        }
        else if (pos.anchorX === 'center') {
            relX = Math.round(maxX / 2);
        }
        else if (pos.anchorX === 'right') {
            relX = maxX;
        }
        else {
            const basePillW = pos.anchorPillWidth ?? 82;
            const centerPreservedX = Math.round(pos.x - (pillW - basePillW) / 2);
            relX = Math.min(maxX, Math.max(0, centerPreservedX));
        }
        relY = Math.min(maxY, Math.max(0, Math.round(pos.y)));
    }
    const pillScreenX = usableMinX + relX;
    const pillScreenY = usableMinY + relY;
    const pillCenterX = pillScreenX + pillW / 2;
    const pillCenterY = pillScreenY + PILL_H / 2;
    let verticalAnchor;
    let horizontalAnchor;
    if (useDragLock && dragAnchorLock) {
        verticalAnchor = dragAnchorLock.verticalAnchor;
        horizontalAnchor = dragAnchorLock.horizontalAnchor;
    }
    else if (pos.mode === 'preset') {
        verticalAnchor = pos.preset.startsWith('bottom-') ? 'bottom' : 'top';
        horizontalAnchor = anchorFromPreset(pos.preset);
    }
    else {
        verticalAnchor = pillCenterY > workArea.y + workArea.height / 2 ? 'bottom' : 'top';
        if (pos.anchorX === 'left' || pos.anchorX === 'center' || pos.anchorX === 'right') {
            horizontalAnchor = pos.anchorX;
        }
        else if (pillCenterX - EXPANDED_W / 2 < usableMinX) {
            horizontalAnchor = 'left';
        }
        else if (pillCenterX + EXPANDED_W / 2 > workArea.x + workArea.width - SCREEN_MARGIN) {
            horizontalAnchor = 'right';
        }
        else {
            horizontalAnchor = 'center';
        }
    }
    const winY = verticalAnchor === 'top'
        ? Math.round(pillScreenY - PAD_Y)
        : Math.round(pillScreenY + PILL_H + PAD_Y - WIN_HEIGHT);
    const winX = horizontalAnchor === 'left'
        ? Math.round(pillScreenX - PAD_X)
        : horizontalAnchor === 'right'
            ? Math.round(pillScreenX + pillW + PAD_X - WIN_WIDTH)
            : Math.round(pillCenterX - WIN_WIDTH / 2);
    return {
        layout: {
            verticalAnchor,
            horizontalAnchor,
            resolvedX: relX,
            resolvedY: relY,
            maxX,
            maxY,
        },
        winX,
        winY,
        pillScreenX,
        pillScreenY,
        pillW,
    };
}
function getSnapshot() {
    const { layout } = computeLayoutGeometry();
    return {
        settings: {
            ...persisted.settings,
            features: {
                media: { ...persisted.settings.features.media },
                focus: { ...persisted.settings.features.focus },
                reminders: { ...persisted.settings.features.reminders },
                clipboard: { ...persisted.settings.features.clipboard },
                notes: { ...persisted.settings.features.notes },
            },
            position: { ...persisted.settings.position },
        },
        focus: { ...persisted.focus },
        reminders: persisted.reminders.map((r) => ({ ...r })),
        clipboard: persisted.clipboard.map((c) => ({ ...c })),
        notes: persisted.notes.map((n) => ({ ...n })),
        firingReminderId,
        focusJustFinished,
        shortcutError,
        layout,
        account: { ...accountState },
    };
}
function broadcastState() {
    const snapshot = getSnapshot();
    if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('app:state-changed', snapshot);
    }
    if (settingsWindow && !settingsWindow.isDestroyed()) {
        settingsWindow.webContents.send('app:state-changed', snapshot);
    }
    if (loginWindow && !loginWindow.isDestroyed()) {
        loginWindow.webContents.send('app:state-changed', snapshot);
    }
}
function emptyMediaState() {
    return {
        available: (0, powershell_cjs_1.isWindows)(),
        playing: false,
        status: 'None',
        title: '',
        artist: '',
        album: '',
        coverDataUrl: null,
        sourceApp: '',
    };
}
function pushMediaState(mediaState) {
    if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('media:updated', mediaState);
    }
}
function syncMediaMonitoring(enabled) {
    if (enabled) {
        (0, media_cjs_1.startMediaService)((mediaState) => {
            if (persisted.settings.features.media.enabled) {
                pushMediaState(mediaState);
            }
        });
        pushMediaState((0, media_cjs_1.getCurrentMediaState)());
    }
    else {
        (0, media_cjs_1.stopMediaService)();
        pushMediaState(emptyMediaState());
    }
}
function sendIslandCommand(cmd) {
    if (mainWindow && !mainWindow.isDestroyed()) {
        if (hiddenByFullscreen &&
            (cmd.type === 'expand' || cmd.type === 'open-tab' || cmd.type === 'start-move-mode')) {
            hiddenByFullscreen = false;
            mainWindow.showInactive();
        }
        mainWindow.webContents.send('island:command', cmd);
    }
}
function applyGlobalShortcut(accelerator) {
    try {
        electron_1.globalShortcut.unregisterAll();
    }
    catch {
        // ignora erro ao limpar atalhos anteriores
    }
    const trimmed = (accelerator || '').trim();
    if (!trimmed) {
        shortcutError = null;
        return;
    }
    try {
        const ok = electron_1.globalShortcut.register(trimmed, () => {
            if (!isAuthenticated) {
                focusLoginWindow();
                return;
            }
            if (!mainWindow || mainWindow.isDestroyed())
                return;
            if (isExpanded && mainWindow.isVisible() && !hiddenByFullscreen) {
                sendIslandCommand({ type: 'collapse' });
            }
            else {
                suppressBlurUntil = Date.now() + 350;
                hiddenByFullscreen = false;
                mainWindow.show();
                mainWindow.focus();
                sendIslandCommand({ type: 'expand' });
            }
        });
        shortcutError = ok
            ? null
            : `Atalho "${trimmed}" em uso por outro app. Escolha outro ou grave um novo.`;
    }
    catch {
        shortcutError = `Atalho "${trimmed}" inválido para o sistema.`;
    }
}
function applyLoginItemSetting(enabled) {
    if (!(0, powershell_cjs_1.isWindows)() || !electron_1.app.isPackaged)
        return;
    try {
        electron_1.app.setLoginItemSettings({
            openAtLogin: enabled,
        });
    }
    catch {
        // ignora falha de registro no SO
    }
}
function applyWindowPosition(_positionOnly = false, useDragLock = false) {
    const geom = computeLayoutGeometry(undefined, useDragLock);
    lastPillScreenRect = {
        left: geom.pillScreenX - 8,
        right: geom.pillScreenX + geom.pillW + 8,
        top: geom.pillScreenY - 12,
        bottom: geom.pillScreenY + PILL_H + 12,
    };
    if (!mainWindow || mainWindow.isDestroyed())
        return;
    mainWindow.setBounds({
        x: geom.winX,
        y: geom.winY,
        width: WIN_WIDTH,
        height: WIN_HEIGHT,
    });
}
function createWindow() {
    const geom = computeLayoutGeometry();
    lastPillScreenRect = {
        left: geom.pillScreenX - 8,
        right: geom.pillScreenX + geom.pillW + 8,
        top: geom.pillScreenY - 12,
        bottom: geom.pillScreenY + PILL_H + 12,
    };
    mainWindow = new electron_1.BrowserWindow({
        width: WIN_WIDTH,
        height: WIN_HEIGHT,
        x: geom.winX,
        y: geom.winY,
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
        mainWindowReady = true;
        if (!mainWindow || mainWindow.isDestroyed())
            return;
        if (isAuthenticated) {
            revealMainIsland(pendingInteractiveLogin);
        }
    });
    mainWindow.on('blur', () => {
        if (Date.now() < suppressBlurUntil)
            return;
        if (isExpanded && !isQuitting && !isDraggingWindow) {
            sendIslandCommand({ type: 'collapse' });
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
function revealMainIsland(interactiveLogin = false) {
    if (!mainWindow || mainWindow.isDestroyed())
        return;
    if (!mainWindowReady) {
        pendingInteractiveLogin = interactiveLogin;
        return;
    }
    applyWindowPosition();
    hiddenByFullscreen = false;
    if (interactiveLogin) {
        mainWindow.show();
    }
    else {
        mainWindow.showInactive();
    }
    mainWindow.setAlwaysOnTop(true, 'screen-saver');
    if (pendingFocusStartupAlert) {
        pendingFocusStartupAlert = false;
        const notice = pendingFocusCompletionNotice ?? {
            phaseCompleted: 'focus',
            nextAutoPhase: null,
        };
        pendingFocusCompletionNotice = null;
        triggerFocusCompletionAlerts(notice.phaseCompleted, notice.nextAutoPhase);
    }
}
function createLoginWindow(showImmediately = false) {
    if (loginWindow && !loginWindow.isDestroyed()) {
        if (showImmediately) {
            if (loginWindow.isMinimized())
                loginWindow.restore();
            loginWindow.show();
            loginWindow.focus();
        }
        return;
    }
    const iconPath = (0, powershell_cjs_1.resolveResourceAsset)('icon.png');
    loginWindow = new electron_1.BrowserWindow({
        width: 480,
        height: 560,
        frame: false,
        resizable: false,
        maximizable: false,
        minimizable: true,
        fullscreenable: false,
        center: true,
        backgroundColor: '#060A08',
        title: 'Orbe — Entrar',
        icon: iconPath,
        autoHideMenuBar: true,
        show: false,
        webPreferences: {
            preload: path_1.default.join(__dirname, 'preload.cjs'),
            contextIsolation: true,
            nodeIntegration: false,
            sandbox: true,
        },
    });
    if (showImmediately) {
        loginWindow.once('ready-to-show', () => {
            if (loginWindow && !loginWindow.isDestroyed() && !isAuthenticated) {
                loginWindow.show();
                loginWindow.focus();
            }
        });
    }
    loginWindow.on('closed', () => {
        loginWindow = null;
        if (!isAuthenticated && !isQuitting) {
            isQuitting = true;
            electron_1.app.quit();
        }
    });
    const query = { window: 'login' };
    if (!electron_1.app.isPackaged && process.env.VITE_DEV_SERVER_URL !== 'false') {
        const devUrl = process.env.VITE_DEV_SERVER_URL || 'http://127.0.0.1:3000';
        const urlObj = new URL(devUrl);
        urlObj.searchParams.set('window', 'login');
        loginWindow.loadURL(urlObj.toString()).catch(() => {
            loginWindow?.loadFile(path_1.default.join(electron_1.app.getAppPath(), 'dist', 'index.html'), { query });
        });
    }
    else {
        loginWindow.loadFile(path_1.default.join(electron_1.app.getAppPath(), 'dist', 'index.html'), { query });
    }
}
function focusLoginWindow() {
    if (loginWindow && !loginWindow.isDestroyed()) {
        if (loginWindow.isMinimized())
            loginWindow.restore();
        loginWindow.show();
        loginWindow.focus();
    }
    else {
        createLoginWindow(true);
    }
}
function openSettingsWindow(category) {
    if (!isAuthenticated) {
        focusLoginWindow();
        return;
    }
    if (settingsWindow && !settingsWindow.isDestroyed()) {
        if (settingsWindow.isMinimized()) {
            settingsWindow.restore();
        }
        settingsWindow.show();
        settingsWindow.focus();
        if (category) {
            settingsWindow.webContents.send('settings:navigate', category);
        }
        return;
    }
    const iconPath = (0, powershell_cjs_1.resolveResourceAsset)('icon.png');
    settingsWindow = new electron_1.BrowserWindow({
        width: 960,
        height: 660,
        minWidth: 780,
        minHeight: 540,
        frame: false,
        backgroundColor: '#060A08',
        title: 'Orbe — Configurações',
        icon: iconPath,
        autoHideMenuBar: true,
        show: false,
        webPreferences: {
            preload: path_1.default.join(__dirname, 'preload.cjs'),
            contextIsolation: true,
            nodeIntegration: false,
            sandbox: true,
        },
    });
    settingsWindow.once('ready-to-show', () => {
        if (settingsWindow && !settingsWindow.isDestroyed()) {
            settingsWindow.show();
            settingsWindow.focus();
            if (category) {
                settingsWindow.webContents.send('settings:navigate', category);
            }
        }
    });
    settingsWindow.on('closed', () => {
        settingsWindow = null;
    });
    const query = { window: 'settings' };
    if (category) {
        query.section = category;
    }
    if (!electron_1.app.isPackaged && process.env.VITE_DEV_SERVER_URL !== 'false') {
        const devUrl = process.env.VITE_DEV_SERVER_URL || 'http://127.0.0.1:3000';
        const urlObj = new URL(devUrl);
        urlObj.searchParams.set('window', 'settings');
        if (category)
            urlObj.searchParams.set('section', category);
        settingsWindow.loadURL(urlObj.toString()).catch(() => {
            settingsWindow?.loadFile(path_1.default.join(electron_1.app.getAppPath(), 'dist', 'index.html'), { query });
        });
    }
    else {
        settingsWindow.loadFile(path_1.default.join(electron_1.app.getAppPath(), 'dist', 'index.html'), { query });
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
    tray.setToolTip('Orbe');
    const contextMenu = electron_1.Menu.buildFromTemplate([
        {
            label: 'Abrir',
            click: () => {
                if (!isAuthenticated) {
                    focusLoginWindow();
                    return;
                }
                if (mainWindow && !mainWindow.isDestroyed()) {
                    suppressBlurUntil = Date.now() + 350;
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
                if (!isAuthenticated) {
                    focusLoginWindow();
                    return;
                }
                openSettingsWindow();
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
        if (!isAuthenticated) {
            focusLoginWindow();
            return;
        }
        if (mainWindow && !mainWindow.isDestroyed()) {
            suppressBlurUntil = Date.now() + 350;
            hiddenByFullscreen = false;
            mainWindow.show();
            mainWindow.focus();
            sendIslandCommand({ type: 'expand' });
        }
    });
}
function startFullscreenMonitor() {
    if (fullscreenTimer)
        clearInterval(fullscreenTimer);
    fullscreenTimer = setInterval(async () => {
        if (!isAuthenticated || !mainWindow || mainWindow.isDestroyed() || isQuitting)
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
        if (hiddenByFullscreen || isExpanded || isDraggingWindow)
            return;
        try {
            const cursor = electron_1.screen.getCursorScreenPoint();
            const inside = cursor.x >= lastPillScreenRect.left &&
                cursor.x <= lastPillScreenRect.right &&
                cursor.y >= lastPillScreenRect.top &&
                cursor.y <= lastPillScreenRect.bottom;
            mainWindow.setIgnoreMouseEvents(!inside, inside ? undefined : { forward: true });
        }
        catch {
            // ignora erros ao consultar posição do cursor
        }
    }, 80);
}
function triggerFocusCompletionAlerts(phaseCompleted = 'focus', nextAutoPhase = null) {
    if (mainWindow && !mainWindow.isDestroyed()) {
        hiddenByFullscreen = false;
        mainWindow.showInactive();
        sendIslandCommand({ type: 'open-tab', tab: 'focus' });
        if (persisted.settings.soundEnabled) {
            sendIslandCommand({
                type: 'play-sound',
                soundKind: 'focus',
                soundTone: persisted.settings.focusAlertTone,
            });
        }
    }
    if (nextAutoPhase === 'break') {
        showWindowsNotification('Foco concluído — Orbe', `Pausa de ${persisted.settings.focusBreakMinutes} min iniciada.`);
    }
    else if (nextAutoPhase === 'focus') {
        showWindowsNotification('Pausa concluída — Orbe', 'Hora de voltar ao foco!');
    }
    else if (phaseCompleted === 'break') {
        showWindowsNotification('Pausa concluída — Orbe', 'Seu intervalo terminou.');
    }
    else {
        showWindowsNotification('Foco concluído', 'Seu ciclo de foco terminou.');
    }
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
            sendIslandCommand({
                type: 'play-sound',
                soundKind: 'reminder',
                soundTone: persisted.settings.reminderAlertTone,
            });
        }
    }
    showWindowsNotification('Lembrete — Orbe', reminder.text);
}
function advanceCompletedFocusPhase(now) {
    const phaseCompleted = persisted.focus.phase === 'break' ? 'break' : 'focus';
    const nextCycles = phaseCompleted === 'focus'
        ? (persisted.focus.completedCycles || 0) + 1
        : persisted.focus.completedCycles || 0;
    if (persisted.settings.focusAutoCycle) {
        const nextPhase = phaseCompleted === 'focus' ? 'break' : 'focus';
        const nextMinutes = nextPhase === 'break'
            ? persisted.settings.focusBreakMinutes
            : persisted.settings.focusDefaultMinutes;
        const nextTotalSec = nextMinutes * 60;
        persisted.focus = {
            status: 'running',
            phase: nextPhase,
            completedCycles: nextCycles,
            durationSeconds: nextTotalSec,
            remainingSeconds: nextTotalSec,
            endTimeMs: now + nextTotalSec * 1000,
            completedAtMs: now,
        };
        focusJustFinished = false;
        return { phaseCompleted, nextAutoPhase: nextPhase };
    }
    const defSec = persisted.settings.focusDefaultMinutes * 60;
    persisted.focus = {
        status: 'idle',
        phase: 'focus',
        completedCycles: nextCycles,
        durationSeconds: defSec,
        remainingSeconds: defSec,
        endTimeMs: null,
        completedAtMs: now,
    };
    focusJustFinished = phaseCompleted === 'focus';
    return { phaseCompleted, nextAutoPhase: null };
}
function reconcileOnStartup() {
    const now = Date.now();
    if (persisted.focus.status === 'running' && persisted.focus.endTimeMs !== null) {
        const remaining = Math.ceil((persisted.focus.endTimeMs - now) / 1000);
        if (remaining > 0) {
            persisted.focus.remainingSeconds = remaining;
        }
        else {
            pendingFocusCompletionNotice = advanceCompletedFocusPhase(now);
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
        if (persisted.settings.features.focus.enabled &&
            persisted.focus.status === 'running' &&
            persisted.focus.endTimeMs !== null) {
            const remaining = Math.max(0, Math.ceil((persisted.focus.endTimeMs - now) / 1000));
            if (remaining <= 0) {
                const notice = advanceCompletedFocusPhase(now);
                (0, storage_cjs_1.savePersistedData)(persisted);
                broadcastState();
                triggerFocusCompletionAlerts(notice.phaseCompleted, notice.nextAutoPhase);
            }
            else if (remaining !== persisted.focus.remainingSeconds) {
                persisted.focus.remainingSeconds = remaining;
                changed = true;
            }
        }
        if (persisted.settings.features.reminders.enabled && !firingReminderId) {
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
function sortAndTrimClipboard(items) {
    const pinned = items
        .filter((i) => i.pinned)
        .sort((a, b) => b.updatedAtMs - a.updatedAtMs);
    const unpinned = items
        .filter((i) => !i.pinned)
        .sort((a, b) => b.updatedAtMs - a.updatedAtMs);
    const remainingSlots = Math.max(0, storage_cjs_1.MAX_CLIPBOARD_ITEMS - pinned.length);
    return [...pinned.slice(0, storage_cjs_1.MAX_CLIPBOARD_ITEMS), ...unpinned.slice(0, remainingSlots)];
}
function startClipboardWatcher() {
    if (clipboardTimer)
        clearInterval(clipboardTimer);
    let clipboardPollBusy = false;
    let wasEnabled = persisted.settings.features.clipboard.enabled;
    void Promise.resolve(electron_1.clipboard.readText())
        .then((initial) => {
        lastObservedClipboardText = initial || '';
    })
        .catch(() => {
        lastObservedClipboardText = '';
    });
    clipboardTimer = setInterval(async () => {
        if (isQuitting || clipboardPollBusy)
            return;
        const isEnabled = persisted.settings.features.clipboard.enabled;
        if (!isEnabled) {
            wasEnabled = false;
            return;
        }
        clipboardPollBusy = true;
        try {
            const raw = (await electron_1.clipboard.readText()) || '';
            if (!wasEnabled) {
                wasEnabled = true;
                lastObservedClipboardText = raw;
                return;
            }
            if (!raw.trim() || raw === lastObservedClipboardText)
                return;
            lastObservedClipboardText = raw;
            const text = raw.slice(0, 12_000);
            const now = Date.now();
            const existingIdx = persisted.clipboard.findIndex((c) => c.text === text);
            if (existingIdx >= 0) {
                persisted.clipboard[existingIdx] = {
                    ...persisted.clipboard[existingIdx],
                    updatedAtMs: now,
                };
            }
            else {
                persisted.clipboard.unshift({
                    id: `clip_${now}_${Math.random().toString(36).slice(2, 7)}`,
                    text,
                    pinned: false,
                    createdAtMs: now,
                    updatedAtMs: now,
                });
            }
            persisted.clipboard = sortAndTrimClipboard(persisted.clipboard);
            (0, storage_cjs_1.savePersistedData)(persisted);
            broadcastState();
        }
        catch {
            // ignora erro pontual ao ler área de transferência
        }
        finally {
            clipboardPollBusy = false;
        }
    }, 750);
}
function readCpuTotals() {
    const cpus = os_1.default.cpus();
    let idle = 0;
    let total = 0;
    for (const cpu of cpus) {
        const t = cpu.times;
        idle += t.idle;
        total += t.user + t.nice + t.sys + t.idle + t.irq;
    }
    return { idle, total };
}
async function readSystemStats() {
    if (!prevCpuTotals) {
        prevCpuTotals = readCpuTotals();
        await new Promise((resolve) => setTimeout(resolve, 220));
    }
    const curr = readCpuTotals();
    const totalDiff = curr.total - prevCpuTotals.total;
    const idleDiff = curr.idle - prevCpuTotals.idle;
    prevCpuTotals = curr;
    const cpuPercent = totalDiff > 0
        ? Math.min(100, Math.max(0, Math.round(((totalDiff - idleDiff) / totalDiff) * 100)))
        : 0;
    const totalMem = os_1.default.totalmem();
    const freeMem = os_1.default.freemem();
    const usedMem = Math.max(0, totalMem - freeMem);
    const ramPercent = totalMem > 0 ? Math.min(100, Math.max(0, Math.round((usedMem / totalMem) * 100))) : 0;
    const ramUsedGb = Math.round((usedMem / 1024 ** 3) * 10) / 10;
    const ramTotalGb = Math.round((totalMem / 1024 ** 3) * 10) / 10;
    return {
        supported: true,
        cpuPercent,
        ramPercent,
        ramUsedGb,
        ramTotalGb,
        cpuCores: os_1.default.cpus().length || 1,
    };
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
                if (!isAuthenticated) {
                    focusLoginWindow();
                    return;
                }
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
        if (isDraggingWindow && ignore)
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
        if (!isExpanded && !isDraggingWindow) {
            applyWindowPosition(true);
        }
    });
    electron_1.ipcMain.on('island:set-pill-width', (_event, width) => {
        if (typeof width !== 'number' || !Number.isFinite(width))
            return;
        const clamped = Math.min(196, Math.max(72, Math.round(width)));
        if (clamped === currentPillWidth)
            return;
        currentPillWidth = clamped;
        if (!isExpanded && !isDraggingWindow) {
            applyWindowPosition(true);
            broadcastState();
        }
    });
    electron_1.ipcMain.on('island:set-dragging', (_event, dragging) => {
        const next = Boolean(dragging);
        if (next && !isDraggingWindow) {
            const geom = computeLayoutGeometry();
            dragAnchorLock = {
                verticalAnchor: geom.layout.verticalAnchor,
                horizontalAnchor: geom.layout.horizontalAnchor,
            };
            if (mainWindow && !mainWindow.isDestroyed()) {
                mainWindow.setIgnoreMouseEvents(false);
            }
        }
        else if (!next) {
            dragAnchorLock = null;
        }
        isDraggingWindow = next;
    });
    electron_1.ipcMain.handle('position:set-preset', (_event, preset) => {
        const valid = VALID_PRESETS.includes(preset) ? preset : 'top-center';
        persisted.settings.position = {
            ...persisted.settings.position,
            mode: 'preset',
            preset: valid,
            anchorX: anchorFromPreset(valid),
        };
        const geom = computeLayoutGeometry();
        persisted.settings.position.x = geom.layout.resolvedX;
        persisted.settings.position.y = geom.layout.resolvedY;
        applyWindowPosition();
        (0, storage_cjs_1.savePersistedData)(persisted);
        broadcastState();
        return getSnapshot();
    });
    electron_1.ipcMain.on('position:preview-manual', (_event, x, y, anchorX) => {
        const geom = computeLayoutGeometry();
        const clampedX = Math.min(geom.layout.maxX, Math.max(0, Math.round(Number(x) || 0)));
        const clampedY = Math.min(geom.layout.maxY, Math.max(0, Math.round(Number(y) || 0)));
        const nextAnchorX = sanitizeAnchorX(anchorX, persisted.settings.position.anchorX ?? 'custom');
        persisted.settings.position = {
            ...persisted.settings.position,
            mode: 'manual',
            anchorX: nextAnchorX,
            anchorPillWidth: geom.pillW,
            x: clampedX,
            y: clampedY,
        };
        const updatedGeom = computeLayoutGeometry(undefined, true);
        persisted.settings.position.x = updatedGeom.layout.resolvedX;
        applyWindowPosition(true, true);
    });
    electron_1.ipcMain.handle('position:commit-manual', (_event, x, y, anchorX) => {
        dragAnchorLock = null;
        isDraggingWindow = false;
        const geom = computeLayoutGeometry();
        const clampedX = Math.min(geom.layout.maxX, Math.max(0, Math.round(Number(x) || 0)));
        const clampedY = Math.min(geom.layout.maxY, Math.max(0, Math.round(Number(y) || 0)));
        const nextAnchorX = sanitizeAnchorX(anchorX, persisted.settings.position.anchorX ?? 'custom');
        persisted.settings.position = {
            ...persisted.settings.position,
            mode: 'manual',
            anchorX: nextAnchorX,
            anchorPillWidth: geom.pillW,
            x: clampedX,
            y: clampedY,
        };
        const updatedGeom = computeLayoutGeometry();
        persisted.settings.position.x = updatedGeom.layout.resolvedX;
        applyWindowPosition();
        (0, storage_cjs_1.savePersistedData)(persisted);
        broadcastState();
        return getSnapshot();
    });
    electron_1.ipcMain.on('app:quit', () => {
        isQuitting = true;
        electron_1.app.quit();
    });
    electron_1.ipcMain.handle('app:get-state', () => getSnapshot());
    electron_1.ipcMain.handle('settings:open', (_event, category) => {
        openSettingsWindow(category);
    });
    electron_1.ipcMain.on('settings-window:action', (_event, action) => {
        if (!settingsWindow || settingsWindow.isDestroyed())
            return;
        if (action === 'minimize') {
            settingsWindow.minimize();
        }
        else if (action === 'maximize') {
            if (settingsWindow.isMaximized()) {
                settingsWindow.unmaximize();
            }
            else {
                settingsWindow.maximize();
            }
        }
        else if (action === 'close') {
            settingsWindow.close();
        }
    });
    electron_1.ipcMain.on('login-window:action', (_event, action) => {
        if (!loginWindow || loginWindow.isDestroyed())
            return;
        if (action === 'minimize') {
            loginWindow.minimize();
        }
        else if (action === 'close') {
            if (activeLoopbackCancel) {
                activeLoopbackCancel();
            }
            isQuitting = true;
            loginWindow.close();
            electron_1.app.quit();
        }
    });
    electron_1.ipcMain.handle('auth:google-loopback-cancel', () => {
        if (activeLoopbackCancel) {
            activeLoopbackCancel();
        }
    });
    electron_1.ipcMain.handle('auth:google-loopback-signin', async () => {
        if (activeLoopbackCancel) {
            activeLoopbackCancel();
        }
        let fbConfig;
        try {
            const configPath = path_1.default.join(electron_1.app.getAppPath(), 'firebase-applet-config.json');
            const raw = JSON.parse(fs_1.default.readFileSync(configPath, 'utf-8'));
            fbConfig = {
                apiKey: raw.apiKey,
                authDomain: raw.authDomain,
                projectId: raw.projectId,
                appId: raw.appId,
            };
            if (!fbConfig.apiKey || !fbConfig.authDomain) {
                return { ok: false, error: 'Configuração do Firebase ausente para autenticação.' };
            }
        }
        catch {
            return { ok: false, error: 'Não foi possível carregar a configuração do Firebase.' };
        }
        const nonce = crypto_1.default.randomBytes(24).toString('hex');
        return new Promise((resolve) => {
            let finished = false;
            let timeoutHandle = null;
            let server = null;
            const finish = (res) => {
                if (finished)
                    return;
                finished = true;
                activeLoopbackCancel = null;
                if (timeoutHandle)
                    clearTimeout(timeoutHandle);
                try {
                    server?.close();
                }
                catch {
                    // ignora erro ao encerrar servidor local
                }
                resolve(res);
            };
            activeLoopbackCancel = () => {
                finish({ ok: false, cancelled: true });
            };
            const htmlPage = `<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>Entrar na Orbe com Google</title>
  <style>
    :root { color-scheme: dark; }
    * { box-sizing: border-box; font-family: system-ui, -apple-system, Segoe UI, sans-serif; }
    body {
      margin: 0; min-height: 100vh; display: flex; align-items: center; justify-content: center;
      background: radial-gradient(circle at top, rgba(16,185,129,.16), transparent 55%), #060a08;
      color: #f2faf6; padding: 24px;
    }
    .card {
      width: 100%; max-width: 410px; border-radius: 22px; padding: 28px;
      background: linear-gradient(180deg, rgba(16,27,22,.96), rgba(8,14,11,.98));
      border: 1px solid rgba(110,231,183,.22);
      box-shadow: 0 24px 60px rgba(0,0,0,.75);
      text-align: center;
    }
    .eyes {
      width: 58px; height: 28px; margin: 0 auto 18px; border-radius: 999px;
      background: #0c1712; border: 1px solid rgba(110,231,183,.24);
      display: flex; align-items: center; justify-content: center; gap: 7px;
    }
    .eye {
      width: 5px; height: 12px; border-radius: 999px;
      background: linear-gradient(180deg, #ecfdf5 0%, #34d399 100%);
      box-shadow: 0 0 10px rgba(52,211,153,.55);
    }
    h1 { margin: 0 0 8px; font-size: 20px; font-weight: 600; }
    p { margin: 0 0 22px; font-size: 13px; line-height: 1.5; color: #95aca0; }
    button {
      width: 100%; border: 0; border-radius: 14px; padding: 12px 18px; cursor: pointer;
      background: #34d399; color: #03170f; font-weight: 600; font-size: 14px;
      transition: background .15s ease;
    }
    button:hover { background: #6ee7b7; }
    button:disabled { opacity: .6; cursor: default; }
    .status { margin-top: 16px; font-size: 12px; color: #a7f3d0; min-height: 18px; }
    .err { color: #fca5a5; }
  </style>
</head>
<body>
  <div class="card">
    <div class="eyes"><span class="eye"></span><span class="eye"></span></div>
    <h1>Conectar conta Google à Orbe</h1>
    <p>Confirme sua conta Google abaixo para salvar seu perfil e preferências com segurança.</p>
    <button id="login-btn" type="button">Continuar com Google</button>
    <div id="status" class="status"></div>
  </div>
  <script type="module">
    import { initializeApp } from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-app.js';
    import { getAuth, GoogleAuthProvider, signInWithPopup, signOut } from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js';

    const fbConfig = ${JSON.stringify(fbConfig)};
    const expectedNonce = ${JSON.stringify(nonce)};
    const btn = document.getElementById('login-btn');
    const statusEl = document.getElementById('status');

    const app = initializeApp(fbConfig);
    const auth = getAuth(app);
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });

    btn.addEventListener('click', async () => {
      btn.disabled = true;
      statusEl.className = 'status';
      statusEl.textContent = 'Aguardando confirmação do Google...';
      try {
        const result = await signInWithPopup(auth, provider);
        const cred = GoogleAuthProvider.credentialFromResult(result);
        const idToken = cred?.idToken || '';
        const accessToken = cred?.accessToken || '';
        if (!idToken && !accessToken) {
          throw new Error('Não foi possível obter a credencial da conta.');
        }
        const resp = await fetch('/callback', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ nonce: expectedNonce, idToken, accessToken })
        });
        if (!resp.ok) {
          throw new Error('Falha ao retornar os dados para a Orbe.');
        }
        try { await signOut(auth); } catch {}
        btn.style.display = 'none';
        statusEl.textContent = 'Login concluído! Você já pode voltar para a janela da Orbe.';
        setTimeout(() => { try { window.close(); } catch {} }, 800);
      } catch (err) {
        btn.disabled = false;
        statusEl.className = 'status err';
        const code = err && err.code ? String(err.code) : '';
        if (code === 'auth/popup-closed-by-user') {
          statusEl.textContent = 'Janela fechada antes de concluir. Clique para tentar novamente.';
        } else if (code === 'auth/popup-blocked') {
          statusEl.textContent = 'Pop-up bloqueado pelo navegador. Permita o pop-up e clique novamente.';
        } else {
          statusEl.textContent = (err && err.message) ? err.message : 'Erro ao autenticar com o Google.';
        }
      }
    });
  </script>
</body>
</html>`;
            server = http_1.default.createServer((req, res) => {
                const remote = req.socket.remoteAddress || '';
                if (remote !== '127.0.0.1' && remote !== '::1' && remote !== '::ffff:127.0.0.1') {
                    res.writeHead(403);
                    res.end('Forbidden');
                    return;
                }
                const reqUrl = new URL(req.url || '/', 'http://localhost');
                if (req.method === 'GET' && reqUrl.pathname === '/auth') {
                    if (reqUrl.searchParams.get('nonce') !== nonce) {
                        res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
                        res.end('Sessão inválida');
                        return;
                    }
                    res.writeHead(200, {
                        'Content-Type': 'text/html; charset=utf-8',
                        'Cache-Control': 'no-store',
                    });
                    res.end(htmlPage);
                    return;
                }
                if (req.method === 'POST' && reqUrl.pathname === '/callback') {
                    let body = '';
                    let totalBytes = 0;
                    req.on('data', (chunk) => {
                        totalBytes += chunk.length;
                        if (totalBytes <= 65_536) {
                            body += chunk.toString('utf8');
                        }
                    });
                    req.on('end', () => {
                        try {
                            const parsed = JSON.parse(body);
                            if (parsed.nonce !== nonce || (!parsed.idToken && !parsed.accessToken)) {
                                res.writeHead(400, { 'Content-Type': 'application/json' });
                                res.end(JSON.stringify({ ok: false }));
                                return;
                            }
                            res.writeHead(200, { 'Content-Type': 'application/json' });
                            res.end(JSON.stringify({ ok: true }));
                            if (loginWindow && !loginWindow.isDestroyed()) {
                                if (loginWindow.isMinimized())
                                    loginWindow.restore();
                                loginWindow.show();
                                loginWindow.focus();
                            }
                            finish({
                                ok: true,
                                idToken: parsed.idToken || undefined,
                                accessToken: parsed.accessToken || undefined,
                            });
                        }
                        catch {
                            res.writeHead(400, { 'Content-Type': 'application/json' });
                            res.end(JSON.stringify({ ok: false }));
                        }
                    });
                    return;
                }
                res.writeHead(404);
                res.end('Not found');
            });
            server.on('error', () => {
                finish({
                    ok: false,
                    error: 'Não foi possível iniciar o servidor local de autenticação.',
                });
            });
            server.listen(0, () => {
                const addr = server?.address();
                if (!addr || typeof addr === 'string') {
                    finish({ ok: false, error: 'Porta local indisponível para autenticação.' });
                    return;
                }
                const authUrl = `http://localhost:${addr.port}/auth?nonce=${nonce}`;
                void electron_1.shell.openExternal(authUrl).catch(() => {
                    finish({ ok: false, error: 'Não foi possível abrir o navegador para login.' });
                });
            });
            timeoutHandle = setTimeout(() => {
                finish({
                    ok: false,
                    error: 'Tempo limite excedido aguardando o login no navegador.',
                });
            }, 180_000);
        });
    });
    electron_1.ipcMain.handle('auth:notify-session', (_event, nextAccount, options) => {
        const wasAuthenticated = isAuthenticated;
        accountState = {
            authenticated: Boolean(nextAccount?.authenticated),
            uid: nextAccount?.uid ?? null,
            displayName: nextAccount?.displayName ?? null,
            email: nextAccount?.email ?? null,
            photoURL: nextAccount?.photoURL ?? null,
            lastSyncedAtMs: nextAccount?.lastSyncedAtMs ?? null,
            syncStatus: nextAccount?.syncStatus ?? 'idle',
            syncError: nextAccount?.syncError ?? null,
        };
        if (accountState.authenticated) {
            isAuthenticated = true;
            if (loginWindow && !loginWindow.isDestroyed()) {
                loginWindow.close();
                loginWindow = null;
            }
            if (!wasAuthenticated) {
                revealMainIsland(Boolean(options?.interactiveLogin));
            }
        }
        else {
            isAuthenticated = false;
            if (mainWindow && !mainWindow.isDestroyed()) {
                isExpanded = false;
                mainWindow.hide();
            }
            if (settingsWindow && !settingsWindow.isDestroyed()) {
                settingsWindow.close();
                settingsWindow = null;
            }
            focusLoginWindow();
        }
        broadcastState();
        return getSnapshot();
    });
    electron_1.ipcMain.handle('auth:sign-out', () => {
        isAuthenticated = false;
        accountState = createEmptyAccountState();
        if (mainWindow && !mainWindow.isDestroyed()) {
            isExpanded = false;
            mainWindow.hide();
        }
        if (settingsWindow && !settingsWindow.isDestroyed()) {
            settingsWindow.close();
            settingsWindow = null;
        }
        broadcastState();
        focusLoginWindow();
    });
    electron_1.ipcMain.handle('auth:request-sync-now', () => {
        if (isAuthenticated && mainWindow && !mainWindow.isDestroyed()) {
            sendIslandCommand({ type: 'sync-now' });
        }
    });
    electron_1.ipcMain.handle('island:start-move', () => {
        if (!isAuthenticated)
            return;
        if (mainWindow && !mainWindow.isDestroyed()) {
            hiddenByFullscreen = false;
            mainWindow.show();
            sendIslandCommand({ type: 'start-move-mode' });
        }
    });
    electron_1.ipcMain.handle('settings:reset', () => {
        const prevShortcut = persisted.settings.globalShortcut;
        const prevStartup = persisted.settings.launchAtStartup;
        const prevMediaEnabled = persisted.settings.features.media.enabled;
        persisted.settings = (0, storage_cjs_1.createDefaultSettings)();
        if (persisted.settings.globalShortcut !== prevShortcut) {
            applyGlobalShortcut(persisted.settings.globalShortcut);
        }
        if (persisted.settings.launchAtStartup !== prevStartup) {
            applyLoginItemSetting(persisted.settings.launchAtStartup);
        }
        if (persisted.settings.features.media.enabled !== prevMediaEnabled) {
            syncMediaMonitoring(persisted.settings.features.media.enabled);
        }
        if (persisted.focus.status === 'idle') {
            const phaseSec = (persisted.focus.phase === 'break'
                ? persisted.settings.focusBreakMinutes
                : persisted.settings.focusDefaultMinutes) * 60;
            persisted.focus.durationSeconds = phaseSec;
            persisted.focus.remainingSeconds = phaseSec;
        }
        applyWindowPosition();
        (0, storage_cjs_1.savePersistedData)(persisted);
        broadcastState();
        return getSnapshot();
    });
    electron_1.ipcMain.handle('settings:update', (_event, partial) => {
        const nextFocusMin = typeof partial.focusDefaultMinutes === 'number' &&
            Number.isFinite(partial.focusDefaultMinutes)
            ? Math.min(180, Math.max(1, Math.round(partial.focusDefaultMinutes)))
            : persisted.settings.focusDefaultMinutes;
        const nextBreakMin = typeof partial.focusBreakMinutes === 'number' &&
            Number.isFinite(partial.focusBreakMinutes)
            ? Math.min(60, Math.max(1, Math.round(partial.focusBreakMinutes)))
            : persisted.settings.focusBreakMinutes;
        const nextFocusTone = typeof partial.focusAlertTone === 'string' &&
            VALID_TONES.includes(partial.focusAlertTone)
            ? partial.focusAlertTone
            : persisted.settings.focusAlertTone;
        const nextReminderTone = typeof partial.reminderAlertTone === 'string' &&
            VALID_TONES.includes(partial.reminderAlertTone)
            ? partial.reminderAlertTone
            : persisted.settings.reminderAlertTone;
        const nextAmbient = typeof partial.ambientSound === 'string' &&
            VALID_AMBIENT.includes(partial.ambientSound)
            ? partial.ambientSound
            : persisted.settings.ambientSound;
        const nextAmbientVol = typeof partial.ambientVolume === 'number' && Number.isFinite(partial.ambientVolume)
            ? Math.max(0, Math.min(100, Math.round(partial.ambientVolume)))
            : persisted.settings.ambientVolume;
        const prevShortcut = persisted.settings.globalShortcut;
        const nextShortcut = typeof partial.globalShortcut === 'string'
            ? partial.globalShortcut.trim()
            : persisted.settings.globalShortcut;
        const prevStartup = persisted.settings.launchAtStartup;
        const nextStartup = typeof partial.launchAtStartup === 'boolean'
            ? partial.launchAtStartup
            : persisted.settings.launchAtStartup;
        const prevFeatures = persisted.settings.features;
        const partialFeatures = partial.features;
        const nextFeatures = partialFeatures
            ? {
                media: {
                    visible: typeof partialFeatures.media?.visible === 'boolean'
                        ? partialFeatures.media.visible
                        : prevFeatures.media.visible,
                    enabled: typeof partialFeatures.media?.enabled === 'boolean'
                        ? partialFeatures.media.enabled
                        : prevFeatures.media.enabled,
                },
                focus: {
                    visible: typeof partialFeatures.focus?.visible === 'boolean'
                        ? partialFeatures.focus.visible
                        : prevFeatures.focus.visible,
                    enabled: typeof partialFeatures.focus?.enabled === 'boolean'
                        ? partialFeatures.focus.enabled
                        : prevFeatures.focus.enabled,
                },
                reminders: {
                    visible: typeof partialFeatures.reminders?.visible === 'boolean'
                        ? partialFeatures.reminders.visible
                        : prevFeatures.reminders.visible,
                    enabled: typeof partialFeatures.reminders?.enabled === 'boolean'
                        ? partialFeatures.reminders.enabled
                        : prevFeatures.reminders.enabled,
                },
                clipboard: {
                    visible: typeof partialFeatures.clipboard?.visible === 'boolean'
                        ? partialFeatures.clipboard.visible
                        : prevFeatures.clipboard.visible,
                    enabled: typeof partialFeatures.clipboard?.enabled === 'boolean'
                        ? partialFeatures.clipboard.enabled
                        : prevFeatures.clipboard.enabled,
                },
                notes: {
                    visible: typeof partialFeatures.notes?.visible === 'boolean'
                        ? partialFeatures.notes.visible
                        : prevFeatures.notes.visible,
                },
            }
            : prevFeatures;
        persisted.settings = {
            autoExpandOnHover: typeof partial.autoExpandOnHover === 'boolean'
                ? partial.autoExpandOnHover
                : persisted.settings.autoExpandOnHover,
            autoMinimizeIdle: typeof partial.autoMinimizeIdle === 'boolean'
                ? partial.autoMinimizeIdle
                : persisted.settings.autoMinimizeIdle,
            hideInFullscreen: typeof partial.hideInFullscreen === 'boolean'
                ? partial.hideInFullscreen
                : persisted.settings.hideInFullscreen,
            focusDefaultMinutes: nextFocusMin,
            focusBreakMinutes: nextBreakMin,
            focusAutoCycle: typeof partial.focusAutoCycle === 'boolean'
                ? partial.focusAutoCycle
                : persisted.settings.focusAutoCycle,
            soundEnabled: typeof partial.soundEnabled === 'boolean'
                ? partial.soundEnabled
                : persisted.settings.soundEnabled,
            focusAlertTone: nextFocusTone,
            reminderAlertTone: nextReminderTone,
            ambientSound: nextAmbient,
            ambientVolume: nextAmbientVol,
            globalShortcut: nextShortcut,
            launchAtStartup: nextStartup,
            showPcMonitor: typeof partial.showPcMonitor === 'boolean'
                ? partial.showPcMonitor
                : persisted.settings.showPcMonitor,
            straightAxisLock: typeof partial.straightAxisLock === 'boolean'
                ? partial.straightAxisLock
                : persisted.settings.straightAxisLock,
            features: nextFeatures,
            position: persisted.settings.position,
        };
        if (nextShortcut !== prevShortcut) {
            applyGlobalShortcut(nextShortcut);
        }
        if (nextStartup !== prevStartup) {
            applyLoginItemSetting(nextStartup);
        }
        if (nextFeatures.media.enabled !== prevFeatures.media.enabled) {
            syncMediaMonitoring(nextFeatures.media.enabled);
        }
        if (!nextFeatures.focus.enabled && persisted.focus.status === 'running') {
            const rem = persisted.focus.endTimeMs !== null
                ? Math.max(1, Math.ceil((persisted.focus.endTimeMs - Date.now()) / 1000))
                : persisted.focus.remainingSeconds;
            persisted.focus = {
                ...persisted.focus,
                status: 'paused',
                remainingSeconds: rem,
                endTimeMs: null,
            };
        }
        if (!nextFeatures.reminders.enabled && firingReminderId) {
            firingReminderId = null;
        }
        if (persisted.focus.status === 'idle') {
            const phaseSec = (persisted.focus.phase === 'break' ? nextBreakMin : nextFocusMin) * 60;
            persisted.focus.durationSeconds = phaseSec;
            persisted.focus.remainingSeconds = phaseSec;
        }
        (0, storage_cjs_1.savePersistedData)(persisted);
        broadcastState();
        return getSnapshot();
    });
    electron_1.ipcMain.handle('settings:apply-remote', (_event, remote) => {
        const prevShortcut = persisted.settings.globalShortcut;
        const prevStartup = persisted.settings.launchAtStartup;
        const prevMediaEnabled = persisted.settings.features.media.enabled;
        const nextFocusMin = typeof remote.focusDefaultMinutes === 'number' && Number.isFinite(remote.focusDefaultMinutes)
            ? Math.min(180, Math.max(1, Math.round(remote.focusDefaultMinutes)))
            : persisted.settings.focusDefaultMinutes;
        const nextBreakMin = typeof remote.focusBreakMinutes === 'number' && Number.isFinite(remote.focusBreakMinutes)
            ? Math.min(60, Math.max(1, Math.round(remote.focusBreakMinutes)))
            : persisted.settings.focusBreakMinutes;
        const nextPreset = remote.position?.preset && VALID_PRESETS.includes(remote.position.preset)
            ? remote.position.preset
            : persisted.settings.position.preset;
        const nextPosMode = remote.position?.mode === 'manual' ? 'manual' : 'preset';
        const nextPosition = {
            mode: nextPosMode,
            preset: nextPreset,
            x: typeof remote.position?.x === 'number' && Number.isFinite(remote.position.x)
                ? Math.min(10000, Math.max(0, Math.round(remote.position.x)))
                : 0,
            y: typeof remote.position?.y === 'number' && Number.isFinite(remote.position.y)
                ? Math.min(10000, Math.max(0, Math.round(remote.position.y)))
                : 0,
            ...(remote.position?.anchorX
                ? {
                    anchorX: sanitizeAnchorX(remote.position.anchorX, anchorFromPreset(nextPreset)),
                }
                : {}),
            ...(typeof remote.position?.anchorPillWidth === 'number' &&
                Number.isFinite(remote.position.anchorPillWidth)
                ? {
                    anchorPillWidth: Math.min(240, Math.max(72, Math.round(remote.position.anchorPillWidth))),
                }
                : {}),
        };
        const nextFeatures = {
            media: {
                visible: Boolean(remote.features?.media?.visible ?? true),
                enabled: Boolean(remote.features?.media?.enabled ?? true),
            },
            focus: {
                visible: Boolean(remote.features?.focus?.visible ?? true),
                enabled: Boolean(remote.features?.focus?.enabled ?? true),
            },
            reminders: {
                visible: Boolean(remote.features?.reminders?.visible ?? true),
                enabled: Boolean(remote.features?.reminders?.enabled ?? true),
            },
            clipboard: {
                visible: Boolean(remote.features?.clipboard?.visible ?? true),
                enabled: Boolean(remote.features?.clipboard?.enabled ?? true),
            },
            notes: {
                visible: Boolean(remote.features?.notes?.visible ?? true),
            },
        };
        persisted.settings = {
            autoExpandOnHover: Boolean(remote.autoExpandOnHover),
            autoMinimizeIdle: Boolean(remote.autoMinimizeIdle),
            hideInFullscreen: Boolean(remote.hideInFullscreen),
            focusDefaultMinutes: nextFocusMin,
            focusBreakMinutes: nextBreakMin,
            focusAutoCycle: Boolean(remote.focusAutoCycle),
            soundEnabled: Boolean(remote.soundEnabled),
            focusAlertTone: VALID_TONES.includes(remote.focusAlertTone)
                ? remote.focusAlertTone
                : persisted.settings.focusAlertTone,
            reminderAlertTone: VALID_TONES.includes(remote.reminderAlertTone)
                ? remote.reminderAlertTone
                : persisted.settings.reminderAlertTone,
            ambientSound: VALID_AMBIENT.includes(remote.ambientSound)
                ? remote.ambientSound
                : persisted.settings.ambientSound,
            ambientVolume: typeof remote.ambientVolume === 'number' && Number.isFinite(remote.ambientVolume)
                ? Math.max(0, Math.min(100, Math.round(remote.ambientVolume)))
                : persisted.settings.ambientVolume,
            globalShortcut: typeof remote.globalShortcut === 'string'
                ? remote.globalShortcut.trim().slice(0, 64)
                : persisted.settings.globalShortcut,
            launchAtStartup: Boolean(remote.launchAtStartup),
            showPcMonitor: Boolean(remote.showPcMonitor),
            straightAxisLock: Boolean(remote.straightAxisLock),
            features: nextFeatures,
            position: nextPosition,
        };
        if (persisted.settings.globalShortcut !== prevShortcut) {
            applyGlobalShortcut(persisted.settings.globalShortcut);
        }
        if (persisted.settings.launchAtStartup !== prevStartup) {
            applyLoginItemSetting(persisted.settings.launchAtStartup);
        }
        if (persisted.settings.features.media.enabled !== prevMediaEnabled) {
            syncMediaMonitoring(persisted.settings.features.media.enabled);
        }
        if (persisted.focus.status === 'idle') {
            const phaseSec = (persisted.focus.phase === 'break' ? nextBreakMin : nextFocusMin) * 60;
            persisted.focus.durationSeconds = phaseSec;
            persisted.focus.remainingSeconds = phaseSec;
        }
        applyWindowPosition();
        (0, storage_cjs_1.savePersistedData)(persisted);
        broadcastState();
        return getSnapshot();
    });
    electron_1.ipcMain.handle('media:get', () => persisted.settings.features.media.enabled ? (0, media_cjs_1.getCurrentMediaState)() : emptyMediaState());
    electron_1.ipcMain.handle('media:action', async (_event, action) => {
        if (action === 'playpause' || action === 'next' || action === 'previous') {
            (0, media_cjs_1.sendMediaAction)(action);
        }
    });
    electron_1.ipcMain.handle('brightness:get', async () => (0, brightness_cjs_1.getBrightness)());
    electron_1.ipcMain.handle('brightness:set', async (_event, value) => (0, brightness_cjs_1.setBrightness)(value));
    electron_1.ipcMain.handle('volume:get', async () => (0, volume_cjs_1.getVolume)());
    electron_1.ipcMain.handle('volume:set', async (_event, value) => (0, volume_cjs_1.setVolume)(value));
    electron_1.ipcMain.handle('volume:mute', async (_event, muted) => (0, volume_cjs_1.setVolumeMuted)(Boolean(muted)));
    electron_1.ipcMain.handle('focus:start', (_event, minutes, phase) => {
        const targetPhase = phase === 'break' ? 'break' : phase === 'focus' ? 'focus' : persisted.focus.phase || 'focus';
        const defaultMins = targetPhase === 'break'
            ? persisted.settings.focusBreakMinutes
            : persisted.settings.focusDefaultMinutes;
        const mins = typeof minutes === 'number' && Number.isFinite(minutes) && minutes >= 1 && minutes <= 180
            ? Math.round(minutes)
            : defaultMins;
        const totalSeconds = mins * 60;
        persisted.focus = {
            status: 'running',
            phase: targetPhase,
            completedCycles: persisted.focus.completedCycles || 0,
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
    electron_1.ipcMain.handle('focus:reset', (_event, phase) => {
        const nextPhase = phase === 'break' ? 'break' : 'focus';
        const totalSeconds = (nextPhase === 'break'
            ? persisted.settings.focusBreakMinutes
            : persisted.settings.focusDefaultMinutes) * 60;
        persisted.focus = {
            status: 'idle',
            phase: nextPhase,
            completedCycles: persisted.focus.completedCycles || 0,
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
    // Área de transferência
    electron_1.ipcMain.handle('clipboard:copy', async (_event, id) => {
        const item = persisted.clipboard.find((c) => c.id === id);
        if (item) {
            lastObservedClipboardText = item.text;
            try {
                await electron_1.clipboard.writeText(item.text);
            }
            catch {
                // ignora erro pontual ao escrever na área de transferência
            }
        }
        return getSnapshot();
    });
    electron_1.ipcMain.handle('clipboard:toggle-pin', (_event, id) => {
        const idx = persisted.clipboard.findIndex((c) => c.id === id);
        if (idx >= 0) {
            persisted.clipboard[idx] = {
                ...persisted.clipboard[idx],
                pinned: !persisted.clipboard[idx].pinned,
            };
            persisted.clipboard = sortAndTrimClipboard(persisted.clipboard);
            (0, storage_cjs_1.savePersistedData)(persisted);
            broadcastState();
        }
        return getSnapshot();
    });
    electron_1.ipcMain.handle('clipboard:delete', (_event, id) => {
        persisted.clipboard = persisted.clipboard.filter((c) => c.id !== id);
        (0, storage_cjs_1.savePersistedData)(persisted);
        broadcastState();
        return getSnapshot();
    });
    electron_1.ipcMain.handle('clipboard:clear', () => {
        const hasUnpinned = persisted.clipboard.some((c) => !c.pinned);
        persisted.clipboard = hasUnpinned ? persisted.clipboard.filter((c) => c.pinned) : [];
        (0, storage_cjs_1.savePersistedData)(persisted);
        broadcastState();
        return getSnapshot();
    });
    // Notas rápidas
    electron_1.ipcMain.handle('notes:save', (_event, input) => {
        const title = typeof input.title === 'string' ? input.title.slice(0, 80).trim() : '';
        const content = typeof input.content === 'string' ? input.content.slice(0, 20_000) : '';
        const now = Date.now();
        if (input.id) {
            const idx = persisted.notes.findIndex((n) => n.id === input.id);
            if (idx >= 0) {
                persisted.notes[idx] = {
                    ...persisted.notes[idx],
                    title,
                    content,
                    updatedAtMs: now,
                };
                persisted.notes.sort((a, b) => b.updatedAtMs - a.updatedAtMs);
                (0, storage_cjs_1.savePersistedData)(persisted);
                broadcastState();
                return getSnapshot();
            }
        }
        if (!title && !content.trim()) {
            return getSnapshot();
        }
        const nextNote = {
            id: input.id || `note_${now}_${Math.random().toString(36).slice(2, 7)}`,
            title,
            content,
            createdAtMs: now,
            updatedAtMs: now,
        };
        persisted.notes = [nextNote, ...persisted.notes].slice(0, storage_cjs_1.MAX_NOTES_ITEMS);
        (0, storage_cjs_1.savePersistedData)(persisted);
        broadcastState();
        return getSnapshot();
    });
    electron_1.ipcMain.handle('notes:delete', (_event, id) => {
        persisted.notes = persisted.notes.filter((n) => n.id !== id);
        (0, storage_cjs_1.savePersistedData)(persisted);
        broadcastState();
        return getSnapshot();
    });
    // Monitor leve de CPU e RAM (chamado sob demanda apenas com painel aberto)
    electron_1.ipcMain.handle('system:get-stats', async () => readSystemStats());
}
const gotSingleLock = electron_1.app.requestSingleInstanceLock();
if (!gotSingleLock) {
    electron_1.app.quit();
}
else {
    electron_1.app.on('second-instance', () => {
        if (!isAuthenticated) {
            focusLoginWindow();
            return;
        }
        if (mainWindow && !mainWindow.isDestroyed()) {
            hiddenByFullscreen = false;
            mainWindow.show();
            sendIslandCommand({ type: 'expand' });
        }
    });
    electron_1.app.whenReady().then(() => {
        if ((0, powershell_cjs_1.isWindows)()) {
            electron_1.app.setAppUserModelId('com.orbe.app');
        }
        persisted = (0, storage_cjs_1.loadPersistedData)();
        reconcileOnStartup();
        registerBaseIpc();
        createLoginWindow(false);
        createWindow();
        createTray();
        if (persisted.settings.features.media.enabled) {
            syncMediaMonitoring(true);
        }
        (0, brightness_cjs_1.startBrightnessService)();
        (0, volume_cjs_1.startVolumeService)();
        applyGlobalShortcut(persisted.settings.globalShortcut);
        applyLoginItemSetting(persisted.settings.launchAtStartup);
        startScheduler();
        startClipboardWatcher();
        startFullscreenMonitor();
        startCursorHoverFallback();
        const handleDisplayChange = () => {
            applyWindowPosition();
            broadcastState();
        };
        electron_1.screen.on('display-metrics-changed', handleDisplayChange);
        electron_1.screen.on('display-added', handleDisplayChange);
        electron_1.screen.on('display-removed', handleDisplayChange);
    });
    electron_1.app.on('before-quit', () => {
        isQuitting = true;
        if (activeLoopbackCancel) {
            activeLoopbackCancel();
        }
        try {
            electron_1.globalShortcut.unregisterAll();
        }
        catch {
            // ignora
        }
        if (fullscreenTimer)
            clearInterval(fullscreenTimer);
        if (cursorWatchTimer)
            clearInterval(cursorWatchTimer);
        if (schedulerTimer)
            clearInterval(schedulerTimer);
        if (clipboardTimer)
            clearInterval(clipboardTimer);
        (0, media_cjs_1.stopMediaService)();
        (0, brightness_cjs_1.stopBrightnessService)();
        (0, volume_cjs_1.stopVolumeService)();
        (0, powershell_cjs_1.terminateAllChildProcesses)();
    });
    electron_1.app.on('window-all-closed', () => {
        if (!isQuitting)
            return;
        electron_1.app.quit();
    });
}
