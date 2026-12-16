import { contextBridge, ipcRenderer } from 'electron';

const api = {
  isElectron: true,
  getState: () => ipcRenderer.invoke('app:get-state'),
  onStateChange: (cb: (state: unknown) => void) => {
    const handler = (_event: Electron.IpcRendererEvent, state: unknown) => cb(state);
    ipcRenderer.on('app:state-changed', handler);
    return () => ipcRenderer.removeListener('app:state-changed', handler);
  },
  onCommand: (cb: (cmd: unknown) => void) => {
    const handler = (_event: Electron.IpcRendererEvent, cmd: unknown) => cb(cmd);
    ipcRenderer.on('island:command', handler);
    return () => ipcRenderer.removeListener('island:command', handler);
  },
  onSettingsNavigate: (cb: (category: string) => void) => {
    const handler = (_event: Electron.IpcRendererEvent, category: string) => cb(category);
    ipcRenderer.on('settings:navigate', handler);
    return () => ipcRenderer.removeListener('settings:navigate', handler);
  },
  setMouseIgnore: (ignore: boolean) => {
    ipcRenderer.send('island:set-mouse-ignore', ignore);
  },
  setExpandedState: (expanded: boolean) => {
    ipcRenderer.send('island:expanded-state', expanded);
  },
  setPillWidth: (width: number) => {
    ipcRenderer.send('island:set-pill-width', width);
  },
  setDraggingWindow: (dragging: boolean) => {
    ipcRenderer.send('island:set-dragging', dragging);
  },
  updateSettings: (partial: Record<string, unknown>) =>
    ipcRenderer.invoke('settings:update', partial),
  applyRemoteSettings: (settings: Record<string, unknown>) =>
    ipcRenderer.invoke('settings:apply-remote', settings),
  resetSettings: () => ipcRenderer.invoke('settings:reset'),
  openSettings: (category?: string) => ipcRenderer.invoke('settings:open', category),
  startMoveMode: () => ipcRenderer.invoke('island:start-move'),
  settingsWindowAction: (action: 'minimize' | 'maximize' | 'close') => {
    ipcRenderer.send('settings-window:action', action);
  },
  loginWindowAction: (action: 'minimize' | 'close') => {
    ipcRenderer.send('login-window:action', action);
  },
  setPositionPreset: (preset: string) => ipcRenderer.invoke('position:set-preset', preset),
  previewManualPosition: (x: number, y: number, anchorX?: string) => {
    ipcRenderer.send('position:preview-manual', x, y, anchorX);
  },
  commitManualPosition: (x: number, y: number, anchorX?: string) =>
    ipcRenderer.invoke('position:commit-manual', x, y, anchorX),

  // Auth & Cloud Sync
  startGoogleLoopbackSignIn: () => ipcRenderer.invoke('auth:google-loopback-signin'),
  cancelGoogleLoopbackSignIn: () => ipcRenderer.invoke('auth:google-loopback-cancel'),
  notifyAuthState: (account: Record<string, unknown>, options?: { interactiveLogin?: boolean }) =>
    ipcRenderer.invoke('auth:notify-session', account, options),
  authSignOut: () => ipcRenderer.invoke('auth:sign-out'),
  requestCloudSyncNow: () => ipcRenderer.invoke('auth:request-sync-now'),

  // Media
  getMedia: () => ipcRenderer.invoke('media:get'),
  onMediaUpdate: (cb: (media: unknown) => void) => {
    const handler = (_event: Electron.IpcRendererEvent, media: unknown) => cb(media);
    ipcRenderer.on('media:updated', handler);
    return () => ipcRenderer.removeListener('media:updated', handler);
  },
  mediaAction: (action: 'playpause' | 'next' | 'previous') =>
    ipcRenderer.invoke('media:action', action),

  // Brightness
  getBrightness: () => ipcRenderer.invoke('brightness:get'),
  setBrightness: (value: number) => ipcRenderer.invoke('brightness:set', value),

  // Volume
  getVolume: () => ipcRenderer.invoke('volume:get'),
  setVolume: (value: number) => ipcRenderer.invoke('volume:set', value),
  setVolumeMute: (muted: boolean) => ipcRenderer.invoke('volume:mute', muted),

  // Focus
  focusStart: (minutes?: number, phase?: string) => ipcRenderer.invoke('focus:start', minutes, phase),
  focusPause: () => ipcRenderer.invoke('focus:pause'),
  focusResume: () => ipcRenderer.invoke('focus:resume'),
  focusReset: (phase?: string) => ipcRenderer.invoke('focus:reset', phase),
  focusDismissFinished: () => ipcRenderer.invoke('focus:dismiss-finished'),

  // Reminders
  reminderSave: (input: Record<string, unknown>) => ipcRenderer.invoke('reminders:save', input),
  reminderDelete: (id: string) => ipcRenderer.invoke('reminders:delete', id),
  reminderComplete: (id: string) => ipcRenderer.invoke('reminders:complete', id),
  reminderSnooze: (id: string, minutes?: number) =>
    ipcRenderer.invoke('reminders:snooze', id, minutes),

  // Clipboard
  clipboardCopy: (id: string) => ipcRenderer.invoke('clipboard:copy', id),
  clipboardTogglePin: (id: string) => ipcRenderer.invoke('clipboard:toggle-pin', id),
  clipboardDelete: (id: string) => ipcRenderer.invoke('clipboard:delete', id),
  clipboardClear: () => ipcRenderer.invoke('clipboard:clear'),

  // Notes
  noteSave: (input: { id?: string; title: string; content: string }) =>
    ipcRenderer.invoke('notes:save', input),
  noteDelete: (id: string) => ipcRenderer.invoke('notes:delete', id),

  // System Monitor
  getSystemStats: () => ipcRenderer.invoke('system:get-stats'),

  // App
  quitApp: () => ipcRenderer.send('app:quit'),
};

contextBridge.exposeInMainWorld('orbe', api);
contextBridge.exposeInMainWorld('ilhinha', api);
