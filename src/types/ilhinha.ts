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
  dateISO: string; // YYYY-MM-DD
  timeHHMM: string; // HH:mm
  repeat: ReminderRepeat;
  completedAtMs: number | null;
  snoozedUntilMs: number | null;
  overdue: boolean;
  createdAtMs: number;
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

export interface LoopbackSignInResult {
  ok: boolean;
  idToken?: string;
  accessToken?: string;
  cancelled?: boolean;
  error?: string;
}

export interface AppStateSnapshot {
  settings: AppSettings;
  focus: FocusState;
  reminders: ReminderItem[];
  clipboard: ClipboardItem[];
  notes: QuickNoteItem[];
  firingReminderId: string | null;
  focusJustFinished: boolean;
  shortcutError: string | null;
  layout: IslandLayoutInfo;
  account: AuthAccountState;
}

export interface IslandCommand {
  type: 'expand' | 'collapse' | 'open-tab' | 'play-sound' | 'start-move-mode' | 'sync-now';
  tab?: PanelTab;
  soundKind?: 'focus' | 'reminder';
  soundTone?: AlertTone;
}

export type PartialAppSettings = Partial<Omit<AppSettings, 'features'>> & {
  features?: {
    [K in keyof FeatureSettings]?: Partial<FeatureSettings[K]>;
  };
};

export interface IlhinhaAPI {
  isElectron: boolean;
  getState: () => Promise<AppStateSnapshot>;
  onStateChange: (cb: (state: AppStateSnapshot) => void) => () => void;
  onCommand: (cb: (cmd: IslandCommand) => void) => () => void;
  onSettingsNavigate?: (cb: (category: SettingsCategory) => void) => () => void;
  setMouseIgnore: (ignore: boolean) => void;
  setExpandedState: (expanded: boolean) => void;
  setPillWidth: (width: number) => void;
  setDraggingWindow: (dragging: boolean) => void;
  updateSettings: (partial: PartialAppSettings) => Promise<AppStateSnapshot>;
  applyRemoteSettings: (settings: AppSettings) => Promise<AppStateSnapshot>;
  resetSettings: () => Promise<AppStateSnapshot>;
  openSettings: (category?: SettingsCategory) => Promise<void>;
  startMoveMode: () => Promise<void>;
  settingsWindowAction: (action: 'minimize' | 'maximize' | 'close') => void;
  loginWindowAction: (action: 'minimize' | 'close') => void;
  setPositionPreset: (preset: PositionPreset) => Promise<AppStateSnapshot>;
  previewManualPosition: (x: number, y: number, anchorX?: PositionAnchorX) => void;
  commitManualPosition: (x: number, y: number, anchorX?: PositionAnchorX) => Promise<AppStateSnapshot>;

  // Auth & Cloud Sync
  startGoogleLoopbackSignIn: () => Promise<LoopbackSignInResult>;
  cancelGoogleLoopbackSignIn: () => Promise<void>;
  notifyAuthState: (account: AuthAccountState, options?: { interactiveLogin?: boolean }) => Promise<AppStateSnapshot>;
  authSignOut: () => Promise<void>;
  requestCloudSyncNow: () => Promise<void>;

  // Media
  getMedia: () => Promise<MediaState>;
  onMediaUpdate: (cb: (media: MediaState) => void) => () => void;
  mediaAction: (action: 'playpause' | 'next' | 'previous') => Promise<void>;

  // Brightness
  getBrightness: () => Promise<BrightnessState>;
  setBrightness: (value: number) => Promise<BrightnessState>;

  // Volume
  getVolume: () => Promise<VolumeState>;
  setVolume: (value: number) => Promise<VolumeState>;
  setVolumeMute: (muted: boolean) => Promise<VolumeState>;

  // Focus
  focusStart: (minutes?: number, phase?: FocusPhase) => Promise<AppStateSnapshot>;
  focusPause: () => Promise<AppStateSnapshot>;
  focusResume: () => Promise<AppStateSnapshot>;
  focusReset: (phase?: FocusPhase) => Promise<AppStateSnapshot>;
  focusDismissFinished: () => Promise<AppStateSnapshot>;

  // Reminders
  reminderSave: (input: {
    id?: string;
    text: string;
    dateISO: string;
    timeHHMM: string;
    repeat: ReminderRepeat;
  }) => Promise<AppStateSnapshot>;
  reminderDelete: (id: string) => Promise<AppStateSnapshot>;
  reminderComplete: (id: string) => Promise<AppStateSnapshot>;
  reminderSnooze: (id: string, minutes?: number) => Promise<AppStateSnapshot>;

  // Clipboard
  clipboardCopy: (id: string) => Promise<AppStateSnapshot>;
  clipboardTogglePin: (id: string) => Promise<AppStateSnapshot>;
  clipboardDelete: (id: string) => Promise<AppStateSnapshot>;
  clipboardClear: () => Promise<AppStateSnapshot>;

  // Notes
  noteSave: (input: { id?: string; title: string; content: string }) => Promise<AppStateSnapshot>;
  noteDelete: (id: string) => Promise<AppStateSnapshot>;

  // System Monitor
  getSystemStats: () => Promise<SystemStats>;

  // App
  quitApp: () => void;
}

declare global {
  interface Window {
    orbe?: IlhinhaAPI;
    ilhinha?: IlhinhaAPI;
  }
}
