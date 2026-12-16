import {
  AppSettings,
  AppStateSnapshot,
  BrightnessState,
  IlhinhaAPI,
  IslandCommand,
  IslandLayoutInfo,
  IslandPositionConfig,
  MediaState,
  PositionPreset,
  ReminderRepeat,
} from '../types/ilhinha';

const STORAGE_KEY = 'orbe_browser_preview_v1';
const LEGACY_STORAGE_KEY = 'ilhinha_browser_preview_v1';

const DEFAULT_POSITION: IslandPositionConfig = {
  mode: 'preset',
  preset: 'top-center',
  x: 0,
  y: 0,
};

function computeFallbackLayout(
  pos: IslandPositionConfig,
  pillWidth = 82
): IslandLayoutInfo {
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 720;
  const margin = 8;
  const pillW = Math.min(240, Math.max(72, pillWidth));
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
    resolvedX = Math.min(maxX, Math.max(0, Math.round(pos.x)));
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
    horizontalAnchor = pos.preset.endsWith('-left')
      ? 'left'
      : pos.preset.endsWith('-right')
      ? 'right'
      : 'center';
  } else {
    const centerX = margin + resolvedX + pillW / 2;
    if (centerX - 198 < margin) {
      horizontalAnchor = 'left';
    } else if (centerX + 198 > vw - margin) {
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
  let pillWidth = 82;

  const loadState = (): AppStateSnapshot => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY) || localStorage.getItem(LEGACY_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<AppStateSnapshot>;
        const position: IslandPositionConfig = parsed.settings?.position
          ? {
              mode: parsed.settings.position.mode === 'manual' ? 'manual' : 'preset',
              preset: parsed.settings.position.preset || 'top-center',
              x: Number(parsed.settings.position.x) || 0,
              y: Number(parsed.settings.position.y) || 0,
            }
          : { ...DEFAULT_POSITION };

        const settings: AppSettings = {
          autoExpandOnHover: parsed.settings?.autoExpandOnHover ?? false,
          hideInFullscreen: parsed.settings?.hideInFullscreen ?? true,
          focusDefaultMinutes: parsed.settings?.focusDefaultMinutes ?? 25,
          soundEnabled: parsed.settings?.soundEnabled ?? true,
          position,
        };

        return {
          settings,
          focus: parsed.focus ?? {
            status: 'idle',
            durationSeconds: 25 * 60,
            remainingSeconds: 25 * 60,
            endTimeMs: null,
            completedAtMs: null,
          },
          reminders: Array.isArray(parsed.reminders) ? parsed.reminders : [],
          firingReminderId: parsed.firingReminderId ?? null,
          focusJustFinished: Boolean(parsed.focusJustFinished),
          layout: computeFallbackLayout(position, pillWidth),
        };
      }
    } catch {
      // ignora erro de leitura
    }
    return {
      settings: {
        autoExpandOnHover: false,
        hideInFullscreen: true,
        focusDefaultMinutes: 25,
        soundEnabled: true,
        position: { ...DEFAULT_POSITION },
      },
      focus: {
        status: 'idle',
        durationSeconds: 25 * 60,
        remainingSeconds: 25 * 60,
        endTimeMs: null,
        completedAtMs: null,
      },
      reminders: [],
      firingReminderId: null,
      focusJustFinished: false,
      layout: computeFallbackLayout(DEFAULT_POSITION, pillWidth),
    };
  };

  let state = loadState();

  const persist = () => {
    state.layout = computeFallbackLayout(state.settings.position, pillWidth);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // ignora erro
    }
    listeners.forEach((cb) => cb(structuredClone(state)));
  };

  window.setInterval(() => {
    const now = Date.now();
    if (state.focus.status === 'running' && state.focus.endTimeMs) {
      const rem = Math.max(0, Math.ceil((state.focus.endTimeMs - now) / 1000));
      if (rem <= 0) {
        const defSec = state.settings.focusDefaultMinutes * 60;
        state.focus = {
          status: 'idle',
          durationSeconds: defSec,
          remainingSeconds: defSec,
          endTimeMs: null,
          completedAtMs: now,
        };
        state.focusJustFinished = true;
        persist();
        cmdListeners.forEach((cb) => cb({ type: 'open-tab', tab: 'focus' }));
        if (state.settings.soundEnabled) {
          cmdListeners.forEach((cb) => cb({ type: 'play-sound', soundKind: 'focus' }));
        }
      } else if (rem !== state.focus.remainingSeconds) {
        state.focus.remainingSeconds = rem;
        persist();
      }
    }

    if (!state.firingReminderId) {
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
          cmdListeners.forEach((cb) => cb({ type: 'play-sound', soundKind: 'reminder' }));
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
    setMouseIgnore: () => {},
    setExpandedState: () => {},
    setPillWidth: (width: number) => {
      pillWidth = Math.min(240, Math.max(72, Math.round(width)));
    },
    setDraggingWindow: () => {},
    updateSettings: async (partial: Partial<AppSettings>) => {
      state = {
        ...state,
        settings: {
          ...state.settings,
          ...partial,
          position: state.settings.position,
        },
      };
      if (state.focus.status === 'idle' && partial.focusDefaultMinutes) {
        state.focus.durationSeconds = partial.focusDefaultMinutes * 60;
        state.focus.remainingSeconds = partial.focusDefaultMinutes * 60;
      }
      persist();
      return structuredClone(state);
    },
    setPositionPreset: async (preset: PositionPreset) => {
      const nextPos: IslandPositionConfig = {
        ...state.settings.position,
        mode: 'preset',
        preset,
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
    previewManualPosition: (x: number, y: number) => {
      const layout = computeFallbackLayout(state.settings.position, pillWidth);
      const clampedX = Math.min(layout.maxX, Math.max(0, Math.round(x)));
      const clampedY = Math.min(layout.maxY, Math.max(0, Math.round(y)));
      state = {
        ...state,
        settings: {
          ...state.settings,
          position: {
            ...state.settings.position,
            mode: 'manual',
            x: clampedX,
            y: clampedY,
          },
        },
      };
      persist();
    },
    commitManualPosition: async (x: number, y: number) => {
      const layout = computeFallbackLayout(state.settings.position, pillWidth);
      const clampedX = Math.min(layout.maxX, Math.max(0, Math.round(x)));
      const clampedY = Math.min(layout.maxY, Math.max(0, Math.round(y)));
      state = {
        ...state,
        settings: {
          ...state.settings,
          position: {
            ...state.settings.position,
            mode: 'manual',
            x: clampedX,
            y: clampedY,
          },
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
    focusStart: async (minutes?: number) => {
      const mins = minutes ?? state.settings.focusDefaultMinutes;
      const total = mins * 60;
      state.focus = {
        status: 'running',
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
    focusReset: async () => {
      const total = state.settings.focusDefaultMinutes * 60;
      state.focus = {
        status: 'idle',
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
