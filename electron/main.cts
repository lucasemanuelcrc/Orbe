import path from 'path';
import {
  app,
  BrowserWindow,
  ipcMain,
  Menu,
  nativeImage,
  Notification,
  screen,
  Tray,
} from 'electron';
import {
  isWindows,
  resolveResourceAsset,
  runPowershellOnce,
  terminateAllChildProcesses,
} from './powershell.cjs';
import {
  getCurrentMediaState,
  sendMediaAction,
  startMediaService,
  stopMediaService,
} from './media.cjs';
import {
  getBrightness,
  setBrightness,
  startBrightnessService,
  stopBrightnessService,
} from './brightness.cjs';
import { loadPersistedData, savePersistedData } from './storage.cjs';
import {
  AppSettings,
  AppStateSnapshot,
  BrightnessState,
  IslandLayoutInfo,
  MediaState,
  PanelTab,
  PersistedData,
  PositionPreset,
  ReminderItem,
  ReminderRepeat,
} from './types.cjs';

const WIN_WIDTH = 480;
const WIN_HEIGHT = 480;
const EXPANDED_W = 396;
const PILL_H = 34;
const PAD_X = 24;
const PAD_Y = 20;
const SCREEN_MARGIN = 8;

const VALID_PRESETS: PositionPreset[] = [
  'top-left',
  'top-center',
  'top-right',
  'bottom-left',
  'bottom-center',
  'bottom-right',
];

let mainWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let isQuitting = false;
let isExpanded = false;
let isDraggingWindow = false;
let dragAnchorLock: {
  verticalAnchor: 'top' | 'bottom';
  horizontalAnchor: 'left' | 'center' | 'right';
} | null = null;
let currentPillWidth = 82;
let hiddenByFullscreen = false;
let fullscreenTimer: NodeJS.Timeout | null = null;
let cursorWatchTimer: NodeJS.Timeout | null = null;
let schedulerTimer: NodeJS.Timeout | null = null;
let fullscreenCheckBusy = false;
let pendingFocusStartupAlert = false;

let lastPillScreenRect = {
  left: 0,
  right: 120,
  top: 0,
  bottom: 46,
};

let persisted: PersistedData = {
  settings: {
    autoExpandOnHover: false,
    hideInFullscreen: true,
    focusDefaultMinutes: 25,
    soundEnabled: true,
    position: {
      mode: 'preset',
      preset: 'top-center',
      x: 0,
      y: 0,
    },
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

let firingReminderId: string | null = null;
let focusJustFinished = false;

function computeLayoutGeometry(
  overridePos?: { mode: 'preset' | 'manual'; preset: PositionPreset; x: number; y: number },
  useDragLock = false
): {
  layout: IslandLayoutInfo;
  winX: number;
  winY: number;
  pillScreenX: number;
  pillScreenY: number;
  pillW: number;
} {
  const display = screen.getPrimaryDisplay();
  const workArea = display.workArea;
  const pillW = Math.min(240, Math.max(72, Math.round(currentPillWidth)));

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
    } else if (pos.preset.endsWith('-right')) {
      relX = maxX;
    } else {
      relX = Math.round(maxX / 2);
    }

    if (pos.preset.startsWith('bottom-')) {
      relY = maxY;
    } else {
      relY = 0;
    }
  } else {
    relX = Math.min(maxX, Math.max(0, Math.round(pos.x)));
    relY = Math.min(maxY, Math.max(0, Math.round(pos.y)));
  }

  const pillScreenX = usableMinX + relX;
  const pillScreenY = usableMinY + relY;
  const pillCenterX = pillScreenX + pillW / 2;
  const pillCenterY = pillScreenY + PILL_H / 2;

  let verticalAnchor: 'top' | 'bottom';
  let horizontalAnchor: 'left' | 'center' | 'right';

  if (useDragLock && dragAnchorLock) {
    verticalAnchor = dragAnchorLock.verticalAnchor;
    horizontalAnchor = dragAnchorLock.horizontalAnchor;
  } else if (pos.mode === 'preset') {
    verticalAnchor = pos.preset.startsWith('bottom-') ? 'bottom' : 'top';
    horizontalAnchor = pos.preset.endsWith('-left')
      ? 'left'
      : pos.preset.endsWith('-right')
      ? 'right'
      : 'center';
  } else {
    verticalAnchor = pillCenterY > workArea.y + workArea.height / 2 ? 'bottom' : 'top';
    if (pillCenterX - EXPANDED_W / 2 < usableMinX) {
      horizontalAnchor = 'left';
    } else if (pillCenterX + EXPANDED_W / 2 > workArea.x + workArea.width - SCREEN_MARGIN) {
      horizontalAnchor = 'right';
    } else {
      horizontalAnchor = 'center';
    }
  }

  const winY =
    verticalAnchor === 'top'
      ? Math.round(pillScreenY - PAD_Y)
      : Math.round(pillScreenY + PILL_H + PAD_Y - WIN_HEIGHT);

  const winX =
    horizontalAnchor === 'left'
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

function getSnapshot(): AppStateSnapshot {
  const { layout } = computeLayoutGeometry();
  return {
    settings: {
      ...persisted.settings,
      position: { ...persisted.settings.position },
    },
    focus: { ...persisted.focus },
    reminders: persisted.reminders.map((r) => ({ ...r })),
    firingReminderId,
    focusJustFinished,
    layout,
  };
}

function broadcastState(): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('app:state-changed', getSnapshot());
  }
}

function sendIslandCommand(cmd: {
  type: 'expand' | 'collapse' | 'open-tab' | 'play-sound';
  tab?: PanelTab;
  soundKind?: 'focus' | 'reminder';
}): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    if (hiddenByFullscreen && (cmd.type === 'expand' || cmd.type === 'open-tab')) {
      hiddenByFullscreen = false;
      mainWindow.showInactive();
    }
    mainWindow.webContents.send('island:command', cmd);
  }
}

function applyWindowPosition(positionOnly = false, useDragLock = false): void {
  const geom = computeLayoutGeometry(undefined, useDragLock);
  lastPillScreenRect = {
    left: geom.pillScreenX - 4,
    right: geom.pillScreenX + geom.pillW + 4,
    top: geom.pillScreenY - 4,
    bottom: geom.pillScreenY + PILL_H + 4,
  };
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (positionOnly) {
    mainWindow.setPosition(geom.winX, geom.winY);
  } else {
    mainWindow.setBounds({
      x: geom.winX,
      y: geom.winY,
      width: WIN_WIDTH,
      height: WIN_HEIGHT,
    });
  }
}

function createWindow(): void {
  const geom = computeLayoutGeometry();
  lastPillScreenRect = {
    left: geom.pillScreenX - 4,
    right: geom.pillScreenX + geom.pillW + 4,
    top: geom.pillScreenY - 4,
    bottom: geom.pillScreenY + PILL_H + 4,
  };

  mainWindow = new BrowserWindow({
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
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.setAlwaysOnTop(true, 'screen-saver');
  mainWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: false });
  mainWindow.setIgnoreMouseEvents(true, { forward: true });

  mainWindow.once('ready-to-show', () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    applyWindowPosition();
    mainWindow.showInactive();
    if (pendingFocusStartupAlert) {
      pendingFocusStartupAlert = false;
      triggerFocusCompletionAlerts();
    }
  });

  mainWindow.on('blur', () => {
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

  if (!app.isPackaged && process.env.VITE_DEV_SERVER_URL !== 'false') {
    const devUrl = process.env.VITE_DEV_SERVER_URL || 'http://127.0.0.1:3000';
    mainWindow.loadURL(devUrl).catch(() => {
      mainWindow?.loadFile(path.join(app.getAppPath(), 'dist', 'index.html'));
    });
  } else {
    mainWindow.loadFile(path.join(app.getAppPath(), 'dist', 'index.html'));
  }
}

function createTray(): void {
  const iconPath = resolveResourceAsset('icon.png');
  let image = nativeImage.createFromPath(iconPath);
  if (image.isEmpty()) {
    image = nativeImage.createEmpty();
  } else {
    image = image.resize({ width: 16, height: 16 });
  }

  tray = new Tray(image);
  tray.setToolTip('Orbe');

  const contextMenu = Menu.buildFromTemplate([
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
        app.quit();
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

function startFullscreenMonitor(): void {
  if (fullscreenTimer) clearInterval(fullscreenTimer);
  fullscreenTimer = setInterval(async () => {
    if (!mainWindow || mainWindow.isDestroyed() || isQuitting) return;
    if (!persisted.settings.hideInFullscreen) {
      if (hiddenByFullscreen) {
        hiddenByFullscreen = false;
        mainWindow.showInactive();
      }
      return;
    }
    if (!isWindows() || fullscreenCheckBusy) return;
    fullscreenCheckBusy = true;
    try {
      const res = await runPowershellOnce(
        'fullscreen-check.ps1',
        ['-ExcludePid', String(process.pid)],
        2500
      );
      if (!mainWindow || mainWindow.isDestroyed()) return;
      const isFull = res.ok && res.stdout.trim().toLowerCase() === 'true';
      if (isFull && !hiddenByFullscreen) {
        hiddenByFullscreen = true;
        mainWindow.hide();
      } else if (!isFull && hiddenByFullscreen) {
        hiddenByFullscreen = false;
        mainWindow.showInactive();
        mainWindow.setAlwaysOnTop(true, 'screen-saver');
      }
    } catch {
      // ignora erro transitório da verificação de tela cheia
    } finally {
      fullscreenCheckBusy = false;
    }
  }, 1500);
}

function startCursorHoverFallback(): void {
  if (cursorWatchTimer) clearInterval(cursorWatchTimer);
  cursorWatchTimer = setInterval(() => {
    if (!mainWindow || mainWindow.isDestroyed() || isQuitting) return;
    if (hiddenByFullscreen || isExpanded || isDraggingWindow) return;
    try {
      const cursor = screen.getCursorScreenPoint();
      const inside =
        cursor.x >= lastPillScreenRect.left &&
        cursor.x <= lastPillScreenRect.right &&
        cursor.y >= lastPillScreenRect.top &&
        cursor.y <= lastPillScreenRect.bottom;

      mainWindow.setIgnoreMouseEvents(!inside, inside ? undefined : { forward: true });
    } catch {
      // ignora erros ao consultar posição do cursor
    }
  }, 80);
}

function triggerFocusCompletionAlerts(): void {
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

function parseLocalScheduleMs(dateISO: string, timeHHMM: string): number {
  const [yStr, mStr, dStr] = dateISO.split('-');
  const [hhStr, mmStr] = timeHHMM.split(':');
  const y = Number(yStr) || new Date().getFullYear();
  const m = (Number(mStr) || 1) - 1;
  const d = Number(dStr) || 1;
  const hh = Number(hhStr) || 0;
  const mm = Number(mmStr) || 0;
  return new Date(y, m, d, hh, mm, 0, 0).getTime();
}

function formatLocalDateISO(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(
    date.getDate()
  ).padStart(2, '0')}`;
}

function nextOccurrenceDateISO(
  baseDateISO: string,
  timeHHMM: string,
  repeat: 'daily' | 'weekdays'
): string {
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

function triggerReminderAlerts(reminder: ReminderItem): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    hiddenByFullscreen = false;
    mainWindow.showInactive();
    sendIslandCommand({ type: 'open-tab', tab: 'reminders' });
    if (persisted.settings.soundEnabled) {
      sendIslandCommand({ type: 'play-sound', soundKind: 'reminder' });
    }
  }
  showWindowsNotification('Lembrete — Orbe', reminder.text);
}

function reconcileOnStartup(): void {
  const now = Date.now();
  if (persisted.focus.status === 'running' && persisted.focus.endTimeMs !== null) {
    const remaining = Math.ceil((persisted.focus.endTimeMs - now) / 1000);
    if (remaining > 0) {
      persisted.focus.remainingSeconds = remaining;
    } else {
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
    if (r.completedAtMs !== null) continue;
    const targetMs = r.snoozedUntilMs ?? parseLocalScheduleMs(r.dateISO, r.timeHHMM);
    if (targetMs < now - 59_000) {
      r.overdue = true;
    }
  }
  savePersistedData(persisted);
}

function startScheduler(): void {
  if (schedulerTimer) clearInterval(schedulerTimer);
  schedulerTimer = setInterval(() => {
    if (isQuitting) return;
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
        savePersistedData(persisted);
        broadcastState();
        triggerFocusCompletionAlerts();
      } else if (remaining !== persisted.focus.remainingSeconds) {
        persisted.focus.remainingSeconds = remaining;
        changed = true;
      }
    }

    if (!firingReminderId) {
      const due = persisted.reminders.find((r) => {
        if (r.completedAtMs !== null || r.overdue) return false;
        const targetMs = r.snoozedUntilMs ?? parseLocalScheduleMs(r.dateISO, r.timeHHMM);
        return now >= targetMs;
      });
      if (due) {
        firingReminderId = due.id;
        due.snoozedUntilMs = null;
        savePersistedData(persisted);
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

function showWindowsNotification(title: string, body: string): void {
  try {
    if (Notification.isSupported()) {
      const n = new Notification({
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
  } catch {
    // falha silenciosa caso notificações estejam desativadas no SO
  }
}

function registerBaseIpc(): void {
  ipcMain.on('island:set-mouse-ignore', (_event, ignore: boolean) => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    if (isDraggingWindow && ignore) return;
    if (ignore) {
      mainWindow.setIgnoreMouseEvents(true, { forward: true });
    } else {
      mainWindow.setIgnoreMouseEvents(false);
    }
  });

  ipcMain.on('island:expanded-state', (_event, expanded: boolean) => {
    isExpanded = Boolean(expanded);
    if (!isExpanded && !isDraggingWindow) {
      applyWindowPosition(true);
    }
  });

  ipcMain.on('island:set-pill-width', (_event, width: number) => {
    if (typeof width !== 'number' || !Number.isFinite(width)) return;
    const clamped = Math.min(240, Math.max(72, Math.round(width)));
    if (clamped === currentPillWidth) return;
    currentPillWidth = clamped;
    if (!isExpanded && !isDraggingWindow) {
      applyWindowPosition(true);
      broadcastState();
    }
  });

  ipcMain.on('island:set-dragging', (_event, dragging: boolean) => {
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
    } else if (!next) {
      dragAnchorLock = null;
    }
    isDraggingWindow = next;
  });

  ipcMain.handle('position:set-preset', (_event, preset: PositionPreset) => {
    const valid = VALID_PRESETS.includes(preset) ? preset : 'top-center';
    persisted.settings.position = {
      ...persisted.settings.position,
      mode: 'preset',
      preset: valid,
    };
    const geom = computeLayoutGeometry();
    persisted.settings.position.x = geom.layout.resolvedX;
    persisted.settings.position.y = geom.layout.resolvedY;
    applyWindowPosition();
    savePersistedData(persisted);
    broadcastState();
    return getSnapshot();
  });

  ipcMain.on('position:preview-manual', (_event, x: number, y: number) => {
    const geom = computeLayoutGeometry();
    const clampedX = Math.min(geom.layout.maxX, Math.max(0, Math.round(Number(x) || 0)));
    const clampedY = Math.min(geom.layout.maxY, Math.max(0, Math.round(Number(y) || 0)));
    persisted.settings.position = {
      ...persisted.settings.position,
      mode: 'manual',
      x: clampedX,
      y: clampedY,
    };
    applyWindowPosition(true, true);
  });

  ipcMain.handle('position:commit-manual', (_event, x: number, y: number) => {
    dragAnchorLock = null;
    isDraggingWindow = false;
    const geom = computeLayoutGeometry();
    const clampedX = Math.min(geom.layout.maxX, Math.max(0, Math.round(Number(x) || 0)));
    const clampedY = Math.min(geom.layout.maxY, Math.max(0, Math.round(Number(y) || 0)));
    persisted.settings.position = {
      ...persisted.settings.position,
      mode: 'manual',
      x: clampedX,
      y: clampedY,
    };
    applyWindowPosition();
    savePersistedData(persisted);
    broadcastState();
    return getSnapshot();
  });

  ipcMain.on('app:quit', () => {
    isQuitting = true;
    app.quit();
  });

  ipcMain.handle('app:get-state', () => getSnapshot());

  ipcMain.handle('settings:update', (_event, partial: Partial<AppSettings>) => {
    const nextFocusMin =
      typeof partial.focusDefaultMinutes === 'number'
        ? Math.min(180, Math.max(1, Math.round(partial.focusDefaultMinutes)))
        : persisted.settings.focusDefaultMinutes;

    persisted.settings = {
      autoExpandOnHover:
        typeof partial.autoExpandOnHover === 'boolean'
          ? partial.autoExpandOnHover
          : persisted.settings.autoExpandOnHover,
      hideInFullscreen:
        typeof partial.hideInFullscreen === 'boolean'
          ? partial.hideInFullscreen
          : persisted.settings.hideInFullscreen,
      focusDefaultMinutes: nextFocusMin,
      soundEnabled:
        typeof partial.soundEnabled === 'boolean'
          ? partial.soundEnabled
          : persisted.settings.soundEnabled,
      position: persisted.settings.position,
    };

    if (persisted.focus.status === 'idle') {
      persisted.focus.durationSeconds = nextFocusMin * 60;
      persisted.focus.remainingSeconds = nextFocusMin * 60;
    }

    savePersistedData(persisted);
    broadcastState();
    return getSnapshot();
  });

  ipcMain.handle('media:get', () => getCurrentMediaState());
  ipcMain.handle('media:action', async (_event, action: 'playpause' | 'next' | 'previous') => {
    if (action === 'playpause' || action === 'next' || action === 'previous') {
      sendMediaAction(action);
    }
  });

  ipcMain.handle('brightness:get', async (): Promise<BrightnessState> => getBrightness());
  ipcMain.handle('brightness:set', async (_event, value: number): Promise<BrightnessState> =>
    setBrightness(value)
  );

  ipcMain.handle('focus:start', (_event, minutes?: number) => {
    const mins =
      typeof minutes === 'number' && Number.isFinite(minutes) && minutes >= 1 && minutes <= 180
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
    savePersistedData(persisted);
    broadcastState();
    return getSnapshot();
  });

  ipcMain.handle('focus:pause', () => {
    if (persisted.focus.status === 'running' && persisted.focus.endTimeMs !== null) {
      const rem = Math.max(1, Math.ceil((persisted.focus.endTimeMs - Date.now()) / 1000));
      persisted.focus = {
        ...persisted.focus,
        status: 'paused',
        remainingSeconds: rem,
        endTimeMs: null,
      };
      savePersistedData(persisted);
      broadcastState();
    }
    return getSnapshot();
  });

  ipcMain.handle('focus:resume', () => {
    if (persisted.focus.status === 'paused' && persisted.focus.remainingSeconds > 0) {
      persisted.focus = {
        ...persisted.focus,
        status: 'running',
        endTimeMs: Date.now() + persisted.focus.remainingSeconds * 1000,
      };
      savePersistedData(persisted);
      broadcastState();
    }
    return getSnapshot();
  });

  ipcMain.handle('focus:reset', () => {
    const totalSeconds = persisted.settings.focusDefaultMinutes * 60;
    persisted.focus = {
      status: 'idle',
      durationSeconds: totalSeconds,
      remainingSeconds: totalSeconds,
      endTimeMs: null,
      completedAtMs: null,
    };
    focusJustFinished = false;
    savePersistedData(persisted);
    broadcastState();
    return getSnapshot();
  });
  ipcMain.handle('focus:dismiss-finished', () => {
    focusJustFinished = false;
    broadcastState();
    return getSnapshot();
  });

  ipcMain.handle(
    'reminders:save',
    (
      _event,
      input: {
        id?: string;
        text: string;
        dateISO: string;
        timeHHMM: string;
        repeat: ReminderRepeat;
      }
    ) => {
      const text = typeof input.text === 'string' ? input.text.trim() : '';
      if (!text) return getSnapshot();
      const dateISO =
        typeof input.dateISO === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(input.dateISO)
          ? input.dateISO
          : formatLocalDateISO(new Date());
      const timeHHMM =
        typeof input.timeHHMM === 'string' && /^\d{2}:\d{2}$/.test(input.timeHHMM)
          ? input.timeHHMM
          : '09:00';
      const repeat: ReminderRepeat =
        input.repeat === 'daily' || input.repeat === 'weekdays' ? input.repeat : 'none';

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
          savePersistedData(persisted);
          broadcastState();
          return getSnapshot();
        }
      }

      const newItem: ReminderItem = {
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
      savePersistedData(persisted);
      broadcastState();
      return getSnapshot();
    }
  );

  ipcMain.handle('reminders:delete', (_event, id: string) => {
    persisted.reminders = persisted.reminders.filter((r) => r.id !== id);
    if (firingReminderId === id) {
      firingReminderId = null;
    }
    savePersistedData(persisted);
    broadcastState();
    return getSnapshot();
  });

  ipcMain.handle('reminders:complete', (_event, id: string) => {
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
      } else {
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
    savePersistedData(persisted);
    broadcastState();
    return getSnapshot();
  });

  ipcMain.handle('reminders:snooze', (_event, id: string, minutes = 10) => {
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
    savePersistedData(persisted);
    broadcastState();
    return getSnapshot();
  });
}

const gotSingleLock = app.requestSingleInstanceLock();
if (!gotSingleLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      hiddenByFullscreen = false;
      mainWindow.show();
      sendIslandCommand({ type: 'expand' });
    }
  });

  app.whenReady().then(() => {
    if (isWindows()) {
      app.setAppUserModelId('com.orbe.app');
    }
    persisted = loadPersistedData();
    reconcileOnStartup();
    registerBaseIpc();
    createWindow();
    createTray();
    startMediaService((mediaState: MediaState) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('media:updated', mediaState);
      }
    });
    startBrightnessService();
    startScheduler();
    startFullscreenMonitor();
    startCursorHoverFallback();

    const handleDisplayChange = () => {
      applyWindowPosition();
      broadcastState();
    };
    screen.on('display-metrics-changed', handleDisplayChange);
    screen.on('display-added', handleDisplayChange);
    screen.on('display-removed', handleDisplayChange);
  });

  app.on('before-quit', () => {
    isQuitting = true;
    if (fullscreenTimer) clearInterval(fullscreenTimer);
    if (cursorWatchTimer) clearInterval(cursorWatchTimer);
    if (schedulerTimer) clearInterval(schedulerTimer);
    stopMediaService();
    stopBrightnessService();
    terminateAllChildProcesses();
  });

  app.on('window-all-closed', () => {
    if (!isQuitting) return;
    app.quit();
  });
}

// Exporta utilitário de notificação para uso futuro caso modularizado
export { showWindowsNotification };
