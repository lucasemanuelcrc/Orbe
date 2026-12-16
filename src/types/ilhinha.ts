export type PanelTab = 'media' | 'focus' | 'reminders' | 'settings';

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

export interface AppStateSnapshot {
  settings: AppSettings;
  focus: FocusState;
  reminders: ReminderItem[];
  firingReminderId: string | null;
  focusJustFinished: boolean;
  shortcutError: string | null;
  layout: IslandLayoutInfo;
}

export interface IslandCommand {
  type: 'expand' | 'collapse' | 'open-tab' | 'play-sound';
  tab?: PanelTab;
  soundKind?: 'focus' | 'reminder';
  soundTone?: AlertTone;
}

export interface IlhinhaAPI {
  isElectron: boolean;
  getState: () => Promise<AppStateSnapshot>;
  onStateChange: (cb: (state: AppStateSnapshot) => void) => () => void;
  onCommand: (cb: (cmd: IslandCommand) => void) => () => void;
  setMouseIgnore: (ignore: boolean) => void;
  setExpandedState: (expanded: boolean) => void;
  setPillWidth: (width: number) => void;
  setDraggingWindow: (dragging: boolean) => void;
  updateSettings: (partial: Partial<AppSettings>) => Promise<AppStateSnapshot>;
  setPositionPreset: (preset: PositionPreset) => Promise<AppStateSnapshot>;
  previewManualPosition: (x: number, y: number, anchorX?: PositionAnchorX) => void;
  commitManualPosition: (x: number, y: number, anchorX?: PositionAnchorX) => Promise<AppStateSnapshot>;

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

  // App
  quitApp: () => void;
}

declare global {
  interface Window {
    orbe?: IlhinhaAPI;
    ilhinha?: IlhinhaAPI;
  }
}
