export type PanelTab = 'media' | 'focus' | 'reminders' | 'settings';

export type ReminderRepeat = 'none' | 'daily' | 'weekdays';

export interface AppSettings {
  autoExpandOnHover: boolean;
  hideInFullscreen: boolean;
  focusDefaultMinutes: number;
  soundEnabled: boolean;
}

export interface FocusState {
  status: 'idle' | 'running' | 'paused';
  durationSeconds: number;
  remainingSeconds: number;
  endTimeMs: number | null;
  completedAtMs: number | null;
}

export interface ReminderItem {
  id: string;
  text: string;
  dateISO: string;
  timeHHMM: string;
  repeat: ReminderRepeat;
  completedAtMs: number | null;
  snoozedUntilMs: number | null;
  overdue: boolean;
  createdAtMs: number;
}

export interface PersistedData {
  settings: AppSettings;
  focus: FocusState;
  reminders: ReminderItem[];
}

export interface AppStateSnapshot extends PersistedData {
  firingReminderId: string | null;
  focusJustFinished: boolean;
}

export interface MediaState {
  available: boolean;
  playing: boolean;
  status: 'Playing' | 'Paused' | 'Stopped' | 'None';
  title: string;
  artist: string;
  album: string;
  coverDataUrl: string | null;
  sourceApp: string;
  error?: string;
}

export interface BrightnessState {
  supported: boolean;
  loading: boolean;
  method: 'wmi' | 'ddcci' | 'none';
  value: number;
  reason?: string;
}
