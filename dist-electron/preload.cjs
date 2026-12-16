"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const electron_1 = require("electron");
const api = {
    isElectron: true,
    getState: () => electron_1.ipcRenderer.invoke('app:get-state'),
    onStateChange: (cb) => {
        const handler = (_event, state) => cb(state);
        electron_1.ipcRenderer.on('app:state-changed', handler);
        return () => electron_1.ipcRenderer.removeListener('app:state-changed', handler);
    },
    onCommand: (cb) => {
        const handler = (_event, cmd) => cb(cmd);
        electron_1.ipcRenderer.on('island:command', handler);
        return () => electron_1.ipcRenderer.removeListener('island:command', handler);
    },
    onSettingsNavigate: (cb) => {
        const handler = (_event, category) => cb(category);
        electron_1.ipcRenderer.on('settings:navigate', handler);
        return () => electron_1.ipcRenderer.removeListener('settings:navigate', handler);
    },
    setMouseIgnore: (ignore) => {
        electron_1.ipcRenderer.send('island:set-mouse-ignore', ignore);
    },
    setExpandedState: (expanded) => {
        electron_1.ipcRenderer.send('island:expanded-state', expanded);
    },
    setPillWidth: (width) => {
        electron_1.ipcRenderer.send('island:set-pill-width', width);
    },
    setDraggingWindow: (dragging) => {
        electron_1.ipcRenderer.send('island:set-dragging', dragging);
    },
    updateSettings: (partial) => electron_1.ipcRenderer.invoke('settings:update', partial),
    applyRemoteSettings: (settings) => electron_1.ipcRenderer.invoke('settings:apply-remote', settings),
    resetSettings: () => electron_1.ipcRenderer.invoke('settings:reset'),
    openSettings: (category) => electron_1.ipcRenderer.invoke('settings:open', category),
    startMoveMode: () => electron_1.ipcRenderer.invoke('island:start-move'),
    settingsWindowAction: (action) => {
        electron_1.ipcRenderer.send('settings-window:action', action);
    },
    loginWindowAction: (action) => {
        electron_1.ipcRenderer.send('login-window:action', action);
    },
    setPositionPreset: (preset) => electron_1.ipcRenderer.invoke('position:set-preset', preset),
    previewManualPosition: (x, y, anchorX) => {
        electron_1.ipcRenderer.send('position:preview-manual', x, y, anchorX);
    },
    commitManualPosition: (x, y, anchorX) => electron_1.ipcRenderer.invoke('position:commit-manual', x, y, anchorX),
    // Auth & Cloud Sync
    startGoogleLoopbackSignIn: () => electron_1.ipcRenderer.invoke('auth:google-loopback-signin'),
    cancelGoogleLoopbackSignIn: () => electron_1.ipcRenderer.invoke('auth:google-loopback-cancel'),
    notifyAuthState: (account, options) => electron_1.ipcRenderer.invoke('auth:notify-session', account, options),
    authSignOut: () => electron_1.ipcRenderer.invoke('auth:sign-out'),
    requestCloudSyncNow: () => electron_1.ipcRenderer.invoke('auth:request-sync-now'),
    // Media
    getMedia: () => electron_1.ipcRenderer.invoke('media:get'),
    onMediaUpdate: (cb) => {
        const handler = (_event, media) => cb(media);
        electron_1.ipcRenderer.on('media:updated', handler);
        return () => electron_1.ipcRenderer.removeListener('media:updated', handler);
    },
    mediaAction: (action) => electron_1.ipcRenderer.invoke('media:action', action),
    // Brightness
    getBrightness: () => electron_1.ipcRenderer.invoke('brightness:get'),
    setBrightness: (value) => electron_1.ipcRenderer.invoke('brightness:set', value),
    // Volume
    getVolume: () => electron_1.ipcRenderer.invoke('volume:get'),
    setVolume: (value) => electron_1.ipcRenderer.invoke('volume:set', value),
    setVolumeMute: (muted) => electron_1.ipcRenderer.invoke('volume:mute', muted),
    // Focus
    focusStart: (minutes, phase) => electron_1.ipcRenderer.invoke('focus:start', minutes, phase),
    focusPause: () => electron_1.ipcRenderer.invoke('focus:pause'),
    focusResume: () => electron_1.ipcRenderer.invoke('focus:resume'),
    focusReset: (phase) => electron_1.ipcRenderer.invoke('focus:reset', phase),
    focusDismissFinished: () => electron_1.ipcRenderer.invoke('focus:dismiss-finished'),
    // Reminders
    reminderSave: (input) => electron_1.ipcRenderer.invoke('reminders:save', input),
    reminderDelete: (id) => electron_1.ipcRenderer.invoke('reminders:delete', id),
    reminderComplete: (id) => electron_1.ipcRenderer.invoke('reminders:complete', id),
    reminderSnooze: (id, minutes) => electron_1.ipcRenderer.invoke('reminders:snooze', id, minutes),
    // Clipboard
    clipboardCopy: (id) => electron_1.ipcRenderer.invoke('clipboard:copy', id),
    clipboardTogglePin: (id) => electron_1.ipcRenderer.invoke('clipboard:toggle-pin', id),
    clipboardDelete: (id) => electron_1.ipcRenderer.invoke('clipboard:delete', id),
    clipboardClear: () => electron_1.ipcRenderer.invoke('clipboard:clear'),
    // Notes
    noteSave: (input) => electron_1.ipcRenderer.invoke('notes:save', input),
    noteDelete: (id) => electron_1.ipcRenderer.invoke('notes:delete', id),
    // System Monitor
    getSystemStats: () => electron_1.ipcRenderer.invoke('system:get-stats'),
    // App
    quitApp: () => electron_1.ipcRenderer.send('app:quit'),
};
electron_1.contextBridge.exposeInMainWorld('orbe', api);
electron_1.contextBridge.exposeInMainWorld('ilhinha', api);
