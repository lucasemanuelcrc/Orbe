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
  setPositionPreset: (preset: string) => ipcRenderer.invoke('position:set-preset', preset),
  previewManualPosition: (x: number, y: number) => {
    ipcRenderer.send('position:preview-manual', x, y);
  },
  commitManualPosition: (x: number, y: number) =>
    ipcRenderer.invoke('position:commit-manual', x, y),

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

  // Focus
  focusStart: (minutes?: number) => ipcRenderer.invoke('focus:start', minutes),
  focusPause: () => ipcRenderer.invoke('focus:pause'),
  focusResume: () => ipcRenderer.invoke('focus:resume'),
  focusReset: () => ipcRenderer.invoke('focus:reset'),
  focusDismissFinished: () => ipcRenderer.invoke('focus:dismiss-finished'),

  // Reminders
  reminderSave: (input: Record<string, unknown>) => ipcRenderer.invoke('reminders:save', input),
  reminderDelete: (id: string) => ipcRenderer.invoke('reminders:delete', id),
  reminderComplete: (id: string) => ipcRenderer.invoke('reminders:complete', id),
  reminderSnooze: (id: string, minutes?: number) =>
    ipcRenderer.invoke('reminders:snooze', id, minutes),

  // App
  quitApp: () => ipcRenderer.send('app:quit'),
};

contextBridge.exposeInMainWorld('orbe', api);
contextBridge.exposeInMainWorld('ilhinha', api);
