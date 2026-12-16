export type MainPanelTab = 'media' | 'focus' | 'reminders' | 'clipboard' | 'notes';
export type PanelTab = MainPanelTab | 'settings';

export type SettingsCategory =
  | 'general'
  | 'interface'
  | 'appearance'
  | 'positioning'
  | 'animations'
  | 'notifications'
  | 'shortcuts'
  | 'account';

export interface FeatureSettings {
  media: {
    visible: boolean;
    enabled: boolean;
  };
  focus: {
    visible: boolean;
    enabled: boolean;
  };
  reminders: {
    visible: boolean;
    enabled: boolean;
  };
  clipboard: {
    visible: boolean;
    enabled: boolean;
  };
  notes: {
    visible: boolean;
  };
}

export type ReminderRepeat = 'none' | 'daily' | 'weekdays';

export type AlertTone = 'chime' | 'bell' | 'soft';

export type AmbientSoundKind = 'none' | 'rain' | 'brown' | 'binaural';

export type FocusPhase = 'focus' | 'break';

export type PositionPreset =
  | 'top-left'
  | 'top-center'
  | 'top-right'
  | 'bottom-left'
  | 'bottom-center'
  | 'bottom-right';

export type PositionAnchorX = 'left' | 'center' | 'right' | 'custom';

export interface IslandPositionConfig {
  mode: 'preset' | 'manual';
  preset: PositionPreset;
  anchorX?: PositionAnchorX;
  anchorPillWidth?: number;
  x: number;
  y: number;
}

export interface IslandLayoutInfo {
  verticalAnchor: 'top' | 'bottom';
  horizontalAnchor: 'left' | 'center' | 'right';
  resolvedX: number;
  resolvedY: number;
  maxX: number;
  maxY: number;
}

export interface AppSettings {
  autoExpandOnHover: boolean;
  autoMinimizeIdle: boolean;
  hideInFullscreen: boolean;
  focusDefaultMinutes: number;
  focusBreakMinutes: number;
  focusAutoCycle: boolean;
  soundEnabled: boolean;
  focusAlertTone: AlertTone;
  reminderAlertTone: AlertTone;
  ambientSound: AmbientSoundKind;
  ambientVolume: number;
  globalShortcut: string;
  launchAtStartup: boolean;
  showPcMonitor: boolean;
  straightAxisLock: boolean;
  features: FeatureSettings;
  position: IslandPositionConfig;
}

export interface FocusState {
  status: 'idle' | 'running' | 'paused';
  phase: FocusPhase;
  completedCycles: number;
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

export interface ClipboardItem {
  id: string;
  text: string;
  pinned: boolean;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface QuickNoteItem {
  id: string;
  title: string;
  content: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface SystemStats {
  supported: boolean;
  cpuPercent: number;
  ramPercent: number;
  ramUsedGb: number;
  ramTotalGb: number;
  cpuCores: number;
}

export interface PersistedData {
  settings: AppSettings;
  focus: FocusState;
  reminders: ReminderItem[];
  clipboard: ClipboardItem[];
  notes: QuickNoteItem[];
}

export interface AuthAccountState {
  authenticated: boolean;
  uid: string | null;
  displayName: string | null;
  email: string | null;
  photoURL: string | null;
  lastSyncedAtMs: number | null;
  syncStatus: 'idle' | 'syncing' | 'synced' | 'offline' | 'error';
  syncError: string | null;
}

export interface AppStateSnapshot extends PersistedData {
  firingReminderId: string | null;
  focusJustFinished: boolean;
  shortcutError: string | null;
  layout: IslandLayoutInfo;
  account: AuthAccountState;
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

export interface VolumeState {
  supported: boolean;
  loading: boolean;
  value: number;
  muted: boolean;
  reason?: string;
}
