export type PanelTab = 'media' | 'focus' | 'reminders' | 'settings';

export type ReminderRepeat = 'none' | 'daily' | 'weekdays';

export type PositionPreset =
  | 'top-left'
  | 'top-center'
  | 'top-right'
  | 'bottom-left'
  | 'bottom-center'
  | 'bottom-right';

export interface IslandPositionConfig {
  mode: 'preset' | 'manual';
  preset: PositionPreset;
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
  soundEnabled: boolean;
  position: IslandPositionConfig;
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

export interface AppStateSnapshot {
  settings: AppSettings;
  focus: FocusState;
  reminders: ReminderItem[];
  firingReminderId: string | null;
  focusJustFinished: boolean;
  layout: IslandLayoutInfo;
}

export interface IslandCommand {
  type: 'expand' | 'collapse' | 'open-tab' | 'play-sound';
  tab?: PanelTab;
  soundKind?: 'focus' | 'reminder';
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
  previewManualPosition: (x: number, y: number) => void;
  commitManualPosition: (x: number, y: number) => Promise<AppStateSnapshot>;

  // Media
  getMedia: () => Promise<MediaState>;
  onMediaUpdate: (cb: (media: MediaState) => void) => () => void;
  mediaAction: (action: 'playpause' | 'next' | 'previous') => Promise<void>;

  // Brightness
  getBrightness: () => Promise<BrightnessState>;
  setBrightness: (value: number) => Promise<BrightnessState>;

  // Focus
  focusStart: (minutes?: number) => Promise<AppStateSnapshot>;
  focusPause: () => Promise<AppStateSnapshot>;
  focusResume: () => Promise<AppStateSnapshot>;
  focusReset: () => Promise<AppStateSnapshot>;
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
