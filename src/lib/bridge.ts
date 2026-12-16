import {
  AppSettings,
  AppStateSnapshot,
  BrightnessState,
  IlhinhaAPI,
  IslandCommand,
  MediaState,
  ReminderRepeat,
} from '../types/ilhinha';

const STORAGE_KEY = 'ilhinha_browser_preview_v1';

function createBrowserFallback(): IlhinhaAPI {
  const listeners = new Set<(s: AppStateSnapshot) => void>();
  const cmdListeners = new Set<(c: IslandCommand) => void>();
  const mediaListeners = new Set<(m: MediaState) => void>();

  const loadState = (): AppStateSnapshot => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) return JSON.parse(raw) as AppStateSnapshot;
    } catch {
      // ignora erro de leitura
    }
    return {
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
      firingReminderId: null,
      focusJustFinished: false,
    };
  };

  let state = loadState();

  const persist = () => {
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
    updateSettings: async (partial: Partial<AppSettings>) => {
      state = {
        ...state,
        settings: { ...state.settings, ...partial },
      };
      if (state.focus.status === 'idle' && partial.focusDefaultMinutes) {
        state.focus.durationSeconds = partial.focusDefaultMinutes * 60;
        state.focus.remainingSeconds = partial.focusDefaultMinutes * 60;
      }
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
  if (typeof window !== 'undefined' && window.ilhinha) {
    return window.ilhinha;
  }
  if (!cachedBridge) {
    cachedBridge = createBrowserFallback();
  }
  return cachedBridge;
}
