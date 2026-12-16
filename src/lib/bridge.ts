import {
  AppSettings,
  AppStateSnapshot,
  AuthAccountState,
  BrightnessState,
  ClipboardItem,
  FeatureSettings,
  FocusPhase,
  IlhinhaAPI,
  IslandCommand,
  IslandLayoutInfo,
  IslandPositionConfig,
  MediaState,
  PartialAppSettings,
  PositionAnchorX,
  PositionPreset,
  QuickNoteItem,
  ReminderRepeat,
  SettingsCategory,
  SystemStats,
  VolumeState,
} from '../types/ilhinha';

const STORAGE_KEY = 'orbe_browser_preview_v2';
const PREV_STORAGE_KEY = 'orbe_browser_preview_v1';
const LEGACY_STORAGE_KEY = 'ilhinha_browser_preview_v1';

const DEFAULT_POSITION: IslandPositionConfig = {
  mode: 'preset',
  preset: 'top-center',
  anchorX: 'center',
  x: 0,
  y: 0,
};

const createDefaultFeatures = (): FeatureSettings => ({
  media: { visible: true, enabled: true },
  focus: { visible: true, enabled: true },
  reminders: { visible: true, enabled: true },
  clipboard: { visible: true, enabled: true },
  notes: { visible: true },
});

const createDefaultAccount = (): AuthAccountState => ({
  authenticated: false,
  uid: null,
  displayName: null,
  email: null,
  photoURL: null,
  lastSyncedAtMs: null,
  syncStatus: 'idle',
  syncError: null,
});

const createDefaultSettings = (): AppSettings => ({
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
  features: createDefaultFeatures(),
  position: { ...DEFAULT_POSITION },
});

function anchorFromPreset(preset: PositionPreset): 'left' | 'center' | 'right' {
  if (preset.endsWith('-left')) return 'left';
  if (preset.endsWith('-right')) return 'right';
  return 'center';
}

function computeFallbackLayout(
  pos: IslandPositionConfig,
  pillWidth = 82
): IslandLayoutInfo {
  const rawW = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const rawH = typeof window !== 'undefined' ? window.innerHeight : 720;
  const vw = rawW > 0 ? Math.max(320, rawW) : 1280;
  const vh = rawH > 0 ? Math.max(240, rawH) : 720;
  const margin = 8;
  const pillW = Math.min(196, Math.max(72, pillWidth));
  const pillH = 34;
  const maxX = Math.max(0, Math.round(vw - pillW - margin * 2));
  const maxY = Math.max(0, Math.round(vh - pillH - margin * 2));

  let resolvedX = 0;
  let resolvedY = 0;

  if (pos.mode === 'preset') {
    resolvedX = pos.preset.endsWith('-left')
      ? 0
      : pos.preset.endsWith('-right')
      ? maxX
      : Math.round(maxX / 2);
    resolvedY = pos.preset.startsWith('bottom-') ? maxY : 0;
  } else {
    if (pos.anchorX === 'left') {
      resolvedX = 0;
    } else if (pos.anchorX === 'center') {
      resolvedX = Math.round(maxX / 2);
    } else if (pos.anchorX === 'right') {
      resolvedX = maxX;
    } else {
      const basePillW = pos.anchorPillWidth ?? 82;
      const centerPreservedX = Math.round(pos.x - (pillW - basePillW) / 2);
      resolvedX = Math.min(maxX, Math.max(0, centerPreservedX));
    }
    resolvedY = Math.min(maxY, Math.max(0, Math.round(pos.y)));
  }

  const verticalAnchor =
    pos.mode === 'preset'
      ? pos.preset.startsWith('bottom-')
        ? 'bottom'
        : 'top'
      : resolvedY + pillH / 2 > vh / 2
      ? 'bottom'
      : 'top';

  let horizontalAnchor: 'left' | 'center' | 'right' = 'center';
  if (pos.mode === 'preset') {
    horizontalAnchor = anchorFromPreset(pos.preset);
  } else if (pos.anchorX === 'left' || pos.anchorX === 'center' || pos.anchorX === 'right') {
    horizontalAnchor = pos.anchorX;
  } else {
    const centerX = margin + resolvedX + pillW / 2;
    if (centerX - 212 < margin) {
      horizontalAnchor = 'left';
    } else if (centerX + 212 > vw - margin) {
      horizontalAnchor = 'right';
    }
  }

  return {
    verticalAnchor,
    horizontalAnchor,
    resolvedX,
    resolvedY,
    maxX,
    maxY,
  };
}

function createBrowserFallback(): IlhinhaAPI {
  const listeners = new Set<(s: AppStateSnapshot) => void>();
  const cmdListeners = new Set<(c: IslandCommand) => void>();
  const mediaListeners = new Set<(m: MediaState) => void>();
  const settingsNavListeners = new Set<(cat: SettingsCategory) => void>();
  let pillWidth = 82;

  const mergeFeatures = (
    base: FeatureSettings,
    raw?: PartialAppSettings['features']
  ): FeatureSettings => {
    if (!raw) {
      return {
        media: { ...base.media },
        focus: { ...base.focus },
        reminders: { ...base.reminders },
        clipboard: { ...base.clipboard },
        notes: { ...base.notes },
      };
    }
    return {
      media: {
        visible: typeof raw.media?.visible === 'boolean' ? raw.media.visible : base.media.visible,
        enabled: typeof raw.media?.enabled === 'boolean' ? raw.media.enabled : base.media.enabled,
      },
      focus: {
        visible: typeof raw.focus?.visible === 'boolean' ? raw.focus.visible : base.focus.visible,
        enabled: typeof raw.focus?.enabled === 'boolean' ? raw.focus.enabled : base.focus.enabled,
      },
      reminders: {
        visible:
          typeof raw.reminders?.visible === 'boolean'
            ? raw.reminders.visible
            : base.reminders.visible,
        enabled:
          typeof raw.reminders?.enabled === 'boolean'
            ? raw.reminders.enabled
            : base.reminders.enabled,
      },
      clipboard: {
        visible:
          typeof raw.clipboard?.visible === 'boolean'
            ? raw.clipboard.visible
            : base.clipboard.visible,
        enabled:
          typeof raw.clipboard?.enabled === 'boolean'
            ? raw.clipboard.enabled
            : base.clipboard.enabled,
      },
      notes: {
        visible: typeof raw.notes?.visible === 'boolean' ? raw.notes.visible : base.notes.visible,
      },
    };
  };

  const loadState = (): AppStateSnapshot => {
    try {
      const v2Raw = localStorage.getItem(STORAGE_KEY);
      const raw =
        v2Raw ||
        localStorage.getItem(PREV_STORAGE_KEY) ||
        localStorage.getItem(LEGACY_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<AppStateSnapshot>;
        const rawPos = parsed.settings?.position;
        const preset: PositionPreset = rawPos?.preset || 'top-center';
        const anchorX: PositionAnchorX =
          rawPos?.anchorX === 'left' ||
          rawPos?.anchorX === 'center' ||
          rawPos?.anchorX === 'right' ||
          rawPos?.anchorX === 'custom'
            ? rawPos.anchorX
            : anchorFromPreset(preset);

        const position: IslandPositionConfig =
          v2Raw && rawPos
            ? {
                mode: rawPos.mode === 'manual' ? 'manual' : 'preset',
                preset,
                anchorX,
                x: Number(rawPos.x) || 0,
                y: Number(rawPos.y) || 0,
                ...(typeof rawPos.anchorPillWidth === 'number' &&
                Number.isFinite(rawPos.anchorPillWidth)
                  ? {
                      anchorPillWidth: Math.max(
                        72,
                        Math.min(240, Math.round(rawPos.anchorPillWidth))
                      ),
                    }
                  : {}),
              }
            : { ...DEFAULT_POSITION };

        const defaults = createDefaultSettings();
        const settings: AppSettings = {
          autoExpandOnHover: parsed.settings?.autoExpandOnHover ?? defaults.autoExpandOnHover,
          autoMinimizeIdle: parsed.settings?.autoMinimizeIdle ?? defaults.autoMinimizeIdle,
          hideInFullscreen: parsed.settings?.hideInFullscreen ?? defaults.hideInFullscreen,
          focusDefaultMinutes:
            parsed.settings?.focusDefaultMinutes ?? defaults.focusDefaultMinutes,
          focusBreakMinutes: parsed.settings?.focusBreakMinutes ?? defaults.focusBreakMinutes,
          focusAutoCycle: parsed.settings?.focusAutoCycle ?? defaults.focusAutoCycle,
          soundEnabled: parsed.settings?.soundEnabled ?? defaults.soundEnabled,
          focusAlertTone: parsed.settings?.focusAlertTone ?? defaults.focusAlertTone,
          reminderAlertTone: parsed.settings?.reminderAlertTone ?? defaults.reminderAlertTone,
          ambientSound: parsed.settings?.ambientSound ?? defaults.ambientSound,
          ambientVolume: parsed.settings?.ambientVolume ?? defaults.ambientVolume,
          globalShortcut: parsed.settings?.globalShortcut ?? defaults.globalShortcut,
          launchAtStartup: parsed.settings?.launchAtStartup ?? defaults.launchAtStartup,
          showPcMonitor: parsed.settings?.showPcMonitor ?? defaults.showPcMonitor,
          straightAxisLock: parsed.settings?.straightAxisLock ?? defaults.straightAxisLock,
          features: mergeFeatures(defaults.features, parsed.settings?.features),
          position,
        };

        return {
          settings,
          focus: {
            status: parsed.focus?.status ?? 'idle',
            phase: parsed.focus?.phase === 'break' ? 'break' : 'focus',
            completedCycles: parsed.focus?.completedCycles ?? 0,
            durationSeconds: parsed.focus?.durationSeconds ?? 25 * 60,
            remainingSeconds: parsed.focus?.remainingSeconds ?? 25 * 60,
            endTimeMs: parsed.focus?.endTimeMs ?? null,
            completedAtMs: parsed.focus?.completedAtMs ?? null,
          },
          reminders: Array.isArray(parsed.reminders) ? parsed.reminders : [],
          clipboard: Array.isArray(parsed.clipboard) ? parsed.clipboard.slice(0, 25) : [],
          notes: Array.isArray(parsed.notes) ? parsed.notes.slice(0, 50) : [],
          firingReminderId: parsed.firingReminderId ?? null,
          focusJustFinished: Boolean(parsed.focusJustFinished),
          shortcutError: null,
          layout: computeFallbackLayout(position, pillWidth),
          account: parsed.account ?? createDefaultAccount(),
        };
      }
    } catch {
      // ignora erro de leitura
    }
    return {
      settings: createDefaultSettings(),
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
      firingReminderId: null,
      focusJustFinished: false,
      shortcutError: null,
      layout: computeFallbackLayout(DEFAULT_POSITION, pillWidth),
      account: createDefaultAccount(),
    };
  };

  let state = loadState();

  window.addEventListener('storage', (e) => {
    if (e.key === STORAGE_KEY) {
      state = loadState();
      listeners.forEach((cb) => cb(structuredClone(state)));
    }
  });

  const persist = () => {
    state.layout = computeFallbackLayout(state.settings.position, pillWidth);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // ignora erro
    }
    listeners.forEach((cb) => cb(structuredClone(state)));
  };

  window.addEventListener('resize', () => {
    const nextLayout = computeFallbackLayout(state.settings.position, pillWidth);
    if (
      nextLayout.verticalAnchor !== state.layout.verticalAnchor ||
      nextLayout.horizontalAnchor !== state.layout.horizontalAnchor ||
      nextLayout.maxX !== state.layout.maxX ||
      nextLayout.maxY !== state.layout.maxY
    ) {
      state.layout = nextLayout;
      listeners.forEach((cb) => cb(structuredClone(state)));
    }
  });

  window.addEventListener('copy', () => {
    try {
      if (!state.settings.features.clipboard.enabled) return;
      const selected = window.getSelection()?.toString() || '';
      if (!selected.trim()) return;
      const text = selected.slice(0, 12_000);
      const now = Date.now();
      const idx = state.clipboard.findIndex((c) => c.text === text);
      if (idx >= 0) {
        state.clipboard[idx] = { ...state.clipboard[idx], updatedAtMs: now };
      } else {
        const next: ClipboardItem = {
          id: `clip_${now}_${Math.random().toString(36).slice(2, 7)}`,
          text,
          pinned: false,
          createdAtMs: now,
          updatedAtMs: now,
        };
        state.clipboard.unshift(next);
      }
      const pinned = state.clipboard.filter((c) => c.pinned).sort((a, b) => b.updatedAtMs - a.updatedAtMs);
      const unpinned = state.clipboard.filter((c) => !c.pinned).sort((a, b) => b.updatedAtMs - a.updatedAtMs);
      state.clipboard = [...pinned.slice(0, 25), ...unpinned.slice(0, Math.max(0, 25 - pinned.length))];
      persist();
    } catch {
      // ignora
    }
  });

  let previewVolume: VolumeState = {
    supported: true,
    loading: false,
    value: 68,
    muted: false,
  };

  window.setInterval(() => {
    const now = Date.now();
    if (
      state.settings.features.focus.enabled &&
      state.focus.status === 'running' &&
      state.focus.endTimeMs
    ) {
      const rem = Math.max(0, Math.ceil((state.focus.endTimeMs - now) / 1000));
      if (rem <= 0) {
        const completedPhase: FocusPhase = state.focus.phase === 'break' ? 'break' : 'focus';
        const nextCycles =
          completedPhase === 'focus'
            ? (state.focus.completedCycles || 0) + 1
            : state.focus.completedCycles || 0;

        if (state.settings.focusAutoCycle) {
          const nextPhase: FocusPhase = completedPhase === 'focus' ? 'break' : 'focus';
          const nextSec =
            (nextPhase === 'break'
              ? state.settings.focusBreakMinutes
              : state.settings.focusDefaultMinutes) * 60;
          state.focus = {
            status: 'running',
            phase: nextPhase,
            completedCycles: nextCycles,
            durationSeconds: nextSec,
            remainingSeconds: nextSec,
            endTimeMs: now + nextSec * 1000,
            completedAtMs: now,
          };
          state.focusJustFinished = false;
        } else {
          const defSec = state.settings.focusDefaultMinutes * 60;
          state.focus = {
            status: 'idle',
            phase: 'focus',
            completedCycles: nextCycles,
            durationSeconds: defSec,
            remainingSeconds: defSec,
            endTimeMs: null,
            completedAtMs: now,
          };
          state.focusJustFinished = completedPhase === 'focus';
        }

        persist();
        cmdListeners.forEach((cb) => cb({ type: 'open-tab', tab: 'focus' }));
        if (state.settings.soundEnabled) {
          cmdListeners.forEach((cb) =>
            cb({
              type: 'play-sound',
              soundKind: 'focus',
              soundTone: state.settings.focusAlertTone,
            })
          );
        }
      } else if (rem !== state.focus.remainingSeconds) {
        state.focus.remainingSeconds = rem;
        persist();
      }
    }

    if (state.settings.features.reminders.enabled && !state.firingReminderId) {
      const due = state.reminders.find((r) => {
        if (r.completedAtMs !== null || r.overdue) return false;
        const [y, m, d] = r.dateISO.split('-').map(Number);
        const [hh, mm] = r.timeHHMM.split(':').map(Number);
        const sched = new Date(y, (m || 1) - 1, d || 1, hh || 0, mm || 0, 0, 0).getTime();
        const target = r.snoozedUntilMs ?? sched;
        return now >= target;
      });
      if (due) {
        state.firingReminderId = due.id;
        due.snoozedUntilMs = null;
        persist();
        cmdListeners.forEach((cb) => cb({ type: 'open-tab', tab: 'reminders' }));
        if (state.settings.soundEnabled) {
          cmdListeners.forEach((cb) =>
            cb({
              type: 'play-sound',
              soundKind: 'reminder',
              soundTone: state.settings.reminderAlertTone,
            })
          );
        }
      }
    }
  }, 1000);

  return {
    isElectron: false,
    getState: async () => structuredClone(state),
    onStateChange: (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    onCommand: (cb) => {
      cmdListeners.add(cb);
      return () => cmdListeners.delete(cb);
    },
    onSettingsNavigate: (cb) => {
      settingsNavListeners.add(cb);
      return () => settingsNavListeners.delete(cb);
    },
    setMouseIgnore: () => {},
    setExpandedState: () => {},
    setPillWidth: (width: number) => {
      pillWidth = Math.min(196, Math.max(72, Math.round(width)));
    },
    setDraggingWindow: () => {},
    updateSettings: async (partial: PartialAppSettings) => {
      const nextFeatures = mergeFeatures(state.settings.features, partial.features);
      state = {
        ...state,
        settings: {
          ...state.settings,
          ...partial,
          features: nextFeatures,
          position: state.settings.position,
        },
      };
      if (!nextFeatures.focus.enabled && state.focus.status === 'running' && state.focus.endTimeMs) {
        const rem = Math.max(1, Math.ceil((state.focus.endTimeMs - Date.now()) / 1000));
        state.focus = {
          ...state.focus,
          status: 'paused',
          remainingSeconds: rem,
          endTimeMs: null,
        };
      }
      if (!nextFeatures.reminders.enabled && state.firingReminderId) {
        state.firingReminderId = null;
      }
      if (state.focus.status === 'idle' && (partial.focusDefaultMinutes || partial.focusBreakMinutes)) {
        const mins =
          state.focus.phase === 'break'
            ? state.settings.focusBreakMinutes
            : state.settings.focusDefaultMinutes;
        state.focus.durationSeconds = mins * 60;
        state.focus.remainingSeconds = mins * 60;
      }
      persist();
      return structuredClone(state);
    },
    applyRemoteSettings: async (remote: AppSettings) => {
      const nextFeatures = mergeFeatures(createDefaultFeatures(), remote.features);
      state = {
        ...state,
        settings: {
          ...remote,
          features: nextFeatures,
          position: { ...remote.position },
        },
      };
      persist();
      return structuredClone(state);
    },
    resetSettings: async () => {
      state = {
        ...state,
        settings: createDefaultSettings(),
      };
      if (state.focus.status === 'idle') {
        const mins =
          state.focus.phase === 'break'
            ? state.settings.focusBreakMinutes
            : state.settings.focusDefaultMinutes;
        state.focus.durationSeconds = mins * 60;
        state.focus.remainingSeconds = mins * 60;
      }
      persist();
      return structuredClone(state);
    },
    openSettings: async (category?: SettingsCategory) => {
      if (category) {
        settingsNavListeners.forEach((cb) => cb(category));
      }
      cmdListeners.forEach((cb) => cb({ type: 'open-tab', tab: 'settings' }));
    },
    startMoveMode: async () => {
      cmdListeners.forEach((cb) => cb({ type: 'start-move-mode' }));
    },
    settingsWindowAction: () => {},
    loginWindowAction: () => {},
    startGoogleLoopbackSignIn: async () => ({
      ok: false,
      error: 'Fluxo de loopback disponível apenas no app desktop.',
    }),
    cancelGoogleLoopbackSignIn: async () => {},
    notifyAuthState: async (account: AuthAccountState) => {
      state = {
        ...state,
        account: { ...account },
      };
      persist();
      return structuredClone(state);
    },
    authSignOut: async () => {
      state = {
        ...state,
        account: createDefaultAccount(),
      };
      persist();
    },
    requestCloudSyncNow: async () => {
      cmdListeners.forEach((cb) => cb({ type: 'sync-now' }));
    },
    setPositionPreset: async (preset: PositionPreset) => {
      const nextPos: IslandPositionConfig = {
        ...state.settings.position,
        mode: 'preset',
        preset,
        anchorX: anchorFromPreset(preset),
      };
      const layout = computeFallbackLayout(nextPos, pillWidth);
      nextPos.x = layout.resolvedX;
      nextPos.y = layout.resolvedY;
      state = {
        ...state,
        settings: {
          ...state.settings,
          position: nextPos,
        },
        layout,
      };
      persist();
      return structuredClone(state);
    },
    previewManualPosition: (x: number, y: number, anchorX?: PositionAnchorX) => {
      const layout = computeFallbackLayout(state.settings.position, pillWidth);
      const clampedX = Math.min(layout.maxX, Math.max(0, Math.round(x)));
      const clampedY = Math.min(layout.maxY, Math.max(0, Math.round(y)));
      const nextAnchorX = anchorX ?? state.settings.position.anchorX ?? 'custom';
      const nextPos: IslandPositionConfig = {
        ...state.settings.position,
        mode: 'manual',
        anchorX: nextAnchorX,
        anchorPillWidth: pillWidth,
        x: clampedX,
        y: clampedY,
      };
      const updated = computeFallbackLayout(nextPos, pillWidth);
      nextPos.x = updated.resolvedX;
      state = {
        ...state,
        settings: {
          ...state.settings,
          position: nextPos,
        },
      };
      persist();
    },
    commitManualPosition: async (x: number, y: number, anchorX?: PositionAnchorX) => {
      const layout = computeFallbackLayout(state.settings.position, pillWidth);
      const clampedX = Math.min(layout.maxX, Math.max(0, Math.round(x)));
      const clampedY = Math.min(layout.maxY, Math.max(0, Math.round(y)));
      const nextAnchorX = anchorX ?? state.settings.position.anchorX ?? 'custom';
      const nextPos: IslandPositionConfig = {
        ...state.settings.position,
        mode: 'manual',
        anchorX: nextAnchorX,
        anchorPillWidth: pillWidth,
        x: clampedX,
        y: clampedY,
      };
      const updated = computeFallbackLayout(nextPos, pillWidth);
      nextPos.x = updated.resolvedX;
      state = {
        ...state,
        settings: {
          ...state.settings,
          position: nextPos,
        },
      };
      persist();
      return structuredClone(state);
    },
    getMedia: async () => ({
      available: false,
      playing: false,
      status: 'None',
      title: '',
      artist: '',
      album: '',
      coverDataUrl: null,
      sourceApp: '',
    }),
    onMediaUpdate: (cb) => {
      mediaListeners.add(cb);
      return () => mediaListeners.delete(cb);
    },
    mediaAction: async () => {},
    getBrightness: async (): Promise<BrightnessState> => ({
      supported: false,
      loading: false,
      method: 'none',
      value: 70,
      reason: 'Controle de brilho disponível apenas no Windows pelo app desktop.',
    }),
    setBrightness: async (value: number): Promise<BrightnessState> => ({
      supported: false,
      loading: false,
      method: 'none',
      value,
      reason: 'Controle de brilho disponível apenas no Windows pelo app desktop.',
    }),
    getVolume: async (): Promise<VolumeState> => ({ ...previewVolume }),
    setVolume: async (value: number): Promise<VolumeState> => {
      const clamped = Math.max(0, Math.min(100, Math.round(value)));
      previewVolume = {
        ...previewVolume,
        value: clamped,
        muted: clamped > 0 ? false : previewVolume.muted,
      };
      return { ...previewVolume };
    },
    setVolumeMute: async (muted: boolean): Promise<VolumeState> => {
      previewVolume = { ...previewVolume, muted: Boolean(muted) };
      return { ...previewVolume };
    },
    focusStart: async (minutes?: number, phase?: FocusPhase) => {
      const nextPhase: FocusPhase =
        phase === 'break' ? 'break' : phase === 'focus' ? 'focus' : state.focus.phase || 'focus';
      const mins =
        minutes ??
        (nextPhase === 'break'
          ? state.settings.focusBreakMinutes
          : state.settings.focusDefaultMinutes);
      const total = mins * 60;
      state.focus = {
        status: 'running',
        phase: nextPhase,
        completedCycles: state.focus.completedCycles || 0,
        durationSeconds: total,
        remainingSeconds: total,
        endTimeMs: Date.now() + total * 1000,
        completedAtMs: null,
      };
      state.focusJustFinished = false;
      persist();
      return structuredClone(state);
    },
    focusPause: async () => {
      if (state.focus.status === 'running' && state.focus.endTimeMs) {
        const rem = Math.max(0, Math.ceil((state.focus.endTimeMs - Date.now()) / 1000));
        state.focus = {
          ...state.focus,
          status: 'paused',
          remainingSeconds: rem,
          endTimeMs: null,
        };
        persist();
      }
      return structuredClone(state);
    },
    focusResume: async () => {
      if (state.focus.status === 'paused') {
        state.focus = {
          ...state.focus,
          status: 'running',
          endTimeMs: Date.now() + state.focus.remainingSeconds * 1000,
        };
        persist();
      }
      return structuredClone(state);
    },
    focusReset: async (phase?: FocusPhase) => {
      const nextPhase: FocusPhase = phase === 'break' ? 'break' : 'focus';
      const total =
        (nextPhase === 'break'
          ? state.settings.focusBreakMinutes
          : state.settings.focusDefaultMinutes) * 60;
      state.focus = {
        status: 'idle',
        phase: nextPhase,
        completedCycles: state.focus.completedCycles || 0,
        durationSeconds: total,
        remainingSeconds: total,
        endTimeMs: null,
        completedAtMs: null,
      };
      state.focusJustFinished = false;
      persist();
      return structuredClone(state);
    },
    focusDismissFinished: async () => {
      state.focusJustFinished = false;
      persist();
      return structuredClone(state);
    },
    reminderSave: async (input: {
      id?: string;
      text: string;
      dateISO: string;
      timeHHMM: string;
      repeat: ReminderRepeat;
    }) => {
      const id = input.id || `rem_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const existing = state.reminders.findIndex((r) => r.id === id);
      const item = {
        id,
        text: input.text.trim(),
        dateISO: input.dateISO,
        timeHHMM: input.timeHHMM,
        repeat: input.repeat,
        completedAtMs: null,
        snoozedUntilMs: null,
        overdue: false,
        createdAtMs: existing >= 0 ? state.reminders[existing].createdAtMs : Date.now(),
      };
      if (existing >= 0) {
        state.reminders[existing] = item;
      } else {
        state.reminders.push(item);
      }
      persist();
      return structuredClone(state);
    },
    reminderDelete: async (id: string) => {
      state.reminders = state.reminders.filter((r) => r.id !== id);
      if (state.firingReminderId === id) state.firingReminderId = null;
      persist();
      return structuredClone(state);
    },
    reminderComplete: async (id: string) => {
      state.reminders = state.reminders.map((r) =>
        r.id === id ? { ...r, completedAtMs: Date.now(), overdue: false, snoozedUntilMs: null } : r
      );
      if (state.firingReminderId === id) state.firingReminderId = null;
      persist();
      return structuredClone(state);
    },
    reminderSnooze: async (id: string, minutes = 10) => {
      state.reminders = state.reminders.map((r) =>
        r.id === id
          ? { ...r, snoozedUntilMs: Date.now() + minutes * 60 * 1000, overdue: false }
          : r
      );
      if (state.firingReminderId === id) state.firingReminderId = null;
      persist();
      return structuredClone(state);
    },
    clipboardCopy: async (id: string) => {
      const item = state.clipboard.find((c) => c.id === id);
      if (item && navigator.clipboard?.writeText) {
        try {
          await navigator.clipboard.writeText(item.text);
        } catch {
          // ignora restrição de foco no navegador
        }
      }
      return structuredClone(state);
    },
    clipboardTogglePin: async (id: string) => {
      state.clipboard = state.clipboard.map((c) =>
        c.id === id ? { ...c, pinned: !c.pinned } : c
      );
      const pinned = state.clipboard.filter((c) => c.pinned).sort((a, b) => b.updatedAtMs - a.updatedAtMs);
      const unpinned = state.clipboard.filter((c) => !c.pinned).sort((a, b) => b.updatedAtMs - a.updatedAtMs);
      state.clipboard = [...pinned, ...unpinned];
      persist();
      return structuredClone(state);
    },
    clipboardDelete: async (id: string) => {
      state.clipboard = state.clipboard.filter((c) => c.id !== id);
      persist();
      return structuredClone(state);
    },
    clipboardClear: async () => {
      const hasUnpinned = state.clipboard.some((c) => !c.pinned);
      state.clipboard = hasUnpinned ? state.clipboard.filter((c) => c.pinned) : [];
      persist();
      return structuredClone(state);
    },
    noteSave: async (input: { id?: string; title: string; content: string }) => {
      const title = input.title.slice(0, 80).trim();
      const content = input.content.slice(0, 20_000);
      const now = Date.now();
      const idx = input.id ? state.notes.findIndex((n) => n.id === input.id) : -1;
      if (idx >= 0) {
        state.notes[idx] = { ...state.notes[idx], title, content, updatedAtMs: now };
        state.notes.sort((a, b) => b.updatedAtMs - a.updatedAtMs);
      } else if (title || content.trim()) {
        const next: QuickNoteItem = {
          id: input.id || `note_${now}_${Math.random().toString(36).slice(2, 7)}`,
          title,
          content,
          createdAtMs: now,
          updatedAtMs: now,
        };
        state.notes = [next, ...state.notes].slice(0, 50);
      }
      persist();
      return structuredClone(state);
    },
    noteDelete: async (id: string) => {
      state.notes = state.notes.filter((n) => n.id !== id);
      persist();
      return structuredClone(state);
    },
    getSystemStats: async (): Promise<SystemStats> => ({
      supported: false,
      cpuPercent: 0,
      ramPercent: 0,
      ramUsedGb: 0,
      ramTotalGb: 0,
      cpuCores: typeof navigator !== 'undefined' ? navigator.hardwareConcurrency || 4 : 4,
    }),
    quitApp: () => {},
  };
}

let cachedBridge: IlhinhaAPI | null = null;

export function getBridge(): IlhinhaAPI {
  if (typeof window !== 'undefined') {
    const native = window.orbe ?? window.ilhinha;
    if (native) return native;
  }
  if (!cachedBridge) {
    cachedBridge = createBrowserFallback();
  }
  return cachedBridge;
}
